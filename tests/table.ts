import WebSocket from 'ws';
import { decide } from '../src/bots/bot';
import type { SeatEvent, SeatView } from '../src/engine';
import { PROTOCOL, type ClientMessage, type Move, type RoomInfo, type ServerMessage, type TableOptions } from '../src/net/protocol';

export const OPTIONS: TableOptions = { place: 'casino', felt: 'emeraude', players: 4, maxHand: 2, mode: 'montee', forehead: 'toujours', level: 'facile' };

/** Un vrai client réseau, sans affichage : il ne sait que ce qu'il reçoit. */
export class Client {
  readonly log: ServerMessage[] = [];
  readonly events: SeatEvent[] = [];
  /** Vue reçue avec chaque coup, pour contrôler ce qui a circulé. */
  readonly views: SeatView[] = [];
  room: RoomInfo | null = null;
  view: SeatView | null = null;
  token = '';
  closed = false;
  /** Répond comme un joueur : signale la fin des animations, continue après un bilan, joue. */
  auto = { show: true, next: true, play: false };
  private readonly wakers = new Set<() => void>();

  private constructor(readonly ws: WebSocket, readonly name: string) {
    ws.on('message', (d) => this.take(JSON.parse(d.toString()) as ServerMessage));
    ws.on('close', () => { this.closed = true; this.wake(); });
    ws.on('error', () => {});
  }
  static async open(port: number, name: string): Promise<Client> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const c = new Client(ws, name);
    await new Promise((ok, ko) => { ws.once('open', ok); ws.once('error', ko); });
    return c;
  }

  private take(m: ServerMessage): void {
    this.log.push(m);
    if (m.t === 'bienvenue') this.token = m.token;
    if (m.t === 'bienvenue' || m.t === 'salon') this.room = m.room;
    if (m.t === 'partie' || m.t === 'coup') {
      this.view = m.view;
      this.views.push(m.view);
      this.events.push(...m.events);
      if (this.auto.show) this.send({ t: 'vu', revision: m.view.revision });
      if (this.auto.next && m.view.phase === 'dealEnd') this.send({ t: 'suite', revision: m.view.revision });
      if (this.auto.play && m.view.legal.type !== 'none') this.playNow();
    }
    this.wake();
  }
  private wake(): void {
    for (const w of [...this.wakers]) w();
  }
  send(m: ClientMessage): void {
    this.ws.send(JSON.stringify(m));
  }
  raw(text: string): void {
    this.ws.send(text);
  }
  create(o: Partial<TableOptions> = {}): void {
    this.send({ t: 'creer', v: PROTOCOL, name: this.name, look: { id: 'roxie', outfit: 1 }, options: { ...OPTIONS, ...o } });
  }
  join(code: string): void {
    this.send({ t: 'rejoindre', v: PROTOCOL, code, name: this.name, look: { id: 'tony', outfit: 0 } });
  }
  move(): Move {
    const { seat: _, ...m } = decide(this.view!, 'facile', this.view!.revision + 1);
    return m as Move;
  }
  playNow(): void {
    this.send({ t: 'action', revision: this.view!.revision, move: this.move() });
  }

  async until<T>(what: string, f: () => T | null | undefined | false, ms = 8000): Promise<T> {
    const now = f();
    if (now) return now;
    return new Promise<T>((ok, ko) => {
      const done = () => { clearTimeout(timer); this.wakers.delete(check); };
      const timer = setTimeout(() => { done(); ko(new Error(`${this.name} attend encore : ${what}`)); }, ms);
      const check = () => {
        const v = f();
        if (v) { done(); ok(v); }
      };
      this.wakers.add(check);
    });
  }
  /** Attend le refus suivant et renvoie son code. */
  async refusal(from = this.log.length): Promise<string> {
    return this.until('un refus', () => {
      const r = this.log.slice(from).find((m) => m.t === 'refus');
      return r?.t === 'refus' ? r.code : null;
    });
  }
  async asks(m: ClientMessage): Promise<string> {
    const from = this.log.length;
    this.send(m);
    return this.refusal(from);
  }
  close(): Promise<void> {
    if (this.closed) return Promise.resolve();
    return new Promise((ok) => { this.ws.once('close', () => ok()); this.ws.close(); });
  }
}
