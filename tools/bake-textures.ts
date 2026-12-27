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
  const t = clamp(0.30 + 0.30 * rings * 0.7 + 0.55 * (fine - 0.35), 0, 1);
  return scale3(lerp3(dark, light, t), 1 - 0.32 * pores);
};

await paint('walnut', 1024, (u, v) => grain(u, v, 3, hex(0x2e1a0d), hex(0x86552d)));

await paint('parquet', 1024, (u, v) => {
  // Bâtons rompus à 45° : lames de 4 modules, motif périodique sur la tuile.
  const n = 4, m = 12, W = 1 / (Math.SQRT2 * m);
  const a = (u + v) / Math.SQRT2 / W, b = (v - u) / Math.SQRT2 / W;
  const i = Math.floor(a), j = Math.floor(b), k = (((i - j) % (2 * n)) + 2 * n) % (2 * n);
  const horiz = k < n;
  const along = horiz ? a - (i - k) : b - (j - (2 * n - 1 - k)), across = horiz ? b - j : a - i;
  const ca = horiz ? i - k + n / 2 : i + 0.5, cb = horiz ? j + 0.5 : j - (2 * n - 1 - k) + n / 2;
  const wrap = (x: number) => Math.round((((x / (Math.SQRT2 * m)) % 1) + 1) * 960) % 960;
  const id = hash(wrap((ca - cb) / 1), wrap((ca + cb) / 1), 9), id2 = hash(wrap(ca - cb), wrap(ca + cb), 13);
  const seam = Math.min(smoothstep(0, 0.045, across), smoothstep(0, 0.045, 1 - across), smoothstep(0, 0.045, along), smoothstep(0, 0.045, n - along));
  const c = grain((along * 0.06 + id * 0.7 + 10) % 1, (across * 0.09 + id2 * 3.1) % 1, 5, hex(0x371c0d), hex(0x93582b));
  return scale3(c, (0.62 + 0.62 * id) * (horiz ? 1.06 : 0.92) * mix(0.25, 1, seam));
});

await paint('wallpaper', 512, (u, v) => {
  // Laque émeraude, écailles ton sur ton à peine dorées.
  const n = 4, base = hex(0x07281d), dim = hex(0x0b382a), gold = hex(0x6b5c30);
  let best: RGB = base;
  outer: for (let r = -2; r <= n * 2 + 2; r++) for (let k = -1; k <= n; k++) {
    const cy = 1 - r / (n * 2) + 0.12, cx = (k + (((r % 2) + 2) % 2) * 0.5) / n + 0.125;
    const dx = (u - cx) * n, dy = (cy - v) * n, d = Math.hypot(dx, dy);
    if (d < 0.5 && dy > -0.02) {
      const line = 1 - smoothstep(0.006, 0.018, Math.abs(d - 0.485));
      best = lerp3(lerp3(base, dim, smoothstep(0.5, 0.0, d)), gold, line * 0.42);
      break outer;
    }
  }
  return scale3(best, 0.9 + 0.2 * fbm(u, v, 24, 24, 4, 3));
}, 88);

await paint('marble', 1024, (u, v) => {
  const w = fbm(u, v, 3, 3, 11, 6);
  const x = fbm(u, v, 4, 4, 23, 6);
  const vein = 1 - smoothstep(0.0, 0.035, Math.abs(w - 0.5 + (x - 0.5) * 0.35));
  const thin = 1 - smoothstep(0.0, 0.012, Math.abs(x - 0.52));
  let c = lerp3(hex(0x1a0f0a), hex(0x4a2c1c), fbm(u, v, 5, 5, 31, 5));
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

// — Grand tapis émeraude : bordure dorée à angles rentrants, cercle et quatre éventails.
{
  const S = 1536, half = 3.05, px = (m: number) => (m / half) * (S / 2), c = S / 2, gold = '#c79a45', pale = '#a67d36';
  const notch = (inset: number) => {
    const R = px(half) - inset, n = px(0.55);
    const q: [number, number][] = [[-R + n, -R], [R - n, -R], [R - n, -R + n], [R, -R + n], [R, R - n], [R - n, R - n], [R - n, R], [-R + n, R], [-R + n, R - n], [-R, R - n], [-R, -R + n], [-R + n, -R + n]];
    return 'M' + q.map(([x, y]) => `${(c + x).toFixed(1)},${(c + y).toFixed(1)}`).join(' L') + 'Z';
  };
  let s = `<defs><radialGradient id="g"><stop offset="0" stop-color="#0c5540"/><stop offset="1" stop-color="#073a2b"/></radialGradient></defs><rect width="${S}" height="${S}" fill="url(#g)"/>`;
  for (const [i, w, col] of [[px(0.10), 8, gold], [px(0.17), 3, pale]] as const) s += `<path d="${notch(i)}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
  s += `<circle cx="${c}" cy="${c}" r="${px(2.12)}" fill="#0a4836"/>`;
  for (const [r, w, col] of [[2.12, 9, gold], [2.03, 3, pale], [1.98, 3, pale], [1.08, 6, gold], [0.98, 3, pale]] as const) s += `<circle cx="${c}" cy="${c}" r="${px(r)}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
  const P = (r: number, a: number) => `${(c + px(r) * Math.cos(a)).toFixed(1)},${(c + px(r) * Math.sin(a)).toFixed(1)}`;
  for (let q = 0; q < 4; q++) {
    // Éventail ouvert vers l'extérieur, dans la diagonale entre deux fauteuils.
    const m = Math.PI / 4 + (q * Math.PI) / 2, w = 0.52, n = 11;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * 2 - 1, a0 = m + t * w * 0.55, a1 = m + t * w, d = 0.022;
      const r1 = 1.93 - 0.05 * Math.abs(t);
      s += `<path d="M${P(1.13, a0 - 0.008)} L${P(r1, a1 - d)} Q${P(r1 + 0.05, a1)} ${P(r1, a1 + d)} L${P(1.13, a0 + 0.008)}Z" fill="${i % 2 ? '#0c5a43' : '#0e6a4e'}" stroke="${gold}" stroke-width="${i % 2 ? 3 : 4.5}"/>`;
    }
    s += `<path d="M${P(1.12, m - w * 0.62)} L${P(1.93, m - w - 0.05)}" stroke="${gold}" stroke-width="5"/><path d="M${P(1.12, m + w * 0.62)} L${P(1.93, m + w + 0.05)}" stroke="${gold}" stroke-width="5"/>`;
    // Petit motif dans les angles du tapis
    const X = c + (q === 0 || q === 3 ? 1 : -1) * px(2.03), Y = c + (q < 2 ? 1 : -1) * px(2.03);
    s += `<g transform="translate(${X} ${Y}) rotate(${45 + q * 90 + 90})">` + Array.from({ length: 7 }, (_, i) => { const a = -1.1 + (i / 6) * 2.2; return `<line x1="0" y1="0" x2="${(Math.sin(a) * px(0.26)).toFixed(1)}" y2="${(-Math.cos(a) * px(0.26)).toFixed(1)}" stroke="${pale}" stroke-width="3"/>`; }).join('') + '</g>';
  }
  await svg('carpet', S, S, s, 0.30, 80);
}

// — Ville de nuit derrière les fenêtres : lune, gratte-ciel Art déco, fenêtres allumées.
{
  const W = 2048, H = 1024;
  let s = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#061230"/><stop offset=".45" stop-color="#0f2f66"/><stop offset=".72" stop-color="#27549a"/><stop offset="1" stop-color="#5a7db5"/></linearGradient><radialGradient id="m"><stop offset="0" stop-color="#fdf6df"/><stop offset=".3" stop-color="#dfe6f0" stop-opacity=".40"/><stop offset="1" stop-color="#8fb0ff" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`;
  for (let i = 0; i < 260; i++) s += `<circle cx="${hash(i, 1, 2) * W}" cy="${hash(i, 2, 2) * H * 0.55}" r="${0.6 + hash(i, 3, 2) * 1.5}" fill="#dfe8ff" opacity="${0.3 + 0.7 * hash(i, 4, 2)}"/>`;
  for (let i = 0; i < 9; i++) s += `<ellipse cx="${hash(i, 6, 2) * W}" cy="${150 + hash(i, 7, 2) * 330}" rx="${160 + hash(i, 8, 2) * 200}" ry="${9 + hash(i, 9, 2) * 14}" fill="#8fb0dd" opacity=".10"/>`;
  s += `<circle cx="1605" cy="330" r="150" fill="url(#m)"/><circle cx="1605" cy="330" r="46" fill="#fbf5e2"/><circle cx="1590" cy="320" r="9" fill="#ddd2b4" opacity=".8"/><circle cx="1618" cy="344" r="12" fill="#ddd2b4" opacity=".7"/><circle cx="1614" cy="312" r="5" fill="#ddd2b4" opacity=".7"/>`;
  for (let layer = 0; layer < 3; layer++) {
    const col = ['#1d4072', '#122a52', '#0a1834'][layer]!;
    let x = -20, i = 0;
    while (x < W) {
      const w = 48 + hash(i, layer, 5) * 72, deco = hash(i, layer, 7);
      const h = 330 + hash(i, layer, 6) * (270 - layer * 50) - layer * 70 + (deco > 0.8 ? 90 : 0), y = H - h;
      let b = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}"/>`;
      if (deco > 0.3) b += `<rect x="${x + w * 0.16}" y="${y - 28}" width="${w * 0.68}" height="32" fill="${col}"/><rect x="${x + w * 0.30}" y="${y - 56}" width="${w * 0.40}" height="32" fill="${col}"/>`;
      if (deco > 0.62) b += `<path d="M${x + w * 0.34},${y - 54} L${x + w * 0.5},${y - 150} L${x + w * 0.66},${y - 54}Z" fill="${col}"/><circle cx="${x + w * 0.5}" cy="${y - 152}" r="3" fill="#ff6a5a"/>`;
      for (let wy = y + 12; wy < H; wy += 19) for (let wx = x + 7; wx < x + w - 8; wx += 13) {
        const r = hash(Math.floor(wx), Math.floor(wy), 8 + layer);
        if (r > 0.70) b += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="6.2" height="10" fill="${r > 0.93 ? '#fff0c0' : '#f3b45a'}" opacity="${(0.45 + layer * 0.25).toFixed(2)}"/>`;
      }
      s += b;
      x += w + hash(i, layer, 9) * 12 - 3;
      i++;
    }
  }
  await svg('city', W, H, s, 0.04, 82);
}
