// Flying in free roam. The car is hidden, and the helicopter takes its place in ctx.mods.vehicle.state: map, sound, display, streaming of the region and the other players follow it as they follow the car.
// Easy to fly on purpose: let go of everything and it hovers. Walls, roofs, bridges, hills and the sea are solid, a hit pushes it back and breaks nothing.
// Loaded by vehicle.fly() (physics.js) when somebody chooses it. vehicle.reset() always ends the flight, so every race, job and "move the car" gets the car.
import * as THREE from 'three';
import { makeHeli, lampsOf } from './heli_model.js'; import { EYE } from './heli_view.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, r) => 1 - Math.exp(-dt * r), DEG = Math.PI / 180;
/** m/s: forwards, backwards, sideways, up, down. acc = m/s² at most; top = metres above the ground */
export const FLY = { ahead: 56, back: 14, side: 18, up: 11, down: 10, acc: 9, brake: 11, yaw: 1.35, top: 320, start: 5 };
const R = 1.75 /* what may not touch a wall */, HIGH = 2.9, LOW = 0.25, REACH = 72;
const SOLID = /building|wall|quay|rail|fence|pole|tree|lamp|mast|barrier|rock/;

export function createFlight(ctx, state) {
  const { ground } = ctx, TOP = ctx.quality.phone ? 150 : FLY.top /* phones load less of the region: from higher up its end shows */, H = makeHeli(ctx), g = H.group, list = [], tmp = {}, me = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, w: 0, pitch: 0, roll: 0 }, E = new THREE.Euler(0, 0, 0, 'YXZ'); let clock = 0, hitT = 0, edgeT = 0, landed = false, deskT = 0, kx = 0, kz = 0;
  g.visible = false; ctx.scene.add(g); ctx.warm?.add?.(g); 
  const paint = () => H.paint.color.copy(ctx.mods.car?.materials?.paint?.color ?? H.paint.color); // the player's own colour, as chosen in the garage

  // ---------------------------------------------------------------- what is solid
  /** top of the house below or beside x, z, or null. Houses are known by their walls alone: whoever stands inside crosses them an odd number of times on the way out. Two of three directions have to agree, so an open gate does not matter */
  function roof(x, z) {
    const C = ctx.colliders; if (!C) return null; C.query(x, z, REACH, -1e9, 1e9, list); let votes = 0, top = -1e9;
    for (const [ux, uz] of [[1, 0.013], [-0.017, 1], [-1, -0.011]]) {
      let n = 0, near = 1e9, y = 0; for (const o of list) { if (o.t !== 0 || o.kind !== 'building' || o.y1 - o.y0 < 2) continue; const ex = o.bx - o.ax, ez = o.bz - o.az, d = ux * ez - uz * ex; if (Math.abs(d) < 1e-9) continue; const px = o.ax - x, pz = o.az - z, s = (px * ez - pz * ex) / d, u = (px * uz - pz * ux) / d; if (s <= 0 || u < 0 || u >= 1) continue; n++; if (s < near) { near = s; y = o.y1; } }
      if (n & 1) { votes++; top = Math.max(top, y); }
    }
    return votes > 1 ? top : null;
  }
  /** the floor under x, z for somebody at height y */
  function floor(x, z, y) {
    ground.sample(x, z, y + 1, tmp); const land = ground.heightAt(x, z), water = tmp.water || ground.isWater(x, z) && tmp.y <= land + 0.3; let f = Math.max(tmp.y, water ? 0 : land); if (water) f = Math.max(f, 0) + 0.9; /* over the sea it stays just above the waves */
    const r = roof(x, z); if (r !== null && y > r - 1.2) f = Math.max(f, r + 0.15); return { y: f, water };
  }
  /** a bridge or a gallery overhead: how high somebody at y can go */
  function lid(x, z, y) { ground.sample(x, z, y + 9, tmp); return tmp.y > y + 1.2 && tmp.y > ground.heightAt(x, z) + 2 ? tmp.y - 1.3 - HIGH : 1e9; }
  function walls() {
    const C = ctx.colliders; if (!C) return; let nx = 0, nz = 0, hard = 0; C.query(me.x, me.z, R + 0.2, me.y + LOW, me.y + HIGH, list);
    for (const o of list) {
      if (o.kind && !SOLID.test(o.kind) && o.y1 - me.y < 1) continue; let px, pz, r = R;
      if (o.t !== 0) { px = o.x; pz = o.z; r += Math.min(o.r, 1) - 0.5; } else { const ex = o.bx - o.ax, ez = o.bz - o.az, k = clamp(((me.x - o.ax) * ex + (me.z - o.az) * ez) / (ex * ex + ez * ez || 1)); px = o.ax + ex * k; pz = o.az + ez * k; }
      let dx = me.x - px, dz = me.z - pz; const d = Math.hypot(dx, dz); if (d >= r || d < 1e-5) continue; dx /= d; dz /= d; me.x += dx * (r - d); me.z += dz * (r - d); const v = me.vx * dx + me.vz * dz; if (v < 0) { me.vx -= dx * v * 1.25; me.vz -= dz * v * 1.25; if (-v > hard) { hard = -v; nx = dx; nz = dz; } }
    }
    if (hard > 2.5 && hitT <= 0) { hitT = 0.35; ctx.events.emit('impact', { speed: Math.min(hard * 0.5, 8), x: me.x - nx * R, y: me.y + 1.2, z: me.z - nz * R, nx, nz, kind: 'building', air: true }); }
  }

  // ---------------------------------------------------------------- flying
  const inp = { ahead: 0, side: 0, up: 0, yaw: 0 };
  function step(h) {
    const s = Math.sin(me.yaw), c = Math.cos(me.yaw), vf = me.vx * s - me.vz * c, vr = me.vx * c + me.vz * s, fast = clamp(Math.abs(vf) / FLY.ahead);
    me.w += (inp.yaw * FLY.yaw * (1 - 0.45 * fast) - me.w) * ease(h, 4.5); if (landed) me.w *= 1 - ease(h, 6); me.yaw = wrap(me.yaw + me.w * h);
    // the wish in the direction of the nose, reached with a limited pull: it leans into it and swings out
    let wf = inp.ahead > 0 ? inp.ahead * FLY.ahead : inp.ahead * FLY.back, wr = inp.side * FLY.side, wy = inp.up > 0 ? inp.up * FLY.up : inp.up * FLY.down; if (landed && wy <= 0) wf = wr = 0;
    let af = (wf - vf) * 0.75, ar = (wr - vr) * 1.1; const most = Math.abs(wf) < Math.abs(vf) || wf * vf < 0 ? FLY.brake : FLY.acc, l = Math.hypot(af, ar); if (l > most) { af *= most / l; ar *= most / l; } if (landed && wy <= 0) { af = clamp(-vf * 6, -25, 25); ar = clamp(-vr * 6, -25, 25); }
    const s2 = Math.sin(me.yaw), c2 = Math.cos(me.yaw), nf = vf + af * h, nr = vr + ar * h; me.vx = nf * s2 + nr * c2; me.vz = -nf * c2 + nr * s2; me.vy += (wy - me.vy) * ease(h, 2.2);
    // hills in front, and the mouth of a tunnel, are met like a wall
    const x = me.x + me.vx * h, z = me.z + me.vz * h; if (ground.heightAt(x, z) > me.y + 1.4 && !ground.isWater(x, z)) { const v = Math.hypot(me.vx, me.vz); me.vx *= -0.2; me.vz *= -0.2; me.vy = Math.max(me.vy, 2); if (v > 4 && hitT <= 0) { hitT = 0.35; ctx.events.emit('impact', { speed: Math.min(v * 0.4, 8), x, y: me.y + 1, z, nx: 0, nz: 0, kind: 'wall', air: true }); } }
    else if (!ground.inBounds(x, z, 30)) { me.vx *= 0.2; me.vz *= 0.2; if (ground.inBounds(me.x, me.z, 30) === false) { const m = ground.region?.bounds ?? ground.meta, cx = (m.x0 + m.x1) / 2 - me.x, cz = (m.z0 + m.z1) / 2 - me.z, d = Math.hypot(cx, cz) || 1; me.x += cx / d * 8 * h; me.z += cz / d * 8 * h; } if (edgeT <= 0) { edgeT = 12; state.edge = true; } }
    else { me.x = x; me.z = z; }
    walls();
    const f = floor(me.x, me.z, me.y), top = ground.heightAt(me.x, me.z) + TOP; let y = me.y + me.vy * h; if (me.vy > 0) y = Math.min(y, Math.max(me.y, lid(me.x, me.z, me.y))); if (y > top) { me.vy = Math.min(me.vy, 0); y = Math.max(me.y - 4 * h, top); }
    if (y <= f.y) { if (me.vy < -3.5 && hitT <= 0) { hitT = 0.35; ctx.events.emit('impact', { speed: Math.min(-me.vy * 0.35, 6), x: me.x, y: f.y, z: me.z, nx: 0, nz: 0, kind: 'ground', air: true }); } y = Math.min(f.y, me.y + Math.max(20, Math.hypot(me.vx, me.vz)) * h); if (me.vy < 0) me.vy = 0; landed = !f.water && inp.up <= 0; } else landed = false; me.y = y; me.alt = Math.max(0, y - f.y);
    // how it lies in the air: nose down to go ahead, into the bend with the turn, level on the ground
    const pitch = landed ? 0 : clamp(-0.17 * nf / FLY.ahead - af * 0.020, -0.42, 0.36), roll = landed ? 0 : clamp(ar * 0.030 + nr * 0.006 + me.w * nf * 0.013, -0.62, 0.62); me.pitch += (pitch - me.pitch) * ease(h, landed ? 7 : 2.8); me.roll += (roll - me.roll) * ease(h, landed ? 7 : 3.2); kx = af; kz = ar; hitT -= h; edgeT -= h;
  }
  /** writes the flight into the state that everybody reads. Same signs as for the car: right is positive */
  function publish(dt) {
    const calm = ctx.settings.reducedMotion === true || landed ? 0 : 1, b = clamp(1 - Math.hypot(me.vx, me.vz) / 20) * calm; state.pos.set(me.x, me.y + b * 0.05 * Math.sin(clock * 1.3), me.z); E.set(me.pitch + b * 0.008 * Math.sin(clock * 1.7), -me.yaw, -me.roll + b * 0.010 * Math.sin(clock * 1.1 + 1)); state.quat.setFromEuler(E); state.vel.set(me.vx, me.vy, me.vz);
    const v = me.vx * Math.sin(me.yaw) - me.vz * Math.cos(me.yaw), flat = Math.hypot(me.vx, me.vz); state.speed = flat < 0.05 ? 0 : v < -0.5 ? -flat : flat; state.heading = (me.yaw / DEG + 360) % 360; state.yawRate = me.w; state.alt = me.alt; state.climb = me.vy; state.landed = landed; state.load = clamp(0.55 + 0.35 * inp.up + 0.20 * Math.abs(v) / FLY.ahead + 0.02 * Math.hypot(kx, kz), 0.25, 1);
  }
  const still = () => { Object.assign(state, { gear: 0, rpm: 0, throttle: 0, brake: 0, steer: 0, steerAngle: 0, handbrake: 0, clutch: 1, engineTorque: 0, gLat: 0, gLon: 0, boost: 0, boosting: false, boostMeter: null, drifting: false, driftAngle: 0, driftTime: 0, scrape: 0, abs: false, tc: false, airborne: true, inWater: false, onDeck: false, hold: false, surface: 'road', indicators: 0, gripF: undefined, gripR: undefined }); for (const w of state.wheels) { w.contact = false; w.slip = w.load = w.comp = w.steer = 0; } };

  const api = {
    on: false, group: g, me, EYE, get landed() { return landed; },
    /** may somebody take off here? In a tunnel, under a bridge or in a gallery there is no room */
    room() { const p = state.pos, y = p.y; if (ground.heightAt(p.x, p.z) > y + 2) return false; ground.sample(p.x, p.z, y + 12, tmp); return tmp.y < y + 2; },
    enter() {
      if (api.on) return; const p = state.pos; Object.assign(me, { x: p.x, y: p.y + FLY.start, z: p.z, yaw: state.heading * DEG, vx: 0, vy: 0, vz: 0, w: 0, pitch: 0, roll: 0, alt: FLY.start }); landed = false; hitT = edgeT = 0; clock = 0; paint(); still(); state.flying = api.on = true; publish(0); g.visible = true; ctx.mods.car?.hide?.(true); g.position.copy(state.pos); g.quaternion.copy(state.quat);
      const C = ctx.mods.cameras; if (/hood|wheel/.test(C?.mode ?? '')) C.set('chase'); C?.snap?.(); ctx.events.emit('vehicle', { kind: 'heli' });
    },
    leave() { if (!api.on) return; api.on = state.flying = false; g.visible = false; state.climb = state.alt = 0; ctx.mods.car?.hide?.(false); ctx.mods.cameras?.snap?.(); ctx.events.emit('vehicle', { kind: 'car' }); },
    update(dt) {
      const I = ctx.mods.input?.state ?? {}; for (const [k, v] of [['ahead', I.ahead], ['side', I.side], ['up', I.up], ['yaw', I.yaw]]) inp[k] = clamp(+v || 0, -1, 1); still(); clock += dt; let left = Math.min(dt, 0.1); while (left > 1e-6) { const h = Math.min(left, 1 / 90); step(h); left -= h; } publish(dt);
    },
    /** drawing: also while the game is paused, in photo mode */
    draw(dt, inside) {
      g.position.copy(state.pos); g.quaternion.copy(state.quat); H.pilot.visible = !inside; H.spin(dt); lampsOf(ctx, clock); if (inside && (deskT -= dt) <= 0) { deskT = 0.12; const mph = ctx.settings.units === 'mph'; H.desk.draw(Math.abs(state.speed) * (mph ? 2.237 : 3.6), mph ? 'mph' : 'km/h', state.alt, me.vy, state.heading, me.pitch, me.roll); }
    },
  };
  return api;
}
