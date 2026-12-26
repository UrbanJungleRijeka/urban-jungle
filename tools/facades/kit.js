// Drawing helpers for the facade atlases. Coordinates are metres inside a cell, x right, y UP from the floor.
export function kit(g) {
  let a = 1234567, sx = 1, sy = 1, H = 1; const K = {};
  K.seed = s => { a = s >>> 0; }; const r = K.r = (lo = 0, hi = 1) => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return lo + (hi - lo) * (((t ^ (t >>> 14)) >>> 0) / 4294967296); };
  K.pick = l => l[Math.floor(r() * l.length)];
  /** open a cell: px rect, size in metres; draws clipped */
  K.cell = (px, py, pw, ph, w, h, fn) => { g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip(); g.translate(px, py); sx = pw / w; sy = ph / h; H = h; g.scale(sx, sy); fn(w, h); g.restore(); };
  const Y = y => H - y; K.Y = Y;
  const hex = c => { if (Array.isArray(c)) return c; const v = parseInt(c.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
  const rgb = (c, al = 1) => `rgba(${c.map(v => Math.round(Math.max(0, Math.min(255, v)))).join()},${al})`; K.rgb = rgb; K.hex = hex;
  const sh = K.sh = (c, k, al = 1) => rgb(hex(c).map(v => v * k), al);
  K.mix = (p, q, t) => { p = hex(p); q = hex(q); return p.map((v, i) => v + (q[i] - v) * t); };
  /** rect with a soft top-light */
  K.R = (x, y, w, h, c, lit = 0.14) => { if (typeof c === 'string' && c[0] !== '#') g.fillStyle = c; else if (lit) { const q = g.createLinearGradient(0, Y(y + h), 0, Y(y)); q.addColorStop(0, sh(c, 1 + lit)); q.addColorStop(1, sh(c, 1 - lit)); g.fillStyle = q; } else g.fillStyle = sh(c, 1); g.fillRect(x, Y(y + h), w, h); };
  /** cylinder: horizontal shading */
  K.Cy = (x, y, w, h, c) => { const q = g.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, sh(c, 0.55)); q.addColorStop(0.3, sh(c, 1.15)); q.addColorStop(0.42, sh(c, 1.4)); q.addColorStop(0.55, sh(c, 1)); q.addColorStop(1, sh(c, 0.42)); g.fillStyle = q; g.fillRect(x, Y(y + h), w, h); };
  K.E = (x, y, rx, ry, c, k = 1.35) => { const q = g.createRadialGradient(x - rx * 0.3, Y(y) - ry * 0.45, 0, x, Y(y), Math.max(rx, ry) * 1.1); q.addColorStop(0, sh(c, k)); q.addColorStop(0.55, sh(c, 1)); q.addColorStop(1, sh(c, 0.5)); g.fillStyle = q; g.beginPath(); g.ellipse(x, Y(y), rx, ry, 0, 0, 7); g.fill(); };
  K.shadow = (x, y, w, h, al = 0.4, blur = 0.05) => { g.save(); g.filter = `blur(${(blur * sx).toFixed(1)}px)`; g.fillStyle = `rgba(10,6,4,${al})`; g.fillRect(x, Y(y + h), w, h); g.restore(); };
  K.glow = (x, y, rad, c, al = 0.6) => { const q = g.createRadialGradient(x, Y(y), 0, x, Y(y), rad); q.addColorStop(0, rgb(hex(c), al)); q.addColorStop(1, rgb(hex(c), 0)); g.fillStyle = q; g.fillRect(x - rad, Y(y) - rad, rad * 2, rad * 2); };
  K.path = (pts, c, close = true) => { g.beginPath(); pts.forEach((p, i) => { if (!i) g.moveTo(p[0], Y(p[1])); else if (p.length === 2) g.lineTo(p[0], Y(p[1])); else g.bezierCurveTo(p[0], Y(p[1]), p[2], Y(p[3]), p[4], Y(p[5])); }); if (close) g.closePath(); if (c) { g.fillStyle = c; g.fill(); } };
  K.line = (pts, w, c) => { K.path(pts, null, false); g.lineWidth = w; g.strokeStyle = c; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); };
  /** text, h = cap size in m, optional max width */
  K.T = (s, x, y, h, c = '#222', font = '600 100px "Segoe UI"', maxW = 9, align = 'center') => { g.save(); g.translate(x, Y(y)); const f = h / 72; g.scale(f, f); g.font = font; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillStyle = c; g.fillText(s, 0, 0, maxW / f); g.restore(); };
  K.poster = (x, y, w, h, bg, title, sub, fg = '#ffffff') => {
    K.shadow(x + 0.01, y - 0.015, w, h, 0.4, 0.015); K.R(x, y, w, h, bg, 0.06); g.save(); g.beginPath(); g.rect(x, Y(y + h), w, h); g.clip(); const c2 = hex(bg);
    for (let i = 0; i < 5; i++) K.glow(x + r(0, w), y + h * r(0.35, 0.95), w * r(0.4, 0.8), K.mix(c2, K.pick(['#ffffff', '#f0c070', '#5aa0c0', '#e07050', '#203040']), 0.6), 0.55); g.restore();
    if (title) K.T(title, x + w / 2, y + h * 0.2, Math.min(w * 0.13, h * 0.11), fg, '700 100px "Segoe UI"', w * 0.88); if (sub) K.T(sub, x + w / 2, y + h * 0.09, Math.min(w * 0.062, h * 0.055), fg, '400 100px "Segoe UI"', w * 0.85);
  };
  K.tag = (x, y, t, w = 0.075) => { K.R(x - w / 2, y, w, w * 0.6, '#f6f2e6', 0.03); K.T(t, x, y + w * 0.15, w * 0.27, '#2a1c14', '700 100px "Segoe UI"', w * 0.9); };
  K.plant = (x, y, h, pot = '#8a8a86') => { K.path([[x - h * 0.13, y + h * 0.28], [x + h * 0.13, y + h * 0.28], [x + h * 0.1, y], [x - h * 0.1, y]], sh(pot, 0.8)); K.Cy(x - h * 0.13, y + h * 0.25, h * 0.26, h * 0.04, pot);
    for (let i = 0; i < 46; i++) { const t = r(-1.25, 1.25), l = h * r(0.35, 0.72), bx = x + Math.sin(t) * l * 0.62, by = y + h * 0.3 + Math.cos(t) * l, w = h * r(0.03, 0.06), nx = Math.cos(t) * w, k = r(0.35, 1.15); K.path([[x, y + h * 0.27], [x - nx, y + h * 0.4, bx - nx * 1.6, by - l * 0.3, bx, by], [bx + nx * 1.6, by - l * 0.3, x + nx, y + h * 0.4, x, y + h * 0.27]], rgb([52 * k, 96 * k, 40 * k])); } };
  /** fine grain + light falloff over what is already drawn in the cell */
  K.finish = (w, h, top = 0.12, bot = 0.4, grain = 0.05) => { g.save(); g.globalCompositeOperation = 'source-atop'; const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, `rgba(255,244,225,${top})`); q.addColorStop(0.35, 'rgba(255,240,220,0)'); q.addColorStop(0.5, 'rgba(12,8,4,0)'); q.addColorStop(1, `rgba(12,8,4,${bot})`); g.fillStyle = q; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r(0, grain)})` : `rgba(255,255,255,${r(0, grain)})`; const s = r(0.004, 0.012); g.fillRect(r(0, w), r(0, h), s, s * sx / sy); } g.restore(); };
  return K;
}
