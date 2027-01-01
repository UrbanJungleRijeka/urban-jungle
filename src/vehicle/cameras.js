// Cameras: cockpit, hood, chase, far, wheel, orbit ('photo' is the same free orbit, used by photo mode and the menu).
// Every camera is computed from the interpolated render pose of the car, so nothing jitters against the car at any frame rate.
// Speed: the lens opens with speed and on boost, closes a little under braking; the camera is left behind by thrust. In a drift it looks along the way the car really moves and into the bend, so the car shows its flank and the exit stays in view.
// ctx.arcade (kick, boost) is used when there is one, the vehicle state otherwise, so all of it also works in free roam.
// The realistic car (profile 'real') has a calm camera, so that its weight can be seen: the picture stays level while the body leans and dives in it, the lens opens 3 degrees at most, the camera does not fall back, and it comes round a moment after the nose. See HEAVY.
// ctx.settings read here: fov, lookSens, invertLook, lookIntoTurn, camera, reducedMotion (no shake, roll, speed zoom; hardly any head movement).
import * as THREE from 'three';
import { boostOf, slideOf } from '../world/env/speed.js';
import { createView } from './heli_view.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, ease = (dt, r) => 1 - Math.exp(-dt * r), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const CYCLE = ['cockpit', 'hood', 'chase', 'far', 'wheel'], ARM = { chase: { d: 4.75, h: 1.75, look: 0.98, pitch: 0.05 }, far: { d: 8.2, h: 3.1, look: 0.8, pitch: 0.02 } };
const BUZZ = { pedestrian: 1.7, sidewalk: 1.3, paved: 1.5, steps: 5, rail: 3.5, grass: 3.2, wild: 4.5, pitch: 1.4 }, SKIN = 0.38;   // road-texture shake per surface; radius kept free around the camera
/** realistic car. lens = degrees the view opens with speed (outside, bonnet, seat); boom, boomV = how fast the camera comes round behind the car, 1/s and more of it per m/s; lag = metres it is left behind at 1 g; level = share of the body's lean and dive on its springs that the eye does not follow (bonnet, seat): the slope of the road stays */
const HEAVY = { lens: [3, 2.5, 2], boom: 2.6, boomV: 0.07, lag: 0.08, level: [0.35, 0.5] };
const wave = (t, s) => Math.sin(t * 1.0 + s) * 0.5 + Math.sin(t * 2.17 + s * 1.7) * 0.3 + Math.sin(t * 3.71 + s * 2.9) * 0.2;

export async function create(ctx) {
  const cam = ctx.camera, S = ctx.settings, P = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), T = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'), q2 = new THREE.Quaternion(), oldP = new THREE.Vector3(), oldQ = new THREE.Quaternion(), carP = new THREE.Vector3(), v3 = new THREE.Vector3();
  const list = [], g = {}, eye = ctx.mods.vehicle?.spec?.eye ?? [-0.37, 1.17, 0.12];
  let mode = 'chase', blend = 1, fov = 62, first = true, shown = false;
  let leaving = false, reveal = 0, pan = 0;
  const opening = ctx.params?.get('showcase');
  const leaveOpening = () => {
    if (!ctx.state.showcase || leaving) return;
    leaving = true;
    document.documentElement.classList.remove('showcase');
  };
  if (opening) ctx.events.on('action', leaveOpening);
  let yaw = 0, pull = 1, hold = 0, side = 0, lift = 0, bob = 0, bobV = 0, ys = NaN, lead = 0, roll = 0, gx = 0, gy = 0, gz = 0, vx = 0, vy = 0, vz = 0, turn = 0, lookYaw = 0, lookPitch = 0, dragYaw = 0, dragPitch = 0, idle = 9, zoom = 1, trauma = 0, buzz = 0, clock = 0, boostK = 0, brakeK = 0, driftK = 0, course = NaN, bend = 0, leanX = 0, leanZ = 0;
  const orbit = { yaw: 2.5, pitch: 0.18, dist: 7, auto: 0, target: new THREE.Vector3(0, 0.75, 0), fov: 0 };
  // building outlines straight from the map: complete even where a wall has no physical collider, but open where a street runs through the house (Robna kuća on the Riva), or the camera would jump onto the roof of the car there
  let hulls = null; const outlines = () => { if (!hulls) for (const _ of trace()) void _; return hulls; }, trace = function* () { // in pieces: create() does it while the city is being built
    if (hulls || !ctx.city?.buildings || !ctx.colliders) return; const H = new ctx.colliders.constructor(); const all = ctx.city.buildings.filter(b => b.ring?.length > 2), cells = new Map(), open = new Map(), C = 32;
    for (const b of all) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of b.ring) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } for (let i = Math.floor((x0 - 8) / C); i <= Math.floor((x1 + 8) / C); i++) for (let j = Math.floor((z0 - 8) / C); j <= Math.floor((z1 + 8) / C); j++) { const k = i + ',' + j, l = cells.get(k); if (l) l.push(b); else cells.set(k, [b]); } }
    const inside = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[j][1] > z) !== (r[i][1] > z) && x < (r[i][0] - r[j][0]) * (z - r[j][1]) / (r[i][1] - r[j][1]) + r[j][0]) c = !c; return c; };
    const near = (x, z, r, d) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ex = r[i][0] - r[j][0], ez = r[i][1] - r[j][1], k = clamp(((x - r[j][0]) * ex + (z - r[j][1]) * ez) / (ex * ex + ez * ez || 1), 0, 1), dx = x - r[j][0] - ex * k, dz = z - r[j][1] - ez * k; if (dx * dx + dz * dz < d * d) return true; } return false; };
    for (const e of ctx.city.edges ?? []) { yield; if (e.layer && !e.tunnel) continue; for (let k = 1; k < e.pts.length; k++) { const p = e.pts[k - 1], q = e.pts[k], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]))); for (let s = 0; s <= n; s++) { const x = p[0] + (q[0] - p[0]) * s / n, z = p[2] + (q[2] - p[2]) * s / n; for (const b of cells.get(Math.floor(x / C) + ',' + Math.floor(z / C)) ?? []) { const hw = (e.w ?? 6) / 2, thru = inside(x, z, b.ring); if (!thru && !near(x, z, b.ring, hw)) continue; /* the street runs through, or a corner of the outline stands in the carriageway */ const l = open.get(b), o = [x, z, hw + (thru ? 1.5 : 0.8)]; if (l) l.push(o); else open.set(b, [o]); } } } }
    for (const b of all) {
      yield; const y0 = b.minH ? b.y1 + b.minH : b.y0 - 2, y1 = b.y1 + b.h + (b.roofH ?? 0) * 0.5, gaps = open.get(b); if (!gaps) { H.addRing(b.ring, y0, y1, 'building'); continue; }
      b.ring.forEach((p, i) => { const q = b.ring[(i + 1) % b.ring.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]))), at = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; for (let s = 0; s < n; s++) { const u = at(s / n), v = at((s + 1) / n), m = at((s + 0.5) / n); if (!gaps.some(o => Math.hypot(o[0] - m[0], o[1] - m[1]) < o[2])) H.addSegment(u[0], u[1], v[0], v[1], y0, y1, 'building'); } });
    }
    hulls = H;
  };

  function set(name) {
    if (name === 'photo') name = 'orbit'; if (!CYCLE.includes(name) && name !== 'orbit') return; const was = mode; if (name === mode) return; mode = name; api.mode = name;
    blend = !shown || was === 'cockpit' || name === 'cockpit' || was === 'wheel' || name === 'wheel' ? 1 : 0; oldP.copy(cam.position).sub(carP); oldQ.copy(cam.quaternion); dragYaw = dragPitch = 0; zoom = 1; pull = 1; if (was !== 'chase' && was !== 'far') first = true; ctx.events.emit('camera', { mode });
  }
  /** Share (0..1) of the way a->b that a ball of radius SKIN can travel before it touches a wall, checked at the height the line has there. */
  function sweep(C, ax, ay, az, bx, by, bz, best) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L; C.query((ax + bx) / 2, (az + bz) / 2, L / 2 + 0.8, Math.min(ay, by) - 0.2, Math.max(ay, by) + 0.2, list);
    for (const o of list) {
      let t;                                                   // metres along the line
      if (o.t !== 0) { if (o.r < 0.45) continue; const s = (o.x - ax) * ux + (o.z - az) * uz, q = Math.abs((o.x - ax) * uz - (o.z - az) * ux), R = o.r + SKIN; if (s <= 0 || q >= R) continue; t = s - Math.sqrt(R * R - q * q); }
      else {
        const ex = o.bx - o.ax, ez = o.bz - o.az, len = Math.hypot(ex, ez) || 1e-6, nx = -ez / len, nz = ex / len, h = (ax - o.ax) * nx + (az - o.az) * nz, sg = h < 0 ? -1 : 1, v = -(ux * nx + uz * nz) * sg; t = 1e9;
        if (v > 1e-4) { const s = Math.max(0, (Math.abs(h) - SKIN) / v), hit = Math.abs(h) / v, u = ((ax + ux * s - o.ax) * ex + (az + uz * s - o.az) * ez) / len, w = ((ax + ux * hit - o.ax) * ex + (az + uz * hit - o.az) * ez) / len; if ((u >= 0 && u <= len) || (w >= 0 && w <= len)) t = s; }
        for (let k = 0; k < 2; k++) { const px = (k ? o.bx : o.ax) - ax, pz = (k ? o.bz : o.az) - az, s = px * ux + pz * uz, q = Math.abs(px * uz - pz * ux); if (s > 0 && q < SKIN) t = Math.min(t, s - Math.sqrt(SKIN * SKIN - q * q)); }
      }
      if (t >= L) continue; const y = ay + (by - ay) * Math.max(0, t) / L; if (y > o.y1 + 0.25 || y < o.y0 - 0.25) continue; if (t / L < best) best = t / L;
    }
    return best;
  }
  function clear(ax, ay, az, bx, by, bz) { if (!ctx.colliders || Math.hypot(bx - ax, bz - az) < 0.01) return 1; let f = sweep(ctx.colliders, ax, ay, az, bx, by, bz, 1); const H = outlines(); if (H) f = sweep(H, ax, ay, az, bx, by, bz, f); return clamp(f, 0.05, 1); }
  /** height that keeps p above street, deck or terrain */
  function floorAt(x, z, carY, min) { ctx.ground.sample(x, z, carY + 1, g); return !g.water && g.y < carY + 6 ? g.y + min : (g.water ? 0 : carY) + min; }

  ctx.events.on('impact', e => { const v = Math.abs(e.speed ?? 0); if (v > 0.8) trauma = Math.min(1, trauma + clamp(v / 14, 0.08, 0.9)); });

  // ---- arcade: after the flag the car from the front with the gate behind it, then round to its side while it brakes (ctx.arcade.shot, arcade/party.js). A cut there and a cut back; the normal camera goes on underneath
  // Where: the first of FILM (angle from the front, height) with a free view of the car, now and where it is in 0.15 and 0.3 s; parked cars and tyres are looked over, houses are not.
  const FAR = 2.45 /* metres further back for the result */, FILM = [[1.3, 0], [1, 0], [1.3, 0.6], [1, 0.6], [0.7, 0], [0.7, 0.6], [1.3, 1.3], [1, 1.3], [0.7, 1.3], [0.35, 0], [0.35, 0.6], [0.35, 1.3]];
  let film = null, filmYaw = 0, filmA = 0, filmH = 0, filmK = 1, filmMost = 0, filmLens = 50; function shoot(shot, course, dt, sp) {
    const o = clamp((shot.t - shot.T + 0.8) / 0.75, 0, 1), oo = o * o * (3 - 2 * o), sn = Math.sin(filmYaw = film === shot ? filmYaw + wrap(course - filmYaw) * ease(dt, 5) : course), cs = Math.cos(filmYaw);
    /** share of the way from the car to the place that is free; on = metres further along the road */
    const place = (sd, a, h, back, on, out) => { const r = 6.7 - 1.1 * a + back, f = Math.cos(a) * r, q = sd * Math.sin(a) * r, x = sn * f + cs * q, z = -cs * f + sn * q, y = carP.y + 1.35 - 0.15 * a + h, cx = carP.x + sn * on, cz = carP.z - cs * on; out?.set(x, y, z); return clear(cx, y, cz, cx + x, y, cz + z); };
    const free = (sd, a, h, back) => Math.min(place(sd, a, h, back, 0), place(sd, a, h, back, sp * 0.15), place(sd, a, h, back, sp * 0.3)), pick = ok => { const i = FILM.findIndex(ok); return i < 0 ? FILM.length : i; }, way = sd => [2, 10, 18, 26, 34].reduce((n, on) => n + pick(([a, h]) => place(sd, a, h, FAR, on) > 0.97), 0);
    if (film !== shot) { film = shot; filmA = 0.35; filmH = 0; filmK = -1; filmMost = 1.3; if (!shot.side) shot.side = way(1) <= way(-1) ? 1 : -1; /* the side with more room on the way to a stop */ }
    const best = FILM[pick(([a, h]) => free(shot.side, a, h, FAR) > 0.97)] ?? [0.35, 1.3], u = clamp(shot.t / 1.5, 0, 1), e = u * u * (3 - 2 * u); filmMost = Math.min(best[0], filmMost + 0.7 * dt); filmA += clamp(Math.min(filmMost, 0.35 + 0.95 * e) - filmA, -1.6 * dt, 1.6 * dt); filmH += (best[1] - filmH) * ease(dt, best[1] > filmH ? 10 : 1);
    const w = (filmA - 0.35) / 0.95, back = FAR * oo, k = place(shot.side, filmA, filmH, back, 0, P), soon = Math.min(k, Math.max(0.75, free(shot.side, filmA, filmH, back))), was = filmK < 0 ? k : filmK; filmK = was + (soon - was) * ease(dt, soon < was ? 12 : 2.5); if (k < filmK) filmK = Math.max(k, Math.min(filmK, was - 4 * dt)); /* in before the wall is there and never as a cut, out softly */
    P.x = carP.x + P.x * filmK; P.z = carP.z + P.z * filmK; P.y = Math.max(P.y + (1 - filmK) * 1.6, floorAt(P.x, P.z, carP.y, 0.6)); /* close to the car: from above, never into it */ const far = 5 * (1 - w) * (1 - oo); /* first past the car to the gate, in the end at the car itself */
    T.set(carP.x - sn * far, carP.y + 1.75 - 0.95 * Math.max(w, oo), carP.z + cs * far); M.lookAt(P, T, UP); Q.setFromRotationMatrix(M); filmLens = 50 + 4 * oo;
    if (o > 0) Q.multiply(q2.setFromEuler(E.set(0, Math.atan(0.54 * Math.tan(filmLens * Math.PI / 360) * cam.aspect) * oo, 0))); /* the result covers the left half of the picture: until it comes the car moves to 77 % of the width */
  }
  function update(step, dt) {
    const veh = ctx.mods.vehicle?.state; if (!veh || !Number.isFinite(veh.pos.x + veh.pos.y + veh.pos.z + veh.heading)) return; const I = ctx.mods.input?.state, base = clamp(+S.fov || 62, 40, 100), live = step > 0, heavy = veh.profile === 'real', calm = S.reducedMotion === true, mo = calm ? 0 : 1; carP.copy(veh.pos);
    const dX = I?.dragX ?? 0, dY = I?.dragY ?? 0, wh = I?.wheel ?? 0; if (I) I.dragX = I.dragY = I.wheel = 0; const inv = S.invertLook ? -1 : 1, sens = (S.lookSens ?? 1) * 0.0042;
    const hd = veh.heading * Math.PI / 180, sp = Math.abs(veh.speed); let near = 0.12, want = base, rate = 4;

    // free look: drag stays while held, then returns once the car moves; the stick points directly
    if (mode !== 'orbit') { if (dX || dY) { dragYaw += dX * sens; dragPitch = clamp(dragPitch - dY * sens * inv, -1.1, 0.9); idle = 0; } else if (!I?.dragging) idle += dt; if (idle > 1.4 && sp > 2) { const k = ease(dt, 3); dragYaw = wrap(dragYaw) * (1 - k); dragPitch *= 1 - k; } if (wh) zoom = clamp(zoom * Math.exp(wh * 0.0012), 0.6, 1.7); }
    const sY = (I?.lookX ?? 0) * 2.3, sP = (I?.lookY ?? 0) * 0.7 * inv, k = ease(dt, 10); lookYaw += (sY - lookYaw) * k; lookPitch += (sP - lookPitch) * k;
    const isBack = !!I?.lookBack;

    const slide = sp > 3 && veh.speed > 0 ? slideOf(veh) : 0;
    if (live) {
      const b = boostOf(ctx), br = clamp((veh.brake ?? 0) * clamp(-(veh.gLon ?? 0), 0, 1) * sp / 12, 0, 1), dr = sstep(0.10, 0.42, Math.abs(slide)) * clamp((sp - 4) / 5, 0, 1); boostK += (b - boostK) * ease(step, b > boostK ? 11 : 3.2); brakeK += (br - brakeK) * ease(step, br > brakeK ? 6 : 3); driftK += (dr - driftK) * ease(step, dr > driftK ? 5 : 2.6);
      if (sp > 3) { const c = Math.atan2(veh.vel.x, -veh.vel.z); if (course === course) bend += (clamp(wrap(c - course) / step, -2.5, 2.5) - bend) * ease(step, 4); course = c; } else { course = NaN; bend *= 1 - ease(step, 4); }
    }
    // what shakes the picture: the surface under the tyres, wheels that slide, hits (decaying)
    if (live) {
      clock += step; trauma = Math.max(0, trauma - step * 1.5); let slip = 0, on = 0; for (const w of veh.wheels) { slip += w.slip / 4; if (w.contact) on += BUZZ[w.surface] ?? 0.6; }
      const b = mo * (on / 4 * clamp(sp / 16, 0, 1.4) * 0.5 + slip * clamp(sp / 6, 0, 1) * (heavy ? 0.4 : 0.9) + (veh.scrape ?? 0) * 1.6 + boostK * 0.55 + (heavy ? 0 : sstep(30, 55, sp) * 0.35)); buzz += (b - buzz) * ease(step, 7);
    }
    if (heavy && live) { const w = veh.wheels, on = w[0].contact + w[1].contact + w[2].contact + w[3].contact > 2, x = on ? (w[2].comp + w[3].comp - w[0].comp - w[1].comp) / 2 / 2.51 : 0, z = on ? (w[0].comp + w[2].comp - w[1].comp - w[3].comp) / 2 / 1.48 : 0, k = ease(step, 9); leanX += (clamp(x, -0.09, 0.09) - leanX) * k; leanZ += (clamp(z, -0.12, 0.12) - leanZ) * k; } else if (!heavy) leanX = leanZ = 0;
    const kick = clamp(ctx.arcade?.kick ?? 0, 0, 1) * 0.6, hurt = mo * Math.max(trauma * trauma, kick * kick), sx = (wave(clock * 47, 1) * buzz * 0.0011 + wave(clock * 31, 5) * hurt * 0.050), sy = (wave(clock * 53, 3) * buzz * 0.0014 + wave(clock * 35, 9) * hurt * 0.045), sr = wave(clock * 23, 7) * hurt * 0.055;

    if (veh.flying && mode !== 'orbit') { air ??= createView(ctx, clear, floorAt); const o = air.place(P, Q, dt, step, { mode, look: [dragYaw + lookYaw, dragPitch + lookPitch], back: isBack, zoom, base, calm }); want = o.lens; near = o.near; rate = 3; if (first) { first = false; fov = want; } }
    else if (mode === 'cockpit' || mode === 'hood' || mode === 'wheel') {
      Q.copy(veh.quat); if (calm) { E.setFromQuaternion(Q); E.z *= 0.4; Q.setFromEuler(E); } if (live) {   // reduced motion: the horizon tilts less than the car
        // head on a soft spring, pushed by g-forces: a few centimetres at the limit
        const kg = calm ? 0.2 : 1, ax = clamp(-veh.gLat, -1.5, 1.5) * 0.040 * kg, az = clamp(veh.gLon, -1.5, 1.5) * 0.036 * kg, n = Math.max(1, Math.ceil(step / 0.008)), h = step / n; let c = 0; for (const w of veh.wheels) c += w.comp / 4;
        for (let i = 0; i < n; i++) { vx += h * ((ax - gx) * 110 - vx * 15); vz += h * ((az - gz) * 110 - vz * 15); vy += h * ((clamp(-c * 0.35, -0.02, 0.02) * kg - gy) * 160 - vy * 17); gx += vx * h; gy += vy * h; gz += vz * h; }
        const cor = (heavy ? clamp(veh.yawRate * 0.22, -0.20, 0.20) : clamp(veh.steerAngle * 0.55 + veh.yawRate * 0.16, -0.32, 0.32)) * clamp(sp / 4, 0, 1) * (veh.gear < 0 ? 0 : 1) * (calm ? 0.35 : 1); turn += (cor - turn) * ease(step, heavy ? 2.8 : 4.5);
      }
      if (heavy) Q.multiply(q2.setFromEuler(E.set(-leanX * HEAVY.level[mode === 'cockpit' ? 1 : 0], 0, -leanZ * HEAVY.level[mode === 'cockpit' ? 1 : 0])));
      if (mode === 'cockpit') {
        const y = clamp(dragYaw + lookYaw, -2.6, 2.6) + (Math.abs(dragYaw + lookYaw) < 0.1 ? turn : 0) * (S.lookIntoTurn === false ? 0 : 1), over = clamp((Math.abs(y) - 1.4) / 1.2, 0, 1);
        v3.set(eye[0] + gx + sx * 0.35 + (isBack ? 0.12 : 0) + over * 0.1 * Math.sign(y), eye[1] + gy + sy * 0.35, eye[2] + gz - (isBack ? 0.05 : 0)); E.set(clamp(dragPitch + lookPitch, -1.1, 0.9) - 0.035 + sy * 0.25 + gz * 0.10, -(isBack ? Math.PI * 0.93 : y), (heavy ? 0 : -gx * 0.45) + sr * 0.6); near = 0.05; want = base * clamp(zoom, 0.6, 1.25) + mo * clamp(sp / 55, 0, 1) * (heavy ? HEAVY.lens[2] : 3); rate = 14;
      } else if (mode === 'hood') { near = 0.05; v3.set(gx * 0.15 + sx * 0.3, (isBack ? 1.06 : 1.12) + sy * 0.3, isBack ? 2.1 : -0.98); E.set(clamp(dragPitch + lookPitch, -0.5, 0.6) - 0.055 + sy * 0.3, -(isBack ? Math.PI : clamp(dragYaw + lookYaw, -2.2, 2.2) + turn * 0.4), sr * 0.7); want = base * clamp(zoom, 0.7, 1.25) + mo * clamp(sp / 50, 0, 1) * (heavy ? HEAVY.lens[1] : 7); }
      else { near = 0.05; v3.set(-1.27 + sx * 0.5, 0.60 + sy * 0.6, 0.70); E.set(clamp(dragPitch + lookPitch, -0.5, 0.6) - 0.075, -(clamp(dragYaw + lookYaw, -1.6, 1.6) + (isBack ? Math.PI : 0.05)), sr); want = 58 * clamp(zoom, 0.7, 1.3) + mo * clamp(sp / 50, 0, 1) * 8; }   // beside the left flank: front wheel, sill and road
      P.copy(v3).applyQuaternion(veh.quat).add(carP); Q.multiply(q2.setFromEuler(E));
      if (mode === 'wheel') { const f = clear(carP.x, P.y, carP.z, P.x, P.y, P.z); if (f < 1) { P.x = carP.x + (P.x - carP.x) * f; P.z = carP.z + (P.z - carP.z) * f; } P.y = Math.max(P.y, floorAt(P.x, P.z, carP.y, 0.12)); }
    } else if (mode === 'orbit') {
      orbit.yaw -= dX * sens * 1.2; orbit.pitch = clamp(orbit.pitch + dY * sens * inv, -0.25, 1.45); if (I) { orbit.yaw -= (I.lookX || 0) * dt * 1.8; orbit.pitch = clamp(orbit.pitch - (I.lookY || 0) * dt * 1.2, -0.25, 1.45); } if (wh) orbit.dist = clamp(orbit.dist * Math.exp(wh * 0.0012), 2.6, 60); orbit.yaw += orbit.auto * dt;
      T.copy(carP).add(orbit.target); const c = Math.cos(orbit.pitch), ox = Math.sin(orbit.yaw) * c * orbit.dist, oy = Math.sin(orbit.pitch) * orbit.dist, oz = Math.cos(orbit.yaw) * c * orbit.dist, f = Math.max(0.12, clear(T.x, T.y, T.z, T.x + ox, T.y + oy, T.z + oz));
      P.set(T.x + ox * f, T.y + oy * f, T.z + oz * f); P.y = Math.max(P.y, floorAt(P.x, P.z, carP.y, 0.3)); M.lookAt(P, T, UP); Q.setFromRotationMatrix(M); want = orbit.fov || base * 0.85; near = 0.08;
    } else {
      // spring arm: the boom follows the direction of travel (softly), so the car turns in front of the camera
      // Pull the lens back at low speed to reduce the wide-angle distortion of
      // the rear bumper. Use the normal driving FOV at speed or with a custom lens.
      const portrait = mode === 'chase' && !S.fov && !calm && cam.aspect > 1.25 ? 1 - sstep(0, 17, sp) : 0;
      const A = ARM[mode], goal = hd + clamp(slide, -1.25, 1.25) * (0.55 + 0.27 * driftK); if (first) { yaw = goal; first = false; side = lift = 0; ys = NaN; hold = 0; fov = base - 7 * portrait; } const dy = wrap(goal - yaw);
      if (Math.abs(dy) > 2.2 && live && sp < 0.5) yaw = goal; else if (live) yaw += dy * ease(step, heavy ? HEAVY.boom + sp * HEAVY.boomV : 3.0 + sp * 0.15 - driftK * 1.2);
      // height follows the road, not the suspension: pitch, squat and kerb hits stay visible in the picture
      if (!(Math.abs(ys - carP.y) < 0.9)) ys = carP.y; else if (live) ys += (carP.y - ys) * ease(step, 7 + sp * 0.35);
      if (live) {                                             // weight of the camera: it is left behind under power and closes up under braking
        const n = Math.max(1, Math.ceil(step / 0.01)), h = step / n, aim = clamp(veh.gLon, -1.2, 1.2) * (heavy ? mo * HEAVY.lag : calm ? 0.1 : 0.40); for (let i = 0; i < n; i++) { bobV += h * ((aim - bob) * 26 - bobV * 9); bob += bobV * h; }
        const grip = clamp(veh.yawRate * 0.22 + veh.steerAngle * 0.10, -0.22, 0.22), into = clamp(bend * 0.34, -0.32, 0.32); lead += ((grip + (into - grip) * driftK) * clamp(sp / 5, 0, 1) * (veh.speed < 0 ? 0 : 1) - lead) * ease(step, 3.2); roll += ((heavy ? 0 : clamp(veh.gLat, -1, 1) * 0.022 * mo) - roll) * ease(step, 4);
      }
      const free = isBack || Math.abs(dragYaw + lookYaw) > 0.05, a0 = yaw + (isBack ? Math.PI : dragYaw + lookYaw), pt = clamp(-(dragPitch + lookPitch), -0.25, 1.1), d = (A.d + 0.48 * portrait + bob + (heavy ? 0 : sstep(3, 42, sp) * 0.70 + mo * (boostK * 0.60 - brakeK * 0.30) + driftK * 0.35)) * zoom, h = A.h * (0.6 + 0.4 * zoom) + Math.sin(pt) * d, hz = d * Math.cos(pt);
      T.set(carP.x, ys + A.look + 0.25, carP.z); const probe = a => clear(T.x, T.y, T.z, T.x - Math.sin(a) * hz, ys + h, T.z + Math.cos(a) * hz);
      // a wall right behind the car: swing towards the open side instead of climbing onto the roof
      let f0 = probe(a0 + side), aim = 0; if (!free && live) { if (f0 < 0.75 || Math.abs(side) > 0.02) { const m = probe(a0), l = probe(a0 - 0.42), q = probe(a0 + 0.42); if (m < 0.75) aim = l > m + 0.12 && l > q ? -0.42 : q > m + 0.12 ? 0.42 : 0; } side += (aim - side) * ease(step, 2.2); f0 = Math.min(1, probe(a0 + side)); } else if (free) side *= 1 - ease(dt, 6);
      const a = a0 + side, ox = -Math.sin(a) * hz, oz = Math.cos(a) * hz;
      // whiskers: a wall that is about to come between is met with a pull-in that has already begun
      const w = Math.min(probe(a + 0.16), probe(a - 0.16)), soft = Math.min(f0, w + 0.35 * (1 - w) + 0.12);
      if (soft < pull) { pull += (soft - pull) * ease(dt, 9); hold = 0.35; } else if ((hold -= dt) < 0) pull += (soft - pull) * ease(dt, 1.8); if (f0 < pull) pull = f0;
      const close = 1 - clamp((pull * hz - 1.2) / 2.4, 0, 1); P.set(T.x + ox * pull, ys + h + (1 - pull) * 0.25 + close * 0.75, T.z + oz * pull);
      { const need = Math.max(floorAt(P.x, P.z, carP.y, 0.45), floorAt((P.x + T.x) / 2, (P.z + T.z) / 2, carP.y, 0.3)) - P.y, up = Math.max(0, need); lift += (up - lift) * ease(dt, up > lift ? 14 : 3); if (up > lift + 0.2) lift = up - 0.2; P.y += lift; }
      T.set(carP.x + Math.sin(a + lead * 1.6) * 1.5, ys + A.look + A.pitch * d - close * 0.25, carP.z - Math.cos(a + lead * 1.6) * 1.5); M.lookAt(P, T, UP); Q.setFromRotationMatrix(M); Q.multiply(q2.setFromEuler(E.set(sy * 0.40, -lead * 0.30 + sx * 0.40, -roll + sr))); P.x += Math.cos(a) * sx * 1.2; P.z += Math.sin(a) * sx * 1.2; P.y += sy * 1.2; want = base + mo * sstep(6, 46, sp) * (heavy ? HEAVY.lens[0] : 9); rate = 3;
      want -= portrait * 7;
    }
    fov += (want - fov) * (blend < 1 ? ease(dt, 14) : ease(dt, rate));
    const push = heavy ? 0 : mo * clamp(+ctx.arcade?.push || 0, -1, 1); let lens = mode === 'orbit' ? fov : fov - push * (mode === 'chase' || mode === 'far' ? 9 : 4) + mo * (boostK * (mode === 'cockpit' ? 5 : 8) - (heavy ? 0 : brakeK * 2.5));
    if (ctx.state.showcase) {
      if (I?.throttle || I?.brake || Math.abs(I?.steer ?? 0) > 0.01 || I?.handbrake || dX || dY || wh || isBack ||
          sp > 0.7 || mode !== 'chase' || ctx.state.paused || ctx.arcade?.active) leaveOpening();
      if (leaving) reveal = calm || mode !== 'chase' || ctx.state.paused ? 1 : Math.min(1, reveal + dt / 0.82);
      else pan += mo * step;
      const weight = ctx.state.showcase = 1 - sstep(0, 1, reveal);
      const day = opening === 'day';
      const a = hd + (day ? 0.39 : opening === 'night' ? 0.45 : -0.41) + 0.055 * Math.sin(pan * 0.32);
      const r = (day ? 6.25 : 5.82) + Math.max(0, 1.5 - cam.aspect) * 2.6;
      v3.set(carP.x - Math.sin(a) * r, carP.y + (day ? 1.42 : 1.18), carP.z + Math.cos(a) * r);
      P.lerp(v3, weight);
      T.copy(carP); T.y += day ? 1.88 : 1.01;
      M.lookAt(v3, T, UP);
      Q.slerp(q2.setFromRotationMatrix(M), weight);
      lens += ((day ? 50 : 40) - lens) * weight;
    }
    if (blend < 1) { blend = Math.min(1, blend + dt / 0.38); const s = blend * blend * (3 - 2 * blend); v3.copy(oldP).add(carP); P.lerpVectors(v3, P, s); q2.copy(oldQ).slerp(Q, s); Q.copy(q2); }
    { const shot = mode === 'orbit' ? null : ctx.arcade?.shot; if (shot) { shoot(shot, sp > 3 ? Math.atan2(veh.vel.x, -veh.vel.z) : hd, dt, sp); lens = filmLens; near = 0.12; api.mode = 'film'; /* a name of its own: the ring of blur that low draws belongs to the view from behind (env/speed.js) */ } else if (film) { film = null; api.mode = mode; } }
    shown = true; cam.position.copy(P); cam.quaternion.copy(Q); (ctx.shared.uNearFade ??= { value: 0 }).value = mode === 'chase' || mode === 'far' ? 2.6 : mode === 'orbit' ? 0 : 0.7; /* foliage this close to the lens dissolves (flora/material.js) */ if (Math.abs(cam.fov - lens) > 0.01 || cam.near !== near) { cam.fov = lens; cam.near = near; cam.updateProjectionMatrix(); }
  }
  /** after a teleport: no swing from the old place */
  let air = null; function snap() { air?.snap(); first = true; blend = 1; pull = 1; gx = gy = gz = vx = vy = vz = turn = bob = bobV = lead = roll = side = lift = trauma = buzz = dragYaw = dragPitch = boostK = brakeK = driftK = bend = leanX = leanZ = 0; ys = course = NaN; }
  const api = { mode, set, next() { const L = ctx.mods.vehicle?.state?.flying ? ['cockpit', 'chase', 'far'] : CYCLE; set(L[(L.indexOf(mode) + 1) % L.length]); }, update, snap, clear, orbit, modes: CYCLE, get blending() { return blend < 1; } };
  let lx = 0, lz = 0; const inner = update; api.update = (step, dt) => { const s = ctx.mods.vehicle?.state; if (s && Math.hypot(s.pos.x - lx, s.pos.z - lz) > 12) snap(); if (s) { lx = s.pos.x; lz = s.pos.z; } inner(step, dt); };
  ctx.events.on('action', e => { if (e.name === 'camera' && mode !== 'orbit') api.next(); });
  if (S.camera && CYCLE.includes(S.camera)) mode = api.mode = S.camera; if (ctx.slice) await ctx.slice.run(trace()); return api;
}
