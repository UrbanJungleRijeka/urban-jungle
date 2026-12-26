// The streets of a phone as tiles that come and go (core/tiles.js). Every material is one draw call as in batches.js, but its geometry lies in a fixed place on the card and only the surroundings of the car are in it.
// Until a tile is there, and beyond quality.streetFar, the coarse far mesh of the whole city is shown (streets.js).
import * as THREE from 'three';
import { BASE } from '../../core/load.js';
import { Room, RoomMesh, cardBuffer } from '../../core/tiles.js';
import { free } from '../../core/free.js';
import { LODS } from './pack.js';
import { TILE } from './soup.js';
import { SIDE, fileOf, formOf, readBlock, unpack, joined } from './tile_pack.js';
const FORM = { fine: ['SHORT', 2, 'FLOAT', 2, 4], rest: ['BYTE', 1, 'FLOAT', 2, 4], flat: ['BYTE', 1, 'UNSIGNED_BYTE', 4, 1] };

/** the worker that unpacks; if it does not start, the same work is done here */
class Unpacker {
  constructor(ctx, stamp) { Object.assign(this, { ctx, stamp, n: 0, open: new Map(), w: null, own: new Map(), lost: false }); const G = ctx.ground; try { const w = this.w = new Worker(new URL('./tile_worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data: { id, out, error } }) => { const p = this.open.get(id); this.open.delete(id); if (error) p?.[1](new Error(error)); else p?.[0](out); }; w.onerror = e => { e.preventDefault?.(); this._fail(e.message || 'worker'); }; w.postMessage({ meta: { ...ctx.city.meta }, h: G.h, steps: G.steps ? { ...G.steps } : null, stamp }); } catch (e) { this._fail(e.message); } }
  _fail(why) { if (this.w) try { this.w.terminate(); } catch { /* gone already */ } this.w = null; console.warn('[streets] tiles are unpacked without a worker:', why); for (const p of this.open.values()) p[1](new Error('the worker has stopped')); this.open.clear(); this.lost = true; }
  ask(m, move = []) { return new Promise((ok, no) => { const id = ++this.n; this.open.set(id, [ok, no]); this.w.postMessage({ ...m, id }, move); }); }
  async block(key, buf) { if (this.w) return this.ask({ block: key, buf }, [buf]); this.own.set(key, readBlock(buf, this.stamp)); }
  async tile(key, i, j, shadow) { if (this.w) return this.ask({ block: key, i, j, shadow }); const B = this.own.get(key); if (!B) throw new Error('block is gone'); return unpack(B, i, j, shadow, this.ctx.city.meta, this.ctx.ground); }
  forget(keys) { if (this.w) this.w.postMessage({ forget: keys }); else for (const k of keys) this.own.delete(k); }
}

export class StreetTiles {
  /** list: the part `list` of streets_base.bin, made by tools/bake_tiles.mjs */
  constructor(ctx, mats, group, list) {
    const gl = ctx.renderer.getContext(), m = ctx.city.meta; Object.assign(this, { name: 'streets', ctx, gl, group, mats, un: new Unpacker(ctx, list.stamp), blocks: new Map(), meshes: {}, rooms: {}, items: [], tiles: new Map(), files: 0, wire: 0 });
    for (const [f, [nv, ni]] of Object.entries(list.room)) { const [nt, ne, ut, us, ue] = FORM[f]; this.rooms[f] = new Room(gl, nv, ni, { position: ['FLOAT', 3, 4, false, 'P'], normal: [nt, 4, ne, true, 'N'], uv: [ut, us, ue, false, 'U'], color: ['UNSIGNED_BYTE', 4, 1, true, 'C'] }); }
    for (const [mk, parts] of Object.entries(list.parts)) { const d = mats[mk], b = this.meshes[mk] = new RoomMesh(this.rooms[formOf(mk)], parts, d.material); b.name = `streets:${mk}`; b.receiveShadow = d.receive !== false; b.renderOrder = d.order ?? 0; b.sortObjects = d.order > 5; b.userData.kind = mk; group.add(b); }
    for (const [i, j, top] of list.tiles) { const x0 = m.x0 + i * TILE, z0 = m.z0 + j * TILE, t = { i, j, top, name: `${i} ${j}`, x0, z0, x1: x0 + TILE, z1: z0 + TILE, runs: [], parts: [], level: -1 }; this.items.push(t); this.tiles.set(`${i}|${j}`, t); }
    // seen by the shadow camera only: layer 0 is off, environment/csm adds its own layers. A material of its own: the one of the walls would be compiled once more for these plain meshes
    const wall = mats.wall.material, caster = new THREE.MeshBasicMaterial({ side: wall.side, shadowSide: wall.shadowSide }), S = TILE * SIDE; caster.name = 'streets-caster';
    for (const [i, j, ...box] of list.shadow) { const o = new THREE.Mesh(this._empty(...box), caster), x0 = m.x0 + i * S, z0 = m.z0 + j * S; o.name = `streets:shadow:${i}|${j}`; o.castShadow = true; o.receiveShadow = false; o.matrixAutoUpdate = false; o.visible = false; o.layers.disable(0); group.add(o); this.items.push({ i, j, shadow: true, later: 90, name: `shadow ${i} ${j}`, x0, z0, x1: x0 + S, z1: z0 + S, mesh: o, box, bytes: 0 }); }
    this.card = Object.values(this.rooms).reduce((s, r) => s + r.bytes, 0);
  }
  _empty(...b) { const g = new THREE.BufferGeometry(); g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); g.ujDrawn = true; return g; }
  get used() { let s = 0; for (const r of Object.values(this.rooms)) s += r.used; for (const t of this.items) s += t.bytes ?? 0; return s; }
  bytes(data) { let n = 0; for (const q of data) for (const k of ['P', 'N', 'U', 'C', 'I']) n += q[k]?.byteLength ?? 0; return n; }
  _block(t) { return t.shadow ? `${t.i}|${t.j}` : `${Math.floor(t.i / SIDE)}|${Math.floor(t.j / SIDE)}`; }
  /** the file of four neighbours is asked for once; its packed bytes stay with the worker while one of the four is wanted */
  async _file(key) {
    const [i, j] = key.split('|'), stop = new AbortController(), timer = setTimeout(() => stop.abort(), 45000); try { const r = await fetch(BASE + fileOf(i, j), { signal: stop.signal }); if (!r.ok) throw new Error(`${r.status}`); const buf = await r.arrayBuffer(); this.files++; this.wire += buf.byteLength; await this.un.block(key, buf); } finally { clearTimeout(timer); }
  }
  async fetch(t) {
    if (this.un.lost) { this.un.lost = false; for (const b of this.blocks.values()) b.p = null; } const k = this._block(t); let b = this.blocks.get(k); if (!b) this.blocks.set(k, b = { p: null, who: new Set() }); b.who.add(t); b.p ??= this._file(k); try { await b.p; } catch (e) { b.p = null; throw e; } return this.un.tile(k, t.i, t.j, !!t.shadow);
  }
  *put(t, data) {
    if (t.shadow) { const { P, I } = data[0], gl = this.gl, g = this._empty(...t.box); t.buf = []; const pos = cardBuffer(gl, { data: P, type: gl.FLOAT, size: 3, each: 4 }); t.buf.push(pos.buffer); yield P.byteLength; const each = I.BYTES_PER_ELEMENT, ix = cardBuffer(gl, { data: I, type: each === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, size: 1, each, index: true }); t.buf.push(ix.buffer); yield I.byteLength; g.setAttribute('position', pos); g.setIndex(ix); t.mesh.geometry = g; t.mesh.visible = true; t.bytes = P.byteLength + I.byteLength; free(P, I); return; }
    for (const q of data) { const R = this.rooms[q.form], r = R.take(q.nv, q.ni); t.runs.push([R, r]); yield* R.write(r, q); free(q.P, q.N, q.U, q.C, q.I); }
    const by = new Map(); data.forEach((q, n) => { for (const s of q.subs) { let p = by.get(s.key); if (!p) { by.set(s.key, p = { key: s.key, mesh: this.meshes[joined(s.key)], ids: [-1, -1, -1], own: [], now: -1, inst: -1 }); t.parts.push(p); } p.own.push(p.ids[s.l] = p.mesh.enter(t.runs[n][1], s)); } });
    for (const p of t.parts) { const R = LODS[p.key] ?? {}, d = p.ids; if (d[0] < 0) d[0] = d[1]; /* THIN in tile_pack.js */ for (const n of [1, 2]) if (d[n] < 0 && R[`e${n}`] && !R.keep) d[n] = d[n - 1]; p.inst = p.mesh.addInstance(p.own[0]); p.mesh.setVisibleAt(p.inst, false); }
  }
  /** level 0 to 2, -1 = hidden. streets.js calls it in every picture in which something changes, also for a tile that has just come */
  show(t, lv) { for (const p of t.parts) { const q = lv < 0 ? -1 : p.ids[lv]; if (q === p.now) continue; if (q < 0) p.mesh.setVisibleAt(p.inst, false); else { p.mesh.setGeometryIdAt(p.inst, q); if (p.now < 0) p.mesh.setVisibleAt(p.inst, true); } p.now = q; } t.level = lv; }
  /** also called for a tile that never came or came only in part */
  drop(t) {
    if (t.shadow) { if (t.buf) { const g = t.mesh.geometry; t.mesh.visible = false; t.mesh.geometry = this._empty(...t.box); g.dispose(); for (const b of t.buf) this.gl.deleteBuffer(b); t.buf = null; t.bytes = 0; } }
    else { for (const p of t.parts) for (const q of p.own) p.mesh.deleteGeometry(q); for (const [R, r] of t.runs) R.give(r); t.parts = []; t.runs = []; t.level = -1; }
    const k = this._block(t), b = this.blocks.get(k); if (b) { b.who.delete(t); if (!b.who.size) { this.blocks.delete(k); this.un.forget([k]); } }
  }
}
