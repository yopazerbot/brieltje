"""Hand-made houses among the generated ones, package B13: the cart shed of the farm on the lane behind the farm with
the blind barn wall, open to the lane along its long side: red brick ends and back, a long low roof of brown corrugated
sheets on dark red steel posts and beams, a concrete floor.

  blender -b -P tools/village_houses_b13.py -- web/public/models [vh_cart_shed]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b12.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle, machine or stored goods). The
shed is not blurred in those pictures. Its back and its far end are seen from nowhere: they follow the data's block
with plain walls.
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
# 54. x 389.0, z -730.0: the farm's cart shed on the lane behind it, open to the lane along its long side: red brick at
# both ends and along the back, a low roof of brown corrugated sheets with its ridge along the shed, on steel posts and
# beams painted dark red (a row along the open side, a row under the ridge), a gutter along the open side.
def cart_shed():
    A, B = (380.34, -740.36), (399.21, -734.41)  # the open side's west and east ends; u runs from B toward A
    h = House("vh_cart_shed", [380.34, -740.36], ((2 * B[0] - A[0], 2 * B[1] - A[1]), A), 5.1, {
        "vh_brick": {"texture": "nb_brick", "tint": "#a65c45", "normalScale": .65},
        "vh_roof": {"texture": "cladding", "tint": "#7f5c4b", "stretch": (2, 1), "normalScale": .9},
        **MATS})
    gy = h.ground
    ring = h.ring
    us, ds = [p[0] for p in ring], [p[1] for p in ring]
    u0, u1, D = min(us), max(us), max(ds)
    g0 = gy((u0 + u1) / 2, D / 2)
    E, R = 3.6, 7.0  # the eaves over the posts, the ridge (the data's, over the ground at the lane)
    k = (R - E) / (D / 2)
    roof = gable_d(u0, u1, 0, D, E, k, ov=.4, oe=(.3, .3), under="#5c4d44", edge="#6a4b3e", board=.16)
    roofs = [roof]
    W_ = dict(frame="#5a4a40", reveal=.12)
    ops = [at((u1 * .3, D), g0 + 1.6, 1.0, .7, cols=2, **W_), at((u1 * .7, D), g0 + 1.6, 1.0, .7, cols=2, **W_)]
    open_side = [i for i, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])) if abs(a[1]) < .05 and abs(b[1]) < .05]
    mids = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(ring, ring[1:] + ring[:1])]
    shell(h, roofs, [], ops, [(g0 + .3, "vh_brick", "#8e4d3a")], skip=[mids[i] for i in open_side])
    # The same walls' inner faces, seen through the open side (a wall is drawn facing out only), a wall's thickness in.
    for i, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
        if i in open_side or math.dist(a, b) < .05:  # noqa: F405
            continue
        fx, fd = facing(a, b)
        if inside(ring, ((a[0] + b[0]) / 2 + fx * .05, (a[1] + b[1]) / 2 + fd * .05)):  # noqa: F405
            fx, fd = -fx, -fd
        th = .15  # the wall's thickness: clear of the white shed's wall on the same line at the east end
        ai, bi = (a[0] - fx * th, a[1] - fd * th), (b[0] - fx * th, b[1] - fd * th)
        House.wall(h, bi, ai, wall_top(roofs, bi, ai), [], mesh="vh_brick", out=(-fx, -fd))  # unsnapped: off the outline
        # The wall stops a player: the data's block is switched off (`blocksOff` below), so the bay stays open. In
        # pieces along it, each topped at the roof's lowest over that piece (a gable end's top slopes; nothing stands
        # over the roof to stop a player walking on it).
        n = 6
        for j in range(n):
            f0, f1 = j / n, (j + 1) / n
            p0, p1 = (a[0] + (b[0] - a[0]) * f0, a[1] + (b[1] - a[1]) * f0), (a[0] + (b[0] - a[0]) * f1, a[1] + (b[1] - a[1]) * f1)
            q0, q1 = (ai[0] + (bi[0] - ai[0]) * f0, ai[1] + (bi[1] - ai[1]) * f0), (ai[0] + (bi[0] - ai[0]) * f1, ai[1] + (bi[1] - ai[1]) * f1)
            top = min(R, *(roof.height(*p) for p in (p0, p1, q0, q1)))
            h.block("nb_brown", [p0, p1, q1, q0], min(gy(*p0), gy(*p1)) - .1, top)
    # The concrete floor on the ground (it slopes with the lane), the posts and beams of dark red steel.
    concrete = "#6e6b66"
    h.poly("vh_stone", [(u, d, gy(u, d) + .04) for u, d in ring[::-1]], (0, 0, 1), concrete)
    for i in open_side:  # the slab's edge along the open side, down into the ground
        a, b = ring[i], ring[(i + 1) % len(ring)]
        h.poly("vh_stone", [(a[0], a[1], gy(*a) + .04), (a[0], a[1], gy(*a) - .5), (b[0], b[1], gy(*b) - .5), (b[0], b[1], gy(*b) + .04)], (0, -1, 0), concrete)
    steel = "#6b2d22"
    bays = 4
    posts = [u0 + .35 + (u1 - u0 - .7) * i / bays for i in range(1, bays)]
    for u in posts:
        for d, top in ((.2, E - .32), (D / 2, R - .3)):
            h.box("vh_metal_small", u - .09, u + .09, d - .09, d + .09, gy(u, d) - .1, top, steel)
            h.block("steel", [(u - .09, d - .09), (u + .09, d - .09), (u + .09, d + .09), (u - .09, d + .09)], gy(u, d) - .1, top)
        # a rafter of steel under the roof, front to back over the posts
        for d0, d1 in ((.2, D / 2), (D / 2, D - .15)):
            h.rod("vh_metal_small", (u, d0, roof.height(u, d0) - .14), (u, d1, roof.height(u, d1) - .14), .07, 4, steel)
    h.box("vh_metal_small", u0 + .2, u1 - .2, .1, .3, E - .32, E - .12, steel)  # the beam along the open side
    h.box("vh_metal_small", u0 + .2, u1 - .2, D / 2 - .1, D / 2 + .1, R - .3, R - .14, steel)  # the beam under the ridge
    draw_roofs(h, roofs)  # noqa: F405
    zinc = "#8b8e90"
    y = E - k * .4 - .2
    h.gutter((u0 - .3, -.4, y), (u1 + .3, -.4, y), (0, -1, 0), zinc, down=[(u0 + .12, -.25, gy(u0 + .12, -.25))])
    h.export({"blocksOff": True})  # the data's closed block is neither drawn nor solid (web/src/world/villageHouses.ts)


HOUSES = {"vh_cart_shed": cart_shed}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
