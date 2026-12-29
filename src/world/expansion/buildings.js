// Streamed neighbours of the authored city. The same shaders as the centre
// handle shutters, relief, lit windows, wet plaster, roof tiles and metal.
// Each tile has a private, disposable style lookup and two merged geometries.
import * as THREE from 'three';
import { once } from './share.js';
import { free } from '../../core/free.js';
import { FacadeBuf, RoofBuf, StyleTable, style, FILL, RUST, TEX, SHUT, cellHash, facadeMaterial, roofMaterial } from '../buildings/facade.js';
import { skeleton } from '../buildings/skeleton.js';

const palette = text => text.split(' ').map(hex => new THREE.Color('#' + hex).toArray());
const PAINT = palette('efe5d2 d7c7af eec593 d8d5c6 eccab6 d9daaa d6c6ab e7d4be e4e0ca c5cacc e4b7a5 dcb889 ece9df d2bd98');
const STONE = palette('d9d3c4 b5afa3 d7c0a3 b3aea1 cec8b9 e3dfd1 b5bab9 c6bfad');
const CONCRETE = palette('ced2cd b1b7bb dbd7cd c4b7ac d7c5ae d1cfc7 bfc5c3 e0ded6 b7b1a2');
const SHUTTERS = palette('3d544c 445753 7a5539 7b5140 465456 3d5043 717d78 615d54 525147');
const TILES = palette('8c6b5b ab8c79 b59886 c7afa1');
const FLAT = palette('797a78 9d9990 b7b4ac d7d3c9');
const SHEET = palette('6a7479 797e80 9b9e9b b8bcba');
const TRIM = palette('dfdacc c8bfb0 e5dbca ece7d8');
const SHADE = palette('ad6144 486665 c2a478 8e874f 54755e');
const METAL = style({ col: [.085, .087, .083], wear: .04, tex: TEX.SMOOTH });
const ROOFLINE = style({ col: [.29, .256, .219], wear: .11 });
const FLASHING = style({ col: [.24, .26, .26], wear: .12 });
const BRICK = style({ col: [.37, .174, .097], wear: .17, tex: TEX.BRICK });
const pick = (a, id) => a[id % a.length];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);


// The DGU samples describe the top of a tank, not the eaves of a house.
// Keep the mapped circular shell, including its ground contact on a slope.
// Seams, stairs, valves and rails are schematic and use no captured pixels.
const VESSEL = palette('b6b5aa cac6b8 e2ddd0 ece8dc');
const RUST_PLATE = palette('734039 914e43 9d5a4d b1705d');
const SHADOW = style({ tex: TEX.SMOOTH, col: [.044, .049, .052], wear: .04 });
const RAIL = style({ tex: TEX.SMOOTH, col: [.38, .39, .382], wear: .12 });
const PIPE = style({ tex: TEX.SMOOTH, col: [.48, .46, .42], wear: .14 });
const HAZARD = style({ tex: TEX.SMOOTH, col: [.74, .44, .071], wear: .08 });
const OXIDE = style({ col: [.39, .094, .061], wear: .23 });
const LIME = style({ col: [.75, .734, .689], wear: .15 });

// Narrow vertical sections between parallel levels. Positive-area outlines
// face outward, and may be tapered or twisted for the upward service stairs.
function strip(walls, a, b, material) {
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    walls.flat([a[j], a[i], b[i], b[j]], material);
  }
}

function vessel(row, ring, base, bottom, top, walls, roof, detail) {
  const [seed, kind, , , , tone, red, crown] = row;
  const stack = kind === 11, silo = kind === 10, oxide = kind === 9 || red > 36;
  let x = 0, z = 0, n = ring.length;
  for (const [px, pz] of ring) { x += px / n; z += pz / n; }
  const radius = ring.reduce((s, [u, v]) => s + Math.hypot(u - x, v - z), 0) / n;
  const skin = style({ tex: TEX.SMOOTH, col: VESSEL[tone], seed, wear: .14 + (seed % 10) * .023 });
  const redPlate = style({ tex: TEX.SMOOTH, col: RUST_PLATE[tone], seed, wear: .31 });
  const surface = oxide ? redPlate : skin, steel = oxide ? OXIDE : FLASHING;
  const loop = (y, dr = 0) => {
    const s = 1 + dr / radius;
    return ring.map(([px, pz]) => [x + (px - x) * s, y, z + (pz - z) * s]);
  };
  const course = (h, offset, width, material) =>
    strip(walls, loop(h, offset), loop(h + width, offset), material);
  if (stack) {
    // Tall tapered refinery stacks have pale and oxide warning bands. Short
    // brick flues retain their polygonal base and an open, soot-black mouth.
    const H = top - base, high = H > 34, dr = -.41 * radius;
    const steps = high ? 9 : 2;
    let prev = loop(bottom);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps, y = base + H * t, next = loop(y, dr * t);
      strip(walls, prev, next, high ? (j % 2 ? OXIDE : LIME) : BRICK);
      if (detail && j < steps) course(y - .11, dr * t + .045, .18, FLASHING);
      prev = next;
    }
    strip(walls, prev, loop(top, dr - .14), FLASHING);
    strip(walls, loop(top, dr - .14), loop(top - .66, dr - .14), SHADOW);
    cap([loop(top - .66, dr - .14).map(([u, , v]) => [u, v])], top - .66, roof, [.037, .034, .032], 1);
    return;
  }
  // A tank slab is level even on the cut into a hillside. Seat its high
  // side above grade, extend a cast plinth down to the downhill edge.
  const pad = Math.max(...ring.map(p => p[2])) + .245;
  top = Math.max(top, pad + (top - base) * .68);
  const rise = crown * .1, rim = top - rise;
  const foundation = style({ tex: TEX.CONCRETE, col: [.296, .277, .252], wear: .46 });
  strip(walls, loop(bottom - 1.4, .27), loop(pad - .098, .27), foundation);
  strip(walls, loop(pad - .098, .27), loop(pad, .174), RAIL);
  strip(walls, loop(pad, .174), loop(pad), ROOFLINE);
  strip(walls, loop(pad), loop(rim), surface);
  course(rim - .18, .049, .21, steel);
  course(pad, .03, .14, METAL);
  const lip = loop(rim), roofColour = oxide ? RUST_PLATE[tone] : VESSEL[tone];
  for (let i = 0; i < n; i++) {
    const a = lip[i], b = lip[(i + 1) % n];
    const mx = .5 * (a[0] + b[0]) - x, mz = .5 * (a[2] + b[2]) - z;
    const m = Math.hypot(mx, mz), inv = 1 / Math.hypot(m, rise);
    const uv = p => [p[0], p[1], p[2], p[0] - x, p[2] - z];
    roof.poly([uv(b), uv(a), [x, top, z, 0, 0]], [mx * rise * inv / m, m * inv, mz * rise * inv / m], roofColour, 2);
  }
  // Silo lift head or short central breather.
  const capW = Math.min(radius * .58, silo ? 2.45 : .79);
  walls.box(x, top - .31, z, capW, silo ? 1.94 : .62, capW * .78, 1, 0, silo ? skin : steel);
  walls.box(x, top + (silo ? 1.63 : .31), z, capW + .23, .14, capW * .78 + .23, 1, 0, FLASHING);
  if (!detail) return;
  const courses = Math.max(2, Math.round((rim - pad) / 2.07));
  for (let k = 1; k < courses; k++) course(pad + (rim - pad) * k / courses, .017, .042, oxide ? ROOFLINE : RAIL);
  // Double guard rail with regularly spaced uprights above the steel shell.
  for (const y of [.37, .82]) {
    const a = loop(rim + y, -.12), b = loop(rim + y + .048, -.12);
    strip(walls, a, b, steel);
    strip(walls, b, a, steel);
  }
  for (let j = 0; j < n; j++) {
    const p = ring[j], ax = (p[0] - x) / radius, az = (p[1] - z) / radius;
    walls.box(p[0] - ax * .12, rim - .03, p[1] - az * .12, .049, .9, .049, az, -ax, steel);
  }
  const start = seed % n;
  const ladder = (j, sign) => {
    const p = ring[j], q = ring[(j + 1) % n], L = dist(p, q);
    const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
    const off = (u, y, d, w, h, t, s) => walls.box(.5 * (p[0] + q[0]) + dx * u + dz * d, y,
      .5 * (p[1] + q[1]) + dz * u - dx * d, w, h, t, dx, dz, s);
    if (sign) {
      // The service ladder rises from a concrete foot to the rim platform.
      const safety = seed % 3 ? HAZARD : METAL;
      for (const u of [-.31, .31]) off(u, pad - .12, .28, .065, rim - pad + 1.03, .066, safety);
      for (let k = pad + .16; k < rim; k += .4) off(0, k, .28, .62, .047, .056, safety);
      off(0, rim, .28, .87, .074, .62, FLASHING);
    } else {
      // Twin downpipes, flange collars, elbows and a low pump cover.
      const H = rim - pad;
      for (const u of [-.24, .24]) {
        off(u, pad, .21, .175, H, .175, PIPE);
        off(u, rim, .02, .18, .17, .56, PIPE);
        for (let k = pad + .73; k < rim; k += 2.6) off(u, k, .21, .238, .13, .238, METAL);
      }
      off(0, pad - .46, .23, .96, .92, .57, steel);
    }
  };
  ladder(start, true);
  ladder((start + Math.floor(n / 2)) % n, false);
}


// Rail and port sheds have long uninterrupted spans. Subdivide only the
// loading side into corrugated roll-up doors, keep a continuous window ribbon
// near the eaves and structural steel at the panel joints.
const PORT = palette('557285 a9533e 647582 4f7368 3b5769 6d767a 855348');
function warehouse(row, rings, base, bottom, top, api, walls, roof, detail) {
  const [seed, , , , shape] = row, outer = rings[0], height = top - base;
  const col = row.look?.wall || pick(CONCRETE, seed), trim = row.look?.trim || pick(STONE, seed >> 4), acc = pick(PORT, seed >> 6);
  const metal = style({ tex: TEX.SMOOTH, col: acc, wear: .18 });
  const shell = { col, trim, acc, seed: seed & 65535, wear: .31, tex: TEX.CONCRETE };
  const blank = style(shell);
  let bay = 0, longest = 0;
  outer.forEach((a, i) => {
    const b = outer[(i + 1) % outer.length], span = dist(a, b) - 1.5 * Math.abs(b[2] - a[2]);
    if (span > longest) { bay = i; longest = span; }
  });
  const ridge = top - Math.min(1.95, height * .32);
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = dist(a, b);
    if (L < .05) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    const point = (u, t) => [a[0] + dx * u + dz * t, a[1] + dz * u - dx * t];
    const box = (u, h, out, W, H, D, s) => {
      const [x, z] = point(u, out);
      walls.box(x, h, z, W, H, D, dx, dz, s);
    };
    const n = Math.max(1, Math.round(L / 5.85)), W = L / n;
    const dock = ring === outer && i === bay && W > 3.8;
    const high = height >= 4.65 && L > 4;
    const band = high ? ridge : top;
    if (high) {
      const strip = style({ ...shell, g: [W, top - ridge, 1, 0],
        o: [W / 2 - .24, .12, top - ridge - .32, 0], fill: FILL.INDUSTRIAL, depth: .126, sw: .059 });
      walls.wall(a[0], a[1], b[0], b[1], ridge, ridge, top, 0, L, ridge, strip, n, a[2], b[2]);
    }
    const panel = style({ ...shell, rust: RUST.PANELS, g: [W, 2.61, 0, 0] });
    if (!dock) walls.wall(a[0], a[1], b[0], b[1], bottom, bottom, band, 0, L, base, panel, n, a[2], b[2]);
    for (let j = 0; j < n; j++) {
      if (dock) {
        const centre = W * (j + .5), u = W * j;
        const y = api.height(...point(centre, .16)), H = Math.min(4.3, band - y - .29);
        const half = Math.min(W * .38, 2.25);
        const door = H > 1.98 && (j % 4 !== 3 || n === 1);
        const s = door ? style({ ...shell, g: [W, 64, 1, 0], fill: FILL.ROLLER, depth: .23,
          o: [half, 64 + y - band + .04, 64 + y - band + H, 0], sw: .15 }) : panel;
        walls.wall(...point(u, 0), ...point(u + W, 0), bottom, bottom, band, 0, W,
          door ? band - 64 : base, s, 1, a[2] + (b[2] - a[2]) * j / n, a[2] + (b[2] - a[2]) * (j + 1) / n);
        if (detail && door) {
          box(centre, y + H + .09, .31, 2 * half + .76, .12, .88, metal);
          for (const t of [-1, 1]) {
            const c = centre + t * (half + .082);
            box(c, y - .15, .076, .157, H + .28, .18, metal);
            box(c, y - .16, .168, .18, .99, .21, HAZARD);
            box(c, y + .53, .172, .19, .2, .22, METAL);
          }
        }
      }
      if (detail && W > 3.2) box(j * W + .093, bottom, .038, .175, top - bottom, .18, RAIL);
    }
    if (detail && L > 1) {
      box(L * .5, top - .31, .038, L + .125, .32, .255, metal);
      if (high) box(L * .5, ridge - .096, .026, L, .132, .19, ROOFLINE);
    }
  }
  cover(row, rings, top, walls, roof, blank, detail);
  if (!detail || shape || longest < 14 || rings.length > 1) return;
  const a = outer[bay], b = outer[(bay + 1) % outer.length], L = dist(a, b);
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  // Paired louvres and ducts follow the bearing of the long wall. Only
  // install inside the actual outline, since many harbour sheds are L shaped.
  const inside = (x, z) => {
    let v = false;
    for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
      const p = outer[i], q = outer[j];
      if ((p[1] > z) !== (q[1] > z) && x < (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) + p[0]) v = !v;
    }
    return v;
  };
  for (let t = 5; t < L - 4; t += 11) {
    const x = a[0] + dx * t - dz * 4.5, z = a[1] + dz * t + dx * 4.5;
    if (!inside(x, z) || !inside(x - dz * 1.5, z + dx * 1.5) || !inside(x + dx * 2, z + dz * 2)) continue;
    walls.box(x, top, z, 3.6, .69, 1.4, dx, dz, RAIL);
    walls.box(x, top + .69, z, 3.42, .24, 1.32, dx, dz, SHADOW);
    walls.box(x, top + .93, z, 3.81, .12, 1.56, dx, dz, LIME);
  }
}

function outline(flat) {
  const ring = [];
  for (let i = 0; i < flat.length; i += 2) ring.push([flat[i] / 10, flat[i + 1] / 10]);
  return ring;
}

// A material decision is stored per building, never a texture from the mosaic.
// For a clipped or unusually concave footprint the flat top is a safe fallback.
function cap(rings, y, roof, colour, key) {
  const uv = rings.map(r => r.map(p => new THREE.Vector2(...p)));
  const pts = rings.flat().map(([x, z]) => [x, y, z, x, z]);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(uv[0], uv.slice(1))) {
    roof.poly([pts[c], pts[b], pts[a]], [0, 1, 0], colour, key);
  }
}

// The end walls of a gable roof on any outline: edges square to the ridge at
// both ends of the house. `heading` is the side one gable faces, if known.
function gableEnds(ring, heading) {
  let axis = null, least = Infinity;
  const face = heading == null ? null : [Math.sin(heading * Math.PI / 180), -Math.cos(heading * Math.PI / 180)];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = dist(a, b);
    if (L < 1.5) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], along = ring.map(p => p[0]*u[0] + p[1]*u[1]), across = ring.map(p => p[1]*u[0] - p[0]*u[1]);
    const l = Math.max(...along) - Math.min(...along), w = Math.max(...across) - Math.min(...across);
    if (l * w < least) { least = l * w; axis = (face ? Math.abs(face[0]*u[0] + face[1]*u[1]) >= .7071 : l >= w) ? u : [-u[1], u[0]]; }
  }
  if (!axis) return null;
  const along = ring.map(p => p[0]*axis[0] + p[1]*axis[1]), lo = Math.min(...along), hi = Math.max(...along), ends = [];
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length, b = ring[j], L = dist(a, b), m = (along[i] + along[j]) / 2;
    if (L > 1.5 && Math.abs(along[j] - along[i]) < .4 * L && Math.min(m - lo, hi - m) < (hi - lo) * .12) ends.push(i);
  });
  return ends.length > 1 && ends.length < ring.length - 1 ? ends : null;
}

function cover(record, rings, y, walls, roof, blank, detail) {
  const [seed, kind, , , shape, tint, tilt, limit] = record;
  const outer = rings[0];
  const colour = record.look?.roof ?? (shape === 0 ? FLAT : shape === 2 || shape === 4 ? SHEET : TILES)[tint];
  const key = shape === 0 ? 1 : shape === 2 || shape === 4 ? 2 : 0;
  if (!shape) {
    cap(rings, y, roof, colour, key);
    if (![2, 3, 8].includes(kind) && detail && seed % 4 === 1 && outer.length >= 4) {
      // Rooftop ventilation, positioned at a known interior point.
      const x = record[8] / 10, z = record[9] / 10;
      walls.box(x, y, z, 1.4, .76, .9, 1, 0, FLASHING);
      walls.box(x, y + .76, z, 1.53, .12, 1.04, 1, 0, METAL);
    }
    return;
  }
  const weights = rings.map(r => r.map(() => 1));
  if ((shape === 3 || (kind === 4 && shape === 2)) && outer.length === 4 && rings.length === 1) {
    const i = dist(outer[0], outer[1]) < dist(outer[1], outer[2]) ? 0 : 1;
    weights[0][i] = weights[0][i + 2] = 0;
  }
  const solve = w => { const solver = skeleton(rings, w); let r; do r = solver.next(); while (!r.done); return r.value; };
  const ends = shape === 3 && record.look && rings.length === 1 && (outer.length !== 4 || record.look.gable != null) ? gableEnds(outer, record.look.gable) : null;
  let sk = null;
  if (ends) { sk = solve([outer.map((_, i) => ends.includes(i) ? 0 : 1)]); if (!sk.ok || !(sk.t > .01)) sk = null; }
  sk ??= solve(weights);
  if (!sk.ok || !(sk.t > .01)) {
    cap(rings, y, roof, colour, key);
    return;
  }
  const slope = Math.min(tilt / 100, limit / (10 * sk.t)), inv = 1 / Math.hypot(1, slope);
  let chimney = null, best = 0;
  for (const face of sk.faces) {
    const e = sk.edges[face.e], a = y + face.t0 * slope, b = y + face.t1 * slope;
    const tri = dist(face.c, face.d) < .01;
    if (e.w < .5) {
      const corners = [[face.b[0], a, face.b[1]], [face.a[0], a, face.a[1]], [face.d[0], b, face.d[1]]];
      if (!tri) corners.push([face.c[0], b, face.c[1]]);
      // Same outward direction and plaster grid as the wall below, so the
      // light and the weathering carry on to the ridge.
      walls.poly(corners.map(p => [...p, e.dx * p[0] + e.dz * p[2], p[1] - y + 3]), [e.dz, 0, -e.dx], blank);
      continue;
    }
    const at = (p, h, v) => [p[0], h, p[1], e.dx * p[0] + e.dz * p[1], v / inv];
    const corners = [at(face.d, b, face.t1)];
    if (!tri) corners.push(at(face.c, b, face.t1));
    corners.push(at(face.b, a, face.t0), at(face.a, a, face.t0));
    roof.poly(corners, [e.dz * slope * inv, inv, -e.dx * slope * inv], colour, key);
    if (!detail || kind > 2 || seed % 5 === 0) continue;
    const area = (face.t1 - face.t0) * dist(face.a, face.b);
    if (area > best && area > 7) { best = area; chimney = face; }
  }
  if (chimney) {
    const f = chimney, e = sk.edges[f.e], p = k => (f.a[k] + f.b[k] + f.c[k] + f.d[k]) * .25;
    const x = p(0), z = p(1), h = y + (f.t0 + f.t1) * .5 * slope;
    walls.box(x, h - .38, z, .84, 1.53, .52, e.dx, e.dz, seed % 3 ? blank : BRICK);
    walls.box(x, h + 1.15, z, .98, .13, .66, e.dx, e.dz, ROOFLINE);
  }
}

// A wall is a single shader grid apart from the entrance and its ground-floor
// neighbours. The physical silhouette and window arrangement agree across LODs.
function facade(row, rings, base, bottom, top, api, walls, roof, detail) {
  const [seed, kind, , floors, shape] = row;
  const rotunda = kind === 13, campus = kind === 12, villa = kind === 0, old = kind === 1, block = kind === 2 || kind === 3 || campus;
  const garage = kind === 5, church = kind === 6, shop = kind === 7;
  const look = row.look ?? {}; // observed on the spot, see observed.js
  const col = look.wall || pick(villa ? VILLA : old && seed % 3 === 1 ? STONE : campus || shop || (block && seed % 5) ? CONCRETE : PAINT, seed);
  const trim = look.trim || pick(TRIM, seed >> 7), acc = look.shutters || pick(SHUTTERS, seed >> 8);
  const wear = .08 + (seed % 37) * .006;
  const tex = rotunda ? TEX.STONE : church || old ? TEX.LIME : block ? TEX.CONCRETE : seed % 3 ? TEX.PLASTER : TEX.ROUGH;
  const body = { col, trim, acc, wear, tex, seed: seed & 65535, clean: wear < .2 };
  const blank = style(body), stone = style({ col: trim, wear, tex: TEX.SMOOTH });
  const hf = (top - base) / floors, outer = rings[0];
  // Broad, flat post-war blocks have continuous ribbons of glazing and slab
  // edges. Keep narrower wings and end walls in the same family of panels.
  const ribbon = campus || block && !shape && floors >= 3 && outer.some((a, i) => dist(a, outer[(i + 1) % outer.length]) > 25);
  const bay = shop ? 4.1 : church ? 4.8 : kind === 3 ? 2.85 : old ? 3.04 : 3.38;
  let front = 0, score = -Infinity;
  // Prefer a broad, level wall. South-facing ties favour the sunlit side.
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length], L = dist(a, b);
    if (L < 2.4) continue;
    const mx = .5 * (a[0] + b[0]), mz = .5 * (a[1] + b[1]);
    const nx = (b[1] - a[1]) / L, nz = (a[0] - b[0]) / L;
    const road = api.road?.(mx + 4 * nx, mz + 4 * nz);
    const street = road && !road.layer && (road.x - mx) * nx + (road.z - mz) * nz > 1;
    const test = L - 1.8 * Math.abs(b[2] - a[2]) + (street ? 14 : 0) + (nz > .4 ? 1.3 : 0);
    if (test > score) { front = i; score = test; }
  }
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], length = dist(a, b);
    if (length < .05) continue;
    const main = ring === outer && i === front, dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    const n = Math.max(1, Math.round(length / bay)), w = length / n;
    const x = (u, t = 0) => a[0] + dx * u + dz * t, z = (u, t = 0) => a[1] + dz * u - dx * t;
    const box = (u, y, off, W, H, D, s) => walls.box(x(u, off), y, z(u, off), W, H, D, dx, dz, s);
    const show = w > 1.88 && (!(garage || rotunda) || main);
    const door = main && show && length > 2.4;
    const S = (seed ^ (i + 1) * 7949) & 65535;
    const band = ribbon && length > 14 && (campus || seed % 3 !== 2 || length > 25);
    const loggia = !band && block && !main && w > 2.4 && S % 3 === 1;
    const shutters = look.shutters === false ? false : look.shutters ? villa || old : (villa || old) && S % 5 !== 0;
    const type = band ? (S & 2 ? FILL.BLIND : FILL.CURTAIN) : shop ? FILL.CURTAIN : loggia ? FILL.LOGGIA : block ? FILL.BLIND : FILL.WINDOW;
    const half = band ? w * .5 - .13 : shop || loggia ? w * .5 - .17 : Math.min(w * (shutters ? .235 : .35), old ? .58 : block ? .79 : .61);
    const sill = band ? .83 : shop ? .28 : church ? hf * .36 : Math.min(.89, hf * .3);
    const head = Math.min(hf - .29, church ? hf * .88 : shop || loggia ? hf - .19 : old ? 2.76 : 2.31);
    const window = show ? style({ ...body, seed: S, g: [w, hf, floors, 0],
      o: [half, sill, head, church ? half : 0], fill: type,
      rust: band ? RUST.BANDS : old ? RUST.QUOINS : block ? RUST.PANELS : RUST.NONE,
      sw: old ? .15 : villa ? .09 : 0, shut: shutters ? 1 : 0, mun: old ? 2 : S & 1,
      depth: loggia ? .93 : shop ? .07 : .2, eave: shape ? .38 : .16 }) : blank;
    const high = Math.max(a[2], b[2]);
    const segment = (u, v, lo, hi, y0, mat, count, local = false) => {
      if (v - u < .01 || hi - lo < .01) return;
      walls.wall(x(u), z(u), x(v), z(v), lo, lo, hi, local ? 0 : u, local ? v - u : v,
        y0, mat, count, a[2] + u / length * (b[2] - a[2]), a[2] + v / length * (b[2] - a[2]));
    };
    walls.cur = { ax: a[0], az: a[1], dx, dz, L: length };
    const entrance = door ? Math.min(n - 1, Math.floor(n / 2)) : -1;
    const threshold = door ? api.height(x((entrance + .5) * w, .29), z((entrance + .5) * w, .29)) : 0;
    const lintel = base + hf;
    if (door && lintel - threshold > 2.14) {
      const u = entrance * w, v = u + w, h = Math.min(lintel - threshold - .09, shop || garage ? 2.57 : 2.27);
      const opening = Math.min(.5 * w - .18, shop || garage ? 2.07 : church ? 1.29 : .65);
      const frontDoor = style({ ...body, seed: S, g: [w, 64, 1, 0],
        o: [opening, 64 + threshold - lintel + .035, 64 + threshold - lintel + h, church ? .55 : 0],
        fill: garage ? FILL.ROLLER : FILL.DOOR, depth: .23, sw: .17 });
      const display = shop ? style({ ...body, seed: S, g: [w, hf, 1, 0],
        fill: FILL.SHOP, o: [w / 2 - .165, .19, Math.min(3.21, hf - .39), 0], sw: .079,
        depth: .34, mun: 4, shut: [2, 4, 8, 15, 20][seed % 5], acc: [.061, .07, .065] }) : window;
      segment(0, u, bottom, lintel, base, display, n);
      segment(u, v, bottom, lintel, lintel - 64, frontDoor, 1, true);
      segment(v, length, bottom, lintel, base, display, n);
      segment(0, length, lintel, top, base, window, n);
      if (detail) {
        box(u + w * .5, threshold + h + .04, .23, opening * 2 + .47, .12, .63, shop ? style({ col: pick(SHADE, seed) }) : stone);
        box(u + w * .5, threshold - .05, .11, opening * 2 + .19, .155, .32, stone);
      }
    } else segment(0, length, bottom, top, base, window, show ? n : 0);
    walls.cur = null;
    if (!detail || length < .5) continue;
    // Concrete ledges and rain hoods give the parallax windows a real cast shadow.
    const mid = length / 2;
    box(mid, top - .19, .045, length + .11, .2, shape ? .43 : .27, shape ? ROOFLINE : stone);
    if (old && floors > 1) {
      box(mid, lintel - .12, .082, length + .13, .19, .27, stone);
      box(mid, top - .38, .034, length + .07, .065, .17, stone);
    }
    const plinth = base + (villa || old ? .48 : .22);
    if (ring === outer && length > 2.4 && plinth > Math.min(a[2], b[2]) + .12) {
      const strip = style({ tex: old || villa ? TEX.STONE : TEX.SLAB, col: pick(STONE, seed >> 9), wear: .31 });
      const foot = (u, v) => {
        if (v - u < .035) return;
        walls.wall(x(u, .046), z(u, .046), x(v, .046), z(v, .046), bottom, bottom, plinth,
          u, v, base, strip, 0, a[2], b[2]);
      };
      if (door) { foot(0, entrance * w); foot((entrance + 1) * w, length); }
      else foot(0, length);
    }
    if (main && show && length > 4 && (villa || old || church)) {
      // Mirror the shader's window hash, so only open shutters cast
      // physical side shadows. No second shutter skin on closed glass.
      const leaves = shutters && w > 2.67 ? elevation(a, b, walls) : null;
      const wood = leaves && style({ tex: TEX.SMOOTH, col: acc, wear: .18 });
      // Sills and occasional lintels sit in front of the existing window
      // shader. Leave a small return beside shutters and the door canopy.
      for (let j = 0; j < Math.min(floors, 5); j++) for (let k = 0; k < n; k++) {
        if (!j && k === entrance) continue;
        const u = (k + .5) * w, y = base + j * hf;
        box(u, y + sill - .068, .064, 2 * half + .26, .086, .246, stone);
        if (leaves) {
          const state = (cellHash(S, k, j) & 255) / 255;
          if (state >= SHUT.CLOSED && state < SHUT.OPEN) {
            for (const dir of [-1, 1]) {
              const c = u + dir * (half * 1.5 + .094);
              const l = c - half * .46, r = c + half * .46;
              leaves.face(l, r, y + sill, y + head, .091, wood);
              leaves.column(dir < 0 ? l : r, y + sill, y + head, dir < 0 ? 0 : .091, dir < 0 ? .091 : 0, wood);
              leaves.face(l, r, y + sill + .246, y + sill + .303, .099, GUARD);
              leaves.face(l, r, y + head - .285, y + head - .234, .099, GUARD);
            }
          }
        }
        if (old && (j === 1 || floors < 3)) {
          box(u, y + head + .087, .069, 2 * half + .36, .12, .27, stone);
          box(u, y + head + .206, .082, 2 * half + .49, .067, .29, stone);
        }
      }
    }
    if (shop && main && n > 1 && hf > 2.73) {
      const canvas = style({ col: pick(SHADE, seed), wear: .09, tex: TEX.SMOOTH });
      const topEdge = base + Math.min(3.48, hf - .08);
      for (let k = 0; k < n; k++) {
        if (k === entrance) continue;
        const l = w * k + .17, r = l + w - .34;
        const highPt = u => [x(u), topEdge, z(u)];
        const lowPt = u => [x(u, .96), topEdge - .31, z(u, .96)];
        const flap = [lowPt(r), lowPt(l), highPt(l), highPt(r)];
        walls.flat(flap, canvas); walls.flat(flap.reverse(), canvas);
        box((l + r) / 2, topEdge - .51, .953, w - .34, .204, .045, canvas);
      }
    }
    if (!band && (villa || block || old) && show && floors > 1 && n > 2 && S % 4 === 1) {
      const u = w * (1 + (S % (n - 1))), y = base + hf * Math.min(floors - 1, 1 + (S % 3)) + .66;
      box(u, y, .185, .78, .51, .38, LIME);
      box(u + .061, y + .064, .389, .49, .383, .029, FLASHING);
      for (let j = 1; j < 5; j++) box(u + .06, y + .06 + j * .078, .407, .47, .018, .022, RAIL);
    }
    if (band) {
      // Avoid drawing relief on both sides of the same thin division.
      for (let j = 1; j < floors; j++) {
        const y = base + j * hf;
        box(mid, y - .12, .06, length, .21, .29, j === 1 ? FLASHING : stone);
      }
      if (n <= 24) for (let k = 1; k < n; k += 2) {
        box(k * w, base + .56, .055, campus ? .237 : .125, top - base - .8, campus ? .46 : .26, stone);
      }
    }
    if (look.balcony !== false && !band && main && show && length >= 4.8 && floors > 1 && (villa || old || block)) {
      const nBalcs = block && n > 6 ? 2 : 1;
      for (let k = 0; k < nBalcs; k++) {
        const colIdx = nBalcs === 2 ? Math.floor(n * (k ? .74 : .26)) : entrance;
        const terrace = villa && n >= 2 && seed % 3 !== 2;
        const u = (colIdx + (terrace ? 0 : .5)) * w, W = terrace ? 1.89 * w : Math.min(3.1, w * .88);
        const first = villa || old ? 1 : 1 + (seed & 1);
        for (let j = first; j < floors; j += old || (villa && !terrace) ? floors : 1) {
          const y = base + j * hf;
          if (y < high + 1.75) continue;
          box(u, y, .43, W, .16, .97, stone);
          if (old || (villa && !terrace)) {
            for (let post = -2; post <= 2; post++) box(u + post * W / 4.3, y + .16, .86, .041, .8, .042, METAL);
            box(u, y + .41, .87, W, .041, .062, METAL);
          } else box(u, y + .14, .87, W, .76, .089, terrace ? stone : blank);
          if (terrace && j === floors - 1 && (S & 1) && hf > 2.54) {
            const fabric = style({ tex: TEX.SMOOTH, col: pick(SHADE, seed >> 7), wear: .114 });
            const back = y + head + .081, front = back - .337;
            const strips = Math.max(6, Math.floor(W / .344) | 1);
            const P = (v, h, d) => [x(v, d), h, z(v, d)];
            const E = elevation(a, b, walls);
            for (let p = 0; p < strips; p++) {
              const lo = u - W / 2 + W * p / strips, hi = lo + W / strips, colour = p & 1 ? FASCIA : fabric;
              const sheet = [P(lo, back, 0), P(hi, back, 0), P(hi, front, 1.07), P(lo, front, 1.07)];
              walls.flat(sheet, colour); walls.flat(sheet.reverse(), colour);
              E.face(lo, hi, front - .145, front, 1.07, colour);
            }
          }
          box(u, y + .94, .87, W + .105, .055, .125, METAL);
          for (const s of [-1, 1]) box(u + s * (W / 2 - .056), y + .14, .46, .098, .76, .87, stone);
        }
      }
    }
    if (villa && length > 5.2 && length < 27 && (main || (i & 1) === 0)) {
      const g = a[2] - .29;
      box(.27, g, .08, .11, top - g - .06, .105, FLASHING);
    }
  }
  if (rotunda) {
    const points = y => outer.map(([x, z]) => [x, y, z]);
    strip(walls, points(top), points(top + .19), stone);
    cover(row, rings, top + .19, walls, roof, blank, detail);
  } else cover(row, rings, top, walls, roof, blank, detail);
}


// Northern Adriatic housing: warm rendered masonry, concrete stair cores,
// inset galleries on the sea side, and painted or exposed balcony panels.
// Height, footprint and floor count come from the bake. Elevations and
// palettes are inferred from the form of the block, not surveyed colours.
const RENDER = palette('cebfa8 d9c9ae c2bfb0 c9c3b9 d5b48f c0b198 abb4af d0cbc1 d7c7bc cab490 c7ae96');
const PANEL = palette('a65239 c28b37 51756d 506f81 b76a38 768553 447b85 a3604b be8c4c 658583 985a3e 9d845a');
const RECESS = palette('615b52 554f48 515554 566062 655549');
const VILLA = palette('d9b780 deb797 c3c9b8 d6cab4 c09b78 dbcfb6 d89c7a caba92 c8ccc3 e0cda0 d6af84 d8bda2 e6dbc5 b3c1b6 c59b85');
const GALLERY = style({ tex: TEX.CONCRETE, col: [.385, .365, .315], wear: .18 });
const DARK_FRAME = style({ tex: TEX.SMOOTH, col: [.097, .112, .117], wear: .1 });
const FASCIA = style({ tex: TEX.SMOOTH, col: [.707, .687, .62], wear: .15 });
const SOFFIT = style({ tex: TEX.CONCRETE, col: [.225, .217, .196], wear: .28 });
const MORTAR = style({ tex: TEX.SLAB, col: [.267, .266, .253], wear: .23 });
const GUARD = style({ tex: TEX.SMOOTH, col: [.116, .123, .117], wear: .17 });

// Continuous wall-local coordinates. Depth is positive outwards. A single
// authored panel may carry several windows and all the storeys above it.
function elevation(a, b, walls) {
  const L = dist(a, b), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  const X = (u, d) => a[0] + dx * u + dz * d, Z = (u, d) => a[1] + dz * u - dx * d;
  const P = (u, h, d) => [X(u, d), h, Z(u, d)];
  const face = (u, v, lo, hi, d, mat, count = 0, origin = lo) => {
    if (v - u < .005 || hi - lo < .005) return;
    walls.wall(X(u, d), Z(u, d), X(v, d), Z(v, d), lo, lo, hi, 0, v - u, origin, mat, count,
      a[2] + u / L * (b[2] - a[2]), a[2] + v / L * (b[2] - a[2]));
  };
  const column = (u, lo, hi, d1, d2, mat) => {
    // Decreasing depth gives a right-facing reveal on the left of the bay.
    walls.flat([P(u, lo, d2), P(u, lo, d1), P(u, hi, d1), P(u, hi, d2)], mat);
  };
  const deck = (u, v, y, d1, d2, mat) => walls.flat([P(u, y, d1), P(v, y, d1), P(v, y, d2), P(u, y, d2)], mat);
  const box = (u, y, d, width, height, depth, mat) => {
    if (height > .01) walls.box(X(u, d), y, Z(u, d), width, height, depth, dx, dz, mat);
  };
  return { L, dx, dz, X, Z, face, column, deck, box };
}

function liftRoom(row, rings, top, long, colour, walls, detail) {
  const [seed, kind] = row, outer = rings[0], a = outer[long], b = outer[(long + 1) % outer.length];
  const L = dist(a, b), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  const X = row[8] / 10, Z = row[9] / 10;
  const inside = (x, z) => {
    let v = false;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const p = ring[i], q = ring[j];
      if ((p[1] > z) !== (q[1] > z) && x < (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) + p[0]) v = !v;
    }
    return v;
  };
  // Only sites with room for an entire overrun get one. A roof point need
  // not be the centroid on a stepped or C-shaped footprint.
  const tower = kind === 3, high = row[3] >= 16;
  const width = Math.min(L * .53, high ? 8.6 : tower ? 6.7 : 4.65), depth = tower ? 5.26 : 3.34;
  if (width < 2.45) return;
  const height = high ? 3.85 : tower ? 2.86 : 1.94;
  const build = (x, z) => {
    for (const s of [-1, 0, 1]) for (const t of [-1, 0, 1]) {
      const i = s * (width / 2 + .26), j = t * (depth / 2 + .26);
      if (!inside(x + dx * i + dz * j, z + dz * i - dx * j)) return false;
    }
    const box = (u, v, h, w, d, H, mat) => walls.box(x + dx * u + dz * v, top + h, z + dz * u - dx * v, w, H, d, dx, dz, mat);
    box(0, 0, 0, width, depth, height, colour);
    box(0, 0, height - .052, width + .38, depth + .38, .226, FASCIA);
    if (detail) {
      for (const s of [-1, 1]) {
        box(0, s * depth * .5, height * .38, width * .59, .11, .65, DARK_FRAME);
        for (let j = 0; j < 3; j++) box(0, s * (depth * .5 + .061), height * .38 + .133 + j * .18, width * .59, .068, .04, RAIL);
      }
      if (tower || (seed & 2)) {
        const u = width * .29;
        box(u, 0, height, .089, .089, 2.97, GUARD);
        box(u, 0, height + 2.83, 1.24, .056, .054, RAIL);
        box(u, 0, height + 2.48, .85, .047, .054, RAIL);
      }
    }
    return true;
  };
  // Long blocks have several entrances and lift enclosures aligned along
  // their principal axis. Preserve the same silhouette on the distant mesh.
  if (!tower && L > 38) {
    const n = Math.round(L / 18);
    let built = false;
    for (let j = 0; j < n; j++) {
      const u = (j + .5) * L / n;
      if (build(a[0] + dx * u - dz * 5.2, a[1] + dz * u + dx * 5.2)) built = true;
    }
    if (built) return;
  }
  if (!build(X, Z)) {
    for (const v of [3.7, 6.1]) if (build((a[0] + b[0]) * .5 - dz * v, (a[1] + b[1]) * .5 + dx * v)) break;
  }
}

// Vertical runs of recessed windows and balcony doors sit behind real
// balcony slabs. All cross-sections close at the ends to cast correct shadows.
function gallery(E, first, last, y, top, H, count, columnCount, seed, accent, body, panel, detail) {
  const { face, column, deck } = E;
  const u = first + .155, v = last - .155, length = v - u;
  const bays = Math.max(1, columnCount), width = length / bays;
  const depth = Math.min(1.11, .4 * width), front = .125;
  const frame = style({ ...body, col: pick(RECESS, seed >> 7), trim: pick(TRIM, seed >> 14),
    seed, g: [width, H, count], fill: FILL.BLIND, mun: 3, o: [Math.min(width * .414, 1.185), .14, H - .35, 0], depth: .1 });
  face(u, v, y, top, -depth, frame, bays);
  face(first, u, y, top, 0, panel);
  face(v, last, y, top, 0, panel);
  column(u, y, top, 0, -depth, SOFFIT);
  column(v, y, top, -depth, 0, SOFFIT);
  deck(u, v, top, 0, -depth, SOFFIT);
  if (bays > 2) for (let k = 2; k < bays; k += 2) {
    const at = u + k * width;
    face(at - .065, at + .065, y, top, -.032, panel);
    if (detail) {
      column(at - .065, y, top, -depth, -.032, GALLERY);
      column(at + .065, y, top, -.032, -depth, GALLERY);
    }
  }
  for (let j = 0; j < count; j++) {
    const lo = y + H * j;
    const painted = (seed & 7) === 2 ? (j % 4 < 2 ? accent : panel) : (seed & 7) === 1 ? panel : accent;
    face(first, last, lo, lo + .184, front + .042, FASCIA);
    face(u, v, lo + .184, lo + .921, front, painted);
    // The soffit is a continuous slab above the windows of the lower floor.
    deck(u, v, lo + .009, front + .042, -depth, SOFFIT);
    if (!detail) continue;
    deck(u, v, lo + .184, -depth, front + .042, GALLERY);
    deck(u, v, lo + .92, .013, front, GALLERY);
    face(u, v, lo + 1.007, lo + 1.066, front + .015, GUARD);
    // Some original balconies have subsequently been glazed.
    if (width > 1.9 && ((seed + j * 7) % 13) < 3) {
      const k = (seed + j) % bays;
      const glass = style({ ...body, col: [.18, .2, .218], seed, g: [width, H, 1],
        o: [width / 2 - .059, 1.036, H - .071, 0], fill: FILL.CURTAIN, mun: 3, depth: .059 });
      face(u + k * width, u + (k + 1) * width, lo + 1.03, lo + H, -.069, glass, 1, lo);
    }
  }
}


// Elevation families come from the measured plan, storey count and side
// facing the water. Buildings around a shared court should read as a set.
function housing(row, rings, base, bottom, top, api, walls, roof, detail) {
  const [seed, kind, , levels, shape] = row, outer = rings[0];
  const tower = kind === 3, high = levels >= 15, twin = levels >= 27;
  const coast = shape && levels < 7;
  const bay = tower ? 2.98 : coast ? 3.04 : 3.24;
  const group = Math.abs(Math.floor(row[8] / 1950) * 317 + Math.floor(row[9] / 1500) * 67);
  const family = twin ? 1 : high ? 2 : tower ? group % 3 : (group + seed) % 4;
  const tone = twin ? 3 : high ? 7 : group % PANEL.length;
  const accentColour = row.look?.accent || PANEL[(tone + ((seed >> 10) % 4 === 1 ? twin || high ? 0 : 3 : 0)) % PANEL.length];
  const trim = pick(TRIM, seed >> 10);
  const look = row.look ?? {};
  const body = { col: look.wall || pick(RENDER, (seed >> 4) + group), trim: look.trim || trim, acc: look.shutters || pick(SHUTTERS, seed >> 14),
    seed: seed & 65535, wear: .142 + (seed % 33) * .007, tex: coast ? TEX.LIME : TEX.CONCRETE };
  const ends = look.ends && style({ ...body, col: look.ends }); // a plain end wall, seen on the spot
  const accent = style({ ...body, col: accentColour, wear: .218, tex: coast ? TEX.LIME : TEX.SLAB });
  const panel = style({ ...body, rust: RUST.PANELS, g: [3.18, 2.98, 0] });
  const plain = style({ ...body, tex: TEX.PLASTER });
  const baseMat = style({ tex: coast ? TEX.STONE : TEX.SLAB, col: pick(STONE, seed), wear: .316 });
  const lobby = Math.min(3.54, (top - base) / levels * 1.108), split = base + lobby;
  const count = levels - 1, H = (top - split) / count;
  let principal = 0, longest = 0, front = 0, score = -Infinity;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length], L = dist(a, b);
    if (L > longest) { longest = L; principal = i; }
    if (L < 2.51) continue;
    const nx = (b[1] - a[1]) / L, nz = (a[0] - b[0]) / L;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const r = api.road?.(mx + nx * 4, mz + nz * 4);
    const street = r && !r.layer && (r.x - mx) * nx + (r.z - mz) * nz > 1;
    const rank = L - 1.75 * Math.abs(b[2] - a[2]) + (street ? 16 : 0) + (nz < -.36 ? 1 : 0);
    if (rank > score) { score = rank; front = i; }
  }
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const E = elevation(a, b, walls), { L, dx, dz, X, Z, face, box } = E;
    if (L < .051) continue;
    const main = ring === outer && i === front;
    const S = (seed ^ ((i + 1) * 4177)) & 65535;
    const n = Math.max(1, Math.round(L / bay)), w = L / n;
    const sunny = -dx > .16 || (-dx > -.3 && dz < -.3);
    const longSide = L > Math.min(longest * .79, 16.4);
    const end = L < longest * .51 && !tower && longest > 18 && !main;
    const blank = L < 2.27 || (end && S % 3 !== 2) || (tower && L < 4.1 && longest > 13);
    const enclosing = H < 2.7 ? .776 : .857;
    const half = Math.min(w * .355, coast ? .61 : family === 2 ? .952 : .814);
    const wall = style({ ...body, seed: S, g: [w, H, count], fill: coast ? FILL.WINDOW : FILL.BLIND,
      o: [half, enclosing, Math.min(H - .256, enclosing + (coast ? 1.44 : 1.549)), 0],
      shut: coast && S % 4 ? 1 : 0, sw: coast ? .119 : .048, mun: coast ? 1 : family & 1 ? 3 : 0,
      rust: coast ? RUST.NONE : RUST.PANELS, depth: coast ? .28 : .176 });
    const stairs = style({ ...body, seed: S, g: [w, H, count], fill: FILL.WINDOW,
      col: accentColour, mun: 1, o: [Math.min(.552, w * .242), .37, H - .368, 0], depth: .23 });
    // The upper walls sit on a masonry base, independent of the slope.
    const doorBay = Math.floor(n / 2);
    const baseWindow = style({ ...body, seed: S, col: pick(STONE, S), tex: coast ? TEX.STONE : TEX.SLAB,
      g: [w, lobby, 1], o: [half, .941, Math.min(lobby - .28, 2.32), 0], fill: FILL.BLIND, depth: .21 });
    if (ends && !main && L < longest * .72) {
      face(0, L, bottom, split, 0, baseMat);
      face(0, L, split, top, 0, ends);
    } else if (blank) {
      face(0, L, bottom, split, 0, baseMat);
      face(0, L, split, top, 0, family === 0 || S % 3 === 1 ? accent : panel);
      // A stair tower breaks up the blind end of a slab.
      if (L > 7.59 && end && S % 4 !== 0) {
        const u = .6 * w;
        face(u, u + w, split, top, .131, stairs, 1);
        E.column(u, split, top, 0, .131, GALLERY);
        E.column(u + w, split, top, .131, 0, GALLERY);
      }
    } else {
      const doorU = (doorBay + .5) * w;
      const threshold = main ? api.height(X(doorU, .23), Z(doorU, .23)) : 0;
      const door = main && split > threshold + 2.15;
      if (door) {
        const u = doorBay * w, v = u + w, halfDoor = Math.min(1.05, w * .375), h = Math.min(2.51, split - threshold - .091);
        const entry = style({ ...body, col: [.211, .193, .163], seed: S, g: [w, 64, 1],
          o: [halfDoor, 64 + threshold - split + .03, 64 + threshold - split + h, 0], fill: FILL.DOOR,
          sw: .114, depth: .25, mun: 4, tex: TEX.SLAB });
        face(0, u, bottom, split, 0, baseWindow, doorBay, base);
        face(u, v, bottom, split, 0, entry, 1, split - 64);
        face(v, L, bottom, split, 0, baseWindow, n - doorBay - 1, base);
        if (detail) {
          box(doorU, threshold + h + .028, .49, w + .45, .197, 1.26, accent);
          box(doorU, threshold - .029, .21, 2 * halfDoor + .45, .126, .56, MORTAR);
          for (const d of [-1, 1]) box(doorU + d * (halfDoor + .136), threshold, .062, .173, h, .261, FASCIA);
        }
      } else face(0, L, bottom, split, 0, baseWindow, n, base);
      const bayKind = k => {
        if (n === 1) return 'windows';
        if (!sunny && (main && k === doorBay || (k + (S % 2)) % 6 === 2)) return 'stair';
        if (tower) {
          if (twin && L < 10) return k === 0 ? 'stair' : 'windows';
          if (n < 3) return sunny ? 'gallery' : 'windows';
          if (family === 1 && longSide) return k === doorBay ? 'stair' : k % 5 === 0 || k % 5 === 1 ? 'gallery' : 'windows';
          if (family === 2) return k < 2 || k >= n - 2 ? 'gallery' : k === doorBay ? 'stair' : 'windows';
          if (sunny) return k === doorBay && n >= 5 ? 'windows' : 'gallery';
          return k === 0 || k === n - 1 ? 'gallery' : 'windows';
        }
        if (!longSide || n < 3) return 'windows';
        if (coast) return sunny && (k % 5 === 1 || k % 5 === 2) ? 'gallery' : 'windows';
        if (!sunny) return k % 6 === 4 && family !== 1 ? 'gallery' : 'windows';
        if (family === 0) return k % 4 === 2 ? 'windows' : 'gallery';
        if (family === 1) return k % 6 < 3 ? 'gallery' : 'windows';
        if (family === 2) return k % 5 === 2 ? 'stair' : 'gallery';
        return k % 5 > 2 ? 'gallery' : 'windows';
      };
      const seen = k => { const type = bayKind(k); return look.balcony === false && type === 'gallery' ? 'windows' : type; };
      for (let k = 0; k < n;) {
        const type = seen(k);
        let last = k + 1;
        while (last < n && seen(last) === type && (type !== 'gallery' || last - k < 4)) last++;
        const u = w * k, v = w * last;
        if (type === 'gallery') {
          gallery(E, u, v, split, top, H, count, last - k, (S + 79 * k) & 65535, accent, body, panel, detail);
        } else if (type === 'stair') {
          face(u, v, split, top, .152, stairs, last - k);
          E.column(u, split, top, 0, .152, MORTAR);
          E.column(v, split, top, .152, 0, MORTAR);
          if (detail) {
            box(u + .061, split, .174, .128, top - split, .123, FASCIA);
            box(v - .061, split, .174, .128, top - split, .123, FASCIA);
          }
        } else {
          face(u, v, split, top, 0, wall, last - k);
          if (detail && (coast || family !== 0)) for (let j = 0; j < count; j++) {
            const y = split + j * H;
            face(u, v, y + .048, y + (coast ? .152 : .247), .036, coast ? FASCIA : GALLERY);
            if (!coast && (j + S + k) % 5 === 1 && v - u > 2.37) {
              box(u + .522, y + .29, .164, .745, .424, .343, FASCIA);
              face(u + .365, u + .804, y + .337, y + .657, .341, FLASHING);
            }
          }
        }
        k = last;
      }
    }
    if (L > .67) {
      face(0, L, top - .276, top, .062, coast ? ROOFLINE : FASCIA);
      face(0, L, split - .216, split, .082, MORTAR);
      if (detail) {
        E.deck(0, L, top, -.015, .062, FLASHING);
        if (!shape) box(L * .5, top - .01, -.037, L + .066, .294, .183, GALLERY);
        if (coast) box(.182, a[2] - .15, .091, .105, top - a[2] + .065, .117, FLASHING);
      }
    }
  }
  cover(row, rings, top, walls, roof, plain, detail);
  if (!shape && levels >= 4) liftRoom(row, rings, top, principal, family === 0 ? panel : accent, walls, detail);
}

// Wide commercial footprints share their materials across sections cut
// by service roads. Two scales of glazing and a deep, screened upper
// storey distinguish the mall from the apartments across Zvonimirova.
const CLADDING = palette('a95432 af7246 566367 8b6352 767e80 b38153');
const STORE_LETTER = style({ tex: TEX.SMOOTH, col: [.96,.945,.88], wear: .012, clean: true });
const STORE_PANEL = style({ tex: TEX.SMOOTH, col: [.705,.109,.029], wear: .033, clean: true });

// Facing the Zvonimirova entrance. One mapped footprint was split into
// several parts by service lanes, so only label the two public elevations.
function ztc(E, walls, lower, ledge) {
  const { L, dx, dz, X, Z, box } = E;
  if (!(L>106 && dx>.9 || L>15 && dz>.9 && X(L*.5,0)>-2645)) return;
  const center = L>106 ? L*.76 : L*.5;
  const y = (lower+ledge)/2 - 1.65;
  box(center,y-.87,.55,13.8,5.04,.38,DARK_FRAME);
  box(center,y-.67,.772,13.36,4.64,.1,STORE_PANEL);
  const bar = (x,h,w,t)=>box(center-x,y+h,.97,w,t,.28,STORE_LETTER);
  for (const z of [-3.84,3.84]) {
    bar(z,0,3.08,.64);
    bar(z,2.66,3.08,.64);
  }
  const front=(x,h)=>[X(center-x,1.108),y+h,Z(center-x,1.108)];
  walls.flat([front(-5.38,.62),front(-4.52,.62),front(-2.30,2.68),front(-3.16,2.68)],STORE_LETTER);
  bar(0,0,.78,2.66); bar(0,2.66,3.16,.64);
  bar(2.68,.64,.76,2.02);
}
function commercial(row, rings, base, bottom, top, walls, roof, detail) {
  const seed = row[0], height = top - base;
  const lower = base + Math.min(height * .4, 4.49);
  const ledge = top - Math.min(3.62, height * .32);
  const band = style({ tex: TEX.SMOOTH, col: pick(CLADDING, seed), wear: .057, clean: true });
  const shell = style({ tex: TEX.SLAB, col: pick(CONCRETE, seed), rust: RUST.PANELS,
    g: [2.28, 1.241, 0], wear: .074, clean: true });
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const E = elevation(ring[i], ring[(i + 1) % ring.length], walls), { L, face, box, deck } = E;
    if (L < .05) continue;
    if (L < 6.37 || ring !== rings[0]) {
      face(0, L, bottom, top, 0, shell);
      continue;
    }
    const bays = Math.max(2, Math.round(L / 3.78)), w = L / bays;
    const S = (seed ^ (i + 9) * 7949) & 65535;
    const glass = { seed: S, tex: TEX.SMOOTH, trim: [.2, .22, .237], col: [.09, .11, .129],
      mun: 4, clean: true, wear: .04, depth: .127 };
    const lobby = style({ ...glass, g: [w, lower - base, 1], fill: FILL.SHOP,
      o: [w / 2 - .156, .212, lower - base - .272, 0], shut: [2, 4, 15][S % 3] });
    const pane = style({ ...glass, g: [w * .5, top - ledge, 1], fill: FILL.CURTAIN,
      o: [w * .25 - .051, .114, top - ledge - .384, 0] });
    face(0, L, bottom, lower, 0, lobby, bays, base);
    face(0, L, lower, ledge, 0, shell);
    face(0, L, ledge, top, 0, pane, bays * 2);
    face(0, L, top - .38, top, .078, DARK_FRAME);
    const reach = Math.min(L, (S % 3 + 3) * w);
    const start = S % 2 ? L - reach : 0;
    face(start, start + reach, lower, ledge, .188, band);
    deck(start, start + reach, ledge, 0, .188, DARK_FRAME);
    face(0, L, lower - .258, lower, .424, DARK_FRAME);
    if (seed===1947335230 && ring===rings[0]) ztc(E,walls,lower,ledge);
    if (!detail) continue;
    deck(0, L, lower - .258, .424, 0, GUARD);
    deck(0, L, lower, 0, .424, FLASHING);
    for (let n = 1; n < bays; n++) box(n * w, base, .113, .227, lower - base, .253, MORTAR);
    for (let u = start + .29; u < start + reach; u += .72) {
      box(u, lower, .272, .092, ledge - lower + .09, .271, band);
    }
    if (L > 17.5) {
      box(L * .5, lower - .381, .79, w * 2.67, .154, 1.74, FASCIA);
      for (const u of [L * .5 - w, L * .5 + w]) box(u, base, 1.282, .146, lower - base - .29, .146, GUARD);
    }
  }
  cover(row, rings, top, walls, roof, shell, detail);
}

function buildRow(row, api, walls, roof, detail) {
  const rings = [];
  let low = row.ground, high = row.ground, sum = 0, count = 0;
  // Include samples along long walls so their downhill sides always meet the terrain.
  for (let k = 10; k < row.length; k++) {
    const ring = outline(row[k]);
    rings.push(ring);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], steps = Math.ceil(dist(a, b) / 5.7);
      for (let j = 0; j < steps; j++) {
        const y = api.height(a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps);
        if (!j) a.push(y);
        low = Math.min(low, y); high = Math.max(high, y); sum += y; count++;
      }
    }
  }
  const height = row[2] / 10;
  const base = Math.max(high + 1.45 - height, .5 * (row.ground + sum / Math.max(1, count)));
  if (row[1] >= 8 && row[1] <= 11) vessel(row, rings[0], base, low - 1.7, base + height, walls, roof, detail);
  else if (row[1] === 4) warehouse(row, rings, base, low - 1.7, base + height, api, walls, roof, detail);
  else if (row.commercial) commercial(row, rings, base, low - 1.7, base + height, walls, roof, detail);
  else if (row[3] >= 3 && (row[1] === 2 || row[1] === 3 || (row[1] === 0 && row[4] === 0 && row[3] >= 4))) {
    housing(row, rings, base, low - 1.7, base + height, api, walls, roof, detail);
  } else facade(row, rings, base, low - 1.7, base + height, api, walls, roof, detail);
}

export function createBuildings(ctx, tiles, api) {
  // Register the exact same footprint once on every device. Collisions must
  // survive LOD swaps, rapid travel, and render tile eviction.
  const largeStores = new Set();
  const occupied = new Map(), blockKey = (i, j) => i * 2048 + j;
  api.housing = (x, z) => {
    const i = Math.floor(x / 48), j = Math.floor(z / 48);
    let density = 0;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      density += occupied.get(blockKey(a, b)) ?? 0;
    }
    return density;
  };
  for (const list of Object.values(tiles)) for (const row of list) {
    const x = row[8] / 10, z = row[9] / 10, ground = row.ground = api.height(x, z);
    if (row.look?.gone) continue;
    const top = ground + row[2] / 10;
    const block = blockKey(Math.floor(x / 48), Math.floor(z / 48));
    occupied.set(block, (occupied.get(block) ?? 0) + (row[1] === 5 ? .3 : Math.min(4, row[3])));
    for (let k = 10; k < row.length; k++) {
      const r = row[k];
      for (let n = r.length, j = 0, i = n - 2; j < n; i = j, j += 2) {
        const ax = r[i] / 10, az = r[i + 1] / 10, bx = r[j] / 10, bz = r[j + 1] / 10;
        const margin = Math.min(20, 2.5 + .32 * Math.max(Math.abs(ax - x), Math.abs(az - z), Math.abs(bx - x), Math.abs(bz - z)));
        if (row[1] === 7 && row[3] >= 3 && !row[4] && Math.hypot(ax - bx, az - bz) > 31) largeStores.add(row[0]);
        api.wall(ax, az, bx, bz, ground - margin, top + .45 * margin);
      }
    }
  }
  for (const list of Object.values(tiles)) for (const row of list) {
    if (row[1] === 7) row.commercial = largeStores.has(row[0]);
  }
  const coverMaterial = once(ctx, 'roofs', () => roofMaterial(ctx));
  // Each tile has a table of wall styles of its own. A new material would make
  // three.js put the whole shader text together again, so used ones come back.
  const resting = once(ctx, 'walls', () => []);
  function* parts(i, j, near) {
    const list = tiles[i + ',' + j];
    if (!list?.length) return null;
    const table = new StyleTable(), walls = new FacadeBuf(table, !!ctx.quality.phone), roof = new RoofBuf();
    let done = 0;
    for (const row of list) if (!row.look?.gone) { buildRow(row, api, walls, roof, !!near && !ctx.quality.phone); if (++done % 6 === 0) yield; }
    yield;
    const texture = table.texture(); free(table.u, table.h);   // the card gets a copy of its own
    const material = resting.pop() ?? facadeMaterial(ctx, { texture: () => texture });
    material.styles.value = texture;
    const group = new THREE.Group();
    group.name = 'expansion-houses:' + i + ',' + j;
    for (const buf of [walls, roof]) {
      if (!buf.n) continue;
      const g = buf.geometry();
      g.userData.tile = true;
      if (buf === walls) g.addEventListener('dispose', () => { texture.dispose(); resting.push(material); });
      const mesh = new THREE.Mesh(g, buf === walls ? material : coverMaterial);
      mesh.name = buf === walls ? 'expansion-walls' : 'expansion-roofs';
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = mesh.receiveShadow = !!near;
      group.add(mesh);
    }
    return group;
  }
  function build(i, j, near) { const run = parts(i, j, near); let r; do r = run.next(); while (!r.done); return r.value; }
  return { build, parts, only(own) { for (const k in tiles) if (k !== own) delete tiles[k]; }, dispose() { occupied.clear(); coverMaterial.dispose(); for (const m of resting) m.dispose(); resting.length = 0; } };
}
