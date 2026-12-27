import { rankOf, suitOf, type Card, type Suit } from '../engine/cards';
import { beats, scoreDelta } from '../engine/rules';

export interface SimState {
  hands: Card[][];
  trump: Suit | null;
  bids: number[];
  won: number[];
  leader: number;
  trick: { seat: number; card: Card }[];
}

/** Politique rapide commune : gagner économiquement s'il manque des plis, sinon se défausser. */
export function policyCard(
  hand: readonly Card[], trick: readonly { seat: number; card: Card }[], trump: Suit | null, need: number,
  playersAfter: number, tricksLeft: number,
): Card {
  if (hand.length === 1) return hand[0]!;
  if (trick.length === 0) {
    let best = hand[0]!;
    let bestV = -Infinity;
    for (const c of hand) {
      const r = rankOf(c);
      const t = suitOf(c) === trump;
      let v: number;
      if (need > 0) v = r + (t ? (need >= tricksLeft - 1 ? 8 : -3) : 0) + (r === 12 ? 4 : 0);
      else v = -r - (t ? 9 : 0);
      if (v > bestV) {
        bestV = v;
        best = c;
      }
    }
    return best;
  }
  const led = suitOf(trick[0]!.card);
  let top = trick[0]!.card;
  for (let i = 1; i < trick.length; i++) if (beats(trick[i]!.card, top, trump)) top = trick[i]!.card;
  let follows = false;
  for (const c of hand) {
    if (suitOf(c) === led) {
      follows = true;
      break;
    }
  }
  const power = (c: Card) => rankOf(c) + (suitOf(c) === trump ? 13 : 0);
  let lowWin = -1;
  let highWin = -1;
  let lowLose = -1;
  let highLose = -1;
  for (const c of hand) {
    if (follows && suitOf(c) !== led) continue;
    if (beats(c, top, trump)) {
      if (lowWin < 0 || power(c) < power(lowWin)) lowWin = c;
      if (highWin < 0 || power(c) > power(highWin)) highWin = c;
    } else {
      if (lowLose < 0 || power(c) < power(lowLose)) lowLose = c;
      if (highLose < 0 || power(c) > power(highLose)) highLose = c;
    }
  }
  if (need > 0) {
    if (lowWin >= 0) {
      if (playersAfter === 0 || suitOf(lowWin) === trump) return lowWin;
      return highWin;
    }
    return lowLose;
  }
  if (highLose >= 0) return highLose;
  return playersAfter === 0 ? highWin : lowWin;
}

/** Joue la fin de la donne et renvoie les points obtenus par `me`. Modifie `s`. */
export function rollout(s: SimState, me: number): number {
  const p = s.hands.length;
  let seat = (s.leader + s.trick.length) % p;
  for (;;) {
    while (s.trick.length < p) {
      const hand = s.hands[seat]!;
      const card = policyCard(
        hand, s.trick, s.trump, s.bids[seat]! - s.won[seat]!, p - 1 - s.trick.length, hand.length,
      );
      hand.splice(hand.indexOf(card), 1);
      s.trick.push({ seat, card });
      seat = seat + 1 === p ? 0 : seat + 1;
    }
    let best = s.trick[0]!;
    for (let i = 1; i < p; i++) if (beats(s.trick[i]!.card, best.card, s.trump)) best = s.trick[i]!;
    s.won[best.seat]!++;
    s.leader = best.seat;
    s.trick = [];
    seat = best.seat;
    if (s.hands[seat]!.length === 0) return scoreDelta(s.bids[me]!, s.won[me]!);
  }
}
