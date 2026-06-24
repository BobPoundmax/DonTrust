import { DealStatus, type DealDto } from '@dontrust/shared';
import { Section } from '@telegram-apps/telegram-ui';
import { buildTimelineHint, buildTimelineSteps } from '../lib/dealTimelineConfig';

interface DealTimelineProps {
  deal: DealDto;
  userId?: string;
}

function stepClassName(step: ReturnType<typeof buildTimelineSteps>[number]): string {
  const classes = ['deal-timeline-step'];
  if (step.state === 'done') classes.push('done');
  if (step.state === 'current') classes.push('current');
  if (step.variant === 'branch') classes.push('branch');
  if (step.warning && step.state === 'current') classes.push('warning');
  return classes.join(' ');
}

export function DealTimeline({ deal, userId }: DealTimelineProps) {
  if (deal.status === DealStatus.CANCELLED) {
    return (
      <Section header="Progress">
        <div className="section-body">
          <p className="timeline-hint">Deal was cancelled.</p>
        </div>
      </Section>
    );
  }

  const steps = buildTimelineSteps(deal);
  const hint = buildTimelineHint(deal, userId);

  return (
    <Section header="Progress">
      <div className="section-body">
        <ol className="deal-timeline">
          {steps.map((step) => (
            <li key={step.key} className={stepClassName(step)}>
              {step.label}
            </li>
          ))}
        </ol>
        {hint && <p className="timeline-hint">{hint}</p>}
      </div>
    </Section>
  );
}
