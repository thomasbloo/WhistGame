import type { Slot } from './skeleton';

/** Textures procédurales du tissu, évaluées dans le shader des personnages. */
export const PATTERN = {
  plain: 0, skin: 1, hair: 2, weave: 3, pinstripe: 4, knit: 5, velvet: 6, eye: 7, dots: 8, satin: 9, tweed: 10, beads: 11,
} as const;

export interface Finish {
  color: number;
  rough?: number;
  metal?: number;
  /** Éclat de contour (velours, satin). */
  rim?: number;
  pattern?: keyof typeof PATTERN;
}
export type Palette = Partial<Record<Slot, Finish>>;

export interface Outfit {
  name: string;
  swatch: [string, string];
  palette: Palette;
}
export interface CastMember {
  id: string;
  name: string;
  title: string;
  skin: number;
  lips: number;
  hair: number;
  brow?: number;
  iris: number;
  scale: number;
  /** Tempérament : modifie gestes et expressions. */
  mood: { energy: number; warmth: number };
  outfits: Outfit[];
}

const gold: Finish = { color: 0xd9a852, rough: 0.28, metal: 1 };
const silver: Finish = { color: 0xcfd3d8, rough: 0.25, metal: 1 };
const white: Finish = { color: 0xf2ece0, rough: 0.72, rim: 0.25, pattern: 'weave' };
const shoe = (color: number): Finish => ({ color, rough: 0.28 });
const pearl: Finish = { color: 0xf5ead9, rough: 0.22, rim: 0.7 };
const wool = (color: number, pattern: Finish['pattern'] = 'weave'): Finish => ({ color, rough: 0.85, rim: 0.45, pattern });
const satin = (color: number): Finish => ({ color, rough: 0.36, rim: 0.7, pattern: 'satin' });
const velvet = (color: number): Finish => ({ color, rough: 0.92, rim: 1.0, pattern: 'velvet' });

export const CAST: CastMember[] = [
  {
    id: 'lea', name: 'Léa', title: 'La romancière', skin: 0xf0c4a4, lips: 0xb4283a, hair: 0x7a2c18, iris: 0x3f7f5a, scale: 0.975,
    mood: { energy: 0.8, warmth: 0.9 },
    outfits: [
      { name: 'Émeraude', swatch: ['#0f5b4a', '#d9a852'], palette: { top: velvet(0x0d5545), topTrim: satin(0x0a3a32), shirt: satin(0xe8d9bd), trousers: wool(0x14332d), shoes: shoe(0x15100e), accent: satin(0xd2a24c), metal: gold, pearl } },
      { name: 'Prune', swatch: ['#5a2348', '#e6c7b8'], palette: { top: velvet(0x561f45), topTrim: satin(0x371230), shirt: satin(0xeac9ba), trousers: wool(0x2b1527), shoes: shoe(0x150d13), accent: satin(0xc98aa0), metal: silver, pearl } },
      { name: 'Ivoire', swatch: ['#e6d8bd', '#1c1c22'], palette: { top: wool(0xe0d1b4), topTrim: satin(0x1d1c22), shirt: satin(0x25242b), trousers: wool(0x23222a), shoes: shoe(0x111114), accent: satin(0x15151a), metal: gold, pearl } },
    ],
  },
  {
    id: 'marcel', name: 'Marcel', title: 'Le croupier retraité', skin: 0xe8b08e, lips: 0xcf8872, hair: 0xd8d2c8, brow: 0xb9b2a6, iris: 0x4a6f92, scale: 0.985,
    mood: { energy: 0.45, warmth: 1 },
    outfits: [
      { name: 'Bordeaux', swatch: ['#6b1622', '#d9a852'], palette: { vest: satin(0x6b1420), shirt: white, tie: satin(0x23100f), trousers: wool(0x1d1a1e, 'pinstripe'), shoes: shoe(0x120d0b), accent: satin(0x1b1716), metal: gold } },
      { name: 'Tabac', swatch: ['#7a4a22', '#e6d8bd'], palette: { vest: wool(0x74451f, 'tweed'), shirt: { ...white, color: 0xe9dcc0 }, tie: satin(0x27402f), trousers: wool(0x3a2a1e), shoes: shoe(0x2a170d), accent: satin(0x3c2313), metal: gold } },
      { name: 'Nuit', swatch: ['#1a2744', '#cfd3d8'], palette: { vest: satin(0x182545), shirt: white, tie: satin(0xa87c31), trousers: wool(0x141724), shoes: shoe(0x0c0c10), accent: satin(0x101420), metal: silver } },
    ],
  },
  {
    id: 'ines', name: 'Inès', title: 'La chanteuse', skin: 0x8a5233, lips: 0x7d2230, hair: 0x1f120d, iris: 0x4b2a16, scale: 0.99,
    mood: { energy: 1, warmth: 0.85 },
    outfits: [
      { name: 'Safran', swatch: ['#d08a1f', '#1a1512'], palette: { top: velvet(0xc47d17), topTrim: satin(0x8a4f0c), shirt: { color: 0x19130f, rough: 0.9, rim: 0.4, pattern: 'knit' }, trousers: wool(0x1d1714), shoes: shoe(0x120d0a), metal: gold } },
      { name: 'Corail', swatch: ['#c9503a', '#f0e2cc'], palette: { top: wool(0xc04a35), topTrim: satin(0x8d2c1e), shirt: { color: 0xeddcc2, rough: 0.9, rim: 0.4, pattern: 'knit' }, trousers: wool(0x5a1f18), shoes: shoe(0x1a0c09), metal: gold } },
      { name: 'Paon', swatch: ['#0f5f73', '#d9a852'], palette: { top: velvet(0x0c566a), topTrim: satin(0x083745), shirt: { color: 0x10272f, rough: 0.9, rim: 0.4, pattern: 'knit' }, trousers: wool(0x0c2a34), shoes: shoe(0x0a1216), metal: gold } },
    ],
  },
  {
    id: 'victor', name: 'Victor', title: 'Le dandy', skin: 0xe9bd9b, lips: 0xc8836f, hair: 0x17110f, iris: 0x5b4630, scale: 1.02,
    mood: { energy: 0.5, warmth: 0.35 },
    outfits: [
      { name: 'Smoking', swatch: ['#15161c', '#f2ece0'], palette: { top: wool(0x17181f), topTrim: satin(0x0a0a0d), shirt: white, tie: satin(0x0c0c0f), trousers: wool(0x15161c), shoes: shoe(0x08080a), accent: satin(0xa31f2c), metal: gold } },
      { name: 'Grenat', swatch: ['#6d1524', '#0d0c10'], palette: { top: velvet(0x64101f), topTrim: satin(0x0d0b0e), shirt: white, tie: satin(0x0c0c0f), trousers: wool(0x131216), shoes: shoe(0x08080a), accent: satin(0xe5d3a8), metal: gold } },
      { name: 'Crème', swatch: ['#e4d6ba', '#15161c'], palette: { top: wool(0xdfd0b2), topTrim: satin(0xcdbb98), shirt: white, tie: satin(0x14141a), trousers: wool(0x17181f), shoes: shoe(0x0a0a0c), accent: satin(0x1f4a63), metal: gold } },
    ],
  },
  {
    id: 'zoe', name: 'Zoé', title: 'La prodige', skin: 0xf2cda8, lips: 0xc9525c, hair: 0x15131a, iris: 0x3b2418, scale: 0.955,
    mood: { energy: 1, warmth: 0.95 },
    outfits: [
      { name: 'Pavot', swatch: ['#b3202c', '#e9b44c'], palette: { top: { color: 0xb01d2a, rough: 0.7, rim: 0.5, pattern: 'dots' }, topTrim: satin(0x7d0f1a), accent: satin(0xe2a83c), trousers: wool(0x22161a), shoes: shoe(0x150b0d), metal: gold } },
      { name: 'Glycine', swatch: ['#8a7bc0', '#f0e2cc'], palette: { top: { color: 0x7d6cb5, rough: 0.7, rim: 0.5, pattern: 'dots' }, topTrim: satin(0x4d3f86), accent: satin(0xf0dfc4), trousers: wool(0x2a2440), shoes: shoe(0x14101f), metal: silver } },
      { name: 'Menthe', swatch: ['#6fb59a', '#e06a4e'], palette: { top: { color: 0x5fa88c, rough: 0.7, rim: 0.5, pattern: 'dots' }, topTrim: satin(0x2f6b57), accent: satin(0xd95f43), trousers: wool(0x1f3a33), shoes: shoe(0x0f1a17), metal: gold } },
    ],
  },
  {
    id: 'omar', name: 'Omar', title: 'Le capitaine', skin: 0x9c6240, lips: 0x8a4a3c, hair: 0x120c0a, iris: 0x3a2214, scale: 1.03,
    mood: { energy: 0.4, warmth: 0.7 },
    outfits: [
      { name: 'Marine', swatch: ['#1c2b4a', '#e6d8bd'], palette: { top: wool(0x1a2948), topTrim: wool(0x15213c), shirt: { color: 0xe3d4b6, rough: 0.92, rim: 0.4, pattern: 'knit' }, trousers: wool(0x262a35), shoes: shoe(0x1a100a), accent: satin(0xd6a344), metal: gold } },
      { name: 'Camel', swatch: ['#a9743c', '#1b1a1d'], palette: { top: wool(0xa36d36, 'tweed'), topTrim: wool(0x8a5a2b), shirt: { color: 0x1c1b1f, rough: 0.92, rim: 0.4, pattern: 'knit' }, trousers: wool(0x2b2420), shoes: shoe(0x23130a), accent: satin(0x20424f), metal: gold } },
      { name: 'Forêt', swatch: ['#27452f', '#b5532f'], palette: { top: wool(0x25422d, 'tweed'), topTrim: wool(0x1b3222), shirt: { color: 0xa64a28, rough: 0.92, rim: 0.4, pattern: 'knit' }, trousers: wool(0x2c251e), shoes: shoe(0x24140b), accent: satin(0xe2c78f), metal: gold } },
    ],
  },
  {
    id: 'hugo', name: 'Hugo', title: 'Le reporter', skin: 0xf0c09a, lips: 0xd58d76, hair: 0xa2622c, iris: 0x4f86a8, scale: 1.0,
    mood: { energy: 0.9, warmth: 0.75 },
    outfits: [
      { name: 'Reportage', swatch: ['#8a6b45', '#5a1f22'], palette: { shirt: { color: 0xcfd9e0, rough: 0.75, rim: 0.3, pattern: 'pinstripe' }, hat: { color: 0x7a5d3b, rough: 0.92, rim: 0.7, pattern: 'velvet' }, hatBand: satin(0x2a1b12), tie: satin(0x6a1c22), accent: satin(0x3b2415), trousers: wool(0x5a4630, 'tweed'), shoes: shoe(0x2f1a0e), metal: gold } },
      { name: 'Ardoise', swatch: ['#4c5866', '#d9a852'], palette: { shirt: white, hat: { color: 0x47525f, rough: 0.92, rim: 0.7, pattern: 'velvet' }, hatBand: satin(0x14171c), tie: satin(0xc9952f), accent: satin(0x1a1d24), trousers: wool(0x343c47, 'pinstripe'), shoes: shoe(0x121317), metal: silver } },
      { name: 'Olive', swatch: ['#5e6235', '#e6d8bd'], palette: { shirt: { ...white, color: 0xe8dabc }, hat: { color: 0x565a30, rough: 0.92, rim: 0.7, pattern: 'velvet' }, hatBand: satin(0x23240f), tie: satin(0x7b3a1a), accent: satin(0x4a2c17), trousers: wool(0x3f4027), shoes: shoe(0x2a180c), metal: gold } },
    ],
  },
  {
    id: 'colette', name: 'Colette', title: 'La mécène', skin: 0xf3cfb6, lips: 0x9c1f33, hair: 0xe3ddd6, brow: 0x9a8f86, iris: 0x5a7f9c, scale: 0.97,
    mood: { energy: 0.35, warmth: 0.6 },
    outfits: [
      { name: 'Minuit', swatch: ['#1b2350', '#f5ead9'], palette: { top: { color: 0x1a2456, rough: 0.5, rim: 0.9, pattern: 'beads' }, accent: satin(0x141a3e), shoes: shoe(0x0c0f22), metal: silver, pearl } },
      { name: 'Champagne', swatch: ['#c9a36b', '#fff3df'], palette: { top: { color: 0xb98f57, rough: 0.5, rim: 0.9, pattern: 'beads' }, accent: satin(0xe8d5b4), shoes: shoe(0x4a341c), metal: gold, pearl } },
      { name: 'Rubis', swatch: ['#7d1230', '#d9a852'], palette: { top: { color: 0x780f2c, rough: 0.5, rim: 0.9, pattern: 'beads' }, accent: satin(0x2a0a14), shoes: shoe(0x1d070e), metal: gold, pearl } },
    ],
  },
];

export const castById = (id: string): CastMember => CAST.find((c) => c.id === id) ?? CAST[0]!;
