import { Link } from 'react-router-dom';
import { Button, Section } from '@telegram-apps/telegram-ui';
import type { DealDto } from '@dontrust/shared';
import { renegotiationWarning } from '../lib/dealAmounts';

interface DealRenegotiationPanelProps {
  deal: DealDto;
  role: 'customer' | 'executor';
  loading: boolean;
  onAgree?: () => void;
  onDispute?: () => void;
  showDetailsLink?: boolean;
}

export function DealRenegotiationPanel({
  deal,
  role,
  loading,
  onAgree,
  onDispute,
  showDetailsLink = false,
}: DealRenegotiationPanelProps) {
  const warning = renegotiationWarning(deal);

  return (
    <Section header="Counter-offer">
      <div className="section-body">
        {role === 'executor' && warning && (
          <p className="deal-warning-banner">{warning}</p>
        )}
        {role === 'customer' && (
          <p className="deal-warning-banner deal-warning-banner--info">
            You proposed {deal.agreedAmount} {deal.currency}. Waiting for executor response.
          </p>
        )}

        {role === 'executor' && onAgree && onDispute && (
          <>
            <Button stretched loading={loading} onClick={onAgree}>
              Agree to amount
            </Button>
            <Button stretched mode="bezeled" loading={loading} onClick={onDispute}>
              Dispute
            </Button>
          </>
        )}

        {role === 'customer' && showDetailsLink && (
          <Link to={`/deals/${deal.id}/acceptance`} className="secondary-route-link">
            View acceptance details
          </Link>
        )}
      </div>
    </Section>
  );
}
