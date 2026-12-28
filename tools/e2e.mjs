// Partie réelle pilotée dans un navigateur : menu, marche, assise, jeu, recharge en plein pli, scores, revanche.
// Usage : npm run e2e            (lance son propre serveur sur le build de dist/)
//         E2E_LIEU=place npm run e2e
//         E2E_URL=http://… npm run e2e
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }

const PORT = Number(process.env.E2E_PORT ?? 4179);
// E2E_LIEU=place : même parcours sur la place.
const LIEU = process.env.E2E_LIEU ?? 'casino';
const OUT = process.env.E2E_OUT ?? 'e2e-captures';
mkdirSync(OUT, { recursive: true });
let server = null;
let base = process.env.E2E_URL;
if (!base) {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
  base = `http://localhost:${PORT}/`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* pas encore prêt */ }
    if (i > 60) throw new Error('Le serveur d’aperçu ne répond pas : lancer « npm run build » d’abord.');
    await new Promise((r) => setTimeout(r, 250));
  }
}
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const check = (ok, text) => {
  console.log(`${ok ? '  ✓' : '  ✗'} ${text}`);
  if (!ok) problems.push(text);
};

async function open(options, path = '') {
  const ctx = await browser.newContext(options);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader/i.test(m.text()))) problems.push(`console : ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => problems.push(`exception : ${e.message}`));
  await page.goto(`${base}${path}${path.includes('?') ? '&' : '?'}lieu=${LIEU}`);
  await ready(page);
  return page;
}
async function ready(page) {
  await page.waitForSelector('#loader', { state: 'detached', timeout: 120_000 });
  await page.evaluate(() => { window.__whist.stage.timeScale = 6; });
  await sharpness(page, 0.2);
}
/** Attend que le morceau voulu soit seul à jouer. */
const plays = (page, track) => page.waitForFunction((t) => {
  const d = window.__whist.audio.music?.decks;
  return !!d && Object.keys(d).every((k) => d[k].el.paused === (k !== t)) && d[t].el.currentTime > 0;
}, track, { timeout: 15000 }).then(() => true, () => false);

/** Sans carte graphique, l'essai tourne en basse définition et ne repasse en pleine résolution que pour les captures. */
const sharpness = (page, ratio) => page.evaluate((r) => { const s = window.__whist.stage; s.auto = false; s.ratio = r; s.resize(); }, ratio);
async function shot(page, name) {
  await sharpness(page, 1);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  await sharpness(page, 0.2);
}
const dbg = (page) => page.evaluate(() => { const d = window.__whist.debug; return { mode: d.mode, settled: d.settled, view: d.view }; });
const button = (page, name) => page.getByRole('button', { name }).first();

/** Position à l'écran de la partie visible d'une carte de sa main. */
const cardPoint = (page, card) => page.evaluate((c) => {
  const { stage } = window.__whist;
  const p = stage.local.hand.find((x) => x.face === c);
  if (!p) return null;
  const v = p.position.clone().set(-0.030, 0.040, 0).applyMatrix4(p.matrixWorld);
  return stage.toScreen(v);
}, card);

/** Joue comme une personne jusqu'à ce que `stop` soit vrai, en utilisant boutons et cartes à l'écran. */
async function play(page, stop, touch = false) {
  const tap = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const seen = { trickHeld: 0, blindShown: false, illegalRefused: false, clicks: 0, dealEnds: 0, sizes: new Set() };
  const t0 = Date.now();
  let last = '', moved = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900_000) throw new Error('Partie trop longue');
    const d = await dbg(page);
    if (await stop(d, seen)) return seen;
    const next = button(page, /^(Donne suivante|Voir le classement)/);
    if (await next.isVisible().catch(() => false)) {
      const rows = await page.locator('.scores tbody tr').count();
      if (rows !== d.view.players.length) problems.push('tableau des scores incomplet');
      seen.dealEnds++;
      await next.click();
      continue;
    }
    const v = d.view;
    const key = v ? `${v.revision}` : '';
    if (!v || !d.settled || v.legal.type === 'none' || key === last) {
      if (Date.now() - moved > 90_000) {
        await page.screenshot({ path: `${OUT}/attente.png` });
        throw new Error(`Attente sans fin : ${JSON.stringify({ mode: d.mode, settled: d.settled, phase: v?.phase, active: v?.active, legal: v?.legal, rev: key, last })}`);
      }
      await page.waitForTimeout(60);
      continue;
    }
    if (process.env.E2E_TRACE) console.log(((Date.now() - t0) / 1000).toFixed(1), v.dealIndex, v.phase, JSON.stringify(v.legal));
    if (v.blind && v.hands[0] !== null) problems.push('la main cachée est visible du joueur local');
    if (v.legal.type === 'bid') {
      if (v.legal.forbidden !== null) {
        const barred = page.locator('.chip.barred');
        if ((await barred.count()) !== 1 || (await barred.getAttribute('data-chip')) !== `n${v.legal.forbidden}`) problems.push('annonce interdite mal signalée');
        await barred.click({ force: true });
        if ((await dbg(page)).view.revision !== v.revision) problems.push('annonce interdite acceptée');
      }
      // Chaque jeton répond sur toute sa zone : un doigt un peu haut ou bas ne prend pas le voisin.
      const mixed = await page.evaluate(() => [...document.querySelectorAll('.chip')].filter((b) => {
        const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        return [-16, 0, 16].some((d) => { const t = document.elementFromPoint(x, y + d); return t?.classList.contains('chip') && t !== b; });
      }).map((b) => b.getAttribute('aria-label')));
      if (mixed.length) problems.push(`jetons qui se chevauchent : ${mixed.join(', ')}`);
      // Main et cartes restent sous les jetons, même tête baissée.
      if (v.size > 1 && !seen.sizes.has(v.size)) {
        seen.sizes.add(v.size);
        const hidden = await page.evaluate(async () => {
          const g = window.__whist, s = g.stage, was = s.rig.pitch, out = [];
          const place = () => s.rack.slots.map((c) => c.halo.parent.position.clone());
          await new Promise((r) => setTimeout(r, 600));
          const before = place();
          for (const pitch of [0, -0.3, -1]) {
            s.rig.pitch = pitch;
            await new Promise((r) => setTimeout(r, 900));
            if (place().some((p, i) => p.distanceTo(before[i]) > 0.001)) out.push(`${pitch} : jetons déplacés sur la table`);
            const low = Math.max(...[...document.querySelectorAll('.chip')].map((b) => b.getBoundingClientRect()).map((r) => r.y + r.height / 2));
            const top = Math.min(...s.local.hand.map((c) => s.toScreen(c.position.clone().set(0, 0.059, 0).applyMatrix4(c.matrixWorld)).y));
            if (top < low + 8) out.push(`${pitch} : ${Math.round(low)} / ${Math.round(top)}`);
          }
          s.rig.pitch = was;
          return out;
        });
        if (hidden.length) problems.push(`jetons cachés ou mobiles (${v.size} cartes, regard ${hidden.join(', ')})`);
      }
      const want = v.legal.forbidden === 0 ? 1 : 0;
      await page.getByRole('button', { name: `Annoncer ${want}`, exact: true }).click();
      if ((await dbg(page)).view.revision !== v.revision) problems.push('annonce envoyée sans confirmation');
      const box = await page.locator('.chip').first().boundingBox();
      if (box.width < 44 || box.height < 44) problems.push(`jeton trop petit pour le doigt : ${Math.round(box.width)}×${Math.round(box.height)}`);
      await button(page, `Confirmer ${want}`).click();
    } else if (v.legal.type === 'auction') {
      if (v.legal.canPass) await button(page, 'Passer').click();
      else await button(page, /^Proposer/).click();
    } else if (v.legal.type === 'playBlind') {
      seen.blindShown = true;
      await button(page, 'Poser ma carte').click();
    } else {
      const hand = v.hands[0];
      const bad = hand.find((c) => !v.legal.cards.includes(c));
      if (bad !== undefined && !seen.illegalRefused) {
        const q = await cardPoint(page, bad);
        await tap(q.x, q.y);
        await page.waitForTimeout(500);
        const q2 = await cardPoint(page, bad);
        await tap(q2.x, q2.y);
        await page.waitForTimeout(200);
        const now = (await dbg(page)).view;
        if (!now.hands[0].includes(bad)) problems.push('carte interdite acceptée');
        else if (now.revision !== v.revision) problems.push('carte jouée sans confirmation en visant une carte interdite');
        seen.illegalRefused = true;
      }
      const c = v.legal.cards[0];
      for (let i = 0; i < 12; i++) {
        const q = await cardPoint(page, c);
        if (!q) break;
        const sel = await page.evaluate(() => window.__whist.selectedCard);
        if (sel === c) {
          if (!seen.twice) {
            // Toucher deux fois la même carte ne la joue pas.
            await tap(q.x, q.y);
            await page.waitForTimeout(300);
            const q3 = await cardPoint(page, c);
            if (q3) await tap(q3.x, q3.y);
            await page.waitForTimeout(300);
            seen.twice = true;
            if ((await dbg(page)).view.revision !== v.revision) problems.push('carte jouée par un double toucher');
          }
          await button(page, /^Jouer/).click();
          seen.clicks++;
          break;
        }
        await tap(q.x, q.y);
        await page.waitForTimeout(250);
      }
    }
    last = (await dbg(page)).view.revision === v.revision ? '' : key;
    if (!last && Date.now() - moved > 60_000) {
      await page.screenshot({ path: `${OUT}/blocage.png` });
      throw new Error(`Partie bloquée : ${JSON.stringify(v.legal)} main ${v.hands[0]} choisie ${await page.evaluate(() => window.__whist.selectedCard)}`);
    }
    if (last) moved = Date.now();
  }
}

// Trois parcours indépendants, menés de front pour gagner du temps.
async function desktop() {
  console.log('Ordinateur : du menu à la revanche');
  const p = await open({ viewport: { width: 1280, height: 720 } });
  await shot(p, '01-menu');
  await button(p, 'Jouer contre les bots').click();
  await p.waitForTimeout(1500);
  await shot(p, '02-tenue');
  await p.getByRole('tab', { name: 'La table' }).click();
  await p.getByRole('radio', { name: 'Aller-retour' }).click();
  for (let i = 0; i < 10; i++) await button(p, 'Moins').click();
  check((await p.locator('.setup output').innerText()) === '3', 'maximum réglé à 3 cartes');
  check(/5 donnes/.test(await p.locator('.summary').innerText()), 'séquence annoncée : 5 donnes');
  await button(p, LIEU === 'place' ? 'Entrer sur la place' : 'Entrer dans le salon').click();
  await p.waitForFunction(() => window.__whist.mode === 'walk', null, { timeout: 60_000 });
  await p.waitForTimeout(900);
  await shot(p, '03-marche');
  await p.evaluate(() => { window.__whist.stage.timeScale = 1; });
  const start = await p.evaluate(() => window.__whist.stage.local.char.root.position.toArray());
  // Marche au clavier vers la chaise, en corrigeant le cap comme un joueur.
  for (let i = 0; i < 120; i++) {
    const s = await p.evaluate(() => {
      const g = window.__whist, c = g.stage.world.chairs[0].root.position, q = g.stage.local.char.root.position;
      const want = Math.atan2(-(c.x - q.x), -(c.z - q.z));
      let d = want - g.stage.rig.walkYaw;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return { can: g.stage.canSit, d };
    });
    if (s.can) break;
    if (Math.abs(s.d) > 0.1) {
      await p.mouse.move(640, 300);
      await p.mouse.down();
      await p.mouse.move(640 - s.d / 0.0042 * 0.8, 300, { steps: 3 });
      await p.mouse.up();
    }
    await p.keyboard.down('KeyW');
    await p.waitForTimeout(220);
    await p.keyboard.up('KeyW');
  }
  const near = await p.evaluate(() => ({ can: window.__whist.stage.canSit, at: window.__whist.stage.local.char.root.position.toArray() }));
  check(await plays(p, 'menu'), 'musique du menu, encore pendant la marche');
  check(near.can && Math.hypot(near.at[0] - start[0], near.at[2] - start[2]) > 0.4, 'marche jusqu’à la chaise libre');
  await p.keyboard.press('e');
  await p.waitForTimeout(2600);
  await shot(p, '04-assise');
  await p.waitForFunction(() => window.__whist.mode === 'table', null, { timeout: 60_000 });
  check(true, 'assise puis distribution');
  check(await plays(p, 'partie'), 'thème de la partie une fois assis');
  await p.evaluate(() => { window.__whist.stage.timeScale = 6; });

  let seen = await play(p, async (d) => d.view && d.view.size === 2 && d.view.phase === 'playing' && d.settled && d.view.active === 0 && d.view.trick.length > 0 && d.view.dealIndex === 1);
  check(seen.blindShown, 'donne à une carte jouée à l’aveugle');
  const before = await dbg(p);
  await shot(p, '05-pli');
  await p.reload();
  await ready(p);
  await button(p, /Reprendre la partie/).click();
  await p.waitForFunction(() => window.__whist.debug.view && window.__whist.debug.settled && window.__whist.mode === 'table', null, { timeout: 60_000 });
  const after = await dbg(p);
  check(JSON.stringify(before.view) === JSON.stringify(after.view), 'recharge en plein pli : partie identique, aucune action rejouée');
  await p.waitForTimeout(800);
  await shot(p, '06-reprise');
  seen = await play(p, async () => button(p, 'Revanche').isVisible().catch(() => false));
  check(seen.clicks > 0, 'cartes choisies en 3D puis jouées');
  const end = await dbg(p);
  const sum = end.view.players.map((_, i) => end.view.history.reduce((a, h) => a + (h.bids[i] === h.won[i] ? 5 * Math.max(1, h.bids[i]) : -5 * Math.abs(h.won[i] - h.bids[i])), 0));
  check(end.view.history.length === 5 && JSON.stringify(sum) === JSON.stringify(end.view.scores), 'cinq donnes, cumuls conformes au barème');
  await p.waitForTimeout(700);
  await shot(p, '07-classement');
  await button(p, 'Revanche').click();
  await p.waitForFunction(() => window.__whist.debug.view?.dealIndex === 0 && window.__whist.debug.settled, null, { timeout: 60_000 });
  const again = await dbg(p);
  check(again.view.scores.every((s) => s === 0) && again.view.history.length === 0 && again.view.sequence.length === 5, 'revanche : scores à zéro, mêmes réglages');
  await p.context().close();
}

const phone = { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36' };
async function landscape() {
  console.log('Téléphone couché : enchère à 13 cartes');
  let seen;
  const m = await open({ ...phone, viewport: { width: 844, height: 390 } }, '?essai=enchere&donneur=1&graine=9');
  seen = await play(m, async (d) => d.view?.phase === 'bidding' && d.settled && d.view.active === 0, true);
  await m.waitForTimeout(700);
  await shot(m, '08-tel-annonce');
  seen = await play(m, async (d) => d.view?.phase === 'playing' && d.settled && d.view.active === 0 && d.view.tricks.length === 2, true);
  await m.waitForTimeout(500);
  await shot(m, '09-tel-pli');
  const w = await dbg(m);
  check(w.view.auction.best !== null && w.view.bids[w.view.auction.best.seat] === w.view.auction.best.count, 'contrat du gagnant figé comme annonce');
  check(w.view.turnUp === null && w.view.trump === w.view.auction.best.suit, 'atout issu de l’enchère');
  await m.context().close();
}

async function portrait() {
  console.log('Téléphone debout : main de 17 cartes');
  const q = await open({ ...phone, viewport: { width: 390, height: 844 } }, '?essai=main17&donneur=2&graine=4&avatar=bruno');
  const seen = await play(q, async (d) => d.view?.phase === 'playing' && d.settled && d.view.active === 0 && d.view.tricks.length === 1, true);
  await q.waitForTimeout(600);
  await shot(q, '10-debout-main');
  check(seen.clicks > 0, 'main de 17 cartes jouable au doigt');
  // Une émote ne laisse pas de trace : les mains reviennent tenir le bas de l'éventail.
  const grip = () => q.evaluate(() => {
    const a = window.__whist.stage.local, n = a.fanHalf * 0.62;
    a.fan.updateMatrixWorld(true);
    return ['L', 'R'].map((k) => { const p = a.fan.position.clone(); a.char.arms[k].end.getWorldPosition(p); a.fan.worldToLocal(p); return { x: Math.abs(p.x) - n, y: p.y }; });
  });
  const held = await grip();
  await q.evaluate(() => window.__whist.emote('applaudir'));
  await q.waitForTimeout(4500);
  const after = await grip();
  check(held.every((p, i) => p.y > -0.24 && Math.hypot(p.x - after[i].x, p.y - after[i].y) < 0.012), `mains sur les cartes, avant et après une émote ${JSON.stringify([held, after])}`);
  const at = await q.evaluate(() => { const s = window.__whist.stage; return s.toScreen(s.local.tablePoint(0, 0, 0.77)); });
  const rev = (await dbg(q)).view.revision;
  await q.touchscreen.tap(at.x, at.y);
  const big = q.locator('.peek .bigcard');
  const until = (state) => big.waitFor({ state, timeout: 5000 }).then(() => true, () => false);
  const shown = await until('visible');
  await q.waitForTimeout(300);
  if (shown) await q.touchscreen.tap(195, 420);
  check(shown && (await until('hidden')) && (await dbg(q)).view.revision === rev, 'atout affiché en grand puis refermé, sans jouer de carte');
  await q.context().close();
}

for (const r of await Promise.allSettled([desktop(), landscape(), portrait()])) if (r.status === 'rejected') problems.push(`interruption : ${r.reason.stack}`);
await browser.close();
server?.kill();
if (problems.length) {
  console.log(`\n${problems.length} problème(s) :\n- ${[...new Set(problems)].join('\n- ')}`);
  process.exit(1);
}
console.log('\nTout est conforme.');
