import { DealStatus, type DealDto } from '@dontrust/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Button, Section } from '@telegram-apps/telegram-ui';
import { useWalletConnected } from './WalletBar';
import { useResolvedWalletAddress } from '../hooks/useWalletSessionSync';
import { requiresTonConnect, useHealth } from '../hooks/useHealth';
import {
  atomicToBigInt,
  getDeadlineState,
  getSettlementDeadline,
  type DealSettlementRole,
} from '../lib/dealSettlement';
import {
  buildVaultDirectTransactionMessage,
  resolveOnChainDealId,
  resolveEscrowVaultAddress,
  vaultClaimRemainingPayloadBase64,
  vaultDeclineRemainingPayloadBase64,
} from '../lib/escrowMessages';
import { buildSendTransactionRequest, isWalletOnExpectedNetwork, walletNetworkMismatchMessage } from '../lib/tonConnectConfig';
import { normalizeWalletAddress } from '../lib/walletAddress';

type DealSettlementActionsProps = {
  deal: DealDto;
  role: DealSettlementRole;
  loading?: boolean;
  onOpenDispute?: () => void;
  /** Customer: navigate to acceptance for Pay full / Pay partial */
  showPaymentActions?: boolean;
  onChainActionComplete?: () => DealDto | null | Promise<DealDto | null>;
};

function confirmSettlementAction(params: { title: string; message: string }): Promise<boolean> {
  const showPopup = window.Telegram?.WebApp?.showPopup;
  if (showPopup) {
    return new Promise((resolve) => {
      try {
        showPopup(
          {
            title: params.title.slice(0, 64),
            message: params.message.slice(0, 256),
            buttons: [
              { id: 'confirm', type: 'default', text: 'Continue' },
              { id: 'cancel', type: 'close', text: 'Cancel' },
            ],
          },
          (buttonId?: string) => resolve(buttonId === 'confirm'),
        );
      } catch {
        resolve(window.confirm(params.message));
      }
    });
  }
  return Promise.resolve(window.confirm(params.message));
}

function hasVaultBalance(deal: DealDto): boolean {
  const balance = atomicToBigInt(deal.vaultBalanceNano);
  return balance !== null && balance > 0n;
}

function settlementPassed(deal: DealDto): boolean {
  const settlementDeadline = getSettlementDeadline(
    deal.deadline,
    deal.gracePeriodDays,
    deal.onChainDeadline,
    deal.settlementDeadlineAt,
  );
  return getDeadlineState(settlementDeadline, Date.now()).overdue;
}

const POLL_ATTEMPTS = 20;
const POLL_INTERVAL_MS = 3_000;

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function DealSettlementActions({
  deal,
  role,
  loading = false,
  onOpenDispute,
  showPaymentActions = false,
  onChainActionComplete,
}: DealSettlementActionsProps) {
  const navigate = useNavigate();
  const health = useHealth();
  const walletConnected = useWalletConnected();
  const resolvedWalletAddress = useResolvedWalletAddress();
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const [walletActionLoading, setWalletActionLoading] = useState(false);
  const [walletActionError, setWalletActionError] = useState<string | null>(null);
  const [walletActionStatus, setWalletActionStatus] = useState<string | null>(null);
  const dealId = deal.id;
  const acceptancePath = `/deals/${dealId}/acceptance`;
  const tonConnect = requiresTonConnect(health);
  const busy = loading || walletActionLoading;
  const connectedWallet = normalizeWalletAddress(resolvedWalletAddress);
  const expectedExecutorWallet = normalizeWalletAddress(
    deal.expectedExecutorWallet ?? deal.executor?.walletAddress ?? null,
  );

  const waitForSettlementComplete = async () => {
    for (let i = 0; i < POLL_ATTEMPTS; i += 1) {
      const fresh = await onChainActionComplete?.();
      if (
        fresh?.status === DealStatus.COMPLETED ||
        fresh?.status === DealStatus.CANCELLED ||
        fresh?.vaultBalanceNano === '0'
      ) {
        return;
      }
      await sleep(POLL_INTERVAL_MS);
    }
    throw new Error('Vault confirmation is still pending. Refresh the deal in a moment.');
  };

  const sendExecutorVaultAction = async (params: {
    title: string;
    message: string;
    payloadFactory: (onChainDealId: bigint) => string;
  }) => {
    setWalletActionError(null);
    setWalletActionStatus(null);
    try {
      if (!tonConnect) {
        throw new Error('Wallet action requires on-chain mode');
      }
      if (!walletConnected) {
        throw new Error('Connect wallet to continue');
      }
      if (wallet?.account.chain && !isWalletOnExpectedNetwork(wallet.account.chain)) {
        throw new Error(walletNetworkMismatchMessage());
      }
      if (expectedExecutorWallet && connectedWallet && connectedWallet !== expectedExecutorWallet) {
        throw new Error('Connected wallet does not match the executor wallet for this deal.');
      }
      const vaultAddress = resolveEscrowVaultAddress(deal);
      if (!vaultAddress) {
        throw new Error('ESCROW_VAULT_ADDRESS is not configured for the Mini App');
      }
      const confirmed = await confirmSettlementAction(params);
      if (!confirmed) return;

      setWalletActionLoading(true);
      const onChainDealId = await resolveOnChainDealId(deal);
      await tonConnectUI.sendTransaction(
        buildSendTransactionRequest([
          buildVaultDirectTransactionMessage({
            vaultAddress,
            currency: deal.currency,
            payload: params.payloadFactory(onChainDealId),
          }),
        ]),
      );
      setWalletActionStatus('Transaction sent. Waiting for the Vault confirmation...');
      await waitForSettlementComplete();
    } catch (e) {
      setWalletActionError(e instanceof Error ? e.message : 'Wallet action failed');
    } finally {
      setWalletActionLoading(false);
    }
  };

  if (
    deal.status === DealStatus.COMPLETED ||
    deal.status === DealStatus.CANCELLED ||
    !hasVaultBalance(deal)
  ) {
    return null;
  }

  const customerSettlement =
    role === 'customer' &&
    (deal.status === DealStatus.AWAITING_ACCEPTANCE ||
      deal.status === DealStatus.GRACE_PERIOD ||
      deal.status === DealStatus.DISPUTED);

  const executorSettlement =
    role === 'executor' &&
    deal.resultNote &&
    (deal.status === DealStatus.AWAITING_ACCEPTANCE ||
      deal.status === DealStatus.GRACE_PERIOD ||
      deal.status === DealStatus.RENEGOTIATION);

  if (!customerSettlement && !executorSettlement) {
    return null;
  }

  if (role === 'customer' && customerSettlement) {
    return (
      <Section header="Settlement actions">
        <div className="section-body form-stack">
          {showPaymentActions ? (
            <>
              <Button stretched loading={busy} onClick={() => navigate(acceptancePath)}>
                Pay full
              </Button>
              <Button
                stretched
                mode="bezeled"
                loading={busy}
                onClick={() => navigate(acceptancePath)}
              >
                Pay partial
              </Button>
            </>
          ) : (
            <Button stretched onClick={() => navigate(acceptancePath)}>
              Review and pay
            </Button>
          )}
          {onOpenDispute && deal.status !== DealStatus.DISPUTED && (
            <Button stretched mode="gray" loading={busy} onClick={onOpenDispute}>
              Open dispute
            </Button>
          )}
          {!showPaymentActions && (
            <p className="hint-text">
              Use Review and pay on the acceptance screen for Vault payment and remainder actions.
            </p>
          )}
        </div>
      </Section>
    );
  }

  if (role === 'executor' && executorSettlement) {
    const claimReady =
      settlementPassed(deal) && !deal.remainderRequested && deal.status !== DealStatus.DISPUTED;

    return (
      <Section header="Settlement actions">
        <div className="section-body form-stack">
          <Button
            stretched
            disabled={!claimReady || !tonConnect || !walletConnected || busy}
            loading={walletActionLoading}
            onClick={() =>
              void sendExecutorVaultAction({
                title: 'Claim payment?',
                message: 'ClaimRemaining sends the remaining Vault balance to you. It is only valid after the settlement deadline and when no remainder request is open.',
                payloadFactory: vaultClaimRemainingPayloadBase64,
              })
            }
          >
            Claim payment
          </Button>
          <Button
            stretched
            mode="bezeled"
            disabled={!tonConnect || !walletConnected || busy}
            loading={walletActionLoading}
            onClick={() =>
              void sendExecutorVaultAction({
                title: 'Decline remaining?',
                message: 'DeclineRemaining refunds the full remaining Vault balance to the customer and closes the on-chain deal.',
                payloadFactory: vaultDeclineRemainingPayloadBase64,
              })
            }
          >
            Decline remaining
          </Button>
          {onOpenDispute && deal.status !== DealStatus.DISPUTED && (
            <Button stretched mode="gray" loading={busy} onClick={onOpenDispute}>
              Open dispute
            </Button>
          )}
          {walletActionError && <p className="error-text">{walletActionError}</p>}
          {walletActionStatus && <p className="hint-text">{walletActionStatus}</p>}
          <p className="hint-text">
            {claimReady
              ? 'Claim payment is available now if the connected wallet is the executor wallet.'
              : deal.remainderRequested
                ? 'Claim payment is blocked while the customer remainder request is open.'
                : 'Claim payment becomes available after the settlement deadline if the customer takes no action.'}
          </p>
        </div>
      </Section>
    );
  }

  return null;
}
