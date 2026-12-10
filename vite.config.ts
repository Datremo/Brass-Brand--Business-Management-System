import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0') },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'favicon-32x32.png', 'apple-touch-icon-180x180.png'],
      manifest: {
        id: '/',
        name: 'कोळी राजा ब्रास बँड',
        short_name: 'Koli Raja',
        description: 'Roll call, payouts and balances for Koli Raja Brass Band',
        lang: 'mr',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        // Installed = its own full-screen window: no address bar, no browser buttons.
        display: 'standalone',
        display_override: ['standalone'],
        orientation: 'portrait',
        // Splash screen while the app opens: crest on the band's velvet.
        background_color: '#120e2c',
        theme_color: '#F5F5F7',
        categories: ['business', 'productivity', 'finance'],
        prefer_related_applications: false,
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Long-press the home-screen icon for these.
        shortcuts: [
          { name: 'New order', short_name: 'New order', url: '/?new=1', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Attendance', url: '/attendance', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Payments', url: '/payments', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
