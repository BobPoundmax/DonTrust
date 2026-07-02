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

export function InvitesPage() {
  const { token } = useAuth();
  const [invites, setInvites] = useState<DealDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    void api
      .listInvites(token)
      .then(setInvites)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return <PageLoader />;
  }

  return (
    <div className="app-shell">
      <h1 className="page-title">Offers and invites</h1>
      <WalletBar />
      <NavLinks />

      {error && <p className="error-text">{error}</p>}

      {invites.length === 0 && (
        <Placeholder header="No offers" description="Offers appear when your @username matches." />
      )}

      <Section>
        <div className="list-section">
          {invites.map((deal) => (
            <Link key={deal.id} to={`/deals/${deal.id}`}>
              <Cell
                subtitle={`${dealIdListPrefix(deal.id)} · ${deal.amount} ${deal.currency} from @${deal.customer?.username ?? 'customer'}`}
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
