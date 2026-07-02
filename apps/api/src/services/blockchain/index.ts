import type { Deal, User } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { Currency, amountToChainUnits } from '@dontrust/shared';
import { config, isBlockchainSigningConfigured, isEscrowVaultConfigured } from '../../config.js';
import { prisma } from '../../db.js';
import { dealIdToOnChain } from './vaultMessages.js';
import { MockEscrowBackend } from './mock.js';
import { TonEscrowBackend } from './ton.js';
import type { DeployEscrowParams, EscrowBackend } from './types.js';
import { isOnChainEscrowAddress } from './types.js';
import { debugLog, walletHint } from '../../lib/debugLog.js';
import { isTonRateLimitError } from './tonRetry.js';
import { isVaultContractActive, resolveEscrowVaultAddress } from './vaultState.js';

let backend: EscrowBackend | null = null;

export type DeployEscrowError =
  | 'mock_mode'
  | 'already_deployed'
  | 'signing_not_configured'
  | 'missing_customer_wallet'
  | 'missing_executor_wallet'
  | 'deploy_failed';

export type DeployEscrowResult =
  | { ok: true; address: string }
  | { ok: false; error: DeployEscrowError; detail?: string };

export function deployEscrowFailureMessage(
  result: Extract<DeployEscrowResult, { ok: false }>,
  executorUsername: string,
): string {
  switch (result.error) {
    case 'missing_customer_wallet':
      return 'Connect your wallet in Don Trust before locking escrow.';
    case 'missing_executor_wallet':
      return `Executor @${executorUsername} must open Don Trust and connect a wallet.`;
    case 'signing_not_configured':
      return 'On-chain escrow is not configured on the server.';
    case 'deploy_failed':
      if (result.detail && isTonRateLimitError(new Error(result.detail))) {
        return 'TON API rate limit reached. Wait about a minute, then tap Retry escrow setup once.';
      }
      return result.detail ?? 'Failed to prepare escrow metadata. Try again in a moment.';
    default:
      return 'EscrowVault is not configured yet.';
  }
}

export function getEscrowBackend(): EscrowBackend {
  if (!backend) {
    backend = isBlockchainSigningConfigured() ? new TonEscrowBackend() : new MockEscrowBackend();
  }
  return backend;
}

/** @deprecated Use amountToChainUnits(amount, currency) */
export function amountToNano(amount: Decimal, currency: Currency = Currency.TON): bigint {
  return amountToChainUnits(amount.toString(), currency);
}

function buildDeployParams(
  deal: Deal & { customer: User; executor: User | null },
  executorAddress: string,
): DeployEscrowParams {
  const customerAddress = deal.customer.walletAddress;
  if (!customerAddress) {
    throw new Error('Customer wallet is required for on-chain escrow');
  }

  return {
    dealId: deal.id,
    onChainDealId: deal.onChainDealId ? BigInt(deal.onChainDealId) : dealIdToOnChain(deal.id),
    customerAddress,
    executorAddress,
    escrowAmountNano: amountToChainUnits(deal.amount.toString(), deal.currency as Currency),
    depositPercent: deal.depositPercent,
    deadlineUnix: Math.floor(deal.deadline.getTime() / 1000),
    gracePeriodSeconds: deal.gracePeriodDays * 86400,
    currency: deal.currency as Currency,
  };
}

export async function resolveExecutorWallet(
  deal: Deal & { executor: User | null },
): Promise<string | null> {
  if (deal.executor?.walletAddress) {
    return deal.executor.walletAddress;
  }
  const user = await prisma.user.findFirst({
    where: { username: { equals: deal.executorUsername, mode: 'insensitive' } },
  });
  return user?.walletAddress ?? null;
}

/** Persists singleton EscrowVault address + onChainDealId in DB. No on-chain tx. */
export async function tryDeployDealEscrow(
  deal: Deal & { customer: User; executor: User | null },
): Promise<DeployEscrowResult> {
  debugLog(
    'blockchain/index.ts:tryDeployDealEscrow',
    'escrow metadata link attempt',
    {
      dealId: deal.id,
      status: deal.status,
      executorUsername: deal.executorUsername,
      hasEscrowAddress: Boolean(deal.escrowContractAddress),
      mockBlockchain: config.mockBlockchain,
      signingConfigured: isBlockchainSigningConfigured(),
    },
    'C',
  );

  if (config.mockBlockchain) {
    return { ok: false, error: 'mock_mode' };
  }

  const vaultAddress = resolveEscrowVaultAddress();
  if (!vaultAddress || !isEscrowVaultConfigured()) {
    return { ok: false, error: 'signing_not_configured' };
  }

  if (!isBlockchainSigningConfigured()) {
    return { ok: false, error: 'signing_not_configured' };
  }

  if (!deal.customer.walletAddress) {
    return { ok: false, error: 'missing_customer_wallet' };
  }

  const executorAddress = await resolveExecutorWallet(deal);
  if (!executorAddress) {
    return { ok: false, error: 'missing_executor_wallet' };
  }

  try {
    const vaultActive = await isVaultContractActive(vaultAddress);
    if (!vaultActive) {
      return {
        ok: false,
        error: 'deploy_failed',
        detail: 'EscrowVault is not active on chain yet. Wait a minute, then tap Retry escrow setup.',
      };
    }

    const params = buildDeployParams(deal, executorAddress);
    const { address } = await getEscrowBackend().deployEscrow(params);
    await prisma.deal.update({
      where: { id: deal.id },
      data: {
        escrowContractAddress: address,
        onChainDealId: params.onChainDealId.toString(),
      },
    });
    console.info('[blockchain] linked escrow metadata', deal.id, address, params.onChainDealId.toString());
    return { ok: true, address };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[blockchain] escrow metadata link failed', deal.id, err);
    return { ok: false, error: 'deploy_failed', detail };
  }
}

export function usesOnChainEscrow(deal: { escrowContractAddress: string | null }): boolean {
  return !config.mockBlockchain && isOnChainEscrowAddress(deal.escrowContractAddress);
}

export async function isEscrowOnChainReady(escrowContractAddress: string | null): Promise<boolean> {
  if (!usesOnChainEscrow({ escrowContractAddress })) return true;
  const vaultAddress = escrowContractAddress ?? resolveEscrowVaultAddress();
  if (!vaultAddress) return false;
  return isVaultContractActive(vaultAddress);
}

export async function verifyCustomerDepositOnChain(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return true;
  return getEscrowBackend().verifyCustomerDeposit(deal);
}

export async function verifyExecutorDepositOnChain(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return true;
  return getEscrowBackend().verifyExecutorDeposit(deal);
}

export async function verifyReleaseCompleteOnChain(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return true;
  return getEscrowBackend().verifyReleaseComplete(deal);
}

export async function verifyPartialPaymentOnChain(
  deal: {
    id: string;
    onChainDealId: string | null;
    escrowContractAddress: string | null;
  },
  paidAtLeast: bigint,
): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return true;
  const backend = getEscrowBackend();
  if (!backend.verifyPartialPayment) return false;
  return backend.verifyPartialPayment(deal, paidAtLeast);
}

export async function markDeliveredOnChain(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<string | null> {
  if (!usesOnChainEscrow(deal)) return null;
  const tonBackend = getEscrowBackend();
  if (!('markDelivered' in tonBackend) || typeof tonBackend.markDelivered !== 'function') {
    return null;
  }
  try {
    const txRef = await tonBackend.markDelivered(deal);
    return txRef?.txHash ?? null;
  } catch (err) {
    console.error('[blockchain] markDelivered failed', deal.id, err);
    throw err;
  }
}

export async function setDisputedOnChain(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<string | null> {
  if (!usesOnChainEscrow(deal)) return null;
  const tonBackend = getEscrowBackend();
  if (!('setDisputed' in tonBackend) || typeof tonBackend.setDisputed !== 'function') {
    return null;
  }
  try {
    const txRef = await tonBackend.setDisputed(deal);
    return txRef?.txHash ?? null;
  } catch (err) {
    console.error('[blockchain] setDisputed failed', deal.id, err);
    throw err;
  }
}

export async function resolveOnChainDispute(
  deal: { id: string; onChainDealId: string | null; escrowContractAddress: string | null },
  refundPercent: number,
): Promise<string | null> {
  if (!usesOnChainEscrow(deal)) return null;
  try {
    const txRef = await getEscrowBackend().resolveDispute(deal, refundPercent);
    return txRef?.txHash ?? null;
  } catch (err) {
    console.error('[blockchain] vault resolve failed', deal.id, err);
    throw err;
  }
}

export async function cancelOnChainDeal(deal: {
  id: string;
  onChainDealId: string | null;
  escrowContractAddress: string | null;
}): Promise<string | null> {
  if (!usesOnChainEscrow(deal)) return null;
  try {
    const txRef = await getEscrowBackend().cancelDeal(deal);
    return txRef?.txHash ?? null;
  } catch (err) {
    console.error('[blockchain] cancel failed', deal.id, err);
    throw err;
  }
}

export type { EscrowBackend, EscrowTxRef } from './types.js';
