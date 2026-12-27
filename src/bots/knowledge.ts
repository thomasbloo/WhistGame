import { DECK_SIZE, rankOf, suitOf, type Card, type Suit } from '../engine/cards';
import type { Rng } from '../engine/rng';
import type { SeatView } from '../engine/view';

/** Ce qu'un joueur attentif peut déduire de sa vue : cartes jamais vues et couleurs épuisées. */
export interface Knowledge {
  unseen: Card[];
  /** voids[siège][couleur] : ce joueur a déjà montré qu'il n'en avait plus. */
  voids: boolean[][];
}

export function gatherKnowledge(view: SeatView): Knowledge {
  const seen = new Uint8Array(DECK_SIZE);
  for (const h of view.hands) for (const c of h ?? []) seen[c] = 1;
  if (view.turnUp !== null) seen[view.turnUp] = 1;
  const voids = view.players.map(() => [false, false, false, false]);
  const scan = (cards: { seat: number; card: Card }[]) => {
    for (const { seat, card } of cards) {
      seen[card] = 1;
      const led = suitOf(cards[0]!.card);
      if (suitOf(card) !== led) voids[seat]![led] = true;
    }
  };
  for (const t of view.tricks) scan(t.cards);
  scan(view.trick);
  const unseen: Card[] = [];
  for (let c = 0; c < DECK_SIZE; c++) if (!seen[c]) unseen.push(c);
  return { unseen, voids };
}

/** Distribue les cartes inconnues d'une façon compatible avec les observations publiques. */
export function sampleHands(view: SeatView, k: Knowledge, rng: Rng): Card[][] {
  const p = view.players.length;
  for (let attempt = 0; attempt < 12; attempt++) {
    const strict = attempt < 11;
    const hands: Card[][] = view.hands.map((h) => (h ? [...h] : []));
    const room = view.counts.map((c, s) => (view.hands[s] ? 0 : c));
    let stockRoom = k.unseen.length - room.reduce((a, b) => a + b, 0);
    const options = (c: Card) => {
      let n = 0;
      for (let s = 0; s < p; s++) if (room[s]! > 0 && !(strict && k.voids[s]![suitOf(c)])) n++;
      return n;
    };
    // Les cartes les plus contraintes d'abord : presque jamais d'impasse.
    const pool = rng.shuffle([...k.unseen]);
    const keyed = pool.map((c) => ({ c, n: options(c) })).sort((a, b) => a.n - b.n);
    let ok = true;
    for (const { c } of keyed) {
      let total = stockRoom;
      for (let s = 0; s < p; s++) if (!(strict && k.voids[s]![suitOf(c)])) total += room[s]!;
      if (total <= 0) {
        ok = false;
        break;
      }
      let r = rng.next() * total;
      let placed = false;
      for (let s = 0; s < p; s++) {
        if (room[s]! <= 0 || (strict && k.voids[s]![suitOf(c)])) continue;
        r -= room[s]!;
        if (r < 0) {
          hands[s]!.push(c);
          room[s]!--;
          placed = true;
          break;
        }
      }
      if (!placed) stockRoom--;
    }
    if (ok && room.every((r) => r === 0) && stockRoom === 0) return hands;
  }
  // Repli sans contrainte (ne devrait pas arriver) : la partie ne doit jamais se bloquer.
  const pool = rng.shuffle([...k.unseen]);
  return view.hands.map((h, s) => (h ? [...h] : pool.splice(0, view.counts[s])));
}

/**
 * Espérance de plis d'une main, à la manière d'un bon joueur : chance que chaque
 * honneur soit maître, longueur à l'atout, coupes possibles et place à table.
 */
export function estimateTricks(
  hand: readonly Card[], trump: Suit | null, players: number, unseenCount: number, leads: boolean,
): number {
  const n = hand.length;
  if (n === 0) return 0;
  const held = Math.min(1, ((players - 1) * n) / Math.max(1, unseenCount));
  const mine = new Set(hand);
  const bySuit: Card[][] = [[], [], [], []];
  for (const c of hand) bySuit[suitOf(c)]!.push(c);
  const trumps = trump === null ? 0 : bySuit[trump]!.length;
  let total = 0;
  for (const c of hand) {
    const s = suitOf(c);
    let higher = 0;
    for (let r = rankOf(c) + 1; r < 13; r++) if (!mine.has(s * 13 + r)) higher++;
    let win = Math.pow(1 - held, higher);
    const length = bySuit[s]!.length;
    if (s === trump) {
      // Les petits atouts d'une longue finissent par gagner, les courts servent à couper.
      win = Math.max(win, Math.min(0.75, 0.12 * length + 0.16 * (1 - held) + (n <= 3 ? 0.35 : 0)));
    } else if (trump !== null) {
      const suitOut = Math.max(0, 13 - length) * held;
      const voidRisk = Math.exp(-suitOut / (players - 1) / 0.9);
      win *= 1 - Math.min(0.85, voidRisk * 0.8 * held + (length > 4 ? 0.12 * (length - 4) : 0));
      if (n <= 3 && !leads) win *= 0.55;
    }
    total += win;
  }
  if (trump !== null && n > 3) {
    for (let s = 0; s < 4; s++) {
      if (s !== trump && bySuit[s]!.length <= 1 && trumps > 0) total += 0.3 * Math.min(2, trumps);
    }
  }
  return Math.min(n, total);
}
