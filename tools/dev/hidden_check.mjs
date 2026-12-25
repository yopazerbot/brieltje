/**
 * What the houses hide isn't drawn (web/src/world/hidden.ts): is it really out of sight?
 *
 * Goes round the village's roads, and at each place draws the scene twice in one go, with and without the hiding, eight
 * ways round from an eye on foot and one behind and above it. The two pictures have to be the same. Prints the places
 * where they differ, with the houses the line of sight to the differing spot passes through (a block that stands for a
 * house but isn't closed: an open shed, a passage, a glass front), and how many triangles and draw calls it saves.
 *
 *   node tools/dev/hidden_check.mjs <cdp port> <url> [quality] [places] [first] [out dir] [least]
 *   `places`: how many, or "x,z x,z ..." to go to these; `least`: pixels that have to differ to be told (3)
 *
 * A development build (`window.briel`): the dev server, or a build made with NODE_ENV=development.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, startGame } from './cdp.mjs';

const [port, url, quality = 'medium', places = '60', first = '0', out = '', least = '3'] = process.argv.slice(2);
const read = (file) => JSON.parse(readFileSync(new URL(`../../web/${file}`, import.meta.url), 'utf8'));

// Points along the roads, every 25 m or so, in an order that visits all of the village early.
const spots = [];
for (const p of [...read('src/data/village.json').prisms, ...read('src/data/house_shell.json').surroundings.prisms]) {
  if (p.m !== 'road') continue;
  const ring = p.p[0];
  for (let i = 0; i < ring.length; i++) {
    const [[ax, az], [bx, bz]] = [ring[i], ring[(i + 1) % ring.length]];
    const l = Math.hypot(bx - ax, bz - az);
    for (let s = 12; s < l; s += 25) spots.push([ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l]);
  }
}
const list = [];
if (places.includes(',')) list.push(...places.trim().split(/\s+/).map((p) => p.split(',').map(Number)));
else for (let k = 0, step = 389; k < spots.length; k++) list.push(spots[(k * step) % spots.length]);
const go = places.includes(',') ? list : list.slice(Number(first), Number(first) + Number(places));

const b = await launch({ port: Number(port), width: 1000, height: 700 });
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${quality}');localStorage.setItem('briel.spawn','church');localStorage.setItem('briel.steps','done');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.playMode','explore')` });
  await startGame(b, `${url}?day=2026-12-24`, { village: true, noAsk: true });
  await b.waitFor('!!window.briel', 90000);
  await b.sleep(9000);
  await b.evaluate(`briel.three.holdQuality(true); briel.three.weather.setSolo('cloudy')`);
  await b.waitFor('briel.three.hidden && !briel.three.hidden.off && briel.three.hidden.roofed', 60000);
  await b.evaluate(`(() => {
    const T = briel.three, R = T.renderer, cam = T.composer.passes.map((p) => p.camera).find((c) => c?.isPerspectiveCamera), scene = T.scene;
    const [W, H] = [640, 400];
    // The picture's own kind of target: a byte one, with depth.
    const target = cam.position.constructor && new (T.composer.renderTarget1.constructor)(W, H, { depthBuffer: true });
    target.texture.type = 1009;
    const [a, c] = [new Uint8Array(W * H * 4), new Uint8Array(W * H * 4)];
    const canvas = document.createElement('canvas'); canvas.width = W + H; canvas.height = H * 2;
    const g = canvas.getContext('2d');
    const draw = (off, into) => {
      T.hidden.off = off;
      const t0 = { t: 0, n: 0 };
      const real = R.renderBufferDirect;
      R.renderBufferDirect = function (camera, ...rest) { const i = R.info.render, [t, n] = [i.triangles, i.calls]; const r = real.call(this, camera, ...rest); if (camera === cam) { t0.t += R.info.render.triangles - t; t0.n += R.info.render.calls - n; } return r; };
      const was = R.getRenderTarget();
      R.setRenderTarget(target); R.clear(); R.render(scene, cam);
      R.readRenderTargetPixels(target, 0, 0, W, H, into);
      R.setRenderTarget(was);
      R.renderBufferDirect = real;
      return t0;
    };
    const crossed = (ex, ez, dx, dz) => T.hidden.houses.map((h) => {
      let near = Infinity;
      for (let i = 0, j = h.ring.length - 2; i < h.ring.length; j = i, i += 2) {
        const [ax, az] = [h.ring[j], h.ring[j + 1]], [wx, wz] = [h.ring[i] - ax, h.ring[i + 1] - az];
        const det = dx * wz - dz * wx; if (Math.abs(det) < 1e-9) continue;
        const s = ((ax - ex) * wz - (az - ez) * wx) / det, t = ((ax - ex) * dz - (az - ez) * dx) / det;
        if (s > 0 && t >= 0 && t <= 1) near = Math.min(near, s);
      }
      return [near, h];
    }).filter((e) => e[0] < 130).sort((p, q) => p[0] - q[0]).slice(0, 3).map(([d, h]) => Math.round(d) + ' m: (' + h.x.toFixed(1) + ', ' + h.z.toFixed(1) + ')' + (h.modelled ? ' model' : '') + ' top ' + h.top.toFixed(1));
    const within = (x, z) => T.hidden.houses.some((h) => {
      let hit = false;
      for (let i = 0, j = h.ring.length - 2; i < h.ring.length; j = i, i += 2) {
        const [xi, zi, xj, zj] = [h.ring[i], h.ring[i + 1], h.ring[j], h.ring[j + 1]];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
      }
      return hit;
    });
    // What was left out there: of all that the walls hide in this view, the first whose drawing gives the pixel back its
    // colour (halving the list each time), its box, and the houses without which it would have been drawn.
    const proto = Object.getPrototypeOf(T.hidden.eyes[0]), hides = proto.hides;
    const missing = (at) => {
      let [k, lo, hi, box, wall] = [0, 0, Infinity, null, null];
      proto.hides = function (...q) { if (!hides.apply(this, q)) return false; const i = k++; if (i >= lo && i < hi) { [box, wall] = [q, this]; return false; } return true; };
      const [d, e] = [new Uint8Array(a.length), a.slice(at * 4, at * 4 + 3)];
      const right = () => { k = 0; draw(false, d); return Math.abs(d[at * 4] - e[0]) + Math.abs(d[at * 4 + 1] - e[1]) + Math.abs(d[at * 4 + 2] - e[2]) < 10; };
      right(); hi = k;
      if (!right()) { proto.hides = hides; return 'not by leaving something out'; }
      while (hi - lo > 1) { const [from, to] = [lo, hi]; hi = (lo + hi) >> 1; if (!right()) [lo, hi] = [hi, to]; }
      right();
      proto.hides = hides;
      const all = T.hidden.houses, by = [];
      for (const h of all) {
        if (Math.hypot(h.x - wall.x, h.z - wall.z) - h.r > 130) continue;
        T.hidden.houses = all.filter((o) => o !== h); T.hidden.made++;
        if (!T.hidden.from(wall.x, wall.y, wall.z).hides(...box)) by.push('(' + h.x.toFixed(1) + ', ' + h.z.toFixed(1) + ')' + (h.modelled ? ' model' : '') + ' top ' + h.top.toFixed(1) + ', ' + (h.under ? h.under.length / 5 : 0) + ' under its roof');
        T.hidden.houses = all;
      }
      T.hidden.made++;
      return 'left out ' + (box[2] - box[0]).toFixed(1) + ' x ' + (box[3] - box[1]).toFixed(1) + ' m at (' + ((box[0] + box[2]) / 2).toFixed(1) + ', ' + ((box[1] + box[3]) / 2).toFixed(1) + ') up to ' + box[4].toFixed(1) + ' (eye ' + wall.y.toFixed(1) + '), ' + Math.hypot((box[0] + box[2]) / 2 - wall.x, (box[1] + box[3]) / 2 - wall.z).toFixed(0) + ' m off, behind ' + (by.join(' | ') || 'several');
    };
    window.__check = (up, back) => {
      const bad = [], sum = { t0: 0, t1: 0, n0: 0, n1: 0 };
      const [px, py, pz] = [briel.player.x, briel.player.feet, briel.player.z];
      const keep = { p: cam.position.clone(), q: cam.quaternion.clone(), aspect: cam.aspect };
      cam.aspect = W / H; cam.updateProjectionMatrix(); cam.rotation.order = 'YXZ';
      const was = T.hidden.off;
      for (let k = 0; k < 8; k++) {
        const yaw = (k * Math.PI) / 4;
        cam.position.set(px + Math.sin(yaw) * back, py + up, pz + Math.cos(yaw) * back);
        cam.rotation.set(back ? -0.12 : -0.03, yaw, 0);
        cam.updateMatrixWorld(true);
        if (within(cam.position.x, cam.position.z)) continue; // in a house: the game's camera stays out of the walls
        const without = draw(true, a), withit = draw(false, c);
        sum.t0 += without.t; sum.n0 += without.n; sum.t1 += withit.t; sum.n1 += withit.n;
        let [n, at, most] = [0, 0, 0];
        for (let i = 0; i < a.length; i += 4) {
          const d = Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]);
          if (d > 9) { n++; if (d > most) { most = d; at = i / 4; } }
        }
        if (n < ${Number(least)}) continue;
        const [sx, sy] = [(at % W) / W * 2 - 1, Math.floor(at / W) / H * 2 - 1];
        const v = cam.position.clone().set(sx, sy, 0.5).unproject(cam).sub(cam.position); const l = Math.hypot(v.x, v.z);
        const im = g.createImageData(W, H * 2);
        for (let y = 0; y < H; y++) for (let x = 0; x < W * 4; x++) { im.data[(H - 1 - y) * W * 4 + x] = a[y * W * 4 + x]; im.data[(2 * H - 1 - y) * W * 4 + x] = c[y * W * 4 + x]; }
        for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
        g.putImageData(im, 0, 0);
        const [u, w] = [at % W, H - 1 - Math.floor(at / W)];
        g.imageSmoothingEnabled = false;
        for (const y of [0, H]) g.drawImage(canvas, Math.max(0, Math.min(W - 60, u - 30)), y + Math.max(0, Math.min(H - 60, w - 30)), 60, 60, W, y, H, H);
        g.strokeStyle = '#f0f'; g.lineWidth = 2; g.beginPath(); g.arc(u, H + w, 14, 0, 7); g.stroke();
        bad.push({ yaw: +yaw.toFixed(2), n, most, what: missing(at), through: crossed(cam.position.x, cam.position.z, v.x / l, v.z / l), picture: canvas.toDataURL('image/jpeg', 0.85) });
      }
      T.hidden.off = was;
      cam.position.copy(keep.p); cam.quaternion.copy(keep.q); cam.aspect = keep.aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      return { bad, sum };
    };
  })()`);
  const all = { t0: 0, t1: 0, n0: 0, n1: 0 };
  let [views, wrong, saved] = [0, 0, 0];
  for (const [x, z] of go) {
    await b.evaluate(`briel.teleport(${x}, ${z}, briel.world.baseAt(${x}, ${z}) + 0.1, 0, 0)`);
    await b.sleep(350);
    for (const [name, up, back] of [['on foot', 1.65, 0], ['behind you', 2.1, 3]]) {
      const { bad, sum } = await b.evaluate(`__check(${up}, ${back})`);
      for (const k in all) all[k] += sum[k];
      views += 8;
      for (const { yaw, n, most, what, through, picture } of bad) {
        wrong++;
        console.log(`(${x.toFixed(1)}, ${z.toFixed(1)}) ${name} yaw ${yaw}: ${n} pixels differ, most by ${most}: ${what}; the line passes ${through.join(' | ')}`);
        if (out && picture && saved < 40) writeFileSync(`${out}/wrong_${String(saved++).padStart(2, '0')}_${Math.round(x)}_${Math.round(z)}_${yaw}.jpg`, Buffer.from(picture.split(',')[1], 'base64'));
      }
    }
  }
  console.log(`${views} views, ${wrong} differ. A view: ${(all.t0 / views / 1e3).toFixed(0)}k triangles in ${(all.n0 / views).toFixed(0)} draw calls without, ${(all.t1 / views / 1e3).toFixed(0)}k in ${(all.n1 / views).toFixed(0)} with.`);
  if (b.logs?.length) console.log(b.logs.filter((l) => /error/i.test(String(l))).slice(0, 5).join('\n'));
} finally {
  b.close();
}
