// Vehicle module: runs the rigid body at 240 Hz, publishes the interpolated pose and everything the car model, audio, HUD and game read.
//
// Conventions of `state` (see docs/ARCHITECTURE.md for the field list):
//  - pos/quat are the interpolated render pose; origin on the ground at the middle of the wheelbase. vel is the current velocity (m/s, world).
//  - steer (-1..1), steerAngle, wheels[].steer (rad), gLat (g), indicators: positive = RIGHT. In three.js a front wheel therefore gets rotation.y = -wheels[i].steer.
//  - wheels[].spin grows when rolling forward: rotation.x = -spin. It is continuous: never wrapped, no jump on reset or change of profile (the spoke blur is taken from its rate). wheels[].y is the hub height in car space, comp the bump travel from rest (m, + = up).
//  - throttle/brake are the pedals as pressed in the car (in reverse with the automatic they are swapped against the keys), so brake lights = state.brake > 0.02.
//  - Handling: `profile` 'classic' (jobs, school, old trials) or 'arcade' (free roam, races, drift). vehicle.arcade(true) forces arcade for a session, arcade(false) gives the choice back to settings.handling.
//    'real' = the racing car behind ?drive=real (REAL in phys/spec.js): takes the place of 'arcade' in free roam and races, no boost.
//  - drifting, driftAngle (deg, + = the car moves to the right of its nose), driftTime (s of the slide so far, transitions included), boost = strength really applied 0..1, boosting,
//    boostMeter 0..1 = the car's own small bar in free roam, null in a session (there the bar belongs to src/arcade).
//  - gLon + = accelerating. odo in metres. fuel and damage are writable (petrol station, repair shop).
import * as THREE from 'three';
import { spec, REAL, tuning, DRIVE, RAW, LINE_HELP, DRIFT_HELP } from './phys/spec.js';
import { CarBody, H } from './phys/body.js';
import { findRoadPose } from './phys/respawn.js';

export const START = { x: -180, z: 121, heading: 118.5 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, NONE = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 0, boost: 0 }, REST = { ...NONE, brake: 1, handbrake: 1 };

export async function create(ctx) {
  const body = new CarBody(ctx), S = ctx.settings ?? {}, events = ctx.events, ground = ctx.ground;
  const state = {
    pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), speed: 0, heading: 0, yawRate: 0, rpm: spec.idleRpm, gear: 1, throttle: 0, brake: 0, steer: 0, steerAngle: 0, handbrake: 0, clutch: 0, ignition: true,
    wheels: body.wheels.map(w => ({ x: w.x, y: w.q, z: w.z, comp: 0, steer: 0, spin: 0, slip: 0, load: w.F0, surface: 'road', contact: true })),
    gLat: 0, gLon: 0, damage: 0, odo: 0, fuel: 1, indicators: 0, headlights: 0, wipers: 0, horn: false, inWater: false, onDeck: false, surface: 'road',
    engineTorque: 0, abs: false, tc: false, scrape: 0, airborne: false, gearbox: 'auto', hold: false,
    profile: 'classic', drifting: false, driftAngle: 0, driftTime: 0, boost: 0, boosting: false, boostMeter: null,
  };
  const prev = { p: [0, 0, 0], q: [0, 0, 0, 1] }, opt = { auto: true, assists: true, ignition: true }, inp = { ...NONE };
  let acc = 0, cool = 0, lastHit = 0, waterT = 0, flipT = 0, stillT = 0, safeT = 0, hornT = 0, indTurn = 0, indArmed = false, lastHead = 0; const jam = { x: 0, z: 0, t: 0, ways: 0, air: 0 }, safe = { ...START, y: undefined }, tmp = {};
  let force = false; /** what sound and HUD read: the car that is driven now, with its own limiter */ const own = { ...spec, mass: REAL.mass ?? spec.mass, limiter: REAL.limiter ?? spec.limiter, redline: (REAL.limiter ?? spec.limiter) - 200 };
  /** which handling: a session decides first, then the mission (jobs, school and old trials were balanced for the classic car), then the setting */
  function handling() {
    const m = ctx.mods.game?.mission; let p = force ? 'arcade' : m ? m.def?.handling ?? 'classic' : S.handling ?? 'arcade', A = body.arcade, ses = !!ctx.arcade?.active; if (DRIVE && p === 'arcade') p = DRIVE; body.race.show = body.race.always || ses && ctx.arcade.kind === 'drift'; body.race.save = RAW ? 0 : clamp(+(S.driftHelp ?? DRIFT_HELP) || 0, 0, 1); state.driftMode = p === 'real' && body.race.show; body.setTune(tuning(p, body.race.show)); body.pt.town = p === 'real' && !ses && !body.race.show; state.profile = p; body.race.keys = ctx.mods.input?.state?.keys ? 1 : 0; body.race.help = clamp(+(S.steerHelp ?? 0.4) || 0, 0, 1) * (RAW ? 0 : 1); A.own = !ses; A.loose = !ses ? 0.5 : ctx.arcade.kind === 'drift' ? 1 : 0; guide(A, ses); body.race.line = RAW ? 0 : clamp(+(S.lineHelp ?? LINE_HELP) || 0, 0, 1); body.race.guide = body.race.keys && body.race.line > 0 ? A.guide : null;
  }
  /** in a session: where the line goes on ahead of the car, for the steering help and for the way out after a hit */
  const way = [0, 0];
  function guide(A, ses) {
    A.guide = null; const I = ctx.mods.input?.state; A.aid = I?.keys ? clamp(+(S.steerHelp ?? 0.4) || 0, 0, 1) : 0; const Q = ses ? ctx.mods.arcade?.session : null, B = Q?.B; if (!B?.p || Q.phase !== 'run' || !(Q.hint >= 0)) return;
    const i = Q.hint + Math.round((6 + Math.hypot(body.v[0], body.v[2]) * 0.55) / B.step), j = (B.loop ? i % B.n : Math.min(i, B.n - 1)) * 3, x = B.p[j] - body.p[0], z = B.p[j + 2] - body.p[2], l = Math.hypot(x, z); if (!(l > 2 && l < 70)) return; way[0] = x / l; way[1] = z / l; A.guide = way;
  }
  const snap = () => { for (const w of body.wheels) w.spin0 = w.spin; for (let i = 0; i < 3; i++) prev.p[i] = body.o[i]; for (let i = 0; i < 4; i++) prev.q[i] = body.q[i]; };

  /** Put the car on the surface at {x, z, heading (deg), y?, speed?}. y picks the layer (bridge or street below), speed (m/s) lets it roll on along its heading. Without argument: at rest at the start on the Riva. */
  function reset(pose) {
    if (flight?.on) flight.leave(); const P = pose ?? START, x = P.x, z = P.z, h = P.heading ?? state.heading, a = h * Math.PI / 180, fx = Math.sin(a), fz = -Math.cos(a), hint = (P.y ?? ground.heightAt(x, z)) + 0.5;
    const y0 = ground.sample(x, z, hint, tmp).y, at = (u, v) => { const g = ground.sample(x + fx * u - fz * v, z + fz * u + fx * v, y0 + 0.3, tmp); return Math.abs(g.y - y0) < 0.8 ? g.y : y0; };
    const t = spec.track / 2, l = spec.wheelbase / 2, fl = at(l, -t), fr = at(l, t), rl = at(-l, -t), rr = at(-l, t);
    const sl = (fl + fr - rl - rr) / 2 / spec.wheelbase, ss = (fr + rr - fl - rl) / 2 / spec.track; let nx = -(sl * fx - ss * fz), nz = -(sl * fz + ss * fx), ny = 1; const n = Math.hypot(nx, ny, nz); nx /= n; ny /= n; nz /= n;
    handling(); body.reset(); body.place(x, Math.max((fl + fr + rl + rr) / 4, Math.max(fl, fr, rl, rr) - 0.06), z, h, nx, ny, nz);
    for (let i = 0; i < 200; i++) { body.step(REST, opt); body.v[0] *= 0.94; body.v[1] *= 0.97; body.v[2] *= 0.94; }                                  // let springs and tyres take the load before the first frame
    body.v.fill(0); body.w.fill(0); body.hit.speed = 0; body.brokenList.length = 0; body.pt.revArmed = false; body.gLat = body.gLon = 0; if (P.speed > 0) body.roll(P.speed);
    acc = 0; waterT = flipT = stillT = 0; cool = 0; lastHit = 0; state.inWater = false; safeT = 0; if (!ground.sample(x, z, body.o[1] + 0.3, tmp).water) { safe.x = x; safe.y = body.o[1]; safe.z = z; safe.heading = h; } body.wheels.forEach((w, i) => { w.spin = state.wheels[i].spin; }); snap(); publish(0);
  }
  /** Back on the road: the nearest lane pose that is free of colliders, inside the map and faces the legal way (the way the car faced on a two-way street). Returns the pose. */
  function resetToRoad(from = body.o) {
    let [x, y, z] = from; if (!Number.isFinite(x + z)) { x = safe.x; y = safe.y; z = safe.z; }
    const p = findRoadPose(ctx, x, y ?? null, z, state.heading) ?? findRoadPose(ctx, safe.x, safe.y ?? null, safe.z, safe.heading) ?? START; reset(p); return p;
  }

  function publish(alpha) {
    const p = prev.p, o = body.o, q = prev.q, c = body.q, m = body.m; state.pos.set(p[0] + (o[0] - p[0]) * alpha, p[1] + (o[1] - p[1]) * alpha, p[2] + (o[2] - p[2]) * alpha);
    const s = q[0] * c[0] + q[1] * c[1] + q[2] * c[2] + q[3] * c[3] < 0 ? -1 : 1; state.quat.set(q[0] + (c[0] * s - q[0]) * alpha, q[1] + (c[1] * s - q[1]) * alpha, q[2] + (c[2] * s - q[2]) * alpha, q[3] + (c[3] * s - q[3]) * alpha).normalize();
    // velocity of the origin (not the centre of mass) so that cameras can lead or lag it consistently
    state.vel.set(body.v[0], body.v[1], body.v[2]); state.speed = -(body.v[0] * m[6] + body.v[1] * m[7] + body.v[2] * m[8]); if (Math.abs(state.speed) < 0.004) state.speed = 0;
    state.heading = (Math.atan2(-m[6], m[8]) * 180 / Math.PI + 360) % 360; state.yawRate = -(body.w[0] * m[3] + body.w[1] * m[4] + body.w[2] * m[5]);
    const pt = body.pt; state.rpm = pt.rpm; state.gear = pt.gear; state.throttle = opt.ignition ? body.ped.throttle : 0; state.brake = body.ped.brake; state.steer = body.steerNorm; state.steerAngle = body.delta; state.handbrake = inp.handbrake; state.clutch = 1 - pt.engage; state.engineTorque = pt.torque;
    state.gLat = body.gLat; state.gLon = body.gLon; state.abs = body.absOn; state.tc = pt.tc < 0.9; state.scrape = body.scrape; state.hold = pt.hold > 0.3; state.inWater = body.water; let ground = 0;
    for (let i = 0; i < 4; i++) { const w = body.wheels[i], t = state.wheels[i]; t.y = w.q; t.comp = w.comp; t.steer = w.steer; t.spin = w.spin0 + (w.spin - w.spin0) * alpha; t.slip = w.slip; t.load = w.load; t.surface = w.surface; t.contact = w.contact; if (w.contact) ground++; }
    // for the tyre sound of the racing car: how far the tyres of an axle are. Slip over the slip at which they give most, along and across together, weighted by load: 1 = the limit, more = past it, 0 = in the air or standing still
    if (body.Q) { const W = body.wheels, of = i => { const a = W[i], b = W[i + 1], x = a.contact ? a.load : 0, y = b.contact ? b.load : 0; return x + y > 1 && (Math.abs(state.speed) > 0.5 || Math.abs(a.w) > 2 || Math.abs(b.w) > 2) ? (a.ro * x + b.ro * y) / (x + y) : 0; }; state.gripF = of(0); state.gripR = of(2); } else state.gripF = state.gripR = undefined;
    const A = body.A, flat = Math.hypot(body.v[0], body.v[2]); state.driftAngle = flat > 2 && state.speed > 0 ? Math.atan2(body.v[0] * m[0] + body.v[1] * m[1] + body.v[2] * m[2], state.speed) * 180 / Math.PI : 0; const slides = ground > 1 && flat > 4.5 && Math.abs(state.driftAngle) > (state.drifting ? 8 : 12);
    state.drifting = A ? A.on && (slides || state.drifting && A.time - A.seen < 0.5) : slides; if (A && slides) A.seen = A.time; state.boost = A ? A.force : 0; state.boosting = !!A && A.boosting && A.force > 0.05; state.boostMeter = A && A.own ? A.meter : null;
    state.airborne = ground === 0; state.onDeck = body.wheels[0].deck || body.wheels[3].deck; state.surface = body.wheels[0].surface;
  }

  function hit(dt) {
    cool -= dt; const h = body.hit;
    for (let i = 0; i < body.brokenList.length; i += 2) { const o = body.brokenList[i], s = body.brokenList[i + 1]; try { o.onHit?.(o, s); } catch (e) { console.error('[onHit]', e); } const A = body.A || body.Q; if (A) { if (!o.race) gone.push(o); events.emit('broken', { x: o.x, y: state.pos.y, z: o.z, kind: o.kind, vx: body.v[0], vz: body.v[2], obj: o }); } events.emit('impact', { speed: A ? Math.min(9, s * 0.4) : s, x: o.x, y: state.pos.y + 0.4, z: o.z, nx: h.nx, nz: h.nz, kind: o.kind, obj: o, broke: true }); hurt(s * (A ? 0.15 : 0.35)); lastHit = s; cool = 0.2; }
    if (h.speed > 0.7 && !(body.brokenList.length && h.obj?.off) && (cool <= 0 || h.speed > lastHit * 1.5 + 1)) { events.emit('impact', { speed: h.speed, x: h.x, y: h.y, z: h.z, nx: h.nx, nz: h.nz, kind: h.kind, obj: h.obj }); hurt(h.speed); lastHit = h.speed; cool = body.arcade.turnT > 0 ? 0.6 : 0.25; if (h.speed > 3) body.pullSide = h.nx * body.m[0] + h.nz * body.m[2] > 0 ? -1 : 1; }
    body.brokenList.length = 0; h.speed = 0;
  }
  function hurt(v) { if (body.A || body.Q) v *= 0.55; if (v > 3) state.damage = clamp(state.damage + 0.42 * Math.pow((v - 3) / 14, 1.4), 0, 1); }

  function indicators() {
    let d = state.heading - lastHead; lastHead = state.heading; if (d > 180) d -= 360; else if (d < -180) d += 360; const k = state.indicators; if (k !== 1 && k !== -1) { indTurn = 0; indArmed = false; return; }
    indTurn = Math.max(0, indTurn + d * k); if (state.steerAngle * k > 0.2 || indTurn > 28) indArmed = true; if (indArmed && indTurn > 12 && state.steerAngle * k < 0.045) { state.indicators = 0; indTurn = 0; indArmed = false; }
  }
  const act = {
    indicatorL() { if (flight?.on) return; state.indicators = state.indicators === -1 ? 0 : -1; indTurn = 0; indArmed = false; }, indicatorR() { if (flight?.on) return; state.indicators = state.indicators === 1 ? 0 : 1; indTurn = 0; indArmed = false; }, hazards() { if (flight?.on) return; state.indicators = state.indicators === 2 ? 0 : 2; },
    lights() { state.headlights = (state.headlights + 1) % 3; }, wipers() { state.wipers = (state.wipers + 1) % 3; }, horn(e) { if (e.down === undefined) hornT = 0.35; }, reset() { if (!ctx.arcade?.active && !ctx.crowd?.racing && !flight?.on) resetToRoad(); },
    gearUp() { if (!opt.auto && body.pt.gear < 5) body.pt.shift(body.pt.gear + 1); }, gearDown() { const g = body.pt.gear; if (!opt.auto && g > -1 && (g > 0 || state.speed < 2)) body.pt.shift(g - 1); },
  };
  /** what the arcade car broke off stands again when a session starts, starts again or ends */
  const gone = [], mend = () => { if (!gone.length) return; const list = gone.splice(0); for (const o of list) o.off = false; events.emit('mended', { list }); };
  events.on('race', e => { if (e?.phase === 'grid' || e?.phase === 'restart' || e?.phase === 'quit') mend(); });
  events.on('action', e => { if (act[e.name] && !ctx.state.paused) act[e.name](e); });

  // ---- the helicopter of free roam (heli.js): it writes `state` itself while it flies, the body of the car waits
  let flight = null, asked = 0;
  const mayFly = () => { const G = ctx.mods.game; return G?.mode === 'free' && !G.mission && !G.racing && !ctx.arcade?.active; };
  /** into the helicopter, a few metres above the car. Answers 'ok', 'roof' (no room above) or 'no' (not in free roam, or the file did not come) */
  async function fly() {
    if (!mayFly()) return 'no'; if (flight?.on) return 'ok'; const me = ++asked; if (!flight) { try { const { createFlight } = await import('./heli.js'); flight ??= createFlight(ctx, state); } catch (e) { console.error('[heli]', e); return 'no'; } if (me !== asked || !mayFly()) return 'no'; }
    if (!flight.room()) return 'roof'; flight.enter(); return 'ok';
  }
  /** back into the car: it stands on the nearest road below */
  function land() { asked++; if (!flight?.on) return; const p = state.pos, y = ground.sample(p.x, p.z, p.y + 1, tmp).y; flight.leave(); resetToRoad([p.x, y, p.z]); }

  function update(step) {
    if (flight?.on) { if (!mayFly()) land(); else { if (step > 0) flight.update(step); return; } }
    if (!(step > 0)) return; const I = ctx.mods.input?.state ?? NONE; for (const k in NONE) { const v = +I[k]; inp[k] = Number.isFinite(v) ? clamp(v, k === 'steer' ? -1 : 0, 1) : 0; }
    handling(); opt.auto = S.gearbox !== 'manual'; opt.assists = S.assists !== false && !RAW; opt.ignition = state.ignition && state.fuel > 0; state.damage = clamp(+state.damage || 0, 0, 1); opt.damage = state.damage; state.gearbox = opt.auto ? 'auto' : 'manual';
    acc += Math.min(step, 0.25); let n = 0; body.fuelBurn = 0;
    const most = inp.boost > 0 && inp.boost < 1 ? inp.boost * Math.floor((acc + 1e-9) / H) : 9e9; // input.boost between 0 and 1 = it ends inside this frame: full strength for that share of the steps
    while (acc >= H - 1e-9) { snap(); inp.boost = +(most > 8e9 ? inp.boost : n < most - 0.5); body.step(inp, opt); acc -= H; n++; if (!Number.isFinite(body.p[0] + body.p[1] + body.p[2] + body.v[0] + body.v[1] + body.v[2] + body.w[0] + body.w[1] + body.w[2] + body.q[3])) { console.error('vehicle: non-finite state, reset'); state.faults = (state.faults ?? 0) + 1; body.o[0] = NaN; resetToRoad(); return; } }
    if (acc < 0) acc = 0;
    publish(acc / H); state.driftTime = state.drifting ? state.driftTime + n * H : 0; state.odo += Math.abs(state.speed) * n * H; state.fuel = Math.max(0, state.fuel - body.fuelBurn / spec.tank); hornT -= step; state.horn = !!I.horn || hornT > 0; if (n) hit(step); indicators();
    // recovery: water, roof, below the world
    if (body.water) { if (!waterT) events.emit('splash', { x: state.pos.x, y: state.pos.y, z: state.pos.z, speed: Math.hypot(state.vel.x, state.vel.y, state.vel.z) }); waterT += step; if (waterT >= 2) { const s = [safe.x, safe.y, safe.z]; resetToRoad(s); events.emit('respawn', { reason: 'water' }); } return; }
    if (body.uy < 0.35) { /* on its side or roof: back on the road after 2 s of lying nearly still, after 5 s in any case */ flipT += step; stillT = Math.hypot(state.vel.x, state.vel.y, state.vel.z) < 2 ? stillT + step : 0; if (stillT > 2 || flipT > 5) { resetToRoad(); events.emit('respawn', { reason: 'flipped' }); } } else flipT = stillT = 0;
    // jammed or beached: the driver has tried for a while (both ways, or with a driven wheel in the air) and the car has not moved a metre
    if (Math.hypot(state.pos.x - jam.x, state.pos.z - jam.z) > 1) { jam.x = state.pos.x; jam.z = state.pos.z; jam.t = jam.ways = jam.air = 0; }
    else if (state.throttle > 0.4 && !state.handbrake) { jam.t += step; jam.ways |= state.gear < 0 ? 1 : 2; if (!body.wheels[0].contact || !body.wheels[1].contact) jam.air += step; if ((jam.ways === 3 && jam.t > (body.A ? 3 : 6)) || jam.air > (body.A ? 1.5 : 3)) { jam.t = jam.ways = jam.air = 0; resetToRoad(); events.emit('respawn', { reason: 'stuck' }); return; } }
    const g = ground.sample(state.pos.x, state.pos.z, state.pos.y, tmp); if (!g.water && state.pos.y < g.y - 2.5 && state.pos.y < ground.heightAt(state.pos.x, state.pos.z) - 2.5) { state.faults = (state.faults ?? 0) + 1; resetToRoad([safe.x, safe.y, safe.z]); events.emit('respawn', { reason: 'fell' }); return; }
    if ((safeT += step) > 0.5 && body.grounded === 4 && body.uy > 0.8 && !g.water) { safeT = 0; safe.x = state.pos.x; safe.y = state.pos.y; safe.z = state.pos.z; safe.heading = state.heading; }
  }
  /** a clock starts with the next update: drop the unfinished part of a step, so the run is the same at every frame rate. The car must be standing */
  function align() { snap(); acc = 0; publish(0); }
  reset(); lastHead = state.heading;
  return { fly, land, get flight() { return flight?.on ? flight : null; }, state, get spec() { return body.tn === REAL ? own : spec; }, mend, reset, resetToRoad, align, update, body, /** true: arcade handling whatever the setting says; false: back to the setting */ arcade(on) { force = !!on; handling(); }, get profile() { return state.profile; } };
}
