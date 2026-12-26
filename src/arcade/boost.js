// The one resource of the arcade modes (docs/ARCADE.md 4.5). Pure: no DOM, no three.js. Events go out through emit(family, data).
export const B = {
  full: 100, drain: 31, min: 8, start: 20,
  slide: 24, near: 12, wall: 9, gate: 33, row: 48, rowAt: 5, perfect: 30, clip: 10, grade: { C: 0, B: 10, A: 20, S: 35 },
  hit: 10, crash: 25, cut: 0.6,
};
export class Boost {
  constructor(emit) { this.emit = emit; this.reset(0); }
  /** off = this run has no boost: nothing fills, nothing burns, no event (races) */
  reset(n = B.start, off = false) { this.off = off; if (off) n = 0; this.n = n; this.on = false; this.cutT = 0; this.lock = false; this.was = false; this.fullSaid = n >= B.full; this.used = 0; this.got = {}; }
  /** one-off: goes out as an event. extra: {side, name...} for texts and sound */
  gain(n, why, extra) { if (!(n > 0) || this.off) return; this._add(n, why); this.emit('boost', { phase: 'gain', n, why, ...extra }); }
  /** continuous (sliding, wall ride): silent */
  flow(n, why) { if (n > 0 && !this.off) this._add(n, why); }
  _add(n, why) { this.got[why] = (this.got[why] ?? 0) + Math.min(n, B.full - this.n); this.n = Math.min(B.full, this.n + n); if (this.n >= B.full) { if (!this.fullSaid) { this.fullSaid = true; this.emit('boost', { phase: 'full' }); } } else if (this.n < B.full * 0.9) this.fullSaid = false; }
  hit(speed) {
    if (speed < 3 || this.off) return; this.n = Math.max(0, this.n - (speed > 7 ? B.crash : B.hit)); this.fullSaid = false;
    if (speed > 7) { this.cutT = B.cut; if (this.on) { this.on = false; this.lock = true; } this.emit('boost', { phase: 'cut' }); }
  }
  stop() { if (this.on) { this.on = false; this.emit('boost', { phase: 'off', left: this.n }); } }
  /** want = the button; returns the strength for the coming dt seconds. The last drops give a fraction, so the frame rate does not change the energy spent */
  update(dt, want) {
    if (this.off) return 0;
    this.cutT = Math.max(0, this.cutT - dt); const press = want && !this.was; this.was = want; if (!want) this.lock = false;
    if (!want || this.cutT > 0) { this.stop(); return 0; }
    if (!this.on) { if (this.lock && this.n < 25) return 0; if (this.n < B.min) { if (press) this.emit('boost', { phase: 'empty' }); this.lock = true; return 0; } this.on = true; this.lock = false; this.emit('boost', { phase: 'on' }); }
    const need = B.drain * dt, k = need > 0 ? Math.min(1, this.n / need) : 1; this.n = Math.max(0, this.n - need); this.used += dt * k; if (this.n < B.full * 0.9) this.fullSaid = false;
    if (this.n <= 0) { this.on = false; this.lock = true; this.emit('boost', { phase: 'empty' }); }
    return k;
  }
}
