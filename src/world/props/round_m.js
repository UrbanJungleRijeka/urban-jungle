// Round M of the comparison with the real streets (docs/review/compare_m.md, section Props): other lamp masts at Delta, Strossmayerova, Bulevar, Kovačića and Nikole Tesle, containers in rows and a globe lamp on Trinajstićeva.
// Which street and what kind: seen in the comparison. Places: our own lamps, and for the containers and posts the kerb line of our ground, OpenStreetMap streets, doors and free widths (picked by a script, every solid at least 1.05 m outside every free width). Forms by eye, no maker's marks.
import * as THREE from 'three';
import { yawTo } from './kit.js';
import { FG } from './furn_kit.js';
const G = () => new FG(), GALV = '#8d9395', arc = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
/** lamps that get another mast: they keep place, solid and light. The light sits at 8.33 m, 2.15 m in front of the mast (HEAD in street.js) */
const LAMPS = {
  lampTwin: [[499.13, 255], [499.01, 267.2], [489.25, 267.04], [440.35, 267.81], [444.12, 254.14], [409.38, 259.13], [354.82, 296.98]],
  lampCurved: [[748.55, 265.58], [721.08, 251.94], [731.93, 196.77], [706.13, 176.71], [749.85, 221.43], [752.68, -9.67], [773.09, 13.81], [-919.91, -440.43]],
  lampGlobe: [[25.03, -313.8]],
};
/** containers at the kerb: x, z, direction of the front, colour. Every one breaks loose when hit */
const BINS = [[649.74,216.01,0.726,-0.688,3104670],[-52.36,-506.36,0.563,-0.827,3894085],[-50.65,-505.32,0.563,-0.827,3104670],[-48.95,-504.28,0.562,-0.827,14198815],[-933.58,-348.19,-0.204,0.979,3104670],[-931.64,-347.68,-0.204,0.979,3104670],[894.36,36.75,0.482,-0.876,3104670],[-280.42,-585.95,-0.768,0.64,3894085],[-279.94,-584.44,-0.769,0.639,3894085]];
/** posts at the kerb of Baštijanova: x, z, colour. At the other stops of the list the kerb lies within 1 m of a free width, so nothing solid may stand there */
const POSTS = [[-130.69,-581.88,8094084],[-132.65,-581.41,8094084],[-134.48,-581.36,8094084],[-136.43,-580.88,8094084],[-138.7,-580.36,8094084],[-140.73,-580.38,8094084],[-142.46,-579.84,8094084],[-144.48,-579.86,8094084],[-146.27,-579.41,8094084]];
const flat = (g, y, z, q) => { const s = Math.sign(z); g.m('#53585b', 0.5, 0.4); if (q) g.bev(0, y, z, 0.27, 0.07, 0.62, 0.015); else g.box(0, y, z, 0.27, 0.06, 0.62); g.m('#fff3dd', 0.3, 0, 'paint', 0, 7).box(0, y - 0.012, z + s * 0.02, 0.2, 0.012, 0.45); }, foot = g => { g.m(GALV, 0.55, 0.5).cyl(0, 0, 0, 0.2, 0.2, 0.02, 12); for (let k = 0; k < 4; k++) { const a = (k + 0.5) * 1.5708; g.cyl(Math.cos(a) * 0.16, 0.02, Math.sin(a) * 0.16, 0.016, 0.015, 0.02, 6); } };
/** tall mast with two arms, one over the road and one over the pavement */
const lampTwin = q => { const g = G(); if (q) { foot(g); g.lathe([[0.115, 0.02], [0.112, 1.3], [0.112, 1.3], [0.086, 1.38], [0.055, 8.5], [0.05, 8.56], [0, 8.58]], 12); g.bev(0, 0.5, 0.108, 0.09, 0.36, 0.016, 0.004); } else g.m(GALV, 0.55, 0.5).cyl(0, 0, 0, 0.115, 0.055, 8.55, 5, true); for (const s of [-1, 1]) { g.m(GALV, 0.55, 0.5); if (q) g.tube(arc(6, t => [0, 8.02 + Math.sin(t * 1.5708) * 0.36, s * 1.9 * t]), 0.036, 7); else g.rod([0, 8.05, 0], [0, 8.38, s * 1.9], 0.035, 0.035, 3); flat(g, 8.35, s * 2.15, q); } return g.build(); };
/** one mast that bends over the road in a single wide curve */
const lampCurved = q => { const g = G(), bend = t => [0, 5.4 + Math.sin(t * 1.62) * 2.98, -1.95 * (1 - Math.cos(t * 1.62)) / (1 - Math.cos(1.62))]; if (q) { foot(g); g.lathe([[0.105, 0.02], [0.103, 1.2], [0.103, 1.2], [0.08, 1.28], [0.064, 5.4]], 12); g.tube(arc(16, bend), t => 0.064 - t * 0.026, 8); g.bev(0, 0.5, 0.1, 0.09, 0.36, 0.016, 0.004); } else { g.m(GALV, 0.55, 0.5).cyl(0, 0, 0, 0.1, 0.064, 5.4, 5, true); const p = arc(5, bend); for (let i = 1; i < p.length; i++) g.rod(p[i - 1], p[i], 0.05, 0.045, 4); } flat(g, 8.33, -2.15, q); return g.build(); };
/** plain grey pole with a white globe, 4 m */
const lampGlobe = q => { const g = G().m(GALV, 0.5, 0.4); if (q) g.lathe([[0.12, 0], [0.12, 0.03], [0.07, 0.07], [0.055, 0.9], [0.055, 0.9], [0.042, 0.95], [0.038, 3.55], [0.075, 3.6], [0.09, 3.7]], 12); else g.cyl(0, 0, 0, 0.07, 0.045, 3.7, 4, true); g.m('#f4efe2', 0.22, 0, 'paint', 0, 5).ball(0, 3.94, 0, 0.24, q ? 14 : 6); return g.build(); };
/** knee-high steel post at a kerb; the tint colours it */
const kerbPost = q => { const g = G().m('#ffffff', 0.5, 0.35, 'paint', 1); if (q) { g.lathe([[0.075, 0], [0.075, 0.015], [0.042, 0.03], [0.04, 0.86], [0.046, 0.87], [0.046, 0.9], [0.036, 0.93], [0, 0.945]], 12); } else g.cyl(0, 0, 0, 0.042, 0.04, 0.94, 5); return g.build(); };
export function* roundM({ P, Q, street, bin, one, post, inc }) {
  const plain = street.pools.find(p => p.name === 'lampPlain'), make = { lampTwin, lampCurved, lampGlobe }, seen = new Set(), pools = {};
  if (plain?.items) for (const l of Q.grid.values()) for (const o of l) { const r = o.prop?.refs; if (!r || seen.has(o)) continue; seen.add(o); const ref = r.find(q => q[0] === plain); if (!ref) continue;
    for (const [n, L] of Object.entries(LAMPS)) { if (!L.some(c => Math.hypot(c[0] - o.x, c[1] - o.z) < 0.6)) continue; const it = plain.items[ref[1]], p = pools[n] ??= one(n, make[n](1), 260, make[n](0), 30); if (!it?.m[5]) break; const id = p.addM(new THREE.Matrix4().fromArray(it.m)); it.m.fill(0, 0, 11); ref[0] = p; ref[1] = id; if (n === 'lampGlobe') for (const i of o.prop.glow ?? []) { const h = street.heads[i]; if (h) { h[0] = o.prop.x; h[1] = o.prop.y + 3.94; h[2] = o.prop.z; h[3] = o.prop.y; h[4] = 0.55; } } inc(n); break; } } yield 0; // same place, same solid, same way to fall
  if (bin) for (const [x, z, fx, fz, c] of BINS) { post(x, z, 0.62, 1.2, [[bin, bin.add(x, P.y(x, z), z, yawTo(fx, fz), 1, 1, 1, 0, 0, c)]]); P.occupy(x, z, 0.9); inc('binsM'); } yield 0;
  if (POSTS.length) { const p = one('kerbPost', kerbPost(1), 90, kerbPost(0), 15); for (const [x, z, c] of POSTS) { post(x, z, 0.05, 0.95, [[p, p.add(x, P.y(x, z) - 0.02, z, 0, 1, 1, 1, 0, 0, c)]]); P.occupy(x, z, 0.12); inc('kerbPost'); } } yield 0;
}
