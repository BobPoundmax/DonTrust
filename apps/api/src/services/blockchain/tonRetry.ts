import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const debugLogPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  '..',
  '..',
  'debug-ab1b0b.log',
);

function agentLog(hypothesisId: string, message: string, data: Record<string, unknown>) {
  // #region agent log
  try {
    appendFileSync(
      debugLogPath,
      `${JSON.stringify({
        sessionId: 'ab1b0b',
        hypothesisId,
        location: 'tonRetry.ts',
        message,
        data,
        timestamp: Date.now(),
      })}\n`,
    );
  } catch {
    /* ignore on Render */
  }
  // #endregion
}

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
      agentLog('F', 'toncenter rate limit, retrying', { label, attempt: i + 1, delayMs });
      console.warn(`[blockchain] ${label}: Toncenter rate limited, retry in ${delayMs}ms…`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}
