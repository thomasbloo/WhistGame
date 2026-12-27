/**
 * Squelette commun, partagé entre l'outil de génération des modèles et le jeu. Les noms
 * d'os et les axes sont les mêmes pour tous ; les longueurs viennent de la morphologie.
 * Repère du personnage : +Y haut, +Z devant, +X à sa gauche. En pose de repos, tous
 * les os ont une rotation identité : seules leurs positions comptent.
 */
export type V3 = readonly [number, number, number];

/** Morphologie : positions des articulations, en mètres. */
export interface Build {
  hipY: number;
  hipX: number;
  spineY: number;
  chestY: number;
  /** Épaules : écartement, hauteur, profondeur. */
  shoulder: V3;
  neckY: number;
  neckZ: number;
  /** Bas du menton : origine du repère de modelage de la tête. */
  chinY: number;
  headZ: number;
  upper: number;
  fore: number;
  /** Taille de la main par rapport à la main type (18 cm). */
  hand: number;
  thigh: number;
  calf: number;
  /** Avancée du buste, pour tenir les mains et les cartes devant lui. */
  chestZ: number;
  /** Demi-largeur occupée par le corps, bras compris. */
  girth: number;
}

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
export type Finger = (typeof FINGERS)[number];
export type Side = 'L' | 'R';

const names: string[] = ['hips', 'spine', 'chest', 'neck', 'head'];
for (const s of ['L', 'R']) {
  names.push(`clav${s}`, `upper${s}`, `fore${s}`, `hand${s}`);
  for (const f of FINGERS) names.push(`${f}1${s}`, `${f}2${s}`);
  names.push(`thigh${s}`, `calf${s}`, `foot${s}`, `brow${s}`, `lid${s}`, `low${s}`, `eye${s}`, `mouth${s}`, `ring${s}`);
}
names.push('jaw', 'pony1', 'pony2');
export const BONES: readonly string[] = names;
export const BONE_INDEX: Readonly<Record<string, number>> = Object.fromEntries(names.map((n, i) => [n, i]));

/** Direction de repos du bras gauche (pose en A) et repère de la main. */
const A = (50 * Math.PI) / 180;
export const ARM_DIR: V3 = [Math.cos(A), -Math.sin(A), 0];
export const HAND_DORSAL: V3 = [Math.sin(A), Math.cos(A), 0];
/** Hauteur de la cheville au repos. */
export const ANKLE_Y = 0.09;

/** Doigts dans le repère de la main : x vers les doigts, y dos de la main, z côté pouce. */
export const FINGER_SHAPE: Record<Finger, { base: V3; dir: V3; l1: number; l2: number; r1: number; r2: number }> = {
  thumb: { base: [0.022, -0.006, 0.032], dir: [0.66, -0.22, 0.72], l1: 0.042, l2: 0.036, r1: 0.0180, r2: 0.0159 },
  index: { base: [0.090, 0.000, 0.031], dir: [0.995, 0.0, 0.07], l1: 0.040, l2: 0.038, r1: 0.0145, r2: 0.0124 },
  middle: { base: [0.095, 0.002, 0.0100], dir: [1, 0.0, 0.01], l1: 0.044, l2: 0.041, r1: 0.0147, r2: 0.0126 },
  ring: { base: [0.091, 0.000, -0.0110], dir: [0.997, 0.0, -0.05], l1: 0.041, l2: 0.037, r1: 0.0142, r2: 0.0120 },
  pinky: { base: [0.081, -0.003, -0.0305], dir: [0.99, 0.0, -0.13], l1: 0.032, l2: 0.030, r1: 0.0128, r2: 0.0111 },
};

/** Repères du visage, relatifs au bas du menton. */
export interface FaceAnchors {
  eye: V3;
  eyeR: number;
  brow: V3;
  mouth: V3;
  jaw: V3;
  ear: V3;
  /** Ouverture de la bouche dessinée au repos (sourire à pleines dents). */
  open: number;
  pony?: [V3, V3];
}

export const parentOf = (name: string): string | null => {
  const side = name.slice(-1);
  const base = name.slice(0, -1);
  if (name === 'hips') return null;
  if (name === 'spine') return 'hips';
  if (name === 'chest') return 'spine';
  if (name === 'neck') return 'chest';
  if (name === 'head') return 'neck';
  if (name === 'jaw' || name === 'pony1') return 'head';
  if (name === 'pony2') return 'pony1';
  if (base === 'clav') return 'chest';
  if (base === 'upper') return `clav${side}`;
  if (base === 'fore') return `upper${side}`;
  if (base === 'hand') return `fore${side}`;
  if (base === 'thigh') return 'hips';
  if (base === 'calf') return `thigh${side}`;
  if (base === 'foot') return `calf${side}`;
  if (['brow', 'lid', 'low', 'eye', 'mouth', 'ring'].includes(base)) return 'head';
  if (base.endsWith('1')) return `hand${side}`;
  return `${base.slice(0, -1)}1${side}`;
};

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const flip = (a: V3): V3 => [-a[0], a[1], a[2]];

/** Point du repère de la main gauche vers le repère du personnage au repos. */
export const handToBody = (wrist: V3, p: V3): V3 => [
  wrist[0] + ARM_DIR[0] * p[0] + HAND_DORSAL[0] * p[1],
  wrist[1] + ARM_DIR[1] * p[0] + HAND_DORSAL[1] * p[1],
  wrist[2] + p[2],
];

/** Positions absolues des articulations au repos. */
export function restPositions(b: Build, face: FaceAnchors): Record<string, V3> {
  const chin: V3 = [0, b.chinY, b.headZ];
  const r: Record<string, V3> = {
    hips: [0, b.hipY, 0], spine: [0, b.spineY, 0], chest: [0, b.chestY, 0], neck: [0, b.neckY, b.neckZ],
    head: [0, b.chinY + 0.045, b.headZ * 0.5 + b.neckZ * 0.5], jaw: add(chin, face.jaw),
  };
  const p = face.pony ?? [[0, 0.2, -0.1], [0, 0.2, -0.2]];
  r.pony1 = add(chin, p[0]);
  r.pony2 = add(chin, p[1]);
  const left: Record<string, V3> = {};
  left.clav = [0.03, b.shoulder[1], b.shoulder[2]];
  left.upper = b.shoulder;
  left.fore = add(left.upper, ARM_DIR, b.upper);
  left.hand = add(left.fore, ARM_DIR, b.fore);
  const k = b.hand;
  for (const f of FINGERS) {
    const s = FINGER_SHAPE[f];
    left[`${f}1`] = handToBody(left.hand, [s.base[0] * k, s.base[1] * k, s.base[2] * k]);
    const q = add(s.base, s.dir, s.l1);
    left[`${f}2`] = handToBody(left.hand, [q[0] * k, q[1] * k, q[2] * k]);
  }
  left.thigh = [b.hipX, b.hipY - 0.02, 0];
  left.calf = [b.hipX * 1.06, left.thigh[1] - b.thigh, 0.006];
  left.foot = [b.hipX * 1.12, left.calf[1] - b.calf, -0.012];
  left.brow = add(chin, face.brow);
  left.lid = left.low = left.eye = add(chin, face.eye);
  left.mouth = add(chin, face.mouth);
  left.ring = add(chin, face.ear);
  for (const [k2, v] of Object.entries(left)) {
    r[`${k2}L`] = v;
    r[`${k2}R`] = flip(v);
  }
  return r;
}

/** Emplacements de matière d'un personnage ; la palette leur donne couleur et texture. */
export const SLOTS = [
  'skin', 'nose', 'lid', 'lips', 'mouth', 'teeth', 'tongue', 'eye', 'hair', 'hair2', 'brow', 'lash', 'beard',
  'shirt', 'top', 'topTrim', 'lapel', 'sleeve', 'tie', 'trousers', 'belt', 'shoes', 'sole', 'gold', 'accent', 'accent2',
  'hat', 'hatBand', 'lens', 'button',
] as const;
export type Slot = (typeof SLOTS)[number];
