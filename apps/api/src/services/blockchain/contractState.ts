import { Address, Cell, Slice } from '@ton/core';
import { config } from '../../config.js';
import { createTonClient } from './tonWallet.js';
import { withTonRetry } from './tonRetry.js';
import { formatOnChainAddress } from './dealEscrowInit.js';

export const STATUS_COMPLETED = 6n;

export interface ParsedDealEscrowState {
  customerDeposited: boolean;
  executorDeposited: boolean;
  status: bigint;
  currency: bigint;
  escrowAmount: bigint;
  depositPercent: bigint;
  customerAddress?: string;
  executorAddress?: string;
}

/** Runtime layout from Tact `loadDealEscrow$Data` (after contract state updates). */
function parseRuntimeStorageLayout(slice: Slice): ParsedDealEscrowState {
  const sc0 = slice;
  sc0.loadUintBig(64);
  const customer = sc0.loadAddress();
  const executor = sc0.loadAddress();
  sc0.loadAddress();
  const sc1 = sc0.loadRef().beginParse();
  sc1.loadAddress();
  sc1.loadAddress();
  const escrowAmount = sc1.loadCoins();
  const depositPercent = sc1.loadUintBig(8);
  sc1.loadUintBig(32);
  sc1.loadUintBig(32);
  const currency = sc1.loadUintBig(8);
  const status = sc1.loadUintBig(8);
  sc1.loadBit();
  sc1.loadBit();
  const customerDeposited = sc1.loadBit();
  const executorDeposited = sc1.loadBit();
  sc1.loadCoins();
  const sc2 = sc1.loadRef().beginParse();
  sc2.loadMaybeAddress();
  const testnet = config.tonNetwork === 'testnet';
  return {
    customerDeposited,
    executorDeposited,
    status,
    currency,
    escrowAmount,
    depositPercent,
    customerAddress: formatOnChainAddress(customer, testnet),
    executorAddress: formatOnChainAddress(executor, testnet),
  };
}

/** Init layout from `initDealEscrow_init_args` (fresh deploy before first state write). */
function parseInitStorageLayout(slice: Slice): ParsedDealEscrowState {
  slice.loadIntBig(257);
  const customer = slice.loadAddress();
  const executor = slice.loadAddress();
  const sc1 = slice.loadRef().beginParse();
  sc1.loadAddress();
  sc1.loadAddress();
  sc1.loadAddress();
  const sc2 = sc1.loadRef().beginParse();
  const escrowAmount = sc2.loadIntBig(257);
  const depositPercent = sc2.loadIntBig(257);
  sc2.loadIntBig(257);
  const sc3 = sc2.loadRef().beginParse();
  sc3.loadIntBig(257);
  const currency = sc3.loadIntBig(257);
  const testnet = config.tonNetwork === 'testnet';
  return {
    customerDeposited: false,
    executorDeposited: false,
    status: 0n,
    currency,
    escrowAmount,
    depositPercent,
    customerAddress: formatOnChainAddress(customer, testnet),
    executorAddress: formatOnChainAddress(executor, testnet),
  };
}

export function parseDealEscrowData(data: Cell): ParsedDealEscrowState | null {
  const slice = data.beginParse();
  if (slice.remainingBits < 1) return null;
  const prefix = slice.preloadUint(1);

  try {
    slice.loadUint(1);
    if (prefix === 1) {
      return parseRuntimeStorageLayout(slice);
    }
    return parseInitStorageLayout(slice);
  } catch {
    return null;
  }
}

export async function isEscrowContractDeployed(escrowContractAddress: string): Promise<boolean> {
  const client = createTonClient();
  const address = Address.parse(escrowContractAddress);
  const state = await withTonRetry('getContractState', () => client.getContractState(address));
  return state.state === 'active' && Boolean(state.data);
}

export async function pollEscrowContractDeployed(
  escrowContractAddress: string,
  timeoutMs = 90_000,
  intervalMs = 3_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isEscrowContractDeployed(escrowContractAddress)) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

export async function fetchDealEscrowExecutorAddress(
  escrowContractAddress: string,
): Promise<string | null> {
  const state = await fetchDealEscrowState(escrowContractAddress);
  return state?.executorAddress ?? null;
}

export async function fetchDealEscrowState(
  escrowContractAddress: string,
): Promise<ParsedDealEscrowState | null> {
  const client = createTonClient();
  const address = Address.parse(escrowContractAddress);
  const state = await withTonRetry('getContractState', () => client.getContractState(address));
  if (state.state !== 'active' || !state.data) return null;
  const dataCell = Cell.fromBoc(Buffer.from(state.data))[0];
  return parseDealEscrowData(dataCell);
}

export async function pollDealEscrowState(
  escrowContractAddress: string,
  predicate: (state: ParsedDealEscrowState) => boolean,
  timeoutMs = 90_000,
  intervalMs = 3_000,
): Promise<ParsedDealEscrowState | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await fetchDealEscrowState(escrowContractAddress);
    if (state && predicate(state)) return state;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return null;
}
