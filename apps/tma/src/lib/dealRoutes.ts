import { DealStatus, type DealDto } from '@dontrust/shared';

export const CHAT_STATUSES: DealStatus[] = [
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
];

export function isCustomer(deal: DealDto, userId: string | undefined): boolean {
  return Boolean(userId && deal.customerId === userId);
}

export function isExecutor(deal: DealDto, userId: string | undefined): boolean {
  return Boolean(userId && deal.executorId === userId);
}

export function canAccessChat(deal: DealDto): boolean {
  return CHAT_STATUSES.includes(deal.status as DealStatus);
}

export function canAccessDeposit(deal: DealDto, userId: string | undefined): boolean {
  if (deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT) {
    return isCustomer(deal, userId);
  }
  if (deal.status === DealStatus.AWAITING_EXECUTOR_DEPOSIT) {
    return isExecutor(deal, userId);
  }
  return false;
}

export function canAccessDeliver(deal: DealDto, userId: string | undefined): boolean {
  return (
    isExecutor(deal, userId) &&
    (deal.status === DealStatus.ACTIVE || deal.status === DealStatus.GRACE_PERIOD)
  );
}

export function canAccessAcceptance(deal: DealDto, userId: string | undefined): boolean {
  if (deal.status === DealStatus.AWAITING_ACCEPTANCE) {
    return isCustomer(deal, userId);
  }
  if (deal.status === DealStatus.RENEGOTIATION) {
    return isCustomer(deal, userId) || isExecutor(deal, userId);
  }
  return false;
}

export function canAccessDispute(deal: DealDto): boolean {
  return deal.status === DealStatus.DISPUTED;
}

export function canOpenDispute(deal: DealDto): boolean {
  return deal.status === DealStatus.ACTIVE;
}

export function isTerminalStatus(deal: DealDto): boolean {
  return deal.status === DealStatus.COMPLETED || deal.status === DealStatus.CANCELLED;
}
