import type { PlayerSample } from '../../shared/wire.mjs';
import type { Guest } from '../toys/regular';
import { Track } from './track';

/** Somebody who is no player but is drawn as one (net/avatars.ts guest): where `g` has them at this moment, no states of any server. */
export class GuestTrack extends Track<PlayerSample> {
  private readonly g: Guest;

  constructor(name: string, g: Guest, angles: readonly boolean[], jump: number) {
    super(angles, jump);
    this.g = g;
    this.shown = this.from = this.to = {
      name, age: 0, x: g.x, y: g.y, z: g.z, yaw: g.yaw, pitch: 0, fy: g.face, armed: false, flying: false, c: false, d: false, alive: true, safe: false, warp: 0, w: '',
      chute: false, open: false, bike: false, aim: false, gs: 0, rl: false,
    };
  }

  rests(): number[] | null {
    const { x, y, z, yaw, pitch, face, still } = this.g;
    return still ? [x, y, z, yaw, pitch, face] : null;
  }

  at(_r: number, out: number[]): boolean {
    const { x, y, z, yaw, pitch, face } = this.g;
    [out[0], out[1], out[2], out[3], out[4], out[5]] = [x, y, z, yaw, pitch, face];
    return true;
  }
}
