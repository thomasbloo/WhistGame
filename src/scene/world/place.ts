import type { Vector3 } from 'three';
import { COLLIDERS, ROOM, buildChair, buildRoom, buildTable, type Collider } from './room';
import type { Geo, RGB } from './geo';
import type { PlaceId } from '../../net/protocol';
import { SQUARE_COLLIDERS, boundSquare, boundSquareCamera, buildSquare, buildStreetChair, buildStreetTable, solidSquare } from './square';

/** Tout ce qui change d'un lieu à l'autre. La table reste à l'origine, avec les mêmes dimensions. */
export interface Place {
  id: PlaceId;
  build(): Geo;
  table(): Geo;
  chair(): Geo;
  /** Lumière précalculée, dans l'ordre des sommets de `build`. */
  light: string;
  textures: readonly string[];
  colliders: readonly Collider[];
  /** Arrivée à pied, regard vers la table (−z). */
  start: { x: number; z: number };
  /** Garde un marcheur dans les limites praticables. */
  bound(p: Vector3): void;
  /** Garde la caméra de marche hors des murs. */
  boundCamera(p: Vector3): void;
  /** Un mur ou le plafond occupe ce point. */
  solid(x: number, y: number, z: number): boolean;
  /** Éclairage en temps réel de la table, des mains et des visages. */
  lamp: { color: number; intensity: number; y: number; angle: number };
  fill: { color: number; intensity: number };
  sky: { above: number; below: number; intensity: number };
  /** Apport des lampes du décor aux personnages éloignés de la table. */
  ambient: number;
  background: number;
  /** Éclat du fond peint (ville ou ciel), puis sa part lors de la capture des reflets. */
  tint: RGB;
  backdrop: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const inDoorway = (x: number): boolean => Math.abs(x) < 0.95;

export const CASINO: Place = {
  id: 'casino', build: buildRoom, table: buildTable, chair: buildChair, light: 'models/room-light.bin',
  textures: ['walnut', 'parquet', 'wallpaper', 'marble', 'carpet', 'city', 'fabric'], colliders: COLLIDERS, start: { x: 0, z: 4.75 },
  bound(p) {
    p.x = clamp(p.x, -ROOM.x + 0.4, ROOM.x - 0.4);
    // L'embrasure des portes reste praticable, sur quelques pas.
    if (p.z > ROOM.z - 0.4 && Math.abs(p.x) < 1.0) {
      p.x = clamp(p.x, -0.72, 0.72);
      p.z = Math.min(p.z, ROOM.z + 0.9);
    } else p.z = clamp(p.z, -ROOM.z + 0.4, ROOM.z - 0.4);
  },
  boundCamera(p) {
    p.x = clamp(p.x, -ROOM.x + 0.25, ROOM.x - 0.25);
    // Portes ouvertes : la caméra peut rester en retrait, sur le seuil.
    p.z = clamp(p.z, -ROOM.z + 0.25, inDoorway(p.x) ? ROOM.z + 2.4 : ROOM.z - 0.25);
    p.y = clamp(p.y, 0.35, ROOM.h - 0.35);
  },
  solid: (x, y, z) => Math.abs(x) > ROOM.x - 0.22 || (Math.abs(z) > ROOM.z - 0.22 && !(z > 0 && inDoorway(x))) || y < 0.3 || y > ROOM.h - 0.3,
  lamp: { color: 0xffd9b0, intensity: 21, y: 2.66, angle: 1.0 }, fill: { color: 0xffdcb8, intensity: 2.6 }, sky: { above: 0x6f86c8, below: 0x7a4a2a, intensity: 0.9 },
  ambient: 0.34, background: 0x050404, tint: [0.46, 0.54, 0.58], backdrop: 0.18,
};

export const SQUARE_PLACE: Place = {
  id: 'place', build: buildSquare, table: buildStreetTable, chair: buildStreetChair, light: 'models/square-light.bin',
  textures: ['walnut', 'marble', 'fabric', 'cobble', 'stucco', 'tile', 'sky'], colliders: SQUARE_COLLIDERS, start: { x: 0, z: 5.2 },
  bound: boundSquare, boundCamera: boundSquareCamera, solid: solidSquare,
  lamp: { color: 0xffd2a4, intensity: 21, y: 2.66, angle: 1.0 }, fill: { color: 0xffd8b0, intensity: 2.6 }, sky: { above: 0x7a8fd0, below: 0x7a5238, intensity: 1.25 },
  ambient: 0.38, background: 0x141a30, tint: [1, 1, 1], backdrop: 0.8,
};
export const placeById = (id: PlaceId): Place => (id === 'place' ? SQUARE_PLACE : CASINO);
