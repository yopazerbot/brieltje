import * as THREE from 'three';

/**
 * A figure's bones, worked out only when something about them changed.
 *
 * Posing a figure asks some forty times a picture where a bone is (three.js's getWorldQuaternion and such). Each time
 * three.js works out the whole row again, from the scene down to that bone, whether anything moved or not; and the body
 * as a whole goes by another ten times. Among thirty players that came to 16,000 bones a picture, of which 1,800 are drawn.
 *
 * `quick(o)` gives a bone, or a group over it, three.js's two functions with a memory: what its place was made of, and
 * which of its parent's places. Nothing new there means nothing to work out. The outcome is the same to the last digit
 * (quickBones.test.mjs). What hangs from it and isn't quick itself is worked out every time, as three.js does.
 *
 * While a figure is being posed (`posing`) most fingers wait (`later`): nothing reads where they are before the picture
 * is made, and there are 26 of them on a body of 54 bones.
 */
export type Quick = THREE.Object3D & { quick?: Float64Array; later?: boolean };

/**
 * In `quick`: 0 to 9 its place, turn and size; then the number of the outcome, and of its parent's it was made with (LOOSE:
 * it hung from nothing); from FROM on the place of a parent without a number. One of the two is known, the other NaN.
 */
const MINE = 10, THEIRS = 11, FROM = 12, SIZE = 24, LOOSE = -1;
let count = 0;
let waiting = false;

/** Brings `o` up to date; what holds it is up to date already. */
export function bring(o: Quick): void {
  const k = o.quick!;
  let fresh = o.matrixWorldNeedsUpdate;
  const p = o.position, q = o.quaternion, s = o.scale;
  if (k[0] !== p.x || k[1] !== p.y || k[2] !== p.z || k[3] !== q.x || k[4] !== q.y || k[5] !== q.z || k[6] !== q.w || k[7] !== s.x || k[8] !== s.y || k[9] !== s.z) {
    k[0] = p.x;
    k[1] = p.y;
    k[2] = p.z;
    k[3] = q.x;
    k[4] = q.y;
    k[5] = q.z;
    k[6] = q.w;
    k[7] = s.x;
    k[8] = s.y;
    k[9] = s.z;
    o.matrix.compose(p, q, s);
    fresh = true;
  }
  const parent = o.parent as Quick | null;
  if (parent === null) {
    if (k[THEIRS] === LOOSE && !fresh) return;
    k[THEIRS] = LOOSE;
    k[FROM] = NaN;
    k[MINE] = ++count;
    o.matrixWorldNeedsUpdate = false;
    o.matrixWorld.copy(o.matrix);
    return;
  }
  const a = parent.matrixWorld.elements;
  if (parent.quick) {
    if (k[THEIRS] !== parent.quick[MINE]) {
      k[THEIRS] = parent.quick[MINE];
      k[FROM] = NaN;
      fresh = true;
    }
  } else {
    let other = false;
    for (let i = 0, at = FROM; i < 15; i++) {
      if ((i & 3) === 3) continue;
      if (k[at] !== a[i]) (k[at] = a[i]), (other = true);
      at++;
    }
    if (other) (k[THEIRS] = NaN), (fresh = true);
  }
  if (!fresh) return;
  k[MINE] = ++count;
  o.matrixWorldNeedsUpdate = false;
  // The parent's times its own; the last row of both is 0, 0, 0, 1.
  const b = o.matrix.elements, e = o.matrixWorld.elements;
  const a0 = a[0], a1 = a[1], a2 = a[2], a4 = a[4], a5 = a[5], a6 = a[6], a8 = a[8], a9 = a[9], a10 = a[10];
  for (let i = 0; i < 12; i += 4) {
    const x = b[i], y = b[i + 1], z = b[i + 2];
    e[i] = a0 * x + a4 * y + a8 * z;
    e[i + 1] = a1 * x + a5 * y + a9 * z;
    e[i + 2] = a2 * x + a6 * y + a10 * z;
  }
  const x = b[12], y = b[13], z = b[14];
  e[12] = a0 * x + a4 * y + a8 * z + a[12];
  e[13] = a1 * x + a5 * y + a9 * z + a[13];
  e[14] = a2 * x + a6 * y + a10 * z + a[14];
}

/** What hangs from it, all of it. */
function below(o: THREE.Object3D): void {
  const { children } = o;
  for (let i = 0; i < children.length; i++) {
    const c = children[i] as Quick;
    if (!c.quick) c.updateWorldMatrix(false, true, true);
    else if (!waiting || !c.later) {
      bring(c);
      below(c);
    }
  }
}

function updateMatrixWorld(this: Quick): void {
  bring(this);
  below(this);
}

function updateWorldMatrix(this: Quick, parents?: boolean, children?: boolean): void {
  if (parents && this.parent !== null) this.parent.updateWorldMatrix(true, false);
  bring(this);
  if (children) below(this);
}

/**
 * Makes these quick. They move by their position, quaternion and scale alone, and nobody reads a bone's `rotation`:
 * three.js worked that out too at every turn of a bone.
 */
export function quick(...all: THREE.Object3D[]): void {
  for (const o of all as Quick[]) {
    o.quick = new Float64Array(SIZE).fill(NaN);
    o.updateMatrixWorld = updateMatrixWorld;
    o.updateWorldMatrix = updateWorldMatrix;
    if ((o as THREE.Bone).isBone) o.quaternion._onChange(() => {});
  }
}

/** Poses a figure (`job`, with what it is given); its fingers wait until it is done. */
export function posing<A, B>(job: (a: A, b: B) => void, a: A, b: B): void {
  waiting = true;
  try {
    job(a, b);
  } finally {
    waiting = false;
  }
}
