import { DealStatus, type DealDto } from '@dontrust/shared';
import { paymentPercent } from './dealAmounts';
import { graceDaysRemaining, isCustomer, isExecutor } from './dealRoutes';

export type TimelineVariant = 'trunk' | 'branch' | 'negative';

export type TimelineStepState = 'pending' | 'done' | 'current';

export interface ResolvedTimelineStep {
  key: string;
  label: string;
  state: TimelineStepState;
  variant: TimelineVariant;
  warning?: boolean;
}

interface TimelineStepDef {
  key: string;
  label: string | ((deal: DealDto) => string);
  variant: TimelineVariant;
  showWhen?: (deal: DealDto) => boolean;
  reached: (deal: DealDto) => boolean;
  isCurrent: (deal: DealDto) => boolean;
  warning?: boolean;
  insertBefore?: string;
}

const PAST_EXECUTOR: DealStatus[] = [
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
  DealStatus.COMPLETED,
];

const PAST_DEPOSITS: DealStatus[] = [
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
  DealStatus.COMPLETED,
];

const PAST_REVIEW: DealStatus[] = [
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
  DealStatus.COMPLETED,
];

const RESULT_SUBMITTED_STATUSES: DealStatus[] = [
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
  DealStatus.COMPLETED,
];

function hasResult(deal: DealDto): boolean {
  return Boolean(deal.resultNote) || RESULT_SUBMITTED_STATUSES.includes(deal.status);
}

const TRUNK_STEPS: TimelineStepDef[] = [
  {
    key: 'offer',
    label: 'Offer negotiation',
    variant: 'trunk',
    reached: (d) => d.status !== DealStatus.DRAFT,
    isCurrent: (d) => d.status === DealStatus.DRAFT,
  },
  {
    key: 'escrow',
    label: (d) =>
      d.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT ? 'Lock escrow' : 'Escrow locked',
    variant: 'trunk',
    reached: (d) =>
      d.status !== DealStatus.DRAFT && d.status !== DealStatus.AWAITING_CUSTOMER_DEPOSIT,
    isCurrent: (d) => d.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  },
  {
    key: 'executor',
    label: (d) =>
      d.status === DealStatus.AWAITING_EXECUTOR ? 'Waiting for executor' : 'Executor accepted',
    variant: 'trunk',
    reached: (d) => PAST_EXECUTOR.includes(d.status),
    isCurrent: (d) => d.status === DealStatus.AWAITING_EXECUTOR,
  },
  {
    key: 'deposits',
    label: 'Both deposits locked',
    variant: 'trunk',
    reached: (d) => PAST_DEPOSITS.includes(d.status),
    isCurrent: (d) => d.status === DealStatus.AWAITING_EXECUTOR_DEPOSIT,
  },
  {
    key: 'work',
    label: 'Work in progress',
    variant: 'trunk',
    reached: (d) => hasResult(d) || (PAST_DEPOSITS.includes(d.status) && d.status !== DealStatus.ACTIVE),
    isCurrent: (d) => d.status === DealStatus.ACTIVE && !hasResult(d),
  },
  {
    key: 'result',
    label: 'Result submitted',
    variant: 'trunk',
    reached: hasResult,
    isCurrent: () => false,
  },
  {
    key: 'review',
    label: 'Payment review',
    variant: 'trunk',
    reached: (d) => PAST_REVIEW.includes(d.status) || d.status === DealStatus.AWAITING_ACCEPTANCE,
    isCurrent: (d) => d.status === DealStatus.AWAITING_ACCEPTANCE,
  },
  {
    key: 'paid',
    label: 'Payment settled',
    variant: 'trunk',
    reached: (d) => d.status === DealStatus.COMPLETED,
    isCurrent: () => false,
  },
];

const BRANCH_STEPS: TimelineStepDef[] = [
  {
    key: 'counter',
    label: 'Counter-offer pending',
    variant: 'branch',
    warning: true,
    insertBefore: 'paid',
    showWhen: (d) => d.status === DealStatus.RENEGOTIATION,
    reached: (d) => d.status === DealStatus.RENEGOTIATION || d.status === DealStatus.COMPLETED,
    isCurrent: (d) => d.status === DealStatus.RENEGOTIATION,
  },
  {
    key: 'grace',
    label: (d) => `Grace period (${d.gracePeriodDays}d)`,
    variant: 'branch',
    insertBefore: 'paid',
    showWhen: (d) => d.status === DealStatus.GRACE_PERIOD,
    reached: (d) => d.status === DealStatus.GRACE_PERIOD || d.status === DealStatus.COMPLETED,
    isCurrent: (d) => d.status === DealStatus.GRACE_PERIOD,
  },
  {
    key: 'dispute',
    label: 'Dispute',
    variant: 'branch',
    warning: true,
    insertBefore: 'paid',
    showWhen: (d) => d.status === DealStatus.DISPUTED,
    reached: (d) => d.status === DealStatus.DISPUTED || d.status === DealStatus.COMPLETED,
    isCurrent: (d) => d.status === DealStatus.DISPUTED,
  },
];

function resolveLabel(label: string | ((deal: DealDto) => string), deal: DealDto): string {
  return typeof label === 'function' ? label(deal) : label;
}

function resolveState(def: TimelineStepDef, deal: DealDto): TimelineStepState {
  if (def.isCurrent(deal)) return 'current';
  if (def.reached(deal)) return 'done';
  return 'pending';
}

function resolveStep(def: TimelineStepDef, deal: DealDto): ResolvedTimelineStep {
  return {
    key: def.key,
    label: resolveLabel(def.label, deal),
    state: resolveState(def, deal),
    variant: def.variant,
    warning: def.warning,
  };
}

export function buildTimelineSteps(deal: DealDto): ResolvedTimelineStep[] {
  const trunk = TRUNK_STEPS.map((def) => resolveStep(def, deal));
  const activeBranches = BRANCH_STEPS.filter((def) => !def.showWhen || def.showWhen(deal)).map(
    (def) => resolveStep(def, deal),
  );

  if (activeBranches.length === 0) {
    return trunk;
  }

  const paidIndex = trunk.findIndex((s) => s.key === 'paid');
  const insertAt = paidIndex === -1 ? trunk.length : paidIndex;
  return [...trunk.slice(0, insertAt), ...activeBranches, ...trunk.slice(insertAt)];
}

export function buildTimelineHint(deal: DealDto, userId: string | undefined): string | null {
  const customer = isCustomer(deal, userId);
  const executor = isExecutor(deal, userId);

  if (deal.status === DealStatus.DRAFT) {
    if (customer) return 'Discuss terms in chat, edit the offer if needed, then lock escrow.';
    return 'Discuss the offer in chat. The customer locks escrow after you both agree.';
  }

  if (deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT) {
    if (customer) {
      return 'Escrow contract is ready. Lock escrow to continue, or cancel if you changed your mind.';
    }
    return 'Customer is locking escrow.';
  }

  if (deal.status === DealStatus.RENEGOTIATION && deal.agreedAmount) {
    if (executor) {
      const pct = paymentPercent(deal);
      const pctLabel = pct !== null ? `${pct}%` : '—';
      return `Customer proposed ${deal.agreedAmount} ${deal.currency} (${pctLabel} of escrow).`;
    }
    if (customer) {
      return 'Waiting for executor to accept or dispute.';
    }
  }

  if (deal.status === DealStatus.GRACE_PERIOD) {
    const days = deal.gracePeriodDays;
    if (customer) {
      const remaining = graceDaysRemaining(deal);
      if (remaining !== null && remaining > 0) {
        return `${remaining} day${remaining === 1 ? '' : 's'} left to accept, request remainder, or dispute before Claim payment opens.`;
      }
      return `${days} day settlement window to accept, request remainder, or dispute before executor Claim payment.`;
    }
    if (executor) {
      return 'Waiting for customer acceptance. Claim payment opens after settlement deadline if no request or dispute blocks it.';
    }
  }

  if (deal.status === DealStatus.DISPUTED) {
    return 'Dispute in progress — see Dispute section.';
  }

  return null;
}
