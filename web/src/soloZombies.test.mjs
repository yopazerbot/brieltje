import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Zombies alone that doesn't start says so (main.ts startSolo, soloFailed): it failed without a word, and the button did nothing.
const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');
const words = readFileSync(new URL('./i18n.ts', import.meta.url), 'utf8');
const body = (head) => {
  const at = main.indexOf(head);
  assert.ok(at > 0, head);
  return main.slice(at, main.indexOf('\n}\n', at));
};

test('wherever it is started, a failure is heard', () => {
  const calls = main.split('\n').filter((l) => /(?<!function )\bstartSolo\(/.test(l));
  assert.equal(calls.length, 2, calls.join('\n'));
  for (const l of calls) assert.match(l, /startSolo\([^()]*\)\.catch\(soloFailed\);/);
});

test('said to the player in both languages, told as a fault, and what had begun of it ends', () => {
  const failed = body('function soloFailed(e: unknown): void {');
  for (const does of ["tellFault('Zombies alone failed', e);", "chat.system(() => t('z.soloFailed'))", 'stopSolo();']) assert.ok(failed.includes(does), does);
  assert.equal(words.split("  'z.soloFailed': ").length - 1, 2);
});

test('a village that won\'t load has said so itself: one line, not two', () => {
  const start = body('async function startSolo(id: string): Promise<void> {');
  assert.match(start, /if \(!\(await loadVillage\(true\)\.then\(\(\) => true, \(\) => false\)\)\) return;/);
  assert.match(start, /\} finally \{\n {6}soloStarting = false;/); // or the button would do nothing ever after
});
