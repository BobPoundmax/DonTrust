import { Currency, DealStatus, type DealDto } from '@dontrust/shared';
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
  TON_ACTION_BUFFER_NANO,
  amountToNano,
  buildUsdtDepositTransaction,
  customerDepositPayloadBase64,
  depositPercentAmount,
  executorDepositPayloadBase64,
  formatChainAmount,
  nanoToTonString,
} from '../../lib/escrowMessages';
import { buildSendTransactionRequest, isWalletOnExpectedNetwork, walletNetworkMismatchMessage } from '../../lib/tonConnectConfig';
import { useResolvedWalletAddress } from '../../hooks/useWalletSessionSync';

const TELEGRAM_POPUP_MESSAGE_MAX = 256;
const TELEGRAM_POPUP_TITLE_MAX = 64;

function confirmTonLock(params: {
  title: string;
  lockedAmount: string;
  totalAmount: string;
  bufferAmount: string;
  escrowAddress: string;
}): Promise<boolean> {
  const popupMessage = [
    `Wallet will show ${params.totalAmount} TON (${params.lockedAmount} escrow + up to ${params.bufferAmount} network fee).`,
    '@wallet may warn about testnet verification.',
    'Confirm the escrow address shown on this screen before continuing.',
  ].join(' ');

  const fallbackMessage = [
    `Wallet will show ${params.totalAmount} TON.`,
    `Escrow: ${params.lockedAmount} TON + up to ${params.bufferAmount} TON fee.`,
    `Recipient must be: ${params.escrowAddress}`,
  ].join('\n\n');

  const title = params.title.slice(0, TELEGRAM_POPUP_TITLE_MAX);
  const message =
    popupMessage.length <= TELEGRAM_POPUP_MESSAGE_MAX
      ? popupMessage
      : popupMessage.slice(0, TELEGRAM_POPUP_MESSAGE_MAX - 1);

  const showPopup = window.Telegram?.WebApp?.showPopup;
  if (showPopup) {
    return new Promise((resolve) => {
      try {
        showPopup(
          {
            title,
            message,
            buttons: [
              { id: 'confirm', type: 'default', text: 'Continue' },
              { id: 'cancel', type: 'close', text: 'Cancel' },
            ],
          },
          (buttonId?: string) => resolve(buttonId === 'confirm'),
        );
      } catch (err) {
        // #region agent log
        fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '40b043' },
          body: JSON.stringify({
            sessionId: '40b043',
            location: 'DealDepositPage.tsx:confirmTonLock',
            message: 'showPopup failed, using confirm fallback',
            data: {
              error: err instanceof Error ? err.message : String(err),
              messageLength: message.length,
            },
            hypothesisId: 'H',
            timestamp: Date.now(),
          }),
        }).catch(() => {});
        // #endregion
        resolve(window.confirm(fallbackMessage));
      }
    });
  }

  return Promise.resolve(window.confirm(fallbackMessage));
}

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

  const ensureEscrowAddress = useCallback(async (): Promise<DealDto | null> => {
    if (!token || !id || !deal) return null;
    if (!requiresTonConnect(health) || deal.escrowContractAddress) return deal;
    const d = await api.retryEscrowDeploy(token, id);
    setDeal(d);
    return d;
  }, [deal, health, id, setDeal, token]);

  useEffect(() => {
    if (!token || !id || !deal || !walletConnected || loading) return;
    if (!requiresTonConnect(health) || deal.escrowContractAddress) return;

    let cancelled = false;
    void (async () => {
      setActionLoading(true);
      setActionError(null);
      try {
        const d = await api.retryEscrowDeploy(token, id);
        if (!cancelled) setDeal(d);
      } catch (e) {
        if (!cancelled) {
          setActionError(e instanceof Error ? e.message : 'Escrow setup failed');
        }
      } finally {
        if (!cancelled) setActionLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [deal?.escrowContractAddress, deal?.id, health, id, loading, setDeal, token, walletConnected]);

  const lockDeposit = useCallback(async () => {
    if (!token || !id || !deal) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const tonConnect = requiresTonConnect(health);
      let activeDeal = deal;
      const isEscrow =
        activeDeal.status === DealStatus.DRAFT ||
        activeDeal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;

      if (tonConnect && !activeDeal.escrowContractAddress) {
        // #region agent log
        fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '40b043' },
          body: JSON.stringify({
            sessionId: '40b043',
            location: 'DealDepositPage.tsx:lockDeposit',
            message: 'lock: auto retry escrow before deposit',
            data: { dealId: id, status: activeDeal.status, executorUsername: activeDeal.executorUsername },
            hypothesisId: 'E',
            timestamp: Date.now(),
          }),
        }).catch(() => {});
        // #endregion
        try {
          const ready = await ensureEscrowAddress();
          if (!ready?.escrowContractAddress) {
            setActionError(
              'Escrow contract is not ready yet. Wait a moment and try again, or ask the executor to reconnect their wallet.',
            );
            return;
          }
          activeDeal = ready;
        } catch (e) {
          setActionError(e instanceof Error ? e.message : 'Escrow setup failed');
          return;
        }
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

      if (activeDeal.currency === Currency.TON && activeDeal.escrowContractAddress) {
        if (tonConnect && activeDeal.escrowOnChainReady === false) {
          setActionError(
            'Escrow contract is not active on chain yet. Tap Retry escrow setup and wait until it succeeds before locking.',
          );
          return;
        }
        if (isEscrow) {
          const escrowNano = amountToNano(activeDeal.amount, Currency.TON);
          const totalNano = escrowNano + TON_ACTION_BUFFER_NANO;
          const confirmed = await confirmTonLock({
            title: 'Lock escrow?',
            lockedAmount: formatChainAmount(escrowNano, Currency.TON),
            totalAmount: formatChainAmount(totalNano, Currency.TON),
            bufferAmount: formatChainAmount(TON_ACTION_BUFFER_NANO, Currency.TON),
            escrowAddress: activeDeal.escrowContractAddress,
          });
          if (!confirmed) return;

          const result = await tonConnectUI.sendTransaction(
            buildSendTransactionRequest([
              {
                address: activeDeal.escrowContractAddress,
                amount: nanoToTonString(totalNano, Currency.TON),
                payload: customerDepositPayloadBase64(),
              },
            ]),
          );
          const d = await api.confirmCustomerDeposit(token, id, { txHash: result.boc });
          setDeal(d);
        } else {
          const depositNano = depositPercentAmount(activeDeal.amount, activeDeal.depositPercent, Currency.TON);
          const totalNano = depositNano + TON_ACTION_BUFFER_NANO;
          const confirmed = await confirmTonLock({
            title: 'Lock deposit?',
            lockedAmount: formatChainAmount(depositNano, Currency.TON),
            totalAmount: formatChainAmount(totalNano, Currency.TON),
            bufferAmount: formatChainAmount(TON_ACTION_BUFFER_NANO, Currency.TON),
            escrowAddress: activeDeal.escrowContractAddress,
          });
          if (!confirmed) return;

          const result = await tonConnectUI.sendTransaction(
            buildSendTransactionRequest([
              {
                address: activeDeal.escrowContractAddress,
                amount: nanoToTonString(totalNano, Currency.TON),
                payload: executorDepositPayloadBase64(),
              },
            ]),
          );
          const d = await api.confirmExecutorDeposit(token, id, { txHash: result.boc });
          setDeal(d);
        }
      } else if (activeDeal.currency === Currency.USDT && activeDeal.escrowContractAddress) {
        const ownerAddress = resolvedWalletAddress;
        if (!ownerAddress) {
          throw new Error('Wallet address is required for USDT deposit');
        }
        const amount = isEscrow
          ? amountToNano(activeDeal.amount, Currency.USDT)
          : depositPercentAmount(activeDeal.amount, activeDeal.depositPercent, Currency.USDT);
        const tx = await buildUsdtDepositTransaction({
          ownerAddress,
          escrowContractAddress: activeDeal.escrowContractAddress,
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
  }, [deal, ensureEscrowAddress, health, id, refetch, resolvedWalletAddress, setDeal, token, tonConnectUI, wallet?.account.chain]);

  const retryEscrow = useCallback(async () => {
    if (!token || !id) return;
    setActionLoading(true);
    setActionError(null);
    try {
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '40b043' },
        body: JSON.stringify({
          sessionId: '40b043',
          location: 'DealDepositPage.tsx:retryEscrow',
          message: 'retry escrow tapped',
          data: { dealId: id, status: deal?.status, executorUsername: deal?.executorUsername },
          hypothesisId: 'E',
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      const d = await api.retryEscrowDeploy(token, id);
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '40b043' },
        body: JSON.stringify({
          sessionId: '40b043',
          location: 'DealDepositPage.tsx:retryEscrow',
          message: 'retry escrow succeeded',
          data: {
            dealId: id,
            escrowContractAddress: d.escrowContractAddress,
            status: d.status,
          },
          hypothesisId: 'D',
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      setDeal(d);
      await refetch();
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Retry failed';
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '40b043' },
        body: JSON.stringify({
          sessionId: '40b043',
          location: 'DealDepositPage.tsx:retryEscrow',
          message: 'retry escrow API error',
          data: { dealId: id, error: errMsg },
          hypothesisId: 'D',
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      setActionError(errMsg);
    } finally {
      setActionLoading(false);
    }
  }, [deal?.executorUsername, deal?.status, id, refetch, setDeal, token]);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    const mainButton = tg?.MainButton;
    if (!mainButton || !deal || !canAccessDeposit(deal, user?.id)) {
      mainButton?.hide();
      return;
    }

    const isEscrow =
      deal.status === DealStatus.DRAFT || deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;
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

  const isEscrow =
    deal.status === DealStatus.DRAFT || deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;
  const tonConnect = requiresTonConnect(health);
  const escrowPending =
    tonConnect && (!deal.escrowContractAddress || deal.escrowOnChainReady === false);
  const depositAmount = isEscrow
    ? `${deal.amount} ${deal.currency}`
    : `${deal.depositPercent}% of ${deal.amount} ${deal.currency}`;
  const tonBufferHint =
    tonConnect && deal.currency === Currency.TON
      ? (() => {
          const lockedNano = isEscrow
            ? amountToNano(deal.amount, Currency.TON)
            : depositPercentAmount(deal.amount, deal.depositPercent, Currency.TON);
          const totalNano = lockedNano + TON_ACTION_BUFFER_NANO;
          return `Wallet will show ${formatChainAmount(totalNano, Currency.TON)} TON total (${formatChainAmount(lockedNano, Currency.TON)} locked + ${formatChainAmount(TON_ACTION_BUFFER_NANO, Currency.TON)} contract buffer for gas/storage).`;
        })()
      : null;

  return (
    <div className="app-shell">
      <h1 className="page-title">{isEscrow ? 'Lock escrow' : 'Lock deposit'}</h1>
      <WalletBar />
      <DealSummary deal={deal} />

      <Section header={isEscrow ? 'Customer escrow' : 'Platform deposit'}>
        <p>
          {isEscrow ? 'Amount to lock:' : 'Deposit due:'} {depositAmount}
        </p>
        {tonBufferHint && <p className="hint-text">{tonBufferHint}</p>}
        {deal.escrowContractAddress && (
          <p className="hint-text">Escrow contract: {deal.escrowContractAddress}</p>
        )}
        {!walletConnected && <p className="error-text">Connect wallet to continue.</p>}
        {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}
        {escrowPending && (
          <p className="hint-text">
            Escrow contract must be active on chain before you can lock funds. Use Retry escrow setup
            if it stays pending.
          </p>
        )}
        {escrowPending && (
          <Button stretched mode="bezeled" loading={actionLoading} onClick={() => void retryEscrow()}>
            Retry escrow setup
          </Button>
        )}
        <Button
          stretched
          disabled={!walletConnected || escrowPending || actionLoading}
          loading={actionLoading}
          onClick={() => void lockDeposit()}
        >
          {isEscrow ? 'Lock escrow' : `Lock deposit (${deal.depositPercent}%)`}
        </Button>
      </Section>
    </div>
  );
}
