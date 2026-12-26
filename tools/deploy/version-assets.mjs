// Vite plugin, build only. The server sends no Cache-Control, so browsers may keep files of public/ for days without asking, and new code would then read old data.
//  1. Every file of public/ gets ?v=<content hash>: a changed file has a new address, an unchanged one stays in the cache.
//     One place does it, a small script at the top of index.html: it adds the hash in fetch() and in <img>.src, and three.js loaders end up in one of these two. Pictures in CSS and in HTML text are rewritten while building.
//     An address that already has a v gets the hash instead of it, never a second one.
//     With UJ_FILES_HOST these files come from a second address: second-host.mjs.
//  2. index.html itself can be old. It asks for version.json (never cached); if the site has a newer build, it reloads once, and only while the game is still loading.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { pack, PACKED } from './pack-bin.mjs'; import { clean, secondHost, OWN } from './second-host.mjs';
const sha = (...a) => { const h = crypto.createHash('sha256'); for (const x of a) h.update(x); return h.digest('hex').slice(0, 10); };

/** runs in the browser before any module; V = {path: hash}, ID = this build */
function runtime(V, ID) {
  const base = new URL('.', document.baseURI), has = Object.prototype.hasOwnProperty, get = window.fetch;
  const v = u => { try { u = String(u); if (/^(data|blob):/i.test(u)) return u; const x = new URL(u, document.baseURI); if (x.origin !== base.origin || !x.pathname.startsWith(base.pathname)) return u; const k = decodeURIComponent(x.pathname.slice(base.pathname.length)).replace(/^\/+/, ''); if (!has.call(V, k)) return u; x.searchParams.set('v', V[k]); return x.href; } catch { return u; } };
  window.ujAsset = v;
  window.fetch = function (i, o) { if (i instanceof Request) { const n = v(i.url); if (n !== i.url) i = new Request(n, i); } else i = v(i); return get.call(window, i, o); };
  const P = HTMLImageElement.prototype, d = Object.getOwnPropertyDescriptor(P, 'src'), set = P.setAttribute;
  Object.defineProperty(P, 'src', { ...d, set(u) { d.set.call(this, v(u)); } }); P.setAttribute = function (n, u) { return set.call(this, n, /^src$/i.test(n) ? v(u) : u); };
  if (/^http/.test(location.protocol)) get.call(window, new URL('version.json', base).href, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => {
    if (!j?.id || j.id === ID || window.__uj?.timings?.menu) return; // current, or the menu is already open: the next visit gets the new one
    const K = 'uj.reload'; if (sessionStorage.getItem(K) === j.id) return; sessionStorage.setItem(K, j.id); if (sessionStorage.getItem(K) === j.id) location.reload(); // once per new build, never in a loop
  }).catch(() => {});
}

export default function versionAssets() {
  const HOST = clean(process.env.UJ_FILES_HOST), CSS = {}, name = k => { const n = `--uj-${k.replace(/\W+/g, '-')}`; CSS[n] = k; return `var(${n})`; }, V = {}; let root = '', top = '', ID = '';
  return {
    name: 'uj-version-assets', apply: 'build', enforce: 'pre',
    config() { process.env.VITE_PACKED = '1'; }, // tells src/core/packed.js that the build has packed copies
    configResolved(c) { root = c.publicDir; top = c.root; },
    buildStart() {
      for (const k in V) delete V[k]; const webp = fs.readFileSync(new URL('./webp.mjs', import.meta.url)), jpg = [];
      const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { const k = path.relative(root, p).split(path.sep).join('/'), b = fs.readFileSync(p); V[k] = sha(b); if (/^textures\/[^/]+\.jpg$/.test(k)) jpg.push([k.replace(/\.jpg$/, '.webp'), b]); } } }; walk(root);
      for (const [k, f] of Object.entries(PACKED)) { const source = pack(path.join(top, f)); V[k] = sha(source); this.emitFile({ type: 'asset', fileName: k, source }); }
      for (const [k, b] of jpg) V[k] ??= sha(b, webp); // the upload script makes these from the JPGs after the build (webp.mjs)
    },
    transform(code, id) {
      const f = id.split('?')[0]; let n = code;
      if (/\.css$/.test(f)) n = code.replace(/url\((['"]?)\/([^'")?#]+)\1\)/g, (m, q, k) => !V[k] ? m : HOST ? name(k) : `url(${q}/${k}?v=${V[k]}${q})`);
      else if (/[\\/]src[\\/].*\.js$/.test(f)) n = code.replace(/src="\$\{BASE\}((?:[^"$]|\$\{[^}]*\})+)"/g, (m, rest) => 'src="${globalThis.ujAsset(`${BASE}' + rest + '`)}"'); // <img> written as text
      return n === code ? null : { code: n, map: null };
    },
    transformIndexHtml: { order: 'post', handler(html, ctx) {
      ID = sha(html, JSON.stringify(V), Object.keys(ctx.bundle ?? {}).sort().join(), HOST);
      const LIST = JSON.stringify(V).replace(/</g, '\\u003c'), out = html.replace(/\b(href|src)="\.?\/?([^"?#]+)"/g, (m, a, k) => V[k] ? `${a}="./${k}?v=${V[k]}"` : m); // a preload link must have the same address as the request
      return { html: out, tags: [...(HOST ? [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(HOST).origin, crossorigin: '' }, injectTo: 'head-prepend' }] : []), { tag: 'script', children: HOST ? `{const V=${LIST};(${runtime})(V,${JSON.stringify(ID)});(${secondHost})(V,${JSON.stringify(HOST)},${JSON.stringify(CSS)},4000,${OWN});}` : `(${runtime})(${LIST},${JSON.stringify(ID)});`, injectTo: 'head' }] };
    } },
    writeBundle(o) { fs.writeFileSync(path.join(o.dir, 'version.json'), JSON.stringify({ id: ID })); },
  };
}
