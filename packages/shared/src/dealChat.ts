import { DealStatus, type DealStatus as DealStatusType } from './types.js';

/** Deal statuses where TMA chat (text + files) is available. */
export const CHAT_STATUSES: DealStatusType[] = [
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

/** Pre-active statuses subject to the offer deposit deadline. */
export const OFFER_DEPOSIT_STATUSES: DealStatusType[] = [
  DealStatus.DRAFT,
  DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  DealStatus.AWAITING_EXECUTOR,
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
];

export const OFFER_DEPOSIT_TIMEOUT_HOURS = 24;

export function isChatAvailable(status: string): boolean {
  return CHAT_STATUSES.includes(status as DealStatusType);
}

export function isOfferDepositPending(status: string): boolean {
  return OFFER_DEPOSIT_STATUSES.includes(status as DealStatusType);
}
