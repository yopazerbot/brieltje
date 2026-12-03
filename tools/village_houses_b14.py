"""Hand-made houses among the generated ones, package B14: three newer houses at the start of Kapellenhoek, past the
church square, that the Kapellenhoek street model (tools/kapellenhoek.py) left as the village's blocks because they
were newer than the pictures it was made from: a house of rustic red brick with its gable to the street and a two-storey
annex clad in black boards, a narrow new house of pale grey-beige brick under dark tiles with a tall glazed strip over
its door, and a flat-roofed house of dark grey long bricks with a deep opening in its upper floor.

  blender -b -P tools/village_houses_b14.py -- web/public/models [vh_rustic_gable vh_new_beige vh_dark_cube vh_white_gable]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b13.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle or window dressing). None of
these houses is blurred in those pictures; the street's blurred houses keep their blocks. The dark house was still
being built in the newest pictures: it is drawn finished, its windows in the openings the pictures show. Sides the
pictures don't show are plain sides of the same house.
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
# 55. x 586.0, z -715.0: a house of rustic red brick, its gable to the street with two windows on each floor and a little
# one under the ridge, dark tiles, white frames; at its street end a two-storey annex clad in black boards, flat-roofed.
def rustic_gable():
    h = House("vh_rustic_gable", [580.82, -718.22], ([580.82, -718.22], [593.49, -716.5]), 6.36, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b8735b", "normalScale": .7},
        "vh_clad": {"texture": "cladding", "tint": "#262728", "stretch": (4, 1), "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2f3135", "normalScale": .3},
        **MATS})
    # u from the street end (-6.4, the annex) to the far gable (+6.4); d from the south side in.
    gy = h.ground
    ring = h.ring
    g0 = gy(2.0, 3.5)
    fl = g0 + .2
    E, D, u0, u1 = 5.5, 7.13, -2.47, 6.39
    k = (8.9 - E) / (D / 2)
    roof = gable_d(u0, u1, 0, D, E, k, ov=.25, oe=(.2, .2), under="#ecebe6", edge="#2b2c2e", board=.2)
    roofs = [roof]
    annex = [(-6.39, 0.0), (u0, 0.0), (u0, 2.95), (-4.81, 2.95), (-6.53, .06)]
    AY = 5.75
    flats = [(annex, AY)]
    W_ = dict(frame="#f2f2ef", reveal=.14)
    D_ = dict(frame="#1f2021", reveal=.12)
    ops = [at((u0, d), fl + 3.2, .85, 1.2, cols=2, **W_) for d in (4.0, 6.1)] + [at((u0, 5.05), E + .95, .5, .55, **W_)]  # the street gable, over the annex (its top window under the rakes)
    ops += [at((u, D), fl + .8, 1.1, 1.3, cols=2, **W_) for u in (-.6, 4.0)] + [at((1.7, D), fl, 1.0, 2.2, kind="door", door="#2a2b2d", panels="glazed", sill=False, step=(g0, .2), **W_)]
    ops += [at((u, D), fl + 3.2, 1.0, 1.2, cols=2, **W_) for u in (-.6, 4.0)]
    ops += [at((u1, d), fl + .8, .9, 1.3, cols=2, **W_) for d in (2.0, 5.1)] + [at((u1, 3.55), fl + 3.2, .9, 1.2, cols=2, **W_)]
    plinth = [(g0 + .3, "vh_stone", "#6b6763")]
    # The south side runs on past the house along the annex: the outline's edge, drawn here for the house's part.
    shell(h, roofs, flats, ops, plinth, skip=[(-4.0, 2.95), (-5.7, 1.5), (-6.45, .03), (0.0, 0.0)])
    side(h, roofs, flats, (u0, 0.0), (u1, 0.0), (0, -1), "vh_brick", ops=[op(u - u0, fl + .8, 1.1, 1.3, cols=2, **W_) for u in (.6, 3.8)]
         + [op(u - u0, fl + 3.2, 1.0, 1.2, cols=2, **W_) for u in (.6, 3.8)], bands=plinth)
    # The annex: black boards to its flat roof, a tall window to the street, a door to the drive.
    plain_walls(h, annex, AY, "vh_clad", ops={0: [op(2.0, fl + 3.1, 1.4, 1.2, cols=2, **D_)],
                                             2: [op(1.2, fl, 1.0, 2.2, kind="door", door="#1f2021", panels="plank", sill=False, step=(gy(-3.66, 3.3), .3, True), **D_)],
                                             3: [op(1.7, fl + .8, .9, 1.3, **D_), op(1.7, fl + 3.1, .7, 1.4, **D_)]}, skip=[1])
    side(h, roofs, flats, (u0, 0.0), (u0, 2.95), (-1, 0), "vh_brick")  # the house's own wall behind the annex, over its roof
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, annex, AY, "#1f2021", "#2c2c2c")
    zinc = "#3a3c3f"
    y = E - k * .25 - .2
    h.gutter((u0 - .2, -.25, y), (u1 + .2, -.25, y), (0, -1, 0), zinc, down=[(u1 - .1, -.05, gy(u1 - .1, -.05))])
    h.gutter((u0 - .2, D + .25, y), (u1 + .2, D + .25, y), (0, 1, 0), zinc)
    h.export()


# ======================================================================================================================
# 56. x 618.0, z -705.0: a narrow new house of pale grey-beige brick, its eaves to the street under dark tiles: a tall
# strip of glass over the door to the eaves, two tall windows beside the door and two square ones over them, dark frames.
def new_beige():
    h = House("vh_new_beige", [612.06, -705.72], ([617.47, -711.61], [612.06, -705.72]), 6.94, {
        "vh_brick": {"texture": "nb_brick", "tint": "#ddd6c6", "normalScale": .45},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2d2f33", "normalScale": .3},
        **MATS})
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .2
    E, D = 5.9, 10.08
    k = .85
    roof = gable_d(-4.0, 4.0, 0, D, E, k, ov=.25, oe=(.15, .15), under="#e2e0da", edge="#2b2c2e", board=.18)
    roofs = [roof]
    F_ = dict(frame="#34373b", reveal=.16)
    ops = [at((-2.55, 0), fl, 1.0, 2.35, kind="door", door="#34373b", panels="glazed", sill=False, step=(g0, .2), **F_),
           at((-2.55, 0), fl + 2.55, 1.0, E - fl - 2.85, cols=1, transom=.5, sill=False, **F_),
           at((.55, 0), fl + .1, .8, 2.25, sill=False, **F_), at((2.55, 0), fl + .1, .8, 2.25, sill=False, **F_),
           at((.55, 0), fl + 3.25, .85, .85, **F_), at((2.55, 0), fl + 3.25, .85, .85, **F_)]
    ops += [at((4.0, d), fl + .9, 1.0, 1.2, **F_) for d in (3.0, 7.5)] + [at((4.0, 5.0), fl + 3.3, .8, 1.0, **F_)]
    ops += [at((-4.0, 6.5), fl + .9, 1.2, 1.2, cols=2, **F_), at((-4.0, 5.0), E + .9, .6, .8, **F_)]
    ops += [at((-1.5, D), fl, 2.6, 2.3, cols=3, sill=False, **F_), at((2.2, D), fl + .9, 1.2, 1.3, cols=2, **F_),
            at((-1.5, D), fl + 3.2, 1.2, 1.1, cols=2, **F_), at((2.2, D), fl + 3.2, 1.2, 1.1, cols=2, **F_)]
    shell(h, roofs, [], ops, [(g0 + .25, "vh_stone", "#5f5f5d")])
    draw_roofs(h, roofs)  # noqa: F405
    zinc = "#3a3c3f"
    y = E - k * .25 - .2
    for d, o in ((-.25, -1), (D + .25, 1)):
        h.gutter((-4.15, d, y), (4.15, d, y), (0, o, 0), zinc, down=[(3.9, d + .2 * -o, gy(3.9, d))])
    h.export()


# ======================================================================================================================
# 57. x 608.0, z -687.0: a long flat-roofed house of two storeys in dark grey long bricks by the meadow, a deep opening
# in its upper floor at its end by the street (its reveals in warm brown), the door in its long side, a slim coping.
def dark_cube():
    h = House("vh_dark_cube", [598.56, -690.95], ([602.97, -695.81], [616.49, -683.9]), 6.98, {
        "vh_brick": {"texture": "nb_brick", "tint": "#5b5957", "stretch": (2.2, 1), "normalScale": .55},
        "vh_wood": {"texture": "cladding", "tint": "#8a5a3c", "stretch": (3, 1), "normalScale": .6},
        **MATS})
    gy = h.ground
    ring = h.ring
    g0 = gy(0, 3.4)
    fl = g0 + .2
    Y = g0 + 6.8
    F_ = dict(frame="#232425", reveal=.18)
    # u runs from the far end (-9) to the end by the street (+9); d from the long side to the street (0) back to the
    # white house's wall (6.9).
    deep = nearest_edge(ring, (4.8, -.37))[0]  # the long side's stretch by the street end, stepped out a little
    side_long = nearest_edge(ring, (-3.0, -.15))[0]
    near_end = nearest_edge(ring, (9.05, 3.0))[0]
    far_end = nearest_edge(ring, (-8.95, 3.4))[0]
    ops = {near_end: [op(2.85, fl + 3.3, 3.0, 1.7, cols=3, **dict(F_, reveal=.6)), op(2.85, fl, 2.4, 2.3, cols=2, sill=False, **F_)],
           deep: [op(2.14, fl, 1.0, 2.3, kind="door", door="#232425", panels="plank", sill=False, **F_), op(2.14, fl + 3.4, 1.2, 1.3, cols=2, **F_)],
           side_long: [op(s, fl, 2.2, 2.3, cols=2, sill=False, **F_) for s in (3.0, 8.0)] + [op(s, fl + 3.4, 2.4, 1.3, cols=2, **F_) for s in (3.0, 8.0)],
           far_end: [op(3.4, fl + 3.4, .9, 1.3, **F_), op(3.4, fl + .9, 1.4, 1.3, cols=2, **F_)]}
    walls = plain_walls(h, ring, Y, "vh_brick", ops=ops)
    # The deep upper opening's reveals in warm brown boards.
    W, N, T = walls[near_end]
    s0, s1, y0, y1 = 2.85 - 1.5, 2.85 + 1.5, fl + 3.3, fl + 5.0
    for a, b in ((s0, s0 + .02), (s1 - .02, s1)):
        h.wbox(W, N, T, "vh_wood", a, b, y0, y1, 0, .6, "#8a5a3c")
    h.wbox(W, N, T, "vh_wood", s0, s1, y1 - .02, y1, 0, .6, "#8a5a3c")
    flat_roof(h, ring, Y, "#3c3c3b", "#2f2f2f")
    h.export()


# ======================================================================================================================
# 58. x 600.0, z -684.0: beside the dark house, a new house of pale grey-white long bricks, its steep gable to the
# street under dark tiles, wide dark-framed windows; a narrower wing of one storey behind, a small dark annex at its side.
def white_gable():
    h = House("vh_white_gable", [595.18, -679.16], ([593.65, -685.08], [598.69, -690.55]), 7.24, {
        "vh_brick": {"texture": "nb_brick", "tint": "#e4e2dc", "stretch": (2.2, 1), "normalScale": .4},
        "vh_dark": {"texture": "nb_brick", "tint": "#55534f", "stretch": (2.2, 1), "normalScale": .5},
        "vh_roof": {"texture": "roof_tiles", "tint": "#34363a", "normalScale": .3},
        **MATS})
    gy = h.ground
    g0 = gy(0, 3.5)
    fl = g0 + .2
    ring = h.ring
    u0, u1, D = -3.95, 3.72, 7.66
    E = 5.6
    k = (10.0 - E) / ((u1 - u0) / 2)
    roof = gable_u(u0, u1, 0, D, E, k, ov=.2, oe=.2, under="#d9d7d1", edge="#2c2d2f", board=.16)
    roofs = [roof]
    wing = [(u0, D), (2.51, D), (2.51, 14.66), (-3.98, 14.67)]
    bump = [(u1, 5.09), (7.04, 5.14), (7.03, 7.68), (2.5, 7.66), (2.5, D), (u1, D)]
    WY, BY = g0 + 3.1, g0 + 3.0
    flats = [(wing, WY), (bump, BY)]
    F_ = dict(frame="#2a2b2d", reveal=.16)
    ops = [at((-1.5, 0), fl + .6, 2.8, 1.6, cols=3, **F_), at((2.15, 0), fl, 1.2, 2.3, kind="door", door="#2a2b2d", panels="glazed", sill=False, **F_),
           at((-1.5, 0), fl + 3.1, 2.2, 1.1, cols=2, **F_), at((2.1, 0), fl + 3.1, 1.1, 1.1, **F_), at((-.12, 0), E + 1.4, .7, .9, **F_)]
    ops += [at((u0, d), fl + .8, 1.6, 1.3, cols=2, **F_) for d in (2.5, 6.0)] + [at((u0, 4.2), fl + 3.2, 1.0, 1.0, **F_)]
    ops += [at((u1, 2.5), fl + .8, 1.2, 1.3, **F_), at((u1, 3.5), fl + 3.2, 1.0, 1.0, **F_)]
    ops += [at((-.7, 14.66), fl, 3.0, 2.2, cols=3, sill=False, **F_), at((-3.97, 11.0), fl + .8, 1.4, 1.2, cols=2, **F_), at((2.51, 11.0), fl + .8, 1.4, 1.2, cols=2, **F_)]
    plinth = [(g0 + .2, "vh_stone", "#4a4a48")]
    bump_edges = [(5.4, 5.11), (7.03, 6.4), (4.8, 7.67)]
    shell(h, roofs, flats, ops, plinth, skip=bump_edges)
    shell(h, roofs, flats, [at((7.03, 6.4), fl, 1.0, 2.2, kind="door", door="#2a2b2d", panels="plank", sill=False, **F_)], plinth, mesh="vh_dark",
          skip=[m for m in (((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(ring, ring[1:] + ring[:1]))
                if min(math.dist(m, q) for q in bump_edges) > .3])  # noqa: F405  (the annex's own three sides, dark)
    inner(h, roofs, flats, (-3.95, D), (2.51, D), WY, (0, 1))  # the house's back gable over the wing
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, wing, WY, "#3a3a39", "#2e2e2e")
    flat_roof(h, bump, BY, "#3a3a39", "#2e2e2e")
    zinc = "#3a3c3f"
    for uu, o in ((u0 - .2, -1), (u1 + .2, 1)):
        y = E - k * .2 - .2
        h.gutter((uu, -.2, y), (uu, D + .2, y), (o, 0, 0), zinc, down=[(uu - .2 * o, .25, gy(uu, .25))])
    h.export()


HOUSES = {"vh_rustic_gable": rustic_gable, "vh_new_beige": new_beige, "vh_dark_cube": dark_cube, "vh_white_gable": white_gable}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
