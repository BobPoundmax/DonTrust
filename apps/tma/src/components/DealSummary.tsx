import { Section } from '@telegram-apps/telegram-ui';
import type { DealDto } from '@dontrust/shared';
import { DealIdLine } from './DealIdLine';
import { formatExecutorLabel, formatParticipant } from '../lib/formatParticipant';
import { statusLabel } from '../lib/statusLabels';

interface DealSummaryProps {
  deal: DealDto;
}

export function DealSummary({ deal }: DealSummaryProps) {
  return (
    <Section header="Details">
      <div className="section-body">
        <DealIdLine dealId={deal.id} />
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
          Customer: {formatParticipant(deal.customer)} · Executor: {formatExecutorLabel(deal)}
        </p>
        {deal.agreedAmount && (
          <p>
            Agreed amount: {deal.agreedAmount} {deal.currency}
          </p>
        )}
        {deal.escrowContractAddress ? (
          <p className="hint-text">Escrow contract: {deal.escrowContractAddress}</p>
        ) : deal.status === 'draft' ? (
          <p className="hint-text">Escrow is not locked yet.</p>
        ) : deal.status === 'awaiting_customer_deposit' ||
          deal.status === 'awaiting_executor_deposit' ? (
          <p className="hint-text">Escrow pending</p>
        ) : null}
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
