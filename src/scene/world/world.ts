import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry,
  PMREMGenerator, PointLight, Scene, SpotLight, Vector3, type Material, type Texture, type WebGLRenderer,
} from 'three';
import { fetchGz } from '../characters/model';
import type { Geo, MatKey } from './geo';
import { feltTexture, liveMaterial, loadTextures, staticMaterial, type TextureSet } from './materials';
import { CASINO, type Place } from './place';
import { LAMP_Y, TABLE, buildChair, buildRoom, buildTable } from './room';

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

/** Le salon : décor précalculé, table, fauteuils, éclairage de la partie. */
export class World {
  place: Place = CASINO;
  readonly scene = new Scene();
  readonly table = new Group();
  readonly chairs: Chair[] = [];
  readonly lampLight: SpotLight;
  readonly fill: PointLight;
  private textures: TextureSet = {};
  private felt: Mesh | null = null;
  private chairParts: { geometry: BufferGeometry; material: Material }[] = [];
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
    this.scene.add(lamp, lamp.target, this.fill, new HemisphereLight(0x6f86c8, 0x7a4a2a, 0.9));
    this.blob = blobTexture();
  }

  static async load(onProgress: (done: number) => void): Promise<World> {
    const w = new World();
    let done = 0;
    const tick = () => onProgress(++done);
    const [tex, light] = await Promise.all([loadTextures(tick), fetchGz('models/room-light.bin').finally(tick)]);
    w.textures = tex;
    w.assemble(new Uint8Array(light));
    return w;
  }

  private assemble(light: Uint8Array): void {
    const room = buildRoom();
    let offset = 0;
    for (const [key, g] of room.groups) {
      const n = g.position.length / 3;
      const geometry = toGeometry(g);
      const slice = light.slice(offset * 4, (offset + n) * 4);
      offset += n;
      let material: Material;
      if (key === 'glow') material = new MeshBasicMaterial({ vertexColors: true });
      else if (key === 'city') {
        const m = new MeshBasicMaterial({ map: this.textures.city!, color: new Color(0.46, 0.54, 0.58) });
        m.onBeforeCompile = (s) => {
          s.uniforms.uTime = this.cityTime;
          s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <map_fragment>', `#include <map_fragment>
            vec2 cellId = floor(vMapUv * vec2(158.0, 54.0));
            float rnd = fract(sin(dot(cellId, vec2(12.9898, 78.233))) * 43758.5453);
            float warm = smoothstep(0.10, 0.30, diffuseColor.r - diffuseColor.b);
            float on = rnd > 0.72 ? smoothstep(-0.15, 0.15, sin(uTime * (0.10 + rnd * 0.25) + rnd * 90.0)) : 1.0;
            diffuseColor.rgb *= mix(1.0, 0.22 + 1.05 * on, warm);`);
        };
        material = m;
      }
      else {
        geometry.setAttribute('aLight', new BufferAttribute(slice, 4, true));
        material = staticMaterial(key, this.textures);
      }
      const mesh = new Mesh(geometry, material);
      mesh.name = `room-${key}`;
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }
    if (offset * 4 !== light.length) console.error('Lumière précalculée désynchronisée : relancer « npm run bake:light ».');

    this.addLive(buildTable(), this.table, true);
    this.scene.add(this.table);
    this.chairParts = [...buildChair().groups].map(([key, g]) => ({ geometry: toGeometry(g), material: liveMaterial(key, this.textures) }));
  }

  private addLive(geo: Geo, parent: Group, table: boolean): void {
    for (const [key, g] of geo.groups) {
      const material = liveMaterial(key as MatKey, this.textures);
      // Sous le lustre, un bord trop poli éblouirait et noierait le compteur d'en face.
      if (table) material.roughness = Math.max(0.58, material.roughness);
      const mesh = new Mesh(toGeometry(g), material);
      mesh.receiveShadow = true;
      mesh.castShadow = table && key !== 'carpet';
      if (key === 'carpet') this.felt = mesh;
      parent.add(mesh);
    }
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
    this.fill.intensity = on ? 7 : 2.6;
    this.fill.distance = on ? 5.5 : 5;
  }
  /** Ville lointaine : quelques fenêtres s'allument et s'éteignent. */
  animate(time: number): void {
    this.cityTime.value = time;
  }
  private readonly cityTime = { value: 0 };

  setFelt(color: string): void {
    const m = this.felt!.material as import('three').MeshStandardMaterial;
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
      for (const p of this.chairParts) {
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

  /** Capture la pièce éclairée pour les reflets et la lumière ambiante des objets mobiles. */
  captureEnvironment(renderer: WebGLRenderer): void {
    const pm = new PMREMGenerator(renderer);
    const hidden = [this.table, ...this.chairs.map((c) => c.root)];
    for (const h of hidden) h.visible = false;
    const city = (this.scene.getObjectByName('room-city') as Mesh | undefined)?.material as MeshBasicMaterial | undefined;
    const night = city?.color.clone();
    city?.color.multiplyScalar(0.18); // le parquet ne doit pas bleuir sous les fenêtres
    const rt = pm.fromScene(this.scene, 0, 0.05, 30, { size: 128, position: new Vector3(0, 1.5, 0.0) });
    for (const h of hidden) h.visible = true;
    if (city && night) city.color.copy(night);
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 1.0;
    pm.dispose();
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
