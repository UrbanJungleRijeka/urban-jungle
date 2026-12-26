import { setPriority } from 'node:os';
import { CHROME, DRAW, GPU } from './browser.mjs';
// Real frame times while driving. Only means something on a PC with a graphics card:
//   UJ_GPU=1 node tools/fps.mjs [low|medium|high|ultra] [1920x1080] [seconds per place]
// Prints the graphics card, load time, and per place: average fps, median / 95 % / worst frame in ms, frames over 33 ms (visible hitches). Needs the dev server.
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const [q = 'high', size = '1920x1080', sec = '6'] = process.argv.slice(2), [width, height] = size.split('x').map(Number); if (!GPU) { setPriority(10); console.log('UJ_GPU is not set: software drawing, these numbers are NOT the real speed.'); }
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: [...DRAW, '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'] }), p = await b.newPage({ viewport: { width, height } }), bad = [];
p.on('console', m => m.type() === 'error' && bad.push(m.text().slice(0, 200))); p.on('pageerror', e => bad.push(e.message)); const t0 = Date.now();
await p.goto(`http://localhost:5173/?auto=1&run=1&warm=1&q=${q}&time=17`); await p.waitForFunction(() => window.__uj?.ready, null, { timeout: 240000, polling: 200 });
const card = await p.evaluate(() => { const g = window.__uj.ctx.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); }); console.log(`${card}\n${q} ${size}, ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const PLACES = [['Riva, chase', -200, 113, 118, 'chase', 17, 'vedro'], ['Riva, cockpit', -200, 113, 118, 'cockpit', 17, 'vedro'], ['Krešimirova', -631, -218, 120, 'chase', 17, 'vedro'], ['Trsat hillside', 879, 320, 100, 'chase', 17, 'vedro'], ['Riva, night, rain', -200, 113, 118, 'chase', 21.5, 'kiša']], out = [];
for (const [name, x, z, h, cam, time, weather] of PLACES) {
  const f = await p.evaluate(async ([x, z, h, cam, time, weather, sec, warm]) => {
    const uj = window.__uj, m = uj.ctx.mods; m.environment.setTime(time); m.environment.setWeather(weather, true); uj.teleport(x, z, h); m.cameras.set(cam); m.input.override({ throttle: 0.45 }); const raf = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < warm; i++) await raf(); const d = []; let a = performance.now(); const end = a + sec * 1000; while (a < end || d.length < 5) { await raf(); const n = performance.now(); d.push(n - a); a = n; } m.input.override(null); const s = uj.stats(); return { d, calls: s.calls, tris: s.tris };
  }, [x, z, h, cam, time, weather, +sec, GPU ? 30 : 2]);
  const s = [...f.d].sort((a, b) => a - b), at = k => +s[Math.min(s.length - 1, Math.floor(s.length * k))].toFixed(1), r = { place: name, fps: Math.round(1000 * s.length / s.reduce((a, b) => a + b, 0)), median: at(0.5), p95: at(0.95), worst: at(1), hitches: s.filter(v => v > 33).length, calls: f.calls, Mtris: +(f.tris / 1e6).toFixed(2) }; out.push(r);
}
console.table(out); if (bad.length) console.log('errors:', [...new Set(bad)]); fs.mkdirSync('.shots', { recursive: true }); fs.writeFileSync(`.shots/fps_${q}_${size}.json`, JSON.stringify({ card, q, size, out, bad }, null, 1)); await b.close(); process.exit(0);
