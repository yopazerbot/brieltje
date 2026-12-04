"""Hand-made houses among the generated ones, package B25: on the street past the football ground, a white rendered
house of two storeys under a flat roof, its front to the street a plain white wall with a tall narrow recess beside the
house next door, a dark door at the foot of the recess and dark glass up to under the roof.

  blender -b -P tools/village_houses_b25.py -- web/public/models [vh_white_cube ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b24.py and _b21.py (copied, as each package does:
a package builds its houses when it runs). A house is named by its spot in the model's metres, never by an address. Its
kind, colours and main openings were compared with street-level pictures by eye; nothing was copied, traced or sampled
from them, and nothing personal is modelled (no number, name, text, sign, letterbox, vehicle or window dressing). None
is blurred in those pictures. The back and the side toward the garden are not in them: plain walls with a few windows.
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
def flat_roof(h, ring, y, coping="#a5a29b", top="#3a3a3a"):
    """A flat roof over a plan ring at height y: its top (vh_stone takes the snow) and a coping along every edge, each
    piece run on past both its corners by half its width, so no notch shows at an outside corner."""
    h.poly("vh_stone", [(u, d, y - .02) for u, d in ring], (0, 0, 1), top)
    w = .28
    for a, b in zip(ring, ring[1:] + ring[:1]):
        L = math.dist(a, b)  # noqa: F405
        if L > .02:
            t = ((b[0] - a[0]) / L * w / 2, (b[1] - a[1]) / L * w / 2)
            h.seg("vh_stone", (a[0] - t[0], a[1] - t[1]), (b[0] + t[0], b[1] + t[1]), w, y, y + .07, coping)


# ======================================================================================================================
# 91. x -109.6, z -1049.9: on the street past the football ground, a white rendered house of two storeys under a flat
# roof with a slim dark coping, standing half a metre proud of the white house next door; its front a plain white wall
# with a tall narrow recess on the side of the house next door: a dark door at its foot, a dark panel over it and dark
# glass up to under the roof; a dark plinth; its side to the drive plain white as far back as it is seen.
def white_cube():
    h = House("vh_white_cube", [-113.36, -1043.05], ([-117.18, -1048.49], [-113.36, -1043.05]), 0, {
        "vh_render": {"texture": "plaster", "tint": "#f2f1ec", "normalScale": .35},
        "vh_paving": {"texture": "pavers", "tint": "#85837d"},  # the street pavers' grey, as the veranda house's apron
        **MATS})
    Y = lambda y: y - h.ground0
    gy = h.ground
    ring = h.ring
    g0 = gy(0, .5)
    fl = g0 + .15
    YT = Y(4.305)
    F_ = dict(frame="#2f3134", reveal=.12)
    plinth = [(g0 + .14, "vh_stone", "#3c3d3f")]
    # The recess: from the ground (its lowest point under the recess) to 55 cm under the roof, 45 cm deep.
    SU, SW, SR = -3.324 + .9, .9, .45
    gs = min(gy(u, d) for u in (SU - SW / 2, SU + SW / 2) for d in (0.0, SR))
    slot = op(0, gs + .02, SW, YT - .55 - gs - .02, sill=False, **dict(F_, reveal=SR))
    ops = [placed((SU, 0.0), slot),
           # The side to the drive: plain as far back as the pictures show it; two windows near the back.
           at((3.0, 11.0), fl + .8, 1.1, 1.3, cols=2, **F_), at((3.0, 11.0), fl + 3.2, 1.1, 1.2, cols=2, **F_),
           # The back, to the garden: a wide glazed door, a wide window over it.
           at((-.3, 14.78), fl, 2.6, 2.2, cols=3, sill=False, **F_), at((-.3, 14.78), fl + 3.1, 2.4, 1.3, cols=2, **F_)]
    walls = shell(h, [], [(ring, YT)], ops, plinth, mesh="vh_render")
    # In the recess: a dark door at its foot, a dark panel at the upper floor's height, the glass above.
    (W, N, T), s = spot(ring, walls, (SU, 0.0))
    fw, fr = .065, "#2f3134"
    s0, s1 = s - SW / 2 + fw, s + SW / 2 - fw
    top = gs + 2.25
    h.wbox(W, N, T, "vh_trim", s0, s1, slot.y + fw, top, SR - .06, SR - .02, "#3a3c3f")  # the leaf, 4 cm
    h.wbox(W, N, T, "vh_metal_small", s1 - .1, s1 - .06, gs + 1.0, gs + 1.2, SR - .1, SR - .06, "#9a9a96")
    h.wbox(W, N, T, "vh_frames_small", s0, s1, top, top + .06, SR - .07, SR - .01, fr)
    h.wbox(W, N, T, "vh_frames_small", s0, s1, top + .06, fl + 3.15, SR - .05, SR - .01, "#2b2d30")  # the panel
    h.wbox(W, N, T, "vh_frames_small", s0, s1, fl + 3.15, fl + 3.21, SR - .07, SR - .01, fr)
    flat_roof(h, ring, YT, "#3b3c3e", "#3a3a3a")
    # The data draws a low fence 40 cm before the front, across the recess's door; the pictures show the drive's pavers
    # there and no fence: its posts and wire go (main.ts clearFences, as the cemetery's `fencesGone`).
    gone = [h.world(u, d) for u, d in ((-3.5, -.8), (2.1, -.8), (2.1, -.1), (-3.5, -.1))]
    # In its place the drive's grey pavers, across the front from the wall (and the recess's door) to the pavement.
    h.pave([(-3.32, -3.0), (3.32, -3.0), (3.32, 0.0), (-3.32, 0.0)])
    h.export({"fencesGone": [[[round(p.x, 3), round(p.y, 3)] for p in gone]]})


HOUSES = {"vh_white_cube": white_cube}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
