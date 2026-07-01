import { useEffect, useState } from 'react';
import { Section } from '@telegram-apps/telegram-ui';
import {
  formatDeadlineDate,
  getDeadlineState,
  getEffectiveWorkDeadline,
  getSettlementDeadline,
  type DealSettlementProps,
} from '../lib/dealSettlement';

type DealSettlementTimersProps = Pick<
  DealSettlementProps,
  'deadline' | 'settlementDeadlineAt' | 'onChainDeadline' | 'gracePeriodDays'
>;

function usesLaterOnChainDeadline(deadline: string, onChainDeadline?: string | null): boolean {
  if (!onChainDeadline) return false;
  const backendMs = new Date(deadline).getTime();
  const chainMs = new Date(onChainDeadline).getTime();
  return Number.isFinite(backendMs) && Number.isFinite(chainMs) && chainMs > backendMs;
}

function timerClassName(state: ReturnType<typeof getDeadlineState>): string {
  const classes = ['settlement-timer-card'];
  if (state.urgent) classes.push('settlement-timer-card--urgent');
  if (state.overdue) classes.push('settlement-timer-card--overdue');
  return classes.join(' ');
}

export function DealSettlementTimers({
  deadline,
  settlementDeadlineAt,
  onChainDeadline,
  gracePeriodDays,
}: DealSettlementTimersProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const intervalId = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const workDeadline = getEffectiveWorkDeadline(deadline, onChainDeadline);
  const settlementDeadline = getSettlementDeadline(
    deadline,
    gracePeriodDays,
    onChainDeadline,
    settlementDeadlineAt,
  );
  const workState = getDeadlineState(workDeadline, nowMs);
  const settlementState = getDeadlineState(settlementDeadline, nowMs);

  return (
    <Section header="Settlement timers">
      <div className="section-body">
        <div className="settlement-timer-grid">
          <div className={timerClassName(workState)}>
            <span className="settlement-timer-label">Work deadline</span>
            <strong>{workState.label}</strong>
            <span className="settlement-timer-date">{formatDeadlineDate(workDeadline)}</span>
          </div>

          <div className={timerClassName(settlementState)}>
            <span className="settlement-timer-label">Settlement deadline</span>
            <strong>{settlementState.label}</strong>
            <span className="settlement-timer-date">
              {formatDeadlineDate(settlementDeadline)}
            </span>
          </div>
        </div>

        <p className="hint-text">
          Settlement opens after the work deadline plus the {gracePeriodDays}-day grace period.
          {usesLaterOnChainDeadline(deadline, onChainDeadline)
            ? ' The on-chain deadline is later, so it is used for settlement.'
            : ''}
        </p>
      </div>
    </Section>
  );
}
