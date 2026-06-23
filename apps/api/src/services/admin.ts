import {
  DisputeStatus,
  type AdminDisputeDetailDto,
  type AdminDisputeListItem,
} from '@dontrust/shared';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { HTTPException } from 'hono/http-exception';
import {
  mockTxHash,
  toDealDto,
  toDisputeDto,
  toMessageDto,
  toMockTxDto,
} from '../lib/mappers.js';
import { prisma } from '../db.js';
import { DealStatus } from '@dontrust/shared';

export async function listAdminDisputes(): Promise<AdminDisputeListItem[]> {
  const disputes = await prisma.dispute.findMany({
    where: { status: DisputeStatus.ADMIN_PENDING },
    include: {
      deal: { include: { customer: true, executor: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  return disputes.map((d) => ({
    dealId: d.dealId,
    dealTitle: d.deal.title,
    dealAmount: d.deal.amount.toString(),
    dealCurrency: d.deal.currency,
    sliderPercent: d.sliderPercent,
    appealReason: d.appealReason,
    status: d.status as AdminDisputeListItem['status'],
    createdAt: d.createdAt.toISOString(),
    customerUsername: d.deal.customer.username,
    executorUsername: d.deal.executor?.username ?? d.deal.executorUsername,
  }));
}

export async function getAdminDisputeDetail(dealId: string): Promise<AdminDisputeDetailDto> {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { customer: true, executor: true, dispute: true },
  });
  if (!deal?.dispute) {
    throw new HTTPException(404, { message: 'Dispute not found' });
  }

  const messages = await prisma.message.findMany({
    where: { dealId },
    include: { sender: true },
    orderBy: { createdAt: 'asc' },
  });

  const transactions = await prisma.mockTransaction.findMany({
    where: { dealId },
    orderBy: { createdAt: 'desc' },
  });

  return {
    deal: toDealDto(deal),
    dispute: toDisputeDto(deal.dispute),
    messages: messages.map(toMessageDto),
    transactions: transactions.map(toMockTxDto),
  };
}

export async function adminResolveDispute(
  dealId: string,
  adminUserId: string,
  refundPercent: number,
) {
  if (refundPercent < 0 || refundPercent > 100) {
    throw new HTTPException(400, { message: 'Refund percent must be 0–100' });
  }

  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { customer: true, executor: true, dispute: true },
  });

  if (!deal?.dispute) {
    throw new HTTPException(404, { message: 'Dispute not found' });
  }
  if (deal.dispute.status !== DisputeStatus.ADMIN_PENDING) {
    throw new HTTPException(400, { message: 'Dispute is not awaiting admin decision' });
  }
  if (deal.status !== DealStatus.DISPUTED) {
    throw new HTTPException(400, { message: 'Deal is not disputed' });
  }

  const releaseToExecutor = deal.amount.mul(100 - refundPercent).div(100);
  const wallet = deal.executor?.walletAddress ?? 'unknown';

  const updated = await prisma.$transaction(async (tx) => {
    await tx.dispute.update({
      where: { dealId: deal.id },
      data: {
        status: DisputeStatus.RESOLVED,
        adminRefundPercent: refundPercent,
        adminResolvedAt: new Date(),
        adminResolvedById: adminUserId,
        resolvedAt: new Date(),
      },
    });
    await tx.mockTransaction.create({
      data: {
        dealId: deal.id,
        type: 'release_partial',
        mockTxHash: mockTxHash(),
        walletAddress: wallet,
        amount: releaseToExecutor,
      },
    });
    return tx.deal.update({
      where: { id: deal.id },
      data: {
        status: DealStatus.COMPLETED,
        agreedAmount: releaseToExecutor,
        closedAt: new Date(),
      },
      include: { customer: true, executor: true },
    });
  });

  const dispute = await prisma.dispute.findUniqueOrThrow({ where: { dealId } });
  return { deal: toDealDto(updated), dispute: toDisputeDto(dispute) };
}

export async function executeDisputeRelease(
  deal: {
    id: string;
    amount: Decimal;
    executor: { walletAddress: string | null } | null;
  },
  refundPercent: number,
  tx: Prisma.TransactionClient,
) {
  const releaseToExecutor = deal.amount.mul(100 - refundPercent).div(100);
  const wallet = deal.executor?.walletAddress ?? 'unknown';

  await tx.mockTransaction.create({
    data: {
      dealId: deal.id,
      type: 'release_partial',
      mockTxHash: mockTxHash(),
      walletAddress: wallet,
      amount: releaseToExecutor,
    },
  });

  return tx.deal.update({
    where: { id: deal.id },
    data: {
      status: DealStatus.COMPLETED,
      agreedAmount: releaseToExecutor,
      closedAt: new Date(),
    },
    include: { customer: true, executor: true },
  });
}
