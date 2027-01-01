// Observations made by eye at single places of the region: how many storeys a
// house has, the colour of its render, garden walls, fences, poles and trees.
// Plain facts and simple shapes only. No photograph or captured pixel is used.
// tools/expansion/observed.py checks and merges the notes into observed.bin.
import * as THREE from 'three';
import { sunThrough } from './flora.js';
import * as model from './model.js';
import { once, picture } from './share.js';
import { pack } from './pack.js';
import { free, sendOnce } from '../../core/free.js';

const TILE = 384, TAU = Math.PI * 2;
const tileOf = (x, z) => Math.floor(x / TILE) + ',' + Math.floor(z / TILE);
const rgb = hex => new THREE.Color(hex).toArray();
// Sunlit film response strengthens colour. Large painted faces start calmer.
const paint = hex => { const c = rgb(hex), l = .3*c[0]+.59*c[1]+.11*c[2]; return c.map(v => v+(l-v)*.24); };
const ROOF = { flat: 0, hip: 1, metal: 2, gable: 3 };
const KIND = { house: 0, old: 1, block: 2, tower: 3, hall: 4, garage: 5, church: 6, shop: 7 };
export const SPECIES = { oak: 0, maple: 1, hackberry: 2, lime: 3, pine: 5, cypress: 6, umbrella_pine: 7, plane: 8, laurel: 9, oleander: 10, cedar: 11, palm: 12, olive: 13 };

// Shapes by square, in the order they were noted: a question about one spot
// must not walk through the notes of the whole region.
const NONE = [];
function area(size) {
  const at = new Map();
  return {
    add(x0, z0, x1, z1, v) { for (let i = Math.floor(x0/size); i <= Math.floor(x1/size); i++) for (let j = Math.floor(z0/size); j <= Math.floor(z1/size); j++) { const k = i*8192+j; if (!at.has(k)) at.set(k, []); at.get(k).push(v); } },
    at: (x, z) => at.get(Math.floor(x/size)*8192+Math.floor(z/size)) ?? NONE,
  };
}

// Numbers of one kind in a row. The arrays are kept for the next tile: shaping
// a leafy tile on plain lists left a gigabyte for the collector every few
// seconds at speed, and its pauses were seen as stutter.
class Run {
  constructor(Kind) { this.a = new Kind(4096); this.length = 0; }
  room(n) { if (this.length + n > this.a.length) { const a = new this.a.constructor(Math.max(this.a.length * 2, this.length + n)); a.set(this.a.subarray(0, this.length)); free(this.a); this.a = a; } }
  push(x, y, z) { this.room(3); const a = this.a, n = this.length; a[n] = x; a[n+1] = y; a[n+2] = z; this.length = n + 3; }
  pair(x, y) { this.room(2); this.a[this.length++] = x; this.a[this.length++] = y; }
  done() { return this.a.slice(0, this.length); }
}
const spare = [];
const KEEP_RUNS = 24;
function batch() {
  const set = spare.pop() ?? { pos: new Run(Float32Array), uv: new Run(Float32Array), col: new Run(Float32Array), nor: new Run(Float32Array), idx: new Run(Uint32Array) };
  const { pos, uv, col, idx, nor } = set;
  for (const k in set) set[k].length = 0;
  function quad(a, b, c, d, color, ua = 0, ub, va = 0, vb) {
    const n = pos.length / 3;
    ub ??= ua + Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
    vb ??= va + Math.hypot(d[0]-a[0], d[1]-a[1], d[2]-a[2]);
    pos.push(a[0], a[1], a[2]); pos.push(b[0], b[1], b[2]); pos.push(c[0], c[1], c[2]); pos.push(d[0], d[1], d[2]);
    uv.pair(ua, va); uv.pair(ub, va); uv.pair(ub, vb); uv.pair(ua, vb);
    for (let k = 0; k < 4; k++) col.push(color[0], color[1], color[2]);
    idx.push(n, n+1, n+2); idx.push(n, n+2, n+3);
  }
  // quad() for a leaf: centre, two half axes, and the picture from u to u+1.
  function leaf(x, y, z, ux, uy, uz, vx, vy, vz, r, g, b, ua) {
    const n = pos.length / 3;
    pos.push(x+ux*-1+vx*-1, y+uy*-1+vy*-1, z+uz*-1+vz*-1); pos.push(x+ux*1+vx*-1, y+uy*1+vy*-1, z+uz*1+vz*-1);
    pos.push(x+ux*1+vx*1, y+uy*1+vy*1, z+uz*1+vz*1); pos.push(x+ux*-1+vx*1, y+uy*-1+vy*1, z+uz*-1+vz*1);
    uv.pair(ua, 0); uv.pair(ua+1, 0); uv.pair(ua+1, 1); uv.pair(ua, 1);
    for (let k = 0; k < 4; k++) col.push(r, g, b);
    idx.push(n, n+1, n+2); idx.push(n, n+2, n+3);
  }
  function tri(points, color, at) {
    const n = pos.length / 3;
    for (const [k, p] of points.entries()) { pos.push(p[0], p[1], p[2]); if (at) uv.pair(at[k][0], at[k][1]); else uv.pair(p[0], p[2]); col.push(color[0], color[1], color[2]); }
    idx.push(n, n+1, n+2);
  }
  // Box on the ground axis (dx, dz), centred on x, z and standing on y.
  function box(x, y, z, w, h, d, dx, dz, color) {
    const p = (u, v, t) => [x + dx*u*w/2 - dz*v*d/2, y + t*h, z + dz*u*w/2 + dx*v*d/2];
    const ring = [[-1,1],[1,1],[1,-1],[-1,-1]];
    for (let k = 0; k < 4; k++) {
      const [a,b] = ring[k], [c,e] = ring[(k+1)%4];
      quad(p(a,b,0), p(c,e,0), p(c,e,1), p(a,b,1), color);
    }
    quad(p(-1,1,1), p(1,1,1), p(1,-1,1), p(-1,-1,1), color);
    quad(p(-1,-1,0), p(1,-1,0), p(1,1,0), p(-1,1,0), color);
  }
  function tube(a, b, r0, r1, sides, color) {
    const d = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], L = Math.hypot(...d) || 1;
    const t = d.map(v => v / L), up = Math.abs(t[1]) > .9 ? [1,0,0] : [0,1,0];
    let u = [t[1]*up[2]-t[2]*up[1], t[2]*up[0]-t[0]*up[2], t[0]*up[1]-t[1]*up[0]];
    const m = Math.hypot(...u); u = u.map(v => v / m);
    const v = [t[1]*u[2]-t[2]*u[1], t[2]*u[0]-t[0]*u[2], t[0]*u[1]-t[1]*u[0]];
    const at = (p, r, k) => p.map((c, i) => c + r*(u[i]*Math.cos(k*TAU/sides) + v[i]*Math.sin(k*TAU/sides)));
    for (let k = 0; k < sides; k++) quad(at(a,r0,k), at(a,r0,k+1), at(b,r1,k+1), at(b,r1,k), color);
  }
  return { pos, uv, col, idx, nor, quad, leaf, tri, box, tube, free() { if (spare.length < KEEP_RUNS && pos.a.length < 4e5) spare.push(set); else free(pos.a, uv.a, col.a, nor.a, idx.a); } };
}

// The same sums as BufferGeometry.computeVertexNormals, on plain arrays.
function normals(P, I) {
  const N = new Float32Array(P.length);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i]*3, b = I[i+1]*3, c = I[i+2]*3;
    const ux = P[c]-P[b], uy = P[c+1]-P[b+1], uz = P[c+2]-P[b+2], vx = P[a]-P[b], vy = P[a+1]-P[b+1], vz = P[a+2]-P[b+2];
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx;
    N[a] += x; N[a+1] += y; N[a+2] += z; N[b] += x; N[b+1] += y; N[b+2] += z; N[c] += x; N[c+1] += y; N[c+2] += z;
  }
  for (let i = 0; i < N.length; i += 3) { const L = Math.sqrt(N[i]*N[i]+N[i+1]*N[i+1]+N[i+2]*N[i+2]) || 1; N[i] /= L; N[i+1] /= L; N[i+2] /= L; }
  return N;
}
// Soft foliage: corners that meet within two centimetres share one normal.
function soften(P, N) {
  const n = P.length / 3; let size = 1024; while (size < n*2) size *= 2;
  const slot = new Int32Array(size).fill(-1), of = new Int32Array(n), Q = new Int32Array(P.length), S = new Float64Array(P.length);
  for (let i = 0; i < P.length; i++) Q[i] = Math.round(P[i]*50);
  for (let v = 0; v < n; v++) {
    const x = Q[3*v], y = Q[3*v+1], z = Q[3*v+2];
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = (h ^ h >>> 15) & size-1;
    while (slot[h] >= 0 && (Q[3*slot[h]] !== x || Q[3*slot[h]+1] !== y || Q[3*slot[h]+2] !== z)) h = h+1 & size-1;
    const w = slot[h] < 0 ? slot[h] = v : slot[h]; of[v] = w;
    S[3*w] += N[3*v]; S[3*w+1] += N[3*v+1]; S[3*w+2] += N[3*v+2];
  }
  for (let v = 0; v < n; v++) { const w = 3*of[v], L = Math.hypot(S[w], S[w+1], S[w+2]) || 1; N[3*v] = S[w]/L; N[3*v+1] = S[w+1]/L; N[3*v+2] = S[w+2]/L; }
  free(slot, of, Q, S);
}
/** nothing to shape for now: the large work arrays go back, small ones stay */
export function rest() { for (let k = spare.length; k--;) if (spare[k].pos.a.length > 16384) { const [s] = spare.splice(k, 1); free(s.pos.a, s.uv.a, s.col.a, s.nor.a, s.idx.a); } }

const segments = (pts, step) => {
  const out = [];
  for (let k = 1; k < pts.length; k++) {
    const [x, z] = pts[k-1], [u, v] = pts[k], L = Math.hypot(u-x, v-z);
    if (L < .05) continue;
    const n = Math.max(1, Math.ceil(L / step)), dx = (u-x)/L, dz = (v-z)/L;
    for (let j = 0; j < n; j++) out.push({ x: x+(u-x)*j/n, z: z+(v-z)*j/n, u: x+(u-x)*(j+1)/n, v: z+(v-z)*(j+1)/n, dx, dz, L: L/n, first: !j, last: j === n-1 });
  }
  return out;
};

function cutout(draw, w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return sendOnce(t);
}

// The look of an old street reaches this far from the noted line and fades out over the last 20 m.
const WORN = 26;

export function createObserved(ctx, data, api, houses) {
  const byId = new Map(), originals = new Map(), T = ctx.textures;
  for (const rows of Object.values(houses)) for (const row of rows) {
    if (!byId.has(row[0])) byId.set(row[0], []);
    byId.get(row[0]).push(row);
  }
  let things, plants, cleared, verges, covers, painted, islands, slabs, worn, signals, shelters = [];
  const y = (x, z) => api.height(x, z);
  // Height of the drawn ground: the 3 m grid of terrain.js, split the same way.
  const corner = new Map();
  function node(i, j) {
    const key = i * 1e5 + j; let v = corner.get(key);
    if (v === undefined) {
      const x = i*3, z = j*3, r = api.road(x, z), verge = r ? r.d - r.w*.5 : 99;
      v = api.under(x, z, api.shaped(x, z, r) - (verge < 1.8 ? .14 * Math.max(0, Math.min(1, (1.8-verge)/1.8)) : 0), r, 3.05);
      corner.set(key, v);
    }
    return v;
  }
  function seen(x, z) {
    const i = Math.floor(x/3), j = Math.floor(z/3), s = x/3-i, t = z/3-j, a = node(i,j), b = node(i+1,j), c = node(i,j+1), d = node(i+1,j+1);
    if (Math.abs(a-d) < Math.abs(b-c)) return s > t ? a+(b-a)*s+(d-b)*t : a+(c-a)*t+(d-c)*s;
    return s+t < 1 ? a+(b-a)*s+(c-a)*t : d+(c-d)*(1-s)+(b-d)*(1-t);
  }

  // Outlines run anticlockwise seen from above, whichever way they were noted.
  function turned(pts) { let a = 0; pts.forEach((p, i) => { const q = pts[(i+1)%pts.length]; a += p[0]*q[1]-q[0]*p[1]; }); return a > 0 ? pts.slice().reverse() : pts; }
  function outline(t) {
    if (!t.pts) { const n = Math.max(20, Math.round(t.r*4)); return Array.from({ length: n }, (_, k) => [t.x+Math.cos(k*TAU/n)*t.r, t.z-Math.sin(k*TAU/n)*t.r]); }
    const out = []; turned(t.pts).forEach((p, i, all) => { const q = all[(i+1)%all.length], n = Math.max(1, Math.ceil(Math.hypot(q[0]-p[0], q[1]-p[1])/1.6)); for (let k = 0; k < n; k++) out.push([p[0]+(q[0]-p[0])*k/n, p[1]+(q[1]-p[1])*k/n]); });
    return out;
  }
  // Move an outline inwards. A negative distance moves it out.
  function inset(ring, d) {
    const n = ring.length;
    return ring.map((p, i) => {
      const a = ring[(i+n-1)%n], c = ring[(i+1)%n], u = Math.hypot(p[0]-a[0], p[1]-a[1]) || 1, w = Math.hypot(c[0]-p[0], c[1]-p[1]) || 1;
      let x = (p[1]-a[1])/u+(c[1]-p[1])/w, z = -(p[0]-a[0])/u-(c[0]-p[0])/w; const m = Math.hypot(x, z) || 1, s = Math.min(1.7, 2/m)*d; x /= m; z /= m;
      return [p[0]+x*s, p[1]+z*s];
    });
  }
  // The raised shape of an island, for itself and for whatever stands on it.
  function mound(t) {
    const ring = outline(t), n = ring.length, H = ring.map(level), mean = H.reduce((a, b) => a+b)/n, C = [0, 1].map(k => ring.reduce((s, p) => s+p[k], 0)/n);
    const R = Math.min(...ring.map(p => Math.hypot(p[0]-C[0], p[1]-C[1]))), kerb = t.kerb ?? .12, dome = t.dome ?? 0;
    // A long narrow island follows the road; a round one levels out to its middle.
    const height = (p, i, s) => Math.max((t.pts ? level(p) : H[i]+(mean-H[i])*s)+kerb-.03+dome*(1-(1-s)**2), seen(...p)+.05);
    return { ring, H, C, R, kerb, outer: t.apron ? inset(ring, -t.apron) : ring, reach: t.apron ? t.apron+1 : 3.4, height };
  }
  function within(ring, x, z) { let hit = false; for (let k = 0, j = ring.length-1; k < ring.length; j = k++) { const [a,b] = ring[k], [c,d] = ring[j]; if ((b > z) !== (d > z) && x < (c-a)*(z-b)/(d-b)+a) hit = !hit; } return hit; }
  // Shaped when somebody first comes near.
  const mounds = { made: new Map(), get(t) { let m = this.made.get(t); if (!m) this.made.set(t, m = mound(t)); return m; } };
  function raised(x, z) {
    for (const t of islands.at(x, z)) {
      const m = mounds.get(t); if (!within(m.ring, x, z)) continue;
      let best = 1e9, i = 0; for (let k = 0; k < m.ring.length; k++) { const p = m.ring[k], d = Math.hypot(p[0]-x, p[1]-z); if (d < best) { best = d; i = k; } }
      return m.height([x, z], i, Math.min(1, best/m.R));
    }
    return null;
  }
  // An island stands on the carriageway around it, not on the rough ground.
  const level = p => { const r = api.road(...p), g = seen(...p); return r && !r.layer && r.d < r.w/2+7 ? Math.max(r.y, Math.min(g, r.y+.3)) : g; };

  function set(next) {
    for (const [row, old] of originals) { row[1]=old[1]; row[2]=old[2]; row[3]=old[3]; row[4]=old[4]; row[5]=old[5]; row[6]=old[6]; row[7]=old[7]; delete row.look; }
    originals.clear(); forget();
    things = new Map(); plants = new Map(); painted = new Map(); corner.clear(); mounds.made.clear(); signals = [];
    cleared = area(32); covers = area(64); verges = area(16); islands = area(16); slabs = area(16); worn = area(32);
    shelters = (next.clear ?? []).filter(c => c[3] === 1);  // a real shelter is noted here
    for (const c of next.clear ?? []) cleared.add(c[0]-c[2], c[1]-c[2], c[0]+c[2], c[1]+c[2], c);
    for (const c of next.covers ?? []) covers.add(c[0]-c[2], c[1]-c[2], c[0]+c[2], c[1]+c[2], c);
    for (const t of next.things ?? []) {
      if (t.type === 'verge') for (let k = 1; k < t.pts.length; k++) { const [p, q] = [t.pts[k-1], t.pts[k]]; verges.add(Math.min(p[0],q[0])-2, Math.min(p[1],q[1])-2, Math.max(p[0],q[0])+2, Math.max(p[1],q[1])+2, [p, q]); }
      if (t.type === 'signal') signals.push(t);
      if (t.type === 'worn') for (let k = 1; k < t.pts.length; k++) { const [p, q] = [t.pts[k-1], t.pts[k]]; worn.add(Math.min(p[0],q[0])-WORN, Math.min(p[1],q[1])-WORN, Math.max(p[0],q[0])+WORN, Math.max(p[1],q[1])+WORN, [p, q, t.k ?? 1]); }
      const mount = t.type === 'island'; if (!mount && (t.type !== 'patch' || ['grass','soil'].includes(t.material))) continue;
      const X = t.pts ? t.pts.map(p => p[0]) : [t.x-t.r, t.x+t.r], Z = t.pts ? t.pts.map(p => p[1]) : [t.z-t.r, t.z+t.r], o = mount ? Math.max(3.4, (t.apron ?? 0)*1.7+1) : 0;
      const at = [Math.min(...X)-o, Math.min(...Z)-o, Math.max(...X)+o, Math.max(...Z)+o];
      slabs.add(...at, mount ? () => mounds.get(t).outer : () => t.pts); if (mount) islands.add(...at, t);
    }
    for (const h of next.houses ?? []) for (const [part, row] of (byId.get(h.id) ?? []).entries()) {
      if (h.part != null && h.part !== part) continue;
      if (!originals.has(row)) originals.set(row, row.slice(0, 10));
      if (h.kind in KIND) row[1] = KIND[h.kind];
      if (h.height) row[2] = Math.round(h.height * 10);
      if (h.floors) row[3] = h.floors;
      if (h.roof in ROOF) {
        row[4] = ROOF[h.roof];
        if (row[4] && row[6] < 10) row[6] = row[4] === 2 ? 26 : 42;
        if (row[4] && row[7] < 8) row[7] = Math.round(Math.min(45, Math.max(12, row[2] * .32)));
      }
      row.look = { gone: h.gone, wall: h.wall && paint(h.wall), trim: h.trim && rgb(h.trim), accent: h.accent && paint(h.accent), ends: h.ends && paint(h.ends), roof: h.roof_colour && paint(h.roof_colour),
        shutters: h.shutters === 'none' ? false : h.shutters && rgb(h.shutters), balcony: h.balcony, gable: h.gable };
    }
    for (const t of next.things ?? []) {
      const p = t.pts?.[0] ?? [t.x, t.z], key = tileOf(p[0], p[1]);
      if (t.type === 'tree') { push(plants, key, { x: t.x, z: t.z, h: t.h, w: t.w, species: SPECIES[t.species] ?? 0, autumn: t.autumn, dry: t.dry }); continue; }
      if (t.type === 'worn') continue;
      push(t.type === 'arrow' || t.type === 'signal' ? painted : things, key, t);
    }
    index();
  }
  const push = (map, key, v) => { if (!map.has(key)) map.set(key, []); map.get(key).push(v); };

  // Drives, walls and gates stop a car. Hedges and bushes give way.
  function solids() {
    let n = 0;
    for (const list of things.values()) for (const t of list) {
      if (['wall', 'fence', 'gate', 'handrail'].includes(t.type)) for (const s of segments(t.pts, 6)) {
        const a = y(s.x, s.z), b = y(s.u, s.v);
        api.wall(s.x, s.z, s.u, s.v, Math.min(a,b) - .5, Math.max(a,b) + Math.max(t.h ?? 1, t.h2 ?? 0)); n++;
      } else if (['shed', 'box', 'carport'].includes(t.type) && (t.h ?? 1) > .3 && t.type !== 'carport') {
        const c = corners(t), g = y(t.x, t.z);
        c.forEach((p, k) => { const q = c[(k+1)%4]; api.wall(p[0], p[1], q[0], q[1], g - .5, g + t.h); n++; });
      } else if (t.type === 'pole') { api.tree(t.x, t.z, t.style === 'lattice' ? .55 : .16, y(t.x,t.z) - .5, y(t.x,t.z) + t.h); n++; }
    }
    const wall = (p, q, h, at = y) => { const a = at(p), b = at(q); api.wall(p[0], p[1], q[0], q[1], Math.min(a, b)-.5, Math.max(a, b)+h); n++; };
    for (const list of things.values()) for (const t of list) {
      if (t.type === 'rock' || t.type === 'barrier') for (const s of segments(t.pts, 5)) wall([s.x,s.z], [s.u,s.v], t.h, p => y(...p));
      else if (t.type === 'island' && (t.kerb ?? 0) >= .3) { const ring = outline(t); ring.forEach((p, i) => wall(p, ring[(i+1)%ring.length], t.kerb, level)); }
      else if (t.type === 'arcade' && !t.base) { const [p, q] = t.pts, L = Math.hypot(q[0]-p[0], q[1]-p[1]), D = t.depth ?? .5, o = v => [v[0]-(q[1]-p[1])/L*D, v[1]+(q[0]-p[0])/L*D]; wall(o(p), o(q), t.h, v => y(...v)); }
      else if (t.type === 'board') { const e = span(t); if ((t.bottom ?? 0) < 1.2) wall(e[0], e[1], (t.bottom ?? 0)+t.height, p => y(...p)); else if (t.bottom < 4.2) for (const [x, z] of legs(t)) { api.tree(x, z, .08, y(x,z)-.5, y(x,z)+t.bottom); n++; } }
      else if (t.type === 'gantry') for (const [x, z] of t.legs === 'first' ? t.pts.slice(0, 1) : t.pts) { api.tree(x, z, .22, y(x,z)-.5, y(x,z)+t.h); n++; }
      else if (t.type === 'cylinder' && (t.bottom ?? 0) < 1.5 && t.h > .3) { api.tree(t.x, t.z, t.r, y(t.x,t.z)-.5, y(t.x,t.z)+t.h); n++; }
      else if (t.type === 'canopy') { (t.inner ?? []).forEach((p, i, all) => wall(p, all[(i+1)%all.length], t.h, q => y(...q))); for (const [x, z] of t.posts ?? []) { api.tree(x, z, .3, y(x,z)-.5, y(x,z)+t.h); n++; } }
    }
    for (const list of things.values()) for (const t of list) if (t.type === 'model') {
      const g = t.base ?? y(t.x, t.z);
      for (const { ring, y0, y1, open } of model.walls(t)) ring.forEach((p, i) => { const q = ring[(i+1)%ring.length]; if (open && i === ring.length-1) return; api.wall(p[0], p[1], q[0], q[1], g+y0-(y0 < .3 ? .5 : 0), g+y1); n++; });
    }
    for (const list of painted.values()) for (const t of list) if (t.type === 'signal') { api.tree(t.x, t.z, .14, y(t.x,t.z)-.5, y(t.x,t.z)+6); n++; }
    for (const list of plants.values()) for (const p of list) if (p.h > 3) { api.tree(p.x, p.z, Math.min(.35, p.h * .023), y(p.x,p.z) - 1, y(p.x,p.z) + 5); n++; }
    return n;
  }
  // The two ends of a board, left and right as its reader sees them, and its posts.
  const span = t => { const [dx, dz] = axis(t), w = t.width/2; return [[t.x+dz*w, t.z-dx*w], [t.x-dz*w, t.z+dx*w]]; };
  const legs = t => { const [dx, dz] = axis(t), n = t.posts ?? (t.width > 1.1 ? 2 : 1), w = t.width*(n > 1 ? .72 : 0); return Array.from({ length: n }, (_, k) => { const s = n > 1 ? (k/(n-1)-.5)*w : 0; return [t.x-dz*s-dx*.09, t.z+dx*s-dz*.09]; }); };
  const axis = t => { const a = (t.heading ?? 0) * Math.PI / 180; return [Math.sin(a), -Math.cos(a)]; };
  const corners = t => { const [dx, dz] = axis(t); return [[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v]) => [t.x + dx*u*t.length/2 - dz*v*t.width/2, t.z + dz*u*t.length/2 + dx*v*t.width/2]); };

  // Small leaves for clipped hedges and shrubs. Drawn here, seeded, never loaded.
  function leaves(cut) {
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return cutout((g, w, h) => {
      if (!cut) { g.fillStyle = '#6b6b6b'; g.fillRect(0, 0, w, h); } else g.clearRect(0, 0, w, h);
      for (let k = 0; k < (cut ? 620 : 2600); k++) {
        const x = rnd()*w, z = rnd()*h, r = 5 + 5*rnd(), a = rnd()*TAU, v = Math.round(115 + 140 * (cut ? .35+.65*rnd() : k/2600*(.55+.45*rnd())));
        g.fillStyle = `rgb(${v},${v},${Math.round(v*.9)})`;
        for (const dx of [-w,0,w]) for (const dz of [-h,0,h]) { if (x+dx < -12 || x+dx > w+12 || z+dz < -12 || z+dz > h+12) continue; g.beginPath(); g.ellipse(x+dx, z+dz, r, r*.48, a, 0, TAU); g.fill(); }
      }
    }, 512, 512);
  }

  // One loose twig: leaves crowd its middle and thin out at the edge.
  function twig() {
    let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return cutout((g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let k = 0; k < 430; k++) {
        const a = rnd()*TAU, d = Math.pow(rnd(), .62)*w*.43, x = w/2+Math.cos(a)*d, z = h/2+Math.sin(a)*d, r = 5+4.5*rnd(), v = Math.round(105+150*(k/430*.6+.4*rnd()));
        g.fillStyle = `rgb(${v},${v},${Math.round(v*.86)})`; g.beginPath(); g.ellipse(x, z, r, r*.42, a+(rnd()-.5)*1.6, 0, TAU); g.fill();
      }
    }, 256, 256);
  }
  // A handful of grass stalks on one card.
  function stalks() {
    let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const t = cutout((g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let k = 0; k < 46; k++) { const x = w*(.04+.92*rnd()), v = Math.round(110+140*rnd()), top = h*(.06+.6*rnd()), d = (rnd()-.5)*w*.22; g.fillStyle = `rgb(${v},${v},${Math.round(v*.8)})`; g.beginPath(); g.moveTo(x-3.4, h); g.quadraticCurveTo(x+d*.2, (h+top)/2, x+d, top); g.quadraticCurveTo(x+d*.2+4, (h+top)/2, x+3.4, h); g.fill(); }
    }, 256, 128);
    if (t) t.wrapT = THREE.ClampToEdgeWrapping; return t;
  }

  let mats;
  const materials = () => mats ??= once(ctx, 'observed', makeMaterials);
  // A phone gets the colour of what the centre does not use as well, without its relief: a third of the memory.
  const LIGHT = new Set(['brick', 'planks', 'concrete_floor', 'grass', 'gravel', 'pavers', 'asphalt_worn']);
  const pictures = name => ctx.quality?.phone && LIGHT.has(name) ? { map: picture(ctx, name) } : T.pbr(name);
  function makeMaterials() {
    const std = (name, scale, o = {}) => {
      const m = new THREE.MeshStandardMaterial({ ...(name ? pictures(name) : {}), vertexColors: true, roughness: .9, side: THREE.DoubleSide, ...o });
      m.name = 'observed ' + (name ?? 'plain');
      // Textures are shared with the city: scale the coordinates, not the map.
      m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv*=' + scale.toFixed(3) + ';\n#endif\n#ifdef USE_NORMALMAP\n vNormalMapUv*=' + scale.toFixed(3) + ';\n#endif\n#ifdef USE_ROUGHNESSMAP\n vRoughnessMapUv*=' + scale.toFixed(3) + ';\n#endif'); };
      m.customProgramCacheKey = () => 'observed' + scale + (name ? 1 : 0) + (o.alphaTest ? 'a' : '');
      // A phone has room for fewer shaders: there the scale is a number each material brings along.
      if (single) {
        m.onBeforeCompile = s => { s.uniforms.uScale = { value: scale }; s.vertexShader = 'uniform float uScale;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv*=uScale;\n#endif\n#ifdef USE_NORMALMAP\n vNormalMapUv*=uScale;\n#endif\n#ifdef USE_ROUGHNESSMAP\n vRoughnessMapUv*=uScale;\n#endif'); };
        m.customProgramCacheKey = () => 'observed' + (o.alphaTest ? 'a' : '');
      }
      return m;
    };
    // A further change to one material: grey limestone, or grass lit from above.
    const also = (m, key, change) => {
      const first = m.onBeforeCompile, id = m.customProgramCacheKey();
      m.onBeforeCompile = s => { first(s); s.fragmentShader = change(s.fragmentShader); };
      m.customProgramCacheKey = () => id + key; return m;
    };
    // Leaves have no shine: against the sky it turned them white.
    const DULL = '#include <lights_physical_fragment>\n material.specularColor *= .3; material.specularF90 = .2;', matt = m => also(m, 'matt', f => f.replace('#include <lights_physical_fragment>', DULL));
    // Leaves with the sun behind them glow. Not on the small settings.
    const glow = (m, thin, reach) => {
      if (ctx.quality.name === 'low') return m;
      const first = m.onBeforeCompile, id = m.customProgramCacheKey();
      m.onBeforeCompile = s => { first(s); sunThrough(ctx, s, thin, reach); };
      m.customProgramCacheKey = () => id + 'glow'; return m;
    };
    // A bright leaf lies on top and gets more sun. Ivy is marked by its uv: a wall may stand behind it.
    const outer = '(vMapUv.x > 1.5 ? .05 : .1+.95*sampledDiffuseColor.r)', edge = '.17+.24*smoothstep(.08,.44,length(fract(vMapUv)-.5))';
    // A window with somebody at home: warm after dark, like any other by day.
    const lamplit = m => { m.emissive.set('#ffbf78'); m.onBeforeRender = () => { m.emissiveIntensity = (ctx.shared?.uNight?.value ?? 0) * .85; }; return m; };
    const flat = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    // Clay tiles, seen from above: round rows down the slope, each course a little lower at its end.
    const clay = cutout((g, w, h) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = i*w/4, y = j*h/4, f = g.createLinearGradient(x, 0, x+w/4, 0), k = .9+.1*((i*7+j*5)%4)/3, c = v => { const q = Math.round(v*k); return `rgb(${q},${q},${q})`; };
      f.addColorStop(0, c(96)); f.addColorStop(.22, c(178)); f.addColorStop(.5, c(236)); f.addColorStop(.8, c(176)); f.addColorStop(1, c(96)); g.fillStyle = f; g.fillRect(x, y, w/4, h/4); g.fillStyle = 'rgba(20,16,14,.42)'; g.fillRect(x, y, w/4, h*.03); } }, 128, 256);
    if (clay) clay.colorSpace = THREE.SRGBColorSpace;
    const bars = cutout((g, w, h) => { g.fillRect(w*.38, 0, w*.24, h); g.fillRect(0, h*.04, w, h*.045); g.fillRect(0, h*.88, w, h*.045); }, 32, 256);
    const mesh = cutout((g, w, h) => { g.lineWidth = 6; for (const s of [-1, 1]) for (let k = -1; k < 2; k++) { g.beginPath(); g.moveTo(s < 0 ? w : 0, k*h); g.lineTo(s < 0 ? 0 : w, (k+1)*h); g.stroke(); } }, 64, 64);
    // Field stones of every size in pale mortar, laid by hand: no two alike, and
    // no picture needed. A phone draws them as the stone wall it already has.
    const rubble = m => also(m, 'rubble', f => f.replace('#include <map_fragment>', `
      vec2 rq = vMapUv/.3*vec2(2.5,3.7); rq += (texture2D(map,vMapUv*.31).rg-.4)*vec2(.9,.7);
      vec2 rc = floor(rq), rn = vec2(0.); float r1 = 9., r2 = 9.;
      for (int j=-1;j<2;j++) for (int i=-1;i<2;i++) {
        vec2 g = rc+vec2(float(i),float(j)), h = fract(sin(vec2(dot(g,vec2(127.1,311.7)),dot(g,vec2(269.5,183.3))))*43758.5453), v = g+.12+.76*h-rq;
        float d = dot(v,v); if (d<r1) { r2 = r1; r1 = d; rn = h; } else if (d<r2) r2 = d;
      }
      float gap = sqrt(r2)-sqrt(r1), rpx = clamp(length(fwidth(rq)),.001,2.), seen = 1.-smoothstep(.45,1.3,rpx);
      float body = smoothstep(.05,.17+rpx,gap), swell = seen*smoothstep(.03,.42,gap);
      float grit = .06+.61*dot(texture2D(map,vMapUv*1.7).rgb,vec3(.57,.32,.11));
      vec3 stone = grit*mix(.85,1.55,rn.x)*mix(vec3(1.12,1.,.83),vec3(1.02,1.,.95),rn.y)*(.82+.26*smoothstep(.05,.4,gap));
      diffuseColor.rgb *= mix(vec3(.172,.160,.140),mix(vec3(.212,.200,.176)*(.6+.4*grit/.153),stone,body),seen);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py,normal), ry = cross(normal,px); float det = dot(px,rx), hx = dFdx(swell)*.028, hy = dFdy(swell)*.028;
        normal = normalize(abs(det)*normal-sign(det)*(hx*rx+hy*ry)); }`));
    const stone = std('stone_wall', .5);
    return {
      rubble: single || ctx.quality?.name === 'low' ? stone : rubble(std('rock', .3)),
      plain: std(null, 1, { roughness: .7 }), paint: std(null, 1, { roughness: .82, ...flat, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), render: std('plaster', .42), concrete: std('concrete', .4), stone, brick: std('brick', .6), wood: std('planks', .55),
      tile: std(null, 1.15, { map: clay, roughness: .85 }), asphalt: std('asphalt_worn', .24, flat), gravel: matt(std('gravel', .4, flat)), pavers: matt(std('pavers', .4, flat)), slab: std('concrete_floor', .35, flat), grass: matt(std('grass', .35, flat)), soil: matt(std('gravel', .3, flat)),
      leaf: glow(matt(std(null, .62, { map: leaves(false), roughness: .85 })), '.18'), spray: glow(matt(std(null, .62, { map: leaves(true), alphaTest: .5, roughness: .85 })), '.3', '.1+.95*sampledDiffuseColor.r'),
      sprig: glow(matt(std(null, 1, { map: twig(), alphaTest: .45, roughness: .85 })), edge, outer), blades: glow(also(std(null, 1, { map: stalks(), alphaTest: .42, roughness: .95 }), 'up', f => f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);').replace('#include <lights_physical_fragment>', DULL)), '.42'),
      rock: also(std('rock', .3, { shadowSide: THREE.FrontSide }), 'grey', f => f.replace('#include <map_fragment>', 'diffuseColor.rgb *= .06 + .61*dot(texture2D(map, vMapUv).rgb, vec3(.57,.32,.11));')), lit: lamplit(std(null, 1, { roughness: .1, metalness: .35 })), glass: std(null, 1, { roughness: .1, metalness: .35 }), pane: std(null, 1, { roughness: .12, metalness: .2, transparent: true, opacity: .3, depthWrite: false, forceSinglePass: true }),
      bars: std(null, 1, { map: bars, alphaTest: .4, roughness: .55 }), mesh: std(null, 1, { map: mesh, alphaTest: .3, roughness: .55 }),
    };
  }
  // Mean linear colour of each photograph. Dividing by it makes the stated
  // colour the average one, so a grey wall is not turned brown by its texture.
  const MEAN = { rubble: [.150,.145,.135], tile: [.42,.42,.42], render: [.266,.255,.244], concrete: [.148,.127,.099], stone: [.25,.19,.13], brick: [.14,.077,.051], wood: [.082,.058,.044], asphalt: [.064,.042,.029],
    gravel: [.382,.256,.148], pavers: [.14,.115,.089], slab: [.093,.094,.089], grass: [.321,.236,.106], soil: [.382,.256,.148], rock: [.153,.153,.153], blades: [.5,.5,.32], leaf: [.42,.42,.33], spray: [.5,.5,.4], sprig: [.5,.5,.38] };
  const DEFAULT = { rubble: '#aaa496', tile: '#a5583f', render: '#cfc8b8', concrete: '#a5a29a', stone: '#aaa496', brick: '#a0664c', wood: '#8a6a48', asphalt: '#5d5e5e', gravel: '#b0a895', pavers: '#a7a199', slab: '#aaa69c', grass: '#74744a', soil: '#8c7358', rock: '#a39d8e', blades: '#6f7f42', leaf: '#4a6331', spray: '#55703a', sprig: '#4a6331' };

  // Leaves and stones take a moment to shape. A tile is shaped in small steps
  // between the frames, long before it is close. Until its fine version is
  // there the coarse one stands in, and the last few tiles are kept.
  // One square of a phone keeps nothing it does not show. In the distance it leaves out what is
  // too small to be seen there: low bushes, boxes, signs, bins, wires, fences.
  const single = !!ctx.regionShared, ready = new Map(), KEEP = single ? 1 : ctx.quality?.phone ? 24 : 80;
  const SMALL = new Set(['weeds', 'sign', 'bin', 'wire', 'gate', 'handrail', 'mirror', 'arrow', 'hatch', 'awning', 'fence', 'signal']);
  const bulky = t => !SMALL.has(t.type) && (t.type === 'bush' ? Math.max(t.h ?? 1, 2*(t.r ?? 0)) >= 2.4 : t.type === 'box' || t.type === 'cylinder' ? Math.max(t.h ?? 1, t.length ?? 0, t.width ?? 0, 2*(t.r ?? 0)) >= 2 : t.type !== 'pole' || t.h >= 5);
  let jobs = [], clock = 0;
  function build(i, j, near = true) {
    const fine = near && !ctx.quality?.phone, tile = i + ',' + j, thin = single && !near, key = tile + (fine ? ' near' : thin ? ' thin' : ' far');
    if (!things.has(tile)) return null;
    let e = ready.get(key);
    if (!e) {
      const group = new THREE.Group(); group.name = 'observed:' + key;
      ready.set(key, e = { key, group, done: false }); e.steps = shape(i, j, fine, group, thin); e.fine = fine;
      const at = fine ? jobs.findIndex(q => !q.fine) : -1; jobs.splice(at < 0 ? jobs.length : at, 0, e);
    }
    e.used = ++clock;
    const holder = new THREE.Group(), other = ready.get(tile + (single && !thin ? ' thin' : fine || thin ? ' far' : ' near'));
    if (e.done) holder.add(e.group);
    else { e.holder = holder; if (other?.done) { holder.add(other.group); e.stand = other.group; other.used = clock; } }
    return holder;
  }
  function finish(e) {
    e.done = true; e.steps = null;
    if (ctx.regionShared) { pack(e.group, true); ctx.warm?.add(e.group); }
    if (e.holder?.parent) { if (e.stand?.parent === e.holder) e.stand.removeFromParent(); e.holder.add(e.group); e.group.updateMatrixWorld(true); ctx.mods?.environment?.csm?.admit(e.group); }
    e.stand = e.holder = null;
    const idle = [...ready.values()].filter(q => q.done && !q.group.parent?.parent).sort((p, q) => p.used-q.used);
    for (const q of idle.slice(0, Math.max(0, ready.size-KEEP))) { q.group.traverse(o => o.geometry?.dispose()); ready.delete(q.key); }
  }
  // Shape for at most so many milliseconds; what nobody waits for is dropped.
  function work(limit = Infinity) {
    const start = performance.now();
    while (jobs.length) {
      const e = jobs[0];
      if (!e.holder?.parent) { e.group.traverse(o => o.geometry?.dispose()); ready.delete(e.key); jobs.shift(); continue; }
      while (!e.steps.next().done) if (performance.now()-start > limit) return;
      jobs.shift(); finish(e);
      if (performance.now()-start > limit) return;
    }
    if (single && spare.length > 3) spare.length = 3;  // the drawing boards of a phone are small
  }
  function forget() { for (const e of ready.values()) { e.group.removeFromParent(); e.group.traverse(o => o.geometry?.dispose()); } ready.clear(); jobs = []; }
  function* shape(i, j, near, group, thin = false) {
    const y = (x, z) => raised(x, z) ?? seen(x, z), list = thin ? things.get(i + ',' + j).filter(bulky) : things.get(i + ',' + j);
    const M = materials(), B = {}, on = m => B[m] ??= batch();
    const tint = (m, hex) => rgb(hex ?? DEFAULT[m] ?? '#8a8d8d').map((c, k) => Math.min(9, c / (MEAN[m]?.[k] ?? 1)));
    const P = (x, z, h) => [x, y(x, z) + h, z];
    // Ground from a note may not hang through the vault of a tunnel below it.
    const vaulted = ([x, h, z]) => { const v = api.road.bore?.(x, z, .5); return !!v && h > v.y - .2 && h < v.y + v.ceil; };
    function wall(t, m, h, w, color, cap) {
      const b = on(m), c = tint(m, color); let run = 0;
      // Along a fast road a wall was cast to the height of the road.
      const beside = h > .6 && t.pts.every(([x, z]) => { const r = api.road(x, z); return r && !r.layer && r.one && (r.cls === 'motorway' || r.cls === 'trunk') && r.d < r.w/2+6.5; }), rail = beside ? even(t.pts) : h > 4.5 ? calm(t.pts) : h >= .8 ? steady(t.pts, h*.4) : null;
      const rise = t.h2 ? (t.h2 - h) / t.pts.reduce((l, p, k) => k ? l + Math.hypot(p[0]-t.pts[k-1][0], p[1]-t.pts[k-1][1]) : 0, 0) : 0;
      for (const s of segments(t.pts, 2)) {
        const nx = -s.dz * w/2, nz = s.dx * w/2, lo = .45;
        const a = rail ? rail(run) : y(s.x, s.z), e = rail ? rail(run+s.L) : y(s.u, s.v);
        const ah = a + h + rise*run, eh = e + h + rise*(run+s.L);
        // Over a tunnel the foot ends on the vault.
        const foot = (x, z, v, top) => { const u = api.road.bore?.(x, z, .5); return u && v-lo > u.y-.2 && v-lo < u.y+u.ceil && top > u.y+u.ceil ? u.y+u.ceil+lo : v; };
        const af = foot(s.x, s.z, Math.min(a, y(s.x, s.z)), ah), ef = foot(s.u, s.v, Math.min(e, y(s.u, s.v)), eh);
        for (const k of [1, -1]) {
          const p = [s.x+nx*k, s.z+nz*k], q = [s.u+nx*k, s.v+nz*k];
          const A = [p[0], af-lo, p[1]], E = [q[0], ef-lo, q[1]], F = [q[0], eh, q[1]], D = [p[0], ah, p[1]];
          if (k > 0) b.quad(A, E, F, D, c, run, run+s.L, 0, h+lo); else b.quad(E, A, D, F, c, run+s.L, run, 0, h+lo);
          if (s.first && k > 0) b.quad([s.x-nx, af-lo, s.z-nz], A, D, [s.x-nx, ah, s.z-nz], c, 0, w, 0, h+lo);
          if (s.last && k > 0) b.quad(E, [s.u-nx, ef-lo, s.v-nz], [s.u-nx, eh, s.v-nz], F, c, 0, w, 0, h+lo);
        }
        const o = cap ? 1 + .1/w : 1, H = cap ? .07 : 0, cb = cap ? on('concrete') : b, cc = cap ? tint('concrete', cap) : c;
        const g = (x, z, k, yy) => [x + nx*k*o, yy, z + nz*k*o];
        cb.quad(g(s.x,s.z,1,ah+H), g(s.u,s.v,1,eh+H), g(s.u,s.v,-1,eh+H), g(s.x,s.z,-1,ah+H), cc);
        if (cap) for (const k of [1,-1]) cb.quad(g(s.x,s.z,k,ah-.01), g(s.u,s.v,k,eh-.01), g(s.u,s.v,k,eh+H), g(s.x,s.z,k,ah+H), cc);
        run += s.L;
      }
    }
    const jitter = (x, z, k) => { const v = Math.sin(x*12.9898 + z*78.233 + k*37.719) * 43758.5453; return v - Math.floor(v) - .5; };
    // Twigs stand out from the body in all directions and break up its outline.
    function tuft(x, yy, z, nx, ny, nz, size, k, r, mark = 0) {
      // In plain numbers: with lists this one function threw away 130 MB for every kilometre at speed.
      const b = on('sprig'), L = Math.hypot(nx,ny,nz) || 1, a = r*TAU*3, f0 = nx/L, f1 = ny/L, f2 = nz/L;
      let u0 = Math.cos(a), u1 = .5*Math.sin(a*1.7), u2 = Math.sin(a); const e = u0*f0+u1*f1+u2*f2;
      u0 -= e*f0*.75; u1 -= e*f1*.75; u2 -= e*f2*.75; const m = Math.hypot(u0,u1,u2) || 1; u0 = u0/m*size/2; u1 = u1/m*size/2; u2 = u2/m*size/2;
      let v0 = f1*u2-f2*u1, v1 = f2*u0-f0*u2, v2 = f0*u1-f1*u0; const q = Math.hypot(v0,v1,v2) || 1; v0 = v0/q*size/2*.8+f0*size*.3; v1 = v1/q*size/2*.8+f1*size*.3; v2 = v2/q*size/2*.8+f2*size*.3;
      const t = 1+.5*jitter(x,z,r*9);
      b.leaf(x, yy, z, u0, u1, u2, v0, v1, v2, k[0]*t, k[1]*t, k[2]*t, mark);
      for (let i = 0; i < 4; i++) b.nor.push(f0*.8, f1*.8+.45, f2*.8);
    }
    // A closed inner body under a loose outer layer of leaves.
    function shrub(pts, h, w, color) {
      if (near) for (const s of segments(pts, .42)) {
        const k = tint('sprig', color), n = Math.max(3, Math.round(h*2.6));
        for (let q = 0; q < 2*n+2; q++) {
          const r = jitter(s.x, s.z, q)+.5, o = jitter(s.z, s.x, q+20), f = jitter(s.x+q, s.z, 5)+.5, top = q >= 2*n, side = top ? o*1.6 : q%2 ? 1 : -1, H = top ? h : h*(Math.floor(q/2)+.3+.6*r)/n;
          const x = s.x+(s.u-s.x)*f-s.dz*side*(w/2+.04), z = s.z+(s.v-s.z)*f+s.dx*side*(w/2+.04);
          tuft(x, y(x,z)+H, z, top ? o*.6 : -s.dz*side, top ? 1 : .25, top ? 0 : s.dx*side, .42+.34*r, k, r);
        }
      }
      for (const [m, grow] of near ? [['leaf', -.08]] : [['leaf', 0], ['spray', .06]]) {
        const b = on(m), k = tint(m, color); let run = 0;
        const profile = [[-1,-.1],[-1.04,.55],[-.86,.94],[0,1.02],[.86,.94],[1.04,.55],[1,-.1]];
        const slice = (x, z, dx, dz) => profile.map(([u, v], n) => {
          const o = (w/2+grow)*u*(1+.16*jitter(x,z,n)), H = v*h+(v > 0 ? grow : 0)+.12*jitter(z,x,n)*Math.min(1,h);
          return [x-dz*o, y(x,z)+H, z+dx*o];
        });
        const cap = (ring, flip) => { for (let n = 1; n < ring.length-1; n++) { const q = [ring[0], ring[n], ring[n+1]]; if (flip) q.reverse(); const at = b.pos.length/3; b.tri(q, k); q.forEach((p, i) => { b.uv.a[2*(at+i)] = p[0]+p[2]; b.uv.a[2*(at+i)+1] = p[1]; }); } };
        for (const s of segments(pts, .8)) {
          const A = slice(s.x, s.z, s.dx, s.dz), E = slice(s.u, s.v, s.dx, s.dz); let v = 0;
          for (let n = 1; n < A.length; n++) { const L = Math.hypot(...A[n].map((c, i) => c-A[n-1][i])); b.quad(A[n-1], E[n-1], E[n], A[n], k, run, run+s.L, v, v+L); v += L; }
          if (s.first) cap(A, false); if (s.last) cap(E, true);
          run += s.L;
        }
      }
    }
    function clump(x, z, h, r, color) {
      const g = y(x, z);
      // On a bank the lower part follows the ground downhill, or its edge would hang in the air.
      const fall = (a, b) => Math.max(-1.15*r, Math.min(0, y(x+a*r, z+b*r)-g)), low = [fall(.9,0), fall(-.9,0), fall(0,.9), fall(0,-.9)], steep = Math.min(...low) < -.06;
      const sag = (X, Z, up) => steep ? (Math.abs(X)*low[X > 0 ? 0 : 1]+Math.abs(Z)*low[Z > 0 ? 2 : 3])*(1-up) : 0;
      if (near) {
        const k = tint('sprig', color), n = Math.min(90, Math.round(16+13*r*(h+r)));
        for (let q = 0; q < n; q++) {
          const f = (q+.5)/n, a = q*2.39996+x, e = Math.acos(1-1.02*f)*.98, j = jitter(x+q, z, 3), R = 1+.3*j, E = Math.sin(e)**.62, X = E*Math.cos(a), Z = E*Math.sin(a), U = Math.cos(e);
          tuft(x+X*r*.93*R, g+h*(.08+.86*U)*(1+.22*j)+sag(X,Z,Math.max(0,U)), z+Z*r*.93*R, X, U*.8+.15, Z, Math.min(1.1, .38+.3*r)*(1+.5*j), k, j+.5);
        }
      }
      for (const [m, grow] of [['leaf', near ? -.12*r : 0]]) {
        const b = on(m), k = tint(m, color), N = 10, R = 5;
        const at = (a, q) => { const f = q/R*Math.PI*.56, n = a % N, bump = 1+.42*jitter(x+n, z, q), rr = Math.sin(f)**.62*(r+grow)*bump, c = Math.cos(a*TAU/N), s = Math.sin(a*TAU/N); return [x+c*rr, g+sag(c*rr/r, s*rr/r, q === R ? 0 : Math.max(0, Math.cos(f)))+(q === R ? -.12 : (h+grow)*(.1+.9*Math.cos(f)*(q ? .9+.2*jitter(z, x+n, q) : 1))), z+s*rr]; };
        for (let q = 0; q < R; q++) for (let a = 0; a < N; a++) b.quad(at(a+1,q+1), at(a,q+1), at(a,q), at(a+1,q), k, (a+1)/N*TAU*r, a/N*TAU*r, -q*r*.4, -(q+1)*r*.4);
      }
    }
    // Guard rails and noise barriers do not dip into every hollow. Their level
    // keeps to the road beside them, bridges short dips and runs smoothly.
    function even(pts) {
      const S = segments(pts, 2), n = S.length+1, D = [0], G = []; if (n < 2) return () => y(...pts[0]);
      for (let k = 0; k < n; k++) {
        const s = S[Math.min(k, n-2)], [x, z] = k < n-1 ? [s.x, s.z] : [s.u, s.v], g = y(x, z), r = api.road(x, z); if (k) D.push(D[k-1]+S[k-1].L);
        const fast = r && !r.layer && r.one && (r.cls === 'motorway' || r.cls === 'trunk') && r.d < r.w/2+6.5 && Math.abs(r.y-g) < 1.8;
        G.push(fast || r && !r.layer && r.d < r.w/2+3.5 && r.y > g && r.y-g < 1.6 ? r.y : g);
      }
      const pass = (A, reach, f) => A.map((_, k) => { let a = k, e = k; while (a > 0 && D[k]-D[a-1] <= reach) a--; while (e < n-1 && D[e+1]-D[k] <= reach) e++; return f(A.slice(a, e+1)); });
      const wide = pass(pass(G, 8, v => Math.max(...v)), 8, v => Math.min(...v)), H = pass(wide.map((h, k) => Math.min(h, G[k]+1.1)), 4, v => v.reduce((a, b) => a+b)/v.length);
      let k = 0; return d => { while (k < n-2 && D[k+1] < d) k++; while (k > 0 && D[k] > d) k--; return H[k]+(H[k+1]-H[k])*Math.min(1, Math.max(0, (d-D[k])/(D[k+1]-D[k]))); };
    }
    // A tall wall has a level top, however rough the slope behind its foot is.
    function calm(pts) {
      const S = segments(pts, 2), D = [0], G = []; for (const s of S) { G.push(y(s.x, s.z)); D.push(D.at(-1)+s.L); } if (!S.length) return () => y(...pts[0]); G.push(y(S.at(-1).u, S.at(-1).v));
      const near = (A, reach, f) => A.map((_, k) => f(A.filter((_, q) => Math.abs(D[q]-D[k]) <= reach))), mid = v => v.sort((a, b) => a-b)[v.length >> 1], H = near(near(G, 9, mid), 7, v => v.reduce((a, b) => a+b)/v.length);
      return d => { let k = 0; while (k < S.length-1 && D[k+1] < d) k++; return H[k]+(H[k+1]-H[k])*Math.min(1, Math.max(0, (d-D[k])/(D[k+1]-D[k]))); };
    }
    // A lower wall follows the slope, but not every bump of it. Its ends stay
    // on the ground, so that walls which meet still have the same height.
    function steady(pts, most) {
      const S = segments(pts, 1), D = [0], G = []; for (const s of S) { G.push(y(s.x, s.z)); D.push(D.at(-1)+s.L); } if (!S.length) return () => y(...pts[0]); G.push(y(S.at(-1).u, S.at(-1).v));
      const n = G.length, H = G.map((g, k) => { const reach = Math.min(5, D[k], D[n-1]-D[k]); let sum = 0, all = 0; for (let q = 0; q < n; q++) { const o = Math.abs(D[q]-D[k]); if (o > reach+.01) continue; const w = 1.2-o/5; sum += G[q]*w; all += w; } return Math.min(g+most*1.5, Math.max(g-most, sum/all)); });
      return d => { let k = 0; while (k < n-2 && D[k+1] < d) k++; return H[k]+(H[k+1]-H[k])*Math.min(1, Math.max(0, (d-D[k])/(D[k+1]-D[k]))); };
    }
    // Leaves hanging down a wall or a rock face, on the side of the road.
    function ivy(t) {
      const drop = Math.min(t.drop ?? t.h, t.h), segs = segments(t.pts, near ? .5 : 1.6), lean = t.lean ?? 0, high = t.h > 4.5 ? calm(t.pts) : t.h >= .8 ? steady(t.pts, t.h*.4) : null, m = segs[segs.length >> 1]; if (!m) return;
      const far = q => { const r = api.road(m.x-m.dz*q, m.z+m.dx*q); return r ? r.d-r.w/2 : 99; }, side = far(1.5) <= far(-1.5) ? 1 : -1, k = tint('leaf', t.colour), w = tint('sprig', t.colour), red = tint('sprig', '#74472f'); let run = 0;
      const column = (x, z, dx, dz, at) => {
        const top = (high ? high(at) : y(x, z))+t.h*(1+.05*relief(x*.5, z*.5, 2)), low = drop*Math.min(1.08, .78+.5*relief(x*.55, z*.55, 4)+.25*relief(x*1.7, z*1.7, 6));
        return [0, .33, .67, 1].map(v => { const Y = Math.max(y(x, z)-.1, top-Math.max(.25, low)*v), o = side*(.1+.09*relief(x*1.4, Y*1.4, z*1.4)-lean*Math.max(0, Y-y(x, z))*.5); return [x-dz*o, Y, z+dx*o]; });
      };
      for (const s of segs) {
        const A = column(s.x, s.z, s.dx, s.dz, run), E = column(s.u, s.v, s.dx, s.dz, run+s.L), b = on('leaf');
        for (let r = 1; r < 4; r++) { const q = [A[r], E[r], E[r-1], A[r-1]], L = A[r-1][1]-A[r][1]; if (side > 0) b.quad(...q, k, run, run+s.L, r*L, (r-1)*L); else b.quad(q[1], q[0], q[3], q[2], k, run+s.L, run, r*L, (r-1)*L); }
        if (near) for (let n = 0, N = Math.max(2, Math.round((A[0][1]-A[3][1])*1.7)); n < N; n++) {
          const e = jitter(s.x+n, s.z, 3)+.5, f = jitter(s.z, s.x+n, 8)+.5, v = Math.min(2.999, (n+e)/N*3), r = Math.floor(v), p = A[r].map((g, i) => { const a = g+(A[r+1][i]-g)*(v-r), c = E[r][i]+(E[r+1][i]-E[r][i])*(v-r); return a+(c-a)*f; });
          tuft(p[0]-s.dz*side*.06, p[1]+(n ? 0 : .12), p[2]+s.dx*side*.06, -s.dz*side, .3, s.dx*side, .5+.35*e, jitter(p[0], p[2], 5)+.5 < (t.autumn ?? 0) ? red : w, f, 2);
        }
        run += s.L;
      }
    }
    function fence(pts, style, h, from, color) {
      const c = tint('plain', color ?? '#4c5250'), plain = on('plain'), rail = style === 'beam' ? even(pts) : from > 4.5 ? calm(pts) : from >= .8 ? steady(pts, from*.4) : null; let run = 0;
      for (const s of segments(pts, 2.4)) {
        const a = rail ? rail(run)+from : y(s.x,s.z)+from, e = rail ? rail(run += s.L)+from : y(s.u,s.v)+from, foot = rail ? Math.min(a, y(s.x,s.z)) : a;
        plain.box(s.x, foot-.25, s.z, .06, a-foot+h+.3, .06, s.dx, s.dz, c);
        if (s.last) plain.box(s.u, e-.25, s.v, .06, h+.3, .06, s.dx, s.dz, c);
        const A = [s.x,a+.04,s.z], E = [s.u,e+.04,s.v], F = [s.u,e+h,s.v], D = [s.x,a+h,s.z];
        if (style === 'mesh') { on('mesh').quad(A,E,F,D,c,0,s.L/.075,0,h/.075); plain.tube(D,F,.018,.018,4,c); }
        else if (style === 'wood') { const w = on('wood'), k = tint('wood', color); w.quad(A,E,F,D,k,0,s.L,0,h); }
        else if (style === 'solid') { on('plain').quad(A,E,F,D,c); }
        else if (style === 'beam') {
          // Steel guard rail: a folded band on short posts.
          const o = [0,.05,.02,.05,0], N = [-s.dz, s.dx]; for (let n = 0; n < 4; n++) { const H = v => h-.32+.08*v, q = (x, z, g, v) => [x+N[0]*(.05+o[v]), g+H(v), z+N[1]*(.05+o[v])]; plain.quad(q(s.x,s.z,a,n), q(s.u,s.v,e,n), q(s.u,s.v,e,n+1), q(s.x,s.z,a,n+1), c); }
        } else if (style === 'rail') { for (const f of [.5, 1]) plain.tube([s.x,a+h*f,s.z],[s.u,e+h*f,s.v],.025,.025,5,c); }
        else on('bars').quad(A,E,F,D,c,0,Math.round(s.L/.125),0,1);
      }
    }
    // Smooth random relief, the same at every visit.
    function relief(a, b, c) {
      const f = v => v*v*(3-2*v), i = Math.floor(a), j = Math.floor(b), k = Math.floor(c), u = f(a-i), v = f(b-j), w = f(c-k); let s = 0;
      for (let q = 0; q < 8; q++) s += jitter(i+(q&1), j+(q>>1&1), k+(q>>2)) * (q&1 ? u : 1-u) * (q>>1&1 ? v : 1-v) * (q>>2 ? w : 1-w);
      return s*2;
    }
    // A traffic island: apron, kerb, a band of stones and a planted middle.
    function island(t) {
      const { ring, H, C, R, kerb, height } = mound(t), n = ring.length, lip = .18, up = (p, h) => [p[0], h, p[1]];
      const face = (b, A, E, F, D, k) => {
        const m = b.pos.length/3; if ((E[2]-A[2])*(D[0]-A[0]) - (E[0]-A[0])*(D[2]-A[2]) > 0) b.quad(A, E, F, D, k); else b.quad(E, A, D, F, k);
        for (let q = m; q < m+4; q++) { b.uv.a[2*q] = b.pos.a[3*q]; b.uv.a[2*q+1] = b.pos.a[3*q+2]; }
      };
      const band = (m, k, A, ha, E, he) => { for (let i = 0; i < n; i++) { const j = (i+1)%n; face(on(m), up(A[i],ha[i]), up(A[j],ha[j]), up(E[j],he[j]), up(E[i],he[i]), k); } };
      const rise = (b, k, A, lo, hi) => { let run = 0; for (let i = 0; i < n; i++) { const j = (i+1)%n, L = Math.hypot(A[j][0]-A[i][0], A[j][1]-A[i][1]); b.quad(up(A[i],lo[i]), up(A[j],lo[j]), up(A[j],hi[j]), up(A[i],hi[i]), k, run, run+L, 0, hi[i]-lo[i]); run += L; } };
      const stone = tint('concrete', t.kerb_colour ?? '#a5a29a'), top = H.map(h => h+kerb), inner = inset(ring, lip);
      if (t.apron) {
        const m = ['asphalt','pavers','slab'].includes(t.apron_material) ? t.apron_material : 'slab', out = inset(ring, -t.apron), low = inset(ring, -t.apron+.26), pale = tint('concrete', '#b1ada3'), g = out.map((p, i) => Math.max(H[i], level(p))+.03), G = g.map(h => h+.05);
        rise(on('concrete'), pale, out, g.map(h => h-.2), G); band('concrete', pale, out, G, low, G); band(m, tint(m, t.apron_colour), low, G, ring, H.map(h => h+.05));
      }
      rise(on('concrete'), stone, ring, H.map(h => h-.35), top); band('concrete', stone, ring, top, inner, top);
      const deep = lip+(t.band ?? 0), core = deep > lip ? inset(ring, deep) : inner;
      const edge = inner.map((p, i) => height(p, i, lip/R)), rim = core.map((p, i) => height(p, i, deep/R));
      if (deep > lip) { const m = t.band_material in MEAN ? t.band_material : 'gravel'; band(m, tint(m, t.band_colour), inner, edge, core, rim); }
      const m = ['grass','soil','gravel','pavers','slab','asphalt'].includes(t.cover) ? t.cover : 'grass', k = tint(m, t.colour), steps = Math.max(2, Math.min(9, Math.round(R/2))); let A = core, ha = rim;
      const blend = (i, f) => { const p = core[i], q = [p[0]+(C[0]-p[0])*f, p[1]+(C[1]-p[1])*f]; return [q, height(q, i, deep/R+(1-deep/R)*f)]; };
      for (let q = 1; q <= steps; q++) { const N = core.map((_, i) => blend(i, Math.min(.999, q/steps))), E = N.map(v => v[0]), he = N.map(v => v[1]); band(m, k, A, ha, E, he); A = E; ha = he; }
      if (near && t.tall) {
        // Uncut grass: loose upright blades that thin out towards the stones.
        const b = on('blades'), c = tint('blades', t.colour); let area = 0;
        for (let i = 0; i < n; i++) { const p = core[i], q = core[(i+1)%n]; area += (p[0]*q[1]-q[0]*p[1])/2; }
        const count = Math.min(5200, Math.round(Math.abs(area)*7));
        for (let q = 0; q < count; q++) {
          const i = Math.floor((jitter(q, C[0], 1)+.5)*n) % n, f = 1-Math.sqrt(jitter(q, C[1], 2)+.5), [p, h] = blend(i, f), w = (jitter(q, 5, 3)+.5), j = [core[(i+1)%n][0]-core[i][0], core[(i+1)%n][1]-core[i][1]];
          const x = p[0]+j[0]*w*(1-f), z = p[1]+j[1]*w*(1-f), a = jitter(x, z, 4)*TAU, s = .3+.25*w, u = Math.cos(a)*s, v = Math.sin(a)*s, tall = t.tall*(.65+.7*(jitter(z, x, 6)+.5)), g = c.map(e => e*(1+.5*jitter(x, z, 8)));
          b.quad([x-u,h-.04,z-v], [x+u,h-.04,z+v], [x+u,h+tall,z+v], [x-u,h+tall,z-v], g, 0, 1, 0, 1); for (let e = 0; e < 4; e++) b.nor.push(0, 1, 0);
        }
      }
    }
    // Tall dry grass and weeds: loose upright blades over an area, none on the road.
    function weeds(t) {
      if (!near) return;
      const b = on('blades'), c = tint('blades', t.colour ?? '#9c8c58'), X = t.pts.map(p => p[0]), Z = t.pts.map(p => p[1]), x0 = Math.min(...X), z0 = Math.min(...Z), w = Math.max(...X)-x0, d = Math.max(...Z)-z0, count = Math.min(6000, Math.round(w*d*(t.many ?? 3)));
      for (let q = 0; q < count; q++) {
        const x = x0+w*(jitter(q, x0, 1)+.5), z = z0+d*(jitter(q, z0, 2)+.5); if (!within(t.pts, x, z)) continue;
        const r = api.road(x, z); if (r && r.d < r.w/2+.25) continue;
        const h = y(x, z), a = jitter(x, z, 4)*TAU, s = .26+.3*(jitter(q, 5, 3)+.5), u = Math.cos(a)*s, v = Math.sin(a)*s, tall = (t.tall ?? .5)*(.5+(jitter(z, x, 6)+.5)), g = c.map(e => e*(1+.6*jitter(x, z, 8)));
        b.quad([x-u,h-.04,z-v], [x+u,h-.04,z+v], [x+u,h+tall,z+v], [x-u,h+tall,z-v], g, 0, 1, 0, 1); for (let e = 0; e < 4; e++) b.nor.push(0, 1, 0);
      }
    }
    // Broken limestone. The rock lies to the right of the line, its foot on it.
    function rock(t) {
      const smooth = t.finish === 'smooth', skin = smooth ? 'concrete' : 'rock', segs = segments(t.pts, near ? .75 : 2.2), b = on(skin), base = t.colour ?? (smooth ? '#8f8b81' : DEFAULT.rock), lean = t.lean ?? .5, rough = (t.rough ?? .5)*(smooth ? .22 : 1), back = t.back ?? 2.4, total = segs.reduce((s, q) => s+q.L, 0), high = smooth && rough < .05 && t.h > 4.5 ? calm(t.pts) : null;
      const rows = Math.max(3, Math.round(t.h/(near ? .6 : 1.3))), cols = []; let run = 0;
      const slice = (x, z, dx, dz) => {
        const g = y(x, z), end = high ? 1 : Math.min(1, .3+Math.min(run, total-run)/3), h = high ? Math.max(.5, high(run)-g+t.h) : t.h*end*(1+.1*relief(x*.11, z*.11, 3)+.09*relief(x*.47, z*.47, 5)), out = [];
        for (let r = 0; r <= rows; r++) { const v = r/rows, H = v*h; let d = lean*v*t.h*.5 + rough*(1.1*relief(x*.42, z*.42, H*.5+9) + .55*relief(x*1.3, z*1.3, H*1.5)) + rough*.35, Y = g-.3+(h+.3)*v;
          // Where the real slope is steeper than this rock, stay in front of it.
          for (let q = 0; q < 24 && d > -.25 && y(x-dz*d, z+dx*d) > Y-.12; q++) d -= .2;
          out.push([x-dz*d, Y, z+dx*d]); }
        const c = out[rows]; for (const f of [.5, 1]) { const px = x-dz*(lean*t.h*.5+back*f), pz = z+dx*(lean*t.h*.5+back*f), e = y(px, pz); out.push([px, f < 1 ? Math.max(e+.05, c[1]-.15+.4*relief(px*.5, pz*.5, 1)) : e-.25, pz]); }
        return out;
      };
      for (const s of segs) { cols.push([slice(s.x, s.z, s.dx, s.dz), run, s]); run += s.L; if (s === segs.at(-1)) cols.push([slice(s.u, s.v, s.dx, s.dz), run, s]); }
      const c0 = tint(skin, base);
      for (let q = 1; q < cols.length; q++) {
        const [A, ra, s] = cols[q-1], [E, re] = cols[q]; let v = 0;
        for (let r = 1; r < A.length; r++) {
          const L = r > rows ? back/2 : t.h/rows*1.12, f = 1+(smooth ? .16 : .42)*relief(A[r][0]*(smooth ? .25 : .8), A[r][1]*(smooth ? .3 : 1.1), A[r][2]*(smooth ? .25 : .8)), k = r > rows ? tint('grass', t.top ?? '#6f6d47') : c0.map(w => w*f), B = r > rows ? on('grass') : b;
          B.quad(A[r-1], E[r-1], E[r], A[r], k, ra, re, v, v+L); v += L;
          if (near && t.green && r > 1) for (let o = 0; o < 2; o++) {
            const e = jitter(A[r][0]+o, A[r][2], r)+.5, w = jitter(A[r][2], A[r][0]+o, r+7); if (e > t.green*(r >= rows ? 1.5 : .3+.75*(.5+relief(A[r][0]*.3, A[r][2]*.3, r*.4)))) continue;
            const p = A[r].map((g, i) => g+(E[r][i]-g)*(w+.5)); tuft(p[0], p[1]+.05, p[2], s.dz, .5, -s.dx, .55+.5*e, tint('sprig', t.green_colour), e);
          }
        }
      }
    }
    // A noise barrier: posts with ribbed panels. The colours take turns.
    function barrier(t) {
      const b = on('plain'), pc = tint('plain', t.post_colour ?? '#7d8280'), list = t.colours?.length ? t.colours : ['#8a8578'], segs = segments(t.pts, 4), rail = even(t.pts); let run = 0;
      segs.forEach((s, i) => {
        const a = y(s.x,s.z), e = y(s.u,s.v), top = Math.max(rail(run), rail(run += s.L))+t.h, low = Math.min(a, e)-.3, k = tint('plain', list[i % list.length]), rows = near ? Math.max(3, Math.round(t.h/.5)) : 1;
        b.box(s.x, a-.4, s.z, .2, top-a+.5, .24, s.dx, s.dz, pc); if (s === segs.at(-1)) b.box(s.u, e-.4, s.v, .2, top-e+.5, .24, s.dx, s.dz, pc);
        const cx = (s.x+s.u)/2, cz = (s.z+s.v)/2, h = (top-low)/rows;
        // Clear panes stand on the solid lower part, in a light frame.
        const pane = Math.min(1, t.glass ?? 0), solid = low+(top-low)*(1-pane);
        if (pane) {
          const c = tint('pane', t.glass_colour ?? '#a9c0c4'); on('pane').quad([s.x,solid,s.z], [s.u,solid,s.v], [s.u,top,s.v], [s.x,top,s.z], c);
          for (const f of near ? [0, .5, 1] : [1]) b.box(cx, solid+(top-solid)*f-.04, cz, s.L, .07, .08, s.dx, s.dz, pc);
        }
        for (let r = 0; r < rows && low+r*h < solid-.05; r++) b.box(cx, low+r*h, cz, s.L, Math.min(h, solid-low-r*h), r & 1 ? .1 : .15, s.dx, s.dz, k.map(v => v*(r & 1 ? .8 : 1)));
      });
    }
    // One wide roof on set-back glass: a shop front or a filling station.
    function canopy(t) {
      const roof = turned(t.pts), walls = t.inner ? turned(t.inner) : null, g = t.level ?? y(...t.pts[0]), H = g+t.h, thick = t.thick ?? .8, plain = on('plain'), V = p => new THREE.Vector2(...p);
      const fc = tint('plain', t.colour ?? '#b9bdbd'), sc = tint('wood', t.soffit ?? '#a49c8d');
      roof.forEach((p, i) => { const q = roof[(i+1)%roof.length], L = Math.hypot(q[0]-p[0], q[1]-p[1]), n = near ? Math.max(1, Math.round(L/.36)) : 1; for (let k = 0; k < n; k++) { const at = f => [p[0]+(q[0]-p[0])*f, p[1]+(q[1]-p[1])*f], a = at(k/n), e = at((k+1)/n); plain.quad([a[0],H,a[1]], [e[0],H,e[1]], [e[0],H+thick,e[1]], [a[0],H+thick,a[1]], fc.map(v => v*(k & 1 ? .84 : 1))); } });
      for (const f of THREE.ShapeUtils.triangulateShape(roof.map(V), [])) { on('slab').tri(f.map(i => [roof[i][0], H+thick-.02, roof[i][1]]).reverse(), tint('slab', t.roof_colour ?? '#a8a5a0')); on('wood').tri(f.map(i => [roof[i][0], H+.01, roof[i][1]]), sc); }
      for (const [x, z] of t.posts ?? []) plain.tube([x,y(x,z)-.3,z], [x,H+.05,z], .28, .28, 12, tint('plain', '#c3c0b8'));
      if (!walls) return;
      const frame = tint('plain', t.frame ?? '#3c4245'), pane = tint('glass', t.glass ?? '#2c383c');
      walls.forEach((p, i) => {
        const q = walls[(i+1)%walls.length];
        for (const s of segments([p, q], near ? 2.1 : 8)) {
          const a = y(s.x,s.z), e = y(s.u,s.v); on('glass').quad([s.x,a-.3,s.z], [s.u,e-.3,s.v], [s.u,H,s.v], [s.x,H,s.z], pane);
          plain.box(s.x, a-.3, s.z, .09, H-a+.3, .16, s.dx, s.dz, frame);
          if (near) for (const h of [.12, 2.7]) plain.quad([s.x-s.dz*.07,a+h-.07,s.z+s.dx*.07], [s.u-s.dz*.07,e+h-.07,s.v+s.dx*.07], [s.u-s.dz*.07,e+h+.07,s.v+s.dx*.07], [s.x-s.dz*.07,a+h+.07,s.z+s.dx*.07], frame);
        }
      });
    }
    // A row of round arches in front of a house wall, seen from the street from
    // left to right. Behind them lies a shaded passage with its doors.
    function arcade(t) {
      const [p, q] = t.pts, L = Math.hypot(q[0]-p[0], q[1]-p[1]), dx = (q[0]-p[0])/L, dz = (q[1]-p[1])/L, n = t.count ?? Math.max(1, Math.round(L/2.9)), w = L/n, D = t.depth ?? .5;
      const lo = Math.min(y(...p), y(...q))+(t.base ?? 0), hi = lo+t.h, foot = t.base ? lo : lo-.7, half = w*(t.open ?? .36), crown = hi-.5, rise = Math.min(half, (crown-lo)*.5), spring = crown-rise, N = near ? 14 : 6;
      const V = (s, o, h) => [p[0]+dx*s-dz*o, h, p[1]+dz*s+dx*o], b = on('render'), c = tint('render', t.colour), dim = c.map(v => v*.42), k = tint('render', t.trim ?? '#ddd6c6'), dark = tint('plain', '#2f2a26'), iron = tint('plain', '#33363a');
      const flat = (B, s0, s1, h0, h1, o, col) => B.quad(V(s0,o,h0), V(s1,o,h0), V(s1,o,h1), V(s0,o,h1), col, s0, s1, h0-lo, h1-lo);
      flat(b, 0, L, foot, hi, .05, dim);
      for (let i = 0; i < n; i++) {
        const m = (i+.5)*w, at = (r, a) => [m-(half+r)*Math.cos(Math.PI*a/N), spring+(rise+r)*Math.sin(Math.PI*a/N)];
        flat(b, m-w/2, m-half, foot, hi, D, c); flat(b, m+half, m+w/2, foot, hi, D, c);
        b.quad(V(m-half,D,foot), V(m-half,.05,foot), V(m-half,.05,spring), V(m-half,D,spring), c); b.quad(V(m+half,.05,foot), V(m+half,D,foot), V(m+half,D,spring), V(m+half,.05,spring), c);
        for (let a = 0; a < N; a++) {
          const [s, h] = at(0, a), [u, g] = at(0, a+1);
          b.quad(V(s,D,h), V(u,D,g), V(u,D,hi), V(s,D,hi), c, s, u, h-lo, hi-lo); b.quad(V(s,D,h), V(s,.05,h), V(u,.05,g), V(u,D,g), c);
          if (near) { const [S, H] = at(.17, a), [U, G] = at(.17, a+1); b.quad(V(s,D+.045,h), V(u,D+.045,g), V(U,D+.045,G), V(S,D+.045,H), k); b.quad(V(S,D+.045,H), V(U,D+.045,G), V(U,D,G), V(S,D,H), k); }
        }
        const door = !t.base && i % 2 === 1; flat(on('plain'), m-half*.5, m+half*.5, lo+(door ? 0 : .95), lo+2.25, .08, dark);
        if (near) for (const s of [m-half, m+half]) { const r = (w/2-half)/2, e = s < m ? s-r : s+r, z = V(e, D-.02, 0); b.box(z[0], spring-.09, z[2], 2*r+.02, .16, .16, dx, dz, k); }
        if (t.rail) { const f = on('plain'); for (const h of near ? [.12, 1] : [1]) f.tube(V(m-half,D-.1,lo+h), V(m+half,D-.1,lo+h), .022, .022, 4, iron); if (near) for (let s = m-half+.12; s < m+half; s += .13) f.tube(V(s,D-.1,lo+.12), V(s,D-.1,lo+1), .009, .009, 3, iron); }
      }
      for (const s of [0, L]) b.quad(V(s,s ? D : 0,foot), V(s,s ? 0 : D,foot), V(s,s ? 0 : D,hi), V(s,s ? D : 0,hi), c);
      const z = V(L/2, D/2+.04, 0); b.box(z[0], hi-.1, z[2], L+.1, .2, D+.1, dx, dz, k);
    }
    // A blank sign or billboard: bands of colour, a rim, a grey back and its posts.
    function board(t) {
      const [dx, dz] = axis(t), px = -dz, pz = dx, g = y(t.x, t.z), lo = g+(t.bottom ?? 2), b = on('plain'), w = t.width/2, list = t.colours?.length ? t.colours : ['#d8d6ce'], rim = Math.min(.09, t.width*.06, t.height*.08);
      // Seen from the front, u runs from left to right.
      const f = (u, v, d) => [t.x-px*u+dx*d, lo+v, t.z-pz*u+dz*d], flat = (u0, u1, v0, v1, d, c) => b.quad(f(u0,v0,d), f(u1,v0,d), f(u1,v1,d), f(u0,v1,d), tint('plain', c));
      b.box(t.x, lo, t.z, t.width, t.height, .07, px, pz, tint('plain', '#85898a'));
      flat(-w, w, 0, t.height, .042, t.border ?? list[0]);
      const h = (t.height-2*rim)/list.length; list.forEach((c, k) => flat(-w+rim, w-rim, t.height-rim-(k+1)*h, t.height-rim-k*h, .052, c));
      for (const [x, z] of legs(t)) b.tube([x, y(x,z)-.3, z], [x, lo+t.height*.92, z], t.width > 2.4 ? .075 : .045, t.width > 2.4 ? .075 : .045, 7, tint('plain', t.post_colour ?? '#8d9293'));
    }
    // A lattice beam over the road, on two columns or hanging out from one.
    function gantry(t) {
      const [p, q] = t.pts, L = Math.hypot(q[0]-p[0], q[1]-p[1]), dx = (q[0]-p[0])/L, dz = (q[1]-p[1])/L, H = Math.max(y(...p), t.legs === 'first' ? -99 : y(...q))+t.h, D = t.depth ?? .9, b = on('plain'), k = tint('plain', t.colour ?? '#9a9fa0');
      for (const [x, z] of t.legs === 'first' ? [p] : [p, q]) b.box(x, y(x,z)-.4, z, .34, H+D-y(x,z)+.4, .34, dx, dz, k);
      const cx = (p[0]+q[0])/2, cz = (p[1]+q[1])/2; for (const o of [-.3, .3]) for (const h of [0, D]) b.box(cx-dz*o, H+h-.05, cz+dx*o, L, .1, .1, dx, dz, k);
      const n = Math.max(2, Math.round(L/(near ? 1.1 : 3))); for (const o of [-.3, .3]) for (let i = 0; i < n; i++) { const at = (s, h) => [p[0]+dx*L*s-dz*o, H+h, p[1]+dz*L*s+dx*o]; b.tube(at(i/n, i & 1 ? D : 0), at((i+1)/n, i & 1 ? 0 : D), .03, .03, 4, k); }
    }
    // Silo, tank, chimney, round tower, or with a small top a cone.
    function cylinder(t) {
      const n = near ? 28 : 14, g = y(t.x, t.z)+(t.bottom ?? 0), a = t.bottom ? g : g-.4, e = y(t.x, t.z)+(t.bottom ?? 0)+t.h, R = t.top ?? t.r, b = on('plain'), list = t.colours?.length ? t.colours : ['#c9c7bf'], turn = k => [Math.cos(k*TAU/n), Math.sin(k*TAU/n)];
      const rows = list.length; for (let q = 0; q < rows; q++) { const s0 = q/rows, s1 = (q+1)/rows, r0 = t.r+(R-t.r)*s0, r1 = t.r+(R-t.r)*s1, h0 = q ? g+(e-g)*s0 : a, h1 = g+(e-g)*s1, c = tint('plain', list[rows-1-q]); for (let k = 0; k < n; k++) { const [u, v] = turn(k), [w, o] = turn(k+1); b.quad([t.x+u*r0,h0,t.z+v*r0], [t.x+w*r0,h0,t.z+o*r0], [t.x+w*r1,h1,t.z+o*r1], [t.x+u*r1,h1,t.z+v*r1], c); } }
      const c = tint('plain', t.roof_colour ?? list[0]), up = t.roof_h ?? 0; for (let k = 0; k < n; k++) { const [u, v] = turn(k), [w, o] = turn(k+1); if (R > .02) b.tri([[t.x+u*R,e,t.z+v*R], [t.x,e+up,t.z], [t.x+w*R,e,t.z+o*R]], c); if (t.bottom) b.tri([[t.x+u*t.r,g,t.z+v*t.r], [t.x+w*t.r,g,t.z+o*t.r], [t.x,g,t.z]], c); }
    }
    // Painted stripes on the carriageway that nobody may drive on.
    function hatch(t) {
      if (!near) return;
      const [dx, dz] = axis(t), b = on('paint'), c = tint('paint', t.colour ?? '#d9d8d2'), w = t.stripe ?? .5, step = w+(t.gap ?? 1.1), ring = t.pts.map(([x, z]) => [x*dx+z*dz, -x*dz+z*dx]);
      const back = (s, v) => { const x = s*dx-v*dz, z = s*dz+v*dx, r = api.road(x, z); return [x, (r && r.d < r.w/2+.6 ? r.y : seen(x, z))+.05, z]; };
      const strip = (s0, s1, v0, v1) => { const n = Math.max(1, Math.ceil((s1-s0)/1.1)); for (let i = 0; i < n; i++) { const a = s0+(s1-s0)*i/n, e = s0+(s1-s0)*(i+1)/n; b.quad(back(e,v0), back(a,v0), back(a,v1), back(e,v1), c); } };
      const V = ring.map(p => p[1]), cut = v => { const X = []; ring.forEach((p, i) => { const q = ring[(i+1)%ring.length]; if ((p[1] > v) !== (q[1] > v)) X.push(p[0]+(q[0]-p[0])*(v-p[1])/(q[1]-p[1])); }); return X.sort((m, n) => m-n); };
      for (let v = Math.ceil((Math.min(...V)+w/2)/step)*step; v < Math.max(...V)-w/2; v += step) { const X = cut(v); for (let i = 1; i < X.length; i += 2) if (X[i]-X[i-1] > .3) strip(X[i-1], X[i], v-w/2, v+w/2); }
      if (t.outline !== false) t.pts.forEach((p, i) => { const q = t.pts[(i+1)%t.pts.length]; for (const s of segments([p, q], 1.1)) { const nx = -s.dz*.07, nz = s.dx*.07, at = (x, z) => { const r = api.road(x, z); return [x, (r && r.d < r.w/2+.6 ? r.y : seen(x, z))+.05, z]; }; b.quad(at(s.u-nx,s.v-nz), at(s.x-nx,s.z-nz), at(s.x+nx,s.z+nz), at(s.u+nx,s.v+nz), c); } });
    }
    const special = { weeds, ivy, island, rock, barrier, canopy, arcade, board, gantry, cylinder, hatch };
    let spent = 0;
    for (const t of list) {
      // One mesh stays small enough to be made within a frame.
      for (const name in B) if (B[name].pos.length > 60000) { flush(name); yield; spent = 0; }
      if (++spent > 5) { spent = 0; yield; }
      if (t.type === 'model') { yield* model.build(t, on, tint, y, near); spent = 0; continue; }
      if (special[t.type]) { special[t.type](t); continue; }
      const c = tint('plain', t.colour);
      if (t.type === 'wall') {
        const m = ['stone','rubble','concrete','render','brick'].includes(t.material) ? t.material : 'concrete';
        wall(t, m, t.h, t.width ?? .28, t.colour, t.cap === false ? null : m === 'stone' || m === 'rubble' ? (t.cap ? '#a5a29a' : null) : '#a9a69e');
        if (t.top_h && !t.h2) fence(t.pts, t.top ?? 'bars', t.top_h, t.h + .05, t.top_colour);
      } else if (t.type === 'fence') fence(t.pts, t.style === 'rail' && t.h < 1.05 ? 'beam' : t.style ?? 'mesh', t.h, 0, t.colour);
      else if (t.type === 'handrail') fence(t.pts, 'rail', t.h ?? 1, 0, t.colour ?? '#8d9192');
      else if (t.type === 'hedge') shrub(t.pts, t.h, t.w ?? .7, t.colour);
      else if (t.type === 'bush') { const r = (t.w ?? t.h)/2; clump(t.x, t.z, t.h, r, t.colour); }
      else if (t.type === 'awning') {
        // From left to right as seen from the street, falling towards the viewer.
        const [p,q] = t.pts, L = Math.hypot(q[0]-p[0],q[1]-p[1]), nx = -(q[1]-p[1])/L, nz = (q[0]-p[0])/L, g = Math.min(y(...p),y(...q))+t.h, D = t.depth ?? 1.5, k = tint('plain', t.colour ?? '#c98f78');
        const A = [p[0],g,p[1]], E = [q[0],g,q[1]], F = [q[0]+nx*D,g-D*.35,q[1]+nz*D], G = [p[0]+nx*D,g-D*.35,p[1]+nz*D], dn = v => [v[0],v[1]-.22,v[2]];
        on('plain').quad(G,F,E,A,k); on('plain').quad(dn(G),dn(F),F,G,k);
      } else if (t.type === 'verge') {
        if (!near) continue;
        const m = ['gravel','grass','soil','asphalt','slab'].includes(t.cover) ? t.cover : 'grass', b = on(m), k = tint(m, t.colour); let last = null;
        for (const s of [...segments(t.pts, 1.2), null]) {
          const [x, z] = s ? [s.x, s.z] : t.pts.at(-1), r = api.road(x, z), e = .35;
          if (!r) { last = null; continue; }
          const d = (a, c) => api.road(a, c)?.d ?? r.d;
          let gx = d(x+e,z)-d(x-e,z), gz = d(x,z+e)-d(x,z-e); const G = Math.hypot(gx, gz);
          if (G < .2 || r.layer) { last = null; continue; }
          gx /= G; gz /= G;
          const row = [r.w/2-.04, r.w/2+.8, r.w/2+(t.width ?? 2)].map(v => [x+gx*(v-r.d), z+gz*(v-r.d)]).map(([a,c], n) => [a, n ? Math.max(seen(a,c), n < 2 ? r.y-.12 : -99)+.05 : r.y-.03, c]);
          if (row.some(vaulted)) { last = null; continue; }
          if (last && Math.hypot(last[0][0]-row[0][0], last[0][2]-row[0][2]) < 3) for (const n of [0,1]) {
            const [A,E,F,H] = [last[n], row[n], row[n+1], last[n+1]], up = (E[2]-A[2])*(H[0]-A[0]) - (E[0]-A[0])*(H[2]-A[2]);
            const at = b.pos.length/3; if (up > 0) b.quad(A,E,F,H,k); else b.quad(E,A,H,F,k);
            [A,E,F,H].forEach((_, q) => { b.uv.a[2*(at+q)] = b.pos.a[3*(at+q)]; b.uv.a[2*(at+q)+1] = b.pos.a[3*(at+q)+2]; });
          }
          last = row;
        }
      }
      else if (t.type === 'gate') {
        const [p, q] = t.pts, L = Math.hypot(q[0]-p[0], q[1]-p[1]), dx = (q[0]-p[0])/L, dz = (q[1]-p[1])/L;
        fence([p, q], t.style === 'solid' ? 'solid' : t.style === 'wood' ? 'wood' : 'bars', t.h, .04, t.colour);
        if (t.pillars !== false) { const m = ['stone','rubble','brick','render'].includes(t.material) ? t.material : 'concrete'; for (const v of [p, q]) { on(m).box(v[0], y(...v)-.4, v[1], .36, t.h+.62, .36, dx, dz, tint(m, t.pillar_colour)); on('concrete').box(v[0], y(...v)+t.h+.22, v[1], .46, .07, .46, dx, dz, tint('concrete')); } }
      } else if (t.type === 'pole') {
        const g = y(t.x,t.z), [dx, dz] = axis(t), k = on(t.style === 'wood' ? 'wood' : 'plain'), pc = t.style === 'wood' ? tint('wood', t.colour ?? '#75624c') : tint('plain', t.colour ?? (t.style === 'metal' ? '#8f9596' : '#a9a79f'));
        if (t.style === 'lattice') {
          const leg = (u,v,f) => [t.x + (u*dx - v*dz)*(.75-.5*f), g - .2 + f*t.h, t.z + (u*dz + v*dx)*(.75-.5*f)], n = Math.max(4, Math.round(t.h/1.2));
          const ring = [[-1,-1],[1,-1],[1,1],[-1,1]];
          for (let r = 0; r < 4; r++) { const A = ring[r], C = ring[(r+1)%4]; k.tube(leg(...A,0), leg(...A,1), .05, .04, 4, pc); for (let n0 = 0; n0 < n; n0++) k.tube(leg(...(n0&1?A:C), n0/n), leg(...(n0&1?C:A), (n0+1)/n), .022, .022, 4, pc); }
        } else k.tube([t.x,g-.4,t.z], [t.x,g+t.h,t.z], t.style === 'metal' ? .075 : .15, t.style === 'metal' ? .05 : .095, 8, pc);
        if (t.crossarm) on('plain').box(t.x, g+t.h-.45, t.z, 1.5, .09, .09, -dz, dx, tint('plain','#7b7f80'));
        if (t.lamp) for (const v of sides(t)) { const H = g + (t.lamp_h ?? t.h) - .1, e = [t.x+dx*1.25*v, H+.28, t.z+dz*1.25*v]; on('plain').tube([t.x,H,t.z], e, .03, .03, 5, tint('plain','#8f9596')); on('plain').box(e[0]+dx*.25*v, e[1]-.05, e[2]+dz*.25*v, .62, .11, .24, dx, dz, tint('plain','#c9ccca')); }
      } else if (t.type === 'wire') {
        for (let k = 1; k < t.pts.length; k++) {
          const p = t.pts[k-1], q = t.pts[k], L = Math.hypot(p[0]-q[0], p[1]-q[1]); if (L < .2) continue; const n = Math.max(4, Math.ceil(L/5)), a = P(p[0],p[1],p[2] ?? 7), b = P(q[0],q[1],q[2] ?? 7), sag = Math.min(1.1, L*.022);
          let last = a;
          for (let s = 1; s <= n; s++) { const f = s/n, r = [a[0]+(b[0]-a[0])*f, a[1]+(b[1]-a[1])*f - 4*sag*f*(1-f), a[2]+(b[2]-a[2])*f]; on('plain').tube(last, r, .016, .016, 3, tint('plain','#24272a')); last = r; }
        }
      } else if (t.type === 'shed' || t.type === 'carport') {
        const [dx,dz] = axis(t), cs = corners(t), g = Math.max(...cs.map(q => y(...q))), low = Math.min(...cs.map(q => y(...q))), m = t.material === 'wood' ? 'wood' : t.material === 'metal' ? 'plain' : 'render', wc = tint(m, t.colour);
        if (t.type === 'shed') { on(m).box(t.x, low-.3, t.z, t.length, g-low+.3+t.h, t.width, dx, dz, wc); on('plain').box(t.x + dx*(t.length/2+.01), g, t.z + dz*(t.length/2+.01), .05, Math.min(2, t.h*.85), Math.min(t.width*.6, 2.4), dx, dz, tint('plain', t.door_colour ?? '#6d7072')); }
        else for (const q of cs) on('plain').box(q[0]*.97+t.x*.03, low-.2, q[1]*.97+t.z*.03, .11, g-low+.2+t.h, .11, dx, dz, tint('plain', '#7c7f80'));
        const rc = tint('plain', t.roof_colour ?? (t.roof === 'gable' ? '#a5593e' : '#8c8f8e')), H = g+t.h, o = .25, R = (u,v,h) => [t.x + dx*u - dz*v, h, t.z + dz*u + dx*v], l = t.length/2+o, w = t.width/2+o;
        if (t.roof === 'gable') { const r = H + w*.42; for (const s of [1,-1]) { on('plain').quad(R(-l*s,w*s,H-.05), R(l*s,w*s,H-.05), R(l*s,0,r), R(-l*s,0,r), rc); on(m).tri([R(s*(l-o),w-o,H), R(s*(l-o),o-w,H), R(s*(l-o),0,r-.1)], wc); } }
        else on('plain').box(t.x, H, t.z, l*2, .12, w*2, dx, dz, rc);
      } else if (t.type === 'box') { const [dx,dz] = axis(t), m = t.material in MEAN ? t.material : 'plain'; on(m).box(t.x, y(t.x,t.z)+(t.bottom || -.15), t.z, t.length, t.h+(t.bottom ? 0 : .15), t.width, dx, dz, tint(m, t.colour)); }
      else if (t.type === 'bin') { const [dx,dz] = axis(t), g = y(t.x,t.z), s = t.size === 'large' ? [1.35,1.2,1.05] : [.56,.98,.62]; on('plain').box(t.x, g+.05, t.z, s[0], s[1], s[2], dx, dz, tint('plain', t.colour ?? '#3e5a43')); on('plain').box(t.x, g+.05+s[1], t.z, s[0]+.06, .07, s[2]+.06, dx, dz, tint('plain', t.lid_colour ?? t.colour ?? '#33483a')); }
      else if (t.type === 'sign' || t.type === 'mirror') {
        const [dx,dz] = axis(t), g = y(t.x,t.z), H = g + (t.h ?? 2.4), r = t.size ?? .3, b = on('plain'), px = -dz, pz = dx, f = (u,v,d) => [t.x+px*u+dx*d, H-r+v, t.z+pz*u+dz*d];
        b.tube([t.x,g-.2,t.z],[t.x,H,t.z],.032,.032,6,tint('plain','#969b9c'));
        const n = t.shape === 'triangle' ? 3 : t.shape === 'square' || t.shape === 'rect' ? 4 : t.shape === 'octagon' ? 8 : 18, wide = t.shape === 'rect' ? 1.6 : 1, turn = n === 4 ? Math.PI/4 : n === 8 ? Math.PI/8 : Math.PI/2;
        if (t.shape === 'chevron') {
          // Bend marker: an arrowhead that points to the driver's right.
          const s = t.point === 'left' ? 1 : -1, k = tint('plain', t.colour ?? '#c23a2e');
          b.quad(f(-r,-r,.04), f(r,-r,.04), f(r,r,.04), f(-r,r,.04), tint('plain', t.border ?? '#eceae4')); b.quad(f(-r,-r,.03), f(r,-r,.03), f(r,r,.03), f(-r,r,.03), tint('plain','#8b8f90'));
          for (const v of [1,-1]) b.quad(f(-.62*r*s,.86*r*v,.06), f(.02*r*s,.86*r*v,.06), f(.72*r*s,0,.06), f(.08*r*s,0,.06), k);
          continue;
        }
        const face = (q, d, colour) => { for (let k = 0; k < n; k++) { const e = a => f(q*Math.cos(turn+a*TAU/n)*wide, q*Math.sin(turn+a*TAU/n), d); b.tri([f(0,0,d), e(k), e(k+1)], colour); } };
        face(r, .045, tint('plain', t.type === 'mirror' ? '#c8402f' : t.border ?? t.colour ?? '#e8e8e4')); face(r*.8, .06, tint('plain', t.type === 'mirror' ? '#b9cbd6' : t.colour ?? '#e8e8e4')); face(r, .04, tint('plain','#8b8f90'));
      } else if (t.type === 'stairs') {
        const [p,q] = t.pts, L = Math.hypot(q[0]-p[0],q[1]-p[1]), dx = (q[0]-p[0])/L, dz = (q[1]-p[1])/L, a = y(...p), b = y(...q) + (t.rise ?? 0), n = Math.max(2, Math.min(40, Math.round(Math.max(Math.abs(b-a)/.17, L/.6))));
        for (let k = 0; k < n; k++) { const f = (k+.5)/n, x = p[0]+(q[0]-p[0])*f, z = p[1]+(q[1]-p[1])*f, H = a+(b-a)*(k+1)/n, g = Math.min(y(x,z), H)-.4; on('concrete').box(x, g, z, L/n+.02, H-g+.03, t.width ?? 1.2, dx, dz, tint('concrete', t.colour)); }
      } else if (t.type === 'patch') {
        if (!near) continue;
        const m = ['asphalt','gravel','pavers','slab','grass','soil'].includes(t.material) ? t.material : 'gravel', b = on(m), pc = tint(m, t.colour);
        const ring = t.pts.map(q => new THREE.Vector2(...q)); if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
        const inRoad = v => { const r = api.road(v.x, v.y); return r && r.d < r.w/2 - .02; };
        const put = (u,v,w,d) => {
          const e = [u.distanceToSquared(v), v.distanceToSquared(w), w.distanceToSquared(u)], k = e.indexOf(Math.max(...e));
          if (e[k] > 1.7 && d < 11) { if (k === 1) [u,v,w] = [v,w,u]; else if (k === 2) [u,v,w] = [w,u,v]; const h = u.clone().add(v).multiplyScalar(.5); put(u,h,w,d+1); put(h,v,w,d+1); return; }
          if (inRoad(u) && inRoad(v) && inRoad(w)) return;
          const face = [w,v,u].map(q => P(q.x,q.y,.045));
          if (!face.some(vaulted)) b.tri(face, pc);
        };
        for (const [u,v,w] of THREE.ShapeUtils.triangulateShape(ring, [])) put(ring[u], ring[v], ring[w], 0);
      }
    }
    for (const name of Object.keys(B)) { flush(name); yield; }
    function flush(name) {
      const b = B[name]; delete B[name];
      if (!b.idx.length) return;
      const g = new THREE.BufferGeometry(), P = b.pos.done(), I = b.idx.a.subarray(0, b.idx.length);
      const own = name === 'sprig' || name === 'blades', N = own ? b.nor.done() : normals(P, I);
      if (name === 'leaf' || name === 'spray' || name[0] === '~') soften(P, N);  // ~: a round surface
      const look = M[name[0] === '~' ? name.slice(1) : name], bare = single && !look.map;  // one colour: nobody asks where on the picture
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (!bare) g.setAttribute('uv', new THREE.BufferAttribute(b.uv.done(), 2)); g.setAttribute('color', new THREE.BufferAttribute(b.col.done(), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(P.length > 196600 ? I.slice() : Uint16Array.from(I), 1));
      b.free();
      const mesh = new THREE.Mesh(g, look); mesh.name = 'observed-' + name; mesh.receiveShadow = true; mesh.castShadow = !['blades','paint','pane','asphalt','gravel','pavers','slab','soil'].includes(name);
      group.add(mesh);
    }
  }
  // Where the light of every noted lamp comes out, just under the head drawn in
  // shape(). For env/lamps.js, which lights the road below and draws the pane.
  const sides = t => t.arms === 2 ? [1, -1] : [1];
  function* lamps() {
    for (const list of things.values()) for (const t of list) if (t.type === 'pole' && t.lamp) {
      const ground = raised(t.x, t.z) ?? seen(t.x, t.z), [dx, dz] = axis(t);
      for (const v of sides(t)) yield { x: t.x+dx*1.5*v, y: ground+(t.lamp_h ?? t.h)+.12, z: t.z+dz*1.5*v, ground, dx, dz, pane: true };
    }
  }
  // Generated trees and parked cars keep this far from a wall, hedge or shed.
  const CELL = 6, close = new Map();
  function index() {
    close.clear();
    const add = (x0, z0, x1, z1, item) => {
      for (let a = Math.floor((x0-4)/CELL); a <= Math.floor((x1+4)/CELL); a++) for (let b = Math.floor((z0-4)/CELL); b <= Math.floor((z1+4)/CELL); b++) push(close, a*1e5+b, item);
    };
    for (const list of things.values()) for (const t of list) {
      // Nothing grows or parks inside a modelled building, or against its walls.
      if (t.type === 'model') for (const { ring, open } of model.walls(t)) {
        const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
        if (!open) add(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), ring);
        ring.forEach((p, i) => { const q = ring[(i+1)%ring.length]; if (open && i === ring.length-1) return; add(Math.min(p[0],q[0]), Math.min(p[1],q[1]), Math.max(p[0],q[0]), Math.max(p[1],q[1]), [p[0], p[1], q[0]-p[0], q[1]-p[1], 0]); });
      }
      if (['patch','wire','verge','awning','hatch','gantry','model','weeds'].includes(t.type) || t.bottom > 2.4) continue;
      if (!t.pts) { const q = t.type === 'board' ? .3 : t.r ?? Math.max(t.length ?? 0, t.width ?? 0)/2; add(t.x-q, t.z-q, t.x+q, t.z+q, [t.x, t.z, 0, 0, q]); continue; }
      for (const s of segments(t.pts, 8)) add(Math.min(s.x,s.u), Math.min(s.z,s.v), Math.max(s.x,s.u), Math.max(s.z,s.v), [s.x, s.z, s.u-s.x, s.v-s.z, 0]);
    }
  }
  const inRing = (ring, x, z) => { let hit = false; for (let i = 0, j = ring.length-1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > z !== d > z && x < (c-a)*(z-b)/(d-b)+a) hit = !hit; } return hit; };
  function blocked(x, z, r) {
    for (const item of close.get(Math.floor(x/CELL)*1e5+Math.floor(z/CELL)) ?? []) {
      if (item[0].length) { if (inRing(item, x, z)) return true; continue; }
      const [px, pz, u, w, q] = item;
      const f = Math.max(0, Math.min(1, ((x-px)*u+(z-pz)*w)/(u*u+w*w || 1)));
      if (Math.hypot(px+u*f-x, pz+w*f-z) < r+q) return true;
    }
    return false;
  }
  const inside = (list, x, z) => { for (const c of list.at(x, z)) if ((c[0]-x)**2 + (c[1]-z)**2 < c[2]**2) return true; return false; };
  set(data ?? {});
  api.observed = {
    // Paved by a note: no weeds grow through it.
    hard: (x, z) => {
      for (const p of slabs.at(x, z)) if (within(p(), x, z)) return true;
      return false;
    },
    plants: key => plants.get(key) ?? [], blocked, cleared: (x, z) => inside(cleared, x, z), sheltered: (x, z) => shelters.some(c => Math.hypot(c[0]-x, c[1]-z) < c[2]), covered: (x, z) => inside(covers, x, z),
    painted: key => painted.get(key) ?? [], get signals() { return signals; },
    // How old the surface of the street is, 0 to 1. It fades out along the way.
    aged: (x, z) => { let k = 0; for (const [[a,b], [c,d], v] of worn.at(x, z)) { const u = c-a, w = d-b, t = Math.max(0, Math.min(1, ((x-a)*u+(z-b)*w)/(u*u+w*w || 1))), e = Math.max(0, Math.min(1, (WORN-Math.hypot(a+u*t-x, b+w*t-z))/20)); k = Math.max(k, v*e*e*(3-2*e)); } return k; },
    // What borders the carriageway here: null (as generated), 'none' or 'gravel'.
    verge: (x, z) => {
      for (const t of islands.at(x, z)) { const m = mounds.get(t); if (m.ring.some(p => Math.hypot(p[0]-x, p[1]-z) < m.reach) || within(m.ring, x, z)) return 'none'; }
      for (const [[a,b], [c,d]] of verges.at(x, z)) { const u = c-a, w = d-b, t = Math.max(0, Math.min(1, ((x-a)*u+(z-b)*w)/(u*u+w*w || 1))); if (Math.hypot(a+u*t-x, b+w*t-z) < 1.9) return 'none'; } return null; },
  };
  // A phone: only the square itself is ever built or asked about again.
  function only(own, x0, z0, x1, z1) {
    for (const map of [things, painted, plants]) for (const k of map.keys()) if (k !== own) map.delete(k);
    for (const k of close.keys()) { const a = Math.round(k / 1e5), b = k - a * 1e5; if ((a+1)*CELL < x0 || a*CELL > x1 || (b+1)*CELL < z0 || b*CELL > z1) close.delete(k); }
    byId.clear(); originals.clear(); houses = {};
  }
  return { build, work, set, only, lamps, forget, footprints: key => houses[key], get pending() { return jobs.length; }, solids: solids(), get count() { return { houses: originals.size, tiles: things.size }; }, dispose() { forget(); if (mats) for (const m of Object.values(mats)) m.dispose(); delete api.observed; } };
}
