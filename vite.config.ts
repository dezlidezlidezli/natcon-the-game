import { defineConfig } from 'vitest/config';
// PWA:start
import { natconServiceWorker } from './scripts/vite-sw-plugin';
// PWA:end

// Relative base: the app is served from a sub-path on GitHub Pages.
export default defineConfig({
  base: './',
  server: { host: true },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
  plugins: [
    // ---- PWA block (owned by the PWA agent; add plugins here, do not edit above) ----
    // PWA:start
    natconServiceWorker(), // writes dist/sw.js + version.json after the build
    // PWA:end
    // ---- end PWA block ----
  ],
  test: {
    testTimeout: 60000,
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['concepts/**', 'node_modules/**', 'tests/e2e/**'],
    environment: 'node',
  },
});
