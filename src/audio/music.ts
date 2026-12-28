import { asset } from '../scene/asset';

export type Track = 'menu' | 'partie';

/** Le thème de la partie reste sous les bruits de cartes et les signaux de tour. */
const TRACKS: Record<Track, { file: string; level: number }> = {
  menu: { file: 'music/welcome-to-the-casino.mp3', level: 1.3 },
  partie: { file: 'music/whist-game-theme.mp3', level: 0.75 },
};
const FADE = 1.6;

interface Deck {
  el: HTMLAudioElement;
  gain: GainNode;
  level: number;
  /** Déjà lancé pendant un geste : le navigateur autorise ensuite le changement de morceau sans toucher. */
  primed: boolean;
  stop: ReturnType<typeof setTimeout> | null;
}

/** Deux morceaux lus au fil du téléchargement, en boucle, avec fondu enchaîné. */
export class Music {
  private readonly decks: Record<Track, Deck>;
  private track: Track | null = null;
  private active = true;

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    const deck = (t: Track): Deck => {
      const el = new Audio();
      el.preload = 'none';
      el.loop = true;
      el.src = asset(TRACKS[t].file);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      ctx.createMediaElementSource(el).connect(gain).connect(out);
      return { el, gain, level: TRACKS[t].level, primed: false, stop: null };
    };
    this.decks = { menu: deck('menu'), partie: deck('partie') };
  }

  select(track: Track): void {
    if (this.track === track) return;
    this.track = track;
    this.sync();
  }
  /** Musique coupée ou page masquée : la lecture s'arrête vraiment et reprend au même endroit. */
  setActive(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    this.sync();
  }
  /** À appeler pendant un geste : lance le morceau voulu et prépare l'autre. */
  unlock(): void {
    if (!this.active) return;
    for (const t of ['menu', 'partie'] as const) if (!this.decks[t].primed || (t === this.track && this.decks[t].el.paused)) this.play(t);
  }

  private play(t: Track): void {
    const d = this.decks[t];
    d.el.play().then(() => {
      d.primed = true;
      // Simple préparation : le morceau attend son tour, au début.
      if (d.stop !== null || (t === this.track && this.active)) return;
      d.el.pause();
      if (t !== this.track) d.el.currentTime = 0;
    }, () => { /* Refusé hors d'un geste : le prochain toucher réessaie. */ });
  }

  private sync(): void {
    const now = this.ctx.currentTime;
    for (const t of ['menu', 'partie'] as const) {
      const d = this.decks[t];
      if (d.stop !== null) clearTimeout(d.stop);
      d.stop = null;
      if (!this.active) {
        d.el.pause();
        continue;
      }
      const on = t === this.track;
      d.gain.gain.cancelScheduledValues(now);
      d.gain.gain.setTargetAtTime(on ? d.level : 0, now, on ? 0.25 : FADE / 5);
      if (on) this.play(t);
      else if (!d.el.paused) {
        d.stop = setTimeout(() => {
          d.stop = null;
          d.el.pause();
          d.el.currentTime = 0;
        }, FADE * 1000);
      }
    }
  }
}
