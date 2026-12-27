// The check before anything goes public. A push to `main` is public for good and live on brieltje.be minutes later, so git
// itself runs this first (the pre-push hook) and stops the push when something is wrong.
//
//   node tools/dev/before_push.mjs            check what HEAD would add to main: words, then types and every test (about 2 min)
//   node tools/dev/before_push.mjs --words    the words alone (seconds)
//   node tools/dev/before_push.mjs --install  put the hook in this clone; it holds for all its worktrees
//
// A tree that passed is remembered (in .git), so a push right after a check takes seconds. A test that fails is run once more
// by itself: some measure time and fail on a busy PC. Twice is a fault.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { run } from 'node:test';
import { KINDS, wordsIn, wordsInMessage } from '../../web/shared/publicWords.mjs';

const REPO = resolve(import.meta.dirname, '../..');
const WEB = join(REPO, 'web');
const NONE = /^0+$/;
/** Never in the repository, whatever .gitignore says that day (AGENTS.md, Privacy). */
const PRIVATE = /^(source|images|private-src|feedback|web\/\.private|web\/\.data)\//;
/** What a key or a login looks like: a private key, a database address with a password, the usual tokens. */
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?:\/\/[^\s:/$`'"]+:[^\s@$`'"]+@|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_\w{30,}|\bAKIA[0-9A-Z]{16}\b|\bsk-[A-Za-z0-9_-]{30,}/;
const HOOK = `#!/bin/sh
# Brieltje: tools/dev/before_push.mjs --install wrote this. Nothing goes public unchecked.
T="$(git rev-parse --show-toplevel)/tools/dev/before_push.mjs"
[ -f "$T" ] || { echo "Brieltje: this branch is older than the check before a push. Put the work on top of main first."; exit 1; }
exec node "$T" --hook "$@"
`;

/**
 * Inside a hook git names the repository in the environment (GIT_DIR and more), and every git started from here follows that
 * name, wherever it runs: a test that makes a repository of its own would write into this one. Out with them, before anything.
 */
export function forgetRepository(env = process.env) {
  for (const k of execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' }).split('\n').filter(Boolean)) delete env[k];
}

const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
const ok = (...a) => spawnSync('git', a, { cwd: REPO, stdio: 'ignore' }).status === 0;

/**
 * What is wrong with the commits `from`..`to`: each becomes public by itself, a word taken out in a later one included.
 * What can't be read is wrong as well: a name git can't print as it is, a file that isn't plain text.
 */
export function readCommits(from, to, repo = REPO) {
  const bad = [];
  const read = (args, more) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'], ...more });
  const end = randomBytes(12).toString('hex'); // where a message stops: nothing in it can say so before its end
  // A merge shows what it changed against its first parent. The names' form is fixed here, whatever this PC's git is set to.
  // Asked for some files only, git leaves out a side branch that came to nothing: --full-history has every commit.
  const log = (...a) => read(['-c', 'core.quotePath=false', 'log', '--reverse', '--full-history', '--diff-merges=first-parent', '--no-renames', ...a]);
  const PATCH = ['-p', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=0', '--src-prefix=a/', '--dst-prefix=b/'];

  const short = new Map();
  for (const part of log('--no-patch', `--format=%H %h%n%B${end}`, `${from}..${to}`).split(`${end}\n`)) {
    const [name, ...lines] = part.split('\n');
    const [whole, commit] = name.split(' ');
    short.set(whole, commit);
    for (const line of lines) {
      for (const w of wordsInMessage(line)) bad.push(`${commit} message: "${w}"`);
      if (SECRET.test(line)) bad.push(`${commit} message: looks like a key or a password`);
    }
  }

  // The lines each commit adds to what should be text, read as text even where git takes it for binary.
  let [commit, file, head] = ['', '', true];
  for (const line of log(...PATCH, '--text', `--format=${end}%h`, `${from}..${to}`, '--', '.', ...KINDS.map((k) => `:(exclude,glob)**/*${k}`)).split('\n')) {
    if (line.startsWith(end)) [commit, file, head] = [line.slice(end.length), '', true];
    else if (line.startsWith('diff --git ')) [file, head] = ['', true];
    else if (head && line.startsWith('+++ ')) {
      if (line.startsWith('+++ b/')) file = line.slice(6).replace(/\t$/, '');
      else if (line !== '+++ /dev/null') bad.push(`${commit} ${line.slice(4)}: a file name that can't be read`);
    } else if (line.startsWith('@@')) head = false;
    else if (!head && line.startsWith('+')) {
      const text = line.slice(1);
      if (/[\0\ufffd]/.test(text)) bad.push(`${commit} ${file}: not plain text. A new kind of file belongs in KINDS (web/shared/publicWords.mjs)`);
      for (const w of wordsIn(file, text)) bad.push(`${commit} ${file}: "${w}"`);
      if (SECRET.test(text)) bad.push(`${commit} ${file}: looks like a key or a password`);
      if (text.endsWith('\r')) bad.push(`${commit} ${file}: a Windows line end`);
    }
  }
  // Pictures, models, lock files: no words to look for, but a key can sit in any of them. Each one whole, byte by byte.
  const blobs = new Map(); // what it holds, by its hash: where it came in
  const raw = log('--raw', '-z', '--no-abbrev', '--diff-filter=d', `--format=${end}%H`, `${from}..${to}`, '--', ...KINDS.map((k) => `:(glob)**/*${k}`)).split('\0');
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i].lastIndexOf(end);
    if (c >= 0) commit = short.get(raw[i].slice(c + end.length).trim());
    const m = raw[i].match(/^\n?:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [A-Z]/);
    if (m) blobs.set(m[1], `${commit} ${raw[++i]}`);
  }
  if (blobs.size) {
    const all = read(['cat-file', '--batch'], { encoding: 'buffer', input: Buffer.from(`${[...blobs.keys()].join('\n')}\n`) });
    let read1 = 0;
    for (let at = 0; at < all.length; read1++) {
      const nl = all.indexOf(10, at);
      const [hash, type, size] = all.toString('latin1', at, nl).split(' ');
      if (type !== 'blob') throw new Error(`git has no ${hash}`);
      if (SECRET.test(all.toString('latin1', nl + 1, nl + 1 + Number(size)))) bad.push(`${blobs.get(hash)}: looks like a key or a password`);
      at = nl + 1 + Number(size) + 1;
    }
    if (read1 !== blobs.size) throw new Error(`${read1} of ${blobs.size} files read`);
  }
  // The names by themselves: a picture has no lines to show, and one that is only deleted was public already.
  for (const f of log('--name-only', '--diff-filter=d', '-z', '--format=', `${from}..${to}`).split('\0')) if (PRIVATE.test(f.trim())) bad.push(`${f.trim()}: a private folder`);
  return [...new Set(bad)];
}

/** Every test, and once more by itself what failed. The files that failed twice. */
async function tests() {
  process.env.ADMIN_PASSWORD ||= randomBytes(18).toString('base64url'); // the servers the tests start need one; for this run only
  process.chdir(WEB);
  const files = globSync(['server/**/*.test.mjs', 'shared/**/*.test.mjs', 'src/**/*.test.mjs'], { cwd: WEB }).map((f) => join(WEB, f));
  const go = async (list, concurrency) => {
    const failed = new Map();
    const n = { pass: 0, fail: 0, skip: 0 };
    for await (const { type, data } of run({ files: list, concurrency, cwd: WEB })) {
      if (type !== 'test:pass' && type !== 'test:fail') continue;
      if (type === 'test:fail') failed.set(resolve(data.file ?? data.name), [...(failed.get(resolve(data.file ?? data.name)) ?? []), `${data.name}: ${String(data.details?.error?.cause?.message ?? data.details?.error?.message ?? '').split('\n')[0]}`]);
      n[type === 'test:fail' ? 'fail' : data.skip !== undefined ? 'skip' : 'pass']++;
    }
    return { failed, n };
  };
  const first = await go(files, Math.max(4, Math.floor(cpus().length * 0.7)));
  console.log(`tests: ${files.length} files, ${first.n.pass} passed, ${first.n.fail} failed, ${first.n.skip} skipped`);
  if (!first.failed.size) return [];
  const again = await go([...first.failed.keys()].filter((f) => existsSync(f)), 1);
  for (const f of first.failed.keys()) if (!again.failed.has(f)) console.log(`  passed the second time, by itself: ${f.slice(WEB.length + 1)} (${first.failed.get(f)[0]})`);
  return [...again.failed].flatMap(([f, list]) => list.map((l) => `test ${f.slice(WEB.length + 1)}: ${l}`));
}

/** Types, the code map, every test and the live database's code, on the files as they are here. What is wrong. */
async function checkTree(from) {
  const bad = [];
  const node = (...a) => spawnSync(process.execPath, a, { cwd: WEB, encoding: 'utf8' });
  const tsc = node('node_modules/typescript/bin/tsc', '--noEmit', '-p', '.');
  if (tsc.status) bad.push(`types: ${(tsc.stdout || tsc.stderr).trim().split('\n').slice(0, 10).join('\n  ')}`);
  const server = node('../tools/dev/server_types.mjs');
  if (server.status) bad.push(`types of the server: ${(server.stdout || server.stderr).trim().split('\n').slice(0, 10).join('\n  ')}`);
  const map = node('../tools/dev/codemap.mjs', '--check');
  if (map.status) bad.push('docs/CODEMAP.md is behind: node tools/dev/codemap.mjs, and commit it');
  if (bad.length) return bad; // no use in two minutes of tests
  bad.push(...await tests());
  const pg = node('../tools/dev/store_pg.mjs');
  if (pg.status === 2 && git('diff', '--name-only', from, 'HEAD', '--', 'web/server/store.mjs').trim()) bad.push('web/server/store.mjs changed and no Docker is running to test it on a real Postgres');
  else if (pg.status === 2) console.log('the live database code: not tested (no Docker), and not changed');
  else if (pg.status) bad.push(`the live database code: ${pg.stdout.split('\n').filter((l) => /✖/.test(l)).slice(0, 10).join('\n  ')}`);
  else console.log('the live database code: tested on a real Postgres');
  return bad;
}

const DONE = join(resolve(REPO, git('rev-parse', '--git-common-dir').trim()), 'brieltje-checked');
const seen = () => (existsSync(DONE) ? readFileSync(DONE, 'utf8').split('\n').filter(Boolean) : []);

/** Whether `sha` may go to main, whose tip is `from`. Says why not. */
async function check(sha, from, wordsOnly) {
  const n = Number(git('rev-list', '--count', `${from}..${sha}`));
  const bad = readCommits(from, sha);
  console.log(`${n} commit${n === 1 ? '' : 's'} to go public: ${bad.length ? `${bad.length} things in them that may not` : 'words, keys and line ends fine'}`);
  if (bad.length) return say(bad);
  if (wordsOnly) return true;
  const tree = git('rev-parse', `${sha}^{tree}`).trim();
  if (seen().includes(tree)) {
    console.log('tested before, exactly like this');
    return true;
  }
  if (git('rev-parse', 'HEAD^{tree}').trim() !== tree || git('status', '--porcelain').trim()) return say([`${sha.slice(0, 8)} was never tested. Check it out in a clean worktree and run node tools/dev/before_push.mjs`]);
  const wrong = await checkTree(from);
  if (wrong.length) return say(wrong);
  if (git('status', '--porcelain').trim()) return say(['the tests left changed files behind: git status']);
  writeFileSync(DONE, `${[...seen(), tree].slice(-50).join('\n')}\n`);
  return true;
}
function say(bad) {
  console.log(bad.slice(0, 40).map((b) => `✖ ${b}`).join('\n'));
  if (bad.length > 40) console.log(`  and ${bad.length - 40} more`);
  return false;
}

/** Git's own question at a push: a line per ref on stdin, "<here> <sha> <there> <sha there>". */
async function hook() {
  for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
    const [, sha, there, old] = line.split(' ');
    if (there !== 'refs/heads/main') return say([`${there}: only main goes public from this PC (AGENTS.md)`]);
    if (NONE.test(sha)) return say(['main is never deleted']);
    if (!NONE.test(old) && !ok('merge-base', '--is-ancestor', old, sha)) return say(['main has commits this doesn\'t have: git fetch, and put the work on top. Never force']);
    if (!await check(git('rev-parse', `${sha}^{commit}`).trim(), NONE.test(old) ? 'origin/main' : old, false)) return false;
  }
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  forgetRepository();
  const has = (o) => process.argv.includes(o);
  let good = true;
  if (has('--install')) {
    const at = join(resolve(REPO, git('rev-parse', '--git-common-dir').trim()), 'hooks', 'pre-push');
    if (existsSync(at) && !readFileSync(at, 'utf8').includes('Brieltje')) good = say([`${at} is somebody else's hook: left alone`]);
    else writeFileSync(at, HOOK, { mode: 0o755 }), console.log(`${at}: in place`);
  } else if (has('--hook')) good = await hook();
  else good = await check(git('rev-parse', 'HEAD').trim(), 'origin/main', has('--words'));
  console.log(good ? 'OK' : 'NOT OK: nothing goes out');
  process.exit(good ? 0 : 1);
}
