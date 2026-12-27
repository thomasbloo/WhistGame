import * as THREE from 'three';
import { CardSystem } from '../src/scene/cards/cards';
import { loadAtlas } from '../src/scene/cards/faces';

// Planche de contrôle : les 52 cartes du moteur (♣ ♦ ♥ ♠, de 2 à l'as), puis des dos.
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
document.body.append(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x12352c);
scene.add(new THREE.AmbientLight(0xffffff, 3.2));
const root = new THREE.Group();
scene.add(root);
const cards = new CardSystem(root, await loadAtlas(16));
for (let i = 0; i < 56; i++) {
  const p = cards.take();
  const col = i < 52 ? i % 13 : 13, row = i < 52 ? Math.floor(i / 13) : i - 52;
  p.position.set((col - 6.5) * 0.088, (1.5 - row) * 0.124, 0);
  if (i < 52) p.face = i;
  if (i === 55) p.rotation.y = Math.PI;
}
const cam = new THREE.PerspectiveCamera(20, innerWidth / innerHeight, 0.1, 10);
cam.position.z = 1.62;
cards.sync();
r.render(scene, cam);
document.title = 'ready';
