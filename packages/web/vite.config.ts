import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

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
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:4242' },
  },
  build: {
    outDir: 'dist',
    // The page's security policy allows fonts and images from this server only, never inline.
    assetsInlineLimit: 0,
  },
});
