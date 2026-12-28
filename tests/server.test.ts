import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyAction, createMatch, projectEvent, type MatchState } from '../src/engine';
import { projectView } from '../src/engine';
import type { ServerMessage } from '../src/net/protocol';
import { serve, type Running, type ServeOptions } from '../server/serve';
import { Room, PACE, type Peer } from '../server/room';
import { Client, OPTIONS } from './table';

const FAST = { think: [0, 1] as [number, number], showDeal: 400, showMove: 400, grace: 30, walk: 400, between: 400, lobbySeat: 80, empty: 150, idle: 60_000 };
let server: Running | null = null;
const clients: Client[] = [];
async function start(o: Partial<ServeOptions> = {}): Promise<Running> {
  server = await serve({ port: 0, host: '127.0.0.1', ...o, limits: { rate: 5000, burst: 5000, ...o.limits }, pace: { ...FAST, ...o.pace } });
  return server;
}
async function client(name: string): Promise<Client> {
  const c = await Client.open(server!.port, name);
  clients.push(c);
  return c;
}
/** Une table avec autant d'humains que de noms ; le premier est l'hôte. */
async function table(names: string[], o: Parameters<Client['create']>[0] = {}): Promise<Client[]> {
  const list: Client[] = [];
  for (const n of names) {
    const c = await client(n);
    if (!list.length) c.create(o);
    else c.join(list[0]!.room!.code);
    await c.until('la salle', () => c.room);
    list.push(c);
  }
  return list;
}
async function launch(list: Client[]): Promise<void> {
  const [host, ...others] = list as [Client, ...Client[]];
  for (const c of others) c.send({ t: 'pret', ready: true });
  // L'hôte doit d'abord avoir vu arriver tout le monde : une chaise de bot compte comme prête.
  const here = () => host.room!.seats.filter((s) => s.who === 'humain');
  await host.until('tout le monde prêt', () => here().length === list.length && here().every((s) => s.host || s.ready));
  host.send({ t: 'lancer' });
  await Promise.all(list.map((c) => c.until('l’installation', () => c.room!.phase !== 'salon')));
  for (const c of list) c.send({ t: 'decor', d: { k: 'assis' } });
  await Promise.all(list.map((c) => c.until('la partie', () => c.view)));
}
const over = (c: Client) => c.until('la fin de la partie', () => c.view?.phase === 'matchEnd', 60_000);

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  await server?.close();
  server = null;
});

describe('salle privée', () => {
  it('se crée, s’ouvre avec un code, donne des noms et des sièges distincts', async () => {
    await start();
    const [a, b] = await table(['Léa', 'léa']) as [Client, Client];
    expect(a.room!.code).toMatch(/^[A-Z2-9]{5}$/);
    await a.until('le second joueur', () => a.room!.seats.filter((s) => s.who === 'humain').length === 2);
    expect(b.room!.seats[b.room!.you]!.name).toBe('léa 2');
    expect(new Set([a.room!.you, b.room!.you]).size).toBe(2);
    expect(a.room!.seats.filter((s) => s.host).map((s) => s.name)).toEqual(['Léa']);
    // Le jeton de l'un ne circule jamais chez l'autre.
    expect(a.token.length).toBeGreaterThan(20);
    expect(JSON.stringify(b.log)).not.toContain(a.token);
    expect(JSON.stringify(a.log)).not.toContain(b.token);
  });

  it('laisse choisir chaise et tenue, réserve les réglages à l’hôte', async () => {
    await start();
    const [a, b] = await table(['Ana', 'Bob']) as [Client, Client];
    expect(await b.asks({ t: 'options', options: OPTIONS })).toBe('hote');
    expect(await b.asks({ t: 'lancer' })).toBe('hote');
    expect(await b.asks({ t: 'siege', seat: a.room!.you })).toBe('siege');
    b.send({ t: 'siege', seat: 3 });
    await b.until('la chaise 3', () => b.room!.you === 3);
    b.send({ t: 'profil', name: 'Bobby', look: { id: 'marcel', outfit: 1 } });
    await a.until('la nouvelle tenue', () => a.room!.seats[3]!.look.id === 'marcel' && a.room!.seats[3]!.name === 'Bobby');
    // Les bots changent d'apparence plutôt que de doubler un joueur.
    expect(new Set(a.room!.seats.map((s) => s.look.id)).size).toBe(4);
    b.send({ t: 'pret', ready: true });
    await a.until('Bobby prêt', () => a.room!.seats[3]!.ready);
    a.send({ t: 'options', options: { ...OPTIONS, players: 3, maxHand: 3 } });
    await b.until('une table à trois', () => b.room!.options.players === 3);
    // Sa chaise a disparu : il en reçoit une autre et confirme les nouvelles règles.
    expect(b.room!.you).toBeLessThan(3);
    expect(b.room!.seats[b.room!.you]!.ready).toBe(false);
    expect(await a.asks({ t: 'lancer' })).toBe('pret');
  });

  it('refuse un code inconnu, une table complète, une partie commencée et une version différente', async () => {
    await start();
    const [a] = await table(['A', 'B', 'C'], { players: 3 }) as [Client, Client, Client];
    const d = await client('D');
    expect(await d.asks({ t: 'rejoindre', v: 1, code: 'ZZZZZ', name: 'D', look: { id: 'tony', outfit: 0 } })).toBe('inconnu');
    expect(await d.asks({ t: 'rejoindre', v: 99, code: a.room!.code, name: 'D', look: { id: 'tony', outfit: 0 } })).toBe('version');
    expect(await d.asks({ t: 'rejoindre', v: 1, code: a.room!.code, name: 'D', look: { id: 'tony', outfit: 0 } })).toBe('complet');
    const [e] = await table(['E'], {}) as [Client];
    await launch([e]);
    expect(await d.asks({ t: 'rejoindre', v: 1, code: e.room!.code, name: 'D', look: { id: 'tony', outfit: 0 } })).toBe('commencee');
  });

  it('transmet l’hôte à son départ et libère la place d’un absent', async () => {
    const s = await start();
    const [a, b] = await table(['A', 'B']) as [Client, Client];
    await a.close();
    await b.until('le nouvel hôte', () => b.room!.seats[b.room!.you]!.host);
    expect(b.room!.seats.some((x) => x.who === 'absent')).toBe(true);
    await b.until('la place libérée', () => !b.room!.seats.some((x) => x.who === 'absent'));
    expect(s.hub.rooms.size).toBe(1);
    await b.close();
    await vi.waitFor(() => expect(s.hub.rooms.size).toBe(0));
  });
});

describe('partie à plusieurs clients', () => {
  it('va jusqu’au bout avec deux humains et deux bots ; tous voient le même résultat', async () => {
    await start();
    const [a, b] = await table(['A', 'B'], { maxHand: 4, mode: 'aller-retour' }) as [Client, Client];
    a.auto.play = b.auto.play = true;
    await launch([a, b]);
    await Promise.all([over(a), over(b)]);
    expect(a.view!.scores).toEqual(b.view!.scores);
    expect(a.view!.history).toHaveLength(7);
    expect(a.events.filter((e) => e.type === 'trickWon')).toHaveLength(16);
    // Un événement par action, dans le même ordre pour chacun.
    const strip = (c: Client) => c.events.filter((e) => e.type !== 'dealStarted');
    expect(strip(a)).toEqual(strip(b));
    // Revanche, puis retour en salle.
    expect(await b.asks({ t: 'revanche' })).toBe('hote');
    a.send({ t: 'revanche' });
    await b.until('la revanche', () => b.view!.dealIndex === 0 && b.view!.history.length === 0);
    await Promise.all([over(a), over(b)]);
    a.send({ t: 'salon' });
    await b.until('la salle', () => b.room!.phase === 'salon');
    const c = await client('C');
    c.join(a.room!.code);
    await c.until('une chaise', () => c.room);
  });

  it('n’envoie à chacun que ce que son siège peut voir', async () => {
    await start();
    const list = await table(['A', 'B', 'C'], { maxHand: 3, mode: 'aller-retour', players: 4 });
    for (const c of list) c.auto.play = true;
    await launch(list);
    await Promise.all(list.map(over));
    for (const c of list) {
      const me = c.room!.you;
      let blind = 0;
      for (const v of c.views) {
        expect(v.seat).toBe(me);
        v.hands.forEach((h, i) => expect(h === null, `siège ${i} vu par ${me}`).toBe(v.blind ? i === me : i !== me));
        if (v.blind) blind++;
      }
      expect(blind).toBeGreaterThan(5);
      for (const e of c.events) if (e.type === 'dealStarted') e.hands.forEach((h, i) => expect(h === null).toBe(e.blind ? i === me : i !== me));
      const text = JSON.stringify(c.log);
      for (const secret of ['"stock"', '"rng"', '"seed"', '"deal":', '"config"']) expect(text).not.toContain(secret);
      for (const other of list) if (other !== c) expect(text).not.toContain(other.token);
    }
  });

  it('refuse les actions hors tour, périmées, répétées ou interdites, sans changer la partie', async () => {
    await start({ pace: { grace: 5000 } });
    const list = await table(['A', 'B', 'C'], { players: 3, maxHand: 5, forehead: 'desactivee' }) as [Client, Client, Client];
    await launch(list);
    const active = () => list.find((c) => c.view!.legal.type !== 'none')!;
    const first = await list[0].until('le premier tour', active);
    const other = list.find((c) => c !== first)!;
    const revision = first.view!.revision;
    expect(await other.asks({ t: 'action', revision, move: { type: 'bid', value: 0 } })).toBe('tour');
    expect(await first.asks({ t: 'action', revision: revision + 3, move: { type: 'bid', value: 0 } })).toBe('revision');
    expect(await first.asks({ t: 'action', revision, move: { type: 'bid', value: 40 } })).toBe('regle');
    expect(await first.asks({ t: 'action', revision, move: { type: 'play', card: 3 } })).toBe('phase');
    // Double envoi : la première copie passe, la seconde est refusée.
    const from = first.log.length;
    first.send({ t: 'action', revision, move: { type: 'bid', value: 0 } });
    first.send({ t: 'action', revision, move: { type: 'bid', value: 0 } });
    expect(await first.refusal(from)).toBe('revision');
    await Promise.all(list.map((c) => c.until('un seul coup', () => c.view!.revision === revision + 1)));
    expect(first.view!.bids.filter((x) => x !== null)).toHaveLength(1);
    // Une carte que l'on n'a pas.
    for (let k = 0; k < 2; k++) {
      const c = active(), r = c.view!.revision;
      c.playNow();
      await Promise.all(list.map((x) => x.until('la suite', () => x.view!.revision > r)));
    }
    if (first.view!.phase === 'playing') {
      const c = active(), mine = c.view!.hands[c.room!.you]!;
      const stranger = Array.from({ length: 52 }, (_, i) => i).find((i) => !mine.includes(i))!;
      expect(await c.asks({ t: 'action', revision: c.view!.revision, move: { type: 'play', card: stranger } })).toBe('regle');
      // La carte au front a sa propre action : elle n'existe pas ici.
      expect(await c.asks({ t: 'action', revision: c.view!.revision, move: { type: 'playBlind' } })).not.toBe('');
    }
  });

  it('un bot remplace un joueur coupé, qui retrouve son siège et sa main avec son jeton', async () => {
    await start();
    const [a, b] = await table(['A', 'B'], { maxHand: 6, players: 3 }) as [Client, Client];
    a.auto.play = true;
    await launch([a, b]);
    const seat = b.room!.you, token = b.token, code = b.room!.code;
    await b.close();
    await a.until('l’absence', () => a.room!.seats[seat]!.who === 'absent');
    // La partie avance sans lui.
    await a.until('la troisième donne', () => a.view!.dealIndex >= 2);
    const thief = await client('Voleur');
    expect(await thief.asks({ t: 'revenir', v: 1, code, token: `${token.slice(0, -1)}_` })).toBe('jeton');
    const back = await client('B');
    back.auto.play = true;
    back.send({ t: 'revenir', v: 1, code, token });
    await back.until('sa vue', () => back.view);
    expect(back.room!.you).toBe(seat);
    expect(back.view!.seat).toBe(seat);
    expect(back.log.find((m) => m.t === 'partie')).toMatchObject({ events: [] });
    await a.until('le retour', () => a.room!.seats[seat]!.who === 'humain');
    await Promise.all([over(a), over(back)]);
    expect(back.view!.scores).toEqual(a.view!.scores);
    // Une seconde fenêtre prend la place de la première.
    const twin = await client('B');
    twin.send({ t: 'revenir', v: 1, code, token });
    await back.until('la fermeture', () => back.closed);
    expect(back.log.at(-1)).toMatchObject({ t: 'fin', reason: 'remplace' });
    // Quitter détruit le jeton.
    twin.send({ t: 'quitter' });
    await a.until('le bot', () => a.room!.seats[seat]!.who === 'bot');
    const late = await client('B');
    expect(await late.asks({ t: 'revenir', v: 1, code, token })).toBe('jeton');
  });

  it('l’hôte part en pleine partie : la table continue et la revanche revient au suivant', async () => {
    await start();
    const [a, b] = await table(['A', 'B'], { players: 3, maxHand: 2 }) as [Client, Client];
    b.auto.play = true;
    await launch([a, b]);
    a.send({ t: 'quitter' });
    await b.until('le nouvel hôte', () => b.room!.seats[b.room!.you]!.host);
    await over(b);
    b.send({ t: 'revanche' });
    await b.until('la revanche', () => b.view!.history.length === 0);
  });

  it('ne bloque jamais : clients muets, joueur qui ne s’assoit pas, bilan ignoré', async () => {
    await start({ pace: { showDeal: 60, showMove: 20, walk: 60, between: 60 } });
    const [a] = await table(['A'], { players: 3, maxHand: 3 }) as [Client];
    a.auto = { show: false, next: false, play: true };
    a.send({ t: 'lancer' });
    await over(a);
  });
});

describe('réseau', () => {
  it('relaie le décor sans toucher à la partie, et le limite', async () => {
    await start();
    const [a, b] = await table(['A', 'B']) as [Client, Client];
    b.send({ t: 'pret', ready: true });
    await a.until('prêt', () => a.room!.seats[b.room!.you]!.ready);
    a.send({ t: 'lancer' });
    await b.until('l’installation', () => b.room!.phase === 'installation');
    a.send({ t: 'decor', d: { k: 'pas', x: 1, z: 2, yaw: 0.5, v: 1.2 } });
    for (let i = 0; i < 4; i++) a.send({ t: 'decor', d: { k: 'emote', emote: 'saluer' } });
    a.send({ t: 'decor', d: { k: 'assis' } });
    a.send({ t: 'decor', d: { k: 'pas', x: 3, z: 2, yaw: 0.5, v: 1.2 } });
    const seen = await b.until('« assis »', () => {
      const d = b.log.flatMap((m) => (m.t === 'decor' ? [m] : []));
      return d.some((m) => m.d.k === 'assis') && d;
    });
    expect(seen.map((m) => m.d.k)).toEqual(['pas', 'emote', 'assis']);
    expect(seen.every((m) => m.seat === a.room!.you)).toBe(true);
    b.send({ t: 'decor', d: { k: 'assis' } });
    await b.until('la partie', () => b.view);
    const r = b.view!.revision;
    a.send({ t: 'decor', d: { k: 'regard', yaw: 0.4, pitch: 0.1 } });
    await b.until('le regard', () => b.log.some((m) => m.t === 'decor' && m.d.k === 'regard'));
    expect(b.view!.revision).toBe(r);
  });

  it('écarte les messages invalides, trop longs ou trop nombreux', async () => {
    await start({ limits: { burst: 20, rate: 1 } });
    const c = await client('C');
    for (const bad of ['{', '[]', '{"t":"inconnu"}', '{"t":"decor","d":{"k":"pas","x":1e9,"z":0,"yaw":0,"v":0}}', '{"t":"creer","v":1,"name":"\\u0000","look":{"id":"roxie","outfit":1},"options":{}}']) {
      const from = c.log.length;
      c.raw(bad);
      expect(await c.refusal(from)).toBe('message');
    }
    const n = c.log.length;
    for (let i = 0; i < 60; i++) c.send({ t: 'ping' });
    await new Promise((r) => setTimeout(r, 120));
    expect(c.log.length - n).toBeLessThanOrEqual(20);
    c.raw('x'.repeat(5000));
    await c.until('la coupure', () => c.closed);
  });

  it('n’accepte que les sites autorisés quand la liste est fournie', async () => {
    await start({ origins: ['https://exemple.test'] });
    await expect(client('X')).rejects.toThrow(/403/);
  });
});

describe('carte sur le front, sur le fil', () => {
  /** Rejoue la même donne avec une autre carte cachée : les messages du siège doivent rester identiques. */
  function transcript(state: MatchState, events: ReturnType<typeof createMatch>['events'], seat: number): string {
    const log: ServerMessage[][] = [[], [], [], []];
    const room = new Room('ABCDE', OPTIONS, { ...PACE, think: [1e6, 1e6] }, () => {});
    const peers = log.map((l): Peer => ({ send: (m) => l.push(m), close: () => {} }));
    peers.forEach((p, i) => room.join(`J${i}`, { id: 'tony', outfit: 0 }, p));
    room.create = () => ({ state, events });
    peers.forEach((p, i) => i && room.ready(p, true));
    room.launch(peers[0]!);
    for (const p of peers) room.decor(p, { k: 'assis' });
    // Annonces sans lien avec les cartes (les voisins, eux, voient la carte cachée) ;
    // on s'arrête avant que le siège observé ne pose la sienne.
    let s = state;
    while (!(s.phase === 'playing' && s.deal.active === seat)) {
      const who = s.deal.active, l = projectView(s, who).legal;
      const move = l.type === 'bid' ? { type: 'bid' as const, value: l.forbidden === 0 ? 1 : 0 } : { type: 'playBlind' as const };
      room.play(peers[who]!, s.revision, move);
      s = applyAction(s, { ...move, seat: who }, s.revision).state;
    }
    room.close();
    return JSON.stringify(log[seat]!.map((m) => (m.t === 'bienvenue' ? { ...m, token: '' } : m)));
  }

  it('changer la carte cachée ne modifie aucun octet reçu par son propriétaire', () => {
    for (let seed = 1; seed <= 12; seed++) for (let seat = 0; seat < 4; seat++) {
      const { state } = createMatch({ players: [0, 1, 2, 3].map((i) => ({ name: `J${i}`, kind: 'human', level: 'facile' })), maxHand: 2, mode: 'montee', forehead: 'toujours' }, { seed });
      const swapped = structuredClone(state), own = swapped.deal.hands[seat]![0]!;
      swapped.deal.hands[seat]![0] = swapped.deal.stock[0]!;
      swapped.deal.stock[0] = own;
      const deal = (s: MatchState) => ([{ type: 'dealStarted' as const, index: 0, size: 1, dealer: s.deal.dealer, blind: true, hands: s.deal.hands, auction: false }]);
      expect(projectEvent(deal(state)[0]!, seat)).toMatchObject({ hands: expect.arrayContaining([null]) });
      expect(transcript(swapped, deal(swapped), seat)).toBe(transcript(state, deal(state), seat));
    }
  });
});
