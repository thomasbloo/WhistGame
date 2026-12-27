import { randomSeed } from '../engine/rng';
import type { BotLevel } from '../engine/rules';
import type { SeatView } from '../engine/view';
import { decide, type BotAction } from './bot';

const LIMIT_MS = 2500;

/** Interroge les bots avec un délai garanti : au pire, une décision simple est prise sur place. */
export class Brain {
  private worker: Worker | null = null;
  private readonly waiting = new Map<number, (a: BotAction | null) => void>();
  private next = 1;

  constructor() {
    this.spawn();
  }
  private spawn(): void {
    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ id: number; action?: BotAction }>) => this.settle(e.data.id, e.data.action ?? null);
      w.onerror = () => this.fail();
      this.worker = w;
    } catch {
      this.worker = null;
    }
  }
  private settle(id: number, a: BotAction | null): void {
    this.waiting.get(id)?.(a);
    this.waiting.delete(id);
  }
  private fail(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const id of [...this.waiting.keys()]) this.settle(id, null);
  }

  async ask(view: SeatView, level: BotLevel): Promise<BotAction> {
    const seed = randomSeed();
    const w = this.worker;
    if (w) {
      const id = this.next++;
      const answer = await new Promise<BotAction | null>((resolve) => {
        const timer = setTimeout(() => {
          this.fail();
          this.spawn();
        }, LIMIT_MS);
        this.waiting.set(id, (a) => {
          clearTimeout(timer);
          resolve(a);
        });
        w.postMessage({ id, view, level, seed });
      });
      if (answer) return answer;
    }
    return decide(view, level === 'difficile' ? 'intermediaire' : level, seed);
  }
}
