import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWalletBalances, type WalletBalances } from '../lib/walletBalances';

const EMPTY_BALANCES: WalletBalances = { ton: '0', usdt: '0.00' };

export function useWalletBalances(address: string | null) {
  const [balances, setBalances] = useState<WalletBalances>(EMPTY_BALANCES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadBalances = useCallback(async (targetAddress: string, signal?: AbortSignal) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const next = await fetchWalletBalances(targetAddress, signal);
      if (requestId !== requestIdRef.current) return;
      setBalances(next);
    } catch (e) {
      if (signal?.aborted) return;
      if (requestId !== requestIdRef.current) return;
      setError(e instanceof Error ? e.message : 'Failed to load balances');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!address) {
      requestIdRef.current += 1;
      setBalances(EMPTY_BALANCES);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    void loadBalances(address, controller.signal);
    return () => {
      controller.abort();
    };
  }, [address, loadBalances]);

  const refresh = useCallback(async () => {
    if (!address) return;
    await loadBalances(address);
  }, [address, loadBalances]);

  return { ...balances, loading, error, refresh };
}
