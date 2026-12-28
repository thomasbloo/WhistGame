import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

/** Empreinte des ressources : elle change dès qu'un modèle ou une texture change. */
function assetsHash(): string {
  const h = createHash('sha256');
  for (const dir of ['public/models', 'public/textures', 'public/music']) {
    for (const f of readdirSync(dir).sort()) h.update(f).update(readFileSync(`${dir}/${f}`));
  }
  return h.digest('hex').slice(0, 10);
}

// base relative : le même build fonctionne à la racine d'un domaine
// comme dans un sous-dossier GitHub Pages (/WhistGame/).
export default defineConfig({
  base: './',
  define: { __ASSETS__: JSON.stringify(assetsHash()) },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
});
