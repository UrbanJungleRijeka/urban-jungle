// 2D static colliders (walls) in a spatial hash. Vehicle asks for segments / circles near it.
const C = 16; export const key = (i, j) => (i + 512) * 2048 + (j + 512);
export class Colliders {
  constructor() { this.grid = new Map(); this.count = 0; }
  _put(o, x0, z0, x1, z1) {
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) { const k = key(i, j); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(o); }
    this.count++; return o;
  }
  /** Wall segment active between heights y0..y1. kind: building|wall|barrier|quay|rail ... */
  addSegment(ax, az, bx, bz, y0, y1, kind = 'wall') { return this._put({ t: 0, ax, az, bx, bz, y0, y1, kind, mark: 0 }, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)); }
  /** Pole/tree. breakable poles report mass so the car can knock them: onHit(obj, speed) optional. */
  addCircle(x, z, r, y0, y1, kind = 'pole', opts = {}) { return this._put({ t: 1, x, z, r, y0, y1, kind, mark: 0, off: false, ...opts }, x - r, z - r, x + r, z + r); }
  /** Closed polygon ring [[x,z],...] */
  addRing(ring, y0, y1, kind) { ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; this.addSegment(p[0], p[1], q[0], q[1], y0, y1, kind); }); }
  /** Something that moves (the traffic, src/life): drop() puts a segment into the cells it lies in now, lift() takes it out again. */
  drop(o) { const l = o.cells ??= []; for (let i = Math.floor(Math.min(o.ax, o.bx) / C); i <= Math.floor(Math.max(o.ax, o.bx) / C); i++) for (let j = Math.floor(Math.min(o.az, o.bz) / C); j <= Math.floor(Math.max(o.az, o.bz) / C); j++) { const k = key(i, j); let g = this.grid.get(k); if (!g) this.grid.set(k, g = []); g.push(o); l.push(g); } }
  lift(o) { if (!o.cells) return; for (const g of o.cells) { const i = g.indexOf(o); if (i >= 0) { g[i] = g[g.length - 1]; g.pop(); } } o.cells.length = 0; }
  /** Unique colliders within radius r of (x,z) that overlap heights ylo..yhi. */
  query(x, z, r, ylo, yhi, out = []) {
    out.length = 0; const m = ++this._m;
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) for (const o of this.grid.get(key(i, j)) ?? []) if (o.mark !== m) { o.mark = m; if (!o.off && o.y0 < yhi && o.y1 > ylo) out.push(o); }
    return out;
  }
  _m = 0;
}
