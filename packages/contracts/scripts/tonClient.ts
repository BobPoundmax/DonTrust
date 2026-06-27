import { TonClient } from '@ton/ton';

export function createTonClient(network: 'testnet' | 'mainnet' = 'testnet'): TonClient {
  const toncenterKey = process.env.TONCENTER_API_KEY?.trim();
  return new TonClient({
    endpoint:
      network === 'testnet'
        ? 'https://testnet.toncenter.com/api/v2/jsonRPC'
        : 'https://toncenter.com/api/v2/jsonRPC',
    apiKey: toncenterKey || undefined,
  });
}

export async function withTonRetry<T>(label: string, fn: () => Promise<T>, attempts = 8): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      const rateLimited = message.includes('429') || message.includes('Ratelimit');
      if (!rateLimited || i === attempts - 1) break;
      const delayMs = 3000 * (i + 1);
      console.warn(`${label}: rate limited, retry in ${delayMs}ms…`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

/** TonAPI REST fallback when Toncenter is rate-limited for read-only balance checks. */
export async function fetchTestnetBalanceNano(address: string): Promise<bigint> {
  const res = await fetch(`https://testnet.tonapi.io/v2/accounts/${address}`);
  if (!res.ok) {
    throw new Error(`TonAPI balance ${res.status}`);
  }
  const data = (await res.json()) as { balance?: number };
  return BigInt(data.balance ?? 0);
}
