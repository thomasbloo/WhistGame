import type { DealResult } from '../engine/game';
import type { SeatEvent, SeatView } from '../engine/view';

/**
 * Le serveur numérote les sièges de la table ; l'écran place toujours le joueur local au siège 0.
 * Ces fonctions renumérotent une vue déjà projetée, sans rien y ajouter.
 */
export const toLocal = (seat: number, me: number, n: number): number => (seat < 0 ? seat : (seat - me + n) % n);
export const toServer = (seat: number, me: number, n: number): number => (seat + me) % n;

export function rotateList<T>(list: readonly T[], me: number): T[] {
  return list.map((_, i) => list[(i + me) % list.length]!);
}

export function rotateView(v: SeatView, me = v.seat): SeatView {
  const n = v.players.length, s = (x: number) => toLocal(x, me, n), r = <T>(l: readonly T[]) => rotateList(l, me);
  return {
    ...v,
    seat: s(v.seat), dealer: s(v.dealer), firstBidder: s(v.firstBidder), leader: s(v.leader), active: s(v.active),
    players: r(v.players), hands: r(v.hands), counts: r(v.counts), bids: r(v.bids), won: r(v.won), scores: r(v.scores),
    auction: v.auction && {
      entries: v.auction.entries.map((e) => ({ ...e, seat: s(e.seat) })),
      best: v.auction.best && { ...v.auction.best, seat: s(v.auction.best.seat) },
    },
    trick: v.trick.map((c) => ({ ...c, seat: s(c.seat) })),
    tricks: v.tricks.map((t) => ({ leader: s(t.leader), winner: s(t.winner), cards: t.cards.map((c) => ({ ...c, seat: s(c.seat) })) })),
    history: v.history.map((h) => rotateResult(h, me)),
  };
}

function rotateResult(h: DealResult, me: number): DealResult {
  const r = <T>(l: readonly T[]) => rotateList(l, me);
  return { ...h, dealer: toLocal(h.dealer, me, h.bids.length), bids: r(h.bids), won: r(h.won), deltas: r(h.deltas), totals: r(h.totals) };
}

export function rotateEvent(e: SeatEvent, me: number, n: number): SeatEvent {
  const s = (x: number) => toLocal(x, me, n);
  switch (e.type) {
    case 'turnUp': return e;
    case 'dealStarted': return { ...e, dealer: s(e.dealer), hands: rotateList(e.hands, me) };
    case 'biddingClosed': return { ...e, leader: s(e.leader) };
    case 'dealScored': return { ...e, result: rotateResult(e.result, me) };
    case 'matchEnded': return { ...e, scores: rotateList(e.scores, me), winners: e.winners.map(s) };
    default: return { ...e, seat: s(e.seat) };
  }
}
