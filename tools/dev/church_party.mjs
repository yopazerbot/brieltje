/**
 * The hidden party in the church (web/src/toys/churchParty.ts): is the church itself there in every frame of it, from
 * behind you too, and is all as it was when it is over?
 *
 * Alone in free play. The lever is pulled with the eye in the nave, the crossing, the choir and behind the altar, in third
 * person and in the nave with your own eyes, and stopped again. In every frame, from before the lever until after the party,
 * the graphics chip is asked whether the walls and the things of the church's inside put a dot in the picture (an occlusion
 * query round their own draw call): a shader that didn't compile is drawn like any other as far as three.js knows, and
 * leaves the street behind the windows (26 Dec 2026). Then: no error in the page, every program runs, and the scene has the
 * same meshes, lights and materials as before the first pull.
 *
 *   node tools/dev/church_party.mjs --url http://localhost:8730/ [--port 9222] [--quality high] [--out <folder for a picture of each place>]
 *
 * A development build (`window.briel`).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { CHURCH_AT, toMap } from '../../web/shared/churchParty.mjs';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:8730/', port: '9222', quality: 'high', out: '' });
if (o.out) mkdirSync(o.out, { recursive: true });
/** The eye, on the church's plan: along it, off its middle, height; and where it looks. */
const PLACES = {
  nave: [-7.5, 0.1, 1.95, 4, 0, 2.6], crossing: [3.4, 0.2, 1.95, 9, -0.1, 2.4], choir: [7.4, 1.2, 2.4, 2, -0.4, 2.6], 'behind the altar': [11.4, 0.9, 2.45, 4, -0.4, 2.3],
};
const eye = ([u, n, y, tu, tn, ty]) => {
  const [x, z] = toMap(u, n), [tx, tz] = toMap(tu, tn);
  return [x, z, CHURCH_AT.ground + y - 1.7, Math.atan2(-(tx - x), -(tz - z)), Math.atan2(ty - y, Math.hypot(tx - x, tz - z))];
};

const b = await launch({ port: Number(o.port), width: 1280, height: 720 });
let failed = 0;
const say = (what, good, more = '') => {
  console.log(`${good ? 'ok  ' : 'FAIL'} ${what}${good || !more ? '' : ': ' + more}`);
  if (!good) failed++;
};
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('briel.graphics', '${o.quality}'); localStorage.setItem('briel.spawn', 'church');` });
  await startGame(b, o.url, { village: true, noAsk: true });
  await b.waitFor('!!window.briel', 90000);
  await b.evaluate(`briel.three.holdQuality(true); briel.three.applyQuality('${o.quality}'); briel.three.weather.hold('sunny'); briel.player.flying = true;`);
  const go = (p) => b.evaluate(`briel.teleport(${eye(PLACES[p]).join(', ')})`);
  await go('behind the altar');
  await b.waitFor("!!briel.toys()?.play.tables.get('church-party')", 60000);
  await b.evaluate("briel.toys().play.tables.get('church-party').bring()");
  await b.waitFor("(() => { const t = briel.toys().play.tables.get('church-party'); return !!(t.leads && t.things); })()", 90000);
  await b.sleep(4000);
  await b.evaluate(`(() => {
    const T = briel.three, gl = T.renderer.getContext(), P = briel.toys().play.tables.get('church-party');
    const C = window.__check = { frame: 0, drawn: [], asked: [], busy: false };
    const IN = /^church (shell|things|cut)/;
    C.inside = () => { const l = []; T.scene.traverse((o) => { if (o.isMesh && IN.test(o.material?.name ?? '') && !o.userData.ours) l.push(o); }); return l; };
    // Asked round the draw call of each: did a dot of it get into the picture?
    const hook = (m) => {
      if (m.__asked) return;
      m.__asked = true;
      const [before, after] = [m.onBeforeRender, m.onAfterRender];
      let q = null;
      m.onBeforeRender = function (r, s, c, g, mat, grp) {
        before.call(this, r, s, c, g, mat, grp);
        if (C.busy || mat !== m.material || !c.isPerspectiveCamera) return;
        C.busy = true;
        q = gl.createQuery();
        gl.beginQuery(gl.ANY_SAMPLES_PASSED, q);
      };
      m.onAfterRender = function (...a) {
        if (q) { gl.endQuery(gl.ANY_SAMPLES_PASSED); C.asked.push([C.frame, m.material.name, q]); q = null; C.busy = false; }
        after.apply(this, a);
      };
    };
    const tick = () => {
      requestAnimationFrame(tick);
      C.inside().forEach(hook);
      C.frame++;
      const t = P.since === null ? (P.off ? -(performance.now() / 1000 - P.off.at) - 100 : -1) : performance.now() / 1000 - P.since;
      C.drawn[C.frame] = { t, shell: 0, things: 0 };
      C.asked = C.asked.filter(([f, name, q]) => {
        if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
        if (gl.getQueryParameter(q, gl.QUERY_RESULT) && C.drawn[f]) C.drawn[f][/things/.test(name) ? 'things' : 'shell']++;
        gl.deleteQuery(q);
        return false;
      });
    };
    requestAnimationFrame(tick);
    // What there is, to hold what is left against.
    C.all = () => {
      const o = { meshes: 0, seen: 0, lights: [], church: [] };
      T.scene.traverse((m) => {
        if (m.isMesh) { o.meshes++; if (m.visible) o.seen++; }
        if (m.isLight) o.lights.push(m.type + ' ' + m.uuid.slice(0, 6));
        if (m.isMesh && IN.test(m.material?.name ?? '')) o.church.push(m.material.uuid);
      });
      return o;
    };
    C.pull = () => { P.rules.pull(true, performance.now()); P.since = performance.now() / 1000; P.off = null; P.moves?.begin(); };
    C.stop = () => { const n = performance.now(); P.off = { t: n / 1000 - P.since, at: n / 1000 }; P.rules.stop(n); P.since = null; };
  })()`);
  const all = () => b.evaluate('JSON.stringify(__check.all())').then(JSON.parse);
  await go('nave');
  await b.sleep(2500);
  const before = await all();
  for (const [place, third] of [...Object.keys(PLACES).map((p) => [p, true]), ['nave', false]]) {
    const name = `${place}, ${third ? 'from behind you' : 'your own eyes'}`;
    await b.evaluate(`if (!!briel.footCam.third !== ${third}) briel.footCam.press(false)`);
    await go(place);
    await b.sleep(1800);
    const from = await b.evaluate('__check.pull(), __check.frame');
    await b.sleep(8200);
    if (o.out) writeFileSync(`${o.out}/${place.replace(/ /g, '_')}_${third ? 'third' : 'first'}.jpg`, Buffer.from((await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data, 'base64'));
    await b.evaluate('__check.stop()');
    await b.sleep(5200);
    const rows = JSON.parse(await b.evaluate(`JSON.stringify(__check.drawn.slice(${from} - 20, -6))`)).filter(Boolean);
    const gone = rows.filter((r) => !r.shell || !r.things);
    say(`${name}: walls and things in each of ${rows.length} frames`, rows.length > 60 && !gone.length, `${gone.length} without, at ${gone.slice(0, 6).map((r) => `${r.t.toFixed(2)} s (walls ${r.shell}, things ${r.things})`).join(', ')}`);
  }
  await b.evaluate('if (briel.footCam.third) briel.footCam.press(false)');
  await go('nave');
  await b.sleep(3500);
  const after = await all();
  say(`the same ${before.church.length} pieces of the church in their own materials`, JSON.stringify(before.church) === JSON.stringify(after.church));
  say(`the same ${before.lights.length} lights`, JSON.stringify(before.lights) === JSON.stringify(after.lights), `${before.lights.length} and ${after.lights.length}`);
  say('nothing of the party is drawn', await b.evaluate("(() => { const P = briel.toys().play.tables.get('church-party'); return !P.show.any && !Object.values(P.leads ?? {}).some((f) => f.group.visible) && P.light.church.used === false; })()"));
  console.log(`  meshes before ${before.meshes} (${before.seen} shown), after ${after.meshes} (${after.seen} shown)`);
  const broken = await b.evaluate('briel.three.renderer.info.programs.filter((p) => p.diagnostics && !p.diagnostics.runnable).map((p) => p.name).join(", ")');
  say('every shader runs', !broken, broken);
  const bad = (b.logs ?? []).filter((l) => /^(error|exception)/.test(l));
  say('no errors in the page', !bad.length, bad.slice(0, 3).join(' | ').slice(0, 1500));
} finally {
  b.close();
}
process.exit(failed ? 1 : 0);
