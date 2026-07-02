import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Button, Input, Placeholder, Section, Textarea } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealConsequenceBanner } from '../../components/DealConsequenceBanner';
import { DealSettlementActions } from '../../components/DealSettlementActions';
import { DealSettlementTimers } from '../../components/DealSettlementTimers';
import { DealSummary } from '../../components/DealSummary';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { PageLoader } from '../../components/PageLoader';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessDeliver } from '../../lib/dealRoutes';
import { buildSettlementProps } from '../../lib/dealSettlement';

export function DealDeliverPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const { deal, loading, error, refetch } = useDeal(id);
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);

  const [resultNote, setResultNote] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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

  if (!canAccessDeliver(deal, user?.id)) {
    return <Navigate to={hubPath} replace />;
  }

  const settlementProps = buildSettlementProps(deal, 'executor');

  const submitResult = async () => {
    if (!token || !id) return;
    setActionLoading(true);
    setActionError(null);
    try {
      await api.uploadResult(token, id, resultNote, resultUrl);
      await refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Failed to submit');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="app-shell">
      <h1 className="page-title">Deliver result</h1>
      <DealSummary deal={deal} />
      <DealSettlementTimers {...settlementProps} />

      <Section header="Executor settlement">
        <div className="section-body">
          <DealConsequenceBanner {...settlementProps} />
        </div>
      </Section>

      <DealSettlementActions
        deal={deal}
        role="executor"
        loading={actionLoading}
        onChainActionComplete={refetch}
        onOpenDispute={
          token && id
            ? () =>
                void (async () => {
                  if (!token || !id) return;
                  setActionLoading(true);
                  setActionError(null);
                  try {
                    await api.openDispute(token, id, {
                      sliderPercent: 80,
                      reason: 'Opened from executor settlement',
                    });
                  } catch (e) {
                    setActionError(e instanceof Error ? e.message : 'Action failed');
                  } finally {
                    setActionLoading(false);
                  }
                })()
            : undefined
        }
      />

      <Section header="Result">
        <div className="form-stack">
          <Textarea
            header="Result note"
            value={resultNote}
            onChange={(e) => setResultNote(e.target.value)}
          />
          <Input
            header="Result URL (optional)"
            value={resultUrl}
            onChange={(e) => setResultUrl(e.target.value)}
          />
          {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}
          <Button stretched loading={actionLoading} onClick={() => void submitResult()}>
            Submit result
          </Button>
        </div>
      </Section>
      <LoadingOverlay visible={actionLoading} />
    </div>
  );
}
