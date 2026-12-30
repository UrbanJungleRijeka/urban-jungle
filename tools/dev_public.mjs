// Dev server only. vite does not watch public/ here (UNWATCHED): after map files were rewritten, its watcher on Windows never settled again. It read all
// files over and over with four cores and lost about 1.5 MB a second, 221 GB after 41 hours (30 December 2026).
// vite lists the files of public/ once at the start and learns of new ones from that watcher. publicFiles() serves the ones that came later; changed files are always read fresh.
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..').replaceAll('\\', '/');
export const UNWATCHED = ['**/tools/**', '**/docs/**', '**/.shots/**', '**/public/**', `${ROOT}/trailer/**`, `${ROOT}/dist/**`];

export function publicFiles() {
  return {
    name: 'uj-public-files', apply: 'serve',
    configureServer(server) {
      const dir = path.resolve(server.config.publicDir), rel = f => path.relative(dir, f).replaceAll('\\', '/');
      const known = new Set(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => rel(path.join(e.parentPath, e.name))));
      server.middlewares.use((req, res, next) => {
        try {
          const file = path.join(dir, decodeURIComponent(req.url.split(/[?#]/)[0])), name = rel(file);
          if (name && !name.startsWith('..') && !known.has(name) && fs.statSync(file, { throwIfNoEntry: false })?.isFile()) req.url = '/public' + req.url; // vite serves it as a plain file of the project
        } catch { /* a broken address: vite answers it */ }
        next();
      });
    },
  };
}
