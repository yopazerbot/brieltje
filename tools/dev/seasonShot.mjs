// A screenshot on a day of the year (?day= in the address, world/season.ts): the trees and the grass through the seasons
// (leafYear) and the sun as high as it stands that day (noonSunHeight), both from the start.
//   node tools/dev/seasonShot.mjs out.png 2027-01-20 x z feet yaw pitch   (the dev server on :5300)
import { launch, startGame } from './cdp.mjs';
const [out, day, x, z, feet, yaw, pitch] = process.argv.slice(2);
const b = await launch({ port: 9348 });
await startGame(b, `http://localhost:5300/?village&day=${encodeURIComponent(day)}`);
await b.evaluate(`briel.three.applyQuality("high")`, false);
await b.evaluate(`briel.teleport(${x}, ${z}, ${feet}, ${yaw}, ${pitch}); briel.player.flying = true`, false);
await new Promise((r) => setTimeout(r, 10000));
await b.screenshot(out);
b.close();
