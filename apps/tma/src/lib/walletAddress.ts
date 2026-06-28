import { Address } from '@ton/core';
import { tonNetwork } from './tonConfig';

export function normalizeWalletAddress(address: string | null | undefined): string | null {
  if (!address?.trim()) return null;
  try {
    return Address.parse(address.trim()).toString({
      bounceable: true,
      testOnly: tonNetwork === 'testnet',
      urlSafe: true,
    });
  } catch {
    return address.trim();
  }
}

export function formatWalletAddressShort(address: string): string {
  const normalized = normalizeWalletAddress(address) ?? address;
  if (normalized.length <= 14) return normalized;
  return `${normalized.slice(0, 8)}…${normalized.slice(-6)}`;
}
