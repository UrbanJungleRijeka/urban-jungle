import { setPriority as _low } from 'node:os'; _low(10); // below-normal priority (children inherit it): the user's own programs go first
import { CHROME } from './browser.mjs';
// Draws the decal atlas of the facades (own artwork, no photos) in headless Chrome and writes public/textures/facade_decals.webp. The rooms behind glass come from tools/facades/bake_rooms.mjs.
// node tools/bake_facades.mjs   -> also .shots/arch_atlas_*.png previews.  Layout is mirrored in src/world/buildings/atlas.js.
import { chromium } from 'playwright-core'; import fs from 'node:fs';
import { drawDecals } from './facades/decals.js'; import { kit } from './facades/kit.js';
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu'] });
try {
  const p = await b.newPage(); p.on('console', m => console.log(m.text())); p.on('pageerror', e => console.log('ERR', e.message)); await p.setContent('<html><body></body></html>');
  for (const [name, fn, W, H, q] of [['facade_decals', drawDecals, 2048, 2048, 0.88]]) {
    if (process.argv[2] && !name.includes(process.argv[2])) continue;
    const r = await p.evaluate(async ([k, f, W, H, q]) => {
      const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true }), K = (0, eval)(`(${k})`)(g); (0, eval)(`(${f})`)(K, g);
      const url = (cv, t, qq) => new Promise(res => cv.toBlob(bl => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.readAsDataURL(bl); }, t, qq));
      const s = Object.assign(document.createElement('canvas'), { width: 1800, height: Math.round(1800 * H / W) }), sg = s.getContext('2d'); sg.fillStyle = '#6b7f8c'; sg.fillRect(0, 0, 1800, 9000); sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, s.width, s.height);
      const l = Object.assign(document.createElement('canvas'), { width: W / 2, height: H / 2 }), lg = l.getContext('2d'); lg.imageSmoothingQuality = 'high'; lg.drawImage(c, 0, 0, W / 2, H / 2);
      return [await url(c, 'image/webp', q), await url(s, 'image/png'), await url(l, 'image/webp', q)];
    }, [kit.toString(), fn.toString(), W, H, q]);
    fs.writeFileSync(`public/textures/${name}.webp`, Buffer.from(r[0], 'base64')); fs.writeFileSync(`public/textures/${name}_low.webp`, Buffer.from(r[2], 'base64')); fs.writeFileSync(`.shots/arch_atlas_${name}.png`, Buffer.from(r[1], 'base64')); console.log(name, (r[0].length * 0.75 / 1e6).toFixed(2), 'MB');
  }
} finally { await b.close(); }
