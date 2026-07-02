import { Currency, DealStatus } from '@dontrust/shared';
import { useCallback, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Button, Placeholder, Section } from '@telegram-apps/telegram-ui';
import { ApiError, api } from '../../api/client';
import { DealSummary } from '../../components/DealSummary';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { PageLoader } from '../../components/PageLoader';
import { useWalletConnected, WalletBar } from '../../components/WalletBar';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { requiresTonConnect, useHealth } from '../../hooks/useHealth';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { useHideTelegramMainButton } from '../../hooks/useHideTelegramMainButton';
import { canAccessDeposit } from '../../lib/dealRoutes';
import {
  TON_ACTION_BUFFER_NANO,
  amountToNano,
  buildVaultTonOpenDealMessage,
  buildVaultTonPayFeeMessage,
  buildVaultUsdtOpenDealTransaction,
  buildVaultUsdtPayFeeTransaction,
  deadlineUnix,
  resolveOnChainDealId,
  depositPercentAmount,
  formatChainAmount,
  gracePeriodSeconds,
  resolveEscrowVaultAddress,
} from '../../lib/escrowMessages';
import { buildSendTransactionRequest, isWalletOnExpectedNetwork, walletNetworkMismatchMessage } from '../../lib/tonConnectConfig';
import { formatWalletAddressShort, normalizeWalletAddress } from '../../lib/walletAddress';
import { useResolvedWalletAddress } from '../../hooks/useWalletSessionSync';

const TELEGRAM_POPUP_MESSAGE_MAX = 256;
const TELEGRAM_POPUP_TITLE_MAX = 64;
const POLL_ATTEMPTS = 20;
const POLL_INTERVAL_MS = 3_000;

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function retryDepositConfirmation<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; i < POLL_ATTEMPTS; i += 1) {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 408) {
        throw e;
      }
      await sleep(POLL_INTERVAL_MS);
    }
  }
  throw new Error('Vault confirmation is still pending. Refresh the deal in a moment.');
}

function confirmTonLock(params: {
  title: string;
  lockedAmount: string;
  totalAmount: string;
  bufferAmount: string;
  escrowAddress: string;
}): Promise<boolean> {
  const popupMessage = [
    `Wallet will show ${params.totalAmount} (${params.lockedAmount} escrow + up to ${params.bufferAmount} network fee).`,
    '@wallet may warn about testnet verification.',
    'Confirm the EscrowVault address shown on this screen before continuing.',
  ].join(' ');

  const fallbackMessage = [
    `Wallet will show ${params.totalAmount}.`,
    `Escrow: ${params.lockedAmount} + up to ${params.bufferAmount} fee.`,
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
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);
  useHideTelegramMainButton();

  const lockDeposit = useCallback(async () => {
    if (!token || !id || !deal) return;
    setActionLoading(true);
    setActionError(null);
    setActionStatus(null);
    try {
      const tonConnect = requiresTonConnect(health);
      const activeDeal = deal;
      const isEscrow =
        activeDeal.status === DealStatus.DRAFT ||
        activeDeal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT;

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

      const vaultAddress = resolveEscrowVaultAddress(activeDeal);
      if (!vaultAddress) {
        throw new Error('ESCROW_VAULT_ADDRESS is not configured for the Mini App');
      }

      const connectedWallet = normalizeWalletAddress(resolvedWalletAddress);
      const expectedWallet = normalizeWalletAddress(
        isEscrow
          ? activeDeal.customer?.walletAddress ?? null
          : activeDeal.expectedExecutorWallet ?? activeDeal.executor?.walletAddress ?? null,
      );
      if (expectedWallet && connectedWallet && expectedWallet !== connectedWallet) {
        throw new Error(
          isEscrow
            ? 'Connected wallet does not match the customer wallet for this deal.'
            : 'Connected wallet does not match the executor wallet for this deal.',
        );
      }

      const onChainDealId = await resolveOnChainDealId(activeDeal);

      if (activeDeal.currency === Currency.TON) {
        if (isEscrow) {
          const executorAddress = activeDeal.expectedExecutorWallet ?? activeDeal.executor?.walletAddress;
          if (!executorAddress) {
            throw new Error(
              `Executor @${activeDeal.executorUsername} must open Don Trust and connect a wallet before you lock escrow.`,
            );
          }
          const escrowNano = amountToNano(activeDeal.amount, Currency.TON);
          const totalNano = escrowNano + TON_ACTION_BUFFER_NANO;
          const confirmed = await confirmTonLock({
            title: 'Lock escrow?',
            lockedAmount: `${formatChainAmount(escrowNano, Currency.TON)} TON`,
            totalAmount: `${formatChainAmount(totalNano, Currency.TON)} TON`,
            bufferAmount: `${formatChainAmount(TON_ACTION_BUFFER_NANO, Currency.TON)} TON`,
            escrowAddress: vaultAddress,
          });
          if (!confirmed) return;

          const result = await tonConnectUI.sendTransaction(
            buildSendTransactionRequest([
              buildVaultTonOpenDealMessage({
                vaultAddress,
                dealId: onChainDealId,
                executorAddress,
                escrowAmount: escrowNano,
                depositPercent: activeDeal.depositPercent,
                deadlineUnix: deadlineUnix(activeDeal.deadline),
                gracePeriodSeconds: gracePeriodSeconds(activeDeal.gracePeriodDays),
              }),
            ]),
          );
          setActionStatus('Transaction sent. Waiting for the Vault to confirm escrow funding...');
          const d = await retryDepositConfirmation(() =>
            api.confirmCustomerDeposit(token, id, { txHash: result.boc }),
          );
          setDeal(d);
        } else {
          const depositNano = depositPercentAmount(activeDeal.amount, activeDeal.depositPercent, Currency.TON);
          const totalNano = depositNano + TON_ACTION_BUFFER_NANO;
          const confirmed = await confirmTonLock({
            title: 'Lock deposit?',
            lockedAmount: `${formatChainAmount(depositNano, Currency.TON)} TON`,
            totalAmount: `${formatChainAmount(totalNano, Currency.TON)} TON`,
            bufferAmount: `${formatChainAmount(TON_ACTION_BUFFER_NANO, Currency.TON)} TON`,
            escrowAddress: vaultAddress,
          });
          if (!confirmed) return;

          const result = await tonConnectUI.sendTransaction(
            buildSendTransactionRequest([
              buildVaultTonPayFeeMessage({
                vaultAddress,
                dealId: onChainDealId,
                feeAmount: depositNano,
              }),
            ]),
          );
          setActionStatus('Transaction sent. Waiting for the Vault to confirm the platform fee...');
          const d = await retryDepositConfirmation(() =>
            api.confirmExecutorDeposit(token, id, { txHash: result.boc }),
          );
          setDeal(d);
        }
      } else if (activeDeal.currency === Currency.USDT) {
        const ownerAddress = resolvedWalletAddress;
        if (!ownerAddress) {
          throw new Error('Wallet address is required for USDT deposit');
        }
        const amount = isEscrow
          ? amountToNano(activeDeal.amount, Currency.USDT)
          : depositPercentAmount(activeDeal.amount, activeDeal.depositPercent, Currency.USDT);
        const executorAddress = activeDeal.expectedExecutorWallet ?? activeDeal.executor?.walletAddress;
        if (isEscrow && !executorAddress) {
          throw new Error(
            `Executor @${activeDeal.executorUsername} must open Don Trust and connect a wallet before you lock escrow.`,
          );
        }
        const tx = isEscrow
          ? await buildVaultUsdtOpenDealTransaction({
              ownerAddress,
              vaultAddress,
              dealId: onChainDealId,
              executorAddress: executorAddress!,
              amount,
              depositPercent: activeDeal.depositPercent,
              deadlineUnix: deadlineUnix(activeDeal.deadline),
              gracePeriodSeconds: gracePeriodSeconds(activeDeal.gracePeriodDays),
            })
          : await buildVaultUsdtPayFeeTransaction({
              ownerAddress,
              vaultAddress,
              dealId: onChainDealId,
              amount,
            });
        const confirmed = await confirmTonLock({
          title: isEscrow ? 'Lock USDT escrow?' : 'Pay USDT fee?',
          lockedAmount: `${formatChainAmount(amount, Currency.USDT)} USDT`,
          totalAmount: '0.1 TON',
          bufferAmount: '0.1 TON',
          escrowAddress: vaultAddress,
        });
        if (!confirmed) return;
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
          ? await retryDepositConfirmation(() =>
              api.confirmCustomerDeposit(token, id, { txHash: result.boc }),
            )
          : await retryDepositConfirmation(() =>
              api.confirmExecutorDeposit(token, id, { txHash: result.boc }),
            );
        setActionStatus(
          isEscrow
            ? 'Transaction sent. Waiting for the Vault to confirm USDT escrow funding...'
            : 'Transaction sent. Waiting for the Vault to confirm the USDT platform fee...',
        );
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

  if (loading) {
    return <PageLoader />;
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
  const vaultAddress = resolveEscrowVaultAddress(deal);
  const vaultAddressMissing = tonConnect && !vaultAddress;
  const connectedWallet = normalizeWalletAddress(resolvedWalletAddress);
  const resolvedExecutorWallet = normalizeWalletAddress(
    deal.expectedExecutorWallet ?? deal.executor?.walletAddress ?? null,
  );
  const expectedExecutorWallet = normalizeWalletAddress(deal.expectedExecutorWallet ?? null);
  const expectedCustomerWallet = normalizeWalletAddress(deal.customer?.walletAddress ?? null);
  const missingExecutorWallet = isEscrow && tonConnect && !resolvedExecutorWallet;
  const walletMismatch =
    isEscrow
      ? Boolean(expectedCustomerWallet && connectedWallet && connectedWallet !== expectedCustomerWallet)
      : Boolean(expectedExecutorWallet && connectedWallet && connectedWallet !== expectedExecutorWallet);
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
        {vaultAddress && <p className="hint-text">EscrowVault: {vaultAddress}</p>}
        {!walletConnected && <p className="error-text">Connect wallet to continue.</p>}
        {vaultAddressMissing && (
          <p className="error-text">ESCROW_VAULT_ADDRESS is not configured for this network.</p>
        )}
        {missingExecutorWallet && (
          <p className="error-text">
            Executor @{deal.executorUsername} must open Don Trust and connect a wallet before you
            lock escrow. Your connected wallet is for the customer side only.
          </p>
        )}
        {walletMismatch && (
          <p className="error-text">
            Connected wallet does not match the escrow contract. Switch to{' '}
            {formatWalletAddressShort((isEscrow ? expectedCustomerWallet : expectedExecutorWallet)!)} in your wallet app.
          </p>
        )}
        {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}
        {actionStatus && <p className="hint-text">{actionStatus}</p>}
        <Button
          stretched
          disabled={
            !walletConnected ||
            actionLoading ||
            walletMismatch ||
            vaultAddressMissing ||
            missingExecutorWallet
          }
          loading={actionLoading}
          onClick={() => void lockDeposit()}
        >
          {isEscrow ? 'Lock escrow' : `Lock deposit (${deal.depositPercent}%)`}
        </Button>
      </Section>
      <LoadingOverlay visible={actionLoading} />
    </div>
  );
}
