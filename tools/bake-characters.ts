/**
 * Génère les personnages : volumes anguleux → maillage → simplification à erreur bornée →
 * poids d'animation et occlusion → fichiers binaires compacts dans public/models.
 *   npm run bake:characters [-- id id-tenue …]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { BONE_INDEX, SLOTS, restPositions } from '../src/scene/characters/skeleton';
import { meshSdf, sdfNormals } from './lib/mesher';
import { clamp } from './lib/sdf';
import { buildBody } from './people/body';
import { HAIR_VARIANT, PEOPLE, type PersonDef } from './people/cast';
import { buildHead, type Box, type Part } from './people/head';

/** Boîte englobante d'un volume : balayage grossier, puis affiné dans la zone trouvée. */
function bounds(p: Part): Box {
  const scan = (from: Box, s: number, near: number): Box => {
    const b = [9, 9, 9, -9, -9, -9];
    for (let y = from[1]; y <= from[4]; y += s) for (let x = from[0]; x <= from[3]; x += s) for (let z = from[2]; z <= from[5]; z += s) {
      if (p.sdf(x, y, z) > near) continue;
      b[0] = Math.min(b[0]!, x); b[1] = Math.min(b[1]!, y); b[2] = Math.min(b[2]!, z);
      b[3] = Math.max(b[3]!, x); b[4] = Math.max(b[4]!, y); b[5] = Math.max(b[5]!, z);
    }
    if (b[0]! > 8) throw new Error(`Volume introuvable : ${p.slot}`);
    return b.map((v, i) => v + (i < 3 ? -s : s)) as unknown as Box;
  };
  return scan(scan([-0.95, -0.02, -0.45, 0.95, 2.0, 0.45], 0.06, 0.075), 0.022, 0.030);
}

interface Chunk { pos: Float32Array; nor: Float32Array; idx: Uint32Array; part: Part }

function bake(def: PersonDef, outfit: number): void {
  const t0 = Date.now();
  const { ctx: h, parts: headParts } = buildHead(def.head, def.build);
  const rest = restPositions(def.build, h.anchors);
  const c = buildBody(def.body, def.build, rest);
  const hair = HAIR_VARIANT[`${def.id}-${outfit}`] ?? def.hair;
  // Les verres teintés passent en dernier : ils forment un lot translucide à part.
  const parts = [...headParts, ...hair(h), ...def.outfits[outfit]!(c, h)].sort((a, b) => Number(a.slot === 'lens') - Number(b.slot === 'lens'));

  const chunks: Chunk[] = parts.map((p) => {
    try {
      const m = meshSdf(p.sdf, p.box ?? bounds(p), p.h, p.tris ?? 60, p.err);
      return { ...m, nor: sdfNormals(p.sdf, m.pos, p.h * 0.45), part: p };
    } catch (e) {
      throw new Error(`${def.id}-${outfit}/${p.slot} : ${(e as Error).message}`);
    }
  });
  // Retire les triangles entièrement enfouis sous un vêtement.
  const covers = parts.filter((p) => ['top', 'trousers', 'shirt', 'topTrim', 'sleeve', 'hat', 'shoes'].includes(p.slot));
  for (const ch of chunks) {
    if (!['skin', 'shirt', 'hair', 'hair2', 'topTrim', 'trousers'].includes(ch.part.slot)) continue;
    const hidden = new Uint8Array(ch.pos.length / 3);
    for (let i = 0; i < hidden.length; i++) {
      const x = ch.pos[i * 3]!, y = ch.pos[i * 3 + 1]!, z = ch.pos[i * 3 + 2]!;
      if (covers.some((o) => o !== ch.part && o.slot !== ch.part.slot && o.sdf(x, y, z) < -0.007)) hidden[i] = 1;
    }
    const keep: number[] = [];
    const mid = (a: number, b: number, c: number) => {
      const p = [0, 1, 2].map((k) => (ch.pos[a * 3 + k]! + ch.pos[b * 3 + k]! + ch.pos[c * 3 + k]!) / 3) as [number, number, number];
      return covers.some((o) => o.slot !== ch.part.slot && o.sdf(...p) < -0.007);
    };
    for (let i = 0; i < ch.idx.length; i += 3) {
      const a = ch.idx[i]!, b = ch.idx[i + 1]!, c2 = ch.idx[i + 2]!;
      const buried = hidden[a] && hidden[b] && hidden[c2] && mid(a, b, c2) && mid(a, a, b) && mid(b, b, c2) && mid(c2, c2, a);
      if (!buried) keep.push(a, b, c2);
    }
    ch.idx = new Uint32Array(keep);
  }
  if (process.env.DETAIL) for (const ch of chunks) console.log(ch.part.slot.padEnd(10), ch.idx.length / 3, ch.part.err);
  let nv = 0, ni = 0;
  for (const ch of chunks) {
    // Compacte les sommets restants.
    const map = new Int32Array(ch.pos.length / 3).fill(-1), P: number[] = [], N: number[] = [];
    ch.idx = ch.idx.map((v) => {
      if (map[v]! < 0) {
        map[v] = P.length / 3;
        P.push(ch.pos[v * 3]!, ch.pos[v * 3 + 1]!, ch.pos[v * 3 + 2]!);
        N.push(ch.nor[v * 3]!, ch.nor[v * 3 + 1]!, ch.nor[v * 3 + 2]!);
      }
      return map[v]!;
    });
    ch.pos = new Float32Array(P);
    ch.nor = new Float32Array(N);
    nv += P.length / 3;
    ni += ch.idx.length;
  }
  if (nv > 65535) throw new Error('Trop de sommets');

  // Occlusion ambiante par lancer de rayons sur le modèle fini.
  const op: number[] = [], oi: number[] = [];
  for (const ch of chunks) {
    if (ch.part.thin || ch.part.slot === 'lens') continue;
    const b = op.length / 3;
    for (const v of ch.pos) op.push(v);
    for (const v of ch.idx) oi.push(b + v);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(op), 3));
  g.setIndex(oi);
  const bvh = new MeshBVH(g);
  const ray = new Ray();
  const dirs = Array.from({ length: 56 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 56, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)] as const; });

  const pos = new Int16Array(nv * 3), nor = new Int8Array(nv * 4), extra = new Uint8Array(nv * 4);
  const si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), idx = new Uint16Array(ni);
  let v = 0, q = 0;
  for (const { pos: P, nor: N, idx: I, part } of chunks) {
    const base = v, slot = SLOTS.indexOf(part.slot);
    const soft = Math.round((part.soft ?? 0) * 255);
    for (let i = 0; i < P.length / 3; i++, v++) {
      const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, nx = N[i * 3]!, ny = N[i * 3 + 1]!, nz = N[i * 3 + 2]!;
      pos.set([Math.round(x * 16000), Math.round((y - 1) * 16000), Math.round(z * 16000)], v * 3);
      nor.set([Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0], v * 4);
      let occ = 1;
      if (part.slot !== 'eye' && part.slot !== 'lens') {
        let sum = 0, tot = 0;
        ray.origin.set(x + nx * 0.004, y + ny * 0.004, z + nz * 0.004);
        for (const [dx, dy, dz] of dirs) {
          const k = dx * nx + dy * ny + dz * nz;
          if (k <= 0.08) continue;
          ray.direction.set(dx, dy, dz);
          const hit = bvh.raycastFirst(ray, DoubleSide, 0, 0.16);
          tot += k;
          sum += k * (hit ? Math.min(1, hit.distance / 0.16) ** 0.8 : 1);
        }
        occ = tot ? sum / tot : 1;
      }
      extra.set([slot, Math.round(clamp(occ, 0, 1) * 255), Math.round(clamp(part.tint?.(x, y, z) ?? 0, 0, 1) * 255), soft], v * 4);
      const w = part.weights(x, y, z).filter((e) => e[1] > 1e-5).sort((a, b) => b[1] - a[1]).slice(0, 4);
      if (!w.length) w.push(['chest', 1]);
      const sum = w.reduce((a, b) => a + b[1], 0);
      let left = 255;
      w.forEach(([bone, val], k) => {
        const id = BONE_INDEX[bone];
        if (id === undefined) throw new Error(`Os inconnu ${bone}`);
        const qv = k === w.length - 1 ? left : Math.min(left, Math.round((val / sum) * 255));
        left -= qv;
        si[v * 4 + k] = id;
        sw[v * 4 + k] = qv;
      });
    }
    for (let i = 0; i < I.length; i++) idx[q++] = base + I[i]!;
  }
  const header = JSON.stringify({ v: 2, id: def.id, build: def.build, face: h.anchors, nv, ni, opaque: chunks.reduce((n, ch) => n + (ch.part.slot === 'lens' ? 0 : ch.idx.length), 0) });
  const hb = Buffer.from(header.padEnd(Math.ceil((Buffer.byteLength(header) + 1) / 4) * 4, ' '));
  const posPad = Buffer.alloc((4 - (pos.byteLength % 4)) % 4), len = Buffer.alloc(4);
  len.writeUInt32LE(hb.length);
  const raw = Buffer.concat([len, hb, Buffer.from(pos.buffer), posPad, Buffer.from(nor.buffer), Buffer.from(extra.buffer), Buffer.from(si.buffer), Buffer.from(sw.buffer), Buffer.from(idx.buffer)]);
  mkdirSync('public/models', { recursive: true });
  const gz = gzipSync(raw, { level: 9 });
  writeFileSync(`public/models/${def.id}-${outfit}.bin`, gz);
  console.log(`${def.id}-${outfit}`.padEnd(12), `${nv} sommets, ${ni / 3} triangles, ${(gz.length / 1024).toFixed(0)} Ko, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

await MeshoptSimplifier.ready;
const only = process.argv.slice(2);
for (const def of PEOPLE) def.outfits.forEach((_, i) => {
  if (only.length === 0 || only.includes(def.id) || only.includes(`${def.id}-${i}`)) bake(def, i);
});
