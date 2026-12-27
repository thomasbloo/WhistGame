import type { BotLevel } from '../engine/rules';
import type { SeatView } from '../engine/view';
import { decide } from './bot';

/** Les bots réfléchissent hors du fil de rendu. Le message ne contient que la vue de leur siège. */
self.onmessage = (e: MessageEvent<{ id: number; view: SeatView; level: BotLevel; seed: number }>) => {
  const { id, view, level, seed } = e.data;
  try {
    self.postMessage({ id, action: decide(view, level, seed) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
