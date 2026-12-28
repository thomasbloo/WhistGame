import { Geo, rgb, type P3, type RGB } from './geo';

/**
 * Le Grand Casino, d'après la planche de référence : 14 × 11 m, 5 m sous plafond.
 * La table principale est à l'origine ; −z = fenêtres, +z = entrée, −x = bar, +x = salon.
 */
export const ROOM = { x: 7, z: 5.5, h: 5 } as const;
export const TABLE = { radius: 1.0, felt: 0.885, height: 0.76 } as const;
export const SEAT_HEIGHT = 0.46;
/** Bas du lustre. */
export const LAMP_Y = 2.72;
/** Bar : centre de l'arc du comptoir. */
export const BAR = { x: -6.9, z: -0.7, r: 2.30 } as const;
/** Seconde table, dans l'alcôve. */
export const ALCOVE = { x: 5.35, z: -3.55 } as const;
export const SOFA = { x: 5.35, z: 0.75 } as const;

/** Obstacles au sol pour la marche : cercles et boîtes. */
export type Collider = { kind: 'circle'; x: number; z: number; r: number } | { kind: 'box'; x: number; z: number; hx: number; hz: number };
export const COLLIDERS: Collider[] = [
  { kind: 'circle', x: 0, z: 0, r: 1.04 },
  { kind: 'circle', x: BAR.x, z: BAR.z, r: 2.42 },
  { kind: 'box', x: -6.8, z: BAR.z, hx: 0.5, hz: 2.4 },
  ...[-50, -17, 17, 50].map((d): Collider => { const a = (d * Math.PI) / 180; return { kind: 'circle', x: BAR.x + Math.cos(a) * 2.92, z: BAR.z + Math.sin(a) * 2.92, r: 0.18 }; }),
  { kind: 'circle', x: -3.75, z: -3.75, r: 0.55 },
  { kind: 'circle', x: ALCOVE.x, z: ALCOVE.z, r: 1.12 },
  { kind: 'box', x: 6.05, z: SOFA.z, hx: 0.55, hz: 1.75 },
  { kind: 'circle', x: 5.6, z: 2.35, r: 0.5 },
  { kind: 'circle', x: 5.6, z: -0.85, r: 0.5 },
  { kind: 'circle', x: 4.45, z: SOFA.z + 0.35, r: 0.40 },
  { kind: 'circle', x: 4.75, z: 3.25, r: 0.34 },
  { kind: 'circle', x: -4.35, z: -4.85, r: 0.3 },
  { kind: 'circle', x: 4.25, z: -4.95, r: 0.3 },
  { kind: 'circle', x: -6.3, z: 4.6, r: 0.32 },
  { kind: 'circle', x: 6.35, z: 4.7, r: 0.32 },
  { kind: 'circle', x: -1.95, z: 5.1, r: 0.28 },
  { kind: 'circle', x: 1.95, z: 5.1, r: 0.28 },
  { kind: 'box', x: -5.1, z: 4.95, hx: 0.75, hz: 0.3 },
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
const amber: RGB = [1, 0.69, 0.38];
const warm: RGB = [1, 0.78, 0.52];
const moon: RGB = [0.36, 0.55, 1];

const WINDOWS = [-2.75, 0, 2.75];
/** Appliques murales : [x, z, orientation]. */
const SCONCES: [number, number, number][] = [
  [-1.375, -5.5, 0], [1.375, -5.5, 0], [-4.35, -5.5, 0], [4.45, -5.5, 0],
  [-7, -4.3, Math.PI / 2], [-7, 2.6, Math.PI / 2], [-7, 4.6, Math.PI / 2],
  [7, -1.35, -Math.PI / 2], [7, 2.85, -Math.PI / 2], [7, 4.6, -Math.PI / 2],
  [-2.0, 5.5, Math.PI], [2.0, 5.5, Math.PI], [-4.2, 5.5, Math.PI], [4.2, 5.5, Math.PI],
];
/** Caissons du plafond : centres et demi-dimensions. */
const COFFER = { nx: 5, nz: 4 } as const;
const coffers = (): { x: number; z: number; hx: number; hz: number }[] => {
  const w = (2 * ROOM.x - 0.6) / COFFER.nx, d = (2 * ROOM.z - 0.6) / COFFER.nz;
  return Array.from({ length: COFFER.nx * COFFER.nz }, (_, i) => ({
    x: -ROOM.x + 0.3 + w * ((i % COFFER.nx) + 0.5), z: -ROOM.z + 0.3 + d * (Math.floor(i / COFFER.nx) + 0.5), hx: w / 2 - 0.17, hz: d / 2 - 0.17,
  }));
};

export const LIGHTS: BakeLight[] = [
  // Lustre principal
  { p: [0, LAMP_Y + 0.1, 0], size: [0.30, 0.05, 0.30], color: amber, power: 25, cone: [0.60, 0.22], dir: [0, -1, 0] },
  { p: [0, LAMP_Y + 0.45, 0], size: [0.7, 0.2, 0.7], color: amber, power: 5.0 },
  // Caissons rétroéclairés
  ...coffers().map((c): BakeLight => ({ p: [c.x, ROOM.h - 0.12, c.z], size: [c.hx * 0.6, 0.01, c.hz * 0.6], color: warm, power: 1.9 })),
  ...SCONCES.map(([x, z, a]): BakeLight => ({ p: [x + Math.sin(a) * 0.28, 2.2, z + Math.cos(a) * 0.28], size: [0.08, 0.16, 0.08], color: amber, power: 3.4 })),
  // Bar : étagères, comptoir et bandeau
  ...[-1.05, 0, 1.05].map((z): BakeLight => ({ p: [-6.35, 2.0, BAR.z + z], size: [0.05, 0.7, 0.45], color: warm, power: 2.6 })),
  { p: [-5.9, 3.45, BAR.z], size: [0.3, 0.03, 1.2], color: amber, power: 2.2, cone: [0.5, 0.1], dir: [0, -1, 0] },
  ...[-45, 0, 45].map((d): BakeLight => { const a = (d * Math.PI) / 180; return { p: [BAR.x + Math.cos(a) * 2.52, 0.16, BAR.z + Math.sin(a) * 2.52], size: [0.1, 0.02, 0.1], color: amber, power: 0.5 }; }),
  // Alcôve
  { p: [ALCOVE.x, 2.05, ALCOVE.z], size: [0.22, 0.06, 0.22], color: amber, power: 6.0 },
  // Lampe du salon
  { p: [4.55, 1.02, SOFA.z + 0.45], size: [0.10, 0.08, 0.10], color: amber, power: 3.0 },
  { p: [4.2, 3.4, SOFA.z], size: [0.4, 0.1, 0.6], color: warm, power: 6.5, cone: [0.85, 0.35], dir: [0.45, -0.89, 0] },
  { p: [-5.35, 1.38, 5.0], size: [0.10, 0.08, 0.10], color: amber, power: 1.5 },
  // Vestibule derrière les portes
  { p: [0, 2.6, 6.6], size: [0.5, 0.1, 0.2], color: warm, power: 3.0 },
  // Nuit bleue par les fenêtres
  ...WINDOWS.map((x): BakeLight => ({ p: [x, 2.35, -5.35], size: [0.7, 1.1, 0.02], color: moon, power: 1.1, dir: [0, 0, 1], cone: [1, 0] })),
];

const C = {
  ivory: rgb(0xe8dabb), cream: rgb(0xd9c59b), wine: rgb(0xa02034), wineDark: rgb(0x4c0d18), emerald: rgb(0x0d5a43), emeraldDark: rgb(0x073528), felt: rgb(0x0f5a45),
  black: rgb(0x121014), wood: rgb(0xffffff), dark: rgb(0x9a8a80), brass: rgb(0xe0a645), bronze: rgb(0x9a6a2c), steel: rgb(0xb9bec6), thread: rgb(0xc99a3e),
  leaf: rgb(0x3d7d35), leaf2: rgb(0x2a5f2b), leaf3: rgb(0x5a9a3c), rose: rgb(0xa8142a), pot: rgb(0xd8a040),
};
const GLOW = {
  shade: [1.05, 0.62, 0.22] as RGB, shadeLow: [1.45, 0.92, 0.38] as RGB, bar: [0.78, 0.36, 0.085] as RGB, sconce: [1.25, 0.66, 0.20] as RGB, strip: [1.5, 0.75, 0.22] as RGB,
  coffer: [0.50, 0.24, 0.062] as RGB, lamp: [1.3, 0.72, 0.25] as RGB,
};
const TAU = Math.PI * 2;

export function buildRoom(): Geo {
  const g = new Geo(0.17);
  floor(g);
  ceiling(g);
  walls(g);
  windows(g);
  bar(g);
  lounge(g);
  alcove(g);
  entrance(g);
  chandelier(g, 0, LAMP_Y, 0, 1, ROOM.h);
  for (const [x, z, s] of [[-4.35, -4.85, 1.12], [4.25, -4.95, 1.05], [6.45, -1.75, 0.95], [-6.3, 4.6, 1.1], [6.35, 4.7, 1.15], [-1.95, 5.1, 0.92], [1.95, 5.1, 0.92]] as const) palm(g, x, z, s);
  return g;
}

// ————————————————————————————————————————————————— Ornements

/** Barre fine entre deux points du plan XY local, posée à z. */
export function bar2(g: Geo, x0: number, y0: number, x1: number, y1: number, w: number, z: number, c: RGB, k: 'brass' | 'glow' = 'brass', d = 0.012): void {
  const l = Math.hypot(x1 - x0, y1 - y0);
  if (l < 1e-4) return;
  // Face avant biseautée ; les flancs ne sont ajoutés qu'aux profils épais.
  const ux = (x1 - x0) / l, uy = (y1 - y0) / l, vx = -uy * w / 2, vy = ux * w / 2, zf = z + d / 2, n = Math.max(1, Math.round(l / 0.7));
  const face = (ox: number, oy: number, za: number, zb: number, px: number, py: number, norm: P3) => g.grid(k, n, 1, (u, v) => {
    const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
    return { p: [x + (v ? px : ox), y + (v ? py : oy), v ? zb : za], n: norm, uv: [u * l, v * w] };
  }, c);
  face(-vx, -vy, zf, zf, vx, vy, [0, 0, 1]);
  if (d > 0.015) { face(vx, vy, zf, z - d / 2, vx, vy, [-uy, ux, 0]); face(-vx, -vy, z - d / 2, zf, -vx, -vy, [uy, -ux, 0]); }
}
export function arc2(g: Geo, cx: number, cy: number, r: number, a0: number, a1: number, w: number, z: number, c: RGB, n = 12, d = 0.012): void {
  n = Math.min(n, Math.max(4, Math.ceil(Math.abs(a1 - a0) / 0.16)));
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n;
    bar2(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(b) * r, cy + Math.sin(b) * r, w, z, c, 'brass', d);
  }
}
/** Éventail Art déco : rayons et arcs, ouverture `half` de part et d'autre de la verticale. */
function fan(g: Geo, cx: number, cy: number, r: number, half: number, rays: number, w = 0.012, z = 0.01, c: RGB = C.brass, inner = 0.18): void {
  for (let i = 0; i <= rays; i++) {
    const a = Math.PI / 2 + half - (2 * half * i) / rays;
    bar2(g, cx + Math.cos(a) * r * inner, cy + Math.sin(a) * r * inner, cx + Math.cos(a) * r, cy + Math.sin(a) * r, w, z, c);
  }
  arc2(g, cx, cy, r, Math.PI / 2 - half, Math.PI / 2 + half, w * 1.3, z, c, 14);
  arc2(g, cx, cy, r * inner, Math.PI / 2 - half, Math.PI / 2 + half, w, z, c, 6);
}
/** Cadre de laiton à angles rentrants. */
export function frame(g: Geo, x0: number, y0: number, x1: number, y1: number, n: number, w = 0.014, z = 0.01, c: RGB = C.brass): void {
  const p: [number, number][] = [[x0 + n, y0], [x1 - n, y0], [x1 - n, y0 + n], [x1, y0 + n], [x1, y1 - n], [x1 - n, y1 - n], [x1 - n, y1], [x0 + n, y1], [x0 + n, y1 - n], [x0, y1 - n], [x0, y0 + n], [x0 + n, y0 + n]];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; bar2(g, a[0], a[1], b[0], b[1], w, z, c); });
}

function sconce(g: Geo): void {
  // Applique en éventail : trois lames de verre serties de laiton.
  g.at(0, 2.05, 0.075, () => {
    const lame = (x0: number, x1: number, y1a: number, y1b: number, z: number, b0: number, b1: number) => {
      g.facet('glow', [[b0, -0.18, z], [b1, -0.18, z], [x1, y1b, z], [x0, y1a, z]], GLOW.sconce);
      bar2(g, b0, -0.18, x0, y1a, 0.010, z + 0.002, C.brass);
      bar2(g, b1, -0.18, x1, y1b, 0.010, z + 0.002, C.brass);
      bar2(g, x0, y1a, x1, y1b, 0.012, z + 0.002, C.brass);
    };
    lame(-0.19, -0.075, 0.12, 0.19, 0.012, -0.075, -0.034);
    lame(0.075, 0.19, 0.19, 0.12, 0.012, 0.034, 0.075);
    lame(-0.075, 0.075, 0.24, 0.24, 0.034, -0.034, 0.034);
    for (const s of [-1, 1]) g.facet('glow', s < 0 ? [[-0.19, 0.12, -0.06], [-0.075, -0.18, -0.06], [-0.075, -0.18, 0.012], [-0.19, 0.12, 0.012]] : [[0.075, -0.18, -0.06], [0.19, 0.12, -0.06], [0.19, 0.12, 0.012], [0.075, -0.18, 0.012]], GLOW.sconce);
    g.box('brass', 0, -0.20, -0.01, 0.17, 0.04, 0.11, C.brass);
    g.box('brass', 0, -0.25, -0.015, 0.12, 0.05, 0.09, C.brass);
    g.box('brass', 0, -0.34, -0.03, 0.07, 0.13, 0.06, C.brass);
  });
}

function palm(g: Geo, x: number, z: number, s: number): void {
  g.at(x, 0, z, () => {
    // Vase à huit pans, dorés.
    g.prism('brass', [[0, 0], [0.15, 0], [0.16, 0.03], [0.13, 0.055], [0.145, 0.10], [0.205, 0.50], [0.225, 0.53], [0.225, 0.58], [0.19, 0.58], [0.18, 0.54], [0, 0.54]], 8, C.pot, { rot: Math.PI / 8 });
    // Feuilles pliées en deux, à facettes.
    for (let i = 0; i < 13; i++) {
      const a = i * 2.39996, up = i < 5 ? 1.35 : i < 9 ? 1.0 : 0.6, len = 0.72 + ((i * 37) % 10) * 0.022, w = 0.085;
      const c = [C.leaf, C.leaf2, C.leaf3][i % 3]!;
      const N = 6, mid: P3[] = [];
      let r = 0.03, y = 0.56, ang = up;
      for (let k = 0; k <= N; k++) {
        mid.push([Math.sin(a) * r, y, Math.cos(a) * r]);
        r += Math.cos(ang) * (len / N);
        y += Math.sin(ang) * (len / N);
        ang -= 0.30 + 0.05 * k * (1.4 - up * 0.4);
      }
      const sx = Math.cos(a), sz = -Math.sin(a);
      const wid = (k: number) => w * Math.sin(Math.PI * Math.min(1, 0.12 + (k / N) * 0.88)) ** 0.8;
      for (let k = 0; k < N; k++) for (const d of [-1, 1]) {
        const e = (q: number): P3 => { const m = mid[q]!, ww = wid(q); return [m[0] + sx * ww * d, m[1] + ww * 0.42, m[2] + sz * ww * d]; };
        const quad: P3[] = d > 0 ? [mid[k]!, e(k), e(k + 1), mid[k + 1]!] : [mid[k]!, mid[k + 1]!, e(k + 1), e(k)];
        g.facet('leaf', quad, d > 0 ? c : [c[0] * 0.78, c[1] * 0.78, c[2] * 0.78], true);
      }
    }
  }, x * 3.1, s);
}

/** Lustre octogonal à gradins, suspendu au plafond. */
function chandelier(g: Geo, x: number, y: number, z: number, s: number, top: number): void {
  const rot = Math.PI / 8;
  g.at(x, y, z, () => {
    const tier = (r0: number, y0: number, r1: number, y1: number, c: RGB) => {
      g.prism('glow', [[r0, y0], [r1, y1]], 8, c, { rot });
      for (let i = 0; i < 8; i++) {
        const a = rot + (i / 8) * TAU;
        g.tube('brass', [[Math.sin(a) * r0, y0, Math.cos(a) * r0], [Math.sin(a) * r1, y1, Math.cos(a) * r1]], 0.011, 5, C.brass);
        for (const t of [1 / 3, 2 / 3]) {
          const b = a + TAU / 8, m = (p: number): P3 => { const r = p ? r1 : r0; return [(Math.sin(a) * (1 - t) + Math.sin(b) * t) * r * 1.003, p ? y1 : y0, (Math.cos(a) * (1 - t) + Math.cos(b) * t) * r * 1.003]; };
          g.tube('brass', [m(0), m(1)], 0.006, 4, C.brass);
        }
      }
    };
    const rim = (r: number, yy: number, h: number, w = 0.022) => g.prism('brass', [[r - w, yy], [r + 0.012, yy], [r + 0.012, yy + h], [r - w, yy + h]], 8, C.brass, { rot });
    g.prism('brass', [[0, -0.045], [0.06, -0.045], [0.10, 0], [0.10, 0.02]], 8, C.brass, { rot });
    tier(0.12, 0.02, 0.20, 0.10, GLOW.shadeLow);
    rim(0.20, 0.10, 0.028);
    tier(0.25, 0.125, 0.36, 0.215, GLOW.shadeLow);
    rim(0.36, 0.215, 0.030);
    g.prism('brass', [[0.20, 0.128], [0.25, 0.128]], 8, C.brass, { rot });
    g.prism('brass', [[0.36, 0.243], [0.42, 0.243]], 8, C.brass, { rot });
    tier(0.42, 0.24, 0.56, 0.34, GLOW.shadeLow);
    rim(0.56, 0.34, 0.034);
    tier(0.60, 0.37, 1.02, 0.60, GLOW.shade);
    rim(1.02, 0.60, 0.060, 0.03);
    g.prism('glow', [[1.0, 0.655], [0, 0.72]], 8, [0.6, 0.32, 0.10], { rot });
    // Suspente
    const H = (top - y) / s;
    g.prism('brass', [[0, 0.70], [0.12, 0.70], [0.12, 0.80], [0.07, 0.84], [0.07, 0.98], [0.035, 1.02], [0.035, H - 0.14]], 8, C.brass, { rot });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      g.tube('brass', [[Math.sin(a) * 0.93, 0.66, Math.cos(a) * 0.93], [Math.sin(a) * 0.10, H - 0.22, Math.cos(a) * 0.10]], 0.013, 6, C.brass);
    }
    g.prism('brass', [[0.12, H - 0.24], [0.16, H - 0.22], [0.16, H - 0.14], [0.27, H - 0.10], [0.27, H - 0.03], [0.32, H - 0.02], [0.32, H]], 8, C.brass, { rot });
  }, 0, s);
}

/** Lampe de table à abat-jour plissé. */
function lamp(g: Geo, y: number): void {
  g.at(0, y, 0, () => {
    g.prism('brass', [[0, 0], [0.07, 0], [0.07, 0.02], [0.03, 0.04], [0.045, 0.10], [0.022, 0.16], [0.018, 0.24]], 8, C.brass);
    g.prism('glow', [[0.17, 0.20], [0.10, 0.38]], 10, GLOW.lamp);
    g.prism('brass', [[0.172, 0.195], [0.176, 0.21]], 10, C.brass);
    g.prism('brass', [[0.10, 0.375], [0.104, 0.39], [0, 0.39]], 10, C.brass);
  });
}

function flowers(g: Geo, y: number): void {
  g.at(0, y, 0, () => {
    g.prism('brass', [[0, 0], [0.045, 0], [0.065, 0.10], [0.05, 0.12]], 8, C.brass);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = 0.028 + 0.055 * Math.sqrt(i / 11), yy = 0.21 - r * 0.55 + (i % 3) * 0.012;
      g.at(Math.sin(a) * r, yy, Math.cos(a) * r, () => g.prism('velvet', [[0, -0.026], [0.026, -0.012], [0.033, 0.008], [0.017, 0.024], [0, 0.016]], 6, i % 3 ? C.rose : rgb(0xc42840)), a);
    }
    for (let i = 0; i < 6; i++) { const a = i * 1.05; g.facet('leaf', [[Math.sin(a) * 0.04, 0.10, Math.cos(a) * 0.04], [Math.sin(a + 0.4) * 0.12, 0.13, Math.cos(a + 0.4) * 0.12], [Math.sin(a) * 0.15, 0.17, Math.cos(a) * 0.15]], C.leaf2, true); }
  });
}

// ————————————————————————————————————————————————— Enveloppe

export const RUG = { half: 3.05, notch: 0.55, runner: 0.98 } as const;
function floor(g: Geo): void {
  const { x: X, z: Z } = ROOM;
  g.quad('parquet', [-X, 0, Z + 1.6], [2 * X, 0, 0], [0, 0, -2 * Z - 1.6], undefined, 0.52, 0.17);
  // Tapis aux angles rentrants : la texture porte le dessin doré.
  const R = RUG.half, n = RUG.notch, y = 0.012, S = 2 * R;
  const piece = (x0: number, z0: number, x1: number, z1: number) => {
    const nu = Math.max(1, Math.round((x1 - x0) / 0.16)), nv = Math.max(1, Math.round((z1 - z0) / 0.16));
    g.grid('carpet', nu, nv, (u, v) => {
      const x = x0 + (x1 - x0) * u, z = z1 + (z0 - z1) * v;
      return { p: [x, y, z], n: [0, 1, 0], uv: [(x + R) / S, (R - z) / S] };
    });
  };
  piece(-R + n, -R, R - n, R);
  piece(-R, -R + n, -R + n, R - n);
  piece(R - n, -R + n, R, R - n);
  // Chemin vers l'entrée
  const w = RUG.runner;
  g.quad('fabric', [-w, y, Z + 1.6], [2 * w, 0, 0], [0, 0, -(Z + 1.6 - R)], C.emerald, 2, 0.17);
  for (const s of [-1, 1]) for (const [d, t] of [[0.10, 0.032], [0.17, 0.012]] as const) g.quad('fabric', [s * (w - d) - t / 2, y + 0.0015, Z + 1.6], [t, 0, 0], [0, 0, -(Z + 1.6 - R)], C.thread, 2, 0.4);
  // Tranche du tapis
  const e = (x0: number, z0: number, x1: number, z1: number) => g.quad('fabric', [x0, 0, z0], [x1 - x0, 0, z1 - z0], [0, y, 0], C.emeraldDark, 2, 0.4);
  const o: [number, number][] = [[-R + n, R], [R - n, R], [R - n, R - n], [R, R - n], [R, -R + n], [R - n, -R + n], [R - n, -R], [-R + n, -R], [-R + n, -R + n], [-R, -R + n], [-R, R - n], [-R + n, R - n]];
  o.forEach((a, i) => { const b = o[(i + 1) % o.length]!; e(a[0], a[1], b[0], b[1]); });
}

function ceiling(g: Geo): void {
  const { x: X, z: Z, h: H } = ROOM;
  const list = coffers();
  g.quad('walnut', [-X, H, -Z], [2 * X, 0, 0], [0, 0, 2 * Z], C.dark, 0.6, 0.3);
  for (const c of list) {
    const y = H - 0.02;
    // Fond de caisson vert sombre, cadre doré, soleil lumineux.
    g.quad('wallpaper', [c.x - c.hx, y, c.z - c.hz], [2 * c.hx, 0, 0], [0, 0, 2 * c.hz], [0.8, 0.8, 0.8], 0.9, 0.3);
    g.at(c.x, y, c.z, () => {
      const hx = c.hx - 0.10, hz = c.hz - 0.10;
      frame(g, -hx, -hz, hx, hz, 0.12, 0.030, 0.012);
      const inner = (c.x === list[2]!.x && Math.abs(c.z) < 1.5);
      if (inner) return;
      g.facet('glow', [[-hx * 0.62, -hz * 0.55, 0.004], [hx * 0.62, -hz * 0.55, 0.004], [hx * 0.62, hz * 0.55, 0.004], [-hx * 0.62, hz * 0.55, 0.004]], GLOW.coffer);
      frame(g, -hx * 0.62, -hz * 0.55, hx * 0.62, hz * 0.55, 0.06, 0.018, 0.012);
      fan(g, 0, -hz * 0.55, hz * 1.02, 1.0, 8, 0.013, 0.014);
    }, 0, 1, Math.PI / 2);
  }
  // Poutres de noyer filetées de laiton
  const w = (2 * X - 0.6) / COFFER.nx, d = (2 * Z - 0.6) / COFFER.nz, bw = 0.30, bh = 0.24;
  for (let i = 0; i <= COFFER.nx; i++) {
    const x = -X + 0.3 + w * i;
    g.box('walnut', x, H - bh / 2, 0, bw, bh, 2 * Z, C.wood, 'YzZ', 0.7);
    for (const s of [-1, 1]) g.box('brass', x + s * (bw / 2 - 0.02), H - bh - 0.004, 0, 0.018, 0.010, 2 * Z, C.brass, 'YzZ');
  }
  for (let j = 0; j <= COFFER.nz; j++) {
    const z = -Z + 0.3 + d * j;
    g.box('walnut', 0, H - bh / 2 + 0.008, z, 2 * X, bh, bw, C.wood, 'YxX', 0.7);
    for (const s of [-1, 1]) g.box('brass', 0, H - bh + 0.006, z + s * (bw / 2 - 0.02), 2 * X, 0.010, 0.018, C.brass, 'YxX');
  }
  // Corniche étagée
  for (const [y, t, h] of [[H - 0.32, 0.20, 0.17], [H - 0.46, 0.13, 0.12], [H - 0.55, 0.07, 0.07]] as const) {
    g.box('walnut', 0, y, -Z + t / 2, 2 * X, h, t, C.wood, 'zxX');
    g.box('walnut', 0, y, Z - t / 2, 2 * X, h, t, C.wood, 'ZxX');
    g.box('walnut', -X + t / 2, y, 0, t, h, 2 * Z, C.wood, 'xzZ');
    g.box('walnut', X - t / 2, y, 0, t, h, 2 * Z, C.wood, 'XzZ');
  }
  for (const y of [H - 0.40, H - 0.60]) {
    const t = y > H - 0.5 ? 0.215 : 0.085;
    for (const s of [-1, 1]) {
      g.box('brass', 0, y, s * (Z - t / 2), 2 * X, 0.022, t, C.brass, s < 0 ? 'zxX' : 'ZxX');
      g.box('brass', s * (X - t / 2), y, 0, t, 0.022, 2 * Z, C.brass, s < 0 ? 'xzZ' : 'XzZ');
    }
  }
}

const WAINS = 1.0;
/** Un pan de mur local : largeur w le long de +x, face vers +z. */
function wallPanel(g: Geo, w: number, o: { upper?: boolean; motif?: 'fan' | 'plain' } = {}): void {
  const H = ROOM.h;
  g.quad('walnut', [0, 0, 0], [w, 0, 0], [0, WAINS, 0], C.dark, 0.7);
  g.box('walnut', w / 2, 0.09, 0.025, w, 0.18, 0.05, C.wood, 'zyxX');
  g.box('brass', w / 2, 0.19, 0.022, w, 0.016, 0.044, C.brass, 'zxX');
  g.box('walnut', w / 2, WAINS, 0.035, w, 0.06, 0.07, C.wood, 'zxX');
  g.box('brass', w / 2, WAINS + 0.038, 0.02, w, 0.016, 0.04, C.brass, 'zxX');
  const n = Math.max(1, Math.round(w / 0.85)), pw = w / n;
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * pw;
    g.box('walnut', cx, 0.585, 0.013, pw - 0.13, 0.62, 0.026, C.wood, 'z', 0.7);
    g.at(cx, 0.585, 0.026, () => frame(g, -pw / 2 + 0.11, -0.26, pw / 2 - 0.11, 0.26, 0.045, 0.009, 0.003));
  }
  if (o.upper === false) return;
  g.quad('walnut', [0, WAINS, 0], [w, 0, 0], [0, H - WAINS, 0], [0.72, 0.68, 0.64], 0.55);
  // Grands panneaux émeraude encadrés d'or
  const m = Math.max(1, Math.round(w / 1.45)), qw = w / m;
  for (let i = 0; i < m; i++) {
    const cx = (i + 0.5) * qw, hw = qw / 2 - 0.13;
    if (hw < 0.12) continue;
    const y0 = WAINS + 0.18, y1 = H - 0.80;
    g.quad('wallpaper', [cx - hw, y0, 0.012], [2 * hw, 0, 0], [0, y1 - y0, 0], undefined, 0.9);
    g.at(cx, 0, 0.014, () => {
      frame(g, -hw, y0, hw, y1, 0.08, 0.026, 0.008);
      frame(g, -hw + 0.055, y0 + 0.055, hw - 0.055, y1 - 0.055, 0.07, 0.008, 0.004);
      if (o.motif !== 'plain') fan(g, 0, y1 - 0.12 - Math.min(0.62, hw * 1.1), Math.min(0.62, hw * 1.1), 0.95, 8, 0.011, 0.006);
    });
  }
}

function pilaster(g: Geo): void {
  const H = ROOM.h;
  g.box('walnut', 0, H / 2 - 0.3, 0.06, 0.38, H - 0.6, 0.12, C.wood, 'zyY', 0.8);
  for (const x of [-0.10, 0, 0.10]) g.box('brass', x, 2.55, 0.1235, 0.018, 2.7, 0.010, C.brass, 'z');
  for (const [y, h, w, d, k] of [[0.13, 0.26, 0.46, 0.17, 'walnut'], [0.27, 0.03, 0.44, 0.155, 'brass'], [1.0, 0.07, 0.42, 0.15, 'walnut'], [1.05, 0.02, 0.42, 0.145, 'brass'], [4.05, 0.05, 0.42, 0.15, 'brass'], [4.13, 0.10, 0.46, 0.17, 'walnut'], [4.21, 0.05, 0.50, 0.20, 'brass'], [4.32, 0.14, 0.54, 0.22, 'walnut']] as const) {
    g.box(k, 0, y, d / 2, w, h, d, k === 'brass' ? C.brass : C.wood, 'z');
  }
}

function walls(g: Geo): void {
  const { x: X, z: Z } = ROOM;
  // Nord : pans latéraux ; le reste est percé par les fenêtres.
  g.at(-X, 0, -Z, () => wallPanel(g, X - 4.15));
  g.at(4.15, 0, -Z, () => wallPanel(g, X - 4.15));
  // Ouest et est
  g.at(-X, 0, Z, () => wallPanel(g, 2 * Z), Math.PI / 2);
  g.at(X, 0, -Z, () => wallPanel(g, 2 * Z), -Math.PI / 2);
  // Sud, de part et d'autre des portes
  g.at(X, 0, Z, () => wallPanel(g, X - 1.28), Math.PI);
  g.at(-1.28, 0, Z, () => wallPanel(g, X - 1.28), Math.PI);
  for (const x of [-X + 0.22, -4.15, 4.15, X - 0.22]) g.at(x, 0, -Z, () => pilaster(g));
  for (const z of [-Z + 0.22, -3.35, 2.0, 3.6, Z - 0.22]) g.at(-X, 0, z, () => pilaster(g), Math.PI / 2);
  for (const z of [-Z + 0.22, -1.72, 2.2, 3.7, Z - 0.22]) g.at(X, 0, z, () => pilaster(g), -Math.PI / 2);
  for (const x of [-X + 0.22, -3.2, 3.2, X - 0.22]) g.at(x, 0, Z, () => pilaster(g), Math.PI);
  for (const [x, z, a] of SCONCES) g.at(x, 0, z, () => g.at(0, 0, Math.abs(x) < 1.5 && z < 0 ? 0.12 : 0.02, () => sconce(g)), a);
}

function windows(g: Geo): void {
  const { z: Z, h: H } = ROOM;
  const hw = 1.0, y0 = 0.78, ys = 2.75, top = H - 0.6, half = 1.375;
  // Ville lointaine, en retrait pour la parallaxe.
  g.quad('city', [-9, -1.6, -Z - 5.5], [18, 0, 0], [0, 9, 0], undefined, null, 1.2);
  for (const cx of WINDOWS) g.at(cx, 0, -Z, () => {
    // Mur autour de l'arche
    g.quad('walnut', [-half, 0, 0], [2 * half, 0, 0], [0, y0, 0], C.dark, 0.7);
    g.at(0, 0.44, 0.012, () => {
      g.box('walnut', 0, 0, 0, 1.95, 0.44, 0.024, C.wood, 'z', 0.7);
      frame(g, -0.92, -0.17, 0.92, 0.17, 0.05, 0.010, 0.014);
      fan(g, 0, -0.15, 0.30, 1.25, 8, 0.008, 0.014);
    });
    for (const s of [-1, 1]) g.quad('walnut', [s < 0 ? -half : hw, y0, 0], [half - hw, 0, 0], [0, ys - y0, 0], [0.72, 0.68, 0.64], 0.6);
    const n = 28;
    const pt = (i: number): [number, number] => { const a = Math.PI - (i / n) * Math.PI; return [Math.cos(a) * hw, ys + Math.sin(a) * hw]; };
    for (let i = 0; i < n; i++) {
      const [xa, ya] = pt(i), [xb, yb] = pt(i + 1);
      const ex = (x: number, y: number): [number, number] => { // projection vers le bord du panneau
        const dx = x, dy = y - ys, k = Math.min(half / Math.max(1e-6, Math.abs(dx)), (top - ys) / Math.max(1e-6, dy));
        return [dx * k, ys + dy * k];
      };
      const [oa, ob] = [ex(xa, ya), ex(xb, yb)];
      g.grid('walnut', 1, 4, (u, v) => {
        const p0 = u ? [xb, yb] : [xa, ya], p1 = u ? ob : oa;
        const x = p0[0]! + (p1[0]! - p0[0]!) * v, y = p0[1]! + (p1[1]! - p0[1]!) * v;
        return { p: [x, y, 0], n: [0, 0, 1], uv: [x * 0.6, y * 0.6] };
      }, [0.72, 0.68, 0.64], false);
    }
    // Embrasure
    const jamb: P3[] = [[-hw, y0, 0], [-hw, ys, 0]];
    for (let i = 1; i <= n; i++) { const [x, y] = pt(i); jamb.push([x, y, 0]); }
    jamb.push([hw, y0, 0]);
    for (let i = 0; i < jamb.length - 1; i++) {
      const a = jamb[i]!, b = jamb[i + 1]!;
      g.quad('walnut', [a[0], a[1], 0], [0, 0, -0.30], [b[0] - a[0], b[1] - a[1], 0], C.wood, 0.7, 0.4);
    }
    g.box('marble', 0, y0, -0.05, 2 * hw + 0.18, 0.05, 0.46, undefined, 'z');
    // Encadrement doré et tracerie
    const Zf = -0.17;
    for (const s of [-1, 1]) { bar2(g, s * (hw + 0.03), y0, s * (hw + 0.03), ys, 0.05, 0.014, C.brass, 'brass', 0.028); bar2(g, s * (hw + 0.09), y0, s * (hw + 0.09), ys, 0.014, 0.010, C.brass); }
    arc2(g, 0, ys, hw + 0.03, 0, Math.PI, 0.05, 0.014, C.brass, 24, 0.028);
    arc2(g, 0, ys, hw + 0.09, 0, Math.PI, 0.014, 0.010, C.brass, 24);
    for (const x of [-hw + 0.02, -hw / 3, hw / 3, hw - 0.02]) bar2(g, x, y0, x, ys, 0.026, Zf, C.bronze, 'brass', 0.03);
    for (const y of [y0 + 0.02, 1.45, 2.1, ys]) bar2(g, -hw, y, hw, y, 0.026, Zf, C.bronze, 'brass', 0.03);
    arc2(g, 0, ys, hw - 0.02, 0, Math.PI, 0.03, Zf, C.bronze, 24, 0.03);
    arc2(g, 0, ys, hw * 0.36, 0, Math.PI, 0.022, Zf, C.bronze, 14, 0.03);
    for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI; bar2(g, Math.cos(a) * hw * 0.36, ys + Math.sin(a) * hw * 0.36, Math.cos(a) * hw, ys + Math.sin(a) * hw, 0.022, Zf, C.bronze, 'brass', 0.03); }
  });
  for (const x of [-1.375, 1.375]) g.at(x, 0, -Z, () => pilaster(g));
  // Rideaux de velours : drapés retenus par une embrasse dorée.
  for (const cx of WINDOWS) for (const s of [-1, 1]) curtain(g, cx + s * 1.12, s);
}

function curtain(g: Geo, x: number, s: number): void {
  const y1 = 4.12, y0 = 0.03, tie = 1.55;
  g.at(x, 0, -ROOM.z + 0.13, () => {
    const F = 6;
    g.grid('velvet', F * 6, 20, (u, v) => {
      const y = y0 + (y1 - y0) * v;
      const pinch = 1 - 0.62 * Math.exp(-(((y - tie) / 0.42) ** 2));
      const wid = 0.40 * pinch * (y > tie ? 1 + 0.30 * Math.min(1, (y - tie) / 1.8) : 1);
      const outer = s * 0.17;
      const px = outer - s * wid * (1 - u) * 0.98 + s * 0.02;
      const w = u * F * TAU, amp = 0.045 * (0.45 + 0.55 * pinch);
      const nz = 1, nx = -Math.cos(w) * amp * F * TAU / Math.max(0.1, wid) * s;
      const l = Math.hypot(nx, nz);
      return { p: [px, y, Math.sin(w) * amp], n: [nx / l, 0, nz / l] };
    }, rgb(0x6e1420), s < 0);
    g.at(s * 0.05, tie, 0.0, () => g.box('brass', 0, 0, 0, 0.26, 0.075, 0.13, C.brass));
  });
  g.at(x, y1 + 0.05, -ROOM.z + 0.13, () => g.box('brass', -s * 0.18, 0, 0, 0.95, 0.10, 0.17, C.brass, 'z'));
}

// ————————————————————————————————————————————————— Bar

const BOTTLES: RGB[] = [rgb(0x2f6b3a), rgb(0x8a3d12), rgb(0x1b4a2c), rgb(0xb06a18), rgb(0x7a1420), rgb(0xd8cba4), rgb(0x1d3f6b), rgb(0xc9862a), rgb(0x4a2210)];
export function bottle(g: Geo, x: number, y: number, z: number, kind: number): void {
  const h = 0.26 + ((kind * 37) % 10) * 0.012, r = 0.036 + (kind % 3) * 0.006, c = BOTTLES[kind % BOTTLES.length]!;
  g.at(x, y, z, () => {
    const b = h * (0.52 + (kind % 4) * 0.045);
    g.prism('bottle', [[r, 0], [r * (kind % 2 ? 1.12 : 1), b * 0.9], [r * 0.7, b * 1.14], [0.013, b * 1.38], [0.013, h * 1.1]], 8, c);
    g.prism(kind % 3 ? 'brass' : 'lacquer', [[0.016, h * 1.07], [0.016, h * 1.22], [0, h * 1.22]], 6, kind % 3 ? C.brass : C.wine);
    g.prism('plaster', [[r * 1.04 + 0.001, b * 0.25], [r * (kind % 2 ? 1.10 : 1.04) + 0.001, b * 0.72]], 8, kind % 2 ? C.ivory : C.cream);
  });
}
export function glass(g: Geo, x: number, y: number, z: number): void {
  g.at(x, y, z, () => g.prism('bottle', [[0, 0], [0.032, 0], [0.032, 0.004], [0.004, 0.008], [0.004, 0.075], [0.046, 0.13], [0.047, 0.133]], 10, [0.75, 0.8, 0.78]));
}
/** Surface extrudée le long d'un arc horizontal : profil [décalage radial, hauteur]. */
function sweep(g: Geo, k: Parameters<Geo['grid']>[0], R: number, a0: number, a1: number, prof: [number, number][], c?: RGB, uv = 0.8, seg = 0): void {
  const n = seg || Math.max(3, Math.round((Math.abs(a1 - a0) * R) / 0.17));
  for (let i = 0; i < prof.length - 1; i++) {
    const [d0, y0] = prof[i]!, [d1, y1] = prof[i + 1]!, l = Math.hypot(d1 - d0, y1 - y0);
    if (l < 1e-6) continue;
    const nr = (y1 - y0) / l, ny = -(d1 - d0) / l;
    g.grid(k, n, Math.max(1, Math.round(l / 0.2)), (u, v) => {
      const a = a1 + (a0 - a1) * u, r = R + d0 + (d1 - d0) * v, y = y0 + (y1 - y0) * v;
      return { p: [Math.cos(a) * r, y, Math.sin(a) * r], n: [Math.cos(a) * nr, ny, Math.sin(a) * nr], uv: [a * R * uv, (y + d0 + (d1 - d0) * v) * uv] };
    }, c);
  }
}

function bar(g: Geo): void {
  const A = 1.16;
  g.at(BAR.x, 0, BAR.z, () => {
    const R = BAR.r;
    // Façade de noyer, socle et plateau de marbre
    sweep(g, 'walnut', R, -A, A, [[0, 0.16], [0, 1.04]], C.wood);
    sweep(g, 'lacquer', R, -A, A, [[-0.05, 0], [-0.05, 0.16]], C.black);
    sweep(g, 'brass', R, -A, A, [[-0.05, 0.15], [0.03, 0.15], [0.03, 0.20], [0, 0.20]], C.brass);
    sweep(g, 'glow', R, -A, A, [[-0.03, 0.143], [-0.045, 0.143]], GLOW.strip);
    sweep(g, 'brass', R, -A, A, [[0, 0.92], [0.02, 0.92], [0.02, 0.955], [0, 0.955]], C.brass);
    sweep(g, 'brass', R, -A, A, [[0, 1.035], [0.09, 1.035], [0.09, 1.055]], C.brass);
    sweep(g, 'marble', R, -A - 0.03, A + 0.03, [[-0.62, 1.055], [0.11, 1.055], [0.12, 1.07], [0.12, 1.105], [0.10, 1.12], [-0.62, 1.12], [-0.62, 1.055]]);
    sweep(g, 'walnut', R, A, -A, [[-0.56, 0], [-0.56, 1.055]], C.dark);
    sweep(g, 'brass', R, -A, A, [[0.20, 0.24], [0.222, 0.262], [0.20, 0.284], [0.178, 0.262], [0.20, 0.24]], C.brass);
    for (const s of [-1, 1]) { // extrémités
      const a = s * A, r0 = R - 0.56, r1 = R;
      const p = (r: number, y: number): P3 => [Math.cos(a) * r, y, Math.sin(a) * r];
      const q: P3[] = [p(r0, 0), p(r1, 0), p(r1, 1.055), p(r0, 1.055)];
      g.facet('walnut', s > 0 ? q.reverse() : q, C.wood);
    }
    // Pilastres et éventails lumineux de la façade
    for (let i = -3; i <= 3; i++) {
      const a = (i / 3.35) * A;
      g.at(Math.cos(a) * R, 0, Math.sin(a) * R, () => {
        if (i % 2 === 0) {
          for (let k = -3; k <= 3; k++) {
            const t = k * 0.17;
            g.at(0, 0.24, 0.008 + 0.012 * (3 - Math.abs(k)), () => g.facet('glow', [[-0.012, 0, 0], [0.012, 0, 0], [0.055, 0.56 - Math.abs(k) * 0.07, 0], [-0.055, 0.56 - Math.abs(k) * 0.07, 0]], [1.0, 0.50, 0.13]), 0, 1, 0, -t);
            g.at(0, 0.24, 0.012 + 0.012 * (3 - Math.abs(k)), () => { bar2(g, 0.012, 0, 0.055, 0.56 - Math.abs(k) * 0.07, 0.008, 0, C.brass); bar2(g, -0.012, 0, -0.055, 0.56 - Math.abs(k) * 0.07, 0.008, 0, C.brass); }, 0, 1, 0, -t);
          }
          g.box('brass', 0, 0.235, 0.03, 0.22, 0.035, 0.06, C.brass, 'z');
        } else frame(g, -0.27, 0.27, 0.27, 0.86, 0.06, 0.013, 0.006);
      }, Math.PI / 2 - a);
    }
    // Tabourets : assise émeraude cerclée de laiton
    for (const d of [-50, -17, 17, 50]) {
      const a = (d * Math.PI) / 180;
      g.at(Math.cos(a) * 2.92, 0, Math.sin(a) * 2.92, () => {
        g.prism('brass', [[0, 0], [0.20, 0], [0.20, 0.018], [0.06, 0.045], [0.030, 0.08], [0.030, 0.68], [0.08, 0.71], [0.20, 0.715], [0.205, 0.755]], 12, C.brass);
        g.torus('brass', 0, 0.30, 0, 0.15, 0.011, 16, 5, C.brass);
        g.prism('velvet', [[0.205, 0.75], [0.215, 0.77], [0.215, 0.83], [0.185, 0.86], [0, 0.865]], 12, C.emerald);
      });
    }
    // Sur le comptoir
    for (const [d, r, k] of [[-0.75, 2.0, 3], [-0.68, 1.93, 1], [0.62, 1.98, 4], [0.55, 1.9, 7]] as const) bottle(g, Math.cos(d) * r, 1.12, Math.sin(d) * r, k);
    for (const [d, r] of [[-0.35, 2.12], [-0.28, 2.03], [0.22, 2.14], [0.30, 2.05], [0.92, 2.1]] as const) glass(g, Math.cos(d) * r, 1.12, Math.sin(d) * r);
    g.at(Math.cos(-0.95) * 2.02, 1.12, Math.sin(-0.95) * 2.02, () => { g.prism('brass', [[0, 0], [0.075, 0], [0.105, 0.14], [0.11, 0.18], [0.10, 0.185]], 10, C.steel); bottle(g, 0.01, 0.05, 0.0, 2); });
  });
  // Arrière-bar : niche concave rétroéclairée sous une demi-coupole
  const cx = -2.75, R = 4.0, B = 0.42;
  g.at(cx, 0, BAR.z, () => {
    // Concave : on regarde l'intérieur de l'arc, face vers +x.
    const inside = (k: Parameters<Geo['grid']>[0], d: number, y0: number, y1: number, c: RGB | undefined, b = B) => g.grid(k, 18, Math.max(1, Math.round((y1 - y0) / 0.2)), (u, v) => {
      const a = Math.PI + b - 2 * b * u, r = R - d;
      return { p: [Math.cos(a) * r, y0 + (y1 - y0) * v, Math.sin(a) * r], n: [-Math.cos(a), 0, -Math.sin(a)], uv: [a * r * 0.8, (y0 + (y1 - y0) * v) * 0.8] };
    }, c, true);
    const shelf = (k: 'walnut' | 'brass' | 'marble' | 'lacquer', d0: number, d1: number, y0: number, y1: number, c?: RGB, b = B) => {
      inside(k, d1, y0, y1, c, b);
      for (const [y, n] of [[y1, 1], [y0, -1]] as const) g.grid(k, 18, 2, (u, v) => {
        const a = Math.PI + b - 2 * b * u, r = R - d0 + (d0 - d1) * v;
        return { p: [Math.cos(a) * r, y, Math.sin(a) * r], n: [0, n, 0], uv: [a * r * 0.8, r * 0.8] };
      }, c, n > 0);
    };
    shelf('walnut', 0, 0.42, 0.0, 0.92, C.wood);
    shelf('marble', 0, 0.45, 0.92, 0.96);
    inside('glow', 0.03, 0.96, 2.95, GLOW.bar);
    for (const y of [1.42, 1.90, 2.38]) { shelf('lacquer', 0.03, 0.26, y - 0.022, y, C.black); inside('brass', 0.264, y - 0.026, y + 0.004, C.brass); }
    shelf('walnut', 0, 0.34, 2.92, 3.16, C.wood);
    inside('brass', 0.345, 2.94, 2.965, C.brass);
    inside('brass', 0.345, 3.115, 3.14, C.brass);
    for (let k = 0; k < 4; k++) for (let i = 0; i < 15; i++) {
      const a = Math.PI + B - 2 * B * ((i + 0.6) / 15.2), r = R - 0.15 - ((i * 7 + k * 3) % 3) * 0.02;
      bottle(g, Math.cos(a) * r, [0.96, 1.42, 1.90, 2.38][k]!, Math.sin(a) * r, (i * 5 + k * 7) % 9);
    }
    // Montants et portes basses
    for (let i = 0; i <= 4; i++) {
      const a = Math.PI + B - 2 * B * (i / 4), r = R - 0.16;
      g.at(Math.cos(a) * r, 0, Math.sin(a) * r, () => {
        g.box('walnut', 0, 1.94, 0, i % 4 ? 0.05 : 0.16, 1.98, 0.30, C.wood, 'z');
        g.box('brass', 0, 1.94, 0.153, i % 4 ? 0.014 : 0.03, 1.98, 0.008, C.brass, 'z');
        g.box('brass', 0, 0.47, 0.275, 0.012, 0.8, 0.012, C.brass, 'z');
      }, Math.PI * 1.5 - a);
    }
    // Fronton : demi-soleil doré
    g.at(-R + 0.33, 3.16, 0, () => {
      const r = 1.05;
      for (let i = 0; i < 16; i++) { const a = Math.PI - (i / 16) * Math.PI, b = Math.PI - ((i + 1) / 16) * Math.PI; g.facet('walnut', [[0, 0, 0], [Math.cos(b) * r, Math.sin(b) * r * 0.85, 0], [Math.cos(a) * r, Math.sin(a) * r * 0.85, 0]], C.wood); }
      g.at(0, 0, 0.004, () => { for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * Math.PI; bar2(g, Math.cos(a) * 0.2, Math.sin(a) * 0.17, Math.cos(a) * r, Math.sin(a) * r * 0.85, 0.018, 0.004, C.brass); } for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI, b = ((i + 1) / 18) * Math.PI; bar2(g, Math.cos(a) * r, Math.sin(a) * r * 0.85, Math.cos(b) * r, Math.sin(b) * r * 0.85, 0.045, 0.006, C.brass, 'brass', 0.02); } });
    }, Math.PI / 2);
  });
}

// ————————————————————————————————————————————————— Salon et alcôve

/** Canapé en arc, dossier capitonné en canaux. */
function sofa(g: Geo): void {
  // Courbe d'assise en plan : léger S, ouverte vers la table (−x).
  const N = 14, pts: [number, number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = (t - 0.5) * 2.05;
    pts.push([1.55 * Math.cos(a) - 1.15, 1.62 * Math.sin(a) * 1.12, a]);
  }
  const at = (i: number, d: number, y: number): P3 => { const [x, z, a] = pts[Math.max(0, Math.min(N, i))]!; return [x + Math.cos(a) * d, y, z + Math.sin(a) * d]; };
  for (let i = 0; i < N; i++) {
    const c = i % 2 ? C.wine : rgb(0xb4283e);
    const strip = (d0: number, y0: number, d1: number, y1: number, k: 'velvet' | 'brass' = 'velvet', col: RGB = c, bulge = 0) => {
      const a = at(i, d0, y0), b = at(i + 1, d0, y0), e = at(i + 1, d1, y1), f = at(i, d1, y1);
      if (!bulge) return g.facet(k, [a, f, e, b], col);
      const m = (p: P3, q: P3): P3 => { const an = (pts[i]![2] + pts[i + 1]![2]) / 2; return [(p[0] + q[0]) / 2 - Math.cos(an) * bulge, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 - Math.sin(an) * bulge]; };
      const mb = m(a, b), mt = m(f, e);
      g.facet(k, [a, f, mt, mb], col);
      g.facet(k, [mb, mt, e, b], [col[0] * 0.86, col[1] * 0.86, col[2] * 0.86]);
    };
    strip(-0.62, 0.05, -0.62, 0.10, 'brass', C.brass);
    strip(-0.62, 0.10, -0.62, 0.38, 'velvet', c, 0.025);
    strip(-0.62, 0.38, -0.58, 0.45, 'velvet', c, 0.02);
    strip(-0.58, 0.45, -0.10, 0.45);
    strip(-0.10, 0.45, 0.02, 0.92, 'velvet', c, 0.045);
    strip(0.02, 0.92, 0.08, 0.96, 'velvet', c, 0.03);
    strip(0.08, 0.96, 0.18, 0.93);
    strip(0.18, 0.93, 0.18, 0.10);
    strip(0.18, 0.10, 0.18, 0.05, 'brass', C.brass);
  }
  for (const i of [0, N]) { // joues
    const q: P3[] = [at(i, -0.62, 0.08), at(i, -0.62, 0.38), at(i, -0.58, 0.46), at(i, -0.10, 0.62), at(i, 0.02, 0.92), at(i, 0.10, 0.96), at(i, 0.18, 0.93), at(i, 0.18, 0.08)];
    g.facet('velvet', i ? q : q.reverse(), C.wine);
  }
  // Coussin crème
  g.at(...at(4, -0.30, 0.60), () => g.prism('velvet', [[0, -0.06], [0.20, -0.02], [0.20, 0.02], [0, 0.06]], 4, rgb(0xe3c99a), { rot: Math.PI / 4 }), 0.3, 1.1, 0.5, 1.15);
}

function lounge(g: Geo): void {
  g.at(SOFA.x, 0, SOFA.z, () => sofa(g));
  // Table basse ronde, lampe et roses
  g.at(4.45, 0, SOFA.z + 0.35, () => {
    g.prism('brass', [[0, 0], [0.22, 0], [0.22, 0.03], [0.05, 0.06], [0.035, 0.42], [0.12, 0.46]], 12, C.brass);
    g.lathe('walnut', [[0, 0.46], [0.36, 0.46], [0.385, 0.475], [0.385, 0.50], [0.37, 0.515], [0, 0.515]], 24, C.wood);
    g.lathe('brass', [[0.386, 0.478], [0.39, 0.488], [0.386, 0.498]], 24, C.brass);
    g.at(0.10, 0, 0.12, () => lamp(g, 0.515));
    g.at(-0.10, 0, -0.14, () => flowers(g, 0.515));
  });
  // Pouf cannelé
  g.at(4.75, 0, 3.25, () => {
    g.prism('brass', [[0, 0], [0.29, 0], [0.30, 0.05]], 16, C.brass);
    g.lathe('velvet', [[0.31, 0.05], [0.33, 0.12], [0.33, 0.36], [0.29, 0.43], [0, 0.44]], 64, C.wine, { flute: [16, 0.022] });
  });
  // Guéridon près du mur sud, fauteuils de lecture
  g.at(-5.1, 0, 4.98, () => {
    g.box('walnut', 0, 0.42, 0, 1.4, 0.76, 0.44, C.wood, '', 0.8);
    g.box('marble', 0, 0.82, 0, 1.5, 0.04, 0.50);
    g.box('brass', 0, 0.045, 0, 1.42, 0.05, 0.46, C.brass);
    g.at(0, 0.42, -0.222, () => { fan(g, 0, -0.30, 0.52, 1.1, 10, 0.012, 0.004); frame(g, -0.64, -0.32, 0.64, 0.32, 0.06, 0.012, 0.004); }, Math.PI);
    g.at(-0.25, 0, 0, () => lamp(g, 0.84));
    g.at(0.35, 0, 0, () => flowers(g, 0.84));
  });
}

function alcove(g: Geo): void {
  const { x: X } = ROOM;
  // Grand arc doré sur le mur est, fond émeraude capitonné
  g.at(X, 0, ALCOVE.z, () => {
    const R = 1.45, ys = 2.25;
    const n = 26;
    const P = (r: number, i: number): [number, number] => { const a = Math.PI - (i / n) * Math.PI; return [Math.cos(a) * r, ys + Math.sin(a) * r]; };
    g.quad('velvet', [-R, 0.2, 0.05], [2 * R, 0, 0], [0, ys - 0.2, 0], C.emeraldDark, 1, 0.3);
    for (let i = 0; i < n; i++) { const [a, b] = P(R, i), [c, d] = P(R, i + 1); g.facet('velvet', [[0, ys, 0.05], [c, d, 0.05], [a, b, 0.05]], C.emeraldDark); }
    for (const [r, w, d] of [[R + 0.02, 0.13, 0.20], [R - 0.10, 0.03, 0.10]] as const) {
      const k = w > 0.1 ? 'walnut' : 'brass';
      for (const s of [-1, 1]) g.box(k, s * r, ys / 2, d / 2, w, ys, d, k === 'brass' ? C.brass : C.wood, 'z');
      for (let i = 0; i < n; i++) { const [a, b] = P(r, i), [c, e] = P(r, i + 1); const l = Math.hypot(c - a, e - b); g.at((a + c) / 2, (b + e) / 2, d / 2, () => g.box(k, 0, 0, 0, l * 1.03, w, d, k === 'brass' ? C.brass : C.wood, 'z'), 0, 1, 0, Math.atan2(e - b, c - a)); }
    }
    arc2(g, 0, ys, R + 0.09, 0, Math.PI, 0.03, 0.205, C.brass, 26);
    for (const s of [-1, 1]) bar2(g, s * (R + 0.09), 0.2, s * (R + 0.09), ys, 0.03, 0.205, C.brass);
    fan(g, 0, 1.9, 1.35, 1.0, 10, 0.018, 0.06);
  }, -Math.PI / 2);
  // Table occupée, plus petite, sous son propre lustre
  g.at(ALCOVE.x, 0, ALCOVE.z, () => {
    g.at(0, 0, 0, () => cardTable(g, 0.62), 0, 1);
    for (const a of [0.4, 2.1, 3.9, 5.3]) g.at(Math.sin(a) * 0.98, 0, Math.cos(a) * 0.98, () => chair(g, 0.9), a + Math.PI);
    // Jetons et cartes de la partie voisine
    for (let i = 0; i < 12; i++) { const a = i * 1.9, r = 0.14 + (i % 4) * 0.075; g.at(Math.sin(a) * r, 0.763, Math.cos(a) * r, () => g.prism('plaster', [[0.022, 0], [0.022, 0.008 + (i % 4) * 0.008], [0, 0.008 + (i % 4) * 0.008]], 10, [C.wine, C.ivory, rgb(0x1a4a8a)][i % 3]!)); }
    for (let i = 0; i < 5; i++) g.at(-0.08 + i * 0.05, 0.764 + i * 0.0006, 0.02 - i * 0.02, () => g.quad('plaster', [-0.03, 0, 0.044], [0.06, 0, 0], [0, 0, -0.088], C.ivory, 1, 0.3), i * 0.5);
  });
  chandelier(g, ALCOVE.x, 1.98, ALCOVE.z, 0.42, ROOM.h);
}

// ————————————————————————————————————————————————— Entrée

function entrance(g: Geo): void {
  const { z: Z, h: H } = ROOM;
  const hw = 1.12, top = 3.35;
  // Linteau et encadrement
  g.at(0, 0, Z, () => {
    g.quad('walnut', [-1.28, top + 0.12, 0], [2.56, 0, 0], [0, H - top - 0.12, 0], C.wood, 0.6);
    fan(g, 0, top + 0.18, 1.05, 1.35, 14, 0.018, 0.02);
    for (const s of [-1, 1]) { g.box('walnut', s * 1.20, (top + 0.12) / 2, 0.08, 0.16, top + 0.12, 0.30, C.wood); g.box('brass', s * 1.13, (top + 0.04) / 2, 0.20, 0.03, top + 0.04, 0.09, C.brass); }
    g.box('walnut', 0, top + 0.10, 0.08, 2.56, 0.20, 0.30, C.wood);
    g.box('brass', 0, top - 0.01, 0.20, 2.26, 0.03, 0.09, C.brass);
  }, Math.PI);
  // Battants ouverts vers la salle, éventails dorés sur panneaux émeraude
  for (const s of [-1, 1]) g.at(s * hw, 0, Z - 0.02, () => {
    const w = 1.10;
    g.at(0, 0, 0, () => {
      const x = (v: number) => (s < 0 ? v : -v);
      g.box('walnut', x(w / 2), top / 2, 0, w, top - 0.02, 0.07, C.wood, '', 0.7);
      for (const side of [-1, 1]) g.at(x(w / 2), 0, side * 0.036, () => {
        g.quad('velvet', [-w / 2 + 0.10, 0.22, 0.002], [w - 0.20, 0, 0], [0, top - 0.46, 0], C.emeraldDark, 1, 0.3);
        frame(g, -w / 2 + 0.07, 0.18, w / 2 - 0.07, top - 0.18, 0.09, 0.034, 0.008);
        const e = side * (s < 0 ? 1 : -1);
        // Éventails superposés, ouverts depuis le bord extérieur
        for (const [cy, r, h] of [[0.30, 1.05, 1.0], [1.55, 0.95, 1.0]] as const) {
          for (let i = 0; i <= 7; i++) { const a = 0.18 + (i / 7) * 1.35; bar2(g, e * (w / 2 - 0.14), cy, e * (w / 2 - 0.14 - Math.cos(a) * r * 0.80), cy + Math.sin(a) * r * h, 0.013, 0.008, C.brass); }
          for (const q of [0.55, 0.8]) arcSide(g, e * (w / 2 - 0.14), cy, r * q, e, 0.012);
        }
        // Poignée
        g.at(-e * (w / 2 - 0.13), 1.12, 0.05, () => { g.box('brass', 0, 0, 0.02, 0.035, 0.48, 0.03, C.brass); for (const y of [-0.2, 0.2]) g.box('brass', 0, y, -0.015, 0.03, 0.04, 0.05, C.brass); });
      }, side < 0 ? Math.PI : 0);
    }, s < 0 ? -1.22 : 1.22);
  });
  // Vestibule
  g.quad('walnut', [-1.6, 0, Z + 1.6], [0, 0, -1.6], [0, 3.6, 0], C.wood, 0.6);
  g.quad('walnut', [1.6, 0, Z], [0, 0, 1.6], [0, 3.6, 0], C.wood, 0.6);
  g.quad('wallpaper', [1.6, 0, Z + 1.6], [-3.2, 0, 0], [0, 3.6, 0], undefined, 0.9);
  g.quad('walnut', [-1.6, 3.6, Z], [3.2, 0, 0], [0, 0, 1.6], C.dark, 0.6);
  g.at(0, 0, Z + 1.59, () => { frame(g, -1.3, 0.3, 1.3, 3.2, 0.14, 0.03, 0.01); fan(g, 0, 0.9, 1.9, 0.6, 10, 0.018, 0.012); }, Math.PI);
}
function arcSide(g: Geo, cx: number, cy: number, r: number, e: number, w: number): void {
  for (let i = 0; i < 9; i++) {
    const a = 0.18 + (i / 9) * 1.35, b = 0.18 + ((i + 1) / 9) * 1.35;
    bar2(g, cx - e * Math.cos(a) * r * 0.8, cy + Math.sin(a) * r, cx - e * Math.cos(b) * r * 0.8, cy + Math.sin(b) * r, w, 0.009, C.brass);
  }
}

// ————————————————————————————————————————————————— Mobilier réutilisable

/** Table ronde : plateau rembourré, chant de noyer, filet de laiton et piètement en corolle. */
export function cardTable(g: Geo, R: number): void {
  const H = TABLE.height;
  const seg = R > 0.8 ? 72 : 36, f = R * 0.885;
  g.lathe('walnut', [[R * 0.55, H - 0.105], [R - 0.055, H - 0.105], [R - 0.012, H - 0.085], [R, H - 0.055], [R, H - 0.020], [R - 0.012, H - 0.003], [f + 0.030, H + 0.004]], seg, C.wood, { uv: 0.6 });
  g.lathe('brass', [[R + 0.0005, H - 0.062], [R + 0.006, H - 0.056], [R + 0.006, H - 0.040], [R + 0.0005, H - 0.034]], seg, C.brass);
  g.lathe('brass', [[f + 0.032, H + 0.003], [f + 0.026, H + 0.009], [f + 0.008, H + 0.009], [f, H]], seg, C.brass);
  // Piètement : corolle à pans, éventails dorés, socle étagé
  g.at(0, 0, 0, () => {
    g.prism('walnut', [[0.27, 0.13], [0.265, 0.20], [0.30, 0.36], [0.38, 0.52], [0.52, 0.655]], 16, C.wood, { uv: 1.2 });
    g.prism('brass', [[0, 0], [0.42, 0], [0.42, 0.05], [0.37, 0.06], [0.37, 0.095], [0.31, 0.105], [0.31, 0.135], [0.27, 0.14]], 16, C.brass);
    for (let i = 0; i < 8; i++) g.at(0, 0, 0, () => {
      for (const q of [-1, 0, 1]) {
        const pr: [number, number][] = [[0.272, 0.15], [0.272, 0.20], [0.307, 0.36], [0.388, 0.52], [0.50, 0.625]];
        for (let j = 0; j < pr.length - 1; j++) {
          const [r0, y0] = pr[j]!, [r1, y1] = pr[j + 1]!;
          const w = (t: number) => (q === 0 ? 0.030 : 0.016) * (0.45 + t * 0.95), off = (t: number) => q * (0.022 + t * 0.075);
          const t0 = j / 4, t1 = (j + 1) / 4, z0 = r0 * 0.985 + 0.006, z1 = r1 * 0.985 + 0.006;
          g.facet('brass', [[off(t0) - w(t0), y0, z0], [off(t0) + w(t0), y0, z0], [off(t1) + w(t1), y1, z1], [off(t1) - w(t1), y1, z1]], C.brass);
        }
      }
    }, (i / 8) * TAU + TAU / 32);
  });
}

export function buildTable(): Geo {
  const g = new Geo(0.09);
  cardTable(g, TABLE.radius);
  const R = TABLE.felt;
  g.grid('carpet', 72, 18, (u, v) => {
    const a = u * TAU, r = v * (R + 0.003);
    return { p: [Math.sin(a) * r, TABLE.height, Math.cos(a) * r], n: [0, 1, 0], uv: [0.5 + (Math.sin(a) * r) / R / 2, 0.5 - (Math.cos(a) * r) / R / 2] };
  }, undefined, true);
  return g;
}

/** Fauteuil : cadre de noyer galbé, dossier émeraude à canaux, sabots dorés. Assise face à +z. */
export function chair(g: Geo, s = 1): void {
  g.at(0, 0, 0, () => {
    const S = SEAT_HEIGHT / s;
    // Pieds fuselés
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const X0 = x * 0.235, Z0 = z * 0.225, X1 = x * (z < 0 ? 0.275 : 0.26), Z1 = z * (z < 0 ? 0.31 : 0.245);
      const leg = (y0: number, y1: number, w0: number, w1: number, k: 'walnut' | 'brass') => {
        const t = (y: number) => 1 - y / (S - 0.07), P = (y: number, w: number, a: number, b: number): P3 => [X0 + (X1 - X0) * t(y) + a * w, y, Z0 + (Z1 - Z0) * t(y) + b * w];
        for (const [a, b, c, d] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) g.facet(k, [P(y0, w0, a, b), P(y0, w0, c, d), P(y1, w1, c, d), P(y1, w1, a, b)], k === 'brass' ? C.brass : C.wood);
      };
      leg(0, 0.075, 0.015, 0.018, 'brass');
      leg(0.075, S - 0.07, 0.018, 0.030, 'walnut');
    }
    // Ceinture et assise
    g.box('walnut', 0, S - 0.075, 0.0, 0.56, 0.07, 0.53, C.wood, '', 1.2);
    g.at(0, 0, 0.01, () => { // coussin trapézoïdal
      const w = 0.265, d = 0.255, y0 = S - 0.04, y1 = S + 0.035, b = 0.03;
      const T = (a: number, q: number, i: number): P3 => [a * (w - i), 0, q * (d - i)];
      const L = (i: number, y: number): P3[] => ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([a, q]) => { const p = T(a, q, i); return [p[0], y, p[2]]; });
      const r = [L(0.006, y0), L(-0.004, y1 - b), L(b, y1), L(0.13, y1 + 0.012)];
      for (let k = 0; k < r.length - 1; k++) for (let i = 0; i < 4; i++) g.facet('velvet', [r[k]![i]!, r[k]![(i + 1) % 4]!, r[k + 1]![(i + 1) % 4]!, r[k + 1]![i]!], C.emerald);
      g.facet('velvet', r[r.length - 1]!, C.emerald);
    });
    // Dossier incliné, sommet arrondi, cadre de noyer
    g.at(0, S - 0.02, -0.25, () => {
      const H = 0.60, outline = (k: number, z: number): P3[] => {
        const w = 0.255 - k, h = H - k, o: P3[] = [[-w * 0.88, 0.02 + k, z]];
        for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * Math.PI; o.push([Math.cos(a) * w * (1 - 0.02), h - 0.13 + Math.sin(a) * 0.13, z]); }
        o.push([w * 0.88, 0.02 + k, z]);
        return o;
      };
      const F = outline(0, 0.035), I = outline(0.042, 0.042), Bk = outline(0, -0.03), n = F.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        g.facet('walnut', [F[j]!, F[i]!, I[i]!, I[j]!].reverse(), C.wood);
        g.facet('walnut', [Bk[i]!, Bk[j]!, F[j]!, F[i]!].reverse(), C.wood);
        g.facet('brass', [I[j]!, I[i]!, [I[i]![0] * 0.96, I[i]![1] + (i === 0 || i === n - 1 ? 0.01 : -0.008), 0.046], [I[j]![0] * 0.96, I[j]![1] + (j === 0 || j === n - 1 ? 0.01 : -0.008), 0.046]].reverse() as P3[], C.brass);
      }
      g.facet('velvet', [...Bk].reverse(), C.emeraldDark);
      // Canaux du dossier
      const ch = 5, w = 0.205, y0 = 0.07;
      const yt = (x: number) => H - 0.045 - 0.13 + 0.128 * Math.sqrt(Math.max(0, 1 - (x / 0.212) ** 2));
      for (let i = 0; i < ch; i++) {
        const a = -w + (2 * w * i) / ch, b = a + (2 * w) / ch, m = (a + b) / 2, z = 0.046, bz = 0.074;
        g.facet('velvet', [[a, y0, z], [m, y0, bz], [m, yt(m), bz], [a, yt(a), z]], C.emerald);
        g.facet('velvet', [[m, y0, bz], [b, y0, z], [b, yt(b), z], [m, yt(m), bz]], [C.emerald[0] * 0.84, C.emerald[1] * 0.84, C.emerald[2] * 0.84]);
      }
    }, 0, 1, -0.17);
    // Accoudoirs
    for (const x of [-1, 1]) {
      g.tube('walnut', [[x * 0.255, S + 0.30, -0.27], [x * 0.285, S + 0.235, -0.12], [x * 0.295, S + 0.215, 0.06], [x * 0.285, S + 0.19, 0.16], [x * 0.275, S + 0.10, 0.205], [x * 0.262, S - 0.06, 0.215]], 0.024, 6, C.wood);
      g.box('velvet', x * 0.292, S + 0.238, 0.0, 0.046, 0.022, 0.18, C.emerald);
    }
  }, 0, s);
}
export function buildChair(): Geo {
  const g = new Geo(0.3);
  chair(g);
  return g;
}
