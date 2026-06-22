import { DealStatus, type DealDto } from '@dontrust/shared';
import { Section } from '@telegram-apps/telegram-ui';

const BEFORE_ACCEPTED: DealStatus[] = [
  DealStatus.DRAFT,
  DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  DealStatus.AWAITING_EXECUTOR,
];

const BEFORE_BOTH_DEPOSITS: DealStatus[] = [
  ...BEFORE_ACCEPTED,
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
];

const WORK_STATUSES: DealStatus[] = [
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
  DealStatus.COMPLETED,
];

const STEPS: { key: string; label: string; reached: (deal: DealDto) => boolean }[] = [
  {
    key: 'escrow',
    label: 'Escrow locked',
    reached: (d) =>
      d.status !== DealStatus.DRAFT && d.status !== DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  },
  {
    key: 'accepted',
    label: 'Executor accepted',
    reached: (d) => !BEFORE_ACCEPTED.includes(d.status),
  },
  {
    key: 'deposit',
    label: 'Both deposits',
    reached: (d) => !BEFORE_BOTH_DEPOSITS.includes(d.status),
  },
  {
    key: 'work',
    label: 'Work in progress',
    reached: (d) => WORK_STATUSES.includes(d.status),
  },
  {
    key: 'done',
    label: 'Closed',
    reached: (d) => d.status === DealStatus.COMPLETED || d.status === DealStatus.CANCELLED,
  },
];

interface DealTimelineProps {
  deal: DealDto;
}

export function DealTimeline({ deal }: DealTimelineProps) {
  if (deal.status === DealStatus.CANCELLED) {
    return (
      <Section header="Progress">
        <div className="section-body">
          <p className="timeline-hint">Deal was cancelled.</p>
        </div>
      </Section>
    );
  }

  return (
    <Section header="Progress">
      <div className="section-body">
        <ol className="deal-timeline">
          {STEPS.map((step) => (
            <li
              key={step.key}
              className={step.reached(deal) ? 'deal-timeline-step done' : 'deal-timeline-step'}
            >
              {step.label}
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}
