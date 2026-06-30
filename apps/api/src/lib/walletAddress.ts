import { Address } from '@ton/core';
import { config } from '../config.js';

export function normalizeTonAddress(address: string | null | undefined): string | null {
  if (!address?.trim()) return null;
  try {
    return Address.parse(address.trim()).toString({
      bounceable: true,
      testOnly: config.tonNetwork === 'testnet',
      urlSafe: true,
    });
  } catch {
    return address.trim();
  }
}

export function tonAddressesEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeTonAddress(a);
  const right = normalizeTonAddress(b);
  if (!left || !right) return false;
  return left === right;
}

export function maskWalletAddress(address: string): string {
  const normalized = normalizeTonAddress(address) ?? address;
  if (normalized.length <= 14) return normalized;
  return `${normalized.slice(0, 8)}…${normalized.slice(-6)}`;
}
