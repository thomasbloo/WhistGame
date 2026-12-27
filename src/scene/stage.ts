import {
  ACESFilmicToneMapping, AdditiveBlending, CanvasTexture, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PlaneGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import type { Suit } from '../engine/cards';
import { SeatActor, type LocalHandView } from './actor';
import { CameraRig } from './camera';
import { loadAtlas, suitColor, suitPath } from './cards/faces';
import { CardSystem } from './cards/cards';
import { CAST } from './characters/cast';
import { Character, goal } from './characters/character';
import { Tweens, ease } from './tween';
import { COLLIDERS, ROOM } from './world/room';
import { CHAIR_R, SEAT_R, TABLE, World, placeAtSeat } from './world/world';

export type Quality = 'auto' | 'basse' | 'moyenne' | 'haute';
export interface Casting {
  id: string;
  outfit: number;
}
const { clamp, damp } = MathUtils;
const EXPOSURE = 0.62;

/** Scène complète : rendu, personnages, cartes, caméra et déplacements à pied. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly rig = new CameraRig();
  readonly tweens = new Tweens();
  readonly actors: SeatActor[] = [];
  world!: World;
  cards!: CardSystem;
  cardRoot = new Group();
  local: SeatActor | null = null;
  /** Marche */
  readonly input = { x: 0, y: 0 };
  walking = false;
  canSit = false;
  onFrame: ((dt: number) => void) | null = null;
  onStep: (() => void) | null = null;
  timeScale = 1;
  fps = 60;

  /** Relève l'éventail quand un panneau de choix occupe le bas de l'écran. */
  handLift = 0;

  private model: Character | null = null;
  private modelShadow: Mesh | null = null;
  private modelToken = 0;
  private modelYaw = 0;
  private barman: Character | null = null;
  private patrons: Character[] = [];
  private barTime = 0;
  private playerShadow: Mesh | null = null;
  private readonly turnGlow: Mesh;
  private turnSeat: number | null = null;
  private readonly dealerChip: Group;
  private readonly medallion: Group;
  private medalFace: MeshStandardMaterial;
  private quality: Exclude<Quality, 'auto'> = 'haute';
  private auto = true;
  private ratio = 1;
  private maxRatio = 2;
  private slow = 0;
  private fastFrames = 0;
  private last = 0;
  private running = false;
  private stepPhase = 0;
  private readonly velocity = new Vector3();

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.turnGlow = new Mesh(new PlaneGeometry(0.62, 0.34), new MeshBasicMaterial({
      map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: 0, color: 0xffb45a,
    }));
    this.turnGlow.rotation.order = 'YXZ';
    this.turnGlow.renderOrder = 2;

    const brass = new MeshStandardMaterial({ color: 0xd9a852, metalness: 1, roughness: 0.28 });
    const disc = (r: number, h: number, tex: CanvasTexture) => {
      const g = new Group();
      const face = new MeshStandardMaterial({ map: tex, metalness: 0.35, roughness: 0.4 });
      const m = new Mesh(new CylinderGeometry(r, r, h, 40), [brass, face, brass]);
      m.position.y = h / 2;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      g.visible = false;
      return { g, face };
    };
    this.dealerChip = disc(0.026, 0.007, chipTexture()).g;
    const med = disc(0.062, 0.012, medalTexture(3));
    this.medallion = med.g;
    this.medalFace = med.face;
  }

  async load(onProgress: (f: number) => void): Promise<void> {
    this.world = await World.load((n) => onProgress(Math.min(0.75, n / 14)));
    const scene = this.world.scene;
    scene.add(this.cardRoot, this.turnGlow, this.dealerChip, this.medallion, this.rig.camera);
    this.cards = new CardSystem(this.cardRoot, await loadAtlas(Math.min(16, this.renderer.capabilities.getMaxAnisotropy())));
    this.world.setFelt('#0b5341');
    this.world.setSeats(4);
    onProgress(0.85);
    this.resize();
    this.world.captureEnvironment(this.renderer);
    onProgress(0.9);
  }

  // ————————————————————————————————————————————— Distribution des rôles

  /** Installe les joueurs. Le siège 0 est toujours celui du joueur local. */
  async setCast(cast: Casting[], localSeat: number | null): Promise<void> {
    const chars = await Promise.all(cast.map((c) => Character.create(c.id, c.outfit)));
    const used = new Set(cast.map((c) => c.id));
    const spare = CAST.filter((c) => !used.has(c.id));
    const extras = this.quality === 'basse' ? [] : await Promise.all(spare.slice(0, this.quality === 'haute' ? 2 : 1).map((c, i) => Character.create(c.id, (i + 1) % 3)));
    this.clearCast();
    this.world.setSeats(cast.length);
    chars.forEach((ch, i) => {
      const a = new SeatActor(i, cast.length, ch, i === localSeat, this.world.scene);
      ch.sit = ch.sitTarget = 1;
      this.actors.push(a);
      if (i === localSeat) this.local = a;
    });
    [this.barman, ...this.patrons] = extras as [Character | null, ...Character[]];
    this.barman ??= null;
    if (this.barman) {
      this.barman.root.position.set(0.55, 0, -3.66);
      this.barman.castShadow = false;
      this.world.scene.add(this.barman.root);
    }
    for (const p of this.patrons) {
      p.root.position.set(3.98, -0.02, 1.7);
      p.root.rotation.y = -Math.PI / 2;
      p.sit = p.sitTarget = 1;
      p.castShadow = false;
      this.world.scene.add(p.root);
    }
    this.rig.seatAngle = this.local?.angle ?? 0;
    for (const a of this.actors) {
      a.char.showHead(true);
      for (let k = 0; k < 6; k++) a.update(0.05, null);
      a.char.snapHands();
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Présente un personnage en pied devant la table ; null le retire. */
  async showcase(who: Casting | null): Promise<void> {
    const token = ++this.modelToken;
    this.world.lightShowcase(who !== null);
    if (!who) {
      this.model?.dispose();
      this.modelShadow?.removeFromParent();
      this.model = this.modelShadow = null;
      return;
    }
    const at = this.rig.portrait ? new Vector3(0, 0, 1.85) : new Vector3(-1.0, 0, 1.6);
    this.rig.showcase.copy(at);
    this.rig.mode = 'showcase';
    const ch = await Character.create(who.id, who.outfit);
    if (token !== this.modelToken) return ch.dispose();
    this.model?.dispose();
    this.model = ch;
    ch.root.position.copy(at);
    ch.castShadow = false;
    ch.setExpression({ smile: 0.6, brow: 0.2 });
    this.world.scene.add(ch.root);
    if (!this.modelShadow) {
      this.modelShadow = this.world.makeBlob(0.8, 0.75);
      this.world.scene.add(this.modelShadow);
    }
    this.modelShadow.position.set(at.x, 0.012, at.z);
    ch.playEmote('saluer');
  }
  turnShowcase(dx: number): void {
    this.modelYaw += dx;
  }

  clearCast(): void {
    this.cards?.reset();
    for (const a of this.actors) {
      a.hand = [];
      a.piles = [];
      a.forehead = null;
      a.dispose();
    }
    this.actors.length = 0;
    this.local = null;
    for (const c of [this.barman, ...this.patrons]) c?.dispose();
    this.barman = null;
    this.patrons = [];
    this.playerShadow?.removeFromParent();
    this.playerShadow = null;
  }

  // ————————————————————————————————————————————— À pied, puis assis

  /** Place le joueur près de l'entrée, fauteuil tiré. */
  enterOnFoot(): void {
    const me = this.local!;
    me.seated = false;
    me.char.sit = me.char.sitTarget = 0;
    me.char.showHead(true);
    me.char.handGoals.L = me.char.handGoals.R = null;
    me.char.snapHands();
    me.char.root.position.set(-1.95, 0, 2.45);
    me.char.root.rotation.y = 2.35;
    me.char.lookAt = null;
    this.playerShadow = this.world.makeBlob(0.8, 0.75);
    this.world.scene.add(this.playerShadow);
    const chair = this.world.chairs[me.seat]!;
    placeAtSeat(chair.root, chair.angle, CHAIR_R + 0.42);
    chair.root.rotation.y += 0.35;
    this.walking = true;
    this.canSit = false;
    this.rig.mode = 'walk';
    this.rig.seatBlend = 0;
    this.rig.recenter();
    this.rig.walkYaw = -0.75;
    this.rig.follow.copy(me.char.root.position);
    this.rig.cut();
  }

  /** S'assoit depuis la position courante ; la caméra descend à hauteur des yeux. */
  async sitDown(onChair: () => void): Promise<void> {
    const me = this.local!;
    this.walking = false;
    this.canSit = false;
    this.input.x = this.input.y = 0;
    const ch = me.char;
    const chair = this.world.chairs[me.seat]!;
    const home = new Vector3(Math.sin(me.angle) * SEAT_R, 0, Math.cos(me.angle) * SEAT_R);
    const side = ch.root.position.x * Math.cos(me.angle) - ch.root.position.z * Math.sin(me.angle) >= 0 ? 1 : -1;
    const beside = me.tablePoint(1.22, side * 0.52, 0);
    const go = async (to: Vector3, speed: number) => {
      const from = ch.root.position.clone();
      const d = from.distanceTo(to);
      if (d < 0.02) return;
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);
      const y0 = ch.root.rotation.y;
      ch.speed = speed;
      await this.tweens.run(d / speed, (k) => {
        ch.root.position.lerpVectors(from, to, k);
        ch.root.rotation.y = y0 + angleDelta(y0, yaw) * Math.min(1, k * d * 3.2);
      });
    };
    await go(beside, 1.25);
    await go(home, 0.9);
    ch.speed = 0;
    const y0 = ch.root.rotation.y, y1 = me.angle + Math.PI;
    const c0 = chair.root.position.clone(), r0 = chair.root.rotation.y;
    const c1 = new Vector3(Math.sin(me.angle) * CHAIR_R, 0, Math.cos(me.angle) * CHAIR_R);
    void this.tweens.run(0.45, (k) => { ch.root.rotation.y = y0 + angleDelta(y0, y1) * ease.inOut(k); });
    onChair();
    void this.tweens.run(0.8, (k) => {
      chair.root.position.lerpVectors(c0, c1, ease.inOut(k));
      chair.root.rotation.y = r0 + angleDelta(r0, me.angle + Math.PI) * ease.inOut(k);
    }, 0.35);
    this.rig.mode = 'seat';
    await this.tweens.run(1.9, (k) => {
      this.rig.seatBlend = k;
      if (k > 0.18) ch.sitTarget = 1;
      if (k > 0.70) ch.showHead(false);
    });
    this.seatLocal();
  }

  /** Installe directement le joueur à sa place. */
  seatLocal(): void {
    const me = this.local!;
    this.walking = false;
    me.seated = true;
    me.char.speed = 0;
    me.char.sit = me.char.sitTarget = 1;
    me.char.showHead(false);
    placeAtSeat(me.char.root, me.angle, SEAT_R);
    const chair = this.world.chairs[me.seat]!;
    placeAtSeat(chair.root, chair.angle, CHAIR_R);
    this.playerShadow?.removeFromParent();
    this.playerShadow = null;
    if (this.rig.mode !== 'seat') this.rig.cut();
    this.rig.mode = 'seat';
    this.rig.seatBlend = 1;
    this.rig.recenter();
  }

  private updateWalk(dt: number): void {
    const ch = this.local?.char;
    if (!ch || !this.walking) return;
    const f = new Vector3(-Math.sin(this.rig.walkYaw), 0, -Math.cos(this.rig.walkYaw));
    const r = new Vector3(-f.z, 0, f.x);
    const want = f.multiplyScalar(this.input.y).addScaledVector(r, this.input.x);
    const l = want.length();
    if (l > 1) want.divideScalar(l);
    want.multiplyScalar(1.75);
    this.velocity.x = damp(this.velocity.x, want.x, 9, dt);
    this.velocity.z = damp(this.velocity.z, want.z, 9, dt);
    const p = ch.root.position;
    const before = p.clone();
    p.addScaledVector(this.velocity, dt);
    collide(p, this.actors, this.local!);
    const v = p.distanceTo(before) / Math.max(1e-4, dt);
    ch.speed = v > 0.08 ? Math.min(1.9, v) : 0;
    if (this.velocity.length() > 0.12) {
      const yaw = Math.atan2(this.velocity.x, this.velocity.z);
      ch.root.rotation.y += angleDelta(ch.root.rotation.y, yaw) * (1 - Math.exp(-9 * dt));
      this.stepPhase += v * dt;
      if (this.stepPhase > 0.62) {
        this.stepPhase = 0;
        this.onStep?.();
      }
    }
    this.playerShadow?.position.set(p.x, 0.012, p.z);
    this.rig.follow.lerp(p, 1 - Math.exp(-12 * dt));
    const chair = this.world.chairs[this.local!.seat]!.root.position;
    this.canSit = Math.hypot(chair.x - p.x, chair.z - p.z) < 1.05;
    ch.lookAt = this.canSit ? new Vector3(0, 1.05, 0) : null;
  }

  // ————————————————————————————————————————————— Repères de jeu

  setTurn(seat: number | null): void {
    this.turnSeat = seat;
  }
  setDealer(seat: number | null, animate: boolean): void {
    const chip = this.dealerChip;
    if (seat === null) {
      chip.visible = false;
      return;
    }
    const to = this.actors[seat]!.tablePoint(0.555, -0.27, TABLE.height + 0.0015);
    const rot = this.local?.angle ?? 0;
    if (!animate || !chip.visible) {
      chip.position.copy(to);
      chip.rotation.y = rot;
      chip.visible = true;
      return;
    }
    const from = chip.position.clone();
    void this.tweens.run(0.7, (k) => {
      chip.position.lerpVectors(from, to, ease.inOut(k));
      chip.position.y += Math.sin(Math.PI * k) * 0.05;
    });
  }
  setMedallion(suit: Suit | null, animate: boolean): void {
    this.medallion.visible = suit !== null;
    if (suit === null) return;
    this.medalFace.map?.dispose();
    this.medalFace.map = medalTexture(suit);
    this.medallion.position.set(0, TABLE.height + 0.001, 0);
    this.medallion.rotation.y = this.local?.angle ?? 0;
    if (animate) {
      void this.tweens.run(0.8, (k) => {
        const e = ease.out(k);
        this.medallion.position.y = TABLE.height + 0.001 + (1 - e) * 0.35;
        this.medallion.rotation.y = (this.local?.angle ?? 0) + (1 - e) * 9;
        this.medallion.scale.setScalar(0.2 + 0.8 * e);
      });
    }
  }

  /** Projette un point du monde en pixels ; null s'il est derrière la caméra. */
  toScreen(p: Vector3): { x: number; y: number; visible: boolean } {
    const v = p.clone().project(this.rig.camera);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15 };
  }

  // ————————————————————————————————————————————— Boucle de rendu

  setQuality(q: Quality): void {
    this.auto = q === 'auto';
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.quality = q === 'auto' ? (coarse ? 'moyenne' : 'haute') : q;
    const dpr = window.devicePixelRatio || 1;
    this.maxRatio = this.quality === 'haute' ? Math.min(2, dpr) : this.quality === 'moyenne' ? Math.min(1.6, dpr) : Math.min(1, dpr);
    this.ratio = this.maxRatio;
    this.world?.setShadowQuality(this.quality === 'haute' ? 2048 : this.quality === 'moyenne' ? 1024 : 512);
    this.resize();
  }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }

  private tick(now: number): void {
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (raw > 0 && raw < 0.5) {
      this.fps += (1 / raw - this.fps) * 0.04;
      this.adapt(raw);
    }
    const dt = clamp(raw, 0.001, 0.1) * this.timeScale;
    // Pas fractionnés : les gestes restent lisses même quand l'image rame.
    const n = Math.max(1, Math.ceil(dt / 0.04));
    for (let i = 0; i < n; i++) this.simulate(dt / n);
    this.onFrame?.(dt);
    this.render();
  }

  private adapt(raw: number): void {
    if (!this.auto) return;
    this.slow = raw > 1 / 27 ? this.slow + raw : Math.max(0, this.slow - raw * 0.7);
    if (this.slow > 1.4 && this.ratio > 0.7) {
      this.ratio = Math.max(0.7, this.ratio * 0.85);
      this.slow = 0;
      this.fastFrames = 0;
      this.resize();
    }
    this.fastFrames = raw < 1 / 52 ? this.fastFrames + 1 : 0;
    if (this.fastFrames > 900 && this.ratio < this.maxRatio) {
      this.ratio = Math.min(this.maxRatio, this.ratio * 1.12);
      this.fastFrames = 0;
      this.resize();
    }
  }

  simulate(dt: number): void {
    this.tweens.update(dt);
    this.updateWalk(dt);
    this.rig.update(dt);
    const view = this.localHandView();
    for (const a of this.actors) if (a.present) a.update(dt, a.local && a.seated ? view : null);
    this.updateExtras(dt);
    const mat = this.turnGlow.material as MeshBasicMaterial;
    const a = this.turnSeat === null ? null : this.actors[this.turnSeat];
    mat.opacity = damp(mat.opacity, a ? 0.34 + 0.10 * Math.sin(this.barTime * 3) : 0, 6, dt);
    if (a) {
      const p = a.tablePoint(0.545, 0, TABLE.height + 0.0022);
      this.turnGlow.position.lerp(p, 1 - Math.exp(-9 * dt));
      this.turnGlow.rotation.set(-Math.PI / 2, a.angle, 0);
    }
  }

  private localHandView(): LocalHandView {
    const cam = this.rig.camera;
    const fov = cam.fov;
    const dist = 0.42;
    return {
      width: 2 * dist * Math.tan(MathUtils.degToRad(fov) / 2) * cam.aspect, stance: this.rig.stance, portrait: this.rig.portrait, yaw: this.rig.yaw, lift: this.handLift,
      cameraMatrix: cam.matrixWorld, fov,
    };
  }

  private updateExtras(dt: number): void {
    this.barTime += dt;
    const t = this.barTime;
    const b = this.barman;
    if (b) {
      // Le barman essuie un verre en surveillant la salle.
      const w = Math.sin(t * 3.2);
      const pause = Math.sin(t * 0.23) > 0.75;
      b.handGoals.L = goal([0.07, 1.13, 0.27], [-0.5, 0.75, 0.3], [0.1, -0.3, 1], 'fan', 0.4);
      b.handGoals.R = pause ? goal([-0.2, 1.10, 0.24], [0.4, -0.1, 0.9], [0, 1, 0.1], 'rest', 0.5)
        : goal([-0.045 + 0.02 * w, 1.17 + 0.018 * Math.cos(t * 3.2), 0.30], [0.7, 0.45, 0.4], [-0.3, 0.5, 0.8], 'pinch', 0.5);
      b.lookAt = pause ? new Vector3(0, 1.0, 0) : new Vector3(b.root.position.x + Math.sin(t * 0.2) * 1.2, 1.15, -2.6);
      b.root.position.x = 0.55 + Math.sin(t * 0.11) * 0.03;
      b.setExpression({ smile: 0.3 });
      b.update(dt);
    }
    if (this.model) {
      this.model.root.rotation.y = this.modelYaw + Math.sin(t * 0.5) * 0.08;
      this.model.lookAt = Math.abs(angleDelta(0, this.modelYaw)) < 0.9 ? this.rig.camera.position : null;
      this.model.update(dt);
    }
    for (const p of this.patrons) {
      p.handGoals.R = goal([-0.12, 0.80 + 0.16 * Math.max(0, Math.sin(t * 0.35)) ** 6, 0.33], [0.3, 0.1, 0.95], [-0.5, 0.8, 0.1], 'pinch', 0.5);
      p.handGoals.L = goal([0.2, 0.60, 0.30], [-0.35, -0.12, 0.93], [0, 1, 0.1], 'rest', 0.4);
      p.lookAt = Math.sin(t * 0.17) > 0 ? new Vector3(0, 1.1, 0) : new Vector3(2.4, 0.9, 1.0);
      p.setExpression({ smile: 0.4 });
      p.update(dt);
    }
  }

  render(): void {
    this.cards.sync();
    this.renderer.render(this.world.scene, this.rig.camera);
  }
}

export const angleDelta = (from: number, to: number): number => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const BODY_R = 0.26;
function collide(p: Vector3, actors: SeatActor[], me: SeatActor): void {
  const push = (cx: number, cz: number, r: number) => {
    const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz), m = r + BODY_R;
    if (d < m) {
      const k = d < 1e-4 ? 0 : m / d;
      p.x = cx + (d < 1e-4 ? m : dx * k);
      p.z = cz + dz * k;
    }
  };
  for (const c of COLLIDERS) {
    if (c.kind === 'circle') push(c.x, c.z, c.r);
    else {
      const qx = clamp(p.x, c.x - c.hx, c.x + c.hx), qz = clamp(p.z, c.z - c.hz, c.z + c.hz);
      if (qx === p.x && qz === p.z) {
        const ox = c.hx + BODY_R - Math.abs(p.x - c.x), oz = c.hz + BODY_R - Math.abs(p.z - c.z);
        if (ox < oz) p.x += Math.sign(p.x - c.x || 1) * ox;
        else p.z += Math.sign(p.z - c.z || 1) * oz;
      } else push(qx, qz, 0);
    }
  }
  for (const a of actors) {
    if (a === me) push(Math.sin(a.angle) * (CHAIR_R + 0.42), Math.cos(a.angle) * (CHAIR_R + 0.42), 0.26);
    else push(Math.sin(a.angle) * 1.08, Math.cos(a.angle) * 1.08, 0.36);
  }
  p.x = clamp(p.x, -ROOM.x + 0.4, ROOM.x - 0.4);
  p.z = clamp(p.z, -ROOM.z + 0.4, ROOM.z - 0.4);
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}
function finish(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  t.center.set(0.5, 0.5);
  return t;
}
function glowTexture(): CanvasTexture {
  const [c, g] = canvas(128);
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return finish(c);
}
function chipTexture(): CanvasTexture {
  const [c, g] = canvas(256);
  g.fillStyle = '#f3e7cb';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#6d1425';
  g.lineWidth = 12;
  g.beginPath();
  g.arc(128, 128, 98, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#6d1425';
  g.font = '700 150px Jost, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('D', 130, 138);
  return finish(c);
}
function medalTexture(suit: Suit): CanvasTexture {
  const [c, g] = canvas(256);
  g.fillStyle = '#f6ead0';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#b98a3e';
  for (let i = 0; i < 40; i++) {
    g.save();
    g.translate(128, 128);
    g.rotate((i / 40) * Math.PI * 2);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -96);
    g.lineTo(0, -114);
    g.stroke();
    g.restore();
  }
  g.lineWidth = 6;
  g.beginPath();
  g.arc(128, 128, 92, 0, Math.PI * 2);
  g.stroke();
  suitPath(g, suit, 128, 130, 126);
  g.fillStyle = suitColor(suit);
  g.fill();
  return finish(c);
}
