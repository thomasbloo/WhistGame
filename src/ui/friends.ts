import { CODE_LENGTH, NAME_MAX, type Look, type RoomInfo, type TableOptions } from '../net/protocol';
import { castById } from '../scene/characters/cast';
import type { Emote } from '../scene/characters/emotes';
import { fill, h, icon } from './dom';
import { LEVELS, characterFields, dot, tabBar, tableFields, tableSummary } from './screens';
import { placeOf } from '../app/store';

const nameInput = (value: string, on: (v: string) => void): HTMLElement => h('input.field', {
  type: 'text', maxlength: String(NAME_MAX), autocomplete: 'nickname', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Ton pseudonyme', value,
  'aria-label': 'Ton pseudonyme', oninput: (e: Event) => on((e.target as HTMLInputElement).value),
});

export interface EntryActions {
  ui(): void;
  back(): void;
  create(name: string): void;
  join(name: string, code: string): void;
}
export interface EntryScreen {
  root: HTMLElement;
  /** `busy` : une connexion est en cours, les boutons attendent. */
  say(text: string, busy?: boolean): void;
}

/** Première étape : un pseudonyme, puis créer une table ou en rejoindre une. */
export function entryScreen(o: { name: string; code: string }, on: EntryActions): EntryScreen {
  let name = o.name, code = o.code;
  const said = h('p.say', { role: 'status' });
  const need = (f: () => void) => () => {
    on.ui();
    if (!name.trim()) {
      say('Choisis d’abord un pseudonyme.');
      root.querySelector<HTMLInputElement>('input')!.focus();
    } else f();
  };
  const join = need(() => (code.replace(/[\s-]/g, '').length === CODE_LENGTH ? on.join(name, code) : say(`Le code compte ${CODE_LENGTH} lettres ou chiffres.`)));
  const create = h('button', { class: o.code ? 'ghost' : 'primary', onclick: need(() => on.create(name)) }, 'Créer une table');
  const enter = h('button', { class: o.code ? 'primary' : 'ghost', onclick: join }, 'Rejoindre');
  const say = (text: string, busy = false) => {
    said.textContent = text;
    for (const b of [create, enter]) (b as HTMLButtonElement).disabled = busy;
  };
  const joining = h('fieldset', null, h('legend', null, o.code ? 'Cette table t’attend' : 'Rejoindre une table'), h('div.join', null,
    h('input.field.code', { type: 'text', maxlength: '8', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', placeholder: 'Code', 'aria-label': 'Code de la table', value: o.code,
      oninput: (e: Event) => { code = (e.target as HTMLInputElement).value; }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') join(); } }), enter));
  const creating = h('fieldset', null, h('legend', null, o.code ? 'Ou ouvrir ta propre table' : 'Inviter tes amis'),
    !o.code && h('p.note', null, 'Tu reçois un lien à leur envoyer. Les bots complètent la table.'), h('div.stack', null, create));
  const root = h('section.setup.entry', { 'aria-label': 'Jouer entre amis' },
    h('header', null, h('button.round', { 'aria-label': 'Retour', onclick: on.back }, icon('close')), h('h2', null, 'Entre amis')),
    h('div.scroll', null, h('fieldset', null, h('legend', null, 'Ton pseudonyme'), nameInput(name, (v) => { name = v; })), o.code ? [joining, creating] : [creating, joining], said));
  return { root, say };
}

export interface LobbyActions {
  ui(): void;
  leave(): void;
  profile(name: string, look: Look): void;
  seat(i: number): void;
  ready(v: boolean): void;
  options(o: TableOptions): void;
  launch(): void;
  emote(e: Emote): void;
  /** Lien d'invitation : partage natif s'il existe, sinon copie. Rend la phrase à afficher. */
  invite(): Promise<string>;
}
export interface LobbyScreen {
  root: HTMLElement;
  update(r: RoomInfo): void;
  say(text: string): void;
}

/** Salle d'attente : qui est là, son personnage, et la table que règle l'hôte. */
export function lobbyScreen(first: RoomInfo, on: LobbyActions): LobbyScreen {
  let room = first, tab: 'amis' | 'moi' | 'table' = 'amis', message = '', timer = 0, naming = 0;
  const root = h('section.setup.lobby', { 'aria-label': 'Salle d’attente' });
  const me = () => room.seats[room.you]!;
  /** Montre tout de suite un choix que le serveur va confirmer. */
  const expect = (p: Partial<RoomInfo['seats'][number]>, options = room.options) => {
    room = { ...room, options, seats: room.seats.map((s, i) => (i === room.you ? { ...s, ...p } : s)) };
    draw();
  };

  const seatRow = (i: number): HTMLElement => {
    const s = room.seats[i]!, who = castById(s.look.id), mine = i === room.you;
    const state = s.who === 'bot' ? `Bot ${LEVELS.find((l) => l.id === room.options.level)!.name.toLowerCase()}` : s.who === 'absent' ? 'Connexion perdue…' : s.host ? 'Hôte' : s.ready ? 'Prêt' : 'Se prépare';
    return h('li', { class: `${mine ? 'me' : ''} ${s.who} ${s.ready || s.host ? 'set' : ''}` }, h('span.chairno', { 'aria-hidden': 'true' }, i + 1), dot(who, who.outfits[s.look.outfit] ? s.look.outfit : 0),
      h('span.name', null, s.name, mine && s.name !== 'Toi' && h('small', null, ' (toi)'), h('small.state', null, state)),
      s.who === 'bot' && h('button.ghost.small', { 'aria-label': `Prendre la chaise ${i + 1}`, onclick: () => { on.ui(); on.seat(i); } }, icon('chair'), 'Ici'));
  };
  const friends = (): (HTMLElement | false)[] => [
    h('div.invite', null, h('div', null, h('span.note', null, 'Code de la table'), h('strong.code', null, room.code)),
      h('button.primary', { onclick: () => { on.ui(); void on.invite().then((t) => t && say(t)); } }, 'Inviter')),
    h('ol.seats', null, room.seats.map((_, i) => seatRow(i))),
    h('p.note', null, `${placeOf(room.options.place).name}. On joue dans l’ordre des chaises.`),
  ];
  const table = (): HTMLElement[] => (me().host
    ? tableFields(room.options, (p) => { on.ui(); const o = { ...room.options, ...p }; on.options(o); if (o.players === room.options.players) expect({}, o); }, room.seats.filter((s) => s.who !== 'bot').length)
    : [h('p', null, `L’hôte, ${room.seats.find((s) => s.host)?.name ?? '…'}, choisit la table.`),
      h('p', null, h('b', null, placeOf(room.options.place).name), `, ${room.options.players} joueurs, bots ${LEVELS.find((l) => l.id === room.options.level)!.name.toLowerCase()}.`), tableSummary(room.options)]);
  const look = (): Look => me().look;
  const self = (): HTMLElement[] => [
    h('fieldset', null, h('legend', null, 'Ton pseudonyme'), nameInput(me().name, (v) => {
      window.clearTimeout(naming);
      naming = window.setTimeout(() => { if (v.trim()) on.profile(v, look()); }, 600);
    })),
    ...characterFields({ avatar: look().id, outfit: look().outfit }, (p) => { on.ui(); const l = { id: p.avatar ?? look().id, outfit: p.outfit }; on.profile(me().name, l); expect({ look: l }); }, on.emote),
  ];
  const footer = (): HTMLElement => {
    const late = room.seats.filter((s, i) => i !== room.you && s.who !== 'bot' && !s.ready);
    if (!me().host) {
      return h('footer', null, h('button', { class: me().ready ? 'ghost' : 'primary', 'aria-pressed': String(me().ready), onclick: () => { on.ui(); on.ready(!me().ready); expect({ ready: !me().ready }); } }, me().ready ? 'Prêt ! Attendre encore' : 'Je suis prêt'));
    }
    return h('footer', null, h('button.primary', { disabled: late.length > 0, onclick: () => { on.ui(); on.launch(); } },
      late.length ? `On attend ${late.map((s) => s.name).join(' et ')}` : room.seats.some((s, i) => i !== room.you && s.who === 'humain') ? 'Lancer la partie' : 'Lancer avec les bots'));
  };

  const draw = () => {
    const old = root.querySelector('.scroll'), keep = old?.scrollTop ?? 0;
    const typing = document.activeElement instanceof HTMLInputElement && root.contains(document.activeElement) ? document.activeElement : null;
    // Un ami arrive pendant la saisie du pseudonyme : le champ garde le curseur et le texte.
    const at = typing ? { value: typing.value, pos: typing.selectionStart } : null;
    fill(root,
      h('header', null, h('button.round', { 'aria-label': 'Quitter la table', onclick: on.leave }, icon('close')),
        tabBar([['amis', 'Les joueurs'], ['moi', 'Toi'], ['table', 'La table']], tab, (t) => { tab = t; on.ui(); draw(); })),
      h('div.scroll', null, tab === 'amis' ? friends() : tab === 'moi' ? self() : table()),
      message ? h('p.say', { role: 'status' }, message) : false, footer());
    root.querySelector('.scroll')!.scrollTop = keep;
    const input = at && root.querySelector<HTMLInputElement>('input.field');
    if (input) {
      input.value = at.value;
      input.focus({ preventScroll: true });
      input.setSelectionRange(at.pos, at.pos);
    }
  };
  const say = (text: string) => {
    message = text;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { message = ''; draw(); }, 5000);
    draw();
  };
  draw();
  return { root, say, update: (r) => { room = r; draw(); } };
}
