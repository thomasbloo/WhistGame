import { defineConfig } from 'vite';

/** Serveur de parties en un seul fichier, sans dépendance à installer sur la machine qui l'héberge. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: { ssr: 'server/index.ts', outDir: 'dist-serveur', emptyOutDir: true, target: 'node20', minify: false, rolldownOptions: { output: { entryFileNames: 'serveur.mjs' } } },
});
