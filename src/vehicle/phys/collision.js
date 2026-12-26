// Car footprint (rounded box, plan view) against wall segments and poles. Speculative contacts: a wall is met before it is crossed, at any speed.
export const CORNER = 0.22;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const contact = () => ({ x: 0, z: 0, nx: 0, nz: 0, gap: 0, o: null, jn: 0, jt: 0, vn: 0, target: 0, tip: false, /* a wall end or a post */ mn: 0, mt: 0 });
export class CarContacts {
  constructor() { this.corner = CORNER; /* radius of the bumper corners */ this.pool = Array.from({ length: 48 }, contact); this.n = 0; this.near = []; /** racing car: walls that go on are one wall, and an end that the bumper only passes is not met. dx, dz = way of the car's middle in this step */ this.smooth = false; this.dx = this.dz = 0; }
  add(x, z, nx, nz, gap, o, tip = false) { if (this.n >= this.pool.length) return; const c = this.pool[this.n++]; c.x = x; c.z = z; c.nx = nx; c.nz = nz; c.gap = gap; c.o = o; c.tip = tip; c.jn = c.jt = 0; }
  /** box: {x,z centre, fx,fz forward unit, hl,hw half sizes, ylo,yhi}; reach = how far the car may travel this step */
  collect(colliders, box, reach) {
    this.n = 0; colliders.query(box.x, box.z, Math.hypot(box.hl, box.hw) + reach + 0.1, box.ylo, box.yhi, this.near);
    for (const o of this.near) if (o.t === 0) this.segment(o, box, reach); else this.circle(o, box, reach);
    return this.n;
  }
  segment(o, b, reach) {
    const CORNER = this.corner;
    // into box space: u along forward, v along right
    const rx = -b.fz, rz = b.fx, L = b.hl - CORNER, W = b.hw - CORNER, lim = CORNER + reach;
    const ax = o.ax - b.x, az = o.az - b.z, bx = o.bx - b.x, bz = o.bz - b.z;
    const au = ax * b.fx + az * b.fz, av = ax * rx + az * rz, bu = bx * b.fx + bz * b.fz, bv = bx * rx + bz * rz;
    const du = bu - au, dv = bv - av, len = Math.hypot(du, dv); if (len < 1e-4) { return; }
    if (Math.min(au, bu) > L + lim || Math.max(au, bu) < -L - lim || Math.min(av, bv) > W + lim || Math.max(av, bv) < -W - lim) return;
    let nu = -dv / len, nv = du / len, c = au * nu + av * nv; if (c > 0) { nu = -nu; nv = -nv; c = -c; }        // normal towards the car centre; line at distance -c
    // does the segment cut the core box? (slab clip)
    let t0 = 0, t1 = 1, cut = true;
    for (let k = 0; k < 2 && cut; k++) { const p = k ? av : au, d = k ? dv : du, h = k ? W : L; if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) cut = false; } else { let s = (-h - p) / d, e = (h - p) / d; if (s > e) { const q = s; s = e; e = q; } if (s > t0) t0 = s; if (e < t1) t1 = e; if (t0 > t1) cut = false; } }
    const put = (u, v, mu, mv, gap, tip) => this.add(b.x + u * b.fx + v * rx, b.z + u * b.fz + v * rz, mu * b.fx + mv * rx, mu * b.fz + mv * rz, gap, o, tip);
    if (cut) {
      // separating axes: segment normal, box length, box width. Take the shallowest way out.
      const dn = c + L * Math.abs(nu) + W * Math.abs(nv), dl0 = L - Math.min(au, bu), dl1 = L + Math.max(au, bu), dw0 = W - Math.min(av, bv), dw1 = W + Math.max(av, bv);
      const mid = (t0 + t1) / 2, mu = au + du * mid, mv = av + dv * mid, m = Math.min(dn, dl0, dl1, dw0, dw1);
      if (m === dn) put(mu, mv, nu, nv, -dn - CORNER); else if (m === dl0) put(L, mv, -1, 0, -dl0 - CORNER); else if (m === dl1) put(-L, mv, 1, 0, -dl1 - CORNER); else if (m === dw0) put(mu, W, 0, -1, -dw0 - CORNER); else put(mu, -W, 0, 1, -dw1 - CORNER);
      return;
    }
    // corner circles against the segment
    for (let i = 0; i < 4; i++) {
      const cu = i & 1 ? L : -L, cv = i & 2 ? W : -W, t = clamp(((cu - au) * du + (cv - av) * dv) / (len * len), 0, 1);
      if (t <= 0 || t >= 1) continue;                                   // ends are handled below, once
      const pu = au + du * t, pv = av + dv * t, eu = cu - pu, ev = cv - pv, d = Math.hypot(eu, ev);
      if (d < lim && d > 1e-6) put(pu, pv, eu / d, ev / d, d - CORNER);
    }
    // segment ends against the rounded box
    for (let i = 0; i < 2; i++) {
      const pu = i ? bu : au, pv = i ? bv : av, qu = clamp(pu, -L, L), qv = clamp(pv, -W, W), eu = qu - pu, ev = qv - pv, d = Math.hypot(eu, ev);
      if (d < lim && d > 1e-6 && !(this.smooth && this.passes(o, i, b, qu, qv, eu / d, ev / d, pu, pv))) put(pu, pv, eu / d, ev / d, d - CORNER, true);
    }
  }
  /** is this end of a wall no obstacle of its own? Where another piece goes on, only the directions between the two faces belong to the corner; everything else is the business of the pieces themselves. A free end ahead of a bumper corner counts only if the bumper really gets there in this step */
  passes(o, end, b, qu, qv, mu, mv, pu, pv) {
    const x = end ? o.bx : o.ax, z = end ? o.bz : o.az, ox = end ? o.ax : o.bx, oz = end ? o.az : o.bz, back = -1e-3 * Math.hypot(ox - x, oz - z); let on = false; const nx = mu * b.fx - mv * b.fz, nz = mu * b.fz + mv * b.fx;
    for (const q of this.near) {
      if (q === o || q.t !== 0 || q.off) continue; const a = Math.abs(q.ax - x) + Math.abs(q.az - z) < 0.06, e = !a && Math.abs(q.bx - x) + Math.abs(q.bz - z) < 0.06; if (!a && !e) continue; on = true;
      // the normal belongs to the corner if it leans away from both pieces
      const rx = (a ? q.bx : q.ax) - x, rz = (a ? q.bz : q.az) - z; if ((ox - x) * nx + (oz - z) * nz > back || rx * nx + rz * nz > -1e-3 * Math.hypot(rx, rz)) return true;
    } if (on) return false;
    if (Math.abs(mu) < 1e-6 || Math.abs(mv) < 1e-6) return false; const wu = -(this.dx * b.fx + this.dz * b.fz), wv = -(this.dx * -b.fz + this.dz * b.fx), l = wu * wu + wv * wv; if (l < 1e-9) return false;
    const s = clamp(-((pu - qu) * wu + (pv - qv) * wv) / l, 0, 1), eu = pu + wu * s - qu, ev = pv + wv * s - qv; return Math.hypot(eu, ev) > this.corner - 0.002;
  }
  circle(o, b, reach) {
    const CORNER = this.corner;
    const rx = -b.fz, rz = b.fx, L = b.hl - CORNER, W = b.hw - CORNER, x = o.x - b.x, z = o.z - b.z, u = x * b.fx + z * b.fz, v = x * rx + z * rz;
    const qu = clamp(u, -L, L), qv = clamp(v, -W, W); let eu = qu - u, ev = qv - v, d = Math.hypot(eu, ev), gap;
    if (d > CORNER + o.r + reach) return;
    if (d > 1e-6) { eu /= d; ev /= d; gap = d - CORNER - o.r; }
    else { const l = L - Math.abs(u), w = W - Math.abs(v); if (l < w) { eu = -Math.sign(u) || 1; ev = 0; gap = -l - CORNER - o.r; } else { eu = 0; ev = -Math.sign(v) || 1; gap = -w - CORNER - o.r; } }
    const pu = u + eu * o.r, pv = v + ev * o.r;
    this.add(b.x + pu * b.fx + pv * rx, b.z + pu * b.fz + pv * rz, eu * b.fx + ev * rx, eu * b.fz + ev * rz, gap, o, true);
  }
}
