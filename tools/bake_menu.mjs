// The two pictures that stand behind the menu until the city is drawn: public/menu_day.webp and public/menu_night.webp, 1600x900, under 200 kB each.
//   UJ_GPU=1 node tools/bake_menu.mjs         renders both, checks both, and only then replaces both files
//   UJ_GPU=1 node tools/bake_menu.mjs --dry   the same, but writes to .shots/ and leaves public/ alone
// Run it when streets, houses or light have changed in the view over the harbour. The dev server must be running; this waits for a free browser slot by itself (no in_slot.mjs).
import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright-core'; import { CHROME, DRAW, GPU } from './browser.mjs'; import { slot } from './slot.mjs';
const dry = process.argv.includes('--dry'), ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, dry ? '.shots' : 'public'), W = 1600, H = 900, MAX = 200000, LIMIT = 540;
if (!GPU) console.log('UJ_GPU=1 is not set: drawing in software, this takes many minutes and looks a little different');
// what a good picture is: mean = brightness 0..255, dev = its spread (a flat or black picture has almost none), night = value of the sky model
const VIEWS = [{ n: 'day', time: 17, night: [0, 0.15], mean: [60, 200], dev: 22 }, { n: 'night', time: 22, night: [0.8, 1], mean: [8, 90], dev: 10 }], within = (v, [a, b]) => v >= a && v <= b;

const free = await slot(), b = await chromium.launch({ executablePath: CHROME, headless: true, args: [...DRAW, '--mute-audio'] }), done = async (code, text) => { console.log(text); await b.close().catch(() => {}); free(); process.exit(code); };
setTimeout(() => done(3, `FAILED: not finished after ${LIMIT} s, nothing written`), LIMIT * 1000).unref();
try {
  const p = await b.newPage({ viewport: { width: W, height: H } }), broken = []; p.on('pageerror', e => broken.push(String(e.message).slice(0, 200)));
  await p.goto('http://localhost:5173/?auto=1&menu=1&q=high'); await p.waitForFunction(() => window.__uj?.ready, null, { timeout: 300000, polling: 250 }); const good = [];
  for (const v of VIEWS) {
    const r = await p.evaluate(async ({ time, W, H, MAX }) => {
      const uj = window.__uj, ui = uj.ctx.mods.ui, E = uj.ctx.mods.environment; E.setTime(time); const start = () => { ui.menuT = 0; ui.flight = 1; }; // the first position of the first menu flight (src/ui/ui.js FLIGHTS)
      for (let i = 0; i < 90; i++) { start(); uj.frame(1 / 60); if (i % 10 === 0) await new Promise(q => setTimeout(q, 5)); } start(); uj.frame(0);
      const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(uj.ctx.canvas, 0, 0, W, H); let q = 0.86, blob; do { q -= 0.04; blob = await new Promise(f => c.toBlob(f, 'image/webp', q)); } while (blob.size > MAX * 0.95 && q > 0.3);
      const s = document.createElement('canvas'); s.width = 160; s.height = 90; const g = s.getContext('2d'); g.drawImage(c, 0, 0, 160, 90); const d = g.getImageData(0, 0, 160, 90).data; let a = 0, a2 = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; a += l; a2 += l * l; } const n = d.length / 4; a /= n;
      const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return { data: btoa(t), type: blob.type, size: blob.size, quality: +q.toFixed(2), night: +E.night.toFixed(2), mean: Math.round(a), dev: Math.round(Math.sqrt(a2 / n - a * a)), errors: uj.errors.slice(0, 3) };
    }, { time: v.time, W, H, MAX }), { data, ...info } = r; console.log(v.n, JSON.stringify(info));
    const why = [r.type !== 'image/webp' && 'not webp', r.size > MAX && 'too large', !within(r.night, v.night) && 'wrong hour', !within(r.mean, v.mean) && 'too dark or too bright', r.dev < v.dev && 'almost empty picture', r.errors.length && 'errors in the game', broken.length && `page error: ${broken[0]}`].filter(Boolean);
    if (why.length) await done(1, `FAILED ${v.n}: ${why.join(', ')}. Nothing written.`); good.push([`menu_${v.n}.webp`, Buffer.from(data, 'base64')]);
  }
  for (const [f, d] of good) fs.writeFileSync(path.join(OUT, `${f}.new`), d); for (const [f] of good) fs.renameSync(path.join(OUT, `${f}.new`), path.join(OUT, f)); // both are whole on disk before the first one is replaced
  await done(0, `OK: ${good.map(([f, d]) => `${f} ${d.length} B`).join(', ')} in ${OUT}`);
} catch (e) { await done(1, `FAILED: ${e.message}. Nothing written.`); }
