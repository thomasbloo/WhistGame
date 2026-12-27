import { BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Sphere, Vector3, type PerspectiveCamera, type Texture } from 'three';
import { cardQuat } from './actor';
import { CARD_H, CardSystem, type CardProp } from './cards/cards';
import { CAST, EXTRAS } from './characters/cast';
import { Character, goal } from './characters/character';
import { Geo, rgb } from './world/geo';
import { ALCOVE, BAR, TABLE } from './world/room';
import type { World } from './world/world';

interface Guest {
  char: Character;
  /** Rythme propre, pour que personne ne bouge à l'unisson. */
  phase: number;
  sphere: Sphere;
  skip: number;
  cards: CardProp[];
}

/** Figurants : barman, couple au bar, partie voisine. Décor vivant, sans effet sur le jeu. */
export class Life {
  private barman: Guest | null = null;
  private couple: Guest[] = [];
  private table: Guest[] = [];
  private readonly root = new Group();
  private readonly glass: Mesh;
  private readonly cards: CardSystem;
  private time = 0;
  private token = 0;
  private play = 0;
  private turn = 0;
  private readonly trick: CardProp[] = [];
  private readonly frustum = new Frustum();
  private readonly pv = new Matrix4();

  constructor(private readonly world: World, atlas: Texture) {
    world.scene.add(this.root);
    this.cards = new CardSystem(this.root, atlas);
    this.cards.mesh.castShadow = false;
    this.glass = glassMesh();
  }

  /** `level` : 0 = barman seul, 1 = couple au bar, 2 = partie voisine complète. */
  async populate(used: ReadonlySet<string>, level: number): Promise<void> {
    const token = ++this.token;
    const extra = (id: string) => EXTRAS.find((e) => e.id === id)!;
    const spare = CAST.filter((c) => !used.has(c.id));
    const wanted: { id: string; outfit: number }[] = [{ id: extra('lucien').id, outfit: 0 }];
    if (level > 0) wanted.push({ id: 'gaston', outfit: 0 }, { id: 'colette', outfit: 0 });
    if (level > 1) wanted.push({ id: 'odette', outfit: 0 }, ...[spare[0], spare[1]].map((c, i) => (c ? { id: c.id, outfit: c.id === 'armand' ? 0 : (c.outfit + 1 + i) % c.outfits.length } : { id: i ? 'gaston' : 'colette', outfit: 0 })));
    const chars = await Promise.all(wanted.map((w) => Character.create(w.id, w.outfit)));
    if (token !== this.token) return chars.forEach((c) => c.dispose());
    this.clear();
    const guests = chars.map((char, i): Guest => {
      char.castShadow = false;
      char.ambient = 0.42;
      this.world.scene.add(char.root);
      return { char, phase: i * 2.37, sphere: new Sphere(), skip: i, cards: [] };
    });
    this.barman = guests[0]!;
    this.barman.char.root.position.set(BAR.x + 1.36, 0, BAR.z + 0.62);
    this.barman.char.root.rotation.y = Math.PI / 2;
    this.barman.char.setExpression({ smile: 0.3 });
    this.couple = guests.slice(1, 3);
    [[-3.98, -3.55, 0.75], [-3.42, -3.92, -0.95]].forEach(([x, z, r], i) => {
      const g = this.couple[i];
      if (!g) return;
      g.char.root.position.set(x!, 0, z!);
      g.char.root.rotation.y = r!;
      const cup = this.glass.clone();
      g.char.bones[i ? 'handL' : 'handR']!.add(cup);
      cup.position.set(0.055 * (i ? 1 : -1), -0.105, 0.0);
      cup.rotation.x = Math.PI / 2;
    });
    // Les deux se font face
    if (this.couple.length === 2) this.couple.forEach((g, i) => { const o = this.couple[1 - i]!.char.root.position, p = g.char.root.position; g.char.root.rotation.y = Math.atan2(o.x - p.x, o.z - p.z) + (i ? 0.45 : -0.35); });
    this.table = guests.slice(3);
    [2.1, 3.9, 5.3].forEach((a, i) => {
      const g = this.table[i];
      if (!g) return;
      const r = 0.93 + Math.max(0, g.char.build.chestZ - 0.14);
      g.char.root.position.set(ALCOVE.x + Math.sin(a) * r, 0, ALCOVE.z + Math.cos(a) * r);
      g.char.root.rotation.y = a + Math.PI;
      g.char.sit = g.char.sitTarget = 1;
      for (let k = 0; k < 4; k++) g.cards.push(this.cards.take());
    });
    for (const g of guests) {
      g.sphere.set(g.char.root.position.clone().setY(1), 1.25);
      for (let k = 0; k < 5; k++) this.pose(g, 0.05);
      g.char.snapHands();
      this.pose(g, 0.05);
    }
  }

  clear(): void {
    for (const g of [this.barman, ...this.couple, ...this.table]) g?.char.dispose();
    this.barman = null;
    this.couple = [];
    this.table = [];
    this.trick.length = 0;
    this.cards.reset();
  }
  /** Personnages à contourner en marchant. */
  obstacles(): Vector3[] {
    return this.couple.map((g) => g.char.root.position);
  }

  private pose(g: Guest, dt: number): void {
    const ch = g.char, t = this.time + g.phase * 7, M = ch.build;
    if (g === this.barman) return this.serve(ch, dt);
    const i = this.couple.indexOf(g);
    if (i >= 0) {
      // Conversation : chacun parle à son tour, l'autre hoche la tête et sourit.
      const beat = Math.sin(this.time * 0.42) > 0 ? 0 : 1, talk = beat === i;
      const other = this.couple[1 - i];
      const s = i ? 'L' : 'R', m = i ? 1 : -1;
      const sip = Math.max(0, Math.sin(t * 0.19 + 1)) ** 14;
      const y = M.shoulder[1] - 0.20 + sip * 0.20;
      ch.handGoals[s] = goal([m * (0.17 - 0.09 * sip), y, 0.28 + 0.02 * sip], [-m * 0.55, 0.15, 0.8], [m * 0.8, 0.1, 0.45], 'wrap', 0.4);
      ch.handGoals[i ? 'R' : 'L'] = talk
        ? goal([-m * (0.22 + 0.03 * Math.sin(t * 2.3)), M.shoulder[1] - 0.20 + 0.05 * Math.sin(t * 3.1), 0.27], [-m * 0.25, 0.55, 0.8], [-m * 0.3, -0.7, 0.2], 'open', 0.45) : null;
      ch.talking = talk ? 0.9 : 0;
      ch.setExpression(talk ? { smile: 0.4, brow: 0.35 * Math.sin(t * 1.7) } : { smile: 0.55 + 0.35 * Math.sin(t * 0.8) });
      ch.lookAt = other ? other.char.eyePosition(new Vector3()) : null;
      if (!talk && Math.random() < dt * 0.05) ch.playEmote('rire');
    } else {
      const me = this.table.indexOf(g);
      const pos = new Vector3(0, Math.max(TABLE.height + 0.12, ch.seatedChin - 0.17), M.chestZ + 0.17);
      const q = cardQuat(new Vector3(0, 0.45, -1), new Vector3(0, 1, 0));
      ch.root.updateMatrixWorld();
      g.cards.forEach((c, k) => {
        const a = (k - (g.cards.length - 1) / 2) * 0.2;
        const r = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -a);
        c.position.set(Math.sin(a) * 0.16, Math.cos(a) * 0.16 - 0.16, k * 0.0012).applyQuaternion(q).add(pos).applyMatrix4(ch.root.matrixWorld);
        c.quaternion.copy(ch.root.quaternion).multiply(q).multiply(r);
        c.bend = 0.25;
      });
      const playing = this.turn === me && this.play > 0;
      const e = playing ? Math.sin(Math.PI * Math.min(1, 1 - this.play)) : 0;
      const h = M.hand;
      ch.handGoals.L = goal([0.055 + 0.02 * h, pos.y - CARD_H * 0.78, pos.z - 0.03], [-0.5, 0.8, -0.15], [0.1, 0.3, 1], 'fan', 0.4);
      ch.handGoals.R = playing ? goal([-0.10, ch.palmOn(TABLE.height) + 0.05, pos.z + 0.05 + 0.20 * e], [0.3, -0.1, 0.95], [0, 1, 0.1], 'pinch', 0.5) : null;
      ch.lookAt = Math.sin(t * 0.5) > 0.2 ? pos.clone().applyMatrix4(ch.root.matrixWorld) : this.table[(me + 1 + (Math.sin(t * 0.13) > 0 ? 1 : 0)) % this.table.length]!.char.eyePosition(new Vector3());
      ch.setExpression({ smile: 0.35 * Math.sin(t * 0.31) });
    }
    ch.update(dt);
  }

  /** Le barman essuie un verre, sert, salue la salle du regard. */
  private serve(b: Character, dt: number): void {
    const t = this.time, w = Math.sin(t * 3.2), cycle = t % 26, sh = b.build.shoulder[1];
    const home = BAR.z + 0.62;
    if (cycle < 15) {
      b.handGoals.L = goal([0.07, sh - 0.24, 0.27], [-0.5, 0.75, 0.3], [0.1, -0.3, 1], 'wrap', 0.4);
      b.handGoals.R = goal([-0.05 + 0.02 * w, sh - 0.20 + 0.018 * Math.cos(t * 3.2), 0.30], [0.7, 0.45, 0.4], [-0.3, 0.5, 0.8], 'pinch', 0.5);
      b.lookAt = Math.sin(t * 0.35) > 0.1 ? new Vector3(0, 1.1, 0) : new Vector3(-3.9, 1.0, BAR.z);
      b.speed = 0;
      b.root.position.z = home;
      b.root.rotation.y = Math.PI / 2;
    } else {
      // Un pas de côté pour poser le verre un peu plus loin, puis retour.
      const k = (cycle - 15) / 11, out = k < 0.5, u = Math.min(1, (out ? k : 1 - k) * 4), z = home - 0.95 * (u * u * (3 - 2 * u));
      const v = Math.abs(z - b.root.position.z) / Math.max(1e-3, dt);
      b.speed = Math.min(1, v * 1.4);
      b.root.position.z = z;
      const want = v > 0.05 ? (out ? Math.PI * 0.86 : Math.PI * 0.14) : Math.PI / 2;
      b.root.rotation.y += (want - b.root.rotation.y) * Math.min(1, dt * 5);
      const put = k > 0.3 && k < 0.7;
      b.handGoals.L = null;
      b.handGoals.R = put ? goal([-0.14, 1.15, 0.33], [0.35, -0.05, 0.9], [-0.2, 0.9, 0.2], 'wrap', 0.5) : null;
      b.lookAt = put ? new Vector3(-4.6, 1.1, z) : null;
    }
    b.setExpression({ smile: 0.35 });
    b.update(dt);
  }

  update(dt: number, cam: PerspectiveCamera): void {
    this.time += dt;
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // La partie voisine joue une carte de temps en temps.
    if (this.table.length === 3) {
      if (this.play > 0) {
        const before = this.play;
        this.play -= dt / 1.4;
        if (before > 0.5 && this.play <= 0.5) this.drop();
      } else if (Math.random() < dt * 0.35) {
        this.turn = (this.turn + 1) % 3;
        this.play = 1;
      }
    }
    for (const g of [this.barman, ...this.couple, ...this.table]) {
      if (!g) continue;
      const seen = this.frustum.intersectsSphere(g.sphere) || g === this.barman && this.frustum.intersectsSphere(g.sphere.set(g.char.root.position.clone().setY(1), 1.3));
      g.char.root.visible = seen;
      if (!seen) continue;
      // Au loin, une mise à jour sur deux suffit.
      if (g.skip++ % 2 === 0) this.pose(g, Math.min(0.08, dt * 2));
    }
    if (this.table.length) this.cards.sync();
    this.cards.mesh.visible = this.table.some((g) => g.char.root.visible);
  }

  private drop(): void {
    if (this.trick.length >= 3) for (const c of this.trick.splice(0)) this.cards.release(c);
    const g = this.table[this.turn]!, p = g.char.root.position, c = this.cards.take();
    const d = new Vector3(p.x - ALCOVE.x, 0, p.z - ALCOVE.z).normalize();
    c.position.set(ALCOVE.x + d.x * 0.13, TABLE.height + 0.012 + this.trick.length * 0.001, ALCOVE.z + d.z * 0.13);
    c.quaternion.copy(cardQuat(new Vector3(0, -1, 0), d));
    this.trick.push(c);
  }
}

/** Coupe à champagne : pied, calice et liquide doré. */
function glassMesh(): Mesh {
  const g = new Geo(0.2);
  g.prism('bottle', [[0, -0.075], [0.028, -0.072], [0.004, -0.066], [0.004, 0.0], [0.022, 0.018], [0.034, 0.055], [0.036, 0.072]], 10, [0.85, 0.88, 0.85]);
  g.prism('bottle', [[0.020, 0.018], [0.032, 0.056], [0, 0.056]], 10, rgb(0xe0a030));
  const d = g.groups.get('bottle')!, b = new BufferGeometry();
  b.setAttribute('position', new BufferAttribute(new Float32Array(d.position), 3));
  b.setAttribute('normal', new BufferAttribute(new Float32Array(d.normal), 3));
  b.setAttribute('color', new BufferAttribute(new Float32Array(d.color), 3));
  b.setIndex(d.index);
  return new Mesh(b, new MeshStandardMaterial({ vertexColors: true, roughness: 0.1, envMapIntensity: 1.6 }));
}
