"""Hand-made houses among the generated ones, package B12: four on the main street's west end, past the farm: a farmhouse
of buff brick behind its garden with a chimney on each gable and a wing with two arched doors, and across the street a
white house with a veranda behind its pale rendered garage, a flat-roofed house of grey brick and black boards whose
upper floor reaches over its carport, and a shed of steel sheets with a roller door in the yard behind them.

  blender -b -P tools/village_houses_b12.py -- web/public/models [vh_garden_farm vh_veranda_house ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b11.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, car or window dressing). None of these
houses is blurred in those pictures. Where the pictures show no side, the side is a plain one of the same house; the
back parts of the white house and the farmhouse are seen from nowhere and follow the data's blocks.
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
# 50. x 396.0, z -847.0: a farmhouse of buff brick behind its garden, its long side to the drive: a steep roof of dark
# tiles with a chimney on each gable, a lower wing in front with its gable to the drive and two arched doors in it, a
# wing behind of one storey, a porch where the main roof reaches past the wall at the street end; a small black shed of
# boards by the drive.
def garden_farm():
    h = House("vh_garden_farm", [391.14, -847.82], ([391.62, -839.02], [396.41, -855.48]), 3.29, {
        "vh_brick": {"texture": "nb_brick", "tint": "#cfa978", "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3e4148", "normalScale": .3},
        "vh_clad": {"texture": "cladding", "tint": "#2e2c2a", "stretch": (4, 1), "normalScale": .8},
        **MATS})
    extra(h, [391.62, -839.02])
    extra(h, [401.552, -845.347])
    shed = extra(h, [381.3, -851.39])
    h.replace_roof([407.45, -852.27])
    # u along the house's long side toward the street end (+8.57), d from that side (the drive's) into the house.
    gy = h.ground
    g0 = gy(0, -3.2)
    fl = g0 + .2
    E, k = 4.0, 1.2
    under, edge = "#e6e2d8", "#3a3b3e"
    main = gable_d(-8.58, 8.57, -2.85, 3.1, E, k, ov=.3, oe=(.3, .3), under=under, edge=edge, board=.22)
    wing = Roof([(.1, -5.46), (8.87, -5.46), (8.87, .5), (.1, .5)],  # noqa: F405  (its gable to the drive, ridge across the house)
                [eave((.1, 0), (1, 0), 2.9 - .85 * .3, .85), eave((8.87, 0), (-1, 0), 2.9 - .85 * .3, .85)], under=under, edge=edge, board=.22)
    back = Roof([(-4.57, 2.0), (4.45, 2.0), (4.45, 11.79), (-4.57, 11.79)],  # noqa: F405
                [eave((-4.57, 0), (1, 0), 3.0 - .8 * .3, .8), eave((4.45, 0), (-1, 0), 3.0 - .8 * .3, .8)], under=under, edge=edge, board=.2)
    roofs = [main, wing, back]
    ring = h.ring
    frame, cream = "#efeeea", "#e3dac4"
    W_ = dict(frame=frame, reveal=.15)
    ops = [at((u, -2.85), fl + .75, 1.1, 1.3, cols=2, mun=(2, 2), **W_) for u in (-7.0, -4.6, -2.2)]
    ops += [at((-.9, -2.85), fl, .95, 2.15, kind="door", door="#5d4636", panels="plank", sill=False, step=(g0, .25), **W_)]
    ops += [at((u, -5.16), g0 + .02, 2.5, 2.75, kind="door", arch=True, header=True, door=cream, panels="plank", sill=False, frame=cream, reveal=.2)
            for u in (2.55, 6.45)]
    ops += [at((4.5, -5.16), 4.45, .5, .7, arch=True, **W_)]
    ops += [at((.33, -4.0), fl + .8, .8, 1.0, cols=1, **W_)]
    ops += [at((8.57, d), fl + .75, 1.0, 1.3, cols=2, mun=(2, 2), **W_) for d in (-1.3, .6)]  # clear of the corner at 1.2
    ops += [at((8.57, d), fl + 3.0, .8, 1.1, cols=2, **W_) for d in (-1.0, .65)]
    ops += [at((8.57, -4.0), fl + .8, .8, 1.0, **W_)]
    ops += [at((-8.58, d), fl + 3.0, .8, 1.1, cols=2, **W_) for d in (-1.0, 1.4)]
    ops += [at((-8.58, .2), fl + .75, 1.0, 1.3, cols=2, **W_)]
    ops += [at((-6.4, 3.1), fl + .75, 1.2, 1.3, cols=2, **W_), at((0, 11.49), fl + .75, 1.6, 1.3, cols=2, **W_),
            at((-4.27, 7.5), fl, .9, 2.1, kind="door", door="#5d4636", panels="glazed", sill=False, step=(gy(-4.6, 7.5), .3, True), **W_),
            at((4.15, 9.0), fl + .75, 1.2, 1.3, cols=2, **W_), at((6.2, 1.21), fl, .9, 2.1, kind="door", door="#5d4636", panels="glazed", sill=False, step=(gy(6.2, 1.55), .3, True), **W_)]
    shell(h, roofs, [], ops, [(g0 + .4, "vh_stone", "#6a645c")])
    draw_roofs(h, roofs)  # noqa: F405
    ridge = E + k * (3.1 + 2.85) / 2
    for u in (-8.15, 8.15):
        h.chimney(u, .12, .55, .7, main.height(u, .12) - .6, ridge + .7, "vh_brick", pots=[(0, 0)])
    h.box("vh_frames_small", 8.2, 8.36, 2.85, 3.01, gy(8.28, 2.93) - .1, main.height(8.28, 2.93) - .05, "#e9e7e1")  # the porch's post
    zinc = "#56595c"
    y = E - k * .3 - .22
    h.gutter((-8.88, -3.15, y), (.1, -3.15, y), (0, -1, 0), zinc, down=[(-8.4, -2.92, gy(-8.4, -2.92))])
    # The shed of black boards by the drive, under a low roof of its own.
    sr = Roof([(-6.88, -13.62), (-.1, -13.62), (-.1, -10.05), (-6.88, -10.05)],  # noqa: F405
              [eave((0, -13.62), (0, 1), 2.25, .45), eave((0, -10.05), (0, -1), 2.25, .45)], under="#4a4643", edge="#2a2826", board=.18)
    shell(h, [sr], [], [at((-3.5, -10.3), gy(-3.5, -10.3) + .02, 1.6, 2.0, kind="door", door="#2e2c2a", panels="plank", sill=False, frame="#2e2c2a", reveal=.08)],
          [], mesh="vh_clad", ring=shed)
    draw_roofs(h, [sr])  # noqa: F405
    h.export()


def garage_apron(h, ring, p, w, sill, run=3.0, rows=6, steps=3):
    """A sloped apron of pavers before a garage door (on the outline's edge nearest p, w wide) whose sill stands over
    falling ground: from the sill at the door down to the ground `run` m out, 30 cm wider than the door on each side,
    its edges skirted into the ground; `steps` flat blocks under it to walk up on."""
    i, s, _ = nearest_edge(ring, p)
    a, b = ring[i], ring[(i + 1) % len(ring)]
    t = Vector((b[0] - a[0], b[1] - a[1])).normalized()  # noqa: F405
    n = Vector((t.y, -t.x))  # noqa: F405
    c = Vector(a) + t * s  # noqa: F405
    if inside(ring, tuple(c + n * .1)):  # noqa: F405
        n = -n
    c = c - n * .12  # from the door, set in its reveal
    gy, half, cols = h.ground, w / 2 + .3, (-1, 0, 1)
    far = {j: gy(*(c + n * run + t * (half * j))) + .03 for j in cols}

    def pt(k, j):  # row k (0 at the door, `rows` at the far end) and column j across, on the slope or over the ground
        q = c + n * (run * k / rows) + t * (half * j)
        f = k / rows
        return (q.x, q.y, max(sill + (far[j] - sill) * f, gy(q.x, q.y) + .03))

    grid = {(k, j): pt(k, j) for k in range(rows + 1) for j in cols}
    for k in range(rows):
        for j0, j1 in ((-1, 0), (0, 1)):
            h.poly("vh_paving", [grid[k, j0], grid[k + 1, j0], grid[k + 1, j1], grid[k, j1]], (0, 0, 1))
    skirt = [([grid[k, -1] for k in range(rows + 1)], -t), ([grid[rows, j] for j in cols], n), ([grid[k, 1] for k in range(rows + 1)], t)]
    for edge, out in skirt:
        for q0, q1 in zip(edge, edge[1:]):
            h.poly("vh_paving", [q0, (q0[0], q0[1], gy(q0[0], q0[1]) - .3), (q1[0], q1[1], gy(q1[0], q1[1]) - .3), q1], (out.x, out.y, 0))
    for m in range(steps):  # each block's top at the slope's lowest over its stretch: a player walks up on them
        k0, k1 = rows * m // steps, rows * (m + 1) // steps
        top = min(grid[k, j][2] for k in (k0, k1) for j in cols)
        corners = [grid[k0, -1], grid[k1, -1], grid[k1, 1], grid[k0, 1]]
        h.block("concrete", [(q[0], q[1]) for q in corners], min(gy(q[0], q[1]) for q in corners) - .1, top)
    print(f"{h.name}: garage apron, {sill - min(far.values()) + .03:.2f} m down over {run} m")


# ======================================================================================================================
# 51. x 345.0, z -795.0: a white rendered house of one storey and a half with a gable in the middle of its front over a
# small balcony, a wooden veranda at one end, dark tiles and a chimney; in front of it toward the street a long garage,
# rendered pale beige, its steep gable to the street with a brown door; flat-roofed back parts of one storey behind.
def veranda_house():
    h = House("vh_veranda_house", [356.76, -811.93], ([337.08, -797.68], [349.35, -792.72]), 3.36, {
        "vh_render": {"texture": "plaster", "tint": "#eeede8", "normalScale": .4},
        "vh_beige": {"texture": "plaster", "tint": "#cdbfa5", "normalScale": .45},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3a3d43", "normalScale": .3},
        "vh_paving": {"texture": "pavers", "tint": "#a29d94"},
        **MATS})
    h.replace_roof([370.11, -784.31])  # the shed's roof, against the garage's party wall: that model draws it
    # u along the house's front (toward the black house, +), d from that front back; the garage reaches toward the
    # street (d < 0) at -u.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .2
    E, k, D = 3.7, .9, 9.6
    under, edge = "#e8e6e0", "#2f3135"
    main = gable_d(-6.62, 6.62, 0, D, E, k, ov=.3, oe=(.05, .3), under=under, edge=edge, board=.22)
    kc = 1.6
    cross = Roof([(-1.9, -.3), (1.9, -.3), (1.9, 4.5), (-1.9, 4.5)],  # noqa: F405
                 [eave((-1.9, 0), (1, 0), E - kc * .3, kc), eave((1.9, 0), (-1, 0), E - kc * .3, kc)], under=under, edge=edge, board=.22)
    kg = .85
    garage = Roof([(-14.77, -20.95), (-6.0, -20.95), (-6.0, .25), (-14.77, .25)],  # noqa: F405
                  [eave((-14.77, 0), (1, 0), 2.9 - kg * .3, kg), eave((-6.0, 0), (-1, 0), 2.9 - kg * .3, kg)], under=under, edge=edge, board=.22)
    roofs = [main, cross, garage]
    ring = h.ring
    flats = [(clip(ring, lambda p: p[1] - .08, lambda p: -6.62 - p[0]), 3.0), (clip(ring, lambda p: p[1] - D, lambda p: p[0] + 6.62), 3.0)]
    frame = "#f4f4f1"
    W_ = dict(frame=frame, reveal=.14)
    dark = dict(frame="#3a3b3d", reveal=.14)
    ops = [at((-4.4, 0), fl + .7, 2.2, 1.45, cols=3, **dark), at((-1.0, 0), fl + .7, 1.0, 1.45, cols=1, **dark),
           at((1.6, 0), fl, 1.0, 2.2, kind="door", door=frame, panels="glazed", sill=False, step=(g0, .25), **W_),
           at((4.5, 0), fl, 1.8, 2.2, cols=2, sill=False, **dark),
           at((0, 0), fl + 2.95, .95, 1.9, cols=1, sill=False, **dark)]
    ops += [at((6.62, d), fl + .8, 1.2, 1.3, cols=2, **W_) for d in (2.0, 7.0)] + [at((6.62, 4.8), fl + 3.1, .8, 1.0, **W_)]
    ops += [at((6.8, 15.0), fl + .8, 1.4, 1.3, cols=2, **W_), at((0, 21.6), gy(0, 21.9) + .02, .9, 2.0, kind="door", door=frame, panels="glazed", sill=False, **W_),
            at((-5.0, 21.5), fl + .8, 1.6, 1.3, cols=2, **W_), at((-13.4, 10.0), fl + .8, 1.2, 1.3, cols=2, **W_)]
    ops += [at((-10.3, -20.65), g0 + .02, 2.6, 2.3, kind="garage", door="#6e4f3a", sill=False, frame="#6e4f3a", reveal=.12),
            at((-10.3, -20.65), 4.1, .5, .6, **W_),
            at((-6.4, -6.0), fl, .9, 2.1, kind="door", door="#6e4f3a", panels="plank", sill=False, step=(gy(-6.05, -6.0), .3, True), **W_),
            at((-6.4, -13.0), fl + 1.0, 1.0, .9, cols=2, **W_)]
    # The garage's walls in its own beige render, the house's white; the party wall with the shed is the shed's.
    plinth = [(g0 + .35, "vh_stone", "#5d5f61")]
    party = (-14.4, -4.4)
    gar = {nearest_edge(ring, p)[0] for p in ((-10.3, -20.65), (-6.45, -10.0), (-14.3, -15.0))}
    mids = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(ring, ring[1:] + ring[:1])]
    shell(h, roofs, flats, ops, plinth, mesh="vh_render", skip=[mids[i] for i in gar] + [party])
    shell(h, roofs, flats, ops, plinth, mesh="vh_beige", skip=[m for i, m in enumerate(mids) if i not in gar] + [party])
    # (the strip of back wall between the back's flat roof and the main eaves is too low for windows)
    inner(h, roofs, flats, (6.62, D), (-6.62, D), 3.0, (0, 1), mesh="vh_render")
    inner(h, roofs, flats, (-6.62, D), (-6.62, .0), 3.0, (-1, 0), mesh="vh_render", ops=[op(4.8, fl + 3.1, .8, 1.0, **W_)])
    side(h, roofs, flats, (-14.33, 0.08), (-6.62, 0.0), (0, 1), "vh_beige")
    # The balcony under the front gable: a slab and a rail of glass in a dark frame.
    h.box("vh_stone", -.75, .75, -.7, 0, fl + 2.83, fl + 2.95, "#cfcdc6")
    h.box("vh_glass", -.72, .72, -.69, -.66, fl + 2.95, fl + 3.95)
    for u0, u1, d0, d1, y0, y1 in ((-.75, .75, -.72, -.64, fl + 3.92, fl + 3.98), (-.75, -.69, -.72, 0, fl + 3.92, fl + 3.98), (.69, .75, -.72, 0, fl + 3.92, fl + 3.98)):
        h.box("vh_metal_small", u0, u1, d0, d1, y0, y1, "#2d2e30")
    # The veranda: posts and beams of grey-brown wood under a flat roof against the front.
    wood = "#6f655a"
    vy = 2.75 + g0
    for u in (2.75, 6.45):
        h.box("vh_frames_small", u - .08, u + .08, -3.3, -3.14, gy(u, -3.2) - .1, vy, wood)
        h.block("vh_post", [(u - .08, -3.3), (u + .08, -3.3), (u + .08, -3.14), (u - .08, -3.14)], gy(u, -3.2) - .1, vy)
    h.box("vh_frames_small", 2.6, 6.62, -3.36, -3.08, vy, vy + .22, wood)
    for u in (2.75, 4.6, 6.45):
        h.box("vh_frames_small", u - .06, u + .06, -3.36, 0, vy + .22, vy + .34, wood)
    h.box("vh_stone", 2.5, 6.72, -3.45, 0, vy + .34, vy + .42, "#4a4d50")
    garage_apron(h, ring, (-10.3, -20.65), 2.6, g0 + .02)
    draw_roofs(h, roofs)  # noqa: F405
    for r, y in flats:
        flat_roof(h, r, y, "#d8d6d0")
    ridge = E + k * D / 2
    h.chimney(-3.6, D / 2 + .4, .55, .65, main.height(-3.6, D / 2 + .4) - .5, ridge + .6, "vh_render", "#e4e2dc", pots=[(0, 0)])
    zinc = "#3c3e41"
    y = E - k * .3 - .22
    h.gutter((1.9, -.3, y), (6.92, -.3, y), (0, -1, 0), zinc, down=[(6.5, -.07, gy(6.5, -.07))])
    h.gutter((-6.62, -.3, y), (-1.9, -.3, y), (0, -1, 0), zinc)
    h.export()


# ======================================================================================================================
# 52. x 337.0, z -810.0: a house of two storeys under a flat roof, its front of pale grey brick and its sides of black
# boards; the upper floor reaches over a carport on a steel post, a band of windows across its front.
def black_cube():
    h = House("vh_black_cube", [327.47, -803.9], ([336.44, -816.59], [341.64, -814.53]), 2.86, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c4beb3", "normalScale": .45},
        "vh_clad": {"texture": "cladding", "tint": "#262729", "stretch": (4, 1), "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3a3a3a", "normalScale": .3},
        **MATS})
    # u along the front (toward the white house's garage), d from the front back; the carport at +u under the upper floor.
    gy = h.ground
    g0 = gy(0, -.3)
    fl = g0 + .15
    ring = h.ring
    Y1, Y2 = 3.15, 6.35
    dark = dict(frame="#232426", reveal=.12)
    up = [(-2.8, 0.0), (6.68, 0.0), (6.46, 15.1), (-2.79, 14.91)]
    front = {nearest_edge(ring, (0, 0))[0], nearest_edge(ring, (4.7, 5.37))[0]}
    ops = {nearest_edge(ring, (0, 0))[0]: [op(1.0, fl, 1.0, 2.3, kind="door", door="#2a2b2d", panels="plank", sill=False, **dark),
                                           op(4.3, fl + .9, .6, 1.5, **dark)],
           nearest_edge(ring, (4.7, 5.37))[0]: [op(1.9, fl, 2.4, 2.3, cols=2, sill=False, **dark)],
           nearest_edge(ring, (-2.8, 8.0))[0]: [op(9.0, fl + .9, 1.6, 1.3, cols=2, **dark)],
           nearest_edge(ring, (2.0, 15.0))[0]: [op(4.6, fl, 3.4, 2.3, cols=3, sill=False, **dark)]}
    for i in range(len(ring)):
        mesh = "vh_brick" if i in front else "vh_clad"
        plain_walls(h, ring, Y1 + .05, mesh, ops={i: ops.get(i, [])}, skip=[j for j in range(len(ring)) if j != i])
    # The upper floor over the whole plan, the carport's ceiling under it.
    uops = {0: [op(4.0, Y1 + .55, 4.6, 1.15, cols=4, **dark)], 2: [op(5.0, Y1 + .5, 2.4, 1.3, cols=2, **dark)],
            3: [op(4.0, Y1 + .5, 1.2, 1.3, **dark)]}
    for i in range(4):
        plain_walls(h, up, Y2, "vh_brick" if i == 0 else "vh_clad", bottom=Y1, ops={i: uops.get(i, [])}, skip=[j for j in range(4) if j != i])
    h.poly("vh_trim", [(2.8, 0, Y1), (6.68, 0, Y1), (6.68, 5.37, Y1), (2.8, 5.37, Y1)], (0, 0, -1), "#3b3b3c")
    h.box("vh_metal_small", 6.45, 6.6, .05, .2, gy(6.52, .12) - .1, Y1, "#1f2022")
    h.block("steel", [(6.45, .05), (6.6, .05), (6.6, .2), (6.45, .2)], gy(6.52, .12) - .1, Y1)
    flat_roof(h, up, Y2, "#2b2c2e", "#3a3a3a")
    h.export()


# ======================================================================================================================
# 53. x 366.0, z -791.0: a shed of mauve steel sheets in the yard behind the black house and the white house's garage,
# a wide low gable to the street with a grey roller door in it, a roof of grey sheets and a flue.
def steel_shed():
    h = House("vh_steel_shed", [359.95, -797.98], ([359.95, -797.98], [373.42, -792.6]), 3.22, {
        "vh_clad": {"texture": "cladding", "tint": "#a8908c", "stretch": (2, 1), "normalScale": .9},
        "vh_roof": {"texture": "cladding", "tint": "#6b6e72", "stretch": (2, 1), "normalScale": .9},
        **MATS})
    extra(h, [356.437, -789.746])
    extra(h, [367.518, -790.454])
    h.replace_roof([370.11, -784.31])
    gy = h.ground
    g0 = gy(0, -.3)
    ring = h.ring
    us = [p[0] for p in ring]
    ds = [p[1] for p in ring]
    u0, u1, D = min(us), max(us), max(ds)
    E = 3.56
    k = (7.5 - E) / ((u1 - u0) / 2)
    roof = gable_u(u0, u1, 0, D, E, k, ov=.25, oe=.25, under="#7a7c7f", edge="#5e6164", board=.16)
    roofs = [roof]
    W_ = dict(frame="#8a8d90", reveal=.1)
    um = (u0 + u1) / 2
    ops = [at((um, 0), g0 + .02, 3.6, 3.7, kind="garage", door="#a9acae", sill=False, frame="#8a8d90", reveal=.12),
           at((um - 3.6, 0), g0 + .02, .95, 2.1, kind="door", door="#a9acae", panels="plank", sill=False, **W_),
           at((u1, D / 2), 2.0, 1.6, .7, cols=2, **W_)]
    shell(h, roofs, [], ops, [(g0 + .25, "vh_stone", "#8f8c86")], mesh="vh_clad")
    draw_roofs(h, roofs)  # noqa: F405
    p = h.local((367.78, -790.19))
    h.rod("vh_metal_small", (p[0], p[1], roof.height(*p) - .2), (p[0], p[1], E + k * (u1 - u0) / 2 + .9), .1, 8, "#9a9c9e")
    zinc = "#8a8d90"
    for uu in (u0 - .25, u1 + .25):
        y = E - k * .25 - .2
        h.gutter((uu, -.25, y), (uu, D + .25, y), (-1 if uu < um else 1, 0, 0), zinc, down=[(u0 + .07 if uu < um else u1 - .07, .2, gy(uu, .2))])
    h.export()


HOUSES = {"vh_garden_farm": garden_farm, "vh_veranda_house": veranda_house, "vh_black_cube": black_cube, "vh_steel_shed": steel_shed}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
