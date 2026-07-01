import { DealStatus, OFFER_DEPOSIT_STATUSES } from '@dontrust/shared';
import { prisma } from '../db.js';
import { deleteForumTopic } from '../lib/telegramBot.js';
import { mockTxHash } from '../lib/mappers.js';
import { cancelOnChainDeal, usesOnChainEscrow, verifyCustomerDepositOnChain } from './blockchain/index.js';
import { notifyOfferDepositExpired } from './notifications.js';

function closedAtNow() {
  return { closedAt: new Date() };
}

async function customerEscrowLockedOnChain(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return false;
  return verifyCustomerDepositOnChain(deal);
}

async function purgeArchiveTopic(
  archiveForumChatId: string | null,
  archiveThreadId: number | null,
): Promise<void> {
  if (!archiveForumChatId || archiveThreadId == null) return;
  try {
    await deleteForumTopic(archiveForumChatId, archiveThreadId);
  } catch (err) {
    console.error('[offer-deposit-timeout] archive topic delete failed', err);
  }
}

export async function expireSingleOfferDepositDeadline(
  dealId: string,
): Promise<boolean> {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { customer: true, executor: true },
  });
  if (!deal) return false;
  if (!OFFER_DEPOSIT_STATUSES.includes(deal.status as DealStatus)) return false;
  if (!deal.depositDeadlineAt || deal.depositDeadlineAt.getTime() > Date.now()) return false;

  const needsRefund = await customerEscrowLockedOnChain(deal);
  const onChainRefundTx = needsRefund ? await cancelOnChainDeal(deal) : null;

  await purgeArchiveTopic(deal.archiveForumChatId, deal.archiveThreadId);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.message.deleteMany({ where: { dealId: deal.id } });
    if (needsRefund && deal.customer.walletAddress) {
      await tx.mockTransaction.create({
        data: {
          dealId: deal.id,
          type: 'refund',
          mockTxHash: onChainRefundTx ?? mockTxHash(),
          walletAddress: deal.customer.walletAddress,
          amount: deal.amount,
        },
      });
    }
    return tx.deal.update({
      where: { id: deal.id },
      data: {
        status: DealStatus.CANCELLED,
        archiveThreadId: null,
        ...closedAtNow(),
      },
      include: { customer: true, executor: true },
    });
  });

  void notifyOfferDepositExpired(updated).catch((err) =>
    console.error('[notify] offer deposit expired', err),
  );

  return true;
}

export async function processOfferDepositTimeouts(): Promise<number> {
  const now = new Date();
  const deals = await prisma.deal.findMany({
    where: {
      status: { in: [...OFFER_DEPOSIT_STATUSES] },
      depositDeadlineAt: { lte: now },
    },
    select: { id: true },
  });

  let expired = 0;
  for (const { id } of deals) {
    try {
      if (await expireSingleOfferDepositDeadline(id)) expired += 1;
    } catch (err) {
      console.error('[offer-deposit-timeout] failed', id, err);
    }
  }
  return expired;
}
