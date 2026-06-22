import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import { DisputeStatus, type DealDto, type DisputeDto } from '@dontrust/shared';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTelegramBackButton } from '../hooks/useTelegramBackButton';

export function DisputePage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const navigate = useNavigate();
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);

  const [deal, setDeal] = useState<DealDto | null>(null);
  const [dispute, setDispute] = useState<DisputeDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [appealing, setAppealing] = useState(false);

  useEffect(() => {
    if (!token || !id) return;
    Promise.all([api.getDeal(token, id), api.getDispute(token, id)])
      .then(([d, disp]) => {
        setDeal(d);
        setDispute(disp);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token, id]);

  const mockResolve = async () => {
    if (!token || !id) return;
    setResolving(true);
    setError(null);
    try {
      const result = await api.mockResolveDispute(token, id);
      setDeal(result.deal);
      setDispute(result.dispute);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setResolving(false);
    }
  };

  const acceptAi = async () => {
    if (!token || !id) return;
    setResolving(true);
    setError(null);
    try {
      const result = await api.acceptAiDispute(token, id);
      setDeal(result.deal);
      setDispute(result.dispute);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setResolving(false);
    }
  };

  const appeal = async () => {
    if (!token || !id) return;
    setAppealing(true);
    setError(null);
    try {
      const result = await api.appealDispute(token, id);
      setDeal(result.deal);
      setDispute(result.dispute);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setAppealing(false);
    }
  };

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

  if (!dispute) {
    return <Navigate to={hubPath} replace />;
  }

  return (
    <div className="app-shell">
      <h1 className="page-title">Dispute</h1>

      <Section header={deal.title}>
        <p>Slider position: {dispute.sliderPercent}%</p>
        {dispute.reason && <p>Reason: {dispute.reason}</p>}
      </Section>

      {dispute.status === DisputeStatus.ADMIN_PENDING && (
        <Section header="Admin review">
          <p>Your appeal has been sent to the admin panel.</p>
          <Button stretched onClick={() => navigate(hubPath)}>
            Back to deal
          </Button>
        </Section>
      )}

      {dispute.status === DisputeStatus.RESOLVED && dispute.mockAiResult && (
        <Section header="Resolved">
          <p>{dispute.mockAiResult.summary}</p>
          <Button stretched onClick={() => navigate(hubPath)}>
            Back to deal
          </Button>
        </Section>
      )}

      {dispute.status === DisputeStatus.AI_PENDING && dispute.mockAiResult && (
        <Section header="AI decision (mock)">
          <p>{dispute.mockAiResult.summary}</p>
          <ul>
            {dispute.mockAiResult.arbiters.map((a) => (
              <li key={a.name}>
                {a.name}: {a.refundPercent}% refund to customer
              </li>
            ))}
          </ul>
          {error && <p className="error-text">{error}</p>}
          <Button stretched loading={resolving} onClick={() => void acceptAi()}>
            Accept AI decision
          </Button>
          <Button stretched mode="bezeled" loading={appealing} onClick={() => void appeal()}>
            Appeal to admin
          </Button>
        </Section>
      )}

      {dispute.status === DisputeStatus.AI_PENDING && !dispute.mockAiResult && (
        <Section header="AI arbiters">
          <p>Gastón, Germán, Clemón will review (mock — 2s delay).</p>
          {error && <p className="error-text">{error}</p>}
          <Button stretched loading={resolving} onClick={() => void mockResolve()}>
            Run mock AI resolution
          </Button>
          <Button stretched mode="bezeled" loading={appealing} onClick={() => void appeal()}>
            Escalate to admin
          </Button>
        </Section>
      )}
    </div>
  );
}
