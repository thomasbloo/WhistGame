import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { cardLabel, fullDeck, isRed, rankOf, suitOf } from '../src/engine/cards';
import { ATLAS, BACK, SHEET, atlasCell, cardOfSheet, sheetCell } from '../src/scene/cards/atlas';

/** Vérifie, sur les pixels livrés, que chaque carte du moteur porte le bon dessin. */
describe('atlas des cartes', () => {
  let data: Buffer;
  beforeAll(async () => {
    const r = await sharp('public/textures/cards.webp').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([r.info.width, r.info.height]).toEqual([ATLAS.width, ATLAS.height]);
    data = r.data;
  });
  const px = (card: number, x: number, y: number): [number, number, number] => {
    const c = atlasCell(card);
    const i = ((c.row * ATLAS.cellH + ATLAS.pad + y) * ATLAS.width + c.col * ATLAS.cellW + ATLAS.pad + x) * 3;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  };
  const ink = (card: number, x: number, y: number) => Math.min(...px(card, x, y)) < 170;
  /** Masque d'encre d'une zone, pour comparer deux dessins. */
  const mask = (card: number, x0: number, y0: number, w: number, h: number) => {
    const m: boolean[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m.push(ink(card, x0 + x, y0 + y));
    return m;
  };
  const diff = (a: boolean[], b: boolean[]) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);

  it('la correspondance planche ↔ moteur est une bijection', () => {
    for (const c of fullDeck()) {
      const s = sheetCell(c);
      expect(cardOfSheet(s.col, s.row)).toBe(c);
    }
    expect(new Set(fullDeck().map((c) => JSON.stringify(sheetCell(c)))).size).toBe(52);
    expect(sheetCell(BACK).col).toBe(SHEET.cols - 1);
  });

  it('chaque carte de 2 à 10 porte autant de symboles que sa valeur', () => {
    for (const c of fullDeck().filter((k) => rankOf(k) <= 8)) {
      // Composantes connexes de grande taille, hors des indices de coin.
      const w = SHEET.w, h = SHEET.h, seen = new Uint8Array(w * h);
      const corner = (x: number, y: number) => (x < 46 && y < 100) || (x > w - 47 && y > h - 101);
      let pips = 0;
      for (let i = 0; i < w * h; i++) {
        if (seen[i]) continue;
        const stack = [i];
        let area = 0;
        while (stack.length) {
          const j = stack.pop()!, x = j % w, y = (j - x) / w;
          if (seen[j] || corner(x, y) || x < 6 || y < 6 || x > w - 7 || y > h - 7 || !ink(c, x, y)) continue;
          seen[j] = 1;
          area++;
          stack.push(j - 1, j + 1, j - w, j + w);
        }
        if (area > 500) pips++;
      }
      expect(pips, cardLabel(c)).toBe(rankOf(c) + 2);
    }
  });

  it('les indices de même rang et de même couleur se ressemblent, les autres non', () => {
    const ranks = fullDeck().map((c) => mask(c, 6, 10, 38, 40));
    const suits = fullDeck().map((c) => mask(c, 6, 54, 38, 38));
    for (const c of fullDeck()) {
      const best = fullDeck().filter((o) => suitOf(o) !== suitOf(c)).sort((a, b) => diff(ranks[c]!, ranks[a]!) - diff(ranks[c]!, ranks[b]!)).slice(0, 3);
      expect(best.map(rankOf), `rang de ${cardLabel(c)}`).toEqual([rankOf(c), rankOf(c), rankOf(c)]);
      const near = fullDeck().filter((o) => rankOf(o) !== rankOf(c)).sort((a, b) => diff(suits[c]!, suits[a]!) - diff(suits[c]!, suits[b]!))[0]!;
      expect(suitOf(near), `couleur de ${cardLabel(c)}`).toBe(suitOf(c));
    }
  });

  it('cœurs et carreaux sont rouges, trèfles et piques noirs', () => {
    for (const c of fullDeck()) {
      let red = 0, n = 0;
      for (let y = 54; y < 92; y++) for (let x = 6; x < 44; x++) if (ink(c, x, y)) {
        const [r, g] = px(c, x, y);
        n++;
        if (r > 120 && g < 110) red++;
      }
      expect(red / n > 0.5, cardLabel(c)).toBe(isRed(suitOf(c)));
    }
  });

  it('la marge entre les cases prolonge le bord de la carte', () => {
    for (const c of [...fullDeck(), BACK]) for (const y of [60, 200, 340]) {
      const a = px(c, -12, y), b = px(c, -4, y);
      // Tolérance de la compression WebP.
      a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(16));
    }
  });
});
