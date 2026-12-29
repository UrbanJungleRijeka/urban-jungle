// Shader programs and GPU uploads, without waiting. A cold start compiles about 180 programs: one after another that is 40 s, side by side on all cores about 10 s.
//  * add(): programs of everything new in the scene start to compile at once, while the other modules still load. What is hidden now (night, rain, far detail, race dressing) comes after what is seen.
//  * gate: an object whose program is not ready is left out of the picture for a few frames. A frame never waits for the compiler, so nothing that turns up later can cause a hitch.
//  * upload(): every mesh is drawn once into a 4 x 4 picture, a few per frame, so its buffers and textures are on the card before it comes into view.
// Reaches into three 0.187 (pinned): renderer.info.programs is the live list of the program cache, and everything is drawn through renderer.renderBufferDirect.
import * as THREE from 'three';
const WAIT = Symbol('program not ready'), LAY = 30, WEATHER = /kiša|kapi|vodena prašina|zvijezde|munja|odsjaj lampi/; // things that only rain or the dark bring

const CITY = /^(streets|buildings|landmarks|props)$/;
export class Warm {
  /** spots: spot lights that will join later (the number of lights is part of every program) */
  constructor(ctx, spots = 0) {
    const { renderer, scene, camera, quality } = ctx; Object.assign(this, { ctx, dry: false, holes: new Set(), lost: null, slow: new Set(), renderer, scene, camera, queue: [], aside: [], bulk: [], known: new WeakSet(), sum0: 0, later: [], seen: new Set(), fly: new Set(), objs: null, tick: 0, fences: 0, skipped: 0, on: true, post: false, born: 0, done: 0, miss: new Set(), fresh: 0, mark: null, calm: false, touch: 3 });
    this.target = new THREE.WebGLRenderTarget(4, 4, quality.finish ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } /* as post_lite.js draws the city */ : { type: THREE.HalfFloatType }); this.screen = !quality.post && !quality.finish; this.stand = Array.from({ length: spots }, () => new THREE.SpotLight(0xffffff, 0)); if (spots) scene.add(...this.stand);
    const W = this, list = renderer.info.programs, push = list.push, draw = renderer.renderBufferDirect;
    list.push = function (...ps) { for (const p of ps) W._own(p); return push.apply(this, ps); };
    renderer.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) { // sc: the city itself, or null for its shadows. W.post: the picture chain, drawn again in every frame. All else (light maps, sky, filters) may be drawn only once: never left out, it waits for its program
      if (!W.on || !(sc === scene || sc === null || W.post)) { const t = W.dry ? performance.now() : 0; draw.call(this, cam, sc, geo, mat, obj, grp); geo.ujDrawn = true; if (t && performance.now() - t > 50) W._slow(mat, performance.now() - t); return; }
      // what is drawn first into depth and then in colour (plants) goes together: alone the depth leaves a white hole. Remembered per camera, because a mirror can need a program of its own
      const over = sc === scene && mat.colorWrite === false && geo.ujOver; if (over && !(over.ujCams?.get(cam) ?? renderer.properties.get(over).currentProgram?.ujOk)) { W.skipped++; return; }
      const equal = sc === scene && mat.depthFunc === THREE.EqualDepth ? mat.ujCams ??= new WeakMap() : null; W.gating = true; try { draw.call(this, cam, sc, geo, mat, obj, grp); equal?.set(cam, true); geo.ujDrawn = true; /* all its buffers are on the card: core/lean.js */ } catch (e) { if (e !== WAIT) throw e; equal?.set(cam, false); W.skipped++; if (sc === null) W.holes.add(W.lost); } finally { W.gating = false; }
    };
  }
  _own(p) { // three asks a new program for its uniforms at the first draw, and that waits for the compiler
    const u = p.getUniforms, kill = p.destroy; p.destroy = () => { this._drop(p); const go = () => p.isReady() ? kill.call(p) : setTimeout(go, 100); go(); }; /* deleted in the middle of its compilation it would leave a GL error behind */ this.born++; this.fly.add(p); this.fresh++; p.getUniforms = () => { if (this.gating && !p.ujOk && p.program && p.usedTimes) { this.miss.add(this.lost = p); throw WAIT; } p.ujOk = true; this._drop(p); p.getUniforms = u; return p.getUniforms(); };
  }
  _slow(m, ms) { if (this.slow.has(m)) return; this.slow.add(m); console.warn(`[warm] a picture that is drawn once held up the start for ${Math.round(ms)} ms: ${m.name || (m.fragmentShader ?? m.type).replace(/\s+/g, ' ').slice(0, 90)}. Ask ctx.warm.can() before drawing it`); }
  _drop(p) { if (p.ujFence) { this.renderer.getContext().deleteSync(p.ujFence); p.ujFence = null; this.fences--; } }
  /** Every question to the graphics process ("is it compiled?", "which uniforms?") waits until it has worked off everything sent before: up to 3 s after big uploads. A fence can be asked for nothing. So a fence marks what has been sent, and questions are only asked when it has come through and no new programs were started since (calm) */
  _calm() { const m = this.mark; this.calm = false; if (m) { if (!this._through(m)) return; this.renderer.getContext().deleteSync(m); this.calm = !this.fresh; } this.mark = this._fence(); if (!this.mark) this.calm = true; this.fresh = 0; }
  _fence() { const gl = this.renderer.getContext(), s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return s; }
  _through(s) { const gl = this.renderer.getContext(); return gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.SIGNALED; }
  _take(p) { if (!p.ujOk && p.program && p.usedTimes) { p.getUniforms(); p.getAttributes(); } p.ujOk = true; this._drop(p); this.fly.delete(p); this.done++; }
  /** One step for every program under way: compiled? -> touched -> taken over. Compiled is not enough: the driver translates a program once more when it is first touched, up to a second for a big one, and whoever uses it then waits for that.
   *  So it is touched here with a fence behind it, a few at a time: the browser needs the same process for its own picture. */
  poll() {
    this.tick++; this._calm(); let n = 32; const end = performance.now() + 10; if (this.queue.length && this.tick % 2 === 0) while (this.queue.length && performance.now() < end) this._compile(this.queue.splice(0, 2));
    for (const p of this.fly) { if (performance.now() > end) break; if (p.ujOk || !p.program || p.usedTimes === 0) this._take(p); else if (this.calm && n > 0) { if (!p.ujFence) { if (!p.ujIn) { p.ujIn = p.isReady(); n--; } } else if (this._through(p.ujFence)) { this._take(p); n--; } } }
    for (const p of this.fly) { if (this.fences >= this.touch) break; if (!p.ujIn || p.ujFence) continue; this.renderer.state.useProgram(p.program); p.ujFence = this._fence(); if (p.ujFence) this.fences++; else this._take(p); } // questions first: a touch is work again
    if (this.holes.size) { for (const p of this.holes) if (!p.program || p.ujOk) this.holes.delete(p); if (!this.holes.size) for (const b of this.ctx.mods.environment?.csm?.box ?? []) if (b.i) b.age = 1e9; } // far shadow boxes are kept for up to 480 frames: those drawn without a caster come up again, one per frame
    return this.fly.size;
  }
  /** for pictures that are drawn once and whole (light maps): can this scene be drawn now without waiting for its programs? Starts them if need be, so ask again in the next frame. Always yes on test pages */
  can(scene, camera, target = this.target) {
    if (!this.on) return true; const r = this.renderer, P = r.properties, L = []; scene.traverse(o => { for (const m of [o.material].flat()) if (m) L.push(m); }); const wait = () => L.some(m => { const p = P.get(m).currentProgram; return !p || !p.ujOk; }); if (!wait()) return true;
    if (L.some(m => !P.get(m).currentProgram)) { const t = r.getRenderTarget(); r.setRenderTarget(target); try { r.compile(scene, camera); } catch (e) { console.warn('[warm]', e); return true; } finally { r.setRenderTarget(t); } } const no = wait(); if (no && this.dry) for (const m of L) { const p = P.get(m).currentProgram; if (p && !p.ujOk) this.miss.add(p); } /* the first picture waits for it */ return !no;
  }
  /** has everything arrived that the last picture had to leave out? */
  arrived() { for (const p of this.miss) if (!p.program || p.ujOk) this.miss.delete(p); return !this.miss.size; }
  /** how many programs of the city itself (houses, streets, landmarks, trees and street furniture) are still missing within `far` metres, in front of the camera or not. A race may start without its smoke, never without a house */
  holey(far = 600) {
    const P = this.renderer.properties, C = this.camera.position, out = new Set(), at = new THREE.Vector3(), near = o => { const b = o.boundingSphere ?? o.geometry?.boundingSphere; return !o.frustumCulled || !(b?.radius > 0) || at.copy(b.center).applyMatrix4(o.matrixWorld).distanceTo(C) - b.radius * o.matrixWorld.getMaxScaleOnAxis() < far; };
    const walk = o => { if (!o.visible && !o.material?.defines?.UJ_LEAF) return; /* plants are hidden only until the car comes near */ if (o.isMesh && o.material && near(o)) for (const m of [o.material].flat()) for (const p of P.get(m).programs?.values() ?? []) if (p.program && !p.ujOk && p.usedTimes) out.add(p); for (const c of o.children) walk(c); };
    for (const g of this.scene.children) if (/^(buildings|streets|landmarks|props)\b/.test(g.name)) walk(g); return out.size;
  }
  /** start compiling whatever is new below root; hidden things are put aside for later() */
  add(root = this.scene) {
    const now = [], S = this.seen, walk = (o, vis) => { vis = vis && o.visible; if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (!m) continue; if (m.depthFunc === THREE.EqualDepth && o.geometry) o.geometry.ujOver = m; /* see renderBufferDirect */ const a = o.geometry?.attributes, k = `${m.uuid}${o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0}${m.vertexColors && a?.color?.itemSize === 4 ? 1 : 0}${a?.tangent ? 1 : 0}`; if (!S.has(k)) { S.add(k); (vis ? now : this._weather(o) ? this.aside : this.later).push(o); } } for (const c of o.children) walk(c, vis); };
    walk(root, true); if (this.ctx.slice?.on) this.queue.push(...now); else this._compile(now); // behind an open menu: a few per step, in poll()
  }
  /** phones: hidden now and only there in rain or in the dark. Its program is not made in advance */
  _weather(o) { return !!this.ctx.quality.phone && WEATHER.test(o.name + [o.material].flat().map(m => m?.name).join()); }
  _compile(list) {
    if (!list.length) return; if (this.ctx.quality.phone) for (const o of list) for (const m of [o.material].flat()) if (m?.transparent && m.side === THREE.DoubleSide && !(m.isMeshStandardMaterial && m.premultipliedAlpha)) m.forceSinglePass = true; /* phones: signs and other thin sheets in one pass. In two it is two programs and twice the drawing. Not the panes of the car (premultiplied): both their walls tint, in one pass they turn almost clear */
    const r = this.renderer, t = r.getRenderTarget(); r.setRenderTarget(this.screen ? null : this.target);
    try { r.compile({ traverse: f => list.forEach(f), traverseVisible() {} }, this.camera, this.scene); } catch (e) { console.warn('[warm]', e); } finally { r.setRenderTarget(t); } // three only walks through what it is given
  }
  /** hidden things that the next drive is likely to show start right after what is on the screen: the car as seen from its own camera, the dressing, houses and street furniture; rain, stars and lamp light only when its weather and hour ask for them */
  next({ time = 12, weather = '' } = {}, soon = true) { // soon: a drive waits for them
    const wet = /kiš|oluj/.test(weather), dark = time < 7 || time > 18, now = [], rest = []; this.aside = this.aside.filter(o => { const n = o.name + [o.material].flat().map(m => m?.name).join(); if (/zvijezde|odsjaj/.test(n) ? !dark : !wet) return true; this.later.push(o); return false; }); /* phones: what waits for its weather joins the row only then; whatever comes up by itself starts its program at the first draw */ const top = o => { let n = ''; for (; o && o !== this.scene; o = o.parent) n = `${o.name}/${n}`; return n; };
    for (const o of this.later) { const n = top(o); (/^(car|arcade|landmarks|props|streets|buildings)\b/.test(n) || (wet && /kiša|kapi/.test(n)) || (dark && /zvijezde|odsjaj|čestice/.test(n)) ? now : rest).push(o); } if (!this.ctx.slice || this.ctx.auto) { this.later = rest; this._compile(now); } else if (soon) { this.later = rest; this.queue.push(...now); } else this.later = now.concat(rest); /* rest() starts them after the first picture, first in its row */ return now.length;
  }
  /** the car has brought its own lamps */
  lights() { for (const l of this.stand) this.scene.remove(l), l.dispose(); this.stand = []; }
  /** hidden things: a few at a time, so that what is on the screen stays first in the queue. Returns what is left */
  rest(max = 12) { if (this.later.length && this.fly.size < max) this._compile(this.later.splice(0, this.ctx.slice && !this.ctx.auto ? Math.min(4, max - this.fly.size) : max - this.fly.size)); return this.later.length + this.fly.size; }
  /** textures of everything that has a program by now, for about `ms` milliseconds. Returns what is left */
  textures(ms = 8) {
    const r = this.renderer, end = performance.now() + ms, S = this.sent ??= new Set(), L = this.maps ??= []; if (this.ctx.quality.phone && this.drawnAt !== this.seen.size) { this.drawnAt = this.seen.size; this._drawn(S, L); } if (!L.length && this.asked !== this.done && this.tick % 5 === 0) { // only when more programs have come in: the uniforms of a material exist from then on
      this.asked = this.done; if (this.mats?.of !== this.seen.size) { const M = new Set(); this.scene.traverse(o => { if (Array.isArray(o.material)) for (const m of o.material) M.add(m); else if (o.material) M.add(o.material); }); M.delete(null); this.mats = { of: this.seen.size, M }; }
      for (const m of this.mats.M) for (const u of Object.values(r.properties.get(m).uniforms ?? {})) for (const t of Array.isArray(u?.value) ? u.value : [u?.value]) if (t?.isTexture && !S.has(t) && !t.isRenderTargetTexture && !t.isDepthTexture && !t.isVideoTexture && t.version > 0 && t.image && t.image.complete !== false) { S.add(t); L.push(t); }
    }
    while (L.length && performance.now() < end) if (this._send(L[L.length - 1])) this._empty(L.pop()); return this.maps.length || (this.asked !== this.done ? 1 : 0);
  }
  /** phones: the drawn pictures of a finished part of the city do not wait for their programs, which may come half a minute later: they are sent right away, so that their canvases can go */
  _drawn(S, L) {
    const own = this.own ??= new WeakSet(); if (typeof HTMLCanvasElement === 'undefined') return;
    for (const g of this.scene.children) if (CITY.test(g.name)) g.traverse(o => { for (const m of [o.material].flat()) if (m) for (const t of Object.values(m)) if (t?.isTexture && !own.has(t) && t.source.data instanceof HTMLCanvasElement) { own.add(t); if (!S.has(t)) { S.add(t); L.push(t); } } });
  }
  /** phones: a picture that was drawn here is let go as soon as the card has it, not only when everything is there (core/lean.js copies()): 160 MB. Only below the groups of the city: their canvases belong to one texture each and are never drawn on again; markers, car and circuit dressing do that */
  _empty(t) {
    if (!this.ctx.quality.phone) return; const c = t.source?.data; if (typeof HTMLCanvasElement === 'undefined' || !(c instanceof HTMLCanvasElement)) return;
    if (!this.own?.has(t) && this.city?.of !== this.asked) { const S = new Set(), of = this.asked; for (const g of this.scene.children) if (CITY.test(g.name)) g.traverse(o => { for (const m of [o.material].flat()) if (m && !S.has(m)) { S.add(m); for (const x of Object.values(this.renderer.properties.get(m).uniforms ?? {})) for (const y of [x?.value].flat()) if (y?.isTexture) S.add(y); } }); this.city = { of, S }; }
    const p = this.renderer.properties.get(t); if (!(this.own?.has(t) || this.city.S.has(t)) || !p.__webglTexture || p.__version !== t.version) return;
    t.source.data = { width: c.width, height: c.height, data: null }; this.emptied = (this.emptied ?? 0) + c.width * c.height * 4; c.width = c.height = 1;
  }
  /** One picture on its way to the card; true when all of it is there. An array of many layers takes up to 0.4 s in one piece. Layer by layer straight into the array the browser would keep a second copy of it for good (see core/whole.js), so each layer goes into a small picture of its own and is copied from there on the card */
  _send(t) {
    const r = this.renderer, gl = r.getContext(), S = r.state, I = t.image, d = I?.data; if (!this.ctx.slice || !this.on || this.ctx.quality.phone /* core/small.js does it */ || !t.isDataArrayTexture || I.depth < 2 || t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat || t.colorSpace || t.internalFormat || t.flipY || !t.source.dataReady || !d) { r.initTexture(t); return true; }
    let J = this.job; const w = I.width, h = I.height; if (!J) { if (r.properties.get(t).__webglTexture) { r.initTexture(t); return true; } t.source.dataReady = false; try { r.initTexture(t); } finally { t.source.dataReady = true; } J = this.job = { i: 0, tex: gl.createTexture(), fb: gl.createFramebuffer() }; return false; } // the room for all layers
    const own = r.properties.get(t).__webglTexture; S.activeTexture(gl.TEXTURE0); S.bindTexture(gl.TEXTURE_2D, J.tex); S.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); S.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, t.premultiplyAlpha); S.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); S.pixelStorei(gl.UNPACK_ALIGNMENT, t.unpackAlignment);
    if (ArrayBuffer.isView(d)) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d.subarray(J.i * w * h * 4, (J.i + 1) * w * h * 4)); else { S.pixelStorei(gl.UNPACK_SKIP_ROWS, J.i * h); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); S.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); }
    S.bindFramebuffer(gl.READ_FRAMEBUFFER, J.fb); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, J.tex, 0); S.bindTexture(gl.TEXTURE_2D_ARRAY, own); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, J.i, 0, 0, w, h); S.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    if (++J.i < I.depth) return false; if (t.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D_ARRAY); S.unbindTexture(); gl.deleteTexture(J.tex); gl.deleteFramebuffer(J.fb); this.job = null; (this.byLayer ??= []).push(t); return true;
  }
  /** a module is finished: its geometry waits for its turn in stock() */
  collect() { const K = this.known, hid = []; const walk = (o, vis) => { vis = vis && o.visible; const g = o.geometry; if ((o.isMesh || o.isPoints || o.isLine) && g?.attributes?.position && !g.ujDrawn && !K.has(g)) { K.add(g); g.addEventListener('dispose', () => g.ujDead = true); (vis ? this.bulk : hid).push(g); this.sum0++; } for (const c of o.children) walk(c, vis); }; walk(this.scene, true); this.bulk = hid.concat(this.bulk); }
  /** Buffers only: each geometry is drawn once by a stand-in with one plain material, in a scene of its own. So nothing waits for the real programs, and instances may still change. Returns what is left */
  stock(verts = 2e5) {
    const L = this.bulk, r = this.renderer; if (!L.length) return 0; if (!this.plains) { this.plains = [0, 1].map(() => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); this.shelf = new THREE.Scene(); this.shelf.matrixWorldAutoUpdate = false; this.eye = new THREE.OrthographicCamera(); this.stands = []; }
    let n = 0, k = 0; const S = this.shelf; S.children.length = 0; while (L.length && n < verts && k < 80) { const g = L.pop(); if (g.ujDrawn || g.ujDead || !g.attributes.position?.count) continue; let bytes = g.index?.array.byteLength ?? 0; for (const a of Object.values(g.attributes)) bytes += (a.array ?? a.data?.array)?.byteLength ?? 0; n += bytes / 40; const m = this.stands[k] ??= Object.assign(new THREE.Mesh(), { frustumCulled: false, matrixAutoUpdate: false }); m.geometry = g; m.material = this.plains[g.attributes.normal ? 1 : 0]; S.children.push(m); k++; }
    if (k && !this.can(S, this.eye)) { for (let i = k - 1; i >= 0; i--) { L.push(this.stands[i].geometry); this.stands[i].geometry = null; } S.children.length = 0; return L.length; } // its program is still in the row: nothing is sent yet
    if (!k) return L.length; const t = r.getRenderTarget(), M = r.shadowMap, a = M.autoUpdate, u = M.needsUpdate; M.autoUpdate = M.needsUpdate = false; r.setRenderTarget(this.target); try { r.render(S, this.eye); } catch (e) { console.warn('[warm] stock', e); } finally { r.setRenderTarget(t); M.autoUpdate = a; M.needsUpdate = u; for (let i = 0; i < k; i++) this.stands[i].geometry = null; S.children.length = 0; } return L.length;
  }
  /** draw things that were never drawn, about `verts` vertices at a time. Returns what is left */
  upload(verts = 2.5e5, visible = false, early = false) { // visible: stop before the hidden things. early: programs are still being compiled, only things whose program is there; the others wait in `late`
    const r = this.renderer, scene = this.scene; if (!this.objs) { this.objs = []; scene.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine) && o.geometry?.attributes?.position && o.material && !this.aside.includes(o)) this.objs.push(o); if (o.isLight) o.layers.enable(LAY); }); this.up = new THREE.PerspectiveCamera(60, 1, 0.1, 10); this.up.position.set(0, -500, 0); this.up.rotation.x = -Math.PI / 2; this.up.layers.set(LAY); this.sum = this.objs.length; this.listed = new WeakSet(this.objs); this.late = []; const seen = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; }, a = [], b = []; for (const o of this.objs) (seen(o) ? b : a).push(o); this.objs = a.concat(b); this.hidden = a.length; }
    if (!early && this.late.length) { // all programs are there: what had to wait, and what was built since the list was made
      const add = [], hid = [], walk = (o, vis) => { vis = vis && o.visible; if ((o.isMesh || o.isPoints || o.isLine) && o.geometry?.attributes?.position && o.material && !this.listed.has(o) && !this.aside.includes(o)) { this.listed.add(o); (vis ? add : hid).push(o); } for (const c of o.children) walk(c, vis); }; walk(scene, true); this.objs = hid.concat(this.objs, this.late, add); this.hidden += hid.length; this.late = []; }
    const P = r.properties, can = o => { for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && !P.get(m).currentProgram?.ujOk) return false; return true; };
    if (this.objs.length <= (visible ? this.hidden : 0)) return 0; const miss = this.miss; this.miss = new Set(); const part = [], back = []; let n = 0; while (this.objs.length > (visible ? this.hidden : 0) && n < verts && part.length < 60) { const o = this.objs.pop(); if (!o.parent) continue; if (early && !can(o)) { this.late.push(o); continue; } part.push([o, o.frustumCulled, o.isInstancedMesh ? o.count : -1]); n += o.geometry.ujDrawn ? 3000 : Math.min(o.geometry.index?.count ?? o.geometry.attributes.position.count, 1e6); o.frustumCulled = false; o.layers.enable(LAY); if (o.isInstancedMesh) o.count = Math.min(o.count, 1); for (let q = o; q; q = q.parent) if (!q.visible) { q.visible = true; back.push(q); } }
    if (!part.length) { this.miss = miss; return this.objs.length > (visible ? this.hidden : 0) ? this.objs.length : 0; }
    const t = r.getRenderTarget(), S = r.shadowMap, a = S.autoUpdate, u = S.needsUpdate, w = this.skipped, fog = scene.background; S.autoUpdate = S.needsUpdate = false; scene.background = null; const mu = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false; /* where things stand does not matter here, and the whole city costs milliseconds */ r.setRenderTarget(this.screen ? null : this.target); if (this.screen) r.setViewport(0, 0, 1, 1);
    try { r.render(scene, this.up); } catch (e) { console.warn('[warm]', e); } finally { this.miss = miss; if (this.screen) r.setViewport(0, 0, innerWidth, innerHeight); r.setRenderTarget(t); scene.matrixWorldAutoUpdate = mu; S.autoUpdate = a; S.needsUpdate = u; scene.background = fog; for (const o of back) o.visible = false; for (const [o, c, k] of part) { o.frustumCulled = c; o.layers.disable(LAY); if (k >= 0) o.count = k; } }
    return this.objs.length;
  }
  /** geometries, pictures and layers of a big picture that are still to be sent */
  get stuff() { return this.bulk.length + (this.maps?.length ?? 0) + (this.job ? this.maps.at(-1).image.depth - this.job.i : 0) + (this.objs ? Math.max(0, this.objs.length - this.hidden) : 0); }
  get progress() { return `${this.done} / ${this.born + this.later.length}`; }
  get share() { const a = this.done / Math.max(1, this.born + this.queue.length + this.later.length), b = this.objs ? 1 - this.objs.length / Math.max(1, this.sum) : 0, c = this.sum0 ? 1 - this.bulk.length / this.sum0 : b; return 0.7 * a + 0.1 * b + 0.2 * c; }
}
