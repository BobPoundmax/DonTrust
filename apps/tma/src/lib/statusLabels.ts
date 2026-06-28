import { DealStatus } from '@dontrust/shared';

const STATUS_LABELS: Record<DealStatus, string> = {
  [DealStatus.DRAFT]: 'Offer',
  [DealStatus.AWAITING_CUSTOMER_DEPOSIT]: 'Awaiting escrow',
  [DealStatus.AWAITING_EXECUTOR]: 'Waiting for executor',
  [DealStatus.AWAITING_EXECUTOR_DEPOSIT]: 'Awaiting deposit',
  [DealStatus.ACTIVE]: 'In progress',
  [DealStatus.AWAITING_ACCEPTANCE]: 'Awaiting acceptance',
  [DealStatus.RENEGOTIATION]: 'Renegotiation',
  [DealStatus.GRACE_PERIOD]: 'Grace period',
  [DealStatus.DISPUTED]: 'Disputed',
  [DealStatus.COMPLETED]: 'Completed',
  [DealStatus.CANCELLED]: 'Cancelled',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status as DealStatus] ?? status.replace(/_/g, ' ');
}
