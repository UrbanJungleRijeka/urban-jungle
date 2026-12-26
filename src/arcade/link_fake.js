// Stand-in for the calls of online.js that the links need, with invented answers: for building the pages without the service. Never part of a release.
//   import * as fake from './link_fake.js'; const net = { ...online, ...fake };      then link.open(link.read(), net) and link.make(track, ghost, net)
// OPENING a link: the last character of the code chooses the case, the circuit is taken from the address.
//   #r04-BBBBBBB2 ready              #r04-BBBBBBB3 the own run          #r04-BBBBBBB4 not stored any more     #r04-BBBBBBB5 driven with another car    #r04-BBBBBBB6 service away
//   #r04-BBBBBBB7 ready after 3 s    #r04-BBBBBBB8 longest nickname     #r04-BBBBBBB9 a nickname that must not become HTML (the real service refuses it)
//   #r04-BBBBBBBC a very slow time   #r04-BBBB    link cut off          #r99-BBBBBBB2 circuit unknown         #d02-BBBBBBB2 the same for drift
// MAKING a link: set `next` before the tap, for example next.wait = 4000 (the longest the real call takes), next.why = 'full' or 'busy', next.replaced = true (the 41st link)
// THE DEVICE: device({ sheet: true }) a phone with a share sheet, { sheet: 'closed' } the player closes it, { sheet: 'failed' }, { sheet: false } none; { copy: false } the clipboard refuses. Lasts until the page is loaded again
import { pack, unpack } from './ghost_pack.js';
import { read } from './link.js';
const pause = ms => new Promise(y => setTimeout(y, ms)), runs = new Map();
/** why: null = works, or 'nick' 'gone' 'rules' 'busy' 'full' 'offline' 'key' */
export const next = { why: null, replaced: false, wait: 300 };
export const base = { url: 'data/ghosts/' };
/** Nevia's run stands in for the friend's: recording number 9000 + 1 to 10 (races) or 11 to 20 (drift) */
export async function ghost(id) {
  const n = id - 9000; if (!(n >= 1 && n <= 20)) return null; const track = `${n > 10 ? 'd' : 'r'}${String(n > 10 ? n - 10 : n).padStart(2, '0')}`; if (runs.has(track)) return runs.get(track);
  try { const g = await (await fetch(`${base.url}${track}.json`)).json(), b = pack(g, track[0] === 'd' ? 'drift' : 'race'); runs.set(track, b); return b; } catch { return null; }
}
export async function linked(code) {
  const k = String(code).at(-1), track = read()?.track ?? 'r04', drift = track[0] === 'd', id = 9000 + (drift ? 10 : 0) + Number(track.slice(1)); await pause(k === '7' ? 3000 : 150); if (k === '4') return { ok: false, why: 'gone' }; if (k === '6') return { ok: false, why: 'offline' };
  const bytes = await ghost(id), g = bytes && unpack(bytes); if (!g) return { ok: false, why: 'offline' }; const value = k === 'C' ? (drift ? 120 : 3599999) : drift ? g.score : Math.round(g.s.at(-1) * 1000);
  const r = { track, rules: k === '5' ? 'real1' : 'now', kind: drift ? 'drift' : 'race', value, nick: { 8: 'WWWWWWWWWWWWWWWW', 9: '<b>Ana</b>&amp;' }[k] ?? 'Ana', age: 7200, ghost: id, me: k === '3', from: 'uj-stand-in' /* no_fake.mjs looks for this word in a finished build */ }; return k === '5' ? { ...r, ok: false, why: 'rules' } : { ...r, ok: true };
}
export async function share() { await pause(next.wait); return next.why ? { ok: false, why: next.why } : { ok: true, code: 'BBBBBBB2', replaced: next.replaced }; }
export function device({ sheet, copy } = {}) {
  const set = (k, value) => Object.defineProperty(navigator, k, { value, configurable: true }), fail = name => Promise.reject(Object.assign(new Error(name), { name }));
  if (sheet !== undefined) { const real = globalThis.matchMedia?.bind(globalThis); set('share', sheet ? o => { console.log('[share]', o); return sheet === true ? Promise.resolve() : fail(sheet === 'closed' ? 'AbortError' : 'NotAllowedError'); } : undefined); globalThis.matchMedia = q => q === '(pointer: coarse)' ? { matches: !!sheet } : real(q); }
  if (copy !== undefined) set('clipboard', { writeText: s => copy ? (console.log('[copied]', s), Promise.resolve()) : fail('NotAllowedError') });
}
