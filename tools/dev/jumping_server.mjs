// A server for tools/dev/jumping.mjs --together: a page may put itself and a horse somewhere (`devput`), so nobody has to
// ride to the ring first, and nobody starts under a parachute. On this computer only; nothing of it is in the game.
//
//   cd web && ADMIN_PASSWORD=... PORT=8821 node ../tools/dev/jumping_server.mjs
import { pathToFileURL } from 'node:url';

const of = (file) => import(pathToFileURL(`${process.cwd()}/${file}`).href);
const { Game } = await of('server/game.mjs');
const { handle } = Game.prototype;
Game.prototype.handle = function (name, p, raw) {
  let m = null;
  try {
    m = JSON.parse(raw);
  } catch {}
  if (m?.t !== 'devput') return handle.call(this, name, p, raw);
  Object.assign((p.state ??= {}), { x: m.x, y: m.y, z: m.z });
  Object.assign(p, { drop: null, budget: 0.5, vbudget: 0.5, movedAt: Date.now() });
  this.moved(p);
  const horse = this.horses[m.horse];
  if (!horse) return;
  Object.assign(horse, { x: m.hx, z: m.hz, yaw: m.yaw, speed: 0, jump: 0, rider: null, parked: true });
  this.broadcastThing({ t: 'horse', horse }, 'horse', horse);
};
await of('server.mjs');
