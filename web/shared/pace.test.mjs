// How fast people go on foot (shared/pace.mjs): one number for the page and the server. Run: node --test shared/pace.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { RUN, RUN_FACTOR, WALK } from './pace.mjs';
import { RUN_SPEED } from '../server/game.mjs';
import { RUN as FLOORS_RUN } from '../server/floors.mjs';

const text = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('walking 1.4 m/s, running 2.5 times that, the server\'s limit a jitter\'s room over it', () => {
  assert.deepEqual([WALK, RUN_FACTOR, RUN], [1.4, 2.5, 3.5]);
  assert.ok(Math.abs(RUN_SPEED - 4.55) < 1e-9, `${RUN_SPEED}`);
  assert.equal(FLOORS_RUN, RUN);
});

test('the page runs as fast as the server allows for: player.ts and main.ts have these numbers, their own copy or this file\'s', () => {
  const player = text('../src/player.ts');
  const own = player.match(/\bSPRINT_FACTOR = ([0-9.]+)/);
  if (own) assert.equal(Number(own[1]), RUN_FACTOR);
  else assert.match(player, /import \{[^}]*\bRUN_FACTOR\b[^}]*\} from '[./]*shared\/pace\.mjs'/);
  const main = text('../src/main.ts');
  const walk = main.match(/\bREAL_WALK = ([0-9.]+)/);
  if (walk) assert.equal(Number(walk[1]), WALK);
  else assert.match(main, /from '[./]*shared\/pace\.mjs'/);
});

test('no file of the server has a copy of its own', () => {
  const dir = new URL('../server/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /1\.4 \* 2\.5/, f);
});
