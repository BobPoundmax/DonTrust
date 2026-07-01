export function isTonRateLimitError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('429') || message.includes('Ratelimit')) return true;
  const ax = err as { response?: { status?: number; data?: { code?: number; result?: string } } };
  if (ax.response?.status === 429) return true;
  const code = ax.response?.data?.code;
  const result = ax.response?.data?.result;
  return code === 429 || result === 'Ratelimit exceed';
}

export async function withTonRetry<T>(
  label: string,
  fn: () => Promise<T>,
  attempts = 8,
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTonRateLimitError(err) || i === attempts - 1) break;
      const delayMs = 3000 * (i + 1);
      console.warn(`[blockchain] ${label}: Toncenter rate limited, retry in ${delayMs}ms…`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}
