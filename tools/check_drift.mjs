// node tools/check_drift.mjs — real input ramps and 240 Hz tyres on a flat, empty road.
import assert from 'node:assert/strict';
import { Colliders } from '../src/core/collide.js';
import { Emitter } from '../src/core/events.js';
import { create as input } from '../src/vehicle/input.js';
import { create as vehicle } from '../src/vehicle/physics.js';

const events = {}, pad = { connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0 })) };
globalThis.addEventListener = (name, f) => { events[name] = f; };
globalThis.document = { addEventListener() {} };
let gamepad = false;
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => gamepad ? [pad] : [] }, configurable: true });
const ctx = {
  mods: {}, settings: { gentleBrake: true }, state: { started: true }, events: new Emitter(),
  canvas: { addEventListener() {} }, colliders: new Colliders(), shared: { uWet: { value: 0 } },
  arcade: { active: true, kind: 'drift' },
  ground: {
    heightAt: () => 0,
    sample(x, z, hint, out = {}) {
      return Object.assign(out, { y: 0, nx: 0, ny: 1, nz: 0, surface: 'road', grip: 1, deck: false, edge: -1, water: false });
    },
  },
};
const I = ctx.mods.input = await input(ctx), V = ctx.mods.vehicle = await vehicle(ctx), v = V.state;
const pressed = new Set();
function key(code, down) {
  if (pressed.has(code) === down) return;
  if (down) pressed.add(code); else pressed.delete(code);
  events[down ? 'keydown' : 'keyup']({ code, preventDefault() {} });
}
function start(mode, kmh, padOn, wet = 0) {
  gamepad = padOn;
  for (const code of pressed) key(code, false);
  I.override(null);
  I.state.device = gamepad ? 'gamepad' : 'keyboard';
  I.state.keys = +!gamepad;
  ctx.arcade.active = mode === 'drift' || mode === 'race';
  ctx.arcade.kind = ctx.arcade.active ? mode : null;
  ctx.mods.game = { mission: mode === 'trial' ? { mode } : null };
  ctx.shared.uWet.value = wet;
  V.reset({ x: 0, z: 0, heading: 0, speed: kmh / 3.6 });
  assert.equal(v.driftMode, mode === 'drift');
}
function frame(steer, gas, hand, brake = 0, dt = 1 / 60) {
  if (gamepad) {
    pad.axes[0] = steer; pad.buttons[0].value = +hand; pad.buttons[7].value = gas; pad.buttons[6].value = brake;
  } else {
    key('KeyD', steer > 0); key('KeyA', steer < 0); key('KeyW', gas > 0); key('Space', !!hand); key('KeyS', brake > 0);
  }
  I.update(dt, dt);
  V.update(dt);
  assert.ok(!v.faults && Number.isFinite(v.speed));
}

// Turn, pull the handbrake for 200 ms, release both and power out. Make the
// correction on the first frame past 25 degrees, then measure one second later.
function corner(padOn, counter = 0, duration = 1, gas = 1, kmh = 70, wet = 0, side = 1, fps = 60) {
  start('drift', kmh, padOn, wet);
  const angle = () => -side * v.driftAngle;
  for (let i = 0; i < fps * 3 && angle() < 25; i++) {
    const t = i / fps;
    frame(t < 0.4 ? side : 0, +(t >= 0.4), t >= 0.2 && t < 0.4, 0, 1 / fps);
  }
  assert.ok(angle() >= 25, 'failed to initiate');
  for (let i = 0; i < fps; i++) {
    frame(i / fps < duration ? -side * counter : 0, gas, false, 0, 1 / fps);
    if (counter === 0 && gas === 1) {
      assert.ok(angle() > 19 && angle() < 39, 'lost control of a steady drift');
      assert.ok(!v.tc, 'power cut during a controlled drift');
    }
  }
  return +angle().toFixed(1);
}
const taps = [0.15, 0.20, 0.25].map(t => corner(false, 1, t));
const stick = [0.40, 0.45, 0.50].map(s => corner(true, s));
const throttle = [0, 0.50, 0.75, 1].map(g => corner(true, 0, 1, g));
console.log('Slide angle at +1 s', { taps, stick, throttle });
for (const [a, b, c] of [taps, stick]) assert.ok(a > b && b > c && a - c < 10 && c > 20);
assert.ok(Math.abs(throttle[0]) < 4 && throttle[1] > 4 && throttle[1] < throttle[2] && throttle[2] < throttle[3]);
for (const padOn of [false, true]) {
  for (const side of [-1, 1]) {
    for (const wet of [0, 0.3, 1]) for (const speed of [60, 70, 80]) {
      const a = corner(padOn, 0, 1, 1, speed, wet, side);
      assert.ok(a > 23 && a < 36, 'steady angle ' + a);
    }
    assert.ok(corner(padOn, 1, 0.9, 1, 70, 0, side) < -3, 'held input should switch sides');
    assert.ok(Math.abs(corner(padOn, 0, 1, 0, 70, 0, side)) < 4, 'lift should straighten');
  }
  for (const fps of [30, 120]) corner(padOn, 0, 1, 1, 70, 0, 1, fps);
}
function stop(mode, padOn = false) {
  start(mode, 100, padOn);
  for (let i = 0; i < 360 && v.speed > 0.05; i++) frame(0, 0, false, 1);
  assert.ok(Math.abs(v.speed) < 0.1);
  return +(-v.pos.z).toFixed(1);
}
const race = stop('race'), trial = stop('trial'), trigger = stop('race', true), city = stop('free');
console.log('100–0 km/h, metres', { race, trial, trigger, city });
assert.ok(race > 35 && race < 39 && trial > 42 && trial < 46);
assert.ok(trigger > 31 && trigger < 35 && city > 40 && city < 42);

// Half trigger after the pad's 3% dead zone. Compare at the same road speed.
for (const mode of ['race', 'trial', 'free']) {
  start(mode, 70, true);
  frame(0, 0, false, 0.515);
  assert.ok(Math.abs(I.state.brake - (mode === 'free' ? 0.5 : 0.53)) < 1e-6);
}
