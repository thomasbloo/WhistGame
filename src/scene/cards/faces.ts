import { LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { isRed, type Suit } from '../../engine/cards';
import { asset } from '../asset';

const RED = '#c4121f';
const INK = '#14151c';

/** Atlas des 52 faces et du dos, tiré de la planche officielle (tools/bake-cards.ts). */
export async function loadAtlas(anisotropy: number): Promise<Texture> {
  const t = await new TextureLoader().loadAsync(asset('textures/cards.webp'));
  t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = anisotropy;
  return t;
}

/** Symboles des couleurs, pour les emblèmes et les jetons. */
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
