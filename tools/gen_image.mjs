// Original pictures for textures, posters, shop interiors and decals, made with an image model through OpenRouter.
//   node tools/gen_image.mjs <out.png|jpg> "<prompt>" [--model nano|gpt] [--size 1024x1024] [--tile] [--ref own_picture.png]
//   node tools/gen_image.mjs --batch jobs.json      [{out, prompt, model?, size?, tile?, ref?}]  up to 3 at a time
//   node tools/gen_image.mjs --spent                what has been spent so far
// --tile makes the picture repeat without a seam. Needs OPENROUTER_KEY in .env (ignored by git) and, for --size / --tile / jpg, ImageMagick.
// Every call is billed to the owner of the key. The tool refuses to go over GEN_LIMIT dollars in total (default 10); the ledger is .shots/gen_ledger.jsonl.
// NEVER pass Google Street View / Maps pictures, or photos we have no rights to, as --ref: only pictures made for this project.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const LEDGER = '.shots/gen_ledger.jsonl', LIMIT = +(process.env.GEN_LIMIT ?? 10), RESERVE = 0.25; // held back per running call, because the price is only known afterwards
const MODELS = { nano: 'google/gemini-nano-banana-3', gpt: 'openai/gpt-image-2.5-sunburst' };
const spent = () => fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, 'utf8').split('\n').filter(Boolean).reduce((s, l) => s + (JSON.parse(l).cost ?? 0), 0) : 0;
const a = process.argv.slice(2), opt = n => { const i = a.indexOf('--' + n); return i < 0 ? undefined : a[i + 1]; };
if (a[0] === '--spent') { console.log(`$${spent().toFixed(3)} of $${LIMIT}`); process.exit(0); }
const key = (fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '').match(/^\s*OPENROUTER_KEY\s*=\s*["']?([^"'\r\n]+)/m)?.[1]?.trim(); if (!key) { console.error('OPENROUTER_KEY is missing in .env'); process.exit(1); }
const jobs = a[0] === '--batch' ? JSON.parse(fs.readFileSync(a[1], 'utf8')) : [{ out: a[0], prompt: a[1], model: opt('model'), size: opt('size'), tile: a.includes('--tile'), ref: opt('ref') }];
if (jobs.some(j => !j.out || !j.prompt)) { console.error('usage: gen_image.mjs <out> "<prompt>" [--model nano|gpt] [--size WxH] [--tile] [--ref file]'); process.exit(1); }
const magick = args => execFileSync('magick', args, { stdio: ['ignore', 'pipe', 'inherit'] }).toString();
/** seamless: roll the picture by half, then lay the original's centre over the cross-shaped seam with a soft mask */
function seamless(f) {
  const [w, h] = magick(['identify', '-format', '%w %h', f]).split(' ').map(Number), t = f + '.roll.png', m = f + '.mask.png', b = Math.round(Math.min(w, h) * 0.12);
  magick([f, '-roll', `+${w >> 1}+${h >> 1}`, t]);
  magick(['-size', `${w}x${h}`, 'xc:black', '-fill', 'white', '-draw', `rectangle ${(w >> 1) - b},${b} ${(w >> 1) + b},${h - b}`, '-draw', `rectangle ${b},${(h >> 1) - b} ${w - b},${(h >> 1) + b}`, '-blur', `0x${Math.round(b / 2.6)}`, '-level', '4%,96%', m]);
  magick([t, f, m, '-composite', f]); fs.rmSync(t); fs.rmSync(m);
}
async function one(j) {
  const model = MODELS[j.model ?? 'nano'] ?? j.model, content = [{ type: 'text', text: j.prompt + (j.tile ? '\nSeamless tileable texture, seen exactly from the front, flat even lighting without shadows or highlights, no perspective, no border, no text.' : '') }];
  if (j.ref) content.push({ type: 'image_url', image_url: { url: `data:image/${/\.jpe?g$/i.test(j.ref) ? 'jpeg' : 'png'};base64,${fs.readFileSync(j.ref).toString('base64')}` } });
  const gpt = model.startsWith('openai/'), [w, h] = (j.size ?? '1024x1024').split('x').map(Number), body = gpt // the GPT Image models only answer on the images endpoint
    ? { model, prompt: content[0].text, size: w > h * 1.2 ? '1536x1024' : h > w * 1.2 ? '1024x1536' : '1024x1024', quality: j.quality ?? 'medium', n: 1, output_format: 'png', ...(content[1] && { input_references: [content[1]] }) }
    : { model, messages: [{ role: 'user', content }], modalities: ['image', 'text'], usage: { include: true } };
  const r = await fetch(`https://openrouter.ai/api/v1/${gpt ? 'images' : 'chat/completions'}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(240000) });
  const d = await r.json().catch(() => ({})), cost = d.usage?.cost ?? (r.ok ? 0.1 : 0);
  fs.mkdirSync('.shots', { recursive: true }); fs.appendFileSync(LEDGER, JSON.stringify({ t: new Date().toISOString(), out: j.out, model, cost, ok: r.ok }) + '\n');
  const b64 = d.data?.[0]?.b64_json, url = b64 ? `data:image/png;base64,${b64}` : d.choices?.[0]?.message?.images?.[0]?.image_url?.url; if (!url?.startsWith('data:')) throw new Error(`${j.out}: ${r.status} ${JSON.stringify(d.error ?? d.choices?.[0]?.message?.content ?? 'no picture').slice(0, 300)}`);
  fs.mkdirSync(path.dirname(path.resolve(j.out)), { recursive: true }); const raw = j.out + '.raw.png'; fs.writeFileSync(raw, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  if (j.tile) seamless(raw); if (j.size) magick([raw, '-resize', `${j.size}^`, '-gravity', 'center', '-extent', j.size, raw]);
  if (/\.jpe?g$/i.test(j.out)) magick([raw, '-quality', '92', j.out]); else fs.copyFileSync(raw, j.out); fs.rmSync(raw); console.log(`${j.out}  $${cost.toFixed(3)}`);
}
let next = 0, running = 0, bad = 0;
await Promise.all(Array.from({ length: 3 }, async () => { while (next < jobs.length) { if (spent() + (running + 1) * RESERVE > LIMIT) { console.log(`stopped: the $${LIMIT} limit is reached`); bad++; next = jobs.length; return; } const j = jobs[next++]; running++; try { await one(j); } catch (e) { bad++; console.log('FAILED', e.message); } running--; } }));
console.log(`spent so far: $${spent().toFixed(3)} of $${LIMIT}`); process.exit(bad ? 1 : 0);
