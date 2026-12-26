// Lists longer than their box, on every screen the same: a fade at the edge where more follows, and a thin bar that can be dragged.
// Which boxes scroll is read from the css, so a narrow window (where other boxes scroll) needs nothing extra.
const FADE = 3; // em, also the room kept above and below the chosen line (.a-sc in arcade.css)
const BOX = 'div,section,nav,ul,ol', div = (c, h = '') => Object.assign(document.createElement('div'), { className: c, innerHTML: h });
/** the ground a fade ends in: the first solid colour behind the box */
const ground = e => { for (let n = e; n && n.id !== 'ui'; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor, a = c.match(/[\d.]+/g) ?? []; if (a.length === 3 || +a[3] > 0.9) return c; } return '#101d21'; };
export class Edges {
  constructor() { this.root = null; this.list = []; this.dirty = false; addEventListener('resize', () => { this.dirty = true; }); this.seen = new MutationObserver(l => { if (l.some(m => m.target !== this.root && !m.target.closest?.('.a-edge'))) this.dirty = true; }); }
  mount(root) { this.seen.disconnect(); this.root = root; this.list = []; if (!root) return; this.seen.observe(root, { childList: true, subtree: true }); this.scan(); this.update(); }
  scan() {
    this.dirty = false; const old = new Map(this.list.map(s => [s.e, s])); this.list = [];
    for (const e of this.root.querySelectorAll(BOX)) { if (e.closest('.a-edge')) continue; const on = /auto|scroll/.test(getComputedStyle(e).overflowY); e.classList.toggle('a-sc', on); if (!on) continue; const s = old.get(e) ?? this._make(e); old.delete(e); s.key = ''; this.list.push(s); }
    for (const s of old.values()) for (const n of [s.up, s.down, s.bar]) n.remove();
  }
  _make(e) {
    const s = { e, key: '', up: div('a-edge up'), down: div('a-edge down'), bar: div('a-edge bar', '<i></i>') }; for (const n of [s.up, s.down, s.bar]) { n.hidden = true; n.setAttribute('aria-hidden', 'true'); this.root.append(n); }
    const to = q => { const r = s.bar.getBoundingClientRect(), h = s.bar.firstChild.offsetHeight; e.scrollTop = (q.clientY - r.top - s.grip) / Math.max(1, r.height - h) * (e.scrollHeight - e.clientHeight); this.update(); };
    s.bar.addEventListener('pointerdown', q => { q.preventDefault(); const t = s.bar.firstChild.getBoundingClientRect(); s.grip = q.clientY >= t.top && q.clientY <= t.bottom ? q.clientY - t.top : t.height / 2; s.bar.setPointerCapture(q.pointerId); to(q); }); s.bar.addEventListener('pointermove', q => { if (s.bar.hasPointerCapture(q.pointerId)) to(q); });
    e.addEventListener('scroll', () => this.update(), { passive: true }); return s;
  }
  /** once per picture; only writes when something moved */
  update() {
    if (!this.root) return; if (this.dirty) this.scan();
    for (const s of this.list) {
      const { e } = s, full = e.scrollHeight, h = e.clientHeight, y = e.scrollTop, r = e.getBoundingClientRect(), key = `${full}|${h}|${Math.round(y)}|${Math.round(r.left)}|${Math.round(r.top)}|${Math.round(r.width)}`; if (key === s.key) continue; s.key = key;
      const more = h > 0 && full - h > 3; s.bar.hidden = !more; if (!more) { s.up.hidden = s.down.hidden = true; continue; }
      const R = this.root.getBoundingClientRect(), em = parseFloat(getComputedStyle(this.root).fontSize), top = Math.max(r.top, R.top) - R.top, end = Math.min(r.bottom, R.bottom) - R.top, left = r.left - R.left, wide = r.width * (e.classList.contains('a-poster') ? 0.965 : 1) /* slanted edge */, c = ground(e), f = Math.min(FADE * em, (end - top) / 4), rest = full - h - y;
      for (const [n, on, at] of [[s.up, y, top], [s.down, rest, end - f]]) { n.hidden = on < 2; n.style.cssText = `left:${left}px;top:${at}px;width:${wide}px;height:${f}px;opacity:${Math.min(1, on / em)};--c:${c}`; }
      const H = end - top - em, t = Math.max(1.8 * em, H * h / full); s.bar.style.cssText = `left:${left + wide - 1.05 * em}px;top:${top + em / 2}px;height:${H}px`; s.bar.firstChild.style.cssText = `height:${t}px;transform:translateY(${(H - t) * Math.min(1, y / (full - h))}px)`;
    }
  }
  /** the chosen line comes fully into view, clear of the fades; at the ends the heading above and the rest below come too */
  show(e) {
    if (this.dirty && this.root) this.scan(); const s = e.closest('.a-sc'); if (s && s.scrollHeight > s.clientHeight + 3) { const r = e.getBoundingClientRect(), k = parseFloat(getComputedStyle(this.root).fontSize) * FADE * 1.6, y = r.top - s.getBoundingClientRect().top + s.scrollTop, low = y + r.height; if (y < k && low < s.clientHeight) { s.scrollTop = 0; return; } if (s.scrollHeight - low < k && s.scrollHeight - y < s.clientHeight) { s.scrollTop = s.scrollHeight; return; } }
    e.scrollIntoView?.({ block: 'nearest' });
  }
}