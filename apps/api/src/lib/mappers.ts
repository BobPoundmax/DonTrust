import { randomBytes } from 'node:crypto';
import type {
  DealDto,
  DisputeDto,
  MessageDto,
  MockAiResult,
  MockTransactionDto,
  UserDto,
} from '@dontrust/shared';
import type { Deal, Dispute, Message, MockTransaction, User } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

export function decimalToString(value: Decimal | null | undefined): string | null {
  if (value == null) return null;
  return value.toString();
}

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    telegramId: user.telegramId,
    username: user.username,
    firstName: user.firstName,
    walletAddress: user.walletAddress,
  };
}

export function toDealDto(
  deal: Deal & { customer?: User; executor?: User | null },
): DealDto {
  return {
    id: deal.id,
    status: deal.status as DealDto['status'],
    title: deal.title,
    description: deal.description,
    amount: deal.amount.toString(),
    agreedAmount: decimalToString(deal.agreedAmount),
    currency: deal.currency as DealDto['currency'],
    deadline: deal.deadline.toISOString(),
    depositPercent: deal.depositPercent,
    executorUsername: deal.executorUsername,
    customerId: deal.customerId,
    executorId: deal.executorId,
    resultNote: deal.resultNote,
    resultUrl: deal.resultUrl,
    createdAt: deal.createdAt.toISOString(),
    updatedAt: deal.updatedAt.toISOString(),
    customer: deal.customer ? toUserDto(deal.customer) : undefined,
    executor: deal.executor ? toUserDto(deal.executor) : null,
  };
}

export function toMessageDto(
  message: Message & { sender?: User },
): MessageDto {
  return {
    id: message.id,
    dealId: message.dealId,
    senderId: message.senderId,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
    sender: message.sender ? toUserDto(message.sender) : undefined,
  };
}

export function toMockTxDto(tx: MockTransaction): MockTransactionDto {
  return {
    id: tx.id,
    dealId: tx.dealId,
    type: tx.type as MockTransactionDto['type'],
    mockTxHash: tx.mockTxHash,
    walletAddress: tx.walletAddress,
    amount: decimalToString(tx.amount),
    createdAt: tx.createdAt.toISOString(),
  };
}

export function toDisputeDto(dispute: Dispute): DisputeDto {
  return {
    id: dispute.id,
    dealId: dispute.dealId,
    initiatorId: dispute.initiatorId,
    sliderPercent: dispute.sliderPercent,
    reason: dispute.reason,
    status: dispute.status as DisputeDto['status'],
    appealReason: dispute.appealReason,
    mockAiResult: dispute.mockAiResult as MockAiResult | null,
    adminRefundPercent: dispute.adminRefundPercent,
    adminResolvedAt: dispute.adminResolvedAt?.toISOString() ?? null,
    adminResolvedById: dispute.adminResolvedById,
    resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
    createdAt: dispute.createdAt.toISOString(),
  };
}

export function mockTxHash(): string {
  return `mock_${randomBytes(16).toString('hex')}`;
}

export function normalizeUsername(username: string): string {
  return username.replace(/^@/, '').toLowerCase();
}

export function depositAmount(amount: Decimal, percent: number): Decimal {
  return amount.mul(percent).div(100);
}
