import { setPriority as _low } from 'node:os'; _low(10); // below-normal priority (children inherit it): the user's own programs go first
import { CHROME } from './browser.mjs';
// node tools/bake_map.mjs   -> public/data/map.webp (light plan for the big map), map_dusk.webp (dark one for the driving map) and public/data/map.json (size + hash of the data it was painted from)
// Needs the dev server on http://localhost:5173. Run again after changing city.json or paint() in src/ui/map.js (raise STYLE there).
// The game compares the hash itself and paints at run time if it does not match.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/data'), URL0 = 'http://localhost:5173/';
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
try {
  const p = await b.newPage(); await p.route(URL0 + 'bake-map', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>bake</title>' })); await p.goto(URL0 + 'bake-map'); // an empty page on the same origin: the game itself is not started
  const r = await p.evaluate(async () => {
    const { CityMap } = await import('/src/ui/map.js'), { stampOf } = await import('/src/core/load.js'), text = await (await fetch('/data/city.json')).text(), city = Object.assign(JSON.parse(text), { stamp: stampOf(text) }), T = performance.now(), m = new CityMap({ city }), hash = m.hash(), th = performance.now(), c = m.raster(), day = document.createElement('canvas'); day.width = Math.round(m.W * 1.5); day.height = Math.round(m.H * 1.5); m.whole(day.getContext('2d', { alpha: false }), 1.5);
    const pack = async (cv, q) => { const b = await new Promise(f => cv.toBlob(f, 'image/webp', q)); if (b.type !== 'image/webp') throw new Error('no webp encoder'); const u = await new Promise(f => { const q = new FileReader(); q.onload = () => f(q.result); q.readAsDataURL(b); }); return u.slice(u.indexOf(',') + 1); };
    return { hash, w: day.width, h: day.height, px: 1.5, small: { w: c.width, h: c.height, px: c.px }, dusk: await pack(c, 0.65), day: await pack(day, 0.9) };
  });
  const write = (f, d) => { fs.writeFileSync(path.join(out, `${f}.tmp`), d); fs.renameSync(path.join(out, `${f}.tmp`), path.join(out, f)); return (d.length / 1e6).toFixed(2); };
  console.log(`map.webp ${write('map.webp', Buffer.from(r.day, 'base64'))} MB, map_dusk.webp ${write('map_dusk.webp', Buffer.from(r.dusk, 'base64'))} MB, ${r.w}x${r.h}, hash ${r.hash}`); write('map.json', JSON.stringify({ hash: r.hash, w: r.w, h: r.h, px: r.px, dusk: r.small }));
} finally { await b.close(); }
