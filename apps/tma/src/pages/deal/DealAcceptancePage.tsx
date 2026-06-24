import { DealStatus } from '@dontrust/shared';
import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button, Input, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealRenegotiationPanel } from '../../components/DealRenegotiationPanel';
import { DealSummary } from '../../components/DealSummary';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessAcceptance, isCustomer, isExecutor } from '../../lib/dealRoutes';

export function DealAcceptancePage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const { deal, loading, error, refetch } = useDeal(id);
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);

  const [partialAmount, setPartialAmount] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="app-shell">
        <Spinner size="m" />
      </div>
    );
  }

  if (!deal) {
    return (
      <div className="app-shell">
        <Placeholder header="Deal not found" />
      </div>
    );
  }

  if (!canAccessAcceptance(deal, user?.id)) {
    return <Navigate to={hubPath} replace />;
  }

  const customer = isCustomer(deal, user?.id);
  const executor = isExecutor(deal, user?.id);

  const runAction = async (fn: () => Promise<void>) => {
    setActionLoading(true);
    setActionError(null);
    try {
      await fn();
      await refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="app-shell">
      <h1 className="page-title">Acceptance</h1>
      <DealSummary deal={deal} />

      {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}

      {deal.status === DealStatus.AWAITING_ACCEPTANCE && customer && (
        <Section header="Customer acceptance">
          <div className="section-body">
            <Button
              stretched
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  await api.acceptance(token, id, { type: 'full' });
                })
              }
            >
              Full payment
            </Button>
            <Input
              header="Lower amount (partial)"
              type="number"
              value={partialAmount}
              onChange={(e) => setPartialAmount(e.target.value)}
            />
            <Button
              stretched
              mode="bezeled"
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  await api.acceptance(token, id, {
                    type: 'partial',
                    amount: partialAmount,
                  });
                })
              }
            >
              Propose lower amount
            </Button>
            <Button
              stretched
              mode="gray"
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  await api.openDispute(token, id, {
                    sliderPercent: 50,
                    reason: 'Quality rejection',
                  });
                  navigate(`/deals/${id}/dispute`);
                })
              }
            >
              Reject quality → dispute
            </Button>
          </div>
        </Section>
      )}

      {deal.status === DealStatus.RENEGOTIATION && customer && (
        <Section header="Customer acceptance">
          <div className="section-body">
            <p className="deal-warning-banner deal-warning-banner--info">
              Proposal sent: {deal.agreedAmount} {deal.currency}. Waiting for executor response.
            </p>
          </div>
        </Section>
      )}

      {deal.status === DealStatus.RENEGOTIATION && executor && (
        <DealRenegotiationPanel
          deal={deal}
          role="executor"
          loading={actionLoading}
          onAgree={() =>
            void runAction(async () => {
              if (!token || !id) return;
              await api.agreeRenegotiation(token, id);
            })
          }
          onDispute={() =>
            void runAction(async () => {
              if (!token || !id) return;
              await api.openDispute(token, id, {
                sliderPercent: 75,
                reason: 'Disagree with lowered amount',
              });
              navigate(`/deals/${id}/dispute`);
            })
          }
        />
      )}
    </div>
  );
}
