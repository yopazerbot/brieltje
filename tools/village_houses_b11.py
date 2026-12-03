"""Hand-made houses among the generated ones, package B11: five in a row on the south side of the main street's west
end, past the farm: a white cottage and its barn under one roof where the street bends, a yellow brick house, a red
brick house with its side gables rendered, a buff house behind roller shutters and a buff house with a garage whose
side gable is hung with slates.

  blender -b -P tools/village_houses_b11.py -- web/public/models [vh_white_barn vh_header_house ...]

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


# ======================================================================================================================
# 45. x 320.0, z -848.0: a white rendered cottage and its barn in one long row under red-brown tiles where the main
# street bends: two tall windows with boards across them in the cottage, wide doors of weathered planks in the barn, a
# small window under its eaves, a dark plinth all along; a low flat-roofed back behind.
def white_barn():
    h = House("vh_white_barn", [319.23, -844.85], ([312.16, -848.68], [326.68, -840.83]), 1.56, {
        "vh_render": {"texture": "plaster", "tint": "#f0efea", "normalScale": .45},
        "vh_roof": {"texture": "roof_tiles", "tint": "#8a4c37", "normalScale": .45},
        **MATS})
    for first in ([313.82, -851.76], [327.8, -844.2], [326.36, -849.93]):
        extra(h, first)
    h.replace_roof([330.19, -850.61])  # a data roof astride this house and the yellow one: both models hide it
    h.replace_roof([326.95, -841.34])  # the yellow house's roof, a corner on the party wall: that model draws it
    # u along the street (toward the yellow brick house), d from the street back; the barn's front bends back toward -u.
    gy = h.ground
    g0 = gy(2.0, -.3)
    fl = g0 + .1
    ov, Ef, kf, Eb, kb, Db = .3, 4.0, .86, 4.0, .42, 10.61
    planes = [eave((0, -ov), (0, 1), Ef - kf * ov, kf), eave((0, Db + ov), (0, -1), Eb - kb * ov, kb)]
    n = Vector((3.29, 7.36)).normalized()  # noqa: F405  (into the barn from its front, which runs at an angle)
    bf = (-1.5 - n.x * ov, .48 - n.y * ov)
    planes_b = planes[1:] + [eave(bf, tuple(n), Ef - kf * ov, kf)]
    under, edge = "#ebe9e3", "#3b3433"
    cottage = Roof([(-1.5, -ov), (8.25, -ov), (7.63, Db + ov), (-1.5, Db + ov)], planes, under=under, edge=edge, board=.22)  # noqa: F405
    barn = Roof([bf, (-1.5, Db + ov), (-14.7, Db + ov), (-14.7, bf[1] + (-14.7 - bf[0]) * -.447)], planes_b, under=under, edge=edge, board=.22)  # noqa: F405
    roofs = [cottage, barn]
    ring = h.ring
    flats = [(clip(ring, lambda p: p[1] - Db - .01), 3.2)]
    frame, wood, board = "#efeeea", "#7b7166", "#5b4a3c"
    W_ = dict(frame=frame, reveal=.16)
    tall = [(1.15, 1.2), (5.2, 1.7)]
    ops = [at((u, 0), fl + 1.15, w, 2.35, cols=1, transom=.62, **W_) for u, w in tall]
    ops += [at((-5.0, 2.0), g0 + .02, 3.4, 3.0, kind="door", door=wood, panels="plank", sill=False, frame=wood, reveal=.2),
            at((-2.6, 1.0), fl + 2.9, .6, .6, **W_),
            at((-11.5, 5.4), fl, 1.0, 2.1, kind="door", door=wood, panels="plank", sill=False, frame=wood, reveal=.18),
            at((4.0, 10.61), fl + .9, 1.2, 1.2, cols=2, **W_), at((-7.0, 8.9), fl + .9, 1.2, 1.2, cols=2, **W_),
            at((3.0, 15.5), fl + .8, 1.0, 1.1, cols=2, **W_), at((-1.3, 14.0), fl, .9, 2.0, kind="door", door=board, panels="plank", sill=False, **W_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .7, "vh_stone", "#4b4e51")], mesh="vh_render", skip=[(7.9, 4.5)])
    # Boards across the cottage's tall windows at their transoms, and iron straps on the barn doors.
    for u, w in tall:
        (W, N, T), s = spot(ring, walls, (u, 0))
        h.wbox(W, N, T, "vh_frames_small", s - w / 2 + .04, s + w / 2 - .04, fl + 1.15 + 2.35 * .5, fl + 1.15 + 2.35 * .62, .07, .1, board)
    (W, N, T), s = spot(ring, walls, (-5.0, 2.0))
    for y in (g0 + .6, g0 + 2.4):
        for a, b in ((s - 1.6, s - .6), (s + .6, s + 1.6)):
            h.wbox(W, N, T, "vh_metal_small", a, b, y - .03, y + .03, .1, .13, "#3a3530")
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#d9d8d3")
    # Posts under the roof's long back where it reaches over the yard.
    for u in (-4.2, -8.4):
        h.box("vh_frames_small", u - .08, u + .08, Db - .25, Db - .09, gy(u, Db - .17) - .1, barn.height(u, Db - .17) - .05, board)
    zinc = "#5e5f61"
    y = Ef - kf * ov - .22
    h.gutter((-1.5, -ov, y), (8.25, -ov, y), (0, -1, 0), zinc, down=[(-.05, -.07, gy(-.05, -.07))])
    h.export()


# ======================================================================================================================
# 46. x 331.0, z -845.0: a yellow brick house of two storeys in the row on the main street, dark frames, a course of
# bricks on end over every window, a dark door; a flat-roofed back of one storey reaching behind its neighbour.
def header_house():
    h = House("vh_header_house", [330.39, -849.25], ([326.95, -841.34], [334.55, -838.03]), 1.92, {
        "vh_brick": {"texture": "nb_brick", "tint": "#d7b56c", "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#44484f", "normalScale": .3},
        **MATS})
    for first in ([334.55, -838.03], [337.241, -846.043]):
        extra(h, first)
    for first in ([326.68, -840.83], [311.83, -860.92], [330.19, -850.61]):
        h.replace_roof(first)  # the white barn's roofs, their corners over this house's walls: that model draws them
    # u along the street (toward the red house), d from the street back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .25
    E, k = 5.6, .88
    under, edge = "#e9e6df", "#2d2e30"
    main = gable_d(-4.14, 4.14, 0, 8.42, E, k, ov=.3, oe=(.05, .25), under=under, edge=edge, board=.24)
    roofs = [main]
    ring = h.ring
    flats = [(clip(ring, lambda p: p[1] - 8.42, lambda p: 11.2 - p[1]), 2.97), (clip(ring, lambda p: p[1] - 11.2), 2.35)]
    dark, head = "#2b2c2e", "#e2c784"
    W_ = dict(frame=dark, reveal=.14)
    fr = [(-3.0, fl + .55, 1.3, 1.55, 2), (2.0, fl + .55, 2.2, 1.6, 3)]
    up = [(-3.0, fl + 3.0, 1.3, 1.3, 2), (-.6, fl + 3.0, 1.0, 1.3, 1), (2.2, fl + 3.0, 1.6, 1.3, 2)]
    ops = [at((u, 0), y, w, hh, cols=c, **W_) for u, y, w, hh, c in fr + up]
    ops += [at((-1.0, 0), fl, 1.0, 2.3, kind="door", door="#262729", panels="glazed", sill=False, step=(g0, .25), **W_)]
    # (the upper back windows are on the inner back wall below; the back room's window on its own back wall)
    ops += [at((-6.0, 19.84), fl, 1.0, 1.95, kind="door", door=dark, panels="glazed", sill=False, **W_),
            at((-1.8, 14.94), fl + .8, 1.6, 1.2, cols=2, **W_), at((3.36, 10.0), fl + .8, 1.0, 1.2, cols=2, **W_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .45, "vh_stone", "#8e8b86")], skip=[(-7.3, 13.8)])
    inner(h, roofs, flats, (3.30, 11.2), (-5.74, 11.2), 2.35, (0, 1))  # the step down between the two flat roofs
    inner(h, roofs, flats, (-4.14, 8.42), (4.14, 8.42), 2.97, (0, 1), ops=[op(1.94, fl + 3.0, 1.2, 1.2, cols=2, **W_), op(6.34, fl + 3.0, 1.2, 1.2, cols=2, **W_)])
    for u, y, w, hh, c in fr + up:
        (W, N, T), s = spot(ring, walls, (u, 0))
        header(h, W, N, T, s, w, y + hh, head)
    (W, N, T), s = spot(ring, walls, (-1.0, 0))
    header(h, W, N, T, s, 1.0, fl + 2.3, head)
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8c86")
    zinc = "#3a3b3d"
    y = E - k * .3 - .22
    h.gutter((-4.14, -.3, y), (4.39, -.3, y), (0, -1, 0), zinc, down=[(4.0, -.07, gy(4.0, -.07))])
    h.export()


# ======================================================================================================================
# 47. x 343.0, z -839.0: a red brick house of two storeys, its ground floor under shallow arches in a band of yellow and
# red brick, small yellow corbels under the upper sills, white frames and door over a grey plinth; its side gables
# rendered, white toward the yellow house and grey pebble-dash toward the buff one, a chimney on each.
def arch_band():
    h = House("vh_arch_band", [348.25, -841.08], ([337.16, -836.76], [344.76, -833.44]), 2.08, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b45a3e", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4a4c52", "normalScale": .3},
        "vh_render": {"texture": "plaster", "tint": "#efeeea", "normalScale": .4},
        "vh_pebble": {"texture": "plaster", "tint": "#8f8d86", "normalScale": 1.0},
        **MATS})
    # u along the street (toward the buff house), d from the street back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .3
    E, k = 5.79, .8
    under, edge = "#e9e6df", "#3a3b3e"
    main = gable_d(-4.15, 4.29, 0, 8.41, E, k, ov=.3, oe=(.12, .12), under=under, edge=edge, board=.22)
    roofs = [main]
    ring = h.ring
    W_ = dict(frame=WHITE, reveal=.14)
    yellow = "#dcbb72"
    low = [(-2.8, fl + .65, 1.5, 1.6, 2), (1.9, fl + .65, 1.8, 1.6, 2)]
    up = [(-2.83, fl + 3.15, .95, 1.5, 1), (-.33, fl + 3.15, .95, 1.5, 1), (2.08, fl + 3.15, .95, 1.5, 1)]
    ops = [at((u, 0), y, w, hh, cols=c, **W_) for u, y, w, hh, c in low + up]
    ops += [at((-.6, 0), fl, .9, 2.25, kind="door", door="#f2f2ee", panels="glazed", sill=False, step=(g0, .2), **W_)]
    ops += [at((u, 8.4), fl + .8, 1.2, 1.3, cols=2, **W_) for u in (-2.0, 2.2)]
    ops += [at((u, 8.4), fl + 3.15, 1.0, 1.3, cols=2, **W_) for u in (-2.0, 2.2)]
    walls = shell(h, roofs, [], ops, [(g0 + .9, "vh_stone", "#8e9396")], skip=[(-4.0, 4.2), (4.22, 4.2)])
    plinth = [(g0 + .4, "vh_stone", "#5e6062")]
    side(h, roofs, [], (-4.15, 0), (-3.83, 8.41), (-1, 0), "vh_render", [op(4.2, fl + 3.4, .6, .8, frame=WHITE, reveal=.12)], plinth)
    side(h, roofs, [], (4.29, 8.4), (4.15, 0), (1, 0), "vh_pebble", [op(3.6, fl + 6.0, .5, .5, frame=WHITE, reveal=.12)], plinth)
    # The arches over the ground floor in yellow and red, the band running through them, the corbels and keystones above.
    (W, N, T), s0 = spot(ring, walls, (0, 0))
    for u, w, top in ((-2.8, 1.5, fl + 2.25), (1.9, 1.8, fl + 2.25), (-.6, .9, fl + 2.25)):
        s = s0 + u
        seg_arch(h, W, N, T, s - w / 2 - .05, s + w / 2 + .05, top - .02, .2, .2, "vh_brick", yellow, steps=8)  # noqa: F405
    L = 8.3
    h.wbox(W, N, T, "vh_brick", s0 - 4.15, s0 + 4.15, fl + 2.3, fl + 2.46, -.012, 0, yellow)
    for u, y, w, hh, c in up:
        s = s0 + u
        h.wbox(W, N, T, "vh_brick", s - .2, s + .2, y - .3, y - .06, -.03, 0, yellow)
        h.wbox(W, N, T, "vh_brick", s - .16, s + .16, y + hh + .02, y + hh + .3, -.03, 0, yellow)
    draw_roofs(h, roofs)  # noqa: F405
    ridge = E + k * 8.41 / 2
    for u in (-3.8, 3.95):
        h.chimney(u, 3.2, .5, .6, main.height(u, 3.2) - .5, ridge + .5, "vh_brick", pots=[(0, 0)])
    zinc = "#d9d9d5"
    y = E - k * .3 - .22
    h.gutter((-4.27, -.3, y), (4.27, -.3, y), (0, -1, 0), zinc, down=[(-4.0, -.07, gy(-4.0, -.07))])
    h.export()


# ======================================================================================================================
# 48. x 354.0, z -834.0: a buff brick house of two storeys under a flat concrete cornice with short returns at its ends,
# roller shutters let down over its wide windows, a wooden door in a dark stone surround, a dark plinth.
def roller_house():
    h = House("vh_roller_house", [352.17, -839.52], ([349.38, -831.85], [356.91, -828.9]), 2.29, {
        "vh_brick": {"texture": "nb_brick", "tint": "#cfb88f", "normalScale": .5},
        "vh_roof": {"texture": "roof_tiles", "tint": "#5a5550", "normalScale": .3},
        **MATS})
    extra(h, [359.52, -836.93])
    h.replace_roof([366.94, -836.48])  # the slate-hung house's roof, a corner over this one's party wall: that model draws it
    # u along the street (toward the slate-hung house), d from the street back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .3
    E, k = 6.1, .5
    under, edge = "#e2e0da", "#cfcdc6"
    main = gable_d(-4.04, 4.04, 0, 8.3, E, k, ov=.45, oe=(.3, 0), under=under, edge=edge, board=.2)
    roofs = [main]
    ring = h.ring
    flats = [(clip(ring, lambda p: p[1] - 8.3), 3.1)]
    frame, head = "#e9e8e3", "#bfa47a"
    W_ = dict(frame=frame, reveal=.15)
    shut = [(-2.37, fl + .55, 2.5, 1.75), (2.86, fl + .55, 1.85, 1.75), (-1.84, fl + 3.4, 1.5, 1.35), (2.55, fl + 3.4, 1.2, 1.35)]
    ops = [at((u, 0), y, w, hh, cols=2, box=True, **W_) for u, y, w, hh in shut]
    ops += [at((.5, 0), fl + 3.4, .65, 1.35, **W_),
            at((.5, 0), fl, 1.0, 2.25, kind="door", door="#8a5d3c", panels="plank", sill=False, step=(g0, .3), **W_)]
    ops += [at((-2.2, 8.3), fl + 3.4, 1.2, 1.2, cols=2, **W_)]
    ops += [at((-2.0, 8.2), fl, .9, 2.1, kind="door", door="#e9e8e3", panels="glazed", sill=False, step=(gy(-2.0, 8.6), .3, True), **W_),
            at((1.7, 11.8), fl + .8, 1.4, 1.2, cols=2, **W_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .45, "vh_stone", "#4d4f52")], skip=[(3.75, 5.0)])
    # The main back wall over the back room's flat roof, with the second upper window.
    inner(h, roofs, flats, (3.55, 8.3), (.3319, 8.4052), 3.1, (0, 1), ops=[op(1.95, fl + 3.4, 1.2, 1.2, cols=2, **W_)])
    (W, N, T), s0 = spot(ring, walls, (0, 0))
    for u, y, w, hh in shut:
        rolled_down(h, W, N, T, s0 + u, y, w, hh)
        header(h, W, N, T, s0 + u, w, y + hh, head, .18)
    # The door's surround of dark stone, the cornice and its returns.
    s = s0 + .5
    stone = "#3d3f42"
    for a, b, y0, y1 in ((s - 1.05, s - .5, g0, fl + 2.6), (s + .5, s + 1.05, g0, fl + 2.6), (s - 1.05, s + 1.05, fl + 2.25, fl + 2.6)):
        h.wbox(W, N, T, "vh_stone", a, b, y0, y1, -.06, 0, stone)
    cream = "#e4e2dc"
    h.box("vh_stone", -4.2, 4.04, -.5, .05, E - .3, E + .02, cream)
    for u0, u1 in ((-4.45, -3.65), (3.3, 4.04)):
        h.box("vh_stone", u0, u1, -.55, .05, E - 1.05, E - .9, cream)
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#8f8c86")
    zinc = "#7f8285"
    h.rod("vh_metal_small", (-3.9, -.08, gy(-3.9, -.08)), (-3.9, -.08, E - .3), .05, 6, zinc)
    h.export()


# ======================================================================================================================
# 49. x 362.0, z -834.0: a house of brown-buff brick, a garage door and a glazed door with a side light under a brown
# fascia, its steep roof's gable toward the drive hung with dark slates from the plinth to the ridge, a flat-roofed back.
def slate_side():
    h = House("vh_slate_side", [360.61, -840.26], ([356.91, -828.9], [363.69, -826.5]), 2.45, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b38c63", "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3f434a", "normalScale": .3},
        "vh_slate": {"texture": "roof_tiles", "tint": "#3a4049", "normalScale": .7},
        **MATS})
    hi = extra(h, [360.105, -838.708])
    h.replace_roof([349.24, -831.4])  # the buff house's roof, a corner on the party wall: that model draws it
    # u along the street (toward the drive), d from the street back.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .15
    ring = h.ring
    a, b = (3.6, 0.0), (2.07, 20.13)
    D = max(p[1] for p in hi)
    E, k, ov = 5.6, .97, .3
    y = E - k * ov
    pr = edge_at(a, b, D)
    under, edge = "#d9d4cb", "#4a2e24"
    main = Roof([(-3.6, -ov), (3.6 + .2, -ov), (pr[0] + .2, D + ov), (-3.95, D + ov)],  # noqa: F405
                [eave((0, -ov), (0, 1), y, k), eave((0, D + ov), (0, -1), y, k)], under=under, edge=edge, board=.24)
    roofs = [main]
    flats = [(clip(ring, lambda p: p[1] - D), 3.1)]
    brown = "#5a3226"
    W_ = dict(frame=brown, reveal=.14)
    ops = [at((-2.75, 0), fl, 1.3, 2.25, cols=1, sill=False, **W_),
           at((-1.4, 0), fl, .9, 2.25, kind="door", door="#6a3224", panels="glazed", sill=False, step=(g0, .15), **W_),
           at((1.6, 0), g0 + .02, 2.6, 2.3, kind="door", door="#7a3a28", panels="plank", sill=False, frame=brown, reveal=.18),
           at((-.75, 0), fl + 3.35, .7, 1.05, **W_), at((1.65, 0), fl + 3.3, 2.0, 1.1, cols=3, **W_),
           at((-1.3, 19.9), fl + .8, 1.6, 1.2, cols=2, **W_), at((-4.0, 16.0), fl + .8, 1.0, 1.2, cols=2, **W_)]
    walls = shell(h, roofs, flats, ops, [(g0 + .35, "vh_stone", "#3f3a38")], skip=[(3.0, 8.0)])
    plinth = [(g0 + .3, "vh_stone", "#3f3a38")]
    # The main back wall over the back's flat roof, with its upper window (s from the drive's side).
    inner(h, roofs, flats, pr, (-3.899 + (11.9435 - D) / 11.9435 * .3029, D), 3.1, (0, 1), ops=[op(pr[0] + 1.0, fl + 3.3, 1.2, 1.1, cols=2, **W_)])
    side(h, roofs, flats, pr, a, (1, 0), "vh_slate", [op(3.2, fl + 3.4, .7, .9, frame="#2a2c30", reveal=.1)], plinth)
    side(h, roofs, flats, b, pr, (1, 0), "vh_brick", [], plinth)
    (W, N, T), s0 = spot(ring, walls, (0, 0))
    h.wbox(W, N, T, "vh_brick", s0 - 3.6, s0 + 3.6, fl + 2.35, fl + 2.55, -.012, 0, "#9a7552")
    draw_roofs(h, roofs)  # noqa: F405
    for r, yy in flats:
        flat_roof(h, r, yy, "#8f8c86")
    ridge = E + k * D / 2
    h.chimney(-3.1, 6.6, .55, .7, main.height(-3.1, 6.6) - .5, ridge - .2, "vh_brick", "#a5533a", pots=[(0, 0)])
    zinc = "#5a3a2e"
    yg = y - .22
    h.gutter((-3.6, -ov, yg), (3.8, -ov, yg), (0, -1, 0), zinc, down=[(3.45, -.07, gy(3.45, -.07))])
    h.export()


HOUSES = {"vh_white_barn": white_barn, "vh_header_house": header_house, "vh_arch_band": arch_band, "vh_roller_house": roller_house,
          "vh_slate_side": slate_side}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
