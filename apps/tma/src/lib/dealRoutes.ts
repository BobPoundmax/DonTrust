import { DealStatus, isChatAvailable, type DealDto } from '@dontrust/shared';
import { getDeadlineState, getSettlementDeadline } from './dealSettlement';

export { CHAT_STATUSES } from '@dontrust/shared';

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
  return isChatAvailable(deal.status);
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
  if (deal.status === DealStatus.AWAITING_ACCEPTANCE || deal.status === DealStatus.DISPUTED) {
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
  const settlementDeadline = getSettlementDeadline(
    deal.deadline,
    deal.gracePeriodDays,
    deal.onChainDeadline,
    deal.settlementDeadlineAt,
  );
  const state = getDeadlineState(settlementDeadline, Date.now());
  if (state.overdue) return 0;
  if (!settlementDeadline) return null;
  return Math.ceil((settlementDeadline.getTime() - Date.now()) / 86400000);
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
