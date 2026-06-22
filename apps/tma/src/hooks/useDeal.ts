import type { DealDto } from '@dontrust/shared';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function useDeal(dealId: string | undefined) {
  const { token } = useAuth();
  const [deal, setDeal] = useState<DealDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDeal = useCallback(async () => {
    if (!token || !dealId) return null;
    const d = await api.getDeal(token, dealId);
    setDeal(d);
    return d;
  }, [token, dealId]);

  useEffect(() => {
    if (!token || !dealId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void loadDeal()
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load deal'))
      .finally(() => setLoading(false));
  }, [token, dealId, loadDeal]);

  const refetch = useCallback(async () => {
    if (!token || !dealId) return null;
    setError(null);
    try {
      return await loadDeal();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load deal');
      return null;
    }
  }, [token, dealId, loadDeal]);

  return { deal, setDeal, loading, error, refetch };
}
