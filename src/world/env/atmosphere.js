// Sun and moon positions for Rijeka, and a small single-scattering atmosphere (Rayleigh + Mie + ozone) integrated on the CPU
// into two 32 x 40 lookup textures: x = azimuth away from the sun (0..180 deg), y = sqrt(elevation / 90 deg).
import * as THREE from 'three';
export const NA = 32, NE = 40, E0 = 5.4;
const D = Math.PI / 180, LAT = 45.33 * D, NOON = 12.91;          // solar noon in late September, CEST
const RE = 6360e3, RT = 6460e3, HR = 8000, HM = 1200, BR = [5.802e-6, 13.558e-6, 33.1e-6], BO = [0.65e-6, 1.881e-6, 0.085e-6], SUN = [1, 0.965, 0.92];
export const SKY = [0.08, 0.55, 3]; // how much is taken off the whole dome, off the horizon, and how low that reaches
/** writes the unit vector towards a body with the given declination and hour angle (degrees). x east, y up, z south */
function place(out, dec, ha) {
  const d = dec * D, h = ha * D, sl = Math.sin(LAT), cl = Math.cos(LAT), sd = Math.sin(d), cd = Math.cos(d);
  return out.set(-cd * Math.sin(h), sl * sd + cl * cd * Math.cos(h), -(sd * cl - cd * sl * Math.cos(h))).normalize();
}
export const sunAt = (h, out) => place(out, -0.8, (h - NOON) * 15);
export const moonAt = (h, out) => place(out, 9, (h - NOON) * 15 - 158);
export const skyRotation = h => (h - NOON) * 15 * D;

export class Atmosphere {
  constructor() {
    const mk = () => { const t = new THREE.DataTexture(new Uint16Array(NA * NE * 4), NA, NE, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
    this.texR = mk(); this.texM = mk(); this.R = new Float32Array(NA * NE * 3); this.M = new Float32Array(NA * NE * 3);
    this.turb = 1; /* 0 under a closed sheet of cloud */ this.clear = 1; this.row = NE; this.gain = 1; this.dir = new THREE.Vector3(0, 1, 0); this._o = new Float32Array(3); this._buildT();
  }
  // transmittance to space, by height (0..60 km) and cosine of the zenith angle
  _buildT() {
    const nh = this.nh = 24, nm = this.nm = 128, T = this.T = new Float32Array(nh * nm * 3);
    for (let i = 0; i < nh; i++) for (let j = 0; j < nm; j++) {
      const h = 60e3 * (i / (nh - 1)) ** 2, mu = -0.25 + 1.25 * (j / (nm - 1)) ** 1.6, r = RE + h, L = -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));
      const g = r * r * (mu * mu - 1) + RE * RE, hit = mu < 0 && g > 0; let a = 0, b = 0, c = 0; const n = 40;
      for (let k = 0; k < n; k++) { const t = L * ((k + 0.5) / n) ** 2, ds = L * (2 * (k + 0.5) / n) / n, y = Math.sqrt(r * r + t * t + 2 * r * mu * t) - RE; a += Math.exp(-y / HR) * ds; b += Math.exp(-y / HM) * ds; c += Math.max(0, 1 - Math.abs(y - 25e3) / 15e3) * ds; }
      for (let k = 0; k < 3; k++) T[(i * nm + j) * 3 + k] = hit ? 0 : Math.exp(-BR[k] * a - 4.4e-6 * b - BO[k] * c);
    }
  }
  trans(h, mu, out) {
    const { nh, nm, T } = this, u = Math.min(nh - 1.001, Math.sqrt(Math.max(0, h) / 60e3) * (nh - 1)), v = Math.min(nm - 1.001, Math.max(0, (Math.max(0, mu + 0.25) / 1.25) ** 0.625 * (nm - 1)));
    const i = u | 0, j = v | 0, a = u - i, b = v - j; for (let k = 0; k < 3; k++) { const p = (i * nm + j) * 3 + k, q = p + nm * 3; out[k] = (T[p] * (1 - b) + T[p + 3] * b) * (1 - a) + (T[q] * (1 - b) + T[q + 3] * b) * a; } return out;
  }
  /** colour of direct sunlight at height h for sun elevation sine mu */
  sunColor(h, mu, col) { const o = this.trans(h, mu, this._o); return col.setRGB(o[0] * SUN[0] * E0, o[1] * SUN[1] * E0, o[2] * SUN[2] * E0); }
  begin(dir) { this.dir.copy(dir); this.row = 0; const t = Math.min(1, Math.max(0, (dir.y - 0.05) / 0.4)); this.gain = 1.35 + 1.5 * t * t * (3 - 2 * t); } // light scattered many times makes a high-sun sky much brighter than single scattering
  /** computes up to n rows; returns true on the call that finishes the table */
  step(n) {
    if (this.row >= NE) return false;
    for (; n-- > 0 && this.row < NE; this.row++) for (let i = 0; i < NA; i++) this._texel(i, this.row);
    if (this.row < NE) return false;
    const r = this.texR.image.data, m = this.texM.image.data, h = THREE.DataUtils.toHalfFloat, one = h(1);
    for (let i = 0; i < NA * NE; i++) { for (let k = 0; k < 3; k++) { r[i * 4 + k] = h(this.R[i * 3 + k]); m[i * 4 + k] = h(this.M[i * 3 + k]); } r[i * 4 + 3] = m[i * 4 + 3] = one; }
    this.texR.needsUpdate = this.texM.needsUpdate = true; return true;
  }
  _texel(ia, ie) {
    const el = (ie / (NE - 1)) ** 2 * Math.PI / 2, az = ia / (NA - 1) * Math.PI, sy = this.dir.y, sh = Math.sqrt(1 - sy * sy), dy = Math.sin(el), dh = Math.cos(el);
    const mu = dy * sy + dh * sh * Math.cos(az), pR = 0.0596831 * (1 + mu * mu), r0 = RE + 60, L = -r0 * dy + Math.sqrt(r0 * r0 * (dy * dy - 1) + (RE + 60e3) ** 2), n = 22, o = this._o;
    let tR = 0, tM = 0, tO = 0; const q = (ie * NA + ia) * 3, R = this.R, M = this.M; R[q] = R[q + 1] = R[q + 2] = M[q] = M[q + 1] = M[q + 2] = 0;
    for (let k = 0; k < n; k++) {
      const t = L * ((k + 0.5) / n) ** 2, ds = L * 2 * (k + 0.5) / (n * n), px = dh * t, y = Math.sqrt((r0 + dy * t) ** 2 + px * px), h = y - RE;
      const m = (sy * (r0 + dy * t) + sh * Math.cos(az) * px) / y, eR = Math.exp(-h / HR) * ds, eM = Math.exp(-h / HM) * ds * this.turb, eO = Math.max(0, 1 - Math.abs(h - 25e3) / 15e3) * ds;
      this.trans(h, m, o); const a = tR + eR / 2, b = tM + eM / 2, c = tO + eO / 2; const o0 = o[0], o1 = o[1], o2 = o[2];
      this.trans(h + 4000, m + 0.13, o);                                     // cheap stand-in for light scattered more than once
      for (let j = 0; j < 3; j++) { const v = Math.exp(-BR[j] * a - 4.4e-6 * b - BO[j] * c) * E0 * SUN[j], s = j === 0 ? o0 : j === 1 ? o1 : o2; R[q + j] += v * eR * BR[j] * (s * pR + o[j] * 0.052) + v * eM * 4e-6 * o[j] * 0.035; M[q + j] += v * eM * 4e-6 * s; }
      tR += eR; tM += eM; tO += eO;
    }
    const g = this.gain, l = (R[q] * 0.3 + R[q + 1] * 0.5 + R[q + 2] * 0.2) * (g - 1); for (let j = 0; j < 3; j++) R[q + j] = R[q + j] * (1 + (g - 1) * 0.86) + l * 0.14; // the extra light is paler
    { const w = (1 - dy) ** 5, t = Math.min(1, Math.max(0, sy / 0.25)); R[q + 1] *= 1 - (0.04 + 0.07 * (1 - t)) * w; R[q + 2] += Math.max(0, R[q + 1] * 1.1 - R[q + 2]) * 0.85 * t * w; R[q] *= 1 + 0.12 * (1 - t) * w; R[q + 1] *= 1 - 0.075 * (1 - w); R[q + 2] *= 1 + 0.06 * (1 - w); } // near the horizon repeated scattering refills the blue that a single bounce loses (else it turns green)
    { const d = Math.min(1, Math.max(0, (sy - 0.06) / 0.2)), k = d * d * (3 - 2 * d) * this.clear, w = 1 - k * (SKY[0] + SKY[1] * (1 - dy) ** SKY[2]); for (let j = 0; j < 3; j++) R[q + j] *= w; } // clear sky by day: shape and share after the CIE clear sky (type 12) and the IES clear-day values, zenith a third of the horizon, horizon a third to a half of a sunlit white wall
  }
  /** sky radiance without clouds, same maths as skyBase() in the shaders. az = azimuth away from the sun, 0..pi */
  sample(el, az, col) {
    const u = az / Math.PI * (NA - 1), v = Math.sqrt(Math.max(0, el) / (Math.PI / 2)) * (NE - 1), i = Math.min(NA - 2, u | 0), j = Math.min(NE - 2, v | 0), a = u - i, b = v - j;
    const mu = Math.sin(el) * this.dir.y + Math.cos(el) * Math.sqrt(1 - this.dir.y ** 2) * Math.cos(az), p = phase(mu), o = this._o;
    for (let k = 0; k < 3; k++) { const s = (j * NA + i) * 3 + k, f = A => (A[s] * (1 - a) + A[s + 3] * a) * (1 - b) + (A[s + NA * 3] * (1 - a) + A[s + NA * 3 + 3] * a) * b; o[k] = f(this.R) + f(this.M) * p; }
    return col.setRGB(o[0], o[1], o[2]);
  }
}
const G = 0.78, phase = mu => 0.0795775 * (1 - G * G) / Math.pow(1 + G * G - 2 * G * mu, 1.5);
export const SKY_GLSL = /* glsl */`
uniform sampler2D uLutR, uLutM; uniform vec3 uSunDir, uGrey, uNightCol, uGlow; uniform float uOver, uFlash, uVis; uniform vec4 uBolt;
// uBolt: direction of the glowing heart of the strike, w = how tightly the light keeps to it
float flashAt( vec3 d ) { float a = 1.0 - dot( normalize( d + vec3( 0.0, 1e-5, 0.0 ) ), uBolt.xyz ); return uFlash * ( 0.035 + 0.22 * exp( -a * uBolt.w * 0.35 ) + 1.3 * exp( -a * uBolt.w * 2.6 ) ); }
vec3 skyBase( vec3 d ) {
  float y = clamp( d.y, 0.0, 1.0 );
  vec2 h = normalize( d.xz + vec2( 1e-5, 0.0 ) ), s = normalize( uSunDir.xz + vec2( 1e-5, 0.0 ) );
  vec2 uv = ( vec2( acos( clamp( dot( h, s ), -1.0, 1.0 ) ) / 3.14159265, sqrt( asin( y ) / 1.57079633 ) ) * vec2( ${NA - 1}.0, ${NE - 1}.0 ) + 0.5 ) / vec2( ${NA}.0, ${NE}.0 );
  float mu = dot( normalize( vec3( d.x, y, d.z ) ), uSunDir );
  vec3 c = textureLod( uLutR, uv, 0.0 ).rgb + textureLod( uLutM, uv, 0.0 ).rgb * ${(0.0795775 * (1 - G * G)).toFixed(6)} / pow( ${(1 + G * G).toFixed(4)} - ${(2 * G).toFixed(4)} * mu, 1.5 );
  c += uNightCol * ( 0.6 + 0.4 * y ) + uGlow * exp( -y * 9.0 );
  return mix( c, uGrey * ( 0.82 + 0.3 * y ), uOver ) + flashAt( d ) * vec3( 0.55, 0.6, 0.8 ) * ( 0.12 + 0.3 * y );
}
// how much of something d metres away survives the haze
vec3 hazeT( float d ) { return exp( -3.9 * d / uVis * mix( vec3( 1.0 ), vec3( 0.75, 1.0, 1.35 ), smoothstep( 500.0, 5000.0, uVis ) ) ); }
`;
