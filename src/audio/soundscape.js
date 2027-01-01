// The live mix. Works on any BaseAudioContext, so verify.js renders exactly this graph offline.
//  engine ┐                        ┌ tunnel / street reverb ┐
//  tyres, wind, impacts, cabin ────┴────────────────────────┴ game fade ┐
//  city ambience ── ambience fade ──────────────────────────────────────┤ master ─ compressor ─ soft clip ─ out
//  interface, radio ────────────────────────────────────────────────────┘
import { KERNELS } from './dsp.worklet.js';
import { BANK, render, impulse } from './synth.js';
import { STATIONS, renderStation } from './radio.js';
import { Ambience } from './ambience.js';
import { gallery } from '../world/landmarks/galerija_data.js';

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
/** Filters and panners recompute per sample while a parameter glides; once per 128 samples is plenty here and several times cheaper. */
const kRate = (...ps) => { for (const p of ps) try { if (p) p.automationRate = 'k-rate'; } catch { /* fixed-rate in this browser */ } };
const num = (v, d) => Number.isFinite(v) ? v : d;
/** AudioParam that only schedules when the target really moves. */
class Knob { constructor(ac, p, v, tau = 0.05, rel = 0.004) { this.ac = ac; this.p = p; this.v = v; this.tau = tau; this.eps = rel; p.value = v; } set(v, tau = this.tau) { if (!Number.isFinite(v)) return; if (Math.abs(v - this.v) <= Math.max(1e-5, Math.abs(this.v) * this.eps) && !(v === 0 && this.v !== 0)) return; this.v = v; this.p.setTargetAtTime(v, this.ac.currentTime, tau); } }

/** share of the grip in use from which the tyres of the racing car begin to sing (1 = the most they can give). 0.95 = only when they really slide */
const SONG_FROM = 0.85;
// how the car sounds from each camera
const VIEWS = {
  cockpit: { ex: 0.6, exLP: 380, boom: 4, in: 0.42, inLP: 850, roll: 0.75, rollLP: 560, sq: 0.5, sqLP: 2200, wind: 1.1, windLP: 900, rain: 0.1, roof: 0.75, amb: 0.42, ambLP: 1100, cabin: 1, hit: 0.85, hitLP: 1600, refl: 0.3 },
  hood: { ex: 0.55, exLP: 1500, boom: 2, in: 0.95, inLP: 5200, roll: 0.62, rollLP: 4200, sq: 0.85, sqLP: 7000, wind: 1.5, windLP: 6000, rain: 0.3, roof: 0.12, amb: 0.8, ambLP: 12000, cabin: 0.12, hit: 1, hitLP: 12000, refl: 0.8 },
  out: { ex: 0.95, exLP: 4600, boom: 0, in: 0.5, inLP: 3200, roll: 0.75, rollLP: 6500, sq: 1, sqLP: 9000, wind: 0.85, windLP: 5000, rain: 0.34, roof: 0.05, amb: 1, ambLP: 16000, cabin: 0.07, hit: 1, hitLP: 14000, refl: 1 },
};
const SURF = { road: 'asphalt', deck: 'asphalt', parking: 'asphalt', paved: 'asphalt', sidewalk: 'walk', pedestrian: 'slabs', steps: 'steps', rail: 'rail', grass: 'grass', pitch: 'grass', wild: 'wild' };
//             asphalt stone grass gravel slab
const TYRE = { asphalt: [1, 0, 0, 0, 0.5], walk: [0.5, 0.4, 0, 0, 0.9], slabs: [0.2, 0.9, 0, 0, 0.6], sett: [0.35, 1, 0, 0, 0.19], steps: [0.3, 1.3, 0, 0, 0.36], rail: [0.35, 0.3, 0, 0.6, 0.65], grass: [0, 0, 1, 0, 0.5], wild: [0, 0, 0.75, 0.5, 0.5], gravel: [0.1, 0, 0, 1, 0.5] };
const IMPACT = [[/tree|trunk|palm/, 'tree'], [/bin|plastic|cone|basket|kanta/, 'plastic'], [/straw|tyres/, 'soft'], [/concrete/, 'wall'], [/parked|car|van|truck|bus/, 'body'], [/pole|post|lamp|sign|signal|bollard|circle|moto/, 'pole'], [/fence|guard|gate|metal|barrier|rail/, 'guard'], [/water|sea/, 'splash']];
const METAL = /^(pole|guard|body)$/, HARD = /^(wall|pole|guard|body)$/, step01 = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export class Soundscape {
  constructor(ac, ctx) { this.ac = ac; this.ctx = ctx; this.buf = {}; this.off = []; this.ready = false; this.dead = false; this.radio = 0; this.radioToken = 0; this.stationBuf = null; }

  async init() {
    const ac = this.ac, G = (v = 1, to = null) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, F = (type, f, q = 0.7, to = null) => { const n = ac.createBiquadFilter(); kRate(n.frequency, n.Q, n.gain, n.detune); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };
    const K = (p, v, tau, rel) => new Knob(ac, p, v, tau, rel); this.G = G; this.F = F; this.K = K;
    // ---- master
    const clip = ac.createWaveShaper(), n = 2049, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x) * 1.5; c[i] = Math.sign(x) * (a < 0.62 ? a : 0.62 + 0.26 * Math.tanh((a - 0.62) / 0.26)); } clip.curve = c; clip.connect(ac.destination);
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
    comp.connect(G(0.5, clip));                                            // 0.5 * 1.5 (curve) undoes most of the compressor's automatic make-up gain
    const master = this.master = G(1, comp), game = this.game = G(0, master), ambF = this.ambFade = G(0, master), ui = this.ui = G(1, master), music = this.music = G(0, master);
    const eng = this.eng = G(1, game), world = this.world = G(1, game), amb = this.amb = G(1, ambF);
    this.vol = { master: K(master.gain, 0.8, 0.08), engine: K(eng.gain, 1, 0.08), world: K(world.gain, 1, 0.08), amb: K(amb.gain, 1, 0.08), ui: K(ui.gain, 0.7, 0.05), music: K(music.gain, 0, 0.12) };
    this.fade = { game: K(game.gain, 0, 0.12), amb: K(ambF.gain, 0, 0.3) };
    // ---- continuous sources
    const L = ac.listener; if (L.positionX) kRate(L.positionX, L.positionY, L.positionZ, L.forwardX, L.forwardY, L.forwardZ, L.upX, L.upY, L.upZ);
    const src = await this._sources(), [E, R, A] = src; this.P = {}; const P = (node, group, tau) => { for (const k in node.uj) this.P[group + k] = K(node.uj[k], node.uj[k].value, tau, 0.002); };
    P(E, 'e_', 0.018); P(R, 'r_', 0.03); P(A, 'a_', 0.12);
    const veh = this.veh = G(1), pan = this.pan = ac.createStereoPanner(), wpan = ac.createStereoPanner(); pan.connect(eng); wpan.connect(eng); this.wpan = wpan; // tyres follow the 'engine and tyres' slider
    const V = this.V = {}, chain = (name, node, out, dest, lp, extra = null) => { const g = G(0, dest), f = F('lowpass', lp, 0.6, g); g.connect(veh); if (extra) { extra.connect(f); node.connect(extra, out); } else node.connect(f, out); V[name] = K(g.gain, 0, 0.09); V[name + 'LP'] = K(f.frequency, lp, 0.09); };
    const boom = F('peaking', 105, 1.1); V.boom = K(boom.gain, 0, 0.09);
    chain('ex', E, 0, pan, 4600, boom); chain('in', E, 1, pan, 3200); chain('roll', R, 0, wpan, 6000); chain('sq', R, 1, wpan, 9000);
    const air = (name, out, lp) => { const g = G(0, world), f = F('lowpass', lp, 0.5, g); A.connect(f, out); V[name] = K(g.gain, 0, 0.12); V[name + 'LP'] = K(f.frequency, lp, 0.12); }; air('wind', 0, 5000); air('rain', 1, 9000); air('roof', 2, 5000);
    // ---- one-shot buses
    this.hit = F('lowpass', 14000, 0.6, G(1, world)); this.hit.connect(veh); V.hitLP = K(this.hit.frequency, 14000, 0.09); this.cabin = G(1, world); V.cabin = K(this.cabin.gain, 0.1, 0.09);
    this.ambIn = F('lowpass', 16000, 0.5); this.ambG = G(1, amb); this.ambIn.connect(this.ambG); V.ambLP = K(this.ambIn.frequency, 16000, 0.15); V.amb = K(this.ambG.gain, 1, 0.15);
    // ---- space: tunnel, street canyon, two wall echoes
    const conv = (sec, taps, br, dec) => { const n = ac.createConvolver(), ir = impulse(ac.sampleRate, sec, taps, br, dec), b = ac.createBuffer(2, ir[0].length, ac.sampleRate); ir.forEach((d, i) => b.copyToChannel(d, i)); n.normalize = false; n.buffer = b; return n; };
    const tunnel = conv(1.9, [[0.011, 0.5], [0.019, 0.42], [0.031, 0.3], [0.047, 0.24]], 0.4, 0.42), street = conv(0.42, [[0.017, 0.4], [0.029, 0.3], [0.044, 0.2]], 0.5, 0.09), tf = F('lowpass', 16000, 0.5, tunnel), ts = G(0, tf), ss = G(0, street); tunnel.connect(world); street.connect(world); veh.connect(ts); veh.connect(ss);
    this.S = { tunnel: K(ts.gain, 0, 0.25), tone: K(tf.frequency, 16000, 0.2), street: K(ss.gain, 0, 0.3), side: [] };
    for (const s of [-1, 1]) { const d = ac.createDelay(0.25), g = G(0), f = F('lowpass', 2600, 0.5), p = ac.createStereoPanner(); p.pan.value = s * 0.8; veh.connect(d); d.connect(f); f.connect(g); g.connect(p); p.connect(world); this.S.side.push({ t: K(d.delayTime, 0.03, 0.4, 0.03), g: K(g.gain, 0, 0.3) }); }
    // ---- scraping loop, horn, radio speaker
    this.scr = this.loop('scrape', this.hit, 0); this.scr.k = K(this.scr.g.gain, 0, 0.04); this.scr.r = K(this.scr.s.playbackRate, 1, 0.08); this.metal = 1;
    const hg = G(0), hf = F('peaking', 1100, 0.9, hg), hl = F('lowpass', 3600, 0.7, hf); hf.gain.value = 6; hg.connect(pan); hg.connect(veh); this.horn = { g: K(hg.gain, 0, 0.012), dest: hl, osc: null, on: false };
    const hp = F('highpass', 75, 0.6), rl = F('lowpass', 9000, 0.5, music); hp.connect(rl); this.radioIn = hp; V.radLP = K(rl.frequency, 9000, 0.15);
    // ---- state memory
    this.view = 'out'; this.t = 0; this.last = { gear: 0, hb: false, ind: 0, lights: 0, wip: 0, dmg: 0, ign: null, wet: false, blink: false, surf: '', comp: [0, 0, 0, 0], has: false, started: !!this.ctx.state.started, vol: null };
    this.thumpT = 0; this.railX = 0; this.hitT = -9; this.hitS = 0; this.scrape = 0; this.scrT = -9; this.scanT = 0; this.wipT = 0; this.sett = false; this.tunnel = 0; this.hall = 0; this.dry = 0; this.gal = null; try { this.gal = gallery(this.ctx.city); } catch { /* a map without the gallery */ } this.flare = 0; this.run = 0; this.runAt = 0; this.ui0 = null; this.uiAt = -9;
    this.dir = new Float32Array(8).fill(40); this.near = []; this.side = []; this.wallAt = [9, 9]; this.passT = [0, 0]; this.cutT = 0; this.blip = 0; this.pos = null; this.fwd = null; this.queue = [];
    this.ambience = new Ambience(this); this._listen(); this._volumes(); this.ready = true; return this;
  }

  /** AudioWorklet nodes, or a ScriptProcessor running the same kernels where worklets are unavailable (plain http on a LAN). */
  async _sources() {
    const ac = this.ac;
    if (ac.audioWorklet && typeof AudioWorkletNode !== 'undefined') try {
      await ac.audioWorklet.addModule(new URL('./dsp.worklet.js', import.meta.url));
      return this.nodes = KERNELS.map(K => { const w = new AudioWorkletNode(ac, K.key, { numberOfInputs: 0, numberOfOutputs: K.outs, outputChannelCount: Array(K.outs).fill(1) }); w.uj = {}; for (const k in K.params) w.uj[k] = w.parameters.get(k); if (Object.values(w.uj).some(q => !q)) throw new Error('worklet of another version'); return w; });
    } catch (e) { console.warn('[audio] AudioWorklet unavailable, using the fallback', e); }
    return this.nodes = KERNELS.map(K => {
      const k = new K(ac.sampleRate), sp = ac.createScriptProcessor(1024, 0, Math.max(2, K.outs)), split = ac.createChannelSplitter(Math.max(2, K.outs)), p = {}, t = {}; sp.connect(split);
      split.uj = {}; for (const q in K.params) { p[q] = [K.params[q]]; t[q] = K.params[q]; split.uj[q] = { get value() { return t[q]; }, set value(v) { t[q] = p[q][0] = v; }, setTargetAtTime(v) { t[q] = v; } }; }
      const outs = Array.from({ length: K.outs }, () => [null]); sp.onaudioprocess = e => { for (let i = 0; i < 1024; i += 128) { for (const q in p) p[q][0] += (t[q] - p[q][0]) * 0.25; for (let o = 0; o < K.outs; o++) outs[o][0] = e.outputBuffer.getChannelData(o).subarray(i, i + 128); k.render(outs, p, 128); } }; split.keep = sp; return split;
    });
  }
  buffer(name) { let b = this.buf[name]; if (!b) { const { sr, data } = render(name); b = this.buf[name] = this.ac.createBuffer(1, data.length, sr); b.copyToChannel(data, 0); } return b; }
  /** Has the bank made in a worker, so that no first-time sound costs a frame. Whatever the worker cannot deliver is made here in idle slices. */
  prewarm() {
    const left = () => Object.keys(BANK).filter(n => !this.buf[n]), idle = globalThis.requestIdleCallback ?? (f => setTimeout(f, 60)); let w = null, over = false; this.warming = true;
    const here = () => { if (over) return; over = true; clearTimeout(late); w?.terminate(); this.worker = null; const names = left().filter(n => n !== 'murmur'), go = () => { if (this.dead) return; const n = names.shift(); if (n) { this.buffer(n); idle(go, { timeout: 1500 }); } else this.made = true; }; go(); }, late = setTimeout(here, 20000);
    try { w = this.worker = new Worker(new URL('./bank.worker.js', import.meta.url), { type: 'module' }); w.onerror = e => { e.preventDefault?.(); console.warn('[audio] bank worker', e.message); here(); }; w.onmessage = ({ data: m }) => { if (this.dead || over) return; if (m.done) return here(); if (!this.buf[m.n]) { const b = this.ac.createBuffer(1, m.data.length, m.sr); b.copyToChannel(m.data, 0); this.buf[m.n] = b; } }; w.postMessage(left()); } catch { here(); }
  }
  /** Ambience waits for its buffers instead of making them in the middle of a frame. */
  has(name) { return !this.warming || !!this.buf[name]; }
  loop(name, dest, gain) { const s = this.ac.createBufferSource(), g = this.G(gain, dest); s.buffer = this.buffer(name); s.loop = true; s.connect(g); s.start(); return { s, g }; }
  /** Plays a one-shot. o: gain, rate, delay, pan, at [x,y,z] with ref/roll for distance, lp. */
  play(name, dest, o = {}) {
    if (this.dead) return null; const ac = this.ac, s = ac.createBufferSource(), g = this.G(o.gain ?? 1); s.buffer = this.buffer(name); s.playbackRate.value = o.rate ?? 1; let tail = g, extra = null; s.connect(g);
    if (o.lp) { extra = this.F('lowpass', o.lp, 0.5); g.connect(extra); tail = extra; }
    if (o.at) { const p = this.panner(o.at[0], o.at[1], o.at[2], o.ref ?? 6, o.roll ?? 1); tail.connect(p); tail = p; } else if (o.pan) { const p = ac.createStereoPanner(); p.pan.value = o.pan; tail.connect(p); tail = p; }
    tail.connect(dest); s.onended = () => { s.disconnect(); g.disconnect(); extra?.disconnect(); tail.disconnect(); }; s.start(ac.currentTime + (o.delay ?? 0)); return s;
  }
  panner(x, y, z, ref = 6, roll = 1) { const p = this.ac.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 4000; if (p.positionX) { kRate(p.positionX, p.positionY, p.positionZ, p.orientationX, p.orientationY, p.orientationZ); p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); return p; }

  _listen() {
    const on = (t, f) => { const u = this.ctx.events?.on?.(t, f); if (u) this.off.push(u); };
    on('impact', e => this.impact(e)); on('settings', () => this._volumes());
    on('thunder', e => this.thunder(e));                                  // environment emits it when the sound has travelled from the flash
    
    const cue = (name, prio) => { if (!this.ui0 || prio > this.ui0.prio) this.ui0 = { name, prio }; };
    on('toast', e => { if (!e?.silent) cue(/bad|warn|err|fail|fine/.test(e?.kind ?? '') ? 'uiBad' : /good|ok|success|money|win/.test(e?.kind ?? '') ? 'uiGood' : 'uiInfo', 1); });
    on('violation', () => cue('uiBad', 3)); on('landmark', () => cue('uiGood', 3)); on('gameover', () => cue('uiFail', 5)); on('mission', e => { const p = String(e?.phase ?? ''); cue(/fail|lost|abort|cancel/.test(p) ? 'uiFail' : /done|complete|success|win|passed|end|finish/.test(p) ? 'uiWin' : /start|accept|begin|^go$/.test(p) ? 'uiStart' : p === 'count' ? 'uiClick' : 'uiInfo', /fail|done|complete|success|win|passed|end|finish/.test(p) ? 4 : 2); });
    // gušt: every trick a step higher than the last, so a chain is heard as a rising line
    on('style', e => { if (!this.ctx.state.paused) this.play('uiTrick', this.ui, { gain: 0.42, rate: Math.pow(2, Math.min(12, [0, 2, 4, 7, 9, 12][Math.min(5, (e.n - 1) >> 1)]) / 12) }); }); on('chain', e => { if (e.state === 'bank') this.play('uiBank', this.ui, { gain: 0.5 }); else if (e.pts > 25) this.play('uiLost', this.ui, { gain: 0.45 }); });
    on('radio', e => { if (e?.who) this.play('uiRadio', this.ui, { gain: 0.38 }); else if (e?.answered !== undefined) this.play('uiClick', this.ui, { gain: 0.6 }); }); on('split', e => cue(e.d !== null && e.d > 0 ? 'uiInfo' : 'uiGood', 2)); on('ui', e => { if (e?.name === 'buy') cue('uiCash', 4); else if (e?.name === 'shutter') cue('uiShutter', 4); });
    on('cargo', e => { const n = { proba: 'cup', torta: 'creak', bubnjevi: 'cymbal', kontrabas: 'string', riba: 'slush', maskare: 'creak', burek: 'creak' }[e?.id]; if (n) this.play(n, this.cabin, { gain: 0.1 + 0.26 * e.k * e.k, rate: 0.92 + 0.16 * Math.random() }); });
    on('action', e => { if (e?.name === 'radio') this.tune(this.radio + 1); else if (['map', 'pause', 'photo', 'camera'].includes(e?.name)) cue('uiClick', 0); });
  }
  _volumes() {
    const s = this.ctx.settings ?? {}, v = s.volume, one = (k, d) => { let x = typeof v === 'number' ? (k === 'master' ? v : d) : num(+(v?.[k] ?? d), d); if (x > 1) x /= 100; x = clamp(x); return x * x * (2 - x); }; // perceptual taper, 1 stays 1
    const w = one(v?.world === undefined && v?.ambience !== undefined ? 'ambience' : 'world', 0.85); this.vol.master.set(one('master', 0.85)); this.vol.engine.set(one('engine', 0.85)); this.vol.world.set(w); this.vol.amb.set(w); this.vol.ui.set(one(v?.ui === undefined && v?.effects !== undefined ? 'effects' : 'ui', 0.7) * 0.5); this.musicVol = one('music', 0.6) * 0.42;
    if (s.radio !== this._sr) { this._sr = s.radio; const want = s.radio === true ? 1 : num(+s.radio, 0); if (want !== this.radio) this.tune(want, true); }
  }
  /** 0 = off, 1..3 = station. */
  async tune(i, quiet = false) {
    const n = this.radio = ((i % (STATIONS.length + 1)) + STATIONS.length + 1) % (STATIONS.length + 1), token = ++this.radioToken, ac = this.ac; if (!quiet) this.play('switch', this.cabin, { gain: 0.4 });
    if (this.station) { const o = this.station; this.station = null; o.g.gain.setTargetAtTime(0, ac.currentTime, 0.06); o.s.stop(ac.currentTime + 0.5); }
    if (!quiet) this.ctx.events?.emit?.('toast', { text: n ? `Radio: ${STATIONS[n - 1].name}` : 'Radio isključen', kind: 'info', silent: true });
    if (!n) { this.stationBuf = null; return; }
    if (this.stationBuf?.n !== n) { const r = await renderStation(STATIONS[n - 1], 32000, () => token === this.radioToken && !this.dead); if (!r || token !== this.radioToken || this.dead) return; const b = ac.createBuffer(2, r.L.length, r.sr); b.copyToChannel(r.L, 0); b.copyToChannel(r.R, 1); this.stationBuf = { n, b }; }
    const s = ac.createBufferSource(), g = this.G(0, this.radioIn); s.buffer = this.stationBuf.b; s.loop = true; s.connect(g); g.gain.setTargetAtTime(1, ac.currentTime, 0.25); s.start(); this.station = { s, g };
  }

  thunder(e) {
    const now = this.ac.currentTime; if (now - (this.thT ?? -9) < 0.8) return; this.thT = now; // one flash often flickers several times
    const km = clamp(num(e?.distance, 0) / 1000 || 1.5, 0.1, 6), near = km < 0.8;
    this.play(near ? 'thunderNear' : 'thunderFar', this.ambIn, { gain: clamp(1.15 / (0.6 + km), 0.2, 1.1), rate: 0.85 + 0.25 * Math.random(), pan: Math.random() * 1.2 - 0.6, lp: near ? 6000 : 900 });
  }
  impact(e) {
    const v = Math.abs(num(e?.speed, 0)), now = this.t, kind = String(e?.obj?.mat ?? e?.obj?.kind ?? e?.kind ?? 'wall').toLowerCase(), k2 = String(e?.kind ?? kind).toLowerCase(); if (v < 0.25 || this.ctx.state.paused) return;
    let name = 'wall'; for (const [re, n] of IMPACT) if (re.test(kind) || re.test(k2)) { name = n; break; }
    const metal = HARD.test(name); if (metal) { this.scrT = now; this.metal = METAL.test(name) ? 1 : 0; }
    // repeated contacts while sliding along a wall feed the scrape loop instead of machine-gunning the thud
    if (now - this.hitT < 0.14 && v < this.hitS * 1.4) return; if (now - this.hitT < 0.45 && v < 1.2) return; this.hitT = now; this.hitS = v;
    const g = clamp(Math.pow(v / 13, 0.75), 0.05, 1.15), at = Number.isFinite(e?.x) && this.view !== 'cockpit' ? [e.x, num(e.y, 1), num(e.z, 0)] : null, o = { gain: g, rate: 0.9 + 0.2 * Math.random() - 0.06 * g, at, ref: 9 };
    o.gain = g * 1.5; const heavy = this.ctx.mods.vehicle?.state?.profile === 'real'; if (heavy && name !== 'plastic' && name !== 'splash') { o.rate *= 0.88; this.play('thump', this.hit, { gain: clamp(g * 1.5, 0.1, 1.5), rate: 0.5 + 0.08 * Math.random(), at, ref: 9 }); } /* the mass behind the blow */ this.play(name, this.hit, o); if (v > 5 && metal) this.play('crunch', this.hit, { ...o, gain: g * 1.1, rate: 1.05 - 0.2 * g }); if (v > (name === 'body' ? 9 : 15) && metal) this.play('glass', this.hit, { gain: 0.45 * g, delay: 0.03 });
  }
  thump(g, rail = false, heavy = false) { if (this.t - this.thumpT < 0.045) return; this.thumpT = this.t; this.play(rail ? 'rail' : 'thump', this.hit, { gain: clamp(g * (heavy ? 1.5 : 1), 0.03, heavy ? 1.2 : 0.9), rate: (heavy ? 0.62 : 0.85) + (heavy ? 0.14 : 0.3) * Math.random() }); /* heavy: 1.2 t on a kerb, dull and low */ }
  cue(name, gain = 1) { const now = this.ac.currentTime; if (now - this.uiAt < 0.09) return; this.uiAt = now; this.play(name, this.ui, { gain }); }

  update(step, dt) {
    if (!this.ready) return; const { ctx, V, P, last } = this, st = ctx.state, s = ctx.mods.vehicle?.state, now = this.ac.currentTime; this.t += step; const t = this.t, cam = ctx.camera;
    const play = step > 0 && !st.paused, menu = !st.started; this.fade.game.set(play ? 1 : 0); this.fade.amb.set(play ? 1 : menu ? 0.5 : 0); this.vol.music.set(play && this.radio ? this.musicVol * (this.view === 'cockpit' ? 1 : ctx.arcade?.active ? 3.2 : this.view === 'hood' ? 0.4 : 0.22) : 0);
    if (this.ui0) { this.cue(this.ui0.name, this.ui0.prio ? 1 : 0.5); this.ui0 = null; }
    this._ear(cam); if (play || menu) this.ambience.update(dt, now);
    this._street(play, dt); if (!play) { if (this.horn.on) this._horn(false); return; }
    // ---- camera
    const mode = ctx.mods.cameras?.mode ?? 'chase', view = this.view = mode === 'cockpit' ? 'cockpit' : mode === 'hood' ? 'hood' : 'out', M = VIEWS[view]; let near = 1;
    if (view === 'out' && s?.pos) { const dx = s.pos.x - cam.position.x, dy = s.pos.y - cam.position.y, dz = s.pos.z - cam.position.z, d = Math.hypot(dx, dy, dz) || 1, e = cam.matrixWorld.elements, side = (dx * e[0] + dy * e[1] + dz * e[2]) / d; near = 1 / (1 + Math.max(0, d - 6) / 13); this._pan(side * 0.55 * clamp(d / 5)); } else this._pan(0);
    const sh = ctx.shared, rain = clamp(sh?.uRain?.value ?? 0), wet = clamp(sh?.uWet?.value ?? 0), wx = String(ctx.mods.environment?.weather ?? ''), wind = ctx.mods.environment?.wind, bura = wind ? clamp((Math.hypot(num(wind.x, 0), num(wind.z, 0)) - 1.5) / 17) : /bura/i.test(wx) ? 0.9 : /oluja|storm/i.test(wx) ? 0.65 : 0.04, cover = Math.max(this.tunnel, 0.35 * this.hall), roof = Math.max(this.tunnel, 0.85 * this.hall);
    const v = Math.abs(num(s?.speed, 0)), sp = s?.vel ? Math.hypot(s.vel.x, s.vel.y, s.vel.z) : v;
    V.windLP.set(M.windLP); V.wind.set(M.wind * (view === 'out' ? 0.6 + 0.4 * near : 1) * (s?.profile === 'real' ? 1 + 0.35 * clamp((sp - 15) / 30) : 1)); P.a_air.set(sp * (view === 'out' ? 0.7 : 1)); P.a_bura.set(bura * (1 - 0.85 * cover)); P.a_rain.set(rain * (1 - 0.9 * roof)); P.a_roof.set(rain * (1 - roof)); V.rain.set(M.rain); V.roof.set(M.roof); V.rainLP.set(view === 'cockpit' ? 1500 : 11000);
    V.amb.set(M.amb * (1 - 0.8 * cover)); V.ambLP.set(lerp(M.ambLP, 500, cover)); V.cabin.set(M.cabin); V.hitLP.set(M.hitLP); V.radLP.set(view === 'cockpit' || ctx.arcade?.active ? 9000 : 700);
    if (!s) { V.ex.set(0); V.in.set(0); V.roll.set(0); V.sq.set(0); return; }
    if (s.flying) { for (const k of ['ex', 'in', 'roll', 'sq']) V[k].set(0); this.scr.k.set(0); if (this.horn.on) this._horn(false); last.has = false; last.gear = 0; if (!this.rotor && this.Rotor) this.rotor = new this.Rotor(this); else if (!this.Rotor && !this.rotorAsk) this.rotorAsk = import('./rotor.js').then(m => { this.Rotor = m.Rotor; }).catch(e => console.warn('[audio] rotor', e)); this.rotor?.set(s, view === 'out' ? 1 / (1 + Math.max(0, Math.hypot(s.pos.x - cam.position.x, s.pos.y - cam.position.y, s.pos.z - cam.position.z) - 12) / 30) : 1, view === 'cockpit'); return; }
    if (this.rotor) { this.rotor.stop(); this.rotor = null; }
    // ---- engine
    const ign = s.ignition !== false && !s.inWater; if (ign !== last.ign) { if (ign) { if (last.ign === null || !st.started) { this.runAt = now + (last.ign === null && !ctx.auto ? 0.95 : 0.55); } else this.runAt = now + 0.72; if (!ctx.auto || last.ign === false) { if (last.ign === null) this.play('door', this.cabin, { gain: 0.8 }); this.play('starter', this.cabin, { gain: 0.5, delay: last.ign === null ? 0.35 : 0 }); this.play('starter', this.hit, { gain: 0.1, delay: last.ign === null ? 0.35 : 0 }); this.flare = 1; } } last.ign = ign; }
    const running = ign && now >= this.runAt; if (running && this.flare > 0) this.flare = Math.max(0, this.flare - step * 1.5);
    const arc = ctx.arcade, race = !!arc?.active, quick = s.profile === 'arcade', real = s.profile === 'real' /* the racing car: everything it does is to be heard */, boost = real ? 0 : clamp(num(s.boost, 0)); if (real) { const th = clamp(num(s.throttle, 0)); if (th > 0.45) this.gas = 1; else if (th < 0.08 && this.gas) { this.gas = 0; this.lift = 1; } if (th > 0.2) this.lift = 0; this.lift = num(this.lift, 0) * Math.exp(-step / 0.45); } /* lift: the foot has just left the throttle */
    if (s.gear !== last.gear && running && v > 3 && s.gear > 0 && last.gear > 0) this._shift(s.gear > last.gear, num(s.rpm, 0), clamp(num(s.throttle, 0)), quick, real); this.blip = Math.max(0, this.blip - step * 7);
    const rev = race && this.rev, rpm = this._fall(Math.max(num(s.rpm, 850), rev ? rev.rpm * clamp(rev.k) : 0), step), thr = Math.max(clamp(num(s.throttle, 0)), rev ? rev.load * clamp(rev.k) : 0), cl = rev && rev.k > 0.5 ? 0 : clamp(num(s.clutch, 0)), /* rev: the engine as the player hears it on the grid (arcade.js) */ idle = clamp((1300 - rpm) / 500), drag = real && !(rev?.k > 0) ? clamp(-num(s.engineTorque, 0) / 64) * (1 - cl) * clamp((rpm - 1500) / 1500) * (1 - clamp(thr * 8)) * (0.28 + 0.6 * this.lift) : 0, load = clamp(thr * (1 - 0.75 * cl) * (real && s.tc ? 0.55 : 1) /* traction control takes power away */ + idle * 0.16 + 0.6 * this.blip + 0.15 * boost);
    P.e_bite.set(real ? (race ? 0.75 : 0.5) : race ? 0.8 : quick ? 0.45 : 0); P.e_over.set(running ? drag : 0); P.e_mesh.set(60 + v * 21); P.e_whine.set(real && running && s.gear > 0 ? 0.05 * clamp(v / 18) * (0.25 + 0.75 * Math.max(load, drag)) * (1 - cl) : 0); P.e_rpm.set(running ? Math.max(rpm, 500) + (real ? 0 : 420 * this.blip) /* the real engine speeds up by itself */ + 750 * this.flare * this.flare * (rpm < 1500 ? 1 : 0) : 350); P.e_load.set(running ? load : 0); P.e_run.set(running ? 1 : 0); P.e_limit.set(num(ctx.mods.vehicle?.spec?.limiter ?? ctx.mods.vehicle?.spec?.maxRpm ?? ctx.mods.vehicle?.spec?.redline, 6400));
    const cruise = 1 - (real ? 0.36 * (1 - 0.7 * this.lift) : 0.22) * clamp(1 - load * 1.6) * clamp((rpm - 1800) / 1500); // step back while coasting: long drives stay easy on the ear
    const wall = 1 + 0.25 * clamp((num(this.density, 0) - 0.2) / 0.4); /* close walls throw the first sound straight back: the car itself is louder there, the echo stays behind it */ V.ex.set(M.ex * near * cruise * 1.05 * wall); V.exLP.set(M.exLP * (view === 'cockpit' ? 0.8 + 0.5 * load : 1)); V.boom.set(M.boom); V.in.set(M.in * near * wall); V.inLP.set(M.inLP);
    // ---- tyres
    const w = s.wheels; let slip = 0, scrub = 0, ld = 1, air = 0, surf = SURF[s.surface] ?? 'asphalt', rail = 0;
    let sum = 0, mean = 0, most = 0, hardN = 0, loose = 0;
    if (w) for (let i = 0; i < w.length; i++) { const q = w[i], k = SURF[q.surface] ?? 'asphalt', hard = k !== 'grass' && k !== 'wild'; if (q.contact === false) { air++; } else { const x = clamp(num(q.slip, 0)), l = Math.max(1, num(q.load, 1)); sum += l; if (hard) { hardN += l; mean += x * l; most = Math.max(most, x); } else loose = Math.max(loose, x); } const c = num(q.comp, 0); let dc = step > 0 && last.has ? (c - last.comp[i]) / Math.max(step, 0.004) : 0; if (real) { const S = this.sway ??= [0, 0, 0, 0], was = Math.max(0, S[i]); S[i] += (dc - S[i]) * (1 - Math.exp(-step * 13.4)); dc -= was; } /* soft springs: roll and dive move the wheel as well, but slowly. Only what is sudden is a knock */ if (last.has && v > 0.6 && q.contact !== false && dc > 0.42) { const mass = real ? clamp(num(q.load, 3000) / 3000, 0.5, 2.2) : 1; /* what the wheel comes down with */ const knock = (dc - 0.3) * 0.32 * (0.5 + 0.5 * clamp(v / 12)) * mass; this.thump(real ? 0.78 * knock / (1 + 0.62 * knock) : knock, false, real); if (real && dc * mass > 3.2 && t - num(this.kerbT, -9) > 0.4) { this.kerbT = t; this.play('thump', this.hit, { gain: clamp(0.13 * dc * mass, 0.3, 0.85), rate: 0.46, delay: 0.015 }); } /* a kerb taken hard goes through the whole body */ } last.comp[i] = c; if (k === 'rail') rail++; if (Number.isFinite(q.load)) ld = Math.max(ld, q.load); }
    last.has = !!w; if (surf === 'asphalt' && this.sett) surf = 'sett'; const damp = wet * (1 - this.dry), T = TYRE[surf], touch = w ? 1 - air / 4 : 1; const hk = sum ? hardN / sum : 1;
    // u: 0 = grip to spare, 1 = at the limit. deep: how far past it. The song starts high, thin and quiet just before the limit; past it, it gets loud, deeper and rough. In the wet it is mostly hiss.
    const ang = Math.abs(race ? num(arc.beta, 0) : quick || real ? num(s.driftAngle, 0) : 0), cap = quick ? 1.42 * (1 - 0.2 * wet) : real ? 1.1 * (1 - 0.25 * wet) : 0.88 * (1 - 0.28 * wet), sl = 0.6 * most + 0.4 * (hardN ? mean / hardN : 0), held = step01(9, 24, ang), warn = air > 2 ? 0 : step01(0.68, 0.97, Math.abs(num(s.gLat, 0)) / cap);
    let deep = Math.max(clamp((sl - 0.1) / 0.75), held * clamp((ang - 8) / 47)), u = Math.max(warn * 0.8, clamp(sl / 0.12), held), tone = u * (0.5 + 0.55 * clamp(deep * 2.1)), nose = 0, base = 0.12, bite = 0; const lost = clamp((ang - 55) / 25);
    // the racing car says itself how much of the grip of each axle is in use (1 = the most the tyres can give): from 0.75 a scrub that rises, from 0.85 a thin, high song, loud, lower and rough from about 1.2. nose: 1 = the front lets go first (dull, more scrub), -1 = the tail (clearer, higher)
    if (real && Number.isFinite(s.gripF) && Number.isFinite(s.gripR)) { const on = air > 2 ? 0 : 1, ease = (was, x) => was + (x - was) * (1 - Math.exp(-step * (x > was ? 20 : 8))); /* quick to rise, slower to let go: no chopping at the limit */ this.gF = ease(num(this.gF, 0), on * clamp(s.gripF, 0, 3)); this.gR = ease(num(this.gR, 0), on * clamp(s.gripR, 0, 3)); const g = Math.max(this.gF, this.gR); nose = clamp((this.gF - this.gR) / 0.3, -1, 1) * step01(0.85, 1.05, g); u = clamp((g - 0.75) / 0.25); base = 0.68; deep = clamp((g - 1) / 0.9); tone = (0.42 * step01(SONG_FROM, SONG_FROM + 0.15, g) + 0.68 * step01(1.05, 1.35, g)) * (1 - 0.3 * Math.max(0, nose));
      const slide = step01(6, 14, ang), line = 1 - step01(0.25, 0.6, Math.abs(num(s.gLat, 0))), locked = step01(1.5, 2, g); bite = clamp(num(s.brake, 0) * 2) * line * (1 - locked); tone *= 1 - 0.75 * bite; // braking in a straight line: mostly scrub, as ABS holds the tyres near their best; the song only when a wheel locks
      const push = this.gR > this.gF && g > 1 && num(s.throttle, 0) > 0.5; this.chirp = clamp(num(this.chirp, 0) + (push ? step : -0.4 * step), 0, 1); tone *= 1 - 0.8 * step01(0.12, 0.42, this.chirp) * (1 - slide); } // too much throttle: a chirp, not a song, unless the tail really comes round
    tone *= hk * clamp(sp / 4);
    slip = tone * (1 - 0.86 * damp); scrub = Math.max(loose * clamp(sp / 2), u * (base + (1 - base) * deep) * hk * clamp(sp / 3) * (real ? (0.42 - 0.08 * damp) * (1 + 1.6 * bite) : 0.42 + 0.75 * damp) * (1 + 0.6 * Math.max(0, nose)) * (real && s.abs ? 0.75 + 0.45 * Math.sin(t * 82) : 1) /* ABS: 13 bites a second */); if (real) { slip *= 1 + 0.35 * deep; scrub *= 1 + 0.35 * deep; } this.limit = u; this.deep = deep;
    P.r_v.set(sp); P.r_asphalt.set(T[0] * touch); P.r_stone.set(T[1] * touch); P.r_grass.set(T[2] * touch); P.r_gravel.set(T[3] * touch); P.r_slab.set(T[4]); P.r_wet.set(damp * touch * (surf === 'grass' ? 0.3 : 1)); P.r_slip.set(slip); P.r_scrub.set(scrub); P.r_pitch.set(clamp(1090 - 420 * Math.pow(deep, 0.7) - 200 * lost - 190 * Math.max(0, nose) - 90 * Math.min(0, nose) + sp * 5 + Math.min(80, ld > 20 ? ld / 90 : 0), 430, 1350)); P.r_rough.set(clamp(0.05 + 0.5 * deep + 0.6 * lost + 0.15 * Math.max(0, nose)));
    V.roll.set(M.roll * wall * (0.4 + 0.6 * near) * (real ? 1 + 0.45 * clamp(sp / 40) : 1)); V.rollLP.set(M.rollLP * (view === 'cockpit' ? 1 + 2 * damp : 1)); V.sq.set(M.sq * near * wall); V.sqLP.set(M.sqLP);
    if (rail && v > 0.5) { this.railX += v * step; if (last.surf !== 'rail' || this.railX > 1.45) { this.railX = 0; this.thump(0.14 + 0.26 * clamp(v / 14), true); } last.surf = 'rail'; } else last.surf = surf;
    // ---- body contact
    const ct = Number.isFinite(s.scrape) ? (s.scrape > 0.06 ? s.scrape : 0) : clamp(1 - (t - this.scrT - 0.05) / 0.12) * clamp(sp / 7); this.scr.k.set(ct * 0.55); this.scr.r.set((this.metal ? 0.85 : 0.52) + 0.5 * clamp(sp / 16));
    if (s.damage > last.dmg + 0.02 && Math.floor(s.damage * 4) > Math.floor(last.dmg * 4) && s.damage > 0.45) this.play('glass', this.hit, { gain: 0.7 }); last.dmg = num(s.damage, 0);
    if (s.inWater && !last.wet) this.play('splash', this.hit, { gain: clamp(0.4 + sp / 12, 0.4, 1.1) }); last.wet = !!s.inWater;
    // ---- controls
    if (s.gear !== last.gear) { this.play('gear', this.cabin, { gain: real ? 0.75 : 0.5, rate: 0.93 + 0.14 * Math.random() }); last.gear = s.gear; }
    const hb = num(+s.handbrake, 0) > 0.5; if (hb !== last.hb) { this.play(hb ? 'ratchet' : 'release', this.cabin, { gain: 0.42 }); last.hb = hb; }
    const li = +(s.headlights ?? 0); if (li !== last.lights) { this.play('switch', this.cabin, { gain: 0.3 }); last.lights = li; }
    const ind = +(s.indicators ?? 0); if (ind !== last.ind) { if (!ind !== !last.ind) this.play('switch', this.cabin, { gain: 0.22 }); last.ind = ind; }
    const b = !!this.blinkOn; if (b !== last.blink) { if (ind || last.blink) this.play(b ? 'tick' : 'tock', this.cabin, { gain: 0.34 }); last.blink = b; }
    const wi = +(s.wipers ?? 0); if (wi !== last.wip) { this.play('switch', this.cabin, { gain: 0.22, rate: 0.9 }); last.wip = wi; this.wipT = 0; }
    if (wi) { this.wipT -= step; if (this.wipT <= 0) { this.wipT += wi > 1 ? 0.42 : 0.75; this.wipB = !this.wipB; this.play('wiper', this.cabin, { gain: 0.15 * (0.6 + 0.4 * (1 - wet) + 0.2), rate: (wi > 1 ? 1.45 : 1) * (this.wipB ? 1 : 0.92) }); } }
    if (!!s.horn !== this.horn.on) this._horn(!!s.horn);
    // ---- surroundings, 4 Hz
    this.scanT -= dt; if (this.scanT <= 0) { this.scanT = sp > 9 ? 0.1 : 0.25; this._scan(s, M); }
    if (step > 0 && sp > 7 && s.vel) this._pass(s, sp, step, M);
  }
  /** After a change up the revs only fall: the clutch lets the engine flare for a moment, which nobody hears with the ignition cut. */
  _fall(rpm, step) { if (!(this.fallT > 0)) return rpm; this.fallT -= step; return this.fall = Math.min(this.fall, rpm); }
  /** Gear change: the ignition is cut for a moment on the way up, with a crack from the pipe; on the way down the throttle is blipped. */
  _shift(up, rpm, thr, quick, real = false) {
    const c = this.nodes[0].uj.cut, t = this.ac.currentTime, pause = num(this.ctx.mods.vehicle?.body?.pt?.tn?.shift, 0.16), /* s, how long the car takes */ hard = clamp((rpm - 2600) / 2600) * (quick || real ? 1 : 0.5); this.fallT = real && up ? 0.25 : 0; this.fall = rpm; if (real) this.play('thump', this.hit, { gain: up ? 0.1 + 0.2 * thr * hard : 0.08 + 0.16 * hard, rate: up ? 1.05 : 0.9, delay: up ? pause - 0.02 : 0.1 }); /* the drive takes up again */
    if (up) { if (thr > 0.3) { c.setTargetAtTime(1, t, 0.003); c.setTargetAtTime(0, t + (quick ? 0.065 : real ? pause - 0.01 : 0.12), 0.005); if (hard > 0.15 && (!real || thr > 0.75)) this.play('shift', this.pan, { gain: 0.5 * hard * thr, rate: 0.92 + 0.16 * Math.random(), delay: 0.012 }); } } else if (rpm > 1500) this.blip = quick ? 1 : real ? 0.85 : 0.6;
  }
  /** Whoosh of things that pass close to the car: every pole, tree and parked car, and the edge where a wall begins or ends. */
  _pass(s, sp, step, M) {
    const L = this.ctx.colliders?.query?.(s.pos.x, s.pos.z, 5, s.pos.y + 0.3, s.pos.y + 1.6, this.side); if (!L) return; const fx = s.vel.x / sp, fz = s.vel.z / sp, h = num(s.heading, 0) * Math.PI / 180, c = Math.abs(Math.sin(h) * fx - Math.cos(h) * fz), half = 0.87 * c + 2.02 * Math.sqrt(Math.max(0, 1 - c * c)), run = sp * step;
    let g0 = 9, g1 = 9, k0 = 0, k1 = 0, w0 = 9, w1 = 9; this.passT[0] -= step; this.passT[1] -= step;
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o.kind === 'cone') continue; let x, z, r = 0, wide = 0;
      if (o.t) { x = o.x; z = o.z; r = o.r; } else {
        const ex = o.bx - o.ax, ez = o.bz - o.az, l2 = ex * ex + ez * ez || 1;
        if (o.kind !== 'parked') { const t = clamp(((s.pos.x - o.ax) * ex + (s.pos.z - o.az) * ez) / l2), dx = o.ax + ex * t - s.pos.x, dz = o.az + ez * t - s.pos.z; if (Math.abs(dx * fx + dz * fz) < 1.5) { const b = -dx * fz + dz * fx, g = Math.abs(b) - half; if (b < 0) w0 = Math.min(w0, g); else w1 = Math.min(w1, g); } continue; }
        if (l2 < 5.8) continue; x = (o.ax + o.bx) / 2; z = (o.az + o.bz) / 2; wide = 1;
      }
      const dx = x - s.pos.x, dz = z - s.pos.z, a = dx * fx + dz * fz; if (a > 0 || a <= -run) continue; const b = -dx * fz + dz * fx, g = Math.max(0, Math.abs(b) - half - r); if (b < 0) { if (g < g0) { g0 = g; k0 = wide; } } else if (g < g1) { g1 = g; k1 = wide; }
    }
    for (let q = 0; q < 2; q++) {
      const g = q ? g1 : g0, w = q ? w1 : w0, was = this.wallAt[q]; this.wallAt[q] = w; const edge = w < 2.4 && was > w + 1.4 ? 1 : w > 3.4 && was < 2 ? 0.6 : 0; if (this.passT[q] > 0) continue;
      const gap = edge && Math.min(w, was) < g ? Math.min(w, was) : g, wide = gap === g ? (q ? k1 : k0) : 1; if (gap > 2.4) continue;
      const v = Math.min(1.25, Math.pow((sp - 5) / 30, 1.4)) / (1 + Math.pow(Math.max(0, gap) / 0.9, 1.5)) * (gap === g ? 1 : edge) * (wide ? 1 : 0.8) * M.wind; if (v < 0.06) continue; this.passT[q] = 0.07; this.play(wide ? 'passWide' : 'passThin', this.hit, { gain: Math.min(1.5, v * 2.8), rate: clamp(0.62 + sp / 48, 0.7, 1.5), pan: (q ? 1 : -1) * 0.8 });
    }
  }
  _pan(x) { const y = Math.abs(x - (this._px ?? 0)) > 0.01 ? x : this._px ?? 0; if (y !== this._px) { this._px = y; this.pan.pan.setTargetAtTime(y, this.ac.currentTime, 0.08); this.wpan.pan.setTargetAtTime(y * 0.7, this.ac.currentTime, 0.08); } }
  /** the traffic around: its own file, fetched when there is some */
  _street(play, dt) {
    const T = this.ctx.mods.life?.traffic, on = play && T && this.ctx.mods.life.here && T.cars.length > 0; if (T && !on) T.horns.length = 0; if (!on) { if (this.street && this.streetOn) this.street.quiet(); this.streetOn = false; return; } this.streetOn = true;
    if (!this.street) { T.horns.length = 0; if (!this.streetAsk) this.streetAsk = import('./street.js').then(m => { this.street = new m.Street(this, this.ctx.quality.phone ? 2 : 4); }).catch(e => console.warn('[audio] street', e)); return; }
    if ((this.streetT = (this.streetT ?? 0) - dt) < 0) { this.street.update(T.cars, this.ctx.camera, 0.05); this.streetT = 0.05; } for (const c of T.horns.splice(0)) if (!c.gone && Math.hypot(c.x - this.ctx.camera.position.x, c.z - this.ctx.camera.position.z) < 90) this.street.horn(c);
  }
  _horn(on) {
    const h = this.horn, ac = this.ac, t = ac.currentTime; h.on = on; h.g.set(on ? 0.3 : 0, on ? 0.012 : 0.03); if (!on) { h.osc?.forEach(o => o.stop(t + 0.3)); h.osc = null; return; }
    h.osc = [415, 523].map((f, i) => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.setTargetAtTime(f, t, 0.02); o.detune.value = i * 4; o.connect(h.dest); o.start(t); return o; });
  }
  _ear(cam) {
    const L = this.ac.listener, e = cam?.matrixWorld?.elements; if (!e) return; const p = this._e ??= new Float64Array(9).fill(NaN); let far = 0;
    const q = this._q ??= new Float64Array(9); q[0] = e[12]; q[1] = e[13]; q[2] = e[14]; q[3] = -e[8]; q[4] = -e[9]; q[5] = -e[10]; q[6] = e[4]; q[7] = e[5]; q[8] = e[6]; for (let i = 0; i < 9; i++) { if (!Number.isFinite(q[i])) return; const d = Math.abs(q[i] - p[i]); if (!(d < (i < 3 ? 0.15 : 0.01))) far = 1; } if (!far) return;
    const first = !(p[0] === p[0]); p.set(q);
    if (!L.positionX) { L.setPosition(q[0], q[1], q[2]); L.setOrientation(q[3], q[4], q[5], q[6], q[7], q[8]); return; }
    const A = this._lp ??= [L.positionX, L.positionY, L.positionZ, L.forwardX, L.forwardY, L.forwardZ, L.upX, L.upY, L.upZ], t = this.ac.currentTime; for (let i = 0; i < 9; i++) first ? A[i].setValueAtTime(q[i], t) : A[i].setTargetAtTime(q[i], t, 0.05);
  }
  /** Free distance to walls in 8 directions around the car: two side echoes, street density, tunnel. */
  _scan(s, M) {
    const { ctx, dir, S } = this, x = num(s.pos?.x, 0), y = num(s.pos?.y, 0), z = num(s.pos?.z, 0), R = 26, h = num(s.heading, 0) * Math.PI / 180; dir.fill(R);
    const near = ctx.roads?.nearest?.(x, z, y, 12), e = near?.edge; this.sett = !!e && near.dist < e.w / 2 + 1 && /sett|cobble|paving/.test(e.surface ?? '') && !e.layer;
    // the half-open gallery on Bulevar oslobođenja is no tunnel: its echo is weaker, fades over the first and last 8 m and is brighter towards the open side
    const q = this.gal?.find(x, z), under = q && y > q.y - 2 && y < q.y + 5, half = !!this.gal && !!e?.tunnel && !e.levels && e.name === 'Bulevar oslobođenja'; this.hall += ((under ? clamp(Math.min(q.s - 0.5, 76.5 - q.s) / 8) : 0) - this.hall) * 0.7; if (this.hall < 0.01) this.hall = 0; this.dry = clamp(num(ctx.mods.environment?.dryAt?.(x, z), 0)) * (under ? 1 : 0); this.under = !!under; if (under) S.tone.set(lerp(3800, 9000, clamp((q.d + 4.2) / 8.4))); else if (!this.hall) S.tone.set(16000);
    this.tunnel += ((e?.tunnel && !half && !(e.levels && e.way !== 1219513451) /* the ramps of the underpass have no roof (ground.js) */ && near.dist < e.w / 2 + 1.5 && Math.abs(near.y - y) < 3 ? 1 : 0) - this.tunnel) * 0.7; if (this.tunnel < 0.01) this.tunnel = 0;
    if (ctx.colliders?.query) { const L = ctx.colliders.query(x, z, R, y + 1, y + 4, this.near);
      for (let i = 0; i < L.length; i++) { const o = L[i]; if (o.t !== 0 || o.y1 < y + 2.2) continue; const ex = o.bx - o.ax, ez = o.bz - o.az, ax = o.ax - x, az = o.az - z;
        for (let k = 0; k < 8; k++) { const a = h + k * Math.PI / 4, dx = Math.sin(a), dz = -Math.cos(a), det = dx * ez - dz * ex; if (Math.abs(det) < 1e-6) continue; const r = (ax * ez - az * ex) / det, u = (ax * dz - az * dx) / det; if (r > 0 && r < dir[k] && u >= 0 && u <= 1) dir[k] = r; } } }
    const right = Math.min(dir[2], (dir[1] + dir[3]) * 0.6), left = Math.min(dir[6], (dir[5] + dir[7]) * 0.6), k = M.refl * (1 - Math.max(this.tunnel, 0.5 * this.hall)); let dens = 0; for (let i = 0; i < 8; i++) dens += clamp(1 - dir[i] / 24) / 8;
    [left, right].forEach((d, i) => { S.side[i].t.set(clamp(2 * d / 343 + 0.002, 0.004, 0.2)); S.side[i].g.set(d >= R ? 0 : k * 0.45 * clamp(3.4 / (d + 2)), 0.12); }); S.street.set(k * dens * dens * 1.7 / (1 + 10 * dens * dens)); S.tunnel.set(Math.max(this.tunnel, 0.75 * this.hall) * (this.view === 'cockpit' ? 0.12 : 0.18)); /* heard, but always below the car itself */ this.density = dens;
  }
  dispose() { this.dead = true; this.worker?.terminate(); for (const f of this.off) f(); for (const n of this.nodes) n.port?.postMessage(0); if (this.master) this.master.disconnect(); }
}
