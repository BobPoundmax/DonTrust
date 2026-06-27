import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cell, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import type { DealDto } from '@dontrust/shared';
import { api } from '../api/client';
import { NavLinks, statusLabel } from '../components/NavLinks';
import { WalletBar } from '../components/WalletBar';
import { useAuth } from '../context/AuthContext';

export function DashboardPage() {
  const { token } = useAuth();
  const [deals, setDeals] = useState<DealDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // #region agent log
  useEffect(() => {
    fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'dd9cb4' },
      body: JSON.stringify({
        sessionId: 'dd9cb4',
        location: 'DashboardPage.tsx:mount',
        message: 'Dashboard mounted',
        data: { hasToken: Boolean(token) },
        hypothesisId: 'C',
        timestamp: Date.now(),
        runId: 'pre-fix',
      }),
    }).catch(() => {});
  }, [token]);
  // #endregion

  useEffect(() => {
    if (!token) return;
    void api
      .listDeals(token, true)
      .then(setDeals)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="app-shell">
      <h1 className="page-title">Don Trust</h1>
      <WalletBar />
      <NavLinks />

      {loading && <Spinner size="m" />}
      {error && <p className="error-text">{error}</p>}

      {!loading && deals.length === 0 && (
        <Placeholder header="No open deals" description="Create a deal or check invites." />
      )}

      <Section>
        <div className="list-section">
          {deals.map((deal) => (
            <Link key={deal.id} to={`/deals/${deal.id}`}>
              <Cell
                className="deal-card"
                subtitle={`${deal.amount} ${deal.currency} · @${deal.executorUsername}`}
                description={statusLabel(deal.status)}
              >
                {deal.title}
              </Cell>
            </Link>
          ))}
        </div>
      </Section>
    </div>
  );
}
