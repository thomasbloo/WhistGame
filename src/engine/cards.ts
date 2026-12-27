/** Cartes : entier 0..51, couleur * 13 + rang (0 = deux … 12 = as). */
export type Card = number;
export type Suit = 0 | 1 | 2 | 3;

export const CLUBS = 0;
export const DIAMONDS = 1;
export const HEARTS = 2;
export const SPADES = 3;
export const SUITS: readonly Suit[] = [0, 1, 2, 3];
export const DECK_SIZE = 52;

export const SUIT_SYMBOL = ['♣', '♦', '♥', '♠'] as const;
export const SUIT_NAME = ['trèfle', 'carreau', 'cœur', 'pique'] as const;
/** Indices imprimés sur la planche officielle ; les noms parlés restent français. */
export const RANK_LABEL = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export const RANK_NAME = [
  'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'valet', 'dame', 'roi', 'as',
] as const;

export const suitOf = (c: Card): Suit => Math.floor(c / 13) as Suit;
export const rankOf = (c: Card): number => c % 13;
export const makeCard = (suit: Suit, rank: number): Card => suit * 13 + rank;
export const cardLabel = (c: Card): string => `${RANK_LABEL[rankOf(c)]}${SUIT_SYMBOL[suitOf(c)]}`;
export const cardName = (c: Card): string => `${RANK_NAME[rankOf(c)]} de ${SUIT_NAME[suitOf(c)]}`;
export const isRed = (s: Suit): boolean => s === DIAMONDS || s === HEARTS;

/** Lecture pratique pour les tests : "7H", "10S", "AC", "KD" (ou V/D/R). */
export function parseCard(text: string): Card {
  const s = 'CDHS'.indexOf(text.slice(-1).toUpperCase());
  const r = text.slice(0, -1).toUpperCase();
  const alias: Record<string, string> = { V: 'J', D: 'Q', R: 'K' };
  const rank = (RANK_LABEL as readonly string[]).indexOf(alias[r] ?? r);
  if (s < 0 || rank < 0) throw new Error(`Carte invalide : ${text}`);
  return makeCard(s as Suit, rank);
}

/** Ordre d'affichage : couleurs alternées noir/rouge, puis force croissante. */
const DISPLAY_SUIT = [0, 1, 3, 2]; // ♣ ♦ ♠ ♥
export function sortHand(cards: readonly Card[]): Card[] {
  return [...cards].sort(
    (a, b) => DISPLAY_SUIT[suitOf(a)]! - DISPLAY_SUIT[suitOf(b)]! || rankOf(a) - rankOf(b),
  );
}

export const fullDeck = (): Card[] => Array.from({ length: DECK_SIZE }, (_, i) => i);
