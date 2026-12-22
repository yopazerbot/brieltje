"""Hand-made houses among the generated ones, package B31: twelve houses along the long street by the football ground.

  blender -b -P tools/village_houses_b31.py -- web/public/models [vh_farm_barn ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit (village_houses_kit.py) and
the helpers of village_houses_b28.py to _b30.py. A house is named by its spot in the model's metres, never by an address.

Each stands on its plan from the open data; its kind, colours and main openings were compared by eye with public street
pictures of August 2026, in which none of them is blurred. Where the data is older than a house, the pictures win. The
sides and backs that no picture shows are ours: openings of their kind, not a portrait. Nothing personal is modelled (no
number, name, letterbox, charger, vehicle, plate or business sign).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_b30 import *  # noqa: E402,F403  (the toolkit and the helpers; its own houses are not built)

IVY = {"texture": "hedge", "tint": "#7da24e"}
COBBLES = {"texture": "pavers", "tint": "#8b8780"}


# ======================================================================================================================
# Helpers of this package.
def ivy(h, w, s0, s1, bottom, top, seed, mesh="vh_ivy", holes=(), deep=.22, cell=.3):
    """Climbing green over a wall: a lumpy sheet from s0 to s1, its upper and lower edge ragged, open round `holes`
    (s0, s1, y0, y1). `bottom`, `top`: heights, or functions of s."""
    W, N, T = w
    f = lambda v: v if callable(v) else (lambda s: v)  # noqa: E731
    lo, hi = f(bottom), f(top)
    nx, ny = max(2, round((s1 - s0) / cell)), max(2, round((hi((s0 + s1) / 2) - lo((s0 + s1) / 2)) / cell))
    wob = lambda i, j, k: math.sin(2.1 * i + 1.3 * j + seed + k) * .5 + math.sin(.9 * i - 1.7 * j + 2 * seed + k) * .5  # noqa: E731,F405

    def P(i, j):
        s = s0 + (s1 - s0) * i / nx + (.07 * wob(i, j, 1) if 0 < i < nx else .05 * wob(i, j, 1))
        a, b = lo(s), hi(s)
        y = a + (b - a) * j / ny + (.12 * wob(i, j, 2) if j in (0, ny) else .06 * wob(i, j, 2))
        out = deep * (.75 + .45 * wob(i, j, 3)) * (.35 if i in (0, nx) or j in (0, ny) else 1)
        return s, y, out

    gone = lambda i, j: any(a - .02 < s0 + (s1 - s0) * (i + .5) / nx < b + .02 and c - .02 < lo(s0) + (hi(s0) - lo(s0)) * (j + .5) / ny < d + .02 for a, b, c, d in holes)  # noqa: E731
    for i in range(nx):
        for j in range(ny):
            if gone(i, j):
                continue
            q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
            lean = ((q[0][2] - q[1][2]) * 2, (q[0][2] - q[3][2]) * 2)
            for tri in ((0, 1, 2), (0, 2, 3)):
                h.poly(mesh, [W(q[k][0], q[k][1], -q[k][2]) for k in tri], tuple(N[k] + T[k] * lean[0] + (0, 0, 1)[k] * lean[1] for k in range(3)))
            for (a, b), edge, side in (((0, 1), j == 0 or gone(i, j - 1), (0, 0, -1)), ((3, 2), j == ny - 1 or gone(i, j + 1), (0, 0, 1)),
                                       ((0, 3), i == 0 or gone(i - 1, j), tuple(-v for v in T)), ((1, 2), i == nx - 1 or gone(i + 1, j), T)):
                if edge:  # the sheet's own thickness
                    h.poly(mesh, [W(q[a][0], q[a][1], -q[a][2]), W(q[b][0], q[b][1], -q[b][2]), W(q[b][0], q[b][1], 0), W(q[a][0], q[a][1], 0)], tuple(side))


def front_dormer(h, u, w, d, y0, top, rise, inv, face, frame, roof="vh_roof", over=.14, line="#c9c7c0"):
    """A dormer with a small gable on the front slope: its face at depth d, its walls from y0 to `top`, its ridge `rise`
    higher; `inv(y)`: the depth at which the slope has the height y."""
    a, b, tip, k = u - w / 2, u + w / 2, top + rise, rise / (w / 2)
    h.poly("vh_trim", [(a, d, y0), (b, d, y0), (b, d, top), (u, d, tip), (a, d, top)], (0, -1, 0), face)
    h.poly("vh_glass", [(a + .22, d - .012, y0 + .16), (b - .22, d - .012, y0 + .16), (b - .22, d - .012, top - .06), (a + .22, d - .012, top - .06)], (0, -1, 0))
    for u0, u1, ya, yb in ((a + .16, a + .23, y0 + .1, top), (b - .23, b - .16, y0 + .1, top), (u - .04, u + .04, y0 + .16, top - .06), (a + .16, b - .16, y0 + .1, y0 + .17), (a + .16, b - .16, top - .07, top)):
        h.box("vh_frames_small", u0, u1, d - .035, d + .02, ya, yb, frame)
    y = top + .16
    while y < tip - .15:  # the boards of its gable
        x = (tip - y) / k - .05
        h.box("vh_frames_small", u - x, u + x, d - .008, d, y - .006, y + .006, line)
        y += .17
    for uu, n in ((a, -1), (b, 1)):
        h.poly("vh_trim", [(uu, d, y0), (uu, d, top), (uu, inv(top), top), (uu, inv(y0), y0)], (n, 0, 0), face)
    for n in (-1, 1):
        e, ye = u + n * (w / 2 + over), top - k * over
        up = [(e, d - over, ye + .1), (u, d - over, tip + .1), (u, inv(tip + .1), tip + .1), (e, inv(ye + .1), ye + .1)]
        h.poly(roof, up, (n * k, 0, 1))
        dn = [(p[0], p[1], p[2] - .12) for p in up]
        h.poly("vh_trim", dn, (-n * k, 0, -1), frame)
        h.poly("vh_trim", [up[0], up[1], dn[1], dn[0]], (0, -1, 0), frame)
        h.poly("vh_trim", [up[0], up[3], dn[3], dn[0]], (n, 0, 0), frame)


def coping(h, w, pts, wide=.3, tall=.12, color="#cfccc4", mesh="vh_stone"):
    """A stone coping up a gable: along the points (s, y) on the wall's top, `wide` across it."""
    W, N, T = w
    for (sa, ya), (sb, yb) in zip(pts, pts[1:]):
        c = [W(sa, ya, -.06), W(sb, yb, -.06), W(sb, yb, wide - .06), W(sa, ya, wide - .06)]
        t = [(p[0], p[1], p[2] + tall) for p in c]
        slope = (yb - ya) / ((sb - sa) or 1)
        h.poly(mesh, t, tuple(-T[k] * slope + (0, 0, 1)[k] for k in range(3)), color)
        h.poly(mesh, [c[0], c[1], t[1], t[0]], N, color)
        h.poly(mesh, [c[3], c[2], t[2], t[3]], tuple(-v for v in N), color)
        for i, s in ((0, -1), (1, 1)):
            j = 3 - i
            h.poly(mesh, [c[i], c[j], t[j], t[i]], tuple(v * s for v in T), color)


def quoins(f, u, w, y0, y1, color="#d3cfc4", sill=True):
    """Blocks of pale stone, a long and a short one in turn, up both sides of an opening; its head and its sill."""
    n = max(3, round((y1 - y0) / .25))
    for i in range(n):
        a, b, x = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n, .24 if i % 2 else .13
        f.box("vh_stone", u - w / 2 - x, u - w / 2, a, b, -.025, 0, color)
        f.box("vh_stone", u + w / 2, u + w / 2 + x, a, b, -.025, 0, color)
    f.box("vh_stone", u - w / 2 - .16, u + w / 2 + .16, y1, y1 + .16, -.03, 0, color)
    if sill:
        f.box("vh_stone", u - w / 2 - .16, u + w / 2 + .16, y0 - .13, y0, -.09, 0, color)


def replaces_all(h, corner):
    """Hide every wall block and flat roof of the data that starts at this corner (`also_replaces` takes only the first)."""
    found = [p["p"][0] for p in VILLAGE["prisms"] if p["m"].startswith("nb_") and math.dist(p["p"][0][0], corner) < .03]  # noqa: F405
    if not found:
        raise ValueError(f"{h.name}: no block starts at {corner}; the data changed, review the house")
    h.replaces += [q for q in found if q not in h.replaces]


# ======================================================================================================================
# 133. x -225, z -968: the long barn of a white farm, its gable to the street: painted brick under red pantiles, a dark
# garage door under an old beam on the side of the yard.
def farm_barn():
    h = Snapped("vh_farm_barn", [-214.09, -956.5], ([-231.07, -982.04], [-236.09, -979.03]), 0, {  # noqa: F405
        "vh_brick": brick("#eae8e1", .8), "vh_roof": tiles("#d56a4a"), "vh_paving": COBBLES, "vh_shrub_small": {"texture": "hedge", "tint": "#6d8444"}, "vh_bloom_small": {"tint": "#a8423f"}, **MATS})  # noqa: F405
    ES, K = 3.35, 1.13
    L0, L1, R0, R1 = (-2.93, 0), (-3.88, 24.38), (2.93, 0), (2.77, 24.23)
    left, right = (.9992, .0389), (-1, -.0066)
    main = Roof([(-3.03, -.05), (3.03, -.05), (2.87, 24.4), (-3.99, 24.4)], [eave((-3.03, 0), left, ES - .1, K), eave((3.03, 0), right, ES - .1, K)], under="#5d5049", edge="#8a4632", board=.1)  # noqa: F405
    body = [L0, R0, R1, L1]
    FR = dict(frame="#4a4d50", reveal=.16)
    ops = [at((2.92, 2.35), .05, 2.6, 2.42, kind="hole", reveal=.22, sill=False), at((2.86, 11.0), .05, 1.1, 2.1, kind="door", door="#6b5642", sill=False), at((2.84, 14.5), 1.1, 1.3, 1.1, cols=2, **FR), at((2.8, 18.6), .05, 2.6, 2.3, kind="hole", reveal=.22, sill=False),  # noqa: F405
           at((-3.1, 4.5), 1.7, .8, .7, **FR), at((-3.3, 10.0), 1.7, .8, .7, **FR), at((-3.5, 15.5), 1.7, .8, .7, **FR), at((-3.7, 20.5), 1.7, .8, .7, **FR), at((0, 0), 5.0, .5, .75, kind="vent", reveal=.12)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.35, "vh_brick", "#8f8c85")], ring=body)  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (2.9, 3))  # noqa: F405
    leaf(h, *r.w, *r.span(1.05, 3.65), .05, 2.47, "#33373a", .22, ribs=.48, rib_color="#24272a")  # noqa: F405
    planks(h, *r.w, *r.span(17.3, 19.9), .05, 2.35, "#6b5642", "#4b3b2d", .22)  # noqa: F405
    r.box("vh_trim", .55, 4.2, 2.55, 2.8, -.05, 0, "#5a4838")
    f.box("vh_stone", -.35, .35, 4.88, 5.0, -.06, 0, "#b9b5ab")
    lamp(h, *f.w, f.S(-1.0), 2.75)  # noqa: F405
    lamp(h, *f.w, f.S(1.2), 2.75)  # noqa: F405
    coping(h, f.w, [(0, ES + .02), (2.93, ES + 2.93 * K + .02), (5.86, ES + .02)], wide=.2, tall=.09, color="#a14c35", mesh="vh_trim")
    h.gutter((3.06, 0, ES - .3), (2.9, 24.3, ES - .3), (1, 0, 0), "#4b4f52", down=[(2.99, .3, h.ground(2.9, 0)), (2.85, 23.8, h.ground(2.8, 23.8))])
    back = [L1, R1, (1.38, 26.07), (.32, 25.98), (-.06, 30.97), (-4.36, 30.64)]
    annex(h, back, 2.75, skip=[(0, 24.3)], coping="#8f8c85", ops=[at((.13, 28.5), .9, 1.4, 1.0, cols=2, **FR), at((-4.1, 27.5), .9, 1.4, 1.0, cols=2, **FR)])  # noqa: F405
    for i, u in enumerate((-2.2, -1.3, 1.9)):  # flowers in tubs along the foot
        g = h.ground(u, -.4)
        h.box("vh_stone", u - .24, u + .24, -.62, -.16, g - .05, g + .42, "#77736b", bottom=True)
        lumpy(h, "vh_shrub_small", u, -.39, g + .5, (.28, .26, .2), i + 2)  # noqa: F405
        for k in range(11):
            t, q = 2.4 * k + i, .27 * math.sqrt((k + .5) / 11)  # noqa: F405
            clipped(h, "vh_bloom_small", u + q * math.cos(t), -.39 + q * math.sin(t), g + .7 - 1.6 * q * q, (.055, .055, .045), k, rings=3, steps=5)  # noqa: F405
    h.export()


# ======================================================================================================================
# 134. x -236, z -961: the house of that farm: ivy over its whole front, white windows with bars, brown tiles with three
# roof windows; between it and the barn an arched gate of light boards under a small tiled roof, cobbles in front.
def ivy_front():
    h = Snapped("vh_ivy_front", [-231.77, -966.55], ([-236.36, -971.24], [-244.02, -967.0]), 0, {  # noqa: F405
        "vh_brick": brick("#eae8e1", .8), "vh_roof": tiles("#a9654c"), "vh_paving": COBBLES, "vh_ivy": IVY, "vh_hedge": HEDGE, "vh_grass_small": {"tint": "#7d8f4a"}, **MATS})  # noqa: F405
    U, DB, ES, K = 4.38, 7.06, 4.2, .95
    EDGE = dict(under="#d9d6cd", edge="#e2dfd6", board=.14)
    main = along_u(-U, U, 0, DB, ES, K, over=.2, verge=.1, **EDGE)  # noqa: F405
    wing = along_d(-2.66, U, DB, 18.3, 2.75, .6, over=.15, **EDGE)  # noqa: F405
    body = [(-U, 0), (U, 0), (U, DB), (-U, DB)]
    WF = dict(frame="#e9e7e1", reveal=.14)
    ops = [at((-2.3, 0), .06, 1.5, 2.3, cols=2, mun=(4, 4), sill=False, **WF), at((2.35, 0), .06, 1.3, 2.3, cols=2, mun=(4, 4), sill=False, **WF), at((-U, 3.5), 5.0, .9, 1.0, cols=2, **WF), at((U, 3.5), 5.2, .8, .9, **WF), at((-3.5, DB), .9, 1.0, 1.2, cols=2, **WF)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.25, "vh_brick", "#a9a69d")], ring=body)  # noqa: F405
    rear = [(-2.66, DB), (U, DB), (4.39, 18.27), (-2.66, 18.3)]
    shell(h, [wing], [], [at((4.38, 10), .9, 1.4, 1.2, cols=2, **WF), at((4.38, 14.5), .06, 1.0, 2.1, kind="door", panels="glass", door="#e4e2da", sill=False), at((-2.66, 14), .06, 2.2, 2.1, cols=2, sill=False, **WF), at((.8, 18.3), .9, 1.6, 1.2, cols=2, **WF)], [], ring=rear, skip=[(0, DB)])  # noqa: F405
    annex(h, [(-6.12, 6.33), (-U, 6.32), (-U, DB), (-2.66, DB), (-2.67, 11.51), (-6.12, 11.43)], 2.7, skip=[(-U, 6.7), (-3.5, DB), (-2.66, 9)], ops=[at((-6.12, 9), .9, 1.2, 1.1, cols=2, **WF)])  # noqa: F405
    # The gate: a white wall between the barn and the house, an arch in it, its own small roof.
    G0 = -8.62
    gate, cap = [(G0, .02), (-U, .02), (-U, .36), (G0, .36)], along_u(G0, -U, .02, .36, 2.95, .55, over=.2, verge=0, **EDGE)  # noqa: F405
    gw = shell(h, [cap], [], [at((-6.5, .02), .04, 3.5, 2.55, kind="hole", reveal=.2, sill=False), at((-6.5, .36), .04, 3.5, 2.55, kind="hole", reveal=.09, sill=False)], [], ring=gate, skip=[(G0, .2), (-U, .2)])  # noqa: F405
    draw_roofs(h, [main, wing, cap])  # noqa: F405
    for p, deep in (((-6.5, .02), .2), ((-6.5, .36), .09)):
        g = Face(h, gate, gw, p)  # noqa: F405
        a, b = g.span(-8.25, -4.75)
        planks(h, *g.w, a, b, .05, 2.55, "#b08a5c", "#8a693f", deep, step=.14)  # noqa: F405
        arch_head(h, *g.w, a, b, 1.95, .64, deep, "vh_brick", ring=.02, steps=12)  # noqa: F405
        for q in (.55, 1.75):
            for u0, u1 in ((-8.25, -7.6), (-5.4, -4.75)):
                g.box("vh_metal_small", u0, u1, q, q + .05, deep - .07, deep - .05, "#26282a")
    g0 = h.ground(-6.5, 0)
    h.block("nb_white", gate, g0 - .2, 3.2)
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (U, 3))  # noqa: F405
    s = lambda u: f.S(u)  # noqa: E731
    ivy(h, f.w, 0, 2 * U, lambda q: .12 if q < 8 else .4, 3.82, 3, holes=[(s(-3.12), s(-1.48), 0, 2.42), (s(1.62), s(3.08), 0, 2.42)])
    ivy(h, r.w, *r.span(-.02, .7), .3, 3.7, 7, deep=.16)
    for u, w, l in ((-2.6, 1.1, .85), (.55, .62, .62), (2.35, .66, .62)):
        skylight(h, main.planes[0], u, 1.0, w, l)  # noqa: F405
    eaves_gutters(h, -U, U, 0, DB, ES, K, "#7b8084", down=(4.25,), back=((-U + .2, h.ground(-U, DB)),))  # noqa: F405
    h.chimney(-3.9, 3.53, .55, .55, 7.2, 8.5, "vh_brick")
    clipped(h, "vh_ivy", -3.9, 3.53, 8.0, (.5, .5, .75), 4, square=.8, rough=.15)  # noqa: F405
    for u0, u1, seed in ((-4.35, -3.2, 1), (3.15, 4.7, 2)):  # shrubs in a low stone bed
        g = h.ground(u0, -.6)
        h.box("vh_stone", u0, u1, -1.05, -.02, g - .2, g + .38, "#7c776d", bottom=True)
        lumpy(h, "vh_hedge", (u0 + u1) / 2, -.5, g + 1.0, ((u1 - u0) * .55, .6, .8), seed)  # noqa: F405
    grasses(h, [(-.6, -.6), (-.1, -.7), (.4, -.6)], 1.15, 2)  # noqa: F405
    yard = [(-8.2, -6.0), (5.0, -6.0), (5.0, -.02), (-8.2, -.02)]
    h.pave(yard)
    gone = [world(h, yard)]  # noqa: F405
    h.export({"clear": gone, "coversGone": gone, "boxesGone": gone})


# ======================================================================================================================
# 135. x -243, z -957: a tall narrow house beside it: a front of cream painted brick, its bare brown-red gable to a yard
# of white gravel, orange tiles, a white panelled door; a low fence of concrete rails before a wild front garden.
def cream_front():
    h = Snapped("vh_cream_front", [-242.2, -954.77], ([-243.21, -964.11], [-248.23, -961.3]), 0, {  # noqa: F405
        "vh_brick": brick("#e4dcc6", .8), "vh_brick2": brick("#8d5f49"), "vh_roof": tiles("#d98050"), "vh_gravel": {"texture": "gravel", "tint": "#e2dfd7"}, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#8a7a45"}, **MATS})  # noqa: F405
    also_replaces(h, [-239.06, -956.69])  # noqa: F405
    U, DB, ES, K = 2.88, 8.5, 6.3, .97
    main = along_u(-U, U, 0, DB, ES, K, over=.18, verge=.1, under="#5b4a40", edge="#5b4a40", board=.16)  # noqa: F405
    body = [(-U, 0), (U, 0), (U, DB), (-U, DB)]
    WF = dict(frame="#e6e3db", reveal=.14)
    kept = []
    front = shell(h, [main], [], [at_with(kept, (-1.2, 0), .95, 1.25, 1.6, **WF), at((1.75, 0), .18, .95, 2.55, kind="hole", reveal=.2, sill=False), at((-1.15, 0), 3.7, 1.5, 1.4, cols=2, **WF), at((1.6, 0), 3.7, 1.1, 1.5, cols=2, box=True, **WF)],  # noqa: F405
                  [(.3, "vh_stone", "#8c8a84")], ring=body, skip=[(U, 4), (0, DB), (-U, 4)])
    sides = shell(h, [main], [], [at((U, 4.25), 7.6, .6, 1.0, **WF), at((-U, 5.5), 4.6, .8, 1.0, **WF), at((-1.0, DB), 4.2, 1.4, 1.3, cols=2, **WF), at((1.8, DB), .9, 1.0, 1.2, **WF)],  # noqa: F405
                  [(.3, "vh_stone", "#77746d")], mesh="vh_brick2", ring=body, skip=[(0, 0)])
    draw_roofs(h, [main])  # noqa: F405
    f, r = Face(h, body, front, (0, 0)), Face(h, body, sides, (U, 4))  # noqa: F405
    rolled(h, f.w, kept[0][1], .45)  # noqa: F405
    a, b = f.span(1.275, 2.225)
    leaf(h, *f.w, a, b, .18, 2.25, "#e3e0d8", .2)  # noqa: F405
    for y0, y1 in ((.35, .85), (1.0, 1.35), (1.5, 2.1)):
        for q in (0, 1):
            x = a + .1 + q * .4
            h.wbox(*f.w, "vh_frames_small", x, x + .34, y0, y1, .14, .155, "#c9c5ba")
    f.box("vh_glass", 1.3, 2.2, 2.32, 2.68, .16, .17)
    f.box("vh_trim", 1.275, 2.225, 2.25, 2.32, .1, .2, "#e3e0d8")
    f.box("vh_stone", 1.1, 2.4, h.foot, .18, -.35, 0, "#8c8a84")
    lamp(h, *f.w, f.S(1.75), 2.95)  # noqa: F405
    h.rod("vh_metal_small", (U + .1, 6.0, h.ground(U, 6)), (U + .1, 6.0, 8.2), .07, 8, "#a7aaab")
    eaves_gutters(h, -U, U, 0, DB, ES, K, "#6e7276", over=.18, down=(2.72,), back=((-2.6, h.ground(-2.6, DB)),))  # noqa: F405
    skylight(h, main.planes[0], -.8, 1.9, .8, 1.0)  # noqa: F405
    annex(h, [(-U, DB), (.8, DB), (.97, 19.93), (-2.87, 19.98)], 3.75, mesh="vh_brick2", skip=[(-1, DB)], ops=[at((.88, 11.5), .06, 1.0, 2.1, kind="door", panels="glass", door="#e4e2da", sill=False), at((.9, 15.5), .9, 1.6, 1.2, cols=2, **WF), at((-1, 19.95), .9, 1.4, 1.2, cols=2, **WF)])  # noqa: F405
    yard = [(3.05, -4.6), (7.6, -4.6), (7.6, 9.0), (3.05, 9.0)]
    h.pave(yard, mesh="vh_gravel")
    n = 5
    for i in range(n + 1):  # the fence of concrete rails
        u = -4.4 + 7.2 * i / n
        g = h.ground(u, -4.6)
        h.box("vh_stone", u - .09, u + .09, -4.7, -4.5, g - .2, g + .85, "#bdb8ab")
        if i < n:
            v = -4.4 + 7.2 * (i + 1) / n
            q = (g + h.ground(v, -4.6)) / 2
            h.seg("vh_stone", (u, -4.6), (v, -4.6), .08, q + .52, q + .72, "#bdb8ab")
    h.seg_block("nb_brown", (-4.4, -4.6), (2.8, -4.6), .16, h.ground(0, -4.6), h.ground(0, -4.6) + .85)
    for i, (u, d, r0, t, m) in enumerate(((-3.6, -3.3, .8, .7, "vh_shrub_small"), (-2.3, -2.6, .9, .85, "vh_hedge"), (-1.0, -3.4, .75, .5, "vh_shrub_small"), (.3, -2.9, .85, .6, "vh_hedge"), (1.0, -3.6, .6, .45, "vh_shrub_small"), (-3.4, -1.4, .7, .8, "vh_hedge"), (-.3, -1.4, .6, .5, "vh_hedge"))):
        lumpy(h, m, u, d, h.ground(u, d) + t * .55, (r0, r0 * .85, t), i)  # noqa: F405
    ring = world(h, yard)  # noqa: F405
    front_yard = world(h, [(-4.6, -4.9), (7.6, -4.9), (7.6, 0), (-4.6, 0)])  # noqa: F405
    h.export({"clear": [ring, front_yard], "coversGone": [ring, front_yard], "boxesGone": [ring, front_yard], "fencesGone": [front_yard]})


# ======================================================================================================================
# 136. x -227, z -1017: a white bungalow under black glazed hipped roofs: two wings forward, one with the garage, one with
# three narrow windows, and between them a porch wall of glass bricks that bulges toward the street round the front door.
def glass_porch():
    h = Snapped("vh_glass_porch", [-221.95, -1025.33], ([-228.81, -1005.32], [-215.06, -1017.65]), 0, {  # noqa: F405
        "vh_brick": brick("#d8d6d0", .7), "vh_roof": tiles("#33363b", 1.0), "vh_paving": SLABS, "vh_gravel": {"texture": "gravel", "tint": "#6d4c42"}, "vh_wire": {"texture": "gravel", "tint": "#787a7e"}, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    for c in ([-225.07, -1008.67], [-221.95, -1025.33], [-230.24, -1006.91]):  # the wings, the lower walls, two flat roofs at the sides
        replaces_all(h, c)
    h.replace_roof([-235.09, -1020.45])
    ES, K, DARK = 2.95, .5, "#2b2e32"
    EDGE = dict(under="#3a3c40", edge=DARK, board=.22)
    main = hipped(-9.23, 9.23, 3.0, 12.96, ES, K, over=.5, **EDGE)  # noqa: F405
    lw, rw = hipped(-9.23, -4.21, 0, 9, ES, K, over=.5, **EDGE), hipped(4.24, 9.23, 0, 9, ES, K, over=.5, **EDGE)  # noqa: F405
    ring = list(h.ring)
    arc = [q for q in ring if abs(q[0]) < 4.0 and q[1] < 4.6]
    FR = dict(frame=DARK, reveal=.12)
    ops = [at((-6.75, 0), .03, 2.45, 2.15, kind="hole", reveal=.14, sill=False), at((-4.22, 1.4), .3, .35, 2.2, sill=False, **FR), *[at((u, 0), .5, .52, 1.6, **FR) for u in (5.35, 6.3, 7.25)],  # noqa: F405
           at((-9.23, 3), .9, 1.0, 1.2, **FR), at((-9.23, 9.2), .9, 1.8, 1.3, cols=2, **FR), at((9.23, 2.6), .9, 1.6, 1.3, cols=2, **FR), at((9.23, 8), .9, 1.6, 1.3, cols=2, **FR), at((-6.5, 11.6), .06, 3.0, 2.2, cols=2, sill=False, **FR), at((6.5, 11.6), .06, 3.0, 2.2, cols=2, sill=False, **FR)]  # noqa: F405
    mids = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(ring, ring[1:]) if a in arc and b in arc]
    walls = shell(h, [main, lw, rw], [], ops, [(.22, "vh_stone", "#4a4d51")], ring=ring, skip=[(0, 12.96)], bottoms=[(m, 2.56) for m in mids])  # noqa: F405
    annex(h, [(-3.82, 12.96), (3.53, 12.96), (3.56, 15.46), (-3.77, 15.45)], 2.85, skip=[(0, 12.96)], coping=DARK, ops=[at((0, 15.45), .06, 5.2, 2.2, cols=4, sill=False, **FR)])  # noqa: F405
    draw_roofs(h, [main, lw, rw])  # noqa: F405
    for m in mids:  # the glass bricks, a dark sheet behind pale joints; the door where the arc comes furthest forward
        i, _, L = nearest_edge(ring, m)  # noqa: F405
        W, N, T = walls[i]
        h.wbox(W, N, T, "vh_stone", 0, L, h.foot, .12, 0, .2, "#4a4d51")
        if abs(m[0] + .38) < .3:
            h.wbox(W, N, T, "vh_trim", 0, L, .1, 2.56, .1, .14, "#26292d")
            h.wbox(W, N, T, "vh_glass", L * .62, L * .8, .5, 2.2, .085, .1)
            h.wbox(W, N, T, "vh_metal_small", .1, .14, .7, 1.5, .03, .06, "#b9bcbd")
            continue
        h.wbox(W, N, T, "vh_glass", 0, L, .12, 2.56, .06, .1)
        for k in range(5):
            s = L * k / 4
            h.wbox(W, N, T, "vh_frames_small", max(0, s - .012), min(L, s + .012), .12, 2.56, .045, .06, "#8d979b")
        for k in range(1, 11):
            y = .12 + 2.44 * k / 11
            h.wbox(W, N, T, "vh_frames_small", 0, L, y - .012, y + .012, .045, .06, "#8d979b")
    g = Face(h, ring, walls, (-6.75, 0))  # noqa: F405
    leaf(h, *g.w, *g.span(-7.975, -5.525), .03, 2.18, "#3a3e43", .14, ribs=.5, rib_color="#2a2d31")  # noqa: F405
    for a, b in ((-9.7, -3.75), (3.75, 9.7)):
        h.gutter((a, -.5, 2.5), (b, -.5, 2.5), (0, -1, 0), DARK, down=[(a + .55 if a < 0 else b - .55, -.06, h.ground(a, 0))])
    for u, s in ((-3.55, 1), (3.3, 2), (3.75, 5)):  # climbers at the ends of the arc
        lumpy(h, "vh_hedge", u, 3.55, h.ground(u, 3.5) + 1.25, (.42, .4, 1.25), s)  # noqa: F405
    bark, path = [[(-3.9, -6.6), (-1.0, -6.6), (-1.0, 2.9), (-3.9, 2.9)], [(.6, -6.6), (9.3, -6.6), (9.3, -.05), (3.9, -.05), (3.9, 2.9), (.6, 2.9)]], [(-1.0, -6.6), (.6, -6.6), (.6, 2.85), (-1.0, 2.95)]
    drive = [(-9.3, -6.6), (-3.9, -6.6), (-3.9, -.05), (-9.3, -.05)]
    for q in bark[:1] + [[(.6, -6.6), (9.3, -6.6), (9.3, -.05), (.6, -.05)], [(.6, -.05), (3.9, -.05), (3.9, 2.9), (.6, 2.9)]]:
        h.pave(q, mesh="vh_gravel")
    h.pave(path)
    h.pave(drive)
    for i, (u, d, r) in enumerate(((-2.5, -1.2, .45), (1.7, -2.4, .5), (2.4, 1.2, .4), (6.9, -2.6, .85), (8.7, -4.6, .9))):
        lumpy(h, "vh_hedge", u, d, h.ground(u, d) + r * .7, (r, r, r * .85), i)  # noqa: F405
    for u in (-3.4, 1.2):  # two large tubs by the street
        pot(h, u, -6.0, .32, .62, "#5f6266", .3, 3)  # noqa: F405
    gone = [world(h, [(-9.4, -6.8), (9.4, -6.8), (9.4, 0), (-9.4, 0)])]  # noqa: F405
    h.export({"clear": gone, "coversGone": gone, "boxesGone": gone, "fencesGone": gone})


# ======================================================================================================================
# 137. x -266, z -966: an old brick cottage on the corner under grey slates: pale stone blocks round its door and windows;
# a lower part beside it ends in a slanting gable along the street, with a stone coping and a door of its own.
def quoin_corner():
    h = Snapped("vh_quoin_corner", [-271.53, -970.1], ([-262.4, -973.08], [-260.45, -966.08]), 0, {  # noqa: F405
        "vh_brick": brick("#a57a62"), "vh_roof": tiles("#6d6a68", .5), "vh_slate": tiles("#4d5156", .5), "vh_paving": PAVERS, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    WINE, FRA = "#5c322d", "#bfc0c2"
    EDGE = dict(under="#5a4a42", edge=WINE, board=.12)
    main = along_u(-3.63, 3.6, 0, 7.13, 3.0, .92, over=.15, verge=.06, **EDGE)  # noqa: F405
    low = Roof([(-5.42, .75), (-3.5, .75), (-3.5, 9.05), (-10.16, 9.05), (-10.16, 8.75)], [eave((0, .75), (0, 1), 2.85, .74), eave((0, 9.05), (0, -1), 2.85, .74)], **EDGE)  # noqa: F405
    ring = [(-3.63, 0), (3.63, 0), (3.27, 7.13), (-3.63, 7.13)]
    FR = dict(frame=FRA, reveal=.15, sill=False)
    ops = [at((-1.95, 0), .75, 1.2, 1.3, **FR), at((2.15, 0), .75, 1.05, 1.25, **FR), at((.2, 0), .12, .95, 2.15, kind="door", panels="glass", door="#8d8f93", sill=False), at((3.45, 3.5), 3.7, .8, .9, **FR), at((3.45, 3.4), .8, 1.2, 1.2, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.18, "vh_brick", "#7d6a5d")], ring=ring, skip=[(-3.63, 3.5)])  # noqa: F405
    shell(h, [main], [], [], [], mesh="vh_slate", ring=ring, skip=[(0, 0), (3.45, 3.5), (0, 7.13)])  # noqa: F405
    side = [(-5.45, .9), (-3.63, .95), (-3.63, 8.91), (-10.21, 8.91)]
    sw = shell(h, [low], [], [at((-4.55, .93), 1.45, 1.15, .62, **FR), at((-8.3, 5.7), .1, .95, 2.1, kind="door", panels="glass", door="#8d8f93", sill=False), at((-6.5, 8.91), .9, 1.4, 1.1, cols=2, **FR)],  # noqa: F405
               [(.18, "vh_brick", "#7d6a5d")], ring=side, skip=[(-3.63, 5)])
    draw_roofs(h, [main, low])  # noqa: F405
    f, g, n = Face(h, ring, walls, (0, 0)), Face(h, side, sw, (-7.8, 4.9)), Face(h, side, sw, (-4.5, .92))  # noqa: F405
    quoins(f, -1.95, 1.2, .75, 2.05)
    quoins(f, 2.15, 1.05, .75, 2.0)
    quoins(f, .2, .95, .12, 2.27, sill=False)
    quoins(g, 5.7, .95 * abs(g.w[2][1]), .1, 2.2, sill=False)
    n.box("vh_stone", -5.2, -3.9, 1.32, 1.45, -.06, 0, "#d3cfc4")
    n.headers("#8f6550", (-4.55, 1.15, 2.05))
    L = math.dist((-5.45, .9), (-10.21, 8.91))  # noqa: F405
    s0 = g.S(.9)
    d = 1 if s0 < L / 2 else -1
    pts = sorted([(s0, 2.9), (s0 + d * L / 2, 2.9 + 4.0 * .74), (s0 + d * L, 2.9)])
    coping(h, g.w, pts, wide=.36, tall=.34)
    h.chimney(-3.25, 3.56, .75, .55, 5.6, 7.35, "vh_brick", cap="#6f665e")
    skylight(h, main.planes[0], 1.0, 1.7, .75, .75)  # noqa: F405
    eaves_gutters(h, -3.6, 3.6, 0, 7.13, 3.0, .92, WINE, over=.15, down=(-3.5,), back=((3.0, h.ground(3, 7)),))  # noqa: F405
    h.gutter((-5.4, .75, 2.68), (-3.7, .75, 2.68), (0, -1, 0), WINE, down=[(-5.3, .85, h.ground(-5.3, .8))])
    annex(h, [(-3.63, 7.1), (3.27, 7.06), (3.21, 9.59), (-3.63, 9.67)], 2.85, skip=[(0, 7.1)], ops=[at((.5, 9.6), .06, 1.8, 2.1, cols=2, frame=FRA, sill=False), at((3.24, 8.3), 1.0, .9, 1.0, frame=FRA)])  # noqa: F405
    lumpy(h, "vh_hedge", -4.3, .3, h.ground(-4.3, .3) + .55, (.6, .45, .7), 4)  # noqa: F405
    f.box("vh_stone", -.55, .95, h.foot, .1, -.45, 0, "#8c8a84")
    slab = [(-3.6, -1.3), (3.9, -1.3), (3.9, -.02), (-3.6, -.02)]
    h.pave(slab)
    gone = [world(h, slab)]  # noqa: F405
    h.export({"clear": gone, "boxesGone": gone})


# ======================================================================================================================
# 138. x -271, z -932: a long orange-red brick house under black tiles, a pointed gable right over its oak front door, cream
# boards along the eaves, solar panels, a golden privet hedge in front.
def pointed_gable():
    h = Snapped("vh_pointed_gable", [-264.11, -932.72], ([-267.9, -939.69], [-279.21, -931.42]), 0, {  # noqa: F405
        "vh_brick": brick("#b26a50"), "vh_render": render("#a9a398"), "vh_roof": tiles("#35383d", 1.0), "vh_paving": SLABS, "vh_hedge": {"texture": "hedge", "tint": "#c9c55c"}, **MATS})  # noqa: F405
    ES, K, KG, CREAM, BLACK_ = 3.45, .95, 1.72, "#c2ae88", "#26282b"
    EDGE = dict(under=CREAM, edge=CREAM, board=.24)
    main = Roof([(-7.2, -.28), (7.1, -.28), (6.85, 8.1), (-6.05, 8.1)], [eave((0, -.28), (0, 1), ES - .28 * K, K), eave((0, 8.1), (0, -1), ES - .28 * K, K)], **EDGE)  # noqa: F405
    C, H_ = -.2, 2.35
    gable = Roof([(C - H_ - .16, -.32), (C + H_ + .16, -.32), (C + H_ + .16, 4.4), (C - H_ - .16, 4.4)], [eave((C - H_ - .16, 0), (1, 0), ES - .5, KG), eave((C + H_ + .16, 0), (-1, 0), ES - .5, KG)], **EDGE)  # noqa: F405
    body = [(-7.01, 0), (7.01, 0), (6.75, 7.85), (-5.95, 7.86)]
    FR = dict(frame=BLACK_, reveal=.13)
    ops = [at((-5.5, 0), .95, .95, 1.35, **FR), at((-2.65, 0), .95, 1.7, 1.35, cols=2, **FR), at((-.1, 0), .15, 1.05, 2.15, kind="hole", reveal=.2, sill=False), at((3.5, 0), .95, 2.9, 1.35, cols=2, **FR), at((C, 0), 4.3, .95, 1.3, **FR)]  # noqa: F405
    front = shell(h, [main, gable], [], ops, [(.22, "vh_stone", "#6f6a62")], ring=body, skip=[(6.9, 4), (-6.5, 4), (0, 7.86)])  # noqa: F405
    shell(h, [main], [], [at((6.88, 3.9), 4.4, 1.0, 1.1, **FR), at((-6.48, 3.9), 4.4, 1.0, 1.1, **FR), at((-4, 7.86), .9, 1.6, 1.2, cols=2, **FR), at((3, 7.86), .06, 2.6, 2.15, cols=2, sill=False, **FR)], [], mesh="vh_render", ring=body, skip=[(0, 0)])  # noqa: F405
    draw_roofs(h, [main, gable])  # noqa: F405
    f = Face(h, body, front, (0, 0))  # noqa: F405
    f.headers("#9c5a43", (-5.5, .95, 2.3), (-2.65, 1.7, 2.3), (-.1, 1.05, 2.3), (3.5, 2.9, 2.3), (C, .95, 5.6))
    for u, w in ((-5.5, .95), (-2.65, 1.7), (3.5, 2.9)):
        f.box("vh_stone", u - w / 2 - .06, u + w / 2 + .06, .87, .95, -.07, 0, "#55585b")
    a, b = f.span(-.625, .425)
    planks(h, *f.w, a, b, .15, 2.3, "#9a6335", "#6d4424", .2, step=.2, leaves=1)  # noqa: F405
    m = (a + b) / 2
    h.wbox(*f.w, "vh_glass", m - .16, m + .16, 1.2, 1.95, .14, .152)
    for k in range(4):
        h.wbox(*f.w, "vh_metal_small", m - .16, m + .16, 1.26 + .2 * k, 1.29 + .2 * k, .12, .14, "#22211f")
    f.box("vh_stone", -.9, .7, h.foot, .15, -.4, 0, "#77736b")
    lamp(h, *f.w, f.S(-.1), 2.75)  # noqa: F405
    solar(h, main.planes[0], -6.5, -4.9, .7, 2.9, 1, 2)  # noqa: F405
    solar(h, main.planes[0], -4.0, -2.35, 1.2, 3.0, 2, 1)  # noqa: F405
    skylight(h, main.planes[0], -4.45, 1.5, .6, .8)  # noqa: F405
    skylight(h, main.planes[0], 4.0, 1.8, 1.0, .85)  # noqa: F405
    h.rod("vh_metal_small", (-3.6, 3.3, 6.2), (-3.6, 3.3, 8.0), .1, 10, "#b3b6b7")
    h.rod("vh_metal_small", (-3.6, 3.3, 8.02), (-3.6, 3.3, 8.12), .16, 10, "#b3b6b7")
    for a, b, u in ((-7.1, C - H_ - .2, -6.9), (C + H_ + .2, 7.0, 6.9)):
        h.gutter((a, -.3, ES - .28 * K - .2), (b, -.3, ES - .28 * K - .2), (0, -1, 0), "#6f6659", down=[(u, -.06, h.ground(u, 0))])
    box_hedge(h, [(-7.0, -2.3), (-1.1, -2.3)], .8, 1.15, step=1.4)  # noqa: F405
    box_hedge(h, [(.9, -2.3), (6.9, -2.3)], .8, 1.15, step=1.4)  # noqa: F405
    path = [(-.95, -2.9), (.75, -2.9), (.75, -.02), (-.95, -.02)]
    h.pave(path)
    gone = [world(h, [(-7.3, -2.9), (7.3, -2.9), (7.3, 0), (-7.3, 0)])]  # noqa: F405
    h.export({"clear": [world(h, path)], "coversGone": gone, "boxesGone": gone, "fencesGone": gone})  # noqa: F405


# ======================================================================================================================
# 139. x -283, z -917: a tall plain house of long pale grey bricks under a brown-grey roof, anthracite windows with their
# shutter boxes on the face, a wide front door between two strips of frosted glass, a terrace of bluestone.
def grey_slab():
    h = Snapped("vh_grey_slab", [-290.23, -917.48], ([-282.77, -925.41], [-290.23, -917.48]), 0, {  # noqa: F405
        "vh_brick": {**brick("#cbc6bc"), "stretch": (1.7, .85)}, "vh_roof": tiles("#5a5349"), "vh_paving": PAVERS, "vh_grass_small": {"tint": "#a8915f"}, **MATS})  # noqa: F405
    also_replaces(h, [-278.82, -915.45])  # noqa: F405
    U, DB, ES, K, GREY = 5.45, 9.6, 6.3, .94, "#33363b"
    main = along_u(-U, U, 0, DB, ES, K, over=.12, verge=.05, under=GREY, edge=GREY, board=.14)  # noqa: F405
    body = [(-U, 0), (U, 0), (5.47, DB), (-U, DB)]
    FR = dict(frame=GREY, reveal=.12)
    ops = [at((-2.65, 0), 1.6, 1.6, .95, **FR), at((2.9, 0), .28, 2.1, 2.25, kind="hole", reveal=.16, sill=False), at((-2.5, 0), 4.3, 1.6, 1.0, cols=2, **FR), at((.65, 0), 4.3, .85, 1.0, **FR), at((2.9, 0), 4.3, 2.05, .95, cols=3, **FR),  # noqa: F405
           at((5.46, 4.0), 7.7, 1.1, 1.1, **FR), at((5.46, 5.6), 7.7, 1.1, 1.1, **FR), at((5.46, 6.4), 4.3, 1.7, .95, cols=2, **FR), at((5.46, 3.5), 1.5, .45, 1.0, **FR), at((5.46, 6.4), 1.6, 1.7, .9, cols=2, **FR),  # noqa: F405
           at((-U, 3.0), 4.3, .9, 1.0, **FR), at((-U, 6.8), 1.6, 1.2, .9, **FR), at((-3.2, DB), 4.3, 1.6, 1.2, cols=2, **FR), at((-3.2, DB), .06, 2.6, 2.2, cols=2, sill=False, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.12, "vh_stone", "#6c6e70")], ring=body)  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    annex(h, [(-.88, DB), (5.47, DB), (5.5, 12.48), (-.85, 12.54)], 6.0, skip=[(2, DB)], coping=GREY, ops=[at((2.3, 12.5), .06, 4.6, 2.3, cols=3, sill=False, **FR), at((2.3, 12.5), 3.9, 2.6, 1.3, cols=2, **FR)])  # noqa: F405
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (5.46, 5))  # noqa: F405
    for g, u, w, y in ((f, -2.5, 1.6, 5.3), (f, 2.9, 2.05, 5.25), (r, 6.4, 1.7, 5.25), (r, 4.0, 1.1, 8.8), (r, 5.6, 1.1, 8.8)):
        g.box("vh_trim", u - w / 2 - .05, u + w / 2 + .05, y - .02, y + .13, -.1, 0, GREY)
    f.box("vh_trim", 2.38, 3.42, .28, 2.5, .08, .12, "#4a4d58")
    for a, b in ((1.87, 2.36), (3.44, 3.93)):
        f.box("vh_trim", a, b, .32, 2.5, .12, .14, "#98a3a5")
        for y in (.3, 1.0, 1.72, 2.46):
            f.box("vh_frames_small", a, b, y, y + .05, .07, .12, GREY)
    for u in (1.86, 2.36, 3.4, 3.9):
        f.box("vh_frames_small", u - .02, u + .05, .28, 2.53, .06, .12, GREY)
    f.box("vh_metal_small", 2.5, 2.54, .9, 1.9, .03, .06, "#c0c2c2")
    eaves_gutters(h, -U, U, 0, DB, ES, K, "#4d5155", over=.12, down=(-5.3,), back=((5.0, h.ground(5, DB)),))  # noqa: F405
    for u in (.9, 3.2):
        h.rod("vh_metal_small", (u, 4.4, 10.3), (u, 4.4, 11.25), .1, 8, "#33363b")
        h.rod("vh_metal_small", (u, 4.4, 11.25), (u, 4.4, 11.4), .16, 8, "#33363b")
    skylight(h, main.planes[0], -3.2, 2.9, 1.0, .9)  # noqa: F405
    g0 = h.ground(0, -.8)
    h.box("vh_stone", -5.4, 5.4, -1.6, 0, g0 - .5, g0 + .1, "#6c7074", bottom=False)
    h.box("vh_stone", 1.2, 4.6, -1.0, 0, g0 + .1, g0 + .25, "#747a7e", bottom=False)
    for i, u in enumerate((-4.2, -1.2, 4.9)):
        grasses(h, [(u, -1.2), (u + .3, -1.05), (u + .1, -1.4)], .85, i)  # noqa: F405
    side = [(5.65, -3.5), (9.4, -3.5), (9.4, 9.0), (5.65, 9.0)]
    h.pave(side)
    gone = [world(h, [(-5.6, -1.8), (5.6, -1.8), (5.6, 0), (-5.6, 0)]), world(h, side)]  # noqa: F405
    h.export({"clear": gone, "coversGone": gone, "boxesGone": gone, "fencesGone": gone})


# ======================================================================================================================
# 140. x -141, z -1052: the long brick house on the corner by the side street: four white dormers in a row under orange
# pantiles, white doors along the pavement, one gable of white boards and one of black ribs, a workshop of grey blocks behind.
def four_dormers():
    h = Snapped("vh_four_dormers", [-145.4, -1043.43], ([-137.56, -1063.17], [-151.4, -1055.3]), 0, {  # noqa: F405
        "vh_brick": brick("#b79a85"), "vh_block": {**brick("#8b8984", .8), "stretch": (2.2, 2.7)}, "vh_brick2": brick("#c2ae90"), "vh_brick3": brick("#b0604a"), "vh_clad": RIBS, "vh_sheet": {"texture": "cladding", "tint": "#4d5256", "stretch": (2, 1)},  # noqa: F405
        "vh_roof": tiles("#d98050"), "vh_paving": PAVERS, "vh_wire": {"texture": "gravel", "tint": "#6a6d71"}, **MATS})  # noqa: F405
    A, U, DB, ES, K, WOOD, WHITE_ = -5.2, 7.96, 7.2, 3.6, .97, "#5d4633", "#dedcd5"
    EDGE = dict(under=WOOD, edge=WOOD, board=.26)
    main = along_u(A, U, 0, DB, ES, K, over=.38, verge=.05, **EDGE)  # noqa: F405
    wall_l = (.9962, .0866)  # the workshop's wall leans away from the front's right angle
    shed = Roof([(-8.1, -.12), (A, -.12), (A, 17.3), (-9.62, 17.3)], [eave((-8.1, 0), wall_l, 2.72, .26)], under="#6b6e70", edge="#8a8d8f", board=.12, mesh="vh_sheet")  # noqa: F405
    slide = Roof([(3.0, 7.0), (8.45, 7.0), (8.45, 11.2), (3.0, 11.2)], [(ES + .05 + .5 * DB - .05, 0, -.5)], **EDGE)  # noqa: F405
    body = [(A, 0), (U, 0), (U, DB), (A, DB)]
    WF = dict(frame="#e4e2da", reveal=.13)
    kept = []
    ops = [at((-3.1, 0), .04, 2.5, 2.15, kind="hole", reveal=.14, sill=False), at((-.65, 0), .06, 1.0, 2.15, kind="door", panels="glass", door=WHITE_, sill=False), at_with(kept, (1.9, 0), .85, 1.5, 1.35, cols=2, **WF), at_with(kept, (5.3, 0), .85, 1.9, 1.35, cols=2, **WF)]  # noqa: F405
    front = shell(h, [main], [], ops, [(.2, "vh_brick", "#8f7767")], ring=body, skip=[(A, 3), (U, 3), (0, DB)])  # noqa: F405
    white = shell(h, [main], [], [], [], mesh="vh_plaster", ring=body, skip=[(0, 0), (U, 3), (0, DB)], bottoms=[((A, 3), 2.6)])  # noqa: F405
    h.meshes["vh_plaster"] = render("#cfcec9")  # noqa: F405
    shell(h, [main], [], [at((U, 5.2), 1.0, 1.1, 1.1, frame=WHITE_, reveal=.1)], [(ES + .1, "vh_clad", None), (9, "vh_plaster2", None)], mesh="vh_clad", ring=body, skip=[(0, 0), (A, 3), (0, DB)])  # noqa: F405
    h.meshes["vh_plaster2"] = {"texture": "cladding", "tint": "#2b2623", "stretch": (1, 1)}
    left = [(-7.96, 0), (A, 0), (A, 7.2), (A, 10.6), (-4.74, 10.64), (-5.34, 11.71), (-5.57, 17.27), (-9.46, 17.25)]
    low = [at((-6.55, 0), .04, 2.35, 2.2, kind="hole", reveal=.14, sill=False)]  # noqa: F405
    fw = shell(h, [shed], [], low, [(.2, "vh_brick", "#8f7767")], ring=left, skip=[(A, 3), (A, 9), (-5, 10.6), (-5, 11.2), (-5.5, 14), (-7.5, 17.26), (-8.7, 8)])  # noqa: F405
    BR = dict(frame="#6a4a38", reveal=.12, cols=2)
    shell(h, [shed], [], [at((-8.2, 3.2), 1.25, 1.5, .95, **BR), at((-8.5, 6.6), 1.25, 1.5, .95, **BR), at((-8.8, 10.0), 1.25, 1.5, .95, **BR), at((-9.2, 14.6), .06, 2.4, 2.2, kind="garage", door="#8b8f8f", sill=False)], [], mesh="vh_block", ring=left, skip=[(-6.5, 0), (A, 3), (A, 9)])  # noqa: F405
    draw_roofs(h, [main, shed, slide])  # noqa: F405
    shell(h, [slide], [], [at((8.4, 9.3), 1.0, .8, .9, frame=WHITE_, reveal=.1)], [], mesh="vh_clad", ring=[(3.0, 7.2), (7.96, 7.2), (8.39, 7.22), (8.41, 11.06), (3.0, 11.06)], skip=[(5, 7.2), (8.2, 7.21), (3.0, 9)])  # noqa: F405
    f, g, w = Face(h, body, front, (0, 0)), Face(h, left, fw, (-6.5, 0)), Face(h, body, white, (A, 3))  # noqa: F405
    y = 3.4
    while y < ES + K * DB / 2 - .15:  # the white gable's boards
        x = max(0, (y - ES) / K)
        w.box("vh_frames_small", x + .05, DB - x - .05, y - .008, y + .008, -.01, 0, "#a5a5a1")
        y += .26
    for q, a, bb, top, n in ((f, -4.35, -1.85, 2.19, 4), (g, -7.725, -5.375, 2.24, 3)):  # folding doors of white boards
        s0, s1 = q.span(a, bb)
        planks(h, *q.w, s0, s1, .05, top, WHITE_, "#a9a8a2", .14, step=(bb - a) / n, leaves=2)  # noqa: F405
    for u in (-3.72, -2.48):
        f.box("vh_glass", u - .36, u + .36, 1.45, 1.95, .078, .09)
    rolled(h, f.w, kept[0][1], .95)  # noqa: F405
    rolled(h, f.w, kept[1][1], .95)  # noqa: F405
    f.headers("#a0846f", (-3.1, 2.5, 2.2), (-.65, 1.0, 2.22), (1.9, 1.5, 2.2), (5.3, 1.9, 2.2))
    lamp(h, *f.w, f.S(.35), 1.95)  # noqa: F405
    f.box("vh_trim", A, U, ES - .32, ES - .12, -.3, 0, WOOD)
    inv = lambda q: (q - ES) / K  # noqa: E731
    for u in (-3.55, -.3, 2.95, 6.2):
        front_dormer(h, u, 1.95, .1, ES + .12, 4.95, .85, inv, WHITE_, "#e8e6df")
    h.chimney(6.9, 3.6, .8, .6, 6.6, 8.3, "vh_brick", cap="#3f3d3b")
    h.gutter((A, -.4, ES - .55), (U, -.4, ES - .55), (0, -1, 0), "#8a8d8f", down=[(A + .1, -.06, h.ground(A, 0))])
    annex(h, [(2.65, 11.06), (8.41, 11.06), (8.61, 13.28), (8.94, 17.36), (2.74, 17.32)], 5.3, mesh="vh_brick2", bands=[(2.4, "vh_clad", None)], coping="#6a4a38", ops=[at((8.8, 15.3), 3.4, 1.2, 1.0, frame="#6a4a38", cols=2), at((5.8, 17.34), 1.0, 1.6, 1.2, frame="#6a4a38", cols=2)])  # noqa: F405
    annex(h, [(A, 7.2), (3.0, 7.2), (3.0, 11.06), (2.65, 11.06), (2.59, 12.9), (-1.9, 12.94), (-2.1, 10.5), (A, 10.6)], 3.05, mesh="vh_brick3", skip=[(0, 7.2), (3.0, 9), (2.8, 11.06), (A, 9)], ops=[at((.4, 12.92), .06, 2.4, 2.15, cols=2, sill=False, **WF)])  # noqa: F405
    # A low wall of stones in wire by the garage.
    c, e = (-8.25, -2.7), (-8.05, -.15)
    gl = min(h.ground(*c), h.ground(*e))
    h.seg("vh_wire", c, e, .5, gl - .1, gl + 1.05)
    h.seg_block("nb_brown", c, e, .5, gl - .1, gl + 1.05)
    apron = [(-7.9, -1.0), (7.9, -1.0), (7.9, -.02), (-7.9, -.02)]
    h.pave(apron)
    gone = [world(h, [(-8.7, -3.0), (8.0, -3.0), (8.0, 0), (-8.7, 0)])]  # noqa: F405
    h.export({"clear": [world(h, apron)], "coversGone": gone, "boxesGone": gone, "fencesGone": gone})  # noqa: F405


# ======================================================================================================================
# 141. x -154, z -1083: a tall house of rosy handmade brick under old red tiles, hipped at one end: the front door in a
# frame of brown stone and right over it a stone dormer through the eaves; clipped box hedges along the path.
def stone_dormer():
    h = Snapped("vh_stone_dormer", [-162.99, -1087.77], ([-153.98, -1076.18], [-148.1, -1081.12]), 0, {  # noqa: F405
        "vh_brick": brick("#a96f59"), "vh_roof": tiles("#a2604a"), "vh_clad": {**RIBS, "tint": "#2c2a29"}, "vh_paving": PAVERS, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    also_replaces(h, [-161.03, -1085.26])  # noqa: F405
    ES, K, STO, DUN = 5.5, .83, "#75665d", "#8b8579"
    EDGE = dict(under="#6b5a50", edge="#4b4744", board=.18)
    e = ES - .3 * K
    main = Roof([(-3.95, -.45), (4.35, -.3), (4.8, 11.5), (-3.55, 11.75)], [eave((0, -.38), (.02, 1), e, K), eave((0, 11.6), (-.03, -1), e, K), eave((4.35, 0), (-1, .038), e, 1.85)], **EDGE)  # noqa: F405
    shed = Roof([(-.68, -.62), (1.4, -.62), (1.4, 1.4), (-.68, 1.4)], [eave((0, -.62), (0, 1), 6.15, .3)], under="#4b4744", edge="#4b4744", board=.12)  # noqa: F405
    body = [(-3.84, 0), (1.46, -.2), (1.48, .11), (3.84, 0), (4.48, 11.1), (-3.4, 11.49)]
    FR = dict(frame=DUN, reveal=.14)
    ops = [at((-2.95, 0), 1.5, .68, .85, cols=2, transom=.5, **FR), at((-1.6, -.05), 1.5, .68, .85, cols=2, transom=.5, **FR), at((.36, -.15), .1, 1.05, 2.65, kind="hole", reveal=.18, sill=False), at((.36, -.15), 4.05, 1.15, 1.6, cols=2, mun=(3, 2), frame=DUN, reveal=.1, sill=False),  # noqa: F405
           at((2.66, .05), .85, 1.25, 1.35, cols=2, mun=(2, 2), **FR), at((2.66, .05), 3.95, 1.25, .8, cols=2, **FR), at((4.1, 4.2), 1.0, 1.4, 1.3, cols=2, **FR), at((4.2, 6.2), 3.8, 1.2, 1.2, cols=2, **FR),  # noqa: F405
           at((-3.7, 4.0), .95, 1.2, 1.3, cols=2, **FR), at((-3.6, 5.8), 6.4, 1.0, 1.2, cols=2, **FR), at((-1.6, 11.4), 3.9, 1.3, 1.2, cols=2, **FR), at((2.2, 11.2), 3.9, 1.3, 1.2, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main, shed], [], ops, [], ring=body, skip=[(-3.6, 6)])  # noqa: F405
    shell(h, [main], [], [ops[8], ops[9]], [(5.3, "vh_brick", None), (99, "vh_clad", None)], ring=body, skip=[(-1, -.1), (1.47, 0), (2.6, .05), (4.1, 5), (0, 11.4)])  # noqa: F405
    draw_roofs(h, [main, shed])  # noqa: F405
    f, r = Face(h, body, walls, (0, -.14)), Face(h, body, walls, (2.6, .05))  # noqa: F405
    for a, b, y0, y1 in ((-.42, -.17, h.foot, 2.98), (.89, 1.14, h.foot, 2.98), (-.42, 1.14, 2.75, 3.0), (-.5, -.22, 3.85, 6.05), (.94, 1.22, 3.85, 6.05), (-.5, 1.22, 5.65, 6.05), (-.5, 1.22, 3.85, 4.05)):
        f.box("vh_stone", a, b, y0, y1, -.07, 0, STO)
    for x, n in ((-.52, -1), (1.24, 1)):  # the dormer's cheeks
        h.poly("vh_stone", [(x, -.2, 5.3), (x, -.2, 6.1), (x, 1.0, 6.45)], (n, 0, 0), STO)
    a, b = f.span(-.165, .885)
    planks(h, *f.w, a, b, .1, 2.15, "#6d5b4c", "#4e4036", .18, step=.17, leaves=1)  # noqa: F405
    f.box("vh_glass", -.1, .82, 2.24, 2.7, .15, .16)
    f.box("vh_trim", -.165, .885, 2.15, 2.24, .08, .18, "#6d5b4c")
    f.headers("#8f5a47", (-2.95, .68, 2.35), (-1.6, .68, 2.35))
    r.headers("#8f5a47", (2.66, 1.25, 2.2))
    for y0, y1 in ((.72, .85), (3.82, 3.95), (4.75, 4.93)):
        r.box("vh_stone", 1.95, 3.37, y0, y1, -.06, 0, STO)
    f.box("vh_stone", -.7, 1.42, h.foot, .1, -.5, 0, "#77726a")
    lamp(h, *f.w, f.S(1.3), 1.9)  # noqa: F405
    h.gutter((-3.9, -.45, e - .2), (-.7, -.42, e - .2), (0, -1, 0), "#55514d", down=[(-3.75, -.08, h.ground(-3.8, 0))])
    h.gutter((1.45, -.38, e - .2), (4.3, -.33, e - .2), (0, -1, 0), "#55514d", down=[(1.6, .02, h.ground(1.6, 0))])
    annex(h, [(-3.4, 11.49), (4.48, 11.1), (4.67, 14.31), (-3.28, 14.67)], 3.1, skip=[(0, 11.3)], ops=[at((1.8, 14.4), .06, 3.0, 2.2, cols=3, sill=False, **FR), at((-2.0, 14.6), .9, 1.2, 1.2, cols=2, **FR)])  # noqa: F405
    path, stand = [(-.25, -6.4), (.95, -6.4), (.95, -.25), (-.25, -.25)], [(-3.6, -6.4), (-.95, -6.4), (-.95, -2.4), (-3.6, -2.4)]
    h.pave(path)
    h.pave(stand)
    for pts, w_, t in (([(-.62, -6.2), (-.62, -1.0)], .5, .8), ([(1.35, -6.2), (1.35, -1.0)], .5, .8), ([(1.35, -6.2), (3.7, -6.2)], .5, .8), ([(3.7, -6.2), (3.7, -1.0)], .5, .8), ([(-3.95, -6.2), (-3.95, -1.0)], .6, 1.0), ([(-3.9, -1.4), (-.8, -1.4)], .5, .9)):
        box_hedge(h, pts, w_, t, step=1.3)  # noqa: F405
    for u, d in ((-2.4, -.75), (2.5, -1.2)):
        ball(h, u, d, .55, 3)  # noqa: F405
    gone = [world(h, [(-4.3, -6.5), (4.1, -6.5), (4.1, 0), (-4.3, 0)])]  # noqa: F405
    h.export({"clear": gone, "coversGone": gone, "boxesGone": gone, "fencesGone": gone})


# ======================================================================================================================
# 142. x -202, z -1054: a villa of beige brick under deep violet-brown glazed roofs that come down low: a front gable with a
# round window and stepped piers, the garage under a slope of solar panels, a tall pane cut into the main roof.
def clinker_solar():
    h = Snapped("vh_clinker_solar", [-198.68, -1058.66], ([-203.2, -1045.6], [-197.61, -1045.62]), 0, {  # noqa: F405
        "vh_brick": brick("#b0a496"), "vh_roof": tiles("#4b4044", 1.0), "vh_paving": SLABS, "vh_gravel": {"texture": "gravel", "tint": "#6d5648"}, "vh_hedge": HEDGE, "vh_bloom_small": {"tint": "#c9c5a2"}, "vh_shrub_small": {"texture": "hedge", "tint": "#6d8444"}, **MATS})  # noqa: F405
    DARK = "#2f2a28"
    EDGE = dict(under="#3b322d", edge=DARK, board=.2)
    wing = Roof([(-3.6, -.25), (5.6, -.25), (5.6, 8.5), (-3.6, 8.5)], [eave((-3.6, 0), (1, 0), 2.55, 1.02), eave((5.6, 0), (-1, 0), 2.55, 1.02)], **EDGE)  # noqa: F405
    main = Roof([(-8.95, 4.2), (6.25, 4.2), (6.25, 13.3), (-8.95, 13.3)], [eave((-8.95, 0), (1, 0), 2.45, .78), eave((6.25, 0), (-1, 0), 2.45, .78)], **EDGE)  # noqa: F405
    main.cuts = [[(3.42, 5.1), (6.4, 5.1), (6.4, 8.62), (3.42, 8.62)]]
    ring = [(-2.8, 0), (2.8, 0), (2.82, .39), (3.57, .38), (3.58, .78), (4.33, .77), (4.33, 1.16), (5.09, 1.15), (5.18, 4.97), (3.31, 5.04), (3.36, 6.45), (3.44, 8.71), (5.78, 8.66), (5.82, 10.49), (4.45, 11.89), (1.79, 11.91), (1.77, 13.04), (-8.4, 13.17), (-8.49, 6.99), (-6.92, 7.03), (-6.9, 4.43), (-2.79, 4.8)]
    FR = dict(frame=DARK, reveal=.13)
    ops = [at((-.2, 0), 4.15, .85, 1.25, **FR), at((3.95, .77), 3.0, .5, 1.1, sill=False, **FR), at((5.13, 3.05), .04, 3.1, 2.15, kind="hole", reveal=.2, sill=False), at((3.4, 7.55), .1, 2.0, 2.0, cols=2, sill=False, **FR), at((3.4, 7.55), 2.6, 2.0, 1.5, cols=2, sill=False, **FR), at((3.34, 5.75), .1, 1.05, 2.2, kind="door", panels="glass", door=DARK, sill=False),  # noqa: F405
           at((5.8, 9.6), .9, 1.0, 1.2, **FR), at((-7.7, 7.01), .9, .9, 1.1, **FR), at((-4.8, 4.6), .06, 2.4, 2.2, cols=2, sill=False, **FR), at((-8.45, 10), .06, 3.0, 2.1, cols=2, sill=False, **FR), at((-3.5, 13.1), 4.4, 1.6, 1.4, cols=2, **FR), at((.3, 13.06), 4.4, 1.2, 1.4, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [wing, main], [], ops, [(.15, "vh_brick", "#8c7a64")], ring=ring)  # noqa: F405
    draw_roofs(h, [wing, main])  # noqa: F405
    f, g = Face(h, ring, walls, (0, 0)), Face(h, ring, walls, (5.13, 3))  # noqa: F405
    round_window(h, *f.w, f.S(.2), 1.75, .5, DARK)  # noqa: F405
    planks(h, *g.w, *g.span(1.5, 4.6), .05, 2.19, "#434846", "#2f3331", .2, step=.2, leaves=1)  # noqa: F405
    for dd, k in ((5.1, 1), (8.62, -1)):  # the cheeks of the cut in the roof
        y = lambda u: 2.45 + .78 * (6.25 - u)  # noqa: E731
        h.poly("vh_trim", [(3.4, dd, y(3.4) + .02), (6.25, dd, y(6.25) + .02), (6.25, dd, y(6.25) - .3), (3.4, dd, y(3.4) - .3)], (0, k, 0), DARK)
    solar(h, wing.planes[1], 1.9, 4.5, .5, 4.1, 2, 4)  # noqa: F405
    h.chimney(-1.35, 6.4, .8, .8, 7.6, 9.2, "vh_brick", cap="#3f3835")
    h.chimney(4.3, 12.5, .6, .8, 3.4, 6.6, "vh_brick", cap="#3f3835")
    for u in (-3.62, 5.62):
        h.gutter((u, -.2, 2.36), (u, 4.2, 2.36), (1 if u > 0 else -1, 0, 0), DARK, down=[(5.2 if u > 0 else -2.95, .4 if u < 0 else 1.0, h.ground(u, 1))])
    annex(h, [(-8.4, 13.17), (1.77, 13.04), (-3.21, 18.26)], 2.9, skip=[(-3, 13.1)], coping=DARK, ops=[at((-5.8, 15.7), .08, 3.4, 2.2, cols=3, sill=False, **FR), at((-.7, 15.65), .08, 3.4, 2.2, cols=3, sill=False, **FR)])  # noqa: F405
    court = [(5.2, 1.1), (12.5, -1.5), (13.0, 7.8), (5.9, 8.6), (3.5, 8.6), (3.4, 5.1), (5.2, 5.0)]  # the pavers before the garage, in two convex parts
    for q in ([(5.2, 1.1), (12.5, -1.5), (13.0, 7.8), (5.9, 8.6), (5.25, 5.0)], [(3.42, 5.1), (5.3, 5.02), (5.9, 8.6), (3.5, 8.68)]):
        h.pave(q)
    C, R = (7.6, -5.0), 1.7  # a ring of clipped box round a small maple
    n = 14
    for i in range(n):
        a, b = math.tau * i / n, math.tau * (i + 1) / n  # noqa: F405
        box_hedge(h, [(C[0] + R * math.cos(a), C[1] + R * math.sin(a)), (C[0] + R * math.cos(b), C[1] + R * math.sin(b))], .65, .7, solid=False, step=3)  # noqa: F405
    small_tree(h, *C, 1.5, (.95, .95, .75), 5)  # noqa: F405
    for i, (u, d, r) in enumerate(((-1.8, -1.2, .75), (-.6, -1.5, .85), (.9, -1.3, .8), (2.2, -1.6, .7), (3.4, -1.0, .6), (-3.4, -1.9, .9))):  # hydrangeas in bloom
        q = h.ground(u, d)
        lumpy(h, "vh_shrub_small", u, d, q + r * .55, (r, r * .9, r * .8), i)  # noqa: F405
        for k in range(7):
            t = math.tau * k / 7 + i  # noqa: F405
            clipped(h, "vh_bloom_small", u + r * .72 * math.cos(t), d + r * .66 * math.sin(t), q + r * (.95 + .22 * math.sin(3 * t)), (.17, .17, .19), k, rings=4, steps=7, rough=.12)  # noqa: F405
    gone = [world(h, court), world(h, [(-4.2, -7.2), (9.8, -7.2), (9.8, 0), (-4.2, 0)])]  # noqa: F405
    h.export({"clear": gone, "coversGone": gone, "boxesGone": gone})


# ======================================================================================================================
# 143. x -187, z -1069: a square villa of yellow-beige brick under a wide low hipped roof: a deep loggia behind a brick
# balcony box, a slit of a window under it, a strand of ivy; a walled garden with a purple beech hedge beside it.
def balcony_hip():
    h = Snapped("vh_balcony_hip", [-190.13, -1074.47], ([-185.3, -1057.94], [-179.31, -1063.72]), 0, {  # noqa: F405
        "vh_brick": brick("#a89d8e"), "vh_roof": tiles("#7b6757"), "vh_paving": PAVERS, "vh_gravel": {"texture": "gravel", "tint": "#a39a89"}, "vh_ivy": {"texture": "hedge", "tint": "#56703a"}, "vh_beech": {"texture": "hedge", "tint": "#5a3a3c"}, **MATS})  # noqa: F405
    also_replaces(h, [-185.6, -1079.03])  # noqa: F405
    also_replaces(h, [-179.31, -1063.72])  # noqa: F405
    ES, K, DARK = 5.55, .4, "#33291f"
    EDGE = dict(under="#4a3a2c", edge=DARK, board=.2)
    main = hipped(-4.17, 4.78, 0, 7.7, ES, K, over=.8, **EDGE)  # noqa: F405
    back = along_u(-4.17, 4.78, 7.7, 14.7, 2.75, .78, over=.3, verge=.2, **EDGE)  # noqa: F405
    side = along_d(4.79, 10.28, 5.69, 15.38, 2.75, .72, over=.35, verge=.25, **EDGE)  # noqa: F405
    body = [(-4.16, 0), (4.16, 0), (4.16, 5.69), (4.78, 5.69), (4.78, 7.7), (-4.17, 7.69)]
    FR = dict(frame=DARK, reveal=.14)
    ops = [at((-1.1, 0), 3.72, 2.3, 1.75, kind="hole", reveal=.9, sill=False), at((2.6, 0), 3.95, 1.2, 1.5, cols=2, mun=(3, 4), **FR), at((-1.0, 0), 1.75, 1.8, .7, **FR),  # noqa: F405
           at((-4.16, 2.3), .04, 2.7, 2.2, kind="hole", reveal=.2, sill=False), at((-4.16, 2.4), 3.95, 1.0, 1.45, cols=2, **FR), at((-4.17, 5.6), 3.95, .9, 1.45, cols=2, **FR), at((-4.17, 5.6), 1.2, .9, 1.1, **FR), at((4.16, 3.0), 3.95, 1.0, 1.45, cols=2, **FR), at((4.16, 3.6), .9, 1.6, 1.3, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.15, "vh_brick", "#87755c")], ring=body)  # noqa: F405
    rear = [(-4.17, 7.7), (4.78, 7.7), (4.78, 14.7), (-4.17, 14.77)]
    shell(h, [back], [], [at((-4.17, 11), .06, 2.4, 2.15, cols=2, sill=False, **FR), at((.3, 14.72), .06, 4.2, 2.2, cols=3, sill=False, **FR)], [], ring=rear, skip=[(0, 7.7), (4.78, 11)])  # noqa: F405
    wing = [(4.79, 5.69), (10.28, 5.68), (10.27, 15.38), (4.77, 15.27)]
    shell(h, [side], [], [at((7.5, 5.69), .9, 2.4, 1.2, cols=3, **FR), at((10.27, 10.5), .06, 3.4, 2.15, cols=3, sill=False, **FR), at((7.5, 15.3), .9, 1.6, 1.2, cols=2, **FR)], [], ring=wing, skip=[(4.78, 10)])  # noqa: F405
    draw_roofs(h, [main, back, side])  # noqa: F405
    f, g = Face(h, body, walls, (0, 0)), Face(h, body, walls, (-4.16, 3))  # noqa: F405
    # The loggia: windows at its back, the brick box of its balcony, two posts up to the eaves.
    f.box("vh_glass", -2.2, 0, 3.75, 5.4, .84, .86)
    for u in (-2.22, -1.67, -1.12, -.57, -.02):
        f.box("vh_frames_small", u - .035, u + .035, 3.75, 5.45, .78, .84, DARK)
    for y in (3.75, 4.6, 5.38):
        f.box("vh_frames_small", -2.25, .05, y, y + .06, .78, .84, DARK)
    f.box("vh_brick", -2.65, .45, 2.95, 3.95, -.55, 0)
    f.box("vh_stone", -2.7, .5, 3.95, 4.02, -.6, .05, "#8d8069")
    for u in (-2.5, .3):
        f.box("vh_brick", u - .13, u + .13, 4.02, ES + .05, -.5, -.24)
    leaf(h, *g.w, *g.span(.95, 3.65), .04, 2.24, "#3b342c", .2, ribs=.5, rib_color="#29241f")  # noqa: F405
    mid = f.S(1.6)
    ivy(h, f.w, *f.span(.7, 3.7), 3.2, lambda s: 3.32 + .5 * math.exp(-((s - mid) / .6) ** 2), 2, deep=.1, cell=.16)  # noqa: F405
    ivy(h, f.w, *f.span(1.25, 1.95), lambda s: 2.1 + 1.6 * abs(s - mid), 3.3, 5, deep=.12, cell=.16)
    for u, d in ((-4.0, 0), (4.0, 0)):
        h.rod("vh_metal_small", (u, d - .06, h.ground(u, d)), (u, d - .06, ES - .25), .045, 8, "#4a3f35")
    h.chimney(-1.6, 4.6, .8, .7, 6.4, 8.3, "vh_brick", cap="#5b4d40")
    h.chimney(9.4, 14.2, .7, .7, 3.4, 6.4, "vh_brick", cap="#5b4d40")
    # The garden wall with its arched door, the hedges.
    gw = [(4.2, .9), (12.6, .9), (12.6, 1.2), (4.2, 1.2)]
    gl = min(h.ground(4.2, 1), h.ground(12.6, 1))
    t = shell(h, [], [(gw, 2.05)], [at((5.3, .9), .05, 1.0, 1.95, kind="hole", reveal=.15, sill=False)], [], ring=gw)  # noqa: F405
    q = Face(h, gw, t, (5.3, .9))  # noqa: F405
    planks(h, *q.w, *q.span(4.8, 5.8), .05, 2.0, "#7a6a55", "#5a4d3d", .15, leaves=1)  # noqa: F405
    arch_head(h, *q.w, *q.span(4.8, 5.8), 1.62, .38, .15, "vh_brick")  # noqa: F405
    h.box("vh_stone", 4.15, 12.65, .84, 1.26, 2.05, 2.13, "#8d8069", bottom=True)
    h.block("nb_brown", gw, gl - .2, 2.1)
    box_hedge(h, [(-2.0, -2.2), (3.6, -2.2)], .8, 1.35, mesh="vh_beech", step=1.5)  # noqa: F405
    box_hedge(h, [(4.2, -2.6), (12.4, -2.6)], .8, 1.2, mesh="vh_ivy", step=1.6)  # noqa: F405
    court = [(-9.0, -8.0), (-2.6, -8.0), (-2.6, -.05), (-4.3, -.05), (-4.3, 4.4), (-9.0, 4.4)]
    for c in ([(-9.0, -8.0), (-2.6, -8.0), (-2.6, -.05), (-9.0, -.05)], [(-9.0, -.05), (-4.2, -.05), (-4.2, 4.4), (-9.0, 4.4)]):
        h.pave(c, mesh="vh_gravel")
    gone = [world(h, court), world(h, [(-2.6, -3.2), (12.8, -3.2), (12.8, 0), (-2.6, 0)])]  # noqa: F405
    h.export({"clear": gone, "coversGone": gone, "boxesGone": gone})


# ======================================================================================================================
# 144. x -125, z -1067: a low old house of worn white plaster on the corner of the side street, orange pantiles with three
# roof windows, brown wooden windows; a chimney of red brick runs up the outside of its blind gable.
def corner_plaster():
    h = Snapped("vh_corner_plaster", [-121.88, -1074.49], ([-133.13, -1067.76], [-121.93, -1074.46]), 0, {  # noqa: F405
        "vh_brick": render("#d5d1c6"), "vh_brick2": brick("#b05f45"), "vh_roof": tiles("#dd8a5c"), "vh_paving": SLABS, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    ES, K = 3.0, .88
    main = Roof([(-6.65, -.18), (6.6, -.18), (6.7, 6.35), (-6.3, 6.35)], [eave((0, -.18), (0, 1), ES - .16, K), eave((0, 6.35), (0, -1), ES - .16, K)], under="#6a5a4c", edge="#a9583a", board=.12)  # noqa: F405
    body = [(-6.55, 0), (6.53, 0), (6.64, 6.17), (-6.2, 6.17)]
    FR = dict(frame="#6d6256", reveal=.16)
    ops = [at((-4.5, 0), 1.5, 1.2, .8, **FR), at((-3.05, 0), .08, .88, 2.1, kind="door", panels="glass", door="#5d5349", sill=False), at((1.2, 0), .8, 1.45, 1.45, cols=3, **FR), at((5.0, 0), .8, 1.4, 1.45, cols=3, **FR), at((-6.4, 3), .9, 1.2, 1.1, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.3, "vh_brick", "#a39f94")], ring=body)  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (6.58, 3))  # noqa: F405
    for u, w, y in ((-4.5, 1.2, 1.5), (1.2, 1.45, .8), (5.0, 1.4, .8)):
        f.box("vh_stone", u - w / 2 - .08, u + w / 2 + .08, y - .12, y, -.07, 0, "#77716a")
    r.box("vh_brick2", 1.75, 2.45, h.foot, 5.2, -.3, 0)
    r.box("vh_stone", 1.67, 2.53, 5.2, 5.32, -.38, .02, "#5e5a55")
    h.rod("vh_metal_small", (6.76, 2.1, 5.3), (6.76, 2.1, 6.6), .09, 10, "#b9bcbd")
    for u, w in ((-4.0, 1.15), (1.6, .8), (3.2, .8)):
        skylight(h, main.planes[0], u, 1.35, w, .75)  # noqa: F405
    eaves_gutters(h, -6.6, 6.55, 0, 6.17, ES, K, "#5b4f45", over=.18, down=(-6.4, 6.35))  # noqa: F405
    annex(h, [(-6.2, 6.17), (6.64, 6.17), (6.69, 9.06), (2.91, 9.12), (2.9, 8.19), (-3.04, 8.37), (-2.98, 9.95), (-5.97, 9.95)], 2.6, skip=[(0, 6.17)], ops=[at((6.67, 7.6), .06, .95, 2.0, kind="door", door="#4a4e52", sill=False), at((0, 8.28), .06, 2.4, 2.1, cols=2, sill=False, **FR), at((-4.5, 9.95), .9, 1.2, 1.1, cols=2, **FR)])  # noqa: F405
    stand = [(-5.6, -3.2), (6.2, -3.2), (6.2, -.02), (-5.6, -.02)]
    h.pave(stand)
    lumpy(h, "vh_hedge", 6.3, -.4, h.ground(6.3, -.4) + .3, (.45, .4, .4), 2)  # noqa: F405
    gone = [world(h, [(-6.6, -3.4), (6.6, -3.4), (6.6, 0), (-6.6, 0)])]  # noqa: F405
    h.export({"clear": gone, "coversGone": gone, "boxesGone": gone, "fencesGone": gone})


HOUSES = {"vh_farm_barn": farm_barn, "vh_ivy_front": ivy_front, "vh_cream_front": cream_front, "vh_glass_porch": glass_porch, "vh_quoin_corner": quoin_corner, "vh_pointed_gable": pointed_gable,
          "vh_grey_slab": grey_slab, "vh_four_dormers": four_dormers, "vh_stone_dormer": stone_dormer, "vh_clinker_solar": clinker_solar, "vh_balcony_hip": balcony_hip, "vh_corner_plaster": corner_plaster}
if __name__ == "__main__":
    for _name, _build in HOUSES.items():
        if not ONLY or _name in ONLY:  # noqa: F405
            _build()
