import { Section } from '@telegram-apps/telegram-ui';
import type { DealDto } from '@dontrust/shared';
import { statusLabel } from '../lib/statusLabels';

interface DealSummaryProps {
  deal: DealDto;
}

export function DealSummary({ deal }: DealSummaryProps) {
  return (
    <Section header="Details">
      <div className="section-body">
        <p>
          <span className="status-badge">{statusLabel(deal.status)}</span>
        </p>
        <p>{deal.description}</p>
        <p>
          <strong>
            {deal.amount} {deal.currency}
          </strong>{' '}
          · deadline {new Date(deal.deadline).toLocaleString()}
        </p>
        <p>
          Customer: @{deal.customer?.username ?? '—'} · Executor: @
          {deal.executor?.username ?? deal.executorUsername}
        </p>
        {deal.agreedAmount && (
          <p>
            Agreed amount: {deal.agreedAmount} {deal.currency}
          </p>
        )}
        {deal.resultNote && (
          <p>
            Result: {deal.resultNote}
            {deal.resultUrl && (
              <>
                {' '}
                <a href={deal.resultUrl} target="_blank" rel="noreferrer">
                  link
                </a>
              </>
            )}
          </p>
        )}
      </div>
    </Section>
  );
}
