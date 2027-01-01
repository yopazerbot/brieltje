// The ride on the indoor bike's screen (world/fineScreens.ts): its file read picture by picture, the film as its player needs it (one key
// picture, the first, and nothing in it that doesn't show), and the player: every picture once and in its turn, round and round, none left
// open, and on again after the browser took the decoder back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

// As the bundler does: TypeScript's own short forms written out.
registerHooks({
  load(url, context, next) {
    if (!url.endsWith('.ts')) return next(url, context);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});
const { FineScreens, readIvf } = await import('./fineScreens.ts');

/** An IVF file of these pictures, `rate` / `scale` a second. */
function ivf(pictures, { rate = 24, scale = 1, word = 'DKIF' } = {}) {
  const head = 32, file = new ArrayBuffer(head + pictures.reduce((n, p) => n + 12 + p.length, 0)), view = new DataView(file), bytes = new Uint8Array(file);
  bytes.set(Buffer.from(word));
  view.setUint16(6, head, true);
  bytes.set(Buffer.from('VP90'), 8);
  view.setUint32(16, rate, true);
  view.setUint32(20, scale, true);
  let at = head;
  pictures.forEach((p, i) => {
    view.setUint32(at, p.length, true);
    view.setUint32(at + 4, i, true);
    bytes.set(p, at + 12);
    at += 12 + p.length;
  });
  return file;
}
const PICTURES = Array.from({ length: 10 }, (_, i) => new Uint8Array(3 + i).fill(i + 1));
const whole = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

test('an IVF file gives its pictures and their pace', () => {
  const film = readIvf(ivf(PICTURES));
  assert.equal(film.fps, 24);
  assert.equal(film.codec, 'VP90');
  assert.deepEqual(film.frames.map((f) => [...f]), PICTURES.map((p) => [...p]));
  assert.equal(readIvf(ivf(PICTURES, { rate: 30000, scale: 1001 })).fps.toFixed(2), '29.97');
});

test('anything else is refused, not shown', () => {
  assert.throws(() => readIvf(whole(Buffer.from('<!doctype html><title>the page a server gives for a file it has not got</title>'))), /not an IVF/);
  assert.throws(() => readIvf(new ArrayBuffer(8)), /not an IVF/);
  assert.throws(() => readIvf(ivf(PICTURES, { word: 'RIFF' })), /not an IVF/);
  assert.throws(() => readIvf(ivf(PICTURES).slice(0, -2)), /cut short/);
  assert.throws(() => readIvf(ivf([PICTURES[0], new Uint8Array(0), PICTURES[1]])), /cut short/);
  for (const pace of [{ rate: 0 }, { scale: 0 }, { rate: 1000 }]) assert.throws(() => readIvf(ivf(PICTURES, pace)), /without a pace/);
});

test('the film: one key picture, the first, and each packet one picture that shows', () => {
  const file = readFileSync(new URL('../../public/models/ride.ivf', import.meta.url)), { fps, codec, frames } = readIvf(whole(file));
  assert.deepEqual([fps, codec, file.readUInt16LE(12), file.readUInt16LE(14)], [24, 'VP90', 960, 540]);
  assert.ok(frames.length >= 20 * fps && frames.length <= 30 * fps, `${frames.length} pictures`);
  assert.ok(file.length < 3.5e6, `${file.length} bytes`);
  frames.forEach((f, i) => {
    // The head of a VP9 picture, bit by bit: its mark (10), the profile (00), shown before, no key picture, shown.
    const bit = (n) => (f[0] >> (7 - n)) & 1;
    assert.deepEqual([bit(0), bit(1), bit(2), bit(3), bit(4)], [1, 0, 0, 0, 0], `picture ${i}: VP9, profile 0, a picture of its own`);
    assert.equal(bit(5), i ? 1 : 0, `picture ${i}: only the first is a key picture`);
    assert.equal(bit(6), 1, `picture ${i} shows`);
    const last = f.at(-1), index = 2 + (((last >> 3) & 3) + 1) * ((last & 7) + 1);
    assert.ok((last & 0xe0) !== 0xc0 || f.at(-index) !== last, `picture ${i}: no second one hidden in its packet`);
  });
});

/** A browser with a decoder that gives its picture at once; `seen`: what it was fed, and which pictures are open. */
function browser(file) {
  const seen = { fed: [], open: new Set(), most: 0, decoders: [], words: [], broken: false };
  class VideoDecoder {
    static isConfigSupported = async () => ({ supported: true });
    state = 'unconfigured';
    decodeQueueSize = 0;
    constructor(to) {
      Object.assign(this, to);
      seen.decoders.push(this);
    }
    configure() {
      this.state = 'configured';
    }
    decode(chunk) {
      assert.equal(this.state, 'configured');
      assert.ok(this.going || chunk.type === 'key', 'a decoder begins at a key picture');
      if (seen.broken) return this.lost('EncodingError');
      this.going = true;
      seen.fed.push(chunk);
      const picture = { close: () => assert.ok(seen.open.delete(picture), 'closed once') };
      seen.open.add(picture);
      seen.most = Math.max(seen.most, seen.open.size);
      this.output(picture);
    }
    lost(name) {
      this.state = 'closed';
      this.error(new DOMException('gone', name));
    }
    close() {
      this.state = 'closed';
    }
  }
  const sheet = () => {
    const canvas = { width: 0, height: 0 }, g = new Proxy({ canvas, measureText: (s) => ({ width: 10 * s.length }), fillText: (s) => seen.words.push(s) }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => ((o[k] = v), true) });
    return Object.assign(canvas, { getContext: () => g });
  };
  Object.assign(globalThis, { window: globalThis, VideoDecoder, EncodedVideoChunk: class { constructor(o) { Object.assign(this, o); } }, document: { createElement: sheet }, fetch: async () => ({ ok: true, arrayBuffer: async () => file }) });
  return seen;
}
/** The screens with someone near them, the film in; `run(s)`: so many seconds at 60 pictures a second. */
async function near(file) {
  const seen = browser(file), screens = new FineScreens({ dispose() {} }, { dispose() {} });
  let t = 0;
  const run = (s, dt = 1 / 60) => {
    for (const end = t + s; t < end - 1e-6; ) screens.step(dt, (t += dt));
  };
  run(1 / 60);
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  return { seen, screens, run };
}

test('every picture in its turn, round and round, at the pace of the film', async () => {
  const { seen, screens, run } = await near(ivf(PICTURES));
  run(2);
  assert.ok(screens.rides);
  assert.ok(Math.abs(seen.fed.length - 48) <= 1, `${seen.fed.length} pictures in 2 s`);
  seen.fed.forEach((c, i) => {
    assert.equal(c.type, i % 10 ? 'delta' : 'key');
    assert.deepEqual([...c.data], [...PICTURES[i % 10]]);
    assert.equal(c.timestamp, Math.round((i * 1e6) / 24));
  });
  assert.equal(seen.most, 1);
  assert.equal(seen.open.size, 0);
  // After a pause it goes on from where it was, and doesn't run to catch up.
  const had = seen.fed.length;
  run(30, 30);
  assert.ok(seen.fed.length - had <= 4);
  screens.dispose();
  assert.equal(seen.decoders[0].state, 'closed');
});

test('a decoder the browser took back: another one, from the first picture; none that works: it stands still', async () => {
  const { seen, screens, run } = await near(ivf(PICTURES));
  run(0.6);
  seen.decoders[0].lost('QuotaExceededError');
  const had = seen.fed.length, until = seen.fed.at(-1).timestamp;
  run(1);
  assert.equal(seen.decoders.length, 2);
  assert.ok(seen.fed.length > had + 20);
  assert.deepEqual([...seen.fed[had].data], [...PICTURES[0]]);
  assert.ok(seen.fed[had].timestamp > until);
  const { warn } = console, said = [];
  console.warn = (...a) => said.push(a);
  seen.broken = true;
  run(3);
  console.warn = warn;
  assert.equal(seen.decoders.length, 4);
  assert.equal(said.length, 1);
  screens.dispose();
});

test('the speed it tells is the one it was filmed at', async () => {
  const { shots: [shot] } = JSON.parse(readFileSync(new URL('../../../tools/dev/film/ride.json', import.meta.url), 'utf8'));
  const [, mean, swell, round, top] = /top: \(t\) => ([\d.]+) \+ ([\d.]+) \* Math\.cos\(2 \* Math\.PI \* \(t \/ ([\d.]+) - ([\d.]+)\)\)/.exec(shot.js).map(Number);
  const film = whole(readFileSync(new URL('../../public/models/ride.ivf', import.meta.url))), { fps, frames } = readIvf(film);
  assert.equal(frames.length / fps, round, 'the film goes round once in one swell of its pace');
  const { seen, run } = await near(film);
  for (let s = 0; s < 2 * round; s++) {
    seen.words.length = 0;
    run(1);
    const at = seen.words.indexOf('km/h'), told = Number(seen.words.slice(at - 2, at).join('')), filmed = 3.6 * (mean + swell * Math.cos(2 * Math.PI * (seen.fed.length / frames.length - top)));
    assert.ok(Math.abs(told - filmed) <= 1, `${told} km/h at ${filmed.toFixed(1)}`);
  }
});
