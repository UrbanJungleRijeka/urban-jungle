// Long outlines in the survey are often a whole row of houses. Cuts them into 15-25 m houses with chords through the
// block; each piece becomes an ordinary building record, so party walls, gables, colours and doors follow by themselves.
import { ringArea, simplify } from './skeleton.js';

const MAX = 28, TYPES = new Set(['yes', 'apartments', 'residential', 'house', 'terrace', 'semidetached_house', 'detached']);
const eligible = b => TYPES.has(b.type) && !b.name && !b.part && b.mat !== 'glass' && b.minH < 1 && ['historic', 'apartment', 'house'].includes(b.style) && (b.h > 6 || b.eave) && (b.style === 'historic' || b.levels <= 6);
const rnd = (a, b) => { let h = Math.imul((Math.abs(a) % 1e9) | 0, 374761393) + Math.imul(b + 7, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Chord from point P on edge i of ring 0, going inwards at right angles, to the first boundary it meets. */
function chord(rings, i, s) {
  const R = rings[0], a = R[i], b = R[(i + 1) % R.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, x = a[0] + dx * s, z = a[1] + dz * s, nx = -dz, nz = dx; let best = null;
  rings.forEach((r, k) => { for (let j = 0; j < r.length; j++) {
    if (k === 0 && j === i) continue; const p = r[j], q = r[(j + 1) % r.length], ex = q[0] - p[0], ez = q[1] - p[1], det = nx * ez - nz * ex; if (Math.abs(det) < 1e-6) continue;
    const t = ((p[0] - x) * ez - (p[1] - z) * ex) / det, u = ((p[0] - x) * nz - (p[1] - z) * nx) / det; if (t < 0.05 || u < -1e-6 || u > 1 + 1e-6) continue;
    if (!best || t < best.t) best = { t, k, j, u, E: Math.hypot(ex, ez), face: Math.abs(det) / (Math.hypot(ex, ez) || 1), p: [x, z], q: [p[0] + ex * u, p[1] + ez * u] };
  } });
  if (!best || best.t < 6 || best.t > 48 || best.face < 0.55) return null;
  if (best.k === 0) { const m = best.u * best.E; if (m < 1.8 || best.E - m < 1.8) return null; } return best;
}
/** One cut. Returns pieces ([rings...]) or null. Reaching a courtyard joins it to the outline; the next cut then separates. */
function cut(rings, i, s) {
  const c = chord(rings, i, s); if (!c) return null; const R = rings[0], n = R.length;
  if (c.k > 0) { const H = rings[c.k], m = H.length, loop = []; for (let k = 1; k <= n; k++) loop.push(R[(i + k) % n]); const out = [...loop, c.p, c.q]; for (let k = 1; k <= m; k++) out.push(H[(c.j + k) % m]); out.push(c.q.slice(), c.p.slice()); const P = [out, ...rings.filter((_, k) => k && k !== c.k)]; P.joined = true; return [P]; }
  const A = [c.p], B = [c.q]; for (let k = (i + 1) % n; ; k = (k + 1) % n) { A.push(R[k]); if (k === c.j) break; } A.push(c.q); for (let k = (c.j + 1) % n; ; k = (k + 1) % n) { B.push(R[k]); if (k === i) break; } B.push(c.p);
  const pieces = [[A], [B]]; for (const h of rings.slice(1)) { const t = pieces.find(p => inside(p[0], h[0])); if (!t) return null; t.push(h); } if (rings.joined) for (const q of pieces) q.joined = slit(q[0]); return pieces;
}
const inside = (r, [x, z]) => { let i = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const p = r[a], q = r[b]; if ((p[1] > z) !== (q[1] > z) && x < (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) + p[0]) i = !i; } return i; };
const slit = r => r.some((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5 && r.some((a, j) => { const b = r[(j + 1) % r.length]; return Math.hypot(a[0] - q[0], a[1] - q[1]) < 0.01 && Math.hypot(b[0] - p[0], b[1] - p[1]) < 0.01; }); });

function pieces(rings, id) {
  const out = [], todo = [rings]; let guard = 0;
  while (todo.length) {
    const P = todo.pop(), R = P[0], order = R.map((p, i) => { const q = R[(i + 1) % R.length]; return [Math.hypot(q[0] - p[0], q[1] - p[1]), i]; }).filter(e => e[0] > MAX || ((P.length > 1 || P.joined) && e[0] > 13)).sort((a, b) => b[0] - a[0]); let done = false;
    if (guard++ < 60) for (const [L, i] of order) {
      const n = Math.max(2, Math.round(L / 19)), k = Math.floor(n / 2), base = L * k / n;
      for (const o of [0, 1.5, -1.5, 3, -3, 5, -5]) { const s = base + o + (rnd(id, guard) - 0.5) * 1.6; const m = L > MAX ? 9 : 5; if (s < m || L - s < m) continue; const c = cut(P, i, s); if (!c || c.some(q => q.length === 1 && Math.abs(ringArea(q[0])) < 75)) continue; todo.push(...c); done = true; break; }
      if (done) break;
    }
    if (!done) out.push(P);
  }
  return out;
}

/** list -> list in which long rows are replaced by their houses. busy = buildings that must stay whole. */
export function* splitRows(list, keep, ground) {
  const out = [], stats = { rows: 0, houses: 0 };
  for (const b of list) { yield;
    const E = r => Math.max(...r.map((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }));
    if (!eligible(b) || keep(b)) { out.push(b); continue; }
    const rings = [b.ring, ...b.holes].map((r, k) => { const s = simplify(r, null, 0.12).ring; return (ringArea(s) > 0) === (k === 0) ? s : s.reverse(); }); if (E(rings[0]) <= MAX) { out.push(b); continue; }
    const P = pieces(rings, b.id); if (P.length < 2 || P.some(p => p.joined)) { out.push(b); continue; }
    stats.rows++; stats.houses += P.length; const era = b.style === 'historic' || rnd(b.id, 99) < (b.ring[0][0] < 700 ? 0.8 : 0.45) ? 'historic' : 'apartment';
    P.forEach((p, k) => {
      let y0 = 1e9, y1 = -1e9; for (const r of p) for (let i = 0; i < r.length; i++) { const a = r[i], q = r[(i + 1) % r.length]; for (const t of [0, 0.5]) { const y = ground.heightAt(a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
      const more = rnd(b.id, k + 40) < 0.13 && b.levels < 6 ? 1 : 0, extra = b.hsrc === 'tag' ? 0 : more,      // one storey more now and then, but never where OpenStreetMap gives the storeys
        off = (rnd(b.id, k + 20) - 0.5) * 1.9 + extra * 3;
      out.push({ ...b, sid: Math.floor(rnd(b.id, k) * 1e9), row: true, style: era, roof: 'hipped', levels: b.levels + extra, h: +(b.h + off).toFixed(2), ring: p[0], holes: p.slice(1), y0, y1, area: p.reduce((s, r) => s + ringArea(r), 0), ...(b.eave ? { levels: 1, h: b.h, y1: b.y1 } : more > extra ? { solidTop: y1 + +(b.h + off + 3).toFixed(2), ...(b.levels === 2 && era === 'historic' ? { h: 6.85 } : {}) } : {}) });
    });
  }
  return { list: out, stats };
}
