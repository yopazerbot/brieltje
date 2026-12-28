import { sound } from '../sound';

/**
 * The street's loose things knocked about (world/looseProps.ts), made in code like the footsteps
 * (src/footsteps.ts): a hollow plastic bonk for a wheelie bin, a clank for a bike, a wooden knock for
 * a garden chair, and a steel post's twang that rings on as it wobbles; a crate of bottles clinks, a ball bounces, a pot
 * of clay clunks, a can rattles, a cone flops, a bale of straw hardly makes a sound. Each from where it happens;
 * `strength` about the speed of the knock (m/s).
 */

export type Knock = 'plastic' | 'metal' | 'wood' | 'post' | 'bottles' | 'ball' | 'clay' | 'tin' | 'rubber' | 'straw';

let noise: AudioBuffer | null = null;
function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise?.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

/** A short burst of noise through a band at `freq`, `len` seconds, from `dest`. */
function burst(c: AudioContext, dest: AudioNode, t: number, freq: number, q: number, gain: number, len: number): void {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = freq;
  band.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  src.connect(band).connect(g).connect(dest);
  src.start(t, Math.random() * 0.3);
  src.stop(t + len + 0.02);
}

/** A tone that falls a little, `len` seconds. */
function tone(c: AudioContext, dest: AudioNode, t: number, type: OscillatorType, freq: number, gain: number, len: number, fall = 0.85): void {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * fall, t + len);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + len + 0.02);
}

export function knock(kind: Knock, x: number, y: number, z: number, strength: number): void {
  const c = sound.context();
  const dest = c && sound.at(x, y, z, 3);
  if (!c || !dest || !(strength > 0.3)) return;
  const t = c.currentTime;
  const loud = Math.min(1, strength / 7);
  const pitch = 0.9 + Math.random() * 0.2;
  switch (kind) {
    case 'plastic':
      // A hollow box of plastic: a low body and a dull rattle of its lid.
      tone(c, dest, t, 'sine', 125 * pitch, 0.45 * loud, 0.22, 0.7);
      burst(c, dest, t, 380 * pitch, 2.2, 0.5 * loud, 0.14);
      if (loud > 0.4) burst(c, dest, t + 0.05 + Math.random() * 0.04, 900 * pitch, 3, 0.18 * loud, 0.07);
      break;
    case 'metal':
      // Tubes and spokes: a clank of a few partials that don't fit together, and a rattle.
      for (const [f, g, l] of [[420, 0.12, 0.25], [1130, 0.07, 0.18], [2370, 0.04, 0.12]]) tone(c, dest, t, 'triangle', f * pitch, g * loud, l, 0.97);
      burst(c, dest, t, 2600, 1.5, 0.25 * loud, 0.09);
      break;
    case 'wood':
      tone(c, dest, t, 'triangle', 240 * pitch, 0.3 * loud, 0.09, 0.8);
      burst(c, dest, t, 1100 * pitch, 4, 0.3 * loud, 0.06);
      break;
    case 'bottles':
      // A plastic crate, and the bottles in it: a few small glass rings, each a little later than the one before.
      tone(c, dest, t, 'sine', 170 * pitch, 0.3 * loud, 0.12, 0.75);
      burst(c, dest, t, 620 * pitch, 2, 0.35 * loud, 0.08);
      for (let k = 0; k < 2 + Math.round(3 * loud); k++) {
        const f = 2300 + Math.random() * 1900;
        const at = t + 0.01 + k * (0.018 + Math.random() * 0.03);
        tone(c, dest, at, 'sine', f, 0.07 * loud, 0.1 + Math.random() * 0.12, 0.995);
        tone(c, dest, at, 'sine', f * 2.63, 0.025 * loud, 0.06, 0.995);
      }
      break;
    case 'ball':
      // A pumped-up skin: a round thump that falls, and the slap of it.
      tone(c, dest, t, 'sine', 210 * pitch, 0.5 * loud, 0.13, 0.55);
      burst(c, dest, t, 900 * pitch, 1.2, 0.22 * loud, 0.04);
      break;
    case 'clay':
      for (const [f, g, l] of [[690, 0.16, 0.09], [1510, 0.08, 0.06]]) tone(c, dest, t, 'triangle', f * pitch, g * loud, l, 0.96);
      burst(c, dest, t, 1500 * pitch, 2, 0.3 * loud, 0.05);
      break;
    case 'tin':
      for (const [f, g, l] of [[930, 0.09, 0.12], [2210, 0.07, 0.1], [3870, 0.04, 0.07]]) tone(c, dest, t, 'triangle', f * pitch, g * loud, l, 0.98);
      burst(c, dest, t, 3300, 1.3, 0.2 * loud, 0.05);
      break;
    case 'rubber':
      tone(c, dest, t, 'sine', 150 * pitch, 0.3 * loud, 0.09, 0.6);
      burst(c, dest, t, 520 * pitch, 1.6, 0.3 * loud, 0.07);
      break;
    case 'straw':
      burst(c, dest, t, 260 * pitch, 0.8, 0.35 * loud, 0.12);
      burst(c, dest, t + 0.01, 2600, 0.7, 0.1 * loud, 0.16);
      break;
    case 'post': {
      // A steel post struck: a knock, and a ring that wavers as it sways.
      burst(c, dest, t, 1800, 1.2, 0.35 * loud, 0.05);
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = 310 * pitch;
      const wobble = c.createOscillator();
      wobble.frequency.value = 2.2 + Math.random();
      const depth = c.createGain();
      depth.gain.value = 9;
      wobble.connect(depth).connect(o.frequency);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16 * loud, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(dest);
      for (const s of [o, wobble]) {
        s.start(t);
        s.stop(t + 0.95);
      }
      tone(c, dest, t, 'triangle', 870 * pitch, 0.05 * loud, 0.4, 0.99);
      break;
    }
  }
}
