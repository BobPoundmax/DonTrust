import { useEffect, useRef, useState } from 'react';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { useAuth } from '../context/AuthContext';
import { normalizeWalletAddress } from '../lib/walletAddress';

/** Sync TonConnect session → API without clearing wallet before connectionRestored. */
export function useWalletSessionSync() {
  const wallet = useTonWallet();
  const [tonConnectUI] = useTonConnectUI();
  const { user, setWalletAddress } = useAuth();
  const userRef = useRef(user);
  const restoreDoneRef = useRef(false);
  const [restoreDone, setRestoreDone] = useState(false);

  userRef.current = user;

  useEffect(() => {
    let disposed = false;

    // #region agent log
    fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
      body: JSON.stringify({
        sessionId: 'ab1b0b',
        runId: 'wallet-connect-modal',
        hypothesisId: 'J',
        location: 'useWalletSessionSync.ts:effect-start',
        message: 'wallet sync effect mounted',
        data: {
          connected: tonConnectUI.connected,
          hasWallet: Boolean(tonConnectUI.wallet),
          storedWalletAddress: userRef.current?.walletAddress ?? null,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion

    void tonConnectUI.getWallets().then((wallets) => {
      if (disposed) return;
      const telegramWallets = wallets.filter((walletInfo) => {
        const candidate = JSON.stringify(walletInfo).toLowerCase();
        return candidate.includes('telegram') || candidate.includes('wallet.tg') || candidate.includes('t.me/wallet');
      });

      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
        body: JSON.stringify({
          sessionId: 'ab1b0b',
          runId: 'wallet-connect-modal',
          hypothesisId: 'N',
          location: 'useWalletSessionSync.ts:getWallets',
          message: 'Telegram wallet entries loaded',
          data: {
            count: telegramWallets.length,
            entries: telegramWallets.map((walletInfo) => ({
              appName: 'appName' in walletInfo ? walletInfo.appName : undefined,
              name: walletInfo.name,
              universalLink: 'universalLink' in walletInfo ? walletInfo.universalLink : undefined,
              bridgeUrl: 'bridgeUrl' in walletInfo ? walletInfo.bridgeUrl : undefined,
              platforms: walletInfo.platforms,
            })),
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
    }).catch((err) => {
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
        body: JSON.stringify({
          sessionId: 'ab1b0b',
          runId: 'wallet-connect-modal',
          hypothesisId: 'N',
          location: 'useWalletSessionSync.ts:getWalletsError',
          message: 'Failed to load TonConnect wallets',
          data: {
            name: err instanceof Error ? err.name : null,
            message: err instanceof Error ? err.message : String(err),
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
    });

    const syncAddress = (next: string | null) => {
      const normalized = normalizeWalletAddress(next);
      const stored = normalizeWalletAddress(userRef.current?.walletAddress ?? null);
      if (normalized === stored) return;

      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
        body: JSON.stringify({
          sessionId: 'ab1b0b',
          hypothesisId: 'I',
          location: 'useWalletSessionSync.ts',
          message: 'sync wallet address',
          data: { normalized, stored, restoreDone: restoreDoneRef.current },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion

      void setWalletAddress(normalized).catch(console.error);
    };

    void tonConnectUI.connectionRestored.then((restored) => {
      if (disposed) return;
      restoreDoneRef.current = true;
      setRestoreDone(true);

      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
        body: JSON.stringify({
          sessionId: 'ab1b0b',
          runId: 'wallet-connect-modal',
          hypothesisId: 'J',
          location: 'useWalletSessionSync.ts:connectionRestored',
          message: 'connectionRestored resolved',
          data: {
            restored,
            connected: tonConnectUI.connected,
            hasWallet: Boolean(tonConnectUI.wallet),
            walletAddress: tonConnectUI.wallet?.account.address ?? null,
            storedWalletAddress: userRef.current?.walletAddress ?? null,
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion

      if (restored && tonConnectUI.wallet) {
        syncAddress(tonConnectUI.wallet.account.address);
        return;
      }
      if (!restored && !tonConnectUI.connected) {
        syncAddress(null);
      }
    });

    const unsub = tonConnectUI.onStatusChange((connectedWallet) => {
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
        body: JSON.stringify({
          sessionId: 'ab1b0b',
          runId: 'wallet-connect-modal',
          hypothesisId: 'K',
          location: 'useWalletSessionSync.ts:onStatusChange',
          message: 'TonConnect status changed',
          data: {
            disposed,
            restoreDone: restoreDoneRef.current,
            hasConnectedWallet: Boolean(connectedWallet),
            connectedWalletAddress: connectedWallet?.account.address ?? null,
            connectedWalletChain: connectedWallet?.account.chain ?? null,
            connected: tonConnectUI.connected,
            hasWallet: Boolean(tonConnectUI.wallet),
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion

      if (disposed || !restoreDoneRef.current) return;
      syncAddress(connectedWallet?.account.address ?? null);
    }, (err) => {
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
        body: JSON.stringify({
          sessionId: 'ab1b0b',
          runId: 'wallet-connect-modal',
          hypothesisId: 'L',
          location: 'useWalletSessionSync.ts:onStatusChangeError',
          message: 'TonConnect status error',
          data: {
            name: err.name,
            message: err.message,
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
    });

    const unsubModal = tonConnectUI.onModalStateChange((state) => {
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
        body: JSON.stringify({
          sessionId: 'ab1b0b',
          runId: 'wallet-connect-modal',
          hypothesisId: 'M',
          location: 'useWalletSessionSync.ts:onModalStateChange',
          message: 'TonConnect modal state changed',
          data: state,
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
    });

    return () => {
      disposed = true;
      unsub();
      unsubModal();
    };
  }, [setWalletAddress, tonConnectUI]);

  return { wallet, restoreDone, tonConnectUI };
}

export function useResolvedWalletAddress(): string | null {
  const wallet = useTonWallet();
  const { user } = useAuth();
  return normalizeWalletAddress(wallet?.account.address ?? user?.walletAddress ?? null);
}
