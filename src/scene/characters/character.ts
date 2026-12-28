import { Bone, Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { buildModel, type BuiltModel } from './model';
import { EMOTE_HANDS, EMOTE_TIME, type Emote } from './emotes';
import { ARM_DIR, FINGERS, FINGER_SHAPE, HAND_DORSAL, type Side, type V3 } from './skeleton';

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
  two: [0.95, 0.75, 0.05, 0.08, 0.05, 0.08, 1.4, 1.5, 1.4, 1.5, 0.12],
  gun: [-0.3, -0.1, 0.02, 0.05, 1.35, 1.45, 1.4, 1.5, 1.4, 1.5, 0],
  wrap: [1.0, 0.45, 0.85, 0.75, 0.9, 0.8, 0.95, 0.85, 1.0, 0.9, 0.02],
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
  /** Œil droit fermé. */
  wink: number;
  /** Sourcil gauche relevé seul. */
  arch: number;
  /** Sourire en coin : relève surtout la commissure gauche. */
  skew: number;
}
const NEUTRAL: Expression = { smile: 0, brow: 0, jaw: 0, squint: 0, wink: 0, arch: 0, skew: 0 };
const FACE_KEYS = Object.keys(NEUTRAL) as (keyof Expression)[];

export { EMOTE_HANDS, type Emote } from './emotes';
/** Réactions de chacun au gain ou à la perte d'un pli, d'une donne. */
const REACTIONS: Record<string, { win: Emote[]; lose: Emote[] }> = {
  bruno: { win: ['biceps', 'victoire'], lose: ['tapoter', 'depite'] },
  victoria: { win: ['sourcil', 'saluer'], lose: ['reflechir', 'hausser'] },
  marcel: { win: ['moustache', 'pouce'], lose: ['tapoter', 'hausser'] },
  roxie: { win: ['victoire', 'clin'], lose: ['hausser', 'depite'] },
  tony: { win: ['rire', 'lunettes'], lose: ['depite', 'rire'] },
};
/** Hauteur d'assise des hanches, chaise du casino. */
export const SEATED_HIP = 0.535;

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

/** Mesures utiles aux gestes, tirées de la morphologie. */
interface Metrics {
  sx: number;
  shoulder: number;
  seatedShoulder: number;
  reach: number;
  chin: number;
  headZ: number;
  hand: number;
  leg: number;
  chestZ: number;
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
  /** Hauteur du plateau devant lui quand il est assis ; 0 = pas de table. */
  tableY = 0.76;
  handGoals: { L: HandGoal | null; R: HandGoal | null } = { L: null, R: null };
  /** Réactivité des mains (plus grand = plus vif). */
  handSpeed = 9;
  /** Taille des mains, 1 = celle du personnage. */
  handScale = 1;
  talking = 0;

  private readonly model: BuiltModel;
  private readonly arms: Record<Side, Limb>;
  private readonly legs: Record<Side, Limb>;
  private readonly handState: Record<Side, HandState>;
  private readonly restHand: Record<Side, { f: Vector3; d: Vector3 }>;
  private readonly m: Metrics;
  /** Balancement des boucles d'oreilles et de la queue-de-cheval : angle et vitesse. */
  private readonly swing = { x: 0, vx: 0, z: 0, vz: 0, yaw: 0, pitch: 0, rx: 0, rz: 0 };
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
    const bd = model.build, rest = model.rest;
    this.m = {
      sx: bd.shoulder[0], shoulder: bd.shoulder[1], seatedShoulder: bd.shoulder[1] - bd.hipY + SEATED_HIP, reach: bd.upper + bd.fore,
      chin: bd.chinY - bd.shoulder[1], headZ: bd.headZ, hand: bd.hand, leg: bd.thigh + bd.calf, chestZ: bd.chestZ,
    };
    void rest;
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
      L: limb('upperL', 'foreL', 'handL', bd.upper, bd.fore, L.d, L.n),
      R: limb('upperR', 'foreR', 'handR', bd.upper, bd.fore, R.d, R.n),
    };
    const down = new Vector3(0, -1, 0);
    this.legs = {
      L: limb('thighL', 'calfL', 'footL', bd.thigh, bd.calf, down, X.clone()),
      R: limb('thighR', 'calfR', 'footR', bd.thigh, bd.calf, down, X.clone()),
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

  /** Apport des appliques murales, de 0 (sous le lustre) à 0,5 environ (au bord de la salle). */
  set ambient(v: number) {
    (this.model.material.userData.ambient as { value: number }).value = v;
  }
  /** Vue subjective : 'arms' ne garde que les avant-bras et les mains, 'limbs' y ajoute les jambes. */
  set subjective(part: 'arms' | 'limbs' | null) {
    (this.model.material.userData.armsOnly as { value: number }).value = part === 'arms' ? 1 : part === 'limbs' ? 2 : 0;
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
    Object.assign(this.expression, NEUTRAL, this.model.member.rest, e);
  }
  get member(): BuiltModel['member'] {
    return this.model.member;
  }
  get build(): BuiltModel['build'] {
    return this.model.build;
  }
  /** Œil d'un joueur assis, dans le repère du siège : hauteur et avancée réelles du personnage. */
  seatedEye(): { y: number; z: number } {
    const { face, build } = this.model;
    return { y: build.chinY + face.eye[1] - build.hipY + SEATED_HIP, z: build.headZ + face.eye[2] };
  }
  /** Bas du menton, assis. */
  get seatedChin(): number {
    return this.model.build.chinY - this.model.build.hipY + SEATED_HIP;
  }
  /** Hauteur du poignet, main posée à plat sur un plateau. */
  palmOn(y: number): number {
    return y + 0.024 * this.m.hand;
  }
  /** Réaction propre à son caractère. */
  react(kind: 'win' | 'lose'): Emote {
    const list = REACTIONS[this.id]?.[kind] ?? (kind === 'win' ? ['victoire', 'pouce'] : ['depite', 'hausser']);
    const e = list[Math.random() < 0.7 ? 0 : 1] as Emote;
    this.playEmote(e);
    return e;
  }
  snapHands(): void {
    this.handState.L.ready = this.handState.R.ready = false;
  }

  /** Point du front, au-dessus des sourcils, dans le repère de la tête. */
  forehead(out: Vector3): Vector3 {
    const { face, build, rest } = this.model, h = rest.head!;
    return out.set(0, face.brow[1] + build.chinY - h[1], face.brow[2] + build.headZ - h[2]);
  }
  /** Tête en position monde. */
  headMatrix(): Matrix4 {
    return this.bones.head!.matrixWorld;
  }
  eyePosition(out: Vector3): Vector3 {
    const { face, build, rest } = this.model, h = rest.head!;
    return out.set(0, face.eye[1] + build.chinY - h[1], face.eye[2] + build.headZ - h[2] + face.eyeR).applyMatrix4(this.bones.head!.matrixWorld);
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
    let headNod = 0, headTilt = 0, shrug = 0, emoteLean = 0, groove = 0;
    const target: Expression = { ...this.expression };
    if (this.emote) {
      const e = this.emote;
      e.t += dt;
      const T = EMOTE_TIME[e.kind];
      if (e.t >= T) this.emote = null;
      else {
        const env = smoothstep(e.t, 0, 0.25) * (1 - smoothstep(e.t, T - 0.4, T));
        const M = this.m;
        const h = sit > 0.5 ? M.seatedShoulder : M.shoulder; // hauteur d'épaule selon la posture
        const chin = h + M.chin, hz = M.headZ, k = M.reach / 0.52, w = M.sx, front = Math.max(0.24 * k, M.chestZ + 0.10);
        const onTable = sit > 0.5 && this.tableY > 0;
        const sw = Math.sin(e.t * 13);
        const both = EMOTE_HANDS[e.kind];
        const put = (s: Side, g: HandGoal) => {
          // Vue subjective : le geste est ramené dans le champ de vision.
          if (!this.headVisible && g.pos.y > h - 0.05) g.pos.set(g.pos.x * 0.8, Math.min(g.pos.y, h + 0.22) - 0.10, g.pos.z + 0.20);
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
            put('R', goal([-w - 0.10 * k + 0.05 * sw, h + 0.20 * k, 0.20 * k], [-0.1 + 0.34 * sw, 1, 0.08], [0.05, 0.08, -1], 'open', 0.7));
            target.smile = 0.9; target.brow = 0.5; headTilt = 0.1 * env;
            break;
          case 'applaudir':
          case 'sourcil': {
            // Victoria applaudit lentement, un sourcil levé ; les autres de bon cœur.
            const slow = e.kind === 'sourcil';
            const c = slow ? Math.pow(0.5 + 0.5 * Math.cos(e.t * 5.6), 0.7) : 0.5 + 0.5 * Math.sin(e.t * 19);
            const gap = 0.022 * M.hand;
            if (slow) { target.arch = 1.6; target.smile = 0.35; target.skew = 1; target.squint = 0.45; headTilt = -0.10 * env; headNod = -0.05 * env; }
            else { target.smile = 1; target.brow = 0.4; headNod = 0.04 * Math.sin(e.t * 9.5); }
            if (this.busyHand) {
              // Une main tient les cartes : l'autre applaudit du plat de la main sur la table.
              const s2 = this.busyHand === 'L' ? 'R' : 'L', d = s2 === 'L' ? 1 : -1;
              put(s2, goal([d * (w + 0.06), this.palmOn(this.tableY || 0.76) + 0.075 * c, front + 0.12], [-d * 0.3, 0.12 * c, 0.95], [0, 1, 0.05], 'flat', 0.5));
              break;
            }
            put('L', goal([gap + 0.07 * c, h - 0.06 * k, front + 0.02], [-0.18, 0.75, 0.6], [1, 0.12, -0.05], 'flat', 0.6));
            put('R', goal([-gap - 0.07 * c, h - 0.06 * k, front + 0.03], [0.18, 0.65, 0.7], [-1, 0.12, -0.05], 'flat', 0.6));
            break;
          }
          case 'hausser':
            put('L', goal([w + 0.17 * k, h - 0.14 * k, 0.17 * k + 0.03], [0.75, 0.15, 0.65], [0.1, -1, 0.15], 'open', 0.25));
            put('R', goal([-w - 0.17 * k, h - 0.14 * k, 0.17 * k + 0.03], [-0.75, 0.15, 0.65], [-0.1, -1, 0.15], 'open', 0.25));
            shrug = env; target.brow = 0.9; target.smile = -0.35; headTilt = 0.16 * env;
            break;
          case 'reflechir':
            put('R', goal([-0.05 * M.hand, chin - 0.085 * M.hand, hz + 0.135 + 0.03 * M.hand], [0.45, 0.85, -0.05], [-0.45, 0.25, 0.85], 'pinch', 0.35));
            target.brow = -0.35; target.squint = 0.35; target.smile = 0; headTilt = 0.1 * env; headNod = 0.05 * env;
            break;
          case 'victoire': {
            const p = Math.abs(Math.sin(e.t * 6.5));
            put('R', goal([-w - 0.12 * k, h + (0.12 + 0.12 * p) * k, 0.18 * k], [0.12, 1, 0.05], [-0.4, 0.1, 0.9], 'fist', 0.75));
            target.smile = 1; target.brow = 0.8; target.jaw = 0.55 * env; headNod = -0.12 * env;
            break;
          }
          case 'depite':
            put('R', goal([-0.06 - 0.03 * M.hand, chin + 0.12, hz + 0.155 + 0.02 * M.hand], [0.62, 0.78, -0.05], [-0.1, 0.05, 1], 'flat', 0.7));
            target.brow = -0.7; target.smile = -0.8; target.squint = 0.8; headNod = 0.22 * env; headTilt = 0.05 * Math.sin(e.t * 5) * env;
            emoteLean = 0.06 * env;
            break;
          case 'pouce':
            put('R', goal([-w * 0.75, h - 0.04, front + 0.10], [0.95, 0.0, 0.35], [-0.35, -0.02, 0.94], 'thumbUp', 0.3));
            target.smile = 0.8; target.brow = 0.35; headNod = 0.07 * Math.sin(e.t * 8) * env;
            break;
          case 'rire': {
            const p = Math.sin(e.t * 15);
            put('R', goal([-0.05, h - 0.26 * k, M.chestZ + 0.05 + 0.03 * M.hand], [0.9, 0.05, 0.1], [0, 0.05, 1], 'flat', 0.6));
            target.smile = 1; target.jaw = (0.75 + 0.25 * p) * env; target.brow = 0.6; target.squint = 0.7; headNod = (-0.20 + 0.05 * p) * env; shrug = 0.18 * env * (0.5 + 0.5 * p);
            emoteLean = -0.05 * env;
            break;
          }
          case 'tapoter': {
            const p = Math.max(0, Math.sin(e.t * 15));
            const y = onTable ? this.palmOn(this.tableY) + 0.008 : h - 0.36 * k;
            put('R', goal([-w * 0.8, y + 0.05 * p * p, front + 0.10], [0.25, onTable ? -0.12 : 0, 0.95], [-0.05, 1, 0.1], this.id === 'bruno' ? 'fist' : 'rest', 0.5));
            target.brow = -1; target.smile = -0.7; target.squint = 0.4; headNod = 0.06 * env;
            break;
          }
          case 'jeton': {
            // Pousse un jeton d'annonce vers le centre de la table.
            const p = smoothstep(e.t, 0.35, 0.75), up = Math.sin(Math.PI * clamp(e.t / 0.75, 0, 1)) * 0.06;
            put('R', goal([-w * 0.55, this.palmOn(this.tableY || 0.76) + 0.02 + up, lerp(front, front + 0.17, p)], [0.25, -0.30, 0.92], [0, 0.95, 0.3], p < 0.9 ? 'press' : 'open', 0.5));
            emoteLean = 0.08 * env;
            break;
          }
          case 'oeil': {
            // Deux doigts vers ses propres yeux, puis vers l'adversaire.
            const p = smoothstep(e.t, 0.95, 1.25);
            put('R', goal(
              [lerp(-0.10 - 0.02 * M.hand, -w * 0.7, p), lerp(chin + 0.03, h + 0.02 * k, p), lerp(hz + 0.20 + 0.04 * M.hand, front + 0.20 * k, p)],
              [lerp(0.35, 0.15, p), lerp(0.62, 0.10, p), lerp(-0.70, 1, p)], [lerp(-0.35, -0.1, p), lerp(0.55, 1, p), lerp(0.75, -0.1, p)], 'two', 0.6));
            target.squint = 0.95; target.brow = -0.6; target.arch = 0.9; target.smile = 0.1; headNod = 0.05 * env; emoteLean = 0.07 * env * p;
            break;
          }
          case 'chut':
            put('R', goal([-0.035 - 0.02 * M.hand, chin - 0.075 * M.hand + 0.01, hz + 0.150 + 0.025 * M.hand], [0.12, 1, -0.02], [-0.85, 0.05, 0.5], 'point', 0.45));
            target.smile = 0.15; target.brow = 0.55; target.squint = 0.25; target.skew = 0.5; headTilt = 0.09 * env; headNod = 0.04 * env;
            break;
          case 'bailler': {
            const p = smoothstep(e.t, 0.3, 1.0) * (1 - smoothstep(e.t, 1.9, 2.5));
            put('R', goal([-0.04 - 0.03 * M.hand, chin - 0.02 * M.hand + 0.01, hz + 0.175 + 0.03 * M.hand], [0.70, 0.70, -0.10], [-0.05, 0.10, 1], 'flat', 0.75));
            target.jaw = p; target.squint = p; target.brow = 0.5 * p; target.smile = -0.2; headNod = -0.16 * p; headTilt = -0.07 * env; shrug = 0.35 * p;
            break;
          }
          case 'danser': {
            // Épaules et poings en cadence, sur le tempo du salon.
            const p = Math.sin(e.t * 7.4), q = Math.sin(e.t * 7.4 + Math.PI);
            put('L', goal([w + 0.05 * k, h - (0.16 - 0.07 * p) * k, front + 0.03 * p], [-0.15, 0.55, 0.85], [0.8, 0.45, -0.2], 'fist', 0.75));
            put('R', goal([-w - 0.05 * k, h - (0.16 - 0.07 * q) * k, front + 0.03 * q], [0.15, 0.55, 0.85], [-0.8, 0.45, -0.2], 'fist', 0.75));
            target.smile = 1; target.brow = 0.35; target.squint = 0.3; headTilt = 0.15 * p * env; headNod = 0.06 * Math.sin(e.t * 14.8) * env; groove = p * env;
            break;
          }
          case 'biceps': {
            const p = 0.5 + 0.5 * Math.sin(e.t * 7), pump = 1 - 0.10 * p;
            const g = (d: number) => goal([d * (w + 0.20 * k * pump), h + 0.27 * k * pump, 0.06 * k], [-d * 0.55, 0.75, 0.1], [d * 0.8, 0.5, -0.2], 'fist', 1.25);
            put('L', g(1));
            put('R', g(-1));
            target.smile = 0.9; target.skew = 0.6; target.arch = 1; target.squint = 0.4; headTilt = 0.12 * Math.sin(e.t * 2.4) * env; headNod = -0.10 * env;
            break;
          }
          case 'moustache': {
            const p = 0.5 - 0.5 * Math.cos(e.t * 6.2);
            put('R', goal([-0.13 - 0.075 * p - 0.02 * M.hand, chin + 0.02 + 0.03 * p, hz + 0.14 - 0.02 * p + 0.03 * M.hand], [0.55, 0.62, -0.42], [-0.45, 0.45, 0.75], 'pinch', 0.55));
            target.squint = 0.75; target.brow = -0.45; target.arch = 1.1; headTilt = 0.07 * env;
            break;
          }
          case 'clin': {
            put('R', goal([-w - 0.02, h - 0.02 * k, front + 0.16 * k], [0.18, 0.12, 1], [-0.95, 0.25, 0.15], 'gun', 0.45));
            target.wink = smoothstep(e.t, 0.35, 0.5) * (1 - smoothstep(e.t, 1.35, 1.55)); target.smile = 1; target.skew = 1; target.arch = 0.9; headTilt = -0.16 * env;
            break;
          }
          case 'lunettes': {
            const p = smoothstep(e.t, 0.45, 0.9);
            put('R', goal([-0.115 - 0.01 * M.hand, chin + 0.055 + 0.012 * p, hz + 0.19], [0.32, 0.72, -0.5], [-0.6, 0.35, 0.6], 'pinch', 0.7));
            target.smile = 0.9; target.brow = 0.5 * p; target.jaw = 0.25 * p; headNod = (-0.10 * p + 0.03) * env;
            break;
          }
        }
      }
    }

    // Bassin et buste
    const breath = Math.sin(t * 1.55) * 0.5 + 0.5;
    const bob = Math.abs(Math.sin(ph)) * 0.028 * wa;
    b.hips!.position.set(Math.sin(ph) * 0.012 * wa, lerp(this.model.rest.hips![1] - 0.010 - 0.016 * wa + bob, SEATED_HIP, sit), lerp(0, -0.02, sit) - 0.17 * sit * (1 - sit) * 1.4);
    b.hips!.rotation.set(-0.04 * sit, Math.sin(ph) * 0.10 * wa, Math.sin(ph) * 0.03 * wa - 0.05 * groove * (1 - sit));
    this.leanNow = damp(this.leanNow, this.lean + emoteLean, 6, dt);
    this.turnNow = damp(this.turnNow, this.turn, 5, dt);
    const rise = sit * (1 - sit) * 4;
    const sway = Math.sin(t * 0.43) * 0.012;
    const lean = this.leanNow + rise * 0.42 + 0.03 * wa;
    b.spine!.rotation.set(0.02 + lean * 0.5 + 0.02 * sit, -Math.sin(ph) * 0.09 * wa + this.turnNow * 0.3, sway - Math.sin(ph) * 0.02 * wa + 0.07 * groove);
    b.chest!.rotation.set(lean * 0.45 - 0.012 * breath, -Math.sin(ph) * 0.07 * wa + this.turnNow * 0.35, sway * 0.6);
    const cs = 1 + 0.008 * breath;
    b.chest!.scale.set(1, 1, cs);

    // Regard : tête, cou et yeux se partagent l'angle.
    this.root.updateMatrixWorld(true);
    let wantYaw = 0, wantPitch = 0;
    if (this.lookAt) {
      v1.copy(this.lookAt);
      b.chest!.worldToLocal(v1);
      {
        const r = this.model.rest, e = this.model.face.eye, bd = this.model.build;
        v1.sub(v2.set(0, bd.chinY + e[1] - r.chest![1], bd.headZ + e[2] - 0.06));
      }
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
    for (const key of FACE_KEYS) f[key] = damp(f[key], target[key], 8, dt);
    this.nextBlink -= dt;
    if (this.nextBlink < 0) {
      this.blink = 1;
      this.nextBlink = 1.8 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    const lid = Math.min(1, Math.sin(Math.min(1, this.blink) * Math.PI) * 1.15);
    const lidA = lerp(-0.05 + 0.10 * f.squint - 0.12 * Math.max(0, f.brow) + ey * 0.55, 0.80, lid) + 0.07 * Math.max(0, f.smile) * 0.6;
    b.lidL!.rotation.x = lidA;
    b.lidR!.rotation.x = lerp(lidA, 0.88, clamp(f.wink, 0, 1));
    const low = -0.10 * lid - 0.10 * Math.max(0, f.smile) - 0.16 * f.squint + ey * 0.2;
    b.lowL!.rotation.x = low;
    b.lowR!.rotation.x = lerp(low, -0.42, clamp(f.wink, 0, 1));
    const talk = this.talking > 0 ? this.talking * (0.35 + 0.35 * Math.sin(t * 17) + 0.3 * Math.sin(t * 11.3)) : 0;
    const jaw = clamp(f.jaw + talk * 0.5, 0, 1);
    const r = this.model.rest, h = r.head!;
    for (const s of ['L', 'R'] as Side[]) {
      const m = s === 'L' ? 1 : -1;
      const br = r[`brow${s}`]!, mo = r[`mouth${s}`]!;
      const own = clamp(f.brow, -1, 1) + (s === 'L' ? f.arch : -f.arch * 0.35 - f.wink * 0.5);
      b[`brow${s}`]!.position.set(br[0] - h[0], br[1] - h[1] + 0.0075 * own, br[2] - h[2]);
      b[`brow${s}`]!.rotation.z = m * (own < 0 ? 0.24 * own : 0.05 * own);
      const sm = f.smile * (s === 'L' ? 1 + 0.6 * f.skew : 1 - 0.6 * f.skew);
      b[`mouth${s}`]!.position.set(
        mo[0] - h[0] + m * 0.0055 * Math.max(0, sm), mo[1] - h[1] + 0.0085 * sm - 0.003 * jaw, mo[2] - h[2] - 0.0035 * Math.max(0, sm),
      );
    }
    // Bouche dessinée ouverte : elle se referme quand le personnage ne sourit plus.
    const face = this.model.face;
    const grin = clamp(f.smile * 1.5, 0, 1);
    const drop = face.open ? Math.atan2(face.open * 0.86, face.mouth[2] - face.jaw[2]) * (1 - Math.max(grin, jaw)) : 0;
    b.jaw!.rotation.x = (face.open ? 0.10 : 0.17) * jaw - drop;
    b.jaw!.position.y = r.jaw![1] - h[1] - 0.003 * jaw;
    const hs = this.headVisible ? 1 : 0.0001;
    b.head!.scale.setScalar(hs);

    // Boucles d'oreilles et queue-de-cheval : pendules amortis entraînés par la tête et la marche.
    const g0 = this.swing, step = Math.min(dt, 1 / 30);
    if (dt > 0) {
      const hy = this.yaw * 0.83 + this.root.rotation.y, hp = this.pitch * 0.8 + headNod + lean;
      const dy = clamp(Math.atan2(Math.sin(hy - g0.yaw), Math.cos(hy - g0.yaw)) / dt, -8, 8), dp = clamp((hp - g0.pitch) / dt, -8, 8);
      g0.yaw = hy;
      g0.pitch = hp;
      g0.vx += (-90 * (g0.x + 0.6 * hp) - 7 * g0.vx - dp * 9 + wa * 6 * Math.sin(ph * 2)) * step;
      g0.vz += (-90 * (g0.z + 0.8 * this.roll) - 7 * g0.vz + dy * 12 + wa * 9 * Math.sin(ph)) * step;
      g0.x = clamp(g0.x + g0.vx * step, -0.9, 0.9);
      g0.z = clamp(g0.z + g0.vz * step, -0.9, 0.9);
    }
    for (const s of ['L', 'R'] as Side[]) b[`ring${s}`]!.rotation.set(g0.x, 0, g0.z * 0.6);
    b.pony1!.rotation.set(g0.x * 0.35, 0, g0.z * 0.4);
    b.pony2!.rotation.set(g0.x * 0.5, 0, g0.z * 0.6);

    // Épaules
    for (const s of ['L', 'R'] as Side[]) {
      const m = s === 'L' ? 1 : -1;
      b[`clav${s}`]!.rotation.set(0, 0, m * (0.02 * breath + 0.30 * shrug) + 0.09 * groove);
    }

    // Bras : repos, balancement ou consigne
    b.hips!.updateMatrixWorld(true);
    for (const s of ['L', 'R'] as Side[]) {
      const m = s === 'L' ? 1 : -1;
      let g = goals[s];
      if (!g) {
        const M = this.m;
        if (sit > 0.5) g = this.tableY > 0
          ? goal([m * Math.max(0.17, M.sx * 0.85), this.palmOn(this.tableY), M.chestZ + 0.20], [-m * 0.35, -0.02, 0.94], [0, 1, 0.05], 'rest', 0.5)
          : goal([m * 0.13, SEATED_HIP + 0.11, 0.26], [-m * 0.2, -0.1, 0.95], [m * 0.1, 1, 0.1], 'rest', 0.45);
        else {
          const sw = Math.sin(ph + (s === 'L' ? Math.PI : 0)) * 0.24 * wa * (M.reach / 0.52);
          g = goal([m * (M.sx * 1.18 + 0.045 - 0.015 * wa), M.shoulder - M.reach * 0.955 + Math.abs(sw) * 0.18 + 0.004 * breath, 0.035 + sw], [m * 0.05, -1, 0.12 + sw * 1.3], [m * 0.8, 0.05, 0.6], 'relaxed', 0.12);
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
      const rf = this.model.rest.footL!, kl = this.m.leg / 0.7;
      const fx = lerp(m * rf[0], m * (rf[0] + 0.02), sit);
      const fy = rf[1] + lift * 0.10 * kl * wa * (1 - sit);
      const fz = lerp(rf[2] + swing * 0.26 * kl * wa, 0.33, sit);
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
    const hand = this.arms[side].end;
    hand.scale.setScalar(damp(hand.scale.x, this.handScale, 8, dt));
    hand.updateMatrixWorld(true);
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

