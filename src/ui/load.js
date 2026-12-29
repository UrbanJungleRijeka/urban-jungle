// The loading screen. main.js says how far the city is, this file only draws it: never more than it is told, never backwards within one wait.
// Two faces: behind the menu a still of the city (menu.css shows it in the puddle), and after a drive was chosen the circuit, painted on the street by the car. No imports: it must be here before anything else.
// Only transform and opacity move, so the browser goes on by itself while the page is busy; the DOM is touched only when a number or a text has changed.
// The car drives towards the end of the step under way, slower and slower: while the page is blocked for seconds it still moves, and it is never further ahead than that one step. The number always says the truth.
const el = (cls, html = '') => Object.assign(document.createElement('div'), { className: cls, innerHTML: html });
const ROAM = 'M3 46C16 46 22 31 36 31S55 47 69 42 83 17 97 13'; // free roam has no circuit: a road from the sea up the hill
export class Load {
  constructor(events) {
    const v = this.el = el('', `<div class="still"></div><div class="lap" hidden><div class="m-road dry"><i class="tar"></i><i class="wet"></i><i class="kerb"></i></div><i class="m-wash"></i><div class="track"><svg viewBox="0 0 100 60" aria-hidden="true"><path class="chalk"/><path class="edge"/><path class="ink"/></svg><div class="dabs"></div><i class="line"></i><i class="car"></i></div><div class="card"></div><div class="pc" role="progressbar" aria-valuemin="0" aria-valuemax="100"><b class="st"></b><p></p><small hidden></small></div></div>`); v.id = 'veil';
    const q = s => v.querySelector(s); this.lap = q('.lap'); this.track = q('.track'); this.car = q('.car'); this.ink = q('.ink'); this.dabs = q('.dabs'); this.run = null; this.g = 0; this.num = q('.pc b'); this.txt = q('.pc p'); this.note = q('.pc small'); this.pc = q('.pc'); this.at = -1; this.txtNow = ''; this.show = this.drive = this.open = false; this.card = null; // card(id) -> {html, path, loop, fill}: given by menu.js; fill() writes what strangers typed, as text
    events?.on('race', e => { if (e?.phase === 'grid') this.choose(e.id); }); const again = () => requestAnimationFrame(() => { if (this.drive) { const r = this.run, g = this._where(); this._size(); this._glide(g, r?.n ?? g, r ? r.tau / 0.6 : 0, 0); } }); addEventListener('resize', again); document.fonts?.addEventListener?.('loadingdone', again); /* one frame later: ui.js sets its letter size in the same event */
  }
  /** the circuit that is coming, null = free roam */
  choose(id, title = '') { this.open = true; if (this.id === id && this.path) return; this.id = id; this.title = title; if (this.drive) this._fill(); else this.path = null; }
  /** back in the menu: a drive that is not wanted any more shows no circuit */
  dismiss() { this.open = false; if (!this.drive) this.id = null; }
  get calm() { return document.getElementById('ui')?.dataset.calm === '1' || matchMedia('(prefers-reduced-motion:reduce)').matches; }
  _size() { const f = document.getElementById('ui'); this.el.style.fontSize = f ? getComputedStyle(f).fontSize : ''; this.el.style.setProperty('--morcic', f?.style.getPropertyValue('--morcic') ?? ''); /* the best medal is drawn by ui.js */ this._fit(); }
  /** every screen: the texts stay where they are, the course takes the largest free area beside or under them, with room for the car all along the line. The story of the place goes when it does not fit above the kerb, then the texts get smaller */
  _fit() {
    const R = e => e.getBoundingClientRect(), W = innerWidth, em = parseFloat(getComputedStyle(this.el).fontSize), c = this.lap.querySelector('.card'), floor = R(this.lap.querySelector('.kerb')).top, lm = c.querySelector('.lm'), how = c.querySelector('.a-how'), fits = () => R(c).bottom <= floor - 0.3 * em;
    c.style.fontSize = ''; for (const e of [lm, how]) if (e) e.hidden = false; if (lm && !fits()) lm.hidden = true; for (let s = 0.95; !fits() && s > 0.72; s -= 0.05) c.style.fontSize = `${s}em`; if (how && !fits()) how.hidden = true;
    let right = 0; const beat = c.querySelector('.beat'), walk = document.createTreeWalker(c, 4), range = document.createRange(); if (beat) right = R(beat).right; while (walk.nextNode()) { range.selectNodeContents(walk.currentNode); for (const r of range.getClientRects()) right = Math.max(right, r.right); }
    const p = R(this.pc), pad = 0.8 * em, top = p.top - (this.note.hidden ? 1.6 * em : 0) - pad, left = p.right - Math.max(p.width, 23 * parseFloat(getComputedStyle(this.txt).fontSize)) - pad, under = R(c).bottom + pad, x = right + 1.6 * em, low = floor - pad; // room is kept for the longest text and for the line that comes later
    const P = []; this.k = 1; for (let i = 0; i <= 60; i++) { const q = this._pose(i / 60), a = (q.a - 90) / 57.2958; P.push([q.x, q.y, Math.abs(Math.cos(a)), Math.abs(Math.sin(a))]); }
    let min = 0.5; const size = k => Math.min(1, Math.max(min, k / em / 0.63)), box = k => { const u = size(k) * em, b = [1e9, 1e9, -1e9, -1e9]; for (const [px, py, cx, sy] of P) { const ex = (cx * 5.8 + sy * 2.9) * u, ey = (sy * 5.8 + cx * 2.9) * u; b[0] = Math.min(b[0], px * k - ex); b[1] = Math.min(b[1], py * k - ey); b[2] = Math.max(b[2], px * k + ex); b[3] = Math.max(b[3], py * k + ey); } return b; };
    let best = null; for (min of [0.5, 0.36]) { if (best?.k > 0.9) break; for (const [x0, y0, x1, y1] of [[x, pad, W - pad, top], [x, pad, left, low], [pad, under, W - pad, top], [pad, under, left, low]]) { let lo = 0, hi = W / 60; for (let i = 0; i < 18; i++) { const k = (lo + hi) / 2, b = box(k); if (b[2] - b[0] <= x1 - x0 && b[3] - b[1] <= y1 - y0) lo = k; else hi = k; } if (!best || lo > best.k) best = { k: lo, min, x0, y0, x1, y1 }; } } min = best.min; this.track.style.visibility = best.k > 0.6 ? '' : 'hidden'; // a very small screen: a smaller car, and no course at all before one that lies on a text
    const k = this.k = Math.max(0.5, best.k), b = box(k), t = this.track.style; t.right = t.bottom = 'auto'; t.width = `${100 * k}px`; t.left = `${(best.x0 + best.x1 - b[0] - b[2]) / 2}px`; t.top = `${(best.y0 + best.y1 - b[1] - b[3]) / 2}px`; t.fontSize = `${size(k) * em}px`;
    const q = this._pose(0); this.lap.querySelector('.line').style.transform = `translate(${q.x}px,${q.y}px) rotate(${q.a}deg)`;
  }
  _fill() {
    let c = null; try { c = this.card?.(this.id ?? null, this.title); } catch (e) { console.warn('[load] card', e); } this.path = c?.path ?? ROAM; for (const p of this.lap.querySelectorAll('path')) p.setAttribute('d', this.path); this.lap.querySelector('.card').innerHTML = c?.html ?? ''; try { c?.fill?.(); } catch (e) { console.warn('[load] card', e); } this.len = this.ink.getTotalLength(); this.dots = []; this.ink.style.strokeDasharray = `${this.len} ${this.len + 5}`; this._halt(); this.g = 0; this._size();
    this.lap.querySelector('.line').hidden = !this.id; this._glide(Math.max(0, this.at), this.next ?? 0, this.left, 900); // up to where the city is already, then on
  }
  /** share of the lap where the car is now */
  _where() { const r = this.run; if (!r) return this.g; const t = r.car.currentTime ?? 0; return t < r.tc ? r.a + (r.f - r.a) * t / r.tc : r.f + (r.n - r.f) * (r.tau ? 1 - Math.exp((r.tc - t) / r.tau) : 1); }
  _halt() { const r = this.run; this.run = null; if (!r) return; for (const x of r.all) x.cancel(); this.dabs.textContent = ''; }
  /** the plan: to f in tc milliseconds, then towards next (the end of the step under way, about left ms from now), slowing down and never quite there. One transform animation for the car; behind it the paint, in short pieces that switch on (opacity) as the car passes. Both go on without the page */
  _glide(f, next = f, left = 0, tc = 400) {
    const a = this._where(); f = Math.min(1, Math.max(a, f)); const n = Math.min(1, Math.max(f, next)), tau = n - f > 1e-4 ? Math.min(12000, Math.max(1200, left * 0.6)) : 0; if (f - a < 1e-4) tc = 0;
    this._halt(); if (this.calm || !this.car.animate || !(tc + tau)) { this.g = f; return this._put(f); }
    this.g = a; this._put(a); const T = tc + 6 * tau, N = Math.min(64, Math.max(2, Math.ceil((n - a) * this.len / 1.6))), P = [], K = [], k = this.k, at = s => s <= f ? tc * (s - a) / (f - a || 1) : tc + Math.min(6, -Math.log(Math.max(1e-9, 1 - (s - f) / (n - f)))) * tau; let dir = null;
    for (let i = 0; i <= N; i++) { const s = a + (n - a) * i / N, p = this._pose(s); if (dir !== null) p.a = near(p.a, dir); dir = p.a; p.t = i === N ? T : at(s); P.push(p); K.push({ transform: move(p), offset: Math.min(1, p.t / T) }); }
    const all = [this.car.animate(K, { duration: T, fill: 'both' })]; for (let i = 1; i <= N; i++) { const p = P[i - 1], o = P[i], h = k * 2.5, w = Math.hypot(o.x - p.x, o.y - p.y) + h, /* round ends: no notches in a bend */ d = document.createElement('i'); d.style.cssText = `width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;transform:translate(${((p.x + o.x - w) / 2).toFixed(1)}px,${((p.y + o.y - h) / 2).toFixed(1)}px) rotate(${(Math.atan2(o.y - p.y, o.x - p.x) * 57.2958).toFixed(1)}deg)`; this.dabs.append(d); all.push(d.animate([{ opacity: 0 }, { opacity: 1 }], { delay: p.t, duration: 60, fill: 'both' })); }
    this.run = { a, f, n, tc, tau, car: all[0], all };
  }
  /** a new plan only when the truth is ahead of the car or the next step is known */
  _follow(f) { const r = this.run, t = r?.car.currentTime ?? 0, n = this.next ?? f; if (!r ? f - this.g > 0.004 || (n - this.g > 0.004 && !this.calm) : (f > this._where() + 0.003 && t > 300) || (n > r.n + 0.004 && t > r.tc + r.tau * 0.6)) this._glide(f, n, this.left); }
  /** a point of the line. The browser measures the whole line for every question, and a new plan asks two hundred times: so it is asked once every 0.4 units */
  _dot(s) {
    const D = this.dots, i = Math.floor(s / 0.4), t = s / 0.4 - i, get = k => { const q = D[k]; if (q) return q; const p = this.ink.getPointAtLength(Math.min(this.len, k * 0.4)); return D[k] = { x: p.x, y: p.y, s: Math.min(this.len, k * 0.4) }; };
    const a = get(i), b = get(i + 1), k = b.s > a.s ? Math.min(1, t * 0.4 / (b.s - a.s)) : 0; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }
  _pose(f) { const L = this.len, s = Math.min(L, Math.max(0, f * L)), p = this._dot(s), a = this._dot(Math.max(0, s - 0.8)), b = this._dot(Math.min(L, s + 0.8)); return { x: p.x * this.k, y: p.y * this.k, a: Math.atan2(b.y - a.y, b.x - a.x) * 57.2958 + 90 }; }
  _put(f) { this.car.style.transform = move(this._pose(f)); this.ink.style.strokeDashoffset = this.len * (1 - f); }
  /** the painted road covers the whole screen. Two pictures after it came it is really drawn: then phones let go of the still behind it (load.css) */
  _road(on) { const k = this.roads = (this.roads ?? 0) + 1; if (!on) return void this.el.classList.remove('road'); let n = 2; const f = () => { if (this.roads !== k) return; if (n--) requestAnimationFrame(f); else this.el.classList.add('road'); }; requestAnimationFrame(f); }
  /** on = the city is not on the screen yet. drive = a drive is waiting. f = 0..1, next = where the step under way will end, left = about how many ms that takes, text = what is being done, note = one more line or '' */
  paint({ on, drive = false, f = 0, next, left = 2500, text = '', note = '' }) {
    if (on !== this.show) { this.show = on; if (on) { this.el.style.opacity = 1; /* ui.veiled reads this */ this.el.classList.remove('off'); this.lap.getAnimations?.().forEach(a => a.cancel()); this.at = -1; } else return this._leave(); } if (!on) return;
    if (next !== undefined) this.next = next; this.left = left; const n = Math.floor(f * 100) / 100, new1 = drive !== this.drive; if (new1) { this.drive = drive; this.lap.hidden = !drive; this._road(drive); document.documentElement.toggleAttribute('data-load', drive); if (drive) { this.at = n; this._fill(); this.num.textContent = Math.round(n * 100); } }
    if (n !== this.at) { this.at = n; if (drive) { this.num.textContent = Math.round(n * 100); this.pc.setAttribute('aria-valuenow', Math.round(n * 100)); } document.documentElement.style.setProperty('--load', n); }
    if (drive) this._follow(f);
    if (text !== this.txtNow) this.txt.textContent = this.txtNow = text; if (note !== (this.note.textContent || '')) { this.note.textContent = note; this.note.hidden = !note; }
  }
  /** the first picture is there: the eye goes down to the car on the street, and the flight over the grid takes over */
  _leave() {
    const d = this.drive; this.el.classList.add('off'); this.el.style.opacity = d ? '' : 0; this.drive = this.open = false; this.path = this.id = null; this.next = undefined; document.documentElement.style.setProperty('--load', 1); const end = () => { if (!this.drive) document.documentElement.removeAttribute('data-load'); /* only now the card of the grid may come */ if (!this.show) { this._halt(); this.lap.hidden = true; this._road(false); this.el.style.opacity = 0; } }; if (!d) return; this._glide(1, 1, 0, 380); this.at = 1; this.num.textContent = 100; // done is done: over the line, then in
    const p = this._pose(1), o = this.track; if (this.calm || !this.lap.animate) return void setTimeout(end, 500);
    this.lap.style.transformOrigin = `${o.offsetLeft + p.x}px ${o.offsetTop + p.y}px`; this.lap.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(2.1)', opacity: 1, offset: 0.45, easing: 'cubic-bezier(.3,0,.8,.6)' }, { transform: 'scale(4.2)', opacity: 0 }], { delay: 240, duration: 800, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }); setTimeout(end, 1060);
  }
}
const near = (a, b) => a + Math.round((b - a) / 360) * 360, move = p => `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) rotate(${p.a.toFixed(1)}deg)`;