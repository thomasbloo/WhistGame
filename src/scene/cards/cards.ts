import {
  BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D,
  Quaternion, Raycaster, Vector3, type Texture,
} from 'three';
import type { Card } from '../../engine/cards';
import { ATLAS, BACK, CARD_ASPECT, SHEET } from './atlas';

/** Cartes un peu plus grandes que nature, à l'échelle des mains stylisées. */
export const CARD_H = 0.118;
export const CARD_W = CARD_H * CARD_ASPECT;
export const CARD_T = 0.0009;
const MAX = 60;

/**
 * Une carte physique. Son repère : face vers +Z, haut vers +Y. `face` reste null tant
 * que le joueur local n'a pas le droit de la connaître : rien à trahir dans la scène.
 */
export class CardProp extends Object3D {
  face: Card | null = null;
  bend = 0;
  dim = 0;
  glow = 0;
  shown = false;
  constructor(readonly slot: number) {
    super();
  }
}

export class CardSystem {
  readonly mesh: InstancedMesh;
  readonly props: CardProp[] = [];
  private readonly aFace: InstancedBufferAttribute;
  private readonly aState: InstancedBufferAttribute;
  private readonly zero = new Matrix4().makeScale(0, 0, 0);

  constructor(readonly root: Object3D, atlas: Texture) {
    const g = cardGeometry();
    this.aFace = new InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.aState = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    g.setAttribute('aFace', this.aFace);
    g.setAttribute('aState', this.aState);
    const m = new MeshStandardMaterial({ roughness: 0.72, metalness: 0, envMapIntensity: 0.45 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uAtlas = { value: atlas };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aFace; attribute vec3 aState; attribute float aSide;
          varying vec2 vCard; varying float vSide; varying vec2 vCell; varying vec3 vState; varying float vFlat;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float xn = position.x / ${(CARD_W / 2).toFixed(5)};
          transformed.z += aState.x * (1.0 - xn * xn) * 0.012;
          vCard = uv; vSide = aSide; vState = aState;
          vFlat = abs(normalize((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz).y);
          // Face inconnue : le dos est dessiné des deux côtés.
          float cell = aSide < 0.5 && aFace >= 0.0 ? aFace : ${BACK}.0;
          vCell = vec2(mod(cell, ${ATLAS.cols}.0), floor(cell / ${ATLAS.cols}.0));`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          objectNormal.x += aState.x * position.x * 14.0 * sign(objectNormal.z);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uAtlas;
          varying vec2 vCard; varying float vSide; varying vec2 vCell; varying vec3 vState; varying float vFlat;`)
        .replace('#include <color_fragment>', `
          const vec2 CARD = vec2(${(SHEET.w / ATLAS.width).toFixed(8)}, ${(SHEET.h / ATLAS.height).toFixed(8)});
          vec2 cuv = clamp(vCard, 0.0, 1.0);
          vec2 at = (vCell * vec2(${ATLAS.cellW}.0, ${ATLAS.cellH}.0) + ${ATLAS.pad}.0) / vec2(${ATLAS.width}.0, ${ATLAS.height}.0);
          vec2 auv = vec2(at.x + cuv.x * CARD.x, 1.0 - at.y - (1.0 - cuv.y) * CARD.y);
          vec3 tex = textureGrad(uAtlas, auv, dFdx(vCard) * CARD * 0.75, dFdy(vCard) * CARD * 0.75).rgb;
          if (vSide > 1.5) tex = vec3(0.90, 0.82, 0.66);
          // À plat sous la lampe, l'encre pâlirait : on compense l'exposition.
          diffuseColor.rgb = pow(tex, vec3(mix(1.0, 1.35, vFlat))) * mix(0.92, 0.50, vFlat) * mix(1.0, 0.30, max(0.0, vState.y));`)
        .replace('#include <emissivemap_fragment>', `
          vec2 e = min(vCard, 1.0 - vCard) * vec2(${CARD_ASPECT.toFixed(4)}, 1.0);
          float rim = 1.0 - smoothstep(0.0, 0.075, min(e.x, e.y));
          totalEmissiveRadiance += vec3(1.0, 0.62, 0.16) * rim * vState.z * 1.6 + diffuseColor.rgb * max(0.0, -vState.y);`);
    };
    m.customProgramCacheKey = () => 'whist-card';
    this.mesh = new InstancedMesh(g, m, MAX);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    root.add(this.mesh);
    for (let i = 0; i < MAX; i++) {
      const p = new CardProp(i);
      this.props.push(p);
      root.add(p);
    }
  }

  /** Réinitialise toutes les cartes et les range hors de la scène. */
  reset(): void {
    for (const p of this.props) this.release(p);
  }
  release(p: CardProp): void {
    p.shown = false;
    p.face = null;
    p.bend = p.dim = p.glow = 0;
    p.scale.setScalar(1);
    this.root.add(p);
  }
  take(): CardProp {
    const p = this.props.find((c) => !c.shown);
    if (!p) throw new Error('Plus de carte disponible');
    p.shown = true;
    return p;
  }

  sync(): void {
    for (const p of this.props) {
      if (!p.shown) {
        this.mesh.setMatrixAt(p.slot, this.zero);
        continue;
      }
      p.updateWorldMatrix(true, false);
      this.mesh.setMatrixAt(p.slot, p.matrixWorld);
      this.aFace.array[p.slot] = p.face === null ? -1 : p.face;
      this.aState.array[p.slot * 3] = p.bend;
      this.aState.array[p.slot * 3 + 1] = p.dim;
      this.aState.array[p.slot * 3 + 2] = p.glow;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.aFace.needsUpdate = true;
    this.aState.needsUpdate = true;
  }

  /** Carte touchée par le rayon parmi `among` (marge en mètres pour le tactile). */
  pick(ray: Raycaster, among: readonly CardProp[], margin = 0): CardProp | null {
    let best: CardProp | null = null;
    let bestD = Infinity;
    const inv = new Matrix4();
    const o = new Vector3(), d = new Vector3();
    for (const p of among) {
      inv.copy(p.matrixWorld).invert();
      o.copy(ray.ray.origin).applyMatrix4(inv);
      d.copy(ray.ray.direction).transformDirection(inv);
      if (Math.abs(d.z) < 1e-5) continue;
      const t = -o.z / d.z;
      if (t <= 0) continue;
      const x = o.x + d.x * t, y = o.y + d.y * t;
      if (Math.abs(x) > CARD_W / 2 + margin || Math.abs(y) > CARD_H / 2 + margin) continue;
      const dist = new Vector3(x, y, 0).applyMatrix4(p.matrixWorld).distanceTo(ray.ray.origin);
      if (dist < bestD) {
        bestD = dist;
        best = p;
      }
    }
    return best;
  }
}

/** Rectangle arrondi, épais, subdivisé pour pouvoir se cintrer. */
function cardGeometry(): BufferGeometry {
  const w = CARD_W / 2, h = CARD_H / 2, r = CARD_H * 0.045, t = CARD_T / 2;
  const rows: number[] = [];
  for (let i = 0; i <= 4; i++) rows.push(-h + r * (1 - Math.cos((i / 4) * Math.PI * 0.5)));
  rows.push(0);
  for (let i = 4; i >= 0; i--) rows.push(h - r * (1 - Math.cos((i / 4) * Math.PI * 0.5)));
  const half = (y: number) => {
    const d = Math.abs(y) - (h - r);
    return d <= 0 ? w : w - r + Math.sqrt(Math.max(0, r * r - d * d));
  };
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], side: number[] = [], idx: number[] = [];
  const C = 6;
  for (const s of [0, 1]) {
    const base = pos.length / 3;
    const nz = s === 0 ? 1 : -1;
    for (const y of rows) for (let c = 0; c <= C; c++) {
      const x = ((c / C) * 2 - 1) * half(y);
      pos.push(x, y, nz * t);
      nor.push(0, 0, nz);
      const u = x / (2 * w) + 0.5;
      uv.push(s === 0 ? u : 1 - u, y / (2 * h) + 0.5);
      side.push(s);
    }
    for (let j = 0; j < rows.length - 1; j++) for (let c = 0; c < C; c++) {
      const a = base + j * (C + 1) + c, b = a + 1, d = a + C + 1, e = d + 1;
      if (s === 0) idx.push(a, b, d, b, e, d);
      else idx.push(a, d, b, b, d, e);
    }
  }
  // Tranche
  const ring: [number, number][] = [...rows.map((y): [number, number] => [half(y), y]), ...[...rows].reverse().map((y): [number, number] => [-half(y), y])];
  const base = pos.length / 3;
  ring.forEach(([x, y], i) => {
    const [px, py] = ring[(i + ring.length - 1) % ring.length]!, [qx, qy] = ring[(i + 1) % ring.length]!;
    const nx = qy - py, ny = -(qx - px), l = Math.hypot(nx, ny) || 1;
    for (const z of [t, -t]) {
      pos.push(x, y, z);
      nor.push(nx / l, ny / l, 0);
      uv.push(0.5, 0.5);
      side.push(2);
    }
  });
  for (let i = 0; i < ring.length; i++) {
    const a = base + i * 2, b = base + ((i + 1) % ring.length) * 2;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aSide', new BufferAttribute(new Float32Array(side), 1));
  g.setIndex(idx);
  return g;
}

/** Disposition en éventail dans le plan du porteur : x à droite, y en haut, face vers +z. */
export function fanSlot(
  i: number, n: number, spread: number, radius: number, out: { pos: Vector3; quat: Quaternion }, shift = 0,
): void {
  const step = n > 1 ? spread / (n - 1) : 0;
  const a = (i - (n - 1) / 2) * step + shift;
  out.pos.set(Math.sin(a) * radius, Math.cos(a) * radius - radius, i * 0.0011);
  out.quat.setFromAxisAngle(new Vector3(0, 0, 1), -a);
}
