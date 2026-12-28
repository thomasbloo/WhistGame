import { PROTOCOL, readClientMessage, type ClientMessage, type ServerMessage } from '../src/net/protocol';
import { newCode } from './names';
import { PACE, Refusal, Room, type Pace, type Peer } from './room';

export interface Limits {
  rooms: number;
  /** Messages par seconde en régime, et réserve en rafale. */
  rate: number;
  burst: number;
  /** Codes erronés tolérés par connexion. */
  misses: number;
}
export const LIMITS: Limits = { rooms: 200, rate: 25, burst: 60, misses: 6 };

/** Toutes les tables du serveur. Aucune ne connaît les autres. */
export class Hub {
  readonly rooms = new Map<string, Room>();
  readonly pace: Pace;
  readonly limits: Limits;

  constructor(o: { pace?: Partial<Pace>; limits?: Partial<Limits> } = {}) {
    this.pace = { ...PACE, ...o.pace };
    this.limits = { ...LIMITS, ...o.limits };
  }

  connect(send: (m: ServerMessage) => void, close: () => void): Session {
    return new Session(this, send, close);
  }
  open(options: ConstructorParameters<typeof Room>[1]): Room {
    if (this.rooms.size >= this.limits.rooms) throw new Refusal('limite', 'Le serveur est complet pour le moment. Réessaie plus tard.', true);
    let code = newCode();
    while (this.rooms.has(code)) code = newCode();
    const room = new Room(code, options, this.pace, (r) => this.rooms.delete(r.code));
    this.rooms.set(code, room);
    return room;
  }
  shutdown(): void {
    for (const r of [...this.rooms.values()]) r.close('arret');
  }
}

/** Une connexion : cadence, lecture stricte des messages, puis aiguillage vers sa table. */
export class Session implements Peer {
  private room: Room | null = null;
  private tokens: number;
  private refilled = Date.now();
  private misses = 0;
  private warned = 0;
  private over = false;

  constructor(private readonly hub: Hub, readonly send: (m: ServerMessage) => void, private readonly hangUp: () => void) {
    this.tokens = hub.limits.burst;
  }

  close(): void {
    this.over = true;
    this.room = null;
    this.hangUp();
  }
  /** Le lien réseau est tombé. */
  lost(): void {
    this.over = true;
    this.room?.drop(this);
    this.room = null;
  }

  receive(text: string): void {
    if (this.over) return;
    const now = Date.now(), { rate, burst } = this.hub.limits;
    this.tokens = Math.min(burst, this.tokens + ((now - this.refilled) / 1000) * rate);
    this.refilled = now;
    if (this.tokens < 1) {
      // Un client qui insiste malgré tout est déconnecté.
      if (++this.warned > burst * 4) this.close();
      // Une action écartée reçoit toujours sa réponse : le joueur peut la refaire.
      else if (text.startsWith('{"t":"action"')) this.send({ t: 'refus', code: 'cadence', message: 'Trop vite ! Réessaie.', fatal: false });
      return;
    }
    this.tokens--;
    try {
      const m = readClientMessage(text);
      if (!m) throw new Refusal('message', 'Message illisible.');
      this.route(m);
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      this.send({ t: 'refus', code: e.code, message: e.message, fatal: e.fatal });
      if (e.fatal && !this.room && this.misses >= this.hub.limits.misses) this.close();
    }
  }

  private find(code: string): Room {
    const r = this.hub.rooms.get(code);
    if (r) return r;
    // Freine la recherche de codes au hasard.
    this.misses++;
    throw new Refusal('inconnu', 'Aucune table ne porte ce code. Vérifie-le, ou demande une nouvelle invitation.', true);
  }

  private route(m: ClientMessage): void {
    if (m.t === 'ping') return this.send({ t: 'pong' });
    if (m.t === 'creer' || m.t === 'rejoindre' || m.t === 'revenir') {
      if (m.v !== PROTOCOL) throw new Refusal('version', 'Le jeu a été mis à jour. Recharge la page.', true);
      if (this.room) throw new Refusal('phase', 'Tu es déjà à une table.');
      if (m.t === 'creer') {
        const room = this.hub.open(m.options);
        room.join(m.name, m.look, this);
        this.room = room;
        return;
      }
      const room = this.find(m.code);
      if (m.t === 'rejoindre') room.join(m.name, m.look, this);
      else {
        try {
          room.resume(m.token, this);
        } catch (e) {
          this.misses++;
          throw e;
        }
      }
      this.room = room;
      return;
    }
    const room = this.room;
    if (!room) throw new Refusal('phase', 'Rejoins d’abord une table.');
    switch (m.t) {
      case 'profil': return room.profile(this, m.name, m.look);
      case 'siege': return room.takeSeat(this, m.seat);
      case 'pret': return room.ready(this, m.ready);
      case 'options': return room.setOptions(this, m.options);
      case 'lancer': return room.launch(this);
      case 'action': return room.play(this, m.revision, m.move);
      case 'vu': return room.shown(this, m.revision);
      case 'suite': return room.next(this, m.revision);
      case 'revanche': return room.rematch(this);
      case 'salon': return room.backToLobby(this);
      case 'decor': return room.decor(this, m.d);
      case 'quitter':
        this.room = null;
        return room.leave(this);
    }
  }
}
