// True planar mirrors for the driver's eye: the interior mirror owns one target, the two door mirrors share another.
// Budget: at most one mirror is drawn per frame and only on every second frame; the visible mirror that waited longest goes next,
// and mirrors outside the driver's view are skipped. Mirror cameras see layer 7 only: large shapes of the world, picked once by name,
// and of the car just those triangles which that mirror can show.
import * as THREE from 'three';
export const MIRROR_LAYER = 7, MIRROR_FAR = 250;
const STREETS = new Set(['asphalt', 'soft', 'paving', 'concrete', 'wall', 'rock', 'stone', 'tunnel', 'decal']);   // no kerbs, markings, metal, fences
const PROPS = /^props:(oak|palm|lime|plane|impostors|lamp|lightpools)/;                                    // trees, lamp posts and their light; no grass or street furniture
/** what a mirror shows of the world: `path` = names from the module's group down to the mesh */
const WORLD = { environment: p => !/predgra|kiša/.test(p), streets: p => STREETS.has(/streets:(\w+)/.exec(p)?.[1]), landmarks: p => !p.includes(':detail'), buildings: p => /(facade|roof):/.test(p), props: (p, o) => PROPS.test(o.name) };
export function buildMirrors(ctx, M, cabin) {
  const size = +(ctx.params?.get?.('mirror') ?? ctx.quality.mirror) | 0, group = new THREE.Group(), { renderer, scene } = ctx, on = size > 0;
  const RTo = { type: THREE.HalfFloatType, samples: 0, depthBuffer: true }, rtI = on ? new THREE.WebGLRenderTarget(size * 2, Math.round(size * 0.5), RTo) : null, rtD = on ? new THREE.WebGLRenderTarget(size, Math.round(size * 0.34), RTo) : null;
  // rounded glass outlines (half width, half height, exponent)
  const shape = (w, h, n) => { const s = new THREE.Shape(), P = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), k = (Math.abs(c) ** n + Math.abs(q) ** n) ** (-1 / n); P.push(new THREE.Vector2(c * k * w, q * k * h)); } s.setFromPoints(P); return new THREE.ShapeGeometry(s); };
  const env = M.mirror ?? new THREE.MeshStandardMaterial({ color: 0xaeb4ba, metalness: 1, roughness: 0.03 }), list = [];
  const add = (matrix, w, h, n, rt, vp, wide) => {
    const g = shape(w, h, n), P = g.attributes.position, uv = g.attributes.uv; // seen from the front the picture is mirrored: u runs along n x v
    for (let i = 0; i < P.count; i++) uv.setXY(i, (vp[0] + vp[2] * (0.5 - P.getX(i) / (2 * w) * 1)), vp[1] + vp[3] * (0.5 + P.getY(i) / (2 * h)));
    M.few?.fit(g, env); const m = new THREE.Mesh(g, on ? new THREE.MeshBasicMaterial({ map: rt.texture, color: wide > 1.4 ? 0xc9d2da : 0xd6dade }) : env); m.matrixAutoUpdate = false; m.matrix.copy(matrix); group.add(m); const out = on && list.length ? new THREE.Mesh(g, env) : null; if (out) { out.matrixAutoUpdate = false; out.matrix.copy(matrix); out.visible = false; group.add(out); } const cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = false; cam.layers.set(MIRROR_LAYER); list.push({ m, out, w, h, rt, vp, wide, cam, ready: false, last: -1, own: [], ball: new THREE.Sphere(new THREE.Vector3().setFromMatrixPosition(matrix), w + 0.03) }); return m;
  };
  const up = new THREE.Vector3(0, 1, 0), eye = cabin.eye, O = new THREE.Vector3();
  const facing = (p, target) => { const n = eye.clone().sub(p).normalize().add(target.clone().sub(p).normalize()).normalize(); return new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(n, O.set(0, 0, 0), up)), new THREE.Vector3(1, 1, 1)); };
  add(cabin.mirrorMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0032)), cabin.mirrorSize[0], cabin.mirrorSize[1], 5, rtI, [0, 0, 1, 1], 1.3);   // slightly convex: the rear window frame stays in the picture
  for (const s of [-1, 1]) add(facing(new THREE.Vector3(s * 0.943, 1.011, -0.592), new THREE.Vector3(s * 1.5, 0.97, 9)), 0.0835, 0.0525, 3.6, rtD, s < 0 ? [0, 0, 0.5, 1] : [0.5, 0, 0.5, 1], 1.45);
  /** copy of a car mesh with only the triangles mirror `i` can show; vertex buffers are shared, so dents and scratches appear in it too */
  function own(i, mesh, material = mesh.material) {
    if (!on) return; const q = list[i], M = q.m.matrix, c = new THREE.Vector3().setFromMatrixPosition(M), u = new THREE.Vector3().setFromMatrixColumn(M, 1), n = new THREE.Vector3().setFromMatrixColumn(M, 2), r = new THREE.Vector3().crossVectors(n, u);
    const e = eye.clone().sub(c); e.addScaledVector(n, -2 * e.dot(n)); const ed = -e.dot(n), ex = e.dot(r), ey = e.dot(u), W = q.w * q.wide * 1.5, H = q.h * q.wide * 1.9;   // margin for head movement
    const g = mesh.geometry, P = g.attributes.position.array, I = g.userData.lite ?? g.index.array, keep = [], V = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let t = 0; t < I.length; t += 3) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, front = true;
      for (let k = 0; k < 3; k++) { const v = V[k].fromArray(P, I[t + k] * 3).sub(c), d = v.dot(n); if (d < 0.01) { front = false; break; } const s = ed / (ed + d), x = ex + (v.dot(r) - ex) * s, y = ey + (v.dot(u) - ey) * s; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (!front || x0 > W || x1 < -W || y0 > H || y1 < -H) continue;
      a.subVectors(V[1], V[0]); b.subVectors(V[2], V[0]); a.cross(b).normalize(); b.subVectors(e, V[0]).normalize(); if (a.dot(b) < -0.08) continue;
      keep.push(I[t], I[t + 1], I[t + 2]);
    }
    if (!keep.length) return; const f = new THREE.BufferGeometry(); for (const k in g.attributes) f.setAttribute(k, g.attributes[k]); f.setIndex(new THREE.BufferAttribute(new I.constructor(keep), 1)); f.boundingSphere = g.boundingSphere;
    const o = new THREE.Mesh(f, material); o.name = `zrcalo:${mesh.name}`; o.receiveShadow = mesh.receiveShadow; o.frustumCulled = false; o.visible = false; o.layers.set(MIRROR_LAYER); mesh.parent.add(o); q.own.push(o);
  }
  /** once, on the first mirror frame, when every module has built its meshes. All lights join too, so the shaders are the ones already compiled. */
  let picked = false; function pick() {
    picked = true; scene.traverse(o => { if (o.isLight) o.layers.enable(MIRROR_LAYER); });
    const walk = (o, path, test) => { const p = o.name ? `${path}/${o.name}` : path; if ((o.isMesh || o.isPoints) && test(p, o)) o.layers.enable(MIRROR_LAYER); for (const c of o.children) walk(c, p, test); };
    for (const n in WORLD) { const g = ctx.mods[n]?.group ?? scene.getObjectByName(n); if (g) walk(g, '', WORLD[n]); }
  }
  const E = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), U = new THREE.Vector3(), R = new THREE.Vector3(), W = new THREE.Matrix4(), T = new THREE.Vector3(), PV = new THREE.Matrix4(), view = new THREE.Frustum(), info = { calls: 0, tris: 0, mirror: -1 }; let tick = 0;
  function render(i, eyeW) {
    const q = list[i], cam = q.cam; q.m.updateWorldMatrix(true, false); W.copy(q.m.matrixWorld); C.setFromMatrixPosition(W); U.setFromMatrixColumn(W, 1).normalize(); N.setFromMatrixColumn(W, 2).normalize();
    E.copy(eyeW).sub(C); const d = E.dot(N); if (d < 0.02) return; E.addScaledVector(N, -2 * d); // mirrored eye, behind the glass
    R.crossVectors(N, U); const x = E.dot(R), y = E.dot(U), k = q.wide, l = (-x) - q.w * k, r = (-x) + q.w * k, b = (-y) - q.h * k, t = (-y) + q.h * k, far = Math.min(MIRROR_FAR, ctx.quality.far);
    cam.near = d; cam.far = far; cam.projectionMatrix.makePerspective(l, r, t, b, d, cam.far, cam.coordinateSystem, cam.reversedDepth); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    T.copy(N).negate(); W.makeBasis(R, U, T); W.setPosition(E.add(C)); cam.matrix.copy(W); cam.matrixWorld.copy(W); cam.matrixWorldInverse.copy(W).invert(); cam.matrixWorldNeedsUpdate = false;
    const rt = q.rt, v = q.vp; rt.viewport.set(v[0] * rt.width, v[1] * rt.height, v[2] * rt.width, v[3] * rt.height); rt.scissor.copy(rt.viewport); rt.scissorTest = true;
    const old = renderer.getRenderTarget(), sm = renderer.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate, ac = renderer.autoClear, R0 = renderer.info.render, c0 = R0.calls, t0 = R0.triangles; sm.autoUpdate = sm.needsUpdate = false; renderer.autoClear = true; for (let k = 0; k < q.own.length; k++) q.own[k].visible = true; renderer.setRenderTarget(rt); renderer.render(scene, cam); for (let k = 0; k < q.own.length; k++) q.own[k].visible = false; renderer.setRenderTarget(old); sm.autoUpdate = au; sm.needsUpdate = nu; renderer.autoClear = ac;
    q.ready = true; q.last = tick; info.calls = R0.calls - c0; info.tris = R0.triangles - t0; info.mirror = i;
  }
  return { group, on, list, own, info,
    /** the pictures are drawn for the driver's eye only: seen from outside the door mirrors show the street around the car like its other glossy parts */ outside(yes) { for (const q of list) if (q.out) { q.out.visible = yes; q.m.visible = !yes; } },
    /** once per frame, before anything else */ idle() { info.calls = info.tris = 0; info.mirror = -1; },
    /** in the cockpit view. eyeW: the driver's eye in the world; camCar: the view camera in car space, camera: the view camera */
    update(eyeW, camCar, camera) {
      if (!on) return; tick++; PV.copy(camCar).invert().premultiply(camera.projectionMatrix); view.setFromProjectionMatrix(PV, camera.coordinateSystem, camera.reversedDepth);
      let best = -1; for (let i = 0; i < 3; i++) if (view.intersectsSphere(list[i].ball) && (best < 0 || list[i].last < list[best].last)) best = i;
      if (best < 0 || (tick & 1 && list[best].ready)) return; if (!picked) pick(); render(best, eyeW);
    } };
}
