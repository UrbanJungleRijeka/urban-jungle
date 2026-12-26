// Phones: the houses come finished, tile by tile (core/tiles.js, docs/TILES.md). Nothing is planned or built here: tools/bake_houses.mjs ran plan() of buildings.js once.
// data/houses_base.bin is always loaded: solids, lamps, shop signs, a short list of the houses for light map and plants, and the coarse version of all houses that stands wherever a tile is not there.
import * as THREE from 'three';
import { BASE } from '../../core/load.js';
import { FULL, Room, RoomMesh, Space } from '../../core/tiles.js';
import { readBlock } from '../streets/tile_pack.js';
import { buffersOf, fileOf, readBase, readFar, unpackHouses } from './tile_pack.js';
import { facadeMaterial, roofMaterial } from './facade.js';
import { noiseSteps, scanTex, scansReady } from './atlas.js';
import { farMaterial } from './far.js';
import { Details } from './details.js';
import { free, sendOnce, unzip } from '../../core/free.js';
import { Signs } from './signs.js';
import { softPosts } from '../buildings.js';
const TRIM_SHADOW = 35;
const FORM = {
  wall: { position: ['FLOAT', 3, 4, false, 'P'], normal: ['BYTE', 4, 1, true, 'N'], aUV: ['SHORT', 4, 2, false, 'U'], aSt: ['FLOAT', 1, 4, false, 'S'], aEnd: ['SHORT', 2, 2, false, 'E'] },
  roof: { position: ['FLOAT', 3, 4, false, 'P'], normal: ['BYTE', 4, 1, true, 'N'], uv: ['FLOAT', 2, 4, false, 'U'], aCol: ['UNSIGNED_BYTE', 4, 1, true, 'C'] },
  far: { position: ['FLOAT', 3, 4, false, 'P'], normal: ['BYTE', 4, 1, true, 'N'], color: ['UNSIGNED_BYTE', 4, 1, true, 'C'], aBay: ['UNSIGNED_SHORT', 4, 2, false, 'W'], aBox: ['UNSIGNED_BYTE', 4, 1, true, 'B'], aFoot: ['UNSIGNED_BYTE', 4, 1, true, 'F'] },
};

/** the wall styles of the tiles that are there: one picture with places that are given out and taken back (facade.js StyleTable: 4 texels a style, 256 styles a row) */
class StyleRoom {
  constructor(renderer, n) {
    const rows = Math.ceil(n / 256); this.r = renderer; this.S = new Space(rows * 256); this.u = new Uint32Array(rows * 4096); const t = this.t = new THREE.DataTexture(this.u, 1024, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    t.internalFormat = 'RGBA32UI'; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; t.name = 'wall styles'; renderer.initTexture(t);
  }
  texture() { return this.t; }
  get bytes() { return this.u.byteLength; }
  get used() { return (this.S.size - this.S.left) * 64; }
  *write(at, d) {
    this.u.set(d, at * 16); const gl = this.r.getContext(), st = this.r.state, n = d.length / 16;
    for (let k = 0; k < n;) {
      const tex = this.r.properties.get(this.t).__webglTexture; if (!tex) return; // not on the card yet: three sends all of it
      const x = (at + k) % 256, y = (at + k - x) / 256, h = x || n - k < 256 ? 1 : Math.min(8, Math.floor((n - k) / 256)), w = h > 1 ? 256 : Math.min(256 - x, n - k);
      st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, tex);
      for (const [p, v] of [['UNPACK_FLIP_Y_WEBGL', false], ['UNPACK_PREMULTIPLY_ALPHA_WEBGL', false], ['UNPACK_COLORSPACE_CONVERSION_WEBGL', gl.NONE], ['UNPACK_ALIGNMENT', 4], ['UNPACK_ROW_LENGTH', 0], ['UNPACK_SKIP_PIXELS', 0], ['UNPACK_SKIP_ROWS', 0]]) st.pixelStorei(gl[p], v);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x * 4, y, w * 4, h, gl.RGBA_INTEGER, gl.UNSIGNED_INT, d, k * 16); st.unbindTexture(); k += w * h; yield w * h * 64;
    }
  }
}

export class HouseTiles {
  /** B: readBase(); un: the unpacker of the streets (streets/stream.js), one worker for all sets */
  constructor(ctx, B, group, details, un) {
    const gl = ctx.renderer.getContext(), H = B.head, R = H.room, n = H.items.length; Object.assign(this, { name: 'houses', ctx, gl, group, details, un, stamp: H.stamp, blocks: new Map(), items: [], files: 0, wire: 0, near: [] });
    this.styles = new StyleRoom(ctx.renderer, R.styles); this.rooms = { wall: new Room(gl, R.wall[0], R.wall[1], FORM.wall), roof: new Room(gl, R.roof[0], R.roof[1], FORM.roof), far: new Room(gl, H.far[0], H.far[1], FORM.far) };
    const fm = facadeMaterial(ctx, this.styles), rm = roofMaterial(ctx); this.meshes = {};
    for (const [k, room, mat, shade] of [['wall', 'wall', fm, true], ['trim', 'wall', fm, true], ['roof', 'roof', rm, true], ['far', 'far', farMaterial(ctx), false]]) { const m = this.meshes[k] = new RoomMesh(this.rooms[room], n, mat); m.name = `houses:${k}`; m.castShadow = m.receiveShadow = shade; m.sortObjects = false; group.add(m); }
    // mouldings throw their shadow only close by, as in buildings.js
    const T = this.meshes.trim, was = T.onBeforeShadow; T.onBeforeShadow = (...a) => { const I = T._instanceInfo, off = this.near.filter(p => p.D >= TRIM_SHADOW && I[p.id].visible); for (const p of off) I[p.id].visible = false; was.apply(T, a); for (const p of off) I[p.id].visible = true; };
    const F = readFar(B.data.slice(H.at.far), H.far[0], H.far[1], H.o), r = this.rooms.far.take(H.far[0], H.far[1]); for (const _ of this.rooms.far.write(r, F)); free(Object.values(F).filter(ArrayBuffer.isView)); // all at once: 5 MB, while the city is being loaded
    for (const [i, j, x0, z0, x1, z1, y0, y1, v, nv, s, ni] of H.items) {
      const t = { i, j, name: `${i} ${j}`, x0, z0, x1, z1, runs: [], parts: [], rows: null, cells: [], far: -1 }; this.items.push(t);
      if (ni) t.far = this.meshes.far.addInstance(this.meshes.far.enter(r, { v, n: nv, s, m: ni, min: [x0, y0, z0], max: [x1, y1, z1] }));
    }
    this.card = Object.values(this.rooms).reduce((s, q) => s + q.bytes, this.styles.bytes);
  }
  get used() { return Object.values(this.rooms).reduce((s, q) => s + q.used, this.styles.used); }
  bytes(d) { return buffersOf(d).reduce((s, b) => s + b.byteLength, 0); }
  _key(t) { return `h${t.i >> 1}|${t.j >> 1}`; }
  async _file(t, key) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 45000);
    try {
      const r = await fetch(BASE + fileOf(t.i >> 1, t.j >> 1), { signal: stop.signal }); if (!r.ok) throw new Error(`${r.status}`); const buf = await r.arrayBuffer(); this.files++; this.wire += buf.byteLength;
      if (this.un.w) await this.un.ask({ block: key, buf, stamp: this.stamp }, [buf]); else this.un.own.set(key, readBlock(buf, this.stamp));
    } finally { clearTimeout(timer); }
  }
  async fetch(t) {
    if (this.w !== this.un.w) { this.w = this.un.w; for (const b of this.blocks.values()) b.p = null; } // the worker has gone, and the packed files with it
    const k = this._key(t); let b = this.blocks.get(k); if (!b) this.blocks.set(k, b = { p: null, who: new Set() }); b.who.add(t);
    const p = b.p ??= this._file(t, k); try { await p; } catch (e) { if (b.p === p) b.p = null; throw e; }
    if (this.un.w) return this.un.ask({ houses: true, block: k, i: t.i, j: t.j });
    const B = this.un.own.get(k); if (!B) { b.p = null; throw new Error('block is gone'); } return unpackHouses(B, t.i, t.j);
  }
  *put(t, d) {
    const n = d.styles.length / 16;
    if (n) { const at = this.styles.S.take(n); if (at < 0) throw FULL; t.rows = [at, n]; yield* this.styles.write(at, d.styles); const S = d.walls.S; for (let i = 0; i < S.length; i++) S[i] += at; }
    for (const [k, q] of [['wall', d.walls], ['roof', d.roof]]) {
      if (!q.nv) continue; const R = this.rooms[k], r = R.take(q.nv, q.ni); t.runs.push([R, r]); yield* R.write(r, q);
      for (const s of q.subs) { const mesh = this.meshes[s.key], g = mesh.enter(r, s), id = mesh.addInstance(g); mesh.setVisibleAt(id, false); t.parts.push({ key: s.key, mesh, g, id, D: 0, ball: mesh._geometryInfo[g].boundingSphere }); }
    }
    t.cells = d.cells; for (const q of [d.walls, d.roof]) free(Object.values(q).filter(ArrayBuffer.isView)); free(d.styles); // all of it is on the card; the relief parts stay, details.js reads them
  }
  ready(t) {
    for (const p of t.parts) if (p.key === 'trim') this.near.push(p); else p.mesh.setVisibleAt(p.id, true);
    this.trims(); if (t.far >= 0) this.meshes.far.setVisibleAt(t.far, false);
    t.cells.forEach((c, n) => this.details.cells.set(`${t.name} ${n}`, c)); this.details.last = null;
  }
  /** also called for a tile that never came or came only in part */
  drop(t) {
    if (t.far >= 0) this.meshes.far.setVisibleAt(t.far, true); if (t.parts.some(p => p.key === 'trim')) this.near = this.near.filter(p => !t.parts.includes(p));
    for (const p of t.parts) p.mesh.deleteGeometry(p.g); for (const [R, r] of t.runs) R.give(r); if (t.rows) this.styles.S.give(...t.rows);
    t.cells.forEach((c, n) => this.details.cells.delete(`${t.name} ${n}`)); if (t.cells.length) this.details.last = null; t.parts = []; t.runs = []; t.rows = null; t.cells = [];
    const k = this._key(t), b = this.blocks.get(k); if (b) { b.who.delete(t); if (!b.who.size) { this.blocks.delete(k); this.un.forget([k]); } }
  }
  /** mouldings are drawn only near the camera */
  trims() { const c = this.ctx.camera.position, far = (this.ctx.quality.detailFar ?? 250) * 2; for (const p of this.near) { p.D = p.ball.center.distanceTo(c) - p.ball.radius; p.mesh.setVisibleAt(p.id, p.D < far); } }
}

const gunzip = async u => u[0] === 0x1f && u[1] === 0x8b ? unzip(u) : u; // some hosts unpack .gz themselves
const bring = async () => { const r = await fetch(`${BASE}data/houses_base.bin`); if (!r.ok) throw new Error(`houses_base.bin: ${r.status}`); const z = new Uint8Array(await r.arrayBuffer()), u = await gunzip(z); if (u !== z) free(z); return readBase(u); };
const json = b => JSON.parse(new TextDecoder().decode(b));

/** in place of create() of buildings.js; gives the same things to the other modules */
export async function createTiles(ctx) {
  const Z = ctx.slice, long = g => { if (Z) return Z.run(g); let q; do q = g.next(); while (!q.done); return q.value; }, rest = async () => { if (Z?.due) await Z.rest(); }, t0 = performance.now(), group = new THREE.Group(); group.name = 'buildings'; scanTex(ctx, true);
  let B = await bring().catch(e => { console.warn('[houses] once more:', e.message); return bring(); }); const H = B.head, skip = ctx.mods.landmarks?.skip;
  if (ctx.city.stamp !== undefined && H.city !== ctx.city.stamp) throw new Error('the houses were made for another map'); if (skip && (skip.size !== H.skip.length || H.skip.some(i => !skip.has(i)))) console.warn('[houses] other landmarks than in the bake');
  const D = new Float64Array(B.data[H.at.solids].slice().buffer), C = ctx.colliders;
  for (let i = 0, n = 0; i < D.length; i += 8) { if (++n % 256 === 0) await rest(); const kind = H.kinds[D[i + 7]]; if (D[i] === 0) C.addSegment(D[i + 1], D[i + 2], D[i + 3], D[i + 4], D[i + 5], D[i + 6], kind); else C.addCircle(D[i + 1], D[i + 2], D[i + 3], D[i + 4], D[i + 5], kind); } free(D);
  const map = new Map(ctx.city.buildings.map(b => [b.id, b])), list = json(B.data[H.at.list]);
  for (const b of list) { if (b.b.same) { const c = map.get(b.b.id); b.b.ring = c.ring; b.b.holes = c.holes; delete b.b.same; } for (const w of b.walls) w.B = b; } await rest();
  const details = new Details(ctx); details.lamps = H.lamps; await long(details.make()); await rest(); await long(noiseSteps()); await rest();
  const signs = new Signs(true); let n = 0;
  for (const [k, ...a] of json(B.data[H.at.signs])) { // the calls of plan() in their order; the place of a street name depends on its measured width
    if (!(++n % 16)) await rest(); if (k !== 'street') { signs[k](...a); continue; } const [text, x, y, z, dx, dz, nx, nz, h] = a, e = signs.plate(text, false); if (e) signs.addPlate(text, false, x + dx * 0.15 * e.a, y, z + dz * 0.15 * e.a, dx, dz, nx, nz, h);
  }
  const sm = signs.mesh(ctx); sendOnce(sm.material.map); group.add(sm, details.group); await rest();
  const set = new HouseTiles(ctx, B, group, details, ctx.tiles.sets.find(s => s.un).un), stats = { ...H.stats, signs: signs.count, signKinds: signs.kinds, signsDropped: signs.full ?? 0, signRows: signs.y / signs.H, tiles: set.items.length, card: set.card }; free(B.data[0].buffer); B = null; ctx.tiles.add(set);
  const dir = new THREE.Vector3(), at = new THREE.Vector3(1e9, 0, 0), up = group.updateMatrixWorld.bind(group);
  group.updateMatrixWorld = force => { const c = ctx.camera; dir.set(0, 0, -1).applyQuaternion(c.quaternion); details.refresh(c.position, dir); if (at.distanceToSquared(c.position) > 1) { at.copy(c.position); set.trims(); } up(force); };
  const posts = softPosts(ctx, stats.posts, group); await scansReady(); ctx.scene.add(group); stats.ms = { all: Math.round(performance.now() - t0) };
  return { group, stats, details, list, set, wallLamps: details.lamps, update(dt) { posts(dt); sm.material.emissiveIntensity = ctx.shared.uNight.value * 0.5; details.globe.emissiveIntensity = ctx.shared.uNight.value * 1.6; } };
}
