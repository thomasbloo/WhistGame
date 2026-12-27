import { MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { CARD_H, CARD_W, type CardProp } from './cards/cards';
import { Character, goal, type HandGoal } from './characters/character';
import { SEAT_R, placeAtSeat, seatAngle } from './world/world';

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
  cameraMatrix: Matrix4;
  fov: number;
}

/** Un joueur attablé : son corps, son éventail, sa carte au front et ses plis. */
export class SeatActor {
  readonly frame = new Object3D();
  readonly fan = new Object3D();
  readonly angle: number;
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
  holdDeck = false;
  private focusNow = 0;
  private gazeTimer = 0;
  private gaze: 'attention' | 'cards' | 'wander' = 'attention';
  private wander = new Vector3();
  private tapTimer = Math.random() * 8;
  private raise = 0;
  private twist = 0;
  private back = 0;
  private time = Math.random() * 50;

  constructor(readonly seat: number, count: number, readonly char: Character, readonly local: boolean, scene: Object3D) {
    this.angle = seatAngle(seat, count);
    placeAtSeat(this.frame, this.angle, SEAT_R);
    placeAtSeat(char.root, this.angle, SEAT_R);
    scene.add(this.frame, char.root);
    this.frame.add(this.fan);
    this.fan.position.set(0.05, 0.92, 0.27);
    if (!local && Math.sin(this.angle) < -0.3) this.cardHand = 'L';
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
      const p = v.stance === 'hand' ? new Vector3(0, 0.985, 0.335)
        : v.stance === 'table' ? new Vector3(0, 0.80, 0.24)
          : new Vector3(0, v.portrait ? 0.895 : 0.918, v.portrait ? 0.31 : 0.325);
      p.y += v.lift;
      return { pos: p, normal: new Vector3(0, 1.235, 0.015).sub(p) };
    }
    const sway = Math.sin(this.time * 0.7) * 0.004;
    return { pos: new Vector3(0.045, 0.905 + sway, 0.265), normal: new Vector3(-0.10, 0.42, -1) };
  }

  private layoutHand(dt: number, v: LocalHandView | null): void {
    const n = this.hand.length;
    const pose = this.fanPose(v);
    const q = cardQuat(pose.normal, UP);
    const k = 1 - Math.exp(-7 * dt);
    this.fan.position.lerp(pose.pos, k);
    this.fan.quaternion.slerp(q, k);
    if (n === 0) return;
    const target = new Vector3(), tq = new Quaternion();
    const kc = 1 - Math.exp(-11 * dt);
    if (this.local && v) {
      const lead = this.focus ?? this.selected;
      this.focusNow = damp(this.focusNow, lead ?? (n - 1) / 2, 12, dt);
      const open = v.stance === 'hand' ? 1 : 0.94;
      const avail = Math.max(0.05, Math.min(0.66, v.width * 0.95) * open - CARD_W);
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
      const R = v.portrait ? 0.62 : 0.95;
      for (let i = 0; i < n; i++) {
        const c = this.hand[i]!;
        const a = (xs[i]! + shift) / R;
        const sel = this.selected === i, hov = this.focus === i;
        const up = sel ? 0.034 : hov ? 0.018 : 0;
        target.set(Math.sin(a) * (R + up), Math.cos(a) * (R + up) - R, i * 0.0013 + (sel ? 0.002 : 0));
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
      for (let i = 0; i < n; i++) {
        const c = this.hand[i]!;
        const a = n > 1 ? (i / (n - 1) - 0.5) * spread : 0;
        target.set(Math.sin(a) * R, Math.cos(a) * R - R, i * 0.0011);
        tq.setFromAxisAngle(Z, -a);
        c.position.lerp(target, kc);
        c.quaternion.slerp(tq, kc);
        c.scale.setScalar(damp(c.scale.x, 0.92, 9, dt));
        c.bend = damp(c.bend, 0.25, 8, dt);
        c.dim = damp(c.dim, 0, 8, dt);
        c.glow = 0;
      }
    }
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
      const lift = this.char.id === 'hugo' ? 0.004 : 0;
      target.compose(new Vector3(0, 0.223 + lift, 0.128 + lift * 6), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.13), new Vector3(1.12, 1.12, 1.12));
      target.premultiply(this.char.headMatrix());
    }
    const p = new Vector3(), q = new Quaternion(), s = new Vector3();
    target.decompose(p, q, s);
    this.raise = Math.min(1, this.raise + dt * 1.6);
    const kk = this.raise >= 1 && this.local ? 1 - Math.exp(-26 * dt) : k + (1 - k) * Math.max(0, this.raise - 0.5) * 0.6;
    c.position.lerp(p, kk);
    c.quaternion.slerp(q, kk);
    c.scale.setScalar(damp(c.scale.x, this.local ? 0.66 : 1.12, 8, dt));
    c.bend = damp(c.bend, 0, 8, dt);
  }
  startForehead(c: CardProp): void {
    this.forehead = c;
    this.raise = 0;
  }

  /** Place les doigts sous l'éventail, paume derrière les cartes. */
  private fanHand(): HandGoal {
    const q = this.fan.quaternion;
    const x = new Vector3(1, 0, 0).applyQuaternion(q), y = new Vector3(0, 1, 0).applyQuaternion(q), z = new Vector3(0, 0, 1).applyQuaternion(q);
    // Vue subjective : les doigts passent derrière les cartes, seul le pouce reste devant.
    const f = this.local ? x.clone().multiplyScalar(0.5).addScaledVector(y, 0.86).addScaledVector(z, -0.12).normalize() : x.clone().multiplyScalar(0.62).addScaledVector(y, 0.78);
    const grip = this.fan.position.clone().addScaledVector(y, -CARD_H * (this.local ? 0.60 : 0.40)).addScaledVector(x, this.local ? 0.03 : 0);
    const pos = grip.addScaledVector(f, -0.082).addScaledVector(z, this.local ? -0.034 : -0.018).divideScalar(this.char.root.scale.x);
    return { pos, fingers: f, dorsal: z.clone().negate(), pose: this.local ? 'hold' : 'fan', elbow: this.local ? 0.25 : 0.4 };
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
    const edge = p.clone().addScaledVector(x, -m * CARD_W * 0.44 * c.scale.x).addScaledVector(y, CARD_H * (this.local ? 0.14 : -0.10));
    const f = x.clone().multiplyScalar(0.85 * m).addScaledVector(y, this.local ? -0.05 : 0.5).addScaledVector(z, this.local ? 0.1 : 0).normalize();
    const pos = edge.addScaledVector(f, this.local ? -0.15 : -0.142).addScaledVector(z, 0.022);
    return { pos, fingers: f, dorsal: z, pose: 'press', elbow: this.local ? 2.8 : 0.85 };
  }

  update(dt: number, v: LocalHandView | null): void {
    this.time += dt;
    const ch = this.char;
    if (this.seated) {
      this.layoutHand(dt, v);
      const emoting = ch.emoting;
      const front = this.forehead ? this.foreheadHand() : null;
      const L = this.left ?? (this.hand.length > 0 ? this.fanHand() : this.cardHand === 'L' ? front : null);
      let R = this.right;
      if (!R && this.cardHand === 'R') R = front;
      if (!R && !this.local && !emoting) {
        // Petits gestes de repos : tapoter la table, ajuster une carte.
        this.tapTimer -= dt;
        if (this.tapTimer < -1.6) this.tapTimer = 5 + Math.random() * 9;
        const tap = this.tapTimer < 0 ? Math.max(0, Math.sin(this.tapTimer * 14)) * 0.012 : 0;
        R = goal([-0.175, 0.742 + tap, 0.35], [0.45, -0.06, 0.9], [0.05, 1, 0.05], 'rest', 0.5);
      }
      if (!R && this.local) R = goal([-0.255, 0.742, 0.37], [0.35, -0.05, 0.94], [0.05, 1, 0.05], 'rest', 0.55);
      ch.busyHand = this.forehead ? this.cardHand : this.hand.length ? 'L' : null;
      ch.handGoals.L = L;
      ch.handGoals.R = R;
      ch.handSpeed = this.right || this.left ? 14 : this.forehead ? 12 : 8;
      ch.lean = damp(ch.lean, this.lean + (this.local ? -0.03 : 0.035), 7, dt);
      if (this.local) {
        // Carte au front : les épaules accompagnent la tête, le bras reste hors du champ.
        this.twist = damp(this.twist, this.forehead && v ? clamp(v.yaw, -1.3, 1.3) * 0.9 : 0, 12, dt);
        this.back = damp(this.back, this.forehead ? 1 : 0, 6, dt);
        const yaw = this.angle + this.twist, r = 0.15 * this.back;
        ch.root.rotation.y = yaw + Math.PI;
        ch.root.position.set(Math.sin(this.angle) * SEAT_R + Math.sin(yaw) * r, 0.05 * this.back, Math.cos(this.angle) * SEAT_R + Math.cos(yaw) * r);
        // En gros plan sur un adversaire, ses propres bras ne doivent pas gêner.
        ch.root.visible = !v || v.fov > 34;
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
    this.gazeTimer -= dt;
    if (this.gazeTimer < 0) {
      const r = Math.random();
      this.gaze = r < 0.62 ? 'attention' : r < 0.84 && this.hand.length ? 'cards' : 'wander';
      this.gazeTimer = this.gaze === 'wander' ? 0.8 + Math.random() : 1.4 + Math.random() * 2.6;
      this.wander.set((Math.random() - 0.5) * 2.4, 0.9 + Math.random() * 0.6, 0.9 + Math.random());
      this.frame.localToWorld(this.wander);
    }
    ch.lookAt = this.gaze === 'cards' ? this.fan.getWorldPosition(new Vector3()) : this.gaze === 'wander' ? this.wander : this.attention;
  }
  lookNow(kind: 'attention' | 'cards', seconds = 2): void {
    this.gaze = kind;
    this.gazeTimer = seconds;
  }

  /** Emplacements sur la table, dans le repère du monde. */
  tablePoint(r: number, side = 0, y = 0.7225): Vector3 {
    const d = new Vector3(Math.sin(this.angle), 0, Math.cos(this.angle));
    // side > 0 : vers la droite du joueur.
    return new Vector3(d.x * r + d.z * side, y, d.z * r - d.x * side);
  }
}
