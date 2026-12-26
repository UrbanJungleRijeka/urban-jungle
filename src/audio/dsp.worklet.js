// Continuous sound sources as plain kernels: no imports, so the same file runs in the AudioWorklet, in Node tests and in the
// ScriptProcessor fallback. render(outputs, params, n): outputs[k][0] is mono, params[name][0] is the k-rate value.
const TAU = Math.PI * 2, clamp = (x, a, b) => x < a ? a : x > b ? b : x;

class Rng { constructor(s) { this.s = s >>> 0 || 1; } u() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s >>> 0; return this.s / 4294967296; } b() { return this.u() * 2 - 1; } }

/** State variable filter (TPT): stable while its frequency moves. */
class SVF {
  constructor() { this.i1 = this.i2 = this.lp = this.bp = this.hp = 0; this.a1 = this.a2 = this.a3 = this.k = 1; }
  set(f, q, sr) { const g = Math.tan(Math.PI * clamp(f, 10, sr * 0.45) / sr); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  run(x) {
    const v3 = x - this.i2, v1 = this.a1 * this.i1 + this.a2 * v3, v2 = this.i2 + this.a2 * this.i1 + this.a3 * v3;
    this.i1 = 2 * v1 - this.i1; this.i2 = 2 * v2 - this.i2; this.lp = v2; this.bp = v1 * this.k; this.hp = x - this.k * v1 - v2; return this.lp;
  }
}
/** Pipe with a lossy, inverting open end. */
class Pipe {
  constructor(sec, refl, damp, sr) { this.n = Math.max(2, Math.round(sec * sr)); this.d = new Float32Array(this.n); this.i = 0; this.r = refl; this.c = damp; this.z = 0; }
  run(x) { const o = this.d[this.i]; this.z += (o - this.z) * this.c; const y = x + this.r * this.z; this.d[this.i] = y; if (++this.i === this.n) this.i = 0; return y; }
}

/** 4-cylinder four-stroke. out0 = exhaust, out1 = intake + valve gear. Firing frequency = rpm / 60 * 2. */
export class Engine {
  static key = 'uj-engine'; static outs = 2;
  static params = { rpm: 0, load: 0, run: 0, limit: 6400, cut: 0, bite: 0, over: 0, mesh: 0, whine: 0 };   // cut = ignition cut of a gear change, bite = 0 road car .. 1 open pipe, over = how hard the engine holds the car back, mesh / whine = pitch and strength of the gears under load
  constructor(sr) {
    this.sr = sr; this.r = new Rng(7331); this.ph = 0; this.rpm = 0; this.load = 0; this.run = 0; this.wob = 0; this.wobT = 0; this.wobN = 0;
    this.off = [0, 0.0022, -0.0018, 0.0012]; this.var = [1, 0.89, 1.07, 0.95]; this.fired = [false, false, false, false];
    this.t = new Float64Array(4).fill(1); this.amp = new Float64Array(4); this.w = new Float64Array(4).fill(0.002); this.rough = new Float64Array(4);
    this.head = [0.0019, 0.00225, 0.0021, 0.0024].map(s => new Pipe(s, -0.42, 0.45, sr));
    this.box = new Pipe(0.0034, -0.46, 0.3, sr); this.tail = new Pipe(0.0127, -0.3, 0.16, sr);
    this.muf = new SVF(); this.hiss = new SVF(); this.inA = new SVF(); this.inB = new SVF(); this.tick = new SVF();
    this.tick.set(3400, 1.4, sr); this.dc = 0; this.dcx = 0; this.dc2 = 0; this.cut = 0; this.tickE = 0; this.tickK = -1; this.nlp = 0; this.pop = 0; this.off1 = 0; this.bi = 0; this.ov = 0; this.wh = 0; this.mf = 0; this.mp = 0;
  }
  render(out, p, n) {
    const sr = this.sr, r = this.r, A = out[0][0], B = out[1][0], limit = p.limit[0], kS = 1 - Math.exp(-1 / (0.012 * sr)), kR = 1 - Math.exp(-1 / (0.05 * sr)), kW = 1 - Math.exp(-1 / (0.09 * sr)), kC = 1 - Math.exp(-1 / (0.003 * sr)), bi = this.bi += (p.bite[0] - this.bi) * 0.02, ov = this.ov += (p.over[0] - this.ov) * 0.04;
    if (p.run[0] < 0.001 && this.run < 0.0005) { A.fill(0); B.fill(0); this.rpm = p.rpm[0]; return; }
    const rpm0 = this.rpm, ld0 = this.load, hot = clamp((limit - 6500) / 900, 0, 1);       // an engine that likes revs (limiter 7400) must not get quieter towards the top; up to 6500 nothing changes
    this.muf.set(520 + 420 * ov + 1500 * ld0 * (1 + 0.9 * bi) + rpm0 * (0.16 + 0.1 * bi), 0.65 + 0.2 * bi, sr); this.hiss.set(900 + rpm0 * 0.22, 0.8, sr);
    this.inA.set(190 + rpm0 * 0.045, 1.6, sr); this.inB.set(620 + rpm0 * 0.13, 1.1, sr);
    for (let i = 0; i < n; i++) {
      this.rpm += (p.rpm[0] - this.rpm) * kS; this.load += (p.load[0] - this.load) * kR; this.run += (p.run[0] - this.run) * kR; this.off1 += (p.cut[0] - this.off1) * kC;
      const R = this.rpm, L = clamp(this.load, 0, 1), idle = clamp((1500 - R) / 700, 0, 1), hi = clamp(R / 6200, 0, 1.15);
      // slow irregular lope at idle, a trace of it everywhere so that no steady tone ever stands still
      if (--this.wobN <= 0) { this.wobT = r.b(); this.wobN = (0.07 + 0.16 * r.u()) * sr; }
      this.wob += (this.wobT - this.wob) * kW;
      const cyc = Math.max(0, R + this.wob * (3 + R * 0.0016 + idle * 24)) / 120, dt = 1 / sr;
      this.ph += cyc * dt; if (this.ph >= 1) { this.ph -= 1; this.fired[0] = this.fired[1] = this.fired[2] = this.fired[3] = false; }
      if (this.cut > 0) this.cut -= dt; else if (R > limit - 45 && L > 0.4) this.cut = 0.075;
      const alive = clamp((R - 180) / 350, 0, 1) * this.run;
      let ex = 0;
      for (let c = 0; c < 4; c++) {
        if (!this.fired[c] && this.ph >= c * 0.25 + 0.01 + this.off[c]) {
          this.fired[c] = true; let a = (0.3 + 0.7 * Math.pow(L, 0.8)) * (0.62 + 0.38 * hi) * this.var[c] * (1 + r.b() * (0.05 + idle * 0.2)), rough = 0.05 + 0.2 * L, w = 0.00052 + 0.0105 / Math.max(6, cyc * 4) * 0.55 - 0.00018 * L;
          if (this.off1 > 0.4) { a *= 0.1; if (R > 3400 && r.u() < 0.16 * (0.4 + bi)) { a = 0.45 + 0.4 * r.u(); rough = 0.7; } } else if (this.cut > 0.03) a *= 0.08;                                                        // ignition cut at the limiter
          else if (L < 0.05 && R > 2100) {                                                       // overrun: thin pulses and unburnt mixture popping in the pipe
            const f = clamp((R - 2100) / 2600, 0, 1); a *= 0.62; if (r.u() < 0.05 + 0.13 * f) { a = (0.3 + 0.5 * r.u()) * (0.5 + 0.5 * f); w *= 0.75; rough = 0.75; }
          }
          if (ov > 0.02) { a *= 1 + 0.95 * ov; w *= 1 + 0.4 * ov; rough += 0.12 * ov; } // held back by the engine: a deep, hollow growl
          // the previous pulse of this cylinder has long decayed, so restarting it is click free
          this.t[c] = 0; this.amp[c] = a * alive; this.w[c] = w; this.rough[c] = rough;
        }
        const t = (this.t[c] += dt), x = t / this.w[c]; let s = 0;
        if (x < 40) { const y = x * 0.3, e = x * x * Math.exp(-x) * 1.847, m = y * y * Math.exp(-y) * 1.847; s = this.amp[c] * (e - 0.3 * m + r.b() * this.rough[c] * (e + 0.35 * m)); }
        ex += this.head[c].run(s);
      }
      ex = this.box.run(ex * 0.55); ex = ex * 0.72 + this.tail.run(ex) * 0.42;
      const dr = 0.75 + (0.85 + 1.5 * bi) * L; ex = Math.tanh(ex * dr) / dr;
      this.muf.run(ex); let y = this.muf.lp + 0.16 * this.muf.bp;
      this.dc += (y - this.dc) * 0.0016; y -= this.dc; A[i] = y * (0.9 + 0.3 * bi) * (1 + 0.42 * hot * clamp((R - 6000) / 1400, 0, 1));
      // induction: air pulses through the airbox, opens with the throttle; valve gear ticks underneath
      const q = this.ph * 4 % 1, suck = q < 0.72 ? Math.sin(Math.PI * q / 0.72) : 0, s2 = suck * suck, nz = r.b();
      this.nlp += (nz - this.nlp) * 0.35; const g = alive * (0.03 + 0.97 * Math.pow(L, 1.1)) * (0.18 + 0.82 * hi * hi), src = g * (s2 * 0.75 + this.nlp * (0.15 + 0.85 * s2) * 0.9);
      this.inA.run(src); this.inB.run(src + g * nz * 0.12 * s2);
      const tk = this.ph * 8 | 0; if (tk !== this.tickK) { this.tickK = tk; this.tickE = 0.5 + 0.5 * r.u(); } this.tickE *= 0.9955;
      this.tick.run(nz * this.tickE); let z = this.inA.bp * 1.15 + this.inB.bp * 0.8 + this.tick.bp * 0.05 * alive * (0.4 + 0.6 * hi);
      if (p.whine[0] > 0 || this.wh > 1e-4) { this.wh += (p.whine[0] - this.wh) * 0.0008; this.mf += (p.mesh[0] - this.mf) * 0.002; this.mp += this.mf / sr; if (this.mp >= 1) this.mp -= 1; const m = TAU * this.mp; z += this.wh * (Math.sin(m) + 0.45 * Math.sin(2 * m) + 0.2 * Math.sin(3 * m)) * (0.8 + 0.4 * this.wob); }
      this.dc2 += (z - this.dc2) * 0.002; B[i] = z - this.dc2;
    }
  }
}

/** Tyres. out0 = rolling, out1 = squeal/scrub. Weights a..g choose the surface, slab = joint spacing in metres. */
export class Road {
  static key = 'uj-road'; static outs = 2;
  static params = { v: 0, asphalt: 1, stone: 0, grass: 0, gravel: 0, slab: 0.5, wet: 0, slip: 0, scrub: 0, pitch: 800, rough: 0 };   // rough: 0 = clean song at the limit, 1 = tearing, far past it
  constructor(sr) {
    this.sr = sr; this.r = new Rng(90210); this.f = {}; for (const k of ['low', 'mid', 'knock', 'body', 'soft', 'swish', 'grit', 'grit2', 'wet', 'wlow', 'sq', 'sc']) this.f[k] = new SVF();
    this.x = 0; this.next = [0.5, 0.5 + 2.45]; this.e = 0; this.eT = 0; this.gE = 0; this.slow = 0; this.slowT = 0; this.slowN = 0; this.v = 0; this.slip = 0; this.scr = 0;
    this.ph = 0; this.ph2 = 0; this.jit = 0; this.jitT = 0; this.jitN = 0; this.fq = 800; this.ro = 0; this.ph3 = 0; this.w = { asphalt: 0, stone: 0, grass: 0, gravel: 0, wet: 0 };
  }
  render(out, p, n) {
    const sr = this.sr, r = this.r, A = out[0][0], B = out[1][0], F = this.f, W = this.w, v = this.v, slab = Math.max(0.2, p.slab[0]);
    const k = 1 - Math.exp(-1 / (0.05 * sr)), kq = 1 - Math.exp(-1 / (0.025 * sr));
    if (p.v[0] < 0.05 && v < 0.05 && this.slip < 1e-4 && p.slip[0] < 0.01 && this.scr < 1e-4 && p.scrub[0] < 0.01) { A.fill(0); B.fill(0); this.v = 0; return; }
    F.low.set(95 + v * 5, 0.8, sr); F.mid.set(520 + v * 13, 0.75, sr); F.knock.set(240 + v * 5, 1.5, sr); F.body.set(95, 1.8, sr); F.soft.set(170 + v * 9, 0.6, sr); F.swish.set(1900 + v * 40, 0.7, sr);
    F.grit.set(2300, 1.2, sr); F.grit2.set(780, 1.1, sr); F.wet.set(2600 + v * 45, 0.6, sr); F.wlow.set(700 + v * 12, 0.7, sr); F.sq.set(this.fq, 7 - 4.5 * this.ro, sr); F.sc.set(820 + v * 9 + W.wet * (1500 + v * 12) - 260 * this.ro * (1 - W.wet), 0.8, sr);
    const lev = v / (v + 14), gr = clamp(v / 5, 0, 1), pGrain = Math.min(0.12, v * 95 / sr);
    for (let i = 0; i < n; i++) {
      this.v += (p.v[0] - this.v) * k; W.asphalt += (p.asphalt[0] - W.asphalt) * k; W.stone += (p.stone[0] - W.stone) * k; W.grass += (p.grass[0] - W.grass) * k; W.gravel += (p.gravel[0] - W.gravel) * k; W.wet += (p.wet[0] - W.wet) * k;
      this.slip += (p.slip[0] - this.slip) * kq; this.scr += (p.scrub[0] - this.scr) * kq; this.fq += (p.pitch[0] - this.fq) * kq; this.ro += (p.rough[0] - this.ro) * kq;
      const nz = r.b(), n2 = r.b(); if (--this.slowN <= 0) { this.slowT = r.u(); this.slowN = (0.03 + 0.12 * r.u()) * sr; } this.slow += (this.slowT - this.slow) * 0.0009;
      let o = 0;
      F.low.run(nz); F.mid.run(n2); o += (F.low.lp * 1.5 + F.mid.bp * 0.42) * lev * (0.82 + 0.36 * this.slow) * (W.asphalt + 0.4 * W.stone);
      // joints between slabs: front axle, then rear axle 2.45 m later, every slab a little different
      this.x += this.v / sr; let hit = 0;
      for (let a = 0; a < 2; a++) if (this.x >= this.next[a]) { this.next[a] += slab * (0.92 + 0.16 * r.u()); if (this.next[a] < this.x) this.next[a] = this.x + slab; hit += (a ? 0.75 : 1) * (0.45 + 0.55 * r.u()); }
      if (this.x > 1e4) { this.x -= 1e4; this.next[0] -= 1e4; this.next[1] -= 1e4; }
      if (hit) this.eT += hit; const de = this.eT * 0.012; this.eT -= de; this.e = (this.e + de) * (1 - 190 / sr);       // 2 ms rise, ~5 ms fall
      F.knock.run(nz * this.e); F.body.run(this.e); o += (F.knock.bp * 2.1 + F.body.bp * 0.34 + F.knock.hp * 0.1) * W.stone * (0.3 + 0.7 * lev) * 3.4;
      F.soft.run(n2); F.swish.run(nz * (0.3 + 0.7 * this.slow)); o += (F.soft.lp * 2.0 * (0.55 + 0.9 * this.slow) + F.swish.bp * 0.2) * W.grass * lev;
      if (r.u() < pGrain) this.gE += (0.3 + 0.7 * r.u()) * 0.9; this.gE *= 0.985; F.grit.run(nz * this.gE); F.grit2.run(n2 * this.gE);
      o += (F.grit.bp * 0.42 + F.grit2.bp * 0.75) * W.gravel * (0.4 + 0.6 * lev) * gr;
      F.wet.run(nz); F.wlow.run(n2); o += (F.wet.bp * 0.42 + F.wlow.bp * 0.22) * W.wet * lev * lev * 1.6;
      A[i] = o * 1.25;
      // rubber: stick-slip oscillator whose pitch flutters, with a breathy band at the same pitch
      if (--this.jitN <= 0) { this.jitT = r.b(); this.jitN = (0.004 + 0.02 * r.u()) * sr; } this.jit += (this.jitT - this.jit) * 0.004; const Q = this.ro;
      let s = 0; const S = this.slip;
      if (S > 1e-4) {
        const fj = 0.045 + 0.13 * Q; this.ph += this.fq * (1 + fj * this.jit) / sr; if (this.ph >= 1) this.ph -= 1; this.ph2 += this.fq * (1.187 + 0.12 * Q) * (1 - (0.06 + 0.12 * Q) * this.jit) / sr; this.ph3 += (44 + 26 * Q + 20 * this.jit) / sr; if (this.ph3 >= 1) this.ph3 -= 1; if (this.ph2 >= 1) this.ph2 -= 1;
        const a = Math.sin(TAU * this.ph), b = Math.sin(TAU * this.ph2); F.sq.run(n2);
        s = S * (0.75 + 0.5 * this.jit) * (1 - Q * 0.62 * (0.5 + 0.5 * Math.sin(TAU * this.ph3))) * (1 + 0.35 * Q) * (Math.tanh((1.6 + 2.2 * Q) * (a + (0.42 + 0.35 * Q) * b)) * 0.26 + 0.09 * Math.sin(TAU * 2 * this.ph) + F.sq.bp * 0.55 * 1.2);
      }
      F.sc.run(nz); B[i] = s * 0.8 + F.sc.bp * this.scr * (0.55 + 0.7 * this.slow) * 0.75;
    }
  }
}

/** Air and water. out0 = wind, out1 = rain outside, out2 = drops on the roof (sheet metal + glass). */
export class Air {
  static key = 'uj-air'; static outs = 3;
  static params = { air: 0, bura: 0, rain: 0, roof: 0 };
  constructor(sr) {
    this.sr = sr; this.r = new Rng(4711); this.f = {}; for (const k of ['a', 'b', 'h1', 'h2', 'r1', 'r2', 'm1', 'm2', 'm3', 'low']) this.f[k] = new SVF();
    this.g = 0; this.gT = 0; this.gN = 0; this.w = 0; this.wT = 0; this.wN = 0; this.air = 0; this.bu = 0; this.ra = 0; this.ro = 0; this.de = 0; this.bE = 0;
    const F = this.f; F.r1.set(1500, 0.5, sr); F.r2.set(5200, 0.6, sr); F.m1.set(310, 5, sr); F.m2.set(870, 6, sr); F.m3.set(2350, 3, sr);
  }
  render(out, p, n) {
    const sr = this.sr, r = this.r, [[A], [B], [C]] = out, F = this.f, k = 1 - Math.exp(-1 / (0.15 * sr)), kg = 1 - Math.exp(-1 / (0.55 * sr)), kw = 1 - Math.exp(-1 / (0.35 * sr));
    const g = this.g, bu = this.bu, a = this.air, e0 = bu * g;
    F.a.set(170 + a * 14 + e0 * 420, 0.6, sr); F.b.set(900 + a * 26 + e0 * 700, 0.7, sr); F.low.set(70 + e0 * 90, 0.7, sr);
    F.h1.set(300 + 260 * this.w + 170 * e0, 9, sr); F.h2.set(560 + 330 * this.w + 260 * e0, 12, sr);
    const la = a * a / (a * a + 1100), rush = 0.8 * Math.pow(Math.min(1.2, a / 46), 3), pD = Math.min(0.05, (this.ro * 420 + 1e-9) / sr);
    for (let i = 0; i < n; i++) {
      this.air += (p.air[0] - this.air) * k; this.bu += (p.bura[0] - this.bu) * k; this.ra += (p.rain[0] - this.ra) * k; this.ro += (p.roof[0] - this.ro) * k;
      // bura comes in slaps: quick rise to a random strength, holds a moment, dies away
      if (--this.gN <= 0) { this.gT = r.u() < 0.38 ? 0.65 + 0.35 * r.u() : 0.08 + 0.35 * r.u(); this.gN = (0.5 + 2.6 * r.u()) * sr; } this.g += (this.gT - this.g) * (this.gT > this.g ? kg * 1.6 : kg * 0.6);
      if (--this.wN <= 0) { this.wT = r.u(); this.wN = (0.3 + 1.1 * r.u()) * sr; } this.w += (this.wT - this.w) * kw;
      const x = r.b(), y = r.b(), e = this.bu * this.g; F.a.run(x); F.b.run(y); F.low.run(x); F.h1.run(y); F.h2.run(x);
      A[i] = F.b.bp * rush * (0.8 + 0.4 * this.w) + (F.a.lp * 1.15 + F.b.bp * 0.42) * (la * (0.9 + 0.25 * this.w)) + (F.low.lp * 2.4 + F.a.bp * 0.8 + F.b.bp * 0.22) * e * 0.85 + (F.h1.bp * 0.85 + F.h2.bp * 0.55) * e * e * 0.7;
      F.r1.run(x); F.r2.run(y); B[i] = (F.r1.bp * 0.3 + F.r2.bp * 0.34) * this.ra * (0.88 + 0.24 * this.w);
      if (r.u() < pD) { const q = r.u(); this.de += 0.25 + 1.5 * q * q * q; } const d = this.de * 0.3; this.de -= d; this.bE = (this.bE + d) * 0.984;
      const im = x * this.bE; F.m1.run(im + d * 0.6); F.m2.run(im); F.m3.run(im); C[i] = (F.m1.bp * 1.5 + F.m2.bp * 0.8 + F.m3.bp * 0.3) * 0.5 * Math.min(1, this.ro * 3);
    }
  }
}

export const KERNELS = [Engine, Road, Air];
if (typeof registerProcessor === 'function') for (const K of KERNELS) registerProcessor(K.key, class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return Object.entries(K.params).map(([name, defaultValue]) => ({ name, defaultValue, automationRate: 'k-rate' })); }
  constructor() { super(); this.k = new K(sampleRate); this.on = true; this.port.onmessage = () => { this.on = false; }; }
  process(_, o, p) { this.k.render(o, p, o[0][0].length); return this.on; }
});
