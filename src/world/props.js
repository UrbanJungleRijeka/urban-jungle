// Everything that stands in the city and is not a street or a building. Models and placement live in ./props/*.
import { harbourMotion } from './coast.js';
import * as THREE from 'three';
import { Placer, loadSolids, sliced, paintMaterial, setView, shadow, view, HALFH } from './props/kit.js';
import { makeAtlas } from './props/atlas.js';
import { createSignals } from './props/signals.js';
import { createSigns, streetNames, BOARDS } from './props/signs.js';
import { createStreet } from './props/street.js';
import { createHarbour } from './props/harbour.js';
import { createPlaces } from './props/places.js';
import { createLife } from './props/life.js';
import { createDetails, wallSteps } from './props/details.js';
import { weathered } from './props/furn_kit.js';
import { createFlora, plantCity } from './props/flora.js';
import { createParking } from './props/vehicles/index.js';
import { createExtras } from './props/extras.js';
import { createScenes } from './props/scenes.js';
import { createSites } from './props/sites.js';
import { createSpots } from './props/spots.js';
import { createGoods } from './props/goods.js';
import { loadPlaced, record, settle } from './props/settle.js';
import { inWidth } from './props/circuit_clear.js';
import { loadArt } from './props/art.js';
import { createReady, openReady } from './props/ready.js';

/** ground in front of the main entrances of landmarks: x, z, radius */
const DOORWAYS = [[140.5, -13.5, 3.5], [-403, -80, 5], [-433, -97, 4.5], [-435.5, -91.5, 3], [97, 258, 3]];

export async function create(ctx) {
  shadow.range = ctx.quality.shadowRange + 30; const t0 = performance.now(), T = {}, lap = n => { T[n] = Math.round(performance.now() - t0); }, scene = new THREE.Group(); scene.name = 'props'; ctx.scene.add(scene);
  const file = await openReady(ctx), R = file && await createReady(ctx, file, lap).catch(e => { if (file.solid) throw e; /* half of the solids stand already */ console.error('[props] finished props: placed live', e); return null; }); if (R) { /* phones: finished props, see props/ready.js */ lap('finished props'); for (const p of R.pools) { p.finalize(scene); if (ctx.slice?.due) await ctx.slice.rest(); } await R.flora.finalize(scene); scene.add(R.signals.lens, ...R.details.meshes, ...R.harbour.meshes, ...R.life.meshes); lap('finalize'); return finish(ctx, scene, { T, lap, ...R }); }
  const art = loadArt(), list = loadPlaced(); await loadSolids(); const rest = async () => { if (ctx.slice?.due) await ctx.slice.rest(); }; /* between the pieces: the menu gets the thread */ const P = await Placer.make(ctx), names = streetNames(ctx.city), atlas = await makeAtlas(ctx, names, BOARDS), mat = paintMaterial(ctx, atlas), glass = paintMaterial(ctx, atlas, { transparent: true, opacity: 0.28, depthWrite: false, alphaTest: 0 }); lap('atlas');
  for (const [x, z, r] of DOORWAYS) P.occupy(x, z, r); // main entrances stay free
  const flora = await createFlora(ctx, P); lap('flora models'); await sliced(ctx, wallSteps(ctx)); lap('walls');
  const signals = await createSignals(ctx, P, weathered(ctx, atlas)); lap('signals'); await rest(); const signs = await createSigns(ctx, P, weathered(ctx, atlas, { ground: 0, dirt: 0.8 }), names); lap('signs');
  await rest(); const places = await createPlaces(ctx, P); lap('market and bus station');
  await rest(); const street = await createStreet(ctx, P, mat, glass, flora); lap('street'); await rest(); const details = await createDetails(ctx, P, street.mA, street.heads, street.lamps); lap('details'); await rest(); const harbour = await createHarbour(ctx, P); lap('harbour');
  const others = new Set(), put = ctx.colliders._put; ctx.colliders._put = function (o, ...a) { others.add(o); return put.call(this, o, ...a); }; /* trees and cars keep their own lists */ const veg = await plantCity(ctx, P, flora); lap('planting'); let parking = null; try { parking = await createParking(ctx, P); } catch (e) { console.error('[props] parked vehicles', e); } delete ctx.colliders._put; lap('parked vehicles');
  let extras = null; try { await rest(); extras = await createExtras(ctx, P, street, flora, await art); } catch (e) { console.error('[props] extras', e); } lap('extras'); let scenes = null; if (extras) try { await rest(); scenes = await createScenes(ctx, P, street, extras); } catch (e) { console.error('[props] scenes', e); } lap('scenes'); let sites = null; if (extras) try { await rest(); sites = await createSites(ctx, P, street, extras, places); } catch (e) { console.error('[props] sites', e); } lap('sites'); await rest(); const life = await createLife(ctx, P, mat, street, harbour); lap('life');
  /* ---- the finished list has the last word about everything the rows above have placed; what comes after it has fixed places */
  const rows = [...signals.pools, ...signs.pools, ...places.pools, ...street.pools, ...details.pools, ...harbour.pools, ...life.pools, ...(extras?.pools ?? []), ...(scenes?.pools ?? []), ...(sites?.pools ?? [])]; let settled = null, wires; await rest(); if (globalThis.__recordProps) globalThis.__recordProps = record(ctx, P, rows, street.heads, details.spans, others); else try { const L = await list; if (L) { const r = await sliced(ctx, settle(ctx, P, L, rows, street.heads, others)); settled = r.stats; wires = r.spans; } } catch (e) { console.error('[props] finished list', e); } await rest(); details.hang(wires); lap('finished list');
  let spots = null; if (sites) try { await rest(); spots = await createSpots(ctx, P, street, extras, sites, harbour, parking, details, signals, flora, signs, scenes); details.meshes.push(...spots.meshes); } catch (e) { console.error('[props] spots', e); } lap('spots');
  let goods = null; if (scenes) try { await rest(); goods = await createGoods(ctx, P, extras, scenes, street); } catch (e) { console.error('[props] goods', e); } lap('goods');
  /* the small olives in clay pots are flora's olive with its leaf cards; a pot that falls takes its tree with it. Planted here, after the finished list, at the places of the pots */
  const potted = scenes?.pools.find(p => p.name === 'potOlive'), olives = flora.pools.olive; if (potted?.items && olives) { const seen = new Set(), pots = [], small = []; for (const l of ctx.colliders.grid.values()) for (const o of l) { if (seen.has(o)) continue; seen.add(o); const r = o.prop?.refs?.find(q => q[0] === potted), m = r && potted.items[r[1]].m; if (m?.[5]) pots.push([o, m]); } pots.sort((a, b) => a[1][12] - b[1][12] || a[1][14] - b[1][14]); flora.own(2511, () => pots.forEach(([o, m], i) => { flora.plant('olive', m[12], m[14], 0.29 + (i % 5) * 0.012, { y: m[13] + 0.4, potted: true, straight: true }); small.push([o, olives.items.at(-1)]); })); const living = olives.items.filter(q => !q.dead); for (const [o, q] of small) o.prop.refs.push([olives, living.indexOf(q)]); }
  /* nothing in a street stands quite upright: most poles lean by less than a degree, not quite half of the sign posts by 1 to 2 degrees, one in twelve has been hit once. Looks only, the solids stay; what hangs on a pole leans with it */
  { const LEAN = /^(signPole|steelPost|darkPost|bollard|bollardFlex|bollardStone|chainPost|chainPostGrey|stopPole|lampPlain|lampRiva|lampPark|parkMeter|markerPost|dirPost|lampTwin|lampCurved|lampGlobe|kerbPost)$/, seen = new Set(), h = (x, z, k) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); }, a = new THREE.Matrix4(), b = new THREE.Matrix4(), v = new THREE.Vector3(), st = extras?.pools.find(p => p.name === 'poleSticker')?.items ?? [], at = new Map(), cell = (x, z) => Math.round(x * 2) + '|' + Math.round(z * 2);
    for (const q of st) { const k = cell(q.m[12], q.m[14]); let l = at.get(k); if (!l) at.set(k, l = []); l.push(q); } // stickers lean with their lamp pole
    for (const l of ctx.colliders.grid.values()) for (const o of l) { if (seen.has(o)) continue; seen.add(o); const r = o.prop?.refs, n = r?.[0]?.[0]?.name; if (!n || !LEAN.test(n)) continue; const X = Math.round(o.x * 20) / 20, Z = Math.round(o.z * 20) / 20, tall = /^lamp/.test(n), hit = !tall && !/^chain/.test(n) && h(X, Z, 1) < (n === 'bollardFlex' ? 0.3 : 0.085), t = (tall ? 0.05 + 0.35 * h(X, Z, 2) : hit ? 1.8 + 3 * h(X, Z, 2) : n === 'signPole' ? (h(X, Z, 4) < 0.45 ? 1 + h(X, Z, 2) : 0.2 + 0.6 * h(X, Z, 2)) : 0.15 + 1.05 * h(X, Z, 2) ** 2) * Math.PI / 180, w = h(X, Z, 3) * 6.2832; v.set(Math.cos(w), 0, Math.sin(w));
      const { x, y, z } = o.prop; a.makeTranslation(x, y, z).multiply(b.makeRotationAxis(v, t)).multiply(b.makeTranslation(-x, -y, -z)); const lean = q => { if (q?.m[5]) q.m = Float32Array.from(b.fromArray(q.m).premultiply(a).elements); }; for (const [p, id] of r) lean(p.items?.[id]); if (tall) for (const i of [-0.5, 0, 0.5]) for (const j of [-0.5, 0, 0.5]) for (const q of at.get(cell(x + i, z + j)) ?? []) if (Math.hypot(q.m[12] - x, q.m[14] - z) < 0.2) lean(q); } }
  const pools = [...signals.pools, ...signs.pools, ...places.pools, ...street.pools, ...details.pools, ...harbour.pools, ...life.pools, ...(parking?.pools ?? []), ...(extras?.pools ?? []), ...(scenes?.pools ?? []), ...(sites?.pools ?? []), ...(spots?.pools ?? []), ...(goods?.pools ?? [])]; for (const p of pools) { p.finalize(scene); await rest(); } await flora.finalize(scene); await rest(); scene.add(signals.lens, ...details.meshes, ...harbour.meshes, ...life.meshes); lap('finalize');
  await globalThis.__dump?.({ signals, signs, places, street, details, harbour, life, parking, extras, scenes, sites, spots, goods, flora, pools, P, H: street.heads, lit: { array: new Float32Array(street.heads.length).fill(1) }, others, scene, ctx }); // tools/rec_props.mjs
  return finish(ctx, scene, { T, lap, P, flora, pools, heads: street.heads, signals, signs, details, harbour, life, parking, stats: { veg, places: places.stats, street: street.stats, details: details.stats, harbour: harbour.stats, extras: extras?.stats, scenes: scenes?.stats, sites: sites?.stats, spots: spots?.stats, goods: goods?.stats, settled } });
}

/** what runs while driving, the same for props that were placed here and for finished ones. mine: the solids of the props, when they are known; otherwise all that P does not call foreign */
async function finish(ctx, scene, { T, lap, P, flora, pools, heads: H, signals, signs, details, harbour, life, parking, stats: more, mine = null }) {
  harbourMotion(ctx, pools);
  /* ---- light at night: a point of glow on every lamp head. The light itself comes from env/lightmap.js, which reads the lamps from this mesh by name: every new lamp must push its head to street.heads */
  const n = H.length, pp = new Float32Array(n * 3); H.forEach((h, i) => pp.set([h[6] ?? h[0], h[1], h[7] ?? h[2]], i * 3));
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); const lit = new THREE.BufferAttribute(new Float32Array(n).fill(1), 1); sg.setAttribute('aOn', lit); // 0: the lamp lies on the ground
  const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: ctx.shared.uNight, c: { value: new THREE.Color(0xffd29a) } }, vertexShader: 'attribute float aOn; uniform float uNight; varying float vA; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); p.z += .4; gl_Position = projectionMatrix * p; float d = max(1., -p.z); gl_PointSize = clamp(projectionMatrix[1][1] * 420. / d, 2.4, 46.); vA = aOn * uNight * (.35 + .65 * smoothstep(25., 160., d)) * smoothstep(3., 14., d); }', fragmentShader: 'uniform vec3 c; varying float vA; void main(){ float d = length(gl_PointCoord * 2. - 1.); float a = max(0., 1. - d); gl_FragColor = vec4(c * (a * a * .5 + smoothstep(.35, .0, d) * .8) * vA, 1.); }' });
  const stars = new THREE.Points(sg, sm); stars.name = 'props:lampglow'; stars.frustumCulled = false; stars.matrixAutoUpdate = false; stars.visible = false; stars.renderOrder = 4; scene.add(stars);

  /* ---- knocked-over props */
  const falling = [], ax = new THREE.Vector3(), M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4();
  const down = [], loose = new Set(); const own = o => { if (o.prop?.refs) loose.add(o); else if (o.t === 1 && o.kind === 'pole' && o.r <= 0.15) o.breaks ??= false; }; if (mine) mine.forEach(own); else for (const l of ctx.colliders.grid.values()) for (const o of l) if (!P.foreign.has(o)) own(o); // loose: all that can fall; a thin pole whose model cannot fall stays solid in the arcade too
  const glow = (o, on) => { if (!o.prop.glow) return; for (const [pool, id] of o.prop.refs) pool.setDark?.(id, !on); for (const i of o.prop.glow) lit.setX(i, on); lit.needsUpdate = true; };
  const knock = (o, nx, nz, speed) => {
    if (o.down) return; o.down = o.off = true; for (const q of o.prop.mates ?? []) q.down = q.off = true; /* one model on several posts: they let go together */ glow(o, 0); const l = Math.hypot(nx, nz) || 1, d = { speed }; if (!nx && !nz) nz = 1; down.push([o, o.prop.refs.map(([pool, id]) => pool.getM(id, new THREE.Matrix4()))]);
    falling.push({ p: o.prop, nx: nx / l, nz: nz / l, t: 0, w: 1.2 + Math.min(4, (d.speed ?? 3) * 0.25), a: 0, slide: Math.min(2.5, (d.speed ?? 3) * 0.12), base: o.prop.refs.map(([pool, id]) => pool.getM(id, new THREE.Matrix4())) });
  };
  /** put things back on their feet: all of them, or the colliders in `list` */
  const restore = list => { for (let i = down.length - 1; i >= 0; i--) { const [o, base] = down[i]; if (list && !list.includes(o) && !o.prop.mates?.some(q => list.includes(q))) continue; const f = falling.findIndex(q => q.p === o.prop); if (f >= 0) falling.splice(f, 1); o.off = o.down = false; for (const q of o.prop.mates ?? []) q.off = q.down = false; down.splice(i, 1); try { base.forEach((m, k) => { const [pool, id] = o.prop.refs[k]; pool.setM(id, m); }); glow(o, 1); } catch (e) { console.error('[props] put back', o.prop.refs[0]?.[0]?.name, e); } } };
  /** posts inside the free width of the circuit being driven: gone for the session, back afterwards */
  let aside = []; const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const clear = B => { for (const [o, base] of aside) { o.off = false; base.forEach((m, k) => { const [pool, id] = o.prop.refs[k]; pool.setM(id, m); }); glow(o, 1); } aside = []; if (!B?.c) return; restore();
    for (const o of inWidth(B, [...loose].filter(o => o.breakable || o.kind === 'pole' && o.r <= 0.15 && o.breaks !== false))) { aside.push([o, o.prop.refs.map(([pool, id]) => pool.getM(id, new THREE.Matrix4()))]); o.off = true; glow(o, 0); for (const [pool, id] of o.prop.refs) pool.setM(id, zero); } };
  const near = d => { let o = null, best = 0.8; for (const q of loose) { const r = Math.hypot(q.x - d.x, q.z - d.z); if (r < best && Math.abs(q.prop.y - d.y) < 4) { best = r; o = q; } } return o; };
  const offs = [ctx.events.on('impact', d => { const o = d?.obj; if (!o?.breakable || !loose.has(o)) return; const v = ctx.mods.vehicle?.state?.vel, own = v && Math.hypot(v.x, v.z) > 0.5; knock(o, own ? v.x : d.nx ?? 0, own ? v.z : d.nz ?? 0, d.speed ?? 3); }),
    ctx.events.on('broken', d => { const o = d && (d.obj ? (loose.has(d.obj) ? d.obj : null) : near(d)); if (o) knock(o, d.vx ?? 0, d.vz ?? 0, Math.hypot(d.vx ?? 0, d.vz ?? 0)); }), // {x, y, z, kind, vx, vz, obj}: the arcade car drove through it
    ctx.events.on('mended', d => { if (d?.list?.length) restore(d.list); for (const q of aside) q[0].off = true; }), ctx.events.on('race', e => { if (e?.phase === 'restart' || e?.phase === 'quit') restore(); if (e?.phase === 'grid') clear(ctx.mods.arcade?.session?.B); else if (e?.phase === 'quit') clear(null); signals.amber(e?.phase !== 'quit'); })], off = () => offs.forEach(f => f?.());
  function tip(dt) {
    for (let k = falling.length - 1; k >= 0; k--) {
      const f = falling[k]; f.t += dt; f.w += 7 * dt; f.a = Math.min(1.5, f.a + f.w * dt); const p = f.p, s = f.slide * (f.a / 1.5); ax.set(f.nz, 0, -f.nx); // turn towards the direction of travel around the foot
      M1.makeTranslation(-p.x, -p.y, -p.z); M2.makeRotationAxis(ax, f.a); M3.makeTranslation(p.x + f.nx * s, p.y + 0.06, p.z + f.nz * s); M0.copy(M3).multiply(M2).multiply(M1);
      p.refs.forEach(([pool, id], i) => pool.setM(id, M1.copy(M0).multiply(f.base[i]))); if (f.a >= 1.5) falling.splice(k, 1);
    }
  }

  /* ---- refill instances only when the camera moved or turned enough */
  const all = [...pools, ...Object.values(flora.pools)]; let px = 1e9, py = 1e9, pz = 1e9, pfx = 9, pfz = 9, pf = 0; const cam = ctx.camera;
  function refill(force) {
    cam.updateMatrixWorld(); const ox = view.x, oz = view.z; void ox; void oz; setView(cam); const moved = Math.abs(view.x - px) + Math.abs(view.y - py) * 0.5 + Math.abs(view.z - pz) > 5, turned = view.fx * pfx + view.fz * pfz < 0.985 || Math.abs(view.half - pf) > 0.06;
    if (!force && !moved && !turned) { for (const p of all) if (p.dirty) p.fill(); return false; } px = view.x; py = view.y; pz = view.z; pfx = view.fx; pfz = view.fz; pf = view.half; for (const p of pools) p.fill(); if (force) flora.forget(); flora.fill(); return true;
  }
  let opened = 0; refill(true); lap('done'); const stats = { ms: T, trees: flora.count, ...more, signals: signals.stats, signs: signs.stats, parking: parking?.stats, life: life.stats, lampHeads: n };
  return { signals: signals.signals, waves: signals.waves, signs: signs.placed, stats, group: scene, placer: P, life, pools, flora, parked: parking?.placed, parkedRaw: parking?.raw, aside: () => aside.map(q => q[0]), hideParked: (x, z, on = true) => parking?.hide(x, z, on) ?? false, refill, dispose: off, update(step) { HALFH.value = ctx.renderer.domElement.height / 2; const open = ctx.mods.game?.nav?.opened; if (open && open.size !== opened) { opened = open.size; signs.openStreets(open); } for (const m of details.meshes) { const f = m.userData.far; if (f) m.visible = Math.hypot(f[0] - view.x, f[1] - view.z) < f[2]; } if (step) signals.update(); if (falling.length) tip(step); harbour.update(); life.update(step); refill(false); stars.visible = ctx.shared.uNight.value > 0.03; } };
}
