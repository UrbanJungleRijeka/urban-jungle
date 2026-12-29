// Regional scenery streams independently of the baked, handcrafted centre.
// The survey, collision shapes and road graph are resident. GPU tiles follow
// the camera so the polygon's size never sets the working set of geometry.
import * as THREE from 'three';
import { lend, packing } from './pack.js';
import { BASE } from '../../core/load.js';
import { MIRROR_LAYER } from '../../vehicle/model/mirrors.js';
import { Colliders } from '../../core/collide.js';
import { createSurface } from './surface.js';
import { createTerrain } from './terrain.js';
import { createRoads } from './roads.js';
import { createStructures } from './structures.js';
import { createBuildings } from './buildings.js';
import { createFlora } from './flora.js';
import { createObserved } from './observed.js';
import { createFixtures } from './fixtures.js';
import { createYards } from './yards.js';
import { createParking } from './parking.js';
import { createControls } from './controls.js';
import { createRailings } from './railings.js';
import { regionalGraph } from './graph.js';
import { regionalMap } from './map.js';

export async function read(name) {
  const response = await fetch(BASE + 'data/expansion/' + name);
  if (!response.ok) throw Error(name + ' ' + response.status);
  if (name.endsWith('.json')) return response.json();
  const data = await response.arrayBuffer();
  const unpacked = new Uint8Array(data)[0] === 31 ?
    new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))) : new Response(data);
  return name === 'terrain.bin' ? unpacked.arrayBuffer() : unpacked.json();
}

function drop(mesh) {
  if (!mesh) return;
  mesh.removeFromParent();
  mesh.traverse(obj => {
    if (obj.geometry?.userData.tile) obj.geometry.dispose();
    if (obj.isInstancedMesh) obj.dispose();
  });
}

/** What the mirrors of the car show out here: ground, streets, houses, walls and trees. No railings, lamps or small leaves (vehicle/model/mirrors.js). */
const SMALL = /near|verge|yard|railing|fixture|lamp|Crossing|observed-(leaf|sprig|spray|bars|mesh|wood|glass|metal|slab|plain)/i;
const inMirror = o => { if (o.isMesh && !SMALL.test(o.name)) o.layers.enable(MIRROR_LAYER); };

/** squares (phones): which pieces have their data, and how far to look in which direction */
function streamer(ctx, api, layers, group, squares = null) {
  const { tile, cells } = api.meta;
  const small = ctx.quality.phone, low = ctx.quality.name === 'low';
  const reach = small ? 600 : low ? 960 : ctx.quality.name === 'ultra' ? 1730 : 1390;
  const near = small ? 230 : low ? 330 : 490;
  const horizon = Math.min(ctx.quality.far, small ? 1700 : 3100);
  const records = cells.filter(c => c[2]).map(([i,j]) => ({
    i, j, x: (i+.5)*tile, z: (j+.5)*tile, distance: Infinity, level: -1, meshes: [],
  })).filter(c => api.outside(c.x,c.z) || api.gap(c.x-tile/2,c.z-tile/2) || api.gap(c.x+tile/2,c.z+tile/2));
  // Nothing in here moves: every piece is placed once, when it is added. The
  // walk through a thousand of them in every pass of every picture is saved.
  group.updateMatrixWorld = () => {};
  // dirty: squares have come or gone, so the tiles have to be sorted again; the car has not jumped.
  let px = Infinity, pz = Infinity, queue = [], count = 0, open = null, dirty = false;
  function collect(x, z) {
    px = x; pz = z; queue = []; dirty = false;
    for (const c of records) {
      const d = c.distance = Math.hypot(Math.max(0, Math.abs(x-c.x)-tile*.5), Math.max(0, Math.abs(z-c.z)-tile*.5));
      const e = squares ? squares.far(d, c.x, c.z) : d;  // a phone looks ahead
      // Hysteresis keeps steering back and forth from rebuilding the same tile.
      let level = e < near + (c.level === 0 ? 70 : 0) ? 0 :
        e < reach + (c.level === 1 ? 90 : 0) ? 1 :
        d < horizon + (c.level === 2 ? 110 : 0) ? 2 : -1;
      if (squares && level >= 0 && level < 2 && !squares.has(c.i, c.j)) level = 2;  // bare hills until its data is there
      if (level === c.level) continue;
      if (level < 0) { if (open?.c === c) abandon(); c.meshes.forEach(drop); c.meshes.length = 0; c.level = -1; count--; }
      else { c.wanted = level; queue.push(c); }
    }
    queue.sort((a,b) => b.distance-a.distance);
  }
  // One layer at a time, so that a tile never costs a whole frame. The old
  // meshes stay until all new ones are there: nothing blinks in between.
  function* steps(c, made) {
    const { i, j, wanted } = c, local = wanted === 0;
    const add = function* (mesh) { if (!mesh) return; made.push(mesh); if (squares) yield* packing(mesh); else lend(mesh); };
    yield* add(yield* layers.terrain.parts(i, j, [3, 8, 24][wanted])); yield;
    if (wanted < 2) {
      yield* add(yield* layers.roads.parts(i,j,local)); yield;
      yield* add(yield* layers.structures.parts(i,j,local)); yield;
      yield* add(yield* layers.buildings.parts(i,j,local)); yield;
      yield* add(layers.yards.build(i,j,local)); yield;
      yield* add(layers.railings.build(i,j,local)); yield;
      if (local) {
        yield* add(layers.fixtures.build(i,j,true)); yield;
        yield* add(layers.parking.build(i,j,true)); yield;
        yield* add(layers.controls.build(i,j));
      }
      yield;
      // These two hand over what stands already, so they come last.
      yield* add(layers.observed.build(i,j,local));
      yield* add(layers.flora.build(i,j,local));
    }
  }
  function abandon() { open.made.forEach(drop); open = null; }
  function advance() {
    if (!open.run.next().done) return;
    const { c, made } = open;
    c.meshes.forEach(drop);
    if (c.level < 0) count++;
    c.level = c.wanted; c.meshes = made; open = null;
    for (const mesh of made) { if (ctx.quality.mirror && c.level < 2) mesh.traverse(inMirror); if (squares) ctx.warm?.add(mesh); /* a phone sees most of this for the first time */ group.add(mesh); mesh.updateMatrixWorld(true); ctx.mods?.environment?.csm?.admit(mesh); }
  }
  function begin(c) { const made = []; open = { c, made, run: steps(c, made) }; }
  function load(c) { if (open) abandon(); begin(c); while (open) advance(); }
  // held: the car of a phone waits after a jump, so nothing is urgent (squares.js, hold()).
  function refresh(x, z, full = false, held = false) {
    const d = Math.hypot(px-x, pz-z);
    if (open && (full || d > tile || dirty && squares && open.c.wanted < 2 && !squares.has(open.c.i, open.c.j))) abandon();
    // A tile that is half done is finished first; its level must not change.
    // A phone builds more gently, so it looks twice as often what is needed: the detail is there as far ahead as before.
    if ((d > (squares ? 24 : 48) || full || dirty) && !open) collect(x,z);
    const start = performance.now();
    while (queue.length || open) {
      if (!open) begin(queue.pop());
      advance();
      // After a jump the PC builds what stands around the car at once.
      if (full) continue;
      const c = open?.c ?? queue.at(-1), spent = performance.now()-start;
      if (!squares) { if (spent > 4 && (d < tile || c?.distance > 195)) break; }
      else if (spent > (held ? 8 : patience(x, z))) break;
    }
    layers.observed.work(full ? Infinity : 2.5);
    layers.flora.update(x,z);
    layers.parking.update(x,z);
    layers.controls.update();
  }
  /** refresh(x, z, true) in pieces, for the start: the loading screen goes on moving */
  function* fill(x, z) {
    if (open) abandon();
    collect(x, z);
    while (queue.length || open) { if (!open) begin(queue.pop()); advance(); yield; }
    while (layers.observed.pending) { layers.observed.work(4); yield; }
    layers.flora.update(x,z); layers.parking.update(x,z); layers.controls.update();
  }
  // Milliseconds of a frame that a phone gives to building. The nearer the car is to a piece
  // that is still rough, the more: it must be ready before anybody sees it change.
  function patience(x, z) {
    const gap = c => c && c.wanted < 2 ? Math.hypot(Math.max(0, Math.abs(x-c.x)-tile*.5), Math.max(0, Math.abs(z-c.z)-tile*.5)) : Infinity;
    const e = Math.min(gap(open?.c), gap(queue.at(-1)));
    return e < 130 ? Infinity : e < 165 ? 40 : e < 205 ? 16 : e < 300 ? 8 : 4;
  }
  function dispose() {
    if (open) abandon();
    records.forEach(c => c.meshes.forEach(drop));
    for (const layer of Object.values(layers)) layer.dispose();
    group.removeFromParent();
  }
  // Only for the workshop: draw the tiles around a place again.
  function rebuild(x, z, reach) {
    for (const c of records) if (c.level >= 0 && Math.max(Math.abs(x-c.x), Math.abs(z-c.z)) < tile/2 + reach) { c.wanted = c.level; load(c); }
    layers.observed.work();
    layers.flora.update(x, z);
  }
  const level = (i, j) => records.find(c => c.i === i && c.j === j)?.level ?? -1;
  return { layers, refresh, fill, rebuild, dispose, level, stale() { dirty = true; },
    /** drops all that stands (phones, back in the centre) */
    clear() { if (open) abandon(); queue = []; for (const c of records) { c.meshes.forEach(drop); c.meshes.length = 0; c.level = -1; } count = 0; px = Infinity; },
    /** pieces close by that are still to come */
    get near() { return px === Infinity || dirty || !!open && open.c.distance < 300 || queue.some(c => c.distance < 300); }, get resident() { return count; }, get pending() { return queue.length + (open ? 1 : 0); } };
}

/** Builds all layers over the given data: the whole region on the PC, one square on a phone. Yields between them. */
export function* assemble(ctx, meta, grid, data, own = null) {
  const { roads, houses, plants, parking, controls } = data;
  const api = createSurface(ctx, meta, grid);
  // Build away from live physics so a broken data file leaves the original city usable.
  const solids = new Colliders();
  api.wall = (x,z,u,v,lo,hi) => solids.addSegment(x,z,u,v,lo,hi,'barrier');
  api.tree = (x,z,r,lo,hi) => solids.addCircle(x,z,r,lo,hi,'tree');
  const layers = {};
  layers.roads = createRoads(ctx, roads, api);
  api.wall = (x,z,u,v,lo,hi) => solids.addSegment(x,z,u,v,lo,hi,'building');
  api.road = layers.roads.sample; yield;
  // Bridges and tunnels tell the ground what to leave open, so they come early.
  layers.structures = createStructures(ctx, data.structures, roads, api, solids); yield;
  // Notes made on the spot refine single houses and gardens. They come first,
  // so that generated trees, lamps and parked cars keep clear of them.
  const notes = data.notes;
  // Beams, piers and railings that were noted one by one are part of the bridges now.
  if (notes.things) notes.things = notes.things.filter(t => !layers.structures.covers(t));
  yield;
  layers.observed = createObserved(ctx, notes, api, houses); yield;
  layers.buildings = createBuildings(ctx, houses, api); yield;
  layers.flora = createFlora(ctx, plants, api); yield;
  api.green = layers.flora.green;
  api.paved = layers.flora.paved ?? api.paved;
  layers.parking = createParking(ctx, parking, api, solids, own); yield;
  layers.controls = createControls(ctx, controls, api, layers.roads, solids);
  layers.railings = createRailings(ctx, roads, api, solids); yield;
  layers.fixtures = createFixtures(ctx, roads, api, solids);
  layers.terrain = createTerrain(ctx, api);
  layers.yards = createYards(ctx, roads, houses, api, solids);
  return { api, layers, solids };
}

export async function create(ctx) {
  // A phone has no room for the whole region: it gets the squares ahead of the car.
  if (ctx.quality.phone) return (await import('./squares.js')).create(ctx, { assemble, streamer });
  const [meta, grid, roads, houses, plants, parking, controls, structures, notes] = await Promise.all([
    ...['region.json', 'terrain.bin', 'roads.bin', 'buildings.bin', 'flora.bin', 'parking.bin', 'controls.bin'].map(read),
    ...['structures.bin', 'observed.bin'].map(name => read(name).catch(() => ({})))]);
  const group = new THREE.Group();
  group.name = 'Kvarner';
  // In pieces: in one go it held the page for three and a half seconds.
  const run = steps => { if (ctx.slice) return ctx.slice.run(steps); let r; do r = steps.next(); while (!r.done); return r.value; };
  const { api, layers, solids } = await run(assemble(ctx, meta, grid, { roads, houses, plants, parking, controls, structures, notes }));
  const [network, map] = await run((function* () { const n = regionalGraph(ctx, roads, api); yield; return [n, regionalMap(api, roads, houses)]; })());
  const stream = streamer(ctx, api, layers, group);
  const x = +(ctx.params.get('x') || 0), z = +(ctx.params.get('z') || 0);
  await run(stream.fill(x, z));
  // Keep the mountain panorama. The old silhouette of imaginary suburbs is
  // replaced by the measured ground, buildings and planting around the player.
  const previous = ctx.scene.getObjectByName('okolica');
  if (previous) for (const obj of previous.children) if (obj.name !== 'planine') obj.visible = false;
  ctx.scene.add(group);
  for (const [k, list] of solids.grid) {
    const existing = ctx.colliders.grid.get(k);
    if (existing) existing.push(...list);
    else ctx.colliders.grid.set(k, list);
  }
  ctx.colliders.count += solids.count;
  ctx.ground.region = api;
  network.install();
  return {
    api, map, group, stream, observed: layers.observed,
    stats: { ...network.stats, area: meta.areaKm2, tiles: meta.cells.length, solids: solids.count, trees: layers.flora.solids, parked: layers.parking.count },
    update() { const p = ctx.camera.position; stream.refresh(p.x, p.z); },
    dispose: stream.dispose,
  };
}
