import { HTTPException } from 'hono/http-exception';
import { isTonRateLimitError } from '../services/blockchain/tonRetry.js';

export function blockchainReadFailureMessage(err: unknown): string {
  if (isTonRateLimitError(err)) {
    return 'TON API rate limit reached. Wait about a minute, then refresh the deal.';
  }

  const message = err instanceof Error ? err.message : String(err);
  if (/fetch failed|ECONNRESET|ECONNREFUSED|ENOTFOUND|network|socket/i.test(message)) {
    return 'Could not reach the TON network. Try again in a moment.';
  }
  if (/timeout|timed out/i.test(message)) {
    return 'TON network request timed out. If your wallet transaction succeeded, refresh the deal in a minute.';
  }

  return 'Could not read the Vault on chain. Refresh the deal; if funds left your wallet, escrow may already be locked.';
}

export function throwBlockchainReadHttpException(err: unknown): never {
  throw new HTTPException(503, { message: blockchainReadFailureMessage(err) });
}

export async function runBlockchainRead<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HTTPException) throw err;
    throwBlockchainReadHttpException(err);
  }
}
