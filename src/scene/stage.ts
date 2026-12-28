import {
  AdditiveBlending, Group, MathUtils, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PlaneGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { Suit } from '../engine/cards';
import { SeatActor, type LocalHandView } from './actor';
import { CameraRig } from './camera';
import { loadAtlas } from './cards/faces';
import { CardSystem } from './cards/cards';
import { Character, type Emote } from './characters/character';
import { Life } from './life';
import { Post } from './post';
import { Chip, ChipRack, Counter, TrumpMarker, dealerButton, glowTexture } from './props';
import { Tweens, ease } from './tween';
import { COLLIDERS, ROOM } from './world/room';
import { TABLE, World, placeAtSeat } from './world/world';

export type Quality = 'auto' | 'basse' | 'moyenne' | 'haute';
export interface Casting {
  id: string;
  outfit: number;
}
const { clamp, damp } = MathUtils;
const EXPOSURE = 1.0;
/** Recul du fauteuil par rapport aux hanches, et fauteuil tiré pour laisser passer. */
const CHAIR_BACK = 0.04, CHAIR_OUT = 0.46;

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
  /** La carte du joueur est sur le tapis : sa main baisse pour la laisser voir. */
  ownCard = false;
  private headShown = true;

  private model: Character | null = null;
  private modelShadow: Mesh | null = null;
  private modelToken = 0;
  private modelYaw = 0;
  private life: Life | null = null;
  private post: Post | null = null;
  private wantBloom = true;
  private wantShadows = true;
  private nextIdle = 5;
  private time = 0;
  /** Compteurs et jetons d'annonce, par siège. */
  readonly counters: Counter[] = [];
  private readonly bidChips: (Chip | null)[] = [];
  rack!: ChipRack;
  private playerShadow: Mesh | null = null;
  private readonly turnGlow: Mesh;
  private turnSeat: number | null = null;
  private readonly dealerChip: Group;
  private readonly medallion = new TrumpMarker();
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
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.turnGlow = new Mesh(new PlaneGeometry(0.62, 0.34), new MeshBasicMaterial({
      map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: 0, color: 0xffb45a,
    }));
    this.turnGlow.rotation.order = 'YXZ';
    this.turnGlow.renderOrder = 2;

    this.dealerChip = dealerButton();
  }

  async load(onProgress: (f: number) => void): Promise<void> {
    this.world = await World.load((n) => onProgress(Math.min(0.75, n / 10)));
    const scene = this.world.scene;
    scene.add(this.cardRoot, this.turnGlow, this.dealerChip, this.medallion.root, this.rig.camera);
    const atlas = await loadAtlas(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
    this.cards = new CardSystem(this.cardRoot, atlas);
    this.life = new Life(this.world, atlas);
    this.rack = new ChipRack(scene);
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
    this.clearCast();
    this.world.setSeats(cast.length, localSeat !== null);
    chars.forEach((ch, i) => {
      const a = new SeatActor(i, cast.length, ch, i === localSeat, this.world.scene, localSeat !== null);
      ch.sit = ch.sitTarget = 1;
      this.actors.push(a);
      if (i === localSeat) this.local = a;
    });
    this.actors.forEach((a, i) => {
      placeAtSeat(this.world.chairs[i]!.root, a.angle, a.radius + CHAIR_BACK);
      const c = new Counter();
      c.root.position.copy(a.local ? a.tablePoint(0.47, 0.50, TABLE.height) : a.tablePoint(0.735, 0, TABLE.height));
      c.root.userData.size = a.local ? 0.78 : 1;
      this.world.scene.add(c.root);
      this.counters.push(c);
      this.bidChips.push(null);
    });
    this.orientCounters();
    // Les figurants arrivent sans retarder la partie.
    this.populate();
    if (this.local) {
      const e = this.local.eye;
      this.rig.eyeY = e.y;
      this.rig.eyeR = this.local.radius - e.z;
      const b = this.local.char.build;
      this.rig.headY = b.chinY + 0.13;
    }
    this.rig.seatAngle = this.local?.angle ?? 0;
    for (const a of this.actors) {
      a.char.showHead(true);
      for (let k = 0; k < 6; k++) a.update(0.05, null);
      a.char.snapHands();
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  private populate(): void {
    void this.life?.populate(new Set(this.actors.map((a) => a.char.member.id)), this.quality === 'haute' ? 2 : this.quality === 'moyenne' ? 1 : 0);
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
    const at = new Vector3(0, 0, 3.55);
    this.rig.showcase.copy(at);
    this.world.showcaseAt(at);
    this.rig.mode = 'showcase';
    const ch = await Character.create(who.id, who.outfit);
    if (token !== this.modelToken) return ch.dispose();
    this.model?.dispose();
    this.model = ch;
    this.rig.showHeight = ch.build.chinY + 0.42;
    ch.root.position.copy(at);
    ch.castShadow = false;
    ch.setExpression({ smile: 0.6, brow: 0.2 });
    this.nextIdle = 6;
    this.world.scene.add(ch.root);
    if (!this.modelShadow) {
      this.modelShadow = this.world.makeBlob(0.8, 0.75);
      this.world.scene.add(this.modelShadow);
    }
    this.modelShadow.position.set(at.x, 0.012, at.z);
    ch.playEmote(ch.member.signature?.emote ?? 'saluer');
  }
  turnShowcase(dx: number): void {
    this.modelYaw += dx;
  }
  /** Aperçu d'une émote dans l'écran de sélection. */
  previewEmote(e: Emote): void {
    this.model?.playEmote(e);
    this.nextIdle = 9;
  }
  /** Oriente les compteurs vers le regard du joueur local, sans les tourner tout à fait. */
  private orientCounters(): void {
    const eye = this.local ? this.rigEye() : new Vector3(0, 1.3, 3);
    this.actors.forEach((a, i) => {
      const c = this.counters[i]!.root, p = c.position;
      const toCentre = a.angle + Math.PI, toEye = Math.atan2(eye.x - p.x, eye.z - p.z);
      c.rotation.y = a.local ? toEye : toCentre + angleDelta(toCentre, toEye) * 0.72;
    });
  }
  private rigEye(): Vector3 {
    const l = this.local!;
    return new Vector3(Math.sin(l.angle) * (l.radius - l.eye.z), l.eye.y, Math.cos(l.angle) * (l.radius - l.eye.z));
  }
  /** Affiche plis faits et annonces ; renvoie vrai si un tambour tourne. */
  setCounters(won: readonly number[], bids: readonly (number | null)[], instant = false): boolean {
    let moved = false;
    this.counters.forEach((c, i) => { moved = c.set(won[i] ?? 0, bids[i] ?? null, instant) || moved; });
    return moved;
  }
  /** Jeton d'annonce d'un siège : il glisse de la main vers le tapis. */
  placeBid(seat: number, label: string, suit: Suit | null, animate: boolean): void {
    this.bidChips[seat]?.free();
    const a = this.actors[seat]!;
    const chip = new Chip(label, suit);
    const k = this.actors.length > 4 ? 0.17 : 0.20;
    const to = a.local ? a.tablePoint(0.50, 0.30, TABLE.height + 0.002) : a.tablePoint(0.66, -k, TABLE.height + 0.002);
    const from = a.tablePoint(0.80, a.local ? 0.12 : 0.05, TABLE.height + 0.05);
    chip.scale.setScalar(a.local ? 1.05 : 1.15);
    chip.rotation.y = this.local?.angle ?? 0;
    chip.position.copy(to);
    this.world.scene.add(chip);
    this.bidChips[seat] = chip;
    if (!animate) return;
    chip.position.copy(from);
    chip.visible = false;
    void this.tweens.run(0.42, (t) => {
      chip.visible = true;
      const e = ease.out(t);
      chip.position.lerpVectors(from, to, e);
      chip.position.y += Math.sin(Math.PI * Math.min(1, t * 1.4)) * 0.02 * (1 - t);
      chip.rotation.y = (this.local?.angle ?? 0) + (1 - e) * 2.4;
    }, 0.36);
  }
  /** Retire les jetons d'annonce, sauf celui de `keep`. */
  clearBids(keep = -1): void {
    this.bidChips.forEach((c, i) => {
      if (i === keep) return;
      c?.free();
      this.bidChips[i] = null;
    });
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
    this.clearBids();
    this.bidChips.length = 0;
    for (const c of this.counters) c.dispose();
    this.counters.length = 0;
    this.rack?.hide();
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
    // Sous les portes du casino, face à la table.
    me.char.root.position.set(0, 0, 4.75);
    me.char.root.rotation.y = Math.PI;
    me.char.lookAt = null;
    this.playerShadow = this.world.makeBlob(0.8, 0.75);
    this.world.scene.add(this.playerShadow);
    const chair = this.world.chairs[me.seat]!;
    placeAtSeat(chair.root, chair.angle, me.radius + CHAIR_OUT);
    chair.root.rotation.y += 0.35;
    this.walking = true;
    this.canSit = false;
    this.rig.mode = 'walk';
    this.rig.seatBlend = 0;
    this.rig.recenter();
    this.rig.walkYaw = 0;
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
    const home = new Vector3(Math.sin(me.angle) * me.radius, 0, Math.cos(me.angle) * me.radius);
    const side = ch.root.position.x * Math.cos(me.angle) - ch.root.position.z * Math.sin(me.angle) >= 0 ? 1 : -1;
    const beside = me.tablePoint(me.radius + 0.18, side * 0.62, 0);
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
    const c1 = new Vector3(Math.sin(me.angle) * (me.radius + CHAIR_BACK), 0, Math.cos(me.angle) * (me.radius + CHAIR_BACK));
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
    });
    this.seatLocal();
  }

  /** Installe directement le joueur à sa place. */
  seatLocal(): void {
    const me = this.local!;
    this.walking = false;
    me.seated = true;
    me.char.speed = 0;
    me.char.ambient = 0;
    me.char.sit = me.char.sitTarget = 1;
    me.char.showHead(false);
    placeAtSeat(me.char.root, me.angle, me.radius);
    const chair = this.world.chairs[me.seat]!;
    placeAtSeat(chair.root, chair.angle, me.radius + CHAIR_BACK);
    this.playerShadow?.removeFromParent();
    this.playerShadow = null;
    if (this.rig.mode !== 'seat') this.rig.cut();
    this.rig.mode = 'seat';
    this.rig.seatBlend = 1;
    this.rig.recenter();
  }

  /** Se lève et recule le fauteuil, avant de quitter la table. */
  async standUp(onChair: () => void): Promise<void> {
    const me = this.local;
    if (!me || !me.seated) return;
    this.cards.reset();
    me.hand = [];
    me.forehead = null;
    me.char.busyHand = null;
    me.right = me.left = null;
    const chair = this.world.chairs[me.seat]!, a = me.angle, r0 = me.radius;
    onChair();
    this.rig.follow.copy(me.char.root.position);
    this.rig.walkYaw = a;
    this.rig.mode = 'walk';
    const at = (o: { position: Vector3 }, r: number) => o.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    me.seated = false;
    me.char.sitTarget = 0;
    me.char.handGoals.L = me.char.handGoals.R = null;
    await this.tweens.run(1.5, (k) => {
      this.rig.seatBlend = 1 - k;
      at(chair.root, r0 + CHAIR_BACK + 0.24 * ease.out(k));
      at(me.char.root, r0 + 0.12 * ease.inOut(k));
    });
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
    collide(p, this.actors, this.local!, this.life?.obstacles() ?? []);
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
    ch.ambient = 0.34 * MathUtils.smoothstep(Math.hypot(p.x, p.z), 1.8, 4.2);
    this.rig.follow.lerp(p, 1 - Math.exp(-12 * dt));
    const chair = this.world.chairs[this.local!.seat]!.root.position;
    this.canSit = Math.hypot(chair.x - p.x, chair.z - p.z) < 1.15;
    ch.lookAt = this.canSit ? new Vector3(0, 1.05, 0) : null;
  }

  // ————————————————————————————————————————————— Repères de jeu

  setTurn(seat: number | null): void {
    this.turnSeat = seat;
    this.counters.forEach((c, i) => c.setActive(i === seat));
  }
  setDealer(seat: number | null, animate: boolean): void {
    const chip = this.dealerChip;
    if (seat === null) {
      chip.visible = false;
      return;
    }
    const to = this.actors[seat]!.tablePoint(0.70, this.actors[seat]!.local ? -0.42 : 0.20, TABLE.height + 0.0015);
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
    const m = this.medallion.root;
    m.visible = suit !== null;
    if (suit === null) return;
    this.medallion.set(suit);
    m.position.set(0, TABLE.height + 0.001, 0);
    m.rotation.y = this.local?.angle ?? 0;
    m.scale.setScalar(1);
    if (animate) {
      void this.tweens.run(0.8, (k) => {
        const e = ease.out(k);
        m.position.y = TABLE.height + 0.001 + (1 - e) * 0.35;
        m.rotation.y = (this.local?.angle ?? 0) + (1 - e) * 9;
        m.scale.setScalar(0.2 + 0.8 * e);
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

  setQuality(q: Quality, shadows = true, bloom = true): void {
    this.auto = q === 'auto';
    const old = this.quality;
    this.wantShadows = shadows;
    this.wantBloom = bloom;
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.quality = q === 'auto' ? (coarse ? 'moyenne' : 'haute') : q;
    const dpr = window.devicePixelRatio || 1;
    this.maxRatio = this.quality === 'haute' ? Math.min(2, dpr) : this.quality === 'moyenne' ? Math.min(1.6, dpr) : Math.min(1, dpr);
    this.ratio = this.maxRatio;
    this.world?.setShadowQuality(!this.wantShadows ? 0 : this.quality === 'haute' ? 2048 : this.quality === 'moyenne' ? 1024 : 512);
    this.resize();
    this.setupPost();
    if (old !== this.quality && this.actors.length) this.populate();
  }

  private setupPost(): void {
    this.post?.dispose();
    this.post = null;
    if (!this.world || !this.wantBloom || this.quality === 'basse') return;
    this.post = new Post(this.renderer, this.world.scene, this.rig.camera, this.quality === 'haute' ? 4 : 2);
  }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
    const d = this.renderer.getDrawingBufferSize(new Vector2());
    this.post?.resize(d.x, d.y);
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
    // La tête du joueur disparaît quand la caméra y entre, jamais avant.
    if (this.local) {
      this.headShown = this.rig.seatBlend < 1 && this.rig.camera.position.distanceTo(this.local.headPosition()) > 0.45;
      this.local.char.showHead(this.headShown);
      if (!this.local.seated) this.local.char.subjective = this.headShown ? null : 'limbs';
    }
    const view = this.localHandView();
    for (const a of this.actors) if (a.present) a.update(dt, a.local && a.seated ? view : null);
    this.time += dt;
    this.life?.update(dt, this.rig.camera);
    this.world.animate(this.time);
    this.updateModel(dt);
    for (const c of this.counters) c.update(dt, this.time);
    if (this.rack.visible) {
      const c = this.rack.nearEdge();
      this.rig.chips.r = Math.hypot(c.x, c.z);
      this.rig.chips.y = c.y;
    }
    this.rack.update(dt, this.local?.angle ?? 0, this.rig.reference(), this.canvas.clientHeight || innerHeight);
    const mat = this.turnGlow.material as MeshBasicMaterial;
    const a = this.turnSeat === null ? null : this.actors[this.turnSeat];
    mat.opacity = damp(mat.opacity, a ? 0.22 + 0.07 * Math.sin(this.time * 3) : 0, 6, dt);
    if (a) {
      const p = a.tablePoint(a.local ? 0.80 : 0.86, 0, TABLE.height + 0.0022);
      this.turnGlow.position.lerp(p, 1 - Math.exp(-9 * dt));
      this.turnGlow.rotation.set(-Math.PI / 2, a.angle, 0);
    }
  }

  /** Droite qui va de l'œil à ce que la main doit laisser voir : les jetons, puis la carte jouée. */
  private sightLine(): LocalHandView['under'] {
    const e = this.rig.eye();
    if (!this.rig.bidding || !this.rack.visible) return this.ownCard && this.rig.stance === 'neutral' ? { eyeR: Math.hypot(e.x, e.z), eyeY: e.y, r: 0.335, y: TABLE.height, raise: 0 } : null;
    const c = this.rack.nearEdge();
    return { eyeR: Math.hypot(e.x, e.z), eyeY: e.y, r: Math.hypot(c.x, c.z), y: c.y, raise: this.rig.portrait ? 0 : 0.10 };
  }
  private localHandView(): LocalHandView {
    const cam = this.rig.camera;
    const fov = cam.fov;
    const dist = 0.42;
    return {
      width: 2 * dist * Math.tan(MathUtils.degToRad(fov) / 2) * cam.aspect, stance: this.rig.stance, portrait: this.rig.portrait, yaw: this.rig.yaw, lift: this.handLift, under: this.sightLine(),
      inside: !this.headShown, cameraMatrix: cam.matrixWorld, fov,
    };
  }

  private updateModel(dt: number): void {
    const m = this.model;
    if (!m) return;
    m.root.rotation.y = this.modelYaw + Math.sin(this.time * 0.5) * 0.08;
    m.lookAt = Math.abs(angleDelta(0, this.modelYaw)) < 0.9 ? this.rig.camera.position : null;
    // Attente propre à chacun : son geste signature revient de temps en temps.
    this.nextIdle -= dt;
    if (this.nextIdle < 0 && !m.emoting) {
      const own: Emote = m.member.signature?.emote ?? 'saluer';
      const pool: Emote[] = [own, own, 'reflechir', 'rire', 'hausser'];
      m.playEmote(pool[Math.floor(Math.random() * pool.length)]!);
      this.nextIdle = 7 + Math.random() * 6;
    }
    m.update(dt);
  }

  render(): void {
    this.cards.sync();
    if (this.post) this.post.render();
    else this.renderer.render(this.world.scene, this.rig.camera);
  }
}

export const angleDelta = (from: number, to: number): number => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const BODY_R = 0.26;
function collide(p: Vector3, actors: SeatActor[], me: SeatActor, others: Vector3[]): void {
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
    const r = a === me ? a.radius + CHAIR_OUT : a.radius + 0.06;
    push(Math.sin(a.angle) * r, Math.cos(a.angle) * r, a === me ? 0.27 : Math.max(0.36, a.char.build.girth * 0.8));
  }
  for (const o of others) push(o.x, o.z, 0.24);
  p.x = clamp(p.x, -ROOM.x + 0.4, ROOM.x - 0.4);
  // L'embrasure des portes reste praticable, sur quelques pas.
  if (p.z > ROOM.z - 0.4 && Math.abs(p.x) < 1.0) {
    p.x = clamp(p.x, -0.72, 0.72);
    p.z = Math.min(p.z, ROOM.z + 0.9);
  } else p.z = clamp(p.z, -ROOM.z + 0.4, ROOM.z - 0.4);
}
