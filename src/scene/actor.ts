import { MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { CARD_H, CARD_W, type CardProp } from './cards/cards';
import { Character, goal, type HandGoal } from './characters/character';
import { SEAT_R, TABLE, placeAtSeat, seatAngle } from './world/world';

const { clamp, damp } = MathUtils;
const UP = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** Quaternion d'une carte dont la face regarde `normal` et le haut pointe vers `up`. */
export function cardQuat(normal: Vector3, up: Vector3, out = new Quaternion()): Quaternion {
  const z = normal.clone().normalize();
  const x = new Vector3().crossVectors(up, z).normalize();
  const y = new Vector3().crossVectors(z, x);
  return out.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

export interface LocalHandView {
  /** Largeur visible disponible devant les yeux, en mètres. */
  width: number;
  stance: 'neutral' | 'hand' | 'table';
  portrait: boolean;
  yaw: number;
  lift: number;
  /** Pendant les annonces : ligne de vue sous laquelle tenir son jeu pour ne couvrir aucun jeton. */
  under: { eyeR: number; eyeY: number; r: number; y: number; raise: number } | null;
  /** La caméra est dans la tête du joueur. */
  inside: boolean;
  cameraMatrix: Matrix4;
  fov: number;
}

/** Trois tenues de l'éventail, relatives à l'œil : naturelle, observation (basse, à gauche), inspection (levée). */
const HOLDS = {
  neutral: { x: 0, y: -0.292, z: 0.30, scale: 1 },
  table: { x: 0.235, y: -0.345, z: 0.37, scale: 0.78 },
  hand: { x: 0, y: -0.245, z: 0.30, scale: 1 },
} as const;
/** Écran étroit : l'éventail s'éloigne et se cale en bas à gauche, sans couvrir jetons ni pli. */
const TABLE_PORTRAIT = { x: 0.118, y: -0.485, z: 0.42, scale: 0.85 };

/** Plus près de l'œil, l'éventail rapetisse d'autant et garde sa largeur à l'écran. */
const PULL_SHRINK = 1.9;

/** Un joueur attablé : son corps, son éventail, sa carte au front et ses plis. */
export class SeatActor {
  readonly frame = new Object3D();
  readonly fan = new Object3D();
  readonly angle: number;
  /** Distance du siège au centre : les plus corpulents reculent leur fauteuil. */
  readonly radius: number;
  /** Œil dans le repère du siège. */
  readonly eye: { y: number; z: number };
  hand: CardProp[] = [];
  forehead: CardProp | null = null;
  piles: CardProp[][] = [];
  right: HandGoal | null = null;
  left: HandGoal | null = null;
  /** Main du joueur local : carte survolée, carte choisie, cartes jouables. */
  focus: number | null = null;
  selected: number | null = null;
  illegal = new Set<CardProp>();
  /** Main qui tient la carte au front : celle qui ne masque pas la carte au joueur local. */
  cardHand: 'L' | 'R' = 'R';
  attention: Vector3 | null = null;
  lean = 0;
  mood = 0;
  seated = true;
  present = true;
  /** Incarné par quelqu'un d'autre : il ne fait pas de grands gestes de lui-même. */
  human = false;
  /** Peut réagir de lui-même par un geste. */
  get reacts(): boolean {
    return !this.local && !this.human;
  }
  /** Joueur en ligne : point qu'il regarde vraiment, transmis par son client. */
  gazeAt: Vector3 | null = null;
  holdDeck = false;
  private focusNow = 0;
  private fanHalf = 0.04;
  private fanR = 0.165;
  /** Tient son jeu à deux mains. */
  private readonly pair: boolean;
  private fidget = 4 + Math.random() * 9;
  private swap: { t: number; from: number } | null = null;
  private gazeTimer = 0;
  private gaze: 'attention' | 'cards' | 'wander' = 'attention';
  private wander = new Vector3();
  private tapTimer = Math.random() * 8;
  private raise = 0;
  private twist = 0;
  private back = 0;
  private lifted = 0;
  private pull = 0;
  private time = Math.random() * 50;

  constructor(readonly seat: number, count: number, readonly char: Character, readonly local: boolean, scene: Object3D, facing = false, base = 0) {
    const side = seatAngle(seat, count, facing);
    this.angle = base + side;
    this.radius = SEAT_R + Math.max(0, char.build.chestZ - 0.16) * 0.95;
    this.eye = char.seatedEye();
    char.tableY = TABLE.height;
    this.pair = char.member.id === 'victoria' || char.member.id === 'roxie';
    placeAtSeat(this.frame, this.angle, this.radius);
    placeAtSeat(char.root, this.angle, this.radius);
    scene.add(this.frame, char.root);
    this.frame.add(this.fan);
    this.fan.position.set(0, char.seatedChin - 0.15, char.build.chestZ + 0.17);
    if (!local && Math.sin(side) < -0.3) this.cardHand = 'L';
    this.frame.updateMatrixWorld(true);
  }

  dispose(): void {
    this.frame.removeFromParent();
    this.char.dispose();
  }

  toWorld(x: number, y: number, z: number): Vector3 {
    return this.frame.localToWorld(new Vector3(x, y, z));
  }
  headPosition(out = new Vector3()): Vector3 {
    return this.char.eyePosition(out);
  }

  /** Pose cible de l'éventail dans le repère du siège. */
  private fanPose(v: LocalHandView | null): { pos: Vector3; normal: Vector3 } {
    if (this.local && v) {
      const h = v.portrait && v.stance === 'table' ? TABLE_PORTRAIT : HOLDS[v.stance], port = v.portrait && v.stance === 'neutral';
      const p = new Vector3(h.x, this.eye.y + h.y - (port ? 0.022 : 0) + v.lift, this.eye.z + h.z - (port ? 0.015 : 0));
      // Les plus petits ne trempent pas leur jeu dans le tapis.
      p.y = Math.max(p.y, TABLE.height + 0.075);
      this.pull = v.under ? this.duck(p, h.scale, v.under) : 0;
      return { pos: p, normal: new Vector3(0, this.eye.y, this.eye.z).sub(p) };
    }
    const sway = Math.sin(this.time * 0.7) * 0.004;
    const peek = this.gaze === 'cards' ? 0.018 : 0;
    return { pos: new Vector3(0, Math.max(TABLE.height + 0.135, this.char.seatedChin - 0.155 + sway + peek), this.char.build.chestZ + 0.175), normal: new Vector3(-0.04, 0.40, -1) };
  }

  /**
   * Abaisse l'éventail sous la ligne de vue des jetons. S'il devait toucher le tapis, le joueur
   * le ramène vers lui : plus près de l'œil, il a de la place. Calcul direct, sans rétroaction.
   */
  private duck(p: Vector3, scale: number, s: NonNullable<LocalHandView['under']>): number {
    const slope = (s.eyeY - s.y) / (s.eyeR - s.r), y0 = p.y, z0 = p.z;
    let pull = 0;
    for (; ; pull += 0.01) {
      p.z = z0 - pull;
      const half = (CARD_H / 2) * scale * (1 - pull * PULL_SHRINK);
      let rise = half, back = 0;
      for (let i = 0; i < 4; i++) {
        // Haut de la carte du milieu, une fois l'éventail tourné vers les yeux.
        const line = s.eyeY - slope * (s.eyeR - (this.radius - p.z - back)) - 0.022 - 0.08 * Math.abs(p.x) - rise;
        p.y = Math.min(y0 + s.raise, line);
        const dy = this.eye.y - p.y, dz = p.z - this.eye.z, d = Math.hypot(dy, dz);
        rise = (half * dz) / d;
        back = (half * dy) / d;
      }
      if (pull >= 0.18 || p.y - rise > TABLE.height + 0.012) return pull;
    }
  }

  private layoutHand(dt: number, v: LocalHandView | null): void {
    const n = this.hand.length;
    const pose = this.fanPose(v);
    const q = cardQuat(pose.normal, UP);
    const k = 1 - Math.exp(-7 * dt);
    this.fan.position.lerp(pose.pos, k);
    this.fan.quaternion.slerp(q, k);
    this.fan.scale.setScalar(damp(this.fan.scale.x, this.local && v ? HOLDS[v.stance].scale * (1 - this.pull * PULL_SHRINK) : 1, 7, dt));
    if (n === 0) return;
    const target = new Vector3(), tq = new Quaternion();
    const kc = 1 - Math.exp(-11 * dt);
    if (this.local && v) {
      const lead = this.focus ?? this.selected;
      this.focusNow = damp(this.focusNow, lead ?? (n - 1) / 2, 12, dt);
      const open = v.portrait ? (v.stance === 'table' ? 0.62 : 0.96) : v.stance === 'hand' ? 0.80 : v.stance === 'table' ? 0.74 : 0.94;
      const avail = Math.max(0.05, Math.min(0.64, v.width * 0.95) * open - CARD_W);
      const strip = v.portrait ? 0.0215 : 0.027;
      const natural = Math.min(CARD_W * 0.66, avail / Math.max(1, n - 1));
      // Loupe : les cartes voisines de la carte consultée s'écartent.
      const w: number[] = [];
      let sum = 0;
      const strength = lead === null ? 0 : clamp((0.034 - natural) / 0.018, 0, 1.6);
      for (let i = 0; i < n - 1; i++) {
        const d = i + 0.3 - this.focusNow;
        const g = 1 + strength * Math.exp(-(d * d) / 3.2);
        w.push(g);
        sum += g;
      }
      const total = Math.max(Math.min(avail, natural * (n - 1)), strip * (n - 1));
      const xs = [0];
      for (let i = 0; i < n - 1; i++) xs.push(xs[i]! + (w[i]! / Math.max(1e-6, sum)) * total);
      const over = Math.max(0, total - avail);
      const fi = clamp(this.focusNow, 0, n - 1);
      const f0 = Math.floor(fi), f1 = Math.min(n - 1, f0 + 1);
      const at = (xs[f0]! + (xs[f1]! - xs[f0]!) * (fi - f0)) / Math.max(1e-6, total);
      const shift = -total / 2 - over * (at - 0.5);
      const R = v.portrait ? 0.62 : 0.30 + 0.62 * clamp(total / 0.42, 0, 1);
      this.fanR = R;
      this.fanHalf = Math.min(total, avail) / 2;
      for (let i = 0; i < n; i++) {
        const c = this.hand[i]!;
        const a = (xs[i]! + shift) / R;
        const sel = this.selected === i, hov = this.focus === i;
        const up = sel ? 0.034 : hov ? 0.018 : 0;
        target.set(Math.sin(a) * (R + up), Math.cos(a) * (R + up) - R, i * 0.0013);
        tq.setFromAxisAngle(Z, -a);
        c.position.lerp(target, kc);
        c.quaternion.slerp(tq, kc);
        c.scale.setScalar(damp(c.scale.x, 1, 9, dt));
        c.dim = damp(c.dim, this.illegal.has(c) ? 0.62 : 0, 10, dt);
        c.glow = damp(c.glow, sel ? 0.85 : 0, 10, dt);
        c.bend = damp(c.bend, 0.12, 8, dt);
      }
    } else {
      const R = 0.165;
      const spread = Math.min(1.35, 0.17 * (n - 1));
      this.fanR = R;
      this.fanHalf = Math.sin(spread / 2) * R;
      const moving = this.rearrange(dt, n);
      for (let i = 0; i < n; i++) {
        const c = this.hand[i]!;
        const a = n > 1 ? (i / (n - 1) - 0.5) * spread : 0;
        const out = moving && moving.i === i ? moving.k : 0;
        target.set(Math.sin(a) * (R + 0.045 * out), Math.cos(a) * (R + 0.045 * out) - R, i * 0.0011);
        tq.setFromAxisAngle(Z, -a);
        c.position.lerp(target, kc);
        c.quaternion.slerp(tq, kc);
        c.scale.setScalar(damp(c.scale.x, 1.06, 9, dt));
        c.bend = damp(c.bend, 0.25, 8, dt);
        c.dim = damp(c.dim, 0, 8, dt);
        c.glow = 0;
      }
    }
  }

  /** De temps en temps, un adversaire sort une carte de son éventail et la range ailleurs. */
  private rearrange(dt: number, n: number): { i: number; k: number } | null {
    if (!this.swap) {
      this.fidget -= dt;
      if (this.fidget > 0 || n < 3 || this.right || this.char.emoting) return null;
      this.fidget = 7 + Math.random() * 12;
      this.swap = { t: 0, from: Math.floor(Math.random() * n) };
      this.lookNow('cards', 2);
    }
    const s = this.swap;
    const before = s.t;
    s.t += dt / 1.5;
    if (before < 0.5 && s.t >= 0.5 && s.from < n) {
      // Dos identiques : seul l'ordre des objets change, aucune information n'est révélée.
      const [c] = this.hand.splice(s.from, 1);
      s.from = (s.from + 1 + Math.floor(Math.random() * (n - 1))) % n;
      this.hand.splice(s.from, 0, c!);
    }
    if (s.t >= 1 || n < 3) {
      this.swap = null;
      return null;
    }
    return { i: Math.min(n - 1, s.from), k: Math.sin(Math.PI * s.t) };
  }

  private layoutForehead(dt: number, v: LocalHandView | null): void {
    const c = this.forehead;
    if (!c) return;
    const k = 1 - Math.exp(-7.5 * dt);
    const target = new Matrix4();
    if (this.local && v) {
      // Juste au-dessus du regard : on ne voit que le dos et le bout de ses doigts.
      const d = 0.165;
      const top = Math.tan(MathUtils.degToRad(v.fov) / 2) * d;
      target.compose(new Vector3(0, top + CARD_H * (v.fov < 40 ? 0.5 : 0.15), -d), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.32).multiply(new Quaternion().setFromAxisAngle(UP, Math.PI)), new Vector3(0.66, 0.66, 0.66));
      target.premultiply(v.cameraMatrix);
    } else {
      const f = this.char.forehead(new Vector3());
      target.compose(f.add(new Vector3(0, 0.030 + CARD_H * 0.56, 0.026)), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.13), new Vector3(1.28, 1.28, 1.28));
      target.premultiply(this.char.headMatrix());
    }
    const p = new Vector3(), q = new Quaternion(), s = new Vector3();
    target.decompose(p, q, s);
    this.raise = Math.min(1, this.raise + dt * 1.6);
    const kk = this.raise >= 1 && this.local ? 1 - Math.exp(-26 * dt) : k + (1 - k) * Math.max(0, this.raise - 0.5) * 0.6;
    c.position.lerp(p, kk);
    c.quaternion.slerp(q, kk);
    c.scale.setScalar(damp(c.scale.x, this.local ? 0.66 : 1.28, 8, dt));
    c.bend = damp(c.bend, 0, 8, dt);
  }
  startForehead(c: CardProp): void {
    this.forehead = c;
    this.raise = 0;
  }

  /** Une main de chaque côté de l'éventail : doigts derrière les cartes, pouce devant. */
  /** Vue de son propre regard, une très grande main cacherait les cartes qu'elle tient : elle est ramenée à cette part. */
  private get grip(): number {
    return Math.min(1, 1.2 / this.char.build.hand);
  }
  private fanHand(side: 'L' | 'R'): HandGoal {
    const m = side === 'L' ? -1 : 1; // la gauche du porteur est du côté −x de l'éventail
    const q = this.fan.quaternion, sc = this.fan.scale.x, local = this.local, h = this.char.build.hand * (local ? this.grip : 1);
    // Point tenu : bord inférieur, vers l'extérieur quand l'éventail est large.
    const gx = Math.max(local ? 0.030 : 0.012, this.fanHalf * (local ? 0.62 : 0.55)), g = Math.asin(clamp(gx / this.fanR, -1, 1)) * m;
    const low = this.fanR - CARD_H * (local ? 0.44 : 0.60);
    const base = new Vector3(Math.sin(g) * low, Math.cos(g) * low - this.fanR, 0);
    const tilt = g - m * (local ? 0.62 : 0.72); // doigts vers le haut et l'intérieur
    const f = new Vector3(Math.sin(tilt), Math.cos(tilt), local ? -0.10 : -0.02).normalize();
    // Cartes tenues plus bas quand l'éventail rapetisse : les doigts ne le dépassent pas.
    base.addScaledVector(f, -(0.088 + (local ? 0.16 * Math.max(0, 1 - sc) : 0)) * h).add(new Vector3(m * 0.012 * h, 0, -0.026 * h));
    return {
      pos: base.multiplyScalar(sc).applyQuaternion(q).add(this.fan.position), fingers: f.applyQuaternion(q),
      dorsal: new Vector3(m * 0.12, 0, -1).applyQuaternion(q), pose: local ? 'hold' : 'fan', elbow: local ? 0.35 : 0.45,
    };
  }

  private foreheadHand(): HandGoal {
    const c = this.forehead!;
    this.char.root.updateMatrixWorld();
    const inv = this.char.root.matrixWorld.clone().invert();
    const p = c.position.clone().applyMatrix4(inv);
    const q = this.char.root.quaternion.clone().invert().multiply(c.quaternion);
    const x = new Vector3(1, 0, 0).applyQuaternion(q), y = new Vector3(0, 1, 0).applyQuaternion(q), z = new Vector3(0, 0, 1).applyQuaternion(q);
    // La face regarde dehors : vue du porteur, sa droite est du côté −x de la carte.
    const m = this.cardHand === 'L' ? -1 : 1;
    const edge = p.clone().addScaledVector(x, -m * CARD_W * 0.44 * c.scale.x).addScaledVector(y, CARD_H * (this.local ? 0.14 : -0.26));
    const f = x.clone().multiplyScalar(0.85 * m).addScaledVector(y, this.local ? -0.05 : 0.5).addScaledVector(z, this.local ? 0.1 : 0).normalize();
    const hs = this.char.build.hand;
    const pos = edge.addScaledVector(f, (this.local ? -0.13 : -0.122) * hs - (this.local ? 0 : 0.055 * (hs - 1))).addScaledVector(z, 0.020 * hs);
    return { pos, fingers: f, dorsal: z, pose: 'press', elbow: this.local ? 2.2 : 0.85 };
  }

  update(dt: number, v: LocalHandView | null): void {
    this.time += dt;
    const ch = this.char;
    if (this.seated) {
      this.layoutHand(dt, v);
      const emoting = ch.emoting;
      const front = this.forehead ? this.foreheadHand() : null;
      const cards = this.hand.length > 0;
      let L = this.left ?? (cards ? this.fanHand('L') : this.cardHand === 'L' ? front : null);
      // En observation, la main droite se pose ; certains ne tiennent leur jeu que d'une main.
      const both = this.local ? v?.stance !== 'table' : this.pair || this.hand.length > 8;
      let R = this.right ?? (cards && both ? this.fanHand('R') : this.cardHand === 'R' ? front : null);
      if (!R && !this.local && !emoting) {
        // Petits gestes de repos : tapoter la table du bout des doigts.
        this.tapTimer -= dt;
        if (this.tapTimer < -1.6) this.tapTimer = 5 + Math.random() * 9;
        const tap = this.tapTimer < 0 ? Math.max(0, Math.sin(this.tapTimer * 14)) * 0.012 : 0;
        if (tap > 0) R = goal([-Math.max(0.17, ch.build.shoulder[0] * 0.85), ch.palmOn(TABLE.height) + tap, ch.build.chestZ + 0.2], [0.35, -0.04, 0.94], [0, 1, 0.05], 'rest', 0.5);
      }
      // Corps relevé pour dégager la vue : la main libre reste posée sur le tapis.
      if (this.local && this.forehead && !L) L = goal([0.30, ch.palmOn(TABLE.height) - this.lifted + 0.004, ch.build.chestZ + 0.16], [-0.35, -0.04, 0.94], [0, 1, 0.05], 'rest', 0.5);
      ch.handScale = this.local && cards && v?.inside ? this.grip : 1;
      ch.busyHand = this.forehead ? this.cardHand : this.hand.length ? 'L' : null;
      ch.handGoals.L = L;
      ch.handGoals.R = R;
      ch.handSpeed = this.right || this.left ? 14 : this.forehead ? 12 : 8;
      ch.lean = damp(ch.lean, this.lean + (this.local ? -0.03 : 0.035), 7, dt);
      if (this.local) {
        // Carte au front : les épaules accompagnent la tête, le bras reste hors du champ.
        this.twist = damp(this.twist, this.forehead && v ? clamp(v.yaw, -1.3, 1.3) * 0.9 : 0, 12, dt);
        this.back = damp(this.back, this.forehead ? 1 : 0, 6, dt);
        this.lifted = 0.38 * this.back;
        // L'œil est dans le buste : cravate, col ou épaules passeraient devant dès qu'on baisse la tête.
        ch.subjective = !v || !v.inside ? null : this.back > 0.02 ? 'arms' : 'limbs';
        const yaw = this.angle + this.twist, r = 0.12 * this.back, R0 = this.radius;
        ch.root.rotation.y = yaw + Math.PI;
        ch.root.position.set(Math.sin(this.angle) * R0 + Math.sin(yaw) * r, this.lifted, Math.cos(this.angle) * R0 + Math.cos(yaw) * r);
        // En gros plan sur un adversaire, ses propres bras ne doivent pas gêner.
        ch.root.visible = !v || v.fov > 30;
      }
    }
    this.updateGaze(dt);
    ch.update(dt);
    this.layoutForehead(dt, v);
  }

  private updateGaze(dt: number): void {
    const ch = this.char;
    if (this.local) {
      ch.lookAt = this.attention;
      return;
    }
    if (this.gazeAt) {
      ch.lookAt = this.gazeAt;
      return;
    }
    this.gazeTimer -= dt;
    if (this.gazeTimer < 0) {
      const r = Math.random();
      this.gaze = r < 0.62 ? 'attention' : r < 0.84 && this.hand.length ? 'cards' : 'wander';
      this.gazeTimer = this.gaze === 'wander' ? 0.8 + Math.random() : 1.4 + Math.random() * 2.6;
      this.wander.set((Math.random() - 0.5) * 2.4, 0.9 + Math.random() * 0.6, 0.9 + Math.random());
      this.frame.localToWorld(this.wander);
    }
    ch.lookAt = this.gaze === 'cards' ? this.cardsAt() : this.gaze === 'wander' ? this.wander : this.attention;
  }
  /** Là où il regarde quand il baisse les yeux vers son jeu. */
  cardsAt(): Vector3 {
    return this.fan.getWorldPosition(new Vector3());
  }
  lookNow(kind: 'attention' | 'cards', seconds = 2): void {
    this.gaze = kind;
    this.gazeTimer = seconds;
  }

  /** Emplacements sur la table, dans le repère du monde. */
  tablePoint(r: number, side = 0, y: number = TABLE.height + 0.0025): Vector3 {
    const d = new Vector3(Math.sin(this.angle), 0, Math.cos(this.angle));
    // side > 0 : vers la droite du joueur.
    return new Vector3(d.x * r + d.z * side, y, d.z * r - d.x * side);
  }
}
