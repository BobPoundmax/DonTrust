import { Currency, DealStatus } from '@dontrust/shared';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { Button, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealSummary } from '../../components/DealSummary';
import { useWalletConnected, WalletBar } from '../../components/WalletBar';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { isOnChainMode, useHealth } from '../../hooks/useHealth';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessDeposit } from '../../lib/dealRoutes';
import {
  amountToNano,
  buildUsdtDepositTransaction,
  customerDepositPayloadBase64,
  depositPercentAmount,
  executorDepositPayloadBase64,
  nanoToTonString,
  tonConnectValidUntil,
} from '../../lib/escrowMessages';

export function DealDepositPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const walletConnected = useWalletConnected();
  const health = useHealth();
  const [tonConnectUI] = useTonConnectUI();
  const { deal, setDeal, loading, error, refetch } = useDeal(id);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);

  const lockDeposit = useCallback(async () => {
    if (!token || !id || !deal) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const onChain = isOnChainMode(health, deal.escrowContractAddress);
      const isEscrow = deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;

      if (onChain && deal.currency === Currency.TON && deal.escrowContractAddress) {
        if (isEscrow) {
          const escrowNano = amountToNano(deal.amount, Currency.TON);
          const gasNano = 50_000_000n;
          const result = await tonConnectUI.sendTransaction({
            validUntil: tonConnectValidUntil(),
            messages: [
              {
                address: deal.escrowContractAddress,
                amount: nanoToTonString(escrowNano + gasNano, Currency.TON),
                payload: customerDepositPayloadBase64(),
              },
            ],
          });
          const d = await api.confirmCustomerDeposit(token, id, { txHash: result.boc });
          setDeal(d);
        } else {
          const depositNano = depositPercentAmount(deal.amount, deal.depositPercent, Currency.TON);
          const gasNano = 50_000_000n;
          const result = await tonConnectUI.sendTransaction({
            validUntil: tonConnectValidUntil(),
            messages: [
              {
                address: deal.escrowContractAddress,
                amount: nanoToTonString(depositNano + gasNano, Currency.TON),
                payload: executorDepositPayloadBase64(),
              },
            ],
          });
          const d = await api.confirmExecutorDeposit(token, id, { txHash: result.boc });
          setDeal(d);
        }
      } else if (onChain && deal.currency === Currency.USDT && deal.escrowContractAddress) {
        const ownerAddress = user?.walletAddress;
        if (!ownerAddress) {
          throw new Error('Wallet address is required for USDT deposit');
        }
        const amount = isEscrow
          ? amountToNano(deal.amount, Currency.USDT)
          : depositPercentAmount(deal.amount, deal.depositPercent, Currency.USDT);
        const tx = await buildUsdtDepositTransaction({
          ownerAddress,
          escrowContractAddress: deal.escrowContractAddress,
          amount,
        });
        const result = await tonConnectUI.sendTransaction({
          validUntil: tonConnectValidUntil(),
          messages: [
            {
              address: tx.jettonWalletAddress,
              amount: tx.tonAmount,
              payload: tx.payload,
            },
          ],
        });
        const d = isEscrow
          ? await api.confirmCustomerDeposit(token, id, { txHash: result.boc })
          : await api.confirmExecutorDeposit(token, id, { txHash: result.boc });
        setDeal(d);
      } else if (onChain && !deal.escrowContractAddress) {
        setActionError('Escrow contract is not deployed yet. Wait for executor wallet setup.');
      } else {
        const d = isEscrow
          ? await api.customerDeposit(token, id)
          : await api.executorDeposit(token, id);
        setDeal(d);
      }
      await refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Deposit failed');
    } finally {
      setActionLoading(false);
    }
  }, [deal, health, id, refetch, setDeal, token, tonConnectUI, user?.walletAddress]);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    const mainButton = tg?.MainButton;
    if (!mainButton || !deal || !canAccessDeposit(deal, user?.id)) {
      mainButton?.hide();
      return;
    }

    const isEscrow = deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;
    const onChain = isOnChainMode(health, deal.escrowContractAddress);
    mainButton.setText(
      onChain
        ? isEscrow
          ? 'Send escrow'
          : 'Send deposit'
        : isEscrow
          ? 'Lock escrow'
          : `Lock deposit (${deal.depositPercent}%)`,
    );
    mainButton.show();

    const onClick = () => {
      if (!walletConnected) return;
      void lockDeposit();
    };

    mainButton.onClick(onClick);
    return () => {
      mainButton.offClick(onClick);
      mainButton.hide();
    };
  }, [deal, health, lockDeposit, user?.id, walletConnected]);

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
  const onChain = isOnChainMode(health, deal.escrowContractAddress);
  const depositAmount = isEscrow
    ? `${deal.amount} ${deal.currency}`
    : `${deal.depositPercent}% of ${deal.amount} ${deal.currency}`;

  return (
    <div className="app-shell">
      <h1 className="page-title">{isEscrow ? 'Lock escrow' : 'Lock deposit'}</h1>
      <WalletBar />
      <DealSummary deal={deal} />

      <Section header={isEscrow ? 'Customer escrow' : 'Platform deposit'}>
        <p>
          {isEscrow ? 'Amount to lock:' : 'Deposit due:'} {depositAmount}
        </p>
        {onChain && deal.escrowContractAddress && (
          <p className="hint-text">Escrow contract: {deal.escrowContractAddress}</p>
        )}
        {!walletConnected && <p className="error-text">Connect wallet to continue.</p>}
        {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}
        <Button
          stretched
          disabled={!walletConnected}
          loading={actionLoading}
          onClick={() => void lockDeposit()}
        >
          {onChain
            ? isEscrow
              ? 'Send escrow on-chain'
              : 'Send deposit on-chain'
            : isEscrow
              ? 'Mock lock escrow'
              : `Mock lock deposit (${deal.depositPercent}%)`}
        </Button>
      </Section>
    </div>
  );
}
