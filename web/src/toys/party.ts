import * as THREE from 'three';
import { Party, PARTY_MS } from '../../shared/party.mjs';
import type { SwitchPlace } from '../../shared/toyPlaces.mjs';
import { partyPeople } from '../world/partyPeople';
import { band } from './bandSound';
import { audience } from './crowd';
import { hallLight } from './hallLight';
import { Room } from './own';
import { inBall, knobAt, PartyLook } from './partyLook';
import { PartyMusic } from './partyMusic';
import { PartyLever, secs, type Lever } from './partySwitch';
import type { PlayDeps } from './play';
import { plainOf } from './roomMade';
import { hearsFrom } from './stage';
import { puff, ring } from './tones';

/**
 * A party in the Sparrenhof's hall: a switch on the wall by the stage. Its lever down, the hall goes over to the party's
 * light (toys/partyShade.ts), the mirror ball turns and the band's evening comes out of the loudspeakers (partyMusic.ts);
 * up again, or after four and a half minutes by itself, and the hall is as it was. The café's guests come and dance
 * (world/partyPeople.ts). Everybody near sees and hears the same:
 * all of it follows from how long the party has been on. Alone the page keeps that itself; together the server does
 * (shared/party.mjs, server/toyTables.mjs), and a page only says "on" or "off" to it.
 */

/** m from which our own switch and ball are made */
const OURS = 19;
/** s before its end that the people clap: the band's last chord */
const THANKS = 2.9;
/** Where one stands to pull it, and how; nothing is said of it from beyond 29 m (server/toyTables.mjs HEAR) */
const LEVER: Lever = { stand: [-0.15, 0.6], fore: 0.14, high: 1.65, look: [-0.12, -0.32], elbow: [0.36, -0.62, 1.05], curl: [0.55, 1.05, 1.1, 1.1, 1.05], knobAt, lean: 0.05, up: [0.55, -0.1], gone: 29 };
/** The mirror ball's middle, on the switch's own plan (tools/sparrenhof_rooms.py mirror_ball, tools/toy_seats.py) */
const BALL = [-7.18, 1.09, 6.22] as const;

export class PartySwitch extends PartyLever<Party> {
  private thanked = false;
  private readonly music = new PartyMusic();

  private readonly ball = new THREE.Group();
  private readonly room: Room;
  private look: PartyLook | null = null;
  private lookOf: THREE.Material | null = null;
  private making: PartyLook | null = null;
  private ours = false;
  private looked = -9;
  private clock = 0;
  private gone = false;

  constructor(b: SwitchPlace, deps: PlayDeps) {
    super(b, deps, new Party(), LEVER);
    // Its x along the hall's front, its z out of the building: as the light on it is worked out (toys/partyShade.ts).
    this.ball.position.set(...BALL).applyMatrix4(this.root.matrixWorld);
    this.ball.rotation.y = b.yaw + Math.PI;
    this.ball.updateMatrixWorld(true);
    this.room = new Room(this.ball, 0.3, inBall);
    deps.group.add(this.root, this.ball);
    band.come();
  }

  ready(): void {
    this.music.ready();
    partyPeople.soon = true;
  }

  // ---- What it is -----------------------------------------------------------------------------------------------

  /** On since `ms` ago, or off (-1). */
  protected set(ms: number): void {
    const was = this.since;
    if (this.local) partyPeople.hear({ at: this.b.id, s: this.rules.state() }, false); // (together the server's word goes there as it comes: main.ts)
    this.since = ms >= 0 ? secs() - ms / 1000 : null;
    if (this.since !== null) {
      if (was !== null) {
        if (Math.abs(was - this.since) < 0.25) this.since = was; // as it was: the way here took a little longer or shorter
        return;
      }
      this.thanked = ms / 1000 > PARTY_MS / 1000 - THANKS;
      if (ms < 1500) audience.applaud(false);
    } else if (was !== null) {
      // By itself, the band has played its last; by hand, or for a team game, in the middle of it.
      const played = secs() - was;
      const early = played < PARTY_MS / 1000 - THANKS;
      this.music.stop(early);
      if (early && partyPeople.on) audience.applaud(true);
    }
  }

  override quiet(): void {
    super.quiet();
    this.rules.guests.clear();
    if (this.local || !this.deps.together()) partyPeople.clear();
  }

  // ---- The hall -------------------------------------------------------------------------------------------------

  /** Our switch, and our ball in the café's own one's place: made once you are near, and anew with another graphics setting. */
  private swap(far: number): void {
    const next = this.making;
    if (next) {
      if (next.more()) return;
      this.making = null;
      const of = this.lookOf;
      void this.deps.compile(next.all).then(() => {
        if (this.gone || of !== this.lookOf) return next.dispose();
        this.look?.dispose();
        this.look = next;
        this.root.add(next.root);
        this.ball.add(next.ball);
        this.looked = -9;
      });
      return;
    }
    if (this.clock - this.looked < 1.5 || far > OURS) return;
    this.looked = this.clock;
    const scene = this.deps.scene();
    if (!scene) return;
    this.room.find(scene);
    const mesh = this.room.mesh;
    if (!mesh) return;
    hallLight.here(mesh);
    if (plainOf(mesh.material as THREE.Material) !== this.lookOf) {
      this.lookOf = plainOf(mesh.material as THREE.Material);
      this.ours = false;
      this.room.out(false);
      const to = (o: THREE.Object3D) => new THREE.Matrix4().copy(o.matrixWorld).invert().multiply(mesh.matrixWorld);
      this.making = PartyLook.on(mesh, to(this.root), to(this.ball));
    } else if (this.look) {
      this.ours = true;
      this.room.out(this.look.ball.visible);
    }
  }

  update(dt: number, camera: THREE.Vector3): void {
    const { b, deps } = this;
    this.clock += dt;
    const now = secs(), far = Math.hypot(camera.x - b.x, camera.z - b.z);
    this.turns(dt, now, far);
    this.swap(far);

    const t = this.t;
    band.heard(...hearsFrom(camera.x, camera.y, camera.z));
    if (t !== null) {
      this.music.step(t, now, deps.music?.() ?? 0.5);
      if (!this.thanked && t > PARTY_MS / 1000 - THANKS) {
        this.thanked = true;
        audience.applaud(true);
      }
    }
    audience.step(now, dt);
    hallLight.party = t;
    hallLight.step(now, dt, camera, deps);
    const { look } = this;
    this.root.visible = this.ball.visible = !!look && this.ours && this.room.there;
    if (!look || !this.root.visible) return;
    look.pull(this.lever);
    look.turnOn(t !== null);
    look.ball.rotation.y = hallLight.shade.turn;
  }

  /** The lever's own sound, as it comes over. */
  protected clack(on: boolean): void {
    const at = this.root.position;
    puff(at, 2400, 1.1, 0.16, 0.001, 0.035);
    puff(at, 380, 1.4, 0.3, 0.001, 0.07, 0.004);
    ring(at, on ? 1250 : 980, on ? 1180 : 900, 0.05, 0.11, 0.002, 'triangle');
    puff(at, 1700, 1.6, 0.07, 0.001, 0.03, 0.052);
  }

  dispose(): void {
    this.gone = true;
    this.set(-1);
    hallLight.out();
    this.room.out(false);
    this.making?.dispose();
    this.look?.dispose();
    this.look = this.making = null;
    band.done();
    this.root.removeFromParent();
    this.ball.removeFromParent();
  }
}

