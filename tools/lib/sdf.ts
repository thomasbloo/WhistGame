/** Petite bibliothèque de champs de distance signés (modélisation par volumes fusionnés). */
export type Sdf = (x: number, y: number, z: number) => number;
type V = readonly [number, number, number];

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const sphere = (c: V, r: number): Sdf => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;

export const ellipsoid = (c: V, r: V): Sdf => (x, y, z) => {
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
  const k1 = Math.hypot(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
  if (k1 < 1e-9) return -Math.min(r[0], r[1], r[2]);
  return (k0 * (k0 - 1)) / k1;
};

/** Capsule à rayons différents aux extrémités. */
export const cone = (a: V, b: V, ra: number, rb = ra): Sdf => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const l2 = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = clamp((px * dx + py * dy + pz * dz) / l2, 0, 1);
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
  };
};

/** Tube le long d'une polyligne. */
export const tube = (pts: V[], r: number | ((t: number) => number)): Sdf => {
  const f = typeof r === 'number' ? () => r : r;
  const n = pts.length - 1;
  const segs = Array.from({ length: n }, (_, i) => cone(pts[i]!, pts[i + 1]!, f(i / n), f((i + 1) / n)));
  return (x, y, z) => {
    let d = Infinity;
    for (const s of segs) d = Math.min(d, s(x, y, z));
    return d;
  };
};

export const box = (c: V, h: V, r: number): Sdf => (x, y, z) => {
  const qx = Math.abs(x - c[0]) - h[0] + r, qy = Math.abs(y - c[1]) - h[1] + r, qz = Math.abs(z - c[2]) - h[2] + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

export const torusY = (c: V, R: number, r: number, sx = 1, sz = 1): Sdf => (x, y, z) =>
  Math.hypot(Math.hypot((x - c[0]) / sx, (z - c[2]) / sz) - R, y - c[1]) - r;

export const smin = (a: number, b: number, k: number) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

export const union = (...s: Sdf[]): Sdf => (x, y, z) => {
  let d = Infinity;
  for (const f of s) d = Math.min(d, f(x, y, z));
  return d;
};
export const blend = (k: number, ...s: Sdf[]): Sdf => (x, y, z) => {
  let d = s[0]!(x, y, z);
  for (let i = 1; i < s.length; i++) d = smin(d, s[i]!(x, y, z), k);
  return d;
};
export const cut = (a: Sdf, b: Sdf, k = 0.004): Sdf => (x, y, z) => smax(a(x, y, z), -b(x, y, z), k);
export const inter = (a: Sdf, b: Sdf, k = 0.004): Sdf => (x, y, z) => smax(a(x, y, z), b(x, y, z), k);
export const inflate = (a: Sdf, t: number): Sdf => (x, y, z) => a(x, y, z) - t;
/** Coque : épaisseur `t` autour de la surface décalée de `o`. */
export const shell = (a: Sdf, o: number, t: number): Sdf => (x, y, z) => Math.abs(a(x, y, z) - o) - t;
export const mirror = (a: Sdf): Sdf => (x, y, z) => a(Math.abs(x), y, z);

export const rotX = (a: Sdf, c: V, ang: number): Sdf => {
  const co = Math.cos(ang), si = Math.sin(ang);
  return (x, y, z) => {
    const py = y - c[1], pz = z - c[2];
    return a(x, c[1] + py * co + pz * si, c[2] - py * si + pz * co);
  };
};
export const rotZ = (a: Sdf, c: V, ang: number): Sdf => {
  const co = Math.cos(ang), si = Math.sin(ang);
  return (x, y, z) => {
    const px = x - c[0], py = y - c[1];
    return a(c[0] + px * co + py * si, c[1] - px * si + py * co, z);
  };
};
export const rotY = (a: Sdf, c: V, ang: number): Sdf => {
  const co = Math.cos(ang), si = Math.sin(ang);
  return (x, y, z) => {
    const px = x - c[0], pz = z - c[2];
    return a(c[0] + px * co - pz * si, y, c[2] + px * si + pz * co);
  };
};

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const noise3 = (x: number, y: number, z: number): number => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  return L(
    L(L(hash(ix, iy, iz), hash(ix + 1, iy, iz), u), L(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), u), v),
    L(L(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), u), L(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), u), v),
    w,
  );
};
/** Bosses cellulaires (boucles de cheveux) : 0 au bord des cellules, 1 au centre. */
export const cells3 = (x: number, y: number, z: number): number => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let m = 9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const cx = ix + i, cy = iy + j, cz = iz + k;
    const d = Math.hypot(cx + hash(cx, cy, cz) - x, cy + hash(cy, cz, cx + 7) - y, cz + hash(cz, cx, cy + 3) - z);
    if (d < m) m = d;
  }
  return 1 - Math.min(1, m);
};
