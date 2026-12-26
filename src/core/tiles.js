// The city in pieces that come and go with the car (phones; the PC levels still load everything). Contract for the sets: docs/TILES.md.
//  * Tiles: which pieces are wanted, in which order, how many at once, how much goes to the card per picture. It knows nothing about streets or houses: a set (world/streets/stream.js) brings, puts and drops its own pieces.
//  * What is missing is never a hole: the set shows its coarse stand-in until the piece is there. A piece that fails is asked for again, later and later, for ever.
//  * After a jump (start of a race, replay, teleport) gap() is true until the road ahead is there: main.js holds the time of the game meanwhile and draws nothing.
//  * Memory: the numbers of a piece live in JavaScript only between its arrival and the last of its uploads. Space and Room are the fixed places on the card: they are made once and never grow.
import * as THREE from 'three';
const FAR_JUMP = 80, PATIENCE = 6000;
export const FULL = new Error('no room on the card');

export class Tiles {
  /** reach: { load, drop, ahead } in metres */
  constructor(ctx, reach) { Object.assign(this, { ctx, reach, sets: [], jobs: [], fly: 0, wait: 0, at: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(0, 0, -1), v: new THREE.Vector3(), mid: [0, 0], jumped: 0, pts: [], on: [], n: { up: 0, page: 0, peak: 0, fail: 0, dropped: 0, late: 0, full: 0 } }); globalThis.addEventListener?.('online', () => { for (const s of this.sets) for (const t of s.items) t.after = 0; this.wait = 0; }); ctx.events?.on('respawn', () => this.jump()); ctx.events?.on('race', e => { if (/^(restart|count|putback)$/.test(e?.phase) && !(e.phase === 'count' && ctx.mods.arcade?.session?.t > 0.1)) this.jump(); }); }
  /** the car was put somewhere: from now on gap() looks whether the pieces are there, however short the way was */
  jump() { this.jumped = performance.now(); this.wait = 0; }
  /** set: { name, items: [{ x0, z0, x1, z1 }], fetch(t) -> Promise(data), bytes(data), put(t, data) -> generator that yields the bytes it has sent, ready(t), drop(t) } */
  add(set) { for (const t of set.items) Object.assign(t, { set, state: 0, tries: 0, after: 0, d: 1e9, gone: false }); this.sets.push(set); this.wait = 0; }
  static off(t, x, z) { return Math.hypot(Math.max(t.x0 - x, 0, x - t.x1), Math.max(t.z0 - z, 0, z - t.z1)); }
  /** the road ahead, one point every 50 m: the course of a circuit, else straight on */
  _way(c) {
    const L = this.pts, S = this.ctx.mods.arcade?.session, B = S?.B; L.length = 0;
    if (B?.p && S.hint >= 0 && this.ctx.state.started) { const k = Math.max(1, Math.round(50 / B.step)); for (let m = 0; m <= 6; m++) { const i = S.hint + m * k, j = (B.loop ? i % B.n : Math.min(i, B.n - 1)) * 3; L.push([B.p[j], B.p[j + 2]]); } if (Math.hypot(L[0][0] - c.x, L[0][1] - c.z) < 150) return L; L.length = 0; } // the camera of a replay or of the menu can be elsewhere
    for (let m = 0; m <= 6; m++) L.push([c.x + this.dir.x * 50 * m, c.z + this.dir.z * 50 * m]); return L;
  }
  /** pieces that are still missing around the camera and on the next 300 m */
  missing() { const c = this.ctx.camera.position, W = this._way(c); let n = 0; for (const s of this.sets) for (const t of s.items) if (t.state < 3 && (Tiles.off(t, c.x, c.z) < 120 || W.some(p => Tiles.off(t, p[0], p[1]) < 45)) && Tiles.off(t, this.mid[0], this.mid[1]) <= this.reach.load) n++; return n; }
  /** a jump whose road is not there yet. It ends by itself: after a while the drive goes on over the coarse city */
  gap() { if (!this.jumped) return false; if (!this.missing()) { this.jumped = 0; return false; } if (performance.now() - this.jumped > PATIENCE) { this.n.late++; console.warn(`[tiles] ${this.missing()} pieces of the road are late, the drive goes on without them`); this.jumped = 0; return false; } return true; }
  /** once per picture, or from a timer while the city is being built. hurry: somebody waits */
  update(dt, hurry = false) {
    const c = this.ctx.camera.position; if (!Number.isFinite(c.x + c.z)) return; const mx = c.x - this.at.x, mz = c.z - this.at.z;
    if (Math.hypot(mx, mz) > FAR_JUMP) { this.jumped = performance.now(); this.wait = 0; this.v.set(0, 0, 0); } else if (dt > 0) { const k = Math.min(1, dt * 3); this.v.x += (mx / dt - this.v.x) * k; this.v.z += (mz / dt - this.v.z) * k; } this.at.copy(c);
    { const l = Math.hypot(this.v.x, this.v.z); if (l > 4 && this.ctx.state.started) this.dir.set(this.v.x / l, 0, this.v.z / l); else { const e = this.ctx.camera.matrixWorld.elements, L = Math.hypot(e[8], e[10]); if (L > 1e-3) this.dir.set(-e[8] / L, 0, -e[10] / L); } }
    hurry ||= !!this.jumped; if ((this.wait -= Math.max(dt, 0.004)) <= 0) { this.wait = 0.15; this._plan(c, hurry); if (this.jumped && !this.missing()) this.jumped = 0; } this._send(hurry);
  }
  _plan(c, hurry) {
    const { load, drop, ahead } = this.reach, now = performance.now(), x = this.mid[0] = c.x + this.dir.x * ahead, z = this.mid[1] = c.z + this.dir.z * ahead, want = [], W = this._way(c);
    for (const s of this.sets) for (const t of s.items) {
      const d = t.d = Tiles.off(t, x, z); if (d > drop) { if (t.state === 3) this._drop(t); else if (t.state) t.gone = true; continue; } t.gone = false;
      if (t.state || d > load || now < t.after) continue; let p = Tiles.off(t, c.x, c.z) + 60; for (let i = 0; i < W.length; i++) p = Math.min(p, Tiles.off(t, W[i][0], W[i][1]) + i * 18); t.p = p + (s.later ?? 0) + (t.later ?? 0); want.push(t);
    }
    if (!want.length) return; want.sort((a, b) => a.p - b.p); const max = hurry ? 8 : 3; for (const t of want) { if (this.fly + this.jobs.length >= max) break; this._load(t); }
  }
  async _load(t) {
    t.state = 1; this.fly++; try { const data = await t.set.fetch(t); if (t.gone) { t.state = 0; t.set.drop(t); return; } const b = t.set.bytes(data); this.n.page += b; this.n.peak = Math.max(this.n.peak, this.n.page); t.state = 2; this.jobs.push({ t, b, g: t.set.put(t, data) }); }
    catch (e) { t.state = 0; t.set.drop(t); this._again(t, e); } finally { this.fly--; this.wait = 0; }
  }
  _again(t, e) { const w = Math.min(30000, 500 * 2 ** Math.min(6, t.tries++)); t.after = performance.now() + w; this.n.fail++; console.warn(`[tiles] ${t.set.name} ${t.name ?? ''}: ${e.message}. Again in ${Math.round(w / 100) / 10} s`); }
  /** a little per picture, so that a frame never carries a whole tile */
  _send(hurry) {
    let left = hurry ? 3e6 : 2.5e5; const end = performance.now() + (hurry ? 12 : 1.5);
    while (this.jobs.length && left > 0 && performance.now() < end) {
      const J = this.jobs[0], t = J.t; let r; try { if (t.gone) { J.g.return?.(); r = { done: true }; } else r = J.g.next(); } catch (e) { this.jobs.shift(); this.n.page -= J.b; t.state = 0; t.set.drop(t); if (e === FULL) { this.n.full++; t.after = performance.now() + 700; this._make(); } else this._again(t, e); continue; }
      if (!r.done) { left -= r.value; this.n.up += r.value; continue; } this.jobs.shift(); this.n.page -= J.b; if (t.gone) { t.state = 0; t.set.drop(t); continue; } t.state = 3; t.tries = 0; t.set.ready?.(t); for (const f of this.on) f(t, J.b);
    }
  }
  _drop(t) { t.state = 0; t.set.drop(t); this.n.dropped++; }
  /** no room: the farthest piece that is not needed goes */
  _make() { let far = null; for (const s of this.sets) for (const t of s.items) if (t.state === 3 && t.d > this.reach.load && t.d > (far?.d ?? 0)) far = t; if (far) this._drop(far); }
  get stats() { const by = {}; let there = 0; for (const s of this.sets) { const q = by[s.name] = { there: s.items.filter(t => t.state === 3).length, of: s.items.length, card: s.card ?? 0, used: s.used ?? 0, files: s.files ?? 0, wire: s.wire ?? 0 }; there += q.there; } return { there, coming: this.fly, sending: this.jobs.length, ...this.n, by }; }
}

/** numbers 0..size in runs: take(n) gives the start of the smallest hole that fits or -1, give(at, n) puts it back */
export class Space {
  constructor(size) { this.size = this.left = size; this.holes = [[0, size]]; }
  take(n) { let b = -1; const H = this.holes; for (let i = 0; i < H.length; i++) if (H[i][1] >= n && (b < 0 || H[i][1] < H[b][1])) b = i; if (b < 0) return -1; const h = H[b], at = h[0]; if (h[1] === n) H.splice(b, 1); else { h[0] += n; h[1] -= n; } this.left -= n; return at; }
  give(at, n) { const H = this.holes; let i = 0; while (i < H.length && H[i][0] < at) i++; H.splice(i, 0, [at, n]); this.left += n; const a = H[i], q = H[i + 1], p = H[i - 1]; if (q && a[0] + a[1] === q[0]) { a[1] += q[1]; H.splice(i + 1, 1); } if (p && p[0] + p[1] === a[0]) { p[1] += a[1]; H.splice(i, 1); } }
}

/** a buffer that lives on the card only; three.js draws from it like from any other. array: three asks for its element size and warm.js for its length */
export function cardBuffer(gl, { bytes = 0, data = null, type, size, each, normalized = false, index = false }) {
  const T = index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER, b = gl.createBuffer(), vao = index ? gl.getParameter(gl.VERTEX_ARRAY_BINDING) : null; if (index) gl.bindVertexArray(null); /* the index buffer belongs to the bound vertex array: not to a foreign one */ gl.bindBuffer(T, b); gl.bufferData(T, data ?? bytes, data ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW); gl.bindBuffer(T, null); if (index) gl.bindVertexArray(vao);
  const n = data ? data.byteLength : bytes, a = new THREE.GLBufferAttribute(b, type, size, each, n / each / size, normalized); a.array = { BYTES_PER_ELEMENT: each, byteLength: 0, length: 0 }; a.bytes = n; return a;
}
/** writes n elements of a (from the element k on) to byte `to` of a big buffer that may be in use. Not by bufferSubData: WebKit on Apple's chips then makes a new buffer of the full size and copies the rest over.
 * A small buffer takes the data and the card copies it into place. Indices need a helper of their own: WebGL keeps index buffers apart from all others */
const helpers = new WeakMap();
function send(gl, buffer, to, a, k, n, index = false) {
  let h = helpers.get(gl); if (!h) helpers.set(gl, h = [false, true].map(index => cardBuffer(gl, { bytes: 4, size: 1, each: 4, index }).buffer));
  gl.bindBuffer(gl.COPY_READ_BUFFER, h[+index]); gl.bufferData(gl.COPY_READ_BUFFER, a, gl.STREAM_DRAW, k, n); gl.bindBuffer(gl.COPY_WRITE_BUFFER, buffer); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, to, n * a.BYTES_PER_ELEMENT); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
}
/** One place on the card for the vertices and indices of many pieces. form: { name: [gl type name, size, bytes each, normalized, key in the data] } */
export class Room {
  constructor(gl, nv, ni, form) {
    this.gl = gl; this.V = new Space(nv); this.I = new Space(ni); this.form = form; const g = this.geometry = new THREE.BufferGeometry(); this.at = {}; let sum = ni * 4;
    for (const [n, [type, size, each, norm]] of Object.entries(form)) { const a = this.at[n] = cardBuffer(gl, { bytes: nv * size * each, type: gl[type], size, each, normalized: norm }); g.setAttribute(n, a); sum += a.bytes; } this.ix = cardBuffer(gl, { bytes: ni * 4, type: gl.UNSIGNED_INT, size: 1, each: 4, index: true }); g.setIndex(this.ix); this.bytes = sum; this.stride = Object.values(form).reduce((s, [, k, e]) => s + k * e, 0);
    g.ujDrawn = true; /* nothing to send for core/warm.js */ g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4000); g.boundingBox = new THREE.Box3(new THREE.Vector3(-4000, -4000, -4000), new THREE.Vector3(4000, 4000, 4000));
  }
  /** -> { v, nv, i, ni } or throws FULL */
  take(nv, ni) { const v = this.V.take(nv); if (v < 0) throw FULL; const i = this.I.take(ni); if (i < 0) { this.V.give(v, nv); throw FULL; } return { v, nv, i, ni }; }
  give(r) { this.V.give(r.v, r.nv); this.I.give(r.i, r.ni); }
  get used() { return (this.V.size - this.V.left) * this.stride + (this.I.size - this.I.left) * 4; }
  /** sends q (arrays by the keys of form, and I) to its place; yields the bytes of each step */
  *write(r, q, step = 131072) {
    const gl = this.gl, I = q.I; for (let k = 0; k < I.length; k++) I[k] += r.v; yield I.length >> 2;
    for (const [n, [, size, each, , key]] of Object.entries(this.form)) { const a = q[key], b = size * each, m = Math.max(1, Math.floor(step / b)); for (let v = 0; v < r.nv; v += m) { const c = Math.min(m, r.nv - v); send(gl, this.at[n].buffer, (r.v + v) * b, a, v * size, c * size); yield c * b; } }
    for (let k = 0; k < r.ni; k += step >> 2) { const c = Math.min(step >> 2, r.ni - k); send(gl, this.ix.buffer, (r.i + k) * 4, I, k, c, true); yield c * 4; }
  }
}
/** A BatchedMesh of three 0.187 whose geometry lies in a Room: parts are entered and taken out by hand, nothing is copied. Several of them may share one Room */
export class RoomMesh extends THREE.BatchedMesh {
  constructor(room, parts, material) { super(parts, 1, 1, material); this.geometry.dispose(); this.geometry = room.geometry; this._geometryInitialized = true; this.boundingSphere = room.geometry.boundingSphere.clone(); this.boundingBox = room.geometry.boundingBox.clone(); this.frustumCulled = false; this.matrixAutoUpdate = false; this.castShadow = false; }
  /** s: { v, n, s, m, min, max } inside the run r -> id for addInstance() */
  enter(r, s) {
    const box = new THREE.Box3(new THREE.Vector3(...s.min), new THREE.Vector3(...s.max)), i = { vertexStart: r.v + s.v, vertexCount: s.n, reservedVertexCount: s.n, indexStart: r.i + s.s, indexCount: s.m, reservedIndexCount: s.m, start: r.i + s.s, count: s.m, boundingBox: box, boundingSphere: box.getBoundingSphere(new THREE.Sphere()), active: true };
    if (this._availableGeometryIds.length) { const id = this._availableGeometryIds.shift(); this._geometryInfo[id] = i; return id; } this._geometryInfo.push(i); return this._geometryCount++;
  }
}
