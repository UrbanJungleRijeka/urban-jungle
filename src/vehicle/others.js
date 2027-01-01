// The other players in the city (docs/ONLINE.md, "Live"): their cars, their names, their dots on the maps. No colliders: the cars go through each other.
// Built only when the first one comes into sight, so whoever drives alone pays nothing. Computers use the shape that Nevia's painted car already has in memory (rival.js), phones the parts of the player's own car.
import * as THREE from 'three';
import { AX, WR } from './model/body.js'; import { DROP } from './model/geometry.js';
import { Link, F } from '../arcade/live.js'; import { t } from '../ui/i18n.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, NAMES = 130 /* m */, MOST = 8 /* names at once */;
export const guest = c => c.nick ?? `${t('live.guest')} ${c.id}`;

/** one paint for all: colour, lamps and share of each car come with its instance. kinds as in rival.js: 1 paint, 2 lamp, 3 pane, 4 spokes, 5 disc; phones say the kind per part */
function material(ctx, U, part) {
  const HQ = !!ctx.quality.post, m = new (HQ ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ roughness: 1, metalness: 0, side: THREE.DoubleSide, ...(HQ ? { clearcoat: 1, clearcoatRoughness: 0.04 } : {}) }); m.name = 'others';
  m.onBeforeCompile = s => {
    s.uniforms.uNight = U.uNight; s.uniforms.uWet = U.uWet; s.uniforms.uPart = { value: part }; const V = (a, b) => { s.vertexShader = s.vertexShader.replace(a, `${a}\n${b}`); }, P = (a, b, keep = true) => { s.fragmentShader = s.fragmentShader.replace(a, () => keep ? `${a}\n${b}` : b); }, FULL = part < 0;
    V('#include <common>', `attribute vec4 iA, iB; varying vec4 vA, vB, vM; varying vec3 vL, vC; uniform float uPart; ${FULL ? 'attribute vec4 aC, aM;' : ''}${part === 1 ? 'attribute vec3 aRest;' : ''}`);
    V('#include <begin_vertex>', `${part === 1 ? 'transformed = aRest; /* without the dents of the player */' : ''} vA = iA; vB = iB; vL = transformed; ${FULL ? 'vC = aC.rgb * aC.rgb; vM = vec4( aM.xy, aM.zw * 255. );' : 'vC = uPart < .5 ? vec3( .022 ) : uPart < 2.5 ? vec3( .55 ) : uPart < 3.5 ? vec3( .006 ) : vec3( .42 ); vM = vec4( uPart < .5 ? .7 : uPart < 2.5 ? .3 : uPart < 3.5 ? .08 : .4, uPart > 3.5 ? .5 : 0., uPart, 0. );'}`);
    P('#include <common>', 'varying vec4 vA, vB, vM; varying vec3 vL, vC; uniform float uNight, uWet; float oCoat = 0.; float oN( vec2 p ){ return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }');
    P('#include <color_fragment>', `if ( vB.x < .995 && oN( gl_FragCoord.xy ) >= vB.x ) discard; int kd = int( vM.z + .5 ); diffuseColor.rgb = vC; if ( kd >= 4 && ${FULL} ) { float k = oN( gl_FragCoord.yx + 7. ); if ( kd == 4 ? k < vB.y : k >= vB.y ) discard; }
      if ( kd == 1 ) { diffuseColor.rgb = vA.rgb * mix( .74, 1., smoothstep( .28, .98, vL.y ) ); oCoat = 1.; } else if ( kd == 3 ) oCoat = 1.; else if ( kd >= 4 && ${FULL} ) diffuseColor.rgb = vec3( .36 ) * ( vM.y > .3 ? 1. : .8 ); diffuseColor.rgb *= 1. - .25 * uWet;`);
    P('#include <roughnessmap_fragment>', 'float roughnessFactor = max( mix( vM.x, vM.x * .5, uWet * .7 ), .05 );', false); P('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;', false);
    P('#include <emissivemap_fragment>', 'if ( kd == 2 ) { float tail = step( 1.4, vL.z ), head = step( vL.z, -1.4 ); totalEmissiveRadiance = vec3( 1., .05, .03 ) * tail * ( .25 + 1.1 * vB.w + 3.4 * vB.z ) + vec3( 1., .94, .82 ) * head * ( .5 + ( 2.6 + 4. * uNight ) * vB.w ); }');
    if (HQ) P('#include <lights_physical_fragment>', 'material.clearcoat *= oCoat;');
    P('#include <aomap_fragment>', '{ vec3 wN = ( vec4( normal, 0. ) * viewMatrix ).xyz, wR = ( vec4( reflect( -geometryViewDir, normal ), 0. ) * viewMatrix ).xyz; float below = smoothstep( .10, -.06, wR.y ), low = smoothstep( .9, .15, vL.y ); reflectedLight.indirectDiffuse *= mix( 1., .62, low * smoothstep( .5, -.3, wN.y ) ); reflectedLight.indirectSpecular *= 1. - .5 * below; reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 1., .86, .70 ) * uNight * .06; }'); // the road under a car lies in its shade; at night the street gives a little light
  };
  m.customProgramCacheKey = () => `uj-others-${part}-${HQ}`; return m;
}

/** Nevia's race wing is hers alone: the same list of triangles without it. Its boxes are known by their exact sides (rival.js, 'wing on two struts') */
function plain(g) {
  const P = g.attributes.position, I = g.index.array, out = [], is = (x, ...v) => v.some(q => Math.abs(Math.abs(x) - q) < 2e-4), wing = i => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); return y > 1.2 && z > 1.5 && (is(x, 0.565, 0.585) || y > 1.3 && is(x, 0.292, 0.308) || y > 1.44 && is(x, 0.575)); };
  for (let i = 0; i < I.length; i += 3) if (!(wing(I[i]) && wing(I[i + 1]) && wing(I[i + 2]))) out.push(I[i], I[i + 1], I[i + 2]); const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(new THREE.BufferAttribute(new I.constructor(out), 1)); q.userData.cut = (I.length - out.length) / 3; return q;
}

export class Others {
  constructor(ctx, ui) {
    this.ctx = ctx; this.ui = ui; this.MAX = ctx.quality.phone ? 6 : 20; this.o = {}; this.show = []; this.state = new Map(); const L = location, N = ctx.mods.online, me = () => { try { const m = JSON.parse(localStorage.getItem('uj3.online')); return m?.id && typeof m.key === 'string' ? `${m.id}.${m.key}` : null; } catch { return null; } };
    this.link = new Link({ url: `${new URL('api/live', L.href).href.replace(/^http/, 'ws').split(/[?#]/)[0]}`, ask: () => N?.live?.().then(r => r.ok === true && Number.isInteger(r.players)) ?? Promise.resolve(false), who: () => N?.nick?.() ? me() : null, colour: () => `#${ctx.mods.car?.materials?.paint?.color?.getHexString?.() ?? 'c23a22'}`, on: { count: n => this.count(n) } });
    this.tags = Object.assign(document.createElement('div'), { className: 'live-tags' }); this.tags.setAttribute('aria-hidden', 'true'); ui.root.prepend(this.tags); this.pills = [...ui.root.querySelectorAll('.a-map')].map(m => { const e = Object.assign(document.createElement('span'), { className: 'live-n', hidden: true }); m.append(e); return e; }); // in the corner of the small map, in free roam and in races
    document.addEventListener('visibilitychange', () => { clearTimeout(this.gone); if (document.hidden) { this.link.step(null); this.gone = setTimeout(() => { if (document.hidden) this.link.close(); }, 45000); } }); addEventListener('pagehide', () => this.link.close());
    if (!ctx.quality.phone && ctx.mods.expansion) import('../arcade/crowd.js').then(({ Crowd }) => { this.crowd = ui.crowd = new Crowd(ctx, ui, this.link); }).catch(e => console.warn('[others] crowd', e)); // the crowd race leads out of the centre, which phones do not have
  }
  get on() { return this.ctx.settings.others !== false; }
  /** in free roam, where the players meet. Everything else is driven alone */
  get here() { const c = this.ctx, G = c.mods.game; return c.state.started && G?.mode === 'free' && !G.mission && !c.mods.arcade?.session; }
  count(n) { this.ui.live = n; this.ui.screens?._live?.(n); this._pill(); }
  /** how many play now, in any mode, oneself included. Nothing without the service */
  _pill() { const n = Math.max(this.link.players ?? 0, this.link.dots.length + 1, this.link.cars.size + 1), s = this.on && this.link.open ? t('live.n', { n }) : ''; if (s !== this.said) { this.said = s; for (const e of this.pills) { e.hidden = !s; e.textContent = s; } } }

  // ---------------------------------------------------------------- drawing
  _build() {
    const { ctx } = this, car = ctx.mods.car, U = car?.materials?.U, by = n => car?.group?.getObjectByName?.(n), R = car?.rival?.group, body = R?.getObjectByName('nevija: karoserija'), wheels = R?.getObjectByName('nevija: kotači'); if (!U) return false; const G = this.group = new THREE.Group(); G.name = 'drugi vozači'; const n = this.MAX;
    this.iA = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.iB = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.wA = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 4); this.wB = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 4); for (const a of [this.iA, this.iB, this.wA, this.wB]) a.setUsage(THREE.DynamicDrawUsage);
    /** the same numbers on the card, with the instances added */ const share = (g, a, b) => { const q = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'aC', 'aM', 'aRest']) if (g.attributes[k]) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); q.setAttribute('iA', a); q.setAttribute('iB', b); q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3); return q; };
    const add = (g, part, w) => { const m = new THREE.InstancedMesh(share(g, w ? this.wA : this.iA, w ? this.wB : this.iB), material(ctx, U, part), w ? n * 4 : n); m.frustumCulled = false; m.count = 0; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.name = `drugi: ${part}`; G.add(m); return m; };
    if (body && wheels && !ctx.quality.phone) { this.bodies = [add(plain(body.geometry), -1)]; this.wheels = [add(wheels.geometry, -2, true)]; }
    else { this.bodies = [['lak', 1], ['plastika', 0], ['svjetla', 2], ['stakla', 3]].flatMap(([k, p]) => by(k)?.geometry ? [add(by(k).geometry, p)] : []); this.wheels = [['tyre', 0], ['spokes', 4]].flatMap(([k, p]) => car.parts?.[k] ? [add(car.parts[k], p, true)] : []); if (!this.bodies.length) return false; }
    // shade under the car and at the tyres
    const q = new THREE.PlaneGeometry(3, 5.6).rotateX(-Math.PI / 2); q.setAttribute('iB', this.iB); q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4); this.shade = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({ uniforms: { uNight: U.uNight }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      vertexShader: 'attribute vec4 iB; varying vec2 vQ; varying float vF; void main(){ vQ = position.xz; vF = iB.x; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1. ); }',
      fragmentShader: `uniform float uNight; varying vec2 vQ; varying float vF; void main(){ vec2 a = abs( vQ ); float e = 1. - smoothstep( 0., .60, length( max( a - vec2( .62, 1.72 ), 0. ) ) ), w = length( max( abs( a - vec2( .74, ${AX} ) ) - vec2( .075, .055 ), 0. ) ), k = max( 0., 1. - w / .13 ); gl_FragColor = vec4( 0., 0., 0., min( .9, 1. - ( 1. - .62 * e * sqrt( e ) ) * ( 1. - .8 * k * k ) ) * ( 1. - .25 * uNight ) * vF );\n#include <colorspace_fragment>\n}` }), n);
    this.shade.frustumCulled = false; this.shade.count = 0; this.shade.renderOrder = 1; this.shade.name = 'drugi: sjena na cesti'; G.add(this.shade);
    const hull = car.parts?.hull; if (hull && !ctx.quality.phone) { this.hull = new THREE.InstancedMesh(hull, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), n); this.hull.name = 'sjena'; this.hull.frustumCulled = false; this.hull.count = 0; this.hull.castShadow = true; this.hull.layers.mask = 1 << 20; G.add(this.hull); } // as Nevia's: only in the finest box of the sun
    ctx.scene.add(G); ctx.warm?.add?.(G); this.M = new THREE.Matrix4(); this.W = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(1, 1, 1); this.X = new THREE.Vector3(1, 0, 0); this.Y = new THREE.Vector3(0, 1, 0); this.w = new THREE.Quaternion(); this.C = new THREE.Color(); return true;
  }
  _tag(c) { let s = this.state.get(c.id); if (!s) { const e = document.createElement('span'), b = document.createElement('b'), i = document.createElement('i'); e.append(b, i); this.tags.append(e); this.state.set(c.id, s = { e, b, i, spin: 0, yaw: 0, h: null, fade: 0, brake: 0, slot: 0 }); } const n = guest(c); if (s.n !== n) { s.n = n; s.b.textContent = n; s.e.classList.toggle('guest', !c.nick); } if (s.c !== c.colour) { s.c = c.colour; s.e.style.setProperty('--c', c.colour); } return s; }
  /** every frame, after the cameras; dt = seconds, also while the game is paused */
  update(dt) {
    const { ctx, link } = this, v = ctx.mods.vehicle?.state; if (!v || !ctx.state.city) return; if (!this.on || !ctx.state.started) { if (link.s && (!this.on || (this.idle = (this.idle ?? 0) + dt) > 4)) link.close(); if (!link.s) this._hide(); if (!ctx.state.started) this._hide(); this._pill(); return; } this.idle = 0;
    this.me = this.here ? { x: v.pos.x, y: v.pos.y, z: v.pos.z, q: [v.quat.x, v.quat.y, v.quat.z, v.quat.w], f: (v.brake > 0.02 || v.handbrake > 0.5 ? F.brake : 0) | (v.headlights || ctx.mods.environment?.night > 0.4 ? F.lights : 0) | (v.boosting ? F.boost : 0) | (v.flying ? F.fly : 0) } : null; link.step(this.me); this._pill(); this.crowd?.update();
    if (!this.me || !link.cars.size) return this._hide(); if (this.group === undefined) { this.group = null; if (!this._build()) console.warn('[others] no car to show'); } if (!this.bodies?.length) return;
    const now = performance.now(), cam = ctx.camera, cp = cam.position, cars = this.show; cars.length = 0; for (const c of link.cars.values()) { const o = c.at(now, c.o ??= {}); if (o && this._ground(o)) cars.push(c), c.d = Math.hypot(o.x - cp.x, o.y - cp.y, o.z - cp.z); } cars.sort((a, b) => a.d - b.d); if (cars.length > this.MAX) cars.length = this.MAX;
    let flown = false; const seen = new Set(), W = innerWidth, H = innerHeight, put = []; let i = 0, k = 0;
    for (const c of cars) {
      const o = c.o, s = this._tag(c), M = this.M; seen.add(c.id); this.Q.set(o.q[0], o.q[1], o.q[2], o.q[3]); this.P.set(o.x, o.y, o.z); M.compose(this.P, this.Q, this.S); const e = M.elements, up = e[5], fwd = -(o.vx * e[8] + o.vy * e[9] + o.vz * e[10]), h = Math.atan2(e[8], e[10]);
      // where the cars stand in each other, or right at the lens, he fades: nobody has to look at the inside of a car
      const near = Math.hypot(o.x - v.pos.x, (o.y - v.pos.y) * 2, o.z - v.pos.z), want = clamp((near - 1.6) / 2.2) * clamp((c.d - 2.6) / 1.6); s.fade += clamp(want - s.fade, -dt * 5, dt * 3); if (s.h !== null && dt > 0) { let d = h - s.h; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; s.yaw += (clamp(d / dt, -4, 4) - s.yaw) * (1 - Math.exp(-dt * 8)); } s.h = h; s.spin = (s.spin + fwd * dt / WR) % (Math.PI * 200); s.brake += ((o.f & F.brake ? 1 : 0) - s.brake) * (1 - Math.exp(-dt * 20));
      const air = !!(o.f & F.fly) && this._heli(c, s); if (s.heli) { s.heli.group.visible = air && s.fade > 0.5; if (air) { s.heli.group.position.copy(this.P); s.heli.group.quaternion.copy(this.Q); s.heli.spin(dt); flown = true; } }
      if (!(o.f & F.fly)) {
      const steer = Math.abs(fwd) > 0.5 ? clamp(-2 * AX * s.yaw / Math.max(3, Math.abs(fwd)) * Math.sign(fwd), -0.55, 0.55) : 0, lit = o.f & F.lights ? 1 : 0, blur = clamp((Math.abs(fwd) - 5) / 8); this.C.set(c.colour); this.iA.setXYZW(i, this.C.r, this.C.g, this.C.b, 1); this.iB.setXYZW(i, s.fade, blur, s.brake, lit);
      for (let j = 0; j < 4; j++) { const left = j % 2 === 0; this.P.set(left ? -0.74 : 0.74, WR, j < 2 ? -AX : AX); this.Q.setFromAxisAngle(this.Y, -(j < 2 ? steer : 0) + (left ? Math.PI : 0)).multiply(this.w.setFromAxisAngle(this.X, left ? s.spin : -s.spin)); this.W.compose(this.P, this.Q, this.S).premultiply(M); for (const w of this.wheels) w.setMatrixAt(k, this.W); this.wA.setXYZW(k, 0, 0, 0, 1); this.wB.setXYZW(k, s.fade, blur, 0, 0); k++; }
      M.elements[13] += 0.016; this.shade.setMatrixAt(i, M); M.elements[13] -= 0.016 + DROP; for (const b of this.bodies) b.setMatrixAt(i, M); this.hull?.setMatrixAt(i, M); i++;
      }
      // his name above the roof
      this.P.set(o.x, o.y + (o.f & F.fly ? 3.7 : up > 0.3 ? 1.95 : 1.4), o.z).project(cam); const vis = this.P.z < 1 && this.P.z > -1 && Math.abs(this.P.x) < 1.05 && Math.abs(this.P.y) < 1.05 && c.d < NAMES && !this.ui.screen && !this.ui.veiled; if (s.v !== vis) { s.v = vis; s.e.style.display = vis ? 'block' : 'none'; } if (vis) { const z = clamp(1.12 - c.d / 160, 0.62, 1), px = (this.P.x + 1) * W / 2; if (!s.w || s.wn !== s.n || s.wf !== !!s.far) { s.wn = s.n; s.wf = !!s.far; s.w = s.e.offsetWidth; s.hh = s.e.offsetHeight; }
        // the nearer name keeps its place, one that would lie on it goes above it. It gets there softly
        const w = s.w * z / 2, hh = s.hh * z + 2; let py = (1 - this.P.y) * H / 2; const y0 = py; const on = () => put.find(o => Math.abs(o.x - px) < o.w + w && py - hh < o.y - 0.5 && py > o.y - o.h + 0.5); for (let n = 0, o; n < 3 && (o = on()); n++) py = o.y - o.h; const room = put.length < MOST && !on(); if (room) put.push({ x: px, y: py, w, h: hh }); s.room = clamp((s.room ?? 0) + (room ? dt : -dt) * 5); s.up = s.up === undefined || !(dt > 0) ? py - y0 : s.up + (py - y0 - s.up) * (1 - Math.exp(-dt * 10)); py = y0 + s.up;
        s.e.style.transform = `translate(${(px - s.w * z / 2).toFixed(1)}px,${(py - s.hh * z).toFixed(1)}px) scale(${z.toFixed(3)})`; s.e.style.opacity = (clamp((NAMES - c.d) / 30) * s.room).toFixed(2); const far = c.d > 25 ? `${Math.round(c.d / 5) * 5} m` : ''; if (s.far !== far) { s.far = far; s.i.textContent = far; } }
    }
    if (flown && !v.flying) this.heli.lampsOf(ctx, now / 1000);
    for (const [id, s] of this.state) if (!seen.has(id)) { s.heli?.free(); s.e.remove(); this.state.delete(id); }
    this.group.visible = i > 0; for (const b of [...this.bodies, this.shade]) { b.count = i; b.instanceMatrix.needsUpdate = true; } if (this.hull) { this.hull.count = i; this.hull.instanceMatrix.needsUpdate = true; } for (const w of this.wheels) { w.count = k; w.instanceMatrix.needsUpdate = true; } for (const a of [this.iA, this.iB, this.wA, this.wB]) a.needsUpdate = true;
  }
  /** the helicopter of another player, in his colour. Its shapes are fetched when the first one flies by */
  _heli(c, s) {
    if (!this.heli) { this.heliT ??= import('./heli_model.js').then(m => { this.heli = m; }).catch(e => console.warn('[others] helicopter', e)); return false; }
    if (s.heli && s.hc !== c.colour) { s.heli.free(); s.heli = null; } if (!s.heli) { s.hc = c.colour; s.heli = this.heli.makeHeli(this.ctx, c.colour); s.heli.group.visible = false; this.ctx.scene.add(s.heli.group); this.ctx.warm?.add?.(s.heli.group); } return true;
  }
  /** a phone has only the centre: whoever drives outside it would hang in the air there */
  _ground(o) { if (this.ctx.mods.expansion) return true; const m = this.ctx.city.meta; return o.x > m.x0 && o.x < m.x1 && o.z > m.z0 && o.z < m.z1; }
  _hide() { if (this.group) this.group.visible = false; if (this.state.size) { for (const s of this.state.values()) { s.heli?.free(); s.e.remove(); } this.state.clear(); } }
  /** for the maps: everybody in the city, the near ones where they are drawn, the others where they were up to two seconds ago */
  dots() { if (!this.me) return []; return this.link.dots.map(d => { const c = this.link.cars.get(d.id), o = c?.o?.q ? c.o : d; return { x: o.x, z: o.z, name: c ? guest(c) : null, colour: c?.colour ?? '#fff6e2' }; }); }
}
