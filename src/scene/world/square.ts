import { Geo, rgb, type P3, type RGB } from './geo';
import { TABLE, SEAT_HEIGHT, bar2, bottle, glass, type BakeLight, type Collider } from './room';

/**
 * La place : une table de rue à la tombée du jour, devant un café. Mêmes repères que le salon :
 * table à l'origine, −z = café, +z = ruelle d'arrivée. Deux rues s'ouvrent au nord-est et au sud-est.
 */
export const SQUARE = { x: 7.4, north: -5.9, south: 6.2 } as const;
/** Ouvertures entre les façades : [début, fin]. */
export const LANE = { x0: 3.9, x1: 6.6 } as const;
export const SIDE = { z0: 3.1, z1: 5.6 } as const;
const ALLEY = 1.05;
export const LANTERN_Y = 2.72;
/** Guéridons du café. */
export const BISTRO: { x: number; z: number; a: number; busy: boolean }[] = [
  { x: -4.35, z: -3.95, a: 0.5, busy: true }, { x: 2.55, z: -4.35, a: -0.3, busy: false }, { x: -5.55, z: -1.6, a: 1.3, busy: false },
];

/** Trajet des passants : du fond de la rue nord à la porte du bout de la rue latérale. */
export const STROLL: [number, number][] = [[9, -14.2], [5.5, -13.9], [5.2, -6.6], [4.25, -3.6], [4.6, 0.3], [5.3, 3.2], [7.6, 4.35], [13.9, 4.38]];
/** Tournée du serveur : de la porte du café au guéridon occupé. */
export const SERVICE: [number, number][] = [[-1.17, -5.05], [-1.5, -4.35], [-3.25, -3.55]];

export const SQUARE_COLLIDERS: Collider[] = [
  { kind: 'circle', x: 0, z: 0, r: 1.04 },
  ...BISTRO.map((b): Collider => ({ kind: 'circle', x: b.x, z: b.z, r: 0.78 })),
  { kind: 'circle', x: -6.35, z: 2.55, r: 0.75 }, // olivier
  { kind: 'circle', x: 5.7, z: -3.2, r: 0.62 }, // colonne Morris
  { kind: 'circle', x: -3.2, z: 3.9, r: 0.2 }, { kind: 'circle', x: 3.6, z: 3.3, r: 0.2 }, // réverbères
  { kind: 'box', x: 6.95, z: 0.6, hx: 0.5, hz: 1.35 }, // étal du fleuriste
  { kind: 'box', x: -2.05, z: -5.35, hx: 0.55, hz: 0.25 }, { kind: 'box', x: 1.0, z: -5.35, hx: 0.55, hz: 0.25 },
  { kind: 'box', x: -5.2, z: 5.75, hx: 0.9, hz: 0.3 },
];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function boundSquare(p: { x: number; z: number }): void {
  if (p.z > SQUARE.south - 0.4 && Math.abs(p.x) < ALLEY) {
    p.x = clamp(p.x, -ALLEY + 0.3, ALLEY - 0.3);
    p.z = Math.min(p.z, SQUARE.south + 0.9);
  } else p.z = clamp(p.z, SQUARE.north + 0.45, SQUARE.south - 0.4);
  p.x = clamp(p.x, -SQUARE.x + 0.4, SQUARE.x - 0.4);
}
export function boundSquareCamera(p: { x: number; y: number; z: number }): void {
  p.x = clamp(p.x, -SQUARE.x + 0.3, SQUARE.x - 0.3);
  p.z = clamp(p.z, SQUARE.north + 0.4, Math.abs(p.x) < ALLEY - 0.1 ? SQUARE.south + 2.6 : SQUARE.south - 0.3);
  p.y = clamp(p.y, 0.35, 5);
}
export const solidSquare = (x: number, y: number, z: number): boolean =>
  Math.abs(x) > SQUARE.x - 0.25 || z < SQUARE.north + 0.35 || (z > SQUARE.south - 0.25 && Math.abs(x) > ALLEY - 0.1) || y < 0.3;

const TAU = Math.PI * 2;
const amber: RGB = [1, 0.66, 0.34], warm: RGB = [1, 0.76, 0.48];
const C = {
  white: rgb(0xf2ead8), cream: rgb(0xe6d3ac), ochre: rgb(0xd9a45c), rose: rgb(0xd0826a), sand: rgb(0xdcc096), blue: rgb(0x9db0b4), stone: rgb(0xb8aa94), stoneDark: rgb(0x7d7264),
  iron: rgb(0x1c2322), green: rgb(0x1f4a3b), greenDark: rgb(0x12312a), teal: rgb(0x2c5f6b), wine: rgb(0x8a2434), red: rgb(0xa92f33), brass: rgb(0xdca84c), wood: rgb(0xffffff), dark: rgb(0x9a8a80),
  leaf: rgb(0x4c7a3a), leaf2: rgb(0x37622f), leaf3: rgb(0x71935a), silver: rgb(0x8a9f78), pot: rgb(0xb5603a), petal: [rgb(0xd23a4e), rgb(0xf0a63c), rgb(0xe9d9f0), rgb(0x9a5fc0), rgb(0xf4e9d6)] as RGB[],
};
const GLOW = { bulb: [2.6, 1.55, 0.62] as RGB, pane: [0.50, 0.225, 0.062] as RGB, paneLow: [0.80, 0.40, 0.125] as RGB, dim: [0.20, 0.09, 0.035] as RGB, neon: [1.6, 0.62, 0.30] as RGB, lantern: [1.45, 0.90, 0.38] as RGB };
const NIGHT: RGB = [0.10, 0.15, 0.24];

// ————————————————————————————————————————————————— Guirlandes

interface Cable { a: P3; b: P3; sag: number }
const CABLES: Cable[] = [
  { a: [-3.0, 4.7, -5.75], b: [-3.2, 3.55, 3.9], sag: 0.75 },
  { a: [2.4, 4.7, -5.75], b: [3.6, 3.55, 3.3], sag: 0.75 },
  { a: [-7.2, 4.6, -1.6], b: [0, 3.95, 0], sag: 0.40 },
  { a: [0, 3.95, 0], b: [7.2, 4.6, -1.2], sag: 0.40 },
  { a: [-3.2, 3.55, 3.9], b: [3.6, 3.55, 3.3], sag: 0.55 },
  { a: [-7.2, 4.4, 4.6], b: [-3.2, 3.55, 3.9], sag: 0.35 },
  { a: [3.6, 3.55, 3.3], b: [7.2, 4.5, 2.4], sag: 0.35 },
  { a: [0, 3.95, 0], b: [-0.3, 4.75, -5.75], sag: 0.4 },
];
const along = (c: Cable, t: number): P3 => [c.a[0] + (c.b[0] - c.a[0]) * t, c.a[1] + (c.b[1] - c.a[1]) * t - c.sag * 4 * t * (1 - t), c.a[2] + (c.b[2] - c.a[2]) * t];
const span = (c: Cable): number => Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]);

function garlands(g: Geo): void {
  for (const c of CABLES) {
    const n = Math.round(span(c) / 0.46);
    g.tube('lacquer', Array.from({ length: n * 2 + 1 }, (_, i) => along(c, i / (n * 2))), 0.007, 4, C.iron);
    for (let i = 1; i < n; i++) g.at(...along(c, i / n), () => {
      g.prism('lacquer', [[0.013, -0.045], [0.013, 0], [0, 0.004]], 5, C.iron);
      g.prism('glow', [[0, -0.165], [0.040, -0.128], [0.046, -0.095], [0.014, -0.045]], 6, GLOW.bulb);
    }, i);
  }
}

// ————————————————————————————————————————————————— Lumière précalculée

const LAMPS: P3[] = [[-3.2, 3.18, 3.9], [3.6, 3.18, 3.3]];
export const SQUARE_LIGHTS: BakeLight[] = [
  { p: [0, LANTERN_Y + 0.1, 0], size: [0.2, 0.08, 0.2], color: amber, power: 23, cone: [0.60, 0.22], dir: [0, -1, 0] },
  { p: [0, LANTERN_Y + 0.2, 0], size: [0.3, 0.15, 0.3], color: amber, power: 4.5 },
  ...CABLES.flatMap((c) => { const n = Math.max(2, Math.round(span(c) / 1.35)); return Array.from({ length: n }, (_, i): BakeLight => { const p = along(c, (i + 0.5) / n); return { p: [p[0], p[1] - 0.12, p[2]], size: [0.35, 0.05, 0.35], color: amber, power: 1.1 }; }); }),
  ...LAMPS.map((p): BakeLight => ({ p, size: [0.10, 0.12, 0.10], color: amber, power: 5.5 })),
  // Vitrines du café, qui débordent sur les pavés
  ...[-3.1, 0.1, 2.0].map((x): BakeLight => ({ p: [x, 1.5, SQUARE.north + 0.45], size: [0.8, 0.6, 0.05], color: warm, power: 3.2, dir: [0, -0.25, 0.97], cone: [0.7, 0] })),
  { p: [6.6, 2.15, 0.6], size: [0.1, 0.05, 0.6], color: warm, power: 2.6 },
  { p: [5.2, 2.6, -9.5], size: [0.2, 0.2, 0.2], color: amber, power: 7 }, { p: [10.4, 2.6, 4.3], size: [0.2, 0.2, 0.2], color: amber, power: 6 },
  { p: [0, 2.5, SQUARE.south + 1.6], size: [0.2, 0.2, 0.2], color: amber, power: 3 },
];
/** Ciel du soir vu depuis un point dégagé : bleu au zénith, encore orangé au ras des toits, à l'ouest. */
export function duskSky(d: { x: number; y: number; z: number }): P3 {
  if (d.y < 0) return [0, 0, 0];
  const low = (1 - d.y) ** 3, west = 0.5 + 0.5 * Math.max(-1, Math.min(1, -d.x));
  return [0.050 + low * (0.07 + 0.22 * west), 0.085 + low * (0.03 + 0.05 * west), 0.215 + low * 0.05];
}

// ————————————————————————————————————————————————— Façades (plan XY, face vers +z)

interface Pane { lit: 0 | 1 | 2; open?: number; flowers?: boolean }
function opening(...a: Parameters<typeof window_>): void {
  a[0].coarse(() => window_(...a));
}
function window_(g: Geo, x: number, y: number, w: number, h: number, shutter: RGB, o: Pane): void {
  const z = 0.012, t = 0.07;
  // Vitre sombre ou pièce éclairée derrière un rideau
  if (o.lit) {
    const [hi, lo] = o.lit === 2 ? [GLOW.pane, GLOW.paneLow] : [GLOW.dim, GLOW.dim];
    g.facet('glow', [[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h * 0.45, z], [x - w / 2, y + h * 0.45, z]], lo);
    g.facet('glow', [[x - w / 2, y + h * 0.45, z], [x + w / 2, y + h * 0.45, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], hi);
    for (const s of [-1, 1]) g.facet('glow', [[x + s * w / 2, y, z + 0.004], [x + s * w * (s < 0 ? 0.40 : 0.30), y, z + 0.004], [x + s * w * 0.18, y + h, z + 0.004], [x + s * w / 2, y + h, z + 0.004]], [hi[0] * 0.55, hi[1] * 0.42, hi[2] * 0.38], true);
  } else g.quad('bottle', [x - w / 2, y, z], [w, 0, 0], [0, h, 0], NIGHT, 1, 1);
  // Encadrement de pierre, appui et petits bois
  for (const s of [-1, 1]) g.box('stucco', x + s * (w / 2 + t / 2), y + h / 2, 0.03, t, h + t * 2, 0.06, C.white, 'z', 0.5);
  g.box('stucco', x, y + h + t / 2, 0.035, w, t, 0.07, C.white, 'z', 0.5);
  g.box('stucco', x, y - 0.05, 0.07, w + 0.24, 0.08, 0.16, C.white, 'z', 0.5);
  g.box('lacquer', x, y + h / 2, 0.022, 0.035, h, 0.02, C.white, 'zyY');
  for (const k of [0.33, 0.68]) g.box('lacquer', x, y + h * k, 0.022, w, 0.026, 0.02, C.white, 'zxX');
  // Volets à lames, plus ou moins ouverts
  const sw = w / 2 + 0.02, open = o.open ?? 1;
  for (const s of [-1, 1]) g.at(x + s * (w / 2 + t + 0.005), y, 0.065, () => {
    const cx = s * sw / 2;
    g.box('lacquer', cx, h / 2, 0, sw, h, 0.032, shutter, 'y');
    const d: RGB = [shutter[0] * 0.55, shutter[1] * 0.55, shutter[2] * 0.55], hi: RGB = [shutter[0] * 1.25, shutter[1] * 1.25, shutter[2] * 1.25];
    for (const [y0, y1] of [[0.07, 0.47], [0.53, 0.93]] as const) {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = h * (y0 + ((y1 - y0) * i) / n), b = a + (h * (y1 - y0)) / n;
        for (const f of [1, -1]) g.facet('lacquer', f > 0 ? [[cx - sw * 0.36, a, 0.030], [cx + sw * 0.36, a, 0.030], [cx + sw * 0.36, b, 0.017], [cx - sw * 0.36, b, 0.017]] : [[cx + sw * 0.36, a, -0.030], [cx - sw * 0.36, a, -0.030], [cx - sw * 0.36, b, -0.017], [cx + sw * 0.36, b, -0.017]], i % 2 ? d : hi);
      }
    }
  }, s * (1 - open) * -2.5);
  if (o.flowers) planter(g, x, y + 0.02, 0.17, w + 0.05, 0.13);
}
/** Jardinière fleurie. */
function planter(g: Geo, x: number, y: number, z: number, w: number, d: number, box: RGB = C.iron): void {
  g.box('lacquer', x, y + 0.055, z, w, 0.13, d, box);
  const n = Math.round(w / 0.10);
  for (let i = 0; i < n; i++) {
    const a = x - w / 2 + 0.05 + (i * (w - 0.1)) / Math.max(1, n - 1), k = (i * 7 + Math.round(x * 13)) % 5, hh = 0.10 + ((i * 37) % 7) * 0.012;
    clump(g, a, y + 0.13, z + ((i % 3) - 1) * d * 0.22, 0.095, hh, i);
    g.at(a + 0.02, y + 0.15 + hh * 0.75, z + d * 0.32, () => blossom(g, C.petal[k]!), i, 1, 0.5);
    if (i % 2) g.at(a - 0.03, y + 0.10, z + d * 0.62, () => blossom(g, C.petal[(k + 1) % 5]!, 0.026), i * 2, 1, 0.9);
  }
}
/** Fleur vue de loin : une corolle évasée et son cœur. */
function blossom(g: Geo, c: RGB, r = 0.032): void {
  g.prism('velvet', [[0, -r * 0.7], [r, r * 0.35], [0, r * 0.8]], 5, c);
}
/** Touffe de feuilles pliées. */
function clump(g: Geo, x: number, y: number, z: number, r: number, h: number, seed: number, c: RGB[] = [C.leaf, C.leaf2, C.leaf3], n = 6): void {
  g.at(x, y, z, () => {
    for (let i = 0; i < n; i++) {
      const a = seed + i * 2.4, q = r * (0.7 + ((i * 31 + seed * 7) % 10) * 0.05), s = Math.sin(a), k = Math.cos(a), w = r * 0.42, m = h * (0.55 + (i % 3) * 0.2);
      g.facet('leaf', [[0, 0, 0], [s * q * 0.55 + k * w, m, k * q * 0.55 - s * w], [s * q, h * (0.7 + (i % 2) * 0.35), k * q], [s * q * 0.55 - k * w, m, k * q * 0.55 + s * w]], c[i % c.length]!);
    }
  });
}

interface HouseStyle { wall: RGB; shutter: RGB; base: RGB; h: number; cols: number; ground: 'door' | 'shop' | 'none'; seed: number; top?: number; bottom?: number }
/** Maison de ville : soubassement, étages, corniche, toit de tuiles et cheminées. */
function house(g: Geo, w: number, s: HouseStyle): void {
  const { h } = s, x0 = -w / 2, rnd = (i: number) => ((Math.imul(s.seed * 31 + i * 17, 2654435761) >>> 0) % 1000) / 1000;
  g.quad('stucco', [x0, 0.62, 0], [w, 0, 0], [0, h - 0.62, 0], s.wall, 0.4, 0.24);
  g.box('stucco', 0, 0.31, 0.02, w, 0.62, 0.06, s.base, 'zy', 0.4);
  // Chaînes d'angle
  g.coarse(() => { for (const e of [-1, 1]) for (let y = 0.72, i = 0; y < h - 0.5; y += 0.36, i++) g.box('stucco', e * (w / 2 - (i % 2 ? 0.13 : 0.18)), y + 0.13, 0.015, i % 2 ? 0.26 : 0.36, 0.30, 0.035, C.white, 'z', 0.5); });
  const top = s.top ?? 2;
  g.box('stucco', 0, 2.92, 0.045, w, 0.10, 0.09, C.white, 'z', 0.5);
  g.box('stucco', 0, h - 0.06, 0.12, w, 0.14, 0.28, C.white, 'z', 0.5);
  g.box('stucco', 0, h - 0.18, 0.06, w, 0.10, 0.14, C.white, 'z', 0.5);
  const cw = (w - 0.7) / s.cols;
  for (let f = 0; f < top; f++) for (let c = 0; c < s.cols; c++) {
    const r = rnd(f * 10 + c), y = 3.35 + f * 1.95;
    if (y + 1.3 > h - 0.2) continue;
    opening(g, -w / 2 + 0.35 + cw * (c + 0.5), y, Math.min(0.78, cw * 0.42), 1.28, s.shutter, { lit: r > 0.62 ? 2 : r > 0.42 ? 1 : 0, open: r < 0.16 ? 0.62 : 1, flowers: f === 0 && r > 0.25 });
  }
  if (s.ground === 'door') {
    const dx = -w / 2 + 0.35 + cw * 0.5;
    g.box('stucco', dx, 1.22, 0.05, 1.22, 2.44, 0.12, C.white, 'zy', 0.5);
    g.box('lacquer', dx, 1.12, 0.10, 0.92, 2.22, 0.06, s.shutter, 'zy');
    for (const [px, py, pw, ph] of [[-0.21, 0.55, 0.30, 0.62], [0.21, 0.55, 0.30, 0.62], [-0.21, 1.42, 0.30, 0.86], [0.21, 1.42, 0.30, 0.86]] as const) g.box('lacquer', dx + px, py, 0.137, pw, ph, 0.02, [s.shutter[0] * 1.3, s.shutter[1] * 1.3, s.shutter[2] * 1.3], 'z');
    g.ball('brass', dx + 0.36, 1.02, 0.16, 0.032, 8, C.brass);
    g.box('stucco', dx, 0.06, 0.22, 1.3, 0.12, 0.42, C.stone, 'zy', 0.5);
    for (let c = 1; c < s.cols; c++) opening(g, -w / 2 + 0.35 + cw * (c + 0.5), 1.12, Math.min(0.78, cw * 0.42), 1.3, s.shutter, { lit: rnd(40 + c) > 0.5 ? 2 : 0, open: rnd(50 + c) < 0.35 ? 0.62 : 1, flowers: true });
  }
  // Pignons, pour qu'aucun jour n'apparaisse entre deux façades
  const d = 2.4, rise = 1.25;
  for (const e of [-1, 1]) {
    const x = (e * w) / 2;
    g.quad('stucco', e > 0 ? [x, 0, 0] : [x, 0, -d], [0, 0, -e * d], [0, h, 0], s.wall, 0.4, 0.8);
    g.facet('stucco', e > 0 ? [[x, h, 0.05], [x, h, -d], [x, h + rise, -d]] : [[x, h, -d], [x, h, 0.05], [x, h + rise, -d]], s.wall);
  }
  // Toit : pente de tuiles, puis cheminées
  g.quad('tile', [-w / 2 - 0.05, h, 0.30], [w + 0.1, 0, 0], [0, rise, -d], undefined, 0.8, 0.4);
  g.box('tile', 0, h - 0.01, 0.31, w + 0.1, 0.05, 0.05, [0.7, 0.7, 0.7], 'z');
  for (const [cx, k] of [[-w * 0.28, 1], [w * 0.33, 0.8]] as const) g.at(cx, h + 0.7, -1.3, () => {
    g.box('stucco', 0, 0.5 * k, 0, 0.62, 1.3 * k, 0.42, s.wall, 'y', 0.5);
    g.box('stucco', 0, 1.18 * k, 0, 0.72, 0.09, 0.52, C.stone, '', 0.5);
    for (const q of [-0.16, 0.16]) g.at(q, 1.2 * k, 0, () => g.prism('lacquer', [[0.075, 0], [0.06, 0.28], [0.05, 0.28]], 7, C.pot));
  });
}

// ————————————————————————————————————————————————— Le café

const CAFE = { x0: -4.6, x1: 3.7 } as const;
function cafe(g: Geo): void {
  const w = CAFE.x1 - CAFE.x0, cx = (CAFE.x0 + CAFE.x1) / 2, wood = C.green, wd = C.greenDark;
  g.at(cx, 0, SQUARE.north, () => {
    house(g, w, { wall: C.cream, shutter: C.teal, base: C.stoneDark, h: 5.3, cols: 4, ground: 'none', seed: 5 });
    // Devanture de bois peint
    g.box('lacquer', 0, 0.34, 0.12, w - 0.5, 0.68, 0.24, wood, 'zy');
    g.box('lacquer', 0, 2.62, 0.14, w - 0.4, 0.42, 0.28, wood, 'z');
    g.box('brass', 0, 2.86, 0.16, w - 0.3, 0.035, 0.34, C.brass);
    g.box('brass', 0, 2.40, 0.285, w - 0.4, 0.02, 0.012, C.brass, 'z');
    const bays: [number, number, 'glass' | 'door'][] = [[-3.72, 1.55, 'glass'], [-2.08, 1.55, 'glass'], [-0.72, 1.02, 'door'], [0.72, 1.55, 'glass'], [2.36, 1.55, 'glass'], [3.55, 0.62, 'glass']];
    for (const [bx, bw, kind] of bays) {
      const y0 = kind === 'door' ? 0.42 : 0.70, h = 2.40 - y0;
      // Salle éclairée : fond chaud, étagères de bouteilles, tables en silhouette
      g.quad('glow', [bx - bw / 2, y0, 0.05], [bw, 0, 0], [0, h * 0.5, 0], GLOW.paneLow, 1, 1);
      g.quad('glow', [bx - bw / 2, y0 + h * 0.5, 0.05], [bw, 0, 0], [0, h * 0.5, 0], GLOW.pane, 1, 1);
      if (kind === 'glass') {
        for (const sy of [1.55, 1.98]) {
          g.box('lacquer', bx, sy, 0.10, bw, 0.025, 0.09, C.iron, 'z');
          for (let i = 0; i < Math.round(bw / 0.13); i++) if ((i * 7 + Math.round(bx * 5) + Math.round(sy * 9)) % 4) bottle(g, bx - bw / 2 + 0.08 + i * 0.13, sy + 0.012, 0.10, Math.abs(i * 5 + Math.round(bx * 3)) % 9);
        }
        g.facet('glow', [[bx - bw * 0.30, 0.70, 0.075], [bx + bw * 0.05, 0.70, 0.075], [bx, 0.98, 0.075], [bx - bw * 0.25, 0.98, 0.075]], [0.10, 0.045, 0.02]);
      }
      g.quad('bottle', [bx - bw / 2, y0, 0.165], [bw, 0, 0], [0, 0.03, 0], C.iron, 1, 1);
      for (const s of [-1, 1]) g.box('lacquer', bx + s * (bw / 2 + 0.045), 1.4, 0.13, 0.10, 2.05, 0.26, wood, 'z');
      if (kind === 'glass') for (const q of [-0.17, 0.17]) g.box('lacquer', bx + bw * q, y0 + h / 2, 0.16, 0.03, h, 0.03, wood, 'zyY');
      g.box('lacquer', bx, 2.06, 0.165, bw, 0.03, 0.03, wood, 'zxX');
      if (kind === 'glass') { g.box('lacquer', bx, 0.36, 0.247, bw - 0.14, 0.42, 0.018, wd, 'z'); g.box('brass', bx, 0.60, 0.25, bw - 0.1, 0.012, 0.01, C.brass, 'z'); }
      else {
        g.box('lacquer', bx, 0.62, 0.15, bw, 0.60, 0.05, wood, 'z');
        for (const s of [-1, 1]) g.box('lacquer', bx + s * (bw / 2 - 0.05), 1.35, 0.15, 0.10, 2.05, 0.05, wood, 'z');
        g.box('brass', bx + bw / 2 - 0.10, 1.12, 0.19, 0.025, 0.30, 0.03, C.brass);
        g.box('stucco', bx, 0.05, 0.42, 1.35, 0.10, 0.5, C.stone, 'zy', 0.5);
      }
    }
    // Store rayé à lambrequin
    const aw = w - 0.2, n = 26, sw = aw / n, y1 = 2.98, y0 = 2.46, dz = 1.25;
    for (let i = 0; i < n; i++) {
      const a = -aw / 2 + i * sw, c = i % 2 ? C.red : C.white;
      g.quad('fabric', [a, y0, 0.30 + dz], [sw, 0, 0], [0, y1 - y0, -dz], c, 1, 0.32);
      g.quad('fabric', [a, y1 - 0.004, 0.30], [sw, 0, 0], [0, y0 - y1, dz], [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], 1, 0.32);
      g.facet('fabric', [[a, y0 - 0.12, 0.302 + dz], [a + sw / 2, y0 - 0.20, 0.302 + dz], [a + sw, y0 - 0.12, 0.302 + dz], [a + sw, y0, 0.302 + dz], [a, y0, 0.302 + dz]], c, true);
    }
    for (const s of [-1, 1]) g.tube('lacquer', [[s * (aw / 2 - 0.05), 2.36, 0.16], [s * (aw / 2 - 0.05), y0 - 0.01, 0.28 + dz]], 0.014, 5, C.iron);
    // Enseigne : tubes lumineux au-dessus du store
    g.at(0, 3.02, 0.34, () => {
      g.box('lacquer', 0, 0.21, -0.03, 2.6, 0.62, 0.05, C.greenDark);
      for (const [x, y, ww, hh] of [[0, -0.09, 2.6, 0.02], [0, 0.51, 2.6, 0.02]] as const) g.box('brass', x, y, 0.0, ww, hh, 0.02, C.brass, 'z');
      const T: Record<string, [number, number][][]> = {
        C: [[[0.26, 0.33], [0.17, 0.40], [0.07, 0.38], [0, 0.27], [0, 0.13], [0.07, 0.02], [0.17, 0], [0.26, 0.07]]], A: [[[0, 0], [0.14, 0.40], [0.28, 0]], [[0.06, 0.15], [0.22, 0.15]]],
        F: [[[0, 0], [0, 0.40], [0.24, 0.40]], [[0, 0.21], [0.19, 0.21]]], É: [[[0.24, 0], [0, 0], [0, 0.40], [0.24, 0.40]], [[0, 0.21], [0.19, 0.21]], [[0.09, 0.455], [0.17, 0.495]]],
      };
      [...'CAFÉ'].forEach((l, i) => { for (const p of T[l]!) g.tube('glow', p.map(([x, y]): P3 => [-0.92 + i * 0.48 + x, y, 0.025]), 0.017, 5, GLOW.neon); });
    });
  });
  // Bacs de lavande de part et d'autre de l'entrée
  for (const x of [-2.05, 1.0]) {
    g.box('lacquer', x, 0.25, -5.35, 1.0, 0.44, 0.40, C.green, 'y');
    for (const e of [-1, 1]) g.ball('brass', x + e * 0.47, 0.50, -5.18, 0.03, 6, C.brass);
    for (let i = 0; i < 20; i++) {
      const px = x - 0.42 + (i % 10) * 0.093, pz = -5.45 + Math.floor(i / 10) * 0.18;
      clump(g, px, 0.46, pz, 0.10, 0.24 + (i % 3) * 0.03, i, [C.silver, C.leaf3], 5);
      for (const q of [0, 1]) g.at(px + (q - 0.5) * 0.05, 0.72 + ((i + q) % 3) * 0.03, pz + (q - 0.5) * 0.06, () => g.prism('velvet', [[0.016, 0], [0, 0.13]], 4, rgb(0x7a5fb4)), i);
    }
  }
}

// ————————————————————————————————————————————————— Mobilier de la place

function streetlamp(g: Geo, x: number, z: number): void {
  g.at(x, 0, z, () => {
    g.prism('lacquer', [[0.17, 0], [0.17, 0.10], [0.11, 0.16], [0.10, 0.42], [0.07, 0.50], [0.055, 0.62], [0.045, 1.3], [0.06, 1.34], [0.06, 1.40], [0.04, 1.45], [0.032, 2.85], [0.07, 2.92], [0.10, 2.97]], 8, C.iron);
    g.tube('lacquer', [[-0.28, 2.70, 0], [0.28, 2.70, 0]], 0.012, 5, C.iron);
    // Lanterne à quatre pans
    g.prism('glow', [[0.095, 2.99], [0.17, 3.36]], 4, GLOW.lantern, { rot: Math.PI / 4 });
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; g.tube('lacquer', [[Math.sin(a) * 0.10, 2.97, Math.cos(a) * 0.10], [Math.sin(a) * 0.178, 3.37, Math.cos(a) * 0.178]], 0.011, 4, C.iron); }
    g.prism('lacquer', [[0.20, 3.36], [0.20, 3.39], [0.08, 3.50], [0.045, 3.56], [0.05, 3.60], [0, 3.66]], 4, C.iron, { rot: Math.PI / 4 });
  });
}
/** Grande lanterne de fer et de verre, suspendue aux guirlandes au-dessus de la table. */
function lantern(g: Geo): void {
  g.at(0, LANTERN_Y, 0, () => {
    const R0 = 0.23, R1 = 0.36, h = 0.50;
    g.prism('glow', [[0, 0.012], [R0 - 0.02, 0.012]], 6, [1.7, 1.12, 0.5], { inside: false });
    g.facet('glow', Array.from({ length: 6 }, (_, i): P3 => { const a = -(i / 6) * TAU; return [Math.sin(a) * (R0 - 0.02), 0.004, Math.cos(a) * (R0 - 0.02)]; }), [1.75, 1.18, 0.55]);
    g.prism('glow', [[R0, 0.02], [(R0 + R1) / 2, h / 2]], 6, [1.4, 0.88, 0.37]);
    g.prism('glow', [[(R0 + R1) / 2, h / 2], [R1, h]], 6, [1.05, 0.62, 0.24]);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.tube('lacquer', [[Math.sin(a) * R0, 0, Math.cos(a) * R0], [Math.sin(a) * (R1 + 0.006), h, Math.cos(a) * (R1 + 0.006)]], 0.012, 5, C.iron); }
    g.torus('lacquer', 0, 0.01, 0, R0, 0.014, 6, 5, C.iron);
    g.torus('lacquer', 0, h / 2, 0, (R0 + R1) / 2 + 0.004, 0.008, 6, 4, C.iron);
    g.prism('lacquer', [[R1 + 0.05, h - 0.01], [R1 + 0.05, h + 0.025], [0.20, h + 0.20], [0.10, h + 0.25], [0.10, h + 0.31], [0.03, h + 0.36], [0, h + 0.38]], 6, C.iron);
    for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TAU; g.at(Math.sin(a) * (R1 + 0.02), h + 0.03, Math.cos(a) * (R1 + 0.02), () => g.prism('brass', [[0, 0], [0.018, 0.02], [0, 0.06]], 4, C.brass)); }
    g.tube('lacquer', [[0, h + 0.36, 0], [0, 3.95 - LANTERN_Y, 0]], 0.010, 5, C.iron);
  });
}
/** Olivier en caisse, tronc noueux. */
function olive(g: Geo, x: number, z: number): void {
  g.at(x, 0, z, () => {
    g.box('lacquer', 0, 0.33, 0, 0.78, 0.60, 0.78, C.green, 'y');
    for (const a of [-1, 1]) for (const b of [-1, 1]) { g.box('lacquer', a * 0.39, 0.36, b * 0.39, 0.09, 0.70, 0.09, C.greenDark); g.ball('brass', a * 0.39, 0.75, b * 0.39, 0.045, 6, C.brass); }
    g.tube('walnut', [[0, 0.6, 0], [0.05, 0.95, 0.03], [-0.04, 1.35, 0.02], [0.03, 1.75, -0.03]], 0.075, 6, [0.8, 0.75, 0.68]);
    for (const [bx, by, bz] of [[0.42, 2.35, 0.2], [-0.42, 2.3, -0.12], [0.05, 2.6, -0.35], [-0.1, 2.5, 0.42]] as const) g.tube('walnut', [[0.02, 1.7, -0.02], [bx * 0.5, (1.7 + by) / 2, bz * 0.5], [bx, by, bz]], 0.034, 5, [0.8, 0.75, 0.68]);
    for (let i = 0; i < 74; i++) {
      const a = i * 2.39996, v = 1 - (2 * (i + 0.5)) / 74, r = Math.sqrt(1 - v * v), k = 0.72 + ((i * 29) % 10) * 0.05;
      g.at(Math.sin(a) * r * 0.80 * k, 2.42 + v * 0.62 * k, Math.cos(a) * r * 0.80 * k, () => clump(g, 0, -0.08, 0, 0.21, 0.17, i, [C.silver, C.leaf3, C.leaf], 6), i * 1.7, 1, v * 0.6);
    }
  });
}
/** Colonne Morris couverte d'affiches. */
function column(g: Geo, x: number, z: number): void {
  g.at(x, 0, z, () => {
    g.prism('lacquer', [[0.60, 0], [0.60, 0.14], [0.53, 0.20], [0.52, 0.42], [0.56, 0.45], [0.50, 0.50]], 12, C.green);
    g.prism('stucco', [[0.48, 0.50], [0.48, 2.34]], 12, C.sand, { uv: 0.5 });
    g.prism('lacquer', [[0.50, 2.30], [0.66, 2.40], [0.66, 2.52], [0.58, 2.56], [0.50, 2.80], [0.34, 3.02], [0.12, 3.18], [0.05, 3.22], [0.07, 3.30], [0, 3.44]], 12, C.green);
    g.prism('brass', [[0.665, 2.44], [0.672, 2.46], [0.665, 2.48]], 12, C.brass);
    for (let i = 0; i < 12; i++) g.at(0, 2.40, 0, () => g.facet('lacquer', [[-0.15, 0.0, 0.652], [0, -0.13, 0.652], [0.15, 0, 0.652]], C.greenDark, true), ((i + 0.5) / 12) * TAU);
    const posters: [RGB, RGB, RGB][] = [[C.wine, C.cream, C.brass], [C.teal, C.white, C.red], [C.cream, C.red, C.iron], [C.ochre, C.greenDark, C.white], [C.white, C.teal, C.wine], [C.greenDark, C.brass, C.cream]];
    posters.forEach(([a, b, c], i) => g.at(0, 0, 0, () => {
      const r = 0.481, w = 0.40, y = 0.78 + (i % 2) * 0.06, h = 1.28;
      g.quad('fabric', [-w / 2, y, r], [w, 0, 0], [0, h, 0], a, 1, 0.3);
      if (i % 3 === 0) for (let k = 0; k <= 8; k++) { const t = 0.3 + (k / 8) * (Math.PI - 0.6); bar2(g, 0, y + 0.42, Math.cos(t) * 0.17, y + 0.42 + Math.sin(t) * 0.52, 0.014, r + 0.004, b, 'brass'); }
      else if (i % 3 === 1) { g.at(0, y + 0.70, r + 0.004, () => g.facet('plaster', Array.from({ length: 12 }, (_, k): P3 => [Math.cos((k / 12) * TAU) * 0.14, Math.sin((k / 12) * TAU) * 0.14, 0]), b)); g.quad('plaster', [-0.05, y + 0.36, r + 0.007], [0.10, 0, 0], [0, 0.42, 0], c, 1, 1); }
      else for (const [px, s] of [[-0.07, 1], [0.07, -1]] as const) g.facet('plaster', [[px, y + 0.44, r + 0.004], [px + 0.09, y + 0.66, r + 0.004], [px, y + 0.88, r + 0.004], [px - 0.09, y + 0.66, r + 0.004]], s > 0 ? b : c);
      for (const [q, ww] of [[0.10, 0.30], [0.19, 0.22], [1.12, 0.32]] as const) g.quad('plaster', [-ww / 2, y + q, r + 0.005], [ww, 0, 0], [0, 0.045, 0], c, 1, 1);
    }, (i / 6) * TAU + TAU / 24));
  });
}
/** Étal du fleuriste, adossé à la façade est. */
function florist(g: Geo): void {
  g.at(SQUARE.x, 0, 0.6, () => {
    for (let k = 0; k < 3; k++) {
      const y = 0.28 + k * 0.28, z = 0.82 - k * 0.27;
      g.box('walnut', 0, y - 0.02, z, 2.5, 0.04, 0.28, C.wood, '', 0.8);
      g.box('walnut', 0, y / 2 - 0.02, z + 0.12, 2.5, y - 0.02, 0.03, C.dark, 'z', 0.8);
      for (let i = 0; i < 8; i++) {
        const x = -1.09 + i * 0.311 + (k % 2) * 0.03, q = (i * 5 + k * 3) % 5, h = 0.20 + ((i + k) % 3) * 0.05;
        g.at(x, y, z, () => g.prism(q % 2 ? 'lacquer' : 'brass', [[0.055, 0], [0.085, 0.17], [0.075, 0.17], [0.07, 0.15], [0, 0.15]], 8, q % 2 ? C.pot : [0.62, 0.65, 0.68]));
        clump(g, x, y + 0.15, z, 0.13, h, i + k * 9, undefined, 7);
        for (let f = 0; f < 6; f++) { const a = f * 1.05 + i, r = f ? 0.08 : 0; g.at(x + Math.sin(a) * r, y + 0.17 + h * (f ? 0.85 : 1.05), z + Math.cos(a) * r, () => blossom(g, C.petal[q]!, 0.040), f, 1, 0.5); }
      }
    }
    // Auvent de toile et sa rampe
    for (let i = 0; i < 9; i++) {
      const a = -1.45 + i * (2.9 / 9), c = i % 2 ? C.green : C.white;
      g.quad('fabric', [a, 2.22, 1.15], [2.9 / 9, 0, 0], [0, 0.42, -1.12], c, 1, 0.3);
      g.quad('fabric', [a, 2.636, 0.03], [2.9 / 9, 0, 0], [0, -0.42, 1.12], [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], 1, 0.3);
      g.facet('fabric', [[a, 2.10, 1.152], [a + 2.9 / 18, 2.03, 1.152], [a + 2.9 / 9, 2.10, 1.152], [a + 2.9 / 9, 2.22, 1.152], [a, 2.22, 1.152]], c, true);
    }
    for (const x of [-0.8, 0, 0.8]) g.at(x, 2.14, 0.75, () => { g.prism('glow', [[0, -0.09], [0.035, -0.06], [0.02, 0]], 6, GLOW.bulb); g.tube('lacquer', [[0, 0, 0], [0, 0.22, 0]], 0.006, 4, C.iron); });
  }, -Math.PI / 2);
}
/** Banc public. */
function bench(g: Geo, x: number, z: number, ry: number): void {
  g.at(x, 0, z, () => {
    for (let i = 0; i < 4; i++) g.box('walnut', 0, 0.45, -0.17 + i * 0.115, 1.7, 0.03, 0.095, C.wood, '', 0.8);
    for (let i = 0; i < 3; i++) g.at(0, 0.60 + i * 0.13, -0.25 - i * 0.035, () => g.box('walnut', 0, 0, 0, 1.7, 0.10, 0.03, C.wood, '', 0.8), 0, 1, -0.25);
    for (const s of [-1, 1]) { g.tube('lacquer', [[s * 0.7, 0, 0.2], [s * 0.7, 0.42, 0.16], [s * 0.7, 0.42, -0.2], [s * 0.7, 0, -0.24]], 0.02, 5, C.iron); g.tube('lacquer', [[s * 0.7, 0.42, -0.2], [s * 0.7, 0.92, -0.36]], 0.018, 5, C.iron); }
  }, ry);
}
function bistro(g: Geo, x: number, z: number, a: number, busy: boolean, i: number): void {
  g.at(x, 0, z, () => {
    g.prism('lacquer', [[0.22, 0], [0.22, 0.02], [0.05, 0.06], [0.026, 0.12], [0.026, 0.69], [0.10, 0.715]], 8, C.iron);
    g.prism('marble', [[0.30, 0.715], [0.315, 0.725], [0.315, 0.745], [0.305, 0.755], [0, 0.755]], 20, undefined, {});
    g.prism('brass', [[0.316, 0.728], [0.32, 0.735], [0.316, 0.742]], 20, C.brass);
    for (const s of busy ? [0, Math.PI] : [0.1, 2.9]) g.at(Math.sin(s) * 0.62, 0, Math.cos(s) * 0.62, () => streetSeat(g, 0.95, i + (s > 1 ? 1 : 0)), s + Math.PI);
    // Photophore, verres et carafe
    g.at(0.02, 0.755, 0.03, () => { g.prism('glow', [[0.030, 0], [0.036, 0.07]], 8, [1.3, 0.7, 0.26]); g.prism('bottle', [[0.036, 0], [0.043, 0.085], [0.040, 0.085]], 8, [0.8, 0.7, 0.55]); });
    if (!busy) { glass(g, 0.14, 0.755, -0.1); glass(g, -0.13, 0.755, 0.09); }
    bottle(g, -0.06, 0.755, -0.14, 1 + i * 3);
  }, a);
}

// ————————————————————————————————————————————————— Assemblage

export function buildSquare(): Geo {
  const g = new Geo(0.2), { x: X, north: N, south: S } = SQUARE;
  // Pavés, prolongés dans les trois rues ; caniveau et trottoir du café
  g.quad('cobble', [-X, 0, S], [2 * X, 0, 0], [0, 0, N - S], undefined, 0.42, 0.16);
  g.quad('cobble', [LANE.x0 - 0.2, 0, N], [LANE.x1 - LANE.x0 + 1, 0, 0], [0, 0, -9], undefined, 0.42, 0.4);
  g.quad('cobble', [X, 0, SIDE.z1 + 0.4], [7, 0, 0], [0, 0, SIDE.z0 - SIDE.z1 - 0.6], undefined, 0.42, 0.4);
  g.quad('cobble', [-1.4, 0, S + 4.5], [2.8, 0, 0], [0, 0, -4.5], undefined, 0.42, 0.3);
  cafe(g);
  // Rue du nord : maisons fuyantes de chaque côté, puis une façade au loin
  g.at(LANE.x1 + 0.55, 0, N - 3.6, () => house(g, 7.2, { wall: C.ochre, shutter: C.green, base: C.stoneDark, h: 5.4, cols: 3, ground: 'door', seed: 11 }), -Math.PI / 2);
  g.at(CAFE.x1 - 0.02, 0, N - 3.4, () => { g.quad('stucco', [-3.4, 0, 0], [6.8, 0, 0], [0, 5.3, 0], C.cream, 0.4, 0.45); opening(g, 0.4, 3.35, 0.7, 1.28, C.teal, { lit: 2 }); }, Math.PI / 2);
  g.at(5.2, 0, N - 9.2, () => house(g, 7.5, { wall: C.rose, shutter: C.white, base: C.stoneDark, h: 4.8, cols: 3, ground: 'door', seed: 23, top: 1 }));
  // Ouest : deux maisons
  g.at(-X, 0, -2.55, () => house(g, 6.7, { wall: C.rose, shutter: C.green, base: C.stoneDark, h: 5.5, cols: 3, ground: 'door', seed: 3 }), Math.PI / 2);
  g.at(-X, 0, 3.5, () => house(g, 5.4, { wall: C.sand, shutter: C.wine, base: C.stoneDark, h: 6.9, cols: 3, ground: 'door', seed: 8 }), Math.PI / 2);
  // Retour de façade entre le café et la maison ouest
  g.at((-X + CAFE.x0) / 2, 0, N, () => house(g, CAFE.x0 + X, { wall: C.blue, shutter: C.white, base: C.stoneDark, h: 4.9, cols: 1, ground: 'door', seed: 14 }));
  // Est : maison du fleuriste, puis la rue latérale
  g.at(X, 0, (N + SIDE.z0) / 2 + 0.35, () => house(g, SIDE.z0 - N - 0.7, { wall: C.white, shutter: C.teal, base: C.stoneDark, h: 5.6, cols: 4, ground: 'none', seed: 19 }), -Math.PI / 2);
  g.at(X, 0, -3.6, () => opening(g, 0, 1.12, 0.8, 1.3, C.teal, { lit: 2, flowers: true }), -Math.PI / 2);
  g.at(X + 3.52, 0, SIDE.z0 + 0.1, () => house(g, 6.8, { wall: C.sand, shutter: C.green, base: C.stoneDark, h: 6.4, cols: 3, ground: 'door', seed: 31 }));
  g.at(X + 6.8, 0, 5.7, () => house(g, 6, { wall: C.ochre, shutter: C.wine, base: C.stoneDark, h: 5.8, cols: 2, ground: 'door', seed: 37, top: 1 }), -Math.PI / 2);
  g.at(X + 3.4, 0, SIDE.z1 + 0.5, () => house(g, 6.8, { wall: C.blue, shutter: C.white, base: C.stoneDark, h: 6.2, cols: 3, ground: 'door', seed: 41 }), Math.PI);
  // Sud : deux maisons de part et d'autre de la ruelle, dans le dos du joueur
  const sw = X - 1.3;
  for (const [s, seed, wall, shut] of [[-1, 43, C.ochre, C.teal], [1, 47, C.rose, C.green]] as const) {
    g.at(s * (1.3 + sw / 2), 0, S, () => house(g, sw, { wall, shutter: shut, base: C.stoneDark, h: 6.6, cols: 3, ground: 'door', seed }), Math.PI);
    g.at(s * 1.32, 0, S + 2.2, () => g.quad('stucco', [-2.2, 0, 0], [4.4, 0, 0], [0, 6.6, 0], wall, 0.4, 0.4), -s * Math.PI / 2);
  }
  g.at(0, 0, S + 4.4, () => house(g, 3, { wall: C.sand, shutter: C.wine, base: C.stoneDark, h: 5.6, cols: 1, ground: 'door', seed: 53, top: 1 }), Math.PI);

  g.coarse(() => {
    for (const p of LAMPS) streetlamp(g, p[0], p[2]);
    garlands(g);
    lantern(g);
    olive(g, -6.35, 2.55);
    column(g, 5.7, -3.2);
    florist(g);
    bench(g, -5.2, 5.72, Math.PI);
    BISTRO.forEach((b, i) => bistro(g, b.x, b.z, b.a, b.busy, i));
  }, 0.45);
  for (const [x, z, s] of [[-6.95, -4.9, 0.9], [-6.9, 0.55, 0.8], [6.85, -5.1, 0.9], [6.8, 5.75, 0.9]] as const) tub(g, x, z, s);
  // Ciel : grand dôme peint, jusque derrière les toits
  g.grid('sky', 48, 14, (u, v) => {
    const a = u * TAU, b = -0.05 + v * (Math.PI / 2 + 0.05), r = 24;
    const n: P3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
    return { p: [n[0] * r, n[1] * r, n[2] * r], n: [-n[0], -n[1], -n[2]], uv: [u, 1 - v] };
  }, undefined, true);
  return g;
}
/** Pot de terre cuite et son laurier. */
function tub(g: Geo, x: number, z: number, s: number): void {
  g.at(x, 0, z, () => {
    g.prism('stucco', [[0.17, 0], [0.24, 0.40], [0.27, 0.41], [0.27, 0.48], [0.22, 0.48], [0.21, 0.44], [0, 0.44]], 10, C.pot, { uv: 0.6 });
    for (let i = 0; i < 30; i++) { const a = i * 2.4, r = 0.30 * Math.sqrt((i % 10) / 10), y = 0.50 + (i / 30) * 0.62; clump(g, Math.sin(a) * r, y, Math.cos(a) * r, 0.20, 0.20, i, undefined, 6); }
  }, x, s);
}

// ————————————————————————————————————————————————— Table et chaises de la partie

/** Table de jeu dressée dehors : cerclage de fer, plateau de bois peint, pied de fonte. */
export function buildStreetTable(): Geo {
  const g = new Geo(0.09), H = TABLE.height, R = TABLE.radius, f = TABLE.felt;
  g.lathe('walnut', [[R * 0.6, H - 0.075], [R - 0.03, H - 0.075], [R - 0.004, H - 0.055], [R - 0.004, H - 0.016], [R - 0.014, H - 0.003], [f + 0.030, H + 0.004]], 72, C.wood, { uv: 0.6 });
  g.lathe('lacquer', [[R - 0.003, H - 0.060], [R + 0.006, H - 0.054], [R + 0.006, H - 0.022], [R - 0.003, H - 0.016]], 72, C.green);
  g.lathe('brass', [[f + 0.032, H + 0.003], [f + 0.026, H + 0.009], [f + 0.008, H + 0.009], [f, H]], 72, C.brass);
  // Fonte : fût torsadé et quatre pieds en volute
  g.prism('lacquer', [[0.075, 0.10], [0.095, 0.16], [0.06, 0.22], [0.055, 0.44], [0.085, 0.50], [0.07, 0.56], [0.16, 0.64], [0.60, 0.685]], 12, C.green);
  g.prism('brass', [[0.097, 0.155], [0.101, 0.165], [0.097, 0.175]], 12, C.brass);
  for (let i = 0; i < 4; i++) g.at(0, 0, 0, () => {
    g.tube('lacquer', [[0, 0.20, 0.05], [0, 0.235, 0.17], [0, 0.18, 0.31], [0, 0.07, 0.42], [0, 0.03, 0.52]], 0.032, 7, C.green);
    g.tube('lacquer', [[0, 0.36, 0.05], [0, 0.40, 0.15], [0, 0.33, 0.21], [0, 0.29, 0.14]], 0.016, 6, C.green);
    g.ball('brass', 0, 0.028, 0.53, 0.036, 8, C.brass);
  }, (i / 4) * TAU + Math.PI / 4);
  g.grid('carpet', 72, 18, (u, v) => {
    const a = u * TAU, r = v * (f + 0.003);
    return { p: [Math.sin(a) * r, H, Math.cos(a) * r], n: [0, 1, 0], uv: [0.5 + (Math.sin(a) * r) / f / 2, 0.5 - (Math.cos(a) * r) / f / 2] };
  }, undefined, true);
  return g;
}

/** Fauteuil de terrasse : rotin cintré, assise tressée. Mêmes hauteurs que le fauteuil du salon. */
export function streetSeat(g: Geo, s = 1, tone = 0): void {
  const S = SEAT_HEIGHT / s, cane = rgb(0xc89454), dark = rgb(0x8f6230), weave: [RGB, RGB] = tone % 2 ? [C.red, C.white] : [C.green, C.white];
  g.at(0, 0, 0, () => {
    for (const x of [-1, 1]) {
      g.tube('lacquer', [[x * 0.25, 0, 0.27], [x * 0.235, S * 0.5, 0.235], [x * 0.235, S - 0.02, 0.215]], 0.016, 6, cane);
      // Montant arrière, prolongé en arceau
      g.tube('lacquer', [[x * 0.27, 0, -0.30], [x * 0.24, S, -0.235], [x * 0.25, S + 0.30, -0.29], [x * 0.21, S + 0.50, -0.335], [x * 0.11, S + 0.575, -0.35], [0, S + 0.59, -0.355]], 0.016, 6, cane);
      g.tube('lacquer', [[x * 0.24, S * 0.42, 0.24], [x * 0.25, S * 0.42, -0.26]], 0.010, 5, dark);
      // Accoudoir
      g.tube('lacquer', [[x * 0.25, S + 0.26, -0.28], [x * 0.285, S + 0.235, -0.10], [x * 0.29, S + 0.22, 0.10], [x * 0.27, S + 0.13, 0.20], [x * 0.24, S - 0.02, 0.215]], 0.017, 6, cane);
    }
    g.tube('lacquer', [[-0.235, S * 0.42, 0.235], [0.235, S * 0.42, 0.235]], 0.010, 5, dark);
    // Assise arrondie, tressée en damier
    const seat = (y: number, up: boolean) => { const n = 6; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const X = (k: number) => -0.255 + (0.51 * k) / n, Z = (k: number) => -0.235 + (0.47 * k) / n;
      g.quad('fabric', [X(i), y, Z(j + 1)], [0.51 / n, 0, 0], [0, 0, -0.47 / n], up ? weave[(i + j) % 2]! : dark, 1, 0.3);
    } };
    seat(S + 0.028, true);
    for (const [cx, cz, w, d] of [[0, 0.235, 0.53, 0.03], [0, -0.235, 0.53, 0.03], [-0.255, 0, 0.03, 0.47], [0.255, 0, 0.03, 0.47]] as const) g.box('lacquer', cx, S + 0.006, cz, w, 0.055, d, cane);
    g.quad('fabric', [-0.25, S - 0.02, -0.23], [0.5, 0, 0], [0, 0, 0.46], dark, 1, 0.5);
    // Dossier tressé, légèrement creusé
    const nx = 6, ny = 6, P = (i: number, j: number): P3 => {
      const u = (i / nx) * 2 - 1, v = j / ny, w = 0.232 - 0.035 * v ** 3, top = 0.56 - 0.10 * Math.abs(u) ** 2.6;
      return [u * w, S + 0.10 + (top - 0.10) * v, -0.262 - 0.095 * v - 0.03 * (1 - u * u)];
    };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const c = weave[(i + j) % 2]!;
      g.facet('fabric', [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], c);
      const b = [P(i + 1, j), P(i, j), P(i, j + 1), P(i + 1, j + 1)].map(([x, y, z]): P3 => [x, y, z - 0.008]);
      g.facet('fabric', b, [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85]);
    }
    g.tube('lacquer', [[-0.24, S + 0.09, -0.262], [0, S + 0.09, -0.29], [0.24, S + 0.09, -0.262]], 0.011, 5, cane);
  }, 0, s);
}
export function buildStreetChair(): Geo {
  const g = new Geo(0.3);
  streetSeat(g);
  return g;
}
