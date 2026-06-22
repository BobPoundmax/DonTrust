import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Button, Input, Placeholder, Section, Spinner, Textarea } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealSummary } from '../../components/DealSummary';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessDeliver } from '../../lib/dealRoutes';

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

  if (!canAccessDeliver(deal, user?.id)) {
    return <Navigate to={hubPath} replace />;
  }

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
    </div>
  );
}
