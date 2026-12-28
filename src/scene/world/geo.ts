/**
 * Constructeur de géométrie sans dépendance au rendu : la même scène est assemblée
 * par le jeu et par l'outil de précalcul de lumière, sommet pour sommet.
 */
export type P3 = [number, number, number];
export type MatKey =
  | 'walnut' | 'parquet' | 'wallpaper' | 'marble' | 'carpet' | 'city' | 'plaster' | 'brass' | 'velvet' | 'fabric' | 'glow' | 'bottle' | 'mirror' | 'leaf' | 'lacquer'
  | 'cobble' | 'stucco' | 'tile' | 'sky';

export interface Group {
  position: number[];
  normal: number[];
  uv: number[];
  color: number[];
  index: number[];
}

export type RGB = readonly [number, number, number];
export const rgb = (h: number): RGB => {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [f((h >> 16) & 255), f((h >> 8) & 255), f(h & 255)];
};
const WHITE: RGB = [1, 1, 1];

type Mat = number[]; // 3×4, lignes

const mul = (a: Mat, b: Mat): Mat => {
  const r: Mat = new Array(12);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
    r[i * 4 + j] = a[i * 4]! * b[j]! + a[i * 4 + 1]! * b[4 + j]! + a[i * 4 + 2]! * b[8 + j]! + (j === 3 ? a[i * 4 + 3]! : 0);
  }
  return r;
};

export class Geo {
  readonly groups = new Map<MatKey, Group>();
  private m: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  private stack: Mat[] = [];
  /** Finesse maximale des subdivisions, en mètres (support de la lumière précalculée). */
  constructor(public step = 0.14) {}
  /** Petits objets : pas besoin de découper leurs faces pour porter la lumière. */
  coarse(f: () => void, step = 0.9): void {
    const was = this.step;
    this.step = step;
    f();
    this.step = was;
  }

  at(x: number, y: number, z: number, f: () => void, ry = 0, s = 1, rx = 0, rz = 0): void {
    this.stack.push(this.m);
    this.m = mul(this.m, [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]);
    if (ry) this.m = mul(this.m, [Math.cos(ry), 0, Math.sin(ry), 0, 0, 1, 0, 0, -Math.sin(ry), 0, Math.cos(ry), 0]);
    if (rx) this.m = mul(this.m, [1, 0, 0, 0, 0, Math.cos(rx), -Math.sin(rx), 0, 0, Math.sin(rx), Math.cos(rx), 0]);
    if (rz) this.m = mul(this.m, [Math.cos(rz), -Math.sin(rz), 0, 0, Math.sin(rz), Math.cos(rz), 0, 0, 0, 0, 1, 0]);
    if (s !== 1) this.m = mul(this.m, [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0]);
    f();
    this.m = this.stack.pop()!;
  }

  private group(k: MatKey): Group {
    let g = this.groups.get(k);
    if (!g) this.groups.set(k, (g = { position: [], normal: [], uv: [], color: [], index: [] }));
    return g;
  }

  vert(k: MatKey, p: P3, n: P3, u: number, v: number, c: RGB = WHITE): number {
    const g = this.group(k);
    const m = this.m;
    g.position.push(
      m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2] + m[3]!,
      m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2] + m[7]!,
      m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2] + m[11]!,
    );
    let nx = m[0]! * n[0] + m[1]! * n[1] + m[2]! * n[2];
    let ny = m[4]! * n[0] + m[5]! * n[1] + m[6]! * n[2];
    let nz = m[8]! * n[0] + m[9]! * n[1] + m[10]! * n[2];
    const l = Math.hypot(nx, ny, nz) || 1;
    g.normal.push(nx / l, ny / l, nz / l);
    g.uv.push(u, v);
    g.color.push(c[0], c[1], c[2]);
    return g.position.length / 3 - 1;
  }

  /** Grille paramétrique ; `f` renvoie position et normale. */
  grid(k: MatKey, nu: number, nv: number, f: (u: number, v: number) => { p: P3; n: P3; uv?: [number, number] }, c?: RGB, flipFace = false): void {
    const g = this.group(k);
    const base = g.position.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      const r = f(u, v);
      this.vert(k, r.p, r.n, r.uv ? r.uv[0] : u, r.uv ? r.uv[1] : v, c);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1;
      if (flipFace) g.index.push(a, d, b, b, d, e);
      else g.index.push(a, b, d, b, e, d);
    }
  }

  /** Panneau rectangulaire : origine + deux arêtes ; normale = u × v. */
  quad(k: MatKey, o: P3, eu: P3, ev: P3, c?: RGB, uvScale: number | null = 1, step = this.step): void {
    const lu = Math.hypot(...eu), lv = Math.hypot(...ev);
    const n: P3 = [eu[1] * ev[2] - eu[2] * ev[1], eu[2] * ev[0] - eu[0] * ev[2], eu[0] * ev[1] - eu[1] * ev[0]];
    const nl = Math.hypot(...n);
    n[0] /= nl; n[1] /= nl; n[2] /= nl;
    this.grid(k, Math.max(1, Math.round(lu / step)), Math.max(1, Math.round(lv / step)), (u, v) => ({
      p: [o[0] + eu[0] * u + ev[0] * v, o[1] + eu[1] * u + ev[1] * v, o[2] + eu[2] * u + ev[2] * v], n,
      uv: uvScale === null ? [u, v] : [(u * lu) * uvScale, (v * lv) * uvScale],
    }), c);
  }

  /** Boîte centrée ; `skip` omet des faces cachées parmi "xXyYzZ" (minuscule = côté négatif). */
  box(k: MatKey, cx: number, cy: number, cz: number, w: number, h: number, d: number, c?: RGB, skip = '', uvScale = 1): void {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const step = k === 'brass' ? 0.8 : this.step;
    const q = (o: P3, u: P3, v: P3) => this.quad(k, o, u, v, c, uvScale, step);
    if (!skip.includes('Z')) q([x0, y0, z1], [w, 0, 0], [0, h, 0]);
    if (!skip.includes('z')) q([x1, y0, z0], [-w, 0, 0], [0, h, 0]);
    if (!skip.includes('X')) q([x1, y0, z1], [0, 0, -d], [0, h, 0]);
    if (!skip.includes('x')) q([x0, y0, z0], [0, 0, d], [0, h, 0]);
    if (!skip.includes('Y')) q([x0, y1, z1], [w, 0, 0], [0, 0, -d]);
    if (!skip.includes('y')) q([x0, y0, z0], [w, 0, 0], [0, 0, d]);
  }

  /** Solide de révolution autour de Y ; profil [rayon, hauteur] de bas en haut, face extérieure. */
  lathe(k: MatKey, profile: [number, number][], seg = 24, c?: RGB, opts: { from?: number; to?: number; inside?: boolean; uv?: number; flute?: [number, number] } = {}): void {
    const from = opts.from ?? 0, to = opts.to ?? Math.PI * 2;
    // Chaque segment du profil a ses propres normales : arêtes nettes.
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i]!, [r1, y1] = profile[i + 1]!;
      const l = Math.hypot(r1 - r0, y1 - y0);
      if (l < 1e-6) continue;
      let nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      if (opts.inside) {
        nr = -nr;
        ny = -ny;
      }
      const nv = Math.max(1, Math.round(l / Math.max(this.step, 0.1)));
      this.grid(k, seg, nv, (u, v) => {
        const a = from + (to - from) * u;
        let r = r0 + (r1 - r0) * v;
        const y = y0 + (y1 - y0) * v;
        let tw = 0;
        if (opts.flute && r > 0.001) {
          const w = opts.flute[0] * a;
          r -= opts.flute[1] * (0.5 - 0.5 * Math.cos(w));
          tw = (-opts.flute[1] * 0.5 * opts.flute[0] * Math.sin(w)) / r;
        }
        const s = Math.sin(a), co = Math.cos(a);
        return {
          p: [s * r, y, co * r], n: [s * nr - co * tw * -nr, ny, co * nr + s * tw * -nr],
          uv: [((a - from) * Math.max(r0, r1)) * (opts.uv ?? 1), y * (opts.uv ?? 1)],
        };
      }, c, opts.inside);
    }
  }

  /** Solide de révolution à pans francs : lustre, vases, piètement. `rot` décale les arêtes. */
  prism(k: MatKey, profile: [number, number][], seg: number, c?: RGB, opts: { rot?: number; inside?: boolean; uv?: number } = {}): void {
    const g = this.group(k), s = opts.inside ? -1 : 1;
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i]!, [r1, y1] = profile[i + 1]!;
      if (Math.hypot(r1 - r0, y1 - y0) < 1e-6) continue;
      for (let j = 0; j < seg; j++) {
        const a = (opts.rot ?? 0) + (j / seg) * Math.PI * 2, b = a + (Math.PI * 2) / seg, m = (a + b) / 2, ap = Math.cos(Math.PI / seg);
        const l = Math.hypot((r1 - r0) * ap, y1 - y0) || 1;
        const nr = ((y1 - y0) / l) * s, ny = (-(r1 - r0) * ap / l) * s;
        const n: P3 = [Math.sin(m) * nr, ny, Math.cos(m) * nr];
        const P = (r: number, y: number, q: number): P3 => [Math.sin(q) * r, y, Math.cos(q) * r];
        const w0 = r0 * 2 * Math.sin(Math.PI / seg), w1 = r1 * 2 * Math.sin(Math.PI / seg), uv = opts.uv ?? 1;
        const v0 = this.vert(k, P(r0, y0, a), n, j * w0 * uv, y0 * uv, c), v1 = this.vert(k, P(r0, y0, b), n, (j + 1) * w0 * uv, y0 * uv, c);
        const v2 = this.vert(k, P(r1, y1, a), n, j * w1 * uv, y1 * uv, c), v3 = this.vert(k, P(r1, y1, b), n, (j + 1) * w1 * uv, y1 * uv, c);
        if (opts.inside) g.index.push(v0, v2, v1, v1, v2, v3);
        else g.index.push(v0, v1, v2, v1, v3, v2);
      }
    }
  }

  /** Triangle ou quadrilatère à plat. */
  facet(k: MatKey, pts: P3[], c?: RGB, both = false): void {
    const [a, b, d] = pts as [P3, P3, P3];
    const u: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: P3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ids = pts.map((p) => this.vert(k, p, n, p[0], p[2], c));
    const g = this.group(k);
    for (let i = 1; i < ids.length - 1; i++) g.index.push(ids[0]!, ids[i]!, ids[i + 1]!);
    if (both) this.facet(k, [...pts].reverse(), c);
  }

  cyl(k: MatKey, x: number, y: number, z: number, r: number, h: number, seg = 16, c?: RGB, caps = true): void {
    this.at(x, y, z, () => this.lathe(k, caps ? [[0, 0], [r, 0], [r, h], [0, h]] : [[r, 0], [r, h]], seg, c));
  }

  torus(k: MatKey, x: number, y: number, z: number, R: number, r: number, seg = 32, tub = 8, c?: RGB, sy = 1): void {
    this.at(x, y, z, () => this.grid(k, seg, tub, (u, v) => {
      const a = u * Math.PI * 2, b = v * Math.PI * 2;
      const n: P3 = [Math.sin(a) * Math.cos(b), Math.sin(b) / sy, Math.cos(a) * Math.cos(b)];
      return { p: [Math.sin(a) * (R + r * Math.cos(b)), r * sy * Math.sin(b), Math.cos(a) * (R + r * Math.cos(b))], n, uv: [u * R * 6.28, v * r * 6.28] };
    }, c));
  }

  ball(k: MatKey, x: number, y: number, z: number, r: number | P3, seg = 14, c?: RGB): void {
    const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
    this.at(x, y, z, () => this.grid(k, seg, Math.ceil(seg / 2), (u, v) => {
      const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI;
      const n: P3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
      return { p: [n[0] * rx, n[1] * ry, n[2] * rz], n: [n[0] / rx, n[1] / ry, n[2] / rz] };
    }, c));
  }

  /** Tube suivant une polyligne. */
  tube(k: MatKey, pts: P3[], r: number, seg = 8, c?: RGB): void {
    const N = pts.length - 1;
    const frames = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(N, i + 1)]!;
      const t: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l = Math.hypot(...t);
      const T: P3 = [t[0] / l, t[1] / l, t[2] / l];
      const up: P3 = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const s: P3 = [up[1] * T[2] - up[2] * T[1], up[2] * T[0] - up[0] * T[2], up[0] * T[1] - up[1] * T[0]];
      const sl = Math.hypot(...s);
      const S: P3 = [s[0] / sl, s[1] / sl, s[2] / sl];
      const U: P3 = [T[1] * S[2] - T[2] * S[1], T[2] * S[0] - T[0] * S[2], T[0] * S[1] - T[1] * S[0]];
      return { S, U };
    });
    this.grid(k, seg, N, (u, v) => {
      const i = Math.round(v * N);
      const { S, U } = frames[i]!;
      const a = u * Math.PI * 2, co = Math.cos(a), si = Math.sin(a);
      const n: P3 = [S[0] * co + U[0] * si, S[1] * co + U[1] * si, S[2] * co + U[2] * si];
      const p = pts[i]!;
      return { p: [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n };
    }, c);
  }
}
