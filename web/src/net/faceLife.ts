import * as THREE from 'three';

/**
 * Small life in a figure close by, on Medium and up: it blinks, its eyes stay on whoever looks at it and wander off now and
 * then, its mouth moves as it speaks, its chest rises and falls. Big games have some fifty bones in every face for that. Here
 * each point has its own way in the file (tools/face_life.py) and the vertex shader moves it: no draw call, no bone more.
 *
 * The numbers lie where a sleeve has its folds (`cLimb` and `cJoint`, world/clothFolds.ts), which a face hasn't. `live` is
 * for one figure with a material of its own (a player, an officer, Santa); the villagers' is world/crowdLife.ts.
 */

/** What a point is, in `cJoint.w`, as the tool has it: 2 a lid, 3 an eye, 4 the mouth, 5 a brow. From here on: how it goes with the breath, out (15 steps) and up (16). */
const BREATH = 16;
/** So far (m) a breath takes a chest out and the shoulders up: twice what it does in a person at rest, or nobody would see it. */
const OUT = 0.007, UP = 0.0045;

export const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** What a file says of a face: the numbers of its points, and seven bytes for each. */
export interface Ways {
  of: Uint16Array | Uint32Array;
  how: Uint8Array;
}
/** `n` points' ways as they lie in the file; the numbers take four bytes each where a figure has more than 65,535 points (Santa and his fur). */
export const waysOf = (raw: ArrayBuffer, n: number): Ways => {
  const wide = raw.byteLength > n * 9;
  return { of: wide ? new Uint32Array(raw.slice(0, n * 4)) : new Uint16Array(raw.slice(0, n * 2)), how: new Uint8Array(raw, n * (wide ? 4 : 2)) };
};

/** Puts the file's `life` in the shape, and how every other point goes with the breath. `joints`: as `addLimbs` has them. */
export function addLife(geo: THREE.BufferGeometry, life: Ways | undefined, joints: number[][], bones: string[], bone: (name: string) => number): void {
  const { position, skinIndex, skinWeight, cLimb, cJoint } = geo.attributes as Record<string, THREE.BufferAttribute>;
  const at = cLimb.array as Uint8Array, of = cJoint.array as Uint8Array;
  if (joints.length > 13) {
    const [shoulder, armpit, waist] = [joints[0], joints[12], joints[13]];
    const size = shoulder[1] / 1.4;
    const among = (which: RegExp) => new Set(bones.filter((b) => which.test(b)).map(bone));
    const [arms, legs] = [among(/^(UpperArm|LowerArm|Hand|Wrist|Thumb|Index|Middle|Ring|Pinky)/), among(/Leg|Foot|Toe|Bike|Crank|Wheel/)];
    for (let i = 0; i < position.count; i++) {
      let arm = 0, leg = 0;
      for (let c = 0; c < 4; c++) {
        const b = skinIndex.getComponent(i, c), w = skinWeight.getComponent(i, c);
        if (arms.has(b)) arm += w;
        else if (legs.has(b)) leg += w;
      }
      const y = position.getY(i);
      const up = Math.max(arm, smooth(waist[1], shoulder[1], y) * (1 - leg));
      const out = (1 - arm) * (1 - leg) * smooth(-0.04 * size, 0.09 * size, position.getZ(i) - armpit[2]) * smooth(waist[1] - 0.1 * size, waist[1] + 0.1 * size, y) * (1 - smooth(armpit[1], shoulder[1] + 0.03 * size, y));
      const byte = Math.round(out * 14) * 16 + Math.round(up * 15);
      of[i * 4 + 3] = byte && BREATH + byte;
    }
  }
  if (!life) return;
  for (let k = 0; k < life.of.length; k++) {
    const i = life.of[k] * 4;
    const [what, ...way] = life.how.subarray(k * 7, k * 7 + 7);
    at.set(way.slice(0, 4), i);
    of.set([way[4], way[5], 0, what], i);
  }
}

/** Of the vertex shader, after FOLD_VERT_PARS (world/clothFolds.ts); angles are yaw to its left and pitch up (rad). */
export const LIFE_PARS = /* glsl */ `
int lifeIs = 0;
vec3 lifeA = vec3(0.0), lifeB = vec3(0.0); // a point's two ways: tools/face_life.py
vec4 lifeHow = vec4(0.0); // the lids shut, the jaw down, the smile, the brows up (0 to 1)
vec2 lifeGaze = vec2(0.0); // the eyes', from the head's own front
mat3 lifeYaw(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 lifeTurn(vec2 by) { float c = cos(by.y), s = sin(by.y); return lifeYaw(by.x) * mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c); }
// Which way something lies, and as far as eyes go in a head.
vec2 lifeToward(vec3 to) { return vec2(atan(to.x, to.z), atan(to.y, length(to.xz))); }
vec2 lifeReach(vec2 to) { return clamp(to, vec2(-0.5, -0.36), vec2(0.5, 0.26)); }
void lifeRead() {
  lifeIs = int(cJoint.w + 0.5);
  if (lifeIs < 2 || lifeIs > 5) return;
  lifeA = (cLimb.xyz * 255.0 - 128.0) * 0.00015;
  lifeB = (vec3(cLimb.w * 255.0, cJoint.xy) - 128.0) * 0.00025;
}
// Before the skinning, with the point's normal: a lid's leans over the eye as it comes down.
void lifeLook(vec4 how, vec2 gaze, inout vec3 n) {
  lifeHow = how;
  lifeGaze = gaze;
  lifeHow.x += (1.0 - how.x) * clamp(-1.2 * gaze.y, -0.12, 0.5); // lids go along as the eye looks down or up
  if (lifeIs == 2) n = normalize(mix(n, normalize(lifeB + lifeA), clamp(lifeHow.x, 0.0, 1.0) * smoothstep(0.0, 0.004, length(lifeA))));
  else if (lifeIs == 3) n = lifeTurn(gaze) * n;
}
// Where the breath (0 to 1) and the face take a point, as it stands in the file.
vec3 lifeMoved(vec3 p, float breath) {
  if (lifeIs >= ${BREATH}) return p + breath * (vec3(1.6 * p.x, 0.1, 1.0) * float(lifeIs / 16 - 1) * ${(OUT / 14).toFixed(7)} + vec3(0.0, float(lifeIs & 15) * ${(UP / 15).toFixed(7)}, 0.0));
  if (lifeIs < 2) return p;
  if (lifeIs == 2) { // over the eye; what lay in the lid's fold comes into the light
    p += normalize(lifeB + lifeA * lifeHow.x) * mix(length(lifeB), length(lifeB + lifeA), lifeHow.x) - lifeB;
    vFold.z = clamp(lifeHow.x, 0.0, 1.0) * smoothstep(0.001, 0.005, length(lifeA));
    vSky = mix(vSky, 0.9, vFold.z);
  }
  else if (lifeIs == 3) {
    vec3 to = lifeTurn(lifeGaze) * lifeB;
    vFold.xy = (to - lifeB).xy / length(lifeB) * vec2(p.x > 0.0 ? 0.0576 : -0.0576, -0.0606); // the lids' shade on it stays with the lids
    p += to - lifeB;
  } else p += lifeIs == 4 ? lifeA * lifeHow.y + lifeB * lifeHow.z : lifeA * lifeHow.w;
  p.y += breath * ${UP.toFixed(5)};
  return p;
}
`;

/** Of a figure with a life of its own (`live`): the same with its numbers. */
export const LIFE_SKINNED_PARS = `${LIFE_PARS}
uniform vec4 uHow;
uniform vec4 uGaze;`;
/** Its `beginnormal_vertex`. Its eyes find who looks at it, as far as they go; what is behind its shoulder they leave alone. */
export const LIFE_SKINNED = /* glsl */ `
lifeRead();
vec2 lifeTo = uGaze.xy;
if (lifeIs == 2 || lifeIs == 3) {
  mat4 lifeHead = modelMatrix * bindMatrixInverse * getBoneMatrix(skinIndex.x) * bindMatrix; // a face is its head's alone
  vec2 lifeYou = lifeToward((cameraPosition - (lifeHead * vec4(position - lifeB, 1.0)).xyz) * mat3(lifeHead));
  lifeTo = lifeReach(lifeTo + lifeYou * uGaze.z * smoothstep(1.35, 0.85, abs(lifeYou.x)));
}
lifeLook(uHow, lifeTo, objectNormal);
`;

/** A blink, `t` s after it began: shut in 75 ms, open again in twice that and more. */
export const blinkAt = (t: number): number => (t < 0 || t > 0.3 ? 0 : t < 0.075 ? smooth(0, 0.075, t) : 1 - smooth(0.11, 0.3, t));
/** A breath, `u` of the way through it (0 to 1): in, slower out, and a moment's rest. */
export const breathAt = (u: number): number => (u < 0.4 ? smooth(0, 0.4, u) : 1 - smooth(0.42, 0.92, u));
export const between = (a: number, b: number): number => a + Math.random() * (b - a);

/** What LIFE_SKINNED asks for. */
class Life {
  /** The lids shut, the jaw down, the smile, the brows up. */
  readonly how = new THREE.Vector4(0, 0, 0.2, 0);
  /** The eyes' yaw and pitch, how much they stay on who looks at it, and the breath. */
  readonly gaze = new THREE.Vector4(0, 0, 1, 0);
  private last = 0;
  private blink = 9;
  private blinkIn = between(0.5, 3);
  private breath = Math.random();
  private pace = 0.24;
  private eyesIn = 0;
  private to = [0, 0, 1];

  step(now: number): void {
    const dt = Math.min(0.1, Math.max(0, now - this.last));
    this.last = now;
    // Some seventeen blinks a minute, now and then two in a row.
    this.blink += dt;
    if ((this.blinkIn -= dt) < 0) {
      this.blink = 0;
      this.blinkIn = Math.random() < 0.15 ? 0.36 : between(1.6, 5.4);
    }
    this.how.x = blinkAt(this.blink);
    if ((this.breath += dt * this.pace) >= 1) {
      this.breath %= 1;
      this.pace = between(0.21, 0.27);
    }
    this.gaze.w = breathAt(this.breath);
    // The eyes jump: from one of yours to the other most of the time, sometimes off to a side for a moment, and a wide jump goes with a blink.
    if ((this.eyesIn -= dt) < 0) {
      const off = this.to[2] === 1 && Math.random() < 0.2;
      this.to = off ? [between(0.12, 0.34) * (Math.random() < 0.5 ? -1 : 1), between(-0.16, 0.07), 0.15] : [between(-0.025, 0.025), between(-0.02, 0.02), 1];
      this.eyesIn = off ? between(0.5, 1.5) : between(0.4, 2.2);
      if (off && Math.random() < 0.4) [this.blink, this.blinkIn] = [0, between(2, 5)];
    }
    const k = 1 - Math.exp(-dt * 45);
    this.gaze.x += (this.to[0] - this.gaze.x) * k;
    this.gaze.y += (this.to[1] - this.gaze.y) * k;
    this.gaze.z += (this.to[2] - this.gaze.z) * k;
  }
}

/** Gives a figure's own material a life, a step further each time it is drawn: the numbers for its shader. */
export function live(m: THREE.Material): { uHow: { value: THREE.Vector4 }; uGaze: { value: THREE.Vector4 } } {
  const life = new Life();
  m.onBeforeRender = () => life.step(performance.now() / 1000);
  return { uHow: { value: life.how }, uGaze: { value: life.gaze } };
}
