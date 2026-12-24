/**
 * A foot on its way clears the ground (24 Dec 2026; measured over 24 short scenes: setting off out of a crouch the back foot
 * went 20 cm along the ground at up to 4.9 m/s, stopping in one 18 cm, getting up 25, a sidestep the other way while
 * aiming 6 to 8, a walk's last step 7). It happens where poses go over into each other: the stride and standing, down and
 * up, one way and another, or a foot let go far from where the stride has it. There a foot that moves faster than `from`
 * m/s is lifted by `per` m for each m/s over that, at most `most`, less what it is off the ground already; one let go
 * `gap` m or more away goes over in an arc, `arc` of the distance high. `up` and `down`: how fast it comes and goes (1/s).
 * A steady stride is left as it was recorded.
 *
 * Plain numbers, tested without a page; net/swat.ts lifts the feet by them.
 */
export const CLEAR = { from: 0.35, per: 0.035, most: 0.06, gap: 0.05, arc: 0.26, high: 0.08, up: 38, down: 16 } as const;

/** How high a foot is to be (m): let go `gap` m from where it goes and `w` of the hold left (1 to 0); or going `v` m/s while `mixing` of its pose goes over into another (0 to 1). */
export function clears(w: number, gap: number, mixing = 0, v = 0): number {
  const arc = w > 0 && w < 1 && gap > CLEAR.gap ? Math.sin(Math.PI * w) * Math.min(CLEAR.high, gap * CLEAR.arc) : 0;
  return Math.max(0, arc, mixing * Math.min(CLEAR.most, (v - CLEAR.from) * CLEAR.per));
}
