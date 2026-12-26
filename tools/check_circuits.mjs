// Checks every arcade circuit without a browser: connected, width, slope, corners, gates, zones, clips, room to every wall of the latest world dump (node tools/bot.mjs dump).
//   node tools/check_circuits.mjs            all, one line each and every problem
//   node tools/check_circuits.mjs r03 -v     one circuit with its corner list, streets and free widths
//   node tools/check_circuits.mjs draw r03   draws it on docs/map_overview.png -> .shots/circuit_r03.png (needs ImageMagick); without an id: all races and all drift runs on two maps
//   node tools/check_circuits.mjs targets [write]   provisional medals from the pace model; write puts them into circuits_data.js (lines marked measured stay)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2), verbose = args.includes('-v'), imp = f => import(new URL(`../src/${f}`, import.meta.url)), root = new URL('../public/data/', import.meta.url), buf = f => { const b = fs.readFileSync(new URL(f, root)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const [{ Ground }, { RoadGraph }, { Colliders }, C] = await Promise.all([imp('core/ground.js'), imp('core/roads.js'), imp('core/collide.js'), imp('game/circuits.js')]);
const city = JSON.parse(fs.readFileSync(new URL('city.json', root))), ground = new Ground(city, new Uint16Array(buf('heights.bin')), new Uint8Array(buf('wet.bin')));
globalThis.fetch = async u => ({ ok: true, arrayBuffer: async () => buf(String(u).split('/').pop()) }); if (!await ground.loadSurface('surface.bin')) await ground.buildSurfaceRaster(2);
const W = JSON.parse(fs.readFileSync(path.resolve('.shots/world.json'))), colliders = new Colliders(); for (const c of W.C) c[0] ? colliders.addCircle(c[1], c[2], c[3], c[4], c[5], c[6], c[7] ? { mass: c[7], break: c[8], breakable: c[8] } : {}) : colliders.addSegment(c[1], c[2], c[3], c[4], c[5], c[6], c[7]);
const ctx = { city, ground, roads: new RoadGraph(city), colliders }, ids = args.filter(a => /^[rd]\d\d$/.test(a)), defs = C.CIRCUITS.filter(d => !ids.length || ids.includes(d.id)), built = new Map(); let bad = 0;
const f1 = v => (+v).toFixed(1), mss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, streetAt = (B, s) => { const e = city.edges[B.edge[Math.min(B.n - 1, Math.round(((s % B.length) + B.length) % B.length / B.step))]]; return e.name || e.cls; };
/** nearest wall, pole or parked car to a point */
const room = (x, y, z) => {
  let m = 9, k = ''; for (const o of colliders.query(x, z, 4, y + 0.25, y + 1.4)) {
    if (o.kind === 'rail' || o.breakable || o.mass) continue; let q; if (o.t) q = Math.hypot(o.x - x, o.z - z) - o.r; else { const ex = o.bx - o.ax, ez = o.bz - o.az, t = Math.max(0, Math.min(1, ((x - o.ax) * ex + (z - o.az) * ez) / (ex * ex + ez * ez || 1))); q = Math.hypot(o.ax + ex * t - x, o.az + ez * t - z); } if (q < m) { m = q; k = o.kind; }
  } return [m, k];
};
for (const d of defs) {
  let B; const P = []; try { B = C.buildCircuit(d, ctx, true); } catch (e) { console.log(`${d.id} FAIL ${e.message}`); bad++; continue; } built.set(d.id, B);
  let wmin = 99, wi = 0, up = 0, dn = 0, y0 = 1e9, y1 = -1e9, climb = 0; const tight = [], srf = {};
  for (let i = 0; i < B.n; i++) {
    const w = B.l[i] + B.r[i], x = B.p[i * 3], y = B.p[i * 3 + 1], z = B.p[i * 3 + 2], j = B.loop ? (i + 3) % B.n : Math.min(B.n - 1, i + 3), g = (B.c[j * 3 + 1] - y) / (3 * B.step);
    if (w < wmin) { wmin = w; wi = i; } if (B.loop || i < B.n - 3) { up = Math.max(up, g); dn = Math.min(dn, g); climb += Math.max(0, g) * B.step; } y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    const [m, k] = room(x, y, z); if (m < 1.0) { const l = tight[tight.length - 1]; if (l && i - l.i < 5) { l.i = i; if (m < l.m) Object.assign(l, { m, k, x: x | 0, z: z | 0 }); } else tight.push({ i, s: i * B.step | 0, m, k, x: x | 0, z: z | 0 }); }
    if (!B.deck[i]) { const s = ground.surfaceAt(x, z); if (s !== 'road') srf[s] = (srf[s] ?? 0) + 1; if (Math.abs(ground.heightAt(x, z) - y) > 0.8) srf.height = (srf.height ?? 0) + 1; }
  }
  for (const t of tight) P.push(`${t.k} ${t.m.toFixed(2)} m from the line at ${t.s} m (${t.x},${t.z})`); if (wmin < (d.narrow ?? 3.6)) P.push(`only ${f1(wmin)} m wide at ${wi * B.step | 0} m (${B.c[wi * 3] | 0},${B.c[wi * 3 + 2] | 0})`);
  if (d.length && Math.abs(d.length - B.length) > d.length * 0.01) P.push(`length in the data ${d.length}, now ${f1(B.length)}`); if (up > 0.24 || dn < -0.24) P.push(`slope ${(up * 100).toFixed(0)}/${(dn * 100).toFixed(0)} %`);
  let rmin = 1e9, ri = 0; { let l = null; const far = [], m = B.loop ? 0 : 3; for (let i = m; i < B.n - m; i++) { const r = C.radiusAt(B, i); if (r < rmin) { rmin = r; ri = i; } if (r < C.RADIUS.least) { if (l && i - l.i < 5) { l.i = i; l.r = Math.min(l.r, r); } else far.push(l = { i, s: i * B.step | 0, r, x: B.p[i * 3] | 0, z: B.p[i * 3 + 2] | 0 }); } } for (const q of far) P.push(`radius ${f1(q.r)} m at ${q.s} m (${q.x},${q.z})`); }
  let last = 0; for (const g of B.gates) { if (g.s - last > 330 || g.s - last < 50) P.push(`gate ${g.i} is ${f1(g.s - last)} m after the one before`); last = g.s; if (g.w < (d.narrow ?? 4)) P.push(`gate ${g.i} only ${f1(g.w)} m wide`); }
  for (const z of B.zones) { if (z.s1 > B.length || z.s0 >= z.s1) P.push(`zone ${z.id} outside the lap`); if (z.s1 - z.s0 > 320) P.push(`zone ${z.id} is long: ${z.s1 - z.s0}`); for (const c of z.clips) if (c.s < z.s0 || c.s > z.s1) P.push(`clip ${c.s} outside zone ${z.id}`); }
  for (const s of Object.entries(srf)) if (s[1] > 6) P.push(`line leaves the road: ${s[0]} ${s[1] * 2} m`); if (C.locate(B, B.start.x, B.start.z, B.start.y).dist > 12) P.push('start is off the line');
  console.log(`${d.id} ${P.length ? 'CHECK' : d.narrow ? 'ok(n)' : 'ok   '} ${d.name[0].padEnd(24)} ${B.length | 0} m x${B.laps}  width ${f1(wmin)}  radius ${f1(rmin)} @${ri * B.step | 0}  slope +${(up * 100).toFixed(0)}/${(dn * 100).toFixed(0)} %  y ${f1(y0)}..${f1(y1)} climb ${climb | 0}  corners ${B.corners.length}  gates ${B.gates.length}  zones ${B.zones.length}  closures ${B.closures.length}  ideal ${mss(B.ideal)}  top ${Math.round(Math.max(...B.v) * 3.6)} km/h`); if (P.length) { bad++; for (const p of P) console.log('      ', p); }
  if (verbose) {
    let n = ''; const st = []; for (let i = 0; i < B.n; i++) { const s = streetAt(B, i * B.step); if (s !== n) { st.push(`${i * B.step | 0} ${s} (${f1(B.l[i] + B.r[i])})`); n = s; } } console.log('   streets:', st.join(' · '));
    for (const c of B.corners) { const a = B.at(c.s); console.log(`   ${String(c.s0 | 0).padStart(5)}-${String(c.s1 | 0).padEnd(5)} apex ${String(c.s | 0).padEnd(5)} ${c.dir} ${String(c.angle).padStart(3)}° R ${String(c.radius).padEnd(5)} lvl ${c.level} ${Math.round(c.v * 3.6)} km/h  free ${f1(a.l)}/${f1(a.r)}  ${streetAt(B, c.s0)} > ${streetAt(B, c.s1)}  @${a.x | 0},${a.z | 0}`); } console.log('   gates:', B.gates.map(g => `${g.s | 0}(${f1(g.w)})`).join(' '));
  }
}
if (args.includes('draw')) {
  const hue = ['#ffd400', '#ff3b30', '#00e5ff', '#ff5cf4', '#9dff00', '#ff9500', '#ffffff', '#7d7bff', '#00ffa2', '#ff8fa3'];
  const draw = (file, list) => {
    const D = [], X = v => (v + 1370).toFixed(1), Z = v => (v + 832).toFixed(1), bar = (g, col, w) => { const h = g.heading * Math.PI / 180, x = Math.cos(h) * g.w / 2, z = Math.sin(h) * g.w / 2; D.push(`stroke ${col}`, `stroke-width ${w}`, `line ${X(g.x - x)},${Z(g.z - z)} ${X(g.x + x)},${Z(g.z + z)}`); };
    list.forEach((B, q) => {
      const o = []; for (let i = 0; i < B.n + (B.loop ? 1 : 0); i++) { const j = i % B.n; o.push(`${X(B.p[j * 3])},${Z(B.p[j * 3 + 2])}`); } D.push('fill none', `stroke ${hue[q % 10]}`, `stroke-width ${list.length > 1 ? 5 : 2}`, `polyline ${o.join(' ')}`);
      if (list.length > 1) { D.push(`fill ${hue[q % 10]}`, 'stroke black', 'stroke-width 1', 'font-size 30', `text ${X(B.start.x + 8)},${Z(B.start.z)} '${B.id}'`); return; }
      for (const z of B.zones) { const u = []; for (let s = z.s0; s <= z.s1; s += 2) { const a = B.at(s); u.push(`${X(a.x)},${Z(a.z)}`); } D.push('fill none', 'stroke #ff00ff', 'stroke-width 3', `polyline ${u.join(' ')}`); for (const c of z.clips) D.push('fill #00ff66', 'stroke black', 'stroke-width 0.5', `circle ${X(c.x)},${Z(c.z)} ${X(c.x + 2)},${Z(c.z)}`); }
      for (const g of B.gates) bar(g, g.finish ? '#ffffff' : '#00e5ff', 3); for (const g of B.closures) bar(g, '#ff3b30', 2); for (const c of B.corners) { const a = B.at(c.s); D.push('fill white', 'stroke none', 'font-size 9', `text ${X(a.x + 6)},${Z(a.z + 4)} '${c.s | 0}'`); } D.push('fill #ffd400', 'stroke black', 'stroke-width 1', `circle ${X(B.start.x)},${Z(B.start.z)} ${X(B.start.x + 4)},${Z(B.start.z)}`);
    });
    const mvg = path.resolve('.shots/circuit.mvg'), out = path.resolve('.shots', file), a = [path.resolve('docs/map_overview.png'), '-draw', `@${mvg}`]; fs.writeFileSync(mvg, D.join('\n'));
    if (list.length === 1) { const B = list[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < B.n; i++) { x0 = Math.min(x0, B.p[i * 3]); x1 = Math.max(x1, B.p[i * 3]); z0 = Math.min(z0, B.p[i * 3 + 2]); z1 = Math.max(z1, B.p[i * 3 + 2]); } a.push('-crop', `${Math.round(x1 - x0 + 90)}x${Math.round(z1 - z0 + 90)}+${Math.max(0, Math.round(x0 + 1325))}+${Math.max(0, Math.round(z0 + 787))}`, '+repage', '-resize', '1300x1000'); } else a.push('-resize', '1700x');
    execFileSync('magick', [...a, out]); fs.rmSync(mvg); console.log('drew', out);
  };
  if (ids.length) for (const i of ids) built.has(i) && draw(`circuit_${i}.png`, [built.get(i)]); else for (const k of ['race', 'drift']) draw(`circuits_${k}.png`, defs.filter(d => d.kind === k).map(d => built.get(d.id)).filter(Boolean));
}
if (args.includes('targets')) { // races: share of the ideal time. drift: raw points per metre of slide, times the average multiplier a driver of that class holds
  const r = (v, k) => Math.round(v / k) * k, T = {}; for (const [id, B] of built) {
    const d = C.byId(id), par = B.zones.map(z => r((z.s1 - z.s0) * 12.3 * 0.75 + z.clips.length * 220, 50)), t = B.ideal, raw = par.reduce((a, b) => a + b, 0) * B.laps;
    T[id] = d.kind === 'race' ? { b: r(t * 1.38, 1), s: r(t * 1.18, 0.5), g: r(t * 1.08, 0.5), best: +t.toFixed(1) } : { b: [r(raw * 0.6, 500), r(t * 1.95, 1)], s: [r(raw * 1.3, 500), r(t * 1.6, 1)], g: [r(raw * 2.3, 500), r(t * 1.4, 1)], best: [r(raw * 3.3, 500), r(t * 1.27, 1)] }; T[id].length = B.length; T[id].par = par;
  }
  const J = v => JSON.stringify(v).replace(/,/g, ', '), show = (id, o) => `  ${id}: { length: ${+(+o.length).toFixed(1)}, b: ${J(o.b)}, s: ${J(o.s)}, g: ${J(o.g)}, best: ${J(o.best)}, par: ${J(o.par)}${o.measured ? ', measured: true' : ''} },`; for (const id in T) console.log(show(id, T[id]), ' gold', mss(Array.isArray(T[id].g) ? T[id].g[1] : T[id].g));
  if (args.includes('write')) { const f = new URL('../src/game/circuits_data.js', import.meta.url), src = fs.readFileSync(f, 'utf8'), D = await imp('game/circuits_data.js'), all = { ...D.TARGETS }, key = 'export const TARGETS = {'; for (const id in T) if (!all[id]?.measured) all[id] = T[id]; const a = src.indexOf(key) + key.length, b = src.indexOf('\n};', a); fs.writeFileSync(f, src.slice(0, a) + '\n' + D.DEFS.filter(d => all[d.id]).map(d => show(d.id, all[d.id])).join('\n') + src.slice(b)); console.log('written'); }
}
console.log(bad ? `${bad} of ${defs.length} need a look` : `all ${defs.length} fine`);
