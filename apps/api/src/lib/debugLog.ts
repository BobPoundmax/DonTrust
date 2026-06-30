const DEBUG_SESSION = '40b043';
const INGEST =
  'http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed';

export function debugLog(
  location: string,
  message: string,
  data: Record<string, unknown>,
  hypothesisId: string,
): void {
  const payload = {
    sessionId: DEBUG_SESSION,
    location,
    message,
    data,
    hypothesisId,
    timestamp: Date.now(),
  };
  console.info('[debug-40b043]', JSON.stringify(payload));
  // #region agent log
  fetch(INGEST, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Debug-Session-Id': DEBUG_SESSION,
    },
    body: JSON.stringify(payload),
  }).catch(() => {});
  // #endregion
}

export function walletHint(address: string | null | undefined): string | null {
  if (!address) return null;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
