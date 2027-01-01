// "Kvarner RS": exterior + interior of the only car. Reads ctx.mods.vehicle.state, never writes it.
import * as THREE from 'three';
import { hit, AX, WR, LAMP } from './model/body.js';
import { loadGeometry, DROP } from './model/geometry.js';
import { makeMaterials, canvasTex, pause, LEAN, shed } from './model/materials.js';
import { hotHatch, tuckTail } from './model/hotHatch.js';
import { buildWheels } from './model/wheels.js';
import { buildCabin, EYE } from './model/cabin.js';
import { buildScreen } from './model/glass.js';
import { buildMirrors } from './model/mirrors.js';
import { drawDecals } from './model/cluster.js';
import { Bag, raw, at } from './model/sdf.js';
import { buildHalos, buildMotes } from './model/glow.js';
import { buildFx } from './fx.js';
import { buildDriver } from './model/driver.js';
import { buildRival } from './rival.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const IDLE = { pos: new THREE.Vector3(0, 0, 0), quat: new THREE.Quaternion(), speed: 0, heading: 0, rpm: 0, gear: 0, throttle: 0, brake: 0, steer: 0, handbrake: 1, clutch: 0, ignition: false, wheels: [[-0.74, -AX], [0.74, -AX], [-0.74, AX], [0.74, AX]].map(([x, z]) => ({ x, y: WR, z, comp: 0, steer: 0, spin: 0 })), gLat: 0, gLon: 0, damage: 0, odo: 0, fuel: 0.7, indicators: 0, headlights: 0, wipers: 0 };

export async function create(ctx) {
  LEAN.on = ctx.quality.phone === true; const S = ctx.slice, M = await makeMaterials(ctx, S), U = M.U, group = new THREE.Group(), body = new THREE.Group(), G = await loadGeometry(!ctx.quality.post, S, LEAN.on); group.name = 'car'; group.add(body); ctx.scene.add(group);
  // ---------- exterior ----------
  const mk = (g, m, o = {}) => { const q = M.few && m === M.trim ? M.few.one(g, m, true) : new THREE.Mesh(M.few?.fit(g, m) ?? g, m); q.castShadow = false; q.receiveShadow = !!o.rs; q.renderOrder = o.order ?? 0; q.name = o.name ?? ''; (o.parent ?? body).add(q); return q; };
  const paintG = G.paint; paintG.setAttribute('aDmg', new THREE.BufferAttribute(new Float32Array(paintG.attributes.position.count), 1)); paintG.setAttribute('aRest', new THREE.BufferAttribute(paintG.attributes.position.array.slice(), 3)); // place on the undamaged car: joints and dirt stay on their panel when it is dented
  const paint = mk(paintG, M.paint, { rs: true, name: 'lak' }), trim = mk(G.ext, M.trim, { rs: true, name: 'plastika' }), lamps = mk(G.lamp, M.lamp, { rs: true, name: 'svjetla' }), lens = mk(G.lens, M.lens, { order: 6, name: 'leće' }), backs = M.glassBack ? mk(G.glass, M.glassBack, { order: 7, name: 'stakla iznutra' }) : null /* phones: before the fronts, see few.js */, glass = mk(G.glass, M.glass, { order: 7, name: 'stakla' });
  const kit = await hotHatch(LEAN.on, S);
  const aero = mk(kit.trim, M.trim, { rs: true, name: 'RS' });
  const lightBar = mk(kit.lights, M.lamp, { rs: true, name: 'RS LED' });
  if (backs) glass.renderOrder = 7.001; await pause(S); // plates and badge
  { const b = new Bag(), v = (a, c) => (x, y, z, i, m) => [m.uv[i * 2], c + (a - c) * m.uv[i * 2 + 1]], zf = hit([0, 0.53, -2.4], [0, 0, 1])[2], zr = hit([0, 0.758, 2.3], [0, 0, -1])[2] - 0.026; b.add(raw(new THREE.PlaneGeometry(0.52, 0.11, 10, 1), at(0, 0.532, 0, 0, Math.PI)), { uv: v(1, 0.5) }); for (let i = 0; i < b.p.length; i += 3) b.p[i + 2] = hit([b.p[i], 0.532, -2.4], [0, 0, 1])[2] - 0.006;
    b.add(raw(new THREE.PlaneGeometry(0.52, 0.11), at(0, 0.752, zr + 0.009, -0.06)), { uv: v(1, 0.5) }); const k = b.p.length; b.add(raw(new THREE.PlaneGeometry(0.21, 0.044, 24, 3), at(0.455, 0.69, 0)), { uv: v(0.5, 0) }); for (let i = k; i < b.p.length; i += 3) b.p[i + 2] = hit([b.p[i], b.p[i + 1], 2.4], [0, 0, -1])[2] + 0.002; void zf;
    mk(b.build({ color: false }), M.decal(M.toCard(canvasTex(1024, 432, drawDecals, { lean: 0.5 }))), { rs: true, name: 'tablice', order: 1 }); }
  await pause(S); const W = await buildWheels(M, G, !ctx.quality.post, S, ctx.quality.ao); group.add(W.group);
  // light caster for the sun shadow: one coarse closed hull instead of every panel
  const caster = mk(G.hull, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }), { name: 'sjena', order: -5 }); caster.castShadow = true;
  // contact shadow on the ground, marks, smoke, spray, sparks (fx.js)
  await pause(S); const fx = buildFx(ctx, U, canvasTex); body.add(fx.flame); await pause(S);

  // ---------- interior ----------
  const cabin = await buildCabin(ctx, M, G, S); cabin.eye = EYE; body.add(cabin.group); await pause(S); const pilot = buildDriver(M); cabin.group.add(pilot); await pause(S); const screen = buildScreen(M, G.screen); body.add(screen.mesh, screen.wipers); await pause(S); const mirrors = buildMirrors(ctx, M, cabin); body.add(mirrors.group); await pause(S);
  const halos = buildHalos(U), motes = ctx.quality.post ? buildMotes(U) : null; body.add(halos); if (motes) body.add(motes.mesh); await pause(S);
  // the car in its own mirrors: rear window and seats inside, the flank outside with opaque dark side windows
  { const dark = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.1 }), inner = n => cabin.group.children.find(o => o.geometry === n); for (const g of [G.trim, G.cloth]) { mirrors.own(0, inner(g)); await pause(S); } for (const i of [1, 2]) for (const [o, m] of [[paint], [trim], [aero], [glass, dark]]) { mirrors.own(i, o, m); await pause(S); } }

  // ---------- head lamps ----------
  const beams = [-1, 1].map(s => { const l = new THREE.SpotLight(0xffeed6, 0, 70, 0.42, 1, 0.25); l.position.set(s * 0.62, 0.70, -1.98); l.target.position.set(s * 0.9, 0.02, -14); body.add(l, l.target); return l; }); // always in the scene (intensity 0 when off): toggling lights would recompile every material

  await pause(S);
  const rival = await buildRival(ctx, G, U, S); tuckTail(G.ext); await pause(S); // Nevia's car, before anything can be dented; arcade/ghost2.js drives it
  // ---------- damage ----------
  const soft = [paint, trim, lamps, lens, glass, aero, lightBar].map(m => ({ g: m.geometry, p: m.geometry.attributes.position, n: m.geometry.attributes.normal, p0: null, n0: null, dmg: m.geometry.attributes.aDmg, max: m === glass ? 0.25 : 1 })), L = new THREE.Vector3(), D = new THREE.Vector3(), qi = new THREE.Quaternion(); let hits = 0; const whole = () => { for (const o of soft) if (!o.n0) { o.p0 = o.g.attributes.aRest?.array ?? o.p.array.slice(); o.n0 = o.n.array.slice(); } }; /* the undamaged shape is copied at the first dent, until then it is the shape itself */ rival.source = g => soft.find(o => o.g === g && o.n0); /* undamaged shape: on phones Nevia is built later, perhaps after a dent */ await pause(S);
  const wob = (x, y, z, s) => Math.sin(x * 17 + s) * Math.sin(y * 21 + s * 1.7) * Math.sin(z * 15 + s * 2.3);
  /** dent around a local point, pushed along local direction d; amount in metres */
  function dent(c, d, amount, radius) {
    whole(); hits++; const s = hits * 1.37, h = (x, y, z) => { const r = Math.hypot(x - c.x, (y - c.y) * 0.9, z - c.z) / radius; if (r >= 1) return 0; const k = (1 - r * r) ** 2; return amount * k * (1 + 0.55 * wob(x, y, z, s) + 0.25 * wob(x * 2.3, y * 2.3, z * 2.3, s + 1)); };
    for (const o of soft) {
      const P = o.p.array, N = o.n.array, P0 = o.p0; let any = false;
      for (let i = 0; i < P.length; i += 3) {
        const x = P0[i], y = P0[i + 1], z = P0[i + 2], a = h(x, y, z); if (a === 0) continue; any = true; const e = 0.004, gx = (h(x + e, y, z) - a) / e, gy = (h(x, y + e, z) - a) / e, gz = (h(x, y, z + e) - a) / e, dn = d.x * N[i] + d.y * N[i + 1] + d.z * N[i + 2];
        let nx = N[i] - gx * dn * o.max, ny = N[i + 1] - gy * dn * o.max, nz = N[i + 2] - gz * dn * o.max; const l = Math.hypot(nx, ny, nz) || 1; N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
        let X = P[i] + d.x * a * o.max, Y = P[i + 1] + d.y * a * o.max, Z = P[i + 2] + d.z * a * o.max; const m = Math.hypot(X - x, Y - y, Z - z), lim = 0.17; if (m > lim) { const k = lim / m; X = x + (X - x) * k; Y = y + (Y - y) * k; Z = z + (Z - z) * k; } P[i] = X; P[i + 1] = Y; P[i + 2] = Z;
        if (o.dmg) { const j = i / 3; o.dmg.array[j] = Math.min(1, o.dmg.array[j] + a / amount * clamp(amount * 9, 0.12, 0.8)); }
      }
      if (any) { o.p.needsUpdate = o.n.needsUpdate = true; if (o.dmg) o.dmg.needsUpdate = true; }
    }
  }
  function repair() { for (const o of soft) { if (!o.n0) continue; o.p.array.set(o.p0); o.n.array.set(o.n0); o.p.needsUpdate = o.n.needsUpdate = true; if (o.dmg) { o.dmg.array.fill(0); o.dmg.needsUpdate = true; } } hits = 0; own = 0; U.uFilm.value = 0.12; screen.mend(); W.clean(); for (let i = 0; i < 4; i++) broken[i] = 0; }
  const broken = [0, 0, 0, 0]; let own = 0; // FL FR RL RR lamp clusters
  ctx.events.on('impact', e => {
    const v = Math.abs(e.speed ?? 0); if (!(v > 0.8) || e.x === undefined || e.air) return; const st = ctx.mods.vehicle?.state ?? IDLE; fx.hit(e, st); qi.copy(st.quat).invert(); L.set(e.x, e.y ?? st.pos.y + 0.5, e.z).sub(st.pos).applyQuaternion(qi);
    L.x = clamp(L.x, -0.86, 0.86); L.z = clamp(L.z, -2.03, 1.98); L.y = clamp(L.y, 0.4, 1.3); D.set(e.nx ?? 0, 0, e.nz ?? 0); if (D.lengthSq() < 0.01) D.set(-L.x, 0, -L.z); D.normalize().applyQuaternion(qi); if (D.x * L.x + D.z * L.z > 0) D.negate(); // always inwards
    const a = clamp((v - 0.6) * 0.0095, 0.004, 0.11); dent(L, D, a, 0.28 + clamp(v / 22) * 0.42); own = Math.min(1, own + v * 0.012);
    if (v > 6) for (let i = 0; i < 4; i++) if (Math.hypot(L.x - (i % 2 ? 0.66 : -0.66), L.z - (i < 2 ? -1.8 : 1.85)) < 0.4 + v * 0.008) broken[i] = 1; if (v > 9 && L.z < 0) screen.crack(clamp(L.x, -0.5, 0.5), 1.08 + Math.random() * 0.12);
  });

  // ---------- settings ----------
  const paintOf = s => { const c = s?.paint; if (c) try { M.paint.color.set(c); } catch { /* keep */ } }; paintOf(ctx.settings); ctx.events.on('settings', s => paintOf(s ?? ctx.settings));

  // ---------- per frame ----------
  // Secondary suspension travel only on the visible shell. Wheels stay at the
  // simulated hubs. Limit travel against the steering-dependent arch clearance.
  const roll = { x: 0, v: 0 }, pitch = { x: 0, v: 0 };
  function spring(axis, target, step) {
    const n = Math.ceil(step * 100), dt = n ? step / n : 0;
    for (let j = 0; j < n; j++) {
      axis.v += ((target - axis.x) * 195 - axis.v * 18) * dt;
      axis.x += axis.v * dt;
    }
  }
  function suspension(v, step) {
    if (!ctx.quality.ao || inside || ctx.settings.reducedMotion || group.position.distanceToSquared(v.pos) > 16) {
      body.rotation.set(0, 0, 0);
      roll.x = roll.v = pitch.x = pitch.v = 0;
      return;
    }
    const contact = sstep(1, 7, Math.abs(v.speed));
    spring(roll, clamp(v.gLat || 0, -1.35, 1.35) * .022 * contact, step);
    spring(pitch, clamp(v.gLon || 0, -1.35, 1.35) * .012 * contact, step);
    let scale = 1;
    for (const w of v.wheels) {
      const travel = pitch.x * w.z - roll.x * w.x;
      if (travel > 0) scale = Math.min(scale, clamp((room(w.steer) - (w.y + sit - WR)) / travel));
    }
    body.rotation.set(pitch.x * scale, 0, roll.x * scale);
  }
  const discs = new Float32Array(4), SWEEP = 0.8; let booted = false, forced = null, blinkT = 0, blinkOn = false, slowT = 1, lastInd = 0, steerS = 0, steerV = 0, thr = 0, brk = 0, clu = 0, hbS = 0, temp = 0.12, gx = 0, gz = 0, rpmS = 0, kmhS = 0, sweepT = 0, near = true, inside = true, low = DROP, sit = DROP; const UP = new THREE.Vector3(); /* metres that a front wheel may come up in the drawn body before the tyre shows through the wing, by steering angle in steps of 0.05 rad (from the real shapes, 4 mm to spare) */ const ROOM = [0.160, 0.160, 0.127, 0.094, 0.086, 0.078, 0.077, 0.074, 0.073, 0.071, 0.071, 0.070, 0.070, 0.070], room = a => { const q = Math.min(12.999, Math.abs(a) * 20), i = Math.floor(q); return ROOM[i] + (ROOM[i + 1] - ROOM[i]) * (q - i); }; const P = new THREE.Vector3(), E = new THREE.Vector3(), Lp = new Float32Array(10), pend = { x: 0, z: 0, vx: 0, vz: 0 }, dyn = {}, sunW = new THREE.Vector3(), camL = new THREE.Vector3(), camM = new THREE.Matrix4();
  const gearName = g => g < 0 ? 'R' : g === 0 ? 'N' : String(g), two = n => String(n).padStart(2, '0'), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const api = { group, body, idle: IDLE, interior: cabin.group, eye: EYE.clone(), spec: { name: 'Kvarner RS', length: 4.24, width: 1.81, height: 1.46 }, repair, dent, materials: M, rival, /** shapes shared with the cars of other players (others.js) */ parts: G, get blinkOn() { return blinkOn; }, /** heat of the brake discs FL FR RL RR, 0..1.2 */ discs, get wiperSweeping() { return !!screen.sweeping; },
    /** override lamps for photo mode / menus: {head: 0|1|2, indicators, brake, reverse, dome} ; null = follow the car */ setLights(o) { forced = o; }, setPaint(c) { M.paint.color.set(c); }, /** tint of the alloy wheels; 0xffffff = as delivered */ setRims(hex) { W.setRims(hex); }, fx, mirrors,
    /** mirror pass of this frame: {calls, tris, mirror: 0 interior, 1 left, 2 right, -1 none}; not part of the main pass counters */ mirrorInfo: mirrors.info, update };
  /** while the player flies (heli.js) only the two lamps of the car stay in the scene, as the landing light: fewer lights would mean new shaders for the whole city */
  let away = null; api.hide = on => { if (!!away === !!on) return; if (on) { away = new Map(); for (const o of [...group.children, ...body.children]) if (o !== body && !beams.some(l => o === l || o === l.target)) { away.set(o, o.visible); o.visible = false; } } else { for (const [o, v] of away) o.visible = v; away = null; } };
  function flown(step, dt, v) {
    mirrors.idle(); inside = false; group.quaternion.copy(v.quat); group.position.copy(v.pos); body.rotation.set(0, 0, 0); body.position.set(0, 0, 0); group.updateMatrixWorld(); U.uCarInv.value.copy(body.matrixWorld).invert(); const on = forced?.head ?? v.headlights;
    for (const [i, l] of beams.entries()) { l.intensity = on ? Math.min(120, 3 + 0.05 * (v.alt ?? 0) ** 2) : 0; /* weak near the ground, or it blinds */ l.angle = 0.40; l.distance = 260; l.target.position.set(i ? 2.4 : -2.4, on > 1 ? -4 : -11, -20); } fx.update(Math.min(step, 0.05), v, ctx.mods.vehicle?.body, 1 / Math.max(0.2, ctx.renderer.toneMappingExposure || 1), 0, 500); ctx.mods.vehicle.flight?.draw(step > 0 ? dt : 0, ctx.mods.cameras?.mode === 'cockpit');
  }
  function update(step, dt) {
    U.uPx.value = 2 * Math.tan(ctx.camera.fov * Math.PI / 360) / Math.max(1, ctx.renderer.domElement.height); U.uSkyK.value = 1 - clamp(+(ctx.mods.environment?.streetEnv ?? 0));   // the painted skyline gives way to the real street cube
    const v = ctx.mods.vehicle?.state ?? IDLE, env = ctx.mods.environment, cam = ctx.camera; if (v.flying) return flown(step, dt, v);
    // the cameras run after the car, so the camera still belongs to last frame's car pose: take it into car space with that pose
    mirrors.idle(); cam.updateMatrixWorld(); camM.multiplyMatrices(U.uCarInv.value, cam.matrixWorld); camL.setFromMatrixPosition(camM); /* the body is drawn DROP lower than the physics has it, but not for the driver's eye: seat, wheel and mirrors stay where the camera expects them */ low += ((inside ? 0 : DROP) - low) * (booted ? 1 - Math.exp(-(dt || 0) * 12) : 1); sit = low; /* hard compression with the wheels turned: the body is drawn as much higher as the tyre needs, the tyre stays on the road */ if (!inside) for (let i = 0; i < 4; i++) { const w = v.wheels[i]; sit = Math.min(sit, room(i < 2 ? w.steer : 0) - (w.y - WR)); } suspension(v, Math.min(step, .06));
    group.quaternion.copy(v.quat); group.position.copy(v.pos).addScaledVector(UP.set(0, 1, 0).applyQuaternion(v.quat), -sit); group.updateMatrixWorld(); U.uCarInv.value.copy(body.matrixWorld).invert(); const dist = camL.length(); inside = Math.abs(camL.x) < 0.75 && camL.y > 0.7 && camL.y < 1.42 && camL.z > -0.9 && camL.z < 1.6; near = dist < 14; U.uShy.value = hits && !inside ? 1 : 0; U.uCabL.value = inside ? 1 : 0.30; cabin.fine.visible = near; pilot.visible = !inside; if (!inside && step > 0) pilot.lean(ctx.settings.reducedMotion === true ? 0 : (v.yawRate ?? 0) * (v.speed ?? 0) / 9.81, Math.min(step, 0.05)); mirrors.group.visible = dist < 40; mirrors.outside(!inside); cabin.group.visible = dist < 32; screen.wipers.visible = dist < 25;
    // wheels
    for (let i = 0; i < 4; i++) { const w = v.wheels[i], y = w.y + sit, x = 0.74 - 0.012 * sstep(0.03, 0.075, y - WR)
        + 0.014 * (1 - sstep(0.035, 0.06, y - WR)) * (1 - sstep(0.02, 0.23, Math.abs(w.steer))); // tuck the wider wheels under the arches on steering and compression
      W.set(i, w.x < 0 ? -x : x, y, w.z, w.steer, w.spin, w.contact ? w.load : 0);
    }
    W.commit(step);
    // controls
    const h = Math.min(step, 0.05); if (h > 0) { { /* the drawn wheel follows through a spring without overshoot: at speed the steering of the sports car moves in quick small steps. Look only */ const w = 20, y = steerS - (v.steer ?? 0), q = steerV + w * y, e = Math.exp(-w * h); steerS = (v.steer ?? 0) + (y + q * h) * e; steerV = (steerV - w * q * h) * e; } thr = damp(thr, v.throttle, 14, h); brk = damp(brk, v.brake, 14, h); clu = damp(clu, v.clutch ?? 0, 14, h); hbS = damp(hbS, v.handbrake > 0.1 ? 1 : 0, 12, h); temp = damp(temp, v.ignition ? 0.5 : 0.1, 0.012, h); }
    cabin.wheel.rotation.z = -steerS * 1.15 * Math.PI * 2; cabin.pedals(clu, brk, thr); cabin.hb.rotation.x = 0.10 + hbS * 0.42; const gp = cabin.gearPos(v.gear); gx = damp(gx, gp[0], 16, h); gz = damp(gz, gp[1], 16, h); cabin.gear.rotation.set(gz, 0, -gx * 5);
    // lamps
    const head = forced?.head ?? v.headlights, ind = forced?.indicators ?? v.indicators, brakeOn = forced?.brake ?? v.brake > (Math.abs(v.speed ?? 0) < 0.6 ? 0.56 : 0.02) /* at rest the hill hold brakes with 0.55 by itself: the lamps wait for the pedal */, rev = forced?.reverse ?? v.gear < 0, ig = v.ignition || forced; if (ind !== lastInd) { blinkT = 0; lastInd = ind; } blinkT += h; blinkOn = ind !== 0 && blinkT % 0.68 < 0.36;
    const ex = 1 / Math.max(0.2, ctx.renderer.toneMappingExposure || 1), night = U.uRimN.value = U.uNight.value, cut = i => broken[i] ? 0.0 : 1, F = (cut(0) + cut(1)) / 2, Rr = (cut(2) + cut(3)) / 2;
    Lp[LAMP.low] = (head ? 9 : 0) * ex * F; Lp[LAMP.high] = (head > 1 ? 11 : 0) * ex * F; Lp[LAMP.drl] = (ig ? head ? 1.6 : 2.6 : 0) * ex * F;
    // The thin perimeter is a running light. The inner bank stays distinct when braking.
    Lp[LAMP.tail] = (brakeOn ? 2.5 : head ? 1.42 : ig ? 0.68 : 0) * ex * Rr;
    Lp[LAMP.brake] = (brakeOn ? 5 : head ? 0.24 : 0) * ex * Rr;
    api.tailLight = 0.95 * Lp[LAMP.tail] + 0.68 * Lp[LAMP.brake];
    Lp[LAMP.reverse] = (rev ? 1.6 : 0) * ex * Rr; Lp[LAMP.indL] = (blinkOn && (ind === -1 || ind === 2) ? 1.7 : 0) * ex; Lp[LAMP.indR] = (blinkOn && ind > 0 ? 1.7 : 0) * ex; Lp[LAMP.plate] = (head ? 2 : 0) * ex; U.uLamp.value.set(Lp); U.uGl.value = ex;
    for (let i = 0; i < 2; i++) { const l = beams[i], on = head ? (head > 1 ? 18 : 11) * cut(i) : 0; l.intensity = on; l.angle = head > 1 ? 0.34 : 0.42; l.distance = head > 1 ? 180 : 85; l.target.position.set((i ? 1 : -1) * 0.9, head > 1 ? 0.7 : 0.3, -20); }
    // brake discs: one stop from 80 km/h shows nothing by day and a dull red at night, one from 130 or several in a row make them bright; gone after 6 s by day, 10 s at night
    if (h > 0) { const sp = Math.abs(v.speed ?? 0), cool = Math.exp(-h * (0.11 + 0.0010 * sp)), work = brk * sp * h * (ctx.quality.ao ? .026 : .022), rear = work * 0.42 + hbS * sp * h * 0.008; for (let i = 0; i < 4; i++) discs[i] = Math.min(1.2, discs[i] * cool + (ctx.quality.ao ? clamp((v.wheels[i].load || 0) / 3600, .35, 1.28) : 1) * (i < 2 ? work : rear)); } W.heat(discs, ex, night, h, U.uRain.value);
    // sun for the cabin: direction in car space, building shadows are sampled 2.6 m towards the sun so the car never shades itself
    const sun = env?.sun; if (sun) { sunW.copy(sun.position).sub(sun.target.position).normalize(); U.uSunW.value.copy(sunW).multiplyScalar(2.6); qi.copy(v.quat).invert(); U.uSunL.value.copy(sunW).applyQuaternion(qi); }
    screen.update(h, v.wipers | 0, v.speed, inside); halos.visible = dist < 220;
    if (motes) { const k = sun && inside ? sun.intensity * (1 - night) * 0.16 : 0; motes.mesh.visible = k > 0.01; if (k > 0.01) motes.u.uLit.value.copy(sun.color).multiplyScalar(k); }
    fx.update(h, v, ctx.mods.vehicle?.body, ex, Rr * (brakeOn ? 1 : head ? 0.22 : 0), dist); U.uEye.value.copy(camL); if (h > 0) U.uFilm.value = Math.min(1, U.uFilm.value + Math.min(3, Math.abs(v.speed ?? 0) * h) * (0.00011 + 0.00033 * U.uWet.value)); // clean to grimy in 8 km, in the wet in 2
    if (U.uSlip && h > 0 && U.uWet.value > 0.03) { const q = U.uSlip.value, s = Math.max(0, v.speed ?? 0), k = 0.35 + 0.65 * U.uRain.value, w = sstep(12.5, 21, s); q.x = (q.x + h * k * (0.07 + 0.004 * s)) % 50; q.y = (q.y + h * k * Math.min(1.1, 0.10 + 0.028 * s)) % 50; q.z = 1 - w; q.w = w; } // water that runs on the panels (SLIP in materials.js). 50 m = whole periods of every column
    if (!near) return;
    // instruments
    const back = Math.max(head ? 1 : 0, sstep(0.35, 0.8, night)) * (ig ? 1 : 0.0), k = cabin.mats, live = v.ignition; k.face.emissiveIntensity = (0.10 + back * 0.85) * ex; k.deco.emissiveIntensity = back * 0.95 * ex; k.needle.emissiveIntensity = (0.18 + back * 0.85) * ex; k.dyn.emissiveIntensity = (live ? 0.95 - 0.1 * night : 0.1) * ex; k.screen.emissiveIntensity = (live ? 0.85 - 0.22 * night : 0.02) * ex; U.uDome.value = forced?.dome ? ex : 0;
    // start-up: needles run up and back once in 0.8 s of real time (also behind a pause screen), then show the true values
    if (live && sweepT < SWEEP) sweepT += dt; else if (!live) sweepT = 0; const sw = live && sweepT < SWEEP ? Math.sin(Math.PI * sweepT / SWEEP) ** 2 : 0; U.uBack.value = back * ex; rpmS = damp(rpmS, live ? v.rpm : 0, 18, h || 0.016); kmhS = damp(kmhS, Math.abs(v.speed) * 3.6, 20, h || 0.016); cabin.needles(Math.max(rpmS, sw * 8000), Math.max(kmhS, sw * 220), live ? v.fuel : 0, live ? temp : 0);
    const st = ind === -1 ? 1 : ind === 1 ? -1 : 0; cabin.stalkL.rotation.z = -0.12 + st * 0.10; cabin.stalkR.rotation.z = 0.12 - (v.wipers | 0) * 0.06;
    slowT += dt; if (slowT > 0.1) { // canvases at 10 Hz at most, and only when their content changes
      slowT = 0; cabin.redline(ctx.mods.vehicle?.spec?.limiter); const t = env?.time ?? 12, hh = Math.floor(t) % 24, mm = Math.floor((t % 1) * 60), wet = U.uWet.value, tC = Math.round((env?.temperature ?? (15 + 9 * Math.sin((t - 9) / 24 * Math.PI * 2) - 5 * wet))); dyn.clock = `${two(hh)}:${two(mm)}`; dyn.temp = `${tC}°C`; dyn.gear = gearName(v.gear); dyn.kmh = String(Math.round(kmhS)); dyn.odo = `${48217 + Math.floor((v.odo ?? 0) / 1000)} km`; dyn.l = blinkOn && (ind === -1 || ind === 2); dyn.r = blinkOn && ind > 0; dyn.high = head > 1; dyn.low = head === 1; dyn.hb = v.handbrake > 0.1 || sw > 0; dyn.eng = Math.max(v.damage, own) > 0.35 || sw > 0; dyn.oil = !live || sw > 0; dyn.bat = !live || sw > 0; dyn.fuel = v.fuel < 0.12 || sw > 0; cabin.dyn.draw(dyn); cabin.screen.draw(v.pos, v.heading, dyn.clock, dyn.temp, back > 0.5);
    }
    // the earring swings with g-forces: damped pendulum in car space
    { const g0 = 9.81, l = 0.075, n = Math.max(1, Math.ceil(h / 0.006)), s = h / n, ax = -(v.gLat ?? 0) * g0, az = (v.gLon ?? 0) * g0; qi.copy(v.quat).invert(); P.set(0, -1, 0).applyQuaternion(qi); for (let i = 0; i < n && s > 0; i++) { pend.vx += s * ((ax + P.x * g0 - g0 * pend.x) / l - pend.vx * 1.9); pend.vz += s * ((az + P.z * g0 - g0 * pend.z) / l - pend.vz * 1.9); pend.x = clamp(pend.x + pend.vx * s, -0.9, 0.9); pend.z = clamp(pend.z + pend.vz * s, -0.9, 0.9); } cabin.charm.rotation.set(-pend.z, 0, pend.x); }
    if (inside) { E.copy(camL.distanceTo(EYE) < 0.35 ? camL : EYE).applyMatrix4(group.matrixWorld); if (booted) mirrors.update(E, camM, cam); }
  }
  await pause(S); update(0, 0); booted = true; if (ctx.quality.phone === true) shed(group, [...soft.map(o => o.g), G.tyre, G.spokes, G.screen, G.hull]); /* these are dented, or Nevia is built from them later */ return api;
}
