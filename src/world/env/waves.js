// Wave texture (numbers: precompute.js). The mip chain averages slope and squared slope, so a - |rg|^2 is exactly the slope variance a pixel can no longer
// resolve (LEAN mapping): distant water turns rough instead of flat or noisy. Every component runs at its own (dispersion) speed.
import * as THREE from 'three';
/** cycles(k) = 2 sqrt(k), so a tile of L metres loops in LOOP * sqrt(L) seconds */
export const LOOP = 2 * Math.sqrt(2 * Math.PI / 9.81);
export function waveArray(D, N, F, aniso = 4) {
  const t = new THREE.DataArrayTexture(D, N, N, F); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
