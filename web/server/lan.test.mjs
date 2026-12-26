// The local game server (lan/): what its files must agree on, and on Windows the scripts' own checks (lan/test.ps1, with
// stand-ins for Docker, the firewall and GitHub).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const LAN = join(import.meta.dirname, '../../lan');
const NO_LAN = existsSync(LAN) ? false : 'only web/ is here (a build on the server)';
const read = (f) => readFileSync(join(LAN, f), 'utf8');

test('lan/: only the players\' front door is open to the network', { skip: NO_LAN }, () => {
  const compose = read('compose.yaml');
  const ports = [...compose.matchAll(/^\s+- "([^"]*:\d+)"$/gm)].map((m) => m[1]);
  assert.equal(ports.length, 2, 'the game and Grafana publish a port, nothing else does');
  for (const p of ports) assert.match(p, /^127\.0\.0\.1:/, `${p} is open to this computer only`);
  assert.match(read('Caddyfile'), /protocols h1 h2\b/, 'no HTTP/3: the firewall opens TCP only');
  for (const f of ['Caddyfile', 'Caddyfile.http']) {
    assert.match(read(f), /admin off/);
    assert.doesNotMatch(read(f), /^\s*(encode|log)\b/m, `${f}: no compression of answers (BREACH), no log of players' addresses`);
  }
});

test('lan/start.ps1: stopping gives compose the password variable it insists on, and the game never waits for the dashboards', { skip: NO_LAN }, () => {
  const compose = read('compose.yaml');
  const start = read('start.ps1');
  assert.match(compose, /ADMIN_PASSWORD: \$\{ADMIN_PASSWORD:\?/);
  const stop = start.slice(start.indexOf('function Stop-Game'), start.indexOf('# Caddy on Windows itself'));
  assert.ok(stop.indexOf('$env:ADMIN_PASSWORD =') > 0 && stop.indexOf('$env:ADMIN_PASSWORD =') < stop.indexOf(' stop\n'), 'set before compose stop');
  assert.match(start, /up @how --detach --wait game\n/, 'the game starts on its own');
  assert.ok(start.indexOf('$monitorProc = Start-Monitor') > start.indexOf('Show-Addresses $Http $net $nets'), 'the dashboards come after the address');
});

test('lan/*.ps1 in Windows PowerShell: network, firewall, passwords, the launcher\'s versions and the icon', { skip: NO_LAN || (process.platform === 'win32' ? false : 'Windows only'), timeout: 600_000 }, () => {
  // An empty PSModulePath, as in lan.cmd: PowerShell 7's would keep Windows PowerShell from its own commands.
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(LAN, 'test.ps1')], { encoding: 'utf8', env: { ...process.env, PSModulePath: '' } });
  const bad = r.stdout.split(/\r?\n/).filter((l) => l.startsWith('FAIL'));
  assert.deepEqual(bad, []);
  assert.equal(r.status, 0, r.stderr.slice(0, 2000) || r.stdout.slice(-500));
  assert.match(r.stdout, /^0 failed/m);
});
