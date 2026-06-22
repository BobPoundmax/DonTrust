import { DealStatus } from '@dontrust/shared';
import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Button, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealSummary } from '../../components/DealSummary';
import { useWalletConnected, WalletBar } from '../../components/WalletBar';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessDeposit } from '../../lib/dealRoutes';

export function DealDepositPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const walletConnected = useWalletConnected();
  const { deal, setDeal, loading, error, refetch } = useDeal(id);
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    const mainButton = tg?.MainButton;
    if (!mainButton || !deal || !canAccessDeposit(deal, user?.id)) {
      mainButton?.hide();
      return;
    }

    const isEscrow = deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;
    mainButton.setText(isEscrow ? 'Lock escrow' : `Lock deposit (${deal.depositPercent}%)`);
    mainButton.show();

    const onClick = () => {
      if (!token || !id || !walletConnected) return;
      void (async () => {
        mainButton.showProgress();
        try {
          const d = isEscrow
            ? await api.customerDeposit(token, id)
            : await api.executorDeposit(token, id);
          setDeal(d);
        } finally {
          mainButton.hideProgress();
        }
      })();
    };

    mainButton.onClick(onClick);
    return () => {
      mainButton.offClick(onClick);
      mainButton.hide();
    };
  }, [deal, id, setDeal, token, user?.id, walletConnected]);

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

  if (!canAccessDeposit(deal, user?.id)) {
    return <Navigate to={hubPath} replace />;
  }

  const isEscrow = deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;
  const depositAmount = isEscrow
    ? `${deal.amount} ${deal.currency}`
    : `${deal.depositPercent}% of ${deal.amount} ${deal.currency}`;

  const lockDeposit = async () => {
    if (!token || !id) return;
    const d = isEscrow
      ? await api.customerDeposit(token, id)
      : await api.executorDeposit(token, id);
    setDeal(d);
    await refetch();
  };

  return (
    <div className="app-shell">
      <h1 className="page-title">{isEscrow ? 'Lock escrow' : 'Lock deposit'}</h1>
      <WalletBar />
      <DealSummary deal={deal} />

      <Section header={isEscrow ? 'Customer escrow' : 'Platform deposit'}>
        <p>{isEscrow ? 'Amount to lock:' : 'Deposit due:'} {depositAmount}</p>
        {!walletConnected && <p className="error-text">Connect wallet to continue.</p>}
        {error && <p className="error-text">{error}</p>}
        <Button
          stretched
          disabled={!walletConnected}
          onClick={() => void lockDeposit().catch((e) => console.error(e))}
        >
          {isEscrow ? 'Mock lock escrow' : `Mock lock deposit (${deal.depositPercent}%)`}
        </Button>
      </Section>
    </div>
  );
}
