import { DECK_SIZE, SUITS, rankOf, suitOf, type Card, type Suit } from '../engine/cards';
import type { Action } from '../engine/game';
import { Rng } from '../engine/rng';
import { beats, type BotLevel } from '../engine/rules';
import type { SeatView } from '../engine/view';
import { estimateTricks, gatherKnowledge, sampleHands, type Knowledge } from './knowledge';
import { policyCard, rollout } from './simulate';

/** Budgets fixes en nombre de simulations : décisions bornées et reproductibles. */
const BUDGET = { bidSamples: 26, auctionSamples: 14, playRollouts: 260, playSamplesMax: 60 } as const;

export type BotAction = Exclude<Action, { type: 'nextDeal' }>;

/**
 * Décision d'un bot. Il ne reçoit que la vue de son siège et une graine de hasard
 * propre, sans rapport avec celle du mélange.
 */
export function decide(view: SeatView, level: BotLevel, seed: number): BotAction {
  const rng = new Rng(seed);
  const seat = view.seat;
  const legal = view.legal;
  switch (legal.type) {
    case 'playBlind':
      return { type: 'playBlind', seat };
    case 'bid': {
      const wish = view.blind ? blindBid(view, level, rng) : bidWish(view, level, rng);
      return { type: 'bid', seat, value: closestLegal(wish, view.size, legal.forbidden) };
    }
    case 'auction':
      return { type: 'auction', seat, proposal: auctionChoice(view, level, rng, legal.min, legal.canPass) };
    case 'play':
      return { type: 'play', seat, card: playChoice(view, level, rng, legal.cards) };
    default:
      throw new Error('Ce bot n’a rien à faire maintenant.');
  }
}

function closestLegal(wish: number, size: number, forbidden: number | null): number {
  let best = -1;
  let bestD = Infinity;
  for (let v = 0; v <= size; v++) {
    if (v === forbidden) continue;
    const d = Math.abs(v - wish);
    if (d < bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

// ————————————————————————————————————————————— Carte sur le front

/** Le siège `seat` gagnerait-il avec cette carte, les autres étant connues ? */
function winsSingle(cards: (Card | null)[], seat: number, own: Card, leader: number, trump: Suit | null): boolean {
  const p = cards.length;
  let bestSeat = leader;
  let best = leader === seat ? own : cards[leader]!;
  for (let k = 1; k < p; k++) {
    const s = (leader + k) % p;
    const c = s === seat ? own : cards[s]!;
    if (beats(c, best, trump)) {
      best = c;
      bestSeat = s;
    }
  }
  return bestSeat === seat;
}

function blindBid(view: SeatView, level: BotLevel, rng: Rng): number {
  const cards = view.hands.map((h) => h?.[0] ?? null);
  const seen = new Set<Card>(cards.filter((c): c is Card => c !== null));
  if (view.turnUp !== null) seen.add(view.turnUp);
  let win = 0;
  let total = 0;
  for (let own = 0; own < DECK_SIZE; own++) {
    if (seen.has(own)) continue;
    const w = level === 'difficile' ? bidLikelihood(view, cards, own) : 1;
    total += w;
    if (winsSingle(cards, view.seat, own, view.leader, view.trump)) win += w;
  }
  let chance = win / total;
  if (level === 'facile') chance += rng.range(-0.3, 0.3);
  return chance > 0.5 ? 1 : 0;
}

/** Les annonces déjà faites trahissent un peu ma carte : ceux qui la voient en ont tenu compte. */
function bidLikelihood(view: SeatView, cards: (Card | null)[], own: Card): number {
  let w = 1;
  for (let s = 0; s < cards.length; s++) {
    const bid = view.bids[s];
    if (s === view.seat || bid === null || bid === undefined) continue;
    const seenBy = cards.map((c, i) => (i === s ? null : i === view.seat ? own : c));
    const known = new Set(seenBy);
    let win = 0;
    let n = 0;
    for (let c = 0; c < DECK_SIZE; c++) {
      if (known.has(c) || c === view.turnUp) continue;
      n++;
      if (winsSingle(seenBy, s, c, view.leader, view.trump)) win++;
    }
    const wouldBid = win / n > 0.5 ? 1 : 0;
    w *= wouldBid === bid ? 0.8 : 0.2;
  }
  return w;
}

// ————————————————————————————————————————————— Annonces

function bidWish(view: SeatView, level: BotLevel, rng: Rng): number {
  const hand = view.hands[view.seat]!;
  const p = view.players.length;
  const k = gatherKnowledge(view);
  const est = estimateTricks(hand, view.trump, p, k.unseen.length, view.leader === view.seat);
  if (level === 'facile') return Math.max(0, est + rng.range(-1.3, 1.3) * Math.min(1, view.size / 3));
  if (level === 'intermediaire') {
    // Table ambitieuse : on tempère ; table timide : il restera des plis à prendre.
    const others = view.bids.filter((b): b is number => b !== null);
    const said = others.reduce((a, b) => a + b, 0);
    const fair = (view.size / p) * others.length;
    return est + Math.max(-0.4, Math.min(0.4, (fair - said) * 0.12));
  }
  const forbidden = view.legal.type === 'bid' ? view.legal.forbidden : null;
  return bestContract(view, k, view.trump, view.leader, est, BUDGET.bidSamples, rng, forbidden).bid;
}

/** Évalue par simulation l'annonce au meilleur score attendu selon le vrai barème. */
function bestContract(
  view: SeatView, k: Knowledge, trump: Suit | null, leader: number, est: number, samples: number, rng: Rng,
  forbidden: number | null, atLeast = 0,
): { bid: number; value: number } {
  const n = view.size;
  const me = view.seat;
  const center = Math.round(est);
  const candidates: number[] = [];
  for (let b = Math.max(atLeast, center - 2); b <= Math.min(n, Math.max(atLeast, center + 2)); b++) {
    if (b !== forbidden) candidates.push(b);
  }
  if (candidates.length === 0) return { bid: closestLegal(est, n, forbidden), value: -Infinity };
  const totals = candidates.map(() => 0);
  const p = view.players.length;
  for (let i = 0; i < samples; i++) {
    const hands = sampleHands(view, k, rng);
    const bids = hands.map((h, s) => view.bids[s] ?? Math.round(estimateTricks(h, trump, p, k.unseen.length, s === leader)));
    candidates.forEach((b, j) => {
      const simBids = [...bids];
      simBids[me] = b;
      totals[j]! += rollout(
        { hands: hands.map((h) => [...h]), trump, bids: simBids, won: view.players.map(() => 0), leader, trick: [] }, me,
      );
    });
  }
  let best = 0;
  for (let j = 1; j < candidates.length; j++) if (totals[j]! > totals[best]!) best = j;
  return { bid: candidates[best]!, value: totals[best]! / samples };
}

// ————————————————————————————————————————————— Enchère d'atout

function auctionChoice(view: SeatView, level: BotLevel, rng: Rng, min: number, canPass: boolean) {
  const hand = view.hands[view.seat]!;
  const p = view.players.length;
  const k = gatherKnowledge(view);
  const estimates = SUITS.map((s) => ({
    suit: s,
    est: estimateTricks(hand, s, p, k.unseen.length, true) + (level === 'facile' ? rng.range(-1.5, 1.5) : 0),
  })).sort((a, b) => b.est - a.est);

  if (level !== 'difficile') {
    const top = estimates[0]!;
    const count = Math.max(0, Math.min(view.size, Math.round(top.est)));
    const tolerance = level === 'facile' ? 1 : 0;
    if (count + tolerance >= min) return { suit: top.suit, count: Math.max(min, count) };
    return canPass ? null : { suit: top.suit, count: min };
  }

  let best: { suit: Suit; count: number; value: number } | null = null;
  for (const { suit, est } of estimates.slice(0, 3)) {
    const r = bestContract(view, k, suit, view.seat, est, BUDGET.auctionSamples, rng, null, min);
    if (!best || r.value > best.value) best = { suit, count: r.bid, value: r.value };
  }
  if (!canPass) return { suit: best!.suit, count: best!.count };
  const current = view.auction!.best!;
  const estPass = estimateTricks(hand, current.suit, p, k.unseen.length, false);
  const passView: SeatView = { ...view, bids: view.bids.map((b, s) => (s === current.seat ? current.count : b)) };
  const pass = bestContract(passView, k, current.suit, current.seat, estPass, BUDGET.auctionSamples, rng, null);
  return best && best.value > pass.value ? { suit: best.suit, count: best.count } : null;
}

// ————————————————————————————————————————————— Jeu de la carte

function playChoice(view: SeatView, level: BotLevel, rng: Rng, cards: Card[]): Card {
  if (cards.length === 1) return cards[0]!;
  const me = view.seat;
  const hand = view.hands[me]!;
  const p = view.players.length;
  const need = view.bids[me]! - view.won[me]!;
  if (level === 'facile') {
    if (rng.next() < 0.55) return rng.pick(cards);
    return policyCard(hand, view.trick, view.trump, need, p - 1 - view.trick.length, hand.length);
  }
  const k = gatherKnowledge(view);
  if (level === 'intermediaire') return mediumCard(view, k, cards, need);

  const samples = Math.max(8, Math.min(BUDGET.playSamplesMax, Math.floor(BUDGET.playRollouts / cards.length)));
  const totals = cards.map(() => 0);
  const bids = view.bids.map((b) => b ?? 0);
  for (let i = 0; i < samples; i++) {
    const hands = plausibleHands(view, k, rng);
    cards.forEach((card, j) => {
      const h = hands.map((x) => [...x]);
      h[me]!.splice(h[me]!.indexOf(card), 1);
      totals[j]! += rollout(
        {
          hands: h, trump: view.trump, bids: [...bids], won: [...view.won], leader: view.leader,
          trick: [...view.trick, { seat: me, card }],
        }, me,
      );
    });
  }
  let best = 0;
  for (let j = 1; j < cards.length; j++) {
    const d = totals[j]! - totals[best]!;
    // À espérance égale, garder les cartes fortes si l'on doit encore gagner.
    if (d > 1e-9 || (Math.abs(d) <= 1e-9 && (rankOf(cards[j]!) < rankOf(cards[best]!)) === need > 0)) best = j;
  }
  return cards[best]!;
}

/** Entre deux distributions possibles, garde celle qui explique le mieux les annonces publiques. */
function plausibleHands(view: SeatView, k: Knowledge, rng: Rng): Card[][] {
  const a = sampleHands(view, k, rng);
  const b = sampleHands(view, k, rng);
  const p = view.players.length;
  const misfit = (hands: Card[][]) => {
    let m = 0;
    for (let s = 0; s < p; s++) {
      if (s === view.seat) continue;
      const need = Math.max(0, view.bids[s]! - view.won[s]!);
      m += Math.abs(estimateTricks(hands[s]!, view.trump, p, k.unseen.length, s === view.leader) - need);
    }
    return m;
  };
  return misfit(a) <= misfit(b) ? a : b;
}

function mediumCard(view: SeatView, k: Knowledge, cards: Card[], need: number): Card {
  const hand = view.hands[view.seat]!;
  const p = view.players.length;
  const after = p - 1 - view.trick.length;
  if (view.trick.length > 0) return policyCard(hand, view.trick, view.trump, need, after, hand.length);
  // À l'entame : carte maîtresse si l'on cherche des plis, sinon la plus sûre de perdre.
  const higher = (c: Card) => k.unseen.filter((u) => suitOf(u) === suitOf(c) && rankOf(u) > rankOf(c)).length;
  const trumpsOut = view.trump === null ? 0 : k.unseen.filter((u) => suitOf(u) === view.trump).length;
  const score = (c: Card) => {
    const isTrump = suitOf(c) === view.trump;
    const danger = isTrump ? 0 : Math.min(2, trumpsOut * 0.2);
    return higher(c) + danger - (isTrump ? 0.5 : 0);
  };
  const sorted = [...cards].sort((a, b) => score(a) - score(b) || rankOf(a) - rankOf(b));
  return need > 0 ? sorted[0]! : sorted[sorted.length - 1]!;
}

