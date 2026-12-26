/**
 * What the houses hide isn't drawn (web/src/world/hidden.ts), nor what stands beside the picture: is it really out of sight?
 *
 * Goes round the village's roads, and at each place draws the scene twice in one go, with and without the hiding, eight
 * ways round from an eye on foot and one behind and above it. The two pictures have to be the same. Prints the places
 * where they differ, with the houses the line of sight to the differing spot passes through (a block that stands for a
 * house but isn't closed: an open shed, a passage, a glass front), and how many triangles and draw calls it saves.
 *
 *   node tools/dev/hidden_check.mjs <cdp port> <url> [quality] [places] [first] [out dir] [least]
 *   `places`: how many, or "x,z x,z ..." to go to these; `least`: pixels that have to differ to be told (3)
 *   "x,z,y x,z,y ...": on the floor at that height, in a building too (the church, a café).
 *   ADMIN_PASSWORD=... node tools/dev/hidden_check.mjs <cdp port> <url> high home:<id> [step] [out dir] [least]
 *   In a home's rooms, every `step` metres (1.2), its doors shut and then open: an eye there sees out only by its windows
 *   and open doors. A local server with a throwaway password.
 *   ... high walk:<id> [step] [out dir] [least]
 *   Runs through its rooms, up to every window and through every door (each opens before you and shuts behind you), looking
 *   round quickly, `step` metres a frame (0.12), first with your own eyes and then from behind you. Every frame as the game
 *   draws it is held against the same one with all of it drawn, its rooms chosen for that very eye: nothing may be missing
 *   for a frame either.
 *   MOOD=night (or rain, snow, sunny ...) for another weather than a sunny day.
 *   RUN="<js>": run in the page at each place before its pictures, waited for: a party in the church, a fair that is on.
 *   SMALL=1: also what is left out for being smaller than a dot of the picture. A few pixels may differ then: far things flicker.
 *
 * A development build (`window.briel`): the dev server, or a build made with NODE_ENV=development.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, localOnly, startGame } from './cdp.mjs';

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
const home = /^(home|walk):/.test(places) ? places.slice(5) : '';
const walks = places.startsWith('walk:');
if (home) localOnly(url, 'the page');
else if (places.includes(',')) list.push(...places.trim().split(/[\s;]+/).map((p) => p.split(',').map(Number)));
else for (let k = 0, step = 389; k < spots.length; k++) list.push(spots[(k * step) % spots.length]);
const go = places.includes(',') ? list : list.slice(Number(first), Number(first) + Number(places));

const b = await launch({ port: Number(port), width: 1000, height: 700 });
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics','${quality}');localStorage.setItem('briel.spawn','church');localStorage.setItem('briel.steps','done');localStorage.setItem('briel.lang','en');localStorage.setItem('briel.playMode','explore')` });
  if (home) {
    if (!process.env.ADMIN_PASSWORD) throw new Error('ADMIN_PASSWORD is not set');
    await b.send('Page.navigate', { url });
    await b.waitFor("document.readyState === 'complete'");
    await b.evaluate(`fetch('/api/account/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: ${JSON.stringify(process.env.ADMIN_PASSWORD)} }) })`);
  }
  await startGame(b, `${url}?day=2026-12-24`, { village: true, noAsk: true });
  await b.waitFor('!!window.briel', 90000);
  await b.sleep(9000);
  // Your own eyes: in third person your head stands where the pictures are taken from.
  await b.evaluate(`briel.three.holdQuality(true); if (briel.footCam.third) briel.footCam.press(false)`);
  // The weather asked for, held: the settings (the step before changed one) and the server would put their own back.
  const mood = process.env.MOOD ?? 'sunny';
  await b.evaluate(`{ const W = briel.three.weather; W.setServer(null); W.setSolo('${mood}'); W.setServer = W.setSolo = () => {}; }`);
  await b.waitFor(`briel.three.weather.shownMood === '${mood}'`, 180000);
  await b.waitFor('briel.three.hidden && !briel.three.hidden.off && briel.three.hidden.roofed', 60000);
  await b.evaluate(`(() => {
    const T = briel.three, R = T.renderer, cam = T.composer.passes.map((p) => p.camera).find((c) => c?.isPerspectiveCamera), scene = T.scene;
    if (!${!!process.env.SMALL}) T.hidden.dot = 0;
    const [W, H] = [640, 400];
    // The picture's own kind of target: a byte one, with depth.
    const target = cam.position.constructor && new (T.composer.renderTarget1.constructor)(W, H, { depthBuffer: true });
    target.texture.type = 1009;
    const [a, c] = [new Uint8Array(W * H * 4), new Uint8Array(W * H * 4)];
    const canvas = document.createElement('canvas'); canvas.width = W + H; canvas.height = H * 2;
    const g = canvas.getContext('2d');
    // Everything: also what is left out for standing beside the picture (viewCells.ts, scatterCells.ts, inSight.ts), chosen for
    // a view twenty times as wide.
    let whole = false;
    const before = scene.onBeforeRender;
    scene.onBeforeRender = function (r, s, through, ...rest) {
      const e = through.projectionMatrix.elements, [x, y] = [e[0], e[5]];
      if (whole && through === cam) { e[0] /= 20; e[5] /= 20; }
      before.call(this, r, s, through, ...rest);
      [e[0], e[5]] = [x, y];
    };
    const draw = (off, into) => {
      T.hidden.off = whole = off;
      const t0 = { t: 0, n: 0 };
      const real = R.renderBufferDirect;
      R.renderBufferDirect = function (camera, ...rest) { const i = R.info.render, [t, n] = [i.triangles, i.calls]; const r = real.call(this, camera, ...rest); if (camera === cam) { t0.t += R.info.render.triangles - t; t0.n += R.info.render.calls - n; } return r; };
      const was = R.getRenderTarget();
      R.setRenderTarget(target); R.clear(); R.render(scene, cam);
      R.readRenderTargetPixels(target, 0, 0, W, H, into);
      R.setRenderTarget(was);
      R.renderBufferDirect = real;
      whole = false;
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
      const right = () => { k = 0; T.hidden.made++; draw(false, d); // the walls anew, or what was picked by them stays as it was
         return Math.abs(d[at * 4] - e[0]) + Math.abs(d[at * 4 + 1] - e[1]) + Math.abs(d[at * 4 + 2] - e[2]) < 10; };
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
    // Where the pictures in a and c differ: how many pixels, the one that does most, and by how much.
    const differ = () => {
      let [n, at, most] = [0, 0, 0];
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]);
        if (d > 9) { n++; if (d > most) { most = d; at = i / 4; } }
      }
      return [n, at, most];
    };
    // Both, one over the other, that pixel ringed and larger beside them.
    const picture = (at) => {
      const im = g.createImageData(W, H * 2);
      for (let y = 0; y < H; y++) for (let x = 0; x < W * 4; x++) { im.data[(H - 1 - y) * W * 4 + x] = a[y * W * 4 + x]; im.data[(2 * H - 1 - y) * W * 4 + x] = c[y * W * 4 + x]; }
      for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
      g.putImageData(im, 0, 0);
      const [u, w] = [at % W, H - 1 - Math.floor(at / W)];
      g.imageSmoothingEnabled = false;
      for (const y of [0, H]) g.drawImage(canvas, Math.max(0, Math.min(W - 60, u - 30)), y + Math.max(0, Math.min(H - 60, w - 30)), 60, 60, W, y, H, H);
      g.strokeStyle = '#f0f'; g.lineWidth = 2; g.beginPath(); g.arc(u, H + w, 14, 0, 7); g.stroke();
      return canvas.toDataURL('image/jpeg', 0.85);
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
        if (!${!!home || list.some((p) => p.length > 2)} && within(cam.position.x, cam.position.z)) continue; // in a house: the game's camera stays out of the walls
        const without = draw(true, a), withit = draw(false, c);
        sum.t0 += without.t; sum.n0 += without.n; sum.t1 += withit.t; sum.n1 += withit.n;
        const [n, at, most] = differ();
        if (n < ${Number(least)}) continue;
        const [sx, sy] = [(at % W) / W * 2 - 1, Math.floor(at / W) / H * 2 - 1];
        const v = cam.position.clone().set(sx, sy, 0.5).unproject(cam).sub(cam.position); const l = Math.hypot(v.x, v.z);
        const shown = picture(at);
        bad.push({ yaw: +yaw.toFixed(2), n, most, what: missing(at), through: crossed(cam.position.x, cam.position.z, v.x / l, v.z / l), picture: shown });
      }
      T.hidden.off = was;
      cam.position.copy(keep.p); cam.quaternion.copy(keep.q); cam.aspect = keep.aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      return { bad, sum };
    };
    // The places of a home's room, the furthest from its walls first: [metres from them, u, d].
    const near = (g, u, d) => { let [hit, far] = [false, Infinity]; for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) {
      const [ax, az, bx, bz] = [g[j], g[j + 1], g[i], g[i + 1]]; if (bz > d !== az > d && u < ((ax - bx) * (d - bz)) / (az - bz) + bx) hit = !hit;
      const t = Math.max(0, Math.min(1, ((u - ax) * (bx - ax) + (d - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1))); far = Math.min(far, Math.hypot(u - ax - t * (bx - ax), d - az - t * (bz - az))); } return hit ? far : 0; };
    const clear = (rings) => {
      const all = [];
      for (const g of rings) { const us = g.filter((_, k) => k % 2 === 0), ds = g.filter((_, k) => k % 2); for (let u = Math.min(...us) + 0.3; u < Math.max(...us); u += 0.3) for (let d = Math.min(...ds) + 0.3; d < Math.max(...ds); d += 0.3) all.push([near(g, u, d), u, d]); }
      return all.sort((p, q) => q[0] - p[0]);
    };
    // Whether a player can stand there: 20 cm clear of the walls of the room they are in, or in an opening. (Straight from spot to
    // spot, the run through a home cuts the corner of a wall now and then.)
    const free = (r, x, z, feet) => {
      const { head } = r.drawn, [a, b] = [x - r.corner.x, z - r.corner.z], h = feet - r.corner.y + 1;
      const [u, d] = [a * head.u[0] + b * head.u[1], a * head.d[0] + b * head.d[1]];
      if (head.areas.some((rings, i) => h > head.floors[i] && h < head.seen[i][7] && rings.some((g) => near(g, u, d) > 0.2))) return true;
      return head.through.some(([p, q, u0, d0, u1, d1, foot, top]) => {
        if (p < 0 || q < 0 || h < foot || h > top) return false; // a window, or a doorway on another floor
        const t = Math.max(0, Math.min(1, ((u - u0) * (u1 - u0) + (d - d0) * (d1 - d0)) / ((u1 - u0) ** 2 + (d1 - d0) ** 2 || 1)));
        return Math.hypot(u - u0 - t * (u1 - u0), d - d0 - t * (d1 - d0)) < 0.5;
      });
    };
    const inWorld = (r, u, d, i) => { const { head } = r.drawn; return [r.corner.x + u * head.u[0] + d * head.d[0], r.corner.z + u * head.u[1] + d * head.d[1], r.corner.y + head.floors[i] + 0.02]; };
    // In each room, a grid of places half a metre clear of its walls (at least one, well inside it).
    window.__spots = (id, step) => {
      const r = briel.insides.litRooms(id), out = [];
      r.drawn.head.areas.forEach((rings, i) => {
        const kept = [];
        for (const [far, u, d] of clear(rings)) if (far > (kept.length ? 0.45 : 0.1) && kept.every((k) => Math.hypot(k[0] - u, k[1] - d) > step)) kept.push([u, d]);
        for (const [u, d] of kept) out.push([...inWorld(r, u, d, i), i]);
      });
      return out;
    };
    // The run through a home, a frame each: where, which way you look, the doors that move then; still: only just put there.
    const run = (id, step) => {
      const r = briel.insides.litRooms(id), { head } = r.drawn, frames = [], seen = new Set(), middle = head.areas.map((rings) => clear(rings)[0]);
      let last = null, storey = 0;
      const tall = (i) => head.seen[i][7] - head.floors[i] > 3.3; // a stairwell: on the steps of its lower flight, then on those of the next
      const to = (u, d, i, door = '', open = true) => {
        const p = inWorld(r, u, d, i), n = last ? Math.max(1, Math.ceil(Math.hypot(p[0] - last[0], p[1] - last[1]) / step)) : 12;
        const heading = last ? Math.atan2(last[0] - p[0], last[1] - p[1]) : 0;
        for (let s = 1; s <= n; s++) {
          const k = frames.length, t = last ? s / n : 1, q = last ?? p;
          frames.push({ x: q[0] + (p[0] - q[0]) * t, z: q[1] + (p[1] - q[1]) * t, feet: p[2], over: tall(i) ? storey : 0, yaw: heading + 2.4 * Math.sin(k * 0.117), pitch: -0.1 + 0.35 * Math.sin(k * 0.07), room: i, still: !last });
        }
        if (door) (frames[Math.max(0, frames.length - (open ? 8 : 1))].doors ??= []).push([door, open]);
        last = p;
      };
      const visit = (i, up = 3.4) => {
        seen.add(i);
        storey = up;
        const [, mu, md] = middle[i];
        to(mu, md, i);
        for (const [a, b, u0, d0, u1, d1, foot, top, door] of head.through) {
          if (a !== i && b !== i) continue;
          const other = a === i ? b : a, l = Math.hypot(u1 - u0, d1 - d0) || 1, [cu, cd] = [(u0 + u1) / 2, (d0 + d1) / 2];
          let [nu, nd] = [(d1 - d0) / l, (u0 - u1) / l];
          if (!head.areas[i].some((g) => near(g, cu + nu * 0.4, cd + nd * 0.4) > 0)) [nu, nd] = [-nu, -nd];
          if (other < 0) { if (l > 0.3) { to(cu + nu * 0.5, cd + nd * 0.5, i); to(mu, md, i); } continue; }
          if (tall(i)) { to(cu + nu * 0.4, cd + nd * 0.4, i); to(mu, md, i); continue; }
          if (seen.has(other) || tall(other) || l < 0.55 || top - foot < 1.8 || foot > head.floors[i] + 0.3 || Math.abs(head.floors[other] - head.floors[i]) > 0.3) continue;
          to(cu + nu * 0.7, cd + nd * 0.7, i, door);
          to(cu - nu * 0.7, cd - nd * 0.7, other);
          to(...middle[other].slice(1), other, door, false);
          visit(other);
          to(cu - nu * 0.7, cd - nd * 0.7, other, door);
          to(cu + nu * 0.7, cd + nd * 0.7, i);
          to(mu, md, i, door, false);
        }
      };
      head.areas.forEach((_, i) => { if (!seen.has(i) && middle[i]) for (const up of tall(i) ? [3.4, 6.3] : [0]) { last = null; visit(i, up); } });
      return frames;
    };
    window.__walk = (id, step) => new Promise((done) => {
      const I = briel.insides, C = T.composer, { update } = I, { render } = C, frames = run(id, step), bad = [], sum = { t0: 0, t1: 0, n0: 0, n1: 0 };
      const { memory } = R.info, before = [memory.geometries, memory.textures, R.info.programs.length], e = new Uint8Array(a.length);
      let [k, rest, looked, lit, then, feet, from, away] = [0, [], 0, 0, 0, 0, null, 0];
      const clock = performance.now;
      I.update = function (eye, ...more) { rest = more; then = clock.call(performance); from = eye.clone(); return update.call(this, eye, ...more); };
      // Once more in the same moment: what goes on by itself (the glass that clears) stays as the game had it.
      const again = () => { performance.now = () => then; try { update.call(I, cam.position, ...rest); } finally { delete performance.now; } };
      C.render = function () {
        const f = frames[k - 1];
        const there = !!f && Math.hypot(briel.player.x - f.x, briel.player.z - f.z, briel.player.feet - feet) < 0.3 && free(I.litRooms(id), f.x, f.z, feet)
          && (briel.footCam.third || free(I.litRooms(id), cam.position.x, cam.position.z, feet)); // or something stands there: no eye comes in it, and none as near a wall as this (your eyes are ahead of your feet)
        if (f && !f.still && !there) away++;
        if (f && !f.still && there) {
          const { aspect } = cam, off = T.hidden.off;
          cam.aspect = W / H; cam.updateProjectionMatrix();
          const withit = draw(false, c), off_ = from ? from.distanceTo(cam.position) : 0;
          again();
          const without = draw(true, a);
          sum.t0 += without.t; sum.n0 += without.n; sum.t1 += withit.t; sum.n1 += withit.n;
          looked++;
          if (I.inRooms) lit++;
          const [n, at, most] = differ();
          if (n >= ${Number(least)}) {
            const shown = bad.length < 40 ? picture(at) : '';
            draw(false, e);
            const late = [0, 1, 2].reduce((s, i) => s + Math.abs(e[at * 4 + i] - a[at * 4 + i]), 0) < 10;
            bad.push({ frame: k, x: cam.position.x, y: cam.position.y, z: cam.position.z, yaw: +f.yaw.toFixed(2), room: f.room, n, most, what: late && off_ < 0.01 ? 'only in the first drawing of that frame' : late ? 'its rooms were chosen for an eye ' + (off_ * 100).toFixed(1) + ' cm off' : bad.length < 40 ? missing(at) : 'left out', picture: shown });
          }
          T.hidden.off = off; cam.aspect = aspect; cam.updateProjectionMatrix();
        }
        const next = frames[k++];
        if (!next) {
          I.update = update; C.render = render;
          return done({ bad, sum, looked, lit, away, fresh: [memory.geometries - before[0], memory.textures - before[1], R.info.programs.length - before[2]] });
        }
        for (const [door, open] of next.doors ?? []) briel.doors.set(door, open, 1, 'quiet');
        feet = next.over ? briel.world.groundAt(next.x, next.z, next.feet + next.over, 0).y + 0.02 : next.feet;
        briel.teleport(next.x, next.z, feet, next.yaw, next.pitch);
      };
    });
  })()`);
  const all = { t0: 0, t1: 0, n0: 0, n1: 0 };
  let [views, wrong, saved, away] = [0, 0, 0, 0];
  if (home) {
    const { HOMES } = await import('../../web/shared/homes.mjs');
    const [x0, z0, x1, z1] = HOMES.find((h) => h.id === home).bands[0].box;
    await b.evaluate(`briel.teleport(${(x0 + x1) / 2}, ${(z0 + z1) / 2}, 0.1, 0, 0)`);
    await b.waitFor(`!!briel.insides.litRooms('${home}')?.drawn`, 120000);
    await b.sleep(process.env.MOOD ? 15000 : 6000); // the lamps go on one by one
    console.log(`weather: ${await b.evaluate('briel.three.weather.shownMood')}`);
    go.length = 0;
    if (!walks) {
      const spots = await b.evaluate(`__spots('${home}', ${Number(first) || 1.2})`);
      for (const open of [false, true]) for (const s of spots) go.push([...s, open]);
    }
  }
  for (const eye of walks ? ['your own eyes', 'behind you'] : []) {
    if (eye !== 'your own eyes') await b.evaluate('if (!briel.footCam.third) briel.footCam.press(false)');
    await b.evaluate(`new Set(briel.insides.litRooms('${home}').drawn.head.through.map((o) => o[8]).filter(Boolean)).forEach((id) => briel.doors.set(id, false, 1, 'quiet'))`);
    await b.sleep(4000);
    const { bad, sum, looked, lit, away, fresh } = await b.evaluate(`__walk('${home}', ${Number(first) || 0.12})`);
    for (const k in all) all[k] += sum[k];
    views += looked;
    console.log(`${eye}: ${looked} frames, ${lit} from its rooms, ${away} left out (something stands there), ${bad.length} differ; new to the chip on the way: ${fresh[0]} geometries, ${fresh[1]} textures, ${fresh[2]} programs`);
    for (const { frame, x, y, z, yaw, room, n, most, what, picture } of bad) {
      wrong++;
      console.log(`  frame ${frame}, room ${room}, eye at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) yaw ${yaw}: ${n} pixels differ, most by ${most}: ${what}`);
      if (out && picture && saved < 80) writeFileSync(`${out}/walk_${String(saved++).padStart(2, '0')}_${room}_${frame}.jpg`, Buffer.from(picture.split(',')[1], 'base64'));
    }
  }
  let doors = null;
  for (const [x, z, feet, room, open] of go) {
    if (home && open !== doors) {
      doors = open;
      await b.evaluate(`new Set(briel.insides.litRooms('${home}').drawn.head.through.map((o) => o[8]).filter(Boolean)).forEach((id) => briel.doors.set(id, ${open}, 1, 'quiet'))`);
      await b.sleep(4000);
    }
    await b.evaluate(`briel.teleport(${x}, ${z}, ${home || feet !== undefined ? feet : `briel.world.baseAt(${x}, ${z}) + 0.1`}, 0, 0)`);
    await b.sleep(350);
    if (process.env.RUN) await b.evaluate(`(async () => { ${process.env.RUN} })()`, true);
    // On a busy machine that is less than a frame: the rooms drawn would still be those round the place before.
    if (home) {
      const off = await b.evaluate(`new Promise((done) => { let n = 0; const next = () => (++n > 4 ? done(Math.hypot(briel.player.x - ${x}, briel.player.z - ${z}, briel.player.feet - ${feet})) : requestAnimationFrame(next)); next(); })`);
      if (off > 0.25) { away++; continue; } // something stands there: no eye comes in it
    }
    for (const [name, up, back] of home ? [[`room ${room}, doors ${open ? 'open' : 'shut'}`, 1.62, 0]] : [['on foot', 1.65, 0], ['behind you', 2.1, 3]]) {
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
  if (away) console.log(`${away} places left out: something stands there.`);
  console.log(`${views} views, ${wrong} differ. A view: ${(all.t0 / views / 1e3).toFixed(0)}k triangles in ${(all.n0 / views).toFixed(0)} draw calls without, ${(all.t1 / views / 1e3).toFixed(0)}k in ${(all.n1 / views).toFixed(0)} with.`);
  if (b.logs?.length) console.log(b.logs.filter((l) => /error/i.test(String(l))).slice(0, 5).join('\n'));
} finally {
  b.close();
}
