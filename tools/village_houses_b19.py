"""Hand-made houses among the generated ones, package B19: on the streets by the football ground, a modern house of
dark and pale grey brick beside the old house with the white cornice, a new house in black boards with an upper floor
of dark brown long bricks under a roof of solar panels, and a new pair on the corner, one half in old red brick in the
farmhouse style with a round-arched door, the other of pale grey brick with wide windows.

  blender -b -P tools/village_houses_b19.py -- web/public/models [vh_ribbon_box ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b18.py (copied, as each package does: a package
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


def clad(h, W, N, T, s0, s1, y0, y1, color, pitch=.14, proud=.03):
    """Vertical boards over a stretch of wall (W, N, T from House.wall): a dark backing and narrow battens on it."""
    h.wbox(W, N, T, "vh_wood", s0, s1, y0, y1, -proud + .012, 0, color)
    x = s0 + pitch / 2
    while x < s1 - .03:
        h.wbox(W, N, T, "vh_wood", x - .025, x + .025, y0 + .02, y1 - .02, -proud, -proud + .012, color)
        x += pitch


# ======================================================================================================================
# 71. x -101.0, z -1037.0: beside the old house with the white cornice, a modern house: a flat-roofed front of two
# storeys, its ground floor of near-black brick with a row of small square glass blocks and a pale garage door, its
# upper floor of pale grey brick with a long band of windows that turns the corner; behind it a tall body of the same
# pale brick under a steep dark roof with its ridge along the street, three small windows stepping up its free gable.
def ribbon_box():
    h = House("vh_ribbon_box", [-109.84, -1037.45], ([-109.84, -1037.45], [-105.62, -1031.4]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#bdbcb7", "stretch": (1.8, 1), "normalScale": .45},
        "vh_dark": {"texture": "nb_brick", "tint": "#2f2c2b", "stretch": (1.8, 1), "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2e3034", "normalScale": .3},
        **MATS})
    up = extra(h, [-99.55, -1044.63])  # its upper block
    h.replace_roof([-105.62, -1031.4])
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .12
    U0, U1 = -3.69, 3.69
    BD = 3.6  # the flat-roofed front's depth
    BY = g0 + 6.3
    E, k, D = g0 + 6.2, 1.25, 12.55
    roof = Roof([(U0 - .25, BD), (U1, BD), (U1, D + .3), (U0 - .25, D + .3)],  # noqa: F405
                [eave((0, BD), (0, 1), E, k), eave((0, D + .3), (0, -1), E - k * .3, k)], under="#bdbcb7", edge="#2a2b2e", board=.18)  # noqa: F405
    roofs = [roof]
    front = [(U0, 0.0), (U1, 0.0), (U1, BD), (U0, BD)]
    annex = [(.14, D), (3.67, D), (3.67, 15.01), (.14, 15.05)]
    flats = [(front, BY), (annex, g0 + 3.0)]
    F_ = dict(frame="#d9d9d6", reveal=.16)
    dark = [(fl + 2.85, "vh_dark", None)]  # the ground floor in near-black brick, the upper floor pale
    # The front: the garage door, the glass blocks, the band of windows upstairs.
    fops = [op(5.3, g0 + .02, 2.75, 2.35, kind="garage", door="#dcdcd8", sill=False, **dict(F_, reveal=.1)),
            op(3.4, fl + 3.25, 6.6, 1.05, cols=4, sill=False, **F_)]
    W, N, T = House.wall(h, (U0, 0.0), (U1, 0.0), BY, fops, mesh="vh_brick", bands=dark, out=(0, -1))
    dress(h, W, N, T, fops)
    for i in range(5):  # small squares of glass block in the dark brick
        s = .45 + i * .7
        h.wbox(W, N, T, "vh_glass", s - .11, s + .11, fl + 1.75, fl + 1.97, -.005, 0)
    h.wbox(W, N, T, "vh_trim", -.05, 7.43, fl + 2.82, fl + 2.92, -.12, 0, "#d9d9d6")  # a slim pale ledge between the floors
    h.wbox(W, N, T, "vh_trim", .02, 6.75, fl + 3.15, fl + 3.23, -.1, 0, "#d9d9d6")
    # The free side: the band of windows turning the corner, the door, the gable's three small windows stepping up.
    sops = [op(1.3, fl + 3.25, 2.1, 1.05, cols=2, sill=False, **F_),
            op(4.6, gy(U0, 4.6) + .12, 1.0, 2.3, kind="door", door="#2b2c2e", panels="glazed", sill=False, step=(g0, .15), **F_)]
    sops += [op(5.2 + i * .9, E + .3 + i * .9, .45, .7, **F_) for i in range(3)] + [op(9.5, fl + .9, 1.2, 1.2, cols=2, **F_), op(9.5, fl + 3.4, 1.2, 1.1, cols=2, **F_)]
    side(h, roofs, flats, (U0, 0.0), (U0, D), (-1, 0), "vh_brick", ops=sops, bands=dark)
    # The back and the party wall's part over the cornice house's roof are left to the data's block: plain walls.
    side(h, roofs, flats, (U0, D), (U1, D), (0, 1), "vh_brick", ops=[op(2.0, fl + 3.3, 1.4, 1.1, cols=2, **F_)], bands=dark)
    side(h, roofs, flats, (U1 - .015, 0.0), (U1 - .015, D), (1, 0), "vh_brick", bands=dark)  # 1.5 cm in: clear of the verge
    # The data's lower block reaches back past the tall body: a strip of one storey behind it, and the annex.
    strip = [(U0, D), (.14, D), (.15, 13.05), (U0, 13.11)]
    for a, b, out in (((U0, D), (U0, 13.11), (-1, 0)), ((U0, 13.11), (.15, 13.05), (0, 1))):
        side(h, [], [(strip, g0 + 3.0)], a, b, out, "vh_dark")
    for a, b, out in (((.15, 13.05), (.14, 15.05), (-1, 0)), ((.14, 15.05), (3.67, 15.01), (0, 1)), ((3.67, 15.01), (3.67, D), (1, 0))):
        side(h, [], [(annex, g0 + 3.0)], a, b, out, "vh_dark", ops=[op(1.75, fl + .9, 1.4, 1.2, cols=2, **F_)] if out == (0, 1) else [])
    flat_roof(h, strip, g0 + 3.0, "#3a3836", "#3b3b3a")
    inner(h, roofs, flats, (U0, BD), (U1, BD), BY, (0, -1), mesh="vh_brick")  # the tall body's wall over the front's flat roof
    flat_roof(h, front, BY, "#c9c8c4", "#3b3b3a")
    flat_roof(h, annex, g0 + 3.0, "#3a3836", "#3b3b3a")
    draw_roofs(h, roofs)  # noqa: F405
    skylight(h, eave((0, BD), (0, 1), E, k), 1.2, BD + 2.0, .65, .9)  # noqa: F405
    h.export()


# ======================================================================================================================
# 72. x -102.8, z -1079.7: on the street from the football ground, a new house: its ground floor clad in black vertical
# boards with a door of slats, its upper floor of dark brown long bricks with one tall window, under a steep dark roof
# with its eaves to the street, nearly covered in black solar panels; its sides in black.
def black_clad():
    h = House("vh_black_clad", [-99.98, -1071.86], ([-102.99, -1086.53], [-108.67, -1081.28]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#5e4b40", "stretch": (2.2, 1), "normalScale": .6},
        "vh_wood": {"tint": "#1f2022", "rough": .7},
        "vh_black": {"tint": "#202123", "rough": .75},
        "vh_roof": {"texture": "roof_tiles", "tint": "#26282b", "normalScale": .3},
        **MATS, "vh_solar": {"tint": "#ffffff", "rough": .62, "metal": 0}})
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .1
    U0, U1, D = -3.87, 3.88, 12.82
    E, k, ov = g0 + 6.1, .8, .12
    roof = gable_d(U0, U1, 0, D, E, k, ov=ov, oe=(.05, .05), under="#26282b", edge="#1f2022", board=.12)
    roofs = [roof]
    F_ = dict(frame="#1d1e20", reveal=.14)
    YB = g0 + 3.1  # the boards' top, the brick above
    # The street front: brick over the boards.
    fops = [op(4.6, fl + 3.35, .85, 1.75, sill=False, **F_)]
    W, N, T = House.wall(h, (U0, 0.0), (U1, 0.0), top_over(roofs, (U0, 0.0), (U1, 0.0)), fops, mesh="vh_brick", out=(0, -1))  # noqa: F405
    dress(h, W, N, T, fops)
    clad(h, W, N, T, -.03, 7.78, g0 - .3, YB, "#1f2022")
    h.wbox(W, N, T, "vh_wood", 2.95, 3.85, fl, fl + 2.35, -.06, -.03, "#2a2b2d")  # the door of slats, flush with the boards
    x = 3.0
    while x < 3.82:
        h.wbox(W, N, T, "vh_wood", x, x + .04, fl + .02, fl + 2.33, -.075, -.06, "#3a3b3d")
        x += .09
    h.wbox(W, N, T, "vh_metal_small", 3.7, 3.73, fl + .8, fl + 1.6, -.11, -.075, "#7c7f82")
    # The sides and the back: black (boards low, the gables in black sheet), a few windows.
    for a, b, out, ops in (((U0, 0.0), (U0, D), (-1, 0), []),
                           ((U1, 0.0), (U1, D), (1, 0), [op(8.0, fl + .9, 1.0, 1.2, **F_), op(4.0, fl + 3.4, .8, 1.1, **F_)]),
                           ((U0, D), (U1, D), (0, 1), [op(3.9, gy(0, D) + .12, 3.0, 2.3, cols=3, sill=False, **F_), op(3.9, fl + 3.4, 1.4, 1.2, cols=2, **F_)])):
        W, N, T = side(h, roofs, [], a, b, out, "vh_black", ops=ops)
        if out == (0, 1):  # boards round the garden window
            gw = ops[0]
            clad(h, W, N, T, -.03, gw.s - gw.w / 2 - .02, g0 - .3, YB, "#1f2022")
            clad(h, W, N, T, gw.s + gw.w / 2 + .02, 7.78, g0 - .3, YB, "#1f2022")
            clad(h, W, N, T, gw.s - gw.w / 2 - .02, gw.s + gw.w / 2 + .02, gw.y + gw.h + .02, YB, "#1f2022")
    draw_roofs(h, roofs)  # noqa: F405
    pl = front_plane(E, k, ov)
    solar(h, pl, -3.6, 3.6, .1, 5.6, 6, 3, cell="#15181d", rim="#2a2c2f")
    h.export()


# ======================================================================================================================
# 73. x -108.0, z -1133.0: on the corner of the street from the football ground, a new pair: one half in the farmhouse
# style, old red brick under a steep roof of dull tiles hipped at its free end, brown windows under brick arches, a
# round-arched door with a fanlight in a grey stone surround in a bay a little forward, a chimney; the other half of
# pale grey brick, its eaves a little higher, wide dark-framed windows, its roof covered in solar panels.
def farm_pair():
    h = House("vh_farm_pair", [-106.37, -1137.36], ([-113.51, -1141.0], [-98.23, -1132.75]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b8826d", "normalScale": .65},
        "vh_grey": {"texture": "nb_brick", "tint": "#c2c1bc", "stretch": (1.6, 1), "normalScale": .45},
        "vh_roof": {"texture": "roof_tiles", "tint": "#5b5a4f", "normalScale": .35},
        "vh_roof2": {"texture": "roof_tiles", "tint": "#34363a", "normalScale": .3},
        **MATS, "vh_solar": {"tint": "#ffffff", "rough": .62, "metal": 0}})
    for first in ([-105.72, -1123.5], [-111.46, -1127.04]):  # the red half's upper block, the grey half's upper block
        extra(h, first)
    grey = extra_ring(h, [[-106.37, -1137.36], [-113.51, -1141], [-117.53, -1133.15], [-120.23, -1134.61], [-124.26, -1129.66], [-113.15, -1123.61], [-111.7, -1126.54]])
    for first in ([-98.17, -1132.85], [-116.31, -1142.77], [-113.15, -1123.61]):
        h.replace_roof(first)
    red = h.ring  # u -8.78 to 0.67 (the red half), d 0 to 11.86; the grey half u 0.67 to 8.68 and its back parts
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .2
    D = 11.8
    ER, kR, ov = g0 + 5.5, 1.0, .3
    EG, kG = g0 + 5.9, .9
    # The red half: eaves to the street, its free end hipped.
    yR = ER - kR * ov
    redroof = Roof([(-8.78 - ov, -ov), (.67, -ov), (.67, D + ov), (-8.78 - ov, D + ov)],  # noqa: F405
                   [eave((0, -ov), (0, 1), yR, kR), eave((0, D + ov), (0, -1), yR, kR), eave((-8.78 - ov, 0), (1, 0), yR, 1.6)],  # noqa: F405
                   under="#e6e2da", edge="#4f4d45", board=.16)
    greyroof = Roof([(.67, -ov), (8.68 + .2, -ov), (8.68 + .2, D + ov), (.67, D + ov)],  # noqa: F405
                    [eave((0, -ov), (0, 1), EG - kG * ov, kG), eave((0, D + ov), (0, -1), EG - kG * ov, kG)],  # noqa: F405
                    under="#3a3c40", edge="#2f3134", board=.2, mesh="vh_roof2", ridge_mesh="vh_roof2")
    roofs = [redroof, greyroof]
    back = [(.1, 15.13), (.22, D), (8.49, D), (8.49, 8.82), (11.56, 8.82), (12.75, 15.09)]
    flats = [(back, g0 + 3.1)]
    F_ = dict(frame="#5a3e2b", reveal=.16)
    G_ = dict(frame="#2c2e31", reveal=.16)
    ARCH = "#9a5c48"
    # The red half's front: two bays left of the door bay, the door bay a little forward.
    rf = [op(1.25, fl + .75, .95, 1.4, cols=2, **F_), op(3.05, fl + .75, .95, 1.4, cols=2, **F_),
          op(1.25, fl + 3.25, .9, 1.2, cols=2, **F_), op(3.05, fl + 3.25, .9, 1.2, cols=2, **F_)]
    W, N, T = House.wall(h, (-8.68, 0.0), (-3.79, 0.0), top_over(roofs, (-8.68, 0.0), (-3.79, 0.0)), rf, mesh="vh_brick", bands=[(g0 + .3, "vh_stone", "#6d6b66")], out=(0, -1))  # noqa: F405
    dress(h, W, N, T, rf)
    for o in rf:
        seg_arch(h, W, N, T, o.s - o.w / 2 - .05, o.s + o.w / 2 + .05, o.y + o.h, .14, .2, "vh_brick", ARCH)  # noqa: F405
    door = op(1.5, fl, 1.25, 2.6, kind="door", arch=True, door="#9b6a3c", panels="plank", sill=False, step=(g0, .25), **F_)
    dops = [door, op(1.55, fl + 3.25, .85, 1.2, cols=2, **F_)]
    top = lambda a, b: top_over(roofs, a, b)  # noqa: F405
    W, N, T = House.wall(h, (-3.78, -.3), (-.79, -.23), top((-3.78, -.3), (-.79, -.23)), dops, mesh="vh_brick", bands=[(g0 + .3, "vh_stone", "#6d6b66")], out=(0, -1))
    dress(h, W, N, T, dops)
    seg_arch(h, W, N, T, door.s - .82, door.s + .82, door.y + door.h - .62, .82, .2, "vh_stone", "#7a7c7e", steps=10)  # noqa: F405
    for a, b in ((door.s - .82, door.s - .62), (door.s + .62, door.s + .82)):
        h.wbox(W, N, T, "vh_stone", a, b, fl, door.y + door.h - .62, -.04, 0, "#7a7c7e")
    seg_arch(h, W, N, T, dops[1].s - .48, dops[1].s + .48, dops[1].y + dops[1].h, .14, .2, "vh_brick", ARCH)  # noqa: F405
    for a, b in (((-3.79, .1), (-3.78, -.3)), ((-.79, -.23), (.67, -.19))):
        House.wall(h, a, b, top(a, b), [], mesh="vh_brick", out=(0, -1) if b[1] > -.25 else (-1, 0))
    # The red half's free end and back, the grey half's front, free side and back.
    rops = [at((-8.73, 3.0), fl + 3.25, .8, 1.1, cols=2, **F_), at((-8.73, 8.0), fl + .8, .9, 1.3, cols=2, **F_),
            at((-4.0, 11.8), gy(-4.0, 11.8) + .15, 2.4, 2.2, cols=3, sill=False, **F_), at((-4.0, 11.8), fl + 3.25, 1.0, 1.1, cols=2, **F_)]
    shell(h, roofs, flats, rops, [(g0 + .3, "vh_stone", "#6d6b66")], ring=red, skip=[(-6.0, .0), (-2.3, -.27), (-3.785, -.1), (0.0, -.2), (.45, 6.0)])
    gops = [at((2.2, 0.0), fl + .35, 1.45, 1.95, sill=False, **G_), at((6.0, 0.0), fl + .2, 2.9, 2.1, cols=2, sill=False, **G_),
            at((2.3, 0.0), fl + 3.2, 1.35, 1.15, **G_), at((6.1, 0.0), fl + 3.1, 2.4, 1.3, cols=2, **dict(G_, reveal=.3)),
            at((8.6, 4.0), gy(8.6, 4.0) + .12, 1.0, 2.25, kind="door", door="#2c2e31", panels="glazed", sill=False, step=(g0, .2), **G_),
            at((8.6, 7.0), fl + 3.2, .9, 1.1, **G_), at((6.0, 15.1), gy(6.0, 15.1) + .2, 2.6, 2.1, cols=3, sill=False, **G_)]
    shell(h, roofs, flats, gops, [(g0 + .25, "vh_stone", "#5c5c5b")], mesh="vh_grey", ring=grey, skip=[(.45, 6.0), (.16, 13.5), (10.0, 8.82)])
    # The back part's free side toward the red half's garden (the red half ends at d 11.86): up to its flat roof only.
    House.wall(h, (.10, 15.13), (.22, 11.86), g0 + 3.1, [], mesh="vh_grey", bands=[(g0 + .25, "vh_stone", "#5c5c5b")], out=(-1, 0))
    # The side extension's front (one storey in the pictures): up to its flat roof only, not the main roof's verge.
    House.wall(h, (8.49, 8.82), (11.56, 8.82), g0 + 3.1, [], mesh="vh_grey", bands=[(g0 + .25, "vh_stone", "#5c5c5b")], out=(0, -1))
    inner(h, roofs, flats, (.22, D), (8.49, D), g0 + 3.1, (0, 1), mesh="vh_grey", ops=[op(4.0, fl + 3.25, 1.4, 1.1, cols=2, **G_)])
    inner(h, roofs, flats, (8.49, 8.82), (8.49, D), g0 + 3.1, (1, 0), mesh="vh_grey")
    # The grey half's wall over the red half's lower roof, on their party line.
    pa, pb = (.685, -ov), (.685, D + ov)  # 1.5 cm in: clear of the grey roof's verge
    House.wall(h, pa, pb, top_over([greyroof], pa, pb), [], mesh="vh_grey", bottom=top_over([redroof], (.67, -ov), (.67, D + ov), drop=.1), out=(-1, 0))  # noqa: F405
    flat_roof(h, back, g0 + 3.1, "#6f6d69", "#3b3b3a")
    draw_roofs(h, roofs)  # noqa: F405
    h.chimney(-.4, D / 2 - .6, .6, .6, ER + 1.0, ER + kR * (D / 2 + ov) - .3 + 1.0, "vh_brick", pots=[])
    solar(h, front_plane(EG, kG, ov), 1.1, 8.4, .3, 4.9, 5, 3, cell="#1a1f27", rim="#8d9296")
    ye = yR - .2
    h.gutter((-8.9, -ov, ye), (.67, -ov, ye), (0, -1, 0), "#7a7c7e", down=[(-8.6, -.06, gy(-8.6, 0))])
    yg = EG - kG * ov - .22
    h.gutter((.67, -ov, yg), (8.88, -ov, yg), (0, -1, 0), "#7a7c7e", down=[(.78, -.06, gy(.78, 0))])
    h.export()


HOUSES = {"vh_ribbon_box": ribbon_box, "vh_black_clad": black_clad, "vh_farm_pair": farm_pair}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
