"""Hand-made houses among the generated ones, package B10: four on and behind the main street west of the church
square, past the school: a farm round a yard on the street, the low barn at its corner, and on the lane behind them a
white house with shutters and a white bungalow.

  blender -b -P tools/village_houses_b10.py -- web/public/models [vh_court_farm vh_corner_barn ...]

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


def anchors(h, W, s_list, y, color="#2a2624"):
    """Wall anchors of iron, an S on its end, on a barn's wall (W from House.wall)."""
    for s in s_list:
        h.poly("vh_metal_small", [W(s - .03, y - .35, -.025), W(s + .03, y - .35, -.025), W(s + .03, y + .35, -.025), W(s - .03, y + .35, -.025)], None, color)


def lean_to(fp, low_edge, inward, y, k, **kw):
    """A roof of one plane over the plan ring fp: its low eaves on the line through low_edge, rising k toward `inward`."""
    return Roof(fp, [eave(low_edge, inward, y, k)], **kw)  # noqa: F405


# ======================================================================================================================
# 41. x 413.4, z -779.8: an old farm of red brick round a yard on the main street: the long barn on the pavement, its
# blind wall under dark pantiles with wall anchors on it, a wing running back, the farmhouse of two storeys across the
# yard, a steep barn beside it with open bays behind, and a lean-to by the gate.
def court_farm():
    h = House("vh_court_farm", [405.87, -792.9], ([407.27, -796.54], [422.98, -790.52]), 3.259, {
        "vh_brick": {"texture": "nb_brick", "tint": "#a65b45", "normalScale": .65},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4f4743", "normalScale": .4},
        **MATS})
    for first in ([423.99, -772.5], [410.37, -777.78], [401.475, -781.502]):
        extra(h, first)
    h.replace_roof([434.69, -774.08])  # the town house's roof by the gate, over its wall: the town model hides it too
    # u along the street (toward the corner barn), d from the street back.
    gy = h.ground
    g0 = gy(-8.0, -.3)
    fl = g0 + .1
    under, edge = "#cfc6b8", "#3e3632"
    A = gable_d(-8.41, 8.42, 0, 5.72, 3.84, .86, ov=.3, oe=(.25, .25), under=under, edge=edge, board=.2)
    B = gable_u(-.3, 8.42, 4.0, 16.2, 3.84, .6, ov=.3, oe=0, under=under, edge=edge, board=.2)
    C = gable_d(-.2, 10.38, 16.2, 25.47, 3.84, .94, ov=.3, oe=(0, .25), under=under, edge=edge, board=.2)
    D = gable_d(-13.32, -.2, 15.77, 25.48, 5.77, .81, ov=.3, oe=(.3, 0), under=under, edge=edge, board=.22)
    E = lean_to([(-16.2, 7.0), (-13.1, 7.0), (-13.1, 16.0), (-16.2, 16.0)], (-16.2, 0), (1, 0), 2.95, .4, under=under, edge=edge, board=.18)
    roofs = [A, B, C, D, E]
    frame, wood, green = "#e6e2d8", "#5a4636", "#3d5143"
    W_ = dict(frame=frame, reveal=.18)
    ops = [at((-8.41, 2.8), fl, 1.15, 2.2, kind="door", door=wood, panels="plank", sill=False, **W_),
           at((-4.4, 5.72), fl, 2.8, 2.85, kind="door", door=green, panels="plank", sill=False, frame=green, reveal=.2),
           at((-1.6, 5.72), fl + 1.0, .8, .8, **W_),
           at((-.3, 8.2), fl + .9, .9, 1.0, cols=2, **W_), at((-.3, 12.6), fl, 1.0, 2.1, kind="door", door=wood, sill=False, **W_),
           at((-11.4, 15.77), fl + .8, 1.1, 1.35, cols=2, **W_), at((-8.6, 15.77), fl + .8, 1.1, 1.35, cols=2, **W_),
           at((-6.1, 15.77), fl, 1.0, 2.2, kind="door", door="#4a3a2e", panels="plank", sill=False, step=(g0, .25), **W_),
           at((-3.1, 15.77), fl + .8, 1.1, 1.35, cols=2, **W_),
           at((-11.4, 15.77), fl + 3.1, 1.0, 1.2, cols=2, **W_), at((-8.6, 15.77), fl + 3.1, 1.0, 1.2, cols=2, **W_),
           at((-6.1, 15.77), fl + 3.1, 1.0, 1.2, cols=2, **W_), at((-3.1, 15.77), fl + 3.1, 1.0, 1.2, cols=2, **W_),
           at((-10.0, 25.48), fl + .8, 1.0, 1.3, cols=2, **W_), at((-4.5, 25.48), fl + .8, 1.0, 1.3, cols=2, **W_),
           at((-10.0, 25.48), fl + 3.1, 1.0, 1.2, cols=2, **W_), at((-4.5, 25.48), fl + 3.1, 1.0, 1.2, cols=2, **W_),
           at((-13.32, 20.5), fl + .8, 1.0, 1.3, cols=2, **W_), at((-13.32, 20.5), fl + 4.6, .7, .8, **W_),
           at((2.6, 25.47), gy(2.6, 25.8) + .02, 3.0, 2.6, kind="door", door="#3a2f28", panels="plank", sill=False, frame="#3a2f28", reveal=.25),
           at((7.4, 25.47), gy(7.4, 25.8) + .02, 3.0, 2.6, kind="door", door="#3a2f28", panels="plank", sill=False, frame="#3a2f28", reveal=.25),
           at((10.38, 20.8), fl + 1.2, .7, .8, **W_), at((8.42, 9.0), fl + 1.3, .6, .6, **W_),
           at((-13.17, 11.5), fl + 1.0, .8, .9, **W_)]
    bands = [(g0 + .4, "vh_stone", "#8f8c86")]
    walls = shell(h, roofs, [], ops, bands)
    inner(h, roofs, [], (-.2, 25.48), (-.2, 15.77), 3.6, (1, 0))
    # Wall anchors on the long blind wall to the street, and on the farmhouse under its eaves.
    (W, N, T), s = spot(h.ring, walls, (0, 0))
    anchors(h, W, [s - 6.3, s - 2.2, s + 2.0, s + 6.1], 3.1)
    (W, N, T), s = spot(h.ring, walls, (-6.0, 15.77))
    anchors(h, W, [s - 5.0, s + 5.2], 5.2)
    draw_roofs(h, roofs)  # noqa: F405
    # The farmhouse's chimneys at its ends, a gutter along the street.
    ridge = 5.77 + .81 * (25.48 - 15.77) / 2
    for u in (-12.6, -1.0):
        dm = (15.77 + 25.48) / 2
        h.chimney(u, dm, .55, .55, D.height(u, dm) - .5, ridge + .8, "vh_brick", pots=[(0, 0)])
    zinc = "#7d7f80"
    y = 3.84 - .86 * .3 - .22
    h.gutter((-8.66, -.3, y), (8.67, -.3, y), (0, -1, 0), zinc, down=[(-8.2, -.07, gy(-8.2, -.07))])
    h.export()


# ======================================================================================================================
# 42. x 383.0, z -783.0: a low barn of old red brick at the farm's corner, its gable end to the street with one small
# arched window, a long blind side under dark pantiles with a lean-to along it, a green door to the street and an open
# shelter at its back under orange pantiles.
def corner_barn():
    h = House("vh_corner_barn", [386.39, -775.03], ([384.6, -790.07], [379.02, -792.34]), 3.385, {
        "vh_brick": {"texture": "nb_brick", "tint": "#9e5944", "normalScale": .7},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4b4441", "normalScale": .4},
        "vh_pantile": {"texture": "roof_tiles", "tint": "#b0623f", "normalScale": .4},
        **MATS})
    for first in ([390.63, -785.56], [382.47, -782.255]):
        extra(h, first)
    # u along the street end (the lean-to toward -u), d from the street back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .1
    under, edge = "#cfc6b8", "#3e3632"
    main = gable_u(-7.4, 3.08, 0, 16.65, 3.3, .45, ov=.3, oe=.25, under=under, edge=edge, board=.2)
    side = lean_to([(-10.6, 1.65), (-7.4, 1.65), (-7.4, 13.5), (-10.6, 13.5)], (-10.6, 0), (1, 0), 2.6, .2, under=under, edge=edge, board=.18)
    shelter = lean_to([(-10.55, 13.0), (-5.4, 13.0), (-5.4, 16.65), (-10.55, 16.65)], (0, 16.65), (0, -1), 2.45, .25,
                      under=under, edge="#8a4a30", board=.16, mesh="vh_pantile", ridge_mesh="vh_pantile")
    roofs = [main, side, shelter]
    green, wood = "#3b5a44", "#4a3a2e"
    W_ = dict(frame="#5a4a3e", reveal=.2)
    ops = [at((0, 0), fl + 1.5, .6, .85, arch=True, **W_),
           at((-7.4, 1.91), fl, 1.0, 2.05, kind="door", door=green, panels="plank", sill=False, frame=green, reveal=.18),
           at((3.08, 6.0), fl + 1.2, .7, .7, **W_), at((3.08, 11.5), fl, 1.1, 2.1, kind="door", door=wood, panels="plank", sill=False, **W_),
           at((-1.0, 16.65), gy(-1.0, 17.0) + .02, 2.6, 2.3, kind="door", door=wood, panels="plank", sill=False, frame=wood, reveal=.22),
           at((-5.4, 14.6), fl, .9, 1.9, kind="door", door=wood, panels="plank", sill=False, **W_)]
    walls = shell(h, roofs, [], ops, [(g0 + .3, "vh_stone", "#8f8c86")])
    (W, N, T), s = spot(h.ring, walls, (-10.34, 7.0))
    anchors(h, W, [s - 3.5, s + 3.5], 2.25)
    (W, N, T), s = spot(h.ring, walls, (0, 0))
    seg_arch(h, W, N, T, s - .4, s + .4, fl + 1.5 + .85 - .3, .25, .14, "vh_brick", "#8a4636", steps=8)  # noqa: F405
    draw_roofs(h, roofs)  # noqa: F405
    # The shelter's posts at its open corner.
    for u, d in ((-10.3, 16.4), (-10.3, 13.35)):
        h.box("vh_trim", u - .08, u + .08, d - .08, d + .08, gy(u, d) - .1, shelter.height(u, d) - .05, "#4a3a2e")
        h.block("nb_brown", [(u - .1, d - .1), (u + .1, d - .1), (u + .1, d + .1), (u - .1, d + .1)], gy(u, d) - .1, 2.6)
    h.export()


# ======================================================================================================================
# 43. x 432.0, z -720.0: a tall white house of two storeys under a steep slate roof with a small bell turret on its
# ridge, its windows with transoms between louvred shutters; a lower white wing with a round window in its gable, and
# a flat-roofed garage clad in pale boards before it.
def shutter_manor():
    h = House("vh_shutter_manor", [446.66, -725.96], ([420.98, -725.91], [433.99, -721.54]), 5.72, {
        "vh_brick": {"texture": "nb_brick", "tint": "#eeede8", "normalScale": .3},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3e434a", "normalScale": .25},
        "vh_clad": {"texture": "cladding", "tint": "#d3cbbf", "normalScale": .4},
        **MATS})
    for first in ([433.99, -721.539], [442.156, -727.487], [439.441, -719.174]):
        extra(h, first)
    # u along the front (the wing and the garage toward -u), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .45
    E, k = 7.59, .87
    under, edge = "#ecebe6", "#2f3338"
    main = gable_d(-6.86, 6.86, 0, 10.05, E, k, ov=.35, oe=(.3, .3), under=under, edge=edge, board=.26)
    wing = gable_u(-11.03, -6.86, 0, 9.8, 2.75, .8, ov=.25, oe=.25, under=under, edge=edge, board=.2)
    roofs = [main, wing]
    ring = h.ring
    GARAGE = clip(ring, lambda p: -9.2 - p[0], lambda p: .55 - p[1])
    flats = [(GARAGE, 3.1)]
    W_ = dict(frame=WHITE, reveal=.2)
    shut = "#dedfdb"
    bays = (-5.3, -2.65, 2.65, 5.3)
    ops = [at((u, 0), fl + .35, 1.2, 2.05, cols=2, transom=1.5, **W_) for u in bays]
    ops += [at((u, 0), fl + 3.55, 1.2, 1.85, cols=2, transom=1.35, **W_) for u in bays + (0,)]
    ops += [at((0, 0), fl, 1.15, 2.45, kind="door", door="#e9e7e1", panels="glazed", sill=False, step=(g0, .45), **W_)]
    ops += [at((6.86, u), fl + .35, 1.1, 2.0, cols=2, transom=1.45, **W_) for u in (3.0, 7.2)]
    ops += [at((6.86, u), fl + 3.55, 1.1, 1.8, cols=2, transom=1.3, **W_) for u in (3.0, 7.2)]
    ops += [at((u, 10.05), fl + .35, 1.2, 2.0, cols=2, transom=1.45, **W_) for u in (-4.5, 0, 4.5)]
    ops += [at((u, 10.05), fl + 3.55, 1.2, 1.8, cols=2, transom=1.3, **W_) for u in (-4.5, 0, 4.5)]
    ops += [at((-8.1, 0), fl - .3, .95, 2.2, kind="door", door="#e9e7e1", panels="glazed", sill=False, step=(g0, .15), **W_),
            at((-11.03, 6.5), fl + .4, 1.0, 1.3, cols=2, **W_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .35, "vh_stone", "#4a4c4f")])
    # The main wall above the wing's roof, at the wing's side.
    inner(h, roofs, flats, (-6.86, 9.8), (-6.86, 0), 2.6, (-1, 0))
    # Louvred shutters open beside every window on the front and the side, and the round window in the wing's gable.
    for u in bays:
        for y, hh in ((fl + .35, 2.05), (fl + 3.55, 1.85)):
            (W, N, T), s = spot(ring, walls, (u, 0))
            shutters(h, W, N, T, Opening(s, y, 1.2, hh), shut)  # noqa: F405
            for j in range(1, 9):
                yy = y + hh * j / 9
                h.wbox(W, N, T, "vh_frames_small", s - 1.22, s - .64, yy - .012, yy + .012, -.06, -.045, "#c9cac6")
                h.wbox(W, N, T, "vh_frames_small", s + .64, s + 1.22, yy - .012, yy + .012, -.06, -.045, "#c9cac6")
    (W, N, T), s = spot(ring, walls, (0, 0))
    shutters(h, W, N, T, Opening(s, fl + 3.55, 1.2, 1.85), shut)  # noqa: F405
    for u in (3.0, 7.2):
        for y, hh in ((fl + .35, 2.0), (fl + 3.55, 1.8)):
            (W, N, T), s = spot(ring, walls, (6.86, u))
            shutters(h, W, N, T, Opening(s, y, 1.1, hh), shut)  # noqa: F405
    (W, N, T), s = spot(ring, walls, (-8.1, 0))
    yo, ra, rb = 3.35, .34, .25
    ell = lambda f, i: (s + ra * f * math.cos(math.pi * i / 8), yo + rb * f * math.sin(math.pi * i / 8))
    h.poly("vh_glass", [W(*ell(1, i), -.01) for i in range(16)], N, "#1d2226")
    for i in range(16):
        a, b, c, e = ell(1, i), ell(1, i + 1), ell(1.35, i + 1), ell(1.35, i)
        h.poly("vh_trim", [W(*a, -.03), W(*b, -.03), W(*c, -.03), W(*e, -.03)], N, WHITE)
    # The garage's front: pale boards over the whole door, the rest white.
    (W, N, T), s = spot(ring, walls, (-13.4, -8.24))
    h.wbox(W, N, T, "vh_clad", s - 2.6, s + 2.4, g0 + .05, 3.0, -.04, 0)
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#d9d8d3", "#3a3a3a")
    ridge = E + k * 10.05 / 2
    # Chimneys at the gable ends, roof windows, and the bell turret on the ridge.
    for u in (-6.2, 6.2):
        h.chimney(u, 5.0, .6, .8, main.height(u, 5.0) - .5, ridge + 1.0, "vh_brick", cap="#8f8c86")
    for u in (-3.0, 3.0):
        solar(h, main.planes[0], u - .4, u + .4, 2.2, 3.1, 1, 1, cell="#1d232a", rim="#3a3f45", lift=.05)
    tu, td = -1.2, 5.025
    h.box("vh_brick", tu - .4, tu + .4, td - .4, td + .4, ridge - .5, ridge + .9, WHITE)
    for a, b in (((tu - .4, td - .4), (tu + .4, td - .4)), ((tu + .4, td - .4), (tu + .4, td + .4)),
                 ((tu + .4, td + .4), (tu - .4, td + .4)), ((tu - .4, td + .4), (tu - .4, td - .4))):
        h.poly("vh_roof", [(a[0] + (a[0] - tu) * .2, a[1] + (a[1] - td) * .2, ridge + .9), (b[0] + (b[0] - tu) * .2, b[1] + (b[1] - td) * .2, ridge + .9),
                           (tu, td, ridge + 1.7)], None, "#3a3f45")
    h.rod("vh_metal_small", (tu, td, ridge + 1.7), (tu, td, ridge + 2.2), .02, 4, "#2a2c2e")
    zinc = "#e6e6e2"
    y = E - k * .35 - .22
    h.gutter((-7.16, -.35, y), (7.16, -.35, y), (0, -1, 0), zinc, down=[(-6.75, -.07, gy(-6.75, -.07)), (6.75, -.07, gy(6.75, -.07))])
    h.export()


# ======================================================================================================================
# 44. x 470.0, z -702.0: a white bungalow of painted brick under a hipped roof of grey slates with two chimneys and a
# roof window, a glazed porch in dark frames at one end, a red-brown door and shutters at the other.
def slate_bungalow():
    h = House("vh_slate_bungalow", [464.48, -701.9], ([464.19, -702.65], [474.21, -707.28]), 6.589, {
        "vh_brick": {"texture": "nb_brick", "tint": "#ebeae4", "normalScale": .3},
        "vh_roof": {"texture": "roof_tiles", "tint": "#555a61", "normalScale": .25},
        **MATS})
    extra(h, [463.46, -695.86])
    # u along the front (the porch toward +u), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .3
    Ey, k = 2.6, .55
    u0, u1, d0, d1 = -10.43, 9.47, -1.18, 10.45
    hip = Roof([(u0, d0), (u1, d0), (u1, d1), (u0, d1)],  # noqa: F405
               [eave((0, d0), (0, 1), Ey, k), eave((0, d1), (0, -1), Ey, k), eave((u0, 0), (1, 0), Ey, k), eave((u1, 0), (-1, 0), Ey, k)],
               under="#ecebe6", edge="#3b3f44", board=.22)
    roofs = [hip]
    ring = h.ring
    BACK = clip(ring, lambda p: p[1] - 10.06)
    flats = [(BACK, 2.75)]
    dark, red = "#2b2d2f", "#7a3a2c"
    W_ = dict(frame=WHITE, reveal=.16)
    ops = [at((7.3, .8), fl - .2, 3.1, 2.3, cols=3, sill=False, frame=dark, reveal=.1),
           at((3.6, 0), fl + .6, 1.4, 1.35, cols=2, **W_), at((.3, 0), fl + .6, 2.6, 1.35, cols=3, **W_),
           at((-3.3, 0), fl + .6, 1.4, 1.35, cols=2, **W_),
           at((-6.6, -.78), fl, 1.0, 2.1, kind="door", door=red, panels="plank", sill=False, step=(g0, .3), **W_),
           at((-8.6, -.78), fl + .6, 1.0, 1.35, cols=2, **W_),
           at((9.07, 5.5), fl + .6, 1.2, 1.3, cols=2, **W_), at((-10.0, 5.5), fl + .6, 1.2, 1.3, cols=2, **W_),
           at((4.0, 10.1), fl + .6, 1.6, 1.3, cols=2, **W_), at((-1.5, 10.1), fl, 2.2, 2.15, cols=3, sill=False, **W_),
           at((-7.5, 11.22), fl + .6, 1.2, 1.2, cols=2, **W_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .3, "vh_stone", "#57595b")])
    for u, w in ((-8.6, 1.0),):
        (W, N, T), s = spot(ring, walls, (u, -.78))
        shutters(h, W, N, T, Opening(s, fl + .6, w, 1.35), red)  # noqa: F405
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#d9d8d3")
    ridge = Ey + k * (d1 - d0) / 2
    for u in (-3.5, 3.0):
        dm = (d0 + d1) / 2
        h.chimney(u, dm, .5, .6, hip.height(u, dm) - .4, ridge + .8, "vh_brick", pots=[(0, 0)])
    solar(h, hip.planes[0], 1.0, 1.7, 1.6, 2.5, 1, 1, cell="#1d232a", rim="#3a3f45", lift=.05)
    zinc = "#8e9295"
    y = Ey - .22
    h.gutter((u0, d0, y), (u1, d0, y), (0, -1, 0), zinc, down=[(-9.6, -.85, gy(-9.6, -.85))])
    h.export()


HOUSES = {"vh_court_farm": court_farm, "vh_corner_barn": corner_barn, "vh_shutter_manor": shutter_manor,
          "vh_slate_bungalow": slate_bungalow}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
