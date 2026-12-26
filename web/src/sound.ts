import type * as THREE from 'three';

/**
 * Sound on/off and volume, remembered in this browser. One shared audio
 * context; everything plays through one master volume. Sounds from other
 * players come from where they are (3D, quieter with distance), heard from
 * the camera. No three.js at run time: the start screen's Sound button uses
 * this before the world (and three.js) has loaded (src/start.ts).
 *
 * The room's echo (world/acoustics.ts) hangs on the master volume: a send into a
 * convolver, so every sound gets it without knowing. Sounds from out of doors go
 * through `outside()` (or are placed outdoors with `at`), which muffles them while
 * you are inside. The music (src/music.ts) has a gain of its own at the master volume, without either.
 * Out of doors a sound from behind a house is dulled, and a loud one comes back off the walls round you (`at`'s
 * `travels`; world/acoustics.ts says how much of either).
 *
 * The world's sounds (`out`, `outside`, `at`) pass one more gain, silent until play begins (main.ts `setWorld`): the
 * world is built and drawn behind the start screen (src/startWarm.ts), and none of it is to be heard there. The start
 * screen's own sounds go straight to the master volume (`screen`); the music does not pass the world's gain either.
 */

const KEY = 'briel.sound';
let enabled = true;
try {
  enabled = localStorage.getItem(KEY) !== 'off';
} catch {
  // storage blocked: sound stays on
}
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let world: GainNode | null = null; // the world's sounds, into `master`: silent until play begins
let worldOn = false;
let outdoors: GainNode | null = null; // out-of-doors sounds, into `walls`
let walls: BiquadFilterNode | null = null; // the walls and windows between them and you: a lowpass, open outside
let musicOut: GainNode | null = null; // the music (src/music.ts): the master volume, but no echo and no walls
const switched: (() => void)[] = [];
/** The echoes now playing: the newest fades in, the ones before it fade out and are let go. */
let echoes: { send: GainNode; conv: ConvolverNode; level: number }[] = [];
/** world/acoustics.ts: whether a spot is inside a building (a sound from there is not muffled). */
let indoorSpot: ((x: number, y: number, z: number) => boolean) | null = null;
/** How a placed sound travels: 'open', as if nothing stood in between; 'walls', dulled behind a house; 'loud', that and thrown back by the walls round you. */
export type Travels = 'open' | 'walls' | 'loud';
/** world/acoustics.ts: what stands between the ears and a spot leaves of a sound (null: all of it), and where a loud one goes in to come back off the walls (null: nowhere). */
let paths: { between(x: number, y: number, z: number): { cut: number; gain: number } | null; street(): AudioNode | null } | null = null;
let volume = 0.8;
const pos = { x: 0, y: 0, z: 0 };
const fwd = { x: 0, y: 0, z: 0 };
const up = { x: 0, y: 0, z: 0 };
/** `v` set to (x, y, z) made one long. */
function unit(v: { x: number; y: number; z: number }, x: number, y: number, z: number): void {
  const n = Math.hypot(x, y, z) || 1;
  v.x = x / n;
  v.y = y / n;
  v.z = z / n;
}

/** Where the listener was last told to be and to look (place, look, up), and which listener. */
const told = new Float64Array(9);
let toldTo: AudioListener | null = null;
/** Tells the listener one of the nine when it changed by 2 mm, or a tenth of a degree. */
function tell(which: number, param: AudioParam, v: number): void {
  if (Math.abs(told[which] - v) < (which < 3 ? 0.002 : 0.0017)) return; // (never so for NaN: not told yet)
  told[which] = v;
  param.value = v;
}

export const sound = {
  get enabled(): boolean {
    return enabled;
  },
  set(on: boolean): void {
    enabled = on;
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // ignore
    }
    if (ctx) void (on ? ctx.resume() : ctx.suspend());
    for (const fn of switched) fn();
  },
  /** Call `fn` after every change of Sound on/off (src/music.ts). */
  onSwitch(fn: () => void): void {
    switched.push(fn);
  },
  /** The audio context, or null when sound is off. */
  context(): AudioContext | null {
    if (!enabled) return null;
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
      world = ctx.createGain();
      world.gain.value = worldOn ? 1 : 0;
      world.connect(master);
      walls = ctx.createBiquadFilter();
      walls.type = 'lowpass';
      walls.frequency.value = 20000;
      walls.Q.value = 0.5;
      outdoors = ctx.createGain();
      outdoors.connect(walls).connect(world);
      musicOut = ctx.createGain();
      musicOut.gain.value = volume;
      musicOut.connect(ctx.destination);
    }
    return ctx;
  },
  /** Where the music goes (src/music.ts): its own gain at the master volume, past the room's echo and the walls. */
  musicOut(): GainNode | null {
    return this.context() ? musicOut : null;
  },
  /** Where sounds without a place go (your own gun, your steps): the world's sounds, then the master volume. */
  out(): AudioNode | null {
    return this.context() ? world : null;
  },
  /** The start screen's own sounds: the master volume, heard before play begins too. */
  screen(): AudioNode | null {
    return this.context() ? master : null;
  },
  /** Whether the world is heard: off until play begins (main.ts), faded in over a moment. */
  setWorld(on: boolean): void {
    worldOn = on;
    if (ctx && world) world.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.1);
  },
  /** Dev build: the world's gain now (0 before play begins), for checking headless (no sound is played there). */
  worldLevel(): number {
    return world?.gain.value ?? (worldOn ? 1 : 0);
  },
  /** Where sounds of out of doors without a place go (the wind, the rain): muffled while you are inside. */
  outside(): AudioNode | null {
    return this.context() ? outdoors : null;
  },
  /** world/acoustics.ts: how sounds travel out of doors. */
  setPaths(p: typeof paths): void {
    paths = p;
  },
  /** Where a loud sound of your own goes as well, to come back off the walls round you; null when nothing answers. */
  street(): AudioNode | null {
    return this.context() ? (paths?.street() ?? null) : null;
  },
  /** world/acoustics.ts: the test `at` uses to tell a sound inside a building from one out of doors. */
  setIndoorSpot(test: ((x: number, y: number, z: number) => boolean) | null): void {
    indoorSpot = test;
  },
  /**
   * world/acoustics.ts: how much the walls take off the out-of-doors sounds, 0 (outside) to 1 (deep inside),
   * over about half a second.
   */
  muffle(amount: number): void {
    if (!ctx || !walls || !outdoors) return;
    const t = ctx.currentTime;
    walls.frequency.setTargetAtTime(20000 * Math.pow(600 / 20000, amount), t, 0.15);
    outdoors.gain.setTargetAtTime(1 - 0.5 * amount, t, 0.15);
  },
  /**
   * world/acoustics.ts: the room's echo, `ir` its impulse response (null: none) at `level`, crossfaded from the one
   * before over `fade` seconds. The send is mono (one convolution per channel of `ir`, cheap on phones).
   */
  echo(ir: AudioBuffer | null, level: number, fade = 0.5): void {
    if (!ctx || !master) return;
    const c = ctx;
    const t = c.currentTime;
    for (const e of echoes) {
      e.send.gain.cancelScheduledValues(t);
      e.send.gain.setValueAtTime(e.send.gain.value, t);
      e.send.gain.linearRampToValueAtTime(0, t + fade);
      // Let it go once its tail has rung out.
      const tail = e.conv.buffer?.duration ?? 0;
      const gone = e;
      setTimeout(() => {
        gone.send.disconnect();
        gone.conv.disconnect();
      }, (fade + tail + 0.2) * 1000);
    }
    echoes = [];
    if (!ir || level <= 0) return;
    const send = c.createGain();
    send.channelCount = 1;
    send.channelCountMode = 'explicit';
    send.channelInterpretation = 'speakers';
    send.gain.setValueAtTime(0, t);
    send.gain.linearRampToValueAtTime(level, t + fade);
    const conv = c.createConvolver();
    conv.normalize = true;
    conv.buffer = ir;
    master.connect(send).connect(conv).connect(c.destination);
    echoes.push({ send, conv, level });
  },
  /** Dev build: the echo's send now (0 when none) and its impulse response, for checking the graph headless. */
  echoState(): { wet: number; channels: number; seconds: number } {
    const ir = echoes[0]?.conv.buffer;
    return { wet: echoes.reduce((s, e) => s + e.send.gain.value, 0), channels: ir?.numberOfChannels ?? 0, seconds: ir?.duration ?? 0 };
  },
  /** Dev build: the cutoff of the walls' lowpass now (Hz). */
  wallsCutoff(): number {
    return walls?.frequency.value ?? 20000;
  },
  /**
   * A spot in the world: connect a sound into it to hear it from there. `ref` is the distance at full volume. A spot
   * out of doors (world/acoustics.ts tells) is heard through the walls while you are inside. `precise`: placed with
   * HRTF (the ears' own filtering), else with the much cheaper equalpower panning, for sounds far off. `travels`: for a
   * short sound, what is in the way as it starts; one that goes on stays 'open'.
   */
  at(x: number, y: number, z: number, ref = 2, precise = true, travels: Travels = 'open'): AudioNode | null {
    const c = this.context();
    if (!c || !world || !outdoors) return null;
    const p = c.createPanner();
    p.panningModel = precise ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = 1.1;
    p.maxDistance = 120;
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
    let last: AudioNode = p;
    const left = travels === 'open' ? null : paths?.between(x, y, z);
    if (left) {
      const dull = c.createBiquadFilter();
      dull.type = 'lowpass';
      dull.Q.value = 0.5;
      dull.frequency.value = left.cut;
      last = c.createGain();
      (last as GainNode).gain.value = left.gain;
      p.connect(dull).connect(last);
    }
    last.connect(indoorSpot && !indoorSpot(x, y, z) ? outdoors : world);
    const street = travels === 'loud' ? paths?.street() : null;
    if (street) last.connect(street);
    return p;
  },
  setVolume(v: number): void {
    volume = v;
    if (master) master.gain.value = v;
    if (musicOut) musicOut.gain.value = v;
  },
  /** The ears follow the camera; call once per frame. */
  listen(camera: THREE.Camera): void {
    if (!ctx) return;
    const l = ctx.listener;
    // Where the camera is, which way it looks (its -z) and its up (+y), from its world matrix.
    camera.updateWorldMatrix(true, false);
    const e = camera.matrixWorld.elements;
    pos.x = e[12];
    pos.y = e[13];
    pos.z = e[14];
    unit(fwd, -e[8], -e[9], -e[10]);
    unit(up, e[4], e[5], e[6]);
    if (l.positionX) {
      // Only what changed: each of these waits for the sound's own thread, some 35 µs.
      if (toldTo !== l) told.fill(NaN);
      toldTo = l;
      tell(0, l.positionX, pos.x);
      tell(1, l.positionY, pos.y);
      tell(2, l.positionZ, pos.z);
      tell(3, l.forwardX, fwd.x);
      tell(4, l.forwardY, fwd.y);
      tell(5, l.forwardZ, fwd.z);
      tell(6, l.upX, up.x);
      tell(7, l.upY, up.y);
      tell(8, l.upZ, up.z);
    } else {
      // Firefox
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  },
};
