/**
 * Where the streets run between concrete panel fences (precast posts with stacked panels, about 1.5 m), as the street-level
 * pictures of 2023 to 2026 show them (compared by eye, nothing taken from them): each a line on the front gardens' line
 * (world/plots.ts `panels`, FRONT_LINE beyond the street's hard edge as its detail draws it), in model metres: ax, az, bx,
 * bz. The front gardens' rules still hold along them: open at every door's way out, at paths and drives, in the places
 * the server plays out on its own and at the walk-in homes.
 */
export const PANEL_FENCES: [number, number, number, number][] = [
  // Kerkhofstraat's lane off Smetlededorp north of the church square: panels on its south side from the first garden
  // to the next street, on its north side past the screened mesh fence.
  [452.0, -732.6, 496.0, -719.6],
  [468.1, -723.6, 492.1, -716.1],
  // Kerkhofstraat by the building plot on its east side, up to the white house.
  [401.0, -643.6, 369.4, -617.6],
  // Serskampstraat's west side north of the football ground's lane, between a garden's wooden fence and the next drive.
  [-169.0, -1039.8, -181.5, -1028.0],
];

/** The panels' height (m) over the ground; their posts stand a hand higher. */
export const PANEL_TOP = 1.5;
