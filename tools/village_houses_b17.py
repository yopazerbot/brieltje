"""Hand-made houses among the generated ones, package B17: on the main street's far west end, a buff brick house
behind the narrow red one with a round-arched barn door; across the street a red brick house with a pointed gable and
stone surrounds joined to a buff brick house with a black garage door; further west a row of three: an old red brick
house with arches and bands of yellow brick and a bracketed cornice, a dark brick house with a box of timber slats over
its garage, and a flat-roofed house of dark brown brick in two blocks.

  blender -b -P tools/village_houses_b17.py -- web/public/models [vh_arch_barn ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b16.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle or window dressing). None is
blurred in those pictures. The backs are seen from nowhere: plain walls and flat roofs on the data's blocks.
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
            for du, dd in ((.06, 0), (-.06, 0), (0, .06), (0, -.06)):
                if R.covers(u + du, d + dd, .02):
                    return R.height(u + du, d + dd)
            return -99
        near.append(f)
    return top_over([], a, b, also=list(also) + near)  # noqa: F405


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


# ======================================================================================================================
# 62. x 228.0, z -990.0: an old house of red brick of two storeys, three bays wide, on the main street's far west end:
# round-arched windows upstairs and a round-arched door, arches of yellow and red bricks over every opening, two bands
# of yellow brick across the front, a grey plinth, a white cornice on brackets under a dark roof, a chimney.
def band_arches():
    h = House("vh_band_arches", [223.69, -987.19], ([223.65, -987.08], [231.39, -983.95]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#8f3f2e", "normalScale": .6},
        "vh_yellow": {"texture": "nb_brick", "tint": "#d9c68e", "normalScale": .5},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3c3e43", "normalScale": .3},
        **MATS})
    for first in ([228.12, -993.58], [225.27, -986.52], [231.95, -992.03]):  # its upper blocks and its back part
        extra(h, first)
    Y = lambda y: y - h.ground0  # a height of the data, over the ground at the origin
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .32
    E, D = Y(5.48) + .1, 7.7
    k = (Y(8.92) - E) / (D / 2)
    roof = gable_d(-4.18, 4.17, 0, D, E, k, ov=.32, oe=(.12, 0), under="#ebe9e3", edge="#e9e8e2", board=.22)
    roofs = [roof]
    back = [(-4.18, 3.82), (-4.18, D), (4.17, D), (4.17, 13.2), (-2.45, 12.96), (-2.39, 12.02), (-4.61, 11.95), (-4.6, 10.74), (-4.97, 10.75), (-4.97, 3.84)]
    BY = Y(2.9)
    flats = [(back, BY)]
    YEL = "#d8c487"
    F_ = dict(frame="#f2f1ec", reveal=.15)
    lo = [op(u + 4.17, fl + .72, 1.05, 1.6, cols=2, transom=.68, box=True, **F_) for u in (-2.6, 2.6)]
    door = op(4.17, fl, 1.0, 2.12, kind="door", door="#f1f0ec", panels="plank", sill=False, step=(g0, .25), **F_)
    fan = op(4.17, fl + 2.15, 1.0, .58, arch=True, sill=False, **F_)
    up = [op(u + 4.17, fl + 3.3, 1.0, 1.62, arch=True, cols=2, transom=.62, **F_) for u in (-2.6, 0.0, 2.6)]
    plinth = [(fl + .45, "vh_stone", "#a19e96")]
    ops = [at((-4.6, 9.0), fl + .8, .9, 1.2, cols=2, **F_), at((0.0, 13.1), fl + .8, 1.2, 1.2, cols=2, **F_),
           at((-1.4, 13.0), fl, .95, 2.1, kind="door", door="#6d5444", sill=False, **F_)]
    walls = shell(h, roofs, flats, ops, plinth, skip=[(0.0, 0.0), (4.05, 0.0)])
    # The street front, its openings and its yellow work drawn on it.
    front = lo + [door, fan] + up
    W, N, T = House.wall(h, (-4.17, 0.0), (4.17, 0.0), top_over(roofs, (-4.17, 0.0), (4.17, 0.0)), front, mesh="vh_brick", bands=plinth, out=(0, -1))  # noqa: F405
    dress(h, W, N, T, front)
    for o in lo:
        seg_arch(h, W, N, T, o.s - o.w / 2 - .05, o.s + o.w / 2 + .05, o.y + o.h, .2, .24, "vh_yellow", YEL)  # noqa: F405
    for o in up + [fan]:
        R = o.w / 2 + .03
        seg_arch(h, W, N, T, o.s - R, o.s + R, o.y + o.h - o.w / 2, R, .24, "vh_yellow", YEL, steps=10)  # noqa: F405
    for y in (fl + 1.55, fl + 1.72, fl + 4.12, fl + 4.29):  # two bands of two courses each
        band(h, W, N, T, 0, 8.34, y, .075, YEL, front, mesh="vh_yellow")
    # The cornice: a white frieze under the eaves and brackets along it.
    h.wbox(W, N, T, "vh_trim", -.02, 8.36, E - .42, E - .06, -.06, 0, "#eceae4")
    s = .3
    while s < 8.2:
        h.wbox(W, N, T, "vh_trim", s - .045, s + .045, E - .4, E - .14, -.3, -.06, "#e4e2dc")
        s += .52
    # Over the back part: the main block's walls above its flat roof.
    inner(h, roofs, flats, (-4.18, 3.82), (-4.18, D), BY, (-1, 0))
    inner(h, roofs, flats, (-4.18, D), (4.17, D), BY, (0, 1), ops=[op(2.2, BY + .9, .9, 1.1, **F_), op(6.4, BY + .9, .9, 1.1, **F_)])
    flat_roof(h, back, BY, "#8b8882", "#3b3b3a")
    draw_roofs(h, roofs)  # noqa: F405
    h.chimney(2.3, D / 2, .55, .5, E + k * (D / 2) - 1.0, E + k * (D / 2) + .95, "vh_brick", pots=[(0, 0)])
    zinc = "#8c9092"
    ye = E - k * .32 - .22
    h.gutter((-4.3, -.32, ye), (4.17, -.32, ye), (0, -1, 0), zinc, down=[(4.0, -.06, gy(4.0, 0))])
    h.export()


# ======================================================================================================================
# 63. x 237.0, z -989.0: beside it a newer house of near-black brick under a grey roof with a deep grey fascia, a band
# of three windows upstairs over a wide low window and the door, and over the grey garage door a box of fine
# horizontal timber slats standing out from the upper floor with two windows in it.
def timber_box():
    h = House("vh_timber_box", [231.39, -983.95], ([231.41, -983.81], [239.96, -980.28]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#3a3836", "stretch": (1.6, 1), "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3a3c40", "normalScale": .3},
        "vh_wood": {"tint": "#8d5536", "rough": .8},
        **MATS})
    h.replace_roof([247.07, -995.07])  # the data's roof over the block
    Y = lambda y: y - h.ground0
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .2
    E, D = Y(5.3), 9.0
    k = .58
    roof = Roof([(-4.69, -.35), (4.63 + .02, -.35), (4.95, D + .35), (-4.75, D + .35)],  # noqa: F405
                [eave((0, -.35), (0, 1), E - k * .35, k), eave((0, D + .35), (0, -1), E - k * .35, k)],  # noqa: F405
                under="#5d6063", edge="#575a5d", board=.32)
    roofs = [roof]
    back = [(-4.74, D), (4.95, D), (5.55, 16.38), (-4.4, 16.3), (-4.82, 16.3), (-4.8, 13.32), (-4.76, D)]
    BY = Y(2.2)
    flats = [(back, BY)]
    F_ = dict(frame="#5b5e61", reveal=.16)
    front = [op(2.1, fl + .95, 2.3, 1.0, cols=2, **F_),
             op(4.15, fl, 1.0, 2.35, kind="door", door="#8a8e91", panels="plank", sill=False, step=(g0, .2), **F_),
             op(2.45, fl + 3.3, 3.8, .85, cols=3, sill=False, **F_),
             op(7.1, g0 + .02, 2.5, 2.3, kind="garage", door="#7f8386", sill=False, **dict(F_, reveal=.12))]
    ops = [at((0.0, 16.35), fl + .8, 2.0, 1.2, cols=2, **F_)]
    walls = shell(h, roofs, flats, ops, [], skip=[(0.0, 0.0)])
    W, N, T = House.wall(h, (-4.69, 0.0), (4.63, 0.0), top_over(roofs, (-4.69, 0.0), (4.63, 0.0)), front, mesh="vh_brick", out=(0, -1))  # noqa: F405
    dress(h, W, N, T, front)
    # The box of timber slats over the garage, standing out from the upper floor: a dark backing and the slats on it.
    s0, s1, y0, y1, pr = 5.05, 9.1, fl + 2.7, E - .38, .24
    h.wbox(W, N, T, "vh_wood", s0, s1, y0, y1, -pr + .03, 0, "#3a2a20")
    y, i = y0 + .02, 0
    while y < y1 - .04:
        c = ("#93593a", "#875135", "#9a6040")[i % 3]
        h.wbox(W, N, T, "vh_wood", s0, s1, y, min(y1, y + .085), -pr, -pr + .03, c)
        y, i = y + .105, i + 1
    pane(h, W, N, T, 7.1, fl + 3.35, 2.6, .85, -pr - .005, "#55585b", cols=2)
    h.wbox(W, N, T, "vh_trim", s0 - .02, s1 + .02, y0 - .06, y0, -pr - .02, 0, "#4f5254")
    inner(h, roofs, flats, (-4.76, D), (4.95, D), BY, (0, 1), ops=[op(3.0, BY + .9, 1.2, 1.1, cols=2, **F_), op(7.0, BY + .9, 1.2, 1.1, cols=2, **F_)])
    flat_roof(h, back, BY, "#3f3f3e", "#353535")
    draw_roofs(h, roofs)  # noqa: F405
    ye = E - k * .35 - .3
    h.gutter((-4.69, -.35, ye), (4.65, -.35, ye), (0, -1, 0), "#56595c")
    pipe(h, 4.5, -.08, gy(4.5, 0), ye - .05, "#56595c")
    pipe(h, -4.55, -.08, gy(-4.55, 0), ye - .05, "#56595c")
    h.export()


# ======================================================================================================================
# 64. x 249.0, z -988.0: beside them a flat-roofed house of dark purple-brown brick in two blocks: a taller one by the
# street with a deep dark garage opening, and a lower one set back behind a little terrace, a band of windows over the
# door and a tall strip of glass at its far corner.
def brown_cube():
    h = House("vh_brown_cube", [247.07, -995.07], ([239.96, -980.28], [243.66, -978.68]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#4e3936", "stretch": (2.0, 1), "normalScale": .6},
        **MATS})
    Y = lambda y: y - h.ground0
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .15
    YL = Y(5.63)
    YT = YL + .45
    tall = [(-2.02, 0.0), (2.02, 0.0), (1.97, 3.17), (1.86, 10.0), (-1.62, 10.0), (-1.82, 5.0)]
    flats = [(tall, YT), (ring, YL)]
    F_ = dict(frame="#262423", reveal=.16)
    ops = [at((0.0, 0.0), g0 + .02, 2.7, 2.35, kind="garage", door="#2b2826", sill=False, **dict(F_, reveal=.55)),
           at((0.0, 0.0), YT - 1.0, .2, .2, kind="vent", **F_), at((-.6, 0.0), YT - 1.0, .2, .2, kind="vent", **F_),
           at((4.0, 3.0), fl + 3.35, 2.2, 1.05, cols=2, **F_),
           at((4.4, 3.0), fl, 1.05, 2.35, kind="door", door="#2a2827", panels="glazed", sill=False, step=(g0, .25), **F_),
           at((2.85, 3.1), fl + .9, .9, 1.3, **F_),
           at((8.15, 2.75), fl, .55, YL - fl - .55, sill=False, **F_), at((8.94, 3.6), fl, .55, YL - fl - .55, sill=False, **F_),
           at((8.7, 12.0), fl + 3.3, 1.4, 1.2, cols=2, **F_), at((5.0, 24.2), fl + .5, 2.6, 1.9, cols=3, sill=False, **F_)]
    shell(h, [], flats, ops, [(g0 + .12, "vh_stone", "#4a4644")])
    # The taller block's walls over the lower roof: its side and its back.
    for a, b, out in (((1.97, 3.17), (1.86, 10.0), (1, 0)), ((1.86, 10.0), (-1.62, 10.0), (0, 1))):
        House.wall(h, a, b, YT, [], mesh="vh_brick", bottom=YL - .1, out=out)
    flat_roof(h, ring, YL, "#3a312f", "#2e2e2d")
    flat_roof(h, tall, YT, "#3a312f", "#2e2e2d")
    h.export()


# ======================================================================================================================
# 65. x 292.0, z -916.0: behind the narrow red house with the stepped parapet, a tall house of warm buff brick of two
# storeys under a steep dark roof with its eaves to the street, grey-framed windows with small top lights, the door in
# a grey stone surround under a fanlight, a wide round-arched barn door of planks, a chimney on the ridge, two windows
# in its free gable; a long part of one storey behind.
def arch_barn():
    h = House("vh_arch_barn", [302.65, -917.49], ([283.27, -917.47], [286.45, -909.82]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b98a66", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4a4542", "normalScale": .35},
        **MATS})
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .2
    E, D = g0 + 5.85, 8.6
    k = 1.0
    uL = lambda d: -4.14 - .0498 * d  # the free gable leans a little off square on the data's block
    uR = lambda d: 4.14 - .0487 * d
    ov = .3
    roof = Roof([(uL(-ov) - .1, -ov), (uR(-ov) + .05, -ov), (uR(D + ov) + .05, D + ov), (uL(D + ov) - .1, D + ov)],  # noqa: F405
                [eave((0, -ov), (0, 1), E - k * ov, k), eave((0, D + ov), (0, -1), E - k * ov, k)],  # noqa: F405
                under="#d9d5cc", edge="#4a4542", board=.16)
    roofs = [roof]
    back = clip(ring, lambda p: p[1] - D)
    BY = g0 + 3.2
    flats = [(back, BY)]
    F_ = dict(frame="#8e8d89", reveal=.15)
    S = lambda u: u + 4.14  # along the front from its left corner
    front = [op(S(-2.95), fl + .75, .9, 1.35, cols=2, transom=.72, **F_),
             op(S(-.85), fl, 1.0, 2.15, kind="door", door="#6b5a4a", panels="plank", sill=False, step=(g0, .2), **F_),
             op(S(-.85), fl + 2.19, 1.0, .5, cols=2, sill=False, **F_),
             op(S(2.3), g0 + .02, 2.1, 3.05, kind="door", arch=True, header=True, door="#7b5b3f", panels="plank", sill=False, **dict(F_, reveal=.22))]
    front += [op(S(u), fl + 3.25, .85, 1.35, cols=2, transom=.72, **F_) for u in (-2.95, -.85, 2.3)]
    ops = [at((uL(3.4), 3.4), fl + 3.25, .8, 1.25, cols=2, transom=.72, **F_), at((uL(3.4), 3.4), E + .7, .7, 1.0, cols=2, **F_),
           at((uL(12.0), 12.0), fl + .8, .9, 1.1, cols=2, **F_), at((1.0, 17.8), fl, .95, 2.1, kind="door", door="#6f6a62", sill=False, **F_)]
    plinth = [(g0 + .3, "vh_stone", "#8f8c86")]
    # The front is one straight wall over the data's two halves (0.38 m apart at the middle, at most 0.2 m off it).
    shell(h, roofs, flats, ops, plinth, skip=[(-2.0, .09), (2.0, -.1), (.035, 0)])
    W, N, T = House.wall(h, (-4.14, 0.0), (4.14, 0.0), top_over(roofs, (-4.14, 0.0), (4.14, 0.0)), front, mesh="vh_brick", bands=plinth, out=(0, -1))  # noqa: F405
    dress(h, W, N, T, front)
    s = S(-.85)  # the door's surround of grey stone, up round its fanlight
    for a, b in ((s - .68, s - .5), (s + .5, s + .68)):
        h.wbox(W, N, T, "vh_stone", a, b, fl, fl + 2.83, -.04, 0, "#8a8984")
    h.wbox(W, N, T, "vh_stone", s - .68, s + .68, fl + 2.69, fl + 2.87, -.05, 0, "#8a8984")
    inner(h, roofs, flats, (uL(D), D), (uR(D), D), BY, (0, 1), ops=[op(2.0, BY + .9, .9, 1.1, cols=2, **F_), op(6.0, BY + .9, .9, 1.1, cols=2, **F_)])
    flat_roof(h, back, BY, "#8a8782", "#3c3c3b")
    draw_roofs(h, roofs)  # noqa: F405
    pl = front_plane(E, k, ov)
    for u, d in ((-.35, 2.4), (1.0, 2.6)):
        skylight(h, pl, u, d, .55, .75)
    h.chimney(-2.8, D / 2, .55, .55, E + k * (D / 2) - 1.0, E + k * (D / 2) + .85, "vh_brick", pots=[(0, 0)])
    h.rod("vh_metal_small", (-1.5, 3.2, E + k * 3.2 - .1), (-1.5, 3.2, E + k * 3.2 + .45), .05, 6, "#2a2a2a")
    ye = E - k * ov - .16
    h.gutter((uL(-ov), -ov, ye), (uR(-ov), -ov, ye), (0, -1, 0), "#7c7f80", down=[(3.95, -.06, gy(3.95, 0)), (.65, -.06, gy(.65, 0))])
    h.export()


# ======================================================================================================================
# 66. x 263.0, z -959.0: across the street a pair: a red brick house with a small steep gable in its front, stone
# surrounds and quoins round its windows, a round-arched door in a stone surround with a keystone, a ledge of stone on
# corbels, a lower wing of one storey at its free side; joined to a buff brick house with a black garage door, black
# window frames under black boxes, courses of bricks on end over its ground-floor openings and a strip of boards in its
# free gable; both under one dark roof with its eaves to the street.
def garage_pair():
    h = House("vh_garage_pair", [258.16, -956.87], ([253.88, -962.26], [262.63, -951.24]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c8ac85", "normalScale": .55},
        "vh_red": {"texture": "nb_brick", "tint": "#94402f", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#36383c", "normalScale": .3},
        "vh_wood": {"texture": "cladding", "tint": "#a06d45", "normalScale": .5},
        **MATS})
    extra(h, [265.58, -962.81])  # the buff house's upper block
    red = extra(h, [267.78, -971.24])  # the red house's block on the ground and its wing
    extra(h, [262.22, -967.09])  # the red house's upper block
    Y = lambda y: y - h.ground0
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .22
    E, D = Y(5.73) + .05, 9.5
    k = (Y(9.54) - E) / (D / 2)
    ov = .32
    main = Roof([(-5.6 - .12, -ov), (7.04 + .12, -ov), (8.05 + .12, D + ov), (-5.6 - .12, D + ov)],  # noqa: F405
                [eave((0, -ov), (0, 1), E - k * ov, k), eave((0, D + ov), (0, -1), E - k * ov, k)],  # noqa: F405
                under="#2f3032", edge="#2a2b2d", board=.24)
    cross = gable_u(-5.0, -2.7, 0, 3.4, E, 1.5, ov=.2, oe=.2, under="#2f3032", edge="#2a2b2d", board=.2)
    roofs = [main, cross]
    WY = Y(2.36) + .55  # the red house's wing of one storey, flat-roofed behind a dark fascia
    wing = [(-7.04, 0.0), (-5.6, 0.0), (-5.6, 9.53), (-7.33, 9.53), (-7.33, 9.08), (-8.04, 9.08), (-8.12, 4.2), (-6.98, 4.19)]
    yb = [(-.22, D), (7.98, D), (8.74, 14.96), (-.22, 15.07)]
    rb = [(-5.6, D), (-.22, D), (-.22, 16.49), (-5.42, 16.47), (-5.4, 9.54)]
    flats = [(wing, WY), (yb, Y(3.75) + .1), (rb, Y(2.36) + .4)]
    B_ = dict(frame="#272829", reveal=.15)
    # The buff house: its front (u -0.15 to 7.04), its free gable, its back.
    garage = op(0, g0 + .02, 2.25, 2.3, kind="garage", door="#2c2e30", sill=False, **B_)
    low = op(0, fl + .75, 1.35, 1.3, cols=2, **B_)
    ups = [op(0, fl + 3.05, 1.4, 1.3, cols=2, **B_) for _ in range(2)]
    ops = [placed((1.3, 0.0), garage), placed((4.9, 0.0), low), placed((1.55, 0.0), ups[0]), placed((5.1, 0.0), ups[1]),
           at((7.04, 1.3), fl + 3.0, .7, 1.1, **B_), at((7.5, 4.75), E + .55, .6, .85, **B_),
           at((8.4, 12.0), fl + .8, 1.0, 1.2, cols=2, **B_), at((4.0, 15.0), fl + .8, 1.8, 1.2, cols=2, **B_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .28, "vh_stone", "#7d7b76")], skip=[(-.18, 7.0)])
    (W, N, T), _ = spot(ring, walls, (1.0, 0.0))
    for o in (garage, low):
        header(h, W, N, T, o.s, o.w, o.y + o.h, "#b8987a")
    for o in ups:  # black boxes over the upper windows
        h.wbox(W, N, T, "vh_trim", o.s - o.w / 2 - .04, o.s + o.w / 2 + .04, o.y + o.h, o.y + o.h + .24, -.1, 0, "#232425")
    (W, N, T), _ = spot(ring, walls, (7.04, 2.0))
    h.wbox(W, N, T, "vh_wood", 1.85, 3.0, fl + 2.6, fl + 4.6, -.05, 0, "#a06d45")
    pipe(h, 6.95, -.07, gy(6.95, 0), E - k * ov - .25, "#7e8184")
    pipe(h, -.12, -.07, gy(-.12, 0), E - k * ov - .25, "#232425")
    # The red house: its front, its wing and its free gable in red brick, with grey stone.
    STONE_ = "#bcb6aa"
    R_ = dict(frame="#252627", reveal=.16)
    big = op(0, fl + .55, 2.25, 1.55, cols=3, sill=False, **R_)
    door = op(0, fl, 1.05, 2.35, kind="door", arch=True, door="#262728", panels="glazed", sill=False, step=(g0, .22), **R_)
    up1 = op(0, fl + 3.0, 2.15, 1.35, sill=False, **R_)
    up2 = op(0, fl + 3.05, 1.0, 1.25, sill=False, **R_)
    gable_w = op(0, E + .3, .45, .6, **R_)
    wing_w = op(0, fl + .75, .8, 1.3, **R_)
    rops = [placed((-3.85, 0.0), big), placed((-1.2, 0.0), door), placed((-3.85, 0.0), up1), placed((-1.3, 0.0), up2),
            placed((-3.85, 0.0), gable_w), placed((-6.3, 0.0), wing_w),
            at((-8.12, 6.5), fl + .8, .9, 1.2, cols=2, **R_), at((-2.8, 16.48), fl + .8, 1.6, 1.2, cols=2, **R_)]
    rwalls = shell(h, roofs, flats, rops, [(g0 + .35, "vh_stone", "#8c8a85")], mesh="vh_red", ring=red, skip=[(-.18, 7.0), (-.17, 0.0)])
    (W, N, T), _ = spot(red, rwalls, (-3.0, 0.0))
    for o in (big, up1):
        h.wbox(W, N, T, "vh_stone", o.s - o.w / 2 - .14, o.s + o.w / 2 + .14, o.y + o.h, o.y + o.h + .14, -.03, 0, STONE_)
        quoins(h, W, N, T, o.s - o.w / 2, o.y - .05, o.y + o.h, -1, STONE_)
        quoins(h, W, N, T, o.s + o.w / 2, o.y - .05, o.y + o.h, 1, STONE_)
    for o in (big, up1, up2):
        h.wbox(W, N, T, "vh_stone", o.s - o.w / 2 - .1, o.s + o.w / 2 + .1, o.y - .08, o.y, -.07, o.reveal, STONE_)
    rolled_down(h, W, N, T, up1.s, up1.y, up1.w, up1.h)
    rolled_down(h, W, N, T, up2.s, up2.y, up2.w, up2.h)
    s = door.s  # the door's surround: quoins, an arch of stone and a keystone
    quoins(h, W, N, T, s - .53, fl, fl + 1.8, -1, STONE_)
    quoins(h, W, N, T, s + .53, fl, fl + 1.8, 1, STONE_)
    seg_arch(h, W, N, T, s - .55, s + .55, fl + 1.83, .55, .2, "vh_stone", STONE_, steps=10)  # noqa: F405
    h.wbox(W, N, T, "vh_stone", s - .1, s + .1, fl + 2.33, fl + 2.62, -.06, 0, STONE_)
    a, b = big.s - 1.45, big.s + 1.45  # a ledge of stone on corbels over the wide window
    h.wbox(W, N, T, "vh_stone", a, b, fl + 2.55, fl + 2.68, -.16, 0, STONE_)
    x = a + .15
    while x < b - .1:
        h.wbox(W, N, T, "vh_stone", x - .06, x + .06, fl + 2.42, fl + 2.55, -.1, 0, STONE_)
        x += .72
    quoins(h, W, N, T, 0.0, g0 + .35, WY - .1, 1, STONE_)  # the wing's free corner
    h.wbox(W, N, T, "vh_trim", -.05, 1.46, WY - .28, WY + .05, -.06, 0, "#2a2b2d")  # its dark fascia
    pipe(h, -5.52, -.07, gy(-5.52, 0), E - k * ov - .25, "#232425")
    # The walls standing over the lower roofs: the red gable over its wing, the backs over the back parts.
    inner(h, roofs, flats, (-5.6, 0.0), (-5.6, 9.53), WY, (-1, 0), mesh="vh_red", ops=[op(1.6, fl + 3.0, .9, 1.15, box=True, **R_)])
    inner(h, roofs, flats, (-5.6, D), (-.2, D), Y(2.36) + .4, (0, 1), mesh="vh_red", ops=[op(2.7, fl + 3.1, 1.2, 1.1, cols=2, **R_)])
    inner(h, roofs, flats, (-.2, D), (7.98, D), Y(3.75) + .1, (0, 1), ops=[op(4.0, fl + 3.1, 1.4, 1.1, cols=2, **B_)])
    for r, y in flats:
        flat_roof(h, r, y, "#2c2c2c" if r is wing else "#8a8782", "#3b3b3a")
    draw_roofs(h, roofs)  # noqa: F405
    skylight(h, front_plane(E, k, ov), -1.4, 2.9, .6, .8)
    ye = E - k * ov - .2
    h.gutter((-5.6, -ov, ye), (7.04, -ov, ye), (0, -1, 0), "#2a2b2d")
    h.export()


HOUSES = {"vh_arch_barn": arch_barn, "vh_garage_pair": garage_pair, "vh_band_arches": band_arches, "vh_timber_box": timber_box,
          "vh_brown_cube": brown_cube}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
