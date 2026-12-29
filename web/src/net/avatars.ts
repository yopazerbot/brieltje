import { SADDLE_NEAR, Saddling, type BikeSeat } from '../world/bikeBoard';
import { AsBody, Onto } from '../footView';
import { TakeOver } from '../world/standIn';
import { Mounting, type HorseSeat, type Mounted } from '../world/horseBoard';
import { BOARD_NEAR, BOARD_S, boarded, copySeat, seatCopy, type CarSeat } from '../world/carBoard';
import { FIRST, HAIRS, lookCode, parseLook, SKINS, SUITS, type Look } from '../../shared/look.mjs';
import { inEveryday as everydayLook } from '../myLook';
import type { Bar } from './grip';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WeaponId } from '../weapon';
import type { PlayerSample } from '../../shared/wire.mjs';
import { netClock, Track } from './track';
import { gunsReady, SPECS } from '../weapon';
import { muzzleFlash } from '../world/effects';
import { hitBoxMaterial } from '../world/hitBox';
import { figureShadowMesh } from '../world/figureShadows';
import { handsUp } from './handsUp';
import { scopeOnYou } from './scopeGlint';
import { signShare, solid, view } from './seeThrough';
import type { NameSight } from './nameSight';
import type { Blow } from './limp';
import { quick } from './quickBones';
import { standApart } from './apart';
import { bodyReady, buildSwat, figureRenderer, figuresPlain, hasBody, hasSwat, restSkeleton, SEAT_HIP, shadowOf, swatReady, type Body, type Clothes, type Outfit as SwatOutfit, type Pose, type TeamLook } from './swat';
import { FLAG_COLORS } from '../../shared/flagFields.mjs';
import type { RiderFeel } from '../world/horses';
import type { LadderHold } from '../world/playground';
import type { AtPlay, Holding, OnBench, OnSwing } from '../toys/held';
import type { Guest } from '../toys/regular';
import { GuestTrack } from './guestTrack';
import { RopeTip, turnOver } from '../toys/turnOver';
import { throwingHand } from '../world/inHand';
import { asFloats } from '../world/drawAhead';
import { ROLL } from '../../shared/falls.mjs';
import { ROLL_TIME, rollOver, turned } from './landRoll';
import { isOfficerName, onLang, playerName, t } from '../i18n';

/**
 * A player's part in a party game, shown on their figure for everyone: "it" in tag, a seeker in hide
 * and seek. A ring at the feet in the part's colour and its word above the head (behind walls it
 * hides, like the figure). One ring shape and one label picture per word, shared by all figures.
 */
export type Role = 'it' | 'seeker';
const ROLE_COLOR: Record<Role, string> = { it: '#ff5a4f', seeker: '#f2b33d' };
const ringGeo = new THREE.RingGeometry(0.45, 0.6, 32).rotateX(-Math.PI / 2);
const ringMat: Record<Role, THREE.MeshBasicMaterial> = {
  it: new THREE.MeshBasicMaterial({ color: ROLE_COLOR.it, transparent: true, opacity: 0.9, depthWrite: false }),
  seeker: new THREE.MeshBasicMaterial({ color: ROLE_COLOR.seeker, transparent: true, opacity: 0.9, depthWrite: false }),
};
const labels = new Map<string, THREE.SpriteMaterial>(); // role and word -> its picture

function roleLabel(role: Role): THREE.SpriteMaterial {
  const word = t(role === 'it' ? 'role.it' : 'role.seeker');
  const key = `${role}:${word}`;
  let mat = labels.get(key);
  if (mat) return mat;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = 'bold 34px Bahnschrift, Arial Narrow, sans-serif';
  const w = Math.min(248, g.measureText(word.toUpperCase()).width + 36);
  g.fillStyle = ROLE_COLOR[role];
  g.beginPath();
  g.roundRect((256 - w) / 2, 6, w, 52, 10);
  g.fill();
  g.fillStyle = '#14161a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(word.toUpperCase(), 128, 33);
  mat = new THREE.SpriteMaterial({ map: cropped(c, w + 2), transparent: true, depthWrite: false });
  mat.userData.width = (w + 2) / 256;
  labels.set(key, mat);
  return mat;
}

/**
 * Other players. Normally the rigged figure of swat.ts; if that
 * model can't be loaded, these block figures stand in.
 *
 * Block figures: masked fighters in tactical gear (balaclava, vest with
 * pouches, cargo trousers, boots), built from simple shapes, no downloads.
 * Each moving part is one mesh with its colours baked in, so a figure costs
 * only a few draw calls. The player's colour is on the neck scarf and armband.
 * Invisible hit boxes (head and body) catch bullets while they fight.
 */

interface Outfit {
  jacket: string;
  pants: string;
  vest: string;
  pouch: string;
  mask: string;
  gloves: string;
  boots: string;
  pads: string;
  glasses: boolean;
  beanie?: string;
}

const OUTFITS: Outfit[] = [
  { jacket: '#4b4c3b', pants: '#75674c', vest: '#2a2b25', pouch: '#3a3a30', mask: '#141414', gloves: '#1a1a1a', boots: '#1d1b18', pads: '#22231f', glasses: true },
  { jacket: '#5a4632', pants: '#3b3f47', vest: '#35312a', pouch: '#4a4335', mask: '#1f2620', gloves: '#2a241d', boots: '#2b2219', pads: '#2a2a28', glasses: false, beanie: '#2c3a2c' },
  { jacket: '#867756', pants: '#8f7f5d', vest: '#4d4636', pouch: '#5e5541', mask: '#2a2620', gloves: '#3a3226', boots: '#3b2f22', pads: '#4a4232', glasses: true },
  { jacket: '#2e3135', pants: '#4b4e54', vest: '#1c1d1f', pouch: '#2a2c2f', mask: '#0f0f10', gloves: '#141414', boots: '#121212', pads: '#1c1d1f', glasses: false, beanie: '#141414' },
];
// The server hands out these colours in order; each gets its own outfit, so everyone sees the same one.
const COLORS = ['#f2b33d', '#4fa3e0', '#e0614f', '#5cc28a'];
const SKIN = '#b5876a';
/** The suit, recoloured per player colour: olive, brown, desert, black. */
const SWAT_OUTFITS: SwatOutfit[] = [
  { main: '#4b4c3b', dark: '#25261f' },
  { main: '#5a4632', dark: '#2a241d' },
  { main: '#8a7a5a', dark: '#4a4232' },
  { main: '#3a3d42', dark: '#121212' },
];
/**
 * A team game's looks (Steal the flag, Attack and defend, the teams game), by the team's colour the server gives its
 * players: a muted suit in the team's hue (slate blue, maroon brown), the two equally dark (neither side darker to hide
 * in), the team's colour on the helmet, both upper arms and the plate carrier, front and back, so it shows from every
 * side and in every pose, and a band of a second colour round the helmet and each arm. Far off, where a figure is a few
 * pixels, its whole colour leans to its team. Beside the colour a second cue, for colour-blind players and where a
 * colour turns grey: blue is the darker team with light bands (they catch light at night, as the cat's eyes on a helmet
 * band do), red the lighter one with dark bands. The teams game's bungalow side without the host's teams is orange.
 */
const TEAM_SUIT: SwatOutfit = { main: '#4a4d51', dark: '#222427' }; // a team colour without a look of its own: grey
const TEAM_LOOKS: Record<string, TeamLook> = {
  [FLAG_COLORS.blue]: { suit: { main: '#3c4859', dark: '#1e2430' }, mark: '#2f7fd0', vest: '#24507f', band: '#e6ecf2', bandGlows: true },
  [FLAG_COLORS.red]: { suit: { main: '#5e4341', dark: '#2e2020' }, mark: '#f2574d', vest: '#b9443b', band: '#2a1c1c', bandGlows: false },
  '#ff9f43': { suit: { main: '#5e4a38', dark: '#2a231c' }, mark: '#ff9f43', vest: '#c8742c', band: '#2a2018', bandGlows: false }, // server/modes.mjs TEAM_COLORS.bungalow
};
/**
 * The village police's officers (server/police.mjs, world/police.ts): a plain dark-blue uniform, a navy cap with a light
 * band and a peak, the vest a shade lighter. No badge, no lettering, no real force's insignia.
 */
export const POLICE_LOOK: TeamLook = { suit: { main: '#26324a', dark: '#141a28' }, mark: '#1b2438', vest: '#34415e', band: '#d8dde4', bandGlows: true, cap: true };
const POLICE_COLOR = '#24324d';
/** An officer's gesture by its number on the wire (shared/police.mjs GESTURE); a player's 0 is none. */
const GESTURES: Record<number, Pose['gesture']> = { 1: 'holster', 2: 'spot', 3: 'cuff' };
const teamLooks = new Map<string, TeamLook>();
/** A team's look by its colour; a colour without one of its own: that colour, a darker vest, bands of the other lightness. */
type OfficerModule = typeof import('./officer');
let officerModule: OfficerModule | null = null;
let officerLoad: Promise<boolean> | null = null;
const officersIn: (() => void)[] = [];
/**
 * Starts loading the police officer's model (net/officer.ts, web/public/models/police.glb) the first time the police
 * are needed: a wanted mark, an officer drawn, alone a misdeed. A dynamic import: a page that never meets an officer
 * (a phone on Low included) downloads none of it. True once it is in; false if it couldn't load (the uniform stays).
 */
export function loadOfficers(): Promise<boolean> {
  officerLoad ??= import('./officer')
    .then(async (m) => {
      if (!(await m.officerReady)) return false;
      officerModule = m;
      m.officersCompile(officerShaders);
      for (const f of officersIn) f();
      return true;
    })
    .catch((e) => {
      console.warn('police: model not loaded', e);
      return false;
    })
    .finally(() => (officerSettled = true));
  return officerLoad;
}
let officerSettled = false;
/** Has an officer's shader made beside the page's work, before the first is seen (main.ts). */
export const officerShaders: { compile?: (root: THREE.Object3D) => Promise<unknown>; shadows?: (root: THREE.Object3D) => Promise<unknown> } = {};
/** Whether loading the officer's model has ended (in, or given up), so an officer alone can come now. */
export const officersSettled = (): boolean => officerSettled;
/** An officer's figure, whoever's page draws it (also alone: world/police.ts): the patrol officer once its model is in, till then the uniform. */
export function officerFigure(name: string): Body {
  const own = officerModule?.buildOfficer(name, hitMaterial, headBox, bodyBox);
  if (own) return own;
  void loadOfficers();
  return hasSwat() ? buildSwat(name, POLICE_COLOR, POLICE_LOOK.suit, hitMaterial, headBox, bodyBox, POLICE_LOOK) : buildFigure(name, POLICE_COLOR, OUTFITS[3]);
}
function teamLook(color: string): TeamLook {
  const own = TEAM_LOOKS[color];
  if (own) return own;
  let look = teamLooks.get(color);
  if (!look) {
    const c = new THREE.Color(color);
    const light = c.getHSL({ h: 0, s: 0, l: 0 }).l > 0.5;
    look = { suit: TEAM_SUIT, mark: color, vest: '#' + c.clone().multiplyScalar(0.6).getHexString(), band: light ? '#2a2420' : '#e6ecf2', bandGlows: !light };
    teamLooks.set(color, look);
  }
  return look;
}
const GUN = '#1d1e21';
/** Which outfit a player wears: by their colour, or (a colour of no outfit's) by their name. */
const outfitOf = (name: string, color: string): number => {
  const i = COLORS.indexOf(color);
  return i >= 0 ? i : [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % OUTFITS.length;
};

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
const hitMaterial = hitBoxMaterial;
const headBox = new THREE.SphereGeometry(0.15, 8, 6);
const bodyBox = new THREE.BoxGeometry(0.5, 1.45, 0.42);
const UP = new THREE.Vector3(0, 1, 0);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A shape in one colour, moved into place. */
function part(geo: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g.translate(x, y, z);
}

/** A rounded arm or leg segment from a to b. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, color: string): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, dir.length()), 3, 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return part(g, color, mid.x, mid.y, mid.z);
}

function mesh(parts: THREE.BufferGeometry[]): THREE.Mesh {
  const m = new THREE.Mesh(mergeGeometries(parts), material);
  m.castShadow = true;
  m.userData.ignoreRay = true;
  return m;
}

function nameTag(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = 'bold 30px Bahnschrift, Arial Narrow, sans-serif';
  const w = Math.min(248, g.measureText(name).width + 28);
  g.fillStyle = 'rgba(12,14,18,0.75)';
  g.fillRect((256 - w) / 2, 8, w, 46);
  g.fillStyle = color;
  g.fillRect((256 - w) / 2, 8, 5, 46);
  g.fillStyle = '#f4efe6';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cropped(c, w + 2), depthTest: false, transparent: true, depthWrite: false }));
  s.userData.width = (w + 2) / 256; // the share of the picture the box takes: the sprite is only that wide
  s.scale.set(0.9 * s.userData.width, 0.225, 1);
  s.renderOrder = 10;
  s.userData.ignoreRay = true;
  return s;
}

/** A label's picture, cut to the box in its middle (`w` of 256 px wide): no see-through pixels drawn beside it. */
function cropped(c: HTMLCanvasElement, w: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(w / 256, 1);
  tex.offset.set((256 - w) / 512, 0);
  return tex;
}


/** Feet at y = 0, facing -z (the way the camera looks at yaw 0). */
function buildFigure(name: string, color: string, o: Outfit): Body {
  const pose = new THREE.Group(); // tips over when the player dies

  pose.add(mesh([
    part(new THREE.BoxGeometry(0.34, 0.16, 0.22), o.pants, 0, 0.9, 0),
    part(new THREE.BoxGeometry(0.36, 0.06, 0.235), '#1a1a18', 0, 0.98, 0), // belt
    part(new RoundedBoxGeometry(0.42, 0.5, 0.24, 2, 0.07), o.jacket, 0, 1.24, 0),
    part(new RoundedBoxGeometry(0.44, 0.34, 0.29, 2, 0.05), o.vest, 0, 1.27, 0),
    ...[-0.11, 0, 0.11].map((x) => part(new RoundedBoxGeometry(0.085, 0.12, 0.05, 1, 0.015), o.pouch, x, 1.18, -0.155)),
    part(new RoundedBoxGeometry(0.3, 0.2, 0.06, 1, 0.02), o.pouch, 0, 1.22, 0.16), // back pack
    part(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 10), o.mask, 0, 1.52, 0),
    part(new THREE.CylinderGeometry(0.085, 0.095, 0.07, 12), color, 0, 1.49, 0), // scarf
  ]));

  const head = new THREE.Group();
  head.position.y = 1.55;
  const headParts = [
    part(new THREE.SphereGeometry(0.115, 16, 12).scale(1, 1.1, 1.05), o.mask, 0, 0.11, 0),
    part(new THREE.BoxGeometry(0.16, 0.055, 0.05), SKIN, 0, 0.125, -0.098), // eye slit in the balaclava
  ];
  if (o.glasses) {
    // Tactical goggles: two tinted lenses on a strap, skin showing around them.
    for (const x of [-0.04, 0.04]) headParts.push(part(new RoundedBoxGeometry(0.064, 0.036, 0.03, 1, 0.01), '#33465a', x, 0.127, -0.124));
    headParts.push(part(new THREE.BoxGeometry(0.02, 0.012, 0.02), '#111316', 0, 0.13, -0.126));
    headParts.push(part(new THREE.CylinderGeometry(0.121, 0.121, 0.016, 18, 1, true), '#111316', 0, 0.13, 0));
  }
  if (o.beanie) headParts.push(part(new THREE.SphereGeometry(0.124, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1.06), o.beanie, 0, 0.14, 0));
  head.add(mesh(headParts));
  const hitHead = new THREE.Mesh(headBox, hitMaterial);
  hitHead.position.y = 0.11;
  hitHead.userData = { player: name, part: 'head' };
  head.add(hitHead);
  pose.add(head);

  // Armed: both hands on a pistol in front of the chest; this group follows where they look.
  const aim = new THREE.Group();
  aim.position.y = 1.42;
  const rS = v(0.2, 0, 0), rE = v(0.2, -0.2, -0.17), rH = v(0.05, -0.1, -0.4);
  const lS = v(-0.2, 0, 0), lE = v(-0.19, -0.22, -0.15), lH = v(-0.01, -0.12, -0.39);
  aim.add(mesh([
    part(new THREE.SphereGeometry(0.075, 10, 8), o.jacket, 0.2, 0, 0),
    part(new THREE.SphereGeometry(0.075, 10, 8), o.jacket, -0.2, 0, 0),
    limb(rS, rE, 0.055, o.jacket), limb(rE, rH, 0.047, o.jacket),
    limb(lS, lE, 0.055, o.jacket), limb(lE, lH, 0.047, o.jacket),
    limb(lS.clone().lerp(lE, 0.35), lS.clone().lerp(lE, 0.6), 0.061, color), // armband
    part(new THREE.SphereGeometry(0.045, 10, 8), o.gloves, rH.x, rH.y, rH.z),
    part(new THREE.SphereGeometry(0.045, 10, 8), o.gloves, lH.x, lH.y, lH.z),
    part(new THREE.BoxGeometry(0.035, 0.045, 0.2), GUN, 0.02, -0.07, -0.5),
    part(new THREE.BoxGeometry(0.03, 0.09, 0.04), GUN, 0.02, -0.115, -0.43),
  ]));
  const flash = muzzleFlash(0.2);
  flash.position.set(0.02, -0.07, -0.6);
  aim.add(flash);
  pose.add(aim);

  // Unarmed (Explore mode): arms hang and swing while walking.
  const hang = [-1, 1].map((side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.2, 1.42, 0);
    const elbow = v(side * 0.03, -0.27, 0.02);
    const hand = v(side * 0.04, -0.52, -0.04);
    const parts = [
      part(new THREE.SphereGeometry(0.075, 10, 8), o.jacket),
      limb(v(0, 0, 0), elbow, 0.055, o.jacket),
      limb(elbow, hand, 0.047, o.jacket),
      part(new THREE.SphereGeometry(0.045, 10, 8), o.gloves, hand.x, hand.y, hand.z),
    ];
    if (side < 0) parts.push(limb(v(0, 0, 0).lerp(elbow, 0.35), v(0, 0, 0).lerp(elbow, 0.6), 0.061, color));
    g.add(mesh(parts));
    pose.add(g);
    return g;
  }) as [THREE.Group, THREE.Group];

  const legs = [-1, 1].map((side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.1, 0.92, 0);
    g.add(mesh([
      limb(v(0, 0, 0), v(0, -0.78, 0), 0.075, o.pants),
      part(new RoundedBoxGeometry(0.11, 0.1, 0.04, 1, 0.015), o.pads, 0, -0.42, -0.07), // knee pad
      part(new THREE.BoxGeometry(0.035, 0.13, 0.11), o.pouch, side * 0.08, -0.26, 0), // cargo pocket
      part(new RoundedBoxGeometry(0.13, 0.13, 0.28, 1, 0.03), o.boots, 0, -0.855, -0.04),
    ]));
    pose.add(g);
    return g;
  }) as [THREE.Group, THREE.Group];

  const hitBody = new THREE.Mesh(bodyBox, hitMaterial);
  hitBody.position.y = 0.73;
  hitBody.userData = { player: name, part: 'body' };
  pose.add(hitBody);

  let fall = 0;
  let phase = 0;
  let flashTime = 0;
  return {
    root: pose,
    hits: [hitHead, hitBody],
    flash() {
      flashTime = 0.06;
      flash.fire();
      return flash.getWorldPosition(new THREE.Vector3());
    },
    animate(dt, p) {
      fall = p.alive ? 0 : Math.min(1, fall + dt * 2.6);
      const ease = 1 - (1 - fall) * (1 - fall);
      pose.rotation.x = (ease * Math.PI) / 2; // falls on their back
      pose.position.y = ease * 0.13;
      pose.scale.y += ((p.crouch && p.alive ? 0.72 : 1) - pose.scale.y) * Math.min(1, dt * 12);
      // Walking: legs swing with the speed; arms swing too when no weapon is held.
      const stride = p.flying ? 0 : Math.min(1, p.speed / 1.6);
      phase += (p.speed / (0.65 + 0.15 * p.speed)) * Math.PI * dt;
      const swing = Math.sin(phase) * 0.55 * stride;
      legs[0].rotation.x = p.flying ? 0.3 : swing;
      legs[1].rotation.x = p.flying ? 0.12 : -swing;
      aim.visible = p.armed;
      hang[0].visible = hang[1].visible = !p.armed;
      hang[0].rotation.x = -swing * 0.7;
      hang[1].rotation.x = swing * 0.7;
      const pitch = Math.max(-0.9, Math.min(0.9, p.pitch));
      aim.rotation.x = p.alive ? pitch : 0;
      head.rotation.x = p.alive ? pitch * 0.6 : 0;
      flashTime -= dt;
      flash.visible = flashTime > 0;
    },
  };
}

/**
 * A soft shadow on the ground under each figure, lying away from the sun (world/figureShadows.ts): beyond the sun's
 * real-time shadow maps a figure would otherwise seem to float. Inside them the figure throws its real shadow and only
 * the patch under its feet stays. One draw for all of them; the height in the y scale.
 */
function shadowPatches(n: number): THREE.InstancedMesh {
  return figureShadowMesh(n, 0.32, true);
}

/** A seat on a horse someone rides: the saddle's point and the way the horse faces (+z at 0). */
export interface Seat {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** On a bike (world/bike.ts): where the figure's root goes, its lean (about its own forward) and nose-up pitch, and where its feet and hands go */
  root?: { x: number; y: number; z: number };
  roll?: number;
  pitch?: number;
  bike?: NonNullable<Pose['bike']>;
  /** In a car (world/carPeople.ts, with `root`): the root's turn in the world (the car's, the seat's lean back), the head's nod that undoes the lean (`pitch`), where the feet and hands go, and how many lines up the name goes; `frame`: a helicopter's turn (net/swat.ts) */
  car?: { feet: [THREE.Vector3, THREE.Vector3]; hands: [THREE.Vector3, THREE.Vector3]; head: number; knees: number; frame?: THREE.Quaternion; bars?: [Bar, Bar]; lap?: boolean };
  quat?: THREE.Quaternion;
  tagUp?: number;
  /** On a horse (world/horses.ts): the stirrups, the gait and how the saddle moves, for the rider's seat (net/swat.ts) */
  horse?: RiderFeel;
}
const _tagQ = new THREE.Quaternion();
const _foot = new THREE.Vector3();
const newest = [0, 0, 0, 0, 0, 0], going = [0, 0]; // what is known of one a moment ahead of where they are drawn
const _stood = new THREE.Vector3();
const noticeMe = new THREE.Vector3(); // NOTICE: your eyes, for a figure close by to look at

let glintMap: THREE.CanvasTexture | null = null;
let glintMat: THREE.SpriteMaterial | null = null;
/** A scope's glint, drawn in code: a soft white core with a thin four-pointed flare. */
function glintTexture(): THREE.CanvasTexture {
  if (glintMap) return glintMap;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const core = g.createRadialGradient(32, 32, 0, 32, 32, 14);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.4, 'rgba(220,235,255,0.55)');
  core.addColorStop(1, 'rgba(200,225,255,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, 64, 64);
  for (const [w, h] of [[60, 2], [2, 60]]) {
    const flare = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    flare.addColorStop(0, 'rgba(255,255,255,0.9)');
    flare.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = flare;
    g.fillRect(32 - w / 2, 32 - h / 2, w, h);
  }
  glintMap = new THREE.CanvasTexture(c);
  return glintMap;
}

interface Avatar {
  body: Body;
  color: string;
  root: THREE.Group;
  tag: THREE.Sprite;
  /** Their states from the ticks, drawn a little behind (see track.ts) */
  track: Track<PlayerSample>;
  /** The newest state: whether they can be hit, whether they are in a car */
  latest: PlayerSample | null;
  /** Shown falling at once when killed, before their states say so */
  killed: boolean;
  /** Respawned or through a portal: hidden until a state from their new place (its teleport counter then) comes, or a moment has passed */
  hiddenWarp: number | null;
  hiddenAt: number;
  /** When their reload began (ms, performance.now; -1: none): its progress for the figure (swat.ts RELOAD) */
  reloadAt: number;
  /** The most their feet have been over the ground since they left it (m); 0 on it */
  high: number;
  /** The highest their feet were on this way through the air: how far they came down (roofs: the ground under them comes and goes) */
  top: number;
  /** When they last crouched (ms, performance.now) and whether they do; in a landing roll: how far through it (0 to 1) and which way (net/landRoll.ts) */
  duckAt: number;
  ducked: boolean;
  roll: { k: number; yaw: number } | null;
  /** The gun last seen in their hands ('' none yet) */
  held: string;
  /** No player: somebody of the café (`guest`). No name over their head, on no list */
  guest?: boolean;
  /** Out of sight (inside a home this page has no right to, the server says): not drawn, not hit, until a state comes */
  away?: boolean;
  /** Their part in a party game, its ring and its word (see Role) */
  role: Role | null;
  marks: THREE.Object3D[];
  /** The glint of their sniper scope when it points at you (made when first needed) */
  glint?: THREE.Sprite;
  speed: number;
  forward: number;
  /** Tipped with a swing's ropes, and upright again off it */
  ropes: RopeTip;
  side: number;
  steps: number;
  /** Where their states put them last frame (the figure may stand a little aside, see `push`) */
  x: number;
  y: number;
  z: number;
  vy: number;
  /** How far the figure stands aside so it isn't inside another one (m; only drawn, never sent) */
  push: THREE.Vector2;
  want: THREE.Vector2;
  /** Where they look, as drawn this frame, and whether they crouch or sit in a car (for a camera that follows them, src/ui/watchView.ts) */
  look?: { yaw: number; pitch: number; crouch: boolean; car: boolean; alive: boolean };
  /** Turning onto a swing, a slide or a ladder, and off it again (footView.ts) */
  onto: Onto;
  /** Turning round with their body, as a person does */
  asBody: AsBody;
  /**
   * Getting on or off a horse: how far into the saddle (0 on the ground .. 1 seated), where they stood before getting on,
   * and the last saddle (its place, way and stirrups) for the way down.
   */
  ride?: Mounting;
  /** Onto a horse in the middle of a step: from that stance into the rider's (world/standIn.ts) */
  takes?: TakeOver;
  /** Getting into a car's seat or out of it (world/carBoard.ts): how far in, the seat as last drawn, where they stood, the seat to draw */
  board?: { w: number; seat: CarSeat; from: THREE.Vector3; out: CarSeat };
  /** Getting on a bike or off it (world/bikeBoard.ts), and while they ride */
  saddling?: Saddling;
  /** Where they last stood on their feet (not seated): where a step into a car starts */
  stood?: THREE.Vector3;
  stoodYaw?: number;
}

const ANGLES = [false, false, false, true, true, true] as const; // x, y, z, yaw, pitch, the way the figure faces
const JUMP = 60; // m between two states: a teleport (the admin's turbo covers 12 m in one)
const EDGE = [[0, 0], [0.015, 0], [-0.015, 0], [0, 0.015], [0, -0.015]] as const; // m: where the ground is looked at for a place told to the centimetre
const STAIR = 0.6; // m: the most a figure is over the ground on its way from one stair to the next (player.ts STEP_UP is 0.5)

export class Avatars {
  /** Names above players: the admin can turn them off (they show through walls). */
  showNames = true;
  /**
   * Each frame for each figure after it is posed: whether they are in a drop, whether its canopy is out, and how
   * high over the ground (world/parachutes.ts draws it and poses the figure in its harness).
   */
  /**
   * How far the view is zoomed in: the tangent of half its angle against that of the view not zoomed (1; a sniper's
   * scope about 0,2). A figure gets the detail of the distance it looks to be at: its distance times this. Without it a
   * player 80 m off, seen through a scope as if at 17 m, was the lighter mesh posed every fourth frame, its feet not held.
   */
  zoom = 1;
  onFigure: (name: string, root: THREE.Group, body: Body, colour: string, chute: boolean, open: boolean, air: number, dt: number, gaze: number) => void = () => {};
  /** Whether they still wear a parachute's harness (world/parachutes.ts): their own pack stays off and their gun put away as long */
  harnessed: (name: string) => boolean = () => false;
  readonly group = new THREE.Group();
  /** A footstep of another player at their feet (speed in m/s) */
  onStep: (name: string, at: THREE.Vector3, speed: number, root: THREE.Object3D) => void = () => {};
  /** One jumps (`speed` 0) or comes down at `speed` m/s, close by (bodySound.ts) */
  onAir: (at: THREE.Vector3, speed: number, rolled: boolean) => void = () => {};
  /** One begins to reload, or takes up another gun (weapon.ts remoteHands) */
  onHands: (at: THREE.Vector3, what: 'reload' | 'take', w: WeaponId) => void = () => {};
  /** The height of the ground under a point (m), looking down from `y`: for jumps, falls and the shadow patch. */
  groundAt: ((x: number, z: number, y: number) => number) | null = null;
  /** Whether someone with their feet at (x, y, z) is out of their depth in a pond or ditch (main.ts): they swim */
  swimAt: ((x: number, z: number, y: number) => boolean) | null = null;
  /** How deep the water is over feet at (x, y, z), 0 on dry land (main.ts) */
  wadeAt: ((x: number, z: number, y: number) => number) | null = null;
  /** Whether someone with their feet at (x, y, z) is on the play tower's ladder, and how (main.ts, world/playground.ts onLadder) */
  ladderAt: ((x: number, z: number, y: number) => LadderHold | null) | null = null;
  /** Whether someone with their feet at (x, y, z) is going down the play tower's slide (main.ts, world/playground.ts onSlide) */
  slideAt: ((x: number, z: number, y: number) => { slope: number; yaw: number; swing?: OnSwing } | null) | null = null;
  /** On a trampoline, a swing or a bench (toys/toys.ts), each frame: how they sit, if they do; and how far they are turned over in the air (rad). */
  toy: { other(name: string, x: number, z: number, y: number, yaw: number, crouch: boolean, ahead: number, dt: number): { slope: number; yaw: number; swing?: OnSwing; bench?: OnBench } | null; flipOf(name: string): number; play: { readonly busy: boolean; other(name: string, x: number, z: number, y: number, yaw: number, dt: number): AtPlay | null }; treats: { other(name: string, held: number, dt: number): Holding | null } } | null = null;
  /** On a ladder or a rope over the roofs (roofs/roofs.ts), each frame, from their place alone. */
  ways: { onLadder(x: number, z: number, y: number): LadderHold | null; other(name: string, x: number, z: number, y: number, yaw: number, dt: number): AtPlay | null } | null = null;
  /** The saddle of the horse a player rides (drawn this frame), or null on foot. */
  seatOf: ((name: string) => Seat | null) | null = null;
  /** A player watched through their own eyes (src/ui/watchView.ts): their figure isn't drawn, as yours isn't. */
  hidden: string | null = null;
  /** Whose name tag is not drawn: the rider you sit right behind (world/horseCall.ts), whose tag would fill your view */
  tagless: string | null = null;
  /** Whose name shows only while you see them (an opponent in a game of two teams), and what looks at that (net/nameSight.ts, main.ts). */
  nameSight: { foe: (name: string) => boolean; sight: NameSight } | null = null;
  private avatars = new Map<string, Avatar>();

  /**
   * The nearest other player's figure shown within `radius` m of (x, z) that `ok` lets through, at eye height: someone
   * your figure looks at now and then (main.ts, net/swat.ts NOTICE).
   */
  nearestEyes(x: number, z: number, radius: number, ok: (px: number, pz: number) => boolean, out: THREE.Vector3): THREE.Vector3 | null {
    let best = radius;
    let found: Avatar | null = null;
    for (const a of this.avatars.values()) {
      if (!a.root.visible || a.away || a.killed) continue;
      const p = a.root.position;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best && ok(p.x, p.z)) (best = d), (found = a);
    }
    return found ? out.set(found.root.position.x, found.root.position.y + (found.look?.crouch ? 1.05 : 1.6), found.root.position.z) : null;
  }
  /**
   * Figures to make again at the next tick, with their colour: a team game's start changes a player's side
   * (setTeams) and their colour (recolor) in two messages, and each would make the figure (a skeleton, every
   * gun) once more. Gathered here, it is made once.
   */
  private remakes = new Map<string, string>();
  /** The players' own looks (setLook), by name */
  private looks = new Map<string, Look>();
  /** Every figure's hit boxes with the figure's root, made again only when a figure comes, goes or is made again (hitBoxes) */
  private boxes: { box: THREE.Object3D; root: THREE.Object3D; body: THREE.Object3D }[] | null = null;
  /** Whether a state has them standing on the ground (their feet within 3 cm of it): looked up once a state, when asked */
  private stood = new WeakMap<PlayerSample, boolean>();
  private teams: Record<string, string> = {};
  private pose = [0, 0, 0, 0, 0, 0];
  private shadows = shadowPatches(16);
  private m = new THREE.Matrix4();

  /**
   * More figures than shadow patches (a LAN night past 16, no ceiling on the players: server/game.mjs): twice as many
   * as needed so far. The renderer lets go of the old buffer and its binding first (WebGLObjects' dispose of an
   * instanced mesh), then takes the new one on the next draw; still one draw for all.
   */
  private growShadows(): void {
    const old = this.shadows.instanceMatrix;
    let n = old.count;
    while (n < this.avatars.size) n *= 2;
    this.shadows.dispatchEvent({ type: 'dispose' });
    this.shadows.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16).setUsage(old.usage);
  }

  constructor() {
    this.group.add(this.shadows);
    // Players who joined before the character and gun models finished loading get them now.
    void Promise.all([swatReady, gunsReady]).then(() => {
      for (const [name, a] of this.avatars) this.remakes.set(name, this.remakes.get(name) ?? a.color);
    });
    // Officers drawn before the police model was in: the patrol officer now.
    officersIn.push(() => {
      for (const [name, a] of this.avatars) if (isOfficerName(name)) this.remakes.set(name, this.remakes.get(name) ?? a.color);
    });
    // Another language: the parts' words again.
    onLang(() => {
      for (const [name, a] of this.avatars) {
        const role = a.role;
        this.setRole(name, null);
        this.setRole(name, role);
      }
    });
  }

  /** A player's part in a party game (null: none): its ring and word on their figure. */
  setRole(name: string, role: Role | null): void {
    const a = this.avatars.get(name);
    if (!a || a.role === role) return;
    this.unmark(a);
    a.role = role;
    if (!role) return;
    const ring = new THREE.Mesh(ringGeo, ringMat[role]);
    ring.position.y = 0.04;
    ring.renderOrder = 2;
    const label = new THREE.Sprite(roleLabel(role).clone()); // its own: it fades by itself
    label.position.y = 2.32;
    label.scale.set(0.8 * label.material.userData.width, 0.2, 1);
    for (const m of [ring, label]) {
      m.userData.ignoreRay = true;
      a.root.add(m);
    }
    a.marks = [ring, label];
  }

  /** Their part in a party game off again: the ring and the label's picture are shared, the label's material is theirs. */
  private unmark(a: Avatar): void {
    for (const m of a.marks) m.removeFromParent();
    (a.marks[1] as THREE.Sprite | undefined)?.material.dispose();
    a.marks = [];
  }

  /** What floats over their head (the name, their part) goes as the camera comes near (net/seeThrough.ts); `named`: how much of the name shows besides. */
  private fade(a: Avatar, share: number, named: number): void {
    for (const s of [a.tag, a.marks[1] as THREE.Sprite | undefined]) {
      if (!s) continue;
      const k = s === a.tag ? share * named : share;
      s.material.opacity = k;
      s.material.visible = k > 0.02;
    }
  }

  /** The game is a walk, not a fight (Explore): a player whose outfit goes by the game wears everyday clothes (main.ts). */
  private casual = false;
  setCasual(on: boolean): void {
    if (this.casual === on) return;
    this.casual = on;
    this.redress();
  }

  /** The figures made again that could look different now: everyone's but the officers' and the teams'. */
  private redress(): void {
    for (const [name, a] of this.avatars) if (!isOfficerName(name) && !this.teams[name]) this.remakes.set(name, this.remakes.get(name) ?? a.color);
  }

  /** Whether a player in `look` (null: none chosen) wears everyday clothes now. */
  private inEveryday(look: Look | null | undefined): boolean {
    return everydayLook(look ?? FIRST, this.casual);
  }

  /** Counts up when a body's everyday clothes are in: your own figure is made again then (dressOf). */
  private dressed = 0;
  private clothes: (Clothes | null)[] = [];
  private fetching: (Promise<void> | undefined)[] = [];
  private readonly models: THREE.Object3D[] = [];
  /** Who is no player (guest): whether what they wear is in */
  private readonly dressing = new Map<string, boolean>();
  /** Body `i`'s everyday clothes, or null on Low and until they are in (then the figures are made again in them). */
  private clothesOf(i: number): Clothes | null {
    const renderer = figureRenderer();
    const rest = restSkeleton(i);
    if (figuresPlain() || !renderer || !rest) return null;
    if (this.fetching[i]) return this.clothes[i] ?? null;
    this.fetching[i] = import('./everyday').then(async (m) => {
      const of = await m.loadEveryday(i, renderer, rest);
      if (!of) return;
      for (const g of [of.near, of.mid]) asFloats(g); // no version of the shader made in the frame that shows the first (world/drawAhead.ts)
      const got: Clothes = { of, cloth: m.everydayCloth };
      // Its shader made beside the page's work, before the first is seen.
      const first = buildSwat('', '#ffffff', SUITS[0], hitMaterial, headBox, bodyBox, null, undefined, i, undefined, got);
      const shade = shadowOf(first.root.getObjectByName('EverydayFigure') as THREE.SkinnedMesh);
      await Promise.all([officerShaders.compile?.(first.root), officerShaders.shadows?.(shade)]);
      // Kept for good: a shader goes when the last thing that wears it does, and the next figure had it built again in the
      // middle of play (0.5 s, and 0.3 s for its shadow: tools/dev/late_shaders.mjs, 26 Dec 2026).
      this.models.push(first.root, shade);
      this.clothes[i] = got;
      this.dressed++;
      this.redress();
    }).catch((e) => console.warn('everyday clothes not loaded', e));
    return null;
  }

  /** What your own figure wears besides its look's code: made again when this changes (world/footCam.ts). */
  dressOf(name: string): string {
    return `${this.lookOf(name)}${this.inEveryday(this.looks.get(name)) && !this.teams[name] ? 'everyday' : 'gear'}${this.dressed}`;
  }

  /** Your own body and clothes in, before play begins (main.ts): a parachute holds on to the figure it starts with. */
  async wearing(name: string): Promise<void> {
    if (!(await swatReady)) return;
    const look = this.looks.get(name);
    const body = (await bodyReady(look?.body ?? 0)) ? look?.body ?? 0 : 0;
    if (!this.inEveryday(look)) return;
    this.clothesOf(body);
    await this.fetching[body];
  }

  /** A player's figure in their colour and outfit, as everyone draws it; in a team game in their team's look (TEAM_LOOKS). */
  figure(name: string, color: string): Body {
    if (isOfficerName(name)) return officerFigure(name);
    const k = outfitOf(name, color);
    const team = this.teams[name] ? teamLook(color) : null;
    const look = this.looks.get(name);
    const suit = team?.suit ?? (look ? SUITS[look.suit] : SWAT_OUTFITS[k]);
    const body = look?.body ?? 0;
    // Their body's model not in yet: fetched, and the figure made again in it then.
    if (body && !hasBody(body)) void bodyReady(body).then((ok) => {
      const a = this.avatars.get(name);
      if (ok && a) this.remakes.set(name, this.remakes.get(name) ?? a.color);
    });
    return hasSwat() ? buildSwat(name, color, suit, hitMaterial, headBox, bodyBox, team, look ? SKINS[look.skin] : undefined, body, look ? HAIRS[look.hair] : undefined, !team && this.inEveryday(look) ? this.clothesOf(hasBody(body) ? body : 0) : null) : buildFigure(name, color, OUTFITS[k]);
  }

  /** The suit's colour of a player's figure: your sleeves in first person (weapon.ts). */
  suit(name: string, color: string): string {
    const look = this.looks.get(name);
    return this.teams[name] ? teamLook(color).suit.main : look ? SUITS[look.suit].main : SWAT_OUTFITS[outfitOf(name, color)].main;
  }

  /**
   * A player's own look (shared/look.mjs code from the server's roster or its `look` message, or your own from the
   * character screen; null: none chosen). Their figure is made again in it; anything parseLook doesn't read is none.
   */
  setLook(name: string, code: string | null | undefined): void {
    const look = parseLook(code);
    const was = this.looks.get(name);
    if (look && was && lookCode(look) === lookCode(was)) return;
    if (!look && !was) return;
    if (look) {
      if (!this.looks.has(name) && this.looks.size >= 400) this.looks.delete(this.looks.keys().next().value!); // the oldest: a long evening's comings and goings
      this.looks.set(name, look);
    }
    else this.looks.delete(name);
    const a = this.avatars.get(name);
    if (a) this.remakes.set(name, this.remakes.get(name) ?? a.color);
  }

  /** A player's look as its code, or '' (none): what your own figure is made from (world/footCam.ts). */
  lookOf(name: string): string {
    const l = this.looks.get(name);
    return l ? lookCode(l) : '';
  }

  /**
   * Who plays on a team in the team game being played (its view's `teams`; none outside one): their figures in their
   * team's look, everyone else's in their own. A figure whose side of that changed is made again.
   */
  setTeams(teams: Record<string, string> | undefined): void {
    const before = this.teams;
    this.teams = teams ?? {};
    for (const [name, a] of this.avatars) if (!before[name] !== !this.teams[name]) this.remakes.set(name, this.remakes.get(name) ?? a.color);
  }

  add(name: string, color: string): void {
    if (this.avatars.has(name)) return;
    const body = this.figure(name, color);
    const root = new THREE.Group();
    quick(root);
    root.userData.figure = true; // paintball's paint sticks on the body inside the hit boxes (weapon.ts)
    const tag = nameTag(playerName(name), color); // a guard's in the page's language (src/i18n.ts)
    tag.position.y = 2.0;
    root.add(body.root, tag);
    root.visible = false;
    for (const h of body.hits) h.visible = false; // until their first position arrives
    this.group.add(root);
    this.boxes = null;
    this.avatars.set(name, {
      body, color, root, tag, track: new Track<PlayerSample>(ANGLES, JUMP), onto: new Onto(), asBody: new AsBody(), latest: null, killed: false, hiddenWarp: null, hiddenAt: 0, reloadAt: -1, high: 0, top: 0, duckAt: -Infinity, ducked: false, roll: null, held: '',
      role: null, marks: [], ropes: new RopeTip(), speed: 0, forward: 0, side: 0, steps: 0, x: NaN, y: 0, z: 0, vy: 0, push: new THREE.Vector2(), want: new THREE.Vector2(),
    });
  }

  /**
   * Somebody who is no player, drawn as one: where and how `at` has them each frame (toys/regular.ts); null: gone. `name`:
   * one no player can have. Nobody hits them, and they are in none of the lists here.
   */
  guest(name: string, look: string, at: Guest | null): void {
    if (!at) return this.remove(name);
    if (this.avatars.has(name)) return;
    // Not before what they wear is in, with its shaders made: nobody changes clothes before your eyes.
    const dressed = this.dressing.get(name);
    if (dressed === undefined) {
      this.setLook(name, look);
      this.dressing.set(name, false);
      void this.wearing(name).finally(() => this.dressing.set(name, true));
    }
    if (!dressed) return;
    this.setLook(name, look);
    this.add(name, '#c9b48a');
    const a = this.avatars.get(name)!;
    Object.assign(a, { guest: true, track: new GuestTrack(name, at, ANGLES, JUMP) });
    this.spare(a);
  }

  /** A guest is never a target: shots go past them. */
  private spare(a: Avatar): void {
    for (const box of a.body.hits) Object.assign(box.userData, { player: undefined, ignoreRay: true });
  }

  /** A new figure for a player (their colour changed, or the models came in), keeping where they are. */
  private rebuild(name: string, a: Avatar, color: string): void {
    this.remove(name);
    this.add(name, color);
    const b = this.avatars.get(name)!;
    // All that is known of them goes along, but what belongs to the old figure. (Named one by one, `away` was forgotten: the
    // server says so once, and who had gone into a locked home stood outside it again, to be seen and hit.)
    const { body, color: was, root, tag, role, marks, glint, ...theirs } = a;
    Object.assign(b, theirs);
    b.body.goesOn?.(body);
    b.root.visible = a.root.visible;
    if (b.guest) this.spare(b);
    this.setRole(name, a.role);
  }

  /** A player's colour changed (a team's in the teams game): the outfit that goes with it. */
  recolor(name: string, color: string): void {
    const a = this.avatars.get(name);
    if (a && (this.remakes.has(name) || a.color !== color)) this.remakes.set(name, color);
  }

  /**
   * The hit boxes of the figures drawn now, added to `out`: for another player's paint shot (world/paintOn.ts), from a
   * kept list instead of a walk through every figure's whole model on each shot.
   */
  hitBoxes(out: THREE.Object3D[]): void {
    if (!this.group.visible) return;
    this.boxes ??= [...this.avatars.values()].filter((a) => !a.guest).flatMap((a) => a.body.hits.map((box) => ({ box, root: a.root, body: a.body.root })));
    for (const { box, root, body } of this.boxes) if (root.visible && body.visible && box.visible) out.push(box);
  }

  /** The figures marked to be made again (remakes), each once. */
  private remake(): void {
    if (!this.remakes.size) return;
    const list = [...this.remakes];
    this.remakes.clear();
    for (const [name, color] of list) {
      const a = this.avatars.get(name);
      if (a) this.rebuild(name, a, color);
    }
  }

  remove(name: string): void {
    const a = this.avatars.get(name);
    if (!a) return;
    this.remakes.delete(name);
    this.boxes = null;
    this.unmark(a);
    a.root.removeFromParent();
    a.body.dispose?.();
    // The name tag's own canvas texture and material (nameTag makes one per player): freed with it, or every
    // leave, team colour and reconnect left one more on the graphics chip.
    const tagMat = a.tag.material as THREE.SpriteMaterial;
    tagMat.map?.dispose();
    tagMat.dispose();
    // Block figures own their geometry; rigged ones share the model's.
    if (!a.body.shared) {
      a.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry !== headBox && o.geometry !== bodyBox && !o.geometry.userData.shared) o.geometry.dispose();
      });
    }
    this.avatars.delete(name);
  }

  clear(): void {
    this.remakes.clear();
    for (const name of [...this.avatars.keys()]) this.remove(name);
  }

  /** States from a tick taken at the server's time `st` (each `age` ms before it). */
  receive(states: PlayerSample[], st: number, self: string): void {
    const now = performance.now();
    for (const s of states) {
      if (s.name === self) continue;
      const a = this.avatars.get(s.name);
      if (!a) continue;
      // The server moved them (respawn, portal), or they come back in sight: jump there instead of sliding across the map.
      const warped = (!!a.latest && s.warp !== a.latest.warp) || !!a.away;
      if (a.away) a.body.afresh?.(); // not posed meanwhile: a throw as they went in isn't finished as they come out
      a.away = false;
      a.track.push(st - s.age, [s.x, s.y, s.z, s.yaw, s.pitch, s.fy ?? s.yaw], s, warped);
      // Back in the game; and from here on they face as they are told: come out of a home in the middle of a turn they spun round like a top.
      if (warped) (a.killed = false), (a.asBody = new AsBody()), (a.body.turns = null);
      if (a.hiddenWarp !== null && (s.warp !== a.hiddenWarp || now - a.hiddenAt > 1500)) a.hiddenWarp = null;
      a.latest = s;
    }
  }

  /**
   * Players gone out of sight (the server's tick says so: they went into a home this page may not see into): their
   * figures, name tags and shadows go at once, until a state of theirs comes again.
   */
  outOfSight(names: string[]): void {
    for (const name of names) {
      const a = this.avatars.get(name);
      if (!a) continue;
      a.away = true;
      a.root.visible = false;
    }
  }

  /** Show a player dying right away (their next states confirm it); `by`: where from, so which way they fall. */
  kill(name: string, by?: Blow): void {
    const a = this.avatars.get(name);
    if (a) a.killed = true;
    if (by) a?.body.fell?.(by);
  }

  /** Helped up where they lay (Zombies): they get up there (their states say so too). */
  revive(name: string): void {
    const a = this.avatars.get(name);
    if (a) a.killed = false;
  }

  /** A player respawned or went through a portal: hide them until a state from their new place arrives. */
  respawn(name: string): void {
    const a = this.avatars.get(name);
    if (!a) return;
    a.hiddenWarp = a.latest?.warp ?? -1;
    a.hiddenAt = performance.now();
    a.root.visible = false;
  }

  /** Muzzle flash when another player fires; returns where the muzzle is (for its smoke). */
  flash(name: string): THREE.Vector3 | null {
    const a = this.avatars.get(name);
    return a?.root.visible ? a.body.flash() : null;
  }

  /** A player was hit by one of your shots: they flinch. */
  flinch(name: string, by?: Blow): void {
    this.avatars.get(name)?.body.flinch?.(by);
  }

  /** Where the hand is that `name` throws with; false when they are not in the picture. */
  handAt(name: string, out: THREE.Vector3): boolean {
    const root = this.avatars.get(name)?.root;
    return !!root?.visible && throwingHand(root, out);
  }

  /** A player threw a grenade: their figure throws (net/swat.ts THROW). */
  threw(name: string): void {
    this.avatars.get(name)?.body.throwNade?.();
  }

  /** A player kicked a football, `hard` 0 to 1: their figure kicks (net/kickPose.ts). */
  kickedBall(name: string, hard: number): void {
    this.avatars.get(name)?.body.kickBall?.(hard);
  }

  /** Can this player be shot right now (fighting, alive, not just respawned, not in the car)? */
  canBeHit(name: string): boolean {
    const a = this.avatars.get(name);
    const s = a?.latest;
    return !!s && s.armed && s.alive && !a.killed && !s.safe && !s.d && !a.away; // a bike's rider is hit as on foot (server/carHits.mjs)
  }

  /** The players on their own feet within `r` m of `at`, each the same object from frame to frame: where they tread (world/treaders.ts). */
  treading(at: { x: number; z: number }, r: number, by: (who: object, x: number, y: number, z: number) => void): void {
    for (const a of this.avatars.values()) {
      const p = a.root.position, s = a.latest;
      if (a.root.visible && s && !s.d && s.alive && !s.flying && !s.chute && Math.abs(p.x - at.x) < r && Math.abs(p.z - at.z) < r) by(a, p.x, p.y, p.z);
    }
  }

  /** Players on foot, for the car to stop against. */
  obstacles(): { x: number; z: number; r: number }[] {
    return [...this.avatars.values()].filter((a) => a.root.visible && a.latest && !a.latest.d && a.latest.alive).map((a) => ({ x: a.root.position.x, z: a.root.position.z, r: 0.3 }));
  }

  /** Each of them on foot as drawn now, their feet at y: what they walk into (world/looseMovers.ts). Not in a car, on a bike, a horse or in the air. */
  eachOnFoot(fn: (name: string, x: number, y: number, z: number) => void): void {
    for (const [name, a] of this.avatars) {
      const t = a.latest;
      const p = a.root.position;
      if (!t || !a.root.visible || a.killed || !t.alive || t.d || t.bike || t.flying || t.chute || p.y - a.y > 0.3) continue;
      fn(name, p.x, p.y, p.z);
    }
  }

  /**
   * Every frame: each figure where its states put it at the drawing time (see track.ts), animated.
   * `eye`: the camera, for how much detail each figure gets and how big its name is drawn;
   * `me`: where you stand on foot, so a figure you walk into steps aside rather than wrap round you, and the way you
   * look: one who starts on your very spot stands beside you.
   */
  tick(dt: number, eye?: THREE.Vector3, me?: { x: number; z: number; yaw: number } | null): void {
    const zoom = Math.min(1, Math.max(0.05, this.zoom));
    this.remake();
    const now = performance.now();
    const p = this.pose;
    const k = 1 - Math.exp(-dt * 10);
    const walkers: Avatar[] = [];
    let patches = 0;
    if (this.avatars.size > this.shadows.instanceMatrix.count) this.growShadows();
    for (const [name, a] of this.avatars) {
      if (a.away || !a.track.at(netClock.time, p) || !a.track.shown) continue;
      const t = a.track.shown;
      const [x, y, z, look, lookPitch, face] = p;
      // Filmed from behind and walking their own way (`fy`), their figure faces that way, not where they look (as on their own screen).
      const own = t.fy !== null && t.fy !== undefined && !t.chute;
      const ladder = this.ladderAt?.(x, z, y) ?? (t.d ? null : this.ways?.onLadder(x, z, y)) ?? null; // on the play tower's ladder or one to a roof: facing it
      const slide = ladder ? null : this.slideAt?.(x, z, y) ?? this.toy?.other(name, x, z, y, own ? face : look, !!t.c, a.forward, dt) ?? null; // going down its slide: facing down it; or on a swing
      const rope = ladder || slide || t.d || t.flying || t.chute || !t.alive ? null : this.ways?.other(name, x, z, y, look, dt) ?? null; // on a rope between two roofs: facing along it
      const place = ladder ?? slide ?? rope;
      const alive = t.alive && !a.killed, fell = !alive && a.look; // (fallen, they lie the way they faced: their page says no more which way that is, and one who ran towards their own camera spun half round as they fell)
      const yaw = fell ? fell.yaw : a.asBody.turn(a.onto.turn(place ? place.yaw : own ? face : look, !!place, (a.look?.yaw ?? NaN) - a.asBody.off, dt), own && !place ? a.body.turns ?? null : null, dt);
      const pitch = fell ? fell.pitch : own || rope ? 0 : lookPitch;
      if (a.hiddenWarp === null) a.root.visible = true;
      // Velocity, and how much of it is forwards and sideways (for walk, strafe and run-back animations),
      // from where their states put them (a teleport or the first state isn't a run).
      const jumped = Number.isNaN(a.x) || Math.hypot(x - a.x, z - a.z) > 3;
      const vx = jumped ? 0 : (x - a.x) / Math.max(dt, 1e-3);
      const vz = jumped ? 0 : (z - a.z) / Math.max(dt, 1e-3);
      const vy = jumped ? 0 : (y - a.y) / Math.max(dt, 1e-3);
      a.x = x;
      a.y = y;
      a.z = z;
      a.speed += (Math.min(Math.hypot(vx, vz), 8) - a.speed) * k;
      a.forward += (-vx * Math.sin(yaw) - vz * Math.cos(yaw) - a.forward) * k;
      a.side += (vx * Math.cos(yaw) - vz * Math.sin(yaw) - a.side) * k;
      a.vy += (Math.max(-20, Math.min(20, vy)) - a.vy) * Math.min(1, k * 2);
      a.look = { yaw, pitch, crouch: !!t.c, car: !!t.d, alive };
      const far = eye ? Math.hypot(x - eye.x, y - eye.y, z - eye.z) : 0;
      const seen = far * zoom; // how far off they look to be: what their figure's detail goes by
      // The ground under them: for jumps and falls, and for their shadow patch (only near enough to see).
      const ground = this.groundAt && !t.d && seen < 80 ? this.groundAt(x, z, y) : y;
      // On a horse: in its saddle as it is drawn (it bounces and rocks), facing its way.
      const theirs = alive && this.seatOf ? this.seatOf(name) : null;
      const seat = this.boardBike(a, theirs, alive, dt, jumped, yaw, _stood.set(x + a.push.x, y, z + a.push.y)) ?? this.boardCar(a, theirs, alive, dt, jumped, _stood); // on a bike or in a car's seat, or on the way there or back
      const saddle = this.mounting(a, seat, alive, dt, jumped, yaw, _foot.set(x + a.push.x, y, z + a.push.y)); // on or off a horse
      if (seat?.root) a.root.position.set(seat.root.x, seat.root.y, seat.root.z); // on a bike: leaning with it
      else if (saddle) a.root.position.copy(saddle.at);
      else if (seat) a.root.position.set(seat.x, seat.y - SEAT_HIP, seat.z);
      else a.root.position.set(x + a.push.x, y, z + a.push.y);
      // On a bike the figure faces the bike's way and leans with it, hands on the bars (no gun).
      const cycling = seat?.bike ?? null;
      a.root.rotation.set(cycling ? seat!.pitch ?? 0 : 0, cycling ? seat!.yaw + Math.PI : yaw, cycling ? seat!.roll ?? 0 : 0, 'YXZ');
      if (seat?.quat) a.root.quaternion.copy(seat.quat); // in a car: with it, leaning back in the seat
      const sitting = seat?.car ?? null;
      const cuffed = alive && !seat && handsUp(name); // taken in by an officer: hands up, no gun (net/handsUp.ts)
      // Reloading: the page says only that it is, so the way through it is counted from when it began, at about the
      // weapon's own pace (a magazine with rounds left comes out a little quicker: weapon.ts reload).
      if (t.rl && t.armed && alive) {
        if (a.reloadAt < 0) {
          a.reloadAt = performance.now();
          this.onHands(a.root.position, 'reload', t.w as WeaponId);
        }
      } else a.reloadAt = -1;
      if (t.armed && alive && !seat && t.w !== a.held) {
        if (a.held) this.onHands(a.root.position, 'take', t.w as WeaponId);
        a.held = t.w;
      }
      const reloadFor = (SPECS[t.w as WeaponId]?.reload ?? 2) * 0.9 * 1000;
      const reload = a.reloadAt >= 0 ? Math.min(0.97, (performance.now() - a.reloadAt) / reloadFor) : null;
      // Over the ground between two states that both have them standing on it: on a stair, not in a jump or a fall.
      // (Taken for in the air, a frame at a stair, their figure let its feet go: sprinting on one its legs jerked. A centimetre
      // over the next tread counts as well: at 144 pictures a second their hips jerked at every step.)
      const up = Math.max(0, y - ground);
      const stair = up > 0 && up <= STAIR && this.stands(a.track.from) && this.stands(a.track.to);
      const flip = !seat && !saddle ? this.toy?.flipOf(name) ?? 0 : 0;
      if (t.c && !a.ducked) a.duckAt = now;
      a.ducked = !!t.c;
      // Off the ground and down on it again, heard close by: how hard from how high they were.
      const high = alive && seen < 60 && !seat && !saddle && !slide && !ladder && !stair && !t.flying && !t.chute ? up : 0;
      if (high > 0.06) {
        if (!a.high && a.vy > 1 && seen < 25) this.onAir(a.root.position, 0, false);
        a.top = a.high ? Math.max(a.top, y) : y;
        a.high = Math.max(a.high, high);
      } else if (high < 0.03) {
        if (a.high > 0.25 && a.top - y > 0.1) {
          // Crouched just before the ground: over their shoulder and up, as their own page has it (their crouch is ahead of where they are drawn).
          const rolled = a.top - y > ROLL.from && now - a.duckAt < ROLL.late + 200;
          if (rolled) a.roll = { k: 0, yaw: a.speed > 0.5 ? Math.atan2(-vx, -vz) : yaw };
          if (seen < 25) this.onAir(a.root.position, Math.min(15.5, Math.sqrt(2 * 9.81 * (a.top - y))), rolled); // no faster than anyone falls (shared/falls.mjs)
        }
        a.high = 0;
      }
      if (a.roll && (!alive || seat || saddle || (a.roll.k += dt / ROLL_TIME) >= 1)) a.roll = null;
      const roll = a.roll;
      const play = alive && !seat && !saddle && !slide ? rope ?? this.toy?.play.other(name, x, z, y, look, dt) ?? null : null; // at a game with a place of its own: the darts, the pool table (aimed the way they look)
      const hold = alive && !seat && !saddle && !play && !ladder && !t.flying && !cuffed ? this.toy?.treats.other(name, t.tr ?? 0, dt) ?? null : null; // a mug from the Christmas market (toys/treats.ts)
      const stands = up < 0.05 && !seat ? a.track.rests() : null;
      const drops = (!!t.chute && alive && !t.d) || this.harnessed(name); // the gun put away, as in your own drop: nobody shoots from there
      a.body.animate(dt, {
        speed: a.speed, forward: a.forward, side: a.side, armed: t.armed && !cycling && !sitting && !cuffed && !play && !hold && !ladder && !drops, aim: t.aim && !cuffed && !play && !hold && !ladder, alive, crouch: t.c && !seat, flying: t.flying,
        pitch: sitting ? seat!.pitch ?? 0 : pitch, weapon: t.w as WeaponId, yaw: cycling || sitting ? seat!.yaw + Math.PI : yaw, air: stair ? 0 : up, vy: a.vy,
        seat: saddle ? saddle.seat.yaw + Math.PI : seat ? seat.yaw + Math.PI : null, far: seen, waits: true, bike: cycling, car: sitting,
        horse: saddle?.seat.horse ?? null, ride: saddle?.w ?? 1, gesture: GESTURES[t.gs] ?? null, handsUp: cuffed, reload,
        look: (own || rope) && !seat ? { yaw: Math.atan2(Math.sin(look - yaw), Math.cos(look - yaw)), pitch: lookPitch } : null,
        ground: seen < 25 && !seat ? this.groundAt : null, // each foot on its own step, near enough to see it
        rest: stands ? { x: a.root.position.x + stands[0] - x, z: a.root.position.z + stands[2] - z } : undefined, // coming to a stand
        next: own && !place && !seat && !saddle && a.latest?.fy != null && a.track.next(newest, going) ? { x: going[0], z: going[1], yaw: newest[5], far: Math.hypot(newest[0] - x, newest[2] - z) } : null, // (they are drawn a moment behind; aiming or firing they face where they look: no turning round)
        swim: alive && !seat && !saddle && !t.flying && !!this.swimAt?.(x, z, y),
        wade: !seat && !saddle && !t.flying ? this.wadeAt?.(x, z, y) ?? 0 : 0,
        notice: me && !seat && !saddle ? noticeMe.set(me.x, y + 1.6, me.z) : null, // you, if close by and in front (NOTICE)
        ladder: !seat && !saddle ? ladder : null,
        slide: !seat && !saddle ? slide : null,
        play,
        hold,
        flip: flip || (roll ? turned(roll.k) : 0),
        chute: drops,
      });
      if (saddle) a.takes?.blend(dt, a.body.root);
      a.ropes.tip(a.root, seat || saddle ? 0 : slide?.swing?.a ?? null, dt); // on a swing posed as at rest, then turned with the ropes
      if (flip) turnOver(a.root, yaw, flip);
      else if (roll) rollOver(a.root, yaw, roll, y);
      this.onFigure(name, a.root, a.body, a.color, !!t.chute && alive && !t.d, !!t.open, ground === y && seen >= 80 ? 99 : Math.max(0, y - ground), dt, lookPitch); // far off the ground isn't looked up: not flaring

      // A footstep as each foot comes down (the block figures: one per stride, about 0.85 m walking, 1.2 m running).
      let step = false;
      if (a.body.footfall !== undefined) step = a.body.footfall;
      else {
        a.steps += (a.speed / (0.65 + 0.15 * a.speed)) * dt;
        if (a.steps >= 1) {
          a.steps = 0;
          step = true;
        }
      }
      if (step && alive && !t.flying && !t.d && !seat && a.speed > 0.6 && a.root.visible) this.onStep(name, a.root.position, a.speed, a.root);

      // Just respawned: blink while they can't be hurt (not under a parachute: it shows why). In a car in their seat (world/carPeople.ts) while
      // its full model shows, else only their name, above it.
      a.body.root.visible = (!t.d || !!sitting || !!cycling) && (!(t.safe && alive && !drops) || Math.floor(now / 120) % 2 === 0) && name !== this.hidden;
      // Not at a game with you: right by you, and the line says who.
      a.tag.visible = alive && !a.guest && this.showNames && name !== this.hidden && name !== this.tagless && !(play && this.toy?.play.busy);
      const named = a.tag.visible && this.nameSight?.foe(name) ? this.nameSight.sight.share(name, a.root.position, (a.body.crouched ?? 0) * 0.42, !!seat, now, dt) : 1;
      this.fade(a, eye ? signShare(Math.hypot(x - eye.x, y + 2 - eye.y, z - eye.z)) : 1, named);
      a.body.see?.(eye && far < 6 && !seat ? solid(eye, view.you, a.root.position) : 1); // between the camera and you: a thin screen
      // A sniper rifle aimed your way: its scope catches the light, a fair warning from 12 m out. It
      // is drawn in the world, so a wall between you hides it.
      const lookX = -Math.sin(yaw) * Math.cos(pitch);
      const lookY = Math.sin(pitch);
      const lookZ = -Math.cos(yaw) * Math.cos(pitch);
      const you = view.you ?? eye; // filmed from behind it is you they aim at, not the camera
      const atYou = !!you && alive && t.aim && t.w === 'sniper' && !t.d && a.root.visible && scopeOnYou(x, y, z, lookX, lookY, lookZ, you);
      if (atYou && !a.glint) {
        a.glint = new THREE.Sprite((glintMat ??= new THREE.SpriteMaterial({ map: glintTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))); // one material for every player's glint
        a.glint.userData.ignoreRay = true;
        a.glint.raycast = () => {};
        a.root.add(a.glint);
      }
      if (a.glint) {
        a.glint.visible = atYou;
        if (atYou) {
          a.root.updateMatrixWorld();
          a.root.worldToLocal(a.glint.position.set(x + lookX * 0.55, y + 1.55 + lookY * 0.55, z + lookZ * 0.55));
          a.glint.scale.setScalar((0.22 + far * 0.012) * (0.8 + 0.2 * Math.sin(now / 70)));
        }
      }
      for (const m of a.marks) m.visible = alive; // the part shows also when names are off (hide and seek)
      for (const h of a.body.hits) h.visible = alive && t.armed && !t.d && a.root.visible;
      // The name keeps a readable size on screen (about a thirtieth of its height) from 1.8 m out
      // to 45 m, then shrinks; always over the head. (It stayed as wide as a door close by: a friend's name over your view.)
      const size = Math.min(10, Math.max(0.4, far / 4.5));
      const low = (a.body.crouched ?? 0) * 0.42;
      a.tag.scale.set(0.9 * size * a.tag.userData.width, 0.225 * size, 1);
      // In a car one name over each seat, the passenger's a line higher; straight up, not leaning back with the seat.
      a.tag.position.set(0, 1.9 + 0.12 * size - low + (seat?.tagUp ?? 0) * 0.26 * size, 0);
      if (seat?.quat) a.tag.position.applyQuaternion(_tagQ.copy(seat.quat).invert());
      const label = a.marks[1] as THREE.Sprite | undefined;
      if (label) {
        label.scale.set(0.8 * size * label.material.userData.width, 0.2 * size, 1);
        label.position.y = a.tag.position.y + 0.25 * size;
      }
      // Their shadow patch, on the ground under them: smaller and fainter the higher they are.
      const air = Math.max(0, y - ground);
      if (a.root.visible && a.body.root.visible && !seat && air < 2.5 && far < 140 && patches < this.shadows.instanceMatrix.count) {
        const s = (alive ? 0.85 : 1.25) * (1 - air / 3.2);
        const tall = alive ? 1.8 - 0.6 * (a.body.crouched ?? 0) : 0.35; // the shadow's length (world/figureShadows.ts)
        this.m.makeScale(s, tall, s).setPosition(a.body.lies?.x ?? a.root.position.x, (a.body.lies ? Math.min(ground, a.body.lies.y) : ground) + 0.03, a.body.lies?.z ?? a.root.position.z);
        this.shadows.setMatrixAt(patches++, this.m);
      }
      if (alive && !t.d && !seat && !t.flying && a.root.visible) walkers.push(a);
      else if (!alive) a.want.copy(a.push); // fallen: lies where they fell
      else a.want.set(0, 0);
    }
    this.shadows.count = patches;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.apart(walkers, dt, me);
  }

  /**
   * Whether a state has them standing on the ground. Drawn between two such states they are on a stair or a kerb (their
   * own page keeps them on its steps: player.ts), however far over the ground the line from one state to the next is.
   */
  private stands(s: PlayerSample | undefined): boolean {
    if (!s || !this.groundAt) return false;
    let on = this.stood.get(s);
    // (Told to the centimetre: at the very edge of a step the place itself may lie a hair past it, a whole step over the ground.)
    if (on === undefined) this.stood.set(s, (on = EDGE.some(([x, z]) => Math.abs(s.y - this.groundAt!(s.x + x, s.z + z, s.y)) < 0.03)));
    return on;
  }

  /**
   * Getting on or off a horse (`seat` with `horse`) from where they stood beside it, and back to where they then stand
   * (world/horseBoard.ts). Seen already riding (just joined, a teleport), in the saddle at once; dead, off at once. Returns
   * where the figure's root goes, its seat and how far in, or null on the ground.
   */
  private mounting(a: Avatar, seat: Seat | null, alive: boolean, dt: number, jumped: boolean, yaw: number, foot: THREE.Vector3): Mounted | null {
    const on = alive && seat?.horse ? (seat as HorseSeat) : null;
    if (on) {
      const s = a.stood;
      if (!a.ride) {
        a.ride = new Mounting(on, s ? { x: s.x, y: s.y, z: s.z, yaw: a.stoodYaw ?? yaw, ...a.body.limbs?.() } : { x: on.x, y: on.y, z: on.z, yaw }, jumped || !s);
        if (!a.ride.sits) (a.takes = new TakeOver()).from(a.body.root);
      }
      return a.ride.on(dt, on);
    }
    if (!a.ride) return null;
    const off = alive && !seat && !a.ride.ends && a.ride.slow ? a.ride.off(dt, { x: foot.x, y: foot.y, z: foot.z, yaw }, true) : null;
    if (!off) a.ride = undefined;
    return off;
  }

  /**
   * Into a car's seat (not a helicopter's) over BOARD_S from where they last stood beside it, and out of it to where they
   * then stand (world/carBoard.ts). Seen already seated (just joined, a teleport) or standing far from it, at once.
   * Returns the seat to draw them in (one on the way in or out), or `seat` as it is.
   */
  private boardCar(a: Avatar, seat: Seat | null, alive: boolean, dt: number, jumped: boolean, foot: THREE.Vector3): Seat | null {
    const inCar = alive && seat?.car && !seat.car.frame && seat.root && seat.quat ? (seat as CarSeat) : null;
    if (!seat) (a.stood ??= new THREE.Vector3()).copy(foot);
    if (!a.board) {
      if (!inCar) return seat;
      const near = !jumped && !!a.stood && Math.hypot(a.stood.x - inCar.root.x, a.stood.z - inCar.root.z) < BOARD_NEAR;
      a.board = { w: near ? 0 : 1, seat: seatCopy(inCar), from: near ? a.stood!.clone() : new THREE.Vector3(), out: seatCopy(inCar) };
    }
    const b = a.board;
    if (inCar) {
      copySeat(b.seat, inCar);
      b.w = Math.min(1, b.w + dt / BOARD_S);
      if (b.w >= 1) return inCar;
    } else {
      // Out: from the seat as it was left to where they stand now, when that is by it; else on their feet at once.
      b.from.copy(foot);
      const by = Math.hypot(foot.x - b.seat.root.x, foot.z - b.seat.root.z) < BOARD_NEAR;
      b.w = alive && by && !seat ? Math.max(0, b.w - dt / BOARD_S) : 0;
      if (b.w <= 0) {
        a.board = undefined;
        return seat;
      }
    }
    return boarded(b.out, b.seat, b.from, b.w);
  }

  /**
   * On a bike and off it (world/bikeBoard.ts): from where they last stood beside it, and back to where they then stand. Seen
   * already riding (just joined, a teleport), dead, or off it at a good speed: at once. Null: not on a bike, nor on the way.
   */
  private boardBike(a: Avatar, seat: Seat | null, alive: boolean, dt: number, jumped: boolean, yaw: number, foot: THREE.Vector3): Seat | null {
    const on = seat?.bike?.at && seat.root ? (seat as BikeSeat) : null;
    const at = on?.bike.at;
    if (on && at) {
      const s = a.stood;
      if (!a.saddling) a.saddling = new Saddling(on, s ? { x: s.x, y: s.y, z: s.z, yaw: a.stoodYaw ?? yaw, ...a.body.limbs?.() } : { x: at.x, y: at.y, z: at.z, yaw }, jumped || !s || Math.hypot(s.x - at.x, s.z - at.z) > SADDLE_NEAR);
      return a.saddling.on(dt, on);
    }
    a.stoodYaw = yaw;
    if (!a.saddling) return null;
    const off = alive && !seat && !a.saddling.ends ? a.saddling.off(dt, { x: foot.x, y: foot.y, z: foot.z, yaw }, true) : null;
    if (!off) a.saddling = undefined;
    return off;
  }

  /** Nobody is drawn standing in another, nor in you (net/apart.ts): the figures step aside, softly. */
  private apart(walkers: Avatar[], dt: number, me?: { x: number; z: number; yaw: number } | null): void {
    standApart(walkers, me);
    const k = 1 - Math.exp(-dt * 6);
    for (const a of this.avatars.values()) {
      const before = a.push.clone();
      a.push.lerp(a.want, k);
      if (walkers.includes(a)) {
        a.root.position.x += a.push.x - before.x;
        a.root.position.z += a.push.y - before.y;
      }
    }
  }

  /** Everyone visible, for the minimap; `shown`: who may be on it. */
  blips(shown: (name: string) => boolean = () => true): { name: string; x: number; y: number; z: number; color: string }[] {
    return [...this.avatars.entries()].filter(([name, a]) => a.root.visible && !a.guest && a.latest?.alive !== false && shown(name)).map(([name, a]) => ({ name, ...a.root.position, color: a.color }));
  }

  /** The other players you can see, by name: the big map; `shown`: who may be on it. */
  marks(shown: (name: string) => boolean = () => true): { name: string; x: number; z: number; color: string }[] {
    return [...this.avatars.entries()].filter(([name, a]) => a.root.visible && !a.guest && a.latest?.alive !== false && shown(name)).map(([name, a]) => ({ name, x: a.root.position.x, z: a.root.position.z, color: a.color }));
  }

  /** Where a player is and looks, as drawn this frame (a camera following them); null before their first state. */
  view(name: string): { at: THREE.Vector3; yaw: number; pitch: number; crouch: boolean; car: boolean; alive: boolean } | null {
    const a = this.avatars.get(name);
    return a?.look && !Number.isNaN(a.x) ? { at: a.root.position, ...a.look } : null;
  }

  /** Everyone drawn here, by name (the watch view's choice when it follows nobody yet). */
  names(): string[] {
    return [...this.avatars].filter(([, a]) => !a.guest).map(([name]) => name);
  }

  position(name: string): THREE.Vector3 | null {
    const a = this.avatars.get(name);
    return a?.root.visible ? a.root.position : null;
  }
}
