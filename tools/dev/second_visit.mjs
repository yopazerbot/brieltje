// Does a second visit find the first one's shaders? A browser keeps about 6 MB of finished shaders (Chromium and Edge) and throws
// the oldest out. A start asks for them in the same order every time, so the moment they no longer fit, the next visit finds next
// to nothing and all of them are made again: on 26 December 2026 a second start took 47 s for that, where it had taken 18.
// Each new material or variant brings that nearer (web/leanThree.ts says what keeps the number down).
//
// One browser, the start a few times over, each counted in the graphics process itself: shaders found ready, and shaders made.
//
//   node tools/dev/second_visit.mjs [--url http://localhost:5200/] [--port 9449] [--preset medium] [--spawn church] [--visits 3] [--most 40]
//
// A production build will do. Exits 1 when a visit after the first makes more than `most`. (Cards by ANGLE on Direct3D, so on Windows.)
import { intoPlay, launch, options } from './cdp.mjs';

const o = options({ url: 'http://localhost:5200/', port: '9449', preset: 'medium', spawn: 'church', visits: '3', most: '40' });
const b = await launch({ port: Number(o.port), width: 1536, height: 730 });
console.log('browser PID:', b.pid);
/** The graphics process's own events while `job` runs. */
const events = async (job) => {
  await b.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { includedCategories: ['gpu.angle', 'disabled-by-default-gpu.angle'], excludedCategories: ['*'], recordMode: 'recordUntilFull', traceBufferSizeInKb: 400000 } });
  await job();
  const done = new Promise((r) => b.listeners.push((m) => m.method === 'Tracing.tracingComplete' && r(m.params.stream)));
  await b.send('Tracing.end');
  const handle = await done;
  let text = '';
  for (let last = false; !last; ) {
    const part = await b.send('IO.read', { handle, size: 1 << 22 });
    text += part.base64Encoded ? Buffer.from(part.data, 'base64').toString('latin1') : part.data;
    last = part.eof;
  }
  return (name) => text.split(`"name":"${name}"`).length - 1;
};
let bad = 0;
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { for (const [k, v] of Object.entries({ lang: 'en', playMode: 'action', graphics: '${o.preset}', spawn: '${o.spawn}', feedback: 'later', look: 'b0s3o0c4' })) localStorage.setItem('briel.' + k, v); } catch {}` });
  for (let i = 1; i <= Number(o.visits); i++) {
    let took = 0;
    const n = await events(async () => {
      await b.send('Page.navigate', { url: o.url });
      await b.waitFor("!!document.querySelector('#choose-kbm')", 60000);
      await b.sleep(3000); // on the start screen, as a player is: the files come meanwhile
      const t = Date.now();
      await b.evaluate(`(() => { const n = document.querySelector('#nick'); if (n && !n.value) { n.value = 'Check'; n.dispatchEvent(new Event('input', { bubbles: true })); } document.querySelector('#choose-kbm').click(); })()`, false);
      await intoPlay(b);
      took = (Date.now() - t) / 1000;
      await b.sleep(4000);
    });
    const [ready, made] = [n('LoadTaskD3D::load'), n('LinkTaskD3D::link')];
    const wrong = i > 1 && made > Number(o.most);
    bad += wrong;
    console.log(`${wrong ? 'FAIL' : 'ok  '} visit ${i} on ${o.preset}: ${took.toFixed(1)} s from the button to play; ${ready} shaders found ready, ${made} made`);
    if (!ready && !made) throw new Error('nothing counted: this browser does not draw by ANGLE on Direct3D');
  }
} finally {
  b.close();
}
process.exit(bad ? 1 : 0);
