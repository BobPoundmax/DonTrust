import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AdminDisputeListItem } from '@dontrust/shared';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function DisputesPage() {
  const { token } = useAuth();
  const [disputes, setDisputes] = useState<AdminDisputeListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api
      .listDisputes(token)
      .then(setDisputes)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [token]);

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

      {!loading && disputes.length === 0 && (
        <div className="card">
          <p className="muted">No disputes in queue.</p>
        </div>
      )}

      {!loading && disputes.length > 0 && (
        <ul className="list">
          {disputes.map((d) => (
            <li key={d.dealId}>
              <Link to={`/disputes/${d.dealId}`} className="list-item">
                <strong>{d.dealTitle}</strong>
                <span className="muted">
                  {d.dealAmount} {d.dealCurrency} · slider {d.sliderPercent}%
                </span>
                {d.appealReason && <span className="muted">Appeal: {d.appealReason}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
