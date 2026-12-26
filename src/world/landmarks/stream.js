// The landmarks of a phone as pieces that come and go (core/tiles.js, docs/TILES.md). Always there: solids, lamps, the list of the houses drawn here and a plain far version of every landmark. The middle level lies in one fixed place on the card, one draw call per material.
// The street level is never loaded on a phone, as before. The change between far and middle is made in one picture.
import * as THREE from 'three';
import { BASE } from '../../core/load.js';
import { Room, RoomMesh } from '../../core/tiles.js';
import { free } from '../../core/free.js';
import { farMaterial } from '../buildings/far.js';
import { materialSteps, LATE, lateAt } from './materials.js';
import { stamp } from './pack.js';
import { drain } from './tile.js';
import { BASE_FILE, FORM, FAR_FORM, fileOf, readBase, readBlock, unpack, arrays, span } from './tile_pack.js';
const ORDER = { sign: 3 }, SHADE = 140;

/** the worker of the streets also unpacks landmarks (streets/tile_worker.js); un = its Unpacker. If the worker has stopped, the same work is done here */
class Unpack {
  constructor(ctx, stamp) { Object.assign(this, { ctx, stamp, un: ctx.tiles.sets.find(s => s.un?.ask)?.un ?? { w: null, own: new Map(), forget(keys) { for (const k of keys) this.own.delete(k); } } }); }
  get w() { return this.un.w; }
  async block(key, buf) { if (this.w) await this.un.ask({ landmarks: true, block: key, buf, stamp: this.stamp }, [buf]); else this.un.own.set(key, readBlock(buf, this.stamp)); }
  async piece(key, name) { if (this.w) return this.un.ask({ landmarks: true, block: key, name }); const B = this.un.own.get(key); if (!B) throw new Error('block is gone'); return unpack(B, name, this.ctx.ground); }
  forget(keys) { this.un.forget(keys); }
}

class LandmarkTiles {
  constructor(ctx, M, group, base) {
    const gl = ctx.renderer.getContext(), F = base.far; Object.assign(this, { name: 'landmarks', ctx, group, un: new Unpack(ctx, base.stamp), w: undefined, meshes: {}, blocks: new Map(), files: 0, wire: 0, items: base.items.map(([name, I, J, x0, z0, x1, z1]) => ({ name, I, J, x0, z0, x1, z1, run: null, parts: [], cast: -1, castGeo: -1, shade: false, far: -1 })) });
    const room = this.room = new Room(gl, ...base.room, FORM); for (const [k, n] of Object.entries(base.parts)) {
      const cast = k === 'cast', m = this.meshes[k] = new RoomMesh(room, n, cast ? new THREE.MeshBasicMaterial() : M[k]); m.name = `landmarks:${k}`; m.receiveShadow = !cast && k !== 'jet'; m.renderOrder = ORDER[k] ?? 0; m.sortObjects = !!M[k]?.transparent; if (cast) { m.castShadow = true; m.layers.disable(0); m.material.name = 'lm-caster'; } group.add(m); } // the caster is seen by the shadow camera only; it draws the walls turned away from the sun
    this.farRoom = new Room(gl, F.nv, F.ni, FAR_FORM); const r = this.farRoom.take(F.nv, F.ni); drain(this.farRoom.write(r, F)); free(F.P, F.N, F.C, F.I); const f = this.farMesh = new RoomMesh(this.farRoom, F.runs.length, farMaterial(ctx)); f.name = 'landmarks:far'; f.sortObjects = false; f.receiveShadow = false; group.add(f); const by = new Map(this.items.map(t => [t.name, t])); for (const s of F.runs) by.get(s.name).far = f.addInstance(f.enter(r, s)); base.far = null;
    this.card = room.bytes + this.farRoom.bytes;
  }
  get used() { return this.room.used + this.farRoom.used; }
  bytes(q) { return arrays(q).reduce((s, a) => s + a.byteLength, 0); }
  async _file(k, t) { const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 45000); try { const r = await fetch(BASE + fileOf(t.I, t.J), { signal: stop.signal }); if (!r.ok) throw new Error(`${r.status}`); const buf = await r.arrayBuffer(); this.files++; this.wire += buf.byteLength; await this.un.block(k, buf); } finally { clearTimeout(timer); } }
  /** a file with several landmarks is asked for once; its packed bytes stay while one of them is wanted */
  async fetch(t) {
    if (this.w !== this.un.w) { this.w = this.un.w; for (const b of this.blocks.values()) b.p = null; } // the worker has gone, and the packed files with it
    const k = `l${t.I}|${t.J}`; let b = this.blocks.get(k); if (!b) this.blocks.set(k, b = { p: null, who: new Set() }); b.who.add(t); const p = b.p ??= this._file(k, t); try { await p; } catch (e) { if (b.p === p) b.p = null; throw e; } return this.un.piece(k, t.name);
  }
  *put(t, q) {
    t.run = this.room.take(q.nv, q.ni); yield* this.room.write(t.run, q); free(arrays(q)); for (const s of q.subs) { const m = this.meshes[s.key], g = m.enter(t.run, s), i = m.addInstance(g); m.setVisibleAt(i, false); t.parts.push([m, g, i]); }
    if (q.cast) { const m = this.meshes.cast; t.castGeo = m.enter(t.run, q.cast); t.cast = m.addInstance(t.castGeo); m.setVisibleAt(t.cast, false); t.shade = false; }
  }
  ready(t) { for (const [m, , i] of t.parts) m.setVisibleAt(i, true); if (t.far >= 0) this.farMesh.setVisibleAt(t.far, false); }
  /** also called for a piece that never came or came only in part */
  drop(t) {
    if (t.far >= 0) this.farMesh.setVisibleAt(t.far, true); for (const [m, g] of t.parts) m.deleteGeometry(g); if (t.cast >= 0) this.meshes.cast.deleteGeometry(t.castGeo); if (t.run) this.room.give(t.run); t.parts = []; t.cast = -1; t.run = null;
    const k = `l${t.I}|${t.J}`, b = this.blocks.get(k); if (b) { b.who.delete(t); if (!b.who.size) { this.blocks.delete(k); this.un.forget([k]); } }
  }
  /** shadows only near by, as before */
  shade(c) { const m = this.meshes.cast; for (const t of this.items) if (t.cast >= 0) { const on = Math.hypot(Math.max(t.x0 - c.x, 0, c.x - t.x1), Math.max(t.z0 - c.z, 0, c.z - t.z1)) < SHADE; if (on !== t.shade) m.setVisibleAt(t.cast, t.shade = on); } }
}

/** what landmarks.js returns, for a phone */
export async function createTiles(ctx) {
  const t0 = performance.now(), r = await fetch(BASE + BASE_FILE); if (!r.ok) throw new Error('HTTP ' + r.status); const base = await readBase(await r.arrayBuffer()); if (base.map !== stamp(ctx.city, ctx.ground)) throw new Error('made for another map');
  const S = ctx.slice, steps = materialSteps(ctx, null, false, span), M = await (S ? S.run(steps) : drain(steps)), group = new THREE.Group(); group.name = 'landmarks'; const set = new LandmarkTiles(ctx, M, group, base), walls = new Set(); let nc = 0; // everything that can fail is behind us: from here on the solids go in
  for (const [t, ...a] of base.colliders) { if (++nc % 64 === 0 && S?.due) await S.rest(); const o = t ? ctx.colliders.addCircle(...a) : ctx.colliders.addSegment(...a); if (o.kind === 'wall') walls.add(o); }
  { let n = 0; const give = () => { const to = ctx.mods.buildings?.wallLamps; if (to) to.push(...(base.lamps ?? [])); else if (n++ < 4000) setTimeout(give, 10); }; give(); } // as in landmarks.js
  ctx.scene.add(group); ctx.tiles.add(set); const ms = Math.round(performance.now() - t0);
  return { skip: new Set(base.skip), walls, list: base.list, lamps: base.lamps ?? [], group, set, stats: { ms, from: 'tiles', get now() { return set.items.filter(t => t.state === 3).map(t => t.name); } }, ahead() {}, update() { LATE.value = lateAt(ctx.mods.environment?.time ?? 17); set.shade(ctx.camera.position); } };
}
