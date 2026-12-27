/** Corps et vêtements, construits sur la morphologie propre à chaque personnage. */
import { box, clamp, cone, cut, ellipsoid, mirror, mix, smax, smin, smoothstep, sphere, union, type Sdf } from '../lib/sdf';
import { ARM_DIR, FINGERS, FINGER_SHAPE, HAND_DORSAL, add, handToBody, type Build, type Slot, type V3 } from '../../src/scene/characters/skeleton';
import { frontZ, hull, limb, lock, loft, ring, round, spline, type Row } from './forms';
import type { Box, Part, Weights } from './head';

type LimbRow = readonly [number, number, number, number?, number?];
/** Prolonge un membre au-delà de ses articulations pour qu'elles ne se pincent pas. */
const ext = (rows: LimbRow[]): LimbRow[] => {
  const a = rows[0]!, b = rows[rows.length - 1]!;
  return [[a[0] - 0.09, a[1], a[2], a[3], a[4]], ...rows, [b[0] + 0.09, b[1], b[2], b[3], b[4]]];
};
export interface BodyDef {
  torso: Row[];
  /** Cou : rayon en haut, en bas, avancée du haut. */
  neck: [number, number];
  /** Bras, avant-bras : [t, profondeur, épaisseur]. */
  upper: LimbRow[];
  fore: LimbRow[];
  thigh: LimbRow[];
  calf: LimbRow[];
  delt: number;
  n?: number;
}

export interface Ctx {
  b: Build;
  d: BodyDef;
  rest: Record<string, V3>;
  torso: Sdf;
  neck: Sdf;
  arms: Sdf;
  legs: Sdf;
  armU: (x: number, y: number) => number;
  legU: (y: number) => number;
  weights: (x: number, y: number, z: number) => Weights;
  part: (slot: Slot, sdf: Sdf, extra?: Partial<Part>) => Part;
  front: (x: number, y: number, off?: number) => V3;
}

export function buildBody(d: BodyDef, b: Build, rest: Record<string, V3>): Ctx {
  const torso = loft(d.torso, { cap: 0.03 });
  const neck = cone([0, b.neckY - 0.05, b.neckZ - 0.01], [0, b.chinY + 0.06, mix(b.neckZ, b.headZ, 0.7) - 0.01], d.neck[1], d.neck[0]);
  const S = rest.upperL!, E = rest.foreL!, W = rest.handL!;
  const n = d.n ?? 2.6;
  const U = ext(d.upper), Fo = ext(d.fore), Th = ext(d.thigh), Ca = ext(d.calf);
  const arms = mirror(round(0.008,
    limb(S, E, HAND_DORSAL, U, n, 0.02), limb(E, W, HAND_DORSAL, Fo, n, 0.02), sphere(add(S, [0, -0.005, 0]), d.delt)));
  const T = rest.thighL!, K = rest.calfL!, F = rest.footL!;
  const legs = mirror(round(0.006, limb(T, K, [0, 0, 1], Th, 2.5, 0.02), limb(K, F, [0, 0, 1], Ca, 2.5, 0.02)));
  const armU = (x: number, y: number) => ((Math.abs(x) - S[0]) * ARM_DIR[0] + (y - S[1]) * ARM_DIR[1]);
  const legU = (y: number) => T[1] - y;

  const segs: { bone: string; f: Sdf; r: number }[] = [];
  const seg = (bone: string, p: V3, q: V3, r: number) => segs.push({ bone, f: cone(p, q, 0), r });
  const wAt = (y: number) => {
    let w = d.torso[0]![1];
    for (const r of d.torso) if (r[0] <= y) w = r[1];
    return w;
  };
  seg('hips', [0, b.hipY - 0.04, 0], [0, b.hipY + 0.03, 0], wAt(b.hipY));
  seg('spine', [0, b.spineY, 0], [0, mix(b.spineY, b.chestY, 0.6), 0], wAt(b.spineY));
  seg('chest', [0, b.chestY + 0.03, 0], [0, b.shoulder[1] - 0.03, 0], wAt(b.chestY + 0.05) * 0.95);
  seg('neck', [0, b.neckY + 0.02, b.neckZ], [0, b.chinY + 0.02, b.neckZ], d.neck[1]);
  const ru = d.upper[0]![1], rf = d.fore[1]![1], rt = d.thigh[0]![1], rc = d.calf[0]![1];
  for (const s of ['L', 'R']) {
    const m = s === 'L' ? 1 : -1;
    const P = (v: V3): V3 => [v[0] * m, v[1], v[2]];
    seg(`clav${s}`, P([0.05, S[1], S[2]]), P(add(S, [-ru * 0.7, 0, 0])), 0.05);
    seg(`upper${s}`, P(add(S, ARM_DIR, 0.02)), P(add(E, ARM_DIR, -0.02)), ru);
    seg(`fore${s}`, P(add(E, ARM_DIR, 0.02)), P(add(W, ARM_DIR, 0.05)), Math.min(rf, ru * 1.15));
    seg(`thigh${s}`, P(add(T, [0, -0.06, 0])), P(add(K, [0, 0.03, 0])), rt);
    seg(`calf${s}`, P(add(K, [0, -0.03, 0])), P(add(F, [0, 0.03, 0])), rc);
  }
  const weights = (x: number, y: number, z: number): Weights => segs.map(({ bone, f, r }): [string, number] => {
    const side = bone.slice(-1);
    const wrong = (side === 'L' && x < -0.015) || (side === 'R' && x > 0.015);
    const armBone = /^(fore|clav|upper)/.test(bone);
    const legBone = /^(thigh|calf)/.test(bone);
    // Un bras qui pend près des hanches ne doit rien emprunter aux jambes, et inversement.
    if (wrong || (legBone && y > b.hipY + 0.10) || (armBone && !bone.startsWith('clav') && armU(x, y) < -ru * 1.3)) return [bone, 0];
    return [bone, Math.pow(r / Math.max(0.004, f(x, y, z)), 7)];
  });
  const part: Ctx['part'] = (slot, sdf, extra) => ({ slot, sdf, h: 0.0065, err: 0.0036, weights, soft: 0.12, ...extra });
  const front = (x: number, y: number, off = 0): V3 => [x, y, frontZ((a, bb, c) => torso(a, bb, c) - off, x, y)];
  return { b, d, rest, torso, neck, arms, legs, armU, legU, weights, part, front };
}

// ————————————————————————————————————————————————— Peau et mains

/** Peau visible : cou, décolleté, bras et jambes nus selon la tenue. */
export function skin(c: Ctx, o: { arms?: number; legs?: number; chest?: number; torso?: boolean } = {}): Part[] {
  const out: Part[] = [];
  const neckBlend: Sdf = (x, y, z) => smin(c.neck(x, y, z), c.torso(x, y, z), 0.05);
  const lowest = o.torso ? c.b.hipY : o.chest ?? c.b.neckY - 0.12;
  out.push(c.part('skin', (x, y, z) => smax(neckBlend(x, y, z), lowest - y, 0.004), { h: 0.0055, err: 0.0024, soft: 0.45, weights: neckWeights(c) }));
  if (o.arms !== undefined) {
    const from = o.arms;
    out.push(c.part('skin', (x, y, z) => smax(c.arms(x, y, z), from - c.armU(x, y), 0.004), { err: 0.0028, soft: 0.4 }));
  }
  if (o.legs !== undefined) {
    const from = o.legs;
    out.push(c.part('skin', (x, y, z) => smax(c.legs(x, y, z), from - c.legU(y), 0.004), { err: 0.0026, soft: 0.4 }));
  }
  return out;
}
/** Le haut du cou suit la tête sans se pincer. */
const neckWeights = (c: Ctx): Part['weights'] => (x, y, z) => {
  const h = smoothstep(c.b.chinY - 0.02, c.b.chinY + 0.05, y) * smoothstep(c.d.neck[1] * 2.4, c.d.neck[1] * 1.4, Math.abs(x));
  return [...c.weights(x, y, z).map(([n, w]): [string, number] => [n, w]), ['head', h * 1e5]].map(([n, w]) => [n, n === 'head' ? w : w] as [string, number]);
};

export function hands(c: Ctx, slot: Slot = 'skin', nails?: Slot): Part[] {
  const out: Part[] = [];
  const k = c.b.hand, W = c.rest.handL!;
  const H = (p: V3): V3 => handToBody(W, [p[0] * k, p[1] * k, p[2] * k]);
  for (const sd of [1, -1] as const) {
    const s = sd > 0 ? 'L' : 'R';
    const M = (p: V3): V3 => [p[0] * sd, p[1], p[2]];
    const palm = hull([
      [-0.012, 0.012, 0.022], [-0.012, 0.012, -0.022], [-0.012, -0.014, 0.022], [-0.012, -0.014, -0.022],
      [0.090, 0.013, 0.040], [0.094, 0.014, -0.002], [0.082, 0.010, -0.038], [0.088, -0.013, 0.040], [0.080, -0.013, -0.038],
      [0.040, 0.018, 0.030], [0.035, 0.016, -0.030], [0.030, -0.021, 0.034], [0.030, -0.020, -0.034],
    ].map((p) => M(H(p as unknown as V3))), 0.003 * k);
    const segsF: { bone: string; a: V3; b: V3; r: number }[] = [];
    const tips: Sdf[] = [], nail: Sdf[] = [];
    for (const f of FINGERS) {
      const g = FINGER_SHAPE[f];
      const p0 = g.base, p1 = add(g.base, g.dir, g.l1), p2 = add(p1, g.dir, g.l2 * 0.9);
      const a = M(H(p0)), b = M(H(p1)), e = M(H(p2));
      const up: V3 = M([HAND_DORSAL[0], HAND_DORSAL[1], f === 'thumb' ? 0.6 : 0]);
      tips.push(limb(a, b, up, [[-0.35, g.r1 * k, g.r1 * k * 0.95], [1.06, g.r1 * k * 0.94, g.r1 * k * 0.9]], 3, 0.004 * k));
      tips.push(limb(b, e, up, [[-0.06, g.r1 * k * 0.94, g.r1 * k * 0.92], [0.7, g.r2 * k, g.r2 * k * 0.92], [1.12, g.r2 * k * 0.72, g.r2 * k * 0.62]], 3, 0.005 * k));
      segsF.push({ bone: `${f}1${s}`, a, b, r: g.r1 * k }, { bone: `${f}2${s}`, a: b, b: e, r: g.r2 * k });
      if (nails) {
        const np = M(H([p2[0] - g.dir[0] * 0.004, p2[1] + g.r2 * 0.62, p2[2] - g.dir[2] * 0.004]));
        nail.push(ellipsoid(np, [0.0062 * k, 0.0062 * k, 0.0056 * k]));
      }
    }
    const web = hull([H([0.012, 0.008, 0.02]), H([0.06, 0.008, 0.034]), H([0.05, -0.014, 0.034]), H([0.012, -0.016, 0.02]), H([0.044, -0.004, 0.052]), H([0.034, -0.012, 0.050])].map(M), 0.004 * k);
    const hand = round(0.004 * k, round(0.006 * k, palm, web), ...tips);
    const hw: Part['weights'] = (x, y, z) => {
      const p = segsF.map((q): [string, number] => [q.bone, Math.pow(q.r / Math.max(0.003, cone(q.a, q.b, 0)(x, y, z)), 6)]);
      const u = ((x * sd - W[0]) * ARM_DIR[0] + (y - W[1]) * ARM_DIR[1]) / k;
      p.push([`hand${s}`, u < 0.07 ? 6 : 1.1], [`fore${s}`, u < 0.004 ? 14 * smoothstep(0.004, -0.02, u) : 0]);
      return p;
    };
    const lo = H([0.09, 0, 0]);
    const R = 0.14 * k;
    const bx: Box = [Math.min(sd * lo[0] - R, sd * lo[0] + R), lo[1] - R, lo[2] - 0.09 * k, sd * lo[0] + R, lo[1] + R, lo[2] + 0.115 * k];
    out.push(c.part(slot, hand, { box: bx, h: 0.0031 * k, err: 0.0014 * k, weights: hw, soft: 0.35 }));
    if (nails && nail.length) out.push(c.part(nails, union(...nail), { box: bx, h: 0.0022 * k, err: 0.0008, weights: hw, thin: true }));
  }
  return out;
}

// ————————————————————————————————————————————————— Vêtements

const TRUNK = (c: Ctx) => (off: number, rows?: Row[]): Sdf => {
  const t = rows ? loft(rows, { cap: 0.02 }) : c.torso;
  return (x, y, z) => t(x, y, z) - off;
};
/** Échancrure en V : négatif à l'intérieur. */
export const vee = (yB: number, yT: number, w: number, z0 = 0): Sdf => (x, y, z) => {
  const t = Math.max(0, (y - yB) / (yT - yB));
  return Math.max((Math.abs(x) - t * w) * 0.92, (yB - y) * 0.6, z0 - z);
};
/** Encolure autour du cou. */
const neckHole = (c: Ctx, r: number): Sdf => cone([0, c.b.neckY - 0.03, c.b.neckZ], [0, c.b.neckY + 0.2, mix(c.b.neckZ, c.b.headZ, 0.8)], r, r + 0.02);

export type Sleeve = 'long' | 'rolled' | 'short' | 'none';
/** Manches ; `end` se mesure depuis l'épaule. */
export function sleeves(c: Ctx, slot: Slot, o: { end: number; off?: number; puff?: number; cuff?: { slot: Slot; w: number; off?: number }; from?: number }): Part[] {
  const off = o.off ?? 0.011, puff = o.puff ?? 0;
  const L = c.b.upper + c.b.fore;
  const fold = (u: number, z: number) => 0.0045 * Math.sin((u / L) * 34 + z * 22) * smoothstep(0.14, 0.02, Math.abs(u - c.b.upper));
  const s: Sdf = (x, y, z) => {
    const u = c.armU(x, y);
    const p = puff * Math.sin(Math.PI * clamp((u - 0.04) / (o.end - 0.04), 0, 1)) ** 0.7;
    return Math.max(c.arms(x, y, z) - off - p - fold(u, z), u - o.end, (o.from ?? -0.035) - u);
  };
  const out = [c.part(slot, s, { err: 0.0042 })];
  if (o.cuff) {
    const w = o.cuff.w, co = o.cuff.off ?? 0.02;
    out.push(c.part(o.cuff.slot, (x, y, z) => {
      const u = c.armU(x, y) - o.end;
      return smax(c.arms(x, y, z) - off - co + 0.004 * Math.abs(Math.sin(z * 30 + 1)), Math.max(u - w * 0.5, -w * 0.5 - u), 0.007);
    }, { err: 0.003 }));
  }
  return out;
}

/** Buste d'un haut : chemise, gilet, veste, maillot. */
export function top(c: Ctx, slot: Slot, o: {
  off: number; hem: number; rows?: Row[]; v?: { yB: number; w: number }; open?: number; openSlope?: number; neck?: number; points?: number; sleeveless?: number; flare?: number; shoulders?: boolean; err?: number;
}): Part {
  const trunk = TRUNK(c)(o.off, o.rows);
  const base: Sdf = (x, y, z) => smin(trunk(x, y, z), c.neck(x, y, z) - o.off, 0.05);
  const hole = neckHole(c, o.neck ?? c.d.neck[1] + 0.008);
  const V = o.v ? vee(o.v.yB, c.b.neckY + 0.06, o.v.w) : null;
  const s: Sdf = (x, y, z) => {
    let d = base(x, y, z) - (o.flare ?? 0) * smoothstep(c.b.spineY + 0.05, o.hem, y);
    if (o.shoulders !== false) d = smin(d, Math.max(c.arms(x, y, z) - o.off, c.armU(x, y) - 0.03), 0.03);
    // Pans en pointe d'un gilet, à l'avant.
    const hem = o.hem + (o.points ? smoothstep(-0.01, 0.03, z) * (o.points * Math.abs(Math.abs(x) - 0.055) / 0.055 * smoothstep(0.12, 0.02, Math.abs(x)) - o.points * 0.4) : 0);
    d = Math.max(d, hem - y);
    d = smax(d, -hole(x, y, z), 0.004);
    if (V) d = smax(d, -V(x, y, z), 0.004);
    if (o.open !== undefined) d = Math.max(d, Math.min(o.open + (o.openSlope ?? 0.10) * Math.max(0, (o.hem + 0.05 - y)) - Math.abs(x), z));
    if (o.sleeveless !== undefined) d = smax(d, -Math.max(c.arms(x, y, z) - o.off - 0.035, o.sleeveless - Math.abs(x)), 0.004);
    return d;
  };
  return c.part(slot, s, { err: o.err ?? 0.0040 });
}

/**
 * Col rabattu à pointes : une coque posée sur le vêtement, qui descend du cou et suit
 * l'épaule. `off` est l'épaisseur du vêtement qu'elle recouvre.
 */
export function collar(c: Ctx, slot: Slot, o: { r?: number; top?: number; back?: number; front: number; gap?: number; slope?: number; stand?: boolean; thick?: number; off?: number }): Part[] {
  const r0 = o.r ?? c.d.neck[1] + 0.012, yT = o.top ?? c.b.neckY + 0.045, back = o.back ?? 0.05, th = o.thick ?? 0.0038;
  const lift = (o.off ?? 0.010) + 0.012;
  const cz = (y: number) => c.b.neckZ + (y - c.b.neckY) * 0.25;
  const topAt = (z: number) => yT - 0.022 * smoothstep(0, r0, z - c.b.neckZ);
  const under: Sdf = (x, y, z) => {
    const neck = (Math.hypot(x, z - cz(y)) - r0 - 0.004 - 0.12 * Math.max(0, yT - y)) * 0.95;
    return smin(smin(smin(c.torso(x, y, z), Math.max(c.arms(x, y, z), c.armU(x, y) - 0.03), 0.03), c.neck(x, y, z), 0.05) - lift, neck, 0.03);
  };
  const wing: Sdf = (x, y, z) => {
    const zz = z - cz(y), r = Math.hypot(x, zz), a = Math.atan2(Math.abs(x), zz);
    const drop = topAt(z) - y;
    // Longueur : courte sur la nuque, longue vers la pointe.
    const len = mix(o.front, back, smoothstep(0.35, 1.3, a));
    const gap = Math.min((o.gap ?? 0.006) + Math.max(0, drop) * (o.slope ?? 0.35) - Math.abs(x), zz);
    return Math.max(Math.abs(under(x, y, z)) - th, (Math.hypot(Math.max(0, drop), Math.max(0, r - r0)) - len) * 0.8, -drop * 0.9, gap * 0.9);
  };
  const out = [c.part(slot, wing, { h: 0.0040, err: 0.0018, weights: collarWeights(c) })];
  if (o.stand !== false) {
    const band: Sdf = (x, y, z) => {
      const zz = z - cz(y), r = Math.hypot(x, zz);
      return Math.max(Math.abs(r - r0 + 0.002) - 0.0045, y - topAt(z) + 0.001, yT - 0.075 - y, Math.min((o.gap ?? 0.006) * 0.6 + Math.max(0, topAt(z) - y) * 0.2 - Math.abs(x), zz));
    };
    out.push(c.part(slot, band, { h: 0.0042, err: 0.0018, weights: collarWeights(c) }));
  }
  return out;
}
const collarWeights = (c: Ctx): Part['weights'] => (_x, y) => {
  const t = smoothstep(c.b.neckY - 0.04, c.b.neckY + 0.08, y);
  return [['chest', 1 - t * 0.5], ['neck', t * 0.5]];
};

/** Revers posés sur la veste, le long de l'échancrure. */
export function lapels(c: Ctx, slot: Slot, o: { off: number; rows?: Row[]; yB: number; w: number; width: number; notch?: number; shawl?: boolean }): Part {
  const base = TRUNK(c)(o.off, o.rows);
  const V = vee(o.yB, c.b.neckY + 0.06, o.w), hole = neckHole(c, c.d.neck[1] + 0.006);
  const yT = c.b.neckY + 0.03, notchY = mix(o.yB, yT, o.notch ?? 0.72);
  const s: Sdf = (x, y, z) => {
    const e = Math.min(V(x, y, z), hole(x, y, z));
    const t = clamp((y - o.yB) / (yT - o.yB), 0, 1);
    let w = o.shawl ? o.width * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.62)) : y < notchY ? mix(0.012, o.width, clamp((y - o.yB) / (notchY - o.yB), 0, 1)) : o.width * 0.62;
    if (z < c.b.neckZ) w = 0.03;
    return Math.max((Math.abs(base(x, y, z) - 0.006) - 0.0052) * 0.9, -e + 0.0005, (e - w) * 0.8, o.yB + 0.004 - y);
  };
  return c.part(slot, s, { h: 0.0044, err: 0.0018 });
}

export function buttons(c: Ctx, slot: Slot, pts: [number, number][], off: number, r = 0.009): Part {
  return c.part(slot, union(...pts.map(([x, y]) => {
    const p = c.front(x, y, off);
    return ellipsoid([p[0], p[1], p[2] + 0.002], [r, r, r * 0.55]);
  })), { h: 0.003, err: 0.0012, thin: true });
}

export interface TrouserOpts { waist: number; hem: number; off?: number; thigh: LimbRow[]; calf?: LimbRow[]; cuff?: { h: number; off: number }; cargo?: boolean; gather?: boolean; creased?: boolean; seat?: number }
/** Pantalons et shorts : bassin puis jambes, avec revers ou poches. */
export function trousers(c: Ctx, o: TrouserOpts, slot: Slot = 'trousers'): Part[] {
  const T = c.rest.thighL!, K = c.rest.calfL!, F = c.rest.footL!;
  const leg = mirror(round(0.006, limb(T, K, [0, 0, 1], ext(o.thigh), 2.6, 0.02), ...(o.calf ? [limb(K, F, [0, 0, 1], ext(o.calf), 2.6, 0.02)] : [])));
  const off = o.off ?? 0.006;
  const s: Sdf = (x, y, z) => {
    const fold = 0.0028 * Math.sin(y * 75 + x * 22) * (smoothstep(0.09, 0.02, Math.abs(y - K[1])) + smoothstep(0.12, 0.02, y - o.hem));
    const cr = o.creased && z > 0 ? 0.005 * Math.exp(-(((Math.abs(x) - c.b.hipX * 1.08) / 0.014) ** 2)) : 0;
    let d = smin(Math.max(c.torso(x, y, z) - off - (o.seat ?? 0), y - o.waist), leg(x, y, z) - fold - cr, 0.045);
    d = Math.max(d, y - o.waist, o.hem - y);
    return d;
  };
  const out = [c.part(slot, s, { h: 0.007, err: 0.0045 })];
  if (o.cuff) {
    const { h, off: co } = o.cuff;
    out.push(c.part(slot, (x, y, z) => smax(leg(x, y, z) - co, Math.max(o.hem - 0.004 - y, y - o.hem - h), 0.005), { err: 0.003 }));
  }
  if (o.cargo) {
    const y = mix(T[1], K[1], 0.52);
    out.push(c.part(slot, mirror(union(box([T[0] + o.thigh[1]![1] * 0.95, y, 0], [0.024, 0.062, 0.052], 0.008), box([T[0] + o.thigh[1]![1] * 0.95 + 0.004, y + 0.045, 0], [0.027, 0.022, 0.056], 0.006))), { err: 0.0015 }));
  }
  return out;
}

export function belt(c: Ctx, slot: Slot, y: number, h = 0.018, off = 0.014, buckle?: Slot): Part[] {
  const out = [c.part(slot, (x, yy, z) => smax(Math.abs(c.torso(x, yy, z) - off) - 0.006, Math.abs(yy - y) - h, 0.003), { h: 0.0055, err: 0.0022 })];
  if (buckle) {
    const p = c.front(0, y, off + 0.004);
    out.push(c.part(buckle, box([0, y, p[2]], [0.02, h * 1.1, 0.006], 0.003), { h: 0.0035, err: 0.001, thin: true }));
  }
  return out;
}

const footW: Part['weights'] = (x) => [[x > 0 ? 'footL' : 'footR', 1]];
export type Shoe = 'oxford' | 'loafer' | 'heel' | 'sneaker' | 'hightop' | 'sandal';
export function shoes(c: Ctx, kind: Shoe, k = 1, toe = 0.30): Part[] {
  const F = c.rest.footL!, x0 = F[0];
  // Repère du pied : ouvert de quelques degrés vers l'extérieur.
  const P = (x: number, y: number, z: number): V3 => [x0 + (x * Math.cos(toe) + z * Math.sin(toe)) * k, y * k, F[2] + (-x * Math.sin(toe) + z * Math.cos(toe)) * k];
  const H = (pts: [number, number, number][], r = 0.004) => mirror(hull(pts.flatMap(([x, y, z]) => [P(x, y, z), P(-x, y, z)]), r));
  const up: Partial<Part> = { h: 0.0048, err: 0.0018, weights: footW };
  if (kind === 'heel') {
    const sole = mirror(union(
      hull([P(-0.026, 0.004, 0.12), P(0.026, 0.004, 0.12), P(0, 0.004, 0.175), P(-0.022, 0.004, 0.07), P(0.022, 0.004, 0.07), P(-0.024, 0.03, 0.12), P(0.024, 0.03, 0.12), P(0, 0.018, 0.168), P(0.02, 0.05, 0.06), P(-0.02, 0.05, 0.06)], 0.002),
      hull([P(-0.022, 0.03, 0.08), P(0.022, 0.03, 0.08), P(-0.022, 0.075, -0.035), P(0.022, 0.075, -0.035), P(-0.024, 0.02, 0.085), P(0.024, 0.02, 0.085), P(-0.02, 0.058, -0.04), P(0.02, 0.058, -0.04)], 0.002),
      hull([P(-0.022, 0.065, -0.045), P(0.022, 0.065, -0.045), P(-0.02, 0.105, -0.04), P(0.02, 0.105, -0.04), P(-0.02, 0.065, 0.0), P(0.02, 0.065, 0.0), P(-0.018, 0.10, -0.02), P(0.018, 0.10, -0.02)], 0.002),
      cone(P(0, 0.07, -0.036), P(0, 0.004, -0.045), 0.012, 0.0045)));
    const foot = mirror(hull([P(-0.02, 0.05, 0.05), P(0.02, 0.05, 0.05), P(-0.02, 0.034, 0.115), P(0.02, 0.034, 0.115), P(0.018, 0.11, -0.03), P(-0.018, 0.11, -0.03), P(0.018, 0.11, 0.02), P(-0.018, 0.11, 0.02), P(-0.018, 0.07, -0.03), P(0.018, 0.07, -0.03)], 0.004));
    return [c.part('shoes', sole, up), c.part('skin', foot, { ...up, soft: 0.4 })];
  }
  const L = kind === 'hightop' || kind === 'sneaker' ? 0.19 : 0.185, w = kind === 'hightop' || kind === 'sneaker' ? 0.052 : 0.046;
  const soleH = kind === 'hightop' || kind === 'sneaker' ? 0.036 : 0.02;
  const sole = H([[w * 0.8, 0.002, -0.075], [w, 0.002, 0.10], [w * 0.55, 0.002, L], [w * 0.82, soleH, -0.08], [w * 1.02, soleH, 0.10], [w * 0.55, soleH, L + 0.006]], 0.003);
  if (kind === 'sandal') {
    const foot = H([[0.03, 0.02, -0.06], [0.04, 0.02, 0.10], [0.028, 0.02, 0.165], [0.03, 0.10, -0.045], [0.03, 0.10, 0.02], [0.036, 0.05, 0.09], [0.024, 0.036, 0.16]], 0.004);
    const strap = (z: number, h: number) => (x: number, y: number, zz: number) => Math.max(foot(x, y, zz) - 0.007, Math.abs((zz - F[2]) / k - z - 0.02) - 0.014, y - h * k);
    return [c.part('sole', sole, up), c.part('skin', foot, { ...up, soft: 0.4 }), c.part('shoes', union(strap(0.075, 0.2), strap(-0.02, 0.09)), up)];
  }
  const ankle = kind === 'hightop' ? 0.155 : 0.085;
  const upper = H([[w * 0.8, soleH, -0.072], [w * 0.95, soleH, 0.10], [w * 0.5, soleH, L - 0.006], [w * 0.8, ankle, -0.066], [w * 0.8, ankle, 0.03], [w * 0.82, 0.078, 0.07], [w * 0.7, 0.052, 0.125], [w * 0.42, 0.044, L - 0.02]], 0.004);
  const out = [c.part('sole', sole, up), c.part('shoes', upper, up)];
  if (kind === 'loafer') out.push(c.part('gold', mirror(union(cone(P(-0.022, 0.078, 0.082), P(0.022, 0.078, 0.082), 0.0045 * k), cone(P(-0.022, 0.078, 0.082), P(-0.030, 0.066, 0.082), 0.006 * k), cone(P(0.022, 0.078, 0.082), P(0.030, 0.066, 0.082), 0.006 * k))), { ...up, h: 0.003, err: 0.001, thin: true }));
  if (kind === 'oxford') out.push(c.part('lash', mirror(union(...[0.055, 0.075, 0.095].map((z) => cone(P(-0.018, 0.090 - (z - 0.055) * 0.55, z), P(0.018, 0.090 - (z - 0.055) * 0.55, z), 0.0028 * k)))), { ...up, h: 0.0028, err: 0.001, thin: true }));
  if (kind === 'hightop' || kind === 'sneaker') {
    const n = kind === 'hightop' ? 5 : 3;
    out.push(c.part('sole', mirror(union(
      ...Array.from({ length: n }, (_, i) => { const t = i / (n - 1), y = mix(kind === 'hightop' ? 0.145 : 0.088, 0.062, t), z = mix(0.036, 0.112, t); return cone(P(-0.024, y, z), P(0.024, y, z), 0.0042 * k); }),
      hull([P(-w * 0.5, soleH, L), P(w * 0.5, soleH, L), P(-w * 0.75, soleH, 0.135), P(w * 0.75, soleH, 0.135), P(-w * 0.45, 0.054, L - 0.024), P(w * 0.45, 0.054, L - 0.024), P(-w * 0.6, 0.056, 0.14), P(w * 0.6, 0.056, 0.14)], 0.003))), { ...up, h: 0.0036, err: 0.0014 }));
  }
  return out;
}

// ————————————————————————————————————————————————— Accessoires

export function bowTie(c: Ctx, slot: Slot = 'tie', s = 1, y = c.b.neckY + 0.012): Part {
  const z = c.b.neckZ + c.d.neck[1] + 0.026;
  const wing = mirror(hull([[0.006, y + 0.007, z + 0.006], [0.006, y - 0.007, z + 0.006], [0.05 * s, y + 0.026 * s, z - 0.004], [0.053 * s, y - 0.022 * s, z - 0.004], [0.042 * s, y, z + 0.016], [0.006, y, z - 0.004], [0.045 * s, y + 0.002, z - 0.014]], 0.002));
  return c.part(slot, union(wing, hull([[-0.010, y + 0.011, z], [0.010, y + 0.011, z], [-0.010, y - 0.011, z], [0.010, y - 0.011, z], [-0.007, y + 0.007, z + 0.014], [0.007, y + 0.007, z + 0.014], [-0.007, y - 0.007, z + 0.014], [0.007, y - 0.007, z + 0.014]], 0.002)), { h: 0.0032, err: 0.0011, weights: () => [['chest', 0.6], ['neck', 0.4]] });
}
export function longTie(c: Ctx, slot: Slot, yB: number, off: number, w = 0.03): Part {
  const yT = c.b.neckY + 0.012;
  const pts: V3[] = Array.from({ length: 6 }, (_, i) => { const y = mix(yT - 0.02, yB, i / 5); return c.front(0, y, off + 0.004); });
  const z = c.b.neckZ + c.d.neck[1] + 0.018;
  return c.part(slot, union(lock(pts, (t) => (t < 0.85 ? mix(0.012, w, t / 0.85) : mix(w, 0.004, (t - 0.85) / 0.15)), () => 0.006, [0, 0, 1], 3),
    hull([[-0.018, yT + 0.012, z - 0.004], [0.018, yT + 0.012, z - 0.004], [-0.010, yT - 0.024, z + 0.004], [0.010, yT - 0.024, z + 0.004], [-0.014, yT + 0.010, z + 0.012], [0.014, yT + 0.010, z + 0.012]], 0.002)), { h: 0.0036, err: 0.0013 });
}
/** Chaîne ou collier : maillons le long d'une courbe posée sur le buste. */
export function chain(c: Ctx, slot: Slot, drop: number, off: number, r = 0.0045, w = 0.075): Part {
  const pts: V3[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = mix(-1, 1, i / 14), x = w * Math.sin(a * 1.45), y = c.b.neckY + 0.02 - drop * Math.cos(a * 1.45) ** 1.2;
    const f = c.front(x, Math.min(y, c.b.neckY - 0.01), off);
    pts.push([x, y, Number.isNaN(f[2]) ? c.b.neckZ : Math.abs(a) > 0.92 ? c.b.neckZ + 0.02 : f[2] + r * 0.6]);
  }
  return c.part(slot, lock(pts, (t) => r * (1 + 0.35 * Math.sin(t * 150)), (t) => r * (1 + 0.35 * Math.cos(t * 150)), [0, 0, 1], 2), { h: 0.0028, err: 0.0011, thin: true });
}
export function watch(c: Ctx, side: 1 | -1 = 1): Part {
  const W = add(c.rest.handL!, ARM_DIR, -0.028);
  const r = c.d.fore[c.d.fore.length - 1]![1] + 0.006;
  const at: V3 = [W[0] * side, W[1], W[2]], ax: V3 = [ARM_DIR[0] * side, ARM_DIR[1], 0];
  const f = add(at, [HAND_DORSAL[0] * side, HAND_DORSAL[1], 0], r + 0.002);
  return c.part('gold', union(ring(at, ax, r, 0.0055, 1.8), sphere(f, 0.015)), { h: 0.0034, err: 0.0013, weights: () => [[side > 0 ? 'foreL' : 'foreR', 1]], thin: true });
}
export function suspenders(c: Ctx, slot: Slot, o: { off: number; waist: number; x?: number; back?: 'Y' | 'X' }): Part[] {
  const x0 = o.x ?? 0.1, yS = c.b.shoulder[1];
  const w = 0.017;
  const s: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    const t = clamp((y - o.waist) / (yS - o.waist), 0, 1);
    const cx = z > 0 ? mix(x0, x0 * 0.92, t) : t < 0.55 ? 0 : mix(0, x0 * 0.92, (t - 0.55) / 0.45);
    const d = smin(c.torso(x, y, z), Math.max(c.arms(x, y, z), c.armU(x, y) - 0.02), 0.03);
    return Math.max(Math.abs(d - o.off - 0.004) - 0.0042, (z > 0 || t >= 0.55 ? Math.abs(ax - cx) : ax) - w, o.waist - y);
  };
  const clip = (x: number, y: number, back = false) => {
    let z = back ? -0.5 : 0.5;
    for (let i = 0; i < 700 && c.torso(x, y, z) - o.off > 0.004; i++) z += back ? 0.001 : -0.001;
    return box([x, y, z], [0.017, 0.021, 0.006], 0.003);
  };
  const yb = o.waist + 0.055;
  let zb = -0.5;
  const yx = mix(o.waist, yS, 0.55);
  while (c.torso(0, yx, zb) - o.off > 0.004) zb += 0.001;
  return [
    c.part(slot, s, { h: 0.0048, err: 0.002 }),
    c.part('gold', union(clip(x0, yb), clip(-x0, yb), clip(0, yb, true), clip(x0, o.waist + 0.005), clip(-x0, o.waist + 0.005)), { h: 0.0036, err: 0.0012, thin: true }),
    c.part('belt', ellipsoid([0, yx, zb], [0.024, 0.026, 0.009]), { h: 0.0036, err: 0.0014, thin: true }),
  ];
}
/** Chaîne de montre pendue à la ceinture. */
export function watchChain(c: Ctx, y: number, x0: number, x1: number, drop: number, off: number): Part {
  const pts: V3[] = Array.from({ length: 12 }, (_, i) => {
    const t = i / 11, x = mix(x0, x1, t), yy = y - drop * Math.sin(Math.PI * t);
    return [x, yy, c.front(x, Math.max(yy, c.b.hipY - 0.02), off)[2] + 0.004];
  });
  return c.part('gold', lock(pts, (t) => 0.0042 * (1 + 0.35 * Math.sin(t * 90)), (t) => 0.0042 * (1 + 0.35 * Math.cos(t * 90)), [0, 0, 1], 2), { h: 0.0028, err: 0.001, thin: true, weights: () => [['spine', 0.5], ['hips', 0.5]] });
}
export function pocketSquare(c: Ctx, slot: Slot, x: number, y: number, off: number, rows?: Row[]): Part {
  const t = rows ? loft(rows, { cap: 0.02 }) : c.torso;
  const z = frontZ((a, b, d) => t(a, b, d) - off, x, y);
  return c.part(slot, union(hull([[x - 0.018, y, z - 0.004], [x + 0.018, y + 0.003, z - 0.006], [x - 0.012, y + 0.028, z + 0.004], [x + 0.002, y + 0.012, z + 0.010], [x + 0.004, y - 0.006, z + 0.006]], 0.001),
    hull([[x - 0.01, y, z - 0.004], [x + 0.022, y + 0.003, z - 0.006], [x + 0.022, y + 0.026, z], [x + 0.006, y + 0.012, z + 0.010]], 0.001)), { h: 0.0028, err: 0.0008, thin: true });
}
/** Capuche rabattue sur les épaules. */
export function hood(c: Ctx, slot: Slot): Part[] {
  const { neckY: y, neckZ: z } = c.b, r = c.d.neck[1];
  const pts: V3[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = mix(-2.75, 2.75, i / 12);
    pts.push([Math.sin(a) * (r + 0.052) * -1, y + 0.005 + 0.035 * -Math.cos(a) * 0.9, z - Math.cos(a) * (r + 0.050)]);
  }
  const roll = lock(pts, (t) => 0.030 + 0.012 * Math.sin(Math.PI * t), (t) => 0.026 + 0.014 * Math.sin(Math.PI * t), [0, 1, 0], 2.4);
  const bag = hull([[-0.095, y + 0.03, z - r - 0.03], [0.095, y + 0.03, z - r - 0.03], [-0.07, y - 0.06, z - r - 0.085], [0.07, y - 0.06, z - r - 0.085], [0, y - 0.12, z - r - 0.07], [0, y + 0.035, z - r - 0.095], [-0.09, y - 0.03, z - r - 0.02], [0.09, y - 0.03, z - r - 0.02]], 0.012);
  const w: Part['weights'] = () => [['chest', 0.8], ['neck', 0.2]];
  const s = (sd: number): V3[] => [[sd * 0.028, y - 0.03, z + r + 0.052], [sd * 0.032, y - 0.09, 0], [sd * 0.034, y - 0.16, 0]].map((p, i) => (i ? c.front(p[0]!, p[1]!, 0.018) : p)) as V3[];
  return [c.part(slot, round(0.02, roll, bag), { h: 0.006, err: 0.003, weights: w }), c.part('sole', union(lock(s(1), () => 0.0045, () => 0.0045, [0, 0, 1], 2), lock(s(-1), () => 0.0045, () => 0.0045, [0, 0, 1], 2)), { h: 0.003, err: 0.001, thin: true })];
}
/** Collier de fleurs. */
export function garland(c: Ctx, drop: number, off: number): Part[] {
  const a: Sdf[] = [], b: Sdf[] = [];
  const N = 15;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2, x = Math.sin(t) * 0.115, f = Math.cos(t);
    const y = f > 0 ? c.b.neckY - drop * f : c.b.neckY + 0.015;
    const z = f > 0 ? Math.max(c.front(x, Math.min(y, c.b.neckY - 0.02), off)[2] || 0, c.b.neckZ + f * 0.1) + 0.008 : c.b.neckZ + f * (c.d.neck[1] + 0.05);
    (i % 2 ? a : b).push(hull([[x - 0.022, y, z], [x + 0.022, y, z], [x, y + 0.022, z], [x, y - 0.022, z], [x, y, z + 0.016], [x, y, z - 0.014], [x + 0.014, y + 0.014, z + 0.008], [x - 0.014, y - 0.014, z + 0.008]], 0.002));
  }
  return [c.part('accent', union(...a), { h: 0.004, err: 0.0016 }), c.part('accent2', union(...b), { h: 0.004, err: 0.0016 })];
}
export const place = (c: Ctx, f: (chin: V3) => Sdf): Sdf => f([0, c.b.chinY, c.b.headZ]);
export { spline, cut };
