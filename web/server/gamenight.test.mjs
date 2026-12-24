// The game night's sign-ups: parts, one place per address and part, statuses, mails and replies (server/gamenight.mjs).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { GameNight, trapped } from './gamenight.mjs';
import { Mailer } from './mailer.mjs';
import { FileStore } from './store.mjs';

const HOST = 'brieltje.test';

async function setup({ key = 'test-key', fail = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'gn-test-'));
  const store = new FileStore(join(dir, 'data.json'));
  await store.init();
  const mails = [];
  const receipts = [];
  const notices = []; // to the organiser: a player cancelled
  const fetchFn = async (url, opts) => {
    assert.equal(url, 'https://api.resend.com/emails/batch');
    assert.equal(opts.headers.Authorization, `Bearer ${key}`);
    if (fail) return { ok: false, status: 500 };
    // The mail right after a sign-up goes to `receipts`; the rest (the admin's mailings) to `mails`.
    for (const m of JSON.parse(opts.body)) (m.subject.startsWith('We ontvingen') ? receipts : m.to[0] === 'organiser@example.test' && !m.subject.startsWith('[Test]') ? notices : mails).push(m);
    return { ok: true, status: 200 };
  };
  const mailer = new Mailer({ RESEND_API_KEY: key }, fetchFn);
  const gn = new GameNight(store, {
    json: (res, status, data) => void Object.assign(res, { status, data }),
    raw: (res, status, body, headers) => void Object.assign(res, { status, body, headers }),
    notify: 'organiser@example.test',
    readJson: async (req) => {
      if (req.headers.origin !== `http://${HOST}`) throw Object.assign(new Error('Bad origin'), { status: 403 });
      const chunks = [];
      for await (const c of req) chunks.push(c);
      return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    },
    clientKey: (req) => req.ip,
    mailer,
    site: 'https://brieltje.test',
  });
  const call = async (method, path, body, { ip = '192.0.2.1', admin = false, token } = {}) => {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      method, ip, headers: { host: HOST, origin: `http://${HOST}`, ...(token ? { 'x-gamenight-token': token } : {}) },
    });
    const res = {};
    try {
      await gn.handle(req, res, new URL(path, `http://${HOST}`), admin);
    } catch (e) {
      res.status = e.status ?? 500;
    }
    return res;
  };
  // The mail after a sign-up goes after the answer, and its mark after that: let them land before the folder goes.
  const done = () => new Promise((r) => setTimeout(r, 50)).then(() => rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));
  return { gn, store, mails, receipts, notices, call, done };
}

const person = (over = {}) => ({ lastName: 'Peeters', firstName: 'An', email: 'an@example.test', parts: [1], role: 'player', age: true, age16: true, lang: 'nl', ...over });
const tokenOf = (mail) => /#mine=(\d+)\.([\w-]+)/.exec(mail.text).slice(1);

test('the page shows the defaults, and never the PCs or how many signed up', async () => {
  const t = await setup();
  try {
    let r = await t.call('GET', '/api/gamenight');
    assert.equal(r.data.date, '2027-02-20');
    assert.equal(r.data.doors, '17:00');
    assert.match(r.data.place, /^Veerleheem Smetlede/);
    assert.deepEqual(r.data.parts, [{ from: '18:30', until: '20:30' }, { from: '21:00', until: '23:00' }]);
    await t.call('POST', '/api/admin/gamenight/event', { place: 'De zaal', date: '2027-02-20', doors: '17:30', parts: [{ from: '18:30', until: '20:30', pcs: 20 }, { from: '21:00', until: '23:00', pcs: 15 }] }, { admin: true });
    assert.equal((await t.call('POST', '/api/gamenight', person({ parts: [1, 2] }))).status, 200);
    assert.equal((await t.call('POST', '/api/gamenight', person({ email: 'b@example.test', role: 'watcher' }))).status, 200);
    r = await t.call('GET', '/api/gamenight');
    assert.equal(r.data.place, 'De zaal');
    assert.ok(!/pcs|signups/.test(JSON.stringify(r.data)), 'no PCs and no counts on the page');
  } finally {
    await t.done();
  }
});

test('both parts make two entries; one address books one place per part', async () => {
  const t = await setup();
  try {
    const r = await t.call('POST', '/api/gamenight', person({ parts: [2, 1, 1] }));
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.entries.map((e) => e.part), [1, 2]);
    const again = await t.call('POST', '/api/gamenight', person({ email: 'AN@example.test', parts: [2] }));
    assert.equal(again.status, 409);
    assert.deepEqual(again.data, { error: 'duplicate', parts: [2] });
    const list = await t.call('GET', '/api/admin/gamenight', undefined, { admin: true });
    assert.equal(list.data.entries.length, 2);
    assert.ok(list.data.entries.every((e) => e.status === 'received' && !('mailHashes' in e) && !('tokenHash' in e)));
  } finally {
    await t.done();
  }
});

test('a sign-up is checked: parts, role, age, and the admin paths are the admin\'s', async () => {
  const t = await setup();
  try {
    for (const [over, error] of [[{ parts: [] }, 'parts'], [{ parts: [3] }, 'parts'], [{ parts: '1' }, 'parts'], [{ role: 'x' }, 'role'], [{ age: 'yes' }, 'age'], [{ email: 'nope' }, 'email'], [{ firstName: ' ' }, 'firstName']]) {
      const r = await t.call('POST', '/api/gamenight', person(over), { ip: `192.0.2.${10 + error.length}` });
      assert.equal(r.status, 400, error);
      assert.equal(r.data.error, error);
    }
    for (const [m, p] of [['GET', '/api/admin/gamenight'], ['POST', '/api/admin/gamenight/status'], ['POST', '/api/admin/gamenight/mail'], ['POST', '/api/admin/gamenight/remind']]) {
      assert.equal((await t.call(m, p, {})).status, 403, p);
    }
  } finally {
    await t.done();
  }
});

test('statuses, one mailing for every change, a place that comes free', async () => {
  const t = await setup();
  try {
    await t.call('POST', '/api/gamenight', person());
    await t.call('POST', '/api/gamenight', person({ email: 'b@example.test', firstName: '<b>Bo</b>', lang: 'en' }));
    await t.call('POST', '/api/gamenight', person({ email: 'c@example.test' }));
    assert.equal((await t.call('POST', '/api/admin/gamenight/status', { ids: [1], status: 'confirmed' }, { admin: true })).status, 200);
    await t.call('POST', '/api/admin/gamenight/status', { ids: [2], status: 'waitlist' }, { admin: true });
    assert.equal((await t.call('POST', '/api/admin/gamenight/status', { ids: [1], status: 'nope' }, { admin: true })).status, 400);
    let r = await t.call('POST', '/api/admin/gamenight/mail', {}, { admin: true });
    assert.deepEqual(r.data, { ok: true, due: 2, sent: 2 }, 'the one still received gets nothing');
    assert.match(t.mails[0].subject, /bevestigd/);
    assert.match(t.mails[1].subject, /wachtlijst/, 'Dutch only, whatever the page sent');
    assert.ok(t.mails[1].html.includes('&lt;b&gt;Bo&lt;/b&gt;') && !t.mails[1].html.includes('<b>Bo'), 'a name is escaped in the HTML');
    r = await t.call('POST', '/api/admin/gamenight/mail', {}, { admin: true });
    assert.equal(r.data.due, 0, 'nobody twice');
    // Someone confirmed can't come; the first on the waiting list gets the place.
    const [id, token] = tokenOf(t.mails[0]);
    assert.equal((await t.call('POST', `/api/gamenight/${id}/reply`, { answer: 'no' }, { token })).status, 200);
    await t.call('POST', '/api/admin/gamenight/status', { ids: [2], status: 'confirmed' }, { admin: true });
    await t.call('POST', '/api/admin/gamenight/mail', {}, { admin: true });
    assert.match(t.mails[2].subject, /plaats vrijgekomen/);
    // Both parts of one address: one mail, with one link that opens both.
    await t.call('POST', '/api/gamenight', person({ email: 'd@example.test', parts: [1, 2] }));
    await t.call('POST', '/api/admin/gamenight/status', { ids: [4], status: 'confirmed' }, { admin: true });
    await t.call('POST', '/api/admin/gamenight/status', { ids: [5], status: 'waitlist' }, { admin: true });
    r = await t.call('POST', '/api/admin/gamenight/mail', {}, { admin: true });
    assert.deepEqual(r.data, { ok: true, due: 1, sent: 1 }, 'one mail for the two parts');
    assert.match(t.mails[3].subject, /Nieuws over je inschrijving/);
    assert.match(t.mails[3].text, /Deel 1: .*bevestigd[\s\S]*Deel 2: .*wachtlijst/);
    assert.match(t.mails[3].text, /#mine=4\.[\w-]+,5\.[\w-]+/);
  } finally {
    await t.done();
  }
});

test('the reminder is one mail per address with one link for its parts, and the answers come back', async () => {
  const t = await setup();
  try {
    await t.call('POST', '/api/gamenight', person({ parts: [1, 2] }));
    await t.call('POST', '/api/admin/gamenight/status', { ids: [1, 2], status: 'confirmed' }, { admin: true });
    let r = await t.call('POST', '/api/admin/gamenight/remind', {}, { admin: true });
    assert.deepEqual(r.data, { ok: true, due: 1, sent: 1 }, 'one mail for both parts');
    assert.equal((await t.call('POST', '/api/admin/gamenight/remind', {}, { admin: true })).data.due, 0, 'not again within 12 hours');
    const pairs = /#mine=([\w.,-]+)/.exec(t.mails[0].text)[1].split(',').map((x) => x.split('.'));
    assert.deepEqual(pairs.map((x) => x[0]), ['1', '2']);
    assert.equal((await t.call('POST', '/api/gamenight/2/reply', { answer: 'no' }, { token: pairs[1][1] })).status, 200, 'the second secret opens part 2');
    assert.equal((await t.call('GET', '/api/gamenight/2', undefined, { token: pairs[1][1] })).data.status, 'cancelled');
    const [id, token] = tokenOf(t.mails[0]);
    assert.equal(id, '1');
    assert.equal((await t.call('GET', `/api/gamenight/${id}`, undefined, { token })).data.status, 'confirmed');
    assert.equal((await t.call('POST', `/api/gamenight/${id}/reply`, { answer: 'maybe' }, { token })).status, 400);
    assert.equal((await t.call('POST', `/api/gamenight/${id}/reply`, { answer: 'yes' }, { token })).status, 200);
    assert.equal((await t.call('GET', `/api/gamenight/${id}`, undefined, { token })).data.reply, 'yes');
    assert.equal((await t.call('POST', '/api/gamenight/2/reply', { answer: 'no' }, { token })).status, 404, 'one entry\'s secret opens no other');
    assert.equal((await t.call('GET', '/api/gamenight/1', undefined, { token: 'x'.repeat(24) })).status, 404);
  } finally {
    await t.done();
  }
});

test('part 2 is 16+: it needs its own tick', async () => {
  const t = await setup();
  try {
    assert.equal((await t.call('POST', '/api/gamenight', person({ parts: [2], age16: false }))).status, 400);
    assert.equal((await t.call('POST', '/api/gamenight', person({ parts: [1], age16: false }))).status, 200, 'part 1 alone needs only the first tick');
    assert.equal((await t.call('POST', '/api/gamenight', person({ parts: [2] }))).status, 200);
  } finally {
    await t.done();
  }
});

test('cancelling keeps the sign-up, as cancelled, and the address can sign up again', async () => {
  const t = await setup();
  try {
    const r = await t.call('POST', '/api/gamenight', person());
    const { id, token } = r.data.entries[0];
    assert.equal((await t.call('DELETE', `/api/gamenight/${id}`, {}, { token: 'y'.repeat(24) })).status, 404);
    assert.equal((await t.call('DELETE', `/api/gamenight/${id}`, {}, { token })).status, 200);
    const list = await t.call('GET', '/api/admin/gamenight', undefined, { admin: true });
    assert.equal(list.data.entries.length, 1);
    assert.equal(list.data.entries[0].status, 'cancelled');
    assert.equal((await t.call('GET', `/api/gamenight/${id}`, undefined, { token })).data.status, 'cancelled');
    assert.equal((await t.call('POST', '/api/gamenight', person(), { ip: '192.0.2.77' })).status, 200, 'the same address again');
    await t.call('DELETE', `/api/gamenight/${id}`, {}, { token });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(t.notices.length, 1, 'the organiser hears it once, not again for one already cancelled');
    assert.match(t.notices[0].text, /An Peeters kan niet meer komen naar deel 1/);
  } finally {
    await t.done();
  }
});

test('the mails\' buttons, the calendar file and the test mails', async () => {
  const t = await setup();
  try {
    await t.call('POST', '/api/gamenight', person({ parts: [1, 2] }));
    await t.call('POST', '/api/admin/gamenight/status', { ids: [1, 2], status: 'confirmed' }, { admin: true });
    await t.call('POST', '/api/admin/gamenight/mail', {}, { admin: true });
    assert.match(t.mails[0].html, /calendar\.ics\?parts=1,2/);
    assert.match(t.mails[0].html, /#mine=1\.[\w-]+,2\.[\w-]+&amp;antwoord=nee/, 'the red button asks, then cancels');
    await t.call('POST', '/api/admin/gamenight/remind', {}, { admin: true });
    assert.match(t.mails[1].html, /&amp;antwoord=ja/);
    assert.match(t.mails[1].html, /&amp;antwoord=nee/);
    const cal = await t.call('GET', '/api/gamenight/calendar.ics?parts=2,9,x');
    assert.equal(cal.status, 200);
    assert.match(cal.headers['Content-Type'], /^text\/calendar/);
    assert.match(cal.body, /DTSTART;TZID=Europe\/Brussels:20270220T210000\r\nDTEND;TZID=Europe\/Brussels:20270220T230000/);
    assert.ok(!/An|Peeters|example\.test/.test(cal.body), 'nothing about who asks');
    assert.equal((await t.call('POST', '/api/admin/gamenight/testmail', { to: 'me@example.test' })).status, 403);
    assert.equal((await t.call('POST', '/api/admin/gamenight/testmail', { to: 'nope' }, { admin: true })).status, 400);
    const n = t.mails.length;
    const r = await t.call('POST', '/api/admin/gamenight/testmail', { to: 'me@example.test' }, { admin: true });
    assert.equal(r.data.ok, true);
    const tests = [...t.mails.slice(n), ...t.receipts].filter((m) => m.subject.startsWith('[Test]'));
    assert.ok(tests.length >= 7 && tests.every((m) => m.to[0] === 'me@example.test'));
    for (let i = 0; i < 4; i++) await t.call('POST', '/api/admin/gamenight/testmail', { to: 'me@example.test' }, { admin: true });
    assert.equal((await t.call('POST', '/api/admin/gamenight/testmail', { to: 'me@example.test' }, { admin: true })).status, 429);
  } finally {
    await t.done();
  }
});

test('without a key nothing is sent; a failed batch is tried again next time', async () => {
  const none = await setup({ key: '' });
  try {
    assert.equal((await none.call('POST', '/api/admin/gamenight/mail', {}, { admin: true })).status, 503);
    assert.equal((await none.call('GET', '/api/admin/gamenight', undefined, { admin: true })).data.mail, false);
  } finally {
    await none.done();
  }
  const t = await setup({ fail: true });
  try {
    await t.call('POST', '/api/gamenight', person());
    await t.call('POST', '/api/admin/gamenight/status', { ids: [1], status: 'confirmed' }, { admin: true });
    assert.deepEqual((await t.call('POST', '/api/admin/gamenight/mail', {}, { admin: true })).data, { ok: false, due: 1, sent: 0 });
    assert.equal((await t.call('GET', '/api/admin/gamenight', undefined, { admin: true })).data.entries[0].mailed, '');
  } finally {
    await t.done();
  }
});

test('a night saved before the parts keeps its place and date', () => {
  const d = GameNight.read({ place: 'X', date: '2027-02-20', parts: [{ from: '19:00', until: '25:00', pcs: -1 }, {}] });
  assert.deepEqual(d.parts, [{ from: '19:00', until: '', pcs: 0 }, { from: '', until: '', pcs: 0 }]);
});

test('right after signing up, one mail says it came in, isn\'t confirmed yet, and that we count on them', async () => {
  const t = await setup();
  try {
    await t.call('POST', '/api/gamenight', person({ parts: [1, 2], firstName: '<i>An</i>' }));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(t.receipts.length, 1, 'one mail for both parts');
    const m = t.receipts[0];
    assert.equal(m.to[0], 'an@example.test');
    assert.match(m.text, /nog niet bevestigd/);
    assert.match(m.text, /rekenen we er echt op dat je komt/);
    assert.match(m.text, /3 dagen voor het evenement/);
    assert.equal((m.text.match(/#mine=\d+\.[\w-]+,\d+\.[\w-]+/g) || []).length, 1, 'one link that opens both parts');
    assert.ok(!m.html.includes('<i>An'), 'the name escaped');
    const [id, token] = /#mine=(\d+)\.([\w-]+)/.exec(m.text).slice(1);
    assert.equal((await t.call('GET', `/api/gamenight/${id}`, undefined, { token })).status, 200, 'the mail\'s link opens the entry');
    const list = await t.call('GET', '/api/admin/gamenight', undefined, { admin: true });
    assert.ok(list.data.entries.every((e) => e.receivedMail), 'marked as mailed');
    // At most 3 such mails a day to one address, however often it is signed up and cancelled.
    for (let i = 0; i < 4; i++) {
      const r = await t.call('POST', '/api/gamenight', person({ email: 'x@example.test' }), { ip: `192.0.2.${50 + i}` });
      await t.call('DELETE', `/api/gamenight/${r.data.entries[0].id}`, {}, { token: r.data.entries[0].token });
    }
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(t.receipts.filter((x) => x.to[0] === 'x@example.test').length, 3);
  } finally {
    await t.done();
  }
});

test('a spectator chooses no part, gets no mail and is never asked or mailed by the admin', async () => {
  const t = await setup();
  try {
    const r = await t.call('POST', '/api/gamenight', person({ role: 'watcher', parts: [1, 2], email: 'kijk@example.test' }));
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.entries.map((e) => e.part), [0], 'one entry, no part, whatever was sent');
    assert.equal((await t.call('POST', '/api/gamenight', person({ role: 'watcher', email: 'kijk@example.test' }))).status, 409, 'one per address');
    assert.equal((await t.call('POST', '/api/gamenight', person({ role: 'player', parts: [] }))).data.error, 'parts', 'a player must choose');
    await new Promise((res) => setTimeout(res, 50));
    assert.equal(t.receipts.length, 0, 'no sign-up mail for a spectator');
    await t.call('POST', '/api/admin/gamenight/status', { ids: [r.data.entries[0].id], status: 'confirmed' }, { admin: true });
    assert.equal((await t.call('POST', '/api/admin/gamenight/mail', {}, { admin: true })).data.due, 0);
    const own = await t.call('GET', `/api/gamenight/${r.data.entries[0].id}`, undefined, { token: r.data.entries[0].token });
    assert.equal(own.data.role, 'watcher');
  } finally {
    await t.done();
  }
});

test('the trap field keeps the sign-up, marked suspect and without a mail, until the admin sends it', async () => {
  const t = await setup();
  try {
    const r = await t.call('POST', '/api/gamenight', person({ parts: [1, 2], trap: 'https://example.test' }));
    assert.equal(r.status, 200);
    assert.equal(r.data.entries.length, 2);
    await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(t.receipts.length, 0);
    // The organiser hears of it, with the name escaped.
    assert.equal(t.notices.length, 1);
    assert.match(t.notices[0].subject, /na te kijken/);
    assert.match(t.notices[0].text, /An Peeters voor deel 1 en deel 2/);
    let list = (await t.call('GET', '/api/admin/gamenight', undefined, { admin: true })).data.entries;
    assert.deepEqual(list.map((e) => e.suspect), [true, true]);
    assert.equal((await t.call('POST', '/api/admin/gamenight/receipt', { id: list[0].id })).status, 403);
    const s = await t.call('POST', '/api/admin/gamenight/receipt', { id: list[0].id }, { admin: true });
    assert.equal(s.status, 200);
    assert.equal(t.receipts.length, 1);
    assert.match(t.receipts[0].text, /#mine=\d+\.[\w-]+,\d+\.[\w-]+/); // one link for both parts
    list = (await t.call('GET', '/api/admin/gamenight', undefined, { admin: true })).data.entries;
    assert.deepEqual(list.map((e) => e.suspect), [false, false]);
    assert.ok(list.every((e) => e.receivedMail));
    // The mail's fresh link opens both entries.
    const [id, token] = tokenOf(t.receipts[0]);
    assert.equal((await t.call('GET', `/api/gamenight/${id}`, undefined, { token })).status, 200);
  } finally {
    await t.done();
  }
});

test('an address a mail cannot reach is refused; invisible characters are taken out', async () => {
  const t = await setup();
  try {
    for (const email of ['p@example.test.', 'p@example.test,', '<p@example.test>', 'p@example', 'p @example.test', 'p@-example.test'])
      assert.equal((await t.call('POST', '/api/gamenight', person({ email }))).status, 400, email);
    for (const email of ['p.q+gn@example.test', 'an@sub.example.co.uk', 'élise@exämple.test'])
      assert.equal((await t.call('POST', '/api/gamenight', person({ email, parts: [1] }))).status, 200, email);
    assert.equal((await t.call('POST', '/api/gamenight', person({ email: 'zw​@example.test' }))).status, 200);
    const list = (await t.call('GET', '/api/admin/gamenight', undefined, { admin: true })).data.entries;
    assert.ok(list.some((e) => e.email === 'zw@example.test'));
  } finally {
    await t.done();
  }
});

test('both parts or neither: a failed second insert leaves nothing behind', async () => {
  const t = await setup();
  try {
    const add = t.store.addGamenight.bind(t.store);
    let n = 0;
    t.store.addGamenight = async (...a) => {
      if (++n === 2) throw new Error('db down');
      return add(...a);
    };
    assert.equal((await t.call('POST', '/api/gamenight', person({ parts: [1, 2] }))).status, 500);
    t.store.addGamenight = add;
    assert.equal((await t.call('GET', '/api/admin/gamenight', undefined, { admin: true })).data.entries.length, 0);
    assert.equal((await t.call('POST', '/api/gamenight', person({ parts: [1, 2] }))).status, 200);
  } finally {
    await t.done();
  }
});

test('one connection may sign up 15 times an hour, and refused tries do not count', async () => {
  const t = await setup();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await t.call('POST', '/api/gamenight', person({ email: 'bad' }))).status, 400);
    for (let i = 0; i < 15; i++) assert.equal((await t.call('POST', '/api/gamenight', person({ email: `p${i}@example.test` }))).status, 200, String(i));
    assert.equal((await t.call('POST', '/api/gamenight', person({ email: 'p99@example.test' }))).status, 429);
  } finally {
    await t.done();
  }
});

test('a batch the provider refuses is sent one mail at a time, so one bad address blocks no one else', async () => {
  const calls = [];
  const mailer = new Mailer({ RESEND_API_KEY: 'k' }, async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body.length);
    return { ok: !body.some((m) => m.to[0] === 'bad@example.test'), status: 422 };
  });
  mailer.pause = 0;
  const sent = await mailer.send(['a@example.test', 'bad@example.test', 'c@example.test'].map((to) => ({ to, subject: 's', text: 't', html: 'h' })));
  assert.deepEqual(sent, [true, false, true]);
  assert.deepEqual(calls, [3, 1, 1, 1]);
});

test('the duplicate answer can be asked at most 30 times an hour from one connection', async () => {
  const t = await setup();
  try {
    assert.equal((await t.call('POST', '/api/gamenight', person())).status, 200);
    for (let i = 0; i < 29; i++) assert.equal((await t.call('POST', '/api/gamenight', person())).status, 409, String(i));
    assert.equal((await t.call('POST', '/api/gamenight', person({ email: 'other@example.test' }))).status, 429);
  } finally {
    await t.done();
  }
});

test('the invitation goes once to the interest list, to who asked for it and has not signed up yet', async () => {
  const t = await setup();
  try {
    const add = (email, updates, name = 'Jo Janssens') => t.store.addInterest({ name, email, updates, when: [], party: 1, comments: '', files: [] }, 'h');
    await add('a@example.test', true, 'An <b>Peeters</b>');
    await add('b@example.test', false); // did not ask for the mail
    await add('c@example.test', true); // signs up for the night below
    await add('A@example.test', true); // the same address again: one mail
    await t.call('POST', '/api/gamenight', person({ email: 'c@example.test' }));
    assert.equal((await t.call('POST', '/api/admin/gamenight/invite', { expect: 1 })).status, 403);
    let r = await t.call('GET', '/api/admin/gamenight', undefined, { admin: true });
    assert.deepEqual(r.data.invite, { due: 1, sent: 0 });
    assert.equal((await t.call('POST', '/api/admin/gamenight/invite', { expect: 2 }, { admin: true })).status, 409);
    const n = t.mails.length;
    r = await t.call('POST', '/api/admin/gamenight/invite', { expect: 1 }, { admin: true });
    assert.deepEqual(r.data, { ok: true, due: 1, sent: 1 });
    const sent = t.mails.slice(n);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to[0], 'a@example.test');
    assert.match(sent[0].subject, /inschrijvingen .* zijn open/);
    assert.match(sent[0].text, /^Dag An,/);
    assert.match(sent[0].text, /Gezinsbond Smetlede-Impe-Papegem/);
    assert.match(sent[0].text, /deel 1, deel 2 of allebei/);
    assert.match(sent[0].text, /https:\/\/brieltje\.test\/inschrijven\//);
    assert.ok(!sent[0].html.includes('<b>Peeters'));
    r = await t.call('GET', '/api/admin/gamenight', undefined, { admin: true });
    assert.deepEqual(r.data.invite, { due: 0, sent: 1 });
    assert.deepEqual((await t.call('POST', '/api/admin/gamenight/invite', { expect: 0 }, { admin: true })).data, { ok: true, due: 0, sent: 0 });
    assert.equal(t.mails.length, n + 1);
    // the test goes only to the address given, marked [Test], and marks nobody
    r = await t.call('POST', '/api/admin/gamenight/invite/test', { to: 'me@example.test' }, { admin: true });
    assert.equal(r.data.sent, 1);
    assert.equal(t.mails.at(-1).to[0], 'me@example.test');
    assert.match(t.mails.at(-1).subject, /^\[Test\] /);
    assert.equal((await t.call('POST', '/api/admin/gamenight/invite/test', { to: 'nope' }, { admin: true })).status, 400);
  } finally {
    await t.done();
  }
});

test('the trap marks what a bot does, not what a browser fills in by itself', () => {
  // A browser or a password manager fills the unseen field with the person's own details: no bot.
  for (const trap of ['', 'Jo', 'De Smet', 'Dorpsstraat 12', '0470 12 34 56', 'Bakkerij Peeters', '9340 Lede', 'jo@example.com']) assert.equal(trapped({ trap, box: false, ms: 41000 }), false, trap);
  // A bot: a link, markup, a long text, the unseen box ticked, or a form sent at once.
  for (const trap of ['https://example.test', 'www.example.test', 'buy now example.com', 'jo@example.com see www.example.test', '<a href=x>', '[url=x]', 'x'.repeat(81)]) assert.equal(trapped({ trap, box: false, ms: 41000 }), true, trap);
  assert.equal(trapped({ trap: '', box: true, ms: 41000 }), true);
  assert.equal(trapped({ trap: '', box: false, ms: 900 }), true);
  assert.equal(trapped({ trap: '', box: false, ms: 2000 }), false);
  // A page from before this sends only the field; odd values are no crash and no person lost.
  assert.equal(trapped({ trap: 'Jo' }), false);
  assert.equal(trapped({ trap: '', box: 'yes', ms: 'fast' }), false);
  assert.equal(trapped({ trap: { a: 1 } }), true);
  assert.equal(trapped({}), false);
  assert.equal(trapped(null), false);
});
