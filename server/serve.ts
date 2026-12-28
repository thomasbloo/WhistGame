import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { Hub, type Limits } from './hub';
import type { Pace } from './room';
import { webHandler } from './web';

export interface ServeOptions {
  port: number;
  host?: string;
  /** Dossier du jeu compilé à servir, ou null. */
  site?: string | null;
  /** Sites autorisés à ouvrir une connexion ; vide = tous. */
  origins?: string[];
  /** Derrière un hébergeur, l'adresse du client est dans X-Forwarded-For. */
  proxy?: boolean;
  perAddress?: number;
  heartbeat?: number;
  pace?: Partial<Pace>;
  limits?: Partial<Limits>;
}
export interface Running {
  port: number;
  hub: Hub;
  http: Server;
  close(): Promise<void>;
}

const MAX_MESSAGE = 4096;

/** Démarre le serveur : pages, santé et WebSocket sur le même port. */
export async function serve(o: ServeOptions): Promise<Running> {
  const hub = new Hub({ pace: o.pace, limits: o.limits });
  const http = createServer(webHandler(o.site ?? null, () => hub.rooms.size));
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE, perMessageDeflate: { threshold: 1024 } });
  const perIp = new Map<string, number>(), limit = o.perAddress ?? 24, beat = o.heartbeat ?? 12_000;
  const alive = new WeakMap<WebSocket, number>();
  const address = (req: IncomingMessage): string => {
    const f = o.proxy ? req.headers['x-forwarded-for'] : undefined;
    return (Array.isArray(f) ? f[0] : f)?.split(',').at(-1)?.trim() || req.socket.remoteAddress || '?';
  };

  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const no = (line: string) => socket.end(`HTTP/1.1 ${line}\r\nConnection: close\r\n\r\n`);
    const origin = req.headers.origin;
    if (o.origins?.length && !(origin && o.origins.includes(origin))) return void no('403 Forbidden');
    const ip = address(req), n = perIp.get(ip) ?? 0;
    if (n >= limit) return void no('429 Too Many Requests');
    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
      const session = hub.connect((m) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); }, () => ws.close(1000));
      alive.set(ws, Date.now());
      ws.on('message', (data, binary) => {
        alive.set(ws, Date.now());
        if (binary) return ws.close(1003);
        try {
          session.receive(data.toString());
        } catch (e) {
          // Une erreur imprévue ne touche que cette connexion.
          console.error('Erreur de traitement', e);
          ws.close(1011);
        }
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => {
        const left = (perIp.get(ip) ?? 1) - 1;
        if (left > 0) perIp.set(ip, left);
        else perIp.delete(ip);
        session.lost();
      });
    });
  });

  // Le client signale sa présence ; un téléphone endormi ou un tunnel coupé finit par se taire.
  const pulse = setInterval(() => {
    for (const ws of wss.clients) if (Date.now() - (alive.get(ws) ?? 0) > beat * 2.2) ws.terminate();
  }, beat / 2);

  await new Promise<void>((ok, ko) => {
    http.once('error', ko);
    http.listen(o.port, o.host ?? '0.0.0.0', ok);
  });
  return {
    port: (http.address() as AddressInfo).port, hub, http,
    close: () => new Promise((done) => {
      clearInterval(pulse);
      hub.shutdown();
      for (const ws of wss.clients) ws.terminate();
      http.close(() => done());
      http.closeAllConnections();
    }),
  };
}
