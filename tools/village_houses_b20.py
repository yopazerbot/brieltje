"""Hand-made houses among the generated ones, package B20: by the football ground, an old red brick house on the
pavement with its gable under ivy, an old white painted cottage with its gable to the street and a chimney on it, a
house of buff brick below and dark brown brick above under a low hipped roof with a long low wing beside it, and a buff
brick bungalow under a hipped roof of dark tiles.

  blender -b -P tools/village_houses_b20.py -- web/public/models [vh_ivy_red ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b19.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle or window dressing). None is
blurred in those pictures. The backs are seen from nowhere: plain walls with a few windows.
"""
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_kit import *  # noqa: E402,F403  (Snapped, Opening, Roof, the details, the materials, ONLY)

WHITE = "#f1f0eb"


class House(Snapped):  # noqa: F405
    """Snapped, found by the first corner of one wall block of the data (`first`) where a corner is shared by a longer
    ring that is not the house's (a ground cover, the roof of the house behind)."""

    def __init__(self, name, first, front, base, meshes):
        hits = [p for p in VILLAGE["prisms"] if p["m"].startswith("nb_") and p["m"] not in ("nb_roof", "nb_hedge")  # noqa: F405
                and abs(p["p"][0][0][0] - first[0]) < .02 and abs(p["p"][0][0][1] - first[1]) < .02]
        if not hits:
            raise ValueError(f"{name}: no wall block starts at {first}; the data changed, review the house")
        saved = VILLAGE["prisms"]  # noqa: F405
        VILLAGE["prisms"] = [max(hits, key=lambda p: len(p["p"][0]))]  # noqa: F405
        try:
            super().__init__(name, first, front, base, meshes)
        finally:
            VILLAGE["prisms"] = saved  # noqa: F405


def extra(h, first):
    """One more wall block of the data the house stands in for (found by its first corner): its ring, ours."""
    for p in VILLAGE["prisms"]:  # noqa: F405
        r = p["p"][0]
        if p["m"].startswith("nb_") and p["m"] != "nb_roof" and abs(r[0][0] - first[0]) < .02 and abs(r[0][1] - first[1]) < .02:
            if r not in h.replaces:
                h.replaces.append(r)
            return [h.local(q) for q in r]
    raise ValueError(f"{h.name}: no wall block starts at {first}; the data changed, review the house")


def over(ring, y, pad=.05):
    """The height of a flat roof over a plan ring, for top_over's `also`: y in the ring or within `pad` of its edges."""
    def f(u, d):
        if inside(ring, (u, d)):  # noqa: F405
            return y
        for a, b in zip(ring, ring[1:] + ring[:1]):
            t = Vector((b[0] - a[0], b[1] - a[1]))  # noqa: F405
            s = max(0, min(1, ((u - a[0]) * t.x + (d - a[1]) * t.y) / (t.length_squared or 1)))
            if math.dist((u, d), (a[0] + t.x * s, a[1] + t.y * s)) < pad:  # noqa: F405
                return y
        return -99
    return f


def flat_roof(h, ring, y, coping="#a5a29b", top="#3a3a3a"):
    """A flat roof over a plan ring at height y: its top (vh_stone takes the snow) and a coping along every edge."""
    h.poly("vh_stone", [(u, d, y - .02) for u, d in ring], (0, 0, 1), top)
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if math.dist(a, b) > .02:  # noqa: F405
            h.seg("vh_stone", a, b, .28, y, y + .07, coping)


def clip(ring, *fs):
    """The part of a plan ring where every f(p) >= 0 (each f linear)."""
    for f in fs:
        ring = clip_half(ring, f) if ring else ring  # noqa: F405
    return [p for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > .01]  # noqa: F405


def op(s, y, w, hh, mun=None, box=False, **kw):
    """An Opening, and what dresses it: glazing bars (rows, cols) and a roller shutter's box."""
    o = Opening(s, y, w, hh, **kw)  # noqa: F405
    o.mun, o.box = mun, box
    return o


def at(p, y, w, hh, **kw):
    """An opening on the outline's edge nearest the plan point p, centred there."""
    return (p, lambda s, L: op(s, y, w, hh, **kw))


def dress(h, W, N, T, ops):
    for o in ops:
        if getattr(o, "mun", None):
            muntins(h, W, N, T, o, *o.mun)  # noqa: F405
        if getattr(o, "box", False):
            shutter_box(h, W, N, T, o)  # noqa: F405


def nearest_edge(ring, p):
    best = None
    for i, a in enumerate(ring):
        b = ring[(i + 1) % len(ring)]
        ab = Vector((b[0] - a[0], b[1] - a[1]))  # noqa: F405
        L = ab.length
        if L < 1e-6:
            continue
        t = max(0, min(1, ((p[0] - a[0]) * ab.x + (p[1] - a[1]) * ab.y) / (L * L)))
        dist = math.dist(p, (a[0] + ab.x * t, a[1] + ab.y * t))  # noqa: F405
        if best is None or dist < best[0]:
            best = (dist, i, t * L, L)
    return best[1:]


def wall_top(roofs, a, b, also=()):
    """top_over, a roof counted over a wall line that crosses its edge by up to 6 cm (Roof.covers measures its pad
    against an edge of any length, so a wall a few millimetres off a roof's end lost its gable there)."""
    near = []
    for R in roofs:
        def f(u, d, R=R):
            if R.covers(u, d, .02):
                return R.height(u, d)
            for r in (.06, .15, .3):
                for du, dd in ((r, 0), (-r, 0), (0, r), (0, -r)):
                    if R.covers(u + du, d + dd, .02):
                        return R.height(u + du, d + dd)
            return -99
        near.append(f)
    # Roof.covers pads against an edge of any length (the kit's footprint test is not normalised), so a sample a few
    # centimetres off a roof's end can miss every roof: such a sample takes the nearest sample that found one, never
    # the -99 that would drop the wall's top to the ground there.
    pts = top_over([], a, b, also=list(also) + near)  # noqa: F405
    good = [(s, y) for s, y in pts if y > -90]
    if not good:
        raise ValueError(f"wall_top: no roof or flat roof over the wall {tuple(a)} to {tuple(b)}")
    if len(good) < len(pts):
        pts = [(s, y) if y > -90 else (s, min(good, key=lambda q: abs(q[0] - s))[1]) for s, y in pts]
    return pts


def shell(h, roofs, flats, ops, bands, mesh="vh_brick", ring=None, skip=(), bottoms=()):
    """The outer walls along a whole ring (the outline, or one of the `extra` blocks), each up to the highest roof over
    it (pitched or flat), with the openings `ops` (from `at`) on the edges nearest their points. skip: points whose
    nearest edge is a party wall drawn elsewhere; bottoms: (point, y) for an edge that starts at y (over a lower roof)."""
    ring = ring or h.ring
    also = [over(r, y) for r, y in flats]
    per = defaultdict(list)
    for p, make in ops:
        i, s, L = nearest_edge(ring, p)
        per[i].append(make(s, L))
    gone = {nearest_edge(ring, p)[0] for p in skip}
    low = {nearest_edge(ring, p)[0]: y for p, y in bottoms}
    walls = {}
    for i, a in enumerate(ring):
        b = ring[(i + 1) % len(ring)]
        if math.dist(h.snap(a), h.snap(b)) < 1e-3 or i in gone:  # noqa: F405  (an edge that snaps to one corner)
            continue
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()  # noqa: F405
        n = Vector((t.y, -t.x))  # noqa: F405
        mid = Vector(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))  # noqa: F405
        if inside(ring, tuple(mid + n * .05)):  # noqa: F405
            n = -n
        W, N, T = h.wall(a, b, wall_top(roofs, a, b, also=also), per[i], mesh=mesh, bands=bands, bottom=low.get(i), out=tuple(n))  # noqa: F405
        dress(h, W, N, T, per[i])
        walls[i] = (W, N, T)
    return walls


def inner(h, roofs, flats, a, b, y, out, mesh="vh_brick", ops=()):
    """A wall standing over a lower roof (at y) from a to b, facing `out`."""
    W, N, T = h.wall(a, b, wall_top(roofs, a, b, also=[over(r, yy) for r, yy in flats]), list(ops), mesh=mesh, bottom=y - .1, out=out)  # noqa: F405
    dress(h, W, N, T, ops)
    return W, N, T


def gable_d(u0, u1, d0, d1, E, k, ov=.3, oe=(.25, .25), **kw):
    """A pitched roof with its eaves to the street and the back (its ridge along the street), gables at u0 and u1 that
    reach oe out (none where a lower part adjoins: its wall would rise to these eaves)."""
    y = E - k * ov
    return Roof([(u0 - oe[0], d0 - ov), (u1 + oe[1], d0 - ov), (u1 + oe[1], d1 + ov), (u0 - oe[0], d1 + ov)],  # noqa: F405
                [eave((0, d0 - ov), (0, 1), y, k), eave((0, d1 + ov), (0, -1), y, k)], **kw)  # noqa: F405


def gable_u(u0, u1, d0, d1, E, k, ov=.3, oe=.25, **kw):
    """A pitched roof with its gable to the street (its ridge running back), eaves at u0 and u1."""
    y = E - k * ov
    return Roof([(u0 - ov, d0 - oe), (u1 + ov, d0 - oe), (u1 + ov, d1 + oe), (u0 - ov, d1 + oe)],  # noqa: F405
                [eave((u0 - ov, 0), (1, 0), y, k), eave((u1 + ov, 0), (-1, 0), y, k)], **kw)  # noqa: F405


def solar(h, pl, u0, u1, d0, d1, nu, nd, cell="#1c2330", rim="#8d9296", lift=.12):
    """Solar panels on a roof plane `pl` (as tools/village_houses_b4.py): nu by nd panels on a rail over the tiles."""
    y = lambda u, d, e=0.0: at_plane(pl, u, d) + lift + e
    up = (-pl[1], -pl[2], 1)
    ring = [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]
    h.poly("vh_solar", [(u, d, y(u, d, -.015)) for u, d in ring], up, rim)
    for (ua, da), (ub, db) in zip(ring, ring[1:] + ring[:1]):
        mid = ((ua + ub) / 2 - (u0 + u1) / 2, (da + db) / 2 - (d0 + d1) / 2, 0)
        h.poly("vh_solar", [(ua, da, y(ua, da, -.015)), (ub, db, y(ub, db, -.015)), (ub, db, at_plane(pl, ub, db)), (ua, da, at_plane(pl, ua, da))], mid, rim)
    du, dd, g = (u1 - u0) / nu, (d1 - d0) / nd, .025
    for i in range(nu):
        for j in range(nd):
            a, b, c, e = u0 + du * i + g, u0 + du * (i + 1) - g, d0 + dd * j + g, d0 + dd * (j + 1) - g
            h.poly("vh_solar", [(a, c, y(a, c)), (b, c, y(b, c)), (b, e, y(b, e)), (a, e, y(a, e))], up, cell)


from village_houses_kit import at as at_plane  # noqa: E402  (the height of a roof plane; `at` here places openings)


def spot(ring, walls, p):
    """The wall (W, N, T) of the ring's edge nearest the plan point p, and how far along it p lies."""
    i, s, _ = nearest_edge(ring, p)
    return walls[i], s


MATS = {"vh_trim": TRIM, "vh_stone": STONE, "vh_glass": GLASS, "vh_frames_small": SMALL, "vh_metal_small": METAL,  # noqa: F405
        "vh_solar": {"tint": "#ffffff", "rough": .3, "metal": .3}}


def anchors(h, W, s_list, y, color="#2a2624"):
    """Wall anchors of iron, an S on its end, on a barn's wall (W from House.wall)."""
    for s in s_list:
        h.poly("vh_metal_small", [W(s - .03, y - .35, -.025), W(s + .03, y - .35, -.025), W(s + .03, y + .35, -.025), W(s - .03, y + .35, -.025)], None, color)


def lean_to(fp, low_edge, inward, y, k, **kw):
    """A roof of one plane over the plan ring fp: its low eaves on the line through low_edge, rising k toward `inward`."""
    return Roof(fp, [eave(low_edge, inward, y, k)], **kw)  # noqa: F405



def side(h, roofs, flats, a, b, out, mesh, ops=(), bands=()):
    """One outer wall in its own material (a rendered or slate-hung gable), up to the roofs over it."""
    W, N, T = h.wall(a, b, wall_top(roofs, a, b, also=[over(r, y) for r, y in flats]), list(ops), mesh=mesh, bands=bands, out=out)  # noqa: F405
    dress(h, W, N, T, ops)
    return W, N, T


def header(h, W, N, T, s, w, y, color, tall=.22):
    """A course of bricks on end over an opening, a shade apart from the wall."""
    h.wbox(W, N, T, "vh_brick", s - w / 2 - .06, s + w / 2 + .06, y + .02, y + .02 + tall, -.015, 0, color)


def rolled_down(h, W, N, T, s, y, w, hh, color="#d6d6d2"):
    """A roller shutter let down over a window: a pale panel in front of the glass, its slats as fine lines."""
    h.wbox(W, N, T, "vh_trim", s - w / 2 + .02, s + w / 2 - .02, y + .02, y + hh - .02, .045, .065, color)
    k = y + .12
    while k < y + hh - .1:
        h.wbox(W, N, T, "vh_trim", s - w / 2 + .03, s + w / 2 - .03, k - .006, k + .006, .04, .045, "#b9b9b4")
        k += .12


def edge_at(a, b, d):
    """The point at depth d on the plan line a to b."""
    t = (d - a[1]) / (b[1] - a[1])
    return (a[0] + (b[0] - a[0]) * t, d)



def plain_walls(h, ring, top, mesh, bottom=None, ops=None, skip=(), color=None):
    """Walls along a ring to one height (a flat-roofed storey), facing out of that ring; ops: {edge index: openings}."""
    ops = ops or {}
    walls = {}
    for i, a in enumerate(ring):
        b = ring[(i + 1) % len(ring)]
        if math.dist(a, b) < .05 or i in skip:  # noqa: F405
            continue
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()  # noqa: F405
        n = Vector((t.y, -t.x))  # noqa: F405
        mid = Vector(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))  # noqa: F405
        if inside(ring, tuple(mid + n * .05)):  # noqa: F405
            n = -n
        W, N, T = House.wall(h, a, b, top, ops.get(i, []), mesh=mesh, color=color, bottom=bottom, out=tuple(n))  # noqa: F405
        dress(h, W, N, T, ops.get(i, []))
        walls[i] = (W, N, T)
    return walls


# ======================================================================================================================
def facing(a, b):
    """The plan direction to one side of a wall from a to b (which side: test it against the ring)."""
    t = Vector((b[0] - a[0], b[1] - a[1])).normalized()  # noqa: F405
    return (t.y, -t.x)



# ======================================================================================================================
# Helpers of this package.
def gaps(s0, s1, cuts):
    """The stretches of s0..s1 left between the cuts (a, b)."""
    out = [(s0, s1)]
    for a, b in cuts:
        nxt = []
        for x0, x1 in out:
            if b <= x0 or a >= x1:
                nxt.append((x0, x1))
                continue
            if a > x0:
                nxt.append((x0, a))
            if b < x1:
                nxt.append((b, x1))
        out = nxt
    return [(a, b) for a, b in out if b - a > .02]


def band(h, W, N, T, s0, s1, y, tall, color, ops=(), mesh="vh_brick", proud=.012):
    """A course of other bricks (or stone) along a wall from s0 to s1 at y, broken by the openings it meets."""
    cuts = [(o.s - o.w / 2 - .03, o.s + o.w / 2 + .03) for o in ops if o.y < y + tall and o.y + o.h > y]
    for a, b in gaps(s0, s1, cuts):
        h.wbox(W, N, T, mesh, a, b, y, y + tall, -proud, 0, color)


def quoins(h, W, N, T, s, y0, y1, away, color, mesh="vh_stone", proud=.025):
    """Stone blocks up the side of an opening (or a corner) at s, long and short by turns, reaching `away` (+1, -1)."""
    y, i = y0, 0
    while y < y1 - .05:
        top = min(y1, y + .27)
        long = .3 if i % 2 == 0 else .18
        a, b = sorted((s, s + away * long))
        h.wbox(W, N, T, mesh, a, b, y + .01, top - .01, -proud, 0, color)
        y, i = top, i + 1


def pane(h, W, N, T, s, y, w, hh, d, frame, cols=1):
    """A window set into a surface that stands proud of the wall (d < 0, as a box of boards): glass and its frame."""
    h.poly("vh_glass", [W(s - w / 2, y, d - .002), W(s + w / 2, y, d - .002), W(s + w / 2, y + hh, d - .002), W(s - w / 2, y + hh, d - .002)], N)
    f = .06
    for a, b, c, e in ((s - w / 2, s - w / 2 + f, y, y + hh), (s + w / 2 - f, s + w / 2, y, y + hh),
                       (s - w / 2, s + w / 2, y, y + f), (s - w / 2, s + w / 2, y + hh - f, y + hh)):
        h.wbox(W, N, T, "vh_frames_small", a, b, c, e, d - .05, d, frame)
    for k in range(1, cols):
        x = s - w / 2 + w * k / cols
        h.wbox(W, N, T, "vh_frames_small", x - .03, x + .03, y, y + hh, d - .05, d, frame)


def skylight(h, pl, u, d, w, l, frame="#2e3033"):
    """A roof window lying in a roof plane `pl`: dark glass in a thin frame, a little over the tiles."""
    y = lambda a, b, e: at_plane(pl, a, b) + e
    ring = [(u - w / 2, d - l / 2), (u + w / 2, d - l / 2), (u + w / 2, d + l / 2), (u - w / 2, d + l / 2)]
    up = (-pl[1], -pl[2], 1)
    h.poly("vh_trim", [(a, b, y(a, b, .1)) for a, b in ring], up, frame)
    inner = [(u - w / 2 + .07, d - l / 2 + .07), (u + w / 2 - .07, d - l / 2 + .07), (u + w / 2 - .07, d + l / 2 - .07), (u - w / 2 + .07, d + l / 2 - .07)]
    h.poly("vh_glass", [(a, b, y(a, b, .115)) for a, b in inner], up)
    for (a0, b0), (a1, b1) in zip(ring, ring[1:] + ring[:1]):
        out = ((a0 + a1) / 2 - u, (b0 + b1) / 2 - d, 0)
        h.poly("vh_trim", [(a0, b0, y(a0, b0, .1)), (a1, b1, y(a1, b1, .1)), (a1, b1, y(a1, b1, -.02)), (a0, b0, y(a0, b0, -.02))], out, frame)


def placed(p, o):
    """An opening made beforehand, centred on the outline's edge nearest p (for `shell`; its s is set there)."""
    def make(s, L):
        o.s = s
        return o
    return (p, make)


def pipe(h, u, d, y0, y1, color, r=.045):
    """A downpipe standing at (u, d) from y0 to y1."""
    h.box("vh_frames_small", u - r, u + r, d - r, d + r, y0, y1, color)


def front_plane(E, k, ov=.3):
    """The plane of a gable_d roof's street side (eaves at d = -ov)."""
    return eave((0, -ov), (0, 1), E - k * ov, k)  # noqa: F405


def hip(u0, u1, d0, d1, E, k, ov=.35, **kw):
    """A hipped roof over the rectangle u0..u1, d0..d1: eaves on all four sides at E, rising k per metre."""
    y = E - k * ov
    return Roof([(u0 - ov, d0 - ov), (u1 + ov, d0 - ov), (u1 + ov, d1 + ov), (u0 - ov, d1 + ov)],  # noqa: F405
                [eave((0, d0 - ov), (0, 1), y, k), eave((0, d1 + ov), (0, -1), y, k),  # noqa: F405
                 eave((u0 - ov, 0), (1, 0), y, k), eave((u1 + ov, 0), (-1, 0), y, k)], **kw)  # noqa: F405


def extra_ring(h, ring):
    """One more wall block of the data the house stands in for, found by its whole ring (two blocks may share a first
    corner): its ring, ours."""
    for p in VILLAGE["prisms"]:  # noqa: F405
        r = p["p"][0]
        if p["m"].startswith("nb_") and len(r) == len(ring) and all(abs(a[0] - b[0]) < .02 and abs(a[1] - b[1]) < .02 for a, b in zip(r, ring)):
            if r not in h.replaces:
                h.replaces.append(r)
            return [h.local(q) for q in r]
    raise ValueError(f"{h.name}: no wall block with the ring {ring[:2]}...; the data changed, review the house")


def clad(h, W, N, T, s0, s1, y0, y1, color, pitch=.14, proud=.03):
    """Vertical boards over a stretch of wall (W, N, T from House.wall): a dark backing and narrow battens on it."""
    h.wbox(W, N, T, "vh_wood", s0, s1, y0, y1, -proud + .012, 0, color)
    x = s0 + pitch / 2
    while x < s1 - .03:
        h.wbox(W, N, T, "vh_wood", x - .025, x + .025, y0 + .02, y1 - .02, -proud, -proud + .012, color)
        x += pitch


# ======================================================================================================================
# Helpers of this package.
def ivy(h, W, N, T, s0, s1, y0, top, holes=(), step=.32, mesh="vh_hedge"):
    """Ivy over a wall (as tools/village_houses_b5.py), in its own measures: upright strips a little proud of it from y0
    to under `top(s)`, each a little higher or lower than the next so the edge reads as leaves, clear of the openings."""
    rng = h.rng
    n = max(1, round((s1 - s0) / step))
    w = (s1 - s0) / n
    for i in range(n):
        a, b = s0 + i * w, s0 + (i + 1) * w
        m = (a + b) / 2
        hi = top(m) - rng.uniform(.05, .45)
        lo = y0 + rng.uniform(0, .25)
        spans = [(lo, hi)]
        for p0, p1, q0, q1 in holes:
            if b > p0 - .08 and a < p1 + .08:
                spans = [piece for lo2, hi2 in spans for piece in ((lo2, min(hi2, q0 - .08)), (max(lo2, q1 + .08), hi2)) if piece[1] - piece[0] > .15]
        dep = -.07 - rng.uniform(0, .07)
        for lo2, hi2 in spans:
            if hi2 > lo2:
                h.wbox(W, N, T, mesh, a, b + .02, lo2, hi2, dep, 0)


def wall_r(h, a, b, roofs, ops=(), mesh="vh_brick", bands=(), out=None, bottom=None):
    """One outer wall up to the given roofs only (where a lower roof meets a taller block, each wall takes its own)."""
    W, N, T = House.wall(h, a, b, wall_top(roofs, a, b), list(ops), mesh=mesh, bands=bands, bottom=bottom, out=out)
    dress(h, W, N, T, ops)
    return W, N, T


def coping(h, W, N, T, s0, y0, s1, y1, color, rise=.22, back=.32, proud=.04):
    """A parapet's coping along a gable's slope (s0, y0 to s1, y1 on the wall W), standing over the roof's edge."""
    a, b, c, d = W(s0, y0, -proud), W(s1, y1, -proud), W(s1, y1 + rise, -proud), W(s0, y0 + rise, -proud)
    h.poly("vh_stone", [a, b, c, d], N, color)
    h.poly("vh_stone", [d, c, W(s1, y1 + rise, back), W(s0, y0 + rise, back)], (0, 0, 1), color)
    h.poly("vh_stone", [W(s0, y0 - .12, back), W(s1, y1 - .12, back), W(s1, y1 + rise, back), W(s0, y0 + rise, back)], (-N[0], -N[1], 0), color)
    h.poly("vh_stone", [W(s0, y0, -proud), W(s1, y1, -proud), W(s1, y1 - .12, back), W(s0, y0 - .12, back)], (0, 0, -1), color)


# ======================================================================================================================
# 74. x -204.7, z -1025.8: on the pavement of the street past the football ground, an old red brick house of two storeys
# with its eaves to the street under dark tiles, white windows under shallow brick arches, a white door with a round
# fanlight, a grey plinth; its gable toward the north-west in older, darker brick, half under ivy.
def ivy_red():
    h = House("vh_ivy_red", [-204.38, -1032.58], ([-205.07, -1018.96], [-197.92, -1025.97]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b4634c", "normalScale": .65},
        "vh_old": {"texture": "nb_brick", "tint": "#8e5847", "normalScale": .75},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3b3a3d", "normalScale": .35},
        "vh_hedge": {"texture": "hedge", "tint": "#4e6a3a"},
        **MATS})
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, .5)
    U0, U1, D = -5.0, 5.01, 9.27
    E = Y(4.34)
    k = (Y(8.34) - E) / (D / 2)
    ov = .3
    roof = gable_d(U0, U1, 0, D, E, k, ov=ov, oe=(.12, .12), under="#e9e7e1", edge="#efeee9", board=.2)
    roofs = [roof]
    fl = g0 + .35
    F_ = dict(frame="#f1f0eb", reveal=.18)
    plinth = [(g0 + .55, "vh_stone", "#5f5f5c")]
    HD = "#9a4d3a"
    win = lambda u, y, w, hh: op(u - U0, y, w, hh, cols=2, transom=.72, **F_)
    door = op(-1.45 - U0, fl, 1.0, 2.4, kind="door", arch=True, door="#eeede8", panels="glazed", sill=False, step=(g0, .2), **F_)
    front = [win(-3.4, fl + .55, 1.15, 1.75), door, win(.85, fl + .55, 1.15, 1.75), win(3.3, fl + .55, 1.15, 1.75),
             win(-3.4, fl + 3.35, 1.0, 1.55), win(-1.45, fl + 3.35, .8, 1.55), win(.85, fl + 3.35, 1.0, 1.55), win(3.3, fl + 3.35, 1.0, 1.55)]
    W, N, T = wall_r(h, (U0, 0.0), (U1, 0.0), roofs, front, bands=plinth, out=(0, -1))
    for o in front:
        if o.arch:
            seg_arch(h, W, N, T, o.s - o.w / 2, o.s + o.w / 2, o.y + o.h - o.w / 2, o.w / 2, .2, "vh_brick", HD, steps=10)  # noqa: F405
        else:
            seg_arch(h, W, N, T, o.s - o.w / 2 - .06, o.s + o.w / 2 + .06, o.y + o.h, .14, .2, "vh_brick", HD)  # noqa: F405
    sh = front[0]  # its roller shutter let half down
    rolled_down(h, W, N, T, sh.s, sh.y + sh.h * .45, sh.w, sh.h * .55, "#e9e9e5")
    # The back and the south-east gable: plain, a few windows; the north-west gable in older brick, half under ivy.
    ops = [at((-2.0, D), fl + .6, 1.1, 1.4, cols=2, **F_), at((2.6, D), fl + .6, .9, 1.2, cols=2, **F_),
           at((-2.0, D), fl + 3.35, 1.0, 1.3, cols=2, **F_), at((2.6, D), fl + 3.35, 1.0, 1.3, cols=2, **F_),
           at((.35, D), fl, .9, 2.2, kind="door", door="#7b5a45", panels="plank", sill=False, step=(g0, .15), **F_),
           at((U1, 3.0), fl + 3.35, .9, 1.3, cols=2, **F_), at((U1, 6.3), fl + .6, .9, 1.3, cols=2, **F_)]
    shell(h, roofs, [], ops, plinth, skip=[(0.0, 0.0), (U0, D / 2)])
    gw = op(D / 2, E + .45, .6, .8, **F_)
    Wg, Ng, Tg = side(h, roofs, [], (U0, 0.0), (U0, D), (-1, 0), "vh_old", ops=[gw], bands=plinth)
    gable = lambda s: E + k * min(s, D - s) - .06
    ivy(h, Wg, Ng, Tg, -.04, 6.6, g0 - .05, lambda s: min(gable(s) - .15, E + 2.4 - .32 * s),
        holes=[(gw.s - gw.w / 2, gw.s + gw.w / 2, gw.y, gw.y + gw.h)])
    draw_roofs(h, roofs)  # noqa: F405
    ye = E - k * ov - .22
    h.gutter((U0 - .12, -ov, ye), (U1 + .12, -ov, ye), (0, -1, 0), "#7b7d7e", down=[(U0 + .15, -.06, gy(U0 + .15, 0)), (U1 - .15, -.06, gy(U1 - .15, 0))])
    # The data's tree 1.65 m behind the house would grow through its roof: the village's trees give way round this spot
    # (main.ts clearOpenGround: within 1.5 m of a `clear` ring), a small square on it.
    tx, tz = -203.34, -1033.86
    h.export({"clear": [[[tx - .3, tz - .3], [tx + .3, tz - .3], [tx + .3, tz + .3], [tx - .3, tz + .3]]]})


# ======================================================================================================================
# 75. x -88.7, z -1101.3: on the street from the football ground, an old cottage of white painted brick, its gable to
# the street with a coping and a chimney at its top, a black plinth, a roof of old red-brown tiles; along its long side
# toward the field its windows and two doors.
def white_cottage():
    h = House("vh_white_cottage", [-94.84, -1104.68], ([-96.72, -1101.82], [-92.53, -1108.21]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#efeee9", "normalScale": .35},
        "vh_roof": {"texture": "roof_tiles", "tint": "#7a4636", "normalScale": .45},
        **MATS})
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, .5)
    U, D = 3.82, 14.1
    E = Y(-0.12)
    k = (Y(3.43) - E) / U
    ov = .25
    roof = gable_u(-U, U, 0, D, E, k, ov=ov, oe=.03, under="#e4e2dc", edge="#ebe9e4", board=.16)
    roofs = [roof]
    fl = g0 + .25
    F_ = dict(frame="#f4f4f0", reveal=.14)
    plinth = [(g0 + .5, "vh_stone", "#4a4a48")]
    WH = "#f3f2ee"
    # The gable to the street: a window low and a small one high, right of the middle; a coping up both slopes.
    fops = [op(.85 + U, fl + .65, .95, 1.25, cols=2, **F_), op(.3 + U, E + .6, .55, .8, **F_)]
    W, N, T = wall_r(h, (-U, 0.0), (U, 0.0), roofs, fops, bands=plinth, out=(0, -1))
    apex = E + k * U - .06
    coping(h, W, N, T, -.06, E - .06, U, apex, WH)
    coping(h, W, N, T, U, apex, 2 * U + .06, E - .06, WH)
    ops = [at((-U, 2.7), fl + .7, 1.4, 1.35, cols=2, **F_), at((-U, 6.0), fl, .9, 2.15, kind="door", door="#f0efea", panels="glazed", sill=False, step=(g0, .2), **F_),
           at((-U, 8.4), fl + .75, .8, 1.25, **F_), at((-U, 10.5), fl, .85, 2.05, kind="door", door="#e9e8e3", panels="plank", sill=False, step=(g0, .15), **F_),
           at((-U, 12.9), fl + 1.0, .6, .8, **F_),
           at((U, 2.6), fl + .7, .9, 1.25, cols=2, **F_), at((U, 7.0), fl + .7, .9, 1.25, cols=2, **F_), at((U, 11.0), fl + 1.0, .6, .75, **F_),
           at((-2.4, D), fl + .7, .9, 1.2, cols=2, **F_), at((0.0, D), E + .5, .55, .75, **F_)]
    shell(h, roofs, [], ops, plinth, skip=[(-1.5, 0.0), (2.0, 0.0)])
    draw_roofs(h, roofs)  # noqa: F405
    h.chimney(0, .3, .55, .5, apex - .6, apex + .95, "vh_brick", pots=[], cap="#d9d8d3")
    pl = eave((-U - ov, 0), (1, 0), E - k * ov, k)  # noqa: F405  (the long side's roof plane, toward the field)
    skylight(h, pl, -2.2, 6.4, .8, .6)
    ye = E - k * ov - .2
    h.gutter((-U - ov, -.03, ye), (-U - ov, D + .03, ye), (-1, 0, 0), "#e8e8e4", down=[(-U - .06, .35, gy(-U, .35))])
    h.gutter((U + ov, -.03, ye), (U + ov, D + .03, ye), (1, 0, 0), "#e8e8e4", down=[(U + .06, D - .35, gy(U, D - .35))])
    h.export()


# ======================================================================================================================
# 76. x -126.0, z -1026.0: on the street to the football ground, a house of two storeys, buff brick below and dark brown
# brick above over a pale stone band, under a low hipped roof of dark tiles with a deep soffit of boards and solar panels;
# beside it a long low wing of buff brick with a row of small windows under its own hipped roof, which runs on as a
# canopy over the front door, and a chimney.
def two_tone():
    h = House("vh_two_tone", [-129.55, -1021.86], ([-117.35, -1024.6], [-125.81, -1036.98]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#d4c196", "stretch": (1.4, 1), "normalScale": .5},
        "vh_dark": {"texture": "nb_brick", "tint": "#5b4135", "stretch": (1.4, 1), "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3b3d40", "normalScale": .3},
        **MATS, "vh_solar": {"tint": "#ffffff", "rough": .62, "metal": 0}})
    extra(h, [-117.35, -1024.6])  # the house's upper block
    extra(h, [-131.67, -1029.97])  # the wing's upper strip
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .15
    U0, UM, UW, D, DW = -7.5, 2.02, 7.52, 11.67, 8.8
    E = Y(3.97)
    kM = (Y(6.73) - E) / ((UM - U0) / 2)
    BF = Y(1.29)  # the upper floor: dark brick above it
    Ew, kw = BF - .25, .45
    oM = .7
    main = hip(U0, UM, 0, D, E, kM, ov=oM, under="#6b4a35", edge="#2f3032", board=.3)
    # The wing's roof: hipped at its free end, against the house's wall at the other; its front runs on past the house's
    # corner as the canopy over the door (the part over the house is cut away).
    wing = Roof([(-.9, -1.0), (UW + .5, -1.0), (UW + .5, DW + .5), (-.9, DW + .5)],  # noqa: F405
                [eave((0, -1.0), (0, 1), Ew - kw * 1.0, kw), eave((0, DW + .5), (0, -1), Ew - kw * .5, kw),  # noqa: F405
                 eave((UW + .5, 0), (-1, 0), Ew - kw * .5, kw)], under="#6b4a35", edge="#2f3032", board=.22)  # noqa: F405
    wing.cuts = [[(-.95, 0.0), (UM, 0.0), (UM, DW + .6), (-.95, DW + .6)]]
    F_ = dict(frame="#2d2e30", reveal=.16)
    split = [(BF, "vh_brick", None)]  # buff below the upper floor
    # The house's front.
    front = [op(-6.0 - U0, fl + .5, 2.2, 1.65, cols=2, sill=False, **F_), op(-3.1 - U0, fl + .5, 1.1, 1.65, sill=False, **F_),
             op(.35 - U0, fl, 1.0, 2.3, kind="door", door="#2d2e30", panels="glazed", sill=False, step=(g0, .25), **F_),
             op(1.12 - U0, fl, .36, 2.3, sill=False, **F_),
             op(-5.2 - U0, BF + .7, 1.3, 1.3, box=True, **F_), op(0.0 - U0, BF + .7, 1.5, 1.3, box=True, cols=2, **F_)]
    W, N, T = wall_r(h, (U0, 0.0), (UM, 0.0), [main], front, mesh="vh_dark", bands=split, out=(0, -1))
    h.wbox(W, N, T, "vh_stone", -.05, UM - U0, BF - .02, BF + .1, -.02, 0, "#cdc8ba")  # the pale band between the floors
    # The house's other walls: the free side, the back, the side behind the wing; over the wing's roof, its wall.
    for a, b, out, ops in (((U0, D), (U0, 0.0), (-1, 0), [op(3.5, fl + .6, 1.0, 1.3, **F_), op(3.5, BF + .7, 1.0, 1.2, box=True, **F_)]),
                           ((-2.88, 11.62), (U0, D), (0, 1), [op(2.3, fl, 2.4, 2.2, cols=3, sill=False, **F_), op(2.3, BF + .7, 1.2, 1.2, box=True, **F_)]),
                           ((1.52, 11.56), (-2.88, 11.62), (0, 1), [op(2.2, BF + .7, 1.0, 1.2, box=True, **F_)]),
                           ((1.56, 8.95), (1.52, 11.56), (1, 0), []), ((UM, 8.93), (1.56, 8.95), (0, 1), [])):
        wall_r(h, a, b, [main], ops, mesh="vh_dark", bands=split, out=out)
    pa, pb = (UM, 0.0), (UM, 8.93)
    House.wall(h, pa, pb, wall_top([main], pa, pb), [], mesh="vh_dark", bands=split, bottom=top_over([wing], pa, pb, drop=.1), out=(1, 0))  # noqa: F405
    # The wing: a row of small windows high in its front, a door at its free end, a window at the back.
    wops = [op(.55 + i * .88, Ew - 1.05, .45, .5, **F_) for i in range(6)]
    wall_r(h, (UM, 0.0), (UW, 0.0), [wing], wops, out=(0, -1))
    wall_r(h, (UW, 0.0), (7.52, 8.68), [wing], [op(6.6, fl, .95, 2.2, kind="door", door="#4a4b4d", panels="plank", sill=False, **F_)], out=(1, 0))
    wall_r(h, (7.52, 8.68), (UM, 8.93), [wing], [op(2.6, fl + .8, 1.2, 1.1, cols=2, **F_)], out=(0, 1))
    draw_roofs(h, [main])  # noqa: F405
    draw_roofs(h, [wing])  # noqa: F405
    solar(h, front_plane(E, kM, oM), -5.1, -.35, .2, 2.1, 5, 2, cell="#1a1f27", rim="#2a2c2f")
    h.chimney(6.6, DW / 2, .55, .55, Ew, Ew + 2.5, "vh_brick", pots=[])
    ye = E - kM * oM - .32
    h.gutter((U0 - oM, -oM, ye), (UM + oM, -oM, ye), (0, -1, 0), "#3a3b3d", down=[(U0 + .12, -.06, gy(U0 + .12, 0))])
    yw = Ew - kw * 1.0 - .24
    h.gutter((-.9, -1.0, yw), (UW + .5, -1.0, yw), (0, -1, 0), "#3a3b3d")  # (no downpipe: it would cross a metre of open air at chest height)
    h.export()


# ======================================================================================================================
# 77. x -216.0, z -978.0: past the football ground toward the farm, a bungalow of orange-buff brick under a hipped roof of
# dark tiles with a white fascia and a chimney, a deep doorway with a glazed side panel between a window and a wide
# window; behind it a narrower part under a low gable.
def low_hip():
    h = House("vh_low_hip", [-211.61, -982.31], ([-214.52, -988.35], [-225.3, -981.07]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#d0a072", "normalScale": .5},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2b2c2f", "normalScale": .3},
        **MATS})
    extra(h, [-225.3, -981.07])  # the data's slab over the front part
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .2
    U, DF, D, UB = 6.5, 6.7, 17.5, 5.55
    E = Y(1.78)
    k, ov = .7, .45
    front_roof = hip(-U, U, 0, DF, E, k, ov=ov, under="#e8e6e0", edge="#f0efea", board=.25)
    k2, o2 = .41, .35
    back_roof = Roof([(-UB - o2, DF / 2), (UB + o2, DF / 2), (UB + o2, D + .25), (-UB - o2, D + .25)],  # noqa: F405
                     [eave((-UB - o2, 0), (1, 0), E - k2 * o2, k2), eave((UB + o2, 0), (-1, 0), E - k2 * o2, k2)],  # noqa: F405
                     under="#e8e6e0", edge="#f0efea", board=.22)
    roofs = [front_roof, back_roof]
    F_ = dict(frame="#f2f2ef", reveal=.16)
    plinth = [(g0 + .25, "vh_stone", "#8a8277")]
    front = [op(-4.45 + U, fl + .85, 1.5, 1.35, cols=2, **F_),
             op(-1.95 + U, fl, 1.0, 2.2, kind="door", door="#3d3e40", panels="glazed", sill=False, step=(g0, .3), **dict(F_, frame="#3d3e40", reveal=.35)),
             op(-1.25 + U, fl, .35, 2.2, sill=False, **dict(F_, frame="#3d3e40", reveal=.35)),
             op(2.1 + U, fl + .85, 3.6, 1.35, cols=2, **F_)]
    wall_r(h, (-U, 0.0), (U, 0.0), roofs, front, bands=plinth, out=(0, -1))
    ops = [at((-U, 3.3), fl + .85, 1.0, 1.2, **F_), at((U, 3.3), fl + .85, 1.0, 1.2, **F_),
           at((-UB, 12.0), fl + .85, 1.2, 1.2, cols=2, **F_), at((5.58, 10.0), fl, .9, 2.1, kind="door", door="#3d3e40", panels="glazed", sill=False, **F_),
           at((-2.5, D), fl, 2.4, 2.1, cols=3, sill=False, **F_), at((2.5, D), fl + .85, 1.2, 1.2, cols=2, **F_)]
    shell(h, roofs, [], ops, plinth, skip=[(0.0, 0.0)])
    draw_roofs(h, roofs)  # noqa: F405
    h.chimney(-1.3, 3.65, .55, .55, E + 1.5, E + 3.3, "vh_brick", pots=[])
    ye = E - k * ov - .25
    h.gutter((-U - ov, -ov, ye), (U + ov, -ov, ye), (0, -1, 0), "#e9e9e5", down=[(-U + .1, -.06, gy(-U + .1, 0))])
    h.export()


HOUSES = {"vh_ivy_red": ivy_red, "vh_white_cottage": white_cottage, "vh_two_tone": two_tone, "vh_low_hip": low_hip}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
