import { ApiError } from '../api/client';

export const VAULT_CONFIRM_POLL_ATTEMPTS = 20;
export const VAULT_CONFIRM_POLL_INTERVAL_MS = 3_000;

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isRetryableVaultConfirmationError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 408 || error.status === 503);
}

export function formatVaultConfirmationError(
  error: unknown,
  recoveryHint?: string,
): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError && /fetch|network/i.test(error.message)) {
    return 'Could not reach Don Trust servers. Check your connection and try again.';
  }
  const message = error instanceof Error ? error.message : 'Confirmation failed';
  if (recoveryHint && message.toLowerCase().includes('pending')) {
    return `${message} ${recoveryHint}`;
  }
  return message;
}

export async function retryVaultConfirmation<T>(
  fn: () => Promise<T>,
  options?: { recoveryHint?: string },
): Promise<T> {
  const recoveryHint =
    options?.recoveryHint ??
    'Refresh the deal — if your wallet shows the transfer, the Vault may already have it.';

  for (let i = 0; i < VAULT_CONFIRM_POLL_ATTEMPTS; i += 1) {
    try {
      return await fn();
    } catch (error) {
      if (!isRetryableVaultConfirmationError(error)) {
        throw new Error(formatVaultConfirmationError(error, recoveryHint));
      }
      await sleep(VAULT_CONFIRM_POLL_INTERVAL_MS);
    }
  }

  throw new Error(
    formatVaultConfirmationError(
      new Error('Vault confirmation is still pending.'),
      recoveryHint,
    ),
  );
}

export async function pollVaultDealState<T>(
  refetch: () => Promise<T | null>,
  predicate: (value: T) => boolean,
  options?: { recoveryHint?: string },
): Promise<void> {
  const recoveryHint =
    options?.recoveryHint ??
    'Refresh the deal — if your wallet shows the transfer, the Vault may already have it.';

  for (let i = 0; i < VAULT_CONFIRM_POLL_ATTEMPTS; i += 1) {
    const fresh = await refetch();
    if (fresh && predicate(fresh)) return;
    await sleep(VAULT_CONFIRM_POLL_INTERVAL_MS);
  }

  throw new Error(
    formatVaultConfirmationError(
      new Error('Vault confirmation is still pending.'),
      recoveryHint,
    ),
  );
}
