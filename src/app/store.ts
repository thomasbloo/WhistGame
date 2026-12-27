import { STATE_VERSION, type MatchState } from '../engine/game';
import type { BotLevel, ForeheadMode, RoundMode } from '../engine/rules';
import type { Quality } from '../scene/stage';

export interface Settings {
  effects: number;
  music: number;
  muted: boolean;
  fast: boolean;
  motion: boolean;
  hints: boolean;
  quality: Quality;
}
export interface Setup {
  avatar: string;
  outfit: number;
  felt: string;
  players: number;
  /** null : maximum légal pour l'effectif. */
  maxHand: number | null;
  mode: RoundMode;
  forehead: ForeheadMode;
  level: BotLevel;
}
export interface Seat {
  id: string;
  outfit: number;
}
export interface SavedMatch {
  state: MatchState;
  cast: Seat[];
  felt: string;
}

export const DEFAULT_SETTINGS: Settings = { effects: 0.8, music: 0.45, muted: false, fast: false, motion: true, hints: true, quality: 'auto' };
export const DEFAULT_SETUP: Setup = {
  avatar: 'ines', outfit: 0, felt: 'emeraude', players: 4, maxHand: null, mode: 'montee', forehead: 'toujours', level: 'intermediaire',
};

export const FELTS = [
  { id: 'emeraude', name: 'Émeraude', color: '#0b5341', swatch: '#12604b' },
  { id: 'saphir', name: 'Saphir', color: '#12386a', swatch: '#1c4a86' },
  { id: 'grenat', name: 'Grenat', color: '#6a1423', swatch: '#86202f' },
  { id: 'encre', name: 'Encre', color: '#232833', swatch: '#39404e' },
] as const;
export const feltColor = (id: string): string => (FELTS.find((f) => f.id === id) ?? FELTS[0]).color;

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
export const loadSetup = (): Setup => ({ ...DEFAULT_SETUP, ...read<Partial<Setup>>('partie') });
export const saveSetup = (s: Setup): void => write('partie', s);
export const seenHint = (id: string): boolean => (read<string[]>('aides') ?? []).includes(id);
export const markHint = (id: string): void => write('aides', [...new Set([...(read<string[]>('aides') ?? []), id])]);
export const resetHints = (): void => write('aides', []);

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
    return m;
  } catch {
    return null;
  }
}
export function clearMatch(): void {
  try {
    localStorage.removeItem(`${KEY}.sauvegarde`);
  } catch { /* rien à effacer */ }
}
