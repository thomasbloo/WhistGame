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

/** `npm run bake:textures -- cobble sky` ne refait que les textures nommées. */
const only = process.argv.slice(2);
const wanted = (name: string) => !only.length || only.includes(name);

async function paint(name: string, size: number, f: (u: number, v: number) => RGB, q = 82, height = size) {
  if (!wanted(name)) return;
  const buf = Buffer.alloc(size * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) {
    const c = f((x + 0.5) / size, (y + 0.5) / height);
    const o = (y * size + x) * 3;
    for (let k = 0; k < 3; k++) buf[o + k] = clamp(Math.round(c[k]!), 0, 255);
  }
  const info = await sharp(buf, { raw: { width: size, height, channels: 3 } }).webp({ quality: q }).toFile(`${OUT}/${name}.webp`);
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
  if (!wanted(name)) return;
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

// ————————————————————————————————————————————————— La place

/** Pavés posés en éventails, joints creusés, arêtes polies par les pas. */
await paint('cobble', 1024, (u, v) => {
  const cols = 2, X = u * cols, Y = v * cols * 2, R = 0.72;
  // Écailles : le rang le plus bas qui couvre le point l'emporte.
  let best: { r: number; a: number; id: number } | null = null;
  for (let j = Math.floor(Y) - 1; j <= Math.floor(Y) + 2 && !best; j++) {
    const off = ((j % 2) + 2) % 2 ? 0.5 : 0;
    for (const i of [Math.floor(X - off), Math.floor(X - off) + 1]) {
      const dx = X - (i + off), dy = (j + 0.0 - Y) / 2, r = Math.hypot(dx, dy);
      if (dy >= -0.001 && r < R && Math.abs(dx) <= 0.5) { best = { r, a: Math.atan2(dx, dy), id: ((i % cols) + cols) % cols + 7 * (((j % 4) + 4) % 4) }; break; }
    }
  }
  const { r, a, id } = best ?? { r: 0.1, a: 0, id: 0 };
  const s = 0.072, ring = Math.floor(r / s), n = Math.max(3, Math.round(((ring + 0.5) * s * Math.PI) / s / 1.15));
  const t = ((a / Math.PI) + 0.5) * n + (ring % 2) * 0.5, k = Math.floor(t), fx = t - k, fy = r / s - ring;
  const h1 = hash(k + id * 31, ring + id * 17, 71), h2 = hash(k + id * 13, ring + id * 41, 73);
  const wob = (fbm(u, v, 40, 40, 75, 3) - 0.5) * 0.10;
  const edge = Math.min(smoothstep(0.02, 0.20, fx + wob), smoothstep(0.02, 0.20, 1 - fx - wob), smoothstep(0.02, 0.18, fy + wob), smoothstep(0.02, 0.18, 1 - fy - wob));
  const stone = lerp3(lerp3(hex(0x7f7a78), hex(0x978a7c), h1), hex(0x6b7078), h2 * 0.6);
  const speck = 0.86 + 0.28 * fbm(u, v, 160, 160, 79, 3), bump = 1.10 - 0.26 * fy + 0.06 * (fx - 0.5);
  return lerp3(hex(0x2b2723), scale3(stone, speck * bump * (0.80 + 0.36 * h1)), edge);
}, 80);
/** Enduit à la chaux, taché par les pluies. */
await paint('stucco', 512, (u, v) => {
  const big = fbm(u, v, 3, 3, 91, 5), fine = fbm(u, v, 60, 60, 95, 3), streak = fbm(u, v, 24, 2, 99, 4);
  const k = 0.80 + 0.20 * big + 0.10 * (fine - 0.5) - 0.12 * smoothstep(0.55, 0.8, streak);
  return [clamp(250 * k, 0, 255), clamp(247 * k, 0, 255), clamp(240 * k, 0, 255)];
}, 80);
/** Tuiles canal. */
await paint('tile', 512, (u, v) => {
  const n = 8, m = 8, x = u * n, row = Math.floor(v * m), y = v * m - row, i = Math.floor(x), f = x - i;
  const id = hash(i, row, 111), round = Math.sin(f * Math.PI) ** 0.6, lip = smoothstep(0, 0.10, y) * (1 - 0.35 * smoothstep(0.72, 1, y));
  return scale3(lerp3(hex(0x7c3f2a), hex(0xb0694a), id), (0.35 + 0.75 * round) * (0.45 + 0.6 * lip) * (0.85 + 0.3 * fbm(u, v, 50, 50, 113, 3)));
}, 80);
/** Ciel de la tombée du jour, panoramique : v = 0 au zénith, 1 sous l'horizon. Le couchant est à l'ouest (u = 0,75). */
await paint('sky', 2048, (u, v) => {
  const el = 1 - v / 0.965; // élévation, 0 à l'horizon
  const w = 0.5 + 0.5 * Math.cos((u - 0.75) * Math.PI * 2), h = clamp(el, 0, 1);
  const top = hex(0x1a2a5c), mid = lerp3(hex(0x3f4d86), hex(0x7a5c8e), w), low = lerp3(hex(0x7b6a92), hex(0xf0935a), w), edge = lerp3(hex(0x94788e), hex(0xffc27a), w);
  let c = h > 0.45 ? lerp3(mid, top, smoothstep(0.45, 0.95, h)) : h > 0.16 ? lerp3(low, mid, smoothstep(0.16, 0.45, h)) : lerp3(edge, low, smoothstep(0, 0.16, h));
  // Nuages étirés, encore éclairés par-dessous vers l'ouest
  const cl = smoothstep(0.52, 0.72, fbm(u, v * 1.0, 6, 22, 131, 5)) * smoothstep(0.02, 0.12, h) * (1 - smoothstep(0.35, 0.7, h));
  c = lerp3(c, lerp3(hex(0x5a5078), hex(0xffa070), w * (1 - h)), cl * 0.62);
  // Premières étoiles
  const gx = u * 420, gy = v * 130, s = hash(Math.floor(gx), Math.floor(gy), 141);
  if (s > 0.991 && h > 0.34) {
    const d = Math.hypot(gx - Math.floor(gx) - 0.5, (gy - Math.floor(gy) - 0.5) * 0.9);
    c = lerp3(c, hex(0xfff4dc), clamp(1 - d * 4.5, 0, 1) * smoothstep(0.34, 0.6, h) * (0.4 + 0.6 * hash(Math.floor(gx), 5, 143)));
  }
  // Clochers et toits lointains
  const sky = 0.030 + 0.030 * noise(u * 46, 1, 46, 8, 151) + 0.016 * (hash(Math.floor(u * 120), 3, 153) > 0.6 ? 1 : 0);
  const tower = Math.abs(((u * 7) % 1) - 0.5) < 0.022 * (1 - smoothstep(0.05, 0.15, el)) ? 0.15 : 0;
  if (el < Math.max(sky, tower)) {
    c = lerp3(hex(0x2a2740), hex(0x54395a), w);
    const wx = u * 900, wy = v * 520;
    if (hash(Math.floor(wx), Math.floor(wy), 157) > 0.90 && wx % 1 > 0.3 && wy % 1 > 0.3) c = hex(0xf7b765);
  }
  return c;
}, 82, 1024);
