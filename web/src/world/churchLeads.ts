import { BAR_MS, DROP_MS, GREET_BARS, greetsAt, HAND, jesusAt, type Leads } from '../../shared/churchParty.mjs';
import { blend, BODY, Dances, KEPT, Moment, mul, soft, type Body, type DanceClip } from './dances';
import type { PartyFigure } from './partyFigure';

/**
 * What the priest and Jesus do at the church's hidden party, from beat to beat. All of it follows from how long the party has
 * been on (shared/churchParty.mjs), so everybody sees the same. Their dances are the recorded ones of the villagers
 * (world/dances.ts); what no recording has is laid over them here:
 * - the priest stays where he stands, one hand on the record, which it pushes to and fro at the end of a phrase, the other in
 *   the air on the beat or at his headphones, and nods;
 * - Jesus walks from place to place in time with the music, a step to a beat, each foot staying where it was put down; and
 *   raises his hand to whoever is near, or bows when they stand further off.
 */

const [CHEST, NECK, HEAD, UPPER, LOWER, HAND_, FOOT, TOE, SPINE, CLAV] = ['Chest', 'Neck', 'Head', 'UpperArmL', 'LowerArmL', 'HandL', 'FootL', 'ToeL', 'Spine', 'ClavicleL'].map((n) => (BODY as readonly string[]).indexOf(n));
type F = Float32Array;
/** s from one of his dances into walking and back */
const OVER = 0.9;
/** m his feet are apart as he walks, how high one is lifted, and how long it stands of the two beats a step takes */
const APART = 0.075;
const LIFT = 0.11;
const STANDS = 0.6;
/** m his hips are lower than when he stands */
const UPRIGHT = -0.045;

/** A turn about x, y or z. */
const about = (x: number, y: number, z: number, a: number, out: F, o = 0): F => {
  const s = Math.sin(a / 2);
  (out[o] = x * s), (out[o + 1] = y * s), (out[o + 2] = z * s), (out[o + 3] = Math.cos(a / 2));
  return out;
};
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Up fast and down slowly, once a beat: how music is felt */
const thump = (beat: number): number => {
  const x = beat - Math.floor(beat);
  return x < 0.18 ? soft(x / 0.18) : 1 - soft((x - 0.18) / 0.82);
};

/** Somebody he greets: where they are now (m on the map, and how high their head is). */
export interface Met {
  x: number;
  y: number;
  z: number;
}

export class ChurchLeads {
  readonly at: Leads = { x: 0, y: 0, z: 0, u: 0, n: 0, yaw: 0, clip: null, leg: 0, bar: 0, bars: 1, speed: 0 };
  private readonly foot: Leads = { ...this.at };
  private readonly before: Leads = { ...this.at };
  private readonly last = [new Float32Array(KEPT), new Float32Array(KEPT)];
  private readonly a = new Moment();
  private readonly b = new Moment();
  private readonly mids = new Map<string, number>();
  private yaw = NaN;
  /** From how a hand lies at rest to straight down (world/dances.ts) */
  private lead: F | null = null;
  /** The record hand's push (rad the record is turned by it), for the decks */
  scratch = 0;
  /** Where the high five lands in this frame, and how far it is (0 to 1); for its sound */
  clapped = -1;

  constructor(private readonly dances: Dances) {}

  /** The priest, `ms` after the lever; `deck`: where the record is, and `phones`: the free ear, both in his own frame. */
  priest(f: PartyFigure, ms: number, deck: readonly [number, number, number], still: boolean): Body {
    this.lead = f.rig.lead;
    const { dances: d } = this, beat = Math.max(0, ((ms - DROP_MS) / BAR_MS) * 4), on = soft((ms - DROP_MS + 200) / 700);
    const clip = d.clip('easy'), m = d.sample(clip, beat * d.per, this.a), size = f.rig.leg / m.leg;
    // Feet planted; hips and trunk half as far as somebody on the floor.
    const k = (still ? 0.25 : 0.55) * on, mid = this.middle(clip);
    (m.hips[0] *= k), (m.hips[1] = mix(mid, m.hips[1], k * 0.7)), (m.hips[2] *= k);
    m.ankles.set([m.wide + 0.02, 0, 0.03, -m.wide - 0.02, 0, -0.03]);
    for (const b of [FOOT, FOOT + 1, TOE, TOE + 1]) m.turns.set([0, 0, 0, 1], b * 4);
    for (const b of [0, SPINE, CHEST, NECK, HEAD]) calm(m.turns, b * 4, k);
    m.face.fill(9);
    m.gap.fill(9);
    m.knees.set([0.12, 0, 1, -0.12, 0, 1]);
    const b = f.rig.fit(m, f.rig.stands(d, clip) - 0.012 - 0.02 * on * thump(beat), f.body);
    // A bend over the decks, and his head going with the beat.
    const bar = Math.floor(beat / 4), phrase = bar % 8, nod = on * (still ? 0.05 : 0.16) * thump(beat);
    this.lean(b, 0.1 + 0.03 * on, (phrase === 7 ? 0.2 : -0.04) + nod, f); // (his eyes are on the dancers, but not while he scratches)
    // His right hand on the record: resting on its rim, and in the last bar of a phrase to and fro.
    const x = beat % 4, push = phrase === 7 ? Math.sin(x * Math.PI * 2) * Math.max(0, Math.sin(x * Math.PI * 0.5)) : 0.16 * Math.sin(beat * Math.PI * 0.5);
    this.scratch = on * push * 0.5;
    this.flat(b, 1, 0);
    f.rig.arm(b, 1, deck[0] - 0.02 - 0.07 * Math.cos(this.scratch), deck[1] + 0.055, deck[2] - 0.115 + 0.13 * Math.sin(this.scratch));
    // The left one: in the air on the beat; two bars of eight at the headphones; and before the first beat on the desk.
    const phones = phrase >= 5 && phrase < 7 ? soft((beat - bar * 4 + (phrase - 5) * 4) / 1.2) * (1 - soft((beat - bar * 4 + (phrase - 5) * 4 - 7) / 1)) : 0;
    const air = on * (1 - phones), pump = (still ? 0.03 : 0.11) * thump(beat);
    const h = b.at, up = [0.36 * size + 0.05 * Math.sin(beat * Math.PI * 0.25), 1.93 + pump, 0.2], ear = [h[HEAD * 3] + 0.13, h[HEAD * 3 + 1] + 0.1, h[HEAD * 3 + 2] + 0.02], desk = [0.36, deck[1] + 0.05, deck[2] - 0.08];
    const to = [0, 1, 2].map((i) => mix(desk[i], up[i], air) + (ear[i] - mix(desk[i], up[i], air)) * phones);
    const w = air > 0.5 || phones > 0.5;
    if (w) this.raised(b, 0, 0.35 + 0.25 * thump(beat));
    else this.flat(b, 0, 0);
    f.rig.arm(b, 0, to[0], to[1], to[2]);
    // (they laugh in the file: this comes on top of it)
    f.face.smile = 0.05 + 0.1 * air;
    f.face.jaw = still ? 0 : 0.07 * on * thump(beat / 2);
    f.face.brows = 0.1 + 0.4 * air * thump(beat / 4);
    return b;
  }

  /** Jesus, `ms` after the lever; `met`: whom he greets on this stretch of his way. The figure is put where he is. */
  jesus(f: PartyFigure, ms: number, dt: number, met: Met | null, still: boolean): Body {
    this.lead = f.rig.lead;
    const { dances: d, a, b } = this, j = jesusAt(ms, this.at), beat = Math.max(0, ((ms - DROP_MS) / BAR_MS) * 4);
    // Out of what he did before: the end of the stretch before this one, gone on with.
    const k = soft((j.bar * BAR_MS) / 1000 / OVER), before = k < 1 && ms > DROP_MS + 100 ? jesusAt(ms - j.bar * BAR_MS - 40, this.before) : null;
    this.what(j, beat, ms, f, a);
    let high = f.rig.stands(d, d.clip(j.clip ?? 'cool'));
    if (before) {
      before.bar += j.bar;
      this.what(before, beat, ms, f, b);
      blend(b, a, k, a, this.last[0]);
      high = mix(f.rig.stands(d, d.clip(before.clip ?? 'cool')), high, k);
    } else this.last[0].fill(0);
    if (still) for (let i = 0; i < 3; i++) a.hips[i] *= 0.6;
    const at = greetsAt(j.leg), g = at < 0 || !met ? -1 : ((ms - at) / BAR_MS) * 4;
    const meets = g > 0 && g < GREET_BARS * 4;
    // He turns to where he goes or looks, and to whoever he greets.
    let want = j.yaw;
    if (meets && met && g < GREET_BARS * 4 - 1.5) want = Math.atan2(met.x - j.x, met.z - j.z);
    if (Number.isNaN(this.yaw)) this.yaw = want;
    this.yaw += Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) * (1 - Math.exp(-dt * 3.2));
    f.place(j.x, j.y, j.z, this.yaw);
    const body = f.rig.fit(a, high, f.body);
    this.level(body, f);
    this.clapped = -1;
    if (meets && met) this.greet(f, body, g, met);
    f.face.smile = 0.1;
    f.face.jaw = still ? 0 : 0.14 * thump(beat / 2);
    f.face.brows = 0.3 * thump(beat / 4);
    return body;
  }

  /** Where he looks from now on: he is new here. */
  begin(): void {
    this.yaw = NaN;
    this.last.forEach((l) => l.fill(0));
  }

  /** A moment of a stretch of his way. */
  private what(j: Leads, beat: number, ms: number, f: PartyFigure, out: Moment): void {
    const { dances: d } = this;
    d.sample(d.clip(j.clip ?? 'cool'), (beat + (j.clip ? 0 : 16)) * d.per, out, j.leg % 4 > 1);
    if (j.clip) return;
    const s = out.leg / f.rig.leg, way = [Math.sin(j.yaw), Math.cos(j.yaw)];
    for (let k = 0; k < 2; k++) {
      // Each foot stands still while the other goes: a step to a beat.
      const x = (beat + k) / 2, n = Math.floor(x), part = x - n;
      const stood = (i: number) => {
        const p = jesusAt(ms + (((i + STANDS / 2) * 2 - k - beat) * BAR_MS) / 4, this.foot);
        return (p.x - j.x) * way[0] + (p.z - j.z) * way[1];
      };
      const from = stood(n), go = part < STANDS ? 0 : (part - STANDS) / (1 - STANDS), e = soft(go);
      out.ankles[k * 3] = (k ? -1 : 1) * APART * s;
      out.ankles[k * 3 + 1] = LIFT * Math.sin(Math.PI * go) * s;
      out.ankles[k * 3 + 2] = (from + (go > 0 ? (stood(n + 1) - from) * e : 0)) * s;
      const tip = go > 0 ? 0.5 * Math.sin(Math.PI * Math.min(1, go * 1.4)) * (1 - go) - 0.22 * soft((go - 0.55) / 0.45) : -0.22 * (1 - soft(part / 0.12)) + 0.3 * soft((part - STANDS + 0.14) / 0.14);
      about(1, 0, 0, tip, out.turns, (FOOT + k) * 4);
      about(1, 0, 0, Math.min(0, tip) * 1, out.turns, (TOE + k) * 4);
      out.knees.set([(k ? -1 : 1) * 0.1, 0, 1], k * 3);
      out.long[k] = 0.97;
    }
    out.hips[0] *= 0.7;
    out.hips[2] *= 0.3;
    // Upright, his knees nearly straight: not as low as he dances.
    out.hips[1] = (UPRIGHT + 0.016 * Math.cos(beat * 2 * Math.PI) - f.rig.stands(d, d.clip('cool'))) * s;
  }

  /** How high a clip's hips are over the floor, taken all together (m, at the dancer's size). */
  private middle(clip: DanceClip): number {
    let y = this.mids.get(clip.name);
    if (y === undefined) {
      y = 0;
      const m = new Moment();
      for (let i = 0; i < 32; i++) y += this.dances.sample(clip, (i / 32) * clip.n, m).hips[1] / 32;
      this.mids.set(clip.name, y);
    }
    return y;
  }

  /** `g` beats into greeting somebody: a hand to theirs on the fourth beat, or a bow. */
  private greet(f: PartyFigure, b: Body, g: number, met: Met): void {
    const far = Math.hypot(met.x - f.group.position.x, met.z - f.group.position.z);
    if (far > HAND) {
      const w = soft(g / 1.6) * (1 - soft((g - 4.4) / 1.8));
      this.lean(b, 0.75 * w, 0.35 * w, f);
      // One hand on his heart, the other one out.
      for (const s of [0, 1]) mix3(b, (HAND_ + s) * 3, s ? [-0.42, 1.02, 0.18] : [-0.02, 1.2 - 0.12 * w, 0.24 + 0.36 * w], w, _to), f.rig.arm(b, s, _to[0], _to[1], _to[2]);
      return;
    }
    // Back, and forward onto the beat; the hand stays there a moment.
    const w = soft(g / 1.2) * (1 - soft((g - 4.7) / 1.4)), hit = g < 3.2 ? -0.16 * soft((g - 1.6) / 1.4) : g < 4 ? mix(-0.16, 0.12, soft((g - 3.2) / 0.8)) : 0.12;
    const high = Math.min(1.78, Math.max(1.15, met.y - f.group.position.y + 0.05)), reach = Math.min(0.56, Math.max(0.34, far - 0.45));
    mix3(b, (HAND_ + 1) * 3, [-0.2, high - 0.08, reach - 0.1 + hit], w, _to);
    if (w > 0.4) this.raised(b, 1, 0);
    f.rig.arm(b, 1, _to[0], _to[1], _to[2]);
    this.clapped = g;
  }

  /** The trunk `a` rad forward from the hips and the head `h` more, the arms with it. */
  private lean(b: Body, a: number, h: number, f: PartyFigure): void {
    for (const [i, k] of [[SPINE, 0.5], [CHEST, 1], [NECK, 1], [HEAD, 1], [CLAV, 1], [CLAV + 1, 1], [UPPER, 0.5], [UPPER + 1, 0.5], [LOWER, 0.5], [LOWER + 1, 0.5], [HAND_, 0.5], [HAND_ + 1, 0.5]] as const) {
      about(1, 0, 0, a * k + (i === HEAD ? h : i === NECK ? h * 0.5 : 0), _q);
      mul(_q, 0, b.turn, i * 4, b.turn, i * 4);
    }
    f.rig.joints(b);
  }

  /** His face to the people: a dancer throws the head back and looks at the floor, and then all one sees is chin or hair. */
  private level(b: Body, f: PartyFigure): void {
    const t = b.turn, o = HEAD * 4, [x, y, z, w] = [t[o], t[o + 1], t[o + 2], t[o + 3]];
    const ahead = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)], flat = Math.hypot(ahead[0], ahead[2]);
    if (flat < 0.3) return;
    const up = Math.atan2(ahead[1], flat), over = up - Math.min(0.02, Math.max(-0.16, up));
    about(ahead[2] / flat, 0, -ahead[0] / flat, over * 0.8, _q);
    mul(_q, 0, t, o, t, o);
    about(ahead[2] / flat, 0, -ahead[0] / flat, over * 0.4, _q);
    mul(_q, 0, t, NECK * 4, t, NECK * 4);
    f.rig.joints(b);
  }

  /** A hand lying flat, its fingers ahead, turned `in_` rad to the other one. */
  private flat(b: Body, side: number, in_: number): void {
    about(1, 0, 0, -Math.PI / 2, _q);
    about(0, 0, 1, side ? -Math.PI / 2 : Math.PI / 2, _r);
    mul(_r, 0, _q, 0, _q, 0);
    about(0, 1, 0, (side ? 1 : -1) * in_, _r);
    mul(_r, 0, _q, 0, _q, 0);
    this.hand(b, side);
  }

  /** A hand held up, its palm ahead, `back` rad leaning back. */
  private raised(b: Body, side: number, back: number): void {
    about(1, 0, 0, Math.PI, _q);
    about(0, 1, 0, side ? -Math.PI / 2 : Math.PI / 2, _r);
    mul(_r, 0, _q, 0, _q, 0);
    about(1, 0, 0, -back, _r);
    mul(_r, 0, _q, 0, _q, 0);
    this.hand(b, side);
  }

  private hand(b: Body, side: number): void {
    mul(_q, 0, this.lead!, (HAND_ + side) * 4, b.turn, (HAND_ + side) * 4);
  }
}

/** Part `k` of the turn at `o`. */
function calm(t: F, o: number, k: number): void {
  const s = t[o + 3] < 0 ? -1 : 1;
  let n = 0;
  for (let i = 0; i < 4; i++) (t[o + i] = t[o + i] * s * k + (i === 3 ? 1 - k : 0)), (n += t[o + i] ** 2);
  for (let i = 0; i < 4; i++) t[o + i] /= Math.sqrt(n);
}
/** From where the body's point at `o` is to `to`, `k` of the way. */
function mix3(b: Body, o: number, to: readonly number[], k: number, out: number[]): void {
  for (let i = 0; i < 3; i++) out[i] = mix(b.at[o + i], to[i], k);
}
const [_q, _r] = [new Float32Array(4), new Float32Array(4)];
const _to = [0, 0, 0];
