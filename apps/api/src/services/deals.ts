import {
  DealStatus,
  DisputeStatus,
  type AcceptanceRequest,
  type CreateDealRequest,
  type MockAiResult,
  type OpenDisputeRequest,
} from '@dontrust/shared';
import { Prisma, type User } from '@prisma/client';
import { HTTPException } from 'hono/http-exception';
import { Decimal } from '@prisma/client/runtime/library';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { executeDisputeRelease } from './admin.js';
import { getPlatformDepositPercent } from './platform.js';
import {
  depositAmount,
  mockTxHash,
  normalizeUsername,
  toDealDto,
  toDisputeDto,
  toMessageDto,
  toMockTxDto,
} from '../lib/mappers.js';
import { enrichDealDto, enrichDealDtos } from '../lib/inviteLink.js';
import { ensureArchiveTopic, mirrorMessageToArchive } from './archive.js';
import { notifyDealInvite, notifyNewChatMessage } from './notifications.js';

const OPEN_STATUSES: DealStatus[] = [
  DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  DealStatus.AWAITING_EXECUTOR,
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
];

function closedAtNow() {
  return { closedAt: new Date() };
}

export async function upsertUserFromTelegram(data: {
  telegramId: string;
  username?: string;
  firstName?: string;
}): Promise<User> {
  return prisma.user.upsert({
    where: { telegramId: data.telegramId },
    create: {
      telegramId: data.telegramId,
      username: data.username ?? null,
      firstName: data.firstName ?? null,
    },
    update: {
      username: data.username ?? null,
      firstName: data.firstName ?? null,
    },
  });
}

export async function updateWallet(userId: string, walletAddress: string | null) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { walletAddress },
  });
  return user;
}

export async function listDealsForUser(userId: string, openOnly = false) {
  const statusFilter = openOnly ? { in: OPEN_STATUSES } : undefined;
  const deals = await prisma.deal.findMany({
    where: {
      status: statusFilter,
      OR: [{ customerId: userId }, { executorId: userId }],
    },
    include: { customer: true, executor: true },
    orderBy: { updatedAt: 'desc' },
  });
  return enrichDealDtos(deals);
}

export async function listInvites(user: User) {
  const username = user.username?.toLowerCase();
  if (!username) return [];

  const deals = await prisma.deal.findMany({
    where: {
      status: DealStatus.AWAITING_EXECUTOR,
      executorUsername: normalizeUsername(username),
    },
    include: { customer: true, executor: true },
    orderBy: { createdAt: 'desc' },
  });
  return deals.map(toDealDto);
}

export async function listHistory(userId: string) {
  const deals = await prisma.deal.findMany({
    where: {
      status: { in: [DealStatus.COMPLETED, DealStatus.CANCELLED] },
      OR: [{ customerId: userId }, { executorId: userId }],
    },
    include: { customer: true, executor: true },
    orderBy: { updatedAt: 'desc' },
  });
  return deals.map(toDealDto);
}

export async function getDealForUser(dealId: string, userId: string) {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { customer: true, executor: true, dispute: true },
  });
  if (!deal) throw new HTTPException(404, { message: 'Deal not found' });

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HTTPException(403, { message: 'User not found' });

  const isInvitee =
    deal.status === DealStatus.AWAITING_EXECUTOR &&
    Boolean(user.username) &&
    normalizeUsername(user.username!) === deal.executorUsername;

  const isParticipant =
    deal.customerId === userId || deal.executorId === userId || isInvitee;

  if (!isParticipant) {
    throw new HTTPException(403, { message: 'Not a participant' });
  }

  return deal;
}

export async function createDeal(userId: string, body: CreateDealRequest) {
  const amount = new Decimal(body.amount);
  if (amount.lte(0)) {
    throw new HTTPException(400, { message: 'Amount must be positive' });
  }

  const deadline = new Date(body.deadline);
  if (Number.isNaN(deadline.getTime()) || deadline <= new Date()) {
    throw new HTTPException(400, { message: 'Deadline must be in the future' });
  }

  const depositPercent = await getPlatformDepositPercent();

  const deal = await prisma.deal.create({
    data: {
      status: DealStatus.AWAITING_CUSTOMER_DEPOSIT,
      title: body.title.trim(),
      description: body.description.trim(),
      amount,
      currency: body.currency,
      deadline,
      depositPercent,
      executorUsername: normalizeUsername(body.executorUsername),
      customerId: userId,
    },
    include: { customer: true, executor: true },
  });

  return enrichDealDto(deal);
}

function requireWallet(user: User) {
  if (!user.walletAddress) {
    throw new HTTPException(400, { message: 'Wallet must be connected' });
  }
  return user.walletAddress;
}

async function recordMockTx(
  dealId: string,
  type: string,
  walletAddress: string,
  amount?: Decimal,
) {
  return prisma.mockTransaction.create({
    data: {
      dealId,
      type,
      mockTxHash: mockTxHash(),
      walletAddress,
      amount: amount ?? null,
    },
  });
}

export async function mockCustomerDeposit(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.customerId !== userId) {
    throw new HTTPException(403, { message: 'Only customer can deposit escrow' });
  }
  if (deal.status !== DealStatus.AWAITING_CUSTOMER_DEPOSIT) {
    throw new HTTPException(400, { message: 'Invalid deal status for customer deposit' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const wallet = requireWallet(user);

  const updated = await prisma.$transaction(async (tx) => {
    await recordMockTx(deal.id, 'customer_escrow', wallet, deal.amount);
    return tx.deal.update({
      where: { id: deal.id },
      data: { status: DealStatus.AWAITING_EXECUTOR },
      include: { customer: true, executor: true },
    });
  });

  void notifyDealInvite(updated.executorUsername, updated.title, updated.id).catch((err) =>
    console.error('[notify] invite after deposit', err),
  );

  return enrichDealDto(updated);
}

export async function acceptDeal(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.status !== DealStatus.AWAITING_EXECUTOR) {
    throw new HTTPException(400, { message: 'Deal is not awaiting executor' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const username = user.username?.toLowerCase();
  if (!username || normalizeUsername(username) !== deal.executorUsername) {
    throw new HTTPException(403, { message: 'Not invited as executor' });
  }

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data: {
      executorId: userId,
      status: DealStatus.AWAITING_EXECUTOR_DEPOSIT,
    },
    include: { customer: true, executor: true },
  });

  return toDealDto(updated);
}

export async function mockExecutorDeposit(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.executorId !== userId) {
    throw new HTTPException(403, { message: 'Only executor can deposit' });
  }
  if (deal.status !== DealStatus.AWAITING_EXECUTOR_DEPOSIT) {
    throw new HTTPException(400, { message: 'Invalid deal status for executor deposit' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const wallet = requireWallet(user);
  const deposit = depositAmount(deal.amount, deal.depositPercent);

  const updated = await prisma.$transaction(async (tx) => {
    await recordMockTx(deal.id, 'executor_deposit', wallet, deposit);
    return tx.deal.update({
      where: { id: deal.id },
      data: { status: DealStatus.ACTIVE },
      include: { customer: true, executor: true },
    });
  });

  void ensureArchiveTopic(updated.id).catch((err) => console.error('[archive]', err));

  return toDealDto(updated);
}

export async function cancelDeal(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.customerId !== userId) {
    throw new HTTPException(403, { message: 'Only customer can cancel' });
  }
  if (deal.status !== DealStatus.AWAITING_EXECUTOR) {
    throw new HTTPException(400, { message: 'Can only cancel before executor accepts' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const wallet = user.walletAddress;

  const updated = await prisma.$transaction(async (tx) => {
    if (wallet) {
      await tx.mockTransaction.create({
        data: {
          dealId: deal.id,
          type: 'refund',
          mockTxHash: mockTxHash(),
          walletAddress: wallet,
          amount: deal.amount,
        },
      });
    }
    return tx.deal.update({
      where: { id: deal.id },
      data: { status: DealStatus.CANCELLED, ...closedAtNow() },
      include: { customer: true, executor: true },
    });
  });

  return toDealDto(updated);
}

export async function listMessages(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (
    deal.status !== DealStatus.ACTIVE &&
    deal.status !== DealStatus.AWAITING_ACCEPTANCE &&
    deal.status !== DealStatus.RENEGOTIATION &&
    deal.status !== DealStatus.GRACE_PERIOD &&
    deal.status !== DealStatus.DISPUTED
  ) {
    throw new HTTPException(400, { message: 'Chat is not available for this deal status' });
  }

  const messages = await prisma.message.findMany({
    where: { dealId },
    include: { sender: true },
    orderBy: { createdAt: 'asc' },
  });
  return messages.map(toMessageDto);
}

export async function postMessage(dealId: string, userId: string, body: string) {
  const deal = await getDealForUser(dealId, userId);
  if (
    deal.status !== DealStatus.ACTIVE &&
    deal.status !== DealStatus.AWAITING_ACCEPTANCE &&
    deal.status !== DealStatus.RENEGOTIATION &&
    deal.status !== DealStatus.GRACE_PERIOD &&
    deal.status !== DealStatus.DISPUTED
  ) {
    throw new HTTPException(400, { message: 'Chat is not available' });
  }

  const trimmed = body.trim();
  if (!trimmed) throw new HTTPException(400, { message: 'Message body required' });

  const message = await prisma.message.create({
    data: { dealId, senderId: userId, body: trimmed },
    include: { sender: true },
  });

  void mirrorMessageToArchive(deal, message, message.sender).catch((err) =>
    console.error('[archive] mirror', err),
  );
  void notifyNewChatMessage(deal, userId, trimmed).catch((err) =>
    console.error('[notify] chat', err),
  );

  return toMessageDto(message);
}

export async function uploadResult(
  dealId: string,
  userId: string,
  data: { note: string; url?: string },
) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.executorId !== userId) {
    throw new HTTPException(403, { message: 'Only executor can upload result' });
  }
  if (deal.status !== DealStatus.ACTIVE && deal.status !== DealStatus.GRACE_PERIOD) {
    throw new HTTPException(400, { message: 'Cannot upload result in current status' });
  }

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data: {
      resultNote: data.note.trim(),
      resultUrl: data.url?.trim() || null,
      status: DealStatus.AWAITING_ACCEPTANCE,
      graceStartedAt: null,
    },
    include: { customer: true, executor: true },
  });

  return toDealDto(updated);
}

export async function processAcceptance(
  dealId: string,
  userId: string,
  body: AcceptanceRequest,
) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.customerId !== userId) {
    throw new HTTPException(403, { message: 'Only customer can accept' });
  }
  if (
    deal.status !== DealStatus.AWAITING_ACCEPTANCE &&
    deal.status !== DealStatus.RENEGOTIATION
  ) {
    throw new HTTPException(400, { message: 'Deal is not awaiting acceptance' });
  }

  if (body.type === 'full') {
    const customer = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const wallet = deal.executor?.walletAddress ?? customer.walletAddress ?? 'unknown';

    const updated = await prisma.$transaction(async (tx) => {
      await tx.mockTransaction.create({
        data: {
          dealId: deal.id,
          type: 'release_full',
          mockTxHash: mockTxHash(),
          walletAddress: wallet,
          amount: deal.amount,
        },
      });
      return tx.deal.update({
        where: { id: deal.id },
        data: {
          status: DealStatus.COMPLETED,
          agreedAmount: deal.amount,
          ...closedAtNow(),
        },
        include: { customer: true, executor: true },
      });
    });
    return toDealDto(updated);
  }

  if (!body.amount) {
    throw new HTTPException(400, { message: 'Partial amount required' });
  }

  const partial = new Decimal(body.amount);
  if (partial.lte(0) || partial.gte(deal.amount)) {
    throw new HTTPException(400, {
      message: 'Partial amount must be greater than 0 and less than deal amount',
    });
  }

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data: {
      status: DealStatus.RENEGOTIATION,
      agreedAmount: partial,
    },
    include: { customer: true, executor: true },
  });

  return toDealDto(updated);
}

export async function executorAgreeRenegotiation(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.executorId !== userId) {
    throw new HTTPException(403, { message: 'Only executor can agree' });
  }
  if (deal.status !== DealStatus.RENEGOTIATION || !deal.agreedAmount) {
    throw new HTTPException(400, { message: 'No renegotiation pending' });
  }

  const wallet = deal.executor?.walletAddress ?? 'unknown';
  const updated = await prisma.$transaction(async (tx) => {
    await tx.mockTransaction.create({
      data: {
        dealId: deal.id,
        type: 'release_partial',
        mockTxHash: mockTxHash(),
        walletAddress: wallet,
        amount: deal.agreedAmount,
      },
    });
    return tx.deal.update({
      where: { id: deal.id },
      data: { status: DealStatus.COMPLETED, ...closedAtNow() },
      include: { customer: true, executor: true },
    });
  });

  return toDealDto(updated);
}

export async function openDispute(
  dealId: string,
  userId: string,
  body: OpenDisputeRequest,
) {
  const deal = await getDealForUser(dealId, userId);
  const isCustomer = deal.customerId === userId;
  const isExecutor = deal.executorId === userId;

  if (!isCustomer && !isExecutor) {
    throw new HTTPException(403, { message: 'Not a participant' });
  }

  const allowedStatuses: DealStatus[] = [
    DealStatus.AWAITING_ACCEPTANCE,
    DealStatus.RENEGOTIATION,
    DealStatus.ACTIVE,
    DealStatus.GRACE_PERIOD,
  ];
  if (!allowedStatuses.includes(deal.status as DealStatus)) {
    throw new HTTPException(400, { message: 'Cannot open dispute in current status' });
  }

  if (isCustomer && (body.sliderPercent < 0 || body.sliderPercent > 100)) {
    throw new HTTPException(400, { message: 'Customer slider must be 0-100' });
  }
  if (isExecutor && (body.sliderPercent < 1 || body.sliderPercent > 100)) {
    throw new HTTPException(400, { message: 'Executor slider must be 1-100' });
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.dispute.upsert({
      where: { dealId: deal.id },
      create: {
        dealId: deal.id,
        initiatorId: userId,
        sliderPercent: body.sliderPercent,
        reason: body.reason?.trim() || null,
        status: DisputeStatus.AI_PENDING,
      },
      update: {
        initiatorId: userId,
        sliderPercent: body.sliderPercent,
        reason: body.reason?.trim() || null,
        status: DisputeStatus.AI_PENDING,
        appealReason: null,
        mockAiResult: Prisma.JsonNull,
        adminRefundPercent: null,
        adminResolvedAt: null,
        adminResolvedById: null,
        resolvedAt: null,
      },
    });
    return tx.deal.update({
      where: { id: deal.id },
      data: { status: DealStatus.DISPUTED },
      include: { customer: true, executor: true },
    });
  });

  return toDealDto(updated);
}

export async function mockResolveDispute(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.status !== DealStatus.DISPUTED) {
    throw new HTTPException(400, { message: 'Deal is not disputed' });
  }

  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });
  if (dispute.status !== DisputeStatus.AI_PENDING) {
    throw new HTTPException(400, { message: 'Dispute is not awaiting AI resolution' });
  }

  const refundPercent = dispute.sliderPercent;
  const mockResult: MockAiResult = {
    unanimous: true,
    refundPercent,
    summary: `Mock AI unanimous decision: ${refundPercent}% refund to customer.`,
    arbiters: [
      { name: 'Gastón', refundPercent },
      { name: 'Germán', refundPercent },
      { name: 'Clemón', refundPercent },
    ],
  };

  await new Promise((r) => setTimeout(r, 2000));

  const updatedDispute = await prisma.dispute.update({
    where: { dealId: deal.id },
    data: { mockAiResult: mockResult as unknown as Prisma.InputJsonValue },
  });

  return {
    deal: toDealDto(deal),
    dispute: toDisputeDto(updatedDispute),
  };
}

export async function acceptAiDisputeResolution(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.status !== DealStatus.DISPUTED) {
    throw new HTTPException(400, { message: 'Deal is not disputed' });
  }

  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });
  if (dispute.status !== DisputeStatus.AI_PENDING || !dispute.mockAiResult) {
    throw new HTTPException(400, { message: 'No AI decision to accept' });
  }

  const mockResult = dispute.mockAiResult as unknown as MockAiResult;
  const refundPercent = mockResult.refundPercent;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.dispute.update({
      where: { dealId: deal.id },
      data: {
        status: DisputeStatus.RESOLVED,
        resolvedAt: new Date(),
      },
    });
    return executeDisputeRelease(deal, refundPercent, tx);
  });

  const finalDispute = await prisma.dispute.findUniqueOrThrow({ where: { dealId } });
  return { deal: toDealDto(updated), dispute: toDisputeDto(finalDispute) };
}

export async function appealDispute(
  dealId: string,
  userId: string,
  reason?: string,
) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.status !== DealStatus.DISPUTED) {
    throw new HTTPException(400, { message: 'Deal is not disputed' });
  }

  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });

  const allowedStatuses: string[] = [DisputeStatus.AI_PENDING];
  if (!allowedStatuses.includes(dispute.status)) {
    throw new HTTPException(400, { message: 'Cannot appeal in current dispute status' });
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.dispute.update({
      where: { dealId: deal.id },
      data: {
        status: DisputeStatus.ADMIN_PENDING,
        appealReason: reason?.trim() || 'Appeal to admin',
      },
    });
    return tx.deal.update({
      where: { id: deal.id },
      data: { status: DealStatus.DISPUTED },
      include: { customer: true, executor: true },
    });
  });

  const finalDispute = await prisma.dispute.findUniqueOrThrow({ where: { dealId } });
  return { deal: toDealDto(updated), dispute: toDisputeDto(finalDispute) };
}

export async function getDispute(dealId: string, userId: string) {
  await getDealForUser(dealId, userId);
  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });
  return toDisputeDto(dispute);
}

export async function processGracePeriodTransitions() {
  const now = new Date();
  const deals = await prisma.deal.findMany({
    where: {
      OR: [
        {
          status: DealStatus.ACTIVE,
          deadline: { lt: now },
          resultNote: null,
        },
        {
          status: DealStatus.AWAITING_ACCEPTANCE,
          deadline: { lt: now },
        },
      ],
    },
    include: { executor: true },
  });

  for (const deal of deals) {
    if (deal.status === DealStatus.ACTIVE && !deal.graceStartedAt) {
      await prisma.deal.update({
        where: { id: deal.id },
        data: { status: DealStatus.GRACE_PERIOD, graceStartedAt: now },
      });
    }
  }

  const graceCutoff = new Date(now.getTime() - config.gracePeriodDays * 86400000);
  const graceDeals = await prisma.deal.findMany({
    where: {
      status: DealStatus.GRACE_PERIOD,
      graceStartedAt: { lte: graceCutoff },
    },
    include: { executor: true },
  });

  for (const deal of graceDeals) {
    const wallet = deal.executor?.walletAddress ?? 'unknown';
    await prisma.$transaction(async (tx) => {
      await tx.mockTransaction.create({
        data: {
          dealId: deal.id,
          type: 'auto_release',
          mockTxHash: mockTxHash(),
          walletAddress: wallet,
          amount: deal.amount,
        },
      });
      await tx.deal.update({
        where: { id: deal.id },
        data: {
          status: DealStatus.COMPLETED,
          agreedAmount: deal.amount,
          ...closedAtNow(),
        },
      });
    });
  }

  return { graceStarted: deals.length, autoReleased: graceDeals.length };
}

export async function listMockTransactions(dealId: string, userId: string) {
  await getDealForUser(dealId, userId);
  const txs = await prisma.mockTransaction.findMany({
    where: { dealId },
    orderBy: { createdAt: 'desc' },
  });
  return txs.map(toMockTxDto);
}
