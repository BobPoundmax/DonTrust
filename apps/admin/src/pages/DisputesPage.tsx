import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AdminAiStuckDisputeItem, AdminDisputeListItem } from '@dontrust/shared';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function DisputesPage() {
  const { token } = useAuth();
  const [disputes, setDisputes] = useState<AdminDisputeListItem[]>([]);
  const [stuck, setStuck] = useState<AdminAiStuckDisputeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);

  const load = () => {
    if (!token) return;
    Promise.all([api.listDisputes(token), api.listAiStuckDisputes(token)])
      .then(([d, s]) => {
        setDisputes(d);
        setStuck(s);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [token]);

  const retry = async (dealId: string) => {
    if (!token) return;
    setRetrying(dealId);
    try {
      await api.retryAiDispute(token, dealId);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Retry failed');
    } finally {
      setRetrying(null);
    }
  };

  return (
    <div className="shell">
      <nav className="nav">
        <Link to="/" className="active">
          Disputes
        </Link>
        <Link to="/settings">Settings</Link>
      </nav>

      <h1>Dispute queue</h1>
      <p className="muted">Appeals and escalations awaiting admin decision.</p>

      {loading && <p className="muted">Loading…</p>}
      {error && <p className="error-text">{error}</p>}

      {stuck.length > 0 && (
        <>
          <h2>AI provider issues ({stuck.length})</h2>
          <p className="muted">Disputes waiting for OpenRouter. Check Settings → Test connection.</p>
          <ul className="list">
            {stuck.map((d) => (
              <li key={d.dealId} className="card">
                <strong>{d.dealTitle}</strong>
                <p className="muted">
                  ID {d.dealId} · {d.dealAmount} {d.dealCurrency} · since{' '}
                  {new Date(d.aiProviderErrorAt).toLocaleString()}
                </p>
                {d.aiProviderErrorDetail && (
                  <p className="error-text">{d.aiProviderErrorDetail.slice(0, 300)}</p>
                )}
                <button
                  type="button"
                  className="btn"
                  disabled={retrying === d.dealId}
                  onClick={() => void retry(d.dealId)}
                >
                  {retrying === d.dealId ? 'Retrying…' : 'Retry AI'}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {!loading && disputes.length === 0 && stuck.length === 0 && (
        <div className="card">
          <p className="muted">No disputes in queue.</p>
        </div>
      )}

      {disputes.length > 0 && (
        <>
          <h2>Admin pending</h2>
          <ul className="list">
            {disputes.map((d) => (
              <li key={d.dealId}>
                <Link to={`/disputes/${d.dealId}`} className="list-item">
                  <strong>{d.dealTitle}</strong>
                  <span className="muted">
                    ID {d.dealId} · {d.dealAmount} {d.dealCurrency} · slider {d.sliderPercent}%
                  </span>
                  {d.appealReason && <span className="muted">Appeal: {d.appealReason}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
