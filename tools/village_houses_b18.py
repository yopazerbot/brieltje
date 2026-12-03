"""Hand-made houses among the generated ones, package B18: on the streets by the football ground, an old house of pink
brick under a hipped roof with a carport of timber beside it, an old house of pale pink brick with a white cornice and
grey stone round its windows and door, and a new pair, one half of red brick with a black garage door, the other of
grey brick with a tall strip of glass over its door, and a new row of three, its ends' roofs swept down over their garages.

  blender -b -P tools/village_houses_b18.py -- web/public/models [vh_carport_hip ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b17.py (copied, as each package does: a package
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


# ======================================================================================================================
# 67. x -150.0, z -1031.0: by the football ground, an old house of pink brick of two storeys, three bays wide, under a
# hipped roof of dark tiles with a chimney, tall dark-framed windows on grey stone sills, the door under a round head in
# a grey stone surround, a grey stone plinth; beside it a carport of dark timber posts under its own hipped roof, a
# wall of boards at its back; a part of one storey behind the house.
def carport_hip():
    h = House("vh_carport_hip", [-152.64, -1027.0], ([-157.73, -1035.37], [-147.67, -1041.25]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b47a6c", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4a4541", "normalScale": .35},
        "vh_wood": {"tint": "#5a4231", "rough": .85},
        **MATS})
    extra(h, [-147.67, -1041.25])  # its upper block
    Y = lambda y: y - h.ground0
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .3
    D = 9.29
    E = Y(4.4)
    k = (Y(8.13) - E) / (D / 2)
    roof = hip(-5.83, 5.83, 0, D, E, k, ov=.35, under="#4f4a45", edge="#3d3936", board=.22)
    roofs = [roof]
    back = clip(ring, lambda p: p[1] - D)
    BY = Y(3.15)
    flats = [(back, BY)]
    F_ = dict(frame="#4a3a2e", reveal=.16)
    win = lambda u, y: op(u + 5.83, y, .95, 1.4, cols=2, transom=.7, **F_)
    front = [win(-3.5, fl + .75), win(3.1, fl + .75), win(-3.5, fl + 3.55), win(-.2, fl + 3.55), win(3.1, fl + 3.55),
             op(-.2 + 5.83, fl, 1.1, 2.45, kind="door", arch=True, door="#8a5a36", panels="glazed", sill=False, step=(g0, .25), **F_)]
    ops = [at((-5.83, 3.0), fl + 3.55, .9, 1.3, cols=2, **F_), at((-5.83, 6.5), fl + .75, .9, 1.3, cols=2, **F_),
           at((5.75, 3.0), fl + 3.55, .9, 1.3, cols=2, **F_), at((-2.0, 9.6), fl + .8, 1.4, 1.2, cols=2, **F_),
           at((3.5, 12.75), fl + .8, 1.2, 1.2, cols=2, **F_), at((6.1, 11.0), fl, .95, 2.1, kind="door", door="#5c4a3e", sill=False, **F_)]
    plinth = [(fl + .2, "vh_stone", "#5e6062")]
    shell(h, roofs, flats, ops, plinth, skip=[(0.0, 0.0), (4.9, 0.0)])
    W, N, T = House.wall(h, (-5.83, 0.0), (5.83, 0.0), top_over(roofs, (-5.83, 0.0), (5.83, 0.0)), front, mesh="vh_brick", bands=plinth, out=(0, -1))  # noqa: F405
    dress(h, W, N, T, front)
    for o in front[:5]:  # grey stone sills, a little deeper than the kit's
        h.wbox(W, N, T, "vh_stone", o.s - o.w / 2 - .06, o.s + o.w / 2 + .06, o.y - .09, o.y - .02, -.07, .02, "#6a6c6e")
    d = front[5]  # the door's grey stone surround up round its head
    R = d.w / 2
    for a, b in ((d.s - R - .2, d.s - R), (d.s + R, d.s + R + .2)):
        h.wbox(W, N, T, "vh_stone", a, b, fl, d.y + d.h - R, -.04, 0, "#6c6e70")
    seg_arch(h, W, N, T, d.s - R - .2, d.s + R + .2, d.y + d.h - R, R + .2, .2, "vh_stone", "#6c6e70", steps=10)  # noqa: F405
    inner(h, roofs, flats, (-5.83, D), (5.66, D), BY, (0, 1), ops=[op(2.5, BY + .25, .9, .8, cols=2, **F_), op(8.5, BY + .25, .9, .8, cols=2, **F_)])
    flat_roof(h, back, BY, "#77746f", "#3c3c3b")
    draw_roofs(h, roofs)  # noqa: F405
    h.chimney(-4.0, 4.0, .6, .6, E + .3, E + k * 1.83 + 1.0, "vh_brick", pots=[(0, 0)])  # on the left hip
    ye = E - k * .35 - .22
    h.gutter((-6.0, -.35, ye), (6.0, -.35, ye), (0, -1, 0), "#7d7f80", down=[(5.65, -.06, gy(5.65, 0))])
    # The carport: the data's flat canopy, an L in front of the house's free end and beside it (it stays in the data for
    # walking on, so it is drawn where it is): a flat roof of dark boards on a timber frame at the canopy's height, on
    # timber posts at the data's three post spots and at the back corner; a wall of boards at its back; over the leg
    # beside the house a low hipped roof of the house's tiles, its eaves on the canopy.
    extra_ring(h, [[-156.2, -1036.26], [-159.02, -1041.0], [-163.1, -1038.58], [-156.59, -1027.6], [-153.91, -1029.17], [-157.73, -1035.37]])
    L_ = [h.local(q) for q in ((-156.2, -1036.26), (-159.02, -1041.0), (-163.1, -1038.58), (-156.59, -1027.6), (-153.91, -1029.17), (-157.73, -1035.37))]
    ch = Y(.123)  # the canopy's top, as the data's
    for a, b in zip(L_, L_[1:] + L_[:1]):
        if math.dist(a, b) > .05:  # noqa: F405
            h.seg("vh_wood", a, b, .14, ch - .28, ch + .02, "#5a4231")
    h.poly("vh_wood", [(u, d, ch + .021) for u, d in L_], (0, 0, 1), "#3a3a38")
    h.poly("vh_wood", [(u, d, ch - .2) for u, d in L_], (0, 0, -1), "#6b4f3a")
    posts = [h.local(q) for q in ((-158.96, -1040.94), (-163.04, -1038.52), (-156.53, -1027.54))] + [(5.95, 7.15)]
    for u, d in posts:
        h.box("vh_wood", u - .09, u + .09, d - .09, d + .09, gy(u, d) - .1, ch - .2, "#5a4231")
    h.block("vh_post", [(5.86, 7.06), (6.04, 7.06), (6.04, 7.24), (5.86, 7.24)], gy(5.95, 7.15) - .1, ch - .2)
    du0 = 5.83  # the house's free end: the leg beside it starts there
    h.box("vh_wood", du0 + .1, 8.7, 7.0, 7.08, gy(7.0, 7.0) - .05, ch - .2, "#6b4f3a")
    carport = hip(du0 + .05, 8.7, .05, 7.15, ch + .02, .75, ov=.05, under="#5a4a3e", edge="#3d3936", board=.16)
    draw_roofs(h, [carport])  # noqa: F405
    h.export()


# ======================================================================================================================
# 68. x -99.0, z -1032.0: a little further, an old house of pale pink brick of two storeys, four bays wide, under a dark
# roof with its eaves to the street over a deep white cornice on dentils, white windows with lintels and sills of grey
# stone, the door in a grey stone surround under a fanlight of diamond panes, a plinth of grey stone, a chimney.
def cornice_pink():
    h = House("vh_cornice_pink", [-105.62, -1031.4], ([-105.58, -1031.35], [-101.07, -1024.87]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c79583", "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#383a3e", "normalScale": .3},
        **MATS})
    Y = lambda y: y - h.ground0
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .25
    D = 12.1
    E = Y(4.66) + .2
    k = (Y(10.28) - E) / (D / 2)
    roof = gable_d(-4.0, 3.96, 0, D, E, k, ov=.45, oe=(0, .15), under="#ecebe6", edge="#e8e7e2", board=.2)
    roofs = [roof]
    STONE_ = "#6d7073"
    F_ = dict(frame="#f1f0ec", reveal=.14)
    S = lambda u: u + 3.95
    win = lambda u, y, hh: op(S(u), y, .95, hh, cols=2, transom=.72, sill=False, **F_)
    front = [win(-2.7, fl + .7, 1.55), win(1.0, fl + .7, 1.55), win(2.7, fl + .7, 1.55),
             win(-2.7, fl + 3.25, 1.4), win(-.6, fl + 3.25, 1.4), win(1.0, fl + 3.25, 1.4), win(2.7, fl + 3.25, 1.4),
             op(S(-.8), fl, 1.0, 2.15, kind="door", door="#eeede8", panels="plank", sill=False, step=(g0, .25), **F_),
             op(S(-.8), fl + 2.19, 1.0, .5, sill=False, **F_)]
    gw = [op(4.3, E + .6, .6, 1.0, cols=2, **F_), op(7.8, E + .6, .6, 1.0, cols=2, **F_)]  # in the boarded gable
    ops = [(p_, (lambda o: lambda s_, L: o)(o)) for p_, o in (((3.96, 4.3), gw[0]), ((3.96, 7.8), gw[1]))]
    ops += [at((3.96, 9.0), fl, 1.3, 2.5, arch=True, sill=False, **F_), at((0.3, 12.1), fl + .8, 1.6, 1.3, cols=2, **F_),
           at((-2.0, 12.1), fl + 3.3, 1.0, 1.2, cols=2, **F_)]
    plinth = [(fl + .35, "vh_stone", STONE_)]
    walls = shell(h, roofs, [], ops, plinth, skip=[(0.0, 0.0)])
    # The free gable's triangle hung with pale horizontal boards, cut round its two windows.
    (GW, GN, GT), _ = spot(ring, walls, (3.96, 6.0))
    y = E - .05
    while y < E + k * (D / 2) - .1:
        run = (y - E + .1) / k
        for a_, b_ in gaps(run, D - run, [(o.s - o.w / 2 - .04, o.s + o.w / 2 + .04) for o in gw if o.y - .04 < y + .19 and o.y + o.h + .04 > y]):
            h.wbox(GW, GN, GT, "vh_trim", a_, b_, y, y + .19, -.035, 0, "#dedcd5")
        y += .2
    W, N, T = House.wall(h, (-3.95, 0.0), (3.95, 0.0), top_over(roofs, (-3.95, 0.0), (3.95, 0.0)), front, mesh="vh_brick", bands=plinth, out=(0, -1))  # noqa: F405
    dress(h, W, N, T, front)
    for o in front[:7]:  # grey stone lintels and sills, standing out a little
        h.wbox(W, N, T, "vh_stone", o.s - o.w / 2 - .12, o.s + o.w / 2 + .12, o.y + o.h, o.y + o.h + .16, -.05, 0, STONE_)
        h.wbox(W, N, T, "vh_stone", o.s - o.w / 2 - .08, o.s + o.w / 2 + .08, o.y - .09, o.y, -.07, 0, STONE_)
    s = S(-.8)  # the door's surround of grey stone, up round its fanlight, and a head over it
    for a, b in ((s - .7, s - .5), (s + .5, s + .7)):
        h.wbox(W, N, T, "vh_stone", a, b, fl, fl + 2.72, -.05, 0, STONE_)
    h.wbox(W, N, T, "vh_stone", s - .74, s + .74, fl + 2.68, fl + 2.9, -.07, 0, STONE_)
    fan = front[8]  # its fanlight's diamond panes
    for i in range(4):
        x = fan.s - fan.w / 2 + .1 + i * .27
        h.rod("vh_frames_small", W(x, fan.y + .05, fan.reveal - .06), W(x + .27, fan.y + fan.h - .05, fan.reveal - .06), .015, 4, "#f1f0ec")
        h.rod("vh_frames_small", W(x + .27, fan.y + .05, fan.reveal - .06), W(x, fan.y + fan.h - .05, fan.reveal - .06), .015, 4, "#f1f0ec")
    # The cornice: a deep white frieze under the eaves, a row of dentils under its lip.
    h.wbox(W, N, T, "vh_trim", -.05, 8.05, E - .5, E - .02, -.12, 0, "#e9e8e3")
    h.wbox(W, N, T, "vh_trim", -.08, 8.08, E - .2, E + .02, -.4, -.12, "#efeee9")
    x = .1
    while x < 7.9:
        h.wbox(W, N, T, "vh_trim", x, x + .07, E - .32, E - .2, -.3, -.12, "#dcdbd5")
        x += .17
    draw_roofs(h, roofs)  # noqa: F405
    h.chimney(-3.5, D / 2, .6, .5, E + k * (D / 2) - 1.0, E + k * (D / 2) + .9, "vh_brick", pots=[(0, 0)])
    ye = E - k * .45 - .2
    h.gutter((-4.0, -.45, ye), (4.1, -.45, ye), (0, -1, 0), "#e3e2dd", down=[(3.85, -.06, gy(3.85, 0))])
    h.export()


# ======================================================================================================================
# 69. x -129.0, z -1145.0: by the corner of the football ground's street, a new pair under one dark roof with its eaves
# to the street and solar panels: one half of orange-red brick with a door in a grey surround, a small round-headed
# window upstairs and a black garage door; the other of grey brick with a grey garage door and a tall strip of glass
# from the door up to the eaves.
def solar_pair():
    h = House("vh_solar_pair", [-125.78, -1150.02], ([-132.02, -1155.03], [-119.65, -1145.09]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#9c9a95", "stretch": (1.6, 1), "normalScale": .5},
        "vh_red": {"texture": "nb_brick", "tint": "#c2775c", "normalScale": .65},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2f3135", "normalScale": .3},
        **MATS, "vh_solar": {"tint": "#ffffff", "rough": .45, "metal": .05}})
    red = extra_ring(h, [[-125.78, -1150.02], [-133.28, -1140.68], [-127.17, -1135.78], [-119.65, -1145.09]])
    Y = lambda y: y - h.ground0
    gy = h.ground
    ring = h.ring  # the grey half (u -0.07 to 7.94, deeper); the red half is u -7.93 to -0.07
    g0 = gy(0, .5)
    fl = g0 + .15
    D = 11.98
    E = g0 + 5.6
    k = .72
    roof = gable_d(-7.93, 7.94, 0, D, E, k, ov=.4, oe=(.2, .45), under="#3a3c40", edge="#34363a", board=.26)
    roofs = [roof]
    back = [(-.07, D), (7.94, D), (7.94, 13.9), (-.07, 13.9)]
    BY = g0 + 3.1
    flats = [(back, BY)]
    F_ = dict(frame="#2d2f31", reveal=.16)
    # The red half.
    rops = [at((-6.0, 0.0), fl, 1.0, 2.2, kind="door", door="#8a7458", panels="plank", sill=False, step=(g0, .2), **F_),
            at((-2.4, 0.0), g0 + .02, 2.4, 2.3, kind="garage", door="#24262a", sill=False, **F_),
            at((-6.0, 0.0), fl + 3.2, .8, 1.15, arch=True, **F_), at((-4.3, 0.0), fl + 3.3, .55, .9, **F_),
            at((-2.6, 0.0), fl + 3.2, 1.1, 1.2, cols=2, **F_),
            at((-7.93, 4.0), fl + 3.2, .9, 1.2, cols=2, **F_), at((-7.93, 8.0), fl + .8, .9, 1.2, cols=2, **F_),
            at((-4.0, 11.97), gy(-4.0, 11.97) + .2, 2.4, 2.1, cols=3, sill=False, **F_), at((-4.0, 11.97), fl + 3.3, 1.2, 1.1, cols=2, **F_)]
    rwalls = shell(h, roofs, flats, rops, [(g0 + .2, "vh_stone", "#6f6d6a")], mesh="vh_red", ring=red, skip=[(-.07, 6.0)])
    (W, N, T), s = spot(red, rwalls, (-6.0, 0.0))
    for a, b in ((s - .68, s - .5), (s + .5, s + .68)):  # the door's grey surround
        h.wbox(W, N, T, "vh_stone", a, b, fl, fl + 2.38, -.04, 0, "#7d7f81")
    h.wbox(W, N, T, "vh_stone", s - .68, s + .68, fl + 2.2, fl + 2.38, -.05, 0, "#7d7f81")
    # The grey half.
    gops = [at((1.6, 0.0), g0 + .02, 2.5, 2.3, kind="garage", door="#3c4246", sill=False, **F_),
            at((5.3, 0.0), fl, 1.2, 2.4, kind="door", door="#3f4448", panels="plank", sill=False, step=(g0, .2), **F_),
            at((5.3, 0.0), fl + 2.5, 1.5, E - fl - 2.75, cols=1, transom=.5, sill=False, **F_),
            at((1.0, 0.0), fl + 3.1, .85, 1.25, **F_), at((2.9, 0.0), fl + 3.1, .85, 1.25, **F_),
            at((7.94, 3.0), fl + 3.1, .9, 1.2, cols=2, **F_), at((7.94, 9.0), fl + .8, 1.2, 1.2, cols=2, **F_),
            at((4.0, 13.9), gy(4.0, 13.9) + .2, 2.6, 2.1, cols=3, sill=False, **F_)]
    gwalls = shell(h, roofs, flats, gops, [(g0 + .2, "vh_stone", "#5f5f5e")], skip=[(-.07, 6.0)])
    (W, N, T), s = spot(ring, gwalls, (5.3, 0.0))
    for a0, a1, y0, y1 in ((s - .8, s - .6, fl - .02, E - .2), (s + .6, s + .8, fl - .02, E - .2), (s - .8, s + .8, E - .4, E - .2)):
        h.wbox(W, N, T, "vh_trim", a0, a1, y0, y1, -.06, 0, "#33373a")  # the dark frame round door and glass
    h.wbox(W, N, T, "vh_trim", s - .6, s + .6, fl + 2.4, fl + 2.5, -.04, 0, "#33373a")
    inner(h, roofs, flats, (-.07, D), (7.94, D), BY, (0, 1), ops=[op(4.0, fl + 3.3, 1.4, 1.1, cols=2, **F_)])
    flat_roof(h, back, BY, "#6f6d69", "#3b3b3a")
    draw_roofs(h, roofs)  # noqa: F405
    pl = front_plane(E, k, .4)
    solar(h, pl, -7.2, -.6, .6, 4.0, 4, 2)
    skylight(h, pl, 3.5, 2.8, .6, .8)
    ye = E - k * .4 - .26
    h.gutter((-8.13, -.4, ye), (8.39, -.4, ye), (0, -1, 0), "#3a3c40", down=[(-.07, -.06, gy(-.07, 0)), (7.85, -.06, gy(7.85, 0))])
    h.export()


# ======================================================================================================================
# 70. x -197.0, z -996.0: on the street from the football ground, a new row of three under one dark roof with its eaves
# to the street: the middle house of pale beige brick of two storeys (door, a small window, a black garage door, three
# windows upstairs); each end house with a black garage door under the roof swept down low and, set back beside it, a
# rendered white part rising to the roof, with its door and a round window high up on the left one; roof windows.
def new_row():
    h = House("vh_new_row", [-199.39, -1003.24], ([-204.22, -998.68], [-199.39, -1003.24]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#cfc6b6", "stretch": (1.4, 1), "normalScale": .45},
        "vh_render": {"texture": "plaster", "tint": "#f2f1ec", "normalScale": .35},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2c2e32", "normalScale": .3},
        **MATS})
    left = h.ring  # the left end house (u -10.3 to -3.3)
    mid = extra_ring(h, [[-204.48, -998.44], [-195.33, -988.53], [-195.12, -988.3], [-189.98, -993.05], [-190.24, -993.33], [-199.39, -1003.24], [-204.22, -998.68]])
    right = extra_ring(h, [[-204.48, -998.44], [-207.34, -995.78], [-205.5, -993.95], [-207.79, -991.7], [-200.38, -983.53], [-195.12, -988.3], [-195.33, -988.53]])
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .15
    D = 13.6
    ov = .3
    EL, kL = g0 + 3.0, .94  # the ends' roof, swept down over the garages
    EM, kM = g0 + 5.6, .57  # the middle house's front, and every back
    back = eave((0, D + ov), (0, -1), EM - kM * ov, kM)  # noqa: F405
    kw = dict(under="#3a3c40", edge="#303236", board=.22)
    endL_g = Roof([(-7.33, -ov), (-3.3, -ov), (-3.3, D + ov), (-7.33, D + ov)], [eave((0, -ov), (0, 1), EL - kL * ov, kL), back], **kw)  # noqa: F405
    endL_s = Roof([(-10.6, 2.55), (-7.33, 2.55), (-7.33, D + ov), (-10.6, D + ov)], [eave((0, -ov), (0, 1), EL - kL * ov, kL), back], **kw)  # noqa: F405
    midR = Roof([(-3.3, -ov), (3.7, -ov), (3.7, D + ov), (-3.3, D + ov)], [eave((0, -ov), (0, 1), EM - kM * ov, kM), back], **kw)  # noqa: F405
    endR_g = Roof([(3.7, -ov), (7.6, -ov), (7.6, D + ov), (3.7, D + ov)], [eave((0, -ov), (0, 1), EL - kL * ov, kL), back], **kw)  # noqa: F405
    endR_s = Roof([(7.6, 2.32), (11.2, 2.32), (11.2, D + ov), (7.6, D + ov)], [eave((0, -ov), (0, 1), EL - kL * ov, kL), back], **kw)  # noqa: F405
    roofs = [endL_g, endL_s, midR, endR_g, endR_s]
    F_ = dict(frame="#232426", reveal=.15)
    plinth = [(g0 + .15, "vh_stone", "#5c5c5b")]
    # The left end: its garage forward in brick, its white part set back.
    lops = [at((-5.3, 0.0), g0 + .02, 2.45, 2.3, kind="garage", door="#212224", sill=False, **F_),
            at((-6.8, 13.9), gy(-6.8, 13.9) + .15, 2.4, 2.2, cols=3, sill=False, **F_), at((-6.8, 13.9), fl + 3.0, 1.2, 1.1, cols=2, **F_)]
    shell(h, roofs, [], lops, plinth, mesh="vh_brick", ring=left, skip=[(-3.3, 6.0), (-8.7, 2.85), (-10.27, 8.0)])
    side(h, roofs, [], (-10.29, 2.88), (-10.22, 13.91), (-1, 0), "vh_render", ops=[op(4.1, fl + .8, .9, 1.2, cols=2, **F_)], bands=plinth)
    W, N, T = side(h, roofs, [], (-10.29, 2.88), (-7.22, 2.82), (0, -1), "vh_render",
                   ops=[op(1.6, fl, 1.0, 2.25, kind="door", door="#2a2522", panels="glazed", sill=False, step=(g0, .2), **F_)], bands=plinth)
    h.poly("vh_glass", [W(1.55 + .3 * math.cos(t * math.tau / 16), fl + 4.1 + .42 * math.sin(t * math.tau / 16), -.01) for t in range(16)], N)  # noqa: F405
    for t in range(16):
        a0, a1 = t * math.tau / 16, (t + 1) * math.tau / 16  # noqa: F405
        h.poly("vh_frames_small", [W(1.55 + .3 * math.cos(a0), fl + 4.1 + .42 * math.sin(a0), -.02), W(1.55 + .3 * math.cos(a1), fl + 4.1 + .42 * math.sin(a1), -.02),  # noqa: F405
                                   W(1.55 + .38 * math.cos(a1), fl + 4.1 + .5 * math.sin(a1), -.02), W(1.55 + .38 * math.cos(a0), fl + 4.1 + .5 * math.sin(a0), -.02)], N, "#232426")  # noqa: F405
    # The middle house.
    mops = [at((-2.4, 0.0), fl, 1.0, 2.25, kind="door", door="#2a2522", panels="glazed", sill=False, step=(g0, .2), **F_),
            at((-.6, 0.0), fl + 1.0, .6, .6, cols=2, **F_), at((2.05, 0.0), g0 + .02, 2.45, 2.3, kind="garage", door="#212224", sill=False, **F_),
            at((-2.0, 0.0), fl + 3.0, .95, 1.2, cols=2, **F_), at((-.3, 0.0), fl + 3.0, .95, 1.2, cols=2, **F_), at((2.4, 0.0), fl + 3.0, .95, 1.2, cols=2, **F_),
            at((0.0, 13.8), gy(0.0, 13.8) + .15, 2.6, 2.2, cols=3, sill=False, **F_), at((0.0, 13.8), fl + 3.0, 1.4, 1.1, cols=2, **F_)]
    shell(h, roofs, [], mops, plinth, mesh="vh_brick", ring=mid, skip=[(-3.3, 6.0), (3.75, 6.0)])
    # The right end: its garage forward in brick, its white part set back.
    rops = [at((5.6, 0.0), g0 + .02, 2.45, 2.3, kind="garage", door="#212224", sill=False, **F_),
            at((10.9, 8.0), fl + .8, .9, 1.2, cols=2, **F_), at((7.0, 13.7), gy(7.0, 13.7) + .15, 2.4, 2.2, cols=3, sill=False, **F_),
            at((7.0, 13.7), fl + 3.0, 1.2, 1.1, cols=2, **F_)]
    shell(h, roofs, [], rops, plinth, mesh="vh_brick", ring=right, skip=[(3.75, 6.0), (9.2, 2.6), (10.85, 6.0)])
    # The middle house's flanks over the ends' lower roofs, on the roof seams, facing out.
    for u, inset, out, low in ((-3.3, .015, (-1, 0), endL_g), (3.7, -.015, (1, 0), endR_g)):  # 1.5 cm in: clear of the verge boards
        a, b = (u + inset, 0.0), (u + inset, 6.9)
        House.wall(h, a, b, top_over([midR], a, b), [], mesh="vh_brick", bottom=top_over([low], (u, 0.0), (u, 6.9), drop=.1), out=out)  # noqa: F405
    side(h, roofs, [], (7.5, 2.56), (10.71, 2.62), (0, -1), "vh_render", ops=[op(1.6, fl + .1, .9, 2.15, kind="door", door="#2a2522", panels="glazed", sill=False, step=(g0, .2), **F_)], bands=plinth)
    side(h, roofs, [], (10.71, 2.62), (10.93, 13.65), (1, 0), "vh_render", ops=[op(5.4, fl + .8, .9, 1.2, cols=2, **F_)], bands=plinth)
    draw_roofs(h, roofs)  # noqa: F405
    pl_end = eave((0, -ov), (0, 1), EL - kL * ov, kL)  # noqa: F405
    for u in (-5.3, 5.6):
        skylight(h, pl_end, u, 3.6, .75, 1.0)
    for u, d0 in ((-8.9, 2.55), (9.4, 2.32)):
        skylight(h, pl_end, u, d0 + 1.5, .6, .8)
    ye = EL - kL * ov - .24
    for a, b in ((-7.25, -3.3), (3.7, 7.55)):
        h.gutter((a, -ov, ye), (b, -ov, ye), (0, -1, 0), "#7a7d80")
    ym = EM - kM * ov - .24
    h.gutter((-3.3, -ov, ym), (3.7, -ov, ym), (0, -1, 0), "#7a7d80")
    for u in (-3.25, 3.65):
        pipe(h, u, -.07, gy(u, 0), ym - .05, "#7a7d80")
    h.export()


HOUSES = {"vh_carport_hip": carport_hip, "vh_cornice_pink": cornice_pink, "vh_solar_pair": solar_pair, "vh_new_row": new_row}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
