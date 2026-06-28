import { Currency, DealStatus } from '@dontrust/shared';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Button, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import { api } from '../../api/client';
import { DealSummary } from '../../components/DealSummary';
import { useWalletConnected, WalletBar } from '../../components/WalletBar';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { requiresTonConnect, useHealth } from '../../hooks/useHealth';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessDeposit } from '../../lib/dealRoutes';
import {
  amountToNano,
  buildUsdtDepositTransaction,
  customerDepositPayloadBase64,
  depositPercentAmount,
  executorDepositPayloadBase64,
  nanoToTonString,
} from '../../lib/escrowMessages';
import { buildSendTransactionRequest, isWalletOnExpectedNetwork, walletNetworkMismatchMessage } from '../../lib/tonConnectConfig';
import { useResolvedWalletAddress } from '../../hooks/useWalletSessionSync';

export function DealDepositPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const walletConnected = useWalletConnected();
  const health = useHealth();
  const resolvedWalletAddress = useResolvedWalletAddress();
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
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
      const tonConnect = requiresTonConnect(health);
      const isEscrow = deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;

      if (tonConnect && !deal.escrowContractAddress) {
        setActionError(
          'Escrow contract is not ready. Ask the executor to open Don Trust and connect a wallet, then tap Retry.',
        );
        return;
      }

      if (tonConnect && wallet?.account.chain && !isWalletOnExpectedNetwork(wallet.account.chain)) {
        setActionError(walletNetworkMismatchMessage());
        return;
      }

      if (!tonConnect) {
        const d = isEscrow
          ? await api.confirmCustomerDeposit(token, id)
          : await api.confirmExecutorDeposit(token, id);
        setDeal(d);
        await refetch();
        return;
      }

      if (deal.currency === Currency.TON && deal.escrowContractAddress) {
        if (isEscrow) {
          const escrowNano = amountToNano(deal.amount, Currency.TON);
          const gasNano = 50_000_000n;
          const result = await tonConnectUI.sendTransaction(
            buildSendTransactionRequest([
              {
                address: deal.escrowContractAddress,
                amount: nanoToTonString(escrowNano + gasNano, Currency.TON),
                payload: customerDepositPayloadBase64(),
              },
            ]),
          );
          const d = await api.confirmCustomerDeposit(token, id, { txHash: result.boc });
          setDeal(d);
        } else {
          const depositNano = depositPercentAmount(deal.amount, deal.depositPercent, Currency.TON);
          const gasNano = 50_000_000n;
          const result = await tonConnectUI.sendTransaction(
            buildSendTransactionRequest([
              {
                address: deal.escrowContractAddress,
                amount: nanoToTonString(depositNano + gasNano, Currency.TON),
                payload: executorDepositPayloadBase64(),
              },
            ]),
          );
          const d = await api.confirmExecutorDeposit(token, id, { txHash: result.boc });
          setDeal(d);
        }
      } else if (deal.currency === Currency.USDT && deal.escrowContractAddress) {
        const ownerAddress = resolvedWalletAddress;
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
        const result = await tonConnectUI.sendTransaction(
          buildSendTransactionRequest([
            {
              address: tx.jettonWalletAddress,
              amount: tx.tonAmount,
              payload: tx.payload,
            },
          ]),
        );
        const d = isEscrow
          ? await api.confirmCustomerDeposit(token, id, { txHash: result.boc })
          : await api.confirmExecutorDeposit(token, id, { txHash: result.boc });
        setDeal(d);
      }
      await refetch();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Deposit failed';
      if (message.toLowerCase().includes('wrong network')) {
        setActionError(walletNetworkMismatchMessage());
      } else {
        setActionError(message);
      }
    } finally {
      setActionLoading(false);
    }
  }, [deal, health, id, refetch, resolvedWalletAddress, setDeal, token, tonConnectUI, wallet?.account.chain]);

  const retryEscrow = useCallback(async () => {
    if (!token || !id) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const d = await api.retryEscrowDeploy(token, id);
      setDeal(d);
      await refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Retry failed');
    } finally {
      setActionLoading(false);
    }
  }, [id, refetch, setDeal, token]);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    const mainButton = tg?.MainButton;
    if (!mainButton || !deal || !canAccessDeposit(deal, user?.id)) {
      mainButton?.hide();
      return;
    }

    const isEscrow = deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;
    mainButton.setText(
      isEscrow ? 'Lock escrow' : `Lock deposit (${deal.depositPercent}%)`,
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
  }, [deal, lockDeposit, user?.id, walletConnected]);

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
  const tonConnect = requiresTonConnect(health);
  const escrowPending = tonConnect && !deal.escrowContractAddress;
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
        {!walletConnected && <p className="error-text">Connect wallet to continue.</p>}
        {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}
        {escrowPending && (
          <Button stretched mode="bezeled" loading={actionLoading} onClick={() => void retryEscrow()}>
            Retry escrow setup
          </Button>
        )}
        <Button
          stretched
          disabled={!walletConnected || escrowPending}
          loading={actionLoading}
          onClick={() => void lockDeposit()}
        >
          {isEscrow ? 'Lock escrow' : `Lock deposit (${deal.depositPercent}%)`}
        </Button>
      </Section>
    </div>
  );
}
