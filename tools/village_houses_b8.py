"""Hand-made houses among the generated ones, package B8: six houses on the street that runs south from the church
square, the first stretch from the square.

  blender -b -P tools/village_houses_b8.py -- web/public/models [vh_chimney_gable vh_arch_bungalow ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py; see tools/village_houses_b1.py for the names of the meshes and what the game does with
each). A house is named by its spot in the model's metres, never by an address. Its kind, colours and main openings
were compared with street-level pictures by eye; nothing was copied, traced or sampled from them, and nothing
personal is modelled (no number, name, text, sign, letterbox, car, shop goods or window dressing). None of these
houses is blurred in those pictures. Where the pictures show no side, the side is a plain one of the same house.
Several of these houses are a stack of the data's blocks (a ground floor over the whole plot, the storeys and the
lower parts behind on it): the model stands in for each of them (`extra`), and the parts behind get plain flat roofs.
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
# 30. x 603.0, z -814.3: a two-storey house of red brick, its roof's ridge along the street and its gable toward the
# square with a chimney at its top; white frames, a white door, pale stone lintels and a white board under the eaves; a
# garage beside it under a low tiled roof, its arched opening to the street and ivy over its far end; flat-roofed rooms
# and sheds behind on the long plot.
def chimney_gable():
    h = House("vh_chimney_gable", [588.13, -824.09], ([607.08, -810.8], [608.25, -814.67]), 4.45, {
        "vh_brick": {"texture": "nb_brick", "tint": "#8e4632", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4b4442", "normalScale": .3},
        "vh_roof2": {"texture": "roof_tiles", "tint": "#6d4838", "normalScale": .35},
        "vh_hedge": {"texture": "hedge", "tint": "#5d7a45"},
        **MATS})
    for first in ([599.25, -817.41], [608.24, -814.65], [597.99, -813.55], [590.82, -815.73]):
        extra(h, first)
    # u along the front (the gable toward the square at u -2.02, the garage at u 2 to 5.54), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl, E, k = g0 + .2, 5.5, .68
    fu = fl + 2.75
    main = gable_d(-2.02, 2.02, 0, 9.5, E, k, ov=.35, oe=(.22, 0), under=WHITE, edge="#3a3330", board=.3)
    garage = gable_d(2.02, 5.54, 0, 5.9, 2.85, .62, ov=.3, oe=(0, .15), under="#d8d2c6", edge="#4a3a30", board=.2, mesh="vh_roof2", ridge_mesh="vh_roof2")
    roofs = [main, garage]
    ring = h.ring
    F1 = clip(ring, lambda p: p[0] - 2.02, lambda p: p[1] - 5.9, lambda p: 9.45 - p[1])
    BACK = clip(ring, lambda p: p[1] - 9.45)
    flats = [(F1, 2.6), (BACK, 3.2)]
    W_ = dict(frame=WHITE, reveal=.16)
    stone = "#cfc6b4"
    ops = [at((-.85, 0), fl + .75, 1.35, 1.5, cols=2, lintel=stone, **W_),
           at((1.0, 0), fl, .95, 2.25, kind="door", door=WHITE, panels="glazed", sill=False, lintel=stone, step=(g0, .3), **W_),
           at((-.85, 0), fu + .35, 1.2, 1.35, cols=2, lintel=stone, **W_), at((1.0, 0), fu + .35, .9, 1.35, lintel=stone, **W_),
           at((3.77, 0), gy(3.77, -.3) + .02, 2.3, 2.15, kind="garage", door="#6b4a38", arch=True, sill=False),
           at((-2.02, 7.6), fl + .8, 1.0, 1.3, **W_), at((-2.02, 7.6), fu + .35, .9, 1.2, **W_), at((-2.02, 2.4), fu + .35, .9, 1.2, box=True, **W_),
           at((-2.02, 13.0), fl + .8, 1.2, 1.2, **W_), at((-2.02, 21.0), fl + .8, 1.0, 1.0, **W_),
           at((7.5, 25.85), fl + .8, 1.6, 1.2, cols=2, **W_), at((9.5, 19.0), fl + .8, 1.2, 1.2, **W_),
           at((5.37, 9.5), fl, .95, 2.1, kind="door", door="#e8e6e0", sill=False, step=(gy(5.7, 9.5), .3, True), **W_)]
    shell(h, roofs, flats, ops, [(g0 + .35, "vh_trim", "#5a4a42")])
    # The walls over the lower roofs: the house's side over the garage, its back over the rooms behind, the garage's back.
    inner(h, roofs, flats, (2.02, 0), (2.04, 9.5), 2.5, (1, 0))
    inner(h, roofs, flats, (2.04, 9.5), (-2.02, 9.5), 3.2, (0, 1), ops=[op(2.0, fu + .35, 1.0, 1.2, frame=WHITE)])
    inner(h, roofs, flats, (5.44, 5.9), (2.02, 5.9), 2.6, (0, 1))
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8a82")
    zinc = "#8e9295"
    ye = E - k * .35 - .24
    h.gutter((-2.24, -.35, ye), (2.24, -.35, ye), (0, -1, 0), zinc, down=[(1.95, -.07, gy(1.95, -.07))])
    r = main.height(-1.7, 4.75)
    h.chimney(-1.72, 4.75, .5, .7, r - .6, E + k * 5.1 + .6, "vh_brick", pots=[(0, 0)])
    # Ivy over the garage's far end, round the corner.
    rng = h.rng
    for i in range(26):
        u, y = 4.95 + rng.random() * .55, gy(5.2, -.2) + rng.random() * 2.6
        h.blob("vh_hedge", u, -.12 - rng.random() * .1, y, (.34, .14, .3), rings=3, steps=7)
    h.export()


# ======================================================================================================================
# 31. x 606.4, z -830.0: a bungalow of grey-brown brick under a dark brown roof, hipped toward the house before it, its
# eaves on a deep brown fascia; two round-arched windows and a round-arched white door with a fanlight, red brick arches
# over them; beside it a taller part of greyish buff brick, a white garage door below and two arched windows above,
# solar panels on its roof; and the red brick house of two storeys joined to it, its upper front under a steep roof of
# slates.
def arch_bungalow():
    h = House("vh_arch_bungalow", [604.53, -824.6], ([609.6, -822.72], [613.65, -833.64]), 4.68, {
        "vh_brick": {"texture": "nb_brick", "tint": "#8d7766", "normalScale": .55},
        "vh_buff": {"texture": "nb_brick", "tint": "#a89d8c", "normalScale": .5},
        "vh_red": {"texture": "nb_brick", "tint": "#9b4b37", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4a3a30", "normalScale": .35},
        "vh_roof2": {"texture": "roof_tiles", "tint": "#3f4246", "normalScale": .3},
        "vh_slate": {"texture": "roof_tiles", "tint": "#3a3f47", "normalScale": .25},
        **MATS})
    RED = extra(h, [598.37, -839.25])
    for first in ([609.1, -831.43], [605.3, -836.71], [615.7, -839.15], [610.61, -838.37]):
        extra(h, first)
    h.replace_roof([613.64, -833.62])  # the joined house's roof, a corner of it a hair inside the bungalow's block
    # u along the front (the house before it at u -6, the tall part at u 2.17 to 5.82, the red house to u 11.7), d back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .15
    fascia = "#4a3226"
    Eb, kb = 3.5, .6
    bung = Roof([(-5.82 - .55, -.5), (2.17, -.5), (2.17, 8.9 + .5), (-5.82 - .55, 8.9 + .5)],  # noqa: F405
                [eave((0, -.5), (0, 1), Eb - kb * .5, kb), eave((0, 9.4), (0, -1), Eb - kb * .5, kb), eave((-6.37, 0), (1, 0), Eb - kb * .55, kb)],  # noqa: F405
                under="#e3ddd0", edge=fascia, board=.42)
    tall = gable_d(2.17, 5.82, 0, 8.9, 5.71, .98, ov=.3, oe=(0, 0), under=WHITE, edge="#2f3134", board=.22, mesh="vh_roof2", ridge_mesh="vh_roof2")
    slate = Roof([(5.82, -.25), (11.76, -.25), (11.76, 4.49), (5.82, 4.49)],  # noqa: F405
                 [eave((0, -.25), (0, 1), 5.86, .58)], under=WHITE, edge=WHITE, board=.2, mesh="vh_slate", ridge_mesh="vh_slate")
    roofs = [bung, tall, slate]
    UP = [(5.79, 4.49), (9.2, 4.49), (9.21, 11.76), (5.79, 11.77)]
    RL1 = clip(RED, lambda p: p[1] - 11.77)
    RL2 = clip(RED, lambda p: p[0] - 9.2, lambda p: p[1] - 4.49, lambda p: 11.77 - p[1])
    BACK = clip(h.ring, lambda p: p[1] - 8.9)
    flats = [(BACK, 2.9), (UP, 8.62), (RL1, 2.85), (RL2, 2.85)]
    W_ = dict(frame=WHITE, reveal=.16)
    bands = [(g0 + .3, "vh_trim", "#5f5048")]
    ops = [at((-5.82, 2.8), fl + .8, 1.0, 1.3, **W_), at((-6.37, 7.3), fl + .8, 1.0, 1.3, **W_),
           at((-1.0, 10.68), fl, .95, 2.1, kind="door", door="#e8e6e0", sill=False, **W_), at((4.0, 8.9), fl + .8, 1.4, 1.2, cols=2, **W_)]
    shell(h, roofs, [(BACK, 2.9)], ops, bands, skip=[(0, 0), (5.81, 4.4)])
    # The front: the bungalow's two arched windows and its door with side lights under one arched fanlight; the tall
    # part in buff brick, its white garage door and two arched windows upstairs.
    a = -5.8234
    front = [op(-4.25 - a, fl + .75, 1.0, 1.75, arch=True, **W_), op(-2.7 - a, fl + .75, 1.0, 1.75, arch=True, **W_),
             op(.35 - a, fl, .95, 2.1, kind="door", door=WHITE, panels="glazed", sill=False, step=(g0, .3), **W_),
             op(-.4 - a, fl, .3, 2.1, sill=False, **W_), op(1.1 - a, fl, .3, 2.1, sill=False, **W_),
             op(.35 - a, fl + 2.15, 1.8, .95, arch=True, cols=3, sill=False, **W_)]
    W, N, T = h.wall((a, 0), (2.17, 0), top_over(roofs, (a, 0), (2.17, 0)), front, bands=bands, out=(0, -1))  # noqa: F405
    dress(h, W, N, T, front)
    up = [op(4.0 - 2.17, gy(4.0, -.3) + .02, 2.5, 2.15, kind="garage", door="#f0efeb", sill=False),
          op(2.95 - 2.17, fl + 2.95, .85, 1.35, arch=True, **W_), op(4.85 - 2.17, fl + 2.95, .9, 1.1, arch=True, **W_)]
    W, N, T = h.wall((2.17, 0), (5.8234, 0), top_over(roofs, (2.17, 0), (5.8234, 0)), up, mesh="vh_buff", bands=bands, out=(0, -1))  # noqa: F405
    # Over the bungalow's roof: the tall part's gable toward it; its gable toward the red house, over that one's roof.
    inner(h, roofs, flats, (2.17, 0), (2.17, 8.9), 3.2, (-1, 0), mesh="vh_buff")
    inner(h, roofs, flats, (5.7983, 8.8965), (5.8234, 0), 5.6, (1, 0), mesh="vh_buff")
    inner(h, roofs, flats, (5.7983, 8.8965), (2.17, 8.88), 2.8, (0, 1), mesh="vh_buff", ops=[op(1.8, fl + 3.0, .9, 1.2, frame=WHITE)])
    # The red house joined to it: two storeys, its upper front under slates, its back part higher with a flat roof.
    rops = [at((7.0, 0), fl + .75, 1.2, 1.35, box=True, **W_), at((8.55, 0), fl, .95, 2.2, kind="door", door="#e8e6e0", panels="glazed", sill=False, step=(g0, .3), **W_),
            at((9.6, 0), fl + 1.55, .35, .6, arch=True, **W_), at((10.75, 0), fl + .75, 1.3, 1.35, box=True, **W_),
            at((7.4, 0), fl + 3.05, 1.8, 1.35, cols=2, **W_), at((10.5, 0), fl + 3.05, 1.2, 1.35, cols=2, **W_),
            at((11.7, 8.0), fl + .8, 1.0, 1.2, **W_), at((8.0, 16.2), fl + .8, 1.4, 1.2, cols=2, **W_)]
    shell(h, roofs, flats, rops, [(g0 + .3, "vh_trim", "#5f5048")], mesh="vh_red", ring=RED, skip=[(5.81, 4.4)])
    for p, q, o in (((9.2, 4.49), (9.21, 11.76), (1, 0)), ((9.21, 11.76), (5.79, 11.77), (0, 1)), ((11.71, 4.49), (9.2, 4.49), (0, 1))):
        inner(h, roofs, flats, p, q, 2.85, o, mesh="vh_red", ops=[op(1.5, fl + 3.1, 1.0, 1.2, frame=WHITE)] if o == (0, 1) and p[0] < 9.3 else [])
    inner(h, roofs, flats, (5.8234, 0), (5.7983, 8.8965), 5.6, (-1, 0), mesh="vh_red")
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, BACK, 2.9, "#8f8a82")
    flat_roof(h, UP, 8.62, WHITE)
    for r in (RL1, RL2):
        flat_roof(h, r, 2.85, "#8f8a82")
    solar(h, tall.planes[0], 2.45, 5.55, .35, 3.9, 3, 2)
    h.gutter((-6.37, -.5, Eb - kb * .5 - .3), (2.17, -.5, Eb - kb * .5 - .3), (0, -1, 0), "#6a5040", down=[(-5.75, -.07, gy(-5.75, -.07))])
    h.gutter((5.9, -.25, 5.86 - .25), (11.7, -.25, 5.86 - .25), (0, -1, 0), "#e8e8e4", down=[(11.6, -.07, gy(11.6, -.07))])
    h.export()


# ======================================================================================================================
# 32. x 611.0, z -845.4: a red brick house with its steep gable to the street, white boards along it; a french window
# with a black iron balcony in the gable between two windows behind closed white roller shutters; a white door with a
# side light and a wide window below; a bluestone plinth; lower rooms behind.
def balcony_gable():
    h = House("vh_balcony_gable", [614.01, -849.04], ([615.6, -840.44], [617.85, -846.42]), 4.09, {
        "vh_brick": {"texture": "nb_brick", "tint": "#9c4a35", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3c3f44", "normalScale": .3},
        "vh_hedge": {"texture": "hedge", "tint": "#b3ad5a"},
        **MATS})
    for first in ([604.85, -844.49],):
        extra(h, first)
    # u along the front (toward the house before it at u -3.19, its side bay at u 3.2 to 4.29), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl, E, k = g0 + .2, 4.15, 1.03
    main = gable_u(-3.19, 3.2, 0, 11.49, E, k, ov=.32, oe=.3, under=WHITE, edge=WHITE, board=.28)
    roofs = [main]
    ring = h.ring
    BAY = clip(ring, lambda p: p[0] - 3.2, lambda p: 11.49 - p[1])
    MID = clip(ring, lambda p: p[1] - 11.49, lambda p: 16.8 - p[1])
    BACK = clip(ring, lambda p: p[1] - 16.8)
    flats = [(BAY, 3.3), (MID, 3.6), (BACK, 2.6)]
    W_ = dict(frame=WHITE, reveal=.16)
    blue = "#5f6163"
    ops = [at((-1.75, 0), fl, 1.0, 2.25, kind="door", door=WHITE, panels="glazed", sill=False, step=(g0, .35), **W_),
           at((-2.6, 0), fl, .4, 2.25, sill=False, **W_),
           at((1.3, 0), fl + .7, 2.2, 1.55, cols=3, box=True, **W_),
           at((0, 0), fl + 2.75, 1.25, 2.1, cols=2, sill=False, **W_),
           at((-2.05, 0), fl + 2.95, .8, 1.2, kind="garage", door="#f2f1ec", sill=False, reveal=.12),
           at((2.05, 0), fl + 2.95, .8, 1.2, kind="garage", door="#f2f1ec", sill=False, reveal=.12),
           at((-3.19, 5.5), fl + .8, 1.0, 1.3, **W_), at((-3.19, 9.5), fl + .8, 1.0, 1.3, **W_),
           at((4.29, 7.2), fl + .8, 1.2, 1.3, cols=2, **W_), at((3.2, 2.3), fl + .8, .9, 1.3, **W_),
           at((-2.0, 24.26), fl + .8, 1.6, 1.2, cols=2, **W_),  # (the back window on the back wall, the side door clear of its corner)
           at((2.3, 19.3), fl, .95, 2.1, kind="door", door="#e8e6e0", sill=False, step=(gy(2.6, 19.3), .3, True), **W_)]
    shell(h, roofs, flats, ops, [(g0 + .5, "vh_stone", blue)])
    inner(h, roofs, flats, (3.2, 4.46), (3.2, 11.49), 3.3, (1, 0))
    inner(h, roofs, flats, (3.6, 11.49), (-3.19, 11.49), 3.6, (0, 1), ops=[op(3.4, E + .9, .8, 1.0, frame=WHITE)])
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8a82")
    # The balcony: a thin slab on two brackets, a railing of black iron bars.
    yb = fl + 2.7
    h.box("vh_stone", -.95, .95, -.72, 0, yb - .14, yb, "#bdb8ae")
    iron = "#1d1d1c"
    h.box("vh_metal_small", -.95, .95, -.72, -.66, yb + .95, yb + 1.0, iron)
    for u0, u1, d0, d1 in ((-.95, -.9, -.72, 0), (.9, .95, -.72, 0)):
        h.box("vh_metal_small", u0, u1, d0, d0 + .05, yb, yb + 1.0, iron)
        h.box("vh_metal_small", u0, u1, d0, d1, yb + .95, yb + 1.0, iron)
    for i in range(17):
        u = -.85 + i * .106
        h.box("vh_metal_small", u - .012, u + .012, -.71, -.686, yb, yb + .96, iron)
    zinc = "#8e9295"
    for u, o in ((-3.19 - .32, -1), (3.2 + .32, 1)):
        y = E - k * .32 - .22
        h.gutter((u, -.3, y), (u, 11.79, y), (o, 0, 0), zinc, down=[(u - o * .25, .1, gy(u - o * .25, .1))])
    # A low golden hedge before the front, the path to the door kept free.
    for u in (.3, .65, 1.0, 1.35, 1.7, 2.05, 2.4, 2.75, 3.0):
        y = gy(u, -.45)
        h.blob("vh_hedge", u, -.45, y + .12, (.3, .3, .32), rings=4, steps=9)
    h.export()


# ======================================================================================================================
# 33. x 615.6, z -856.6: a narrow house of dark red brick, two storeys under a low roof behind a dark eaves board; its
# windows and door under white stone heads with ears and a keystone, a grey rendered plinth; a long single storey behind
# it on the plot.
def narrow_house():
    h = House("vh_narrow_house", [603.94, -865.05], ([618.08, -851.19], [620.39, -854.94]), 4.19, {
        "vh_brick": {"texture": "nb_brick", "tint": "#8a3c2c", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#34373c", "normalScale": .3},
        **MATS})
    extra(h, [609.14, -856.69])
    gy = h.ground
    g0 = gy(0, -.3)
    fl, E, k = g0 + .3, 5.72, .39
    fu = fl + 2.85
    dark = "#2f3134"
    main = gable_d(-2.2, 2.2, 0, 10.5, E, k, ov=.45, oe=(.15, .15), under=dark, edge=dark, board=.42)
    roofs = [main]
    BACK = clip(h.ring, lambda p: p[1] - 10.5)
    flats = [(BACK, 2.9)]
    W_ = dict(frame=WHITE, reveal=.18)
    head = "#ece8df"
    ops = [at((-1.1, 0), fl, .95, 2.25, kind="door", door="#5b3b2a", panels="glazed", sill=False, step=(g0, .3), surround=head, **W_),
           at((.85, 0), fl + .75, 1.35, 1.55, cols=2, transom=.75, surround=head, **W_),
           at((-1.0, 0), fu + .35, .95, 1.4, cols=2, surround=head, **W_), at((.85, 0), fu + .35, 1.1, 1.4, cols=2, surround=head, **W_),
           at((2.2, 6.5), fu + .4, .9, 1.2, **W_), at((-2.2, 7.5), fl + .8, .9, 1.2, **W_),
           at((2.2, 14.0), fl + .8, 1.0, 1.1, **W_), at((0, 19.3), fl, .95, 2.1, kind="door", door="#5b3b2a", sill=False, **W_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .9, "vh_stone", "#9a9a96")])
    inner(h, roofs, flats, (2.2, 10.5), (-2.2, 10.5), 2.9, (0, 1), ops=[op(2.2, fu + .4, 1.0, 1.2, frame=WHITE)])
    # The heads: a white stone cornice with ears over each front opening, a keystone in its middle.
    for u, y, w in ((-1.1, fl + 2.25, .95), (.85, fl + .75 + 1.55, 1.35), (-1.0, fu + .35 + 1.4, .95), (.85, fu + .35 + 1.4, 1.1)):
        (W, N, T), s = spot(h.ring, walls, (u, 0))
        h.wbox(W, N, T, "vh_stone", s - w / 2 - .22, s + w / 2 + .22, y + .1, y + .3, -.06, 0, head)
        h.wbox(W, N, T, "vh_stone", s - .1, s + .1, y + .02, y + .36, -.09, 0, head)
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, BACK, 2.9, "#8f8a82")
    # A small flat canopy over the door, the chimney by the ridge.
    h.box("vh_stone", -1.75, -.45, -.55, 0, fl + 2.55, fl + 2.62, "#3a3a3a")
    cu, cd = h.local((613.07, -856.53))
    r = main.height(cu, cd)
    h.chimney(cu, cd, .55, .55, r - .5, E + k * 5.6 + .7, "vh_brick", pots=[(0, 0)])
    h.export()


# ======================================================================================================================
# 34. x 618.0, z -804.5: a house of red brick, two storeys under a dark roof with its ridge along the street and its
# gable toward the square, anthracite frames, two windows upstairs behind roller shutters, a bluestone plinth; beside it,
# toward the square, a single storey of old mixed brick with a flat roof, a glass door and a wide shop window.
def shop_wing():
    h = House("vh_shop_wing", [619.51, -797.89], ([613.48, -799.67], [616.39, -810.26]), 4.58, {
        "vh_brick": {"texture": "nb_brick", "tint": "#9a4d3a", "normalScale": .6},
        "vh_old": {"texture": "mixed_brick", "tint": "#d8b4a0", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3d4044", "normalScale": .3},
        **MATS})
    # u along the front (the shop at u 1.38 to 5.49, toward the square), d from the front back.
    gy = h.ground
    g0 = gy(-2, -.3)
    fl, E, k = g0 + .25, 5.5, .8
    fu = fl + 2.85
    main = gable_d(-5.49, 1.38, 0, 8.86, E, k, ov=.32, oe=(.2, .2), under="#dcd6cc", edge="#2c2e31", board=.24)
    roofs = [main]
    ring = h.ring
    SHOP = clip(ring, lambda p: p[0] - 1.38, lambda p: 6.4 - p[1])
    BACK = clip(ring, lambda p: p[1] - 8.86)
    SIDE = clip(ring, lambda p: -5.49 - p[0], lambda p: 8.86 - p[1])
    flats = [(SHOP, 3.5), (BACK, 3.0), (SIDE, 3.0)]
    frame = "#33363a"
    W_ = dict(frame=frame, reveal=.16)
    ops = [at((-3.6, 0), fl + .55, 2.3, 1.6, cols=2, **W_), at((-1.75, 0), fl, 1.0, 2.3, kind="door", door="#4a4d50", panels="glazed", sill=False, step=(g0, .45), **W_),
           at((-.85, 0), fl + .55, .45, 1.6, **W_),
           at((-4.15, 0), fu + .4, 1.0, 1.3, box=True, **W_), at((-2.8, 0), fu + .4, 1.0, 1.3, box=True, **W_), at((-1.2, 0), fu + .4, 1.2, 1.3, cols=2, **W_),
           at((-5.49, 1.8), fu + .4, .9, 1.2, **W_), at((-6.4, 6.0), fl + .8, 1.0, 1.2, **W_),
           at((0, 17.2), fl + .8, 1.6, 1.2, cols=2, **W_), at((-4.3, 12.95), fl, .95, 2.1, kind="door", door="#4a4d50", sill=False, **W_)]
    bands = [(g0 + .45, "vh_stone", "#5c5e60")]
    walls = shell(h, roofs, flats, ops, bands, skip=[(3.4, 0), (5.5, 3.0), (3.5, 6.33), (1.58, 12.0)])
    # The east side behind the shop in two: up to the gable as far as the back wall, then at the back's flat roof
    # (the main roof's eaves over the back would otherwise hold it up 30 cm past the back wall).
    east = (1.5223, 8.86)
    House.wall(h, (1.4841, 6.3554), east, wall_top(roofs, (1.4841, 6.3554), east), mesh="vh_brick", bands=bands, out=(1, 0))
    House.wall(h, east, (1.6515, 17.3321), 3.0 - .06, mesh="vh_brick", bands=bands, out=(1, 0))
    # The shop: its own walls in old brick, a glass door by the house and a wide window to the street.
    sops = [at((2.0, 0), g0 + .12, 1.0, 2.35, sill=False, **W_), at((3.85, 0), g0 + .12, 2.6, 2.35, cols=2, sill=False, **W_)]
    shop_ring = SHOP
    shell(h, [], [(SHOP, 3.5)], sops, [(g0 + .12, "vh_stone", "#6a6c6e")], mesh="vh_old", ring=shop_ring, skip=[(1.38, 3.0)])
    inner(h, roofs, flats, (1.38, 0), (1.43, 6.4), 3.5, (1, 0), ops=[op(3.2, fu + .4, .9, 1.2, frame=frame)])
    inner(h, roofs, flats, east, (-5.49, 8.86), 3.0, (0, 1), ops=[op(3.5 + (east[0] - 1.48), fu + .4, 1.2, 1.2, frame=frame)])  # from the east wall
    inner(h, roofs, flats, (-5.4361, 3.6864), (-5.49, 8.86), 3.0, (-1, 0))  # the gable over the flat-roofed side strip
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, SHOP, 3.5, "#3a3a3a", "#2e2e2e")
    flat_roof(h, BACK, 3.0, "#8f8a82")
    flat_roof(h, SIDE, 3.0, "#8f8a82")
    # A soldier course over the ground floor's openings, a bluestone step along the front, a lamp by the door.
    (W, N, T), sa = spot(h.ring, walls, (-5.4, 0))
    _, sb = spot(h.ring, walls, (1.3, 0))
    h.wbox(W, N, T, "vh_brick", min(sa, sb), max(sa, sb), fl + 2.35, fl + 2.6, -.025, 0, "#7d3b2c")
    h.box("vh_stone", -5.49, -.3, -.5, 0, g0 - .1, g0 + .12, "#6a6c6e")
    zinc = "#8e9295"
    ye = E - k * .32 - .24
    h.gutter((-5.69, -.32, ye), (1.58, -.32, ye), (0, -1, 0), zinc, down=[(-5.4, -.07, gy(-5.4, -.07))])
    h.export()


# ======================================================================================================================
# 35. x 629.4, z -840.0: a pair under two roofs. Toward the square, red brick with a buff stone plinth, a white garage
# door under a brick soldier course, a wide window and a chimney by the ridge; the other half of grey-brown brick on a
# dark plinth, small-paned windows under brick arches and a round-arched door, its upper half glazed in small panes.
def brick_pair():
    h = House("vh_brick_pair", [625.49, -842.42], ([624.22, -836.79], [625.49, -842.42]), 4.64, {
        "vh_brick": {"texture": "nb_brick", "tint": "#a35440", "normalScale": .6},
        "vh_grey": {"texture": "nb_brick", "tint": "#8a8076", "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3b3e44", "normalScale": .3},
        **MATS})
    extra(h, [633.32, -833.83])
    GREY = extra(h, [639.45, -839.63])
    extra(h, [635.11, -846.62])
    extra(h, [637.119, -840.096])
    # u along the front (the grey half at u -9.05 to -2.89, the red one to u 2.88), d from the front back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .2
    fu = fl + 2.75
    red = gable_d(-2.89, 2.88, 0, 9.45, 5.38, .89, ov=.3, oe=(0, .25), under=WHITE, edge="#2f3134", board=.22)
    grey = gable_d(-9.05, -2.89, 0, 8.46, 5.97, .875, ov=.3, oe=(.2, 0), under="#e8e5dd", edge="#2f3134", board=.22)
    lean = Roof([(-9.15, 8.46), (-3.0, 8.46), (-3.0, 14.5), (-9.15, 14.5)], [eave((0, 14.5), (0, -1), 3.71 - .26 * .27, .26)],  # noqa: F405
                under="#e8e5dd", edge="#2f3134", board=.18)
    roofs = [red, grey, lean]
    RBACK = clip(h.ring, lambda p: p[1] - 9.45)
    JOG = clip(h.ring, lambda p: p[0] - 2.88, lambda p: 9.45 - p[1])
    flats = [(RBACK, 2.6), (JOG, 2.6)]
    W_ = dict(frame=WHITE, reveal=.16)
    buff = "#c8b48e"
    rops = [at((-1.55, 0), gy(-1.55, -.3) + .02, 2.4, 2.15, kind="garage", door="#f2f1ec", sill=False),
            at((1.45, 0), fl + .7, 2.0, 1.5, cols=3, **W_),
            at((-1.35, 0), fu + .35, 1.8, 1.35, cols=3, **W_), at((1.55, 0), fu + .35, 1.1, 1.35, cols=2, **W_),
            at((2.88, 2.0), fl + .75, 1.0, 1.3, kind="garage", door="#f2f1ec", sill=False, reveal=.12), at((2.88, 2.0), fu + .35, .9, 1.25, **W_),
            at((2.88, 7.3), fl, .95, 2.15, kind="door", door="#e8e6e0", panels="glazed", sill=False, **W_), at((2.88, 7.3), fu + .35, .9, 1.25, **W_),
            at((0, 17.1), fl + .8, 1.6, 1.2, cols=2, **W_)]
    rwalls = shell(h, roofs, flats, rops, [(g0 + .55, "vh_stone", buff)], skip=[(-2.95, 5.0)])
    gops = [at((-8.1, 0), fl + .7, 1.05, 1.45, mun=(3, 2), **W_), at((-6.6, 0), fl + .7, 1.05, 1.45, mun=(3, 2), **W_),
            at((-4.0, 0), fl, 1.05, 2.35, kind="door", door="#857d70", arch=True, sill=False, step=(g0, .3), **W_),
            at((-7.4, 0), fu + .4, .95, 1.15, mun=(2, 2), **W_), at((-4.6, 0), fu + .4, 1.05, 1.35, mun=(3, 2), **W_),
            at((-9.05, 4.0), fu + .4, .8, 1.0, **W_), at((-9.1, 11.5), fl + .8, 1.0, 1.1, **W_), at((-6.0, 14.22), fl, .95, 2.1, kind="door", door="#857d70", sill=False, **W_)]
    gbands = [(g0 + .5, "vh_stone", "#4a4440")]
    gwalls = shell(h, roofs, [], gops, gbands, mesh="vh_grey", ring=GREY, bottoms=[((-2.95, 5.0), 2.5)])
    # Brick arches over the grey half's front openings.
    for u, y, w in ((-8.1, fl + 2.15, 1.05), (-6.6, fl + 2.15, 1.05), (-7.4, fu + 1.55, .95), (-4.6, fu + 1.75, 1.05)):
        (W, N, T), s = spot(GREY, gwalls, (u, 0))
        seg_arch(h, W, N, T, s - w / 2 - .05, s + w / 2 + .05, y, .12, .14, "vh_grey", "#6e645b", steps=6)  # noqa: F405
    # The walls over the lower roofs: each half's back.
    inner(h, roofs, flats, (2.88, 9.45), (-2.89, 9.45), 2.6, (0, 1), ops=[op(2.9, fu + .35, 1.2, 1.25, frame=WHITE)])
    inner(h, roofs, [], (-2.95, 8.46), (-9.05, 8.46), 5.0, (0, 1), mesh="vh_grey")
    # A soldier course over the red garage door.
    (W, N, T), s = spot(h.ring, rwalls, (-1.55, 0))
    h.wbox(W, N, T, "vh_brick", s - 1.35, s + 1.35, gy(-1.55, -.3) + 2.17, gy(-1.55, -.3) + 2.42, -.025, 0, "#8a4434")
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8a82")
    rr = red.height(1.83, 4.73)
    h.chimney(1.83, 4.73, .55, .55, rr - .5, 5.38 + .89 * 5.0 + .7, "vh_brick", pots=[(0, 0)])
    zinc = "#8e9295"
    h.gutter((-2.89, -.3, 5.38 - .89 * .3 - .24), (3.13, -.3, 5.38 - .89 * .3 - .24), (0, -1, 0), zinc, down=[(2.8, -.07, gy(2.8, -.07))])
    h.gutter((-9.25, -.3, 5.97 - .875 * .3 - .24), (-2.89, -.3, 5.97 - .875 * .3 - .24), (0, -1, 0), zinc, down=[(-8.95, -.07, gy(-8.95, -.07))])
    h.export()


HOUSES = {"vh_chimney_gable": chimney_gable, "vh_arch_bungalow": arch_bungalow, "vh_balcony_gable": balcony_gable,
          "vh_narrow_house": narrow_house, "vh_shop_wing": shop_wing, "vh_brick_pair": brick_pair}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
