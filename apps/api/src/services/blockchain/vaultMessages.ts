import { createHash } from 'node:crypto';
import { beginCell, type Cell } from '@ton/core';

export const VAULT_OP_OPEN_DEAL = 1548693309;
export const VAULT_OP_PAY_FEE = 1861055722;
export const VAULT_OP_CANCEL_OPEN_DEAL = 4083639473;
export const VAULT_OP_PAY_PARTIAL = 206264182;
export const VAULT_OP_RELEASE = 1511303390;
export const VAULT_OP_EXTEND_DEADLINE = 832003068;
export const VAULT_OP_REQUEST_REMAINDER = 3339162922;
export const VAULT_OP_CANCEL_REMAINDER_REQUEST = 1550032206;
export const VAULT_OP_CLAIM_REMAINING = 398836313;
export const VAULT_OP_DECLINE_REMAINING = 1474275419;
const VAULT_OP_MARK_DELIVERED = 3680161175;
const VAULT_OP_SET_DISPUTED = 1720096587;
const VAULT_OP_RESOLVE = 11467405;

export function dealIdToOnChain(dealId: string): bigint {
  const hash = createHash('sha256').update(dealId).digest();
  return hash.readBigUInt64BE(0);
}

export function buildCancelOpenDealBody(dealId: bigint): Cell {
  return beginCell().storeUint(VAULT_OP_CANCEL_OPEN_DEAL, 32).storeUint(dealId, 64).endCell();
}

export function buildPayPartialBody(dealId: bigint, amount: bigint): Cell {
  return beginCell()
    .storeUint(VAULT_OP_PAY_PARTIAL, 32)
    .storeUint(dealId, 64)
    .storeCoins(amount)
    .endCell();
}

export function buildReleaseBody(dealId: bigint): Cell {
  return beginCell().storeUint(VAULT_OP_RELEASE, 32).storeUint(dealId, 64).endCell();
}

export function buildRequestRemainderBody(dealId: bigint): Cell {
  return beginCell().storeUint(VAULT_OP_REQUEST_REMAINDER, 32).storeUint(dealId, 64).endCell();
}

export function buildCancelRemainderRequestBody(dealId: bigint): Cell {
  return beginCell()
    .storeUint(VAULT_OP_CANCEL_REMAINDER_REQUEST, 32)
    .storeUint(dealId, 64)
    .endCell();
}

export function buildClaimRemainingBody(dealId: bigint): Cell {
  return beginCell().storeUint(VAULT_OP_CLAIM_REMAINING, 32).storeUint(dealId, 64).endCell();
}

export function buildDeclineRemainingBody(dealId: bigint): Cell {
  return beginCell().storeUint(VAULT_OP_DECLINE_REMAINING, 32).storeUint(dealId, 64).endCell();
}

export function buildMarkDeliveredBody(dealId: bigint): Cell {
  return beginCell().storeUint(VAULT_OP_MARK_DELIVERED, 32).storeUint(dealId, 64).endCell();
}

export function buildSetDisputedBody(dealId: bigint): Cell {
  return beginCell().storeUint(VAULT_OP_SET_DISPUTED, 32).storeUint(dealId, 64).endCell();
}

export function buildResolveBody(dealId: bigint, refundPercent: number): Cell {
  return beginCell()
    .storeUint(VAULT_OP_RESOLVE, 32)
    .storeUint(dealId, 64)
    .storeUint(refundPercent, 8)
    .endCell();
}
