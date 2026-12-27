import { describe, expect, it } from 'vitest';
import { applyAction, createMatch, projectEvent, projectView, type BotLevel, type MatchState } from '../src/engine';
import { decide } from '../src/bots/bot';
import { config } from './helpers';

const LEVELS: BotLevel[] = ['facile', 'intermediaire', 'difficile'];

describe('confidentialité par siège', () => {
  it('carte sur le front : échanger la carte cachée avec le talon ne change rien pour son propriétaire', () => {
    for (let seed = 1; seed <= 25; seed++) {
      let state = createMatch(config(4, 3), { seed }).state;
      for (let turn = 0; turn < 8 && state.deal.index === 0 && state.phase !== 'dealEnd'; turn++) {
        const seat = state.deal.active;
        if (state.deal.hands[seat]!.length === 1) {
          const swapped: MatchState = structuredClone(state);
          const own = swapped.deal.hands[seat]![0]!;
          swapped.deal.hands[seat]![0] = swapped.deal.stock[seed % swapped.deal.stock.length]!;
          swapped.deal.stock[seed % swapped.deal.stock.length] = own;
          expect(projectView(swapped, seat)).toEqual(projectView(state, seat));
          for (const level of LEVELS) {
            expect(decide(projectView(swapped, seat), level, seed)).toEqual(decide(projectView(state, seat), level, seed));
          }
          expect(projectView(state, seat).hands[seat]).toBeNull();
          expect(JSON.stringify(projectView(state, seat).legal)).not.toContain('card');
        }
        state = applyAction(state, decide(projectView(state, seat), 'intermediaire', seed)).state;
      }
    }
  });

  it('jeu ordinaire : échanger deux mains adverses reste invisible', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let state = createMatch(config(4, 6, 'montee', 'toujours'), { seed, startAt: 5 }).state;
      while (state.phase === 'bidding') {
        state = applyAction(state, decide(projectView(state, state.deal.active), 'intermediaire', seed)).state;
      }
      const seat = state.deal.active;
      const swapped = structuredClone(state);
      const [a, b] = [(seat + 1) % 4, (seat + 2) % 4];
      [swapped.deal.hands[a], swapped.deal.hands[b]] = [swapped.deal.hands[b]!, swapped.deal.hands[a]!];
      swapped.deal.stock.reverse();
      swapped.rng = 12345;
      expect(projectView(swapped, seat)).toEqual(projectView(state, seat));
      for (const level of LEVELS) {
        expect(decide(projectView(swapped, seat), level, 7)).toEqual(decide(projectView(state, seat), level, 7));
      }
    }
  });

  it('la distribution projetée masque ce que le siège ne doit pas voir', () => {
    const blind = createMatch(config(4, 3), { seed: 4 });
    const e = projectEvent(blind.events[0]!, 1);
    if (e.type !== 'dealStarted') throw new Error();
    expect(e.hands.map((h) => h === null)).toEqual([false, true, false, false]);
    const normal = createMatch(config(4, 3), { seed: 4, startAt: 1 });
    const f = projectEvent(normal.events[0]!, 1);
    if (f.type !== 'dealStarted') throw new Error();
    expect(f.hands.map((h) => h === null)).toEqual([true, false, true, true]);
  });

  it('la vue ne contient ni talon, ni graine, ni état interne', () => {
    const v = projectView(createMatch(config(4, 5), { seed: 4, startAt: 3 }).state, 0) as unknown as Record<string, unknown>;
    for (const key of ['rng', 'stock', 'deal', 'config', 'seed']) expect(v).not.toHaveProperty(key);
  });
});
