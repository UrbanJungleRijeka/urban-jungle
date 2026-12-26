// Best run of a trial: a see-through copy of your car on the line you drove, and the split times to compare with.
// Stored per trial as uj3.ghost.<id>: 5 poses a second, packed in 10 cm steps; about 12 kB for five minutes.
import * as THREE from 'three';
const HZ = 5, key = id => `uj3.ghost.${id}`;
const VERT = `varying vec3 vN, vV; void main(){ vec4 p = modelViewMatrix * vec4( position, 1. ); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`;
const FRAG = `uniform vec3 c; uniform float a; varying vec3 vN, vV; void main(){ float d = length( vV ), f = pow( 1. - abs( dot( normalize( vN ), normalize( vV ) ) ), 1.6 ), k = a * smoothstep( 2.5, 7., d ); gl_FragColor = vec4( c * ( .6 + .9 * f ), k * ( .16 + .7 * f ) );
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
export class Ghost {
  constructor(ctx) { this.ctx = ctx; this.rec = null; this.run = null; }
  load(id) { try { const g = JSON.parse(localStorage.getItem(key(id))); return g && Array.isArray(g.p) && g.p.length > 20 ? g : null; } catch { return null; } }
  start(id) { this.id = id; this.rec = { p: [], s: [] }; this.run = this.load(id); this.next = 0; this._mesh(); if (this.mesh) this.mesh.visible = !!this.run; }
  _mesh() {
    if (this.mesh) return; const src = this.ctx.mods.car?.group?.getObjectByName?.('lak'); if (!src?.geometry) return;
    const m = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color('#f2b53c') }, a: { value: 0.75 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }); this.mesh = new THREE.Mesh(src.geometry, m); this.mesh.renderOrder = 5; this.mesh.visible = false; this.mesh.name = 'ghost'; this.ctx.scene.add(this.mesh);
  }
  split(t) { this.rec?.s.push(+t.toFixed(2)); }
  /** difference to the best run at checkpoint i, or null */
  delta(i, t) { const b = this.run?.s?.[i]; return b === undefined ? null : t - b; }
  update(t, v) {
    if (this.rec && t >= this.next) { this.next = t + 1 / HZ; this.rec.p.push(Math.round(v.pos.x * 10), Math.round(v.pos.y * 10), Math.round(v.pos.z * 10), Math.round(v.heading * 2)); }
    const g = this.mesh, r = this.run; if (!g || !r) return; const u = t * HZ, i = u | 0, f = u - i, n = r.p.length / 4; if (i >= n - 1) { g.visible = false; return; } g.visible = true; const a = i * 4, b = a + 4, P = r.p, L = k => (P[a + k] + (P[b + k] - P[a + k]) * f) / 10; let dh = (P[b + 3] - P[a + 3]) / 2; dh = ((dh + 540) % 360) - 180;
    const y = L(1), dy = (P[b + 1] - P[a + 1]) / 10, ds = Math.hypot(P[b] - P[a], P[b + 2] - P[a + 2]) / 10; g.position.set(L(0), y, L(2)); g.rotation.set(ds > 0.3 ? Math.atan2(dy, ds) : 0, -(P[a + 3] / 2 + dh * f) * Math.PI / 180, 0, 'YXZ'); g.material.uniforms.a.value = this.ctx.settings.ghost === false ? 0 : 0.75;
  }
  /** keeps the run if it is the best */
  finish(best) { if (best && this.rec) try { localStorage.setItem(key(this.id), JSON.stringify(this.rec)); } catch { /* storage full: the old ghost stays */ } }
  stop() { this.rec = null; this.run = null; if (this.mesh) this.mesh.visible = false; }
}
