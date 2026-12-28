/**
 * Langage commun au client et au serveur de parties entre amis.
 * Deux familles de messages, jamais mélangées :
 *  - les actions (annonce, carte, réglages…), validées par le serveur, qui peut les refuser ;
 *  - le décor (pas, regard, gestes), relayé tel quel et sans aucun effet sur la partie.
 */
import { SUITS, type Card, type Suit } from '../engine/cards';
import type { Proposal } from '../engine/game';
import { HOUSE_RULES, maxHandSize, type BotLevel, type ForeheadMode, type RoundMode } from '../engine/rules';
import type { SeatEvent, SeatView } from '../engine/view';
import { PLAYABLE } from '../scene/characters/cast';
import { EMOTE_KINDS, type Emote } from '../scene/characters/emotes';

export const PROTOCOL = 1;
export const NAME_MAX = 16;
export const CODE_LENGTH = 5;
/** Sans lettres ni chiffres que l'on confond à l'oral ou à l'écran. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const EMOTE_DELAY = 3000;

export type PlaceId = 'casino' | 'place';
export const PLACE_IDS: readonly PlaceId[] = ['casino', 'place'];
export const FELT_IDS = ['emeraude', 'saphir', 'grenat', 'encre'] as const;

export interface Look {
  id: string;
  outfit: number;
}

/** Paramètres de la table, choisis par l'hôte. */
export interface TableOptions {
  place: PlaceId;
  felt: string;
  players: number;
  /** null : maximum légal pour l'effectif. */
  maxHand: number | null;
  mode: RoundMode;
  forehead: ForeheadMode;
  level: BotLevel;
}

/** Actions de jeu. Le siège n'y figure pas : le serveur le déduit de la connexion. */
export type Move =
  | { type: 'auction'; proposal: Proposal | null }
  | { type: 'bid'; value: number }
  | { type: 'play'; card: Card }
  | { type: 'playBlind' };

export type Decor =
  | { k: 'pas'; x: number; z: number; yaw: number; v: number }
  | { k: 'assis' }
  /** `yaw` : 0 = le voisin d'en face, positif vers sa gauche, comme si les sièges étaient régulièrement espacés. */
  | { k: 'regard'; yaw: number; pitch: number }
  | { k: 'emote'; emote: Emote };

export type ClientMessage =
  | { t: 'creer'; v: number; name: string; look: Look; options: TableOptions }
  | { t: 'rejoindre'; v: number; code: string; name: string; look: Look }
  | { t: 'revenir'; v: number; code: string; token: string }
  | { t: 'profil'; name: string; look: Look }
  | { t: 'siege'; seat: number }
  | { t: 'pret'; ready: boolean }
  | { t: 'options'; options: TableOptions }
  | { t: 'lancer' }
  /** `revision` est celle de la vue affichée : une action périmée ou répétée est refusée. */
  | { t: 'action'; revision: number; move: Move }
  /** Le client a fini de montrer la révision donnée. */
  | { t: 'vu'; revision: number }
  | { t: 'suite'; revision: number }
  | { t: 'revanche' }
  | { t: 'salon' }
  | { t: 'quitter' }
  | { t: 'ping' }
  | { t: 'decor'; d: Decor };

export type Presence = 'humain' | 'absent' | 'bot';
export interface SeatInfo {
  name: string;
  look: Look;
  who: Presence;
  ready: boolean;
  host: boolean;
}
export type RoomPhase = 'salon' | 'installation' | 'partie';
export interface RoomInfo {
  code: string;
  phase: RoomPhase;
  options: TableOptions;
  seats: SeatInfo[];
  you: number;
}

export type RefusalCode =
  | 'message' | 'version' | 'cadence' | 'inconnu' | 'complet' | 'commencee' | 'jeton' | 'hote' | 'siege' | 'phase' | 'pret'
  | 'tour' | 'revision' | 'regle' | 'limite';

export type ServerMessage =
  | { t: 'bienvenue'; token: string; room: RoomInfo }
  | { t: 'salon'; room: RoomInfo }
  /** État complet du siège : début de partie ou retour après une coupure. */
  | { t: 'partie'; view: SeatView; events: SeatEvent[] }
  | { t: 'coup'; view: SeatView; events: SeatEvent[] }
  /** Sièges dont on attend encore le « Continuer ». */
  | { t: 'attente'; seats: number[] }
  | { t: 'decor'; seat: number; d: Decor }
  | { t: 'refus'; code: RefusalCode; message: string; fatal: boolean }
  | { t: 'fin'; reason: 'remplace' | 'expire' | 'arret'; message: string }
  | { t: 'pong' };

// ————————————————————————————————————————————— Lecture des messages reçus

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const num = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** Pseudonyme affichable : une ligne, sans caractères de contrôle ni d'inversion du texte. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 200) return null;
  const s = [...v.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/gu, ' ').trim()].slice(0, NAME_MAX).join('').trim();
  return s || null;
}
export function cleanCode(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.toUpperCase().replace(/[\s-]/g, '');
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c)) ? s : null;
}
function look(v: unknown): Look | null {
  if (!isObj(v)) return null;
  const who = PLAYABLE.find((c) => c.id === v.id);
  return who && int(v.outfit, 0, who.outfits.length - 1) ? { id: who.id, outfit: v.outfit } : null;
}
export function readOptions(v: unknown): TableOptions | null {
  if (!isObj(v) || !int(v.players, HOUSE_RULES.minPlayers, HOUSE_RULES.maxPlayers)) return null;
  if (v.maxHand !== null && !int(v.maxHand, 1, maxHandSize(v.players))) return null;
  if (!oneOf(v.place, PLACE_IDS) || !oneOf(v.felt, FELT_IDS) || !oneOf(v.mode, ['montee', 'aller-retour'] as const)) return null;
  if (!oneOf(v.forehead, ['toujours', 'premiere', 'desactivee'] as const) || !oneOf(v.level, ['facile', 'intermediaire', 'difficile'] as const)) return null;
  return { place: v.place, felt: v.felt, players: v.players, maxHand: v.maxHand as number | null, mode: v.mode, forehead: v.forehead, level: v.level };
}
function proposal(v: unknown): Proposal | null | undefined {
  if (v === null) return null;
  return isObj(v) && int(v.count, 0, 52) && SUITS.includes(v.suit as Suit) ? { count: v.count, suit: v.suit as Suit } : undefined;
}
function move(v: unknown): Move | null {
  if (!isObj(v)) return null;
  switch (v.type) {
    case 'auction': {
      const p = proposal(v.proposal);
      return p === undefined ? null : { type: 'auction', proposal: p };
    }
    case 'bid': return int(v.value, 0, 52) ? { type: 'bid', value: v.value } : null;
    case 'play': return int(v.card, 0, 51) ? { type: 'play', card: v.card } : null;
    case 'playBlind': return { type: 'playBlind' };
    default: return null;
  }
}
/** Au-delà, un pas ou un regard n'a pas de sens dans les lieux du jeu. */
const REACH = 14;
export function readDecor(v: unknown): Decor | null {
  if (!isObj(v)) return null;
  switch (v.k) {
    case 'pas': return num(v.x, REACH) && num(v.z, REACH) && num(v.yaw, 1000) && num(v.v, 4) ? { k: 'pas', x: v.x, z: v.z, yaw: v.yaw, v: v.v } : null;
    case 'assis': return { k: 'assis' };
    case 'regard': return num(v.yaw, 4) && num(v.pitch, 2) ? { k: 'regard', yaw: v.yaw, pitch: v.pitch } : null;
    case 'emote': return oneOf(v.emote, EMOTE_KINDS) ? { k: 'emote', emote: v.emote } : null;
    default: return null;
  }
}

/**
 * Vérifie un message venu du réseau et n'en recopie que les champs attendus.
 * Tout le reste (JSON invalide, type inconnu, valeur hors bornes) donne null.
 */
export function readClientMessage(text: string): ClientMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(m)) return null;
  switch (m.t) {
    case 'creer': {
      const name = cleanName(m.name), l = look(m.look), options = readOptions(m.options);
      return name && l && options && int(m.v, 0, 1e6) ? { t: 'creer', v: m.v, name, look: l, options } : null;
    }
    case 'rejoindre': {
      const name = cleanName(m.name), l = look(m.look);
      // Un code mal formé reste un code inconnu : la réponse est la même.
      return name && l && int(m.v, 0, 1e6) && typeof m.code === 'string' ? { t: 'rejoindre', v: m.v, code: cleanCode(m.code) ?? '', name, look: l } : null;
    }
    case 'revenir':
      return int(m.v, 0, 1e6) && typeof m.code === 'string' && typeof m.token === 'string' && m.token.length <= 64 ? { t: 'revenir', v: m.v, code: cleanCode(m.code) ?? '', token: m.token } : null;
    case 'profil': {
      const name = cleanName(m.name), l = look(m.look);
      return name && l ? { t: 'profil', name, look: l } : null;
    }
    case 'siege': return int(m.seat, 0, HOUSE_RULES.maxPlayers - 1) ? { t: 'siege', seat: m.seat } : null;
    case 'pret': return typeof m.ready === 'boolean' ? { t: 'pret', ready: m.ready } : null;
    case 'options': {
      const options = readOptions(m.options);
      return options ? { t: 'options', options } : null;
    }
    case 'action': {
      const mv = move(m.move);
      return mv && int(m.revision, 0, 1e6) ? { t: 'action', revision: m.revision, move: mv } : null;
    }
    case 'vu': return int(m.revision, 0, 1e6) ? { t: 'vu', revision: m.revision } : null;
    case 'suite': return int(m.revision, 0, 1e6) ? { t: 'suite', revision: m.revision } : null;
    case 'decor': {
      const d = readDecor(m.d);
      return d ? { t: 'decor', d } : null;
    }
    case 'lancer': case 'revanche': case 'salon': case 'quitter': case 'ping': return { t: m.t };
    default: return null;
  }
}
