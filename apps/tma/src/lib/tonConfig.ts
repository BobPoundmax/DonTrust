export type TonNetwork = 'testnet' | 'mainnet';

const USDT_JETTON_MASTER: Record<TonNetwork, string> = {
  testnet: 'kQD0GKBM8ZbryVk2aESmzfU6b9b_8era_IkvBSELujFZPsyy',
  mainnet: 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs',
};

const TONAPI_BASE_URL: Record<TonNetwork, string> = {
  testnet: 'https://testnet.tonapi.io',
  mainnet: 'https://tonapi.io',
};

function parseNetwork(value: string | undefined): TonNetwork {
  return value === 'mainnet' ? 'mainnet' : 'testnet';
}

export const tonNetwork: TonNetwork = parseNetwork(import.meta.env.VITE_TON_NETWORK);

export const tonApiBaseUrl = TONAPI_BASE_URL[tonNetwork];

export const usdtJettonMaster =
  import.meta.env.VITE_USDT_JETTON_MASTER?.trim() || USDT_JETTON_MASTER[tonNetwork];

export const tonApiKey = import.meta.env.VITE_TONAPI_KEY?.trim() || null;

export function tonApiHeaders(): HeadersInit {
  if (!tonApiKey) return {};
  return { Authorization: `Bearer ${tonApiKey}` };
}
