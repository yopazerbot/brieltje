// The admin's passkeys end to end (server/adminPasskeys.mjs, web/public/admin/admin.js), headless (tools/dev/cdp.mjs) with
// Chromium's virtual authenticator (WebAuthn domain: CTAP2, resident keys, user verification that always passes): log in
// with the password, add a passkey under Security (the re-check with the password first), log out, log in with the
// passkey alone, remove it (this session ends with it), and a passkey login is refused after.
//
//   ADMIN_PASSWORD=... node tools/dev/passkey_check.mjs --url http://localhost:8437 [--port 9437] [--shots <folder>]
//
// --url is a throwaway game server on this computer (npm run build, then PORT=<n> node server.mjs with the same
// ADMIN_PASSWORD), served at localhost: WebAuthn needs a secure origin, and localhost counts as one. The passkey it adds
// is removed again by the check itself.
import { join } from 'node:path';
import { launch } from './cdp.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const url = arg('url', '');
const port = Number(arg('port', 9437));
const shots = arg('shots', '');
const password = process.env.ADMIN_PASSWORD || '';
if (!/^http:\/\/localhost:\d+$/.test(url) || !password) {
  console.error('usage: ADMIN_PASSWORD=... node tools/dev/passkey_check.mjs --url http://localhost:<port>');
  process.exit(2);
}

const b = await launch({ port, width: 1280, height: 860 });
const fails = [];
const ok = (cond, what) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) fails.push(what);
};
const shot = async (name) => shots && b.screenshot(join(shots, `${name}.png`));
const visible = (id) => `(() => { const e = document.getElementById('${id}'); return !!e && !e.hidden && e.offsetParent !== null; })()`;
const toasts = () => b.evaluate("[...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent)", false);
const cspErrors = [];
b.listeners.push((m) => {
  if (m.method === 'Log.entryAdded' && /Content Security Policy|Refused to/.test(m.params.entry.text)) cspErrors.push(m.params.entry.text);
});

try {
  await b.send('Log.enable');
  await b.send('WebAuthn.enable', { enableUI: false });
  const { authenticatorId } = await b.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  await b.send('Page.navigate', { url: `${url}/admin/` });
  await b.waitFor(visible('login'), 30000);
  ok(await b.evaluate(visible('passkey-btn'), false), 'the login card shows "Log in with a passkey"');
  await shot('1-login');

  // 1. The password (two-step login is off on a fresh server).
  await b.evaluate(`(() => { document.getElementById('user').value = 'yoshi'; document.getElementById('pass').value = ${JSON.stringify(password)}; document.getElementById('login-btn').click(); })()`, false);
  await b.waitFor(visible('app'), 30000);
  ok(true, 'logged in with the password');

  // 2. Security: add a passkey, the re-check asks the password first.
  await b.evaluate("document.getElementById('tab-security').click()", false);
  await b.waitFor("document.getElementById('pk-count').textContent !== ''", 15000);
  await b.evaluate("(() => { document.getElementById('pk-name').value = 'Test laptop'; document.getElementById('pk-add').click(); })()", false);
  await b.waitFor("document.getElementById('ask').open && document.getElementById('ask-input').type === 'password'", 15000);
  await shot('2-recheck');
  await b.evaluate(`(() => { document.getElementById('ask-input').value = ${JSON.stringify(password)}; document.getElementById('ask-ok').click(); })()`, false);
  await b.waitFor("document.querySelectorAll('#pk-rows tr').length === 1", 20000);
  ok((await b.evaluate("document.querySelector('#pk-rows td').textContent", false)) === 'Test laptop', 'the passkey is listed by its name');
  ok((await toasts()).some((t) => /added/.test(t)), 'a toast says it was added');
  const creds = (await b.send('WebAuthn.getCredentials', { authenticatorId })).credentials;
  ok(creds.length === 1 && creds[0].isResidentCredential, 'the device holds one discoverable credential');
  await shot('3-security');

  // 3. Log out, then in with the passkey alone.
  await b.evaluate("document.getElementById('logout').click()", false);
  await b.waitFor(visible('login'), 15000);
  await b.evaluate("document.getElementById('passkey-btn').click()", false);
  await b.waitFor(visible('app'), 20000);
  ok(true, 'logged in with the passkey alone');
  const list = await b.evaluate("fetch('/api/admin/passkeys').then((r) => r.json())");
  ok(!!list.passkeys[0]?.lastUsed, 'its last use is noted');
  const audit = await b.evaluate("fetch('/api/admin/audit').then((r) => r.ok ? r.json() : null).catch(() => null)");
  if (audit) ok(JSON.stringify(audit).includes('passkey'), 'the login log names the passkey');

  // 4. Remove it: this session was its own, so it ends too.
  await b.evaluate("document.getElementById('tab-security').click()", false);
  await b.waitFor("document.querySelectorAll('#pk-rows tr').length === 1", 15000);
  await b.evaluate("document.querySelector('#pk-rows .btn.danger').click()", false);
  await b.waitFor("document.getElementById('ask').open", 10000);
  await shot('4-remove');
  await b.evaluate("document.getElementById('ask-ok').click()", false);
  await b.waitFor(visible('login'), 15000);
  ok(true, 'removing the passkey ended the session it made');

  // 5. The passkey no longer logs in.
  await b.evaluate("document.getElementById('passkey-btn').click()", false);
  await b.waitFor(`${visible('login-err')} && document.getElementById('login-err').textContent.length > 0`, 15000);
  const err = await b.evaluate("document.getElementById('login-err').textContent", false);
  ok(/isn't known/.test(err), `a login with the removed passkey is refused: "${err}"`);
  ok((await toasts()).some((t) => /isn't known/.test(t)), 'a toast says so');
  ok(!(await b.evaluate(visible('app'), false)), 'the console stays closed');
  await shot('5-refused');

  // 6. A cancelled prompt: a device that won't verify the user (the virtual one now says no).
  await b.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await b.evaluate("document.getElementById('passkey-btn').click()", false);
  await b.sleep(2500);
  ok(!(await b.evaluate(visible('app'), false)), 'an unverified user gets no session');

  ok(cspErrors.length === 0, `no Content Security Policy errors${cspErrors.length ? `: ${cspErrors.join(' | ')}` : ''}`);
  ok(!b.logs.some((l) => l.startsWith('exception')), `no page errors${b.logs.length ? `: ${b.logs.join(' | ')}` : ''}`);
} catch (e) {
  fails.push(String(e));
  console.error(e);
  await shot('error').catch(() => {});
} finally {
  b.close();
}
console.log(fails.length ? `${fails.length} failed` : 'all passed');
process.exit(fails.length ? 1 : 0);
