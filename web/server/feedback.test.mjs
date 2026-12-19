// The forms' senders (server/auth.mjs formBucketOf) and the admin's delete of a comment.
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { bucketOf, formBucketOf } from './auth.mjs';
import { Feedback } from './feedback.mjs';

const HOST = 'brieltje.test';

test('a form counts one sender per IPv6 /56; logins keep the /64', () => {
  const home = ['2001:db8:aa:bb00::1', '2001:db8:aa:bb01:1:2:3:4', '2001:db8:aa:bbff::ffff']; // three /64s of one /56
  assert.equal(new Set(home.map(formBucketOf)).size, 1);
  assert.equal(formBucketOf(home[0]), '2001:db8:aa:bb00::/56');
  assert.equal(new Set(home.map(bucketOf)).size, 3, 'bucketOf (logins) is unchanged: one /64 each');
  assert.notEqual(formBucketOf('2001:db8:aa:bc00::1'), formBucketOf(home[0]), 'the next /56 is another sender');
  assert.equal(formBucketOf('2001:db8::1'), '2001:db8:0:0::/56', 'a short form');
  assert.equal(formBucketOf('192.0.2.7'), '192.0.2.7');
  assert.equal(formBucketOf('::ffff:192.0.2.7'), '192.0.2.7', 'IPv4 mapped into IPv6');
});

function setup() {
  const rows = [];
  const store = {
    addFeedback: async (e) => (rows.push(e), rows.length),
    deleteFeedback: async (id) => void rows.splice(id - 1, 1),
    listFeedback: async () => rows,
    pruneFeedbackIps: async () => {},
  };
  const feedback = new Feedback(store, {
    json: (res, status, data) => void Object.assign(res, { status, data }),
    // As server.mjs body(): only a same-origin JSON body.
    readJson: async (req) => {
      let host = '';
      try {
        host = new URL(String(req.headers.origin || '')).host;
      } catch {
        // no Origin
      }
      if (host !== req.headers.host) throw Object.assign(new Error('Bad origin'), { status: 403 });
      const chunks = [];
      for await (const c of req) chunks.push(c);
      return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    },
    clientKey: (req) => formBucketOf(req.ip),
    clientIp: (req) => req.ip,
    session: () => null,
    time: () => 'now',
  });
  const call = async (method, path, body, { ip = '192.0.2.1', origin = `http://${HOST}`, admin = false } = {}) => {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      method, ip, headers: { host: HOST, ...(origin ? { origin } : {}), 'content-type': 'application/json' },
    });
    const res = {};
    try {
      await feedback.handle(req, res, new URL(path, `http://${HOST}`), admin);
    } catch (e) {
      res.status = e.status ?? 500;
    }
    return res;
  };
  return { rows, call };
}

test('one household on many /64s is one sender of comments', async () => {
  const { rows, call } = setup();
  const sent = [];
  for (let i = 0; i < 5; i++) sent.push((await call('POST', '/api/feedback', { stars: 4 }, { ip: `2001:db8:aa:bb${i.toString(16).padStart(2, '0')}::1` })).status);
  assert.deepEqual(sent, [200, 200, 200, 429, 429], 'three an hour per sender, whichever /64 of the /56 it comes from');
  assert.equal((await call('POST', '/api/feedback', { stars: 4 }, { ip: '2001:db8:aa:bc00::1' })).status, 200, 'the next /56 is someone else');
  assert.equal(rows.length, 4);
});

test('the admin deletes a comment only from the site itself: no cross-site delete', async () => {
  const { rows, call } = setup();
  await call('POST', '/api/feedback', { stars: 5 });
  assert.equal((await call('DELETE', '/api/admin/feedback/1', undefined, { admin: true, origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('DELETE', '/api/admin/feedback/1', undefined, { admin: true, origin: '' })).status, 403, 'no Origin at all');
  assert.equal(rows.length, 1, 'still there');
  assert.equal((await call('DELETE', '/api/admin/feedback/1', undefined, { admin: true })).status, 200);
  assert.equal(rows.length, 0);
});

// ---- Reports from the game (server/feedback.mjs report): types, ranges, pictures, limits and the admin's paths.

/** A small JPEG as the page sends it: start, a frame header of w by h, a scan, and the end. `tail`: bytes after the end. */
function jpeg(w = 800, h = 450, { pad = 200, tail = null } = {}) {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x0c, 0x03, 1, 0, 2, 0x11, 3, 0x11, 0x00, 0x3f, 0x00]);
  const parts = [Buffer.from([0xff, 0xd8]), sof, sos, Buffer.alloc(pad, 0x55), Buffer.from([0xff, 0xd9])];
  if (tail) parts.push(tail);
  return Buffer.concat(parts).toString('base64');
}

function reportSetup({ session = null } = {}) {
  const reports = [];
  const pics = new Map();
  const store = {
    addFeedback: async () => 1, deleteFeedback: async () => {}, listFeedback: async () => [], pruneFeedbackIps: async () => {},
    addReport: async (e) => (reports.push({ id: reports.length + 1, ...e }), reports.length),
    addReportPicture: async (id, b) => void pics.set(id, b),
    countReportPictures: async () => pics.size,
    listReports: async () => reports.map((r) => ({ ...r, pic: pics.has(r.id) })),
    getReports: async (ids) => reports.filter((r) => ids.includes(r.id)),
    openReportIds: async (n) => reports.filter((r) => r.status !== 'done').slice(0, n).map((r) => r.id),
    getReportPicture: async (id) => pics.get(id) ?? null,
    setReportStatus: async (id, status) => { const r = reports.find((x) => x.id === id); if (r) r.status = status; return !!r; },
    deleteReport: async (id) => { const i = reports.findIndex((x) => x.id === id); if (i >= 0) reports.splice(i, 1); pics.delete(id); },
    pruneReports: async () => {},
  };
  const feedback = new Feedback(store, {
    json: (res, status, data) => void Object.assign(res, { status, data }),
    raw: (res, status, body, headers) => void Object.assign(res, { status, body, headers }),
    // As server.mjs body(): only a same-origin JSON body, at most `max` bytes (4 KB unless asked).
    readJson: async (req, max = 4096) => {
      let host = '';
      try {
        host = new URL(String(req.headers.origin || '')).host;
      } catch {
        // no Origin
      }
      if (host !== req.headers.host) throw Object.assign(new Error('Bad origin'), { status: 403 });
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw Object.assign(new Error('JSON only'), { status: 415 });
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > max) throw Object.assign(new Error('Too large'), { status: 413 });
        chunks.push(c);
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    },
    clientKey: (req) => formBucketOf(req.ip),
    clientIp: (req) => req.ip,
    session: () => session,
    time: () => 'now',
  });
  const call = async (method, path, body, { ip = '192.0.2.1', origin = `http://${HOST}`, admin = false, type = 'application/json', raw = null, agent = '' } = {}) => {
    const data = raw ?? (body === undefined ? null : Buffer.from(JSON.stringify(body)));
    const req = Object.assign(data instanceof Readable ? data : Readable.from(data ? [data] : []), {
      method, ip, headers: { host: HOST, ...(origin ? { origin } : {}), 'content-type': type, ...(agent ? { 'user-agent': agent } : {}) },
    });
    const res = {};
    try {
      await feedback.handle(req, res, new URL(path, `http://${HOST}`), admin);
    } catch (e) {
      res.status = e.status ?? 500;
    }
    return res;
  };
  return { reports, pics, call };
}

test('a report keeps its text, how it was given and only the listed state, each in its range', async () => {
  const { reports, pics, call } = reportSetup();
  const r = await call('POST', '/api/feedback/report', {
    text: `  The door\r\nwon't open<script>alert(1)</script>\u0000${'x'.repeat(3000)}`, how: 'spoken', name: 'Jo <b>', picture: jpeg(),
    state: {
      x: 12.3456, z: -40, feet: 1.5, yaw: 99, pitch: 0.2, place: 'kerkstraat', placeM: 12, aim: 'Press E\nto open', mode: 'action',
      game: 'zombies', on: 'horse', together: 'yes', weather: 'rain', weatherPick: 'auto', day: '2026-12-17', season: ['christmas', 'x'],
      quality: 'ultra', device: 'phone', screenW: 390, screenH: 844, dpr: 3, input: 'touch', lang: 'nl', build: 'abc1234.2026-12-17',
      frameAvg: 16.66, frameMax: 120, errors: ['TypeError: x', 5, 'y'.repeat(400), 'a', 'b', 'c', 'd'],
      secret: 'dropped', __proto__: { polluted: true }, constructor: 'no',
    },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.picture, true);
  assert.equal(reports.length, 1);
  const e = reports[0];
  assert.equal(e.text.length, 2000, 'at most 2000 characters');
  assert.ok(e.text.startsWith("The door\nwon't open<script>"), 'kept as plain text: the admin page draws it with textContent');
  assert.ok(!e.text.includes('\u0000'));
  assert.equal(e.how, 'spoken');
  assert.equal(e.name, 'Jo b', 'a typed name keeps letters, digits and a few signs');
  assert.equal(e.typed, true);
  assert.equal(e.status, 'new');
  assert.equal(e.ip, '192.0.2.1');
  const s = e.state;
  assert.equal(s.x, 12.35);
  assert.equal(s.yaw, undefined, 'out of range: left out');
  assert.equal(s.together, undefined, 'not a boolean: left out');
  assert.equal(s.aim, 'Press E to open');
  assert.deepEqual(s.season, ['christmas']);
  assert.equal(s.errors.length, 5);
  assert.equal(s.errors[1], 'y'.repeat(300));
  for (const k of ['secret', 'constructor', 'polluted']) assert.ok(!Object.hasOwn(s, k), `${k} dropped`);
  assert.equal(Object.getPrototypeOf(s), Object.prototype);
  assert.ok(pics.get(1).equals(Buffer.from(jpeg(), 'base64')));
  // An unknown way of giving it reads as typed; a report needs a note or a picture.
  assert.equal((await call('POST', '/api/feedback/report', { text: 'hi', how: 'telepathy' }, { ip: '192.0.2.2' })).status, 200);
  assert.equal(reports[1].how, 'typed');
  assert.equal((await call('POST', '/api/feedback/report', { text: '   ', state: {} }, { ip: '192.0.2.3' })).status, 400);
});

test('a report from a session carries its name, not the one typed', async () => {
  const { reports, call } = reportSetup({ session: { username: 'Yoshi' } });
  assert.equal((await call('POST', '/api/feedback/report', { text: 'hi', name: 'Someone else' })).status, 200);
  assert.equal(reports[0].name, 'Yoshi');
  assert.equal(reports[0].typed, false);
});

test('only a real JPEG within the size limits is kept: no other file, no polyglot, nothing oversized', async () => {
  const { reports, pics, call } = reportSetup();
  let ip = 0;
  const send = (picture) => call('POST', '/api/feedback/report', { text: 'look', picture }, { ip: `198.51.100.${++ip}` });
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300)]).toString('base64');
  const zip = Buffer.concat([Buffer.from('PK\u0003\u0004'), Buffer.alloc(200)]);
  const html = Buffer.from('<html><script>alert(1)</script></html>');
  const refused = {
    png,
    'a zip after the end': jpeg(800, 450, { tail: zip }),
    'a page after the end': jpeg(800, 450, { tail: html }),
    'a data: address': `data:image/jpeg;base64,${jpeg()}`,
    'base64 with spaces': jpeg().replace(/(.{40})/, '$1 '),
    'too wide': jpeg(4000, 400),
    'too tall': jpeg(400, 5000),
    'over 512 KiB': jpeg(800, 450, { pad: 530 * 1024 }),
    'a number': 12,
    'an empty string': '',
  };
  for (const [what, picture] of Object.entries(refused)) {
    const r = await send(picture);
    assert.ok([400, 413].includes(r.status), `${what}: refused (${r.status})`);
  }
  assert.equal(reports.length, 0, 'nothing kept of a refused report');
  assert.equal(pics.size, 0);
  assert.equal((await send(jpeg(1600, 2400))).status, 200, 'the largest size there is');
  assert.equal((await send(null)).status, 200, 'no picture: the note alone');
  assert.equal(pics.size, 1);
});

test('the report path alone takes 1 MB; everything else keeps 4 KB', async () => {
  const { call } = reportSetup();
  const big = { text: 'x', state: {}, pad: 'y'.repeat(1024 * 1024) };
  assert.equal((await call('POST', '/api/feedback/report', big)).status, 413);
  assert.equal((await call('POST', '/api/feedback', { comment: 'z'.repeat(5000) })).status, 413, 'the stars keep their 4 KB');
  assert.equal((await call('POST', '/api/feedback/report', { text: 'x', picture: jpeg(800, 450, { pad: 400 * 1024 }) })).status, 200, 'a full picture fits');
});

test('reports: no cross-site posts, JSON only', async () => {
  const { reports, call } = reportSetup();
  assert.equal((await call('POST', '/api/feedback/report', { text: 'x' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', '/api/feedback/report', { text: 'x' }, { origin: '' })).status, 403, 'no Origin at all');
  assert.equal((await call('POST', '/api/feedback/report', { text: 'x' }, { type: 'text/plain' })).status, 415, 'a form post');
  assert.equal(reports.length, 0);
});

test('reports: 10 an hour per sender, 200 a day in all', async () => {
  const { reports, call } = reportSetup();
  const got = [];
  for (let i = 0; i < 12; i++) got.push((await call('POST', '/api/feedback/report', { text: `n${i}` }, { ip: `2001:db8:aa:bb${(i % 4).toString(16).padStart(2, '0')}::1` })).status);
  assert.deepEqual(got, [...Array(10).fill(200), 429, 429], 'one household (/56) is one sender');
  // A sender at its cap is refused before its body is read: even a bad one gets 429, not 400.
  assert.equal((await call('POST', '/api/feedback/report', { text: '' }, { ip: '2001:db8:aa:bb00::9' })).status, 429);
  let n = 10;
  for (let s = 1; n < 200; s++) for (let i = 0; i < 10 && n < 200; i++, n++) assert.equal((await call('POST', '/api/feedback/report', { text: 'x' }, { ip: `203.0.113.${s}` })).status, 200);
  const day = await call('POST', '/api/feedback/report', { text: 'x' }, { ip: '192.0.2.250' });
  assert.equal(day.status, 429, 'the day is full for everyone');
  assert.equal(day.data.code, 'fullToday', 'and the player is told to come back tomorrow, not in an hour');
  assert.equal(reports.length, 200);
});

test('reports: a body of JSON null, a number or a list is an empty report, not a crash', async () => {
  const { call } = reportSetup();
  for (const raw of ['null', '7', '[]']) assert.equal((await call('POST', '/api/feedback/report', undefined, { ip: '198.51.100.9', raw: Buffer.from(raw) })).status, 400, raw);
});

test('reports: refused bodies count too, so nobody streams megabytes for free', async () => {
  const { reports, call } = reportSetup();
  const got = [];
  for (let i = 0; i < 22; i++) got.push((await call('POST', '/api/feedback/report', { text: '', picture: 'bad' }, { ip: '198.51.100.7' })).status);
  assert.deepEqual(got, [...Array(20).fill(400), 429, 429], '20 starts an hour, whatever became of them');
  assert.equal((await call('POST', '/api/feedback/report', { text: 'fine now' }, { ip: '198.51.100.7' })).status, 429);
  assert.equal(reports.length, 0);
});

test('reports: at most two read at once from one sender', async () => {
  const { call } = reportSetup();
  // Bodies that arrive slowly: three at once from one sender, the third is refused before it is read.
  const { Readable } = await import('node:stream');
  const slow = () => Readable.from((async function* () { await new Promise((r) => setTimeout(r, 60)); yield Buffer.from('{"text":"slow"}'); })());
  const all = await Promise.all([0, 1, 2].map(() => call('POST', '/api/feedback/report', undefined, { ip: '198.51.100.8', raw: slow() })));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 200, 429]);
  assert.equal((await call('POST', '/api/feedback/report', { text: 'after' }, { ip: '198.51.100.8' })).status, 200, 'free again once read');
});

test("the admin's report paths: admin only, the picture as a JPEG, status, download without addresses, delete", async () => {
  const { reports, pics, call } = reportSetup();
  await call('POST', '/api/feedback/report', { text: 'one', picture: jpeg() });
  await call('POST', '/api/feedback/report', { text: 'two' }, { ip: '192.0.2.9' });
  for (const [m, p] of [['GET', '/api/admin/feedback/reports'], ['GET', '/api/admin/feedback/reports/1/picture'], ['POST', '/api/admin/feedback/reports/download'], ['POST', '/api/admin/feedback/reports/1'], ['DELETE', '/api/admin/feedback/reports/1']]) {
    assert.equal((await call(m, p, m === 'GET' ? undefined : {})).status, 403, `${m} ${p}: admin only`);
  }
  const list = await call('GET', '/api/admin/feedback/reports', undefined, { admin: true });
  assert.equal(list.data.rows.length, 2);
  const pic = await call('GET', '/api/admin/feedback/reports/1/picture', undefined, { admin: true });
  assert.equal(pic.status, 200);
  assert.equal(pic.headers['Content-Type'], 'image/jpeg');
  assert.equal(pic.headers['X-Content-Type-Options'], 'nosniff');
  assert.match(pic.headers['Content-Security-Policy'], /sandbox/);
  assert.ok(pic.body.equals(pics.get(1)));
  assert.equal((await call('GET', '/api/admin/feedback/reports/2/picture', undefined, { admin: true })).status, 404);
  assert.equal((await call('GET', '/api/admin/feedback/reports/..%2f..%2fstore.json/picture', undefined, { admin: true })).status, 404, 'only a number');
  // Status: new or done only, and only from the site itself.
  assert.equal((await call('POST', '/api/admin/feedback/reports/1', { status: 'pwned' }, { admin: true })).status, 400);
  assert.equal((await call('POST', '/api/admin/feedback/reports/1', { status: 'done' }, { admin: true, origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', '/api/admin/feedback/reports/1', { status: 'done' }, { admin: true })).status, 200);
  assert.equal(reports[0].status, 'done');
  // The download: the open ones (or those asked), with pictures, never the address; only from the site itself.
  assert.equal((await call('POST', '/api/admin/feedback/reports/download', {}, { admin: true, origin: 'https://evil.example' })).status, 403);
  const open = await call('POST', '/api/admin/feedback/reports/download', {}, { admin: true });
  assert.deepEqual(open.data.reports.map((r) => r.id), [2]);
  const asked = await call('POST', '/api/admin/feedback/reports/download', { ids: [1, 1, 'x', -3] }, { admin: true });
  assert.equal(asked.data.reports.length, 1);
  assert.equal(asked.data.reports[0].picture, jpeg());
  assert.ok(!('ip' in asked.data.reports[0]), 'the address stays on the server');
  assert.equal(asked.data.kind, 'brieltje-reports');
  // Delete: not from another site, then gone with its picture.
  assert.equal((await call('DELETE', '/api/admin/feedback/reports/1', undefined, { admin: true, origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('DELETE', '/api/admin/feedback/reports/1', undefined, { admin: true })).status, 200);
  assert.equal(reports.length, 1);
  assert.equal(pics.size, 0);
});

test('past PIC_KEEP pictures a report is kept without its picture', async () => {
  const { reports, pics, call } = reportSetup();
  const { PIC_KEEP } = await import('./feedback.mjs');
  for (let i = 0; i < PIC_KEEP; i++) pics.set(10_000 + i, Buffer.alloc(1));
  const r = await call('POST', '/api/feedback/report', { text: 'x', picture: jpeg() });
  assert.equal(r.status, 200);
  assert.equal(r.data.picture, false);
  assert.equal(reports.length, 1);
  assert.equal(pics.size, PIC_KEEP);
});

test('an automatic report keeps what happened and the listed state, and nothing of who', async () => {
  const { reports, call } = reportSetup({ session: { username: 'jo' } });
  const r = await call('POST', '/api/feedback/fault', {
    kind: 'error', msg: `x is\nundefined<script>${'m'.repeat(400)}`, ms: 'no', name: 'Jo', text: 'typed', picture: 'abc',
    stack: ['at step (/assets/main-abc.js:10:5)', 7, 'b\u0000c', ...Array.from({ length: 12 }, (_, i) => `at f${i} (/a.js:${i}:1)`), 's'.repeat(400)],
    state: { on: 'car', together: true, x: 12.345, secret: 'dropped', errors: ['a'] },
  });
  assert.equal(r.status, 200);
  assert.equal(reports.length, 1);
  const e = reports[0];
  assert.deepEqual(Object.keys(e).sort(), ['how', 'id', 'kind', 'state', 'status', 'text', 'time']); // no name, no address, no picture
  assert.equal(e.how, 'auto');
  assert.equal(e.kind, 'error');
  const lines = e.text.split('\n');
  assert.equal(lines.length, 7); // the message and six lines of stack at most
  assert.ok(lines[0].startsWith('Automatic: error: x is undefined<script>mmm'));
  assert.equal(lines[0].length, 'Automatic: error: '.length + 300);
  assert.deepEqual(lines.slice(1, 3), ['at step (/assets/main-abc.js:10:5)', 'b c']);
  assert.deepEqual(e.state, { x: 12.35, on: 'car', together: true, errors: ['a'] });
  const f = await call('POST', '/api/feedback/fault', { kind: 'freeze', ms: 4321, state: {} });
  assert.equal(f.status, 200);
  assert.equal(reports[1].text, 'Automatic: the game stood still for 4.3 s');
});

test('automatic reports: a kind from the list only, same-origin JSON of 8 KB, not from automated browsers', async () => {
  const { reports, call } = reportSetup();
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'other' })).status, 400);
  assert.equal((await call('POST', '/api/feedback/fault', null)).status, 400);
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'hang' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'hang' }, { type: 'text/plain' })).status, 415);
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'hang', msg: 'x'.repeat(9000) })).status, 413);
  assert.equal(reports.length, 0);
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'hang' }, { agent: 'Mozilla/5.0 HeadlessChrome/140' })).status, 200);
  assert.equal(reports.length, 0); // answered, not kept
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'hang' }, { agent: 'Mozilla/5.0 Chrome/140' })).status, 200);
  assert.equal(reports.length, 1);
});

test("automatic reports: 6 an hour per sender, 150 a day in all, apart from the players' own reports", async () => {
  const { reports, call } = reportSetup();
  for (let i = 0; i < 6; i++) assert.equal((await call('POST', '/api/feedback/fault', { kind: 'context' })).status, 200);
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'context' })).status, 429);
  assert.equal((await call('POST', '/api/feedback/report', { text: 'still mine to send' })).status, 200); // their own report still goes
  for (let n = 0; n < 24; n++) for (let i = 0; i < 6; i++) await call('POST', '/api/feedback/fault', { kind: 'context' }, { ip: `198.51.100.${n + 1}` });
  assert.equal(reports.filter((r) => r.how === 'auto').length, 150);
  assert.equal((await call('POST', '/api/feedback/fault', { kind: 'context' }, { ip: '203.0.113.9' })).status, 429);
  assert.equal((await call('POST', '/api/feedback/report', { text: 'and another sender too' }, { ip: '203.0.113.9' })).status, 200);
});
