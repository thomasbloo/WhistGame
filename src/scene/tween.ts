import { Quaternion, Vector3, type Object3D } from 'three';

export type Ease = (t: number) => number;
export const ease = {
  linear: (t: number) => t,
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
};

interface Task {
  t: number;
  delay: number;
  dur: number;
  step: (k: number) => void;
  done: () => void;
  key?: object;
}

/**
 * Horloge des animations. Tout avance avec le temps simulé ; `flush` termine d'un coup
 * les animations en cours : une partie n'attend jamais une animation interrompue.
 */
export class Tweens {
  private tasks: Task[] = [];
  speed = 1;

  update(dt: number): void {
    const list = this.tasks;
    this.tasks = [];
    const keep: Task[] = [];
    for (const k of list) {
      if (this.advance(k, dt * this.speed)) keep.push(k);
    }
    this.tasks = [...keep, ...this.tasks];
  }

  private advance(k: Task, dt: number): boolean {
    if (k.delay > 0) {
      k.delay -= dt;
      if (k.delay > 0) return true;
      dt = -k.delay;
    }
    k.t += dt;
    const u = k.dur <= 0 ? 1 : Math.min(1, k.t / k.dur);
    k.step(u);
    if (u < 1) return true;
    k.done();
    return false;
  }

  run(dur: number, step: (k: number) => void, delay = 0, key?: object): Promise<void> {
    if (key) this.cancel(key);
    return new Promise((resolve) => {
      const task: Task = { t: 0, delay, dur, step, done: resolve };
      if (key) task.key = key;
      this.tasks.push(task);
    });
  }
  wait(seconds: number): Promise<void> {
    return this.run(seconds, () => {});
  }
  cancel(key: object): void {
    const hit = this.tasks.filter((t) => t.key === key);
    this.tasks = this.tasks.filter((t) => t.key !== key);
    for (const h of hit) h.done();
  }
  /** Termine tout immédiatement, y compris les étapes enchaînées par promesse. */
  flush(): void {
    const list = this.tasks;
    this.tasks = [];
    for (const t of list) {
      t.step(1);
      t.done();
    }
  }
  get busy(): boolean {
    return this.tasks.length > 0;
  }

  /** Déplace un objet dans le repère de son parent actuel, avec une courbe en hauteur. */
  move(o: Object3D, to: { pos: Vector3; quat: Quaternion; scale?: number }, dur: number, opts: { ease?: Ease; arc?: number; delay?: number; spin?: number } = {}): Promise<void> {
    let from: { p: Vector3; q: Quaternion; s: number } | null = null;
    const e = opts.ease ?? ease.inOut;
    const pos = to.pos.clone(), quat = to.quat.clone();
    const extra = new Quaternion();
    const up = new Vector3(0, 1, 0);
    return this.run(dur, (k) => {
      from ??= { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.x };
      const t = e(k);
      o.position.lerpVectors(from.p, pos, t);
      if (opts.arc) o.position.y += Math.sin(Math.PI * t) * opts.arc;
      o.quaternion.slerpQuaternions(from.q, quat, t);
      if (opts.spin) o.quaternion.premultiply(extra.setFromAxisAngle(up, opts.spin * (1 - t)));
      if (to.scale !== undefined) o.scale.setScalar(from.s + (to.scale - from.s) * t);
    }, opts.delay ?? 0, o);
  }
}
