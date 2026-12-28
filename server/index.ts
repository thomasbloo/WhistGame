/**
 * Serveur de parties entre amis.
 *   PORT        port d'écoute (8787 par défaut)
 *   SITE        dossier du jeu compilé à servir (dist par défaut, « non » pour ne rien servir)
 *   ORIGINES    sites autorisés, séparés par des virgules (tous par défaut)
 *   PROXY       1 si un hébergeur ou un proxy relaie les connexions
 */
import { networkInterfaces } from 'node:os';
import { serve } from './serve';

const env = process.env;
const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const port = Number(env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`PORT invalide : ${env.PORT}`);

const running = await serve({ port, site: env.SITE === 'non' ? null : env.SITE ?? 'dist', origins: list(env.ORIGINES), proxy: env.PROXY === '1' });
console.log(`Serveur de parties Whist Game, port ${running.port}`);
console.log(`  Sur cet ordinateur : http://localhost:${running.port}`);
for (const list of Object.values(networkInterfaces())) for (const n of list ?? []) {
  if (n.family === 'IPv4' && !n.internal) console.log(`  Sur le même réseau : http://${n.address}:${running.port}`);
}

const stop = () => {
  void running.close().then(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
