import type { Deal, User } from '@prisma/client';
import {
  botAvailable,
  buildDealStartAppLinkForConfig,
  buildOpenAppInlineKeyboard,
  sendDm,
} from '../lib/telegramBot.js';
import { prisma } from '../db.js';
import { normalizeUsername } from '../lib/mappers.js';

function chatDeepLink(dealId: string): string | null {
  return buildDealStartAppLinkForConfig(dealId);
}

type DealWithParties = Deal & { customer?: User | null; executor?: User | null };

async function notifyParticipant(
  recipient: User | null | undefined,
  text: string,
  dealId: string,
  intent: 'deal' | 'invite' = 'deal',
): Promise<void> {
  if (!botAvailable() || !recipient?.telegramId) return;

  const keyboard = buildOpenAppInlineKeyboard(dealId, intent);
  try {
    await sendDm(recipient.telegramId, text, keyboard);
  } catch (err) {
    console.error('[notify] DM failed', recipient.telegramId, err);
  }
}

async function notifyBothParties(
  deal: DealWithParties,
  text: string,
  intent: 'deal' | 'invite' = 'deal',
): Promise<void> {
  await Promise.all([
    notifyParticipant(deal.customer, text, deal.id, intent),
    notifyParticipant(deal.executor, text, deal.id, intent),
  ]);
}

export async function notifyNewChatMessage(
  deal: DealWithParties,
  senderId: string,
  preview: string,
): Promise<void> {
  if (!botAvailable()) return;

  let recipient =
    senderId === deal.customerId ? deal.executor : deal.customer;
  if (!recipient && senderId === deal.customerId) {
    recipient = await prisma.user.findFirst({
      where: { username: { equals: normalizeUsername(deal.executorUsername), mode: 'insensitive' } },
    });
  }
  if (!recipient?.telegramId) return;

  const link = chatDeepLink(deal.id);
  const snippet = preview.length > 120 ? `${preview.slice(0, 117)}…` : preview;
  let text = `💬 Новое сообщение в сделке «${deal.title}»:\n\n${snippet}`;
  if (link) {
    text += `\n\nОткройте чат в приложении.`;
  }

  const keyboard = link
    ? buildOpenAppInlineKeyboard(deal.id, 'deal')
    : undefined;

  try {
    await sendDm(recipient.telegramId, text, keyboard);
  } catch (err) {
    console.error('[notify] chat message DM failed', err);
  }
}

export async function notifyDealInvite(
  executorUsername: string,
  dealTitle: string,
  dealId: string,
): Promise<void> {
  if (!botAvailable()) return;

  const user = await prisma.user.findFirst({
    where: {
      username: { equals: normalizeUsername(executorUsername), mode: 'insensitive' },
    },
  });
  if (!user?.telegramId) return;

  const text = `📩 Вас пригласили к сделке «${dealTitle}».\n\nОткройте Don Trust, чтобы принять приглашение.`;
  const keyboard = buildOpenAppInlineKeyboard(dealId, 'invite');

  try {
    await sendDm(user.telegramId, text, keyboard);
  } catch (err) {
    console.error('[notify] deal invite DM failed', err);
  }
}

export async function notifyDeadlineReminder(deal: DealWithParties): Promise<void> {
  if (!deal.executor?.telegramId) return;
  const text =
    `🔔 Напоминание: до дедлайна сделки «${deal.title}» остался 1 день.\n\n` +
    `Загрузите результат в приложении, если работа ещё не сдана.`;
  await notifyParticipant(deal.executor, text, deal.id);
}

export async function notifyGraceReminder(
  deal: DealWithParties,
  daysLeft: 3 | 1,
): Promise<void> {
  if (!deal.customer?.telegramId) return;
  const text =
    `⏳ Grace period по сделке «${deal.title}» заканчивается через ${daysLeft} ${daysLeft === 1 ? 'день' : 'дня'}.\n\n` +
    `Примите работу или откройте спор в приложении.`;
  await notifyParticipant(deal.customer, text, deal.id);
}

export async function notifyGraceStarted(deal: DealWithParties): Promise<void> {
  if (!deal.customer?.telegramId) return;
  const text =
    `⏳ Grace period started for «${deal.title}».\n\n` +
    `Review the result, pay, request the remainder, or open a dispute before the settlement deadline.`;
  await notifyParticipant(deal.customer, text, deal.id);
}

export async function notifySettlementReminder(
  deal: DealWithParties,
  hoursLeft: 24 | 1,
): Promise<void> {
  if (!deal.customer?.telegramId) return;
  const when =
    hoursLeft === 24
      ? 'about 1 day'
      : 'less than 24 hours';
  const text =
    `🔔 Settlement deadline for «${deal.title}» is in ${when}.\n\n` +
    `Pay in full, pay partial, request the remainder, or open a dispute in the app.`;
  await notifyParticipant(deal.customer, text, deal.id);
}

export async function notifyClaimAvailable(deal: DealWithParties): Promise<void> {
  if (!deal.executor?.telegramId) return;
  const text =
    `💰 Settlement deadline passed for «${deal.title}».\n\n` +
    `If the customer did not pay or request the remainder, you can Claim payment in the app.`;
  await notifyParticipant(deal.executor, text, deal.id);
}

export async function notifyRemainderRequested(deal: DealWithParties): Promise<void> {
  if (!deal.executor?.telegramId) return;
  const text =
    `📌 The customer requested the remainder on «${deal.title}».\n\n` +
    `Claim payment is blocked until they cancel, pay, or the dispute is resolved.`;
  await notifyParticipant(deal.executor, text, deal.id);
}

export async function notifyDisputeOpened(deal: DealWithParties): Promise<void> {
  const text = `⚖️ Открыт спор по сделке «${deal.title}». Откройте приложение для деталей.`;
  await notifyBothParties(deal, text);
}

export async function notifyAiResolved(deal: DealWithParties, summary: string): Promise<void> {
  const text = `🤖 AI-арбитры вынесли решение по «${deal.title}»:\n\n${summary}\n\nОткройте спор в приложении.`;
  await notifyBothParties(deal, text);
}

export async function notifyDisputeAppealed(deal: DealWithParties): Promise<void> {
  const text = `📋 Спор по «${deal.title}» передан админу на рассмотрение.`;
  await notifyBothParties(deal, text);
}

export async function notifyAdminResolved(deal: DealWithParties, refundPercent: number): Promise<void> {
  const text =
    `✅ Админ принял финальное решение по «${deal.title}»: ${refundPercent}% возврат заказчику. Сделка закрыта.`;
  await notifyBothParties(deal, text);
}

export async function notifyOfferDepositExpired(deal: DealWithParties): Promise<void> {
  const text =
    `⏱ Offer «${deal.title}» expired: both deposits were not locked within 24 hours. Chat and files were deleted.`;
  await notifyBothParties(deal, text);
}
