// Your own sign-up from the link in a mail, on both sign-up pages (public/inschrijven, public/interested): "doesn't exist
// (any more)" only when the server says so. A server that is away or busy gives a way to try again.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openPage } from './fakePage.mjs';

const TOKEN = 'a'.repeat(32);
const NIGHT = { place: '', date: '', doors: '', parts: [], open: true };
const pages = {
  inschrijven: { own: '/api/gamenight/7', body: { firstName: 'Ann', lastName: 'Peeters', email: 'ann@example.org', part: 1, role: 'player', status: 'confirmed', event: NIGHT }, shown: (p) => p.$('own-who').textContent },
  interested: { own: '/api/interest/7', body: { name: 'Ann Peeters', email: 'ann@example.org', when: [], party: 1, files: [] }, shown: (p) => p.$('own-body').textContent },
};
const langs = { nl: [/bestaat niet \(meer\)/, /Dat lukte niet/], en: [/doesn't exist \(any more\)/, /That didn't work/] };

for (const [dir, { own, body, shown }] of Object.entries(pages)) {
  // (the game night's page is in Dutch only)
  for (const lang of dir === 'inschrijven' ? ['nl'] : ['nl', 'en']) {
    const [gone, failed] = langs[lang];
    const open = (first, hash = '') => {
      const s = { now: first };
      return openPage(dir, [`${dir}/${dir}.js`], { hash: `#mine=7.${TOKEN}${hash}`, storage: { 'briel.lang': lang }, answer: (path) => (path === own ? s.now : { body: NIGHT }) }).then((p) => Object.assign(p, { s }));
    };
    test(`${dir}, ${lang}: gone only when the server says so`, async () => {
      for (const status of [403, 404]) {
        const p = await open({ status });
        assert.match(p.$('own-err').textContent, gone);
        assert.equal(p.$('own-again').hidden, true);
      }
      for (const away of [null, { status: 429 }, { status: 502 }]) {
        const p = await open(away);
        assert.match(p.$('own-err').textContent, failed);
        assert.equal(p.$('own-err').hidden, false);
        assert.equal(p.$('own-again').hidden, false);
        p.s.now = { body };
        await p.$('own-again').act('click');
        await p.still();
        assert.equal(p.$('own-err').hidden, true);
        assert.equal(p.$('own-again').hidden, true);
        assert.match(shown(p), /Ann Peeters/);
      }
    });
  }
}

test("the mail's green button is answered at the next try, once", async () => {
  let up = false;
  const p = await openPage('inschrijven', ['inschrijven/inschrijven.js'], {
    hash: `#mine=7.${TOKEN}&antwoord=ja`,
    answer: (path) => (path === '/api/gamenight' ? { body: NIGHT } : up ? { body: pages.inschrijven.body } : { status: 503 }),
  });
  const replies = () => p.asked.filter((a) => a === 'POST /api/gamenight/7/reply').length;
  assert.equal(replies(), 0);
  up = true;
  await p.$('own-again').act('click');
  await p.still();
  assert.equal(replies(), 1);
  assert.match(p.$('own-banner').textContent, /je komt/);
});
