import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import { leanThree } from './leanThree.ts';

/**
 * Files worth compressing; images are compressed already. So are the KTX2 textures (brotli takes
 * 0.1 % off them); the texture transcoder's .wasm goes from 527 to 204 KB.
 */
const PACK = /\.(js|css|html|json|svg|txt|hdr|glb|wasm)$/;

/**
 * After the build, a brotli copy (.br) next to every file it shrinks by at least a tenth.
 * server.mjs sends that copy to browsers that accept it: the sky photo goes from 5.5 to
 * 2.9 MB, the character model from 1.6 to 0.25 MB. Four at a time, the biggest first (Node keeps four threads
 * for such work): one after the other this was nearly all of a build, over five minutes on this PC.
 */
const PACK_AT_ONCE = 4;
function brotli(): Plugin {
  let out = 'dist';
  return {
    name: 'brotli',
    apply: 'build',
    configResolved(config) {
      out = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
      const files = walk(out).filter((f) => PACK.test(f)).map((file) => ({ file, size: statSync(file).size })).sort((a, b) => b.size - a.size);
      const pack = promisify(brotliCompress);
      let next = 0;
      const packer = async (): Promise<void> => {
        for (let f = files[next++]; f; f = files[next++]) {
          const raw = readFileSync(f.file);
          const packed = await pack(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
          if (packed.length < raw.length * 0.9) writeFileSync(`${f.file}.br`, packed);
        }
      };
      await Promise.all(Array.from({ length: PACK_AT_ONCE }, packer));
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

/**
 * What the start screen has fetched while the player still chooses (src/early.ts), written into the game's page: the files
 * of src/early.json (made by tools/dev/early_files.mjs), and its chunks by the names this build gave them, with the ones
 * they import. A data block, no script: the page's rules for scripts (server.mjs) stay as they are. Not in dev.
 */
function early(): Plugin {
  return {
    name: 'early',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle, chunk, path }) {
        if (!bundle || path !== '/index.html') return;
        const list = JSON.parse(readFileSync(resolve(import.meta.dirname, 'src/early.json'), 'utf8')) as { files: string[]; fine: string[]; chunks: string[] };
        const add = (file: string, to: Set<string>): Set<string> => {
          const c = bundle[file];
          if (c?.type === 'chunk' && !to.has(file)) {
            to.add(file);
            for (const i of c.imports) add(i, to);
          }
          return to;
        };
        const here = chunk ? add(chunk.fileName, new Set()) : new Set<string>(); // the page has these already
        const chunks = new Set<string>();
        for (const name of list.chunks) for (const c of Object.values(bundle)) if (c.type === 'chunk' && c.name === name) add(c.fileName, chunks);
        const files = [...[...chunks].filter((f) => !here.has(f)).map((f) => `/${f}`), ...list.files];
        return [{ tag: 'script', attrs: { type: 'application/json', id: 'early' }, children: JSON.stringify({ files, fine: list.fine }), injectTo: 'body' }];
      },
    },
  };
}

export default defineConfig({
  plugins: [leanThree(), brotli(), brandCss(), early()],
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
