import {
  applyAction, createMatch, parseCard, projectView, type Action, type BotLevel, type Card, type ForeheadMode,
  type GameEvent, type MatchConfig, type MatchState, type RoundMode, type Suit,
} from '../src/engine';
import { decide } from '../src/bots/bot';

export const cards = (text: string): Card[] => text.split(/\s+/).filter(Boolean).map(parseCard);

export function config(
  players: number, maxHand: number, mode: RoundMode = 'montee', forehead: ForeheadMode = 'toujours',
  levels: BotLevel[] = ['facile'],
): MatchConfig {
  return {
    players: Array.from({ length: players }, (_, i) => ({
      name: `J${i}`, kind: 'bot' as const, level: levels[i % levels.length]!,
    })),
    maxHand, mode, forehead,
  };
}

/** Place des mains choisies dans un état « jeu » ou « annonces » pour tester un cas précis. */
export function rig(
  hands: string[], opts: { trump: Suit | null; leader?: number; bids?: number[] },
): MatchState {
  const p = hands.length;
  const parsed = hands.map(cards);
  const n = parsed[0]!.length;
  const { state } = createMatch(config(p, n, 'montee', 'desactivee'), { seed: 1, startAt: n - 1, firstDealer: 0 });
  const leader = opts.leader ?? 0;
  state.deal.hands = parsed;
  state.deal.trump = opts.trump;
  state.deal.auction = null;
  state.deal.leader = leader;
  state.deal.active = leader;
  state.deal.bids = opts.bids ?? new Array(p).fill(0);
  state.phase = 'playing';
  return state;
}

export function run(state: MatchState, actions: Action[]): { state: MatchState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  for (const a of actions) {
    const t = applyAction(state, a);
    state = t.state;
    events.push(...t.events);
  }
  return { state, events };
}

export function botAction(state: MatchState, seed: number): Action {
  if (state.phase === 'dealEnd') return { type: 'nextDeal' };
  const seat = state.deal.active;
  return decide(projectView(state, seat), state.config.players[seat]!.level, seed);
}
