// The stage's lamps and the party's light are put into the café's own shaders (toys/hallLight.ts, partyShade.ts), at places
// of its text that must stay there: if world/cafeRoomsLook.ts writes them another way, they would quietly stay out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PARTY, PARTY_BALL, PARTY_FIRST, PLACES, PLACES_LOW } from './partyShade.ts';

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

test("and those the party's light goes into", () => {
  const look = read('../world/cafeRoomsLook.ts');
  for (const [there, ours] of [...PLACES, ...PLACES_LOW]) {
    assert.equal(look.split(there).length, 2, there);
    assert.notEqual(there, ours);
  }
  // What it asks of them: known by these names there.
  for (const name of ['K_MIRROR', 'K_GLOW_SOFT', 'spGlow', 'spGain', 'world_', 'vMade']) assert.match(look, new RegExp(`\\b${name}\\b`), name);
  for (const name of ['hlDim', 'hlSpots', 'hlGlow', 'hlGlint']) assert.match(PARTY_FIRST + PARTY_BALL + PARTY, new RegExp(`vec3 ${name}\\(`), name);
  // A name three's own shaders use too would not compile.
  assert.doesNotMatch(PARTY_FIRST + PARTY_BALL + PARTY, /\b(PI|saturate|diffuse|emissive)\b\s*=/);
});
