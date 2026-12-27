import { makeCard, rankOf, suitOf, CLUBS, DIAMONDS, HEARTS, SPADES, type Card, type Suit } from '../../engine/cards';

/**
 * Correspondance entre la planche officielle (assets/reference/cartes.png), l'atlas du
 * jeu (public/textures/cards.webp) et les cartes du moteur. Aucune dépendance au rendu.
 */
export const SHEET = { cols: 14, rows: 4, cellW: 300, cellH: 420, margin: 10, w: 280, h: 400, radius: 18 } as const;
/** Ordre des lignes de la planche ; colonnes : as, 2 … 10, valet, dame, roi, dos. */
export const SHEET_SUITS: readonly Suit[] = [SPADES, HEARTS, CLUBS, DIAMONDS];

/** Atlas du jeu : 9 × 6 cases, bord prolongé de `pad` pixels contre les débordements. */
export const ATLAS = { cols: 9, rows: 6, pad: 16, cellW: 312, cellH: 432, width: 2808, height: 2592 } as const;
export const BACK = 52;
export const CARD_ASPECT = SHEET.w / SHEET.h;

/** Case de la planche officielle pour une carte du moteur (BACK pour le dos). */
export function sheetCell(card: Card): { col: number; row: number } {
  if (card === BACK) return { col: 13, row: 0 };
  return { col: (rankOf(card) + 1) % 13, row: SHEET_SUITS.indexOf(suitOf(card)) };
}
/** Carte du moteur dessinée dans une case de la planche. */
export const cardOfSheet = (col: number, row: number): Card => (col === 13 ? BACK : makeCard(SHEET_SUITS[row]!, (col + 12) % 13));
export const atlasCell = (card: Card): { col: number; row: number } => ({ col: card % ATLAS.cols, row: Math.floor(card / ATLAS.cols) });
