"""What lies on and hangs under a roof of clay tiles, for every hand-made house's file of fine parts: ridge and hip tiles, the
course over the gutter with its wave, edge tiles up a gable, half-round gutters on their hooks, lead laid in steps, vent
tiles, bricks set on the slant. Built into the kit of tools/garden_things.py, which says how things are drawn and written:

  from roof_things import *      (it brings garden_things with it)
  ridge_tiles((u, v, y), (u, v, y))

Places are in the house's frame, (u, v, y): along the front, into the house, over the floor. The roof itself is one flat sheet a
slope, its tiles drawn by the shader (web/src/world/pantiles.ts): these pieces stand where one sees its edges against the sky.
"""
from contextlib import contextmanager

from garden_things import *  # noqa: F403 (the kit `k` and what goes with it)
from garden_things import MATS, TAU, k, math, np, unit

MATS.update({
    "tile": ("#796b62", "stone", .86, 0), "tile_dark": ("#685a52", "stone", .88, 0), "tile_pale": ("#86776c", "stone", .86, 0), "tile_moss": ("#665f53", "stone", .92, 0),
    "ridge": ("#6d6359", "stone", .9, 0), "ridge_moss": ("#645d4d", "stone", .95, 0), "ridge_dark": ("#5a5048", "stone", .9, 0), "bedding": ("#4c4938", "stone", 1, 0),
    "edge": ("#7f6c64", "stone", .85, 0), "edge_dark": ("#6b5a53", "stone", .85, 0), "edge_pale": ("#8e7c73", "stone", .85, 0),
    "zinc": ("#3d3c3a", "plain", .5, 0), "hook": ("#1c1c1c", "plain", .55, 0), "lead": ("#918e87", "stone", .7, 0), "lead_pale": ("#a5a29b", "stone", .66, 0), "dark": ("#15120f", "plain", 1, 0),
    "brick": ("#7d6a60", "stone", .9, 0), "brick_dark": ("#64544d", "stone", .9, 0), "brick_pale": ("#928074", "stone", .92, 0), "brick_white": ("#b0a594", "stone", .92, 0),
})
TILES, RIDGE, EDGE, BRICKS = ("tile", "tile", "tile_dark", "tile_pale", "tile"), ("ridge", "ridge", "ridge_moss", "ridge_dark"), ("edge", "edge", "edge_dark", "edge_pale"), ("brick", "brick", "brick_dark", "brick_pale", "brick_white")
own = np.random.default_rng(17)  # numbers of its own: a tile more here changes nothing in the garden
pick = lambda mats: mats[own.integers(len(mats))]
near = lambda s: float(own.uniform(-s, s))


def at3(p):
    """A place (u, v, y) as the kit has it: x, y up, z."""
    return np.array([p[0], p[2], p[1]], float)


@contextmanager
def axes(p, ex, ey, ez):
    """Build in axes of its own: from p (as the kit has it), its x, y and z along ex, ey and ez."""
    was, m = k.m, np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = ex, ey, ez, p
    k.m = was @ m
    try:
        yield
    finally:
        k.m = was


def moulding(profile, x0, x1, mat, hard=.6):
    """An outline of (z, y) points drawn from x0 to x1; its outside is up as it runs along +z, and +z as it runs down. Corners
    sharper than `hard` (radians) stay sharp."""
    pr = np.asarray(profile, float)
    seg = np.diff(pr, axis=0)
    sn = unit(np.stack([-seg[:, 1], seg[:, 0]], 1))
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(seg, axis=1))])
    xs = np.linspace(x0, x1, max(1, math.ceil(abs(x1 - x0) / 6)) + 1)
    P, N, T, F = [], [], [], []
    for i, a in enumerate(sn):
        for end in (0, 1):
            j = i + (1 if end else -1)
            nn = unit(a + sn[j]) if 0 <= j < len(sn) and math.acos(float(np.clip(a @ sn[j], -1, 1))) < hard else a
            for x in xs:
                P.append((x, pr[i + end][1], pr[i + end][0]))
                N.append((0, nn[1], nn[0]))
                T.append((x, run[i + end]))
        b, n = 2 * i * len(xs), len(xs)
        for q in range(n - 1):
            F += [(b + q, b + q + 1, b + n + q + 1), (b + q, b + n + q + 1, b + n + q)]
    k.add(P, N, T, F, mat)


def arch(x0, x1, r0, r1, mat, down=0.0, half=1.75, n=8):
    """Part of a round, along x: r0 at x0, r1 at x1, its middle `down` under the line, `half` radians to either side of the top."""
    t = np.linspace(-half, half, n + 1)
    P = [(x, r * math.cos(a) - down, r * math.sin(a)) for x, r in ((x0, r0), (x1, r1)) for a in t]
    k.add(P, [(0, math.cos(a), math.sin(a)) for _ in (0, 1) for a in t], [(x, r0 * a) for x in (x0, x1) for a in t],
          [f for i in range(n) for f in ((i, i + 1, n + 2 + i), (i, n + 2 + i, n + 1 + i))], mat)


def line_axes(a, b):
    """Along a line between two places: how long it is, its way, up and across."""
    a, b = at3(a), at3(b)
    ex = unit(b - a)
    ez = unit(np.cross(ex, (0, 1, 0)))
    return float(np.linalg.norm(b - a)), a, ex, np.cross(ez, ex), ez


def ridge_tiles(a, b, r=.112, step=.36, mats=RIDGE, bed=True):
    """Half-round tiles from a to b along a ridge or a hip, each with its collar over the last one's end, in a bed of mortar."""
    L, p, ex, ey, ez = line_axes(a, b)
    n = max(1, round(L / step))
    with axes(p, ex, ey, ez):
        if bed:
            for s in (-1, 1):
                line = [(s * (r - .012), -.028), (s * (r + .035), -.075)]
                moulding(line if s > 0 else line[::-1], 0, L, "bedding")
        for i in range(n):
            mat, long = pick(mats), L / n
            with k.at(L * i / n, .012 + near(.004), near(.004), roll=near(.5)):
                arch(-.012, .042, r + .013, r + .015, mat, .035)
                arch(.042, .052, r + .015, r, mat, .035)
                arch(.052, long, r, r - .003, mat, .035)
                t = np.linspace(-1.75, 1.75, 9)  # the end of its collar
                P = [(-.012, q * math.cos(w) - .035, q * math.sin(w)) for q in (r + .013, r - .012) for w in t]
                k.add(P, [(-1, 0, 0)] * 18, [(0, 0)] * 18, [f for j in range(8) for f in ((j, j + 1, 10 + j), (j, 10 + j, 9 + j))], mat)


def ridge_end(a, b, r=.122, mat="ridge_dark"):
    """The round piece that closes a ridge at a, seen along it."""
    _, p, ex, ey, ez = line_axes(a, b)
    with axes(p, ez, -ex, ey):
        k.lathe([(r, -.06), (r, .006), (r - .02, .024), (r * .55, .034), (0, .036)], mat, 20, z=-.026, hard=.7)


def pan_course(a, b, up, start=0.0, way=1, wide=.23, long=.2966, roll=.042, mats=TILES, out=.028):
    """The course of pantiles over the gutter, from a to b along the eaves: their wave in profile, each end as thick as a tile. `up`:
    the slope's own way (u, v, y); `start`: metres along the eaves, as the roof's sheet counts them (pantiles.ts), at a, which
    grow (way 1) or shrink (-1) towards b: the rolls stand on those that are drawn."""
    p, q, ey = at3(a), at3(b), unit(at3(up))
    L, ex = float(np.linalg.norm(q - p)), unit(q - p)
    ez = unit(np.cross(ex, ey))
    ez = ez if ez[1] > 0 else -ez
    wave = lambda s: (.5 - .5 * math.cos(TAU * s)) ** 1.5
    cuts, s = [0.0], start / wide
    edge = (math.floor(s + .13) + 1 - .13 - s) * wide if way > 0 else (s + .13 - math.floor(s + .13)) * wide  # where the first tile ends
    while edge < L - .01:
        cuts.append(edge)
        edge += wide
    cuts.append(L)
    with axes(p, ex, ey, ez):
        for x0, x1 in zip(cuts, cuts[1:]):
            n = max(2, round(8 * (x1 - x0) / wide))
            xs = np.linspace(x0, x1, n + 1)
            h = [roll * wave((start + way * x) / wide) for x in xs]
            mat, dy, dz = pick(mats), near(.006), near(.002)
            P, N, T = [], [], []
            slope = [(h[min(i + 1, n)] - h[max(i - 1, 0)]) / (xs[min(i + 1, n)] - xs[max(i - 1, 0)]) for i in range(n + 1)]
            for y, lift in ((-out + dy, .017), (long, .002)):
                for i, x in enumerate(xs):
                    P.append((x, y, h[i] * (1 if y < 0 else .8) + lift + dz))
                    N.append((-slope[i], -.05, 1))
                    T.append((x, y))
            F = [f for i in range(n) for f in ((i, i + 1, n + 2 + i), (i, n + 2 + i, n + 1 + i))]
            k.add(P, N, T, F, mat)
            for y0, y1, n3, m in ((-out + dy, -out + dy, (0, -1, 0), mat), (-out + dy, .05, (0, -.3, -1), "dark")):  # its end, and under it
                P = [(x, y0, h[i] + .017 + dz) for i, x in enumerate(xs)] if m == mat else [(x, y0, h[i] - .001 + dz) for i, x in enumerate(xs)]
                P += [(x, y0, h[i] - .001 + dz) for i, x in enumerate(xs)] if m == mat else [(x, y1, h[i] * .5 - .012) for i, x in enumerate(xs)]
                k.add(P, [n3] * len(P), [(q[0], q[2]) for q in P], F, m)


def roll_edge(a, b, step=.2966, r=.036, mats=TILES):
    """Up a gable where the pantiles themselves end: a roll a course, each lying over the one below."""
    L, p, ex, ey, ez = line_axes(a, b)
    n = max(1, round(L / step))
    with axes(p, ex, ey, ez):
        for i in range(n):
            x0, x1 = L * i / n - .03, L * (i + 1) / n
            k.sweep([(x0, .012 + near(.003), 0), (x1, -.012, 0)], r, pick(mats), sides=8)


def edge_tiles(a, b, out, step=.293, tall=.17, mats=EDGE):
    """Flat tiles up a gable's slanting edge, from a (its foot) to b, each a little proud of the one above and over the roof's side.
    `out`: the way the gable looks, (u, v)."""
    p, q = at3(a), at3(b)
    L, ex, o = float(np.linalg.norm(q - p)), unit(q - p), np.array([out[0], 0, out[1]], float)
    ey = unit(np.cross(o, ex))
    ey = ey if ey[1] > 0 else -ey
    n = max(1, round(L / step))
    with axes(p, ex, ey, -o):
        for i in range(n):
            x0, x1, mat = L * i / n, L * (i + 1) / n, pick(mats)
            with k.at(x0, near(.002), 0, turn=1.6 + near(.4), roll=-1.0 + near(.3)):
                k.box(-.022, x1 - x0 + .004, -tall, .034, -.034, -.012, mat, r=.004)
                k.box(-.022, x1 - x0 + .004, .014, .034, -.02, .1, mat, r=.004)
        k.box(0, L, -tall - .012, -tall + .02, -.008, .02, "dark", r=0, skip="+z")  # the shadow under them


def gutter(a, b, out, r=.065, every=.46, mat="zinc", hook="hook"):
    """A half-round gutter from a to b (its upper back edge), `out` the way from the wall (u, v), on hooks with a turned-up end."""
    p, q = at3(a), at3(b)
    L, ex, ez = float(np.linalg.norm(q - p)), unit(q - p), np.array([out[0], 0, out[1]], float)
    t = np.linspace(0, math.pi, 9)
    ring = [(r - r * math.cos(w), -r * math.sin(w)) for w in t]
    with axes(p, ex, (0, 1, 0), ez):
        moulding(ring[::-1], 0, L, mat, hard=.9)
        k.sweep([(0, .002, 2 * r), (L, .002, 2 * r)], .0085, mat, sides=6)
        k.quad((0, -.03, .012), (L, 0, 0), (0, 0, 2 * r - .024), (0, 1, 0), "dark")
        for x in (0, L):  # its ends
            P = [(x, y, z) for z, y in ring]
            k.add(P, [(1 if x else -1, 0, 0)] * 9, [(z, y) for z, y in ring], [(0, i, i + 1) for i in range(1, 8)], mat)
        n = max(1, round(L / every))
        for i in range(n):
            x = L * (i + .5) / n
            hoop = [(z + (z - r) * .055, y * 1.055 - .001) for z, y in ring]
            moulding(hoop[::-1], x - .0125, x + .0125, hook, hard=.9)
            k.box(x - .0125, x + .0125, -.004, .004, -.05, .02, hook, r=0)
            k.sweep([(x, -.004, 2 * r + .006), (x, .02, 2 * r + .014), (x, .036, 2 * r + .006)], .007, hook, sides=5)


def clamps(u, v, ys, half, out, mat="hook"):
    """Straps round a square downpipe at the heights `ys`; `half`: its half sizes along u and v."""
    a, b = half
    for y in ys:
        k.box(u - a - .005, u + a + .005, y - .014, y + .014, v - b - .005, v + b + .005, mat, r=.003)
        k.box(u - a * .3, u + a * .3, y - .008, y + .008, v - (b + .02) * (out[1] > 0), v + (b + .02) * (out[1] < 0), mat, r=0)


def stepped_lead(line, wide, over, step=.27, mats=("lead", "lead", "lead_pale")):
    """Lead laid in steps along a slope: `line` its two ends on the tiles (u, v, y), `wide` how far it reaches to `over` (a way, (u, v, y))."""
    a, b = at3(line[0]), at3(line[1])
    L, ex, w = float(np.linalg.norm(b - a)), unit(b - a), unit(at3(over))
    n3 = np.cross(ex, w)
    n3 = n3 if n3[1] > 0 else -n3
    n = max(1, round(L / step))
    with axes(a, ex, n3, w):
        for i in range(n):
            z1 = wide * (1 + near(.09))
            with k.at(L * i / n, roll=-1.6 + near(.6)):  # against what stands there, then out over the tiles
                moulding([(.006, .1), (.006, .03), (z1 * .45, .022 + near(.004)), (z1, .012 + near(.005))], -.03, L / n, pick(mats))


def vent_tile(p, up):
    """A vent among the tiles: a small hood of clay with a dark mouth down the slope. `up`: the slope's way (u, v, y)."""
    ey = unit(at3(up))
    ex = unit(np.cross(ey, (0, 1, 0)))
    ez = np.cross(ex, ey)
    ez = ez if ez[1] > 0 else -ez
    with axes(at3(p), ey, ez, ex):
        arch(-.09, .1, .062, .02, "tile_dark", .012, 1.5, 8)
        t = np.linspace(-1.5, 1.5, 9)
        k.add([(-.088, -.012, 0), *[(-.088, .056 * math.cos(w) - .012, .056 * math.sin(w)) for w in t]], [(-1, .2, 0)] * 10, [(0, 0)] * 10, [(0, i, i + 1) for i in range(1, 9)], "dark")


def teeth(ring, y, tall=.052, wide=.068, step=.098, mats=BRICKS):
    """A row of bricks set on the slant under a corbel, their corners out ("mouse teeth"): round a ring of (u, v), at height y."""
    for a, b in zip(ring, ring[1:] + ring[:1]):
        L = math.dist(a, b)
        n = max(1, round(L / step))
        for i in range(n):
            f = (i + .5) / n
            with k.at(a[0] + (b[0] - a[0]) * f, y, a[1] + (b[1] - a[1]) * f, turn=45 + math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))):
                k.box(-wide / 2, wide / 2, 0, tall, -wide / 2, wide / 2, pick(mats), r=.002)


def slab(p, size, turn=0.0, mat="stone", tip=0.0):
    """A flat stone lying about: its middle (u, v, y), its size (along, across, thick)."""
    with k.at(p[0], p[2], p[1], turn=turn, tilt=tip):
        k.box(-size[0] / 2, size[0] / 2, 0, size[2], -size[1] / 2, size[1] / 2, mat, r=min(.006, size[2] * .3))
