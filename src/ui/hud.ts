import { SUIT_NAME, SUITS, SUIT_SYMBOL, cardLabel, cardName, sortHand, suitOf, type Card, type Suit } from '../engine/cards';
import type { Action } from '../engine/game';
import { trickWinner } from '../engine/rules';
import type { SeatView } from '../engine/view';
import type { CastMember } from '../scene/characters/cast';
import type { Emote } from '../scene/characters/character';
import type { RackItem } from '../scene/props';
import { append, bigCard, fill, h, icon, miniCard, plural, suitMark, type Icon } from './dom';

export interface HudActions {
  act(a: Action): void;
  select(card: Card | null): void;
  stance(s: 'hand' | 'table'): void;
  recenter(): void;
  emote(e: Emote): void;
  zoom(seat: number): void;
  menu(): void;
  notebook(): void;
  toggleSpeed(): void;
  toggleSound(): void;
  sit(far?: boolean): void;
  /** Jetons à présenter sur le tapis, ou null pour les ranger. */
  rack(groups: RackItem[][] | null): void;
  pick(selected: string[], hovered: string | null): void;
  ui(): void;
}

export const EMOTES: { kind: Emote; label: string; glyph: string }[] = [
  { kind: 'saluer', label: 'Saluer', glyph: '👋' },
  { kind: 'applaudir', label: 'Applaudir', glyph: '👏' },
  { kind: 'hausser', label: 'Hausser les épaules', glyph: '🤷' },
  { kind: 'pouce', label: 'Bien joué', glyph: '👍' },
  { kind: 'rire', label: 'Rire', glyph: '😂' },
  { kind: 'oeil', label: 'Je t’ai à l’œil', glyph: '👀' },
  { kind: 'chut', label: 'Chut', glyph: '🤫' },
  { kind: 'bailler', label: 'Bâiller', glyph: '🥱' },
  { kind: 'danser', label: 'Danser', glyph: '🕺' },
];
const SIGNATURE_GLYPH: Partial<Record<Emote, string>> = { biceps: '💪', sourcil: '🤨', moustache: '🥸', clin: '😉', lunettes: '😎' };
/** Gestes d'un personnage : ceux de tout le monde, puis le sien. */
export const emotesOf = (m: CastMember | undefined): typeof EMOTES => (m?.signature
  ? [...EMOTES, { kind: m.signature.emote, label: m.signature.label, glyph: SIGNATURE_GLYPH[m.signature.emote] ?? '✨' }] : EMOTES);
export const EMOTE_COOLDOWN = 3.5;

const bidText = (won: number, bid: number | null): string => (bid === null ? 'pas encore annoncé' : `${plural(won, 'pli')} sur ${bid} annoncé${bid > 1 ? 's' : ''}`);

/** Interface de jeu posée au-dessus de la scène ; elle ne lit que la vue du joueur. */
export class Hud {
  readonly root = h('div.hud');
  readonly joystick = h('div.joystick', { 'aria-hidden': 'true' }, h('div.stick'));
  private readonly status = h('div.status.plate');
  private readonly ribbon = h('div.ribbon', { role: 'status', 'aria-live': 'polite' });
  private readonly plates = h('div.plates');
  private readonly mine = h('div.mine.plate');
  private readonly panel = h('div.panel');
  private readonly tools = h('div.tools');
  private readonly chips = h('div.chips', { role: 'group' });
  private chipButtons = new Map<string, HTMLButtonElement>();
  private readonly chipAt = new Map<string, { x: number; y: number; w: number }>();
  private rackKey = '';
  private picked: string[] = [];
  private onConfirm: (() => void) | null = null;
  private readonly corner = h('div.corner');
  private readonly wheel = h('div.wheel', { role: 'menu', 'aria-label': 'Émotes' });
  private readonly handList = h('div.sr', { role: 'group', 'aria-label': 'Ta main' });
  private readonly last = h('div.last.plate');
  private readonly walk = h('div.walk');
  private readonly peek = h('button.peek', { type: 'button', // Au doigt, le toucher qui ouvre la carte produit ensuite un clic sur elle, parfois tardif :
    // seul un toucher commencé sur la carte (ou le clavier) la referme.
    onpointerdown: () => { this.peekArmed = true; },
    onclick: (e: MouseEvent) => { if (this.peekArmed || e.detail === 0) this.showTrump(false); } });
  private peekArmed = false;
  private seats: HTMLElement[] = [];
  private lost: boolean[] = [];
  private widths: (number | null)[] = [];
  private toolsTop = Infinity;
  private view: SeatView | null = null;
  private settled = false;
  private revealed = true;
  private selected: Card | null = null;
  private ribbonTimer = 0;
  private emoteReady = 0;
  private toolButtons: Partial<Record<Icon, HTMLElement>> = {};

  constructor(private readonly on: HudActions) {
    append(this.root, [this.plates, this.chips, this.status, this.corner, this.ribbon, this.mine, this.panel, this.tools, this.wheel, this.last, this.walk, this.joystick, this.handList, this.peek]);
    this.wheel.hidden = this.last.hidden = this.peek.hidden = true;
    const corner = (i: Icon, label: string, f: () => void) => {
      const b = h('button.round', { 'aria-label': label, title: label, onclick: () => { on.ui(); f(); } }, icon(i));
      this.toolButtons[i] = b;
      return b;
    };
    append(this.corner, [corner('sound', 'Son', on.toggleSound), corner('fast', 'Vitesse rapide', on.toggleSpeed), corner('book', 'Carnet de jeu', on.notebook), corner('menu', 'Menu', on.menu)]);
    this.toolButtons.book!.classList.add('needs-table');
    this.toolButtons.fast!.classList.add('needs-table');
    // Petit écran : ces trois réglages passent dans le menu Pause.
    for (const i of ['sound', 'fast', 'book'] as const) this.toolButtons[i]!.classList.add('roomy');
    const tool = (i: Icon, label: string, key: string, f: () => void) => {
      const b = h('button.tool', { title: `${label} (${key})`, onclick: () => { on.ui(); f(); } }, icon(i), h('span', null, label));
      this.toolButtons[i] = b;
      return b;
    };
    append(this.tools, [
      tool('hand', 'Main', 'F', () => on.stance('hand')), tool('table', 'Table', 'T', () => on.stance('table')),
      tool('center', 'Centrer', 'C', on.recenter), tool('smile', 'Émotes', 'G', () => this.toggleWheel()),
    ]);
    this.setEmotes(undefined);
    this.mode('off');
  }

  /** Compose la roue d'émotes du personnage incarné. */
  setEmotes(who: CastMember | undefined): void {
    const list = emotesOf(who);
    fill(this.wheel);
    list.forEach((e, i) => {
      const a = -Math.PI / 2 + (i / list.length) * Math.PI * 2;
      this.wheel.appendChild(h('button.emote', {
        role: 'menuitem', style: `--x:${Math.cos(a).toFixed(3)};--y:${Math.sin(a).toFixed(3)}`, onclick: () => this.fireEmote(e.kind),
      }, h('span.glyph', { 'aria-hidden': 'true' }, e.glyph), h('span', null, e.label)));
    });
    this.wheel.appendChild(h('button.hub', { 'aria-label': 'Fermer', onclick: () => this.toggleWheel(false) }, icon('close')));
  }

  mode(m: 'off' | 'walk' | 'table'): void {
    this.root.dataset.mode = m;
    this.toggleWheel(false);
    this.last.hidden = this.peek.hidden = true;
    if (m !== 'table') {
      this.view = null;
      this.selected = null;
      fill(this.panel);
      this.panel.className = 'panel';
      fill(this.handList);
      this.setRack(null);
    }
  }

  // ————————————————————————————————————————————— À pied

  /** Texte affiché une fois en route vers sa chaise ; '' n'affiche rien, null rend les consignes de marche. */
  waiting(text: string | null): void {
    this.walk.dataset.key = text === null ? '' : 'attente';
    this.walk.hidden = text === '';
    fill(this.walk, text && h('p', { role: 'status' }, text));
  }
  walking(canSit: boolean, touch: boolean): void {
    const key = `${canSit}${touch}`;
    if (this.walk.dataset.key === key) return;
    this.walk.dataset.key = key;
    fill(this.walk,
      h('p', null, canSit ? 'Ta place t’attend.' : touch ? 'Pouce gauche pour marcher, droit pour regarder' : 'ZQSD ou flèches pour marcher, souris pour regarder'),
      canSit && h('button.primary', { onclick: () => this.on.sit() }, icon('chair'), touch ? 'S’asseoir' : 'S’asseoir (E)'),
      !canSit && h('button.ghost', { onclick: () => this.on.sit(true) }, icon('chair'), 'Rejoindre ma chaise'));
  }

  // ————————————————————————————————————————————— Table

  setSeats(names: string[]): void {
    this.seats = names.map((n, i) => (i === 0 ? this.mine : h('button.seat.plate', { 'aria-label': `Regarder ${n}`, onclick: () => this.on.zoom(i) })));
    fill(this.plates, this.seats.slice(1));
  }
  /** Entre amis : qui a perdu la connexion, qui a été remplacé par un bot. */
  setPresence(list: ('humain' | 'absent' | 'bot')[]): void {
    this.lost = list.map((w) => w === 'absent');
    if (this.view) this.render();
  }
  placeSeat(i: number, x: number, y: number, visible: boolean, pinned: boolean): void {
    const el = this.seats[i];
    if (!el) return;
    const half = (this.widths[i] ??= el.offsetWidth) / 2 + 8, w = this.root.clientWidth;
    const portrait = this.root.clientHeight > w;
    // Ni hors de l'écran, ni sous la colonne de boutons.
    x = Math.max(half, Math.min(w - half - (!portrait && y > this.toolsTop ? 74 : 0), x));
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    el.classList.toggle('away', !visible);
    el.classList.toggle('pinned', pinned);
  }

  setRevealed(v: boolean): void {
    this.revealed = v;
    if (!v) this.showTrump(false);
    if (this.view) this.render();
  }
  update(view: SeatView, settled: boolean): void {
    this.view = view;
    this.settled = settled;
    if (!this.peek.hidden && (view.trump === null || view.phase === 'dealEnd' || view.phase === 'matchEnd')) this.showTrump(false);
    if (this.selected !== null && !view.hands[0]?.includes(this.selected)) this.selected = null;
    this.render();
  }
  setSelected(card: Card | null): void {
    if (card === this.selected) return;
    this.selected = card;
    this.renderPanel();
  }
  /** Bande libre pour l'éventail pendant une annonce : sous les jetons, au-dessus du panneau. */
  get bidGap(): { top: number; bottom: number } {
    let top = 0;
    for (const c of this.chipAt.values()) top = Math.max(top, c.y + c.w * 0.43);
    return { top, bottom: this.panel.offsetTop };
  }
  /** Haut du panneau de choix, en pixels, ou null s'il est fermé. */
  get panelTop(): number | null {
    return this.panel.classList.contains('open') && !this.panel.classList.contains('slim') ? this.panel.offsetTop : null;
  }

  private render(): void {
    const v = this.view!;
    this.widths = [];
    this.toolsTop = this.tools.offsetTop - 26;
    this.renderStatus(v);
    v.players.forEach((p, i) => this.renderSeat(v, i, p.name));
    this.renderPanel();
    this.renderHandList(v);
  }

  private renderStatus(v: SeatView): void {
    const up = v.dealIndex + 1 < v.rules.maxHand, top = v.dealIndex + 1 === v.rules.maxHand;
    const dir = v.sequence.length === 1 ? '' : top ? '◆' : up ? '▲' : '▼';
    const trick = Math.min(v.size, v.tricks.length + 1);
    const showTrump = this.revealed && v.trump !== null;
    fill(this.status,
      showTrump ? h('button.trump', { title: 'Voir l’atout (A)', 'aria-label': `Atout ${SUIT_NAME[v.trump!]}, voir en grand`, onclick: () => { this.on.ui(); this.showTrump(true); } }, suitMark(v.trump!))
        : h('div.trump', { title: 'Atout à venir' }, h('span.suit.none', null, '·')),
      h('div.lines', null,
        h('strong', null, `Donne ${v.dealIndex + 1}/${v.sequence.length} `, h('span.dir', { title: top ? 'Sommet' : up ? 'Les mains grandissent' : 'Les mains diminuent' }, dir)),
        h('span', null, v.phase === 'playing' ? `Pli ${trick} sur ${v.size}` : v.phase === 'dealEnd' || v.phase === 'matchEnd' ? 'Terminée' : plural(v.size, 'carte'))),
      v.tricks.length > 0 && h('button.round.small', { 'aria-label': 'Revoir le dernier pli', title: 'Dernier pli', onclick: () => this.toggleLast() }, icon('trick')));
    if (!this.last.hidden) this.fillLast(v);
  }

  /** Atout en grand : la carte retournée, ou l'emblème choisi à l'enchère. Un toucher referme. */
  showTrump(on = this.peek.hidden): void {
    const v = this.view;
    if (!v || v.trump === null || !this.revealed) on = false;
    this.peek.hidden = !on;
    if (!on) return;
    this.peekArmed = false;
    const suit = v!.trump!;
    fill(this.peek, v!.turnUp !== null ? bigCard(v!.turnUp) : h('span.bigcard.emblem', null, suitMark(suit)), h('span.name', null, `Atout ${SUIT_NAME[suit]}`));
    this.peek.focus({ preventScroll: true });
  }
  get trumpShown(): boolean {
    return !this.peek.hidden;
  }

  toggleLast(on = this.last.hidden): void {
    const v = this.view;
    if (!v || !v.tricks.length) on = false;
    this.last.hidden = !on;
    if (on) this.fillLast(v!);
  }
  private fillLast(v: SeatView): void {
    const t = v.tricks[v.tricks.length - 1];
    if (!t) {
      this.last.hidden = true;
      return;
    }
    fill(this.last, h('strong', null, 'Dernier pli'), h('div.row', null, t.cards.map((c) => h('figure', { class: c.seat === t.winner ? 'won' : '' }, miniCard(c.card), h('figcaption', null, v.players[c.seat]!.name)))));
  }

  private renderSeat(v: SeatView, i: number, name: string): void {
    const el = this.seats[i];
    if (!el) return;
    const bid = v.bids[i] ?? null, won = v.won[i]!;
    const active = v.active === i && this.settled && v.legal !== undefined && (v.phase === 'auction' || v.phase === 'bidding' || v.phase === 'playing');
    el.classList.toggle('active', active);
    el.classList.toggle('ok', bid !== null && bid === won && v.phase !== 'bidding' && v.phase !== 'auction');
    el.classList.toggle('over', bid !== null && won > bid);
    el.classList.toggle('talks', v.phase === 'auction');
    const last = v.auction?.entries.filter((e) => e.seat === i).at(-1);
    const auctioning = v.phase === 'auction';
    const text = auctioning ? (last ? (last.proposal ? [`${last.proposal.count} `, suitMark(last.proposal.suit)] : 'passe') : '…')
      : bid === null ? '…' : [h('b', null, won), h('small', null, ` / ${bid}`)];
    // Carte au front : ce que voit le joueur, avec son propriétaire. La sienne n'est qu'un dos.
    const front = v.blind && this.revealed && v.phase !== 'dealEnd' && v.phase !== 'matchEnd';
    const shown = v.trick.find((t) => t.seat === i)?.card ?? (front ? v.hands[i]?.[0] : null) ?? null;
    const played = v.trick.some((t) => t.seat === i);
    fill(el, (front || played) && miniCard(shown), v.dealer === i && h('span.dealer', { title: 'Donneur' }, 'D'), h('span.name', null, name), this.lost[i] && h('small', null, 'absent'), h('span.score', null, text));
    el.setAttribute('aria-label', `${name}, ${bidText(won, bid)}${shown !== null ? `, ${played ? 'a joué' : 'carte au front'} ${cardName(shown)}` : ''}${v.dealer === i ? ', donneur' : ''}${this.lost[i] ? ', connexion perdue' : ''}${active ? ', à son tour' : ''}`);
  }

  private open(kind: string, ...children: Parameters<typeof fill>[1][]): void {
    this.panel.className = `panel open ${kind}`;
    fill(this.panel, ...children);
  }
  private close(): void {
    this.panel.className = 'panel';
    fill(this.panel);
  }

  private renderPanel(): void {
    const v = this.view;
    if (!v) return;
    const legal = this.settled ? v.legal : { type: 'none' as const };
    if (legal.type !== 'bid' && legal.type !== 'auction') this.setRack(null);
    switch (legal.type) {
      case 'bid':
        return this.bidPanel(v, legal.forbidden);
      case 'auction':
        return this.auctionPanel(v, legal.min, legal.max, legal.canPass);
      case 'playBlind':
        return this.open('slim', h('button.primary', { onclick: () => this.on.act({ type: 'playBlind', seat: 0 }) }, 'Poser ma carte'));
      case 'play': {
        const c = this.selected;
        const led = v.trick[0] ? suitOf(v.trick[0].card) : null;
        const must = led !== null && legal.cards.every((x) => suitOf(x) === led);
        if (c === null) {
          return this.open('slim ask', h('p', null, led === null ? 'À toi d’entamer' : must ? ['Fournis du ', suitMark(led), ` ${SUIT_NAME[led]}`] : `Pas de ${SUIT_NAME[led]} : carte libre`));
        }
        if (!legal.cards.includes(c)) return this.open('slim ask', h('p.warn', null, `Tu dois fournir du ${SUIT_NAME[led!]}.`));
        return this.open('slim', h('button.primary', { onclick: () => this.on.act({ type: 'play', seat: 0, card: c }) }, 'Jouer ', h('span.lbl', null, cardLabel(c))));
      }
      default:
        this.close();
    }
  }

  // ————————————————————————————————————————————— Jetons d'annonce

  /**
   * Installe un bouton transparent par jeton 3D. `refused` explique pourquoi un jeton est barré.
   * Un même `key` conserve la sélection quand l'affichage est rafraîchi.
   */
  private setRack(rack: { key: string; label: string; groups: RackItem[][]; names: (i: RackItem) => string; refused: (i: RackItem) => string; pick: (i: RackItem) => void } | null): void {
    if (!rack) {
      if (!this.rackKey) return;
      this.rackKey = '';
      this.picked = [];
      this.onConfirm = null;
      this.chipButtons.clear();
      fill(this.chips);
      this.on.rack(null);
      return;
    }
    if (rack.key === this.rackKey) return;
    this.rackKey = rack.key;
    this.chipButtons.clear();
    this.chipAt.clear();
    this.chips.setAttribute('aria-label', rack.label);
    const make = (i: RackItem): HTMLElement => {
      const b = h('button.chip', {
        class: i.allowed ? '' : 'barred', 'aria-pressed': 'false', 'aria-disabled': i.allowed ? undefined : 'true', 'aria-label': rack.names(i), 'data-chip': i.key,
        onclick: () => (i.allowed ? rack.pick(i) : this.say(rack.refused(i), 3.5)),
        onpointerenter: () => this.on.pick(this.picked, i.key), onpointerleave: () => this.on.pick(this.picked, null),
        onfocus: () => this.on.pick(this.picked, i.key), onblur: () => this.on.pick(this.picked, null),
      }) as HTMLButtonElement;
      this.chipButtons.set(i.key, b);
      return b;
    };
    fill(this.chips, rack.groups.map((g) => g.map(make)));
    this.on.rack(rack.groups);
  }
  private setPicked(keys: string[]): void {
    this.picked = keys;
    for (const [k, b] of this.chipButtons) b.setAttribute('aria-pressed', String(keys.includes(k)));
    this.on.pick(keys, null);
  }
  get chipKeys(): string[] {
    return [...this.chipButtons.keys()];
  }
  placeChip(key: string, x: number, y: number, w: number, hh: number): void {
    const b = this.chipButtons.get(key);
    if (!b) return;
    // Le regard respire : la cible ne suit que les vrais déplacements, sinon elle serait fuyante.
    const old = this.chipAt.get(key);
    if (old && Math.hypot(old.x - x, old.y - y) < 3 && Math.abs(old.w - w) < 2) return;
    this.chipAt.set(key, { x, y, w });
    b.style.width = `${w.toFixed(0)}px`;
    b.style.height = `${hh.toFixed(0)}px`;
    b.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translate(-50%,-50%)`;
  }
  /** Clavier : passe au jeton permis suivant ; `row` change de couleur à l'enchère. */
  moveChip(d: number, suits = false): boolean {
    if (!this.rackKey) return false;
    const list = [...this.chipButtons].filter(([k, b]) => k.startsWith(suits ? 's' : 'n') && !b.classList.contains('barred')).map(([, b]) => b);
    if (!list.length) return true;
    const at = list.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    list[at < 0 ? (d > 0 ? 0 : list.length - 1) : (at + d + list.length) % list.length]!.click();
    return true;
  }
  confirmChip(): boolean {
    if (!this.rackKey) return false;
    if (this.onConfirm) this.onConfirm();
    else this.say('Choisis d’abord un jeton.', 1.8);
    return true;
  }

  private bidPanel(v: SeatView, forbidden: number | null): void {
    const placed = v.bids.filter((b): b is number => b !== null);
    const sum = placed.reduce((a, b) => a + b, 0);
    const why = forbidden === null ? null : `Tu parles en dernier : ${forbidden} est interdit, le total ferait exactement ${v.size}.`;
    this.setRack({
      key: `b${v.revision}`, label: 'Ton annonce',
      groups: [Array.from({ length: v.size + 1 }, (_, n) => ({ key: `n${n}`, label: String(n), suit: null, allowed: n !== forbidden }))],
      names: (i) => (i.allowed ? `Annoncer ${i.label}` : `${i.label}, interdit`), refused: () => why!,
      pick: (i) => { this.on.ui(); this.setPicked([i.key]); draw(); },
    });
    const draw = () => {
      const n = this.picked[0] ? Number(this.picked[0].slice(1)) : null;
      this.onConfirm = n === null ? null : () => this.on.act({ type: 'bid', seat: 0, value: n });
      this.open('slim bids front',
        n === null && h('div.talk', null,
          h('p.ask', null, v.blind ? 'Penses-tu gagner le pli ?' : 'Combien de plis ?'),
          (why || placed.length > 0) && h('p.sub', null, why ? h('span.why', null, `${forbidden} interdit : total de ${v.size}`) : `${sum} annoncé${sum > 1 ? 's' : ''} pour ${v.size}`)),
        n !== null && h('button.primary', { onclick: () => this.confirmChip() }, `Confirmer ${n}`));
    };
    draw();
  }

  private auctionPanel(v: SeatView, min: number, max: number, canPass: boolean): void {
    const best = v.auction?.best;
    const why = best ? `Il faut dépasser le meilleur contrat : au moins ${min}, dans la couleur de ton choix.` : '';
    const fresh = this.rackKey !== `e${v.revision}`;
    this.setRack({
      key: `e${v.revision}`, label: 'Ton enchère',
      groups: [
        SUITS.map((s) => ({ key: `s${s}`, label: '', suit: s, allowed: true })),
        Array.from({ length: v.size + 1 }, (_, n) => ({ key: `n${n}`, label: String(n), suit: null, allowed: n >= min && n <= max })),
      ],
      names: (i) => (i.suit !== null ? `Atout ${SUIT_NAME[i.suit]}` : i.allowed ? `${plural(Number(i.label), 'pli')}` : `${i.label}, trop bas`), refused: () => why,
      pick: (i) => { this.on.ui(); this.setPicked(i.suit !== null ? [i.key, this.picked[1]!] : [this.picked[0]!, i.key]); draw(); },
    });
    if (fresh) {
      const lengths = SUITS.map((s) => v.hands[0]!.filter((c) => suitOf(c) === s).length);
      this.setPicked([`s${lengths.indexOf(Math.max(...lengths))}`, `n${canPass ? min : Math.min(max, Math.max(min, 4))}`]);
    }
    const draw = () => {
      const suit = Number(this.picked[0]!.slice(1)) as Suit, count = Number(this.picked[1]!.slice(1));
      this.onConfirm = () => this.on.act({ type: 'auction', seat: 0, proposal: { count, suit } });
      this.open('slim bids',
        h('div.talk', null, h('p.ask', null, 'Choisir l’atout'), h('p.sub', null, best ? ['À battre : ', h('b', null, `${best.count} `, suitMark(best.suit)), ` · minimum ${min}`] : `Tu ouvres, de 0 à ${max}`)),
        h('div.bidrow', null, h('button.primary', { onclick: () => this.confirmChip() }, `Proposer ${count} `, h('span.lbl', null, SUIT_SYMBOL[suit])),
          canPass && h('button.ghost', { onclick: () => this.on.act({ type: 'auction', seat: 0, proposal: null }) }, 'Passer')));
    };
    draw();
  }

  /** Équivalent clavier et lecteur d'écran de la main en 3D. */
  private renderHandList(v: SeatView): void {
    const hand = v.hands[0];
    if (!hand || v.blind) {
      fill(this.handList, v.blind && h('p', null, 'Ta carte est sur ton front : tu ne la connais pas.'));
      return;
    }
    const ok = v.legal.type === 'play' ? v.legal.cards : null;
    fill(this.handList, sortHand(hand).map((c) => h('button', { 'aria-pressed': String(c === this.selected), onfocus: () => this.on.select(c), onclick: () => this.on.select(c) },
      `${cardName(c)}${ok && !ok.includes(c) ? ' (non jouable)' : ''}`)));
  }

  /** Résumé du pli en cours, annoncé à voix haute par les lecteurs d'écran. */
  static leading(v: SeatView): string {
    if (!v.trick.length) return '';
    const w = trickWinner(v.trick, v.trump);
    return `${v.players[w.seat]!.name} mène avec ${cardName(w.card)}`;
  }

  // ————————————————————————————————————————————— Messages et émotes

  say(text: string | (Node | string)[], seconds = 2.2): void {
    fill(this.ribbon, text);
    this.ribbon.classList.add('show');
    this.ribbonTimer = seconds;
  }
  tick(dt: number): void {
    if (this.ribbonTimer > 0) {
      this.ribbonTimer -= dt;
      if (this.ribbonTimer <= 0) this.ribbon.classList.remove('show');
    }
    if (this.emoteReady > 0) {
      this.emoteReady -= dt;
      const b = this.toolButtons.smile!;
      b.style.setProperty('--cool', String(Math.max(0, this.emoteReady / EMOTE_COOLDOWN)));
      b.classList.toggle('cooling', this.emoteReady > 0);
    }
  }
  toggleWheel(on = this.wheel.hidden): void {
    this.wheel.hidden = !on;
    if (on) (this.wheel.querySelector('button') as HTMLElement).focus({ preventScroll: true });
  }
  fireEmote(kind: Emote): void {
    this.toggleWheel(false);
    if (this.emoteReady > 0) return this.say('Un instant avant le prochain geste.', 1.4);
    this.emoteReady = EMOTE_COOLDOWN;
    this.on.emote(kind);
  }
  setToggles(o: { stance: string; fast: boolean; muted: boolean }): void {
    this.toolButtons.hand!.classList.toggle('on', o.stance === 'hand');
    this.toolButtons.table!.classList.toggle('on', o.stance === 'table');
    this.toolButtons.fast!.classList.toggle('on', o.fast);
    this.toolButtons.fast!.setAttribute('aria-pressed', String(o.fast));
    const s = this.toolButtons.sound!;
    s.replaceChildren(icon(o.muted ? 'mute' : 'sound'));
    s.setAttribute('aria-pressed', String(!o.muted));
    s.setAttribute('aria-label', o.muted ? 'Activer le son' : 'Couper le son');
  }
}
