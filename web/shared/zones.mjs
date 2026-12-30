// Places where nobody shoots, read by the game (src/main.ts: no firing or throwing there, and a
// notice) and the server (server/game.mjs: no hits, rockets, grenades or blast damage in or out).
// The school grounds in Smetlede: the outline round its buildings, fences and playground
// (src/data/village.json), 1.5 m wider. And beside them the hall Veerleheem with its court (shared/lanHall.mjs), as wide:
// a LAN party with families in it. Points are game metres, x and z. The first stays the school's.

export const NO_SHOOT = [
  {
    id: 'school',
    poly: [[446, -792.1], [447.5, -800.8], [448.3, -805.3], [454.7, -832], [460, -843.3], [463.7, -844.1], [469, -845], [482.7, -844.4], [491.4, -839.9], [487.9, -786.7], [470.6, -787.2]],
  },
  {
    id: 'hall',
    poly: [[487.5, -802.8], [497.6, -801.4], [504.6, -799.7], [505.4, -803.1], [511.9, -801.5], [520.8, -837], [509.7, -839.8], [491.2, -842.2]],
  },
];

/** The no-shooting zone at (x, z), or null. */
export function noShoot(x, z) {
  for (const zone of NO_SHOOT) {
    let inside = false;
    const p = zone.poly;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
    }
    if (inside) return zone;
  }
  return null;
}
