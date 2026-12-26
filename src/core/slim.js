// Shorter shader texts for phones. three.js hands the whole of its lighting text to the browser for every material, about 124,000 characters, and more than half of it stands in branches that are switched off.
// slim() takes out what the preprocessor would throw away anyway: comments, blank lines and branches whose condition is known to be false. What the compiler sees stays the same.
// A condition is only decided when every name in it is known here. Names that belong to the compiler (GL_..., __VERSION__) and names defined in an undecided branch leave their whole block as it is;
// anything unexpected gives back the original text. ?slim=0 switches it off, for comparisons.
const OWN = /^(GL_|__)/, TOKEN = /\s*(\d+|[A-Za-z_]\w*|&&|\|\||[<>=!]=|[-+*()<>!])/y, RANK = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6 };
const DO = { '||': (a, b) => +(a || b ? 1 : 0), '&&': (a, b) => (a && b ? 1 : 0), '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b };
const OPEN = new Error('not decided here');
/** value of a condition as a whole number, or null when it cannot be decided here */
function value(text, defs, depth = 0) {
  if (depth > 12) return null; const t = []; TOKEN.lastIndex = 0; const s = text.trimEnd(); while (TOKEN.lastIndex < s.length) { const at = TOKEN.lastIndex, m = TOKEN.exec(s); if (!m || m.index !== at) return null; t.push(m[1]); } if (!t.length) return null; let i = 0;
  const known = n => { if (OWN.test(n) || defs.get(n) === null) throw OPEN; return defs.has(n); };
  const one = () => { const k = t[i++]; if (k === undefined) throw OPEN; if (k === '(') { const v = all(1); if (t[i++] !== ')') throw OPEN; return v; } if (k === '!') return one() ? 0 : 1; if (k === '-') return -one(); if (k === '+') return one(); if (/^\d/.test(k)) { if (k.length > 1 && k[0] === '0') throw OPEN; return +k; }
    if (k === 'defined') { const p = t[i] === '('; if (p) i++; const n = t[i++]; if (!/^[A-Za-z_]/.test(n ?? '')) throw OPEN; if (p && t[i++] !== ')') throw OPEN; return known(n) ? 1 : 0; }
    if (!/^[A-Za-z_]/.test(k) || !known(k)) throw OPEN; const v = value(defs.get(k), defs, depth + 1); if (v === null) throw OPEN; return v; };
  const all = min => { let a = one(); while (RANK[t[i]] >= min) { const o = t[i++], b = all(RANK[o] + 1); a = DO[o](a, b); } return a; };
  try { const v = all(1); return i === t.length ? v : null; } catch (e) { if (e === OPEN) return null; throw e; }
}
const pairs = s => { let a = 0, b = 0, c = 0; for (let i = 0; i < s.length; i++) switch (s.charCodeAt(i)) { case 123: a++; break; case 125: a--; break; case 40: b++; break; case 41: b--; break; case 91: c++; break; case 93: c--; } return !a && !b && !c; };
export function slim(src) {
  const text = src.replace(/\\\r?\n/g, ' ').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, m => m[1] === '*' ? ' ' : ''), out = [], defs = new Map(), stack = []; let off = 0, loose = 0; // stack: on = this branch counts, was = one was taken, keep = undecided, dead = inside one that does not count
  for (const raw of text.split('\n')) {
    const line = raw.trim(); if (!line) continue; if (line[0] !== '#') { if (!off) out.push(line); continue; } const m = /^#\s*(\w*)\s*(.*)$/.exec(line), k = m[1], rest = m[2], top = stack[stack.length - 1];
    if (k === 'if' || k === 'ifdef' || k === 'ifndef') {
      if (off) { stack.push({ on: true, was: true, dead: true }); continue; } let v; if (k === 'if') v = value(rest, defs); else { const n = /^[A-Za-z_]\w*$/.exec(rest.trim())?.[0]; v = !n || OWN.test(n) || defs.get(n) === null ? null : +(defs.has(n) === (k === 'ifdef')); }
      if (v === null) { stack.push({ on: true, was: true, keep: true }); loose++; out.push(line); } else { stack.push({ on: !!v, was: !!v }); if (!v) off++; } continue;
    }
    if (k === 'elif' || k === 'else') { if (!top || top.end) return src; if (k === 'else') top.end = true; if (top.dead) continue; if (top.keep) { out.push(line); continue; } let v = 0; if (!top.was) { v = k === 'else' ? 1 : value(rest, defs); if (v === null) return src; } if (top.on && !v) off++; if (!top.on && v) off--; top.on = !!v; if (v) top.was = true; continue; }
    if (k === 'endif') { if (!top) return src; stack.pop(); if (top.keep) { loose--; out.push(line); } else if (!top.on) off--; continue; }
    if (off) continue; out.push(line);
    if (k === 'define') { const d = /^([A-Za-z_]\w*)(\()?\s*(.*)$/.exec(rest); if (!d) return src; defs.set(d[1], loose ? null : d[2] ? '?' : d[3].trim()); } else if (k === 'undef') { const n = /^[A-Za-z_]\w*/.exec(rest)?.[0]; if (!n) return src; if (loose) defs.set(n, null); else defs.delete(n); }
  }
  const s = out.join('\n') + '\n'; return stack.length || off || loose || !pairs(s) ? src : s;
}
/** gl: the context of the game. Counts for the tests: texts, characters before and after, time spent */
export function slimShaders(gl, on = true) {
  const n = { texts: 0, before: 0, after: 0, ms: 0, kept: 0 }; if (!on) return n; const put = gl.shaderSource.bind(gl);
  gl.shaderSource = (shader, src) => { const t = performance.now(); let s = src; try { s = slim(src); } catch (e) { console.warn('[slim] text left as it is', e); } n.ms += performance.now() - t; n.texts++; n.before += src.length; n.after += s.length; if (s === src) n.kept++; put(shader, s); }; return n;
}
