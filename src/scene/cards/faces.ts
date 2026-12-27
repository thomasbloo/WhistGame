import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { RANK_LABEL, isRed, rankOf, suitOf, type Card, type Suit } from '../../engine/cards';

/** Atlas : 13 colonnes (rangs) × 4 lignes (couleurs), puis une ligne pour le dos. */
export const ATLAS_COLS = 13;
export const ATLAS_ROWS = 5;
export const CARD_ASPECT = 63 / 88;
const W = 252;
const H = 352;

const RED = '#b3141f';
const INK = '#15161d';
const GOLD = '#c1913f';
const NAVY = '#1d2f55';
const PAPER = '#fbf6ea';
const TEAL = '#0f5a5a';

export function suitPath(g: CanvasRenderingContext2D, suit: Suit, x: number, y: number, s: number): void {
  // Symboles dessinés à la main dans un carré unité centré.
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.beginPath();
  switch (suit) {
    case 1:
      g.moveTo(0, -0.54);
      g.quadraticCurveTo(0.14, -0.2, 0.40, 0);
      g.quadraticCurveTo(0.14, 0.2, 0, 0.54);
      g.quadraticCurveTo(-0.14, 0.2, -0.40, 0);
      g.quadraticCurveTo(-0.14, -0.2, 0, -0.54);
      break;
    case 2:
      g.moveTo(0, 0.52);
      g.bezierCurveTo(-0.16, 0.24, -0.50, 0.06, -0.50, -0.20);
      g.bezierCurveTo(-0.50, -0.52, -0.10, -0.56, 0, -0.24);
      g.bezierCurveTo(0.10, -0.56, 0.50, -0.52, 0.50, -0.20);
      g.bezierCurveTo(0.50, 0.06, 0.16, 0.24, 0, 0.52);
      break;
    case 3:
      g.moveTo(0, -0.54);
      g.bezierCurveTo(0.12, -0.28, 0.50, -0.08, 0.50, 0.16);
      g.bezierCurveTo(0.50, 0.40, 0.18, 0.44, 0.06, 0.24);
      g.quadraticCurveTo(0.08, 0.44, 0.20, 0.52);
      g.lineTo(-0.20, 0.52);
      g.quadraticCurveTo(-0.08, 0.44, -0.06, 0.24);
      g.bezierCurveTo(-0.18, 0.44, -0.50, 0.40, -0.50, 0.16);
      g.bezierCurveTo(-0.50, -0.08, -0.12, -0.28, 0, -0.54);
      break;
    default:
      g.arc(0, -0.27, 0.235, 0, Math.PI * 2);
      g.moveTo(-0.02, 0.10);
      g.arc(-0.255, 0.10, 0.235, 0, Math.PI * 2);
      g.moveTo(0.49, 0.10);
      g.arc(0.255, 0.10, 0.235, 0, Math.PI * 2);
      g.moveTo(-0.10, -0.12);
      g.lineTo(0.10, -0.12);
      g.lineTo(0.06, 0.24);
      g.quadraticCurveTo(0.08, 0.44, 0.20, 0.52);
      g.lineTo(-0.20, 0.52);
      g.quadraticCurveTo(-0.08, 0.44, -0.06, 0.24);
      g.closePath();
  }
  g.restore();
}

export const suitColor = (s: Suit): string => (isRed(s) ? RED : INK);

const PIPS: Record<number, [number, number][]> = {
  2: [[0, -1], [0, 1]], 3: [[0, -1], [0, 0], [0, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  7: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  8: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
  9: [[-1, -1], [1, -1], [-1, -0.33], [1, -0.33], [0, 0], [-1, 0.33], [1, 0.33], [-1, 1], [1, 1]],
  10: [[-1, -1], [1, -1], [0, -0.67], [-1, -0.33], [1, -0.33], [-1, 0.33], [1, 0.33], [0, 0.67], [-1, 1], [1, 1]],
};

/** Dessine une face dans le repère (0,0)–(W,H). */
export function drawFace(g: CanvasRenderingContext2D, card: Card): void {
  const suit = suitOf(card), rank = rankOf(card);
  const col = suitColor(suit);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  g.save();
  const index = () => {
    g.fillStyle = col;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const label = RANK_LABEL[rank]!;
    g.font = `700 ${label === '10' ? 68 : 80}px Jost, sans-serif`;
    if (label === '10') {
      g.save();
      g.translate(36, 72);
      g.scale(0.86, 1.08);
      g.fillText(label, 0, 0);
      g.restore();
    } else g.fillText(label, 34, 74);
    suitPath(g, suit, 34, 110, 50);
    g.fill();
  };
  if (rank <= 8) {
    const n = rank + 2;
    const s = n <= 3 ? 60 : n <= 6 ? 46 : 41;
    for (const [px, py] of PIPS[n]!) {
      const x = W / 2 + px * (n <= 6 ? 30 : 29), y = H / 2 + py * (n <= 6 ? 96 : 118);
      g.save();
      g.translate(x, y);
      if (py > 0.01) g.rotate(Math.PI);
      suitPath(g, suit, 0, 0, s);
      g.fillStyle = col;
      g.fill();
      g.restore();
    }
  } else if (rank === 12) drawAce(g, suit, col);
  else drawCourt(g, suit, rank, col);
  index();
  g.translate(W, H);
  g.rotate(Math.PI);
  index();
  g.restore();
}

function drawAce(g: CanvasRenderingContext2D, suit: Suit, col: string): void {
  g.save();
  g.translate(W / 2, H / 2);
  g.strokeStyle = GOLD;
  for (let i = 0; i < 32; i++) {
    g.save();
    g.rotate((i / 32) * Math.PI * 2);
    g.lineWidth = i % 2 ? 1.6 : 3;
    g.beginPath();
    g.moveTo(0, -66);
    g.lineTo(0, i % 2 ? -80 : -92);
    g.stroke();
    g.restore();
  }
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(0, 0, 63, 0, Math.PI * 2);
  g.stroke();
  suitPath(g, suit, 0, 0, 92);
  g.fillStyle = col;
  g.fill();
  suitPath(g, suit, 0, 0, 60);
  g.strokeStyle = GOLD;
  g.lineWidth = 2;
  g.stroke();
  g.restore();
}

function drawCourt(g: CanvasRenderingContext2D, suit: Suit, rank: number, col: string): void {
  const main = isRed(suit) ? '#a81a26' : NAVY;
  const second = suit === 1 ? '#d9732e' : suit === 0 ? TEAL : suit === 2 ? '#5c1830' : '#3a2558';
  const fx = 66, fy = 26, fw = W - 132, fh = H - 52;
  g.save();
  g.beginPath();
  g.rect(fx, fy, fw, fh);
  g.clip();
  const half = () => {
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H / 2);
    g.clip();
    // Fond rayonnant
    g.fillStyle = '#efe2c4';
    g.fillRect(fx, fy, fw, H / 2);
    g.fillStyle = '#e2cd9d';
    for (let i = -8; i <= 8; i++) {
      const a = i * 0.24;
      g.beginPath();
      g.moveTo(W / 2, 110);
      g.lineTo(W / 2 + Math.sin(a - 0.06) * 240, 110 - Math.cos(a - 0.06) * 240);
      g.lineTo(W / 2 + Math.sin(a + 0.06) * 240, 110 - Math.cos(a + 0.06) * 240);
      g.fill();
    }
    g.translate(W / 2, 0);
    // Buste géométrique
    const robe = (w: number, y: number, f: string) => {
      g.fillStyle = f;
      g.beginPath();
      g.moveTo(-w, 182);
      g.quadraticCurveTo(-w * 0.96, y + 8, -18, y);
      g.lineTo(18, y);
      g.quadraticCurveTo(w * 0.96, y + 8, w, 182);
      g.closePath();
      g.fill();
    };
    if (rank === 9) {
      g.fillStyle = suit % 2 ? '#a8622a' : '#4a2a18';
      g.beginPath();
      g.ellipse(0, 88, 30, 30, 0, 0, Math.PI * 2);
      g.fill();
    }
    if (rank === 10) {
      g.fillStyle = suit % 2 ? '#d8a24a' : '#3a2018';
      g.beginPath();
      g.moveTo(-34, 76);
      g.quadraticCurveTo(-46, 128, -38, 144);
      g.quadraticCurveTo(0, 160, 38, 144);
      g.quadraticCurveTo(46, 128, 34, 76);
      g.fill();
    }
    robe(72, 126, main);
    robe(50, 130, second);
    g.fillStyle = GOLD;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(-9, 134 + i * 12);
      g.lineTo(0, 128 + i * 12);
      g.lineTo(9, 134 + i * 12);
      g.lineTo(0, 140 + i * 12);
      g.fill();
    }
    g.strokeStyle = GOLD;
    g.lineWidth = 3;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 20, 128);
      g.quadraticCurveTo(s * 48, 138, s * 56, 180);
      g.stroke();
    }
    // Cou et visage
    g.fillStyle = '#e9b993';
    g.fillRect(-9, 104, 18, 26);
    g.fillStyle = '#f4cda9';
    g.beginPath();
    g.moveTo(-23, 72);
    g.quadraticCurveTo(-24, 104, 0, 118);
    g.quadraticCurveTo(24, 104, 23, 72);
    g.closePath();
    g.fill();
    g.fillStyle = '#e4b088';
    g.beginPath();
    g.moveTo(0, 72);
    g.quadraticCurveTo(26, 72, 23, 72);
    g.quadraticCurveTo(24, 104, 0, 118);
    g.closePath();
    g.fill();
    if (rank === 11) {
      // Barbe du roi
      g.fillStyle = suit % 2 ? '#c98a3a' : '#2b1a16';
      g.beginPath();
      g.moveTo(-25, 84);
      g.quadraticCurveTo(-28, 122, 0, 142);
      g.quadraticCurveTo(28, 122, 25, 84);
      g.quadraticCurveTo(14, 98, 0, 97);
      g.quadraticCurveTo(-14, 98, -25, 84);
      g.fill();
    }
    g.strokeStyle = '#2a1712';
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 5, 80.5);
      g.quadraticCurveTo(s * 11, 77, s * 17, 80.5);
      g.stroke();
      g.fillStyle = '#2a1712';
      g.beginPath();
      g.ellipse(s * 10.5, 86, 2.8, 3.1, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(0, 82);
    g.lineTo(-3, 95);
    g.lineTo(2, 96);
    g.stroke();
    g.strokeStyle = rank === 10 ? RED : '#8a3b32';
    g.lineWidth = rank === 10 ? 3.4 : 2.2;
    g.beginPath();
    g.moveTo(-5, 104);
    g.quadraticCurveTo(0, 107, 5, 104);
    g.stroke();
    // Coiffes
    g.fillStyle = GOLD;
    g.strokeStyle = '#7c5a22';
    g.lineWidth = 1.5;
    if (rank === 11) {
      g.beginPath();
      g.moveTo(-28, 74);
      g.lineTo(-34, 36);
      g.lineTo(-17, 55);
      g.lineTo(0, 28);
      g.lineTo(17, 55);
      g.lineTo(34, 36);
      g.lineTo(28, 74);
      g.closePath();
      g.fill();
      g.stroke();
      for (const [x, y] of [[-34, 35], [0, 27], [34, 35]] as const) {
        g.fillStyle = main;
        g.beginPath();
        g.arc(x, y, 4.6, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = second;
      g.fillRect(-27, 64, 54, 6);
    } else if (rank === 10) {
      g.beginPath();
      g.moveTo(-27, 75);
      g.quadraticCurveTo(0, 60, 27, 75);
      g.lineTo(22, 60);
      g.quadraticCurveTo(12, 54, 0, 34);
      g.quadraticCurveTo(-12, 54, -22, 60);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = main;
      g.beginPath();
      g.ellipse(0, 57, 4, 6.5, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = main;
      g.beginPath();
      g.moveTo(-30, 76);
      g.quadraticCurveTo(-34, 46, 2, 46);
      g.quadraticCurveTo(36, 48, 30, 76);
      g.quadraticCurveTo(0, 62, -30, 76);
      g.fill();
      g.fillStyle = GOLD;
      g.beginPath();
      g.moveTo(-31, 78);
      g.quadraticCurveTo(0, 62, 31, 78);
      g.lineTo(31, 70);
      g.quadraticCurveTo(0, 54, -31, 70);
      g.fill();
      g.strokeStyle = second;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(20, 58);
      g.quadraticCurveTo(34, 26, 54, 36);
      g.stroke();
    }
    g.restore();
  };
  half();
  g.translate(W, H);
  g.rotate(Math.PI);
  half();
  g.restore();
  // Bandeau central et cadre
  g.fillStyle = GOLD;
  g.fillRect(fx, H / 2 - 5, fw, 10);
  g.fillStyle = PAPER;
  g.fillRect(fx, H / 2 - 1, fw, 2);
  g.strokeStyle = col;
  g.lineWidth = 2.5;
  g.strokeRect(fx, fy, fw, fh);
  g.strokeStyle = GOLD;
  g.lineWidth = 1.5;
  g.strokeRect(fx + 4, fy + 4, fw - 8, fh - 8);
}

export function drawBack(g: CanvasRenderingContext2D): void {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#6d1425';
  g.fillRect(12, 12, W - 24, H - 24);
  g.save();
  g.beginPath();
  g.rect(18, 18, W - 36, H - 36);
  g.clip();
  // Écailles d'éventail en laiton
  const s = 36;
  for (let r = 0; r < 24; r++) {
    for (let k = -1; k < 8; k++) {
      const x = k * s + (r % 2) * (s / 2) + W / 2 - 3.5 * s, y = 14 + r * (s / 2);
      g.fillStyle = r % 2 ? '#6d1425' : '#5a0f1e';
      g.beginPath();
      g.arc(x, y, s / 2, 0, Math.PI);
      g.fill();
      g.strokeStyle = '#d2a557';
      for (const [rad, w] of [[s / 2 - 1, 2], [s / 2 - 6, 1.1], [5, 1.4]] as const) {
        g.lineWidth = w;
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI);
        g.stroke();
      }
    }
  }
  g.restore();
  g.strokeStyle = '#d2a557';
  g.lineWidth = 3;
  g.strokeRect(18, 18, W - 36, H - 36);
  // Médaillon losange
  g.save();
  g.translate(W / 2, H / 2);
  g.beginPath();
  g.moveTo(0, -78);
  g.lineTo(54, 0);
  g.lineTo(0, 78);
  g.lineTo(-54, 0);
  g.closePath();
  g.fillStyle = '#17283f';
  g.fill();
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = '#d2a557';
  for (const [i, su] of ([3, 2, 0, 1] as Suit[]).entries()) {
    const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
    suitPath(g, su, Math.cos(a) * 20, Math.sin(a) * 32, 23);
    g.fill();
  }
  g.restore();
}

export const FACE_W = W;
export const FACE_H = H;

export function buildAtlas(maxSize: number): CanvasTexture {
  const scale = Math.min(1.24, maxSize / (ATLAS_COLS * W));
  const cw = Math.floor(W * scale), ch = Math.floor(H * scale);
  const c = document.createElement('canvas');
  c.width = cw * ATLAS_COLS;
  c.height = ch * ATLAS_ROWS;
  const g = c.getContext('2d')!;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, c.width, c.height);
  const cell = (col: number, row: number, f: () => void) => {
    g.save();
    g.beginPath();
    g.rect(col * cw, row * ch, cw, ch);
    g.clip();
    g.translate(col * cw, row * ch);
    g.scale(cw / W, ch / H);
    f();
    g.restore();
  };
  for (let card = 0; card < 52; card++) cell(rankOf(card), suitOf(card), () => drawFace(g, card));
  cell(0, 4, () => drawBack(g));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  return t;
}
