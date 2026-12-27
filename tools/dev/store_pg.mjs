// The store's tests on a real Postgres (web/server/store.test.mjs), as brieltje.be has one: starts a throwaway one in Docker
// on this PC, runs the tests on it and removes it, whatever happens. Never the live database: the address is made here, and
// the test refuses any other. Usage, from anywhere: node tools/dev/store_pg.mjs [--image postgres:17-alpine] (18 without it, as live) [test file …]
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const web = resolve(import.meta.dirname, '../../web');
const args = process.argv.slice(2);
const at = args.indexOf('--image');
const image = at >= 0 ? args.splice(at, 2)[1] : 'postgres:18-alpine';
const files = args.length ? args : ['server/store.test.mjs'];
const docker = (...a) => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, POSTGRES_PASSWORD: password } }).trim();
const password = randomBytes(18).toString('base64url');
const name = `brieltje-store-test-${process.pid}`;

try {
  docker('version', '--format', '{{.Server.Version}}');
} catch {
  console.log('No Docker running: the live database code was NOT tested.');
  process.exit(2);
}
let code = 1;
const stop = () => {
  try {
    docker('rm', '-f', '-v', name);
  } catch {
    // never started
  }
};
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => (stop(), process.exit(1)));
try {
  // The password by its name only (never on a command line); a port of its own that only this PC reaches; nothing kept.
  docker('run', '-d', '--rm', '--pull', 'missing', '--name', name, '-e', 'POSTGRES_PASSWORD', '-e', 'POSTGRES_DB=brieltje_test', '-p', '127.0.0.1::5432', image, '-c', 'fsync=off');
  const port = docker('port', name, '5432').split('\n')[0].split(':').pop();
  const url = `postgres://postgres:${password}@127.0.0.1:${port}/brieltje_test`;
  const { Client } = createRequire(resolve(web, 'package.json'))('pg');
  for (let i = 0; ; i++) {
    const c = new Client({ connectionString: url, connectionTimeoutMillis: 2000 });
    try {
      await c.connect();
      console.log((await c.query('show server_version')).rows[0].server_version.split(' ')[0], 'ready');
      await c.end();
      break;
    } catch (e) {
      c.end().catch(() => {});
      if (i > 60) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  code = await new Promise((done) => {
    // One file at a time: each empties the database.
    const p = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], { cwd: web, stdio: 'inherit', env: { ...process.env, TEST_PG_URL: url } });
    p.on('exit', (c) => done(c ?? 1));
  });
} finally {
  stop();
}
process.exit(code);
