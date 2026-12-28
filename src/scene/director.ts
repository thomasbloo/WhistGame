import { MathUtils, Quaternion, Vector3 } from 'three';
import { sortHand, suitOf, type Card, type Suit } from '../engine/cards';
import { trickWinner } from '../engine/rules';
import type { SeatEvent, SeatView } from '../engine/view';
import { cardQuat, type SeatActor } from './actor';
import { CARD_H, type CardProp } from './cards/cards';
import { goal } from './characters/character';
import type { Stage } from './stage';
import { ease } from './tween';
import { TABLE } from './world/room';

export type SoundCue = 'flick' | 'slide' | 'place' | 'gather' | 'shuffle' | 'turn' | 'chime' | 'raise' | 'win' | 'lose' | 'knock' | 'chip' | 'counter' | 'voice';

const H = TABLE.height, TOP = H + 0.0012;
/** Écart entre cartes empilées : un paquet entier reste bas et ne masque pas le pli. */
const DECK_T = 0.0005;
const { clamp } = MathUtils;
/** Inclinaison des cartes du pli. */
const TILT = 0.34;
/** Retourne et talon : assez grands pour que la retourne ne paraisse pas minuscule près du pli. */
const STOCK_SCALE = 1.4;
const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);

/**
 * Met en scène les événements du moteur. Il ne connaît que la projection du joueur
 * local ; s'il est interrompu, `sync` replace tout d'après la vue courante.
 */
export class Director {
  private generation = 0;
  private pendingPickup: (() => Promise<void>) | null = null;
  private center: CardProp[] = [];
  private trick: { seat: number; prop: CardProp }[] = [];
  /** Compteurs affichés devant les sièges ; ils ne suivent que les événements publics. */
  private won: number[] = [];
  private bids: (number | null)[] = [];
  onSound: (cue: SoundCue, volume?: number) => void = () => {};
  /** Atout de la donne, public, pour désigner la carte en tête. */
  private trump: Suit | null = null;
  /** Temps d'exposition d'un pli complet, en secondes à vitesse normale. */
  trickHold = 1.5;

  constructor(private readonly stage: Stage) {}

  private get actors(): SeatActor[] {
    return this.stage.actors;
  }
  private get localSeat(): number {
    return this.stage.local?.seat ?? 0;
  }

  /** Abandonne la mise en scène en cours (revanche, retour au menu, erreur). */
  cancel(): void {
    this.generation++;
    this.stage.tweens.flush();
    this.pendingPickup = null;
  }

  async play(event: SeatEvent): Promise<void> {
    const gen = this.generation;
    const alive = () => gen === this.generation;
    switch (event.type) {
      case 'dealStarted':
        return this.deal(event, alive);
      case 'turnUp':
        await this.turnUp(event.card, alive);
        if (alive()) await this.pickup();
        return;
      case 'auctionStarted':
        return this.pickup();
      case 'auctionProposed':
        return this.placeChip(event.seat, String(event.proposal.count), event.proposal.suit);
      case 'bidPlaced':
        this.bids[event.seat] = event.value;
        return this.placeChip(event.seat, String(event.value), null);
      case 'auctionPassed':
        return this.passTurn(event.seat);
      case 'auctionWon':
        // Seul le contrat gagnant reste sur le tapis : il vaut désormais annonce.
        this.stage.clearBids(event.seat);
        this.bids[event.seat] = event.proposal.count;
        this.trump = event.proposal.suit;
        this.stage.setMedallion(event.proposal.suit, true);
        this.onSound('chime');
        this.count();
        this.react(event.seat, 'win', 0.8);
        return this.wait(1.0);
      case 'biddingClosed':
        this.onSound('knock');
        return this.wait(0.35);
      case 'cardPlayed':
        return this.playCard(event.seat, event.card, event.blind, alive);
      case 'trickWon':
        return this.collect(event.seat, alive);
      case 'dealScored': {
        const { bids, won } = event.result;
        this.actors.forEach((a, i) => {
          if (a.local) return;
          const ok = bids[i] === won[i];
          a.char.setExpression(ok ? { smile: 0.9, brow: 0.4 } : { smile: -0.6, brow: -0.4 });
          if (a.reacts && Math.random() < 0.85) window.setTimeout(() => { if (alive()) a.char.react(ok ? 'win' : 'lose'); }, 150 + Math.random() * 700);
        });
        this.onSound(bids[this.localSeat] === won[this.localSeat] ? 'win' : 'lose');
        return this.wait(0.7);
      }
      case 'matchEnded':
        this.actors.forEach((a, i) => { if (a.reacts) { if (event.winners.includes(i)) a.char.react('win'); else a.char.playEmote('applaudir'); }; });
        return this.wait(0.5);
    }
  }

  private wait(s: number): Promise<void> {
    return this.stage.tweens.wait(s);
  }

  private react(seat: number, how: 'win' | 'lose', chance: number): void {
    const a = this.actors[seat]!;
    if (a.reacts && !a.char.emoting && Math.random() < chance) a.char.react(how);
  }
  /** Fait tourner les tambours vers les valeurs publiques courantes. */
  private count(instant = false): void {
    if (this.stage.setCounters(this.won, this.bids, instant) && !instant) this.onSound('counter', 0.7);
  }

  // ————————————————————————————————————————————— Distribution

  private async deal(e: Extract<SeatEvent, { type: 'dealStarted' }>, alive: () => boolean): Promise<void> {
    const { tweens, cards } = this.stage;
    const dealer = this.actors[e.dealer]!;
    this.trump = null;
    this.stage.setMedallion(null, false);
    this.stage.setTurn(null);
    this.stage.setDealer(e.dealer, true);
    this.stage.clearBids();
    this.won = this.actors.map(() => 0);
    this.bids = this.actors.map(() => null);
    this.count();
    for (const a of this.actors) {
      a.char.setExpression({});
      a.attention = dealer.headPosition().lerp(new Vector3(0, 1.0, 0), 0.5);
      a.selected = a.focus = null;
      a.illegal.clear();
    }

    // Rassemble le paquet dans la main gauche du donneur.
    // Bord de table et avancée du buste diffèrent selon la carrure du donneur.
    const front = dealer.radius - TABLE.radius + 0.13, hs = dealer.char.build.hand;
    const deckY = H + 0.030 + 0.034 * hs;
    const deckAt = (i: number) => dealer.frame.localToWorld(new Vector3(0.095, deckY + i * DECK_T, front));
    const deckQ = cardQuat(DOWN, dealer.tablePoint(-1, 0, 0).setY(0));
    const used = cards.props.filter((p) => p.shown);
    for (const p of used) this.toRoot(p);
    for (const a of this.actors) {
      a.hand = [];
      a.piles = [];
      a.forehead = null;
    }
    this.center = [];
    this.trick = [];
    this.stage.ownCard = false;
    dealer.left = goal([0.10, deckY - 0.022 * hs, front - 0.085 * hs], [-0.25, 0.05, 1], [0.1, -1, 0.05], 'deck', 0.35);
    const deck: CardProp[] = [...used];
    if (used.length) {
      this.onSound('gather');
      await Promise.all(used.map((p, i) => tweens.move(p, { pos: deckAt(i), quat: deckQ, scale: 1 }, 0.55, { delay: Math.random() * 0.12, arc: 0.06 })));
      if (!alive()) return;
    }
    while (deck.length < 52) deck.push(cards.take());
    deck.length = 52;
    for (const [i, p] of deck.entries()) {
      p.face = null;
      p.dim = p.glow = p.bend = 0;
      p.scale.setScalar(1);
      p.position.copy(deckAt(i));
      p.quaternion.copy(deckQ);
    }
    for (const p of cards.props) if (p.shown && !deck.includes(p)) cards.release(p);

    // Mélange : deux paquets qui s'entrelacent.
    this.onSound('shuffle');
    dealer.right = goal([-0.02 - 0.03 * hs, deckY + 0.052, front - 0.01], [0.65, -0.1, 0.75], [0.1, 1, 0.1], 'pinch', 0.5);
    const sideways = dealer.tablePoint(0, 0.05, 0).setY(0);
    for (let r = 0; r < 2; r++) {
      await Promise.all([tweens.run(0.34, (k) => {
        const s = Math.sin(Math.PI * k);
        deck.forEach((p, i) => {
          p.position.copy(deckAt(i));
          p.position.addScaledVector(sideways, (i % 2 ? 0.55 : -0.25) * s);
          p.position.y += (i % 2 ? 0.03 : 0) * s;
        });
      })]);
      if (!alive()) return;
    }

    // Une carte à la fois, à partir de la gauche du donneur.
    const n = this.actors.length;
    const total = e.size * n;
    const gap = Math.min(0.17, Math.max(0.042, 2.9 / total));
    const piles: CardProp[][] = this.actors.map(() => []);
    const landings: Promise<void>[] = [];
    let k = 0;
    for (let round = 0; round < e.size; round++) {
      for (let j = 1; j <= n; j++) {
        const seat = (e.dealer + j) % n;
        const prop = deck.pop()!;
        const pile = piles[seat]!;
        const to = this.actors[seat]!.tablePoint(0.60, (Math.random() - 0.5) * 0.03, TOP + pile.length * DECK_T);
        const q = cardQuat(DOWN, this.actors[seat]!.tablePoint(-1, (Math.random() - 0.5) * 0.35, 0).setY(0));
        pile.push(prop);
        landings.push(tweens.run(0, () => {
          this.onSound('flick', 0.5);
          const dir = dealer.frame.worldToLocal(to.clone());
          dealer.right = goal([-0.05 + dir.x * 0.13, deckY + 0.045, front + 0.03 + dir.z * 0.07], [0.35 + dir.x * 0.4, -0.05, 1], [0.05, 1, 0.1], 'pinch', 0.5);
        }, k * gap).then(() => tweens.move(prop, { pos: to, quat: q }, 0.30, { ease: ease.out, arc: 0.035, spin: 2.2 })));
        k++;
      }
    }
    await Promise.all(landings);
    if (!alive()) return;

    // Le talon rejoint le centre.
    const face = this.actors[this.localSeat]!.tablePoint(-1, 0, 0).setY(0);
    const q = cardQuat(DOWN, face);
    this.center = deck;
    if (deck.length) {
      this.onSound('slide');
      await Promise.all(deck.map((p, i) => tweens.move(p, { pos: new Vector3(0, TOP + i * DECK_T, 0), quat: q }, 0.45, { arc: 0.05 })));
    }
    dealer.left = dealer.right = null;
    if (!alive()) return;
    this.pendingPickup = () => this.liftHands(piles, e.hands, e.blind, alive);
  }

  private async turnUp(card: Card, alive: () => boolean): Promise<void> {
    const { tweens } = this.stage;
    const prop = this.center[this.center.length - 1];
    if (!prop) return;
    this.onSound('turn');
    prop.face = card;
    this.trump = suitOf(card);
    const flat = cardQuat(UP, this.actors[this.localSeat]!.tablePoint(-1, 0, 0).setY(0));
    const y = TOP + (this.center.length - 1) * DECK_T + 0.001;
    const pack = this.center.slice(0, -1), from = pack.map((p) => p.scale.x);
    void tweens.run(0.6, (k) => alive() && pack.forEach((p, i) => p.scale.setScalar(from[i]! + (STOCK_SCALE - from[i]!) * ease.inOut(k))));
    await tweens.move(prop, { pos: new Vector3(0, y, 0), quat: flat, scale: STOCK_SCALE }, 0.6, { arc: 0.11 });
    if (alive()) await this.wait(0.55);
  }

  private async pickup(): Promise<void> {
    const f = this.pendingPickup;
    this.pendingPickup = null;
    await f?.();
  }

  private async liftHands(piles: CardProp[][], hands: (Card[] | null)[], blind: boolean, alive: () => boolean): Promise<void> {
    this.onSound(blind ? 'raise' : 'slide');
    for (const a of this.actors) a.attention = new Vector3(0, 1.15, 0);
    if (blind) {
      this.actors.forEach((a, s) => {
        const p = piles[s]![0]!;
        // Aucune face n'est donnée à la carte du joueur local : elle est inconnue de la scène.
        p.face = hands[s]?.[0] ?? null;
        a.startForehead(p);
        a.lookNow('attention', 3);
      });
      await this.wait(1.25);
      return;
    }
    this.actors.forEach((a, s) => this.fill(a, piles[s]!, hands[s] ?? null));
    if (!alive()) return;
    await this.wait(0.9);
  }

  /** Confie des cartes à la main d'un joueur, triées si leurs faces sont connues. */
  private fill(a: SeatActor, props: CardProp[], faces: Card[] | null): void {
    const sorted = faces ? sortHand(faces) : null;
    props.forEach((p, i) => {
      p.face = sorted ? sorted[i]! : null;
      a.fan.attach(p);
    });
    a.hand = [...props];
    a.lookNow('cards', 2.2);
  }

  private toRoot(p: CardProp): void {
    if (p.parent !== this.stage.cardRoot) this.stage.cardRoot.attach(p);
  }

  // ————————————————————————————————————————————— Annonces

  /** Tout le monde se tourne vers celui qui parle. */
  private listen(a: SeatActor): void {
    const head = a.headPosition();
    for (const o of this.actors) if (o !== a) {
      o.attention = head;
      if (Math.random() < 0.6) o.lookNow('attention', 1.6);
    }
  }
  /** Une annonce est un geste : le jeton numéroté glisse de la main vers le tapis. */
  private async placeChip(seat: number, label: string, suit: Suit | null): Promise<void> {
    const a = this.actors[seat]!;
    this.listen(a);
    a.char.playEmote('jeton');
    if (!a.local) {
      a.char.talking = 1;
      a.char.setExpression({ smile: 0.3, brow: 0.45 });
      this.onSound('voice');
    }
    this.stage.placeBid(seat, label, suit, true);
    await this.wait(0.62);
    this.onSound('chip', 0.8);
    this.count();
    await this.wait(a.local ? 0.35 : 0.5);
    a.char.talking = 0;
    if (!a.local) a.char.setExpression({});
  }
  private async passTurn(seat: number): Promise<void> {
    const a = this.actors[seat]!;
    this.listen(a);
    this.onSound('knock', 0.6);
    if (a.local) return this.wait(0.35);
    a.char.playEmote('hausser');
    this.onSound('voice');
    a.char.talking = 1;
    await this.wait(0.75);
    a.char.talking = 0;
  }

  // ————————————————————————————————————————————— Jeu d'une carte

  /** Les cartes du pli sont grossies pour rester lisibles sur un téléphone. */
  private get trickScale(): number {
    return this.actors.length <= 4 ? 1.7 : 1.55;
  }

  private slot(seat: number, order: number): { pos: Vector3; quat: Quaternion } {
    const n = this.actors.length;
    const a = this.actors[seat]!;
    const r = n <= 4 ? (a.local ? 0.275 : 0.250) : a.local ? 0.262 : 0.290;
    const pos = a.tablePoint(r, 0, TOP + 0.0004 + order * 0.0007);
    // Les cartes de côté se rapprochent du joueur local et restent dans un écran étroit.
    const me = this.stage.local;
    if (me && !a.local) {
      const right = me.tablePoint(0, 1, 0).setY(0), near = me.tablePoint(1, 0, 0).setY(0);
      const x = pos.dot(right);
      pos.addScaledVector(right, clamp(x, -0.225, 0.225) - x).addScaledVector(near, n <= 4 ? 0.04 * Math.min(1, Math.abs(x) / 0.2) : pos.dot(near) > 0.05 ? 0.09 : 0);
    }
    // Orientée vers son propriétaire, mais adoucie pour rester lisible par le joueur local.
    let d = a.angle - (this.stage.local?.angle ?? 0);
    while (d > Math.PI / 2 + 0.01) d -= Math.PI;
    while (d < -Math.PI / 2 - 0.01) d += Math.PI;
    const ang = (this.stage.local?.angle ?? 0) + d * 0.08 + (((seat * 37 + order * 17) % 7) - 3) * 0.012;
    // Inclinée vers le joueur local, bord bas posé sur le tapis : elle se lit d'un coup d'œil.
    const up = new Vector3(-Math.sin(ang), 0, -Math.cos(ang));
    const normal = UP.clone().multiplyScalar(Math.cos(TILT)).addScaledVector(up, -Math.sin(TILT));
    pos.y += (CARD_H / 2) * this.trickScale * Math.sin(TILT);
    return { pos, quat: cardQuat(normal, up) };
  }

  private async playCard(seat: number, card: Card, blind: boolean, alive: () => boolean): Promise<void> {
    const { tweens } = this.stage;
    const a = this.actors[seat]!;
    let prop: CardProp | undefined;
    if (blind) {
      prop = a.forehead ?? undefined;
      a.forehead = null;
    } else {
      const i = a.local ? a.hand.findIndex((p) => p.face === card) : Math.floor(Math.random() * a.hand.length);
      prop = a.hand[i];
      if (prop) a.hand.splice(i, 1);
    }
    a.selected = a.focus = null;
    a.illegal.clear();
    if (!prop) throw new Error('Carte introuvable dans la scène');
    for (const o of this.actors) if (o !== a) {
      o.attention = new Vector3(0, H, 0);
      o.lookNow('attention', 1.2);
    }
    a.lean = a.local ? 0 : 0.24;
    const hs = a.char.build.hand, far = a.radius - 0.52;
    const hold = (p: CardProp) => {
      // La main accompagne la carte, dans la limite de son allonge.
      const w = a.frame.worldToLocal(p.getWorldPosition(new Vector3()));
      const reach = Math.min(w.z, far);
      const m = blind && a.cardHand === 'L' ? -1 : 1;
      a[m < 0 ? 'left' : 'right'] = goal([w.x - m * 0.050 * hs, Math.max(w.y + 0.026 * hs, H + 0.04 * hs), reach - 0.105 * hs], [m * 0.42, -0.16, 0.9], [m * 0.1, 1, 0.15], 'pinch', 0.55);
    };
    const reaching = blind ? 0.05 : 0.20;
    if (!blind) hold(prop);
    await this.wait(reaching);
    if (!alive()) return;
    this.toRoot(prop);
    // Révélation : la face n'existe qu'au moment où la carte quitte le front.
    prop.face = card;
    prop.dim = 0;
    const { pos, quat } = this.slot(seat, this.trick.length);

    this.trick.push({ seat, prop });
    if (blind && a.local) {
      // Laisse un instant pour découvrir sa propre carte.
      const cam = this.stage.rig.camera;
      const front = new Vector3(0, -0.015, -0.34).applyMatrix4(cam.matrixWorld);
      const toEye = cam.position.clone().sub(front);
      this.onSound('turn');
      await tweens.move(prop, { pos: front, quat: cardQuat(toEye, new Vector3(0, 1, 0)), scale: 1 }, 0.5, { arc: 0.01 });
      prop.dim = -0.5; // éclairée pour elle-même, le temps de la découverte
      if (!alive()) return;
      await this.wait(0.7);
    }
    const from = { p: prop.position.clone(), q: prop.quaternion.clone(), s: prop.scale.x };
    this.onSound('slide', 0.5);
    await tweens.run(blind ? 0.6 : 0.46, (k) => {
      const t = ease.inOut(k);
      prop.position.lerpVectors(from.p, pos, t);
      prop.position.y += Math.sin(Math.PI * t) * 0.055;
      prop.quaternion.slerpQuaternions(from.q, quat, Math.min(1, t * 1.15));
      prop.scale.setScalar(from.s + (this.trickScale - from.s) * t);
      prop.bend = 0.3 * (1 - t);
      prop.glow *= 0.8;
      prop.dim *= 0.85;
      if (k < 0.86) hold(prop);
    }, 0, prop);
    if (!alive()) return;
    prop.glow = prop.bend = prop.dim = 0;
    this.showLeader();
    this.onSound('place');
    a.right = a.left = null;
    a.lean = 0;

    await this.wait(0.12);
  }

  /** Un liseré doré suit la carte qui gagnerait le pli en l'état. */
  private showLeader(): void {
    this.stage.ownCard = this.trick.some((t) => t.seat === this.localSeat);
    const best = this.trick.length > 1 ? trickWinner(this.trick.map((t) => ({ seat: t.seat, card: t.prop.face! })), this.trump).seat : null;
    for (const t of this.trick) t.prop.glow = t.seat === best ? 0.7 : 0;
  }

  private async collect(winner: number, alive: () => boolean): Promise<void> {
    const { tweens } = this.stage;
    const a = this.actors[winner]!;
    const trick = this.trick;
    const best = trick.find((t) => t.seat === winner)!.prop;
    this.onSound('chime', 0.7);
    for (const o of this.actors) {
      o.attention = a.headPosition();
      o.lookNow('attention', 1.5);
    }
    a.char.setExpression({ smile: 0.7, brow: 0.3 });
    this.won[winner] = (this.won[winner] ?? 0) + 1;
    this.count();
    const bid = this.bids[winner] ?? null;
    if (bid !== null) this.react(winner, this.won[winner]! > bid ? 'lose' : 'win', this.won[winner]! >= bid ? 0.55 : 0.18);
    const y0 = best.position.y;
    await tweens.run(this.trickHold, (k) => {
      best.glow = Math.min(1, k * 6) * (0.75 + 0.25 * Math.sin(k * 14));
      best.position.y = y0 + 0.010 * Math.min(1, k * 8);
      for (const t of trick) if (t.prop !== best) t.prop.dim = 0.32 * Math.min(1, k * 5);
    });
    if (!alive()) return;
    this.trick = [];
    this.stage.ownCard = false;
    // Le gagnant ramasse et empile le pli devant lui.
    a.lean = a.local ? 0 : 0.26;
    a.right = goal([-0.06, a.char.palmOn(H) + 0.012, a.radius - 0.60], [0.25, -0.05, 1], [0.05, 1, 0.1], 'rest', 0.5);
    this.onSound('gather');
    const mid = a.tablePoint(0.42, 0, TOP);
    const q = cardQuat(DOWN, a.tablePoint(-1, 0, 0).setY(0));
    await Promise.all(trick.map((t, i) => tweens.move(t.prop, { pos: mid.clone().setY(TOP + i * DECK_T), quat: q, scale: 0.9 }, 0.34, { arc: 0.05, delay: i * 0.02 })));
    if (!alive()) return;
    a.right = goal([-0.24, a.char.palmOn(H) + 0.008, a.radius - 0.78], [0.2, -0.05, 1], [0.05, 1, 0.1], 'rest', 0.5);
    await Promise.all(trick.map((t, i) => {
      t.prop.dim = t.prop.glow = 0;
      const spot = this.pileSpot(a, a.piles.length, i);
      return tweens.move(t.prop, spot, 0.32, { ease: ease.out });
    }));
    a.piles.push(trick.map((t) => t.prop));
    a.right = null;
    a.lean = 0;
    a.char.setExpression({});

  }

  /** Paquets de plis empilés en quinconce, à droite du joueur. */
  private pileSpot(a: SeatActor, trick: number, i: number): { pos: Vector3; quat: Quaternion; scale: number } {
    const n = this.actors.length;
    const pos = a.tablePoint(a.local ? 0.66 : 0.70, 0.27 + (trick % 5) * 0.012, TOP + (trick * n + i) * DECK_T);
    const turn = trick % 2 ? 0.55 : -0.05;
    const f = a.tablePoint(-1, 0, 0).setY(0).applyAxisAngle(UP, turn + i * 0.01);
    return { pos, quat: cardQuat(DOWN, f), scale: 0.82 };
  }

  // ————————————————————————————————————————————— Remise en place instantanée

  /** Reconstruit toute la table à partir de la vue autorisée (reprise, erreur, onglet réveillé). */
  sync(view: SeatView): void {
    const { cards } = this.stage;
    this.cancel();
    cards.reset();
    this.center = [];
    this.trick = [];
    this.stage.setDealer(view.dealer, false);
    this.trump = view.trump;
    this.stage.setMedallion(view.turnUp === null && view.trump !== null ? view.trump : null, false);
    this.stage.clearBids();
    this.won = [...view.won];
    this.bids = [...view.bids];
    const auctionBest = view.auction?.best ?? null;
    if (view.phase === 'auction') {
      for (const e of view.auction!.entries) if (e.proposal) this.stage.placeBid(e.seat, String(e.proposal.count), e.proposal.suit, false);
    } else view.bids.forEach((b, i) => { if (b !== null) this.stage.placeBid(i, String(b), auctionBest?.seat === i ? auctionBest.suit : null, false); });
    this.count(true);
    const local = this.actors[this.localSeat]!;
    const face = local.tablePoint(-1, 0, 0).setY(0);
    if (view.turnUp !== null) {
      for (let i = 0; i <= view.stockCount; i++) {
        const p = cards.take();
        const last = i === view.stockCount;
        p.position.set(0, TOP + i * DECK_T, 0);
        p.quaternion.copy(cardQuat(last ? UP : DOWN, face));
        p.scale.setScalar(STOCK_SCALE);
        if (last) p.face = view.turnUp;
        this.center.push(p);
      }
    }
    for (const a of this.actors) {
      a.hand = [];
      a.piles = [];
      a.forehead = null;
      a.right = a.left = null;
      a.lean = 0;
      a.selected = a.focus = null;
      a.char.talking = 0;
      const known = view.hands[a.seat] ?? null;
      const count = view.counts[a.seat]!;
      if (view.blind) {
        if (count > 0) {
          const p = cards.take();
          p.face = known?.[0] ?? null;
          p.position.copy(a.headPosition());
          a.startForehead(p);
        }
      } else {
        const props = Array.from({ length: count }, () => cards.take());
        for (const p of props) p.position.copy(a.fan.getWorldPosition(new Vector3()));
        this.fill(a, props, known);
      }
    }
    for (const t of view.tricks) {
      const a = this.actors[t.winner]!;
      const pile = t.cards.map((_, i) => {
        const p = cards.take();
        const s = this.pileSpot(a, a.piles.length, i);
        p.position.copy(s.pos);
        p.quaternion.copy(s.quat);
        p.scale.setScalar(s.scale);
        return p;
      });
      a.piles.push(pile);
    }
    view.trick.forEach((t, i) => {
      const p = cards.take();
      p.face = t.card;
      const s = this.slot(t.seat, i);
      p.position.copy(s.pos);
      p.quaternion.copy(s.quat);
      p.scale.setScalar(this.trickScale);
      this.trick.push({ seat: t.seat, prop: p });
    });
    this.showLeader();
  }

  /** Attitude du joueur dont c'est le tour. */
  spotlight(seat: number | null, thinking: boolean): void {
    this.stage.setTurn(seat);
    if (seat === null) return;
    const a = this.actors[seat]!;
    const head = a.local ? this.stage.rig.eye() : a.headPosition();
    for (const o of this.actors) if (o !== a) o.attention = head;
    if (!a.local && thinking) {
      a.lookNow('cards', 1.4);
      a.char.setExpression({ brow: -0.25, squint: 0.2, smile: 0 });
      if (a.reacts && Math.random() < 0.12) a.char.playEmote(Math.random() < 0.5 ? 'reflechir' : a.char.member.signature?.emote ?? 'reflechir');
    }
  }
  relax(seat: number): void {
    this.actors[seat]?.char.setExpression({});
  }
}
