import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Built for refsale.ru/kokonkoop the site lives under that path: assets,
// the router and API calls all start with it.
const BASE = process.env.VITE_BASE || '/'

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "Online-only" PWA: manifest for installability, minimal pass-through SW
      // (no precache, no runtime cache, no offline fallback). If offline — страница
      // просто не грузится. Так мы избегаем багов со stale-кешем.
      registerType: 'autoUpdate',
      injectRegister: false, // регистрируем вручную в main.tsx
      includeAssets: ['favicon.ico', 'logo.svg', 'logo.png', 'logo-192.png', 'logo-maskable.png', 'logo-vip.png'],
      manifest: {
        id: BASE,
        name: 'Кооператив Кокон — Закрытый потребительский кооператив',
        short_name: 'Кооператив Кокон',
        description:
          'Закрытый потребительский кооператив. Честные цены, качественные продукты, прямые поставки.',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        lang: 'ru-RU',
        dir: 'ltr',
        background_color: '#ffffff',
        theme_color: '#6BA5D7',
        categories: ['shopping', 'food', 'lifestyle'],
        icons: [
          { src: `${BASE}logo-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${BASE}logo.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          // Maskable icons get cropped to the launcher's shape, so this one has
          // a wider safe zone and an opaque background of its own.
          { src: `${BASE}logo-maskable.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Нет precache — globPatterns пустые
        globPatterns: [],
        // Нет fallback на offline-страницу и на index.html
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Нет runtimeCaching — все запросы идут в сеть как есть
        runtimeCaching: [],
      },
      devOptions: {
        enabled: false,
        type: 'module',
      },
    }),
  ],
  envDir: '..',
  server: {
    proxy: {
      '/api': 'http://localhost:5000',
      '/uploads': 'http://localhost:5000',
    },
  },
  build: {
    target: 'es2020',
    cssMinify: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-motion': ['framer-motion'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
})
