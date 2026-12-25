// What the start screen has fetched ahead (src/early.json, src/early.ts): only files of the game itself that are there. A
// name that is gone would be asked for in vain on every visit: run tools/dev/early_files.mjs again.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

const web = resolve(import.meta.dirname, '..');
const list = JSON.parse(readFileSync(resolve(web, 'src/early.json'), 'utf8'));

test('every file fetched ahead is one of the game\'s own', () => {
  const all = [...list.files, ...list.fine];
  assert.ok(list.files.length > 40, 'there is a list');
  assert.equal(new Set(all).size, all.length, 'none twice');
  for (const f of all) {
    assert.match(f, /^\/(models|textures|baked|env|basis)\/[\w./-]+$/, `${f}: a plain file of the page, nothing of the server's`);
    assert.ok(!f.includes('..') && existsSync(resolve(web, 'public', `.${f}`)), `${f} is in public/ (run tools/dev/early_files.mjs again)`);
  }
});

test('nothing of a private home among them', () => {
  const names = JSON.stringify([list.files, list.fine]);
  for (const word of ['inside', 'rooms', 'private', '.enc', 'api']) assert.ok(!names.includes(word), `no "${word}"`);
  for (const c of list.chunks) assert.match(c, /^[\w.-]+$/, `${c}: the name of a piece of the page's own code`);
});
