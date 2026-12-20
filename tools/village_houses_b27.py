"""Hand-made houses among the generated ones, package B27, one house: on Molenhoek's far stretch, across the road from
home 6 (tools/molenhoek_home.py), a house of pale buff brick under one steep roof of brown clay tiles; a tall front
gable over the front door with an arched window in it, between two brick pilasters; the garage under the same roof, a
metre below the rooms; a raised terrace before the rooms with a wide flight of steps down to the drive.

  blender -b -P tools/village_houses_b27.py -- web/public/models [vh_arched_bay]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b26.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address.

It stands where the street model of Molenhoek's far stretch (data/molenhoek_end2.json, tools/molenhoek.py) drew a
house of its own: the root's `street` names that model, and the page cuts that house's triangles and blocks out of it
(main.ts); the model's own `blocks` stop a player. Its front, its levels and its openings were measured on one reference
image from across the road (a private source file, not in the repository) against the plan of the open data; its sides
and its back were not seen and are ours: openings of their kind, not a portrait. Nothing personal is modelled (no
number, name, letterbox, charger, vehicle or plate).
"""
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_kit import *  # noqa: E402,F403  (Snapped, Opening, Roof, the details, the materials, ONLY)


# ======================================================================================================================
# Helpers copied from tools/village_houses_b26.py.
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
    """top_over, a roof counted over a wall line that crosses its edge by up to 6 cm (see tools/village_houses_b26.py)."""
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
    pts = top_over([], a, b, also=list(also) + near)  # noqa: F405
    good = [(s, y) for s, y in pts if y > -90]
    if not good:
        raise ValueError(f"wall_top: no roof or flat roof over the wall {tuple(a)} to {tuple(b)}")
    if len(good) < len(pts):
        pts = [(s, y) if y > -90 else (s, min(good, key=lambda q: abs(q[0] - s))[1]) for s, y in pts]
    return pts


def shell(h, roofs, flats, ops, bands, mesh="vh_brick", ring=None, skip=(), bottoms=()):
    """The outer walls along a whole ring, each up to the highest roof over it (pitched or flat), with the openings
    `ops` (from `at`) on the edges nearest their points."""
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
        if math.dist(h.snap(a), h.snap(b)) < 1e-3 or i in gone:  # noqa: F405
            continue
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()  # noqa: F405
        n = Vector((t.y, -t.x))  # noqa: F405
        mid = Vector(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))  # noqa: F405
        if inside(ring, tuple(mid + n * .05)):  # noqa: F405
            n = -n
        W, N, T = h.wall(a, b, wall_top(roofs, a, b, also=also), per[i], mesh=mesh, bands=bands, bottom=low.get(i), out=tuple(n))
        dress(h, W, N, T, per[i])
        walls[i] = (W, N, T)
    return walls


def spot(ring, walls, p):
    """The wall (W, N, T) of the ring's edge nearest the plan point p, and how far along it p lies."""
    i, s, _ = nearest_edge(ring, p)
    return walls[i], s


def header(h, W, N, T, s, w, y, color, tall=.22):
    """A course of bricks on end over an opening, a shade apart from the wall."""
    h.wbox(W, N, T, "vh_brick", s - w / 2 - .06, s + w / 2 + .06, y + .02, y + .02 + tall, -.015, 0, color)


from village_houses_kit import at as at_plane  # noqa: E402  (the height of a roof plane; `at` here places openings)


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


def flat_roof(h, ring, y, coping="#a5a29b", top="#3a3a3a"):
    """A flat roof over a plan ring at height y: its top (vh_stone takes the snow) and a coping along every edge."""
    h.poly("vh_stone", [(u, d, y - .02) for u, d in ring], (0, 0, 1), top)
    w = .28
    for a, b in zip(ring, ring[1:] + ring[:1]):
        L = math.dist(a, b)  # noqa: F405
        if L > .02:
            t = ((b[0] - a[0]) / L * w / 2, (b[1] - a[1]) / L * w / 2)
            h.seg("vh_stone", (a[0] - t[0], a[1] - t[1]), (b[0] + t[0], b[1] + t[1]), w, y, y + .07, coping)


def toothed(h, W, N, T, s0, s1, y, color, step=.24):
    """A course of bricks set out under the eaves, every other one standing proud, with a plain course over it."""
    h.wbox(W, N, T, "vh_brick", s0, s1, y - .07, y, -.05, 0, color)
    s = s0 + .04
    while s < s1 - .12:
        h.wbox(W, N, T, "vh_brick", s, s + .11, y - .14, y - .07, -.05, 0, color)
        s += step


MATS = {"vh_trim": TRIM, "vh_stone": STONE, "vh_glass": GLASS, "vh_frames_small": SMALL, "vh_metal_small": METAL}  # noqa: F405


# ======================================================================================================================
# Helpers of this package.
def leaf(h, W, N, T, s0, s1, y0, y1, color, depth, ribs=None, rib_color=None):
    """A door's or a garage door's leaf in its hole, `depth` into the wall; a garage door's sections as thin ribs."""
    h.wbox(W, N, T, "vh_trim", s0, s1, y0, y1, depth - .045, depth, color)
    if ribs:
        y = y0 + ribs
        while y < y1 - .08:
            h.wbox(W, N, T, "vh_frames_small", s0 + .03, s1 - .03, y - .014, y + .014, depth - .052, depth - .045, rib_color)
            y += ribs


def arch_bars(h, W, N, T, o, color):
    """The arched window's fanlight: a half ring of glazing bar inside its arch and bars fanning out from it."""
    R = o.w / 2
    cy = o.y + o.h - R
    d = o.reveal - .045
    r0 = R * .45
    k = 10
    for i in range(k):
        a0, a1 = math.pi * i / k, math.pi * (i + 1) / k  # noqa: F405
        for r in (r0 - .018, ):
            p0 = (o.s + r * math.cos(a0), cy + r * math.sin(a0))  # noqa: F405
            p1 = (o.s + r * math.cos(a1), cy + r * math.sin(a1))  # noqa: F405
            q0 = (o.s + (r + .036) * math.cos(a0), cy + (r + .036) * math.sin(a0))  # noqa: F405
            q1 = (o.s + (r + .036) * math.cos(a1), cy + (r + .036) * math.sin(a1))  # noqa: F405
            h.poly("vh_frames_small", [W(*p0, d), W(*p1, d), W(*q1, d), W(*q0, d)], N, color)
    for a in (math.pi / 4, 3 * math.pi / 4):  # noqa: F405
        c, s_ = math.cos(a), math.sin(a)  # noqa: F405
        n = (-s_ * .018, c * .018)
        p0 = (o.s + r0 * c, cy + r0 * s_)
        p1 = (o.s + (R - .05) * c, cy + (R - .05) * s_)
        h.poly("vh_frames_small", [W(p0[0] - n[0], p0[1] - n[1], d), W(p1[0] - n[0], p1[1] - n[1], d), W(p1[0] + n[0], p1[1] + n[1], d), W(p0[0] + n[0], p0[1] + n[1], d)], N, color)


def lumpy(h, mesh, u, d, y, radii, seed, color=None, rings=5, steps=10):
    """A blob whose radius swells and dips with the direction (a shrub's clumps), the same at every shared corner."""
    def at(i, j):
        a, b = i * math.tau / steps, j * math.pi / rings  # noqa: F405
        k = 1 + .16 * math.sin(3 * a + seed) * math.sin(2 * b + .7 * seed) + .09 * math.sin(5 * a + 2 * b + 1.3 * seed)  # noqa: F405
        return (u + radii[0] * k * math.cos(a) * math.sin(b), d + radii[1] * k * math.sin(a) * math.sin(b), y + radii[2] * k * math.cos(b))  # noqa: F405
    for j in range(rings):
        for i in range(steps):
            pts = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
            a, b = (i + .5) * math.tau / steps, (j + .5) * math.pi / rings  # noqa: F405
            h.poly(mesh, pts, (math.cos(a) * math.sin(b), math.sin(a) * math.sin(b), math.cos(b)), color)  # noqa: F405


def tuft(h, u, d, y, tall, seed, color="#a38c62"):
    """A tuft of ornamental grass gone straw-coloured: thin blades fanning out from one foot."""
    rng = random.Random(seed)  # noqa: F405
    for _ in range(16):
        a = rng.uniform(0, math.tau)  # noqa: F405
        r = rng.uniform(.05, .28)
        top = (u + r * math.cos(a), d + r * math.sin(a), y + tall * rng.uniform(.75, 1.05))  # noqa: F405
        h.rod("vh_frames_small", (u + .03 * math.cos(a), d + .03 * math.sin(a), y), top, .012, 3, color)  # noqa: F405


# ======================================================================================================================
# 96. x 1282.9, z -458.2: on Molenhoek's far stretch, across the road from home 6: a house of pale buff brick under one
# steep roof of brown clay tiles, gabled at both ends. Its tall front gable stands forward of the rooms, between two brick
# pilasters, the dark green front door under an arched window; the garage at the left under the same roof, a metre below
# the rooms, its green sectional door under a toothed course; at the right the rooms set back, two tall windows in white
# frames onto a raised terrace with a wide flight of steps; the door on a landing behind a low wall, a clipped box hedge
# before it and three steps down to the terrace; a stepped path up beside the garage to the garden behind.
class Seamed(Roof):  # noqa: F405
    """A Roof that runs on in another over the line u = `seam` (the same planes): no board along that line."""

    def __init__(self, *a, seam=None, **kw):
        super().__init__(*a, **kw)
        self.seam = seam

    def on_edge(self, p, q):
        if self.seam is not None and abs(p[0] - self.seam) < 1e-4 and abs(q[0] - self.seam) < 1e-4:
            return False
        return super().on_edge(p, q)


def arched_bay():
    BRICK = "#d6c7a4"  # pale buff brick with grey in it
    h = House("vh_arched_bay", [1280.7, -462.43], ([1275.13, -453.19], [1281.1, -452.76]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": BRICK, "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#86563f", "normalScale": .6},
        "vh_paving": {"texture": "pavers", "tint": "#a6a59f"},
        "vh_hedge": {"texture": "hedge", "tint": "#6f8f52"},
        "vh_shrub_small": {"texture": "hedge", "tint": "#7b5446"},
        **MATS})
    gy = h.ground
    DARK = "#34373a"  # fascias, gutters and downpipes, the arched window's frame, lanterns
    WHITE = "#efeee9"  # the windows' frames and glazing bars
    GREEN = "#42605c"  # the garage door
    DOOR = "#3d534f"  # the front door
    VERGE = "#7b3d2d"  # the front gable's verges: dark red tiles on edge
    COPING = "#5d5f62"  # bluestone copings and thresholds
    BAND = "#c9b993"  # courses of bricks on end, a shade darker than the wall
    GF = .03  # the garage's floor, on the drive at its door
    F = 1.05  # the rooms' floor: a metre over the drive
    ov = .3
    R = h.ring
    # The plan (the house's frame: u along the front from the garage to the rooms, d into the house).
    UL, UB0, UB1, UR = -3.01, 3.16, 6.82, 11.82  # the garage's gable, the bay's sides, the rooms' gable
    DB, DR_, DBK = .4, 1.4, 9.6  # the bay's front, the rooms' front, the back of the roofed body
    BM = (UB0 + UB1) / 2
    # The main roof: one plane over the front, its eaves 3 m over the drive before the garage, rising .93 per metre (43
    # degrees) to a ridge 8.6 m up along the house; a back a little steeper down to eaves 4 m up. The rooms' eaves, set
    # back a metre and a half, lie on the same plane, higher (4.3 m).
    EG, K, RIDGE = 3.0, .93, 8.6
    RD = -ov + (RIDGE - EG) / K
    EB = 4.0
    KB = (RIDGE - EB) / (DBK + ov - RD)
    front_pl = eave((0, -ov), (0, 1), EG, K)  # noqa: F405
    back_pl = eave((0, DBK + ov), (0, -1), EB, KB)  # noqa: F405
    EDGE, UNDER = "#3a3c3f", "#d9d5cb"
    vg = .22  # the verges beyond the gables
    R_g = Seamed([(UL - vg, -ov), (UB0, -ov), (UB0, DBK + ov), (UL - vg, DBK + ov)], [front_pl, back_pl], under=UNDER, edge=EDGE, board=.2, seam=UB0)
    R_r = Seamed([(UB0, DR_ - ov), (UR + vg, DR_ - ov), (UR + vg, DBK + ov), (UB0, DBK + ov)], [front_pl, back_pl], under=UNDER, edge=EDGE, board=.2, seam=UB0)
    # The front gable: its ridge runs back from the bay's front into the main roof, 7.5 m up; its verges in dark red tiles
    # end on short eaves 5.5 m up, a little wider than the bay.
    APEX, KC, cv = 7.5, 1.0, .15
    EK = APEX - KC * (BM - UB0 + cv)
    left_pl = eave((UB0 - cv, 0), (1, 0), EK, KC)  # noqa: F405
    right_pl = eave((UB1 + cv, 0), (-1, 0), EK, KC)  # noqa: F405
    d_meet = -ov + (APEX - EG) / K  # where its ridge runs into the main roof
    cross = Roof([(UB0 - cv, DB - .2), (UB1 + cv, DB - .2), (UB1 + cv, d_meet), (UB0 - cv, d_meet)], [left_pl, right_pl], under=UNDER, edge=VERGE, board=.16)  # noqa: F405
    roofs = [R_g, R_r, cross]
    # The back: a flat-roofed part behind the roofed body, under the main roof's back eaves.
    FLAT = F + 2.62
    back_ring = [(1.9, DBK), (11.815, DBK), (11.81, 11.69), (8.2, 11.76), (8.19, 13.11), (1.89, 13.06)]

    FR = dict(frame=WHITE, reveal=.14)
    ops = [
        # The front: the garage door, the rooms' two tall windows (the bay's door and window below, on its own wall).
        at((.1, 0), GF, 4.73, 2.15, kind="hole", reveal=.16, sill=False),
        at((8.25, DR_), F + .15, 1.12, 1.95, mun=(4, 3), sill=False, **FR),
        at((10.0, DR_), F + .15, 1.12, 1.95, mun=(4, 3), sill=False, **FR),
        # The garage's gable: a window for the loft and a small one low down (ours).
        at((UL, 4.8), 4.6, .8, 1.0, mun=(2, 2), **FR), at((UL, 6.8), 1.3, .8, .9, mun=(2, 2), **FR),
        # The rooms' gable: two windows, one more in the loft (ours).
        at((UR, 3.6), F + .85, 1.2, 1.35, mun=(3, 2), **FR), at((UR, 7.6), F + .85, 1.2, 1.35, mun=(3, 2), **FR),
        at((UR, 4.8), F + 3.35, .9, 1.1, mun=(2, 2), **FR), at((UR, 10.7), F + .85, .9, 1.35, mun=(3, 2), **FR),
        # The back (ours): a window in the garage, the back part's windows and its glazed doors to the garden.
        at((-.6, DBK), 1.4, 1.0, 1.0, mun=(2, 2), **FR),
        at((10.0, 11.72), F + .85, 1.2, 1.35, mun=(3, 2), **FR),
        at((5.0, 13.08), F + .03, 3.2, 2.2, cols=3, sill=False, **FR),
        at((1.89, 11.3), F + .85, 1.0, 1.35, mun=(3, 2), **FR),
    ]
    bay_edges = [(UB0, .2), (BM, DB), (UB1, .9)]
    walls = shell(h, [R_g, R_r], [(back_ring, FLAT)], ops, [], skip=bay_edges)
    # The bay, up to its own gable: its front with the door and the arched window, its sides on into the main roof.
    door = op(0, F, .98, 2.39, kind="hole", reveal=.2, sill=False)
    window = op(0, 4.15, .94, 1.75, arch=True, header=True, frame=DARK, reveal=.16, sill=False)
    a5, a6 = R[5], R[6]
    sb = math.dist(a5, a6) / 2  # noqa: F405
    door.s = window.s = sb
    Wb, Nb, Tb = h.wall(a5, a6, top_over([cross], a5, a6), [door, window], out=(0, -1))  # noqa: F405
    d_side = -ov + (EK + KC * cv - EG) / K + .08  # where the main roof reaches the bay's walls' top
    under_cross = [lambda u, d: cross.height(u, d)]  # its sides stand under it where it overhangs them too
    for a, b, out in ((R[4], R[5], (-1, 0)), (R[6], R[7], (1, 0))):
        h.wall(a, b, top_over([], a, b, also=under_cross), (), out=out)  # noqa: F405
        c = (b[0], d_side)
        h.wall(b, c, top_over([], b, c, also=under_cross), (), bottom=[(0, at_plane(front_pl, *b) - .1), (math.dist(b, c), at_plane(front_pl, *c) - .1)], out=out)  # noqa: F405
    # The body's back wall over the flat-roofed part, up to the main roof's eaves.
    h.wall((11.815, DBK), (1.9, DBK), wall_top([R_g, R_r], (11.815, DBK), (1.9, DBK)), (), bottom=FLAT, out=(0, 1))
    draw_roofs(h, [R_g, R_r])  # noqa: F405
    draw_roofs(h, [cross])  # noqa: F405  (on its own: the main roof runs on under it, in the bay)
    flat_roof(h, back_ring, FLAT, coping="#8d8a84", top="#3c3d3f")

    # --- the front, dressed ---------------------------------------------------------------------------------------
    (Wg, Ng, Tg), sg = spot(R, walls, (.1, 0))
    leaf(h, Wg, Ng, Tg, sg - 4.73 / 2, sg + 4.73 / 2, GF, GF + 2.15, GREEN, .16, ribs=.43, rib_color="#445c58")
    header(h, Wg, Ng, Tg, sg, 4.73, GF + 2.15, BAND)
    toothed(h, Wg, Ng, Tg, .03, math.dist(R[2], R[3]) - .03, 2.72, BAND)  # noqa: F405
    # The bay: two pilasters with caps, the door's leaf, panels and glazed light, the arched window's bars, lanterns.
    for c in (sb - 1.15, sb + 1.15):
        h.wbox(Wb, Nb, Tb, "vh_brick", c - .25, c + .25, h.foot, 4.95, -.2, 0, "#cbbd9a")
        h.wbox(Wb, Nb, Tb, "vh_brick", c - .3, c + .3, 4.95, 5.07, -.25, 0, BAND)
        h.wbox(Wb, Nb, Tb, "vh_stone", c - .31, c + .31, 5.07, 5.12, -.26, 0, COPING)
    dl, dr_ = sb - .49, sb + .49
    leaf(h, Wb, Nb, Tb, dl, dr_, F, F + 2.1, DOOR, .2)
    for y0, y1 in ((F + .16, F + .95), (F + 1.13, F + 1.94)):  # its panels, a little proud
        h.wbox(Wb, Nb, Tb, "vh_trim", dl + .14, dr_ - .14, y0, y1, .2 - .065, .2 - .045, "#435a56")
    h.wbox(Wb, Nb, Tb, "vh_metal_small", dr_ - .16, dr_ - .1, F + 1.0, F + 1.06, .2 - .1, .2 - .045, "#b9b6ad")
    h.wbox(Wb, Nb, Tb, "vh_trim", dl, dr_, F + 2.1, F + 2.16, .2 - .06, .2, DOOR)  # the transom bar
    h.poly("vh_glass", [Wb(dl, F + 2.16, .18), Wb(dr_, F + 2.16, .18), Wb(dr_, F + 2.39, .18), Wb(dl, F + 2.39, .18)], Nb)
    for x in (sb - .16, sb + .16):
        h.wbox(Wb, Nb, Tb, "vh_frames_small", x - .015, x + .015, F + 2.16, F + 2.39, .2 - .05, .2 - .03, WHITE)
    h.wbox(Wb, Nb, Tb, "vh_stone", dl - .05, dr_ + .05, F - .04, F + .02, -.05, .2, COPING)  # the threshold
    header(h, Wb, Nb, Tb, sb, .98, F + 2.39, BAND)
    muntins(h, Wb, Nb, Tb, window, 3, 2, WHITE)  # noqa: F405
    arch_bars(h, Wb, Nb, Tb, window, WHITE)
    h.wbox(Wb, Nb, Tb, "vh_stone", sb - .55, sb + .55, 4.09, 4.15, -.06, .16, COPING)  # its sill
    for s in (sb - .7, sb + .7):
        h.wbox(Wb, Nb, Tb, "vh_metal_small", s - .03, s + .03, F + 1.72, F + 1.8, -.12, 0, DARK)
        h.wbox(Wb, Nb, Tb, "vh_metal_small", s - .08, s + .08, F + 1.6, F + 1.98, -.2, -.1, DARK)
        h.wbox(Wb, Nb, Tb, "vh_frames_small", s - .06, s + .06, F + 1.64, F + 1.92, -.19, -.11, "#e8dfc4")
    # The rooms' windows: a course on end over each.
    for u in (8.25, 10.0):
        (W, N, T), s = spot(R, walls, (u, DR_))
        header(h, W, N, T, s, 1.12, F + 2.1, BAND)

    # --- roofs' fittings ------------------------------------------------------------------------------------------
    yg = EG - .2
    h.gutter((UL - vg, -ov, yg), (UB0 - cv - .02, -ov, yg), (0, -1, 0), DARK, down=[(UL + .1, -.07, gy(UL + .1, 0)), (2.93, -.07, gy(2.93, 0))])
    yr = at_plane(front_pl, 0, DR_ - ov) - .2
    h.gutter((UB1 + cv + .02, DR_ - ov, yr), (UR + vg, DR_ - ov, yr), (0, -1, 0), DARK, down=[(UB1 + .1, DR_ - .07, gy(UB1 + .1, DR_)), (UR - .1, DR_ - .07, gy(UR - .1, DR_))])
    yb = EB - .2
    h.gutter((UL - vg, DBK + ov, yb), (UR + vg, DBK + ov, yb), (0, 1, 0), DARK, down=[(UL + .1, DBK + .07, gy(UL + .1, DBK)), (UR + .07, DBK + .25, gy(UR + .07, DBK + .25))])
    h.rod("vh_metal_small", (.6, RD, RIDGE - .3), (.6, RD, RIDGE + .45), .08, 8, "#cfcfca")  # a flue on the ridge
    for u, d in ((-1.7, 3.3), (.9, 3.6), (2.3, 2.9), (8.2, 3.5), (10.4, 3.0)):  # vent tiles in the front slope
        y = lambda a, b: at_plane(front_pl, a, b) + .03
        h.poly("vh_trim", [(u - .1, d - .1, y(u - .1, d - .1)), (u + .1, d - .1, y(u + .1, d - .1)), (u + .1, d + .1, y(u + .1, d + .1)), (u - .1, d + .1, y(u - .1, d + .1))], (0, -K, 1), "#2b2b2b")
    for u in (-.8, 8.6):
        skylight(h, back_pl, u, 7.4, .78, 1.18, frame=DARK)

    # --- before the house -----------------------------------------------------------------------------------------
    # The street's back edge runs askew to the front (6 m before the garage, 8.8 m before the rooms' gable).
    street = lambda u: -5.88 - .245 * u
    # The landing at the door, behind a low wall with a coping over the drive; three steps down from it to the terrace
    # before the bay and the rooms, its edges coped, and a wide flight of five steps from the terrace down to the drive; a
    # clipped box hedge before the landing's wall, on the drive.
    LAND = F - .02
    TER = LAND - .42
    stone = "#c5bba3"  # the terrace's and the landing's pale slabs
    low = lambda ring: min(gy(u, d) for u, d in ring) - .2
    LF, LL, SR = -1.5, 3.3, 7.6  # the landing's front and its left side; the right end of the landing and its steps
    UPS = 5.45  # where the steps down from the landing begin
    upper = [(LL, LF), (SR, LF), (SR, R[7][1]), R[7], R[6], R[5], R[4], (LL, R[4][1])]
    TF = -2.85  # the terrace's front
    terrace = [(UPS, TF), (11.6, TF), (11.6, DR_), (SR, DR_), (SR, LF - .6), (UPS, LF - .6)]
    h.prism("vh_brick", terrace, low(terrace), TER - .04)
    h.poly("vh_stone", [(u, d, TER) for u, d in terrace], (0, 0, 1), stone)
    h.block("nb", terrace, low(terrace), TER)
    h.prism("vh_brick", upper, low(upper), LAND - .04)
    h.poly("vh_stone", [(u, d, LAND) for u, d in upper], (0, 0, 1), stone)
    h.block("nb", upper, low(upper), LAND)
    for k in (1, 2):  # the steps down from the landing, 30 cm deep
        ring = [(UPS, LF - .3 * k), (SR, LF - .3 * k), (SR, LF - .3 * (k - 1)), (UPS, LF - .3 * (k - 1))]
        top = LAND - .14 * k
        h.prism("vh_brick", ring, low(ring), top - .05)
        h.box("vh_stone", UPS, SR, LF - .3 * k - .02, LF - .3 * (k - 1), top - .05, top, COPING)
        h.block("nb", ring, low(ring), top)
    # The landing's wall over the drive, its coping a hand above the landing.
    for a, b in (((LL, R[4][1]), (LL, LF)), ((LL, LF), (UPS, LF))):
        h.seg("vh_brick", a, b, .22, low([a, b]), LAND + .06, BRICK)
        h.seg("vh_stone", a, b, .3, LAND + .06, LAND + .12, COPING)
        h.seg_block("nb", a, b, .22, low([a, b]), LAND + .12)
    # The wide flight: from the terrace's front down to the drive, treads of 32 cm.
    S0, S1 = 6.8, 10.4
    g_front = max(gy(u, TF - 1.6) for u in (S0, S1))
    n = max(2, round((TER - g_front) / .15))
    for k in range(n - 1):
        d1 = TF - k * .32
        top = TER - (k + 1) * (TER - g_front) / n
        ring = [(S0, d1 - .32), (S1, d1 - .32), (S1, d1), (S0, d1)]
        h.box("vh_brick", S0, S1, d1 - .32, d1, low(ring), top - .05)
        h.box("vh_stone", S0 - .02, S1 + .02, d1 - .34, d1, top - .05, top, COPING)
        h.block("nb", ring, low(ring), top)
    # The terrace's edges either side of the flight and at its ends: copings a little over its slabs.
    for a, b in (((UPS, TF), (S0, TF)), ((S1, TF), (11.6, TF)), ((11.6, TF), (11.6, DR_ - .02)), ((UPS, TF), (UPS, LF - .6))):
        h.seg("vh_stone", a, b, .3, TER - .04, TER + .08, COPING)
        h.seg_block("nb", a, b, .3, low([a, b]), TER + .08)
    hb = gy(4.4, -1.85)  # the box hedge before the landing's wall
    h.box("vh_hedge", LL + .1, UPS - .05, -2.15, -1.62, hb - .05, hb + .66)
    h.box("vh_hedge", LL + .14, UPS - .09, -2.11, -1.66, hb + .66, hb + .72)
    h.block("nb", [(LL + .1, -2.15), (UPS - .05, -2.15), (UPS - .05, -1.62), (LL + .1, -1.62)], hb - .1, hb + .72)
    # On the landing an urn with a small shrub by the first window; on the terrace a dark planter, two tufts of grass and
    # a hydrangea gone brown for the winter, before the second window.
    h.box("vh_stone", 7.1, 7.48, .7, 1.08, LAND, LAND + .55, "#b59e74")
    lumpy(h, "vh_hedge", 7.29, .89, LAND + .8, (.3, .3, .26), 1)
    h.box("vh_frames_small", 8.95, 9.7, -1.0, -.4, TER, TER + .45, "#262729")
    tuft(h, 6.05, -2.45, TER, .55, 3)
    tuft(h, 8.05, -1.25, TER, .5, 4)
    rng = random.Random("hydrangea")  # noqa: F405  (its dry flower heads in many small clumps, highest in its middle)
    for i in range(26):
        a, f = rng.uniform(0, math.tau), math.sqrt(rng.random())  # noqa: F405
        u, d = 10.45 + 1.0 * f * math.cos(a), .15 + .95 * f * math.sin(a)  # noqa: F405
        r = rng.uniform(.2, .3)
        y = TER + .25 + (1 - f * f) * .75 + rng.uniform(-.08, .08)
        lumpy(h, "vh_shrub_small", u, d, y, (r, r * .95, r * .8), i + 2, rings=4, steps=7)
    # The path up beside the garage: five steps between the garage and the hedge, then level to the garden behind.
    PL0, PL1 = -4.05, UL - .06
    gs = gy((PL0 + PL1) / 2, 0)
    PTOP, NS = .82, 5
    for k in range(1, NS + 1):
        ring = [(PL0, .3 * (k - 1)), (PL1, .3 * (k - 1)), (PL1, .3 * k), (PL0, .3 * k)]
        top = gs + (PTOP - gs) * k / NS
        h.prism("vh_brick", ring, low(ring), top - .05)
        h.box("vh_stone", PL0, PL1, .3 * (k - 1) - .02, .3 * k, top - .05, top, COPING)
        h.block("nb", ring, low(ring), top)
    P_END = 9.3
    walk = [(PL0, .3 * NS), (PL1, .3 * NS), (PL1, P_END), (PL0, P_END)]
    h.prism("vh_brick", walk, low(walk), PTOP - .04)
    h.poly("vh_paving", [(u, d, PTOP) for u, d in walk], (0, 0, 1))
    h.block("nb", walk, low(walk), PTOP)
    g_end = gy((PL0 + PL1) / 2, P_END + .5)
    if PTOP - g_end > .12:  # a step down into the garden
        ring = [(PL0, P_END), (PL1, P_END), (PL1, P_END + .3), (PL0, P_END + .3)]
        top = (PTOP + g_end) / 2
        h.prism("vh_brick", ring, low(ring), top - .05)
        h.box("vh_stone", PL0, PL1, P_END, P_END + .32, top - .05, top, COPING)
        h.block("nb", ring, low(ring), top)
    # The drive: grey pavers from the street to the garage, the landing's wall and the terrace.
    drives = [[(-3.75, street(-3.75)), (LL, street(LL)), (LL, 0), (PL1, 0), (PL1, -.05), (-3.75, -.05)],
              [(LL, street(LL)), (UPS, street(UPS)), (UPS, -2.15), (LL, -2.15)],
              [(UPS, street(UPS)), (11.6, street(11.6)), (11.6, TF), (UPS, TF)]]
    for ring in drives:
        h.pave(ring)
    print(f"{h.name}: ground at the garage door {gy(.1, -.3):.2f}, at the bay {gy(BM, -1.0):.2f}, before the flight {g_front:.2f}, "
          f"at the rooms' gable {gy(UR, 1.4):.2f}, at the street {gy(0, street(0)):.2f} .. {gy(11.6, street(11.6)):.2f}; foot {h.foot:.2f}; {n} treads")
    world = lambda ring: [[round(p.x, 3), round(p.y, 3)] for p in (h.world(u, d) for u, d in ring)]
    h.export({
        "streetModel": "molenhoek_end2",
        "coversGone": [world(r) for r in drives] + [world(terrace), world(upper), world(walk)],
        "clear": [world([(-3.75, street(-3.75)), (11.6, street(11.6)), (11.6, DR_), (-3.75, DR_)])],
        "boxesGone": [world([(-3.75, street(-3.75) - 1.2), (11.6, street(11.6) - 1.2), (11.6, DR_), (-3.75, DR_)])],
    })


HOUSES = {"vh_arched_bay": arched_bay}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
