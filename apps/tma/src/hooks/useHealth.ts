import { useEffect, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export interface HealthResponse {
  ok: boolean;
  mockBlockchain: boolean;
  blockchainSigningConfigured: boolean;
}

let cachedHealth: HealthResponse | null = null;

export function useHealth(): HealthResponse | null {
  const [health, setHealth] = useState<HealthResponse | null>(cachedHealth);

  useEffect(() => {
    if (cachedHealth) return;
    void fetch(`${API_URL}/health`)
      .then((r) => r.json())
      .then((data: HealthResponse) => {
        cachedHealth = data;
        setHealth(data);
      })
      .catch(() => setHealth({ ok: false, mockBlockchain: true, blockchainSigningConfigured: false }));
  }, []);

  return health;
}

export function isOnChainMode(
  health: HealthResponse | null,
  escrowContractAddress: string | null | undefined,
): boolean {
  return Boolean(
    health && !health.mockBlockchain && escrowContractAddress && !escrowContractAddress.startsWith('mock:'),
  );
}
