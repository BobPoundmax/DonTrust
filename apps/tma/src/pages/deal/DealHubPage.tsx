import { DealStatus } from '@dontrust/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealActionCells } from '../../components/DealActionCells';
import { DealRenegotiationPanel } from '../../components/DealRenegotiationPanel';
import { DealSummary } from '../../components/DealSummary';
import { DealTimeline } from '../../components/DealTimeline';
import { DealInvitePanel } from '../../components/DealInvitePanel';
import { NavLinks } from '../../components/NavLinks';
import { WalletBar } from '../../components/WalletBar';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { graceDaysRemaining, isCustomer, isExecutor } from '../../lib/dealRoutes';

export function DealHubPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const { deal, setDeal, loading, error, refetch } = useDeal(id);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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

  const confirmCancel = () => {
    const tg = window.Telegram?.WebApp;
    if (tg?.showPopup) {
      tg.showPopup(
        {
          title: 'Cancel deal?',
          message: 'Escrow will be refunded. This cannot be undone.',
          buttons: [
            { id: 'cancel', type: 'destructive', text: 'Cancel deal' },
            { id: 'keep', type: 'default', text: 'Keep' },
          ],
        },
        (buttonId?: string) => {
          if (buttonId === 'cancel') {
            void runAction(async () => {
              if (!token || !id) return;
              const d = await api.cancelDeal(token, id);
              setDeal(d);
            });
          }
        },
      );
      return;
    }
    if (window.confirm('Cancel this deal?')) {
      void runAction(async () => {
        if (!token || !id) return;
        const d = await api.cancelDeal(token, id);
        setDeal(d);
      });
    }
  };

  if (loading || !deal) {
    return (
      <div className="app-shell">
        {loading ? <Spinner size="m" /> : <Placeholder header="Deal not found" />}
      </div>
    );
  }

  const customer = isCustomer(deal, user?.id);
  const executor = isExecutor(deal, user?.id);

  return (
    <div className="app-shell">
      <h1 className="page-title">{deal.title}</h1>
      <WalletBar />
      <NavLinks />

      <DealSummary deal={deal} />
      <DealTimeline deal={deal} userId={user?.id} />
      <DealActionCells deal={deal} userId={user?.id} />

      {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}

      {deal.status === DealStatus.AWAITING_EXECUTOR && customer && (
        <Section header={deal.executorRegistered === false ? 'Invite executor' : 'Waiting'}>
          <div className="section-body">
            {deal.executorRegistered === false ? (
              <DealInvitePanel deal={deal} />
            ) : (
              <p>Waiting for @{deal.executorUsername} to accept.</p>
            )}
            <Button stretched mode="bezeled" loading={actionLoading} onClick={confirmCancel}>
              Cancel deal
            </Button>
          </div>
        </Section>
      )}

      {deal.status === DealStatus.AWAITING_EXECUTOR && !customer && (
        <Section header="Invitation">
          <Button
            stretched
            loading={actionLoading}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.acceptDeal(token, id);
                setDeal(d);
              })
            }
          >
            Accept deal
          </Button>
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
              const d = await api.agreeRenegotiation(token, id);
              setDeal(d);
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

      {deal.status === DealStatus.RENEGOTIATION && customer && (
        <DealRenegotiationPanel deal={deal} role="customer" loading={actionLoading} showDetailsLink />
      )}

      {deal.status === DealStatus.GRACE_PERIOD && customer && (
        <Section header="Grace period">
          <div className="section-body">
            <p>
              {(() => {
                const remaining = graceDaysRemaining(deal);
                const daysLabel = deal.gracePeriodDays;
                if (remaining !== null && remaining > 0) {
                  return `${remaining} day${remaining === 1 ? '' : 's'} left in the ${daysLabel}-day grace window to accept the result or open a dispute. After that, escrow auto-releases to the executor.`;
                }
                return `You have ${daysLabel} days after the deadline to accept the result or open a dispute. After that, escrow auto-releases to the executor.`;
              })()}
            </p>
            {deal.resultNote && (
              <Button stretched onClick={() => navigate(`/deals/${id}/acceptance`)}>
                Review and accept
              </Button>
            )}
            <Button
              stretched
              mode="bezeled"
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  await api.openDispute(token, id, {
                    sliderPercent: 40,
                    reason: 'Opened during grace period',
                  });
                  navigate(`/deals/${id}/dispute`);
                })
              }
            >
              Open dispute
            </Button>
          </div>
        </Section>
      )}

      {deal.status === DealStatus.AWAITING_ACCEPTANCE && customer && (
        <Section header="Acceptance">
          <div className="section-body">
            <Button stretched onClick={() => navigate(`/deals/${id}/acceptance`)}>
              Review and accept
            </Button>
            <Button
              stretched
              mode="bezeled"
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  await api.openDispute(token, id, {
                    sliderPercent: 40,
                    reason: 'Opened before deadline',
                  });
                  navigate(`/deals/${id}/dispute`);
                })
              }
            >
              Open dispute
            </Button>
          </div>
        </Section>
      )}

      {deal.status === DealStatus.ACTIVE && (customer || executor) && (
        <Section header="Dispute">
          <div className="section-body">
            <Button
              stretched
              mode="bezeled"
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  await api.openDispute(token, id, {
                    sliderPercent: executor ? 80 : 40,
                    reason: 'Opened from active deal',
                  });
                  navigate(`/deals/${id}/dispute`);
                })
              }
            >
              Open dispute
            </Button>
          </div>
        </Section>
      )}
    </div>
  );
}
