import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// What the page says of its connection once you have left (net/client.ts disconnect), with a socket of our own.

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
class Socket {
  static CONNECTING = 0;
  static OPEN = 1;
  static last = null;
  readyState = 0;
  constructor() {
    Socket.last = this;
  }
  open() {
    this.readyState = 1;
    this.onopen();
  }
  tell(m) {
    this.onmessage({ data: JSON.stringify(m) });
  }
  end(code) {
    this.readyState = 3;
    this.onclose({ code });
  }
  send() {}
  close() {
    this.readyState = 3;
  }
}
const nothing = () => {};
const page = {
  WebSocket: Socket,
  location: { protocol: 'http:', host: 'localhost', origin: 'http://localhost', search: '', hash: '' },
  document: { documentElement: {}, visibilityState: 'visible', addEventListener: nothing, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null },
  localStorage: { getItem: () => 'en', setItem: nothing, removeItem: nothing },
};
for (const [k, v] of Object.entries(page)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
globalThis.window = globalThis;
const { Net } = await import('./client.ts');
const { t } = await import('../i18n.ts');

/** A page playing together, and what it says at the top and in the small note. */
function playing(c) {
  const net = new Net();
  const says = { top: null, note: false, ended: 0 };
  net.onStatus = (text) => (says.top = text());
  net.onUnstable = (on) => (says.note = on);
  net.onEnded = () => {
    says.ended++;
    net.disconnect(); // as the page does: alone again (main.ts followAccount)
  };
  net.connect();
  c.after(() => {
    net.disconnect();
    clearInterval(net.dogTimer);
  });
  Socket.last.open();
  return { net, says, ws: Socket.last };
}

test('left while it was connecting again: nothing of it stays at the top', (c) => {
  const { net, says, ws } = playing(c);
  assert.equal(says.top, '');
  ws.end(1006);
  assert.equal(says.top, t('net.lost'));
  net.disconnect();
  assert.equal(says.top, '');
  assert.equal(net.ended, true);
});

test('left while the connection was unstable: the note goes', (c) => {
  const { net, says } = playing(c);
  c.mock.method(performance, 'now', () => 1e9); // long silent
  net.dog.check = () => 'unstable';
  net.look();
  assert.equal(says.note, true);
  net.disconnect();
  assert.equal(says.note, false);
});

test('left in the queue of a full house, or before its shut doors: that goes too', (c) => {
  const { net, says, ws } = playing(c);
  ws.tell({ t: 'locked' });
  ws.end(4005);
  assert.equal(says.top, t('net.locked'));
  net.disconnect();
  assert.equal(says.top, '');
});

test('removed: why stays at the top while the page leaves', (c) => {
  const { net, says, ws } = playing(c);
  net.onMessage = (m) => { // as main.ts does with it
    if (m.t !== 'kicked') return;
    net.onStatus(() => t('net.removed'));
    net.disconnect();
  };
  ws.tell({ t: 'kicked' });
  assert.equal(says.top, t('net.removed'));
});

test('ended by the server for good (logged in elsewhere, the session over): why stays', (c) => {
  for (const [code, key] of [[4000, 'net.elsewhere'], [4001, 'net.removed'], [4002, 'net.ended']]) {
    const { says, ws } = playing(c);
    ws.end(code);
    assert.equal(says.ended, 1);
    assert.equal(says.top, t(key));
  }
});

test('a message that breaks: told once with its kind, never with what was in it, and the next ones go on (src/tellFault.ts)', (c) => {
  const { net, ws } = playing(c);
  const raised = [];
  globalThis.reportError = (e) => raised.push(e.message);
  c.after(() => delete globalThis.reportError);
  const got = [];
  net.onMessage = (m) => {
    if (m.t === 'chat') JSON.parse(m.text);
    got.push(m.t);
  };
  for (let i = 0; i < 200; i++) ws.tell({ t: 'chat', from: 'Ann', text: 'Hello Ann' });
  ws.tell({ t: 'mode' });
  assert.deepEqual(got, ['mode']);
  assert.equal(raised.length, 1);
  assert.match(raised[0], /^message chat: SyntaxError: /);
  assert.doesNotMatch(raised[0], /Hello|Ann/);
});
