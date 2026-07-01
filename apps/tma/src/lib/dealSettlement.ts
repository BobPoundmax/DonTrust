import { Currency, type DealDto, type DealStatus } from '@dontrust/shared';

export type DealSettlementRole = 'customer' | 'executor';

export type AtomicAmount = bigint | number | string | null | undefined;

export interface DealSettlementProps {
  deadline: string;
  settlementDeadlineAt?: string | null;
  onChainDeadline?: string | null;
  gracePeriodDays: number;
  remainderRequested: boolean;
  vaultBalanceNano: AtomicAmount;
  role: DealSettlementRole;
  status: DealStatus;
  currency?: typeof Currency[keyof typeof Currency];
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function decimalsForCurrency(currency: DealSettlementProps['currency']): number {
  return currency === Currency.USDT ? 6 : 9;
}

export function atomicToBigInt(value: AtomicAmount): bigint | null {
  if (value === null || value === undefined || value === '') return null;
  try {
    if (typeof value === 'bigint') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value < 0) return null;
      return BigInt(Math.trunc(value));
    }
    if (!/^\d+$/.test(value)) return null;
    return BigInt(value);
  } catch {
    return null;
  }
}

export function formatAtomicAmount(
  value: AtomicAmount,
  currency: DealSettlementProps['currency'] = Currency.TON,
): string | null {
  const atomic = atomicToBigInt(value);
  if (atomic === null) return null;

  const decimals = decimalsForCurrency(currency);
  const scale = 10n ** BigInt(decimals);
  const whole = atomic / scale;
  const fraction = atomic % scale;
  const fractionLabel = fraction.toString().padStart(decimals, '0').replace(/0+$/, '');

  return `${whole.toString()}${fractionLabel ? `.${fractionLabel}` : ''} ${currency}`;
}

export function getEffectiveWorkDeadline(
  deadline: string,
  onChainDeadline?: string | null,
): Date | null {
  const backendDate = parseDate(deadline);
  const chainDate = parseDate(onChainDeadline);

  if (!backendDate) return chainDate;
  if (!chainDate) return backendDate;
  return chainDate.getTime() > backendDate.getTime() ? chainDate : backendDate;
}

export function getSettlementDeadline(
  deadline: string,
  gracePeriodDays: number,
  onChainDeadline?: string | null,
  settlementDeadlineAt?: string | null,
): Date | null {
  const apiSettlementDeadline = parseDate(settlementDeadlineAt);
  if (apiSettlementDeadline) return apiSettlementDeadline;
  const workDeadline = getEffectiveWorkDeadline(deadline, onChainDeadline);
  if (!workDeadline) return null;
  return new Date(workDeadline.getTime() + gracePeriodDays * DAY_MS);
}

export function getDeadlineState(target: Date | null, nowMs: number) {
  if (!target) {
    return {
      label: 'Not set',
      urgent: false,
      overdue: false,
    };
  }

  const remainingMs = target.getTime() - nowMs;
  if (remainingMs <= 0) {
    return {
      label: 'Passed',
      urgent: false,
      overdue: true,
    };
  }

  const minutes = Math.ceil(remainingMs / MINUTE_MS);
  const hours = Math.ceil(remainingMs / HOUR_MS);
  const days = Math.ceil(remainingMs / DAY_MS);

  if (minutes < 60) {
    return {
      label: `${minutes}m left`,
      urgent: true,
      overdue: false,
    };
  }

  if (hours < 48) {
    return {
      label: `${hours}h left`,
      urgent: hours < 24,
      overdue: false,
    };
  }

  return {
    label: `${days}d left`,
    urgent: false,
    overdue: false,
  };
}

export function formatDeadlineDate(target: Date | null): string {
  return target ? target.toLocaleString() : 'Unavailable';
}

export function buildSettlementProps(
  deal: DealDto,
  role: DealSettlementRole,
): DealSettlementProps {
  return {
    deadline: deal.deadline,
    settlementDeadlineAt: deal.settlementDeadlineAt,
    onChainDeadline: deal.onChainDeadline,
    gracePeriodDays: deal.gracePeriodDays,
    remainderRequested: Boolean(deal.remainderRequested),
    vaultBalanceNano: deal.vaultBalanceNano,
    role,
    status: deal.status,
    currency: deal.currency,
  };
}
