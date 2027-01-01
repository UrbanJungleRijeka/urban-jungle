// The camera of the helicopter. On its own, so that nobody loads the helicopter just for driving.
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, r) => 1 - Math.exp(-dt * r), DEG = Math.PI / 180;
/** where the pilot's eye is: the right-hand seat, as in most helicopters */
export const EYE = [0.40, 1.60, -0.98];

/** The view while flying, called by cameras.js with its own numbers: behind it, further back, or from the right-hand seat */
export function createView(ctx, clear, floorAt) {
  const T = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), E = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), ARM = { chase: { d: 12.5, h: 3.1 }, far: { d: 23, h: 6.4 } }; let yaw = 0, first = true, pull = 1, dip = 0;
  return { snap() { first = true; pull = 1; },
    /** o: mode, look = [yaw, pitch] of the free look, back, zoom, base (lens), calm. Writes P and Q, returns { lens, near } */
    place(P, Q, dt, step, o) {
      const s = ctx.mods.vehicle.state, hd = s.heading * DEG, sp = Math.abs(s.speed), p = s.pos;
      if (o.mode === 'cockpit') { P.set(...EYE).applyQuaternion(s.quat).add(p); Q.copy(s.quat); if (o.calm) { E.setFromQuaternion(Q); E.z *= 0.4; Q.setFromEuler(E); } Q.multiply(q.setFromEuler(E.set(clamp(o.look[1], -1.2, 0.9) - 0.10, -(o.back ? Math.PI * 0.93 : clamp(o.look[0], -2.6, 2.6)), 0))); first = true; return { lens: o.base * clamp(o.zoom, 0.6, 1.25), near: 0.05 }; }
      const A = ARM[o.mode] ?? ARM.chase; if (first) { yaw = hd; dip = 0; first = false; } else if (step > 0) { yaw += wrap(hd - yaw) * ease(step, 2.6 + sp * 0.03); dip += (clamp((s.climb ?? 0) * 0.16, -1.6, 1.6) - dip) * ease(step, 2); }
      const a = yaw + (o.back ? Math.PI : o.look[0]), pt = clamp(-o.look[1], -0.45, 1.3), d = (A.d + 2.2 * clamp(sp / 56)) * o.zoom, h = 1.6 + A.h * (0.5 + 0.5 * o.zoom) - dip + Math.sin(pt) * d, hz = d * Math.cos(pt); T.set(p.x, p.y + 1.7, p.z); const x = -Math.sin(a) * hz, z = Math.cos(a) * hz, f = clear(T.x, T.y, T.z, T.x + x, p.y + h, T.z + z); pull = f < pull ? pull + (f - pull) * ease(dt, 12) : pull + (f - pull) * ease(dt, 1.6); if (f < pull - 0.15) pull = f + 0.15;
      P.set(T.x + x * pull, p.y + h + (1 - pull) * 2.2, T.z + z * pull); P.y = Math.max(P.y, floorAt(P.x, P.z, p.y, 0.6)); T.x += Math.sin(a) * 2; T.z -= Math.cos(a) * 2; T.y = p.y + 1.9 + A.h * 0.12; M.lookAt(P, T, UP); Q.setFromRotationMatrix(M); return { lens: o.base + (o.calm ? 0 : 7 * clamp((sp - 8) / 48)), near: 0.12 };
    } };
}
