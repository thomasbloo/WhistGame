// Capture une page du serveur de développement : node tools/shot.mjs <chemin> <sortie.png> [LxH]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const [path, out, size = '1200x700'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|Slow/.test(m.text()) && console.log('[console]', m.text().slice(0, 1500)));
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto(`http://localhost:5173/${path}`);
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 }).catch(() => console.log('timeout'));
await p.screenshot({ path: out });
await b.close();
