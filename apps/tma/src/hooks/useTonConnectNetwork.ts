import { expectedNetworkLabel } from '../lib/tonConnectConfig';

/** Shown near the connect button — connection must not be blocked by setConnectionNetwork. */
export function walletConnectHint(): string {
  return `Switch @wallet to ${expectedNetworkLabel()} before connecting. Wrong network is blocked only when sending a transaction.`;
}
