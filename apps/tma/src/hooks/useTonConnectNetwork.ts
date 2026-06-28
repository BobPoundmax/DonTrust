import { useEffect } from 'react';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { isWalletOnExpectedNetwork, tonConnectChain } from '../lib/tonConnectConfig';

/** Lock TonConnect to the dApp network (testnet) before wallet connects. */
export function TonConnectNetworkGuard() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  useEffect(() => {
    tonConnectUI.setConnectionNetwork(tonConnectChain());
  }, [tonConnectUI]);

  useEffect(() => {
    const chain = wallet?.account.chain;
    if (!chain || isWalletOnExpectedNetwork(chain)) return;

    // #region agent log
    fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
      body: JSON.stringify({
        sessionId: 'ab1b0b',
        hypothesisId: 'H',
        location: 'TonConnectNetworkGuard.tsx',
        message: 'wallet network mismatch, disconnecting',
        data: { walletChain: chain, expectedChain: tonConnectChain() },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion

    void tonConnectUI.disconnect();
  }, [tonConnectUI, wallet?.account.chain]);

  return null;
}

export function usePrepareTonConnect(): () => void {
  const [tonConnectUI] = useTonConnectUI();

  return () => {
    tonConnectUI.setConnectionNetwork(tonConnectChain());
  };
}
