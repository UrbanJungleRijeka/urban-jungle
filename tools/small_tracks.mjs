// The circuit pictures once more for phones: public/data/tracks/s/<id>.webp, made from public/data/tracks/<id>.webp. Unpacked a picture of 1600x900 takes 5.5 MB; photo() in src/ui/stage.js asks for the small ones on phones only. 1200 wide: with 960 windows and lines look soft on a sharp display (compared on 24 Dec 2026).
//   node tools/small_tracks.mjs [width] [other folder]     run it again after every tools/bake_tracks.mjs. No dev server, no browser slot: an empty page draws them, some seconds
// All of them get the same quality, the best one with which they stay below LIMIT together.
import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright-core'; import { CHROME } from './browser.mjs';
const W = +(process.argv[2] ?? 1200), H = Math.round(W * 9 / 16), LIMIT = 1.5e6, IN = path.resolve(import.meta.dirname, '../public/data/tracks'), OUT = path.resolve(process.argv[3] ?? path.join(IN, 's')), ids = fs.readdirSync(IN).filter(f => /^[rd]\d\d\.webp$/.test(f)); fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: CHROME, headless: true }); let code = 0;
try {
  const p = await b.newPage(); await p.evaluate(() => { window.C = []; });
  for (const f of ids) await p.evaluate(async ([u, W, H]) => { const i = new Image(); i.src = u; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), D = c.getContext('2d'); D.imageSmoothingQuality = 'high'; D.drawImage(i, 0, 0, W, H); C.push(c); }, [`data:image/webp;base64,${fs.readFileSync(path.join(IN, f)).toString('base64')}`, W, H]);
  const { q, out } = await p.evaluate(L => { for (let q = 90; ; q -= 2) { const out = C.map(c => c.toDataURL('image/webp', q / 100).split(',')[1]); if (q <= 40 || out.reduce((s, u) => s + u.length * 0.75, 0) <= L) return { q, out }; } }, LIMIT);
  let sum = 0; ids.forEach((f, i) => { const d = Buffer.from(out[i], 'base64'); sum += d.length; fs.writeFileSync(path.join(OUT, f), d); }); console.log(`${ids.length} pictures ${W}x${H}, quality ${q}, together ${Math.round(sum / 1000)} kB`);
  if (ids.length !== 20 || sum > LIMIT) { console.log('WRONG: 20 pictures below the limit were expected'); code = 1; }
} catch (e) { console.log('FAILED', e.message); code = 1; } finally { await b.close(); } process.exit(code);
