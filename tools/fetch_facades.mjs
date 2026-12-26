import { CHROME } from './browser.mjs';
// Real scanned surfaces for the facades (Poly Haven, CC0) -> four packed WebP stacks in public/textures.
// c = warm/cool shift (0.5 = none), lightness over its mean (gamma 2, mean = sqrt 0.3), roughness.  n = normal x, normal y, height. Layers are stacked downwards.
// node tools/fetch_facades.mjs [cacheDir] [facade_mat|facade_2k]   sources stay in the cache dir and are not shipped.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const cache = process.argv[2] ?? path.join(os.tmpdir(), 'uj_facade_src'); fs.mkdirSync(cache, { recursive: true });
//            name                      m    keep (chroma), flat (how much of the large blotches is removed so that the tile does not show)
const STACK = { facade_2k: [2048, '2k', [['red_plaster_weathered', 0.5, 0.75], ['painted_plaster_wall', 0.7, 0.8], ['sandstone_cracks', 0.6, 0.85]]],
  facade_mat: [1024, '1k', [['peeling_painted_wall', 0.35, 0.5], ['distressed_painted_planks', 0.6, 0.5], ['concrete_wall_007', 0.7, 0.7], ['damaged_plaster', 1, 0.3], ['ceramic_roof_01', 0.45, 0.6],
    ['white_stucco_02', 0.6, 0.8], ['plaster_stone_wall_02', 0.8, 0.5], ['brick_wall_09', 1, 0.6], ['marble_01', 0.8, 0.7], ['grey_plaster_02', 0.6, 0.45]]] }; // 5 roughcast, 6 rubble, 7 small brick, 8 polished slabs, 9 old lime render
const MAP = { d: 'Diffuse', n: 'nor_gl', r: 'Rough', h: 'Displacement' }, UA = { headers: { 'User-Agent': 'texture-fetch/1.0' } };
const src = {}; for (const [nm, [, res, list]] of Object.entries(STACK)) if (!process.argv[3] || process.argv[3] === nm) await Promise.all(list.map(async ([k]) => {
  let f; for (const [m, key] of Object.entries(MAP)) { const p = path.join(cache, `${k}_${m}_${res}.jpg`); src[`${k}_${m}`] = p; if (fs.existsSync(p)) continue; f ??= await (await fetch(`https://api.polyhaven.com/files/${k}`, UA)).json(); const u = f[key]?.[res]?.jpg?.url; if (!u) { console.log('missing', k, key); continue; } fs.writeFileSync(p, Buffer.from(await (await fetch(u, UA)).arrayBuffer())); console.log(k, m, (fs.statSync(p).size / 1e6).toFixed(1), 'MB'); }
}));
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu'] });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => console.log(m.text())); await p.setContent('<html></html>');
  await p.route('http://src.local/**', r => { const k = new URL(r.request().url()).pathname.slice(1); r.fulfill({ path: src[k], contentType: 'image/jpeg', headers: { 'Access-Control-Allow-Origin': '*' } }); });
  for (const [name, [N, , list]] of Object.entries(STACK)) if (!process.argv[3] || process.argv[3] === name) for (const half of [1, 2]) {
    const out = await p.evaluate(async ([N, list, half]) => {
      const S = N / half, cv = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); return [c, c.getContext('2d', { willReadFrequently: true })]; };
      const load = async k => { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = 'http://src.local/' + k; await i.decode(); const [, g] = cv(S, S); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; };
      const [ca, ga] = cv(S, S * list.length), [cb, gb] = cv(S, S * list.length);
      for (let l = 0; l < list.length; l++) {
        const [k, chroma, flat] = list[l], [d, n, r, h] = await Promise.all(['d', 'n', 'r', 'h'].map(m => load(`${k}_${m}`))), A = new ImageData(S, S), B = new ImageData(S, S), n2 = S * S;
        // coarse average on a wrapping 16 x 16 grid
        const G = 16, sum = new Float64Array(G * G * 4), mean = [0, 0, 0]; for (let i = 0; i < n2; i++) { const x = i % S, y = (i / S) | 0, c = ((y * G / S) | 0) * G + ((x * G / S) | 0); for (let q = 0; q < 3; q++) { const v = (d[i * 4 + q] / 255) ** 2; sum[c * 4 + q] += v; mean[q] += v / n2; } sum[c * 4 + 3]++; }
        const at = (x, y, q) => { const c = (((y % G) + G) % G) * G + (((x % G) + G) % G); return sum[c * 4 + q] / sum[c * 4 + 3]; }, hist = new Uint32Array(256); for (let i = 0; i < n2; i++) hist[h[i * 4]]++; let a0 = 0, a1 = 255, s = 0; while (s < n2 * 0.004) s += hist[a0++]; s = 0; while (s < n2 * 0.004) s += hist[a1--]; const ml = mean[0] * 0.3 + mean[1] * 0.55 + mean[2] * 0.15; let mr = 0;
        for (let i = 0; i < n2; i++) {
          const x = i % S, y = (i / S) | 0, u = x * G / S - 0.5, v = y * G / S - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), fx = u - i0, fy = v - j0, o = i * 4, e = []; for (let q = 0; q < 3; q++) { const m = (at(i0, j0, q) * (1 - fx) + at(i0 + 1, j0, q) * fx) * (1 - fy) + (at(i0, j0 + 1, q) * (1 - fx) + at(i0 + 1, j0 + 1, q) * fx) * fy; e[q] = (d[o + q] / 255) ** 2 / (mean[q] + (m - mean[q]) * flat); }
          const L = e[0] * 0.3 + e[1] * 0.55 + e[2] * 0.15; A.data[o] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (e[0] - e[2]) / Math.max(L, 0.05) * chroma)); A.data[o + 1] = Math.min(255, Math.sqrt(L * 0.3) * 255); A.data[o + 2] = r[o]; A.data[o + 3] = 255; B.data[o] = n[o]; B.data[o + 1] = n[o + 1]; B.data[o + 2] = 255 * Math.max(0, Math.min(1, (h[o] - a0) / Math.max(1, a1 - a0))); B.data[o + 3] = 255; mr += r[o] / n2 / 255;
        }
        ga.putImageData(A, 0, l * S); gb.putImageData(B, 0, l * S); if (half === 1) console.log(k, 'mean', mean.map(v => v.toFixed(3)).join(), 'rough', mr.toFixed(2), 'height', a0, a1);
      }
      const url = (c, q) => new Promise(res => c.toBlob(bl => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(bl); }, 'image/webp', q)); return [await url(ca, half === 1 ? 0.84 : 0.84), await url(cb, half === 1 ? 0.76 : 0.8)];
    }, [N, list, half]);
    out.forEach((o, i) => { const f = `public/textures/${name}${i ? 'n' : 'c'}${half === 2 ? '_low' : ''}.webp`; fs.writeFileSync(f, Buffer.from(o, 'base64')); console.log(f, (fs.statSync(f).size / 1e6).toFixed(2), 'MB'); });
  }
} finally { await b.close(); }
