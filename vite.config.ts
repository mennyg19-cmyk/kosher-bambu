import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { makerworldApiPlugin } from './vite.makerworld-api'

const catalogHash = createHash('sha256')
for (const name of ['makerworld', 'makerworld-glb', 'pinshape', 'nasa', 'smithsonian']) {
  catalogHash.update(readFileSync(new URL(`./public/curated-${name}.json`, import.meta.url)))
}

export default defineConfig({
  define: { __CATALOG_VERSION__: JSON.stringify(catalogHash.digest('hex').slice(0, 12)) },
  plugins: [
    react(),
    tailwindcss(),
    // 404 missing /mw-meshes/*.glb instead of SPA index.html (prevents false-positive mesh loads)
    {
      name: 'mw-meshes-no-spa-fallback',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = req.url?.split('?')[0] ?? ''
          if (!url.startsWith('/mw-meshes/') || !url.endsWith('.glb')) return next()
          const fsPath = `${server.config.root}/public${url}`
          if (existsSync(fsPath)) return next()
          res.statusCode = 404
          res.setHeader('Content-Type', 'text/plain')
          res.end('Not found')
        })
      },
    },
    makerworldApiPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'manifest.webmanifest',
      ],
      manifest: false, // use public/manifest.webmanifest
      workbox: {
        // Do not precache the 1k+ curated catalog JSON (fetched/runtime-cached instead)
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest,stl,3mf}'],
        globIgnores: [
          '**/curated-makerworld.json',
          '**/curated-makerworld-glb.json',
          '**/curated-pinshape.json',
          '**/curated-nasa.json',
          '**/curated-smithsonian.json',
          '**/mw-meshes/**',
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
        // Cache starter STL models for offline Home Screen use
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname === '/curated-makerworld.json' ||
              url.pathname === '/curated-makerworld-glb.json' ||
              url.pathname === '/curated-pinshape.json' ||
              url.pathname === '/curated-nasa.json' ||
              url.pathname === '/curated-smithsonian.json',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'curated-catalog',
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/models/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'stl-models',
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Never cache MakerWorld / Thingiverse proxy responses in the SW
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/mw-meshes/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'mw-meshes',
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
})
