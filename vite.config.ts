import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

const marketProxy = {
  '/api/market': {
    target: 'https://api.warframe.market',
    changeOrigin: true,
    headers: {
      Accept: 'application/json',
      Language: 'ru',
      Platform: 'pc',
      Crossplay: 'true',
    },
    rewrite: (path: string) => path.replace(/^\/api\/market/, ''),
  },
};

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: './',
        name: 'PrimeWiki — Warframe PWA',
        short_name: 'PrimeWiki',
        description:
          'PrimeWiki — неофициальный русскоязычный справочник Warframe: активности, предметы, дроп и способы получения, Прайм Хранилище, цены warframe.market, калькулятор урона и патч-ноуты.',
        lang: 'ru',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0b1020',
        background_color: '#0b1020',
        categories: ['games', 'utilities'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,webmanifest,woff2}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            // Датасет и патч-ноуты: сначала сеть, при недоступности — кэш.
            urlPattern: /\/data\/.*\.json$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'wf-data-v1',
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 14 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Живые активности — только сеть; приложение само хранит последний снимок в localStorage.
            urlPattern: /^https:\/\/api\.warframestat\.us\//,
            handler: 'NetworkOnly',
          },
          {
            // Прокси маркета (Vite dev или Cloudflare Worker) — только сеть, кэширует Worker.
            urlPattern: /\/api\/market\/|\/v2\/(?:items|orders)\b/,
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: marketProxy,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: marketProxy,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
});
