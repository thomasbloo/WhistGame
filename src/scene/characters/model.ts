import {
  Bone, BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, Skeleton, SkinnedMesh, Sphere, Vector3, Vector4,
  Matrix4, type WebGLProgramParametersWithUniforms,
} from 'three';
import { castById, PATTERN, type CastMember, type Finish } from './cast';
import { BONES, HEAD_Y, SLOTS, parentOf, restPositions, type Build, type FaceAnchors, type V3 } from './skeleton';

interface ModelData {
  build: Build;
  face: FaceAnchors;
  position: Float32Array;
  normal: Int8Array;
  extra: Uint8Array;
  skinIndex: Uint8Array;
  skinWeight: Uint8Array;
  index: Uint16Array;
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
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!res.ok || !res.body) throw new Error(`Ressource introuvable : ${path} (${res.status})`);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

async function fetchModel(id: string): Promise<ModelData> {
  const buf = await fetchGz(`models/${id}.bin`);
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as {
    build: Build; face: FaceAnchors; nv: number; ni: number;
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
    skinWeight, index: new Uint16Array(buf, o, ni),
  };
}

function finishFor(member: CastMember, outfit: number, slot: string): Finish {
  const pal = member.outfits[outfit % member.outfits.length]!.palette;
  switch (slot) {
    case 'skin': return { color: member.skin, rough: 0.58, rim: 0.35, pattern: 'skin' };
    case 'lid': return { color: new Color(member.skin).lerp(new Color(member.lips), 0.12).multiplyScalar(0.93).getHex(), rough: 0.55, rim: 0.3, pattern: 'skin' };
    case 'lips': return { color: member.lips, rough: 0.36, rim: 0.3 };
    case 'eye': return { color: 0xf6f1ea, rough: 0.12, pattern: 'eye' };
    case 'hair': return { color: member.hair, rough: 0.5, rim: 0.9, pattern: 'hair' };
    case 'brow': return { color: member.brow ?? member.hair, rough: 0.8, rim: 0.2 };
    case 'lash': return { color: 0x140d0b, rough: 0.6 };
    default: return pal[slot as keyof typeof pal] ?? pal.top ?? { color: 0x888888 };
  }
}

export interface BuiltModel {
  mesh: SkinnedMesh;
  bones: Record<string, Bone>;
  rest: Record<string, V3>;
  member: CastMember;
  material: MeshStandardMaterial;
}

export async function buildModel(id: string, outfit: number): Promise<BuiltModel> {
  const data = await loadModel(id);
  const member = castById(id);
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
  const tint = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) tint[i] = data.extra[i * 4 + 2]!;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data.position, 3));
  g.setAttribute('normal', new BufferAttribute(data.normal, 4, true));
  g.setAttribute('aColor', new BufferAttribute(color, 4, true));
  g.setAttribute('aMat', new BufferAttribute(mat, 4, false));
  g.setAttribute('aTint', new BufferAttribute(tint, 1, true));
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
  const material = characterMaterial(member, data.face);
  const mesh = new SkinnedMesh(g, material);
  mesh.add(bones.hips!);
  mesh.bind(new Skeleton(list, inverses), new Matrix4());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, bones, rest, member, material };
}

function characterMaterial(member: CastMember, face: FaceAnchors): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 });
  const uniforms = {
    uEye: { value: new Vector4(face.eye[0], face.eye[1] + HEAD_Y, face.eye[2], face.eyeR) },
    uIris: { value: new Color(member.iris) },
  };
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aColor; attribute vec4 aMat; attribute float aTint;
        varying vec4 vCol; varying vec4 vMat; varying float vTint; varying vec3 vRest;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCol = aColor; vMat = aMat; vTint = aTint; vRest = position;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vCol; varying vec4 vMat; varying float vTint; varying vec3 vRest;
        uniform vec4 uEye; uniform vec3 uIris;
        float chHash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float chNoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(chHash(i),chHash(i+vec3(1,0,0)),f.x),mix(chHash(i+vec3(0,1,0)),chHash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(chHash(i+vec3(0,0,1)),chHash(i+vec3(1,0,1)),f.x),mix(chHash(i+vec3(0,1,1)),chHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float gRim; float gAo;`)
      .replace('#include <color_fragment>', `
        vec3 base = pow(vCol.rgb, vec3(2.2));
        int pat = int(vMat.w + 0.5);
        float rough = vMat.x / 255.0; float metal = vMat.y / 255.0; gRim = vMat.z / 255.0;
        gAo = vCol.a;
        float dist = length(vViewPosition);
        float detail = 1.0 - smoothstep(1.2, 3.2, dist);
        if (pat == 1) {
          base = mix(base, base * vec3(1.12, 0.66, 0.58), vTint * 0.75);
          base *= 0.97 + 0.06 * chNoise(vRest * 90.0);
        } else if (pat == 2) {
          float st = chNoise(vec3(atan(vRest.x, vRest.z + 0.03) * 42.0, vRest.y * 9.0, 1.0));
          base *= 0.72 + 0.56 * st * vCol.a;
          rough = mix(rough, 0.34, st * 0.5);
        } else if (pat == 3) {
          vec3 q = vRest * 900.0;
          base *= 1.0 + detail * 0.10 * (sin(q.x + q.y) * sin(q.y - q.x + q.z));
        } else if (pat == 4) {
          float w = abs(fract(vRest.x * 62.0) - 0.5);
          base = mix(base, base * 0.55 + vec3(0.17), (1.0 - smoothstep(0.03, 0.09, w)) * 0.55);
        } else if (pat == 5) {
          float a = atan(vRest.x, vRest.z);
          float rib = sin(a * 150.0);
          base *= 0.93 + 0.10 * mix(0.0, rib, detail) + 0.04 * sin(vRest.y * 700.0) * detail;
        } else if (pat == 6) {
          base *= 0.86 + 0.28 * chNoise(vRest * vec3(38.0, 16.0, 38.0));
        } else if (pat == 7) {
          vec3 e = vRest - vec3(vRest.x > 0.0 ? uEye.x : -uEye.x, uEye.y, uEye.z);
          e /= uEye.w;
          float r = length(e.xy);
          if (e.z < 0.0) r = 2.0;
          float an = atan(e.y, e.x);
          float fib = chNoise(vec3(an * 7.0, r * 9.0, 3.0));
          vec3 iris = uIris * (0.55 + 0.9 * fib) * (0.75 + 0.9 * smoothstep(0.1, -0.35, e.y));
          iris = mix(iris, uIris * 0.18, smoothstep(0.42, 0.54, r));
          vec3 white = base * mix(vec3(1.0), vec3(0.86, 0.66, 0.62), smoothstep(0.62, 1.0, r));
          white *= 1.0 - 0.45 * smoothstep(0.12, 0.62, e.y);
          base = mix(iris, white, smoothstep(0.535, 0.575, r));
          base = mix(vec3(0.006), base, smoothstep(0.235, 0.27, r));
          rough = 0.10;
        } else if (pat == 8) {
          vec2 g = vec2(atan(vRest.x, vRest.z) * 9.0, vRest.y * 58.0);
          if (abs(vRest.x) > 0.17) g = vec2((abs(vRest.x) * 0.643 - vRest.y * 0.766) * 58.0, vRest.z * 58.0);
          g.x += mod(floor(g.y), 2.0) * 0.5;
          float d = length(fract(g) - 0.5);
          base = mix(vec3(0.86, 0.78, 0.64), base, smoothstep(0.17, 0.21, d));
        } else if (pat == 9) {
          float n = chNoise(vRest * vec3(24.0, 12.0, 24.0));
          base *= 0.86 + 0.3 * n;
        } else if (pat == 10) {
          float n = chHash(floor(vRest * 420.0));
          vec2 g = abs(fract(vRest.xy * vec2(17.0, 15.0)) - 0.5);
          float l = max(1.0 - smoothstep(0.012, 0.03, g.x), 1.0 - smoothstep(0.012, 0.03, g.y));
          base *= 0.84 + 0.34 * mix(0.5, n, detail);
          base = mix(base, base * 1.7 + 0.02, l * 0.35);
        } else if (pat == 11) {
          float row = floor(vRest.y * 150.0);
          vec2 g = vec2(atan(vRest.x, vRest.z) * 26.0 + mod(row, 2.0) * 0.5, vRest.y * 150.0);
          float d = length(fract(g) - 0.5);
          float fan = abs(fract(atan(vRest.x, vRest.z) * 2.2) - 0.5) * 0.16;
          float band = smoothstep(0.018, 0.010, abs(fract((vRest.y + fan) * 5.5) - 0.5) / 5.5 * 1.0);
          float glint = pow(chHash(vec3(floor(g), 1.0)), 6.0);
          base *= 0.7 + 0.5 * (1.0 - smoothstep(0.2, 0.5, d));
          base = mix(base, vec3(0.72, 0.60, 0.40), band * 0.55 * (1.0 - smoothstep(0.3, 0.5, d)));
          rough = mix(0.5, 0.16, glint);
        }
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <aomap_fragment>', `
        float aoI = mix(0.28, 1.0, gAo);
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
  m.customProgramCacheKey = () => 'whist-character';
  return m;
}
