// Find short humps and dips that throw the car: node tools/expansion/bumps_check.mjs [roads.bin] [--list out.json]
// Walks every road of the region in both lanes over the surface the tyres use,
// and goes on into the straightest road behind each end. A place counts when
// a car on its springs, at the usual pace of that road, loses the ground there.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Ground } from '../../src/core/ground.js';
import { createSurface } from '../../src/world/expansion/surface.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { Colliders } from '../../src/core/collide.js';
const args = process.argv.slice(2), file = args.find(a => a.endsWith('.bin')) ?? 'public/data/expansion/roads.bin', list = args.includes('--list') ? args[args.indexOf('--list')+1] : null, gate = args.includes('--limit') ? +args[args.indexOf('--limit')+1] : null;
const line = args.includes('--profile'); // the centre line alone, without the blending of neighbouring roads
const raw = (f, z) => { const b = z ? gunzipSync(fs.readFileSync(f)) : fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset+b.byteLength); };
globalThis.fetch = async url => ({ ok: true, arrayBuffer: async () => raw('public/data/' + String(url).split('/').pop()) });
const city = JSON.parse(fs.readFileSync('public/data/city.json')), ground = new Ground(city, new Uint16Array(raw('public/data/heights.bin')), new Uint8Array(raw('public/data/wet.bin')));
await ground.loadSurface('surface.bin');
const tiles = JSON.parse(gunzipSync(fs.readFileSync(file)));
const ctx = { ground, city, colliders: new Colliders(), textures: { pbr: () => ({}) }, shared: { uWet: { value: 0 } }, mods: {} };
const api = createSurface(ctx, JSON.parse(fs.readFileSync('public/data/expansion/region.json')), raw('public/data/expansion/terrain.bin', true)), roads = createRoads(ctx, tiles, api);
api.road = roads.sample;
// km/h at which players take these roads
const PACE = { motorway: 150, trunk: 135, motorway_link: 90, trunk_link: 90, primary: 110, secondary: 105, tertiary: 95, unclassified: 80, residential: 70, living_street: 50, service: 45 }, G = 9.81, STEP = .5, SAG = .1, DAMP = 1.6; // springs give in 10 cm under the standing car
const ways = new Map();
for (const r of Object.values(tiles).flat()) { const k = r[7]; (ways.get(k) ?? ways.set(k, []).get(k)).push(r); }
const lines = [];
for (const [id, parts] of ways) {
  parts.sort((a, b) => a[10]-b[10]); let run = null;
  for (const r of parts) { const p = r[6]; if (run && Math.hypot(run.p.at(-1)[0]-p[0][0], run.p.at(-1)[2]-p[0][2]) < .02) run.p.push(...p.slice(1)); else { run = { id, name: r[2], cls: r[4], one: !!r[5], w: r[0], layer: r[1], p: [...p] }; lines.push(run); } }
}
const key = p => p[0].toFixed(1)+','+p[2].toFixed(1), at = new Map();
lines.forEach((l, n) => l.p.forEach((p, i) => { const k = key(p); (at.get(k) ?? at.set(k, []).get(k)).push([n, i]); }));
const unit = (a, b) => { const x = b[0]-a[0], z = b[2]-a[2], d = Math.hypot(x, z) || 1; return [x/d, z/d]; };
function extend(n, end) { // points of the road going on straight ahead, 15 m
  const l = lines[n].p, q = end ? l.at(-1) : l[0], before = end ? l.at(-2) : l[1], u = unit(before, q); let best = null, c = .5;
  for (const [m, i] of at.get(key(q)) ?? []) for (const s of [1, -1]) { const t = lines[m].p, o = t[i+s]; if (!o || (m === n && Math.abs(i-(end ? l.length-1 : 0)) < 2)) continue; const v = unit(q, o), dot = u[0]*v[0]+u[1]*v[1]; if (dot > c) { c = dot; best = [t, i, s]; } }
  if (!best) return []; const out = []; let [t, i, s] = best, d = 0; for (i += s; t[i] && d < 15; i += s) { const a = out.at(-1) ?? q; d += Math.hypot(t[i][0]-a[0], t[i][2]-a[2]); out.push(t[i]); } return out;
}
const found = []; let metres = 0;
for (let n = 0; n < lines.length; n++) {
  const l = lines[n]; if (l.p.length < 2) continue;
  const pre = extend(n, false).reverse(), path = [...pre, ...l.p, ...extend(n, true)], v = (PACE[l.cls] ?? 60)/3.6;
  for (const side of [-1, 1]) {
    const S = []; let left = 0, s = 0, from = null, to = null;
    for (let i = 0; i+1 < path.length; i++) {
      const a = path[i], b = path[i+1], d = Math.hypot(b[0]-a[0], b[2]-a[2]); if (i === pre.length) from = s; if (i === pre.length+l.p.length-1) to = s; if (d < 1e-4) continue;
      const ux = (b[0]-a[0])/d, uz = (b[2]-a[2])/d, off = side*l.w*.25;
      for (let t = left; t < d; t += STEP) { const x = a[0]+ux*t-uz*off, z = a[2]+uz*t+ux*off, y = a[1]+(b[1]-a[1])*t/d, q = !line && api.outside(x, z) ? roads.sample(x, z, y) : null; S.push([x, z, q && Math.abs(q.y-y) < 2.5 ? q.y : y, s+t, y]); }
      left = (Math.ceil((d-left)/STEP)*STEP+left)-d; s += d;
    }
    to ??= s; if (side === 1) metres += to-from;
    // One corner of the car on its spring, both ways along the lane: how long and how far do the tyres leave the road?
    for (const way of l.one ? [1] : [1, -1]) {
      const P = way > 0 ? S : [...S].reverse(); let y = P[0]?.[2], vy = 0, x = 0, air = null; if (P.length < 8) continue;
      const at = u => { const i = Math.min(P.length-2, u/STEP | 0), t = Math.min(1, u/STEP-i); return P[i][2]*(1-t)+P[i+1][2]*t; }, H = 1/480, end = (P.length-1)*STEP;
      // Nobody takes a hairpin or a small roundabout at the pace of the open road.
      const pace = P.map((q, i) => { const a = P[Math.max(0, i-16)], b = P[Math.min(P.length-1, i+16)], u = Math.atan2(q[1]-a[1], q[0]-a[0]), w = Math.atan2(b[1]-q[1], b[0]-q[0]), turn = Math.abs(Math.atan2(Math.sin(w-u), Math.cos(w-u))); return Math.max(5, Math.min(v, Math.sqrt(10*8/Math.max(.01, turn)))); });
      for (let i = 1; i < pace.length; i++) pace[i] = Math.min(pace[i], Math.sqrt(pace[i-1]**2+2*5*STEP)); for (let i = pace.length-2; i >= 0; i--) pace[i] = Math.min(pace[i], Math.sqrt(pace[i+1]**2+2*8*STEP));
      { const k = Math.min(P.length-1, 8); vy = Math.max(-.25, Math.min(.25, (P[k][2]-P[0][2])/(k*STEP)))*pace[0]; y = at(0); }
      for (let u = 0, last = at(0); u < end;) { const step = pace[Math.min(pace.length-1, u/STEP | 0)]*H; u += step;
        const g = at(u), gv = (g-last)/H; last = g; const squash = g-y+SAG, f = squash > 0 ? Math.max(0, squash*G/SAG+Math.max(-3, Math.min(3, gv-vy))*DAMP*5) : 0; vy += (f-G)*H; y += vy*H;
        const s0 = P[Math.min(P.length-1, Math.round(u/STEP))], gap = -squash;
        if (gap > 0) { if (!air) air = { t: 0, gap: 0, s: s0[3], x: s0[0], z: s0[1] }; air.t += H; air.gap = Math.max(air.gap, gap); }
        else if (air) { if (air.t > .12 && air.gap > .04 && air.s >= from && air.s <= to) { let lo = Infinity, k0 = Math.max(0, Math.round((way > 0 ? air.s : S.at(-1)[3]-air.s)/STEP)-24), off = 0; for (const q of P.slice(k0, k0+30)) off = Math.max(off, Math.abs(q[2]-q[4])); found.push({ t: +air.t.toFixed(2), gap: +air.gap.toFixed(2), off: +off.toFixed(2), x: air.x, z: air.z, cls: l.cls, name: l.name, id: l.id, layer: l.layer, side, way }); } air = null; }
      }
    }
  }
}
found.sort((a, b) => b.gap-a.gap);
const spots = []; for (const f of found) { const c = spots.find(c => Math.hypot(c.x-f.x, c.z-f.z) < 20); c ? c.n++ : spots.push({ ...f, n: 1 }); }
const by = {}; for (const f of spots) { const b = by[f.cls] ??= [0, 0, 0]; b[0]++; if (f.gap > .15) b[1]++; if (f.gap > .4) b[2]++; }
console.log(Math.round(metres/1000), 'km;', spots.length, 'places where the tyres leave the road;', spots.filter(f => f.gap > .15).length, 'by more than 15 cm,', spots.filter(f => f.gap > .4).length, 'by more than 40 cm'); console.log('per class [all, >15 cm, >40 cm]', JSON.stringify(by));
for (const f of spots.slice(0, 16)) console.log(f.gap+' m', f.t+' s', f.cls, f.name, f.id, 'layer '+f.layer+' side '+f.side, Math.round(f.x)+','+Math.round(f.z), 'off the profile '+f.off);
if (list) fs.writeFileSync(list, JSON.stringify(spots));
if (gate !== null) process.exitCode = spots.filter(f => f.gap > .15).length > gate ? 1 : 0;
