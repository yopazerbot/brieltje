// A server for tools/dev/stones_mp.mjs: from the first wave on two zombies come out, both with cobblestones (shared/stones.mjs),
// they throw in high, slow arcs that a slow page can follow, and no swipe takes any health. On this computer only; nothing of
// it is in the game.
//
//   cd web && ADMIN_PASSWORD=... PORT=8521 node ../tools/dev/stones_server.mjs
import { pathToFileURL } from 'node:url';

const of = (file) => import(pathToFileURL(`${process.cwd()}/${file}`).href);
const { STONE } = await of('shared/stones.mjs');
const { Horde } = await of('shared/zombies.mjs');
Object.assign(STONE, { from: 1, per: 1, last: -1, every: [2500, 3200], alone: 0, air: [2, 2.3], spare: 3000 });
const { begin } = Horde.prototype;
Horde.prototype.begin = function (...a) {
  begin.apply(this, a);
  Object.assign(this, { toSpawn: 2, bigs: 0, runners: 0, hurls: [0, 1] });
};
Horde.prototype.hurt = () => {};
await of('server.mjs');
