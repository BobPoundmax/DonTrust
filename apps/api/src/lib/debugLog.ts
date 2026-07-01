export function debugLog(
  location: string,
  message: string,
  data: Record<string, unknown>,
  hypothesisId: string,
): void {
  if (process.env.DONTRUST_DEBUG !== 'true') return;
  const payload = {
    location,
    message,
    data,
    hypothesisId,
    timestamp: Date.now(),
  };
  console.info('[dontrust-debug]', JSON.stringify(payload));
}

export function walletHint(address: string | null | undefined): string | null {
  if (!address) return null;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
