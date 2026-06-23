import { tonApiBaseUrl, tonApiHeaders, usdtJettonMaster } from './tonConfig';

export interface WalletBalances {
  ton: string;
  usdt: string;
}

interface TonAccountResponse {
  balance?: number | string;
}

interface JettonBalanceResponse {
  balance?: string;
}

function formatTon(nanotons: bigint): string {
  const whole = nanotons / 1_000_000_000n;
  const fraction = nanotons % 1_000_000_000n;
  if (fraction === 0n) return whole.toString();

  const padded = fraction.toString().padStart(9, '0').replace(/0+$/, '');
  const trimmed = padded.slice(0, 4).replace(/0+$/, '');
  return trimmed ? `${whole}.${trimmed}` : whole.toString();
}

function formatUsdt(amount: bigint): string {
  const whole = amount / 1_000_000n;
  const fraction = amount % 1_000_000n;
  if (fraction === 0n) return `${whole}.00`;

  const cents = (fraction * 100n) / 1_000_000n;
  return `${whole}.${cents.toString().padStart(2, '0')}`;
}

function encodeAddress(address: string): string {
  return encodeURIComponent(address);
}

async function fetchTonBalance(address: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`${tonApiBaseUrl}/v2/accounts/${encodeAddress(address)}`, {
    headers: tonApiHeaders(),
    signal,
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch TON balance (${res.status})`);
  }

  const data = (await res.json()) as TonAccountResponse;
  const nanotons = BigInt(data.balance ?? 0);
  return formatTon(nanotons);
}

async function fetchUsdtBalance(address: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(
    `${tonApiBaseUrl}/v2/accounts/${encodeAddress(address)}/jettons/${encodeAddress(usdtJettonMaster)}`,
    { headers: tonApiHeaders(), signal },
  );

  if (res.status === 404) return '0.00';

  if (!res.ok) {
    throw new Error(`Failed to fetch USDT balance (${res.status})`);
  }

  const data = (await res.json()) as JettonBalanceResponse;
  const amount = BigInt(data.balance ?? 0);
  return formatUsdt(amount);
}

export async function fetchWalletBalances(
  address: string,
  signal?: AbortSignal,
): Promise<WalletBalances> {
  const [ton, usdt] = await Promise.all([
    fetchTonBalance(address, signal),
    fetchUsdtBalance(address, signal),
  ]);
  return { ton, usdt };
}
