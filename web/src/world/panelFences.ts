/**
 * Where the streets run between concrete panel fences (precast posts with stacked panels, about 1.5 m), as the street-level
 * pictures of 2023 to 2026 show them (compared by eye, nothing taken from them): each a line on the front gardens' line
 * (world/plots.ts `panels`, FRONT_LINE beyond the street's hard edge as its detail draws it), in model metres: ax, az, bx,
 * bz. The front gardens' rules still hold along them: open at every door's way out, at paths and drives, in the places
 * the server plays out on its own and at the walk-in homes.
 */
export const PANEL_FENCES: [number, number, number, number][] = [
  // Smetlededorp's lane north of the church square towards Kerkhofstraat: panels on both sides between the gardens.
  [451.2, -728.8, 489.7, -716.9],
  [452.3, -732.9, 491.1, -721.5],
  // Kerkhofstraat by the building plot on its east side.
  [397.3, -640.3, 380.2, -625.8],
  // Serskampstraat's west side north of the football ground's lane.
  [-161.4, -1046.0, -183.0, -1026.0],
];

/** The panels' height (m) over the ground; their posts stand a hand higher. */
export const PANEL_TOP = 1.5;

/** Whether (x, z) lies within `near` m of one of the panel fences' lines. */
export function nearPanelLine(x: number, z: number, near: number): boolean {
  return PANEL_FENCES.some(([ax, az, bx, bz]) => {
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(ax + dx * t - x, az + dz * t - z) < near;
  });
}

/**
 * The village's own garden fences (the open data's, drawn as wire mesh) along a panel fence's line: concrete panels,
 * as high as ours. Whole fences only: every corner within 1.2 m of the line.
 */
export function asPanel<P extends { m: string; d?: number; y1: number; p: [number, number][][] }>(p: P): P {
  if (p.m !== 'fence' || p.d === undefined || !p.p[0].every(([x, z]) => nearPanelLine(x, z, 1.2))) return p;
  return { ...p, m: 'pole', y1: Math.max(p.y1, PANEL_TOP) };
}
