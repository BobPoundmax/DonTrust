import { Decimal } from '@prisma/client/runtime/library';
import { Currency, amountToChainUnits } from '@dontrust/shared';
import type { Deal, User } from '@prisma/client';
import { config, isBlockchainSigningConfigured } from '../../config.js';
import { prisma } from '../../db.js';
import { dealIdToOnChain } from './dealEscrowInit.js';
import { MockEscrowBackend } from './mock.js';
import { TonEscrowBackend } from './ton.js';
import type { DeployEscrowParams, EscrowBackend } from './types.js';
import { isOnChainEscrowAddress } from './types.js';

let backend: EscrowBackend | null = null;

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
  if (deal.executor?.walletAddress) return deal.executor.walletAddress;
  const user = await prisma.user.findFirst({
    where: { username: { equals: deal.executorUsername, mode: 'insensitive' } },
  });
  return user?.walletAddress ?? null;
}

export async function tryDeployDealEscrow(
  deal: Deal & { customer: User; executor: User | null },
): Promise<string | null> {
  if (config.mockBlockchain || deal.escrowContractAddress) return deal.escrowContractAddress;
  if (!isBlockchainSigningConfigured()) return null;

  const executorAddress = await resolveExecutorWallet(deal);
  if (!executorAddress) return null;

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
    return address;
  } catch (err) {
    console.error('[blockchain] deploy failed', deal.id, err);
    return null;
  }
}

export function usesOnChainEscrow(deal: { escrowContractAddress: string | null }): boolean {
  return !config.mockBlockchain && isOnChainEscrowAddress(deal.escrowContractAddress);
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

export type { EscrowBackend, EscrowTxRef } from './types.js';
