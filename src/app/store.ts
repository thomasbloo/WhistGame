import { STATE_VERSION, type MatchState } from '../engine/game';
import type { Ticket } from '../net/link';
import { PLACE_IDS, readOptions, type PlaceId, type TableOptions } from '../net/protocol';
import { CAST, PLAYABLE, castById } from '../scene/characters/cast';
import type { Quality } from '../scene/stage';

export interface Settings {
  /** Volumes séparés : cartes et jetons, voix et gestes, ambiance de salle, musique. */
  effects: number;
  voices: number;
  ambience: number;
  music: number;
  muted: boolean;
  fast: boolean;
  motion: boolean;
  hints: boolean;
  quality: Quality;
  shadows: boolean;
  bloom: boolean;
}
/** Personnage choisi, et paramètres d'une table seule contre les bots ou entre amis. */
export interface Setup extends TableOptions {
  avatar: string;
  outfit: number;
}
export interface Seat {
  id: string;
  outfit: number;
}
export interface SavedMatch {
  state: MatchState;
  cast: Seat[];
  felt: string;
  place: PlaceId;
}

export const DEFAULT_SETTINGS: Settings = { effects: 0.8, voices: 0.7, ambience: 0.5, music: 0.4, muted: false, fast: false, motion: true, hints: true, quality: 'auto', shadows: true, bloom: true };
export const DEFAULT_SETUP: Setup = {
  avatar: 'roxie', outfit: 1, place: 'casino', felt: 'emeraude', players: 4, maxHand: null, mode: 'montee', forehead: 'toujours', level: 'intermediaire',
};

export const FELTS = [
  { id: 'emeraude', name: 'Émeraude', color: '#0b5341', swatch: '#12604b' },
  { id: 'saphir', name: 'Saphir', color: '#12386a', swatch: '#1c4a86' },
  { id: 'grenat', name: 'Grenat', color: '#6a1423', swatch: '#86202f' },
  { id: 'encre', name: 'Encre', color: '#232833', swatch: '#39404e' },
] as const;
export const feltColor = (id: string): string => (FELTS.find((f) => f.id === id) ?? FELTS[0]).color;

export interface PlaceInfo {
  id: PlaceId;
  name: string;
  text: string;
  enter: string;
}
export const PLACES: PlaceInfo[] = [
  { id: 'casino', name: 'Le Grand Casino', text: 'Salon Art déco, la nuit', enter: 'Entrer dans le salon' },
  { id: 'place', name: 'La place', text: 'Table de rue sous les guirlandes', enter: 'Entrer sur la place' },
];
export const placeOf = (id: PlaceId): PlaceInfo => PLACES.find((p) => p.id === id) ?? PLACES[0]!;

const KEY = 'whist-game';

function read<T>(name: string): T | null {
  try {
    const raw = localStorage.getItem(`${KEY}.${name}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(name: string, value: unknown): void {
  try {
    localStorage.setItem(`${KEY}.${name}`, JSON.stringify(value));
  } catch {
    // Stockage indisponible (navigation privée, quota) : la partie continue sans sauvegarde.
  }
}

export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>('reglages') });
export const saveSettings = (s: Settings): void => write('reglages', s);
export function loadSetup(): Setup {
  const saved = { ...DEFAULT_SETUP, ...read<Partial<Setup>>('partie') };
  const s = { ...DEFAULT_SETUP, avatar: saved.avatar, outfit: saved.outfit, ...readOptions(saved) };
  // Réglage enregistré avec une ancienne distribution : on revient à un personnage existant.
  const who = PLAYABLE.find((c) => c.id === s.avatar);
  return who ? { ...s, outfit: who.outfits[s.outfit] ? s.outfit : who.outfit } : { ...s, avatar: DEFAULT_SETUP.avatar, outfit: DEFAULT_SETUP.outfit };
}
/** Même précaution pour une partie enregistrée : chaque siège garde un occupant distinct. */
function repairCast(cast: Seat[]): Seat[] {
  const known = (id: string) => CAST.some((c) => c.id === id);
  const free = CAST.filter((c) => !cast.some((s) => s.id === c.id));
  return cast.map((s) => {
    const c = known(s.id) ? castById(s.id) : free.shift() ?? CAST[0]!;
    return { id: c.id, outfit: c.id === s.id && c.outfits[s.outfit] ? s.outfit : c.outfit };
  });
}
export const hasSetup = (): boolean => read('partie') !== null;
export const saveSetup = (s: Setup): void => write('partie', s);
export const seenHint = (id: string): boolean => (read<string[]>('aides') ?? []).includes(id);
export const markHint = (id: string): void => write('aides', [...new Set([...(read<string[]>('aides') ?? []), id])]);
export const resetHints = (): void => write('aides', []);

// Entre amis : pseudonyme, serveur choisi à la main et place à retrouver après une coupure.
export const loadName = (): string => read<string>('pseudo') ?? '';
export const saveName = (n: string): void => write('pseudo', n);
export const loadServer = (): string => read<string>('serveur') ?? '';
export const saveServer = (s: string): void => write('serveur', s);
export const saveTicket = (t: Ticket | null): void => write('salon', t);
export function loadTicket(): Ticket | null {
  const t = read<Partial<Ticket>>('salon');
  return t && typeof t.server === 'string' && typeof t.code === 'string' && typeof t.token === 'string' ? { server: t.server, code: t.code, token: t.token } : null;
}

/** Brouillage léger : évite de lire sa carte cachée d'un coup d'œil dans le stockage. */
const scramble = (s: string): string => {
  const b = new TextEncoder().encode(s);
  let out = '';
  for (let i = 0; i < b.length; i++) out += String.fromCharCode(b[i]! ^ ((i * 73 + 41) & 255));
  return btoa(out);
};
const unscramble = (s: string): string => {
  const t = atob(s);
  const b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i) ^ ((i * 73 + 41) & 255);
  return new TextDecoder().decode(b);
};

export const saveMatch = (m: SavedMatch): void => write('sauvegarde', scramble(JSON.stringify(m)));
export function loadMatch(): SavedMatch | null {
  const raw = read<string>('sauvegarde');
  if (!raw) return null;
  try {
    const m = JSON.parse(unscramble(raw)) as SavedMatch;
    if (m.state.version !== STATE_VERSION || m.cast.length !== m.state.config.players.length || m.state.phase === 'matchEnd') return null;
    return { ...m, place: PLACE_IDS.includes(m.place) ? m.place : 'casino', cast: repairCast(m.cast) };
  } catch {
    return null;
  }
}
export function clearMatch(): void {
  try {
    localStorage.removeItem(`${KEY}.sauvegarde`);
  } catch { /* rien à effacer */ }
}
