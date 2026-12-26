// Packs the generated rooms and window displays (tools/facades/rooms_jobs.mjs) for the facade shader:
//   public/textures/facade_rooms.webp     one 768 x 448 layer per room, stacked downwards in the order of ROOMS (array texture tRoom)
//   public/textures/facade_display.webp   3 x 4 cells of 768 x 512 with alpha, order of DISPLAYS, the magenta background keyed out (tDisp)
// node tools/in_slot.mjs node tools/facades/bake_rooms.mjs
import { CHROME } from '../browser.mjs';
import { chromium } from 'playwright-core'; import fs from 'node:fs';
import { ROOMS, DISPLAYS } from './rooms_jobs.mjs';
const DIR = '.shots/gen/rooms/', b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu'] });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); await p.setContent('<html></html>');
  await p.route('http://src.local/**', r => { const f = DIR + new URL(r.request().url()).pathname.slice(1); r.fulfill({ path: f, headers: { 'Access-Control-Allow-Origin': '*' } }); });
  const out = await p.evaluate(async ([rooms, disp]) => {
    const cv = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; return [c, g]; }, load = async k => { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = 'http://src.local/' + k; await i.decode(); return i; };
    const url = (c, q) => new Promise(res => c.toBlob(bl => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(bl); }, 'image/webp', q)), half = (c, k = 2) => { const [d, g] = cv(c.width / k, c.height / k); g.drawImage(c, 0, 0, d.width, d.height); return d; };
    const [c, g] = cv(768, 448 * rooms.length); for (let i = 0; i < rooms.length; i++) g.drawImage(await load(rooms[i] + '.jpg'), 0, i * 448, 768, 448);
    const [d, h] = cv(768 * 3, 512 * 4);
    for (let i = 0; i < disp.length; i++) {
      const [t, q] = cv(1536, 1024); q.drawImage(await load(`d_${disp[i]}.png`), 0, 0, 1536, 1024); const im = q.getImageData(0, 0, 1536, 1024), D = im.data; let low = 0;
      for (let k = 0; k < D.length; k += 4) { const m = Math.min(D[k], D[k + 2]) - D[k + 1], a = 1 - Math.max(0, Math.min(1, (m - 48) / 130)); if (a < 1) { const f = Math.max(a, 0.05); for (const [e, v] of [[0, 255], [1, 0], [2, 255]]) D[k + e] = Math.max(0, Math.min(255, (D[k + e] - (1 - a) * v) / f)); const lim = D[k + 1] + 26; D[k] = Math.min(D[k], lim); D[k + 2] = Math.min(D[k + 2], lim); } D[k + 3] = a < 0.06 ? 0 : a * 255; }
      for (let y = 1023; y > 0 && !low; y--) { let n = 0; for (let x = 0; x < 1536; x += 3) if (D[(y * 1536 + x) * 4 + 3] > 128) n++; if (n > 14) low = y; }
      q.putImageData(im, 0, 0); const X = (i % 3) * 768, Y = Math.floor(i / 3) * 512; h.save(); h.beginPath(); h.rect(X + 2, Y + 2, 764, 508); h.clip(); h.drawImage(t, 0, 0, 1536, low + 1, X, Y + 512 - (low + 1) / 2, 768, (low + 1) / 2); h.restore();
    }
    const [s, sg] = cv(1152, 1024); sg.fillStyle = '#7a8a90'; sg.fillRect(0, 0, 1152, 1024); sg.drawImage(d, 0, 0, 1152, 1024);
    return { facade_rooms: await url(c, 0.8), facade_rooms_low: await url(half(c), 0.8), facade_display: await url(d, 0.82), facade_display_low: await url(half(d), 0.82), prev: await url(s, 0.9) };
  }, [ROOMS.map(r => r[0]), DISPLAYS.map(r => r[0])]);
  for (const [k, v] of Object.entries(out)) { const f = k === 'prev' ? '.shots/bld_display.webp' : `public/textures/${k}.webp`; fs.writeFileSync(f, Buffer.from(v, 'base64')); console.log(f, (v.length * 0.75 / 1e6).toFixed(2), 'MB'); }
} finally { await b.close(); }
