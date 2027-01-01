// Who walks there, and which recorded movement somebody makes at the moment. Bodies and movements: people.bin, made by tools/bake_people.mjs from the Microsoft Rocketbox library (MIT). No three.js.
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
/** somebody from the list: warm 0…1 decides about short sleeves and jackets, rain about umbrellas. Only people whose picture has arrived */
export function look(R, cast, { warm = 0.7, rain = 0, sit = false } = {}) {
  let sum = 0; const W = cast.who, w = (cast.odds ??= new Float32Array(W.length)); for (let i = 0; i < W.length; i++) { const p = W[i], f = !cast.ready[i] ? 0 : p.often * (p.warm > 0 ? clamp(warm * 2.2 - 0.6, 0.04, 1) : p.warm < 0 ? clamp(1.7 - warm * 1.7, 0.12, 1) : 1) * (cast.last?.includes(i) ? 0.12 : 1); sum += w[i] = f; }
  let r = R() * sum, k = 0; while (k < W.length - 1 && (r -= w[k]) > 0) k++; const L = cast.last ??= []; L.push(k); if (L.length > Math.min(9, W.length >> 1)) L.shift(); const p = W[k];
  return { who: k, sex: p.sex, size: (p.sex ? 1.0 : 0.955) + (R() + R() - 1) * 0.045, umb: !sit && rain > 0.25 && R() < 0.62, bag: !sit && R() < 0.15 };
}
/** the movement of one person. name: what he does now; go = metres walked in this step. Gives him ya, yb (rows of the table), mix (share of the one before) */
export function move(q, cast, name, dt, go = 0) {
  const S = cast.sets[q.sex], c = S.clips[name] ?? S.clips.idle; if (q.clip !== name) { const o = q.clip && S.clips[q.clip]; if (o) { q.yb = q.ya; q.mix = 1; } else q.mix = 0; const both = o?.speed && c.speed; q.clip = name; if (!both) q.at = c.speed ? 0 : (q.seed * 977 % 1); }
  if (c.speed) q.at += go / (c.speed * c.len * q.size); else q.at += dt / c.len * (0.9 + 0.2 * q.seed); q.at -= Math.floor(q.at); q.ya = S.y + c.y + q.at * c.n; if (q.mix > 0) q.mix = Math.max(0, q.mix - dt * (q.run > 0.5 ? 7 : 3.2));
}
/** the middle of a hand and how it is turned, from the same table */
export function hand(cast, q, side, o) {
  const S = cast.sets[q.sex], g = S.hand[side], b = cast.hands[side === 'L' ? 0 : 1], f = Math.floor(q.ya), k = (f * cast.bones + b) * 7, M = cast.M, x = M[k] / 32767, y = M[k + 1] / 32767, z = M[k + 2] / 32767, w = M[k + 3] / 32767, turn = (i, n) => { const X = g[i], Y = g[i + 1], Z = g[i + 2], tx = 2 * (y * Z - z * Y), ty = 2 * (z * X - x * Z), tz = 2 * (x * Y - y * X); o[n] = X + w * tx + y * tz - z * ty; o[n + 1] = Y + w * ty + z * tx - x * tz; o[n + 2] = Z + w * tz + x * ty - y * tx; };
  turn(0, 0); turn(3, 3); turn(6, 6); o[0] += M[k + 4] / 10000; o[1] += M[k + 5] / 10000; o[2] += M[k + 6] / 10000; return o;
}
