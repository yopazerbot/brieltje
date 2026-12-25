// The last sunlight in a room fades as night comes. Run: node --test src/world/sunIn.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SUN_GONE, sunIn } from './sunIn.ts';

test('from dusk to night it fades away, no frame of it a step', () => {
  // As the change runs (world/weather.ts, about two and a half minutes): the sun's strength, the night and with them the share go down together.
  const [duskSun, duskNight] = [0.55, 0.6];
  const steep = 0.0256 / (duskSun * (1 - duskNight));
  let was = null;
  let most = 0;
  let gone = null;
  for (let blend = 0; blend <= 1; blend += 1 / (150 * 60)) {
    const sun = duskSun * (1 - blend);
    const share = steep * sun * (1 - (duskNight + (1 - duskNight) * blend));
    const light = sun * sunIn(share);
    if (was !== null) most = Math.max(most, Math.abs(light - was));
    was = light;
    if (gone === null && share <= SUN_GONE) gone = light;
  }
  assert.ok(most < 0.002, `${most.toFixed(4)} of the sun in one frame`);
  assert.equal(gone, 0, 'its shadows go when none of it is left');
  assert.equal(was, 0);
});

test('by day all of it falls in, in the dark none', () => {
  for (const share of [0.0256, 0.04, 0.3, 1]) assert.equal(sunIn(share), 1);
  for (const share of [0, 0.005, SUN_GONE]) assert.equal(sunIn(share), 0);
});
