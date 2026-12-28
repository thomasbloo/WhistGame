// Partie entre amis pilotée dans deux vrais navigateurs, sur le serveur compilé qui sert aussi le jeu.
// Vérifie le salon, l'arrivée, la carte au front sur le fil, les gestes, la recharge, la coupure et le départ de l'hôte.
// Usage : npm run build && npm run e2e:amis   (E2E_OUT=dossier pour garder des captures)
//         E2E_SERVEUR=cloudflare npm run e2e:amis   (même parcours sur la version Cloudflare, exécutée ici par Wrangler)
//         E2E_URL=https://… npm run e2e:amis        (serveur déjà en ligne)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }

const PORT = Number(process.env.E2E_PORT ?? 4180), base = process.env.E2E_URL ? `${process.env.E2E_URL.replace(/\/$/, '')}/` : `http://localhost:${PORT}/`, OUT = process.env.E2E_OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const env = { ...process.env, PORT: String(PORT), SITE: 'dist', WRANGLER_SEND_METRICS: 'false', CI: '1' };
const server = process.env.E2E_URL ? null : process.env.E2E_SERVEUR === 'cloudflare'
  ? spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(PORT)], { stdio: 'ignore', env })
  : spawn(process.execPath, ['dist-serveur/serveur.mjs'], { stdio: 'ignore', env });
for (let i = 0; ; i++) {
  try { if ((await fetch(`${base}sante`)).ok && (await fetch(base)).ok) break; } catch { /* pas encore prêt */ }
  if (i > 160) throw new Error('Le serveur ne répond pas : lancer « npm run build » d’abord.');
  await new Promise((r) => setTimeout(r, 250));
}
const browser = await pw.chromium.launch({ ...(process.env.E2E_URL && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const check = (ok, text) => {
  console.log(`${ok ? '  ✓' : '  ✗'} ${text}`);
  if (!ok) problems.push(text);
};

const LOW = 0.1;
const sharpness = (page, ratio) => page.evaluate((r) => { const s = window.__whist.stage; s.auto = false; s.ratio = r; s.resize(); }, ratio);
async function ready(page) {
  await page.waitForSelector('#loader', { state: 'detached', timeout: 90_000 });
  await page.evaluate(() => { window.__whist.stage.timeScale = 8; });
  await sharpness(page, LOW);
}
async function open(options, path = '') {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript(() => {
    const k = 'whist-game.reglages';
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ quality: 'basse', shadows: false, bloom: false, hints: false }));
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  page.wire = [];
  page.on('websocket', (w) => w.on('framereceived', (f) => page.wire.push(JSON.parse(f.payload))));
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader/i.test(m.text()))) problems.push(`console : ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => problems.push(`exception : ${e.message}`));
  await page.goto(base + path);
  await ready(page);
  return page;
}
async function shot(page, name) {
  if (!OUT) return;
  await sharpness(page, 1);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  await sharpness(page, LOW);
}
const hit = async (page, name) => {
  const l = page.getByRole('button', { name, exact: typeof name === 'string' }).first();
  await l.waitFor();
  await l.evaluate((e) => e.click());
};
const state = (page) => page.evaluate(() => {
  const g = window.__whist, v = g.view;
  return { mode: g.mode, settled: g.match?.settled, phase: v?.phase, size: v?.size, active: v?.active, legal: v?.legal?.type, final: !!document.querySelector('.board.final') };
});
/** Un coup légal si c'est à ce joueur, ou « Donne suivante ». */
const step = (page) => page.evaluate(() => {
  const g = window.__whist, v = g.view;
  const next = [...document.querySelectorAll('.board .primary')].find((b) => /Donne suivante|Voir le classement/.test(b.textContent));
  if (next) return next.click();
  if (!v || !g.match?.settled || v.legal.type === 'none') return undefined;
  const l = v.legal;
  if (l.type === 'bid') g.act({ type: 'bid', seat: 0, value: l.forbidden === 0 ? 1 : 0 });
  else if (l.type === 'playBlind') g.act({ type: 'playBlind', seat: 0 });
  else if (l.type === 'play') g.act({ type: 'play', seat: 0, card: l.cards[0] });
  return undefined;
});
async function play(pages, until, what) {
  for (const t = Date.now(); Date.now() - t < 90_000;) {
    for (const p of pages) await step(p);
    if (await until()) return;
    await pages[0].waitForTimeout(80);
  }
  throw new Error(`${what} : ${JSON.stringify(await Promise.all(pages.map(state)))}`);
}

try {
  console.log('Salon');
  const a = await open({ viewport: { width: 960, height: 540 } });
  await hit(a, 'Jouer entre amis');
  await a.locator('input.field').first().fill('Alba');
  await hit(a, 'Créer une table');
  const code = (await a.locator('.invite .code').textContent()).trim();
  const b = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, `?salon=${code}`);
  await b.locator('input.field').first().fill('Bastien');
  await hit(b, 'Rejoindre');
  await b.waitForSelector('.lobby');
  check(true, 'un ami rejoint par le lien d’invitation');
  await a.evaluate(() => { const f = window.__whist.friends; f.link.send({ t: 'options', options: { ...f.room.options, maxHand: 2, place: 'place' } }); });
  await Promise.all([a, b].map((p) => p.waitForFunction(() => window.__whist.stage.world.place.id === 'place')));
  check(true, 'le lieu choisi par l’hôte s’ouvre chez les deux joueurs');
  await shot(a, 'amis-1-salon');
  await hit(b, 'Je suis prêt');
  await hit(a, 'Lancer la partie');

  console.log('Arrivée et carte au front');
  for (const p of [a, b]) await p.waitForFunction(() => window.__whist.mode === 'walk');
  await hit(a, /S’asseoir|Rejoindre ma chaise/);
  await b.waitForFunction(() => window.__whist.stage.actors.some((x) => x.human && x.char.sitTarget === 1));
  check(true, 'l’ami voit l’hôte marcher puis s’asseoir');
  await shot(b, 'amis-2-hote-assis');
  await hit(b, /S’asseoir|Rejoindre ma chaise/);
  for (const p of [a, b]) await p.waitForFunction(() => window.__whist.mode === 'table' && window.__whist.view?.phase === 'bidding' && window.__whist.match.settled);
  const views = [a, b].map((p) => p.wire.find((m) => m.t === 'partie').view);
  // Une carte voyage sous forme de numéro (0 à 51) : ces compteurs publics peuvent avoir la même valeur par hasard.
  const COUNTERS = new Set(['seat', 'you', 'players', 'maxHand', 'outfit', 'revision', 'sequence', 'dealIndex', 'index', 'size', 'dealer', 'firstBidder', 'leader', 'active',
    'counts', 'stockCount', 'trump', 'suit', 'bids', 'won', 'scores', 'min', 'max', 'forbidden', 'value', 'x', 'z', 'yaw', 'pitch', 'v']);
  /** Champs, hors compteurs, où cette carte figure dans un message, à n'importe quelle profondeur. */
  const holds = (x, card, key = '') => (typeof x === 'object' && x !== null
    ? Object.entries(x).flatMap(([k, y]) => holds(y, card, /^\d+$/.test(k) ? key : k)) : x === card && !COUNTERS.has(key) ? [key] : []);
  for (const [i, v] of views.entries()) {
    const card = views[1 - i].hands[v.seat]?.[0], wire = [a, b][i].wire;
    check(v.hands[v.seat] === null && !!card, `joueur ${i + 1} : main personnelle masquée, connue de l’autre`);
    const leaks = wire.flatMap((m) => holds(m, card));
    check(holds(views[1 - i], card).includes('hands') && !leaks.length, `joueur ${i + 1} : sa carte n’apparaît dans aucun des ${wire.length} messages reçus ${leaks.join(' ')}`);
    check(typeof v.stockCount === 'number' && !['stock', 'seed', 'deck', 'state'].some((k) => k in v), `joueur ${i + 1} : ni talon ni graine dans la vue`);
  }
  await a.evaluate(() => { window.__whist.stage.timeScale = 1; window.__whist.emote('danser'); });
  await b.evaluate(() => { window.__whist.stage.timeScale = 1; });
  check(await b.waitForFunction(() => window.__whist.stage.actors.some((x) => x.char.emoting === 'danser'), null, { timeout: 6000 }).then(() => true, () => false), 'le geste de l’hôte est vu par l’ami');
  await shot(a, 'amis-3-front-hote');
  await shot(b, 'amis-4-front-ami');
  for (const p of [a, b]) await p.evaluate(() => { window.__whist.stage.timeScale = 8; });

  console.log('Recharge, fin, revanche');
  await play([a, b], async () => { const s = await state(b); return s.phase === 'playing' && s.size === 2; }, 'seconde donne');
  await b.reload();
  await ready(b);
  await hit(b, /Retrouver mes amis/);
  await b.waitForFunction(() => window.__whist.mode === 'table');
  check(true, 'recharge en pleine donne : retour au même siège');
  await play([a, b], async () => (await state(a)).final && (await state(b)).final, 'classement');
  const totals = await Promise.all([a, b].map((p) => p.evaluate(() => { const g = window.__whist, n = g.view.players.length, me = g.friends.room.you; return Array.from({ length: n }, (_, s) => g.view.scores[(s - me + n) % n]); })));
  // Cumul recalculé d'après les annonces et les plis de chaque donne.
  const sums = await a.evaluate(() => { const v = window.__whist.view; return v.scores.every((t, s) => t === v.history.reduce((n, d) => { const A = d.bids[s], R = d.won[s]; return n + (A === R ? 5 * Math.max(1, A) : -5 * Math.abs(R - A)); }, 0)); });
  check(sums, 'cumuls conformes au barème');
  check(totals[0].length === 4 && JSON.stringify(totals[0]) === JSON.stringify(totals[1]), `mêmes scores chez les deux joueurs ${JSON.stringify(totals[0])}`);
  await shot(b, 'amis-5-classement');
  await hit(a, 'Revanche');
  await play([a, b], async () => { const s = await state(b); return s.phase === 'playing' && !s.final; }, 'revanche');
  check(true, 'revanche lancée pour toute la table');

  console.log('Coupure et départ de l’hôte');
  await a.evaluate(() => window.__whist.friends.link.ws.close());
  await a.waitForFunction(() => !document.querySelector('.banner').hidden);
  await a.waitForFunction(() => document.querySelector('.banner').hidden);
  check(true, 'connexion coupée puis rétablie toute seule');
  await a.evaluate(() => window.__whist.leave());
  await b.waitForFunction(() => { const r = window.__whist.friends.room; return r.seats[r.you].host; });
  check(true, 'l’hôte part : son rôle passe à l’ami');
  await play([b], async () => (await state(b)).final, 'fin avec un bot à la place de l’hôte');
  check(true, 'un bot finit la partie à la place de l’hôte');
  await hit(b, 'Changer la table');
  await b.waitForSelector('.lobby');
  check(true, 'retour au salon');
} catch (e) {
  problems.push(e.message.slice(0, 600));
}
await browser.close();
server?.kill();
if (problems.length) {
  console.log(`\n${problems.length} problème(s) :`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log('\nPartie entre amis conforme.');
