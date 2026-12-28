import type { Slot } from './skeleton';

/** Textures procédurales du tissu, évaluées dans le shader des personnages. */
export const PATTERN = {
  plain: 0, skin: 1, hair: 2, weave: 3, pinstripe: 4, knit: 5, velvet: 6, eye: 7, satin: 8, tweed: 9, beads: 10, palms: 11,
  floral: 12, bands: 13, shaved: 14, leather: 15, denim: 16, stripes: 17,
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

/** Les cinq collections de tenues, communes à tous les personnages jouables. */
export const COLLECTIONS = ['Soirée au casino', 'Ville moderne', 'Années 1920', 'Vacances tropicales', 'Terrasse d’automne'] as const;

export interface Outfit {
  name: string;
  swatch: [string, string];
  palette: Palette;
  /** Couleur des motifs imprimés, rayures et bandes. */
  print?: number;
}

/** Gestes propres à un personnage. */
export type Signature = 'biceps' | 'sourcil' | 'moustache' | 'clin' | 'lunettes';

export interface CastMember {
  id: string;
  name: string;
  title: string;
  /** Phrase de présentation dans le vestiaire. */
  blurb: string;
  skin: number;
  lips: number;
  hair: number;
  brow?: number;
  beard?: number;
  iris: number;
  freckles?: number;
  /** Tempérament : modifie gestes et expressions. */
  mood: { energy: number; warmth: number };
  /** Visage au repos. */
  rest: { smile: number; brow: number; squint: number; skew: number; arch: number };
  signature?: { emote: Signature; label: string };
  /** Tenue par défaut : celle de la planche d'origine. */
  outfit: number;
  outfits: Outfit[];
}

const gold: Finish = { color: 0xe0a83e, rough: 0.24, metal: 1 };
const cotton = (color: number): Finish => ({ color, rough: 0.78, rim: 0.25, pattern: 'weave' });
const white = cotton(0xf1e9da);
const shoe = (color: number): Finish => ({ color, rough: 0.30 });
const wool = (color: number, pattern: Finish['pattern'] = 'weave'): Finish => ({ color, rough: 0.86, rim: 0.4, pattern });
const satin = (color: number): Finish => ({ color, rough: 0.36, rim: 0.6, pattern: 'satin' });
const velvet = (color: number): Finish => ({ color, rough: 0.92, rim: 1.0, pattern: 'velvet' });
const leather = (color: number): Finish => ({ color, rough: 0.42, rim: 0.5, pattern: 'leather' });
const knit = (color: number): Finish => ({ color, rough: 0.92, rim: 0.4, pattern: 'knit' });
const print = (color: number, pattern: 'palms' | 'floral' | 'bands' | 'stripes'): Finish => ({ color, rough: 0.74, rim: 0.3, pattern });
const rubber = (color: number): Finish => ({ color, rough: 0.7 });
const common: Palette = { gold, sole: rubber(0x1a1210), button: { color: 0x15110f, rough: 0.3 }, belt: leather(0x3a2013) };

export const CAST: CastMember[] = [
  {
    id: 'bruno', name: 'Bruno', title: 'Le colosse', blurb: 'Des bras de docker, un sourire de vainqueur. Il annonce gros, et le fait savoir.',
    skin: 0xdf9a6c, lips: 0xb5674f, hair: 0x3f2216, brow: 0x3a1c0f, iris: 0x4a2c17,
    mood: { energy: 0.85, warmth: 0.35 }, rest: { smile: 0.45, brow: -0.12, squint: 0.15, skew: 0.6, arch: 0.25 },
    signature: { emote: 'biceps', label: 'Gonfler les biceps' }, outfit: 0,
    outfits: [
      { name: 'Gilet grenat', swatch: ['#7a1a26', '#f1e9da'], palette: { ...common, shirt: white, top: velvet(0x571019), topTrim: satin(0x3a0a12), trousers: wool(0x2b2829), shoes: shoe(0x4a2412), sole: rubber(0x1f130d) } },
      { name: 'Salle de sport', swatch: ['#23262c', '#c8323c'], palette: { ...common, top: knit(0x23262c), trousers: knit(0x4a4e56), accent: cotton(0xc8323c), shoes: leather(0xb92a35), sole: rubber(0xefe7d8) } },
      { name: 'Parrain', swatch: ['#2c3040', '#a3202e'], print: 0x8d93a8, palette: { ...common, shirt: cotton(0x1d1a1e), top: wool(0x262a3a, 'pinstripe'), lapel: wool(0x20232f), tie: satin(0xa3202e), trousers: wool(0x262a3a, 'pinstripe'), accent: satin(0xefe3cb), shoes: shoe(0x15100e), hat: wool(0x262a35), hatBand: satin(0x0e0d10) } },
      { name: 'Lagon', swatch: ['#d8542f', '#ffe9c4'], print: 0xffe9c4, palette: { ...common, top: print(0xcf4a2a, 'floral'), trousers: cotton(0xd9c39a), shoes: leather(0x6a3a1c), accent: cotton(0xf2c23a), accent2: cotton(0xe85a8a) } },
      { name: 'Marinière', swatch: ['#efe6d4', '#23345c'], print: 0x22335c, palette: { ...common, top: print(0xefe5d0, 'stripes'), trousers: cotton(0x2a3550), accent: satin(0xb3292f), hat: wool(0x1d2740), shoes: leather(0xe9dfcc), sole: rubber(0xf3ebdc) } },
    ],
  },
  {
    id: 'victoria', name: 'Victoria', title: 'La stratège', blurb: 'Élégante, impassible. Un sourcil levé suffit à faire douter toute la table.',
    skin: 0x985430, lips: 0x521019, hair: 0x1d110d, iris: 0x3a1f10,
    mood: { energy: 0.35, warmth: 0.45 }, rest: { smile: 0.22, brow: 0.0, squint: 0.18, skew: 0.35, arch: 0.55 },
    signature: { emote: 'sourcil', label: 'Applaudir lentement' }, outfit: 0,
    outfits: [
      { name: 'Smoking ivoire', swatch: ['#f2ead9', '#121214'], palette: { ...common, shirt: white, top: wool(0xe9d6b6), lapel: satin(0x121114), tie: satin(0x0e0d10), trousers: wool(0x19181c), shoes: shoe(0x0b0a0c), accent2: { color: 0x7a1a26, rough: 0.2 } } },
      { name: 'Rooftop', swatch: ['#1c1a20', '#d9a83a'], palette: { ...common, shirt: satin(0xd0982e), top: leather(0x1d1a20), topTrim: knit(0x151318), trousers: { color: 0x2c4468, rough: 0.9, rim: 0.3, pattern: 'denim' }, shoes: leather(0xefe7da), sole: rubber(0xf4eee2), accent2: { color: 0xc48a2a, rough: 0.2 } } },
      { name: 'Charleston', swatch: ['#0c6a50', '#e0a83e'], print: 0xe0b86a, palette: { ...common, top: { color: 0x0b5e48, rough: 0.5, rim: 0.9, pattern: 'beads' }, topTrim: { color: 0xc79a48, rough: 0.4, rim: 0.8 }, accent: { color: 0xeadfca, rough: 0.2, rim: 0.7 }, accent2: satin(0x0a3a2e), shoes: shoe(0xb98a36) } },
      { name: 'Riviera', swatch: ['#efb52c', '#f5efe2'], print: 0xd0641e, palette: { ...common, top: print(0xefb02a, 'floral'), trousers: cotton(0xf3ebdc), shoes: leather(0x8a5128), accent2: { color: 0xd84a34, rough: 0.2 } } },
      { name: 'Imperméable', swatch: ['#c79a5e', '#a3202e'], palette: { ...common, shirt: knit(0x17161a), top: cotton(0xbf8f52), lapel: cotton(0xae7f45), belt: leather(0x5a3216), accent: satin(0xa3202e), trousers: wool(0x1d1c22), shoes: shoe(0x7a1a22), accent2: { color: 0x7a1a26, rough: 0.2 } } },
    ],
  },
  {
    id: 'marcel', name: 'Marcel', title: 'Le vieux renard', blurb: 'Quarante ans de tapis vert et une moustache qui a tout vu. Il soupçonne tout le monde.',
    skin: 0xe2946c, lips: 0xb8604c, hair: 0xefeae0, brow: 0xeae4d8, beard: 0xf2ede3, iris: 0x4c3a24,
    mood: { energy: 0.4, warmth: 0.5 }, rest: { smile: -0.25, brow: -0.4, squint: 0.35, skew: 0, arch: 0.2 },
    signature: { emote: 'moustache', label: 'Lisser la moustache' }, outfit: 2,
    outfits: [
      { name: 'Grand soir', swatch: ['#17161a', '#c89a3c'], palette: { ...common, shirt: white, top: wool(0x1a191d), topTrim: satin(0x5c4320), lapel: satin(0x0d0c0f), tie: satin(0x0d0c0f), trousers: wool(0x1a191d), accent: satin(0x9c1c2a), shoes: shoe(0x0c0b0d) } },
      { name: 'Marché du samedi', swatch: ['#3f5a45', '#d9c7a0'], palette: { ...common, shirt: knit(0xd9c49a), top: { color: 0x35533f, rough: 0.6, rim: 0.4 }, trousers: { color: 0x4d5668, rough: 0.9, rim: 0.3, pattern: 'denim' }, shoes: leather(0xe9e1d2), sole: rubber(0xf0e9db), hat: wool(0x6a5a44, 'tweed') } },
      { name: 'Bretelles', swatch: ['#ece0c4', '#7e1c26'], print: 0x8a6a50, palette: { ...common, shirt: cotton(0xe0cfae), accent: satin(0x5c121c), belt: leather(0x2e190d), trousers: wool(0x35241d, 'pinstripe'), shoes: shoe(0x5a2f17), button: { color: 0xcdb894, rough: 0.4 }, sole: rubber(0x25160e) } },
      { name: 'Cap Ferret', swatch: ['#2f6f9e', '#f4e4bd'], print: 0xf4ead2, palette: { ...common, top: print(0x2b6a99, 'floral'), trousers: cotton(0xd3bd90), shoes: leather(0x7a4a26), hat: { color: 0xe6cf98, rough: 0.9, pattern: 'weave' }, hatBand: satin(0x7e1c26), button: { color: 0xf1e8d2, rough: 0.4 } } },
      { name: 'Gros cardigan', swatch: ['#a4552a', '#2f4a44'], palette: { ...common, shirt: cotton(0xe6d8ba), top: knit(0x9a4c24), topTrim: knit(0x6e3216), accent: knit(0x2c4a44), hat: wool(0x2c4a44), trousers: wool(0x3a3532, 'tweed'), shoes: shoe(0x4a2816), button: { color: 0xcdb894, rough: 0.4 }, sole: rubber(0x25160e) } },
    ],
  },
  {
    id: 'roxie', name: 'Roxie', title: 'La tête brûlée', blurb: 'Clin d’œil, baskets montantes et zéro prudence. Plus tu doutes, plus elle s’amuse.',
    skin: 0xe9a47c, lips: 0xb8403a, hair: 0xc4410f, brow: 0x2c1611, iris: 0x4f8a3a, freckles: 1,
    mood: { energy: 1, warmth: 0.85 }, rest: { smile: 0.75, brow: 0.2, squint: 0.05, skew: 0.35, arch: 0.35 },
    signature: { emote: 'clin', label: 'Clin d’œil' }, outfit: 1,
    outfits: [
      { name: 'Smoking prune', swatch: ['#5a2a78', '#f1e9da'], palette: { ...common, shirt: white, top: velvet(0x58276f), lapel: satin(0x24102f), tie: satin(0x17101c), trousers: wool(0x2a1a34), shoes: leather(0x5f2c80), sole: rubber(0xf0e8da), accent2: { color: 0x5f2c80, rough: 0.2 } } },
      { name: 'Campus', swatch: ['#6a33a0', '#efe6d4'], print: 0xefe4cf, palette: { ...common, shirt: knit(0xe2cfac), top: wool(0x40215c), sleeve: leather(0xe0cba6), hair2: { color: 0x3a2a26, rough: 0.8, pattern: 'shaved' }, topTrim: print(0x40215c, 'bands'), trousers: wool(0x35313a), shoes: leather(0x4c2670), sole: rubber(0xf3ecde), accent2: { color: 0x6a33a0, rough: 0.2 } } },
      { name: 'Garçonne', swatch: ['#8a5a30', '#f1e9da'], palette: { ...common, shirt: white, top: wool(0x86552c, 'tweed'), tie: satin(0x2c5a48), trousers: wool(0x4b3a2c, 'tweed'), shoes: shoe(0x4f2915), sole: rubber(0x21140d), accent2: { color: 0x9c2a2a, rough: 0.2 } } },
      { name: 'Surf club', swatch: ['#18a08c', '#ffd24a'], print: 0xffd76a, palette: { ...common, shirt: knit(0xf2ead8), top: print(0x169684, 'floral'), trousers: { color: 0x5a82ac, rough: 0.9, rim: 0.3, pattern: 'denim' }, shoes: leather(0xb0703a), accent2: { color: 0xe8487a, rough: 0.4 } } },
      { name: 'Flâneuse', swatch: ['#46688e', '#d8342f'], print: 0xb72a30, palette: { ...common, shirt: print(0xf1e7d4, 'stripes'), top: { color: 0x3f618a, rough: 0.9, rim: 0.3, pattern: 'denim' }, topTrim: { color: 0x6d8db0, rough: 0.9, rim: 0.3, pattern: 'denim' }, accent: satin(0xe0a92c), trousers: wool(0x221f26), shoes: leather(0xb72a30), sole: rubber(0xf3ebdc), accent2: { color: 0xb72a30, rough: 0.2 } } },
    ],
  },
  {
    id: 'tony', name: 'Tony', title: 'Le flambeur', blurb: 'Lunettes ambrées et éclats de rire. Impossible de savoir s’il bluffe ou s’il plane.',
    skin: 0xd58a58, lips: 0xa8523e, hair: 0x1d1716, beard: 0x1b1411, iris: 0x5a3414,
    mood: { energy: 0.95, warmth: 0.8 }, rest: { smile: 0.85, brow: 0.25, squint: 0.1, skew: 0.1, arch: 0.1 },
    signature: { emote: 'lunettes', label: 'Ajuster ses lunettes' }, outfit: 3,
    outfits: [
      { name: 'Maître de cérémonie', swatch: ['#efe6d2', '#8a1c28'], palette: { ...common, shirt: white, top: wool(0xefe4cc), lapel: satin(0xe6d8ba), tie: satin(0x8a1c28), trousers: wool(0x1b1a1e), accent: satin(0x8a1c28), shoes: shoe(0x0f0c0b) } },
      { name: 'Survêt’', swatch: ['#0f7f7c', '#f3ecde'], print: 0xf3ecde, palette: { ...common, shirt: knit(0xf0e8d8), top: satin(0x0e7672), topTrim: print(0x0b5a58, 'bands'), accent: cotton(0xf3ecde), trousers: satin(0x0e7672), shoes: leather(0xefe7d8), sole: rubber(0xd9a03a) } },
      { name: 'Deauville', swatch: ['#e8d8b2', '#6b4425'], palette: { ...common, shirt: cotton(0xdfe6e6), top: wool(0xe2d1a8), lapel: wool(0xd8c597), topTrim: wool(0x6a4426, 'tweed'), tie: satin(0x1f5a58), trousers: wool(0xe2d1a8), shoes: shoe(0x7a4622), sole: rubber(0x2a170d), hat: { color: 0xe9d8a8, rough: 0.85, pattern: 'weave' }, hatBand: satin(0x1f5a58) } },
      { name: 'Palmiers', swatch: ['#0e7f86', '#d9a441'], print: 0xdba338, palette: { ...common, shirt: knit(0xf4eee2), top: print(0x0d7480, 'palms'), trousers: cotton(0xd6be93), shoes: leather(0x6e3b1c), sole: rubber(0x2a170d), button: { color: 0xe8d9b4, rough: 0.4 } } },
      { name: 'Manteau camel', swatch: ['#b98344', '#26302c'], palette: { ...common, shirt: knit(0x232a28), top: wool(0xb27a3c), lapel: wool(0x9c6830), accent: knit(0x7c2230), trousers: wool(0x2b2a2e), shoes: shoe(0x4a2412), sole: rubber(0x21140d), button: { color: 0x3a2413, rough: 0.35 } } },
    ],
  },
  {
    id: 'armand', name: 'Armand', title: 'L’habitué', blurb: 'Il occupe la sixième chaise depuis toujours.',
    skin: 0xdba27e, lips: 0xa86a56, hair: 0x2a2220, beard: 0x2f2624, iris: 0x4a3520,
    mood: { energy: 0.45, warmth: 0.6 }, rest: { smile: 0.1, brow: 0, squint: 0.1, skew: 0, arch: 0 }, outfit: 0,
    outfits: [{ name: 'Costume ardoise', swatch: ['#2f3a46', '#d9a852'], print: 0x8fa0b0, palette: { ...common, shirt: white, top: wool(0x2c3743, 'pinstripe'), lapel: wool(0x27313c), tie: satin(0xb07a2a), trousers: wool(0x2c3743, 'pinstripe'), accent: satin(0xe5d3a8), shoes: shoe(0x120e0c) } }],
  },
];
/** Personnages que l'on peut incarner. */
export const PLAYABLE = CAST.filter((c) => c.signature);

/** Le personnel et la clientèle du salon, qui ne s'assoient jamais à la table principale. */
export const EXTRAS: CastMember[] = [
  {
    id: 'lucien', name: 'Lucien', title: 'Le barman', blurb: '', skin: 0xe0a985, lips: 0xb07060, hair: 0x2a1a12, beard: 0x2a1a12, iris: 0x3b2a1c,
    mood: { energy: 0.6, warmth: 0.9 }, rest: { smile: 0.4, brow: 0.1, squint: 0, skew: 0, arch: 0 }, outfit: 0,
    outfits: [{ name: 'Service', swatch: ['#0c5a44', '#fff'], palette: { ...common, shirt: white, top: satin(0x0c4a39), tie: satin(0x0d0c0f), trousers: wool(0x18171b), shoes: shoe(0x0e0c0b) } }],
  },
  {
    id: 'gaston', name: 'Gaston', title: 'Le notaire', blurb: '', skin: 0xeab596, lips: 0xb8705c, hair: 0xb9b0a4, iris: 0x4d6f8a,
    mood: { energy: 0.4, warmth: 0.8 }, rest: { smile: 0.3, brow: 0.2, squint: 0, skew: 0, arch: 0 }, outfit: 0,
    outfits: [{ name: 'Smoking', swatch: ['#1b1a1e', '#fff'], palette: { ...common, shirt: white, top: wool(0x1d1c20), lapel: satin(0x0e0d10), tie: satin(0x0e0d10), trousers: wool(0x1d1c20), accent: satin(0xefe3cb), shoes: shoe(0x0e0c0b) } },
      { name: 'Promenade', swatch: ['#6a5a44', '#fff'], palette: { ...common, shirt: white, top: wool(0x5e5140, 'tweed'), lapel: wool(0x4e4234), tie: satin(0x7a2a24), trousers: wool(0x5e5140, 'tweed'), accent: knit(0xa2552c), hat: wool(0x4a3d2e), hatBand: satin(0x221a14), shoes: shoe(0x3a2012) } }],
  },
  {
    id: 'colette', name: 'Colette', title: 'La mécène', blurb: '', skin: 0xf0c3a4, lips: 0x9c1f2c, hair: 0x2b1712, iris: 0x5a7f4c,
    mood: { energy: 0.5, warmth: 0.7 }, rest: { smile: 0.4, brow: 0.2, squint: 0, skew: 0.2, arch: 0.2 }, outfit: 0,
    outfits: [{ name: 'Robe rubis', swatch: ['#8a1426', '#e0a83e'], palette: { ...common, top: satin(0x8c1527), accent: gold, accent2: { color: 0x9c1f2c, rough: 0.2 }, shoes: shoe(0x7a1220) } },
      { name: 'Promenade', swatch: ['#5d6f7a', '#e0a83e'], palette: { ...common, shirt: knit(0xe9dcc4), top: cotton(0x54707c), lapel: cotton(0x466069), belt: leather(0x4a2412), accent: satin(0xd89a34), trousers: wool(0x26242a), shoes: shoe(0x4a1a1e), accent2: { color: 0x9c1f2c, rough: 0.2 } } }],
  },
  {
    id: 'odette', name: 'Odette', title: 'La chanteuse', blurb: '', skin: 0xf3c8aa, lips: 0xb8323c, hair: 0xd8a24a, brow: 0x9a6a2c, iris: 0x4a7f9c,
    mood: { energy: 0.8, warmth: 0.9 }, rest: { smile: 0.6, brow: 0.3, squint: 0, skew: 0, arch: 0 }, outfit: 0,
    outfits: [{ name: 'Robe émeraude', swatch: ['#0d5f4a', '#e0a83e'], print: 0xe0b86a, palette: { ...common, top: { color: 0x0b5a45, rough: 0.5, rim: 0.9, pattern: 'beads' }, accent: gold, accent2: { color: 0xb8323c, rough: 0.2 }, shoes: shoe(0xb98a36) } }],
  },
];

export const castById = (id: string): CastMember => CAST.find((c) => c.id === id) ?? EXTRAS.find((c) => c.id === id) ?? CAST[0]!;
