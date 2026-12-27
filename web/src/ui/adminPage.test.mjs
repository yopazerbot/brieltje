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
