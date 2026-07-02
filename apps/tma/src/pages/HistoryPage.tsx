import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cell, Placeholder, Section } from '@telegram-apps/telegram-ui';
import type { DealDto } from '@dontrust/shared';
import { api } from '../api/client';
import { dealIdListPrefix } from '../components/DealIdLine';
import { NavLinks, statusLabel } from '../components/NavLinks';
import { PageLoader } from '../components/PageLoader';
import { useAuth } from '../context/AuthContext';

export function HistoryPage() {
  const { token } = useAuth();
  const [deals, setDeals] = useState<DealDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    void api.listHistory(token).then(setDeals).finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return <PageLoader />;
  }

  return (
    <div className="app-shell">
      <h1 className="page-title">History</h1>
      <NavLinks />
      {deals.length === 0 && (
        <Placeholder header="Empty" description="Completed and cancelled deals appear here." />
      )}
      <Section>
        <div className="list-section">
          {deals.map((deal) => (
            <Link key={deal.id} to={`/deals/${deal.id}`}>
              <Cell
                subtitle={`${dealIdListPrefix(deal.id)} · ${deal.amount} ${deal.currency}`}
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
