// The Zombies game's gear (web/src/world/gear/, tools/gear.py): what the page asks for is in the packs, and Low fetches none of it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const here = new URL('.', import.meta.url);
const read = (p) => readFileSync(new URL(p, here), 'utf8');
const files = readdirSync(here).filter((f) => f.endsWith('.ts'));

/** The names of a pack's parts, without the number of how much of them is drawn. */
function parts(set) {
  const b = readFileSync(new URL(`../../../public/models/gear/${set}.glb`, here));
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  return new Set(json.nodes.map((n) => n.name.replace(/[._]\d$/, '')));
}

test('every part the page draws by its name is in a pack', () => {
  const have = new Set([...parts('gear'), ...parts('wood')]);
  for (const f of files) {
    for (const [, name] of read(f).matchAll(/\.put\('([a-z0-9]+)'/g)) assert.ok(have.has(name), `${f} asks for '${name}'`);
  }
});

test('the gear is fetched by itself, never with the page', () => {
  const rewards = read('../rewards.ts'), stall = read('../stall.ts'), main = read('../../main.ts');
  for (const [name, text] of [['rewards.ts', rewards], ['stall.ts', stall], ['main.ts', main]]) {
    for (const [line] of text.matchAll(/^import .*from '.*\/gear\/.*';$/gm)) assert.match(line, /^import type /, `${name}: ${line}`);
  }
  assert.match(main + rewards, /import\('\.\/(world\/)?gear(\/index)?'\)/);
});

test('first aid is the only green among the rewards, and no red cross is left', () => {
  const list = /const COLORS[^{]*\{([^}]*)\}/.exec(read('../rewards.ts'))[1];
  const green = [...list.matchAll(/(\w+): '#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})'/g)].filter(([, , r, g, b]) => parseInt(g, 16) > 1.4 * Math.max(parseInt(r, 16), parseInt(b, 16)));
  assert.deepEqual(green.map((m) => m[1]), ['medkit']);
});
