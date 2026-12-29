// Sky, sun and moon, haze, sea and river, clouds, rain: everything the light depends on. Parts live in ./env/.
import * as THREE from 'three';
import { installFog } from './env/fog.js';
import { Atmosphere, sunAt, moonAt, skyRotation } from './env/atmosphere.js';
import { createSky } from './env/sky.js';
import { terrainSteps } from './env/terrain.js';
import { waterSteps } from './env/water.js';
import { createRain } from './env/rain.js';
import { createDrift } from './env/drift.js';
import { createCascades } from './env/csm.js';
import { createAmbient } from './env/ambient.js';
import { installTone, TOE } from './env/tone.js';
import { createLocal } from './env/local.js';
import { edgeBlur } from './env/speed.js';
import { lampTint } from './env/lightmap.js';
import { createLamps } from './env/lamps.js';
import { createPuddles } from './env/puddles.js';
import { WEATHER, FIELDS, weatherName } from './env/weather.js';
import { steps, rest } from './env/pieces.js';
const I = Object.fromEntries(FIELDS.map((k, i) => [k, i])), { smoothstep, clamp, lerp } = THREE.MathUtils, BLEND = 14, LAMP = 0.2; // seconds between two weathers; strength of the lamp map
/** the lamp map lights ground, walls, trees and cars from every lamp at once: the flat pools and the few moving point lights that stood in for it are no longer needed */
function takeLamps(ctx) {
  const { scene, ground } = ctx;
  const all = []; scene.traverse(o => { if (o.isPointLight || o.name === 'props:lightpools' || o.name === 'props:lampglow') all.push(o); });
  for (const o of all) {
    if (o.isPointLight && o.distance === 19) o.visible = false;
    else if (o.name === 'props:lightpools') o.material.visible = false;
    else if (o.name === 'props:lampglow' && !o.geometry.attributes.aCol) { // every glow takes the colour of its own lamp
      const p = o.geometry.attributes.position.array, c = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { const up = p[i + 1] - Math.max(0, ground.heightAt(p[i], p[i + 2])); c.set(lampTint(p[i], p[i + 2], up < 4.15 ? 'park' : up < 5.4 ? 'ornate' : 'street'), i); } o.geometry.setAttribute('aCol', new THREE.BufferAttribute(c, 3));
      const m = o.material, v = m.vertexShader, f = m.fragmentShader;
      if (v.includes('void main(){') && f.includes('vec4(c *')) {
        m.vertexShader = v.replace('void main(){', 'attribute vec3 aCol; varying vec3 vCol; void main(){ vCol = aCol; ');
        m.fragmentShader = f.replace('void main(){', 'varying vec3 vCol; void main(){').replace('vec4(c *', 'vec4(vCol *');
        if (ctx.quality.post || ctx.quality.finish) {
          // Wider halo in the damp sea air. Keep the lamp colours and depth
          // of the point sprites so the glow disappears behind buildings.
          m.uniforms.uWet = ctx.shared.uWet;
          m.vertexShader = m.vertexShader.replace('420. / d, 2.4, 46.', '870. / d, 3.5, 96.');
          m.fragmentShader = /* glsl */`
            uniform float uWet;
            varying vec3 vCol;
            varying float vA;
            void main() {
              vec2 p = gl_PointCoord * 2.0 - 1.0;
              float d = length(p);
              float flare = exp(-abs(p.y)*42.0 - abs(p.x)*4.0);
              float glow = (0.18 + uWet*0.26) * exp(-d*4.8);
              float core = 3.1 * exp(-d*d*110.0);
              gl_FragColor = vec4(vCol * vA * (core + glow + flare*0.57) * (1.0-smoothstep(0.72,1.0,d)), 1.0);
            }`;
        }
        m.needsUpdate = true;
      }
    }
  }
}

// eye adaptation by sun height (degrees): exposure falls from a moonlit night to a white-stone midday
const EXPO = [-90, 1.9, -7, 1.9, -3, 1.85, 1, 1.65, 6, 1.6, 18, 1.49, 38, 0.84, 90, 0.76], GREY = [-90, 1.9, -7, 1.9, -3, 1.85, 1, 1.5, 6, 1.2, 18, 0.98, 38, 0.82, 90, 0.75]; // clear sky; closed cloud
function expo(e, T) { let i = 2; while (T[i] < e) i += 2; const k = (e - T[i - 2]) / (T[i] - T[i - 2]); return T[i - 1] + (T[i + 1] - T[i - 1]) * k; }

/** high sun, clear sky: fill = share of the skylight that streets and walls keep, sun = strength of the sun, toe = how much softer the curve gets, ex = exposure, blue = how much more of its blue the shade keeps, eye = how far the eye opens where a street is half open (0.65 as in the morning): there the walls stand in full sun, only deep lanes need it. Fades in from 18 to 38 degrees, nothing at 17:30 */
const NOON = { fill: 0.80, sun: 1.08, toe: 0.10, ex: 0.87, blue: 0.16, eye: 0.08 };

export async function create(ctx) {
  const { scene, renderer, quality, shared, camera } = ctx, V = () => new THREE.Vector3(), C = () => new THREE.Color();
  shared.uBreeze ??= { value: .3 };
  installFog(quality.far, quality.ao); installTone();
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.name = 'sunce'; const hemi = new THREE.HemisphereLight(0xffffff, 0x808080, 0), csm = createCascades(ctx, sun), amb = createAmbient(ctx), atm = new Atmosphere(), sky = createSky(ctx, atm), local = createLocal(ctx, sky, sun, hemi, amb); // csm, amb and local patch shader chunks: before any material compiles, and before the first rest
  // the menu is open while this is built: programs first, so that they compile while the hills and the sea are computed; the pictures that need them come last
  await rest(ctx); await sky.ask(); scene.fog = new THREE.Fog(0xb8c8d8, 0, 60000); scene.add(sun, sun.target, hemi); if (ctx.slice?.on && sky.mirror) { scene.environment = sky.mirror; ctx.events.emit('lights'); } /* everything that decides about programs is there; the long ones start now (main.js) */ await amb.ask(); await steps(ctx, sky.fill()); const land = await steps(ctx, terrainSteps(ctx, sky)), water = await steps(ctx, waterSteps(ctx, sky)); await rest(ctx); const rain = createRain(ctx); await rest(ctx);
  const root = new THREE.Group(); root.name = 'environment'; root.add(sky.group, land.group, water.group, rain.group, rain.spray); scene.add(root);
  const rush = ctx.quality.post ? null : edgeBlur(ctx), puddles = createPuddles(ctx), drift = createDrift(ctx, sun, csm, rain.u.uLight); if (drift) root.add(drift.mesh); const lamps = quality.phone ? null : createLamps(ctx, amb); /* the region, and lit air */ await rest(ctx);

  const w = Float64Array.from(WEATHER.vedro), from = Float64Array.from(w); let to = WEATHER.vedro, blend = 1;
  const sunD = V(), moonD = V(), lightD = V(), wantD = V(), sunC = C(), tmpC = C(), tmpB = C(), hor = C(), hot = C(), zen = C(), grey = C(), lutD = V(), nightC = C(), nightA = C(), horA = C(), zenA = C(), NIGHTSKY = 0.34; // how much of the night sky the eye sees; what it gives to the street stays whole (nightA, horA, zenA)
  const fwd = V(), eyeWas = V(), rot = new THREE.Matrix3(), Mx = new THREE.Matrix4(), axis = new THREE.Vector3(0, Math.sin(45.33 * Math.PI / 180), -Math.cos(45.33 * Math.PI / 180)), smp = {};
  let boltTurn = false, boltWas = false, aim = 0, dirtyEye = true, el = 0, night = 0, envAt = -9, envT = 0, envW = -9, flashT = 9, nextBolt = 6, thunderQ = [], turned = false, boltK = 1, strokes = [[0, 1]], flashEnd = 0, cover = 0, probe = 0, gust = 1, clock = 0, direct = 0, dist = 1, dirty = false, envWet = 0, eyeOpen = 1, eyeCap = 2.5, eyeSun = 0, lampsTaken = false, wetMin = null; const lowSun = () => smoothstep(el, 3, 12) * (1 - 0.7 * smoothstep(el, 24, 45)) * (1 - w[I.over]); /* clear sky, sun 12 to 24 degrees up: measured against IES the sun was a tenth too weak and the sky an eighth too strong */ const lateSun = () => smoothstep(el, -2, 3) * (1 - smoothstep(el, 20, 34)) * (1 - w[I.over]); /* clear sky and a sun below 20 degrees: whole lanes lie in shade between sunlit walls */ const keepWet = () => Math.max(wetMin ?? 0, w[I.wet]), keepPud = () => { const k = keepWet(); return k > 0.05 ? Math.min(1, 0.35 + k * 0.85) : 0; };

  const axisF = V(), boltD = V(), skyD = V(), osCalm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), calm = () => ctx.settings.reducedMotion === true || ctx.settings.reduceFlashing === true || osCalm?.matches === true;
  /** the eye follows the light that falls on the street ahead: share of it in the sun, share of the sky that is open. 1 = open and sunny, 0.15 = narrow lane in the shade */
  const eyeWant = (o, g) => { const sky = lerp(o, 1, clamp(g / 25, 0, 1)), S = direct * Math.max(0, lightD.y), K = 0.6 + 0.2 * w[I.over], lit = S > 0.05 ? lerp(amb.sunAhead(camera.position, camera.getWorldDirection(axisF), lightD), 1, clamp(g / 25, 0, 1)) : 1; /* a road half in the sun, or a few pieces of it in full sun, is a sunny road: they must not burn out for the sake of the shade. Shade of trees counts as shade */ const seen = S <= 0.05 ? lit : lerp(lit, Math.max(lit, smoothstep(lit, 0.1, 0.6), smoothstep(amb.sunFull, 0, 0.6)), 0.3); return clamp((seen * S + sky * K) / (S + K), 0.04, 1); };
  const lightDir = () => { // turn the light in steps of 0.02 degrees
    if (lightD.lengthSq() > 0 && lightD.dot(wantD) > 1 - 6e-8) return; if (lightD.lengthSq() > 0 && lightD.dot(wantD) < 0.995 && !(boltTurn && w[I.sun] < 0.3)) turned = true; /* to a bolt and back there is no direct light to betray old shadows: the boxes follow one per frame */ lightD.copy(wantD); csm.setDirection(lightD); water.u.uLightDir.value.copy(lightD); sky.cu.uLightDir.value.copy(lightD);
  };
  const celestial = () => {
    sunAt(api.time, sunD); moonAt(api.time, moonD); el = Math.asin(sunD.y) * 57.29578; night = 1 - smoothstep(el, -5.5, 1.5); shared.uNight.value = night;
    sky.u.uSunDir.value.copy(sunD); sky.du.uMoonDir.value.copy(moonD); wantD.copy(el > -1.2 ? sunD : moonD); if (wantD.y < 0.035) { wantD.y = 0.035; wantD.normalize(); } skyD.copy(wantD); { const b = flashT < flashEnd && w[I.sun] < 0.3; boltTurn = b || boltWas; boltWas = b; if (b) wantD.copy(boltD); } lightDir();
    Mx.makeRotationAxis(axis, -skyRotation(api.time)); rot.setFromMatrix4(Mx); sky.su.uRot.value.copy(rot);
  };
  const lighting = () => { // everything that follows from sun height + weather; cheap, runs every frame
    const noon = smoothstep(el, 18, 38) * (1 - w[I.over]), moon = el <= -1.2, dayl = smoothstep(el, -7, 12), clear = 1 - w[I.over];
    atm.sunColor(60, Math.max(sunD.y, -0.03), sunC); const mu = clamp(moonD.y * 4, 0, 1) * (1 - smoothstep(el, -7, -2.5));
    if (moon) { sun.color.setRGB(0.62, 0.76, 1); sun.intensity = 0.22 * mu * w[I.sun]; amb.u.ujAmb.value.z = lerp(0.62, 0.44, smoothstep(el, -8, -1.2)); } else { const p = Math.max(sunC.r, 1e-4); sun.color.setRGB(1, sunC.g / p, sunC.b / p); { const k = 0.34 * (1 - smoothstep(el, 2, 16)); sun.color.g += (0.74 - sun.color.g) * k; sun.color.b += (0.5 - sun.color.b) * k; } { const k = lerp(0.1 * smoothstep(el, 6, 20), 0.5, smoothstep(el, 20, 42)); /* white balance: half adapted to a low sun, so its light stays golden; neutral at noon */ sun.color.g += (1 - sun.color.g) * k; sun.color.b += (1 - sun.color.b) * k; } amb.u.ujAmb.value.z = lerp(0.44, 0.52, smoothstep(el, 1, 16)); sun.intensity = 1.14 * sunC.r * smoothstep(el, -1.1, 1.6) * w[I.sun] * (1 + 0.1 * lowSun()) * lerp(1, NOON.sun, noon); }
    { const f = sky.u.uFlash.value; if (f > 0.001 && w[I.sun] < 0.3) { sun.color.setRGB(0.74, 0.84, 1); sun.intensity = f * 2.1 * (1 - cover); } } direct = sun.intensity; sun.visible = true;
    atm.sample(0.035, 1.9, hor); atm.sample(0.035, 0.12, hot); atm.sample(1.1, 1.5, zen);
    // grey sheet: brightness follows the light arriving above the clouds
    const g = w[I.grey] * (0.035 * 1 + 0.62 * Math.pow(dayl, 1.4)) * (1 - 0.97 * night * (1 - dayl)); grey.setRGB(g * 0.94, g * 0.99, g * 1.06); grey.r += 0.045 * night; grey.g += 0.041 * night; grey.b += 0.044 * night; sky.u.uGrey.value.copy(grey);
    { const b = smoothstep(el, -11, -1) * (1 - smoothstep(el, 2, 11)), n = night * (0.8 + 1.1 * mu); nightA.setRGB(0.0094 * n + 0.031 * b, 0.0144 * n + 0.048 * b, 0.029 * n + 0.094 * b); const s = n * lerp(NIGHTSKY, 1, smoothstep(el, -14, -7)); nightC.setRGB(0.0094 * s + 0.031 * b, 0.0144 * s + 0.048 * b, 0.029 * s + 0.094 * b); } sky.u.uNightCol.value.copy(nightC); sky.u.uGlow.value.setRGB(0.05, 0.031, 0.018).multiplyScalar(night); sky.u.uOver.value = w[I.over]; sky.du.uForm.value = w[I.form]; { const fair = 1 - smoothstep(w[I.over], 0, 0.3); sky.du.uHigh.value = smoothstep(el, 24, 35) * fair; /* about 10:45 to 15:00, clear sky */ sky.cu.uFine.value = smoothstep(el, -14, -10) * fair; /* about 6:00 to 20:00 */ } sky.u.uVis.value = w[I.vis]; const fogK = ctx.quality.name === 'low' ? 0 : 1 - smoothstep(w[I.vis], 600, 2000); /* low keeps the simple fog */ sky.u.uMist.value = 0.55 * w[I.over] * fogK * smoothstep(el, -3, 3) * (1 - 0.6 * smoothstep(el, 25, 50));
    const mix = (c, k, N = nightC) => { c.r += N.r * 0.6 + sky.u.uGlow.value.r * 0.73; c.g += N.g * 0.6 + sky.u.uGlow.value.g * 0.73; c.b += N.b * 0.6 + sky.u.uGlow.value.b * 0.73; tmpC.copy(grey).multiplyScalar(k); c.lerp(tmpC, w[I.over]); };
    horA.copy(hor); zenA.copy(zen); mix(horA, 0.83, nightA); mix(zenA, 1.08, nightA); mix(hor, 0.83); mix(hot, 0.83); mix(zen, 1.08); const fl = sky.u.uFlash.value; for (const c of [hor, horA]) { c.r += fl * 0.05; c.g += fl * 0.055; c.b += fl * 0.07; } for (const c of [zen, zenA]) { c.r += fl * 0.06; c.g += fl * 0.07; c.b += fl * 0.095; } scene.fog.color.copy(hor);
    const az = (Math.atan2(sunD.x, -sunD.z) / 6.2831853 + 1) % 1; scene.fog.near = -(Math.floor(az * 256) + lerp(clamp((hot.r / Math.max(hor.r, 1e-4) - 1) / 1.6, 0, 0.98) * (moon && el < -7 ? 0 : 1), 0.98 * sky.u.uMist.value, fogK)); scene.fog.far = w[I.vis];
    // clouds: lit by the sun at their own height, so they keep glowing after sunset
    const cu = sky.cu; atm.sunColor(2200, sunD.y + 0.02, cu.uLightCol.value); if (el < -4) { const k = smoothstep(el, -4, -7); cu.uLightCol.value.multiplyScalar(1 - k); cu.uLightCol.value.r += 0.02 * mu * k; cu.uLightCol.value.g += 0.028 * mu * k; cu.uLightCol.value.b += 0.045 * mu * k; }
    { const c = cu.uLightCol.value, l = (c.r + c.g + c.b) / 3, k = 0.42 * (1 - smoothstep(el, 0, 12)); c.r += (l - c.r) * k; c.g += (l * 0.92 - c.g) * k; c.b += (l - c.b) * k; } cu.uLightCol.value.multiplyScalar(0.27 * lerp(1, 0.3, w[I.dark])); cu.uAmbTop.value.copy(zen).multiplyScalar(0.8).lerp(hor, 0.35); cu.uAmbBot.value.copy(hor).multiplyScalar(0.62); { const k = 1 - 0.45 * night; cu.uAmbTop.value.multiplyScalar(k); cu.uAmbBot.value.multiplyScalar(k); } cu.uAmbBot.value.r += 0.0062 * night; cu.uAmbBot.value.g += 0.004 * night; cu.uAmbBot.value.b += 0.0026 * night; // town light on the undersides
    amb.u.ujVeil.value = fl > 0.001 ? 0 : (1 - clamp(w[I.sun] * 1.4 - 0.2, 0, 1)) * (1 - night) / Math.max(0.02, 0.15 * (hor.r * 0.3 + hor.g * 0.5 + hor.b * 0.2)); cu.uCover.value = w[I.cover]; cu.uThick.value = w[I.thick]; cu.uDark.value = w[I.dark]; cu.uCirrus.value = w[I.cirrus]; cu.uFar.value = w[I.far];
    if (csm.u.ujCloud) {
      const wind = cu.uWindOff.value, height = 220 / Math.max(.3, sunD.y);
      csm.u.ujCloud.value.set(wind.x + sunD.x * height, wind.y + sunD.z * height,
        (.21 + .23 * cu.uCover.value) * smoothstep(el, 3, 25) * (1 - w[I.over]));
    }
    sky.du.uSunCol.value.copy(sunC).multiplyScalar(smoothstep(el, -1.2, 0) * clamp(w[I.sun] * 1.4 - 0.2, 0, 1)); sky.du.uMoonCol.value.setRGB(0.85, 0.9, 1).multiplyScalar(lerp(0.12, 1.3, night) * (1 - w[I.over])); sky.stars.visible = night > 0.3 && clear > 0.05; sky.su.uAmt.value = smoothstep(night, 0.55, 1) * clear * (1 - 0.45 * mu);
    // ambient irradiance in the open: used for bounce light, distant hills and the body colour of the water
    const s = Math.max(0, lightD.y) * direct / Math.PI, a = 0.72; tmpC.copy(zenA).lerp(horA, 0.45); land.u.uAmb.value.copy(tmpC).multiplyScalar(0.95 * lerp(1, NOON.fill, noon)); land.u.uSunCol.value.copy(sun.color).multiplyScalar(direct); land.u.uLamps.value = night;
    sky.du.uGround.value.setRGB((tmpC.r + s * sun.color.r) * a * 0.36, (tmpC.g + s * sun.color.g) * a * 0.34, (tmpC.b + s * sun.color.b) * a * 0.31);
    { const B = (z, h) => (z + (h - z) * 0.45) * 3; water.u.uBody.value.setRGB(B(zen.r, hor.r) + s * 3.1 * sun.color.r, B(zen.g, hor.g) + s * 3.1 * sun.color.g, B(zen.b, hor.b) + s * 3.1 * sun.color.b); } /* the sea goes with the sky one sees */ water.u.uLightCol.value.copy(sun.color).multiplyScalar(direct);
    { const k = Math.PI * scene.environmentIntensity, g = s * 0.72 * k; const c = sun.color, l = c.r * 0.25 + c.g * 0.6 + c.b * 0.15, q = 0.4 * lateSun(); /* the eye takes part of the yellow off what sunlit walls and ground throw into the shade; brightness stays */ tmpB.setRGB(lerp(c.r, l, q), lerp(c.g, l, q), lerp(c.b, l, q)); amb.u.ujSunB.value.setRGB(g * tmpB.r * 0.36, g * tmpB.g * 0.34, g * tmpB.b * 0.31); amb.u.ujSkyB.value.copy(tmpC).multiplyScalar(k * 0.55); amb.u.ujSunC.value.copy(tmpB).multiplyScalar(fl > 0.001 ? 0 : direct * k / Math.PI); amb.u.ujGi.value.z = night * LAMP; amb.u.ujWetM.value = ctx.mods.post?.enabled ? Math.min(1, shared.uWet.value * 1.15) : 0; } water.u.uAmp.value = w[I.amp] * lerp(0.9, 1.12, gust * 0.5); water.u.uFoam.value = w[I.foam];
    hemi.color.copy(zenA); hemi.groundColor.copy(sky.du.uGround.value); const dusk = 1 + 1.05 * smoothstep(el, -11, -4) * (1 - smoothstep(el, 1, 12)) * (1 - 0.5 * cover); /* very low sun: whole streets lie in shade, and the sky alone has to carry them */ { const d = (1 - night) * smoothstep(el, -4, 8) * (1 - w[I.over]); amb.u.ujDay.value.set(lerp(1, 0.72, d), lerp(0.62, 0.12, d), 1.6 + (quality.ao ? .48 * d : 0), lerp(0.2, 0.4, d)); amb.u.ujWall.value = 0.6 * d; amb.u.ujFill.value = lerp(1, NOON.fill, noon); amb.u.ujLate.value.set(0.2 * 1.3 * smoothstep(el, 6, 13) * (1 - smoothstep(el, 15, 24)) * (1 - w[I.over]), direct * Math.max(0, lightD.y) * (sun.color.r * 0.3 + sun.color.g * 0.5 + sun.color.b * 0.2), 10 * smoothstep(el, 6, 14) * (1 - smoothstep(el, 32, 40)) * (1 - w[I.over])); /* nothing at 18:30, at noon as before */ amb.u.ujAmb.value.z += NOON.blue * noon; amb.u.ujDay.value.w += NOON.blue * noon; amb.u.ujShape.value.set(w[I.over] * (1 - night), 0.24 * d, 2.4 * (1 - night), 0.6 * w[I.over] * (1 - night)); amb.u.ujSkyB.value.multiplyScalar(1 - 0.85 * d); } hemi.intensity = (0.35 + 0.03 * night) * (1 - 0.3 * cover) * dusk + fl * 0.35; scene.environmentIntensity = lerp(1.02, 0.9, cover) * (1 - 0.45 * night) * dusk * (1 - 0.13 * lowSun()); land.u.uLift.value = dusk;
    if (nightA.b - nightC.b > 1e-5) { // the light that the darker sky no longer gives to road and walls through its picture, handed over without direction: unlit lanes stay as bright as they were, only mirrors turn darker
      const k = 0.867 * Math.PI * scene.environmentIntensity * (1 - w[I.over]) / Math.max(hemi.intensity, 1e-3), L = c => c.r * 0.25 + c.g * 0.6 + c.b * 0.15, l = L(hemi.color); hemi.color.r += (nightA.r - nightC.r) * k; hemi.color.g += (nightA.g - nightC.g) * k; hemi.color.b += (nightA.b - nightC.b) * k;
      const m = L(hemi.color) / Math.max(l, 1e-5); hemi.color.multiplyScalar(1 / m); hemi.groundColor.multiplyScalar(1 / m); hemi.intensity *= m; } // the wet road takes its colour from hemi.color: that keeps its brightness
    rain.u.uLight.value.copy(horA).multiplyScalar(1.45).addScalar(0.02 + 0.09 * night);
    // eye adaptation: open up at dusk and in bad weather, more inside tunnels
    api.exposure = (1 - 0.14 * eyeSun * lowSun() * (1 - night)) * lerp(expo(el, EXPO), expo(el, GREY), w[I.over]) * lerp(w[I.exp], 1.1, night) * lerp(1, 0.92, cover * (1 - night)) * lerp(clamp(Math.pow(eyeOpen, -lerp(0.65, NOON.eye, noon * smoothstep(eyeOpen, 0.3, 0.55))), 1, eyeCap), 1.08, night) * lerp(1, NOON.ex, noon); TOE.value = 0.17 * (1 - night) * (1 - w[I.over]) * (1 - smoothstep(eyeOpen, 0.2, 0.6)) + NOON.toe * noon; /* in a street without sun the foot of the curve is softer: kerbs stay readable */ renderer.toneMappingExposure = api.exposure;
  };
  const refresh = () => { atm.turb = w[I.turb]; atm.clear = 1 - w[I.over]; atm.begin(sunD); atm.step(99); lutD.copy(sunD); lighting(); sky.cloudsNow(); environmentMap(); };
  const wetSky = () => { sky.du.uWetK.value = 0.85 * smoothstep(shared.uWet.value, 0.1, 0.7); envAt = el; envW = blend; envT = 0; envWet = shared.uWet.value; }, environmentMap = () => { wetSky(); sky.envNow(scene); };
  /** the first refresh, in pieces */
  const first = async () => { atm.turb = w[I.turb]; atm.clear = 1 - w[I.over]; atm.begin(sunD); while (!atm.step(4)) await rest(ctx); lutD.copy(sunD); lighting(); wetSky(); await sky.first(scene); };

  const api = { rush,
    noon: NOON, time: 17, weather: 'vedro', sun, exposure: 1, wind: { x: 0, z: 0 }, group: root, csm, ambient: amb, local, drift, lamps, /** height of the slope that is drawn outside the map; null inside it and where there is none */ slopeAt: (x, z) => land.group.userData.heightAt?.(x, z) ?? null, /** main.js, once: after the last module, before the first picture */ prepare: async () => { for (const g of [water.prepare(), local.prepare(), amb.crowns(), amb.light.gather(), ...(lamps ? [lamps.prepare()] : []), csm.sort()]) await steps(ctx, g); }, get streetEnv() { return local.strength; }, get night() { return night; },
    /** the strike that glows right now: direction of its heart (w = how tightly the light keeps to it), k = brightness, 0 = none */ bolt: { dir: sky.u.uBolt.value, get k() { return sky.u.uFlash.value; } },
    /** hour 0..24 */
    setTime(h) { api.time = ((+h % 24) + 24) % 24; celestial(); dirty = true; },
    /** vedro oblačno kiša bura magla oluja, or clear overcast rain bura fog storm */
    setWeather(name, instant = false) {
      const n = weatherName(name), ch = n !== api.weather; api.weather = n; from.set(w); to = WEATHER[n]; blend = 0;
      if (instant) { blend = 1; w.set(to); shared.uRain.value = w[I.rain]; shared.uWet.value = w[I.rain] > 0 ? 1 : keepWet(); puddles.set(w[I.rain] > 0 ? 1 : keepPud()); dirty = true; }
      if (ch) ctx.events.emit('weather', { name: n });
    },
    /** least wetness of the ground 0..1, without rain (race data: `wet`); null = the weather decides again. Takes effect at once. */
    setWet(v) { wetMin = v === null || v === undefined ? null : clamp(+v || 0, 0, 1); if (wetMin === null && w[I.rain] < 0.05) puddles.set(keepPud()); /* a circuit has been left: its puddles go with it, or they lie on a dry road for minutes */ if (wetMin !== null) { shared.uWet.value = w[I.rain] > 0.05 ? Math.max(shared.uWet.value, wetMin) : keepWet(); puddles.set(w[I.rain] > 0.05 ? Math.max(puddles.level, keepPud()) : keepPud()); dirty = true; } },
    get wetness() { return shared.uWet.value; }, /** 0..1: how dry a roof keeps the road here */ dryAt: (x, z) => { const g = amb.gallery?.find(x, z); return g ? smoothstep(Math.min(g.s, 77 - g.s), 6, 11.5) * (1 - smoothstep(g.d, 1.8, 3.2)) : 0; }, puddles, /** 0..1: standing water at a place on the ground */ puddleAt: (x, z, surface) => puddles.at(x, z, surface),
    /** one lightning strike, optional distance in metres; emits 'lightning' now and 'thunder' when the sound arrives. Photosensitive epilepsy: never more than 3 flashes in any second. Strokes keep 0.42 s apart, a strike has 3 at most,
     *  and while one still glows a second one is only heard. With "reduce motion" there is no light at all, only thunder */
    flash(d = 550 + Math.random() ** 1.6 * 4600, az = Math.random() * 6.2831853) {
      thunderQ.push({ t: d / 340, d }); if (calm() || flashT < flashEnd) return; flashT = -1e-4; aim = 9; dist = d; boltD.copy(sky.strike(az, d)); const n = 1 + (Math.random() < 0.7) + (Math.random() < 0.3); strokes = [[0, 0.75 + 0.25 * Math.random()]]; for (let i = 1, t = 0; i < n; i++) strokes.push([t += 0.42 + 0.25 * Math.random(), 0.35 + 0.65 * Math.random()]); flashEnd = strokes.at(-1)[0] + 0.75;
      ctx.events.emit('lightning', { distance: d, azimuth: az });
    },
    update(step, dt) {
      let force = false; if (eyeWas.distanceToSquared(camera.position) > 900) dirtyEye = true; if (dirty) { dirtyEye = true; dirty = false; force = true; celestial(); refresh(); } // at most one full rebuild per frame, however often a slider calls setTime
      if (step > 0) {
        clock += step;
        if (!ctx.settings.freezeTime && !ctx.state.showcase) { api.time += step / (ctx.mods.game?.mission ? 120 : 360); /* seconds for an hour: six minutes in free driving, two in jobs, school and trials as they were balanced */ if (api.time >= 24) api.time -= 24; }
        if (blend < 1) { blend = Math.min(1, blend + step / BLEND); const k = blend * blend * (3 - 2 * blend); for (let i = 0; i < w.length; i++) w[i] = i === I.vis ? Math.exp(lerp(Math.log(from[i]), Math.log(to[i]), k)) : lerp(from[i], to[i], k); }
        shared.uRain.value = w[I.rain]; const wet = shared.uWet.value; { const air = 0.4 + Math.max(0, sunD.y) * 0.8 + w[I.wind] * 0.06, k = keepWet(), elapsed = ctx.state.showcase ? 0 : step; shared.uWet.value = w[I.rain] > 0.05 ? clamp(wet + w[I.rain] / 22 * elapsed, 0, 1) : wet < k ? Math.min(k, wet + elapsed / 20) : Math.max(k, wet - air / 190 * elapsed); puddles.update(elapsed, w[I.rain], keepPud(), air); }
        gust = 1 + 0.35 * Math.sin(clock * 0.7) * Math.sin(clock * 0.23 + 1.3) + 0.2 * Math.sin(clock * 2.1 + 0.6) * Math.sin(clock * 0.41); const v = w[I.wind] * gust, l = Math.hypot(w[I.wx], w[I.wz]) || 1; api.wind.x = w[I.wx] / l * v; api.wind.z = w[I.wz] / l * v;
        shared.uBreeze.value = Math.min(1, .10 + Math.abs(v) / 17);
        const off = sky.cu.uWindOff.value; off.x -= w[I.wx] * (4 + w[I.wind]) * step; off.y -= w[I.wz] * (4 + w[I.wind]) * step;
        if (api.weather === 'oluja' && blend > 0.6 && (nextBolt -= step) < 0) { nextBolt = 4 + Math.random() * 13; api.flash(); }
      }
      for (let i = thunderQ.length - 1; i >= 0; i--) if ((thunderQ[i].t -= dt) < 0) ctx.events.emit('thunder', { distance: thunderQ.splice(i, 1)[0].d });
      if (aim > 0) { flashT = -1e-4; if (--aim < 8 && !csm.stale) aim = 0; } else flashT += dt; /* the bolt waits a few frames until the shadow boxes look its way */ const near = clamp(1.5 - dist / 4500, 0.35, 1.3); let fk = 0; if (flashT < flashEnd) { if (calm()) { flashT = 9; aim = 0; } else { for (const [t, a] of strokes) if (flashT >= t) fk = Math.max(fk, a * (Math.exp(-(flashT - t) * 22) + 0.16 * Math.exp(-(flashT - t) * 5))); fk *= 1 - smoothstep(flashT, flashEnd - 0.25, flashEnd); } }
      sky.u.uFlash.value = fk > 0.002 ? near / Math.max(0.8, api.exposure) * fk * 1.5 : 0; sky.bolt.visible = fk > 0.02; sky.bolt.material.uniforms.uA.value = Math.min(1, fk * 1.3); sky.bolt.material.uniforms.uTwig.value = Math.exp(-flashT * 9);
      // under a roof of rock? (tunnels): less sky light, no rain
      if (probe-- <= 0) { probe = 7; { const g = amb.gallery?.find(camera.position.x, camera.position.z); api._gallery = !!g && camera.position.y < g.y + 5; } ctx.ground.sample(camera.position.x, camera.position.z, camera.position.y - 0.4, smp); api._tunnel = !!(smp.deck && ctx.city.edges[smp.edge]?.tunnel && camera.position.y < ctx.ground.heightAt(camera.position.x, camera.position.z) + 0.5); { const R = ctx.ground.region, p = camera.position, b = R?.outside(p.x, p.z) ? R.road.bore?.(p.x, p.z, 0.6) : null; if (b && p.y > b.y - 1 && p.y < b.y + b.ceil && R.base(p.x, p.z) > b.y + 4) api._tunnel = true; } }
      { const o = amb.openAt(camera.position.x, camera.position.z), g = camera.position.y - ctx.ground.heightAt(camera.position.x, camera.position.z), t = api._gallery ? 0.36 : eyeWant(o, g); { eyeOpen += (t - eyeOpen) * (dirtyEye ? 1 : Math.min(1, dt * 0.6)); eyeCap += (lerp(lerp(2.5, 1.9, smoothstep(o, 0.56, 0.62)), 1.75, api._gallery ? 0 : lateSun()) - eyeCap) * (dirtyEye ? 1 : Math.min(1, dt * 0.4)); /* a wide street shows its sunlit walls: the eye opens less than in a lane */ { const f = camera.getWorldDirection(axisF), l = Math.hypot(lightD.x, lightD.z) || 1, h = Math.hypot(f.x, f.z) || 1; /* from above, towards a low sun: the eye closes a little */ api.above = smoothstep(g, 12, 40); eyeSun += (smoothstep((f.x * lightD.x + f.z * lightD.z) / (l * h), 0.3, 0.95) * api.above - eyeSun) * (dirtyEye ? 1 : Math.min(1, dt * 0.6)); } } dirtyEye = false; } // eyes open up in narrow streets
      cover += ((api._gallery ? 0.6 : api._tunnel ? 1 : 0) - cover) * Math.min(1, dt * 3);
      celestial(); if (atm.row >= 40 && lutD.dot(sunD) < 0.999997) { lutD.copy(sunD); atm.turb = w[I.turb]; atm.clear = 1 - w[I.over]; atm.begin(sunD); } atm.step(3); lighting();
      if (step > 0) sky.cloudStep(); envT += dt; if (envT > 0.8 && (Math.abs(el - envAt) > (Math.abs(el) < 9 ? 0.7 : 1.8) || Math.abs(blend - envW) > 0.12 || Math.abs(shared.uWet.value - envWet) > 0.2)) environmentMap();
      // shadow boxes ahead of the camera; they grow in steps when the camera is high above the city
      camera.updateMatrixWorld(); rush?.update(dt); const e = camera.matrixWorld.elements, gy = ctx.ground.heightAt(camera.position.x, camera.position.z), hi = camera.position.y - gy;
      fwd.set(-e[8], 0, -e[10]); const fl = Math.hypot(fwd.x, fwd.z), down = clamp(-e[9] / Math.max(fl, 0.05), -0.2, 6); if (fl > 0.001) fwd.divideScalar(fl);
      { const n = renderer.info.render.frame; water.mirror(camera.position.y < 40 && camera.position.y > 0.3 && !api._tunnel && w[I.vis] > 1000, aim > 0 || flashT < 0.3); ctx.heavy ??= { frame: 0, mirror: -1 }; ctx.heavy.frame++; if (renderer.info.render.frame !== n) ctx.heavy.mirror = ctx.heavy.frame; } // big extra passes take turns: water mirror or far shadow box, never both
      if (csm.ready) local.update(camera.position, hi, cover, force || !local.strength);
      csm.update(camera.position, fwd, hi, gy, down, force || turned || eyeWas.distanceToSquared(camera.position) > 900, ctx.heavy.mirror === ctx.heavy.frame); eyeWas.copy(camera.position); turned = false; amb.update(skyD, force); if (amb.light.ready && ctx.mods.props && !lampsTaken) { takeLamps(ctx); lampsTaken = true; } lamps?.update(force);
      sky.su.uPx.value = renderer.getPixelRatio() * clamp(renderer.domElement.height / 900, 0.8, 1.6); water.far.visible = w[I.vis] > quality.far * 0.4; rain.update(dt, api.wind, cover > 0.5); drift?.update(step, api.wind, cover > 0.5);
    } };
  await amb.draw(); celestial(); await first(); return api;
}
