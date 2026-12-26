// The big line across the screen (src/ui/bigLine.ts): a wave's name can be read before the next line takes its place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BigLine, READ, STANDS } from './bigLine.ts';

/** What stood on the screen and for how long, at 60 pictures a second: [text, seconds]. */
function screen() {
  const seen = [];
  let on = null;
  const line = new BigLine((l) => {
    on = l;
    if (l) seen.push([l.big, 0]);
  });
  return {
    line,
    seen: () => seen.map(([t, s]) => [t, Math.round(s * 10) / 10]),
    run(seconds) {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        if (on) seen[seen.length - 1][1] += 1 / 60;
        line.tick(1 / 60);
      }
    },
  };
}

test('a line stands three seconds, and an ordinary one makes way at once', () => {
  const s = screen();
  s.line.say('Medkit', '');
  s.run(0.5);
  s.line.say('Ammo', '');
  s.run(5);
  assert.deepEqual(s.seen(), [['Medkit', 0.5], ['Ammo', STANDS]]);
});

test("a wave's name can be read before the warning that comes right after it, and that one before a pickup", () => {
  const s = screen();
  s.line.say('Wave 4', 'Rain', READ);
  s.line.say('They throw', '', READ);
  s.run(1);
  s.line.say('Ammo', '');
  s.run(10);
  assert.deepEqual(s.seen(), [['Wave 4', READ], ['They throw', READ], ['Ammo', STANDS]]);
});

test('of the pickups that waited only the newest is told', () => {
  const s = screen();
  s.line.say('Wave 2', '', READ);
  for (const n of ['Ammo', 'Medkit', 'Armour']) s.line.say(n, ''), s.run(0.2);
  s.run(10);
  assert.deepEqual(s.seen(), [['Wave 2', READ], ['Armour', STANDS]]);
});

test('a line after a name that has been read long enough comes at once', () => {
  const s = screen();
  s.line.say('Wave 2', '', READ);
  s.run(READ + 0.5);
  s.line.say('Ammo', '');
  s.run(5);
  assert.deepEqual(s.seen(), [['Wave 2', READ + 0.5], ['Ammo', STANDS]]);
});
