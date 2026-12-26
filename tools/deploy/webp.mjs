// node tools/deploy/webp.mjs <build folder>  -> a .webp beside every textures/*.jpg (needs ImageMagick). textures.js asks for these first in a published build.
import fs from 'node:fs'; import path from 'node:path'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
const run = promisify(execFile), dir = path.join(process.argv[2], 'textures'), files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')); let a = 0, b = 0, next = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (next < files.length) { const f = files[next++], src = path.join(dir, f), out = src.replace(/\.jpg$/, '.webp'); await run('magick', [src, '-quality', /_nor/.test(f) ? '90' : '82', out]); a += fs.statSync(src).size; b += fs.statSync(out).size; } }));
console.log(`textures: ${files.length} files, ${(a / 1e6).toFixed(1)} MB jpg -> ${(b / 1e6).toFixed(1)} MB webp`);
