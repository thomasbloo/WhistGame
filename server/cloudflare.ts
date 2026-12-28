/**
 * Le même serveur de parties, pour Cloudflare Workers.
 * Le Worker répond aux pages ; un unique objet durable, « Tables », garde tous les salons en mémoire et tient les WebSockets.
 * Réglages dans wrangler.jsonc ; marche à suivre dans docs/SERVEUR.md.
 */
import { Hub, type Session } from './hub';

// Le strict nécessaire de l'environnement Cloudflare, dont les types complets contredisent ceux du navigateur.
interface CfSocket {
  accept(): void;
  send(text: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'message', f: (e: { data: string | ArrayBuffer }) => void): void;
  addEventListener(type: 'close' | 'error', f: () => void): void;
}
declare const WebSocketPair: new () => { 0: CfSocket; 1: CfSocket };
interface Fetcher { fetch(req: Request): Promise<Response> }
interface Env {
  TABLES: { idFromName(name: string): unknown; get(id: unknown, o?: { locationHint?: string }): Fetcher };
  SITE: Fetcher;
  /** Autres sites autorisés à ouvrir une connexion, séparés par des virgules. */
  ORIGINES?: string;
}
interface State { storage: { setAlarm(at: number): Promise<void> } }

const MAX_MESSAGE = 4096, PER_ADDRESS = 24, SILENCE = 27_000, WATCH = 6_000, WAKE = 30_000;
const json = (x: unknown) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const upgrades = (req: Request) => req.headers.get('upgrade')?.toLowerCase() === 'websocket';

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url), tables = () => env.TABLES.get(env.TABLES.idFromName('tables'), { locationHint: 'weur' }).fetch(req);
    if (upgrades(req)) {
      const origin = req.headers.get('origin') ?? '', allowed = (env.ORIGINES ?? '').split(',').map((s) => s.trim().replace(/\/$/, ''));
      // Le jeu servi d'ici est toujours le bienvenu.
      if (!origin || (URL.parse(origin)?.host !== url.host && !allowed.includes(origin))) return new Response('Site non autorisé', { status: 403 });
      return tables();
    }
    if (url.pathname === '/sante') return tables();
    if (url.pathname === '/serveur.json') return json({ adresse: 'ici' });
    const range = url.pathname.startsWith('/music/') ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') : null;
    return range && (range[1] || range[2]) ? part(await env.SITE.fetch(new Request(url)), range[1]!, range[2]!) : env.SITE.fetch(req);
  },
};
/** Les navigateurs, Safari surtout, demandent la musique par morceaux ; le service de fichiers de Cloudflare la rend entière. */
async function part(whole: Response, a: string, b: string): Promise<Response> {
  if (whole.status !== 200) return whole;
  const data = await whole.arrayBuffer(), size = data.byteLength;
  const from = a ? Number(a) : Math.max(0, size - Number(b)), to = a && b ? Math.min(size - 1, Number(b)) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  const headers = new Headers(whole.headers);
  headers.set('accept-ranges', 'bytes');
  headers.set('content-range', `bytes ${from}-${to}/${size}`);
  headers.set('content-length', String(to - from + 1));
  return new Response(data.slice(from, to + 1), { status: 206, headers });
}

export class Tables {
  private readonly hub = new Hub();
  private readonly perIp = new Map<string, number>();
  private readonly alive = new Map<CfSocket, { at: number; end(): void }>();
  private pulse: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly state: State) {}

  async fetch(req: Request): Promise<Response> {
    if (!upgrades(req)) return json({ ok: true, tables: this.hub.rooms.size });
    const ip = req.headers.get('cf-connecting-ip') ?? '?', n = this.perIp.get(ip) ?? 0;
    if (n >= PER_ADDRESS) return new Response('Trop de connexions', { status: 429 });
    this.perIp.set(ip, n + 1);
    const { 0: client, 1: ws } = new WebSocketPair();
    ws.accept();
    this.hold(ws, ip);
    await this.state.storage.setAlarm(Date.now() + WAKE);
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  /** Sans personne en ligne, Cloudflare endormirait l'objet et perdrait les tables que des absents peuvent encore rejoindre. */
  async alarm(): Promise<void> {
    if (this.hub.rooms.size || this.alive.size) await this.state.storage.setAlarm(Date.now() + WAKE);
  }

  private hold(ws: CfSocket, ip: string): void {
    let session: Session | null = null;
    const end = (code = 1000) => {
      if (!this.alive.delete(ws)) return;
      const left = (this.perIp.get(ip) ?? 1) - 1;
      if (left > 0) this.perIp.set(ip, left);
      else this.perIp.delete(ip);
      session?.lost();
      try { ws.close(code); } catch { /* déjà fermée */ }
      if (!this.alive.size && this.pulse) {
        clearInterval(this.pulse);
        this.pulse = null;
      }
    };
    const link = { at: Date.now(), end };
    this.alive.set(ws, link);
    session = this.hub.connect((m) => {
      if (this.alive.has(ws)) try { ws.send(JSON.stringify(m)); } catch { /* la fermeture suit */ }
    }, () => end());
    ws.addEventListener('message', ({ data }) => {
      if (!this.alive.has(ws)) return;
      link.at = Date.now();
      if (typeof data !== 'string') return end(1003);
      if (data.length > MAX_MESSAGE) return end(1009);
      try {
        session.receive(data);
      } catch (e) {
        // Une erreur imprévue ne touche que cette connexion.
        console.error('Erreur de traitement', e);
        end(1011);
      }
    });
    ws.addEventListener('close', () => end());
    ws.addEventListener('error', () => end());
    // Un téléphone endormi ou un tunnel coupé finit par se taire.
    this.pulse ??= setInterval(() => {
      for (const l of [...this.alive.values()]) if (Date.now() - l.at > SILENCE) l.end();
    }, WATCH);
  }
}
