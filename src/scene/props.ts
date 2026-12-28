import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TorusGeometry, Vector3, type Material, type Object3D, type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Suit } from '../engine/cards';
import { suitColor, suitPath } from './cards/faces';
import { TABLE } from './world/room';

const { damp, clamp } = MathUtils;
const TAU = Math.PI * 2;

function canvas(w: number, hh = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = hh;
  return [c, c.getContext('2d')!];
}
function finish(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.center.set(0.5, 0.5);
  return t;
}
export function glowTexture(): CanvasTexture {
  const [c, g] = canvas(128);
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return finish(c);
}

const brass = new MeshStandardMaterial({ color: 0xe2a94c, metalness: 0.9, roughness: 0.27, envMapIntensity: 1.7 });

// ————————————————————————————————————————————— Jetons

export const CHIP_R = 0.034;
const CHIP_H = 0.0095;
/** Couleur des jetons selon leur valeur, comme les coupures d'un casino. */
const CHIP_COLORS = ['#2c2f38', '#8a1c2e', '#0d5a43', '#173f77', '#6b3a12', '#5a1f63'];
const faces = new Map<string, CanvasTexture>();

/** Dessus d'un jeton : nombre, couleur d'atout éventuelle, bord cannelé. */
function chipFace(label: string, suit: Suit | null, color: string): CanvasTexture {
  const key = `${label}|${suit}|${color}`;
  let t = faces.get(key);
  if (t) return t;
  const S = 256, [c, g] = canvas(S), R = S / 2;
  g.fillStyle = color;
  g.fillRect(0, 0, S, S);
  g.translate(R, R);
  g.fillStyle = '#f4e7c6';
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate((i / 8) * TAU);
    g.fillRect(-13, -R, 26, 30);
    g.restore();
  }
  const ring = (r: number, w: number, s: string) => { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); g.arc(0, 0, r * R, 0, TAU); g.stroke(); };
  ring(0.73, 5, '#d8a84e');
  g.fillStyle = '#fbf2dc';
  g.beginPath();
  g.arc(0, 0, 0.67 * R, 0, TAU);
  g.fill();
  ring(0.61, 2.5, '#c0923f');
  g.fillStyle = '#1d1712';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  if (suit === null) {
    g.font = `700 ${label.length > 1 ? 96 : 116}px Jost, sans-serif`;
    const m = g.measureText(label);
    g.fillText(label, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  } else {
    if (label) {
      g.font = `700 ${label.length > 1 ? 70 : 82}px Jost, sans-serif`;
      g.fillText(label, 0, -2);
    }
    suitPath(g, suit, 0, label ? 38 : 0, label ? 58 : 108);
    g.fillStyle = suitColor(suit);
    g.fill();
  }
  t = finish(c);
  faces.set(key, t);
  return t;
}
const chipGeometry = new CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 36).translate(0, CHIP_H / 2, 0);
const edges = new Map<string, MeshStandardMaterial>();
function chipEdge(color: string): MeshStandardMaterial {
  let m = edges.get(color);
  if (!m) {
    const [c, g] = canvas(256, 16);
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 16);
    g.fillStyle = '#f4e7c6';
    for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 11, 0, 10, 16);
    m = new MeshStandardMaterial({ map: finish(c), roughness: 0.5 });
    edges.set(color, m);
  }
  return m;
}

export class Chip extends Group {
  readonly mesh: Mesh;
  readonly face: MeshStandardMaterial;
  constructor(readonly label: string, readonly suit: Suit | null = null, color = CHIP_COLORS[(Number(label) || 0) % CHIP_COLORS.length]!) {
    super();
    this.face = new MeshStandardMaterial({ map: chipFace(label, suit, color), roughness: 0.92, envMapIntensity: 0.15 });
    this.mesh = new Mesh(chipGeometry, [chipEdge(color), this.face, this.face]);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // Le haut du dessin s'éloigne du lecteur.
    this.mesh.rotation.y = Math.PI / 2;
    this.face.color.setScalar(0.78);
    this.add(this.mesh);
  }
  free(): void {
    this.face.dispose();
    this.removeFromParent();
  }
}

export interface RackItem {
  key: string;
  label: string;
  suit: Suit | null;
  allowed: boolean;
}
interface RackSlot extends RackItem {
  chip: Chip;
  halo: Mesh;
  bar: Mesh | null;
  lift: number;
  home: Vector3;
}

/**
 * Jetons d'annonce posés devant le joueur local. L'interface superpose à chacun un
 * bouton transparent : même objet pour la souris, le doigt, le clavier et le lecteur d'écran.
 */
export class ChipRack {
  readonly root = new Group();
  readonly slots: RackSlot[] = [];
  selected = new Set<string>();
  hovered: string | null = null;
  private rows: RackItem[][] = [];
  private size = 1;
  private appear = 0;
  private open = false;
  private spacing = { x: 0.08, z: 0.1 };
  /** Hauteur d'une marche du présentoir, et ses marches de laiton. */
  private step = 0;
  private readonly stairs: Mesh[] = [];
  private readonly glow = glowTexture();

  constructor(parent: Object3D) {
    parent.add(this.root);
    this.root.visible = false;
  }

  /** `groups` : une ligne ou plus par groupe (couleurs, puis nombres). */
  show(groups: RackItem[][]): void {
    const same = this.open && JSON.stringify(groups) === JSON.stringify(this.rows);
    if (same) return;
    this.clear();
    this.rows = groups;
    this.open = true;
    this.appear = 0;
    this.root.visible = true;
    for (const item of groups.flat()) {
      const chip = new Chip(item.label, item.suit, item.suit !== null ? '#7a5a1e' : undefined);
      const halo = new Mesh(new PlaneGeometry(0.115, 0.115), new MeshBasicMaterial({ map: this.glow, color: 0xffb341, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.0025;
      halo.renderOrder = 2;
      const ring = new Mesh(new TorusGeometry(CHIP_R * 1.02, 0.0032, 6, 40), brass);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = CHIP_H * 0.5;
      ring.visible = false;
      chip.add(ring);
      chip.userData.ring = ring;
      let bar: Mesh | null = null;
      if (!item.allowed) {
        chip.face.color.setScalar(0.22);
        bar = new Mesh(new BoxGeometry(CHIP_R * 2.1, 0.003, 0.007), new MeshStandardMaterial({ color: 0xc8202e, roughness: 0.5, emissive: 0x5a0a10 }));
        bar.position.y = CHIP_H + 0.002;
        bar.rotation.y = Math.PI / 4;
        chip.add(bar);
      }
      const slot = new Group();
      slot.add(chip, halo);
      this.root.add(slot);
      this.slots.push({ ...item, chip, halo, bar, lift: 0, home: slot.position });
    }
  }
  hide(): void {
    this.open = false;
  }
  private clear(): void {
    for (const s of this.slots) {
      s.chip.free();
      s.halo.parent?.removeFromParent();
      (s.halo.material as Material).dispose();
      s.halo.geometry.dispose();
    }
    this.slots.length = 0;
    this.selected.clear();
    this.hovered = null;
  }
  get visible(): boolean {
    return this.open;
  }
  /** Taille d'un jeton à l'écran, pour dimensionner les boutons. */
  get spread(): { x: number; z: number; r: number } {
    return { ...this.spacing, r: CHIP_R * this.size };
  }
  /** Bord du rang le plus proche du joueur, au milieu de la rangée. */
  nearEdge(out = new Vector3()): Vector3 {
    return this.root.localToWorld(out.set(0, 0, this.near + CHIP_R * this.size));
  }
  private near = 0.4;
  /** Position d'un jeton dans le monde. */
  point(key: string, out = new Vector3()): Vector3 | null {
    const s = this.slots.find((x) => x.key === key);
    return s ? out.set(0, 0.008, 0).applyMatrix4(s.chip.matrixWorld) : null;
  }

  /**
   * Dispose les rangées en arc entre le centre de la table et la main. L'écart suit la
   * taille d'écran : jamais moins de 46 px entre deux jetons.
   */
  update(dt: number, angle: number, cam: PerspectiveCamera, heightPx: number): void {
    this.appear = damp(this.appear, this.open ? 1 : 0, this.open ? 6 : 14, dt);
    if (!this.open && this.appear < 0.03) {
      if (this.slots.length) this.clear();
      this.root.visible = false;
      return;
    }
    this.root.rotation.y = angle;
    this.root.position.y = TABLE.height + 0.002;
    const dist = 0.90, pxPerM = heightPx / (2 * Math.tan((cam.fov * Math.PI) / 360) * dist);
    const wide = Math.min(1.12, (2 * Math.tan((cam.fov * Math.PI) / 360) * dist * cam.aspect) * 0.94);
    const sx = clamp(48 / pxPerM, 0.082, 0.15), sz = clamp(sx * 1.30, 0.105, 0.17);
    this.spacing = { x: sx, z: sz };
    this.size = clamp(sx / 0.082, 1, 1.5);
    const per = Math.max(4, Math.min(10, Math.floor(wide / sx)));
    const lines: RackItem[][] = [];
    for (const g of this.rows) {
      const k = Math.ceil(g.length / per), each = Math.ceil(g.length / k);
      for (let i = 0; i < k; i++) lines.push(g.slice(i * each, (i + 1) * each));
    }
    // Vues de biais, les rangées se tassent. Chaque rangée arrière monte donc d'une marche,
    // comme sur le présentoir d'un croupier, jusqu'à 45 px d'écart à l'écran.
    const back = lines.length - 1;
    // Le présentoir s'avance alors vers le joueur : la retourne, au centre, reste découverte.
    // Le besoin se mesure toujours au même endroit : s'il dépendait de l'avancée, les jetons
    // sauteraient d'une position à l'autre à chaque image.
    const y = (z: number, h: number) => (0.5 - probe.set(0, h, z).applyMatrix4(this.root.matrixWorld).project(cam).y * 0.5) * heightPx;
    // Mesuré sur la rangée la plus lointaine, la plus tassée.
    const rise = (z: number) => clamp((45 - (y(z + sz, 0) - y(z, 0))) / Math.max(1, (y(z, 0) - y(z, 0.02)) / 0.02), 0, 0.075);
    const need = back > 0 ? rise(0.37 - back * sz) * back : 0;
    const front = 0.37 + (this.rows.length > 1 ? (cam.aspect < 1 ? 0.12 : 0.03) : cam.aspect < 1 ? 0.23 : 0.13) * clamp(need / 0.04, 0, 1), z0 = front - back * sz;
    // Une longue rangée s'écarte du compteur du joueur, posé à sa droite.
    const shift = Math.min(0, 0.385 - ((lines[back]?.length ?? 0) * sx) / 2);
    this.step = back > 0 ? rise(z0) : 0;
    this.near = front;
    this.stand(lines, sx, sz, z0, shift);
    let n = 0;
    lines.forEach((line, row) => line.forEach((_, i) => {
      const s = this.slots[n++]!;
      const c = (i - (line.length - 1) / 2) * sx, x = c + shift;
      const slot = s.halo.parent!;
      slot.position.set(x, (back - row) * this.step, z0 + row * sz + 0.10 * c * c);
      const on = this.selected.has(s.key), hov = this.hovered === s.key && s.allowed;
      s.lift = damp(s.lift, on ? 1 : hov ? 0.4 : 0, 12, dt);
      const k = clamp(this.appear * 1.4 - n * 0.02, 0, 1);
      s.chip.scale.setScalar(this.size * (0.3 + 0.7 * k) * (1 + 0.10 * s.lift));
      // Légère inclinaison vers le joueur : le nombre se lit sans se pencher.
      s.chip.rotation.x = 0.42;
      s.chip.position.y = CHIP_R * this.size * 0.40 + 0.020 * s.lift + (1 - k) * 0.12;
      (s.chip.userData.ring as Mesh).visible = on;
      s.chip.face.emissive.setHex(0xffb347).multiplyScalar(on ? 0.14 : 0);
      (s.halo.material as MeshBasicMaterial).opacity = damp((s.halo.material as MeshBasicMaterial).opacity, on ? 0.95 : hov ? 0.35 : 0, 12, dt);
    }));
    this.root.updateMatrixWorld(true);
  }

  private stand(lines: RackItem[][], sx: number, sz: number, z0: number, shift: number): void {
    const back = lines.length - 1;
    while (this.stairs.length < back) {
      const m = new Mesh(new BoxGeometry(1, 1, 1), tray);
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      this.stairs.push(m);
    }
    this.stairs.forEach((m, row) => {
      const h = (back - row) * this.step * this.appear;
      m.visible = row < back && h > 0.004;
      if (!m.visible) return;
      const w = lines[row]!.length * sx + 0.02;
      m.scale.set(w, h, sz * 0.94);
      m.position.set(shift, h / 2, z0 + row * sz + 0.012 * w * w);
    });
  }
}
const probe = new Vector3();
const tray = new MeshStandardMaterial({ color: 0x2a160c, roughness: 0.55, metalness: 0.1 });

// ————————————————————————————————————————————— Compteurs mécaniques

const STRIP = 20; // « – », puis 0 à 18
let strip: HTMLCanvasElement | null = null;
function digits(): HTMLCanvasElement {
  if (strip) return strip;
  const W = 128, H = 128, [c, g] = canvas(W, H * STRIP);
  g.fillStyle = '#0b0b0d';
  g.fillRect(0, 0, W, H * STRIP);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  for (let i = 0; i < STRIP; i++) {
    const t = i === 0 ? '–' : String(i - 1);
    g.font = `700 ${t.length > 1 ? 98 : 122}px Jost, sans-serif`;
    g.fillText(t, W / 2, i * H + H * 0.5 + 43);
    g.globalAlpha = 0.25;
    g.fillRect(0, i * H, W, 2);
    g.globalAlpha = 1;
  }
  return (strip = c);
}

/** Un tambour : portion de cylindre dont la bande de chiffres défile. */
class Drum {
  readonly mesh: Mesh;
  private readonly map: CanvasTexture;
  private readonly mat: MeshBasicMaterial;
  private at = 0;
  private want = 0;
  private readonly tint = new Color(1, 1, 1);
  constructor(w: number, hh: number) {
    const r = hh * 0.62, half = Math.asin((hh / 2) / r), n = 8;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= n; j++) for (const x of [-1, 1]) {
      const a = -half + (2 * half * j) / n;
      pos.push((x * w) / 2, Math.sin(a) * r, Math.cos(a) * r - r);
      uv.push((x + 1) / 2, j / n);
    }
    for (let j = 0; j < n; j++) idx.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 1, j * 2 + 3, j * 2 + 2);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.map = finish(digits());
    this.map.center.set(0, 0);
    this.map.repeat.set(1, 1 / STRIP);
    this.mat = new MeshBasicMaterial({ map: this.map });
    this.mesh = new Mesh(g, this.mat);
    this.place();
  }
  private place(): void {
    this.map.offset.y = 1 - (this.at + 1) / STRIP;
  }
  set(v: number | null, instant: boolean): void {
    this.want = v === null ? 0 : v + 1;
    if (instant) this.at = this.want;
    this.place();
  }
  get value(): number {
    return this.want;
  }
  color(hex: number): void {
    this.tint.setHex(hex);
  }
  update(dt: number): boolean {
    this.mat.color.lerp(this.tint, 1 - Math.exp(-7 * dt));
    const d = this.want - this.at;
    if (d === 0) return false;
    // Roulement mécanique : vitesse bornée, léger déclic à l'arrivée.
    const step = Math.sign(d) * Math.min(Math.abs(d), dt * Math.max(3.4, Math.abs(d) * 4));
    this.at += step;
    if (Math.abs(this.want - this.at) < 1e-3) this.at = this.want;
    this.place();
    return true;
  }
  dispose(): void {
    this.map.dispose();
    this.mat.dispose();
    this.mesh.geometry.dispose();
  }
}

const WHITE = 0xf6f1e2, GREEN = 0x4be08a, RED = 0xff5648;

/** Compteur noir et laiton posé devant chaque siège : plis faits / plis annoncés. */
export class Counter {
  readonly root = new Group();
  private readonly won: Drum;
  private readonly bid: Drum;
  private readonly frame: MeshStandardMaterial;
  private readonly lamp: Mesh;
  private active = false;
  private bump = 0;

  constructor() {
    const body = new MeshStandardMaterial({ color: 0x121216, roughness: 0.32, envMapIntensity: 0.9 });
    this.frame = brass.clone();
    // Pièces fixes fusionnées par matière : deux dessins par compteur au lieu de vingt.
    const head = new Group();
    head.position.set(0, 0.048, -0.002);
    head.rotation.x = -0.42;
    head.updateMatrix();
    this.root.add(head);
    const W = 0.176, metal: BufferGeometry[] = [], black: BufferGeometry[] = [];
    const part = (to: BufferGeometry[], w: number, hh: number, d: number, x: number, y: number, z: number, rz = 0) =>
      to.push(new BoxGeometry(w, hh, d).rotateZ(rz).translate(x, y, z).applyMatrix4(head.matrix));
    metal.push(new BoxGeometry(W + 0.020, 0.010, 0.062).translate(0, 0.005, 0));
    part(black, W, 0.078, 0.022, 0, 0, -0.008);
    // Cadre de laiton, éventail au sommet, barre de séparation
    for (const y of [-0.040, 0.040]) part(metal, W + 0.012, 0.007, 0.030, 0, y, -0.006);
    for (const x of [-1, 1]) part(metal, 0.007, 0.082, 0.030, x * (W / 2 + 0.003), 0, -0.006);
    part(metal, 0.0055, 0.058, 0.006, 0, 0, 0.006, -0.42);
    for (let i = -3; i <= 3; i++) part(metal, 0.004, 0.020 - Math.abs(i) * 0.002, 0.006, i * 0.0065, 0.052 - Math.abs(i) * 0.002, -0.006, -i * 0.26);
    for (const [list, m] of [[metal, this.frame], [black, body]] as const) {
      const o = new Mesh(mergeGeometries(list), m);
      o.castShadow = o.receiveShadow = true;
      this.root.add(o);
    }
    this.won = new Drum(0.064, 0.064);
    this.bid = new Drum(0.064, 0.064);
    this.won.mesh.position.set(-0.044, 0, 0.0085);
    this.bid.mesh.position.set(0.044, 0, 0.0085);
    head.add(this.won.mesh, this.bid.mesh);
    this.lamp = new Mesh(new PlaneGeometry(0.42, 0.26), new MeshBasicMaterial({ map: glowTexture(), color: 0xffa93a, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
    this.lamp.rotation.x = -Math.PI / 2;
    this.lamp.position.y = 0.0025;
    this.lamp.renderOrder = 2;
    this.root.add(this.lamp);
  }

  /** Renvoie vrai si un tambour va tourner. */
  set(won: number, bid: number | null, instant = false): boolean {
    const before = this.won.value + this.bid.value * 100;
    this.won.set(bid === null && won === 0 ? null : won, instant);
    this.bid.set(bid, instant);
    const c = bid === null || won < bid ? WHITE : won === bid ? GREEN : RED;
    this.won.color(c);
    this.bid.color(bid !== null && won > bid ? RED : c === GREEN ? GREEN : 0xe9c98a);
    const moved = before !== this.won.value + this.bid.value * 100;
    if (moved && !instant) this.bump = 1;
    return moved;
  }
  setActive(on: boolean): void {
    this.active = on;
  }
  update(dt: number, time: number): void {
    this.won.update(dt);
    this.bid.update(dt);
    this.bump = Math.max(0, this.bump - dt * 3.5);
    this.root.scale.setScalar((this.root.userData.size as number ?? 1) * (1 + 0.05 * Math.sin(Math.PI * this.bump)));
    const pulse = this.active ? 0.75 + 0.25 * Math.sin(time * 3.2) : 0;
    const e = damp(this.frame.emissiveIntensity, this.active ? 0.55 + 0.35 * pulse : 0, 7, dt);
    this.frame.emissive.setHex(0xffa62e);
    this.frame.emissiveIntensity = e;
    const m = this.lamp.material as MeshBasicMaterial;
    m.opacity = damp(m.opacity, this.active ? 0.38 * pulse : 0, 7, dt);
  }
  dispose(): void {
    this.won.dispose();
    this.bid.dispose();
    this.frame.dispose();
    this.root.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
    this.root.removeFromParent();
  }
}

// ————————————————————————————————————————————— Donneur et atout

function disc(r: number, h: number): { root: Group; face: MeshStandardMaterial } {
  const root = new Group();
  const face = new MeshStandardMaterial({ roughness: 0.4, envMapIntensity: 0.6 });
  const m = new Mesh(new CylinderGeometry(r, r * 1.03, h, 48), [brass, face, brass]);
  m.position.y = h / 2;
  m.rotation.y = Math.PI / 2;
  face.color.setScalar(0.7);
  const rim = new Mesh(new TorusGeometry(r, h * 0.32, 8, 48), brass);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = h;
  m.castShadow = rim.castShadow = m.receiveShadow = true;
  root.add(m, rim);
  root.visible = false;
  return { root, face };
}
export function dealerButton(): Group {
  const { root, face } = disc(0.036, 0.009);
  const [c, g] = canvas(256);
  g.fillStyle = '#f6ead0';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#7a1626';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(128, 128, 104, 0, TAU);
  g.stroke();
  g.fillStyle = '#7a1626';
  g.font = '700 150px Jost, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('D', 128, 138);
  face.map = finish(c);
  return root;
}
/** Emblème d'atout, quand aucune carte n'est retournée. */
export class TrumpMarker {
  readonly root: Group;
  private readonly face: MeshStandardMaterial;
  constructor() {
    const d = disc(0.078, 0.016);
    this.root = d.root;
    this.face = d.face;
  }
  set(suit: Suit): void {
    this.face.map?.dispose();
    const [c, g] = canvas(512);
    g.fillStyle = '#f7ecd2';
    g.fillRect(0, 0, 512, 512);
    g.translate(256, 256);
    g.strokeStyle = '#b98a3e';
    for (let i = 0; i < 48; i++) {
      g.save();
      g.rotate((i / 48) * TAU);
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(0, -194);
      g.lineTo(0, -230);
      g.stroke();
      g.restore();
    }
    g.lineWidth = 10;
    g.beginPath();
    g.arc(0, 0, 186, 0, TAU);
    g.stroke();
    suitPath(g, suit, 0, 4, 258);
    g.fillStyle = suitColor(suit);
    g.fill();
    this.face.map = finish(c);
    this.face.needsUpdate = true;
  }
}
