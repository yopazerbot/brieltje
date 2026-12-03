"""Hand-made houses among the generated ones, package B24: on Kerkhofstraat, a pair of houses in the farmhouse style of
pale rustic brick under one roof of red-brown tiles with a gabled dormer on each half, round-arched doors, the one half
set a little forward of the other under a lower eaves; on the road out to the Sparrenhof, a taupe rendered house on the
pavement and a block of flats in buff brick under a hipped roof; on Kapellenhoek, an old white painted cottage with its
gable to the street.

  blender -b -P tools/village_houses_b24.py -- web/public/models [vh_fermette_pair ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b23.py and _b22.py (copied, as each package does:
a package builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its
kind, colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled
from them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle or window dressing). None
is blurred in those pictures. The backs and the sides away from the street are not in them: plain walls with a few
windows.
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


def op(s, y, w, hh, mun=None, box=False, nohead=False, **kw):
    """An Opening, and what dresses it: glazing bars (rows, cols), a roller shutter's box, no course over it."""
    o = Opening(s, y, w, hh, **kw)  # noqa: F405
    o.mun, o.box, o.nohead = mun, box, nohead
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
            for du, dd in ((.06, 0), (-.06, 0), (0, .06), (0, -.06)):  # (no further: a wider reach raised tabs over roofs)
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
        o = make(s, L)
        if o.s - o.w / 2 < -.005 or o.s + o.w / 2 > L + .005:
            raise ValueError(f"{h.name}: an opening at {p} ({o.w} m wide) runs past the end of its wall ({L:.2f} m long)")
        per[i].append(o)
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


def gable_u(u0, u1, d0, d1, E, k, ov=.3, oe=.25, **kw):
    """A pitched roof with its gable to the street (its ridge running back), eaves at u0 and u1."""
    y = E - k * ov
    return Roof([(u0 - ov, d0 - oe), (u1 + ov, d0 - oe), (u1 + ov, d1 + oe), (u0 - ov, d1 + oe)],  # noqa: F405
                [eave((u0 - ov, 0), (1, 0), y, k), eave((u1 + ov, 0), (-1, 0), y, k)], **kw)  # noqa: F405


from village_houses_kit import at as at_plane  # noqa: E402  (the height of a roof plane; `at` here places openings)


def spot(ring, walls, p):
    """The wall (W, N, T) of the ring's edge nearest the plan point p, and how far along it p lies."""
    i, s, _ = nearest_edge(ring, p)
    return walls[i], s


MATS = {"vh_trim": TRIM, "vh_stone": STONE, "vh_glass": GLASS, "vh_frames_small": SMALL, "vh_metal_small": METAL}  # noqa: F405


def anchors(h, W, s_list, y, color="#2a2624"):
    """Wall anchors of iron, an S on its end, on a barn's wall (W from House.wall)."""
    for s in s_list:
        h.poly("vh_metal_small", [W(s - .03, y - .35, -.025), W(s + .03, y - .35, -.025), W(s + .03, y + .35, -.025), W(s - .03, y + .35, -.025)], None, color)


def header(h, W, N, T, s, w, y, color, tall=.22):
    """A course of bricks on end over an opening, a shade apart from the wall."""
    h.wbox(W, N, T, "vh_brick", s - w / 2 - .06, s + w / 2 + .06, y + .02, y + .02 + tall, -.015, 0, color)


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


def hip(u0, u1, d0, d1, E, k, ov=.35, **kw):
    """A hipped roof over the rectangle u0..u1, d0..d1: eaves on all four sides at E, rising k per metre."""
    y = E - k * ov
    return Roof([(u0 - ov, d0 - ov), (u1 + ov, d0 - ov), (u1 + ov, d1 + ov), (u0 - ov, d1 + ov)],  # noqa: F405
                [eave((0, d0 - ov), (0, 1), y, k), eave((0, d1 + ov), (0, -1), y, k),  # noqa: F405
                 eave((u0 - ov, 0), (1, 0), y, k), eave((u1 + ov, 0), (-1, 0), y, k)], **kw)  # noqa: F405


# ======================================================================================================================
# Helpers of this package.
def where(R, u, y, d0, step=.02):
    """How far up a roof's slope (d from d0) its height reaches y at u."""
    d = d0
    while R.height(u, d) < y and d < d0 + 30:
        d += step
    return d


def dormer(h, roofs, main, uc, dfa, w, de, dg, frame, under, edge, win=(.8, .95), mesh="vh_brick", head=None):
    """A gabled dormer on the main roof's front slope (the front toward -d), as tools/village_houses_b7.py: its brick
    front with a window, its own small roof of tiles with gables, its cheeks down to the tiles. Returns its roof."""
    dk = (dg - de) / (w / 2 + .15)
    dback = where(main, uc, dg + .15, dfa)
    dorm = Roof([(uc - w / 2 - .15, dfa - .25), (uc + w / 2 + .15, dfa - .25), (uc + w / 2 + .15, dback), (uc - w / 2 - .15, dback)],  # noqa: F405
                [eave((uc - w / 2 - .15, 0), (1, 0), de, dk), eave((uc + w / 2 + .15, 0), (-1, 0), de, dk)],  # noqa: F405
                under=under, edge=edge, board=.14, thick=.1)
    roofs.append(dorm)
    sill = main.height(uc, dfa)
    o = op(w / 2, sill + .2, win[0], win[1], frame=frame, reveal=.12, cols=2, sill=False)
    Wd, Nd, Td = h.wall((uc + w / 2, dfa), (uc - w / 2, dfa), [(0, de - .05), (w / 2, dg - .05), (w, de - .05)], [o],
                        mesh=mesh, bottom=sill - .3, out=(0, -1))
    dress(h, Wd, Nd, Td, [o])
    if head:
        header(h, Wd, Nd, Td, o.s, o.w, o.y + o.h, head, tall=.16)
    for su in (uc - w / 2, uc + w / 2):
        dc = where(main, su, de, dfa)
        if dc - dfa > .05:
            h.wall((su, dfa), (su, dc), de - .05, bottom=[(0, main.height(su, dfa) - .2), (dc - dfa, de - .2)], mesh=mesh,
                   out=(1 if su > uc else -1, 0))
    dormer_fill(h, main, uc, dfa, w, de, dk)
    return dorm


def reach(R, u, y, d0):
    """`where`, to the millimetre: the d past d0 at which roof R's height at u reaches y (by halving)."""
    lo, hi = d0, where(R, u, y, d0)
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if R.height(u, mid) < y else (lo, mid)
    return hi


def dormer_fill(h, main, uc, dfa, w, de, dk, over=.15, front=.25):
    """The main roof's tiles under a dormer roof's overhangs: draw_roofs leaves the main roof out wherever the dormer's
    roof stands higher, also beside its cheeks (`over` wide) and in front of its wall (`front` deep), where nothing
    else closes the roof. A strip in front, and one beside each cheek up to where the main roof meets the dormer's."""
    u0, u1 = uc - w / 2 - over, uc + w / 2 + over
    pt = lambda u, d: (u, d, main.height(u, d))  # noqa: E731
    h.poly("vh_roof", [pt(u0, dfa - front), pt(u1, dfa - front), pt(u1, dfa), pt(u0, dfa)], (0, 0, 1))
    for su, so in ((uc - w / 2, u0), (uc + w / 2, u1)):
        d_in = reach(main, su, de + dk * over, dfa)  # the dormer's roof over its cheek
        d_out = reach(main, so, de, dfa)  # and at its eaves
        h.poly("vh_roof", [pt(su, dfa), pt(so, dfa), pt(so, d_out), pt(su, d_in)], (0, 0, 1))


def brick_sill(h, W, N, T, o, color, proud=.05, tall=.11):
    """Bricks on edge under a window, standing out of the wall in front of its reveal (the window has sill=False)."""
    h.wbox(W, N, T, "vh_brick", o.s - o.w / 2 - .04, o.s + o.w / 2 + .04, o.y - tall, o.y, -proud, 0, color)


def fanlight(h, W, N, T, o, frame, bars=3):
    """Glass in a round-arched door's head, over the door's leaf, with bars fanning out from the middle of its foot."""
    R = o.w / 2 - .06
    spring = o.y + o.h - o.w / 2
    dep = o.reveal - .06
    steps = 12
    arc = [(o.s + R * math.cos(math.pi * i / steps), spring + R * math.sin(math.pi * i / steps)) for i in range(steps + 1)]  # noqa: F405
    h.poly("vh_glass", [W(x, y, dep) for x, y in [(o.s - R, spring)] + arc[::-1]], N)
    h.wbox(W, N, T, "vh_frames_small", o.s - R, o.s + R, spring - .05, spring, dep - .03, dep, frame)
    for i in range(1, bars + 1):
        a = math.pi * i / (bars + 1)  # noqa: F405
        cx, cy = o.s + (R - .03) * math.cos(a), spring + (R - .03) * math.sin(a)  # noqa: F405
        t = Vector((math.cos(a), math.sin(a)))  # noqa: F405
        n = Vector((-t.y, t.x)) * .015  # noqa: F405
        pts = [(o.s + n.x, spring + n.y), (cx + n.x, cy + n.y), (cx - n.x, cy - n.y), (o.s - n.x, spring - n.y)]
        h.poly("vh_frames_small", [W(x, y, dep - .02) for x, y in pts], N, frame)


# ======================================================================================================================
# 87. x 313.0, z -565.0: on Kerkhofstraat, a pair of houses in the farmhouse style, pale rustic brick of mixed buff,
# pink and grey under one roof of weathered red-brown tiles with gables at both ends; a gabled dormer of brick on each
# half and two roof windows on the west half, a chimney behind the east dormer. The east half has two windows, a round-
# arched door in a white stone surround with a fanlight and a small window; the west half stands 0.6 m forward under a
# lower eaves, a small window, a deep round-arched porch under a ring of bricks on end and two windows. Courses of
# bricks on end over the windows, sills of bricks on edge, grey gutters. At its back-west corner the roof runs on over a
# covered terrace (the data's outline leaves that corner open), on a brick pier.
def fermette_pair():
    h = House("vh_fermette_pair", [315.57, -560.22], ([301.55, -565.26], [310.58, -569.93]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c7ab99", "stretch": (1.2, 1), "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#7a4a3d", "normalScale": .45},
        **MATS})
    east = extra(h, [322.53, -563.8])  # the east half's block
    gy = h.ground
    g0 = min(gy(u, d) for u in (-12.9, -5.1, 5.0) for d in (0, .6))
    fl = g0 + .1
    uP = -5.10  # the two roofs meet 1.5 cm past the party wall's return (u -5.085)
    E, k = gy(-9.0, .3) + 3.08, .9  # the eaves' edge over the east half (d 0.3), the pitch
    B = 11.22  # the back eaves
    front = eave((0, .3), (0, 1), E, k)  # noqa: F405  (one plane over both halves: the west half's eaves lie lower)
    back = eave((0, B), (0, -1), E, k)  # noqa: F405
    SOFF, EDGE = "#ddd6cb", "#5c4134"
    A = Roof([(-13.21, .3), (uP, .3), (uP, B), (-13.21, B)], [front, back], under=SOFF, edge=EDGE, board=.18)  # noqa: F405
    W_ = Roof([(uP, -.15), (5.34, -.15), (5.34, B), (uP, B)], [front, back], under=SOFF, edge=EDGE, board=.18)  # noqa: F405
    roofs = [A, W_]
    FR = "#4b3427"
    SILL, HEAD = "#b39684", "#b8998a"
    F_ = dict(frame=FR, reveal=.15, sill=False)
    # --- the east half ----------------------------------------------------------------------------------------------
    door_e = op(0, fl, .95, 2.25, kind="door", door="#5e4232", panels="plank", arch=True, **dict(F_, reveal=.16))
    ops_e = [at((-11.55, .6), fl + .85, 1.2, 1.25, cols=2, **F_), at((-9.85, .6), fl + .85, 1.2, 1.25, cols=2, **F_),
             placed((-7.62, .6), door_e), at((-5.95, .6), fl + 1.6, .45, .55, **F_),
             at((-12.92, 2.4), fl + .85, 1.0, 1.25, cols=2, **F_), at((-12.92, 7.6), fl + .85, 1.0, 1.25, cols=2, **F_),
             at((-12.92, 4.4), fl + 3.55, .7, 1.0, **F_), at((-12.92, 7.0), fl + 3.55, .7, 1.0, **F_),
             at((-10.8, 10.92), fl + .75, 1.4, 1.15, cols=2, **F_),  # (under the data's canopy, 2.0 m)
             at((-8.0, 10.92), fl, .95, 1.9, kind="door", door=FR, panels="glazed", **F_)]
    walls_e = shell(h, roofs, [], ops_e, [], ring=east, skip=[(-5.07, 5.0)])
    # --- the west half ----------------------------------------------------------------------------------------------
    porch = op(0, fl, 1.05, 2.2, kind="door", door="#d9d4cb", panels="glazed", arch=True, header=True, **dict(F_, reveal=.45))
    ops_w = [at((-4.0, 0), fl + 1.6, .55, .55, **F_), placed((-2.4, 0), porch),
             at((-.25, 0), fl + .8, 1.0, 1.35, cols=2, **F_), at((2.25, 0), fl + .8, 1.0, 1.35, cols=2, **F_),
             at((5.09, 2.4), fl + .85, 1.0, 1.25, cols=2, **F_), at((5.09, 3.7), fl + 3.2, .6, .9, **F_),
             at((2.1, 7.6), fl, 2.0, 2.15, cols=2, **F_),  # glass doors to the terrace
             at((-3.0, 10.91), fl + .85, 1.2, 1.2, cols=2, **F_)]
    walls_w = shell(h, roofs, [], ops_w, [], skip=[(-5.07, 5.0)])
    # Dress the openings: courses on end over the windows, sills of bricks on edge, the doors' heads.
    dress_ops(h, east, walls_e, ops_e, HEAD, SILL, fl, bare=((-10.8, 10.92), (-8.0, 10.92)))
    dress_ops(h, h.ring, walls_w, ops_w, HEAD, SILL, fl)
    (W, N, T), s = spot(east, walls_e, (-7.62, .6))
    STONE_W = "#ecebe6"
    spring = fl + 2.25 - .475
    for s0, s1 in ((door_e.s - .475 - .15, door_e.s - .475), (door_e.s + .475, door_e.s + .475 + .15)):
        h.wbox(W, N, T, "vh_stone", s0, s1, fl, spring, -.03, 0, STONE_W)
    seg_arch(h, W, N, T, door_e.s - .475, door_e.s + .475, spring, .475, .15, "vh_stone", STONE_W, steps=10, proud=.03)  # noqa: F405
    fanlight(h, W, N, T, door_e, FR)
    # --- the covered terrace at the back-west corner: a brick pier, beams of brick, the gable over it ---------------
    yb = fl + 2.3
    h.box("vh_brick", 4.67, 5.07, 10.05, 10.45, gy(4.87, 10.25) - .3, yb + .02)
    h.block("nb", [(4.67, 10.05), (5.07, 10.05), (5.07, 10.45), (4.67, 10.45)], gy(4.87, 10.25) - .3, yb)
    for a, b, out, inn in (((5.09, 4.8), (5.09, 10.92), (1, 0), (-1, 0)), ((5.09, 10.92), (-.84, 10.92), (0, 1), (0, -1))):
        House.wall(h, a, b, wall_top(roofs, a, b), [], mesh="vh_brick", bottom=yb, out=out)
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()  # noqa: F405
        o = Vector(inn) * .25  # noqa: F405
        a2, b2 = (a[0] + o.x, a[1] + o.y), (b[0] + o.x, b[1] + o.y)
        House.wall(h, a2, b2, [(s, y - .1) for s, y in wall_top(roofs, a2, b2)], [], mesh="vh_brick", bottom=yb, out=inn)
        h.poly("vh_brick", [(a[0], a[1], yb), (b[0], b[1], yb), (b2[0], b2[1], yb), (a2[0], a2[1], yb)], (0, 0, -1))
    # --- the roofs, the dormers, the roof windows, the chimney --------------------------------------------------------
    dormer(h, roofs, A, -7.43, 1.4, 1.5, A.height(-7.43, 1.4) + 1.3, A.height(-7.43, 1.4) + 2.05, FR, SOFF, EDGE, head=HEAD)
    dormer(h, roofs, W_, -2.6, 1.4, 1.5, W_.height(-2.6, 1.4) + 1.3, W_.height(-2.6, 1.4) + 2.05, FR, SOFF, EDGE, head=HEAD)
    draw_roofs(h, roofs)  # noqa: F405
    for u in (0.0, 2.55):
        skylight(h, front, u, 2.7, .78, 1.0, frame="#4a4846")
    r = A.height(-7.43, 4.49)
    h.chimney(-7.43, 4.77, .56, .56, r - .3, Y_(h, 17.93), "vh_brick", pots=[], cap="#8a7f77")
    # --- gutters and downpipes ----------------------------------------------------------------------------------------
    G = "#8b8e8f"
    ye = E - .2
    yw = front[0] + front[2] * -.15 - .2
    h.gutter((-13.21, .3, ye), (uP + .02, .3, ye), (0, -1, 0), G, down=[(-5.3, .54, gy(-5.3, .54))])
    h.gutter((uP, -.15, yw), (5.34, -.15, yw), (0, -1, 0), G, down=[(-4.88, -.06, gy(-4.88, 0)), (4.9, -.06, gy(4.9, 0))])
    h.gutter((-13.21, B, ye), (5.34, B, ye), (0, 1, 0), G, down=[(-6.2, 10.99, gy(-6.2, 10.93)), (-1.3, 10.97, gy(-1.3, 10.9))])
    h.export()


def Y_(h, y):
    """A height of the data (over the sea) as ours (over the ground at the origin)."""
    return y - h.ground0


def dress_ops(h, ring, walls, ops, head, sill, fl, bare=()):
    """Over each window and door of a wall a course of bricks on end (none over an arch), under each window a sill of
    bricks on edge (none under a glass door)."""
    for p, make in ops:
        i, s, L = nearest_edge(ring, p)
        if i not in walls:
            continue
        o = make(s, L)
        W, N, T = walls[i]
        if not o.arch and p not in bare:  # (none under the canopy at the back)
            header(h, W, N, T, o.s, o.w, o.y + o.h, head, tall=.2)
        if o.kind == "window" and o.y > fl + .3:
            brick_sill(h, W, N, T, o, sill)


def flat_sill(h, W, N, T, o, color, proud=.05, tall=.05, mesh="vh_trim"):
    """A thin sill of stone or aluminium under a window, in front of its reveal (the window has sill=False)."""
    h.wbox(W, N, T, mesh, o.s - o.w / 2 - .03, o.s + o.w / 2 + .03, o.y - tall, o.y, -proud, 0, color)


def sills(h, ring, walls, ops, color, fl, **kw):
    """flat_sill under every window of `ops` (from `at`) that is not a door's height."""
    for p, make in ops:
        i, s, L = nearest_edge(ring, p)
        if i in walls:
            o = make(s, L)
            if o.kind == "window" and o.y > fl + .3:
                flat_sill(h, *walls[i], o, color, **kw)


# ======================================================================================================================
# 88. x 665.6, z 251.8: on the road out to the Sparrenhof, a house of a storey and a half on the pavement, rendered in
# taupe over a dark grey plinth, under a roof of black tiles with a roof window; black frames and door, dark sills, a
# roller shutter's box over one window. Its south gable stands askew (the plot's line), the roof's verge with it.
def taupe_house():
    h = House("vh_taupe_house", [659.54, 247.71], ([659.54, 247.71], [660.95, 259.59]), 0, {
        "vh_render": {"texture": "plaster", "tint": "#978a7b", "normalScale": .35},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2e2f32", "normalScale": .3},
        **MATS})
    gy = h.ground
    g0 = min(gy(u, 0) for u in (-5.9, 0, 5.9))
    fl = g0 + .15
    E, k, ov = Y_(h, -2.93), (Y_(h, 1.37) - Y_(h, -2.93)) / 4.58, .3
    D = 9.16
    # The south verge runs with the askew gable (from u -5.98 at the front to -7.74 at the back), 0.2 m out from it.
    su = lambda d: -6.176 - .1925 * (d + .038)  # noqa: E731
    main = Roof([(su(-ov), -ov), (6.18, -ov), (6.18, D + ov), (su(D + ov), D + ov)],  # noqa: F405
                [eave((0, -ov), (0, 1), E - k * ov, k), eave((0, D + ov), (0, -1), E - k * ov, k)],  # noqa: F405
                under="#d8d4cc", edge="#2a2a2c", board=.18)
    roofs = [main]
    FR = "#272829"
    F_ = dict(frame=FR, reveal=.16, sill=False)
    black_door = op(0, fl, .95, 2.15, kind="vent", **F_)  # a plain black leaf: the kit's vent draws it flat, without grooves
    ops = [at((-4.05, 0), fl + .5, .7, 1.45, **F_), placed((-2.1, 0), black_door),
           at((.48, 0), fl + .55, .95, 1.55, **F_), at((2.98, 0), fl + .55, .75, 1.4, box=True, **F_),
           at((5.98, 3.0), fl + .8, .9, 1.2, **F_), at((5.98, 5.0), E + .45, .7, .9, **F_),
           at((2.0, D), fl + .8, 1.4, 1.2, cols=2, **F_), at((-2.6, D), fl, .95, 2.15, kind="door", door=FR, panels="glazed", **F_),
           at((-6.9, 4.6), fl + .8, .9, 1.2, **F_)]
    walls = shell(h, roofs, [], ops, [(g0 + .35, "vh_trim", "#4a4c4f")], mesh="vh_render")
    sills(h, h.ring, walls, ops, "#3b3c3e", fl)
    (W, N, T), _ = spot(h.ring, walls, (-2.1, 0))
    r = black_door.reveal
    h.wbox(W, N, T, "vh_metal_small", black_door.s + .3, black_door.s + .33, fl + .75, fl + 1.35, r - .05, r - .01, "#c9cbcc")  # its handle
    draw_roofs(h, roofs)  # noqa: F405
    skylight(h, eave((0, -ov), (0, 1), E - k * ov, k), 1.56, 2.4, .78, 1.0, frame="#2b2b2d")  # noqa: F405
    G = "#b9bcbd"
    ye = E - k * ov - .2
    h.gutter((su(-ov), -ov, ye), (6.18, -ov, ye), (0, -1, 0), G, down=[(5.9, -.06, gy(5.9, 0))])
    h.gutter((6.18, D + ov, ye), (-4.32, D + ov, ye), (0, 1, 0), G, down=[(5.9, D + .06, gy(5.9, D))])
    h.export()


# ======================================================================================================================
# 89. x 725.1, z 536.8: on the road out to the Sparrenhof, a block of flats of two storeys in buff brick under a hipped
# roof of dark tiles with three roof windows on its front; a tall strip of glass over the door to the stairs, dark
# frames.
def buff_flats():
    h = House("vh_buff_flats", [733.89, 541.41], ([716.23, 532.21], [721.68, 546.17]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#cbb592", "stretch": (1.2, 1), "normalScale": .75},
        "vh_roof": {"texture": "roof_tiles", "tint": "#363538", "normalScale": .3},
        **MATS})
    gy = h.ground
    g0 = min(gy(u, 0) for u in (-7.4, 0, 7.4))
    fl = g0 + .1
    U, D = 7.49, 13.1
    E = Y_(h, 2.21)
    k = (Y_(h, 7.62) - E) / (D / 2)
    ov = .4
    main = hip(-U, U, 0, D, E, k, ov=ov, under="#e6e3dc", edge="#2e2e30", board=.22)
    roofs = [main]
    FR = "#2b2c2e"
    F_ = dict(frame=FR, reveal=.16, sill=False)
    y1, y2 = fl + .95, fl + 3.55
    ops = [at((-5.6, 0), y1, 1.6, 1.25, cols=2, **F_), at((-2.7, 0), y1, .75, 1.25, **F_), at((1.07, 0), y1, .75, 1.25, **F_),
           at((4.7, 0), y1, 2.4, 1.25, cols=2, **F_),
           at((-5.6, 0), y2, 1.6, 1.25, cols=2, **F_), at((-2.7, 0), y2, .75, 1.25, **F_), at((1.07, 0), y2, .75, 1.25, **F_),
           at((4.7, 0), y2, 2.4, 1.4, cols=2, **F_),
           at((-1.2, 0), fl, .95, 2.2, kind="door", door=FR, panels="glazed", nohead=True, **F_),  # the door to the stairs
           at((-.275, 0), fl, .7, 2.2, nohead=True, **F_),  # a side light beside it
           at((-.8, 0), fl + 2.3, 1.75, 2.75, transom=.5, **F_),  # and the strip of glass over both, up the stairs
           at((U, 3.5), y1, 1.4, 1.25, cols=2, **F_), at((U, 9.5), y1, 1.4, 1.25, cols=2, **F_),
           at((U, 3.5), y2, 1.4, 1.25, cols=2, **F_), at((U, 9.5), y2, 1.4, 1.25, cols=2, **F_),
           at((-U, 3.5), y1, 1.4, 1.25, cols=2, **F_), at((-U, 9.5), y1, 1.4, 1.25, cols=2, **F_),
           at((-U, 3.5), y2, 1.4, 1.25, cols=2, **F_), at((-U, 9.5), y2, 1.4, 1.25, cols=2, **F_),
           at((-4.5, D), gy(-4.5, D) + .05, 2.2, 2.2, cols=2, **F_), at((-.8, D), y1, .75, 1.25, **F_), at((4.0, D), gy(4.0, D) + .05, 2.2, 2.2, cols=2, **F_),
           at((-4.5, D), y2, 1.6, 1.25, cols=2, **F_), at((-.8, D), y2, .75, 1.25, **F_), at((4.0, D), y2, 1.6, 1.25, cols=2, **F_)]
    walls = shell(h, roofs, [], ops, [(g0 + .25, "vh_brick", "#8f7d62")])
    sills(h, h.ring, walls, ops, "#4a4b4d", fl)
    dress_heads(h, h.ring, walls, ops, "#b9a27d")
    draw_roofs(h, roofs)  # noqa: F405
    front = eave((0, -ov), (0, 1), E - k * ov, k)  # noqa: F405
    for u in (-2.2, -.25, 1.9):
        skylight(h, front, u, 3.1, .78, 1.0, frame="#2b2b2d")
    G = "#8b8d8f"
    ye = E - k * ov - .2
    for a, b, out, dn in (((-U - ov, -ov), (U + ov, -ov), (0, -1, 0), [(-U + .1, -.06), (U - .1, -.06)]),
                          ((U + ov, D + ov), (-U - ov, D + ov), (0, 1, 0), [(-U + .1, D + .06), (U - .1, D + .06)]),
                          ((U + ov, -ov), (U + ov, D + ov), (1, 0, 0), []), ((-U - ov, D + ov), (-U - ov, -ov), (-1, 0, 0), [])):
        h.gutter((*a, ye), (*b, ye), out, G, down=[(u, d, gy(u, d)) for u, d in dn])
    h.export()


def dress_heads(h, ring, walls, ops, color):
    """A course of bricks on end over every window and door of `ops` (from `at`)."""
    for p, make in ops:
        i, s, L = nearest_edge(ring, p)
        if i in walls:
            o = make(s, L)
            if not o.nohead:
                header(h, *walls[i], o.s, o.w, o.y + o.h, color, tall=.18)


# ======================================================================================================================
# 90. x 629.5, z 70.8: on Kapellenhoek, an old cottage of white painted brick over a tarred black
# plinth, its steep gable to the street with three windows below and one in the gable, two wall anchors, a roof of red
# pantiles edged with a row of tiles up the verge.
def white_gable():
    h = House("vh_white_gable_cottage", [624.77, 68.47], ([624.77, 68.47], [626.28, 75.05]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#efeee9", "normalScale": .4},
        "vh_roof": {"texture": "roof_tiles", "tint": "#8f4936", "normalScale": .45},
        **MATS})
    gy = h.ground
    g0 = min(gy(u, 0) for u in (-3.3, 0, 3.3))
    fl = g0 + .1
    U, D = 3.38, 8.2
    E = Y_(h, -1.32)
    k = (Y_(h, 2.32) - E) / U
    ov = .3
    main = gable_u(-U, U, 0, D, E, k, ov=ov, oe=.15, under="#e2ddd2", edge="#8f4936", board=.16)
    roofs = [main]
    FR = "#8a7a62"
    F_ = dict(frame=FR, reveal=.14, sill=False)
    ops = [at((-2.6, 0), g0 + .69, .78, 1.6, **F_), at((-.21, 0), g0 + .69, .8, 1.6, **F_), at((1.97, 0), g0 + .69, .8, 1.6, **F_),
           at((.3, 0), g0 + 2.86, .75, 1.35, **F_),
           at((-U, 2.4), g0 + .8, .8, 1.3, **F_), at((-U, 5.3), gy(-U - .3, 5.3) + .05, .9, 2.05, kind="door", door="#6f6656", panels="plank", **F_),
           at((U, 4.2), g0 + .8, .8, 1.3, **F_), at((0, D), g0 + .8, 1.0, 1.3, **F_)]
    walls = shell(h, roofs, [], ops, [(g0 + .62, "vh_trim", "#1f1e1d")])
    sills(h, h.ring, walls, ops, "#d9d6cf", fl, mesh="vh_stone")
    (W, N, T), s = spot(h.ring, walls, (-1.85, 0))
    _, s2 = spot(h.ring, walls, (-1.45, 0))
    anchors(h, W, [s, s2], g0 + 2.55)
    draw_roofs(h, roofs)  # noqa: F405
    # A row of tiles up each verge of the gable to the street (and at the back), standing a little over the roof.
    for d0 in (-.15, D + .15):
        for sg in (-1, 1):
            a = (sg * (U + ov), d0, E - k * ov + .02)
            b = (0, d0, main.height(0, d0) + .02)
            h.rod("vh_roof", (a[0], d0 + (.12 if d0 < 0 else -.12), a[2] + .03), (b[0], d0 + (.12 if d0 < 0 else -.12), b[2] + .03), .07, 6)
    G = "#8c8f90"
    ye = E - k * ov - .2
    h.gutter((-U - ov, -.15, ye), (-U - ov, D, ye), (-1, 0, 0), G, down=[(-U - .06, .3, gy(-U, .3))])
    h.gutter((U + ov, -.15, ye), (U + ov, D + .15, ye), (1, 0, 0), G, down=[(U + .06, D - .3, gy(U, D - .3))])
    h.export()


HOUSES = {"vh_fermette_pair": fermette_pair, "vh_taupe_house": taupe_house, "vh_buff_flats": buff_flats,
          "vh_white_gable_cottage": white_gable}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
