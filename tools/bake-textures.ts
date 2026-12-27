/** Dessine les textures originales du salon (bois, tapis, papier peint, ville, affiches…). */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { clamp, mix, smoothstep } from './lib/sdf';

const OUT = 'public/textures';
mkdirSync(OUT, { recursive: true });

// Bruit de valeur périodique, pour des textures raccordables.
const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x + s * 131, 374761393) ^ Math.imul(y + s * 57, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x: number, y: number, px: number, py: number, s: number) => {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (a: number, p: number) => ((a % p) + p) % p;
  const g = (i: number, j: number) => hash(w(ix + i, px), w(iy + j, py), s);
  return mix(mix(g(0, 0), g(1, 0), u), mix(g(0, 1), g(1, 1), u), v);
};
const fbm = (u: number, v: number, fx: number, fy: number, s: number, oct = 5) => {
  let a = 0.5, t = 0, n = 0;
  for (let o = 0; o < oct; o++) {
    t += a * noise(u * fx, v * fy, fx, fy, s + o);
    n += a;
    a *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return t / n;
};
type RGB = [number, number, number];
const hex = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const scale3 = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

async function paint(name: string, size: number, f: (u: number, v: number) => RGB, q = 82) {
  const buf = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = f((x + 0.5) / size, (y + 0.5) / size);
    const o = (y * size + x) * 3;
    for (let k = 0; k < 3; k++) buf[o + k] = clamp(Math.round(c[k]!), 0, 255);
  }
  const info = await sharp(buf, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: q }).toFile(`${OUT}/${name}.webp`);
  console.log(name, `${(info.size / 1024).toFixed(0)} Ko`);
}

const grain = (u: number, v: number, s: number, dark: RGB, light: RGB): RGB => {
  const warp = fbm(u, v, 2, 5, s, 4) * 1.4;
  const rings = 0.5 + 0.5 * Math.sin((v * 9 + warp * 3.2) * Math.PI * 2);
  const fine = fbm(u, v, 6, 190, s + 20, 3);
  const pores = smoothstep(0.62, 0.8, noise(u * 40, v * 420, 40, 420, s + 40));
  const t = clamp(0.16 + 0.5 * rings * 0.7 + 0.55 * (fine - 0.35), 0, 1);
  return scale3(lerp3(dark, light, t), 1 - 0.32 * pores);
};

await paint('walnut', 1024, (u, v) => grain(u, v, 3, hex(0x2c150a), hex(0x7d4726)));

await paint('parquet', 1024, (u, v) => {
  // Point de Hongrie : lames inclinées, alternées par colonne.
  const cols = 4, rows = 10;
  const cx = u * cols, col = Math.floor(cx), fx = cx - col;
  const dir = col % 2 === 0 ? 1 : -1;
  const yy = v * rows + dir * (fx - 0.5) * 2.0;
  const row = Math.floor(yy), fy = yy - row;
  const id = hash(col, ((row % rows) + rows) % rows, 9);
  const seam = Math.min(smoothstep(0, 0.035, fy), smoothstep(0, 0.035, 1 - fy), smoothstep(0, 0.012, fx), smoothstep(0, 0.012, 1 - fx));
  const along = fx * 0.3 + id * 0.7;
  const c = grain((along + 10) % 1, (fy * 0.12 + id * 3.1) % 1, 5, hex(0x2a160c), hex(0x74431f));
  return scale3(c, (0.72 + 0.5 * id) * mix(0.28, 1, seam));
});

await paint('wallpaper', 512, (u, v) => {
  // Éventails Art déco superposés.
  const n = 2;
  let best: RGB = hex(0x0e2b30);
  const base = hex(0x0d2a30), gold = hex(0xb58a45), dim = hex(0x1b444a);
  outer: for (let r = -3; r <= 9; r++) {
    for (let k = -1; k <= n; k++) {
      const cy = (8 - r) / 8 + 0.125;
      const cx = (k + (((r % 2) + 2) % 2) * 0.5) / n + 0.25;
      const dx = (u - cx) * n, dy = (cy - v) * n;
      const d = Math.hypot(dx, dy);
      if (d < 0.5 && dy > -0.02) {
        const a = Math.atan2(dy, dx);
        const ring = Math.min(Math.abs(d - 0.485), Math.abs(d - 0.445) * 1.6);
        const inner = Math.abs(d - 0.16);
        const ray = Math.abs(((a / Math.PI) * 9 + 0.5) % 1 - 0.5) * d;
        const line = Math.max(1 - smoothstep(0.004, 0.010, ring), 1 - smoothstep(0.003, 0.008, inner), d > 0.16 && d < 0.445 ? 0.75 * (1 - smoothstep(0.004, 0.012, ray)) : 0);
        best = lerp3(lerp3(base, dim, 0.75 * smoothstep(0.5, 0.05, d)), gold, line);
        break outer;
      }
    }
  }
  return scale3(best, 0.92 + 0.16 * fbm(u, v, 32, 32, 4, 3));
}, 88);

await paint('marble', 1024, (u, v) => {
  const w = fbm(u, v, 3, 3, 11, 6);
  const x = fbm(u, v, 4, 4, 23, 6);
  const vein = 1 - smoothstep(0.0, 0.035, Math.abs(w - 0.5 + (x - 0.5) * 0.35));
  const thin = 1 - smoothstep(0.0, 0.012, Math.abs(x - 0.52));
  let c = lerp3(hex(0x0b1614), hex(0x1c3a33), fbm(u, v, 5, 5, 31, 5));
  c = lerp3(c, hex(0xcab58c), vein * 0.6);
  return lerp3(c, hex(0xe8dcc0), thin * 0.3);
});

await paint('fabric', 512, (u, v) => {
  // Relief neutre : feutre, velours et cuir multiplient cette texture par leur couleur.
  const n = 0.55 * fbm(u, v, 60, 60, 2, 3) + 0.45 * hash(Math.floor(u * 512), Math.floor(v * 512), 6);
  const g = 205 + 60 * (n - 0.5) + 26 * (fbm(u, v, 4, 4, 8, 3) - 0.5);
  return [g, g, g];
}, 70);

const svg = async (name: string, w: number, h: number, body: string, noiseAmt = 0, q = 84) => {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  let img = sharp(Buffer.from(doc)).removeAlpha();
  if (noiseAmt) {
    const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const n = 1 + noiseAmt * (hash(x, y, 1) - 0.5 + 0.8 * (noise(x / 9, y / 9, 999, 999, 2) - 0.5));
      for (let k = 0; k < 3; k++) {
        const o = (y * info.width + x) * 3 + k;
        data[o] = clamp(data[o]! * n, 0, 255);
      }
    }
    img = sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } });
  }
  const r = await img.webp({ quality: q }).toFile(`${OUT}/${name}.webp`);
  console.log(name, `${(r.size / 1024).toFixed(0)} Ko`);
};

// — Tapis rond : rosace, rayons et frise d'éventails.
{
  const c = 512;
  const P = (r: number, a: number) => `${(c + r * Math.cos(a)).toFixed(1)},${(c + r * Math.sin(a)).toFixed(1)}`;
  let s = `<rect width="1024" height="1024" fill="#1a0c12"/><circle cx="${c}" cy="${c}" r="510" fill="#4b1320"/>`;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, b = ((i + 0.5) / 48) * Math.PI * 2;
    s += `<path d="M${P(150, a)} L${P(372, a)} L${P(372, b)} L${P(150, b)}Z" fill="${i % 4 === 0 ? '#7a2434' : i % 2 ? '#3a0f1b' : '#5f1a2a'}"/>`;
  }
  for (const [r, w, col] of [[506, 8, '#c09450'], [488, 5, '#1b2f3a'], [474, 3, '#c09450'], [384, 5, '#c09450'], [374, 3, '#1b2f3a'], [150, 5, '#c09450'], [138, 3, '#1b2f3a']] as const) {
    s += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
  }
  s += `<circle cx="${c}" cy="${c}" r="429" fill="none" stroke="#142a33" stroke-width="84"/>`;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * 360;
    let f = '';
    for (let k = 0; k <= 6; k++) {
      const t = ((k - 3) / 3) * 1.15;
      f += `<line x1="0" y1="34" x2="${(Math.sin(t) * 58).toFixed(1)}" y2="${(34 - Math.cos(t) * 58).toFixed(1)}" stroke="#c09450" stroke-width="2.4"/>`;
    }
    f += `<path d="M-48,12 A54,54 0 0 1 48,12" fill="none" stroke="#c09450" stroke-width="4"/><path d="M-26,24 A29,29 0 0 1 26,24" fill="none" stroke="#a63a45" stroke-width="5"/>`;
    s += `<g transform="rotate(${a} ${c} ${c}) translate(${c} ${c - 425})">${f}</g>`;
  }
  s += `<circle cx="${c}" cy="${c}" r="136" fill="#142a33"/>`;
  for (let i = 0; i < 16; i++) s += `<path transform="rotate(${i * 22.5} ${c} ${c})" d="M${c},${c} L${c - 15},${c - 80} L${c},${c - 128} L${c + 15},${c - 80}Z" fill="${i % 2 ? '#7a2434' : '#c09450'}"/>`;
  await svg('carpet', 1024, 1024, s, 0.34);
}

// — Ville de nuit derrière les fenêtres.
{
  const W = 1024, H = 1024;
  let s = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050b20"/><stop offset=".5" stop-color="#10265a"/><stop offset=".8" stop-color="#2c4d8c"/><stop offset="1" stop-color="#5a6fa0"/></linearGradient><radialGradient id="m"><stop offset="0" stop-color="#fdf6df"/><stop offset=".3" stop-color="#f3e6bd" stop-opacity=".55"/><stop offset="1" stop-color="#8fb0ff" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`;
  for (let i = 0; i < 150; i++) s += `<circle cx="${hash(i, 1, 2) * W}" cy="${hash(i, 2, 2) * H * 0.6}" r="${0.5 + hash(i, 3, 2) * 1.5}" fill="#dfe8ff" opacity="${0.3 + 0.7 * hash(i, 4, 2)}"/>`;
  s += `<circle cx="700" cy="250" r="190" fill="url(#m)"/><circle cx="700" cy="250" r="52" fill="#fff6dc"/><circle cx="684" cy="240" r="9" fill="#e6d8ae" opacity=".7"/><circle cx="716" cy="266" r="13" fill="#e6d8ae" opacity=".6"/>`;
  for (let layer = 0; layer < 3; layer++) {
    const col = ['#1c3264', '#101f45', '#070e24'][layer]!;
    let x = -20, i = 0;
    while (x < W) {
      const w = 46 + hash(i, layer, 5) * 74;
      const h = 190 + hash(i, layer, 6) * (330 - layer * 70) - layer * 20;
      const y = H - h;
      const deco = hash(i, layer, 7);
      let b = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}"/>`;
      if (deco > 0.35) b += `<rect x="${x + w * 0.16}" y="${y - 26}" width="${w * 0.68}" height="30" fill="${col}"/><rect x="${x + w * 0.31}" y="${y - 52}" width="${w * 0.38}" height="30" fill="${col}"/>`;
      if (deco > 0.7) b += `<path d="M${x + w * 0.38},${y - 50} L${x + w * 0.5},${y - 128} L${x + w * 0.62},${y - 50}Z" fill="${col}"/><circle cx="${x + w * 0.5}" cy="${y - 130}" r="2.6" fill="#ff6a5a"/>`;
      for (let wy = y + 12; wy < H; wy += 17) for (let wx = x + 7; wx < x + w - 8; wx += 12) {
        const r = hash(Math.floor(wx), Math.floor(wy), 8 + layer);
        if (r > 0.72) b += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="5.4" height="9" fill="${r > 0.93 ? '#fff0c0' : '#f0b25c'}" opacity="${(0.35 + layer * 0.25).toFixed(2)}"/>`;
      }
      s += b;
      x += w + hash(i, layer, 9) * 12 - 3;
      i++;
    }
  }
  await svg('city', W, H, s, 0.05, 80);
}

// — Affiches originales.
{
  const W = 512, H = 768;
  const frame = (bg: string, inner: string) => `<rect width="${W}" height="${H}" fill="#e9dcbf"/><rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="${bg}"/>${inner}<rect x="34" y="34" width="${W - 68}" height="${H - 68}" fill="none" stroke="#d8b56d" stroke-width="4"/>`;
  let rays = '';
  for (let i = -9; i <= 9; i++) rays += `<path d="M256,520 L${256 + Math.tan((i * 0.16) - 0.045) * 700},-180 L${256 + Math.tan((i * 0.16) + 0.045) * 700},-180Z" fill="#c98f3e" opacity=".8"/>`;
  const spade = (x: number, y: number, k: number, f: string) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0,-60 C16,-28 58,-8 58,24 C58,52 22,60 8,34 C10,54 16,62 26,70 L-26,70 C-16,62 -10,54 -8,34 C-22,60 -58,52 -58,24 C-58,-8 -16,-28 0,-60Z" fill="${f}"/></g>`;
  await svg('poster1', W, H, frame('#12303a', `<clipPath id="c"><rect x="38" y="38" width="436" height="692"/></clipPath><g clip-path="url(#c)">${rays}<circle cx="256" cy="520" r="190" fill="#0c2027"/><circle cx="256" cy="520" r="172" fill="none" stroke="#d8b56d" stroke-width="5"/>${spade(256, 505, 2.0, '#e9dcbf')}<rect x="38" y="650" width="436" height="90" fill="#0c2027"/></g><rect x="120" y="684" width="272" height="8" fill="#d8b56d"/><rect x="160" y="702" width="192" height="4" fill="#d8b56d"/>`), 0.1);
  let eyes = '';
  for (let i = 0; i < 5; i++) eyes += `<g transform="translate(256 640) rotate(${(i - 2) * 17})"><rect x="-62" y="-330" width="124" height="190" rx="12" fill="#f1e6cd" stroke="#2a1118" stroke-width="4"/><g transform="translate(0 -236) scale(.62)">${spade(0, 0, 1, i % 2 ? '#a5202e' : '#17161c')}</g></g>`;
  await svg('poster2', W, H, frame('#6b1420', `<circle cx="256" cy="330" r="200" fill="#8d2030"/><circle cx="256" cy="330" r="150" fill="#b1343f"/>${eyes}<path d="M150,640 C200,590 312,590 362,640 L340,734 L172,734Z" fill="#1b1015"/>`), 0.1);
  let waves = '';
  for (let r = 0; r < 9; r++) for (let k = -1; k < 6; k++) {
    const cx = k * 96 + (r % 2) * 48 + 16, cy = 480 + r * 34;
    for (const [rr, f] of [[48, '#1c5c62'], [36, '#e9dcbf'], [28, '#1c5c62'], [16, '#d8b56d'], [8, '#0d2c33']] as const) waves += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="${f}"/>`;
  }
  await svg('poster3', W, H, frame('#e6a34a', `<clipPath id="c"><rect x="38" y="38" width="436" height="692"/></clipPath><g clip-path="url(#c)"><circle cx="256" cy="330" r="150" fill="#c9412f"/><circle cx="256" cy="330" r="118" fill="#d9603e"/>${waves}<path d="M110,440 L402,440 L356,506 L156,506Z" fill="#12252c"/><rect x="246" y="190" width="10" height="250" fill="#12252c"/><path d="M262,196 L392,424 L262,424Z" fill="#f1e6cd"/><path d="M240,226 L240,424 L136,424Z" fill="#f7eedb"/></g>`), 0.1);
}

// — Roulette : couronne numérotée vue de dessus.
{
  let s = '<rect width="512" height="512" fill="#2a130a"/>';
  for (let i = 0; i < 37; i++) {
    const a0 = (i / 37) * Math.PI * 2, a1 = ((i + 1) / 37) * Math.PI * 2;
    const q = (r: number, a: number) => `${256 + r * Math.cos(a)},${256 + r * Math.sin(a)}`;
    s += `<path d="M${q(232, a0)} A232,232 0 0 1 ${q(232, a1)} L${q(150, a1)} A150,150 0 0 0 ${q(150, a0)}Z" fill="${i === 0 ? '#1f7a4a' : i % 2 ? '#a11f2b' : '#15141a'}" stroke="#d8b56d" stroke-width="3"/>`;
  }
  s += '<circle cx="256" cy="256" r="150" fill="#5a2e16"/><circle cx="256" cy="256" r="244" fill="none" stroke="#d8b56d" stroke-width="8"/>';
  for (let i = 0; i < 8; i++) s += `<path transform="rotate(${i * 45} 256 256)" d="M256,256 L244,150 L256,120 L268,150Z" fill="#c09450"/>`;
  await svg('roulette', 512, 512, s, 0.05);
  // Tapis de mise.
  let t = '<rect width="1024" height="512" fill="#0d4a38"/>';
  for (let c = 0; c < 12; c++) for (let r = 0; r < 3; r++) {
    const x = 150 + c * 64, y = 90 + r * 88;
    t += `<rect x="${x}" y="${y}" width="64" height="88" fill="none" stroke="#e9dcbf" stroke-width="3"/><ellipse cx="${x + 32}" cy="${y + 44}" rx="22" ry="30" fill="${(c + r) % 2 ? '#a11f2b' : '#15141a'}"/>`;
  }
  t += '<rect x="86" y="90" width="64" height="264" fill="none" stroke="#e9dcbf" stroke-width="3"/><ellipse cx="118" cy="222" rx="20" ry="50" fill="#1f7a4a"/>';
  for (let c = 0; c < 6; c++) t += `<rect x="${150 + c * 128}" y="354" width="128" height="70" fill="none" stroke="#e9dcbf" stroke-width="3"/>`;
  await svg('betting', 1024, 512, t, 0.14);
}
