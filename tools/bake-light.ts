/**
 * Précalcule l'éclairage d'un lieu (direct doux + rebonds) par lancer de rayons, et le
 * stocke par sommet. Le jeu l'affiche sans coût d'éclairage dynamique.
 * Le calcul est réparti sur plusieurs fils ; `FAST=1` donne un aperçu rapide.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Rng } from '../src/engine/rng';
import { buildRoom, buildTable, LIGHTS } from '../src/scene/world/room';
import type { MatKey } from '../src/scene/world/geo';
import { SQUARE_LIGHTS, buildSquare, buildStreetTable, duskSky } from '../src/scene/world/square';

const FAST = !!process.env.FAST;
const ALBEDO: Record<MatKey, [number, number, number]> = {
  walnut: [0.22, 0.095, 0.045], parquet: [0.17, 0.075, 0.035], wallpaper: [0.02, 0.07, 0.045], marble: [0.06, 0.035, 0.022],
  carpet: [0.015, 0.085, 0.055], city: [0, 0, 0], plaster: [0.75, 0.75, 0.75], brass: [0.5, 0.36, 0.16], velvet: [0.8, 0.8, 0.8],
  cobble: [0.13, 0.12, 0.125], stucco: [0.62, 0.62, 0.62], tile: [0.20, 0.08, 0.05], sky: [0, 0, 0],
  fabric: [0.75, 0.75, 0.75], glow: [0, 0, 0], bottle: [0.5, 0.5, 0.5], mirror: [0.4, 0.4, 0.4], leaf: [1, 1, 1], lacquer: [0.8, 0.8, 0.8],
};
const TINTED = new Set<MatKey>(['plaster', 'velvet', 'fabric', 'bottle', 'leaf', 'lacquer', 'walnut', 'stucco']);
/** Ce qui éclaire ou borde la scène sans arrêter la lumière. */
const OPEN = new Set<MatKey>(['glow', 'city', 'sky']);
/** `LIEU=place` : la place ; sinon le casino. */
const SCENES = {
  casino: { room: buildRoom, table: buildTable, lights: LIGHTS, sky: null, file: 'room-light' },
  place: { room: buildSquare, table: buildStreetTable, lights: SQUARE_LIGHTS, sky: duskSky, file: 'square-light' },
};
const scene = SCENES[process.env.LIEU === 'place' ? 'place' : 'casino'];

const room = scene.room();
const table = scene.table();
const pos: number[] = [], nor: number[] = [], alb: number[] = [], idx: number[] = [], skip: boolean[] = [];
let roomVerts = 0;
for (const [geo, isRoom] of [[room, true], [table, false]] as const) {
  for (const [key, g] of geo.groups) {
    const base = pos.length / 3;
    const a = ALBEDO[key];
    for (let i = 0; i < g.position.length / 3; i++) {
      pos.push(g.position[i * 3]!, g.position[i * 3 + 1]!, g.position[i * 3 + 2]!);
      nor.push(g.normal[i * 3]!, g.normal[i * 3 + 1]!, g.normal[i * 3 + 2]!);
      const t = TINTED.has(key);
      for (let k = 0; k < 3; k++) alb.push(a[k]! * (t ? g.color[i * 3 + k]! : 1));
      skip.push(OPEN.has(key));
    }
    // Les verres et abat-jour lumineux ne projettent pas d'ombre.
    if (!OPEN.has(key)) for (const v of g.index) idx.push(base + v);
    if (isRoom) roomVerts = pos.length / 3;
  }
}
const n = pos.length / 3;
if (isMainThread) console.log(`${n} sommets, ${idx.length / 3} triangles`);
const geometry = new BufferGeometry();
geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
geometry.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
const bvh = new MeshBVH(geometry);
const index = geometry.index!.array;
const rng = new Rng(7);
const ray = new Ray();

const sampleDirect = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, samples: number, out: number[]) => {
  for (const l of scene.lights) {
    if ((l.p[0] - px) ** 2 + (l.p[1] - py) ** 2 + (l.p[2] - pz) ** 2 > l.power * 60) continue; // apport invisible
    let r = 0;
    for (let s = 0; s < samples; s++) {
      const lx = l.p[0] + (rng.next() * 2 - 1) * l.size[0], ly = l.p[1] + (rng.next() * 2 - 1) * l.size[1], lz = l.p[2] + (rng.next() * 2 - 1) * l.size[2];
      let dx = lx - px, dy = ly - py, dz = lz - pz;
      const d = Math.hypot(dx, dy, dz);
      dx /= d; dy /= d; dz /= d;
      const c = dx * nx + dy * ny + dz * nz;
      if (c <= 0) continue;
      let f = c / (d * d + 0.02);
      if (l.dir && l.cone) {
        const k = -(dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]);
        const t = Math.max(0, Math.min(1, (k - l.cone[1]) / (l.cone[0] - l.cone[1])));
        f *= t * t * (3 - 2 * t);
      }
      if (f < 1e-4) continue;
      ray.origin.set(px + nx * 0.006, py + ny * 0.006, pz + nz * 0.006);
      ray.direction.set(dx, dy, dz);
      const hit = bvh.raycastFirst(ray, DoubleSide, 0, d - 0.05);
      if (!hit) r += f;
    }
    r = (r / samples) * l.power;
    for (let k = 0; k < 3; k++) out[k]! += r * l.color[k]!;
  }
};

const RAYS = FAST ? 32 : 90, SAMPLES = FAST ? 3 : 10;
const T = new Vector3(), B = new Vector3(), N = new Vector3();

/** Un bloc de sommets : passe directe (bounce = 0) ou rebond n. */
function run(from: number, to: number, bounce: number, direct: Float32Array, total: Float32Array, next: Float32Array): void {
  for (let i = from; i < to; i++) {
    if (skip[i]) continue;
    rng.state = (i * 7 + bounce * 1000003 + 1) >>> 0;
    if (!bounce) {
      const o = [0, 0, 0];
      sampleDirect(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!, nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!, SAMPLES, o);
      direct.set(o, i * 3);
      continue;
    }
    N.set(nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!);
    T.set(Math.abs(N.y) > 0.9 ? 1 : 0, Math.abs(N.y) > 0.9 ? 0 : 1, 0).cross(N).normalize();
    B.crossVectors(N, T);
    let r = 0, g = 0, b = 0;
    const off = rng.next();
    for (let s = 0; s < RAYS; s++) {
      const u = (s + rng.next()) / RAYS, v = (s * 0.61803 + off) % 1;
      const sr = Math.sqrt(u), ph = v * Math.PI * 2;
      const x = sr * Math.cos(ph), y = sr * Math.sin(ph), z = Math.sqrt(1 - u);
      ray.direction.set(T.x * x + B.x * y + N.x * z, T.y * x + B.y * y + N.y * z, T.z * x + B.z * y + N.z * z);
      ray.origin.set(pos[i * 3]! + N.x * 0.006, pos[i * 3 + 1]! + N.y * 0.006, pos[i * 3 + 2]! + N.z * 0.006);
      const h = bvh.raycastFirst(ray, DoubleSide);
      if (!h && scene.sky) {
        const c = scene.sky(ray.direction);
        r += c[0]; g += c[1]; b += c[2];
      }
      if (!h || h.faceIndex == null || h.distance < 0.004) continue;
      const a = index[h.faceIndex * 3]!, c = index[h.faceIndex * 3 + 1]!, d = index[h.faceIndex * 3 + 2]!;
      r += (total[a * 3]! + total[c * 3]! + total[d * 3]!) / 3 * alb[a * 3]!;
      g += (total[a * 3 + 1]! + total[c * 3 + 1]! + total[d * 3 + 1]!) / 3 * alb[a * 3 + 1]!;
      b += (total[a * 3 + 2]! + total[c * 3 + 2]! + total[d * 3 + 2]!) / 3 * alb[a * 3 + 2]!;
    }
    next[i * 3] = direct[i * 3]! + r / RAYS;
    next[i * 3 + 1] = direct[i * 3 + 1]! + g / RAYS;
    next[i * 3 + 2] = direct[i * 3 + 2]! + b / RAYS;
  }
}

if (!isMainThread) {
  const { d, a, b } = workerData as { d: SharedArrayBuffer; a: SharedArrayBuffer; b: SharedArrayBuffer };
  const D = new Float32Array(d), AB = [new Float32Array(a), new Float32Array(b)] as const;
  parentPort!.on('message', (m: { from: number; to: number; bounce: number }) => {
    // Après la passe directe, le rebond 1 lit `direct` ; ensuite les deux tampons alternent.
    run(m.from, m.to, m.bounce, D, m.bounce < 2 ? D : AB[m.bounce % 2]!, AB[(m.bounce + 1) % 2]!);
    parentPort!.postMessage(0);
  });
} else {
  const shared = () => new SharedArrayBuffer(n * 12);
  const d = shared(), a = shared(), b = shared();
  const threads = Array.from({ length: Math.max(1, Math.min(8, cpus().length)) }, () => new Worker(new URL(import.meta.url), { workerData: { d, a, b }, execArgv: ['--import', 'tsx'] }));
  const BLOCK = 1500, BOUNCES = FAST ? 2 : 3;
  for (let bounce = 0; bounce <= BOUNCES; bounce++) {
    const t0 = Date.now();
    let at = 0;
    await Promise.all(threads.map((w) => new Promise<void>((ok, ko) => {
      const feed = () => {
        if (at >= n) return void (w.removeAllListeners('message'), ok());
        w.postMessage({ from: at, to: Math.min(n, at + BLOCK), bounce });
        at += BLOCK;
      };
      w.on('message', feed);
      w.once('error', ko);
      feed();
    })));
    console.log(bounce ? `rebond ${bounce}` : 'direct', ((Date.now() - t0) / 1000).toFixed(1), 's');
  }
  for (const w of threads) void w.terminate();
  save(new Float32Array([a, b][(BOUNCES + 1) % 2]!));
}

function save(total: Float32Array): void {
  // Codage RVB + multiplicateur, plage 0..8.
  const out = new Uint8Array(roomVerts * 4);
  for (let i = 0; i < roomVerts; i++) {
    const c = [total[i * 3]! / 8, total[i * 3 + 1]! / 8, total[i * 3 + 2]! / 8].map((v) => Math.sqrt(Math.min(1, v + 0.0006)));
    const m = Math.max(...c, 1 / 255);
    const q = Math.ceil(m * 255);
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round((c[k]! / (q / 255)) * 255);
    out[i * 4 + 3] = q;
  }
  mkdirSync('public/models', { recursive: true });
  const gz = gzipSync(out, { level: 9 });
  writeFileSync(`public/models/${scene.file}.bin`, gz);
  console.log(`${scene.file}.bin ${(gz.length / 1024).toFixed(0)} Ko pour ${roomVerts} sommets`);
}
