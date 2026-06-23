import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Local-first: no external CDNs at runtime. `three` and all loaders are bundled
// from node_modules so the app works fully offline after `npm install`.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@core': path.resolve(__dirname, 'src/core'),
      '@domain': path.resolve(__dirname, 'src/domain'),
      '@adapters': path.resolve(__dirname, 'src/adapters'),
      '@state': path.resolve(__dirname, 'src/state'),
      '@ui': path.resolve(__dirname, 'src/ui'),
      '@persistence': path.resolve(__dirname, 'src/persistence'),
      '@plugins': path.resolve(__dirname, 'src/plugins'),
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  // Web Workers used by the asset pipeline are authored as ES modules.
  worker: { format: 'es' },
});
