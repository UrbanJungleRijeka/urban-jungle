// Walks every deck and every ground road, with a car-like height hint and with none, and reports where sample() leaves the road.
import fs from 'node:fs'; import { Ground } from '../src/core/ground.js';
const u = (f, T) => { const b = fs.readFileSync(f); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const city = JSON.parse(fs.readFileSync('public/data/city.json')), g = new Ground(city, u('public/data/heights.bin', Uint16Array), u('public/data/wet.bin', Uint8Array));
for (const [label, sel] of [['deck', e => e.layer], ['road', e => !e.layer]]) for (const hint of ['car', 'none']) {
  let n = 0, bad = 0, worst = 0; const at = [], o = {};
  city.edges.forEach((e, id) => { if (!sel(e) || (e.tunnel && hint === 'none')) return; for (let k = 0; k < e.pts.length - 1; k++) for (const t of [.05, .5, .95]) for (const l of [-.35, 0, .35]) {
    const a = e.pts[k], b = e.pts[k + 1], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, x = a[0] + dx * t - dz / L * l * e.w, z = a[2] + dz * t + dx / L * l * e.w, y = a[1] + (b[1] - a[1]) * t;
    if (!g.inBounds(x, z, 4)) continue; g.sample(x, z, hint === 'car' ? y + .3 : 1e9, o); const d = Math.abs(o.y - y); n++; if (d > .5) { bad++; if (at.length < 6) at.push([id, Math.round(x), Math.round(z), +(o.y - y).toFixed(2), o.surface]); } worst = Math.max(worst, d); } });
  console.log(label, 'hint', hint, 'points', n, 'off by >0.5 m', bad, 'worst', worst.toFixed(2), JSON.stringify(at));
}
