import type { Brain } from '../bots/brain';
import {
  RuleError, applyAction, createMatch, projectEvent, projectView, randomSeed,
  type Action, type MatchConfig, type MatchOptions, type MatchState, type SeatEvent, type SeatView,
} from '../engine';
import type { Director } from '../scene/director';
import type { Stage } from '../scene/stage';

export const LOCAL = 0;

export interface MatchHooks {
  /** Nouvelle vue à afficher ; `settled` est faux tant que des animations sont en cours. */
  view(view: SeatView, settled: boolean): void;
  event(event: SeatEvent, view: SeatView): void;
  /** Bilan entre deux donnes : la promesse se résout quand le joueur continue. */
  dealEnd(view: SeatView): Promise<void>;
  matchEnd(view: SeatView): void;
  refused(message: string): void;
  save(state: MatchState): void;
}

/** Ce que l'interface attend d'une partie, seule contre les bots ou entre amis. */
export interface Match {
  readonly running: boolean;
  readonly settled: boolean;
  readonly view: SeatView | null;
  submit(action: Action): boolean;
  stop(): void;
}

/**
 * Raconte un coup déjà validé. `alive` devient faux quand la partie est quittée : la suite est abandonnée.
 */
export async function narrate(
  stage: Stage, director: Director, hooks: Pick<MatchHooks, 'view' | 'event'>, events: SeatEvent[], old: SeatView | null, final: SeatView, alive: () => boolean,
): Promise<void> {
  // Tant que le pli n'est pas ramassé, l'affichage garde les anciens compteurs.
  const played = events[0]?.type === 'cardPlayed' ? events[0] : null;
  if (played && old && events.length > 1) {
    const mid = structuredClone(old);
    mid.trick.push({ seat: played.seat, card: played.card });
    mid.counts[played.seat]!--;
    const h = mid.hands[played.seat];
    if (h) mid.hands[played.seat] = h.filter((c) => c !== played.card);
    mid.legal = { type: 'none' };
    mid.active = -1;
    hooks.view(mid, false);
  } else hooks.view(final, false);
  for (const e of events) {
    if (!alive()) return;
    if (e.type === 'trickWon') hooks.view(final, false);
    if (e.type === 'dealStarted') stage.rig.blind = e.blind;
    hooks.event(e, final);
    try {
      await director.play(e);
    } catch (err) {
      if (!alive()) return;
      console.warn('Mise en scène interrompue, table replacée.', err);
      director.sync(final);
      break;
    }
  }
}

/**
 * Conduit une partie. Le moteur valide d'abord, la sauvegarde suit, puis la scène
 * raconte : couper une animation ne peut ni bloquer la partie ni recompter un score.
 */
export class MatchController implements Match {
  private token = 0;
  private state: MatchState | null = null;
  private human: ((a: Action) => void) | null = null;
  private pendingContinue: (() => void) | null = null;
  settled = false;

  constructor(
    private readonly stage: Stage, private readonly director: Director, private readonly brain: Brain,
    private readonly hooks: MatchHooks, private readonly demo = false,
  ) {}

  get running(): boolean {
    return this.state !== null;
  }
  get view(): SeatView | null {
    return this.state ? projectView(this.state, LOCAL) : null;
  }
  get config(): MatchConfig | null {
    return this.state?.config ?? null;
  }

  /** Interrompt tout : anciennes animations, réflexions et attentes deviennent sans effet. */
  stop(): void {
    this.token++;
    this.state = null;
    this.human = null;
    this.pendingContinue?.();
    this.pendingContinue = null;
    this.director.cancel();
  }

  async start(config: MatchConfig, opts: Partial<MatchOptions> = {}): Promise<void> {
    this.stop();
    const token = this.token;
    const { state, events } = createMatch(config, { seed: randomSeed(), ...opts });
    this.state = state;
    if (!this.demo) this.hooks.save(state);
    this.stage.rig.blind = state.deal.blind;
    await this.narrate(events.map((e) => projectEvent(e, LOCAL)), null, token);
    if (token === this.token) void this.loop(token);
  }

  /** Reprend une partie enregistrée, sans rejouer aucune action. */
  resume(state: MatchState): void {
    this.stop();
    this.state = state;
    const view = projectView(state, LOCAL);
    this.stage.rig.blind = view.blind;
    this.director.sync(view);
    this.hooks.view(view, true);
    void this.loop(this.token);
  }

  submit(action: Action): boolean {
    if (!this.human) return false;
    const h = this.human;
    this.human = null;
    h(action);
    return true;
  }

  private async loop(token: number): Promise<void> {
    while (token === this.token && this.state) {
      const s = this.state;
      const view = projectView(s, LOCAL);
      this.settled = true;
      if (s.phase === 'matchEnd') {
        this.director.spotlight(null, false);
        this.hooks.matchEnd(view);
        return;
      }
      if (s.phase === 'dealEnd') {
        this.director.spotlight(null, false);
        const go = this.hooks.dealEnd(view);
        await Promise.race([go, new Promise<void>((r) => { this.pendingContinue = r; })]);
        this.pendingContinue = null;
        if (token !== this.token) return;
        await this.commit({ type: 'nextDeal' }, token);
        continue;
      }
      const seat = s.deal.active;
      const mine = seat === LOCAL && !this.demo;
      this.director.spotlight(seat, !mine);
      this.hooks.view(view, true);
      let action: Action;
      if (mine) {
        action = await new Promise<Action>((resolve) => { this.human = resolve; });
      } else {
        // La réflexion et le rythme de la mise en scène sont indépendants.
        const own = projectView(s, seat);
        const [a] = await Promise.all([this.brain.ask(own, s.config.players[seat]!.level), this.stage.tweens.wait(this.pause(s))]);
        action = a;
      }
      if (token !== this.token) return;
      this.director.relax(seat);
      await this.commit(action, token);
    }
  }

  private pause(s: MatchState): number {
    const r = Math.random();
    if (s.phase === 'auction') return 1.0 + r * 0.9;
    if (s.phase === 'bidding') return 0.6 + r * 0.7;
    return s.deal.trick.length === 0 ? 0.6 + r * 0.6 : 0.35 + r * 0.55;
  }

  private async commit(action: Action, token: number): Promise<void> {
    const before = this.state!;
    let result;
    try {
      result = applyAction(before, action, before.revision);
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      this.hooks.refused(e.message);
      return;
    }
    this.state = result.state;
    if (!this.demo) this.hooks.save(result.state);
    await this.narrate(result.events.map((e) => projectEvent(e, LOCAL)), projectView(before, LOCAL), token);
  }

  private async narrate(events: SeatEvent[], old: SeatView | null, token: number): Promise<void> {
    this.settled = false;
    await narrate(this.stage, this.director, this.hooks, events, old, projectView(this.state!, LOCAL), () => token === this.token);
  }
}
