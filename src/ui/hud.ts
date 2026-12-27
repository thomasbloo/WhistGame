import { SUIT_NAME, SUITS, SUIT_SYMBOL, cardLabel, cardName, sortHand, suitOf, type Card, type Suit } from '../engine/cards';
import type { Action } from '../engine/game';
import { trickWinner } from '../engine/rules';
import type { SeatView } from '../engine/view';
import type { Emote } from '../scene/characters/character';
import { append, fill, h, icon, miniCard, plural, suitMark, type Icon } from './dom';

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
  sit(): void;
  ui(): void;
}

export const EMOTES: { kind: Emote; label: string; glyph: string }[] = [
  { kind: 'saluer', label: 'Saluer', glyph: '👋' },
  { kind: 'applaudir', label: 'Applaudir', glyph: '👏' },
  { kind: 'hausser', label: 'Hausser les épaules', glyph: '🤷' },
  { kind: 'pouce', label: 'Bien joué', glyph: '👍' },
];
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
  private readonly corner = h('div.corner');
  private readonly wheel = h('div.wheel', { role: 'menu', 'aria-label': 'Émotes' });
  private readonly handList = h('div.sr', { role: 'group', 'aria-label': 'Ta main' });
  private readonly last = h('div.last.plate');
  private readonly walk = h('div.walk');
  private seats: HTMLElement[] = [];
  private widths: (number | null)[] = [];
  private toolsTop = Infinity;
  private view: SeatView | null = null;
  private settled = false;
  private revealed = true;
  private selected: Card | null = null;
  private ribbonTimer = 0;
  private suit: Suit = 2;
  private count = 0;
  private auctionKey = '';
  private emoteReady = 0;
  private toolButtons: Partial<Record<Icon, HTMLElement>> = {};

  constructor(private readonly on: HudActions) {
    append(this.root, [this.plates, this.status, this.corner, this.ribbon, this.mine, this.panel, this.tools, this.wheel, this.last, this.walk, this.joystick, this.handList]);
    this.wheel.hidden = this.last.hidden = true;
    const corner = (i: Icon, label: string, f: () => void) => {
      const b = h('button.round', { 'aria-label': label, title: label, onclick: () => { on.ui(); f(); } }, icon(i));
      this.toolButtons[i] = b;
      return b;
    };
    append(this.corner, [corner('sound', 'Son', on.toggleSound), corner('fast', 'Vitesse rapide', on.toggleSpeed), corner('book', 'Carnet de jeu', on.notebook), corner('menu', 'Menu', on.menu)]);
    this.toolButtons.book!.classList.add('needs-table');
    this.toolButtons.fast!.classList.add('needs-table');
    const tool = (i: Icon, label: string, key: string, f: () => void) => {
      const b = h('button.tool', { title: `${label} (${key})`, onclick: () => { on.ui(); f(); } }, icon(i), h('span', null, label));
      this.toolButtons[i] = b;
      return b;
    };
    append(this.tools, [
      tool('hand', 'Main', 'F', () => on.stance('hand')), tool('table', 'Table', 'T', () => on.stance('table')),
      tool('center', 'Centrer', 'C', on.recenter), tool('smile', 'Émotes', 'G', () => this.toggleWheel()),
    ]);
    EMOTES.forEach((e, i) => {
      const a = -Math.PI / 2 + (i / EMOTES.length) * Math.PI * 2;
      this.wheel.appendChild(h('button.emote', {
        role: 'menuitem', style: `--x:${Math.cos(a).toFixed(3)};--y:${Math.sin(a).toFixed(3)}`, onclick: () => this.fireEmote(e.kind),
      }, h('span.glyph', { 'aria-hidden': 'true' }, e.glyph), h('span', null, e.label)));
    });
    this.wheel.appendChild(h('button.hub', { 'aria-label': 'Fermer', onclick: () => this.toggleWheel(false) }, icon('close')));
    this.mode('off');
  }

  mode(m: 'off' | 'walk' | 'table'): void {
    this.root.dataset.mode = m;
    this.toggleWheel(false);
    this.last.hidden = true;
    if (m !== 'table') {
      this.view = null;
      this.selected = null;
      fill(this.panel);
      this.panel.className = 'panel';
      fill(this.handList);
    }
  }

  // ————————————————————————————————————————————— À pied

  walking(canSit: boolean, touch: boolean): void {
    const key = `${canSit}${touch}`;
    if (this.walk.dataset.key === key) return;
    this.walk.dataset.key = key;
    fill(this.walk,
      h('p', null, canSit ? 'Ta place t’attend.' : touch ? 'Pouce gauche pour marcher, glisse à droite pour regarder. Rejoins la chaise libre.' : 'ZQSD ou flèches pour marcher, glisse la souris pour regarder. Rejoins la chaise libre.'),
      canSit && h('button.primary', { onclick: () => this.on.sit() }, icon('chair'), touch ? 'S’asseoir' : 'S’asseoir (E)'));
  }

  // ————————————————————————————————————————————— Table

  setSeats(names: string[]): void {
    this.seats = names.map((n, i) => (i === 0 ? this.mine : h('button.seat.plate', { 'aria-label': `Regarder ${n}`, onclick: () => this.on.zoom(i) })));
    fill(this.plates, this.seats.slice(1));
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
    if (this.view) this.render();
  }
  update(view: SeatView, settled: boolean): void {
    this.view = view;
    this.settled = settled;
    if (this.selected !== null && !view.hands[0]?.includes(this.selected)) this.selected = null;
    this.render();
  }
  setSelected(card: Card | null): void {
    if (card === this.selected) return;
    this.selected = card;
    this.renderPanel();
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
      h('div.trump', { title: showTrump ? `Atout ${SUIT_NAME[v.trump!]}` : 'Atout à venir' }, showTrump ? suitMark(v.trump!) : h('span.suit.none', null, '·')),
      h('div.lines', null,
        h('strong', null, `Donne ${v.dealIndex + 1}/${v.sequence.length} `, h('span.dir', { title: top ? 'Sommet' : up ? 'Les mains grandissent' : 'Les mains diminuent' }, dir)),
        h('span', null, `${plural(v.size, 'carte')} · ${showTrump ? `atout ${SUIT_NAME[v.trump!]}` : v.auction ? 'atout aux enchères' : 'atout à venir'}`),
        h('span', null, v.phase === 'playing' ? `Pli ${trick} sur ${v.size}` : v.phase === 'auction' ? 'Enchères' : v.phase === 'bidding' ? 'Annonces' : 'Donne terminée')),
      v.tricks.length > 0 && h('button.round.small', { 'aria-label': 'Revoir le dernier pli', title: 'Dernier pli', onclick: () => this.toggleLast() }, icon('trick')));
    if (!this.last.hidden) this.fillLast(v);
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
    const last = v.auction?.entries.filter((e) => e.seat === i).at(-1);
    const auctioning = v.phase === 'auction';
    const text = auctioning ? (last ? (last.proposal ? [`${last.proposal.count} `, suitMark(last.proposal.suit)] : 'passe') : '…')
      : bid === null ? '…' : i === 0 ? bidText(won, bid) : [h('b', null, won), h('small', null, ` / ${bid}`)];
    // Carte au front : ce que voit le joueur, avec son propriétaire. La sienne n'est qu'un dos.
    const front = v.blind && this.revealed && v.phase !== 'dealEnd' && v.phase !== 'matchEnd';
    const shown = v.trick.find((t) => t.seat === i)?.card ?? (front ? v.hands[i]?.[0] : null) ?? null;
    const played = v.trick.some((t) => t.seat === i);
    fill(el, (front || played) && miniCard(shown), v.dealer === i && h('span.dealer', { title: 'Donneur' }, 'D'), h('span.name', null, name), h('span.score', null, text));
    if (i > 0) el.setAttribute('aria-label', `${name}, ${bidText(won, bid)}${shown !== null ? `, ${played ? 'a joué' : 'carte au front'} ${cardName(shown)}` : ''}${v.dealer === i ? ', donneur' : ''}${active ? ', à son tour' : ''}`);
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
    switch (legal.type) {
      case 'bid':
        return this.bidPanel(v, legal.forbidden);
      case 'auction':
        return this.auctionPanel(v, legal.min, legal.max, legal.canPass);
      case 'playBlind':
        return this.open('slim', h('p', null, 'À toi. Tu découvriras ta carte en la posant.'), h('button.primary', { onclick: () => this.on.act({ type: 'playBlind', seat: 0 }) }, 'Poser ma carte'));
      case 'play': {
        const c = this.selected;
        const led = v.trick[0] ? suitOf(v.trick[0].card) : null;
        const must = led !== null && legal.cards.every((x) => suitOf(x) === led);
        if (c === null) {
          return this.open('slim ask', h('p', null, led === null ? 'À toi d’entamer. Choisis une carte.' : must ? ['Fournis du ', suitMark(led), ` ${SUIT_NAME[led]}.`] : `Tu n’as pas de ${SUIT_NAME[led]} : joue ce que tu veux.`));
        }
        if (!legal.cards.includes(c)) return this.open('slim ask', h('p.warn', null, `Tu dois fournir du ${SUIT_NAME[led!]}.`));
        return this.open('slim', h('button.primary', { onclick: () => this.on.act({ type: 'play', seat: 0, card: c }) }, 'Jouer ', h('span.lbl', null, cardLabel(c))));
      }
      default:
        this.close();
    }
  }

  private bidPanel(v: SeatView, forbidden: number | null): void {
    const placed = v.bids.filter((b): b is number => b !== null);
    const sum = placed.reduce((a, b) => a + b, 0);
    const ask = v.blind ? 'Regarde les cartes des autres. Penses-tu gagner le pli ?' : `Combien de plis penses-tu faire sur ${v.size} ?`;
    const total = placed.length ? `Déjà ${plural(sum, 'pli annoncé', 'plis annoncés')} pour ${v.size}.` : 'Tu parles en premier.';
    const why = forbidden === null ? null : `Tu es le dernier à parler : ${forbidden} est interdit, le total des annonces ferait exactement ${v.size}.`;
    this.open('bids', h('div.talk', null, h('p.ask', null, ask), h('p.sub', null, total, ' ', why && h('span.why', null, why))),
      h('div.numbers', { role: 'group', 'aria-label': 'Ton annonce' }, Array.from({ length: v.size + 1 }, (_, n) => {
        const no = n === forbidden;
        return h('button.num', {
          class: no ? 'barred' : '', 'aria-disabled': no ? 'true' : undefined, 'aria-label': no ? `${n}, interdit` : `Annoncer ${n}`,
          onclick: () => (no ? this.say(why!, 3.5) : this.on.act({ type: 'bid', seat: 0, value: n })),
        }, n);
      })));
  }

  private auctionPanel(v: SeatView, min: number, max: number, canPass: boolean): void {
    const key = `${v.revision}`;
    if (this.auctionKey !== key) {
      this.auctionKey = key;
      this.count = canPass ? min : Math.min(max, Math.max(min, 4));
      const lengths = SUITS.map((s) => v.hands[0]!.filter((c) => suitOf(c) === s).length);
      this.suit = lengths.indexOf(Math.max(...lengths)) as Suit;
    }
    const best = v.auction?.best;
    const redraw = () => this.auctionPanel(v, min, max, canPass);
    const set = (n: number) => { this.count = Math.max(min, Math.min(max, n)); this.on.ui(); redraw(); };
    this.open('auction',
      h('div.talk', null, h('p.ask', null, 'Choisir l’atout'), h('p.sub', null, best ? ['Meilleur contrat : ', h('b', null, `${best.count} `, suitMark(best.suit)), ` par ${v.players[best.seat]!.name}. Il faut annoncer au moins ${min}.`]
        : `Tu ouvres : choisis une couleur et un objectif de 0 à ${max}. Le meilleur contrat fixe l’atout.`)),
      h('div.bidrow', null,
        h('div.suits', { role: 'radiogroup', 'aria-label': 'Couleur d’atout' }, SUITS.map((s) => h('button.suitpick', {
          role: 'radio', 'aria-checked': String(s === this.suit), 'aria-label': SUIT_NAME[s], onclick: () => { this.suit = s; this.on.ui(); redraw(); },
        }, suitMark(s)))),
        h('div.stepper', { role: 'group', 'aria-label': 'Nombre de plis' },
          h('button.num', { disabled: this.count <= min, 'aria-label': 'Un pli de moins', onclick: () => set(this.count - 1) }, '−'),
          h('output', { 'aria-live': 'polite' }, this.count),
          h('button.num', { disabled: this.count >= max, 'aria-label': 'Un pli de plus', onclick: () => set(this.count + 1) }, '+')),
        h('button.primary', { onclick: () => this.on.act({ type: 'auction', seat: 0, proposal: { count: this.count, suit: this.suit } }) }, `Proposer ${this.count} `, h('span.lbl', null, SUIT_SYMBOL[this.suit])),
        canPass && h('button.ghost', { onclick: () => this.on.act({ type: 'auction', seat: 0, proposal: null }) }, 'Passer')));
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
