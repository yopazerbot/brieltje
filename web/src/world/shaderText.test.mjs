// Every text of three.js' shaders that our code looks for (world/shaderText.ts), held against the installed three.js: a text
// that is gone is replaced by nothing without a word, and the surface goes without its look. Read from the source files
// themselves, so a new place is in here by itself.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as DEV from 'three';
import { lean } from '../../leanThree.ts';

const SRC = fileURLToPath(new URL('../', import.meta.url));
/** The source files with anything of a shader in them: [the path from src/, the text]. */
const files = readdirSync(SRC, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.ts'))
  .map((f) => [f, readFileSync(SRC + f, 'utf8')]).filter(([, s]) => /gl_|#include <|fragmentShader|vertexShader|ShaderChunk/.test(s));

/** three.js as the build changes it (web/leanThree.ts): what the live game runs. */
async function live() {
  const from = fileURLToPath(new URL('../../node_modules/three/build/', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'shader-text-'));
  try {
    copyFileSync(join(from, 'three.core.js'), join(dir, 'three.core.js'));
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    writeFileSync(join(dir, 'three.module.js'), lean(readFileSync(join(from, 'three.module.js'), 'utf8')));
    return await import(pathToFileURL(join(dir, 'three.module.js')).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const kinds = [['npm run dev', DEV], ['the build', await live()]].map(([name, THREE]) => ({
  name, chunks: THREE.ShaderChunk, programs: Object.values(THREE.ShaderLib).flatMap((l) => [l.vertexShader, l.fragmentShader]),
}));

const STRING = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|` + '`(?:[^`\\\\$]|\\\\.|\\$(?!\\{))*`';
const REGEX = String.raw`\/(?![*\/])(?:[^\/\\\n\[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*`;
const value = (literal) => Function(`return ${literal}`)();

/** What a file looks for: [the line, the text or pattern], from the text itself or a constant of that file (a name from a list or an argument isn't followed). */
function looksFor(source) {
  const found = [];
  const line = (at) => source.slice(0, at).split('\n').length;
  const add = (m, arg) => {
    if (!/^[\w$.]+$/.test(arg)) return found.push([line(m.index), value(arg)]);
    const own = new RegExp(String.raw`\bconst ${arg.replaceAll('$', '\\$')}(?:: \w+)? = (\/\* glsl \*\/ )?(${STRING}|${REGEX});`).exec(source);
    if (own?.[1]) return undefined; // a piece of our own shader
    if (own) found.push([line(m.index), value(own[2])]);
  };
  for (const m of source.matchAll(new RegExp(String.raw`\.(?:replace|replaceAll|indexOf|split|includes)\(\s*(${STRING}|${REGEX}|[A-Za-z_$][\w$.]*)\s*[,)]`, 'g'))) add(m, m[1]);
  for (const m of source.matchAll(new RegExp(String.raw`mustReplace\(\s*[\w$.]+,\s*(${STRING}|${REGEX}|[A-Za-z_$][\w$.]*),`, 'g'))) add(m, m[1]);
  return found;
}

/** Not one word, nor a pattern for the ends of a name: those are looked for in names of things. */
const isShader = (text) => (typeof text === 'string' ? !/^\W*\w*\W*$/.test(text) || text.endsWith('(') : !/^\/\^|\$\/$/.test(String(text)));

/** What those files look for in a text of our own or in a name, not in three.js. A new text of three.js never belongs in here. */
const OURS = [
  '// tone mapping', '// color space', 'uniform sampler2D tDiffuse;', // the picture's last step (src/grade.ts)
  'if (vLayer > 9.5 && cPic.a * (1.0 + 0.3 * max(0.0, log2(max(cPx.x, cPx.y)))) < 0.42) discard;', '/vec3 cEye = [^;]+;/', // the crowd's colours (world/crowd.ts)
  'airHaze(', 'airTone(', // world/airHaze.ts
  'uniform sampler2D meadowNoise;', 'vec4 gs = vec4(', 'diffuseColor.rgb *= mix(0.86, 1.1, gs.b);', // the ground (world/groundShade.ts)
  'varying vec2 vAt;\n// Taken inside', // the figures' sizes (world/beach.ts, world/ward.ts)
  'varying float vY;', 'vY = w.y - gtBase;', // world/grassTufts.ts
  'gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 60000.0 ) );', // the wet's ceiling (world/wetGround.ts, world/glassLook.ts)
  'float scFar = 1.0;', 'float scIn = ', 'if ( scIn > 0.0 ) scFar = mix( 1.0, ', 'scLit = mix( scLit, scFar, scOut );', // world/sunShadow.ts
  '// other cut-outs', // where a set of rooms puts cut-outs of its own (world/cafeRoomsLook.ts)
  '_fine.glb', // a file's name (world/houseFine.ts)
];

for (const { name: kind, chunks, programs } of kinds) {
  test(`${kind}: every chunk of three.js that our code names is there, and every one it puts something in is in a program`, () => {
    let n = 0;
    for (const [file, source] of files) {
      for (const [, name] of source.matchAll(/#include <(\w+)>/g)) assert.ok(name in chunks, `${file}: three.js has no <${name}>`);
      for (const [line, text] of looksFor(source)) {
        if (typeof text !== 'string' || !/^#include <\w+>$/.test(text)) continue;
        n++;
        assert.ok(programs.some((p) => p.includes(text)), `${file}:${line}: ${text} is in none of three.js' programs`);
      }
    }
    assert.ok(n > 600, `${n} places found: the search itself is broken`);
  });

  test(`${kind}: every finer text that our code looks for is in three.js, or is known to be our own`, () => {
    const all = [...Object.values(chunks), ...programs];
    const gone = [], ours = new Set();
    for (const [file, source] of files) {
      for (const [line, text] of looksFor(source)) {
        if (!isShader(text) || all.some((t) => (typeof text === 'string' ? t.includes(text) : text.test(t)))) continue;
        if (OURS.includes(String(text))) ours.add(String(text));
        else gone.push(`${file}:${line}: ${text}`);
      }
    }
    assert.deepEqual(gone, [], 'gone from three.js (or a new text of our own: then into OURS)');
    assert.deepEqual(OURS.filter((o) => !ours.has(o)), [], 'no longer looked for: out of OURS');
  });

  test(`${kind}: and in the very chunk it is looked for in`, () => {
    let n = 0;
    const inChunk = (file, name, text) => {
      n++;
      assert.ok(typeof text === 'string' ? chunks[name].includes(text) : text.test(chunks[name]), `${file}: <${name}> has no ${text}`);
    };
    for (const [file, source] of files) {
      for (const [, name, text] of source.matchAll(new RegExp(String.raw`ShaderChunk\.(\w+)(?:\.\w+\(|,)\s*(${STRING}|${REGEX})`, 'g'))) if (isShader(value(text)) && !OURS.includes(value(text))) inChunk(file, name, value(text));
      for (const [, name, uv] of source.matchAll(/\boffset\('(\w+)', '(\w+)'\)/g)) inChunk(file, name, uv); // (world/wind.ts rustle)
    }
    assert.ok(n > 15, `${n} places found: the search itself is broken`);
  });
}

test('a text that is gone: an error in development, one warning in the live game', async (t) => {
  registerHooks({
    load: (url, ctx, next) => (url.includes('shaderText.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8')).replaceAll('import.meta.env', `({ DEV: ${!url.includes('live')} })`) } : next(url, ctx)),
  });
  const dev = await import('./shaderText.ts');
  assert.equal(dev.mustReplace('a b a', 'a', 'c', 'x'), 'c b a');
  assert.equal(dev.mustReplace('a b a', /b\s/, '', 'x'), 'a a');
  assert.throws(() => dev.mustReplace('a b a', 'd', 'c', 'the relief'), /the relief/);
  assert.throws(() => dev.mustReplace('a b a', /d/, 'c', 'the relief'), /the relief/);
  const live = await import('./shaderText.ts?live');
  const said = t.mock.method(console, 'warn', () => {});
  for (let i = 0; i < 3; i++) assert.equal(live.mustReplace('a b a', 'd', 'c', 'the relief'), 'a b a');
  assert.equal(said.mock.callCount(), 1);
});
