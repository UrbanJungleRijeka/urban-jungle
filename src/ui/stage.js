// The stage of the race menus: the picture of a circuit behind a screen, the outline of a circuit, and the barrier tape that is pulled across the window between the menu and the road.
import { BASE } from '../core/load.js'; import { RUN } from '../core/device.js';
export const lines = {}; const LINES = lines; fetch(`${BASE}data/tracks/lines.json`).then(r => r.ok ? r.json() : {}).then(j => Object.assign(LINES, j)).catch(() => {}); // made by tools/bake_tracks.mjs; without it the cards have no outline
/** phones get the small set (tools/small_tracks.mjs): a large picture takes 5.5 MB unpacked. Tablets and computers keep the large one */
export const photo = id => { const u = `${BASE}data/tracks/${RUN.small && Math.min(screen.width, screen.height) < 600 ? 's/' : ''}${id}.webp`; return globalThis.ujAsset?.(u) ?? u; };
export const outline = id => LINES[id] ? `<svg viewBox="0 0 100 60" aria-hidden="true"><path class="u" d="${LINES[id]}"/><path d="${LINES[id]}"/></svg>` : '';
/** shows the picture of a circuit in a box; the old one stays until the new one is there */
export function picture(box, id) {
  if (!box || box.dataset.id === id) return; box.dataset.id = id; const im = new Image(); im.src = photo(id);
  im.decode().then(() => { if (box.dataset.id !== id || !box.isConnected) return; const e = document.createElement('i'); e.style.backgroundImage = `url("${im.src}")`; box.append(e); setTimeout(() => { while (e.isConnected && box.firstChild !== e) box.firstChild.remove(); }, 450); }).catch(() => {});
}
let next = 0;
/** the pictures that will probably be asked for next */
export function ahead(ids) { clearTimeout(next); next = setTimeout(() => { for (const id of ids) new Image().src = photo(id); }, 400); }

const once = f => { let done = false; return () => { if (!done) { done = true; f(); } }; };
/** Tape across the window. It covers the picture, then f runs behind it (building a circuit can hold the page for a moment, the tape stands still then), then it is pulled away. */
export class Wipe {
  constructor(ui) { this.ui = ui; this.on = false; this.el = Object.assign(document.createElement('div'), { className: 'a-wipe', hidden: true }); this.el.innerHTML = '<div></div><b class="st"></b>'; ui.root.append(this.el); }
  run(f, text = '', id = '') {
    const e = this.el, S = this.ui.ctx.settings; if (this.on || document.hidden || S.reducedMotion || matchMedia('(prefers-reduced-motion:reduce)').matches) return f(); this.on = true; e.firstChild.innerHTML = outline(id); e.lastChild.textContent = text; e.hidden = false; this.ui.ctx.events.emit('ui', { name: 'wipe' });
    const end = once(() => { e.hidden = true; this.on = false; }), out = once(() => { e.animate([{ transform: 'none' }, { transform: 'translateX(118%)' }], { duration: 320, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).onfinish = end; setTimeout(end, 700); });
    const mid = once(() => { try { f(); } finally { requestAnimationFrame(() => requestAnimationFrame(out)); setTimeout(out, 600); } }); for (const a of e.getAnimations()) a.cancel();
    e.animate([{ transform: 'translateX(-118%)' }, { transform: 'none' }], { duration: 230, easing: 'cubic-bezier(.4,0,.6,1)' }).onfinish = () => requestAnimationFrame(() => setTimeout(mid)); setTimeout(mid, 450);
  }
}
