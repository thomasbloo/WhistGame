/** Têtes caricaturales : crâne étagé, nez taillé, paupières articulées, bouche expressive. */
import { box, clamp, cut, ellipsoid, inflate, mirror, mix, smax, smin, smoothstep, sphere, union, type Sdf } from '../lib/sdf';
import type { Build, FaceAnchors, Slot, V3 } from '../../src/scene/characters/skeleton';
import { frontZ, hull, lock, loft, only, type Row } from './forms';

export type Box = readonly [number, number, number, number, number, number];
export type Weights = [string, number][];
export interface Part {
  slot: Slot;
  sdf: Sdf;
  box?: Box;
  /** Pas d'extraction et erreur de simplification, en mètres. */
  h: number;
  err: number;
  tris?: number;
  weights: (x: number, y: number, z: number) => Weights;
  tint?: (x: number, y: number, z: number) => number;
  /** Douceur de l'ombrage : 0 = facettes franches, 1 = lisse. */
  soft?: number;
  /** Pièce posée sur une autre : elle n'assombrit pas ce qu'elle touche. */
  thin?: boolean;
}

export type Mouth =
  | { kind: 'line'; w: number; y: number; curve: number; skew?: number; lip?: number; r?: number }
  | { kind: 'grin'; w: number; y: number; curve: number; open: number; teeth: number; lower?: boolean; lip: number; depth?: number };

export interface HeadDef {
  skull: Row[];
  linear?: boolean;
  /** Volumes ajoutés au crâne (mâchoire, pommettes) puis retirés. */
  add?: Sdf[];
  addK?: number;
  carve?: Sdf[];
  eye: { x: number; y: number; r: number; open: number; low: number; tilt: number; wing?: boolean; lash?: number; sink?: number };
  brow: { pts: [number, number][]; h: number; t: number; tip?: number };
  nose: V3[];
  ear: { x: number; y: number; z: number; s: number };
  mouth: Mouth;
  /** Rougeur : points [x, y, rayon, force]. */
  blush?: [number, number, number, number][];
  pony?: [V3, V3];
}

export interface HeadCtx {
  face: Sdf;
  skull: Sdf;
  z: (x: number, y: number) => number;
  part: (slot: Slot, sdf: Sdf, extra?: Partial<Part>) => Part;
  anchors: FaceAnchors;
  faceWeights: Part['weights'];
}

export function buildHead(d: HeadDef, b: Build): { ctx: HeadCtx; parts: Part[] } {
  const skull = loft(d.skull, { linear: d.linear ?? false, cap: 0.02 });
  let face: Sdf = skull;
  const k = d.addK ?? 0.012;
  for (const a of d.add ?? []) {
    const f = face;
    face = (x, y, z) => smin(f(x, y, z), a(x, y, z), k);
  }
  for (const c of d.carve ?? []) face = cut(face, c, 0.01);
  const bare = face;
  // Hors de la silhouette, on se rabat sur le dernier point visible.
  const z = (x: number, y: number) => {
    for (let k = 1; k > 0.3; k -= 0.04) {
      const v = frontZ(bare, x * k, y);
      if (v > 0) return v - (1 - k) * Math.abs(x) * 1.6;
    }
    return 0.1;
  };
  const { eye } = d, m = d.mouth;
  const ez = z(eye.x, eye.y) - eye.r * (eye.sink ?? 0.78);
  const eyeC: V3 = [eye.x, eye.y, ez];
  const browMid = d.brow.pts[Math.floor(d.brow.pts.length / 2)]!;
  const noseTip = d.nose.reduce((a, p) => (p[2] > a[2] ? p : a));
  const anchors: FaceAnchors = {
    eye: eyeC, eyeR: eye.r, brow: [browMid[0], browMid[1], z(browMid[0], browMid[1])], mouth: [m.w * 0.92, m.y + m.curve, z(m.w * 0.9, m.y)],
    jaw: [0, m.y + 0.03, d.ear.z + 0.02], ear: [d.ear.x + 0.004, d.ear.y - d.ear.s * 0.5, d.ear.z + 0.004], open: m.kind === 'grin' ? m.open : 0,
    ...(d.pony ? { pony: d.pony } : {}),
  };
  (anchors as FaceAnchors & { lid: number }).lid = eye.open + eye.low + 0.06;

  const part: HeadCtx['part'] = (slot, sdf, extra) => ({
    slot, h: 0.0038, err: 0.0022,
    sdf: (x, y, zz) => sdf(x, y - b.chinY, zz - b.headZ), weights: () => [['head', 1]], ...extra,
    ...(extra?.box ? { box: [extra.box[0], extra.box[1] + b.chinY, extra.box[2] + b.headZ, extra.box[3], extra.box[4] + b.chinY, extra.box[5] + b.headZ] as Box } : {}),
  });

  // Oreilles taillées, conque creusée.
  const e = d.ear, s = e.s;
  const earOuter = mirror(hull([
    [e.x - 0.012, e.y - s * 0.5, e.z + s * 0.12], [e.x - 0.012, e.y + s * 0.46, e.z + s * 0.2], [e.x + s * 0.24, e.y + s * 0.5, e.z - s * 0.3],
    [e.x + s * 0.20, e.y - s * 0.02, e.z - s * 0.44], [e.x + s * 0.06, e.y - s * 0.44, e.z - s * 0.1], [e.x + s * 0.1, e.y + s * 0.44, e.z + s * 0.12], [e.x - 0.02, e.y, e.z - s * 0.3],
  ], 0.004));
  const earIn = mirror(hull([
    [e.x + s * 0.13, e.y - s * 0.22, e.z + s * 0.08], [e.x + s * 0.1, e.y + s * 0.3, e.z + s * 0.12], [e.x + s * 0.3, e.y + s * 0.28, e.z - s * 0.2], [e.x + s * 0.3, e.y - s * 0.05, e.z - s * 0.26],
    [e.x + s * 0.5, e.y, e.z + s * 0.1], [e.x + s * 0.4, e.y + s * 0.3, e.z],
  ]));
  const socket = mirror(sphere(eyeC, eye.r * 1.0));
  const socketEdge = mirror(ellipsoid([eye.x, eye.y + eye.r * 0.06, ez + eye.r * 0.9], [eye.r * 1.08, eye.r * 0.92, eye.r * 0.46]));

  // Bouche
  const S = 24, zt = Array.from({ length: S + 1 }, (_, i) => z((i / S) * m.w * 1.25, m.y));
  const mz = (x: number) => {
    const f = clamp(Math.abs(x) / (m.w * 1.25), 0, 1) * S, i = Math.min(S - 1, Math.floor(f));
    return mix(zt[i]!, zt[i + 1]!, f - i);
  };
  const lineY = (x: number) => m.y + m.curve * (x / m.w) ** 2 + (m.kind === 'line' ? (m.skew ?? 0) * (x / m.w) : 0);
  let open: Sdf | null = null;
  const region = (grow: number): Sdf => (x, y) => {
    const g = m as Extract<Mouth, { kind: 'grin' }>;
    const u = clamp(Math.abs(x) / g.w, 0, 1);
    const up = lineY(x), low = up - g.open * Math.pow(1 - u ** 2.2, 0.62);
    return Math.max(y - up, low - y, (Math.abs(x) - g.w) * 0.9) * 0.9 - grow;
  };
  const depth = m.kind === 'grin' ? m.depth ?? 0.028 : 0;
  if (m.kind === 'grin') {
    const r = region(0);
    open = (x, y, zz) => smax(r(x, y, zz), mz(x) - depth - zz, 0.002);
  }

  const skinBase: Sdf = (x, y, zz) => {
    let v = bare(x, y, zz);
    v = smax(v, -socketEdge(x, y, zz), 0.008);
    v = Math.max(v, -socket(x, y, zz));
    if (open) v = smax(v, -open(x, y, zz), 0.0015);
    return v;
  };

  const mw = m.w;
  const gauss = (x: number, y: number, c: readonly [number, number], r: number) => Math.exp(-((x - c[0]) ** 2 + (y - c[1]) ** 2) / (r * r));
  const faceWeights: Part['weights'] = (x, yy, zz) => {
    const y = yy - b.chinY, zf = zz - b.headZ;
    const front = smoothstep(anchors.jaw[2], anchors.jaw[2] + 0.05, zf);
    const c = [anchors.mouth[0], anchors.mouth[1]] as const;
    const mL = 0.9 * front * gauss(x, y, c, mw * 0.55), mR = 0.9 * front * gauss(x, y, [-c[0], c[1]], mw * 0.55);
    const split = m.kind === 'grin' ? lineY(x) - m.open * 0.45 * Math.sqrt(Math.max(0, 1 - (x / mw) ** 2)) : lineY(x);
    const back = smoothstep(anchors.jaw[2] - 0.03, anchors.jaw[2] + 0.04, zf);
    const jaw = smoothstep(split + 0.004, split - 0.006, y) * back * (1 - 0.55 * smoothstep(mw * 0.6, mw * 1.1, Math.abs(x)));
    const by = anchors.brow[1], bx = anchors.brow[0];
    const bL = 0.5 * front * gauss(x, y, [bx, by], 0.03), bR = 0.5 * front * gauss(x, y, [-bx, by], 0.03);
    const free = Math.min(0.95, mL + mR + bL + bR);
    const jw = jaw * (1 - free * 0.5);
    return [['head', Math.max(0, 1 - free - jw)], ['mouthL', mL], ['mouthR', mR], ['jaw', jw], ['browL', bL], ['browR', bR]];
  };
  const blush = (x: number, yy: number, zz: number) => {
    if (zz - b.headZ < 0) return 0;
    let v = 0;
    for (const [bx, by, r, f] of d.blush ?? []) v += f * (gauss(x, yy - b.chinY, [bx, by], r) + (bx ? gauss(x, yy - b.chinY, [-bx, by], r) : 0));
    return clamp(v, 0, 1);
  };

  const parts: Part[] = [
    part('skin', skinBase, { h: 0.0036, err: 0.0017, weights: faceWeights, tint: blush, soft: 0.45 }),
    part('skin', cut(earOuter, earIn, 0.003), { h: 0.003, err: 0.0018, soft: 0.3, tint: () => 0.45 }),
    part('nose', mirrorHull(d.nose), { h: 0.003, err: 0.0012, soft: 0.2, tint: (_x, y, zz) => smoothstep(noseTip[2] - 0.075, noseTip[2] - 0.01, zz - b.headZ) * smoothstep(noseTip[1] + 0.07, noseTip[1] + 0.02, y - b.chinY) }),
  ];

  // Sourcils : barres épaisses au relief marqué.
  const bp = d.brow.pts.map(([x, y]): V3 => [x, y, z(x, y) + d.brow.t * 0.35]);
  const tip = d.brow.tip ?? 0.35;
  const bh = (t: number) => d.brow.h * 0.5 * (t < 0.12 ? 0.85 + t * 1.25 : 1) * mix(1, tip, smoothstep(0.55, 1, t));
  const browL = lock(bp, bh, (t) => d.brow.t * mix(1, 0.7, t), [0, 0, 1], 3.2);
  for (const sd of [1, -1] as const) {
    parts.push(part('brow', (x, y, zz) => browL(x * sd, y, zz), { h: 0.0026, err: 0.0012, weights: () => [[sd > 0 ? 'browL' : 'browR', 1]], thin: true, soft: 0.1 }));
  }

  // Yeux : globe, paupières articulées, trait de cils.
  const R = eye.r;
  for (const sd of [1, -1]) {
    const c: V3 = [eye.x * sd, eye.y, ez], N = sd > 0 ? 'L' : 'R';
    const ang = (y: number, zz: number) => Math.atan2(y - c[1], zz - c[2]);
    const slant = (x: number) => (eye.tilt * (Math.abs(x) - eye.x)) / R;
    const upper: Sdf = (x, y, zz) => {
      const r = Math.hypot(x - c[0], y - c[1], zz - c[2]);
      return smax(Math.abs(r - R - 0.0024) - 0.0021, (eye.open + slant(x) - ang(y, zz)) * r * 0.9, 0.001);
    };
    const lower: Sdf = (x, y, zz) => {
      const r = Math.hypot(x - c[0], y - c[1], zz - c[2]);
      return smax(Math.abs(r - R - 0.0016) - 0.0016, (ang(y, zz) + eye.low - slant(x) * 0.7) * r * 0.9, 0.001);
    };
    const eb: Box = [c[0] - R - 0.008, c[1] - R - 0.008, c[2] - R * 0.2, c[0] + R + 0.008, c[1] + R + 0.008, c[2] + R + 0.01];
    parts.push(part('lid', upper, { box: eb, h: 0.0021, err: 0.0009, weights: () => [[`lid${N}`, 1]], thin: true, soft: 0.5 }));
    parts.push(part('lid', lower, { box: eb, h: 0.0021, err: 0.0009, weights: () => [[`low${N}`, 1]], thin: true, soft: 0.5 }));
    const lp: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = mix(-1.12, 1.18, i / 8), x = c[0] + sd * Math.sin(a) * R, e2 = eye.open + slant(x), r = R + 0.0052;
      lp.push([c[0] + sd * Math.sin(a) * r, c[1] + Math.cos(a) * Math.sin(e2) * r, c[2] + Math.cos(a) * Math.cos(e2) * r]);
    }
    if (eye.wing) {
      const l = lp[8]!;
      lp.push([l[0] + sd * R * 0.34, l[1] + R * 0.34, l[2] - R * 0.05]);
    }
    const lw = eye.lash ?? 0.0026;
    parts.push(part('lash', lock(lp, (t) => lw * (0.55 + 0.75 * t) * (t > 0.9 ? 0.55 : 1), () => 0.0022, [0, 0, 1], 2), {
      box: eb.map((v, i) => v + (i < 3 ? -0.02 : 0.02)) as unknown as Box, h: 0.0019, err: 0.0008, weights: () => [[`lid${N}`, 1]], thin: true,
    }));
    parts.push(part('eye', sphere(c, R), { box: [c[0] - R - 0.004, c[1] - R - 0.004, c[2] - 0.004, c[0] + R + 0.004, c[1] + R + 0.004, c[2] + R + 0.004], h: 0.0042, err: 0.0006, weights: () => [[`eye${N}`, 1]], thin: true, soft: 1 }));
  }

  if (m.kind === 'line') {
    const at = (x: number, dy: number, dz: number): V3 => [x, lineY(x) + dy, z(clamp(x, -mw, mw), m.y) + dz];
    const xs = Array.from({ length: 11 }, (_, i) => mix(-mw, mw, i / 10));
    const r = m.r ?? 0.0024;
    if (m.lip) {
      const bow = (t: number) => Math.sin(Math.PI * clamp(t, 0.02, 0.98));
      const l = m.lip;
      parts.push(part('lips', union(
        lock(xs.map((x) => at(x * 0.94, l * 0.42 * (1 - (x / mw) ** 2), 0.0)), (t) => l * 0.55 * bow(t) ** 0.7 * (1 - 0.25 * Math.exp(-(((t - 0.5) / 0.06) ** 2))), (t) => 0.0065 * bow(t) ** 0.5 + 0.001, [0, 0, 1], 1.8),
        lock(xs.map((x) => at(x * 0.86, -l * 0.62 * (1 - (x / mw) ** 2), 0.001)), (t) => l * 0.72 * bow(t) ** 0.7, (t) => 0.0085 * bow(t) ** 0.5 + 0.001, [0, 0, 1], 1.8)),
      { h: 0.0022, err: 0.001, weights: faceWeights, thin: true, soft: 0.2 }));
    }
    parts.push(part('mouth', lock(xs.map((x) => at(x, 0, m.lip ? 0.005 : 0)), (t) => r * (0.55 + 0.6 * Math.sin(Math.PI * clamp(t, 0, 1))), () => (m.lip ? 0.0042 : 0.0026), [0, 0, 1], 2), {
      h: 0.0017, err: 0.0007, weights: faceWeights, thin: true,
    }));
  } else {
    const g = m, r0 = region(0), r1 = region(0.006), rl = region(g.lip);
    const lining: Sdf = (x, y, zz) => Math.max(r1(x, y, zz), zz - mz(x) + 0.004, mz(x) - depth - 0.006 - zz, -open!(x, y, zz));
    parts.push(part('mouth', lining, { h: 0.0032, err: 0.0012, weights: faceWeights, thin: true }));
    const row = (lo: Sdf): Sdf => (x, y, zz) => Math.max(r1(x, y, zz) + 0.002, lo(x, y, zz), zz - mz(x) + 0.0045, mz(x) - 0.017 - zz);
    parts.push(part('teeth', row((x, y) => lineY(x) - g.teeth * Math.pow(Math.max(0, 1 - (x / g.w) ** 2), 0.4) - y), { h: 0.0026, err: 0.001, weights: () => [['head', 1]], thin: true, soft: 0.3 }));
    if (g.lower) {
      const low = (x: number) => lineY(x) - g.open * Math.pow(Math.max(0, 1 - (x / g.w) ** 2), 0.62);
      parts.push(part('teeth', row((x, y) => Math.max(y - low(x) - g.teeth * 0.55, Math.abs(x) - g.w * 0.72)), { h: 0.0026, err: 0.001, weights: () => [['jaw', 1]], thin: true, soft: 0.3 }));
      parts.push(part('tongue', ellipsoid([0, m.y - g.open * 0.78, mz(0) - depth * 0.62], [g.w * 0.5, g.open * 0.24, depth * 0.5]), { h: 0.003, err: 0.0012, weights: () => [['jaw', 1]], thin: true }));
    }
    const rim: Sdf = (x, y, zz) => Math.max(rl(x, y, zz), -r0(x, y, zz) + 0.0002, Math.abs(zz - mz(x) + 0.001) - 0.0055);
    parts.push(part('lips', rim, { h: 0.0022, err: 0.001, weights: faceWeights, thin: true, soft: 0.2 }));
  }
  void inflate; void box;
  return { ctx: { face: bare, skull, z, part, anchors, faceWeights }, parts };
}

/** Polyèdre symétrique : chaque point hors du plan médian est dédoublé. */
export const mirrorHull = (p: V3[], r = 0.0015): Sdf => hull(p.flatMap((q) => (Math.abs(q[0]) < 1e-6 ? [q] : [q, [-q[0], q[1], q[2]] as V3])), r);
export const sideOnly = only;
