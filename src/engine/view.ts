import type { Card, Suit } from './cards';
import {
  auctionMinimum, forbiddenForActive, type AuctionEntry, type DealResult, type GameEvent, type MatchState, type Phase,
  type PlayerInfo, type Proposal, type Trick,
} from './game';
import { legalCards, type ForeheadMode, type PlayedCard, type RoundMode } from './rules';

/** Actions ouvertes au siège. En carte cachée, seule l'action dédiée apparaît. */
export type LegalActions =
  | { type: 'none' }
  | { type: 'auction'; min: number; max: number; canPass: boolean }
  | { type: 'bid'; min: number; max: number; forbidden: number | null }
  | { type: 'play'; cards: Card[] }
  | { type: 'playBlind' };

/**
 * Seule source d'information de l'interface, des bots et, plus tard, du réseau.
 * `hands[s]` vaut null quand ce siège n'a pas le droit de connaître ces cartes.
 */
export interface SeatView {
  seat: number;
  revision: number;
  phase: Phase;
  players: Pick<PlayerInfo, 'name' | 'kind'>[];
  rules: { maxHand: number; mode: RoundMode; forehead: ForeheadMode };
  sequence: number[];
  dealIndex: number;
  size: number;
  dealer: number;
  firstBidder: number;
  leader: number;
  active: number;
  blind: boolean;
  hands: (Card[] | null)[];
  counts: number[];
  stockCount: number;
  turnUp: Card | null;
  trump: Suit | null;
  auction: { entries: AuctionEntry[]; best: (Proposal & { seat: number }) | null } | null;
  bids: (number | null)[];
  won: number[];
  trick: PlayedCard[];
  tricks: Trick[];
  scores: number[];
  history: DealResult[];
  legal: LegalActions;
}

/** Règle unique de visibilité : sa main en jeu ordinaire, celles des autres en carte cachée. */
export const canSeeHand = (viewer: number, owner: number, blind: boolean): boolean =>
  blind ? viewer !== owner : viewer === owner;

export function projectView(state: MatchState, seat: number): SeatView {
  const { deal, config } = state;
  const view: SeatView = {
    seat,
    revision: state.revision,
    phase: state.phase,
    players: config.players.map(({ name, kind }) => ({ name, kind })),
    rules: { maxHand: config.maxHand, mode: config.mode, forehead: config.forehead },
    sequence: state.sequence,
    dealIndex: deal.index,
    size: deal.size,
    dealer: deal.dealer,
    firstBidder: deal.firstBidder,
    leader: deal.leader,
    active: deal.active,
    blind: deal.blind,
    hands: deal.hands.map((h, owner) => (canSeeHand(seat, owner, deal.blind) ? h : null)),
    counts: deal.hands.map((h) => h.length),
    stockCount: deal.stock.length,
    turnUp: deal.turnUp,
    trump: deal.trump,
    auction: deal.auction,
    bids: deal.bids,
    won: deal.won,
    trick: deal.trick,
    tricks: deal.tricks,
    scores: state.scores,
    history: state.history,
    legal: legalFor(state, seat),
  };
  return structuredClone(view);
}

function legalFor(state: MatchState, seat: number): LegalActions {
  const { deal, phase } = state;
  if (seat !== deal.active) return { type: 'none' };
  switch (phase) {
    case 'auction':
      return { type: 'auction', min: auctionMinimum(deal), max: deal.size, canPass: deal.auction!.best !== null };
    case 'bidding':
      return { type: 'bid', min: 0, max: deal.size, forbidden: forbiddenForActive(deal) };
    case 'playing':
      return deal.blind ? { type: 'playBlind' } : { type: 'play', cards: legalCards(deal.hands[seat]!, deal.trick) };
    default:
      return { type: 'none' };
  }
}

export type SeatEvent =
  | Exclude<GameEvent, { type: 'dealStarted' }>
  | (Omit<Extract<GameEvent, { type: 'dealStarted' }>, 'hands'> & { hands: (Card[] | null)[] });

/** Version d'un événement destinée à un siège ; seule la distribution contient des secrets. */
export function projectEvent(event: GameEvent, seat: number): SeatEvent {
  if (event.type !== 'dealStarted') return structuredClone(event);
  return structuredClone({
    ...event,
    hands: event.hands.map((h, owner) => (canSeeHand(seat, owner, event.blind) ? h : null)),
  });
}
