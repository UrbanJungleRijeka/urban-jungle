// What the hands have to do at the end (or in the middle) of a job. Each task belongs to one job, so the jobs drive differently, not only read differently.
//   dock  back into a bay at the stage door, nose out          hill  stop on the steepest bit, pull away without rolling back
//   yard  a slalom of cones, four gates                         lane  a gap between concrete blocks, 24 m long
//   kerb  stop along the kerb, close and straight
// yard, lane and kerb bend the driving line (route.p), so the ribbon on the road, the minimap and the test driver follow it by themselves.
import * as THREE from 'three';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), D2R = Math.PI / 180, wrap = a => ((a + 540) % 360) - 180, FREE = new Set(['sidewalk', 'paved', 'parking', 'pedestrian', 'road']);
export const GATE = 2.9, LANE = 2.55, MAXC = 12, MAXB = 40;

export class Tasks {
  constructor(ctx, game) { this.ctx = ctx; this.game = game; this.solid = []; this.q = []; this._meshes(); this.clear(); }
  _meshes() {
    const paint = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color(); for (let i = 0; i < p.count; i++) { k.set(f(p.getX(i), p.getY(i), p.getZ(i))); c.set([k.r, k.g, k.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
    const V = (x, y) => new THREE.Vector2(x, y), cone = paint(new THREE.LatheGeometry([V(0.001, 0), V(0.21, 0), V(0.21, 0.035), V(0.15, 0.04), V(0.115, 0.26), V(0.113, 0.262), V(0.08, 0.46), V(0.078, 0.462), V(0.035, 0.7), V(0.001, 0.71)], 18), (x, y) => y > 0.262 && y < 0.461 ? '#f2efe6' : y < 0.036 ? '#1c1d1f' : '#e2541c');
    // concrete safety block: wide foot, slanted sides
    const s = new THREE.Shape(); s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 0.08); s.lineTo(0.13, 0.32); s.lineTo(0.09, 0.8); s.lineTo(-0.09, 0.8); s.lineTo(-0.13, 0.32); s.lineTo(-0.3, 0.08); s.closePath(); const b = new THREE.ExtrudeGeometry(s, { depth: 1.96, bevelEnabled: false }); b.translate(0, 0, -0.98); const block = paint(b, (x, y, z) => y > 0.79 ? '#cfc9bb' : '#a9a498');
    this.cones = new THREE.InstancedMesh(cone, mat, MAXC); this.blocks = new THREE.InstancedMesh(block, mat, MAXB); this.group = new THREE.Group(); this.group.name = 'tasks'; for (const m of [this.cones, this.blocks]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.group.add(m); } this.ctx.scene.add(this.group);
  }
  clear() { for (const o of this.solid) o.off = true; this.solid.length = 0; this.cones.count = this.blocks.count = 0; this.gates = this.gap = this.knots = this.kind = null; if (this.game.rules) this.game.rules.yard = null; }
  _set(mesh, i, x, y, z, yaw, roll = 0) { const m = this._m ??= new THREE.Matrix4(), q = this._e ??= new THREE.Quaternion(), e = this._u ??= new THREE.Euler(); q.setFromEuler(e.set(roll, yaw, 0, 'YXZ')); m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)); mesh.setMatrixAt(i, m); mesh.instanceMatrix.needsUpdate = true; }

  /** route point and heading `back` metres before the end */
  _at(r, back) { const d = clamp(r.length - back, 0, r.length), i = Math.min(r.n - 2, d / r.step | 0), f = d / r.step - i, p = r.p, L = k => p[i * 3 + k] + (p[i * 3 + 3 + k] - p[i * 3 + k]) * f, a = Math.max(0, i - 1), b = Math.min(r.n - 1, i + 2), dx = p[b * 3] - p[a * 3], dz = p[b * 3 + 2] - p[a * 3 + 2]; return { x: L(0), y: L(1), z: L(2), h: (Math.atan2(dx, -dz) / D2R + 360) % 360, cx: r.c[i * 3], cz: r.c[i * 3 + 2] }; }
  /** bends the last part of a driving line; knots = [{back, off}] sorted by back, off = metres to the right */
  warp(r, knots) { for (let i = 1; i < r.n; i++) { const back = r.length - i * r.step; if (back > knots[knots.length - 1].back) continue; let k = 0; while (k < knots.length - 1 && knots[k + 1].back < back) k++; const a = knots[k], b = knots[k + 1] ?? a, u = b === a || back < a.back ? 0 : (back - a.back) / (b.back - a.back), s = u * u * (3 - 2 * u), off = a.off + (b.off - a.off) * s; if (!off) continue; const h = (r._h ??= [])[i] ??= this._at(r, back).h; r.p[i * 3] += Math.cos(h * D2R) * off; r.p[i * 3 + 2] += Math.sin(h * D2R) * off; } }

  /** called when the stage with the task begins; r = the fresh route to it. May move the stage. */
  build(kind, m, s, r) {
    this.clear(); this.kind = kind; const G = this.ctx.ground, C = this.ctx.colliders, nav = this.game.nav, room = p => nav.colliders ? nav.room(p.x, p.y, p.z, p.h, p.cx, p.cz, 1.4) : [-2, 2]; if (!r || r.length < 60) return false;
    if (kind === 'yard') {
      const knots = [{ back: 0, off: 0 }, { back: 6, off: 0 }]; this.gates = []; let n = 0; for (let i = 0; i < 4; i++) { const back = 15 + i * 10.5, p = this._at(r, back), [lo, hi] = room(p), off = clamp((i % 2 ? 1 : -1) * 0.95, Math.min(0, lo), Math.max(0, hi)), a = p.h * D2R, rx = Math.cos(a), rz = Math.sin(a), g = { x: p.x + rx * off, z: p.z + rz * off, h: p.h, y: p.y, done: false, hit: 0 }; knots.push({ back, off });
        for (const q of [-1, 1]) { const x = g.x + rx * q * GATE / 2, z = g.z + rz * q * GATE / 2, y = this.game.markers.y(x, z, p.y + 1), k = n++; this._set(this.cones, k, x, y, z, 0); const o = C.addCircle(x, z, 0.13, y - 0.3, y + 0.7, 'cone', { breakable: true, mass: 3, onHit: (c, v) => this._fallen(k, g, x, y, z, v) }); this.solid.push(o); } this.gates.push(g); }
      this.cones.count = n; knots.push({ back: 60, off: 0 }); this.knots = knots;
    } else if (kind === 'lane') {
      const p0 = this._at(r, 20), [lo, hi] = room(p0), off = clamp(0, lo + 0.45, Math.max(lo + 0.45, hi - 0.45)); let n = 0; for (let back = 9; back < 33; back += 2.02) { const p = this._at(r, back), a = p.h * D2R; for (const q of [-1, 1]) { const w = off + q * (LANE / 2 + 0.3), x = p.x + Math.cos(a) * w, z = p.z + Math.sin(a) * w; this._set(this.blocks, n++, x, this.game.markers.y(x, z, p.y + 1) - 0.01, z, -a); } }
      for (const q of [-1, 1]) { let last = null; for (let back = 8; back <= 33.4; back += 6.3) { const p = this._at(r, back), a = p.h * D2R, w = off + q * LANE / 2, c = [p.x + Math.cos(a) * w, p.z + Math.sin(a) * w, p.y]; if (last) this.solid.push(C.addSegment(last[0], last[1], c[0], c[1], Math.min(last[2], c[2]) - 0.4, Math.max(last[2], c[2]) + 0.7, 'rail')); last = c; } }
      this.blocks.count = n; this.gap = { from: 34, to: 7, clean: true, in: false }; this.knots = [{ back: 0, off: 0 }, { back: 7, off }, { back: 36, off }, { back: 52, off: 0 }];
    } else if (kind === 'kerb') {
      const e = nav.edges[s.id], p = this._at(r, 0), lane = nav.laneOffset(s.id), hi = room(p)[1], off = clamp(e.w / 2 - 0.87 - 0.28 - lane, 0, Math.max(0, hi + 0.35)), a = s.heading * D2R; s.x += Math.cos(a) * off; s.z += Math.sin(a) * off; s.kerb = true; s.off = off; this.knots = [{ back: 0, off }, { back: 3, off }, { back: 20, off: 0 }];
    } else if (kind === 'dock') {
      const b = this._bay(r); if (!b) { console.warn('[tasks] no room for a bay at', m.id); return false; } Object.assign(s, b, { type: 'dock' }); this.game.rules.yard = { x: b.x, z: b.z, r: 13 }; this.knots = null;
    } else return false;
    if (this.knots && kind !== 'dock') this.warp(r, this.knots); return true;
  }
  /** room for a delivery bay square to the road, on its right (or on either side of a one-way street), in the last 90 m of the route */
  _bay(r) {
    const G = this.ctx.ground, C = this.ctx.colliders, nav = this.game.nav; let best = null; for (let back = 4; back < 90; back += 1.5) {
      const p = this._at(r, back), hop = r.hops.find(h => r.length - back >= h.start && r.length - back <= h.end); if (!hop) continue; const e = nav.edges[hop.id]; if (e.layer || e.len < 14) continue; const q1 = this._at(r, back - 9), q0 = this._at(r, back + 12); if (Math.abs(wrap(q1.h - p.h)) > 9 || Math.abs(wrap(q0.h - p.h)) > 12 || Math.abs(this._at(r, back - 6).y - this._at(r, back + 6).y) > 0.75 || back < 11 && !this._clear(q1.x, q1.z, q1.h, q1.y, 1.2)) continue;
      for (const side of e.one ? [1, -1] : [1]) {
        const a = p.h * D2R, ux = Math.sin(a), uz = -Math.cos(a), nx = Math.cos(a) * side, nz = Math.sin(a) * side; for (const deep of [5.2, 5.8, 6.5, 7.2]) { const edge = (e.w / 2 - Math.abs(nav.laneOffset(hop.id))) + 2.8, D = Math.max(deep, edge); if (D > 8.2) continue; const x = p.x + nx * D, z = p.z + nz * D, y = G.heightAt(x, z), h = (Math.atan2(-nx, nz) / D2R + 360) % 360; let ok = true;
          for (const i of [-1, 0, 1]) for (const j of [-1.15, 0, 1.15]) { const X = x + nx * i * 2.6 + ux * j, Z = z + nz * i * 2.6 + uz * j; if (!FREE.has(G.surfaceAt(X, Z)) || Math.abs(G.heightAt(X, Z) - y) > 0.4) ok = false; } if (!ok || !this._clear(x, z, h, y, 0.42)) continue;
          for (let k = 0; k <= 6 && ok; k++) { const t = k / 6 * Math.PI / 2, R = 4.4, X = p.x + ux * (R - R * Math.sin(t)) + nx * R * (1 - Math.cos(t)), Z = p.z + uz * (R - R * Math.sin(t)) + nz * R * (1 - Math.cos(t)); if (C.query(X, Z, 1.25, y + 0.25, y + 1.4, this.q).some(o => this._d(o, X, Z) < 1.2)) ok = false; } if (!ok) continue; // the arc the car backs along
          const sc = back * 0.02 + (D - 5) * 0.2; if (!best || sc < best.sc) best = { sc, x, z, y, heading: h, w: 2.7, l: 5.6, id: hop.id, s: hop.s0 + (hop.fwd ? 1 : -1) * (r.length - back - hop.start), fwd: hop.fwd, mouth: { x: p.x, z: p.z, h: p.h }, side }; break; }
      }
    } return best;
  }
  _d(o, x, z) { if (o.t) return Math.hypot(o.x - x, o.z - z) - o.r; const ex = o.bx - o.ax, ez = o.bz - o.az, t = clamp(((x - o.ax) * ex + (z - o.az) * ez) / (ex * ex + ez * ez || 1), 0, 1); return Math.hypot(o.ax + ex * t - x, o.az + ez * t - z); }
  /** car-sized rectangle with a margin free of colliders */
  _clear(x, z, h, y, m) { const a = h * D2R, fx = Math.sin(a), fz = -Math.cos(a); for (const o of this.ctx.colliders.query(x, z, 4.2, y + 0.2, y + 1.5, this.q)) for (const k of [-1.6, -0.8, 0, 0.8, 1.6]) if (this._d(o, x + fx * k, z + fz * k) < 0.87 + m) return false; return true; }
  _fallen(k, g, x, y, z, v) { g.hit++; const a = Math.random() * 6.28, d = 0.3 + Math.min(1.6, v * 0.12); this._set(this.cones, k, x + Math.sin(a) * d, y + 0.12, z + Math.cos(a) * d, a, Math.PI / 2); this.game.onCone(); }

  update(v) {
    if (this.gates) { for (const g of this.gates) { if (g.done) continue; const a = g.h * D2R, dx = v.pos.x - g.x, dz = v.pos.z - g.z, al = dx * Math.sin(a) - dz * Math.cos(a), la = dx * Math.cos(a) + dz * Math.sin(a); if (al > 2.2 && al < 7) { g.done = true; if (!g.hit && Math.abs(la) < GATE / 2 - 0.4) this.game.style.hit('gate', 45, 0); else this.game.missed = (this.game.missed ?? 0) + 1; } } }
    if (this.kind === 'lane' && this.gap && this.game.route) { const L = this.game.route.left; if (L < this.gap.from && L > this.gap.to) { this.gap.in = true; if (this.game.time - (this.game._hitT ?? -9) < 0.2) this.gap.clean = false; } else if (this.gap.in && L <= this.gap.to) { if (this.gap.clean) this.game.style.hit('lane', 90, 5); this.gap = null; } }
  }
}
