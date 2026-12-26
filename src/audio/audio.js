// Everything you hear is synthesised here; there are no audio files. audio.js = lifecycle (gesture, pause, hidden tab), soundscape.js = mix.
import { Soundscape } from './soundscape.js';
import { STATIONS } from './radio.js';
import { ArcadeSound } from './arcade.js';
const BLINK_HZ = 1.5;

export async function create(ctx) {
  let ac = null, sc = null, busy = false, hidden = false, tSusp = 0, blink = 0, lastInd = 0, lost = 0;
  const live = !ctx.auto || ctx.params?.has?.('audio');          // automated screenshots stay silent and cheap unless they ask for it
  const wake = async () => {
    if (hidden || !live) return; if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; } if (busy) return; busy = true;
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!AC) return;
    try { const me = ac = new AC({ latencyHint: 'interactive' }); ac.addEventListener?.('error', () => { if (ac === me) drop(); }); ac.resume().catch(() => {}); const s = new Soundscape(ac, ctx); await s.init(); if (ac !== me) { s.dispose(); return; } try { s.arcade = new ArcadeSound(s); } catch (e) { console.warn('[audio] arcade', e); } s.prewarm(); sc = s; } catch (e) { console.error('[audio]', e); sc = null; }
  };
  // the output device went away (unplugged, driver restart): start over with a fresh context, at most five times
  const drop = () => { const old = ac, r = sc?.radio ?? 0; sc?.arcade?.dispose(); sc?.dispose(); sc = ac = null; busy = false; old?.close?.().catch(() => {}); if (++lost <= 5) setTimeout(() => wake().then(() => { if (r && sc) sc.tune(r, true); }), 400 * lost); };
  const click = e => { if (sc && e.target?.closest?.('button,[role=button],select,input[type=checkbox]')) sc.cue('uiClick', 0.45); };
  const vis = () => { hidden = document.hidden; if (!ac) return; clearTimeout(tSusp); if (hidden) { sc?.master.gain.setTargetAtTime(0, ac.currentTime, 0.05); tSusp = setTimeout(() => { if (hidden) ac.suspend(); }, 350); } else ac.resume().then(() => { if (sc) sc.master.gain.setTargetAtTime(sc.vol.master.v, ac.currentTime, 0.15); }).catch(() => {}); };
  for (const t of ['pointerdown', 'keydown', 'touchend']) addEventListener(t, wake, { capture: true, passive: true }); addEventListener('click', click, true); document.addEventListener('visibilitychange', vis); if (ctx.auto) wake();
  const api = {
    /** 0..1 position in the 1.5 Hz indicator cycle; lamps are lit while blinkOn (first half). */
    blinkPhase: 0, blinkOn: false,
    update(step, dt) {
      const ind = +(ctx.mods.vehicle?.state?.indicators ?? 0); if (!ind) blink = 0; else { if (!lastInd) blink = 0; else blink = (blink + step * BLINK_HZ) % 1; } lastInd = ind; api.blinkPhase = blink; const lamp = ctx.mods.car?.blinkOn; api.blinkOn = !!ind && (typeof lamp === 'boolean' ? lamp : blink < 0.5);   // the relay follows the lamps you see
      if (sc && !hidden) { sc.blinkOn = api.blinkOn; sc.update(step, dt); sc.arcade?.update(step, dt); }
    },
    radio: { stations: STATIONS.map(s => s.name), get index() { return sc?.radio ?? 0; }, set(i) { sc?.tune(i); }, next() { sc?.tune((sc?.radio ?? 0) + 1); } },
    play(name, gain = 1) { sc?.cue(name, gain); }, get context() { return ac; }, get soundscape() { return sc; },
  };
  return api;
}
