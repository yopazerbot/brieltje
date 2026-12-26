/**
 * The nurseries' young trees in leaf. Their models (tools/nursery.py) are winter's: bare whips and standards, roses cut back,
 * beech in dry brown leaf. From spring to the autumn they get their leaves here, once, as the models come in
 * (world/nursery.ts): small ones hung along the shoots the model has, fewer and larger on the levels further off, so a row keeps
 * its green as it goes away. The beech only turns green. Numbers in, numbers out, for the tests.
 */

/** Per model with bare wood: m above which it carries leaves, how long one is, and how many on the near, the far and the stand-in level. */
const LEAFY: Record<string, { from: number; long: number; count: [number, number, number] }> = {
  Whip1: { from: 0.9, long: 0.09, count: [130, 44, 12] },
  Whip2: { from: 0.8, long: 0.09, count: [130, 44, 12] },
  Standard: { from: 1.75, long: 0.09, count: [150, 50, 14] },
  Maiden: { from: 0.35, long: 0.075, count: [90, 32, 9] },
  Dogwood: { from: 0.18, long: 0.075, count: [130, 44, 12] },
  Rose: { from: 0.12, long: 0.05, count: [46, 18, 6] },
};
/** How much longer a leaf is on each level, so that few cover as much. */
const LONGER = [1, 1.75, 3.4];
/** Linear: a fresh leaf's and an older one's green. */
const YOUNG = [0.15, 0.235, 0.045], OLD = [0.072, 0.125, 0.03];

/** A leaf's outline, along it and to its sides: rounder near by, a lozenge further off. */
const ROUND = [[0, 0], [0.22, -0.8], [0.6, -0.92], [1, 0], [0.6, 0.92], [0.22, 0.8]], LOZENGE = [[0, 0], [0.5, -1], [1, 0], [0.5, 1]];

export interface Shape { position: Float32Array; color: Float32Array; thin: Float32Array; index: Uint32Array }

/** `level`: 0 near, 1 far, 2 the stand-in. The same model in summer; one that keeps its leaves all year comes back as it was. */
export function inLeaf(model: string, level: 0 | 1 | 2, s: Shape): Shape {
  if (model === 'Hedge') {
    const color = Float32Array.from(s.color);
    for (let i = 0; i < color.length; i += 3) {
      const [r, g, b] = [color[i], color[i + 1], color[i + 2]];
      if (r < 1.15 * g || r - b < 0.55 * r) continue; // bark, soil and what is green already
      const k = Math.min(1.3, (0.3 * r + 0.6 * g + 0.1 * b) / 0.13);
      color.set(OLD.map((v) => v * (0.7 + 0.6 * k)), i);
    }
    return { ...s, color };
  }
  const leafy = LEAFY[model];
  if (!leafy) return s;
  // The pieces of its shoots high enough to carry leaves.
  const at = (i: number) => [s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]];
  const shoots: number[] = [];
  for (let t = 0; t + 2 < s.index.length; t += 3) if (Math.max(...[0, 1, 2].map((k) => at(s.index[t + k])[1])) > leafy.from) shoots.push(t);
  if (!shoots.length) return s;
  let seed = 977 + model.length * 131 + model.charCodeAt(model.length - 1) * 17 + level;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = leafy.count[level], outline = level ? LOZENGE : ROUND;
  const position: number[] = [], color: number[] = [], index: number[] = [];
  const first = s.position.length / 3;
  for (let n = 0, tries = 0; n < count && tries < count * 12; tries++) {
    const t = shoots[Math.floor(rand() * shoots.length)];
    // Somewhere along one of its edges.
    const k = Math.floor(rand() * 3), u = rand();
    const a = at(s.index[t + k]), b = at(s.index[t + ((k + 1) % 3)]);
    const p = a.map((v, i) => v + (b[i] - v) * u);
    if (p[1] < leafy.from) continue;
    const turn = rand() * Math.PI * 2, long = leafy.long * LONGER[level] * (0.75 + 0.5 * rand());
    // Out from the shoot and hanging a little; across it, tilted its own way.
    const drop = -0.55 + 0.75 * rand();
    const out = [Math.cos(turn), drop, Math.sin(turn)], l = Math.hypot(...out);
    const across = [-Math.sin(turn), 0.5 * (rand() - 0.5), Math.cos(turn)];
    const wide = long * 0.29, i = first + n * outline.length;
    for (const [along, side] of outline) position.push(...p.map((v, j) => v + (out[j] / l) * long * along + across[j] * wide * side));
    const age = rand(), light = 0.82 + 0.36 * rand();
    for (const [along] of outline) color.push(...YOUNG.map((v, j) => (v + (OLD[j] - v) * age) * light * (0.88 + 0.24 * along)));
    for (let k = 2; k < outline.length; k++) index.push(i, i + k - 1, i + k);
    n++;
  }
  // The last yellow leaves of the autumn are green ones now.
  const was = Float32Array.from(s.color);
  for (let i = 0; i < was.length; i += 3) if (was[i] > 0.2 && was[i + 2] < 0.3 * was[i]) was.set(YOUNG, i);
  const join = (a: Float32Array, b: number[]) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  const all = new Uint32Array(s.index.length + index.length);
  all.set(s.index);
  all.set(index, s.index.length);
  return { position: join(s.position, position), color: join(was, color), thin: join(s.thin, new Array(position.length / 3).fill(0)), index: all };
}
