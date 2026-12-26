import * as THREE from 'three';
import { between, blinkAt, breathAt, LIFE_PARS, smooth } from '../net/faceLife';
import type { Kind } from './villagers';

/**
 * What goes on in the faces of the villagers near by, on Medium and up: they look at you as you come past, at whom they talk
 * with and at who walks by, the eyes first and the head after them; they blink and breathe, smile as they wave, and their
 * mouths move while it is their turn to talk (no voice). It is a few numbers a person; world/crowd.ts draws with them
 * (net/faceLife.ts), without a bone or a draw call more. Low and phones never fetch this module.
 *
 * Who gets a look, and for how long, is as people do it: one who speaks looks at the other half of the time, one who listens
 * four fifths; some seventeen blinks a minute, twenty-five in a talk, and often one with a wide look aside.
 */

/** Someone who looks about or is looked at: a villager as world/villagers.ts has it, or a footballer. */
export interface Someone {
  kind: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  clip: string;
  time: number;
  /** Its row of the palette: what goes on in its head goes by that */
  pal: number;
  sit?: boolean;
  talk?: boolean;
  speed?: number;
  away?: boolean;
  downAt?: number;
  /** How glad they look, 0 to 1, when what they do says so (dancing) */
  glad?: number;
}
/** The moment they are drawn in: the villagers' clock (s), you, and who is out. */
export interface Around {
  clock: number;
  me: { x: number; z: number; feet: number } | null;
  order: readonly Someone[];
}

/** How far off (m) someone looks at you, at who passes, and at whom it talks with. */
const YOU_M = 7, PASSES_M = 4.2, TALKS_M = 2.9;
/** Of a look aside, how much the head does; the eyes do the rest, and a small one alone. */
const HEAD = [0.78, 0.7];
/** s a head takes to come round, about */
const HEAD_S = 0.3;

/** Of each kind where its neck and its head turn (height and depth, m), as the figures' file has them (`turns` in tools/crowd.py). */
const heads: number[][] = [];
/** The same for the shader, with the numbers of the two bones. */
export const headUniforms = () => ({ uHeads: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uHeadBones: { value: Array.from({ length: 6 }, () => new THREE.Vector2(-1, -1)) } });
export function headOf(to: ReturnType<typeof headUniforms>, kind: number, turns: number[][] | undefined, neck: number, head: number): void {
  if (!turns || kind < 0 || kind > 5) return;
  heads[kind] = turns.flat();
  to.uHeads.value[kind].fromArray(heads[kind]);
  to.uHeadBones.value[kind].set(neck, head);
}

interface Mind {
  /** When it was last drawn (the villagers' clock) */
  at: number;
  /** What it looks at, until when, and how far beside that: eyes never stay on one spot. Looking at nobody: where to, from its own front. */
  who: Someone | 'you' | null;
  until: number;
  off: number[];
  jump: number;
  /** How far its head is turned from how its clip holds it (yaw to its left, pitch up), and how fast that goes */
  turn: number[];
  speed: number[];
  /** s since it began to blink, and until it does again */
  blink: number;
  next: number;
  breath: number;
  loud: number;
  smile: number;
  brow: number;
}
const minds: Mind[] = [];
const mind = (): Mind => ({ at: -9, who: null, until: 0, off: [0, 0], jump: 0, turn: [0, 0], speed: [0, 0], blink: 9, next: between(0.3, 4), breath: Math.random(), loud: 0, smile: 0.1, brow: 0 });

const clamp = THREE.MathUtils.clamp;
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** How high someone's eyes are: 8.5 cm over the head's joint; a seat is 45 cm high. */
const eyesOf = (s: Someone) => s.y + (heads[s.kind][2] + 0.085 - (s.sit ? 0.42 : 0)) * s.scale;
/** Which way someone lies from a person's own front (yaw to its left). */
const asideOf = (v: Someone, o: { x: number; z: number }) => wrap(Math.atan2(o.x - v.x, o.z - v.z) - v.yaw);
/** A number that wanders between 0 and 1. */
const dice = (n: number) => (((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1) + 1) % 1;
const wander = (x: number) => {
  const i = Math.floor(x);
  return dice(i) + (dice(i + 1) - dice(i)) * smooth(0, 1, x - i);
};

/** The faces of one mesh's people. */
export class Faces {
  /** Per person: the head's turn, where the eyes go, and the face, packed (LIFE_CROWD). */
  readonly at: THREE.InstancedBufferAttribute;
  constructor(room: number, private readonly kind: number, private readonly look: THREE.InstancedBufferAttribute, private readonly clips: Kind['clips']) {
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
  }

  /** The `i`th one drawn is `v`: a step on in its life. `held`: another turns its head (the Christmas market's people do that themselves), and its eyes go along. */
  put(i: number, v: Someone, now: Around, held = false): void {
    const m = (minds[v.pal] ??= mind());
    const gone = now.clock - m.at, dt = clamp(gone, 0, 0.1);
    m.at = now.clock;
    if (gone > 1 || gone < 0) (m.until = 0), (m.turn = [0, 0]), (m.speed = [0, 0]); // out of sight for a while
    const down = (v.downAt ?? -1) >= 0;
    const loop = v.clip.startsWith('Talk') ? (v.time / (this.clips.get(v.clip)?.duration ?? 1)) % 1 : -1;
    const says = loop >= 0 && loop < 0.5; // the first half of the talking clips; in the other it listens
    const talks = says || loop >= 0 || !!v.talk;
    if (now.clock > m.until || (m.who && m.who !== 'you' && (m.who.away || m.who.pal === v.pal))) this.choose(m, v, now, says, talks, down || held);

    // Where that is, from its own front.
    let yaw = m.off[0], pitch = m.off[1];
    const to = m.who === 'you' ? now.me : m.who;
    if (to) {
      const far = Math.hypot(to.x - v.x, to.z - v.z);
      yaw = asideOf(v, to);
      pitch = Math.atan2((m.who === 'you' ? now.me!.feet + 1.62 : eyesOf(to as Someone)) - eyesOf(v), Math.max(0.3, far));
      if (Math.abs(yaw) > 1.75 || far > YOU_M + 1) m.until = 0; // past it: something else
    }
    // The eyes are there at once. The head comes after, for a wide look; as it comes the eyes go back to its middle.
    const wide = smooth(0.06, 0.5, Math.hypot(yaw, pitch));
    const goal = down || held ? [0, 0] : to ? [clamp(yaw * HEAD[0] * wide, -1, 1), clamp(pitch * HEAD[1] * wide, -0.4, 0.3)] : [yaw * 0.4, pitch * 0.4];
    for (let a = 0; a < 2; a++) {
      const w = 2 / HEAD_S, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
      const d = m.turn[a] - goal[a], t = (m.speed[a] + w * d) * dt;
      m.speed[a] = (m.speed[a] - w * t) * e;
      m.turn[a] = goal[a] + (d + t) * e;
    }
    if ((m.jump -= dt) < 0) {
      m.jump = between(0.25, 1.5);
      if (to) m.off = [between(-0.025, 0.025), between(-0.035, 0.02)];
    }
    const eyes = to ? [clamp(yaw + m.off[0], -3.1, 3.1), clamp(pitch + m.off[1], -0.99, 0.99)] : [m.off[0] * (held ? 0.25 : 0.8), m.off[1] * (held ? 0.25 : 0.8)];

    m.blink += dt;
    if ((m.next -= dt) < 0) {
      m.blink = 0;
      m.next = Math.random() < 0.15 ? 0.36 : between(1.4, talks ? 3.4 : 5.4);
    }
    // The mouth: syllables, four a second, louder and softer, with a pause between the phrases.
    const t = now.clock + v.pal * 7.3;
    m.loud += ((says && !down ? smooth(0.2, 0.36, wander(t * 0.55)) : 0) - m.loud) * (1 - Math.exp(-dt * 14));
    const jaw = m.loud * (0.3 + 0.7 * wander(t * 2.2 + 40)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (t * 4.3 + 0.4 * wander(t * 1.3))));
    const glad = v.glad ? v.glad : v.clip === 'Wave' ? 0.9 : m.who === 'you' && !talks ? 0.4 : 0.05 + 0.3 * wander(t * 0.07 + 9);
    m.smile += ((down ? 0 : glad) - m.smile) * (1 - Math.exp(-dt * 3));
    const smile = m.smile * (1 - 0.5 * m.loud) + m.loud * 0.7 * (wander(t * 3.1 + 80) - 0.5);
    m.brow += (m.smile * 0.25 + m.loud * smooth(0.62, 0.85, wander(t * 0.8 + 120)) - m.brow) * (1 - Math.exp(-dt * 9));
    m.breath = (m.breath + dt * (/^(Run|Trot|Jog)$/.test(v.clip) ? 0.6 : 0.22 + (v.pal % 7) * 0.008)) % 1;

    const bits = (x: number, n: number) => Math.round(clamp(x, 0, 1) * n);
    this.at.setXYZW(
      i, m.turn[0], m.turn[1],
      bits(eyes[0] / (2 * Math.PI) + 0.5, 4095) + 4096 * bits(eyes[1] * 0.5 + 0.5, 1023) + (to ? 4194304 : 0),
      bits(down ? 1 : blinkAt(m.blink), 63) + 64 * bits(jaw, 63) + 4096 * bits((smile + 0.3) / 1.3, 63) + 262144 * bits(m.brow, 31),
    );
    this.look.setW(i, this.kind + 1 + 0.9 * breathAt(m.breath));
  }

  /** What it looks at next, and for how long; `nobody`: not at someone. */
  private choose(m: Mind, v: Someone, now: Around, says: boolean, talks: boolean, nobody: boolean): void {
    const was = m.turn[0], r = Math.random();
    m.who = null;
    if (!nobody && !/^(Run|Trot)$/.test(v.clip)) {
      let other: Someone | null = null, n = 0;
      for (const o of now.order) {
        if (o === v || o.away || !heads[o.kind] || (o.downAt ?? -1) >= 0 || (talks ? !o.talk : (o.speed ?? 0) < 0.3)) continue;
        if (Math.hypot(o.x - v.x, o.z - v.z) < (talks ? TALKS_M : PASSES_M) && Math.abs(asideOf(v, o)) < 1.3 && Math.random() * ++n < 1) other = o;
      }
      const you = now.me && Math.abs(asideOf(v, now.me)) < 1.35 ? Math.hypot(now.me.x - v.x, now.me.z - v.z) : 99;
      if (talks) m.who = other && r < (says ? 0.5 : 0.8) ? other : you < 4 && r < 0.92 ? 'you' : null;
      else m.who = you < YOU_M && r < ((v.speed ?? 0) > 0.3 ? 0.5 : 0.65) ? 'you' : r < 0.9 ? other : null;
    }
    m.until = now.clock + (m.who ? between(1.4, says ? 3 : 4.2) : between(0.7, talks ? 1.8 : 4));
    m.off = m.who ? [0, 0] : [between(-0.35, 0.35), between(-0.2, 0.06)];
    m.jump = between(0.25, 1.5);
    const to = m.who === 'you' ? now.me : m.who;
    if (Math.abs((to ? asideOf(v, to) : m.off[0]) - was) > 0.4 && Math.random() < 0.6) m.blink = 0; // a wide look goes with a blink
  }
}

/** Of the crowd's vertex shader, after FOLD_VERT_PARS (world/clothFolds.ts). */
export const LIFE_CROWD_PARS = /* glsl */ `
${LIFE_PARS}
attribute vec4 aLife; // Faces.put
uniform vec4 uHeads[6];
uniform vec2 uHeadBones[6];
`;
/** Once `vSkin` is known, before the normal goes through it: turns the head and the neck in it, and says what the face does. */
export const LIFE_CROWD = /* glsl */ `
lifeRead();
int lifeKind = int(aLook.w) - 1; // none for whom nobody keeps a mind; behind the point its breath
if (lifeKind >= 0) {
  vec2 by = uHeadBones[lifeKind];
  float inNeck = dot(skinWeight, vec4(equal(skinIndex, vec4(by.x)))), inHead = dot(skinWeight, vec4(equal(skinIndex, vec4(by.y))));
  if (inNeck + inHead > 0.0) {
    mat4 head = vBone(by.y, aAnim.x) * (1.0 - aAnim.z) + vBone(by.y, aAnim.y) * aAnim.z;
    vec2 holds = lifeToward(head[2].xyz); // as its clip has it
    vec3 n = (head * vec4(0.0, uHeads[lifeKind].xy, 1.0)).xyz, h = (head * vec4(0.0, uHeads[lifeKind].zw, 1.0)).xyz;
    // The neck does somewhat less than half of it, the head the rest on top of that.
    mat3 back = lifeYaw(-holds.x), low = lifeTurn(vec2(holds.x, 0.0) + aLife.xy * 0.45) * back, high = low * lifeTurn(vec2(holds.x, 0.0) + aLife.xy * 0.55) * back;
    for (int c = 0; c < 4; c++) {
      vec3 v = vSkin[c].xyz;
      vec3 a = c < 3 ? low * v : n + low * (v - n), b = c < 3 ? high * v : n + low * (h - n) + high * (v - h);
      vSkin[c].xyz += inNeck * (a - v) + inHead * (b - v);
    }
    int eyes = int(aLife.z + 0.5), face = int(aLife.w + 0.5);
    vec2 gaze = vec2(float(eyes & 4095) / 4095.0 * 6.2831853 - 3.1415927, float((eyes >> 12) & 1023) / 1023.0 * 2.0 - 1.0);
    if (eyes >> 22 == 1) gaze = lifeReach(gaze - holds - aLife.xy); // at someone: what the head leaves of the way
    lifeLook(vec4(float(face & 63) / 63.0, float((face >> 6) & 63) / 63.0, float((face >> 12) & 63) / 63.0 * 1.3 - 0.3, float(face >> 18) / 31.0), gaze, objectNormal);
  }
}
`;
