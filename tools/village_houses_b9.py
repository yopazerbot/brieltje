"""Hand-made houses among the generated ones, package B9: five houses further along the street that runs south from
the church square, past its bend, on its south-west side.

  blender -b -P tools/village_houses_b9.py -- web/public/models [vh_rose_gable vh_grey_cube ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b8.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, car or window dressing). None of these
houses is blurred in those pictures. Where the pictures show no side, the side is a plain one of the same house.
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


# ======================================================================================================================
# 36. x 645.0, z -856.0: a storey and a half of rosy hand-made brick, its steep gable to the street under brown-red
# tiles, one window in the gable and one below; a side bay, lower rooms and an annex with its own small gables behind.
def rose_gable():
    h = House("vh_rose_gable", [654.7, -847.97], ([634.39, -854.77], [635.46, -862.68]), 4.44, {
        "vh_brick": {"texture": "mixed_brick", "tint": "#e0a487", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#7a4434", "normalScale": .35},
        **MATS})
    ANNEX = extra(h, [646.96, -849.2])
    for first in ([647.31, -851.64], [651.37, -851.02], [646.43, -845.49]):
        extra(h, first)
    # u along the front gable, d from it back (the annex at u 7.8 to 11.6).
    gy = h.ground
    g0 = gy(0, -.3)
    fl, E, k = g0 + .15, 2.55, .98
    main = gable_u(-3.99, 3.99, 0, 16.55, E, k, ov=.3, oe=.3, under="#d8cfc2", edge="#5a3a2e", board=.22)
    wing = gable_u(5.36, 7.83, 13.2, 21.04, 2.7, 1.8, ov=.2, oe=.2, under="#d8cfc2", edge="#5a3a2e", board=.18)
    annex = gable_u(7.83, 11.6, 13.18, 22.2, 2.54, 1.3, ov=.2, oe=.2, under="#d8cfc2", edge="#5a3a2e", board=.18)
    roofs = [main, wing, annex]
    ring = h.ring
    BAY = clip(ring, lambda p: -3.99 - p[0])
    REAR = clip(ring, lambda p: p[1] - 16.55, lambda p: 5.36 - p[0])
    MID = clip(ring, lambda p: p[0] - 3.99, lambda p: 5.36 - p[0])
    ABACK = clip(ANNEX, lambda p: p[1] - 22.2)
    flats = [(BAY, 2.4), (REAR, 2.6), (MID, 2.6), (ABACK, 2.3)]
    frame = "#3a332e"
    W_ = dict(frame=frame, reveal=.16)
    ops = [at((.3, 0), fl + .75, 1.05, 1.45, cols=2, **W_), at((.1, 0), E + 1.1, 1.1, 1.05, cols=2, **W_),
           at((-3.99, 3.0), fl + .8, 1.4, 1.3, cols=2, **W_), at((-3.99, 7.5), fl, .95, 2.15, kind="door", door="#4a3a30", sill=False, step=(g0, .3), **W_),
           at((3.99, 4.5), fl + .8, 1.8, 1.3, cols=2, **W_), at((3.99, 10.0), fl + .8, 1.0, 1.3, **W_),
           at((-5.85, 12.4), fl + .8, 1.2, 1.2, **W_), at((2.0, 21.04), fl, 2.4, 2.15, cols=3, sill=False, **W_)]
    bands = [(g0 + .3, "vh_stone", "#6e5a50")]
    shell(h, roofs, flats, ops, bands, skip=[(7.9, 17.0)])
    aops = [at((11.6, 18.0), fl + .8, 1.0, 1.1, **W_), at((9.7, 29.7), gy(9.7, 29.9) + .02, 2.6, 2.1, kind="garage", door="#5a4436", sill=False)]
    shell(h, roofs, flats, aops, bands, ring=ANNEX, skip=[(7.9, 17.0)])
    inner(h, roofs, flats, (3.99, 16.55), (-3.88, 16.55), 2.5, (0, 1))
    inner(h, roofs, flats, (11.6, 22.2), (7.83, 22.2), 2.2, (0, 1))
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8a82")
    zinc = "#7a6a5e"
    for u, o in ((-4.29, -1), (4.29, 1)):
        y = E - k * .3 - .22
        h.gutter((u, -.3, y), (u, 16.85, y), (o, 0, 0), zinc, down=[(u - o * .25, .2, gy(u - o * .25, .2))])
    h.export()


# ======================================================================================================================
# 37. x 647.5, z -875.0: a modern house of pale grey brick in two flat-roofed boxes, the front one taller with a wide
# window high in it, the other set back with a tall slit window; the ground floor glazed behind a screen of clipped
# trees on stems; a low wing behind.
def grey_cube():
    h = House("vh_grey_cube", [652.55, -879.33], ([641.72, -880.41], [641.29, -874.44]), 2.77, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b2b1ac", "normalScale": .45, "stretch": (1.6, 1)},
        "vh_hedge": {"texture": "hedge", "tint": "#6f8f4c"},
        **MATS})
    extra(h, [651.5, -870.27])
    # u along the front box (toward the set-back box at u 3 to 6.4), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .1
    ring = h.ring
    FRONT = clip(ring, lambda p: 3.0 - p[0], lambda p: 10.5 - p[1])
    SIDE = clip(ring, lambda p: p[0] - 3.0, lambda p: 10.5 - p[1])
    BACK = clip(ring, lambda p: p[1] - 10.5)
    YF, YS, YB = 6.6, 5.9, 3.2
    flats = [(FRONT, YF), (SIDE, YS), (BACK, YB)]
    dark = "#2c2e30"
    W_ = dict(frame=dark, reveal=.2, sill=False)
    ops = [at((-1.2, 0), fl, 3.0, 2.5, cols=3, **W_), at((1.85, 0), fl, 1.05, 2.5, kind="door", door=dark, panels="glazed", step=(gy(1.85, -.3), .35, True), **W_),
           at((-.9, 0), fl + 3.6, 3.6, 1.7, cols=2, **W_),
           at((4.7, 5.32), fl + 2.65, .35, 2.65, **W_), at((4.7, 5.32), fl, 2.6, 2.5, cols=2, **W_),  # the slit starts over the glazing
           at((-2.99, 3.0), fl + 3.6, .9, 1.5, **W_), at((-2.99, 8.0), fl + .2, 1.6, 2.3, cols=2, **W_),
           at((6.42, 8.0), fl + 3.4, 1.2, 1.4, **W_), at((3.4, 15.9), fl, 2.6, 2.3, cols=2, **W_)]
    shell(h, [], flats, ops, [(g0 + .15, "vh_stone", "#5a5c5e")])
    inner(h, [], flats, (3.0, 0), (3.02, 5.33), YS, (1, 0))
    inner(h, [], flats, (6.42, 10.5), (-2.97, 10.5), YB, (0, 1), ops=[op(3.0, fl + 3.4, 1.4, 1.4, frame=dark, sill=False)])
    for r, y in flats:
        flat_roof(h, r, y, "#8e8d89", "#3a3a3a")
    # The screen: clipped trees on stems along the front, their crowns one long box.
    y0 = min(gy(u, -2.2) for u in (-4.0, 3.0))
    h.box("vh_hedge", -4.2, 3.4, -2.6, -1.8, y0 + 1.9, y0 + 3.5)
    for u in (-3.6, -1.4, .8, 2.9):
        h.rod("vh_trim", (u, -2.2, gy(u, -2.2) - .1), (u, -2.2, y0 + 2.0), .06, 6, "#5a4a3e")
        h.block("nb_brown", [(u - .1, -2.3), (u + .1, -2.3), (u + .1, -2.1), (u - .1, -2.1)], gy(u, -2.2) - .1, y0 + 3.5)
    # A low box hedge under it and a white gravel bed.
    h.box("vh_hedge", -4.0, 2.4, -1.4, -.8, g0 - .1, g0 + .7)
    h.export()


# ======================================================================================================================
# 38. x 650.8, z -893.3: a villa in the English cottage style: a ground floor of brown-red brick, the upper floor and its
# steep gable to the street rendered cream between dark timbers, a dark brown roof, a cross gable on its side and a
# tall brick chimney.
def tudor_villa():
    h = House("vh_tudor_villa", [646.05, -897.44], ([642.1, -889.39], [642.56, -896.77]), 3.24, {
        "vh_brick": {"texture": "nb_brick", "tint": "#8f5a46", "normalScale": .6},
        "vh_render": {"texture": "plaster", "tint": "#e8dfca", "normalScale": .4},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4a3b33", "normalScale": .35},
        **MATS})
    # u along the front gable (the cross gable toward +u), d from it back.
    gy = h.ground
    g0 = max(gy(u, -.3) for u in (-3.6, 0, 3.6))
    fl = g0 + .15
    E, k = 5.45, 1.0
    main = gable_u(-3.85, 4.85, 0, 17.2, E, k, ov=.35, oe=.35, under="#d6cdbd", edge="#3a2c22", board=.24)
    cross = gable_d(2.0, 5.46, 8.7, 13.6, 5.2, 1.15, ov=.3, oe=(0, .3), under="#d6cdbd", edge="#3a2c22", board=.22)
    roofs = [main, cross]
    ring = h.ring
    # (the west flat roof only over the low annex in front of d 9.68, not along the wall behind it, where the door is)
    flats = [(clip(ring, lambda p: -3.85 - p[0], lambda p: 9.6793 - p[1]), 3.0), (clip(ring, lambda p: p[0] - 4.85, lambda p: p[1] - 13.6), 3.0)]
    W_ = dict(frame=WHITE, reveal=.16)
    ops = [at((-1.9, 0), fl + .8, 1.1, 1.35, mun=(3, 2), **W_), at((1.4, 0), fl + .8, 1.1, 1.35, mun=(3, 2), **W_),
           at((.5, 0), fl + 3.4, 1.4, 1.2, mun=(2, 2), **W_), at((.5, 0), E + 1.6, .6, .8, **W_),
           at((-3.7, 2.0), fl + .8, 1.0, 1.3, mun=(3, 2), **W_), at((-4.1, 12.0), fl + .8, 1.4, 1.3, mun=(3, 2), **W_),
           at((-4.12, 14.5), gy(-4.45, 14.5) + .02, .95, 2.15, kind="door", door="#4a3a30", sill=False, **W_),
           at((4.3, 4.5), fl + .8, 1.0, 1.3, mun=(3, 2), **W_), at((5.46, 11.0), fl + .8, 1.4, 1.3, mun=(3, 2), **W_), at((5.46, 11.0), fl + 3.5, 1.0, 1.0, mun=(2, 2), **W_),
           at((2.5, 17.2), fl + .8, 1.6, 1.3, cols=2, **W_)]
    bands = [(g0 + .35, "vh_stone", "#5e4a3e"), (fl + 2.9, "vh_brick", None)]
    walls = shell(h, roofs, flats, ops, bands, mesh="vh_render")
    # The main walls standing over the two flat roofs, up to the main roof and the cross gable's back eaves.
    inner(h, roofs, flats, (-3.7047, 3.4963), (-4.1703, 9.6793), 3.0, (-1, 0), mesh="vh_render")
    inner(h, roofs, flats, (4.85, 13.6), (4.85, 17.1847), 3.0, (1, 0), mesh="vh_render")
    inner(h, roofs, flats, (5.46, 13.6), (4.85, 13.6), 3.0, (0, 1), mesh="vh_render")
    # Timbers on the front gable: posts between the floor band and the rakes, two rails, braces at the ends.
    tim = "#3a2c22"
    yb = fl + 2.9
    h.box("vh_trim", -3.75, 3.75, -.06, 0, yb - .02, yb + .14, tim)
    h.box("vh_trim", -3.75, 3.75, -.06, 0, E - .12, E + .02, tim)
    for u in (-3.6, -2.4, -1.3, -.3, 1.3, 2.3, 3.5):
        top = main.height(u, 0) - .12
        h.box("vh_trim", u - .07, u + .07, -.06, 0, yb, top, tim)
    for u0, u1 in ((-3.6, -2.4), (2.3, 3.5)):
        h.rod("vh_trim", (u0, -.03, yb + .1), (u1, -.03, E - .1), .06, 4, tim)
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8a82")
    cu, cd = h.local((654.33, -891.78))
    h.chimney(cu, cd, .7, .7, main.height(cu, cd) - .6, 11.4, "vh_brick", pots=[(-.15, 0), (.15, 0)])
    zinc = "#6e6258"
    # Downpipes against the walls: by the front corner on the left, against the cross gable's front on the right.
    for u, o, pipe in ((-4.2, -1, (-3.76, .2)), (5.2, 1, (5.15, 8.6))):
        y = E - k * .35 - .22
        h.gutter((u, -.35, y), (u, 17.55, y), (o, 0, 0), zinc, down=[(*pipe, gy(*pipe))])
    h.export()


# ======================================================================================================================
# 39. x 606.5, z -918.6: a bungalow of orange-red brick under a terracotta roof, its ridge along the street and a gable
# at its end; small-paned white windows, a round-arched green door with a fanlight and a wide round-arched garage door
# of green boards; a chimney on the ridge.
def green_doors():
    h = House("vh_green_doors", [604.6, -925.91], ([603.56, -910.54], [599.13, -922.27]), 2.8, {
        "vh_brick": {"texture": "nb_brick", "tint": "#a9553d", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#9a4a32", "normalScale": .35},
        **MATS})
    extra(h, [603.56, -910.54])
    # u along the front (the gable end at u +6.27), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .2
    Ef, kf, kb, dr = 2.9, .71, .53, 5.35
    ridge = Ef + kf * dr
    main = Roof([(-6.29, -.35), (6.27 + .3, -.35), (6.27 + .3, 11.39 + .35), (-6.29, 11.39 + .35)],  # a hair past the end wall: covers() is strict  # noqa: F405
                [eave((0, -.35), (0, 1), Ef - kf * .35, kf), eave((0, 11.39 + .35), (0, -1), ridge - kb * (11.39 + .35 - dr), kb)],
                under="#e4ddd0", edge="#6b3a2a", board=.22)
    roofs = [main]
    ring = h.ring
    SIDE = clip(ring, lambda p: -6.3 - p[0])
    BACK = clip(ring, lambda p: p[1] - 11.39, lambda p: p[0] + 6.27)
    flats = [(SIDE, 2.5), (BACK, 2.6)]
    green = "#2f4a3a"
    W_ = dict(frame=WHITE, reveal=.16)
    ops = [at((-4.6, 0), fl + .7, 1.2, 1.4, cols=2, transom=.7, **W_), at((-2.9, 0), fl + .7, 1.2, 1.4, cols=2, transom=.7, **W_),
           at((-1.1, 0), fl, 1.0, 2.35, kind="door", door=green, panels="plank", arch=True, sill=False, step=(g0, .3), **W_),
           at((.25, 0), fl + 1.2, .55, .6, **W_),
           at((3.3, 0), gy(3.3, -.3) + .05, 2.6, 2.3, kind="door", door=green, panels="plank", arch=True, sill=False, frame=green, reveal=.18),
           at((6.27, 3.0), fl + .8, 1.2, 1.3, cols=2, **W_), at((6.27, dr), ridge - 1.6, .8, .9, **W_), at((6.27, 8.5), fl + .8, 1.0, 1.3, **W_),
           at((-6.27, 3.0), fl + .8, 1.0, 1.3, **W_), at((0, 13.7), fl + .8, 1.6, 1.2, cols=2, **W_),
           at((-7.9, 9.0), fl, .95, 2.1, kind="door", door=green, sill=False, step=(gy(-8.2, 9.0), .3, True), **W_)]  # the gable's window under its apex
    walls = shell(h, roofs, flats, ops, [(g0 + .35, "vh_stone", "#8a6a5a")])
    inner(h, roofs, flats, (-6.27, 6.4), (-6.27, 11.39), 2.4, (-1, 0))
    inner(h, roofs, flats, (5.29, 11.39), (-4.17, 11.39), 2.5, (0, 1))
    # Brick arches over the two doors, a soldier course over the windows.
    for u, w, y in ((-1.1, 1.0, fl + 2.35), (3.3, 2.6, gy(3.3, -.3) + 2.35)):
        (W, N, T), s = spot(ring, walls, (u, 0))
        seg_arch(h, W, N, T, s - w / 2 - .05, s + w / 2 + .05, y - w / 2, w / 2, .2, "vh_brick", "#8e4030", steps=10)  # noqa: F405
    for u in (-4.6, -2.9):
        (W, N, T), s = spot(ring, walls, (u, 0))
        h.wbox(W, N, T, "vh_brick", s - .7, s + .7, fl + 2.1, fl + 2.32, -.02, 0, "#8e4030")
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8a82")
    r = main.height(-2.2, dr)
    h.chimney(-2.2, dr, .6, .6, r - .5, ridge + .9, "vh_brick", pots=[(0, 0)])
    h.rod("vh_metal_small", (-2.2, dr, ridge + 1.3), (-2.2, dr, ridge + 1.9), .015, 4, "#1d1d1c")
    h.box("vh_metal_small", -2.45, -1.95, dr - .02, dr + .02, ridge + 1.7, ridge + 1.85, "#1d1d1c")
    zinc = "#8e9295"
    h.gutter((-6.27, -.35, Ef - kf * .35 - .22), (6.57, -.35, Ef - kf * .35 - .22), (0, -1, 0), zinc, down=[(6.2, -.07, gy(6.2, -.07))])
    h.export()


# ======================================================================================================================
# 40. x 606.0, z -953.0: a long flat-roofed bungalow of tan brick under a broad white fascia, a plinth of rough grey stone,
# its windows behind half-drawn roller shutters and a dark door with a side light; a chimney; its garages in a wing set
# back beside it.
def flat_bungalow():
    h = House("vh_flat_bungalow", [608.76, -959.02], ([599.27, -966.42], [597.49, -947.55]), 1.7, {
        "vh_brick": {"texture": "nb_brick", "tint": "#9b7659", "normalScale": .55},
        **MATS})
    # u along the front (the garage wing toward +u), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .45
    Y = 3.3
    flats = [(h.ring, Y)]
    W_ = dict(frame=WHITE, reveal=.16)
    sh = "#e9e8e4"
    ops = [at((-7.5, 0), fl + .55, 2.2, 1.45, cols=2, box=True, **W_),
           at((-5.4, 0), fl, 1.0, 2.15, kind="door", door="#33302c", panels="glazed", sill=False, step=(g0, .5), **W_), at((-4.6, 0), fl, .45, 2.15, sill=False, **W_),
           at((-2.6, 0), fl + .55, 1.4, 1.45, cols=2, box=True, **W_),
           at((1.2, 0), fl + .55, 2.6, 1.45, cols=3, box=True, **W_), at((4.7, 0), fl + .55, 2.6, 1.45, cols=3, box=True, **W_),
           at((7.9, 0), fl + .55, 1.6, 1.45, cols=2, box=True, **W_),
           at((11.6, 10.94), gy(11.6, 10.6) + .02, 2.5, 2.1, kind="garage", door="#6a4a36", sill=False),
           at((15.0, 10.94), gy(15.0, 10.6) + .02, 2.5, 2.1, kind="garage", door="#6a4a36", sill=False),
           at((-9.48, 4.0), fl + .55, 1.2, 1.3, **W_), at((-9.48, 8.0), fl + .55, 1.2, 1.3, **W_),
           at((-6.0, 10.1), fl, 2.4, 2.15, cols=3, sill=False, **W_), at((5.9, 13.47), fl + .55, 1.6, 1.3, cols=2, **W_),
           at((17.38, 16.0), fl + .55, 1.0, 1.0, **W_)]
    bands = [(g0 + .75, "vh_stone", "#8a8682"), (Y - .42, "vh_brick", None)]
    walls = shell(h, [], flats, ops, bands, mesh="vh_trim")
    # The roller shutters half drawn: a white panel in the top half of each front window.
    for u, w in ((-7.5, 2.2), (-2.6, 1.4), (1.2, 2.6), (4.7, 2.6), (7.9, 1.6)):
        (W, N, T), s = spot(h.ring, walls, (u, 0))
        h.wbox(W, N, T, "vh_trim", s - w / 2, s + w / 2, fl + .55 + .7, fl + .55 + 1.45, .1, .12, sh)
    flat_roof(h, h.ring, Y, WHITE, "#3a3a3a")
    h.chimney(-6.2, 5.0, .6, .6, Y - .2, Y + 1.3, "vh_brick", pots=[(0, 0)])
    h.chimney(13.0, 16.0, .45, .45, Y - .2, Y + .8, "vh_brick")
    h.export()


HOUSES = {"vh_rose_gable": rose_gable, "vh_grey_cube": grey_cube, "vh_tudor_villa": tudor_villa,
          "vh_green_doors": green_doors, "vh_flat_bungalow": flat_bungalow}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
