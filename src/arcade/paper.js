// Strips of paper beside the run-out after a very good run: gold, Nevia beaten or a new best time (docs/ARCADE.md, "Dressing rules").
// Not solid, outside the painted edge from the first to the last moment, gone 3 s after the flag. One instanced mesh with the material of the rest of the dressing, hidden the rest of the time:
// so nothing has to be compiled at the flag. Every strip follows a formula of the time; there is no state to simulate.
import * as THREE from 'three';

export const TIME = 3, COUNT = { low: 90, medium: 200, high: 340, ultra: 460 };
const PLACES = { low: 6, medium: 8, high: 12, ultra: 14 }, SIZE = { low: 1.35, medium: 1.15 }; // few places with a real burst each: a few strips everywhere are not seen from a moving car
const RAIN = 0.4, UP = 0.6, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), A = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3(), O = new THREE.Vector3();

export class Paper {
  constructor(D, quality) {
    this.max = COUNT[quality] ?? COUNT.high; this.places = PLACES[quality] ?? PLACES.high; this.size = SIZE[quality] ?? 1; this.n = 0; this.t = -1; this.L = [];
    const m = this.mesh = new THREE.InstancedMesh(D.models.paper, D.mat.kit, this.max); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.name = 'arcade:paper'; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false;
  }
  /** spots: [{ x, y, z, ox, oz = away from the road, fx, fz = along it, d = metres behind the flag, roof }], speed of the car in m/s, rain 0..1 */
  fire(spots, speed, rain = 0) {
    this.stop(); const wet = rain > 0.25, lead = clamp(speed * 0.75, 16, 55), first = Math.max(14, speed * 0.4), late = Math.min(0.4, 7 / Math.max(9, speed)), go = spots.map(p => ({ p, t: clamp((p.d - lead) / Math.max(9, speed * 0.9), 0, 9) })).filter(q => q.t < 1.25).sort((a, b) => (a.p.d < first) - (b.p.d < first) || (a.p.d < first ? b.p.d - a.p.d : a.p.d - b.p.d)).slice(0, this.places); if (!go.length) return 0; // about 0.8 s before the car gets there, so that the strips are in the air in front of it at any speed; places it has passed by then only if there are no others
    const n = this.n = Math.round(Math.min(this.max, go.length * 45) * (wet ? RAIN : 1)) /* narrow streets have few places: no heap on one spot */, C = this.mesh.instanceColor, R = Math.random; this.L.length = 0;
    for (let i = 0; i < n; i++) {
      const { p, t } = go[i % go.length], k = 2.6, down = wet ? 3.4 + 1.6 * R() : 1.2 + 0.9 * R(), up = (6.5 + 8.5 * R()) * (wet ? 0.72 : 1) * (p.roof ? 0.5 : 1), out = 0.3 + 1.5 * R(), W = (p.wide ?? 0.85) - 0.1, lie = 0.35 * W * (2 * R() - 1), along = 0.65 * W * k * (2 * R() - 1);
      this.L.push({ p, t: t + late * R(), lie, k, down, up, out, along, a: R() * 6.28, b: R() * 6.28, w: (wet ? 3 : 7) + 6 * R(), v: (wet ? 1 : 2.5) + 3 * R(), s: (1.3 + 0.6 * R()) * this.size, f: wet ? 0.02 : 0.09, i: 0.1 * R() });
      C.setXYZ(i, 0, [0, 0, 2, 2, 1, 3][Math.floor(R() * 6)], R()); // main, paper white, second colour, deep or red: read from the prints of the look
    }
    C.needsUpdate = true; this.t = 0; this.mesh.count = n; this.mesh.visible = true; this.update(0); return n;
  }
  stop() { this.t = -1; this.mesh.visible = false; this.mesh.count = 0; }
  /** where strip q is at time T: [away from the road, height, along it] */
  static at(q, T) { const t = T - q.t, e = (1 - Math.exp(-q.k * t)) / q.k; return [q.i + q.out * e + q.f * (1 + Math.sin(q.a + t * 5)), Math.max(0.02, 0.3 + (q.up + q.down) * e - q.down * t), q.lie + q.along * e + q.f * Math.sin(q.b + t * 4)]; }
  update(dt) {
    if (this.t < 0) return; const T = this.t += dt; if (T >= TIME) return this.stop(); const B = this.mesh.instanceMatrix.array, end = clamp((TIME - T) / 0.45, 0, 1);
    for (let i = 0; i < this.n; i++) {
      const q = this.L[i], p = q.p, t = T - q.t; if (t <= 0) { B.fill(0, i * 16, i * 16 + 16); B[i * 16 + 15] = 1; B[i * 16 + 13] = p.y - 9; continue; }
      const [o, h, l] = Paper.at(q, T), lies = h <= 0.021, w = lies ? 0 : t, r = q.s * end * Math.min(1, t * 9);
      Q.setFromAxisAngle(A.set(Math.sin(q.a), lies ? 3 : 0.35, Math.cos(q.a)).normalize(), q.b + w * q.w); P.set(p.x + p.ox * o + p.fx * l, p.y + h, p.z + p.oz * o + p.fz * l);
      M.compose(P, Q, S.set(r, r, r)); O.set(0, -UP * r, 0).applyQuaternion(Q); M.elements[12] += O.x; M.elements[13] += O.y; M.elements[14] += O.z; M.toArray(B, i * 16);
    }
    this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, this.n * 16); this.mesh.instanceMatrix.needsUpdate = true;
  }
}
