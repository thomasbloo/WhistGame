import type { Signature } from './cast';

/** Gestes des personnages. Liste sans dépendance au rendu : le serveur s'en sert pour valider un geste reçu. */
export type Emote =
  | 'saluer' | 'applaudir' | 'hausser' | 'reflechir' | 'victoire' | 'depite' | 'pouce' | 'rire' | 'tapoter' | 'jeton'
  | 'oeil' | 'chut' | 'bailler' | 'danser' | Signature;

/** Durée de chaque geste, en secondes. */
export const EMOTE_TIME: Record<Emote, number> = {
  saluer: 2.0, applaudir: 2.3, hausser: 1.7, reflechir: 3.0, victoire: 2.3, depite: 2.4, pouce: 1.8, rire: 2.4, tapoter: 2.4, jeton: 1.35,
  oeil: 2.6, chut: 2.4, bailler: 3.0, danser: 3.6,
  biceps: 3.0, sourcil: 3.4, moustache: 3.0, clin: 2.2, lunettes: 2.6,
};
export const EMOTE_KINDS = Object.keys(EMOTE_TIME) as Emote[];

/** Mains occupées par un geste, pour ne pas lâcher ses cartes. */
export const EMOTE_HANDS: Record<Emote, ('L' | 'R')[]> = {
  saluer: ['R'], applaudir: ['L', 'R'], hausser: ['L', 'R'], reflechir: ['R'], victoire: ['R'], depite: ['R'], pouce: ['R'], rire: ['R'], tapoter: ['R'], jeton: ['R'],
  oeil: ['R'], chut: ['R'], bailler: ['R'], danser: ['L', 'R'],
  biceps: ['L', 'R'], sourcil: ['L', 'R'], moustache: ['R'], clin: ['R'], lunettes: ['R'],
};
