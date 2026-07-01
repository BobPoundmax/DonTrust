import { DealStatus } from '@dontrust/shared';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { healthCheckOpenRouter } from '../lib/openrouter.js';
import { sendSummaryToArchive } from '../services/archive.js';
import { summarizeChat } from '../services/ai/chat.js';
import { retryStuckArbitrations } from '../services/ai/arbitration.js';
import {
  notifyDeadlineReminder,
  notifyGraceReminder,
  notifyGraceStarted,
  notifySettlementReminder,
  notifyClaimAvailable,
  notifyRemainderRequested,
} from '../services/notifications.js';
import {
  computeSettlementDeadlineAt,
  resolveSettlementSnapshot,
} from '../services/settlementFields.js';

const INTERVAL_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export async function processDeadlineReminders(): Promise<number> {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86400000);
  const dayAfter = new Date(now.getTime() + 2 * 86400000);

  const deals = await prisma.deal.findMany({
    where: {
      status: { in: [DealStatus.ACTIVE, DealStatus.GRACE_PERIOD] },
      resultNote: null,
      deadlineReminderSentAt: null,
      deadline: { gt: now, lte: dayAfter },
    },
    include: { customer: true, executor: true },
  });

  let sent = 0;
  for (const deal of deals) {
    if (deal.deadline <= tomorrow) {
      await notifyDeadlineReminder(deal);
      await prisma.deal.update({
        where: { id: deal.id },
        data: { deadlineReminderSentAt: now },
      });
      sent += 1;
    }
  }
  return sent;
}

export async function processGraceReminders(): Promise<number> {
  const now = new Date();

  const deals = await prisma.deal.findMany({
    where: {
      status: DealStatus.GRACE_PERIOD,
      graceStartedAt: { not: null },
    },
    include: { customer: true, executor: true },
  });

  let sent = 0;
  for (const deal of deals) {
    if (!deal.graceStartedAt) continue;
    const graceMs = deal.gracePeriodDays * 86400000;
    const elapsed = now.getTime() - deal.graceStartedAt.getTime();
    const remaining = graceMs - elapsed;
    const daysLeft = Math.ceil(remaining / 86400000);

    if (daysLeft <= 3 && daysLeft > 1 && !deal.graceReminder3SentAt) {
      await notifyGraceReminder(deal, 3);
      await prisma.deal.update({
        where: { id: deal.id },
        data: { graceReminder3SentAt: now },
      });
      sent += 1;
    } else if (daysLeft <= 1 && daysLeft > 0 && !deal.graceReminder1SentAt) {
      await notifyGraceReminder(deal, 1);
      await prisma.deal.update({
        where: { id: deal.id },
        data: { graceReminder1SentAt: now },
      });
      sent += 1;
    }
  }
  return sent;
}

const SETTLEMENT_NOTIFY_STATUSES: DealStatus[] = [
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.GRACE_PERIOD,
  DealStatus.RENEGOTIATION,
  DealStatus.DISPUTED,
];

export async function processSettlementReminders(): Promise<number> {
  const now = new Date();

  const deals = await prisma.deal.findMany({
    where: {
      status: { in: SETTLEMENT_NOTIFY_STATUSES },
    },
    include: { customer: true, executor: true },
  });

  let sent = 0;
  for (const deal of deals) {
    const snapshot = await resolveSettlementSnapshot(deal);
    const settlementAt = computeSettlementDeadlineAt(
      deal.deadline,
      deal.gracePeriodDays,
      snapshot.onChainDeadline,
    );
    const remainingMs = settlementAt.getTime() - now.getTime();

    if (remainingMs > 0) {
      if (
        remainingMs <= DAY_MS + HOUR_MS &&
        remainingMs > DAY_MS - HOUR_MS &&
        !deal.settlementReminder1dSentAt
      ) {
        await notifySettlementReminder(deal, 24);
        await prisma.deal.update({
          where: { id: deal.id },
          data: { settlementReminder1dSentAt: now },
        });
        sent += 1;
      } else if (
        remainingMs <= DAY_MS &&
        remainingMs > HOUR_MS &&
        !deal.settlementReminder24hSentAt
      ) {
        await notifySettlementReminder(deal, 1);
        await prisma.deal.update({
          where: { id: deal.id },
          data: { settlementReminder24hSentAt: now },
        });
        sent += 1;
      }
    }

    if (
      remainingMs <= 0 &&
      snapshot.vaultBalanceNano &&
      snapshot.vaultBalanceNano !== '0' &&
      !snapshot.remainderRequested &&
      deal.status !== DealStatus.DISPUTED &&
      !deal.claimAvailableReminderSentAt
    ) {
      await notifyClaimAvailable(deal);
      await prisma.deal.update({
        where: { id: deal.id },
        data: { claimAvailableReminderSentAt: now },
      });
      sent += 1;
    }

    if (snapshot.remainderRequested && !deal.remainderRequestedNotifySentAt) {
      await notifyRemainderRequested(deal);
      await prisma.deal.update({
        where: { id: deal.id },
        data: { remainderRequestedNotifySentAt: now },
      });
      sent += 1;
    }
  }

  return sent;
}

export async function processLazySummaries(): Promise<number> {
  const now = new Date();
  const summaryCutoff = new Date(now.getTime() - config.summaryIntervalMs);

  const deals = await prisma.deal.findMany({
    where: {
      archiveThreadId: { not: null },
      closedAt: null,
      OR: [
        { lastSummaryAt: null, messagesSinceSummary: { gte: config.summaryMessageThreshold } },
        { lastSummaryAt: { lte: summaryCutoff }, messagesSinceSummary: { gt: 0 } },
        { messagesSinceSummary: { gte: config.summaryMessageThreshold } },
      ],
    },
  });

  let summarized = 0;
  for (const deal of deals) {
    const messages = await prisma.message.findMany({
      where: { dealId: deal.id, deletedAt: null },
      include: { sender: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    if (messages.length === 0) continue;

    const shouldSummarize =
      deal.messagesSinceSummary >= config.summaryMessageThreshold ||
      (deal.lastSummaryAt && deal.lastSummaryAt <= summaryCutoff && deal.messagesSinceSummary > 0) ||
      (!deal.lastSummaryAt && deal.messagesSinceSummary >= config.summaryMessageThreshold);

    if (!shouldSummarize) continue;

    const summary = await summarizeChat(
      messages.map((m) => ({
        sender: m.sender.username ?? m.senderId,
        body: m.body ?? (m.attachmentName ? `[${m.attachmentType}: ${m.attachmentName}]` : ''),
      })),
    );

    const text =
      summary ??
      `(${messages.length} messages — OpenAI not configured; stub summary)\n` +
        messages
          .slice(-5)
          .map((m) => `- ${m.sender.username ?? 'user'}: ${m.body ?? m.attachmentName ?? '…'}`)
          .join('\n');

    await sendSummaryToArchive(deal, text);
    await prisma.deal.update({
      where: { id: deal.id },
      data: { lastSummaryAt: now, messagesSinceSummary: 0 },
    });
    summarized += 1;
  }

  return summarized;
}

const AI_RETRY_INTERVAL_MS = 5 * 60_000;

export function startAiRetryCron() {
  const tick = async () => {
    try {
      const health = await healthCheckOpenRouter();
      if (!health.ok) return;
      const retried = await retryStuckArbitrations();
      if (retried > 0) console.log('[ai-retry-cron]', { retried });
    } catch (err) {
      console.error('[ai-retry-cron] error', err);
    }
  };

  void tick();
  setInterval(tick, AI_RETRY_INTERVAL_MS);
}

export function startNotificationCron() {
  const tick = async () => {
    try {
      const deadline = await processDeadlineReminders();
      const grace = await processGraceReminders();
      const settlement = await processSettlementReminders();
      if (deadline > 0 || grace > 0 || settlement > 0) {
        console.log('[notify-cron]', { deadline, grace, settlement });
      }
    } catch (err) {
      console.error('[notify-cron] error', err);
    }
  };

  void tick();
  setInterval(tick, INTERVAL_MS);
}

export function startLazySummaryCron() {
  const tick = async () => {
    try {
      const count = await processLazySummaries();
      if (count > 0) console.log('[summary-cron]', { summarized: count });
    } catch (err) {
      console.error('[summary-cron] error', err);
    }
  };

  void tick();
  setInterval(tick, INTERVAL_MS * 5);
}
