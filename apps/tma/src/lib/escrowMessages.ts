import { beginCell } from '@ton/core';

const OPCODE_CUSTOMER_DEPOSIT = 2098527473;
const OPCODE_EXECUTOR_DEPOSIT = 3094651835;
const OPCODE_RELEASE_FULL = 2687342751;

export function customerDepositPayloadBase64(): string {
  return beginCell().storeUint(OPCODE_CUSTOMER_DEPOSIT, 32).endCell().toBoc().toString('base64');
}

export function executorDepositPayloadBase64(): string {
  return beginCell().storeUint(OPCODE_EXECUTOR_DEPOSIT, 32).endCell().toBoc().toString('base64');
}

export function releaseFullPayloadBase64(): string {
  return beginCell().storeUint(OPCODE_RELEASE_FULL, 32).endCell().toBoc().toString('base64');
}

export function amountToNano(amount: string): bigint {
  return BigInt(Math.floor(Number(amount) * 1_000_000_000));
}

export function nanoToTonString(nano: bigint): string {
  return (Number(nano) / 1_000_000_000).toString();
}

export function depositPercentAmount(amount: string, depositPercent: number): bigint {
  return (amountToNano(amount) * BigInt(depositPercent)) / 100n;
}

export function isOnChainEscrowAddress(address: string | null | undefined): boolean {
  return Boolean(address && !address.startsWith('mock:'));
}

export function tonConnectValidUntil(): number {
  return Math.floor(Date.now() / 1000) + 600;
}
