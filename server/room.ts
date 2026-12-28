import { decide } from '../src/bots/bot';
import {
  RuleError, applyAction, createMatch, maxHandSize, projectEvent, projectView, randomSeed,
  type Action, type GameEvent, type MatchConfig, type MatchState, type SeatView,
} from '../src/engine';
import {
  EMOTE_DELAY, type Decor, type Look, type Move, type RefusalCode, type RoomInfo, type RoomPhase, type SeatInfo, type ServerMessage, type TableOptions,
} from '../src/net/protocol';
import { CAST, PLAYABLE, castById } from '../src/scene/characters/cast';
import { newToken, uniqueName } from './names';

/** Une connexion, vue de la salle : de quoi parler au client et le congédier. */
export interface Peer {
  send(m: ServerMessage): void;
  close(): void;
}

/** Durées en millisecondes. Les essais les raccourcissent. */
export interface Pace {
  /** Réflexion d'un bot : de `think[0]` à `think[1]`. */
  think: [number, number];
  /** Attente maximale de la fin des animations chez les clients, après une distribution ou un coup. */
  showDeal: number;
  showMove: number;
  /** Avant qu'un bot ne joue à la place d'un absent. */
  grace: number;
  /** Pour rejoindre sa chaise à pied. */
  walk: number;
  /** Bilan entre deux donnes. */
  between: number;
  /** Place gardée dans la salle avant le lancement. */
  lobbySeat: number;
  /** Salle sans personne, puis salle sans aucune action. */
  empty: number;
  idle: number;
}
export const PACE: Pace = {
  think: [650, 1500], showDeal: 16_000, showMove: 7_000, grace: 15_000, walk: 45_000, between: 45_000, lobbySeat: 90_000, empty: 15 * 60_000, idle: 2 * 3_600_000,
};

interface Member {
  readonly token: string;
  name: string;
  look: Look;
  ready: boolean;
  peer: Peer | null;
  /** Instant de la coupure, quand `peer` est nul. */
  goneAt: number;
  /** Dernière révision que ce client a fini de montrer. */
  seen: number;
  seated: boolean;
  next: boolean;
  lastEmote: number;
}

export class Refusal extends Error {
  constructor(readonly code: RefusalCode, message: string, readonly fatal = false) {
    super(message);
  }
}
const refuse = (code: RefusalCode, message: string, fatal = false): never => {
  throw new Refusal(code, message, fatal);
};

/** Premier coup permis, en dernier recours. */
function simplest(v: SeatView): Action {
  const l = v.legal, seat = v.seat;
  switch (l.type) {
    case 'auction': return { type: 'auction', seat, proposal: l.canPass ? null : { count: l.min, suit: 0 } };
    case 'bid': return { type: 'bid', seat, value: l.forbidden === 0 ? 1 : 0 };
    case 'playBlind': return { type: 'playBlind', seat };
    case 'play': return { type: 'play', seat, card: l.cards[0]! };
    case 'none': throw new Error('Aucun coup attendu de ce siège.');
  }
}

/**
 * Une table privée. Elle détient seule l'état complet : chaque client n'en reçoit que la
 * projection de son siège, et les bots jouent eux aussi à partir de cette projection.
 */
export class Room {
  phase: RoomPhase = 'salon';
  /** Un occupant par siège ; null = bot. */
  private seats: (Member | null)[];
  private bots: Look[] = [];
  private host: Member | null = null;
  private state: MatchState | null = null;
  /** Instant du dernier coup et liste des noms figés pour la partie. */
  private movedAt = 0;
  private showLimit = 0;
  private names: string[] = [];
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private lifeTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly seatTimers = new Map<Member, ReturnType<typeof setTimeout>>();
  private activeAt = Date.now();
  private closed = false;

  constructor(readonly code: string, private options: TableOptions, private readonly pace: Pace, private readonly onClose: (r: Room) => void) {
    this.seats = new Array<Member | null>(options.players).fill(null);
    this.castBots();
    this.watch();
  }

  // ————————————————————————————————————————————— Entrées et sorties

  get size(): number {
    return this.seats.filter(Boolean).length;
  }
  get connected(): number {
    return this.seats.filter((m) => m?.peer).length;
  }

  join(name: string, look: Look, peer: Peer): string {
    if (this.phase !== 'salon') refuse('commencee', 'La partie a déjà commencé. Attends qu’elle se termine ou crée une autre table.', true);
    const free = this.seats.indexOf(null);
    if (free < 0) refuse('complet', 'Cette table est complète.', true);
    const m: Member = {
      token: newToken(), name: uniqueName(name, this.taken()), look, ready: false, peer, goneAt: 0, seen: -1, seated: false, next: false, lastEmote: 0,
    };
    this.seats[free] = m;
    this.host ??= m;
    this.castBots();
    this.touch();
    peer.send({ t: 'bienvenue', token: m.token, room: this.info(free) });
    this.broadcastRoom(m);
    return m.token;
  }

  /** Retour au même siège grâce au jeton privé. */
  resume(token: string, peer: Peer): void {
    const seat = this.seats.findIndex((m) => m?.token === token);
    const m = seat < 0 ? null : this.seats[seat]!;
    if (!m) return refuse('jeton', 'Ta place n’est plus réservée à cette table.', true);
    if (m.peer) {
      m.peer.send({ t: 'fin', reason: 'remplace', message: 'Ta place est maintenant utilisée depuis une autre fenêtre.' });
      m.peer.close();
    }
    this.clearSeatTimer(m);
    m.peer = peer;
    m.seen = this.state?.revision ?? -1;
    this.touch();
    if (!this.host?.peer) this.host = m;
    peer.send({ t: 'bienvenue', token: m.token, room: this.info(seat) });
    if (this.phase === 'partie') peer.send({ t: 'partie', view: projectView(this.state!, seat), events: [] });
    this.broadcastRoom(m);
    this.schedule();
  }

  /** Connexion perdue : la place reste réservée, un bot joue après un court délai. */
  drop(peer: Peer): void {
    const m = this.seats.find((x) => x?.peer === peer);
    if (!m || this.closed) return;
    m.peer = null;
    m.goneAt = Date.now();
    m.ready = false;
    if (this.host === m) this.passHost();
    if (this.phase === 'salon') this.seatTimers.set(m, setTimeout(() => this.release(m), this.pace.lobbySeat));
    this.broadcastRoom();
    this.checkSeated();
    this.schedule();
    this.watch();
  }

  /** Départ volontaire : le jeton est détruit et le siège revient à un bot. */
  leave(peer: Peer): void {
    const m = this.seats.find((x) => x?.peer === peer);
    if (m) this.release(m);
  }

  private release(m: Member): void {
    const seat = this.seats.indexOf(m);
    if (seat < 0 || this.closed) return;
    this.clearSeatTimer(m);
    this.seats[seat] = null;
    m.peer = null;
    if (this.host === m) this.passHost();
    // En pleine partie, le bot garde l'apparence et le nom de celui qu'il remplace.
    if (this.phase === 'salon') this.castBots();
    else this.bots[seat] = m.look;
    if (!this.size) return this.close();
    this.broadcastRoom();
    this.checkSeated();
    this.schedule();
    this.watch();
  }

  /** L'hôte parti, le premier joueur encore présent prend la relève. */
  private passHost(): void {
    this.host = this.seats.find((x) => x?.peer) ?? this.seats.find((x) => x) ?? null;
  }

  close(reason: 'expire' | 'arret' = 'expire'): void {
    if (this.closed) return;
    this.closed = true;
    for (const t of [this.turnTimer, this.lifeTimer, ...this.seatTimers.values()]) if (t) clearTimeout(t);
    this.seatTimers.clear();
    for (const m of this.seats) if (m?.peer) {
      m.peer.send({ t: 'fin', reason, message: reason === 'arret' ? 'Le serveur redémarre. Crée une nouvelle table dans un instant.' : 'La table a été fermée faute d’activité.' });
      m.peer.close();
      m.peer = null;
    }
    this.onClose(this);
  }

  /** Expiration : vite sans personne, plus tard si tout le monde s'est endormi. */
  private watch(): void {
    if (this.lifeTimer) clearTimeout(this.lifeTimer);
    if (this.closed) return;
    const wait = this.connected ? this.activeAt + this.pace.idle - Date.now() : this.pace.empty;
    this.lifeTimer = setTimeout(() => {
      if (!this.connected || Date.now() - this.activeAt >= this.pace.idle) this.close();
      else this.watch();
    }, Math.max(1, wait));
  }
  private touch(): void {
    this.activeAt = Date.now();
    this.watch();
  }

  // ————————————————————————————————————————————— Salle d'attente

  private who(peer: Peer): { m: Member; seat: number } {
    const seat = this.seats.findIndex((x) => x?.peer === peer);
    return seat < 0 ? refuse('jeton', 'Tu n’es plus à cette table.', true) : { m: this.seats[seat]!, seat };
  }
  private inLobby(): void {
    if (this.phase !== 'salon') refuse('phase', 'La partie est lancée : ce réglage n’est plus modifiable.');
  }
  private hostOnly(m: Member): void {
    if (m !== this.host) refuse('hote', 'Seul l’hôte peut faire cela.');
  }

  profile(peer: Peer, name: string, look: Look): void {
    const { m } = this.who(peer);
    this.inLobby();
    m.name = uniqueName(name, this.taken(m));
    m.look = look;
    this.castBots();
    this.touch();
    this.broadcastRoom();
  }
  takeSeat(peer: Peer, to: number): void {
    const { m, seat } = this.who(peer);
    this.inLobby();
    if (to >= this.seats.length) refuse('siege', 'Cette chaise n’existe pas.');
    if (to === seat) return;
    if (this.seats[to]) refuse('siege', 'Cette chaise est déjà prise.');
    [this.seats[seat], this.seats[to]] = [null, m];
    [this.bots[seat], this.bots[to]] = [this.bots[to]!, this.bots[seat]!];
    this.touch();
    this.broadcastRoom();
  }
  ready(peer: Peer, ready: boolean): void {
    const { m } = this.who(peer);
    this.inLobby();
    m.ready = ready;
    this.touch();
    this.broadcastRoom();
  }
  setOptions(peer: Peer, o: TableOptions): void {
    const { m } = this.who(peer);
    this.inLobby();
    this.hostOnly(m);
    if (o.players < this.size) refuse('siege', `Il y a déjà ${this.size} joueurs à cette table.`);
    // Une table plus petite : les derniers assis glissent vers une chaise libre.
    const extra = this.seats.slice(o.players).filter((x): x is Member => x !== null);
    this.seats = Array.from({ length: o.players }, (_, i) => this.seats[i] ?? null);
    for (const x of extra) this.seats[this.seats.indexOf(null)] = x;
    // Les règles changent : chacun confirme de nouveau.
    const rules = (t: TableOptions) => JSON.stringify([t.players, t.maxHand, t.mode, t.forehead, t.level]);
    if (rules(o) !== rules(this.options)) for (const x of this.seats) if (x && x !== m) x.ready = false;
    this.options = o;
    this.castBots();
    this.touch();
    this.broadcastRoom();
  }

  /** Apparence des bots : des personnages absents de la table, tant qu'il en reste. */
  private castBots(): void {
    const used = new Set(this.seats.filter((m) => m !== null).map((m) => m.look.id));
    const pool = [...PLAYABLE, ...CAST.filter((c) => !PLAYABLE.includes(c))];
    this.bots = this.seats.map((m, i) => {
      if (m) return this.bots[i] ?? { id: CAST[0]!.id, outfit: 0 };
      const old = this.bots[i];
      if (old && !used.has(old.id)) {
        used.add(old.id);
        return old;
      }
      const c = pool.find((p) => !used.has(p.id)) ?? pool[i % pool.length]!;
      used.add(c.id);
      return { id: c.id, outfit: c.outfit };
    });
  }

  // ————————————————————————————————————————————— Lancement

  launch(peer: Peer): void {
    const { m } = this.who(peer);
    this.inLobby();
    this.hostOnly(m);
    const late = this.seats.find((x) => x && x !== m && !x.ready);
    if (late) refuse('pret', late.peer ? `${late.name} n’est pas encore prêt.` : `${late.name} a perdu la connexion.`);
    this.phase = 'installation';
    for (const x of this.seats) if (x) {
      x.seated = !x.peer;
      x.ready = false;
    }
    this.touch();
    this.broadcastRoom();
    this.turnTimer = setTimeout(() => this.begin(), this.pace.walk);
    this.checkSeated();
  }
  private checkSeated(): void {
    if (this.phase === 'installation' && this.seats.every((m) => !m?.peer || m.seated)) this.begin();
  }

  private begin(): void {
    if (this.closed) return;
    this.phase = 'partie';
    const names: string[] = [];
    this.seats.forEach((m, i) => names.push(uniqueName(m?.name ?? castById(this.bots[i]!.id).name, [...names, ...this.taken(m ?? undefined)])));
    this.names = names;
    const o = this.options;
    const config: MatchConfig = {
      players: this.seats.map((m, i) => ({ name: names[i]!, kind: m ? 'human' : 'bot', level: o.level })),
      maxHand: Math.min(o.maxHand ?? 99, maxHandSize(o.players)), mode: o.mode, forehead: o.forehead,
    };
    const { state, events } = this.create(config);
    for (const m of this.seats) if (m) {
      m.seen = -1;
      m.next = false;
    }
    this.broadcastRoom();
    this.publish('partie', state, events);
  }
  /** Remplaçable par les essais, pour partir d'une situation choisie. */
  create = (config: MatchConfig): { state: MatchState; events: GameEvent[] } => createMatch(config, { seed: randomSeed() });

  rematch(peer: Peer): void {
    const { m } = this.who(peer);
    if (this.phase !== 'partie' || this.state!.phase !== 'matchEnd') refuse('phase', 'La partie n’est pas terminée.');
    this.hostOnly(m);
    this.touch();
    this.begin();
  }
  /** Retour en salle d'attente : les absents libèrent leur chaise, de nouveaux amis peuvent entrer. */
  backToLobby(peer: Peer): void {
    const { m } = this.who(peer);
    if (this.phase !== 'partie' || this.state!.phase !== 'matchEnd') refuse('phase', 'La partie n’est pas terminée.');
    this.hostOnly(m);
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.phase = 'salon';
    this.state = null;
    this.seats = this.seats.map((x) => (x?.peer ? x : null));
    for (const x of this.seats) if (x) x.ready = x.next = false;
    this.castBots();
    this.touch();
    this.broadcastRoom();
  }

  // ————————————————————————————————————————————— Partie

  play(peer: Peer, revision: number, move: Move): void {
    const { m, seat } = this.who(peer);
    if (this.phase !== 'partie') refuse('phase', 'La partie n’a pas commencé.');
    // Le siège vient de la connexion, jamais du message.
    this.commit({ ...move, seat } as Action, revision);
    m.seen = Math.max(m.seen, revision);
    this.touch();
  }

  private commit(action: Action, revision: number): void {
    let r;
    try {
      r = applyAction(this.state!, action, revision);
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      return refuse(e.code === 'tour' || e.code === 'revision' || e.code === 'phase' ? e.code : 'regle', e.message);
    }
    this.publish('coup', r.state, r.events);
  }

  private publish(t: 'partie' | 'coup', state: MatchState, events: GameEvent[]): void {
    this.state = state;
    this.movedAt = Date.now();
    this.showLimit = events.some((e) => e.type === 'dealStarted') ? this.pace.showDeal : this.pace.showMove;
    this.seats.forEach((m, seat) => m?.peer?.send({ t, view: projectView(state, seat), events: events.map((e) => projectEvent(e, seat)) }));
    this.schedule();
  }

  /** Un client a fini de montrer ce coup : la suite peut venir dès que tous en sont là. */
  shown(peer: Peer, revision: number): void {
    const { m } = this.who(peer);
    if (!this.state || revision > this.state.revision || revision <= m.seen) return;
    m.seen = revision;
    if (revision === this.state.revision) this.schedule();
  }
  /** « Continuer » après le bilan d'une donne. */
  next(peer: Peer, revision: number): void {
    const { m } = this.who(peer);
    if (this.phase !== 'partie' || this.state!.phase !== 'dealEnd' || revision !== this.state!.revision) refuse('revision', 'Cette donne est déjà passée.');
    m.next = true;
    this.touch();
    this.schedule();
  }

  /** Programme le prochain coup automatique ; sans effet si l'on attend un joueur présent. */
  private schedule(): void {
    if (this.phase !== 'partie' || this.closed) return;
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    const s = this.state!, now = Date.now(), here = this.seats.filter((m): m is Member => !!m?.peer);
    // Table désertée : la partie attend le retour de quelqu'un, ou l'expiration.
    if (!here.length || s.phase === 'matchEnd') return;
    const at = (ms: number, f: () => void) => { this.turnTimer = setTimeout(() => { if (!this.closed && this.state === s) f(); }, Math.max(0, ms)); };
    if (s.phase === 'dealEnd') {
      const late = this.seats.flatMap((m, i) => (m?.peer && !m.next ? [i] : []));
      const go = () => {
        for (const m of this.seats) if (m) m.next = false;
        this.commit({ type: 'nextDeal' }, s.revision);
      };
      if (!late.length) return go();
      if (late.length < here.length) for (const m of here) if (m.next) m.peer!.send({ t: 'attente', seats: late });
      return at(this.movedAt + this.pace.between - now, go);
    }
    const seat = s.deal.active, m = this.seats[seat]!;
    if (m?.peer) return;
    const waiting = here.some((x) => x.seen < s.revision);
    if (waiting) return at(this.movedAt + this.showLimit - now, () => { for (const x of here) x.seen = s.revision; this.schedule(); });
    const [a, b] = this.pace.think, think = a + Math.random() * (b - a);
    at(m ? Math.max(think, m.goneAt + this.pace.grace - now) : think, () => {
      const view = projectView(s, seat);
      try {
        this.commit(decide(view, this.options.level, randomSeed()), s.revision);
      } catch (e) {
        // Un bot en défaut ne doit jamais bloquer la table.
        console.error('Décision de bot refusée', e instanceof Error ? e.message : e);
        this.commit(simplest(view), s.revision);
      }
    });
  }

  // ————————————————————————————————————————————— Décor

  /** Pas, regards et gestes : relayés aux autres sans toucher à la partie. Un excès est ignoré. */
  decor(peer: Peer, d: Decor): void {
    const { m, seat } = this.who(peer);
    if (d.k === 'pas' && (this.phase !== 'installation' || m.seated)) return;
    if (d.k === 'regard' && this.phase !== 'partie') return;
    if (d.k === 'assis') {
      if (this.phase !== 'installation' || m.seated) return;
      m.seated = true;
    }
    if (d.k === 'emote') {
      const now = Date.now();
      if (now - m.lastEmote < EMOTE_DELAY) return;
      m.lastEmote = now;
    }
    for (const x of this.seats) if (x && x !== m) x.peer?.send({ t: 'decor', seat, d });
    if (d.k === 'assis') this.checkSeated();
  }

  // ————————————————————————————————————————————— État public de la salle

  private *taken(but?: Member): Generator<string> {
    for (const m of this.seats) if (m && m !== but) yield m.name;
  }
  info(you: number): RoomInfo {
    const seats = this.seats.map((m, i): SeatInfo => ({
      name: this.phase === 'partie' ? this.names[i]! : m?.name ?? castById(this.bots[i]!.id).name,
      look: m?.look ?? this.bots[i]!, who: m ? (m.peer ? 'humain' : 'absent') : 'bot', ready: m?.ready ?? true, host: m !== null && m === this.host,
    }));
    return { code: this.code, phase: this.phase, options: this.options, seats, you };
  }
  private broadcastRoom(but?: Member): void {
    this.seats.forEach((m, i) => { if (m && m !== but) m.peer?.send({ t: 'salon', room: this.info(i) }); });
  }
  private clearSeatTimer(m: Member): void {
    const t = this.seatTimers.get(m);
    if (t) clearTimeout(t);
    this.seatTimers.delete(m);
  }
}
