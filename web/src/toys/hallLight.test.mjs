// The stage's lamps are put into the café's own shaders (toys/hallLight.ts), at places of its text that must stay there:
// if world/cafeRoomsLook.ts writes them another way, the lamps would quietly stay out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

test("the café's shaders still have the places the stage's lamps go into", () => {
  const light = read('./hallLight.ts');
  const look = read('../world/cafeRoomsLook.ts');
  const others = [...light.matchAll(/'(reflectedLight\.direct\w+ \*= 0\.3;)'/g)].map((m) => m[1]);
  assert.equal(others.length, 2);
  for (const o of others) assert.equal(look.split(o).length, 2, o);
  for (const name of ['spAxes', 'vRoom']) assert.match(look, new RegExp(`(uniform vec4|varying vec3) ${name};`));
  assert.ok(!look.includes('lights_fragment_end'), "three's own text is left where it is");
  for (const use of ['things', 'shell', 'cut']) assert.ok(look.includes(`'${use}'`), use);
  assert.match(look, /m\.name = `\$\{this\.extra\?\.name \?\? 'sparrenhof'\} \$\{use\}`/);
});
