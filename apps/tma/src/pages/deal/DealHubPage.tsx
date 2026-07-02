import { DealStatus } from '@dontrust/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Input, Placeholder, Section, Textarea } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealActionCells } from '../../components/DealActionCells';
import { DealConsequenceBanner } from '../../components/DealConsequenceBanner';
import { DealRenegotiationPanel } from '../../components/DealRenegotiationPanel';
import { DealSettlementActions } from '../../components/DealSettlementActions';
import { DealSettlementTimers } from '../../components/DealSettlementTimers';
import { DealSummary } from '../../components/DealSummary';
import { DealTimeline } from '../../components/DealTimeline';
import { DealInvitePanel } from '../../components/DealInvitePanel';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { NavLinks } from '../../components/NavLinks';
import { PageLoader } from '../../components/PageLoader';
import { WalletBar } from '../../components/WalletBar';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import {
  canCustomerCancelDeal,
  graceDaysRemaining,
  isCustomer,
  isExecutor,
  isInvitee,
} from '../../lib/dealRoutes';
import { buildSettlementProps } from '../../lib/dealSettlement';

function toDateTimeLocalValue(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function DealHubPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const { deal, setDeal, loading, error, refetch } = useDeal(id);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingOffer, setEditingOffer] = useState(false);
  const [offerForm, setOfferForm] = useState({
    title: '',
    description: '',
    amount: '',
    deadline: '',
    executorUsername: '',
  });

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

  const confirmDeclineOffer = () => {
    const tg = window.Telegram?.WebApp;
    const message = 'This offer will be declined and closed. This cannot be undone.';
    if (tg?.showPopup) {
      tg.showPopup(
        {
          title: 'Decline offer?',
          message,
          buttons: [
            { id: 'decline', type: 'destructive', text: 'Decline offer' },
            { id: 'keep', type: 'default', text: 'Keep' },
          ],
        },
        (buttonId?: string) => {
          if (buttonId === 'decline') {
            void runAction(async () => {
              if (!token || !id) return;
              const d = await api.declineOffer(token, id);
              setDeal(d);
            });
          }
        },
      );
      return;
    }
    if (window.confirm('Decline this offer?')) {
      void runAction(async () => {
        if (!token || !id) return;
        const d = await api.declineOffer(token, id);
        setDeal(d);
      });
    }
  };

  const confirmCancel = () => {
    const tg = window.Telegram?.WebApp;
    const refundMessage =
      deal?.status === DealStatus.DRAFT
        ? 'This offer will be cancelled. This cannot be undone.'
        : 'Escrow will be refunded if it is already locked. This cannot be undone.';
    if (tg?.showPopup) {
      tg.showPopup(
        {
          title: 'Cancel deal?',
          message: refundMessage,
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

  const startEditingOffer = () => {
    if (!deal) return;
    setOfferForm({
      title: deal.title,
      description: deal.description,
      amount: deal.amount,
      deadline: toDateTimeLocalValue(deal.deadline),
      executorUsername: deal.executorUsername,
    });
    setEditingOffer(true);
  };

  const saveOffer = () =>
    runAction(async () => {
      if (!token || !id) return;
      const d = await api.updateOffer(token, id, {
        title: offerForm.title,
        description: offerForm.description,
        amount: offerForm.amount,
        deadline: new Date(offerForm.deadline).toISOString(),
        executorUsername: offerForm.executorUsername.replace(/^@/, ''),
      });
      setDeal(d);
      setEditingOffer(false);
    });

  if (loading) {
    return <PageLoader />;
  }

  if (!deal) {
    return (
      <div className="app-shell">
        <Placeholder header="Deal not found" />
      </div>
    );
  }

  const customer = isCustomer(deal, user?.id);
  const executor = isExecutor(deal, user?.id);
  const invitee = isInvitee(deal, user);
  const settlementRole = customer ? 'customer' : executor || invitee ? 'executor' : null;
  const settlementProps = settlementRole ? buildSettlementProps(deal, settlementRole) : null;

  return (
    <div className="app-shell">
      <h1 className="page-title">{deal.title}</h1>
      <WalletBar />
      <NavLinks />

      <DealSummary deal={deal} />
      <DealTimeline deal={deal} userId={user?.id} />
      {settlementProps && settlementRole && (
        <>
          <DealSettlementTimers {...settlementProps} />
          <Section header="If you do nothing">
            <div className="section-body">
              <DealConsequenceBanner {...settlementProps} />
            </div>
          </Section>
          <DealSettlementActions
            deal={deal}
            role={settlementRole}
            loading={actionLoading}
            onChainActionComplete={refetch}
            onOpenDispute={() =>
              void runAction(async () => {
                if (!token || !id) return;
                await api.openDispute(token, id, {
                  sliderPercent: customer ? 40 : 80,
                  reason: 'Opened from settlement actions',
                });
                navigate(`/deals/${id}/dispute`);
              })
            }
          />
        </>
      )}
      <DealActionCells deal={deal} userId={user?.id} />

      {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}

      {deal.status === DealStatus.DRAFT && customer && (
        <Section header="Offer">
          <div className="section-body">
            <p>Discuss terms in chat. Lock escrow only after you agree with the executor.</p>
            {editingOffer ? (
              <div className="form-stack">
                <Input
                  header="Title"
                  value={offerForm.title}
                  onChange={(e) => setOfferForm({ ...offerForm, title: e.target.value })}
                />
                <Textarea
                  header="Brief / scope"
                  value={offerForm.description}
                  onChange={(e) => setOfferForm({ ...offerForm, description: e.target.value })}
                />
                <Input
                  header="Amount"
                  type="number"
                  value={offerForm.amount}
                  onChange={(e) => setOfferForm({ ...offerForm, amount: e.target.value })}
                />
                <Input
                  header="Executor @username"
                  value={offerForm.executorUsername}
                  onChange={(e) => setOfferForm({ ...offerForm, executorUsername: e.target.value })}
                />
                <Input
                  header="Deadline"
                  type="datetime-local"
                  value={offerForm.deadline}
                  onChange={(e) => setOfferForm({ ...offerForm, deadline: e.target.value })}
                />
                <Button stretched loading={actionLoading} onClick={() => void saveOffer()}>
                  Save offer
                </Button>
                <Button stretched mode="bezeled" onClick={() => setEditingOffer(false)}>
                  Close editor
                </Button>
              </div>
            ) : (
              <>
                <Button stretched onClick={() => navigate(`/deals/${id}/deposit`)}>
                  Lock escrow
                </Button>
                <Button stretched onClick={startEditingOffer}>
                  Edit offer
                </Button>
                <Button stretched mode="bezeled" loading={actionLoading} onClick={confirmCancel}>
                  Cancel offer
                </Button>
              </>
            )}
          </div>
        </Section>
      )}

      {deal.status === DealStatus.DRAFT && invitee && (
        <Section header="Offer">
          <div className="section-body">
            <p>Discuss terms in chat. The customer will lock escrow after you both agree.</p>
            <Button stretched onClick={() => navigate(`/deals/${id}/chat`)}>
              Open chat
            </Button>
            <Button stretched mode="bezeled" loading={actionLoading} onClick={confirmDeclineOffer}>
              Decline offer
            </Button>
          </div>
        </Section>
      )}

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

      {canCustomerCancelDeal(deal, user?.id) &&
        (deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT ||
          deal.status === DealStatus.AWAITING_EXECUTOR_DEPOSIT) && (
          <Section header="Cancel">
            <div className="section-body">
              <p>
                {deal.status === DealStatus.AWAITING_EXECUTOR_DEPOSIT
                  ? 'Executor has not locked their deposit yet. You can cancel and get your escrow back.'
                  : 'You can cancel before escrow is locked on-chain.'}
              </p>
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
                  return `${remaining} day${remaining === 1 ? '' : 's'} left in the ${daysLabel}-day grace window to accept the result, request the remainder, or open a dispute. After the settlement deadline, the executor can Claim payment if no remainder request or dispute blocks it.`;
                }
                return `You have ${daysLabel} days after the deadline to accept the result, request the remainder, or open a dispute. After the settlement deadline, the executor can Claim payment if no remainder request or dispute blocks it.`;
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
      <LoadingOverlay visible={actionLoading} />
    </div>
  );
}
