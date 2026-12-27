/**
 * Génère les personnages : volumes fusionnés → maillage → poids d'animation → fichier
 * binaire compact dans public/models. À relancer seulement si les formes changent.
 *   npm run bake:characters [-- id id…]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshoptSimplifier } from 'meshoptimizer';
import {
  ARM_DIR, BONES, BONE_INDEX, FINGERS, FINGER_SHAPE, HAND_DORSAL, HEAD_Y, SLOTS, add, restPositions,
  type Build, type FaceAnchors, type Slot, type V3,
} from '../src/scene/characters/skeleton';
import { meshSdf, sdfNormals } from './lib/mesher';
import {
  blend, box, cells3, clamp, cone, cut, ellipsoid, inflate, inter, mirror, mix, noise3, rotX, rotY, rotZ, shell, smax, smin,
  smoothstep, sphere, torusY, tube, union, type Sdf,
} from './lib/sdf';

type Box = readonly [number, number, number, number, number, number];
type Weights = [string, number][];
interface Part {
  slot: Slot;
  sdf: Sdf;
  box: Box;
  h: number;
  tris: number;
  weights: (x: number, y: number, z: number) => Weights;
  tint?: (x: number, y: number, z: number) => number;
  noOcclude?: boolean;
}

interface HeadParams {
  width?: number; jaw?: number; chin?: number; cheek?: number; noseL?: number; noseW?: number; noseUp?: number;
  eyeR?: number; eyeX?: number; lip?: number; ear?: number; brow?: number; browTilt?: number; lash?: boolean; long?: number;
}
interface BodyParams {
  shoulder: number; chest: number; waist: number; hip: number; belly: number; bust: number; neck: number; arm: number;
}
interface Def {
  id: string;
  body: BodyParams;
  head: HeadParams;
  hair: (h: HeadCtx) => Part[];
  outfit: (c: Ctx) => Part[];
  gloves?: boolean;
  nails?: boolean;
  bareArms?: boolean;
}

const MALE: BodyParams = { shoulder: 0.168, chest: 1, waist: 1, hip: 1, belly: 0, bust: 0, neck: 1, arm: 1 };
const FEMALE: BodyParams = { shoulder: 0.146, chest: 0.86, waist: 0.82, hip: 1.05, belly: 0, bust: 1, neck: 0.82, arm: 0.86 };

// ————————————————————————————————————————————————— Tête

interface HeadCtx {
  /** Volume de la tête, coordonnées relatives à l'articulation. */
  skull: Sdf;
  face: Sdf;
  anchors: FaceAnchors;
  p: HeadParams;
  headPart: (slot: Slot, sdf: Sdf, b: Box, h: number, tris: number, extra?: Partial<Part>) => Part;
}

function buildHead(p: HeadParams): { ctx: HeadCtx; parts: Part[] } {
  const w = p.width ?? 1, jaw = p.jaw ?? 1, long = p.long ?? 1;
  const eyeR = p.eyeR ?? 0.0265;
  const eye: V3 = [p.eyeX ?? 0.0365, 0.119, 0.0665];
  const mouthY = 0.0475 - (long - 1) * 0.05;
  const anchors: FaceAnchors = { eye, eyeR, brow: [0.038, 0.157, 0.088], mouth: [0.022, mouthY, 0.088] };

  const skull = blend(0.05,
    ellipsoid([0, 0.158, -0.012], [0.097 * w, 0.104, 0.108]),
    ellipsoid([0, 0.092, 0.012], [0.079 * w, 0.088 * long, 0.082]),
    ellipsoid([0, 0.04 - (long - 1) * 0.06, 0.028], [0.052 * jaw, 0.036, 0.055]),
  );
  const chin = p.chin ?? 1, cheek = p.cheek ?? 1, nl = p.noseL ?? 1, nw = p.noseW ?? 1, up = p.noseUp ?? 0;
  const noseTip: V3 = [0, 0.083 + up, 0.094 + 0.024 * nl];
  const nose = blend(0.014,
    cone([0, 0.125, 0.086], [0, 0.092 + up * 0.6, 0.090 + 0.017 * nl], 0.0085, 0.0125 * nw),
    sphere(noseTip, 0.0138 * Math.sqrt(nw)),
    mirror(ellipsoid([0.0115 * nw, 0.0795 + up * 0.7, 0.094 + 0.009 * nl], [0.0095, 0.0085, 0.0115])),
  );
  const nostril = mirror(ellipsoid([0.0072 * nw, 0.0715 + up, 0.096 + 0.013 * nl], [0.0042, 0.004, 0.0055]));
  const ear = p.ear ?? 1;
  const earBase = mirror(rotY(rotX(ellipsoid([0.099 * w, 0.112, -0.012], [0.0085, 0.033 * ear, 0.021 * ear]), [0, 0.112, -0.012], -0.18), [0.099 * w, 0.112, -0.012], -0.35));
  const earIn = mirror(rotY(ellipsoid([0.1085 * w, 0.114, -0.005], [0.007, 0.021 * ear, 0.0115 * ear]), [0.0995 * w, 0.112, -0.012], -0.35));
  const lip = p.lip ?? 1;
  const mz = 0.0965;
  const mouthCurve = (x: number) => mouthY + 5.5 * x * x;
  const lipsBump: Sdf = (x, y, z) => {
    const t = clamp(Math.abs(x) / 0.026, 0, 1);
    const cz = mz - 9 * x * x;
    const cy = mouthCurve(x);
    const rU = mix(0.0062 * lip, 0.002, t * t), rL = mix(0.0078 * lip, 0.002, t * t);
    const bow = 0.0012 * Math.exp(-(x * x) / 0.00002);
    const u = Math.hypot(Math.max(0, Math.abs(x) - 0.026), (y - cy - rU * 0.75 + bow) * 0.95, z - cz + 0.003) - rU;
    const l = Math.hypot(Math.max(0, Math.abs(x) - 0.024), (y - cy + rL * 0.8) * 0.9, z - cz + 0.0035) - rL;
    return smin(u, l, 0.0015);
  };
  const mouthLine: Sdf = (x, y, z) => {
    const xx = Math.min(Math.abs(x), 0.0275);
    return Math.hypot(Math.abs(x) - xx, y - mouthCurve(xx), Math.max(0, Math.abs(z - (mz - 9 * xx * xx + 0.002)) - 0.006)) - 0.00115;
  };
  const browRidge = mirror(cone([0.018, 0.146, 0.080], [0.060, 0.148, 0.062], 0.012, 0.012));
  const socket = mirror(ellipsoid([eye[0] + 0.001, eye[1] + 0.001, 0.099], [0.027, 0.0185, 0.0185]));
  let face: Sdf = blend(0.03, skull,
    sphere([0, 0.0135 - (long - 1) * 0.09, 0.060], 0.0215 * chin),
    mirror(sphere([0.046, 0.079, 0.050], 0.031 * cheek)),
    browRidge,
  );
  face = cut(face, socket, 0.022);
  // Muscle orbiculaire : léger bombé autour de la bouche.
  face = blend(0.02, face, ellipsoid([0, mouthY + 0.002, 0.074], [0.034, 0.022, 0.0205]));
  const f2 = face;
  face = (x, y, z) => smin(f2(x, y, z), nose(x, y, z), 0.016);
  const f3 = face;
  face = (x, y, z) => smin(f3(x, y, z), earBase(x, y, z), 0.008);
  face = cut(cut(face, nostril, 0.004), earIn, 0.006);
  const f4 = face;
  face = (x, y, z) => smin(f4(x, y, z), lipsBump(x, y, z), 0.003);
  face = cut(face, mouthLine, 0.002);
  const neck = cone([0, -0.09, -0.018], [0, 0.05, -0.018], 0.05, 0.05);
  const headSkin = cut((x, y, z) => smin(face(x, y, z), neck(x, y, z), 0.03), mirror(sphere(eye, eyeR * 0.985)), 0.001);

  const headPart: HeadCtx['headPart'] = (slot, sdf, b, h, tris, extra) => ({
    slot, h, tris,
    sdf: (x, y, z) => sdf(x, y - HEAD_Y, z),
    box: [b[0], b[1] + HEAD_Y, b[2], b[3], b[4] + HEAD_Y, b[5]],
    weights: () => [['head', 1]],
    ...extra,
  });

  const gauss = (x: number, y: number, z: number, c: V3, s: number) =>
    Math.exp(-((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / (s * s));
  const faceWeights = (x: number, yy: number, z: number): Weights => {
    const y = yy - HEAD_Y;
    const mL = gauss(x, y, z, anchors.mouth, 0.02), mR = gauss(x, y, z, [-anchors.mouth[0], mouthY, 0.088], 0.02);
    const j = z > 0 ? smoothstep(mouthY + 0.0015, mouthY - 0.004, y) * smoothstep(0.02, 0.06, z) * smoothstep(-0.03, 0.0, y) : 0;
    const bL = 0.55 * gauss(x, y, z, [0.036, 0.152, 0.088], 0.02), bR = 0.55 * gauss(x, y, z, [-0.036, 0.152, 0.088], 0.02);
    const nk = smoothstep(0.03, -0.05, y) * smoothstep(0.075, 0.0, z);
    const face = Math.min(0.95, mL + mR + bL + bR);
    const jawW = j * 0.85 * (1 - face * 0.6);
    return [['head', Math.max(0, 1 - face - jawW) * (1 - nk)], ['neck', nk], ['mouthL', mL], ['mouthR', mR], ['jaw', jawW], ['browL', bL], ['browR', bR]];
  };
  const blush = (x: number, yy: number, z: number) => {
    const y = yy - HEAD_Y;
    return clamp(
      0.75 * (gauss(x, y, z, [0.052, 0.082, 0.072], 0.024) + gauss(x, y, z, [-0.052, 0.082, 0.072], 0.024)) +
      0.7 * gauss(x, y, z, noseTip, 0.017) +
      0.7 * smoothstep(0.093, 0.104, Math.abs(x)) * smoothstep(0.06, 0.09, y) * smoothstep(0.16, 0.13, y) +
      0.35 * gauss(x, y, z, [0, 0.01, 0.075], 0.02), 0, 1);
  };

  const parts: Part[] = [
    headPart('skin', headSkin, [-0.125, -0.075, -0.13, 0.125, 0.28, 0.14], 0.0026, 6200, { weights: faceWeights, tint: blush }),
    headPart('lips', inter(inflate(headSkin, 0.0011), inflate(lipsBump, 0.0026 + 0.0022 * Math.max(0, 1 - lip)), 0.0008), [-0.034, mouthY - 0.022, 0.06, 0.034, mouthY + 0.022, 0.12], 0.0011, 900, { weights: faceWeights, noOcclude: true }),
  ];

  // Sourcils, posés sur l'arcade.
  const bt = p.brow ?? 1, tilt = p.browTilt ?? 0;
  const browPts: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = 0.0135 + 0.045 * t;
    browPts.push([x, 0.1575 + 0.0062 * Math.sin(t * Math.PI * 0.92) - 0.004 * t * t + tilt * (t - 0.4) * 0.016, 0.0]);
  }
  const browLine = (x: number, y: number) => {
    let d = 9;
    for (let i = 0; i < 8; i++) {
      const a = browPts[i]!, b = browPts[i + 1]!;
      const t = clamp(((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), 0, 1);
      const u = (i + t) / 8;
      d = Math.min(d, Math.hypot(x - mix(a[0], b[0], t), y - mix(a[1], b[1], t)) - 0.0042 * bt * (1 - 0.6 * u) * (0.72 + 0.28 * smoothstep(0, 0.12, u)));
    }
    return d;
  };
  const skinNoBrow = headSkin;
  const brows: Sdf = (x, y, z) => smax(Math.abs(skinNoBrow(x, y, z) - 0.0015) - 0.0022, browLine(Math.abs(x), y), 0.002);
  for (const s of [1, -1]) {
    parts.push(headPart('brow', (x, y, z) => (x * s > 0 && z > 0 ? brows(x, y, z) : 0.05), s > 0 ? [0.004, 0.135, 0.04, 0.075, 0.18, 0.12] : [-0.075, 0.135, 0.04, -0.004, 0.18, 0.12], 0.0014, 260, {
      weights: () => [[s > 0 ? 'browL' : 'browR', 0.9], ['head', 0.1]], noOcclude: true,
    }));
  }
  // Paupières : coques sphériques animées. Cils ou trait de paupière supérieure.
  for (const s of [1, -1]) {
    const c: V3 = [eye[0] * s, eye[1], eye[2]];
    const S = s > 0 ? 'L' : 'R';
    const upper: Sdf = (x, y, z) => {
      const dy = y - c[1], dz = z - c[2];
      const ang = Math.atan2(dy, dz); // 0 = droit devant
      const outer = 0.10 * (Math.abs(x) - eye[0]) / eyeR;
      const edge = 0.44 - outer * 1.2;
      const r = Math.hypot(x - c[0], dy, dz);
      return smax(Math.abs(r - eyeR - 0.0016) - 0.0014, (edge - ang) * r, 0.0012);
    };
    const lower: Sdf = (x, y, z) => {
      const dy = y - c[1], dz = z - c[2];
      const ang = Math.atan2(dy, dz);
      const r = Math.hypot(x - c[0], dy, dz);
      return smax(Math.abs(r - eyeR - 0.0004) - 0.0011, (ang + 0.50) * r, 0.0014);
    };
    const eb: Box = [c[0] - 0.032, c[1] - 0.032, c[2] - 0.004, c[0] + 0.032, c[1] + 0.032, c[2] + 0.034];
    parts.push(headPart('lid', upper, eb, 0.0014, 420, { weights: () => [[`lid${S}`, 1]], noOcclude: true }));
    parts.push(headPart('lid', lower, eb, 0.0014, 320, { weights: () => [[`low${S}`, 1]], noOcclude: true }));
    const lashPts: V3[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = mix(-1.02, 1.12, i / 10); // latéral, vers l'extérieur
      const outer = 0.10 * Math.sin(a);
      const e = 0.44 - outer * 1.2;
      const R = eyeR + (p.lash ? 0.0036 : 0.0028);
      lashPts.push([c[0] + s * Math.sin(a) * R, c[1] + Math.cos(a) * Math.sin(e) * R, c[2] + Math.cos(a) * Math.cos(e) * R]);
    }
    if (p.lash) {
      const l = lashPts[10]!;
      lashPts.push([l[0] + s * 0.0045, l[1] + 0.0052, l[2] - 0.0005]);
    }
    parts.push(headPart('lash', tube(lashPts, (t) => (p.lash ? 0.0013 + 0.001 * t - (t > 0.93 ? 0.0012 : 0) : 0.0010)), eb.map((v, i) => v + (i < 3 ? -0.01 : 0.01)) as unknown as Box, 0.0012, 260, {
      weights: () => [[`lid${S}`, 1]], noOcclude: true,
    }));
    parts.push(headPart('eye', sphere(c, eyeR), eb.map((v, i) => (i === 2 ? c[2] - 0.03 : v)) as unknown as Box, 0.0028, 520, {
      weights: () => [[`eye${S}`, 1]], noOcclude: true,
    }));
  }
  return { ctx: { skull, face: headSkin, anchors, p, headPart }, parts };
}

// ————————————————————————————————————————————————— Corps

interface Ctx {
  rest: Record<string, V3>;
  b: BodyParams;
  torso: Sdf;
  neck: Sdf;
  arms: Sdf;
  legs: Sdf;
  body: Sdf;
  /** Buste fondu avec le haut des cuisses : base des vestes et pantalons. */
  trunk: Sdf;
  bodyWeights: (x: number, y: number, z: number) => Weights;
  part: (slot: Slot, sdf: Sdf, b: Box, h: number, tris: number, extra?: Partial<Part>) => Part;
}

const TORSO_BOX: Box = [-0.26, 0.74, -0.2, 0.26, 1.45, 0.24];
const FULL_BOX: Box = [-0.56, 0.74, -0.2, 0.56, 1.45, 0.24];

function buildBody(b: BodyParams, rest: Record<string, V3>): Ctx {
  const sh = b.shoulder;
  const chest = blend(0.07,
    ellipsoid([0, 1.215, -0.008], [0.148 * b.chest, 0.15, 0.104 * mix(1, b.chest, 0.5)]),
    ellipsoid([0, 1.045, 0.0], [0.132 * b.waist, 0.13, 0.094 * mix(1, b.waist, 0.7)]),
    ellipsoid([0, 0.90, -0.008], [0.150 * b.hip, 0.105, 0.108 * b.hip]),
    cone([-sh + 0.03, 1.33, -0.012], [sh - 0.03, 1.33, -0.012], 0.05),
  );
  let torso = chest;
  if (b.belly) torso = blend(0.08, torso, ellipsoid([0, 1.03, 0.045], [0.12 + 0.05 * b.belly, 0.13, 0.075 + 0.055 * b.belly]));
  if (b.bust) torso = blend(0.035, torso, mirror(ellipsoid([0.058, 1.205, 0.068], [0.054, 0.052, 0.046])));
  else torso = blend(0.05, torso, mirror(ellipsoid([0.066, 1.25, 0.058], [0.068, 0.045, 0.035])));
  const nr = 0.052 * b.neck;
  const neck = blend(0.03,
    cone([0, 1.30, -0.018], [0, 1.50, -0.014], nr * 1.06, nr),
    mirror(cone([0.03, 1.362, -0.022], [0.115, 1.345, -0.018], 0.031 * b.neck, 0.031)),
  );
  const S = rest.upperL!, E = rest.foreL!, W = rest.handL!;
  const a = b.arm;
  const arms = mirror(blend(0.03,
    sphere(add(S, [0.0, -0.004, 0]), 0.056 * a),
    cone(S, E, 0.050 * a, 0.040 * a),
    cone(E, add(E, ARM_DIR, 0.09), 0.041 * a, 0.041 * a),
    cone(add(E, ARM_DIR, 0.07), W, 0.040 * a, 0.027 * a),
  ));
  const T = rest.thighL!, K = rest.calfL!, F = rest.footL!;
  const legs = mirror(blend(0.03,
    cone(T, K, 0.080, 0.054),
    cone(K, add(K, [0, -0.12, -0.012]), 0.054, 0.054),
    cone(add(K, [0, -0.1, -0.01]), F, 0.053, 0.036),
  ));
  const body: Sdf = (x, y, z) => smin(smin(torso(x, y, z), neck(x, y, z), 0.045), smin(arms(x, y, z), legs(x, y, z), 0.02), 0.04);

  const trunk: Sdf = (x, y, z) => smin(torso(x, y, z), legs(x, y, z), 0.05);
  const segs: { bone: string; f: (x: number, y: number, z: number) => number; r: number }[] = [];
  const seg = (bone: string, p: V3, q: V3, r: number) => segs.push({ bone, f: cone(p, q, 0), r });
  seg('hips', [0, 0.86, 0], [0, 0.93, 0], 0.15);
  seg('spine', [0, 1.0, 0], [0, 1.08, 0], 0.14);
  seg('chest', [0, 1.16, 0], [0, 1.30, 0], 0.15);
  seg('neck', [0, 1.375, -0.012], [0, 1.44, -0.012], 0.05);
  for (const s of ['L', 'R']) {
    const m = s === 'L' ? 1 : -1;
    const P = (v: V3): V3 => [v[0] * m, v[1], v[2]];
    seg(`clav${s}`, P([0.06, 1.335, -0.01]), P(add(S, [-0.035, 0, 0])), 0.055);
    seg(`upper${s}`, P(add(S, ARM_DIR, 0.02)), P(add(E, ARM_DIR, -0.02)), 0.058);
    seg(`fore${s}`, P(add(E, ARM_DIR, 0.02)), P(add(W, ARM_DIR, 0.05)), 0.05);
    seg(`thigh${s}`, P(add(T, [0, -0.06, 0])), P(add(K, [0, 0.03, 0])), 0.085);
    seg(`calf${s}`, P(add(K, [0, -0.03, 0])), P(add(F, [0, 0.03, 0])), 0.06);
  }
  const bodyWeights = (x: number, y: number, z: number): Weights => segs.map(({ bone, f, r }): [string, number] => {
    const side = bone.slice(-1);
    // Les membres d'un côté n'influencent pas l'autre.
    const wrong = (side === 'L' && x < -0.02) || (side === 'R' && x > 0.02);
    return [bone, wrong ? 0 : Math.pow(r / Math.max(0.004, f(x, y, z)), 7)];
  });
  const part: Ctx['part'] = (slot, sdf, bx, h, tris, extra) => ({ slot, sdf, box: bx, h, tris, weights: bodyWeights, ...extra });
  return { rest, b, torso, neck, arms, legs, body, trunk, bodyWeights, part };
}

const armAxis = (c: Ctx) => {
  const E = c.rest.foreL!;
  return (x: number, y: number) => (Math.abs(x) - E[0]) * ARM_DIR[0] + (y - E[1]) * ARM_DIR[1]; // 0 au coude, FORE_LEN au poignet
};
const foreLen = 0.238;

/** Manches, avec légère ampleur, coupées net au poignet. */
function sleeves(c: Ctx, off: number, end: number, flare = 0): Sdf {
  const t = armAxis(c);
  return (x, y, z) => {
    const u = t(x, y);
    const fold = 0.0016 * Math.sin(u * 95 + z * 40) * smoothstep(0.12, 0.0, Math.abs(u));
    return smax(c.arms(x, y, z) - off - flare * smoothstep(0, foreLen, u) - fold, u - end, 0.004);
  };
}

function cuffs(c: Ctx, off: number, from: number, to: number, slot: Slot, r = 0.004): Part {
  const t = armAxis(c);
  const s: Sdf = (x, y, z) => {
    const u = t(x, y);
    return smax(c.arms(x, y, z) - off - 0.004, Math.max(u - to, from - u), r);
  };
  return c.part(slot, s, [-0.56, 0.74, -0.12, 0.56, 1.1, 0.12], 0.003, 1100);
}

/** Ouverture en V du devant + encolure ; négatif à l'intérieur de l'ouverture. */
function opening(yB: number, wT: number, neckR: number): Sdf {
  const n = cone([0, 1.34, -0.014], [0, 1.56, -0.012], neckR, neckR);
  return (x, y, z) => {
    const t = (y - yB) / (1.385 - yB);
    const v = z < -0.02 ? 1 : Math.max((Math.abs(x) - Math.max(0, t) * wT) * 0.95, (yB - y) * 0.5);
    return smin(z < 0.0 ? Math.max(v, -z) : v, n(x, y, z), 0.01);
  };
}

function trousers(c: Ctx, off: number, wide: number, slot: Slot = 'trousers', under = true): Part {
  const K = c.rest.calfL!;
  const s: Sdf = (x, y, z) => {
    const leg = c.legs(x, y, z);
    const flare = wide * smoothstep(K[1] + 0.25, 0.08, y);
    const crease = 0.0035 * Math.exp(-(((Math.abs(x) - 0.092) / 0.012) ** 2)) * smoothstep(0.84, 0.7, y);
    const d = smin(c.torso(x, y, z), leg - flare - crease, 0.05) - off + (under ? 0.009 * smoothstep(0.80, 0.88, y) : -0.002);
    const wrinkle = 0.0015 * Math.sin(y * 140 + x * 30) * (smoothstep(0.08, 0, Math.abs(y - K[1])) + smoothstep(0.14, 0.06, y));
    return smax(smax(d - wrinkle, y - 1.02, 0.004), 0.055 - y, 0.004);
  };
  return c.part(slot, s, [-0.24, 0.04, -0.2, 0.24, 1.04, 0.24], 0.0065, 3000);
}

function shoes(c: Ctx, heel: boolean): Part {
  const F = c.rest.footL!;
  const up = blend(0.03,
    ellipsoid([F[0] + 0.004, 0.034, 0.075], [0.041, 0.034, 0.068]),
    ellipsoid([F[0], 0.05, 0.0], [0.036, 0.045, 0.062]),
    cone([F[0], 0.05, -0.014], [F[0], 0.10, -0.014], 0.036, 0.037),
  );
  const sole = blend(0.02, ellipsoid([F[0] + 0.004, 0.006, 0.075], [0.046, 0.016, 0.073]), ellipsoid([F[0], 0.006, -0.02], [0.038, heel ? 0.03 : 0.02, 0.045]));
  const s = mirror((x, y, z) => smax(Math.min(up(x, y, z), sole(x, y, z)), -y, 0.003));
  return c.part('shoes', s, [-0.17, -0.005, -0.1, 0.17, 0.13, 0.17], 0.0045, 1500, {
    weights: (x) => [[x > 0 ? 'footL' : 'footR', 1]],
  });
}

function shirtFront(c: Ctx, sleeveOff: number | null, collar: 'shirt' | 'turtle' | 'none' | 'stand', slot: Slot = 'shirt', neckline?: Sdf): Part[] {
  const base: Sdf = (x, y, z) => smin(c.torso(x, y, z), c.neck(x, y, z), 0.045) - 0.006;
  const sl = sleeveOff === null ? null : sleeves(c, sleeveOff, foreLen - 0.012, 0.002);
  const nk = cone([0, 1.375, -0.013], [0, 1.6, -0.013], collar === 'turtle' ? 0.02 : 0.054 * c.b.neck + (collar === 'none' ? 0.006 : 0.011));
  let s: Sdf = (x, y, z) => smax(sl ? smin(base(x, y, z), sl(x, y, z), 0.035) : base(x, y, z), 0.86 - y, 0.004);
  if (collar !== 'turtle') s = cut(s, nk, 0.003);
  else {
    const prev = s;
    s = (x, y, z) => smax(prev(x, y, z), y - 1.392, 0.002);
  }
  if (neckline) s = cut(s, neckline, 0.004);
  const out = [c.part(slot, s, sl ? FULL_BOX : TORSO_BOX, 0.0055, sl ? 5600 : 2600)];
  const nr = 0.054 * c.b.neck;
  if (collar === 'shirt' || collar === 'stand') {
    const topY = (z: number) => 1.430 - 0.022 * smoothstep(0.0, 0.055, z);
    const band: Sdf = (x, y, z) => {
      const r = Math.hypot(x, z + 0.0135 - (y - 1.385) * 0.10);
      const t = (y - 1.372) / 0.05;
      const wall = Math.abs(r - (nr + 0.0095 - 0.004 * clamp(t, 0, 1))) - 0.0026;
      const gap = z > 0 ? 0.004 + Math.max(0, y - 1.385) * 0.35 - Math.abs(x) : -1;
      return smax(smax(wall, Math.max(y - topY(z), 1.352 - y), 0.002), gap, 0.002);
    };
    out.push(c.part(slot, band, [-0.09, 1.34, -0.09, 0.09, 1.44, 0.08], 0.0022, 1500));
    if (collar === 'shirt') {
      const wings: Sdf = (x, y, z) => {
        const ax = Math.abs(x);
        const r = Math.hypot(x, z + 0.0135 - (y - 1.385) * 0.10);
        const drop = clamp((topY(z) - y) / 0.045, -1, 2);
        const front = z > 0 ? smoothstep(0.055, 0.016, ax) : 0;
        const low = 1.386 - 0.036 * front;
        const wall = Math.abs(r - (nr + 0.0125 + 0.0125 * clamp(drop, 0, 1.5))) - 0.0024;
        const gap = z > 0 ? 0.003 + (topY(z) - 0.004 - y) * 0.36 - ax : -1;
        return smax(smax(wall, Math.max(y - topY(z) - 0.001, low - y), 0.002), gap, 0.002);
      };
      out.push(c.part(slot, wings, [-0.11, 1.335, -0.11, 0.11, 1.44, 0.11], 0.0022, 2200));
    }
  }
  if (collar === 'turtle') {
    const roll = (x: number, y: number, z: number) => {
      const r = Math.hypot(x, z + 0.0135 - (y - 1.385) * 0.10);
      const rib = 0.0007 * Math.cos(Math.atan2(x, z) * 46);
      return Math.hypot(Math.max(0, Math.abs(r - nr - 0.008) - 0.001), Math.max(0, Math.abs(y - 1.402) - 0.022)) - 0.0065 - rib;
    };
    out.push(c.part(slot, roll, [-0.1, 1.34, -0.1, 0.1, 1.44, 0.09], 0.0026, 1500));
  }
  return out;
}

interface JacketOpts {
  yB: number; w?: number; off?: number; hem?: number; lapel?: 'peak' | 'shawl' | 'none'; sleeve?: number; double?: boolean;
  buttons?: Slot; square?: boolean; cuffs?: boolean;
}
function jacket(c: Ctx, o: JacketOpts): Part[] {
  const off = o.off ?? 0.016, hem = o.hem ?? 0.82;
  const base: Sdf = (x, y, z) => smin(c.trunk(x, y, z), c.neck(x, y, z), 0.045);
  const op = opening(o.yB, o.w ?? 0.072, 0.054 * c.b.neck + 0.013);
  const sl = sleeves(c, 0.0125, foreLen - (o.sleeve ?? 0.022), 0.004);
  const solid: Sdf = (x, y, z) => {
    const flare = 0.02 * smoothstep(1.0, 0.8, y);
    const slit = y < o.yB + 0.01 && z > 0 ? 0.0035 * Math.exp(-(((x - (o.double ? 0.05 : 0.006)) / 0.004) ** 2)) : 0;
    const waist = -0.004 * Math.exp(-(((y - 1.05) / 0.04) ** 2));
    const cutaway = z > 0 && !o.double ? 0.055 * smoothstep(1.0, hem, y) - 0.02 - Math.abs(x) : -1;
    const pocket = 0.003 * smoothstep(0.004, 0.0, Math.abs(y - 0.955) - 0.007) * smoothstep(0.004, 0, Math.abs(Math.abs(x) - 0.088) - 0.036) * (z > 0 ? 1 : 0);
    const d = smin(base(x, y, z) - off - flare - waist - pocket + slit, sl(x, y, z), 0.032);
    return smax(smax(d, hem - y, 0.006), cutaway, 0.006);
  };
  const parts = [c.part('top', cut(solid, op, 0.003), FULL_BOX, 0.005, 7600)];
  if (o.lapel !== 'none') {
    const len = 1.385 - o.yB;
    const width = (y: number) => {
      const t = clamp((y - o.yB) / len, 0, 1.2);
      if (o.lapel === 'shawl') return 0.012 + 0.030 * Math.sin(Math.min(1, t * 0.9) * Math.PI * 0.75);
      const wing = mix(0.008, 0.050, Math.pow(clamp(t / 0.66, 0, 1), 0.85));
      return t < 0.68 ? wing : mix(0.020, 0.030, clamp((t - 0.68) / 0.3, 0, 1));
    };
    const lap: Sdf = (x, y, z) => {
      const e = op(x, y, z);
      const d = Math.abs(base(x, y, z) - off - 0.0045) - 0.0032;
      const back = z < -0.01 ? 0.032 : width(y);
      return smax(smax(d, Math.max(-e, e - back), 0.002), o.yB + 0.005 - y, 0.002);
    };
    parts.push(c.part('topTrim', lap, [-0.2, o.yB - 0.02, -0.14, 0.2, 1.45, 0.2], 0.0032, 2600));
  }
  if (o.buttons) {
    const surf = inflate(base, off);
    const btn: Part[] = [];
    const place = (x: number, y: number) => {
      let z = 0.25;
      while (surf(x, y, z) > 0 && z > 0) z -= 0.0008;
      btn.push(c.part(o.buttons!, ellipsoid([x, y, z + 0.002], [0.0075, 0.0075, 0.004]), [x - 0.012, y - 0.012, z - 0.01, x + 0.012, y + 0.012, z + 0.012], 0.0017, 90, { noOcclude: true }));
    };
    if (o.double) for (const y of [o.yB - 0.015, o.yB - 0.075]) for (const x of [-0.045, 0.045]) place(x, y);
    else for (const y of [o.yB - 0.012, o.yB - 0.075]) place(0, y);
    parts.push(...btn);
  }
  if (o.square) {
    const sq: Sdf = (x, y, z) => smax(Math.abs(base(x, y, z) - off - 0.002) - 0.0035,
      Math.max(Math.abs(x - 0.088) - 0.017, 1.243 - y, y - 1.262 - 0.012 * Math.abs(Math.sin((x - 0.088) * 180))), 0.002);
    parts.push(c.part('accent', sq, [0.06, 1.23, 0.02, 0.115, 1.285, 0.16], 0.0022, 220, { noOcclude: true }));
  }
  if (o.cuffs !== false) parts.push(cuffs(c, 0.006, foreLen - 0.05, foreLen - 0.006, 'shirt'));
  return parts;
}

function vest(c: Ctx, yB: number, slot: Slot = 'vest'): Part[] {
  const base: Sdf = (x, y, z) => smin(c.trunk(x, y, z), c.neck(x, y, z), 0.045);
  const op = opening(yB, 0.075, 0.075);
  const s: Sdf = (x, y, z) => {
    const arm = Math.abs(x) - (c.b.shoulder - 0.032) - 0.05 * smoothstep(1.27, 1.12, y);
    const points = 0.875 - (z > 0 ? 0.03 * Math.exp(-(((Math.abs(x) - 0.028) / 0.025) ** 2)) : 0);
    const slit = y < yB && z > 0 ? 0.003 * Math.exp(-((x / 0.0035) ** 2)) : 0;
    return smax(smax(base(x, y, z) - 0.0135 + slit, arm, 0.004), points - y, 0.004);
  };
  const parts = [c.part(slot, cut(s, op, 0.003), TORSO_BOX, 0.0048, 3400)];
  for (let i = 0; i < 4; i++) {
    const y = yB - 0.02 - i * 0.047;
    let z = 0.28;
    while (base(0.007, y, z) - 0.0135 > 0) z -= 0.0008;
    parts.push(c.part('metal', ellipsoid([0.007, y, z + 0.001], [0.006, 0.006, 0.0035]), [-0.004, y - 0.01, z - 0.008, 0.018, y + 0.01, z + 0.008], 0.0015, 80, { noOcclude: true }));
  }
  return parts;
}

function bowTie(c: Ctx): Part {
  const y = 1.384, z = 0.054 * c.b.neck + 0.010;
  const wing: Sdf = (x, yy, zz) => {
    const ax = Math.abs(x);
    const hgt = mix(0.006, 0.0205, smoothstep(0.004, 0.042, ax)) + 0.0009 * Math.sin(ax * 500);
    const q = Math.hypot(Math.max(0, Math.abs(yy - y) - hgt + 0.005), Math.max(0, Math.abs(zz - z - 0.004 + ax * 0.32) - 0.002)) - 0.005;
    return smax(q, ax - 0.047, 0.004);
  };
  const s = blend(0.003, wing, box([0, y, z + 0.007], [0.0085, 0.0095, 0.0065], 0.005));
  return c.part('tie', s, [-0.056, 1.335, z - 0.03, 0.056, 1.41, z + 0.03], 0.002, 700, { weights: () => [['neck', 0.5], ['chest', 0.5]] });
}

function longTie(c: Ctx, yEnd: number): Part {
  const base: Sdf = (x, y, z) => smin(c.torso(x, y, z), c.neck(x, y, z), 0.045);
  const s: Sdf = (x, y, z) => {
    const w = mix(0.024, 0.011, smoothstep(yEnd, 1.35, y));
    const tip = yEnd + Math.abs(x) * 0.9 - y;
    return smax(Math.abs(base(x, y, z) - 0.0095) - 0.0045, Math.max(Math.abs(x) - w, tip, y - 1.375, -z), 0.003);
  };
  const kz = 0.054 * c.b.neck + 0.010;
  const knot: Sdf = (x, y, z) => Math.hypot(Math.max(0, Math.abs(x) - mix(0.006, 0.011, clamp((y - 1.365) / 0.03, 0, 1))), Math.max(0, Math.abs(y - 1.380) - 0.010), Math.max(0, Math.abs(z - kz) - 0.004)) - 0.006;
  return c.part('tie', union(s, knot), [-0.04, yEnd - 0.02, 0.02, 0.04, 1.4, 0.22], 0.0026, 1000);
}

function necklace(c: Ctx, y0: number, R: number, r: number, drop: number, slot: Slot, visibleBack = false): Part[] {
  const base: Sdf = (x, y, z) => smin(c.torso(x, y, z), c.neck(x, y, z), 0.045);
  const parts: Part[] = [];
  const n = Math.round((2 * Math.PI * R * (1 + drop * 2)) / (r * 2.05));
  const beads: Sdf[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.sin(a) * R;
    const y = y0 - (Math.cos(a) * 0.5 + 0.5) ** 1.4 * drop;
    // Descend sur le corps depuis l'extérieur.
    let k = 0.3;
    const dz = Math.cos(a);
    // Sous un vêtement, seule la partie visible sur la poitrine est modelée.
    if (!visibleBack && dz < -0.1) continue;
    while (base(x, y, -0.013 + dz * k) - 0.008 - r > 0 && k > 0.02) k -= 0.001;
    beads.push(sphere([x, y, -0.013 + dz * k], r));
  }
  parts.push(c.part(slot, union(...beads), [-0.14, y0 - drop - 0.03, -0.13, 0.14, y0 + 0.03, 0.2], r * 0.55, 2600, { noOcclude: true }));
  return parts;
}

const neckSkin = (c: Ctx, bare: boolean): Part => {
  const s: Sdf = (x, y, z) => {
    let d = smin(c.torso(x, y, z), c.neck(x, y, z), 0.045);
    if (bare) d = smin(d, c.arms(x, y, z), 0.035);
    return smax(smax(d, 1.10 - y - (bare ? smoothstep(0.17, 0.2, Math.abs(x)) : 0), 0.003), y - 1.47, 0.003);
  };
  const clav: Sdf = (x, y, z) => s(x, y, z) - (bare ? 0.0025 * Math.exp(-(((y - 1.352 + Math.abs(x) * 0.12) / 0.007) ** 2)) * (z > 0 ? 1 : 0) : 0);
  return c.part('skin', clav, bare ? FULL_BOX : TORSO_BOX, 0.0055, bare ? 4200 : 1100);
};

function hands(c: Ctx, slot: Slot, nails: boolean): Part[] {
  const W = c.rest.handL!;
  const palm = blend(0.018,
    box([0.050, 0, 0.0], [0.046, 0.0125, 0.0375], 0.0125),
    ellipsoid([0.036, -0.008, 0.026], [0.031, 0.0135, 0.0165]),
    ellipsoid([0.034, -0.007, -0.022], [0.034, 0.012, 0.015]),
    cone([-0.03, 0, 0], [0.012, 0, 0], 0.024, 0.0235),
  );
  let local = palm;
  for (const f of FINGERS) {
    const s = FINGER_SHAPE[f];
    const m = add(s.base, s.dir, s.l1), e = add(m, s.dir, s.l2);
    const start = f === 'thumb' ? s.base : add(s.base, s.dir, -0.02);
    const finger = blend(0.004, cone(start, m, s.r1 * 1.02, s.r1 * 0.94), cone(m, e, s.r1 * 0.96, s.r2), sphere(m, s.r1 * 1.0));
    const prev = local;
    local = (x, y, z) => smin(prev(x, y, z), finger(x, y, z), f === 'thumb' ? 0.014 : 0.006);
  }
  // Sépare franchement les doigts (la fusion les palmerait).
  const toHand = (x: number, y: number, z: number): V3 => {
    const px = x - W[0], py = y - W[1], pz = z - W[2];
    return [px * ARM_DIR[0] + py * ARM_DIR[1], px * HAND_DORSAL[0] + py * HAND_DORSAL[1], pz];
  };
  const sdf: Sdf = (x, y, z) => {
    const p = toHand(x, y, z);
    return Math.max(local(p[0], p[1], p[2]), -0.052 - p[0]);
  };
  const segs: { bone: string; f: Sdf; r: number }[] = [{ bone: 'hand', f: cone([0, 0, 0], [0.07, 0, 0], 0), r: 0.034 }];
  for (const f of FINGERS) {
    const s = FINGER_SHAPE[f];
    const m = add(s.base, s.dir, s.l1), e = add(m, s.dir, s.l2);
    segs.push({ bone: `${f}1`, f: cone(add(s.base, s.dir, 0.010), add(m, s.dir, -0.006), 0), r: s.r1 * 1.05 });
    segs.push({ bone: `${f}2`, f: cone(add(m, s.dir, 0.008), e, 0), r: s.r1 });
  }
  const bx: Box = [W[0] - 0.07, W[1] - 0.18, -0.07, W[0] + 0.16, W[1] + 0.07, 0.10];
  const weights = (side: Side) => (x: number, y: number, z: number): Weights => {
    const p = toHand(Math.abs(x), y, z);
    return segs.map((s): [string, number] => [`${s.bone}${side}`, Math.pow(s.r / Math.max(0.002, s.f(p[0], p[1], p[2])), 8)]);
  };
  const tint = (x: number, y: number, z: number) => {
    const p = toHand(Math.abs(x), y, z);
    let t = 0;
    for (const f of FINGERS) {
      const s = FINGER_SHAPE[f];
      const e = add(s.base, s.dir, s.l1 + s.l2);
      t = Math.max(t, 0.6 * smoothstep(0.028, 0.0, Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2])));
      t = Math.max(t, 0.35 * smoothstep(0.016, 0.004, Math.hypot(p[0] - s.base[0], p[1] - s.base[1] - 0.012, p[2] - s.base[2])));
    }
    return t;
  };
  type Side = 'L' | 'R';
  const out: Part[] = [];
  for (const side of ['L', 'R'] as Side[]) {
    const m = side === 'L' ? 1 : -1;
    const B: Box = m > 0 ? bx : [-bx[3], bx[1], bx[2], -bx[0], bx[4], bx[5]];
    out.push(c.part(slot, (x, y, z) => sdf(x * m, y, z), B, 0.0024, 2600, { weights: weights(side), tint: slot === 'skin' ? tint : undefined }));
    if (nails) {
      const nail: Sdf = (x, y, z) => {
        const p = toHand(x * m, y, z);
        let d = 9;
        for (const f of FINGERS) {
          const s = FINGER_SHAPE[f];
          const e = add(s.base, s.dir, s.l1 + s.l2 - 0.001);
          const dors = f === 'thumb' ? ([0.25, 0.85, 0.05] as V3) : ([0, 1, 0] as V3);
          const c0 = add(e, dors, s.r2 * 0.62);
          const q: V3 = [p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]];
          const along = q[0] * s.dir[0] + q[1] * s.dir[1] + q[2] * s.dir[2];
          const perp = Math.sqrt(Math.max(0, q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - along ** 2));
          d = Math.min(d, Math.hypot(along / 1.5, perp) - s.r2 * 0.66);
        }
        return d;
      };
      out.push(c.part('lips', nail, B, 0.0018, 700, { weights: weights(side), noOcclude: true }));
    }
  }
  return out;
}

// ————————————————————————————————————————————————— Cheveux, chapeaux, accessoires

const HB: Box = [-0.2, -0.12, -0.2, 0.2, 0.36, 0.17];
/** Ligne d'implantation : négatif là où il y a des cheveux. */
const hairline = (front: number, side: number, nape: number): Sdf => (x, y, z) => {
  const a = Math.atan2(z + 0.012, Math.abs(x)); // PI/2 devant, 0 sur le côté, −PI/2 derrière
  const f = smoothstep(0.35, 1.15, a);
  const b = smoothstep(-0.05, -0.7, a);
  const line = mix(mix(side, front, f), nape, b);
  return (line - y) * 0.75;
};
const strands = (freq: number, amp: number) => (x: number, y: number, z: number) =>
  amp * Math.sin(Math.atan2(x, z + 0.012) * freq + noise3(x * 30, y * 14, z * 30) * 3.2);

function capHair(h: HeadCtx, thick: number, front: number, side: number, nape: number, detail: Sdf, tris = 3200, slot: Slot = 'hair'): Part {
  const line = hairline(front, side, nape);
  const s: Sdf = (x, y, z) => smax(h.skull(x, y, z) - thick + detail(x, y, z), line(x, y, z), 0.012);
  return h.headPart(slot, s, HB, 0.0032, tris);
}

function moustache(h: HeadCtx, w: number, t: number, curl: number): Part {
  const y = h.anchors.mouth[1] + 0.0155;
  const pts: V3[] = [[0.002, y + 0.002, 0.1015], [0.013, y, 0.0995], [w * 0.7, y - 0.006, 0.0925], [w, y - 0.007 + curl, 0.084]];
  const m = mirror(tube(pts, (u) => t * (0.75 + 0.6 * Math.sin(Math.min(1, u * 1.35) * Math.PI) * 0.6) * (1 - 0.55 * u * u)));
  const s: Sdf = (x, yy, z) => m(x, yy, z) + 0.0006 * Math.sin(x * 900 + yy * 500);
  return h.headPart('hair', s, [-0.06, y - 0.035, 0.05, 0.06, y + 0.035, 0.125], 0.0016, 1200, {
    weights: (x) => [['head', 0.55], [x > 0 ? 'mouthL' : 'mouthR', 0.45 * smoothstep(0.004, 0.02, Math.abs(x))]],
  });
}

function beard(h: HeadCtx, thick: number): Part {
  const my = h.anchors.mouth[1];
  const s: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    const top = mix(my + 0.002, 0.10, smoothstep(0.03, 0.082, ax));
    const lipHole = Math.hypot(x / 1.75, (y - my) * 1.05) - 0.0145;
    const side = (z < -0.004 ? 1 : 0) * 0.02 + -z * 0.9 - 0.004;
    const d = h.face(x, y, z) - thick * (0.55 + 0.45 * smoothstep(0.03, 0.0, y)) + 0.0009 * Math.sin(ax * 420 + y * 260);
    return smax(smax(d, Math.max(y - top - 0.0165 * smoothstep(0.040, 0.022, ax) * (1 - 0.25 * smoothstep(0.012, 0, ax)), side), 0.006), -lipHole, 0.004);
  };
  return h.headPart('hair', s, [-0.12, -0.06, -0.03, 0.12, 0.13, 0.13], 0.0026, 2200, {
    weights: (x, yy) => {
      const y = yy - HEAD_Y;
      const j = smoothstep(my + 0.01, my - 0.01, y) * 0.7;
      const mw = 0.3 * Math.exp(-(((Math.abs(x) - 0.024) / 0.018) ** 2) - ((y - my) / 0.02) ** 2);
      return [['head', 1 - j - mw], ['jaw', j], [x > 0 ? 'mouthL' : 'mouthR', mw]];
    },
  });
}

function glasses(h: HeadCtx, R: number, squareish: number): Part {
  const e = h.anchors.eye;
  const z = 0.104;
  const ring: Sdf = (x, y, zz) => {
    const px = Math.abs(x) - e[0] - 0.001, py = y - e[1] + 0.001;
    const n = squareish;
    const rr = Math.pow(Math.pow(Math.abs(px), n) + Math.pow(Math.abs(py * 1.08), n), 1 / n);
    return Math.hypot(rr - R, zz - z + Math.max(0, px) * 0.25) - 0.0017;
  };
  const bridge = tube([[-0.011, 0.124, z + 0.001], [0, 0.128, z + 0.004], [0.011, 0.124, z + 0.001]], 0.0016);
  const arm = mirror(tube([[e[0] + R, 0.125, z - 0.010], [0.088, 0.126, 0.07], [0.102 * (h.p.width ?? 1), 0.128, 0.0], [0.103 * (h.p.width ?? 1), 0.112, -0.03]], 0.0015));
  return h.headPart('metal', union(ring, bridge, arm), [-0.12, 0.07, -0.05, 0.12, 0.16, 0.12], 0.0014, 2200, { noOcclude: true });
}

const earrings = (h: HeadCtx, long: number, slot: Slot): Part => {
  const x = 0.103 * (h.p.width ?? 1);
  const s = mirror(union(sphere([x, 0.074, -0.004], 0.0055), cone([x, 0.066, -0.004], [x, 0.066 - long, -0.004], 0.0012), rotZ(box([x, 0.058 - long, -0.004], [0.0065, 0.0065, 0.003], 0.0015), [x, 0.058 - long, -0.004], Math.PI / 4)));
  return h.headPart(slot, s, [-0.125, 0.04 - long, -0.02, 0.125, 0.09, 0.012], 0.0016, 520, { noOcclude: true });
};

// ————————————————————————————————————————————————— Distribution des rôles

const CAST: Def[] = [
  {
    id: 'lea', body: FEMALE, nails: true,
    head: { width: 0.95, jaw: 0.82, chin: 0.86, cheek: 1.02, noseL: 0.72, noseW: 0.8, noseUp: 0.005, eyeR: 0.0288, lip: 1.12, brow: 0.8, lash: true, ear: 0.85 },
    hair: (h) => {
      // Carré court des années vingt, frange droite.
      const vol = blend(0.04, inflate(h.skull, 0.017), ellipsoid([0, 0.09, -0.028], [0.114, 0.095, 0.092]));
      const st = strands(34, 0.0022);
      const faceHole = ellipsoid([0, 0.055, 0.115], [0.074, 0.094, 0.105]);
      const s: Sdf = (x, y, z) => {
        const bottom = 0.022 + 0.018 * smoothstep(-0.02, -0.09, z) - 0.012 * smoothstep(0.0, 0.05, z);
        const tuck = 0.010 * smoothstep(0.055, 0.02, y);
        return smax(smax(vol(x, y, z) + tuck + st(x, y, z), bottom - y, 0.01), -faceHole(x, y, z), 0.008);
      };
      const band = (x: number, y: number, z: number) => smax(Math.abs(vol(x, y, z) - 0.0012) - 0.0024, Math.max(Math.abs(y - 0.176 - z * 0.12) - 0.0115), 0.002);
      return [h.headPart('hair', s, HB, 0.003, 4200), h.headPart('accent', band, HB, 0.003, 1300), earrings(h, 0.02, 'metal')];
    },
    outfit: (c) => {
      const scoop = ellipsoid([0, 1.375, 0.06], [0.082, 0.115, 0.12]);
      return [
        neckSkin(c, false), ...shirtFront(c, null, 'none', 'shirt', scoop),
        ...jacket(c, { yB: 1.09, w: 0.088, lapel: 'shawl', buttons: 'metal', cuffs: false, sleeve: 0.03 }),
        ...necklace(c, 1.385, 0.062, 0.0052, 0.06, 'pearl'), trousers(c, 0.012, 0.035), shoes(c, true),
      ];
    },
  },
  {
    id: 'marcel', body: { ...MALE, belly: 0.9, waist: 1.12, hip: 1.06, neck: 1.08 },
    head: { width: 1.05, jaw: 1.18, chin: 1.0, cheek: 1.16, noseL: 1.12, noseW: 1.35, eyeR: 0.0248, brow: 1.5, ear: 1.18, lip: 0.62 },
    hair: (h) => {
      const st = strands(40, 0.002);
      const s: Sdf = (x, y, z) => {
        const crown = Math.max(y - 0.168 - 0.02 * smoothstep(0.02, -0.08, z), (z - 0.022) * 0.8);
        return smax(smax(h.skull(x, y, z) - 0.013 + st(x, y, z), hairline(0.3, 0.085, 0.03)(x, y, z), 0.008), crown, 0.014);
      };
      return [h.headPart('hair', s, HB, 0.003, 2600), moustache(h, 0.045, 0.0085, 0.008), glasses(h, 0.0225, 2.2)];
    },
    outfit: (c) => [neckSkin(c, false), ...shirtFront(c, 0.013, 'shirt'), cuffs(c, 0.0125, foreLen - 0.045, foreLen - 0.008, 'shirt'),
      ...vest(c, 1.17), bowTie(c), garters(c), trousers(c, 0.012, 0.012), shoes(c, false)],
  },
  {
    id: 'ines', body: { ...FEMALE, shoulder: 0.15 }, nails: true,
    head: { width: 0.97, jaw: 0.9, chin: 0.9, cheek: 1.08, noseL: 0.72, noseW: 1.28, eyeR: 0.0282, lip: 1.45, brow: 0.95, lash: true, ear: 0.85 },
    hair: (h) => {
      // Grande coiffure bouclée.
      const vol = blend(0.05, ellipsoid([0, 0.186, -0.026], [0.146, 0.126, 0.136]), mirror(ellipsoid([0.095, 0.115, -0.03], [0.064, 0.085, 0.078])));
      const faceHole = ellipsoid([0, 0.07, 0.125], [0.078, 0.088, 0.118]);
      const s: Sdf = (x, y, z) => smax(vol(x, y, z) - 0.021 * cells3(x * 30, y * 30, z * 30) + 0.006 - 0.004 * cells3(x * 70, y * 70, z * 70), -faceHole(x, y, z), 0.014);
      return [h.headPart('hair', s, [-0.2, -0.02, -0.21, 0.2, 0.36, 0.15], 0.0042, 6800), earrings(h, 0.026, 'metal')];
    },
    outfit: (c) => [...shirtFront(c, null, 'turtle'), ...jacket(c, { yB: 1.10, w: 0.08, lapel: 'peak', buttons: 'metal', square: false, cuffs: false, sleeve: 0.026 }),
      ...necklace(c, 1.335, 0.075, 0.006, 0.13, 'metal'), trousers(c, 0.012, 0.03), shoes(c, true)],
  },
  {
    id: 'victor', body: { ...MALE, shoulder: 0.172, waist: 0.94 },
    head: { width: 0.97, jaw: 1.04, chin: 1.1, cheek: 0.86, noseL: 1.12, noseW: 0.92, eyeR: 0.0256, brow: 1.15, browTilt: 0.45, long: 1.06, lip: 0.62 },
    hair: (h) => {
      // Cheveux gominés, raie sur le côté.
      const s: Sdf = (x, y, z) => 0.0011 * Math.sin((x * 0.96 + z * 0.12) * 300)
        + 0.006 * Math.exp(-(((x - 0.042) / 0.0035) ** 2)) * smoothstep(0.17, 0.2, y);
      const line: Sdf = (x, y, z) => hairline(0.197 - 0.010 * Math.exp(-((x / 0.022) ** 2)) + 0.012 * Math.exp(-(((Math.abs(x) - 0.06) / 0.022) ** 2)), 0.098, 0.022)(x, y, z);
      const vol = blend(0.04, inflate(h.skull, 0.009), ellipsoid([-0.01, 0.215, 0.005], [0.082, 0.052, 0.098]));
      const cap: Sdf = (x, y, z) => smax(vol(x, y, z) + s(x, y, z), line(x, y, z), 0.014);
      return [h.headPart('hair', cap, HB, 0.003, 3600), moustache(h, 0.030, 0.0034, 0.001)];
    },
    outfit: (c) => [neckSkin(c, false), ...shirtFront(c, null, 'stand'), ...jacket(c, { yB: 1.05, w: 0.07, lapel: 'peak', buttons: 'topTrim', square: true }),
      bowTie(c), trousers(c, 0.011, 0.008), shoes(c, false)],
  },
  {
    id: 'zoe', body: { ...FEMALE, chest: 0.84, shoulder: 0.142 }, nails: true,
    head: { width: 1.0, jaw: 0.8, chin: 0.78, cheek: 1.2, noseL: 0.6, noseW: 0.92, noseUp: 0.003, eyeR: 0.0285, lip: 1.0, brow: 0.8, lash: true, ear: 0.9 },
    hair: (h) => {
      const st = strands(30, 0.0016);
      const flow: Sdf = (x, y, z) => 0.0017 * Math.sin(Math.atan2(x, y - 0.12) * 40) + st(x, y, z) * 0.3;
      const cap = capHair(h, 0.0135, 0.178, 0.06, 0.018, flow, 3200);
      const bun = (cx: number): Sdf => (x, y, z) => ellipsoid([cx, 0.268, -0.045], [0.044, 0.041, 0.044])(x, y, z)
        - 0.0022 * Math.sin((Math.atan2(y - 0.268, x - cx) + (z + 0.045) * 26) * 7);
      const lock = mirror(tube([[0.071, 0.186, 0.066], [0.090, 0.145, 0.060], [0.096, 0.09, 0.044], [0.090, 0.045, 0.042]], (t) => 0.0095 * (1 - 0.65 * t)));
      const tieB = union(torusY([0.062, 0.232, -0.044], 0.024, 0.006), torusY([-0.062, 0.232, -0.044], 0.024, 0.006));
      return [cap, h.headPart('hair', union(bun(0.062), bun(-0.062)), [-0.13, 0.2, -0.11, 0.13, 0.33, 0.02], 0.003, 2200),
        h.headPart('hair', lock, [-0.12, 0.02, 0.01, 0.12, 0.21, 0.09], 0.0024, 900),
        h.headPart('accent', tieB, [-0.11, 0.21, -0.09, 0.11, 0.26, 0.0], 0.0028, 700)];
    },
    outfit: (c) => {
      const vneck = opening(1.24, 0.06, 0.05);
      return [neckSkin(c, false), ...shirtFront(c, 0.015, 'none', 'top', vneck), cuffs(c, 0.0155, foreLen - 0.04, foreLen - 0.01, 'topTrim'),
        scarf(c), sash(c), trousers(c, 0.012, 0.034, 'trousers', false), shoes(c, true), ...necklace(c, 1.36, 0.058, 0.0038, 0.045, 'metal')];
    },
  },
  {
    id: 'omar', body: { ...MALE, shoulder: 0.176, chest: 1.08, arm: 1.08, neck: 1.08 },
    head: { width: 1.02, jaw: 1.14, chin: 1.08, cheek: 0.95, noseL: 1.0, noseW: 1.3, eyeR: 0.0258, brow: 1.35, lip: 0.95 },
    hair: (h) => [
      capHair(h, 0.0085, 0.184, 0.095, 0.022, (x, y, z) => -0.0022 * cells3(x * 120, y * 120, z * 120), 3000), beard(h, 0.0105),
    ],
    outfit: (c) => [...shirtFront(c, null, 'turtle'), ...jacket(c, { yB: 1.10, w: 0.085, lapel: 'peak', double: false, buttons: 'metal', square: true, cuffs: false, sleeve: 0.018 }),
      trousers(c, 0.012, 0.008), shoes(c, false)],
  },
  {
    id: 'hugo', body: { ...MALE, chest: 0.94, waist: 0.92, shoulder: 0.162 },
    head: { width: 0.98, jaw: 0.94, chin: 0.92, cheek: 1.0, noseL: 0.9, noseW: 1.05, noseUp: 0.002, eyeR: 0.027, brow: 1.1, ear: 1.1, lip: 0.62 },
    hair: (h) => {
      const hr = capHair(h, 0.012, 0.18, 0.075, 0.014, strands(26, 0.003), 2400);
      // Feutre mou à bord relevé.
      const tilt = (s: Sdf) => rotZ(rotX(s, [0, 0.19, 0], -0.10), [0, 0.19, 0], 0.07);
      const crown: Sdf = (x, y, z) => {
        const e = Math.hypot(x / 0.112, (z + 0.012) / 0.126);
        const top = 0.292 - 0.022 * Math.exp(-((x / 0.022) ** 2)) - 0.012 * smoothstep(0.0, 0.1, z) - 0.02 * smoothstep(0.5, 1, e);
        const taper = 1 - 0.14 * smoothstep(0.19, 0.29, y);
        const pinch = 0.05 * Math.exp(-(((Math.abs(x) - 0.09) / 0.03) ** 2) - ((z - 0.085) / 0.04) ** 2 - ((y - 0.262) / 0.035) ** 2);
        return smax(smax((e - taper + pinch * 4) * 0.105, y - top, 0.02), 0.186 - y, 0.004);
      };
      const brim: Sdf = (x, y, z) => {
        const e = Math.hypot(x / 0.112, (z + 0.012) / 0.126);
        const lift = 0.192 + 0.03 * smoothstep(1.1, 1.65, e) * (0.45 + 0.55 * Math.min(1, Math.abs(x) / 0.1)) - 0.018 * smoothstep(0.08, 0.2, z);
        return smax(Math.abs(y - lift) * 0.85 - 0.0024, (e - 1.52) * 0.11, 0.003);
      };
      const band: Sdf = (x, y, z) => {
        const e = Math.hypot(x / 0.112, (z + 0.012) / 0.126);
        return smax(Math.abs((e - 1.0 + 0.14 * smoothstep(0.19, 0.29, y)) * 0.105 - 0.001) - 0.0026, Math.max(0.194 - y, y - 0.218), 0.0015);
      };
      const HX: Box = [-0.2, 0.15, -0.23, 0.2, 0.34, 0.21];
      return [hr, h.headPart('hat', tilt(blend(0.006, crown, brim)), HX, 0.0034, 4200), h.headPart('hatBand', tilt(band), HX, 0.003, 1500)];
    },
    outfit: (c) => {
      const base: Sdf = (x, y, z) => smin(c.torso(x, y, z), c.neck(x, y, z), 0.045);
      const susp: Sdf = (x, y, z) => smax(Math.abs(base(x, y, z) - 0.0085) - 0.0028, Math.max(Math.abs(Math.abs(x) - 0.068 + (z < 0 ? 0.02 : 0)) - 0.0125, 0.93 - y), 0.002);
      return [neckSkin(c, false), ...shirtFront(c, 0.014, 'shirt'), cuffs(c, 0.0135, foreLen - 0.045, foreLen - 0.008, 'shirt'),
        c.part('accent', susp, TORSO_BOX, 0.004, 2000), longTie(c, 1.0), trousers(c, 0.013, 0.014, 'trousers', false), shoes(c, false)];
    },
  },
  {
    id: 'colette', body: { ...FEMALE, shoulder: 0.144, bust: 1 }, gloves: true, bareArms: true,
    head: { width: 0.95, jaw: 0.86, chin: 0.9, cheek: 0.98, noseL: 0.9, noseW: 0.82, eyeR: 0.0272, lip: 1.15, brow: 0.6, browTilt: 0.3, lash: true, long: 1.02, ear: 0.9 },
    hair: (h) => {
      // Ondulations crantées et chignon bas.
      const wave: Sdf = (x, y, z) => {
        const u = y * 0.9 + Math.sin(Math.atan2(x, z + 0.02) * 2.2) * 0.012;
        return -0.0048 * Math.sin(u * 190) * smoothstep(0.24, 0.2, y) + 0.0008 * Math.sin(Math.atan2(x, z) * 60);
      };
      const line = hairline(0.176, 0.052, 0.012);
      const vol = blend(0.03, inflate(h.skull, 0.015), mirror(ellipsoid([0.082, 0.10, 0.0], [0.026, 0.05, 0.045])));
      const s: Sdf = (x, y, z) => smax(vol(x, y, z) + wave(x, y, z), smax(line(x, y, z), z > 0.02 ? 0.082 + (z - 0.02) * 0.4 - Math.abs(x) - Math.max(0, y - 0.15) * 1.8 : -1, 0.01), 0.01);
      const knot: Sdf = (x, y, z) => ellipsoid([0, 0.062, -0.122], [0.052, 0.04, 0.036])(x, y, z) - 0.0024 * Math.sin((Math.atan2(y - 0.062, x) + z * 24) * 6);
      const comb = (x: number, y: number, z: number) => {
        const a = Math.atan2(y - 0.17, z + 0.0), r = Math.hypot(y - 0.17, z);
        return Math.max(Math.abs(x - 0.116 - 0.002) - 0.0025, r - 0.026 + 0.005 * Math.abs(Math.sin(a * 5)));
      };
      return [h.headPart('hair', s, HB, 0.003, 5200), h.headPart('hair', knot, [-0.07, 0.0, -0.18, 0.07, 0.12, -0.07], 0.003, 900),
        h.headPart('metal', comb, [0.1, 0.13, -0.04, 0.13, 0.21, 0.04], 0.0018, 700), earrings(h, 0.03, 'pearl')];
    },
    outfit: (c) => {
      const neckline = ellipsoid([0, 1.405, 0.03], [0.105, 0.135, 0.17]);
      const base: Sdf = (x, y, z) => smin(c.torso(x, y, z), c.neck(x, y, z), 0.045);
      const op = neckline;
      const dress: Sdf = (x, y, z) => smax(smax(base(x, y, z) - 0.010, Math.abs(x) - 0.128 - 0.06 * smoothstep(1.27, 1.12, y), 0.004), 0.80 - y, 0.004);
      const trim: Sdf = (x, y, z) => smax(Math.abs(base(x, y, z) - 0.0105) - 0.003, Math.max(Math.abs(op(x, y, z) - 0.006) - 0.007, Math.abs(x) - 0.128 - 0.06 * smoothstep(1.27, 1.12, y)), 0.002);
      const t = armAxis(c);
      const glove: Sdf = (x, y, z) => smax(c.arms(x, y, z) - 0.0035 - 0.001 * Math.sin(t(x, y) * 160 + z * 60), Math.max(t(x, y) - foreLen - 0.004, -0.045 - t(x, y)), 0.003);
      return [neckSkin(c, true), c.part('top', cut(dress, op, 0.003), TORSO_BOX, 0.005, 3600), c.part('metal', trim, TORSO_BOX, 0.0034, 2200),
        c.part('accent', glove, [-0.56, 0.9, -0.12, 0.56, 1.24, 0.12], 0.0042, 2200),
        ...necklace(c, 1.40, 0.055, 0.0058, 0.02, 'pearl', true), ...necklace(c, 1.37, 0.07, 0.0058, 0.09, 'pearl', true),
        trousers(c, 0.012, 0.05, 'top', false), shoes(c, true)];
    },
  },
];

function garters(c: Ctx): Part {
  const S = c.rest.upperL!;
  const u = (x: number, y: number) => (Math.abs(x) - S[0]) * ARM_DIR[0] + (y - S[1]) * ARM_DIR[1];
  const s: Sdf = (x, y, z) => smax(Math.abs(c.arms(x, y, z) - 0.013) - 0.004, Math.abs(u(x, y) - 0.17) - 0.009, 0.003);
  return c.part('accent', s, [-0.4, 1.1, -0.12, 0.4, 1.32, 0.12], 0.003, 1000);
}
function sash(c: Ctx): Part {
  const s: Sdf = (x, y, z) => smax(Math.abs(c.torso(x, y, z) - 0.011 - 0.0012 * Math.sin(y * 420)) - 0.005, Math.abs(y - 1.03) - 0.032, 0.004);
  return c.part('accent', s, TORSO_BOX, 0.0045, 1600);
}
function scarf(c: Ctx): Part {
  const nr = 0.052 * c.b.neck;
  const s: Sdf = (x, y, z) => {
    const a = Math.atan2(x, z + 0.013);
    const r = Math.hypot(x, z + 0.013);
    const yc = 1.378 - 0.012 * Math.cos(a);
    return Math.hypot((r - nr - 0.008) * 1.2, (y - yc) * 0.62) - 0.009 - 0.0014 * Math.sin(a * 3 + y * 260);
  };
  const knot = union(ellipsoid([0.034, 1.366, 0.047], [0.0125, 0.011, 0.012]), cone([0.036, 1.36, 0.052], [0.052, 1.325, 0.066], 0.007, 0.0125), cone([0.030, 1.36, 0.054], [0.026, 1.318, 0.075], 0.007, 0.012));
  return c.part('accent', blend(0.006, s, knot), [-0.09, 1.3, -0.09, 0.09, 1.43, 0.1], 0.0026, 1500, { weights: () => [['neck', 0.45], ['chest', 0.55]] });
}

// ————————————————————————————————————————————————— Assemblage et écriture

function bake(def: Def): void {
  const t0 = Date.now();
  const { ctx, parts: headParts } = buildHead(def.head);
  const build: Build = { shoulder: def.body.shoulder, height: 1 };
  const rest = restPositions(build, ctx.anchors);
  const c = buildBody(def.body, rest);
  const parts: Part[] = [...headParts, ...def.hair(ctx), ...def.outfit(c), ...hands(c, def.gloves ? 'accent' : 'skin', def.nails ?? false)];

  const boxes = parts.map((p) => p.box);
  const all: Sdf = (x, y, z) => {
    let d = 0.2;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!;
      if (p.noOcclude) continue;
      const b = boxes[i]!;
      const m = 0.06;
      if (x < b[0] - m || y < b[1] - m || z < b[2] - m || x > b[3] + m || y > b[4] + m || z > b[5] + m) continue;
      d = Math.min(d, p.sdf(x, y, z));
    }
    return d;
  };

  const chunks: { pos: Float32Array; nor: Float32Array; idx: Uint32Array; part: Part }[] = [];
  let nv = 0, ni = 0;
  for (const p of parts) {
    let m;
    try {
      m = meshSdf(p.sdf, p.box, p.h, Math.round(p.tris * (p.slot === 'skin' ? 0.85 : 0.62)));
    } catch (e) {
      throw new Error(`${def.id}/${p.slot} : ${(e as Error).message}`);
    }
    const nor = sdfNormals(p.sdf, m.pos, p.h * 0.45);
    chunks.push({ pos: m.pos, nor, idx: m.idx, part: p });
    nv += m.pos.length / 3;
    ni += m.idx.length;
  }
  if (nv > 65535) throw new Error('Trop de sommets');
  const pos = new Int16Array(nv * 3), nor = new Int8Array(nv * 4), extra = new Uint8Array(nv * 4);
  const si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), idx = new Uint16Array(ni);
  let v = 0, q = 0;
  for (const { pos: P, nor: N, idx: I, part } of chunks) {
    const base = v;
    const slot = SLOTS.indexOf(part.slot);
    for (let i = 0; i < P.length / 3; i++, v++) {
      const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
      const nx = N[i * 3]!, ny = N[i * 3 + 1]!, nz = N[i * 3 + 2]!;
      pos.set([Math.round(x * 16000), Math.round((y - 1) * 16000), Math.round(z * 16000)], v * 3);
      nor.set([Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0], v * 4);
      let ao = 0;
      if (part.slot !== 'eye') {
        for (const s of [0.006, 0.014, 0.028, 0.05]) ao += Math.max(0, s - all(x + nx * s, y + ny * s, z + nz * s)) / s;
      }
      const occ = clamp(1 - ao * 0.25, 0, 1);
      extra.set([slot, Math.round(occ * 255), Math.round(clamp(part.tint?.(x, y, z) ?? 0, 0, 1) * 255), 0], v * 4);
      const w = part.weights(x, y, z).filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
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
  const header = JSON.stringify({ v: 1, id: def.id, build, face: ctx.anchors, nv, ni });
  const hb = Buffer.from(header.padEnd(Math.ceil(header.length / 4) * 4 + 4 - (Math.ceil(header.length / 4) * 4) % 4, ' '));
  const posPad = Buffer.alloc((4 - (pos.byteLength % 4)) % 4);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(hb.length);
  const raw = Buffer.concat([len, hb, Buffer.from(pos.buffer), posPad, Buffer.from(nor.buffer), Buffer.from(extra.buffer), Buffer.from(si.buffer), Buffer.from(sw.buffer), Buffer.from(idx.buffer)]);
  mkdirSync('public/models', { recursive: true });
  const gz = gzipSync(raw, { level: 9 });
  writeFileSync(`public/models/${def.id}.bin`, gz);
  console.log(`${def.id.padEnd(8)} ${nv} sommets, ${ni / 3} triangles, ${(gz.length / 1024).toFixed(0)} Ko, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

await MeshoptSimplifier.ready;
const only = process.argv.slice(2);
void BONES;
void shell;
for (const def of CAST) if (only.length === 0 || only.includes(def.id)) bake(def);
