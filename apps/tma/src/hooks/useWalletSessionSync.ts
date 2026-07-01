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

    const syncAddress = (next: string | null) => {
      const normalized = normalizeWalletAddress(next);
      const stored = normalizeWalletAddress(userRef.current?.walletAddress ?? null);
      if (normalized === stored) return;

      void setWalletAddress(normalized).catch(console.error);
    };

    void tonConnectUI.connectionRestored.then((restored) => {
      if (disposed) return;
      restoreDoneRef.current = true;
      setRestoreDone(true);

      if (restored && tonConnectUI.wallet) {
        syncAddress(tonConnectUI.wallet.account.address);
        return;
      }
      if (!restored && !tonConnectUI.connected) {
        syncAddress(null);
      }
    });

    const unsub = tonConnectUI.onStatusChange((connectedWallet) => {
      if (disposed || !restoreDoneRef.current) return;
      syncAddress(connectedWallet?.account.address ?? null);
    }, console.error);

    return () => {
      disposed = true;
      unsub();
    };
  }, [setWalletAddress, tonConnectUI]);

  return { wallet, restoreDone, tonConnectUI };
}

export function useResolvedWalletAddress(): string | null {
  const wallet = useTonWallet();
  const { user } = useAuth();
  return normalizeWalletAddress(wallet?.account.address ?? user?.walletAddress ?? null);
}
