"""Hand-made houses among the generated ones, package B22: round the village, a villa of buff rustic brick under a
steep roof of red-brown tiles with a coped wall dormer, an arched garage door and a gabled wing; a white painted brick
hall with its low gable to the street by the church square; a long white painted bungalow behind its hedge across from
it.

  blender -b -P tools/village_houses_b22.py -- web/public/models [vh_stone_villa ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b21.py (copied, as each package does: a package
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
# Helpers of this package.
def wall_dormer(h, roofs, main, uc, w, de, dg, k, stone, d0=0.0):
    """A wall dormer: the front wall carried up through the eaves at uc (w wide) to a small gable (eaves de, top dg)
    whose stone coping stands over its own roof, that roof running back into the main roof; a window in it. The main
    roof's eaves are cut where it stands. Returns its roof (already in `roofs`)."""
    ov = d0 - min(p[1] for p in main.F)
    main.cuts.append([(uc - w / 2, d0 - ov - .05), (uc + w / 2, d0 - ov - .05), (uc + w / 2, d0), (uc - w / 2, d0)])
    dk = (dg - de) / (w / 2)
    dback = d0 + (dg - main.height(uc, d0)) / k + .4  # where its ridge runs into the main roof, and a little more
    dorm = Roof([(uc - w / 2, d0 - .02), (uc + w / 2, d0 - .02), (uc + w / 2, dback), (uc - w / 2, dback)],  # noqa: F405
                [eave((uc - w / 2, 0), (1, 0), de, dk), eave((uc + w / 2, 0), (-1, 0), de, dk)],  # noqa: F405
                under="#5a4a40", edge="#5a4a40", board=.1, thick=.1)
    roofs.append(dorm)
    # Its cheeks, from the front back to where its eaves meet the main roof.
    dc = d0 + (de - main.height(uc, d0)) / k
    for su in (uc - w / 2 + .015, uc + w / 2 - .015):  # 1.5 cm in from its roof's edge boards
        if dc - d0 > .05:
            h.wall((su, d0 + .02), (su, dc), de - .05, bottom=[(0, main.height(su, d0) - .2), (dc - d0, de - .2)], mesh="vh_brick",
                   out=(1 if su > uc else -1, 0))
    # The coping up its gable, a stone ball at the top.
    W, N, T = wall_frame((uc - w / 2, d0), (uc + w / 2, d0), (0, -1))
    coping(h, W, N, T, -.08, de - .02, w / 2, dg - .02, stone, rise=.2, back=.3)
    coping(h, W, N, T, w / 2, dg - .02, w + .08, de - .02, stone, rise=.2, back=.3)
    h.box("vh_stone", uc - .13, uc + .13, d0 - .07, d0 + .19, dg + .16, dg + .4, stone)
    h.box("vh_stone", uc - .08, uc + .08, d0 - .02, d0 + .14, dg + .4, dg + .62, stone)
    return dorm


def seam(h, x, d0, d1, A, B, a_out, b_out, mesh="vh_brick", bare=None, one_way=False):
    """Where two roofs A and B meet over the plan line u = x (d0 to d1), the end of whichever stands higher: a wall
    from the lower roof up to the higher, facing a_out where A is the higher and b_out where B is (only A's with
    one_way). Where the lower roof is not there at all the wall goes down to `bare` (or 0.2 m under its top)."""
    n = 60
    hA, hB = [], []
    for i in range(n + 1):
        d = d0 + (d1 - d0) * i / n
        hA.append((d - d0, A.height(x, d) if A.covers(x, d, .02) else -99))
        hB.append((d - d0, B.height(x, d) if B.covers(x, d, .02) else -99))
    for top, low, out in ((hA, hB, a_out),) + (() if one_way else ((hB, hA, b_out),)):
        T_ = [(s, y - .06) for s, y in top]
        L_ = [(s, (y if y > -90 else (bare if bare is not None else top[i][1])) - .2) for i, (s, y) in enumerate(low)]
        if any(t > l + .02 for (_, t), (_, l) in zip(T_, L_)):
            House.wall(h, (x, d0), (x, d1), T_, [], mesh=mesh, bottom=L_, out=out)


def arch_head(h, W, N, T, o, color, rise=.18, ring=.16):
    """A shallow arch of bricks on end over an opening, a shade apart from the wall."""
    seg_arch(h, W, N, T, o.s - o.w / 2 - .04, o.s + o.w / 2 + .04, o.y + o.h, rise, ring, "vh_brick", color)  # noqa: F405


# ======================================================================================================================
# 81. x -64.5, z -996.4: on the street from the football ground, a villa of buff rustic brick of a storey and a half
# under a steep roof of red-brown tiles, its gable to the street over a basement where the ground falls away; along its
# front a garage door under a shallow arch, a round-arched door under a wall dormer with a coped gable and a stone ball,
# a chimney behind it, and a wing with its own gable to the front, a round-arched window in it.
def stone_villa():
    h = House("vh_stone_villa", [-62.2, -990.73], ([-71.89, -994.37], [-62.0, -993.69]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c8bea6", "stretch": (1.2, 1), "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#83473a", "normalScale": .4},
        **MATS})
    extra(h, [-71.88, -994.45])  # the data's upper strip along the front and over the wing
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(2.9, -.6)
    fl = g0 + .15
    U0, U1, D = -4.96, 9.71, 9.5
    WU0, WU1, WD = 4.96, 9.68, -2.97  # the wing
    E = Y(3.86)
    k = (Y(8.26) - E) / (D / 2)
    ov = .35
    SOFF = "#5a4a40"
    main = gable_d(U0, U1, 0, D, E, k, ov=ov, oe=(.3, .3), under=SOFF, edge=SOFF, board=.2)
    wing = gable_u(WU0, WU1, WD, 2.9, E, k, ov=.3, oe=.3, under=SOFF, edge=SOFF, board=.2)
    roofs = [main, wing]
    uc, dw = 1.45, 1.7  # the wall dormer over the door
    wall_dormer(h, roofs, main, uc, dw, E + 1.25, E + 2.15, k, "#b9ae96")
    F_ = dict(frame="#4b4642", reveal=.16)
    HEAD = "#bdae8c"
    gg = gy(-2.55, -.3) + .02
    gd = op(-2.55, gg, 2.5, g0 + 2.22 - gg, kind="garage", door="#6e665e", sill=False, **dict(F_, reveal=.12))
    small = op(.2, fl + .95, .55, .95, **F_)
    door = op(2.95, fl, 1.0, 2.25, kind="door", door="#6b5446", panels="plank", arch=True, sill=False, step=(g0, .3), **F_)
    dwin = op(uc, E + .25, .75, .95, cols=2, sill=False, **F_)
    # The ground falls away to the street: the gable's floor windows over a basement with low glass-brick lights.
    west = [at((U0, 2.3), fl + .85, 1.0, 1.3, cols=2, **F_), at((U0, 7.2), fl + .85, 1.0, 1.3, cols=2, **F_),
            at((U0, 2.8), E + .45, .9, 1.25, cols=2, **F_), at((U0, 6.7), E + .45, .9, 1.25, cols=2, **F_)]
    for d in (4.4, 5.3, 7.9):  # each set on the ground at its own place, where there is room under the floor
        gw = max(gy(U0 - .1, d - .3), gy(U0 - .1, d + .3))
        if fl - gw > .8:
            west.append(at((U0, d), gw + .15, .5, min(.3, fl - gw - .5), kind="vent", sill=False, **F_))
    ops = [placed((-2.55, 0.0), gd), placed((.2, 0.0), small), placed((2.95, 0.0), door), placed((uc, 0.0), dwin),
        *west,
        at((WU0, -1.6), fl + .85, .8, 1.25, cols=2, **F_),
        at((7.3, WD), fl + .45, 1.5, 2.0, cols=2, arch=True, **F_), at((7.3, WD - .01), E + .7, .5, .75, **F_),
        at((U1, 3.6), fl + .85, 1.0, 1.3, cols=2, **F_), at((U1, 7.4), fl + .85, 1.0, 1.3, cols=2, **F_), at((U1, 5.5), E + .45, .9, 1.2, cols=2, **F_),
        at((-2.6, D), fl + .85, 1.0, 1.3, cols=2, **F_), at((.9, D), fl + .85, 1.6, 1.3, cols=2, **F_),
        at((4.4, D), fl + .85, 1.6, 1.3, cols=2, **F_), at((7.4, D), gy(7.4, D + .4) + .1, 1.0, 2.15, kind="door", door="#6b5446", panels="glazed", sill=False, **F_)]
    walls = shell(h, roofs, [], ops, ())
    # Shallow arches of bricks on end over the openings of the front, the gable and the wing.
    for p, o in (((-2.55, 0.0), gd), ((.2, 0.0), small)):
        (W, N, T), _ = spot(h.ring, walls, p)
        arch_head(h, W, N, T, o, HEAD, rise=.22 if o is gd else .1)
    draw_roofs(h, roofs)  # noqa: F405
    h.chimney(uc + 1.35, 2.2, .6, .6, main.height(uc + 1.35, 1.9) - .4, E + 3.25, "vh_brick", pots=[])
    ye = E - k * ov - .22
    G = "#55524e"
    h.gutter((U0 - .3, -ov, ye), (uc - dw / 2 - .02, -ov, ye), (0, -1, 0), G, down=[(U0 + .1, -.06, gy(U0 + .1, 0))])
    h.gutter((uc + dw / 2 + .02, -ov, ye), (WU0 - .3, -ov, ye), (0, -1, 0), G, down=[(WU0 - .1, -.06, gy(WU0 - .1, 0))])
    h.gutter((U1 + .3, D + ov, ye), (U0 - .3, D + ov, ye), (0, 1, 0), G, down=[(U1 - .1, D + .06, gy(U1 - .1, D))])
    yw = E - k * .3 - .22
    h.gutter((WU0 - .3, WD - .3, yw), (WU0 - .3, -ov, yw), (-1, 0, 0), G, down=[(WU0 - .06, WD + .1, gy(WU0, WD))])
    h.gutter((WU1 + .3, WD - .3, yw), (WU1 + .3, -.05, yw), (1, 0, 0), G)
    h.export()


# ======================================================================================================================
# 82. x 596.8, z -788.3: by the church square on the street south, a hall of white painted brick, its low gable to the
# street with a wide opening for vans, a roof of dark grey sheets.
def white_hall():
    h = House("vh_white_hall", [602.46, -791.93], ([596.87, -779.03], [603.08, -791.71]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#eeeeea", "normalScale": .7},
        "vh_roof": {"texture": "roof_tiles", "tint": "#5d5b59", "normalScale": .15},
        **MATS})
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, -.5)
    U0, U1, D = -7.06, 7.06, 10.07
    E = Y(8.26) - .1
    k = (Y(10.25) - E) / ((U1 - U0) / 2)
    main = gable_u(U0, U1, 0, D, E, k, ov=.12, oe=.08, under="#d8d8d4", edge="#4a4846", board=.12)
    F_ = dict(frame="#3c3e40", reveal=.14)
    ops = [at((-1.2, 0.0), g0 + .02, 3.3, 3.0, kind="garage", door="#8a8e91", sill=False, **dict(F_, reveal=.2)),
           at((0.0, D), g0 + 1.4, 1.2, 1.0, **F_)]
    # The north side stands against the taller block of the town's houses: a party wall, drawn there.
    shell(h, [main], [], ops, [(g0 + .25, "vh_brick", "#8f8f8c")], skip=[(U0, 5.0)])
    # The back wall runs on to the town's wall (it stands 10 cm past the outline's corner there), closing the corner.
    a, b = (-6.81, 10.07), (-6.95, 10.07)
    Snapped.__bases__[0].wall(h, a, b, wall_top([main], a, b), [], mesh="vh_brick", bands=[(g0 + .25, "vh_brick", "#8f8f8c")], out=(0, 1))  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    ye = E - k * .12 - .16
    h.gutter((U1 + .12, -.08, ye), (U1 + .12, D + .08, ye), (1, 0, 0), "#d9d9d5", down=[(U1 + .06, .15, gy(U1, .15))])
    h.export()


# ======================================================================================================================
# 83. x 612.5, z -780.2: by the church square across the street south, a long bungalow of white painted brick behind a
# hedge, its eaves to the street under roofs of dark brown tiles in three steps, green gutters and downpipes; a recessed
# door with three small square windows beside it, wide windows, a brown garage door at the far end, a white chimney on
# the tallest part at the back.
def white_long():
    h = House("vh_white_long", [621.35, -781.71], ([609.05, -782.81], [602.91, -763.66]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#efefeb", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#5f5650", "normalScale": .3},
        **MATS})
    extra(h, [612.94, -773.59])  # the data's thin upper strips
    extra(h, [615.138, -779.976])
    chim = extra(h, [617.067, -783.75])  # the data's chimney
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, -.5)
    fl = g0 + .12
    k = .72
    SOFF, EDGE, GR = "#e9e8e3", "#4b4340", "#35584a"
    # Three roofs with their eaves to the street: the middle one lowest, a step up to the north part (its gable end
    # stands over the middle roof, as in the pictures) and a taller part at the back.
    E1, E2, E3 = Y(8.95), Y(8.62), Y(9.36)
    r1 = gable_d(-2.55, 10.12, 0, 6.45, E1, k, ov=.3, oe=(.1, .25), under=SOFF, edge=EDGE, board=.18)
    r2 = gable_d(-10.03, -2.55, 0, 6.68, E2, k, ov=.3, oe=(.06, 0), under=SOFF, edge=EDGE, board=.18)
    r3 = gable_d(-22.3, -9.1, 2.2, 12.2, E3, k, ov=.3, oe=(.25, .1), under=SOFF, edge=EDGE, board=.18)
    roofs = [r1, r2, r3]
    F_ = dict(frame="#3d3a38", reveal=.14)
    sq = [at((u, 0.0), fl + 1.55, .36, .36, sill=False, **F_) for u in (-9.45, -8.95, -8.45)]
    ops = sq + [at((-7.3, 0.0), fl, 1.0, 2.15, kind="door", door="#3d3a38", panels="glazed", sill=False, step=(g0, .25), **F_),
                at((-6.45, 0.0), fl + .3, .45, 1.85, sill=False, **F_), at((-4.4, 0.0), fl + .75, 1.4, 1.35, cols=2, **F_),
                at((.4, .26), fl + .75, 1.5, 1.35, cols=2, **F_), at((2.9, 0.0), fl + .75, 1.5, 1.35, cols=2, **F_),
                at((5.8, 0.0), fl + .75, 1.2, 1.35, cols=2, **F_),
                at((8.55, 0.0), gy(8.55, -.3) + .02, 2.4, 2.1, kind="garage", door="#6a4d3a", sill=False, **dict(F_, reveal=.1)),
                at((10.1, 3.1), fl + .75, 1.0, 1.25, **F_),
                at((-13.0, 2.2), fl + .75, 1.8, 1.35, cols=3, **F_), at((-18.5, 2.2), fl + .75, 1.4, 1.35, cols=2, **F_),
                at((-22.38, 5.0), fl + .75, 1.3, 1.3, cols=2, **F_), at((-22.38, 7.25), E3 + .35, .7, .9, **F_), at((-22.38, 9.6), fl + .75, 1.0, 1.3, **F_),
                at((-17.5, 12.2), fl, 2.4, 2.1, cols=3, sill=False, **F_), at((-14.8, 12.1), fl + .75, 1.0, 1.25, **F_),
                at((-5.5, 6.7), fl + .75, 1.2, 1.25, **F_), at((3.5, 6.4), fl, 1.0, 2.1, kind="door", door="#3d3a38", panels="glazed", sill=False, **F_),
                at((7.0, 6.3), fl + .75, 1.2, 1.25, **F_)]
    shell(h, roofs, [], ops, [(g0 + .2, "vh_brick", "#8c8a86")])
    # The taller parts' gable ends over the lower roofs, 1.5 cm inside their verges (over the terrace, down to the eaves).
    seam(h, -2.55 - .1 + .015, -.3, 6.75, r1, r2, (-1, 0), (1, 0), one_way=True)
    seam(h, -9.1 + .1 - .015, 1.9, 12.2, r3, r2, (1, 0), (-1, 0), bare=E3 - .1, one_way=True)
    seam(h, -10.03 - .06 + .015, 1.9, 6.98, r2, r3, (-1, 0), (1, 0), one_way=True)  # the middle roof's end over the back one
    # The back part's eaves run on over a terrace past the wall: a white post at its corner.
    h.box("vh_trim", -9.45, -9.3, 11.9, 12.05, gy(-9.4, 12.0) - .05, E3 - .2, SOFF)
    h.block("post", [(-9.45, 11.9), (-9.3, 11.9), (-9.3, 12.05), (-9.45, 12.05)], gy(-9.4, 12.0) - .05, E3 - .2)
    draw_roofs(h, roofs)  # noqa: F405
    cu, cd = sum(p[0] for p in chim) / 4, sum(p[1] for p in chim) / 4
    h.chimney(cu, cd, .56, .56, r3.height(cu, cd) - .5, Y(13.97), "vh_brick", pots=[], cap="#3e3a37")
    h.chimney(-1.4, 3.0, .6, .5, r1.height(-1.4, 2.75) - .5, E1 + k * 3.22 + .75, "vh_brick", pots=[], cap="#3e3a37")
    ye1, ye2, ye3 = E1 - k * .3 - .2, E2 - k * .3 - .2, E3 - k * .3 - .2
    h.gutter((-2.65, -.3, ye1), (10.37, -.3, ye1), (0, -1, 0), GR, down=[(-2.4, -.06, gy(-2.4, 0)), (9.95, -.06, gy(9.95, 0))])
    h.gutter((-10.03, -.3, ye2), (-2.66, -.3, ye2), (0, -1, 0), GR, down=[(-2.8, -.06, gy(-2.8, 0))])
    h.gutter((-22.55, 1.9, ye3), (-10.13, 1.9, ye3), (0, -1, 0), GR, down=[(-22.2, 2.14, gy(-22.2, 2.2))])
    h.export()


HOUSES = {"vh_stone_villa": stone_villa, "vh_white_hall": white_hall, "vh_white_long": white_long}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
