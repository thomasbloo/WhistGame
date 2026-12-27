/**
 * Squelette commun, partagé entre l'outil de génération des modèles et le jeu.
 * Repère du personnage : +Y haut, +Z devant, +X à sa gauche. En pose de repos, tous
 * les os ont une rotation identité : seules leurs positions comptent.
 */
export type V3 = readonly [number, number, number];

export interface Build {
  shoulder: number;
  height: number;
}

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
export type Finger = (typeof FINGERS)[number];
export type Side = 'L' | 'R';

const names: string[] = ['hips', 'spine', 'chest', 'neck', 'head'];
for (const s of ['L', 'R']) {
  names.push(`clav${s}`, `upper${s}`, `fore${s}`, `hand${s}`);
  for (const f of FINGERS) names.push(`${f}1${s}`, `${f}2${s}`);
  names.push(`thigh${s}`, `calf${s}`, `foot${s}`, `brow${s}`, `lid${s}`, `low${s}`, `eye${s}`, `mouth${s}`);
}
names.push('jaw');
export const BONES: readonly string[] = names;
export const BONE_INDEX: Readonly<Record<string, number>> = Object.fromEntries(names.map((n, i) => [n, i]));

/** Direction de repos du bras gauche (pose en A) et repère de la main. */
const A = (50 * Math.PI) / 180;
export const ARM_DIR: V3 = [Math.cos(A), -Math.sin(A), 0];
export const HAND_DORSAL: V3 = [Math.sin(A), Math.cos(A), 0];
export const UPPER_LEN = 0.262;
export const FORE_LEN = 0.238;
export const THIGH_LEN = 0.41;
export const CALF_LEN = 0.40;
export const HIP_Y = 0.9;
export const HEAD_Y = 1.438;

/** Doigts dans le repère de la main : x vers les doigts, y dos de la main, z côté pouce. */
export const FINGER_SHAPE: Record<Finger, { base: V3; dir: V3; l1: number; l2: number; r1: number; r2: number }> = {
  thumb: { base: [0.022, -0.006, 0.030], dir: [0.66, -0.22, 0.72], l1: 0.040, l2: 0.034, r1: 0.0135, r2: 0.0112 },
  index: { base: [0.092, 0.000, 0.030], dir: [0.995, 0.0, 0.07], l1: 0.040, l2: 0.038, r1: 0.0106, r2: 0.0086 },
  middle: { base: [0.096, 0.002, 0.0095], dir: [1, 0.0, 0.01], l1: 0.044, l2: 0.041, r1: 0.0108, r2: 0.0088 },
  ring: { base: [0.092, 0.000, -0.0105], dir: [0.997, 0.0, -0.05], l1: 0.041, l2: 0.037, r1: 0.0103, r2: 0.0084 },
  pinky: { base: [0.083, -0.003, -0.0285], dir: [0.99, 0.0, -0.13], l1: 0.032, l2: 0.030, r1: 0.0092, r2: 0.0076 },
};

export interface FaceAnchors {
  eye: V3; // œil gauche, relatif à la tête
  eyeR: number;
  brow: V3;
  mouth: V3;
}

export const parentOf = (name: string): string | null => {
  const side = name.slice(-1);
  const base = name.slice(0, -1);
  if (name === 'hips') return null;
  if (name === 'spine') return 'hips';
  if (name === 'chest') return 'spine';
  if (name === 'neck') return 'chest';
  if (name === 'head') return 'neck';
  if (name === 'jaw') return 'head';
  if (base === 'clav') return 'chest';
  if (base === 'upper') return `clav${side}`;
  if (base === 'fore') return `upper${side}`;
  if (base === 'hand') return `fore${side}`;
  if (base === 'thigh') return 'hips';
  if (base === 'calf') return `thigh${side}`;
  if (base === 'foot') return `calf${side}`;
  if (['brow', 'lid', 'low', 'eye', 'mouth'].includes(base)) return 'head';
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
export function restPositions(build: Build, face: FaceAnchors): Record<string, V3> {
  const r: Record<string, V3> = {
    hips: [0, HIP_Y, 0], spine: [0, 1.0, 0], chest: [0, 1.13, -0.005], neck: [0, 1.36, -0.012], head: [0, HEAD_Y, 0],
  };
  const head = r.head!;
  r.jaw = add(head, [0, 0.07, 0.0]);
  const left: Record<string, V3> = {};
  left.clav = [0.03, 1.335, 0];
  left.upper = [build.shoulder, 1.335, -0.012];
  left.fore = add(left.upper, ARM_DIR, UPPER_LEN);
  left.hand = add(left.fore, ARM_DIR, FORE_LEN);
  for (const f of FINGERS) {
    const s = FINGER_SHAPE[f];
    left[`${f}1`] = handToBody(left.hand, s.base);
    left[`${f}2`] = handToBody(left.hand, add(s.base, s.dir, s.l1));
  }
  left.thigh = [0.088, HIP_Y - 0.02, 0];
  left.calf = [0.092, HIP_Y - 0.02 - THIGH_LEN, 0.004];
  left.foot = [0.094, HIP_Y - 0.02 - THIGH_LEN - CALF_LEN, -0.012];
  left.brow = add(head, face.brow);
  left.lid = left.low = left.eye = add(head, face.eye);
  left.mouth = add(head, face.mouth);
  for (const [k, v] of Object.entries(left)) {
    r[`${k}L`] = v;
    r[`${k}R`] = flip(v);
  }
  return r;
}

/** Emplacements de matière d'un personnage ; la palette leur donne couleur et texture. */
export const SLOTS = [
  'skin', 'lips', 'eye', 'hair', 'brow', 'lash', 'top', 'topTrim', 'shirt', 'tie', 'trousers', 'shoes', 'metal', 'accent',
  'hat', 'hatBand', 'pearl', 'lid', 'vest',
] as const;
export type Slot = (typeof SLOTS)[number];
