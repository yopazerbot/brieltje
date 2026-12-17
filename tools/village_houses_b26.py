"""Hand-made houses among the generated ones, package B26, four houses: at the arrival spot of the street by the far
west end, a brown brick house on the pavement with a wing and long sheds behind; near it a flat-roofed house of buff
brick with a timber-clad entry; and two neighbours on the road out to the east, a brown brick house whose roof runs down
over a gallery on posts, and a buff house with a long roof to its back.

  blender -b -P tools/village_houses_b26.py -- web/public/models [vh_gallery_house ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b25.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address.

No street-level pictures were looked at for this package. The plans, the heights and the roofs are the open data's; the
bricks, the frames, the doors, the garages and the chimneys are those the survey of 30 October wrote down
(data/facades.json, which leaves out every house that is blurred). Where the windows are, and every detail, is ours:
houses of their kind, not portraits. Nothing personal is modelled (no number, name, text, sign or vehicle).
"""
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_kit import *  # noqa: E402,F403  (Snapped, Opening, Roof, the details, the materials, ONLY)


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



def dress_ops(h, ring, walls, ops, head, fl, bare=()):
    """Over each window and door of a wall a course of bricks on end."""
    for p, make in ops:
        i, s, L = nearest_edge(ring, p)
        if i in walls and p not in bare:
            o = make(s, L)
            header(h, *walls[i], o.s, o.w, o.y + o.h, head)


def toothed(h, W, N, T, s0, s1, y, color, step=.24):
    """A course of bricks set out under the eaves, every other one standing proud, with a plain course over it."""
    h.wbox(W, N, T, "vh_brick", s0, s1, y - .07, y, -.05, 0, color)
    s = s0 + .04
    while s < s1 - .12:
        h.wbox(W, N, T, "vh_brick", s, s + .11, y - .14, y - .07, -.05, 0, color)
        s += step


def floor(h, ring, color, mesh="vh_stone", lift=.04, cell=1.0):
    """As the toolkit's pave, in one colour of our own (the toolkit's pavers carry their texture's)."""
    us, ds = [p[0] for p in ring], [p[1] for p in ring]
    u0, d0 = math.floor(min(us)), math.floor(min(ds))  # noqa: F405
    for i in range(int(math.ceil((max(us) - u0) / cell))):  # noqa: F405
        for j in range(int(math.ceil((max(ds) - d0) / cell))):  # noqa: F405
            a, b = u0 + i * cell, d0 + j * cell
            poly = list(ring)
            for f in (lambda q: q[0] - a, lambda q: a + cell - q[0], lambda q: q[1] - b, lambda q: b + cell - q[1]):
                poly = clip_half(poly, f) if poly else poly  # noqa: F405
            if len(poly) >= 3 and abs(area(poly)) > 1e-4:  # noqa: F405
                h.poly(mesh, [(u, d, h.ground(u, d) + lift) for u, d in poly], (0, 0, 1), color)


def boards(h, W, N, T, s0, s1, y0, y1, color, gap, proud=.03, wide=.13):
    """Upright timber boards on a wall with a dark gap between them."""
    h.wbox(W, N, T, "vh_trim", s0, s1, y0, y1, -.008, 0, gap)
    n = max(1, round((s1 - s0) / wide))
    w = (s1 - s0) / n
    for i in range(n):
        shade = ("#a37a50", "#976f48", "#ab8258", "#9d754c")[(i * 7 + i // 3) % 4] if color is None else color
        h.wbox(W, N, T, "vh_trim", s0 + i * w + .006, s0 + (i + 1) * w - .006, y0, y1, -proud, -.008, shade)


# ======================================================================================================================
# 92. x 237.0, z -942.2: at the arrival spot on the street by the far west end, a brown brick house of a storey and a
# half with its eaves to the street, brown wooden frames, a toothed course under the gutter and a chimney on its west
# gable; behind it a wing with its gable to the yard, and long low sheds under flat roofs.
def brown_wing():
    h = House("vh_brown_wing", [231.39, -940.81], ([245.08, -949.91], [239.09, -954.36]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#94705e", "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#6a5450", "normalScale": .45},
        **MATS})
    gy = h.ground
    fl = .22
    E, k, D = 4.28, .856, 8.45
    ov = .3
    SOFF, EDGE = "#d8d2c6", "#5a4030"
    main = Roof([(-4.2, -ov), (3.9, -ov), (3.9, D + ov), (-4.2, D + ov)],  # noqa: F405
                [eave((0, -ov), (0, 1), E - k * ov, k), eave((0, D + ov), (0, -1), E - k * ov, k)],  # noqa: F405
                under=SOFF, edge=EDGE, board=.18)
    EW, kw, u0, u1 = 4.2, .72, -7.56, 1.83
    wing = [eave((u0 - ov, 0), (1, 0), EW - kw * ov, kw), eave((u1 + ov, 0), (-1, 0), EW - kw * ov, kw)]  # noqa: F405
    W1 = Roof([(u0 - ov, 7.72), (u1 + ov, 7.72), (u1 + ov, 14.7), (u0 - ov, 14.7)], wing, under=SOFF, edge=EDGE, board=.18)  # noqa: F405
    W2 = Roof([(-4.2, 4.3), (u1 + ov, 4.3), (u1 + ov, 7.72), (-4.2, 7.72)], wing, under=SOFF, edge=EDGE, board=.18)  # noqa: F405
    roofs = [main, W1, W2]
    SHED = [(-7.565, 14.5), (1.83, 14.5), (1.83, 15.47), (1.49, 15.45), (1.42, 34.23), (-3.56, 34.21), (-3.79, 15.47), (-7.57, 15.53)]
    YS = 3.1
    FR = "#4c3427"
    F_ = dict(frame=FR, reveal=.17)
    front = [at((-2.45, 0), fl + .72, 1.5, 1.5, cols=2, **F_),
             at((-.07, 0), fl, 1.0, 2.3, kind="door", door="#5a3d2b", panels="glazed", step=(gy(0, 0), .3), **F_),
             at((2.15, 0), fl + .72, 1.5, 1.5, cols=2, **F_)]
    ops = front + [
        # The gables: a window on the ground floor, one under the roof.
        at((3.73, 2.3), fl + .72, 1.1, 1.4, cols=2, **F_), at((3.73, 6.2), fl + .72, 1.1, 1.4, cols=2, **F_),
        at((3.73, 4.25), 4.2, 1.0, 1.25, cols=2, **F_),
        at((-4.03, 2.4), fl + .72, 1.1, 1.4, cols=2, **F_), at((-4.03, 6.0), fl + .72, .9, 1.4, **F_),
        # The wing: a barn door and a window to the yard, windows on its sides.
        at((-6.2, 7.91), gy(-6.2, 7.9) + .02, 1.5, 2.2, kind="door", door="#5a3d2b", **F_),
        at((-7.56, 11.5), fl + 1.0, 1.1, 1.1, cols=2, **F_), at((1.83, 11.5), fl + .9, 1.4, 1.2, cols=2, **F_),
        # The sheds: small high windows.
        at((1.47, 19.0), 1.35, 1.2, .8, cols=2, **F_), at((1.45, 24.5), 1.35, 1.2, .8, cols=2, **F_),
        at((-3.73, 20.0), 1.35, 1.2, .8, cols=2, **F_), at((-3.65, 27.0), 1.35, 1.2, .8, cols=2, **F_)]
    plinth = [(.42, "vh_stone", "#6f6b66")]
    walls = shell(h, roofs, [(SHED, YS)], ops, plinth)
    HEAD = "#a57f6b"
    dress_ops(h, h.ring, walls, ops, HEAD, fl)
    (W, N, T), _ = spot(h.ring, walls, (0, 0))
    toothed(h, W, N, T, .02, 7.44, E - .12, HEAD)
    # The wing's gable over the sheds.
    House.wall(h, (u0, 14.5), (u1, 14.5), wall_top([W1], (u0, 14.5), (u1, 14.5)), [], mesh="vh_brick", bottom=YS - .1, out=(0, 1))
    draw_roofs(h, roofs)  # noqa: F405
    flat_roof(h, SHED, YS, "#8b8e8f")
    skylight(h, main.planes[0], 1.9, 1.75, .78, 1.1, frame="#4a4846")
    skylight(h, main.planes[0], -1.9, 1.75, .78, 1.1, frame="#4a4846")
    h.chimney(-3.6, 4.23, .6, .6, main.height(-3.6, 4.23) - .5, 8.82, "vh_brick", pots=[(0, 0)], cap="#8a7f77")
    G = "#8b8e8f"
    ye = E - k * ov - .18
    h.gutter((-4.2, -ov, ye), (3.9, -ov, ye), (0, -1, 0), G, down=[(3.6, -.07, gy(3.6, 0))])
    h.gutter((u1 + ov, 8.8, EW - kw * ov - .18), (u1 + ov, 14.7, EW - kw * ov - .18), (1, 0, 0), G, down=[(1.9, 14.2, gy(1.9, 14.2))])
    h.gutter((u0 - ov, 7.72, EW - kw * ov - .18), (u0 - ov, 14.7, EW - kw * ov - .18), (-1, 0, 0), G, down=[(-7.63, 8.2, gy(-7.63, 8.2))])
    h.export()


# ======================================================================================================================
# 93. x 262.7, z -827.6: near the main street's west end, a house of two storeys under a flat roof, buff brick over a
# dark plinth, anthracite frames: its entry and the window over it in one panel of upright timber boards, a timber
# garage door, a wide window upstairs; a slim dark coping.
def timber_entry():
    h = House("vh_timber_entry", [253.05, -821.73], ([272.29, -833.45], [263.29, -838.83]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#cdb893", "stretch": (1.2, 1), "normalScale": .8},
        **MATS})
    gy = h.ground
    fl, YT = .18, 6.3
    FR = "#3a3c3f"
    F_ = dict(frame=FR, reveal=.14)
    WOOD = "#8a6440"
    entry = [at((-3.28, 0), fl, 1.0, 2.25, kind="door", door=WOOD, step=(gy(-3.28, 0) - .05, .45), **dict(F_, reveal=.16)),
             at((-2.3, 0), fl + .1, .5, 2.15, sill=False, **dict(F_, reveal=.16)),
             at((-2.95, 0), fl + 3.35, 1.7, 1.5, cols=2, sill=False, **dict(F_, reveal=.16))]
    ops = entry + [
        at((3.34, 0), gy(3.4, 0) + .04, 2.6, 2.2, kind="garage", door=WOOD, **F_),
        at((.35, 0), fl + .95, 1.1, 1.3, **F_), at((2.6, 0), fl + 3.5, 3.0, 1.35, cols=3, **F_)]
    for u in (-5.24, 5.25):
        ops += [at((u, 3.0), fl + .95, 1.2, 1.3, cols=2, **F_), at((u, 7.2), fl + .95, .7, 1.3, **F_),
                at((u, 12.0), fl + .4, 1.8, 1.85, cols=2, **F_), at((u, 16.6), fl + .95, 1.2, 1.3, cols=2, **F_),
                at((u, 3.0), fl + 3.5, 1.2, 1.35, cols=2, **F_), at((u, 8.4), fl + 3.5, .7, 1.35, **F_),
                at((u, 12.4), fl + 3.5, 1.2, 1.35, cols=2, **F_), at((u, 16.6), fl + 3.5, 1.2, 1.35, cols=2, **F_)]
    ops += [at((-1.8, 19.94), gy(-1.8, 20) + .1, 3.4, 2.2, cols=3, sill=False, **F_), at((2.8, 19.94), fl + .95, 1.4, 1.3, cols=2, **F_),
            at((-2.4, 19.94), fl + 3.5, 1.8, 1.35, cols=2, **F_), at((2.4, 19.94), fl + 3.5, 1.8, 1.35, cols=2, **F_)]
    walls = shell(h, [], [(h.ring, YT)], ops, [(fl + .1, "vh_stone", "#4a4b4d")])
    # The boards round the entry and the window over it: whatever the three openings leave of one panel.
    (W, N, T), s = spot(h.ring, walls, (-2.95, 0))
    sd = spot(h.ring, walls, (-3.28, 0))[1]
    sl = spot(h.ring, walls, (-2.3, 0))[1]
    flip = 1 if sl > sd else -1
    a, b = sorted((s - flip * 1.15, s + flip * 1.15))
    holes = [(sd - .5, sd + .5, fl, fl + 2.25), (sl - .25, sl + .25, fl + .1, fl + 2.25), (s - .85, s + .85, fl + 3.35, fl + 4.85)]
    ys = sorted({fl + .1, fl + 2.25, fl + 3.35, fl + 4.85, 5.35})
    for y0, y1 in zip(ys, ys[1:]):
        cut = sorted((p, q) for p, q, lo, hi in holes if lo < (y0 + y1) / 2 < hi)
        x = a
        for p, q in cut + [(b, b)]:
            if p - x > .03:
                boards(h, W, N, T, x, p, y0, y1, None, "#3b2c1f")
            x = max(x, q)
    h.wbox(W, N, T, "vh_trim", a - .04, b + .04, 5.35, 5.41, -.06, 0, FR)  # its flashing
    h.wbox(W, N, T, "vh_trim", sd - .75 if flip > 0 else sd - 1.6, sd + 1.6 if flip > 0 else sd + .75, fl + 2.62, fl + 2.74, -.95, 0, FR)  # the canopy
    for p, make in ops[3:]:
        i, q, L = nearest_edge(h.ring, p)
        o = make(q, L)
        header(h, *walls[i], o.s, o.w, o.y + o.h, "#d6c19c")
    flat_roof(h, h.ring, YT, "#3b3c3e", "#4a4a49")
    for u, d in ((-5.31, 1.2), (5.31, 18.8)):  # the flat roof's two downpipes, each from a hopper under the coping
        g = gy(u, d)
        h.box("vh_frames_small", u - .045, u + .045, d - .045, d + .045, g - .05, YT - .35, FR)
        h.box("vh_frames_small", u - .1, u + .1, d - .12, d + .12, YT - .36, YT - .1, FR, bottom=True)
    h.export()


# ======================================================================================================================
# 94. x 602.8, z -54.6: on the road out to the east, a low house of brown brick under a wide roof of dark tiles that
# runs down in front over a gallery on oak posts; its entry stands forward under the same slope, a dark red door and
# garage door, anthracite frames, a chimney on the ridge.
def gallery_house():
    h = House("vh_gallery_house", [614.17, -48.55], ([597.87, -57.68], [599.74, -52.46]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#8d6a56", "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3d3c3e", "normalScale": .45},
        **MATS})
    gy = h.ground
    fl = .1
    EF, EB, DR, DB, R_ = 2.62, 2.55, 6.5, 12.25, 8.1
    kf, kb = (R_ - EF) / DR, (R_ - EB) / (DB - DR)
    ov = .3
    main = Roof([(-3.3, -ov), (11.6, -ov), (11.6, DB + ov), (-3.3, DB + ov)],  # noqa: F405
                [eave((0, -ov), (0, 1), EF - kf * ov, kf), eave((0, DB + ov), (0, -1), EB - kb * ov, kb)],  # noqa: F405
                under="#b79a78", edge="#5b4433", board=.18)
    FR, RED = "#3a3c3f", "#6a2e25"
    F_ = dict(frame=FR, reveal=.16)
    ops = [at((-.7, 0), fl, 1.0, 2.05, kind="door", door=RED, step=(gy(-.7, 0) - .04, .4), **F_),
           at((1.4, 0), fl + .85, 1.2, 1.2, cols=2, **F_),
           at((4.1, 2.65), fl + .1, 1.9, 2.15, cols=2, sill=False, **F_),
           at((9.3, 1.51), gy(9.3, 1.5) + .03, 2.6, 2.15, kind="garage", door=RED, **F_),
           at((6.6, 1.51), fl + .85, 1.1, 1.25, cols=2, **F_),
           # The gables: the ground floor and the rooms under the roof.
           at((-2.72, 5.0), fl + .85, 1.2, 1.25, cols=2, **F_), at((-2.72, 9.2), fl + .85, 1.2, 1.25, cols=2, **F_),
           at((-2.72, 5.6), 3.6, 1.0, 1.25, cols=2, **F_), at((-2.72, 7.4), 3.6, 1.0, 1.25, cols=2, **F_),
           at((11.32, 4.6), fl + .85, 1.2, 1.25, cols=2, **F_), at((11.32, 9.2), fl + .85, 1.2, 1.25, cols=2, **F_),
           at((11.32, 5.6), 3.6, 1.0, 1.25, cols=2, **F_), at((11.32, 7.4), 3.6, 1.0, 1.25, cols=2, **F_),
           # The garden side: two glazed doors and a window.
           at((0, 12.24), fl + .05, 2.2, 2.1, cols=2, sill=False, **F_), at((4.2, 12.25), fl + .05, 2.2, 2.1, cols=2, sill=False, **F_),
           at((8.6, 12.26), fl + .85, 1.4, 1.2, cols=2, **F_)]
    walls = shell(h, [main], [], ops, [(.3, "vh_stone", "#5c564f")])
    dress_ops(h, h.ring, walls, ops, "#9b7762", fl)
    draw_roofs(h, [main])  # noqa: F405
    # The gallery: oak posts on stone feet, a beam over them, a floor of bluestone between it and the walls.
    OAK = "#8a6a49"
    beam = main.height(0, .22) - .34
    for u in (4.2, 7.3, 11.12):
        g = gy(u, .2)
        h.box("vh_stone", u - .13, u + .13, .07, .33, g - .2, g + .16, "#7b7c7d")
        h.box("vh_trim", u - .08, u + .08, .12, .28, g + .16, beam, OAK)
        for s in (-1, 1):  # its braces
            if -2 < u + s * .6 < 11.3:
                h.rod("vh_trim", (u + s * .06, .2, beam - .55), (u + s * .55, .2, beam - .04), .045, 4, OAK)
        h.block("nb", [(u - .13, .07), (u + .13, .07), (u + .13, .33), (u - .13, .33)], g - .2, beam)
    h.box("vh_trim", 2.78, 11.3, .11, .29, beam, beam + .18, OAK, bottom=True)
    for u in (4.2, 7.3, 11.12):  # beams back to the wall
        h.box("vh_trim", u - .06, u + .06, .29, 2.64 if u < 5.4 else 1.5, beam, beam + .15, OAK, bottom=True)
    floor(h, [(2.78, .02), (7.9, .02), (7.9, 1.5), (5.44, 1.5), (5.43, 2.64), (2.78, 2.64)], "#66686a")
    h.chimney(3.9, 6.5, .8, .55, R_ - .5, 9.15, "vh_brick", pots=[(-.18, 0), (.18, 0)], cap="#8a7f77")
    for u in (1.0, 8.6):
        skylight(h, main.planes[0], u, 3.4, .94, 1.2, frame="#3a3a3a")
    G = "#6d5a48"
    h.gutter((-3.3, -ov, EF - kf * ov - .18), (11.6, -ov, EF - kf * ov - .18), (0, -1, 0), G, down=[(-2.6, -.07, gy(-2.6, 0)), (11.12, .05, gy(11.1, 0))])
    h.gutter((-3.3, DB + ov, EB - kb * ov - .18), (11.6, DB + ov, EB - kb * ov - .18), (0, 1, 0), G, down=[(-2.5, 12.3, gy(-2.5, 12.3)), (11.1, 12.34, gy(11.1, 12.3))])
    (W, N, T), s = spot(h.ring, walls, (-.7, 0))
    lamp(h, W, N, T, s + .85, fl + 1.85)  # noqa: F405
    h.export()


# ======================================================================================================================
# 95. x 598.6, z -76.9: its neighbour, a house of buff brick, two storeys to the street and one to the garden under one
# long roof of dark tiles; an anthracite garage door and a timber door under a slab of concrete, a tall strip of glass
# over them, anthracite frames, a chimney on the ridge.
def long_roof():
    h = House("vh_long_roof", [606.76, -82.83], ([589.89, -82.39], [592.49, -72.72]), 0, {
        "vh_brick": {"texture": "nb_brick", "tint": "#c9ad84", "normalScale": .8},
        "vh_roof": {"texture": "roof_tiles", "tint": "#3f4246", "normalScale": .45},
        "vh_paving": {"texture": "pavers", "tint": "#9b9993"},  # as the data's light drive it meets
        **MATS})
    gy = h.ground
    fl = .16
    EF, EB, DR, DB, R_ = 4.78, 2.65, 6.5, 14.27, 9.3
    kf, kb = (R_ - EF) / DR, (R_ - EB) / (16.45 - DR)
    ov = .3
    planes = [eave((0, -ov), (0, 1), EF - kf * ov, kf), eave((0, 16.45 + ov), (0, -1), EB - kb * ov, kb)]  # noqa: F405
    SOFF, EDGE = "#dcd8cf", "#3b3c3e"
    # Over the body (past its east wall, over the bay there), and over the part that runs two metres further back.
    main = Roof([(-5.3, -ov), (5.7, -ov), (5.7, DB + ov), (-5.3, DB + ov)], planes, under=SOFF, edge=EDGE, board=.18)  # noqa: F405
    tail = Roof([(-5.3, DB + ov), (-.75, DB + ov), (-.75, 16.45 + ov), (-5.3, 16.45 + ov)], planes, under=SOFF, edge=EDGE, board=.18)  # noqa: F405
    roofs = [main, tail]
    FR = "#3a3c3f"
    F_ = dict(frame=FR, reveal=.16)
    ops = [at((-3.1, 0), gy(-3.1, 0) + .04, 2.6, 2.15, kind="garage", door=FR, **F_),
           at((.67, 0), fl, 1.0, 2.15, kind="door", door="#6b4a32", step=(gy(.67, 0) - .04, .4), **F_),
           at((3.2, 0), fl + .8, 1.9, 1.35, cols=2, **F_),
           at((.67, 0), fl + 2.95, .6, 1.25, **F_), at((-3.1, 0), fl + 2.95, 1.6, 1.2, cols=2, **F_), at((3.2, 0), fl + 2.95, 1.6, 1.2, cols=2, **F_),
           at((-5.01, 3.2), fl + .8, 1.1, 1.3, cols=2, **F_), at((-5.01, 9.6), fl + .8, 1.4, 1.3, cols=2, **F_),
           at((-5.01, 4.6), fl + 2.95, 1.0, 1.3, cols=2, **F_), at((-5.01, 7.6), fl + 2.95, 1.0, 1.3, cols=2, **F_),
           at((4.06, 11.2), fl + .05, 2.2, 2.1, cols=2, sill=False, **F_),
           at((1.6, 14.27), fl + .05, 2.6, 2.1, cols=3, sill=False, **F_), at((-3.0, 16.45), fl + .8, 1.6, 1.2, cols=2, **F_)]
    walls = shell(h, roofs, [], ops, [(.34, "vh_stone", "#5c5d5f")])
    dress_ops(h, h.ring, walls, ops, "#d3b88f", fl)
    draw_roofs(h, roofs)  # noqa: F405
    (W, N, T), _ = spot(h.ring, walls, (0, 0))
    sa, sb = sorted((spot(h.ring, walls, (-4.6, 0))[1], spot(h.ring, walls, (1.6, 0))[1]))
    h.wbox(W, N, T, "vh_stone", sa, sb, fl + 2.45, fl + 2.6, -.75, 0, "#a9a8a3")  # the slab over the garage and the door
    # The data's drive stops a metre short of the front (its edge runs north and south at x 589.2): pavers of the same
    # light grey from the wall up to that edge, before the garage and the door.
    edge = [(u, (589.22 - h.origin.x - h.along.x * u) / h.depth.x) for u in (1.6, -4.6)]  # where x is 589.22
    h.pave([(-4.6, -.02), (1.6, -.02), *edge])
    h.chimney(2.4, 6.5, .7, .55, R_ - .5, 10.2, "vh_brick", pots=[(0, 0)], cap="#6f6f6d")
    skylight(h, planes[1], -1.6, 10.4, .94, 1.2, frame="#3a3a3a")
    skylight(h, planes[1], 1.6, 10.4, .94, 1.2, frame="#3a3a3a")
    G = "#4a4c4f"
    h.gutter((-5.3, -ov, EF - kf * ov - .18), (5.7, -ov, EF - kf * ov - .18), (0, -1, 0), G, down=[(-4.85, -.07, gy(-4.85, 0)), (4.85, -.07, gy(4.85, 0))])
    h.gutter((-5.3, 16.45 + ov, EB - kb * ov - .18), (-.75, 16.45 + ov, EB - kb * ov - .18), (0, 1, 0), G, down=[(-4.85, 16.53, gy(-4.85, 16.5))])
    eb = EB + kb * (16.45 - DB - ov) - .18  # the body's back eaves, higher up the same slope
    h.gutter((-.7, DB + ov, eb), (5.7, DB + ov, eb), (0, 1, 0), G, down=[(3.75, DB + .08, gy(3.75, DB))])
    h.export()


HOUSES = {"vh_brown_wing": brown_wing, "vh_timber_entry": timber_entry, "vh_gallery_house": gallery_house, "vh_long_roof": long_roof}
for _name, _build in HOUSES.items():
    if not ONLY or _name in ONLY:  # noqa: F405
        _build()
