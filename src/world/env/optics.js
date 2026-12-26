// Meter the visible part of the solar disc once per frame on the GPU. Sampling
// the HDR image as well as depth lets the cloud layer attenuate the flare too.
import * as THREE from 'three';
import { Effect, EffectAttribute, BlendFunction } from 'postprocessing';

const meter = /* glsl */`
  uniform highp sampler2D zScene;
  uniform sampler2D hdr;
  uniform vec4 disc;
  void main() {
    float visible = 0.0;
    for (int i = 0; i < 48; ++i) {
      float t = float(i) + 0.5, a = t * 2.39996323;
      vec2 uv = disc.xy + disc.zw * vec2(cos(a), sin(a)) * sqrt(t / 48.0);
      float light = textureLod(hdr, uv, 0.0).r;
      visible += step(0.999999, textureLod(zScene, uv, 0.0).r) * smoothstep(1.6, 9.0, light);
    }
    gl_FragColor = vec4(visible / 48.0);
  }`;

const lens = /* glsl */`
  uniform vec4 disc;
  uniform vec3 tint;
  uniform float power;
  uniform sampler2D visibility;

  float iris(vec2 p, float radius) {
    vec2 k = abs(p);
    float d = max(max(k.x, k.y), dot(k, vec2(0.707107))) / radius;
    return (0.32 + d*d) * (1.0 - smoothstep(0.74, 1.08, d));
  }
  void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
    outputColor = inputColor;
    if (power <= 0.0) return;
    float amount = power * textureLod(visibility, vec2(0.5), 0.0).r;
    if (amount < 0.001) return;
    vec2 axis = (disc.xy - 0.5) * vec2(aspect, 1.0);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    vec2 s = p - axis;
    float r = length(s);
    // Soft veiling glare and six rays of diffraction, tapering to a fine line.
    float ray = min(abs(s.y), abs(abs(s.x)*0.8660254 - abs(s.y)*0.5));
    float star = exp(-ray * 320.0 - r * 18.0);
    float glint = exp(-abs(s.y)*195.0 - abs(s.x)*6.5);
    vec3 flare = tint * (1.85 * star + 0.33 * glint + 0.95 * exp(-r*22.0) + 0.041 * exp(-r*4.8));
    // Internal reflections fall on the optical axis, opposite the light.
    flare += vec3(0.004, 0.007, 0.006) * iris(p + axis*0.68, 0.065);
    flare += vec3(0.009, 0.003, 0.0013) * iris(p + axis*1.13, 0.125);
    flare += vec3(0.034, 0.019, 0.006) * iris(p - axis*0.38, 0.021);
    outputColor.rgb += amount * flare;
  }`;

export class SunOptics extends Effect {
  constructor(ctx) {
    const disc = new THREE.Uniform(new THREE.Vector4());
    const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    super('SunOptics', lens, {
      attributes: EffectAttribute.DEPTH, blendFunction: BlendFunction.SRC,
      uniforms: new Map([['disc', disc], ['tint', new THREE.Uniform(new THREE.Color())],
        ['power', new THREE.Uniform(0)], ['visibility', new THREE.Uniform(target.texture)]])
    });
    this.ctx = ctx;
    this.target = target;
    this.direction = new THREE.Vector3();
    this.eye = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { disc, zScene: { value: null }, hdr: { value: null } },
      depthWrite: false, depthTest: false, toneMapped: false,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: meter
    }));
    this.quad.frustumCulled = false;
  }
  setDepthTexture(t) { this.quad.material.uniforms.zScene.value = t; }
  update(renderer, input) {
    const { camera, mods, settings } = this.ctx, env = mods.environment;
    const power = this.uniforms.get('power'), sun = env.sun;
    power.value = 0;
    if (env.night > 0.1 || sun.intensity < 0.2 || settings.reduceFlashing || settings.reducedMotion) return;
    const dir = this.direction.copy(sun.position).transformDirection(camera.matrixWorldInverse);
    if (dir.z > -0.15) return;
    const m = camera.projectionMatrix.elements, scale = -0.5 / dir.z;
    const x = 0.5 + dir.x * scale * m[0] - 0.5*m[8], y = 0.5 + dir.y * scale * m[5] - 0.5*m[9];
    const edge = Math.min(x, y, 1-x, 1-y);
    if (edge <= 0) return;
    this.uniforms.get('disc').value.set(x, y, 0.005*m[0]*scale, 0.005*m[5]*scale);
    this.uniforms.get('tint').value.copy(sun.color);
    power.value = THREE.MathUtils.smoothstep(edge, 0, 0.065) * (1 - 0.65 * THREE.MathUtils.smoothstep(sun.position.y, 0.1, 0.6));
    const was = renderer.getRenderTarget();
    this.quad.material.uniforms.hdr.value = input.texture;
    renderer.setRenderTarget(this.target);
    renderer.render(this.quad, this.eye);
    renderer.setRenderTarget(was);
  }
  dispose() {
    this.quad.geometry.dispose();
    this.quad.material.dispose();
    this.target.dispose();
  }
}

// Focus on the car when stationary. Open up the depth of field before the
// first corner. Reject near samples to keep sharp silhouettes at depth edges.
export class Focus extends Effect {
  constructor() {
    super('Focus', /* glsl */`
      uniform float aperture;
      uniform float focusDistance;
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        outputColor = inputColor;
        float z = -getViewZ(depth);
        float radius = aperture * max(0.0, 1.0 - focusDistance / z);
        if (radius * resolution.y < 0.45) return;
        vec2 span = vec2(radius / aspect, radius);
        vec3 sum = inputColor.rgb;
        float weight = 1.0;
        for (int i = 0; i < 21; ++i) {
          float n = float(i) + 0.5;
          vec2 offset = vec2(cos(2.39996323*n), sin(2.39996323*n)) * sqrt(n / 21.0);
          vec2 q = uv + offset * span;
          float sampleZ = -getViewZ(textureLod(depthBuffer, q, 0.0).r);
          vec3 c = textureLod(inputBuffer, q, 0.0).rgb;
          float w = smoothstep(focusDistance - 0.4, focusDistance + 1.2, sampleZ);
          w *= 1.0 + min(1.0, max(c.r, max(c.g,c.b))) * 0.55;
          sum += c*w;
          weight += w;
        }
        outputColor.rgb = sum / weight;
      }`, { attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC,
        uniforms: new Map([['aperture', new THREE.Uniform(0)], ['focusDistance', new THREE.Uniform(8)]]) });
  }
  feed(ctx, mode, speed) {
    const opening = ctx.state.showcase ?? 0;
    const slow = mode === 'chase' && !ctx.arcade?.active && !ctx.settings.reducedMotion
      ? 1 - THREE.MathUtils.smoothstep(Math.abs(speed), 0.5, 10) : 0;
    const daylight = ctx.params.get('showcase') === 'day';
    const aperture = THREE.MathUtils.lerp(0.00135 * slow, daylight ? 0 : 0.0040, opening);
    this.uniforms.get('aperture').value = aperture;
    this.uniforms.get('focusDistance').value = 11 - 3 * opening;
    return aperture > 0.0004;
  }
}
