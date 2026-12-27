import { MeshoptSimplifier } from 'meshoptimizer';
import type { Sdf } from './sdf';

export interface RawMesh {
  pos: Float32Array;
  idx: Uint32Array;
}
type Box = readonly [number, number, number, number, number, number];

/** Extraction par « surface nets », reprojection sur la surface puis simplification. */
export function meshSdf(f: Sdf, box: Box, h: number, targetTris: number, maxError = 0.02): RawMesh {
  const [x0, y0, z0, x1, y1, z1] = box;
  const nx = Math.ceil((x1 - x0) / h) + 2, ny = Math.ceil((y1 - y0) / h) + 2, nz = Math.ceil((z1 - z0) / h) + 2;
  const grid = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const B = 6;
  for (let bk = 0; bk < nz; bk += B) for (let bj = 0; bj < ny; bj += B) for (let bi = 0; bi < nx; bi += B) {
    const c = f(x0 + (bi + B / 2) * h, y0 + (bj + B / 2) * h, z0 + (bk + B / 2) * h);
    const far = Math.abs(c) > B * h * 1.35;
    for (let k = bk; k < Math.min(nz, bk + B); k++) for (let j = bj; j < Math.min(ny, bj + B); j++) {
      for (let i = bi; i < Math.min(nx, bi + B); i++) {
        grid[at(i, j, k)] = far ? c : f(x0 + i * h, y0 + j * h, z0 + k * h);
      }
    }
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const corner = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const v = grid[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!;
      corner[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let a = 0; a < 8; a++) for (let ax = 0; ax < 3; ax++) {
      const b = a | (1 << ax);
      if (b === a) continue;
      const va = corner[a]!, vb = corner[b]!;
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      sx += (a & 1) + (ax === 0 ? t : 0);
      sy += ((a >> 1) & 1) + (ax === 1 ? t : 0);
      sz += (a >> 2) + (ax === 2 ? t : 0);
      n++;
    }
    vid[at(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, inside: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (inside) idx.push(a, b, c, a, c, d);
    else idx.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = grid[at(i, j, k)]! < 0;
    if (s !== grid[at(i + 1, j, k)]! < 0) quad(vid[at(i, j - 1, k - 1)]!, vid[at(i, j, k - 1)]!, vid[at(i, j, k)]!, vid[at(i, j - 1, k)]!, s);
    if (s !== grid[at(i, j + 1, k)]! < 0) quad(vid[at(i - 1, j, k - 1)]!, vid[at(i - 1, j, k)]!, vid[at(i, j, k)]!, vid[at(i, j, k - 1)]!, s);
    if (s !== grid[at(i, j, k + 1)]! < 0) quad(vid[at(i - 1, j - 1, k)]!, vid[at(i, j - 1, k)]!, vid[at(i, j, k)]!, vid[at(i - 1, j, k)]!, s);
  }
  if (idx.length === 0) throw new Error('Volume vide');
  const P = new Float32Array(pos);
  project(f, P, h);
  let I: Uint32Array = new Uint32Array(idx);
  if (I.length / 3 > targetTris) {
    // Erreur absolue bornée : les plans deviennent de grandes facettes, les reliefs restent.
    const N = sdfNormals(f, P, h * 0.6);
    let ext = 0;
    for (let k = 0; k < 3; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = k; i < P.length; i += 3) {
        lo = Math.min(lo, P[i]!);
        hi = Math.max(hi, P[i]!);
      }
      ext = Math.max(ext, hi - lo);
    }
    [I] = MeshoptSimplifier.simplifyWithAttributes(
      I, P, 3, N, 3, [0.02, 0.02, 0.02], null, targetTris * 3, maxError / ext, [],
    ) as unknown as [Uint32Array, number];
  }
  return compact(P, I);
}

function project(f: Sdf, P: Float32Array, h: number): void {
  const e = h * 0.35;
  for (let i = 0; i < P.length; i += 3) {
    for (let it = 0; it < 3; it++) {
      const x = P[i]!, y = P[i + 1]!, z = P[i + 2]!;
      const d = f(x, y, z);
      let gx = (f(x + e, y, z) - f(x - e, y, z)) / (2 * e);
      let gy = (f(x, y + e, z) - f(x, y - e, z)) / (2 * e);
      let gz = (f(x, y, z + e) - f(x, y, z - e)) / (2 * e);
      const g2 = Math.max(0.2, gx * gx + gy * gy + gz * gz);
      const s = Math.max(-h * 0.5, Math.min(h * 0.5, d)) / g2;
      P[i] = x - gx * s;
      P[i + 1] = y - gy * s;
      P[i + 2] = z - gz * s;
    }
  }
}

function compact(P: Float32Array, I: Uint32Array): RawMesh {
  const map = new Int32Array(P.length / 3).fill(-1);
  const out: number[] = [];
  const idx = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) {
    const v = I[i]!;
    if (map[v]! < 0) {
      map[v] = out.length / 3;
      out.push(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!);
    }
    idx[i] = map[v]!;
  }
  return { pos: new Float32Array(out), idx };
}

export function sdfNormals(f: Sdf, P: Float32Array, e: number): Float32Array {
  const N = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i]!, y = P[i + 1]!, z = P[i + 2]!;
    const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
    const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d;
    const l = Math.hypot(gx, gy, gz) || 1;
    N[i] = gx / l;
    N[i + 1] = gy / l;
    N[i + 2] = gz / l;
  }
  return N;
}
