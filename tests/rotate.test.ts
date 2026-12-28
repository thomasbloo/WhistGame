import { describe, expect, it } from 'vitest';
import { applyAction, createMatch, projectEvent, projectView, type MatchState, type SeatView } from '../src/engine';
import { cleanCode, cleanName } from '../src/net/protocol';
import { rotateEvent, rotateView, toServer } from '../src/net/rotate';
import { botAction, config } from './helpers';

/** Remplace chaque siège par le nom de son occupant : deux vues équivalentes deviennent égales. */
function byName(v: SeatView): unknown {
  const n = (i: number) => (i < 0 ? null : v.players[i]!.name), map = <T>(l: T[]) => Object.fromEntries(l.map((x, i) => [n(i), x]));
  return {
    ...v, seat: n(v.seat), dealer: n(v.dealer), firstBidder: n(v.firstBidder), leader: n(v.leader), active: n(v.active), players: v.players.map((p) => p.name).sort(),
    hands: map(v.hands), counts: map(v.counts), bids: map(v.bids), won: map(v.won), scores: map(v.scores), auction: JSON.stringify(v.auction, (k, x) => (k === 'seat' ? n(x as number) : x)),
    trick: v.trick.map((c) => [n(c.seat), c.card]), tricks: v.tricks.map((t) => [n(t.leader), n(t.winner), t.cards.map((c) => [n(c.seat), c.card])]),
    history: v.history.map((h) => [n(h.dealer), map(h.bids), map(h.won), map(h.deltas), map(h.totals)]),
  };
}

describe('rotation des sièges', () => {
  it('place le joueur local au siège 0 sans rien changer au contenu', () => {
    for (const [players, max] of [[3, 4], [4, 13], [6, 3]] as const) {
      let state: MatchState = createMatch(config(players, max, 'aller-retour'), { seed: 11, startAt: Math.max(0, max - 2) }).state;
      for (let step = 0; step < 220 && state.phase !== 'matchEnd'; step++) {
        const t = applyAction(state, botAction(state, step));
        for (let seat = 0; seat < players; seat++) {
          const v = projectView(t.state, seat), r = rotateView(v);
          expect(r.seat).toBe(0);
          expect(byName(r)).toEqual(byName(v));
          for (const e of t.events) {
            const p = projectEvent(e, seat), q = rotateEvent(p, seat, players);
            if ('seat' in p && 'seat' in q) expect(toServer(q.seat, seat, players)).toBe(p.seat);
            if (q.type === 'matchEnded') for (const w of q.winners) expect(q.scores[w]).toBe(Math.max(...q.scores));
          }
        }
        state = t.state;
      }
    }
  });
});

describe('textes reçus', () => {
  it('nettoie pseudonymes et codes', () => {
    expect(cleanName('  Léa \n la   grande ')).toBe('Léa la grande');
    expect(cleanName('a\u202Eb\u0000c')).toBe('abc');
    expect(cleanName('x'.repeat(50))).toHaveLength(16);
    expect(cleanName(' \u200B ')).toBeNull();
    expect(cleanName(12)).toBeNull();
    expect(cleanCode('ab-c d2')).toBe('ABCD2');
    expect(cleanCode('ABCD0')).toBeNull();
  });
});
