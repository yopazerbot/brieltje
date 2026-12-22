"""Hand-made houses among the generated ones, package B28: eight houses along the road by the main house and by its
bend at the hamlet's middle.

  blender -b -P tools/village_houses_b28.py -- web/public/models [vh_red_oculus ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit of the earlier packages
(tools/village_houses_kit.py) and the helpers of tools/village_houses_b27.py (copied, as each package does: a package
builds its houses when it runs). A house is named by its spot in the model's metres, never by an address.

Each stands on its plan from the open data; its kind, colours and main openings were compared by eye with public street
pictures of 2020 and 2023, in which none of them is blurred. The sides and backs that no picture shows are ours:
openings of their kind, not a portrait. Nothing personal is modelled (no number, name, letterbox, charger, vehicle or
plate).
"""
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_kit import *  # noqa: E402,F403  (Snapped, Opening, Roof, the details, the materials, ONLY)


# ======================================================================================================================
# Helpers copied from tools/village_houses_b27.py.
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


# ======================================================================================================================
# Helpers of this package.
BLUESTONE = "#5f6468"


def plate(h, W, N, T, mesh, pts, d0, d1, color=None):
    """A flat piece with any outline (s, y) on a wall, from `d0` to `d1` into it (negative: in front of it)."""
    n = tuple(N)
    h.poly(mesh, [W(s, y, d0) for s, y in pts], n, color)
    cs, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    for (sa, ya), (sb, yb) in zip(pts, pts[1:] + pts[:1]):
        k, up = yb - ya, sa - sb  # the edge's own outward side, turned away from the middle
        if k * ((sa + sb) / 2 - cs) + up * ((ya + yb) / 2 - cy) < 0:
            k, up = -k, -up
        h.poly(mesh, [W(sa, ya, d0), W(sb, yb, d0), W(sb, yb, d1), W(sa, ya, d1)], (T[0] * k, T[1] * k, up), color)


def planks(h, W, N, T, s0, s1, y0, y1, color, line, depth, step=.16, leaves=2):
    """A pair of boarded doors (or one leaf) in their hole, `depth` into the wall."""
    leaf(h, W, N, T, s0, s1, y0, y1, color, depth)
    n = max(2, round((s1 - s0) / step))
    for i in range(1, n):
        s = s0 + (s1 - s0) * i / n
        h.wbox(W, N, T, "vh_frames_small", s - .006, s + .006, y0 + .02, y1 - .02, depth - .049, depth - .045, line)
    for i in range(1, leaves):
        s = s0 + (s1 - s0) * i / leaves
        h.wbox(W, N, T, "vh_frames_small", s - .015, s + .015, y0, y1, depth - .055, depth - .045, line)


def arch_head(h, W, N, T, s0, s1, y, rise, deep, mesh, ring=.24, color=None, steps=10):
    """Turns the square head of a hole (its top at y + rise) into a shallow arch springing at y, with a course on end."""
    c = s1 - s0
    R = (c * c / 4 + rise * rise) / (2 * rise)
    cx, cy = (s0 + s1) / 2, y + rise - R
    f = lambda s: cy + math.sqrt(max(0, R * R - (s - cx) ** 2))  # noqa: F405
    top = y + rise
    for i in range(steps):
        a, b = s0 + c * i / steps, s0 + c * (i + 1) / steps
        h.poly(mesh, [W(a, f(a), 0), W(b, f(b), 0), W(b, top + .001, 0), W(a, top + .001, 0)], N)
        h.poly(mesh, [W(a, f(a), 0), W(b, f(b), 0), W(b, f(b), deep), W(a, f(a), deep)], (0, 0, -1))
    seg_arch(h, W, N, T, s0, s1, y, rise, ring, mesh, color, steps=steps)  # noqa: F405


def round_window(h, W, N, T, s, y, r, frame, brick_mesh="vh_brick"):
    """A small round window: a ring of bricks on end a little proud, a thin frame, dark glass."""
    k = 18
    P = lambda rad, i, d: W(s + rad * math.cos(math.tau * i / k), y + rad * math.sin(math.tau * i / k), d)  # noqa: F405
    for i in range(k):
        a = math.tau * (i + .5) / k  # noqa: F405
        out = tuple(T[q] * math.cos(a) + (0, 0, 1)[q] * math.sin(a) for q in range(3))  # noqa: F405
        inn = tuple(-v for v in out)
        h.poly(brick_mesh, [P(r, i, -.04), P(r, i + 1, -.04), P(r + .2, i + 1, -.04), P(r + .2, i, -.04)], N)
        h.poly(brick_mesh, [P(r + .2, i, -.04), P(r + .2, i + 1, -.04), P(r + .2, i + 1, 0), P(r + .2, i, 0)], out)
        h.poly(brick_mesh, [P(r, i, -.04), P(r, i + 1, -.04), P(r, i + 1, 0), P(r, i, 0)], inn)
        h.poly("vh_frames_small", [P(r - .05, i, -.012), P(r - .05, i + 1, -.012), P(r, i + 1, -.012), P(r, i, -.012)], N, frame)
    h.poly("vh_glass", [P(r - .05, i, -.008) for i in range(k)], N)


def cone(h, u, d, r, tall, seed, mesh="vh_hedge", steps=14):
    """A box or yew clipped to a cone, a little round at its foot and its tip."""
    y = h.ground(u, d) - .04
    prof = [(.86, 0), (1, .1), (.8, .36), (.5, .7), (.2, .95), (0, 1)]
    P = lambda j, i: (u + r * prof[j][0] * math.cos(math.tau * i / steps + seed), d + r * prof[j][0] * math.sin(math.tau * i / steps + seed), y + tall * prof[j][1])  # noqa: F405
    for j in range(len(prof) - 1):
        for i in range(steps):
            a = math.tau * (i + .5) / steps + seed  # noqa: F405
            h.poly(mesh, [P(j, i), P(j, i + 1), P(j + 1, i + 1), P(j + 1, i)], (math.cos(a), math.sin(a), .4))  # noqa: F405


def clipped(h, mesh, u, d, y, radii, seed, square=1.0, rings=6, steps=12, rough=.035):
    """A shrub or a crown clipped to shape round (u, d, y): a ball at `square` 1, a rounded box toward 0.3."""
    f = lambda v: math.copysign(abs(v) ** square, v)  # noqa: F405
    def P(i, j):
        a, b = (i % steps) * math.tau / steps, j * math.pi / rings  # noqa: F405
        k = 1 + (rough * math.sin(4.7 * (i % steps) + 2.9 * j + seed) if 0 < j < rings else 0)  # noqa: F405
        s = abs(math.sin(b)) ** square  # noqa: F405
        return (u + radii[0] * k * f(math.cos(a)) * s, d + radii[1] * k * f(math.sin(a)) * s, y + radii[2] * k * f(math.cos(b)))  # noqa: F405
    for j in range(rings):
        for i in range(steps):
            pts = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
            pts = [q for n, q in enumerate(pts) if math.dist(q, pts[n - 1]) > 1e-5]  # noqa: F405
            if len(pts) < 3:
                continue
            m = [sum(q[k] for q in pts) / len(pts) for k in range(3)]
            h.poly(mesh, pts, (m[0] - u, m[1] - d, m[2] - y))


def ball(h, u, d, r, seed, mesh="vh_hedge", lift=.72):
    clipped(h, mesh, u, d, h.ground(u, d) + r * lift, (r, r, r * .92), seed)


def row_of_windows(ring, y0, every=4.6, skip_below=0.0, door=None, **kw):
    """Openings for the plain walls of a low back part: one in the middle of each stretch of some metres."""
    out = []
    for k, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
        L = math.dist(a, b)  # noqa: F405
        if L < 2.6 or min(a[1], b[1]) < skip_below and max(a[1], b[1]) < skip_below + .05:
            continue
        n = max(1, round(L / every))
        for i in range(n):
            f = (i + .5) / n
            p = (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)
            if door and (i + k) % 3 == 1:
                out.append(at(p, y0 - .85, .95, 2.05, kind="door", door=door, sill=False))
            else:
                out.append(at(p, y0, 1.1, 1.1, cols=2, **kw))
    return out


def box_hedge(h, pts, width=.38, tall=.5, mesh="vh_hedge", solid=True, step=1.6):
    """A clipped low hedge along a plan line, following the ground in steps of `step` metres."""
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)  # noqa: F405
        n = max(1, round(L / step))
        for i in range(n):
            p, q = ([a[k] + (b[k] - a[k]) * j / n for k in (0, 1)] for j in (i, i + 1))
            t = ((q[0] - p[0]) / (L / n) * width * .3, (q[1] - p[1]) / (L / n) * width * .3)
            p, q = (p[0] - t[0], p[1] - t[1]), (q[0] + t[0], q[1] + t[1])
            g = [h.ground(*p), h.ground(*q)]
            h.seg(mesh, p, q, width, min(g) - .1, sum(g) / 2 + tall)
        if solid:
            g = [h.ground(*a), h.ground(*b)]
            h.seg_block("nb_hedge", a, b, width, min(g) - .1, sum(g) / 2 + tall)


def railing(h, a, b, tall, color="#23262a", step=.13, solid=True):
    """An iron gate or fence: two rails and thin upright bars."""
    L = math.dist(a, b)  # noqa: F405
    n = max(1, round(L / step))
    at_ = lambda i: (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
    g = min(h.ground(*a), h.ground(*b))
    for y in (.12, tall - .12):
        h.seg("vh_metal_small", a, b, .035, g + y, g + y + .035, color)
    for i in range(n + 1):
        p = at_(i)
        w = .03 if i % n == 0 else .009
        h.box("vh_metal_small", p[0] - w, p[0] + w, p[1] - w, p[1] + w, g + .02, g + tall + (.1 if i % n == 0 else 0), color)
    if solid:
        h.seg_block("steel", a, b, .06, g, g + tall)


def annex(h, ring, y, ops=(), skip=(), mesh="vh_brick", bands=(), **kw):
    """A low flat-roofed part: its walls up to y and its roof."""
    walls = shell(h, [], [(ring, y)], ops, bands, mesh=mesh, ring=ring, skip=skip)
    flat_roof(h, ring, y, **kw)
    return walls


def beyond(ring, k):
    """The part of a plan ring behind the depth k."""
    out = clip_half(ring, lambda p: p[1] - k)  # noqa: F405
    return [p for i, p in enumerate(out) if math.dist(p, out[i - 1]) > .02]  # noqa: F405


def curtain(h, W, N, o, part=.38, color="#b5b2a9"):
    """A short lace curtain behind the lower part of a window, close to the glass."""
    s0, s1, r = o.s - o.w / 2 + .07, o.s + o.w / 2 - .07, o.reveal - .006
    h.poly("vh_trim", [W(s0, o.y + .07, r), W(s1, o.y + .07, r), W(s1, o.y + o.h * part, r), W(s0, o.y + o.h * part, r)], N, color)


def also_replaces(h, corner):
    """Hide one more wall block of the data (found by its first corner): a part of the same house."""
    for p in VILLAGE["prisms"]:  # noqa: F405
        q = p["p"][0]
        if p["m"].startswith("nb_") and abs(q[0][0] - corner[0]) < .02 and abs(q[0][1] - corner[1]) < .02:
            if q not in h.replaces:
                h.replaces.append(q)
            return
    raise ValueError(f"{h.name}: no wall block starts at {corner}; the data changed, review the house")


def world(h, ring):
    return [[round(p.x, 3), round(p.y, 3)] for p in (h.world(u, d) for u, d in ring)]


# ======================================================================================================================
# 97. x 516, z -254: at the bend, right on the pavement: two storeys of orange-red brick with pale joints under a wide
# white fascia, a dark roof behind it and a cream rendered gable on the left; an arched white door with three panes in a
# fluted recess and a round window over it, one wide window on each floor; at the left a lean-to under a sloping white
# board with a pair of grey boarded doors.
def red_oculus():
    h = Snapped("vh_red_oculus", [514.49, -262.48], ([510.77, -255.44], [521.18, -253.0]), 0, {  # noqa: F405
        "vh_brick": {"texture": "nb_brick", "tint": "#c46a4d", "normalScale": .85},
        "vh_render": {"texture": "plaster", "tint": "#ddd2b8", "normalScale": .6},
        "vh_roof": {"texture": "roof_tiles", "tint": "#45444a", "normalScale": .4},
        "vh_paving": {"texture": "pavers", "tint": "#7c7d80"},
        **MATS})
    WHITE, GREY = "#efeeea", "#85888f"
    R = h.ring
    UL, UM, UR, DB = -5.35, -.9, 5.42, 8.3
    ES, K = 5.55, .72
    RD = DB / 2
    main = Roof([(UM - .1, -.32), (UR + .1, -.32), (UR + .16, DB + .3), (UM - .1, DB + .3)],  # noqa: F405
                [eave((0, -.32), (0, 1), ES, K), eave((0, DB + .32), (0, -1), ES, K)], under=WHITE, edge="#3a3a3e", board=.16)  # noqa: F405
    LY0, LY1 = 2.36, 3.62  # the lean-to's top at its left end and against the house
    lk = (LY1 - LY0) / (UM - UL)
    lean_pl = (LY0 - lk * UL, lk, 0)
    lean = Roof([(UL - .02, -.02), (UM + .1, -.02), (UM + .1, 7.66), (UL - .02, 7.66)], [lean_pl], under=WHITE, edge="#4a4b4e", board=.1, mesh="vh_stone")  # noqa: F405
    back = [(UM, DB), (5.46, DB), (5.53, 14.24), (-.37, 13.77), (-.45, 14.85), (-4.93, 14.71), (-5.1, 14.71), (-5.06, 13.43), (-3.31, 13.54), (-3.33, 7.7), (UM, 7.7)]
    PL = .32  # the pale plinth
    ops = [
        at((-2.45, 0), .02, 2.1, 2.36, kind="hole", reveal=.14, sill=False),
        at((-.33, 0), .22, .8, 2.06, kind="hole", arch=True, header=True, reveal=.32, sill=False),
        at((2.62, 0), .86, 1.7, 1.52, cols=1, frame="#e6e5e0", reveal=.14),
        at((2.62, 0), 3.55, 1.7, 1.0, cols=3, frame="#b9b8b4", reveal=.12),
        at((5.4, 10.6), .95, 1.2, 1.2, cols=2, frame=WHITE), at((2.4, 14.0), .1, 1.0, 2.1, kind="door", sill=False, door="#d9d8d3"),
        at((4.2, 14.1), .95, 1.1, 1.2, cols=2, frame=WHITE), at((-3.32, 10.6), .95, 1.2, 1.1, cols=2, frame=WHITE),
        at((-2.6, 14.78), .05, 1.0, 2.05, kind="door", sill=False, door="#7d8086"), at((-5.35, 4.0), 1.1, .8, .7, frame=WHITE)]
    walls = shell(h, [main, lean], [(back, 2.75)], ops, [(PL, "vh_stone", "#c9c2b6")])
    # The two-storey part over the lean-to and over the low back.
    WS, NS, TS = h.wall((UM, DB), (UM, 0), wall_top([main], (UM, DB), (UM, 0)), [op(3.6, 5.9, .55, .95, frame=WHITE)], mesh="vh_render",
                        bottom=2.3, out=(-1, 0))
    W, N, T = h.wall((5.46, DB), (UM, DB), wall_top([main], (5.46, DB), (UM, DB)), [op(1.6, 3.5, 1.1, 1.1, cols=2, frame=WHITE), op(4.4, 3.5, 1.1, 1.1, cols=2, frame=WHITE)], bottom=2.7, out=(0, 1))
    draw_roofs(h, [main])  # noqa: F405
    draw_roofs(h, [lean])  # noqa: F405
    flat_roof(h, back, 2.75)

    (W, N, T), s = spot(R, walls, (0, 0))
    S = lambda u: s + u if T[0] > 0 else s - u
    def bx(mesh, a, b, y0, y1, d0, d1, c): h.wbox(W, N, T, mesh, *sorted((S(a), S(b))), y0, y1, d0, d1, c)  # noqa: E704
    # The wide white fascia with its gutter, round the corners; the lean-to's sloping board.
    bx("vh_trim", UM - .12, UR + .12, 5.02, 5.56, -.36, 0, WHITE)
    bx("vh_trim", UM - .14, UR + .14, 5.5, 5.6, -.4, 0, "#d9d8d3")
    plate(h, W, N, T, "vh_trim", [(S(UL - .05), LY0 - .16), (S(UM), LY1 - .16), (S(UM), LY1 + .1), (S(UL - .05), LY0 + .1)], -.07, .04, WHITE)
    planks(h, W, N, T, *sorted((S(-3.5), S(-1.4))), .02, 2.38, GREY, "#676a70", .14)
    header(h, W, N, T, S(-2.45), 2.1, 2.36, "#b95f45")
    header(h, W, N, T, S(2.62), 1.7, 2.36, "#b95f45")
    header(h, W, N, T, S(2.62), 1.7, 4.53, "#b95f45")
    # The front door: white, an arched top, three panes; a step before it; the fluted bricks at its right.
    a, b = sorted((S(-.73), S(.07)))
    leaf(h, W, N, T, a, b, .22, 2.28, WHITE, .32)
    for y0, y1 in ((.34, .92), (1.0, 1.52), (1.6, 2.14)):
        h.poly("vh_glass", [W(a + .1, y0, .27), W(b - .1, y0, .27), W(b - .1, y1, .27), W(a + .1, y1, .27)], N)
    bx("vh_stone", -.95, .3, h.foot, .2, -.34, .32, BLUESTONE)
    for k in range(3):
        bx("vh_brick", .34 + k * .1, .39 + k * .1, PL, 2.42, -.05 + .012 * k, 0, None)
    header(h, W, N, T, S(-.2), 1.3, 2.42, "#b95f45")
    round_window(h, W, N, T, S(-.25), 4.08, .27, "#d8d5cc")
    lamp(h, W, N, T, S(.82), 2.2)  # noqa: F405
    (Wd, Nd, Td), sd = spot(R, walls, (UR, 4))
    for u, d, g in ((UM - .07, .16, 3.55), ):
        h.box("vh_frames_small", u - .045, u + .045, d - .045, d + .045, g, 5.1, "#b9b9b5")
    yb = at_plane(main.planes[1], 0, DB + .3) - .16
    h.gutter((UM - .1, DB + .3, yb), (UR + .16, DB + .3, yb), (0, 1, 0), "#d9d8d3", down=[(UR - .1, DB + .07, 2.75)])
    # The dark pavement strip before the front.
    h.pave([(UL, -1.05), (UR, -1.05), (UR, -.02), (UL, -.02)])
    h.export({"coversGone": [world(h, [(UL, -1.05), (UR, -1.05), (UR, -.02), (UL, -.02)])]})


# ======================================================================================================================
# 98. x 525, z -253: beside it a low old cottage, white render over a black painted foot, a white fascia with a cove under
# it, orange-red pantiles gone dark; four windows in dark frames with lace behind their lower panes, dark boarded shutters
# beside each; a white chimney with two metal flues where it meets its neighbour.
def low_cottage():
    h = Snapped("vh_low_cottage", [530.56, -256.31], ([520.99, -252.15], [528.77, -249.95]), 0, {  # noqa: F405
        "vh_brick": {"texture": "plaster", "tint": "#f0ede4", "normalScale": .5},
        "vh_roof": {"texture": "roof_tiles", "tint": "#bf6a4c", "normalScale": .9},
        **MATS})
    WHITE, DARK, BLACK = "#eeede8", "#2f2523", "#232325"
    R = h.ring
    U0, U1, DB = -4.06, 4.03, 6.64
    ES, RY = 3.38, 5.95
    RD = DB / 2
    K = (RY - ES) / (RD + .35)
    main = Roof([(U0 - .02, -.35), (U1 + .1, -.35), (U1 + .1, DB + .35), (U0 - .02, DB + .35)],  # noqa: F405
                [eave((0, -.35), (0, 1), ES, K), eave((0, DB + .35), (0, -1), ES, K)], under=WHITE, edge="#8c4431", board=.12)  # noqa: F405
    # The long back wing: its own low saddle along the depth.
    wing = Roof([(-4.75, 4.5), (1.62, 4.5), (1.62, 18.55), (-4.75, 18.55)],  # noqa: F405
                [eave((-4.85, 0), (1, 0), 2.45, .58), eave((1.7, 0), (-1, 0), 2.45, .58)], under=WHITE, edge="#8c4431", board=.14)  # noqa: F405
    FR = dict(frame=DARK, reveal=.15, cols=2, transom=.44, sill=False)
    centres = (-2.68, -1.01, .82, 2.4)
    ops = [at((u, 0), .72, w, 1.66, **FR) for u, w in zip(centres, (.92, .9, .8, .76))]
    ops += [at((U1, 3.3), .8, .9, 1.4, **FR), at((1.43, 9.2), .02, .95, 2.05, kind="door", sill=False, door="#5b4034"),
            at((1.2, 14.4), .85, 1.0, 1.15, **FR), at((-1.8, 18.36), .85, 1.2, 1.15, **FR), at((-4.62, 13.0), .85, 1.0, 1.15, **FR)]
    walls = shell(h, [main, wing], [], ops, [(.36, "vh_stone", BLACK)])
    draw_roofs(h, [main, wing])  # noqa: F405
    (W, N, T), s = spot(R, walls, (0, 0))
    S = lambda u: s + u if T[0] > 0 else s - u
    for u, o in zip(centres, sorted((o for o in ops[:4]), key=lambda o: o[0][0])):
        i, so, L = nearest_edge(R, o[0])
        q = o[1](so, L)
        curtain(h, W, N, q)
        shutters(h, W, N, T, q, "#2c1d1a")  # noqa: F405
        h.wbox(W, N, T, "vh_stone", q.s - q.w / 2 - .06, q.s + q.w / 2 + .06, q.y - .1, q.y, -.09, .15, "#33373c")
    a, b = sorted((S(U0 - .02), S(U1 + .36)))
    h.wbox(W, N, T, "vh_trim", a, b, 3.06, 3.36, -.42, 0, WHITE)
    h.wbox(W, N, T, "vh_frames_small", a, b, 3.32, 3.4, -.46, -.3, "#8d9093")
    plate_side = [(0, 2.86), (0, 3.06), (-.3, 3.06)]  # the cove under the fascia
    h.poly("vh_brick", [W(a, 2.84, 0), W(b, 2.84, 0), W(b, 3.06, -.3), W(a, 3.06, -.3)], (N[0], N[1], -.8))
    for sx, k in ((a, -1), (b, 1)):
        h.poly("vh_brick", [W(sx, y, d) for d, y in plate_side], (T[0] * k, T[1] * k, 0))
    # The chimney on the ridge by the neighbour's wall, two flues on it.
    h.box("vh_brick", -3.98, -3.38, RD - .5, RD + .45, RY - .9, 7.35)
    h.box("vh_stone", -4.02, -3.34, RD - .54, RD + .49, 7.35, 7.42, "#b9b5ab")
    for d, y in ((RD - .22, 8.15), (RD + .2, 8.3)):
        h.rod("vh_metal_small", (-3.68, d, 7.4), (-3.68, d, y), .075, 8, "#b4b6b8")
        h.rod("vh_metal_small", (-3.68, d, y - .16), (-3.68, d, y - .06), .14, 8, "#a3a5a7")
        h.rod("vh_metal_small", (-3.68, d, y), (-3.68, d, y + .05), .13, 8, "#a3a5a7")
    h.export()


# ======================================================================================================================
# 99. x 557, z -56: by the road, its steep gable to the front: red-brown brick, black verge boards that reach further down
# on the right, three white windows on one stone ledge upstairs, a wide window below and a porch in the wall with a dark
# door; before it a garden of box hedges in a cross; a paved drive with an iron gate at the right.
RED_FRONT = ([562.48, -52.89], [561.12, -59.68])


def red_gable():
    h = Snapped("vh_red_gable", [551.42, -57.73], RED_FRONT, 0, {  # noqa: F405
        "vh_brick": {"texture": "nb_brick", "tint": "#9c4a37", "normalScale": .75},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4a5258", "normalScale": .35},
        "vh_paving": {"texture": "pavers", "tint": "#a09c93"},
        "vh_hedge": {"texture": "hedge", "tint": "#86a04e"},
        **MATS})
    WHITE, BLACK, LEDGE = "#f0f0ec", "#262b30", "#4d4b48"
    B, DB = 3.46, 9.6
    h.replace_roof([551.94, -51.45])  # two roofs of the farmhouse beside it reach over this block
    h.replace_roof([552.16, -50.81])
    data = list(h.ring)
    body = [(-B, 0), (B, 0), (B, DB), (-B, DB)]
    AX, AY, KL, KR = .1, 8.72, .9, 1.04
    left, right = (AY - KL * (AX + B + .16), -B - .16), (AY - KR * (B + .48 - AX), B + .48)
    main = Roof([(left[1], -.36), (right[1], -.36), (right[1], DB + .2), (left[1], DB + .2)],  # noqa: F405
                [eave((left[1], 0), (1, 0), left[0], KL), eave((right[1], 0), (-1, 0), right[0], KR)], under="#ecebe6", edge=BLACK, board=.3)  # noqa: F405
    back = beyond(data, DB)
    h.ring = body
    FR = dict(frame=WHITE, reveal=.13)
    ops = [at((u, 0), 3.6, 1.14, 1.16, cols=2, sill=False, **FR) for u in (-1.55, .18, 1.88)]
    ops += [at((-.98, 0), .56, 2.5, 1.36, cols=3, sill=False, **FR),
            at((2.24, 0), .1, 1.62, 1.98, kind="hole", reveal=.95, sill=False),
            at((B, 3.2), .95, 1.1, 1.15, cols=2, **FR), at((B, 6.6), 3.6, 1.1, 1.1, cols=2, **FR),
            at((-.2, DB), 3.7, 1.2, 1.1, cols=2, **FR)]
    walls = shell(h, [main], [], ops, [])
    draw_roofs(h, [main])  # noqa: F405
    h.ring = data
    cut = [p for p in back if p[1] < DB + .03]
    if back:
        mid = (sum(p[0] for p in cut) / len(cut), DB)
        us = [p[0] for p in back]
        ds = [p[1] for p in back]
        annex(h, back, 2.7, ops=row_of_windows(back, .95, skip_below=DB, door="#5a4a40", frame=WHITE), skip=[mid] if len(cut) > 1 else [])
        print(f"{h.name}: the back u {min(us):.1f}..{max(us):.1f}, d {min(ds):.1f}..{max(ds):.1f}")
    h.ring = body
    (W, N, T), s = spot(body, walls, (0, 0))
    S = lambda u: s + u if T[0] > 0 else s - u
    def bx(mesh, a, b, y0, y1, d0, d1, c): h.wbox(W, N, T, mesh, *sorted((S(a), S(b))), y0, y1, d0, d1, c)  # noqa: E704
    bx("vh_stone", -2.42, 2.74, 3.47, 3.6, -.12, .13, LEDGE)
    bx("vh_stone", -2.42, .45, .45, .56, -.12, .13, LEDGE)
    for u in (-.7, 1.1):
        bx("vh_stone", u - .07, u + .07, 3.33, 3.47, -.09, 0, LEDGE)
    for u, w, y in ((-1.55, 1.14, 4.76), (.18, 1.14, 4.76), (1.88, 1.14, 4.76), (-.98, 2.5, 1.92), (2.24, 1.62, 2.08)):
        header(h, W, N, T, S(u), w, y, "#8b402f")
    # The porch: its back wall and floor, the dark door with five panes, a small white window.
    p0, p1, D = 1.43, 3.05, .95
    bx("vh_brick", p0, p1, .1, 2.08, D, D + .05, None)
    bx("vh_stone", p0 - .05, p1 + .05, h.foot, .12, -.3, D, LEDGE)
    bx("vh_trim", 1.56, 2.36, .12, 2.02, D - .06, D, "#2e2320")
    for k in range(5):
        a, b = sorted((S(1.7), S(2.22)))
        y = .34 + k * .33
        h.poly("vh_glass", [W(a, y, D - .065), W(b, y, D - .065), W(b, y + .23, D - .065), W(a, y + .23, D - .065)], N)
    bx("vh_trim", 2.52, 2.92, 1.12, 1.86, D - .05, D, WHITE)
    a, b = sorted((S(2.57), S(2.87)))
    h.poly("vh_glass", [W(a, 1.18, D - .055), W(b, 1.18, D - .055), W(b, 1.8, D - .055), W(a, 1.8, D - .055)], N)
    yr = right[0] - .3
    h.gutter((right[1], -.36, yr), (right[1], DB + .2, yr), (1, 0, 0), "#7d8185", down=[(B + .06, .5, h.ground(B, .5))])
    h.chimney(-.9, 6.2, .55, .55, 7.2, 9.35, "vh_brick", pots=[(0, 0)])
    # --- before the house: the box garden, the drive, its gate --------------------------------------------------------
    G0, G1, F0, F1 = -3.3, 3.5, -1.3, -6.6
    box_hedge(h, [(G0, F0), (G0, F1), (G1, F1), (G1, F0)], .42, .6)
    box_hedge(h, [(G0, F0), (1.1, F0)], .34, .5)
    for a, b in (((G0, F1), (.1, -3.95)), ((.1, -3.95), (G1, F1)), ((G0, F0), (.1, -3.95)), ((.1, -3.95), (G1, F0))):
        box_hedge(h, [a, b], .36, .46)
    for u, d in ((-1.7, -2.4), (1.9, -2.4), (.1, -2.7)):  # three small trees on stems, bare
        g = h.ground(u, d)
        h.rod("vh_frames_small", (u, d, g - .1), (u, d, g + 1.0), .025, 5, "#6d5a47")
        clipped(h, "vh_hedge", u, d, g + 1.15, (.24, .24, .22), 3 + u)
    railing(h, (B + .55, -.1), (B + 4.0, -.45), 1.45)
    drive = [(B + .25, -8.2), (B + 4.1, -8.6), (B + 4.1, 2.5), (B + .25, 2.5)]
    h.pave(drive)
    h.export({"coversGone": [world(h, drive)], "clear": [world(h, [(G0 - .3, F1 - .4), (B + 4.2, F1 - .4), (B + 4.2, 0), (G0 - .3, 0)])],
              "boxesGone": [world(h, [(G0 - .3, F1 - .4), (B + 4.2, F1 - .4), (B + 4.2, 0), (G0 - .3, 0)])]})


# ======================================================================================================================
# 100. x 556, z -42: the long farmhouse joined to it, 30 m under one roof of new orange clay tiles: grey-buff brick, a row
# of small windows under the eaves with bluestone lintels, a front gable with the garage under it, a pale chimney with a
# cap at the far end.
def long_farm():
    h = Snapped("vh_long_farm", [564.65, -38.21], ([565.12, -36.9], [562.08, -45.38]), 0, {  # noqa: F405
        "vh_brick": {"texture": "nb_brick", "tint": "#cdc3ae", "normalScale": 1.0},
        "vh_roof": {"texture": "roof_tiles", "tint": "#f09a72", "normalScale": .7},
        **MATS})
    for c in ([564.65, -38.21], [546.5, -49.65]):
        also_replaces(h, c)
    far = min((p for p in VILLAGE["prisms"] if p["m"] == "nb_grey" and len(p["p"][0]) == 6  # noqa: F405
               and abs(h.local(p["p"][0][0])[0] + 10.92) < .3 and abs(h.local(p["p"][0][0])[1] - 13.38) < .3), key=lambda p: p["y0"])
    h.replaces.append(far["p"][0])
    GREY, ZINC, VERGE = "#3b3f43", "#8b9094", "#7d3f30"
    u_red, d_red = h.local(RED_FRONT[0])
    e = Vector(RED_FRONT[1]) - Vector(RED_FRONT[0])  # noqa: F405
    back_dir = Vector((e.y, -e.x)).normalized()  # noqa: F405  (along the neighbour's side wall)
    if back_dir.dot(h.depth) < 0:
        back_dir = -back_dir
    q = h.local(tuple(Vector(RED_FRONT[0]) + back_dir * 16))  # noqa: F405
    side = lambda d: u_red + (q[0] - u_red) * (d - d_red) / (q[1] - d_red)  # the neighbour's side wall at depth d
    U0, DB = -17.8, 9.2
    ES, K = 5.5, .98
    main = Roof([(U0 - .15, -.25), (side(-.25) - .02, -.25), (side(DB + .25) - .02, DB + .25), (U0 - .15, DB + .25)],  # noqa: F405
                [eave((0, -.25), (0, 1), ES, K), eave((0, DB + .25), (0, -1), ES, K)], under="#cfcbc2", edge=VERGE, board=.16)  # noqa: F405
    # The front gable: 3.4 m wide, 2.9 m before the front.
    w0, dw = h.local([563.63, -49.57])
    w1 = u_red - .02
    wm, WK, WE = (w0 + w1) / 2, 1.17, 3.3
    top = WE + WK * (wm - w0 + .12)
    wing = Roof([(w0 - .12, dw - .18), (w1 + .02, dw - .18), (w1 + .02, 1.2), (w0 - .12, 1.2)],  # noqa: F405
                [eave((w0 - .12, 0), (1, 0), WE, WK), eave((w1 + .12, 0), (-1, 0), WE, WK)], under="#cfcbc2", edge=VERGE, board=.16)  # noqa: F405
    body = [(U0, 0), (side(0), 0), (side(DB), DB), (U0, DB)]
    data = h.ring
    h.ring = body
    FR = dict(frame=GREY, reveal=.16, lintel=BLUESTONE)
    G = h.ground
    ops = [at((u, 0), 3.6, 1.1, 1.3, cols=2, **FR) for u in (-14.8, -9.9, -5.0, -1.0, 2.7)]
    ops += [at((7.35, 0), 4.0, .9, .9, **FR)]
    ops += [at((6.1, 0), .02, .95, 2.3, kind="door", panels="glass", door=GREY, sill=False, frame=GREY, reveal=.2, lintel=BLUESTONE),
            at((4.93, 0), 1.2, .6, .95, **FR), at((2.4, 0), .5, 1.5, 1.7, cols=2, **FR), at((-1.6, 0), .5, 1.5, 1.7, cols=2, **FR),
            at((-5.6, 0), .5, 1.5, 1.7, cols=2, **FR), at((-9.9, 0), .5, 1.1, 1.7, cols=2, **FR), at((-14.6, 0), .5, 1.5, 1.7, cols=2, **FR),
            at((U0, 3.0), 3.6, 1.0, 1.3, cols=2, **FR), at((U0, 6.2), 3.6, 1.0, 1.3, cols=2, **FR), at((U0, 4.6), 6.9, .9, 1.1, cols=2, **FR)]
    ops += [at((u, DB), 3.4, 1.1, 1.2, cols=2, **FR) for u in (-14.0, -8.5, -3.0, 2.5, 7.0)]
    walls = shell(h, [main], [], ops, [])
    W, N, T = h.wall((w0, dw), (w1, dw), top_over([wing], (w0, dw), (w1, dw)),  # noqa: F405
                     [op(wm - w0 + .1, 3.5, .8, 1.0, **FR), op(wm - w0 + .1, .02, 2.55, 2.2, kind="hole", reveal=.2, sill=False, lintel=BLUESTONE)], out=(0, -1))
    leaf(h, W, N, T, wm - w0 + .1 - 1.275, wm - w0 + .1 + 1.275, .02, 2.22, "#565b5f", .2, ribs=.44, rib_color="#484d51")
    h.wall((w0, dw), (w0, 0), top_over([wing], (w0 + .001, dw), (w0 + .001, 0)), (), out=(-1, 0))  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    draw_roofs(h, [wing])  # noqa: F405
    # The low back along the yard.
    back = [(U0 + .1, DB), (side(DB) - 2.2, DB), (side(DB) - 2.2, 13.3), (U0 + .1, 13.35)]
    annex(h, back, 2.55, ops=[at((-12.0, 13.35), .1, 2.4, 2.1, kind="garage", sill=False, door="#5b5f63"), at((-4.0, 13.3), .9, 1.6, 1.2, cols=2, **FR),
                              at((2.0, 13.3), .05, 1.0, 2.1, kind="door", door=GREY, sill=False)], skip=[(0, DB)])
    y = ES - .16
    h.gutter((U0 - .15, -.25, y), (side(-.25) - .02, -.25, y), (0, -1, 0), ZINC, down=[(U0 + .12, -.06, G(U0 + .1, 0)), (-7.4, -.06, G(-7.4, 0)), (4.0, -.06, G(4.0, 0))])
    h.gutter((U0 - .15, DB + .25, y), (side(DB + .25), DB + .25, y), (0, 1, 0), ZINC, down=[(U0 + .12, DB + .06, 2.6), (5.0, DB + .06, 2.6)])
    RY = ES + K * (DB / 2 + .25)
    h.box("vh_brick", -16.7, -15.9, DB / 2 - .4, DB / 2 + .4, RY - .8, RY + .75)
    h.box("vh_stone", -16.76, -15.84, DB / 2 - .46, DB / 2 + .46, RY + .75, RY + .82, "#8f8c86")
    for u in (-16.6, -16.0):
        for d in (DB / 2 - .3, DB / 2 + .3):
            h.box("vh_stone", u - .05, u + .05, d - .05, d + .05, RY + .82, RY + 1.0, "#8f8c86")
    h.box("vh_stone", -16.78, -15.82, DB / 2 - .48, DB / 2 + .48, RY + 1.0, RY + 1.06, "#6f6d69")
    # The part of the front that stands before the data's block stops a player too.
    h.block("nb_grey", [(U0, 0), (-10.9, 0), (-10.9, 1.1), (U0, 1.1)], h.foot, 3)
    print(f"{h.name}: the neighbour's front corner at u {u_red:.2f}, d {d_red:.2f}; the wing's u {w0:.2f}, d {dw:.2f}; top {top:.2f}; ridge {RY:.2f}")
    h.ring = data
    h.export()


# ======================================================================================================================
# 101. x 576, z 21: a rustic house of buff-brown brick under red-brown tiles: at the left a front gable over two arched
# garage doors in dark red; at the right the rooms along the lawn, the arched front door in a pale stone surround, a brick
# dormer over it, dark windows with white roller blinds; a cobbled drive, box edging, clipped shapes and a row of trees
# trained flat along the road.
def red_doors():
    h = Snapped("vh_red_doors", [571.3, 24.49], ([583.28, 30.09], [582.44, 23.15]), 0, {  # noqa: F405
        "vh_brick": {"texture": "nb_brick", "tint": "#b89a7e", "normalScale": .95},
        "vh_roof": {"texture": "roof_tiles", "tint": "#a3705f", "normalScale": .7},
        "vh_paving": {"texture": "pavers", "tint": "#8f8d86", "stretch": (.7, .7)},
        "vh_hedge": {"texture": "hedge", "tint": "#7f9c4e"},
        "vh_shrub_small": {"texture": "hedge", "tint": "#8b9a55"},
        **MATS})
    R = h.ring
    RED, DARK, STONE_, BROWN = "#5f2420", "#33261f", "#d8cdb6", "#4a2f27"
    EDGE, UNDER = "#6b463b", "#5a4438"
    DF, RD, RY = 1.02, 5.45, 7.9
    KF = (RY - 3.08) / (RD - .65)
    KB = (RY - 2.95) / (10.0 - RD)
    main = Roof([(-3.85, .65), (16.2, .65), (16.2, 10.0), (-3.85, 10.0)], [eave((0, .65), (0, 1), 3.08, KF), eave((0, 10.0), (0, -1), 2.95, KB)], under=UNDER, edge=EDGE, board=.18)  # noqa: F405
    KG = 1.09
    cross = Roof([(-3.92, -.35), (3.92, -.35), (3.92, 11.4), (-3.92, 11.4)], [eave((-3.92, 0), (1, 0), 3.1, KG), eave((3.92, 0), (-1, 0), 3.1, KG)], under=UNDER, edge=EDGE, board=.2)  # noqa: F405
    # The dormer: its face flush with the front wall, breaking the eaves.
    D0, D1, DY = 7.02, 8.42, 4.55
    DM = (D0 + D1) / 2
    KD = 1.15
    dtop = DY + KD * (D1 - DM + .14)
    dorm = Roof([(D0 - .14, .84), (D1 + .14, .84), (D1 + .14, .65 + (dtop - 3.08) / KF), (D0 - .14, .65 + (dtop - 3.08) / KF)],  # noqa: F405
                [eave((D0 - .14, 0), (1, 0), DY, KD), eave((D1 + .14, 0), (-1, 0), DY, KD)], under=UNDER, edge=EDGE, board=.14)  # noqa: F405
    main.cuts.append([(D0, .6), (D1, .6), (D1, DF + .02), (D0, DF + .02)])
    back = beyond(R, 9.67)
    FR = dict(frame=DARK, reveal=.15)
    ops = [at((-1.43, 0), .02, 2.42, 2.12, kind="hole", reveal=.24, sill=False), at((1.7, 0), .02, 2.42, 2.12, kind="hole", reveal=.24, sill=False),
           at((.05, 0), 3.72, 1.18, 1.3, cols=2, **FR),
           at((4.65, DF), .64, 1.2, 1.3, cols=2, box=True, **FR), at((10.86, DF), .64, 1.2, 1.3, cols=2, box=True, **FR), at((13.9, DF), .64, 1.2, 1.3, cols=2, box=True, **FR),
           at((6.49, DF), 1.12, .3, .8, sill=False, **FR), at((8.95, DF), 1.12, .3, .8, sill=False, **FR),
           at((7.72, DF), .08, .98, 2.05, kind="hole", arch=True, reveal=.3, sill=False),
           at((DM, DF), 3.62, .56, 1.05, arch=True, header=True, **FR),
           at((16.0, 3.4), .64, 1.2, 1.3, cols=2, **FR), at((16.0, 5.4), 4.2, 1.1, 1.2, cols=2, **FR), at((16.0, 7.6), .64, 1.2, 1.3, cols=2, **FR),
           at((-3.5, 5.5), 4.4, 1.1, 1.2, cols=2, **FR), at((-3.5, 8.6), 1.0, .9, 1.0, cols=2, **FR),
           at((0, 11.17), .05, 1.0, 2.1, kind="door", door=RED, sill=False), at((0, 11.17), 4.0, 1.1, 1.2, cols=2, **FR),
           at((8.0, 12.5), .1, 2.8, 2.15, cols=3, sill=False, **FR), at((12.0, 12.56), .7, 1.4, 1.3, cols=2, **FR)]
    walls = shell(h, [main, cross, dorm], [(back, 2.85)], ops, [])
    draw_roofs(h, [main, cross, dorm])  # noqa: F405
    flat = [p for p in back if p[0] > 3.4] if back else []
    if len(flat) > 2:
        flat_roof(h, flat, 2.85)
    front = lambda d: at_plane(main.planes[0], 0, d)
    dend = .65 + (DY - 3.08) / KF + .05
    for u, out in ((D0, (-1, 0)), (D1, (1, 0))):  # the dormer's cheeks
        h.wall((u, DF), (u, dend), DY + .1, (), bottom=[(0, front(DF) - .1), (dend - DF, front(dend) - .1)], out=out)
    # --- dressed ------------------------------------------------------------------------------------------------------
    (W, N, T), s = spot(R, walls, (0, 0))
    S = lambda u: s + u if T[0] > 0 else s - u
    for u in (-1.43, 1.7):
        a, b = sorted((S(u - 1.21), S(u + 1.21)))
        planks(h, W, N, T, a, b, .02, 2.14, RED, "#521a18", .24, step=.2)
        arch_head(h, W, N, T, a, b, 1.76, .38, .24, "vh_brick")
        h.wbox(W, N, T, "vh_stone", S(u) - .1, S(u) + .1, 2.1, 2.44, -.05, 0, STONE_)
    lantern = [(-.06 + .2, 1.85), (3.2, 1.85)]
    for u, y in lantern:
        lamp(h, W, N, T, S(u), y)  # noqa: F405
    header(h, W, N, T, S(.05), 1.18, 5.02, "#a98b70")
    for u, k in ((-3.5, 1), (3.5, -1)):  # the pale stones at the gable's shoulders
        a, b = sorted((S(u), S(u + .42 * k)))
        h.wbox(W, N, T, "vh_stone", a, b, 2.72, 3.02, -.04, 0, STONE_)
    (W, N, T), s = spot(R, walls, (7.72, DF))
    S = lambda u: s + (u - 7.72) if T[0] > 0 else s - (u - 7.72)
    a, b = sorted((S(7.23), S(8.21)))
    planks(h, W, N, T, a, b, .08, 2.13, RED, "#521a18", .3, step=.17, leaves=1)
    seg_arch(h, W, N, T, a, b, 2.13 - .49, .49, .2, "vh_stone", STONE_, steps=10, proud=.05)  # noqa: F405
    for x0, x1 in ((a - .2, a), (b, b + .2)):
        for k, (y0, y1) in enumerate(((.0, .42), (.42, .8), (.8, 1.24), (1.24, 1.64))):
            g = .05 if k % 2 == 0 else 0
            h.wbox(W, N, T, "vh_stone", x0 - (g if x0 < a else 0), x1 + (g if x0 >= a else 0), y0, y1, -.05, 0, STONE_)
    h.wbox(W, N, T, "vh_stone", a - .3, b + .3, h.foot, .08, -.5, .3, BLUESTONE)
    h.wbox(W, N, T, "vh_stone", S(7.72) - .16, S(7.72) + .16, 2.32, 2.62, -.07, 0, STONE_)
    for u in (4.65, 10.86, 13.9):
        header(h, W, N, T, S(u), 1.2, 1.94, "#a98b70")
        lo, hi = sorted((S(u - .52), S(u + .52)))
        h.wbox(W, N, T, "vh_trim", lo, hi, 1.42, 1.76, .06, .09, "#eeede8")  # the blind a third down
    y0 = 3.08 - .18
    for a, b in ((3.95, D0 - .02), (D1 + .02, 16.2)):
        h.gutter((a, .65, y0), (b, .65, y0), (0, -1, 0), BROWN, down=[(a + .15 if a < 5 else b - .3, DF - .06, 0)])
    h.gutter((-3.85, 10.0, 2.77), (16.2, 10.0, 2.77), (0, 1, 0), BROWN)
    h.chimney(-1.6, RD + .5, .6, .6, RY - 1.2, RY + .35, "vh_brick")
    h.chimney(14.4, RD + .3, .6, .6, RY - 1.0, RY + .35, "vh_brick")
    # --- the garden ---------------------------------------------------------------------------------------------------
    edge = [(3.6, -.6), (3.75, -4.5), (3.3, -9.5)]  # the drive's edge along the lawn, edged with box
    box_hedge(h, edge, .4, .42)
    box_hedge(h, [(4.0, -2.4), (6.7, -1.8), (6.8, .2)], .34, .36)
    box_hedge(h, [(8.7, .2), (8.9, -.5), (15.9, -.5)], .34, .36)
    for u, d, r, t in ((4.6, -.4, .32, 1.1), (6.2, -.5, .4, 1.5)):
        cone(h, u, d, r, t, u)
    for u, d, r in ((5.1, -1.2, .36), (5.7, -1.25, .3)):
        ball(h, u, d, r, u)
    g = h.ground(4.5, -4.2)
    h.rod("vh_frames_small", (4.5, -4.2, g - .1), (4.5, -4.2, g + 1.0), .05, 6, "#6b5c4c")
    clipped(h, "vh_shrub_small", 4.5, -4.2, g + 1.5, (.74, .74, .66), 2, square=.9, rings=8, steps=14)
    # The trees along the road, trained flat: stems a good two metres apart, each with a thin crown clipped at both sides.
    for i in range(7):
        u, d = 4.3 + 2.15 * i, -11.3 - .06 * i
        g = h.ground(u, d)
        h.rod("vh_frames_small", (u, d, g - .2), (u, d, g + 2.1), .075, 7, "#453d33")
        h.block("wood", [(u - .1, d - .1), (u + .1, d - .1), (u + .1, d + .1), (u - .1, d + .1)], g - .1, g + 2.2)
        clipped(h, "vh_shrub_small", u, d, g + 2.72, (1.06, .33, .82), 5 * i, square=.45, rings=8, steps=16, rough=.05)
    drive = [(-6.5, -13.6), (3.1, -13.9), (3.3, -9.5), (3.75, -4.5), (3.6, -.02), (-3.9, -.02), (-6.6, -1.2)]
    path = [(6.95, -2.0), (8.65, -2.0), (8.5, 1.0), (7.0, 1.0)]
    link = [(3.75, -3.4), (8.65, -3.0), (8.65, -2.0), (3.75, -2.75)]
    for ring in (drive, path, link):
        h.pave(ring)
    h.export({"coversGone": [world(h, [(-7.5, -14.2), (17.5, -14.2), (17.5, .9), (3.6, .9), (3.6, 0), (-7.5, 0)])], "clear": [world(h, [(-3.5, -13), (19.5, -13), (19.5, 1), (-3.5, 0)])]})


# ======================================================================================================================
# 102. x 561, z -138: a bungalow of long grey-brown bricks over a high foot, a low roof of tiles gone mossy; a broad
# chimney standing in the front wall and up through the eaves; the grey front door with side lights in a recess, two small
# windows at the left, one of four parts at the right; bluestone steps up to the door beside a raised bed edged with box.
def front_chimney():
    h = Snapped("vh_front_chimney", [565.84, -137.12], ([554.01, -145.22], [559.66, -129.09]), 0, {  # noqa: F405
        "vh_brick": {"texture": "nb_brick", "tint": "#93816f", "stretch": (1.4, 1), "normalScale": .9},
        "vh_roof": {"texture": "roof_tiles", "tint": "#7b6b52", "normalScale": .8},
        "vh_hedge": {"texture": "hedge", "tint": "#5a7040"},
        "vh_paving": {"texture": "pavers", "tint": "#a19687"},
        **MATS})
    R = h.ring
    GREY, DOOR, BLUE, DARK = "#74787b", "#7d8285", "#53585d", "#3a3d40"
    U, DB = 8.55, 8.5
    ES, RY = 2.92, 5.45
    K = (RY - ES) / (DB / 2 + .4)
    main = Roof([(-U - .2, -.4), (U + .25, -.4), (U + .25, DB + .4), (-U - .2, DB + .4)],  # noqa: F405
                [eave((0, -.4), (0, 1), ES, K), eave((0, DB + .4), (0, -1), ES, K)], under="#b9b2a4", edge="#e4e2db", board=.2)  # noqa: F405
    back = beyond(R, DB + .01)
    FL = .02
    FR = dict(frame=GREY, reveal=.14)
    ops = [at((-6.12, 0), .66, 1.42, 1.4, cols=2, **FR), at((-1.76, 0), .66, 1.42, 1.4, cols=2, **FR),
           at((1.55, 0), FL, 2.3, 2.4, kind="hole", reveal=.7, sill=False),
           at((6.74, 0), .24, 2.6, 1.82, cols=4, **FR),
           at((U, 2.6), .66, 1.2, 1.4, cols=2, **FR), at((U, 6.2), .66, 1.2, 1.4, cols=2, **FR),
           at((-U, 3.0), .66, 1.0, 1.4, cols=2, **FR), at((-U, 6.0), 1.1, .7, .9, **FR),
           at((-4.6, DB), .66, 1.4, 1.4, cols=2, **FR), at((-.6, DB), FL, 2.6, 2.1, cols=3, sill=False, **FR), at((6.2, 10.23), .66, 1.4, 1.4, cols=2, **FR)]
    walls = shell(h, [main], [(back, 2.5)] if len(back) > 2 else [], ops, [])
    draw_roofs(h, [main])  # noqa: F405
    if len(back) > 2:
        flat_roof(h, back, 2.5)
        h.wall((U, DB), (3.03, DB), wall_top([main], (U, DB), (3.03, DB)), (), bottom=2.45, out=(0, 1))
    (W, N, T), s = spot(R, walls, (0, 0))
    S = lambda u: s + u if T[0] > 0 else s - u
    def bx(mesh, a, b, y0, y1, d0, d1, c): h.wbox(W, N, T, mesh, *sorted((S(a), S(b))), y0, y1, d0, d1, c)  # noqa: E704
    # The recess: its back wall, the door between two narrow lights.
    D = .7
    bx("vh_brick", .4, 2.7, FL, 2.42, D, D + .05, None)
    bx("vh_trim", 1.12, 2.12, FL + .02, 2.12, D - .06, D, DOOR)
    for y0, y1 in ((.25, .95), (1.1, 1.95)):
        bx("vh_trim", 1.27, 1.97, y0, y1, D - .08, D - .06, "#868b8e")
    for a, b in ((.74, 1.06), (2.18, 2.5)):
        bx("vh_frames_small", a, b, FL + .02, 2.12, D - .05, D, GREY)
        x0, x1 = sorted((S(a + .05), S(b - .05)))
        h.poly("vh_glass", [W(x0, .12, D - .055), W(x1, .12, D - .055), W(x1, 2.05, D - .055), W(x0, 2.05, D - .055)], N)
    for u, w, y in ((-6.12, 1.42, 2.06), (-1.76, 1.42, 2.06), (1.55, 2.3, 2.42), (6.74, 2.6, 2.06)):
        header(h, W, N, T, S(u), w, y, "#857462")
    for u in (-.14, 3.2):
        bx("vh_metal_small", u - .07, u + .07, 1.72, 1.9, -.12, 0, "#26282b")
    # The chimney: a broad face in the wall, the stack through the eaves.
    bx("vh_brick", 3.72, 4.68, h.foot, 3.1, -.06, 0, None)
    h.box("vh_brick", 3.72, 4.68, -.06, .72, 2.6, 5.75)
    h.box("vh_stone", 3.66, 4.74, -.12, .78, 5.75, 5.83, DARK)
    h.box("vh_metal_small", 3.82, 4.2, .1, .5, 5.83, 6.25, "#1f2123")
    h.rod("vh_stone", (4.45, .3, 5.83), (4.45, .3, 6.12), .09, 8, "#2a2b2d")
    y = ES - .2
    for a, b in ((-U - .2, 3.7), (4.7, U + .25)):
        h.gutter((a, -.4, y), (b, -.4, y), (0, -1, 0), DARK, down=[(-U + .1 if a < 0 else U - .1, -.06, h.ground(-U + .1 if a < 0 else U - .1, 0))])
    h.gutter((-U - .2, DB + .4, y), (U + .25, DB + .4, y), (0, 1, 0), DARK)
    # --- the steps, the landing and the raised bed --------------------------------------------------------------------
    low = lambda ring: min(h.ground(u, d) for u, d in ring) - .25
    land = [(-.2, -1.3), (2.85, -1.3), (2.85, 0), (-.2, 0)]
    h.prism("vh_stone", land, low(land), FL - .02, BLUE)
    h.block("concrete", land, low(land), FL - .02)
    d = -1.3
    foot = h.ground(1.2, -3.4)
    n = max(2, round((FL - foot) / .15))
    for k in range(1, n):
        ring = [(-.2, d - .36), (2.6, d - .36), (2.6, d), (-.2, d)]
        t = FL - .02 - (FL - foot) * k / n
        h.prism("vh_stone", ring, low(ring), t, BLUE)
        h.box("vh_stone", -.24, 2.64, d - .39, d, t - .04, t + .005, "#666c71")
        h.block("concrete", ring, low(ring), t)
        d -= .36
    bed = [(2.85, -2.7), (8.9, -2.5), (8.9, -.12), (2.85, -.12)]
    BT = -.12
    h.prism("vh_stone", bed, low(bed), BT, BLUE, top=False)
    h.poly("vh_stone", [(u, dd, BT - .03) for u, dd in bed], (0, 0, 1), "#54432f")
    h.block("concrete", bed, low(bed), BT)
    for a, b in ((bed[0], bed[1]), (bed[1], bed[2]), (bed[0], bed[3])):
        h.seg("vh_stone", a, b, .26, BT - .05, BT + .03, "#6b7175")
        inn = lambda p: (max(3.12, min(8.62, p[0])), min(-.4, p[1] + .3))
        h.seg("vh_hedge", inn(a), inn(b), .34, BT - .05, BT + .36)
    for u, dd, r in ((4.4, -1.4, .24), (5.2, -1.1, .2), (7.0, -1.3, .26)):
        lumpy(h, "vh_hedge", u, dd, BT + r * .7, (r, r, r), u, rings=3, steps=7)
    box_hedge(h, [(-9.5, -13.9), (6.4, -13.9)], .8, 1.45, step=2.0)  # the tall hedge along the road
    print(f"{h.name}: {n} steps, ground before them {foot:.2f}")
    h.export()


# ======================================================================================================================
# 103. x 593, z 81: a long bungalow of pale buff-grey brick under one great hipped roof of glossy dark tiles, a second hip
# coming forward at the left; three tall windows with bars there, the dark entrance set back beside it, two dark brown
# garage doors at the right; before it clipped cones and balls of box along the path.
def topiary_hip():
    h = Snapped("vh_topiary_hip", [585.78, 69.26], ([600.73, 92.15], [599.6, 82.61]), 0, {  # noqa: F405
        "vh_brick": {"texture": "nb_brick", "tint": "#c3b29d", "normalScale": .55},
        "vh_roof": {"texture": "roof_tiles", "tint": "#34373c", "normalScale": .55, "rough": .55},
        "vh_hedge": {"texture": "hedge", "tint": "#5f8546"},
        "vh_gold": {"texture": "hedge", "tint": "#a8a650"},
        **MATS})
    R = h.ring
    DARK, BROWN, WHITE, ZINC = "#2d2826", "#3d2620", "#f1f0ec", "#868c90"
    ES, K, OV = 2.95, .8, .85
    main = Roof([(-4.8 - OV, 2.1 - OV), (19.8 + OV, 2.1 - OV), (19.8 + OV, 12.05 + OV), (-4.8 - OV, 12.05 + OV)],  # noqa: F405
                [eave((0, 2.1 - OV), (0, 1), ES, K), eave((0, 12.05 + OV), (0, -1), ES, K), eave((-4.8 - OV, 0), (1, 0), ES, K), eave((19.8 + OV, 0), (-1, 0), ES, K)],  # noqa: F405
                under="#d8d4ca", edge=ZINC, board=.12)
    wing = Roof([(-4.8 - OV, -OV), (4.8 + OV, -OV), (4.8 + OV, 8), (-4.8 - OV, 8)],  # noqa: F405
                [eave((0, -OV), (0, 1), ES, K), eave((-4.8 - OV, 0), (1, 0), ES, K), eave((4.8 + OV, 0), (-1, 0), ES, K)], under="#d8d4ca", edge=ZINC, board=.12)  # noqa: F405
    FR = dict(frame=DARK, reveal=.14)
    ops = [at((u, 0), .16, 1.4, 1.85, mun=(3, 1), cols=2, box=True, **FR) for u in (-2.95, .05, 3.1)]
    ops += [at((5.93, 2.88), .02, 1.9, 2.35, kind="hole", reveal=.25, sill=False),
            at((8.6, 2.0), .16, 1.4, 1.85, cols=2, **FR), at((12.4, 2.07), .16, 1.3, 1.85, mun=(3, 1), cols=2, box=True, **FR),
            at((15.2, 2.12), .02, 2.4, 2.02, kind="hole", reveal=.18, sill=False), at((18.2, 2.18), .02, 2.3, 2.02, kind="hole", reveal=.18, sill=False),
            at((-4.8, 3.2), .7, 1.4, 1.3, cols=2, **FR), at((-4.8, 8.2), .7, 1.4, 1.3, cols=2, **FR), at((19.8, 7.0), .9, 1.2, 1.1, cols=2, **FR),
            at((0, 11.94), .1, 3.0, 2.1, cols=3, sill=False, **FR), at((6.5, 12.0), .7, 1.6, 1.3, cols=2, **FR), at((12.5, 12.07), .7, 1.6, 1.3, cols=2, **FR)]
    walls = shell(h, [main, wing], [], ops, [])
    draw_roofs(h, [main, wing])  # noqa: F405
    (W, N, T), s = spot(R, walls, (5.93, 2.88))
    leaf(h, W, N, T, s - .95, s + .95, .02, 2.37, DARK, .25)
    h.wbox(W, N, T, "vh_trim", s - .48, s + .48, .04, 2.2, .14, .2, BROWN)
    for k in (-1, 1):
        a, b = sorted((s + k * .55, s + k * .88))
        h.poly("vh_glass", [W(a, .15, .2), W(b, .15, .2), W(b, 2.2, .2), W(a, 2.2, .2)], N)
    for k in range(4):
        h.wbox(W, N, T, "vh_frames_small", s - .36, s + .36, .22 + k * .5, .24 + k * .5 + .38, .125, .14, "#472d26")
    h.box("vh_stone", 4.85, 7.0, 1.7, 2.88, h.foot, .03, "#77756f")
    (W, N, T), s = spot(R, walls, (15.2, 2.12))
    for u, w in ((15.2, 2.4), (18.2, 2.3)):
        x = s + (u - 15.2) if T[0] > 0 else s - (u - 15.2)
        planks(h, W, N, T, x - w / 2, x + w / 2, .02, 2.04, BROWN, "#2a1814", .18, step=.2, leaves=1)
    x = s + (8.6 - 15.2) if T[0] > 0 else s - (8.6 - 15.2)
    h.wbox(W, N, T, "vh_trim", x - .64, x + .64, .3, 1.98, .06, .09, WHITE)  # one blind down
    y = ES - .12
    e0, e1, f0, f1 = -4.8 - OV, 19.8 + OV, -OV, 2.1 - OV
    G = h.ground
    h.gutter((e0, f0, y), (4.8 + OV, f0, y), (0, -1, 0), ZINC, down=[(-4.72, -.06, G(-4.7, 0)), (4.72, -.06, G(4.7, 0))])
    h.gutter((4.8 + OV, f1, y), (e1, f1, y), (0, -1, 0), ZINC, down=[(19.7, 2.1, G(19.7, 2))])
    h.gutter((e0, f0, y), (e0, 12.05 + OV, y), (-1, 0, 0), ZINC)
    h.gutter((e1, f1, y), (e1, 12.05 + OV, y), (1, 0, 0), ZINC)
    h.box("vh_brick", 1.45, 2.3, 3.6, 4.3, 5.2, 8.1)
    h.box("vh_stone", 1.39, 2.36, 3.54, 4.36, 8.1, 8.18, "#8f8c86")
    for u in (1.55, 2.2):
        h.box("vh_metal_small", u - .02, u + .02, 3.7, 4.2, 8.18, 8.42, "#33373a")
    for (a, ya), (b, yb) in zip(((1.35, 8.38), (1.62, 8.52), (2.13, 8.52)), ((1.62, 8.52), (2.13, 8.52), (2.4, 8.38))):  # its bent metal cap
        for side_ in (1, -1):
            h.poly("vh_metal_small", [(a, 3.55, ya), (b, 3.55, yb), (b, 4.35, yb), (a, 4.35, ya)], (0, 0, side_), "#3c4144")
    box_hedge(h, [(-9.5, -14.6), (11.2, -14.6)], .7, 1.0, step=2.6)  # the clipped hedge along the road
    # --- the clipped garden -------------------------------------------------------------------------------------------
    for u, d, r, t in ((-5.0, -1.7, .42, 1.55), (-2.0, -1.5, .4, 1.5), (1.3, -1.6, .4, 1.4), (5.2, -2.6, .55, 1.9), (7.9, -1.4, .45, 1.6), (9.3, -2.2, .5, 1.8),
                       (10.6, -.9, .42, 1.5), (12.2, -3.4, .62, 2.05), (12.4, -.8, .4, 1.4), (12.9, -5.0, .7, 2.3)):
        cone(h, u, d, r, t, u)
    for i, (u, d, r) in enumerate(((-4.1, -1.9, .5), (-3.2, -2.2, .42), (-2.9, -1.4, .38), (-1.1, -2.0, .46), (-.3, -1.5, .42), (.4, -2.3, .4), (2.2, -1.9, .48), (3.0, -1.4, .42),
                                   (3.6, -2.4, .46), (4.3, -1.7, .4), (9.0, -1.2, .4), (10.2, -2.6, .5), (11.3, -2.2, .48), (11.4, -4.2, .52), (12.6, -2.2, .44))):
        ball(h, u, d, r, i)
    for i, (u, d, r) in enumerate(((-3.6, -2.7, .26), (.9, -2.9, .25), (4.2, -3.0, .28), (8.6, -2.6, .34), (10.6, -3.7, .42), (11.9, -5.6, .36))):
        ball(h, u, d, r, i + .5, mesh="vh_gold")
    h.export({"clear": [world(h, [(-5.4, -5), (13.6, -6.5), (13.6, 2), (4.8, 2), (4.8, 0), (-5.4, 0)])]})


# ======================================================================================================================
# 104. x 611, z 108: a house of the seventies right on the pavement: at the right two storeys of cracked grey render under a
# brown fascia, its side gable hung with dark slates; at the left a steep roof standing out over the front on a post, dark
# boards under it, brown-red brick behind; one ochre band over two wide dark windows and a brick foot with flower boxes.
def ochre_band():
    h = Snapped("vh_ochre_band", [607.61, 104.81], ([623.39, 110.23], [621.6, 102.1]), 0, {  # noqa: F405
        "vh_brick": {"texture": "nb_brick", "tint": "#a5624b", "normalScale": 1.0},
        "vh_render": {"texture": "plaster", "tint": "#b7b3a6", "normalScale": 1.0},
        "vh_roof": {"texture": "roof_tiles", "tint": "#4b4947", "normalScale": .7},
        "vh_slate": {"texture": "roof_tiles", "tint": "#3f464e", "normalScale": .5},
        "vh_hedge": {"texture": "hedge", "tint": "#7b9a52"},
        "vh_shrub_small": {"texture": "hedge", "tint": "#7a4348"},
        "vh_paving": {"texture": "pavers", "tint": "#8f8c86"},
        **MATS})
    WOOD, DARK, OCHRE = "#4b3428", "#241f1d", "#cfa267"
    data = list(h.ring)
    UM, UR = -2.7, 4.16
    r7 = 4.16 + .36 * 7.2 / 14.25  # the right wall runs a little askew
    ring = [(-6.43, 0), (UM, 0), (UR, 0), (r7, 7.2), (4.52, 14.25), (4.9, 28.62), (-.72, 28.85), (-.91, 18.93), (-1.18, 11.23), (-3.21, 11.21), (-3.15, 8.37), (-7.98, 8.21), (-7.97, 3.91), (-6.43, 3.91)]
    h.ring = ring
    ES, RY = 5.38, 8.45
    K = (RY - ES) / 3.95
    main = Roof([(UM - .1, -.35), (UR + .08, -.35), (r7 + .1, 7.55), (UM - .1, 7.55)],  # noqa: F405
                [eave((0, -.35), (0, 1), ES, K), eave((0, 7.55), (0, -1), ES, K), eave((UM - .1, 0), (1, 0), ES, 1.15)], under=WOOD, edge=WOOD, board=.16)  # noqa: F405
    GK, GA, GY = 1.27, -4.36, 7.4  # the big gable: its pitch, its middle, its ridge
    F0 = -8.42
    big = Roof([(F0, -1.15), (UM + .45, -1.15), (UM + .45, 7.6), (F0, 7.6)],  # noqa: F405
               [eave((F0, 0), (1, 0), GY - GK * (GA - F0), GK), eave((UM + .45, 0), (-1, 0), GY - GK * (UM + .45 - GA), GK)], under="#33241d", edge=WOOD, board=.3)  # noqa: F405
    back = [(r7, 7.2), (4.52, 14.25), (4.9, 28.62), (-.72, 28.85), (-.91, 18.93), (-1.18, 11.23), (-3.21, 11.21), (-3.15, 8.37), (-7.98, 8.21), (-7.97, 7.2)]
    FR = dict(frame=DARK, reveal=.16)
    PH = .92  # the brick foot
    ops = [at((-4.55, 0), PH + .02, 3.5, 2.2, cols=3, transom=.5, sill=False, **FR), at((-3.42, 0), 4.3, 1.25, 1.05, cols=2, sill=False, **FR),
           at((-7.2, 3.91), 1.0, .8, 1.0, **FR), at((-6.43, 2.2), .05, 1.0, 2.15, kind="door", panels="glass", door="#4a3026", sill=False, frame=DARK, reveal=.14),
           at((-7.97, 6.0), .9, 1.2, 1.2, cols=2, **FR)]
    skips = [(1.0, 0), (r7 - .05, 3.6), (4.45, 11.0), (4.7, 21.0), (2.0, 28.75), (-.8, 24.0), (-1.05, 15.0), (-2.2, 11.22), (-3.18, 9.8), (-5.5, 8.29)]
    walls = shell(h, [big], [(back, 2.55)], ops, [], ring=ring, skip=skips)
    # The rendered part: its front, its side with the slates over 4.9 m, its back; the low parts behind.
    B1 = [op(-.1 - UM, PH + .02, 1.58, 2.2, cols=2, box=True, sill=False, **FR), op(-.02 - UM, 4.28, .95, .85, sill=False, **FR), op(2.68 - UM, 4.12, .98, .98, **FR)]
    Wf, Nf, Tf = h.wall((UM, 0), (UR, 0), top_over([main], (UM, 0), (UR, 0)), B1, mesh="vh_render", out=(0, -1))  # noqa: F405
    dress(h, Wf, Nf, Tf, B1)
    side = h.wall((UR, 0), (r7, 7.2), wall_top([main], (UR, 0), (r7, 7.2)), (), mesh="vh_slate", bands=[(4.88, "vh_render", None)], out=(1, 0))
    h.wbox(*side, "vh_metal_small", .2, 7.1, 4.84, 4.9, -.05, 0, "#565d63")
    h.wall((r7, 7.2), (UM, 7.2), top_over([main], (r7, 7.2), (UM, 7.2)), [], mesh="vh_render", bottom=2.4, out=(0, 1))  # noqa: F405
    h.wall((UM, 7.2), (UM, 0), top_over([main], (UM, 7.2), (UM, 0)), (), mesh="vh_render", bottom=3.6, out=(-1, 0))  # noqa: F405
    low = [at((4.45, 9.2), .8, 1.0, 1.2, box=True, **FR), at((4.7, 21.0), 1.2, 1.2, .8, cols=2, **FR), at((2.0, 28.75), .05, 2.4, 2.1, kind="garage", door="#8b8a84", sill=False),
           at((-.8, 24.0), 1.0, 1.4, 1.1, cols=2, **FR), at((-1.05, 15.0), .05, 1.0, 2.1, kind="door", door="#5a4438", sill=False), at((-5.5, 8.29), .9, 1.5, 1.2, cols=2, **FR)]
    shell(h, [], [(back, 2.55)], low, [], mesh="vh_render", ring=back, skip=[(0, 7.2), (-7.975, 7.7)])
    draw_roofs(h, [main, big])  # noqa: F405
    flat_roof(h, back, 2.55)
    # --- the front, dressed -------------------------------------------------------------------------------------------
    (W, N, T), s = spot(ring, walls, (-4.55, 0))
    S = lambda u: s + (u + 4.55) if T[0] > 0 else s - (u + 4.55)
    def bx(mesh, a, b, y0, y1, d0, d1, c): h.wbox(W, N, T, mesh, *sorted((S(a), S(b))), y0, y1, d0, d1, c)  # noqa: E704
    bx("vh_trim", UM - .1, UR + .14, 5.02, 5.42, -.42, 0, WOOD)  # the fascia of the rendered part
    bx("vh_metal_small", UM - .1, UR + .16, 5.4, 5.45, -.45, 0, "#6d6f70")
    bx("vh_trim", -6.5, .88, 3.16, 4.24, -.42, 0, OCHRE)
    bx("vh_metal_small", -6.54, .92, 4.24, 4.29, -.46, 0, "#4c4d4f")
    for u in (-5.3, -4.1, -2.7, -.95):
        bx("vh_frames_small", u - .006, u + .006, 3.17, 4.23, -.424, -.42, "#b98a47")
    bx("vh_brick", -6.46, .9, h.foot, PH - .05, -.2, 0, None)
    bx("vh_stone", -6.5, .94, PH - .05, PH + .02, -.28, .16, "#585c60")
    for i, u in enumerate((-5.95, -4.75, -3.5, -2.2, -1.0, .35)):  # the flower boxes
        bx("vh_frames_small", u - .27, u + .27, PH + .02, PH + .18, -.25, -.07, "#a4583a")
        p = W(S(u), 0, -.16)
        for k in range(3):
            lumpy(h, "vh_hedge", p[0] - .18 + .18 * k, p[1], PH + .24, (.13, .1, .11), i + k, rings=3, steps=6)
        for k in range(7):
            a = 2.4 * k + i
            x, y = p[0] + .22 * math.cos(a) * (k + 2) / 8, p[1] + .1 * math.sin(a)  # noqa: F405
            h.blob("vh_frames_small", x, y - .03, PH + .34 + .03 * (k % 3), (.045, .045, .04), rings=2, steps=5, color="#b3202c")
    # The gable's front board of dark planks under the verge, the post on its low wall, the paved entry.
    g = h.ground(-7.85, -.7)
    h.box("vh_trim", -7.93, -7.77, -.78, -.62, g - .1, GY - GK * (GA + 7.85) + .02, WOOD)
    h.box("vh_brick", -8.05, -7.65, -.95, 2.9, g - .3, g + .34)
    h.box("vh_stone", -8.09, -7.61, -.99, 2.94, g + .34, g + .4, "#585c60")
    h.block("nb_red", [(-8.05, -.95), (-7.65, -.95), (-7.65, 2.9), (-8.05, 2.9)], g - .3, g + .4)
    h.block("nb_red", [(-6.43, 0), (-4.1, 0), (-4.1, 1.2), (-6.43, 3.9)], h.foot, 3)
    h.pave([(-7.65, -1.3), (-6.46, -1.3), (-6.46, 3.9), (-7.65, 3.9)])
    h.rod("vh_metal_small", (UR + .07, -.12, h.ground(UR, 0)), (UR + .07, -.12, 5.1), .05, 7, "#2b2523")
    lane = [(4.75, .5), (5.05, 14.0)]
    box_hedge(h, lane, .6, .85, mesh="vh_shrub_small", step=2.2)
    h.ring = data
    h.export()


HOUSES = {"vh_red_oculus": red_oculus, "vh_low_cottage": low_cottage, "vh_red_gable": red_gable, "vh_long_farm": long_farm,
          "vh_red_doors": red_doors, "vh_front_chimney": front_chimney, "vh_topiary_hip": topiary_hip, "vh_ochre_band": ochre_band}
if __name__ == "__main__":  # tools/village_houses_b29.py takes the helpers from here without building these
    for _name, _build in HOUSES.items():
        if not ONLY or _name in ONLY:  # noqa: F405
            _build()
