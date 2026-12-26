import { defineConfig } from 'vite';
import versionAssets from './tools/deploy/version-assets.mjs';
import { onlineProxy } from './server/dev_proxy.mjs';
import { propsStamp } from './tools/props_stamp.mjs';
export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',   // the build runs from any folder
  define: command === 'build' ? { __PROPS_STAMP__: JSON.stringify(propsStamp(import.meta.dirname)) } : {}, // phones: do the finished props belong to this state? (src/world/props/ready.js)
  plugins: [versionAssets()], // build only: ?v=<content hash> on every file of public/
  cacheDir: './.vitecache', // copies of this folder share node_modules through a link: without a cache of its own one server deletes the packages of another
  server: { port: 5173, strictPort: true, hmr: false, proxy: onlineProxy, watch: { ignored: ['**/tools/**', '**/docs/**', '**/.shots/**'] } },
  optimizeDeps: { include: ['three', 'three-mesh-bvh', 'postprocessing', 'n8ao'] }, // pre-bundled so a new import never reloads open pages
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
}));
