// Keyboard, gamepad and mouse. `state` holds smoothed analogue values; one-shot things go out as `action` events.
// steer: -1 left .. +1 right. lookX/lookY: right stick, -1..1 (right / up positive). dragX/dragY/wheel: mouse deltas in px, summed until the cameras take them.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, toward = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);
const HELD = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand', KeyB: 'back', KeyH: 'horn', ShiftLeft: 'boost', ShiftRight: 'boost', Enter: 'boost' };
/** in the helicopter Q and E push it sideways */ const FLYK = { KeyQ: 'sideL', KeyE: 'sideR' };
const PRESS = { KeyC: 'camera', KeyH: 'horn', KeyL: 'lights', KeyQ: 'indicatorL', KeyE: 'indicatorR', KeyX: 'hazards', KeyR: 'reset', KeyM: 'map', KeyP: 'report', KeyO: 'photo', KeyV: 'streetview', KeyF: 'interact', KeyT: 'wipers', KeyN: 'radio', KeyJ: 'crowd', Period: 'gearUp', Comma: 'gearDown', PageUp: 'gearUp', PageDown: 'gearDown' };
const PAD = { 1: 'interact', 3: 'camera', 4: 'gearDown', 5: 'gearUp', 8: 'map', 12: 'lights', 13: 'wipers', 14: 'indicatorL', 15: 'indicatorR' };   // 0 handbrake, 2 horn, 6/7 pedals, 9 pause, 11 look back
const QUIET = new Set(['indicatorL', 'indicatorR', 'hazards', 'wipers', 'map', 'radio', 'lights', 'interact', 'streetview', 'reset']), HOLD = 0.4;   // asleep in a race or drift session; R and View there: tap = putback, held = restart
const UI = 'button,a,input,select,textarea,label,[contenteditable],[role=dialog],[role=menu],[role=slider],[data-ui]';

import { keyRamp } from '../vehicle/phys/race.js'; import { REAL } from '../vehicle/phys/spec.js';
export async function create(ctx) {
  const state = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 0, shiftUp: false, shiftDown: false, lookX: 0, lookY: 0, lookBack: false, horn: false, boost: 0, /* the throttle as the player holds it, also while an override holds the car */ gas: 0, /* 1 = the wheel is turned by keys: only then the steering help works */ keys: 0, /* 1 = a thumb on the glass steers */ touch: 0, dragging: false, dragX: 0, dragY: 0, wheel: 0, device: 'keyboard' };
  const key = {}, subs = new Map(), padWas = []; let over = null, kThr = 0, kBrk = 0, kSteer = 0, brakeT = 0, padBack = false, padHorn = false, padReset = 0, padBoost = false, again = -1, padAgain = false, pointer = null, px = 0, py = 0, gamepad = null, rumbleT = 0, finger = null;
  const session = () => !!ctx.arcade?.active, real = () => ctx.mods.vehicle?.profile === 'real', arcade = () => ctx.mods.vehicle?.profile === 'arcade', act = name => { if (!session() || !QUIET.has(name)) fire(name); };
  const againDown = () => { if (again < 0) again = 0; }, againUp = () => { if (again >= 0 && again < HOLD && live() && session()) fire('putback'); again = -1; };
  // the power of the curve of stick and thumb. The racing car softens the middle itself below REAL.soft.to (phys/race.js): there the curve becomes a straight line, so the two do not add up. Drift, classic and the old car have no such middle: always 1.5
  const bend = () => { const V = ctx.mods.vehicle?.state, k = real() && !V.driftMode ? REAL.soft : null; if (!k) return 1.5; const t = clamp((Math.abs(V.speed) - k.from) / (k.to - k.from), 0, 1); return 1 + 0.5 * t * t * (3 - 2 * t); };
  const flying = () => ctx.mods.vehicle?.state?.flying === true;
  const live = () => !ctx.state.paused && ctx.state.started !== false;
  const inField = e => { const t = e?.target?.closest ? e.target : null, a = document.activeElement; return !!(t?.closest('input,select,textarea,[contenteditable]') || a?.matches?.('input,select,textarea,[contenteditable]') || a?.closest?.('[role=dialog],[role=menu]')); };
  const fire = (name, extra) => { const e = { name, ...extra }; if (name === 'gearUp') state.shiftUp = true; if (name === 'gearDown') state.shiftDown = true; subs.get(name)?.forEach(f => f(e)); ctx.events.emit('action', e); };
  const release = () => { again = -1; finger = null; for (const k in key) key[k] = false; if (state.horn) fire('horn', { down: false }); state.horn = false; };

  addEventListener('keydown', e => {
    if (e.code === 'Escape') { if (!e.repeat) fire('pause'); return; }
    if (inField(e) || !live() || e.metaKey || e.altKey) return;
    if (e.code === 'KeyR' && session() && !e.ctrlKey) { e.preventDefault(); if (!e.repeat) againDown(); return; }
    if (e.code === 'Enter' && !arcade()) return;
    const air = flying() ? FLYK[e.code] : undefined, held = air ?? HELD[e.code], press = air ? undefined : PRESS[e.code], ctrl = e.ctrlKey && !e.code.startsWith('Control');
    if (ctrl && !held) return;                                        // Ctrl+R, Ctrl+C and friends belong to the browser
    if (held || press) e.preventDefault(); if (held) { if (held === 'down' && !e.repeat) brakeT = 0; key[held] = true; state.device = 'keyboard'; }
    if (press && !e.repeat && !ctrl) { if (press === 'horn') { state.horn = true; fire('horn', { down: true }); } else act(press); }
  });
  addEventListener('keyup', e => { if (e.code === 'KeyR') againUp(); const h = HELD[e.code]; if (FLYK[e.code]) key[FLYK[e.code]] = false; if (h) key[h] = false; if (h === 'horn' && state.horn) { state.horn = false; fire('horn', { down: false }); } });
  addEventListener('blur', release); document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  addEventListener('pointerdown', e => { if (e.button > 2 || e.target?.closest?.(UI)) return; if (e.target !== ctx.canvas && e.target !== document.body && e.target !== document.documentElement && getComputedStyle(e.target).cursor === 'pointer') return; pointer = e.pointerId; px = e.clientX; py = e.clientY; state.dragging = true; });
  addEventListener('pointermove', e => { if (e.pointerId !== pointer) return; state.dragX += e.clientX - px; state.dragY += e.clientY - py; px = e.clientX; py = e.clientY; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId === pointer) { pointer = null; state.dragging = false; } });
  ctx.canvas.addEventListener('wheel', e => { e.preventDefault(); state.wheel += clamp(e.deltaY, -120, 120); }, { passive: false });
  ctx.canvas.addEventListener('contextmenu', e => e.preventDefault());
  ctx.events.on('impact', e => { if (e.speed > 1) rumble(clamp(e.speed / 12, 0.15, 1), 120 + 20 * Math.min(12, e.speed)); });

  function rumble(s, ms) { if (state.device !== 'gamepad' || ctx.settings.rumble === false) return; try { gamepad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: s * 0.6 })?.catch?.(() => {}); } catch { /* no motor */ } }
  function pad(dt) {
    const list = navigator.getGamepads?.() ?? []; gamepad = null; for (const p of list) if (p?.connected && p.mapping === 'standard') { gamepad = p; break; }
    state.lookX = state.lookY = 0; if (!gamepad) { padBack = padHorn = padBoost = false; if (padAgain) { padAgain = false; again = -1; } return null; }
    const b = i => gamepad.buttons[i]?.value ?? 0, dz = (v, d = 0.12) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d), ax = gamepad.axes;
    for (let i = 0; i < gamepad.buttons.length; i++) { const on = b(i) > 0.5; if (on && !padWas[i]) { if (i === 9) fire('pause'); else if (live() && i === 8 && session()) { padAgain = true; againDown(); } else if (live() && PAD[i]) act(PAD[i]); state.device = 'gamepad'; } padWas[i] = on; }
    if (padAgain && !padWas[8]) { padAgain = false; againUp(); }
    if (!live()) { padBack = padHorn = padBoost = false; return null; }
    // left stick held down for 0.6 s: back on the road. A hold, because the stick is easily pressed in while steering hard
    { const was = padReset; padReset = b(10) > 0.5 ? padReset + dt : 0; if (was < 0.6 && padReset >= 0.6 && !session()) { fire('reset'); rumble(0.4, 120); } }
    const s = dz(ax[0] ?? 0, 0.08), thr = dz(b(7), 0.03), brk = dz(b(6), 0.03); if (s || thr || brk) state.device = 'gamepad';
    state.lookX = dz(ax[2] ?? 0); state.lookY = -dz(ax[3] ?? 0); padBack = b(11) > 0.5; const x = b(2) > 0.5, horn = x && !arcade(); padBoost = x && arcade(); if (horn !== padHorn) { padHorn = horn; fire('horn', { down: horn }); }
    const v = ctx.mods.vehicle?.state; rumbleT -= dt; if (v && rumbleT <= 0) { const k = Math.max(v.scrape * 0.5, v.abs ? 0.25 : 0, Math.max(v.wheels[0].slip, v.wheels[1].slip) * 0.2); if (k > 0.05) { rumble(k, 110); rumbleT = 0.1; } }
    // A little more bite through the middle of the trigger, with the same full brake and reverse.
    const brake = timed() && v?.gear > 0 && v.speed > 1 ? brk + 0.12 * brk * (1 - brk) : brk;
    if (flying()) stick = { ahead: -dz(ax[1] ?? 0, 0.1), side: (b(5) > 0.5) - (b(4) > 0.5) };
    return state.device === 'gamepad' ? { s: Math.sign(s) * Math.pow(Math.abs(s), bend()), thr, brk: brake, hand: b(0) } : null;
  }
  function timed() { return session() || ctx.mods.game?.mission?.mode === 'trial'; }
  function update(step, dt) {
    if (again >= 0 && again < HOLD) { again += dt; if (!live() || !session()) again = -1; else if (again >= HOLD) fire('restart'); }
    for (const k of ['ahead', 'side', 'up', 'yaw']) state[k] = +over?.[k] || 0;
    if (over && !over.pedals) { state.keys = +over.keys || 0; for (const k of ['throttle', 'brake', 'steer', 'handbrake', 'clutch', 'boost', 'lookX', 'lookY']) state[k] = +over[k] || 0; state.lookBack = !!over.lookBack; state.horn = !!over.horn; return; }
    stick = null; const own = pad(dt), g = own ?? (live() ? finger : null); state.touch = g && !own ? 1 : 0; if (!live()) { finger = null; if (key.up || key.down || key.left || key.right || key.hand || state.horn) release(); }
    const t = step > 0 ? step : 0, v = Math.abs(ctx.mods.vehicle?.state?.speed ?? 0), fast = clamp((v - 5) / 25, 0, 1), Q = real(), A = arcade(), slide = A && ctx.mods.vehicle.state.drifting;
    // keys become pedals and a steering wheel: quick at parking speed, calmer when fast, always quicker back to the middle
    kThr = toward(kThr, key.up ? 1 : 0, t * (A ? 9 : key.up ? Q ? 6 : 4.5 : Q ? 10 : 8)); brakeT = key.down ? brakeT + t : 0;
    // Timed events keep a progressive pedal but skip the city car's 0.8 s wait at 60%.
    const gentle = !A && (ctx.settings.gentleBrake || ctx.mods.game?.mission?.def?.cargo);
    const competition = gentle && timed() && (ctx.mods.vehicle?.state?.gear ?? 1) > 0;
    const low = gentle && !competition && brakeT < 0.8 && (ctx.mods.vehicle?.state?.gear ?? 1) > 0;
    const goal = !key.down ? 0 : low ? 0.6 : 1;
    kBrk = toward(kBrk, goal, t * (!key.down ? 9 : competition ? 2 : gentle ? 1.6 : A ? 8 : Q ? 6 : 4)); const want = (key.right ? 1 : 0) - (key.left ? 1 : 0);
    const out = slide ? 7 : A ? 5.5 - 2 * fast : 3.6 - 1.7 * fast, back = slide ? 9 : A ? 8 - 1.5 * fast : 5.5 - 1.5 * fast; kSteer = Q ? keyRamp(kSteer, want, t, ctx.mods.vehicle.state) : toward(kSteer, want, t * (want === 0 || want * kSteer < 0 ? back : out));
    if (g) { state.throttle = Math.max(g.thr, kThr); state.brake = Math.max(g.brk, kBrk); state.steer = Math.abs(kSteer) > 0.01 ? kSteer : g.s; state.handbrake = Math.max(g.hand, key.hand ? 1 : 0); } else { state.throttle = kThr; state.brake = kBrk; state.steer = kSteer; state.handbrake = key.hand ? 1 : 0; }
    state.keys = g && Math.abs(kSteer) <= 0.01 ? 0 : 1; state.gas = state.throttle; state.boost = A && (key.boost || padBoost) ? 1 : 0; if (over) for (const k of ['throttle', 'brake', 'handbrake', 'boost']) state[k] = +over[k] || 0;     // an override with `pedals: true` leaves the steering wheel to the player
    if (flying() && live()) fly(g); state.lookBack = !!key.back || padBack; state.horn = !!key.horn || padHorn; pulse = pulse && (state.shiftUp || state.shiftDown); if (pulse) { state.shiftUp = state.shiftDown = false; pulse = false; } else if (state.shiftUp || state.shiftDown) pulse = true;
  }
  /** the helicopter: W, S ahead and back, A, D turn, Space and Shift up and down. Gamepad: left stick, triggers, shoulder buttons sideways. Thumbs: left one ahead and turn, right one up and down */
  function fly(g) {
    if (over) return; const lim = v => clamp(v, -1, 1), k = (a, b) => (key[a] ? 1 : 0) - (key[b] ? 1 : 0);
    state.ahead = lim(k('up', 'down') + (stick?.ahead ?? g?.v ?? 0)); state.yaw = lim(k('right', 'left') + (g?.s ?? 0)); state.side = lim(k('sideR', 'sideL') + (stick?.side ?? 0)); state.up = lim(k('hand', 'boost') + (g ? g.thr - g.brk : 0)); state.boost = state.handbrake = 0;
  }
  let pulse = false, stick = null;
  /** the thumbs (ui/touch.js): { s, thr, brk, hand } like a gamepad, null = no fingers there */
  const touch = o => { finger = o; if (o && (o.s || o.thr || o.brk || o.hand)) state.device = 'touch'; };
  /** a button on the glass does what its key does. 'again' = back on track: in a session tap = putback, held = restart; in free roam once at the press */
  const press = (name, down = true) => { if (name === 'pause') { if (down) fire('pause'); return; } if (name !== 'again') { if (down && live()) act(name); return; } if (!down) againUp(); else if (live()) { state.device = 'touch'; if (session()) againDown(); else act('reset'); } };
  return { state, update, rumble, touch, press, bend, onAction(name, fn) { if (!subs.has(name)) subs.set(name, new Set()); subs.get(name).add(fn); return () => subs.get(name).delete(fn); }, override(o) { over = o ? { ...o } : null; if (!o) { state.throttle = state.brake = state.steer = state.handbrake = state.clutch = state.boost = 0; kThr = kBrk = kSteer = 0; } }, get overridden() { return !!over; } };
}
