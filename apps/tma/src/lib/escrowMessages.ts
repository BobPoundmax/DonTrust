import { beginCell, Address, type Cell } from '@ton/core';
import {
  Currency,
  amountToChainUnits,
  chainUnitsToAmount,
  depositPercentUnits,
  type DealDto,
} from '@dontrust/shared';
import { tonApiBaseUrl, tonApiHeaders, usdtJettonMaster } from './tonConfig';

const JETTON_TRANSFER_OPCODE = 0xf8a7ea5;
const VAULT_OP_OPEN_DEAL = 1548693309;
const VAULT_OP_PAY_FEE = 1861055722;
const VAULT_OP_CANCEL_OPEN_DEAL = 4083639473;
const VAULT_OP_PAY_PARTIAL = 206264182;
const VAULT_OP_RELEASE = 1511303390;
const VAULT_OP_EXTEND_DEADLINE = 832003068;
const VAULT_OP_REQUEST_REMAINDER = 3339162922;
const VAULT_OP_CANCEL_REMAINDER_REQUEST = 1550032206;
const VAULT_OP_CLAIM_REMAINING = 398836313;
const VAULT_OP_DECLINE_REMAINING = 1474275419;
const JETTON_OP_OPEN_DEAL = 0x4f50454e;
const JETTON_OP_PAY_FEE = 0x50464545;
const VAULT_CURRENCY_TON = 0;
const VAULT_CURRENCY_JETTON = 1;
export const TON_ACTION_BUFFER_NANO = 10_000_000n;
export const JETTON_FORWARD_TON_NANO = 50_000_000n;
export const JETTON_SETTLEMENT_GAS_NANO = 60_000_000n;

export async function dealIdToOnChain(dealId: string): Promise<bigint> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dealId));
  const bytes = new Uint8Array(hash);
  let value = 0n;
  for (const byte of bytes.slice(0, 8)) {
    value = (value << 8n) + BigInt(byte);
  }
  return value;
}

export async function resolveOnChainDealId(
  deal: Pick<DealDto, 'id' | 'onChainDealId'>,
): Promise<bigint> {
  return deal.onChainDealId ? BigInt(deal.onChainDealId) : dealIdToOnChain(deal.id);
}

export function resolveEscrowVaultAddress(deal?: Pick<DealDto, 'escrowContractAddress'> | null): string | null {
  const viteAddress = import.meta.env.VITE_ESCROW_VAULT_ADDRESS?.trim();
  return viteAddress || deal?.escrowContractAddress || null;
}

function vaultCurrency(currency: Currency): number {
  return currency === Currency.USDT ? VAULT_CURRENCY_JETTON : VAULT_CURRENCY_TON;
}

export function deadlineUnix(deadline: string): number {
  const ms = new Date(deadline).getTime();
  if (!Number.isFinite(ms)) {
    throw new Error('Deal deadline is not available for the Vault transaction');
  }
  return Math.floor(ms / 1000);
}

export function gracePeriodSeconds(gracePeriodDays: number): number {
  return Math.max(0, Math.floor(gracePeriodDays * 86_400));
}

export function settlementGasForCurrency(currency: Currency): bigint {
  return currency === Currency.USDT ? JETTON_SETTLEMENT_GAS_NANO : TON_ACTION_BUFFER_NANO;
}

export function vaultOpenDealPayloadBase64(params: {
  dealId: bigint;
  executorAddress: string;
  escrowAmount: bigint;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
  currency: Currency;
}): string {
  return beginCell()
    .storeUint(VAULT_OP_OPEN_DEAL, 32)
    .storeUint(params.dealId, 64)
    .storeAddress(Address.parse(params.executorAddress))
    .storeCoins(params.escrowAmount)
    .storeUint(params.depositPercent, 8)
    .storeUint(params.deadlineUnix, 32)
    .storeUint(params.gracePeriodSeconds, 32)
    .storeUint(vaultCurrency(params.currency), 8)
    .endCell()
    .toBoc()
    .toString('base64');
}

export function vaultPayFeePayloadBase64(dealId: bigint): string {
  return beginCell().storeUint(VAULT_OP_PAY_FEE, 32).storeUint(dealId, 64).endCell().toBoc().toString('base64');
}

export function vaultCancelOpenDealPayloadBase64(dealId: bigint): string {
  return beginCell()
    .storeUint(VAULT_OP_CANCEL_OPEN_DEAL, 32)
    .storeUint(dealId, 64)
    .endCell()
    .toBoc()
    .toString('base64');
}

export function vaultPayPartialPayloadBase64(dealId: bigint, amount: bigint): string {
  return beginCell()
    .storeUint(VAULT_OP_PAY_PARTIAL, 32)
    .storeUint(dealId, 64)
    .storeCoins(amount)
    .endCell()
    .toBoc()
    .toString('base64');
}

export function vaultReleasePayloadBase64(dealId: bigint): string {
  return beginCell().storeUint(VAULT_OP_RELEASE, 32).storeUint(dealId, 64).endCell().toBoc().toString('base64');
}

export function vaultExtendDeadlinePayloadBase64(dealId: bigint, newDeadlineUnix: number): string {
  return beginCell()
    .storeUint(VAULT_OP_EXTEND_DEADLINE, 32)
    .storeUint(dealId, 64)
    .storeUint(newDeadlineUnix, 32)
    .endCell()
    .toBoc()
    .toString('base64');
}

export function vaultRequestRemainderPayloadBase64(dealId: bigint): string {
  return beginCell()
    .storeUint(VAULT_OP_REQUEST_REMAINDER, 32)
    .storeUint(dealId, 64)
    .endCell()
    .toBoc()
    .toString('base64');
}

export function vaultCancelRemainderRequestPayloadBase64(dealId: bigint): string {
  return beginCell()
    .storeUint(VAULT_OP_CANCEL_REMAINDER_REQUEST, 32)
    .storeUint(dealId, 64)
    .endCell()
    .toBoc()
    .toString('base64');
}

export function vaultClaimRemainingPayloadBase64(dealId: bigint): string {
  return beginCell()
    .storeUint(VAULT_OP_CLAIM_REMAINING, 32)
    .storeUint(dealId, 64)
    .endCell()
    .toBoc()
    .toString('base64');
}

export function vaultDeclineRemainingPayloadBase64(dealId: bigint): string {
  return beginCell()
    .storeUint(VAULT_OP_DECLINE_REMAINING, 32)
    .storeUint(dealId, 64)
    .endCell()
    .toBoc()
    .toString('base64');
}

function vaultJettonOpenDealForwardPayload(params: {
  dealId: bigint;
  executorAddress: string;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
}): Cell {
  return beginCell()
    .storeUint(JETTON_OP_OPEN_DEAL, 32)
    .storeUint(params.dealId, 64)
    .storeAddress(Address.parse(params.executorAddress))
    .storeUint(params.depositPercent, 8)
    .storeUint(params.deadlineUnix, 32)
    .storeUint(params.gracePeriodSeconds, 32)
    .endCell();
}

function vaultJettonPayFeeForwardPayload(dealId: bigint): Cell {
  return beginCell().storeUint(JETTON_OP_PAY_FEE, 32).storeUint(dealId, 64).endCell();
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
  forwardPayload?: Cell;
}): string {
  const forwardTonAmount = params.forwardTonAmount ?? 50_000_000n;
  const body = beginCell()
    .storeUint(JETTON_TRANSFER_OPCODE, 32)
    .storeUint(0, 64)
    .storeCoins(params.amount)
    .storeAddress(Address.parse(params.destination))
    .storeAddress(Address.parse(params.responseDestination))
    .storeBit(false)
    .storeCoins(forwardTonAmount);

  if (params.forwardPayload) {
    body.storeBit(false).storeSlice(params.forwardPayload.beginParse());
  } else {
    body.storeBit(false);
  }

  return body.endCell().toBoc().toString('base64');
}

export async function buildVaultUsdtOpenDealTransaction(params: {
  ownerAddress: string;
  vaultAddress: string;
  dealId: bigint;
  executorAddress: string;
  amount: bigint;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
}): Promise<{ jettonWalletAddress: string; tonAmount: string; payload: string }> {
  const jettonWalletAddress = await fetchJettonWalletAddress(params.ownerAddress);
  const payload = buildJettonTransferPayload({
    amount: params.amount,
    destination: params.vaultAddress,
    responseDestination: params.ownerAddress,
    forwardTonAmount: JETTON_FORWARD_TON_NANO,
    forwardPayload: vaultJettonOpenDealForwardPayload(params),
  });
  return {
    jettonWalletAddress,
    tonAmount: '100000000',
    payload,
  };
}

export async function buildVaultUsdtPayFeeTransaction(params: {
  ownerAddress: string;
  vaultAddress: string;
  dealId: bigint;
  amount: bigint;
}): Promise<{ jettonWalletAddress: string; tonAmount: string; payload: string }> {
  const jettonWalletAddress = await fetchJettonWalletAddress(params.ownerAddress);
  const payload = buildJettonTransferPayload({
    amount: params.amount,
    destination: params.vaultAddress,
    responseDestination: params.ownerAddress,
    forwardTonAmount: JETTON_FORWARD_TON_NANO,
    forwardPayload: vaultJettonPayFeeForwardPayload(params.dealId),
  });
  return {
    jettonWalletAddress,
    tonAmount: '100000000',
    payload,
  };
}

export function buildVaultDirectTransactionMessage(params: {
  vaultAddress: string;
  currency: Currency;
  payload: string;
}): { address: string; amount: string; payload: string } {
  return {
    address: params.vaultAddress,
    amount: settlementGasForCurrency(params.currency).toString(),
    payload: params.payload,
  };
}

export function buildVaultTonOpenDealMessage(params: {
  vaultAddress: string;
  dealId: bigint;
  executorAddress: string;
  escrowAmount: bigint;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
}): { address: string; amount: string; payload: string } {
  const total = params.escrowAmount + TON_ACTION_BUFFER_NANO;
  return {
    address: params.vaultAddress,
    amount: total.toString(),
    payload: vaultOpenDealPayloadBase64({
      ...params,
      currency: Currency.TON,
    }),
  };
}

export function buildVaultTonPayFeeMessage(params: {
  vaultAddress: string;
  dealId: bigint;
  feeAmount: bigint;
}): { address: string; amount: string; payload: string } {
  const total = params.feeAmount + TON_ACTION_BUFFER_NANO;
  return {
    address: params.vaultAddress,
    amount: total.toString(),
    payload: vaultPayFeePayloadBase64(params.dealId),
  };
}

