// The slideshow behind the start screen and the other pages (public/slides/slides.js): each picture only on the days it
// fits, by the same calendar as the game, and every picture there with a caption in both languages.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { firstAdvent, marketOn } from '../../shared/calendar.mjs';

const PUBLIC = fileURLToPath(new URL('../../public', import.meta.url));
const code = readFileSync(`${PUBLIC}/slides/slides.js`, 'utf8');

/** A piece of a page, as far as the slideshow uses one. */
class Piece {
  constructor() {
    Object.assign(this, { children: [], style: {}, dataset: {}, attrs: {}, classList: { toggle() {} }, complete: true, textContent: '' });
  }
  get firstChild() {
    return this.children[0];
  }
  append(...more) {
    this.children.push(...more);
  }
  setAttribute(name, value) {
    this.attrs[name] = value;
  }
  addEventListener() {}
  getClientRects() {
    return [];
  }
}

/** The slides a visitor gets at noon in Brussels on a day: [{ src, focus, caption }]. */
function shown(y, m, d, lang = 'nl') {
  const at = Date.UTC(y, m - 1, d, 11);
  const root = new Piece(), html = new Piece();
  html.lang = lang;
  const window = {
    document: {
      documentElement: html, hidden: false,
      createElement: () => new Piece(),
      querySelector: () => null,
      querySelectorAll: () => [root],
    },
    Date: class extends Date {
      constructor(...a) {
        super(...(a.length ? a : [at]));
      }
    },
    matchMedia: () => ({ matches: true }),
    MutationObserver: class {
      observe() {}
    },
    setTimeout: () => 0,
    clearTimeout() {},
  };
  vm.runInNewContext(code, window);
  const figures = root.children.filter((c) => c.firstChild && 'objectPosition' in c.firstChild.style);
  const dots = root.children.at(-1).children.find((c) => c.className === 'slides-dots').children;
  return figures.map((f, i) => ({
    src: (f.firstChild.srcset ?? f.firstChild.dataset.srcset).match(/^(\S+)-1280\.webp 1280w, \1-2560\.webp 2560w$/)[1],
    focus: f.firstChild.style.objectPosition,
    caption: dots[i].attrs['aria-label'].replace(/^[^:]*: /, ''),
  }));
}
/** Every day of a year as [month, day]. */
const days = (y) => Array.from({ length: (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 864e5 }, (_, i) => new Date(Date.UTC(y, 0, 1 + i))).map((t) => [t.getUTCMonth() + 1, t.getUTCDate()]);
const names = (list) => list.map((s) => s.src);

test('the slides of each kind of day: enough of them, none twice, no more dots than a phone has room for', () => {
  for (const y of [2026, 2027, 2028]) for (const [m, d] of days(y)) {
    const list = names(shown(y, m, d));
    // The green half of the year waits for its own pictures; until then it has the rooms that fit all year.
    const least = m * 100 + d >= 420 && m * 100 + d < 1110 ? 2 : 8;
    assert.ok(list.length >= least && list.length <= 16, `${y}-${m}-${d}: ${list.length} slides`);
    assert.equal(new Set(list).size, list.length, `${y}-${m}-${d}: one twice`);
  }
});

test('the Christmas market and the tree only while they stand, by the game\'s own calendar', () => {
  // Those that come with the market or with Christmas are on 20 December and not on 10 February.
  const plain = new Set(names(shown(2027, 2, 10)));
  const eve = names(shown(2026, 12, 20)).filter((s) => !plain.has(s)), kings = names(shown(2027, 1, 6)).filter((s) => !plain.has(s));
  const market = eve.filter((s) => !kings.includes(s));
  assert.ok(market.length && kings.length, 'some of each');
  for (const y of [2026, 2027, 2028, 2029, 2033]) for (const [m, d] of days(y)) {
    const list = names(shown(y, m, d)), [am, ad] = firstAdvent(y);
    const lights = m === 1 ? d <= 6 : m * 100 + d >= am * 100 + ad;
    for (const s of market) assert.equal(list.includes(s), marketOn({ y, m, d }), `${s} on ${y}-${m}-${d}`);
    for (const s of kings) assert.equal(list.includes(s), lights, `${s} on ${y}-${m}-${d}`);
  }
});

test('no bare winter in summer and no leaves in winter', () => {
  const june = names(shown(2027, 6, 21)), february = names(shown(2027, 2, 10));
  const green = june.filter((s) => !february.includes(s)), winter = february.filter((s) => !june.includes(s));
  assert.ok(winter.length >= 4);
  for (const [m, d] of days(2027)) {
    const list = names(shown(2027, m, d));
    assert.ok(!(list.some((s) => green.includes(s)) && list.some((s) => winter.includes(s))), `both on ${m}-${d}`);
  }
});

test('every picture is there in both sizes, with a focus and a caption in Dutch and in English', () => {
  const seen = new Map();
  for (const [m, d] of [[1, 2], [2, 10], [6, 21], [12, 20]]) for (const lang of ['nl', 'en']) for (const s of shown(2027, m, d, lang)) {
    const had = seen.get(s.src) ?? {};
    seen.set(s.src, { ...had, [lang]: s.caption, focus: s.focus });
  }
  assert.ok(seen.size >= 16);
  for (const [src, s] of seen) {
    for (const size of [1280, 2560]) assert.ok(existsSync(`${PUBLIC}${src}-${size}.webp`), `${src}-${size}.webp`);
    assert.match(s.focus, /^\d{1,3}% \d{1,3}%$/, src);
    assert.ok(s.nl && s.en && s.nl !== 'undefined' && s.en !== 'undefined' && s.nl !== s.en, `${src}: its captions`);
  }
});
