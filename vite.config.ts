import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/** The live address, for the QR code and link previews. Set VITE_SITE_URL for a custom domain; Vercel fills in its own. */
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const SITE_URL = (process.env.VITE_SITE_URL || (host ? `https://${host}` : '')).replace(/\/+$/, '');

/** /band is its own small page (band.html): the public website, without the app around it. */
function bandWebsite(): Plugin {
  type Req = { url?: string };
  const rewrite = (req: Req, _res: unknown, next: () => void) => {
    if (/^\/band\/?(\?|$)/.test(req.url ?? '')) req.url = req.url!.replace(/^\/band\/?/, '/band.html');
    next();
  };
  return {
    name: 'band-website',
    enforce: 'post',
    configureServer: (s) => void s.middlewares.use(rewrite),
    configurePreviewServer: (s) => void s.middlewares.use(rewrite),
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) =>
        ctx.path.endsWith('band.html')
          ? // Customers must not be offered the admin app to install.
            html.replaceAll('%SITE%', SITE_URL).replace(/<link rel="manifest"[^>]*>/g, '')
          : html,
    },
  };
}

export default defineConfig({
  define: { __SITE_URL__: JSON.stringify(SITE_URL), __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0') },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rolldownOptions: {
      input: { index: fileURLToPath(new URL('./index.html', import.meta.url)), band: fileURLToPath(new URL('./band.html', import.meta.url)) },
      output: {
        // Libraries change rarely: in their own files, an app update no longer re-downloads them.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/, priority: 3 },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/, priority: 3 },
            { name: 'dexie', test: /node_modules[\\/]dexie/, priority: 3 },
            { name: 'motion', test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/, priority: 3 },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'icons/*.png'],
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
        background_color: '#2a0710',
        theme_color: '#6b1226',
        categories: ['business', 'productivity', 'finance'],
        prefer_related_applications: false,
        icons: [
          { src: 'icons/app-64-v2.png', sizes: '64x64', type: 'image/png', purpose: 'any' },
          { src: 'icons/app-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/app-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Long-press the home-screen icon for these.
        shortcuts: [
          { name: 'New order', short_name: 'New order', url: '/?new=1', icons: [{ src: 'icons/shortcut-new-v2.png', sizes: '192x192' }] },
          { name: 'Attendance', url: '/attendance', icons: [{ src: 'icons/shortcut-attendance-v2.png', sizes: '192x192' }] },
          { name: 'Payments', url: '/payments', icons: [{ src: 'icons/shortcut-payments-v2.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}', 'login/{crest,cap,trumpet,procession}.webp'],
        // Alphabets the app never shows (the browser would only ever fetch these for such text).
        // The public website always comes from the network, never from the app's offline copy.
        globIgnores: ['**/inter-{cyrillic,greek,vietnamese}*', 'band.html'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/band(\/|\.html|$|\?)/],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
    bandWebsite(),
  ],
});
