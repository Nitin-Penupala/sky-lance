import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5173,
    strictPort: false,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  },
  optimizeDeps: {
    exclude: ['@babylonjs/havok'],
  },
  assetsInclude: ['**/*.wasm', '**/*.glb', '**/*.env', '**/*.hdr'],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 5000,
  },
});
