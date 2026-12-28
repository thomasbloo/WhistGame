/** Définition des personnages : morphologie, visage, coiffure et tenues. */
import { box, cone, cut, ellipsoid, mirror, mix, sphere, union, type Sdf } from '../lib/sdf';
import type { Build, Slot, V3 } from '../../src/scene/characters/skeleton';
import {
  bowTie, belt, buttons, chain, collar, garland, hands, hood, lapels, longTie, pocketSquare, shoes, skin, sleeves, suspenders, top, trousers, watch, watchChain,
  type BodyDef, type Ctx,
} from './body';
import { band, hull, lock, ring, round, taper, type Row } from './forms';
import { mirrorHull, type HeadCtx, type HeadDef, type Part } from './head';

export interface PersonDef {
  id: string;
  build: Build;
  body: BodyDef;
  head: HeadDef;
  hair: (h: HeadCtx) => Part[];
  /** Cinq tenues : casino, ville, années 1920, tropiques, terrasse (une ou deux pour les figurants). */
  outfits: ((c: Ctx, h: HeadCtx) => Part[])[];
}
const A = (...r: number[]): [number, number, number][] => r.map((v, i) => [i / (r.length - 1), v, v]);
const flipX = (p: V3[]): V3[] => p.map(([x, y, z]) => [-x, y, z]);
const both = (p: V3[], w: (t: number) => number, th: (t: number) => number, out: V3, n?: number): Sdf => mirror(lock(p, w, th, out, n));
/** Volume du crâne gonflé, limité à la zone chevelue. */
const cap = (h: HeadCtx, off: number, keep: Sdf): Sdf => (x, y, z) => Math.max(h.skull(x, y, z) - off, keep(x, y, z));

// ————————————————————————————————————————————————— Accessoires de tête

function glasses(h: HeadCtx, o: { y: number; w: number; h: number; gap: number; tilt?: number; round?: boolean; dz?: number; ear: number }): Part[] {
  const z0 = h.z(o.gap + o.w * 0.5, o.y) + (o.dz ?? 0.03), t = o.tilt ?? 0;
  const cx = o.gap + o.w / 2;
  const plane = (x: number, y: number, z: number) => z - z0 + Math.abs(x) * 0.22 - (y - o.y) * t;
  const frame = (g: number): Sdf => (x, y) => {
    const ax = Math.abs(x) - cx, ay = y - o.y;
    return o.round ? Math.hypot(ax, ay) - o.w / 2 - g : Math.max(Math.abs(ax) - o.w / 2, Math.abs(ay) - o.h / 2, (Math.abs(ax) + Math.abs(ay)) * 0.72 - (o.w + o.h) * 0.31) - g;
  };
  const f0 = frame(0), f1 = frame(0.0055);
  const rim: Sdf = (x, y, z) => Math.max(Math.abs(plane(x, y, z)) - 0.0035, f1(x, y, z), -f0(x, y, z));
  const zc = z0 - (o.gap + o.w) * 0.22;
  const bridge = lock([[-o.gap - 0.004, o.y + o.h * 0.18, z0], [0, o.y + o.h * 0.30, z0 + 0.008], [o.gap + 0.004, o.y + o.h * 0.18, z0]], () => 0.0035, () => 0.0035, [0, 0, 1], 2);
  const temple = mirror(lock([[o.gap + o.w, o.y + o.h * 0.2, zc], [o.ear + 0.006, o.y + 0.01, zc * 0.4], [o.ear + 0.004, o.y - 0.005, -0.01]], () => 0.004, () => 0.003, [1, 0, 0], 2));
  return [
    h.part('gold', union(rim, bridge, temple), { h: 0.0026, err: 0.0009, thin: true }),
    h.part('lens', (x, y, z) => Math.max(Math.abs(plane(x, y, z)) - 0.0022, f0(x, y, z)), { h: 0.0022, err: 0.0012, thin: true, soft: 0 }),
  ];
}
/** Chapeau à bord : [hauteur de base, hauteur de calotte, rayon, bord]. */
function brimHat(h: HeadCtx, o: { y: number; tall: number; rx: number; rz: number; brim: number; dz: number; tilt?: number; pinch?: number; band?: number; droop?: number }): Part[] {
  const tl = o.tilt ?? 0;
  const T = (f: Sdf): Sdf => (x, y, z) => f(x, y - o.y - z * tl, z - o.dz);
  const crown: Sdf = (x, y, z) => {
    const k = 1 - 0.16 * (y / o.tall);
    const q = Math.hypot(x / (o.rx * k), z / (o.rz * k));
    const dent = (o.pinch ?? 0) * Math.exp(-((x / 0.03) ** 2)) + (o.pinch ?? 0) * 0.7 * Math.exp(-(((z - o.rz * 0.8) / 0.05) ** 2 + ((Math.abs(x) - 0.055) / 0.03) ** 2));
    return Math.max((q - 1) * o.rx * k * 0.85, y - o.tall + dent, -y - 0.004) - 0.004;
  };
  const brim: Sdf = (x, y, z) => {
    const q = Math.hypot(x / (o.rx + o.brim), z / (o.rz + o.brim));
    const yy = y - 0.030 * (o.droop ?? 1) * (x / (o.rx + o.brim)) ** 2 + 0.018 * Math.max(0, z / (o.rz + o.brim)) ** 2;
    return Math.max((q - 1) * o.rx * 0.9, Math.abs(yy) - 0.005);
  };
  const band: Sdf = (x, y, z) => Math.max(crown(x, y, z) - 0.004, Math.abs(y - (o.band ?? 0.022)) - (o.band ?? 0.022) * 0.85);
  return [h.part('hat', T(union(crown, brim)), { h: 0.0055, err: 0.003, soft: 0.2 }), h.part('hatBand', T(band), { h: 0.0045, err: 0.002, thin: true })];
}

/** Béret : galette souple penchée d'un côté, et sa queue. */
function beret(h: HeadCtx, o: { y: number; r: number; z: number; lean: number }): Part[] {
  const c: V3 = [o.lean, o.y, o.z], k = o.lean / 0.11;
  const T = (f: Sdf): Sdf => (x, y, z) => f(x - c[0], y - c[1] + k * (x - c[0]) + 0.12 * (z - c[2]), z - c[2]);
  const pan = T(ellipsoid([0, 0, 0], [o.r, 0.056, o.r]));
  // Coiffe ajustée au crâne sous la galette
  const rim: Sdf = (x, y, z) => Math.max(h.skull(x, y, z) - 0.017, c[1] - 0.062 - k * (x - c[0]) * 0.5 - 0.12 * (z - c[2]) - y);
  return [h.part('hat', union(round(0.010, pan, rim), T(cone([0, 0.048, 0], [0.004, 0.080, 0], 0.008, 0.005))), { h: 0.0055, err: 0.003, soft: 0.2 })];
}
/** Écharpe : tour de cou et pan tombant sur la poitrine. */
function scarf(c: Ctx, y: number, r: number, th: number, end: [number, number, number]): Part[] {
  const front = (x: number, yy: number) => { let z = 0.5; while (z > -0.1 && c.torso(x, yy, z) > end[2]) z -= 0.002; return z; };
  const x0 = Math.sign(end[0]) * r * 0.45, pts = Array.from({ length: 5 }, (_, i): V3 => { const t = i / 4, x = x0 + (end[0] - x0) * t, yy = y - 0.02 + (end[1] - y + 0.02) * t; return [x, yy, front(x, yy)]; });
  const nk: Part['weights'] = () => [['chest', 0.75], ['neck', 0.25]];
  return [
    c.part('accent', union(ring([0, y, 0.008], [0, 1, 0.24], r, th * 0.72, 1.5), ring([0, y + th * 0.75, 0.0], [0.08, 1, 0.20], r * 0.93, th * 0.55, 1.4)), { h: 0.0055, err: 0.003, weights: nk }),
    c.part('accent', lock(pts, (t) => th * (1.05 + 0.25 * t), () => 0.009, [0, 0.1, 1], 2.4), { h: 0.0050, err: 0.0026 }),
  ];
}
/** Pans de manteau : suivent les cuisses quand le personnage s'assoit. */
const tails = (c: Ctx, from: number): Part['weights'] => (x, y, z) => {
  if (y > from) return c.weights(x, y, z);
  const k = Math.min(1, (from - y) / 0.16), l = 0.5 + 0.5 * Math.max(-1, Math.min(1, x / 0.07));
  return [['hips', 1 - k * 0.9], ['thighL', k * 0.9 * l], ['thighR', k * 0.9 * (1 - l)]];
};
/** Imperméable long, taillé pour le gabarit féminin. */
const trench = (c: Ctx): Part[] => {
  const rows: Row[] = [[0.52, 0.190, 0.145, -0.160], [0.70, 0.172, 0.122, -0.145], [0.88, 0.150, 0.098, -0.128], [0.96, 0.125, 0.080, -0.100], ...VJ.slice(2)];
  return [
    ...skin(c, { chest: 1.24 }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.005, hem: 1.05, neck: 0.042 }),
    { ...top(c, 'top', { off: 0.013, rows, hem: 0.54, v: { yB: 1.14, w: 0.092 }, neck: 0.054, open: -0.012, flare: 0.020, err: 0.003 }), weights: tails(c, 0.90) }, lapels(c, 'lapel', { off: 0.013, rows, yB: 1.14, w: 0.092, width: 0.060 }),
    ...sleeves(c, 'top', { end: 0.47, off: 0.014, puff: 0.006, cuff: { slot: 'top', w: 0.028, off: 0.006 } }), ...belt(c, 'belt', 1.050, 0.017, 0.026, 'gold'),
    buttons(c, 'button', [[0.038, 1.115], [-0.038, 1.115], [0.045, 0.985], [-0.045, 0.985]], 0.017, 0.0085), ...scarf(c, 1.330, 0.052, 0.015, [-0.035, 1.235, 0.020]),
    ...trousers(c, { waist: 1.0, hem: 0.12, thigh: A(0.072, 0.064, 0.050), calf: A(0.049, 0.048, 0.036) }), ...shoes(c, 'heel', 1.0),
  ];
};

// ————————————————————————————————————————————————— Bruno

const brunoHair = (h: HeadCtx, hat = false): Part[] => {
  const blobs: [number, number, number, number][] = [
    [0, 0.375, 0.095, 0.062], [0.075, 0.37, 0.085, 0.058], [0.13, 0.325, 0.05, 0.056], [0.155, 0.27, -0.005, 0.054], [0.165, 0.215, -0.045, 0.052], [0.13, 0.17, -0.075, 0.05],
    [0.045, 0.405, 0.02, 0.066], [0.11, 0.365, -0.02, 0.064], [0.13, 0.30, -0.08, 0.066], [0.105, 0.225, -0.115, 0.062], [0.05, 0.38, -0.085, 0.07], [0.055, 0.29, -0.14, 0.072],
    [0.045, 0.20, -0.135, 0.062], [0.05, 0.14, -0.10, 0.046],
  ];
  const s = blobs.filter(([, y]) => !hat || y < 0.31).flatMap(([x, y, z, r]) => [sphere([x, y, z], r), sphere([-x * 0.96, y + 0.008, z - 0.006], r * 0.97)]);
  const wave: Sdf = (x, y, z) => 0.007 * Math.sin(x * 62 + 1) * Math.sin(y * 58) * Math.sin(z * 60 + 2);
  const mass = round(0.022, ...s, ellipsoid([0, 0.28, -0.045], [0.12, 0.12, 0.11]));
  const face = hull([[-0.108, 0.10, 0.02], [0.108, 0.10, 0.02], [-0.108, 0.10, 0.3], [0.108, 0.10, 0.3], [-0.095, 0.325, 0.30], [0.095, 0.325, 0.30], [-0.095, 0.318, 0.07], [0.095, 0.318, 0.07], [-0.03, 0.345, 0.3], [0.03, 0.345, 0.3], [-0.03, 0.345, 0.05], [0.03, 0.345, 0.05]]);
  const burn = mirror(hull([[0.10, 0.27, 0.06], [0.124, 0.27, 0.03], [0.10, 0.27, 0.005], [0.122, 0.155, 0.045], [0.10, 0.15, 0.06], [0.10, 0.165, 0.01], [0.128, 0.21, 0.02]], 0.002));
  return [h.part('hair', union((x, y, z) => Math.max(mass(x, y, z) + wave(x, y, z), -face(x, y, z)), burn), { h: 0.0065, err: 0.0065, tris: 460 })];
};
const BRUNO: PersonDef = {
  id: 'bruno',
  build: {
    hipY: 0.76, hipX: 0.085, spineY: 0.88, chestY: 1.08, shoulder: [0.455, 1.31, -0.01], neckY: 1.425, neckZ: 0.0, chinY: 1.43, headZ: 0.04,
    upper: 0.40, fore: 0.315, hand: 1.72, thigh: 0.335, calf: 0.31, chestZ: 0.31, girth: 0.66,
  },
  body: {
    torso: [
      [0.68, 0.10, 0.08, -0.09], [0.76, 0.145, 0.11, -0.12], [0.86, 0.150, 0.125, -0.12], [0.98, 0.215, 0.205, -0.17], [1.10, 0.305, 0.275, -0.22, 2.7],
      [1.24, 0.385, 0.305, -0.255, 2.8], [1.35, 0.405, 0.27, -0.265, 2.7], [1.43, 0.33, 0.17, -0.20], [1.475, 0.17, 0.07, -0.12],
    ],
    neck: [0.10, 0.125], delt: 0.14, n: 2.7,
    upper: [[0, 0.135, 0.13], [0.45, 0.142, 0.135], [1, 0.115, 0.11]], fore: [[0, 0.118, 0.115], [0.28, 0.158, 0.145], [0.7, 0.122, 0.108], [1, 0.090, 0.076]],
    thigh: A(0.082, 0.074, 0.055), calf: A(0.054, 0.056, 0.042),
  },
  head: {
    skull: [[0.06, 0.112, 0.17, -0.02, 3], [0.12, 0.124, 0.185, -0.075, 3], [0.18, 0.117, 0.168, -0.11, 3], [0.245, 0.112, 0.158, -0.125, 2.8], [0.32, 0.108, 0.150, -0.125], [0.385, 0.080, 0.10, -0.09], [0.42, 0.03, 0.04, -0.04]],
    add: [mirrorHull([[0.128, 0.128, 0.262], [0.150, 0.052, 0.250], [0.118, 0.002, 0.225], [0.152, 0.118, 0.06], [0.128, 0.028, 0.055], [0.130, 0.155, 0.05], [0.105, 0.150, 0.200], [0, 0.118, 0.292], [0, 0.045, 0.285], [0, -0.004, 0.24]], 0.006)],
    addK: 0.010,
    eye: { x: 0.053, y: 0.243, r: 0.031, open: 0.34, low: 0.40, tilt: 0.20, lash: 0.0034 },
    brow: { pts: [[0.016, 0.264], [0.046, 0.280], [0.078, 0.296], [0.100, 0.296]], h: 0.038, t: 0.020, tip: 0.86 },
    nose: [[0, 0.262, 0.15], [0.013, 0.250, 0.152], [0, 0.205, 0.228], [0.022, 0.196, 0.218], [0.033, 0.178, 0.172], [0, 0.172, 0.215], [0.020, 0.172, 0.205], [0.030, 0.186, 0.150], [0, 0.18, 0.14]],
    ear: { x: 0.112, y: 0.205, z: 0.0, s: 0.072 },
    mouth: { kind: 'line', w: 0.078, y: 0.140, curve: 0.020, skew: 0.010, r: 0.0034 },
    blush: [[0, 0.19, 0.035, 0.5], [0.075, 0.19, 0.03, 0.25]],
  },
  hair: (h) => brunoHair(h),
  outfits: [
    // Casino : gilet bordeaux, manches roulées.
    (c) => [
      ...skin(c, { arms: 0.36, chest: 1.18 }), ...hands(c),
      top(c, 'shirt', { off: 0.006, hem: 1.0, v: { yB: 1.21, w: 0.10 }, neck: 0.12 }), ...sleeves(c, 'shirt', { end: 0.36, off: 0.016, puff: 0.012, cuff: { slot: 'shirt', w: 0.085, off: 0.022 } }),
      ...collar(c, 'shirt', { r: 0.128, front: 0.215, back: 0.055, off: 0.017, gap: 0.028, slope: 0.62, top: 1.49 }),
      top(c, 'top', { off: 0.017, hem: 0.835, v: { yB: 1.135, w: 0.215 }, neck: 0.165, points: 0.035, sleeveless: 0.36 }),
      buttons(c, 'gold', [[0.004, 1.075], [0.004, 0.985], [0.004, 0.90]], 0.017, 0.013),
      c.part('topTrim', (x, y, z) => (z < 0 ? Math.max(Math.abs(c.torso(x, y, z) - 0.02) - 0.005, Math.abs(y - 0.93) - 0.017, Math.abs(x) - 0.085) : 1), { h: 0.005, err: 0.0015, thin: true }),
      c.part('gold', union(...[-0.045, 0.045].map((x) => { let z = -0.5; while (c.torso(x, 0.93, z) > 0.026) z += 0.001; return ellipsoid([x, 0.93, z], [0.011, 0.011, 0.006]); })), { h: 0.003, err: 0.0012, thin: true }),
      ...trousers(c, { waist: 0.88, hem: 0.105, thigh: A(0.092, 0.082, 0.064), calf: A(0.063, 0.064, 0.058), cuff: { h: 0.03, off: 0.008 } }), ...shoes(c, 'oxford', 1.35, 0.5),
    ],
    // Ville : débardeur, jogging, baskets montantes.
    (c) => [
      ...skin(c, { arms: -0.2, chest: 1.05, torso: false }), ...hands(c),
      top(c, 'top', { off: 0.012, hem: 0.76, neck: 0.215, sleeveless: 0.315 }), chain(c, 'gold', 0.155, 0.01, 0.008, 0.17),
      ...trousers(c, { waist: 0.84, hem: 0.115, thigh: A(0.110, 0.104, 0.080), calf: A(0.080, 0.078, 0.054), cuff: { h: 0.04, off: 0.006 }, cargo: false }), ...shoes(c, 'hightop', 1.32), watch(c),
      c.part('accent', mirror((x, y, z) => { const d = Math.abs(Math.abs(x) - 0.165) - 0.008; return Math.max(Math.abs(c.legs(x, y, z) - 0.028) - 0.004, d, y - 0.7, 0.16 - y); }), { h: 0.005, err: 0.002 }),
    ],
    // Années 1920 : costume rayé de caïd, cravate et borsalino.
    (c, h) => {
      const rows: Row[] = c.d.torso.map((r) => (r[0] < 0.9 ? [r[0], r[1] + 0.045, r[2] + 0.03, r[3] - 0.03, r[4] ?? 2.4] : r));
      return [
        ...skin(c, { chest: 1.25 }), ...hands(c), top(c, 'shirt', { off: 0.006, hem: 1.02, v: { yB: 1.40, w: 0.04 }, neck: 0.12 }),
        ...collar(c, 'shirt', { r: 0.128, front: 0.09, back: 0.05, gap: 0.01, slope: 0.35, top: 1.475 }), longTie(c, 'tie', 1.03, 0.006, 0.045),
        top(c, 'top', { off: 0.022, rows, hem: 0.70, v: { yB: 1.03, w: 0.21 }, neck: 0.155, open: -0.02 }), lapels(c, 'lapel', { off: 0.022, rows, yB: 1.03, w: 0.21, width: 0.095 }),
        ...sleeves(c, 'top', { end: 0.695, off: 0.022, cuff: undefined as never }), ...sleeves(c, 'shirt', { end: 0.72, off: 0.012, from: 0.62 }),
        buttons(c, 'gold', [[0.05, 0.98], [-0.05, 0.98], [0.05, 0.88], [-0.05, 0.88]], 0.026, 0.012), pocketSquare(c, 'accent', 0.235, 1.215, 0.024),
        ...trousers(c, { waist: 0.86, hem: 0.095, thigh: A(0.105, 0.098, 0.084), calf: A(0.084, 0.082, 0.078), creased: true }), ...shoes(c, 'oxford', 1.35, 0.5),
        ...brimHat(h, { y: 0.325, tall: 0.135, rx: 0.158, rz: 0.168, brim: 0.085, dz: -0.012, tilt: -0.06, pinch: 0.028, band: 0.024 }),
      ];
    },
    // Tropiques : chemise ouverte à fleurs, short, sandales.
    (c) => [
      ...skin(c, { arms: 0.2, chest: 0.80, legs: 0.2, torso: true }), ...hands(c),
      top(c, 'top', { off: 0.016, hem: 0.72, v: { yB: 1.02, w: 0.24 }, neck: 0.17, open: 0.028, flare: 0.03 }), ...sleeves(c, 'top', { end: 0.30, off: 0.022, puff: 0.012, cuff: { slot: 'top', w: 0.035, off: 0.012 } }),
      ...collar(c, 'top', { r: 0.14, front: 0.13, back: 0.06, gap: 0.075, slope: 0.7, top: 1.465, stand: false }), ...garland(c, 0.24, 0.02),
      ...trousers(c, { waist: 0.86, hem: 0.44, thigh: A(0.112, 0.112, 0.112), cuff: { h: 0.045, off: 0.008 } }), ...shoes(c, 'sandal', 1.3),
    ],
    // Terrasse : marinière, foulard noué et pantalon retroussé.
    (c, h) => [
      ...skin(c, { arms: 0.42, chest: 1.26 }), ...hands(c), top(c, 'top', { off: 0.016, hem: 0.755, neck: 0.165 }), ...sleeves(c, 'top', { end: 0.42, off: 0.016, puff: 0.006, cuff: { slot: 'top', w: 0.06, off: 0.012 } }),
      ...scarf(c, 1.452, 0.196, 0.034, [0.07, 1.25, 0.024]),
      ...trousers(c, { waist: 0.84, hem: 0.20, thigh: A(0.104, 0.096, 0.080), calf: A(0.080, 0.078, 0.070), cuff: { h: 0.045, off: 0.010 } }), ...shoes(c, 'sneaker', 1.3), watch(c),
      ...beret(h, { y: 0.392, r: 0.168, z: -0.030, lean: 0.034 }),
    ],
  ],
};

// ————————————————————————————————————————————————— Victoria

const victoriaHair = (h: HeadCtx, scarf = false): Part[] => {
  const cap0 = cap(h, 0.010, (x, y, z) => Math.max(0.205 - 0.9 * Math.max(0, 0.055 - z) * 1.5 - y + 1.3 * Math.max(0, Math.abs(x) - 0.035) * (z > 0.02 ? 0.35 : 0), z - 0.115));
  const W = (a: number, b: number) => (t: number) => mix(a, b, Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.6);
  const rolls: V3[][] = [
    [[0.0, 0.222, 0.085], [0.0, 0.285, 0.055], [0.0, 0.345, -0.03], [0.0, 0.365, -0.14], [0, 0.30, -0.255], [0, 0.19, -0.285]],
    [[0.045, 0.215, 0.078], [0.062, 0.275, 0.045], [0.075, 0.330, -0.04], [0.078, 0.340, -0.14], [0.065, 0.265, -0.24], [0.045, 0.155, -0.255]],
    [[0.080, 0.185, 0.045], [0.100, 0.235, 0.010], [0.118, 0.280, -0.06], [0.120, 0.275, -0.15], [0.095, 0.195, -0.215], [0.055, 0.105, -0.205]],
    [[0.098, 0.150, 0.005], [0.112, 0.180, -0.035], [0.125, 0.200, -0.09], [0.115, 0.180, -0.15], [0.080, 0.115, -0.17], [0.03, 0.065, -0.15]],
  ];
  const twist = (f: Sdf): Sdf => (x, y, z) => f(x, y, z) + 0.0012 * Math.sin((y - z) * 60);
  const parts: Sdf[] = rolls.map((r, i) => {
    const l = lock(r, W(0.022, 0.050 - i * 0.004), W(0.020, 0.046 - i * 0.003), [0, 1, 0.4], 2.2);
    return twist(i ? mirror(l) : l);
  });
  const core = ellipsoid([0, 0.215, -0.12], [0.098, 0.115, 0.125]);
  const edge = both([[0.092, 0.185, 0.052], [0.099, 0.150, 0.042], [0.096, 0.112, 0.045]], taper(0.012, 0.012, 0.3), () => 0.006, [1, 0, 0]);
  const at = (i: number, t0: number, t1: number) => band(rolls[i]!, W(0.022, 0.050 - i * 0.004), W(0.020, 0.046 - i * 0.003), [0, 1, 0.4], t0, t1);
  const gold = scarf ? [] : [at(0, 0.30, 0.40), mirror(at(1, 0.52, 0.62)), mirror(at(2, 0.28, 0.38)), mirror(at(3, 0.42, 0.53))];
  const E = h.anchors.ear;
  const out = [
    h.part('hair', union(cap0, edge), { h: 0.0045, err: 0.003, soft: 0.1 }),
    h.part('hair', round(0.004, core, ...parts), { h: 0.0065, err: 0.006, tris: 700 }),
  ];
  if (gold.length) out.push(h.part('gold', union(...gold), { h: 0.0042, err: 0.0016, thin: true }));
  for (const s of [1, -1]) out.push(h.part('gold', ring([(E[0] + 0.012) * s, E[1] - 0.045, E[2]], [1, 0, 0.25 * s], 0.040, 0.0075), { h: 0.0036, err: 0.0014, weights: () => [[s > 0 ? 'ringL' : 'ringR', 1]] }));
  return out;
};
const VJ: Row[] = [
  [0.86, 0.150, 0.095, -0.135], [0.93, 0.142, 0.085, -0.125], [1.055, 0.086, 0.068, -0.062], [1.13, 0.100, 0.086, -0.068], [1.205, 0.122, 0.112, -0.078],
  [1.27, 0.140, 0.088, -0.082, 2.8], [1.315, 0.122, 0.052, -0.072], [1.345, 0.05, 0.03, -0.045],
];
const VICTORIA: PersonDef = {
  id: 'victoria',
  build: {
    hipY: 0.905, hipX: 0.068, spineY: 1.0, chestY: 1.12, shoulder: [0.138, 1.285, -0.006], neckY: 1.335, neckZ: -0.010, chinY: 1.425, headZ: 0.012,
    upper: 0.25, fore: 0.245, hand: 1.12, thigh: 0.40, calf: 0.385, chestZ: 0.115, girth: 0.32,
  },
  body: {
    torso: [
      [0.80, 0.095, 0.065, -0.085], [0.885, 0.128, 0.075, -0.115], [0.95, 0.122, 0.07, -0.10], [1.05, 0.078, 0.062, -0.056], [1.13, 0.094, 0.082, -0.064],
      [1.205, 0.116, 0.108, -0.074], [1.27, 0.124, 0.084, -0.078], [1.315, 0.10, 0.048, -0.066], [1.345, 0.045, 0.028, -0.042],
    ],
    neck: [0.033, 0.037], delt: 0.038, upper: A(0.036, 0.034, 0.029), fore: A(0.030, 0.031, 0.021), thigh: A(0.066, 0.058, 0.043), calf: A(0.043, 0.042, 0.027),
  },
  head: {
    skull: [
      [0.0, 0.034, 0.122, 0.055, 2.6], [0.022, 0.054, 0.128, 0.015, 2.6], [0.055, 0.076, 0.122, -0.035, 2.5], [0.095, 0.092, 0.118, -0.075, 2.5], [0.135, 0.099, 0.110, -0.095, 2.5],
      [0.18, 0.099, 0.103, -0.10], [0.225, 0.090, 0.085, -0.10], [0.27, 0.060, 0.04, -0.075], [0.288, 0.02, 0.01, -0.03],
    ],
    add: [mirror(ellipsoid([0.056, 0.102, 0.085], [0.034, 0.022, 0.03]))], addK: 0.02,
    eye: { x: 0.043, y: 0.139, r: 0.0265, open: 0.26, low: 0.30, tilt: 0.30, wing: true, lash: 0.0042 },
    brow: { pts: [[0.014, 0.171], [0.036, 0.184], [0.064, 0.196], [0.088, 0.180]], h: 0.0165, t: 0.009, tip: 0.35 },
    nose: [[0, 0.152, 0.104], [0.007, 0.146, 0.104], [0, 0.108, 0.150], [0.010, 0.103, 0.143], [0.019, 0.095, 0.122], [0, 0.094, 0.140], [0.017, 0.106, 0.112], [0, 0.1, 0.10]],
    ear: { x: 0.092, y: 0.118, z: -0.008, s: 0.056 },
    mouth: { kind: 'line', w: 0.040, y: 0.066, curve: 0.007, skew: 0.004, lip: 0.0125, r: 0.0018 },
    blush: [[0.068, 0.108, 0.025, 0.65], [0, 0.10, 0.02, 0.3]],
  },
  hair: (h) => victoriaHair(h),
  outfits: [
    // Casino : smoking ivoire à revers noirs.
    (c) => [
      ...skin(c, { chest: 1.30 }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.005, hem: 1.08, neck: 0.040 }),
      ...collar(c, 'shirt', { r: 0.043, front: 0.036, back: 0.03, gap: 0.004, slope: 0.4, top: 1.392, thick: 0.0035 }), bowTie(c, 'tie', 1.0, 1.352),
      top(c, 'top', { off: 0.010, rows: VJ, hem: 0.87, v: { yB: 1.115, w: 0.078 }, neck: 0.052, open: -0.012, openSlope: 0.55, err: 0.003 }), lapels(c, 'lapel', { off: 0.010, rows: VJ, yB: 1.112, w: 0.078, width: 0.052, notch: 0.74 }),
      ...sleeves(c, 'top', { end: 0.475, off: 0.011, cuff: undefined as never }), buttons(c, 'button', [[0, 1.085], [0, 1.035]], 0.013, 0.008), buttons(c, 'button', [[0, 1.255], [0, 1.205]], 0.006, 0.006),
      c.part('button', mirror(union(...[0.42, 0.445].map((u) => { const S = c.b.shoulder; return sphere([S[0] + 0.643 * u + 0.027, S[1] - 0.766 * u + 0.023, 0.006], 0.006); }))), { h: 0.003, err: 0.001, thin: true }),
      pocketSquare(c, 'gold', 0.082, 1.222, 0.012, VJ),
      ...trousers(c, { waist: 0.98, hem: 0.13, thigh: A(0.073, 0.066, 0.052), calf: A(0.051, 0.049, 0.036), creased: true }), ...shoes(c, 'heel', 1.0),
    ],
    // Ville : blouson de cuir court, maillot doré, jean droit.
    (c) => [
      ...skin(c, { chest: 1.14 }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.005, hem: 0.92, neck: 0.075 }), chain(c, 'gold', 0.075, 0.008, 0.004, 0.058),
      top(c, 'top', { off: 0.017, hem: 0.99, neck: 0.058, open: 0.032, v: { yB: 1.10, w: 0.09 } }), ...sleeves(c, 'top', { end: 0.47, off: 0.016, puff: 0.006, cuff: { slot: 'topTrim', w: 0.03, off: 0.003 } }),
      lapels(c, 'topTrim', { off: 0.017, yB: 1.10, w: 0.09, width: 0.05 }), ...belt(c, 'belt', 0.985, 0.013, 0.012, 'gold'),
      ...trousers(c, { waist: 1.0, hem: 0.115, thigh: A(0.075, 0.069, 0.058), calf: A(0.058, 0.058, 0.052), cuff: { h: 0.035, off: 0.006 } }), ...shoes(c, 'sneaker', 1.05),
    ],
    // Années 1920 : robe à perles, sautoir et bandeau.
    (c, h) => {
      const rows: Row[] = [[0.66, 0.165, 0.115, -0.13], [0.80, 0.150, 0.105, -0.125], [0.90, 0.138, 0.09, -0.12], [1.02, 0.100, 0.075, -0.075], [1.12, 0.103, 0.09, -0.07], [1.205, 0.118, 0.112, -0.076], [1.27, 0.125, 0.084, -0.08], [1.315, 0.10, 0.05, -0.066]];
      return [
        ...skin(c, { arms: -0.1, chest: 1.10, legs: 0.12 }), ...hands(c, 'skin', 'accent2'), top(c, 'top', { off: 0.008, rows, hem: 0.68, neck: 0.04, v: { yB: 1.165, w: 0.13 }, sleeveless: 0.105 }),
        c.part('topTrim', (x, y, z) => { const a = Math.atan2(x, z) * 9; const r = 0.115 + 0.03 * Math.abs(Math.sin(a)); return Math.max(Math.hypot(x, z * 1.18) - 0.172 - 0.006 * Math.sin(a * 6), y - 0.70, 0.70 - r - y, 0.135 - Math.hypot(x, z * 1.18)); }, { h: 0.0065, err: 0.003 }),
        ...belt(c, 'accent', 0.905, 0.022, 0.016), chain(c, 'accent', 0.20, 0.014, 0.0065, 0.085), chain(c, 'accent', 0.11, 0.012, 0.0055, 0.065),
        h.part('accent', (x, y, z) => Math.max(Math.abs(h.skull(x, y, z) - 0.013) - 0.004, Math.abs(y - 0.212 - z * 0.12) - 0.011), { h: 0.0038, err: 0.0018 }),
        h.part('accent2', lock([[0.098, 0.215, 0.03], [0.125, 0.29, 0.03], [0.13, 0.38, 0.0], [0.115, 0.43, -0.05]], taper(0.006, 0.032, 0.5), () => 0.004, [1, 0, 0.3]), { h: 0.004, err: 0.002 }),
        c.part('accent2', mirror((x, y, z) => { const u = c.armU(x, y); return Math.max(c.arms(x, y, z) - 0.006, 0.18 - u); }), { h: 0.005, err: 0.002 }), ...shoes(c, 'heel', 1.0),
      ];
    },
    // Tropiques : haut noué, pantalon fluide.
    (c) => [
      ...skin(c, { arms: 0.0, chest: 0.98, torso: false }), ...hands(c, 'skin', 'accent2'), top(c, 'top', { off: 0.011, hem: 1.055, v: { yB: 1.145, w: 0.13 }, neck: 0.055 }),
      ...sleeves(c, 'top', { end: 0.115, off: 0.014, puff: 0.012 }), c.part('top', union(hull([[-0.012, 1.075, 0.07], [0.012, 1.075, 0.07], [0, 1.09, 0.095], [0, 1.055, 0.095], [0.01, 1.07, 0.10], [-0.01, 1.07, 0.10]], 0.004), both([[0.008, 1.07, 0.088], [0.035, 1.05, 0.095], [0.05, 1.015, 0.092]], taper(0.006, 0.016, 0.7), () => 0.005, [0, 0, 1])), { h: 0.0036, err: 0.0016 }),
      ...collar(c, 'top', { r: 0.05, front: 0.06, back: 0.035, gap: 0.035, slope: 0.7, top: 1.36, stand: false }), chain(c, 'gold', 0.06, 0.006, 0.004, 0.055),
      ...trousers(c, { waist: 0.99, hem: 0.10, thigh: A(0.082, 0.084, 0.090), calf: A(0.090, 0.097, 0.106), creased: true }), ...belt(c, 'belt', 0.985, 0.014, 0.014, 'gold'), ...shoes(c, 'sandal', 1.0),
    ],
    // Terrasse : imperméable ceinturé et foulard de soie.
    (c) => trench(c),
  ],
};

// ————————————————————————————————————————————————— Marcel

const marcelHair = (h: HeadCtx, hat = false): Part[] => {
  const wing = (p: V3[], w: number, th: number) => both(p, taper(w * 0.7, w, 0.35), taper(th * 0.8, th, 0.3), [0, 0.3, -1], 1.7);
  const back = cap(h, 0.016, (x, y, z) => Math.max(z + 0.015 - 0.1 * Math.abs(x), y - (hat ? 0.16 : 0.205), 0.055 - y));
  const side = mirror(ellipsoid([0.108, 0.150, -0.045], [0.030, 0.050, 0.055]));
  const curl = both([[0.0, 0.083, 0.170], [0.045, 0.082, 0.176], [0.095, 0.058, 0.158], [0.145, 0.048, 0.130], [0.190, 0.070, 0.112], [0.206, 0.110, 0.108], [0.190, 0.140, 0.112], [0.166, 0.138, 0.118], [0.166, 0.120, 0.12]], (t) => (t < 0.45 ? mix(0.018, 0.033, t / 0.45) : mix(0.033, 0.006, ((t - 0.45) / 0.55) ** 0.9)), (t) => (t < 0.45 ? mix(0.022, 0.027, t / 0.45) : mix(0.027, 0.006, (t - 0.45) / 0.55)), [0, 0.25, 1], 2);
  return [
    h.part('hair', round(0.008, back, side,
      wing([[0.095, 0.165, -0.03], [0.150, 0.190, -0.055], [0.200, 0.200, -0.065], [0.230, 0.240, -0.055], [0.226, 0.292, -0.045]], 0.036, 0.034),
      wing([[0.095, 0.125, -0.045], [0.155, 0.140, -0.075], [0.215, 0.145, -0.085], [0.258, 0.185, -0.075], [0.262, 0.232, -0.065]], 0.036, 0.036),
      wing([[0.085, 0.085, -0.055], [0.140, 0.085, -0.085], [0.195, 0.095, -0.095], [0.232, 0.120, -0.09]], 0.030, 0.032),
      wing([[0.05, 0.19, -0.10], [0.095, 0.200, -0.135], [0.135, 0.235, -0.150], [0.140, 0.275, -0.14]], 0.030, 0.026),
      wing([[0.03, 0.12, -0.115], [0.070, 0.115, -0.150], [0.115, 0.125, -0.175], [0.145, 0.155, -0.175]], 0.034, 0.03)), { h: 0.0055, err: 0.0042, tris: 820 }),
    h.part('beard', curl, { h: 0.0046, err: 0.0026, weights: (x) => { const s = Math.min(1, Math.abs(x) / 0.06); return [['head', 1 - s * 0.55], [x > 0 ? 'mouthL' : 'mouthR', s * 0.55]]; } }),
  ];
};
const M_SLEEVE = { end: 0.325, off: 0.016, puff: 0.012, cuff: { slot: 'shirt' as Slot, w: 0.06, off: 0.016 } };
const MARCEL: PersonDef = {
  id: 'marcel',
  build: {
    hipY: 0.765, hipX: 0.098, spineY: 0.90, chestY: 1.07, shoulder: [0.215, 1.238, -0.012], neckY: 1.335, neckZ: 0.005, chinY: 1.385, headZ: 0.035,
    upper: 0.31, fore: 0.225, hand: 1.18, thigh: 0.335, calf: 0.32, chestZ: 0.225, girth: 0.42,
  },
  body: {
    torso: [
      [0.665, 0.12, 0.10, -0.12], [0.76, 0.188, 0.155, -0.168], [0.88, 0.212, 0.212, -0.170], [0.98, 0.222, 0.225, -0.170], [1.10, 0.220, 0.190, -0.172],
      [1.21, 0.212, 0.140, -0.158], [1.29, 0.170, 0.09, -0.13], [1.345, 0.09, 0.05, -0.08],
    ],
    neck: [0.068, 0.078], delt: 0.064, upper: A(0.068, 0.066, 0.056), fore: A(0.058, 0.062, 0.050, 0.042), thigh: A(0.098, 0.092, 0.072), calf: A(0.070, 0.066, 0.048),
  },
  head: {
    skull: [
      [0.0, 0.070, 0.135, 0.02, 2.8], [0.03, 0.094, 0.148, -0.03, 2.8], [0.075, 0.108, 0.140, -0.075, 2.7], [0.125, 0.112, 0.133, -0.105], [0.18, 0.111, 0.130, -0.118], [0.235, 0.104, 0.112, -0.115],
      [0.28, 0.078, 0.07, -0.085], [0.309, 0.03, 0.015, -0.035],
    ],
    add: [mirrorHull([[0.012, 0.205, 0.142], [0.09, 0.212, 0.105], [0.02, 0.19, 0.135], [0.095, 0.192, 0.09], [0.05, 0.225, 0.10]], 0.006), mirror(ellipsoid([0.066, 0.115, 0.10], [0.035, 0.03, 0.028]))], addK: 0.014,
    eye: { x: 0.050, y: 0.172, r: 0.0265, open: 0.22, low: 0.32, tilt: 0.26, lash: 0.003 },
    brow: { pts: [[0.012, 0.190], [0.045, 0.210], [0.078, 0.222], [0.103, 0.210]], h: 0.032, t: 0.024, tip: 0.45 },
    nose: [[0, 0.190, 0.130], [0.013, 0.180, 0.130], [0, 0.140, 0.205], [0.020, 0.128, 0.205], [0.034, 0.106, 0.165], [0, 0.100, 0.200], [0.018, 0.100, 0.192], [0.030, 0.120, 0.135], [0, 0.11, 0.12]],
    ear: { x: 0.110, y: 0.140, z: 0.002, s: 0.074 },
    mouth: { kind: 'line', w: 0.050, y: 0.040, curve: -0.012, r: 0.003 },
    blush: [[0, 0.12, 0.035, 0.8], [0.075, 0.115, 0.032, 0.5], [0, 0.29, 0.05, 0.25]],
  },
  hair: (h) => marcelHair(h),
  outfits: [
    // Casino : smoking noir ventru.
    (c) => [
      ...skin(c, { chest: 1.26 }), ...hands(c), top(c, 'shirt', { off: 0.006, hem: 0.86, neck: 0.080 }), ...collar(c, 'shirt', { r: 0.084, front: 0.06, back: 0.045, gap: 0.006, slope: 0.35, top: 1.385 }), bowTie(c, 'tie', 1.2, 1.345),
      top(c, 'topTrim', { off: 0.012, hem: 0.80, v: { yB: 1.02, w: 0.16 }, neck: 0.105, points: 0.03 }), buttons(c, 'gold', [[0, 0.985], [0, 0.925], [0, 0.865]], 0.014, 0.009),
      top(c, 'top', { off: 0.021, hem: 0.68, v: { yB: 0.98, w: 0.17 }, neck: 0.10, open: 0.022, flare: 0.022 }), lapels(c, 'lapel', { off: 0.021, yB: 0.985, w: 0.17, width: 0.07, shawl: true }),
      ...sleeves(c, 'top', { end: 0.51, off: 0.020, cuff: undefined as never }), ...sleeves(c, 'shirt', { end: 0.527, off: 0.010, from: 0.45 }), pocketSquare(c, 'accent', 0.125, 1.165, 0.023),
      ...trousers(c, { waist: 0.88, hem: 0.095, thigh: A(0.105, 0.100, 0.086), calf: A(0.085, 0.082, 0.076), creased: true }), ...shoes(c, 'oxford', 1.08),
    ],
    // Ville : doudoune sans manches et maille, casquette plate.
    (c, h) => [
      ...skin(c, { chest: 1.26 }), ...hands(c), top(c, 'shirt', { off: 0.010, hem: 0.74, neck: 0.082 }), ...sleeves(c, 'shirt', { end: 0.51, off: 0.017, puff: 0.006, cuff: { slot: 'shirt', w: 0.04, off: 0.006 } }),
      c.part('shirt', ring([0, 1.352, 0.012], [0, 1, 0.2], 0.084, 0.017, 1.4), { h: 0.0046, err: 0.002, weights: () => [['chest', 0.7], ['neck', 0.3]] }),
      c.part('top', (x, y, z) => { const t = top(c, 'top', { off: 0.026, hem: 0.76, neck: 0.11, open: 0.05, sleeveless: 0.185 }).sdf(x, y, z); return t + 0.010 * Math.abs(Math.sin(y * 42)) ** 6; }, { err: 0.0042 }),
      ...trousers(c, { waist: 0.88, hem: 0.105, thigh: A(0.108, 0.104, 0.090), calf: A(0.088, 0.084, 0.074), cuff: { h: 0.04, off: 0.007 } }), ...shoes(c, 'sneaker', 1.15),
      h.part('hat', union((x, y, z) => Math.max(h.skull(x, y - 0.0, z) - 0.020 - 0.018 * Math.max(0, z * 6), 0.222 + z * 0.10 - y), hull([[-0.085, 0.232, 0.09], [0.085, 0.232, 0.09], [-0.06, 0.222, 0.185], [0.06, 0.222, 0.185], [0, 0.246, 0.18], [0, 0.258, 0.10]], 0.005)), { h: 0.0055, err: 0.003, soft: 0.2 }),
    ],
    // Années 1920 : la tenue de la planche, bretelles et pantalon rayé.
    (c) => [
      ...skin(c, { arms: 0.32, chest: 1.12 }), ...hands(c), top(c, 'shirt', { off: 0.010, hem: 0.86, v: { yB: 1.185, w: 0.085 }, neck: 0.082 }), ...sleeves(c, 'shirt', M_SLEEVE),
      ...collar(c, 'shirt', { r: 0.090, front: 0.085, back: 0.045, gap: 0.022, slope: 0.6, top: 1.375 }), buttons(c, 'button', [[0.0, 1.14], [0.0, 1.05], [0.0, 0.96]], 0.011, 0.0075),
      ...suspenders(c, 'accent', { off: 0.011, waist: 0.875, x: 0.128 }), ...belt(c, 'belt', 0.862, 0.016, 0.013), watchChain(c, 0.862, -0.125, 0.045, 0.085, 0.020),
      ...trousers(c, { waist: 0.868, hem: 0.095, thigh: A(0.112, 0.106, 0.092), calf: A(0.091, 0.086, 0.078), cuff: { h: 0.045, off: 0.007 }, creased: true }), ...shoes(c, 'oxford', 1.1),
    ],
    // Tropiques : chemisette, bermuda, chapeau de paille.
    (c, h) => [
      ...skin(c, { arms: 0.15, chest: 1.12, legs: 0.2 }), ...hands(c), top(c, 'top', { off: 0.014, hem: 0.74, v: { yB: 1.16, w: 0.09 }, neck: 0.088, flare: 0.02 }), ...sleeves(c, 'top', { end: 0.235, off: 0.020, puff: 0.010, cuff: { slot: 'top', w: 0.03, off: 0.008 } }),
      ...collar(c, 'top', { r: 0.090, front: 0.085, back: 0.045, gap: 0.03, slope: 0.6, top: 1.372, stand: false }), buttons(c, 'button', [[0, 1.12], [0, 1.03], [0, 0.94], [0, 0.85]], 0.015, 0.0075),
      ...trousers(c, { waist: 0.86, hem: 0.44, thigh: A(0.115, 0.115, 0.112), cuff: { h: 0.04, off: 0.006 } }), ...shoes(c, 'sandal', 1.1), watch(c),
      ...brimHat(h, { y: 0.232, tall: 0.105, rx: 0.128, rz: 0.138, brim: 0.075, dz: 0.002, tilt: -0.05, pinch: 0.014, band: 0.018, droop: 0.4 }),
    ],
    // Terrasse : cardigan à grosses mailles, écharpe et béret.
    (c, h) => [
      ...skin(c, { chest: 1.26 }), ...hands(c), top(c, 'shirt', { off: 0.008, hem: 0.80, neck: 0.080 }), buttons(c, 'button', [[0, 1.02], [0, 0.94]], 0.010, 0.007),
      top(c, 'top', { off: 0.022, hem: 0.69, v: { yB: 1.00, w: 0.13 }, neck: 0.098, open: 0.020, flare: 0.020 }), lapels(c, 'topTrim', { off: 0.022, yB: 1.00, w: 0.13, width: 0.045, shawl: true }),
      ...sleeves(c, 'top', { end: 0.50, off: 0.022, puff: 0.010, cuff: { slot: 'topTrim', w: 0.045, off: 0.006 } }), buttons(c, 'gold', [[0.03, 0.945], [0.03, 0.865], [0.03, 0.785]], 0.026, 0.010),
      ...scarf(c, 1.335, 0.094, 0.026, [-0.07, 1.13, 0.034]),
      ...trousers(c, { waist: 0.88, hem: 0.095, thigh: A(0.108, 0.104, 0.092), calf: A(0.090, 0.086, 0.080), cuff: { h: 0.04, off: 0.007 } }), ...shoes(c, 'oxford', 1.1),
      ...beret(h, { y: 0.284, r: 0.152, z: -0.015, lean: -0.032 }),
    ],
  ],
};

// ————————————————————————————————————————————————— Roxie

const roxieHair = (h: HeadCtx, flower = false): Part[] => {
  const P: V3 = [-0.045, 0.262, -0.075];
  const shaved = cap(h, 0.004, (_x, y, z) => Math.max(z - 0.055 + 0.5 * Math.max(0, 0.13 - y), 0.055 - y - Math.max(0, z) * 0.6, y - 0.245));
  const topKnot = cap(h, 0.014, (_x, y, z) => Math.max(0.215 - y + 0.35 * Math.max(0, z - 0.03) - 0.25 * Math.max(0, -z), z - 0.11));
  const pony = (p: V3[], w: number, th: number) => lock(p, taper(w * 0.5, w, 0.42, 0.003), taper(th * 0.6, th, 0.42, 0.003), [0.35, 0.5, 0.6], 1.8);
  const pw: Part['weights'] = (_x, y, z) => { const d = Math.hypot(y - h.anchors.pony![0][1] - 1.375, z - h.anchors.pony![0][2] - 0.012); const t = Math.max(0, Math.min(1, (d - 0.07) / 0.12)); return [['pony1', 1 - t], ['pony2', t]]; };
  const out = [
    h.part('hair2', shaved, { h: 0.0045, err: 0.002, thin: true, soft: 0.4 }),
    h.part('hair', round(0.006, topKnot,
      lock([[-0.045, 0.285, 0.02], [0.01, 0.302, 0.075], [0.062, 0.285, 0.105], [0.098, 0.235, 0.105], [0.122, 0.175, 0.092], [0.128, 0.130, 0.080]], taper(0.030, 0.046, 0.4, 0.003), taper(0.022, 0.030, 0.4, 0.003), [0.1, 0.45, 0.9], 1.7),
      lock([[-0.055, 0.275, 0.015], [-0.035, 0.285, 0.085], [0.015, 0.262, 0.122], [0.066, 0.215, 0.120], [0.090, 0.168, 0.108]], taper(0.026, 0.040, 0.4, 0.003), taper(0.018, 0.024, 0.4, 0.003), [0, 0.3, 1], 1.7),
      lock([[-0.06, 0.27, -0.01], [0.0, 0.305, -0.005], [0.065, 0.285, 0.02], [0.112, 0.225, 0.035], [0.135, 0.165, 0.04], [0.150, 0.150, 0.045]], taper(0.026, 0.042, 0.4, 0.003), taper(0.018, 0.026, 0.4, 0.003), [0.4, 0.8, 0.2], 1.7)), { h: 0.0052, err: 0.0045, tris: 560 }),
    h.part('hair', round(0.010,
      pony([P, [-0.085, 0.330, -0.135], [-0.135, 0.345, -0.200], [-0.185, 0.290, -0.255], [-0.205, 0.200, -0.275], [-0.225, 0.150, -0.31]], 0.082, 0.066),
      pony([P, [-0.075, 0.290, -0.150], [-0.120, 0.235, -0.225], [-0.150, 0.140, -0.250], [-0.140, 0.050, -0.225], [-0.170, -0.020, -0.225], [-0.215, 0.000, -0.25]], 0.084, 0.070),
      pony([P, [-0.115, 0.285, -0.130], [-0.185, 0.240, -0.170], [-0.235, 0.165, -0.190], [-0.250, 0.110, -0.185], [-0.290, 0.115, -0.19]], 0.066, 0.056),
      pony([P, [-0.040, 0.330, -0.160], [-0.060, 0.300, -0.250], [-0.085, 0.200, -0.300], [-0.110, 0.130, -0.31]], 0.058, 0.05)), { h: 0.0072, err: 0.0068, tris: 620, weights: pw }),
    h.part('gold', ring([P[0] - 0.014, P[1] + 0.022, P[2] - 0.026], [-0.35, 0.62, -0.70], 0.050, 0.0135, 1.5), { h: 0.0042, err: 0.0018 }),
    h.part('gold', mirror(union(ring([h.anchors.ear[0] + 0.004, h.anchors.ear[1] - 0.010, h.anchors.ear[2]], [1, 0, 0.3], 0.0125, 0.0036), ring([h.anchors.ear[0] + 0.008, h.anchors.ear[1] + 0.006, h.anchors.ear[2] - 0.016], [1, 0, 0.3], 0.009, 0.0030))), { h: 0.0025, err: 0.0009, thin: true }),
  ];
  if (flower) out.push(h.part('accent2', union(...Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI * 2; return ellipsoid([0.108, 0.200 + 0.026 * Math.sin(a), 0.01 + 0.026 * Math.cos(a)], [0.010, 0.020, 0.020]); })), { h: 0.004, err: 0.0016 }));
  return out;
};
const R_LEG = { thigh: A(0.088, 0.088, 0.078), calf: A(0.080, 0.082, 0.052) };
const ROXIE: PersonDef = {
  id: 'roxie',
  build: {
    hipY: 0.80, hipX: 0.078, spineY: 0.92, chestY: 1.05, shoulder: [0.143, 1.235, -0.006], neckY: 1.295, neckZ: -0.008, chinY: 1.375, headZ: 0.012,
    upper: 0.25, fore: 0.215, hand: 1.08, thigh: 0.355, calf: 0.335, chestZ: 0.115, girth: 0.33,
  },
  body: {
    torso: [
      [0.70, 0.10, 0.075, -0.095], [0.80, 0.132, 0.085, -0.118], [0.92, 0.108, 0.078, -0.082], [1.02, 0.100, 0.082, -0.072], [1.13, 0.118, 0.098, -0.078],
      [1.21, 0.126, 0.080, -0.082], [1.265, 0.100, 0.050, -0.068], [1.30, 0.045, 0.030, -0.045],
    ],
    neck: [0.036, 0.040], delt: 0.040, upper: A(0.039, 0.037, 0.032), fore: A(0.033, 0.034, 0.024), thigh: A(0.074, 0.067, 0.048), calf: A(0.048, 0.049, 0.031),
  },
  head: {
    skull: [
      [0.0, 0.036, 0.128, 0.05, 2.7], [0.025, 0.058, 0.132, 0.005, 2.7], [0.06, 0.081, 0.124, -0.045, 2.6], [0.10, 0.096, 0.118, -0.082, 2.5], [0.145, 0.101, 0.110, -0.100, 2.5],
      [0.19, 0.099, 0.102, -0.103], [0.235, 0.086, 0.078, -0.095], [0.272, 0.052, 0.03, -0.060], [0.286, 0.02, 0.0, -0.02],
    ],
    add: [mirror(ellipsoid([0.060, 0.098, 0.082], [0.034, 0.024, 0.032]))], addK: 0.02,
    eye: { x: 0.045, y: 0.142, r: 0.027, open: 0.36, low: 0.30, tilt: 0.16, wing: true, lash: 0.0036 },
    brow: { pts: [[0.014, 0.177], [0.038, 0.191], [0.064, 0.200], [0.088, 0.184]], h: 0.0175, t: 0.009, tip: 0.35 },
    nose: [[0, 0.150, 0.106], [0.006, 0.144, 0.106], [0, 0.112, 0.153], [0.008, 0.108, 0.147], [0.015, 0.098, 0.124], [0, 0.096, 0.143], [0.013, 0.106, 0.112], [0, 0.10, 0.10]],
    ear: { x: 0.094, y: 0.112, z: -0.006, s: 0.058 },
    mouth: { kind: 'grin', w: 0.049, y: 0.076, curve: 0.017, open: 0.028, teeth: 0.026, lip: 0.0062 },
    blush: [[0.062, 0.108, 0.026, 0.8], [0, 0.105, 0.02, 0.5]], pony: [[-0.05, 0.27, -0.085], [-0.13, 0.25, -0.20]],
  },
  hair: (h) => roxieHair(h),
  outfits: [
    // Casino : veste de smoking prune, cravate dénouée.
    (c) => [
      ...skin(c, { chest: 1.16 }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.006, hem: 0.90, v: { yB: 1.18, w: 0.05 }, neck: 0.044 }), ...collar(c, 'shirt', { r: 0.047, front: 0.055, back: 0.035, gap: 0.014, slope: 0.55, top: 1.335, thick: 0.0036 }),
      longTie(c, 'tie', 0.98, 0.008, 0.022), top(c, 'top', { off: 0.015, hem: 0.80, v: { yB: 1.0, w: 0.10 }, neck: 0.056, open: 0.018, flare: 0.016 }), lapels(c, 'lapel', { off: 0.015, yB: 1.0, w: 0.10, width: 0.046 }),
      ...sleeves(c, 'top', { end: 0.36, off: 0.014, cuff: { slot: 'shirt', w: 0.05, off: 0.008 } }), ...skin(c, { arms: 0.36 }).slice(1),
      ...trousers(c, { waist: 0.92, hem: 0.12, thigh: A(0.080, 0.074, 0.058), calf: A(0.057, 0.056, 0.044), creased: true }), ...belt(c, 'belt', 0.915, 0.012, 0.012, 'gold'), ...shoes(c, 'hightop', 1.05),
    ],
    // Ville : la tenue de la planche, blouson universitaire et baggy.
    (c) => [
      ...skin(c, { chest: 1.24 }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.010, hem: 0.925, neck: 0.050 }), ...hood(c, 'shirt'),
      top(c, 'top', { off: 0.022, hem: 0.945, neck: 0.075, open: 0.040, flare: 0.006 }),
      c.part('topTrim', (x, y, z) => Math.max(Math.abs(c.torso(x, y, z) - 0.020) - 0.010, Math.abs(y - 0.925) - 0.024, z > 0 ? 0.040 - Math.abs(x) : -1), { h: 0.005, err: 0.0022 }),
      ...sleeves(c, 'sleeve', { end: 0.405, off: 0.019, puff: 0.014, cuff: { slot: 'topTrim', w: 0.055, off: 0.002 } }),
      buttons(c, 'gold', [[0.055, 1.155], [-0.055, 1.155], [0.055, 1.085], [-0.055, 1.085], [0.055, 1.015], [-0.055, 1.015]], 0.022, 0.0075),
      c.part('sole', mirror((x, y, z) => { const k = (x - 0.092) * 0.55 + (y - 1.0) * 0.84; return z > 0 ? Math.max(Math.abs(c.torso(x, y, z) - 0.024) - 0.004, Math.abs((x - 0.092) * 0.84 - (y - 1.0) * 0.55) - 0.006, Math.abs(k) - 0.034) : 1; }), { h: 0.0036, err: 0.0013, thin: true }),
      ...trousers(c, { waist: 0.93, hem: 0.150, off: 0.010, ...R_LEG, cuff: { h: 0.035, off: 0.005 }, cargo: true }), ...shoes(c, 'hightop', 1.18),
      c.part('skin', (x, y, z) => Math.max(c.legs(x, y, z), y - 0.2, 0.09 - y), { err: 0.0024, soft: 0.4 }),
    ],
    // Années 1920 : gilet de garçonne, nœud, guêtres.
    (c) => [
      ...skin(c, { arms: 0.26, chest: 1.18 }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.006, hem: 0.95, neck: 0.044 }), ...sleeves(c, 'shirt', { end: 0.26, off: 0.015, puff: 0.018, cuff: { slot: 'shirt', w: 0.045, off: 0.012 } }),
      ...collar(c, 'shirt', { r: 0.046, front: 0.045, back: 0.035, gap: 0.004, slope: 0.4, top: 1.340, thick: 0.0036 }), bowTie(c, 'tie', 0.95, 1.302),
      top(c, 'top', { off: 0.015, hem: 0.885, v: { yB: 1.10, w: 0.092 }, neck: 0.066, points: 0.025, sleeveless: 0.108 }), buttons(c, 'gold', [[0, 1.07], [0, 1.01], [0, 0.95]], 0.016, 0.007), watchChain(c, 1.0, 0.0, 0.085, 0.03, 0.020),
      ...trousers(c, { waist: 0.92, hem: 0.115, thigh: A(0.088, 0.088, 0.080), calf: A(0.080, 0.076, 0.066), cuff: { h: 0.04, off: 0.006 }, creased: true }), ...shoes(c, 'oxford', 1.02),
    ],
    // Tropiques : brassière, chemise ouverte, short effiloché.
    (c) => [
      ...skin(c, { arms: 0.02, chest: 0.88, legs: 0.10, torso: true }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.007, hem: 1.045, v: { yB: 1.17, w: 0.09 }, neck: 0.07, sleeveless: 0.112 }),
      top(c, 'top', { off: 0.018, hem: 0.90, neck: 0.066, open: 0.062, flare: 0.012 }), ...sleeves(c, 'top', { end: 0.135, off: 0.020, puff: 0.012 }), ...collar(c, 'top', { r: 0.055, front: 0.065, back: 0.04, gap: 0.05, slope: 0.7, top: 1.325, stand: false }),
      ...trousers(c, { waist: 0.90, hem: 0.585, thigh: A(0.086, 0.092, 0.095), cuff: { h: 0.028, off: 0.005 } }), ...belt(c, 'belt', 0.89, 0.012, 0.012, 'gold'), chain(c, 'gold', 0.065, 0.004, 0.0036, 0.05), ...shoes(c, 'sandal', 0.98), watch(c, -1),
    ],
    // Terrasse : blouson de jean, marinière et foulard dans les cheveux.
    (c, h) => [
      ...skin(c, { chest: 1.18 }), ...hands(c, 'skin', 'accent2'), top(c, 'shirt', { off: 0.006, hem: 0.90, neck: 0.062 }), chain(c, 'gold', 0.055, 0.010, 0.0036, 0.05),
      top(c, 'top', { off: 0.019, hem: 0.955, neck: 0.060, open: 0.045, v: { yB: 1.10, w: 0.10 } }), ...collar(c, 'top', { r: 0.058, front: 0.060, back: 0.042, gap: 0.055, slope: 0.6, top: 1.325, stand: false, thick: 0.006 }),
      ...sleeves(c, 'top', { end: 0.34, off: 0.018, puff: 0.010, cuff: { slot: 'topTrim', w: 0.045, off: 0.008 } }), ...skin(c, { arms: 0.34 }).slice(1),
      buttons(c, 'gold', [[0.062, 1.10], [0.062, 1.04], [-0.062, 1.10], [-0.062, 1.04]], 0.022, 0.0065),
      ...trousers(c, { waist: 0.925, hem: 0.115, thigh: A(0.082, 0.078, 0.070), calf: A(0.070, 0.070, 0.066), cuff: { h: 0.045, off: 0.007 } }), ...belt(c, 'belt', 0.918, 0.012, 0.013, 'gold'), ...shoes(c, 'hightop', 1.08), watch(c, -1),
      h.part('accent', (x, y, z) => Math.max(Math.abs(h.skull(x, y, z) - 0.024) - 0.007, Math.abs(y - 0.236 - z * 0.10) - 0.020, -z - 0.06), { h: 0.0042, err: 0.002 }),
    ],
  ],
};

// ————————————————————————————————————————————————— Tony

const tonyHair = (h: HeadCtx, hat = false): Part[] => {
  const base = cap(h, 0.010, (x, y, z) => Math.max(0.250 - 1.35 * Math.max(0, 0.060 - z) - y + 0.45 * Math.max(0, Math.abs(x) - 0.045), 0.065 - y, z - 0.095));
  const L = (p: V3[], w: number, th: number) => lock(p, taper(w * 0.72, w, 0.45, 0.004), taper(th * 0.6, th, 0.4, 0.004), [0, 1, -0.1], 2.0);
  const sweep: Sdf[] = [
    L([[-0.030, 0.248, 0.082], [-0.028, 0.296, 0.074], [-0.022, 0.328, 0.010], [-0.012, 0.318, -0.09], [0.0, 0.268, -0.185], [0.0, 0.235, -0.225]], 0.050, 0.030),
    L([[0.030, 0.246, 0.084], [0.034, 0.300, 0.080], [0.036, 0.336, 0.015], [0.030, 0.324, -0.09], [0.022, 0.278, -0.18], [0.02, 0.262, -0.235]], 0.048, 0.032),
    mirror(L([[0.074, 0.228, 0.058], [0.084, 0.268, 0.034], [0.090, 0.276, -0.04], [0.082, 0.238, -0.13], [0.060, 0.180, -0.185], [0.045, 0.165, -0.215]], 0.044, 0.024)),
    mirror(L([[0.090, 0.180, 0.010], [0.098, 0.198, -0.03], [0.094, 0.172, -0.10], [0.064, 0.118, -0.15], [0.040, 0.095, -0.165]], 0.038, 0.022)),
  ];
  const burn = mirror(hull([[0.088, 0.20, 0.055], [0.098, 0.20, 0.03], [0.088, 0.20, 0.015], [0.092, 0.108, 0.052], [0.080, 0.105, 0.058], [0.084, 0.115, 0.03]], 0.002));
  const m = h.anchors;
  void m;
  return [
    h.part('hair', round(0.004, base, burn, ...(hat ? sweep.slice(2) : sweep)), { h: 0.0055, err: 0.0052, tris: 700 }),
    h.part('beard', both([[0.003, 0.122, 0.150], [0.022, 0.121, 0.146], [0.045, 0.114, 0.128], [0.064, 0.122, 0.108], [0.072, 0.133, 0.10]], taper(0.006, 0.0088, 0.35, 0.0015), () => 0.0065, [0, 0, 1], 2), { h: 0.0026, err: 0.0011, weights: (x) => [['head', 0.45], [x > 0 ? 'mouthL' : 'mouthR', 0.55]], thin: true }),
    h.part('beard', mirrorHull([[0.030, 0.034, 0.145], [0, 0.030, 0.168], [0.034, 0.008, 0.130], [0, -0.012, 0.182], [0.018, -0.008, 0.165], [0.026, -0.004, 0.11], [0, -0.006, 0.12], [0.020, 0.02, 0.160]], 0.002), { h: 0.0034, err: 0.0014, weights: () => [['jaw', 1]] }),
    h.part('beard', mirrorHull([[0.011, 0.044, 0.146], [0, 0.047, 0.15], [0, 0.030, 0.158], [0.007, 0.032, 0.152], [0.008, 0.038, 0.13]], 0.001), { h: 0.0024, err: 0.001, weights: () => [['jaw', 1]], thin: true }),
  ];
};
const TONY: PersonDef = {
  id: 'tony',
  build: {
    hipY: 0.86, hipX: 0.085, spineY: 0.98, chestY: 1.12, shoulder: [0.186, 1.312, -0.008], neckY: 1.375, neckZ: -0.006, chinY: 1.462, headZ: 0.012,
    upper: 0.285, fore: 0.25, hand: 1.15, thigh: 0.385, calf: 0.365, chestZ: 0.125, girth: 0.37,
  },
  body: {
    torso: [
      [0.76, 0.11, 0.085, -0.095], [0.86, 0.142, 0.095, -0.115], [0.97, 0.130, 0.088, -0.092], [1.10, 0.150, 0.108, -0.102], [1.21, 0.174, 0.115, -0.112],
      [1.30, 0.160, 0.082, -0.10], [1.35, 0.11, 0.05, -0.072], [1.378, 0.06, 0.035, -0.05],
    ],
    neck: [0.047, 0.054], delt: 0.052, upper: A(0.050, 0.048, 0.041), fore: A(0.042, 0.045, 0.036, 0.029), thigh: A(0.080, 0.072, 0.052), calf: A(0.050, 0.054, 0.034),
  },
  head: {
    skull: [
      [0.0, 0.026, 0.150, 0.075, 2.8], [0.025, 0.046, 0.148, 0.03, 2.8], [0.06, 0.063, 0.136, -0.015, 2.7], [0.10, 0.077, 0.128, -0.055, 2.6], [0.145, 0.088, 0.122, -0.085, 2.6], [0.19, 0.091, 0.114, -0.10, 2.5],
      [0.24, 0.086, 0.100, -0.10], [0.28, 0.062, 0.055, -0.075], [0.30, 0.025, 0.01, -0.03],
    ],
    add: [mirror(ellipsoid([0.056, 0.125, 0.095], [0.030, 0.026, 0.028]))], addK: 0.02,
    eye: { x: 0.042, y: 0.176, r: 0.025, open: 0.26, low: 0.26, tilt: 0.14, lash: 0.003 },
    brow: { pts: [[0.012, 0.204], [0.036, 0.219], [0.062, 0.228], [0.084, 0.212]], h: 0.021, t: 0.013, tip: 0.5 },
    nose: [[0, 0.190, 0.118], [0.009, 0.182, 0.118], [0, 0.150, 0.180], [0.012, 0.142, 0.175], [0.021, 0.127, 0.146], [0, 0.126, 0.172], [0.018, 0.136, 0.125], [0, 0.13, 0.11]],
    ear: { x: 0.084, y: 0.135, z: -0.006, s: 0.066 },
    mouth: { kind: 'grin', w: 0.050, y: 0.101, curve: 0.020, open: 0.052, teeth: 0.020, lower: true, lip: 0.0045, depth: 0.034 },
    blush: [[0.056, 0.128, 0.026, 0.5], [0, 0.145, 0.022, 0.6]],
  },
  hair: (h) => tonyHair(h),
  outfits: [
    // Casino : veste blanche de maître de cérémonie.
    (c, h) => [
      ...skin(c, { chest: 1.30 }), ...hands(c), top(c, 'shirt', { off: 0.006, hem: 0.98, neck: 0.058 }), ...collar(c, 'shirt', { r: 0.060, front: 0.05, back: 0.04, gap: 0.004, slope: 0.4, top: 1.425 }), bowTie(c, 'tie', 1.1, 1.388),
      buttons(c, 'button', [[0, 1.28], [0, 1.22], [0, 1.16]], 0.007, 0.006), top(c, 'top', { off: 0.017, hem: 0.80, v: { yB: 1.05, w: 0.125 }, neck: 0.072, open: -0.04, flare: 0.014 }), lapels(c, 'lapel', { off: 0.017, yB: 1.05, w: 0.125, width: 0.055, shawl: true }),
      ...sleeves(c, 'top', { end: 0.51, off: 0.016, cuff: undefined as never }), ...sleeves(c, 'shirt', { end: 0.526, off: 0.009, from: 0.45 }), buttons(c, 'gold', [[0, 1.02]], 0.02, 0.009), pocketSquare(c, 'accent', 0.105, 1.225, 0.019),
      ...trousers(c, { waist: 0.98, hem: 0.095, thigh: A(0.090, 0.084, 0.070), calf: A(0.069, 0.067, 0.060), creased: true }), ...shoes(c, 'loafer', 1.08), watch(c), ...glasses(h, G_TONY),
    ],
    // Ville : survêtement zippé, grosses baskets, chaîne.
    (c, h) => [
      ...skin(c, { chest: 1.20 }), ...hands(c), top(c, 'shirt', { off: 0.006, hem: 0.95, neck: 0.066 }), chain(c, 'gold', 0.10, 0.010, 0.0062, 0.07), top(c, 'top', { off: 0.021, hem: 0.875, v: { yB: 1.14, w: 0.10 }, neck: 0.078, open: 0.004, flare: 0.006 }),
      ...collar(c, 'top', { r: 0.074, front: 0.05, back: 0.045, gap: 0.05, slope: 0.4, top: 1.42, thick: 0.007 }), c.part('topTrim', (x, y, z) => Math.max(Math.abs(c.torso(x, y, z) - 0.017) - 0.009, Math.abs(y - 0.862) - 0.02), { err: 0.0024 }),
      ...sleeves(c, 'top', { end: 0.485, off: 0.018, puff: 0.012, cuff: { slot: 'topTrim', w: 0.035, off: 0.002 } }),
      c.part('accent', mirror((x, y, z) => { const u = c.armU(x, y); const d = (Math.abs(x) - c.b.shoulder[0]) * 0.766 + (y - c.b.shoulder[1]) * 0.643; return Math.max(Math.abs(c.arms(x, y, z) - 0.030) - 0.006, Math.abs(z) - 0.012, -d, u - 0.45); }), { h: 0.005, err: 0.002 }),
      ...trousers(c, { waist: 0.92, hem: 0.12, thigh: A(0.096, 0.092, 0.078), calf: A(0.077, 0.074, 0.050), cuff: { h: 0.03, off: 0.004 } }), ...shoes(c, 'hightop', 1.12), watch(c), ...glasses(h, G_TONY),
    ],
    // Années 1920 : costume crème, gilet et canotier.
    (c, h) => [
      ...skin(c, { chest: 1.30 }), ...hands(c), top(c, 'shirt', { off: 0.006, hem: 1.05, neck: 0.058 }), ...collar(c, 'shirt', { r: 0.060, front: 0.045, back: 0.04, gap: 0.004, slope: 0.4, top: 1.425 }), longTie(c, 'tie', 1.08, 0.008, 0.026),
      top(c, 'topTrim', { off: 0.012, hem: 0.89, v: { yB: 1.12, w: 0.085 }, neck: 0.075, points: 0.025 }), buttons(c, 'gold', [[0, 1.085], [0, 1.03], [0, 0.975]], 0.013, 0.007), watchChain(c, 1.02, 0.0, 0.10, 0.03, 0.016),
      top(c, 'top', { off: 0.021, hem: 0.78, v: { yB: 1.03, w: 0.115 }, neck: 0.074, open: 0.045, flare: 0.016 }), lapels(c, 'lapel', { off: 0.021, yB: 1.035, w: 0.115, width: 0.052 }), ...sleeves(c, 'top', { end: 0.51, off: 0.017, cuff: undefined as never }), ...sleeves(c, 'shirt', { end: 0.526, off: 0.009, from: 0.45 }),
      ...trousers(c, { waist: 0.98, hem: 0.095, thigh: A(0.096, 0.092, 0.080), calf: A(0.079, 0.078, 0.072), cuff: { h: 0.04, off: 0.006 }, creased: true }), ...shoes(c, 'oxford', 1.08), ...glasses(h, { ...G_TONY, round: true, w: 0.046 }),
      ...brimHat(h, { y: 0.262, tall: 0.072, rx: 0.106, rz: 0.120, brim: 0.062, dz: -0.008, tilt: -0.10, band: 0.026, droop: 0 }),
    ],
    // Tropiques : la tenue de la planche, chemise à palmiers et bermuda.
    (c, h) => [
      ...skin(c, { arms: 0.18, chest: 1.10, legs: 0.18 }), ...hands(c), top(c, 'shirt', { off: 0.005, hem: 1.02, neck: 0.088 }), chain(c, 'gold', 0.090, 0.008, 0.0055, 0.066),
      top(c, 'top', { off: 0.016, hem: 0.845, v: { yB: 1.13, w: 0.088 }, neck: 0.066, flare: 0.012 }), ...sleeves(c, 'top', { end: 0.215, off: 0.018, puff: 0.012, cuff: { slot: 'top', w: 0.03, off: 0.006 } }),
      ...collar(c, 'top', { r: 0.066, front: 0.085, back: 0.045, gap: 0.030, slope: 0.62, top: 1.425, stand: false }), buttons(c, 'button', [[0, 1.09], [0, 1.0], [0, 0.91]], 0.017, 0.0065),
      ...trousers(c, { waist: 0.93, hem: 0.56, thigh: A(0.092, 0.094, 0.094), cuff: { h: 0.04, off: 0.006 }, creased: true }), ...shoes(c, 'loafer', 1.08), watch(c), ...glasses(h, G_TONY),
    ],
    // Terrasse : col roulé, long manteau camel et écharpe.
    (c, h) => {
      const rows: Row[] = [[0.50, 0.215, 0.150, -0.165], [0.66, 0.195, 0.135, -0.150], ...c.d.torso.slice(1).map((r): Row => (r[0] < 0.9 ? [r[0], r[1] + 0.025, r[2] + 0.018, r[3] - 0.018, r[4] ?? 2.4] : r))];
      return [
        ...skin(c, { chest: 1.33 }), ...hands(c), top(c, 'shirt', { off: 0.008, hem: 0.92, neck: 0.064 }), c.part('shirt', ring([0, 1.392, 0.004], [0, 1, 0.12], 0.060, 0.016, 1.6), { h: 0.0044, err: 0.002, weights: () => [['chest', 0.6], ['neck', 0.4]] }),
        { ...top(c, 'top', { off: 0.020, rows, hem: 0.52, v: { yB: 1.02, w: 0.125 }, neck: 0.076, open: 0.030, flare: 0.020 }), weights: tails(c, 0.80) }, lapels(c, 'lapel', { off: 0.020, rows, yB: 1.02, w: 0.125, width: 0.070 }),
        ...sleeves(c, 'top', { end: 0.51, off: 0.020, cuff: undefined as never }), buttons(c, 'button', [[0.045, 0.97], [0.045, 0.89]], 0.026, 0.011), ...scarf(c, 1.375, 0.078, 0.022, [0.075, 1.04, 0.040]),
        ...trousers(c, { waist: 0.98, hem: 0.095, thigh: A(0.088, 0.082, 0.068), calf: A(0.067, 0.065, 0.058), creased: true }), ...shoes(c, 'loafer', 1.08), ...glasses(h, G_TONY),
      ];
    },
  ],
};
const G_TONY = { y: 0.160, w: 0.058, h: 0.036, gap: 0.012, tilt: -0.12, dz: 0.030, ear: 0.088 };

// ————————————————————————————————————————————————— Figurants du casino

interface Extra { id: string; k: number; female?: boolean; head: Partial<HeadDef>; hair: PersonDef['hair']; outfit: PersonDef['outfits'][0]; stroll?: PersonDef['outfits'][0] }
/** Silhouette plus simple, déclinée des gabarits féminin et masculin. */
function extra(o: Extra): PersonDef {
  const m = o.female ? VICTORIA : TONY;
  const B = m.build;
  return {
    id: o.id,
    build: o.female ? { ...B, chinY: 1.40, neckY: 1.325 } : { ...B, chinY: 1.44, headZ: 0.012 },
    body: o.female ? { ...m.body, neck: [0.036, 0.040] } : { ...m.body, neck: [0.052, 0.060], torso: m.body.torso.map(([y, w, f, b, n]): Row => [y, w * o.k, f * o.k, b * o.k, n ?? 2.4]) },
    head: { ...m.head, ...o.head }, hair: o.hair, outfits: o.stroll ? [o.outfit, o.stroll] : [o.outfit],
  };
}
const MAN_SKULL: Row[] = [
  [0.0, 0.052, 0.128, 0.04, 2.9], [0.03, 0.074, 0.130, -0.01, 2.8], [0.07, 0.088, 0.124, -0.055, 2.7], [0.115, 0.095, 0.120, -0.09, 2.6], [0.16, 0.097, 0.114, -0.10],
  [0.21, 0.092, 0.102, -0.10], [0.255, 0.068, 0.06, -0.08], [0.275, 0.025, 0.01, -0.03],
];
const MAN: Partial<HeadDef> = {
  skull: MAN_SKULL, add: [], eye: { x: 0.044, y: 0.150, r: 0.0255, open: 0.36, low: 0.36, tilt: 0.06, lash: 0.0028 },
  brow: { pts: [[0.014, 0.182], [0.038, 0.190], [0.064, 0.190], [0.084, 0.180]], h: 0.016, t: 0.010, tip: 0.5 },
  nose: [[0, 0.165, 0.118], [0.009, 0.158, 0.118], [0, 0.120, 0.165], [0.011, 0.114, 0.160], [0.020, 0.100, 0.135], [0, 0.098, 0.158], [0.017, 0.110, 0.118], [0, 0.10, 0.11]],
  ear: { x: 0.092, y: 0.125, z: -0.006, s: 0.062 }, mouth: { kind: 'line', w: 0.036, y: 0.066, curve: 0.006, r: 0.0026 },
};
const slick = (h: HeadCtx, stache: boolean): Part[] => {
  const base = cap(h, 0.012, (_x, y, z) => Math.max(0.205 - 1.2 * Math.max(0, 0.06 - z) - y, 0.055 - y, z - 0.105));
  const out = [h.part('hair', round(0.006, base, mirror(lock([[0.03, 0.215, 0.09], [0.05, 0.262, 0.05], [0.055, 0.268, -0.04], [0.045, 0.20, -0.11]], taper(0.02, 0.036, 0.4), taper(0.014, 0.022, 0.4), [0, 1, 0], 1.8))), { h: 0.0055, err: 0.0045, tris: 460 })];
  if (stache) out.push(h.part('beard', both([[0.002, 0.086, 0.146], [0.02, 0.088, 0.142], [0.042, 0.080, 0.125]], taper(0.007, 0.009, 0.3), () => 0.007, [0, 0, 1], 2), { h: 0.0028, err: 0.0012, weights: (x) => [['head', 0.5], [x > 0 ? 'mouthL' : 'mouthR', 0.5]], thin: true }));
  return out;
};
const suit = (c: Ctx, bow: boolean): Part[] => [
  ...skin(c, { chest: 1.28 }), ...hands(c), top(c, 'shirt', { off: 0.006, hem: 0.98, neck: 0.064 }), ...collar(c, 'shirt', { r: 0.066, front: 0.05, back: 0.04, gap: 0.004, slope: 0.4, top: 1.425 }),
  bow ? bowTie(c, 'tie', 1.05, 1.388) : longTie(c, 'tie', 1.04, 0.008, 0.026),
  top(c, 'top', { off: 0.018, hem: 0.78, v: { yB: 1.05, w: 0.115 }, neck: 0.078, open: -0.03, flare: 0.016 }), lapels(c, 'lapel', { off: 0.018, yB: 1.05, w: 0.115, width: 0.05 }), ...sleeves(c, 'top', { end: 0.51, off: 0.017, cuff: undefined as never }), ...sleeves(c, 'shirt', { end: 0.526, off: 0.009, from: 0.45 }),
  buttons(c, 'button', [[0, 1.02]], 0.021, 0.009), pocketSquare(c, 'accent', 0.105, 1.225, 0.020), ...trousers(c, { waist: 0.97, hem: 0.095, thigh: A(0.092, 0.086, 0.072), calf: A(0.071, 0.069, 0.062), creased: true }), ...shoes(c, 'oxford', 1.06),
];
const LUCIEN = extra({
  id: 'lucien', k: 0.98, head: MAN, hair: (h) => slick(h, true),
  outfit: (c) => [
    ...skin(c, { chest: 1.28 }), ...hands(c), top(c, 'shirt', { off: 0.006, hem: 0.98, neck: 0.060 }), ...sleeves(c, 'shirt', { end: 0.50, off: 0.014, puff: 0.008, cuff: { slot: 'shirt', w: 0.03, off: 0.004 } }),
    ...collar(c, 'shirt', { r: 0.064, front: 0.045, back: 0.04, gap: 0.004, slope: 0.4, top: 1.425 }), bowTie(c, 'tie', 1.05, 1.388),
    top(c, 'top', { off: 0.013, hem: 0.90, v: { yB: 1.12, w: 0.10 }, neck: 0.078, points: 0.025, sleeveless: 0.150 }), buttons(c, 'gold', [[0, 1.08], [0, 1.02], [0, 0.96]], 0.014, 0.007),
    ...trousers(c, { waist: 0.97, hem: 0.095, thigh: A(0.088, 0.082, 0.068), calf: A(0.067, 0.066, 0.060), creased: true }), ...shoes(c, 'oxford', 1.04),
  ],
});
const ARMAND = extra({
  id: 'armand', k: 1.10, head: { ...MAN, mouth: { kind: 'line', w: 0.036, y: 0.064, curve: 0.002, r: 0.0028 } }, outfit: (c) => suit(c, false),
  hair: (h) => [...slick(h, false), h.part('beard', (x, y, z) => { const s = h.face(x, y, z); return Math.max(Math.abs(s - 0.003) - 0.005, y - 0.088 + 0.0 * x, 0.04 - z, Math.abs(y - 0.066) < 0.011 && Math.abs(x) < 0.03 ? 0.004 : -1); }, { h: 0.0042, err: 0.0024, weights: h.faceWeights })],
});
const GASTON = extra({
  id: 'gaston', k: 1.18, head: { ...MAN, mouth: { kind: 'line', w: 0.04, y: 0.062, curve: 0.010, r: 0.0028 }, brow: { pts: [[0.014, 0.186], [0.038, 0.194], [0.064, 0.194], [0.084, 0.182]], h: 0.013, t: 0.009, tip: 0.5 } }, outfit: (c) => suit(c, true),
  stroll: (c, h) => [...suit(c, false), ...scarf(c, 1.375, 0.084, 0.022, [0.07, 1.10, 0.040]), ...brimHat(h, { y: 0.222, tall: 0.100, rx: 0.114, rz: 0.128, brim: 0.052, dz: -0.006, tilt: -0.06, pinch: 0.020, band: 0.018 })],
  hair: (h) => [h.part('hair', cap(h, 0.010, (_x, y, z) => Math.max(z - 0.005, y - 0.165, 0.055 - y)), { h: 0.0055, err: 0.003 }), ...glasses(h, { y: 0.150, w: 0.050, h: 0.05, gap: 0.016, round: true, dz: 0.022, ear: 0.094 })],
});
const LADY: Partial<HeadDef> = { eye: { x: 0.043, y: 0.139, r: 0.0265, open: 0.36, low: 0.32, tilt: 0.18, wing: true, lash: 0.0038 }, mouth: { kind: 'line', w: 0.034, y: 0.066, curve: 0.007, lip: 0.0115, r: 0.0016 } };
const gown = (c: Ctx): Part[] => {
  const rows: Row[] = [[0.12, 0.24, 0.20, -0.22], [0.40, 0.185, 0.15, -0.17], [0.66, 0.155, 0.115, -0.14], [0.84, 0.142, 0.095, -0.125], [0.95, 0.128, 0.08, -0.105], [1.05, 0.084, 0.066, -0.06], [1.13, 0.098, 0.086, -0.068], [1.20, 0.118, 0.110, -0.076], [1.27, 0.12, 0.08, -0.078]];
  const skirt: Part['weights'] = (x, y, z) => {
    if (y > 0.92) return c.weights(x, y, z);
    const s = Math.max(-1, Math.min(1, x / 0.09)), k = Math.min(1, (0.92 - y) / 0.2), l = 0.5 + s * 0.5, low = Math.max(0, Math.min(1, (0.52 - y) / 0.12));
    return [['hips', 1 - k * 0.92], ['thighL', k * l * (1 - low)], ['thighR', k * (1 - l) * (1 - low)], ['calfL', k * l * low], ['calfR', k * (1 - l) * low]];
  };
  return [
    ...skin(c, { arms: -0.1, chest: 1.10 }), ...hands(c, 'skin', 'accent2'), { ...top(c, 'top', { off: 0.008, rows, hem: 0.14, neck: 0.05, v: { yB: 1.15, w: 0.17 }, sleeveless: 0.10 }), weights: skirt },
    ...belt(c, 'accent', 1.045, 0.016, 0.014), chain(c, 'accent', 0.07, 0.008, 0.0048, 0.055), ...shoes(c, 'heel', 1.0),
  ];
};
const bob = (h: HeadCtx, curls: boolean): Part[] => {
  const base = cap(h, 0.016, (_x, y, z) => Math.max(0.200 - 1.5 * Math.max(0, 0.075 - z) - y, 0.035 - y, z - 0.108));
  const w = (z: number, y: number, x: number, r: number) => mirror(sphere([x, y, z], r));
  const mass = curls
    ? [w(0.03, 0.25, 0.055, 0.045), w(-0.03, 0.27, 0.035, 0.05), w(0.0, 0.20, 0.098, 0.038), w(-0.05, 0.20, 0.09, 0.048), w(-0.02, 0.14, 0.104, 0.036), w(-0.07, 0.13, 0.08, 0.046), w(-0.03, 0.09, 0.098, 0.032), w(-0.10, 0.18, 0.04, 0.05), w(-0.09, 0.10, 0.04, 0.046)]
    : [both([[0.03, 0.225, 0.092], [0.075, 0.225, 0.07], [0.105, 0.165, 0.045], [0.110, 0.095, 0.045], [0.085, 0.055, 0.075]], taper(0.02, 0.034, 0.5, 0.004), taper(0.012, 0.022, 0.5, 0.003), [0.7, 0.4, 0.4], 1.8), both([[0.03, 0.27, 0.0], [0.09, 0.225, -0.05], [0.112, 0.14, -0.05], [0.09, 0.05, -0.04]], taper(0.03, 0.045, 0.5, 0.01), taper(0.016, 0.026, 0.5, 0.006), [0.8, 0.3, -0.3], 1.8), ellipsoid([0, 0.14, -0.085], [0.095, 0.11, 0.055])];
  return [h.part('hair', round(0.008, base, ...mass), { h: 0.0058, err: 0.0046, tris: 620 }), h.part('gold', mirror(union(sphere([h.anchors.ear[0] + 0.004, h.anchors.ear[1] - 0.012, h.anchors.ear[2] + 0.008], 0.009), cone([h.anchors.ear[0] + 0.004, h.anchors.ear[1] - 0.012, h.anchors.ear[2] + 0.008], [h.anchors.ear[0] + 0.004, h.anchors.ear[1] - 0.05, h.anchors.ear[2] + 0.008], 0.003, 0.007))), { h: 0.003, err: 0.0012, thin: true })];
};
const COLETTE = extra({ id: 'colette', k: 1, female: true, head: LADY, hair: (h) => bob(h, false), outfit: gown, stroll: trench });
const ODETTE = extra({ id: 'odette', k: 1, female: true, head: LADY, hair: (h) => bob(h, true), outfit: gown });

export const PEOPLE: PersonDef[] = [BRUNO, VICTORIA, MARCEL, ROXIE, TONY, LUCIEN, ARMAND, GASTON, COLETTE, ODETTE];
/** Coiffure adaptée quand un chapeau est porté : [personnage, tenue]. */
export const HAIR_VARIANT: Record<string, (h: HeadCtx) => Part[]> = {
  'bruno-2': (h) => brunoHair(h, true), 'marcel-1': (h) => marcelHair(h, true), 'marcel-3': (h) => marcelHair(h, true), 'tony-2': (h) => tonyHair(h, true),
  'victoria-2': (h) => victoriaHair(h, true), 'roxie-3': (h) => roxieHair(h, true),
  'bruno-4': (h) => brunoHair(h, true), 'marcel-4': (h) => marcelHair(h, true),
};
void box; void cut; void flipX;
