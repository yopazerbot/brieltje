import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LIFE_SKINNED, LIFE_SKINNED_PARS, live } from '../net/faceLife';
import { asFloats } from './drawAhead';
import { figureLights } from '../net/figureLook';
import { FOLD_SKINNED, FOLD_VERT_PARS, limbWays } from './clothFolds';
import { trousersOf } from './clothWeave';
import { CROWD_COLOUR, CROWD_FRAG, CROWD_NORMAL, CROWD_ROUGH, CROWD_SKY, crowdGeometry, crowdPictures, withHair } from './crowd';
import { BODY, Body, Rig } from './dances';
import { figureTone } from './figureTone';
import { Robe } from './robe';

/**
 * The two who lead the dancing at the church's hidden party (toys/churchParty.ts): the priest at the decks and Jesus, made by
 * tools/church_party.py. Drawn as Santa is seen near by (world/santaPerson.ts): the villagers' stack of pictures and the parts
 * of their shader, with colours of their own. They have no clips: a recorded dance is laid on their bones (world/dances.ts,
 * world/churchLeads.ts), and their robes swing by themselves (world/robe.ts). On Low and phones a plain version of few
 * triangles, one colour a piece. Fetched only when somebody comes near the altar.
 */
const FILE = '/models/church_party.glb';
const FILE_LOW = '/models/church_party_low.glb';
export type Lead = 'priest' | 'jesus';

/** Their colours by the tool's slot (sRGB). */
const COLOURS: Record<Lead, Record<number, string>> = {
  priest: { 0: '#dcaa8e', 1: '#8b8884', 2: '#1d1d22', 3: '#17171a', 4: '#121212', 5: '#1d1d22', 6: '#4a1f3c', 7: '#1b1b1d', 8: '#c9a35a', 9: '#f3f0e8', 10: '#15120f', 11: '#c8ccd0', 13: '#d8322c', 15: '#2a1c12' },
  jesus: { 0: '#c4926f', 1: '#4a2f1c', 2: '#e9dfc8', 3: '#e9dfc8', 4: '#6a4526', 5: '#e9dfc8', 6: '#a03f30', 7: '#333333', 9: '#f3f0e8', 10: '#15120f', 12: '#a9854c', 13: '#222222', 15: '#4a3320' },
};
/** The row of their colours: the crowd's shader gives an odd one grey-blue eyes, an even one brown. */
const ROW: Record<Lead, number> = { priest: 1, jesus: 0 };
/** The lips' and the mouth's slot: the skin's own */
const MOUTH = 14;

function palette(look: Lead): THREE.DataTexture {
  const px = new Uint16Array(16 * 2 * 4), c = new THREE.Color();
  for (let i = 0; i < 32; i++) {
    c.set(COLOURS[look][i % 16] ?? (i % 16 === MOUTH ? '#8c4a44' : '#808080'));
    [c.r, c.g, c.b, 1].forEach((v, k) => (px[i * 4 + k] = THREE.DataUtils.toHalfFloat(v)));
  }
  const t = new THREE.DataTexture(px, 16, 2, THREE.RGBAFormat, THREE.HalfFloatType);
  t.needsUpdate = true;
  return t;
}

const VERT = (row: number) => /* glsl */ `
vAt = cAt; vLayer = cWhat.y; vSlot = cWhat.x; vRow = ${row}.0; vSky = cLock.x; vFade = 1.0;
${FOLD_SKINNED}
transformed = lifeMoved(transformed, uGaze.w);`;

export interface Face {
  /** The lids, the jaw, the smile, the brows (0 to 1): laid over the face's own life */
  jaw: number;
  smile: number;
  brows: number;
}

function person(look: Lead, joints: number[][] | undefined, pictures: { colour: THREE.Texture; normal: THREE.Texture }, face: Face): THREE.Material {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  material.defines = { ...material.defines, ...trousersOf('wool') };
  const uniforms = { uPal: { value: palette(look) }, uColour: { value: pictures.colour }, uNormal: { value: pictures.normal }, uLimb: { value: limbWays(joints) } };
  const life = live(material), breathes = material.onBeforeRender;
  material.onBeforeRender = function (...a) {
    breathes.apply(this, a);
    life.uHow.value.y = face.jaw;
    life.uHow.value.z = face.smile;
    life.uHow.value.w = face.brows;
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, life, figureTone);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 cAt;
attribute vec2 cWhat;
attribute vec4 cLock;
varying vec2 vAt;
flat varying float vLayer;
flat varying float vSlot;
flat varying float vRow;
centroid varying float vSky;
varying float vFade;
${FOLD_VERT_PARS}
${LIFE_SKINNED_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT(ROW[look])}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${LIFE_SKINNED}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CROWD_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${CROWD_COLOUR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${CROWD_ROUGH}\nif ( cSlot == 13 ) roughnessFactor = 0.3; else if ( cSlot == 8 || cSlot == 11 ) roughnessFactor = 0.28; else if ( cSlot == 4 ) roughnessFactor = 0.45;`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = cSlot == 8 || cSlot == 11 ? 0.85 : 0.0;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${CROWD_NORMAL}\nif ( cSlot == 1 ) normal *= faceDirection;`)
      .replace('#include <lights_physical_pars_fragment>', figureLights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${CROWD_SKY}`);
  };
  material.customProgramCacheKey = () => 'partyFigure';
  material.userData.colours = uniforms.uPal.value;
  return material;
}

/** The plain one's: a colour a piece, in its points. */
function plain(look: Lead, src: THREE.Mesh, bone: (n: string) => number): { geometry: THREE.BufferGeometry; material: THREE.Material } {
  const from = src.geometry.attributes, n = from.position.count, geometry = new THREE.BufferGeometry();
  const what = from.uv1, joint = from.skinIndex ?? from.joints_0, map = (src.userData.bones as string[]).map(bone);
  const colour = new Uint8Array(n * 4), ids = new Uint8Array(n * 4), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.set(COLOURS[look][Math.round(what.getX(i))] ?? '#8c4a44');
    const sky = 0.55 + 0.45 * from.color.getX(i);
    for (const [k, v] of [c.r, c.g, c.b].entries()) colour[i * 4 + k] = Math.round(255 * v * sky);
    colour[i * 4 + 3] = 255;
    for (let k = 0; k < 4; k++) ids[i * 4 + k] = Math.max(0, map[joint.getComponent(i, k)] ?? 0);
  }
  for (const a of ['position', 'normal', 'skinWeight']) geometry.setAttribute(a, from[a]);
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 4, true));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
  geometry.setIndex(src.geometry.index);
  return { geometry, material: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) };
}

const STRINGS = 12;
/** m from which the lighter one is drawn */
const MID = 9;
const FAR = 90;
const [HIPS, SHIN, FOOT, THIGH, LOWER, HAND, TOE] = ['Hips', 'LowerLegL', 'FootL', 'UpperLegL', 'LowerArmL', 'HandL', 'ToeL'].map((n) => (BODY as readonly string[]).indexOf(n));
/** What of a leg the robe goes round: from which joint to which, how far along, and how thick it is there with a fold's depth (m) */
const BALLS = [
  [THIGH, SHIN, 0.6, 0.095], [THIGH, SHIN, 0.98, 0.09], [SHIN, FOOT, 0.3, 0.132], [SHIN, FOOT, 0.62, 0.125], [SHIN, FOOT, 1, 0.1],
  [TOE, FOOT, 1.35, 0.085], [FOOT, TOE, 1, 0.08], [FOOT, TOE, 1.55, 0.07],
] as const;

export class PartyFigure {
  readonly group = new THREE.Group();
  readonly rig: Rig;
  readonly body = new Body();
  readonly face: Face;
  private readonly meshes: THREE.SkinnedMesh[] = [];
  private readonly bones: THREE.Bone[];
  private readonly names: string[];
  private readonly rest: THREE.Vector3[];
  /** Per bone which of BODY's it goes with; -1: none; the robe's and the sleeves' own */
  private readonly of: number[];
  private readonly robe: Robe;
  private readonly robeRest: number[][][];
  private readonly sleeves = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly swing = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly had: { dispose(): void }[] = [];

  constructor(readonly look: Lead, of: readonly THREE.Mesh[], pictures: { colour: THREE.Texture; normal: THREE.Texture } | null, face: Face) {
    const d = of[0].userData as { bones: string[]; rest: Record<string, number[]>; robe: number[][][]; joints?: number[][]; tall: number };
    this.face = face;
    this.group.name = `church ${look}`;
    this.group.visible = false;
    this.names = d.bones;
    this.of = d.bones.map((b) => (BODY as readonly string[]).indexOf(b));
    this.robeRest = d.robe;
    this.rest = d.bones.map((b) => {
      const m = /^Robe(\d+)_(\d)$/.exec(b);
      if (m) return new THREE.Vector3().fromArray(d.robe[+m[1]][+m[2]]);
      return new THREE.Vector3().fromArray(d.rest[b.startsWith('Sleeve') ? `LowerArm${b[6]}` : b] ?? [0, 0, 0]);
    });
    this.bones = d.bones.map((b) => Object.assign(new THREE.Bone(), { name: b }));
    const skeleton = new THREE.Skeleton(this.bones, this.rest.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
    this.rig = new Rig(Float32Array.from(BODY.flatMap((b) => d.rest[b])), d.tall);
    this.robe = new Robe(d.robe);
    const bone = (n: string) => d.bones.indexOf(n);
    const material = pictures && person(look, d.joints, pictures, face);
    of.forEach((src) => {
      const own = pictures ? { geometry: crowdGeometry(src, bone), material: material! } : plain(look, src, bone);
      asFloats(own.geometry); // they come in during the game: no new version of their shader as the lamps go out
      const mesh = new THREE.SkinnedMesh(own.geometry, own.material);
      mesh.name = src.name;
      mesh.bindMode = 'detached'; // the bones are in the figure's own frame
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7); // any of their poses
      mesh.castShadow = false;
      mesh.receiveShadow = !!pictures;
      mesh.userData.ignoreRay = mesh.userData.noAO = true;
      mesh.raycast = () => {};
      this.meshes.push(mesh);
      this.group.add(mesh);
      this.had.push(own.geometry, own.material);
    });
    if (material) this.had.push(material.userData.colours as THREE.Texture);
    this.had.push(skeleton);
    this.stand();
  }

  /** As in the file, for its shaders to be made. */
  private stand(): void {
    this.bones.forEach((b, i) => b.matrixWorld.makeTranslation(this.rest[i].x, this.rest[i].y, this.rest[i].z));
  }

  place(x: number, y: number, z: number, yaw: number): void {
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
  }

  /** (x, y, z) of the world in their own frame. */
  own(x: number, y: number, z: number, out: Float32Array): Float32Array {
    const { position: p, rotation } = this.group, s = Math.sin(rotation.y), c = Math.cos(rotation.y), dx = x - p.x, dz = z - p.z;
    (out[0] = c * dx - s * dz), (out[1] = y - p.y), (out[2] = s * dx + c * dz);
    return out;
  }

  /** `body` on the bones, the robe `dt` s further; `far`: m from the eye. */
  draw(dt: number, far: number): void {
    const { body: b, bones, of, group } = this, { turn: t, at } = b;
    this.meshes.forEach((m, i) => (m.visible = this.meshes.length < 2 || (far > MID ? i === 1 : i === 0)));
    group.visible = far < FAR;
    if (!group.visible) return;
    group.updateMatrixWorld(true);
    for (let i = 0; i < bones.length; i++) {
      const j = of[i];
      if (j >= 0) bones[i].matrixWorld.makeRotationFromQuaternion(_q.fromArray(t, j * 4)).setPosition(at[j * 3], at[j * 3 + 1], at[j * 3 + 2]);
    }
    // The robe is worked out in the world: the hips' own frame above, only the way they face below.
    const world = group.matrixWorld;
    _q.fromArray(t, HIPS * 4);
    rows(_m.makeRotationFromQuaternion(_q).multiply(_n.makeTranslation(_p.fromArray(this.rig.rest, HIPS * 3).negate())).premultiply(_n.makeTranslation(_p.fromArray(at, HIPS * 3))).premultiply(world), _hips);
    const yaw = Math.atan2(2 * (_q.w * _q.y + _q.x * _q.z), 1 - 2 * (_q.x * _q.x + _q.y * _q.y));
    _m.makeRotationY(yaw).multiply(_n.makeTranslation(_p.fromArray(this.rig.rest, HIPS * 3).negate())).premultiply(_n.makeTranslation(_p.fromArray(at, HIPS * 3))).premultiply(world);
    rows(_m, _sway);
    for (let s = 0; s < 2; s++) {
      BALLS.forEach(([from, to, k, r], i) => {
        _p.fromArray(at, (from + s) * 3).lerp(_v.fromArray(at, (to + s) * 3), k).applyMatrix4(world).toArray(_legs, (s * BALLS.length + i) * 4);
        _legs[(s * BALLS.length + i) * 4 + 3] = r + (this.look === 'priest' && i < 5 ? 0.025 : 0); // (his trousers are wide)
      });
    }
    this.robe.step(dt, _hips, _sway, _legs, group.position.y);
    const inv = _inv.copy(world).invert();
    const turned = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
    for (let i = 0; i < bones.length; i++) {
      const m = /^Robe(\d+)_(\d)$/.exec(this.names[i]);
      if (!m) continue;
      const k = +m[1], j = +m[2], o = (k * 4 + j) * 3, r = this.robeRest[k % STRINGS];
      _p.fromArray(this.robe.at, o).applyMatrix4(inv);
      _w.fromArray(this.robe.at, o + 3).applyMatrix4(inv).sub(_p).normalize();
      _v.set(r[j + 1][0] - r[j][0], r[j + 1][1] - r[j][1], r[j + 1][2] - r[j][2]).normalize().applyQuaternion(turned);
      bones[i].matrixWorld.makeRotationFromQuaternion(_q.setFromUnitVectors(_v, _w).multiply(turned)).setPosition(_p);
    }
    this.sleeve(dt);
  }

  /** The wide sleeves: along the forearm, hanging a little under it, and late when it is thrown about. */
  private sleeve(dt: number): void {
    const { at, turn: t } = this.body;
    for (let s = 0; s < 2; s++) {
      const i = this.names.indexOf(s ? 'SleeveR' : 'SleeveL');
      if (i < 0) return;
      const l = (LOWER + s) * 3, h = (HAND + s) * 3;
      const way = _v.set(at[h] - at[l], at[h + 1] - at[l + 1], at[h + 2] - at[l + 2]).normalize();
      _w.copy(way).addScaledVector(UP, -0.3 * (1 - Math.abs(way.y))).normalize();
      const had = this.sleeves[s], v = this.swing[s];
      if (!had.lengthSq()) had.copy(_w);
      const d = Math.min(0.05, dt);
      v.addScaledVector(_p.subVectors(_w, had), 260 * d).multiplyScalar(Math.exp(-11 * d));
      had.addScaledVector(v, d).normalize();
      // Never far from the arm in it.
      if (had.dot(way) < 0.9) had.lerp(way, 0.5).normalize();
      _q.setFromUnitVectors(way, had).multiply(_q2.fromArray(t, (LOWER + s) * 4));
      this.bones[i].matrixWorld.makeRotationFromQuaternion(_q).setPosition(at[l], at[l + 1], at[l + 2]);
    }
  }

  dispose(): void {
    for (const d of this.had) d.dispose();
    this.group.removeFromParent();
  }
}

/** Both, unseen until they are drawn; `low`: the plain ones. Null where the pictures can't be had. */
export async function loadLeads(renderer: THREE.WebGLRenderer, low: boolean): Promise<Record<Lead, PartyFigure> | null> {
  const [gltf, pictures] = await Promise.all([new GLTFLoader().loadAsync(low ? FILE_LOW : FILE).then(withHair), low ? null : crowdPictures(renderer)]);
  if (!low && !pictures) return null;
  const from = (name: string) => gltf.scene.getObjectByName(name) as THREE.Mesh | undefined;
  const one = (look: Lead): PartyFigure | null => {
    const of = (low ? [`${look}_low`] : [look, `${look}_mid`]).map(from);
    return of.every((m) => m) ? new PartyFigure(look, of as THREE.Mesh[], pictures, { jaw: 0, smile: 0.1, brows: 0.1 }) : null;
  };
  const [priest, jesus] = [one('priest'), one('jesus')];
  return priest && jesus && { priest, jesus };
}

/** The upper three rows of `m`, as world/robe.ts takes them. */
function rows(m: THREE.Matrix4, out: Float32Array): void {
  const e = m.elements;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[r * 4 + c] = e[c * 4 + r];
}

const UP = new THREE.Vector3(0, 1, 0);
const [_p, _v, _w] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const [_m, _n, _inv] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
const [_q, _q2] = [new THREE.Quaternion(), new THREE.Quaternion()];
const [_hips, _sway] = [new Float32Array(12), new Float32Array(12)];
const _legs = new Float32Array(BALLS.length * 8);
