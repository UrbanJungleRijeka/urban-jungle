import { probe } from './core/probe.js'; // first: it may end this load before anything else begins
import * as THREE from 'three';
import { loadCity, BASE } from './core/load.js';
import { begin } from './world/buildings/thread.js';
import { Ground } from './core/ground.js';
import { RoadGraph } from './core/roads.js';
import { Colliders } from './core/collide.js';
import { Emitter } from './core/events.js';
import { PRESETS } from './core/quality.js';
import * as textures from './core/textures.js';
import { Warm } from './core/warm.js';
import { slimShaders } from './core/slim.js';
import { Lean, letGo } from './core/lean.js';
import { Slice } from './core/slice.js';
import { wholePictures } from './core/whole.js';
import { smallPictures } from './core/small.js';
import { KTX, instead, ktxCard } from './core/ktx.js';
import { PHONE, RUN, guard } from './core/device.js';
import { away } from './core/away.js';
import { WEBKIT, noFlat, withoutFlat } from './core/noflat.js';
import { Load } from './ui/load.js';

// at the rim of a triangle several samples per pixel read values from beyond its edge: a root or a power of something below zero there is not a number, and bloom spreads one such pixel over the whole picture
THREE.ShaderChunk.opaque_fragment = 'outgoingLight = clamp( outgoingLight, vec3( 0.0 ), vec3( 2000.0 ) );\n' + THREE.ShaderChunk.opaque_fragment;
const q = new URLSearchParams(location.search);
// Direct links to playable lighting previews on the Riva. Use the existing
// free-drive entry point without changing the saved time, camera or quality.
const showcase = !!import.meta.env?.DEV && ['day', 'sunset', 'night'].includes(q.get('showcase')) /* a tool of the workshop: it starts like a test, without menu, sound and the guard for phones, so the public page does not know it */, directDrive = showcase && !q.has('auto');
const dryDay = q.get('showcase') === 'day';
if (showcase) {
  const night = q.get('showcase') === 'night';
  const start = dryDay ? { x: -254, z: 81.55, h: 299, time: 11.25 }
    : night ? { x: -285, z: 65, h: 298, time: 19.57 } : { x: -250, z: 84.5, h: 299, time: 18.25 };
  if (directDrive) q.set('run', '1');
  q.set('auto', '1');
  for (const [k,v] of Object.entries({ ...start, weather: 'clear', cam: 'chase' })) if (!q.has(k)) q.set(k,v);
}
const auto = q.has('auto');
const only = q.get('only')?.split(',') ?? null, skip = q.get('skip')?.split(',') ?? [];
const errors = []; addEventListener('error', e => errors.push(String(e.message))); addEventListener('unhandledrejection', e => errors.push(String(e.reason?.stack ?? e.reason)));
const stored = (() => { try { return JSON.parse(localStorage.getItem('uj3.settings')) ?? {}; } catch { return {}; } })();
// the loading screen speaks the language the menu will start in: same rule as ui/ui.js (saved choice, else the browser's; tests are Croatian)
try { const L = (navigator.languages?.[0] ?? navigator.language ?? 'hr').toLowerCase(); document.documentElement.lang = stored.lang ? (stored.lang === 'en' ? 'en' : 'hr') : auto || /^(hr|bs|sr|sh|sl|mk)/.test(L) ? 'hr' : 'en'; } catch { /* stays Croatian */ }
const say = (hr, en) => document.documentElement.lang === 'en' ? en : hr;
const boot = document.getElementById('boot') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'boot', innerHTML: '<div><u></u><span class="sub"></span></div><p></p>' })), bootLine = boot.querySelector('u'), bootText = boot.querySelector('p'); boot.querySelector('.sub').textContent = say('Rijeka 1:1, utrke i drift', 'Rijeka 1:1, racing and drifting'); // stands in index.html: it is there before this file has arrived
const progress = (f, msg) => { bootLine.style.clipPath = `inset(0 ${100 - Math.min(100, f * 78).toFixed(1)}% 0 0)`; /* the last step is 1.2 */ bootText.textContent = msg; return new Promise(r => setTimeout(r)); };

guard.choose(q.get('q') ?? (probe ? 'low' : null), stored, auto || !!probe); const quality = { ...PRESETS[RUN.small ? RUN.fine ? 'phoneFine' : 'phone' : RUN.name], ...(import.meta.env?.DEV && q.has('pq') ? JSON.parse(q.get('pq')) : {}) /* workshop: single values of the level, to measure what each costs */ }; // the player's choice, else what the device can carry; one level less when the last start died (core/device.js)
textures.setAnisotropy(quality.aniso);
const canvas = document.getElementById('view');
const renderer = (() => { try { return new THREE.WebGLRenderer({ canvas, antialias: !quality.post && !quality.phone, depth: !quality.finish /* phones: only finished pictures arrive here, the depth lies with the city's own target */, powerPreference: 'high-performance', logarithmicDepthBuffer: false }); } catch (e) { guard.leave(); fatal(say('Preglednik nije uspio pokrenuti 3D prikaz (WebGL 2). Zatvori druge kartice i pokušaj ponovno.', 'The browser could not start 3D graphics (WebGL 2). Close other tabs and try again.')); throw e; } })();
noFlat(renderer.getContext(), q.has('noflat') ? q.get('noflat') === '1' : WEBKIT);
const texts = quality.phone ? slimShaders(renderer.getContext(), q.get('slim') !== '0') : null; // phones: shader texts without the branches that are switched off
if (probe) { probe.card(renderer.getContext()); probe.shaders(renderer.getContext()); if (probe.steps) probe.end(); }
ktxCard(renderer, RUN.fine);
const pictures = quality.phone ? smallPictures(renderer.getContext()) : q.get('texold') === '1' || PHONE ? null : wholePictures(renderer.getContext()); // pictures go to the card in one piece: half the memory on Windows. ?texold=1: as before
renderer.debug.checkShaderErrors = !!import.meta.env?.DEV;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.08, quality.far);
camera.position.set(0, 30, 120);

// dynamic imports so that one broken or missing module never takes the whole game down
const MODULES = {
  environment: [['Nebo, more i svjetlo', 'Sky, sea and light'], () => import('./world/environment.js')], streets: [['Ulice', 'Streets'], () => import('./world/streets.js')],
  landmarks: [['Znamenitosti', 'Landmarks'], () => import('./world/landmarks.js')], buildings: [['Zgrade', 'Buildings'], () => import('./world/buildings.js')],
  props: [['Drveće, rasvjeta i znakovi', 'Trees, lamps and signs'], () => import('./world/props.js')], vehicle: [['Fizika vožnje', 'Driving physics'], () => import('./vehicle/physics.js')],
  expansion: [['Rijeka i okolica', 'Greater Rijeka'], () => import('./world/expansion/index.js')],
  car: [['Automobil', 'Car'], () => import('./vehicle/car.js')], cameras: [['Kamere', 'Cameras'], () => import('./vehicle/cameras.js')], input: [['Upravljač', 'Controls'], () => import('./vehicle/input.js')],
  audio: [['Zvuk', 'Sound'], () => import('./audio/audio.js')], game: [['Misije', 'Jobs'], () => import('./game/game.js')], arcade: [['Utrke i drift', 'Racing and drifting'], () => import('./arcade/arcade.js')], ui: [['Sučelje', 'Menus'], () => import('./ui/ui.js')], post: [['Efekti', 'Effects'], () => import('./world/post.js')], google: [['Google 3D', 'Google 3D'], () => import('./world/google.js')],
};
// each file is asked for once. Safari before version 27 gives a second import() of a file that still waits (environment, props: 'await' at their top level) back too early, and the module fails (WebKit bug 242740)
for (const m of Object.values(MODULES)) { const ask = m[1]; let p = null; m[1] = () => p ??= ask(); }
const ctx = {
  phone: PHONE, /** one thing after another, nothing twice: phones and tablets */ lite: RUN.lite,
  THREE, scene, camera, renderer, canvas, quality, textures, auto, params: q, settings: stored, events: new Emitter(), colliders: new Colliders(),
  shared: { uTime: { value: 0 }, uWet: { value: 0 }, uNight: { value: 0 }, uRain: { value: 0 } },   // plug these uniform objects straight into shaders
  mods: {}, state: { paused: !auto, started: auto, time: 0, hold: !auto, slow: 1 }, // slow: share of the normal speed of time, only for the moment after the flag (arcade/party.js); hold: a started drive still waits for its shaders (arcade.js keeps the grid until then)
};
// ---- resolution: native x preset, capped in total pixels, then scaled down when the GPU cannot keep up
let resScale = 1; const basePixelRatio = () => { const want = auto && !directDrive ? 1 : devicePixelRatio * quality.pixelRatio, px = innerWidth * innerHeight * want * want; return px > quality.maxPixels ? want * Math.sqrt(quality.maxPixels / px) : want; };
let sized = '';
function resize() { const w = innerWidth, h = innerHeight; if (!w || !h) return; const k = [w, h, basePixelRatio() * resScale].join(); if (k !== sized) renderer.setDrawingBufferSize(w, h, basePixelRatio() * resScale); sized = k; /* both at once: each change of the canvas waits for the card */ camera.aspect = w / h; camera.updateProjectionMatrix(); ctx.mods.post?.resize?.(w, h); }
let slow = 0, fast = 0, hold = 0, ceiling = 1, bad60 = 0; const racing = () => /^(run|count)$/.test(ctx.mods.arcade?.session?.phase ?? '');
function autoResolution(ms) { // ms = real frame time; needs a second of evidence, and never oscillates: a level that proved too slow becomes the ceiling
  if (ctx.settings.dynamicRes === false || ms > 250) return; if (hold > 0) { hold -= ms; return; }
  if (ms > 21) { slow += ms; bad60++; fast = 0; } else { fast += ms; slow = Math.max(0, slow - ms * 2); if (!slow) bad60 = 0; }
  if (slow > 1000 && resScale > 0.55) { ceiling = Math.max(0.55, resScale - (slow / bad60 > 32 ? 0.2 : 0.1)); resScale = ceiling; slow = bad60 = 0; hold = 1500; resize(); }
  else if (fast > 30000 && resScale < 1 && !racing()) { ceiling = Math.min(1, ceiling + 0.05); resScale = ceiling; fast = 0; hold = 1500; resize(); }
}
// ---- start-up without waiting for the shader compiler (core/warm.js). The menu opens as soon as the modules are there; behind it a veil until the first whole picture; hidden things follow while the menu is open.
// stage 0: programs of what is on the screen, 1: everything else and all uploads, 2: done. A drive starts (go) when the view from the car is whole and on the card; what is hidden (rain, night, far places) follows a little per frame during the countdown.
/** ctx.slice: long work pauses for the menu (core/slice.js). ?slice=1: on test pages too, to compare the results */
const slice = ctx.slice = new Slice(20); if (q.get('slice') === '1') slice.on = true;
const region = q.get('region') !== '0' && (!RUN.lite || (RUN.fine && KTX.on) || q.get('region') === '1'); /* phones: in squares ahead of the car (expansion/squares.js), only together with the compressed pictures, or the memory does not suffice (docs/PHONE.md). After a start that died they keep the centre. ?region=0 leaves it out, ?region=1 forces it */ const uses = n => (n !== 'expansion' || region) && !(only && !only.includes(n)) && !skip.includes(n), CORES = Math.max(4, Math.min(16, navigator.hardwareConcurrency || 8)), tick = () => new Promise(r => setTimeout(r, 12));
// The menu comes first: these modules need only the map. The city is built behind the open menu, and 'ready' says that all of it is there. COST: share of each module in the bar (measured, cold visit)
const FIRST = ['vehicle', 'input', 'audio', 'game', 'arcade', 'ui'], COST = { expansion: 18, environment: 20, streets: 16, landmarks: 16, buildings: 30, props: 47, car: 4, cameras: 2, post: 1, google: 1 }; let since = 0, after = 0, high = 0, loaded = 0, want = null, floor = 0, part = null, wanted = '';
/** share of the module under way: from the time that a unit of COST took so far; it never says that a module is done before it is */
const inside = () => { if (!part) return 0; const x = (performance.now() - part.t) / part.ms; return part.share * (x < 0.7 ? x : 0.7 + 0.28 * (1 - 1 / (1 + (x - 0.7) * 3))); };
/** programs, geometries and pictures that the first picture still waits for */
const still = () => (first ? first.size : warm.fly.size) + warm.queue.length + warm.stuff;
/** a drive chosen in the menu. With the city there it starts at once; before that the last choice is kept, the bar says so, and it starts by itself after 'ready'. No solid thing can be missing then, and the car is only put on the road (reset) when all are there */
ctx.want = (f, name = '') => { if (!f) { want = null; wanted = ''; slice.ms = 20; showVeil(); return false; } /* changed their mind */ if (ctx.state.city) { f(); return true; } want = f; wanted = name; slice.ms = 40; /* waiting now, no longer reading the menu */ showVeil(); return false; };
const warm = ctx.warm = new Warm(ctx, uses('car') ? 2 : 0), load = ctx.load = new Load(ctx.events), veil = load.el; let stage = 0, held = 0, go = auto, whole = 0, seen = false, intro = null, lean = null, waits = 0, painted = false;
// a long wait is explained, but only to those who have not started this version before: then the programs are not in the browser's cache
const build = document.querySelector('script[type=module][src]')?.src ?? ''; let once = '', known = false; try { known = localStorage.getItem('uj.started') === build; } catch {}
/** a page of the menu that covers the veil shows its line in an element with data-load */
function mirror(s) { const e = document.querySelector('#ui [data-load]'); if (e && e.textContent !== s) e.textContent = s; }
function showVeil() { // opaque while there is no whole picture, and while a drive waits for the rest
  const busy = !ctx.state.city, on = busy || (ctx.state.started ? !go && !intro : stage < 1), t = want ? Array.isArray(wanted) ? say(...wanted) : wanted ? say(`${wanted} kreće čim grad bude gotov`, `${wanted} starts as soon as the city is there`) : say('Vožnja kreće čim grad bude gotov', 'Your drive starts as soon as the city is there') : ctx.state.started ? say('Pripremam cestu', 'Getting the road ready') : busy ? say('Gradim grad', 'Building the city') : say('Crtam grad', 'Drawing the city'); const drive = ctx.state.started || (!!want && load.open); if (!on) { load.paint({ on }); floor = high = since = 0; mirror(''); return; }
  const f = busy ? (floor = Math.max(floor, 0.6 * (loaded + inside()))) : floor + (1 - floor) * (0.75 * warm.share + 0.25 * (1 - 6000 / (6000 + performance.now() - after))); // one bar from the first module to the first picture
  if (waits && !once && !known && performance.now() - waits > 3000) once = say('Prvi put traje malo dulje.', 'The first time takes a little longer.');
  since ||= performance.now(); const wait = Math.floor((performance.now() - since) / 1000); // whoever has chosen a drive sees that time passes, also while one long program is compiled
  high = Math.max(high, f); const p = part, w = wait > 1 ? `, ${wait} s` : '', what = `${t}${busy && p ? `: ${say(...MODULES[p.n][0])}` : ''}`; load.paint({ on, drive, f: high, next: busy ? p ? 0.6 * (loaded + p.share) : undefined : high + 0.02, left: busy && p ? Math.max(p.ms - performance.now() + p.t, p.ms / 2) : 2500, text: (drive ? busy ? `${say('Gradim grad', 'Building the city')}${p ? `: ${say(...MODULES[p.n][0])}` : ''}` : say('Pripremam cestu', 'Getting the road ready') : what) + w, note: once }); mirror(`${what}  ${Math.floor(high * 100)} %${w}`);
}
/** a frame that leaves out whatever is not compiled yet, all effects switched on: it only starts what is missing. True when nothing was missing */
function dryFrame(dt) { const P = ctx.mods.post; warm.poll(); warm.miss.clear(); if (P) P.prime = true; warm.dry = true; try { frame(dt); } finally { warm.dry = warm.post = false; if (P) P.prime = false; } return !warm.miss.size; }
const redraw = () => { const e = ctx.mods.environment; e?.setTime?.(e.time); }; // shadow boxes, sky and street cube were drawn while things were missing
/** before the first picture: what it needs goes to the card in small portions, because a frame that finds everything missing sends it all at once and holds the menu for seconds. True while there is something left */
let first = null, drained = false;
let sent = null, more = true, size = 2e5;
/** Geometry and pictures of finished modules go to the card in portions, from the moment the menu is open. One portion at a time: the next one waits until the card has taken this one, or the thread would wait for it. A portion takes about 10 ms, 30 when a player is waiting. True while there is something left */
function pump(real = false, early = false) {
  const wait = !!want || ctx.state.started; if (sent) { if (!warm._through(sent)) return true; renderer.getContext().deleteSync(sent); sent = null; }
  const t = performance.now(), left = warm.stock(size) || warm.textures(wait ? 25 : 8) || (real ? warm.upload(size, true, early) : 0), ms = performance.now() - t, aim = wait ? 30 : 10; size = Math.min(4e6, Math.max(1e5, size * (ms < aim * 0.6 ? 1.6 : ms > aim * 1.6 ? 0.5 : 1))); if (left) sent = warm._fence(); return !!left;
}
/** phones: never two big steps in memory at once. What a module made goes to the card first (its copies in memory go with it), then a short rest in which the browser can clear up */
async function calm() { const t = performance.now(), nap = ms => new Promise(r => setTimeout(r, ms)); while ((pump() || sent) && performance.now() - t < 2500) await nap(15); await nap(250); }
/** before the first picture: all that it needs, programs too */
function drain() {
  if (drained) return false; first ??= new Set(); if (more) { for (const p of warm.fly) first.add(p); more = warm.queue.length > 0; } for (const p of first) if (p.ujOk || !p.program || p.usedTimes === 0) first.delete(p);
  const open = more || first.size > 0; if (pump(!more, open)) return true;
  if (open) return true; drained = true; timings.sent = Math.round(performance.now()); return false;
}

/** phones: the city comes in tiles (core/tiles.js). True while those around the camera and on the next 300 m are missing; not for ever, the coarse city is there */
const roads = (max = 10000) => { const T = ctx.tiles; if (!T || !T.missing()) { roadsAt = 0; return false; } roadsAt ||= performance.now(); return performance.now() - roadsAt < max; }; let roadsAt = 0;
/** a race, a replay or a teleport to a part of the city that is not loaded yet: the time of the game stands still until the road is there, behind the loading screen */
let road = false, roadMax = 0;
/** phones: after a jump of the camera nothing is drawn until the pieces around it are there (6 s at most): the last whole picture stays, during a drive the loading screen lies over it. So the bare city is never seen, not even for one frame, and the menu flight waits too */
const blind = () => !auto && !probe && !warm.dry /* a rehearsal must run, else it reports programs as ready that nobody asked for */ && !!ctx.tiles?.gap();
/** the menu has no loading screen: while its next view waits for pieces, the old one fades to dark (short waits do not show: it begins after a third of a second), and the new one comes out of the dark */
let dusk = null; function shade(on) {
  if (on === !!dusk?.on) return; if (!dusk) { dusk = { el: document.createElement('div') }; dusk.el.style.cssText = 'position:fixed;inset:0;background:#14262b;opacity:0;pointer-events:none'; document.body.insertBefore(dusk.el, document.getElementById('ui')); void dusk.el.offsetWidth; }
  dusk.on = on; dusk.el.style.transition = on ? 'opacity .5s ease-in .35s' : 'opacity .6s ease-out'; dusk.el.style.opacity = on ? 1 : 0;
}
function roadVeil() { const T = ctx.tiles, n = T.missing(), f = 1 - n / (roadMax = Math.max(roadMax, n, 1)); if (!veil.isConnected) document.body.insertBefore(veil, document.getElementById('ui')); load.paint({ on: true, drive: ctx.mods.arcade?.session?.phase === 'grid', f, next: Math.min(1, f + 0.25), left: 1500, text: say('Pripremam cestu', 'Getting the road ready') }); }

/** one step per frame until all is ready; returns whether this frame may be drawn */
function warmStep(dt) {
  warm.poll(); const started = ctx.state.started; if (stage === 2) { trim(started); return true; } if (started) held += dt; else intro = null, seen = false, waits = 0;
  if (started && !go) return waitStep(dt);
  if (stage === 0) { if (drain() || roads()) return false; warm.rest(CORES); /* only now: see _calm() */ if (!warm.arrived()) { if (!warm.textures(10)) warm.upload(4e5, true); return false; } // the wait for the compiler is used for buffers and textures
    if (dryFrame(dt)) { stage = 1; redraw(); timings.picture = Math.round(performance.now()); } return false; }
  const left = warm.rest(started ? 4 : CORES >> 1), up = started && warm.tick % 4 ? 1 : warm.textures(started ? 2 : 4) || left > CORES ? 1 : warm.upload(started ? 1.2e5 : 3e5); /* while driving: a little, every fourth frame */ if (!left && !up) { stage = 2; warm.touch = 3; ctx.warmed = go = true; ctx.state.hold = false; timings.all = Math.round(performance.now()); setTimeout(() => { if (!load.show) veil.remove(); }, 1100); }
  return true;
}
/** a drive was started before its programs are there. First the veil, with the race card on it; as soon as only small things are missing the camera flies over the grid, and it lands behind the car when all is ready */
function waitStep(dt) {
  waits ||= performance.now(); if (performance.now() - waits > 90000) { console.warn(`[start] waited 90 s, the drive starts without ${warm.holey()} programs of the city, ${warm.miss.size} of the picture, ${warm.fly.size} under way`); return release(); }
  if (!intro) {
    if (drain()) return false;
    if (!seen || (warm.arrived() && !(whole > 2 && warm.tick % 10)) || warm.tick % 20 === 0) { seen = true; whole = dryFrame(dt) ? whole + 1 : 0; const t = warm.textures(12), v = warm.upload(6e5, true); const no = whole > 2 || warm.miss.size <= 4 ? warm.holey() + !painted + roads(20000) : 1; if (whole > 2 && !t && !v && !no) return release(); if (warm.miss.size > 4 || held < 0.35 || no) return false; if (stage === 0) { stage = 1; timings.picture = Math.round(performance.now()); } redraw(); intro = { p: 0 }; timings.intro = Math.round(performance.now()); return false; }
    warm.rest(CORES); if (!warm.textures(10)) warm.upload(4e5, true); return false; // nothing is drawn meanwhile: the compiler needs the same thread
  }
  whole = warm.miss.size ? 0 : whole + 1; warm.miss.clear(); const t = warm.textures(6), v = warm.upload(3e5, true); warm.rest(CORES >> 1); intro.ready = whole > 2 && !t && !v; if ((intro.ready && (intro.p >= 1 || intro.p < 0.05)) || held > 40) { if (painted && !warm.holey()) return release(); whole = 0; } return true;
}
function release() { try { localStorage.setItem('uj.started', build); } catch {} go = true; warm.touch = 3; intro = null; ctx.state.hold = false; if (stage === 0) { stage = 1; timings.picture = Math.round(performance.now()); } timings.go = Math.round(performance.now()); redraw(); return true; }
/** the way over the grid: points from the dressing (checked against houses and poles), or simply from behind and above; the end is always the camera of the drive */
function placeIntro(dt) {
  const I = intro, c = camera, V = () => new THREE.Vector3(), ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }; I.pos = (I.pos ?? V()).copy(c.position); I.rot = (I.rot ?? new THREE.Quaternion()).copy(c.quaternion);
  if (!I.way) { const a = ctx.mods.arcade, f = V().set(0, 0, -1).applyQuaternion(I.rot).setY(0).normalize(); let P = null; try { P = a?.session && a.dress?.intro?.(a.session.B); } catch (e) { console.warn('[intro]', e); } if (!(P?.length > 1)) P = [[-9, 3.5], [-5, 2]].map(([b, h]) => ({ pos: V().copy(I.pos).addScaledVector(f, b).add(V().set(0, h, 0)).toArray(), look: V().copy(I.pos).addScaledVector(f, 9).toArray() }));
    I.way = new THREE.CatmullRomCurve3(P.map(p => V().fromArray(p.pos))); I.look = new THREE.CatmullRomCurve3(P.map(p => V().fromArray(p.look))); I.a = V(); I.b = V(); I.m = new THREE.Matrix4(); I.q = new THREE.Quaternion(); }
  I.p = Math.min(1, I.p + dt / (I.ready ? 1.6 : 5)); const k = ease(I.p), e = ease((k - 0.55) / 0.45); I.way.getPoint(k, I.a); I.look.getPoint(k, I.b); I.q.setFromRotationMatrix(I.m.lookAt(I.a, I.b, c.up)); c.position.lerpVectors(I.a, I.pos, e); c.quaternion.slerpQuaternions(I.q, I.rot, e); c.updateMatrixWorld();
}
/** all is on the card: let go of the copies in memory, and pack big textures while no one is driving */
function trim(started) { if (lean?.done || q.get('lean') === '0') return; if (!lean) { lean = ctx.lean = new Lean(ctx); lean.copies(); return; } if (!started || ctx.state.paused) lean.pack(); }
/** Files. First those of the menu; those of the city when the map is here, all at once, so that the line never waits for a module to ask. A module finds them in the cache of the browser. A name that is wrong here costs only time: the module asks for the right one */
const get = f => fetch(/^http/.test(f) ? f : BASE + f, { priority: 'low' }).then(r => r.blob()).catch(() => {});
function ahead() {
  const lo = quality.name === 'low' ? '_low' : '', half = lo || quality.name === 'medium' ? '_low' : '', T = import.meta.env?.VITE_WEBP === '1' ? 'webp' : 'jpg', sets = ['concrete', 'stone_wall', 'rock', 'grass', 'gravel', 'plaster', 'roof_tiles'].flatMap(n => [`${n}_diff.${T}`, `${n}_nor.${T}`]);
  for (const f of [...[0, 1, 2, 3].map(i => `street_scan_${i}.webp`), 'street_tint.webp', ...sets, ...['2kc', '2kn', 'matc', 'matn', 'rooms'].map(n => `facade_${n}${half}.webp`), `facade_display${lo}.webp`, `facade_decals${lo}.webp`, 'props_art.webp']) if (!instead(f)) get(`textures/${f}`);
  for (const f of ['landmarks.bin', 'props.bin', 'solids.bin', 'vehicles.bin']) get(`data/${f}`); get(import.meta.env?.VITE_PACKED === '1' ? 'data/car_p.bin' : new URL('./vehicle/model/car.bin', import.meta.url).href); import('./world/props/flora/planted.js').then(m => m.STAMP === 'none' || get(`data/${m.fileOf(quality.props)}?v=${m.STAMP}`)).catch(() => {});
}
const CORE = new Set(['environment', 'streets', 'vehicle', 'car', 'cameras', 'input', 'ui']);
function fatal(text) { let b = document.getElementById('boot'); if (!b) { b = boot; document.body.append(b); } b.classList.remove('gone'); b.querySelector('p').style.height = 'auto'; b.querySelector('p').textContent = text; if (!b.querySelector('button')) { const k = Object.assign(document.createElement('button'), { textContent: say('Ponovno učitaj', 'Reload') }); k.onclick = () => location.reload(); b.append(k); k.focus(); } }
let gone = false; canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (gone) return; gone = true; guard.lost(); ctx.state.paused = true; renderer.setAnimationLoop(null); fatal(say('Grafička kartica je prekinula prikaz. Napredak je spremljen.', 'The graphics card stopped drawing. Your progress is saved.')); });
if (quality.phone && !probe) away(renderer, () => { gone = true; guard.leave(); ctx.mods.game?.save?.(); }); // whoever comes back to the page starts afresh: no fault, no dead start
/** A busy page hands over clicks and keys late, and then they meet whatever lies there by now. What was pressed before the menu could be seen and aimed at is dropped; the button of the poster itself (reload after an error) stays */
let opened = Infinity; if (!auto) for (const k of ['pointerdown', 'mousedown', 'touchstart', 'click', 'keydown']) addEventListener(k, e => { if (e.timeStamp < opened && !e.target?.closest?.('#boot button,#probe button')) e.stopImmediatePropagation(); }, true);
/** The program of the house fronts is the longest of all. A stand-in with the same material starts it while the streets are being built; the houses then find it in three's store of programs. Nothing is drawn with it */
async function fronts() {
  if (!uses('buildings')) return;
  try { const [{ facadeMaterial }, { noiseSteps }] = await Promise.all([import('./world/buildings/facade.js'), import('./world/buildings/atlas.js')]); await slice.run(noiseSteps()); const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(9), 3)); /* without normals three makes another program (FLAT_SHADED) */ let o; if (RUN.small) { o = new THREE.BatchedMesh(1, 3, 0, facadeMaterial(ctx)); o.addInstance(o.addGeometry(g)); } /* tiles: another variant of the program */ else o = new THREE.Mesh(g, facadeMaterial(ctx)); ctx.standIn = o; o.receiveShadow = true; warm._compile([o]); } catch (e) { console.warn('[warm] fronts', e); }
}
/** hidden things that the next drive will show: right behind what is seen, while the other modules are still being built */
function soon() { try { const A = ctx.mods.arcade, id = A?.next?.()?.id; warm.next(A?.C?.byId?.(id) ?? { time: ctx.mods.environment?.time, weather: ctx.mods.environment?.weather }, true); } catch (e) { console.warn('[warm] next', e); } }
/** the menu is open while the city is being built: only the menu itself runs, over a still of the city */
function openMenu() { resize(); /* now, while nothing waits in the queue of the card: at the end of the load it took 0.9 s */
  document.body.insertBefore(veil, document.getElementById('ui')); showVeil(); boot.classList.add('gone'); requestAnimationFrame(() => requestAnimationFrame(() => { opened = performance.now() + 250; })); /* the first picture with the menu, and the time to aim */ setTimeout(() => { if (boot.classList.contains('gone')) boot.remove(); /* an error may have brought it back */ }, 900); timings.menu = Math.round(performance.now()); slice.on = true; if (uses('props') && !ctx.lite) MODULES.props[1]().catch(() => {}); ctx.events.emit('menu'); if (guard.lowered) lowered(); let last = performance.now();
  const step = now => { if (ctx.state.city) return; requestAnimationFrame(step); const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; for (const n of ['input', 'ui']) try { ctx.mods[n]?.update?.(0, dt); } catch (e) { if (!bad[n]) { bad[n] = 1; errors.push(`${n}.update: ${e.stack ?? e}`); console.error(e); } } showVeil(); }; requestAnimationFrame(step);
}
/** says once that the guard has chosen a simpler picture */
function lowered() { const d = Object.assign(document.createElement('div'), { textContent: say('Zadnje učitavanje je prekinuto, zato je grafika sada jednostavnija. Promijeni je u postavkama.', 'The last start was cut short, so the graphics are simpler now. You can change this in the settings.') }); d.setAttribute('role', 'status'); d.style.cssText = 'position:fixed;left:12px;right:12px;margin:0 auto;top:max(12px,env(safe-area-inset-top));z-index:90;width:fit-content;max-width:520px;padding:10px 14px;background:#14181cee;color:#fff;font:15px/1.35 system-ui,sans-serif;border-radius:4px;pointer-events:none;text-align:center'; document.body.append(d); setTimeout(() => d.remove(), 9000); }
/** two starts in a row have died: nothing starts by itself any more, or the page would die again and again */
async function ask() { const p = boot.querySelector('p'), k = Object.assign(document.createElement('button'), { textContent: say('Pokreni igru', 'Start the game') }); p.style.height = 'auto'; p.textContent = say('Igra se dvaput nije uspjela učitati. Zatvori druge kartice i pokušaj ponovno, s najjednostavnijim prikazom.', 'The game failed to load twice. Close other tabs and try again with the simplest graphics.'); const h = Object.assign(document.createElement('pre'), { textContent: guard.history() }); h.style.cssText = 'position:absolute;left:18px;right:18px;top:max(14px,env(safe-area-inset-top));margin:0;white-space:pre-wrap;font:12px/1.5 ui-monospace,monospace;color:#fff;text-shadow:0 1px 2px #000'; boot.append(k, h); k.focus(); await new Promise(r => { k.onclick = r; }); k.remove(); h.remove(); p.style.height = ''; p.textContent = ''; }
/** ?probe=1, second part: the same start, one thing after another, each written down before it begins (core/probe.js). warm.on = false: nothing is left out or put off, every step waits for the card */
async function probeSteps() {
  const P = probe, gl = renderer.getContext(), pause = () => new Promise(r => requestAnimationFrame(() => setTimeout(r))), sync = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); for (let e, i = 0; i < 4 && (e = gl.getError()); i++) if (e !== gl.CONTEXT_LOST_WEBGL) P.trouble(`WebGL ${e}`); };
  warm.on = false; P.held = () => { const seen = new Set(); let n = 0; const add = a => { const b = (a?.array ?? a?.data?.array)?.buffer; if (b && !seen.has(b)) { seen.add(b); n += b.byteLength; } }; scene.traverse(o => { if (!o.geometry) return; for (const a of Object.values(o.geometry.attributes)) add(a); add(o.geometry.index); add(o.instanceMatrix); }); return n; };
  for (const k of ['int', 'inst']) await P.run(`f:${k}`, () => { P.flat(gl, k); renderer.resetState(); }); renderer.resetState();
  const REAL = ['wall0', 'wall1', 'roof0', 'roof1'], early = REAL.filter(k => P.text(k)), real = async list => { for (const k of list) await P.run(`f:${k}`, () => { P.flat(gl, k, withoutFlat); renderer.resetState(); }); renderer.resetState(); }; await real(early); // known from an earlier load: first of all
  let data = null; if (!await P.run('map', async () => { data = await loadCity(); data.text = null; ctx.city = data.city; ctx.ground = new Ground(data.city, data.heights, data.wet); ctx.roads = new RoadGraph(data.city); })) return P.finish();
  if (!await P.run('ground', async () => { if (!await ctx.ground.loadSurface(`${BASE}data/surface.bin`)) await ctx.ground.buildSurfaceRaster(2); })) return P.finish();
  const build = async n => { const m = await MODULES[n][1](); ctx.mods[n] = await m.create(ctx); timings[n] = Math.round(performance.now()); ctx.events.emit('made', { name: n }); };
  for (const n of FIRST.filter(uses)) await P.run(n, () => build(n)); if (!await P.run('menu', () => openMenu())) { resize(); slice.on = true; }
  for (const n of ['environment', 'car', 'streets', 'landmarks', 'buildings', 'props', 'cameras', 'post'].filter(uses)) { await P.run(P.PARTS.includes(n) ? `m:${n}` : n, async () => { await build(n);
    if (/^(streets|buildings|landmarks)$/.test(n) && quality.phone) letGo(scene.getObjectByName(n)); if (n === 'environment') { renderer.toneMapping = quality.post || quality.finish ? THREE.NoToneMapping : THREE.CustomToneMapping; const m = ctx.mods.environment?.csm?.map; if (m) renderer.initRenderTarget(m); } }); }
  warm.lights(); await P.run('scans', () => Promise.race([textures.texturesReady(), P.sleep(15000)])); resize(); ctx.mods.vehicle?.reset?.(); loaded = 1; after = performance.now(); ctx.state.city = true; slice.on = false; stage = 2; go = true; ctx.state.hold = false; try { ctx.events.emit('ready'); } catch (e) { P.trouble(e.message); }
  intro = null; load.paint({ on: false }); veil.remove(); ctx.mods.ui?.close?.(); // the pictures of the parts are to be seen, not the still of the menu
  /** street tiles around the camera, as behind the menu; ends with what is there */
  const tilesHere = async sec => { const T = ctx.tiles, t0 = performance.now(); let m = 0; if (!T) return ''; for (;;) { T.update(0.03, true); m = T.missing(); const s = T.stats, u = Math.round((s.by.streets?.used ?? 0) / 1048576); if (!m && !T.jobs.length || performance.now() - t0 > sec * 1000) return `${s.there} pcs, ${u} MB${m ? `, ${m} missing` : ''}`; P.note(`${s.there} pcs, ${m} missing, ${u} MB`); await P.sleep(30); } };
  await P.run('light', async () => { await ctx.mods.environment?.prepare?.(); for (let i = 0; i < 4; i++) { frame(1 / 60, false); await pause(); } sync(); });
  if (ctx.tiles) await P.run('tiles', async () => { const t = await tilesHere(15); sync(); if (/missing/.test(t)) throw new Error(t); return t; });
  // ---- the parts of the scene: plants stand in the same group as the street furniture
  const plant = new Set(Object.values(ctx.mods.props?.flora?.pools ?? {}).map(p => p.name)), isPlant = o => /^props:(impostors|grass|herbs)$/.test(o.name) || o.material?.defines?.UJ_LEAF !== undefined || plant.has(o.name) || [...plant].some(n => n && o.name.startsWith(n + ':'));
  const top = n => scene.children.filter(o => (n === 'plants' || n === 'props' ? o.name === 'props' : n === 'car' ? /^(car|ghost)/.test(o.name) : o.name === n)), mine = (n, o) => (n === 'plants' ? isPlant(o) : n === 'props' ? !isPlant(o) : true);
  const things = n => { const L = []; for (const g of top(n)) for (const c of n === 'plants' || n === 'props' ? g.children.filter(c => mine(n, c)) : [g]) c.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine) && o.geometry?.attributes?.position && o.material) L.push(o); }); return L; }, mats = L => new Set(L.flatMap(o => [o.material].flat()).filter(Boolean)), have = P.PARTS.filter(n => top(n).length);
  for (const n of have) await P.run(`u:${n}`, async () => { warm.bulk = [...new Set(things(n).map(o => o.geometry))]; while (warm.stock(2e5)) await pause(); sync(); });
  for (const n of have) await P.run(`c:${n}`, async () => { const seen = new Set(), L = things(n).filter(o => { const k = [o.material].flat().map(m => `${m?.uuid}${o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0}${o.geometry.attributes.color?.itemSize === 4 ? 1 : 0}`).join(); if (seen.has(k)) return false; seen.add(k); return true; }); let i = 0;
    for (const o of L) { P.note(`${++i}/${L.length} ${[o.material].flat().map(m => m?.name || m?.type).join()} ${o.name}`); warm._compile([o]); for (const m of [o.material].flat()) for (const p of renderer.properties.get(m).programs?.values() ?? []) if (p.program && !p.ujOk) { if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) P.trouble(`${m.name || m.type}: ${gl.getProgramInfoLog(p.program) ?? ''}`); p.getUniforms(); p.getAttributes(); } if (i % 2 === 0) await pause(); } });
  await real(REAL.filter(k => !early.includes(k)));
  for (const n of have) await P.run(`t:${n}`, async () => { const S = new Set(); for (const m of mats(things(n))) for (const u of [...Object.values(renderer.properties.get(m).uniforms ?? {}).map(u => u?.value), ...Object.values(m)]) for (const t of [u].flat()) if (t?.isTexture && !t.isRenderTargetTexture && !t.isDepthTexture && t.version > 0 && t.image && t.image.complete !== false) S.add(t); let i = 0;
    for (const t of S) { P.note(`${++i}/${S.size} ${t.name || t.image?.src?.split('/').pop() || ''} ${t.image?.width}x${t.image?.height}${t.image?.depth > 1 ? 'x' + t.image.depth : ''}`); renderer.initTexture(t); if (i % 4 === 0) { sync(); await pause(); } } sync(); });
  const draw = () => { renderer.info.reset(); renderer.render(scene, camera); };
  for (const n of have) await P.run(`d:${n}`, async () => { frame(1 / 60, false); const back = [], masks = [], keep = new Set(top(n)), hide = o => { if (!o.visible) return; let lit = false; o.traverse(c => { lit ||= c.isLight; }); if (lit) o.traverse(c => { if (c.isMesh || c.isPoints || c.isLine || c.isSprite) { masks.push([c, c.layers.mask]); c.layers.mask = 0; } }); else { o.visible = false; back.push(o); } }; /* the lamps of the car stay: their number is part of every program */ for (const o of scene.children) if (!keep.has(o) && !o.isLight) hide(o); if (n === 'plants' || n === 'props') for (const g of keep) for (const c of g.children) if (!mine(n, c)) hide(c); try { for (let i = 0; i < 3; i++) { P.note(`${i + 1}/3`); draw(); sync(); await pause(); } } finally { for (const o of back) o.visible = true; for (const [o, m] of masks) o.layers.mask = m; } });
  await P.run('all', async () => { for (let i = 0; i < 12; i++) { P.note(`${i + 1}/12`); frame(1 / 60); sync(); await pause(); } });
  await P.run('drive', async () => { ctx.state.hold = false; P.race(ctx); for (let i = 0; i < 4; i++) { frame(1 / 60, false); await pause(); } /* the camera stands at the start now */ await tilesHere(15); let last = performance.now(), n = 0; const t0 = last; renderer.setAnimationLoop(now => { const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; n++; frame(dt); P.way(ctx); }); for (let i = 1; i <= 14; i++) { await P.sleep(1000); P.note(`${i} s, ${P.way(ctx)} m, ${Math.round(n / (performance.now() - t0) * 1000)} fps`); } const fps = Math.round(n / (performance.now() - t0) * 1000), m = P.way(ctx); renderer.setAnimationLoop(null); ctx.mods.input?.override?.(null); sync(); P.drove(m); return `${m} m, ${fps} fps`; });
  P.finish();
}
async function start() {
  if (probe) { if (probe.steps) return probeSteps(); probe.watch(ctx, timings); }
  if (!auto) { if (guard.dead > 1) await ask(); guard.arm(); addEventListener('error', e => guard.step(guard.now?.s, e.message)); addEventListener('unhandledrejection', e => guard.step(guard.now?.s, e.reason?.message ?? e.reason)); }
  warm.touch = 16; const early = setInterval(() => { warm.poll(); if (slice.on && !auto) pump(); ctx.tiles?.update(0.03, true); }, 30); // whatever compiles while the modules load is taken over between them, not only behind the menu
  const code = f => { for (const [n, m] of Object.entries(MODULES)) if (uses(n) && f(n)) m[1]().catch(() => {}); }; code(n => auto || FIRST.includes(n)); if (!auto) { new Image().src = `${BASE}menu/mirror${matchMedia('(hover:none) and (pointer:coarse)').matches ? '_s' : ''}.webp`; /* as ui/load.css: phones take the small one */ get(ctx.lite ? 'data/surface_t.bin' : 'data/surface.bin'); get('data/map_dusk.webp'); } if (RUN.small) import('./world/props/ready_file.js').then(m => m.ask()).catch(() => {}); /* phones: the finished props come in from the start on */ // the code while the map downloads; failures are reported below
  guard.step('map'); await progress(0.03, say('Karta grada', 'City map')); const data = await loadCity(); if (!auto && !ctx.lite) { code(n => !FIRST.includes(n) && n !== 'props'); ahead(); } /* phones: each file only when its turn comes */ // streets and sky ask for their own big files as soon as their code is there. The trees also compute then: after the menu
  const beside = uses('buildings') && q.get('thread') === '1' ? { text: data.text, heights: data.heights.slice(), wet: data.wet.slice() } : null; data.text = null; /* the ground changes the heights: the thread of the houses starts from the same bytes */ ctx.city = data.city; ctx.ground = new Ground(data.city, data.heights, data.wet); ctx.roads = new RoadGraph(data.city);
  guard.step('terrain'); await progress(0.12, say('Teren', 'Terrain')); if (!await ctx.ground.loadSurface(`${BASE}data/surface.bin`)) await ctx.ground.buildSurfaceRaster(2); if (beside) ctx.houses = begin(ctx, beside);
  const names = Object.keys(MODULES).filter(uses), sum = names.reduce((q, n) => q + (COST[n] ?? 0), 0) * 1.15; let i = 0, done = 0, unit = 100;
  const make = async n => {
    guard.step('build ' + n); const t = performance.now(); try { const m = await MODULES[n][1](); ctx.mods[n] = await m.create(ctx); } catch (e) { errors.push(`${n}: ${e.stack ?? e}`); console.error(`[module ${n}]`, e); if (CORE.has(n) && !auto) { fatal(`${say('Greška pri učitavanju', 'Could not load')}: ${say(...MODULES[n][0])}`); return false; } }
    timings[n] = Math.round(performance.now() - t); ctx.events.emit('made', { name: n }); return true;
  };
  for (const n of names.filter(n => FIRST.includes(n))) { await progress(0.2 + 0.2 * i++, say(...MODULES[n][0])); if (!await make(n)) return; }
  if (!auto) { const g = document.createElement('canvas').getContext('2d'); g.font = 'bold 26px "Arial Narrow", Arial, sans-serif'; g.fillText('★', 9, 9); openMenu(); } // the star of the flags (props/atlas.js): finding a font that has it takes up to 0.5 s, so it happens behind the poster
  // Local handling tests use the same loading screen, unlock checks and grid as a menu selection.
  if (import.meta.env?.DEV && !auto && q.has('testDrive')) {
    const ui = ctx.mods.ui, track = ui?.def(q.get('testDrive'));
    if (track && ui.open1(track)) ui.screens.press('drive:' + track.id);
  }
  if (ctx.mods.ui?.map?.shape) await slice.run(ctx.mods.ui.map.shape()); // before the streets: they change the areas
  const rest = names.filter(n => !FIRST.includes(n)); { const c = rest.indexOf('car'), e = rest.indexOf('environment'); if (c > e && e >= 0) rest.splice(e + 1, 0, ...rest.splice(c, 1)); } // the car needs only the sky, and its paint is one of the longest programs
  for (const n of rest) {
    if (gone) return;
    if (auto) await progress(0.9, say(...MODULES[n][0])); else await tick(); const t = performance.now(), c = COST[n] ?? 1; part = { n, t, share: c / sum, ms: c * unit }; if (!await make(n)) return; if (c > 4) unit = 0.5 * (unit + (performance.now() - t) / c); part = null; loaded = (done += COST[n] ?? 0) / sum; if (quality.phone && /^(streets|buildings|landmarks)$/.test(n)) letGo(scene.getObjectByName(n));
    if (n === 'environment') { renderer.toneMapping = quality.post || quality.finish ? THREE.NoToneMapping : THREE.CustomToneMapping; } if (n === 'car') warm.lights(); if (!auto) warm.collect(); { const m = n === 'environment' && ctx.mods.environment?.csm?.map; if (m) renderer.initRenderTarget(m); } /* the shadow map must exist before anything is drawn that asks for it, in tests too */ if (n !== 'post') warm.add(); if (!auto) { if (n === 'car' || (n === 'environment' && !uses('car'))) await fronts(); soon(); if (quality.phone && /^(environment|car|streets|landmarks|buildings|props)$/.test(n)) await calm(); } // compiles on the other cores while the next module loads
  }
  guard.step('textures'); const painting = textures.texturesReady(); painting.then(() => { painted = true; }); /* on a slow line the menu opens without them, a drive waits */ await Promise.race([painting, new Promise(r => setTimeout(r, 15000))]);
  addEventListener('resize', resize); resize();
  if (q.has('x')) api.teleport(+q.get('x'), +q.get('z'), +(q.get('h') ?? 0)); else ctx.mods.vehicle?.reset?.();
  if (q.has('time')) ctx.mods.environment?.setTime?.(+q.get('time')); if (q.has('weather')) ctx.mods.environment?.setWeather?.(q.get('weather'), true); if (q.has('cam')) ctx.mods.cameras?.set?.(q.get('cam'));
  if (showcase) {
    // Let the asphalt dry naturally once the drive starts.
    ctx.shared.uWet.value = dryDay ? 0 : 0.82;
    ctx.mods.environment?.puddles.set(dryDay ? 0 : 1);
    ctx.state.showcase = 1;
    document.documentElement.classList.add('showcase');
  }
  guard.step('sky light'); loaded = 1; await tick(); warm.lights(); await ctx.mods.environment?.prepare?.(); warm.add(); let whole = auto && dryFrame(1 / 60); clearInterval(early); warm.touch = auto ? 3 : 8; // starts what is still missing; the second one builds the city that the sea and wet roads mirror
  if (auto) { if (!whole) do { while (!warm.arrived()) { await tick(); warm.poll(); } } while (!dryFrame(1 / 60)); if (q.has('warm')) while (warm.rest(CORES) || warm.upload(3e6)) { warm.poll(); await tick(); } stage = 2; warm.on = q.has('run'); redraw(); } // tests want whole pictures at once: no gate
  if (auto) { boot.remove(); timings.menu = Math.round(performance.now()); }
  after = performance.now(); ctx.state.city = true; if (!auto || q.has('life')) import('./life/index.js').then(m => m.create(ctx)).then(m => { ctx.mods.life = m; }).catch(e => { errors.push(String(e.stack ?? e)); console.error('[life]', e); }); if (!auto) slice.on = false; timings.city = Math.round(performance.now()); let last = performance.now(); ctx.events.emit('ready'); if (want) { const f = want; want = null; try { f(); } catch (e) { errors.push(String(e.stack ?? e)); console.error('[start]', e); } } if (!auto) try { const A = ctx.mods.arcade, id = A?.next?.()?.id; warm.next(A?.C?.byId?.(id) ?? { time: ctx.mods.environment?.time, weather: ctx.mods.environment?.weather }, ctx.state.started); } catch (e) { console.warn('[warm] next', e); }
  if (auto) { for (let k = 0; k < 3; k++) frame(1 / 60); api.ready = true; if (!q.has('run')) return; }
  renderer.setAnimationLoop(now => { const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; if (!auto) guard.step(stage < 1 ? 'first pictures' : stage < 2 ? 'shaders and uploads' : ctx.state.started ? 'drive ' + Math.min(9, Math.floor((now - (timings.go ?? now)) / 10000)) + '0 s' : 'menu, city ready'); const draw = warmStep(dt); guard.tick(dt, stage < 2 || (ctx.state.started && !go)); road = go && ctx.state.started && !ctx.state.paused && !!ctx.tiles?.gap(); if (!road) roadMax = 0; if (road && !auto && !probe) roadVeil(); else if (!auto && stage < 2) showVeil(); else if (!auto && veil.isConnected) load.paint({ on: false }); const drawn = frame(dt, draw); shade(draw && !drawn && !ctx.state.started); if (drawn && stage && !ctx.state.shown) { ctx.state.shown = true; timings.shown = Math.round(performance.now()); ctx.events.emit('shown'); } /* the first real picture is on the screen */ if (!auto && !document.hidden && (stage === 2 || (go && now - timings.go > 6000))) autoResolution(dt * 1000); });
}
const timings = {}; let freeCam = null;
const ORDER = ['input', 'game', 'arcade', 'vehicle', 'car', 'cameras', 'life', 'environment', 'streets', 'landmarks', 'buildings', 'props', 'expansion', 'google', 'audio', 'ui'];
const bad = {}, placeFree = () => { camera.position.set(...freeCam.p); camera.lookAt(...freeCam.t); camera.fov = freeCam.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
function frame(dt, render = true) {
  const s = ctx.state, step = s.paused || !go || road ? 0 : dt * s.slow; s.time += step; ctx.shared.uTime.value += dt;
  for (const n of ORDER) { const m = ctx.mods[n]; if (!m?.update) continue; if (n === 'cameras' && intro?.pos) camera.position.copy(intro.pos), camera.quaternion.copy(intro.rot); try { m.update(step, dt); } catch (e) {
      bad[n] = (bad[n] ?? 0) + 1; if (bad[n] === 1) { errors.push(`${n}.update: ${e.stack ?? e}`); console.error(e); }
      if (bad[n] === 60) { m.update = null; ctx.events.emit('toast', { text: `${say('Isključeno zbog greške', 'Switched off after an error')}: ${say(...(MODULES[n]?.[0] ?? ['Promet i ljudi', 'Traffic and people']))}`, kind: 'warn' }); }
    }
    if (n === 'cameras' && !s.started) ctx.mods.ui?._menuCam?.(dt);
    if (intro && n === 'cameras') placeIntro(dt);
    if (freeCam && n === 'cameras') placeFree();   // before anything that places shadows or picks detail by camera
  }
  if (!render || blind()) return false;   // here and not earlier: only now it is known where the camera of this picture stands
  renderer.info.reset(); if (ctx.mods.post?.render) { warm.post = warm.dry; ctx.mods.post.render(dt); warm.post = false; } else renderer.render(scene, camera);
  return true;
}
const api = window.__uj = {
  ctx, errors, timings, ready: false,
  /** h = compass heading in degrees (0 north, 90 east) */
  teleport(x, z, h = 0) { ctx.mods.vehicle?.reset?.({ x, z, heading: h }); },
  /** fixed camera for screenshots: world position and look-at target */
  look(p, t, fov = 60) { freeCam = p ? { p, t, fov } : null; if (p) placeFree(); },
  /** deterministic stepping for tests: seconds of simulation with given input {throttle, brake, steer, handbrake} */
  run(sec, input = {}, each = null) { const v = ctx.mods.vehicle; ctx.mods.input?.override?.(input); for (let t = 0; t < sec; t += 1 / 60) { frame(1 / 60, false); each?.(v?.state, t); } ctx.mods.input?.override?.(null); return v?.state; },
  frame, stats() { const i = renderer.info; return { res: [renderer.domElement.width, renderer.domElement.height, +resScale.toFixed(2)], mirror: ctx.mods.car?.mirrorInfo ? { ...ctx.mods.car.mirrorInfo } : null, calls: i.render.calls, tris: i.render.triangles, tex: i.memory.textures, geo: i.memory.geometries, programs: i.programs.length, pictures, timings, errors }; },
};
start().catch(e => { errors.push(String(e.stack ?? e)); console.error(e); boot.querySelector('p').textContent = `${say('Greška', 'Error')}: ${e.message}`; });
