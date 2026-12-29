// The finished planting: every plant, trunk and claimed spot of the city, computed once by tools/bake_flora/planting.mjs and only copied into the buffers here.
// Without it (file missing, ?planting=live, or made for another ground) plant.js and cover.js plant the city as before: about 3.5 s of work, same result.
// No imports: the tool reads its own file back with the same code.
export const STAMP = 'ec6445db06'; // written by tools/bake_flora/bake.mjs: what the browser cache goes by. After a change of the plants themselves set it to 'none' (the game sees changed ground and solids by itself, not changed plants), then bake
const MAGIC = 0x31504c46, CELL = 32, STEP = 16, LEVEL = { 0.5: 'l', 0.8: 'm', 1: 'h' };
export const fileOf = dens => `flora_plants_${LEVEL[dens]}.bin`;

/** heights (cm) and surfaces on a 16 m grid, moved about inside the squares so that no row runs along a street */
export function survey(ctx, every = 1, against = null) {
  const g = ctx.ground, m = ctx.city.meta, nx = Math.floor((m.x1 - m.x0) / STEP), nz = Math.floor((m.z1 - m.z0) / STEP), n = nx * nz, H = against ? null : new Int16Array(n), S = against ? null : new Uint8Array(n), names = against ? against.names : [], off = [];
  if (against && (against.nx !== nx || against.nz !== nz)) return [{ size: 1 }];
  for (let i = 0; i < n; i += every) { const a = Math.imul(i + 1, 0x9E3779B1) >>> 0, x = m.x0 + ((i % nx) + (a & 255) / 256) * STEP, z = m.z0 + (((i / nx) | 0) + (a >>> 8 & 255) / 256) * STEP, h = Math.max(-32000, Math.min(32000, Math.round(g.heightAt(x, z) * 100))) | 0, s = g.surfaceAt(x, z) ?? ''; if (against) { if (Math.abs(h - against.H[i]) > 1 || s !== names[against.S[i]]) off.push({ x: Math.round(x), z: Math.round(z), h: h / 100, was: against.H[i] / 100, s, wasS: names[against.S[i]] }); continue; } let k = names.indexOf(s); if (k < 0) k = names.push(s) - 1; H[i] = h; S[i] = k; }
  return against ? off : { nx, nz, H, S, names };
}
const mix = (h, v) => Math.imul(h ^ (Math.round(v * 100) | 0), 0x01000193) >>> 0;
/** what other modules have built and claimed before the planting starts: independent of the order */
export function around(P) { let a = 0, b = 0, n = 0, c = 0; for (const o of P.foreign) { let h = 0x811c9dc5; for (const v of o.t ? [1, o.x, o.z, o.r] : [0, o.ax, o.az, o.bx, o.bz]) h = mix(h, v); a = (a + h) >>> 0; n++; } for (const l of P.grid.values()) for (let k = 0; k < l.length; k += 3) { b = (b + mix(mix(mix(0x811c9dc5, l[k]), l[k + 1]), l[k + 2])) >>> 0; c++; } return { solids: n, solidsHash: a, claims: c, claimsHash: b }; }

/** the file, unpacked, in pieces: gives way after every few thousand plants */
export function* steps(buf) {
  const d = new DataView(buf); if (d.getUint32(0, true) !== MAGIC) throw new Error('not a planting'); const hl = d.getUint32(4, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), U = new Uint8Array(buf, 8 + hl); let p = 0;
  const col = (n, by) => { const o = new (by === 1 ? Uint8Array : by === 2 ? Uint16Array : Uint32Array)(n); for (let b = 0; b < by; b++) { const s = 8 * b; for (let i = 0; i < n; i++) o[i] |= U[p + i] << s; p += n; } return o; }, f32 = n => new Float32Array(col(n, 4).buffer), i16 = n => new Int16Array(col(n, 2).buffer), fix = (n, lo, add) => { const q = col(n, 3), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = add ? add[i] + q[i] / 5000 : lo + q[i] / 5000; return o; };
  const out = { J, pools: {}, far: [] };
  for (const P of J.pools) {
    const n = P.n, ci = i16(P.nc), cj = i16(P.nc), cn = col(P.nc, 2), cells = new Float32Array(P.nc * 4), qx = col(n, 2), qz = col(n, 2), qy = col(n, P.yb), yaw = col(n, 2), tx = i16(P.tilt ? n : 0), tz = i16(P.tilt ? n : 0), neg = col(P.neg ? n : 0, 1), sx = col(n, P.sb), sy = col(n, P.sb), sz = col(P.sz ? n : 0, P.sb), tint = col(n, P.tones.length > 256 ? 2 : 1), aut = col(P.aut ? n : 0, 1), ph = col(n, 1), ex = col(P.far ? n : 0, 2);
    yield; const mats = new Float32Array(n * 16), aux = new Float32Array(n * 4), F = P.far ? new Float32Array(n * 10) : null, top = 256 ** P.sb - 1, S = (q, r) => r[0] + q / top * (r[1] - r[0]); let i = 0;
    for (let c = 0; c < P.nc; c++) {
      cells[c * 4] = (ci[c] + 0.5) * CELL; cells[c * 4 + 1] = (cj[c] + 0.5) * CELL; cells[c * 4 + 2] = i; const e = i + cn[c]; cells[c * 4 + 3] = e;
      for (; i < e; i++) {
        const o = i * 16, a = yaw[i] / 65536 * 6.283185307179586, cs = Math.cos(a), sn = Math.sin(a), X = S(sx[i], P.rx) * (P.neg && neg[i] ? -1 : 1), Y = S(sy[i], P.ry), Z = P.sz ? S(sz[i], P.rz) : P.one ? 1 : X, x = (ci[c] + (qx[i] + 0.5) / 65536) * CELL, y = P.y0 + qy[i] / 4000, z = (cj[c] + (qz[i] + 0.5) / 65536) * CELL;
        if (P.tilt && (tx[i] || tz[i])) { // shortest way from upright to (u, w, v), after the turn
          const u = tx[i] / 32767, v = tz[i] / 32767, w = Math.sqrt(Math.max(0, 1 - u * u - v * v)), k = 1 / (1 + w), a0 = 1 - u * u * k, b0 = -u * v * k, c0 = 1 - v * v * k;
          mats[o] = (a0 * cs - b0 * sn) * X; mats[o + 1] = (-u * cs + v * sn) * X; mats[o + 2] = (b0 * cs - c0 * sn) * X; mats[o + 4] = u * Y; mats[o + 5] = w * Y; mats[o + 6] = v * Y; mats[o + 8] = (a0 * sn + b0 * cs) * Z; mats[o + 9] = (-u * sn - v * cs) * Z; mats[o + 10] = (b0 * sn + c0 * cs) * Z;
        } else { mats[o] = cs * X; mats[o + 2] = -sn * X; mats[o + 5] = Y; mats[o + 8] = sn * Z; mats[o + 10] = cs * Z; }
        mats[o + 12] = x; mats[o + 13] = y; mats[o + 14] = z; mats[o + 15] = 1; const t = P.tones[tint[i]], q = i * 4, au = P.aut ? aut[i] / 255 * P.aut : 0; aux[q] = t; aux[q + 1] = au; aux[q + 3] = ph[i] / 255;
        if (F && ex[i]) F.set([x, y, z, Y, 0, X, t, a, au, (ex[i] - 1) / 65534], i * 10); // ex 0: no far card
      } if ((i & 4095) < cn[c]) yield;
    } out.pools[P.name] = { n, mats, aux, cells }; if (F) out.far.push({ name: P.name, F, has: ex }); yield;
  }
  { const n = J.circles; const x = fix(n, J.low[0]), z = fix(n, J.low[1]), r = f32(n), y0 = fix(n, J.low[2]); out.circles = { x, z, r, y0, y1: fix(n, 0, y0), kind: col(n, 1), r0: col(n, 1) }; const m = J.segs; out.segs = { ax: f32(m), az: f32(m), bx: f32(m), bz: f32(m), y0: f32(m), y1: f32(m), kind: col(m, 1) }; out.order = col(n + m, 1); yield; }
  { const n = J.claimCells; out.claims = { i: i16(n), j: i16(n), n: col(n, 2), x: col(J.claims, 2), z: col(J.claims, 2), r: col(J.claims, 1) }; yield; }
  { const n = J.ground.nx * J.ground.nz; out.ground = { ...J.ground, H: i16(n), S: col(n, 1) }; } if (p !== U.length) throw new Error('wrong length'); return out;
}
const rest = () => globalThis.scheduler?.yield ? scheduler.yield() : new Promise(r => setTimeout(r));
/** null: nothing usable, the city is planted live */
export async function loadPlanting(root, dens, S) {
  if (globalThis.__recordFlora || STAMP === 'none' || !LEVEL[dens] || /[?&](planting=live|trees=list)/.test(location.search)) return null;
  try { const r = await fetch(`${root}${fileOf(dens)}?v=${STAMP}`); if (!r.ok) throw new Error(r.status); let b = await r.arrayBuffer(); const u = new Uint8Array(b); if (u[0] === 0x1f && u[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); if (S) return await S.run(steps(b)); const g = steps(b); let t = performance.now(); for (;;) { const q = g.next(); if (q.done) return q.value; if (performance.now() - t > 8) { await rest(); t = performance.now(); } } } catch (e) { console.error('[flora] finished planting', e); return null; }
}
/** is this the city the planting was made for? Lists what is not */
export function differs(B, ctx, P, every) {
  const why = [], off = survey(ctx, every, B.ground); if (off.length) why.push(`ground differs at ${off.length} points, first ${off.slice(0, 6).map(o => o.size ? 'size of the map' : `(${o.x}, ${o.z}): ${o.was} m ${o.wasS} is now ${o.h} m ${o.s}`).join('; ')}`); const a = around(P), b = B.J.around; if (a.solidsHash !== b.solidsHash) why.push(`solids of other modules differ: ${b.solids} then, ${a.solids} now`); if (a.claimsHash !== b.claimsHash) why.push(`places taken before the planting differ: ${b.claims} then, ${a.claims} now`); return { why, ground: off.length > 0 };
}

/** what the planting `run` does, as plain numbers for the tool */
export function record(ctx, P, flora, run) {
  const had = new Map([...P.grid].map(([k, l]) => [k, l.slice()])), order = [], C = ctx.colliders, own = Object.hasOwn(C, '_put') ? C._put : null, put = C._put, ground = survey(ctx), near = around(P), first = flora.log.slice(), old0 = new Set(Object.values(flora.pools).flatMap(p => Array.isArray(p.items) ? p.items : [])), imp0 = new Set(flora.imp.items), count0 = flora.count, dropped0 = flora.dropped; /* others have planted before: tubs and boxes of the street furniture */ C._put = function (o, ...a) { order.push(o); return put.call(this, o, ...a); }; let stats; try { stats = run(); } finally { if (own) C._put = own; else delete C._put; }
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }, card = new Map(); let cards = 0; for (const o of flora.log) if (o.imp && !imp0.has(o.imp)) card.set(o.it[0], o.imp);
  const pools = []; for (const [name, p] of Object.entries(flora.pools)) { if (!Array.isArray(p.items)) continue; const it = p.items.filter(q => !q.dead && !old0.has(q)); if (!it.length) continue; const m = new Float32Array(it.length * 16), a = new Float32Array(it.length * 4); it.forEach((q, i) => { m.set(q.m, i * 16); const c = card.get(q); if (c) cards++; a.set([q.tint, q.aut, q.phase, c ? c[9] : -1], i * 4); }); pools.push({ name, n: it.length, m: b64(m), a: b64(a) }); }
  const imps = flora.imp.items.filter(q => !q.dead && !imp0.has(q)).length; if (imps !== cards) throw new Error(`far cards ${imps}, matched ${cards}`);
  const claims = []; let lost = 0; for (const [k, l] of P.grid) { const old = new Map(), h = had.get(k) ?? []; for (let i = 0; i < h.length; i += 3) { const q = h[i] + ',' + h[i + 1] + ',' + h[i + 2]; old.set(q, (old.get(q) ?? 0) + 1); } for (let i = 0; i < l.length; i += 3) { const q = l[i] + ',' + l[i + 1] + ',' + l[i + 2], c = old.get(q); if (c) old.set(q, c - 1); else claims.push([l[i], l[i + 1], l[i + 2]]); } for (const c of old.values()) lost += c; } if (lost) throw new Error(`${lost} places taken by others were given free`);
  const solids = order.filter(o => !o.off).map(o => o.t ? [1, o.x, o.z, o.r, o.y0, o.y1, o.kind, o.r0 ?? 0] : [0, o.ax, o.az, o.bx, o.bz, o.y0, o.y1, o.kind]);
  globalThis.__recordFlora = { pools, solids, claims, ground: { nx: ground.nx, nz: ground.nz, names: ground.names, H: Array.from(ground.H), S: Array.from(ground.S) }, around: near, stats, seed: flora.seed, count: flora.count - count0, dropped: flora.dropped - dropped0, last: flora.last.slice(), /* a copy: what others add after the planting they add again in every game */ gone: first.filter(o => o.it.some(q => q.dead)).map(o => [o.kind, o.x, o.z]) }; return stats;
}
