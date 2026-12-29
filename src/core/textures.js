// Shared texture library. Every module asks here so each image is uploaded to the GPU exactly once.
import * as THREE from 'three';
import { RUN } from './device.js';
import { KTX, KTX_SETS, ktx } from './ktx.js';
const images = new THREE.ImageLoader(), cache = new Map();
let row = Promise.resolve(); /** phones: one picture after another, so that few of them lie unpacked in memory at once */ const inTurn = f => RUN.lite ? row = row.then(f, f) : f();
let aniso = 8; export const setAnisotropy = a => { aniso = a; };
const pending = new Set(); export const texturesReady = () => Promise.all([...pending]);
export function tex(file, srgb = false) {
  if (cache.has(file)) return cache.get(file);
  if (KTX.on && KTX_SETS.test(file)) { const t = ktx(file.replace(/\.\w+$/, ''), { srgb, aniso }); pending.add(t.ready); cache.set(file, t); return t; }
  let done; const p = new Promise(r => { done = r; }); pending.add(p);
  // a build made with VITE_WEBP=1 (tools/deploy/deploy.sh) carries a WebP next to every JPG (tools/deploy/webp.mjs): same picture, less than half the download
  const t = new THREE.Texture(), root = `${import.meta.env?.BASE_URL ?? '/'}textures/`, get = f => inTurn(() => images.loadAsync(root + f)), webp = import.meta.env?.VITE_WEBP === '1' && file.endsWith('.jpg');
  (webp ? get(file.replace(/\.jpg$/, '.webp')).catch(() => get(file)) : get(file)).then(i => { t.image = i; t.needsUpdate = true; }, () => console.error('missing texture', file)).finally(done);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(file, t); return t;
}
/** PBR set by library name (see docs/ARCHITECTURE.md). UVs are in METRES / tile size, so do not use texture.repeat. */
export const pbr = name => ({ map: tex(`${name}_diff.jpg`, true), normalMap: tex(`${name}_nor.jpg`), roughnessMap: tex(`${name}_rough.jpg`) });
