/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_MARKET_PROXY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Время сборки, подставляется Vite (см. define в vite.config.ts). */
declare const __BUILD_ID__: string;
