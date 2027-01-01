// OSM centre lines, already in the game's metric coordinate system. The same
// compact segment index drives tyre samples, terrain cuts, and the road mesh.
import * as THREE from 'three';
import { noiseTexture } from '../streets/materials.js';
import { once, picture, List } from './share.js';
import { free } from '../../core/free.js';
import { TUNNEL_LIGHT, OPEN_AIR, inTunnel } from './tunnel_light.js';

const STEP = 18, STRIDE = 4096;
const clamp = t => Math.max(0, Math.min(1, t));
const key = (i, j) => i * STRIDE + j;

function widthAt(p, w, seamWidth) {
  if (seamWidth === w) return w;
  const d = Math.max(-1370 - p[0], p[0] - 1370, -832 - p[2], p[2] - 776);
  return seamWidth + (w - seamWidth) * clamp(d / 32);
}

// The rectangle cuts a road at an angle. Survey both sides of each exit
// on the old surface, as the tyre on the outer lane can be several metres
// ahead of the point where its centre line meets the original boundary.
function approach(path, width, core) {
  if (!core?.sample) return null;
  let p = path[0], q = path[1];
  const rim = v => Math.abs(v[0]) === 1370 || v[2] === -832 || v[2] === 776;
  if (!rim(p)) { p = path.at(-1); q = path.at(-2); }
  if (!rim(p)) return null;
  const length = Math.hypot(q[0]-p[0], q[2]-p[2]);
  const dx = (q[0]-p[0])/length, dz = (q[2]-p[2])/length;
  const vertical = Math.abs(p[0]) === 1370, norm = vertical ? dx : dz;
  if (Math.abs(norm) < .20) return null;
  const grade = (q[1]-p[1])/length;
  const n = Math.ceil((width*.5+1)*4), samples = [];
  for (let k = -n; k <= n; k++) {
    const x = p[0] - (vertical ? 0 : k*.25/norm), z = p[2] + (vertical ? k*.25/norm : 0);
    const y = core.sample(x, z, p[1]).y;
    const fallback = p[1] + grade*((x-p[0])*dx + (z-p[2])*dz);
    samples.push(Math.abs(y-fallback)<1.9 ? y : fallback);
  }
  return (x,z,h) => {
    const d = (vertical ? x-p[0] : z-p[2])/norm;
    if (d >= 21 || d < -.001) return h;
    const u = n + ((z-p[2])*dx - (x-p[0])*dz)*4;
    if (u < 0 || u >= 2*n) return h;
    const i = Math.floor(u), t = d / 21;
    const old = samples[i] + (samples[i+1]-samples[i])*(u-i) + grade*d;
    return old + (h-old)*t*t*(3-2*t);
  };
}

// Which road keeps its own surface where two meet. The class decides, then the
// width. A road that merely ends at a passing one always gives way to it,
// otherwise the passing lane would climb over the mouth of the side street.
function precedence(tiles) {
  const nodes = new Map(), links = new Map(), yields = new Map();
  for (const tile in tiles) for (const row of tiles[tile]) {
    const path = row[6], last = path.length-1;
    for (let k = 0; k <= last; k++) {
      const p = path[k], name = p[0]*4e8 + p[2]*100;
      let arms = nodes.get(name);
      if (!arms) nodes.set(name, arms = []);
      for (const j of [k-1,k+1]) {
        const q = path[j] ?? (j < 0 ? row[8] : row[9]);
        if (!q) continue;
        const dx = q[0]-p[0], dz = q[2]-p[2], d = Math.hypot(dx,dz);
        if (d < .01) continue;
        arms.push({ row, dx:dx/d, dz:dz/d, end: k === 0 && !row[8] ? 0 : k === last && !row[9] ? 1 : -1 });
      }
    }
  }
  for (const arms of nodes.values()) {
    if (arms.length < 2) continue;
    for (const a of arms) for (const b of arms) if (a.row[7] !== b.row[7]) {
      let set = links.get(a.row[7]);
      if (!set) links.set(a.row[7], set = new Set());
      set.add(b.row[7]);
    }
    const on = (a,b) => a !== b && a.dx*b.dx+a.dz*b.dz < -.8;
    if (!arms.some(a => arms.some(b => on(a,b)))) continue;
    for (const a of arms) if (a.end >= 0 && !arms.some(b => on(a,b))) {
      const v = yields.get(a.row) ?? [false,false];
      v[a.end] = true;
      yields.set(a.row,v);
    }
  }
  const rank = row => (row[4] === 'service' ? 0 : row[4] === 'residential' || row[4] === 'living_street' ? 32 : 64) + row[0] + (row[7] % 997)*1e-6;
  return { links, yields, rank };
}

const ease = t => t*t*(3-2*t);
// Scratch space of one query: the nearest piece of every road around the point.
const near = Array.from({length:24}, () => ({ way:0, d:0, y:0, edge:0, rank:0, fade:0 }));

// Every piece of road is sixteen numbers in one long row, not an object of its
// own: the region has hundreds of thousands, and they are asked all the time.
const PIECE = 16, X = 0, Z = 1, Y = 2, DX = 3, DZ = 4, DY = 5, INV = 6, NORM = 7, W = 8, DW = 9, PORT = 10, DP = 11, LEN = 12, RANK = 13, AT = 14, LEFT = 15;
const FIRST = 1, LAST = 2, GIVE0 = 4, GIVE1 = 8;

function roadIndex(tiles, core) {
  const { links, yields, rank } = precedence(tiles);
  let most = 0;
  for (const tile in tiles) for (const row of tiles[tile]) most += row[6].length - 1;
  let S = new Float64Array(most * PIECE), layers = new Int8Array(most), marks = new Uint8Array(most), from = new Int32Array(most), n = 0;
  const infos = [];                                    // what an answer says about the road itself
  let cells = new Int32Array(most * 8), pairs = 0;     // key of the square, number of the piece
  const count = new Map();
  for (const tile in tiles) for (const row of tiles[tile]) {
    const [w, layer, , , , , path, , , , , seamW] = row;
    const give = yields.get(row), base = rank(row);
    let s0 = 0, total = 0;
    for (let k = 1; k < path.length; k++) total += Math.hypot(path[k][0]-path[k-1][0], path[k][2]-path[k-1][2]);
    infos.push({ name: row[2], lanes: row[3], cls: row[4], one: !!row[5], way: row[7], join: approach(path,seamW ?? w,core) });
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1], b = path[k];
      const dx = b[0] - a[0], dz = b[2] - a[2], d2 = dx * dx + dz * dz;
      if (d2 < .00001) continue;
      const wa = widthAt(a, w, seamW ?? w), wb = widthAt(b, w, seamW ?? w);
      const r = Math.max(wa, wb) * .5 + 8, o = n * PIECE, len = Math.sqrt(d2);
      S[o+X] = a[0]; S[o+Z] = a[2]; S[o+Y] = a[1]; S[o+DX] = dx; S[o+DZ] = dz; S[o+DY] = b[1] - a[1]; S[o+INV] = 1 / d2; S[o+NORM] = 1 / Math.sqrt(d2);
      S[o+W] = wa; S[o+DW] = wb - wa; S[o+PORT] = a[4] ?? 0; S[o+DP] = (b[4] ?? 0) - (a[4] ?? 0); S[o+LEN] = len; S[o+RANK] = base; S[o+AT] = s0; S[o+LEFT] = total-s0;
      layers[n] = layer; from[n] = infos.length-1;
      marks[n] = (k === 1 && !row[8] ? FIRST : 0) | (k === path.length-1 && !row[9] ? LAST : 0) | (give?.[0] ? GIVE0 : 0) | (give?.[1] ? GIVE1 : 0);
      s0 += len;
      const x0 = Math.floor((Math.min(a[0], b[0]) - r) / STEP), x1 = Math.floor((Math.max(a[0], b[0]) + r) / STEP);
      const z0 = Math.floor((Math.min(a[2], b[2]) - r) / STEP), z1 = Math.floor((Math.max(a[2], b[2]) + r) / STEP);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const id = key(i, j);
        if (pairs + 2 > cells.length) { const more = new Int32Array(cells.length * 2 + 64); more.set(cells); free(cells); cells = more; }
        cells[pairs++] = id; cells[pairs++] = n;
        count.set(id, (count.get(id) ?? 0) + 1);
      }
      n++;
    }
  }
  // The pieces of a square stand in a row, in the order they came: first how many, then which.
  const grid = new Map(), lists = new Int32Array(pairs / 2 + count.size + 1);
  let at = 1;                                          // 0: nothing there
  for (const [id, m] of count) { grid.set(id, at); at += m + 1; }
  for (let k = 0; k < pairs; k += 2) { const a = grid.get(cells[k]); lists[a + ++lists[a]] = cells[k+1]; }
  free(cells); count.clear();
  if (n < most) { const T = S.slice(0, n * PIECE); free(S); S = T; }
  const listAt = (x, z) => grid.get(key(Math.floor(x / STEP), Math.floor(z / STEP))) ?? 0;

  // With no y hint this is a terrain query. A bridge does not lift the valley
  // floor and a long tunnel only cuts terrain at its portals. With a wheel
  // height, select the deck on that level. Very high spawn hints see the top.
  // `out`: an object to fill in place of a new one, for callers that only look
  // at the answer at once (tyres, grass). There are thousands of them a second.
  function sample(x, z, yHint, out) {
    const a0 = listAt(x, z);
    if (!a0) return null;
    const a1 = a0 + lists[a0];
    const ground = yHint == null, above = yHint > 1e5;
    let best = -1, bestScore = Infinity, along = 0, dist = 0, width = 0, height = 0;
    for (let i = a0 + 1; i <= a1; i++) {
      const p = lists[i], s = p * PIECE, ox = x - S[s+X], oz = z - S[s+Z], sdx = S[s+DX], sdz = S[s+DZ];
      const t = clamp((ox * sdx + oz * sdz) * S[s+INV]), w = S[s+W] + S[s+DW] * t;
      const rx = ox - sdx * t, rz = oz - sdz * t, q = rx * rx + rz * rz;
      const r = .5 * w + 8;
      if (q > r * r) continue;
      const y = S[s+Y] + S[s+DY] * t, d = Math.sqrt(q), layer = layers[p];
      if (layer) {
        const port = S[s+PORT] + S[s+DP] * t;
        if (ground && port > (layer > 0 ? 3 : 12)) continue;
        if (!ground && !above && Math.abs(y - yHint) > 3.2 && port > 3) continue;
      }
      const edge = d - .5 * w;
      // Give the continuous carriageway priority through the mouth of a
      // smaller side street. Otherwise every wheel on the main road briefly
      // inherits the ramp grade of each driveway it passes.
      let score = d + Math.max(0, edge) * 2 - w * .48;
      if (ground && layer) score += 1.5;
      if (above && edge < .35) score -= y * 4;
      // A wheel never stands under its road: a street close above a tunnel is
      // not for the cars inside.
      if (!ground && !above) score += y > yHint ? Math.max(0, y - yHint - .3) * 6 : Math.max(0, yHint - y - (layer ? .4 : 1.15)) * 3.5;
      if (score < bestScore) {
        bestScore = score; best = p; along = t; dist = d; width = w; height = y;
      }
    }
    if (best < 0) return null;
    const s = best * PIECE, info = infos[from[best]], layer = layers[best];
    // Where carriageways meet, the more important one keeps its even surface and
    // the others run up to it. Roads side by side without a link stay apart.
    if (a1 - a0 > 1) {
      const own = links.get(info.way);
      let n = 0;
      for (let i = a0 + 1; i <= a1; i++) {
        const p = lists[i], q = p * PIECE, qdx = S[q+DX], qdz = S[q+DZ], ox = x-S[q+X], oz = z-S[q+Z], u = (ox*qdx + oz*qdz)*S[q+INV], t = clamp(u);
        const rx = ox-t*qdx, rz = oz-t*qdz, d = Math.sqrt(rx*rx + rz*rz), edge = d - .5*(S[q+W] + S[q+DW]*t);
        if (edge > 5) continue;
        const y = S[q+Y] + S[q+DY]*t, way = infos[from[p]].way;
        if (Math.abs(y-height) > 1.8 || layers[p] !== layer && !own?.has(way)) continue;
        // Beyond its end a road has no say about the height.
        const m = marks[p], len = S[q+LEN], over = m & FIRST && u < 0 ? -u*len : m & LAST && u > 1 ? (u-1)*len : 0;
        let c = null;
        for (let k = 0; k < n; k++) if (near[k].way === way) { c = near[k]; break; }
        if (c) { if (c.d <= d) continue; } else if (n < near.length) c = near[n++]; else continue;
        c.way = way; c.d = d; c.y = y; c.edge = edge; c.fade = over > 0 ? ease(clamp(1-over)) : 1;
        c.rank = S[q+RANK] - (m & GIVE0 && S[q+AT] + len*t < 14 || m & GIVE1 && S[q+LEFT] - len*t < 14 ? 200 : 0);
      }
      if (n > 1) {
        for (let i = 1; i < n; i++) for (let j = i; j && near[j].rank < near[j-1].rank; j--) { const c = near[j]; near[j] = near[j-1]; near[j-1] = c; }
        for (let i = 0; i < n; i++) {
          const c = near[i], reach = c.way === info.way || own?.has(c.way) ? 2.2 : .8;
          if (c.edge >= reach) continue;
          height += (c.y-height) * c.fade * ease(clamp(1-c.edge/reach)) * ease(clamp((1.8-Math.abs(c.y-height))/.8));
        }
      }
    }
    if (info.join) height = info.join(x,z,height);
    const dx = S[s+DX] * S[s+NORM], dz = S[s+DZ] * S[s+NORM];
    const r = out ?? {};
    r.y = height; r.d = dist; r.w = width; r.layer = layer; r.name = info.name; r.lanes = info.lanes; r.cls = info.cls; r.one = info.one; r.way = info.way;
    r.dx = dx; r.dz = dz; r.x = S[s+X] + S[s+DX] * along; r.z = S[s+Z] + S[s+DZ] * along;
    r.side = (z - S[s+Z]) * dx - (x - S[s+X]) * dz; r.grade = S[s+DY] * S[s+NORM];
    return r;
  }
  // The lowest asphalt of a bridge over this spot, or null. A shoulder or a
  // slope beside a falling ramp must stay below it instead of burying it.
  sample.deck = (x, z, reach = .8) => {
    let y = null;
    const a = listAt(x, z);
    for (let i = a + 1, e = a + lists[a]; i <= e; i++) {
      const p = lists[i], q = p * PIECE;
      if (layers[p] <= 0) continue;
      const ox = x-S[q+X], oz = z-S[q+Z], t = clamp((ox*S[q+DX] + oz*S[q+DZ]) * S[q+INV]);
      const rx = ox-t*S[q+DX], rz = oz-t*S[q+DZ], r = .5*(S[q+W] + S[q+DW]*t) + reach;
      if (rx*rx + rz*rz < r*r) y = Math.min(y ?? Infinity, S[q+Y] + S[q+DY]*t);
    }
    return y;
  };
  // The inside of a tunnel at this spot: its road height, or null.
  sample.bore = (x, z, reach) => {
    let y = null, best = Infinity;
    const a = listAt(x, z);
    for (let i = a + 1, e = a + lists[a]; i <= e; i++) {
      const p = lists[i], s = p * PIECE;
      if (layers[p] >= 0) continue;
      const sx = S[s+X], sz = S[s+Z], dx = S[s+DX], dz = S[s+DZ], port = S[s+PORT];
      const u = ((x-sx)*dx + (z-sz)*dz)*S[s+INV], t = clamp(u), d = Math.hypot(x-sx-dx*t, z-sz-dz*t);
      // It begins at the mouth, not in front of it.
      if (u < 0 && port < .05 || u > 1 && port + S[s+DP] < .05) continue;
      if (d < best && d < .5*(S[s+W]+S[s+DW]*t) + reach) { best = d; y = S[s+Y] + S[s+DY]*t; }
    }
    return y === null ? null : { y, ceil: 5.75 };
  };
  // The lowest carriageway on the ground here, or null. An embankment drawn
  // over it by a wider road above must not close its lanes.
  sample.lane = (x, z, reach = .7) => {
    let y = null;
    const a = listAt(x, z);
    for (let i = a + 1, e = a + lists[a]; i <= e; i++) {
      const p = lists[i], q = p * PIECE;
      if (layers[p]) continue;
      const ox = x-S[q+X], oz = z-S[q+Z], t = clamp((ox*S[q+DX] + oz*S[q+DZ]) * S[q+INV]);
      const rx = ox-t*S[q+DX], rz = oz-t*S[q+DZ], r = .5*(S[q+W] + S[q+DW]*t) + reach;
      if (rx*rx + rz*rz < r*r) y = Math.min(y ?? Infinity, S[q+Y] + S[q+DY]*t);
    }
    return y;
  };
  // How high a tunnel may be here before it meets the road on top of it.
  sample.room = (x, z, y, id, limit = 5.8) => {
    let top = limit;
    const a = listAt(x, z);
    for (let i = a + 1, e = a + lists[a]; i <= e; i++) {
      const p = lists[i], q = p * PIECE;
      if (layers[p] < 0 || infos[from[p]].way === id) continue;
      const ox = x-S[q+X], oz = z-S[q+Z], t = clamp((ox*S[q+DX] + oz*S[q+DZ]) * S[q+INV]), dh = S[q+Y] + S[q+DY]*t - y;
      if (dh > 4 && dh < limit+.4 && Math.hypot(ox-t*S[q+DX], oz-t*S[q+DZ]) < .5*(S[q+W] + S[q+DW]*t) + 1.5) top = Math.min(top, dh-.35);
    }
    return top;
  };
  // A continuation, branch, or parallel ramp may cut across the nominal
  // barrier line. Omit those rail lengths from both rendering and collisions.
  sample.clearRail = (x, z, y, layer, id) => {
    const a = listAt(x, z);
    for (let i = a + 1, e = a + lists[a]; i <= e; i++) {
      const p = lists[i], q = p * PIECE;
      if (infos[from[p]].way === id) continue;
      const ox = x-S[q+X], oz = z-S[q+Z];
      const t = clamp((ox*S[q+DX] + oz*S[q+DZ]) * S[q+INV]);
      const dh = S[q+Y] + S[q+DY] * t - y;
      if (dh < -2.35 || dh > (layer > 0 ? 1.4 : layer < 0 ? 4 : 5.6)) continue;
      const rx = ox-t*S[q+DX], rz = oz-t*S[q+DZ];
      const r = Math.max(2.85, .5*(S[q+W] + S[q+DW]*t) - .22);
      if (rx*rx + rz*rz < r*r) return false;
    }
    return true;
  };
  return sample;
}

// Tilt a normal by d, given in the world's axes. Works on any slope and on
// both sides of a sheet; the part of d along the normal itself drops out.
export const LEAN = `
vec3 lean(vec3 n, vec3 d) {
  d = mat3(viewMatrix)*d;
  return normalize(n + d - n*dot(n,d));
}
`;

// Low and the phones keep their short shaders: none of the wear is in them.
export const detailed = ctx => !!ctx.quality && ctx.quality.name !== 'low';

// Weather on painted and galvanized steel: broad patches, streaks that run
// down, a little rust. Laid out in world metres, so it needs no uv and has no
// seam between tiles. The numbers: change of tone, change of roughness, rust.
export function weathered(shader, ctx, tone, rough, rust) {
  if (!detailed(ctx)) return;
  shader.uniforms.grain = { value: noiseTexture() };
  shader.vertexShader = 'varying vec3 vWear;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWear=position;');
  shader.fragmentShader = 'uniform sampler2D grain; varying vec3 vWear;\n' + LEAN +
    shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 wearAt = vec2(vWear.x+vWear.z*.73,vWear.y+(vWear.x-vWear.z)*.21);
      vec4 patches = texture2D(grain,wearAt*.23), streaks = texture2D(grain,wearAt*vec2(2.9,.47)+.37);
      float worn = (patches.r-.5)*1.3+(streaks.g-.5)*1.1;
      float rusty = ${rust.toFixed(3)}*smoothstep(.56,.76,patches.b*.6+streaks.b*.4);
      diffuseColor.rgb *= 1.+${tone.toFixed(3)}*worn;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.17,.075,.034)*(.7+.6*streaks.r),rusty);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor+${rough.toFixed(3)}*(patches.g+streaks.r-1.)+.25*rusty,.28,1.);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor *= 1.-rusty;
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = lean(normal,vec3(streaks.r-.5,patches.a-.5,streaks.g-.5)*.085);
    `);
}

// What years do to a street: bleached and dark stretches, trenches and squares
// cut open and closed again, drips along the lane centres, dust at the edge.
// All noise lies in world metres; the repairs are laid along the street. Lane
// marks are painted over it afterwards, so they stay as clear as before.
const ROAD_WEAR = `
        vec2 ground = vMapUv*4.55;
        // Begin gently behind the edge of the handmade centre.
        float away = smoothstep(0.,45.,length(max(abs(ground-vec2(0.,-28.))-vec2(1370.,804.),0.)));
        vec4 broadN = texture2D(grain,ground*.0127), patchN = texture2D(grain,mat2(.8,.6,-.6,.8)*ground*.067);
        vec4 fineN = texture2D(grain,ground.yx*.41);
        // Single chips are read off the scan itself: how much lighter than its mean.
        vec3 meanTar = diffuse*vec3(.112,.110,.098);
        float chip = clamp(dot(diffuseColor.rgb,vec3(1.))/dot(meanTar,vec3(1.))-1.,-1.,1.2);
        float bleached = smoothstep(.34,.66,broadN.r*.55+patchN.g*.45);
        vec3 wear = mix(vec3(.84,.86,.89),vec3(1.19,1.155,1.075),bleached)*(.9+.2*fineN.b);
        diffuseColor.rgb *= mix(vec3(1.),wear,away);

        // One place in every 21 m of a street may hold a repair: a square in
        // one lane, a long trench or a cut from side to side. The tint of a
        // street tells streets apart. Wide roads are kept in better order.
        float cell = floor(metres/21.), along = metres-(cell+.5)*21., streetNo = floor(vPaint.y*1000.+.5);
        vec4 pick = fract(vec4(cell,streetNo,cell,streetNo)*vec4(.1031,.1030,.0973,.1099));
        pick += dot(pick,pick.wzxy+33.33); pick = fract((pick.xxyz+pick.yzzw)*pick.zywx);
        float chance = pick.x*(vRoad.w>2.5 ? 2. : 1.);
        vec2 cut = chance<.17 ? vec2(.5+.6*pick.y,.8+1.9*pick.z) : chance<.26 ? vec2(.31,9.4) : vec2(60.,.27+.12*pick.y);
        vec2 off = vec2(stripeX,along)-vec2(chance<.26 ? (pick.w*2.-1.)*max(0.,halfW-cut.x-.45) : 0.,chance<.17 ? (pick.y-.5)*9. : 0.);
        float rim = max(abs(off.x)-cut.x,abs(off.y)-cut.y)+(fineN.a-.5)*.055;
        float cutPx = clamp(max(fwidth(stripeX),fwidth(metres)),.004,1.);
        float mended = step(chance,.33)*fade*away*(1.-smoothstep(.25,.9,cutPx));
        float sealed = mended*(1.-smoothstep(.014,.026+cutPx,abs(rim)))*(.04/(.04+cutPx));
        mended *= 1.-smoothstep(-cutPx,cutPx,rim);
        // New asphalt has no cracks yet: the dark parts of the scan are filled up.
        vec3 mend = meanTar*(pick.z>.4 ? .72 : 1.13)*(1.+.7*max(chip,-.18-.2*fineN.r))*(.88+.24*fineN.b);
        diffuseColor.rgb = mix(diffuseColor.rgb,mend,mended*.95);

        float drip = fade*away*(1.-smoothstep(.06,.62,loc))*smoothstep(.40,.68,patchN.b*.5+fineN.r*.5);
        float dusty = away*(1.-smoothstep(.04,.95,edge))*smoothstep(.34,.64,patchN.a*.45+fineN.g*.55);
        diffuseColor.rgb *= 1.-.30*drip;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.135,.120,.096)*(1.+.45*chip),dusty*.55);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.017,.0165,.017),sealed*.8);

        // Where water stays: the pattern of the puddles (world/env/puddles.js),
        // so that the sheen of the film and the standing water agree.
        float hollow = 0.;
        if (regionWet>.01) {
          float lod = max(0.,log2(length(vViewPosition)*.06));
          hollow = smoothstep(.43,.60,textureLod(grain,ground.yx*.039,max(0.,lod-2.)).b*.55+textureLod(grain,ground*.0047,0.).b*.39
            +textureLod(grain,ground*.31,lod+1.).b*.06-.03+.05*wheel);
        }
        float film = min(1.,regionWet*mix(.84,1.2,hollow));`;

// A street nobody has renewed for decades, where a note says so: bleached by the
// sun, a seam torn open along the middle, crazed patches, a long strip laid
// anew, gravel creeping in from the edge and hardly any paint left.
const ROAD_OLD = `
        if (old>.004) {
          float px = clamp(max(fwidth(stripeX),fwidth(metres)),.003,1.), near = 1.-smoothstep(.05,.30,px);
          float pale = smoothstep(.30,.70,broadN.g*.45+patchN.r*.55);
          vec3 sun = mix(vec3(.355,.325,.276),vec3(.475,.438,.375),pale)*(.84+.32*fineN.g)*(1.+.62*chip);
          // The strip that was dug up and closed again: one lane, 40 m and more.
          float part = floor(metres/47.), where = fract(sin(part*12.9898+streetNo*.37)*43758.5453), len = 15.+7.*where;
          float side = where>.5 ? 1. : -1., inner = .10+.35*fract(where*7.), outer = max(inner+.8,halfW-.35-.9*fract(where*13.));
          vec2 lay = vec2(abs(stripeX*side-(inner+outer)*.5)-(outer-inner)*.5,abs(metres-(part+.5)*47.)-len)+(fineN.a-.5)*.05;
          float strip = max(lay.x,lay.y), laid = 1.-smoothstep(-px,px,strip);
          sun = mix(sun,vec3(.285,.268,.235)*(.88+.26*fineN.r)*(1.+.8*chip),laid*.8*step(.22,where));
          // Cracks: the seam in the middle, lines that wander, and crazing.
          float sway = (texture2D(grain,vec2(metres*.017,.37)).r-.5)*.85+(texture2D(grain,vec2(metres*.23,.71)).g-.5)*.17+(fineN.b-.5)*.05;
          float torn = smoothstep(.30,.48,texture2D(grain,vec2(metres*.0083,.13)).b);
          float width = .006+.020*texture2D(grain,vec2(metres*.31,.19)).a;
          float crack = torn*(1.-smoothstep(width,width+px,abs(stripeX-.15-sway)))*width/(width+px*.6)*1.5;
          float wander = abs(texture2D(grain,ground*.043+fineN.rg*.012).a-.5), wide = max(fwidth(wander),.0006);
          crack = max(crack,(1.-smoothstep(.0014,.0014+wide,wander))*.0032/(.0016+wide)*.62*smoothstep(.42,.6,patchN.b));
          float crazed = smoothstep(.60,.74,patchN.g*.6+broadN.b*.4)*near;
          if (crazed>.01) {
            vec2 q = ground*3.1+fineN.rg*.55, c = floor(q); float d1 = 9., d2 = 9.;
            for (int j=-1;j<2;j++) for (int i=-1;i<2;i++) {
              vec2 g = c+vec2(float(i),float(j)), h = fract(sin(vec2(dot(g,vec2(127.1,311.7)),dot(g,vec2(269.5,183.3))))*43758.5453), v = g+.15+.7*h-q;
              float d = dot(v,v); if (d<d1) { d2 = d1; d1 = d; } else if (d<d2) d2 = d;
            }
            crack = max(crack,crazed*(1.-smoothstep(.012,.030+px*2.6,sqrt(d2)-sqrt(d1)))*.42);
          }
          sun = mix(sun,vec3(.085,.077,.064),min(1.,crack)*.8);
          float rag = .10+.62*smoothstep(.25,.8,patchN.b*.6+fineN.r*.4)*(.5+.5*texture2D(grain,vec2(metres*.021,.55)).r);
          float grit = (1.-smoothstep(rag*.45,rag,edge+(fineN.g-.5)*.16))*fade;
          sun = mix(sun,vec3(.46,.405,.322)*(.72+.56*fineN.a)*(1.+.5*chip),grit*.86);
          diffuseColor.rgb = mix(diffuseColor.rgb,sun,old);
          lines *= 1.-old*(.90+.10*step(.45,fineN.r));
          bleached = mix(bleached,1.,old);
        }`;

const ROAD_ROUGH = `
        float dryRough = roughnessFactor+.09*(bleached-.5)+.13*(fineN.g-.5)-.05*chip+.14*dusty
          -wheel*fade*.13*smoothstep(.36,.62,patchN.r*.5+fineN.b*.5)-.13*drip;
        dryRough = mix(dryRough,.69-.06*chip-.08*pick.y,mended*.8);
        dryRough = mix(clamp(dryRough,mix(.46,.62,patchN.r),1.),.42,sealed);
        float wetRough = mix(.25,.155,hollow)-.03*wheel*fade+.07*(fineN.g-.5)*(1.-hollow);
        roughnessFactor = mix(mix(roughnessFactor,dryRough,away),wetRough,film);`;

// One road material for all tiles. The extra interpolants are measured in
// metres so lane separators and wheel paths follow the bend, including ramps.
function makeMaterials(ctx) {
  const rich = detailed(ctx);
  const road = new THREE.MeshStandardMaterial({
    ...ctx.textures.pbr('asphalt'), roughnessMap: picture(ctx, 'asphalt', 'rough'), color: 0xbfc4c8, roughness: .88,
    normalScale: new THREE.Vector2(.47, .47), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  road.name = 'Expansion asphalt';
  road.onBeforeCompile = shader => {
    shader.uniforms.regionWet = ctx.shared.uWet;
    if (rich) shader.uniforms.grain = { value: noiseTexture() };
    shader.vertexShader = 'attribute vec4 profile; attribute vec4 paint; attribute vec2 bore; varying vec4 vRoad; varying vec4 vPaint; varying vec2 vBore;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRoad=profile; vPaint=paint; vBore=bore;');
    shader.fragmentShader = (rich ? 'uniform sampler2D grain;' + LEAN : '') + 'uniform float regionWet; varying vec4 vRoad; varying vec4 vPaint; varying vec2 vBore;\n' + TUNNEL_LIGHT +
      shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        float halfW = vRoad.z, stripeX = vRoad.x, metres = vRoad.y;
        float laneW = (halfW * 2.0) / max(vRoad.w, 1.);
        float edge = halfW - abs(stripeX);
        float lane = (stripeX + halfW) / laneW;
        float loc = abs(fract(lane) - .5) * laneW;
        float wheel = 1. - smoothstep(.08, .55, abs(loc - min(.78, laneW*.26)));
        float aa = max(.015, fwidth(stripeX) * .68);
        float scale = 1. - smoothstep(.15, .95, aa);
        float fade = smoothstep(3., 7., vPaint.x);
        float dash = 1. - smoothstep(1.43-aa, 1.52+aa, abs(mod(metres, 8.)-4.));
        float bar = 1. - smoothstep(.056-aa, .071+aa, abs(laneW*.5-loc));
        float shoulder = 1.-smoothstep(.059-aa, .073+aa, abs(edge-.23));
        float useBar = step(1.5, vRoad.w) * step(.38, edge);
        // A two-way carriageway's solid separator follows the OSM
        // directional lane count. Crossing distances are in metres.
        float solid = 1.-smoothstep(.068-aa,.081+aa,abs(lane-vPaint.z)*laneW);
        float lines = max(shoulder * step(.5, vRoad.w), max(bar*dash,solid)*useBar);
        lines *= smoothstep(2.17-aa,2.25+aa,abs(vPaint.w));
        float old = vBore.x>900. ? vBore.y : 0.;
        ${rich ? ROAD_WEAR + ROAD_OLD : 'diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.39,.36,.31)*(.55+.45*diffuseColor.g/(diffuse.g*.11)),old*.9); lines *= 1.-.92*old;'}
        diffuseColor.rgb *= (1.03 - wheel*.119 + .11 * (1.-smoothstep(0., .62, edge))) * vPaint.y;
        diffuseColor.rgb *= 1. - .38*${rich ? 'film' : 'regionWet'};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.79,.768,.687)*(.95-.21*regionWet), lines * scale * fade * .88);
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        ${rich ? ROAD_ROUGH : 'roughnessFactor = mix(max(.58,roughnessFactor), .21, regionWet);'}
      `).replace('#include <lights_fragment_end>', inTunnel('vBore.x','vec3(vRoad.y,vRoad.x,0.)','vec3(0.,0.,1.)','vBore.y'));
    if (!rich) return;
    // The scan's relief is flatter in a repair, under the wheels and under
    // standing water. A faint roll of the whole surface breaks up the sheen.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
      THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',
        'mapN.xy *= normalScale*(1.-.5*mended)*(1.-.22*wheel*fade)*(1.-.75*hollow*film);') + `
        vec2 roll = ((patchN.rg-.5)*.022+(fineN.rg-.5)*.030)*away*(1.-.6*hollow*film);
        normal = lean(normal,vec3(roll.x,0.,roll.y));`);
  };
  const trim = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: .84 });
  // Carry distance along the street through bends. Lay the kerbstones and
  // concrete bays across that axis so the joints follow the actual pavement.
  trim.onBeforeCompile = shader => {
    shader.uniforms.castStone = { value: ctx.textures.tex('concrete_diff.jpg', true) };
    shader.uniforms.roadRain = ctx.shared.uWet;
    if (rich) {
      shader.uniforms.castRelief = { value: ctx.textures.tex('concrete_nor.jpg') };
      shader.uniforms.grain = { value: noiseTexture() };
    }
    shader.vertexShader = 'attribute vec2 walk; varying vec2 vWalk; varying vec3 vTrim;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWalk=walk; vTrim=position;');
    shader.fragmentShader = (rich ? 'uniform sampler2D castRelief, grain;' + LEAN : '') + 'uniform sampler2D castStone; uniform float roadRain; varying vec2 vWalk; varying vec3 vTrim;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        ${rich ? `// Each face takes the plane it lies closest to. One slanted projection for
        // all drew stripes on kerbs that happen to run along its slant.
        vec3 facing = abs((vec4(normalize(vNormal),0.)*viewMatrix).xyz);
        vec3 axisS = facing.y<.6 && facing.x>facing.z ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
        vec3 axisT = facing.y<.6 ? vec3(0.,1.,0.) : vec3(0.,0.,1.);
        vec2 st = vec2(dot(vTrim,axisS),dot(vTrim,axisT));` : 'vec2 st = vTrim.xz+vTrim.y*vec2(.34,.72);'}
        float grit = texture2D(castStone,st*.28).g;
        float variation = texture2D(castStone,st*.047).r;
        float t = vWalk.x, offset = vWalk.y;
        vec2 footprint = max(fwidth(vWalk),vec2(.001));
        float curbBand = 1.-smoothstep(.15,.16+footprint.y,offset);
        float joints = mix(abs(fract(t/1.82+.5)-.5)*1.82,abs(fract(t+.5)-.5),curbBand);
        float seam = 1.-smoothstep(.002,.012+footprint.x,joints);
        float edge = 1.-smoothstep(.006,.015+footprint.y,abs(offset-.16));
        float fleck = fract(sin(mod(floor(t/1.82),157.)*41.7)*13576.32);
        float gap = max(seam*.019/(.019+footprint.x),edge*.026/(.026+footprint.y));
        float slab = (.86+.25*curbBand+.11*fleck)*(1.-.78*gap);
        float dirt = smoothstep(.02,.18,offset)*.22+.78;
        float concreteTone = clamp(.48+.65*grit+.29*variation,.44,1.15);
        diffuseColor.rgb *= concreteTone * mix(1.,slab*dirt,step(-.01,offset)) * (1.-.32*roadRain);
        ${rich ? `
        // Broad soiling, and pores that only show from close by.
        vec4 soil = texture2D(grain,st*.083), pores = texture2D(grain,st.yx*1.7);
        diffuseColor.rgb *= (.86+.28*soil.r)*(.90+.20*pores.g)*mix(vec3(1.),vec3(1.03,1.,.94),soil.b);` : ''}
      `);
    if (!rich) return;
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor+.30*(soil.g-.5)+.22*(pores.r-.5)+.08*gap,.55,1.);
        // Rain wets what lies open, not the walls and the ceiling of a tunnel.
        float open = smoothstep(.55,.9,facing.y)*roadRain;
        roughnessFactor = mix(roughnessFactor,.34+.22*soil.g,open*.85);
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec2 pits = (texture2D(castRelief,st*.28).xy+texture2D(castRelief,st.yx*.91).yx-1.)*1.5+(pores.rb-.5)*.10+(soil.rb-.5)*.05;
        normal = lean(normal,pits.x*axisS+pits.y*axisT);
        // Rounded shoulders beside every joint and along the front of the kerb.
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), sideX = cross(py,normal), sideY = cross(normal,px);
        float area = dot(px,sideX);
        area = sign(area)*max(abs(area),1e-9);
        vec3 alongWay = (dFdx(t)*sideX+dFdy(t)*sideY)/area, across = (dFdx(offset)*sideX+dFdy(offset)*sideY)/area;
        float pitch = mix(1.82,1.,curbBand), fromJoint = (fract(t/pitch+.5)-.5)*pitch;
        vec2 reach = .016+footprint;
        vec2 slope = vec2(sign(fromJoint)*(1.-smoothstep(.003,reach.x,abs(fromJoint))),
          sign(offset-.16)*(1.-smoothstep(.003,reach.y,abs(offset-.16)))+1.-smoothstep(0.,.028+footprint.y,offset));
        slope *= .0088/reach*step(-.01,offset)*step(max(footprint.x,footprint.y),.08);
        normal = normalize(normal-alongWay*slope.x-across*slope.y);
      `);
  };
  return { road, trim };
}

export function section(path, i, before, after, w, seamWidth, layer, profiles) {
  const p = path[i], a = path[i - 1] ?? before ?? p, b = path[i + 1] ?? after ?? p;
  const d0 = Math.hypot(p[0]-a[0], p[2]-a[2]) || 1, d1 = Math.hypot(b[0]-p[0], b[2]-p[2]) || 1;
  let dx = (p[0]-a[0])/d0 + (b[0]-p[0])/d1, dz = (p[2]-a[2])/d0 + (b[2]-p[2])/d1;
  const m = Math.hypot(dx, dz) || 1;
  dx /= m; dz /= m;
  const taper = a === p || b === p ? 1 : Math.min(1.43, 2 / m);
  const joined = profiles?.[i];
  const half = (joined?.[2] ?? widthAt(p, w, seamWidth ?? w)) * .5;
  // The original asphalt is clipped to its rectangular border. A square
  // end on an oblique exit would leave a triangular gap in one lane.
  let nx = -dz*taper, nz = dx*taper;
  if (!i && !before || i === path.length - 1 && !after) {
    if (Math.abs(p[0]) === 1370 && Math.abs(dx) > .27) { nx = 0; nz = 1 / dx; }
    else if ((p[2] === -832 || p[2] === 776) && Math.abs(dz) > .27) { nx = -1 / dz; nz = 0; }
  }
  if (joined) { nx = joined[0]; nz = joined[1]; }
  return { x: p[0], z: p[2], y: p[1], dx, dz, nx, nz, half,
    junction: joined?.[3] ?? p[3], portal: p[4] ?? 100, layer };
}

function rim(q, side, offset = 0) {
  const t = (q.half + offset) * side;
  return [q.x + q.nx*t, q.z + q.nz*t];
}

function registerBarriers(tiles, api, sample) {
  // Register before building any visible tile. LOD switches must not duplicate
  // collision segments, nor may unloading scenery change the driving model.
  for (const tile in tiles) for (const row of tiles[tile]) {
    const [w, layer, , , , , path, , before, after, , seam] = row;
    if (!layer) continue;
    let a = section(path, 0, before, after, w, seam, layer);
    for (let i = 1; i < path.length; i++) {
      const b = section(path, i, before, after, w, seam, layer);
      let rails = 0;
      let covered = false;
      if (layer < 0) {
        const top = Math.min(...[0,.25,.5,.75,1].flatMap(t => [-1,0,1].map(side => {
          const p = rim(a, side || 1, side ? .39 : -a.half), q = rim(b, side || 1, side ? .39 : -b.half);
          return sample.room(p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t, a.y+(b.y-a.y)*t, row[7]);
        })));
        (row.tops ??= [])[i] = top;
        // A short underpass has walls up to its mouths. A passage through a
        // house is marked as a tunnel too, but nothing lies on top of it.
        covered = top < 5.8 || [-1,1].every(side => {
          const p = rim(a, side, 2), q = rim(b, side, 2);
          return (api.height ?? api.base)((p[0]+q[0])/2, (p[1]+q[1])/2) > (a.y+b.y)/2 + 3.5;
        });
      }
      if (covered || Math.min(a.junction, b.junction) > 2 || Math.min(a.portal, b.portal) > 12) {
        for (const side of [-1, 1]) {
          const p = rim(a, side, .39), q = rim(b, side, .39);
          const clear = t => sample.clearRail(p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t, a.y+(b.y-a.y)*t, layer, row[7]);
          if (!(clear(0) && clear(.25) && clear(.5) && clear(.75) && clear(1))) continue;
          rails |= side < 0 ? 1 : 2;
          api.wall(p[0], p[1], q[0], q[1], Math.min(a.y, b.y) - .2, Math.max(a.y, b.y) + (layer > 0 ? 1 : 5));
        }
      }
      (row.rails ??= [])[i] = rails;
      a = b;
    }
  }
}

function interpolate(a, b, t) {
  return {
    x: a.x + (b.x-a.x)*t, z: a.z + (b.z-a.z)*t, y: a.y + (b.y-a.y)*t,
    nx: a.nx + (b.nx-a.nx)*t, nz: a.nz + (b.nz-a.nz)*t,
    junction: a.junction + (b.junction-a.junction)*t, half: a.half + (b.half-a.half)*t,
    portal: a.portal + (b.portal-a.portal)*t, layer: a.layer,
  };
}

// Answers that are read at once and not kept: always the same two objects.
const answer = {}, other = {};
function batch(walk = null, skip = null) {
  const position = new List(), color = new List(), indices = new List(Uint32Array);
  function quad(a,b,c,d, rgb, t0, t1) {
    if (skip?.((a[0]+c[0])/2, (a[1]+c[1])/2, (a[2]+c[2])/2)) return;
    const k = position.length / 3;
    position.all(a); position.all(b); position.all(c); position.all(d);
    for (let i=0; i<4; i++) color.all(rgb);
    if (walk) {
      if (t0 == null) { walk.four(0,-1, 0,-1); walk.four(0,-1, 0,-1); }
      else { walk.four(t0,0, t0,Math.hypot(b[0]-a[0],b[2]-a[2])); walk.four(t1,Math.hypot(c[0]-d[0],c[2]-d[2]), t1,0); }
    }
    indices.three(k, k+1, k+2); indices.three(k, k+2, k+3);
  }
  return { position, color, indices, quad, walk };
}

function mesh(group, data, material, name) {
  if (!data.indices.length) return;
  const geo = new THREE.BufferGeometry();
  geo.userData.tile = true;
  geo.setAttribute('position', data.position.attribute(3));
  if (data.color.length) geo.setAttribute('color', data.color.attribute(3));
  if (data.walk) geo.setAttribute('walk', data.walk.attribute(2));
  if (data.uv) {
    geo.setAttribute('uv', data.uv.attribute(2));
    geo.setAttribute('profile', data.profile.attribute(4));
    geo.setAttribute('paint', data.paint.attribute(4));
    geo.setAttribute('bore', data.bore.attribute(2));
  }
  geo.setIndex(data.indices.index());
  geo.computeVertexNormals();
  const item = new THREE.Mesh(geo, material);
  item.name = name;
  item.receiveShadow = true;
  group.add(item);
}

const concrete = [.38, .36, .34], curb = [.53, .52, .47], gravel = [.21, .19, .16], WORN_WALK = [.74, .68, .58];
const APRON = .9, APRON_DROP = .28;
// Whether a point beside an edge is free of any carriageway or paved notch.
function open(sample, x, z, y) {
  const r = sample(x,z,y,answer);
  return !(r && r.d < r.w*.5-.02) && sample.patched(x,z) > .02;
}
function point(q, side, t, y) {
  const a = (q.half + t) * side;
  return [q.x + q.nx*a, q.y + y, q.z + q.nz*a];
}

// A cut approach ends exactly at the through carriageway. Subdivide only
// these patches so vertices follow the shared wheel surface on steep turns.
// Constant UV density keeps a partial triangle from stretching the texture.
function junctionPatch(patches, a, b, surface, extra, sample, tint, near, rgb) {
  const x = b.x-a.x, z = b.z-a.z, inv = 1 / Math.max(.001,x*x+z*z);
  const max2 = near ? 4 : 64;
  const midpoint = (u,v) => new THREE.Vector2((u.x+v.x)*.5, (u.y+v.y)*.5);
  function pointAt(v) {
    const t = clamp(((v.x-a.x)*x + (v.y-a.z)*z)*inv);
    const y = a.y + (b.y-a.y)*t;
    let hit = sample(v.x,v.y,undefined,answer);
    // Where roads cross on two levels, the plain query may find the other one.
    // A patch in an underpass then rose to the road on top of it.
    if (hit && Math.abs(hit.y-y)>1.6) {
      const same = sample(v.x,v.y,y,other);
      if (same && Math.abs(same.y-y)<Math.abs(hit.y-y)) hit = same;
    }
    return hit && Math.abs(hit.y-y)<3.2 ? hit.y : y;
  }
  function triangle(u, v, w, depth) {
    const d = u.distanceToSquared(v), e = v.distanceToSquared(w), f = w.distanceToSquared(u);
    if (depth < 8 && Math.max(d,e,f)>max2) {
      if (e > d && e >= f) [u,v,w] = [v,w,u];
      else if (f > d) [u,v,w] = [w,u,v];
      const m = midpoint(u,v);
      triangle(u,m,w,depth+1);
      triangle(m,v,w,depth+1);
      return;
    }
    const index = surface.position.length/3;
    for (const p of [u,v,w]) {
      surface.position.three(p.x,pointAt(p)+.03,p.y);
      surface.uv.two(p.x/4.55,p.y/4.55);
      surface.profile.four(0,0,1,0);
      surface.paint.four(0,tint,-1,1000);
      surface.bore.two(OPEN_AIR,sample.aged(p.x,p.y));
    }
    surface.indices.three(index,index+2,index+1);
  }
  function lip(u,v,nu,nv) {
    if (u.distanceToSquared(v)>max2) {
      const m = midpoint(u,v), n = midpoint(nu,nv);
      lip(u,m,nu,n); lip(m,v,n,nv); return;
    }
    const h = pointAt(u)+.03, k = pointAt(v)+.03;
    // Seal the sub-centimetre horizontal quantization seam and interpolation
    // differences between a subdivided approach and a continuous strip. An
    // edge in the open runs out into the ground as a shallow slope. Next to
    // another carriageway it stays upright, or it would show on a steep one.
    if (!open(sample,(u.x+v.x)*.5+(nu.x+nv.x)*.15,(u.y+v.y)*.5+(nu.y+nv.y)*.15,h)) {
      // As light as the slope: in a dark tone it looked like a slit in the road.
      extra.quad([u.x,h,u.y],[v.x,k,v.y],[v.x,k-.28,v.y],[u.x,h-.28,u.y],rgb);
      return;
    }
    extra.quad([u.x,h,u.y],[v.x,k,v.y],[v.x+nv.x,k-APRON_DROP,v.y+nv.y],[u.x+nu.x,h-APRON_DROP,u.y+nu.y],rgb);
  }
  for (const rings of patches) {
    const paths = rings.map(points => {
      const path = [];
      for (let k=0;k<points.length;k+=2) path.push(new THREE.Vector2(points[k],points[k+1]));
      return path;
    });
    const tris = THREE.ShapeUtils.triangulateShape(paths[0],paths.slice(1));
    const points = paths.flat();
    for (const [i,j,k] of tris) triangle(points[i],points[j],points[k],0);
    if (near) for (const path of paths) {
      const n = path.length, side = (THREE.ShapeUtils.area(path) > 0) === (path === paths[0]) ? 1 : -1;
      const out = path.map((p,i) => new THREE.Vector2(path[(i+1)%n].y-p.y, p.x-path[(i+1)%n].x).normalize().multiplyScalar(side));
      const miter = out.map((v,i) => {
        const m = v.clone().add(out[(i+n-1)%n]), d = m.lengthSq();
        return m.multiplyScalar(APRON * (d > .5 ? 2/d : 1));
      });
      for (let i=0;i<n;i++) lip(path[i],path[(i+1)%n],miter[i],miter[(i+1)%n]);
    }
  }
}

// Notches paved between the ends of the carriageways, see fill_gaps in roads.py.
// Returns the distance to the closest one, zero on it and Infinity beyond 2 m.
function patchIndex(tiles) {
  const grid = new Map(), size = 6, margin = 2;
  for (const tile in tiles) for (const row of tiles[tile]) for (const [, rings] of row[14] ?? []) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const p = rings[0];
    for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i+1]); z1 = Math.max(z1, p[i+1]);
    }
    for (let i = Math.floor((x0-margin)/size); i <= Math.floor((x1+margin)/size); i++)
      for (let j = Math.floor((z0-margin)/size); j <= Math.floor((z1+margin)/size); j++) {
        const id = key(i,j), list = grid.get(id);
        if (list) list.push(rings); else grid.set(id,[rings]);
      }
  }
  return (x, z) => {
    let best = Infinity;
    for (const rings of grid.get(key(Math.floor(x/size), Math.floor(z/size))) ?? []) {
      let inside = false;
      for (const p of rings) for (let i = 0, j = p.length-2; i < p.length; j = i, i += 2) {
        const ax = p[j], az = p[j+1], dx = p[i]-ax, dz = p[i+1]-az;
        if ((az > z) !== (p[i+1] > z) && x < ax+dx*(z-az)/dz) inside = !inside;
        const t = clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz || 1));
        best = Math.min(best, Math.hypot(x-ax-t*dx, z-az-t*dz));
      }
      if (inside) return 0;
    }
    return best <= margin ? best : Infinity;
  };
}

// Yields between the pieces of road: a dense tile takes 40 ms, and a frame has 4 for it.
function* makeTile(rows, near, api, materials, sample) {
  let laid = 0;
  const group = new THREE.Group();
  group.name = 'Region streets';
  const surface = Object.assign(batch(), { uv: new List(), profile: new List(), paint: new List(), bore: new List() });
  // The verge of a street above ends where a tunnel beside it begins.
  const extra = batch(new List(), (x, y, z) => { const b = api.road?.bore(x, z, .9); return !!b && y > b.y - .3 && y < b.y + b.ceil - (b.arch ? .1 : .8); });
  for (const row of rows) {
    const [w, layer, , lanes, cls, , path, way, before, after, phase, seam, profiles, cuts] = row;
    const fast = cls === 'trunk' || cls === 'motorway' || cls.endsWith('_link');
    const small = cls === 'service' || cls === 'living_street';
    const roadPaint = !small && (w >= 6.15 || fast) ? lanes : 0;
    const tint = .91 + (way % 23) * .007 - (fast ? .07 : 0);
    const side = fast || small ? gravel : concrete;
    const across = !near || layer ? 2 : w > 8 ? 6 : w > 4 ? 4 : 2;
    let a = section(path, 0, before, after, w, seam, layer, profiles), metres = phase;
    let previous = -1;
    const d = row.paint?.forward ?? (lanes%2 ? 0 : lanes/2);
    const separator = !row[5] && roadPaint && d>0 && d<lanes ? lanes-d : -1;
    const strip = (q, m) => {
      let stopDistance = 1000;
      // Alternate sign at successive crossings to avoid a spurious zero
      // between two stripes when interpolating a long approach.
      if (row.paint) for (let k=0;k<row.paint.stops.length;k++) {
        const value = m-row.paint.stops[k];
        if (Math.abs(value)<Math.abs(stopDistance)) stopDistance = k%2 ? -value : value;
      }
      const at = surface.position.length / 3, old = layer < 0 ? 0 : sample.aged(q.x,q.z);
      q.old = old;
      for (let k=0; k<=across; k++) {
        const t = (2*k/across - 1)*q.half, x = q.x+q.nx*t, z = q.z+q.nz*t;
        let y = q.y;
        if (!layer && (near || q.junction<15)) {
          const hit = sample(x, z, undefined, answer);
          if (hit && Math.abs(hit.y-y)<4.5) y=hit.y;
        }
        if (k === 0) q.leftY = y;
        if (k === across) q.rightY = y;
        surface.position.three(x,y+.03,z);
        surface.uv.two(x/4.55,z/4.55);
        surface.profile.four(t,m,q.half,roadPaint);
        surface.paint.four(q.junction,tint,separator,stopDistance);
        surface.bore.two(layer < 0 ? q.portal*(row.bore?.soft ?? 1) : OPEN_AIR, layer < 0 ? row.bore?.lit ?? 0 : old);
        if (previous >= 0 && k > 0) {
          surface.indices.three(previous+k-1,previous+k,at+k); surface.indices.three(previous+k-1,at+k,at+k-1);
        }
      }
      previous = at;
    };
    strip(a,metres);
    const ends = [0,0,0];  // per side: 1 after a slab, or the end face waiting for one
    for (let k=1; k<path.length; k++) {
      const b = section(path,k,before,after,w,seam,layer,profiles), length = Math.hypot(a.x-b.x,a.z-b.z);
      if (cuts?.[k]) {
        junctionPatch(cuts[k], a,b,surface,extra,sample,tint,near,side); yield;
        previous = -1;
        a = b;
        metres += length;
        if (k+1<path.length && !cuts[k+1]) strip(a,metres);
        continue;
      }
      const mouth = Math.min(a.junction,b.junction)<14 && w>=5.4;
      const n = near && !layer ? Math.ceil(length / (mouth ? 1.8 : 3.65)) : 1;
      let p = a;
      for (let j=1; j<=n; j++) {
        if (++laid % 16 === 0) yield;
        const q = j === n ? b : interpolate(a,b,j/n);
        strip(q,metres+length*j/n);
        if (!layer && near) {
          for (const s of [-1,1]) {
            // Each verge closes into the road's exact edge. Taper both the
            // width and the lip at junction mouths, especially on hills where
            // a hard cutoff used to leave a suspended slab above a crossing.
            const verge = r => {
              const base = s === 1 ? r.rightY : r.leftY;
              const a = point(r,s,0,base-r.y+.028);
              let u = clamp((r.junction-4.25)/3.3);
              const wide = fast ? 1.18 : small ? .32 : 1.32;
              const b = point(r,s,wide*u,0);
              if (u && !sample.clearRail(b[0], b[2], base, 0, way)) u = 0;
              if (u && Math.min(sample.patched(b[0],b[2]), sample.patched((a[0]+b[0])/2,(a[2]+b[2])/2)) < .05) u = 0;
              if (u && api.observed?.verge(b[0], b[2])) u = 0;
              const h = (fast || small ? .004 : .092) * u;
              const outer = point(r,s,wide*u,base-r.y+.028+h);
              return [a, [a[0], a[1]+h, a[2]], outer, [outer[0],base-1.6,outer[2]], u];
            };
            let [pl,al,bl,cl,c0] = verge(p), [pr,ar,br,cr,c1] = verge(q);
            // A slab blocked at one end stops square there. Drawn as a wedge
            // it hung over lower ground like a shard.
            if (!small && !!c0 !== !!c1 && c0+c1 > .3) {
              if (c0 && ends[s+1] === 1) extra.quad(pl,al,bl,cl,curb);
              ends[s+1] = c1 ? [cr,br,ar,pr] : 0;
              c0 = c1 = 0;
            } else if (c0 && c1) {
              if (ends[s+1].length) extra.quad(...ends[s+1],curb);
              ends[s+1] = 1;
            } else ends[s+1] = 0;
            if (c0 || c1) {
              if (!fast && !small) extra.quad(pl,pr,ar,al,curb);
              if (fast || small) extra.quad(al,bl,br,ar,gravel);
              else if (p.old > .5) extra.quad(al,bl,br,ar,WORN_WALK); // poured in one, no slabs
              else extra.quad(al,bl,br,ar,concrete,metres+length*(j-1)/n,metres+length*j/n);
            }
            if (c0 || c1) {
              // Where the ground lies lower the outer side shows. As a wall it
              // looked like a black slit between two carriageways.
              const foot = (r,b,c) => c ? [b[0]+r.nx*s*.3, b[1]-.3, b[2]+r.nz*s*.3] : b;
              const fl = near ? foot(p,bl,c0) : bl, fr = near ? foot(q,br,c1) : br;
              if (near) extra.quad(bl,br,fr,fl,gravel);
              extra.quad(fl,fr,[fr[0],cr[1],fr[2]],[fl[0],cl[1],fl[2]],gravel);
            }
            const mid = point(q,s,.27,0);
            if ((!c0 || !c1) && open(sample,mid[0],mid[2],pr[1])) extra.quad(pl,pr,point(q,s,APRON,pr[1]-q.y-APRON_DROP),point(p,s,APRON,pl[1]-p.y-APRON_DROP),side);
          }
        }
        p = q;
      }
      a=b;
      metres+=length;
    }
    for (const [k,rings] of row[14] ?? []) {
      const p = path[k], at = { x: p[0], y: p[1], z: p[2] };
      junctionPatch([rings],at,at,surface,extra,sample,tint,near,side); yield;
    }
  }
  yield;
  mesh(group,surface,materials.road,'Expansion roads'); yield;
  mesh(group,extra,materials.trim,'Expansion verges and decks');
  return group.children.length ? group : null;
}

export function createRoads(ctx, tiles, api) {
  const sample = roadIndex(tiles, ctx.ground);
  sample.patched = patchIndex(tiles);
  // How worn the street is here, 0 to 1. Only where a note says so.
  sample.aged = (x, z) => api.observed?.aged?.(x, z) ?? 0;
  const materials = once(ctx, 'roads', () => makeMaterials(ctx));
  registerBarriers(tiles, api, sample);

  function* parts(i, j, near) {
    const rows = tiles[i + ',' + j];
    return rows ? yield* makeTile(rows, near, api, materials, sample) : null;
  }
  function build(i, j, near) { const run = parts(i, j, near); let r; do r = run.next(); while (!r.done); return r.value; }

  const byWay = new Map();
  for (const tile in tiles) for (const row of tiles[tile]) {
    const id = row[7];
    if (!byWay.has(id)) byWay.set(id,[]);
    byWay.get(id).push(row);
  }
  function setPaint(way, forwardLanes, crossings = []) {
    for (const row of byWay.get(+way) ?? []) {
      const path = row[6], stops = [];
      for (const [x,z] of crossings) {
        let best = Infinity, at = 0, m = row[10];
        for (let k=1;k<path.length;k++) {
          const a = path[k-1], b = path[k], dx = b[0]-a[0], dz = b[2]-a[2];
          const len = Math.hypot(dx,dz) || 1;
          const vx = x-a[0], vz = z-a[2], along = (vx*dx+vz*dz)/len;
          const t = clamp(along / len);
          const d = (vx-dx*t)**2 + (vz-dz*t)**2;
          if (d < best) { best = d; at = m + along; }
          m += len;
        }
        if (best < (row[0]*.5+4)**2) stops.push(at);
      }
      stops.sort((a,b)=>a-b);
      row.paint = { forward: forwardLanes, stops };
    }
  }
  return {
    sample, build, parts, setPaint,
    /** a phone: only this square is ever built from here, its neighbours have done their part */
    only(own) { for (const k in tiles) if (k !== own) delete tiles[k]; byWay.clear(); },
    dispose() { for (const m of Object.values(materials)) m.dispose(); },
  };
}