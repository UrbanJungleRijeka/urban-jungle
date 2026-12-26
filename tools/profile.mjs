import { setPriority as _low } from 'node:os'; _low(10); // below-normal priority (children inherit it): the user's own programs go first
import { CHROME, DRAW } from './browser.mjs';
// node tools/profile.mjs [quality]  -> cost of each scene group per view: triangles and calls in the camera pass and in shadow/mirror passes. Writes .shots/profile_<q>.json
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path';
const q = process.argv[2] ?? 'high', b = await chromium.launch({ executablePath: CHROME, headless: true, args: [...DRAW, '--mute-audio'] });
setTimeout(() => { console.log('time limit'); b.close(); process.exit(3); }, 170000);
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
await p.goto(`http://localhost:5173/?auto=1&q=${q}&x=-60&z=190&h=300&time=17${process.argv[3] ?? ''}`); await p.waitForFunction(() => window.__uj?.ready, null, { timeout: 140000, polling: 300 });
const out = await p.evaluate(() => {
  const uj = window.__uj, { scene, renderer: r, camera } = uj.ctx, g = (x, z) => uj.ctx.ground.heightAt(x, z);
  const V = { riva: [[-60, 0, 190], [-160, 4, 90]], korzo: [[-10, 0, 95], [42, 8, 104]], jadranski: [[-250, 0, -50], [-330, 14, -60]], kresim: [[-631, 0, -218], [-560, 12, -170]], quay: [[-150, 0, 215], [-420, 1, 330]], trsat: [[879, 0, 320], [830, g(830, 300) + 3, 300]], fiumara: [[368, 0, 111], [372, 6, 0]], aerial: [[-200, 60, 300], [200, 60, -400]] };
  const top = o => { while (o.parent && o.parent !== scene) o = o.parent; return o.name || o.type; }, res = {};
  const orig = r.renderBufferDirect; let cur; r.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) { const c0 = r.info.render.calls, t0 = r.info.render.triangles; orig.call(this, cam, sc, geo, mat, obj, grp); const k = top(obj) + '/' + (cam === camera ? 'cam' : cam.isOrthographicCamera ? 'shadow' : 'mirror'), e = cur[k] ??= [0, 0]; e[0] += r.info.render.calls - c0; e[1] += r.info.render.triangles - t0; };
  for (const [n, [a, t]] of Object.entries(V)) { uj.look([a[0], a[1] || g(a[0], a[2]) + 1.6, a[2]], t, 60); for (let i = 0; i < 3; i++) { cur = {}; uj.frame(1 / 60); } const N = 6; cur = {}; let peak = 0; for (let i = 0; i < N; i++) { uj.frame(1 / 60); peak = Math.max(peak, r.info.render.triangles); } res[n] = { peak, avg: Object.fromEntries(Object.entries(cur).map(([k, [c, t]]) => [k, [Math.round(c / N), Math.round(t / N)]]).sort((x, y) => y[1][1] - x[1][1])) }; }
  return { timings: uj.timings, errors: uj.errors, res };
});
fs.writeFileSync(path.resolve(`.shots/profile_${q}.json`), JSON.stringify(out, null, 1)); console.log(q, JSON.stringify(out.timings), out.errors.slice(0, 3).join(' | '));
for (const [v, e] of Object.entries(out.res)) { const s = Object.values(e.avg).reduce((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0]); console.log(v.padEnd(10), `calls ${s[0]} tris ${(s[1] / 1e6).toFixed(2)}M peak ${(e.peak / 1e6).toFixed(2)}M |`, Object.entries(e.avg).slice(0, 9).map(([k, x]) => `${k} ${x[0]}c ${(x[1] / 1e3).toFixed(0)}k`).join(', ')); }
await b.close(); process.exit(0);
