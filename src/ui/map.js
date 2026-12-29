// City plan drawn from the same data as the world: used by the minimap (pre-rendered raster), the full map and the route sketches.
import { RUN } from '../core/device.js';
import { BASE } from '../core/load.js';
export const INK = '#14262b', PAPER = '#efe5cd', COBALT = '#1b479c', RED = '#c23a22', OCHRE = '#e3ae45';
const FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", "Segoe UI", system-ui, sans-serif';
const RANK = { trunk: 5, trunk_link: 4, primary: 5, primary_link: 4, secondary: 4, secondary_link: 3, tertiary: 3, tertiary_link: 3, unclassified: 2, residential: 2, living_street: 2, service: 1 };
const FILL = { 5: '#f7cf6a', 4: '#fbe3a0', 3: '#fffaf0', 2: '#fffaf0', 1: '#f6eedc' };

/** the two dresses of the plan: DAY for the big map and the boards, DUSK for the driving map, which lies among the dark plates of the display */
const DAY = { land: '#d8cfb6', green: '#b9c295', paved: '#ddd3ba', pitch: '#c9ad86', park: '#d3cfc4', ped: '#f3e7c6', sea: '#4a8794', rail: '#7d7566', build: '#bda27a', edge: '#94794f', church: '#a4573c', tun: 'rgba(122,103,66,.75)', rim: '#7a6742', road: FILL };
export const DUSK = { land: '#2b3f45', green: '#2c4d43', paved: '#30464c', pitch: '#3b5049', park: '#31474e', ped: '#3a5156', sea: '#123742', rail: '#5f747a', build: '#1c2c31', edge: null, church: '#8a4532', tun: 'rgba(190,176,138,.5)', rim: '#101d21', road: { 5: '#cdbd8f', 4: '#b8ac88', 3: '#9ba19a', 2: '#89949a', 1: '#66777c' } };
/** a baked map picture. Phones keep it at 2/3 of its size: the dark one 12 MB instead of 26 the whole drive long, the light one 17 instead of 38. w: its full width. A browser that cannot resize gives the whole picture */
const picture = (blob, w) => RUN.lite ? createImageBitmap(blob, { resizeWidth: Math.round(w * 2 / 3), resizeQuality: 'high' }).catch(() => createImageBitmap(blob)) : createImageBitmap(blob);
const STYLE = 2;   // raise after changing colours or widths in paint(), then run: node tools/bake_map.mjs

export class CityMap {
  constructor(ctx) {
    this.ctx = ctx; const c = this.city = ctx.city, m = this.m = c.meta; this.W = m.x1 - m.x0; this.H = m.z1 - m.z0; this._labels(); this._steps = this._shape(c.surfaces);
  }
  /** the outlines, in small pieces: main.js makes them behind the menu, before streets and houses change the areas of the city. paint() finishes what is left */
  shape() { return this._steps; }
  *_shape(S) {
    const c = this.city, P = this.paths = {};
    let n = 0; const poly = function* (list) { const p = new Path2D(); for (const q of list ?? []) { if (++n % 40 === 0) yield; for (const r of [q.ring ?? q, ...(q.holes ?? [])]) { r.forEach((v, i) => p[i ? 'lineTo' : 'moveTo'](v[0], v[1])); p.closePath(); } } return p; };
    P.land = yield* poly(c.land); P.green = yield* poly([...S.grass, ...S.wild]); P.paved = yield* poly(S.paved); P.ped = yield* poly([...S.pedestrian, ...S.steps]); P.park = yield* poly(S.parking); P.pitch = yield* poly(S.pitch); P.build = yield* poly(c.buildings.filter(b => b.style !== 'church')); P.church = yield* poly(c.buildings.filter(b => b.style === 'church'));
    P.river = new Path2D(); for (const r of c.river ?? []) { const q = r.ring ?? r; if (Array.isArray(q) && Array.isArray(q[0])) { q.forEach((v, i) => P.river[i ? 'lineTo' : 'moveTo'](v[0], v[v.length > 2 ? 2 : 1])); P.river.closePath(); } }
    P.rail = new Path2D(); for (const l of c.lines) if (l.kind === 'railway' && l.type === 'rail' && !l.tunnel) l.pts.forEach((v, i) => P.rail[i ? 'lineTo' : 'moveTo'](v[0], v[v.length > 2 ? 2 : 1]));
    this.roads = {}; for (const e of c.edges) { if (++n % 60 === 0) yield; const w = Math.round(Math.max(e.w, e.cls === 'service' ? 3 : 5)), k = `${RANK[e.cls] ?? 1}|${w}|${e.tunnel ? 1 : 0}|${e.bridge ? 1 : 0}`; const p = this.roads[k] ??= new Path2D(); e.pts.forEach((v, i) => p[i ? 'lineTo' : 'moveTo'](v[0], v[2])); }
    this.order = Object.keys(this.roads).sort((a, b) => { const [ra, , , ba] = a.split('|').map(Number), [rb, , , bb] = b.split('|').map(Number); return ba * 10 + ra - bb * 10 - rb; });
  }
  /** g is already transformed to world metres; px = pixels per metre */
  paint(g, px, C = DAY) {
    while (!this._steps.next().done); const P = this.paths; g.lineJoin = g.lineCap = 'round'; g.fillStyle = C.land; g.fill(P.land, 'evenodd'); g.fillStyle = C.green; g.fill(P.green, 'evenodd'); g.fillStyle = C.paved; g.fill(P.paved, 'evenodd'); g.fillStyle = C.pitch; g.fill(P.pitch, 'evenodd'); g.fillStyle = C.park; g.fill(P.park, 'evenodd'); g.fillStyle = C.ped; g.fill(P.ped, 'evenodd');
    g.fillStyle = C.sea; g.fill(P.river); g.strokeStyle = C.rail; g.lineWidth = 1.1; g.setLineDash([3, 2.2]); g.stroke(P.rail); g.setLineDash([]);
    g.fillStyle = C.build; g.fill(P.build, 'evenodd'); if (px > 1 && C.edge) { g.strokeStyle = C.edge; g.lineWidth = Math.min(0.5, 0.8 / px); g.stroke(P.build); } g.fillStyle = C.church; g.fill(P.church, 'evenodd');
    for (const pass of [0, 1]) for (const k of this.order) { const [r, w, tun] = k.split('|').map(Number); if (tun && pass === 0) continue; if (r === 1 && px < 0.55) continue; const grow = px < 1 ? 1 + (1 - px) * 0.9 : 1; if (tun) { g.setLineDash([4, 3]); g.strokeStyle = C.tun; g.lineWidth = 1.6; } else { g.strokeStyle = pass ? C.road[r] : C.rim; g.lineWidth = w * grow + (pass ? 0 : Math.max(1.3, 2 / px)); } g.stroke(this.roads[k]); g.setLineDash([]); }
  }
  /** which city.json and which drawing style (STYLE) this picture belongs to */
  hash() { return ((this.city.stamp ^ STYLE) >>> 0).toString(16); }
  /** loads the prebaked picture (tools/bake_map.mjs); paints it here only if that is missing or older than city.json */
  async load() {
    try { // the driving map; the light one of the big map comes when that is opened (day)
      const get = async f => { const r = await fetch(`${BASE}data/${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; }, i = await (await get('map.json')).json(); if (i.hash !== this.hash()) throw new Error('map.webp is older than city.json');
      const file = await (await get('map_dusk.webp')).blob(); this._full = i; if (RUN.lite) { this._file = file; this.baked = true; return; } /* unpacked by dusk() */ await this._open(file);
    } catch (e) { console.info('[map] painting at run time:', e.message); this.baked = false; }
  }
  async _open(file) {
    const i = this._full, b = await picture(file, i.dusk.w); if (Math.abs(b.width / b.height - i.dusk.w / i.dusk.h) > 0.002 || b.width > i.dusk.w) throw new Error('map_dusk.webp does not match map.json'); b.px = i.dusk.px * b.width / i.dusk.w; this._r = b; this.baked = true;
  }
  /** the dark plan for the driving map. Phones: 12 MB, so it is there only for a drive. UI.onScreen asks for it when one begins, still under the loading screen; it stays through pauses. null until it is unpacked */
  dusk() {
    if (this.baked === undefined) return null; /* load() is still under way: test pages begin a drive before it */ if (!this._file) return this.raster(); if (this._r || this._opening) return this._r ?? null;
    this._opening = this._open(this._file).then(() => { if (!this.ctx.state.started) this.shut(); }).catch(e => { console.info('[map] painting at run time:', e.message); this._file = null; }).finally(() => { this._opening = null; }); return null;
  }
  /** back in the menu: closed after ten seconds, unless the next drive has begun */
  shut() { clearTimeout(this._st); if (this._file) this._st = setTimeout(() => { if (this.ctx.state.started) return; this._r?.close?.(); this._r = null; }, 10000); }
  /** the light plan for moving the big map about; null until it is there (then paths are drawn). Let go a while after the last use */
  day() {
    clearTimeout(this._dt); this._dt = setTimeout(() => { this._d?.close?.(); this._d = this._dw = null; }, RUN.lite ? 10000 : 30000); if (this._d || this._dw || !this.baked) return this._d ?? null;
    this._dw = fetch(`${BASE}data/map.webp`).then(r => r.blob()).then(b => picture(b, this._full.w)).then(b => { this._d = b; }).catch(() => {}); return null;
  }
  /** the dark plan turned round the car, which stands at n/2, cy: a angle, px pixels per metre, R how far to draw. Leaves g in world metres */
  turned(g, n, x, z, a, px, cy, R) {
    const r = this.dusk(), m = this.m; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = DUSK.sea; g.fillRect(0, 0, n, n); g.translate(n / 2, cy); g.rotate(a); g.scale(px, px); g.translate(-x, -z); if (!r) return;
    this.ctx.mods.expansion?.map.draw(g, x, z, R, R, px, true);
    const x0 = Math.max(m.x0, x - R), z0 = Math.max(m.z0, z - R), x1 = Math.min(m.x1, x + R), z1 = Math.min(m.z1, z + R); if (x1 > x0 && z1 > z0) g.drawImage(r, (x0 - m.x0) * r.px, (z0 - m.z0) * r.px, (x1 - x0) * r.px, (z1 - z0) * r.px, x0, z0, x1 - x0, z1 - z0);
  }
  /** one bitmap of the whole city, for the rotating driving map */
  raster(px = 1.25) {
    if (this._r) return this._r; const c = document.createElement('canvas'); c.width = Math.round(this.W * px); c.height = Math.round(this.H * px); const g = c.getContext('2d', { alpha: false }); this.whole(g, px, DUSK); c.px = px; return this._r = c;
  }
  /** the whole city on a canvas of W x H x px (also for tools/bake_map.mjs) */
  whole(g, px, C = DAY) { g.fillStyle = C.sea; g.fillRect(0, 0, Math.round(this.W * px), Math.round(this.H * px)); g.setTransform(px, 0, 0, px, -this.m.x0 * px, -this.m.z0 * px); this.paint(g, px, C); }
  _labels() {
    const by = new Map(); for (const e of this.city.edges) if (e.name && e.len > 25 && !e.tunnel) { if (!by.has(e.name)) by.set(e.name, []); by.get(e.name).push(e); }
    this.labels = []; for (const [name, es] of by) { es.sort((a, b) => b.len - a.len); const used = []; for (const e of es) { const m = e.pts[e.pts.length >> 1]; if (used.some(u => Math.hypot(u[0] - m[0], u[1] - m[2]) < 260)) continue; used.push([m[0], m[2]]); const n = e.pts.length, a = e.pts[Math.floor(n * 0.25)], b = e.pts[Math.min(n - 1, Math.ceil(n * 0.75))]; let ang = Math.atan2(b[2] - a[2], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI; this.labels.push({ name, x: m[0], z: m[2], ang, len: es.reduce((s, q) => s + (Math.hypot(q.pts[0][0] - m[0], q.pts[0][2] - m[2]) < 200 ? q.len : 0), 0), r: RANK[e.cls] ?? 1 }); } } this.labels.sort((a, b) => b.r - a.r || b.len - a.len);
  }
  /** view {x,z,px} centre + scale; draws base + overlays on a canvas of w x h css pixels */
  draw(g, w, h, view, { fast = false, labels = true, route = null, pins = [], players = [], me = null, ui = 1, dpr = 1 } = {}) {
    const s = view.px, X = x => (x - view.x) * s + w / 2, Z = z => (z - view.z) * s + h / 2; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#e4d8b8'; g.fillRect(0, 0, w, h); // blank paper beyond the surveyed area, sea inside it
    if (this.ctx.mods.expansion) {
      g.save(); g.translate(w/2, h/2); g.scale(s,s); g.translate(-view.x,-view.z);
      this.ctx.mods.expansion.map.draw(g, view.x, view.z, w/(2*s), h/(2*s), s);
      g.restore();
    }
    g.fillStyle = '#4a8794'; g.fillRect(X(this.m.x0), Z(this.m.z0), this.W * s, this.H * s);
    const r = fast ? this.day() : null; if (r) { g.imageSmoothingEnabled = true; g.drawImage(r, 0, 0, r.width, r.height, X(this.m.x0), Z(this.m.z0), this.W * s, this.H * s); }
    else { g.setTransform(s * dpr, 0, 0, s * dpr, (w / 2 - view.x * s) * dpr, (h / 2 - view.z * s) * dpr); g.save(); g.beginPath(); g.rect(this.m.x0, this.m.z0, this.W, this.H); g.clip(); this.paint(g, s); g.restore(); g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    g.strokeStyle = INK; g.lineWidth = 2 * ui; g.strokeRect(X(this.m.x0), Z(this.m.z0), this.W * s, this.H * s);
    if (route) this.line(g, route, X, Z, 5 * ui);
    const boxes = []; if (labels) {
      const fs = Math.max(11, 12.5 * ui); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      for (const l of this.labels) { const x = X(l.x), y = Z(l.z); if (x < -60 || y < -30 || x > w + 60 || y > h + 30) continue; if (l.r < 3 && s < 0.9) continue; const f = l.r >= 4 ? fs * 1.12 : fs; g.font = `${l.r >= 4 ? 600 : 500} ${f}px ${FONT}`; const tw = g.measureText(l.name).width; if (tw > l.len * s * 1.25) continue; const c = Math.abs(Math.cos(l.ang)), q = Math.abs(Math.sin(l.ang)), bw = tw * c + f * q, bh = tw * q + f * c, b = [x - bw / 2 - 3, y - bh / 2 - 3, x + bw / 2 + 3, y + bh / 2 + 3]; if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue; boxes.push(b); g.save(); g.translate(x, y); g.rotate(l.ang); g.strokeStyle = 'rgba(255,250,240,.92)'; g.lineWidth = 3.5 * ui; g.strokeText(l.name, 0, 0); g.fillStyle = INK; g.fillText(l.name, 0, 0); g.restore(); }
    }
    for (const p of [...pins].sort((a, b) => (a.kind === 'lm' ? 0 : 1) - (b.kind === 'lm' ? 0 : 1))) this.pin(g, X(p.x), Z(p.z), p, ui * (p.kind === 'lm' ? 0.8 : 1), s > 1.1 || p.kind === 'target');
    const taken = []; for (const p of players) this.player(g, X(p.x), Z(p.z), p, ui, true, taken); // a name that would lie on another is left out
    if (me) this.arrow(g, X(me.x), Z(me.z), me.heading * Math.PI / 180, 11 * ui);
  }
  line(g, r, X, Z, w) { const p = new Path2D(), i0 = Math.max(0, r.i ?? 0), step = Math.max(1, Math.round(4 / Math.max(0.3, r.step))); for (let i = i0; i < r.n; i += step) { p[i === i0 ? 'moveTo' : 'lineTo'](X(r.p[i * 3]), Z(r.p[i * 3 + 2])); } p.lineTo(X(r.p[(r.n - 1) * 3]), Z(r.p[(r.n - 1) * 3 + 2])); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = w * 1.75; g.stroke(p); g.strokeStyle = COBALT; g.lineWidth = w; g.stroke(p); }
  arrow(g, x, y, a, r) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -r * 1.25); g.lineTo(r * 0.82, r * 0.85); g.lineTo(0, r * 0.38); g.lineTo(-r * 0.82, r * 0.85); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.lineWidth = r * 0.42; g.stroke(); g.fillStyle = RED; g.fill(); g.restore(); }
  /** another player: a dot in the colour of his car, with his name when it is known */
  player(g, x, y, p, k, label, taken = []) { const r = 5.5 * k; g.beginPath(); g.arc(x, y, r, 0, 7); g.lineWidth = 2.2 * k; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = p.colour; g.fill(); if (!label || !p.name) return; const f = 13 * k; g.font = `600 ${f}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; const w = g.measureText(p.name).width, L = x + r * 1.8, W = w + f * 0.8; if (taken.some(o => L < o[0] + o[2] && L + W > o[0] && Math.abs(y - o[1]) < f * 1.5)) return; taken.push([L, y, W]); g.fillStyle = INK; g.fillRect(x + r * 1.8, y - f * 0.75, w + f * 0.8, f * 1.5); g.fillStyle = '#fff6e2'; g.fillText(p.name, x + r * 1.8 + f * 0.4, y + 1); }
  pin(g, x, y, p, k, label) {
    const r = 8.5 * k; g.save(); g.translate(x, y); g.lineWidth = 2 * k; g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.beginPath();
    if (p.kind === 'job') { g.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7); g.fillStyle = COBALT; } else if (p.kind === 'fuel' || p.kind === 'shop') { g.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7); g.fillStyle = RED; } else if (p.kind === 'lm') { g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); g.fillStyle = p.found ? '#b9811a' : '#8d8674'; } else { g.arc(0, 0, r * (p.kind === 'next' ? 0.75 : 1.15), 0, 7); g.fillStyle = p.kind === 'next' ? '#e9c778' : p.kind === 'from' ? INK : OCHRE; } g.stroke(); g.fill();
    g.fillStyle = p.kind === 'target' || p.kind === 'dest' ? INK : '#fff'; if (p.kind === 'target' || p.kind === 'dest') { g.beginPath(); g.arc(0, 0, r * 0.45, 0, 7); g.fill(); } else if (p.kind !== 'lm' && p.kind !== 'next' && p.kind !== 'from') { g.font = `700 ${r * 1.45}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.kind === 'job' ? '€' : p.kind === 'fuel' ? 'G' : 'M', 0, r * 0.08); }
    if (label && p.label && (p.kind !== 'lm' || p.found)) { const f = 13 * k; g.font = `600 ${f}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; const w = g.measureText(p.label).width; g.fillStyle = INK; g.fillRect(r * 1.5, -f * 0.75, w + f * 0.8, f * 1.5); g.fillStyle = '#fff6e2'; g.fillText(p.label, r * 1.5 + f * 0.4, f * 0.06); } g.restore();
  }
  toWorld(x, y, w, h, v) { return { x: (x - w / 2) / v.px + v.x, z: (y - h / 2) / v.px + v.z }; }
}

