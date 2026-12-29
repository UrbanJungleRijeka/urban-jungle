// Tunnels, underpasses and bridges of the region. The asphalt on them and the
// walls a car can touch stay in roads.js; here is everything that is built
// around it: vaults and their mouths, decks with beams, piers, end walls and
// railings, and the railway and foot bridges over roads. The styles come from
// tools/expansion/structures.py, which has them from photos of the real ones.
//
// All shapes are worked out once, in road axes: a = across the road (right is
// positive), h = height over its surface, s = metres along it.
import * as THREE from 'three';
import { once, List } from './share.js';
import { noiseTexture } from '../streets/materials.js';
import { section, LEAN, detailed } from './roads.js';
import { TUNNEL_LIGHT, LAMP_PITCH, LAMP_HEIGHT, LAMP_SIDE, OPEN_AIR, inTunnel } from './tunnel_light.js';

const PLAIN = 0, LINING = 1, RIBS = 2, STEEL = 3, TRACK = 4, EARTH = 5;   // surfaces
const BARS = 1, MESH = 2, GLASS = 3;                            // see-through panels
const CELL = 18, WALL = 2.2, SLANT = 4.2, SHELL = .55, HAUNCH = .35;
const clamp = (t, a = 0, b = 1) => Math.max(a, Math.min(b, t));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const key = (i, j) => i * 4096 + j;
const tone = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k).toArray();

const C = {
  lining: tone('#bdb8ac', 1.15), stripe: tone('#a8362e'), rim: tone('#c9c6bd', 1.2), walk: tone('#9a978f', 1.1),
  box: tone('#cbc3b0', 1.15), soffit: tone('#97938a'), front: tone('#b9b8b2', 1.1), dark: tone('#2b2c2d'),
  lamp: tone('#8d8f8e'), steel: tone('#9ca0a3'), concrete: tone('#b3ada0', 1.05), beam: tone('#a59f91'),
  louvre: [.4, .43, .42], iron: [.34, .375, .38], pane: [.155, .16, .168], ballast: tone('#6f675d'), railhead: tone('#6a5a50'), earth: tone('#7c7d55', 1.15),
};

// ---- geometry ---------------------------------------------------------------

/** Collects vertices { p, n, c, at:[s,a,h], m:[surface, port, lit, extra] }; polygons are fans. */
class Mesh {
  p = new List(); n = new List(); c = new List(); at = new List(); m = new List(); i = new List(Uint32Array);
  poly(vs, keep) {
    if (keep) for (const f of keep) { vs = cut(vs, f); if (vs.length < 3) return; }
    const k = this.p.length / 3, [a, b, d] = vs.length === 4 ? [vs[0], vs[1], vs[2]] : vs, q = vs[vs.length - 1];
    let x = [b.p[0]-a.p[0], b.p[1]-a.p[1], b.p[2]-a.p[2]], y = [d.p[0]-a.p[0], d.p[1]-a.p[1], d.p[2]-a.p[2]], N = cross(x, y);
    if (dot(N, N) < 1e-12 && vs.length > 3) { x = y; y = [q.p[0]-a.p[0], q.p[1]-a.p[1], q.p[2]-a.p[2]]; N = cross(x, y); }
    const l = Math.sqrt(dot(N, N)); if (l < 1e-7) return;
    N = N.map(v => v / l);
    // The winding has to agree with the normals that were given.
    const turn = a.n && dot(N, a.n) < 0;
    for (const v of vs) { this.p.all(v.p); this.n.all(v.n ?? N); this.c.all(v.c); this.at.all(v.at); this.m.all(v.m); }
    for (let j = 2; j < vs.length; j++) turn ? this.i.three(k, k+j, k+j-1) : this.i.three(k, k+j-1, k+j);
  }
  build(material, name) {
    if (!this.i.length) return null;
    const g = new THREE.BufferGeometry(); g.userData.tile = true;
    for (const [k, v, n] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['at', this.at, 3], ['make', this.m, 4]]) g.setAttribute(k, v.attribute(n));
    g.setIndex(this.i.index());
    const mesh = new THREE.Mesh(g, material); mesh.name = name; return mesh;
  }
}
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const lerp = (u, v, t) => { const o = {}; for (const k in u) o[k] = Array.isArray(u[k]) ? u[k].map((x, i) => mix(x, v[k][i], t)) : u[k] == null ? null : mix(u[k], v[k], t); return o; };
/** The part of a polygon where f > 0. */
function cut(vs, f) {
  const d = vs.map(f), out = [];
  if (d.every(v => v > 0)) return vs;
  for (let i = 0; i < vs.length; i++) {
    const j = (i + 1) % vs.length;
    if (d[i] > 0) out.push(vs[i]);
    if (d[i] > 0 !== d[j] > 0) out.push(lerp(vs[i], vs[j], d[i] / (d[i] - d[j])));
  }
  return out;
}
/** A point of a cross-section; the normal is given in road axes too. */
function at(q, a, h, c, m, na, nh) {
  const v = { p: [q.x + q.nx*a, q.y + h, q.z + q.nz*a], n: null, c, at: [q.s, a, h], m };
  if (na != null) { const l = Math.hypot(q.nx*na, nh, q.nz*na) || 1; v.n = [q.nx*na/l, nh/l, q.nz*na/l]; }
  return v;
}
function between(a, b, t) {
  const o = {};
  for (const k of ['x', 'y', 'z', 'nx', 'nz', 'dx', 'dz', 'half', 's', 'port', 'crown', 'H', 'depth', 'left', 'right', 'top']) o[k] = mix(a[k] ?? 0, b[k] ?? 0, t);
  return o;
}

// ---- lines ------------------------------------------------------------------

/** One line of cross-sections for each unbroken piece of a layered way. */
/** Where a tunnel comes out straight onto a bridge the data has no mouth: measure the way out from there. */
function daylight(ways) {
  const spot = p => Math.round(p[0]) + ',' + Math.round(p[2]), ends = new Map(), rows = [...ways.values()].flat();
  const count = (p, k) => { const e = ends.get(spot(p)) ?? [0, 0]; e[k]++; ends.set(spot(p), e); };
  for (const r of rows) for (const p of [r[6][0], r[6].at(-1)]) count(p, r[1] < 0 ? 0 : 1);
  for (const r of rows) if (r[1] < 0) for (const path of [r[6], [...r[6]].reverse()]) {
    const e = ends.get(spot(path[0])); if (!(path[0][4] > 1 && e[0] === 1 && e[1])) continue;
    let d = 0; path.forEach((p, k) => { if (k) d += Math.hypot(p[0]-path[k-1][0], p[2]-path[k-1][2]); p[4] = Math.min(p[4] ?? 100, d); });
  }
}
function trace(tiles, facts) {
  const ways = new Map(), out = [];
  for (const t in tiles) for (const r of tiles[t]) if (r[1] && r[6].length > 1) (ways.get(r[7]) ?? ways.set(r[7], []).get(r[7])).push(r);
  daylight(ways);
  for (const rows of ways.values()) {
    rows.sort((a, b) => a[10] - b[10]);
    let line = null;
    for (const r of rows) {
      const [w, layer, name, lanes, cls, one, path, way, before, after, phase, seam] = r;
      const S = path.map((_, k) => ({ ...section(path, k, before, after, w, seam, layer), s: 0, port: path[k][4] ?? 100 }));
      let s = phase; S.forEach((q, k) => { if (k) s += Math.hypot(q.x-S[k-1].x, q.z-S[k-1].z); q.s = s; });
      const segs = path.slice(1).map((_, k) => ({ rails: r.rails?.[k+1] ?? 0, top: r.tops?.[k+1] ?? 5.8 }));
      const end = line?.S.at(-1);
      if (end && Math.hypot(end.x-S[0].x, end.z-S[0].z) < .02) { line.S.push(...S.slice(1)); line.segs.push(...segs); line.rows.push(r); }
      else out.push(line = { way, layer, name, lanes, cls, one: !!one, w, S, segs, rows: [r] });
    }
  }
  for (const l of out) {
    l.len = l.S.at(-1).s - l.S[0].s;
    // Of a long tunnel a single square sees only a part: what the whole of it decides is written down.
    const m = (l.S[0].s + l.S.at(-1).s) / 2; l.known = facts?.[l.way]?.find(f => f[0] <= m && m <= f[1]);
  }
  return out;
}
/** The cross-section d metres from one end of a line. */
function from(line, end, d) {
  const S = end ? [...line.S].reverse() : line.S;
  let k = 1, s = 0, l = 0;
  for (; k < S.length; k++) { l = Math.hypot(S[k].x-S[k-1].x, S[k].z-S[k-1].z); if (s + l >= d || k === S.length-1) break; s += l; }
  return between(S[k-1], S[k], l ? clamp((d - s) / l, -9, 1) : 0);
}
/** More cross-sections where the given ones lie far apart. */
function refine(line, step) {
  const S = [line.S[0]], segs = [];
  for (let k = 1; k < line.S.length; k++) {
    const a = line.S[k-1], b = line.S[k], n = Math.max(1, Math.ceil((b.s - a.s) / step));
    for (let j = 1; j <= n; j++) { S.push(j === n ? b : between(a, b, j / n)); segs.push(line.segs[k-1]); }
  }
  line.S = S; line.segs = segs;
}
/** No value may exceed its neighbour by more than slope metres per metre. */
function gentle(S, field, slope) {
  for (let k = 1; k < S.length; k++) S[k][field] = Math.min(S[k][field], S[k-1][field] + slope * Math.abs(S[k].s - S[k-1].s));
  for (let k = S.length-2; k >= 0; k--) S[k][field] = Math.min(S[k][field], S[k+1][field] + slope * Math.abs(S[k].s - S[k+1].s));
}

// ---- tunnels ----------------------------------------------------------------

const vaultTop = (q, a) => WALL + (q.crown - WALL) * Math.sqrt(Math.max(0, 1 - (a / q.H) ** 2));
/** The inside of a vault from the left foot over the crown to the right foot: [a, h, normal a, normal h]. */
function vault(q, n) {
  const R = q.crown - WALL, out = [[-q.H, -.3, 1, 0], [-q.H, WALL, 1, 0]];
  for (let k = 1; k < n; k++) { const t = Math.PI * (1 - k / n), c = Math.cos(t), s = Math.sin(t); out.push([q.H*c, WALL + R*s, -c / q.H, -s / R]); }
  out.push([q.H, WALL, -1, 0], [q.H, -.3, -1, 0]);
  for (const p of out) { const l = Math.hypot(p[2], p[3]); p[2] /= l; p[3] /= l; }
  return out;
}
function boxed(q) {
  const W = q.half + .56, t = q.top, e = t - HAUNCH;
  return [[-W, -.3, 1, 0], [-W, e, 1, 0], [-W + HAUNCH, t, 0, -1], [W - HAUNCH, t, 0, -1], [W, e, -1, 0], [W, -.3, -1, 0]];
}

function tunnels(lines, api, put) {
  const road = api.road, ground = api.height, grid = new Map(), bored = lines.filter(l => l.layer < 0);
  for (const l of bored) {
    const deep = Math.max(...l.S.map(q => q.port));
    let low = 0; for (const q of l.S) if (q.port > 15 && api.base(q.x, q.z) - q.y < 7) low++;
    l.arch = l.w >= 4.5 && deep >= 45 && low < l.S.length * .45;
  }
  // What goes on inside a hill keeps its vault, however thin the cover gets.
  for (let again = true; again;) {
    again = false;
    for (const l of bored) if (!l.arch && l.w >= 4.5 && bored.some(o => o.arch && [l.S[0], l.S.at(-1)].some(q => q.port > 20 && [o.S[0], o.S.at(-1)].some(p => Math.hypot(p.x-q.x, p.z-q.z) < 1)))) l.arch = again = true;
  }
  for (const l of bored) {
    if (l.known) l.arch = !!l.known[2];
    const deep = l.known?.[3] ?? Math.max(...l.S.map(q => q.port));
    l.deep = deep;
    l.lit = l.arch ? 1 : deep > 20 ? .6 : 0;
    l.soft = l.arch ? 1 : .45;
    for (const r of l.rows) r.bore = { lit: l.lit, soft: l.soft };
    if (l.arch) refine(l, 6);
    for (const q of l.S) {
      q.H = q.half + .95;
      // A street that runs close beside the tunnel, a little higher, takes part of its walkway.
      if (l.w >= 4.5 && q.port > 4) for (let o = .15; o < .95; o += .2) if ([-1, 1].some(s => { const y = road.lane(q.x + q.nx*s*(q.half + o), q.z + q.nz*s*(q.half + o), .05); return y !== null && y > q.y + .4 && y < q.y + 5.5; })) { q.H = q.half + Math.max(.12, o - .1); break; }
      q.crown = WALL + clamp(q.H * .95, 3.3, 5.6);
      q.top = 5.8;
      if (l.arch) for (const s of [-.6, 0, .6]) q.crown = Math.min(q.crown, road.room(q.x + q.nx*s*q.H, q.z + q.nz*s*q.H, q.y, l.way, q.crown + SHELL) - (s ? .2 : SHELL));
      // Thin cover: a flatter vault, so that no hump shows in the streets above.
      if (l.arch && q.port > 14) q.crown = Math.min(q.crown, Math.max(5.7, Math.min(...[-.5, 0, .5].map(s => api.base(q.x + q.nx*s*q.H, q.z + q.nz*s*q.H))) - q.y - SHELL - .3));
    }
    gentle(l.S, 'H', .15);
    if (l.arch) gentle(l.S, 'crown', .12);
    else l.segs.forEach((g, k) => { l.S[k].top = Math.min(l.S[k].top, g.top); l.S[k+1].top = Math.min(l.S[k+1].top, g.top); });
    for (let k = 1; k < l.S.length; k++) {
      const a = l.S[k-1], b = l.S[k], R = Math.max(a.half, b.half) + 5, seg = { l, a, b, dx: b.x-a.x, dz: b.z-a.z };
      seg.inv = 1 / Math.max(1e-6, seg.dx**2 + seg.dz**2);
      for (let i = Math.floor((Math.min(a.x, b.x) - R) / CELL); i <= Math.floor((Math.max(a.x, b.x) + R) / CELL); i++)
        for (let j = Math.floor((Math.min(a.z, b.z) - R) / CELL); j <= Math.floor((Math.max(a.z, b.z) + R) / CELL); j++) {
          const id = key(i, j); (grid.get(id) ?? grid.set(id, []).get(id)).push(seg);
        }
    }
  }
  const EMPTY = [], segsAt = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? EMPTY;
  // How deep a point lies inside any other tunnel, in metres; negative outside.
  function inside(x, y, z, way, slack = 0) {
    let best = -9;
    for (const s of segsAt(x, z)) {
      if (s.l.way === way) continue;
      const u = ((x-s.a.x)*s.dx + (z-s.a.z)*s.dz) * s.inv, t = clamp(u);
      const over = Math.max(0, -u, u - 1) / Math.sqrt(s.inv);
      if (over > slack && (u < 0 && s.a === s.l.S[0] || u > 1 && s.b === s.l.S.at(-1))) continue;
      const h = y - mix(s.a.y, s.b.y, t); if (h < -.6 || h > 9) continue;
      const d = Math.hypot(x-s.a.x-s.dx*t, z-s.a.z-s.dz*t), H = mix(s.a.H, s.b.H, t), top = mix(s.a.crown, s.b.crown, t);
      const g = !s.l.arch ? Math.min(mix(s.a.half, s.b.half, t) + .56 - d, mix(s.a.top, s.b.top, t) - h)
        : h < WALL ? H - d : (1 - Math.hypot(d / H, (h - WALL) / (top - WALL))) * Math.min(H, top - WALL);
      best = Math.max(best, g);
    }
    return best;
  }
  // The shell of a tube is wider than its road, and may be all that reaches into the next one.
  const crowded = (a, b, way) => [a, b].some(q => [-q.H - 1.2, -q.half, 0, q.half, q.H + 1.2].some(s => segsAt(q.x + q.nx*s, q.z + q.nz*s).some(t => t.l.way !== way && Math.abs(t.a.y - q.y) < 9)));
  // What the ground has to leave open.
  road.bore = (x, z, reach) => {
    let y = null, best = Infinity, ceil = 0, arch = false;
    for (const s of segsAt(x, z)) {
      const u = ((x-s.a.x)*s.dx + (z-s.a.z)*s.dz) * s.inv, t = clamp(u), d = Math.hypot(x-s.a.x-s.dx*t, z-s.a.z-s.dz*t);
      if (u < 0 && s.a.port < .05 || u > 1 && s.b.port < .05) continue;
      if (d < best && d < mix(s.a.half, s.b.half, t) + reach + (s.l.arch ? .7 : 0)) { best = d; y = mix(s.a.y, s.b.y, t); arch = s.l.arch; ceil = s.l.arch ? mix(s.a.crown, s.b.crown, t) + .35 : 5.75; }
    }
    return y === null ? null : { y, ceil, arch };
  };

  for (const l of bored) {
    const make = (kind, q, extra = 0) => [kind, q.port * l.soft, l.lit, extra], free = v => .03 - inside(...v.p, l.way);
    for (let k = 1; k < l.S.length; k++) {
      const a = l.S[k-1], b = l.S[k], seg = l.segs[k-1], mx = (a.x+b.x)/2, mz = (a.z+b.z)/2;
      if (l.arch) put(mx, mz, (out, near) => archPiece(out, near, l, a, b, make, crowded(a, b, l.way) ? [free] : null));
      else put(mx, mz, (out, near) => boxPiece(out, near, l, a, b, seg, make));
    }
    for (const end of [0, 1]) {
      const q = end ? l.S.at(-1) : l.S[0];
      if (q.port > .05) {
        // Inside a hill a smaller tube opens into a larger one: a wall closes the difference.
        // The tube runs a little into the next one, which may turn away from it.
        if (l.arch) { const a = end ? l.S.at(-2) : l.S[1], r = between(a, q, 1 + 2.4 / Math.max(.5, Math.abs(q.s - a.s))); put(q.x, q.z, (out, near) => archPiece(out, near, l, ...(end ? [q, r] : [r, q]), make, [free], true)); }
        if (l.arch && bored.some(o => o !== l && [o.S[0], o.S.at(-1)].some(p => Math.hypot(p.x-q.x, p.z-q.z) < 1))) put(q.x, q.z, out => backing(out, l, q, end ? 1 : -1, make));
        put(q.x, q.z, (out, near) => near && endPlate(out, l, q, make, v => inside(...v.p, l.way, 2.5) + .06));
      } else {
        // Two roads that merge right at the mouth leave a wedge open in front of it.
        const w = end ? 1 : -1, spot = (d, a) => [q.x + q.dx*w*d + q.nx*a, q.z + q.dz*w*d + q.nz*a], wide = q.half - .4;
        if ([-1, 1].some(s => road.lane(...spot(.6, s*wide), 0) === null)) put(q.x, q.z, out => out.solid.poly([[-.3, -q.H], [-.3, q.H], [3.2, q.H], [3.2, -q.H]].map(([d, a]) => { const [x, z] = spot(d, a); return { p: [x, q.y - .05, z], n: [0, 1, 0], c: C.dark, at: [d, a, 0], m: [PLAIN, OPEN_AIR, 0, 0] }; })));
        put(q.x, q.z, (out, near) => l.arch ? archMouth(out, near, l, end, make) : boxMouth(out, near, l, end, make));
      }
    }
  }

  function archPiece(out, near, l, a, b, make, others, inner) {
    const n = near ? 16 : 8, solid = out.solid, parts = others ? Math.ceil((b.s - a.s) / 1.4) : 1;
    // The mouth is cut on a slant: the feet reach further out than the crown.
    const slope = v => v.m[1] - SLANT * clamp(v.rise[0] / 7) ** 1.2 + .001, slant = Math.min(a.port, b.port) < SLANT;
    const keep = [...(slant ? [slope] : []), ...(others ?? [])], cutter = keep.length ? keep : null;
    // The tube shows from outside where the hill does not cover it.
    const bare = !inner && [a, b].some(q => q.port < 16 || [-1, 0, 1].some(s => api.base(q.x + q.nx*s*q.H, q.z + q.nz*s*q.H) < q.y + q.crown + 1.4));
    const ring = (q, off) => vault(q, n).map(([x, h, na, nh]) => {
      const v = off ? at(q, x - na*off, h - nh*off, C.rim, [PLAIN, q.port < 14 ? q.port + OPEN_AIR : OPEN_AIR, 0, 0], -na, -nh) : at(q, x, h, C.lining, make(LINING, q, l.striped), na, nh);
      if (!off && h > WALL) v.at[2] = WALL + (h - WALL) * Math.max(1, (LAMP_HEIGHT + .75 - WALL) / (q.crown - WALL));
      v.rise = [h]; if (off) v.m[1] = q.port; return v;
    });
    for (let j = 0; j < parts; j++) {
      const p = parts === 1 ? a : between(a, b, j / parts), q = j === parts-1 ? b : between(a, b, (j+1) / parts);
      const u = ring(p), w = ring(q);
      for (let i = 1; i < u.length; i++) solid.poly([u[i-1], u[i], w[i], w[i-1]], cutter);
      if (bare) {
        const thick = r => SHELL + .6 * ease(7, 10, r.port), o = ring(p, thick(p)), e = ring(q, thick(q));
        // Outside there is daylight, so the depth behind the mouth is only used for the cut.
        const deep = Math.min(p.port, q.port) > 12, thin = [p, q].some(r => [-.6, 0, .6].some(s => api.base(r.x + r.nx*s*r.H, r.z + r.nz*s*r.H) < r.y + r.crown + SHELL + .4)), bare = deep && thin;
        const tint = v => { if (bare) { v.c = C.earth; v.m = [EARTH, OPEN_AIR, 0, 0]; } else if (deep) v.c = C.dark; };
        for (let i = 1; i < o.length; i++) { const face = clip([o[i-1], o[i], e[i], e[i-1]], cutter); if (face.length > 2) { for (const v of face) { v.m = [PLAIN, OPEN_AIR, 0, 0]; tint(v); } solid.poly(face); } }
        if (bare) for (const s of [-1, 1]) bank(solid, p, q, s, o, e);
      }
      if (others) { const F = (r, x) => at(r, x, -.07, C.dark, make(PLAIN, r)); solid.poly([F(p, -p.H), F(p, p.H), F(q, q.H), F(q, -q.H)]); }
      for (const s of [-1, 1]) {
        const F = (r, x, h, na, nh) => { const v = at(r, x*s, h, C.walk, make(PLAIN, r, 1.6), na*s, nh); v.rise = [0]; return v; };
        const e = r => r.half + .06;
        solid.poly([F(p, e(p)-.1, -.06, -1, 0), F(p, e(p)+.03, .22, -1, 0), F(q, e(q)+.03, .22, -1, 0), F(q, e(q)-.1, -.06, -1, 0)], others);
        solid.poly([F(p, e(p)+.03, .22, 0, 1), F(p, p.H, .24, 0, 1), F(q, q.H, .24, 0, 1), F(q, e(q)+.03, .22, 0, 1)], others);
        if (near) { // cable trays beside the lamps
          const x = s < 0 ? -1.15 : 2.1, G = (r, d, down) => at(r, x + d, vaultTop(r, x) - down, C.dark, make(STEEL, r));
          if (Math.min(p.port, q.port) > SLANT) solid.poly([G(p, -.14, .16), G(p, .14, .16), G(q, .14, .16), G(q, -.14, .16)], others);
        }
      }
    }
    if (near) lamps(out, l, a, b, make, others);
  }

  /** The slope beside a tube that stands higher than the ground around it. */
  function bank(solid, p, q, s, o, e) {
    const k = Math.round(o.length * (s < 0 ? .3 : .7)), top = [o[k], e[k]], feet = [];
    for (const [i, r] of [p, q].entries()) {
      const a = top[i].at[1], h = top[i].at[2]; let d = 0, g = 0;
      for (d = .5; d < 8; d += .5) { const x = r.x + r.nx*(a + s*d), z = r.z + r.nz*(a + s*d); g = api.base(x, z) - r.y; if (road.lane(x, z, .4) !== null && road.lane(x, z, .4) > r.y + .5) return; if (g > h - d*.75) break; }
      if (d >= 8) return;
      feet.push([a + s*(d + .4), Math.min(g, h) - .35]);
    }
    if (Math.max(top[0].at[2] - feet[0][1], top[1].at[2] - feet[1][1]) < .5) return;
    if (Math.abs(feet[0][0] - top[0].at[1] - feet[1][0] + top[1].at[1]) > 2.5) return;
    const m = [EARTH, OPEN_AIR, 0, 0], v = (r, a, h) => at(r, a, h, C.earth, m);
    const free = [v => .03 - inside(...v.p, null)], mid = (r, k, t) => v(r, mix(top[k].at[1], feet[k][0], t), mix(top[k].at[2], feet[k][1], t));
    // Small faces near a second tube, or the cut along its curved shell misses parts of them.
    const near = [p, q].some((r, k) => [0, .25, .5, .75, 1].some(t => inside(...mid(r, k, t).p, null) > -1.5)), n = near ? 12 : 4;
    for (let t = 0; t < n; t++) solid.poly([mid(p, 0, t/n), mid(p, 0, (t+1)/n), mid(q, 1, (t+1)/n), mid(q, 1, t/n)], free);
    for (const [k, r] of [p, q].entries()) {
      const end = [v(r, top[k].at[1], top[k].at[2]), v(r, ...feet[k]), v(r, top[k].at[1], feet[k][1])];
      // Most of these ends stand hidden between two pieces; none may stand in a tube.
      if (!near || ![[1/3, 1/3, 1/3], [.5, .5, 0], [.5, 0, .5], [0, .5, .5], [.1, .8, .1], [.1, .1, .8], [.8, .1, .1]].some(w => inside(...[0, 1, 2].map(i => w[0]*end[0].p[i] + w[1]*end[1].p[i] + w[2]*end[2].p[i]), null) > -.05)) solid.poly(end, free);
    }
  }

  function lamps(out, l, a, b, make, others) {
    for (let n = Math.ceil(a.s / LAMP_PITCH - .5); (n + .5) * LAMP_PITCH < b.s; n++) {
      const q = between(a, b, ((n + .5) * LAMP_PITCH - a.s) / (b.s - a.s)), h = l.arch ? Math.min(LAMP_HEIGHT, q.crown - .75) : q.top - .16;
      const p = at(q, LAMP_SIDE, h, C.lamp, make(STEEL, q)).p;
      if (q.port < 6 || others && inside(...p, l.way) > .4) continue;
      const box = (s, x, y) => [p[0] + q.dx*s + q.nx*x, p[1] + y, p[2] + q.dz*s + q.nz*x];
      brick(out.solid, box, .34, .19, 0, .13, C.lamp, make(STEEL, q), q);
      if (l.arch) brick(out.solid, box, .03, .03, .13, Math.max(.14, vaultTop(q, LAMP_SIDE) - h), C.dark, make(STEEL, q), q);
      out.glow.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, x]) => box(s*.3, x*.16, -.012)), [3.2, 1.75, .62]);
    }
  }

  function archMouth(out, near, l, end, make) {
    const n = near ? 16 : 8, foot = from(l, end, 0), way = end ? -1 : 1, out2 = [-foot.dx*way, 0, -foot.dz*way];
    const edge = vault(foot, n).map(([, h], i) => {
      const d = SLANT * clamp(h / 7) ** 1.2, q = from(l, end, d), [x, y, na, nh] = vault(q, n)[i];
      const v = o => ({ ...at(q, x - na*o, y - nh*o, C.rim, [PLAIN, OPEN_AIR, 0, 0]), n: out2 });
      return [v(0), v(SHELL)];
    });
    for (let i = 1; i < edge.length; i++) out.solid.poly([edge[i-1][0], edge[i-1][1], edge[i][1], edge[i][0]]);
    for (const s of [-1, 1]) { // the kerbs end in a step
      const F = (x, h) => ({ ...at(foot, x*s, h, C.walk, [PLAIN, OPEN_AIR, 0, 0]), n: out2 });
      out.solid.poly([F(foot.half+.06, -.05), F(foot.half+.09, .22), F(foot.H, .24), F(foot.H, -.05)]);
    }
    if (!near || l.one && end || l.lanes < 1) return;
    // A signal over every lane that leads in: a green arrow on a dark box.
    const q = from(l, end, 5.2), count = l.one ? l.lanes : Math.max(1, Math.round(l.lanes / 2)), wide = q.half * 2 / l.lanes, dx = -q.dx*way, dz = -q.dz*way;
    for (let k = 0; k < count; k++) {
      const x = (l.one ? -q.half + (k + .5) * wide : (k + .5) * wide) * way, c = at(q, x, 5.25, C.dark, make(STEEL, q)).p, top = Math.min(q.crown - .1, vaultTop(q, x));
      const P = (s, u, y) => [c[0] + dx*s + q.nx*u, c[1] + y, c[2] + dz*s + q.nz*u];
      brick(out.solid, P, .1, .36, 0, .72, C.dark, make(STEEL, q), q);
      brick(out.solid, P, .03, .03, .72, Math.max(.73, top - 5.25), C.lamp, make(STEEL, q), q);
      const green = [.12, 2.2, .75], f = (u, y) => P(.115, u, y);
      out.glow.push([f(-.045, .3), f(.045, .3), f(.045, .6), f(-.045, .6)], green);
      out.glow.push([f(0, .12), f(.17, .34), f(0, .28), f(-.17, .34)], green);
    }
  }

  function endPlate(out, l, q, make, hits) {
    const P = l.arch ? vault(q, 16) : boxed(q), rings = [-.05, .35, .8, 1.5, 2.6, 4.2, 6.5], flat = [q.dx, 0, q.dz];
    const v = ([x, h, na, nh], o) => ({ ...at(q, x - na*o, Math.max(-.3, h - nh*o), C.lining, make(LINING, q)), n: flat });
    for (let i = 1; i < P.length; i++) for (let r = 1; r < rings.length; r++) out.solid.poly([v(P[i-1], rings[r-1]), v(P[i-1], rings[r]), v(P[i], rings[r]), v(P[i], rings[r-1])], [hits]);
  }

  /** Behind the end of a wide tube: closes what the tubes that go on from there leave open. */
  function backing(out, l, q, way, make) {
    const P = vault(q, 16), rings = [1.12, .9, .7, .5, .3, .12, 0], back = q.dx*way*.9, side = q.dz*way*.9, flat = [-q.dx*way, 0, -q.dz*way];
    const v = ([x, h], k) => { const o = { ...at(q, x*k, (h - 2)*k + 2, C.dark, make(PLAIN, q)), n: flat }; o.p = [o.p[0] + back, o.p[1], o.p[2] + side]; return o; };
    for (let i = 1; i < P.length; i++) for (let r = 1; r < rings.length; r++) out.solid.poly([v(P[i-1], rings[r-1]), v(P[i], rings[r-1]), v(P[i], rings[r]), v(P[i-1], rings[r])], [v => .04 - inside(...v.p, l.way, 3)]);
  }

  function boxPiece(out, near, l, a, b, seg, make) {
    const { solid } = out, top = seg.top, rails = seg.rails, m = (kind, q, e = 0) => make(kind, q, e);
    const strip = (x1, h1, x2, h2, c, kind, extra) => solid.poly([at(a, x1(a), h1, c, m(kind, a, extra)), at(a, x2(a), h2, c, m(kind, a, extra)), at(b, x2(b), h2, c, m(kind, b, extra)), at(b, x1(b), h1, c, m(kind, b, extra))]);
    const beside = s => ground((a.x+b.x)/2 + a.nx*s*(a.half+2), (a.z+b.z)/2 + a.nz*s*(a.half+2));
    // A roof with neither walls nor ground beside it would only float.
    if (rails & 3 || Math.max(beside(1), beside(-1)) > a.y + 3.5) {
      strip(q => q.half + .56 - HAUNCH, top, q => HAUNCH - .56 - q.half, top, C.soffit, PLAIN);
      if (Math.max(ground(a.x, a.z), ground(b.x, b.z)) < Math.max(a.y, b.y) + top + .9) {
        const day = q => [PLAIN, OPEN_AIR, 0, 0], H = top + .32;
        for (const [x1, h1, x2, h2] of [[1.1, H, -1.1, H], [1.1, top - .9, 1.1, H], [-1.1, top - .9, -1.1, H]])
          solid.poly([a, a, b, b].map((q, i) => { const [x, h] = i === 0 || i === 3 ? [x1, h1] : [x2, h2]; return at(q, x + Math.sign(x)*q.half, h, C.front, day(q)); }));
      }
      if (near && l.lit) lamps(out, l, a, b, make);
    }
    for (const side of [-1, 1]) {
      const X = o => q => (q.half + o) * side;
      strip(X(-.04), -.06, X(.05), .15, C.walk, PLAIN); strip(X(.05), .15, X(.6), .16, C.walk, PLAIN);
      if (!(rails & (side < 0 ? 1 : 2))) continue;
      const e = top - HAUNCH;
      strip(X(.56), -.3, X(.56), e, C.box, l.lit ? LINING : RIBS, 8); strip(X(.56), e, X(.56 - HAUNCH), top, C.soffit, PLAIN);
      if (near) {
        // The ground is cut in triangles: a ledge closes the gap to it.
        strip(X(.5), -.1, X(1.7), -.1, C.walk, PLAIN);
      }
      // The outer side of a gallery beside an open carriageway: a low wall,
      // a window band, louvres and a roof edge leaning out, between posts.
      const mx = (a.x+b.x)/2 + a.nx*side*(a.half+5.5), mz = (a.z+b.z)/2 + a.nz*side*(a.half+5.5), open = road(mx, mz);
      if (open && !open.layer && open.d < open.w/2 && Math.abs(open.y - (a.y+b.y)/2) < 2.2) {
        const day = (o1, h1, o2, h2, c, kind = PLAIN) => solid.poly([[a, o1, h1], [a, o2, h2], [b, o2, h2], [b, o1, h1]].map(([q, o, h]) => at(q, X(o)(q), h, c, [kind, OPEN_AIR, 0, 0])));
        day(.72, -.4, .72, 1.05, C.front); day(.7, 1.05, .7, 2.05, C.pane, STEEL); day(.72, 2.05, .72, 4.5, C.louvre, STEEL);
        for (const y of near ? [2.5, 2.95, 3.4, 3.85, 4.3] : []) day(.74, y, .74, y+.08, C.iron, STEEL);
        day(.72, 4.5, 2.1, 5.85, C.louvre, STEEL); day(2.1, 5.86, .72, 5.8, C.front);
        for (let n = Math.ceil(a.s / 4); n * 4 < b.s; n++) {
          const p = between(a, b, (n*4 - a.s) / (b.s - a.s)), q = between(a, b, clamp((n*4 + .22 - a.s) / (b.s - a.s)));
          for (const [u, v, y1, y2] of [[.86, .86, -.4, 4.5], [.86, 2.16, 4.4, 5.8]]) solid.poly([at(p, X(u)(p), y1, C.iron, [STEEL, OPEN_AIR, 0, 0]), at(p, X(v)(p), y2, C.iron, [STEEL, OPEN_AIR, 0, 0]), at(q, X(v)(q), y2, C.iron, [STEEL, OPEN_AIR, 0, 0]), at(q, X(u)(q), y1, C.iron, [STEEL, OPEN_AIR, 0, 0])]);
        }
      }
    }
  }

  function boxMouth(out, near, l, end, make) {
    const q = from(l, end, 0), seg = end ? l.segs.at(-1) : l.segs[0], way = end ? -1 : 1, top = q.top, day = [PLAIN, OPEN_AIR, 0, 0];
    if (!(seg.rails & 3)) return;
    const ox = -q.dx*way, oz = -q.dz*way, W = q.half + .56;
    // A road on top runs over the wall, not through it; soil ends behind it.
    let over = top + 1.1;
    for (const s of [-1, -.5, 0, .5, 1]) for (const d of [.3, 1.2, 2.5]) {
      const x = q.x - ox*d + q.nx*s*q.half, z = q.z - oz*d + q.nz*s*q.half, r = road(x, z);
      over = Math.max(over, Math.min(top + 2.4, (r && !r.layer && r.d < r.w/2 + 2 && r.y > q.y + 4 ? r.y - .1 : ground(x, z) + .2) - q.y));
    }
    const P = (s, x, h) => [q.x + ox*s + q.nx*x, q.y + h, q.z + oz*s + q.nz*x];
    slab(out.solid, P, -.35, .12, -W - .8, W + .8, top - .02, over, C.front, day, q);
    slab(out.solid, P, -.42, .2, -W - .9, W + .9, over, over + .14, C.rim, day, q);
    for (const s of [-1, 1]) {
      // The walkway slopes down in front of the opening.
      out.solid.poly([[0, .02, .16], [0, .7, .16], [.7, .7, -.4], [.7, .02, -.4]].map(([d, x, h]) => ({ p: P(d, s*(q.half + x), h), n: null, c: C.walk, at: [d, 0, h], m: day })));
      out.solid.poly([[W, top - HAUNCH], [W, top], [W - HAUNCH, top]].map(([x, h]) => ({ p: P(0, s*x, h), n: null, c: C.front, at: [0, 0, h], m: day })));
      const jamb = P(0, s*(W + .4), 0), side = road.lane(jamb[0], jamb[2], .2);
      if (side !== null && Math.abs(side - q.y) < 3) continue;
      slab(out.solid, P, -.35, .12, s*W, s*(W + .8), -.4, top, C.front, day, q);
      // Wing walls hold the slope back on both sides of the opening.
      let reach = 0;
      for (let d = 1.5; d <= 9; d += 1.5) {
        const x = s*(W + .8 + d*.2), p = P(d, x, 0), g = P(d, x + s*3, 0);
        if (!road.clearRail(p[0], p[2], q.y, 0, l.way) || road.lane(p[0], p[2], .3) !== null || ground(g[0], g[2]) < q.y + .9) break;
        reach = d;
      }
      if (reach < 2) continue;
      const w = (d, o, h) => ({ p: P(d, s*(W + .5 + d*.2 + o), h), n: null, c: C.front, at: [d, 0, h], m: [RIBS, OPEN_AIR, 0, 0] }), low = mix(over, 1.1, reach / 9);
      out.solid.poly([w(0, 0, -.4), w(0, 0, over), w(reach, 0, low), w(reach, 0, -.4)]);
      out.solid.poly([w(0, .4, -.4), w(0, .4, over), w(reach, .4, low), w(reach, .4, -.4)]);
      out.solid.poly([w(0, -.06, over), w(0, .46, over), w(reach, .46, low), w(reach, -.06, low)].map(v => ({ ...v, c: C.rim, m: day })));
      out.solid.poly([w(reach, 0, -.4), w(reach, 0, low), w(reach, .4, low), w(reach, .4, -.4)].map(v => ({ ...v, m: day })));
    }
  }
}
const clip = (vs, keep) => { for (const f of keep ?? []) { vs = cut(vs, f); if (vs.length < 3) return vs; } return vs.map(v => ({ ...v })); };

/** A box around the axis of P(s, x, y): half length, half width, bottom, top. */
function brick(mesh, P, s, x, lo, hi, c, m, q) { slab(mesh, P, -s, s, -x, x, lo, hi, c, m, q); }
function slab(mesh, P, s0, s1, x0, x1, lo, hi, c, m, q) {
  const v = (s, x, y) => ({ p: P(s, x, y), n: null, c, at: [(q?.s ?? 0) + s + x, x, y], m });
  for (const [s, x] of [[s0, 0], [s1, 0], [0, x0], [0, x1]].map(([s, x], i) => i < 2 ? [s, null] : [null, x]))
    mesh.poly(s !== null ? [v(s, x0, lo), v(s, x0, hi), v(s, x1, hi), v(s, x1, lo)] : [v(s0, x, lo), v(s0, x, hi), v(s1, x, hi), v(s1, x, lo)]);
  for (const y of [lo, hi]) mesh.poly([v(s0, x0, y), v(s0, x1, y), v(s1, x1, y), v(s1, x0, y)]);
}
function tube(mesh, x, z, r0, r1, lo, hi, c, m, sides = 14) {
  for (let i = 0; i < sides; i++) {
    const v = (k, r, y) => { const t = k / sides * Math.PI * 2; return { p: [x + Math.cos(t)*r, y, z + Math.sin(t)*r], n: [Math.cos(t), 0, Math.sin(t)], c, at: [t*r0, 0, y - hi + 6], m }; };
    mesh.poly([v(i, r0, lo), v(i, r1, hi), v(i+1, r1, hi), v(i+1, r0, lo)]);
  }
}

// ---- bridges ----------------------------------------------------------------

const DAY = kind => [kind, OPEN_AIR, 0, 0];

function styleOf(line, data) {
  const n = data.ways?.[line.way]; return dress(line, n != null ? data.styles[n] : {});
}
function dress(line, s) {
  const fast = /motorway|trunk|_link/.test(line.cls), long = line.len > 38;
  const type = s.type ?? (long ? 'girders' : 'slab');
  return { ...s, type, depth: s.depth ?? (type === 'slab' ? 1 : 2.1), edge: clamp(s.edge ?? .55, .3, 1.3),
    girders: clamp(s.girders || Math.round(line.w / 2), 2, 7), colour: tone(s.colour ?? '#b3ada0', 1.1), beam: tone(s.beam ?? s.colour ?? '#a59f91', 1.1), stone: tone(s.pier?.colour ?? '#aba598', 1.1),
    rail: { type: s.rail?.type ?? 'horizontal_tubes', h: s.rail?.h ?? 1.1, colour: tone(s.rail?.colour ?? '#9ca1a3') },
    barrier: s.barrier ?? (fast ? 'steel' : 'none'), walk: s.walk ?? 0, pier: s.pier ?? null, metal: /steel|truss/.test(type), long };
}

function bridges(lines, data, api, solids, put) {
  const road = api.road, ground = api.height, decks = lines.filter(l => l.layer > 0), ends = new Map();
  const spot = q => Math.round(q.x * 5) + ',' + Math.round(q.z * 5);
  for (const l of decks) for (const q of [l.S[0], l.S.at(-1)]) ends.set(spot(q), (ends.get(spot(q)) ?? 0) + 1);
  // The highest lane that passes under this point, or null.
  function below(x, z, y, reach) {
    let best = null;
    const lane = road.lane(x, z, reach), deck = road.deck(x, z, reach);
    for (const v of [lane, deck]) if (v !== null && v < y - 3.4) best = Math.max(best ?? -Infinity, v);
    return best;
  }
  const blocked = (x, z, y) => below(x, z, y, 1.5) !== null || (road.lane(x, z, 1.5) ?? -99) > y - 3.4;

  for (const l of decks) {
    const T = l.style = styleOf(l, data);
    refine(l, 6);
    for (const [side, name] of [[-1, 'left'], [1, 'right']]) {
      const want = .78 + clamp(T.walk, 0, 1.3);
      for (const q of l.S) q[name] = road.clearRail(q.x + q.nx*side*(q.half + want), q.z + q.nz*side*(q.half + want), q.y, 1, l.way) ? want : .64;
      gentle(l.S, name, .12);
    }
    for (const q of l.S) {
      q.depth = T.depth;
      for (const s of [-1, -.5, 0, .5, 1]) { const v = below(q.x + q.nx*s*q.half, q.z + q.nz*s*q.half, q.y, 1.2); if (v !== null) q.depth = Math.min(q.depth, q.y - v - 4.45); }
      q.depth = Math.max(.55, q.depth);
    }
    gentle(l.S, 'depth', .07);
    for (let k = 1; k < l.S.length; k++) { const a = l.S[k-1], b = l.S[k], seg = l.segs[k-1]; put((a.x+b.x)/2, (a.z+b.z)/2, (out, near) => deckPiece(out, near, T, a, b, seg.rails)); }
    const free = [l.S[0], l.S.at(-1)].map(q => q.port < 1.5 && ends.get(spot(q)) < 2);
    free.forEach((ok, end) => ok && abutment(l, end, T));
    if (/arch/.test(T.type)) arch(l.S, T, l.way); else piers(l, T, free);
  }

  function piers(l, T, free) {
    const P = T.pier, gap = clamp(P?.spacing || (T.type === 'slab' ? 17 : 29), 9, 36);
    if (!P && l.len < 45) return;
    const S = l.S, s0 = S[0].s, n = Math.max(1, Math.round(l.len / gap)), spots = [];
    for (let k = free[0] ? 1 : 0; k < n; k++) spots.push(s0 + l.len * k / n);
    for (const s of spots) {
      let found = null;
      for (const d of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 8, -8, 10, -10]) {
        if (Math.abs(d) > gap * .4 || s + d < s0 + 2 && free[0] || s + d > S.at(-1).s - 3) continue;
        let k = 1; while (k < S.length-1 && S[k].s < s + d) k++;
        const q = between(S[k-1], S[k], clamp((s + d - S[k-1].s) / Math.max(.01, S[k].s - S[k-1].s))), cols = columns(q, T, P);
        q.port ||= S[k].port;
        if (cols.some(c => blocked(q.x + q.nx*c, q.z + q.nz*c, q.y))) continue;
        const low = Math.min(...cols.map(c => ground(q.x + q.nx*c, q.z + q.nz*c)));
        if (q.y - q.depth - low < 1.8) continue;
        found = { q, cols, low }; break;
      }
      if (!found) continue;
      const { q, cols } = found, shape = P?.shape ?? 'square', big = cols.length === 1, w = clamp(P?.width ?? (big ? q.half*.55 : 1.1), .5, shape === 'wall' ? 7 : 3.6);
      const thick = shape === 'wall' ? .9 : big ? 1.5 : Math.min(w, 1.2), cap = P?.cap ?? big;
      for (const c of cols) {
        const x = q.x + q.nx*c, z = q.z + q.nz*c, y0 = ground(x, z) - 1, y1 = q.y - q.depth - .1;
        if (shape === 'round') solids.addCircle(x, z, w/2, y0, y1, 'barrier');
        else solids.addRing([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, a]) => [x + q.dx*s*thick/2 + q.nx*a*w/2, z + q.dz*s*thick/2 + q.nz*a*w/2]), y0, y1, 'barrier');
      }
      put(q.x, q.z, (out, near) => pier(out, near, q, cols, T, shape, w, thick, cap));
    }
  }
  function columns(q, T, P) {
    const n = P?.per_row ? Math.min(P.per_row, Math.max(1, Math.floor(q.half * 2 / 2.6))) : q.half > 5.5 ? 2 : 1, wide = q.half * (n > 2 ? 1.6 : 1.1);
    return Array.from({ length: n }, (_, k) => n === 1 ? 0 : (k / (n - 1) - .5) * wide);
  }
  function pier(out, near, q, cols, T, shape, w, thick, cap) {
    const under = -q.depth, m = DAY(PLAIN), head = cap ? Math.min(1.25, .5 + w*.25) : .3, c = T.stone, mesh = out.solid;
    const P = (s, x, h) => [q.x + q.dx*s + q.nx*x, q.y + h, q.z + q.dz*s + q.nz*x];
    if (cap) { // a hammerhead: its underside rises to both sides
      const X = q.half + Math.min(q.left, q.right) - .55, I = Math.max(Math.abs(cols[0]), 0) + w*.5 + .15, S = thick/2 + .12;
      const v = (s, x, h) => ({ p: P(s, x, h), n: null, c, at: [x, x, h + 4], m });
      for (const s of [-S, S]) mesh.poly([v(s, -X, under), v(s, X, under), v(s, X, under - head*.4), v(s, I, under - head), v(s, -I, under - head), v(s, -X, under - head*.4)]);
      for (const k of [-1, 1]) { mesh.poly([v(-S, k*X, under), v(S, k*X, under), v(S, k*X, under - head*.4), v(-S, k*X, under - head*.4)]); mesh.poly([v(-S, k*X, under - head*.4), v(S, k*X, under - head*.4), v(S, k*I, under - head), v(-S, k*I, under - head)]); }
      mesh.poly([v(-S, -I, under - head), v(S, -I, under - head), v(S, I, under - head), v(-S, I, under - head)]);
      mesh.poly([v(-S, -X, under), v(S, -X, under), v(S, X, under), v(-S, X, under)]);
    }
    for (const x of cols) {
      const px = q.x + q.nx*x, pz = q.z + q.nz*x, low = ground(px, pz) - 1.5 - q.y, up = under - (cap ? head : 0) + .02;
      if (shape === 'round') tube(mesh, px, pz, w/2, w/2, q.y + low, q.y + up, c, m, near ? 16 : 8);
      else {
        const v = (s, a, h, k) => ({ p: P(s*thick/2, x + a*w/2*k, h), n: null, c, at: [s*thick/2 + a*w/2, 0, h - up + 6], m: shape === 'wall' ? DAY(RIBS) : m }), top = shape === 'tapered' ? 1 : 1, foot = shape === 'tapered' ? .62 : 1;
        for (const [s1, a1, s2, a2] of [[-1, -1, -1, 1], [1, -1, 1, 1], [-1, -1, 1, -1], [-1, 1, 1, 1]]) mesh.poly([v(s1, a1, low, foot), v(s1, a1, up, top), v(s2, a2, up, top), v(s2, a2, low, foot)]);
        if (near && !cap) slab(mesh, P, -thick*.32, thick*.32, x - w*.3, x + w*.3, up, under + .2, C.dark, DAY(STEEL), q);
      }
    }
  }

  function abutment(l, end, T) {
    const q = from(l, end, 1.1), way = end ? 1 : -1, far = from(l, end, 5); // way: from the bridge onto the ground
    const X = [-(q.half + q.left), q.half + q.right], drop = Math.min(...[-1, 0, 1].map(s => ground(far.x + far.nx*s*far.half, far.z + far.nz*s*far.half))) - q.y;
    if (drop > -.9 || [-1, -.5, 0, .5, 1].some(s => blocked(q.x + q.nx*s*q.half, q.z + q.nz*s*q.half, q.y))) return;
    const P = (s, x, h) => [q.x + q.dx*s*way + q.nx*x, q.y + h, q.z + q.dz*s*way + q.nz*x], low = Math.max(-26, drop - 4), kind = T.ribbed ? RIBS : PLAIN, c = T.colour;
    const lane = p => road.lane(p[0], p[2], .5) !== null && road.lane(p[0], p[2], .5) < q.y - 3 || !road.clearRail(p[0], p[2], q.y, 1, l.way);
    const wings = [0, 1].map(i => { let reach = 0; for (let d = 1.5; d <= 7.5; d += 1.5) { if (lane(P(d, X[i] + (i ? .3 : -.3), 0))) break; reach = d; } return reach; });
    const base = P(0, 0, 0);
    solids.addSegment(...[X[0], X[1]].flatMap(x => { const p = P(-.05, x, 0); return [p[0], p[2]]; }), q.y + low, q.y - .6, 'barrier');
    put(base[0], base[2], out => {
      const v = (s, x, h, k = kind, col = c) => ({ p: P(s, x, h), n: null, c: col, at: [s + x, 0, h], m: DAY(k) }), mesh = out.solid;
      mesh.poly([v(0, X[0], low), v(0, X[0], -.3), v(0, X[1], -.3), v(0, X[1], low)]);
      mesh.poly([v(-.55, X[0], -q.depth - .02, PLAIN), v(0, X[0], -q.depth - .02, PLAIN), v(0, X[1], -q.depth - .02, PLAIN), v(-.55, X[1], -q.depth - .02, PLAIN)]);
      mesh.poly([v(-.55, X[0], -q.depth - .02, PLAIN), v(-.55, X[1], -q.depth - .02, PLAIN), v(-.55, X[1], -q.depth - .6, PLAIN), v(-.55, X[0], -q.depth - .6, PLAIN)]);
      mesh.poly([v(-.55, X[0], -q.depth - .6, PLAIN), v(-.55, X[1], -q.depth - .6, PLAIN), v(0, X[1], -q.depth - 1.1, PLAIN), v(0, X[0], -q.depth - 1.1, PLAIN)]);
      wings.forEach((d, i) => {
        if (d < 1.4) return;
        const x = X[i], o = i ? -.35 : .35, end2 = Math.max(low, -2.2), slope = q.grade ?? 0;
        for (const u of [0, o]) mesh.poly([v(0, x + u, low), v(0, x + u, .1), v(d, x + u, .1 + slope*d), v(d, x + u, end2)]);
        mesh.poly([v(0, x, .1, PLAIN), v(0, x + o, .1, PLAIN), v(d, x + o, .1, PLAIN), v(d, x, .1, PLAIN)]);
        mesh.poly([v(d, x, end2, PLAIN), v(d, x, .1, PLAIN), v(d, x + o, .1, PLAIN), v(d, x + o, end2, PLAIN)]);
      });
    });
  }

  // A concrete or stone arch from slope to slope, with columns or a solid wall on it.
  function arch(S, T) {
    const s0 = S[0].s, L = S.at(-1).s - s0, stone = T.type === 'stone_arch', A = 2.2, B = L - 2.2;
    const where = s => { let k = 1; while (k < S.length-1 && S[k].s < s0 + s) k++; return between(S[k-1], S[k], clamp((s0 + s - S[k-1].s) / Math.max(.01, S[k].s - S[k-1].s))); };
    const e0 = where(A), e1 = where(B), foot = Math.min(e0.y - ground(e0.x, e0.z), e1.y - ground(e1.x, e1.z)), n = 18;
    const crown = Math.min(T.depth, 1.2) + .1;
    let rise = clamp(foot - crown + 1.2, 1.5, L * .42);
    // Whoever drives below keeps 4.6 m.
    for (let k = 1; k < n; k++) { const u = k/n, q = where(mix(A, B, u)), v = below(q.x, q.z, q.y, 1), t = (2*u - 1) ** 2; if (v !== null && t > .02) rise = Math.min(rise, Math.max(1.2, (q.y - v - 4.6 - crown - .7) / t)); }
    for (const q of S) q.depth = stone ? .5 : Math.min(q.depth, .8);
    const pts = Array.from({ length: n+1 }, (_, k) => { const u = k/n, q = where(mix(A, B, u)); return { q, h: -crown - rise * (2*u - 1) ** 2, u }; });
    for (let k = 1; k <= n; k++) { const a = pts[k-1], b = pts[k]; put(a.q.x, a.q.z, out => {
      const wide = q => q.half + (stone ? q.left - .1 : .1), thick = .8, m = DAY(PLAIN), V = (e, s, h) => at(e.q, wide(e.q)*s, h, T.beam, m), mesh = out.solid;
      mesh.poly([V(a, -1, a.h - thick), V(a, 1, a.h - thick), V(b, 1, b.h - thick), V(b, -1, b.h - thick)]);
      mesh.poly([V(a, -1, a.h), V(a, 1, a.h), V(b, 1, b.h), V(b, -1, b.h)]);
      for (const s of [-1, 1]) mesh.poly([V(a, s, a.h - thick), V(a, s, stone ? -.3 : a.h), V(b, s, stone ? -.3 : b.h), V(b, s, b.h - thick)]);
      if (!stone && k % 2 && k > 1) { const e = a, P = (s, x, h) => [e.q.x + e.q.dx*s + e.q.nx*x, e.q.y + h, e.q.z + e.q.dz*s + e.q.nz*x]; if (e.h < -1.5) slab(mesh, P, -.22, .22, -wide(e.q)*.92, wide(e.q)*.92, e.h - .1, -.4, T.beam, m, e.q); }
    }); }
  }

  spans(data, api, solids, put, { deckPiece, abutment, piers, arch, below, blocked });
}

/** One length of a deck: slab, edge beams, girders or box, barriers and railings. */
function deckPiece(out, near, T, a, b, rails, own = false) {
  const { solid, screen } = out, m = DAY(PLAIN), under = DAY(T.metal ? STEEL : PLAIN);
  const quad = (x1, h1, x2, h2, c, k = m) => { const f = (q, x, h) => at(q, x(q), typeof h === 'function' ? h(q) : h, c, k); solid.poly([f(a, x1, h1), f(a, x2, h2), f(b, x2, h2), f(b, x1, h1)]); };
  const L = q => -(q.half + q.left), R = q => q.half + q.right, slabT = -.32;
  const D = q => -q.depth, kind = /girders|frame/.test(T.type) ? 'girders' : /box/.test(T.type) ? 'box' : 'slab';
  // underneath
  if (kind === 'slab' || !near && kind === 'girders') {
    const i = kind === 'slab' ? .5 : 1, l = q => L(q) + i, r = q => R(q) - i;
    quad(l, D, r, D, T.beam, under); quad(L, slabT, l, D, T.beam, under); quad(R, slabT, r, D, T.beam, under);
  } else if (kind === 'box') {
    const f = (k, s) => q => (L(q) + R(q))/2 + s*k*(R(q) - L(q))/2;
    quad(L, slabT, R, slabT, T.colour);
    quad(f(.36, -1), D, f(.36, 1), D, T.beam, under);
    for (const s of [-1, 1]) quad(f(.56, s), slabT, f(.36, s), D, T.beam, under);
  } else {
    quad(L, slabT, R, slabT, T.beam);
    const n = T.girders;
    for (let k = 0; k < n; k++) {
      const c = q => mix(L(q) + .85, R(q) - .85, n < 2 ? .5 : k/(n-1)), x = o => q => c(q) + o, F = q => D(q) + Math.min(.24, q.depth*.25);
      quad(x(-.31), D, x(.31), D, T.beam, under);
      for (const s of [-1, 1]) { quad(x(s*.31), D, x(s*.31), F, T.beam, under); quad(x(s*.31), F, x(s*.1), q => F(q) + .1, T.beam, under); quad(x(s*.1), q => F(q) + .1, x(s*.1), slabT, T.beam, under); }
    }
  }
  // both edges
  for (const [side, bit, E] of [[-1, 1, L], [1, 2, R]]) {
    const X = o => q => side*(q.half + o), I = o => q => E(q) - side*o, joint = [PLAIN, OPEN_AIR, 0, 2.5];
    if (!own) { quad(X(-.02), 0, X(.1), .15, T.colour, joint); quad(X(.1), .15, I(.34), .17, T.colour, joint); }
    if (!(rails & bit)) continue;
    const e = q => -Math.min(T.edge, Math.max(.34, q.depth));
    quad(I(.34), .1, I(.34), .27, T.colour, joint); quad(I(.34), .27, I(0), .25, T.colour, joint);
    quad(I(0), .25, I(.03), e, T.colour, joint); quad(I(.03), e, I(.34), e, T.colour); quad(I(.34), e, I(.34), slabT, T.colour);
    if (T.barrier === 'steel' || T.barrier === 'double_steel') {
      for (const y of T.barrier === 'steel' ? [.58] : [.5, .9]) {
        if (near) for (const [y1, o1, y2, o2] of [[-.16, .42, -.08, .36], [-.08, .36, 0, .42], [0, .42, .08, .36], [.08, .36, .16, .42]]) quad(X(o1), y + y1, X(o2), y + y2, C.steel, DAY(STEEL));
        else quad(X(.38), y - .16, X(.38), y + .16, C.steel, DAY(STEEL));
      }
      if (near) each(a, b, 4, q => post(solid, q, X(.5)(q), .06, .05, .1, T.barrier === 'steel' ? .72 : 1.02, C.steel));
    } else if (T.barrier === 'concrete') {
      for (const [o1, y1, o2, y2] of [[.16, 0, .34, .26], [.34, .26, .42, .86], [.42, .86, .6, .86], [.6, .86, .72, .1]]) quad(X(o1), y1, X(o2), y2, T.colour, joint);
    }
    railing(T.rail, I(.17));
  }
  function railing(R, x) {
    const h = R.h, s = DAY(STEEL), y0 = .26, bar = (y, t = .045) => { quad(x, y - t, x, y, R.colour, s); if (near) quad(q => x(q) - .03, y, q => x(q) + .03, y, R.colour, s); };
    const pane = (k, y1, y2, c) => screen.poly([at(a, x(a), y1, c, DAY(k)), at(a, x(a), y2, c, DAY(k)), at(b, x(b), y2, c, DAY(k)), at(b, x(b), y1, c, DAY(k))]);
    const posts = (gap, top, w = .035) => near && each(a, b, gap, q => post(solid, q, x(q), w, w, y0, top, R.colour));
    if (R.type === 'none') return;
    if (R.type === 'concrete_parapet' || R.type === 'stone_parapet' || R.type === 'concrete_with_tube') {
      const top = R.type === 'concrete_with_tube' ? .8 : clamp(h, .7, 2.4);
      if (T.barrier !== 'concrete') { quad(q => x(q) - .13, .2, q => x(q) - .13, top, T.colour); quad(q => x(q) + .13, .2, q => x(q) + .13, top, T.colour); quad(q => x(q) - .16, top, q => x(q) + .16, top, T.colour); }
      if (R.type === 'concrete_with_tube') { bar(1.12, .07); posts(2, 1.1); }
      return;
    }
    const low = Math.min(h, 1.15);
    if (R.type === 'horizontal_tubes') { for (const y of near ? [.52, .82, h] : [.6, h]) bar(y, .055); posts(2, h); return; }
    if (R.type === 'glass') { bar(y0 + .06); bar(h, .06); pane(GLASS, y0, h, tone('#a9c0c4')); posts(2.5, h, .05); return; }
    if (R.type === 'mesh' || R.type === 'cage') { bar(low); bar(h, .05); pane(MESH, y0, h, R.colour); posts(2.2, h, .03); return; }
    bar(y0 + .1); bar(R.type === 'bars_and_mesh' ? low : h, .055); pane(BARS, y0 + .1, R.type === 'bars_and_mesh' ? low : h, R.colour); posts(2, R.type === 'bars_and_mesh' ? h : h);
    if (R.type === 'bars_and_mesh' && h > 1.5) { pane(MESH, low, h, tone('#8b9093')); bar(h, .04); }
  }
}
/** Calls f at every multiple of gap metres between two sections. */
function each(a, b, gap, f) { for (let n = Math.ceil(a.s / gap - 1e-6); n * gap < b.s - 1e-6; n++) f(between(a, b, (n*gap - a.s) / (b.s - a.s))); }
function post(mesh, q, x, s, w, lo, hi, c) {
  const P = (u, v, h) => [q.x + q.dx*u + q.nx*(x+v), q.y + h, q.z + q.dz*u + q.nz*(x+v)], v = (u, k, h) => ({ p: P(u, k, h), n: null, c, at: [0, 0, h], m: DAY(STEEL) });
  for (const [u, k, r, t] of [[-s, -w, -s, w], [s, -w, s, w], [-s, -w, s, -w], [-s, w, s, w]]) mesh.poly([v(u, k, lo), v(u, k, hi), v(r, t, hi), v(r, t, lo)]);
}

// ---- railway and foot bridges -----------------------------------------------

function spans(data, api, solids, put, { deckPiece, abutment, piers, arch }) {
  const road = api.road, ground = api.height, grid = new Map(), made = [];
  for (const B of data.spans ?? []) {
    const rail = B.kind === 'rail', raw = []; for (let k = 0; k < B.p.length; k += 2) raw.push([B.p[k], 0, B.p[k+1], 100, 100]);
    const known = B.style != null ? data.styles[B.style] : {}, w = clamp(rail ? B.w ?? 5 : (B.w ?? known.width ?? 3), 2, 7);
    const line = { way: B.way, kind: B.kind, cls: B.kind, w, len: 0 };
    let path = [raw[0]];
    for (let k = 1; k < raw.length; k++) { const a = raw[k-1], b = raw[k], n = Math.max(1, Math.ceil(Math.hypot(b[0]-a[0], b[2]-a[2]) / 3)); for (let j = 1; j <= n; j++) path.push([mix(a[0], b[0], j/n), 0, mix(a[2], b[2], j/n), 100, 100]); }
    let S = path.map((_, k) => section(path, k, null, null, w - .7, null, 1)), s = 0;
    S.forEach((q, k) => { if (k) s += Math.hypot(q.x-S[k-1].x, q.z-S[k-1].z); q.s = s; q.port = 100; q.left = q.right = .35; });
    line.len = s; line.S = S; line.segs = path.slice(1).map(() => ({ rails: 3 }));
    const T = line.style = styleOf(line, { ways: {}, styles: [] });
    Object.assign(T, { ...known, type: known.type ?? (rail ? 'girders' : 'slab'), depth: known.depth ?? (rail ? 1.4 : .9), edge: known.edge ?? .4, girders: clamp(known.girders || 2, 2, 4), barrier: 'none', walk: 0,
      colour: tone(known.colour ?? '#a9a498', 1.1), beam: tone(known.beam ?? known.colour ?? '#9d978a', 1.1), metal: /steel|truss/.test(known.type ?? ''),
      rail: { type: known.rail?.type ?? (rail ? 'horizontal_tubes' : 'bars_and_mesh'), h: known.rail?.h ?? (rail ? 1.1 : 2), colour: tone(known.rail?.colour ?? '#8b9195') } });
    // It keeps the measured clearance over every lane and meets the ground at both ends.
    const need = clamp(known.under ?? 5.2, 4.7, 9);
    let y0 = ground(S[0].x, S[0].z), y1 = ground(S.at(-1).x, S.at(-1).z), lift = 0;
    if (rail) y0 = y1 = Math.max(y0, y1);
    let crossed = 0;
    for (const q of S) for (const o of [-w/2, 0, w/2]) { const v = road.lane(q.x + q.nx*o, q.z + q.nz*o, .3); if (v === null) continue; crossed++; lift = Math.max(lift, v + need + T.depth - mix(y0, y1, q.s / s)); }
    if (!crossed || S.some(q => !api.outside(q.x, q.z))) continue;
    for (const q of S) { q.y = mix(y0, y1, q.s / s) + lift; q.depth = T.depth; }
    line.gap = [S[0].y - ground(S[0].x, S[0].z), S.at(-1).y - ground(S.at(-1).x, S.at(-1).z)];
    made.push(line);
    for (let k = 1; k < S.length; k++) {
      const a = S[k-1], b = S[k], R = w/2 + 2, seg = { a, b, w };
      for (let i = Math.floor((Math.min(a.x, b.x) - R) / CELL); i <= Math.floor((Math.max(a.x, b.x) + R) / CELL); i++) for (let j = Math.floor((Math.min(a.z, b.z) - R) / CELL); j <= Math.floor((Math.max(a.z, b.z) + R) / CELL); j++) { const id = key(i, j); (grid.get(id) ?? grid.set(id, []).get(id)).push(seg); }
      put((a.x+b.x)/2, (a.z+b.z)/2, (out, near) => {
        deckPiece(out, near, T, a, b, 3, true);
        const q4 = (x1, h1, x2, h2, c, m) => out.solid.poly([at(a, x1, h1, c, m), at(a, x2, h2, c, m), at(b, x2, h2, c, m), at(b, x1, h1, c, m)]), e = w/2 - .3;
        q4(-e, .02, e, .02, rail ? C.ballast : T.colour, DAY(PLAIN));
        if (!rail) return;
        q4(-1.5, .28, 1.5, .28, C.ballast, DAY(TRACK));
        for (const u of [-1, 1]) { q4(u*1.5, .28, u*2, .02, C.ballast, DAY(PLAIN)); q4(u*.72 - .04, .46, u*.72 + .04, .46, C.steel, DAY(STEEL)); for (const o of [-.04, .04]) q4(u*.72 + o, .28, u*.72 + o, .46, C.railhead, DAY(STEEL)); }
      });
    }
    if (T.type === 'truss') truss(S, T, w/2 - .15);
    if (/arch/.test(T.type)) arch(S, T); else { if (!T.pier && line.len > 45) T.pier = { shape: 'round', per_row: 1, width: 1 }; piers(line, T, [true, true]); }
    for (const end of [0, 1]) { const on = B.on?.[end]; if (!on && line.gap[end] > 1.3) { stairs(line, end, T); continue; } if (on && line.gap[end] >= .5 && !embankment(line, end, on, rail) && !rail && line.gap[end] > 1.3) { stairs(line, end, T); continue; } abutment(line, end, T); }
  }
  // The ground stays below these decks as well, and nothing grows through them.
  const deck = road.deck;
  road.deck = (x, z, reach = .8) => {
    let y = deck(x, z, reach);
    for (const { a, b, w } of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const dx = b.x-a.x, dz = b.z-a.z, t = clamp(((x-a.x)*dx + (z-a.z)*dz) / (dx*dx + dz*dz || 1));
      if (Math.hypot(x-a.x-dx*t, z-a.z-dz*t) < w/2 + reach) y = Math.min(y ?? Infinity, mix(a.y, b.y, t));
    }
    return y;
  };
  api.spans = made;

  // Steel lattice on both sides, as high as a person can walk under.
  function truss(S, T, x) {
    const s0 = S[0].s, L = S.at(-1).s - s0, n = Math.max(2, Math.round(L / 2.6)), H = 2.6, m = DAY(STEEL);
    const where = s => { let k = 1; while (k < S.length-1 && S[k].s < s) k++; return between(S[k-1], S[k], clamp((s - S[k-1].s) / Math.max(.01, S[k].s - S[k-1].s))); };
    for (let k = 0; k < n; k++) {
      const a = where(s0 + L*k/n), b = where(s0 + L*(k+1)/n);
      put((a.x+b.x)/2, (a.z+b.z)/2, out => {
        const bar = (p, u, h, q, v, g, t = .07) => { for (const [dx, dh] of [[t, 0], [0, t]]) out.solid.poly([at(p, u - dx, h - dh, T.beam, m), at(p, u + dx, h + dh, T.beam, m), at(q, v + dx, g + dh, T.beam, m), at(q, v - dx, g - dh, T.beam, m)]); };
        const post = (q, u) => { for (const [d, e] of [[.07, 0], [0, .07]]) out.solid.poly([[-1, .1], [1, .1], [1, H], [-1, H]].map(([o, h]) => { const v = at(q, u + d*o, h, T.beam, m); v.p[0] += q.dx*e*o; v.p[2] += q.dz*e*o; return v; })); };
        for (const u of [-x, x]) { bar(a, u, H, b, u, H, .09); k % 2 ? bar(a, u, H, b, u, .1) : bar(a, u, .1, b, u, H); post(a, u); if (k === n-1) post(b, u); }
        bar(a, -x, H, a, x, H); bar(a, -x, H, b, x, H, .05);
      });
    }
  }

  // The line runs on along a bank of earth until the hill or its own slope takes it down.
  function embankment(l, end, on, rail) {
    const q0 = end ? l.S.at(-1) : l.S[0], top = q0.y, gap = l.gap[end], half = rail ? 2.6 : l.w/2, pts = [[q0.x, 0, q0.z, 100, 100]];
    if (on.length < 4) { const w = end ? 1 : -1; on = [q0.x, q0.z, q0.x + q0.dx*w*70, q0.z + q0.dz*w*70]; }
    for (let k = 2; k < on.length; k += 2) { const a = pts.at(-1), n = Math.max(1, Math.ceil(Math.hypot(on[k]-a[0], on[k+1]-a[2]) / 4)); for (let j = 1; j <= n; j++) pts.push([mix(a[0], on[k], j/n), 0, mix(a[2], on[k+1], j/n), 100, 100]); }
    const S = pts.map((_, k) => section(pts, k, null, null, half*2, null, 1)); let s = 0, stop = S.length - 1;
    S.forEach((q, k) => { if (k) s += Math.hypot(q.x-S[k-1].x, q.z-S[k-1].z); q.s = s; q.low = Math.min(...[-1, 0, 1].map(o => ground(q.x + q.nx*o*half, q.z + q.nz*o*half))); });
    for (let k = 1; k < S.length; k++) { const q = S[k], foot = half + Math.max(0, top - q.low) * 1.1; if ([-1, -.5, 0, .5, 1].some(o => road.lane(q.x + q.nx*o*foot, q.z + q.nz*o*foot, .4) !== null) || !api.outside(q.x, q.z)) { stop = k - 1; break; } if (q.low > top - .3) { stop = k; break; } }
    const L = S[stop].s, fall = Math.min(L * .75, gap * 2.6);
    if (L < 5) return false;
    for (let k = 0; k <= stop; k++) { const q = S[k]; q.y = Math.max(q.low - .2, top - .04 - (S[stop].low > top - .3 ? 0 : gap * ease(L - fall, L, q.s))); }
    for (let k = 1; k <= stop; k++) {
      const a = S[k-1], b = S[k], side = (q, o) => { const x = q.x + q.nx*o*(half + (q.y - q.low)*1.1), z = q.z + q.nz*o*(half + (q.y - q.low)*1.1); return Math.min(q.y, ground(x, z) - .3) - q.y; };
      if (a.y - a.low > .8) for (const o of [-1, 1]) solids.addSegment(...[a, b].flatMap(q => [q.x + q.nx*o*(half + .8), q.z + q.nz*o*(half + .8)]), Math.min(a.low, b.low) - 1, Math.min(a.y, b.y), 'barrier');
      put((a.x+b.x)/2, (a.z+b.z)/2, out => {
        const f = (x1, h1, x2, h2, c, m) => out.solid.poly([at(a, x1(a), h1(a), c, m), at(a, x2(a), h2(a), c, m), at(b, x2(b), h2(b), c, m), at(b, x1(b), h1(b), c, m)]), n = v => () => v;
        f(n(-half), n(0), n(half), n(0), rail ? C.ballast : C.earth, DAY(EARTH));
        for (const o of [-1, 1]) f(n(o*half), n(0), q => o*(half + (q.y - q.low)*1.1), q => side(q, o), C.earth, DAY(EARTH));
        if (!rail) return;
        f(n(-1.5), n(.28), n(1.5), n(.28), C.ballast, DAY(TRACK));
        for (const u of [-1, 1]) { f(n(u*1.5), n(.28), n(u*2), n(.02), C.ballast, DAY(PLAIN)); f(n(u*.72 - .04), n(.46), n(u*.72 + .04), n(.46), C.steel, DAY(STEEL)); for (const o of [-.04, .04]) f(n(u*.72 + o), n(.28), n(u*.72 + o), n(.46), C.railhead, DAY(STEEL)); }
      });
    }
    return true;
  }

  // A foot bridge that ends high above the ground: steps down, straight on or to one side.
  function stairs(l, end, T) {
    const q = end ? l.S.at(-1) : l.S[0], way = end ? 1 : -1, W = l.w/2, ahead = [q.dx*way, q.dz*way];
    let best = null;
    for (const [dx, dz] of [ahead, [q.nx, q.nz], [-q.nx, -q.nz]]) {
      const l2 = Math.hypot(dx, dz), ux = dx/l2, uz = dz/l2, turn = dx !== ahead[0] || dz !== ahead[1], x0 = q.x + ahead[0]*(turn ? W : 0), z0 = q.z + ahead[1]*(turn ? W : 0);
      let d = turn ? W : 0, n = 0, ok = true, floor = q.y;
      for (; n < 70; n++) { d += .3; floor -= .165; const x = x0 + ux*d, z = z0 + uz*d; if (road.lane(x, z, W + .4) !== null) { ok = false; break; } if (ground(x, z) > floor - .1) break; }
      if (ok && n < 70 && (!best || n < best.n)) best = { ux, uz, x0, z0, d0: turn ? W : 0, n: n + 1 };
    }
    // The end rests on a wall across the deck either way.
    const X = (s, x, h) => [q.x + ahead[0]*s + q.nx*x, q.y + h, q.z + ahead[1]*s + q.nz*x], g = ground(q.x, q.z) - q.y;
    solids.addRing([[-.5, -W], [.1, -W], [.1, W], [-.5, W]].map(([s, x]) => { const p = X(s, x, 0); return [p[0], p[2]]; }), q.y + g - 1, q.y - 1, 'barrier');
    put(q.x, q.z, (out, near) => {
      const m = DAY(PLAIN);
      slab(out.solid, X, -.5, .1, -W, W, g - 1.5, -.3, T.colour, m, q);
      if (!best) return;
      const { ux, uz, x0, z0, d0, n } = best, P = (s, x, h) => [x0 + ux*s - uz*x, q.y + h, z0 + uz*s + ux*x], wide = Math.min(1.3, W);
      if (d0) slab(out.solid, X, 0, 2*W, -W, W, -.35, .02, T.colour, m, q);
      const v = (s, x, h) => ({ p: P(s, x, h), n: null, c: T.colour, at: [s, 0, h], m });
      if (near) for (let k = 0; k < n; k++) { const s = d0 + k*.3, h = -k*.165; out.solid.poly([v(s, -wide, h), v(s, wide, h), v(s + .3, wide, h), v(s + .3, -wide, h)]); out.solid.poly([v(s + .3, -wide, h), v(s + .3, wide, h), v(s + .3, wide, h - .165), v(s + .3, -wide, h - .165)]); }
      const e = d0 + n*.3, y = -n*.165;
      for (const x of [-wide, wide]) out.solid.poly([v(d0, x, .02), v(d0, x, -.5), v(e, x, y - .5), v(e, x, y)]);
      out.solid.poly([v(d0, -wide, -.45), v(d0, wide, -.45), v(e, wide, y - .45), v(e, -wide, y - .45)]);
      for (const x of [-wide, wide]) {
        const r = (s, h) => ({ p: P(s, x, h), n: null, c: T.rail.colour, at: [s, 0, h], m: DAY(STEEL) }), b = (s, h) => ({ ...r(s, h), m: DAY(BARS) });
        out.solid.poly([r(d0, 1.02), r(d0, 1.08), r(e, y + 1.08), r(e, y + 1.02)]);
        out.screen.poly([b(d0, .1), b(d0, 1.05), b(e, y + 1.05), b(e, y + .1)]);
      }
    });
    if (best) { const { ux, uz, x0, z0, d0, n } = best, wide = Math.min(1.3, W), p = s => [-1, 1].map(x => [x0 + ux*s - uz*x*wide, z0 + uz*s + ux*x*wide]), a = p(d0), b = p(d0 + n*.3); solids.addRing([a[0], a[1], b[1], b[0]], q.y + g - 1, q.y - .5, 'barrier'); }
  }
}

// ---- materials --------------------------------------------------------------

function makeMaterials(ctx) {
  const rich = detailed(ctx);
  const solid = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: .87 });
  solid.name = 'Expansion structures';
  solid.onBeforeCompile = shader => {
    shader.uniforms.castStone = { value: ctx.textures.tex('concrete_diff.jpg', true) };
    shader.uniforms.castRain = ctx.shared.uWet;
    if (rich) { shader.uniforms.castRelief = { value: ctx.textures.tex('concrete_nor.jpg') }; shader.uniforms.grain = { value: noiseTexture() }; }
    shader.vertexShader = 'attribute vec3 at; attribute vec4 make; varying vec3 vAt, vWhere; varying vec4 vMake;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt=at; vMake=make; vWhere=position;');
    shader.fragmentShader = (rich ? 'uniform sampler2D castRelief, grain;' + LEAN : '') + 'uniform sampler2D castStone; uniform float castRain; varying vec3 vAt, vWhere; varying vec4 vMake;\n' + TUNNEL_LIGHT +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float kind = floor(vMake.x+.5), steel = step(abs(kind-3.),.5), lining = step(abs(kind-1.),.5), ribs = step(abs(kind-2.),.5);
        vec3 facing = abs((vec4(normalize(vNormal),0.)*viewMatrix).xyz);
        vec3 axisS = facing.y<.6 && facing.x>facing.z ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
        vec3 axisT = facing.y<.6 ? vec3(0.,1.,0.) : vec3(0.,0.,1.);
        vec2 st = lining>.5 ? vec2(vAt.x,vAt.z+abs(vAt.y)*.4) : vec2(dot(vWhere,axisS),dot(vWhere,axisT));
        float grit = texture2D(castStone,st*.28).g, variation = texture2D(castStone,st*.047).r;
        vec2 foot = max(fwidth(vAt.xz),vec2(.001));
        float upright = 1.-smoothstep(.45,.75,facing.y);
        // Joints: rings of the lining, bays of a parapet, grooves of a ribbed wall.
        float ringAt = abs(fract(vAt.x/6.+.5)-.5)*6., seamAt = abs(fract(vAt.x/2.+.5)-.5)*2.;
        float ring = lining*(1.-smoothstep(.02,.045+foot.x,ringAt))*(.05/(.05+foot.x)), seam = lining*(1.-smoothstep(.004,.012+foot.x,seamAt))*(.012/(.012+foot.x));
        float bay = vMake.w>1. ? (1.-smoothstep(.004,.012+foot.x,abs(fract(vAt.x/vMake.w+.5)-.5)*vMake.w))*(.02/(.02+foot.x)) : 0.;
        float ribAt = abs(fract(vAt.x/.55)-.5)*.55, groove = ribs*upright*(1.-smoothstep(.03,.075+foot.x*.5,ribAt)), ribFar = smoothstep(.12,.4,foot.x);
        groove = mix(groove,ribs*upright*.22,ribFar);
        float earth = step(4.5,kind);
        diffuseColor.rgb *= mix(clamp(.52+.62*grit+.29*variation,.5,1.15),1.,steel);
        // The waist-high red band on one wall of a two-lane tube.
        float band = lining*step(.5,vMake.w)*step(vMake.w,1.5)*step(vAt.y,-1.)*smoothstep(.9-foot.y,.9+foot.y,vAt.z)*(1.-smoothstep(1.48-foot.y,1.48+foot.y,vAt.z));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.36,.042,.034)*(.75+.5*grit),band*.92);
        diffuseColor.rgb *= 1.-.62*ring-.3*seam-.7*bay-.42*groove;
        if (abs(kind-4.)<.5) { float tie = abs(fract(vAt.x/.6)-.5)*.6; diffuseColor.rgb *= mix(vec3(1.),vec3(1.9,1.85,1.75),(1.-smoothstep(.11,.14+foot.x,tie))*step(abs(vAt.y),1.25)*(.2/(.2+foot.x))); }
        ${rich ? `
        // Water runs down from joints and edges; the crown of a tunnel is sooty.
        vec4 soil = texture2D(grain,st*.083), pores = texture2D(grain,st.yx*1.7), drip = texture2D(grain,vec2((vWhere.x+vWhere.z*.83)*.31,vWhere.y*.021)+.21);
        float runs = smoothstep(.5,.78,drip.r*.6+drip.b*.4)*upright*(1.-steel)*(1.-earth);
        diffuseColor.rgb *= mix(vec3(1.),mix(vec3(.72,.86,.55),vec3(1.4,1.25,.95),smoothstep(.36,.66,soil.g*.45+texture2D(grain,st*.29+soil.rb*.4).b*.35+texture2D(grain,st.yx*.047).r*.2))*(.8+.4*texture2D(grain,st*.61+soil.gr*.7).g),earth);
        diffuseColor.rgb *= (.84+.32*soil.r)*mix(.9+.2*pores.g,1.,earth)*mix(vec3(1.),vec3(1.04,1.,.92),soil.b)*(1.-.34*runs);
        diffuseColor.rgb *= 1.-lining*(.34*smoothstep(3.,6.8,vAt.z)*(.55+.9*soil.g));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.17,.075,.034)*(.7+.6*pores.r),steel*.22*smoothstep(.58,.8,soil.b*.6+pores.b*.4));` : ''}
        float lies = smoothstep(.55,.9,facing.y)*step(900.,vMake.y)*castRain;
        diffuseColor.rgb *= 1.-.3*lies;
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor,.5,steel);
        ${rich ? 'roughnessFactor = clamp(roughnessFactor+.28*(soil.g-.5)+.2*(pores.r-.5),.35,1.);' : ''}
        roughnessFactor = mix(roughnessFactor,.4,lies*.8);
      `).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = steel*.35;')
        .replace('#include <normal_fragment_maps>', rich ? `
        #include <normal_fragment_maps>
        vec2 pits = ((texture2D(castRelief,st*.28).xy+texture2D(castRelief,st.yx*.91).yx-1.)*1.4+(pores.rb-.5)*.1*(1.-earth)+(soil.rb-.5)*.06)*(1.-.8*steel)*(1.-.85*earth);
        normal = lean(normal,pits.x*axisS+pits.y*axisT);` : '#include <normal_fragment_maps>')
        .replace('#include <lights_fragment_end>', inTunnel('vMake.y', 'vAt', `(lining>.5 ? normalize(vec3(0.,-vAt.y,max(0.,${WALL.toFixed(1)}-vAt.z)-max(0.,vAt.z-${WALL.toFixed(1)}))) : facing.y>.7 ? vec3(0.,0.,vAt.z<2. ? 1. : -1.) : vec3(0.,-sign(vAt.y),0.))`, 'vMake.z'));
  };
  const screen = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: .5, transparent: true, depthWrite: false, forceSinglePass: true });
  screen.name = 'Expansion bridge railings';
  screen.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 at; attribute vec4 make; varying vec3 vAt; varying float vKind;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt=at; vKind=make.x;');
    shader.fragmentShader = `varying vec3 vAt; varying float vKind;
      float wire(float x, float pitch, float half_) { float w = max(fwidth(x),.0005), d = abs(fract(x/pitch+.5)-.5)*pitch; return mix(clamp((half_-d)/w+.5,0.,1.),2.*half_/pitch,smoothstep(.25,.6,w/pitch)); }\n` +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float cover = vKind<1.5 ? wire(vAt.x,.13,.0105) : vKind<2.5 ? max(wire(vAt.x+vAt.z,.09,.0055),wire(vAt.x-vAt.z,.09,.0055)) : .24;
        diffuseColor.a *= cover;`);
  };
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
  return { solid, screen, glow };
}

// ---- layer ------------------------------------------------------------------

export function createStructures(ctx, data, tiles, api, solids) {
  const jobs = new Map(), size = api.meta.tile, low = !detailed(ctx), lines = trace(tiles, data?.facts);
  const put = (x, z, job) => { const id = Math.floor(x / size) + ',' + Math.floor(z / size); (jobs.get(id) ?? jobs.set(id, []).get(id)).push(job); };
  // Some tubes carry the red band, on the driver's left. The names are the ones seen on photos.
  for (const l of lines) l.striped = /Katarina|kurinje|Kuzam|Trsat|Juši/.test(l.name ?? '') ? 1 : 0;
  tunnels(lines, api, put);
  bridges(lines, data ?? {}, api, solids, put);
  const materials = once(ctx, 'structures', () => makeMaterials(ctx));

  /** Builds a tile in short turns: every yield is a chance to draw a frame. Returns the finished group. */
  function* parts(i, j, near) {
    const list = jobs.get(i + ',' + j);
    if (!list) return null;
    const out = { solid: new Mesh(), screen: new Mesh(), glow: { p: [], c: [], i: [], push(q, c) { const k = this.p.length / 3; for (const v of q) { this.p.push(...v); this.c.push(...c); } this.i.push(k, k+1, k+2, k, k+2, k+3); } } };
    let t = performance.now();
    for (const job of list) {
      job(out, near && !low);
      if (performance.now() - t > 8) { yield; t = performance.now(); }
    }
    const group = new THREE.Group(); group.name = 'Bridges and tunnels';
    const solid = out.solid.build(materials.solid, 'Expansion structures'), screen = near ? out.screen.build(materials.screen, 'Expansion bridge railings') : null;
    if (solid) { solid.castShadow = !!near; solid.receiveShadow = true; group.add(solid); }
    if (screen) { screen.receiveShadow = true; screen.renderOrder = 2; group.add(screen); }
    if (out.glow.i.length) {
      const g = new THREE.BufferGeometry(); g.userData.tile = true;
      g.setAttribute('position', new THREE.Float32BufferAttribute(out.glow.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(out.glow.c, 3)); g.setIndex(out.glow.i);
      const m = new THREE.Mesh(g, materials.glow); m.name = 'Expansion tunnel lamps'; group.add(m);
    }
    return group.children.length ? group : null;
  }
  function build(i, j, near) { const run = parts(i, j, near); let r; do r = run.next(); while (!r.done); return r.value; }
  const PARTS = new Set(['canopy', 'cylinder', 'board', 'gantry', 'box', 'stairs']);
  // Pieces of the bridges by square; `reach` is 16 m at the most.
  const AREA = 64, FARTHEST = 16; let spanGrid = null;
  function spansAt(x, z) {
    if (!spanGrid) {
      spanGrid = new Map();
      for (const l of api.spans ?? []) for (let k = 1; k < l.S.length; k++) {
        const a = l.S[k-1], b = l.S[k], r = l.w/2 + FARTHEST, piece = [a, b.x-a.x, b.z-a.z, l.w/2];
        for (let i = Math.floor((Math.min(a.x, b.x)-r)/AREA); i <= Math.floor((Math.max(a.x, b.x)+r)/AREA); i++) for (let j = Math.floor((Math.min(a.z, b.z)-r)/AREA); j <= Math.floor((Math.max(a.z, b.z)+r)/AREA); j++) {
          const id = i*4096 + j; if (!spanGrid.has(id)) spanGrid.set(id, []); spanGrid.get(id).push(piece);
        }
      }
    }
    return spanGrid.get(Math.floor(x/AREA)*4096 + Math.floor(z/AREA)) ?? NONE;
  }
  const NONE = [];
  const nearSpan = (x, z, reach) => spansAt(x, z).some(([a, dx, dz, half]) => {
    const t = clamp(((x-a.x)*dx + (z-a.z)*dz) / (dx*dx + dz*dz || 1));
    return Math.hypot(x-a.x-dx*t, z-a.z-dz*t) < half + reach;
  });
  // A noted wall or fence stops where the tunnel begins.
  function trim(t) {
    if (!['wall', 'fence', 'rock', 'barrier', 'hedge'].includes(t.type) || !(t.pts?.length > 1)) return;
    const inner = ([x, z]) => { const b = api.road.bore(x, z, .3); return b && api.height(x, z) < b.y + b.ceil + .3; };
    for (const turn of [false, true]) {
      if (turn) t.pts.reverse();
      while (t.pts.length > 1 && inner(t.pts[0])) {
        const [a, b] = t.pts, l = Math.hypot(b[0]-a[0], b[1]-a[1]);
        if (l < .6) { t.pts.shift(); continue; }
        t.pts[0] = [mix(a[0], b[0], .5 / l), mix(a[1], b[1], .5 / l), ...a.slice(2)];
      }
      if (turn) t.pts.reverse();
    }
  }
  const tallBox = t => { const h = (t.heading ?? 0) * Math.PI / 180, r = t.length * .45; return (t.h ?? 1) + (t.bottom ?? 0) > 2 && [-r, 0, r].some(d => { const x = t.x + Math.sin(h)*d, z = t.z - Math.cos(h)*d, b = api.road.bore(x, z, .7); return b && api.height(x, z) < b.y + b.ceil; }); };
  /** Whether a noted object only stands in for a part that is built here. */
  function covers(t) {
    const pts = t.pts ?? [[t.x, t.z]], road = api.road;
    if (pts[0][0] == null) return false;
    trim(t);
    if (t.type === 'box' && t.length > 2 && tallBox(t)) return true;
    if (t.pts && t.pts.length < 2 && pts.length < 2) return true;
    let deck = 0, bore = 0, room = Infinity, beside = 0;
    // Railway and foot bridges were noted by eye, often some metres off.
    if (PARTS.has(t.type) && !(t.type === 'board' && t.posts)) for (const [x, z] of pts) if (nearSpan(x, z, t.type === 'cylinder' && t.h > 7 ? 16 : t.type === 'box' && !(t.bottom > 2.5) ? 4 : 8)) beside++;
    const tall = (t.bottom ?? 0) + (t.h ?? t.height ?? 1);
    if (t.type === 'canopy' && beside && t.h > 4) return true;
    if (beside * 2 > pts.length && (t.type !== 'box' || (t.bottom ?? 0) > 2.5) && (t.type !== 'cylinder' || tall > 3.5)) return true;
    for (const [x, z] of pts) {
      const y = road.deck(x, z, 1.1), g = api.height(x, z), b = road.bore(x, z, 1);
      if (y !== null) { deck++; room = Math.min(room, y - g); }
      if (b && g < b.y + b.ceil + .3) bore++;
    }
    if (bore * 2 > pts.length) return !['island', 'arrow', 'patch', 'signal'].includes(t.type);
    if (deck * 2 <= pts.length) return false;
    return ['canopy', 'cylinder', 'fence', 'barrier', 'handrail', 'gantry', 'wire'].includes(t.type) || t.type === 'board' && !t.posts || t.type === 'wall' && tall > 1.6
      || t.type === 'box' && tall > 2.2 || ['tree', 'bush', 'hedge', 'pole'].includes(t.type) && tall > room - 1;
  }
  return { build, parts, lines, covers, only(own) { for (const k of jobs.keys()) if (k !== own) jobs.delete(k); api.spans = spanGrid = null; this.lines = null; }, dispose() { for (const m of Object.values(materials)) m.dispose(); } };
}
