// What the check before a push finds in the commits that are about to go public (tools/dev/before_push.mjs), in a repository
// of its own with one bad commit of each kind. The words are put together here, so this file holds none of them.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

const TOOL = new URL('../../tools/dev/before_push.mjs', import.meta.url);
const skip = existsSync(TOOL) ? false : 'the tools are not here';

test('every commit is read, not only what is left at the end', { skip }, async (t) => {
  const { readCommits } = await import(TOOL);
  const dir = mkdtempSync(join(tmpdir(), 'briel-push-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=none', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const commit = (message, files) => {
    for (const [f, s] of Object.entries(files)) mkdirSync(dirname(join(dir, f)), { recursive: true }), writeFileSync(join(dir, f), s);
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', message);
    return git('rev-parse', '--short', 'HEAD').trim();
  };
  git('init', '-q', '-b', 'main');
  commit('Start', { 'a.md': 'one\n' });
  const base = git('rev-parse', 'HEAD').trim();
  const found = () => readCommits(base, 'HEAD', git);

  commit('Zombies: a second wave\n\nWhat was asked, and what it does now.', { 'a.md': 'one\ntwo\n', 'web/src/b.ts': 'const n = 1;\n', 'x.png': 'archi' + 'tect\n' });
  assert.deepEqual(found(), [], 'nothing wrong: nothing said');

  const word = 'archi' + 'tect';
  const c1 = commit('Docs: more', { 'a.md': `one\ntwo\nby the ${word}\n` });
  commit('Docs: out again', { 'a.md': 'one\ntwo\n' });
  assert.deepEqual(found(), [`${c1} a.md: "${word}"`], 'taken out later, public all the same');

  const c2 = commit(`House: as the ${word} had it\n\nFor ${'Ma' + 'xim'}.`, {});
  assert.deepEqual(found().slice(1), [`${c2} message: "${word}"`, `${c2} message: "${'Ma' + 'xim'}"`]);

  const c3 = commit('Server: a key', { 'web/k.mjs': `const a = 1;\r\n// ${'-----BEGIN '}PRIVATE KEY-----\nconst u = '${'postgres'}://me:hush@db.example.org/x';\n` });
  assert.deepEqual(found().slice(3), [`${c3} web/k.mjs: a Windows line end`, `${c3} web/k.mjs: looks like a key or a password`]);

  const c4 = commit('Pictures', { 'images/p.png': '\0\x01', 'source/n.txt': 'x\n' });
  assert.deepEqual(found().slice(5).sort(), [`${c4} source/n.txt: a private folder`, 'images/p.png: a private folder', 'source/n.txt: a private folder'].sort());

  // a merge: what it brings in is read as well
  git('checkout', '-q', '-b', 'side', base);
  commit('Side: fine', { 'c.md': 'c\n' });
  git('merge', '-q', '--no-ff', '--no-commit', 'main');
  writeFileSync(join(dir, 'd.md'), `the ${word}\n`);
  git('add', '-A');
  git('commit', '-q', '-m', 'Merge');
  assert.ok(found().includes(`${git('rev-parse', '--short', 'HEAD').trim()} d.md: "${word}"`));
});
