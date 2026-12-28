import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry,
  PMREMGenerator, PointLight, Scene, SpotLight, Vector3, type Material, type Texture, type WebGLRenderer,
} from 'three';
import { fetchGz } from '../characters/model';
import type { PlaceId } from '../../net/protocol';
import type { MatKey } from './geo';
import { feltTexture, liveMaterial, loadTextures, staticMaterial, type TextureSet } from './materials';
import { CASINO, placeById, type Place } from './place';
import { LAMP_Y, TABLE } from './room';

export interface Chair {
  root: Group;
  angle: number;
}

function toGeometry(g: { position: number[]; normal: number[]; uv: number[]; color: number[]; index: number[] }): BufferGeometry {
  const b = new BufferGeometry();
  b.setAttribute('position', new BufferAttribute(new Float32Array(g.position), 3));
  b.setAttribute('normal', new BufferAttribute(new Float32Array(g.normal), 3));
  b.setAttribute('uv', new BufferAttribute(new Float32Array(g.uv), 2));
  b.setAttribute('color', new BufferAttribute(new Float32Array(g.color), 3));
  b.setIndex(g.index);
  return b;
}

/** Un lieu prêt à l'affichage. Les deux gardent leur géométrie : on passe de l'un à l'autre sans recharger. */
interface Loaded {
  root: Group;
  table: Group;
  felt: Mesh;
  chairParts: { geometry: BufferGeometry; material: Material }[];
  backdrop: MeshBasicMaterial | null;
  environment: Texture | null;
}

/** Le lieu : décor précalculé, table, sièges, éclairage de la partie. */
export class World {
  place: Place = CASINO;
  readonly scene = new Scene();
  readonly table = new Group();
  readonly chairs: Chair[] = [];
  readonly lampLight: SpotLight;
  readonly fill: PointLight;
  private textures: TextureSet = {};
  private readonly hemisphere = new HemisphereLight();
  private readonly loaded = new Map<PlaceId, Loaded>();
  private here!: Loaded;
  private felt = '#0b5341';
  private blob: Texture;

  private constructor() {
    this.scene.background = new Color(0x050404);
    const lamp = new SpotLight(0xffd9b0, 21, 8, 1.0, 0.75, 2);
    lamp.position.set(0, LAMP_Y - 0.06, 0);
    lamp.target.position.set(0, 0, 0);
    lamp.castShadow = true;
    lamp.shadow.bias = -0.0006;
    lamp.shadow.normalBias = 0.012;
    lamp.shadow.camera.near = 0.8;
    lamp.shadow.camera.far = 3.6;
    lamp.shadow.radius = 3;
    this.lampLight = lamp;
    // Rebond chaud du feutre et des cartes sur les visages.
    this.fill = new PointLight(0xffdcb8, 2.6, 4.5, 1.6);
    this.fill.position.set(0, 1.5, 0);
    this.scene.add(lamp, lamp.target, this.fill, this.hemisphere, this.table);
    this.blob = blobTexture();
  }

  static async load(id: PlaceId, onProgress: (f: number) => void): Promise<World> {
    const w = new World();
    await w.prepare(id, onProgress);
    w.show(id);
    return w;
  }

  /** Charge et assemble un lieu, sans l'afficher. */
  async prepare(id: PlaceId, onProgress?: (f: number) => void): Promise<void> {
    if (this.loaded.has(id)) return;
    const place = placeById(id);
    let done = 0;
    const tick = () => onProgress?.(++done / (place.textures.length + 1));
    const [, light] = await Promise.all([loadTextures(place.textures, this.textures, tick), fetchGz(place.light).finally(tick)]);
    if (!this.loaded.has(id)) this.loaded.set(id, this.assemble(place, new Uint8Array(light)));
  }
  /** Affiche un lieu déjà préparé. */
  show(id: PlaceId): void {
    const p = (this.place = placeById(id)), l = this.loaded.get(id)!;
    for (const o of this.loaded.values()) o.root.removeFromParent();
    this.scene.add(l.root);
    this.table.clear();
    this.table.add(l.table);
    this.here = l;
    (this.scene.background as Color).setHex(p.background);
    this.lampLight.color.setHex(p.lamp.color);
    this.lampLight.intensity = p.lamp.intensity;
    this.lampLight.position.y = p.lamp.y;
    this.lampLight.angle = p.lamp.angle;
    this.fill.color.setHex(p.fill.color);
    this.fill.intensity = p.fill.intensity;
    this.hemisphere.color.setHex(p.sky.above);
    this.hemisphere.groundColor.setHex(p.sky.below);
    this.hemisphere.intensity = p.sky.intensity;
    this.scene.environment = l.environment;
    this.setFelt(this.felt);
  }

  private assemble(place: Place, light: Uint8Array): Loaded {
    const root = new Group();
    let offset = 0, backdrop: MeshBasicMaterial | null = null;
    for (const [key, g] of place.build().groups) {
      const n = g.position.length / 3;
      const geometry = toGeometry(g);
      const slice = light.slice(offset * 4, (offset + n) * 4);
      offset += n;
      let material: Material;
      if (key === 'glow') material = new MeshBasicMaterial({ vertexColors: true });
      else if (key === 'city' || key === 'sky') material = backdrop = this.painted(key, place);
      else {
        geometry.setAttribute('aLight', new BufferAttribute(slice, 4, true));
        material = staticMaterial(key, this.textures);
      }
      const mesh = new Mesh(geometry, material);
      mesh.name = `room-${key}`;
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
    }
    if (offset * 4 !== light.length) console.error('Lumière précalculée désynchronisée : relancer « npm run bake:light ».');

    const table = new Group();
    let felt: Mesh | null = null;
    for (const [key, g] of place.table().groups) {
      const material = liveMaterial(key as MatKey, this.textures);
      // Sous le lustre, un bord trop poli éblouirait et noierait le compteur d'en face.
      material.roughness = Math.max(0.58, material.roughness);
      const mesh = new Mesh(toGeometry(g), material);
      mesh.receiveShadow = true;
      mesh.castShadow = key !== 'carpet';
      if (key === 'carpet') felt = mesh;
      table.add(mesh);
    }
    const chairParts = [...place.chair().groups].map(([key, g]) => ({ geometry: toGeometry(g), material: liveMaterial(key, this.textures) }));
    return { root, table, felt: felt!, chairParts, backdrop, environment: null };
  }
  /** Fond lointain, peint et sans éclairage : la ville derrière les vitres, ou le ciel du soir. */
  private painted(key: 'city' | 'sky', place: Place): MeshBasicMaterial {
    const m = new MeshBasicMaterial({ map: this.textures[key]!, color: new Color(...place.tint) });
    if (key === 'city') m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.cityTime;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <map_fragment>', `#include <map_fragment>
        vec2 cellId = floor(vMapUv * vec2(158.0, 54.0));
        float rnd = fract(sin(dot(cellId, vec2(12.9898, 78.233))) * 43758.5453);
        float warm = smoothstep(0.10, 0.30, diffuseColor.r - diffuseColor.b);
        float on = rnd > 0.72 ? smoothstep(-0.15, 0.15, sin(uTime * (0.10 + rnd * 0.25) + rnd * 90.0)) : 1.0;
        diffuseColor.rgb *= mix(1.0, 0.22 + 1.05 * on, warm);`);
    };
    return m;
  }

  private showAt = new Vector3(0, 0, 3.55);
  showcaseAt(p: Vector3): void {
    this.showAt = p.clone();
    this.lightShowcase(true);
  }
  /** Éclairage de présentation : le reflet du tapis devient une lumière de face. */
  lightShowcase(on: boolean): void {
    if (on) this.fill.position.set(this.showAt.x + 0.7, 2.0, this.showAt.z + 1.7);
    else this.fill.position.set(0, 1.5, 0);
    this.fill.intensity = on ? 7 : this.place.fill.intensity;
    this.fill.distance = on ? 5.5 : 5;
  }
  /** Ville lointaine : quelques fenêtres s'allument et s'éteignent. */
  animate(time: number): void {
    this.cityTime.value = time;
  }
  private readonly cityTime = { value: 0 };

  setFelt(color: string): void {
    this.felt = color;
    const m = this.here.felt.material as import('three').MeshStandardMaterial;
    m.map?.dispose();
    m.map = feltTexture(color, this.textures);
    m.roughness = 0.95;
    m.needsUpdate = true;
  }

  /** Dispose les fauteuils ; angle 0 = sud, sens horaire vu du dessus. */
  setSeats(count: number, facing = false, base = 0): void {
    for (const c of this.chairs) c.root.removeFromParent();
    this.chairs.length = 0;
    for (let i = 0; i < count; i++) {
      const angle = base + seatAngle(i, count, facing);
      const root = new Group();
      for (const p of this.here.chairParts) {
        const m = new Mesh(p.geometry, p.material);
        m.receiveShadow = true;
        m.castShadow = false;
        root.add(m);
      }
      const shadow = this.makeBlob(0.95, 0.75);
      root.add(shadow);
      placeAtSeat(root, angle, CHAIR_R);
      this.scene.add(root);
      this.chairs.push({ root, angle });
    }
  }

  makeBlob(size: number, opacity: number): Mesh {
    const m = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: this.blob, transparent: true, opacity, depthWrite: false, color: 0x000000 }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.011;
    m.renderOrder = 1;
    return m;
  }

  /** Capture le lieu éclairé, une fois pour toutes : reflets et lumière ambiante des objets mobiles. */
  captureEnvironment(renderer: WebGLRenderer): void {
    const l = this.here;
    if (!l.environment) {
      const pm = new PMREMGenerator(renderer);
      const others = this.scene.children.filter((o) => o !== l.root && o.visible && !(o as { isLight?: boolean }).isLight);
      for (const o of others) o.visible = false;
      const night = l.backdrop?.color.clone();
      l.backdrop?.color.multiplyScalar(this.place.backdrop); // le parquet ne doit pas bleuir sous les fenêtres
      l.environment = pm.fromScene(this.scene, 0, 0.05, 30, { size: 128, position: new Vector3(0, 1.5, 0.0) }).texture;
      for (const o of others) o.visible = true;
      if (l.backdrop && night) l.backdrop.color.copy(night);
      pm.dispose();
    }
    this.scene.environment = l.environment;
    this.scene.environmentIntensity = 1.0;
  }

  setShadowQuality(size: number): void {
    this.lampLight.castShadow = size > 0;
    if (size > 0 && this.lampLight.shadow.mapSize.x !== size) {
      this.lampLight.shadow.mapSize.set(size, size);
      this.lampLight.shadow.map?.dispose();
      this.lampLight.shadow.map = null;
    }
  }
}

export const SEAT_R = 1.2;
export const CHAIR_R = 1.24;

/** Siège 0 au sud (+z) ; les suivants dans le sens horaire vu du dessus, donc à gauche. */
/**
 * Angle d'un siège, sens horaire. Face au joueur local, les adversaires se resserrent un peu
 * vers le fond de la table : leurs visages tiennent dans son champ de vision.
 */
export const spread = (count: number): number => (count === 3 ? 0.62 : 0.79);
export function seatAngle(seat: number, count: number, facing = false): number {
  const t = (seat / count) * Math.PI * 2;
  if (!facing || seat === 0) return -t;
  return -(Math.PI + (t - Math.PI) * spread(count));
}
export const seatDir = (angle: number, out = new Vector3()): Vector3 => out.set(Math.sin(angle), 0, Math.cos(angle));

export function placeAtSeat(o: { position: Vector3; rotation: { y: number } }, angle: number, r: number): void {
  o.position.set(Math.sin(angle) * r, 0, Math.cos(angle) * r);
  o.rotation.y = angle + Math.PI;
}

function blobTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}
export { TABLE };
