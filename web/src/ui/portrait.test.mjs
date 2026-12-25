// The kept picture of your character (src/ui/portrait.ts): shown only while it still is what the look looks like, and the
// step that makes it counts as passed also where no picture could be made or kept.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, mock, test } from 'node:test';
import { FIRST, lookCode } from '../../shared/look.mjs';

registerHooks({ resolve: (name, context, next) => next(/^\.\.?\//.test(name) && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });

/** The browser's storage, with room for `most` characters. */
class Storage {
  kept = new Map();
  most = Infinity;
  getItem = (k) => this.kept.get(k) ?? null;
  setItem(k, v) {
    if (v.length > this.most) throw new Error('QuotaExceededError');
    this.kept.set(k, v);
  }
}
globalThis.FileReader = class {
  readAsDataURL(blob) {
    this.result = blob;
    queueMicrotask(() => this.onload());
  }
};
const PICTURE = `data:image/webp;base64,${'A'.repeat(4000)}`;
const canvas = { toBlob: (done) => done(PICTURE) };

let n = 0;
let portrait;
/** The page opened again: what the module remembers is gone, the storage stays. */
const again = async () => (portrait = await import(`./portrait.ts?${n++}`));
beforeEach(async () => {
  globalThis.localStorage = new Storage();
  await again();
});
const other = { ...FIRST, skin: (FIRST.skin + 1) % 3 };

test('kept for the next visit, one for everyday clothes and one for combat gear', async () => {
  assert.equal(portrait.portraitSeen(), false);
  await portrait.keepPortrait(FIRST, true, canvas);
  await again();
  assert.equal(portrait.portraitSeen(), true);
  assert.equal(portrait.portraitOf(FIRST, true), PICTURE);
  assert.equal(portrait.portraitOf(FIRST, false), null, 'no picture in combat gear yet');
});

test('another look, or an old picture, is drawn afresh', async (t) => {
  await portrait.keepPortrait(FIRST, true, canvas);
  assert.notEqual(lookCode(other), lookCode(FIRST));
  assert.equal(portrait.portraitOf(other, true), null);
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 4 * 24 * 3600 * 1000 });
  t.after(() => mock.timers.reset());
  assert.equal(portrait.portraitOf(FIRST, true), null);
  assert.equal(portrait.portraitSeen(), true, 'the step was passed all the same');
});

test('no graphics chip for the figure: the step is passed, without a picture', async () => {
  await portrait.keepPortrait(FIRST, false, null);
  await again();
  assert.equal(portrait.portraitSeen(), true);
  assert.equal(portrait.portraitOf(FIRST, false), null);
});

test('no room for a picture: it shows on this visit, and the next one knows the step was passed', async () => {
  localStorage.most = 500;
  await portrait.keepPortrait(FIRST, true, canvas);
  assert.equal(portrait.portraitOf(FIRST, true), PICTURE);
  await again();
  assert.equal(portrait.portraitOf(FIRST, true), null);
  assert.equal(portrait.portraitSeen(), true);
});

test('something else under the key, or a link in place of a picture, shows nothing', async () => {
  const key = 'briel.portrait.day';
  for (const odd of ['', 'null', '[]', '{"v":1}', 'not json', JSON.stringify({ v: 1, look: lookCode(FIRST), at: Date.now(), url: 'https://example.invalid/a.png' })]) {
    localStorage.kept.set(key, odd);
    await again();
    assert.equal(portrait.portraitOf(FIRST, true), null, odd);
  }
});
