// Everything drawn on canvases in the cabin: dials, trip computer + warning lamps, infotainment screen, button legends.
import { drawPlate } from './plate.js';
import { canvasTex } from './materials.js';
const F = (g, px, w = 'bold') => { g.font = `${w} ${px}px "Segoe UI", Arial, sans-serif`; };
export const FACE = { w: 0.336, h: 0.150, px: 1344, py: 600 }, S = FACE.px / FACE.w;             // metres <-> pixels
export const GAUGE = { rpm: [-0.1, 0.0, 0.0635], kmh: [0.1, 0.0, 0.0635], fuel: [-0.0195, -0.047, 0.0165], temp: [0.0195, -0.047, 0.0165] };
export const A0 = Math.PI * 1.25, SWEEP = Math.PI * 1.5;                                           // needle angle, counter-clockwise from +x
export const ang = f => A0 - SWEEP * f;
export const SMALL0 = Math.PI * 0.86, SMALLS = Math.PI * 0.72;

/** red begins where the engine is cut off (limiter, rpm) */
export function drawFace(back, limiter = 6500) { return (g, W, H) => {
  g.fillStyle = back ? '#000' : '#08090a'; g.fillRect(0, 0, W, H); const P = (x, y) => [W / 2 + x * S, H / 2 - y * S], white = '#f2f4f5', red = '#ff3a26';
  const ring = ([cx, cy, R], n, sub, lab, redFrom, unit, txt) => {
    const [X, Y] = P(cx, cy), r = R * S;
    if (!back) { let q = g.createRadialGradient(X, Y, r * 0.2, X, Y, r); q.addColorStop(0, '#15171a'); q.addColorStop(0.8, '#0b0c0e'); q.addColorStop(1, '#050506'); g.fillStyle = q; g.beginPath(); g.arc(X, Y, r * 1.05, 0, 7); g.fill(); g.lineWidth = r * 0.045; q = g.createLinearGradient(X, Y - r, X, Y + r); q.addColorStop(0, '#c9ccd0'); q.addColorStop(0.5, '#54585c'); q.addColorStop(1, '#a6aaae'); g.strokeStyle = q; g.beginPath(); g.arc(X, Y, r * 1.045, 0, 7); g.stroke(); }
    for (let i = 0; i <= n * sub; i++) { const f = i / (n * sub), a = -ang(f), M = i % sub === 0, h = sub % 2 === 0 && i % (sub / 2) === 0; g.strokeStyle = f >= redFrom ? red : white; g.lineWidth = M ? 7 : 3; g.beginPath(); g.moveTo(X + Math.cos(a) * r * 0.985, Y + Math.sin(a) * r * 0.985); const q = M ? 0.86 : h ? 0.9 : 0.93; g.lineTo(X + Math.cos(a) * r * q, Y + Math.sin(a) * r * q); g.stroke(); }
    if (redFrom < 1) { g.strokeStyle = red; g.lineWidth = r * 0.03; g.beginPath(); g.arc(X, Y, r * 0.965, -ang(redFrom), -ang(1)); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; lab.forEach((t, i) => { const a = -ang(i / (lab.length - 1)), big = lab.length < 11; F(g, r * (big ? 0.2 : 0.138)); g.fillStyle = i / (lab.length - 1) >= redFrom ? red : white; g.fillText(t, X + Math.cos(a) * r * 0.69, Y + Math.sin(a) * r * 0.69); });
    F(g, r * 0.12, '600'); g.fillStyle = '#b8bec4'; g.fillText(unit, X, Y + r * 0.42); if (txt) { F(g, r * 0.1, '600'); g.fillText(txt, X, Y + r * 0.6); }
  };
  ring(GAUGE.rpm, 8, 4, [0, 1, 2, 3, 4, 5, 6, 7, 8], limiter / 8000, 'x1000/min', 'KVARNER'); ring(GAUGE.kmh, 11, 4, [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220], 2, 'km/h');
  for (const [k, a, b] of [['fuel', '0', '1'], ['temp', 'C', 'H']]) {
    const [cx, cy, R] = GAUGE[k], [X, Y] = P(cx, cy), r = R * S; g.strokeStyle = '#9aa0a6'; g.lineWidth = 3; g.beginPath(); g.arc(X, Y, r, -SMALL0, -(SMALL0 - SMALLS)); g.stroke();
    for (let i = 0; i <= 4; i++) { const t = -(SMALL0 - SMALLS * i / 4), rd = k === 'fuel' ? i === 0 : i === 4; g.strokeStyle = rd ? red : white; g.lineWidth = i % 2 ? 3 : 6; g.beginPath(); g.moveTo(X + Math.cos(t) * r, Y + Math.sin(t) * r); g.lineTo(X + Math.cos(t) * r * 0.76, Y + Math.sin(t) * r * 0.76); g.stroke(); }
    F(g, 24); g.fillStyle = white; g.fillText(a, X - r * 0.95, Y + 14); g.fillText(b, X + r * 0.95, Y + 14);
    g.save(); g.translate(X, Y + 34); g.fillStyle = g.strokeStyle = '#cfd4d8'; g.lineWidth = 3; if (k === 'fuel') pump(g, 1); else thermo(g, 1); g.restore();
  }
}; }
const pump = (g, s) => { g.fillRect(-9 * s, -10 * s, 12 * s, 20 * s); g.beginPath(); g.moveTo(4 * s, 0); g.lineTo(9 * s, 0); g.lineTo(9 * s, -8 * s); g.lineTo(5 * s, -12 * s); g.stroke(); const c = g.fillStyle; g.fillStyle = '#000'; g.fillRect(-6 * s, -7 * s, 6 * s, 6 * s); g.fillStyle = c; };
const thermo = (g, s) => { g.fillRect(-2 * s, -12 * s, 4 * s, 16 * s); g.beginPath(); g.arc(0, 5 * s, 5 * s, 0, 7); g.fill(); g.fillRect(2 * s, -9 * s, 5 * s, 2 * s); g.fillRect(2 * s, -4 * s, 5 * s, 2 * s); g.beginPath(); g.moveTo(-14 * s, 11 * s); g.quadraticCurveTo(-7 * s, 6 * s, 0, 11 * s); g.quadraticCurveTo(7 * s, 16 * s, 14 * s, 11 * s); g.stroke(); };
const arrow = (g, d, s) => { g.beginPath(); g.moveTo(d * s, 0); g.lineTo(0, -s * 0.85); g.lineTo(0, -s * 0.38); g.lineTo(-d * s, -s * 0.38); g.lineTo(-d * s, s * 0.38); g.lineTo(0, s * 0.38); g.lineTo(0, s * 0.85); g.closePath(); g.fill(); };
const ICON = {
  high(g) { g.lineWidth = 5; g.beginPath(); g.moveTo(2, -15); g.quadraticCurveTo(28, 0, 2, 15); g.closePath(); g.stroke(); for (const y of [-12, -4, 4, 12]) { g.beginPath(); g.moveTo(-6, y); g.lineTo(-24, y); g.stroke(); } },
  low(g) { g.lineWidth = 5; g.beginPath(); g.moveTo(2, -15); g.quadraticCurveTo(28, 0, 2, 15); g.closePath(); g.stroke(); for (const y of [-12, -4, 4, 12]) { g.beginPath(); g.moveTo(-6, y - 2); g.lineTo(-22, y + 5); g.stroke(); } },
  brake(g) { g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 14, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 21, 2.3, 4); g.moveTo(16, -14); g.arc(0, 0, 21, -0.8, 0.85); g.stroke(); F(g, 23); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', 0, 1); },
  engine(g) { g.lineWidth = 4; g.beginPath(); for (const [i, p] of [[-16, -6], [-9, -6], [-5, -12], [8, -12], [8, -6], [15, -6], [15, -1], [20, -1], [20, 11], [15, 11], [12, 14], [-6, 14], [-11, 8], [-16, 8]].entries()) g[i ? 'lineTo' : 'moveTo'](...p); g.closePath(); g.stroke(); g.fillRect(-5, -18, 12, 4); g.fillRect(-23, -5, 4, 13); g.fillRect(-20, 0, 5, 4); },
  battery(g) { g.lineWidth = 4; g.strokeRect(-18, -9, 36, 22); g.fillRect(-13, -15, 8, 5); g.fillRect(5, -15, 8, 5); g.fillRect(-12, 1, 8, 3); g.fillRect(5, 1, 8, 3); g.fillRect(7.5, -2, 3, 9); },
  oil(g) { g.lineWidth = 4; g.beginPath(); g.moveTo(-20, -2); g.lineTo(-10, -2); g.lineTo(-6, -7); g.lineTo(6, -7); g.lineTo(9, -1); g.lineTo(22, -8); g.lineTo(10, 11); g.lineTo(-14, 11); g.lineTo(-14, 2); g.stroke(); g.beginPath(); g.arc(24, 5, 3, 0, 7); g.fill(); },
  fuel(g) { g.lineWidth = 3; pump(g, 1.3); }, belt(g) { g.lineWidth = 4; g.beginPath(); g.arc(0, -13, 6, 0, 7); g.fill(); g.beginPath(); g.moveTo(-9, 15); g.lineTo(-9, -1); g.lineTo(9, -1); g.lineTo(9, 15); g.moveTo(-12, 12); g.lineTo(10, -4); g.stroke(); },
};
export const DYN = { w: 0.0715, h: 0.088, px: 572, py: 704 };
/** centre column of the cluster: arrows, trip computer, warning lamps */
export function makeDyn() {
  const tex = canvasTex(DYN.px, DYN.py, () => {}, { aniso: 8, lean: 0.5, live: true }), { g, k: q } = tex.userData; let key = '';
  return { tex, draw(d) {
    const k = JSON.stringify(d); if (k === key) return false; key = k; g.setTransform(q, 0, 0, q, 0, 0); const W = DYN.px, H = DYN.py; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const off = '#101312'; g.save(); g.translate(80, 58); g.fillStyle = d.l ? '#35ff62' : off; arrow(g, -1, 44); g.translate(W - 160, 0); g.fillStyle = d.r ? '#35ff62' : off; arrow(g, 1, 44); g.restore();
    g.save(); g.translate(W / 2, 58); g.scale(1.7, 1.7); const L = d.high ? ['high', '#2f7dff'] : ['low', d.low ? '#35ff62' : off]; g.fillStyle = g.strokeStyle = L[1]; ICON[L[0]](g); g.restore();
    const x = 18, y = 122, w = W - 36, h = 318; g.fillStyle = '#1b0705'; g.fillRect(x, y, w, h); g.strokeStyle = '#3a1510'; g.lineWidth = 3; g.strokeRect(x, y, w, h); const c = '#ff6a4a'; g.fillStyle = c; g.textBaseline = 'middle';
    F(g, 54, '600'); g.textAlign = 'left'; g.fillText(d.clock, x + 18, y + 42); g.textAlign = 'right'; g.fillText(d.temp, x + w - 16, y + 42); g.fillRect(x + 14, y + 80, w - 28, 3);
    F(g, 156); g.textAlign = 'center'; g.fillText(d.gear, x + w * 0.29, y + 168); F(g, 82); g.fillText(d.kmh, x + w * 0.70, y + 150); F(g, 36, '600'); g.fillText('km/h', x + w * 0.70, y + 208); g.fillRect(x + 14, y + 242, w - 28, 3); F(g, 48, '600'); g.fillText(d.odo, x + w / 2, y + 283);
    const icons = [['brake', d.hb, '#ff2a1c'], ['engine', d.eng, '#ffb01e'], ['oil', d.oil, '#ff2a1c'], ['battery', d.bat, '#ff2a1c'], ['fuel', d.fuel, '#ffb01e']]; icons.forEach(([n, on, col], i) => { g.save(); g.translate(62 + i * (W - 124) / 4, H - 205); g.scale(1.55, 1.55); g.fillStyle = g.strokeStyle = on ? col : off; ICON[n](g); g.restore(); });
    tex.needsUpdate = true; return true;
  } };
}

/** infotainment: heading-up map with street name */
export const SCREEN = { w: 0.162, h: 0.0945, px: 624, py: 364 };
export function makeScreen(ctx) {
  const tex = canvasTex(SCREEN.px, SCREEN.py, () => {}, { aniso: 4, mip: false, lean: 0.5, live: true }), { g, k: q } = tex.userData, T = (...m) => g.setTransform(...m.map(v => v * q)), W = SCREEN.px, H = SCREEN.py; let key = '', street = '', seen = new Set();
  const cls = { motorway: 13, trunk: 12, primary: 12, secondary: 11, tertiary: 10, residential: 7, unclassified: 7, living_street: 6, pedestrian: 5, service: 4 };
  return { tex, get street() { return street; }, draw(p, heading, clock, temp, night) {
    const n = ctx.roads?.nearest(p.x, p.z, p.y, 30); if (n?.edge.name) street = n.edge.name; const k = `${Math.round(p.x * 2)},${Math.round(p.z * 2)},${Math.round(heading)},${clock},${temp},${street},${night}`; if (k === key) return false; key = k;
    T(1, 0, 0, 1, 0, 0); g.fillStyle = night ? '#0c1420' : '#dfe5e2'; g.fillRect(0, 0, W, H);
    const m = 2.5, a = -heading * Math.PI / 180, ca = Math.cos(a) * m, sa = Math.sin(a) * m, cx = W / 2, cy = H * 0.62; T(ca, sa, -sa, ca, cx - (ca * p.x - sa * p.z), cy - (sa * p.x + ca * p.z)); g.lineCap = g.lineJoin = 'round';
    if (ctx.roads) { seen.clear(); const C = 40, R = 3, ci = Math.floor(p.x / C), cj = Math.floor(p.z / C); for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) { const L = ctx.roads.grid.get(i * 4096 + j); if (L) for (const q of L) seen.add(q[0]); }
      for (let pass = 0; pass < 2; pass++) for (const id of seen) { const e = ctx.roads.edges[id], w = cls[String(e.cls).replace('_link', '')] ?? 4; if (e.tunnel && pass) continue; g.strokeStyle = pass ? (night ? (w > 9 ? '#d9a13c' : '#5f7184') : (w > 9 ? '#ffd15c' : '#ffffff')) : (night ? '#05080d' : '#9aa7a5'); g.lineWidth = (w * 0.62 + (pass ? 0 : 1.5)); g.beginPath(); e.pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[2])); g.stroke(); } }
    T(1, 0, 0, 1, cx, cy); g.fillStyle = '#fff'; g.strokeStyle = '#0b2740'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -25); g.lineTo(18, 19); g.lineTo(0, 9); g.lineTo(-18, 19); g.closePath(); g.fillStyle = '#1577e0'; g.fill(); g.strokeStyle = '#fff'; g.stroke(); T(1, 0, 0, 1, 0, 0);
    g.fillStyle = night ? 'rgba(4,8,14,.92)' : 'rgba(16,26,36,.92)'; g.fillRect(0, 0, W, 48); g.fillRect(0, H - 66, W, 66); g.fillStyle = '#fff'; g.textBaseline = 'middle'; F(g, 28, '600'); g.textAlign = 'left'; g.fillText(clock, 18, 26); g.textAlign = 'right'; g.fillText(temp, W - 18, 26); g.textAlign = 'center'; g.fillStyle = '#8fc4ff'; g.fillText(['S', 'SI', 'I', 'JI', 'J', 'JZ', 'Z', 'SZ'][Math.round(((heading % 360) + 360) % 360 / 45) % 8], W / 2, 26);
    g.fillStyle = '#fff'; let s = 36; F(g, s); const t = street || 'Rijeka'; while (g.measureText(t).width > W - 40 && s > 18) F(g, s -= 2); g.fillText(t, W / 2, H - 32); tex.needsUpdate = true; return true;
  } };
}

/** legends for switches: 8 x 8 cells */
export const CELL = {}; const names = ['VOL', 'MEDIA', 'RADIO', 'NAV', 'TEL', 'TUNE', 'AC', 'AUTO', 'hazard', 'defF', 'defR', 'recirc', 'lockC', 'esc', 'winF', 'winR', 'knobT', 'knobF', 'knobM', 'gear', 'plus', 'minus', 'next', 'prev', 'mode', 'ok', 'phone', 'mirror', 'lightK', 'airbag', '12V', 'start']; names.forEach((n, i) => { CELL[n] = [i % 8, i >> 3]; });
export function drawButtons(back) { return (g, W) => {
  const C = W / 8; g.fillStyle = back ? '#000' : '#0d0e0f'; g.fillRect(0, 0, W, W); const col = '#e6eaed';
  const cell = (n, f) => { const [i, j] = CELL[n]; g.save(); g.beginPath(); g.rect(i * C, j * C, C, C); g.clip(); g.translate((i + 0.5) * C, (j + 0.5) * C); g.scale(C / 128, C / 128); g.fillStyle = g.strokeStyle = col; g.lineWidth = 6; g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; f(); g.restore(); }, T = (n, s = n, px = 40) => cell(n, () => { F(g, px); g.fillText(s, 0, 0); });
  T('VOL', 'VOL', 36); T('MEDIA', 'MEDIA', 32); T('RADIO', 'RADIO', 32); T('NAV', 'NAV', 40); T('TEL', 'TEL', 40); T('TUNE', 'TUNE', 34); T('AC', 'A/C', 44); T('AUTO', 'AUTO', 36); T('esc', 'ESP', 40); T('mode', 'MODE', 34); T('ok', 'OK', 44); T('plus', '+', 80); T('minus', '\u2212', 80); T('12V', '12V', 40); T('airbag', 'AIRBAG', 26); T('start', 'START', 30);
  cell('hazard', () => { g.strokeStyle = '#ff3524'; g.lineWidth = 8; for (const s of [40, 20]) { g.beginPath(); g.moveTo(0, -s); g.lineTo(s, s * 0.72); g.lineTo(-s, s * 0.72); g.closePath(); g.stroke(); } });
  const wav = x => { g.beginPath(); g.moveTo(x, 26); g.quadraticCurveTo(x - 12, 14, x, 4); g.quadraticCurveTo(x + 12, -6, x, -18); g.stroke(); };
  cell('defF', () => { g.beginPath(); g.moveTo(-42, 18); g.lineTo(-30, -26); g.quadraticCurveTo(0, -40, 30, -26); g.lineTo(42, 18); g.closePath(); g.stroke(); wav(-16); wav(0); wav(16); }); cell('defR', () => { g.strokeRect(-40, -30, 80, 50); wav(-18); wav(0); wav(18); });
  cell('recirc', () => { g.beginPath(); g.arc(0, 0, 26, 0.6, 5.4); g.stroke(); g.beginPath(); g.moveTo(8, -34); g.lineTo(28, -18); g.lineTo(6, -8); g.fill(); }); cell('lockC', () => { g.fillRect(-24, -4, 48, 34); g.beginPath(); g.arc(0, -6, 17, Math.PI, 0); g.stroke(); });
  cell('winF', () => { g.beginPath(); g.moveTo(-34, 26); g.lineTo(-22, -26); g.lineTo(34, -26); g.lineTo(34, 26); g.closePath(); g.stroke(); }); cell('winR', () => { g.strokeRect(-30, -26, 60, 52); });
  cell('mirror', () => { g.beginPath(); g.ellipse(0, 0, 38, 24, 0, 0, 7); g.stroke(); }); cell('phone', () => { g.lineWidth = 14; g.beginPath(); g.arc(0, 14, 32, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }); cell('next', () => { g.beginPath(); g.moveTo(-18, -24); g.lineTo(12, 0); g.lineTo(-18, 24); g.fill(); g.fillRect(14, -24, 8, 48); }); cell('prev', () => { g.beginPath(); g.moveTo(18, -24); g.lineTo(-12, 0); g.lineTo(18, 24); g.fill(); g.fillRect(-22, -24, 8, 48); });
  cell('lightK', () => { g.scale(1.5, 1.5); ICON.low(g); });
  const dial = (n, f) => cell(n, () => { for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.75 + 1.5 * i / 10); f(i, Math.cos(a), Math.sin(a)); } });
  dial('knobT', (i, c, s) => { g.strokeStyle = i < 5 ? '#4aa0ff' : i > 5 ? '#ff4630' : col; g.lineWidth = 8; g.beginPath(); g.moveTo(c * 48, s * 48); g.lineTo(c * 60, s * 60); g.stroke(); }); dial('knobF', (i, c, s) => { g.lineWidth = 3 + i * 0.9; g.beginPath(); g.moveTo(c * 48, s * 48); g.lineTo(c * 60, s * 60); g.stroke(); }); dial('knobM', (i, c, s) => { if (i % 2 === 0) { g.beginPath(); g.arc(c * 54, s * 54, 5, 0, 7); g.fill(); } });
  cell('gear', () => { g.lineWidth = 5; g.beginPath(); for (const x of [-26, 0, 26]) { g.moveTo(x, -20); g.lineTo(x, 20); } g.moveTo(-26, 0); g.lineTo(26, 0); g.stroke(); F(g, 26); [['1', -26, -36], ['3', 0, -36], ['5', 26, -36], ['2', -26, 37], ['4', 0, 37], ['R', 26, 37]].forEach(([t, x, y]) => g.fillText(t, x, y)); });
}; }

/** Exterior decals share a texture. Canvas top half is the plate, bottom half the badge. */
export function drawDecals(g, W, H) {
  g.clearRect(0, 0, W, H); const h = H / 2;
  drawPlate(g, W, h);
  g.save();
  g.textBaseline = 'middle';
  g.translate(W * 0.05, h * 1.51);
  g.transform(1, 0, -0.21, 1, 0, 0);
  g.fillStyle = '#181a20';
  g.beginPath(); g.roundRect(0, -0.40 * h, W * 0.9, 0.80 * h, 14); g.fill();
  g.fillStyle = '#d40e22'; g.fillRect(W * 0.606, -h * 0.36, W * 0.284, 0.72 * h);
  g.font = `bold ${h * 0.52}px "Segoe UI", Arial, sans-serif`; g.fillStyle = '#e5e7ea';
  g.textAlign = 'center'; g.fillText('KVARNER', W * 0.3, 0, W * 0.53);
  g.font = `900 ${h * 0.72}px Arial, sans-serif`; g.fillStyle = '#fff';
  g.fillText('RS', W * 0.746, 0, W * 0.235); g.restore();
}
