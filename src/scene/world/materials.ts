import { asset } from '../asset';
import {
  CanvasTexture, Color, DoubleSide, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace,
  ShaderChunk, Texture, TextureLoader, type WebGLProgramParametersWithUniforms,
} from 'three';
import type { MatKey } from './geo';

const TEXTURED: Partial<Record<MatKey, string>> = {
  walnut: 'walnut', parquet: 'parquet', wallpaper: 'wallpaper', marble: 'marble', carpet: 'carpet', city: 'city',
  velvet: 'fabric', fabric: 'fabric', cobble: 'cobble', stucco: 'stucco', tile: 'tile', sky: 'sky',
};
const PARAMS: Record<MatKey, { rough: number; metal?: number; env?: number }> = {
  walnut: { rough: 0.36, env: 0.8 }, parquet: { rough: 0.30, env: 0.6 }, wallpaper: { rough: 0.62, env: 0.5 }, marble: { rough: 0.24, env: 0.25 },
  carpet: { rough: 1, env: 0.1 }, city: { rough: 1 },
  plaster: { rough: 0.8, env: 0.3 }, brass: { rough: 0.27, metal: 0.85, env: 1.9 },
  velvet: { rough: 0.95, env: 0.4 }, fabric: { rough: 1, env: 0.1 }, glow: { rough: 1 }, bottle: { rough: 0.08, env: 1.6 },
  mirror: { rough: 0.06, metal: 1, env: 1 }, leaf: { rough: 0.5, env: 0.6 }, lacquer: { rough: 0.22, env: 1 },
  cobble: { rough: 0.46, env: 0.55 }, stucco: { rough: 0.95, env: 0.1 }, tile: { rough: 0.8, env: 0.2 }, sky: { rough: 1 },
};

/** Étalonnage du décor : verts et rouges profonds, la table reste le point le plus clair. */
const GRADE: Partial<Record<MatKey, number>> = { carpet: 0.58, velvet: 0.74, wallpaper: 0.74, parquet: 0.9, stucco: 0.50, cobble: 0.72, tile: 0.8 };

export type TextureSet = Partial<Record<string, Texture>>;

/** Charge les textures nommées qui manquent encore à `out`. */
export async function loadTextures(names: readonly string[], out: TextureSet, onProgress?: () => void): Promise<TextureSet> {
  const loader = new TextureLoader();
  await Promise.all(names.filter((n) => !out[n]).map(async (n) => {
    const t = await loader.loadAsync(asset(`textures/${n}.webp`));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    out[n] = t;
    onProgress?.();
  }));
  return out;
}

const noLights = ShaderChunk.lights_fragment_begin
  .replace(/NUM_(DIR|SPOT|POINT|RECT_AREA|HEMI)_LIGHTS/g, '0')
  .replace('getAmbientLightIrradiance( ambientLightColor )', 'vLight * PI');
// Garde les reflets de l'environnement, mais pas sa lumière diffuse (déjà précalculée).
const specularOnly = ShaderChunk.lights_fragment_maps.replace(/iblIrradiance \+= getIBLIrradiance\([^;]*;/, '');

/** Matériau du décor : lumière lue dans les sommets, reflets de l'environnement. */
export function staticMaterial(key: MatKey, tex: TextureSet): MeshStandardMaterial {
  const m = baseMaterial(key, tex);
  m.color.multiplyScalar(GRADE[key] ?? 1);
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aLight; varying vec3 vLight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 lq = aLight.rgb * aLight.a; vLight = lq * lq * 9.6;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLight;')
      .replace('#include <lights_fragment_begin>', noLights)
      .replace('#include <lights_fragment_maps>', specularOnly)
      .replace('#include <aomap_fragment>', `
        float lum = dot(vLight, vec3(0.3, 0.6, 0.1));
        reflectedLight.indirectSpecular *= smoothstep(0.0, 0.35, lum) * 0.85 + 0.15;
        ${key === 'velvet' ? 'reflectedLight.indirectDiffuse *= 0.7 + 1.5 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);' : ''}`);
  };
  m.customProgramCacheKey = () => `static-${key === 'velvet'}`;
  return m;
}

/** Même apparence, mais éclairée en temps réel (table, fauteuils). */
export function liveMaterial(key: MatKey, tex: TextureSet): MeshStandardMaterial {
  const m = baseMaterial(key, tex);
  if (key === 'velvet') {
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', `
        float sheen = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
        reflectedLight.indirectDiffuse *= 0.75 + 2.0 * sheen;
        reflectedLight.directDiffuse *= 0.8 + 0.8 * sheen;`);
    };
    m.customProgramCacheKey = () => 'live-velvet';
  }
  return m;
}

function baseMaterial(key: MatKey, tex: TextureSet): MeshStandardMaterial {
  const p = PARAMS[key];
  const name = TEXTURED[key];
  const m = new MeshStandardMaterial({
    roughness: p.rough, metalness: p.metal ?? 0, vertexColors: true, envMapIntensity: p.env ?? 0.5,
  });
  if (name) m.map = tex[name] ?? null;
  if (key === 'leaf' || key === 'mirror' || key === 'velvet') m.side = DoubleSide;
  return m;
}

/** Feutre de la table : couleur choisie, frise de laiton et couleurs aux quatre points. */
export function feltTexture(color: string, tex: TextureSet, size = 1024): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const R = size / 2;
  g.fillStyle = color;
  g.fillRect(0, 0, size, size);
  const fab = tex.fabric?.image as CanvasImageSource | undefined;
  if (fab) {
    g.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) g.drawImage(fab, i * R, j * R, R, R);
    g.globalCompositeOperation = 'source-over';
  }
  const grad = g.createRadialGradient(R, R, R * 0.2, R, R, R);
  grad.addColorStop(0, 'rgba(255,255,220,0.05)');
  grad.addColorStop(1, 'rgba(0,0,0,0.30)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  g.translate(R, R);
  const gold = 'rgba(222,178,98,0.62)';
  g.strokeStyle = gold;
  const ring = (r: number, w: number) => {
    g.lineWidth = w * size / 1024;
    g.beginPath();
    g.arc(0, 0, r * R, 0, Math.PI * 2);
    g.stroke();
  };
  ring(0.955, 3);
  ring(0.93, 1.4);
  ring(0.30, 1.4);
  ring(0.288, 2.4);
  // Quatre petits éventails discrets aux points cardinaux, comme un tapis de casino ancien.
  g.strokeStyle = 'rgba(222,178,98,0.34)';
  g.lineWidth = 1.7 * size / 1024;
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate(((i + 0.5) / 8) * Math.PI * 2);
    g.translate(0, -0.31 * R);
    const L = 0.13 * R;
    for (let k = -4; k <= 4; k++) {
      const a = k * 0.13;
      g.beginPath();
      g.moveTo(Math.sin(a) * L * 0.2, -Math.cos(a) * L * 0.2);
      g.lineTo(Math.sin(a) * L, -Math.cos(a) * L);
      g.stroke();
    }
    g.beginPath();
    g.arc(0, 0, L, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52);
    g.stroke();
    g.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.minFilter = LinearMipmapLinearFilter;
  return t;
}

export const srgb = (hex: number) => new Color(hex);
