// The region on a phone. Only the squares ahead of the car are fetched and built;
// what lies behind goes again. tools/expansion/squares.mjs cuts them so that each
// can stand alone: it brings along whatever reaches into it from its neighbours.
//  * Which ones: the streets are followed forwards from the car, and a square is
//    worth the metres of driving to it. A ring around the car stays for turning.
//  * In the middle of the centre all of this sleeps: no square, nothing drawn.
//  * Driving needs the street of the region, so a square that is late holds the
//    car (gap(), as core/tiles.js does it for the centre) instead of dropping it.
import * as THREE from 'three';
import { BASE } from '../../core/load.js';
import { free, unzip } from '../../core/free.js';
import { key as cellKey } from '../../core/collide.js';
import { createSurface } from './surface.js';
import { createTerrain } from './terrain.js';
import { regionalGraph } from './graph.js';
import { regionalMap } from './map.js';
import { rest } from './observed.js';

const T = 384, CELLS = T / 16;
const CLOSE = 110, REACH = 600;        // the distances of the phone in index.js, streamer()
const WAKE = 460, SLEEP = 620, SHOW = 400;
const MOST = 26, LATE = 15000;
const id = (i, j) => i * 4096 + j;

async function unpack(name) {
  const r = await fetch(BASE + 'data/expansion/' + name);
  if (!r.ok) throw Error(name + ' ' + r.status);
  const data = new Uint8Array(await r.arrayBuffer());
  // Some hosts have unpacked it already.
  if (data[0] !== 31) return data;
  const out = await unzip(data); free(data);
  return out;
}
const json = async name => { const b = await unpack(name), v = JSON.parse(new TextDecoder().decode(b)); free(b); return v; };
const bytes = text => { const s = atob(text), a = new Int8Array(s.length); for (let k = 0; k < a.length; k++) a[k] = s.charCodeAt(k); return a; };

export async function create(ctx, { assemble, streamer }) {
  ctx.regionShared = new Map();
  const [meta, index, far, net] = await Promise.all([
    json('region.json'), json('sq/index.json'),
    unpack('sq/far.bin').then(b => b.buffer), json('sq/net.bin')]);
  const { nx, nz, x0, z0 } = meta, [w, h] = index.far, [gw, gh] = index.green;
  const dem = new Int16Array(far, 0, nx * nz), leaf = new Uint8Array(far, nx * nz * 2 + w * h, gw * gh);
  const wide = createSurface(ctx, meta, { dem, shore: { a: new Int8Array(far, nx * nz * 2, w * h), w, h, x0, z0, unit: 16 } });
  wide.housing = () => 0;
  wide.green = (x, z) => {
    const u = Math.min(gw - 1.001, Math.max(0, (x - x0) / 48 - .5)), v = Math.min(gh - 1.001, Math.max(0, (z - z0) / 48 - .5));
    const i = u | 0, j = v | 0, k = j * gw + i, s = u - i, t = v - j;
    return ((leaf[k] * (1 - s) + leaf[k + 1] * s) * (1 - t) + (leaf[k + gw] * (1 - s) + leaf[k + gw + 1] * s) * t) / 255;
  };

  const live = new Map(), all = new Map();
  for (const [i, j] of index.squares) all.set(id(i, j), { i, j, x: (i + .5) * T, z: (j + .5) * T, state: 0, tries: 0, after: 0, idle: 0, d: 1e9, cost: 1e9, leaving: false });
  const at = (x, z) => live.get(id(Math.floor(x / T), Math.floor(z / T)))?.api ?? wide;
  // One region for the rest of the game: every question goes to the square it is about.
  const road = (x, z, y, out) => at(x, z).road(x, z, y, out);
  for (const n of ['deck', 'bore', 'lane', 'patched', 'room', 'clearRail']) road[n] = (x, z, ...a) => { const f = at(x, z).road[n]; return f ? f(x, z, ...a) : n === 'clearRail' ? true : n === 'patched' ? Infinity : n === 'room' ? a[2] ?? 5.8 : null; };
  const { bounds, outside, gap, weight, distance } = wide;
  const region = { meta, bounds, outside, gap, weight, distance, road, wall() {}, tree() {},
    /** outside the centre, and its square is not there yet */
    unknown: (x, z) => outside(x, z) && all.has(id(Math.floor(x / T), Math.floor(z / T))) && at(x, z) === wide };
  for (const n of ['coast', 'base', 'delta', 'height', 'shaped', 'under', 'surface', 'sample', 'green', 'paved', 'housing', 'terrainCover']) region[n] = (x, z, ...a) => at(x, z)[n]?.(x, z, ...a) ?? 0;

  const group = new THREE.Group();
  group.name = 'Kvarner'; group.visible = false;
  const hills = createTerrain(ctx, wide);
  const of = (i, j) => { const s = live.get(id(i, j)); return s && !s.leaving ? s : null; };
  const some = () => live.values().next().value?.layers;
  const layers = {
    terrain: { parts: (i, j, step) => (step < 24 && of(i, j)?.layers.terrain || hills).parts(i, j, step), dispose() {} },
    structures: { *parts(i, j, l) { const s = of(i, j); return s ? yield* s.layers.structures.parts(i, j, l) : null; }, dispose() {} },
  };
  for (const n of ['roads', 'buildings']) layers[n] = { *parts(i, j, l) { const s = of(i, j); return s ? yield* s.layers[n].parts(i, j, l) : null; }, dispose() {} };
  for (const n of ['yards', 'railings', 'fixtures', 'parking', 'controls', 'observed', 'flora']) layers[n] = { build: (i, j, l) => of(i, j)?.layers[n].build(i, j, l) ?? null, dispose() {} };
  let shaping = false;
  layers.observed.work = limit => { const t = performance.now(); for (const s of live.values()) { s.layers.observed.work(limit); if (performance.now() - t > limit) return; } if (shaping && !stream.pending) { shaping = false; rest(); } };
  layers.flora.update = (x, z) => some()?.flora.update(x, z);
  layers.parking.update = (x, z) => some()?.parking.update(x, z);
  layers.controls.update = () => some()?.controls.update();

  // ---- where the car is going
  const pos = new THREE.Vector3(1e9, 0, 0), dir = { x: 0, z: -1 }, v = { x: 0, z: 0 };
  let speed = 0;
  /** What lies behind or beside the car counts as farther away. */
  function behind(d, x, z) {
    if (d <= CLOSE) return d;
    const l = Math.hypot(x - pos.x, z - pos.z) || 1, c = ((x - pos.x) * dir.x + (z - pos.z) * dir.z) / l;
    return CLOSE + (d - CLOSE) * (1 + .9 * (1 - c));
  }
  /** The streets forwards from the car: [x, z, metres of driving]. A turn-off costs extra, so the straight way comes first. */
  function way() {
    const G = ctx.roads, out = [], limit = Math.min(1500, Math.max(500, speed * 20));
    for (let m = 0; m <= 200; m += 50) out.push([pos.x + dir.x * m, pos.z + dir.z * m, m]);
    const hit = G?.nearest(pos.x, pos.z, pos.y - 1.5, 35); if (!hit) return out;
    const best = new Map(), open = [], E = G.edges;
    const walk = (e, fwd, from, cost, dx, dz) => {     // from: metres along the edge in the direction of travel
      const P = e.pts, n = P.length; let s = 0, last = -50, ux = dx, uz = dz;
      for (let k = 1; k < n; k++) {
        const a = P[fwd ? k - 1 : n - k], b = P[fwd ? k : n - 1 - k], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < .01) continue;
        ux = (b[0] - a[0]) / l; uz = (b[2] - a[2]) / l;
        for (let m = Math.max(0, Math.ceil((last + 50 - s) / 50) * 50); m < l; m += 50) { last = s + m; if (s + m >= from) out.push([a[0] + ux * m, a[2] + uz * m, cost + s + m - from]); }
        s += l;
      }
      const node = fwd ? e.b : e.a, end = cost + Math.max(0, e.len - from);
      if (end < limit && end < (best.get(node) ?? Infinity)) { best.set(node, end); open.push([end, node, ux, uz]); }
    };
    const f = hit.dirx * dir.x + hit.dirz * dir.z >= 0;
    walk(hit.edge, f, f ? hit.s : hit.edge.len - hit.s, 0, dir.x, dir.z);
    for (let turns = 0; open.length && turns < 400; turns++) {
      let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i;
      const [cost, node, dx, dz] = open.splice(m, 1)[0]; if (cost > best.get(node)) continue;
      for (const arm of G.adj[node]) {
        const e = E[arm.id], P = e.pts, a = arm.fwd ? P[0] : P.at(-1), b = arm.fwd ? P[1] : P.at(-2), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, c = ((b[0] - a[0]) * dx + (b[2] - a[2]) * dz) / l;
        if (c > -.7) walk(e, arm.fwd, 0, cost + (c < .7 ? 120 : 0) + (e.cls === 'service' ? 80 : 0), dx, dz);
      }
    }
    return out;
  }

  // ---- fetching, building, dropping
  let fly = 0, job = null, awake = false, wait = 0, jumped = 0, pose = null, clock = 0;
  const ready = [], info = { made: 0, dropped: 0, failed: 0, late: 0, ms: 0, step: 0, most: 0, wire: 0 };
  async function load(s) {
    s.state = 1; fly++;
    try {
      const data = await json('sq/' + s.i + '_' + s.j + '.bin');
      if (data.stamp !== index.stamp) throw Error('square of another version');
      if (s.state === 1) { s.data = data; s.state = 2; ready.push(s); }
    } catch (e) {
      const ms = Math.min(20000, 500 * 2 ** Math.min(6, s.tries++)); s.after = performance.now() + ms; s.state = 0; info.failed++;
      console.warn(`[region] ${s.i} ${s.j}: ${e.message}. Again in ${Math.round(ms / 100) / 10} s`);
    } finally { fly--; wait = 0; }
  }
  function begin(s) {
    const d = s.data, q = d.shore; s.data = null;
    const shore = { ...q, unit: meta.unit, a: typeof q.a === 'number' ? new Int8Array(q.w * q.h).fill(q.a) : bytes(q.a) };
    job = { s, run: assemble(ctx, meta, { dem, shore }, d, s.i + ',' + s.j) };
  }
  function finish(s, { api, layers, solids }) {
    Object.assign(s, { api, layers, state: 3, tries: 0, leaving: false, cells: [] }); live.set(id(s.i, s.j), s);
    // Only its own ground: what reaches over the edge stands in the next square as well.
    const grid = ctx.colliders.grid;
    for (let a = 0; a < CELLS; a++) for (let b = 0; b < CELLS; b++) {
      const k = cellKey(s.i * CELLS + a, s.j * CELLS + b), list = solids.grid.get(k); if (!list) continue;
      const old = grid.get(k); grid.set(k, old ? [...old, ...list] : list); s.cells.push([k, old]);
    }
    // From here on only the square itself is built and asked: what it knew of its neighbours goes.
    const own = s.i + ',' + s.j, x = s.i * T, z = s.j * T, yard = layers.yards.only(own), rim = yard ? 8 : 2;
    for (const n of ['roads', 'structures', 'buildings', 'railings', 'fixtures', 'parking', 'controls']) layers[n].only(own);
    layers.observed.only(own, x - 40, z - 40, x + T + 40, z + T + 40);
    for (const k of solids.grid.keys()) { const a = Math.floor(k / 2048) - 512 - s.i * CELLS, b = k % 2048 - 512 - s.j * CELLS; if (a < -rim || b < -rim || a >= CELLS + rim || b >= CELLS + rim) solids.grid.delete(k); }
    layers.parking.show(true); if (s.d < 120) ctx.mods.props?.flora?.forget?.(); /* the grass asked before the street was there */ info.made++; info.most = Math.max(info.most, live.size); stream.stale(); shaping = true;
  }
  function drop(s) {
    s.layers.observed.forget();
    for (const [k, old] of s.cells) if (old) ctx.colliders.grid.set(k, old); else ctx.colliders.grid.delete(k);
    live.delete(id(s.i, s.j)); s.api = s.layers = s.cells = null; s.state = 0; s.leaving = false; info.dropped++;
  }
  const stream = streamer(ctx, region, layers, group, { has: (i, j) => !!of(i, j), far: behind });
  const okolica = ctx.scene.getObjectByName('okolica')?.children.filter(o => o.name !== 'planine') ?? [];
  const show = on => { if (group.visible === on) return; group.visible = on; for (const o of okolica) o.visible = !on; };
  ctx.scene.add(group);

  /** nothing of the region stays; the hills of the centre stand in until something stands again */
  function empty() {
    if (live.size || group.children.length) { show(false); for (const s of [...live.values()]) { s.layers.parking.show(false); s.leaving = true; } stream.clear(); for (const s of [...live.values()]) drop(s); }
    for (const s of ready.splice(0)) { s.data = null; s.state = 0; }
    job = null; for (const s of all.values()) if (s.state === 2) { s.state = 0; s.data = null; }
  }
  function plan(hurry) {
    const now = performance.now(), x = pos.x, z = pos.z; let close = 1e9;
    for (const s of all.values()) { s.d = Math.hypot(Math.max(0, Math.abs(x - s.x) - T / 2), Math.max(0, Math.abs(z - s.z) - T / 2)); s.cost = 1e9; if (s.d < close) close = s.d; }
    awake = close < (awake ? SLEEP : WAKE);
    if (!awake) { empty(); return; }
    // "Move car" to somewhere far off: the old place goes before the new one comes, a phone has no room for both.
    if (jumped && live.size && ![...live.values()].some(s => s.d < REACH + 230)) empty();
    for (const [u, w, m] of way()) for (const [a, b] of [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40]]) { const s = all.get(id(Math.floor((u + a) / T), Math.floor((w + b) / T))); if (s && m < s.cost) s.cost = m; }
    // While the car waits, only what it waits for: the rest comes at the calm pace afterwards.
    const want = [], soon = s => s.d < 110 || s.cost < 160 + speed * 1.5, only = hurry && jumped && [...all.values()].some(s => soon(s) && s.state !== 3);
    for (const s of all.values()) {
      const e = behind(s.d, s.x, s.z), use = Math.min(e, s.cost < 1e8 ? s.cost * .7 : 1e9); s.use = use;
      if (e < REACH + 60 || s.cost < 1e8) { s.idle = 0; if (s.leaving) { s.leaving = false; s.layers.parking.show(true); stream.stale(); } if (!s.state && now > s.after && (!only || soon(s))) want.push(s); }
      else if (s.state === 3 && !s.leaving && (e > REACH + 230 || ++s.idle > 20)) leave(s);
      else if (s.state === 2 && job?.s !== s) { ready.splice(ready.indexOf(s), 1); s.state = 0; s.data = null; }
    }
    const kept = [...live.values()].filter(s => !s.leaving).sort((a, b) => b.use - a.use);
    for (const s of kept.slice(0, Math.max(0, kept.length - MOST))) leave(s);
    want.sort((a, b) => a.use - b.use); const room = MOST - kept.length - ready.length - fly;
    for (const s of want.slice(0, Math.max(0, Math.min(room, (hurry ? 3 : 2) - fly - ready.length)))) load(s);
    ready.sort((a, b) => a.use - b.use);
  }
  function leave(s) { s.leaving = true; s.layers.parking.show(false); stream.stale(); }

  /** squares the car needs now: around it, and on the next metres of road */
  const needed = () => [...all.values()].filter(s => s.d < 110 || s.cost < 160 + speed * 1.5);  // the same as soon() in plan()
  const missing = () => { if (!awake) return 0; let n = 0; for (const s of needed()) if (s.state !== 3 || s.leaving || jumped && s.d < 110 && !(stream.level(s.i, s.j) >= 0 && stream.level(s.i, s.j) < 2)) n++; return n; };
  /** after a jump: shaders of what stands around the car that are still being compiled. Until then it would be invisible. */
  function raw() {
    const now = performance.now(), W = ctx.warm; if (!W?.on || now - jumped > 7000) return 0;
    if (now - asked < 100) return rough; asked = now; rough = 0;
    const P = ctx.renderer.properties, C = new THREE.Vector3();
    group.traverse(o => {
      if (rough || !o.isMesh || !o.material) return; const b = o.geometry.boundingSphere; if (b?.radius > 0 && C.copy(b.center).applyMatrix4(o.matrixWorld).distanceTo(pos) - b.radius > 450) return;
      for (const m of [o.material].flat()) { const L = P.get(m).programs; if (!L?.size) continue; let ok = false; for (const p of L.values()) if (p.ujOk) ok = true; if (!ok) rough++; }
    });
    return rough;
  }
  let asked = 0, rough = 0;
  function hold() {
    if (!awake) { jumped = 0; return false; }
    if (!jumped) { for (const s of all.values()) if (s.state !== 3 && (s.d < 12 + speed * .5 || s.cost < 12 + speed * .5)) { jumped = performance.now(); info.late++; break; } if (!jumped) return false; }
    if (!missing() && !raw()) { const p = pose; jumped = 0; pose = null; if (p) ctx.mods.vehicle?.reset?.(p); const F = ctx.mods.props?.flora; F?.forget?.(); F?.fill?.(); /* it only looks again when the camera moves */ return false; }
    if (performance.now() - jumped > LATE && ctx.state.started) { // no connection: back to where the streets are always there
      console.warn('[region] the road does not arrive, back to the centre'); jumped = 0; pose = null;
      const g = ctx.mods.game; if (g?.start) { g._place(g.start); ctx.events.emit('toast', { text: ctx.settings?.lang === 'hr' ? 'Nema veze: cesta se ne može učitati' : 'No connection: the road cannot be loaded', kind: 'warn' }); }
      return false;
    }
    return true;
  }
  function jump(p = null) { jumped = performance.now(); pose = p; wait = 0; speed = 0; v.x = v.z = 0; }

  function update(dt, hurry = false) {
    const c = ctx.camera.position; if (!Number.isFinite(c.x + c.z)) return;
    const mx = c.x - pos.x, mz = c.z - pos.z;
    if (Math.hypot(mx, mz) > 80) { v.x = v.z = 0; wait = 0; if (pos.x < 1e8 || region.outside(c.x, c.z)) jumped ||= performance.now(); }
    else if (dt > 0) { const k = Math.min(1, dt * 3); v.x += (mx / dt - v.x) * k; v.z += (mz / dt - v.z) * k; }
    pos.copy(c); speed = Math.min(90, Math.hypot(v.x, v.z));
    if (speed > 4 && ctx.state.started) { dir.x = v.x / Math.hypot(v.x, v.z); dir.z = v.z / Math.hypot(v.x, v.z); }
    else { const e = ctx.camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]); if (l > 1e-3) { dir.x = -e[8] / l; dir.z = -e[10] / l; } }
    hurry ||= !!jumped;
    if ((wait -= Math.max(dt, .004)) <= 0) { wait = .2; plan(hurry); }
    if (!awake) return;
    const t = performance.now(), budget = hurry ? 14 : 2.5;
    while (job || ready.length) {
      if (!job) begin(ready.shift());
      const a = performance.now(); let r;
      try { r = job.run.next(); } catch (e) { console.error('[region]', job.s.i, job.s.j, e); job.s.state = 0; job.s.after = a + 20000; info.failed++; job = null; continue; }
      const ms = performance.now() - a; info.ms += ms; info.step = Math.max(info.step, ms);
      if (r.done) { const s = job.s; job = null; finish(s, r.value); }
      if (performance.now() - t > budget) break;
    }
  }
  /** after the camera has been placed: the visible part */
  function draw() {
    if (!awake) return;
    const p = ctx.camera.position, t = performance.now();
    do stream.refresh(p.x, p.z, false, !!jumped); while (jumped && stream.pending && performance.now() - t < 14);
    for (const s of [...live.values()]) if (s.leaving && !(stream.level(s.i, s.j) >= 0 && stream.level(s.i, s.j) < 2)) drop(s);
    if (!group.visible && !stream.near) show(true);
  }

  // The manager of the centre asks and tells for both (main.js knows only one).
  const C = ctx.tiles; if (C) {
    const own = { gap: C.gap.bind(C), missing: C.missing.bind(C), update: C.update.bind(C), jump: C.jump.bind(C) };
    C.gap = () => { const a = own.gap(), b = hold(); return a || b; };
    C.missing = () => own.missing() + missing();
    C.update = (dt, hurry) => { own.update(dt, hurry); update(dt, hurry); };
    C.jump = () => { own.jump(); if (awake || region.outside(ctx.camera.position.x, ctx.camera.position.z)) jump(pose); };
  }
  const network = regionalGraph(ctx, net, region), map = regionalMap(region, net, {});
  ctx.ground.region = region; network.install();
  return {
    api: region, map, group,
    stream: { refresh: (x, z, full, p) => { if (region.unknown(x, z)) jump(p ?? null); }, rebuild: stream.rebuild, level: stream.level, get pending() { return stream.pending + ready.length + fly + (job ? 1 : 0); }, get resident() { return stream.resident; } },
    get stats() { return { ...network.stats, awake, live: live.size, held: !!jumped, missing: missing(), fly, ready: ready.length, pending: stream.pending, speed: Math.round(speed), ...info }; },
    squares: all,
    update(step, dt) { if (!C) update(dt ?? step); draw(); },
    dispose: stream.dispose,
  };
}
