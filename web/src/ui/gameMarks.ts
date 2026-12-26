/**
 * The games in a café on the minimap (toys/play.ts MARKS): small pictures of what stands there, for whoever is inside. A
 * dart in its board, the balls racked for pool, two rods of table football, a drum, a keyboard, a mirror ball for the party.
 */
export type GameKind = 'darts' | 'pool' | 'kicker' | 'drums' | 'keys' | 'party' | 'dance';
export interface GameMark {
  kind: GameKind;
  x: number;
  z: number;
  /** The floor it stands on */
  y: number;
}

const BACK = 'rgba(16, 22, 50, 0.92)';
const EDGE = '#f2b33d';
const INK = '#fff6e6';

/** One of them round (x, y) on the canvas, `r` px from its middle to its edge; upright, however the map is turned. */
export function gameMark(g: CanvasRenderingContext2D, kind: GameKind, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.scale(r / 10, r / 10);
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.arc(0, 0, 10, 0, Math.PI * 2);
  g.fillStyle = BACK;
  g.fill();
  g.strokeStyle = EDGE;
  g.lineWidth = 1.4;
  g.stroke();
  g.fillStyle = g.strokeStyle = INK;
  const dot = (cx: number, cy: number, by: number, colour = INK) => {
    g.fillStyle = colour;
    g.beginPath();
    g.arc(cx, cy, by, 0, Math.PI * 2);
    g.fill();
  };
  const line = (...p: number[]) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, p[i], p[i + 1]);
    g.stroke();
  };
  if (kind === 'darts') {
    g.lineWidth = 1.3;
    for (const by of [5.8, 3]) {
      g.beginPath();
      g.arc(-0.6, 0.6, by, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = EDGE;
    g.lineWidth = 1.9;
    line(-0.6, 0.6, 5.6, -5.6);
    line(4, -6.2, 4, -4, 6.2, -4); // its flights
  } else if (kind === 'pool') {
    for (let row = 0; row < 3; row++) for (let i = 0; i <= row; i++) dot((i - row / 2) * 4.3, 3.7 - row * 3.7, 1.95, (row + i) % 2 ? EDGE : INK);
  } else if (kind === 'kicker') {
    g.lineWidth = 1.1;
    for (const [at, colour] of [[-2.9, INK], [2.9, EDGE]] as const) {
      g.strokeStyle = INK;
      line(-6.8, at, 6.8, at);
      g.fillStyle = colour;
      for (const k of [-3.2, 2.2]) g.fillRect(k, at - 1.9, 2, 3.8);
    }
    dot(0.4, 0, 1.2);
  } else if (kind === 'drums') {
    g.lineWidth = 1.3;
    g.beginPath();
    g.ellipse(0, 0.6, 5, 2, 0, 0, Math.PI * 2);
    g.moveTo(-5, 0.6);
    g.lineTo(-5, 4.2);
    g.ellipse(0, 4.2, 5, 2, 0, Math.PI, 0, true);
    g.lineTo(5, 0.6);
    g.stroke();
    g.strokeStyle = EDGE;
    line(-1.4, 0, -5.4, -6);
    line(1.4, 0, 5.4, -6);
  } else if (kind === 'keys') {
    g.fillRect(-6.4, -3.6, 12.8, 7.2);
    g.fillStyle = BACK;
    for (const k of [-3.6, -0.4, 2.8]) g.fillRect(k - 0.35, 0, 0.7, 3.6);
    for (const k of [-4.2, -1, 2.2]) g.fillRect(k, -3.6, 1.9, 4.2);
  } else {
    // The mirror ball on its string.
    g.lineWidth = 1.1;
    line(0, -8, 0, -4.6);
    g.beginPath();
    g.arc(0, 0.4, 4.9, 0, Math.PI * 2);
    g.moveTo(-4.9, 0.4);
    g.lineTo(4.9, 0.4);
    g.ellipse(0, 0.4, 2, 4.9, 0, 0, Math.PI * 2);
    g.stroke();
    dot(-1.9, -1.6, 1.3, EDGE);
  }
  g.restore();
}
