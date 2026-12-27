import { fullDeck, suitOf, type Card, type Suit } from './cards';
import { Rng } from './rng';
import {
  HOUSE_RULES, forbiddenBid, isBlindDeal, legalCards, maxHandSize, roundSequence, scoreDelta, trickWinner,
  type BotLevel, type ForeheadMode, type PlayedCard, type RoundMode,
} from './rules';

export const STATE_VERSION = 1;

export interface PlayerInfo {
  name: string;
  kind: 'human' | 'bot';
  level: BotLevel;
}

export interface MatchConfig {
  players: PlayerInfo[];
  maxHand: number;
  mode: RoundMode;
  forehead: ForeheadMode;
}

export interface Proposal {
  count: number;
  suit: Suit;
}

export interface AuctionEntry {
  seat: number;
  proposal: Proposal | null;
}

export interface Trick {
  leader: number;
  cards: PlayedCard[];
  winner: number;
}

export interface DealResult {
  dealIndex: number;
  size: number;
  dealer: number;
  trump: Suit | null;
  bids: number[];
  won: number[];
  deltas: number[];
  totals: number[];
}

export type Phase = 'auction' | 'bidding' | 'playing' | 'dealEnd' | 'matchEnd';

export interface DealState {
  index: number;
  size: number;
  dealer: number;
  blind: boolean;
  hands: Card[][];
  stock: Card[];
  turnUp: Card | null;
  trump: Suit | null;
  auction: { entries: AuctionEntry[]; best: (Proposal & { seat: number }) | null } | null;
  firstBidder: number;
  bids: (number | null)[];
  leader: number;
  active: number;
  trick: PlayedCard[];
  tricks: Trick[];
  won: number[];
}

/** État complet et autoritaire. Contient des secrets : ne jamais le transmettre tel quel. */
export interface MatchState {
  version: number;
  config: MatchConfig;
  rng: number;
  sequence: number[];
  phase: Phase;
  scores: number[];
  history: DealResult[];
  deal: DealState;
  /** Nombre d'actions validées ; sert à refuser les actions périmées ou dupliquées. */
  revision: number;
}

export type Action =
  | { type: 'auction'; seat: number; proposal: Proposal | null }
  | { type: 'bid'; seat: number; value: number }
  | { type: 'play'; seat: number; card: Card }
  | { type: 'playBlind'; seat: number }
  | { type: 'nextDeal' };

export type GameEvent =
  | { type: 'dealStarted'; index: number; size: number; dealer: number; blind: boolean; hands: Card[][]; auction: boolean }
  | { type: 'turnUp'; card: Card; trump: Suit }
  | { type: 'auctionStarted'; seat: number }
  | { type: 'auctionProposed'; seat: number; proposal: Proposal }
  | { type: 'auctionPassed'; seat: number }
  | { type: 'auctionWon'; seat: number; proposal: Proposal }
  | { type: 'bidPlaced'; seat: number; value: number }
  | { type: 'biddingClosed'; leader: number; total: number }
  | { type: 'cardPlayed'; seat: number; card: Card; blind: boolean }
  | { type: 'trickWon'; seat: number; card: Card; index: number }
  | { type: 'dealScored'; result: DealResult }
  | { type: 'matchEnded'; scores: number[]; winners: number[] };

export type RuleErrorCode =
  | 'phase' | 'tour' | 'revision' | 'valeur' | 'annonce-interdite' | 'enchere-insuffisante'
  | 'ouverture-obligatoire' | 'carte-absente' | 'fournir' | 'carte-cachee' | 'config';

export class RuleError extends Error {
  constructor(public readonly code: RuleErrorCode, message: string) {
    super(message);
    this.name = 'RuleError';
  }
}

const fail = (code: RuleErrorCode, message: string): never => {
  throw new RuleError(code, message);
};

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export const nextSeat = (seat: number, players: number): number => (seat + 1) % players;

export interface MatchOptions {
  seed: number;
  /** Impose le premier donneur (tests, développement) au lieu du tirage au sort. */
  firstDealer?: number;
  /** Commence à cette position de la séquence (accès directs de développement). */
  startAt?: number;
}

export interface Transition {
  state: MatchState;
  events: GameEvent[];
}

export function validateConfig(config: MatchConfig): void {
  const p = config.players.length;
  if (p < HOUSE_RULES.minPlayers || p > HOUSE_RULES.maxPlayers) {
    fail('config', `Il faut entre ${HOUSE_RULES.minPlayers} et ${HOUSE_RULES.maxPlayers} joueurs.`);
  }
  if (!isInt(config.maxHand, 1, maxHandSize(p))) {
    fail('config', `Le maximum de cartes doit être compris entre 1 et ${maxHandSize(p)}.`);
  }
}

export function createMatch(config: MatchConfig, options: MatchOptions): Transition {
  validateConfig(config);
  const p = config.players.length;
  const rng = new Rng(options.seed);
  const firstDealer = options.firstDealer ?? rng.int(p);
  const sequence = roundSequence(config.maxHand, config.mode);
  const startAt = options.startAt ?? 0;
  const dealer = (firstDealer + startAt) % p;
  const events: GameEvent[] = [];
  const deal = startDeal(config, sequence, startAt, dealer, rng, events);
  const state: MatchState = {
    version: STATE_VERSION,
    config,
    rng: rng.state,
    sequence,
    phase: deal.auction ? 'auction' : 'bidding',
    scores: new Array<number>(p).fill(0),
    history: [],
    deal,
    revision: 0,
  };
  return { state, events };
}

function startDeal(
  config: MatchConfig, sequence: number[], index: number, dealer: number, rng: Rng, events: GameEvent[],
): DealState {
  const p = config.players.length;
  const size = sequence[index]!;
  const deck = rng.shuffle(fullDeck());
  const hands: Card[][] = Array.from({ length: p }, () => []);
  let top = 0;
  // Une carte à la fois, en commençant à la gauche du donneur, dans le sens du jeu.
  for (let round = 0; round < size; round++) {
    for (let k = 1; k <= p; k++) hands[(dealer + k) % p]!.push(deck[top++]!);
  }
  const exhausted = p * size === deck.length;
  const turnUp = exhausted ? null : deck[top]!;
  const stock = deck.slice(top + 1);
  const first = nextSeat(dealer, p);
  const blind = isBlindDeal(size, index, config.forehead);
  events.push({
    type: 'dealStarted', index, size, dealer, blind, hands: hands.map((h) => [...h]), auction: exhausted,
  });
  if (turnUp !== null) events.push({ type: 'turnUp', card: turnUp, trump: suitOf(turnUp) });
  else events.push({ type: 'auctionStarted', seat: first });
  return {
    index, size, dealer, blind, hands, stock, turnUp,
    trump: turnUp === null ? null : suitOf(turnUp),
    auction: exhausted ? { entries: [], best: null } : null,
    firstBidder: first,
    bids: new Array<number | null>(p).fill(null),
    leader: first,
    active: first,
    trick: [],
    tricks: [],
    won: new Array<number>(p).fill(0),
  };
}

/** Annonce interdite au siège actif s'il est le dernier à parler, sinon null. */
export function forbiddenForActive(deal: DealState): number | null {
  const others = deal.bids.filter((b): b is number => b !== null);
  if (others.length !== deal.bids.length - 1) return null;
  return forbiddenBid(deal.size, others);
}

export function auctionMinimum(deal: DealState): number {
  return deal.auction?.best ? deal.auction.best.count + 1 : HOUSE_RULES.auctionMinimumOpening;
}

/**
 * Applique une action validée. Fonction pure : l'état reçu n'est jamais modifié.
 * `expectedRevision` permet de refuser une action périmée ou envoyée deux fois.
 */
export function applyAction(prev: MatchState, action: Action, expectedRevision?: number): Transition {
  if (expectedRevision !== undefined && expectedRevision !== prev.revision) {
    fail('revision', 'Cette action ne correspond plus à l’état de la partie.');
  }
  const state: MatchState = structuredClone(prev);
  const events: GameEvent[] = [];
  const { deal } = state;
  const p = state.config.players.length;

  if (action.type === 'nextDeal') {
    if (state.phase !== 'dealEnd') fail('phase', 'La donne n’est pas terminée.');
    const rng = new Rng(state.rng);
    const next = startDeal(state.config, state.sequence, deal.index + 1, nextSeat(deal.dealer, p), rng, events);
    state.rng = rng.state;
    state.deal = next;
    state.phase = next.auction ? 'auction' : 'bidding';
    state.revision++;
    return { state, events };
  }

  if (action.seat !== deal.active) fail('tour', 'Ce n’est pas à ce joueur de jouer.');

  switch (action.type) {
    case 'auction':
      if (state.phase !== 'auction') fail('phase', 'Il n’y a pas d’enchère en cours.');
      applyAuction(state, action.seat, action.proposal, events);
      break;
    case 'bid':
      if (state.phase !== 'bidding') fail('phase', 'Ce n’est pas le moment d’annoncer.');
      applyBid(state, action.seat, action.value, events);
      break;
    case 'play':
      if (state.phase !== 'playing') fail('phase', 'Ce n’est pas le moment de jouer.');
      if (deal.blind) fail('carte-cachee', 'Cette carte se pose sans être regardée.');
      applyPlay(state, action.seat, action.card, events);
      break;
    case 'playBlind':
      if (state.phase !== 'playing' || !deal.blind) fail('phase', 'Aucune carte cachée à poser.');
      applyPlay(state, action.seat, deal.hands[action.seat]![0]!, events);
      break;
  }
  state.revision++;
  return { state, events };
}

function applyAuction(state: MatchState, seat: number, proposal: Proposal | null, events: GameEvent[]): void {
  const { deal } = state;
  const p = deal.bids.length;
  const auction = deal.auction!;
  if (proposal === null) {
    if (!auction.best) fail('ouverture-obligatoire', 'Le premier joueur doit proposer une couleur et un nombre.');
    auction.entries.push({ seat, proposal: null });
    events.push({ type: 'auctionPassed', seat });
  } else {
    if (!isInt(proposal.suit, 0, 3) || !isInt(proposal.count, 0, deal.size)) {
      fail('valeur', `La proposition doit être comprise entre 0 et ${deal.size}.`);
    }
    if (proposal.count < auctionMinimum(deal)) {
      fail('enchere-insuffisante', `Il faut proposer au moins ${auctionMinimum(deal)} plis.`);
    }
    const clean: Proposal = { count: proposal.count, suit: proposal.suit };
    auction.entries.push({ seat, proposal: clean });
    auction.best = { ...clean, seat };
    events.push({ type: 'auctionProposed', seat, proposal: clean });
  }
  const best = auction.best!;
  const finished = auction.entries.length === p * HOUSE_RULES.auctionPasses || best.count === deal.size;
  if (!finished) {
    deal.active = nextSeat(seat, p);
    return;
  }
  deal.trump = best.suit;
  deal.bids[best.seat] = best.count;
  deal.firstBidder = best.seat;
  if (HOUSE_RULES.auctionWinnerLeads) deal.leader = best.seat;
  deal.active = nextSeat(best.seat, p);
  state.phase = 'bidding';
  events.push({ type: 'auctionWon', seat: best.seat, proposal: { count: best.count, suit: best.suit } });
}

function applyBid(state: MatchState, seat: number, value: number, events: GameEvent[]): void {
  const { deal } = state;
  if (!isInt(value, 0, deal.size)) fail('valeur', `L’annonce doit être comprise entre 0 et ${deal.size}.`);
  if (forbiddenForActive(deal) === value) {
    fail('annonce-interdite', `Annonce ${value} interdite : le total ferait exactement ${deal.size}.`);
  }
  deal.bids[seat] = value;
  events.push({ type: 'bidPlaced', seat, value });
  if (deal.bids.every((b) => b !== null)) {
    state.phase = 'playing';
    deal.active = deal.leader;
    events.push({
      type: 'biddingClosed', leader: deal.leader, total: deal.bids.reduce<number>((a, b) => a + b!, 0),
    });
  } else {
    deal.active = nextSeat(seat, deal.bids.length);
  }
}

function applyPlay(state: MatchState, seat: number, card: Card, events: GameEvent[]): void {
  const { deal } = state;
  const p = deal.bids.length;
  const hand = deal.hands[seat]!;
  if (!hand.includes(card)) fail('carte-absente', 'Cette carte n’est pas dans la main du joueur.');
  if (!legalCards(hand, deal.trick).includes(card)) fail('fournir', 'Il faut fournir la couleur demandée.');
  hand.splice(hand.indexOf(card), 1);
  deal.trick.push({ seat, card });
  events.push({ type: 'cardPlayed', seat, card, blind: deal.blind });
  if (deal.trick.length < p) {
    deal.active = nextSeat(seat, p);
    return;
  }
  const best = trickWinner(deal.trick, deal.trump);
  deal.won[best.seat]!++;
  deal.tricks.push({ leader: deal.leader, cards: deal.trick, winner: best.seat });
  deal.trick = [];
  deal.leader = best.seat;
  deal.active = best.seat;
  events.push({ type: 'trickWon', seat: best.seat, card: best.card, index: deal.tricks.length - 1 });
  if (deal.tricks.length < deal.size) return;

  const bids = deal.bids as number[];
  const deltas = bids.map((b, i) => scoreDelta(b, deal.won[i]!));
  state.scores = state.scores.map((s, i) => s + deltas[i]!);
  const result: DealResult = {
    dealIndex: deal.index, size: deal.size, dealer: deal.dealer, trump: deal.trump,
    bids: [...bids], won: [...deal.won], deltas, totals: [...state.scores],
  };
  state.history.push(result);
  events.push({ type: 'dealScored', result });
  if (deal.index + 1 < state.sequence.length) {
    state.phase = 'dealEnd';
  } else {
    state.phase = 'matchEnd';
    events.push({ type: 'matchEnded', scores: [...state.scores], winners: winnersOf(state.scores) });
  }
}

export function winnersOf(scores: readonly number[]): number[] {
  const top = Math.max(...scores);
  return scores.flatMap((s, i) => (s === top ? [i] : []));
}
