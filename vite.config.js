import { defineConfig } from 'vite';
import versionAssets from './tools/deploy/version-assets.mjs';
import { onlineProxy } from './server/dev_proxy.mjs';
import { propsStamp } from './tools/props_stamp.mjs';
import { publicFiles, UNWATCHED } from './tools/dev_public.mjs';
export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',   // the build runs from any folder
  define: command === 'build' ? { __PROPS_STAMP__: JSON.stringify(propsStamp(import.meta.dirname)) } : {}, // phones: do the finished props belong to this state? (src/world/props/ready.js)
  plugins: [versionAssets(), publicFiles()], // build only: ?v=<content hash> on every file of public/; dev only: new files of public/
  cacheDir: './.vitecache', // copies of this folder share node_modules through a link: without a cache of its own one server deletes the packages of another
  server: { port: 5173, strictPort: true, hmr: false, proxy: onlineProxy, watch: { ignored: UNWATCHED } },
  optimizeDeps: { include: ['three', 'three-mesh-bvh', 'postprocessing', 'n8ao'] }, // pre-bundled so a new import never reloads open pages
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
}));
