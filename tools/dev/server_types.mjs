// The type checker over the server (web/server.mjs, web/lan.mjs and everything they load; web/tsconfig.server.json): a name
// that doesn't exist, an import that isn't there, a call with too many arguments. The server is plain JavaScript, so nothing
// else says so before that line runs, on a game night perhaps.
//
//   node tools/dev/server_types.mjs            what is new against tools/dev/server_types.txt; exit 1 when something is
//   node tools/dev/server_types.mjs --all      everything it says
//   node tools/dev/server_types.mjs --update   write server_types.txt again
//
// What it said the day it was first run (27 Dec 2026) was read one by one and none of it was a fault: a class that takes its
// parts with Object.assign, a function with fewer names than it is given. Those stand in server_types.txt, without line
// numbers. A new one: fix it, or describe the thing better (a JSDoc type, the .d.mts beside a shared file). --update is for
// one that is truly no fault, and for taking out those that are gone.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WEB = resolve(import.meta.dirname, '../../web');
const KNOWN = join(import.meta.dirname, 'server_types.txt');

/** What tsc printed: [the message as it is kept (file, code, text; no line number, no long type written out), the whole line]. */
export function messages(out) {
  return out.split('\n').map((l) => l.trimEnd()).flatMap((line) => {
    const m = line.match(/^(\S.*?)\(\d+,\d+\): error (TS\d+): (.*)$/);
    return m ? [[`${m[1].replaceAll('\\', '/')} ${m[2]} ${m[3].replace(/\{.*/, '{').slice(0, 160).trimEnd()}`, line]] : [];
  });
}

/** Those of `now` that `known` (a list, one per time it is said) doesn't have, and how many of `known` are gone. */
export function news(now, known) {
  const left = new Map();
  for (const k of known) left.set(k, (left.get(k) ?? 0) + 1);
  const fresh = now.filter(([k]) => {
    const n = left.get(k) ?? 0;
    if (n) left.set(k, n - 1);
    return !n;
  });
  return { fresh: fresh.map(([, line]) => line), gone: [...left.values()].reduce((a, b) => a + b, 0) };
}

/** The list as it is written: each message once, with how often. */
export const written = (keys) => {
  const n = new Map();
  for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
  return `${[...n].map(([k, c]) => `${c} ${k}`).sort((a, b) => (a.slice(a.indexOf(' ')) < b.slice(b.indexOf(' ')) ? -1 : 1)).join('\n')}\n`;
};
export const read = (text) => text.split('\n').filter(Boolean).flatMap((l) => Array(Number(l.slice(0, l.indexOf(' ')))).fill(l.slice(l.indexOf(' ') + 1)));

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const tsc = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false', '-p', 'tsconfig.server.json'], { cwd: WEB, encoding: 'utf8', maxBuffer: 1 << 28 });
  const now = messages(tsc.stdout ?? '');
  // Said nothing though it failed, or can't find the packages: no answer is not a good answer.
  if (tsc.status === null || (tsc.status && !now.length) || now.some(([k]) => /TS2688|TS7016|TS5\d{3}\b/.test(k))) {
    console.log(`${tsc.stdout}${tsc.stderr}`.trim().slice(0, 2000) || `the type checker gave no answer: ${tsc.error?.message ?? tsc.status}`);
    console.log('the types of the server could not be checked: npm ci in web/');
    process.exit(2);
  }
  if (process.argv.includes('--all')) console.log(now.map(([, line]) => line).join('\n'));
  else if (process.argv.includes('--update')) {
    writeFileSync(KNOWN, written(now.map(([k]) => k)));
    console.log(`${KNOWN}: ${now.length} known`);
  } else {
    const { fresh, gone } = news(now, read(readFileSync(KNOWN, 'utf8')));
    if (fresh.length) console.log(fresh.join('\n'));
    console.log(`the server's types: ${fresh.length} new, ${now.length - fresh.length} known${gone ? `, ${gone} gone (--update takes them out)` : ''}`);
    process.exit(fresh.length ? 1 : 0);
  }
}
