import type { Action, SeatEvent, SeatView } from '../engine';
import type { ClientMessage, Move } from '../net/protocol';
import { rotateEvent, rotateView } from '../net/rotate';
import type { Director } from '../scene/director';
import type { Stage } from '../scene/stage';
import { LOCAL, narrate, type Match, type MatchHooks } from './match';

interface Turn {
  view: SeatView;
  events: SeatEvent[];
}
/** Au-delà de ce retard (onglet endormi), la table est replacée au lieu de tout rejouer. */
const LATE = 4;

/**
 * Partie entre amis. Le serveur décide de tout : ce contrôleur montre les coups dans l'ordre reçu,
 * signale quand ils ont été vus, et n'envoie que des demandes que le serveur peut refuser.
 */
export class OnlineMatch implements Match {
  settled = false;
  private token = 0;
  private queue: Turn[] = [];
  private shown: SeatView | null = null;
  private busy = false;
  private asked = false;

  constructor(
    private readonly stage: Stage, private readonly director: Director, private readonly hooks: Omit<MatchHooks, 'save'>,
    private readonly send: (m: ClientMessage) => boolean, private readonly ready: () => Promise<void>,
  ) {}

  get running(): boolean {
    return this.shown !== null || this.queue.length > 0;
  }
  get view(): SeatView | null {
    return this.shown;
  }

  stop(): void {
    this.token++;
    this.queue = [];
    this.shown = null;
    this.busy = this.settled = this.asked = false;
    this.director.cancel();
  }

  /** Début de partie, ou retour à sa place : dans ce second cas, aucun événement n'est rejoué. */
  begin(view: SeatView, events: SeatEvent[]): void {
    this.stop();
    if (events.length) return this.push(view, events);
    const v = this.local(view), token = this.token;
    this.shown = v;
    void this.ready().then(() => {
      if (token !== this.token || this.busy) return;
      this.place(v);
      this.send({ t: 'vu', revision: v.revision });
      this.idle();
    });
  }
  push(view: SeatView, events: SeatEvent[]): void {
    const n = view.players.length;
    this.queue.push({ view: this.local(view), events: events.map((e) => rotateEvent(e, view.seat, n)) });
    void this.pump();
  }
  private local(view: SeatView): SeatView {
    const v = rotateView(view);
    v.players[LOCAL] = { ...v.players[LOCAL]!, name: 'Toi' };
    return v;
  }
  private place(v: SeatView): void {
    this.stage.rig.blind = v.blind && v.phase !== 'dealEnd' && v.phase !== 'matchEnd';
    this.director.sync(v);
    this.hooks.view(v, false);
  }

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.settled = this.asked = false;
    const token = this.token;
    await this.ready();
    while (token === this.token && this.queue.length) {
      if (this.queue.length > LATE) {
        this.shown = this.queue.at(-1)!.view;
        this.queue = [];
        this.place(this.shown);
      } else {
        const { view, events } = this.queue.shift()!, old = this.shown;
        if (old && old.active >= 0) this.director.relax(old.active);
        await narrate(this.stage, this.director, this.hooks, events, old, view, () => token === this.token);
        if (token !== this.token) return;
        this.shown = view;
      }
      this.send({ t: 'vu', revision: this.shown.revision });
    }
    if (token !== this.token) return;
    this.busy = false;
    this.idle();
  }

  /** Tout a été montré : à quelqu'un d'agir. */
  private idle(): void {
    const v = this.shown!, token = this.token;
    this.settled = true;
    if (v.phase === 'matchEnd') {
      this.director.spotlight(null, false);
      return this.hooks.matchEnd(v);
    }
    if (v.phase === 'dealEnd') {
      this.director.spotlight(null, false);
      void this.hooks.dealEnd(v).then(() => { if (token === this.token && this.shown === v) this.send({ t: 'suite', revision: v.revision }); });
      return;
    }
    this.director.spotlight(v.active, v.active !== LOCAL);
    this.hooks.view(v, true);
  }

  submit(action: Action): boolean {
    const v = this.shown;
    if (!v || !this.settled || this.asked || v.legal.type === 'none' || action.type === 'nextDeal') return false;
    const { seat: _, ...move } = action;
    if (!this.send({ t: 'action', revision: v.revision, move: move as Move })) {
      this.hooks.refused('Connexion perdue. Je te ramène à la table…');
      return false;
    }
    this.asked = true;
    return true;
  }
  /** Le serveur a refusé : la main revient au joueur avec l'explication. */
  refused(message: string): void {
    if (!this.asked) return;
    this.asked = false;
    this.hooks.refused(message);
    if (this.shown && this.settled) this.hooks.view(this.shown, true);
  }
}
