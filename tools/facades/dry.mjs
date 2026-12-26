// Builds the generic buildings without a browser (flat ground, stub canvas): catches exceptions, endless loops and vertex blow-ups in seconds.
// node tools/facades/dry.mjs [module name]
import fs from 'node:fs'; import * as THREE from 'three';
const g2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : k === 'measureText' ? s => ({ width: s.length * 34 }) : /Gradient/.test(k) ? () => ({ addColorStop() {} }) : () => {}, set: (t, k, v) => (t[k] = v, true) });
globalThis.document = { createElement: () => ({ getContext: () => g2d, width: 0, height: 0 }), createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(_) {} }) };
const city = JSON.parse(fs.readFileSync('public/data/city.json')); city.edges.forEach((e, i) => { e.id ??= i; });
const m = await import(`../../src/world/${process.argv[2] ?? 'buildings'}.js`), cam = new THREE.PerspectiveCamera(); cam.position.set(30, 6, 90);
const u = () => ({ value: 0 }), ctx = { city, ground: { heightAt: () => 5, surfaceAt: () => 'sidewalk' }, scene: new THREE.Scene(), colliders: { addSegment() {}, addRing() {}, addCircle() {} }, roads: { nearest: () => null }, mods: {}, camera: cam, quality: { name: 'high', detailFar: 250, aniso: 8 }, shared: { uNight: u(), uWet: u(), uTime: u(), uRain: u() } };
const t = Date.now(), r = await m.create(ctx); console.log(Date.now() - t, 'ms', JSON.stringify(r.stats).slice(0, 700)); ctx.scene.updateMatrixWorld(true);
console.log(Object.fromEntries(Object.entries(r.details.kinds).map(([k, v]) => [k, [v.all, v.all * (v.g.userData.tris ?? 0)]]))); let n = 0; r.group.traverse(o => { if (o.isMesh && !o.name.startsWith('detail')) { const p = o.geometry.attributes.position.array; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) { n++; break; } } }); console.log('meshes with NaN:', n);
