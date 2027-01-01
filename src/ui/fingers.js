// What the thumbs do on glass, without any page: positions in css pixels in, steering and pedals out. Drawn and fed by touch.js, tested by tools/test_fingers.mjs.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, toward = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);
export const REACH = 72, DEAD = 0.06, POW = 1.5, BACK = 7, PRESS = 11, LIFT = 14;   // px from the middle to full lock; dead zone; the curve of the gamepad stick; 1/s back to the middle; 1/s of the pedals
/** thumb offset -1..1 to steering -1..1: dead zone, then the same curve as the stick */
export const curve = (x, pow = POW) => { const a = Math.min(1, Math.abs(x)); return a <= DEAD ? 0 : Math.sign(x) * Math.pow((a - DEAD) / (1 - DEAD), pow); };
/** height of the finger on a pedal (0 = lower edge, 1 = upper edge) to 0.25..1: the upper half is the full pedal, so nobody loses time by a sloppy thumb */
export const pedal = h => clamp(0.25 + 0.75 * h / 0.5, 0.25, 1);
const has = (r, x, y) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

export class Fingers {
  /** pads: { gas, brake, hand } each { x, y, w, h } in css px */
  constructor() { this.pow = POW; this.pads = {}; this.ids = new Map(); this.out = { s: 0, thr: 0, brk: 0, hand: 0 }; this.wheel = null; /** the helicopter: the left thumb also goes up and down (out.v) */ this.air = false; }
  get any() { return this.ids.size > 0; }
  steerDown(id, x, y) { if (this.wheel) return false; this.wheel = { id, x0: x, y0: y, x, y }; this.ids.set(id, 'wheel'); return true; }
  pedalDown(id, x, y) { this.ids.set(id, { on: this._pad(x, y) ?? 'gas', x, y }); }
  move(id, x, y) {
    const f = this.ids.get(id); if (!f) return;
    if (f === 'wheel') { const w = this.wheel; w.x = x; w.y = y; if (this.air) { if (y - w.y0 > REACH) w.y0 = y - REACH; else if (y - w.y0 < -REACH) w.y0 = y + REACH; } if (x - w.x0 > REACH) w.x0 = x - REACH; else if (x - w.x0 < -REACH) w.x0 = x + REACH; return; }   // the rail follows a thumb that went too far: the way back starts at once
    f.x = x; f.y = y; f.on = this._pad(x, y) ?? f.on;   // a thumb may slide from one pedal to the next; beside them it keeps the last one
  }
  up(id) { if (this.ids.get(id) === 'wheel') this.wheel = null; this.ids.delete(id); }
  /** the fingers that are still on the glass (event.touches): every other one is let go, whatever became of its own up event */
  keep(ids) { for (const id of [...this.ids.keys()]) if (!ids.has(id)) this.up(id); }
  clear() { this.ids.clear(); this.wheel = null; Object.assign(this.out, { s: 0, thr: 0, brk: 0, hand: 0 }); }
  _pad(x, y) { for (const k in this.pads) if (has(this.pads[k], x, y)) return k; return null; }
  /** values of this frame; dt in s of real time */
  read(dt) {
    const o = this.out, w = this.wheel, want = { gas: 0, brake: 0, hand: 0 };
    for (const f of this.ids.values()) if (f !== 'wheel') { const r = this.pads[f.on]; want[f.on] = Math.max(want[f.on], f.on === 'hand' || !r ? 1 : pedal((r.y + r.h - f.y) / r.h)); }
    if (this.air) o.v = w ? -curve((w.y - w.y0) / REACH, 1.2) : 0; else if (o.v !== undefined) delete o.v;
    o.s = w ? curve((w.x - w.x0) / REACH, this.pow) : toward(o.s, 0, BACK * dt);
    o.thr = toward(o.thr, want.gas, (want.gas < o.thr ? LIFT : PRESS) * dt); o.brk = toward(o.brk, want.brake, (want.brake < o.brk ? LIFT : PRESS) * dt); o.hand = want.hand; return o;
  }
}