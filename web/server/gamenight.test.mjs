// The game night's sign-ups: parts, one place per address and part, statuses, mails and replies (server/gamenight.mjs).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { GameNight } from './gamenight.mjs';
import { Mailer } from './mailer.mjs';
import { FileStore } from './store.mjs';

const HOST = 'brieltje.test';

async function setup({ key = 'test-key', fail = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'gn-test-'));
  const store = new FileStore(join(dir, 'data.json'));
  await store.init();
  const mails = [];
  const fetchFn = async (url, opts) => {
    assert.equal(url, 'https://api.resend.com/emails/batch');
    assert.equal(opts.headers.Authorization, `Bearer ${key}`);
    if (fail) return { ok: false, status: 500 };
    mails.push(...JSON.parse(opts.body));
    return { ok: true, status: 200 };
  };
  const mailer = new Mailer({ RESEND_API_KEY: key }, fetchFn);
  const gn = new GameNight(store, {
    json: (res, status, data) => void Object.assign(res, { status, data }),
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
  const done = () => rm(dir, { recursive: true, force: true });
  return { gn, store, mails, call, done };
}

const person = (over = {}) => ({ lastName: 'Peeters', firstName: 'An', email: 'an@example.test', parts: [1], role: 'player', age: true, lang: 'nl', ...over });
const tokenOf = (mail) => /#mine=(\d+)\.([\w-]+)/.exec(mail.text).slice(1);

test('the page shows the defaults, the sign-ups per part, and never the PCs', async () => {
  const t = await setup();
  try {
    let r = await t.call('GET', '/api/gamenight');
    assert.equal(r.data.date, '2027-02-20');
    assert.equal(r.data.doors, '17:30');
    assert.match(r.data.place, /^Veerleheem Smetlede/);
    assert.deepEqual(r.data.parts, [{ from: '18:30', until: '20:30', signups: 0 }, { from: '21:00', until: '23:00', signups: 0 }]);
    await t.call('POST', '/api/admin/gamenight/event', { place: 'De zaal', date: '2027-02-20', doors: '17:30', parts: [{ from: '18:30', until: '20:30', pcs: 20 }, { from: '21:00', until: '23:00', pcs: 15 }] }, { admin: true });
    assert.equal((await t.call('POST', '/api/gamenight', person({ parts: [1, 2] }))).status, 200);
    assert.equal((await t.call('POST', '/api/gamenight', person({ email: 'b@example.test', role: 'watcher' }))).status, 200);
    r = await t.call('GET', '/api/gamenight');
    assert.equal(r.data.place, 'De zaal');
    assert.deepEqual(r.data.parts.map((p) => p.signups), [2, 1]);
    assert.ok(!JSON.stringify(r.data).includes('pcs'), 'the PCs per part stay on the admin page');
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
  } finally {
    await t.done();
  }
});

test('the reminder asks the confirmed of one part, and their answer comes back', async () => {
  const t = await setup();
  try {
    await t.call('POST', '/api/gamenight', person({ parts: [1, 2] }));
    await t.call('POST', '/api/admin/gamenight/status', { ids: [1, 2], status: 'confirmed' }, { admin: true });
    let r = await t.call('POST', '/api/admin/gamenight/remind', { part: 1 }, { admin: true });
    assert.deepEqual(r.data, { ok: true, due: 1, sent: 1 });
    assert.equal((await t.call('POST', '/api/admin/gamenight/remind', { part: 1 }, { admin: true })).data.due, 0, 'not again within 12 hours');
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
