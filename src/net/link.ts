import { PROTOCOL, type ClientMessage, type ServerMessage } from './protocol';

export type LinkStatus = 'fermee' | 'connexion' | 'ouverte' | 'coupee';
export interface LinkHooks {
  message(m: ServerMessage): void;
  /** `coupee` : le lien est tombé, un nouvel essai est en cours. */
  status(s: LinkStatus): void;
  /** Le serveur n'a pas répondu à la première connexion. */
  unreachable(): void;
}
/** De quoi retrouver sa chaise après une coupure ou une fermeture du jeu. */
export interface Ticket {
  server: string;
  code: string;
  token: string;
}

const BEAT = 5000, SILENCE = 13_000, FIRST = 9000;
const RETRY = [300, 1000, 2000, 4000, 6000];

/** Connexion au serveur de parties : présence, détection des coupures et retour automatique à sa place. */
export class Link {
  status: LinkStatus = 'fermee';
  private ws: WebSocket | null = null;
  private ticket: Ticket | null = null;
  private tries = 0;
  private heard = 0;
  private beat: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private readonly wake = () => { if (!document.hidden) this.check(true); };

  constructor(readonly server: string, private readonly on: LinkHooks) {
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.wake);
  }

  /** Première connexion : crée, rejoint ou retrouve une table. */
  start(first: ClientMessage): void {
    this.open(first, true);
  }
  resume(t: Ticket): void {
    this.ticket = t;
    this.open(this.back(t), true);
  }
  /** Le serveur a attribué un siège : les coupures suivantes y ramèneront. */
  seated(code: string, token: string): void {
    this.ticket = { server: this.server, code, token };
    this.tries = 0;
  }
  private back(t: Ticket): ClientMessage {
    return { t: 'revenir', v: PROTOCOL, code: t.code, token: t.token };
  }

  send(m: ClientMessage): boolean {
    if (this.status !== 'ouverte' || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }
  close(): void {
    this.drop();
    this.set('fermee');
    this.ticket = null;
    document.removeEventListener('visibilitychange', this.wake);
    window.removeEventListener('online', this.wake);
  }

  private set(s: LinkStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.on.status(s);
  }
  private drop(): void {
    if (this.beat) clearInterval(this.beat);
    if (this.retry) clearTimeout(this.retry);
    this.beat = this.retry = null;
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    ws.close();
  }

  private open(first: ClientMessage, fresh: boolean): void {
    this.drop();
    if (fresh) this.set('connexion');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.server);
    } catch {
      return this.fail(fresh);
    }
    this.ws = ws;
    this.heard = Date.now();
    let opened = false;
    this.retry = setTimeout(() => { if (!opened) this.fail(fresh); }, FIRST);
    ws.onopen = () => {
      opened = true;
      if (this.retry) clearTimeout(this.retry);
      this.set('ouverte');
      ws.send(JSON.stringify(first));
      this.heard = Date.now();
      this.beat = setInterval(() => this.check(false), BEAT);
    };
    ws.onmessage = (e) => {
      this.heard = Date.now();
      let m: ServerMessage;
      try {
        m = JSON.parse(String(e.data)) as ServerMessage;
      } catch {
        return;
      }
      if (m.t !== 'pong') this.on.message(m);
    };
    ws.onclose = () => this.fail(fresh && !opened);
  }

  private check(now: boolean): void {
    if (this.status === 'coupee' && now && this.ticket) {
      this.tries = 0;
      return this.open(this.back(this.ticket), false);
    }
    if (this.status !== 'ouverte') return;
    if (Date.now() - this.heard > SILENCE) return this.fail(false);
    this.send({ t: 'ping' });
  }

  private fail(first: boolean): void {
    this.drop();
    if (first || !this.ticket) {
      this.set('fermee');
      this.on.unreachable();
      return;
    }
    const t = this.ticket;
    this.set('coupee');
    this.retry = setTimeout(() => this.open(this.back(t), false), RETRY[Math.min(this.tries++, RETRY.length - 1)]);
  }
}
