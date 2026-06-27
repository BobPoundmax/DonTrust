import { Currency } from './types.js';

export const CHAIN_DECIMALS: Record<Currency, number> = {
  [Currency.TON]: 9,
  [Currency.USDT]: 6,
};

export function amountToChainUnits(amount: string, currency: Currency): bigint {
  const trimmed = amount.trim();
  if (!trimmed || Number.isNaN(Number(trimmed))) {
    throw new Error('Invalid amount');
  }

  const [wholePart, fractionPart = ''] = trimmed.split('.');
  const decimals = CHAIN_DECIMALS[currency];
  const fraction = fractionPart.padEnd(decimals, '0').slice(0, decimals);
  const combined = `${wholePart}${fraction}`.replace(/^0+(?=\d)/, '') || '0';
  return BigInt(combined);
}

export function chainUnitsToAmount(units: bigint, currency: Currency): string {
  const decimals = CHAIN_DECIMALS[currency];
  const divisor = 10n ** BigInt(decimals);
  const whole = units / divisor;
  const fraction = units % divisor;
  if (fraction === 0n) return whole.toString();

  const fractionStr = fraction.toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${whole}.${fractionStr}`;
}

export function depositPercentUnits(amount: string, depositPercent: number, currency: Currency): bigint {
  return (amountToChainUnits(amount, currency) * BigInt(depositPercent)) / 100n;
}
