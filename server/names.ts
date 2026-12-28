import { randomBytes, randomInt } from 'node:crypto';
import { CODE_ALPHABET, CODE_LENGTH, cleanName, NAME_MAX } from '../src/net/protocol';

export const newCode = (): string => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
/** Jeton privé : 192 bits, jamais transmis à un autre joueur ni écrit dans un journal. */
export const newToken = (): string => randomBytes(24).toString('base64url');

/** Deux joueurs ne portent jamais le même nom à une table. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((t) => t.toLocaleLowerCase('fr')));
  let out = name;
  for (let k = 2; used.has(out.toLocaleLowerCase('fr')); k++) {
    const tail = ` ${k}`;
    out = (cleanName([...name].slice(0, NAME_MAX - tail.length).join('')) ?? '') + tail;
  }
  return out;
}
