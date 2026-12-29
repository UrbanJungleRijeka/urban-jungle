// Does a car keep its own road where two lie over each other? node tools/expansion/levels_check.mjs [roads.bin]
// Asks for the ground under wheels up to 0.95 m over every road near a bridge or
// tunnel, over the whole carriageway. A street close above a tunnel once caught
// the cars inside. Fails when more than LIMIT points get another level.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Ground } from '../../src/core/ground.js';
import { createSurface } from '../../src/world/expansion/surface.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { Colliders } from '../../src/core/collide.js';
const file = process.argv[2] ?? 'public/data/expansion/roads.bin';
const raw = (f, z) => { const b = z ? gunzipSync(fs.readFileSync(f)) : fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset+b.byteLength); };
globalThis.fetch = async url => ({ ok: true, arrayBuffer: async () => raw('public/data/' + String(url).split('/').pop()) });
const city = JSON.parse(fs.readFileSync('public/data/city.json')), ground = new Ground(city, new Uint16Array(raw('public/data/heights.bin')), new Uint8Array(raw('public/data/wet.bin')));
await ground.loadSurface('surface.bin');
const tiles = JSON.parse(gunzipSync(fs.readFileSync(file)));
const ctx = { ground, city, colliders: new Colliders(), textures: { pbr: () => ({}) }, shared: { uWet: { value: 0 } }, mods: {} };
const api = createSurface(ctx, JSON.parse(fs.readFileSync('public/data/expansion/region.json')), raw('public/data/expansion/terrain.bin', true)), roads = createRoads(ctx, tiles, api);
api.road = roads.sample;
const LIMIT = 25, CELL = 24, rows = Object.values(tiles).flat(), near = new Set(), hits = new Map(), cell = (x, z) => Math.floor(x/CELL)+','+Math.floor(z/CELL);
ground.region = api;
for (const r of rows) if (r[1]) for (const p of r[6]) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) near.add(cell(p[0]+i*CELL, p[2]+j*CELL));
let points = 0, wrong = 0;
for (const r of rows) for (let k = 1; k < r[6].length; k++) {
  const a = r[6][k-1], b = r[6][k], L = Math.hypot(b[0]-a[0], b[2]-a[2]); if (L < .05) continue;
  for (let d = 0; d < L; d += 1.5) {
    const [x, y, z] = [0, 1, 2].map(i => a[i] + (b[i]-a[i])*d/L); if (!near.has(cell(x, z)) || !api.outside(x, z)) continue;
    for (const side of [-.4, -.2, 0, .2, .4]) for (const up of [.3, .6, .95]) {
      points++; const e = ground.sample(x - (b[2]-a[2])/L*side*r[0], z + (b[0]-a[0])/L*side*r[0], y+up).y - y;
      if (Math.abs(e) > .9) { wrong++; const h = hits.get(r[7]) ?? { r, n: 0, e: 0 }; h.n++; if (Math.abs(e) > Math.abs(h.e)) Object.assign(h, { e, x, z }); hits.set(r[7], h); }
    }
  }
}
console.log(`${points} points near bridges and tunnels, ${wrong} on another level`);
for (const [way, h] of [...hits].sort((a, b) => b[1].n - a[1].n).slice(0, 20)) console.log(h.n, h.e.toFixed(1)+' m', h.r[4], 'L'+h.r[1], h.r[2], way, Math.round(h.x)+','+Math.round(h.z));
if (wrong > LIMIT) { console.error('More than', LIMIT); process.exitCode = 1; }
