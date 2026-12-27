import { Bone, Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { buildModel, type BuiltModel } from './model';
import { ARM_DIR, CALF_LEN, FINGERS, FINGER_SHAPE, FORE_LEN, HAND_DORSAL, HIP_Y, THIGH_LEN, UPPER_LEN, type Side, type V3 } from './skeleton';

const { clamp, lerp, damp, smoothstep } = MathUtils;
const X = new Vector3(1, 0, 0);

const Z = new Vector3(0, 0, 1);

/** Flexion des doigts : [opposition du pouce, pouce, index 1, 2, majeur 1, 2, annulaire 1, 2, auriculaire 1, 2, écart]. */
export const HAND_POSES = {
  relaxed: [0.25, 0.25, 0.35, 0.4, 0.42, 0.45, 0.5, 0.5, 0.55, 0.5, 0.04],
  flat: [0.05, 0.05, 0.06, 0.08, 0.05, 0.08, 0.06, 0.08, 0.08, 0.1, 0.1],
  rest: [0.15, 0.2, 0.22, 0.42, 0.26, 0.46, 0.3, 0.48, 0.34, 0.45, 0.08],
  fan: [0.95, 0.25, 0.42, 0.55, 0.5, 0.6, 0.62, 0.65, 0.75, 0.7, 0.02],
  hold: [0.75, 0.35, 0.05, 0.12, 0.08, 0.14, 0.12, 0.18, 0.2, 0.25, 0.05],
  pinch: [0.95, 0.3, 0.75, 0.55, 0.72, 0.6, 0.9, 0.8, 1.0, 0.85, 0.02],
  press: [0.75, 0.15, 0.18, 0.2, 0.18, 0.22, 0.55, 0.7, 0.75, 0.8, 0.03],
  fist: [0.9, 0.8, 1.35, 1.5, 1.4, 1.5, 1.4, 1.5, 1.4, 1.5, 0],
  open: [-0.1, -0.05, -0.05, 0.02, -0.05, 0.02, -0.05, 0.02, -0.05, 0.04, 0.22],
  point: [0.9, 0.7, 0.05, 0.08, 1.35, 1.4, 1.4, 1.4, 1.4, 1.4, 0],
  deck: [0.5, 0.1, 0.5, 0.75, 0.55, 0.8, 0.6, 0.8, 0.65, 0.8, 0.03],
  thumbUp: [-0.35, -0.15, 1.35, 1.5, 1.4, 1.5, 1.4, 1.5, 1.4, 1.5, 0],
} as const satisfies Record<string, readonly number[]>;
export type HandPose = keyof typeof HAND_POSES;

/** Objectif d'une main, exprimé dans le repère du personnage. */
export interface HandGoal {
  pos: Vector3;
  /** Direction des doigts et direction du dos de la main. */
  fingers: Vector3;
  dorsal: Vector3;
  pose: HandPose;
  /** Coude écarté (1) ou contre le corps (0). */
  elbow: number;
}
export const goal = (pos: V3, fingers: V3, dorsal: V3, pose: HandPose, elbow = 0.35): HandGoal => ({
  pos: new Vector3(...pos), fingers: new Vector3(...fingers).normalize(), dorsal: new Vector3(...dorsal).normalize(), pose, elbow,
});

export interface Expression {
  smile: number;
  brow: number; // −1 froncé … +1 levé
  jaw: number;
  squint: number;
}
const NEUTRAL: Expression = { smile: 0.12, brow: 0, jaw: 0, squint: 0 };

export type Emote = 'saluer' | 'applaudir' | 'hausser' | 'reflechir' | 'victoire' | 'depite' | 'pouce';
const EMOTE_TIME: Record<Emote, number> = {
  saluer: 2.0, applaudir: 2.3, hausser: 1.7, reflechir: 3.0, victoire: 2.3, depite: 2.4, pouce: 1.8,
};
/** Mains occupées par un geste, pour ne pas lâcher ses cartes. */
export const EMOTE_HANDS: Record<Emote, Side[]> = {
  saluer: ['R'], applaudir: ['L', 'R'], hausser: ['L', 'R'], reflechir: ['R'], victoire: ['R'], depite: ['R'], pouce: ['R'],
};

const tmpM = new Matrix4();
const tmpM2 = new Matrix4();
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3();
const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion();

/** Rotation amenant le repère (x0, n0) sur (x1, n1) ; tous orthonormés. */
function frameQuat(out: Quaternion, x0: Vector3, n0: Vector3, x1: Vector3, n1: Vector3): Quaternion {
  tmpM.makeBasis(x1, n1, v4.crossVectors(x1, n1));
  tmpM2.makeBasis(x0, n0, v4.crossVectors(x0, n0)).transpose();
  return out.setFromRotationMatrix(tmpM.multiply(tmpM2));
}

interface Limb {
  a: Bone;
  b: Bone;
  end: Bone;
  la: number;
  lb: number;
  dirRest: Vector3;
  nRest: Vector3;
}

interface HandState {
  pos: Vector3;
  quat: Quaternion;
  fingers: number[];
  elbow: number;
  ready: boolean;
}

export class Character {
  readonly root = new Group();
  readonly bones: Record<string, Bone>;
  readonly id: string;
  readonly name: string;

  // Consignes posées par le reste du jeu.
  sit = 0;
  sitTarget = 0;
  /** Vitesse de marche (m/s), pour cadencer les jambes. */
  speed = 0;
  lean = 0;
  turn = 0;
  lookAt: Vector3 | null = null;
  expression: Expression = { ...NEUTRAL };
  handGoals: { L: HandGoal | null; R: HandGoal | null } = { L: null, R: null };
  /** Réactivité des mains (plus grand = plus vif). */
  handSpeed = 9;
  talking = 0;

  private readonly model: BuiltModel;
  private readonly arms: Record<Side, Limb>;
  private readonly legs: Record<Side, Limb>;
  private readonly handState: Record<Side, HandState>;
  private readonly restHand: Record<Side, { f: Vector3; d: Vector3 }>;
  private time = Math.random() * 100;
  private walkPhase = 0;
  private walkAmount = 0;
  private blink = 0;
  private nextBlink = 1 + Math.random() * 3;
  private yaw = 0;
  private pitch = 0;
  private leanNow = 0;
  private turnNow = 0;
  private roll = 0;
  private saccade = new Vector3();
  private nextSaccade = 0;
  private readonly face: Expression = { ...NEUTRAL };
  private emote: { kind: Emote; t: number } | null = null;
  private headVisible = true;

  private constructor(model: BuiltModel) {
    this.model = model;
    this.bones = model.bones;
    this.id = model.member.id;
    this.name = model.member.name;
    this.root.add(model.mesh);
    this.root.scale.setScalar(model.member.scale);
    const limb = (a: string, b: string, end: string, la: number, lb: number, d: Vector3, n: Vector3): Limb => ({
      a: this.bones[a]!, b: this.bones[b]!, end: this.bones[end]!, la, lb, dirRest: d, nRest: n,
    });
    const mk = (s: Side) => {
      const m = s === 'L' ? 1 : -1;
      const d = new Vector3(ARM_DIR[0] * m, ARM_DIR[1], 0);
      return { d, n: new Vector3().crossVectors(d, Z).normalize(), dorsal: new Vector3(HAND_DORSAL[0] * m, HAND_DORSAL[1], 0) };
    };
    const L = mk('L'), R = mk('R');
    this.arms = {
      L: limb('upperL', 'foreL', 'handL', UPPER_LEN, FORE_LEN, L.d, L.n),
      R: limb('upperR', 'foreR', 'handR', UPPER_LEN, FORE_LEN, R.d, R.n),
    };
    const down = new Vector3(0, -1, 0);
    this.legs = {
      L: limb('thighL', 'calfL', 'footL', THIGH_LEN, CALF_LEN, down, X.clone()),
      R: limb('thighR', 'calfR', 'footR', THIGH_LEN, CALF_LEN, down, X.clone()),
    };
    this.restHand = { L: { f: L.d, d: L.dorsal }, R: { f: R.d, d: R.dorsal } };
    const st = (): HandState => ({ pos: new Vector3(), quat: new Quaternion(), fingers: [...HAND_POSES.relaxed], elbow: 0.3, ready: false });
    this.handState = { L: st(), R: st() };
  }

  static async create(id: string, outfit = 0): Promise<Character> {
    return new Character(await buildModel(id, outfit));
  }

  dispose(): void {
    this.model.mesh.geometry.dispose();
    this.model.material.dispose();
    this.model.mesh.skeleton.dispose();
    this.root.removeFromParent();
  }

  set castShadow(on: boolean) {
    this.model.mesh.castShadow = on;
  }

  showHead(on: boolean): void {
    this.headVisible = on;
  }

  /** Main qui tient des cartes et ne doit pas les lâcher pendant un geste. */
  busyHand: Side | null = null;

  playEmote(kind: Emote): void {
    this.emote = { kind, t: 0 };
  }
  get emoting(): Emote | null {
    return this.emote?.kind ?? null;
  }
  setExpression(e: Partial<Expression>): void {
    Object.assign(this.expression, NEUTRAL, e);
  }
  snapHands(): void {
    this.handState.L.ready = this.handState.R.ready = false;
  }

  /** Position monde du front, pour y plaquer une carte. */
  headMatrix(): Matrix4 {
    return this.bones.head!.matrixWorld;
  }
  eyePosition(out: Vector3): Vector3 {
    return out.set(0, 0.119, 0.06).applyMatrix4(this.bones.head!.matrixWorld);
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const b = this.bones;
    this.sit = damp(this.sit, this.sitTarget, 5, dt);
    if (Math.abs(this.sit - this.sitTarget) < 0.002) this.sit = this.sitTarget;
    const sit = smoothstep(this.sit, 0, 1);

    // Marche
    const wantWalk = clamp(this.speed / 1.4, 0, 1.2);
    this.walkAmount = damp(this.walkAmount, wantWalk, 9, dt);
    this.walkPhase += dt * (2.6 + 5.2 * Math.min(1, wantWalk));
    if (this.walkAmount < 0.02) this.walkPhase = 0;
    const wa = this.walkAmount * (1 - sit);
    const ph = this.walkPhase;

    // Geste en cours : écrase temporairement les consignes de mains.
    const goals = { L: this.handGoals.L, R: this.handGoals.R };
    let headNod = 0, headTilt = 0, shrug = 0, emoteLean = 0;
    const target: Expression = { ...this.expression };
    if (this.emote) {
      const e = this.emote;
      e.t += dt;
      const T = EMOTE_TIME[e.kind];
      if (e.t >= T) this.emote = null;
      else {
        const env = smoothstep(e.t, 0, 0.25) * (1 - smoothstep(e.t, T - 0.4, T));
        const h = sit > 0.5 ? 0.98 : 1.34; // hauteur d'épaule selon la posture
        const sw = Math.sin(e.t * 13);
        const both = EMOTE_HANDS[e.kind];
        const put = (s: Side, g: HandGoal) => {
          // Vue subjective : le geste est ramené dans le champ de vision.
          if (!this.headVisible && g.pos.y > 0.9) g.pos.set(g.pos.x * 0.74, Math.min(g.pos.y, 1.24) - 0.10, g.pos.z + 0.24);
          if (!both.includes(s) || env <= 0.02) return;
          if (s !== this.busyHand) goals[s] = g;
          else if (both.length === 1) {
            // Main prise par les cartes : le geste passe à l'autre main, en miroir.
            const flip = (v: Vector3) => new Vector3(-v.x, v.y, v.z);
            goals[s === 'L' ? 'R' : 'L'] = { ...g, pos: flip(g.pos), fingers: flip(g.fingers), dorsal: flip(g.dorsal) };
          }
        };
        switch (e.kind) {
          case 'saluer':
            put('R', goal([-0.25 + 0.05 * sw, h + 0.20, 0.20], [-0.1 + 0.34 * sw, 1, 0.08], [0.05, 0.08, -1], 'open', 0.7));
            target.smile = 0.9; target.brow = 0.5; headTilt = 0.1 * env;
            break;
          case 'applaudir': {
            const c = 0.5 + 0.5 * Math.sin(e.t * 19);
            if (this.busyHand) {
              // Une main tient les cartes : l'autre applaudit contre le poignet, ou sur la table.
              const c2 = this.busyHand;
              if (c2 === 'L' && !this.headVisible) put('R', goal([-0.24, 0.745 + 0.07 * c, 0.42], [0.3, 0.12 * c, 0.95], [0, 1, 0.05], 'flat', 0.5));
              else if (c2 === 'L') put('R', goal([-0.035 - 0.075 * c, h - 0.17, 0.30], [0.45, 0.75, 0.5], [-1, 0.25, -0.1], 'flat', 0.55));
              else put('L', goal([0.17, 0.745 + 0.06 * c, 0.36], [-0.3, 0.12 * c, 0.95], [0, 1, 0.05], 'flat', 0.5));
              target.smile = 1; target.brow = 0.4; headNod = 0.04 * Math.sin(e.t * 9.5);
              break;
            }
            put('L', goal([0.048 + 0.05 * c, h - 0.05, 0.30], [-0.25, 0.75, 0.6], [1, 0.12, -0.05], 'flat', 0.6));
            put('R', goal([-0.048 - 0.05 * c, h - 0.05, 0.31], [0.25, 0.65, 0.7], [-1, 0.12, -0.05], 'flat', 0.6));
            target.smile = 1; target.brow = 0.4; headNod = 0.04 * Math.sin(e.t * 9.5);
            break;
          }
          case 'hausser':
            put('L', goal([0.31, h - 0.12, 0.17], [0.75, 0.15, 0.65], [0.1, -1, 0.15], 'open', 0.25));
            put('R', goal([-0.31, h - 0.12, 0.17], [-0.75, 0.15, 0.65], [-0.1, -1, 0.15], 'open', 0.25));
            shrug = env; target.brow = 0.9; target.smile = -0.35; headTilt = 0.16 * env;
            break;
          case 'reflechir':
            put('R', goal([-0.045, h + 0.075, 0.155], [0.55, 0.8, 0.2], [-0.45, 0.35, 0.8], 'pinch', 0.35));
            target.brow = -0.35; target.squint = 0.35; target.smile = 0; headTilt = 0.1 * env; headNod = 0.05 * env;
            break;
          case 'victoire': {
            const p = Math.abs(Math.sin(e.t * 6.5));
            put('R', goal([-0.27, h + 0.10 + 0.13 * p, 0.18], [0.12, 1, 0.05], [-0.4, 0.1, 0.9], 'fist', 0.75));
            target.smile = 1; target.brow = 0.8; target.jaw = 0.55 * env; headNod = -0.12 * env;
            break;
          }
          case 'depite':
            put('R', goal([-0.05, h + 0.23, 0.165], [0.75, 0.65, 0.05], [0.0, 0.05, 1], 'flat', 0.7));
            target.brow = -0.7; target.smile = -0.8; target.squint = 0.8; headNod = 0.26 * env; headTilt = 0.05 * Math.sin(e.t * 5) * env;
            emoteLean = 0.06 * env;
            break;
          case 'pouce':
            put('R', goal([-0.17, h - 0.02, 0.36], [0.95, 0.0, 0.35], [-0.35, -0.02, 0.94], 'thumbUp', 0.3));
            target.smile = 0.8; target.brow = 0.35; headNod = 0.07 * Math.sin(e.t * 8) * env;
            break;
        }
      }
    }

    // Bassin et buste
    const breath = Math.sin(t * 1.55) * 0.5 + 0.5;
    const bob = Math.abs(Math.sin(ph)) * 0.028 * wa;
    b.hips!.position.set(Math.sin(ph) * 0.012 * wa, lerp(HIP_Y - 0.012 - 0.018 * wa + bob, 0.505, sit), lerp(0, -0.02, sit) - 0.17 * sit * (1 - sit) * 1.4);
    b.hips!.rotation.set(-0.04 * sit, Math.sin(ph) * 0.10 * wa, Math.sin(ph) * 0.03 * wa);
    this.leanNow = damp(this.leanNow, this.lean + emoteLean, 6, dt);
    this.turnNow = damp(this.turnNow, this.turn, 5, dt);
    const rise = sit * (1 - sit) * 4;
    const sway = Math.sin(t * 0.43) * 0.012;
    const lean = this.leanNow + rise * 0.42 + 0.03 * wa;
    b.spine!.rotation.set(0.02 + lean * 0.5 + 0.02 * sit, -Math.sin(ph) * 0.09 * wa + this.turnNow * 0.3, sway - Math.sin(ph) * 0.02 * wa);
    b.chest!.rotation.set(lean * 0.45 - 0.012 * breath, -Math.sin(ph) * 0.07 * wa + this.turnNow * 0.35, sway * 0.6);
    const cs = 1 + 0.008 * breath;
    b.chest!.scale.set(1, 1, cs);

    // Regard : tête, cou et yeux se partagent l'angle.
    this.root.updateMatrixWorld(true);
    let wantYaw = 0, wantPitch = 0;
    if (this.lookAt) {
      v1.copy(this.lookAt);
      b.chest!.worldToLocal(v1);
      v1.sub(v2.set(0, 0.40, 0.03));
      wantYaw = clamp(Math.atan2(v1.x, Math.max(0.05, v1.z)), -1.25, 1.25);
      wantPitch = clamp(-Math.atan2(v1.y, Math.hypot(v1.x, v1.z)), -0.6, 0.75);
    }
    const k = 5.5;
    this.yaw = damp(this.yaw, wantYaw, k, dt);
    this.pitch = damp(this.pitch, wantPitch, k, dt);
    this.roll = damp(this.roll, headTilt, 7, dt);
    if (t > this.nextSaccade) {
      this.nextSaccade = t + 0.6 + Math.random() * 2.2;
      this.saccade.set((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.07, 0);
    }
    const idleYaw = Math.sin(t * 0.31) * 0.03, idlePitch = Math.sin(t * 0.47) * 0.015;
    b.neck!.rotation.set(this.pitch * 0.35 + headNod * 0.4 - lean * 0.35, this.yaw * 0.38 + idleYaw, this.roll * 0.4);
    b.head!.rotation.set(this.pitch * 0.45 + idlePitch + headNod - lean * 0.45 + this.talking * 0.02 * Math.sin(t * 9), this.yaw * 0.45, this.roll * 0.7);
    const ex = clamp(wantYaw - this.yaw * 0.83, -0.42, 0.42) + this.saccade.x;
    const ey = clamp(wantPitch - this.pitch * 0.8, -0.3, 0.34) + this.saccade.y;
    b.eyeL!.rotation.set(ey, ex - 0.02, 0);
    b.eyeR!.rotation.set(ey, ex + 0.02, 0);

    // Visage
    const f = this.face;
    for (const key of ['smile', 'brow', 'jaw', 'squint'] as const) f[key] = damp(f[key], target[key], 8, dt);
    this.nextBlink -= dt;
    if (this.nextBlink < 0) {
      this.blink = 1;
      this.nextBlink = 1.8 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    const lid = Math.min(1, Math.sin(Math.min(1, this.blink) * Math.PI) * 1.15);
    const lidA = lerp(-0.05 + 0.10 * f.squint - 0.12 * Math.max(0, f.brow) + ey * 0.55, 0.80, lid) + 0.07 * Math.max(0, f.smile) * 0.6;
    b.lidL!.rotation.x = b.lidR!.rotation.x = lidA;
    const low = -0.10 * lid - 0.14 * Math.max(0, f.smile) - 0.16 * f.squint + ey * 0.2;
    b.lowL!.rotation.x = b.lowR!.rotation.x = low;
    const talk = this.talking > 0 ? this.talking * (0.35 + 0.35 * Math.sin(t * 17) + 0.3 * Math.sin(t * 11.3)) : 0;
    const jaw = clamp(f.jaw + talk * 0.5, 0, 1);
    for (const s of ['L', 'R'] as Side[]) {
      const m = s === 'L' ? 1 : -1;
      const r = this.model.rest;
      const h = r.head!;
      const br = r[`brow${s}`]!, mo = r[`mouth${s}`]!;
      b[`brow${s}`]!.position.set(br[0] - h[0], br[1] - h[1] + 0.0065 * f.brow, br[2] - h[2]);
      b[`brow${s}`]!.rotation.z = m * (f.brow < 0 ? -0.30 * -f.brow : -0.05 * f.brow) * -1 * (f.brow < 0 ? -1 : 1);
      b[`mouth${s}`]!.position.set(
        mo[0] - h[0] + m * 0.0055 * Math.max(0, f.smile), mo[1] - h[1] + 0.0085 * f.smile - 0.004 * jaw, mo[2] - h[2] - 0.0035 * Math.max(0, f.smile),
      );
    }
    b.jaw!.rotation.x = 0.17 * jaw;
    b.jaw!.position.y = this.model.rest.jaw![1] - this.model.rest.head![1] - 0.003 * jaw;
    const hs = this.headVisible ? 1 : 0.0001;
    b.head!.scale.setScalar(hs);

    // Épaules
    for (const s of ['L', 'R'] as Side[]) {
      const m = s === 'L' ? 1 : -1;
      b[`clav${s}`]!.rotation.set(0, 0, m * (0.02 * breath + 0.30 * shrug));
    }

    // Bras : repos, balancement ou consigne
    b.hips!.updateMatrixWorld(true);
    for (const s of ['L', 'R'] as Side[]) {
      const m = s === 'L' ? 1 : -1;
      let g = goals[s];
      if (!g) {
        if (sit > 0.5) g = goal([m * 0.17, 0.735, 0.33], [-m * 0.35, -0.02, 0.94], [0, 1, 0.05], 'rest', 0.5);
        else {
          const sw = Math.sin(ph + (s === 'L' ? Math.PI : 0)) * 0.24 * wa;
          g = goal([m * (0.235 - 0.02 * wa), 0.815 + Math.abs(sw) * 0.18 + 0.004 * breath, 0.035 + sw], [m * 0.05, -1, 0.12 + sw * 1.3], [m, 0.05, 0], 'relaxed', 0.12);
        }
      }
      this.solveArm(s, g, dt);
    }

    // Jambes
    for (const s of ['L', 'R'] as Side[]) {
      const m = s === 'L' ? 1 : -1;
      const phase = ph + (s === 'L' ? 0 : Math.PI);
      const swing = Math.sin(phase);
      const lift = Math.max(0, Math.cos(phase));
      const fx = lerp(m * 0.092, m * 0.115, sit);
      const fy = lerp(0.070 + lift * 0.10 * wa, 0.072, sit);
      const fz = lerp(-0.012 + swing * 0.27 * wa, 0.36, sit);
      v1.set(fx, fy, fz);
      this.root.localToWorld(v1);
      const toe = (1 - sit) * wa * (lift * 0.25 - Math.max(0, -swing) * 0.55 * (1 - lift));
      this.solveLeg(s, v1, -toe);
    }
  }

  private solveArm(side: Side, g: HandGoal, dt: number): void {
    const st = this.handState[side];
    const m = side === 'L' ? 1 : -1;
    // Lissage dans le repère du personnage.
    const f = v1.copy(g.fingers).normalize();
    const d = v2.copy(g.dorsal).addScaledVector(f, -g.dorsal.dot(f)).normalize();
    const rest = this.restHand[side];
    frameQuat(q1, rest.f, rest.d, f, d);
    if (!st.ready) {
      st.pos.copy(g.pos);
      st.quat.copy(q1);
      st.ready = true;
    } else {
      const a = 1 - Math.exp(-this.handSpeed * dt);
      st.pos.lerp(g.pos, a);
      st.quat.slerp(q1, a);
    }
    st.elbow = damp(st.elbow, g.elbow, 7, dt);
    const pose = HAND_POSES[g.pose];
    for (let i = 0; i < pose.length; i++) st.fingers[i] = damp(st.fingers[i]!, pose[i]!, 11, dt);

    this.root.getWorldQuaternion(q2);
    const target = v1.copy(st.pos);
    this.root.localToWorld(target);
    const pole = v3.set(m * lerp(0.35, 1.0, st.elbow), lerp(-1, -0.45, st.elbow), -0.35).applyQuaternion(q2).normalize();
    const handWorld = q3.copy(q2).multiply(st.quat);
    this.solveLimb(this.arms[side], target, pole, handWorld);
    this.poseFingers(side, st.fingers);
  }

  private solveLeg(side: Side, target: Vector3, toe: number): void {
    this.root.getWorldQuaternion(q2);
    const pole = v3.set(side === 'L' ? 0.12 : -0.12, 0.05, 1).applyQuaternion(q2).normalize();
    const footWorld = q3.copy(q2).multiply(q1.setFromAxisAngle(X, toe));
    this.solveLimb(this.legs[side], target, pole, footWorld);
  }

  private solveLimb(l: Limb, target: Vector3, pole: Vector3, endWorld: Quaternion): void {
    const scale = this.root.scale.x;
    const la = l.la * scale, lb = l.lb * scale;
    const S = new Vector3().setFromMatrixPosition(l.a.matrixWorld);
    const to = target.clone().sub(S);
    const dist = clamp(to.length(), Math.abs(la - lb) + 0.02, (la + lb) * 0.9985);
    const dir = to.normalize();
    const cosA = clamp((la * la + dist * dist - lb * lb) / (2 * la * dist), -1, 1);
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const E = S.clone().addScaledVector(dir, cosA * la).addScaledVector(side, Math.sqrt(1 - cosA * cosA) * la);
    const W = S.clone().addScaledVector(dir, dist);
    const dU = E.clone().sub(S).normalize();
    const dF = W.clone().sub(E).normalize();
    const n = new Vector3().crossVectors(side.clone().negate(), dir).negate();
    // Normale du plan de flexion : même convention qu'au repos (haut × bas du membre).
    n.crossVectors(dU, dF);
    if (n.lengthSq() < 1e-6) n.crossVectors(dir, side).negate();
    n.normalize();
    const upperW = frameQuat(new Quaternion(), l.dirRest, l.nRest, dU, n);
    const foreW = frameQuat(new Quaternion(), l.dirRest, l.nRest, dF, n);
    const isArm = l.end.name.startsWith('hand');
    if (isArm) {
      // Répartit la torsion du poignet le long de l'avant-bras.
      const rel = foreW.clone().invert().multiply(endWorld);
      const proj = rel.x * l.dirRest.x + rel.y * l.dirRest.y + rel.z * l.dirRest.z;
      const tw = new Quaternion(l.dirRest.x * proj, l.dirRest.y * proj, l.dirRest.z * proj, rel.w).normalize();
      if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
      foreW.multiply(new Quaternion().slerp(tw, 0.6));
    }
    const pq = new Quaternion();
    l.a.parent!.getWorldQuaternion(pq);
    l.a.quaternion.copy(pq.invert()).multiply(upperW);
    l.b.quaternion.copy(upperW).invert().multiply(foreW);
    l.end.quaternion.copy(foreW).invert().multiply(endWorld);
    l.a.updateMatrixWorld(true);
  }

  private poseFingers(side: Side, c: number[]): void {
    const m = side === 'L' ? 1 : -1;
    // Axes du repère de la main dans celui du corps (pseudo-vecteurs en miroir à droite).
    const ax = (p: V3, out: Vector3) => out.set(
      ARM_DIR[0] * p[0] + HAND_DORSAL[0] * p[1], ARM_DIR[1] * p[0] + HAND_DORSAL[1] * p[1], p[2],
    ).set(out.x, out.y * m, out.z * m);
    const flex = ax([0, 0, -1], new Vector3());
    const spreadAxis = ax([0, 1, 0], new Vector3());
    FINGERS.forEach((f, i) => {
      const b1 = this.bones[`${f}1${side}`]!, b2 = this.bones[`${f}2${side}`]!;
      if (f === 'thumb') {
        const opp = ax([1, 0, 0], v1).normalize();
        b1.quaternion.setFromAxisAngle(opp, c[0]!).multiply(q1.setFromAxisAngle(ax([0.2, 0.75, -0.3], v2).normalize(), c[1]! * 0.8));
        const td = FINGER_SHAPE.thumb.dir;
        const bend = ax([td[1] * -0.3 - td[2] * -1, td[2] * 0.4 - td[0] * -0.3, td[0] * -1 - td[1] * 0.4], v2).normalize();
        b2.quaternion.setFromAxisAngle(bend, c[1]!);
      } else {
        const spread = (2 - i + 0.4) * c[10]! * 0.9;
        b1.quaternion.setFromAxisAngle(spreadAxis, -spread).multiply(q1.setFromAxisAngle(flex, c[i * 2]!));
        b2.quaternion.setFromAxisAngle(flex, c[i * 2 + 1]!);
      }
    });
  }
}

