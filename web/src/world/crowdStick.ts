import * as THREE from 'three';
import { REAL_HAND } from './crowdHands';

/** What a point is made of (tools/crowd.py): leather and nothing on it, which only the elder's stick is. */
const LEATHER = 13;
/** Where the stick's end stands from the right wrist's joint, at rest (m), and how big an elder's hand is to a man's */
const END = new THREE.Vector3(-0.003, -0.812, 0.031), HAND = 0.88;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/**
 * The elder's walking stick into the hand of the photoreal figures (world/crowd.ts). The file has it where the light
 * figure's hand is (tools/villagers.py), and there it ran behind this one and came out under the finger tips. Now the
 * handle lies through the bent fingers and the stick itself just before the first one; its end stands where it stood.
 */
export function stickInHand(position: Attr, normal: Attr, what: Attr, index: THREE.BufferAttribute): void {
  const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 5000)).join();
  const part = new Map<string, string>(), of = (k: string): string => { while (part.get(k) !== k) k = part.get(k)!; return k; };
  const mine: number[] = [];
  for (let i = 0; i < position.count; i++) if (Math.round(what.getX(i)) === LEATHER && what.getY(i) < 0) mine.push(i), part.set(key(i), key(i));
  if (!mine.length) return;
  // Two pieces, the stick and its handle: what hangs together by its triangles.
  const own = new Set(mine);
  for (let t = 0; t < index.count; t += 3) {
    if (!own.has(index.getX(t))) continue;
    const [a, b, c] = [0, 1, 2].map((k) => key(index.getX(t + k)));
    if (part.has(a) && part.has(b) && part.has(c)) part.set(of(b), of(a)), part.set(of(c), of(a));
  }
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i), middle = (list: number[]) => list.reduce((s, i) => s.add(at(i)), new THREE.Vector3()).divideScalar(list.length);
  const low = mine.reduce((a, b) => (position.getY(b) < position.getY(a) ? b : a)), stick = mine.filter((i) => of(key(i)) === of(key(low))), handle = mine.filter((i) => !stick.includes(i));
  const y = (list: number[], up: boolean) => (up ? Math.max : Math.min)(...list.map((i) => position.getY(i)));
  const top = y(stick, true), foot = y(stick, false), end = middle(stick.filter((i) => position.getY(i) < foot + 0.02)), knob = middle(stick.filter((i) => position.getY(i) > top - 0.02));
  const [along, thumb, palm] = [REAL_HAND.along, REAL_HAND.thumb, REAL_HAND.palm].map((v) => new THREE.Vector3(...v)), wrist = end.clone().sub(END);
  /** A place in the hand: out along the fingers, to the thumb's side, off the palm (m, a man's). */
  const place = (a: number, t: number, p: number) => wrist.clone().addScaledVector(along, a * HAND).addScaledVector(thumb, t * HAND).addScaledVector(palm, p * HAND);
  const [front, back] = [place(0.096, 0.082, 0.011), place(0.096, -0.028, 0.011)], move = place(0.096, 0.072, 0.011).sub(knob), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (const i of stick) {
    p.copy(at(i)).addScaledVector(move, (position.getY(i) - foot) / (top - foot));
    position.setXYZ(i, p.x, p.y, p.z);
  }
  if (!handle.length) return;
  const c = middle(handle), far = Math.max(...handle.map((i) => position.getZ(i))) - 0.02, was = middle(handle.filter((i) => position.getZ(i) > far)).sub(c), long = was.length();
  was.divideScalar(long);
  const way = front.clone().sub(back), stretch = way.length() / 2 / long, turn = new THREE.Quaternion().setFromUnitVectors(was, way.normalize()), mid = front.add(back).multiplyScalar(0.5);
  for (const i of handle) {
    p.copy(at(i)).sub(c);
    const s = p.dot(was);
    p.addScaledVector(was, -s).applyQuaternion(turn).addScaledVector(way, s * stretch).add(mid);
    position.setXYZ(i, p.x, p.y, p.z);
    n.fromBufferAttribute(normal, i).applyQuaternion(turn);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
}
