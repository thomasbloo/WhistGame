import type { Settings, Setup } from '../app/store';
import { FELTS, PLACES, placeOf } from '../app/store';
import type { TableOptions } from '../net/protocol';
import { SUIT_NAME } from '../engine/cards';
import { winnersOf } from '../engine/game';
import { HOUSE_RULES, maxHandSize, roundSequence, type BotLevel, type ForeheadMode, type RoundMode } from '../engine/rules';
import type { SeatView } from '../engine/view';
import { COLLECTIONS, PLAYABLE, type CastMember } from '../scene/characters/cast';
import type { Emote } from '../scene/characters/character';
import { emotesOf } from './hud';
import { append, fill, h, icon, miniCard, minus, plural, signed, suitMark } from './dom';

const sun = (): HTMLElement => {
  const d = h('div.sun', { 'aria-hidden': 'true' });
  d.innerHTML = `<svg viewBox="0 0 240 70">${Array.from({ length: 15 }, (_, i) => {
    const a = Math.PI * (i + 0.5) / 15, r = i % 2 ? 60 : 68;
    return `<line x1="${120 - Math.cos(a) * 24}" y1="${68 - Math.sin(a) * 24}" x2="${120 - Math.cos(a) * r * 1.5}" y2="${68 - Math.sin(a) * r}"/>`;
  }).join('')}<path d="M100 68a20 20 0 0 1 40 0M92 68a28 28 0 0 1 56 0M4 68h84M152 68h84"/></svg>`;
  return d;
};

// ————————————————————————————————————————————— Menu

export interface MenuActions {
  play(): void;
  resume(): void;
  /** Absent tant qu'aucun serveur de parties n'est configuré. */
  friends: (() => void) | null;
  /** Table entre amis à retrouver après une coupure. */
  back: { code: string; go(): void } | null;
  rules(): void;
  settings(): void;
}
export function menuScreen(on: MenuActions, saved: string | null): HTMLElement {
  return h('section.menu', { 'aria-label': 'Menu principal' },
    h('header', null, sun(), h('h1', null, 'Whist Game'), h('p.tag', null, 'Annonce tes plis. Tiens parole. Surveille leurs regards.')),
    h('nav', null,
      on.back && h('button.primary.big', { onclick: on.back.go }, 'Retrouver mes amis', h('small', null, `Table ${on.back.code}`)),
      saved && h(on.back ? 'button.ghost.big' : 'button.primary.big', { onclick: on.resume }, 'Reprendre la partie', h('small', null, saved)),
      h(saved || on.back ? 'button.ghost.big' : 'button.primary.big', { onclick: on.play }, 'Jouer contre les bots'),
      on.friends && h('button.ghost.big', { onclick: on.friends }, 'Jouer entre amis'),
      h('div.pair', null, h('button.ghost', { onclick: on.rules }, 'Règles'), h('button.ghost', { onclick: on.settings }, 'Réglages'))));
}

// ————————————————————————————————————————————— Préparation

export interface SetupActions {
  change(s: Setup, what: 'avatar' | 'table' | 'rules'): void;
  walk(): void;
  sit(): void;
  back(): void;
  ui(): void;
  emote(e: Emote): void;
}
export const LEVELS: { id: BotLevel; name: string; text: string }[] = [
  { id: 'facile', name: 'Facile', text: 'Ils annoncent au flair et se trompent.' },
  { id: 'intermediaire', name: 'Intermédiaire', text: 'Ils pèsent leur main et économisent leurs atouts.' },
  { id: 'difficile', name: 'Difficile', text: 'Ils retiennent chaque carte jouée et calculent.' },
];
export const MODES: { id: RoundMode; name: string }[] = [{ id: 'montee', name: 'Montée' }, { id: 'aller-retour', name: 'Aller-retour' }];
const FRONTS: { id: ForeheadMode; name: string }[] = [
  { id: 'toujours', name: 'Chaque donne à 1' }, { id: 'premiere', name: 'Première donne uniquement' }, { id: 'desactivee', name: 'Désactivée' },
];

export const dot = (c: CastMember, i: number): HTMLElement => h('span.dot.large', { style: `--a:${c.outfits[i]!.swatch[0]};--b:${c.outfits[i]!.swatch[1]}` });

export function sequenceText(max: number, mode: RoundMode): string {
  const seq = roundSequence(max, mode);
  const f = (a: number[]) => (a.length <= 5 ? a.join(', ') : `${a.slice(0, 3).join(', ')}, …, ${a.at(-1)}`);
  if (mode === 'montee' || max === 1) return f(seq);
  return `${f(seq.slice(0, max))}, puis ${max > 5 ? `${max - 1}, …, 2, 1` : seq.slice(max).join(', ')}`;
}

const choice = <T extends string | number>(label: string, list: readonly { id: T; name: string; off?: boolean }[], value: T, set: (v: T) => void) =>
  h('fieldset', null, h('legend', null, label), h('div.seg', { role: 'radiogroup', 'aria-label': label }, list.map((o) =>
    h('button', { role: 'radio', 'aria-checked': String(o.id === value), disabled: o.off, onclick: () => set(o.id) }, o.name))));

/** Personnage, tenue et gestes : les mêmes seul ou entre amis. */
export function characterFields(s: { avatar: string; outfit: number }, set: (p: { avatar?: string; outfit: number }) => void, emote: (e: Emote) => void): HTMLElement[] {
  const who = PLAYABLE.find((c) => c.id === s.avatar) ?? PLAYABLE[0]!;
  return [
    h('div.who', null, h('h2', null, who.name), h('p.epithet', null, who.title), h('p.blurb', null, who.blurb)),
    h('fieldset', null, h('legend.sr', null, 'Personnage'), h('div.faces', { role: 'radiogroup', 'aria-label': 'Personnage' }, PLAYABLE.map((c) =>
      h('button.person', { role: 'radio', 'aria-checked': String(c.id === s.avatar), onclick: () => set({ avatar: c.id, outfit: c.id === s.avatar ? s.outfit : c.outfit }) },
        dot(c, c.outfit), c.name)))),
    h('fieldset', null, h('legend', null, 'Tenue'), h('div.wardrobe', { role: 'radiogroup', 'aria-label': 'Tenue' }, who.outfits.map((o, i) =>
      h('button.person', { role: 'radio', 'aria-checked': String(i === s.outfit), onclick: () => set({ outfit: i }) },
        dot(who, i), h('span', null, o.name, h('small', null, COLLECTIONS[i])))))),
    h('fieldset', null, h('legend', null, 'Essayer un geste'), h('div.gestures', null, [...emotesOf(who)].reverse().map((e) =>
      h('button.gesture', { title: e.label, 'aria-label': e.label, onclick: () => emote(e.kind) }, h('span', { 'aria-hidden': 'true' }, e.glyph))))),
    h('p.note', null, 'Glisse sur le personnage pour le faire tourner.'),
  ];
}

/** Lieu, tapis et règles. `least` : nombre d'amis déjà assis, en dessous duquel on ne peut pas descendre. */
export function tableFields(s: TableOptions, change: (p: Partial<TableOptions>, what: 'table' | 'rules') => void, least = 0): HTMLElement[] {
  const limit = maxHandSize(s.players), max = Math.min(limit, s.maxHand ?? limit);
  return [
    h('fieldset', null, h('legend', null, 'Lieu'), h('div.places', { role: 'radiogroup', 'aria-label': 'Lieu' }, PLACES.map((p) =>
      h('button.person', { role: 'radio', 'aria-checked': String(p.id === s.place), onclick: () => change({ place: p.id }, 'table') }, h('span', null, p.name, h('small', null, p.text)))))),
    h('fieldset', null, h('legend', null, 'Tapis'), h('div.people', { role: 'radiogroup', 'aria-label': 'Tapis' }, FELTS.map((f) =>
      h('button.person', { role: 'radio', 'aria-checked': String(f.id === s.felt), onclick: () => change({ felt: f.id }, 'table') },
        h('span.dot.large', { style: `--a:${f.swatch};--b:${f.swatch}` }), f.name)))),
    choice('Joueurs autour de la table', [3, 4, 5, 6].map((n) => ({ id: n, name: String(n), off: n < least })), s.players,
      (n) => change({ players: n, maxHand: s.maxHand === null ? null : Math.min(s.maxHand, maxHandSize(n)) }, 'rules')),
    choice('Niveau des bots', LEVELS, s.level, (level) => change({ level }, 'rules')),
    h('p.note', null, LEVELS.find((l) => l.id === s.level)!.text),
    h('fieldset', null, h('legend', null, 'Cartes à la plus grande donne'),
      h('div.stepper', null,
        h('button.num', { disabled: max <= 1, 'aria-label': 'Moins', onclick: () => change({ maxHand: max - 1 }, 'rules') }, '−'),
        h('output', { 'aria-live': 'polite' }, max),
        h('button.num', { disabled: max >= limit, 'aria-label': 'Plus', onclick: () => change({ maxHand: max + 1 >= limit ? null : max + 1 }, 'rules') }, '+'),
        h('span.note', null, `Limite à ${s.players} joueurs : ${limit}`))),
    choice('Déroulé', MODES, s.mode, (mode) => change({ mode }, 'rules')),
    choice('Carte sur le front', FRONTS, s.forehead, (forehead) => change({ forehead }, 'rules')),
    tableSummary(s),
  ];
}
export function tableSummary(s: TableOptions): HTMLElement {
  const max = Math.min(maxHandSize(s.players), s.maxHand ?? 99), seq = roundSequence(max, s.mode);
  return h('p.summary', null, h('b', null, plural(seq.length, 'donne')), ` · ${plural(seq.reduce((a, b) => a + b, 0), 'pli')}`, h('br'), `Cartes par joueur : ${sequenceText(max, s.mode)}.`,
    seq.some((n) => n * s.players === 52) && [h('br'), `La donne à ${52 / s.players} cartes épuise le paquet : l’atout s’y choisit aux enchères.`]);
}
export const tabBar = <T extends string>(tabs: readonly (readonly [T, string])[], current: T, pick: (t: T) => void): HTMLElement => h('div.tabs', { role: 'tablist' }, tabs.map(([id, name]) =>
  h('button', { role: 'tab', 'aria-selected': String(current === id), onclick: () => pick(id) }, name)));

export function setupScreen(initial: Setup, on: SetupActions): HTMLElement {
  const s: Setup = { ...initial };
  const root = h('section.setup', { 'aria-label': 'Préparer la partie' });
  let tab: 'moi' | 'partie' = 'moi';
  const change = (patch: Partial<Setup>, what: 'avatar' | 'table' | 'rules') => {
    Object.assign(s, patch);
    on.ui();
    on.change({ ...s }, what);
    draw();
  };
  const draw = () => {
    const keep = root.querySelector('.scroll')?.scrollTop ?? 0;
    fill(root,
      h('header', null, h('button.round', { 'aria-label': 'Retour', onclick: on.back }, icon('close')),
        tabBar([['moi', 'Ton personnage'], ['partie', 'La table']], tab, (t) => { tab = t; on.ui(); draw(); })),
      h('div.scroll', null, tab === 'moi' ? characterFields(s, (p) => change(p, 'avatar'), on.emote) : tableFields(s, change)),
      h('footer', null, h('button.primary', { onclick: on.walk }, placeOf(s.place).enter), h('button.ghost', { onclick: on.sit }, 'S’asseoir directement')));
    root.querySelector('.scroll')!.scrollTop = keep;
  };
  draw();
  return root;
}

// ————————————————————————————————————————————— Fenêtres

export function openDialog(title: string, body: HTMLElement[], opts: { wide?: boolean; onclose?: () => void } = {}): HTMLDialogElement {
  const d = h('dialog.sheet', { 'aria-label': title, class: opts.wide ? 'wide' : '' }) as HTMLDialogElement;
  const close = () => d.close();
  append(d, [h('div.sheet-in', null, h('header', null, h('h2', null, title), h('button.round', { 'aria-label': 'Fermer', onclick: close }, icon('close'))), h('div.scroll', { tabindex: '0' }, ...body))]);
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.addEventListener('close', () => {
    d.remove();
    opts.onclose?.();
  });
  document.body.appendChild(d);
  d.showModal();
  return d;
}

export function rulesDialog(): void {
  const row = (a: number, r: number, p: string) => h('tr', null, h('td', null, a), h('td', null, r), h('td', { class: p.startsWith('+') ? 'plus' : 'minus' }, p));
  openDialog('Règles de la maison', [h('div.prose', null,
    h('p.lead', null, 'Avant chaque donne, tu annonces le nombre exact de plis que tu vas remporter. Ni plus, ni moins.'),
    h('h3', null, 'Les cartes'),
    h('p', null, '52 cartes, de 2 (la plus faible) à valet, dame, roi et as (la plus forte). La carte retournée au centre donne l’', h('b', null, 'atout'), ' : cette couleur bat toutes les autres.'),
    h('h3', null, 'Annoncer'),
    h('p', null, 'Le voisin de gauche du donneur parle en premier. Le dernier à parler n’a pas le droit de faire tomber le total des annonces sur le nombre de cartes : il y a toujours au moins un perdant.'),
    h('p', null, 'Ton annonce se fait avec les jetons numérotés posés sur le tapis. Devant chaque joueur, un compteur montre les plis faits et les plis annoncés : vert quand le compte est bon, rouge quand il est dépassé.'),
    h('h3', null, 'Jouer un pli'),
    h('ul', null,
      h('li', null, 'La première carte fixe la couleur demandée. Il faut la fournir si tu en as.'),
      h('li', null, 'Sinon, joue ce que tu veux : couper n’est jamais obligatoire.'),
      h('li', null, 'Le plus fort atout gagne, sinon la plus forte carte de la couleur demandée. Le gagnant entame le pli suivant.')),
    h('h3', null, 'La carte sur le front'),
    h('p', null, 'Quand la donne ne comporte qu’une carte, chacun la porte au front sans la regarder. Tu vois celles des autres, jamais la tienne. Observe, annonce 0 ou 1, puis découvre ta carte en la posant.'),
    h('h3', null, 'Quand tout le paquet est distribué'),
    h('p', null, 'Il ne reste rien à retourner : l’atout se choisit aux enchères, en un seul tour. Il faut toujours proposer plus de plis que le meilleur contrat, quelle que soit la couleur. Le gagnant impose l’atout, son nombre devient son annonce, et il entame. Les autres annoncent ensuite normalement.'),
    h('h3', null, 'Les points'),
    h('p', null, 'Annonce tenue : 5 points par pli annoncé (5 points aussi pour un zéro réussi). Annonce manquée : 5 points de moins par pli d’écart.'),
    h('table.grid', null, h('thead', null, h('tr', null, h('th', null, 'Annonce'), h('th', null, 'Réalisé'), h('th', null, 'Points'))),
      h('tbody', null, row(0, 0, '+5'), row(1, 1, '+5'), row(2, 2, '+10'), row(3, 3, '+15'), row(3, 4, '−5'), row(3, 1, '−10'), row(0, 2, '−10'), row(8, 8, '+40'))),
    h('h3', null, 'Les commandes'),
    h('p', null, 'Glisse pour tourner la tête. Touche une carte pour la choisir, une autre pour changer d’avis, puis « Jouer » pour la poser. Touche un joueur pour le regarder de près.'),
    h('p', null, 'Au clavier : F ta main, T la table, C recentrer, G les émotes, J le carnet, Échap le menu. Les flèches choisissent une carte ou un jeton, Entrée valide.'),
    h('p.note', null, `De ${HOUSE_RULES.minPlayers} à ${HOUSE_RULES.maxPlayers} joueurs, chacun pour soi, sans argent.`))]);
}

export function settingsDialog(s: Settings, on: (s: Settings) => void, extra: { resetHelp(): void; server: { value: string; site: boolean; set(v: string): string } }): void {
  const cur = { ...s };
  const set = (p: Partial<Settings>) => {
    Object.assign(cur, p);
    on({ ...cur });
  };
  const slider = (label: string, key: 'effects' | 'voices' | 'ambience' | 'music') => h('label.line', null, h('span', null, label),
    h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(cur[key]), oninput: (e: Event) => set({ [key]: Number((e.target as HTMLInputElement).value) }) }));
  const toggle = (label: string, note: string, key: 'muted' | 'fast' | 'motion' | 'hints' | 'shadows' | 'bloom') => h('label.line', null, h('span', null, label, h('small', null, note)),
    h('input.switch', { type: 'checkbox', role: 'switch', checked: cur[key], onchange: (e: Event) => set({ [key]: (e.target as HTMLInputElement).checked }) }));
  const quality = h('select', { 'aria-label': 'Qualité d’image', onchange: (e: Event) => set({ quality: (e.target as HTMLSelectElement).value as Settings['quality'] }) },
    ([['auto', 'Automatique'], ['basse', 'Basse'], ['moyenne', 'Moyenne'], ['haute', 'Haute']] as const).map(([v, n]) => h('option', { value: v, selected: v === cur.quality }, n)));
  openDialog('Réglages', [
    h('h3', null, 'Son'),
    slider('Cartes, jetons et chaises', 'effects'), slider('Voix et gestes', 'voices'), slider('Ambiance de la salle', 'ambience'), slider('Musique', 'music'),
    toggle('Mode silencieux', 'Coupe tout le son', 'muted'),
    h('h3', null, 'Jeu'),
    toggle('Vitesse rapide', 'Distribution et plis accélérés', 'fast'),
    toggle('Mouvements de caméra', 'Respiration et légers balancements', 'motion'),
    toggle('Conseils de première partie', 'Explications au fil du jeu', 'hints'),
    h('h3', null, 'Image'),
    h('label.line', null, h('span', null, 'Qualité d’image', h('small', null, 'Automatique s’adapte à ton appareil')), quality),
    toggle('Ombres', 'Sous les cartes, les mains et les fauteuils', 'shadows'),
    toggle('Halo des lampes', 'En qualité moyenne ou haute', 'bloom'),
    h('h3', null, 'Parties entre amis'),
    serverField(extra.server),
    h('button.ghost', { onclick: (e: Event) => { extra.resetHelp(); (e.target as HTMLElement).textContent = 'Conseils réinitialisés'; } }, 'Revoir les conseils'),
  ]);
}

function serverField(o: { value: string; site: boolean; set(v: string): string }): HTMLElement {
  const said = h('small', { role: 'status' }, o.site ? 'Laisse vide pour utiliser le serveur du site.' : 'Demande-la à la personne qui héberge vos parties.');
  const input = h('input.field', { type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'wss://parties.exemple.fr', value: o.value,
    onchange: () => { said.textContent = o.set((input as HTMLInputElement).value); } });
  return h('label.stack', null, h('span', null, 'Adresse du serveur'), input, said);
}

export function pauseDialog(on: { muted: boolean; fast: boolean; sound(): void; speed(): void; rules(): void; settings(): void; notebook: (() => void) | null; quit(): void; online?: boolean }): void {
  const go = (f: () => void) => () => {
    d.close();
    f();
  };
  const flip = (label: string, state: boolean, f: () => void) => {
    const b: HTMLElement = h('button.ghost.flip', { 'aria-pressed': String(state), onclick: () => { f(); b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); } }, label);
    return b;
  };
  const d = openDialog('Pause', [h('div.stack', null,
    h('div.flips', null, flip('Muet', on.muted, on.sound), flip('Vitesse rapide', on.fast, on.speed)),
    h('button.primary', { onclick: () => d.close() }, 'Continuer'), on.notebook && h('button.ghost', { onclick: go(on.notebook) }, 'Carnet de jeu'),
    h('button.ghost', { onclick: go(on.rules) }, 'Règles'), h('button.ghost', { onclick: go(on.settings) }, 'Réglages'),
    h('button.ghost', { onclick: go(on.quit) }, on.notebook ? 'Quitter la table' : 'Retour au menu'), (on.online || on.notebook) && h('p.note', null, on.online ? 'La table continue sans toi : un bot reprendra ta place.' : 'La partie est enregistrée après chaque action : tu la retrouveras au menu.'))]);
}

/** Historique public : enchères, annonces, plis et donnes passées. */
export function notebookDialog(v: SeatView): void {
  const name = (i: number) => v.players[i]!.name;
  const order = v.players.map((_, k) => (v.firstBidder + k) % v.players.length);
  openDialog('Carnet de jeu', [
    h('h3', null, `Donne ${v.dealIndex + 1} · ${plural(v.size, 'carte')}`),
    v.trump !== null && h('p', null, 'Atout ', suitMark(v.trump), ` ${SUIT_NAME[v.trump]}`),
    v.auction && v.auction.entries.length > 0 && h('p', null, 'Enchères : ', v.auction.entries.map((e, i) => [i ? ', ' : '', `${name(e.seat)} `, e.proposal ? [`${e.proposal.count} `, suitMark(e.proposal.suit)] : 'passe'])),
    h('p', null, 'Annonces : ', order.map((i, k) => [k ? ', ' : '', `${name(i)} `, h('b', null, v.bids[i] ?? '…')])),
    ...(v.tricks.length ? [h('ol.tricks', null, v.tricks.map((t) => h('li', null, h('span.who', null, name(t.winner)), h('span.row', null, t.cards.map((c) => miniCard(c.card, c.seat === t.winner ? 'won' : ''))))))] : [h('p.note', null, 'Aucun pli ramassé pour l’instant.')]),
    h('h3', null, 'Donnes précédentes'),
    v.history.length ? historyTable(v) : h('p.note', null, 'Les scores s’inscriront ici à la fin de la première donne.'),
  ].filter((x): x is HTMLElement => !!x), { wide: true });
}

function historyTable(v: SeatView): HTMLElement {
  return h('div.xscroll', null, h('table.grid', null,
    h('thead', null, h('tr', null, h('th', null, 'Donne'), v.players.map((p) => h('th', null, p.name)))),
    h('tbody', null, v.history.map((d) => h('tr', null, h('th', null, `${d.dealIndex + 1} · ${d.size} c. `, d.trump !== null && suitMark(d.trump)),
      d.bids.map((b, i) => h('td', null, `${d.won[i]}/${b} `, h('b', { class: d.deltas[i]! > 0 ? 'plus' : 'minus' }, signed(d.deltas[i]!)))))),
    h('tr.total', null, h('th', null, 'Total'), v.scores.map((s) => h('td', null, minus(s)))))));
}

// ————————————————————————————————————————————— Scores

export function scoreScreen(v: SeatView, next: () => void): HTMLElement {
  const r = v.history.at(-1)!;
  const last = r.dealIndex + 1 >= v.sequence.length;
  const ok = r.bids[0] === r.won[0];
  const order = v.players.map((_, i) => i).sort((a, b) => r.totals[b]! - r.totals[a]!);
  const rank = (i: number) => 1 + r.totals.filter((t) => t > r.totals[i]!).length;
  const calc = r.bids[0] === r.won[0]
    ? r.bids[0]! < 2 ? `Annonce de ${r.bids[0]} tenue : 5 points.` : `5 × ${r.bids[0]} = ${5 * r.bids[0]!} points.`
    : `${plural(Math.abs(r.won[0]! - r.bids[0]!), 'pli')} d’écart × 5 = ${5 * Math.abs(r.won[0]! - r.bids[0]!)} points perdus.`;
  return h('section.board', { role: 'dialog', 'aria-label': 'Scores de la donne' },
    h('header', null, h('p.over', null, `Donne ${r.dealIndex + 1} sur ${v.sequence.length} · ${plural(r.size, 'carte')}`),
      h('h2', null, ok ? 'Annonce tenue' : 'Annonce manquée'), h('p.calc', null, calc)),
    h('div.scroll', null, h('table.grid.scores', null,
      h('thead', null, h('tr', null, ['', 'Joueur', 'Annonce', 'Réalisé', 'Écart', 'Points', 'Total'].map((t) => h('th', null, t)))),
      h('tbody', null, order.map((i, k) => {
        const gap = r.won[i]! - r.bids[i]!;
        return h('tr', { class: i === 0 ? 'me' : '', style: `--i:${k}` }, h('td.rank', null, rank(i)), h('td.name', null, v.players[i]!.name), h('td', null, r.bids[i]), h('td', null, r.won[i]),
          h('td', null, gap === 0 ? '=' : signed(gap)), h('td', { class: r.deltas[i]! > 0 ? 'plus' : 'minus' }, signed(r.deltas[i]!)), h('td.sum', null, minus(r.totals[i]!)));
      })))),
    h('footer', null, h('button.primary', { onclick: next, autofocus: true }, last ? 'Voir le classement' : `Donne suivante · ${plural(v.sequence[r.dealIndex + 1]!, 'carte')}`)));
}

export interface FinalActions {
  /** Absent quand la revanche dépend de l'hôte : `note` l'explique alors. */
  rematch: (() => void) | null;
  /** Retour à la salle d'attente, entre amis. */
  lobby?: () => void;
  home(): void;
  notebook(): void;
  note?: string;
}
export function finalScreen(v: SeatView, on: FinalActions): HTMLElement {
  const win = winnersOf(v.scores);
  const order = v.players.map((_, i) => i).sort((a, b) => v.scores[b]! - v.scores[a]!);
  const kept = (i: number) => v.history.filter((d) => d.bids[i] === d.won[i]).length;
  const names = win.map((i) => v.players[i]!.name);
  const title = win.includes(0) ? (win.length > 1 ? 'Victoire partagée' : 'Tu remportes la partie') : win.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)} à égalité` : `${names[0]} remporte la partie`;
  return h('section.board.final', { role: 'dialog', 'aria-label': 'Classement final' },
    h('header', null, sun(), h('h2', null, title), h('p.calc', null, `Après ${plural(v.sequence.length, 'donne')}`)),
    h('div.scroll', null, h('ol.podium', null, order.map((i, k) => h('li', { class: `${win.includes(i) ? 'win' : ''} ${i === 0 ? 'me' : ''}`, style: `--i:${k}` },
      h('span.rank', null, 1 + v.scores.filter((s) => s > v.scores[i]!).length), h('span.name', null, v.players[i]!.name),
      h('span.note', null, `${plural(kept(i), 'annonce tenue', 'annonces tenues')} sur ${v.sequence.length}`), h('span.sum', null, minus(v.scores[i]!)))))),
    on.note && h('p.calc', { role: 'status' }, on.note),
    h('footer', null, on.rematch && h('button.primary', { onclick: on.rematch, autofocus: true }, 'Revanche'), on.lobby && h('button.ghost', { onclick: on.lobby }, 'Changer la table'),
      h('button.ghost', { onclick: on.home }, on.note !== undefined || on.lobby ? 'Quitter' : 'Retour au salon'), h('button.ghost', { onclick: on.notebook }, 'Carnet')));
}
