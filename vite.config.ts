import { defineConfig } from 'vitest/config';

// base relative : le même build fonctionne à la racine d'un domaine
// comme dans un sous-dossier GitHub Pages (/WhistGame/).
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
});
