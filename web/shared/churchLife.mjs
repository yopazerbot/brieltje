// What people do in the village church, shared by the page (src/world/churchLife.ts) and the server (server/churchLife.mjs):
// light a small candle on the stand in the transept, and pull the rope in the porch that rings the smaller bell. The places
// are the church's own (shared/church.json `anchors`: the stand and the rope).

export const CHURCH_LIFE = {
  /** Candles on the stand (tools/church_plan.py), numbered along its three rows */
  candles: 21,
  /** ms a candle burns */
  burnMs: 20 * 60_000,
  /** ms between two candles of one player */
  candleMs: 600,
  /** ms the bell rests after its strokes, for everyone together: one pull rings it for the whole village */
  ropeMs: 20_000,
  /** m from the eye: how near one stands to reach either */
  reach: 2.2,
  /** m on top of it on the server, for its place of a player lagging behind the page's (as the doors': server/doorReach.mjs) */
  slack: 3,
  /** The bell's strokes for one pull: each so many seconds after the pull, and how loud (it swings itself out) */
  strokes: [[0.55, 0.8], [1.62, 1], [2.68, 0.94], [3.72, 0.78], [4.74, 0.58], [5.74, 0.36]],
};

/** Metres from the eyes of someone whose feet are at (x, y, z) to `spot` ({ x, y, z }), whose height is that of a hand. */
export function fromHand(spot, x, y, z) {
  return Math.hypot(x - spot.x, z - spot.z, Math.max(0, Math.abs(y + 1.1 - spot.y) - 0.9));
}
