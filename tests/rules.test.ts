import { describe, expect, it } from 'vitest';
import {
  applyAction, createMatch, forbiddenBid, isBlindDeal, maxHandSize, parseCard, roundSequence, scoreDelta, trickWinner,
  winnersOf, CLUBS, DIAMONDS, HEARTS, SPADES, type Action, type MatchState,
} from '../src/engine';
import { cards, config, rig, run } from './helpers';

const throwsCode = (fn: () => unknown, code: string) => {
  try {
    fn();
  } catch (e) {
    expect((e as { code?: string }).code).toBe(code);
    return;
  }
  throw new Error(`Aurait dû être refusé : ${code}`);
};

describe('configuration', () => {
  it('limite le maximum selon le nombre de joueurs', () => {
    expect([3, 4, 5, 6].map(maxHandSize)).toEqual([17, 13, 10, 8]);
    throwsCode(() => createMatch(config(5, 11), { seed: 1 }), 'config');
    throwsCode(() => createMatch(config(2, 3), { seed: 1 }), 'config');
  });
  it('construit les séquences M = 1, 3 et 13', () => {
    expect(roundSequence(1, 'montee')).toEqual([1]);
    expect(roundSequence(1, 'aller-retour')).toEqual([1]);
    expect(roundSequence(3, 'montee')).toEqual([1, 2, 3]);
    expect(roundSequence(3, 'aller-retour')).toEqual([1, 2, 3, 2, 1]);
    const full = roundSequence(13, 'aller-retour');
    expect(full).toHaveLength(25);
    expect(full.reduce((a, b) => a + b, 0)).toBe(169);
    expect(full.filter((n) => n * 4 === 52)).toHaveLength(1);
    expect(full.filter((n, i) => isBlindDeal(n, i, 'toujours'))).toHaveLength(2);
    expect(full.filter((n, i) => isBlindDeal(n, i, 'premiere'))).toHaveLength(1);
    expect(full.filter((n, i) => isBlindDeal(n, i, 'desactivee'))).toHaveLength(0);
  });
  it('retourne une carte tant que le paquet n’est pas épuisé', () => {
    const twelve = createMatch(config(4, 12), { seed: 3, startAt: 11 }).state;
    expect(twelve.deal.turnUp).not.toBeNull();
    expect(twelve.deal.auction).toBeNull();
    const seventeen = createMatch(config(3, 17), { seed: 3, startAt: 16 }).state;
    expect(seventeen.deal.turnUp).not.toBeNull();
    expect(seventeen.deal.stock).toHaveLength(0);
    const thirteen = createMatch(config(4, 13), { seed: 3, startAt: 12 }).state;
    expect(thirteen.deal.turnUp).toBeNull();
    expect(thirteen.phase).toBe('auction');
  });
  it('fait tourner le donneur dans le sens horaire', () => {
    let s = createMatch(config(3, 2, 'montee', 'desactivee'), { seed: 5, firstDealer: 2 }).state;
    expect([s.deal.dealer, s.deal.leader]).toEqual([2, 0]);
    s = run(s, [
      { type: 'bid', seat: 0, value: 0 }, { type: 'bid', seat: 1, value: 0 }, { type: 'bid', seat: 2, value: 0 },
    ]).state;
    while (s.phase === 'playing') s = applyAction(s, { type: 'play', seat: s.deal.active, card: s.deal.hands[s.deal.active]![0]! }).state;
    s = applyAction(s, { type: 'nextDeal' }).state;
    expect(s.deal.dealer).toBe(0);
    expect(s.deal.active).toBe(1);
  });
});

describe('annonces', () => {
  it('interdit la valeur qui équilibre la donne', () => {
    expect(forbiddenBid(3, [1, 1])).toBe(1);
    expect(forbiddenBid(3, [3, 0])).toBe(0);
    expect(forbiddenBid(3, [2, 2])).toBeNull();
    const s = createMatch(config(3, 3, 'montee', 'desactivee'), { seed: 1, startAt: 2, firstDealer: 0 }).state;
    // Donneur effectif : siège 2, donc 0 et 1 parlent d'abord.
    const mid = run(s, [{ type: 'bid', seat: 0, value: 1 }, { type: 'bid', seat: 1, value: 1 }]).state;
    throwsCode(() => applyAction(mid, { type: 'bid', seat: 2, value: 1 }), 'annonce-interdite');
    for (const v of [0, 2, 3]) expect(() => applyAction(mid, { type: 'bid', seat: 2, value: v })).not.toThrow();
    throwsCode(() => applyAction(mid, { type: 'bid', seat: 2, value: 4 }), 'valeur');
    throwsCode(() => applyAction(mid, { type: 'bid', seat: 0, value: 0 }), 'tour');
    throwsCode(() => applyAction(mid, { type: 'bid', seat: 2, value: 0 }, 0), 'revision');
  });
  it('permet tout quand la somme dépasse déjà N', () => {
    const s = createMatch(config(3, 3, 'montee', 'desactivee'), { seed: 1, startAt: 2, firstDealer: 0 }).state;
    const mid = run(s, [{ type: 'bid', seat: 0, value: 3 }, { type: 'bid', seat: 1, value: 2 }]).state;
    for (const v of [0, 1, 2, 3]) expect(() => applyAction(mid, { type: 'bid', seat: 2, value: v })).not.toThrow();
  });
});

describe('enchère quand le paquet est épuisé', () => {
  // Sièges : A=0, B=1, C=2, D=3 (donneur).
  const start = (): MatchState => createMatch(config(4, 13), { seed: 9, startAt: 12, firstDealer: 3 }).state;
  const bid = (seat: number, count: number, suit: 0 | 1 | 2 | 3): Action => ({ type: 'auction', seat, proposal: { count, suit } });
  const pass = (seat: number): Action => ({ type: 'auction', seat, proposal: null });

  it('déroule l’exemple de référence', () => {
    const s0 = start();
    expect(s0.deal.dealer).toBe(3);
    const s = run(s0, [bid(0, 6, HEARTS), bid(1, 7, SPADES), bid(2, 8, SPADES), pass(3)]).state;
    expect(s.phase).toBe('bidding');
    expect(s.deal.trump).toBe(SPADES);
    expect(s.deal.bids).toEqual([null, null, 8, null]);
    expect([s.deal.active, s.deal.dealer, s.deal.firstBidder]).toEqual([3, 3, 2]);
    const t = run(s, [{ type: 'bid', seat: 3, value: 2 }, { type: 'bid', seat: 0, value: 1 }]).state;
    throwsCode(() => applyAction(t, { type: 'bid', seat: 1, value: 2 }), 'annonce-interdite');
    const u = applyAction(t, { type: 'bid', seat: 1, value: 0 }).state;
    expect(u.phase).toBe('playing');
    expect(u.deal.active).toBe(2);
  });
  it('refuse égalité, changement de couleur à nombre égal et passe d’ouverture', () => {
    throwsCode(() => applyAction(start(), pass(0)), 'ouverture-obligatoire');
    const s = applyAction(start(), bid(0, 6, HEARTS)).state;
    throwsCode(() => applyAction(s, bid(1, 6, HEARTS)), 'enchere-insuffisante');
    throwsCode(() => applyAction(s, bid(1, 6, SPADES)), 'enchere-insuffisante');
    expect(() => applyAction(s, bid(1, 7, HEARTS))).not.toThrow();
    throwsCode(() => applyAction(s, bid(1, 14, HEARTS)), 'valeur');
  });
  it('conclut immédiatement à N et garde un contrat à zéro si tous passent', () => {
    const max = applyAction(start(), bid(0, 13, CLUBS)).state;
    expect([max.phase, max.deal.trump, max.deal.active]).toEqual(['bidding', CLUBS, 1]);
    const zero = run(start(), [bid(0, 0, DIAMONDS), pass(1), pass(2), pass(3)]).state;
    expect(zero.deal.bids[0]).toBe(0);
    expect(zero.deal.trump).toBe(DIAMONDS);
  });
  it('restreint le dernier annonceur même s’il n’est pas le donneur', () => {
    const s = run(start(), [bid(0, 6, HEARTS), pass(1), pass(2), pass(3), 
      { type: 'bid', seat: 1, value: 3 }, { type: 'bid', seat: 2, value: 2 }]).state;
    expect(s.deal.active).toBe(3);
    throwsCode(() => applyAction(s, { type: 'bid', seat: 3, value: 2 }), 'annonce-interdite');
  });
});

describe('plis', () => {
  const win = (text: string, trump: 0 | 1 | 2 | 3 | null) =>
    trickWinner(cards(text).map((card, seat) => ({ seat, card })), trump).seat;
  it('désigne le bon gagnant', () => {
    expect(win('7H KH 10H', SPADES)).toBe(1);
    expect(win('KH 2S AH', SPADES)).toBe(1);
    expect(win('KH 2S 9S AH', SPADES)).toBe(2);
    expect(win('3D AC AS', HEARTS)).toBe(0); // défausses d'as perdantes
    expect(win('5S AS AH', SPADES)).toBe(1); // entame à l'atout
  });
  it('impose de fournir, même après une coupe, et laisse la coupe facultative', () => {
    const s = rig(['KH 2C', '3S 4C', '5H AS', '6C 7D'], { trump: SPADES });
    const a = applyAction(s, { type: 'play', seat: 0, card: parseCard('KH') }).state;
    expect(() => applyAction(a, { type: 'play', seat: 1, card: parseCard('4C') })).not.toThrow();
    const b = applyAction(a, { type: 'play', seat: 1, card: parseCard('3S') }).state;
    throwsCode(() => applyAction(b, { type: 'play', seat: 2, card: parseCard('AS') }), 'fournir');
    throwsCode(() => applyAction(b, { type: 'play', seat: 2, card: parseCard('2D') }), 'carte-absente');
    const c = run(b, [
      { type: 'play', seat: 2, card: parseCard('5H') }, { type: 'play', seat: 3, card: parseCard('7D') },
    ]);
    expect(c.state.deal.won).toEqual([0, 1, 0, 0]);
    expect(c.state.deal.active).toBe(1); // le gagnant reprend la main
    expect(c.events.filter((e) => e.type === 'trickWon')).toHaveLength(1);
  });
  it('compte une fois chaque pli et score la donne', () => {
    const s = rig(['AH AC', '3H 4C', '5H 6C'], { trump: SPADES, bids: [2, 0, 1] });
    const { state, events } = run(s, (['AH', '3H', '5H', 'AC', '4C', '6C'] as const).map((c, i) => ({
      type: 'play', seat: i % 3, card: parseCard(c),
    })));
    expect(state.deal.won).toEqual([2, 0, 0]);
    expect(state.scores).toEqual([10, 5, -5]);
    expect(events.at(-1)!.type).toBe('matchEnded');
    throwsCode(() => applyAction(state, { type: 'nextDeal' }), 'phase');
  });
});

describe('score', () => {
  it.each([[0, 0, 5], [1, 1, 5], [2, 2, 10], [3, 3, 15], [3, 4, -5], [3, 1, -10], [0, 2, -10], [8, 8, 40]])(
    'annonce %i, réalisé %i → %i', (a, r, d) => expect(scoreDelta(a, r)).toBe(d));
  it('partage la victoire en cas d’égalité', () => expect(winnersOf([5, 10, -5, 10])).toEqual([1, 3]));
});
