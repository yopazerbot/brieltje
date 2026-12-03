"""Hand-made houses among the generated ones, package B21: on the street to the football ground, a new house of pale
buff brick under a steep roof of dark tiles with a glazed front gable over its door, a garage door beside it and solar
panels; a red brick house of two storeys under a hipped roof with a white cornice, a double door in a stone surround and
a white rendered garage; and a rustic red brick house of two storeys with a door in a grey stone surround and its garage
wing in front of it under a hipped roof.

  blender -b -P tools/village_houses_b21.py -- web/public/models [vh_glass_gable ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b20.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its kind,
colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled from
them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle or window dressing). None is
blurred in those pictures. The backs are seen from nowhere: plain walls with a few windows.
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
# Helpers of this package.
def ivy(h, W, N, T, s0, s1, y0, top, holes=(), step=.32, mesh="vh_hedge"):
    """Ivy over a wall (as tools/village_houses_b5.py), in its own measures: upright strips a little proud of it from y0
    to under `top(s)`, each a little higher or lower than the next so the edge reads as leaves, clear of the openings."""
    rng = h.rng
    n = max(1, round((s1 - s0) / step))
    w = (s1 - s0) / n
    for i in range(n):
        a, b = s0 + i * w, s0 + (i + 1) * w
        m = (a + b) / 2
        hi = top(m) - rng.uniform(.05, .45)
        lo = y0 + rng.uniform(0, .25)
        spans = [(lo, hi)]
        for p0, p1, q0, q1 in holes:
            if b > p0 - .08 and a < p1 + .08:
                spans = [piece for lo2, hi2 in spans for piece in ((lo2, min(hi2, q0 - .08)), (max(lo2, q1 + .08), hi2)) if piece[1] - piece[0] > .15]
        dep = -.07 - rng.uniform(0, .07)
        for lo2, hi2 in spans:
            if hi2 > lo2:
                h.wbox(W, N, T, mesh, a, b + .02, lo2, hi2, dep, 0)


def wall_r(h, a, b, roofs, ops=(), mesh="vh_brick", bands=(), out=None, bottom=None):
    """One outer wall up to the given roofs only (where a lower roof meets a taller block, each wall takes its own)."""
    W, N, T = House.wall(h, a, b, wall_top(roofs, a, b), list(ops), mesh=mesh, bands=bands, bottom=bottom, out=out)
    dress(h, W, N, T, ops)
    return W, N, T


def coping(h, W, N, T, s0, y0, s1, y1, color, rise=.22, back=.32, proud=.04):
    """A parapet's coping along a gable's slope (s0, y0 to s1, y1 on the wall W), standing over the roof's edge."""
    a, b, c, d = W(s0, y0, -proud), W(s1, y1, -proud), W(s1, y1 + rise, -proud), W(s0, y0 + rise, -proud)
    h.poly("vh_stone", [a, b, c, d], N, color)
    h.poly("vh_stone", [d, c, W(s1, y1 + rise, back), W(s0, y0 + rise, back)], (0, 0, 1), color)
    h.poly("vh_stone", [W(s0, y0 - .12, back), W(s1, y1 - .12, back), W(s1, y1 + rise, back), W(s0, y0 + rise, back)], (-N[0], -N[1], 0), color)
    h.poly("vh_stone", [W(s0, y0, -proud), W(s1, y1, -proud), W(s1, y1 - .12, back), W(s0, y0 - .12, back)], (0, 0, -1), color)




def wall_frame(a, b, out):
    """A wall's own measures (W, N, T as House.wall gives them) on the plan line a to b, facing `out`, drawing nothing."""
    t = Vector((b[0] - a[0], b[1] - a[1])).normalized()  # noqa: F405
    n = Vector((t.y, -t.x))  # noqa: F405
    if n.dot(Vector(out)) < 0:  # noqa: F405
        n = -n
    W = lambda s, y, dep=0.0: (a[0] + t.x * s - n.x * dep, a[1] + t.y * s - n.y * dep, y)
    return W, (n.x, n.y, 0), (t.x, t.y, 0)


def surround(h, W, N, T, s0, s1, y0, y1, color, b=.14, proud=.03):
    """A stone surround round an opening from s0 to s1, y0 to y1: two jambs and a head, a little proud of the wall."""
    h.wbox(W, N, T, "vh_stone", s0 - b, s0, y0, y1, -proud, 0, color)
    h.wbox(W, N, T, "vh_stone", s1, s1 + b, y0, y1, -proud, 0, color)
    h.wbox(W, N, T, "vh_stone", s0 - b, s1 + b, y1, y1 + b, -proud, 0, color)


# ======================================================================================================================
# 78. x -111.5, z -1006.4: on the street to the football ground, a new house of pale buff brick under a steep roof of
# dark tiles with its eaves low to the street, solar panels and a chimney; a narrow gable over the front door glazed
# from the ground to its top in dark grey frames, a dark grey garage door beside it, two wide windows in the part set
# a little back.
def glass_gable():
    h = House("vh_glass_gable", [-115.16, -1001.98], ([-104.25, -1005.83], [-110.9, -1015.3]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#d9caa6", "stretch": (1.3, 1), "normalScale": .45},
        "vh_roof": {"texture": "roof_tiles", "tint": "#38393c", "normalScale": .3},
        **MATS, "vh_solar": {"tint": "#ffffff", "rough": .62, "metal": 0}})
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .12
    U0, U1, D = -5.79, 5.78, 11.15
    E = Y(1.48)
    k = (Y(6.86) - E) / (D / 2)
    ov = .35
    main = gable_d(U0, U1, 0, D, E, k, ov=ov, oe=(.3, .3), under="#3a3b3e", edge="#2f3033", board=.18)
    B0, B1 = -3.6, -2.0  # the glazed gable over the door
    kc = 2.6
    cross = gable_u(B0, B1, 0, 3.3, E, kc, ov=.2, oe=.15, under="#3a3b3e", edge="#2f3033", board=.16)
    roofs = [main, cross]
    G_ = dict(frame="#3b3d40", reveal=.16)
    # The garage's front, up to the glazed gable.
    gd = op(-4.675 - U0, g0 + .02, 1.85, 2.2, kind="garage", door="#4b4f55", sill=False, **dict(G_, reveal=.1))
    wall_r(h, (U0, 0.0), (B0, 0.0), roofs, [gd], out=(0, -1))
    # The glazed gable: glass from the ground to under its roof, dark frames, a glazed door in it.
    apex = E + kc * (B1 - B0) / 2 - .06
    W = lambda s, y, dep=0.0: (B0 + s, dep, y)  # along the front, s from B0; dep into the house
    L = B1 - B0
    glass = [(0, g0 + .02), (L, g0 + .02), (L, E - .06), (L / 2, apex), (0, E - .06)]
    h.poly("vh_glass", [W(s, y, .1) for s, y in glass], (0, -1, 0))
    fr = lambda s0, s1, y0, y1: h.box("vh_frames_small", B0 + s0, B0 + s1, .02, .1, y0, y1, "#3b3d40")
    fr(0, .07, g0, E - .06)
    fr(L - .07, L, g0, E - .06)
    fr(L / 2 - .03, L / 2 + .03, g0 + 2.25, apex)
    fr(.07, L - .07, g0 + 2.22, g0 + 2.3)
    fr(.07, L - .07, E - .12, E - .06)
    fr(.07, L - .07, g0, g0 + .07)
    for a, b in (((0, E - .06), (L / 2, apex)), ((L / 2, apex), (L, E - .06))):  # the frame up the gable's slopes
        pa, pb = W(a[0], a[1] - .08, .02), W(b[0], b[1] - .08, .02)
        qa, qb = W(a[0], a[1], .02), W(b[0], b[1], .02)
        h.poly("vh_frames_small", [pa, pb, qb, qa], (0, -1, 0), "#3b3d40")
    h.box("vh_trim", B0 + .12, B0 + .95, .04, .08, g0 + .02, g0 + 2.2, "#3b3d40")  # the door's leaf in the glass
    h.box("vh_metal_small", B0 + .82, B0 + .86, -.01, .04, g0 + .95, g0 + 1.15, "#9a9a96")
    # The reveal beside the glass on the garage side (the other side is the recessed part's wall, at the same line).
    h.poly("vh_brick", [(B0, 0, g0 - .3), (B0, .1, g0 - .3), (B0, .1, E - .06), (B0, 0, E - .06)], (1, 0, 0))
    # From behind the glass's frame (no two faces at one place); not snapped back onto the outline's corner at d .01.
    Snapped.__bases__[0].wall(h, (-2.0, .1), (-2.0, .91), wall_top(roofs, (-2.0, .1), (-2.0, .91)), [], mesh="vh_brick", out=(1, 0))  # noqa: F405
    # The part set back: two wide windows.
    lops = [op(.9 + 2.0, fl + .3, 1.75, 1.7, cols=2, **G_), op(4.3 + 2.0, fl + .3, 1.8, 1.7, cols=2, **G_)]
    wall_r(h, (-2.0, .91), (U1, .95), [main], lops, out=(0, -1))
    ops = [at((U0, 6.0), fl, .95, 2.15, kind="door", door="#3b3d40", panels="glazed", sill=False, **G_), at((U0, 9.0), fl + .8, .9, 1.2, **G_),
           at((U1, 2.7), fl + .3, 2.0, 1.7, cols=2, **G_), at((U1, 3.6), g0 + 3.4, .9, 1.2, **G_), at((U1, 7.6), g0 + 3.4, .9, 1.2, **G_),
           at((1.5, 10.3), fl, 2.6, 2.1, cols=3, sill=False, **G_), at((-4.2, 11.12), fl + .8, 1.2, 1.2, cols=2, **G_)]
    shell(h, roofs, [], ops, (), skip=[(-4.0, 0.0), (-2.0, .45), (2.0, .93)])
    draw_roofs(h, roofs)  # noqa: F405
    solar(h, front_plane(E, k, ov), -5.4, 1.0, 2.95, 5.2, 6, 2, cell="#1a1f27", rim="#2a2c2f")
    ridge = E + k * D / 2
    h.chimney(1.7, D / 2 + .4, .5, .5, ridge - .8, ridge + 1.0, "vh_brick", pots=[])
    ye = E - k * ov - .2
    h.gutter((U0 - .3, -ov, ye), (B0 - .25, -ov, ye), (0, -1, 0), "#3b3d40", down=[(U0 + .1, -.06, gy(U0 + .1, 0))])
    h.gutter((B1 + .25, -ov, ye), (U1 + .3, -ov, ye), (0, -1, 0), "#3b3d40")  # (no downpipe: the wall stands 1.3 m behind these low eaves)
    h.export()


# ======================================================================================================================
# 79. x -100.0, z -990.0: on the street to the football ground, a red brick house of two storeys under a hipped roof of
# dark tiles with a deep white cornice, a double door with a fanlight in a stone surround, white windows with a transom;
# beside it a white rendered garage under a hipped roof of its own, behind it a lean-to.
def double_door():
    h = House("vh_double_door", [-106.8, -993.47], ([-94.06, -991.53], [-99.59, -999.32]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b86c54", "normalScale": .6},
        "vh_render": {"tint": "#eeede7", "rough": .9},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2f3033", "normalScale": .3},
        **MATS})
    extra(h, [-99.06, -986.74])  # the garage's upper strip
    extra(h, [-100.652, -985.613])  # the house's upper block
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .3
    U0, U1, D = -5.79, 4.78, 8.8
    E = Y(5.56)
    k = (Y(9.59) - E) / (D / 2)
    ov = .5
    main = hip(U0, U1, 0, D, E, k, ov=ov, under="#f3f2ee", edge="#f3f2ee", board=.35)
    Eg = Y(2.11)
    kg = (Y(4.85) - Eg) / ((6.85 - .44) / 2)
    og = .35
    G0 = -10.29
    garage = Roof([(G0 - og, .44 - og), (U0 - .015, .44 - og), (U0 - .015, 6.85 + og), (G0 - og, 6.85 + og)],  # noqa: F405
                  [eave((0, .44 - og), (0, 1), Eg - kg * og, kg), eave((0, 6.85 + og), (0, -1), Eg - kg * og, kg),  # noqa: F405
                   eave((G0 - og, 0), (1, 0), Eg - kg * og, kg)], under="#f3f2ee", edge="#f3f2ee", board=.22)  # noqa: F405
    lean = lean_to([(U0 - .15, D + .015), (U1 + .15, D + .015), (U1 + .15, 12.6), (U0 - .15, 12.6)], (0, 12.31), (0, -1), Y(1.56), (Y(4.17) - Y(1.56)) / (12.31 - D),
                   under="#f3f2ee", edge="#f3f2ee", board=.2)
    F_ = dict(frame="#f4f4f1", reveal=.16)
    plinth = [(g0 + .35, "vh_stone", "#7c7a75")]
    # The front: the double door in its stone surround under a fanlight, white windows with a transom.
    win = lambda u, y, w, hh: op(u - (-4.78), y, w, hh, cols=2, transom=.7, **F_)
    door = op(-2.1 + 4.78, fl, 1.3, 2.3, kind="door", door="#c7bfac", panels="plank", sill=False, step=(g0, .3), **F_)
    fan = op(-2.1 + 4.78, fl + 2.38, 1.3, .5, cols=2, sill=False, **F_)
    front = [door, fan, win(-3.95, fl + .7, .8, 1.55), win(.55, fl + .7, 1.0, 1.55), win(3.0, fl + .7, 1.0, 1.55),
             win(-3.95, fl + 3.6, .8, 1.4), win(-2.1, fl + 3.6, 1.0, 1.4), win(.55, fl + 3.6, 1.0, 1.4), win(3.0, fl + 3.6, 1.0, 1.4)]
    W, N, T = wall_r(h, (-4.78, 0.0), (U1, 0.0), [main], front, bands=plinth, out=(0, -1))
    surround(h, W, N, T, door.s - .65, door.s + .65, fl, fan.y + fan.h, "#bcb8ad")
    h.wbox(W, N, T, "vh_trim", door.s - .015, door.s + .015, fl + .02, fl + 2.28, door.reveal - .07, door.reveal - .05, "#8f8a7d")  # the leaves' meeting
    for a, b, out in (((-4.79, .44), (-4.78, 0.0), (-1, 0)), ((U0, .44), (-4.79, .44), (0, -1)), ((-5.8, 6.68), (U0, D), (-1, 0)), ((U1, 0.0), (U1, D), (1, 0))):
        wall_r(h, a, b, [main], [op(4.4, fl + .7, 1.0, 1.4, cols=2, transom=.7, **F_), op(4.4, fl + 3.6, 1.0, 1.3, cols=2, transom=.7, **F_)] if out == (1, 0) else [],
               bands=plinth, out=out)
    # Over the garage's roof and over the lean-to: the house's walls.
    for a, b, out, low in (((U0, .44), (U0, 6.68), (-1, 0), garage), ((U1, D), (U0, D), (0, 1), lean)):
        House.wall(h, a, b, wall_top([main], a, b), [], mesh="vh_brick",  # (the lean-to reaches over the upper floor here: no window)
                   bottom=[(s, y - .04) for s, y in wall_top([low], a, b)], out=out)
    # The white cornice runs round under the eaves.
    for a, b, out in (((-4.78, 0.0), (U1, 0.0), (0, -1)), ((U1, 0.0), (U1, D), (1, 0)), ((U0, D), (U0, .44), (-1, 0)),
                      ((U0, .44), (-4.79, .44), (0, -1)), ((-4.79, .44), (-4.78, 0.0), (-1, 0)), ((U1, D), (U0, D), (0, 1))):
        Wc, Nc, Tc = wall_frame(a, b, out)
        h.wbox(Wc, Nc, Tc, "vh_trim", 0, math.dist(a, b) + .07, E - .48, E - .12, -.07, 0, "#f3f2ee")  # noqa: F405  (each runs on past its end)
    # The garage, rendered white: its door to the street.
    gops = [op(-8.0 - G0, g0 + .02, 2.6, 2.2, kind="garage", door="#e6e0cf", sill=False, **dict(F_, reveal=.1))]
    gband = [(g0 + .3, "vh_stone", "#9a978f")]
    wall_r(h, (-10.26, .45), (U0, .44), [garage], gops, mesh="vh_render", bands=gband, out=(0, -1))
    wall_r(h, (-10.29, 6.85), (-10.26, .45), [garage], [op(3.2, fl + .9, .8, 1.0, **F_)], mesh="vh_render", bands=gband, out=(-1, 0))
    wall_r(h, (-5.8, 6.68), (-8.39, 6.77), [garage], [], mesh="vh_render", bands=gband, out=(0, 1))
    wall_r(h, (-8.39, 6.77), (-10.29, 6.85), [garage], [], mesh="vh_render", bands=gband, out=(0, 1))
    # The lean-to behind the house. Its garden window stands on the ground there, its head under the low eaves' board.
    PY = gy(1.86, 12.24) + .1
    PH = min(1.7, min(y for _, y in wall_top([lean], (4.18, 12.17), (-.46, 12.3))) - .45 - PY)
    for a, b, out, ops in (((U1, D), (U1, 9.25), (1, 0), []), ((U1, 9.25), (4.18, 9.27), (0, 1), []), ((4.18, 9.27), (4.18, 12.17), (1, 0), []),
                           ((4.18, 12.17), (-.46, 12.3), (0, 1), [op(2.3, PY, 2.4, PH, cols=3, sill=False, **F_)]),
                           ((-.46, 12.3), (-.46, 11.74), (-1, 0), []), ((-.46, 11.74), (-5.24, 11.73), (0, 1), [op(2.4, g0 + .7, 1.2, 1.05, cols=2, **F_)]),
                           ((-5.24, 11.73), (-5.22, 9.53), (-1, 0), []), ((-5.22, 9.53), (-5.78, 9.54), (0, 1), []), ((-5.78, 9.54), (U0, D), (-1, 0), [])):
        wall_r(h, a, b, [lean], ops, bands=plinth, out=out)
    draw_roofs(h, [main])  # noqa: F405
    draw_roofs(h, [garage])  # noqa: F405
    draw_roofs(h, [lean])  # noqa: F405
    ye = E - k * ov - .37
    h.gutter((U0 - ov, -ov, ye), (U1 + ov, -ov, ye), (0, -1, 0), "#e8e8e4", down=[(U1 - .1, -.06, gy(U1 - .1, 0))])
    yg = Eg - kg * og - .24
    h.gutter((G0 - og, .44 - og, yg), (U0 - .05, .44 - og, yg), (0, -1, 0), "#e8e8e4", down=[(G0 + .1, .38, gy(G0 + .1, .44))])
    h.export()


# ======================================================================================================================
# 80. x -88.0, z -1015.0: on the street to the football ground, a rustic red brick house of two storeys with its eaves to
# the street and a chimney, a white door with a fanlight in a grey stone surround, white windows; in front of its right
# end a garage wing of the same brick under a hipped roof, a cream garage door; beside that a low walled yard.
def red_garage():
    h = House("vh_red_garage", [-87.77, -1005.65], ([-96.16, -1019.68], [-90.61, -1011.58]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#b2725c", "normalScale": .7},
        "vh_roof": {"texture": "roof_tiles", "tint": "#2e3033", "normalScale": .35},
        **MATS})
    extra(h, [-86.83, -1013.93])  # the house's front upper block
    extra(h, [-88.74, -1024.72])  # the house's back upper block
    extra(h, [-89.13, -1007.61])  # the data's upper slab over the yard (the pictures show none: it goes under the yard's roof)
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, .5)
    fl = g0 + .3
    U0, UM, D = -4.9, 5.2, 8.95
    E = Y(5.25)
    k = .97
    ov = .3
    main = gable_d(U0, UM, 0, D, E, k, ov=ov, oe=(.25, .12), under="#e8e6e0", edge="#2e3033", board=.18)
    GU, GD0, GD1 = 9.1, -1.05, 5.95
    Eg, kg, og = Y(1.79), .85, .35
    garage = Roof([(4.8, GD0 - og), (GU + og, GD0 - og), (GU + og, GD1 + og), (4.8, GD1 + og)],  # noqa: F405
                  [eave((0, GD0 - og), (0, 1), Eg - kg * og, kg), eave((0, GD1 + og), (0, -1), Eg - kg * og, kg),  # noqa: F405
                   eave((GU + og, 0), (-1, 0), Eg - kg * og, kg)], under="#e8e6e0", edge="#2e3033", board=.18)  # noqa: F405
    garage.cuts = [[(4.75, 0.0), (UM + .015, 0.0), (UM + .015, GD1 + og + .1), (4.75, GD1 + og + .1)]]
    YD = g0 + 2.15  # the yard's wall and roof
    yard = [(GU, -1.03), (11.69, -1.01), (11.68, 5.96), (GU, 5.95)]
    F_ = dict(frame="#f2f1ec", reveal=.16)
    plinth = [(g0 + .35, "vh_stone", "#6e6c68")]
    pl = lambda a, b: [(min(gy(*a), gy(*b)) + .35, "vh_stone", "#6e6c68")]  # the plinth on a wall where the ground falls away
    S = "#8b8c8a"
    win = lambda u, y, w, hh: op(u - U0, y, w, hh, cols=2, transom=.68, **F_)
    door = op(.45 - U0, fl, 1.0, 2.15, kind="door", door="#f0efea", panels="plank", sill=False, step=(g0, .3), **F_)
    fan = op(.45 - U0, fl + 2.22, 1.0, .5, sill=False, mun=(2, 3), **F_)
    front = [door, fan, win(-3.95, fl + .7, .9, 1.5), win(-2.25, fl + .7, .9, 1.5), win(3.8, fl + .7, .85, 1.45),
             win(-3.5, fl + 3.45, .85, 1.25), win(-1.95, fl + 3.45, .85, 1.25), win(.75, fl + 3.45, .9, 1.25), win(3.95, fl + 3.45, .85, 1.25)]
    W, N, T = wall_r(h, (U0, 0.0), (UM, 0.0), [main], front, bands=plinth, out=(0, -1))
    surround(h, W, N, T, door.s - .5, door.s + .5, fl, fan.y + fan.h, S, b=.16)
    h.wbox(W, N, T, "vh_stone", door.s - .5, door.s + .5, fl + 2.15, fl + 2.22, -.03, 0, S)  # the transom between door and fanlight
    for o in front[2:]:  # grey stone heads
        h.wbox(W, N, T, "vh_stone", o.s - o.w / 2 - .08, o.s + o.w / 2 + .08, o.y + o.h, o.y + o.h + .14, -.02, 0, S)
    # The house's free side and back; its right gable over the garage's roof.
    wall_r(h, (U0, D), (U0, 0.0), [main], [op(2.5, fl + 3.45, .7, 1.0, **F_), op(6.0, fl + .8, .7, 1.0, **F_)], bands=plinth, out=(-1, 0))
    wall_r(h, (5.26, 8.74), (-4.87, 8.97), [main], [op(2.5, fl, 2.4, 2.1, cols=3, sill=False, **F_), op(7.0, fl + .8, 1.0, 1.3, cols=2, **F_),
                                                    op(3.0, fl + 3.45, 1.0, 1.2, cols=2, **F_), op(7.0, fl + 3.45, 1.0, 1.2, cols=2, **F_)], bands=plinth, out=(0, 1))
    wall_r(h, (5.24, GD1), (5.26, 8.74), [main], [op(1.4, fl + .8, .8, 1.1, **F_)], bands=plinth, out=(1, 0))
    pa, pb = (UM, 0.0), (5.24, GD1)
    House.wall(h, pa, pb, wall_top([main], pa, pb), [], mesh="vh_brick", bottom=top_over([garage], pa, pb, drop=.1), out=(1, 0))  # noqa: F405
    # The garage: a small window and the garage door; its side over the yard's roof; its back.
    gops = [op(5.85 - 4.92, fl + 1.35, .55, .65, cols=1, **F_), op(7.45 - 4.92, gy(7.45, GD0) + .02, 2.3, g0 + 2.27 - gy(7.45, GD0), kind="garage", door="#e9e4d6", sill=False, **dict(F_, reveal=.1))]
    wall_r(h, (4.92, GD0), (GU, -1.03), [garage], gops, bands=pl((4.92, GD0), (GU, -1.03)), out=(0, -1))
    wall_r(h, (4.92, GD0), (4.91, 0.0), [garage], [], bands=pl((4.92, GD0), (4.91, 0.0)), out=(-1, 0))
    House.wall(h, (GU, -1.03), (GU, GD1), wall_top([garage], (GU, -1.03), (GU, GD1)), [], mesh="vh_brick", bottom=YD - .1, out=(1, 0))
    wall_r(h, (GU, GD1), (5.24, GD1), [garage], [], bands=pl((GU, GD1), (5.24, GD1)), out=(0, 1))
    # The yard beside it: a wall of the same brick with a grey coping, under a flat roof.
    for a, b, out in ((yard[0], yard[1], (0, -1)), (yard[1], yard[2], (1, 0)), (yard[2], yard[3], (0, 1))):
        House.wall(h, a, b, YD, [], mesh="vh_brick", bands=pl(a, b), out=out)
    # Its roof and coping (as flat_roof), the coping on its three free sides: none along the garage's wall.
    h.poly("vh_stone", [(u, d, YD - .02) for u, d in yard], (0, 0, 1), "#3b3b3a")
    h.seg("vh_stone", (GU + .02, -1.03), yard[1], .28, YD, YD + .07, S)
    h.seg("vh_stone", yard[1], yard[2], .28, YD, YD + .07, S)
    h.seg("vh_stone", yard[2], (GU + .02, 5.95), .28, YD, YD + .07, S)
    draw_roofs(h, [main])  # noqa: F405
    draw_roofs(h, [garage])  # noqa: F405
    ridge = E + k * D / 2
    h.chimney(-3.4, D / 2, .75, .55, ridge - 1.2, ridge + 1.0, "vh_brick", pots=[])
    ye = E - k * ov - .2
    h.gutter((U0 - .25, -ov, ye), (UM, -ov, ye), (0, -1, 0), "#7d7f80", down=[(U0 + .12, -.06, gy(U0 + .12, 0))])
    yg = Eg - kg * og - .2
    h.gutter((4.92, GD0 - og, yg), (GU + og, GD0 - og, yg), (0, -1, 0), "#7d7f80", down=[(GU - .1, GD0 - .06, gy(GU - .1, GD0))])
    h.export()


HOUSES = {"vh_glass_gable": glass_gable, "vh_double_door": double_door, "vh_red_garage": red_garage}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
