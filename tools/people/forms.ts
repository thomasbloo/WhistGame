/** Formes anguleuses pour des personnages à facettes : profils étagés, polyèdres, mèches. */
import { clamp, mix, smax, smin, type Sdf } from '../lib/sdf';
import type { V3 } from '../../src/scene/characters/skeleton';

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Interpolation monotone d'un tableau de lignes triées par la première colonne. */
function curve(rows: readonly (readonly number[])[], linear: boolean): (t: number, k: number) => number {
  const n = rows.length;
  const slope = (i: number, k: number) => {
    if (i === 0 || i === n - 1) return 0;
    const a = rows[i - 1]!, b = rows[i]!, c = rows[i + 1]!;
    const s0 = (b[k]! - a[k]!) / (b[0]! - a[0]!), s1 = (c[k]! - b[k]!) / (c[0]! - b[0]!);
    return s0 * s1 <= 0 ? 0 : (2 * s0 * s1) / (s0 + s1);
  };
  const m = rows.map((r, i) => r.map((_, k) => (k ? slope(i, k) : 0)));
  return (t, k) => {
    if (t <= rows[0]![0]!) return rows[0]![k]!;
    if (t >= rows[n - 1]![0]!) return rows[n - 1]![k]!;
    let i = 0;
    while (t > rows[i + 1]![0]!) i++;
    const a = rows[i]!, b = rows[i + 1]!, h = b[0]! - a[0]!, u = (t - a[0]!) / h;
    if (linear) return mix(a[k]!, b[k]!, u);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[k]! + (u3 - 2 * u2 + u) * h * m[i]![k]! + (3 * u2 - 2 * u3) * b[k]! + (u3 - u2) * h * m[i + 1]![k]!;
  };
}

/** Ligne de profil : hauteur, demi-largeur, avancée, recul, carrure (2 = ellipse, 4 = boîte). */
export type Row = readonly [y: number, w: number, front: number, back: number, n?: number];

/** Volume défini par des sections horizontales. */
export function loft(rows: Row[], opts: { linear?: boolean; cap?: number } = {}): Sdf {
  const full = rows.map((r) => [r[0], r[1], r[2], r[3], r[4] ?? 2.4]);
  const c = curve(full, opts.linear ?? false);
  const y0 = rows[0]![0], y1 = rows[rows.length - 1]![0], cap = opts.cap ?? 0.012;
  // Profil échantillonné : largeur, centre, demi-profondeur, carrure et leurs pentes.
  const N = 400, T = new Float64Array((N + 1) * 7), at = (i: number) => y0 + ((y1 - y0) * i) / N;
  for (let i = 0; i <= N; i++) {
    const y = at(i), f = c(y, 2), b = c(y, 3);
    T.set([c(y, 1), (f + b) / 2, (f - b) / 2, c(y, 4)], i * 7);
  }
  const dy = (y1 - y0) / N;
  for (let i = 0; i <= N; i++) for (let k = 0; k < 3; k++) {
    const p = Math.max(0, i - 1), q = Math.min(N, i + 1);
    T[i * 7 + 4 + k] = (T[q * 7 + k]! - T[p * 7 + k]!) / ((q - p) * dy);
  }
  return (x, y, z) => {
    const u = clamp((y - y0) / dy, 0, N - 1e-6), i = Math.floor(u) * 7, t = u - Math.floor(u);
    const g = (k: number) => T[i + k]! + (T[i + 7 + k]! - T[i + k]!) * t;
    const w = g(0), zc = g(1), d = g(2), n = g(3), ax = Math.abs(x), az = Math.abs(z - zc);
    const q = Math.pow(Math.pow(ax / w, n) + Math.pow(az / d, n), 1 / n);
    const L = Math.hypot(ax, az);
    // Une paroi qui se couche (épaules, dôme du crâne) rapproche la surface : on corrige la distance.
    const slope = L > 1e-4 ? (ax * g(4) + az * g(6) + Math.sign(z - zc) * az * g(5)) / L : 0;
    const s = q < 1e-3 ? -Math.min(w, d) : ((L - L / q) * 0.92) / Math.sqrt(1 + slope * slope);
    return smax(s, Math.max(y - y1, y0 - y), cap);
  };
}

/** Membre entre deux points : lignes [t 0..1, demi-largeur côté, demi-largeur dessus, décalage côté, décalage dessus]. */
export function limb(a: V3, b: V3, up: V3, rows: readonly (readonly [number, number, number, number?, number?])[], n = 2.6, cap = 0.02): Sdf {
  const ax = sub(b, a), len = Math.hypot(...ax), t = norm(ax);
  const s = norm(cross(up, t)), u = cross(t, s);
  const c = curve(rows.map((r) => [r[0], r[1], r[2], r[3] ?? 0, r[4] ?? 0]), false);
  const t0 = rows[0]![0], t1 = rows[rows.length - 1]![0];
  return (x, y, z) => {
    const p: V3 = [x - a[0], y - a[1], z - a[2]];
    const k = dot(p, t) / len;
    const w = c(k, 1), d = c(k, 2);
    const ps = dot(p, s) - c(k, 3), pu = dot(p, u) - c(k, 4);
    const q = Math.pow(Math.pow(Math.abs(ps) / w, n) + Math.pow(Math.abs(pu) / d, n), 1 / n);
    const L = Math.hypot(ps, pu);
    const r = q < 1e-3 ? -Math.min(w, d) : (L - L / q) * 0.9;
    return smax(r, Math.max(k - t1, t0 - k) * len, cap);
  };
}

/** Enveloppe convexe d'un nuage de points : facettes franches. */
export function hull(pts: V3[], round = 0): Sdf {
  const planes: { n: V3; d: number }[] = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) for (let k = j + 1; k < N; k++) {
    const c = cross(sub(pts[j]!, pts[i]!), sub(pts[k]!, pts[i]!));
    if (Math.hypot(...c) < 1e-9) continue;
    let n = norm(c);
    let d = dot(n, pts[i]!);
    let pos = 0, neg = 0;
    for (const p of pts) {
      const e = dot(n, p) - d;
      if (e > 1e-6) pos++;
      else if (e < -1e-6) neg++;
    }
    if (pos && neg) continue;
    if (pos) {
      n = [-n[0], -n[1], -n[2]];
      d = -d;
    }
    if (!planes.some((q) => dot(q.n, n) > 0.99999 && Math.abs(q.d - d) < 1e-6)) planes.push({ n, d });
  }
  if (planes.length < 4) throw new Error('Enveloppe plate');
  return (x, y, z) => {
    let m = -Infinity;
    for (const { n, d } of planes) m = Math.max(m, n[0] * x + n[1] * y + n[2] * z - d);
    return m - round;
  };
}

/** Mèche ou ruban effilé : section losange, largeur et épaisseur variables. */
export function lock(pts: V3[], width: (t: number) => number, thick: (t: number) => number, out: V3, n = 1.7): Sdf {
  const P = spline(pts, Math.max(6, pts.length * 4));
  const N = P.length - 1;
  const seg = Array.from({ length: N }, (_, i) => {
    const a = P[i]!, b = P[i + 1]!, d = sub(b, a), l2 = dot(d, d), t = norm(d);
    const s = norm(cross(t, out)), u = cross(s, t);
    return { a, d, l2, s, u };
  });
  return (x, y, z) => {
    let best = Infinity, bi = 0, bk = 0;
    for (let i = 0; i < N; i++) {
      const g = seg[i]!;
      const px = x - g.a[0], py = y - g.a[1], pz = z - g.a[2];
      const k = clamp((px * g.d[0] + py * g.d[1] + pz * g.d[2]) / g.l2, 0, 1);
      const e = Math.hypot(px - g.d[0] * k, py - g.d[1] * k, pz - g.d[2] * k);
      if (e < best) {
        best = e;
        bi = i;
        bk = k;
      }
    }
    const g = seg[bi]!, t = (bi + bk) / N;
    const w = Math.max(5e-4, width(t)), h = Math.max(5e-4, thick(t));
    const p: V3 = [x - g.a[0] - g.d[0] * bk, y - g.a[1] - g.d[1] * bk, z - g.a[2] - g.d[2] * bk];
    const a = Math.abs(dot(p, g.s)), b = Math.abs(dot(p, g.u));
    const L = Math.hypot(...p);
    const q = Math.pow(Math.pow(a / w, n) + Math.pow(b / h, n), 1 / n);
    if ((bi === 0 && bk === 0) || (bi === N - 1 && bk === 1)) return Math.max(L - Math.min(w, h), (L - L / Math.max(q, 1e-3)) * 0.8);
    return q < 1e-3 ? -Math.min(w, h) : (L - L / q) * 0.8;
  };
}
/** Effilement courant : départ `a`, ventre au point `m`, pointe fine. */
export const taper = (a: number, belly: number, m = 0.35, tip = 0.002) => (t: number): number =>
  (t < m ? mix(a, belly, Math.sin((t / m) * Math.PI * 0.5)) : mix(belly, tip, Math.pow((t - m) / (1 - m), 1.35)));

/** Courbe de Catmull-Rom échantillonnée. */
export function spline(p: V3[], n: number): V3[] {
  const out: V3[] = [];
  const at = (i: number) => p[clamp(i, 0, p.length - 1)]!;
  for (let k = 0; k <= n; k++) {
    const f = (k / n) * (p.length - 1), i = Math.min(p.length - 2, Math.floor(f)), t = f - i;
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    out.push([0, 1, 2].map((j) => 0.5 * (2 * b[j]! + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * t * t + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * t * t * t)) as unknown as V3);
  }
  return out;
}

/** Profondeur z de la surface avant d'un volume, vue de face en (x, y). */
export function frontZ(f: Sdf, x: number, y: number, from = 0.5): number {
  let z = from;
  for (let i = 0; i < 160; i++) {
    const d = f(x, y, z);
    if (d < 0.0006) return z;
    z -= Math.max(0.0006, d * 0.7);
    if (z < -0.5) break;
  }
  return NaN;
}
/** Anneau de révolution d'axe quelconque. */
export const ring = (c: V3, axis: V3, R: number, r: number, flat = 1): Sdf => {
  const n = norm(axis);
  return (x, y, z) => {
    const p: V3 = [x - c[0], y - c[1], z - c[2]];
    const h = dot(p, n);
    const e = Math.sqrt(Math.max(0, dot(p, p) - h * h));
    return Math.hypot(e - R, h / flat) * Math.min(1, flat) - r;
  };
};
export const round = (k: number, ...s: Sdf[]): Sdf => (x, y, z) => {
  let d = s[0]!(x, y, z);
  for (let i = 1; i < s.length; i++) d = smin(d, s[i]!(x, y, z), k);
  return d;
};
export const only = (s: Sdf, side: 1 | -1): Sdf => (x, y, z) => Math.max(s(x, y, z), -x * side);

/** Bague plate qui enserre une mèche entre deux fractions de sa longueur. */
export function band(pts: V3[], width: (t: number) => number, thick: (t: number) => number, out: V3, t0: number, t1: number, grow = 0.004, n = 2.2): Sdf {
  const P = spline(pts, 48), a = P[Math.round(t0 * 48)]!, b = P[Math.round(t1 * 48)]!;
  const d = norm(sub(b, a)), body = lock(pts, (t) => width(t) + grow, (t) => thick(t) + grow, out, n);
  const lo = dot(a, d), hi = dot(b, d);
  return (x, y, z) => {
    const k = x * d[0] + y * d[1] + z * d[2];
    return Math.max(body(x, y, z), lo - k, k - hi);
  };
}
