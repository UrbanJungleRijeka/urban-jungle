// Photo tasks: a sight, a light or weather, a frame. Checked with the camera itself and the baked building outlines (line of sight).
import * as THREE from 'three';
// h = height of the point that has to be in the frame, above the ground there; near/far in metres; hour window; w = weather; car = your car must be in the picture
export const PHOTOS = [
  { id: 'toranj', lm: 'toranj', h: 16, r: [15, 160], hours: [17, 19.75] }, { id: 'hnk', lm: 'hnk', h: 10, r: [18, 160], hours: [20.5, 24] }, { id: 'gradina', lm: 'gradina', h: 10, r: [25, 900], hours: [16.5, 19.75] }, { id: 'guvernerova', lm: 'guvernerova', h: 12, r: [20, 160], car: 1 }, { id: 'kapucini', lm: 'kapucini', h: 14, r: [20, 220], w: 'kiša' },
  { id: 'jadran', lm: 'jadran', h: 14, r: [20, 260], hours: [5, 8.75] }, { id: 'molo', lm: 'molo', h: 2, r: [10, 700], hours: [17, 20.25], car: 1 }, { id: 'neboder', lm: 'neboder', h: 40, r: [40, 420], w: 'bura' }, { id: 'ribarnica', lm: 'ribarnica', h: 8, r: [12, 120], hours: [6, 11] }, { id: 'susak', lm: 'susak', h: 30, r: [40, 500], hours: [20, 24], car: 1 },
];
const V = new THREE.Vector3(), Q = new THREE.Vector3();
export class PhotoTasks {
  constructor(ctx, game) { this.ctx = ctx; this.game = game; }
  point(task) { const l = this.game.landmarks.find(q => q.id === task.lm); if (!l) return null; const b = this._building(l.x, l.z), y = b ? Math.min(task.h, Math.max(3, b.h * 0.8)) + b.y1 : this.ctx.ground.heightAt(l.x, l.z) + task.h; return { x: l.x, y, z: l.z, b }; }
  _building(x, z) { let best = null, bd = 30; for (const b of this.ctx.city.buildings) { const c = b._c ??= (() => { let a = 0, q = 0; for (const p of b.ring) { a += p[0]; q += p[1]; } return [a / b.ring.length, q / b.ring.length]; })(), d = Math.hypot(c[0] - x, c[1] - z); if (d < bd) { bd = d; best = b; } } return best; }
  /** does a building stand between camera and point? the sight itself does not count */
  blocked(c, p) {
    const dx = p.x - c.x, dz = p.z - c.z, L = Math.hypot(dx, dz); for (const b of this.ctx.city.buildings) {
      if (b === p.b || b.minH > 2) continue; const m = b._c ??= [b.ring.reduce((s, q) => s + q[0], 0) / b.ring.length, b.ring.reduce((s, q) => s + q[1], 0) / b.ring.length], u = Math.max(0, Math.min(1, ((m[0] - c.x) * dx + (m[1] - c.z) * dz) / (L * L))); if (Math.hypot(c.x + dx * u - m[0], c.z + dz * u - m[1]) > 60) continue; const top = b.y1 + b.h;
      for (let i = 0; i < b.ring.length; i++) { const a = b.ring[i], q = b.ring[(i + 1) % b.ring.length], ex = q[0] - a[0], ez = q[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue; const t = ((a[0] - c.x) * ez - (a[1] - c.z) * ex) / den, s = ((a[0] - c.x) * dz - (a[1] - c.z) * dx) / den; if (t > 0.02 && t < 1 - 14 / Math.max(28, L) && s >= 0 && s <= 1 && c.y + (p.y - c.y) * t < top) return true; }
    } return false;
  }
  /** state of every condition for the task nearest to the middle of the frame */
  look() {
    const cam = this.ctx.camera, env = this.ctx.mods.environment, h = this.clock ?? env?.time ?? 12, w = env?.weather, P = this.game.profile.photos; cam.updateMatrixWorld(); let best = null, bs = 9;
    for (const task of PHOTOS) { const p = task._p ??= this.point(task); if (!p) continue; V.set(p.x, p.y, p.z); const d = V.distanceTo(cam.position); Q.copy(V).applyMatrix4(cam.matrixWorldInverse); if (Q.z > -1) continue; V.project(cam); const off = Math.max(Math.abs(V.x), Math.abs(V.y)); if (off > 1.05 || d > task.r[1] * 1.6) continue; const s = off + (P[task.id] ? 1 : 0) + d / 3000; if (s < bs) { bs = s; best = { task, d, off }; } }
    if (!best) return null; const { task, d, off } = best, p = task._p, c = cam.position; let car = true; if (task.car) { const v = this.ctx.mods.vehicle.state.pos; V.set(v.x, v.y + 0.7, v.z); Q.copy(V).applyMatrix4(cam.matrixWorldInverse); V.project(cam); car = Q.z < -1 && Math.abs(V.x) < 0.95 && Math.abs(V.y) < 0.95; }
    const o = { id: task.id, task, done: !!P[task.id], frame: off < 0.72, dist: d >= task.r[0] && d <= task.r[1], hour: !task.hours || (h >= task.hours[0] && h <= task.hours[1]), weather: !task.w || w === task.w || (task.w === 'kiša' && w === 'oluja'), car, clear: !this.blocked(c, p) }; o.ok = o.frame && o.dist && o.hour && o.weather && o.car && o.clear; return o;
  }
  /** called by the shutter; thumb = small jpeg data URL */
  take(thumb) { const o = this.look(); if (!o?.ok) return o; const P = this.game.profile, first = !P.photos[o.id]; P.photos[o.id] = { at: Date.now(), img: thumb ?? null }; if (first) { this.game._pay(40); P.xp += 15; } this.game.save(); return { ...o, taken: true, first }; }
}
