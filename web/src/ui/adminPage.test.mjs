// The admin page's script (public/admin/admin.js) with a server that is away for a moment: what it says, what it leaves alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openPage } from './fakePage.mjs';

const EVENT = { place: 'The hall', date: '2027-02-20', doors: '17:00', parts: [{ from: '18:00', until: '20:00', pcs: 20 }, { from: '20:30', until: '23:30', pcs: 20 }], open: true };
const night = () => ({ event: EVENT, entries: [], mail: true, invite: { due: 0, sent: 0 } });
/** The server's answers while all is well, as far as the page needs them to go on. */
const WELL = {
  '/api/admin/interest': { entries: [], storage: 'bucket' }, '/api/admin/feedback': { rows: [] }, '/api/admin/feedback/reports': { rows: [] }, '/api/admin/audit?limit=1000': { log: [] },
  '/api/admin/accounts': { accounts: [] }, '/api/admin/homes': { rows: [] }, '/api/admin/boards': { reserved: [] },
  '/api/admin/private': { opened: [], failed: [] }, '/api/admin/passkeys': { passkeys: [] }, '/api/admin/rooms': { rooms: [] },
};
const well = (path) => ({ body: path === '/api/admin/gamenight' ? night() : WELL[path] ?? {} });
const open = (answer, hash) => openPage('admin', ['admin/gameNames.js', 'admin/admin.js'], { answer, hash });

test("the night's details can't be typed or saved before they are loaded, and the page says that they aren't", async () => {
  let away = true;
  const p = await open((path) => (away && path === '/api/admin/gamenight' ? { status: 502 } : well(path)), '#gamenight');
  assert.equal(p.$('gn-save').disabled, true);
  assert.equal(p.$('gn-place').disabled, true);
  const note = p.$('panel-gamenight').querySelector('.missing');
  assert.match(note.textContent, /^Couldn't load/);
  away = false;
  await note.querySelector('button').act('click');
  assert.equal(p.$('panel-gamenight').querySelector('.missing'), null);
  assert.equal(p.$('gn-save').disabled, false);
  assert.equal(p.$('gn-place').value, 'The hall');
  assert.equal(p.$('gn-from2').value, '20:30');
});

test('every section says when it could not load, once, and one press asks again for all it misses', async () => {
  const paths = { signups: ['interest'], feedback: ['feedback', 'feedback/reports'], logins: ['audit?limit=1000'], accounts: ['accounts', 'homes'], homes: ['homes'], security: ['mfa', 'sessions', 'passkeys'], online: ['rooms'] };
  for (const [tab, miss] of Object.entries(paths)) {
    let away = true;
    const p = await open((path) => (away && miss.some((m) => path === `/api/admin/${m}`) ? null : well(path)), `#${tab}`);
    const notes = () => p.document.querySelector(`[data-panel="${tab}"]`).querySelectorAll('.missing');
    assert.equal(notes().length, 1, tab);
    away = false;
    p.asked.length = 0;
    await notes()[0].querySelector('button').act('click');
    assert.equal(notes().length, 0, tab);
    for (const m of miss) assert.ok(p.asked.includes(`GET /api/admin/${m}`), `${tab}: ${m} asked again`);
  }
});

test('a stream that is refused for a moment comes back without drawing over what is typed, on the same tab', async () => {
  let up = true;
  const p = await open((path) => (up ? well(path) : { status: 502 }), '#gamenight');
  const place = p.$('gn-place');
  place.value = 'Another hall';
  await place.act('input');
  up = false;
  p.streams[0].refuse();
  await p.wait(3000);
  await p.wait(3000);
  assert.equal(p.$('app').hidden, false, 'no login form for a server that is away');
  assert.equal(p.streams.length, 1);
  up = true;
  await p.wait(3000);
  assert.equal(p.streams.length, 2, 'the stream again');
  assert.equal(place.value, 'Another hall');
  assert.ok(p.asked.filter((a) => a === 'GET /api/admin/gamenight').length > 1, 'the registrations came again');
});

test('a stream that is refused because the session is over brings the login form', async () => {
  let session = true;
  const p = await open((path) => (session ? well(path) : { status: 401 }), '#logins');
  session = false;
  p.streams[0].refuse();
  await p.wait(3000);
  assert.equal(p.$('login').hidden, false);
  assert.equal(p.$('app').hidden, true);
});

test('the control panel calls Attack and defend by its name: played, starting and next', async () => {
  for (const [host, said] of [
    [{ mode: { kind: 'flag', phase: 'playing', ms: 60_000, flag: { assault: { round: 1 } } } }, /Now: Attack and defend/],
    [{ mode: { kind: 'flag', phase: 'playing', ms: 60_000, flag: {} } }, /Now: Steal the flag/],
    [{ mode: { kind: 'free' }, countdown: { kind: 'assault', ms: 5000 } }, /Starting now: Attack and defend/],
    [{ mode: { kind: 'free' }, programme: [{ kind: 'assault' }], next: 0 }, /Next on the programme: Attack and defend/],
  ]) {
    const p = await open((path) => (path === '/api/host' ? { body: host } : well(path)), '#night');
    assert.match(p.$('night-status').textContent, said);
  }
});
