// Interface root: owns settings, the HUD, the screens, the menu camera and the few actions that need the browser.
import { installFont } from './font.js';
import { t, setLang } from './i18n.js';
import { CityMap } from './map.js';
import { Hud } from './hud.js';
import { Screens } from './screens.js';
import { ArcadeHud } from './arcade_hud.js';
import { morcicURL } from './arcade_screens.js';
import { Wipe } from './stage.js';
import { Touch } from './touch.js';
import './arcade.css';
import './stage.css';
import './online.css';
import './paint.css';
// Menu flights over the real city: [centre x, y, z, radius, height, start angle, speed]
const FLIGHTS = [[-60, 12, 110, 330, 120, 2.3, 0.022], [120, 8, 330, 190, 62, 3.4, -0.03], [-250, 10, 20, 210, 70, 3.9, 0.03], [1020, 118, -440, 230, 62, 2.6, 0.026], [380, 10, 90, 240, 88, 2.0, -0.026]];

export async function create(ctx) {
  await installFont(); const C = await import('../game/circuits.js').catch(e => { console.warn('[ui] circuits', e); return null; }), ui = new UI(ctx, C); ui.sents = []; /* every run the service has taken since the start: which one belongs to a link is known by its value */ // a broken circuit file leaves the old menu, not an empty screen
  if (ctx.params?.has('arcadefake') && C) { const { FakeArcade } = await import('./arcade_fake.js'); ui.fake = new FakeArcade(ctx, ui, ctx.params.get('arcadefake') === 'new'); }
  ctx.mods.online ??= await import('../arcade/online.js').catch(e => { console.warn('[ui] online', e); return null; }); const N = ctx.mods.online; ui.release = import.meta.env.VITE_RELEASE ?? 'dev'; if (N) { N.setup({ version: ui.release }); N.on('sent', e => { ui.sent = e; ui.sents.push(e); if (ui.ranked?.track === e.track) ui.ranked = null; ui.screens._placeLine(); }); N.on('nick', () => ui.screens._placeLine()); } ctx.events.on('race', e => { if (/^(grid|count)$/.test(e.phase)) ui.sent = ui.ranked = ui.held = null, ui.sents = []; }); /* a new run: the place of the last one is not its own */ ctx.events.on('ranked', e => ui.screens._ranked(e)); ctx.events.on('rival', () => ui.screens._rivalPaint());
  if (!ctx.auto || ctx.params?.has('menu')) ui.screens.open('main'); else ui.onScreen(null);
  await ui.map.load(); if (!ui.map.baked && !ctx.auto) { const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 1; g.drawImage(ui.map.raster(), 0, 0, 1, 1); g.getImageData(0, 0, 1, 1); } // no baked map: paint it behind the loading screen; the read-back makes a lazy canvas do the work now
  ctx.events.on('ready', () => ui.ready()); ctx.events.on('menu', () => ui._access()); return ui;
}
class UI {
  constructor(ctx, C) {
    this.ctx = ctx; this.C = C; this.circuits = C?.CIRCUITS ?? []; if (typeof ctx.settings.motionBlur === 'boolean') ctx.settings.motionBlur = ctx.settings.motionBlur ? 1 : 0; // was a switch
    this.root = document.getElementById('ui') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ui' })); if (!ctx.settings.lang) { const L = (navigator.languages?.[0] ?? navigator.language ?? 'hr').toLowerCase(); ctx.settings.lang = ctx.auto || /^(hr|bs|sr|sh|sl|mk)/.test(L) ? 'hr' : 'en'; } setLang(ctx.settings.lang); addEventListener('keydown', e => { if (!e.target?.closest?.('input,textarea')) this.typed = true; }, { capture: true }); /* not the keyboard on the glass, which writes a nickname */ this.map = new CityMap(ctx); this.menuT = 0; this.flight = 1; this.wish = {}; /* hour and weather chosen before there is a sky */
    this.hud = new Hud(this); this.ahud = new ArcadeHud(this); this.root.append(Object.assign(document.createElement('p'), { className: 'attrib drive', textContent: '© OpenStreetMap contributors' })); /* the credit of the map: always on the page, hidden only where a screen carries its own (arcade.css) */ this.root.style.setProperty('--morcic', `url(${morcicURL()})`); this.screens = new Screens(this); this.wipe = new Wipe(this); this.touch = new Touch(this); this._scale(); addEventListener('resize', () => { this._scale(); if (this.screen === 'map') this.screens._mapDraw(); if (this.screen === 'arcres') this.screens._chHead(); });
    const E = ctx.events, open = n => { if (!this.screen && ctx.state.started && (/^(pause|report)$/.test(n) || !this.arc?.session)) this.screens.open(n); }; E.on('action', a => { switch (a?.name) { case 'pause': open('pause'); break; case 'map': open('map'); break; case 'photo': open('photo'); break; case 'report': open('report'); break; case 'garage': open('garage'); break; case 'streetview': if (!this.screen && !this.arc?.session) this.streetView(); break; } });
    // key N: the audio module steps the station itself; store the result so the settings screen and the next session agree
    E.on('action', a => { if (a?.name !== 'radio' || this.screen || !ctx.state.started) return; const was = +ctx.settings.radio || 0; setTimeout(() => { ctx.settings.radio = (was + 1) % ((ctx.mods.audio?.radio?.stations?.length ?? 3) + 1); this.saveSettings('radio'); this.hud.toast(`${t('ctl.radio').split(',')[0]}: ${this.station(ctx.settings.radio)}`, 'info', 1.6, 'radio'); }); });
    E.on('camera', e => { if ((ctx.mods.cameras?.modes ?? ['cockpit', 'hood', 'chase', 'far', 'wheel']).includes(e?.mode) && e.mode !== 'orbit' && ctx.state.started && !this.screen) { ctx.settings.camera = e.mode; this.saveSettings('camera'); } });
    E.on('mission', m => { if (m.phase === 'success' || m.phase === 'fail') this.screens.open('result', m); }); E.on('gameover', r => this.screens.open('over', r));
    document.addEventListener('visibilitychange', () => { if (document.hidden && !ctx.auto) open('pause'); });
    { const go = () => { const d = this.hud.line; if (d && d === this.atStart()) this.screens.press(`drive:${d.id}`); }; addEventListener('keydown', e => { if (/^(Numpad)?Enter$/.test(e.code) && !e.repeat) go(); }); E.on('action', a => { if (a?.name === 'interact' && !ctx.mods.game?.hud?.prompt) go(); }); }
    if (!ctx.mods.input) addEventListener('keydown', e => { const n = { Escape: 'pause', KeyM: 'map', KeyP: 'report', KeyO: 'photo', KeyV: 'streetview', KeyF: 'interact' }[e.code]; if (n && !e.repeat) E.emit('action', { name: n }); });
  }
  /** the arcade module (or its stand-in); arcadeOn = it can be driven, otherwise the menu stays as it was before */
  get arc() { return this.fake ?? this.ctx.mods.arcade; } get arcadeOn() { return !!this.arc?.start && !!this.circuits.length; }
  def(id) { return this.circuits.find(c => c.id === id) ?? null; } open1(d) { return !!this.ctx.settings.unlockAll || this.arc.open?.(d) !== false; }
  /** geometry of a circuit, or null when it cannot be built (said once) */
  circuit(id) { const d = this.def(id); if (!d) return null; try { return this.C.buildCircuit(this.early ? { ...d, id: `early-${d.id}` } : d, this.ctx); /* without the walls it is only good for the map: kept under another name, or the race would drive that line */ } catch (e) { if (!(this.badC ??= new Set()).has(id)) { this.badC.add(id); console.warn('[ui] circuit', id, e); } return null; } }
  station(i) { return (i && this.ctx.mods.audio?.radio?.stations?.[i - 1]) || t(`radio.${i}`); }
  /** free roam, the car stands or rolls at the start line of an open circuit: that circuit, first one without a medal. Else null */
  atStart() {
    const G = this.ctx.mods.game, p = this.ctx.mods.vehicle?.state?.pos; if (!p || !this.arcadeOn || this.screen || this.ctx.mods.vehicle.state.flying || G?.racing || G?.mode !== 'free' || G.mission || this.arc.session) return null;
    const L = this.circuits.filter(d => { const a = d.path?.[0]; return a && Math.hypot(a[0] - p.x, a[1] - p.z) < 14 && this.open1(d); }); return L.find(d => !this.arc.save?.runs?.[d.id]?.m) ?? L[0] ?? null;
  }
  /** the menu is open, the city is still being built behind it */
  get early() { return !this.ctx.state.city && !!this.ctx.want; }
  get screen() { return this.screens.name; }
  open(n, a) { this.screens.open(n, a); } close() { this.screens.close(); }
  /** small jpeg of the current picture for the stamp book */
  thumb() { const { ctx } = this; if (ctx.mods.post?.render) ctx.mods.post.render(0); else ctx.renderer.render(ctx.scene, ctx.camera); const c = document.createElement('canvas'), W = ctx.canvas.width, H = ctx.canvas.height, k = Math.min(W / 4, H / 3); c.width = 200; c.height = 150; try { c.getContext('2d').drawImage(ctx.canvas, (W - 4 * k) / 2, (H - 3 * k) / 2, 4 * k, 3 * k, 0, 0, 200, 150); return c.toDataURL('image/jpeg', 0.72); } catch { return null; } }
  /** garage: the camera walks round the car, which stands to the right of the panel */
  _garageCam(dt) {
    const s = this.spin, v = this.ctx.mods.vehicle?.state, c = this.ctx.camera; if (!s || !v) return; s.t += dt; if (s.t > 0 && !this.ctx.settings.reducedMotion) s.yaw += dt * 0.12; const h = -v.heading * Math.PI / 180 + s.yaw, C = this.ctx.colliders, tx = v.pos.x, ty = v.pos.y + 0.62, tz = v.pos.z; let d = 7.8; const wall = (x, z) => C.query(x, z, 0.5, ty, ty + 1).some(o => /building|wall/.test(o.kind)); for (; d > 4.6; d -= 0.4) if (!wall(tx + Math.sin(h) * d, tz + Math.cos(h) * d) && !wall(tx + Math.sin(h) * d * 0.7, tz + Math.cos(h) * d * 0.7)) break; this.gd = this.gd ? this.gd + (d - this.gd) * Math.min(1, dt * 3) : d; d = this.gd;
    const g = this.ctx.ground.heightAt(tx + Math.sin(h) * d, tz + Math.cos(h) * d); c.position.set(tx + Math.sin(h) * d, Math.max(v.pos.y + 1.35, Math.min(g, v.pos.y + 3) + 0.5), tz + Math.cos(h) * d); c.lookAt(tx, ty, tz); c.fov = 40; c.near = 0.1; const w = innerWidth, q = innerHeight; c.setViewOffset(w, q, -w * (w > 700 ? 0.19 : 0), w > 700 ? 0 : q * 0.22, w, q); this.off = true; this.garage = true;
  }
  get touchOnly() { return this.touch?.on || !this.typed && matchMedia('(hover: none) and (pointer: coarse)').matches && ![...(navigator.getGamepads?.() ?? [])].some(Boolean); }
  /** the showroom: if walls, bins or cars stand round the car, it is shown at a clear spot and put back afterwards. Never during a job. */
  garageSpot(on) {
    const V = this.ctx.mods.vehicle, G = this.ctx.mods.game, v = V?.state; if (!v || !G) return; if (on) V.land?.(); if (!on) { if (this.parked) { V.reset(this.parked); this.parked = null; } return; } if (G.mission || this.parked) return;
    const C = this.ctx.colliders, g = this.ctx.ground, clear = (x, z) => { const y = g.heightAt(x, z); return !C.query(x, z, 6.4, y + 0.3, y + 2.2).some(o => o.kind !== 'quay'); }; if (clear(v.pos.x, v.pos.z)) return;
    const s = G.start, a = s.heading; let best = null, bd = 1e9; for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) { const x = s.x + i * 6, z = s.z + j * 6, d = Math.hypot(i, j); if (d >= bd || !/road|parking|paved/.test(g.surfaceAt(x, z)) || Math.abs(g.heightAt(x + 4, z) - g.heightAt(x - 4, z)) > 0.3 || !clear(x, z)) continue; bd = d; best = { x, z }; } // nearest level spot to the start on the Riva with nothing within 6 m
    if (best) { this.parked = { x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading }; V.reset({ ...best, heading: a }); }
  }
  spinOff() { this.garage = false; this.gd = 0; if (this.ctx.state.started || this.off) { this.off = false; this.ctx.camera.clearViewOffset(); this.ctx.camera.updateProjectionMatrix(); } }
  ready() { if (!this.ctx.auto || this.ctx.params?.has('live')) import('../vehicle/others.js').then(({ Others }) => { this.others = new Others(this.ctx, this); }).catch(e => console.warn('[ui] others', e)); if (!this.ctx.auto) this.ctx.mods.online?.flush?.(); const W = this.wish, E = this.ctx.mods.environment; if (W.weather !== undefined) E?.setWeather?.(W.weather, true); if (W.time !== undefined) E?.setTime?.(W.time); this.wish = {}; this._still(); this.ctx.mods.game?.looks?.apply({ ...this.ctx.mods.game.profile.look }); if (this.ctx.settings.gentleBrake === undefined) this.ctx.settings.gentleBrake = true; this._access(); if (/^(main|album)$/.test(this.screen ?? '')) this.screens.refresh(); else if (/^(races|drifts)$/.test(this.screen ?? '')) { const s = this.screens; s._shownA = null; s._track(s.sel[this.screen === 'races' ? 'race' : 'drift']); } }
  _scale() { this.root.style.fontSize = `${Math.max(innerHeight < 500 ? 11 : 13.5, Math.min(innerHeight * 0.0152, innerWidth * 0.0087)) * (this.ctx.settings.uiscale ?? 1)}px`; this.root.style.setProperty('--hs', (this.ctx.settings.hudscale ?? 1) / (this.ctx.settings.uiscale ?? 1)); }
  /** the veil of main.js is up: there is no whole picture of the city yet */
  get veiled() { return document.getElementById('veil')?.style.opacity === '1'; }
  /** which still the veil shows: by the hour of the city now (a night race started before its street is ready) */
  _still() { document.documentElement.toggleAttribute('data-night', (this.ctx.mods.environment?.night ?? 0) > 0.5); }
  onScreen(name) { const s = this.ctx.state; this.wait = !name && !!s.hold; if (name) { s.paused = true; if (name === 'main') { s.started = false; this.hud.cold = true; this.map.shut(); } } else { s.paused = false; s.started = true; this.map.dusk(); } this._huds(); this.root.dataset.screen = name ?? ''; document.body.classList.toggle('playing', !name); }
  _huds() { const s = this.inS = !!this.arc?.session, on = !this.screens?.name; this.hud.show(on && !s && !this.wait); this.ahud.show(on && s); this.ahud.root.classList.toggle('wait', !!this.wait); }
  _access() { const S = this.ctx.settings, d = this.root.dataset; d.cb = S.colors ?? 'std'; d.contrast = S.contrast ? 1 : 0; d.calm = S.reducedMotion ? 1 : 0; }
  saveSettings(key) { try { localStorage.setItem('uj3.settings', JSON.stringify(this.ctx.settings)); } catch { /* blocked storage */ } if (key === 'hudscale' || key === 'uiscale') this._scale(); if (key === 'colors' || key === 'contrast') this._access(); if (key === 'lang') { this.hud.lang(); this.ahud.lang(); this.touch.lang(); } this.ctx.events.emit('settings', { key, ...this.ctx.settings }); }

  streetViewUrl() { const v = this.ctx.mods.vehicle?.state, m = this.ctx.city.meta, x = v?.pos.x ?? 0, z = v?.pos.z ?? 0; return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${(m.lat0 - z / m.kz).toFixed(6)},${(m.lon0 + x / m.kx).toFixed(6)}&heading=${Math.round(v?.heading ?? 0) % 360}`; }
  streetView() { const w = window.open(this.streetViewUrl(), '_blank'); if (w) w.opener = null; this.ctx.events.emit('toast', { text: t(w ? 'toast.sv' : 'toast.popup'), kind: w ? 'info' : 'warn' }); }
  savePhoto() {
    const { ctx } = this; if (ctx.mods.post?.render) ctx.mods.post.render(0); else ctx.renderer.render(ctx.scene, ctx.camera); // same task as the read-back, so no preserveDrawingBuffer needed
    const c = document.createElement('canvas'), W = c.width = ctx.canvas.width, H = c.height = ctx.canvas.height, g = c.getContext('2d'), h = Math.max(11, Math.round(H * 0.017)), text = '© OpenStreetMap contributors'; g.drawImage(ctx.canvas, 0, 0); g.font = `600 ${h}px sans-serif`; const w = g.measureText(text).width + h; g.fillStyle = '#14262bb0'; g.fillRect(W - w - h / 2, H - h * 2, w, h * 1.5); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(text, W - w, H - h * 1.22); // the picture carries the credit of the map
    c.toBlob(b => { if (!b) return; const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: `urban-jungle-rijeka-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); this.photo = b.size; this.hud.toast(t('toast.saved'), 'good'); }, 'image/png');
  }
  /** slow flight over the city behind the main menu; the picture is shifted so the container on the left covers nothing important */
  _menuCam(dt) {
    if (this.screen === 'garage') return this._garageCam(dt);
    if (this.screen === 'main' && this.arcadeOn && this.screens._cam) return this.screens._cam(dt);
    if (!this.veiled) this.menuT += dt; const F = FLIGHTS[this.flight % FLIGHTS.length], c = this.ctx.camera; if (this.menuT > 26) { this.menuT = 0; this.flight++; this.flown = true; } const a = F[5] + this.menuT * F[6], g = this.ctx.ground, x = F[0] + Math.sin(a) * F[3], z = F[2] + Math.cos(a) * F[3], y = Math.max(F[1] + F[4], g.heightAt(x, z) + 28); c.position.set(x, y, z); c.lookAt(F[0], F[1], F[2]); if (c.fov !== 42 || c.near !== 0.3) { c.fov = 42; c.near = 0.3; } // the sky dome has radius 1, so near stays below it
    const w = innerWidth, h = innerHeight; c.setViewOffset(w, h, -w * 0.17, 0, w, h); this.off = true;
    const cut = String(!!this.flown && this.menuT < 0.7); if (this.root.dataset.cut !== cut) this.root.dataset.cut = cut;
  }
  update(step, dt) {
    this.others?.update(dt); this.screens.update(dt); this.touch.update(dt); const s = this.ctx.state, menu = !s.started; if (menu) { /* main.js places the menu camera early in the frame, before shadows and detail levels use it */ } else if (this.screen === 'garage') this._garageCam(dt); else if (this.off) { this.off = false; this.ctx.camera.clearViewOffset(); this.ctx.camera.near = 0.1; this.ctx.camera.updateProjectionMatrix(); this.root.dataset.cut = 'false'; }
    this.fake?.update(step); const wait = !menu && this.veiled; if (this.inS !== !!this.arc?.session || !!this.wait !== wait) { this.wait = wait; if (wait) this._still(); this._huds(); } if (this.screen) return; if (!this.inS) return this.hud.update(dt); this.ahud.update(dt);
    const f = this.ahud.fin; if (f) this.ahud.finish(dt); if (f && (this.ahud.finT > 6 || this.arc.hud?.phase === 'result')) { this.ahud.fin = null; this.screens.open('arcres', f); }
  }
}
