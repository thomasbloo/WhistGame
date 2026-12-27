import { Geo, rgb, type P3, type RGB } from './geo';

/** Dimensions du salon (mètres). La table principale est à l'origine. */
export const ROOM = { x: 4.6, z: 4.2, h: 3.45 } as const;
export const TABLE = { radius: 0.80, felt: 0.695, height: 0.72 } as const;
export const LAMP_Y = 2.12;

/** Obstacles au sol pour la marche : cercles et boîtes. */
export type Collider = { kind: 'circle'; x: number; z: number; r: number } | { kind: 'box'; x: number; z: number; hx: number; hz: number };
export const COLLIDERS: Collider[] = [
  { kind: 'circle', x: 0, z: 0, r: 0.86 },
  { kind: 'box', x: 0, z: -3.15, hx: 2.35, hz: 0.42 },
  { kind: 'box', x: 0, z: -4.0, hx: 2.6, hz: 0.3 },
  { kind: 'box', x: -3.45, z: -0.55, hx: 0.62, hz: 1.12 },
  { kind: 'box', x: 4.15, z: 0, hx: 0.5, hz: 3.0 },
  { kind: 'circle', x: 3.3, z: -1.15, r: 0.34 },
  { kind: 'circle', x: 3.3, z: 1.15, r: 0.34 },
  { kind: 'box', x: -4.2, z: 2.35, hx: 0.42, hz: 0.98 },
  { kind: 'circle', x: -1.75, z: 3.75, r: 0.3 },
  { kind: 'circle', x: 1.75, z: 3.75, r: 0.3 },
  { kind: 'circle', x: -4.1, z: -3.6, r: 0.35 },
  { kind: 'circle', x: 4.1, z: -3.75, r: 0.35 },
];

export interface BakeLight {
  p: P3;
  /** Demi-dimensions pour des ombres douces. */
  size: P3;
  color: RGB;
  power: number;
  /** Cône vers le bas : [cos intérieur, cos extérieur]. */
  cone?: [number, number];
  dir?: P3;
}
const amber: RGB = [1, 0.62, 0.29];
const warm: RGB = [1, 0.72, 0.42];
const moon: RGB = [0.30, 0.48, 1];

export const LIGHTS: BakeLight[] = [
  { p: [0, LAMP_Y + 0.14, 0], size: [0.12, 0.05, 0.12], color: amber, power: 9.5, cone: [0.55, 0.30], dir: [0, -1, 0] },
  { p: [0, LAMP_Y + 0.28, 0], size: [0.3, 0.12, 0.3], color: amber, power: 0.9 },
  // Corniche lumineuse du plafond
  ...Array.from({ length: 12 }, (_, i): BakeLight => {
    const a = (i / 12) * Math.PI * 2;
    return { p: [Math.sin(a) * 1.72, 3.30, Math.cos(a) * 1.72], size: [0.2, 0.01, 0.2], color: warm, power: 0.34 };
  }),
  // Appliques
  ...([[-4.4, 1.0], [-4.4, -2.2]] as const).map(([x, z]): BakeLight => ({ p: [x, 2.05, z], size: [0.07, 0.12, 0.07], color: amber, power: 1.15 })),
  { p: [-1.2, 2.05, 4.0], size: [0.07, 0.12, 0.07], color: amber, power: 1.2 },
  { p: [1.2, 2.05, 4.0], size: [0.07, 0.12, 0.07], color: amber, power: 1.2 },
  { p: [-2.95, 2.05, -4.0], size: [0.07, 0.12, 0.07], color: amber, power: 1.1 },
  { p: [2.95, 2.05, -4.0], size: [0.07, 0.12, 0.07], color: amber, power: 1.1 },
  // Bar : étagères rétroéclairées et comptoir
  { p: [-1.25, 1.95, -3.88], size: [0.8, 0.5, 0.05], color: warm, power: 1.7 },
  { p: [1.25, 1.95, -3.88], size: [0.8, 0.5, 0.05], color: warm, power: 1.7 },
  { p: [0, 2.3, -3.86], size: [0.4, 0.4, 0.05], color: warm, power: 1.3 },
  { p: [-1.1, 0.16, -2.72], size: [0.9, 0.02, 0.03], color: amber, power: 0.28 },
  { p: [1.1, 0.16, -2.72], size: [0.9, 0.02, 0.03], color: amber, power: 0.28 },
  // Lampes des banquettes
  { p: [3.3, 1.03, -1.15], size: [0.08, 0.06, 0.08], color: amber, power: 0.8 },
  { p: [3.3, 1.03, 1.15], size: [0.08, 0.06, 0.08], color: amber, power: 0.8 },
  // Suspension de la roulette
  { p: [-3.45, 1.98, -0.55], size: [0.1, 0.04, 0.3], color: warm, power: 3.0, cone: [0.6, 0.35], dir: [0, -1, 0] },
  // Machines à sous
  { p: [-3.85, 1.45, 2.35], size: [0.05, 0.15, 0.6], color: [1, 0.5, 0.35], power: 0.5 },
  // Fenêtres
  ...[-2.1, 0, 2.1].map((z): BakeLight => ({ p: [4.42, 1.95, z], size: [0.02, 0.85, 0.5], color: moon, power: 2.1, dir: [-1, 0, 0], cone: [1, 0] })),
];

const C = {
  ivory: rgb(0xe8dabb), cream: rgb(0xcdb98f), teal: rgb(0x0e4a4c), wine: rgb(0x6a1424), navy: rgb(0x14233f), green: rgb(0x0f4a38),
  black: rgb(0x121014), wood: rgb(0xffffff), dark: rgb(0x9a8a80), brass: rgb(0xd6a24e), copper: rgb(0xb8663a), steel: rgb(0xb9bec6),
  leaf: rgb(0x2f6a35), leaf2: rgb(0x1d4a2a), pot: rgb(0x153c40), amberGlow: rgb(0xffb35c),
};
const GLOW = {
  shade: [2.6, 1.25, 0.42] as RGB, bulb: [9, 5.2, 2.2] as RGB, cove: [3.4, 2.1, 1.0] as RGB, bar: [0.95, 0.50, 0.17] as RGB,
  sconce: [2.6, 1.25, 0.42] as RGB, slot: [2.4, 1.2, 0.5] as RGB, strip: [3.2, 1.7, 0.6] as RGB,
};

export function buildRoom(): Geo {
  const g = new Geo(0.14);
  const { x: X, z: Z } = ROOM;

  // ————— Sol
  g.quad('parquet', [-X, 0, Z], [2 * X, 0, 0], [0, 0, -2 * Z], undefined, 0.62, 0.12);
  g.at(0, 0.006, 0, () => {
    const R = 2.05;
    g.grid('carpet', 72, 16, (u, v) => {
      const a = u * Math.PI * 2, r = v * R;
      return { p: [Math.sin(a) * r, 0, Math.cos(a) * r], n: [0, 1, 0], uv: [0.5 + (Math.sin(a) * r) / R / 2, 0.5 + (Math.cos(a) * r) / R / 2] };
    }, undefined, true);
    g.lathe('fabric', [[R, -0.006], [R, 0]], 72, C.wine);
  });
  // Tapis d'escalier de l'entrée
  g.quad('fabric', [-0.62, 0.005, Z], [1.24, 0, 0], [0, 0, -1.9], C.wine, 2);
  for (const s of [-1, 1]) g.quad('brass', [s * 0.62 - 0.012, 0.0065, Z], [0.024, 0, 0], [0, 0, -1.9], C.brass);

  ceiling(g);
  walls(g);
  bar(g);
  windows(g);
  roulette(g);
  slots(g);
  entrance(g);
  pendant(g);
  for (const [x, z, s] of [[-4.1, -3.6, 1.1], [4.1, -3.75, 1.0], [-1.75, 3.75, 0.95], [1.75, 3.75, 0.95]] as const) palm(g, x, z, s);
  return g;
}

function ceiling(g: Geo): void {
  const { x: X, z: Z, h: H } = ROOM;
  // Plafond avec coupole circulaire à gradins.
  const R = 1.95;
  const nA = 96;
  const edge = (a: number): [number, number] => {
    const s = Math.sin(a), c = Math.cos(a);
    const k = Math.min(X / Math.max(1e-6, Math.abs(s)), Z / Math.max(1e-6, Math.abs(c)));
    return [s * k, c * k];
  };
  g.grid('plaster', nA, 16, (u, v) => {
    const a = u * Math.PI * 2;
    const [ex, ez] = edge(a);
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    return { p: [x + (ex - x) * v, H, z + (ez - z) * v], n: [0, -1, 0] };
  }, C.cream);
  g.at(0, H, 0, () => {
    g.lathe('brass', [[R, 0], [R, -0.05], [R - 0.03, -0.05]], 96, C.brass, { inside: true });
    g.lathe('plaster', [[R - 0.03, -0.05], [R - 0.14, -0.05], [R - 0.14, -0.10], [R - 0.17, -0.10]], 96, C.ivory, { inside: true });
    g.lathe('glow', [[R - 0.172, -0.095], [R - 0.172, -0.02]], 96, GLOW.cove);
    g.lathe('plaster', [[R - 0.05, 0.10], [R - 0.3, 0.16], [R - 0.3, 0.22], [R - 0.75, 0.27], [R - 0.75, 0.33], [0.55, 0.36], [0.55, 0.40], [0, 0.40]], 72, C.cream, { inside: true });
    g.lathe('brass', [[0.56, 0.355], [0.50, 0.34], [0.20, 0.34], [0.16, 0.30], [0, 0.30]], 48, C.brass, { inside: true });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.at(0, 0, 0, () => g.box('brass', 0, 0.300, 0.98, 0.012, 0.01, 0.42, C.brass, 'y'), a);
    }
  });
  // Poutres et corniche étagée
  for (const [d, y, w] of [[0.0, H - 0.05, 0.16], [0.0, H - 0.13, 0.10], [0.0, H - 0.20, 0.055]] as const) {
    const h = 0.085, c = y > H - 0.06 ? C.ivory : C.cream;
    g.box('plaster', 0, y, -Z + w / 2 + d, 2 * X, h, w, c, 'zxX');
    g.box('plaster', 0, y, Z - w / 2 - d, 2 * X, h, w, c, 'ZxX');
    g.box('plaster', -X + w / 2 + d, y, 0, w, h, 2 * Z, c, 'xzZ');
    g.box('plaster', X - w / 2 - d, y, 0, w, h, 2 * Z, c, 'XzZ');
  }
  for (const [px, pz, lx, lz] of [[0, -Z + 0.058, 2 * X, 0.012], [0, Z - 0.058, 2 * X, 0.012], [-X + 0.058, 0, 0.012, 2 * Z], [X - 0.058, 0, 0.012, 2 * Z]] as const) {
    g.box('brass', px, H - 0.255, pz, lx, 0.02, lz, C.brass);
  }
}

/** Un pan de mur local : largeur w le long de +x, face vers +z. */
function wallPanel(g: Geo, w: number, opts: { paper?: boolean; wains?: boolean } = {}): void {
  const H = ROOM.h;
  const base = 1.05;
  if (opts.paper !== false) g.quad('wallpaper', [0, base, 0], [w, 0, 0], [0, H - base, 0], undefined, 1.35);
  if (opts.wains !== false) {
    g.quad('walnut', [0, 0, 0.0], [w, 0, 0], [0, base, 0], C.dark, 0.7);
    g.box('walnut', w / 2, 0.07, 0.02, w, 0.14, 0.04, C.wood, 'zyxX');
    g.box('walnut', w / 2, base, 0.03, w, 0.05, 0.06, C.wood, 'zxX');
    g.box('brass', w / 2, base + 0.032, 0.016, w, 0.014, 0.032, C.brass, 'zxX');
    const n = Math.max(1, Math.round(w / 0.62));
    const pw = w / n;
    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5) * pw;
      g.box('walnut', cx, 0.58, 0.012, pw - 0.10, 0.70, 0.024, C.wood, 'z', 0.7);
      // Filets de laiton en gradins
      const hw = pw / 2 - 0.085;
      for (const s of [-1, 1]) g.box('brass', cx + s * hw, 0.58, 0.0255, 0.008, 0.60, 0.006, C.brass, 'z');
      for (const y of [0.28, 0.88]) g.box('brass', cx, y, 0.0255, hw * 2, 0.008, 0.006, C.brass, 'z');
    }
  }
}

function pilaster(g: Geo): void {
  const H = ROOM.h;
  g.box('walnut', 0, H / 2 - 0.12, 0.045, 0.30, H - 0.24, 0.09, C.wood, 'zyY', 0.8);
  for (const x of [-0.075, 0, 0.075]) g.box('brass', x, 1.75, 0.0935, 0.016, 2.2, 0.012, C.brass, 'z');
  g.box('marble', 0, 0.12, 0.065, 0.36, 0.24, 0.13, undefined, 'zy');
  g.box('brass', 0, 0.247, 0.062, 0.35, 0.016, 0.124, C.brass, 'z');
  for (let k = 0; k < 3; k++) g.box(k === 1 ? 'brass' : 'plaster', 0, 2.98 + k * 0.06, 0.06 + k * 0.012, 0.32 + k * 0.05, 0.05, 0.12 + k * 0.024, k === 1 ? C.brass : C.ivory, 'z');
}

function sconce(g: Geo): void {
  g.box('brass', 0, 2.0, 0.02, 0.10, 0.36, 0.04, C.brass, 'z');
  g.box('brass', 0, 1.86, 0.07, 0.03, 0.03, 0.10, C.brass);
  // Tubes de verre étagés, comme un gratte-ciel miniature
  for (let i = -2; i <= 2; i++) {
    const k = Math.abs(i), len = 0.30 - k * 0.075;
    g.at(i * 0.031, 1.885, 0.115 - k * 0.014, () => g.box('glow', 0, len / 2, 0, 0.024, len, 0.024, GLOW.sconce));
  }
  g.lathe('brass', [[0, 0], [0, 0]], 3, C.brass);
  g.at(0, 1.855, 0.105, () => g.lathe('brass', [[0, 0], [0.035, 0.012], [0.05, 0.035], [0, 0.035]], 16, C.brass));
}

function poster(g: Geo, key: 'poster1' | 'poster2' | 'poster3', w = 0.62): void {
  const h = w * 1.5;
  g.box('brass', 0, 1.95, 0.018, w + 0.07, h + 0.07, 0.036, C.brass, 'z');
  g.box('lacquer', 0, 1.95, 0.02, w + 0.04, h + 0.04, 0.036, C.black, 'z');
  g.quad(key, [-w / 2, 1.95 - h / 2, 0.0385], [w, 0, 0], [0, h, 0], undefined, null);
}

function walls(g: Geo): void {
  const { x: X, z: Z } = ROOM;
  // Nord : le bar occupe le centre.
  g.at(-X, 0, -Z, () => wallPanel(g, 2 * X));
  // Ouest
  g.at(-X, 0, Z, () => wallPanel(g, 2 * Z), Math.PI / 2);
  // Sud, de part et d'autre de la porte
  g.at(X, 0, Z, () => wallPanel(g, X - 0.86), Math.PI);
  g.at(-0.86, 0, Z, () => wallPanel(g, X - 0.86), Math.PI);
  for (const x of [-X + 0.16, -2.45, 2.45, X - 0.16]) g.at(x, 0, -Z, () => pilaster(g));
  for (const z of [-Z + 0.3, -1.62, 0.42, Z - 0.3]) g.at(-X, 0, z, () => pilaster(g), Math.PI / 2);
  for (const x of [-X + 0.16, -2.6, 2.6, X - 0.16]) g.at(x, 0, Z, () => pilaster(g), Math.PI);
  g.at(-2.95, 0, -Z, () => sconce(g));
  g.at(2.95, 0, -Z, () => sconce(g));
  g.at(-1.2, 0, Z, () => sconce(g), Math.PI);
  g.at(1.2, 0, Z, () => sconce(g), Math.PI);
  g.at(-X, 0, 1.0, () => sconce(g), Math.PI / 2);
  g.at(-X, 0, -2.2, () => sconce(g), Math.PI / 2);
  g.at(-X, 0, -0.6, () => poster(g, 'poster2', 0.74), Math.PI / 2);
  g.at(-X, 0, -3.0, () => poster(g, 'poster3'), Math.PI / 2);
  g.at(-X, 0, 2.35, () => poster(g, 'poster1', 0.6), Math.PI / 2);
  g.at(-3.5, 0, Z, () => poster(g, 'poster3', 0.7), Math.PI);
  g.at(3.5, 0, Z, () => poster(g, 'poster1', 0.7), Math.PI);
}

function bar(g: Geo): void {
  const Z = ROOM.z;
  // Comptoir : façade cannelée, plateau de marbre, repose-pied.
  g.at(0, 0, -3.15, () => {
    const w = 4.4;
    g.box('walnut', 0, 0.53, 0, w, 1.06, 0.52, C.wood, 'yY', 0.8);
    for (let i = 0; i < 44; i++) {
      const x = -w / 2 + (i + 0.5) * (w / 44);
      g.at(x, 0.60, 0.26, () => g.grid('walnut', 5, 4, (u, v) => {
        const a = (u - 0.5) * Math.PI;
        return { p: [Math.sin(a) * 0.048, (v - 0.5) * 0.72, Math.cos(a) * 0.035], n: [Math.sin(a), 0, Math.cos(a)], uv: [v * 0.7, u * 0.12 + i * 0.13] };
      }));
    }
    for (const y of [0.22, 0.98]) g.box('brass', 0, y, 0.275, w + 0.02, 0.022, 0.06, C.brass);
    g.box('lacquer', 0, 0.1, 0.262, w, 0.2, 0.01, C.black, 'z');
    g.box('glow', 0, 0.195, 0.285, w - 0.1, 0.012, 0.012, GLOW.strip);
    g.box('marble', 0, 1.085, 0.03, w + 0.16, 0.05, 0.70, undefined, '', 0.8);
    g.box('brass', 0, 1.055, 0.03, w + 0.13, 0.014, 0.67, C.brass);
    g.tube('brass', [[-w / 2, 0.24, 0.46], [w / 2, 0.24, 0.46]], 0.022, 10, C.brass);
    for (let i = 0; i < 6; i++) g.box('brass', -w / 2 + 0.2 + i * ((w - 0.4) / 5), 0.24, 0.37, 0.022, 0.022, 0.18, C.brass);
  });
  // Tabourets
  for (const x of [-1.65, -0.55, 0.55, 1.65]) g.at(x, 0, -2.36, () => {
    g.lathe('brass', [[0, 0], [0.19, 0], [0.19, 0.018], [0.05, 0.04], [0.026, 0.07], [0.026, 0.68], [0.07, 0.72]], 20, C.brass);
    g.torus('brass', 0, 0.28, 0, 0.13, 0.010, 20, 6, C.brass);
    g.lathe('velvet', [[0.16, 0.715], [0.185, 0.735], [0.185, 0.775], [0.165, 0.80], [0, 0.805]], 24, C.wine);
    g.lathe('brass', [[0.187, 0.728], [0.190, 0.742], [0.187, 0.752]], 24, C.brass);
  });
  // Meuble arrière : trois travées, celle du centre en arche.
  g.at(0, 0, -Z, () => {
    g.box('walnut', 0, 0.46, 0.22, 4.7, 0.92, 0.44, C.wood, 'zy', 0.8);
    g.box('marble', 0, 0.94, 0.23, 4.76, 0.04, 0.48, undefined, 'z', 0.8);
    for (let i = 0; i < 8; i++) g.box('brass', -2.06 + i * 0.588, 0.5, 0.445, 0.012, 0.72, 0.01, C.brass, 'z');
    for (const sx of [-1, 1]) {
      const cx = sx * 1.45;
      g.quad('glow', [cx - 0.78, 1.02, 0.03], [1.56, 0, 0], [0, 1.72, 0], GLOW.bar, 1, 0.3);
      for (const s of [-1, 1]) g.box('walnut', cx + s * 0.82, 1.90, 0.14, 0.09, 1.88, 0.28, C.wood, 'z', 0.8);
      g.box('walnut', cx, 2.80, 0.15, 1.76, 0.12, 0.30, C.wood, 'z', 0.8);
      g.box('brass', cx, 2.735, 0.30, 1.56, 0.014, 0.012, C.brass);
      for (let k = 0; k < 3; k++) {
        const y = 1.05 + k * 0.55;
        if (k > 0) {
          g.box('lacquer', cx, y - 0.012, 0.15, 1.56, 0.024, 0.24, C.black, 'z');
          g.box('brass', cx, y - 0.012, 0.272, 1.56, 0.026, 0.008, C.brass);
        }
        for (let i = 0; i < 9; i++) bottle(g, cx - 0.68 + i * 0.17, y, 0.16 + ((i * 7 + k * 3) % 3) * 0.02, (i * 5 + k * 7 + (sx > 0 ? 3 : 0)) % 9);
      }
    }
    // Arche centrale : miroir et soleil de laiton
    const R = 0.56;
    g.box('walnut', 0, 1.9, 0.06, 1.20, 1.9, 0.12, C.wood, 'z', 0.8);
    g.at(0, 1.72, 0.125, () => {
      g.grid('mirror', 20, 6, (u, v) => {
        const x = (u - 0.5) * 2 * (R - 0.05);
        const top = Math.sqrt(Math.max(0, (R - 0.05) ** 2 - x * x)) + 0.32;
        return { p: [x, -0.66 + (top + 0.66) * v, 0], n: [0, 0, 1] };
      }, [0.9, 0.86, 0.8]);
      const arc: P3[] = [[-R, -0.68, 0.01]];
      for (let i = 0; i <= 24; i++) {
        const a = Math.PI - (i / 24) * Math.PI;
        arc.push([Math.cos(a) * R, 0.32 + Math.sin(a) * R, 0.01]);
      }
      arc.push([R, -0.68, 0.01]);
      g.tube('brass', arc, 0.022, 8, C.brass);
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI - (i / 12) * Math.PI;
        const l = i % 2 ? 0.17 : 0.26;
        g.at(Math.cos(a) * (R + 0.03), 0.32 + Math.sin(a) * (R + 0.03), 0.012, () => g.box('brass', l / 2, 0, 0, l, i % 2 ? 0.012 : 0.022, 0.014, C.brass), 0, 1, 0, a);
      }
    });
    // Verres et seau sur le comptoir arrière
    for (let i = 0; i < 5; i++) glass(g, -0.40 + i * 0.2, 0.96, 0.32);
  });
  // Sur le bar
  g.at(-1.7, 1.11, -3.1, () => {
    g.lathe('brass', [[0, 0], [0.07, 0], [0.095, 0.13], [0.10, 0.17], [0.095, 0.175]], 20, C.steel);
    for (const [a, r] of [[0.3, 0.02], [2.2, 0.03]] as const) g.at(Math.sin(a) * r, 0.06, Math.cos(a) * r, () => bottle(g, 0, 0, 0, 2), 0, 0.9, 0.25 * Math.cos(a), 0.3);
  });
  for (const [x, z] of [[-0.9, -3.05], [-0.72, -3.12], [1.35, -3.0]] as const) glass(g, x, 1.11, z);
  bottle(g, 1.15, 1.11, -3.2, 4);
  bottle(g, 1.28, 1.11, -3.24, 7);
}

const BOTTLES: RGB[] = [rgb(0x2f6b3a), rgb(0x8a3d12), rgb(0x1b4a2c), rgb(0xb06a18), rgb(0x7a1420), rgb(0xd8cba4), rgb(0x1d3f6b), rgb(0xc9862a), rgb(0x4a2210)];
function bottle(g: Geo, x: number, y: number, z: number, kind: number): void {
  const h = 0.24 + ((kind * 37) % 10) * 0.012;
  const r = 0.034 + (kind % 3) * 0.006;
  const c = BOTTLES[kind % BOTTLES.length]!;
  g.at(x, y, z, () => {
    const b = h * (0.52 + (kind % 4) * 0.045);
    g.lathe('bottle', [[0, 0], [r, 0], [r * (kind % 2 ? 1.12 : 1), b * 0.9], [r * 0.75, b * 1.12], [0.012, b * 1.38], [0.012, h * 1.12]], 12, c);
    g.lathe(kind % 3 ? 'brass' : 'lacquer', [[0.0145, h * 1.08], [0.0145, h * 1.22], [0, h * 1.22]], 10, kind % 3 ? C.brass : C.wine);
    g.lathe('plaster', [[r * 1.03 + 0.0005, b * 0.25], [r * (kind % 2 ? 1.09 : 1.03) + 0.0005, b * 0.72]], 12, kind % 2 ? C.ivory : C.cream);
  });
}

function glass(g: Geo, x: number, y: number, z: number): void {
  g.at(x, y, z, () => g.lathe('bottle', [[0, 0], [0.032, 0], [0.032, 0.004], [0.004, 0.008], [0.004, 0.075], [0.046, 0.13], [0.047, 0.133]], 14, [0.75, 0.8, 0.78]));
}

function windows(g: Geo): void {
  const { x: X, z: Z, h: H } = ROOM;
  const zs = [-2.1, 0, 2.1];
  const hw = 0.62, y0 = 0.98, y1 = 2.86;
  // Mur percé de trois baies
  g.at(X, 0, -Z, () => {
    const cuts = zs.map((z) => z + Z);
    let a = 0;
    for (const c of [...cuts, 2 * Z + hw]) {
      const w = c - hw - a;
      g.at(a, 0, 0, () => {
        g.quad('wallpaper', [0, y0, 0], [w, 0, 0], [0, H - y0, 0], undefined, 1.35);
        g.quad('walnut', [0, 0, 0], [w, 0, 0], [0, y0, 0], C.dark, 0.7);
      });
      a = c + hw;
    }
    for (const c of cuts) {
      g.quad('walnut', [c - hw, 0, 0], [2 * hw, 0, 0], [0, y0, 0], C.dark, 0.7);
      g.quad('wallpaper', [c - hw, y1, 0], [2 * hw, 0, 0], [0, H - y1, 0], undefined, 1.35);
    }
  }, -Math.PI / 2);
  for (const [i, z] of zs.entries()) g.at(X, 0, z, () => {
    const d = 0.16;
    // Vue sur la ville (repère : +z vers la pièce)
    g.grid('city', 6, 8, (u, v) => ({ p: [(u - 0.5) * 2 * hw, y0 + (y1 - y0) * v, -d], n: [0, 0, 1], uv: [(i + u) / 3, 0.02 + v * 0.9] }), [1, 1, 1]);
    g.quad('walnut', [-hw, y0, 0], [0, 0, -d], [0, y1 - y0, 0], C.wood, 0.7);
    g.quad('walnut', [hw, y0, -d], [0, 0, d], [0, y1 - y0, 0], C.wood, 0.7);
    g.box('marble', 0, y0 - 0.02, -0.04, 2 * hw + 0.12, 0.05, 0.30, undefined, 'z');
    g.quad('walnut', [-hw, y1, -d], [2 * hw, 0, 0], [0, 0, d], C.wood, 0.7);
    // Huisserie Art déco
    for (const x of [-0.32, 0, 0.32]) g.box('brass', x, (y0 + y1) / 2, -d + 0.03, 0.018, y1 - y0, 0.03, C.brass, 'yY');
    for (const y of [y1 - 0.42, y1 - 0.34, y0 + 0.5]) g.box('brass', 0, y, -d + 0.03, 2 * hw, 0.016, 0.028, C.brass, 'xX');
    for (const s of [-1, 1]) g.box('brass', s * (hw + 0.02), (y0 + y1) / 2, 0.012, 0.05, y1 - y0 + 0.08, 0.024, C.brass, 'z');
    // Rideaux de velours plissés et cantonnière
    for (const s of [-1, 1]) {
      g.grid('velvet', 34, 14, (u, v) => {
        const y = 0.06 + (3.02 - 0.06) * v;
        const pinch = 1 - 0.5 * Math.exp(-(((y - 1.35) / 0.5) ** 2));
        const x = s * (hw + 0.30 - (u * 0.44) * pinch);
        const w = u * Math.PI * 2 * 5.5;
        return { p: [x, y, 0.085 + 0.032 * Math.sin(w)], n: [-0.75 * Math.cos(w) * -s * -1, 0, 1], uv: [u, v * 3] };
      }, C.wine, s > 0);
      g.torus('brass', s * (hw + 0.19), 1.35, 0.09, 0.125, 0.012, 20, 6, C.brass, 1);
    }
    for (let k = 0; k < 3; k++) g.box(k === 1 ? 'brass' : 'velvet', 0, 2.94 + k * 0.085 - (k === 1 ? 0.0 : 0), 0.10 + k * 0.012, 2 * hw + 0.72 - k * 0.05, k === 1 ? 0.03 : 0.12, 0.17, k === 1 ? C.brass : C.wine, 'z');
  }, -Math.PI / 2);

  // Banquette continue sous les fenêtres
  g.at(X - 0.02, 0, 0, () => {
    const L = 5.7;
    g.box('walnut', 0, 0.11, 0.33, L, 0.22, 0.60, C.wood, 'zy', 0.8);
    g.box('brass', 0, 0.225, 0.335, L + 0.01, 0.016, 0.61, C.brass, 'z');
    const n = 38;
    const cw = L / n;
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (i + 0.5) * cw;
      // Capitons verticaux du dossier et assise bombée
      g.at(x, 0, 0, () => {
        g.grid('velvet', 4, 6, (u, v) => {
          const a = (u - 0.5) * Math.PI * 0.95;
          const y = 0.44 + v * 0.50, z = 0.20 - v * 0.08;
          return { p: [Math.sin(a) * cw * 0.5, y, z + Math.cos(a) * 0.032], n: [Math.sin(a), 0.15, Math.cos(a)] };
        }, C.teal);
        g.grid('velvet', 4, 6, (u, v) => {
          const a = (u - 0.5) * Math.PI * 0.95;
          const t = v * Math.PI * 0.5;
          const z = 0.18 + Math.sin(t) * 0.44, y = 0.30 + Math.cos(t) ** 0.35 * 0.15;
          return { p: [Math.sin(a) * cw * 0.5, y + Math.cos(a) * 0.022, z], n: [Math.sin(a) * 0.8, Math.cos(t) ** 0.5 + 0.1, Math.sin(t) ** 4], uv: [u, v] };
        }, C.teal, true);
      });
    }
    g.box('velvet', 0, 0.27, 0.615, L, 0.09, 0.02, C.teal, 'z');
    g.box('walnut', 0, 0.955, 0.10, L + 0.06, 0.045, 0.16, C.wood, 'z', 0.8);
    g.box('brass', 0, 0.93, 0.182, L + 0.06, 0.012, 0.008, C.brass);
    for (const s of [-1, 1]) g.box('walnut', s * (L / 2 + 0.03), 0.48, 0.33, 0.07, 0.96, 0.62, C.wood, 'y', 0.8);
  }, -Math.PI / 2);
  // Guéridons et lampes
  for (const z of [-1.15, 1.15]) g.at(3.3, 0, z, () => {
    g.lathe('brass', [[0, 0], [0.20, 0], [0.20, 0.014], [0.04, 0.035], [0.022, 0.08], [0.022, 0.66], [0.10, 0.70]], 24, C.brass);
    g.lathe('marble', [[0.0, 0.70], [0.30, 0.70], [0.31, 0.715], [0.30, 0.73], [0, 0.73]], 32);
    g.lathe('brass', [[0.311, 0.706], [0.316, 0.715], [0.311, 0.724]], 32, C.brass);
    g.lathe('brass', [[0, 0.73], [0.055, 0.73], [0.05, 0.745], [0.012, 0.76], [0.012, 0.95]], 16, C.brass);
    g.lathe('glow', [[0.115, 0.95], [0.10, 1.0], [0.06, 1.06], [0.02, 1.08]], 20, GLOW.shade);
    g.lathe('brass', [[0.117, 0.944], [0.119, 0.952], [0.115, 0.958]], 20, C.brass);
    g.lathe('brass', [[0.022, 1.078], [0.01, 1.10], [0, 1.105]], 12, C.brass);
    glass(g, 0.17, 0.73, 0.08);
    glass(g, -0.15, 0.73, -0.12);
  });
}

function roulette(g: Geo): void {
  g.at(-3.45, 0, -0.55, () => {
    const w = 0.98, l = 2.05, y = 0.80;
    g.box('walnut', 0, y - 0.07, 0, w, 0.14, l, C.wood, 'Y', 0.8);
    g.box('brass', 0, y - 0.135, 0, w + 0.012, 0.014, l + 0.012, C.brass);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.at(sx * (w / 2 - 0.13), 0, sz * (l / 2 - 0.2), () => {
      g.lathe('walnut', [[0.05, 0], [0.05, 0.03], [0.032, 0.05], [0.055, 0.62], [0.075, 0.68]], 12, C.wood);
      g.lathe('brass', [[0.053, 0.0], [0.053, 0.035]], 12, C.brass);
    });
    // Bord rembourré
    for (const s of [-1, 1]) {
      g.tube('velvet', [[s * (w / 2 - 0.03), y + 0.012, -l / 2 + 0.02], [s * (w / 2 - 0.03), y + 0.012, 0], [s * (w / 2 - 0.03), y + 0.012, l / 2 - 0.02]], 0.035, 10, C.black);
      g.tube('velvet', [[-w / 2 + 0.03, y + 0.012, s * (l / 2 - 0.03)], [w / 2 - 0.03, y + 0.012, s * (l / 2 - 0.03)]], 0.035, 10, C.black);
    }
    g.quad('betting', [-w / 2 + 0.06, y + 0.002, l / 2 - 0.05], [0, 0, -1.22], [w - 0.12, 0, 0], undefined, null, 0.12);
    // Cylindre
    g.at(0, y, -0.60, () => {
      g.lathe('fabric', [[0.6, 0.001], [0.0, 0.001]], 4, C.green, { from: Math.PI / 4, to: Math.PI * 2 + Math.PI / 4 });
      g.lathe('walnut', [[0.40, 0], [0.42, 0.05], [0.41, 0.10], [0.375, 0.11]], 40, C.wood);
      g.lathe('walnut', [[0.29, 0.045], [0.375, 0.105]], 40, C.wood, { inside: true });
      g.lathe('brass', [[0.377, 0.108], [0.384, 0.114], [0.392, 0.108]], 40, C.brass);
      g.grid('roulette', 40, 3, (u, v) => {
        const a = u * Math.PI * 2, r = 0.295 * v;
        return { p: [Math.sin(a) * r, 0.05 - 0.012 * v, Math.cos(a) * r], n: [0, 1, 0], uv: [0.5 + Math.sin(a) * v * 0.5, 0.5 + Math.cos(a) * v * 0.5] };
      }, undefined, true);
      g.lathe('brass', [[0.07, 0.045], [0.05, 0.07], [0.018, 0.09], [0.018, 0.14], [0.03, 0.155], [0, 0.18]], 16, C.brass);
      for (let i = 0; i < 4; i++) g.at(0, 0.125, 0, () => { g.tube('brass', [[0, 0, 0], [0, 0, 0.09]], 0.006, 6, C.brass); g.ball('brass', 0, 0, 0.095, 0.013, 8, C.brass); }, (i * Math.PI) / 2);
      g.ball('plaster', 0.2, 0.055, 0.09, 0.011, 8, [1, 1, 1]);
    });
    // Jetons
    const chips: [number, number, number, RGB][] = [[-0.25, 0.28, 5, C.wine], [-0.12, 0.62, 3, C.navy], [0.18, 0.44, 7, C.green], [0.3, 0.8, 4, C.wine], [0.05, 0.14, 2, C.navy], [-0.32, 0.86, 8, C.black], [-0.27, 0.90, 5, C.wine]];
    for (const [x, z, n, c] of chips) for (let i = 0; i < n; i++) g.at(x + ((i * 7) % 3) * 0.0015, y + 0.003 + i * 0.0062, z, () => {
      g.lathe('plaster', [[0.021, 0], [0.021, 0.0055]], 12, i % 2 ? c : C.ivory);
      if (i === n - 1) g.lathe('plaster', [[0.021, 0.0056], [0, 0.0056]], 12, c, {});
    });
    // Suspension de billard, abat-jour vert
    g.at(0, 2.0, 0, () => {
      for (const s of [-1, 1]) g.tube('brass', [[0, 0.16, s * 0.38], [0, 1.4, s * 0.38]], 0.006, 6, C.brass);
      g.tube('brass', [[0, 0.16, -0.5], [0, 0.16, 0.5]], 0.012, 8, C.brass);
      for (const z of [-0.3, 0.3]) g.at(0, 0, z, () => {
        g.lathe('lacquer', [[0.19, 0], [0.15, 0.07], [0.05, 0.13], [0.025, 0.16]], 24, C.green);
        g.lathe('glow', [[0.186, 0.003], [0.145, 0.068], [0.0, 0.10]], 24, [2.4, 1.6, 0.8], { inside: true });
      });
    });
  });
}

function slots(g: Geo): void {
  g.at(-ROOM.x + 0.02, 0, 2.35, () => {
    g.box('walnut', 0, 0.36, 0.30, 1.86, 0.72, 0.56, C.wood, 'zy', 0.8);
    g.box('marble', 0, 0.74, 0.30, 1.94, 0.04, 0.62, undefined, 'z');
    g.box('brass', 0, 0.06, 0.585, 1.86, 0.02, 0.012, C.brass);
    for (const [i, x] of [-0.6, 0, 0.6].entries()) g.at(x, 0.76, 0.32, () => {
      const col = [C.wine, C.teal, C.navy][i]!;
      g.box('lacquer', 0, 0.20, 0, 0.42, 0.40, 0.34, col, 'yz');
      g.box('brass', 0, 0.415, 0, 0.44, 0.03, 0.36, C.brass, 'z');
      g.at(0, 0.43, 0, () => {
        g.grid('lacquer', 16, 1, (u, v) => { const a = Math.PI * (1 - u); return { p: [Math.cos(a) * 0.20, Math.sin(a) * 0.20, 0.16 - v * 0.30], n: [Math.cos(a), Math.sin(a), 0] }; }, col, true);
        g.grid('glow', 16, 3, (u, v) => { const a = Math.PI * u; return { p: [Math.cos(a) * 0.185 * v, Math.sin(a) * 0.185 * v, 0.155], n: [0, 0, 1] }; }, GLOW.slot, true);
        for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI; g.at(0, 0, 0.160, () => g.box('brass', 0.1, 0, 0, 0.19, 0.008, 0.008, C.brass), 0, 1, 0, a); }
        const arc: P3[] = Array.from({ length: 17 }, (_, k) => [Math.cos((k / 16) * Math.PI) * 0.198, Math.sin((k / 16) * Math.PI) * 0.198, 0.162]);
        g.tube('brass', arc, 0.011, 6, C.brass);
      });
      g.box('brass', 0, 0.27, 0.172, 0.34, 0.15, 0.012, C.brass, 'z');
      for (const [k, c] of [C.wine, C.brass, C.green].entries()) {
        g.box('plaster', (k - 1) * 0.10, 0.27, 0.178, 0.088, 0.115, 0.006, C.ivory, 'z');
        g.ball('lacquer', (k - 1) * 0.10, 0.27, 0.181, [0.026, 0.026, 0.006], 10, c);
      }
      for (const xx of [-0.13, -0.065, 0, 0.065, 0.13]) g.box('brass', xx, 0.10, 0.172, 0.014, 0.13, 0.01, C.brass, 'z');
      g.box('brass', 0, 0.02, 0.20, 0.30, 0.03, 0.09, C.brass, 'z');
      g.tube('brass', [[0.22, 0.16, 0.02], [0.27, 0.18, 0.02], [0.285, 0.36, 0.03]], 0.010, 8, C.steel);
      g.ball('lacquer', 0.287, 0.385, 0.032, 0.026, 12, C.wine);
    });
  }, Math.PI / 2);
}

function entrance(g: Geo): void {
  const Z = ROOM.z, H = ROOM.h;
  g.at(0, 0, Z, () => {
    const hw = 0.86, top = 2.45;
    g.quad('wallpaper', [-hw, top + 0.2, 0], [2 * hw, 0, 0], [0, H - top - 0.2, 0], undefined, 1.35);
    for (const s of [-1, 1]) {
      g.box('walnut', s * (hw - 0.05), top / 2, 0.02, 0.12, top, 0.18, C.wood, 'zy', 0.8);
      g.box('brass', s * (hw - 0.115), top / 2, 0.09, 0.012, top, 0.03, C.brass, 'z');
      // Vantail : bois, vitrage à rayons, poignée
      g.at(s * 0.39, 0, -0.02, () => {
        g.box('walnut', 0, top / 2, 0, 0.77, top - 0.02, 0.05, C.wood, 'z', 0.8);
        g.quad('glow', [-0.26, 1.02, 0.027], [0.52, 0, 0], [0, 1.18, 0], [0.55, 0.34, 0.16], 1, 0.3);
        for (let i = 0; i < 6; i++) {
          const a = 0.12 + (i / 5) * 1.25;
          const L = Math.min(0.52 / Math.max(0.01, Math.sin(a)), 1.18 / Math.cos(a));
          g.at(s > 0 ? -0.26 : 0.26, 1.02, 0.030, () => g.box('brass', 0, L / 2, 0, 0.012, L, 0.012, C.brass), 0, 1, 0, s > 0 ? -a : a);
        }
        for (const y of [1.02, 2.20]) g.box('brass', 0, y, 0.03, 0.54, 0.018, 0.016, C.brass, 'z');
        for (const x of [-0.26, 0.26]) g.box('brass', x, 1.61, 0.03, 0.018, 1.2, 0.016, C.brass, 'z');
        g.box('brass', 0, 0.52, 0.028, 0.52, 0.66, 0.008, C.brass, 'z');
        g.box('walnut', 0, 0.52, 0.030, 0.48, 0.62, 0.010, C.dark, 'z', 0.8);
        g.tube('brass', [[-s * 0.33, 0.85, 0.075], [-s * 0.33, 1.45, 0.075]], 0.014, 8, C.brass);
        for (const y of [0.9, 1.4]) g.box('brass', -s * 0.33, y, 0.05, 0.02, 0.02, 0.05, C.brass);
      });
    }
    for (let k = 0; k < 3; k++) g.box(k === 1 ? 'brass' : 'walnut', 0, top + 0.05 + k * 0.065, 0.05 + 0.012 * (2 - k), 2 * hw + 0.12 - k * 0.16, 0.065, 0.16 + 0.024 * (2 - k), k === 1 ? C.brass : C.wood, 'z', 0.8);
  }, Math.PI);
}

function pendant(g: Geo): void {
  const H = ROOM.h + 0.3;
  g.at(0, LAMP_Y, 0, () => {
    g.tube('brass', [[0, 0.42, 0], [0, H - LAMP_Y, 0]], 0.012, 8, C.brass);
    g.lathe('brass', [[0.13, 0.36], [0.10, 0.395], [0.03, 0.42], [0.02, 0.47], [0, 0.47]], 24, C.brass);
    // Abat-jour à pans, verre ambré, serti de laiton
    const prof: [number, number][] = [[0.43, 0.0], [0.44, 0.05], [0.33, 0.24], [0.13, 0.36]];
    g.lathe('glow', prof, 12, [1.75, 0.78, 0.22]);
    g.lathe('glow', prof, 12, [3.0, 1.6, 0.62], { inside: true });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.tube('brass', prof.map(([r, y]) => [Math.sin(a) * (r + 0.002), y, Math.cos(a) * (r + 0.002)] as P3), 0.0065, 6, C.brass);
    }
    for (const [r, y] of [[0.432, 0.0], [0.442, 0.05], [0.332, 0.24]] as const) {
      const ring: P3[] = Array.from({ length: 13 }, (_, i) => [Math.sin((i / 12) * Math.PI * 2) * r, y, Math.cos((i / 12) * Math.PI * 2) * r]);
      g.tube('brass', ring, 0.0075, 6, C.brass);
    }
    // Pampilles de perles
    for (let i = 0; i < 48; i++) {
      const a = ((i + 0.5) / 48) * Math.PI * 2;
      const k = 0.43 * Math.cos(Math.PI / 12) / Math.cos((a % (Math.PI / 6)) - Math.PI / 12);
      g.at(Math.sin(a) * k, 0, Math.cos(a) * k, () => {
        g.tube('glow', [[0, -0.005, 0], [0, -0.05, 0]], 0.0035, 4, [1.1, 0.55, 0.2]);
        g.ball('brass', 0, -0.055, 0, 0.0065, 6, C.brass);
      });
    }
    g.ball('glow', 0, 0.16, 0, 0.06, 12, GLOW.bulb);
  });
}

function palm(g: Geo, x: number, z: number, s: number): void {
  g.at(x, 0, z, () => {
    g.lathe('lacquer', [[0.12, 0], [0.13, 0.03], [0.20, 0.30], [0.21, 0.36], [0.185, 0.37], [0.18, 0.33], [0, 0.33]], 24, C.pot);
    for (const y of [0.05, 0.31]) g.torus('brass', 0, y, 0, y < 0.1 ? 0.137 : 0.205, 0.008, 24, 6, C.brass);
    g.lathe('walnut', [[0.035, 0.32], [0.028, 0.7], [0.022, 1.0]], 8, C.dark);
    const n = 15;
    for (let i = 0; i < n; i++) {
      const a = i * 2.399, up = 0.35 + 0.65 * (i / n), len = 0.62 + 0.25 * Math.sin(i * 1.7);
      g.at(0, 0.62 + 0.42 * (i / n), 0, () => {
        const spine = (t: number): P3 => [0, up * len * (t * 1.25 - t * t * 0.95), len * t * (1.05 - 0.35 * up)];
        const leafN = 11;
        for (let k = 1; k <= leafN; k++) for (const sd of [-1, 1]) {
          const t = k / leafN;
          const p = spine(t);
          const L = 0.26 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)) + 0.03;
          const q: P3 = [p[0] + sd * L * 0.86, p[1] - L * 0.42, p[2] + L * 0.55];
          const w = 0.017;
          const c = (i + k) % 3 ? C.leaf : C.leaf2;
          const i0 = g.vert('leaf', p, [0, 1, 0.1], 0, 0, c);
          g.vert('leaf', [(p[0] + q[0]) / 2 - w * 0.3, (p[1] + q[1]) / 2 + 0.012, (p[2] + q[2]) / 2 - w], [sd * 0.3, 1, 0], 0, 0, c);
          g.vert('leaf', [(p[0] + q[0]) / 2 + w * 0.3, (p[1] + q[1]) / 2 + 0.012, (p[2] + q[2]) / 2 + w], [sd * 0.3, 1, 0], 0, 0, c);
          g.vert('leaf', q, [sd * 0.4, 0.9, 0.2], 0, 0, c);
          g.groups.get('leaf')!.index.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
        }
        g.tube('leaf', [spine(0), spine(0.25), spine(0.5), spine(0.75), spine(1)], 0.006, 4, C.leaf2);
      }, a);
    }
  }, 0, s);
}

/** Table : modèle séparé, éclairé en temps réel pour recevoir l'ombre des mains et des cartes. */
export function buildTable(): Geo {
  const g = new Geo(0.1);
  const { radius: R, height: H } = TABLE;
  g.lathe('walnut', [[0.0, 0.0], [0.36, 0.0], [0.36, 0.035], [0.32, 0.05]], 40, C.wood);
  g.lathe('brass', [[0.362, 0.004], [0.366, 0.018], [0.362, 0.032]], 40, C.brass);
  g.lathe('walnut', [[0.32, 0.05], [0.20, 0.10], [0.15, 0.16], [0.13, 0.42], [0.17, 0.54], [0.30, 0.62], [0.52, 0.645]], 48, C.wood, { flute: [24, 0.010] });
  g.lathe('brass', [[0.155, 0.155], [0.165, 0.168], [0.155, 0.181]], 40, C.brass);
  g.lathe('walnut', [[0.50, 0.632], [R - 0.045, 0.632], [R - 0.03, 0.645], [R - 0.03, 0.695], [R - 0.045, 0.70]], 72, C.wood);
  g.lathe('brass', [[R - 0.029, 0.655], [R - 0.024, 0.662], [R - 0.029, 0.669]], 72, C.brass);
  // Bord rembourré de cuir
  g.at(0, H - 0.012, 0, () => g.grid('lacquer', 96, 14, (u, v) => {
    const a = u * Math.PI * 2, b = v * Math.PI * 2;
    const r = 0.052;
    const n: P3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
    return { p: [Math.sin(a) * (R - 0.055 + r * Math.cos(b)), 0.030 * Math.sin(b), Math.cos(a) * (R - 0.055 + r * Math.cos(b))], n: [n[0], n[1] * 1.6, n[2]], uv: [u * 12, v] };
  }, rgb(0x2c120d)));
  // Filet de laiton entre cuir et feutre
  g.lathe('brass', [[TABLE.felt + 0.010, H - 0.003], [TABLE.felt + 0.004, H + 0.003], [TABLE.felt - 0.002, H - 0.0005]], 96, C.brass);
  g.grid('carpet', 96, 10, (u, v) => {
    const a = u * Math.PI * 2, r = v * TABLE.felt;
    return { p: [Math.sin(a) * r, H, Math.cos(a) * r], n: [0, 1, 0], uv: [0.5 + (Math.sin(a) * v) / 2, 0.5 + (Math.cos(a) * v) / 2] };
  }, undefined, true);
  return g;
}

/** Fauteuil crapaud : dossier en éventail capitonné. Face vers +z local (vers la table). */
export function buildChair(): Geo {
  const g = new Geo(0.12);
  for (const [x, z] of [[-0.19, 0.17], [0.19, 0.17], [-0.17, -0.17], [0.17, -0.17]] as const) g.at(x, 0, z, () => {
    g.lathe('walnut', [[0.014, 0.0], [0.026, 0.24]], 10, C.wood);
    g.lathe('brass', [[0.0155, 0.0], [0.0175, 0.05]], 10, C.brass);
  });
  g.lathe('walnut', [[0.20, 0.235], [0.27, 0.24], [0.275, 0.29], [0.27, 0.30]], 36, C.wood);
  g.lathe('brass', [[0.274, 0.285], [0.279, 0.293], [0.274, 0.30]], 36, C.brass);
  g.lathe('velvet', [[0.255, 0.295], [0.272, 0.33], [0.265, 0.375], [0.22, 0.40], [0.10, 0.408], [0, 0.41]], 36, C.wine);
  // Dossier enveloppant à cannelures
  const flutes = 13;
  const span = 2.35;
  const top = (t: number) => 0.80 - 0.23 * Math.abs(t) ** 2.4;
  const shellAt = (u: number, v: number, inner: boolean) => {
    const t = (u - 0.5) * 2;
    const a = Math.PI + t * span * 0.62;
    const f = Math.abs(Math.sin(u * Math.PI * flutes));
    const y = 0.33 + (top(t) - 0.33) * v;
    const flare = 0.045 * v;
    const r = inner ? 0.250 + flare - 0.026 * Math.sqrt(f) : 0.300 + flare;
    return { a, r, y, f, t };
  };
  g.grid('velvet', flutes * 6, 8, (u, v) => {
    const s = shellAt(u, v, true);
    const slope = Math.cos(u * Math.PI * flutes) * (Math.sin(u * Math.PI * flutes) > 0 ? 1 : -1) * 0.75;
    const n: P3 = [-Math.sin(s.a) + Math.cos(s.a) * slope * -1, 0.12, -Math.cos(s.a) - Math.sin(s.a) * slope * -1];
    return { p: [Math.sin(s.a) * s.r, s.y, Math.cos(s.a) * s.r], n };
  }, C.wine, true);
  g.grid('velvet', 48, 6, (u, v) => {
    const s = shellAt(u, v, false);
    return { p: [Math.sin(s.a) * s.r, s.y, Math.cos(s.a) * s.r], n: [Math.sin(s.a), 0, Math.cos(s.a)] };
  }, C.wine);
  const rail: P3[] = [];
  for (let i = 0; i <= 40; i++) {
    const s = shellAt(i / 40, 1, false);
    rail.push([Math.sin(s.a) * (s.r - 0.026), s.y, Math.cos(s.a) * (s.r - 0.026)]);
  }
  g.tube('velvet', rail, 0.031, 10, C.wine);
  g.tube('brass', rail.map(([x, y, z]) => [x * 1.075, y - 0.03, z * 1.075] as P3), 0.006, 6, C.brass);
  for (const u of [0, 1]) {
    const e: P3[] = [];
    for (let i = 0; i <= 6; i++) {
      const q = shellAt(u, i / 6, false);
      e.push([Math.sin(q.a) * (q.r - 0.026), q.y, Math.cos(q.a) * (q.r - 0.026)]);
    }
    g.tube('velvet', e, 0.031, 10, C.wine);
  }
  return g;
}
