// What kind of device this is, which quality level the game starts with, and the guard against starts that kill the page.
//  * Without a choice of the player the level comes from what the browser tells about memory and graphics card (level() below). A choice in the settings always wins.
//  * A phone or tablet stops a page that needs too much memory: no error, the page is simply gone, and Safari loads it again by itself. So they start at 'low' with the smaller 'phone' preset (core/quality.js).
//  * The guard: while the game loads, a mark lies in localStorage. It is taken away when the game has run for some seconds, and when the player leaves or hides the page. A mark that is still there at the next start
//    means that the last start died: one level lower then (a phone goes straight to its lowest). After two dead starts in a row nothing starts by itself any more (main.js shows a sentence and a button).
// No imports: main.js, textures.js and the modules that load data by themselves read RUN from here.
const N = globalThis.navigator ?? {}, UA = N.userAgent ?? '', touch = N.maxTouchPoints ?? 0, is = q => { try { return !!globalThis.matchMedia?.(q).matches; } catch { return false; } };
/** iPhone, iPad, iPod; an iPad calls itself a Mac, but no Mac has a touch screen */
export const APPLE = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && touch > 1);
/** phones and tablets. A touch screen alone does not make one (laptops have them): only when nothing finer than a finger is there and it is not a Windows PC */
export const PHONE = APPLE || /Android/.test(UA) || (touch > 0 && !/Windows NT/.test(UA) && is('(hover: none) and (pointer: coarse)') && !is('(any-pointer: fine)'));
/** name: the level. small: the smaller preset at 'low'. lite: load one thing after another and keep nothing twice. auto: nobody has chosen the level. card: name of the graphics card, only read when it was needed */
export const RUN = { name: 'high', small: false, /** phones and tablets: the finished picture (preset phoneFine) */ fine: false, lite: PHONE, auto: false, card: '' };

const LEVELS = ['low', 'medium', 'high', 'ultra'], KEY = 'uj.guard', TRAIL = 'uj.trail', REL = import.meta.env?.VITE_RELEASE ?? '', CALM = 8;
const read = k => { try { return JSON.parse(localStorage.getItem(k)) ?? {}; } catch { return {}; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be blocked: then there is no guard, the level of a phone is low all the same */ } };

/** the first level. mem = navigator.deviceMemory (Chrome and Edge only), card = name of the graphics card. In doubt the lower one: a player who wants more finds it in the settings, one whose page has died does not come back */
export function level(card, mem) {
  if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(card) || mem <= 4) return 'low';
  if (!/or similar/i.test(card) && /RTX (?!(20|30)50)|GTX 10[78]0|GTX 1660|Radeon (Pro )?(RX )?(Vega (56|64)|VII|[5-9]\d{3})|Arc.{0,6}[AB][57]\d0|Apple M\d+ (Pro|Max|Ultra)/i.test(card)) return mem ? 'high' : 'medium'; // Firefox only names a class ("or similar"): not a clear answer
  if (/^Apple GPU/.test(card)) return 'medium'; // Safari on a Mac tells nothing more, and phones never come here: such pages have several GB, a weak one gets fewer pixels by itself
  if (/NVIDIA|GeForce|Quadro|Radeon (RX|Pro|R9)/i.test(card)) return 'medium'; // older or small cards of their own
  return mem >= 8 && !/Intel.{0,8} HD Graphics|Mali|Adreno|PowerVR/i.test(card) ? 'medium' : 'low'; // the graphics share the memory of the machine: Intel UHD and Iris, Radeon Graphics, Apple M1. Unknown memory (Firefox): low
}
/** the name of the card the game will get. The context is given back at once */
function cardName() { try { const g = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }); if (!g) return ''; const e = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) ?? ''); g.getExtension('WEBGL_lose_context')?.loseContext(); return n; } catch { return ''; } }

export const guard = {
  /** starts in a row that died */
  dead: 0, /** the level has just been lowered */ lowered: false, on: false, busy: false, calm: 0, off: true,
  /** decides the level. asked: ?q= of the address. stored: the player's settings; `quality` stands in them only when the player (or this guard) has chosen it. test: a test page, always high unless asked otherwise */
  choose(asked, stored, test) {
    const ok = q => (LEVELS.includes(q) ? q : null), g = test ? {} : read(KEY); let name = ok(asked) ?? ok(stored.quality), small = PHONE || !!g.small;
    /* phones: the plain picture for whoever chose 'low', and after a start that died, until the next release */ this.fell = PHONE && !!g.plain && g.rel === REL && stored.quality !== 'phone' /* asked for again by hand */; let plain = asked === 'low' || stored.quality === 'low' || this.fell;
    if (g.on) { // the last start died with g.q
      this.dead = (g.rel === REL ? g.dead | 0 : 0) + 1; /* dead starts of an older release do not count */ const i = Math.max(0, LEVELS.indexOf(g.q)), had = small; if (i === 0 || this.dead > 1) small = true; name = PHONE || this.dead > 1 ? 'low' : LEVELS[Math.max(0, i - 1)]; if (PHONE && (g.q === 'low' || this.dead > 1)) { this.lowered = !plain; plain = this.fell = true; } this.lowered ||= name !== g.q || small !== had; /* a phone that died at 'medium' tries the finished picture first */
      if (PHONE) { delete stored.quality; RUN.auto = true; write('uj3.settings', stored); } else if (name !== g.q) { stored.quality = name; write('uj3.settings', stored); } else RUN.auto = !ok(stored.quality);
    } else this.dead = g.rel === REL ? g.dead | 0 : 0;
    if (!name) { RUN.auto = true; name = PHONE ? 'low' : test ? 'high' : level(RUN.card = cardName(), N.deviceMemory); }
    this.small = small; RUN.name = name; RUN.small = small && name === 'low'; RUN.fine = PHONE && RUN.small && !plain; RUN.lite = PHONE || RUN.small;
    if (!test) { try { this.trail = JSON.parse(localStorage.getItem(TRAIL)) ?? []; } catch { this.trail = []; } if (!Array.isArray(this.trail)) this.trail = []; this.trail = this.trail.slice(-3); this.trail.push(this.now = { r: REL, q: RUN.name + (RUN.fine ? ' fine' : RUN.small ? ' small' : ''), s: 'start', t: 0 }); this.off = false; this.on = true; this._mark(false); addEventListener('pagehide', () => this._mark(false)); document.addEventListener('visibilitychange', () => this._mark(!document.hidden && this.busy)); addEventListener('pageshow', e => { if (e.persisted) this._mark(this.busy); }); } // whoever leaves during the loading has not met a fault
    return RUN;
  },
  /** the game says itself what is wrong: no dead start */
  leave() { this._mark(false); this.off = true; },
  _mark(on) { if (this.off || on === this.on) return; this.on = on; write(KEY, { on, dead: this.dead, rel: REL, plain: this.fell || undefined, small: this.small && !PHONE, q: RUN.name }); },
  /** which step the start has reached, written down before the step begins: after a dead start it says where that was. Stays on the device; main.js shows it after two dead starts */
  trail: [], now: null,
  step(s, extra) { const n = this.now; if (!n || (n.s === s && !extra)) return; n.s = s; n.t = Math.round(performance.now() / 100) / 10; if (extra) n.x = String(extra).slice(0, 90); write(TRAIL, this.trail); },
  history() { return this.trail.slice(0, -1).filter(n => n && typeof n === 'object').map(n => `${n.r} · ${n.q} · ${n.s} · ${n.t} s${n.x ? ' · ' + n.x : ''}`).join('\n'); },
  /** the dangerous part begins: loading, or the first pictures of a drive */
  arm() { this.busy = true; this.calm = 0; this._mark(!document.hidden); },
  /** once per picture; busy: things are still being loaded */
  tick(dt, busy) { if (this.off) return; if (busy) { if (!this.busy) this.arm(); this.calm = 0; } else if (this.busy && (this.calm += dt) > CALM) { this.busy = false; this.dead = 0; this.on = true; this._mark(false); } },
  /** the graphics card gave up while loading: counts like a dead start, also when the page is loaded again by hand */
  lost() { this.step(this.now?.s, 'context lost'); if (this.off || !this.busy || document.hidden) return; this._mark(true); this.off = true; },
};
