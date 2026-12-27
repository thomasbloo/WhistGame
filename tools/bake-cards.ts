/**
 * Découpe la planche officielle des cartes et range ses 52 faces et son dos dans l'atlas
 * du jeu. Le dessin n'est pas retouché : seuls les coins hors carte et une marge de
 * sécurité sont remplis avec la couleur du bord, contre les débordements de filtrage.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { ATLAS, BACK, SHEET, atlasCell, sheetCell } from '../src/scene/cards/atlas';

const src = await sharp('assets/reference/cartes.png').removeAlpha().raw().toBuffer({ resolveWithObject: true });
if (src.info.width !== SHEET.cols * SHEET.cellW || src.info.height !== SHEET.rows * SHEET.cellH) throw new Error('Dimensions inattendues de la planche');
const out = Buffer.alloc(ATLAS.width * ATLAS.height * 3, 250);
const { w, h, radius: R } = SHEET;
for (let card = 0; card <= BACK; card++) {
  const s = sheetCell(card), a = atlasCell(card);
  for (let y = 0; y < ATLAS.cellH; y++) for (let x = 0; x < ATLAS.cellW; x++) {
    let u = Math.max(0, Math.min(w - 1, x - ATLAS.pad)), v = Math.max(0, Math.min(h - 1, y - ATLAS.pad));
    // Coin arrondi : on reprend la couleur du bord de la carte.
    const cx = u < R ? R : u > w - 1 - R ? w - 1 - R : u, cy = v < R ? R : v > h - 1 - R ? h - 1 - R : v;
    const d = Math.hypot(u - cx, v - cy);
    if (d > R - 2) {
      u = Math.round(cx + ((u - cx) / d) * (R - 2));
      v = Math.round(cy + ((v - cy) / d) * (R - 2));
    }
    const i = ((s.row * SHEET.cellH + SHEET.margin + v) * src.info.width + s.col * SHEET.cellW + SHEET.margin + u) * 3;
    src.data.copy(out, ((a.row * ATLAS.cellH + y) * ATLAS.width + a.col * ATLAS.cellW + x) * 3, i, i + 3);
  }
}
mkdirSync('public/textures', { recursive: true });
const info = await sharp(out, { raw: { width: ATLAS.width, height: ATLAS.height, channels: 3 } }).webp({ quality: 94, effort: 6, smartSubsample: true }).toFile('public/textures/cards.webp');
console.log(`cards.webp ${ATLAS.width}×${ATLAS.height}, ${(info.size / 1024).toFixed(0)} Ko`);
