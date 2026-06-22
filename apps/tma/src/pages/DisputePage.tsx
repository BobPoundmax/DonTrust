import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import type { DealDto, DisputeDto } from '@dontrust/shared';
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

      {dispute.mockAiResult ? (
        <Section header="AI decision (mock)">
          <p>{dispute.mockAiResult.summary}</p>
          <ul>
            {dispute.mockAiResult.arbiters.map((a) => (
              <li key={a.name}>
                {a.name}: {a.refundPercent}% refund to customer
              </li>
            ))}
          </ul>
          <Button stretched onClick={() => navigate(hubPath)}>
            Back to deal
          </Button>
        </Section>
      ) : (
        <Section header="AI arbiters">
          <p>Gastón, Germán, Clemón will review (mock — 2s delay).</p>
          {error && <p className="error-text">{error}</p>}
          <Button stretched loading={resolving} onClick={() => void mockResolve()}>
            Run mock AI resolution
          </Button>
        </Section>
      )}
    </div>
  );
}
