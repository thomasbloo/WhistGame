import { ATLAS, SHEET, atlasCell } from '../scene/cards/atlas';
import { asset } from '../scene/asset';
import { RANK_LABEL, SUIT_SYMBOL, cardName, isRed, rankOf, suitOf, type Card, type Suit } from '../engine/cards';

type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { class?: string };

/** Petit constructeur d'éléments : h('button.primary', { onclick }, 'Jouer'). */
export function h<K extends string>(spec: K, props?: Props | null, ...children: Child[]): HTMLElement {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className += ` ${String(v)}`;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') el.setAttribute('style', String(v));
    else if (k in el && !k.startsWith('aria') && k !== 'role' && k !== 'list' && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}
export function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export function fill(el: HTMLElement, ...children: Child[]): void {
  el.replaceChildren();
  append(el, children);
}

const ICONS = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10M9 8h5',
  hand: 'M4 19 7 6l4-1M8 20l1-15h5l1 15zM15 6l4 1 1 12-4 1',
  table: 'M3 10c0-2 4-4 9-4s9 2 9 4-4 4-9 4-9-2-9-4zM12 14v6M8 20h8',
  center: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  smile: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8.5 14.5c1.8 2.4 5.2 2.4 7 0M9 9.5v.6M15 9.5v.6',
  sound: 'M4 10v4h3l5 4V6l-5 4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  mute: 'M4 10v4h3l5 4V6l-5 4zM16 9.5l5 5M21 9.5l-5 5',
  fast: 'M4 6l7 6-7 6zM12 6l7 6-7 6z',
  close: 'M6 6l12 12M18 6 6 18',
  chair: 'M7 4v9h10V4M6 13h12v3H6zM7 16v4M17 16v4',
  trick: 'M5 8l8-4 6 11-8 4zM9 5l9 1',
} as const;
export type Icon = keyof typeof ICONS;
export function icon(name: Icon): SVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'icon');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name]);
  s.appendChild(p);
  return s;
}

export const suitMark = (s: Suit): HTMLElement => h(`span.suit.${isRed(s) ? 'red' : 'black'}`, { 'aria-hidden': 'true' }, `${SUIT_SYMBOL[s]}\uFE0E`);

/** Petite carte en HTML ; null dessine un dos. */
export function miniCard(c: Card | null, extra = ''): HTMLElement {
  if (c === null) return h('span.mini.back', { class: extra, role: 'img', 'aria-label': 'carte cachée' });
  const s = suitOf(c);
  return h('span.mini', { class: `${isRed(s) ? 'red' : 'black'} ${extra}`, role: 'img', 'aria-label': cardName(c) },
    h('b', null, RANK_LABEL[rankOf(c)]!), h('i', null, `${SUIT_SYMBOL[s]}\uFE0E`));
}

/** Carte en grand, découpée dans la planche officielle ; `--w` fixe sa largeur. */
export function bigCard(c: Card): HTMLElement {
  const { col, row } = atlasCell(c), u = (n: number) => `calc(var(--w) * ${(n / SHEET.w).toFixed(5)})`;
  return h('span.bigcard', {
    role: 'img', 'aria-label': cardName(c),
    style: `background-image:url("${asset('textures/cards.webp')}");background-size:${u(ATLAS.width)} ${u(ATLAS.height)};background-position:${u(-col * ATLAS.cellW - ATLAS.pad)} ${u(-row * ATLAS.cellH - ATLAS.pad)}`,
  });
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${Math.abs(n) > 1 ? many : one}`;
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
export const minus = (n: number): string => (n < 0 ? `−${-n}` : String(n));
