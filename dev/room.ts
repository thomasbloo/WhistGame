import * as THREE from 'three';
import { World, placeAtSeat, seatAngle, SEAT_R } from '../src/scene/world/world';
import { Character } from '../src/scene/characters/character';
import { CAST } from '../src/scene/characters/cast';

const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
r.toneMapping = q.has('aces') ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
r.toneMappingExposure = Number(q.get('exp') ?? 0.6);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFShadowMap;
document.body.append(r.domElement);
const w = await World.load(() => {});
w.setFelt('#0d4b38');
const n = Number(q.get('n') ?? 4);
w.setSeats(n);
w.setShadowQuality(2048);
w.captureEnvironment(r);
for (let i = q.has('all') ? 0 : 1; i < n; i++) {
  const c = await Character.create(CAST[(q.has('all') ? i : i - 1) % CAST.length]!.id, CAST[(q.has('all') ? i : i - 1) % CAST.length]!.outfit);
  placeAtSeat(c.root, seatAngle(i, n), SEAT_R);
  c.sit = c.sitTarget = 1;

  c.lookAt = new THREE.Vector3(0, 1.1, 0);
  w.scene.add(c.root);
  for (let k = 0; k < 50; k++) c.update(0.02);
}
const cam = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 55), innerWidth / innerHeight, 0.05, 50);
const [cx, cy, cz, tx, ty, tz] = (q.get('cam') ?? '0,1.2,1.0,0,0.8,-0.2').split(',').map(Number) as number[];
cam.position.set(cx!, cy!, cz!);
cam.lookAt(tx!, ty!, tz!);
r.render(w.scene, cam);
console.warn(JSON.stringify(r.info.render));
document.title = 'ready';
