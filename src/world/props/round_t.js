// Version 33 (docs/review/v33_open.md, part Props; compare_t.md t10, compare_s.md s19): Demetrova ulica (sign pole, dark mesh on the loading ramp), Riva platform (four round metal containers, three posts), steel posts before new roller gates.
// What stands there and on which side: seen in the comparison, Jul and Sep 2026. Places only from OpenStreetMap, the outline of the warehouse and our kerbs; sizes and distances between things are our own choice.
// Left out: posts at the quay kerb of Ribarska (only 0.3 to 0.6 m beside the free width of r03 and r10), the post of the Riva that stands nearest to the kerb, the dark fence along the quay side of Demetrova (no line on the map), the harbour crane (not there in reality).
import { Geo, yawTo } from './kit.js';
import { FG } from './furn_kit.js';
import { MESH } from './places.js';
import { SIGNS } from './round_s.js';
const TAU = Math.PI * 2;
/** loading ramp of the warehouse 491831768: outer edge, and the height of its top in metres from the west corner of the house (from buildings) */
export const RAMP = { corner: [-111.69, 398.75], a: [-108.86, 399.75], b: [-4.91, 436.52], top: [[3, 3.32], [13, 3.93], [23, 4.64], [33, 5.37], [43, 6.07], [53, 6.65], [63, 7.1], [73, 7.41], [83, 7.58], [93, 7.6], [103, 7.5], [113.3, 7.25]] };
/** pole beside the steps at the west end, outside lane and bays; the front looks at the driver who comes from the west */
export const SIGN20 = [[-112.4, 398.3], [-0.943, -0.334]];
/** the recycling point of OpenStreetMap on the platform (-410.95, 7.22): four in a row along the kerb; the posts west of it run across the platform */
export const DRUMS33 = [-1.5, -0.5, 0.5, 1.5].map(i => [-410.95 + 0.898 * 1.35 * i, 7.22 + 0.44 * 1.35 * i]), KNOBS = [0, 1, 2].map(i => [-414.32 - 0.44 * i, 5.01 + 0.898 * i]);
/** steel posts of the pavement that would stand before the roller gates of 491831770 */
export const GATE_POSTS = [[-12.81, 405.12], [10.52, 418.02]];

/** dark wire mesh in a frame, 2.4 m along x, 2.1 m high: own choice, higher than a person */
const darkMesh = () => { const g = new Geo().mat('#24292b', 0.7, 0.3); g.rod([-1.2, -0.08, 0], [-1.2, 2.14, 0], 0.03, 0.03, 6); for (const y of [0.07, 2.08]) g.rod([-1.2, y, 0], [1.2, y, 0], 0.016, 0.016, 4); g.mat('#33393b', 0.75, 0.2); for (const x of [-0.6, 0.6]) for (const a of [0, Math.PI]) g.face(x, 1.075, 0, 1.2, 2.01, MESH, a); return g.build(); };
/** plain grey post with a round head */
const knob = q => { const g = new FG().m('#868c8e', 0.5, 0.4); g.lathe(q ? [[0.08, 0], [0.08, 0.012], [0.04, 0.025], [0.04, 0.82], [0.062, 0.86], [0.07, 0.905], [0.055, 0.95], [0.025, 0.97], [0, 0.973]] : [[0.045, 0], [0.04, 0.85], [0.066, 0.9], [0, 0.97]], q ? 14 : 5); return g.build(); };

/** lowest ground under a round thing, so that nothing hangs over a slope */
const low = (P, x, z, r) => Math.min(P.y(x, z), ...Array.from({ length: 12 }, (_, i) => P.y(x + Math.cos(i * TAU / 12) * r, z + Math.sin(i * TAU / 12) * r))) - 0.01;

export function* roundT({ P, S, one, post, span, inc, all, drop }) {
  { const D = [RAMP.b[0] - RAMP.a[0], RAMP.b[1] - RAMP.a[1]], L = Math.hypot(...D), d = [D[0] / L, D[1] / L], n = [-d[1], d[0]], s0 = Math.hypot(RAMP.a[0] - RAMP.corner[0], RAMP.a[1] - RAMP.corner[1]), N = Math.round(L / 2.4), T = RAMP.top;
    const top = s => { let i = 1; while (i < T.length - 1 && T[i][0] < s) i++; const [a, h] = T[i - 1], [b, k] = T[i]; return h + (k - h) * (s - a) / (b - a); }, at = u => [RAMP.a[0] + d[0] * u + n[0] * 0.3, top(s0 + u), RAMP.a[1] + d[1] * u + n[1] * 0.3];
    const p = one('rampMesh', darkMesh(), 130, null, 0); for (let i = 0; i < N; i++) { span(p, at(L * i / N), at(L * (i + 1) / N), 2.4); inc('rampMesh'); } } yield 0;
  { const [[x, z], f] = SIGN20, p = one('sign20', SIGNS.bump20(1), 150, SIGNS.bump20(0), 35); post(x, z, 0.05, 2.9, [[p, p.add(x, P.y(x, z) - 0.03, z, yawTo(...f))]]); P.occupy(x, z, 0.35); inc('sign20'); }
  { const p = S('drumBin'); if (p) DRUMS33.forEach(([x, z], i) => { post(x, z, 0.62, 1.2, [[p, p.add(x, low(P, x, z, 0.58), z, yawTo(0.44, -0.898) + (i % 3 - 1) * 0.04)]]); P.occupy(x, z, 0.7); inc('drum33'); }); } yield 0;
  { const p = one('knobPost', knob(1), 100, knob(0), 16); for (const [x, z] of KNOBS) { post(x, z, 0.05, 0.95, [[p, p.add(x, P.y(x, z) - 0.01, z, 0)]]); P.occupy(x, z, 0.12); inc('knobPost'); } } yield 0;
  const out = new Set(); let k = 0; for (const o of all()) { if (!(++k & 1023)) yield 0; if (!o.t || !o.prop?.refs || o.prop.refs[0]?.[0]?.name !== 'steelPost' || !GATE_POSTS.some(q => Math.hypot(q[0] - o.x, q[1] - o.z) < 0.06)) continue; for (const [p, i] of o.prop.refs) p.items[i]?.m.fill(0, 0, 11); out.add(o); inc('gatePostAway'); } drop(out);
}
