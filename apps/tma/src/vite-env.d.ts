/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_TON_NETWORK?: string;
  readonly VITE_USDT_JETTON_MASTER?: string;
  readonly VITE_TONAPI_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
