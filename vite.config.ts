import { defineConfig } from 'vitest/config';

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
    // ---- end PWA block ----
  ],
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['concepts/**', 'node_modules/**', 'tests/e2e/**'],
    environment: 'node',
  },
});
