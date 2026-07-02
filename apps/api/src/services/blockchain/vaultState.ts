import { Address } from '@ton/core';
import type { Deal } from '@prisma/client';
import { config } from '../../config.js';
import { dealIdToOnChain } from './vaultMessages.js';
import { createTonClient } from './tonWallet.js';
import { withTonRetry } from './tonRetry.js';

export const VAULT_STATUS_OPEN = 0;
export const VAULT_STATUS_ACTIVE = 1;
export const VAULT_STATUS_COMPLETED = 2;
export const VAULT_STATUS_CANCELLED = 3;

/** Per HTTP confirm request — TMA retries on 408/503. */
export const VAULT_DEPOSIT_CONFIRM_POLL_MS = 12_000;

export interface ParsedVaultDeal {
  customerAddress: string;
  executorAddress: string;
  escrowAmount: bigint;
  balance: bigint;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
  currency: number;
  status: number;
  feePaid: boolean;
  resultDelivered: boolean;
  disputed: boolean;
  remainderRequested: boolean;
}

function formatVaultAddress(address: Address): string {
  return address.toString({
    testOnly: config.tonNetwork === 'testnet',
    bounceable: true,
  });
}

function parseVaultDealTuple(
  tuple: {
    readAddress: () => Address;
    readBigNumber: () => bigint;
    readNumber: () => number;
    readBoolean: () => boolean;
  },
): ParsedVaultDeal {
  const customerAddress = formatVaultAddress(tuple.readAddress());
  const executorAddress = formatVaultAddress(tuple.readAddress());
  const escrowAmount = tuple.readBigNumber();
  const balance = tuple.readBigNumber();
  const depositPercent = tuple.readNumber();
  const deadlineUnix = tuple.readNumber();
  const gracePeriodSeconds = tuple.readNumber();
  const currency = tuple.readNumber();
  const status = tuple.readNumber();
  const feePaid = tuple.readBoolean();
  const resultDelivered = tuple.readBoolean();
  const disputed = tuple.readBoolean();
  const remainderRequested = tuple.readBoolean();

  return {
    customerAddress,
    executorAddress,
    escrowAmount,
    balance,
    depositPercent,
    deadlineUnix,
    gracePeriodSeconds,
    currency,
    status,
    feePaid,
    resultDelivered,
    disputed,
    remainderRequested,
  };
}

export async function fetchVaultDealState(
  vaultAddress: string,
  onChainDealId: bigint,
): Promise<ParsedVaultDeal | null> {
  const client = createTonClient();
  const address = Address.parse(vaultAddress);
  const result = await withTonRetry('vaultGetDeal', () =>
    client.runMethod(address, 'deal', [{ type: 'int', value: onChainDealId }]),
  );
  const tuple = result.stack.readTupleOpt();
  if (!tuple) return null;
  return parseVaultDealTuple(tuple);
}

export async function pollVaultDealState(
  vaultAddress: string,
  onChainDealId: bigint,
  predicate: (state: ParsedVaultDeal) => boolean,
  timeoutMs = 90_000,
  intervalMs = 3_000,
): Promise<ParsedVaultDeal | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await fetchVaultDealState(vaultAddress, onChainDealId);
    if (state && predicate(state)) return state;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return null;
}

export function resolveEscrowVaultAddress(): string | null {
  if (config.escrowVaultAddress) return config.escrowVaultAddress;
  return null;
}

export function canReadVaultOnChain(): boolean {
  return !config.mockBlockchain && Boolean(resolveEscrowVaultAddress());
}

export function resolveOnChainDealId(deal: Pick<Deal, 'id' | 'onChainDealId'>): bigint {
  return deal.onChainDealId ? BigInt(deal.onChainDealId) : dealIdToOnChain(deal.id);
}

export async function fetchVaultDealForDeal(
  deal: Pick<Deal, 'id' | 'onChainDealId' | 'escrowContractAddress'>,
): Promise<ParsedVaultDeal | null> {
  const vaultAddress = deal.escrowContractAddress ?? resolveEscrowVaultAddress();
  if (!vaultAddress || !canReadVaultOnChain()) return null;
  return fetchVaultDealState(vaultAddress, resolveOnChainDealId(deal));
}

export async function isVaultContractActive(vaultAddress?: string | null): Promise<boolean> {
  const address = vaultAddress ?? resolveEscrowVaultAddress();
  if (!address) return false;
  const client = createTonClient();
  const state = await withTonRetry('getVaultState', () =>
    client.getContractState(Address.parse(address)),
  );
  return state.state === 'active' && Boolean(state.data);
}
