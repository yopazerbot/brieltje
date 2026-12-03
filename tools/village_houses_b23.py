"""Hand-made houses among the generated ones, package B23: past the football ground, a long house of brown-buff rustic
brick with two round-arched garage doors under a hipped end with solar panels; a long house of dark red-brown brick with
its steep gable to the street; and north of the church, a house of mottled rosy brick under a roof hipped at one end
and gabled at the other, solar panels on it.

  blender -b -P tools/village_houses_b23.py -- web/public/models [vh_arch_garages ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b22.py (copied, as each package does: a package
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
def extra_any(h, first):
    """One more block of the data the house stands in for, a flat slab (nb_roof) too, found by its first corner."""
    for p in VILLAGE["prisms"]:  # noqa: F405
        r = p["p"][0]
        if p["m"].startswith("nb_") and abs(r[0][0] - first[0]) < .02 and abs(r[0][1] - first[1]) < .02:
            if r not in h.replaces:
                h.replaces.append(r)
            return [h.local(q) for q in r]
    raise ValueError(f"{h.name}: no block starts at {first}; the data changed, review the house")


def seam(h, x, d0, d1, A, B, a_out, b_out, mesh="vh_brick"):
    """Where two roofs A and B meet over the plan line u = x (d0 to d1), the end of whichever stands higher: a wall
    from the lower roof up to the higher, facing a_out where A is the higher and b_out where B is."""
    n = 60
    hA, hB = [], []
    for i in range(n + 1):
        d = d0 + (d1 - d0) * i / n
        hA.append((d - d0, A.height(x, d) if A.covers(x, d, .02) else -99))
        hB.append((d - d0, B.height(x, d) if B.covers(x, d, .02) else -99))
    for top, low, out in ((hA, hB, a_out), (hB, hA, b_out)):
        T_ = [(s, y - .06) for s, y in top]
        L_ = [(s, (y if y > -90 else top[i][1]) - .2) for i, (s, y) in enumerate(low)]
        if any(t > l + .02 for (_, t), (_, l) in zip(T_, L_)):
            House.wall(h, (x, d0), (x, d1), T_, [], mesh=mesh, bottom=L_, out=out)


# ======================================================================================================================
# 84. x -244.8, z -999.8: past the football ground toward the farm, a long house of a storey and a half in brown-buff
# rustic brick under a roof of dark brown tiles with two roof windows, a round-arched door in a pale stone surround,
# white roller blinds over the windows; at its end two round-arched garage doors of wood under a lower hipped roof with
# solar panels.
def arch_garages():
    h = House("vh_arch_garages", [-247.13, -1003.08], ([-236.29, -1000.37], [-243.97, -993.47]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#9e7c61", "stretch": (1.2, 1), "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4f3b33", "normalScale": .35},
        **MATS})
    extra(h, [-236.31, -1000.39])  # the data's strip along the front, over the garages' forward part
    extra_any(h, [-236.299, -1000.602])  # and the flat slab on it
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(-3.3, -.5)
    fl = g0 + .15
    U0, U1, D = -11.24, 5.17, 9.28
    GU1, GD = -5.17, -1.33  # the garages' front stands forward of the house's
    E = Y(2.3)
    k = (Y(6.86) - E) / (D / 2)
    ov = .3
    SOFF = "#e9e6de"
    main = gable_d(-5.17, U1, 0, D, E, k, ov=ov, oe=(0, .25), under=SOFF, edge="#3f302a", board=.2)
    # The garages' roof: deeper than the house's by their forward front, hipped at the end, its eaves with the
    # house's and a little flatter, so its ridge runs on from the house's.
    kg = k * D / (D - GD)
    gar = Roof([(U0 - ov, GD - ov), (GU1 + .05, GD - ov), (GU1 + .05, D + ov), (U0 - ov, D + ov)],  # noqa: F405
               [eave((0, GD - ov), (0, 1), E - kg * ov, kg), eave((0, D + ov), (0, -1), E - kg * ov, kg),  # noqa: F405
                eave((U0 - ov, 0), (1, 0), E - kg * ov, kg)], under=SOFF, edge="#3f302a", board=.2)
    roofs = [main, gar]
    F_ = dict(frame="#4a352c", reveal=.16)
    STONE = "#c9c2b2"
    door = op(0, fl, 1.0, 2.3, kind="door", door="#7a4a2c", panels="plank", arch=True, sill=False, step=(g0, .3), **F_)
    ops = [at((-4.55, 0.0), fl + 1.15, .45, .7, **F_), placed((-3.3, 0.0), door),
           at((-.6, 0.0), fl + .85, 1.1, 1.25, cols=2, box=True, **F_), at((1.75, 0.0), fl + .85, 1.1, 1.25, cols=2, box=True, **F_),
           at((4.0, 0.0), fl + .85, 1.0, 1.25, cols=2, box=True, **F_)]
    for gu in (-9.6, -6.85):
        gg = gy(gu, GD - .3) + .02
        ops.append(at((gu, GD), gg, 2.3, fl + 2.3 - gg, kind="garage", door="#7e4f2f", arch=True, header=True, sill=False, **dict(F_, reveal=.2)))
    ops += [at((U1, 2.6), fl + .85, 1.0, 1.25, cols=2, **F_), at((U1, 6.6), fl + .85, 1.0, 1.25, cols=2, **F_), at((U1, 4.64), E + .6, .8, 1.1, cols=2, **F_),
            at((U0, 3.0), fl + .85, .9, 1.1, **F_),
            at((3.0, D), fl + .85, 1.4, 1.25, cols=2, **F_), at((-.4, D), fl, 1.0, 2.15, kind="door", door="#7a4a2c", panels="glazed", sill=False, **F_),
            at((-3.6, D), fl + .85, 1.4, 1.25, cols=2, **F_), at((-8.4, D), fl + .85, 1.0, 1.25, **F_)]
    walls = shell(h, roofs, [], ops, [(g0 + .3, "vh_brick", "#6e5a4b")])
    (W, N, T), s = spot(h.ring, walls, (-3.3, 0.0))
    # Its pale stone surround: jambs up to where the arch springs, a ring of stones round the arch.
    for s0, s1 in ((door.s - .65, door.s - .5), (door.s + .5, door.s + .65)):
        h.wbox(W, N, T, "vh_stone", s0, s1, fl, fl + 1.8, -.03, 0, STONE)
    seg_arch(h, W, N, T, door.s - .5, door.s + .5, fl + 1.8, .5, .15, "vh_stone", STONE, steps=8)  # noqa: F405
    # Where the two roofs meet: the house's gable end over the garages' roof and, at the front, the garages' roof end
    # over the house's eaves, 1.5 cm inside the verge of the one standing higher.
    seam(h, -5.155, -.3, D + .3, main, gar, (-1, 0), (1, 0))  # (the garages' roof reaches 5 cm past it, under the house's)
    draw_roofs(h, roofs)  # noqa: F405
    for u in (-1.0, 1.6):
        skylight(h, front_plane(E, k, ov), u, 2.6, .78, 1.0, frame="#3a3634")
    solar(h, eave((0, GD - ov), (0, 1), E - kg * ov, kg), -8.6, -5.6, -.9, 1.1, 3, 2, cell="#1b2029", rim="#2b2d30")
    h.chimney(3.3, D / 2 + .25, .55, .55, main.height(3.3, D / 2 + .55) - .3, main.height(3.3, D / 2) + .9, "vh_brick", pots=[])
    ye = E - k * ov - .2
    G = "#4a3a32"
    h.gutter((-5.12, -ov, ye), (U1 + .25, -ov, ye), (0, -1, 0), G, down=[(U1 - .1, -.06, gy(U1 - .1, 0))])
    h.gutter((U0 - ov, GD - ov, ye), (GU1, GD - ov, ye), (0, -1, 0), G, down=[(U0 + .1, GD - .06, gy(U0 + .1, GD))])
    h.gutter((U1 + .25, D + ov, ye), (-5.12, D + ov, ye), (0, 1, 0), G)
    h.gutter((-5.2, D + ov, E - kg * ov - .2), (U0 - ov, D + ov, E - kg * ov - .2), (0, 1, 0), G)
    h.export()


# ======================================================================================================================
# 85. x -297.7, z -946.7: by the bend past the football ground, a long house of dark red-brown brick, its steep gable to
# the street with windows on two floors, its door in the long side, a roof of dark grey tiles with roof windows and a
# chimney at the back.
def dark_gable():
    h = House("vh_dark_gable", [-300.21, -957.08], ([-295.48, -936.11], [-287.12, -945.89]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#6c423d", "normalScale": .7},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3e3d3f", "normalScale": .3},
        **MATS})
    extra(h, [-304.39, -943.73])  # the data's upper block over the back part
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, -.5)
    fl = g0 + .2
    U0, U1, D = -6.43, 6.43, 17.2
    # One roof from the gable to the back (the pictures show no step where the data has two lengths).
    E1 = Y(3.17)
    k1 = (Y(8.75) - E1) / U1
    SOFF = "#d9d6cf"
    main = gable_u(U0, U1, 0, D, E1, k1, ov=.25, oe=.3, under=SOFF, edge="#353436", board=.18)
    roofs = [main]
    F_ = dict(frame="#f2f1ec", reveal=.15)
    ops = [at((-3.6, 0.0), fl + .8, 1.0, 1.4, box=True, **F_), at((-.6, 0.0), fl + 1.0, .7, .7, **F_), at((1.0, 0.0), fl + 1.0, .7, .7, **F_),
           at((3.4, 0.0), fl + .3, .5, 1.9, **F_),
           at((-1.6, 0.0), E1 + .5, .85, 1.1, cols=2, **F_), at((1.6, 0.0), E1 + .5, .85, 1.1, cols=2, **F_),
           at((U0, 2.6), fl + .8, .9, 1.4, box=True, **F_), at((U0, 6.4), fl + .3, .45, 1.9, **F_),
           at((U0, 8.3), max(fl, gy(U0 - .4, 8.3) + .15), 1.0, 2.15, kind="door", door="#f2f1ec", panels="glazed", sill=False, step=(gy(U0 - .4, 8.3), .35), **F_),
           at((U0, 10.4), fl + .8, .9, 1.25, **F_), at((U0, 13.0), fl + .8, .9, 1.25, **F_), at((U0, 15.6), fl + .8, .9, 1.25, **F_),
           at((U1, 3.0), fl + .8, 1.2, 1.3, cols=2, **F_), at((U1, 7.5), fl + .8, 1.2, 1.3, cols=2, **F_), at((U1, 13.5), fl + .8, 1.2, 1.3, cols=2, **F_),
           at((-2.0, D), fl + .8, 1.4, 1.3, cols=2, **F_), at((-1.0, D - .01), E1 + .8, .8, 1.0, **F_)]
    shell(h, roofs, [], ops, [(g0 + .35, "vh_brick", "#5a3a35")])
    draw_roofs(h, roofs)  # noqa: F405
    pl = eave((U0 - .25, 0), (1, 0), E1 - k1 * .25, k1)  # noqa: F405  (the roof's side over the door)
    for d in (4.0, 9.0):
        skylight(h, pl, -3.0, d, .7, .95, frame="#2f2e30")
    h.chimney(-2.2, 15.6, .55, .7, main.height(-2.2, 15.6) - .4, Y(8.75) + .5, "vh_brick", pots=[], cap="#5b5550")
    G = "#8d8f90"
    ye1 = E1 - k1 * .25 - .18
    h.gutter((U0 - .25, -.3, ye1), (U0 - .25, D + .3, ye1), (-1, 0, 0), G, down=[(U0 - .06, 5.2, gy(U0, 5.2))])
    h.gutter((U1 + .25, -.3, ye1), (U1 + .25, D + .3, ye1), (1, 0, 0), G, down=[(U1 + .06, .25, gy(U1, .25))])
    h.export()


# ======================================================================================================================
# 86. x 356.4, z -582.1: on the lane north of the church, a house of mottled rosy brick over a dark plinth, its eaves low
# to the lane under a roof of dark grey tiles with solar panels, hipped at one end and gabled at the other with a window
# up in the gable, white windows, a tall chimney; a flat-roofed annex at the back.
def solar_gable():
    h = House("vh_solar_gable", [364.07, -581.63], ([350.85, -592.41], [363.54, -589.6]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c79d8b", "normalScale": .7},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3c3e42", "normalScale": .3},
        **MATS})
    Y = lambda y: y - h.ground0
    gy = h.ground
    g0 = gy(0, -.5)
    fl = g0 + .4
    U0, U1, DR, D = -6.5, 6.5, 5.47, 13.96
    E = Y(12.75)
    kf = (Y(15.95) - E) / DR
    kb = (Y(15.95) - E) / (D - DR)
    ov = .3
    SOFF = "#f1f0ec"
    # Its front and back slopes meet over the front part; the east end hipped, the west end a gable.
    main = Roof([(U0 - ov, -ov), (U1 + .25, -ov), (U1 + .25, D + ov), (U0 - ov, D + ov)],  # noqa: F405
                [eave((0, -ov), (0, 1), E - kf * ov, kf), eave((0, D + ov), (0, -1), E - kb * ov, kb),  # noqa: F405
                 eave((U0 - ov, 0), (1, 0), E - kf * ov, kf)], under=SOFF, edge=SOFF, board=.25)  # noqa: F405
    roofs = [main]
    YA = E - .25  # the annex's flat roof
    annex = [(-8.81, 13.8), (U0 + .02, 13.8), (U0 + .02, 7.7), (-8.74, 7.67)]
    F_ = dict(frame="#f4f4f1", reveal=.14)
    ops = [at((-4.9, 0.0), fl + .5, 1.3, 1.35, cols=2, **F_), at((-2.4, 0.0), fl + .35, 2.0, 1.5, cols=3, box=True, **F_),
           at((.9, 0.0), fl + .5, 1.6, 1.35, cols=2, **F_), at((4.1, 0.0), fl + .5, 1.3, 1.35, cols=2, **F_),
           at((U1, 1.7), fl + .5, 1.3, 1.35, cols=2, **F_), at((U1, 3.45), fl + 1.0, .2, .3, sill=False, **F_), at((U1, 3.8), fl + 1.0, .2, .3, sill=False, **F_),
           at((U1, 4.15), fl + 1.0, .2, .3, sill=False, **F_), at((U1, 5.2), E + .7, .9, 1.0, cols=2, **F_), at((U1, 7.4), fl + .5, .8, 1.2, **F_),
           at((U1, 10.6), gy(U1 + .4, 10.6) + .18, 1.0, 2.15, kind="door", door="#f4f4f1", panels="glazed", sill=False, step=(gy(U1 + .4, 10.6), .3), **F_),
           at((4.0, D), fl + .5, 1.6, 1.3, cols=2, **F_), at((-3.0, D), fl + .5, 1.2, 1.3, cols=2, **F_), at((-7.6, 13.8), fl + .5, 1.0, 1.2, **F_)]
    shell(h, roofs, [(annex, YA)], ops, [(g0 + .45, "vh_brick", "#4f5257")])
    # Over the annex's flat roof, the house's end wall up to its hipped eaves.
    inner(h, roofs, [], (U0, 7.72), (U0, 13.9), YA + .05, (-1, 0))
    h.poly("vh_stone", [(u, d, YA - .02) for u, d in annex], (0, 0, 1), "#3b3b3a")
    for a, b in zip(annex[:-1], annex[1:]):  # its coping on the three free edges: none under the house's eaves
        if abs(a[0] - (U0 + .02)) > .01 or abs(b[0] - (U0 + .02)) > .01:
            h.seg("vh_stone", a, b, .28, YA, YA + .07, "#d9d6cf")
    h.seg("vh_stone", annex[-1], annex[0], .28, YA, YA + .07, "#d9d6cf")
    draw_roofs(h, roofs)  # noqa: F405
    solar(h, eave((0, -ov), (0, 1), E - kf * ov, kf), -2.3, 2.9, .5, 3.9, 6, 2, cell="#1b2029", rim="#2b2d30")
    h.chimney(-1.3, DR - .5, .7, .6, main.height(-1.3, DR - .9) - .4, Y(15.95) + 1.3, "vh_brick", pots=[], cap="#6d6964")
    h.chimney(-4.4, DR + .4, .5, .45, main.height(-4.4, DR + .7) - .4, Y(15.95) + .2, "vh_brick", pots=[], cap="#6d6964")
    ye = E - kf * ov - .25
    h.gutter((U0 - ov, -ov, ye), (U1 + .25, -ov, ye), (0, -1, 0), "#7c7e80", down=[(U1 - .12, -.06, gy(U1 - .12, 0)), (-.5, -.06, gy(-.5, 0))])
    h.export()


HOUSES = {"vh_arch_garages": arch_garages, "vh_dark_gable": dark_gable, "vh_solar_gable": solar_gable}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
