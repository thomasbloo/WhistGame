import { Brain } from '../bots/brain';
import { SUIT_NAME, cardName, suitOf, type Card } from '../engine/cards';
import type { Action, MatchConfig, MatchOptions } from '../engine/game';
import { maxHandSize } from '../engine/rules';
import type { SeatEvent, SeatView } from '../engine/view';
import { GameAudio, type Cue } from '../audio/audio';
import { CAST, PLAYABLE, castById } from '../scene/characters/cast';
import type { Emote } from '../scene/characters/character';
import { Director } from '../scene/director';
import { Stage, angleDelta } from '../scene/stage';
import type { SeatActor } from '../scene/actor';
import { TABLE } from '../scene/world/room';
import { CARD_H } from '../scene/cards/cards';
import { Vector3 } from 'three';
import { fill, h, plural, suitMark } from '../ui/dom';
import { Hud } from '../ui/hud';
import { finalScreen, menuScreen, notebookDialog, openDialog, pauseDialog, rulesDialog, scoreScreen, settingsDialog, setupScreen } from '../ui/screens';
import { bindInput } from './input';
import { LOCAL, MatchController } from './match';
import * as store from './store';

type Mode = 'loading' | 'menu' | 'setup' | 'walk' | 'sitting' | 'table';
const shuffle = <T>(a: T[]): T[] => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

/** Tenue d'un bot : le plus souvent la sienne, parfois une autre collection. */
const dress = (c: (typeof CAST)[number]): store.Seat => ({ id: c.id, outfit: Math.random() < 0.6 ? c.outfit : Math.floor(Math.random() * c.outfits.length) });

/** Assemble scène, partie, interface et son ; tient l'état de navigation. */
export class Game {
  readonly stage: Stage;
  readonly director: Director;
  readonly audio = new GameAudio();
  readonly hud: Hud;
  readonly match: MatchController;
  mode: Mode = 'loading';
  settings = store.loadSettings();
  setup = store.loadSetup();
  view: SeatView | null = null;
  touch = matchMedia('(pointer: coarse)').matches;
  private readonly demo: MatchController;
  private readonly screen = h('div.screen');
  private readonly veil = h('div.veil');
  private cast: store.Seat[] = [];
  private felt = 'emeraude';
  private zoomSeat: number | null = null;
  private busy = false;
  private lastActive = -1;

  constructor(readonly canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.stage = new Stage(canvas);
    this.director = new Director(this.stage);
    this.director.onSound = (c, v) => this.sound(c, v);
    const brain = new Brain();
    this.match = new MatchController(this.stage, this.director, brain, {
      view: (v, settled) => this.onView(v, settled),
      event: (e, v) => this.onEvent(e, v),
      dealEnd: (v) => this.onDealEnd(v),
      matchEnd: (v) => this.onMatchEnd(v),
      refused: (m) => { this.audio.play('error'); this.hud.say(m, 3); },
      save: (state) => store.saveMatch({ state, cast: this.cast, felt: this.felt }),
    });
    // Partie d'ambiance entre bots, visible derrière le menu.
    this.demo = new MatchController(this.stage, this.director, brain, {
      view: () => {}, event: () => {}, refused: () => {}, save: () => {},
      dealEnd: () => this.stage.tweens.wait(2.5),
      matchEnd: () => { void this.stage.tweens.wait(3).then(() => { if (this.mode === 'menu' || this.mode === 'setup') void this.startDemo(); }); },
    }, true);
    this.hud = new Hud({
      act: (a) => this.act(a), select: (c) => this.select(c), stance: (s) => this.stance(s), recenter: () => this.recenter(),
      emote: (e) => this.emote(e), zoom: (s) => this.zoom(s), menu: () => this.pause(), notebook: () => this.notebook(),
      toggleSpeed: () => this.applySettings({ ...this.settings, fast: !this.settings.fast }),
      toggleSound: () => this.applySettings({ ...this.settings, muted: !this.settings.muted }),
      sit: () => void this.sit(), ui: () => this.sound('ui'),
      rack: (groups) => {
        if (groups) this.stage.rack.show(groups);
        else this.stage.rack.hide();
        this.stage.rig.bidding = groups !== null;
      },
      pick: (keys, hovered) => { this.stage.rack.selected = new Set(keys); this.stage.rack.hovered = hovered; },
    });
    fill(ui, this.hud.root, this.screen, this.veil);
    this.stage.onStep = () => this.sound('step', 0.8);
    this.stage.onFrame = (dt) => this.frame(dt);
    bindInput(this);
  }

  async boot(onProgress: (f: number) => void): Promise<void> {
    await this.stage.load(onProgress);
    this.applySettings(this.settings);
    const dev = new URLSearchParams(location.search);
    if (dev.has('essai')) {
      this.stage.start();
      await this.devStart(dev);
      return;
    }
    await this.showMenu();
    this.stage.start();
  }

  // ————————————————————————————————————————————— Navigation

  async showMenu(): Promise<void> {
    this.mode = 'menu';
    this.audio.setTrack('menu');
    this.match.stop();
    this.view = null;
    this.zoomSeat = null;
    this.hud.mode('off');
    void this.stage.showcase(null);
    this.stage.rig.mode = 'menu';
    this.stage.rig.zoomTarget = null;
    this.stage.rig.cut();
    fill(this.screen, this.menu());
    await this.startDemo();
  }
  private menu(): HTMLElement {
    const saved = store.loadMatch();
    const line = saved ? `Donne ${saved.state.deal.index + 1} sur ${saved.state.sequence.length} · ${plural(saved.cast.length, 'joueur')}` : null;
    return menuScreen({
      play: () => { this.sound('ui'); this.openSetup(); },
      resume: () => { this.sound('ui'); void this.resume(); },
      rules: () => { this.sound('ui'); rulesDialog(); },
      settings: () => { this.sound('ui'); this.openSettings(); },
    }, line);
  }

  private async startDemo(): Promise<void> {
    this.demo.stop();
    const seats = shuffle([...PLAYABLE]).slice(0, 4).map(dress);
    this.stage.world.setFelt(store.feltColor(this.setup.felt));
    await this.stage.setCast(seats, null);
    if (this.mode !== 'menu' && this.mode !== 'setup') return;
    const players = seats.map((s) => ({ name: castById(s.id).name, kind: 'bot' as const, level: 'intermediaire' as const }));
    void this.demo.start({ players, maxHand: 6, mode: 'aller-retour', forehead: 'toujours' }, { startAt: Math.floor(Math.random() * 4) + 1 });
  }

  private openSetup(): void {
    this.mode = 'setup';
    const s = this.setup;
    void this.stage.showcase({ id: s.avatar, outfit: s.outfit });
    fill(this.screen, setupScreen(s, {
      ui: () => this.sound('ui'),
      change: (next, what) => {
        this.setup = next;
        store.saveSetup(next);
        if (what === 'avatar') void this.stage.showcase({ id: next.avatar, outfit: next.outfit });
        if (what === 'felt') this.stage.world.setFelt(store.feltColor(next.felt));
      },
      emote: (e) => this.stage.previewEmote(e),
      back: () => {
        void this.stage.showcase(null);
        this.mode = 'menu';
        this.stage.rig.mode = 'menu';
        fill(this.screen, this.menu());
      },
      walk: () => this.confirmNew(() => void this.enter(false)),
      sit: () => this.confirmNew(() => void this.enter(true)),
    }));
  }
  private confirmNew(go: () => void): void {
    this.sound('ui');
    if (!store.loadMatch()) return go();
    const d = openDialog('Commencer une nouvelle partie ?', [h('p', null, 'Ta partie en cours sera remplacée.'), h('div.stack', null,
      h('button.primary', { onclick: () => { d.close(); go(); } }, 'Nouvelle partie'), h('button.ghost', { onclick: () => d.close() }, 'Garder ma partie'))]);
  }

  private async curtain(work: () => Promise<void>): Promise<void> {
    this.veil.classList.add('on');
    await new Promise((r) => setTimeout(r, 380));
    try {
      await work();
    } finally {
      setTimeout(() => this.veil.classList.remove('on'), 120);
    }
  }

  private matchConfig(): MatchConfig {
    const s = this.setup;
    return {
      players: this.cast.map((c, i) => ({ name: i === 0 ? 'Toi' : castById(c.id).name, kind: i === 0 ? 'human' : 'bot', level: s.level })),
      maxHand: Math.min(s.maxHand ?? 99, maxHandSize(s.players)), mode: s.mode, forehead: s.forehead,
    };
  }
  private draw(): void {
    const s = this.setup;
    // Les cinq vedettes d'abord ; Armand complète une table de six.
    const extra = CAST.filter((c) => !PLAYABLE.includes(c));
    const pool = [...shuffle(PLAYABLE.filter((c) => c.id !== s.avatar)), ...extra].slice(0, s.players - 1);
    const order = shuffle(pool);
    // Bruno dépasse tout le monde d'une tête : en face, son visage reste entier à l'image.
    const giant = order.findIndex((c) => c.id === 'bruno'), middle = Math.floor(order.length / 2);
    if (giant >= 0 && order.length > 2) [order[giant], order[middle]] = [order[middle]!, order[giant]!];
    this.cast = [{ id: s.avatar, outfit: s.outfit }, ...order.map(dress)];
    this.felt = s.felt;
  }

  private async install(): Promise<void> {
    this.demo.stop();
    this.match.stop();
    await this.stage.showcase(null);
    this.stage.world.setFelt(store.feltColor(this.felt));
    await this.stage.setCast(this.cast, LOCAL);
    this.stage.rig.zoomTarget = null;
    this.stage.rig.blind = false;
    this.hud.setSeats(this.cast.map((c, i) => (i === 0 ? 'Toi' : castById(c.id).name)));
    this.hud.setEmotes(castById(this.cast[LOCAL]!.id));
    this.lastActive = -1;
    fill(this.screen);
  }

  /** Entrée à pied dans le salon, ou directement à sa place. */
  private async enter(direct: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    store.clearMatch();
    this.draw();
    await this.curtain(async () => {
      await this.install();
      if (direct) {
        this.stage.seatLocal();
        this.sound('chair', 0.7);
      } else {
        this.stage.enterOnFoot();
        this.mode = 'walk';
        this.hud.mode('walk');
      }
    });
    this.busy = false;
    if (direct) await this.begin();
  }
  async sit(): Promise<void> {
    if (this.mode !== 'walk' || !this.stage.canSit) return;
    this.mode = 'sitting';
    this.hud.mode('off');
    await this.stage.sitDown(() => this.sound('chair'));
    if (this.mode === 'sitting') await this.begin();
  }
  private async begin(opts: Partial<MatchOptions> = {}, config = this.matchConfig()): Promise<void> {
    this.mode = 'table';
    this.audio.setTrack('partie');
    this.hud.mode('table');
    this.hud.setRevealed(false);
    this.stage.rig.recenter();
    this.hint('regard', 'Glisse pour regarder autour de toi', 5);
    await this.match.start(config, opts);
  }

  private async resume(): Promise<void> {
    const saved = store.loadMatch();
    if (!saved || this.busy) return;
    this.busy = true;
    this.cast = saved.cast;
    this.felt = saved.felt;
    await this.curtain(async () => {
      await this.install();
      this.stage.seatLocal();
      this.mode = 'table';
      this.audio.setTrack('partie');
      this.hud.mode('table');
      this.hud.setRevealed(true);
      this.match.resume(saved.state);
    });
    this.busy = false;
  }

  private async rematch(): Promise<void> {
    const config = this.match.config;
    if (!config || this.busy) return;
    fill(this.screen);
    this.stage.rig.recenter();
    this.hud.setRevealed(false);
    await this.begin({}, config);
  }

  // ————————————————————————————————————————————— Accès directs de développement

  /**
   * ?essai=front | main17 | enchere | N (taille de donne). Options : joueurs, donneur, graine, niveau, avatar, tenue.
   */
  private async devStart(q: URLSearchParams): Promise<void> {
    const kind = q.get('essai') ?? 'front';
    const players = Number(q.get('joueurs')) || (kind === 'main17' ? 3 : 4);
    const size = kind === 'main17' ? 17 : kind === 'enchere' ? 13 : kind === 'front' ? 1 : Math.max(1, Math.min(maxHandSize(players), Number(kind) || 1));
    const avatar = q.get('avatar') ?? this.setup.avatar, outfit = Number(q.get('tenue') ?? this.setup.outfit);
    this.setup = { ...this.setup, avatar, outfit, players, level: (q.get('niveau') as store.Setup['level']) || this.setup.level, maxHand: size };
    this.draw();
    await this.install();
    this.stage.seatLocal();
    const opts: Partial<MatchOptions> = { startAt: size - 1 };
    if (q.has('donneur')) opts.firstDealer = (Number(q.get('donneur')) - (size - 1) % players + players) % players;
    if (q.has('graine')) opts.seed = Number(q.get('graine'));
    void this.begin(opts);
  }

  // ————————————————————————————————————————————— Partie

  private onView(v: SeatView, settled: boolean): void {
    this.view = v;
    if (v.legal.type !== 'play' && v.phase !== 'playing') this.select(null);
    this.hud.update(v, settled);
    const mine = settled && v.active === LOCAL && v.legal.type !== 'none';
    const me = this.stage.local;
    if (me) {
      me.illegal.clear();
      if (settled && v.legal.type === 'play') {
        const ok = v.legal.cards;
        for (const p of me.hand) if (p.face !== null && !ok.includes(p.face)) me.illegal.add(p);
      }
    }
    if (mine && this.lastActive !== v.revision) {
      this.lastActive = v.revision;
      this.audio.play('yourTurn');
      navigator.vibrate?.(18);
      if (v.legal.type === 'play') {
        if (v.legal.cards.length === 1) {
          this.select(v.legal.cards[0]!);
        }
        this.hint('jouer', 'Touche une carte, puis « Jouer »', 4.5);
      }
      if (v.legal.type === 'playBlind') this.hint('poser', 'Pose ta carte pour la découvrir', 4);
    }
  }

  private onEvent(e: SeatEvent, v: SeatView): void {
    const name = (i: number) => v.players[i]!.name;
    const did = (i: number, you: string, they: string) => (i === LOCAL ? `Tu ${you}` : `${name(i)} ${they}`);
    switch (e.type) {
      case 'dealStarted':
        this.hud.setRevealed(false);
        this.select(null);
        this.unzoom();
        this.stage.rig.stance = 'neutral';
        this.hud.say(`${did(e.dealer, 'distribues', 'distribue')} ${plural(e.size, 'carte')}`, 2.6);
        break;
      case 'turnUp':
        this.hud.setRevealed(true);
        this.hud.say(['Atout ', suitMark(suitOf(e.card)), ` ${SUIT_NAME[suitOf(e.card)]}`], 2.6);
        if (v.blind) this.hint('front', 'Regarde les cartes des autres. La tienne reste secrète !', 6);
        break;
      case 'auctionStarted':
        this.hud.setRevealed(true);
        this.hud.say('Paquet épuisé : enchère pour l’atout', 3.2);
        break;
      case 'auctionProposed':
        this.hud.say([`${did(e.seat, 'proposes', 'propose')} ${e.proposal.count} `, suitMark(e.proposal.suit)], 2);
        break;
      case 'auctionPassed':
        this.hud.say(did(e.seat, 'passes.', 'passe.'), 1.6);
        break;
      case 'auctionWon':
        this.hud.say([`${did(e.seat, 'remportes', 'remporte')} l’enchère : ${e.proposal.count} `, suitMark(e.proposal.suit)], 3.4);
        break;
      case 'bidPlaced':
        this.hud.say(`${did(e.seat, 'annonces', 'annonce')} ${e.value}.`, 1.7);
        break;
      case 'biddingClosed': {
        this.hud.say(`${plural(e.total, 'pli annoncé', 'plis annoncés')} pour ${v.size}. ${did(e.leader, 'entames', 'entame')}.`, 2.8);
        break;
      }
      case 'cardPlayed':
        if (e.blind && e.seat === LOCAL) {
          this.hud.say(`Ta carte était… ${cardName(e.card)} !`, 2.6);
          this.hud.root.classList.add('reveal');
          void this.stage.tweens.wait(1.6).then(() => this.hud.root.classList.remove('reveal'));
        }
        break;
      case 'trickWon':
        this.hud.say(`${did(e.seat, 'remportes', 'remporte')} le pli avec ${cardName(e.card)}.`, 2.1);
        this.reactToTrick(e.seat, v);
        break;
      default:
    }
  }

  /** Les bots réagissent à ce que tout le monde peut voir. */
  private reactToTrick(winner: number, v: SeatView): void {
    for (const [i, a] of this.stage.actors.entries()) {
      if (a.local) continue;
      const bid = v.bids[i], won = v.won[i]!;
      if (bid === null || bid === undefined) continue;
      if (i === winner && won > bid) a.char.setExpression({ smile: -0.7, brow: -0.5 });
      else if (i === winner && won === bid && Math.random() < 0.35) a.char.playEmote('pouce');
      if (i === winner && won > bid && Math.random() < 0.4) window.setTimeout(() => a.char.playEmote(Math.random() < 0.5 ? 'hausser' : 'depite'), 900);
    }
  }

  private onDealEnd(v: SeatView): Promise<void> {
    this.view = v;
    this.hud.update(v, false);
    this.unzoom();
    return new Promise((resolve) => {
      const el = scoreScreen(v, () => {
        this.sound('ui');
        el.remove();
        resolve();
      });
      fill(this.screen, el);
      el.querySelector<HTMLElement>('button.primary')?.focus({ preventScroll: true });
    });
  }
  private onMatchEnd(v: SeatView): void {
    this.view = v;
    store.clearMatch();
    this.hud.update(v, false);
    this.unzoom();
    const final = () => fill(this.screen, finalScreen(v, {
      rematch: () => { this.sound('ui'); void this.rematch(); },
      home: () => { this.sound('ui'); void this.curtain(() => this.showMenu()); },
      notebook: () => this.notebook(),
    }));
    fill(this.screen, scoreScreen(v, () => { this.sound('win'); final(); }));
  }

  // ————————————————————————————————————————————— Gestes du joueur

  act(a: Action): void {
    if (!this.match.submit(a)) return;
    this.hud.toggleWheel(false);
    this.unzoom();
    if (a.type === 'play' || a.type === 'playBlind') {
      this.stage.rig.stance = 'neutral';
      this.select(null);
    }
    this.sound('ui');
  }
  /** Joue la carte choisie si c'est possible, sinon explique pourquoi. */
  confirm(): void {
    const v = this.view;
    if (!v || !this.match.settled) return;
    if (v.legal.type === 'playBlind') return this.act({ type: 'playBlind', seat: LOCAL });
    const c = this.selectedCard;
    if (v.legal.type !== 'play' || c === null) return;
    if (v.legal.cards.includes(c)) this.act({ type: 'play', seat: LOCAL, card: c });
    else {
      this.audio.play('error');
      this.hud.say(`Il faut fournir du ${SUIT_NAME[suitOf(v.trick[0]!.card)]}.`, 2.2);
    }
  }
  get selectedCard(): Card | null {
    const me = this.stage.local;
    return me && me.selected !== null ? me.hand[me.selected]?.face ?? null : null;
  }
  /** Carte proposée d'office parce qu'elle est seule permise : un toucher isolé ne doit pas la jouer. */
  /** Toucher une carte : la première fois la choisit, la seconde la joue. */
  tapCard(card: Card): void {
    this.select(card);
  }
  select(card: Card | null): void {
    const me = this.stage.local;
    if (!me) return;
    const i = card === null ? -1 : me.hand.findIndex((p) => p.face === card);
    if (i >= 0 && me.selected !== i) this.audio.play('slide', 0.35);
    me.selected = i >= 0 ? i : null;
    me.focus = i >= 0 ? i : null;
    this.hud.setSelected(i >= 0 ? card : null);
  }
  step(d: number): void {
    const me = this.stage.local;
    if (!me || !me.hand.length) return;
    const n = me.hand.length;
    const i = me.selected === null ? (d > 0 ? 0 : n - 1) : (me.selected + d + n) % n;
    this.select(me.hand[i]!.face);
  }
  stance(s: 'hand' | 'table'): void {
    const rig = this.stage.rig;
    const next = rig.stance === s ? 'neutral' : s;
    rig.recenter();
    this.zoomSeat = null;
    rig.stance = next;
    this.toggles();
  }
  recenter(): void {
    this.unzoom();
    this.stage.rig.recenter();
    this.toggles();
  }
  zoom(seat: number): void {
    if (this.mode !== 'table' || seat === LOCAL) return;
    if (this.zoomSeat === seat) return this.unzoom();
    this.zoomSeat = seat;
    const a = this.stage.actors[seat]!;
    a.attention = this.stage.rig.eye();
    a.lookNow('attention', 4);
    this.stage.rig.zoomTarget = a.headPosition();
  }
  unzoom(): void {
    if (this.zoomSeat === null) return;
    this.zoomSeat = null;
    this.stage.rig.zoomTarget = null;
  }
  emote(kind: Emote): void {
    const { actors, local } = this.stage;
    if (!local) return;
    local.char.playEmote(kind);
    if (kind === 'applaudir' || kind === 'sourcil') this.audio.play('clap', kind === 'sourcil' ? 0.5 : 1);
    if (kind === 'rire') this.audio.play('laugh');
    const eye = this.stage.rig.eye();
    for (const a of actors) if (!a.local) {
      a.attention = eye;
      a.lookNow('attention', 2.5);
      const r = Math.random();
      window.setTimeout(() => {
        if (this.mode !== 'table' || a.char.emoting) return;
        a.char.setExpression({ smile: 0.8, brow: 0.3 });
        if (kind === 'saluer' && r < 0.75) a.char.playEmote('saluer');
        if (kind === 'applaudir' && r < 0.35) a.char.playEmote('applaudir');
        if (kind === 'hausser' && r < 0.4) a.char.playEmote('hausser');
        if (kind === 'pouce' && r < 0.5) a.char.playEmote('pouce');
        if (kind === 'rire' && r < 0.45) a.char.playEmote('rire');
        const own = a.char.member.signature?.emote;
        if (own && !['saluer', 'applaudir', 'hausser', 'pouce', 'rire'].includes(kind) && r < 0.6) a.char.playEmote(own);
      }, 450 + Math.random() * 900);
    }
  }

  notebook(): void {
    if (this.view) notebookDialog(this.view);
  }
  pause(): void {
    if (document.querySelector('dialog[open]')) return;
    pauseDialog({
      muted: this.settings.muted, fast: this.settings.fast,
      sound: () => this.applySettings({ ...this.settings, muted: !this.settings.muted }),
      speed: () => this.applySettings({ ...this.settings, fast: !this.settings.fast }),
      rules: rulesDialog, settings: () => this.openSettings(), notebook: this.view ? () => this.notebook() : null,
      quit: () => void this.leave(),
    });
  }
  /** Se lève de table avant de retrouver le salon. */
  private async leave(): Promise<void> {
    if (this.busy) return;
    if (this.mode === 'table') {
      this.busy = true;
      this.mode = 'sitting';
      this.unzoom();
      this.match.stop();
      this.hud.mode('off');
      fill(this.screen);
      await this.stage.standUp(() => this.sound('chair', 0.8));
      this.busy = false;
    }
    await this.curtain(() => this.showMenu());
  }
  private openSettings(): void {
    settingsDialog(this.settings, (s) => this.applySettings(s), { resetHelp: store.resetHints });
  }
  private applySettings(s: store.Settings): void {
    const o = this.settings;
    const q = o.quality !== s.quality || o.shadows !== s.shadows || o.bloom !== s.bloom || this.mode === 'loading';
    this.settings = s;
    store.saveSettings(s);
    this.audio.configure(s);
    this.stage.tweens.speed = s.fast ? 1.9 : 1;
    this.stage.rig.motion = s.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (q) this.stage.setQuality(s.quality, s.shadows, s.bloom);
    this.toggles();
  }
  private toggles(): void {
    this.hud.setToggles({ stance: this.stage.rig.stance, fast: this.settings.fast, muted: this.settings.muted });
  }
  private hint(id: string, text: string, seconds: number): void {
    if (!this.settings.hints || store.seenHint(id)) return;
    store.markHint(id);
    window.setTimeout(() => { if (this.mode === 'table') this.hud.say(text, seconds); }, id === 'front' ? 2700 : 0);
  }
  /** Derrière le menu, la table reste discrète. */
  sound(c: Cue, v = 1): void {
    const ambient = this.mode === 'menu' || this.mode === 'setup';
    if (ambient && (c === 'win' || c === 'lose' || c === 'chime')) return;
    this.audio.play(c, c === 'ui' ? v : v * (ambient ? 0.3 : 1));
  }

  // ————————————————————————————————————————————— Chaque image

  private frame(dt: number): void {
    const { rig, actors, local } = this.stage;
    this.hud.tick(dt);
    if (this.mode === 'walk') {
      this.hud.walking(this.stage.canSit, this.touch);
      const head = local!.headPosition();
      for (const a of actors) if (!a.local) a.attention = head;
      return;
    }
    if (this.mode !== 'table') return;
    if (this.zoomSeat !== null) actors[this.zoomSeat]!.headPosition(rig.zoomTarget!);
    this.liftHand(dt);
    this.placeChips();
    // Plaques nominatives, posées sur le bord de la table devant chacun.
    const w = this.canvas.clientWidth, h0 = this.canvas.clientHeight;
    const boxes: { x: number; y: number }[] = [];
    const pinned = { [-1]: [] as SeatActor[], 1: [] as SeatActor[] };
    const view = rig.camera.getWorldDirection(new Vector3());
    const heading = Math.atan2(-view.x, -view.z);
    for (const a of actors) {
      if (a.local) continue;
      const p = a.tablePoint(0.58, 0, TABLE.height);
      const s = this.stage.toScreen(p);
      // Au-dessus du compteur mécanique : ni ses chiffres ni les cartes du pli ne sont couverts.
      s.y = this.stage.toScreen(a.tablePoint(0.735, 0, TABLE.height + 0.10)).y - 17;
      const box = this.rackBox;
      if (s.x > box.left - 70 && s.x < box.right + 70) s.y = Math.min(s.y, box.top - 42);
      const d = p.sub(rig.camera.position);
      const off = angleDelta(heading, Math.atan2(-d.x, -d.z));
      const pad = 58;
      if (Math.abs(off) > 1.2 || s.x < pad - 40 || s.x > w - pad + 40) pinned[off > 0 ? -1 : 1].push(a);
      else {
        const at = { x: Math.max(pad, Math.min(w - pad, s.x)), y: Math.max(70, Math.min(h0 - 84, s.y)) };
        boxes.push(at);
        this.hud.placeSeat(a.seat, at.x, at.y, this.zoomSeat === null || this.zoomSeat === a.seat, false);
      }
    }
    // Voisins hors du champ : leur plaque reste accrochée au bord de l'écran, de leur côté.
    for (const side of [-1, 1] as const) {
      const x = side < 0 ? 62 : w - (rig.portrait ? 62 : 136), all = this.rackArea;
      let y = h0 * (rig.portrait ? 0.40 : 0.46);
      const last = y + (pinned[side].length - 1) * 50;
      // Ni sur la plaque d'un voisin déjà placée…
      for (const b of boxes.sort((p, q) => q.y - p.y)) if (pinned[side].length && Math.abs(b.x - x) < 120 && b.y > y - 36 && b.y < last + 36) y = b.y - 38 - (last - y);
      // … ni sur les jetons.
      const tall = (pinned[side].length - 1) * 50;
      if (x + 62 > all.left && x - 62 < all.right && y + tall + 16 > all.top && y - 16 < all.bottom) y = Math.max(84, all.top - 20 - tall);
      pinned[side].forEach((a, k) => this.hud.placeSeat(a.seat, x, y + k * 50, this.zoomSeat === null, true));
    }
  }

  /** Rangée de jetons la plus haute à l'écran : les plaques s'en écartent. */
  private rackBox = { top: Infinity, left: Infinity, right: -Infinity };
  /** Étendue de tous les jetons à l'écran. */
  private rackArea = { top: Infinity, bottom: -Infinity, left: Infinity, right: -Infinity };
  /** Cale les boutons transparents sur les jetons en 3D. */
  private placeChips(): void {
    const { rack } = this.stage;
    this.rackBox = { top: Infinity, left: Infinity, right: -Infinity };
    const all = (this.rackArea = { top: Infinity, bottom: -Infinity, left: Infinity, right: -Infinity });
    if (!rack.visible) return;
    const at = new Vector3(), side = this.stage.local!.tablePoint(0, 1, 0).setY(0);
    for (const key of this.hud.chipKeys) {
      if (!rack.point(key, at)) continue;
      const s = this.stage.toScreen(at), s2 = this.stage.toScreen(at.clone().addScaledVector(side, rack.spread.x));
      const w = Math.max(44, Math.hypot(s2.x - s.x, s2.y - s.y) - 2);
      this.hud.placeChip(key, s.x, s.y, w, 44);
      all.top = Math.min(all.top, s.y - 24);
      all.bottom = Math.max(all.bottom, s.y + 24);
      all.left = Math.min(all.left, s.x - w / 2);
      all.right = Math.max(all.right, s.x + w / 2);
      const b = this.rackBox;
      if (s.y < b.top - 12) this.rackBox = { top: s.y, left: s.x, right: s.x };
      else if (s.y < b.top + 12) this.rackBox = { top: Math.min(b.top, s.y), left: Math.min(b.left, s.x), right: Math.max(b.right, s.x) };
    }
  }

  /** Garde les indices de ses cartes visibles au-dessus du panneau de choix, quel que soit l'écran. */
  private liftHand(dt: number): void {
    const top = this.hud.panelTop, stage = this.stage, me = stage.local;
    const h0 = this.canvas.clientHeight;
    const mid = me?.hand[Math.floor(me.hand.length / 2)];
    let want = 0;
    if (top !== null && mid && !stage.rig.bidding && stage.rig.stance === 'neutral' && !stage.rig.zoomTarget) {
      const edge = stage.toScreen(new Vector3(0, CARD_H / 2, 0).applyMatrix4(mid.matrixWorld)).y;
      want = Math.max(0, Math.min(0.13, stage.handLift + (edge - (top - Math.max(66, h0 * 0.11))) / (h0 * 2.2)));
    }
    stage.handLift += (want - stage.handLift) * (1 - Math.exp(-12 * dt));
  }

  /** État de la partie pour les essais automatisés ; passe par la vue autorisée du joueur. */
  get debug(): { mode: Mode; settled: boolean; view: SeatView | null; fps: number } {
    return { mode: this.mode, settled: this.match.settled, view: this.view, fps: Math.round(this.stage.fps) };
  }
}
