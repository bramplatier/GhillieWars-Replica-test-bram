import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: 'assets',
  base: './',
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/ws': {
        target: 'ws://localhost:3001',
        ws: true
      }
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'bundle',
    sourcemap: false,
    chunkSizeWarningLimit: 1200
  }
});
