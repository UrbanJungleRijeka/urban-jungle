// Streets: everything the car drives on and what holds it up. 96 m tiles with three levels of detail, one draw call per material (streets/batches.js); the farthest tiles are one coarse mesh each.
// The geometry is generated from ctx.city by streets/build.js. tools/bake_streets.mjs does that ahead of time (public/data/streets.bin); without a matching file it happens here.
import * as THREE from 'three';
import { BASE } from '../core/load.js';
import { TILE, geometry } from './streets/soup.js';
import { closeCore, reservePerimeter } from './streets/apron.js';
import { Batches } from './streets/batches.js';
import { Decks } from './streets/decks_data.js';
import { makeMaterials, farMap, LAMPS } from './streets/materials.js';
import { open, decodeParallel, fingerprintSteps, VERSION } from './streets/pack.js';
import { run, rest } from './streets/pieces.js';
import { buildAll } from './streets/build.js';
import { Steep, amend } from './streets/zones.js';
import { terraceLift } from './streets/terrace.js';
import { rockFace } from './streets/rock_face.js';
import { lampTint } from './env/lightmap.js';
import { RUN } from '../core/device.js';
import { Tiles } from '../core/tiles.js';
import { free, sendNow, unzip } from '../core/free.js';
import { StreetTiles } from './streets/stream.js';
import { REACH } from './streets/tile_pack.js';

/** phones: walls, crossings, road field and the coarse mesh of the whole city; the tiles come and go with the car (streets/stream.js). They never load or unpack streets.bin */
const FILE = RUN.small ? 'data/streets_base.bin' : 'data/streets.bin', HYST = 30;
/** starts with the import of this module, long before create(): download and unpacking run beside the rest of the loading */
const bring = async () => { const r = await fetch(BASE + FILE); if (!r.ok) throw new Error(`${r.status}`); if (RUN.small) { const z = await r.blob(), m = new Uint8Array(await z.slice(0, 2).arrayBuffer()); return m[0] === 0x1f && m[1] === 0x8b ? (await unzip(z)).buffer : z.arrayBuffer(); } /* phones: no pieces left for the collector, they lay there until the peak */ const buf = await r.arrayBuffer(), u = new Uint8Array(buf, 0, 2); return u[0] === 0x1f && u[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf; }; let early = bring(); early.catch(() => {}); // some hosts unpack .gz themselves
async function loadBake(ctx) {
  const buf = await (early ?? bring()); early = null; // 96 MB unpacked: not kept for the whole game
  const head = open(buf); if (head.version !== VERSION) throw new Error('old format');
  if ((await run(ctx, fingerprintSteps(ctx.city, ctx.ground.h, head.fields))).hash !== head.hash) throw new Error('made for another map');
  return head;
}

let ahead = null;
/** main.js calls this when the menu opens: other cores unpack the streets while sky and car are made here */
export function prepare(ctx) { if (ahead || ctx.params?.has('nobake')) return; ahead = (async () => { const bake = await loadBake(ctx), got = [], work = decodeParallel(bake, ctx.city.meta, ctx.ground, (name, a) => got.push([name, a]), () => {}, ctx); work.catch(() => {}); return { bake, got, work }; })(); ahead.catch(() => {}); }

export async function create(ctx) {
  const group = new THREE.Group(); group.name = 'streets'; ctx.scene.add(group);
  let info = { ms: {} }, t0 = performance.now(); const lap = n => { const t = performance.now(); info.ms[n] = Math.round(t - t0); t0 = t; }, breathe = () => new Promise(q => setTimeout(q));
  let bake = null, got = [], work = null; if (!ctx.params?.has('nobake')) try { const pre = ahead && await ahead.catch(() => null); /* a fault of the line behind the menu: once more */ if (pre) ({ bake, got, work } = pre); else bake = await loadBake(ctx).catch(e => { if (!RUN.small) throw e; console.warn('[streets] once more:', e.message); return loadBake(ctx); }); } catch (e) { if (RUN.small) throw e; /* building all streets here would kill the page of a phone */ console.warn('[streets] streets.bin not used, building now:', e.message); } amend(ctx.city); lap('load');
  ahead = null; work ??= bake && decodeParallel(bake, ctx.city.meta, ctx.ground, (name, a) => got.push([name, a]), () => {}, ctx); /* workers decode while the materials are made here */ work?.catch(() => {}); const mats = await run(ctx, makeMaterials(ctx)); lap('materials'); await breathe();

  const m = ctx.city.meta, batches = new Batches(group, mats), make = (name, a) => batches.add(name, a);
  let decks, zebras, stopLines, steep;
  if (bake) {
    decks = new Decks(ctx.city, ctx.ground); await rest(ctx); ({ zebras, stopLines } = bake); Object.assign(info, bake.info);
    const kinds = bake.walls.kinds, W = bake.walls.data; for (let i = 0; i < W.length; i += 7) { ctx.colliders.addSegment(W[i] / 1000, W[i + 1] / 1000, W[i + 2] / 1000, W[i + 3] / 1000, W[i + 4] / 1000, W[i + 5] / 1000, kinds[W[i + 6]]); if (i % 1792 === 0) await rest(ctx); } lap('walls');
mats.setField(await work); free(bake.data?.[0]?.buffer); /* everything in it is unpacked: up to 96 MB */ for (const [name, a] of got) { make(name, a); if (ctx.slice?.due) await rest(ctx); } got.length = 0; lap('decode');
  } else {
    mats.setField(null); const b = await buildAll(ctx, async (n, f) => { const t = performance.now(), r = f(); info.ms[n] = Math.round(performance.now() - t); await breathe(); return r; }); ({ decks, zebras, stopLines } = b); Object.assign(info, b.info); t0 = performance.now(); b.S.flush(make); lap('meshes');
  }
  await mats.ready; lap('scans'); const parts = await run(ctx, batches.build(!!bake)); lap('batches'); info.baked = !!bake; info.meshes = batches.stats; steep = await run(ctx, Steep.steps(ctx.ground)); mats.far.map.value = sendNow(ctx.renderer, await run(ctx, farMap(ctx, zebras, steep, mats.field))); lap('farmap');
  // phones: 4 MB that only the placing of plants and street furniture asks for, and that is finished beforehand there (props_phone.bin). Whoever asks all the same gets it made again. The outlines of all surfaces are read while building only; afterwards the game needs those of the car parks
  if (RUN.small) { free(steep.s.buffer); steep = null; info.steep = 0; ctx.events?.on?.('ready', () => { if (steep) { free(steep.s.buffer); steep = null; } const S = ctx.city.surfaces; ctx.city.surfaces = Object.fromEntries(Object.keys(S).map(k => [k, k === 'parking' ? S[k] : []])); }); }

  // The regional ground is installed later than streets. Wait until it has
  // either loaded or failed before putting roadblocks on the city perimeter.
  const perimeter = reservePerimeter(ctx);
  ctx.events?.on('ready', () => {
    const closure = closeCore(ctx, perimeter);
    if (!closure) return;
    info.apron.barriers = closure.barriers;
    const mesh = new THREE.Mesh(geometry(closure.geometry), mats.concrete.material);
    mesh.name = 'City limits';
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  });
  const stream = bake?.list ? new StreetTiles(ctx, mats, group, bake.list) : null; bake = null; if (stream) { ctx.tiles = new Tiles(ctx, REACH); ctx.tiles.add(stream); }

  // ---- distance: full detail close by, then two coarser levels, then the coarse far mesh. Without a far mesh (open water) the detail simply goes.
  const F = ctx.quality.streetFar ?? 600, [F1, F2] = { low: [55, 130], medium: [70, 170], ultra: [150, 400] }[ctx.quality.name] ?? [110, 280]; info.far = F; info.lod = [F1, F2];
  const tiles = new Map(); for (const p of parts) { const k = `${p.i}|${p.j}`; let t = tiles.get(k); if (!t) tiles.set(k, t = { x: m.x0 + p.i * TILE, z: m.z0 + p.j * TILE, y: -1e9, parts: [], level: -9 }); t.parts.push(p); t.y = Math.max(t.y, p.top); } for (const [k, s] of stream?.tiles ?? []) { let t = tiles.get(k); if (!t) tiles.set(k, t = { x: s.x0, z: s.z0, y: -1e9, parts: [], level: -9 }); t.s = s; t.y = Math.max(t.y, s.top); } const list = [...tiles.values()];
  const { lamps, res } = mats.uniforms, near = new Float32Array(LAMPS); let heads = null, wait = 0;
  /** nearest street lamps ahead, mirrored by the wet-ground shader (props draws them, their positions come from its glow points) */
  const findLamps = () => {
    const sh = ctx.shared; if (sh.uWet.value < 0.05 || sh.uNight.value < 0.05) { lamps.uLampN.value = 0; return; } if (!heads) { heads = ctx.scene.getObjectByName('props:lampglow')?.geometry.attributes.position.array; if (!heads) return; }
    const c = ctx.camera.position, e = ctx.camera.matrixWorld.elements, L = Math.hypot(e[8], e[10]) || 1, cx = c.x - e[8] / L * 32, cz = c.z - e[10] / L * 32, V = lamps.uLamp.value; near.fill(4900); let n = 0;
    for (let i = 0; i < heads.length; i += 3) { const dx = heads[i] - cx, dz = heads[i + 2] - cz, d = dx * dx + dz * dz; if (d >= near[LAMPS - 1]) continue; let k = LAMPS - 1; const last = V[k]; while (k > 0 && near[k - 1] > d) { near[k] = near[k - 1]; V[k] = V[k - 1]; k--; } V[k] = last; near[k] = d; last.set(heads[i], heads[i + 1], heads[i + 2], 9 * sh.uNight.value * Math.min(1, (70 - Math.sqrt(d)) / 15)); if (n < LAMPS) n++; } lamps.uLampN.value = n;
    for (let i = 0; i < n; i++) { const v = V[i], up = v.y - Math.max(0, ctx.ground.heightAt(v.x, v.z)); lamps.uLampC.value[i].fromArray(lampTint(v.x, v.z, up < 4.15 ? 'park' : up < 5.4 ? 'ornate' : 'street')); }
  };
  const update = (step, dt = 0.016) => {
    if ((wait -= dt) <= 0) { wait = 0.15; findLamps(); ctx.renderer.getDrawingBufferSize(res); }
    ctx.tiles?.update(dt); const c = ctx.camera.position;
    for (let i = 0; i < list.length; i++) {
      const t = list[i], dx = Math.max(t.x - c.x, 0, c.x - t.x - TILE), dz = Math.max(t.z - c.z, 0, c.z - t.z - TILE), dy = Math.max(0, c.y - t.y), d = Math.sqrt(dx * dx + dz * dz + dy * dy), L = t.level, lv = d > (L > 2 ? F - HYST : F) ? 3 : d > (L > 1 ? F2 - 15 : F2) ? 2 : d > (L > 0 ? F1 - 8 : F1) ? 1 : 0;
      if (t.s) { const q = t.s.state === 3 ? lv : 3; /* not there yet: the coarse mesh */ if (q === L && (q === 3 ? -1 : q) === t.s.level) continue; t.level = q; for (const p of t.parts) p.set(q === 3 ? 0 : -1); stream.show(t.s, q === 3 ? -1 : q); continue; }
      if (lv === L) continue; t.level = lv; for (const p of t.parts) p.set(p.far ? (lv === 3 ? 0 : -1) : lv === 3 ? -1 : lv);
    }
  };
  update();
  return {
    group, info, decks, zebras, stopLines, update,
    /** metres the garden terraces rise above ground.heightAt at a point (0 elsewhere): plants go on top of them */
    terraceLift: (x, z) => { if (!steep) { const t = performance.now(); steep = new Steep(ctx.ground); info.steep++; console.warn('[streets] steepness made again, ms: ' + Math.round(performance.now() - t) + '. Somebody still reads it', new Error().stack); } return terraceLift(ctx.ground, steep, x, z); },
    /** (x, h) => { x, y, z, nx, ny, nz } | null: the rock on Račkoga (x 940 to 1062), h metres above the street; direction away from the rock */
    rockFace: rockFace(ctx.city, ctx.ground),
    /** 0 = open air .. 1 = deep inside a road tunnel (for audio, lights, rain) */
    tunnelAt(x, y, z) { const h = decks.hit(x, z, 0, d => d.tunnel && d.maxOver > 3.6); if (!h || y > h.y + 4.6 || y < h.y - 2) return 0; const s = h.dk.segs; if (s[h.k].open) return 0; let a = 0, b = 0; while (h.k - a >= 0 && !s[h.k - a].open && a < 12) a++; while (h.k + b < s.length && !s[h.k + b].open && b < 12) b++; return Math.min(1, Math.min(a, b) / 6); },
  };
}
