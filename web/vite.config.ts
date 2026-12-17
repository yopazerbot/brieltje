import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

/**
 * Files worth compressing; images are compressed already. So are the KTX2 textures (brotli takes
 * 0.1 % off them); the texture transcoder's .wasm goes from 527 to 204 KB.
 */
const PACK = /\.(js|css|html|json|svg|txt|hdr|glb|wasm)$/;

/**
 * After the build, a brotli copy (.br) next to every file it shrinks by at least a tenth.
 * server.mjs sends that copy to browsers that accept it: the sky photo goes from 5.5 to
 * 2.9 MB, the character model from 1.6 to 0.25 MB.
 */
function brotli(): Plugin {
  let out = 'dist';
  return {
    name: 'brotli',
    apply: 'build',
    configResolved(config) {
      out = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
      for (const file of walk(out)) {
        if (!PACK.test(file)) continue;
        const raw = readFileSync(file);
        const packed = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
        if (packed.length < raw.length * 0.9) writeFileSync(`${file}.br`, packed);
      }
    },
  };
}

/**
 * The brand's colours, fonts and shapes (src/brand.css) for the pages outside the game too (legal,
 * game night, pairing, admin): the game bundles the file, and this serves the same file as /brand.css,
 * so there is one copy to change. In dev it is read on each request; the build writes it to dist/.
 */
function brandCss(): Plugin {
  const src = resolve(import.meta.dirname, 'src/brand.css');
  return {
    name: 'brand-css',
    configureServer(server) {
      server.middlewares.use('/brand.css', (_req, res) => {
        res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.end(readFileSync(src));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'brand.css', source: readFileSync(src) });
    },
  };
}

export default defineConfig({
  plugins: [brotli(), brandCss()],
  // The build a report from the game names (src/ui/report.ts, the only module that reads it, so no other part's name
  // changes with it): the commit Railway built from, and the minute of the build.
  define: { __BRIEL_BUILD__: JSON.stringify(`${(process.env.RAILWAY_GIT_COMMIT_SHA ?? '').slice(0, 7) || 'local'}.${new Date().toISOString().slice(0, 16)}`) },
  // The game, and the split screen (/splitscreen: up to four copies of it on one page, src/splitscreen/).
  // The lazy parts' names are `name.hash.js` (they were `name-hash.js` until 21 Nov 2026): on that day browsers kept the
  // app's page for hours under some of the old names (server/paths.mjs namesFile), and a new name is never in a cache.
  build: {
    rolldownOptions: {
      input: { index: resolve(import.meta.dirname, 'index.html'), splitscreen: resolve(import.meta.dirname, 'splitscreen/index.html') },
      output: { chunkFileNames: 'assets/[name].[hash].js' },
    },
  },
  server: {
    port: 5173,
    // Multiplayer and login go to the Node server (npm start) on port 8080.
    proxy: {
      // Keep the browser's Host header: the server checks it against Origin.
      '/api': { target: `http://localhost:${process.env.API_PORT || 8080}`, changeOrigin: false },
      '/ws': { target: `ws://localhost:${process.env.API_PORT || 8080}`, ws: true, changeOrigin: false },
    },
  },
});
