import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Where repo-pulse serves its API. Start it, or `repo-pulse demo --port 4242`, beside `pnpm dev`. */
const API = 'http://127.0.0.1:4242';
const PORT = 5173;
const OWN_ORIGINS = [`http://127.0.0.1:${String(PORT)}`, `http://localhost:${String(PORT)}`];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // The page is built against the source of the shared package, so nothing has to be built first.
    alias: {
      '@repo-pulse/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    // Like the real server, the development server listens on the loopback address only.
    host: '127.0.0.1',
    port: PORT,
    strictPort: true,
    proxy: {
      '/api': {
        target: API,
        // The server answers to its own name only, so the request is passed on under that name.
        changeOrigin: true,
        // The server refuses a request that says it comes from another origin. Seen from the
        // server this page does, so what the page itself sends is passed on as the server's own.
        // What any other origin sends is passed on as it is, and is refused as it should be.
        configure: (proxy) => {
          proxy.on('proxyReq', (request, incoming) => {
            if (OWN_ORIGINS.includes(incoming.headers.origin ?? '')) {
              request.setHeader('origin', API);
            }
          });
        },
      },
    },
  },
  build: {
    outDir: 'dist',
    // The page's security policy allows fonts and images from this server only, never inline.
    assetsInlineLimit: 0,
  },
});
