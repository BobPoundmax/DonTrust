import {
  DealStatus,
  DisputeStatus,
  Currency,
  OFFER_DEPOSIT_TIMEOUT_HOURS,
  amountToChainUnits,
  isChatAvailable,
  type AcceptanceRequest,
  type CreateDealRequest,
  type DepositConfirmRequest,
  type MockAiResult,
  type OpenDisputeRequest,
  type UpdateOfferRequest,
} from '@dontrust/shared';
import { Prisma, type User } from '@prisma/client';
import { HTTPException } from 'hono/http-exception';
import { Decimal } from '@prisma/client/runtime/library';
import { config, isOpenRouterConfigured } from '../config.js';
import { runBlockchainRead } from '../lib/blockchainErrors.js';
import { prisma } from '../db.js';
import { executeDisputeRelease } from './admin.js';
import { getPlatformDepositPercent, getPlatformGracePeriodDays } from './platform.js';
import {
  deployEscrowFailureMessage,
  cancelOnChainDeal,
  tryDeployDealEscrow,
  isEscrowOnChainReady,
  usesOnChainEscrow,
  verifyCustomerDepositOnChain,
  verifyExecutorDepositOnChain,
  verifyPartialPaymentOnChain,
  verifyReleaseCompleteOnChain,
  markDeliveredOnChain,
  setDisputedOnChain,
} from './blockchain/index.js';
import { fetchVaultDealForDeal } from './blockchain/vaultState.js';
import { syncDealFromVault } from './blockchain/vaultSync.js';
import {
  computeEffectiveWorkDeadlineAt,
  resolveSettlementSnapshot,
} from './settlementFields.js';
import {
  depositAmount,
  mockTxHash,
  normalizeUsername,
  toDealDto,
  toDisputeDto,
  toDisputeEvidenceDto,
  toMessageDto,
  toMockTxDto,
} from '../lib/mappers.js';
import { enrichDealDto, enrichDealDtos } from '../lib/inviteLink.js';
import {
  ensureArchiveTopic,
  mirrorAuditToArchive,
  mirrorMessageToArchive,
} from './archive.js';
import {
  notifyAiResolved,
  notifyDealInvite,
  notifyDisputeAppealed,
  notifyDisputeOpened,
  notifyGraceStarted,
  notifyNewChatMessage,
} from './notifications.js';
import { runMessageModeration } from './moderator.js';
import { scheduleArbitration } from './ai/arbitration.js';
import { debugLog, walletHint } from '../lib/debugLog.js';
import { maskWalletAddress, tonAddressesEqual } from '../lib/walletAddress.js';
import { downloadTelegramFile, getTelegramFile, sendDocumentToTopic, sendPhotoToTopic } from '../lib/telegramBot.js';

const OPEN_STATUSES: DealStatus[] = [
  DealStatus.DRAFT,
  DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  DealStatus.AWAITING_EXECUTOR,
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
];

function assertChatAvailable(status: string) {
  if (!isChatAvailable(status)) {
    throw new HTTPException(400, { message: 'Chat is not available for this deal status' });
  }
}

async function incrementSummaryCounter(dealId: string) {
  await prisma.deal.update({
    where: { id: dealId },
    data: { messagesSinceSummary: { increment: 1 } },
  });
}

function closedAtNow() {
  return { closedAt: new Date() };
}

export async function upsertUserFromTelegram(data: {
  telegramId: string;
  username?: string;
  firstName?: string;
}): Promise<User> {
  const updateData: { username?: string | null; firstName?: string | null } = {};
  if (data.username !== undefined) updateData.username = data.username ?? null;
  if (data.firstName !== undefined) updateData.firstName = data.firstName ?? null;

  return prisma.user.upsert({
    where: { telegramId: data.telegramId },
    create: {
      telegramId: data.telegramId,
      username: data.username ?? null,
      firstName: data.firstName ?? null,
    },
    update: updateData,
  });
}

export async function updateWallet(userId: string, walletAddress: string | null) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { walletAddress },
  });

  debugLog(
    'deals.ts:updateWallet',
    'wallet synced to API',
    {
      userId,
      username: user.username,
      wallet: walletHint(walletAddress),
      cleared: walletAddress === null,
    },
    'A',
  );

  if (walletAddress) {
    void retryEscrowDeployForUser(userId).catch((err) =>
      console.error('[blockchain] retry escrow after wallet connect', err),
    );
  }

  return user;
}

async function retryEscrowDeployForUser(userId: string) {
  if (config.mockBlockchain) return;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return;

  const pendingStatuses = [
    DealStatus.DRAFT,
    DealStatus.AWAITING_CUSTOMER_DEPOSIT,
    DealStatus.AWAITING_EXECUTOR,
  ];
  const orFilters: Prisma.DealWhereInput[] = [
    {
      customerId: userId,
      status: { in: pendingStatuses },
      escrowContractAddress: null,
    },
  ];

  if (user.username) {
    orFilters.push({
      executorUsername: normalizeUsername(user.username),
      status: { in: pendingStatuses },
      escrowContractAddress: null,
    });
  }

  const deals = await prisma.deal.findMany({
    where: { OR: orFilters },
    include: { customer: true, executor: true },
  });

  for (const deal of deals) {
    const result = await tryDeployDealEscrow(deal);
    if (!result.ok) {
      console.warn('[blockchain] retry after wallet connect failed', deal.id, result);
    }
  }
}

async function reloadDealWithParticipants(dealId: string) {
  return prisma.deal.findUniqueOrThrow({
    where: { id: dealId },
    include: { customer: true, executor: true },
  });
}

const ESCROW_DEPLOY_STATUSES: DealStatus[] = [
  DealStatus.DRAFT,
  DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  DealStatus.AWAITING_EXECUTOR,
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
];

/** Best-effort deploy when both wallets are known; never throws. */
export async function ensureDealEscrowDeployed(
  deal: Prisma.DealGetPayload<{ include: { customer: true; executor: true } }>,
) {
  if (config.mockBlockchain || deal.escrowContractAddress) return deal;
  if (!ESCROW_DEPLOY_STATUSES.includes(deal.status as DealStatus)) return deal;

  const result = await tryDeployDealEscrow(deal);
  debugLog(
    'deals.ts:ensureDealEscrowDeployed',
    result.ok ? 'auto deploy succeeded' : 'auto deploy failed',
    {
      dealId: deal.id,
      ok: result.ok,
      error: result.ok ? null : result.error,
      detail: result.ok ? null : ('detail' in result ? result.detail : null),
    },
    'G',
  );
  if (!result.ok) return deal;
  return reloadDealWithParticipants(deal.id);
}

export async function retryDealEscrowDeploy(dealId: string, userId: string) {
  await getDealForUser(dealId, userId);

  if (config.mockBlockchain) {
    const deal = await reloadDealWithParticipants(dealId);
    return enrichDealDto(deal);
  }

  const full = await reloadDealWithParticipants(dealId);
  debugLog(
    'deals.ts:retryDealEscrowDeploy',
    'retry escrow requested',
    {
      dealId,
      userId,
      status: full.status,
      executorUsername: full.executorUsername,
      hasEscrowAddress: Boolean(full.escrowContractAddress),
    },
    'E',
  );
  const result = await tryDeployDealEscrow(full);

  if (!result.ok) {
    const message = deployEscrowFailureMessage(result, full.executorUsername);
    debugLog(
      'deals.ts:retryDealEscrowDeploy',
      'retry escrow failed',
      { dealId, error: result.error, detail: 'detail' in result ? result.detail : null, message },
      'D',
    );
    throw new HTTPException(400, {
      message,
    });
  }

  const updated = await reloadDealWithParticipants(dealId);
  return enrichDealDto(updated);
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
      status: { in: [DealStatus.DRAFT, DealStatus.AWAITING_EXECUTOR] },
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

  const inviteVisibleStatuses: DealStatus[] = [DealStatus.DRAFT, DealStatus.AWAITING_EXECUTOR];
  const isInvitee =
    inviteVisibleStatuses.includes(deal.status as DealStatus) &&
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
  const gracePeriodDays = await getPlatformGracePeriodDays();
  const depositDeadlineAt = new Date(Date.now() + OFFER_DEPOSIT_TIMEOUT_HOURS * 3_600_000);

  const deal = await prisma.deal.create({
    data: {
      status: DealStatus.DRAFT,
      title: body.title.trim(),
      description: body.description.trim(),
      amount,
      currency: body.currency,
      deadline,
      depositPercent,
      gracePeriodDays,
      depositDeadlineAt,
      executorUsername: normalizeUsername(body.executorUsername),
      customerId: userId,
    },
    include: { customer: true, executor: true },
  });

  void notifyDealInvite(deal.executorUsername, deal.title, deal.id).catch((err) =>
    console.error('[notify] invite after offer create', err),
  );

  return enrichDealDto(deal);
}

export async function updateOffer(dealId: string, userId: string, body: UpdateOfferRequest) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.customerId !== userId) {
    throw new HTTPException(403, { message: 'Only customer can edit offer' });
  }
  if (deal.status !== DealStatus.DRAFT) {
    throw new HTTPException(400, { message: 'Offer can only be edited before escrow is locked' });
  }

  const data: Prisma.DealUpdateInput = {};

  if (body.title !== undefined) {
    const title = body.title.trim();
    if (!title) throw new HTTPException(400, { message: 'Title is required' });
    data.title = title;
  }

  if (body.description !== undefined) {
    const description = body.description.trim();
    if (!description) throw new HTTPException(400, { message: 'Description is required' });
    data.description = description;
  }

  if (body.amount !== undefined) {
    const amount = new Decimal(body.amount);
    if (amount.lte(0)) {
      throw new HTTPException(400, { message: 'Amount must be positive' });
    }
    data.amount = amount;
  }

  if (body.deadline !== undefined) {
    const deadline = new Date(body.deadline);
    if (Number.isNaN(deadline.getTime()) || deadline <= new Date()) {
      throw new HTTPException(400, { message: 'Deadline must be in the future' });
    }
    data.deadline = deadline;
  }

  if (body.executorUsername !== undefined) {
    const executorUsername = normalizeUsername(body.executorUsername);
    if (!executorUsername) {
      throw new HTTPException(400, { message: 'Executor username is required' });
    }
    data.executorUsername = executorUsername;
  }

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data,
    include: { customer: true, executor: true },
  });

  return enrichDealDto(updated);
}

function requireWallet(user: User) {
  if (!user.walletAddress) {
    throw new HTTPException(400, { message: 'Wallet must be connected' });
  }
  return user.walletAddress;
}

async function verifyOnChainOrThrow(
  verify: () => Promise<boolean>,
  pendingMessage: string,
): Promise<void> {
  const verified = await runBlockchainRead(verify);
  if (!verified) {
    throw new HTTPException(408, { message: pendingMessage });
  }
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
  if (!config.mockBlockchain) {
    throw new HTTPException(410, {
      message: 'Use POST /deals/:id/deposits/customer/confirm',
    });
  }

  const deal = await getDealForUser(dealId, userId);
  if (deal.customerId !== userId) {
    throw new HTTPException(403, { message: 'Only customer can deposit escrow' });
  }
  if (deal.status !== DealStatus.DRAFT && deal.status !== DealStatus.AWAITING_CUSTOMER_DEPOSIT) {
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

export async function confirmCustomerDeposit(
  dealId: string,
  userId: string,
  _body?: DepositConfirmRequest,
) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.customerId !== userId) {
    throw new HTTPException(403, { message: 'Only customer can deposit escrow' });
  }
  if (deal.status !== DealStatus.DRAFT && deal.status !== DealStatus.AWAITING_CUSTOMER_DEPOSIT) {
    throw new HTTPException(400, { message: 'Invalid deal status for customer deposit' });
  }

  if (config.mockBlockchain) {
    return mockCustomerDeposit(dealId, userId);
  }

  const executorUser = await prisma.user.findFirst({
    where: {
      username: { equals: deal.executorUsername, mode: 'insensitive' },
    },
  });
  if (!executorUser?.walletAddress) {
    throw new HTTPException(400, {
      message: `Executor @${deal.executorUsername} must open Don Trust and connect a wallet before you lock escrow.`,
    });
  }

  let escrowDeal = await reloadDealWithParticipants(deal.id);
  if (!escrowDeal.escrowContractAddress) {
    const full = await reloadDealWithParticipants(deal.id);
    const deploy = await tryDeployDealEscrow(full);
    if (!deploy.ok) {
      throw new HTTPException(400, {
        message: deployEscrowFailureMessage(deploy, full.executorUsername),
      });
    }
    escrowDeal = await reloadDealWithParticipants(deal.id);
  }

  if (!escrowDeal.escrowContractAddress) {
    throw new HTTPException(400, { message: 'Escrow contract is not deployed yet' });
  }

  const escrowLive = await isEscrowOnChainReady(escrowDeal.escrowContractAddress);
  if (!escrowLive) {
    throw new HTTPException(400, {
      message:
        'Escrow contract is not active on chain. Funds were not locked — tap Retry escrow setup, then try again.',
    });
  }

  await verifyOnChainOrThrow(
    () => verifyCustomerDepositOnChain(escrowDeal),
    'Vault has not recorded your escrow yet. This usually takes under a minute on testnet.',
  );

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const wallet = requireWallet(user);

  const updated = await prisma.$transaction(async (tx) => {
    await recordMockTx(escrowDeal.id, 'customer_escrow', wallet, escrowDeal.amount);
    return tx.deal.update({
      where: { id: escrowDeal.id },
      data: { status: DealStatus.AWAITING_EXECUTOR },
      include: { customer: true, executor: true },
    });
  });

  void notifyDealInvite(updated.executorUsername, updated.title, updated.id).catch((err) =>
    console.error('[notify] invite after deposit', err),
  );

  return runBlockchainRead(() => enrichDealDto(updated));
}

export async function confirmExecutorDeposit(
  dealId: string,
  userId: string,
  _body?: DepositConfirmRequest,
) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.executorId !== userId) {
    throw new HTTPException(403, { message: 'Only executor can deposit' });
  }
  if (deal.status !== DealStatus.AWAITING_EXECUTOR_DEPOSIT) {
    throw new HTTPException(400, { message: 'Invalid deal status for executor deposit' });
  }

  if (config.mockBlockchain) {
    return mockExecutorDeposit(dealId, userId);
  }

  if (!deal.escrowContractAddress) {
    throw new HTTPException(400, { message: 'Escrow contract is not deployed yet' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const wallet = requireWallet(user);
  const vaultDeal = deal.escrowContractAddress
    ? await runBlockchainRead(() => fetchVaultDealForDeal(deal))
    : null;
  const onChainExecutor = vaultDeal?.executorAddress ?? null;
  if (onChainExecutor && !tonAddressesEqual(onChainExecutor, wallet)) {
    throw new HTTPException(400, {
      message: `Your connected wallet does not match the escrow contract (${maskWalletAddress(onChainExecutor)}). Connect that wallet before paying the deposit.`,
    });
  }

  await verifyOnChainOrThrow(
    () => verifyExecutorDepositOnChain(deal),
    onChainExecutor
      ? `Vault has not recorded the platform fee yet. Send from ${maskWalletAddress(onChainExecutor)} — this usually takes under a minute on testnet.`
      : 'Vault has not recorded the platform fee yet. This usually takes under a minute on testnet.',
  );

  const deposit = depositAmount(deal.amount, deal.depositPercent);

  const updated = await prisma.$transaction(async (tx) => {
    await recordMockTx(deal.id, 'executor_deposit', wallet, deposit);
    return tx.deal.update({
      where: { id: deal.id },
      data: { status: DealStatus.ACTIVE, depositDeadlineAt: null },
      include: { customer: true, executor: true },
    });
  });

  void ensureArchiveTopic(updated.id).catch((err) => console.error('[archive]', err));

  return runBlockchainRead(() => enrichDealDto(updated));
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

  const wallet = requireWallet(user);
  if (!config.mockBlockchain && deal.escrowContractAddress) {
    const vaultDeal = await runBlockchainRead(() => fetchVaultDealForDeal(deal));
    if (vaultDeal?.executorAddress) {
      const onChainExecutor = vaultDeal.executorAddress;
      if (!tonAddressesEqual(onChainExecutor, wallet)) {
        throw new HTTPException(400, {
          message: `Your connected wallet does not match the escrow contract (${maskWalletAddress(onChainExecutor)}). Connect that wallet or ask the customer to cancel and recreate the offer.`,
        });
      }
    }
  }

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data: {
      executorId: userId,
      status: DealStatus.AWAITING_EXECUTOR_DEPOSIT,
    },
    include: { customer: true, executor: true },
  });

  await tryDeployDealEscrow(updated);

  const fresh = await reloadDealWithParticipants(updated.id);
  return runBlockchainRead(() => enrichDealDto(fresh));
}

export async function mockExecutorDeposit(dealId: string, userId: string) {
  if (!config.mockBlockchain) {
    throw new HTTPException(410, {
      message: 'Use POST /deals/:id/deposits/executor/confirm',
    });
  }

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
      data: { status: DealStatus.ACTIVE, depositDeadlineAt: null },
      include: { customer: true, executor: true },
    });
  });

  void ensureArchiveTopic(updated.id).catch((err) => console.error('[archive]', err));

  return enrichDealDto(updated);
}

async function customerEscrowLockedOnChain(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return false;
  return verifyCustomerDepositOnChain(deal);
}

export async function reconcileDealStatusWithChain(
  deal: Prisma.DealGetPayload<{ include: { customer: true; executor: true } }>,
) {
  return syncDealFromVault(deal);
}

export async function cancelDeal(dealId: string, userId: string) {
  const deal = await reconcileDealStatusWithChain(await getDealForUser(dealId, userId));
  if (deal.customerId !== userId) {
    throw new HTTPException(403, { message: 'Only customer can cancel' });
  }
  const cancellableStatuses: DealStatus[] = [
    DealStatus.DRAFT,
    DealStatus.AWAITING_CUSTOMER_DEPOSIT,
    DealStatus.AWAITING_EXECUTOR,
    DealStatus.AWAITING_EXECUTOR_DEPOSIT,
  ];
  if (!cancellableStatuses.includes(deal.status as DealStatus)) {
    throw new HTTPException(400, { message: 'Can only cancel before the deal is active' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const wallet = user.walletAddress;
  const needsRefund = await customerEscrowLockedOnChain(deal);
  const onChainRefundTx = needsRefund ? await cancelOnChainDeal(deal) : null;

  const updated = await prisma.$transaction(async (tx) => {
    if (needsRefund && wallet) {
      await tx.mockTransaction.create({
        data: {
          dealId: deal.id,
          type: 'refund',
          mockTxHash: onChainRefundTx ?? mockTxHash(),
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

export async function declineOffer(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.status !== DealStatus.DRAFT) {
    throw new HTTPException(400, { message: 'Can only decline offers before escrow is locked' });
  }
  if (deal.customerId === userId) {
    throw new HTTPException(403, { message: 'Only invited executor can decline' });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const username = user.username?.toLowerCase();
  if (!username || normalizeUsername(username) !== deal.executorUsername) {
    throw new HTTPException(403, { message: 'Not invited as executor' });
  }

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data: { status: DealStatus.CANCELLED, ...closedAtNow() },
    include: { customer: true, executor: true },
  });

  return toDealDto(updated);
}

export async function listMessages(dealId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  assertChatAvailable(deal.status);

  const messages = await prisma.message.findMany({
    where: { dealId },
    include: { sender: true },
    orderBy: { createdAt: 'asc' },
  });
  return messages.map(toMessageDto);
}

export async function postMessage(dealId: string, userId: string, body: string) {
  const deal = await getDealForUser(dealId, userId);
  assertChatAvailable(deal.status);

  const trimmed = body.trim();
  if (!trimmed) throw new HTTPException(400, { message: 'Message body required' });

  const message = await prisma.message.create({
    data: { dealId, senderId: userId, body: trimmed },
    include: { sender: true },
  });

  void incrementSummaryCounter(dealId);
  void mirrorMessageToArchive(deal, message, message.sender).catch((err) =>
    console.error('[archive] mirror', err),
  );
  void notifyNewChatMessage(deal, userId, trimmed).catch((err) =>
    console.error('[notify] chat', err),
  );
  void runMessageModeration(deal, message, message.sender).catch((err) =>
    console.error('[moderator]', err),
  );

  return toMessageDto(message);
}

export async function postMessageWithAttachment(
  dealId: string,
  userId: string,
  file: { buffer: Buffer; name: string; mimeType: string },
  body?: string,
) {
  const deal = await getDealForUser(dealId, userId);
  assertChatAvailable(deal.status);

  if (file.buffer.length > config.maxAttachmentBytes) {
    throw new HTTPException(400, {
      message: `File too large (max ${Math.round(config.maxAttachmentBytes / 1024 / 1024)} MB)`,
    });
  }

  await ensureArchiveTopic(dealId);
  const refreshed = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  if (!refreshed.archiveForumChatId || refreshed.archiveThreadId == null) {
    throw new HTTPException(503, {
      message: 'File uploads require archive forum (ARCHIVE_FORUM_LIST_IDS)',
    });
  }

  const isPhoto = file.mimeType.startsWith('image/');
  const attachmentType = isPhoto ? 'photo' : 'document';
  const caption = body?.trim() || undefined;

  let telegramFileId: string;
  if (isPhoto) {
    telegramFileId = await sendPhotoToTopic(
      refreshed.archiveForumChatId,
      refreshed.archiveThreadId,
      file.buffer,
      file.name,
      file.mimeType,
      caption,
    );
  } else {
    telegramFileId = await sendDocumentToTopic(
      refreshed.archiveForumChatId,
      refreshed.archiveThreadId,
      file.buffer,
      file.name,
      file.mimeType,
      caption,
    );
  }

  const message = await prisma.message.create({
    data: {
      dealId,
      senderId: userId,
      body: caption ?? null,
      attachmentType,
      attachmentName: file.name,
      attachmentMimeType: file.mimeType,
      telegramFileId,
    },
    include: { sender: true },
  });

  void incrementSummaryCounter(dealId);
  const preview = caption || `[${attachmentType}: ${file.name}]`;
  void notifyNewChatMessage(deal, userId, preview).catch((err) =>
    console.error('[notify] chat', err),
  );
  if (caption) {
    void runMessageModeration(deal, message, message.sender).catch((err) =>
      console.error('[moderator]', err),
    );
  }

  return toMessageDto(message);
}

export async function editMessage(
  dealId: string,
  messageId: string,
  userId: string,
  body: string,
) {
  const deal = await getDealForUser(dealId, userId);
  assertChatAvailable(deal.status);

  const message = await prisma.message.findFirst({
    where: { id: messageId, dealId },
    include: { sender: true },
  });
  if (!message) throw new HTTPException(404, { message: 'Message not found' });
  if (message.senderId !== userId) {
    throw new HTTPException(403, { message: 'Only sender can edit' });
  }
  if (message.deletedAt) {
    throw new HTTPException(400, { message: 'Message is deleted' });
  }

  const trimmed = body.trim();
  if (!trimmed) throw new HTTPException(400, { message: 'Message body required' });

  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { body: trimmed, editedAt: new Date() },
    include: { sender: true },
  });

  void mirrorAuditToArchive(deal, 'edit', updated.sender, updated.editedAt!);
  return toMessageDto(updated);
}

export async function deleteMessage(dealId: string, messageId: string, userId: string) {
  const deal = await getDealForUser(dealId, userId);
  assertChatAvailable(deal.status);

  const message = await prisma.message.findFirst({
    where: { id: messageId, dealId },
    include: { sender: true },
  });
  if (!message) throw new HTTPException(404, { message: 'Message not found' });
  if (message.senderId !== userId) {
    throw new HTTPException(403, { message: 'Only sender can delete' });
  }
  if (message.deletedAt) {
    throw new HTTPException(400, { message: 'Message already deleted' });
  }

  const deletedAt = new Date();
  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { deletedAt, body: null },
    include: { sender: true },
  });

  void mirrorAuditToArchive(deal, 'delete', updated.sender, deletedAt);
  return toMessageDto(updated);
}

export async function getMessageAttachment(
  dealId: string,
  messageId: string,
  userId: string,
): Promise<{ buffer: Buffer; mimeType: string; name: string }> {
  await getDealForUser(dealId, userId);

  const message = await prisma.message.findFirst({
    where: { id: messageId, dealId, deletedAt: null },
  });
  if (!message?.telegramFileId) {
    throw new HTTPException(404, { message: 'Attachment not found' });
  }

  const file = await getTelegramFile(message.telegramFileId);
  if (!file.file_path) {
    throw new HTTPException(404, { message: 'File not available' });
  }

  const buffer = await downloadTelegramFile(file.file_path);
  return {
    buffer,
    mimeType: message.attachmentMimeType ?? 'application/octet-stream',
    name: message.attachmentName ?? 'file',
  };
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

  if (usesOnChainEscrow(deal)) {
    await markDeliveredOnChain(deal);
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

  return enrichDealDto(updated);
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
    deal.status !== DealStatus.RENEGOTIATION &&
    deal.status !== DealStatus.GRACE_PERIOD &&
    deal.status !== DealStatus.DISPUTED
  ) {
    throw new HTTPException(400, { message: 'Deal is not awaiting acceptance' });
  }

  if (body.type === 'full') {
    if (usesOnChainEscrow(deal)) {
      await verifyOnChainOrThrow(
        () => verifyReleaseCompleteOnChain(deal),
        'Vault has not recorded the release yet — confirm Release in your wallet, then try again.',
      );
    }

    const customer = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const wallet = deal.executor?.walletAddress ?? customer.walletAddress ?? 'unknown';

    const updated = await prisma.$transaction(async (tx) => {
      if (deal.status === DealStatus.DISPUTED) {
        await tx.dispute.updateMany({
          where: { dealId: deal.id, status: { not: DisputeStatus.RESOLVED } },
          data: { status: DisputeStatus.RESOLVED, resolvedAt: new Date() },
        });
      }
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
    return runBlockchainRead(() => enrichDealDto(updated));
  }

  if (!body.amount) {
    throw new HTTPException(400, { message: 'Partial amount required' });
  }

  const partial = new Decimal(body.amount);
  if (partial.lte(0) || partial.gt(deal.amount)) {
    throw new HTTPException(400, {
      message: 'Partial amount must be greater than 0 and not exceed deal amount',
    });
  }

  if (usesOnChainEscrow(deal)) {
    const partialUnits = amountToChainUnits(partial.toString(), deal.currency as Currency);
    await verifyOnChainOrThrow(
      () => verifyPartialPaymentOnChain(deal, partialUnits),
      'Vault has not recorded the partial payment yet — confirm PayPartial in your wallet, then try again.',
    );
    const vaultDeal = await runBlockchainRead(() => fetchVaultDealForDeal(deal));
    const completed = Boolean(vaultDeal && vaultDeal.balance === 0n);
    const executorWallet = deal.executor?.walletAddress ?? 'unknown';
    const updated = await prisma.$transaction(async (tx) => {
      await tx.mockTransaction.create({
        data: {
          dealId: deal.id,
          type: 'release_partial',
          mockTxHash: mockTxHash(),
          walletAddress: executorWallet,
          amount: partial,
        },
      });
      return tx.deal.update({
        where: { id: deal.id },
        data: {
          status: completed ? DealStatus.COMPLETED : DealStatus.AWAITING_ACCEPTANCE,
          agreedAmount: partial,
          ...(completed ? closedAtNow() : {}),
        },
        include: { customer: true, executor: true },
      });
    });
    return runBlockchainRead(() => enrichDealDto(updated));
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
  if (usesOnChainEscrow(deal)) {
    throw new HTTPException(410, {
      message: 'On-chain partial payments are settled by customer PayPartial and do not need executor agreement',
    });
  }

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

  if (usesOnChainEscrow(deal)) {
    await setDisputedOnChain(deal);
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
        aiProviderErrorAt: null,
        aiProviderErrorDetail: null,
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

  void notifyDisputeOpened(updated).catch((err) => console.error('[notify] dispute', err));
  scheduleDisputeResolution(deal.id);

  return enrichDealDto(updated);
}

function scheduleDisputeResolution(dealId: string): void {
  if (isOpenRouterConfigured()) {
    scheduleArbitration(dealId);
    return;
  }
  if (config.nodeEnv === 'development') {
    scheduleAutoMockResolve(dealId);
    return;
  }
  scheduleArbitration(dealId);
}

function scheduleAutoMockResolve(dealId: string): void {
  setTimeout(() => {
    void autoMockResolveDispute(dealId).catch((err) =>
      console.error('[dispute] auto mock resolve', dealId, err),
    );
  }, config.mockAiDelayMs);
}

async function buildMockAiResult(sliderPercent: number): Promise<MockAiResult> {
  return {
    unanimous: true,
    refundPercent: sliderPercent,
    summary: `Mock AI unanimous decision: ${sliderPercent}% refund to customer.`,
    arbiters: [
      { name: 'Gastón', refundPercent: sliderPercent },
      { name: 'Germán', refundPercent: sliderPercent },
      { name: 'Clemón', refundPercent: sliderPercent },
    ],
  };
}

async function autoMockResolveDispute(dealId: string) {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { customer: true, executor: true },
  });
  if (!deal || deal.status !== DealStatus.DISPUTED) return;

  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute || dispute.status !== DisputeStatus.AI_PENDING || dispute.mockAiResult) return;

  const mockResult = await buildMockAiResult(dispute.sliderPercent);
  await new Promise((r) => setTimeout(r, config.mockAiDelayMs));

  const fresh = await prisma.dispute.findUnique({ where: { dealId } });
  if (!fresh || fresh.status !== DisputeStatus.AI_PENDING || fresh.mockAiResult) return;

  await prisma.dispute.update({
    where: { dealId },
    data: { mockAiResult: mockResult as unknown as Prisma.InputJsonValue },
  });

  void notifyAiResolved(deal, mockResult.summary).catch((err) =>
    console.error('[notify] ai resolved', err),
  );
}

export async function mockResolveDispute(dealId: string, userId: string) {
  if (isOpenRouterConfigured()) {
    throw new HTTPException(400, { message: 'Mock resolve is disabled when OpenRouter is configured' });
  }
  if (config.nodeEnv !== 'development') {
    throw new HTTPException(403, { message: 'Mock resolve is only available in development' });
  }
  const deal = await getDealForUser(dealId, userId);
  if (deal.status !== DealStatus.DISPUTED) {
    throw new HTTPException(400, { message: 'Deal is not disputed' });
  }

  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });
  if (dispute.status !== DisputeStatus.AI_PENDING) {
    throw new HTTPException(400, { message: 'Dispute is not awaiting AI resolution' });
  }

  const mockResult = await buildMockAiResult(dispute.sliderPercent);
  await new Promise((r) => setTimeout(r, config.mockAiDelayMs));

  const updatedDispute = await prisma.dispute.update({
    where: { dealId: deal.id },
    data: { mockAiResult: mockResult as unknown as Prisma.InputJsonValue },
  });

  const fullDeal = await prisma.deal.findUniqueOrThrow({
    where: { id: deal.id },
    include: { customer: true, executor: true },
  });
  void notifyAiResolved(fullDeal, mockResult.summary).catch((err) =>
    console.error('[notify] ai resolved', err),
  );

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
  void notifyDisputeAppealed(updated).catch((err) => console.error('[notify] appeal', err));
  return { deal: toDealDto(updated), dispute: toDisputeDto(finalDispute) };
}

export async function getDispute(dealId: string, userId: string) {
  await getDealForUser(dealId, userId);
  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });
  return toDisputeDto(dispute);
}

/**
 * Starts the grace period once the deadline passes. EscrowVault v3.1 (ADR-0018)
 * removed oracle auto-release/auto-refund cron transactions — settlement after
 * grace is a direct on-chain action by customer (Release/RequestRemainder) or
 * executor (ClaimRemaining/DeclineRemaining). This
 * cron only flips the status so the UI can show grace-period banners/timers.
 */
export async function processGracePeriodTransitions() {
  const now = new Date();
  const deals = await prisma.deal.findMany({
    where: {
      graceStartedAt: null,
      OR: [
        { status: DealStatus.ACTIVE },
        { status: DealStatus.AWAITING_ACCEPTANCE },
      ],
    },
    include: { executor: true },
  });

  let graceStarted = 0;
  for (const deal of deals) {
    const snapshot = await resolveSettlementSnapshot(deal);
    const workDeadline = computeEffectiveWorkDeadlineAt(deal.deadline, snapshot.onChainDeadline);
    if (workDeadline > now) continue;

    const notifyGrace = !deal.graceStartedNotifySentAt;
    await prisma.deal.update({
      where: { id: deal.id },
      data: {
        status: DealStatus.GRACE_PERIOD,
        graceStartedAt: now,
        ...(notifyGrace ? { graceStartedNotifySentAt: now } : {}),
      },
    });
    if (notifyGrace) {
      await notifyGraceStarted({ ...deal, graceStartedAt: now });
    }
    graceStarted += 1;
  }

  return { graceStarted };
}

export async function listMockTransactions(dealId: string, userId: string) {
  await getDealForUser(dealId, userId);
  const txs = await prisma.mockTransaction.findMany({
    where: { dealId },
    orderBy: { createdAt: 'desc' },
  });
  return txs.map(toMockTxDto);
}

export async function listDisputeEvidence(dealId: string, userId: string) {
  await getDealForUser(dealId, userId);
  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });

  const evidence = await prisma.disputeEvidence.findMany({
    where: { disputeId: dispute.id },
    orderBy: { createdAt: 'asc' },
  });
  return evidence.map(toDisputeEvidenceDto);
}

export async function addDisputeEvidence(
  dealId: string,
  userId: string,
  data: { type: 'file' | 'link'; url?: string; name?: string },
  file?: { buffer: Buffer; name: string; mimeType: string },
) {
  const deal = await getDealForUser(dealId, userId);
  if (deal.status !== DealStatus.DISPUTED) {
    throw new HTTPException(400, { message: 'Deal is not disputed' });
  }

  const dispute = await prisma.dispute.findUnique({ where: { dealId } });
  if (!dispute) throw new HTTPException(404, { message: 'Dispute not found' });

  if (data.type === 'link') {
    if (!data.url?.trim()) {
      throw new HTTPException(400, { message: 'URL required for link evidence' });
    }
    const item = await prisma.disputeEvidence.create({
      data: {
        disputeId: dispute.id,
        uploadedById: userId,
        type: 'link',
        url: data.url.trim(),
        name: data.name?.trim() || data.url.trim(),
      },
    });
    return toDisputeEvidenceDto(item);
  }

  if (!file) {
    throw new HTTPException(400, { message: 'File required' });
  }
  if (file.buffer.length > config.maxAttachmentBytes) {
    throw new HTTPException(400, { message: 'File too large' });
  }

  await ensureArchiveTopic(dealId);
  const refreshed = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  if (!refreshed.archiveForumChatId || refreshed.archiveThreadId == null) {
    throw new HTTPException(503, { message: 'Archive forum required for file evidence' });
  }

  const isPhoto = file.mimeType.startsWith('image/');
  const telegramFileId = isPhoto
    ? await sendPhotoToTopic(
        refreshed.archiveForumChatId,
        refreshed.archiveThreadId,
        file.buffer,
        file.name,
        file.mimeType,
        `Evidence: ${file.name}`,
      )
    : await sendDocumentToTopic(
        refreshed.archiveForumChatId,
        refreshed.archiveThreadId,
        file.buffer,
        file.name,
        file.mimeType,
        `Evidence: ${file.name}`,
      );

  const item = await prisma.disputeEvidence.create({
    data: {
      disputeId: dispute.id,
      uploadedById: userId,
      type: 'file',
      name: file.name,
      telegramFileId,
    },
  });
  return toDisputeEvidenceDto(item);
}
