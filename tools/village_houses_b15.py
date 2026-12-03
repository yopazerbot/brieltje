"""Hand-made houses among the generated ones, package B15: the farm buildings behind the red brick house with the white
garage door on Stefaan Glorieuxstraat, round a small yard: a long barn rendered grey under dark fibre-cement sheets, its
gable to the yard by the street with a wide door, an older wing under red pantiles across the yard and a low link
between them; and on the main street's west end a house of buff brick with a round-arched doorway in pale stone and a
bay window over a canopy.

  blender -b -P tools/village_houses_b15.py -- web/public/models [vh_grey_barns vh_arch_door]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b14.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle, machine or stored goods). The
buildings are not blurred in those pictures. Only the barn's gable and the red roof show from the street, and only the
buff house's front: the rest is plain walls on the data's blocks.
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
# 59. x 571.0, z -889.0: the farm buildings round a small yard behind the red brick house with the white garage door:
# a long barn rendered grey under dark fibre-cement sheets, its gable to the yard by the street with a wide door; an
# older wing under red pantiles across the yard; a low flat-roofed link between them.
def grey_barns():
    A, B = (554.23, -879.57), (560.95, -898.79)  # the old wing's outer long side; u runs from B toward A and on
    h = House("vh_grey_barns", [580.8, -894.92], ((2 * A[0] - B[0], 2 * A[1] - B[1]), B), 2.67, {
        "vh_render": {"texture": "plaster", "tint": "#8e8c86", "normalScale": .55},
        "vh_roof": {"texture": "cladding", "tint": "#4c4f53", "stretch": (2, 1), "normalScale": .9},
        "vh_pan": {"texture": "roof_tiles", "tint": "#9a4a32", "normalScale": .45},
        **MATS})
    # The kit turns the frame so the buildings lie at +d: u then runs from B toward A (A at 0, B at -20.36).
    gy = h.ground
    g0 = gy(-16.0, 16.0)
    fl = g0 + .05
    # The long barn (u -0.9 to -33, d 12.6 to 20): its long sides run a little askew, its east gable too; the eaves follow them.
    E3, k3 = 3.45, .52
    front = eave((-8.27, 12.32), (.0683, .9977), E3 - k3 * .3, k3)  # noqa: F405
    back = eave((-.85, 19.24), (-.0412, -.9992), E3 - k3 * .3, k3)  # noqa: F405
    barn = Roof([(-.6, 11.75), (-.6, 19.23), (-31.2, 20.5), (-33.6, 14.05)], [front, back], under="#6b6d6f", edge="#4e5052", board=.16)  # noqa: F405
    # The old wing (u 0 to -20.4, d 0 to 9.2) under red pantiles, its ridge along it.
    E1, k1 = 3.2, .49
    wing = gable_d(-20.36, 0, 0, 9.2, E1, k1, ov=.3, oe=(.25, .25), mesh="vh_pan", ridge_mesh="vh_pan", under="#d6d3cc", edge="#7a3a28", board=.18)
    roofs = [barn, wing]
    link = [(.39, 9.15), (.39, 12.83), (-1.01, 12.8), (-8.25, 12.62), (-8.42, 9.05)]
    LY = g0 + 3.15
    flats = [(link, LY)]
    D_ = dict(frame="#5a5c5e", reveal=.12)
    W_ = dict(frame="#4a4c4e", reveal=.14)
    ops = [at((-32.2, 17.0), g0 + .02, 2.8, 2.8, kind="door", door="#8e9092", panels="plank", sill=False, **D_),
           at((-32.9, 15.0), fl + 1.4, .7, .6, **W_),
           at((-16.0, 13.1), g0 + .02, 2.4, 2.5, kind="door", door="#7d7f81", panels="plank", sill=False, **D_),
           at((-24.0, 13.7), fl + 1.3, 1.0, .7, cols=2, **W_), at((-12.0, 19.6), fl + 1.3, 1.0, .7, cols=2, **W_),
           at((-14.0, 9.1), fl, 1.0, 2.0, kind="door", door="#5e4a3c", panels="plank", sill=False, **D_),
           at((-6.0, 0), fl + 1.2, .8, .8, **W_), at((-14.0, 0), fl + 1.2, .8, .8, **W_), at((-20.1, 4.5), fl + 1.2, .8, .9, **W_)]
    shell(h, roofs, flats, ops, [(g0 + .35, "vh_stone", "#6d6b67")], mesh="vh_render")
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, link, LY, "#6b6a66", "#3c3c3b")
    zinc = "#6a6c6e"
    y = E3 - k3 * .3 - .2
    h.gutter((-33.3, 14.05, y), (-8.3, 12.35, y), (.0683, -.9977, 0), zinc, down=[(-33.0, 14.25, gy(-33.0, 14.25))])
    h.export()


# ======================================================================================================================
# 60. x 307.0, z -875.0: on the main street's west end, a house of buff brick of two storeys under dark tiles and a
# deep dark cornice: a round-arched doorway in a deep surround of pale stone, a bay window of four lights on the upper
# floor over a concrete canopy on brackets, a shop window (its lettering not drawn), a round-arched window and three
# small arched ones upstairs, a plinth of grey stone; a long flat-roofed back part of one storey; and its neighbour, a
# shed of grey sheets with a sliding door to the street.
def arch_door():
    h = House("vh_arch_door", [298.21, -874.59], ([298.04, -874.46], [305.28, -864.53]), .855, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c4a26f", "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3a3b3f", "normalScale": .3},
        **MATS})
    extra(h, [304.09, -878.87])  # the upper floor's block, over the front part
    # u along the street front (-6.14 at its south-west end, the bay's side), d back from it.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .3
    ring = h.ring
    E, D = 6.24, 7.48
    k = (9.76 - E) / (D / 2)
    roof = gable_d(-6.14, 6.14, 0, D, E, k, ov=.45, oe=(.05, .05), under="#2c2c2c", edge="#262626", board=.32)
    roofs = [roof]
    back = [(-6.15, D), (6.13, D), (6.13, 7.96), (-.32, 7.9), (.4, 16.8), (-.96, 18.52), (-5.47, 18.99), (-6.15, 9.7)]
    BY = g0 + 3.65
    flats = [(back, BY)]
    W_ = dict(frame="#efeeea", reveal=.16)
    stone = "#c9c4b8"
    ops = [at((-2.9, 0), fl + .8, 2.6, 1.6, cols=3, **W_),
           at((.7, 0), fl, 1.1, 2.6, kind="door", arch=True, door="#e8e7e2", panels="glazed", sill=False, surround=stone, step=(g0, .4), **dict(W_, reveal=.45)),
           at((3.9, 0), fl + .55, 2.4, 1.85, cols=2, **dict(W_, frame="#f2f2ef")),
           at((.5, 0), fl + 3.2, .8, 1.6, arch=True, cols=1, **W_), at((2.2, 0), fl + 3.9, .9, .55, cols=2, **W_)]
    ops += [at((u, 0), fl + 3.35, .36, 1.15, arch=True, **W_) for u in (4.2, 4.65, 5.1)]
    ops += [at((6.14, d), fl + .8, 1.0, 1.3, cols=2, **W_) for d in (2.5,)] + [at((-6.15, 4.0), fl + 3.3, .9, 1.1, cols=2, **W_)]
    ops += [at((2.5, D + .2), fl + 3.3, 1.2, 1.1, cols=2, **W_), at((-3.0, 18.8), gy(-3.0, 19.1) + .02, 1.0, 2.1, kind="door", door="#6b5444", panels="glazed", sill=False, **W_),
            at((.0, 12.5), fl + .9, 1.2, 1.1, cols=2, **W_), at((3.5, 7.95), fl + .9, 1.4, 1.2, cols=2, **W_)]
    shell(h, roofs, flats, ops, [(g0 + .95, "vh_stone", "#8d8a84")])
    # The upper floor's bay of four lights, a little proud, over the canopy on two brackets.
    cy = fl + 2.7
    h.box("vh_stone", -6.1, -.1, -.95, 0, cy, cy + .16, "#b9b6ae")
    for u in (-5.6, -.6):
        h.box("vh_stone", u - .12, u + .12, -.75, 0, cy - .45, cy, "#b9b6ae")
    b0, b1, y0, y1 = -5.3, -.9, fl + 3.15, fl + 4.75
    h.box("vh_trim", b0, b1, -.42, 0, y0 - .12, y0, "#a7a6a1")
    h.box("vh_trim", b0, b1, -.42, 0, y1, y1 + .14, "#a7a6a1")
    h.poly("vh_glass", [(b0 + .08, -.42, y0), (b1 - .08, -.42, y0), (b1 - .08, -.42, y1), (b0 + .08, -.42, y1)], (0, -1, 0))
    for u in [b0 + .04 + (b1 - b0 - .08) * i / 4 for i in range(5)]:
        h.box("vh_frames_small", u - .04, u + .04, -.46, -.4, y0, y1, "#efeeea")
    for u0_, d0_ in ((b0, -.42), (b1 - .04, -.42)):
        h.box("vh_trim", u0_, u0_ + .04, d0_, 0, y0, y1, "#a7a6a1")
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, back, BY, "#8d8a84", "#3c3c3b")
    zinc = "#2f3032"
    y = E - k * .45 - .2
    h.gutter((-6.2, -.45, y), (6.2, -.45, y), (0, -1, 0), zinc, down=[(6.0, -.1, gy(6.0, -.1))])
    # Its neighbour up the street, whose roof's corner reaches over the house's block: a shed of grey sheets, a strip
    # along the street under a pitched roof with a sliding door to it, flat-roofed parts behind (the data's block).
    shed = extra(h, [305.28, -864.53])
    h.replace_roof([319.29, -854.77])
    h.replace_roof([311.83, -860.92])  # the white barn's (vh_white_barn), a corner over the shed's block: that model draws it
    f0, f1 = h.local((303.75, -860.01)), h.local((319.29, -854.77))  # the strip's eaves line to the street
    b0_ = h.local((305.55, -865.36))
    t = Vector((f1[0] - f0[0], f1[1] - f0[1])).normalized()  # noqa: F405
    inward = Vector((t.y, -t.x))  # noqa: F405
    if inward.dot(Vector((b0_[0] - f0[0], b0_[1] - f0[1]))) < 0:  # noqa: F405
        inward = -inward
    depth = inward.dot(Vector((b0_[0] - f0[0], b0_[1] - f0[1])))  # noqa: F405
    SE, SR = 5.79 - .855, 9.14 - .855  # the data's eaves and ridge, over this model's ground
    ks = (SR - SE) / (depth / 2)
    o = .25
    p0 = (f0[0] - inward.x * o - t.x * o, f0[1] - inward.y * o - t.y * o)
    p1 = (f1[0] - inward.x * o + t.x * o, f1[1] - inward.y * o + t.y * o)
    q1 = (p1[0] + inward.x * (depth + 2 * o), p1[1] + inward.y * (depth + 2 * o))
    q0 = (p0[0] + inward.x * (depth + 2 * o), p0[1] + inward.y * (depth + 2 * o))
    strip = Roof([p0, p1, q1, q0], [eave(p0, tuple(inward), SE - ks * o, ks), eave(q0, tuple(-inward), SE - ks * o, ks)],  # noqa: F405
                 under="#7d8083", edge="#5f6265", board=.14)
    SY = 5.785 - .855
    sheds = {"vh_clad": {"texture": "cladding", "tint": "#8f9294", "stretch": (2, 1), "normalScale": .9}}
    h.meshes.update(sheds)
    mid = ((f0[0] + f1[0]) / 2, (f0[1] + f1[1]) / 2)
    shell(h, [strip], [(shed, SY)], [at((15.665, 2.54), max(gy(14.88, .92), gy(16.46, 4.16)) + .02, 3.6, 3.4, kind="door", door="#a3a6a8", panels="plank", sill=False, frame="#7d8083", reveal=.12)],
          [(g0 + .25, "vh_stone", "#6d6b67")], mesh="vh_clad", ring=shed, skip=[(6.14, 4.0)])
    draw_roofs(h, [strip])  # noqa: F405
    flat_roof(h, shed, SY, "#7d8083", "#3c3c3b")
    h.export()


HOUSES = {"vh_grey_barns": grey_barns, "vh_arch_door": arch_door}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
