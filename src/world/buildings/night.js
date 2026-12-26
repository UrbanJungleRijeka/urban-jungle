// What is lit at night on the ground floor, by the same rule the wall shader (facade.js) uses, so that a dark window never throws light on the pavement.
import { byte, cellHash } from './facade.js';
const BAR = new Set([3, 17, 22, 24, 26]);      // these stay open in the evening
const r8 = (h, k) => ((h >>> k) & 255) / 255, step3 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** lamps of the shop in bay q of wall w: null when dark, else linear [r, g, b] as the room behind the pane shows it (about 0.2 for a night light, 0.5 to 1.5 for an open shop) */
export function shopLight(w, q) {
  if ((q.draw ?? q.use) !== 'shop') return null; const kind = q.kind ?? 8, B = w.B; if (!kind) return null;                 // 0 = empty shop
  const seed = (w.seed + 131 * q.i) & 65535; if (!q.sign && r8(cellHash(seed, 0, 0), 24) > (kind === 3 || kind === 5 ? 0.97 : 0.74)) return null;
  const c = q.paint ?? B.W.ground.col, key = byte(c[0]) * 65536 + byte(c[1]) * 256 + byte(c[2]), h = cellHash(key, kind, B.lowq ? (q.gs ? 2 : q.rn ?? 1) : 0), bar = BAR.has(kind), low = B.lowq === true, a = step3(0.25, 0.9, r8(h, 0) * (bar && !low ? 0.45 : 1)), y = r8(h, 8), z = r8(h, 16), f = (y * 7.3) % 1; if (!low && !bar && z < 0.22) return null; const k = low ? (y < 0.22 && !q.sign ? 0.22 : 0.5 + 0.95 * f) /* low keeps the walls of v30 */ : 0.8 * (!bar ? (z < 0.6 ? 0.16 : 0.32 + 0.5 * f) : y < 0.22 && !q.sign ? 0.22 : 0.42 + 0.7 * f);      // as it is after 21:00; 0.8: the mean of a bay
  return [(1.08 + (0.86 - 1.08) * a) * k, (0.86 + (0.98 - 0.86) * a) * k, (0.6 + (1.12 - 0.6) * a) * k];
}
/** the globe lamp above or beside the house door in bay q: null when there is none, else [x, y, z] in the world. details.js hangs the globes by the same rule */
export function doorLamp(w, q) {
  const B = w.B; if ((q.draw ?? q.use) !== 'door' || !w.n || !(B.old || Math.hypot(w.ax - 90, w.az + 10) < 170)) return null; let s = w.m + (q.i + 0.5) * w.bw, y, o;
  if (B.hist) { if (!w.front || !q.head) return null; y = q.head + 0.87; o = 0.2; } else { if (!q.hw) return null; s += q.hw + 0.2; y = q.g + 2.65; o = 0.15; }
  return [w.ax + w.dx * s + w.nx * o, y, w.az + w.dz * s + w.nz * o];
}