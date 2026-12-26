// The large files (everything of public/: data, textures, menu pictures) from a second address, for example behind a cache; page, api and assets/ stay on ours.
// Set by the build: UJ_FILES_HOST=https://files.example/urban-jungle/ (expected layout f/<hash>/<path>). Empty = this file is not used and the build is the same as without it.
// The second address must send Access-Control-Allow-Origin: * with every answer, also with errors, and without Vary: Origin.
//  * One place: runs before any module, after runtime() of version-assets.mjs, on top of its fetch(), <img>.src and ujAsset(). There the hash is part of the path, on our own address it stays ?v=<hash>. Pictures in CSS are written as variables by the build and get their address here.
//  * Mode: fetch without cookies; pictures of textures/ and data/ with crossOrigin 'anonymous' (WebGL), menu and circuit pictures without, like the CSS that shows the same files. So each file is asked for in one way only.
//  * Fallback: if the first answer is an error or a web page, or nothing comes for 4 s, everything comes from our own address for the rest of the visit (sessionStorage uj.host). Later a single file that fails is taken from ours; after five of them all new requests go there.
//  * Silence: if it has answered before and then not one byte comes on any running download for 10 s, all of them start again from ours. Over all downloads together, because on a slow line a file may rightly wait behind the others; 30 s if only pictures are loading, their bytes cannot be seen. Counted in ticks, so a long block of the page is no silence.
//  * Not covered: a single CSS picture that is missing there.
// ?host=own keeps to our own address (tests).
export const clean = h => { if (!h) return ''; const u = new URL(h); if (u.protocol !== 'https:' && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname)) throw new Error('UJ_FILES_HOST must be https'); if (u.search || u.hash) throw new Error('UJ_FILES_HOST: only a folder'); return u.href.replace(/\/*$/, '/'); };

/** which files lie there: not the decoder for the Google tiles, not the plain copies that a published build asks for only if the better one fails */
export const OWN = /^(draco\/|textures\/[^/]+\.jpg$|data\/heights\.bin$)/, hosted = k => !OWN.test(k);

/** runs in the browser; V = {path: hash}, FAR = second address, CSS = {variable: path}, WAIT = ms */
export function secondHost(V, FAR, CSS, WAIT, OWN) {
  const KEY = 'uj.host', base = new URL('.', document.baseURI), has = Object.prototype.hasOwnProperty, own = window.ujAsset, get = window.fetch, open = new Set(); let on = FAR !== base.href, good = false, bad = 0, timer = 0, tick = 0, quiet = 0, reads = 0;
  try { if (sessionStorage.getItem(KEY) === 'own') on = false; } catch {} if (/[?&]host=own\b/.test(location.search)) on = false;
  const path = u => { try { const x = new URL(String(u), document.baseURI); if (x.origin !== base.origin || !x.pathname.startsWith(base.pathname)) return null; const k = decodeURIComponent(x.pathname.slice(base.pathname.length)); return has.call(V, k) && !OWN.test(k) ? k : null; } catch { return null; } };
  const far = k => `${FAR}f/${V[k]}/${encodeURI(k)}`, near = k => `${base.href}${encodeURI(k)}?v=${V[k]}`, to = u => { const k = on ? path(u) : null; return k === null ? null : far(k); };
  const style = document.head.appendChild(document.createElement('style')), paint = () => { style.textContent = `:root{${Object.entries(CSS).map(([n, k]) => `${n}:url("${on ? far(k) : near(k)}")`).join(';')}}`; }; paint();
  const drop = () => { const L = [...open]; open.clear(); for (const f of L) f(); }, dead = why => { if (!on) return; on = false; try { sessionStorage.setItem(KEY, 'own'); } catch {} console.warn(`[host] files come from our own address now: ${why}`); paint(); if (!good) drop(); }; // once it has answered, downloads that are running go on: each of them has its own way back
  const watch = f => { open.add(f); tick ||= setInterval(() => { if (!open.size) { clearInterval(tick); tick = quiet = 0; } else if (good && ++quiet > (reads ? 10 : 30)) { quiet = 0; dead('silent in the middle of a download'); drop(); } }, 1000); };
  const hit = () => { good = true; quiet = 0; clearTimeout(timer); }, miss = why => { if (!on) return; if (!good || ++bad >= 5) dead(why); else console.warn(`[host] one file from our own address: ${why}`); };
  const start = () => { if (!good && !timer) timer = setTimeout(() => setTimeout(() => { if (!good) dead(`no answer for ${WAIT / 1000} s`); }, 300), WAIT); }; // the second step: answers that waited behind a long block of the page come first
  window.ujAsset = u => to(u) ?? own(u);

  window.fetch = function (i, o) {
    const k = on && !(i instanceof Request) && (o?.method ?? 'GET') === 'GET' ? path(i) : null; if (k === null) return get.call(window, i, o);
    const again = () => get.call(window, i, o), stop = new AbortController(), ended = () => o?.signal?.aborted; o?.signal?.addEventListener('abort', () => stop.abort(o.signal.reason), { once: true });
    return (async () => {
      start(); reads++; let give, r = null; const gone = new Promise(f => { give = () => f(null); watch(give); });
      try { r = await Promise.race([get.call(window, far(k), { ...o, mode: 'cors', credentials: 'omit', signal: stop.signal }), gone]); } catch (e) { if (ended()) throw e; } finally { open.delete(give); reads--; }
      if (!r?.ok || /^text\/html/i.test(r.headers.get('content-type') ?? '')) { miss(`${k} ${r ? r.status : 'no connection'}`); stop.abort(); return again(); }
      hit(); for (const m of ['arrayBuffer', 'blob', 'json', 'text']) r[m] = async () => {
        const cut = () => stop.abort(); reads++; watch(cut);
        try { return await new Response(r.body.pipeThrough(new TransformStream({ transform(c, t) { quiet = 0; t.enqueue(c); } })), { headers: r.headers })[m](); } catch (e) { if (ended()) throw e; miss(`${k} broke off`); } finally { open.delete(cut); reads--; }
        return (await again())[m]();
      };
      return r;
    })();
  };

  const P = HTMLImageElement.prototype, d = Object.getOwnPropertyDescriptor(P, 'src'), set = P.setAttribute, dec = P.decode, busy = new WeakMap(), fell = new WeakSet();
  const free = im => { const s = busy.get(im); if (!s) return null; busy.delete(im); open.delete(s.drop); im.removeEventListener('load', s.load, true); im.removeEventListener('error', s.error, true); return s; };
  const fall = im => { const s = free(im); if (s) { fell.add(im); d.set.call(im, s.u); } };
  const put = (im, u, write) => {
    free(im); const k = on ? path(u) : null; if (k === null) return write(u); if (/^(textures\/|data\/(?!tracks\/))/.test(k)) im.crossOrigin ??= 'anonymous';
    const s = { u, drop: () => fall(im), load: () => { free(im); hit(); }, error: e => { e.stopImmediatePropagation(); miss(`${k} picture`); fall(im); } }; busy.set(im, s); im.addEventListener('load', s.load, true); im.addEventListener('error', s.error, true); if (im.loading !== 'lazy') { start(); watch(s.drop); } write(far(k)); // capture: before the listeners of three.js, which must not hear of an error that is being repaired
  };
  Object.defineProperty(P, 'src', { ...d, set(u) { put(this, u, x => d.set.call(this, x)); } }); P.setAttribute = function (n, u) { return /^src$/i.test(n) ? put(this, u, x => set.call(this, n, x)) : set.call(this, n, u); };
  P.decode = function () { return dec.call(this).catch(e => { if (busy.has(this)) { miss('picture not readable'); fall(this); } if (!fell.has(this)) throw e; return dec.call(this); }); };
  addEventListener('error', e => { const im = e.target; if (im instanceof HTMLImageElement && !busy.has(im) && im.src.startsWith(FAR)) { miss('picture in the page'); d.set.call(im, near(decodeURI(im.src.slice(FAR.length).split('/').slice(2).join('/')))); } }, true); // <img> written as text
}
