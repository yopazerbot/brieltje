"""What the night shift wears and carries, as shapes (tools/crowd_ward.py puts them on). Runs in Blender.

Built on the beach crew's helpers (tools/beach_form.py). No sign of a real service on anything: a heartbeat line instead.
"""
import math

import numpy as np
from mathutils import Vector

import beach_form as form
from beach_form import grid, joined, outward, smooth, strap, tube, turned, unit

# A heartbeat as a monitor draws it: along 0 to 1, up -1 to 1
BEAT = ((0.0, 0.0), (0.2, 0.0), (0.27, 0.16), (0.34, 0.0), (0.4, -0.12), (0.47, 1.0), (0.56, -0.62), (0.63, 0.0), (0.72, 0.22), (0.8, 0.0), (1.0, 0.0))


def beat(at, long, high, wide, thick=0.0014):
    """A heartbeat line laid on something: `at(x, y)` gives the point there and its way out, for x and y in metres from its middle."""
    P, N = zip(*(at((x - 0.5) * long, y * high) for x, y in BEAT))
    return strap(np.array(P), np.array(N), wide, thick)


def slab(rows, thick):
    """A flat thing with an outline: `rows` of points across it (all as many), and its back `thick` behind them. `rows` lie in the
    plane x, z; its front looks to -y."""
    front = np.array(rows, float)
    m, n = front.shape[:2]
    P = np.concatenate([front.reshape(-1, 3), front.reshape(-1, 3) + [0, thick, 0]])
    faces = grid(m, n, False)
    rim = [(0, c) for c in range(n)] + [(r, n - 1) for r in range(1, m)] + [(m - 1, c) for c in range(n - 2, -1, -1)] + [(r, 0) for r in range(m - 2, 0, -1)]
    rim = [r * n + c for r, c in rim]
    faces = faces + [[m * n + i for i in f] for f in faces] + [[a, b, m * n + b, m * n + a] for a, b in zip(rim, rim[1:] + rim[:1])]
    c = P.mean(0)
    out = []
    for k, f in enumerate(faces):
        p = P[f]
        q = np.cross(p[1] - p[0], p[2] - p[0])
        want = np.array([0, -1.0, 0]) if k < (m - 1) * (n - 1) else np.array([0, 1.0, 0]) if k < 2 * (m - 1) * (n - 1) else p.mean(0) - c
        out.append(f if q @ want >= 0 else f[::-1])
    return P, out


def disc(c, way, r, deep, seg=12):
    """A round flat thing: its side and its two ends, looking `way`."""
    n = unit(way)
    u = unit(np.cross(n, (0.3, 0.1, 1.0)))
    v = np.cross(n, u)
    a = np.arange(seg) * 2 * math.pi / seg
    ring = np.cos(a)[:, None] * u * r + np.sin(a)[:, None] * v * r
    c = np.asarray(c, float)
    P = np.concatenate([c + ring, c + ring + n * deep, [c, c + n * deep]])
    faces = grid(2, seg, True) + [[i, (i + 1) % seg, 2 * seg] for i in range(seg)] + [[seg + i, seg + (i + 1) % seg, 2 * seg + 1] for i in range(seg)]
    return P, outward(P, faces, c + n * deep / 2)


# ---- On a head.
def face_mask(h, across=13, rows=6, drop=0.0, off=0.006):
    """A surgical mask over nose, mouth and chin, with its pleats; its loops run to behind the ears. `drop`: so much lower, for one
    that was pulled down. The mask, and the two loops."""
    top, low = h.eye[2] - 0.022 - drop, h.eye[2] - 0.112 - drop
    turn = np.linspace(-1.12, 1.12, across)
    t = np.linspace(0, 1, rows)
    P = np.zeros((rows, across, 3))
    for i, q in enumerate(t):
        for j, a in enumerate(turn):
            z = top + (low - top) * q
            z += (0.012 * math.exp(-((a / 0.3) ** 2)) if q < 0.5 else 0) * (1 - q) * 1.6 - 0.010 * abs(a / 1.12) ** 2 * (1 - q) + 0.018 * abs(a / 1.12) ** 2 * q
            way = np.array([math.sin(a), -math.cos(a), 0.0])
            c = np.array([0.0, h.c[1], z])
            hit = h.bald.ray_cast(Vector(c + way * 0.4), Vector(-way), 0.4)
            far = 0.4 - hit[3] if hit[0] is not None else 0.0
            P[i, j] = c + way * far
            P[i, j, 2] = z
    c = np.array([0.0, h.c[1], 0.0])
    r = np.linalg.norm((P - c)[..., :2], axis=2)
    # Cloth over a nose and a chin: tight between them, never in.
    nose = r[: max(2, rows // 2 + 1)].max(0)
    for i in range(rows):
        r[i] = np.maximum(r[i], nose * (1 - 0.10 * abs(i / (rows - 1) - 0.45) ** 2) - 0.012)
    for _ in range(3):
        p = np.pad(r, ((1, 1), (1, 1)), "edge")
        r = np.maximum(r, 0.4 * r + 0.15 * (p[1:-1, :-2] + p[1:-1, 2:] + p[:-2, 1:-1] + p[2:, 1:-1]))
    pleat = 0.0022 * np.where(np.arange(rows) % 2 == 1, 1, 0)[:, None] * (1 - (np.abs(turn) / 1.12) ** 4)
    r = r + off + (pleat if rows > 4 else 0)
    way = np.stack([np.sin(turn), -np.cos(turn)], 1)
    P[..., :2] = c[:2] + way[None] * r[..., None]
    Q = P.reshape(-1, 3)
    faces = outward(Q, grid(rows, across, False), lambda p: np.array([0, h.c[1], p[2]]))
    loops = []
    for g, j in ((1, across - 1), (-1, 0)):
        for i, up in ((0, h.ear_top - 0.012), (rows - 1, h.ear_low + 0.008)):
            a, b = P[i, j], np.array([g * (h.wide + 0.001), h.ear_y + 0.012, up])
            m = (a + b) / 2 + np.array([g * 0.007, 0, 0])
            loops.append(tube([a, m, b], 0.0016, 4, ends=False))
    return (Q, faces), joined(*loops)


def theatre_cap(h, across=24, rows=7, puff=0.018):
    """A surgeon's cap of cloth: over the ears' tops, a little too big, tied behind. The cap, and its two ends."""
    brow, side, nape = h.rise(h.eye[2] + 0.050, h.front), math.atan2(h.ear_top - 0.006 - h.c[2], max(0.02, h.wide)), h.rise(h.ear_top - 0.045, h.back)
    low = lambda a: np.interp(a, (0, 0.6, 1.3, 1.9, math.pi), (brow, brow - 0.02, side, side - 0.06, nape))
    ways, a = h.ways(low, across, rows)
    k = np.linspace(0, 1, rows)[:, None]
    r = h.reach(ways, 0.006) + puff * np.sin(np.pi * np.clip(k * 1.15, 0, 1)) * (1 + 0.35 * np.sin(3 * a + 0.6)[None] * (1 - k))
    for _ in range(2):
        p = np.pad(r, ((1, 1), (0, 0)), "edge")
        r = np.maximum(r, 0.5 * r + 0.125 * (np.roll(r, 1, 1) + np.roll(r, -1, 1) + p[:-2] + p[2:]))
    r[-1] = r[-1].mean()
    co = (h.c + ways * r[..., None])[:-1].reshape(-1, 3)
    n = len(co)
    co = np.concatenate([co, h.c + ways[-1, :1] * r[-1, 0]])
    faces = grid(rows - 1, across, True) + [[n - across + i, n - across + (i + 1) % across, n] for i in range(across)]
    at = co[0]  # behind, at its lower edge
    ends = [strap([at + np.array([0.004 * g, 0.004, 0.012]), at + np.array([0.022 * g, 0.014, -0.006]), at + np.array([0.030 * g, 0.010, -0.05 - 0.012 * g])], [(0, 1, 0.1)] * 3, 0.011) for g in (1, -1)]
    return (co, outward(co, faces, h.c)), joined(*ends)


def nurse_cap(h, across=20, lift=0.0, tilt=-0.34, wide=0.072, high=0.058, fine=1):
    """A nurse's cap from an old film: a stiff crown, closed on top, its front folded up into a broad panel that ends in a point at each
    side; on top of the hair and tipped back. The cap, that panel's upper edge, and how to lay something on its front (`at(x, y)`:
    metres along it, metres above its middle)."""
    a = np.arange(across) * 2 * math.pi / across
    way = np.stack([np.sin(a), -np.cos(a) * 0.86], 1)
    front = smooth(-0.8, 0.9, np.cos(a))
    top_ = high * (0.52 + 0.36 * front)
    rows = [(wide, 0 * front), (wide * 1.03, top_ * 0.62), (wide * 0.99, top_), (wide * 0.60, top_ * 0.62 + high * 0.42)]
    co = np.concatenate([np.column_stack([way * r, z]) for r, z in rows] + [[(0, 0, high * 0.86)]])
    n = len(co) - 1
    T, o = turned(x=tilt), np.array([0, h.c[1] - 0.026, h.top - 0.018 + lift])
    put = lambda p: np.asarray(p, float) @ T.T + o
    P = put(co)
    faces = outward(P, grid(4, across, True) + [[n - across + i, n - across + (i + 1) % across, n] for i in range(across)], put((0, 0, high * 0.3)))
    b = np.linspace(-1.95, 1.95, 15 if fine else 9)
    tall = high * (0.30 + 0.74 * np.cos(np.clip(b / 1.95, -1, 1) * math.pi / 2) ** 0.7)
    out = np.stack([np.sin(b), -np.cos(b) * 0.86], 1)
    lines = [np.column_stack([out * (wide * 1.03 + 0.003 + lean), z]) for lean, z in ((0.0, 0.05 * high + 0 * b), (0.005, tall * 0.5), (0.013, tall), (0.010, tall), (0.002, tall * 0.5))]
    panel, mid = put(np.concatenate(lines)), put(np.column_stack([out * (wide * 1.03 + 0.0065), tall * 0.5]))
    faces = faces + [[i + len(P) for i in f] for f in outward(panel, grid(5, len(b), False), lambda p: mid[np.linalg.norm(mid - p, axis=1).argmin()])]
    P = np.concatenate([P, panel])

    def at(x, y):
        q = x / (wide * 1.1)
        z = high * 0.52 + y
        r = wide * 1.03 + 0.0062 + 0.012 * z / high
        return put((math.sin(q) * r, -math.cos(q) * r * 0.86, z)), T @ unit((math.sin(q), -math.cos(q), -0.1))
    edge = tube(put(lines[2] - [0, 0, 0.001]), 0.0027, 4) if fine else None
    return (P, faces), edge, at


def lamp(h, tree, up=0.060, r=0.021, fine=1):
    """A surgeon's head lamp: its band round the cap, the lamp in front, the glass."""
    seg = 12 if fine else 7
    z = lambda t: h.eye[2] + up + 0.012 * math.sin(math.pi * t)
    P, N = form.round_the_head(h, (h.bald, tree), z, 0.0, 2 * math.pi, 26 if fine else 12, 0.002)
    band = strap(P, N, 0.020, 0.003)
    c, d = P[0] + np.array([0, -0.004, 0.002]), unit((0, -1.0, -0.22))
    box = disc(c, d, r * 0.82, 0.012, seg)
    rows = [(r, 0.010), (r * 1.12, 0.030), (r * 1.12, 0.040), (r * 0.94, 0.040), (r * 0.9, 0.034)]
    u = unit(np.cross(d, (0, 0, 1.0)))
    v = np.cross(u, d)
    a = np.arange(seg) * 2 * math.pi / seg
    co = np.concatenate([c + d * q + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v) * k for k, q in rows])
    hood = (co, outward(co, grid(3, seg, True), c + d * 0.02) + [f if np.cross(co[f[1]] - co[f[0]], co[f[2]] - co[f[0]]) @ d >= 0 else f[::-1] for f in [[2 * seg + i for i in f] for f in grid(3, seg, True)]])
    glass = disc(c + d * 0.030, d, r * 0.92, 0.004, seg)
    return band, joined(box, hood), glass


def head_mirror(h, trees, up=0.062, r=0.034, fine=1):
    """A doctor's round mirror from an old film, folded up on its band."""
    z = lambda t: h.eye[2] + up + 0.012 * math.sin(math.pi * t)
    P, N = form.round_the_head(h, trees, z, 0.0, 2 * math.pi, 24 if fine else 11, 0.002)
    band = strap(P, N, 0.017, 0.0026)
    c, d = P[0] + np.array([0.0, -0.010, 0.018]), unit((0, -1.0, 0.36))
    return band, disc(c, d, r, 0.004, 18 if fine else 9), disc(c + d * 0.0034, d, r * 0.2, 0.0016, 8 if fine else 5)


# ---- In a hand, on a chest, on a foot.
def held(T, o, axis, edge):
    """Puts a thing made along +z (its front to -y) into a hand: `o` the middle of the grip, `axis` its way out past the thumb."""
    z = unit(axis)
    y = np.asarray(edge, float)
    y = -unit(y - z * (y @ z))
    R = np.stack([np.cross(y, z), y, z], 1)
    return lambda p: (np.asarray(p, float) * T) @ R.T + np.asarray(o, float)


def cleaver(r, fine=1):
    """A butcher's cleaver as a cartoon has it: broad, notched, with a hole. Its blade, its handle, its rivets and the hole; along +z."""
    seg = 9 if fine else 6
    side, foot = form.lathe([(r * 0.95, -0.075), (r * 1.12, -0.066), (r, -0.03), (r * 0.92, 0.03), (r * 1.02, 0.062), (r * 0.8, 0.068)], seg, lambda a: 1 - 0.18 * abs(math.sin(a)))
    n = len(side)
    side = np.concatenate([side, [(0, 0, -0.079)]])
    handle = (side, outward(side, foot + [[(i + 1) % seg, i, n] for i in range(seg)], (0, 0, 0)))
    # The blade: its back straight (at x = -0.026), its edge at x = 0.075 with notches.
    z = np.array([0.062, 0.09, 0.118, 0.124, 0.130, 0.17, 0.205, 0.211, 0.217, 0.25]) if fine else np.array([0.062, 0.12, 0.25])
    deep = np.array([0.026, 0.071, 0.0735, 0.064, 0.0735, 0.075, 0.074, 0.066, 0.074, 0.070]) if fine else np.array([0.026, 0.073, 0.071])
    back = np.where(z < 0.07, -0.014, -0.026)
    across = [np.column_stack([back, np.zeros(len(z)), z]), np.column_stack([deep - 0.016, np.zeros(len(z)), z]), np.column_stack([deep, np.full(len(z), 0.0016), z])]
    blade = slab(across, 0.0036)
    P = blade[0]
    m = len(z)
    P[3 * m + 2 * m:, 1] = 0.002  # ground to an edge
    dots = joined(*(disc((0, -r * 0.8, q), (0, -1, 0), 0.0042, 0.003, 6) for q in (-0.035, 0.015)), *(disc((0, r * 0.8, q), (0, 1, 0), 0.0042, 0.003, 6) for q in (-0.035, 0.015))) if fine else None
    hole = joined(disc((-0.008, -0.0006, 0.226), (0, -1, 0), 0.0085, 0.0004, 10), disc((-0.008, 0.0042, 0.226), (0, 1, 0), 0.0085, 0.0004, 10)) if fine else None
    return blade, handle, dots, hole


def syringe(r, fine=1):
    """A syringe far too big: 0.6 m from its plunger to its point. Barrel, what is in it, dark parts (rings, marks), steel; along +z."""
    seg = 12 if fine else 7
    low, high = -0.115, 0.165  # the barrel's ends: a hand holds it a little below its middle
    ring = lambda rows: form.lathe(rows, seg)
    clear = ring([(r, 0.075), (r, high), (r * 0.62, high + 0.016), (r * 0.36, high + 0.022), (r * 0.36, high + 0.04)])
    fluid = ring([(r * 1.004, low), (r * 1.004, 0.075)])
    ends = [disc((0, 0, low - 0.008), (0, 0, 1), r * 1.42, 0.008, seg), disc((0, 0, -0.255), (0, 0, 1), r * 1.15, 0.009, seg)]
    rod = tube([(0, 0, -0.247), (0, 0, low - 0.004)], r * 0.36, 6 if fine else 4, ends=False)
    marks = []
    for q in np.linspace(low + 0.03, high - 0.02, 8) if fine else ():
        long = 0.62 if len(marks) % 2 else 0.95
        a = np.linspace(-long / 2, long / 2, 4)
        P = np.column_stack([np.sin(a) * r * 1.012, -np.cos(a) * r * 1.012, np.full(4, q)])
        marks.append(strap(P, np.column_stack([np.sin(a), -np.cos(a), 0 * a]), 0.0035, 0.0006))
    seal = ring([(r * 1.012, 0.070), (r * 1.012, 0.082)])
    steel = [tube([(0, 0, high + 0.036), (0, 0, high + 0.12), (0, 0, high + 0.19)], [r * 0.13, r * 0.11, r * 0.012], 6 if fine else 4, ends=False), ring([(r * 0.44, high + 0.024), (r * 0.44, high + 0.046), (r * 0.12, high + 0.052)])]
    fix = lambda s: (s[0], outward(s[0], s[1], lambda p: np.array([0, 0, p[2] - 0.001])))
    return fix(clear), fix(fluid), joined(*ends, rod), joined(fix(seal), *marks), joined(steel[0], fix(steel[1]))


def drip_bag(c, wide=0.062, high=0.098, deep=0.017, fine=1):
    """A drip bag that hangs by its top: the bag, what is left in it, its white ends."""
    m, n = (7, 7) if fine else (4, 4)
    rows = []
    for z in np.linspace(1, -1, m):
        w = wide * (1 - 0.16 * smooth(0.55, 1.0, abs(z)))
        rows.append([(x * w, -deep * math.sqrt(max(0.0, 1 - 0.94 * x * x)) * math.sqrt(max(0.0, 1 - 0.9 * z * z)) - 0.001, z * high) for x in np.linspace(-1, 1, n)])
    F = np.array(rows).reshape(-1, 3)
    P = np.concatenate([F, F * [1, -1, 1]])
    faces = outward(P, grid(m, n, False), (0, 0.05, 0)) + outward(P, [[m * n + i for i in f] for f in grid(m, n, False)], (0, -0.05, 0))
    wet = [P[f].mean(0)[2] < -0.1 * high for f in faces]
    top = slab([[(x, -0.0035, z) for x in (-0.026, 0.026)] for z in (high * 0.98, high + 0.014)], 0.007)
    port = tube([(0.0, 0, -high * 0.95), (0.0, 0, -high - 0.026)], 0.0075, 6 if fine else 4)
    c = np.asarray(c, float)
    return (P + c, faces, wet), (joined(top, port)[0] + c, joined(top, port)[1])


def round_a_limb(tree, a, b, ts, many, out, reach=0.14):
    """A tube round an arm or a leg from `a` to `b`: at each of `ts` (0 at a, 1 at b) a ring, `out` metres off it. Points, faces, and
    each ring's middle."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    n = unit(b - a)
    u = unit(np.cross(n, (0.0, 1.0, 0.0)))
    v = np.cross(n, u)
    turn = np.arange(many) * 2 * math.pi / many
    rings, mids = [], []
    for i, t in enumerate(ts):
        c, r = a + (b - a) * t, []
        for w in np.cos(turn)[:, None] * u + np.sin(turn)[:, None] * v:
            hit = tree.ray_cast(Vector(c + w * reach), Vector(-w), reach)
            r.append(reach - hit[3] if hit[0] is not None else 0.03)
        r = form.spanned(np.array(r), turn, reach) + (out[i] if hasattr(out, "__len__") else out)
        rings.append(c + (np.cos(turn)[:, None] * u + np.sin(turn)[:, None] * v) * r[:, None])
        mids.append(c)
    P, M = np.concatenate(rings), np.array(mids)
    return P, outward(P, grid(len(ts), many, True), lambda p: M[np.linalg.norm(M - p, axis=1).argmin()]), M


def flat_shoe(s, along, line):
    """A closed shoe cut open over the instep. `along(P)`: how far along the foot points are, 0 at the heel; `line`: how high it is there."""
    s = form.split(s, s.co[:, 2] - np.interp(along(s.co), *zip(*line)), "shoe")
    return form.packed(s.of(n for n, a in enumerate(s.marks["shoe"]) if a))
