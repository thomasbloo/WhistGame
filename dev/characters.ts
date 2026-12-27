import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Character, goal } from '../src/scene/characters/character';
import { CAST, castById } from '../src/scene/characters/cast';

const q = new URLSearchParams(location.search);
const ids = (q.get('ids') ?? CAST.map((c) => c.id).join(',')).split(',');
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.ACESFilmicToneMapping;
r.shadowMap.enabled = true;
document.body.append(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8d8478);
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.35;
const key = new THREE.SpotLight(0xffd9a8, 30, 0, 0.6, 0.6);
key.position.set(1.2, 3.2, 2.6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.01;
scene.add(key, key.target);
key.target.position.set(0, 1, 0);
const rim = new THREE.DirectionalLight(0x86a8ff, 1.2);
rim.position.set(-2, 2, -3);
scene.add(rim);
const cam = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 30), innerWidth / innerHeight, 0.05, 50);
const [cx, cy, cz, tx, ty, tz] = (q.get('cam') ?? '0,1.2,6,0,0.9,0').split(',').map(Number) as number[];
cam.position.set(cx!, cy!, cz!);
cam.lookAt(tx!, ty!, tz!);
const chars: Character[] = [];
for (const [i, id] of ids.entries()) {
  const c = await Character.create(id, q.has('outfit') ? Number(q.get('outfit')) : castById(id).outfit);
  c.root.position.x = (i - (ids.length - 1) / 2) * Number(q.get('gap') ?? 0.75);
  c.root.rotation.y = Number(q.get('rot') ?? 0);
  c.sitTarget = c.sit = q.has('sit') ? 1 : 0;
  if (q.has('walk')) c.speed = 1.4;
  if (q.get('pose') === 'fan') {
    c.handGoals.L = goal([0.07, 0.86, 0.30], [-0.6, 0.75, 0.1], [0, -0.15, 1], 'fan', 0.4);
    c.handGoals.R = goal([-0.2, 0.74, 0.36], [0.3, 0, 1], [0, 1, 0.1], 'rest', 0.5);
  }
  if (q.get('pose') === 'open') {
    c.handGoals.L = goal([0.25, 1.1, 0.35], [0, 1, 0], [0, 0, 1], 'open', 0.4);
    c.handGoals.R = goal([-0.25, 1.1, 0.35], [0, 1, 0], [0, 0, -1], (q.get('hand') ?? 'open') as 'open', 0.5);
  }
  const ex: Record<string, number> = {};
  for (const k of ['smile', 'brow', 'jaw', 'squint', 'wink', 'arch', 'skew']) if (q.has(k)) ex[k] = Number(q.get(k));
  c.setExpression(ex);
  if (q.has('notable')) c.tableY = 0;
  c.lookAt = cam.position.clone();
  if (q.has('emote')) c.playEmote(q.get('emote') as 'saluer');
  scene.add(c.root);
  chars.push(c);
}
for (let i = 0; i < Number(q.get('steps') ?? 40); i++) for (const c of chars) c.update(0.02);
r.render(scene, cam);
document.title = 'ready';
