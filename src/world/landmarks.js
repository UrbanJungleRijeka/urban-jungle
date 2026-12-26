// Hand-modelled Rijeka landmarks on their real footprints, loaded from public/data/landmarks.bin (tools/bake_landmarks.mjs).
// Modelling: landmarks/build.js and its neighbours; geometry kit: landmarks/kit.js; materials: landmarks/materials.js; file format: landmarks/pack.js.
// Returns skip (building ids drawn here) and list (discovery points for the UI). ?lmbuild=1 models everything on the spot, for work on the models.
import * as THREE from 'three';
import { RUN } from '../core/device.js';
import { makeMaterials, materialSteps, LATE, lateAt } from './landmarks/materials.js';
import { loadPack, unpackSteps, fromBuild, openPart, closePart, isOpen } from './landmarks/pack.js';
import { drain } from './landmarks/tile.js';
import { Joined, SOLO, ORDER } from './landmarks/joined.js';
import { quayMotion } from './coast.js';
const NEAR = 120, FAR = RUN.small ? 140 : 350, HYS = 0.06, PREP = 165, DROP = 260;
export async function create(ctx) {
  if (RUN.small && ctx.tiles && !ctx.params.has('lmbuild') && !ctx.params.has('lm')) try { return await (await import('./landmarks/stream.js')).createTiles(ctx); } catch (e) { console.warn('[landmarks] no tiles, loading everything:', e.message ?? e); }
  const t0 = performance.now(), group = new THREE.Group(), items = [], low = ctx.quality.name === 'low'; group.name = 'landmarks'; let tris = 0, data = null, pre = null, from = 'bin';
  if (!ctx.params.has('lmbuild') && !ctx.params.has('lm')) try { [data, pre] = await loadPack('data/landmarks.bin', ctx); } catch (e) { console.warn('[landmarks] landmarks.bin not used, modelling now:', e.message ?? e); }
  if (!data) { from = 'build'; data = fromBuild((await import('./landmarks/build.js')).buildAll(ctx, ctx.params.get('lm')?.split(',') ?? null)); }
  const t1 = performance.now(), S = ctx.slice, run = g => S ? S.run(g) : drain(g), M = await run(materialSteps(ctx, pre)); let nc = 0; const walls = new Set(); /* solids of kind wall that stand here because of a landmark: flora hangs no ivy on the new ones */ // with a menu in front everything below comes in small pieces
  for (const [t, ...a] of data.colliders) { if (++nc % 64 === 0 && S?.due) await S.rest(); const o = t ? ctx.colliders.addCircle(...a) : ctx.colliders.addSegment(...a); if (o.kind === 'wall') walls.add(o); }
  const quay = quayMotion(ctx);
  const hAt = (x, z) => ctx.ground.heightAt(x, z), mesh = function* (p, q) { const me = new THREE.Mesh(yield* unpackSteps(data, q, p, hAt), M[q.m]); me.position.set(...at(p)); me.rotation.y = -p.a; me.scale.setScalar(p.s); me.updateMatrix(); me.matrixAutoUpdate = false; me.receiveShadow = q.m !== 'jet' && q.m !== 'grime' && q.m !== 'caster'; me.castShadow = q.m === 'caster'; me.renderOrder = ORDER[q.m] ?? 0; if (quay.enabled(p)) quay.apply(me, p); tris += q.k / 3; return me; };
  const fillSteps = function* (it, l) { const g = new THREE.Group(); g.name = it.p.name + ':' + l; g.visible = false; for (const q of it.p.lv[l] ?? []) { if (l && !SOLO.has(q.m) && !quay.enabled(it.p)) { yield* joined.add(it, l, q, data, hAt); tris += q.k / 3; } else g.add(yield* mesh(it.p, q)); yield; } it.lv[l] = g; group.add(g); if (!l) closePart(it.p, 0); }, fill = (it, l) => drain(fillSteps(it, l));
  const joined = new Joined(data.parts.filter(p => !quay.enabled(p)), M, group);
  for (const p of data.parts) { const it = { p, x: p.x, z: p.z, r: p.r, lv: [], cast: null, cur: -1 }; for (let k = items.length + 1; k < items.length + 4 && k < data.parts.length; k++) openPart(data, data.parts[k], 1).catch(() => {}); await openPart(data, p, 1); await run(fillSteps(it, 1)); await run(fillSteps(it, 2)); if (p.lv[3]?.length) { it.cast = await run(mesh(p, p.lv[3][0])); it.cast.name = p.name + ':shadow'; it.cast.visible = false; group.add(it.cast); } closePart(p, 1); items.push(it); }
  await run(joined.build());
  const last = new THREE.Vector3(1e9, 0, 0); ctx.scene.add(group); const skip = new Set(data.skip), ms = Math.round(performance.now() - t0);
  { let n = 0; const give = () => { const to = ctx.mods.buildings?.wallLamps; if (to) to.push(...(data.lamps ?? [])); else if (n++ < 4000) setTimeout(give, 10); }; give(); } // the night light map is drawn once, from the lamps of buildings and props; buildings loads after this module
  const mod = {
    skip, walls, list: data.list, lamps: data.lamps ?? [], group, stats: { ms, msRest: Math.round(performance.now() - t1), lap: makeMaterials.lap, from, get tris() { return tris; }, get now() { return items.filter(i => i.cur < 2).map(i => i.p.name + ':' + i.cur); } },
    /** Open the street level around a place the camera will jump to (start line of a circuit), so that the jump itself does not have to unpack it. Kept for a minute. */
    ahead(x, z) { if (low) return; for (const i of items) if (!i.lv[0] && Math.hypot(x - i.x, z - i.z) - i.r < NEAR) { i.hold = performance.now() + 60000; openPart(data, i.p, 0).catch(() => {}); } },
    /** One level per building by distance to its outline circle, with a little hysteresis. The street level is unpacked on approach (2 to 10 ms, one building a frame) and dropped far away. */
    update() {
      LATE.value = lateAt(ctx.mods.environment?.time ?? 17);
      const c = ctx.camera.position; if (!low && last.distanceTo(c) > 30) for (const i of items) if (!i.lv[0] && Math.hypot(c.x - i.x, c.z - i.z) - i.r < NEAR) fill(i, 0); last.copy(c); // a jump must not show the coarse level, not even for one frame
      let job = null, best = PREP; for (const i of items) {
        const d = Math.max(0, Math.hypot(c.x - i.x, c.z - i.z) - i.r), up = l => i.cur >= 0 && i.cur < l ? 1 + HYS : 1; let l = d > FAR * up(2) ? 2 : d > NEAR * up(1) || low ? 1 : 0;
        if (!low) { if (!i.lv[0] && d < best) { best = d; job = i; } else if (d > DROP && i.p.raw?.[0] && !(i.hold > performance.now())) closePart(i.p, 0); else if (i.lv[0] && d > DROP) { for (const m of i.lv[0].children) { tris -= m.geometry.index.count / 3; m.geometry.dispose(); } group.remove(i.lv[0]); i.lv[0] = null; } if (l === 0 && !i.lv[0]) l = 1; }
        if (l !== i.cur) { i.cur = l; i.lv.forEach((g, n) => { if (g) g.visible = n === l; }); if (i.cast) i.cast.visible = l < 2; joined.touch(i); }
      }
      joined.flush(); if (job) { if (isOpen(job.p, 0)) fill(job, 0); else if (!job.wait) { job.wait = true; const done = () => { job.wait = false; }; openPart(data, job.p, 0).then(done, done); } } // unpacked beside the game, modelled on a later frame
    },
  };
  if (S && !low) { const c = ctx.camera.position; for (const i of items) if (!i.lv[0] && Math.hypot(c.x - i.x, c.z - i.z) - i.r < NEAR) { await openPart(data, i.p, 0); await run(fillSteps(i, 0)); } } // what the first update would unpack in one block
  mod.update(); return mod;
}
/** origin of the packed frame in the world */
const at = p => [p.c[0] + Math.cos(p.a) * p.o[0] - Math.sin(p.a) * p.o[2], p.o[1], p.c[1] + Math.sin(p.a) * p.o[0] + Math.cos(p.a) * p.o[2]];
