import type { Deal, User } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { Currency, amountToChainUnits } from '@dontrust/shared';
import { config, isBlockchainSigningConfigured } from '../../config.js';
import { prisma } from '../../db.js';
import { isEscrowContractDeployed, pollEscrowContractDeployed } from './contractState.js';
import { dealIdToOnChain } from './dealEscrowInit.js';
import { MockEscrowBackend } from './mock.js';
import { TonEscrowBackend } from './ton.js';
import type { DeployEscrowParams, EscrowBackend } from './types.js';
import { isOnChainEscrowAddress } from './types.js';
import { debugLog, walletHint } from '../../lib/debugLog.js';
import { isTonRateLimitError } from './tonRetry.js';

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
      return result.detail ?? 'Failed to deploy escrow contract. Try again in a moment.';
    default:
      return 'Escrow contract is not deployed yet.';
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
    throw new Error('Customer wallet is required for on-chain escrow deploy');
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

async function resolveExecutorWallet(
  deal: Deal & { executor: User | null },
): Promise<string | null> {
  if (deal.executor?.walletAddress) {
    debugLog(
      'blockchain/index.ts:resolveExecutorWallet',
      'executor wallet from deal.executor relation',
      {
        dealId: deal.id,
        executorId: deal.executorId,
        executorUsername: deal.executorUsername,
        source: 'executor_relation',
        wallet: walletHint(deal.executor.walletAddress),
      },
      'B',
    );
    return deal.executor.walletAddress;
  }
  const user = await prisma.user.findFirst({
    where: { username: { equals: deal.executorUsername, mode: 'insensitive' } },
  });
  debugLog(
    'blockchain/index.ts:resolveExecutorWallet',
    'executor wallet username lookup',
    {
      dealId: deal.id,
      executorId: deal.executorId,
      executorUsername: deal.executorUsername,
      source: 'username_lookup',
      userFound: Boolean(user),
      userId: user?.id ?? null,
      dbUsername: user?.username ?? null,
      wallet: walletHint(user?.walletAddress),
    },
    'B',
  );
  return user?.walletAddress ?? null;
}

export async function tryDeployDealEscrow(
  deal: Deal & { customer: User; executor: User | null },
): Promise<DeployEscrowResult> {
  debugLog(
    'blockchain/index.ts:tryDeployDealEscrow',
    'deploy attempt start',
    {
      dealId: deal.id,
      status: deal.status,
      executorUsername: deal.executorUsername,
      hasEscrowAddress: Boolean(deal.escrowContractAddress),
      customerWallet: walletHint(deal.customer.walletAddress),
      mockBlockchain: config.mockBlockchain,
      signingConfigured: isBlockchainSigningConfigured(),
    },
    'C',
  );

  if (config.mockBlockchain) {
    return { ok: false, error: 'mock_mode' };
  }

  if (deal.escrowContractAddress) {
    if (await isEscrowContractDeployed(deal.escrowContractAddress)) {
      return { ok: true, address: deal.escrowContractAddress };
    }
    debugLog(
      'blockchain/index.ts:tryDeployDealEscrow',
      'escrow address in DB but contract not active on chain, redeploying',
      { dealId: deal.id, escrowAddress: walletHint(deal.escrowContractAddress) },
      'D',
    );
  }

  if (!isBlockchainSigningConfigured()) {
    debugLog(
      'blockchain/index.ts:tryDeployDealEscrow',
      'deploy blocked: signing not configured',
      { dealId: deal.id },
      'D',
    );
    return { ok: false, error: 'signing_not_configured' };
  }

  if (!deal.customer.walletAddress) {
    debugLog(
      'blockchain/index.ts:tryDeployDealEscrow',
      'deploy blocked: missing customer wallet',
      { dealId: deal.id, customerId: deal.customerId },
      'C',
    );
    return { ok: false, error: 'missing_customer_wallet' };
  }

  const executorAddress = await resolveExecutorWallet(deal);
  if (!executorAddress) {
    debugLog(
      'blockchain/index.ts:tryDeployDealEscrow',
      'deploy blocked: missing executor wallet',
      {
        dealId: deal.id,
        executorUsername: deal.executorUsername,
        executorId: deal.executorId,
      },
      'B',
    );
    return { ok: false, error: 'missing_executor_wallet' };
  }

  try {
    const params = buildDeployParams(deal, executorAddress);
    const { address, txRef } = await getEscrowBackend().deployEscrow(params);
    await prisma.deal.update({
      where: { id: deal.id },
      data: {
        escrowContractAddress: address,
        onChainDealId: params.onChainDealId.toString(),
      },
    });
    console.info('[blockchain] deployed escrow', deal.id, address, txRef.txHash);
    const active = await pollEscrowContractDeployed(address);
    if (!active) {
      debugLog(
        'blockchain/index.ts:tryDeployDealEscrow',
        'factory tx sent but escrow contract still not active',
        { dealId: deal.id, escrowAddress: walletHint(address), txHash: txRef.txHash },
        'D',
      );
      return {
        ok: false,
        error: 'deploy_failed',
        detail: 'Escrow contract is not active on chain yet. Wait a minute, then tap Retry escrow setup.',
      };
    }
    debugLog(
      'blockchain/index.ts:tryDeployDealEscrow',
      'deploy succeeded',
      { dealId: deal.id, escrowAddress: walletHint(address), txHash: txRef.txHash },
      'D',
    );
    return { ok: true, address };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[blockchain] deploy failed', deal.id, err);
    debugLog(
      'blockchain/index.ts:tryDeployDealEscrow',
      'deploy failed',
      { dealId: deal.id, detail, rateLimited: isTonRateLimitError(err instanceof Error ? err : new Error(detail)) },
      'D',
    );
    return { ok: false, error: 'deploy_failed', detail };
  }
}

export function usesOnChainEscrow(deal: { escrowContractAddress: string | null }): boolean {
  return !config.mockBlockchain && isOnChainEscrowAddress(deal.escrowContractAddress);
}

export async function isEscrowOnChainReady(escrowContractAddress: string | null): Promise<boolean> {
  if (!usesOnChainEscrow({ escrowContractAddress })) return true;
  if (!escrowContractAddress) return false;
  return isEscrowContractDeployed(escrowContractAddress);
}

export async function verifyCustomerDepositOnChain(deal: {
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return true;
  return getEscrowBackend().verifyCustomerDeposit(deal);
}

export async function verifyExecutorDepositOnChain(deal: {
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return true;
  return getEscrowBackend().verifyExecutorDeposit(deal);
}

export async function verifyReleaseCompleteOnChain(deal: {
  escrowContractAddress: string | null;
}): Promise<boolean> {
  if (!usesOnChainEscrow(deal)) return true;
  return getEscrowBackend().verifyReleaseComplete(deal);
}

export async function releaseOnChainPartial(
  deal: { id: string; escrowContractAddress: string | null },
  executorAmountNano: bigint,
): Promise<string | null> {
  if (!usesOnChainEscrow(deal)) return null;
  try {
    const txRef = await getEscrowBackend().releasePartial(deal, executorAmountNano);
    return txRef?.txHash ?? null;
  } catch (err) {
    console.error('[blockchain] partial release failed', deal.id, err);
    throw err;
  }
}

export async function triggerOnChainAutoRelease(deal: {
  id: string;
  escrowContractAddress: string | null;
}): Promise<string | null> {
  if (!usesOnChainEscrow(deal)) return null;
  try {
    const txRef = await getEscrowBackend().triggerAutoRelease(deal);
    return txRef?.txHash ?? null;
  } catch (err) {
    console.error('[blockchain] auto-release failed', deal.id, err);
    throw err;
  }
}

export async function resolveOnChainDispute(
  deal: { id: string; escrowContractAddress: string | null },
  refundPercent: number,
): Promise<string | null> {
  if (!usesOnChainEscrow(deal)) return null;
  try {
    const txRef = await getEscrowBackend().resolveDispute(deal, refundPercent);
    return txRef?.txHash ?? null;
  } catch (err) {
    console.error('[blockchain] oracle resolve failed', deal.id, err);
    throw err;
  }
}

export async function cancelOnChainDeal(deal: {
  id: string;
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
