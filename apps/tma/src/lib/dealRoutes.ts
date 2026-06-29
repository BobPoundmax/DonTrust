import { DealStatus, type DealDto } from '@dontrust/shared';

export const CHAT_STATUSES: DealStatus[] = [
  DealStatus.DRAFT,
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

export function isInvitee(
  deal: DealDto,
  user: { username?: string | null } | null | undefined,
): boolean {
  if (!user?.username) return false;
  const inviteVisibleStatuses: DealStatus[] = [DealStatus.DRAFT, DealStatus.AWAITING_EXECUTOR];
  if (!inviteVisibleStatuses.includes(deal.status as DealStatus)) return false;
  const username = user.username.replace(/^@/, '').toLowerCase();
  return username === deal.executorUsername.toLowerCase();
}

export function canAccessChat(deal: DealDto): boolean {
  return CHAT_STATUSES.includes(deal.status as DealStatus);
}

export function canAccessDeposit(deal: DealDto, userId: string | undefined): boolean {
  if (deal.status === DealStatus.DRAFT || deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT) {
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
  if (deal.status === DealStatus.GRACE_PERIOD) {
    return isCustomer(deal, userId) && Boolean(deal.resultNote);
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
  return (
    deal.status === DealStatus.ACTIVE ||
    deal.status === DealStatus.AWAITING_ACCEPTANCE ||
    deal.status === DealStatus.GRACE_PERIOD
  );
}

export function graceDaysRemaining(deal: DealDto): number | null {
  if (!deal.graceStartedAt) return null;
  const graceMs = deal.gracePeriodDays * 86400000;
  const endsAt = new Date(deal.graceStartedAt).getTime() + graceMs;
  const remainingMs = endsAt - Date.now();
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 86400000);
}

export function isTerminalStatus(deal: DealDto): boolean {
  return deal.status === DealStatus.COMPLETED || deal.status === DealStatus.CANCELLED;
}

const CUSTOMER_CANCELLABLE_STATUSES: DealStatus[] = [
  DealStatus.DRAFT,
  DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  DealStatus.AWAITING_EXECUTOR,
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
];

export function canCustomerCancelDeal(deal: DealDto, userId: string | undefined): boolean {
  return (
    isCustomer(deal, userId) &&
    CUSTOMER_CANCELLABLE_STATUSES.includes(deal.status as DealStatus)
  );
}
