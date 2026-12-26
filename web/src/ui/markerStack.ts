/** A name or a thing to mark: where on the screen (px), how wide its text is, how far off, and whether it must show. */
export interface Marker {
  x: number;
  y: number;
  w: number;
  d: number;
  /** Always shown: someone lying down, a call for help, the flag's carrier, a thing of the stall */
  keep: boolean;
}

/**
 * Which markers show and where (ui/tactics.ts): the nearest first, at most `most` of those that needn't show. One that
 * would cover another steps down a line at a time; stepped down past `floor` (px, onto the health or the buttons) it is
 * left out, unless it must show.
 */
export function stack<T extends Marker>(list: readonly T[], most: number, line: number, floor: number): T[] {
  const placed: T[] = [];
  let names = 0;
  for (const m of [...list].sort((a, b) => a.d - b.d)) {
    if (!m.keep && names >= most) continue;
    let y = m.y;
    for (let i = 0; i < 20; i++) {
      const hit = placed.find((o) => Math.abs(o.x - m.x) < (o.w + m.w) / 2 && Math.abs(o.y - y) < line);
      if (!hit) break;
      y = hit.y + line;
    }
    if (y > floor && !m.keep) continue;
    if (!m.keep) names++;
    placed.push({ ...m, y });
  }
  return placed;
}
