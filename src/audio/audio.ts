import type { SoundCue } from '../scene/director';
import type { PlaceId } from '../net/protocol';
import { Music, type Track } from './music';

export type Cue = SoundCue | 'chair' | 'step' | 'clap' | 'ui' | 'yourTurn' | 'error' | 'laugh';

export interface Volumes {
  effects: number;
  voices: number;
  ambience: number;
  music: number;
  muted: boolean;
}

/**
 * Bruits de cartes et de meubles, voix et rumeur du salon sont synthétisés sur place.
 * La musique vient de deux fichiers (voir `Music`).
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private fx!: GainNode;
  private voiceBus!: GainNode;
  private roomBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private timer: ReturnType<typeof setInterval> | null = null;
  private music: Music | null = null;
  private track: Track | null = null;
  private vol: Volumes = { effects: 0.8, voices: 0.7, ambience: 0.5, music: 0.4, muted: false };
  private nextTalk = 0;
  private place: PlaceId = 'casino';
  private air: BiquadFilterNode | null = null;

  /** À appeler lors d'un geste de l'utilisateur : les navigateurs l'exigent. */
  unlock(): void {
    if (this.ctx) {
      if (document.hidden) return;
      if (this.ctx.state !== 'running') void this.ctx.resume();
      this.music?.unlock();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.fx = ctx.createGain();
    this.fx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.voiceBus = ctx.createGain();
    this.roomBus = ctx.createGain();
    for (const b of [this.musicBus, this.voiceBus, this.roomBus]) b.connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.music = new Music(ctx, this.musicBus);
    this.apply();
    this.room();
    if (this.track) this.music.select(this.track);
    this.music.unlock();
    this.timer = setInterval(() => this.schedule(), 90);
    document.addEventListener('visibilitychange', () => {
      this.apply();
      if (document.hidden) void ctx.suspend();
      else void ctx.resume();
    });
  }

  /** Morceau du moment, même demandé avant le premier geste. */
  setTrack(t: Track): void {
    this.track = t;
    this.music?.select(t);
  }

  /** Rumeur du lieu : salon feutré, ou soir d'été dehors. */
  setPlace(p: PlaceId): void {
    this.place = p;
    this.air?.frequency.setTargetAtTime(p === 'place' ? 620 : 320, this.ctx!.currentTime, 0.4);
  }

  configure(v: Volumes): void {
    this.vol = { effects: v.effects, voices: v.voices, ambience: v.ambience, music: v.music, muted: v.muted };
    this.apply();
  }
  private apply(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.muted ? 0 : 1, t, 0.05);
    this.fx.gain.setTargetAtTime(this.vol.effects, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.8, t, 0.2);
    this.music?.setActive(!this.vol.muted && this.vol.music > 0 && !document.hidden);
    this.voiceBus.gain.setTargetAtTime(this.vol.voices, t, 0.05);
    this.roomBus.gain.setTargetAtTime(this.vol.ambience, t, 0.2);
  }
  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    void this.ctx?.close();
  }

  // ————————————————————————————————————————————— Briques

  private hiss(t: number, dur: number, freq: number, q: number, gain: number, o: { type?: BiquadFilterType; to?: number; attack?: number; bus?: AudioNode } = {}): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    const a = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, dur));
    s.connect(f).connect(g).connect(o.bus ?? this.fx);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }
  private tone(t: number, freq: number, dur: number, gain: number, o: { type?: OscillatorType; to?: number; attack?: number; bus?: AudioNode; cut?: number } = {}): void {
    const c = this.ctx!;
    const s = c.createOscillator();
    s.type = o.type ?? 'sine';
    s.frequency.setValueAtTime(freq, t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + (o.attack ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let n: AudioNode = s;
    if (o.cut) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.cut;
      n = n.connect(f);
    }
    n.connect(g).connect(o.bus ?? this.fx);
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  play(cue: Cue, volume = 1): void {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.vol.muted) return;
    const t = c.currentTime + 0.005;
    const v = volume, r = () => 0.9 + Math.random() * 0.2;
    switch (cue) {
      case 'flick':
        this.hiss(t, 0.055, 3800 * r(), 1.1, 0.30 * v, { to: 1900 });
        this.hiss(t + 0.10, 0.04, 900 * r(), 1, 0.12 * v);
        break;
      case 'slide':
        this.hiss(t, 0.24, 2400 * r(), 0.8, 0.20 * v, { to: 5200, attack: 0.06 });
        break;
      case 'raise':
        for (let i = 0; i < 3; i++) this.hiss(t + i * 0.09, 0.16, 2600 * r(), 0.8, 0.14 * v, { to: 5600, attack: 0.05 });
        break;
      case 'place':
        this.hiss(t, 0.05, 1500 * r(), 0.8, 0.42 * v);
        this.tone(t, 150 * r(), 0.09, 0.30 * v, { to: 70 });
        break;
      case 'turn':
        this.hiss(t, 0.12, 3000, 0.9, 0.22 * v, { to: 6500, attack: 0.04 });
        this.hiss(t + 0.16, 0.05, 1700, 0.8, 0.30 * v);
        break;
      case 'gather':
        this.hiss(t, 0.38, 1700 * r(), 0.7, 0.24 * v, { to: 3200, attack: 0.10 });
        this.hiss(t + 0.36, 0.06, 1100, 0.9, 0.30 * v);
        break;
      case 'shuffle':
        for (let i = 0; i < 22; i++) this.hiss(t + 0.04 + i * 0.017, 0.03, 3300 * r(), 1.4, 0.15 * v);
        for (let i = 0; i < 20; i++) this.hiss(t + 0.50 + i * 0.014, 0.03, 3900 * r(), 1.4, 0.13 * v);
        break;
      case 'chip':
        // Argile sur feutre, puis petit rebond.
        for (const [d, g] of [[0, 1], [0.055, 0.55], [0.095, 0.3]] as const) {
          this.tone(t + d, 2700 * r(), 0.055, 0.11 * v * g, { type: 'triangle' });
          this.tone(t + d, 4300 * r(), 0.03, 0.05 * v * g);
          this.hiss(t + d, 0.025, 1900 * r(), 1.2, 0.20 * v * g);
        }
        break;
      case 'counter':
        // Tambours mécaniques : crans, puis arrêt.
        for (let i = 0; i < 4; i++) this.hiss(t + i * 0.055, 0.018, 2600 * r(), 3, 0.16 * v);
        this.tone(t + 0.24, 1900, 0.10, 0.05 * v, { type: 'triangle' });
        this.hiss(t + 0.24, 0.03, 900, 1.5, 0.26 * v);
        break;
      case 'voice':
        this.murmur(t, 95 + Math.random() * 95, 0.16 * v, this.voiceBus, 2 + Math.floor(Math.random() * 3));
        break;
      case 'laugh':
        for (let i = 0; i < 5; i++) this.syllable(t + 0.15 + i * 0.17, 210 - i * 9, 0.11, 0.15 * v, 760, this.voiceBus);
        break;
      case 'knock':
        for (const d of [0, 0.13]) {
          this.tone(t + d, 210, 0.07, 0.30 * v, { to: 110 });
          this.hiss(t + d, 0.03, 700, 1, 0.24 * v);
        }
        break;
      case 'chime':
        this.tone(t, 1174.7, 0.9, 0.09 * v);
        this.tone(t + 0.07, 1760, 1.1, 0.06 * v);
        break;
      case 'yourTurn':
        this.tone(t, 659.3, 0.45, 0.10 * v);
        this.tone(t + 0.10, 987.8, 0.6, 0.08 * v);
        break;
      case 'win':
        [523.3, 659.3, 784, 1046.5].forEach((f, i) => this.tone(t + i * 0.09, f, 0.9, 0.11 * v, { type: 'triangle', cut: 3000 }));
        break;
      case 'lose':
        [440, 392, 329.6].forEach((f, i) => this.tone(t + i * 0.15, f, 0.7, 0.10 * v, { type: 'triangle', cut: 1600 }));
        break;
      case 'chair':
        this.hiss(t, 0.55, 260, 2.4, 0.55 * v, { to: 420, attack: 0.12 });
        this.tone(t + 0.62, 95, 0.18, 0.35 * v, { to: 55 });
        this.hiss(t + 0.95, 0.4, 700, 0.6, 0.12 * v, { to: 300, attack: 0.1 });
        break;
      case 'step':
        this.tone(t, 120 * r(), 0.08, 0.22 * v, { to: 60 });
        this.hiss(t, 0.05, 900 * r(), 0.9, 0.10 * v);
        break;
      case 'clap':
        for (let i = 0; i < 9; i++) this.hiss(t + 0.25 + i * 0.19 + Math.random() * 0.02, 0.06, 1300 * r(), 1.1, 0.26 * v, { bus: this.voiceBus });
        break;
      case 'ui':
        this.tone(t, 1400, 0.035, 0.05 * v, { type: 'triangle' });
        break;
      case 'error':
        this.tone(t, 220, 0.16, 0.13 * v, { type: 'triangle' });
        break;
    }
  }

  // ————————————————————————————————————————————— Ambiance

  private room(): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.playbackRate.value = 0.5;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = this.place === 'place' ? 620 : 320;
    this.air = f;
    const g = c.createGain();
    g.gain.value = 0.045;
    s.connect(f).connect(g).connect(this.roomBus);
    s.start();
  }

  /** Syllabe sans mot : onde riche filtrée par une voyelle. */
  private syllable(t: number, pitch: number, dur: number, gain: number, vowel: number, bus: AudioNode): void {
    const c = this.ctx!;
    const s = c.createOscillator();
    s.type = 'sawtooth';
    s.frequency.setValueAtTime(pitch * 1.06, t);
    s.frequency.linearRampToValueAtTime(pitch * 0.94, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [f, q, k] of [[vowel, 6, 1], [vowel * 2.1 + 300, 9, 0.4]] as const) {
      const b = c.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = q;
      const kg = c.createGain();
      kg.gain.value = k;
      s.connect(b).connect(kg).connect(g);
    }
    g.connect(bus);
    s.start(t);
    s.stop(t + dur + 0.05);
  }
  private murmur(t: number, pitch: number, gain: number, bus: AudioNode, count: number): void {
    const vowels = [420, 560, 700, 380, 620];
    let at = t;
    for (let i = 0; i < count; i++) {
      const d = 0.09 + Math.random() * 0.10;
      this.syllable(at, pitch * (0.92 + Math.random() * 0.2), d, gain * (0.7 + Math.random() * 0.4), vowels[Math.floor(Math.random() * vowels.length)]!, bus);
      at += d + 0.02 + Math.random() * 0.05;
    }
  }
  /** Conversations lointaines, verres au bar, partie voisine. */
  private ambience(t: number): void {
    if (this.place === 'place') return this.evening(t);
    const r = Math.random();
    if (r < 0.72) this.murmur(t, 90 + Math.random() * 130, 0.012 + Math.random() * 0.014, this.roomBus, 4 + Math.floor(Math.random() * 7));
    else if (r < 0.84) for (let i = 0; i < 1 + Math.random() * 2; i++) this.tone(t + i * 0.11, 2900 + Math.random() * 1300, 0.5, 0.020, { bus: this.roomBus });
    else if (r < 0.94) for (let i = 0; i < 3; i++) this.tone(t + i * 0.06, 2500 + Math.random() * 500, 0.05, 0.016, { type: 'triangle', bus: this.roomBus });
    else for (let i = 0; i < 9; i++) this.hiss(t + i * 0.02, 0.03, 3400, 1.4, 0.014, { bus: this.roomBus });
    this.nextTalk = t + 0.5 + Math.random() * 1.6;
  }

  /** Grillons, voix de terrasse, pas sur les pavés, une cloche au loin. */
  private evening(t: number): void {
    const r = Math.random();
    if (r < 0.40) {
      const f = 4100 + Math.random() * 500, n = 3 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) this.tone(t + k * 0.42 + i * 0.045, f, 0.035, 0.006, { bus: this.roomBus });
    } else if (r < 0.74) this.murmur(t, 95 + Math.random() * 130, 0.010 + Math.random() * 0.010, this.roomBus, 4 + Math.floor(Math.random() * 6));
    else if (r < 0.86) for (let i = 0; i < 6; i++) this.hiss(t + i * 0.52, 0.045, 1100, 1.3, 0.014 * (1 - Math.abs(i - 2.5) / 4), { bus: this.roomBus });
    else if (r < 0.96) for (let i = 0; i < 1 + Math.random() * 2; i++) this.tone(t + i * 0.13, 2900 + Math.random() * 1300, 0.45, 0.014, { bus: this.roomBus });
    else for (const [k, g] of [[1, 0.020], [2.76, 0.008], [5.4, 0.003]] as const) this.tone(t, 392 * k, 3.4 / Math.sqrt(k), g, { bus: this.roomBus });
    this.nextTalk = t + 0.7 + Math.random() * 1.9;
  }

  private schedule(): void {
    const c = this.ctx!;
    if (c.state !== 'running') return;
    if (this.nextTalk < c.currentTime) this.ambience(c.currentTime + 0.05);
  }
}
