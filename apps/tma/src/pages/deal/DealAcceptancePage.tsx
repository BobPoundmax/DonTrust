import { Currency, DealStatus, type DealDto } from '@dontrust/shared';
import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Button, Input, Placeholder, Section } from '@telegram-apps/telegram-ui';
import { ApiError, api } from '../../api/client';
import { DealConsequenceBanner } from '../../components/DealConsequenceBanner';
import { DealRenegotiationPanel } from '../../components/DealRenegotiationPanel';
import { DealSettlementActions } from '../../components/DealSettlementActions';
import { DealSettlementTimers } from '../../components/DealSettlementTimers';
import { DealSummary } from '../../components/DealSummary';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { PageLoader } from '../../components/PageLoader';
import { useWalletConnected, WalletBar } from '../../components/WalletBar';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { requiresTonConnect, useHealth } from '../../hooks/useHealth';
import { useResolvedWalletAddress } from '../../hooks/useWalletSessionSync';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessAcceptance, isCustomer, isExecutor } from '../../lib/dealRoutes';
import {
  atomicToBigInt,
  buildSettlementProps,
  getEffectiveWorkDeadline,
} from '../../lib/dealSettlement';
import {
  amountToNano,
  buildVaultDirectTransactionMessage,
  deadlineUnix,
  resolveOnChainDealId,
  resolveEscrowVaultAddress,
  vaultCancelRemainderRequestPayloadBase64,
  vaultExtendDeadlinePayloadBase64,
  vaultPayPartialPayloadBase64,
  vaultReleasePayloadBase64,
  vaultRequestRemainderPayloadBase64,
} from '../../lib/escrowMessages';
import { buildSendTransactionRequest, isWalletOnExpectedNetwork, walletNetworkMismatchMessage } from '../../lib/tonConnectConfig';
import { normalizeWalletAddress } from '../../lib/walletAddress';

const POLL_ATTEMPTS = 20;
const POLL_INTERVAL_MS = 3_000;
const TON_MIN_PARTIAL_NANO = 10_000_000n;
const JETTON_MIN_PARTIAL_UNITS = 10_000n;

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function retryApiConfirmation(fn: () => Promise<unknown>) {
  for (let i = 0; i < POLL_ATTEMPTS; i += 1) {
    try {
      await fn();
      return;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 408) {
        throw e;
      }
      await sleep(POLL_INTERVAL_MS);
    }
  }
  throw new Error('Vault confirmation is still pending. Refresh the deal in a moment.');
}

function confirmVaultAction(params: { title: string; message: string }): Promise<boolean> {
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

function CustomerAcceptanceActions({
  deal,
  token,
  dealId,
  actionLoading,
  partialAmount,
  setPartialAmount,
  deadlineExtension,
  setDeadlineExtension,
  setActionStatus,
  runAction,
  refetchDeal,
  navigate,
}: {
  deal: DealDto;
  token: string;
  dealId: string;
  actionLoading: boolean;
  partialAmount: string;
  setPartialAmount: (v: string) => void;
  deadlineExtension: string;
  setDeadlineExtension: (v: string) => void;
  setActionStatus: (v: string | null) => void;
  runAction: (fn: () => Promise<void>) => Promise<void>;
  refetchDeal: () => Promise<DealDto | null>;
  navigate: (path: string) => void;
}) {
  const health = useHealth();
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const resolvedWalletAddress = useResolvedWalletAddress();
  const walletConnected = useWalletConnected();
  const tonConnect = requiresTonConnect(health);

  const waitForDealState = async (predicate: (fresh: DealDto) => boolean) => {
    for (let i = 0; i < POLL_ATTEMPTS; i += 1) {
      const fresh = await refetchDeal();
      if (fresh && predicate(fresh)) return;
      await sleep(POLL_INTERVAL_MS);
    }
    throw new Error('Vault confirmation is still pending. Refresh the deal in a moment.');
  };

  const validateCustomerWallet = () => {
    const expected = normalizeWalletAddress(deal.customer?.walletAddress ?? null);
    const connected = normalizeWalletAddress(resolvedWalletAddress);
    if (expected && connected && expected !== connected) {
      throw new Error('Connected wallet does not match the customer wallet for this deal.');
    }
  };

  const validatePartialAmount = (): bigint => {
    const amount = amountToNano(partialAmount, deal.currency);
    const balance = atomicToBigInt(deal.vaultBalanceNano);
    const escrowAmount = amountToNano(deal.amount, deal.currency);
    const dust = deal.currency === Currency.USDT ? JETTON_MIN_PARTIAL_UNITS : TON_MIN_PARTIAL_NANO;
    const onePercent = escrowAmount / 100n;
    const minChunk = onePercent > dust ? onePercent : dust;

    if (amount <= 0n) {
      throw new Error('Partial payment must be greater than zero.');
    }
    if (balance !== null && amount > balance) {
      throw new Error('Partial payment cannot exceed the remaining Vault balance.');
    }
    if (balance !== null && amount < minChunk && amount !== balance) {
      throw new Error(`Partial payment must be at least ${minChunk.toString()} chain units unless it clears the balance.`);
    }
    return amount;
  };

  const sendVaultAction = async (params: { title: string; message: string; payload: string }): Promise<boolean> => {
    if (!tonConnect) {
      throw new Error('Wallet action requires on-chain mode');
    }
    if (!walletConnected) {
      throw new Error('Connect wallet to continue');
    }
    validateCustomerWallet();
    if (wallet?.account.chain && !isWalletOnExpectedNetwork(wallet.account.chain)) {
      throw new Error(walletNetworkMismatchMessage());
    }
    if (health && !health.escrowVaultConfigured && !deal.escrowContractAddress) {
      throw new Error('EscrowVault is not configured by the API yet.');
    }
    const vaultAddress = resolveEscrowVaultAddress(deal);
    if (!vaultAddress) {
      throw new Error('ESCROW_VAULT_ADDRESS is not configured for the Mini App');
    }
    const confirmed = await confirmVaultAction(params);
    if (!confirmed) {
      return false;
    }
    await tonConnectUI.sendTransaction(
      buildSendTransactionRequest([
        buildVaultDirectTransactionMessage({
          vaultAddress,
          currency: deal.currency,
          payload: params.payload,
        }),
      ]),
    );
    setActionStatus('Transaction sent. Waiting for the Vault confirmation...');
    return true;
  };

  const fullPayment = async () => {
    if (tonConnect) {
      const onChainDealId = await resolveOnChainDealId(deal);
      const sent = await sendVaultAction({
        title: 'Pay full?',
        message: 'Vault Release will send the full remaining escrow balance to the executor and close the on-chain deal.',
        payload: vaultReleasePayloadBase64(onChainDealId),
      });
      if (!sent) return;
      await retryApiConfirmation(() => api.acceptance(token, dealId, { type: 'full' }));
      return;
    }
    await api.acceptance(token, dealId, { type: 'full' });
  };

  const payPartial = async () => {
    if (tonConnect) {
      const onChainDealId = await resolveOnChainDealId(deal);
      const amount = validatePartialAmount();
      const sent = await sendVaultAction({
        title: 'Pay partial?',
        message: `Vault PayPartial will send ${partialAmount} ${deal.currency} to the executor and keep the remaining balance in escrow.`,
        payload: vaultPayPartialPayloadBase64(onChainDealId, amount),
      });
      if (!sent) return;
      await retryApiConfirmation(() =>
        api.acceptance(token, dealId, {
          type: 'partial',
          amount: partialAmount,
        }),
      );
      return;
    }
    await api.acceptance(token, dealId, {
      type: 'partial',
      amount: partialAmount,
    });
  };

  const toggleRemainderRequest = async () => {
    const expected = !deal.remainderRequested;
    const onChainDealId = await resolveOnChainDealId(deal);
    const sent = await sendVaultAction({
      title: deal.remainderRequested ? 'Cancel request?' : 'Request remainder?',
      message: deal.remainderRequested
        ? 'CancelRemainderRequest removes your hold. After the settlement deadline, the executor can Claim payment if no dispute is open.'
        : 'RequestRemainder blocks executor ClaimRemaining until you cancel it, pay, or open a dispute.',
      payload: deal.remainderRequested
        ? vaultCancelRemainderRequestPayloadBase64(onChainDealId)
        : vaultRequestRemainderPayloadBase64(onChainDealId),
    });
    if (!sent) return;
    await waitForDealState((fresh) => Boolean(fresh.remainderRequested) === expected);
  };

  const extendDeadline = async () => {
    if (!deadlineExtension) {
      throw new Error('Choose a new deadline first');
    }
    const nextDeadlineUnix = deadlineUnix(deadlineExtension);
    const effectiveDeadline = getEffectiveWorkDeadline(deal.deadline, deal.onChainDeadline);
    if (effectiveDeadline && new Date(deadlineExtension).getTime() <= effectiveDeadline.getTime()) {
      throw new Error('New deadline must be later than the current effective work deadline.');
    }
    const onChainDealId = await resolveOnChainDealId(deal);
    const sent = await sendVaultAction({
      title: 'Extend deadline?',
      message: 'ExtendDeadline updates the on-chain work deadline. The settlement timer moves after chain confirmation.',
      payload: vaultExtendDeadlinePayloadBase64(onChainDealId, nextDeadlineUnix),
    });
    if (!sent) return;
    await waitForDealState((fresh) => {
      const onChainDeadline = fresh.onChainDeadline ? new Date(fresh.onChainDeadline).getTime() : 0;
      return onChainDeadline >= nextDeadlineUnix * 1000;
    });
  };

  return (
    <Section header="Customer acceptance">
      <div className="section-body">
        <Button stretched loading={actionLoading} onClick={() => void runAction(fullPayment)}>
          Pay full
        </Button>
        <Input
          header="Partial payment amount"
          type="number"
          value={partialAmount}
          onChange={(e) => setPartialAmount(e.target.value)}
        />
        <Button
          stretched
          mode="bezeled"
          loading={actionLoading}
          onClick={() => void runAction(payPartial)}
        >
          Pay partial
        </Button>
        <Button
          stretched
          mode="bezeled"
          loading={actionLoading}
          disabled={!deal.resultNote}
          onClick={() => void runAction(toggleRemainderRequest)}
        >
          {deal.remainderRequested ? 'Cancel remainder request' : 'Request remainder'}
        </Button>
        <Input
          header="Extend work deadline"
          type="datetime-local"
          value={deadlineExtension}
          onChange={(e) => setDeadlineExtension(e.target.value)}
        />
        <Button
          stretched
          mode="bezeled"
          loading={actionLoading}
          onClick={() => void runAction(extendDeadline)}
        >
          Extend deadline
        </Button>
        {deal.status !== DealStatus.DISPUTED && (
          <Button
            stretched
            mode="gray"
            loading={actionLoading}
            onClick={() =>
              void runAction(async () => {
                await api.openDispute(token, dealId, {
                  sliderPercent: 50,
                  reason: 'Quality rejection',
                });
                navigate(`/deals/${dealId}/dispute`);
              })
            }
          >
            Reject quality → dispute
          </Button>
        )}
      </div>
    </Section>
  );
}

export function DealAcceptancePage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const { deal, loading, error, refetch } = useDeal(id);
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);

  const [partialAmount, setPartialAmount] = useState('');
  const [deadlineExtension, setDeadlineExtension] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);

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

  if (!canAccessAcceptance(deal, user?.id)) {
    return <Navigate to={hubPath} replace />;
  }

  const customer = isCustomer(deal, user?.id);
  const executor = isExecutor(deal, user?.id);
  const settlementRole = customer ? 'customer' : executor ? 'executor' : null;
  const settlementProps = settlementRole ? buildSettlementProps(deal, settlementRole) : null;

  const runAction = async (fn: () => Promise<void>) => {
    setActionLoading(true);
    setActionError(null);
    setActionStatus(null);
    try {
      await fn();
      await refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setActionLoading(false);
    }
  };

  const showCustomerAcceptance =
    customer &&
    (deal.status === DealStatus.AWAITING_ACCEPTANCE ||
      deal.status === DealStatus.GRACE_PERIOD ||
      deal.status === DealStatus.DISPUTED);

  return (
    <div className="app-shell">
      <h1 className="page-title">Acceptance</h1>
      <WalletBar />
      <DealSummary deal={deal} />
      {settlementProps && settlementRole && (
        <>
          <DealSettlementTimers {...settlementProps} />
          <Section header="If you do nothing">
            <div className="section-body">
              <DealConsequenceBanner {...settlementProps} />
            </div>
          </Section>
          {!showCustomerAcceptance && (
            <DealSettlementActions
              deal={deal}
              role={settlementRole}
              loading={actionLoading}
              showPaymentActions={false}
              onChainActionComplete={refetch}
              onOpenDispute={
                token && id
                  ? () =>
                      void runAction(async () => {
                        await api.openDispute(token, id, {
                          sliderPercent: customer ? 40 : 80,
                          reason: 'Opened from acceptance',
                        });
                        navigate(`/deals/${id}/dispute`);
                      })
                  : undefined
              }
            />
          )}
        </>
      )}

      {(error || actionError) && <p className="error-text">{error ?? actionError}</p>}
      {actionStatus && <p className="hint-text">{actionStatus}</p>}

      {showCustomerAcceptance && token && id && (
        <CustomerAcceptanceActions
          deal={deal}
          token={token}
          dealId={id}
          actionLoading={actionLoading}
          partialAmount={partialAmount}
          setPartialAmount={setPartialAmount}
          deadlineExtension={deadlineExtension}
          setDeadlineExtension={setDeadlineExtension}
          setActionStatus={setActionStatus}
          runAction={runAction}
          refetchDeal={refetch}
          navigate={navigate}
        />
      )}

      {deal.status === DealStatus.RENEGOTIATION && customer && (
        <Section header="Customer acceptance">
          <div className="section-body">
            <p className="deal-warning-banner deal-warning-banner--info">
              Proposal sent: {deal.agreedAmount} {deal.currency}. Waiting for executor response.
            </p>
          </div>
        </Section>
      )}

      {deal.status === DealStatus.RENEGOTIATION && executor && (
        <DealRenegotiationPanel
          deal={deal}
          role="executor"
          loading={actionLoading}
          onAgree={() =>
            void runAction(async () => {
              if (!token || !id) return;
              await api.agreeRenegotiation(token, id);
            })
          }
          onDispute={() =>
            void runAction(async () => {
              if (!token || !id) return;
              await api.openDispute(token, id, {
                sliderPercent: 75,
                reason: 'Disagree with lowered amount',
              });
              navigate(`/deals/${id}/dispute`);
            })
          }
        />
      )}
      <LoadingOverlay visible={actionLoading} />
    </div>
  );
}
