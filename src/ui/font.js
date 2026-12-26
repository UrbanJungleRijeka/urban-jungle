// "UJ Stencil": our own port-stencil typeface. Glyphs are polylines on a small grid, thickened to outlines and packed into a TrueType font in memory.
// Nothing is downloaded, and because it is a real font it works in CSS and on canvas alike.
const W = 132, UX = 75, UY = (700 - W) / 6, GAP = 62;
const mirror = (s, w = 4) => s.split(' ').map(p => { const [x, y] = p.split(','); return `${w - x},${y}`; }).join(' ');
const O = '1.72,6 1,6 0,5 0,1 1,0 1.72,0', C = '4,4.4 4,5 3,6 1,6 0,5 0,3.3;0,2.7 0,1 1,0 3,0 4,1 4,1.6', STEM = '0,0 0,6', E8 = '1.72,6 1,6 0,5.2 0,4 .9,3.1 0,2.2 0,.9 1,0 1.72,0';
const Dd = `${STEM};1.35,6 3,6 4,5 4,1 3,0 1.35,0`, Z = '-.5,6 4.6,6;4.1,6.2 -.1,-.2;-.5,0 4.6,0', S = '4,4.6 4,5 3,6 1,6 0,5 0,4 1,3.1 1.75,3.1;2.25,3.1 3,3.1 4,2.2 4,1 3,0 1,0 0,1 0,1.4';
const CARON = '^.7,8.75 2,7.75 3.3,8.75', ACUTE = '^1.6,7.5 3,8.85';
const G = { // char: [centre width, strokes]; strokes outside 0..700 are clipped, ^ = accent (thin, not clipped), _ = not clipped
  A: [4, '0,0 0,5 1,6 3,6 4,5 4,0;1.35,2.5 2.65,2.5'], B: [4, `${STEM};1.35,6 3,6 4,5.3 4,3.9 3.2,3.1 1.35,3.1;3.2,3.1 4,2.3 4,.8 3,0 1.35,0`], C: [4, C], D: [4, Dd], E: [3.7, `${STEM};1.35,6 4.3,6;1.35,3.1 3.7,3.1;1.35,0 4.3,0`], F: [3.6, `${STEM};1.35,6 4.2,6;1.35,3 3.6,3`],
  G: [4, '4,4.4 4,5 3,6 1,6 0,5 0,3.3;0,2.7 0,1 1,0 3,0 4,1 4,2.9 2.3,2.9'], H: [4, `${STEM};4,0 4,6;1.35,3.1 2.65,3.1`], I: [0, STEM], J: [3.2, '3.2,6 3.2,1 2.2,0 1,0 0,1 0,1.7'], K: [4, `${STEM};1.45,2.6 4.3,7;2.15,3.1 4.5,-1`], L: [3.5, `${STEM};1.35,0 4.1,0`],
  M: [5.2, `${STEM};5.2,0 5.2,6;1.25,7 2.6,2.6 3.95,7`], N: [4.2, `${STEM};4.2,0 4.2,6;1,7.2 3.2,-1.2`], O: [4, `${O};${mirror(O)}`], P: [4, `${STEM};1.35,6 3,6 4,5 4,3.6 3,2.6 1.35,2.6`], Q: [4, `${O};${mirror(O)};2.7,2 4.6,-1`], R: [4, `${STEM};1.35,6 3,6 4,5 4,3.7 3,2.7 1.35,2.7;2.3,2.3 4.1,-1`],
  S: [4, S], T: [4, '-.6,6 4.6,6;2,4.85 2,0'], U: [4, '0,6 0,1 1,0 1.72,0;2.28,0 3,0 4,1 4,6'], V: [4, '-.2,7 2,-.2 4.2,7'], W: [6.4, '-.2,7 1.5,-.2 3.2,5.6 4.9,-.2 6.6,7'], X: [4, '-.2,7 4.2,-1;4.2,7 -.2,-1'], Y: [4, '-.2,7 2,2.9 4.2,7;2,1.95 2,0'], Z: [4, Z],
  Č: [4, `${C};${CARON}`], Ć: [4, `${C};${ACUTE}`], Š: [4, `${S};${CARON}`], Ž: [4, `${Z};${CARON}`], Đ: [4.8, '.8,0 .8,6;2.15,6 3.8,6 4.8,5 4.8,1 3.8,0 2.15,0;^-.6,3.1 1.9,3.1'],
  0: [4, `${O};${mirror(O)}`], 1: [4, '2.3,0 2.3,6;.8,4.5 2.3,6.05'], 2: [4, '0,4.4 0,5 1,6 3,6 4,5 4,3.9 .2,.75;-.6,0 4.5,0'], 3: [4, '0,4.6 0,5 1,6 3,6 4,5 4,4 3.1,3.1 1.5,3.1;3.1,3.1 4,2.2 4,1 3,0 1,0 0,1 0,1.4'], 4: [4, '3.2,0 3.2,6;1.8,7 0,1.9 1.95,1.9'], 5: [4, '4.3,6 0,6 0,3.5 3,3.5 4,2.6 4,1 3,0 1,0 0,1 0,1.4'], 6: [4, '4,4.7 4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2.4 3,3.4 1.35,3.4'], 7: [4, '-.5,6 4,6 1.5,-1'], 8: [4, `${E8};${mirror(E8)};.9,3.1 3.1,3.1`], 9: [4, '0,1.3 0,1 1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,3.6 1,2.6 2.65,2.6'],
  '.': [0, '0,-.7 0,.75'], ',': [0, '_.1,.75 -.35,-1.5'], ':': [0, '0,.6 0,2;0,3.6 0,5'], '-': [2, '-.4,2.9 2.4,2.9'], '–': [3, '-.6,2.9 3.6,2.9'], '−': [3, '-.4,2.9 3.4,2.9'], '+': [3, '-.4,2.9 3.4,2.9;1.5,1 1.5,4.8'], '/': [3, '0,-1 3,7'], '!': [0, '0,2.3 0,6;0,-.7 0,.8'], '?': [3.6, '0,4.5 0,5 1,6 2.6,6 3.6,5 3.6,4 1.8,2.9 1.8,2;1.8,-.7 1.8,.7'],
  '€': [4, `4,4.4 4,5 3,6 1.2,6 .3,5 .3,1 1.2,0 3,0 4,1 4,1.6;^-1,3.8 2.6,3.8;^-1,2.3 2.6,2.3`], '%': [5, '1,-1 4,7;^0,4 0,6 1.1,6 1.1,4 0,4;^3.9,0 3.9,2 5,2 5,0 3.9,0'], '(': [1.4, '1.6,6.4 0,4.8 0,1.2 1.6,-.4'], ')': [1.4, '-.2,6.4 1.4,4.8 1.4,1.2 -.2,-.4'], '\'': [0, '0,4.2 0,6.7'], '’': [0, '0,4.2 0,6.7'], '·': [0, '0,2.4 0,3.7'], '°': [1.4, '^0,4.6 0,6.1 1.4,6.1 1.4,4.6 0,4.6'], '&': [4, '4.4,-1 .6,4.6 .6,5.3 1.3,6 2.2,6 2.9,5.2 2.7,4.2 0,2.3 0,.9 1,0 2.4,0 4.2,2.6'],
};
function outline(pts, w) { // thick polyline with mitred joints -> closed polygon
  const n = pts.length, L = [], R = [], h = w / 2;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)], d = (p, q) => { const x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }, u = i ? d(a, b) : d(b, c), v = i < n - 1 ? d(b, c) : u;
    let nx = -(u[1] + v[1]), ny = u[0] + v[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; const k = h / Math.max(0.35, nx * -u[1] + ny * u[0]); L.push([b[0] + nx * k, b[1] + ny * k]); R.push([b[0] - nx * k, b[1] - ny * k]);
  } return [...L, ...R.reverse()];
}
function clipY(P, y, sign) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ia = (a[1] - y) * sign >= 0, ib = (b[1] - y) * sign >= 0; if (ia) o.push(a); if (ia !== ib) { const t = (y - a[1]) / (b[1] - a[1]); o.push([a[0] + (b[0] - a[0]) * t, y]); } } return o; }

export function buildFont() {
  const chars = Object.keys(G), glyphs = [{ adv: 260, c: [] }, { adv: 230, c: [] }]; // .notdef, space
  for (const ch of chars) {
    const [w, str] = G[ch], c = []; for (let s of str.split(';')) { const f = s[0]; if (f === '^' || f === '_') s = s.slice(1); const pts = s.split(' ').map(p => p.split(',').map(Number)).map(([x, y]) => [GAP / 2 + W / 2 + x * UX, W / 2 + y * UY]); let P = outline(pts, f === '^' ? 84 : W); if (!f || (f !== '^' && f !== '_')) P = clipY(clipY(P, 0, 1), 700, -1); P = P.map(p => p.map(Math.round)).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return p[0] !== q[0] || p[1] !== q[1]; }); if (P.length > 2) c.push(P); }
    glyphs.push({ adv: Math.round(w * UX + W + GAP), c });
  }
  const map = new Map([[32, 1], [160, 1], [0x202f, 1]]); chars.forEach((ch, i) => { map.set(ch.codePointAt(0), i + 2); const l = ch.toLowerCase(); if (l !== ch) map.set(l.codePointAt(0), i + 2); });
  class B { constructor() { this.a = []; } u8(v) { this.a.push(v & 255); return this; } u16(...v) { for (const x of v) this.a.push((x >> 8) & 255, x & 255); return this; } u32(...v) { for (const x of v) this.a.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); return this; } str(s) { for (const c of s) this.a.push(c.charCodeAt(0)); return this; } pad() { while (this.a.length % 4) this.a.push(0); return this; } }
  const glyf = new B(), loca = [0], hmtx = new B(); let maxP = 0, maxC = 0, X0 = 1e4, Y0 = 1e4, X1 = -1e4, Y1 = -1e4;
  for (const g of glyphs) {
    let lsb = 0; if (g.c.length) { const all = g.c.flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; X0 = Math.min(X0, b[0]); Y0 = Math.min(Y0, b[1]); X1 = Math.max(X1, b[2]); Y1 = Math.max(Y1, b[3]); lsb = b[0]; maxP = Math.max(maxP, all.length); maxC = Math.max(maxC, g.c.length);
      glyf.u16(g.c.length, ...b); let e = -1; for (const c of g.c) glyf.u16(e += c.length); glyf.u16(0); for (const _ of all) glyf.u8(1); let q = 0; for (const p of all) { glyf.u16(p[0] - q); q = p[0]; } q = 0; for (const p of all) { glyf.u16(p[1] - q); q = p[1]; } glyf.pad(); }
    loca.push(glyf.a.length); hmtx.u16(g.adv, lsb);
  }
  const codes = [...map.keys()].sort((a, b) => a - b), n = codes.length + 1, sr = 2 ** Math.floor(Math.log2(n)) * 2, cm = new B().u16(0, 1, 3, 1).u32(12).u16(4, 16 + n * 8, 0, n * 2, sr, Math.log2(sr / 2), n * 2 - sr); // format 4, one segment per character
  codes.forEach(c => cm.u16(c)); cm.u16(0xffff, 0); codes.forEach(c => cm.u16(c)); cm.u16(0xffff); codes.forEach(c => cm.u16(map.get(c) - c)); cm.u16(1); for (let i = 0; i < n; i++) cm.u16(0);
  const N = glyphs.length, names = [[1, 'UJ Stencil'], [2, 'Regular'], [3, 'UJ Stencil 1'], [4, 'UJ Stencil'], [5, 'Version 1.0'], [6, 'UJStencil']], nm = new B().u16(0, names.length, 6 + names.length * 12); let off = 0; for (const [id, s] of names) { nm.u16(3, 1, 0x409, id, s.length * 2, off); off += s.length * 2; } for (const [, s] of names) for (const c of s) nm.u16(c.charCodeAt(0));
  const adv = Math.max(...glyphs.map(g => g.adv)), T = {
    'OS/2': new B().u16(3, 380, 700, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0).a.concat(new Array(10).fill(0), new B().u32(3, 0, 0, 0).str('UJ  ').u16(0x40, codes[0], codes[codes.length - 1], 950, -150, 0, 1000, 200).u32(1, 0).u16(480, 700, 0, 32, 1).a), cmap: cm.a, glyf: glyf.a,
    head: new B().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, 1000).u32(0, 0, 0, 0).u16(X0, Y0, X1, Y1, 0, 8, 2, 1, 0).a, hhea: new B().u32(0x10000).u16(950, -200, 0, adv, 0, 0, X1, 1, 0, 0, 0, 0, 0, 0, 0, N).a, hmtx: hmtx.a, loca: new B().u32(...loca).a, maxp: new B().u32(0x10000).u16(N, maxP, maxC, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0).a, name: nm.a, post: new B().u32(0x30000, 0).u16(-75, 50).u32(0, 0, 0, 0, 0).a };
  const tags = Object.keys(T).sort(), out = new B().u32(0x10000), k = tags.length, s2 = 2 ** Math.floor(Math.log2(k)) * 16; out.u16(k, s2, Math.log2(s2 / 16), k * 16 - s2); let pos = 12 + k * 16; const sum = a => { let s = 0; for (let i = 0; i < a.length; i += 4) s = (s + ((a[i] << 24) | ((a[i + 1] ?? 0) << 16) | ((a[i + 2] ?? 0) << 8) | (a[i + 3] ?? 0))) >>> 0; return s; };
  for (const t of tags) { out.str(t).u32(sum(T[t]), pos, T[t].length); pos += (T[t].length + 3) & ~3; } const head = 12 + k * 16; let at = head, hp = 0; for (const t of tags) { if (t === 'head') hp = at; for (const v of T[t]) out.a.push(v); out.pad(); at = out.a.length; }
  const bytes = Uint8Array.from(out.a), adj = (0xb1b0afba - sum(out.a)) >>> 0; new DataView(bytes.buffer).setUint32(hp + 8, adj); return bytes;
}
export async function installFont() { try { const f = new FontFace('UJ Stencil', buildFont().buffer); await f.load(); document.fonts.add(f); return true; } catch (e) { console.warn('[ui] stencil font', e); return false; } }
