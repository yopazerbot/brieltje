// The page's types of what it shares with the server: every shared/*.mjs that has a .d.mts declares all it exports there, and
// nothing it doesn't export. What is missing the page can't use without an error, and nobody is told when its arguments
// change. Run: node --test shared/declared.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('./', import.meta.url);

test('every export of a shared file with types is in them, and nothing else', async () => {
  const wrong = [];
  let files = 0;
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))) {
    const types = new URL(f.replace(/\.mjs$/, '.d.mts'), DIR);
    if (!existsSync(types)) continue;
    files++;
    const text = readFileSync(types, 'utf8');
    const declared = new Set([...text.matchAll(/^export (?:declare )?(?:const|let|function|class) (\w+)/gm)].map((m) => m[1]));
    for (const [, list] of text.matchAll(/^export \{([^}]*)\}/gm)) for (const name of list.split(',')) if (name.trim()) declared.add(name.trim().split(/\s+as\s+/).at(-1));
    const real = Object.keys(await import(new URL(f, DIR)));
    for (const name of real) if (!declared.has(name)) wrong.push(`${f}: ${name} is not declared`);
    for (const name of declared) if (!real.includes(name)) wrong.push(`${f}: ${name} is declared and not there`);
  }
  assert.ok(files > 50, `${files} files`);
  assert.deepEqual(wrong, []);
});
