import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg',
  '.bin': 'application/octet-stream', '.webmanifest': 'application/manifest+json',
};

/** Sert aussi le jeu compilé : une seule adresse suffit alors pour la page et pour les parties. */
export function webHandler(dir: string | null, rooms: () => number): (req: IncomingMessage, res: ServerResponse) => void {
  const root = dir && existsSync(join(dir, 'index.html')) ? resolve(dir) : null;
  return (req, res) => {
    const reply = (code: number, body: string, type = 'text/plain; charset=utf-8', extra: Record<string, string> = {}) => {
      res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff', ...extra });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405, 'Méthode refusée');
    let path: string;
    try {
      path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    } catch {
      return reply(400, 'Adresse illisible');
    }
    if (path === '/sante') return reply(200, JSON.stringify({ ok: true, tables: rooms() }), TYPES['.json'], { 'cache-control': 'no-store' });
    // Le jeu servi d'ici joue ici, sans autre réglage.
    if (path === '/serveur.json') return reply(200, JSON.stringify({ adresse: 'ici' }), TYPES['.json'], { 'cache-control': 'no-store' });
    if (!root) return reply(path === '/' ? 200 : 404, path === '/' ? 'Serveur de parties Whist Game' : 'Introuvable');
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    if (path.includes('\0') || !file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return reply(404, 'Introuvable');
    const size = statSync(file).size, type = TYPES[extname(file)] ?? 'application/octet-stream';
    const headers: Record<string, string | number> = {
      'content-type': type, 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes',
      // Les fichiers de assets/ portent une empreinte dans leur nom.
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    // Les navigateurs demandent la musique par morceaux.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    let from = 0, to = size - 1, code = 200;
    if (range && (range[1] || range[2])) {
      from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      to = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
      if (from > to) return reply(416, '', undefined, { 'content-range': `bytes */${size}` });
      code = 206;
      headers['content-range'] = `bytes ${from}-${to}/${size}`;
    }
    headers['content-length'] = to - from + 1;
    res.writeHead(code, headers);
    if (req.method === 'HEAD' || size === 0) return void res.end();
    const stream = createReadStream(file, { start: from, end: to });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  };
}
