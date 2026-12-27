// Pilotage rapide de l'application : node tools/drive.mjs LxH[m] "<url>" etape1 etape2 …
// étapes : wait:ms | shot:fichier | click:texte | eval:js | until:js | tap:x,y | key:touche
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const [size, url, ...steps] = process.argv.slice(2);
const mobile = size.endsWith('m');
const [w, h] = size.replace('m', '').split('x').map(Number);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(process.env.DSF ?? 1), hasTouch: mobile, isMobile: mobile });
const p = await ctx.newPage();
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|Slow/.test(m.text()) && console.log('[console]', m.text().slice(0, 800)));
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 800)));
await p.goto(url.startsWith('http') ? url : `http://localhost:5173/${url}`);
await p.waitForSelector('#loader', { state: 'detached', timeout: 120000 }).catch(() => console.log('chargement trop long'));
for (const s of steps) {
  const i = s.indexOf(':'), k = s.slice(0, i), v = s.slice(i + 1);
  try {
    if (k === 'wait') await p.waitForTimeout(Number(v));
    else if (k === 'shot') await p.screenshot({ path: v });
    else if (k === 'click') await p.getByRole('button', { name: v }).or(p.getByRole('radio', { name: v })).or(p.getByRole('tab', { name: v })).or(p.getByRole('menuitem', { name: v })).first().click({ timeout: 15000 });
    else if (k === 'eval') console.log(JSON.stringify(await p.evaluate(v)));
    else if (k === 'until') await p.waitForFunction(v, null, { timeout: 90000 });
    else if (k === 'tap') { const [x, y] = v.split(',').map(Number); await (mobile ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)); }
    else if (k === 'key') await p.keyboard.press(v);
  } catch (e) { console.log(`étape ${s} : ${e.message.split('\n')[0]}`); }
}
await b.close();
