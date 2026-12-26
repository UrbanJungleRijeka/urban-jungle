// Phones: several street materials share one shader program. Every program costs an iPhone memory and time when it is made, and most of its text is the same light code.
// The text is put together from the materials as materials.js made them: whatever is changed there arrives here by itself. A number per material (uKind) picks its part, so the picture stays the same.
// If a text no longer fits the pattern, the group keeps its own programs and the console says why. ?fuse=0 switches it off, for comparisons.
import * as THREE from 'three';
const inc = n => `#include <${n}>`, NAMES = ['map_fragment', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps', 'lights_fragment_end'];
const need = (ok, why) => { if (!ok) throw new Error(why); }, swap = (t, a, b) => { need(t.includes(a), `text not found: ${a.slice(0, 50)}`); return t.replace(a, () => b); };
/** what a material's own hook does to an empty shader */
const run = hook => { const s = { uniforms: {}, vertexShader: ['common', 'uv_vertex', 'begin_vertex'].map(inc).join('\n'), fragmentShader: `${NAMES.map(inc).join('\n')}\n` }; hook(s); return s; };
/** only the lines of b that a does not have */
const union = (a, b) => { const have = new Set(a.split('\n')); return a + b.split('\n').filter(l => l.trim() && !have.has(l)).map(l => { need((l.match(/{/g) ?? []).length === (l.match(/}/g) ?? []).length, `cut function: ${l.slice(0, 50)}`); return `${l}\n`; }).join(''); };
const when = (L, text, n = 0) => (!L.length ? '' : L.length === n ? `{\n${text}\n}\n` : `if(${L.map(i => `uKind==${i}`).join('||')}){\n${text}\n}\n`); // n = size of the group: a part for everybody needs no question
/** the same text for several materials stands there once */
const each = (T, n) => { const by = new Map(); T.forEach((t, i) => { const k = t.trim(); if (k) by.set(k, [...(by.get(k) ?? []), i]); }); return [...by].map(([t, L]) => when(L, t, n)).join(''); };

/** the group gets one hook and one key; own(i) = more uniforms of material i */
function share(mats, name, text, own = () => ({})) {
  const hooks = mats.map(m => m.onBeforeCompile), was = mats.map(m => m.customProgramCacheKey); text(hooks.map(run)); // tried once before anything is changed
  mats.forEach((m, i) => { m.onBeforeCompile = s => { const R = hooks.map(run); for (const r of [...R].reverse()) Object.assign(s.uniforms, r.uniforms); Object.assign(s.uniforms, R[i].uniforms, own(i), { uKind: { value: i } }); text(R, s); }; m.customProgramCacheKey = () => `streets-fuse-${name}`; }); return was;
}

/** two ground materials (groundMaterial in materials.js): the same head and finish, two bodies */
function ground(a, b, name) {
  share([a, b], name, (R, s) => {
    const A = R.map(r => r.fragmentShader), at = A.map(t => t.indexOf('vec4 n1=texture2D(tN')); need(at.every(i => i > 0), 'start of the ground body'); const head = union(A[0].slice(0, at[0]), A[1].slice(0, at[1])), T = A.map((t, i) => t.slice(at[i]).split('\n'));
    let n = 0, e = 0; while (T[0][n] === T[1][n]) n++; while (T[0][T[0].length - 1 - e] === T[1][T[1].length - 1 - e]) e++; const body = T.map(t => t.slice(n, t.length - e).join('\n')), end = T[0].slice(T[0].length - e).join('\n'); need(n > 0 && /float wetK = uWet/.test(end) && !/float wetK = uWet/.test(body.join('')), 'finish of the ground'); need(R[0].vertexShader === R[1].vertexShader, 'vertex text'); if (!s) return;
    const V = R[0].vertexShader.split(inc('common')); s.vertexShader = V[0] + s.vertexShader.replace(inc('begin_vertex'), () => V[1].slice(V[1].indexOf(inc('begin_vertex'))));
    const [first, rest] = [T[0].slice(0, n).join('\n'), end.split('\n')], cut = rest.findIndex(l => /^\s*float roughnessFactor = /.test(l)), whole = `${first}\n${when([0], body[0])}else {\n${body[1]}\n}\n${rest.slice(0, cut).join('\n')}`.replace(inc('color_fragment'), '');
    const tail = rest.slice(cut).join('\n'), nm = tail.indexOf('normal = normalize((viewMatrix'), li = tail.indexOf(inc('lights_fragment_end')); s.fragmentShader = `${head}uniform int uKind;\n${s.fragmentShader}`.replace(inc('map_fragment'), () => whole).replace(inc('roughnessmap_fragment'), () => tail.slice(0, nm)).replace(inc('normal_fragment_maps'), () => tail.slice(nm, li)).replace(inc('lights_fragment_end'), () => tail.slice(li));
  });
  if (b.transparent && !a.transparent) a.blending = THREE.NoBlending; // see the end of standard()
}

/** standard materials (wetHook in materials.js, or none). Pictures that one of them lacks are lent by another, so that three.js makes the same program; the shader does not read them there */
function standard(mats, name) {
  const has = ['map', 'normalMap', 'roughnessMap'].map(k => mats.flatMap((m, i) => (m[k] ? [i] : []))), col = mats.flatMap((m, i) => (m.vertexColors ? [i] : [])), cutoff = mats.map(m => m.alphaTest), blend = mats.some(m => m.transparent);
  need(new Set(mats.map(m => m.side)).size === 1, 'sides differ'); mats.forEach((m, i) => need(!cutoff[i] || (m.transparent && !m.depthWrite), 'alphaTest with depth'));
  const scale = t => +(/vMapUv\*=([\d.]+);/.exec(t)?.[1] ?? 1); let K = null;
  share(mats, name, (R, s) => {
    K = R.map(r => scale(r.vertexShader)); let head = ''; const P = R.map((r, i) => {
      const t = r.fragmentShader, o = NAMES.map(n => t.indexOf(inc(n))), end = t.indexOf(inc('roughnessmap_fragment')), m = mats[i]; need(end > 0 && o[1] > 0 && o[4] > 0, `${m.name}: order`);
      let map = inc('map_fragment'), top = t.slice(0, o[0] < 0 ? 0 : o[0]); if (o[0] < 0) { const q = t.indexOf('vec2 wX='); need(q >= 0, `${m.name}: own map text`); top = t.slice(0, q); map = t.slice(q, o[1]); } head = union(head, top);
      const wetLine = ' diffuseColor.rgb *= mix(1.,.66,uWet);', color = t.slice(o[1] + inc('color_fragment').length, end), wet = color.includes(wetLine), nEnd = o[4]; let norm = t.slice(o[2] + inc('roughnessmap_fragment').length, nEnd); const wetR = ' roughnessFactor = mix(roughnessFactor, .32, uWet*.7);'; need(wet === norm.includes(wetR), `${m.name}: wet`); if (wet) norm = norm.replace(wetR, '');
      return { map, wet, extra: color.replace(wetLine, ''), norm, post: t.slice(o[4] + inc('lights_fragment_end').length) };
    });
    const own = P.findIndex(p => p.map !== inc('map_fragment')); need(P.every((p, i) => i === own || p.map === inc('map_fragment')), 'two own map texts'); const wets = P.flatMap((p, i) => (p.wet ? [i] : [])); let map = when(has[0].filter(i => i !== own), inc('map_fragment'));
    if (own >= 0) { const t = P[own].map, q = t.indexOf('{'); map = `${t.slice(0, q)}\n${when([own], t.slice(q))}${map}`; } if (!s) return;
    const kp = /varying vec3 vKp/.test(head); s.vertexShader = `uniform float uK;\n${kp ? 'varying vec3 vKp;\n' : ''}${s.vertexShader}`.replace(inc('uv_vertex'), `${inc('uv_vertex')}\n vMapUv*=uK; vNormalMapUv*=uK; vRoughnessMapUv*=uK;`).replace(inc('begin_vertex'), `${inc('begin_vertex')}${kp ? '\nvKp=position;' : ''}`);
    s.fragmentShader = `${head}uniform int uKind;\n${s.fragmentShader}`.replace(inc('map_fragment'), () => map)
      .replace(inc('color_fragment'), () => `${when(col, inc('color_fragment'), mats.length)}${each(P.map((p, i) => `${p.extra}${cutoff[i] ? `\ndiffuseColor.a*=step(${cutoff[i].toFixed(4)},diffuseColor.a);` : ''}`), mats.length)}${when(wets, 'diffuseColor.rgb *= mix(1.,.66,uWet);', mats.length)}`)
      .replace(inc('roughnessmap_fragment'), () => `float roughnessFactor = roughness;\n${when(has[2], 'roughnessFactor *= texture2D(roughnessMap, vRoughnessMapUv).g;', mats.length)}${when(wets, 'roughnessFactor = mix(roughnessFactor, .32, uWet*.7);', mats.length)}`)
      .replace(inc('normal_fragment_maps'), () => each(P.map((p, i) => (has[1].includes(i) ? p.norm : '')), mats.length))
      .replace(inc('lights_fragment_end'), () => `${inc('lights_fragment_end')}\n${each(P.map(p => p.post), mats.length)}`);
  }, i => ({ uK: { value: K[i] } }));
  ['map', 'normalMap', 'roughnessMap'].forEach((k, j) => { for (const m of mats) m[k] ??= mats[has[j][0]][k]; }); for (const m of mats) { m.vertexColors = true; m.alphaTest = 0; if (blend && !m.transparent) m.blending = THREE.NoBlending; } // solid without the switch "opaque" of three.js, which would make a second program; the shaders write alpha 1 themselves
}

/** lines and signs on the road: one text already (paint in materials.js), here the few places where they differ */
function painted(decal, line) {
  share([decal, line], 'paint', (R, s) => {
    let v = R[1].vertexShader, f = R[0].fragmentShader; v = swap(v, 'vCov=vec3(0.); {', 'vCov=vec3(0.); if(uKind==1) {'); f = swap(f, inc('map_fragment'), when([0], inc('map_fragment'))); f = swap(f, 'pIron=step(', 'if(uKind==0) pIron=step('); f = swap(f, 'if(vColor.b<.2&&vColor.r>.8) k=', 'if(uKind==0&&vColor.b<.2&&vColor.r>.8) k='); f = swap(f, 'diffuseColor.a*=mix(k*.95,1.,pIron);', 'diffuseColor.a*=mix(k*.95,1.,pIron)*edge_(vCov);');
    const cut = f.indexOf('if(uKind==0){'), parts = f.slice(cut); if (!s) return; const at = n => parts.indexOf(inc(n)), names = NAMES.filter(n => n !== 'normal_fragment_maps'), nm = parts.indexOf('{ vec3 wn=vec3('); need(nm > 0 && names.every(n => at(n) > 0), 'order of the paint'); const piece = { map_fragment: parts.slice(0, at('color_fragment')), color_fragment: parts.slice(at('color_fragment'), at('roughnessmap_fragment')), roughnessmap_fragment: parts.slice(at('roughnessmap_fragment'), nm), normal_fragment_maps: parts.slice(nm, at('lights_fragment_end')), lights_fragment_end: parts.slice(at('lights_fragment_end')) };
    s.vertexShader = `uniform int uKind;\n${s.vertexShader}`.replace(inc('common'), () => v.slice(0, v.indexOf(inc('uv_vertex')))).replace(inc('begin_vertex'), () => v.slice(v.indexOf(inc('begin_vertex')))); s.fragmentShader = `${f.slice(0, cut)}\nvarying vec3 vCov; uniform int uKind;\n${s.fragmentShader}`; for (const n of NAMES) s.fragmentShader = s.fragmentShader.replace(inc(n), () => piece[n]);
  }); line.map = decal.map; // lent, not read
}

/** called once by materials.js, before anybody else hangs something on the materials */
export function fuse(M) {
  for (const f of [() => ground(M.asphalt, M.patch, 'road'), () => ground(M.soft, M.far, 'land'), () => standard([M.wall, M.stone, M.concrete, M.tunnel, M.kerb], 'wall'), () => standard([M.rock, M.metal, M.fence], 'rock'), () => painted(M.decal, M.line)]) try { f(); } catch (e) { console.warn('[streets] programs not shared:', e.message); }
}