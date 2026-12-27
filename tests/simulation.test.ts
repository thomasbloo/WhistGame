import { describe, expect, it } from 'vitest';
import {
  applyAction, createMatch, maxHandSize, projectView, type BotLevel, type MatchState, type RoundMode,
} from '../src/engine';
import { botAction, config } from './helpers';

const LEVELS: BotLevel[] = ['facile', 'intermediaire', 'difficile'];

function checkInvariants(s: MatchState): void {
  const { deal } = s;
  const all = [
    ...deal.hands.flat(), ...deal.stock, ...(deal.turnUp === null ? [] : [deal.turnUp]),
    ...deal.trick.map((t) => t.card), ...deal.tricks.flatMap((t) => t.cards.map((c) => c.card)),
  ];
  expect(all).toHaveLength(52);
  expect(new Set(all).size).toBe(52);
  expect(deal.won.reduce((a, b) => a + b, 0)).toBe(deal.tricks.length);
  if (deal.bids.every((b) => b !== null)) {
    expect(deal.bids.reduce<number>((a, b) => a + b!, 0)).not.toBe(deal.size);
  }
}

function playMatch(state: MatchState, seed: number, reload: boolean): MatchState {
  let guard = 0;
  while (state.phase !== 'matchEnd') {
    if (++guard > 3000) throw new Error('La partie ne se termine pas');
    if (reload && state.deal.trick.length === 2) state = JSON.parse(JSON.stringify(state));
    const action = botAction(state, seed * 7919 + guard);
    const before = state.revision;
    state = applyAction(state, action, before).state;
    expect(() => applyAction(state, action, before)).toThrow(); // action dupliquée
    if (state.deal.trick.length === 0) checkInvariants(state);
  }
  return state;
}

describe('parties complètes simulées', () => {
  it('termine 120 parties reproductibles sur tous les effectifs, modes et niveaux', () => {
    let n = 0;
    for (const players of [3, 4, 5, 6]) {
      for (const mode of ['montee', 'aller-retour'] as RoundMode[]) {
        for (let i = 0; i < 15; i++) {
          const levels = i % 5 === 4 ? LEVELS : [LEVELS[i % 2]!];
          const max = i % 5 === 4 ? Math.min(5, maxHandSize(players)) : i < 2 ? maxHandSize(players) : 1 + (i % maxHandSize(players));
          const seed = 1000 * players + 100 * (mode === 'montee' ? 0 : 1) + i;
          const cfg = config(players, max, mode, i % 3 === 0 ? 'premiere' : 'toujours', levels);
          const end = playMatch(createMatch(cfg, { seed }).state, seed, i % 2 === 0);
          expect(end.history).toHaveLength(end.sequence.length);
          for (const h of end.history) expect(h.won.reduce((a, b) => a + b, 0)).toBe(h.size);
          expect(end.scores).toEqual(end.history.at(-1)!.totals);
          n++;
        }
      }
    }
    expect(n).toBe(120);
  });

  it('gère l’enchère à 13 cartes avec des bots difficiles', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const { state } = createMatch(config(4, 13, 'montee', 'toujours', ['difficile']), { seed, startAt: 12 });
      expect(playMatch(state, seed, true).history).toHaveLength(1);
    }
  });

  it('même graine, même partie', () => {
    const go = () => playMatch(createMatch(config(4, 5, 'aller-retour', 'toujours', LEVELS), { seed: 42 }).state, 42, false);
    expect(go()).toEqual(go());
  });

  it('les niveaux sont réellement distincts', () => {
    const totals: Record<BotLevel, number> = { facile: 0, intermediaire: 0, difficile: 0 };
    for (let seed = 1; seed <= 24; seed++) {
      const end = playMatch(createMatch(config(3, 8, 'montee', 'toujours', LEVELS), { seed }).state, seed, false);
      LEVELS.forEach((l, i) => (totals[l] += end.scores[i]!));
    }
    console.info('Scores moyens par niveau :', Object.fromEntries(LEVELS.map((l) => [l, (totals[l] / 24).toFixed(1)])));
    expect(totals.intermediaire).toBeGreaterThan(totals.facile);
    expect(totals.difficile).toBeGreaterThan(totals.intermediaire);
  });

  it('une décision difficile reste brève', () => {
    const { state } = createMatch(config(4, 13, 'montee', 'toujours', ['difficile']), { seed: 2, startAt: 12 });
    const t = performance.now();
    botAction(state, 1);
    expect(performance.now() - t).toBeLessThan(1500);
    expect(projectView(state, 0).legal.type).toBeDefined();
  });
});
