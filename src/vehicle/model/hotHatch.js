// Kvarner RS. Metres in the body frame, nose towards -Z. The pieces share
// the car's trim and lamp materials, including dirt, brake lights and damage.
import * as THREE from 'three';
import { Bag, sweep, circle } from './sdf.js';
import { hit, LAMP } from './body.js';
import { pause } from './materials.js';
import { PIPE } from '../flame.js';
import { lifted } from './geometry.js';

const graphite = { color: 0x292c30, id: 2.46 };
const gloss = { color: 0x101217, id: 0.145 };
const recess = { color: 0x08090b, id: 0.63 };
const red = { color: 0xec1822, id: 0.22 };
// Thin lines: the shaders (car-trim, car-lamp) keep them at least a pixel and a half wide, or they break
// into dots at a distance. A strip has two edges; `step` on the id tells the shader the upper from the lower one.
const strip = (finish, step) => { let i = 0; return { ...finish, id: () => finish.id + (i++ % 2 ? -step : step) }; };
const steel = { color: 0xd7d9de, id: 2.21 };
// Stations along a panel. Phones take fewer of them: the car has to fit into little memory there.
let detail = 1;
const samples = (m, fn) => { const n = detail < 1 ? Math.max(4, 2 * Math.round(m * detail / 2)) : m; return Array.from({ length: n + 1 }, (_, i) => fn(i / n)); };
const point = (x, y, z) => new THREE.Vector3(x, y, z);

// Sweep a changing section along a panel. Each fold has its own normals,
// while the curve from one station to the next stays smooth.
function loft(bag, rows, finish, closed = true) {
  const pos = [], ix = [], count = rows[0].length;
  for (let j = 0; j < count - (closed ? 0 : 1); j++) {
    for (let i = 0; i < rows.length; i++) {
      const k = pos.length / 3;
      pos.push(...rows[i][j], ...rows[i][(j + 1) % count]);
      if (i) ix.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  if (closed) for (const row of [rows[0], rows.at(-1)]) {
    const k = pos.length / 3;
    for (const p of row) pos.push(...p);
    // The wing mounts and sill ends are concave. Project onto the plane
    // of the end cap to avoid overlapping triangles at the cut-outs.
    const side = row.every(p => p[0] === row[0][0]);
    const outline = row.map(([x, y, z]) => new THREE.Vector2(side ? z : x, y));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline, [])) ix.push(k + a, k + b, k + c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  bag.add(geo, finish);
}

function wing(trim, lights) {
  // Cambered blade on swept, buttressed end plates. Leave a slit over
  // the original hatch lip, with the stop lamp built into the trailing edge.
  const profile = [[1.483, 1.391], [1.54, 1.41], [1.69, 1.422], [1.81, 1.437],
    [1.901, 1.466], [1.915, 1.464], [1.915, 1.444], [1.82, 1.409], [1.67, 1.389], [1.53, 1.375]];
  const blade = (x, y, z) => [x, y - 0.086 * x * x, z - 0.175 * x * x];
  loft(trim, samples(36, t => profile.map(([z, y]) => blade(1.256 * (t - 0.5), y, z))), gloss);
  const fin = [[1.34, 1.342], [1.451, 1.383], [1.72, 1.417], [1.859, 1.448],
    [1.88, 1.435], [1.835, 1.394], [1.695, 1.346], [1.605, 1.284], [1.542, 1.284]];
  for (const sign of [-1, 1]) {
    const stations = [0.512, 0.536, 0.573, 0.61, 0.635];
    loft(trim, stations.map(a => fin.map(([z, y]) => {
      const f = (a - 0.512) / 0.123;
      return [sign * a, y - 0.036 * f - 0.01 * f ** 6, z - 0.046 * f];
    })), gloss);
  }
  // Blank the original stop lamp at the base of the new wing.
  loft(trim, samples(12, t => {
    const x = (t - 0.5) * 0.327;
    return [[x, 1.352, 1.688], [x, 1.38, 1.688], [x, 1.381, 1.742], [x, 1.355, 1.743]];
  }), gloss);
  loft(lights, samples(22, t => {
    const x = (t - 0.5) * 0.71;
    return [blade(x, 1.448, 1.916), blade(x, 1.461, 1.916)];
  }), strip({ color: 0xb4090c, id: LAMP.brake }, -0.2), false);

  // The light guide follows the tailgate crease, with a cut-out for the badge.
  for (const sign of [-1, 1]) {
    const rail = samples(29, t => {
      const a = 0.048 + t * 0.487, y = 0.885 + 0.023 * t ** 3;
      return [sign * a, y, hit([a, y, 2.4], [0, 0, -1])[2]];
    });
    loft(trim, rail.map(([x, y, z]) => [[x, y - 0.029, z - 0.008], [x, y - 0.027, z + 0.011],
      [x, y - 0.022, z + 0.016], [x, y + 0.023, z + 0.015], [x, y + 0.027, z + 0.011], [x, y + 0.029, z - 0.008]]), gloss);
    loft(lights, rail.map(([x, y, z]) => [[x, y + 0.004, z + 0.017], [x, y + 0.014, z + 0.017]]),
      strip({ color: 0x9a0308, id: LAMP.tail }, -0.2), false);
  }
}

// Surface of a grid of points, smooth in both directions. For the panels that follow the bumper.
function skin(bag, rows, finish) {
  const n = rows[0].length, ix = [], geo = new THREE.BufferGeometry();
  for (let i = 1; i < rows.length; i++) for (let j = 1; j < n; j++) {
    const k = i * n + j;
    ix.push(k - n - 1, k - n, k - 1, k - 1, k - n, k);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  bag.add(geo, finish);
}

const edge = { color: 0x202327, id: 2.54 }; // graphite, darker and duller
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The diffuser is a panel of the bumper, not a plate on it: it starts 4 mm
// proud of the skin, leans in with it, turns under and runs forwards into the
// floor. Nothing of it lies behind the bumper's rearmost line (z 2.017).
const PANEL_TOP = 0.457, PIPE_FROM = 0.405, PIPE_TO = 0.585;
const face = (a, y) => { const d = PANEL_TOP - y; return 2.0145 - 0.18 * d - 1.6 * d * d - 0.13 * (a / 0.85) ** 3.6; };
// It drops around the exhausts and ends beside them, between the wheels: from
// the chase camera anything lower outside of that hides both rear tyres.
const lipAt = a => 0.298 - 0.036 * Math.exp(-(((a - PIPE.x) / 0.13) ** 2)) + 0.13 * Math.max(0, (a - 0.56) / 0.065) ** 2;
// heights of the face, from the joint to the lip
const faces = () => detail < 1 ? [0, 0.45, 1] : [0, 0.16, 0.4, 0.68, 1];
// One section from the joint at the top to the floor, as [y, z]
function section(a) {
  const lip = lipAt(a), foot = lip + 0.013, z = y => face(a, y), end = z(lip) + 0.004;
  return [[PANEL_TOP, z(PANEL_TOP) - 0.022], [PANEL_TOP, z(PANEL_TOP) - 0.005],
    ...faces().map(t => { const y = mix(PANEL_TOP - 0.005, foot, t); return [y, z(y)]; }),
    [foot - 0.002, end], [lip, end], [lip - 0.006, end - 0.018],
    [mix(lip, 0.243, 0.6), mix(end, 1.69, 0.55)], [0.243, 1.69]];
}

function diffuser(trim) {
  // points of the section that belong together: joint (2), face, lip (2), underside
  const foot = 1 + faces().length, parts = [[0, 2], [1, 3], [2, foot + 1], [foot, foot + 2], [foot + 1, foot + 3], [foot + 2, foot + 4]], under = [foot + 3, foot + 6];
  const panel = (rows, list = parts) => { for (const [a, b] of list) skin(trim, rows.map(row => row.slice(a, b)), [recess, edge][a] ?? graphite); }; // ledge and bevel on top are darker, or the sun makes a white line of them
  const at = x => section(Math.abs(x)).map(([y, z]) => [x, y, z]);
  const middle = samples(24, t => (2 * t - 1) * PIPE_FROM), beside = samples(8, t => mix(PIPE_FROM, PIPE_TO, t));
  panel(middle.map(at), [...parts, under]);

  // Outside of the exhausts the panel narrows to a band along the lower edge
  // of the bumper, round the corner and up to the wheel arch.
  const band = samples(26, t => {
    const turn = mix(17.42, 72.5, t) * Math.PI / 180, dx = Math.sin(turn), dz = Math.cos(turn);
    const low = 0.2385, high = low + mix(0.112, 0.016, ease(0.05, 1, t) ** 0.8), rim = mix(0.004, 0.003, t);
    const on = (y, out) => {
      const p = hit([0.45 + dx * 0.9, y, 1.55 + dz * 0.9], [-dx, 0, -dz]);
      return [p[0] + dx * out, lifted(p[0], y, p[2]), p[2] + dz * out];
    };
    const row = [on(high, -0.006), on(high, rim - 0.0025), ...faces().map(f => on(mix(high - 0.004, low + 0.007, f), rim)),
      on(low + 0.006, rim), on(low, rim), on(low - 0.002, rim - 0.008), on(low - 0.002, -0.016), on(low - 0.002, -0.03)];
    const a = row[2][0], k = ease(PIPE_TO, 0.665, a);
    return k < 1 ? section(a).map(([y, z], j) => [mix(a, row[j][0], k), mix(y, row[j][1], k), mix(z, row[j][2], k)]) : row;
  });
  for (const s of [-1, 1]) {
    const side = band.map((row, i) => i ? row.map(([x, y, z]) => [s * x, y, z]) : at(s * PIPE_TO));
    panel(side);
    panel(side.slice(0, 2 + side.findIndex(row => Math.abs(row[foot][0]) > 0.665)), [under]); // the floor ends beside the exhausts
  }

  // The red line runs along the lip below the exhausts and ends with them.
  const ends = beside.slice(0, -1), line = [...ends.map(a => -a).reverse(), ...middle.slice(1, -1), ...ends];
  loft(trim, line.map(x => at(x).slice(foot + 1, foot + 3).map(([u, y, z]) => [u, y, z + 0.0015])), strip(red, 0.01), false);

  for (const s of [-1, 1]) {
    // The strakes grow out of the underside; on the face they are low ribs.
    for (const a of [0.111, 0.302]) {
      const z = y => face(a, y), lip = lipAt(a);
      loft(trim, [-0.007, 0.007].map(dx => [[0.385, z(0.385) - 0.01], [0.38, z(0.38) + 0.004], [lip + 0.02, z(lip + 0.02) + 0.014],
        [lip - 0.03, z(lip) + 0.013], [lip - 0.052, z(lip) - 0.004], [0.2145, 1.735], [0.245, 1.7], [lip - 0.004, z(lip) - 0.03]]
        .map(([y, u]) => [s * (a + dx), y, u])), gloss);
    }
    // Panel around the exhaust: from the outline of its field to a round
    // opening, and a dished recess in which the finisher sits.
    const left = at(PIPE_FROM), right = at(PIPE_TO);
    const corners = [...beside.map(a => at(a)[foot]), ...right.slice(2, foot).reverse(), ...beside.map(a => at(a)[2]).reverse().slice(1), ...left.slice(3, foot + 1)];
    const edge = corners.flatMap((p, i) => { const q = corners[i + 1]; return q && q[0] === p[0] ? [p, p.map((v, k) => (v + q[k]) / 2)] : [p]; }); // more points on the upright sides, for a round opening
    const field = edge.map(([a, y, z]) => {
      const l = Math.hypot(a - PIPE.x, y - PIPE.y), cs = (a - PIPE.x) / l, sn = (y - PIPE.y) / l;
      const v = PIPE.y + 0.083 * sn, front = face(PIPE.x + 0.083 * cs, v);
      const back = Math.max(front - 0.045, Math.min(front - 0.010, 1.952 + 0.65 * (v - 0.40)));
      const ring = (r, u) => [s * (PIPE.x + r * cs), PIPE.y + r * sn, u];
      const r = mix(0.083, l, 0.5);
      return [[s * a, y, z], ring(r, face(PIPE.x + r * cs, PIPE.y + r * sn)), ring(0.083, front), ring(0.080, front - 0.003),
        ring(0.077, back + 0.008), ring(0.070, back), ring(0.055, back)];
    });
    skin(trim, field.map(row => row.slice(0, 3)), graphite);
    skin(trim, field.map(row => row.slice(2, 4)), gloss);
    skin(trim, field.map(row => row.slice(3)), recess);
    // joint, lip and underside pass above and below the opening
    panel(beside.map(x => at(s * x)), [...parts.filter(([a]) => a !== 2), under]);

    // Rolled, slash-cut stainless finishers with a dark bore.
    const tip = (profile, finish) => loft(trim, samples(40, t => {
      const sn = Math.sin(t * Math.PI * 2), cs = Math.cos(t * Math.PI * 2);
      return profile.map(([r, d]) => [s * (PIPE.x + r * cs), PIPE.y + r * sn, PIPE.z + d + r * (0.18 * sn - 0.21 * cs)]);
    }), finish, false);
    tip([[0.062, -0.105], [0.062, -0.006], [0.06, 0.001], [0.056, 0.002], [0.052, -0.003]], steel);
    tip([[0.052, -0.003], [0.049, -0.031]], { color: 0x222328, id: 2.32 });
    tip([[0.049, -0.031], [0, -0.036]], { color: 0x020203, id: 2.93 });
  }
}

/** The body's own exhaust and its four small ribs would stand through the diffuser: they move in behind it. Nevia's car has no kit and keeps them */
export function tuckTail(geo) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.abs(x);
    if (z < 1.86 || y > 0.47) continue;
    if (Math.hypot(x + 0.43, y - 0.421) < 0.046) p.setZ(i, z - 0.10);
    else if (y > 0.39 && Math.min(Math.abs(a - 0.11), Math.abs(a - 0.33)) < 0.0065) p.setZ(i, z - 0.03);
  }
  p.needsUpdate = true;
}

async function noseAndSills(trim, S) {
  // Wrap the splitter round the corners and back into each front wheel arch.
  const path = samples(40, t => {
    const x = 1.48 * (t - 0.5);
    return point(x, 0.201, -2.102 + 0.236 * (Math.abs(x) / 0.78) ** 3.2);
  });
  for (const [x, z] of [[0.783, -1.861], [0.825, -1.802], [0.844, -1.743], [0.848, -1.635]]) {
    path.push(point(x, 0.201, z));
    path.unshift(point(-x, 0.201, z));
  }
  trim.add(sweep(path, [[-0.155, -0.035], [0.016, -0.035], [0.027, -0.029], [0.027, -0.009],
    [0.012, -0.003], [-0.037, 0], [-0.055, 0.038], [-0.14, 0.045]]), gloss);
  trim.add(sweep(path, [[0.026, -0.025], [0.029, -0.025], [0.029, -0.015], [0.026, -0.015]]), red);
  const nose = (x, y) => hit([Math.abs(x), y, -2.4], [0, 0, 1])[2];
  for (const s of [-1, 1]) {
    if (S?.due) await S.rest();
    const sill = samples(22, t => {
      const z = 1.755 * (t - 0.5), kick = Math.max(0, (t - 0.73) / 0.27) ** 2;
      const x = 0.852 + 0.03 * kick + 0.011 * (2 * t - 1) ** 4;
      return [[0.765, 0.259], [0.821, 0.268], [x - 0.026, 0.195 + kick * 0.088],
        [x, 0.19 + kick * 0.09], [x + 0.009, 0.177 + kick * 0.09],
        [x, 0.145 + kick * 0.016], [0.749, 0.145]].map(([a, y]) => [s * a, y, z]);
    });
    loft(trim, sill, graphite);
    loft(trim, sill.map(row => {
      const [x, y, z] = row[4];
      return [[x + s * 0.001, y, z], [x + s * 0.001, y - 0.008, z]];
    }), strip(red, 0.01), false);

    // Recesses with sloping, bevelled surrounds and three separate air guides.
    const inset = (x, y, d) => [s * x, y, nose(x, y) - d];
    const corners = [[0.531, 0.274], [0.548, 0.447], [0.589, 0.499], [0.745, 0.525],
      [0.781, 0.489], [0.77, 0.271], [0.733, 0.235], [0.578, 0.235]];
    const contour = [];
    corners.forEach(([x, y], i) => {
      const [u, v] = corners[(i + 1) % corners.length];
      const n = detail < 1 ? 2 : 5;
      for (let j = 0; j < n; j++) contour.push([x + (u - x) * j / n, y + (v - y) * j / n]);
    });
    contour.push(contour[0]);
    const section = (scale, d) => ([x, y]) => inset(0.65 + (x - 0.65) * scale, 0.375 + (y - 0.375) * scale, d);
    loft(trim, contour.map(p => [section(1, -0.017)(p), section(1, 0.012)(p), section(0.95, 0.035)(p),
      section(0.83, 0.042)(p), section(0.77, 0.014)(p)]), gloss, false);
    loft(trim, contour.map(p => [section(0.78, 0.015)(p), section(0.43, 0.012)(p), section(0, 0.01)(p)]), recess, false);
    for (let j = 0; j < 3; j++) loft(trim, samples(8, t => {
      const x = 0.559 + t * 0.195, y = 0.313 + j * 0.052 + t * 0.029;
      return [inset(x, y - 0.019, 0), inset(x, y - 0.005, 0.033), inset(x, y + 0.005, 0.034), inset(x, y + 0.011, 0)];
    }), graphite);
    const line = samples(14, t => {
      const x = s * (0.046 + t * 0.314), y = 0.685 + t * 0.008;
      return point(x, y, nose(x, y) - 0.004);
    });
    trim.add(sweep(line, circle(0.0065, 6)), red);
  }
  if (S?.due) await S.rest();
  // Hexagonal mesh in the intake, behind the bumper face.
  const mesh = { p: [], n: [], idx: [] };
  const cell = circle(0.023, 6);
  for (let i = -13; i <= 13; i++) for (let j = -2; j <= 2; j++) {
    const x = i * 0.0345, y = 0.356 + (j + (i & 1) * 0.5) * 0.03984;
    if (y > 0.445 || Math.abs(x) > 0.471 - Math.abs(y - 0.347) * 0.6) continue;
    const k = mesh.p.length / 3;
    cell.forEach(([dx, dy], h) => {
      for (const r of [1, 0.83]) {
        const a = x + dx * r, b = y + dy * r;
        mesh.p.push(a, b, nose(a, b) + 0.009 + 0.027 * (1 - r));
        mesh.n.push(0, 0, -1);
      }
      const m = k + h * 2, next = k + ((h + 1) % 6) * 2;
      mesh.idx.push(m, m + 1, next, next, m + 1, next + 1);
    });
  }
  trim.add(mesh, { color: 0x383c41, id: 2.4 });
}

/** tiny = phone level, S = ctx.slice: a pause after every part while the early menu is up */
export async function hotHatch(tiny = false, S = null) {
  detail = tiny ? 0.45 : 1;
  const trim = new Bag(), lights = new Bag();
  wing(trim, lights); await pause(S);
  diffuser(trim); await pause(S);
  await noseAndSills(trim, S); await pause(S);
  const kit = { trim: trim.build({ id: true, uv: !tiny }), lights: lights.build({ id: true, uv: !tiny }) };
  // Four colour values like the parts from car.bin: with three the trim and the lamps would need a second program.
  for (const g of Object.values(kit)) {
    const c = g.attributes.color, o = new Uint16Array(c.count * 4).fill(65535);
    for (let i = 0; i < c.count; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = Math.round(c.array[i * 3 + k] * 65535);
    g.setAttribute('color', new THREE.BufferAttribute(o, 4, true));
  }
  return kit;
}
