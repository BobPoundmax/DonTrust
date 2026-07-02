import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cell, Placeholder, Section } from '@telegram-apps/telegram-ui';
import type { DealDto } from '@dontrust/shared';
import { api } from '../api/client';
import { dealIdListPrefix } from '../components/DealIdLine';
import { NavLinks, statusLabel } from '../components/NavLinks';
import { PageLoader } from '../components/PageLoader';
import { WalletBar } from '../components/WalletBar';
import { useAuth } from '../context/AuthContext';

export function DashboardPage() {
  const { token } = useAuth();
  const [deals, setDeals] = useState<DealDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    void api
      .listDeals(token, true)
      .then(setDeals)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return <PageLoader />;
  }

  return (
    <div className="app-shell">
      <h1 className="page-title">Don Trust</h1>
      <WalletBar />
      <NavLinks />

      {error && <p className="error-text">{error}</p>}

      {deals.length === 0 && (
        <Placeholder header="No open deals" description="Create a deal or check invites." />
      )}

      <Section>
        <div className="list-section">
          {deals.map((deal) => (
            <Link key={deal.id} to={`/deals/${deal.id}`}>
              <Cell
                className="deal-card"
                subtitle={`${dealIdListPrefix(deal.id)} · ${deal.amount} ${deal.currency} · @${deal.executorUsername}`}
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
