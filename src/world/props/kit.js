// Shared toolbox for all props: geometry builder, instancing pools with distance/view culling, one shared material.
import * as THREE from 'three';
import { RUN } from '../../core/device.js'; import { sendOnce } from '../../core/free.js';
import { OFFSET } from '../../core/ground.js';
import { BASE } from '../../core/load.js';

export const CELL = 32, CR = CELL * 0.708;
/** Deterministic random generator so the city looks the same on every load. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Models face -z. Yaw that turns the model front towards (fx, fz). Local +x is then to the right of that direction. */
export const yawTo = (fx, fz) => Math.atan2(-fx, -fz);
export const tint = hex => hex;               // 0xRRGGBB packs exactly into a float32

/* ---------------------------------------------------------------- geometry builder */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler();
const cache = new Map(), memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
/** radius of the longest straight part of a turned profile, 0 if it is no slim post */
const slim = pts => { let L = 0, r = 0, a = 1e9, b = -1e9; for (let i = 0; i < pts.length; i++) { a = Math.min(a, pts[i][1]); b = Math.max(b, pts[i][1]); if (!i) continue; const l = Math.abs(pts[i][1] - pts[i - 1][1]); if (l > L) { L = l; r = (pts[i][0] + pts[i - 1][0]) / 2; } } return r > 0.002 && r < 0.09 && b - a > r * 7 && L > (b - a) * 0.4 ? r : 0; };
/**
 * Accumulates primitives into one BufferGeometry with: position, normal, uv, color, aMat (roughness, metalness, night glow, flag).
 * flag: 0 plain, 1 tinted per instance, 2 atlas face (uv offset per instance), 3 back of an atlas face, 4 waving cloth with uv offset.
 */
export class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.a = []; this.i = []; this.w = []; this.r = 0; this.s = { c: 0x888888, r: 0.6, m: 0, g: 0, f: 0 }; }
  mat(c, r = 0.6, m = 0, g = 0, f = 0) { this.s = { c, r, m, g, f }; return this; }
  add(geo, m4, uv = Geo.PLAIN) {
    const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, b = this.p.length / 3, s = this.s, nm = new THREE.Matrix3().getNormalMatrix(m4);
    _c.set(s.c);
    for (let k = 0; k < P.count; k++) {
      _p.fromBufferAttribute(P, k).applyMatrix4(m4); _n.fromBufferAttribute(N, k).applyMatrix3(nm).normalize();
      this.p.push(_p.x, _p.y, _p.z); this.n.push(_n.x, _n.y, _n.z);
      this.u.push(uv[0] + U.getX(k) * uv[2], uv[1] + U.getY(k) * uv[3]); this.c.push(_c.r, _c.g, _c.b); this.a.push(s.r, s.m, s.g, s.f); this.w.push(this.r);
    }
    const I = geo.index; if (I) for (let k = 0; k < I.count; k++) this.i.push(b + I.getX(k)); else for (let k = 0; k < P.count; k++) this.i.push(b + k);
    return this;
  }
  at(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) { return _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)); }
  /** centre x,z; y = bottom */
  box(x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) { return this.add(memo('box', () => new THREE.BoxGeometry(1, 1, 1)), this.at(x, y + h / 2, z, w, h, d, rx, ry, rz)); }
  cyl(x, y, z, r0, r1, h, seg = 8, open = false) { const t = r0 ? r1 / r0 : 0; this.r = r0 < 0.09 && r1 > 0.002 && h > r0 * 7 ? Math.min(r0, r1) : 0; this.add(memo(`c${t.toFixed(3)}_${seg}_${open}`, () => new THREE.CylinderGeometry(t, 1, 1, seg, 1, open)), this.at(x, y + h / 2, z, r0, h, r0)); this.r = 0; return this; }
  /** cylinder between two points */
  rod(a, b, r0, r1 = r0, seg = 6) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(), t = r1 / r0;
    _q.setFromUnitVectors(UP, d.normalize()); _m.compose(_p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(r0, L, r0));
    this.r = r0 < 0.17 ? Math.max(0.002, Math.min(r0, r1)) : 0; this.add(memo(`r${t.toFixed(3)}_${seg}`, () => new THREE.CylinderGeometry(t, 1, 1, seg, 1, true)), _m); this.r = 0; return this;
  }
  path(pts, r0, r1 = r0, seg = 6) { for (let k = 1; k < pts.length; k++) this.rod(pts[k - 1], pts[k], r0 + (r1 - r0) * (k - 1) / (pts.length - 1), r0 + (r1 - r0) * k / (pts.length - 1), seg); return this; }
  ball(x, y, z, r, seg = 8, sy = 1) { return this.add(memo(`s${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(4, seg * 0.6 | 0))), this.at(x, y, z, r, r * sy, r)); }
  /** a slim turned post carries its radius too, from medium up (phones: no new attribute) */
  lathe(pts, seg = 10, x = 0, y = 0, z = 0) { this.r = RUN.name === 'low' || RUN.lite ? 0 : slim(pts); this.add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), this.at(x, y, z)); this.r = 0; return this; }
  /** Flat picture facing -z. uv = [u, v, w, h] rectangle in the atlas (v grows downwards), readable from the front. */
  face(x, y, z, w, h, uv, ry = 0, rx = 0) { return this.add(memo('face', () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0.5, 0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 2, 1, 0, 3, 2]); return g; }), this.at(x, y, z, w, h, 1, rx, ry, 0), uv); }
  /** the same picture's back side (silhouette from the atlas alpha, plain grey) */
  back(x, y, z, w, h, uv) { return this.face(x, y, z, w, h, [uv[0] + uv[2], uv[1], -uv[2], uv[3]], Math.PI); }
  /** arbitrary triangles / quads with flat normals: list of polygons [[x,y,z],...] (counter-clockwise from outside) */
  poly(list) {
    _c.set(this.s.c); const s = this.s;
    for (const q of list) {
      const b = this.p.length / 3, A = q[0], B = q[1], C = q[2]; _n.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).cross(_p.set(C[0] - A[0], C[1] - A[1], C[2] - A[2])).normalize();
      q.forEach((v, k) => { this.p.push(...v); this.n.push(_n.x, _n.y, _n.z); this.u.push(Geo.PLAIN[0] + Geo.PLAIN[2] * (k === 1 || k === 2 ? 0.7 : 0.3), Geo.PLAIN[1] + Geo.PLAIN[3] * (k > 1 ? 0.7 : 0.4)); this.c.push(_c.r, _c.g, _c.b); this.a.push(s.r, s.m, s.g, s.f); this.w.push(0); });
      for (let k = 2; k < q.length; k++) this.i.push(b, b + k - 1, b + k);
    }
    return this;
  }
  /** append another Geo, moved and turned */
  put(g, x = 0, y = 0, z = 0, ry = 0, sc = 1) {
    const b = this.p.length / 3, c = Math.cos(ry), s = Math.sin(ry);
    for (let k = 0; k < g.p.length; k += 3) { const X = g.p[k] * sc, Z = g.p[k + 2] * sc; this.p.push(X * c + Z * s + x, g.p[k + 1] * sc + y, -X * s + Z * c + z); this.n.push(g.n[k] * c + g.n[k + 2] * s, g.n[k + 1], -g.n[k] * s + g.n[k + 2] * c); }
    for (const k of ['u', 'c', 'a', 'w']) for (const v of g[k]) this[k].push(v); for (const v of g.i) this.i.push(v + b); return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.u, 2)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('aMat', F(this.a, 4)); if (this.w.length * 3 === this.p.length && this.w.some(v => v > 0)) g.setAttribute('thin', F(this.w, 1)); g.setIndex(this.i); return g;
  }
}
Geo.PLAIN = [0, 0, 0.01, 0.01];

/* ---------------------------------------------------------------- long work in pieces */
/** Runs a generator to its end. While the menu waits (ctx.slice, see core/slice.js) the thread is given back between the pieces; without it everything runs in one go, in the same order.
 *  plain: white patch for the models built inside; it is only set while a piece runs, so nobody else ever sees it. */
export async function sliced(ctx, gen, plain = null) { for (;;) { const old = Geo.PLAIN; if (plain) Geo.PLAIN = plain; let r; try { r = gen.next(); } finally { Geo.PLAIN = old; } if (r.done) return r.value; if (ctx.slice?.due) await ctx.slice.rest(); } }
/** forEach with a pause after every item, for use with yield* */
export function* each(list, f) { for (let i = 0; i < list.length; i++) { f(list[i], i, list); yield 0; } }

/* ---------------------------------------------------------------- shared material */
const UNPACK = 'vec3 unpackTint(float t){ vec3 c = vec3(floor(t/65536.), floor(mod(t,65536.)/256.), mod(t,256.))/255.; return pow(c, vec3(2.2)); }\n';
export function paintMaterial(ctx, map, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.5, roughness: 1, metalness: 0, envMapIntensity: 1, ...opts });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uTime: ctx.shared.uTime, uNight: ctx.shared.uNight, uWet: ctx.shared.uWet });
    s.uniforms.uHalfPx = HALFH; s.vertexShader = 'attribute vec4 aMat; attribute vec4 aux; attribute float thin; varying vec4 vMat; uniform float uTime, uHalfPx;\n' + UNPACK + s.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMat = aMat; if (aux.w > 50.) vMat.z = 0.; if (aMat.w > 1.5) vMapUv += aux.xy;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n if (aMat.w > .5 && aMat.w < 1.5) vColor.rgb *= unpackTint(aux.z);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #if defined(USE_INSTANCING) && !defined(UJ_THIN)
        if (thin > 0.) { float tz = -(modelViewMatrix * instanceMatrix * vec4(transformed, 1.)).z, tw = .6 * tz / (projectionMatrix[1][1] * uHalfPx); transformed += normal * max(0., tw - thin); if (aMat.z <= 0. && tw > thin) vColor.rgb = mix(vColor.rgb, vec3(.25, .24, .22), min(.6, 1. - thin / tw)); } // thin rods never get narrower than 1.2 pixels, so they do not break into dots; what they are too wide goes into their paint: it fades to about what houses and road reflect, by 60 % at most. Nothing that glows
        #endif
        if (aMat.w > 3.5) { float k = clamp(-position.x * .8, 0., 1.6), t = uTime * 5.2 + aux.w; transformed.z += (sin(position.x * 4.2 + t) * .13 + sin(position.x * 2.1 + t * .63 + position.y) * .1) * k; transformed.y += sin(position.x * 2. + t * .7) * .04 * k - k * k * .05; }
        if (aux.w < -.5) { float t = uTime + aux.w * 7.; float a = sin(t * .9) * .022, b = sin(t * .7 + 1.7) * .009; transformed.xy = vec2(transformed.x * cos(a) - transformed.y * sin(a), transformed.x * sin(a) + transformed.y * cos(a)); transformed.y += transformed.z * b + sin(t * .8 + 2.) * .06; }`);
    s.fragmentShader = 'varying vec4 vMat; uniform float uNight, uWet;\n' + s.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n if (vMat.w > 2.5 && vMat.w < 3.5) diffuseColor.rgb = vec3(.42);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMat.x * (1. - .45 * uWet), .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vMat.z * uNight;');
  };
  m.customProgramCacheKey = () => 'uj-paint'; return m;
}
export { UNPACK };
/** half the drawing buffer height in pixels, set once per frame by props.js */
export const HALFH = { value: 360 };
/** GLSL: grows a thin rod to at least 0.7 pixel; vThin = how much of that pixel it really covers */
export const THIN = { pars: 'attribute float thin; varying float vThin; uniform float uHalfH;\n', vertex: ' vThin = 1.; if (thin > 0.) { vec4 tq = modelViewMatrix * instanceMatrix * vec4(transformed, 1.); float tw = .7 * -tq.z / (projectionMatrix[1][1] * uHalfH); vThin = clamp(thin / max(tw, 1e-5), 0., 1.); transformed += normal * max(0., tw - thin); }\n' };

/** A picture that was just drawn. Phones send it to the card at once and give its canvas back, so that never more than one of the big canvases is there (all together 60 MB); elsewhere it waits for its turn as before. Call it when the texture is complete: it is not sent again */
export function sent(ctx, t) { if (RUN.small && !globalThis.__dump) { /* a recording needs the pictures at the end */ sendOnce(t); ctx.renderer.initTexture(t); } return t; }

/* ---------------------------------------------------------------- instancing pools */
const dst = { x: 0, z: 0 };
/** View description shared by all pools during one refill. */
export const view = { x: 0, y: 0, z: 0, fx: 0, fz: -1, cos: 0, sin: 1, half: 1, all: false };
/** nothing further away than this can reach the shadow map, so its shadow pass is skipped */
export const shadow = { range: 200 };
export function setView(cam) {
  const e = cam.matrixWorld.elements; view.x = e[12]; view.y = e[13]; view.z = e[14];
  const fx = -e[8], fz = -e[10], l = Math.hypot(fx, fz); view.all = l < 0.55; view.fx = l ? fx / l : 0; view.fz = l ? fz / l : -1;
  const hv = Math.tan(cam.fov * Math.PI / 360); view.half = Math.atan(hv * cam.aspect) + 0.33; // margin so a refill is only needed every ~12 degrees
  if (hv * cam.aspect > 4 || view.half > 1.5) view.all = true; view.cos = Math.cos(view.half); view.sin = Math.sin(view.half);
}
/** Is the cell centred at (x,z) inside the view wedge (or close enough for mirrors and shadows)? */
export function cellSeen(x, z, d, near) {
  if (view.all || d < near + CR) return true;
  const dx = x - view.x, dz = z - view.z, a = Math.acos(Math.max(-1, Math.min(1, (dx * view.fx + dz * view.fz) / d)));
  return a < view.half + Math.asin(Math.min(1, CR / d));
}
void dst;
/** how far (metres) a point at (dx,dz) from the camera lies outside the view wedge; negative = inside */
const outside = (dx, dz) => { const a = dx * view.fx + dz * view.fz, b = dz * view.fx - dx * view.fz; return (b < 0 ? -b : b) * view.cos - a * view.sin; };
/** One prop type placed many times over the city. lods: [{geo, max, cast}] nearest first. Only what is near and in view is sent to the GPU. */
/** room for more copies in a pool that started small (phones). The old table leaves the card at once */
function grow(q, need) {
  if (q.cap >= q.full) return false; const c = Math.min(q.full, Math.max(need, q.cap * 2)), M = new THREE.InstancedBufferAttribute(new Float32Array(c * 16), 16), a = new THREE.InstancedBufferAttribute(new Float32Array(c * 4), 4); M.setUsage(THREE.DynamicDrawUsage); a.setUsage(THREE.DynamicDrawUsage);
  M.array.set(q.im.instanceMatrix.array); a.array.set(q.a.array); q.im.dispose(); q.pre?.dispose(); q.im.instanceMatrix = M; if (q.pre) q.pre.instanceMatrix = M; q.im.geometry.setAttribute('aux', a); q.a = a; q.cap = c; return true;
}
export class Pool {
  constructor(name, lods, material, { near = 45, cap = 1e9, bob = false, pre = null, size = 5 } = {}) { this.pad = size + 6; this.keep = /^(lamp|leaf)/.test(name); /* pad: own size + the way the camera may go before the next refill; keep: also seen in the driving mirrors */ this.pre = pre; this.name = name; this.lods = lods; this.material = material; this.near = near; this.cap = cap; this.items = []; this.meshes = []; this.dirty = true; this.range = lods.at(-1).max; void bob; }
  /** returns the instance id */
  add(x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx, u = 0, v = 0, t = 0xffffff, w = 0) { _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, yaw), _s.set(sx, sy, sz)); return this.addM(_m, u, v, t, w); }
  addM(m, u = 0, v = 0, t = 0xffffff, w = 0) { this.items.push({ m: Float32Array.from(m.elements), u, v, t, w }); return this.items.length - 1; }
  /** the finished numbers from a file (phones, ready.js) in the place of items: finalize() then only makes the meshes. Arrays of its own: things that fall write into mats and aux */
  take({ n, mats, aux, slot, cells }) { this.n = n; this.mats = mats; this.aux = aux; this.slot = slot; this.cells = cells; this.items = null; return this; }
  finalize(scene) { if (this.items) this._sort(); if (this.n) this._meshes(scene); }
  _sort() {
    const n = this.items.length; this.n = n; if (!n) return;
    const key = i => { const m = this.items[i].m; return Math.floor(m[12] / CELL) * 65536 + Math.floor(m[14] / CELL); };
    const ks = new Float64Array(n), order = new Uint32Array(n); for (let i = 0; i < n; i++) { ks[i] = key(i); order[i] = i; } order.sort((a, b) => ks[a] - ks[b]);
    this.mats = new Float32Array(n * 16); this.aux = new Float32Array(n * 4); this.slot = new Uint32Array(n); const cells = []; let last = null;
    order.forEach((id, i) => {
      const it = this.items[id]; this.mats.set(it.m, i * 16); this.aux[i * 4] = it.u; this.aux[i * 4 + 1] = it.v; this.aux[i * 4 + 2] = it.t; this.aux[i * 4 + 3] = it.w; this.slot[id] = i;
      if (ks[id] !== last) { last = ks[id]; cells.push((Math.floor(it.m[12] / CELL) + 0.5) * CELL, (Math.floor(it.m[14] / CELL) + 0.5) * CELL, i, i); } cells[cells.length - 1] = i + 1;
    });
    this.cells = Float32Array.from(cells); this.items = null;
  }
  _meshes(scene) {
    let min = 0; const n = this.n; for (const l of this.lods) {
      const full = Math.min(n, l.cap ?? this.cap), cap = RUN.small ? Math.min(full, 24) : full, im = new THREE.InstancedMesh(l.geo, this.material, cap); im.name = `props:${this.name}`;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); l.geo.setAttribute('aux', a);
      im.frustumCulled = false; im.castShadow = !!l.cast; im.receiveShadow = l.receive !== false; im.count = 0; im.visible = false; im.matrixAutoUpdate = false; scene.add(im);
      let pre = null; if (this.pre) { // depth-only twin drawn first: the expensive material then shades each pixel once. It also throws the shadow.
        pre = new THREE.InstancedMesh(l.geo, this.pre, 1); pre.instanceMatrix = im.instanceMatrix; pre.name = `${im.name}:z`; pre.userData.pre = true; pre.renderOrder = -6; pre.frustumCulled = false; pre.receiveShadow = false; pre.count = 0; pre.visible = false; pre.matrixAutoUpdate = false; im.castShadow = false; scene.add(pre);
      }
      this.meshes.push({ im, pre, a, min: l.min ?? min, max: l.max, cap, full, n: 0, cast: !!l.cast, close: 1e9 }); min = l.max;
    }
  }
  fill() {
    this.dirty = false; if (!this.n) return; const C = this.cells, M = this.meshes, mats = this.mats, aux = this.aux;
    for (const q of M) { q.n = 0; q.close = 1e9; }
    for (let k = 0; k < C.length; k += 4) {
      const dx = C[k] - view.x, dz = C[k + 1] - view.z, d = Math.sqrt(dx * dx + dz * dz); if (d - CR > this.range || !cellSeen(C[k], C[k + 1], d, this.near)) continue; const o0 = view.all || this.keep ? -1e9 : outside(dx, dz), whole = o0 < this.pad - CR;
      const s = C[k + 2], e = C[k + 3], lo = d - CR, hi = d + CR;
      for (let j = 0; j < M.length; j++) {
        const q = M[j]; if (hi < q.min || lo > q.max) continue; if (lo < q.close) q.close = lo; const R2 = q.cast ? 34 : this.pad; if (!whole && o0 > this.pad + CR && lo > R2) continue; // what lies beside or behind the camera is only kept for its shadow
        if (whole && lo >= q.min && hi <= q.max) { if (q.n + e - s > q.cap) grow(q, q.n + e - s); const c = Math.min(e - s, q.cap - q.n); if (c > 0) { q.im.instanceMatrix.array.set(mats.subarray(s * 16, (s + c) * 16), q.n * 16); q.a.array.set(aux.subarray(s * 4, (s + c) * 4), q.n * 4); q.n += c; } continue; }
        for (let i = s; i < e && (q.n < q.cap || grow(q, q.n + 1)); i++) {
          const o = i * 16, ax = mats[o + 12] - view.x, az = mats[o + 14] - view.z, r = Math.sqrt(ax * ax + az * az); if (r < q.min || r >= q.max || !whole && r > R2 && outside(ax, az) > this.pad) continue;
          const D = q.im.instanceMatrix.array, B = q.a.array, t = q.n * 16, w = q.n * 4; for (let c = 0; c < 16; c++) D[t + c] = mats[o + c]; for (let c = 0; c < 4; c++) B[w + c] = aux[i * 4 + c]; q.n++;
        }
      }
    }
    for (const q of M) {
      q.im.count = q.n; q.im.visible = q.n > 0; (q.pre ?? q.im).castShadow = q.cast && q.close < shadow.range; if (q.pre) { q.pre.count = q.n; q.pre.visible = q.n > 0; } if (!q.n) continue; const im = q.im.instanceMatrix;
      im.clearUpdateRanges(); im.addUpdateRange(0, q.n * 16); im.needsUpdate = true; q.a.clearUpdateRanges(); q.a.addUpdateRange(0, q.n * 4); q.a.needsUpdate = true;
    }
  }
  /** direct access for props that get knocked over */
  getM(id, out) { return out.fromArray(this.mats, this.slot[id] * 16); }
  setM(id, m) { m.toArray(this.mats, this.slot[id] * 16); this.dirty = true; }
  /** a lamp that lies on the ground does not shine */
  setDark(id, on) { const k = this.slot[id] * 4 + 3, W = this.dark ??= new Map(); if (on && !W.has(id)) { W.set(id, this.aux[k]); this.aux[k] = 100; } else if (!on && W.has(id)) { this.aux[k] = W.get(id); W.delete(id); } this.dirty = true; } // `items` is gone after finalize: the old value is kept here
}

/* ---------------------------------------------------------------- placing helpers */
/** The solid things of the other modules as they stood on 23 December 2026, 04:26 (public/data/solids.bin, made by tools/bake_solids.mjs, read at every quality).
 *  Furniture and trees are placed by random rows that skip occupied ground, so a new wall would shift poles in the whole city and break the ghosts and best times of the 20 circuits.
 *  The placer therefore sees only this list. Newer solids go into `placer.late`: things that stand in one are left out at the end (sites.js, flora/cover.js), nothing else moves.
 *  LIMIT: the rows also ask the ground for surface, height, decks and terraces, and the city for roads and houses. A change of streets.bin (surface), surface.bin, heights.bin or city.json can still
 *  shift them: after such a change compare a dump (node tools/bot.mjs dump) with the one before and run node tools/arcade_bot.mjs verify. New furniture gets fixed places in sites.js, after everything else. */
let FIXED = null;
export async function loadSolids() {
  try { const r = await fetch(`${BASE}data/solids.bin`); if (!r.ok) throw new Error(`status ${r.status}`); const b = await r.arrayBuffer(), h = new Uint32Array(b, 0, 4); if (h[0] !== 0x31444c53) throw new Error('wrong file');
    const v = new Float64Array(b, 16, h[1] * 4 + h[2] * 3), seg = v.subarray(0, h[1] * 4), cir = v.subarray(h[1] * 4, h[1] * 4 + h[2] * 3), cells = new Map(), put = (x, z, i) => { const k = Math.round(x) * 65536 + Math.round(z); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(i); };
    for (let i = 0; i < seg.length; i += 4) put((seg[i] + seg[i + 2]) / 2, (seg[i + 1] + seg[i + 3]) / 2, i); const n = seg.length; for (let i = 0; i < cir.length; i += 3) put(cir[i], cir[i + 1], n + i);
    /** is collider o in the list (2 cm, either direction)? */
    const has = o => { const x = o.t ? o.x : (o.ax + o.bx) / 2, z = o.t ? o.z : (o.az + o.bz) / 2, eq = (a, b) => Math.abs(a - b) < 0.02; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) for (const i of cells.get((Math.round(x) + a) * 65536 + Math.round(z) + c) ?? []) { if (o.t) { if (i >= n && eq(cir[i - n], x) && eq(cir[i - n + 1], z)) return true; } else if (i < n && (eq(seg[i], o.ax) && eq(seg[i + 1], o.az) && eq(seg[i + 2], o.bx) && eq(seg[i + 3], o.bz) || eq(seg[i], o.bx) && eq(seg[i + 1], o.bz) && eq(seg[i + 2], o.ax) && eq(seg[i + 3], o.az))) return true; } return false; };
    // third block (float32): walls right beside houses that stood then. The placer never needed them (nothing is placed there), they only tell old walls from new ones
    const w = new Float32Array(b, 16 + v.byteLength, h[3] * 4), at = new Map(); for (let i = 0; i < w.length; i += 4) { const k = Math.round((w[i] + w[i + 2]) / 2) * 65536 + Math.round((w[i + 1] + w[i + 3]) / 2); let l = at.get(k); if (!l) at.set(k, l = []); l.push(i); }
    const stood = o => { const x = Math.round((o.ax + o.bx) / 2), z = Math.round((o.az + o.bz) / 2), eq = (i, a, c, d, e) => Math.abs(w[i] - a) < 0.02 && Math.abs(w[i + 1] - c) < 0.02 && Math.abs(w[i + 2] - d) < 0.02 && Math.abs(w[i + 3] - e) < 0.02; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) for (const i of at.get((x + a) * 65536 + z + c) ?? []) if (eq(i, o.ax, o.az, o.bx, o.bz) || eq(i, o.bx, o.bz, o.ax, o.az)) return true; return false; };
    FIXED = { seg, cir, has, stood: w.length ? stood : null };
  } catch (e) { FIXED = null; console.error('[props] solids.bin: furniture is placed around what stands there now', e); }
}
export class Placer {
  constructor(ctx) { this.ctx = ctx; this.g = ctx.ground; this.grid = new Map(); }
  static async make(ctx) { const P = new Placer(ctx); await sliced(ctx, P._edges()); await sliced(ctx, P._seed()); return P; }
  /** every road segment of the map, all layers, tunnels and passages included: the surface labels do not know roads that run below or inside something */
  * _edges() {
    const G = this.segs = new Map(); yield* each(this.ctx.city.edges, (e, id) => { const R = e.w / 2 + 4; for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k], s = [a[0], a[1], a[2], b[0], b[1], b[2], e.w / 2, id]; for (let i = Math.floor((Math.min(a[0], b[0]) - R) / 16); i <= Math.floor((Math.max(a[0], b[0]) + R) / 16); i++) for (let j = Math.floor((Math.min(a[2], b[2]) - R) / 16); j <= Math.floor((Math.max(a[2], b[2]) + R) / 16); j++) { const c = i * 65536 + j; let l = G.get(c); if (!l) G.set(c, l = []); l.push(s); } } });
  }
  /** id of a road whose driving space (half width + pad, from the road surface up to `head` m) contains a thing at (x,z) reaching from y0 to y1; -1 when free */
  roadAt(x, z, y0, y1, pad = 0.6, head = 4.2) {
    const l = this.segs.get(Math.floor(x / 16) * 65536 + Math.floor(z / 16)); if (l) for (let i = 0; i < l.length; i++) { const s = l[i], dx = s[3] - s[0], dz = s[5] - s[2], L = dx * dx + dz * dz || 1e-9, t = Math.min(1, Math.max(0, ((x - s[0]) * dx + (z - s[2]) * dz) / L)), w = s[6] + pad, X = x - s[0] - dx * t, Z = z - s[2] - dz * t; if (X * X + Z * Z >= w * w) continue; const y = s[1] + (s[4] - s[1]) * t; if (y0 < y + head && y1 > y + 0.3) return s[7]; } return -1;
  }
  /** free-standing things other modules already built (fountains, monuments, fences, moored ships) block our spots too */
  * _seed() {
    const g = this.g, seen = this.foreign = new Set(), late = this.late = new Set(), F = FIXED, wall = (x, z) => g.surfaceAt(x, z) === null && !g.isWater(x, z); this.seeded = 0;
    for (const l of this.ctx.colliders.grid.values()) { yield 1; for (const o of l) {
      if (seen.has(o)) continue; seen.add(o); if (o.t === 1) { if (F) { if (!F.has(o)) late.add(o); continue; } this.occupy(o.x, o.z, o.r); this.seeded++; continue; }
      const mx = (o.ax + o.bx) / 2, mz = (o.az + o.bz) / 2; if (wall(mx, mz) || wall(mx + 0.8, mz) || wall(mx - 0.8, mz) || wall(mx, mz + 0.8) || wall(mx, mz - 0.8)) { if (F?.stood && (o.kind === 'wall' || o.kind === 'barrier') && !F.has(o) && !F.stood(o)) late.add(o); continue; }
      if (F) { if (!F.has(o)) late.add(o); continue; } this._line(o.ax, o.az, o.bx, o.bz); this.seeded++;
    } }
    if (F) { for (let i = 0; i < F.seg.length; i += 4) { if (!(i & 255)) yield 2; this._line(F.seg[i], F.seg[i + 1], F.seg[i + 2], F.seg[i + 3]); } for (let i = 0; i < F.cir.length; i += 3) this.occupy(F.cir[i], F.cir[i + 1], F.cir[i + 2]); this.seeded = F.seg.length / 4 + F.cir.length / 3; }
  }
  _line(ax, az, bx, bz) { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.2)); for (let k = 0; k <= n; k++) this.occupy(ax + (bx - ax) * k / n, az + (bz - az) * k / n, 0.15); }
  surf(x, z) { return this.g.surfaceAt(x, z); }
  y(x, z) { const s = this.g.surfaceAt(x, z); return this.g.heightAt(x, z) + (OFFSET[s] ?? 0) + (s === 'paved' ? this.lift(x, z) : (s === 'sidewalk' || s === 'pedestrian') && this.g.kerbDrop ? -this.g.kerbDrop(x, z) : 0); }
  /** steep yards are terraced by the streets module: height of the shelf above the terrain */
  lift(x, z) { const f = this.ctx.mods.streets?.terraceLift, g = this.g; if (!f || Math.max(Math.abs(g.heightAt(x + 3, z) - g.heightAt(x - 3, z)), Math.abs(g.heightAt(x, z + 3) - g.heightAt(x, z - 3))) < 0.6) return 0; return f(x, z) ?? 0; }
  /** every sample on a ring of radius r (and the centre) has one of the allowed surfaces */
  /** inside corners that a car takes over the kerb line at speed: [x, z, radius], nothing solid goes there */
  cuts = [[-308.8, -53.6, 3.8], [-310.3, -46.7, 2.6]];
  clear(x, z, r, ok) { if (!ok.includes(this.surf(x, z)) || this.cuts.some(c => Math.hypot(c[0] - x, c[1] - z) < c[2])) return false; const y = this.g.heightAt(x, z); if (this.roadAt(x, z, y, y + 5, 0.62) >= 0) return false; for (let k = 0; k < 8; k++) if (!ok.includes(this.surf(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r))) return false; return true; }
  deck(x, z) { if (!this.g.deckGrid.has(Math.floor(x / 32) * 4096 + Math.floor(z / 32))) return false; const o = this.g.sample(x, z, 1e9, this._o ??= {}); return o.deck; }
  near(x, z, r) { const i = Math.floor(x / 8), j = Math.floor(z / 8), n = Math.ceil((r + 3) / 8); for (let a = i - n; a <= i + n; a++) for (let b = j - n; b <= j + n; b++) { const l = this.grid.get(a * 65536 + b); if (l) for (let k = 0; k < l.length; k += 3) { const u = l[k] - x, v = l[k + 1] - z, q = r + l[k + 2]; if (u * u + v * v <= q * q * 1.000001 && Math.hypot(u, v) < q) return true; } } return false; }
  occupy(x, z, r) { const k = Math.floor(x / 8) * 65536 + Math.floor(z / 8); let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(x, z, Math.min(r, 3)); }
  /** claim a spot of radius r if nothing else stands there */
  take(x, z, r) { if (this.near(x, z, r)) return false; this.occupy(x, z, r); return true; }
}
/** Point, unit direction and right-hand normal at distance s along an edge. */
export function along(e, s, o = {}) {
  const c = e.cum; let k = 1; while (k < c.length - 1 && c[k] < s) k++;
  const a = e.pts[k - 1], b = e.pts[k], L = c[k] - c[k - 1] || 1e-6, t = Math.min(1, Math.max(0, (s - c[k - 1]) / L)), dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L;
  o.x = a[0] + (b[0] - a[0]) * t; o.y = a[1] + (b[1] - a[1]) * t; o.z = a[2] + (b[2] - a[2]) * t; o.dx = dx; o.dz = dz; o.rx = -dz; o.rz = dx; return o;
}
