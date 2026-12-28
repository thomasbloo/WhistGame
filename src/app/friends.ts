import { blocked, normalize, siteServer } from '../net/address';
import { Link, type LinkStatus, type Ticket } from '../net/link';
import { PROTOCOL, cleanCode, type Decor, type Look, type RoomInfo, type ServerMessage, type TableOptions } from '../net/protocol';
import { rotateList } from '../net/rotate';
import type { SeatView } from '../engine/view';
import { fill, h } from '../ui/dom';
import { entryScreen, lobbyScreen, type EntryScreen, type LobbyScreen } from '../ui/friends';
import { finalScreen, openDialog } from '../ui/screens';
import { PLAYABLE } from '../scene/characters/cast';
import type { Emote } from '../scene/characters/emotes';
import type { Game } from './game';
import { OnlineMatch } from './online';
import * as store from './store';

/** Cadence du décor envoyé : assez pour une marche fluide, sans inonder la table. */
const STEP = 0.12, LOOK = 0.25;

/** Parcours entre amis : connexion, salle d'attente, arrivée à table, revanche et retour après coupure. */
export class Friends {
  readonly match: OnlineMatch;
  room: RoomInfo | null = null;
  private link: Link | null = null;
  private site: string | null = null;
  /** Serveur imposé par un lien d'invitation. */
  private readonly given: string | null;
  private entry: EntryScreen | null = null;
  private lobby: LobbyScreen | null = null;
  private readonly banner = h('div.banner', { role: 'status', hidden: true });
  /** Salle en cours d'installation, puis assise du joueur et de ses amis. */
  private installing: Promise<void> = Promise.resolve();
  private installed = false;
  private readonly sitting: Promise<void>[] = [];
  private clock = 0;
  private sent = { x: 0, z: 0, yaw: 0, pitch: 0 };
  private ended: SeatView | null = null;

  constructor(private readonly g: Game, params: URLSearchParams) {
    this.given = normalize(params.get('serveur') ?? '');
    this.match = new OnlineMatch(g.stage, g.director, {
      view: (v, settled) => g.onView(v, settled),
      event: (e, v) => {
        // La donne suivante est partie : le bilan encore ouvert s'efface.
        if (e.type === 'dealStarted') g.show();
        g.onEvent(e, v);
      },
      dealEnd: (v) => g.onDealEnd(v),
      matchEnd: (v) => {
        this.ended = v;
        g.onMatchEnd(v);
      },
      refused: (m) => g.refused(m),
    }, (m) => this.link?.send(m) ?? false, () => this.settle());
  }
  mount(ui: HTMLElement): void {
    ui.append(this.banner);
  }

  // ————————————————————————————————————————————— Serveur

  async findServer(): Promise<void> {
    this.site = await siteServer();
  }
  get server(): string | null {
    return this.given ?? normalize(store.loadServer()) ?? this.site;
  }
  /** Champ des réglages. */
  serverField(done: () => void): { value: string; site: boolean; set(v: string): string } {
    return {
      value: store.loadServer(), site: this.site !== null,
      set: (v) => {
        const s = normalize(v);
        if (v.trim() && !s) return 'Cette adresse n’est pas valable. Exemple : wss://parties.exemple.fr';
        store.saveServer(v.trim());
        done();
        if (!s) return this.site ? 'Serveur du site utilisé.' : 'Aucun serveur : seul le jeu contre les bots est proposé.';
        return blocked(s) ? 'Ce site est sécurisé : il lui faut une adresse en wss://.' : 'Adresse enregistrée. « Jouer entre amis » est au menu.';
      },
    };
  }
  /** Table quittée sans le vouloir, encore réservée. */
  get ticket(): Ticket | null {
    return store.loadTicket();
  }
  get active(): boolean {
    return this.room !== null;
  }

  // ————————————————————————————————————————————— Entrée

  open(code = ''): void {
    const { g } = this;
    if (!this.server) {
      openDialog('Jouer entre amis', [h('p', null, 'Cette invitation mène à une table en ligne, mais aucun serveur de parties n’est configuré ici. Demande un nouveau lien, ou l’adresse du serveur, à la personne qui t’invite.')]);
      return;
    }
    g.toSetup();
    this.entry = entryScreen({ name: store.loadName(), code }, {
      ui: () => g.sound('ui'),
      back: () => { this.end(); g.backToMenu(); },
      create: (name) => this.connect((look) => ({ t: 'creer', v: PROTOCOL, name, look, options: this.wanted() }), name),
      join: (name, c) => this.connect((look) => ({ t: 'rejoindre', v: PROTOCOL, code: cleanCode(c) ?? '', name, look }), name),
    });
    g.show(this.entry.root);
  }
  private wanted(): TableOptions {
    const { place, felt, players, maxHand, mode, forehead, level } = this.g.setup;
    return { place, felt, players, maxHand, mode, forehead, level };
  }
  private connect(first: (look: Look) => Parameters<Link['start']>[0], name: string): void {
    const server = this.server!;
    store.saveName(name.trim());
    if (blocked(server)) return this.entry!.say('Le serveur choisi n’accepte pas les pages sécurisées. Il lui faut une adresse en wss://.');
    this.entry!.say('Connexion…', true);
    // Première visite : un personnage au hasard, pour ne pas s'asseoir face à son double.
    if (!store.hasSetup()) {
      const who = PLAYABLE[Math.floor(Math.random() * PLAYABLE.length)]!;
      this.g.setup = { ...this.g.setup, avatar: who.id, outfit: who.outfit };
      store.saveSetup(this.g.setup);
    }
    this.dial(server).start(first({ id: this.g.setup.avatar, outfit: this.g.setup.outfit }));
  }
  private dial(server: string): Link {
    this.link?.close();
    return (this.link = new Link(server, {
      message: (m) => this.hear(m), status: (s) => this.status(s),
      unreachable: () => {
        const text = 'Le serveur de parties ne répond pas. Vérifie ta connexion et réessaie.';
        if (this.entry) this.entry.say(text);
        else this.farewell('Table injoignable', text, false);
      },
    }));
  }
  /** Retour à la table quittée par accident. */
  back(): void {
    const t = this.ticket;
    if (!t) return;
    this.g.toSetup();
    this.entry = null;
    this.say(`Retour à la table ${t.code}…`);
    this.dial(t.server).resume(t);
  }

  private say(text: string | null): void {
    this.banner.hidden = text === null;
    fill(this.banner, text);
  }
  private status(s: LinkStatus): void {
    if (s === 'coupee') this.say('Connexion perdue. Je te ramène à ta place…');
  }

  // ————————————————————————————————————————————— Messages du serveur

  private hear(m: ServerMessage): void {
    switch (m.t) {
      case 'bienvenue': {
        this.link!.seated(m.room.code, m.token);
        store.saveTicket({ server: this.link!.server, code: m.room.code, token: m.token });
        // L'invitation a servi : recharger la page ne doit pas ramener au formulaire.
        const u = new URL(location.href);
        if (u.searchParams.has('salon')) {
          u.searchParams.delete('salon');
          history.replaceState(null, '', u);
        }
        this.say(null);
        this.entry = null;
        // Retour en pleine partie : la salle est réinstallée avant l'état du siège.
        if (m.room.phase !== 'salon' && this.room?.phase !== m.room.phase) this.installed = false;
        return this.setRoom(m.room);
      }
      case 'salon': return this.setRoom(m.room);
      case 'partie':
        this.ended = null;
        this.g.show();
        return this.match.begin(m.view, m.events);
      case 'coup': return this.match.push(m.view, m.events);
      case 'attente': {
        const names = m.seats.map((i) => this.room?.seats[i]?.name).filter(Boolean);
        if (names.length) this.g.hud.say(`On attend ${names.join(' et ')}.`, 6);
        return;
      }
      case 'decor': return this.friend(m.seat, m.d);
      case 'refus': return this.refused(m.message, m.fatal);
      case 'fin': return this.farewell(m.reason === 'remplace' ? 'Table ouverte ailleurs' : 'Table fermée', m.message, m.reason !== 'remplace');
      default:
    }
  }
  private refused(message: string, fatal: boolean): void {
    if (this.entry) {
      this.link?.close();
      return this.entry.say(message);
    }
    if (fatal) return this.farewell('Table fermée', message, true);
    if (this.lobby) return this.lobby.say(message);
    this.match.refused(message);
  }
  /** Fin de la visite décidée ailleurs : retour au menu, avec l'explication. */
  private farewell(title: string, text: string, forget: boolean): void {
    this.end(forget);
    openDialog(title, [h('p', null, text)]);
    void this.g.home();
  }
  /** Oublie la table sans toucher à l'écran. */
  end(forget = true): void {
    if (this.room && forget) this.link?.send({ t: 'quitter' });
    if (forget && (this.room || !this.entry)) store.saveTicket(null);
    this.link?.close();
    this.link = null;
    this.room = null;
    this.entry = this.lobby = null;
    this.installed = false;
    this.ended = null;
    this.match.stop();
    this.say(null);
  }

  private setRoom(r: RoomInfo): void {
    const old = this.room;
    this.room = r;
    if (r.phase === 'salon') {
      if (old && old.phase !== 'salon') return void this.g.curtain(async () => { this.match.stop(); this.installed = false; await this.g.showMenu(false); this.showLobby(); });
      if (this.lobby) this.lobby.update(r);
      else this.showLobby();
      const mine = r.seats[r.you]!.look, was = old?.seats[old.you]?.look;
      if (!was || was.id !== mine.id || was.outfit !== mine.outfit) this.g.present(mine);
      if (!old || old.options.felt !== r.options.felt || old.options.place !== r.options.place) void this.g.setDecor(r.options.place, r.options.felt);
      return;
    }
    this.lobby = null;
    if (!this.installed) {
      this.installed = true;
      this.installing = this.install(r);
    }
    this.presence(r);
    if (this.ended && old && old.seats[old.you]?.host !== r.seats[r.you]?.host && this.finalShown) this.showFinal(this.ended);
  }
  private presence(r: RoomInfo): void {
    const seats = rotateList(r.seats, r.you);
    this.g.hud.setPresence(seats.map((s) => s.who));
    // Pendant l'installation, les sièges de la scène appartiennent peut-être encore à la partie précédente.
    void this.installing.then(() => { for (const a of this.g.stage.actors) a.human = this.room === r && seats[a.seat]?.who === 'humain'; });
  }

  // ————————————————————————————————————————————— Salle d'attente

  private showLobby(): void {
    const { g } = this, r = this.room;
    if (!r) return;
    g.toSetup();
    this.lobby = lobbyScreen(r, {
      ui: () => g.sound('ui'),
      leave: () => { g.sound('ui'); this.end(); g.backToMenu(); },
      profile: (name, look) => {
        store.saveName(name.trim());
        g.setup = { ...g.setup, avatar: look.id, outfit: look.outfit };
        store.saveSetup(g.setup);
        this.link?.send({ t: 'profil', name, look });
      },
      seat: (seat) => this.link?.send({ t: 'siege', seat }),
      ready: (ready) => this.link?.send({ t: 'pret', ready }),
      options: (options) => {
        g.setup = { ...g.setup, ...options };
        store.saveSetup(g.setup);
        this.link?.send({ t: 'options', options });
      },
      launch: () => this.link?.send({ t: 'lancer' }),
      emote: (e) => g.stage.previewEmote(e),
      invite: () => this.invite(),
    });
    g.show(this.lobby.root);
    g.present(r.seats[r.you]!.look);
    void g.setDecor(r.options.place, r.options.felt);
  }
  private async invite(): Promise<string> {
    const u = new URL(location.href);
    u.search = u.hash = '';
    u.searchParams.set('salon', this.room!.code);
    if (this.link!.server !== this.site) u.searchParams.set('serveur', this.link!.server);
    const data = { title: 'Whist Game', text: `Rejoins ma table de whist, code ${this.room!.code}.`, url: u.href };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share(data);
        return '';
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return '';
      }
    }
    try {
      await navigator.clipboard.writeText(u.href);
      return 'Lien copié. Envoie-le à tes amis.';
    } catch {
      // Page sans accès au presse-papiers (http) : le lien reste à copier à la main.
      const field = h('input.field', { type: 'text', readonly: true, value: u.href, 'aria-label': 'Lien d’invitation' }) as HTMLInputElement;
      openDialog('Inviter des amis', [h('p', null, 'Copie ce lien et envoie-le :'), field]);
      field.select();
      return '';
    }
  }

  // ————————————————————————————————————————————— Arrivée à table

  private async install(r: RoomInfo): Promise<void> {
    const seats = rotateList(r.seats, r.you), walking = r.phase === 'installation';
    this.sitting.length = 0;
    await this.g.curtain(async () => {
      await this.g.installOnline(seats.map((s) => s.look), seats.map((s, i) => (i === 0 ? 'Toi' : s.name)), r.options, r.you);
      if (!walking || this.room === null) return;
      // Rang d'arrivée identique pour tous, d'après la chaise dans la salle.
      const people = r.seats.map((s, i) => (s.who === 'humain' ? i : -1)).filter((i) => i >= 0), n = r.seats.length;
      for (const [rank, i] of people.entries()) {
        const seat = (i - r.you + n) % n;
        if (seat === 0) this.g.walkIn(rank);
        else this.g.stage.friendOnFoot(seat, rank);
      }
      // Une connexion rétablie pendant l'installation : la table a pu commencer sans nous.
      if (this.g.mode !== 'walk') this.g.walkIn(0);
    });
  }
  /** Le joueur va s'asseoir : ses amis le voient partir, et la partie commence quand tous y sont. */
  sit(done: Promise<void>): void {
    this.link?.send({ t: 'decor', d: { k: 'assis' } });
    this.sitting.push(done);
    void done.then(() => { if (this.room?.phase === 'installation') this.g.hud.waiting('On attend que tout le monde soit assis…'); });
  }
  /** Prêt à montrer la partie : salle installée, chacun sur sa chaise. */
  private async settle(): Promise<void> {
    await this.installing;
    const { g } = this;
    if (g.mode === 'table' || !this.room) return;
    // Les derniers finissent de s'asseoir ; quelqu'un qui traîne est installé d'office.
    if (g.mode === 'sitting') await Promise.race([Promise.all(this.sitting), new Promise((r) => setTimeout(r, 6000))]);
    if (!this.room) return;
    g.stage.seatEveryone();
    g.atTable();
  }

  private friend(from: number, d: Decor): void {
    const r = this.room;
    if (!r || r.phase === 'salon') return;
    const n = r.seats.length, seat = (from - r.you + n) % n;
    void this.installing.then(() => {
      const { stage } = this.g, a = stage.actors[seat];
      if (this.room !== r && this.room?.phase === 'salon' || !a || a.local) return;
      if (d.k === 'pas') stage.friendStep(seat, d.x, d.z, d.yaw);
      else if (d.k === 'assis') this.sitting.push(stage.friendSits(seat, () => this.g.sound('chair', 0.6)));
      else if (d.k === 'regard') stage.friendGaze(seat, d.yaw, d.pitch);
      else this.g.friendEmote(a, d.emote);
    });
  }
  emote(emote: Emote): void {
    this.link?.send({ t: 'decor', d: { k: 'emote', emote } });
  }
  /** Position et regard du joueur, envoyés seulement quand ils changent. */
  tick(dt: number): void {
    if (!this.room || !this.link) return;
    this.clock += dt;
    const { stage, mode } = this.g, s = this.sent;
    if (mode === 'walk' && this.clock >= STEP) {
      this.clock = 0;
      const p = stage.local!.char.root;
      const yaw = p.rotation.y % (Math.PI * 2);
      if (Math.hypot(p.position.x - s.x, p.position.z - s.z) < 0.03 && Math.abs(yaw - s.yaw) < 0.12) return;
      Object.assign(s, { x: p.position.x, z: p.position.z, yaw });
      const round = (v: number) => Math.round(v * 100) / 100;
      this.link.send({ t: 'decor', d: { k: 'pas', x: round(s.x), z: round(s.z), yaw: round(yaw), v: 1 } });
    } else if (mode === 'table' && this.clock >= LOOK) {
      this.clock = 0;
      const g = stage.gaze();
      if (!g || (Math.abs(g.yaw - s.yaw) < 0.06 && Math.abs(g.pitch - s.pitch) < 0.06)) return;
      Object.assign(s, g);
      this.link.send({ t: 'decor', d: { k: 'regard', yaw: Math.round(g.yaw * 100) / 100, pitch: Math.round(g.pitch * 100) / 100 } });
    }
  }

  // ————————————————————————————————————————————— Fin de partie

  private get finalShown(): boolean {
    return document.querySelector('.board.final') !== null;
  }
  showFinal(v: SeatView): void {
    const { g } = this, r = this.room, host = r?.seats[r.you]?.host ?? false;
    g.show(finalScreen(v, {
      rematch: host ? () => { g.sound('ui'); this.link?.send({ t: 'revanche' }); } : null,
      lobby: host ? () => { g.sound('ui'); this.link?.send({ t: 'salon' }); } : undefined,
      home: () => { g.sound('ui'); this.end(); void g.home(); },
      notebook: () => g.notebook(),
      note: host ? undefined : `${r?.seats.find((s) => s.host)?.name ?? 'L’hôte'} peut lancer la revanche.`,
    }));
  }
}
