import { beginCell, Address } from '@ton/core';
import { Currency, amountToChainUnits, chainUnitsToAmount, depositPercentUnits } from '@dontrust/shared';
import { tonApiBaseUrl, tonApiHeaders, usdtJettonMaster } from './tonConfig';

const OPCODE_CUSTOMER_DEPOSIT = 2098527473;
const OPCODE_EXECUTOR_DEPOSIT = 3094651835;
const OPCODE_RELEASE_FULL = 2687342751;
const JETTON_TRANSFER_OPCODE = 0xf8a7ea5;
export const TON_ACTION_BUFFER_NANO = 10_000_000n;

export function customerDepositPayloadBase64(): string {
  return beginCell().storeUint(OPCODE_CUSTOMER_DEPOSIT, 32).endCell().toBoc().toString('base64');
}

export function executorDepositPayloadBase64(): string {
  return beginCell().storeUint(OPCODE_EXECUTOR_DEPOSIT, 32).endCell().toBoc().toString('base64');
}

export function releaseFullPayloadBase64(): string {
  return beginCell().storeUint(OPCODE_RELEASE_FULL, 32).endCell().toBoc().toString('base64');
}

export function amountToNano(amount: string, currency: Currency = Currency.TON): bigint {
  return amountToChainUnits(amount, currency);
}

/** TonConnect `amount` must be nanocoins as a decimal integer string (e.g. "250000000"). */
export function nanoToTonString(nano: bigint, _currency: Currency = Currency.TON): string {
  return nano.toString();
}

export function formatChainAmount(units: bigint, currency: Currency = Currency.TON): string {
  return chainUnitsToAmount(units, currency);
}

export function depositPercentAmount(
  amount: string,
  depositPercent: number,
  currency: Currency = Currency.TON,
): bigint {
  return depositPercentUnits(amount, depositPercent, currency);
}

export function isOnChainEscrowAddress(address: string | null | undefined): boolean {
  return Boolean(address && !address.startsWith('mock:'));
}

export function tonConnectValidUntil(): number {
  return Math.floor(Date.now() / 1000) + 600;
}

interface JettonWalletResponse {
  wallet_address?: {
    address?: string;
  };
}

function encodeAddress(address: string): string {
  return encodeURIComponent(address);
}

export async function fetchJettonWalletAddress(ownerAddress: string): Promise<string> {
  const res = await fetch(
    `${tonApiBaseUrl}/v2/accounts/${encodeAddress(ownerAddress)}/jettons/${encodeAddress(usdtJettonMaster)}`,
    { headers: tonApiHeaders() },
  );

  if (res.status === 404) {
    throw new Error('USDT jetton wallet not found — receive testnet USDT first');
  }

  if (!res.ok) {
    throw new Error(`Failed to resolve jetton wallet (${res.status})`);
  }

  const data = (await res.json()) as JettonWalletResponse;
  const walletAddress = data.wallet_address?.address;
  if (!walletAddress) {
    throw new Error('USDT jetton wallet address missing in TonAPI response');
  }
  return walletAddress;
}

export function buildJettonTransferPayload(params: {
  amount: bigint;
  destination: string;
  responseDestination: string;
  forwardTonAmount?: bigint;
}): string {
  const forwardTonAmount = params.forwardTonAmount ?? 50_000_000n;
  const body = beginCell()
    .storeUint(JETTON_TRANSFER_OPCODE, 32)
    .storeUint(0, 64)
    .storeCoins(params.amount)
    .storeAddress(Address.parse(params.destination))
    .storeAddress(Address.parse(params.responseDestination))
    .storeBit(false)
    .storeCoins(forwardTonAmount)
    .storeBit(false)
    .endCell();
  return body.toBoc().toString('base64');
}

export async function buildUsdtDepositTransaction(params: {
  ownerAddress: string;
  escrowContractAddress: string;
  amount: bigint;
}): Promise<{ jettonWalletAddress: string; tonAmount: string; payload: string }> {
  const jettonWalletAddress = await fetchJettonWalletAddress(params.ownerAddress);
  const payload = buildJettonTransferPayload({
    amount: params.amount,
    destination: params.escrowContractAddress,
    responseDestination: params.ownerAddress,
  });
  return {
    jettonWalletAddress,
    tonAmount: '100000000',
    payload,
  };
}
