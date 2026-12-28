import { asset } from '../asset';
import {
  Bone, BufferAttribute, BufferGeometry, Color, FrontSide, MeshPhysicalMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Sphere, Vector2, Vector3, Vector4,
  Matrix4, type WebGLProgramParametersWithUniforms,
} from 'three';
import { castById, PATTERN, type CastMember, type Finish } from './cast';
import { BONES, SLOTS, parentOf, restPositions, type Build, type FaceAnchors, type Slot, type V3 } from './skeleton';

interface ModelData {
  build: Build;
  face: FaceAnchors;
  position: Float32Array;
  normal: Int8Array;
  extra: Uint8Array;
  skinIndex: Uint8Array;
  skinWeight: Uint8Array;
  index: Uint16Array;
  /** Nombre d'indices opaques ; le reste forme les verres teintés. */
  opaque: number;
}

const cache = new Map<string, Promise<ModelData>>();

export function loadModel(id: string): Promise<ModelData> {
  let p = cache.get(id);
  if (!p) {
    p = fetchModel(id);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

export async function fetchGz(path: string): Promise<ArrayBuffer> {
  const res = await fetch(asset(path));
  if (!res.ok || !res.body) throw new Error(`Ressource introuvable : ${path} (${res.status})`);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

async function fetchModel(id: string): Promise<ModelData> {
  const buf = await fetchGz(`models/${id}.bin`);
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as {
    build: Build; face: FaceAnchors; nv: number; ni: number; opaque: number;
  };
  const { nv, ni } = head;
  let o = 4 + hl;
  const q = new Int16Array(buf, o, nv * 3);
  o += nv * 6;
  o += (4 - ((nv * 6) % 4)) % 4;
  const position = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) position[i] = q[i]! / 16000 + (i % 3 === 1 ? 1 : 0);
  const take = () => {
    const a = new Uint8Array(buf, o, nv * 4);
    o += nv * 4;
    return a;
  };
  const nor = take();
  const extra = take();
  const skinIndex = take();
  const skinWeight = take();
  return {
    build: head.build, face: head.face, position, normal: new Int8Array(nor.buffer, nor.byteOffset, nv * 4), extra, skinIndex,
    skinWeight, index: new Uint16Array(buf, o, ni), opaque: head.opaque,
  };
}

function finishFor(m: CastMember, outfit: number, slot: Slot): Finish {
  const pal = m.outfits[outfit]!.palette;
  if (pal[slot]) return pal[slot];
  switch (slot) {
    case 'skin': case 'nose': return { color: m.skin, rough: 0.56, rim: 0.35, pattern: 'skin' };
    case 'lid': return { color: new Color(m.skin).multiplyScalar(0.86).getHex(), rough: 0.55, rim: 0.3, pattern: 'skin' };
    case 'lips': return { color: m.lips, rough: 0.34, rim: 0.3 };
    case 'mouth': return { color: 0x2a0a0a, rough: 0.7 };
    case 'teeth': return { color: 0xfbf5e8, rough: 0.22 };
    case 'tongue': return { color: 0xc8504c, rough: 0.4 };
    case 'eye': return { color: 0xf8f2e8, rough: 0.12, pattern: 'eye' };
    case 'hair': return { color: m.hair, rough: 0.66, rim: 0.7, pattern: 'hair' };
    case 'hair2': return { color: new Color(m.hair).lerp(new Color(0x2a1c18), 0.7).getHex(), rough: 0.8, rim: 0.2, pattern: 'shaved' };
    case 'brow': return { color: m.brow ?? m.hair, rough: 0.75, rim: 0.2 };
    case 'beard': return { color: m.beard ?? m.hair, rough: 0.6, rim: 0.4, pattern: 'hair' };
    case 'lash': return { color: 0x140d0b, rough: 0.6 };
    default: return pal.top ?? { color: 0x888888 };
  }
}

export interface BuiltModel {
  mesh: SkinnedMesh;
  bones: Record<string, Bone>;
  rest: Record<string, V3>;
  build: Build;
  face: FaceAnchors;
  member: CastMember;
  material: MeshStandardMaterial;
}

export async function buildModel(id: string, outfit: number): Promise<BuiltModel> {
  const member = castById(id);
  outfit = Math.min(Math.max(0, Math.floor(outfit) || 0), member.outfits.length - 1);
  const data = await loadModel(`${member.id}-${outfit}`);
  const nv = data.position.length / 3;
  const color = new Uint8Array(nv * 4);
  const mat = new Uint8Array(nv * 4);
  const finishes = SLOTS.map((s) => {
    const f = finishFor(member, outfit, s);
    const c = new Color(f.color).convertLinearToSRGB(); // valeurs sRGB conservées, décodées dans le shader
    return { r: c.r, g: c.g, b: c.b, f };
  });
  for (let i = 0; i < nv; i++) {
    const { r, g, b, f } = finishes[data.extra[i * 4]!]!;
    color.set([r * 255, g * 255, b * 255, data.extra[i * 4 + 1]!], i * 4);
    mat.set([(f.rough ?? 0.8) * 255, (f.metal ?? 0) * 255, (f.rim ?? 0) * 255, PATTERN[f.pattern ?? 'plain']], i * 4);
  }
  const tint = new Uint8Array(nv * 2);
  for (let i = 0; i < nv; i++) tint.set([data.extra[i * 4 + 2]!, data.extra[i * 4 + 3]!], i * 2);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data.position, 3));
  g.setAttribute('normal', new BufferAttribute(data.normal, 4, true));
  g.setAttribute('aColor', new BufferAttribute(color, 4, true));
  g.setAttribute('aMat', new BufferAttribute(mat, 4, false));
  g.setAttribute('aTint', new BufferAttribute(tint, 2, true));
  g.setAttribute('skinIndex', new BufferAttribute(data.skinIndex, 4));
  g.setAttribute('skinWeight', new BufferAttribute(data.skinWeight, 4, true));
  g.setIndex(new BufferAttribute(data.index, 1));
  g.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.4);

  const rest = restPositions(data.build, data.face);
  const bones: Record<string, Bone> = {};
  const list = BONES.map((name) => {
    const b = new Bone();
    b.name = name;
    bones[name] = b;
    return b;
  });
  for (const name of BONES) {
    const parent = parentOf(name);
    const p = rest[name]!;
    const q = parent ? rest[parent]! : ([0, 0, 0] as V3);
    bones[name]!.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (parent) bones[parent]!.add(bones[name]!);
  }
  const inverses = BONES.map((n) => new Matrix4().makeTranslation(-rest[n]![0], -rest[n]![1], -rest[n]![2]));
  const material = characterMaterial(member, outfit, data.face, data.build);
  const mesh = new SkinnedMesh(g, material);
  mesh.add(bones.hips!);
  mesh.bind(new Skeleton(list, inverses), new Matrix4());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  g.setDrawRange(0, data.opaque);
  if (data.opaque < data.index.length) {
    // Verres ambrés : même squelette, matière translucide.
    const lg = new BufferGeometry();
    for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) lg.setAttribute(n, g.getAttribute(n));
    lg.setIndex(g.index);
    lg.setDrawRange(data.opaque, data.index.length - data.opaque);
    lg.boundingSphere = g.boundingSphere;
    const glass = new SkinnedMesh(lg, new MeshPhysicalMaterial({ color: 0x9a5208, transparent: true, opacity: 0.6, roughness: 0.34, specularIntensity: 0.3, metalness: 0, side: FrontSide, depthWrite: false, envMapIntensity: 0.8, flatShading: true }));
    glass.bind(mesh.skeleton, new Matrix4());
    glass.frustumCulled = false;
    mesh.add(glass);
  }
  return { mesh, bones, rest, build: data.build, face: data.face, member, material };
}

function characterMaterial(member: CastMember, outfit: number, face: FaceAnchors, build: Build): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 });
  const uniforms = {
    uEye: { value: new Vector4(face.eye[0], face.eye[1] + build.chinY, face.eye[2] + build.headZ, face.eyeR) },
    uIris: { value: new Color(member.iris) },
    uPrint: { value: new Color(member.outfits[outfit]!.print ?? 0xcfc4b0) },
    uSkin: { value: new Color(member.skin) },
    uFreckle: { value: member.freckles ?? 0 },
    uArm: { value: new Vector2(build.shoulder[0], build.shoulder[1]) },
    /** Lumière chaude des appliques, pour qui se tient loin du lustre. */
    uAmbient: { value: 0 },
    /** Vue subjective. 1 : avant-bras et mains seuls (corps relevé) ; 2 : bras et jambes, sans le buste. */
    uArmsOnly: { value: 0 },
    uElbow: { value: build.upper },
    uHip: { value: build.hipY },
  };
  m.userData.armsOnly = uniforms.uArmsOnly;
  m.userData.ambient = uniforms.uAmbient;
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aColor; attribute vec4 aMat; attribute vec2 aTint;
        varying vec4 vCol; varying vec4 vMat; varying vec2 vTint; varying vec3 vRest;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCol = aColor; vMat = aMat; vTint = aTint; vRest = position;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vCol; varying vec4 vMat; varying vec2 vTint; varying vec3 vRest;
        uniform vec4 uEye; uniform vec3 uIris; uniform vec3 uPrint; uniform vec3 uSkin; uniform float uFreckle; uniform float uAmbient; uniform float uArmsOnly; uniform float uElbow; uniform float uHip; uniform vec2 uArm;
        // Coordonnées du tissu en mètres : autour du buste, ou le long des manches.
        vec2 clothUv(vec3 p){
          float u = (abs(p.x) - uArm.x) * 0.643 - (p.y - uArm.y) * 0.766;
          float across = (abs(p.x) - uArm.x) * 0.766 + (p.y - uArm.y) * 0.643;
          if (u > 0.02 && across > -0.075 && abs(p.x) > uArm.x) return vec2(across * 0.6 + p.z + 0.4, -u);
          return vec2(p.z > 0.0 ? p.x : 0.9 - p.x, p.y);
        }
        float chHash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float chNoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(chHash(i),chHash(i+vec3(1,0,0)),f.x),mix(chHash(i+vec3(0,1,0)),chHash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(chHash(i+vec3(0,0,1)),chHash(i+vec3(1,0,1)),f.x),mix(chHash(i+vec3(0,1,1)),chHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float gRim; float gAo;`)
      .replace('#include <color_fragment>', `
        if (uArmsOnly > 0.5 && !(uArmsOnly > 1.5 && vRest.y < uHip && abs(vRest.x) < uArm.x + 0.05) && (abs(vRest.x) < uArm.x || (abs(vRest.x) - uArm.x) * 0.643 - (vRest.y - uArm.y) * 0.766 < uElbow * (uArmsOnly > 1.5 ? 0.3 : 0.9))) discard;
        vec3 base = pow(vCol.rgb, vec3(2.2));
        int pat = int(vMat.w + 0.5);
        float rough = vMat.x / 255.0; float metal = vMat.y / 255.0; gRim = vMat.z / 255.0;
        gAo = vCol.a;
        float dist = length(vViewPosition);
        float detail = 1.0 - smoothstep(1.2, 3.2, dist);
        if (pat == 1) {
          base = mix(base, base * vec3(1.12, 0.66, 0.58), vTint.x * 0.75);
          if (uFreckle > 0.0) {
            vec3 fc = floor(vRest * 165.0), fp = fract(vRest * 165.0) - 0.5;
            float on = step(0.62, chHash(fc)) * smoothstep(0.25, 0.7, vTint.x);
            base = mix(base, base * vec3(0.62, 0.40, 0.30), on * (1.0 - smoothstep(0.20, 0.42, length(fp.xy))) * 0.85);
          }
        } else if (pat == 2) {
          base *= 0.62 + 0.55 * vCol.a;
          rough = mix(rough, 0.36, vCol.a * 0.4);
        } else if (pat == 3) {
          vec3 q = vRest * 900.0;
          base *= 1.0 + detail * 0.07 * (sin(q.x + q.y) * sin(q.y - q.x + q.z));
        } else if (pat == 4) {
          vec2 c = clothUv(vRest);
          float w = abs(fract(c.x * 46.0) - 0.5);
          base = mix(base, uPrint, (1.0 - smoothstep(0.04, 0.10, w)) * 0.42);
        } else if (pat == 5) {
          float rib = sin(clothUv(vRest).x * 900.0);
          base *= 0.95 + 0.09 * rib * detail;
        } else if (pat == 6) {
          base *= 0.90 + 0.20 * chNoise(vRest * vec3(38.0, 16.0, 38.0));
        } else if (pat == 7) {
          vec3 e = vRest - vec3(vRest.x > 0.0 ? uEye.x : -uEye.x, uEye.y, uEye.z);
          e /= uEye.w;
          float r = length(e.xy);
          if (e.z < 0.0) r = 2.0;
          vec3 iris = uIris * (0.8 + 0.9 * smoothstep(0.1, -0.35, e.y));
          iris = mix(iris, uIris * 0.22, smoothstep(0.38, 0.50, r));
          vec3 white = base * mix(vec3(1.0), vec3(0.88, 0.70, 0.64), smoothstep(0.62, 1.0, r));
          white *= 1.0 - 0.40 * smoothstep(0.12, 0.62, e.y);
          base = mix(iris, white, smoothstep(0.50, 0.54, r));
          base = mix(vec3(0.006), base, smoothstep(0.245, 0.28, r));
          rough = 0.10;
        } else if (pat == 9) {
          float n = chHash(floor(vRest * 420.0));
          vec2 c = clothUv(vRest);
          vec2 g = abs(fract(c * vec2(17.0, 15.0)) - 0.5);
          float l = max(1.0 - smoothstep(0.012, 0.03, g.x), 1.0 - smoothstep(0.012, 0.03, g.y));
          base *= 0.84 + 0.34 * mix(0.5, n, detail);
          base = mix(base, base * 1.7 + 0.02, l * 0.35);
        } else if (pat == 10) {
          float row = floor(vRest.y * 110.0);
          vec2 g = vec2(atan(vRest.x, vRest.z) * 20.0 + mod(row, 2.0) * 0.5, vRest.y * 110.0);
          float d = length(fract(g) - 0.5);
          float a = fract(atan(vRest.x, vRest.z) * 1.9099 + 0.5) - 0.5;
          float fan = length(vec2(a * 0.52, fract(vRest.y * 5.2) * 0.19));
          float arcs = 1.0 - smoothstep(0.10, 0.22, abs(fract(fan * 22.0) - 0.5));
          base *= 0.72 + 0.5 * (1.0 - smoothstep(0.2, 0.5, d));
          base = mix(base, uPrint * 0.85, arcs * 0.55);
          rough = mix(0.5, 0.2, pow(chHash(vec3(floor(g), 1.0)), 6.0));
        } else if (pat == 11 || pat == 12) {
          vec2 c = clothUv(vRest) * (pat == 11 ? 7.0 : 11.0);
          c.y += 0.5 * mod(floor(c.x), 2.0);
          vec2 id = floor(c), p = fract(c) - 0.5;
          float h = chHash(vec3(id, 2.0)) * 6.283;
          float d;
          if (pat == 11) {
            float s = 0.35 * (h / 6.283 - 0.5); p = mat2(cos(s), -sin(s), sin(s), cos(s)) * p;
            vec2 q = p - vec2(0.0, 0.10);
            float rr = length(q), an = atan(q.x, q.y);
            an += sign(q.x) * -rr * 1.5;
            float da = (fract(an * 1.1141 + 0.5) - 0.5) / 1.1141;
            float R = 0.40 - 0.05 * abs(an) / 3.14;
            d = abs(rr * sin(da)) - 0.062 * sin(3.1416 * clamp(rr / R * 0.94 + 0.03, 0.0, 1.0));
            d = max(d, rr - R);
            d = min(d, max(abs(p.x + 0.10 * (p.y - 0.1) * (p.y - 0.1) * 4.0) - 0.024, max(p.y - 0.10, -p.y - 0.40)));
          } else {
            float an = atan(p.y, p.x) + h, rr = length(p);
            d = rr - (0.24 + 0.12 * cos(an * 5.0));
            d = max(d, 0.055 - rr);
            vec2 lp = p - 0.33 * vec2(cos(h), sin(h));
            d = min(d, length(lp * vec2(1.0, 2.0)) - 0.10);
          }
          float aa = max(0.02, fwidth(c.x) * 1.2);
          base = mix(uPrint, base, smoothstep(-aa, aa, d));
        } else if (pat == 13) {
          vec2 c = clothUv(vRest);
          float w = abs(fract(c.y * 52.0 + 0.25) - 0.5);
          base = mix(base, uPrint, 1.0 - smoothstep(0.17, 0.21, w));
        } else if (pat == 17) {
          // Marinière : rayures fines et régulières ; le haut des épaules reste uni.
          float w = abs(fract(vRest.y * 26.0) - 0.5);
          base = mix(base, uPrint, 1.0 - smoothstep(0.13, 0.17, w));
        } else if (pat == 14) {
          float st = fract((vRest.y * 0.75 + vRest.z * 0.95) * 46.0);
          base = mix(uSkin * 0.9, base * 0.8, 0.45 + 0.5 * (smoothstep(0.30, 0.38, st) - smoothstep(0.92, 1.0, st)));
        } else if (pat == 15) {
          base *= 0.92 + 0.16 * chNoise(vRest * 260.0) * detail;
        } else if (pat == 16) {
          base *= 0.86 + 0.20 * sin((vRest.x + vRest.y) * 1400.0) * detail + 0.16 * chNoise(vRest * 22.0);
        }
        // Chaque facette prend une nuance très légèrement différente.
        vec3 fn = normalize(cross(dFdx(vRest), dFdy(vRest)) + vec3(1e-9));
        if (pat != 7) base *= 1.0 + 0.055 * sin(dot(fn, vec3(9.0, 13.0, 7.0))) * (1.0 - 0.6 * vTint.y);
        diffuseColor.rgb = base;`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        vec3 flatN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        normal = normalize(mix(flatN, normal, vTint.y));
        nonPerturbedNormal = normal;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <aomap_fragment>', `
        float aoI = mix(0.28, 1.0, gAo);
        float upward = 0.65 + 0.35 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.80, 0.58) * uAmbient * upward;
        reflectedLight.indirectDiffuse *= aoI;
        reflectedLight.indirectSpecular *= aoI * aoI;
        reflectedLight.directDiffuse *= mix(0.55, 1.0, gAo);
        reflectedLight.directSpecular *= mix(0.4, 1.0, gAo);`)
      .replace('#include <opaque_fragment>', `
        float ndv = saturate(dot(normal, normalize(vViewPosition)));
        float fr = pow(1.0 - ndv, 3.0);
        vec3 amb = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse * 0.4;
        outgoingLight += gRim * fr * (amb * 1.6 + diffuseColor.rgb * 0.05) * aoI;
        if (pat == 1) outgoingLight += vec3(0.10, 0.022, 0.010) * diffuseColor.r * (reflectedLight.directDiffuse.r + reflectedLight.indirectDiffuse.r) * (0.5 + fr) * 2.2;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'whist-character-4';
  return m;
}
