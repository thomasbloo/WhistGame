import { DECK_SIZE, rankOf, suitOf, type Card, type Suit } from './cards';

/** Conventions de la maison non paramétrables par l'interface, regroupées ici. */
export const HOUSE_RULES = {
  minPlayers: 3,
  maxPlayers: 6,
  defaultPlayers: 4,
  /** Enchère : un seul passage, ouverture obligatoire à partir de zéro. */
  auctionPasses: 1,
  auctionMinimumOpening: 0,
  /** Le gagnant de l'enchère entame le premier pli. */
  auctionWinnerLeads: true,
} as const;

export type RoundMode = 'montee' | 'aller-retour';
export type ForeheadMode = 'toujours' | 'premiere' | 'desactivee';
export type BotLevel = 'facile' | 'intermediaire' | 'difficile';

export const maxHandSize = (players: number): number => Math.floor(DECK_SIZE / players);

export function roundSequence(max: number, mode: RoundMode): number[] {
  const up = Array.from({ length: max }, (_, i) => i + 1);
  return mode === 'montee' ? up : [...up, ...up.slice(0, -1).reverse()];
}

export function isBlindDeal(size: number, dealIndex: number, mode: ForeheadMode): boolean {
  if (size !== 1 || mode === 'desactivee') return false;
  return mode === 'toujours' || dealIndex === 0;
}

/** Valeur interdite au dernier annonceur, ou null si toutes sont permises. */
export function forbiddenBid(size: number, otherBids: readonly number[]): number | null {
  const v = size - otherBids.reduce((a, b) => a + b, 0);
  return v >= 0 && v <= size ? v : null;
}

export interface PlayedCard {
  seat: number;
  card: Card;
}

export function legalCards(hand: readonly Card[], trick: readonly PlayedCard[]): Card[] {
  if (trick.length === 0) return [...hand];
  const led = suitOf(trick[0]!.card);
  const follow = hand.filter((c) => suitOf(c) === led);
  return follow.length > 0 ? follow : [...hand];
}

/** Vrai si `a` bat `b` (carte gagnante actuelle). */
export function beats(a: Card, b: Card, trump: Suit | null): boolean {
  const sa = suitOf(a);
  const sb = suitOf(b);
  if (sa === sb) return rankOf(a) > rankOf(b);
  return sa === trump;
}

export function trickWinner(trick: readonly PlayedCard[], trump: Suit | null): PlayedCard {
  let best = trick[0]!;
  for (let i = 1; i < trick.length; i++) if (beats(trick[i]!.card, best.card, trump)) best = trick[i]!;
  return best;
}

export function scoreDelta(bid: number, won: number): number {
  return bid === won ? 5 * Math.max(1, bid) : -5 * Math.abs(won - bid);
}
