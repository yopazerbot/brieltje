"""Hand-made houses among the generated ones, package B30: thirteen houses in the rest of Oud-Smetlede.

  blender -b -P tools/village_houses_b30.py -- web/public/models [vh_side_dormers ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit (village_houses_kit.py) and
the helpers of village_houses_b28.py and _b29.py. A house is named by its spot in the model's metres, never by an address.

Each stands on its plan from the open data; its kind, colours and main openings were compared by eye with public street
pictures of August 2026, in which none of them is blurred. Where the data is older than a house, the pictures win. The
sides and backs that no picture shows are ours: openings of their kind, not a portrait. Nothing personal is modelled (no
number, name, letterbox, charger, vehicle, plate or business sign).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_b29 import *  # noqa: E402,F403  (the toolkit and the helpers; its own houses are not built)

PAVERS, SLABS = {"texture": "pavers", "tint": "#9a9488"}, {"texture": "pavers", "tint": "#77797c"}


# ======================================================================================================================
# Helpers of this package.
def hipped(u0, u1, d0, d1, y, k, over=.5, kh=None, **kw):
    """A hipped roof over a plan box: its eaves' edge at height y, `over` outside the walls."""
    a, b, c, e, kh = u0 - over, u1 + over, d0 - over, d1 + over, kh or k
    return Roof([(a, c), (b, c), (b, e), (a, e)],  # noqa: F405
                [eave((a, 0), (1, 0), y, k), eave((b, 0), (-1, 0), y, k), eave((0, c), (0, 1), y, kh), eave((0, e), (0, -1), y, kh)], **kw)  # noqa: F405


def dormer(h, side, d, w, uf, top, rise, inv, face="#cfd3d6", frame="#8a97a3", over=.16):
    """A dormer with a small gable on a slope that falls toward `side` (1: right, -1: left): its face at |u| = uf, its
    walls up to `top`, its ridge `rise` higher. `inv(y)`: the |u| at which the slope has the height y."""
    s, a, b, tip = side, d - w / 2, d + w / 2, top + rise
    y0 = inv.height(uf)  # the slope's height at the face
    P = lambda u, dd, y: (s * u, dd, y)  # noqa: E731
    h.poly("vh_trim", [P(uf, a, y0 - .05), P(uf, b, y0 - .05), P(uf, b, top), P(uf, d, tip), P(uf, a, top)], (s, 0, 0), face)
    h.poly("vh_glass", [P(uf + .012, a + .2, y0 + .2), P(uf + .012, b - .2, y0 + .2), P(uf + .012, b - .2, top - .04), P(uf + .012, a + .2, top - .04)], (s, 0, 0))
    for d0, d1, ya, yb in ((a + .12, a + .2, y0 + .12, top + .04), (b - .2, b - .12, y0 + .12, top + .04), (d - .03, d + .03, y0 + .2, top), (a + .12, b - .12, y0 + .12, y0 + .2), (a + .12, b - .12, top - .04, top + .04)):
        h.box("vh_frames_small", *sorted((s * (uf - .02), s * (uf + .035))), d0, d1, ya, yb, frame)
    for dd, n in ((a, -1), (b, 1)):  # the cheeks, tiled as the roof
        h.poly("vh_roof", [P(uf, dd, y0 - .05), P(uf, dd, top), P(inv(top), dd, top), P(inv(y0 - .05), dd, y0 - .05)], (0, n, 0))
    k = rise / (w / 2)
    for n in (-1, 1):
        e, ye = d + n * (w / 2 + over), top - k * over
        up = [P(uf + over, e, ye + .1), P(uf + over, d, tip + .1), P(inv(tip + .1), d, tip + .1), P(inv(ye + .1), e, ye + .1)]
        h.poly("vh_roof", up, (0, n * k, 1))
        dn = [(p[0], p[1], p[2] - .1) for p in up]
        h.poly("vh_trim", dn, (0, -n * k, -1), "#5d5650")
        h.poly("vh_trim", [up[0], up[1], dn[1], dn[0]], (s, 0, 0), "#5d5650")
        h.poly("vh_trim", [up[0], up[3], dn[3], dn[0]], (0, n, 0), "#5d5650")


class Slope:
    """The |u| at which a gable roof's slope reaches a height, and the height over a |u|."""

    def __init__(self, U, y, k):
        self.U, self.y, self.k = U, y, k

    def __call__(self, y):
        return self.U - (y - self.y) / self.k

    def height(self, u):
        return self.y + self.k * (self.U - u)


def solar(h, pl, u0, u1, d0, d1, nu, nd):
    """Solar panels lying on a roof plane: dark sheets with a thin light seam between them."""
    y = lambda u, d: at_plane(pl, u, d)  # noqa: E731,F405
    up = (-pl[1], -pl[2], 1)
    ring = [(u0 - .03, d0 - .03), (u1 + .03, d0 - .03), (u1 + .03, d1 + .03), (u0 - .03, d1 + .03)]
    h.poly("vh_trim", [(u, d, y(u, d) + .11) for u, d in ring], up, "#5b6068")
    for (a, b), (c, e) in zip(ring, ring[1:] + ring[:1]):
        h.poly("vh_trim", [(a, b, y(a, b) + .11), (c, e, y(c, e) + .11), (c, e, y(c, e) + .02), (a, b, y(a, b) + .02)], ((a + c) / 2 - (u0 + u1) / 2, (b + e) / 2 - (d0 + d1) / 2, 0), "#2a2d33")
    for i in range(nu):
        for j in range(nd):
            a, c = u0 + (u1 - u0) * i / nu + .02, u0 + (u1 - u0) * (i + 1) / nu - .02
            b, e = d0 + (d1 - d0) * j / nd + .02, d0 + (d1 - d0) * (j + 1) / nd - .02
            h.poly("vh_trim", [(u, d, y(u, d) + .125) for u, d in ((a, b), (c, b), (c, e), (a, e))], up, "#161b26")


def rolled(h, w, o, part, color="#dcdad3", lines="#bdbbb4"):
    """A roller shutter let down over the upper `part` of a window: its slats, just before the glass."""
    W, N, T = w
    s0, s1, y1, r = o.s - o.w / 2, o.s + o.w / 2, o.y + o.h, o.reveal - .07
    y0 = y1 - o.h * part
    h.wbox(W, N, T, "vh_trim", s0, s1, y0, y1, r, r + .03, color)
    n = max(2, round((y1 - y0) / .13))
    for i in range(1, n):
        y = y0 + (y1 - y0) * i / n
        h.wbox(W, N, T, "vh_frames_small", s0, s1, y - .006, y + .006, r - .004, r, lines)


def small_tree(h, u, d, stem, crown, seed, mesh="vh_shrub_small", bark="#5c5044", stake=False):
    """A garden tree clipped to a ball or a dish on a bare stem."""
    q = h.ground(u, d)
    h.rod("vh_frames_small", (u, d, q - .1), (u, d, q + stem + crown[2] * .4), .045, 7, bark)
    if stake:
        for k in (-.32, .32):
            h.rod("vh_frames_small", (u + k, d, q - .1), (u + k, d, q + stem * .8), .03, 6, "#8a7a63")
    clipped(h, mesh, u, d, q + stem + crown[2] * .8, crown, seed, square=.9, rings=8, steps=14, rough=.09)  # noqa: F405


def grasses(h, pts, tall, seed, mesh="vh_grass_small"):
    """Tufts of tall garden grass: thin blades leaning out of one foot."""
    for n, (u, d) in enumerate(pts):
        q = h.ground(u, d)
        for i in range(16):
            a = math.tau * i / 16 + n + seed  # noqa: F405
            r, t = .12 + .3 * ((i * 7 + n) % 5) / 5, tall * (.7 + .3 * ((i * 3 + n) % 4) / 3)
            c, s = math.cos(a), math.sin(a)  # noqa: F405
            h.poly(mesh, [(u + c * .05 - s * .035, d + s * .05 + c * .035, q - .05), (u + c * .05 + s * .035, d + s * .05 - c * .035, q - .05), (u + c * r, d + s * r, q + t)], (c, s, .3))
            h.poly(mesh, [(u + c * .05 - s * .035, d + s * .05 + c * .035, q - .05), (u + c * .05 + s * .035, d + s * .05 - c * .035, q - .05), (u + c * r, d + s * r, q + t)], (-c, -s, -.3))


# ======================================================================================================================
# 120. x 742, z 498: a tall gabled house of rosy grey-brown brick under orange-red tiles: two dormers on each slope, a
# chimney that runs down the front with a small bricked-up arch at its foot, pale blue-grey windows with bars.
def side_dormers():
    h = Snapped("vh_side_dormers", [744.11, 525.26], ([747.87, 498.09], [735.97, 497.81]), 0, {  # noqa: F405
        "vh_brick": brick("#b89a8a"), "vh_roof": tiles("#bd6a4c"), "vh_paving": PAVERS, **MATS})  # noqa: F405
    also_replaces(h, [748.019, 497.944])  # the data's flat roof # noqa: F405
    U, ES, K = 5.95, 4.75, .93
    EDGE = dict(under="#6b5a50", edge="#4d4440", board=.16)
    main = along_d(-U, U, 0, 10.95, ES, K, over=.2, **EDGE)  # noqa: F405
    mid = Roof([(-U - .2, 10.9), (4.7, 10.9), (4.7, 16.1), (-U - .2, 16.1)], main.planes, **EDGE)  # noqa: F405
    low = along_d(-2.8, 2.35, 15.9, 27.2, 3.1, .85, over=.15, **EDGE)  # noqa: F405
    FR = dict(frame="#aab6bf", reveal=.13)
    body = [(-U, 0), (U, 0), (5.93, 10.92), (4.55, 10.93), (4.45, 16.0), (-5.93, 16.0)]
    ops = [at((-1.75, 0), 5.0, 1.6, 1.8, cols=2, mun=(4, 4), **FR), at((-3.33, 0), 1.15, 1.55, 1.85, cols=2, mun=(4, 4), **FR), at((0, 0), 1.15, 1.6, 1.85, cols=2, mun=(4, 4), **FR),  # noqa: F405
           at((U, 1.2), 1.1, 1.0, 1.7, cols=2, mun=(4, 2), **FR), at((U, 3.35), 1.1, 1.3, 1.7, cols=2, mun=(4, 2), **FR), at((U, 6.7), .05, 2.3, 2.3, kind="hole", reveal=.3, sill=False),  # noqa: F405
           at((-U, 2.2), 1.1, 1.5, 1.6, cols=2, mun=(4, 4), **FR), at((-U, 5.2), 1.1, 1.5, 1.6, cols=2, mun=(4, 4), **FR), at((-1.0, 16.0), 6.6, 1.4, 1.4, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main, mid], [], ops, [(.2, "vh_stone", "#7f746b")], ring=body)  # noqa: F405
    back = [(-2.8, 16.0), (2.35, 16.0), (2.32, 27.2), (-2.83, 27.25)]
    shell(h, [low], [], [at((2.34, 20), .9, 1.4, 1.2, cols=2, **FR), at((-2.82, 19), .9, 1.4, 1.2, cols=2, **FR), at((-2.82, 24), .06, 1.0, 2.1, kind="door", panels="glass", door="#8d9aa4", sill=False)], [], ring=back, skip=[(0, 16)])  # noqa: F405
    draw_roofs(h, [main, mid, low])  # noqa: F405
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (U, 5))  # noqa: F405
    f.headers("#a5836f", (-1.75, 1.6, 6.8), (-3.33, 1.55, 3.0), (0, 1.6, 3.0))
    r.headers("#a5836f", (1.2, 1.0, 2.8), (3.35, 1.3, 2.8))
    a, b = r.span(5.55, 7.85)
    planks(h, *r.w, a, b, .05, 2.35, "#8d9aa4", "#6f7b85", .3)  # noqa: F405
    arch_head(h, *r.w, a, b, 2.0, .35, .3, "vh_brick", color="#a5836f")  # noqa: F405
    # The chimney down the front, the bricked-up arch beside its foot.
    f.box("vh_brick", 1.95, 3.5, h.foot, 7.2, -.21, 0)
    h.box("vh_brick", 1.95, 3.5, -.21, .62, 7.2, 11.2)
    h.box("vh_stone", 1.83, 3.62, -.33, .74, 11.2, 11.36, "#8c8882", bottom=True)
    for u in (2.35, 3.1):
        h.rod("vh_stone", (u, .2, 11.36), (u, .2, 11.62), .13, 10, "#8a5a45")
    f.box("vh_brick", 2.25, 3.2, .3, 1.2, -.235, -.21, "#8d6a59")
    arch = f.span(2.25, 3.2)
    seg_arch(h, *(lambda W, N, T: ((lambda s, y, d=0.0: W(s, y, d - .215)), N, T))(*f.w), *arch, 1.2, .22, .2, "vh_brick", "#a5836f")  # noqa: F405
    slope = Slope(U, ES, K)
    for s in (-1, 1):
        for d in (3.3, 8.0):
            dormer(h, s, d, 1.7, 4.75, 7.35, .8, slope)
    eaves = ES - K * .2 - .16
    for s in (-1, 1):
        h.gutter((s * (U + .2), -.06, eaves), (s * (U + .2), 10.9, eaves), (s, 0, 0), "#7b8186", down=[(s * (U + .06), .25, h.ground(s * U, 0))])
    # A lean-to of glass in grey frames at the left.
    lean = [(-8.4, 7.2), (-5.96, 7.2), (-5.96, 12.4), (-8.4, 12.4)]
    shell(h, [], [(lean, 2.6)], [at((-7.2, 7.2), .1, 2.0, 2.2, cols=2, sill=False, frame="#6e7479", reveal=.05), at((-8.4, 9.8), .1, 4.6, 2.2, cols=5, sill=False, frame="#6e7479", reveal=.05), at((-7.2, 12.4), .1, 2.0, 2.2, cols=2, sill=False, frame="#6e7479", reveal=.05)],  # noqa: F405
               [(9, "vh_trim", "#6e7479")], ring=lean, skip=[(-5.96, 9)])
    glass = [(-8.55, 7.1, 2.62), (-8.55, 12.5, 2.62), (-5.97, 12.5, 3.5), (-5.97, 7.1, 3.5)]
    h.poly("vh_glass", glass, (-.4, 0, 1))
    for d in (7.2, 12.4):
        h.poly("vh_glass", [(-8.4, d, 2.6), (-5.96, d, 2.6), (-5.96, d, 3.48)], (0, -1 if d < 9 else 1, 0))
    for i in range(6):
        d = 7.1 + 5.4 * i / 5
        h.rod("vh_frames_small", (-8.55, d, 2.64), (-5.97, d, 3.52), .035, 4, "#6e7479")
    drive = [(6.4, -6.5), (10.0, -6.5), (10.0, 10.5), (6.02, 10.5), (6.02, 0)]
    h.pave(drive)
    # Brick piers and a grey iron gate before the drive.
    for u in (6.2, 9.9):
        g = h.ground(u, -5.2)
        h.box("vh_brick", u - .22, u + .22, -5.42, -4.98, g - .3, g + 1.55)
        h.box("vh_stone", u - .28, u + .28, -5.48, -4.92, g + 1.55, g + 1.64, "#8c8882", bottom=True)
        h.block("nb_brown", [(u - .22, -5.42), (u + .22, -5.42), (u + .22, -4.98), (u - .22, -4.98)], g - .3, g + 1.6)
    railing(h, (3.0, -5.2), (5.95, -5.2), 1.2, color="#737a80")  # noqa: F405
    h.export({"clear": [world(h, drive)], "coversGone": [world(h, drive)]})  # noqa: F405


# ======================================================================================================================
# 121. x 758, z 502: a long low house of pale stone-coloured brick under a black glazed roof with clipped gables; its
# middle bay rises through the eaves over an arched porch; the front door and the arched garage door are bright blue.
def blue_doors():
    h = Snapped("vh_blue_doors", [763.51, 512.28], ([763.74, 502.42], [752.24, 502.24]), 0, {  # noqa: F405
        "vh_brick": brick("#d3cab9"), "vh_roof": tiles("#3f4045", 1.0), "vh_paving": {"texture": "pavers", "tint": "#a3846f"}, "vh_gravel": {"texture": "gravel", "tint": "#dedbd2"}, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    also_replaces(h, [763.51, 512.28])  # the data's ground floor: a longer block than the one over it  # noqa: F405
    U, DB, ES, K = 5.75, 12.5, 2.95, .57
    BLUE, FRA = "#41597a", "#e9e7e0"
    e = ES - K * .4
    EDGE = dict(under="#e4e1d8", edge="#dcd9cf", board=.18)
    main = Roof([(-U - .2, -.4), (U + .2, -.4), (U + .2, DB + .4), (-U - .2, DB + .4)],  # noqa: F405
                [eave((0, -.4), (0, 1), e, K), eave((0, DB + .4), (0, -1), e, K), eave((-U - .2, 0), (1, 0), 5.1, .75), eave((U + .2, 0), (-1, 0), 5.1, .75)], **EDGE)  # noqa: F405
    bay_roof = Roof([(-1.43, -.64), (2.39, -.64), (2.39, 6.6), (-1.43, 6.6)], [eave((-1.43, 0), (1, 0), 5.2, .78), eave((2.39, 0), (-1, 0), 5.2, .78), eave((0, -.64), (0, 1), 5.2, .78)], **EDGE)  # noqa: F405
    body = [(-U, 0), (U, 0), (5.64, DB), (-5.6, DB)]
    FR = dict(frame=FRA, reveal=.13)
    ops = [at((-4.32, 0), .98, 1.02, 1.21, cols=2, mun=(3, 4), **FR), at((-2.44, 0), .98, 1.02, 1.21, cols=2, mun=(3, 4), **FR), at((3.8, 0), .08, 2.5, 2.2, kind="hole", reveal=.16, sill=False),  # noqa: F405
           at((-5.7, 4.6), 3.35, 1.2, 1.25, cols=2, **FR), at((-5.65, 8.0), 3.35, 1.2, 1.25, cols=2, **FR), at((-5.7, 3.0), .95, 1.3, 1.2, cols=2, **FR), at((-5.65, 7.4), .95, 1.3, 1.2, cols=2, **FR),  # noqa: F405
           at((5.7, 6.2), 3.6, 1.2, 1.2, cols=2, **FR), at((-3.4, DB), .06, 2.4, 2.15, cols=2, sill=False, **FR), at((.4, DB), .95, 1.6, 1.2, cols=2, **FR), at((3.8, DB), .95, 1.2, 1.2, cols=2, **FR)]  # noqa: F405
    kept = []
    walls = shell(h, [main], [], ops, [(.18, "vh_brick", "#8d8578")], ring=body)  # noqa: F405
    bay = [(-1.13, -.34), (2.09, -.34), (2.09, 4.6), (-1.13, 4.6)]
    bw = shell(h, [bay_roof], [], [at_with(kept, (.475, -.34), 3.62, .85, 1.16, cols=2, mun=(3, 2), **FR), at((.425, -.34), .06, 2.07, 2.42, kind="hole", reveal=.33, sill=False)], [(.18, "vh_brick", "#8d8578")], ring=bay, skip=[(.4, 4.6)])  # noqa: F405
    draw_roofs(h, [main, bay_roof])  # noqa: F405
    f, b = Face(h, body, walls, (0, 0)), Face(h, bay, bw, (0, -.34))  # noqa: F405
    leaf(h, *b.w, *b.span(-.06, .9), .1, 2.22, BLUE, .33)  # noqa: F405
    b.box("vh_glass", .12, .72, 1.25, 2.0, .27, .284)
    b.box("vh_frames_small", .4, .44, 1.25, 2.0, .26, .275, BLUE)
    arch_head(h, *b.w, *b.span(-.61, 1.46), 1.93, .55, .33, "vh_brick", color="#b7ab97")  # noqa: F405
    a0, a1 = f.span(2.55, 5.05)
    planks(h, *f.w, a0, a1, .08, 2.28, BLUE, "#334a68", .16, step=.18)  # noqa: F405
    arch_head(h, *f.w, a0, a1, 1.86, .42, .16, "vh_brick", color="#b7ab97")  # noqa: F405
    f.headers("#b7ab97", (-4.32, 1.02, 2.19), (-2.44, 1.02, 2.19))
    b.headers("#b7ab97", (.475, .85, 4.78))
    b.box("vh_stone", -.75, 1.6, h.foot, .1, -.3, .34, BLUESTONE)  # noqa: F405
    ye = e - .16
    h.gutter((-U - .15, -.4, ye), (-1.2, -.4, ye), (0, -1, 0), "#e4e2db", down=[(-U + .12, -.06, h.ground(-U, 0))])
    h.gutter((2.15, -.4, ye), (U + .15, -.4, ye), (0, -1, 0), "#e4e2db", down=[(U - .12, -.06, h.ground(U, 0))])
    h.chimney(3.4, 7.2, .6, .6, 5.6, 7.2, "vh_brick")
    # A brick drive with two strips of white gravel, a clipped hedge at the left.
    drive = [(2.3, -7.0), (5.4, -7.0), (5.4, -.02), (2.3, -.02)]
    path = [(-.6, -2.0), (2.3, -2.0), (2.3, -.36), (-.6, -.36)]
    h.pave(drive)
    h.pave(path)
    for u in (3.05, 4.35):
        h.pave([(u, -7.0), (u + .45, -7.0), (u + .45, -.3), (u, -.3)], mesh="vh_gravel", lift=.05)
    box_hedge(h, [(-6.7, -5.4), (-6.7, 1.0)], .7, 1.3, step=1.7)  # noqa: F405
    rings = [world(h, drive), world(h, path)]  # noqa: F405
    h.export({"boxesGone": [world(h, [(2.2, -7.2), (5.6, -7.2), (5.6, 0), (2.2, 0)])], "clear": rings})  # noqa: F405


# ======================================================================================================================
# 122. x 780, z 505: a modern house of pale rose-grey brick with one dark strip of windows running round right under the
# wide wooden eaves of its low hipped roofs; a wing with the garage in yellower brick and solar panels at the right.
def strip_hip():
    h = Snapped("vh_strip_hip", [777.41, 522.43], ([782.53, 504.85], [777.05, 504.83]), 0, {  # noqa: F405
        "vh_brick": brick("#cdb9ab"), "vh_brick2": brick("#cdb78e"), "vh_roof": tiles("#6d6560"), "vh_paving": SLABS, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    WOOD, DARK = "#4c352a", "#2c2e31"
    EDGE = dict(under=WOOD, edge=DARK, board=.2)
    main = hipped(-2.74, 2.74, 0, 12.9, 4.92, .5, over=1.0, **EDGE)
    wing = hipped(2.2, 9.16, 5.14, 12.8, 4.62, .42, over=.9, **EDGE)
    body, side = [(-2.74, 0), (2.74, 0), (2.74, 12.85), (-2.75, 12.9)], [(2.74, 5.14), (9.16, 5.1), (9.15, 12.78), (2.74, 12.85)]
    FR = dict(frame=DARK, reveal=.12, sill=False)
    ops = [at((0, 0), 4.12, 5.0, .7, cols=4, **FR), at((.74, 0), .09, 1.02, 2.44, frame=DARK, reveal=.2, sill=False), at((2.74, 2.5), 4.12, 4.2, .7, cols=3, **FR),  # noqa: F405
           at((-2.74, 3.4), 4.12, 5.6, .7, cols=4, **FR), at((-2.74, 9.4), 4.12, 4.2, .7, cols=3, **FR), at((-2.74, 4.0), .09, 2.2, 2.44, cols=2, **FR), at((-2.75, 9.0), .9, 1.6, 1.4, cols=2, **FR)]  # noqa: F405
    bands = [(4.05, "vh_brick", None), (9, "vh_trim", DARK)]
    walls = shell(h, [main], [], ops, bands, ring=body)  # noqa: F405
    ws = shell(h, [wing], [], [at((4.72, 5.12), .02, 3.2, 2.36, kind="hole", reveal=.18, sill=False), at((7.7, 5.1), .06, 1.0, 2.3, kind="door", panels="glass", door=DARK, sill=False), at((5.95, 5.12), 3.86, 5.6, .66, cols=5, **FR),  # noqa: F405
                              at((9.15, 9), 3.86, 5.6, .66, cols=4, **FR), at((9.15, 8.2), .9, 1.6, 1.4, cols=2, **FR)], [(3.8, "vh_brick2", None), (9, "vh_trim", DARK)], mesh="vh_brick2", ring=side, skip=[(2.74, 9)])
    draw_roofs(h, [main, wing])  # noqa: F405
    annex(h, [(2.28, 12.86), (8.37, 12.79), (8.3, 17.51), (2.32, 17.6)], 3.0, mesh="vh_brick2", coping=DARK, skip=[(5, 12.82)], ops=[at((5.3, 17.55), .08, 4.0, 2.4, cols=3, **FR), at((2.3, 15.2), .08, 2.4, 2.4, cols=2, **FR)])  # noqa: F405
    f, g = Face(h, body, walls, (0, 0)), Face(h, side, ws, (5, 5.12))  # noqa: F405
    a, b = g.span(3.12, 6.32)
    leaf(h, *g.w, a, b, .02, 2.38, "#4a4e53", .18, ribs=.5, rib_color="#3a3d41")  # noqa: F405
    f.headers("#bca595", (.74, 1.02, 2.53))
    g.box("vh_trim", 7.0, 8.4, 2.5, 2.64, -.9, 0, DARK)
    solar(h, wing.planes[2], 4.0, 7.6, 5.4, 8.5, 3, 2)
    h.chimney(-.6, 7.0, .6, .6, 6.0, 7.35, "vh_brick", cap="#3a3c3f")
    drive = [(3.0, -6.4), (6.6, -6.4), (6.6, 5.0), (2.8, 5.0), (2.8, 0)]
    h.pave(drive)
    box_hedge(h, [(-3.4, -1.5), (2.3, -1.5)], .5, .5)  # noqa: F405
    h.export({"coversGone": [world(h, drive)], "clear": [world(h, drive)], "boxesGone": [world(h, drive)]})  # noqa: F405


# ======================================================================================================================
# 123. x 797, z 508: a bungalow with its broad low gable to the street: yellow brick, one wide window, a white front door
# between toothed dark brown bricks, a stone chimney on the left wall; ornamental grasses along the foot.
def yellow_gable():
    h = Snapped("vh_yellow_gable", [806.74, 515.86], ([802.13, 507.66], [793.14, 508.27]), 0, {  # noqa: F405
        "vh_brick": brick("#cfb176"), "vh_roof": tiles("#8a5243"), "vh_paving": PAVERS, "vh_wire": {"texture": "gravel", "tint": "#9a9892"}, "vh_grass_small": {"tint": "#a59a68"}, **MATS})  # noqa: F405
    U, DB, ES, K = 4.5, 14.95, 2.8, .56
    main = along_d(-U, U, 0, DB, ES, K, over=.35, verge=.3, under="#d9d6cd", edge="#8b8d8e", board=.2)  # noqa: F405
    body = [(-U, 0), (U, 0), (U, 14.9), (-U, DB)]
    FR = dict(frame="#e8e6df", reveal=.12)
    ops = [at((-2.28, 0), .45, 2.75, 1.7, cols=3, **FR), at((.36, 0), .15, .95, 2.1, kind="door", panels="glass", door="#e8e6df", sill=False), at((U, 3.2), 1.0, 1.5, 1.2, cols=2, **FR), at((U, 8.0), 1.0, 1.5, 1.2, cols=2, **FR), at((U, 12.2), 1.0, 1.1, 1.2, **FR),  # noqa: F405
           at((-U, 2.2), 1.0, 1.2, 1.2, cols=2, **FR), at((-U, 7.2), 1.0, 1.5, 1.2, cols=2, **FR), at((-1.8, 14.92), .08, 2.6, 2.1, cols=2, sill=False, **FR), at((2.2, 14.92), 1.0, 1.4, 1.2, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.2, "vh_brick", "#6d5a48")], ring=body)  # noqa: F405
    annex(h, [(-8.55, 8.49), (-U, 8.54), (-U, 13.78), (-8.53, 13.74)], 2.55, skip=[(-U, 11)], ops=[at((-6.5, 8.52), .04, 2.4, 2.15, kind="garage", door="#e0ded7", sill=False), at((-8.54, 11), 1.1, 1.2, .9, cols=2, **FR)])  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f, s = Face(h, body, walls, (0, 0)), Face(h, body, walls, (-U, 4))  # noqa: F405
    for i in range(12):  # the toothed bricks beside the door
        y, w = .15 + i * .19, .34 if i % 2 else .2
        f.box("vh_brick", -.115 - w, -.115, y, y + .19, -.02, 0, "#5d4334")
        f.box("vh_brick", .835, .835 + w, y, y + .19, -.02, 0, "#5d4334")
    f.box("vh_brick", -.45, 1.17, 2.25, 2.47, -.02, 0, "#5d4334")
    f.headers("#b99a60", (-2.28, 2.75, 2.15))
    f.box("vh_stone", -.4, 1.15, h.foot, .14, -.9, 0, "#8b8983")
    s.box("vh_wire", 4.0, 5.2, h.foot, 3.3, -.45, 0)
    h.box("vh_wire", -4.95, -4.4, 4.2, 5.0, 3.3, 5.7)
    h.box("vh_stone", -5.02, -4.33, 4.13, 5.07, 5.7, 5.8, "#77756f", bottom=True)
    ye = ES - K * .35 - .17
    for k in (-1, 1):
        h.gutter((k * (U + .35), -.2, ye), (k * (U + .35), DB + .2, ye), (k, 0, 0), "#8b8d8e", down=[(k * (U + .06), .3, h.ground(k * U, 0))])
    grasses(h, [(u, -.75 - .25 * (i % 2)) for i, u in enumerate((-4.1, -3.4, -2.7, -1.9, -1.2, 1.7, 2.4, 3.1, 3.9))], .85, 1)
    h.export()


# ======================================================================================================================
# 124. x 814, z 507: its neighbour in tan brick under a dark grey roof with white boards: up the middle of the gable a broad
# chimney of ochre and dark stones with an arched black cap; the wide window half behind its white roller shutter.
def stone_stack():
    h = Snapped("vh_stone_stack", [822.62, 513.04], ([819.08, 506.49], [810.1, 507.08]), 0, {  # noqa: F405
        "vh_brick": brick("#b89f7c"), "vh_roof": tiles("#5a5c60"), "vh_paving": PAVERS, **MATS})  # noqa: F405
    U, DB, ES, K = 4.5, 15.05, 2.98, .48
    main = along_d(-U, U, 0, DB, ES, K, over=.35, verge=.35, under="#e9e7e0", edge="#eceae4", board=.24)  # noqa: F405
    body = [(-U, 0), (U, 0), (U, 15.02), (-U, DB)]
    FR = dict(frame="#e8e6df", reveal=.14)
    kept = []
    ops = [at_with(kept, (2.41, 0), .66, 2.69, 1.64, cols=3, **FR), at_with(kept, (-U, 1.7), .8, 1.5, 1.4, cols=2, **FR), at_with(kept, (-U, 4.6), .8, 1.5, 1.4, cols=2, **FR),  # noqa: F405
           at((U, 2.6), .9, 1.4, 1.3, cols=2, **FR), at((U, 6.0), .08, 1.0, 2.1, kind="door", panels="glass", door="#e4e2da", sill=False), at((U, 10.5), .9, 1.4, 1.3, cols=2, **FR), at((-1.5, DB), .08, 2.4, 2.1, cols=2, sill=False, **FR), at((2.3, DB), .9, 1.4, 1.3, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.36, "vh_brick", "#7b6a57")], ring=body)  # noqa: F405
    f, s = Face(h, body, walls, (3, 0)), Face(h, body, walls, (-U, 3))  # noqa: F405
    rolled(h, f.w, kept[0][1], .5)
    rolled(h, s.w, kept[1][1], .7)
    rolled(h, s.w, kept[2][1], .35)
    f.headers("#a58a66", (2.41, 2.69, 2.3))
    WF = dict(frame="#ecebe5", reveal=.05, sill=False)
    room = [(-7.6, 6.77), (-U, 6.82), (-U, 10.8), (-7.67, 10.78)]
    annex(h, room, 2.62, mesh="vh_trim", coping="#e4e2db", top="#c9c8c2", skip=[(-U, 9)], ops=[at((-6.05, 6.8), .5, 2.7, 1.8, cols=3, **WF), at((-7.63, 8.8), .5, 3.6, 1.8, cols=4, **WF), at((-6.05, 10.8), .5, 2.7, 1.8, cols=3, **WF)])  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    # The chimney: one block, its face laid with stones of a few shades.
    h.box("vh_stone", -.7, .6, -.41, .5, h.foot, 5.95, "#6e6152")
    shades = ["#8f7750", "#5b5248", "#a48a5b", "#6d6152", "#4d4742", "#7f6d52"]
    y, row = h.ground(0, 0) - .1, 0
    while y < 5.9:
        t = .2 + .1 * h.rng.random()
        t = min(t, 5.95 - y)
        u = -.7
        while u < .59:
            w = min(.2 + .32 * h.rng.random(), .6 - u)
            w = .6 - u if .6 - u - w < .12 else w
            h.box("vh_stone", u + .008, u + w - .008, -.445, -.41, y + .008, y + t - .008, shades[h.rng.randrange(6)], bottom=True)
            u += w
        for k in (-1, 1):
            e = -.05 + k * .65
            for d in (-.41, .05):
                h.box("vh_stone", *sorted((e, e + k * .03)), d + .008, d + .44, y + .008, y + t - .008, shades[h.rng.randrange(6)], bottom=True)
        y += t
        row += 1
    n = 8
    for i in range(n):  # the arched cap on four feet
        a, b = math.pi * i / n, math.pi * (i + 1) / n  # noqa: F405
        p, q = (-.05 - .72 * math.cos(a), 6.1 + .3 * math.sin(a)), (-.05 - .72 * math.cos(b), 6.1 + .3 * math.sin(b))  # noqa: F405
        out = (-math.cos((a + b) / 2), 0, math.sin((a + b) / 2))  # noqa: F405
        h.poly("vh_trim", [(p[0], -.5, p[1]), (q[0], -.5, q[1]), (q[0], .58, q[1]), (p[0], .58, p[1])], out, "#1f2123")
        h.poly("vh_trim", [(p[0], -.5, p[1] - .03), (q[0], -.5, q[1] - .03), (q[0], .58, q[1] - .03), (p[0], .58, p[1] - .03)], tuple(-v for v in out), "#1f2123")
    for u in (-.7, .55):
        for d in (-.4, .45):
            h.box("vh_frames_small", u, u + .05, d, d + .05, 5.95, 6.14, "#1f2123")
    ye = ES - K * .35 - .2
    for k in (-1, 1):
        h.gutter((k * (U + .35), -.25, ye), (k * (U + .35), DB + .25, ye), (k, 0, 0), "#e8e6e0", down=[(k * (U + .06), .3, h.ground(k * U, 0))])
    h.export()


# ======================================================================================================================
# 125. x 838, z 504: a sharp modern box in dark standing-seam metal: one long strip of windows upstairs, a wooden door set
# back in the front, a tall narrow slot of glass at the right; black gravel with small clipped trees before it.
def metal_cube():
    h = Snapped("vh_metal_cube", [833.33, 517.19], ([844.51, 503.45], [831.34, 505.68]), 0, {  # noqa: F405
        "vh_clad": {"texture": "cladding", "tint": "#5e6268", "stretch": (1.4, 1), "normalScale": .9}, "vh_roof": {"texture": "cladding", "tint": "#54585d", "stretch": (1.4, 1), "normalScale": .7, "rough": .6},
        "vh_gravel": {"texture": "gravel", "tint": "#4b4c4f"}, "vh_paving": SLABS, "vh_shrub_small": {"texture": "hedge", "tint": "#8b9a78"}, "vh_grass_small": {"tint": "#7f9152"}, **MATS})  # noqa: F405
    also_replaces(h, [845.423, 507.703])  # the data's flat front roof # noqa: F405
    U, DARK = 6.68, "#26282b"
    pl = [eave((0, 0), (0, 1), 7.1, .06)]  # noqa: F405
    EDGE = dict(under=DARK, edge=DARK, board=.22, ridge_r=0)
    a, b = Roof([(-6.8, -.06), (6.74, -.06), (6.74, 8.78), (-6.8, 8.78)], pl, **EDGE), Roof([(-2.52, 8.7), (6.74, 8.7), (6.74, 11.75), (-2.52, 11.75)], pl, **EDGE)  # noqa: F405
    body = [(-U, 0), (U, 0), (6.64, 11.68), (-2.46, 11.69), (-2.51, 8.78), (-6.76, 8.75)]
    FR = dict(frame=DARK, reveal=.12, sill=False)
    kept = []
    ops = [at_with(kept, (-1.48, 0), 5.3, 7.6, 1.0, cols=8, **FR), at((1.8, 0), .05, 1.15, 2.35, kind="hole", reveal=.7, sill=False), at((U, 7.2), 4.75, .8, 2.45, **FR), at((U, 4.9), 4.75, 1.6, .85, cols=2, **FR),  # noqa: F405
           at((-6.72, 4.4), 5.05, 1.7, .85, cols=2, **FR), at((-6.72, 4.4), .06, 3.0, 2.3, cols=2, **FR), at((2.1, 11.68), .06, 6.6, 2.45, cols=4, **FR), at((2.1, 11.68), 4.3, 5.2, 1.7, cols=4, **FR), at((-4.6, 8.77), .06, 2.8, 2.4, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [a, b], [], ops, [(.12, "vh_stone", "#4a4c4e")], mesh="vh_clad", ring=body)  # noqa: F405
    draw_roofs(h, [a, b])  # noqa: F405
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (U, 5))  # noqa: F405
    o = kept[0][1]
    for i, c in ((0, "#d9d8d2"), (1, "#d9d8d2"), (4, "#cfcec8"), (6, "#d9d8d2")):  # panes with their blind down
        s0 = o.s - o.w / 2 + o.w * i / 8
        h.poly("vh_trim", [f.W(s0 + .05, o.y + .05, .104), f.W(s0 + o.w / 8 - .05, o.y + .05, .104), f.W(s0 + o.w / 8 - .05, o.y + o.h - .05, .104), f.W(s0 + .05, o.y + o.h - .05, .104)], f.N, c)
    leaf(h, *f.w, *f.span(1.225, 2.375), .05, 2.4, "#7a5a40", .7)  # noqa: F405
    f.box("vh_metal_small", 1.36, 1.4, .7, 1.7, .56, .6, "#a9acae")
    f.box("vh_stone", 1.2, 2.4, h.foot, .05, -.5, .7, "#6b6d6f")
    for d in (2.4, 9.6):
        r.box("vh_metal_small", d - .06, d + .06, 2.3, 2.6, -.1, 0, "#1c1e20")
    bed = [(-6.6, -5.2), (.6, -5.2), (.6, -.1), (-6.6, -.1)]
    path, right = [(.6, -5.2), (3.0, -5.2), (3.0, -.1), (.6, -.1)], [(3.0, -5.2), (6.6, -5.2), (6.6, -.1), (3.0, -.1)]
    h.pave(bed, mesh="vh_gravel", cell=1.5)
    h.pave(right, mesh="vh_gravel", cell=1.5)
    h.pave(path)
    small_tree(h, -4.6, -2.6, 1.5, (.75, .75, .6), 2)
    small_tree(h, -1.6, -3.4, 1.35, (.65, .65, .55), 5)
    small_tree(h, 4.8, -2.8, 1.45, (.7, .7, .55), 8)
    grasses(h, [(-5.8, -1.0), (-5.1, -.8), (-3.4, -1.1), (-2.7, -.9), (-.6, -1.0), (3.6, -.9), (5.7, -1.1), (6.1, -3.9), (-5.9, -4.4)], 1.0, 3)
    for i, (u, d) in enumerate(((-3.2, -4.3), (-.3, -2.4), (3.8, -4.2), (5.9, -2.1))):
        rr = .34 + .05 * i
        clipped(h, "vh_shrub_small", u, d, h.ground(u, d) + rr * .6, (rr, rr, rr * .8), i, rings=6, steps=11, rough=.1)  # noqa: F405
    front = world(h, [(-6.7, -5.4), (6.7, -5.4), (6.7, 0), (-6.7, 0)])  # noqa: F405
    h.export({"coversGone": [front], "clear": [front], "boxesGone": [front]})


# ======================================================================================================================
# 126. x 748, z 621: a small square cottage of red-brown brick under a dark hipped roof with wide eaves: three white
# windows in a row, a brick chimney over the right slope, its door on the gravel drive at the side.
def hip_cottage():
    h = Snapped("vh_hip_cottage", [751.5, 613.23], ([747.22, 617.11], [748.82, 624.93]), 0, {  # noqa: F405
        "vh_brick": brick("#a3705a"), "vh_roof": tiles("#54565a"), "vh_gravel": {"texture": "gravel", "tint": "#b7b2a6"}, **MATS})  # noqa: F405
    also_replaces(h, [767.486, 613.127])  # the data's flat roof over the back  # noqa: F405
    U, DB = 3.99, 17.25
    main = hipped(-U, U, 0, DB, 3.55, .5, over=.55, under="#e2dfd6", edge="#d9d6cc", board=.18)
    body = [(-U, 0), (U, 0), (U, DB), (-4.0, DB)]
    FR = dict(frame="#eae8e1", reveal=.14)
    ops = [at((u, 0), 1.0, w, 1.85, cols=2, transom=.68, **FR) for u, w in ((-2.04, 1.42), (0, 1.37), (2.04, 1.36))]  # noqa: F405
    ops += [at((U, 2.6), 1.0, 1.2, 1.5, cols=2, **FR), at((U, 5.4), .1, .95, 2.2, kind="door", panels="glass", door="#e0ded6", sill=False), at((U, 9.0), 1.0, 1.4, 1.4, cols=2, **FR), at((U, 13.5), 1.0, 1.4, 1.4, cols=2, **FR),  # noqa: F405
            at((-U, 2.5), 1.0, 1.2, 1.5, cols=2, **FR), at((-U, 13.8), 1.0, 1.4, 1.4, cols=2, **FR), at((0, DB), .1, 2.4, 2.2, cols=2, sill=False, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.35, "vh_brick", "#6f5145")], ring=body)  # noqa: F405
    annex(h, [(-6.93, 4.97), (-U, 4.88), (-U, 10.04), (-7.03, 10.03)], 2.75, skip=[(-U, 7)], ops=[at((-5.5, 4.92), .06, 2.2, 2.15, kind="garage", door="#dcdad3", sill=False), at((-6.98, 7.5), 1.2, 1.0, .9, **FR)])  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (U, 5))  # noqa: F405
    f.headers("#8d5c48", (-2.04, 1.42, 2.85), (0, 1.37, 2.85), (2.04, 1.36, 2.85))
    r.headers("#8d5c48", (2.6, 1.2, 2.5), (9.0, 1.4, 2.4))
    r.box("vh_stone", 4.8, 6.0, h.foot, .1, -.7, 0, BLUESTONE)  # noqa: F405
    h.chimney(2.7, 6.4, .62, .62, 4.2, 7.2, "vh_brick", pots=((0, 0),))
    ye = 3.55 - .16
    h.gutter((-U - .5, -.55, ye), (U + .5, -.55, ye), (0, -1, 0), "#cfccc3", down=[(-U + .1, -.06, h.ground(-U, 0))])
    drive = [(4.3, -6.0), (7.0, -6.0), (7.0, 12.0), (4.05, 12.0), (4.05, 0)]
    h.pave(drive, mesh="vh_gravel", cell=1.5)
    h.export({"coversGone": [world(h, drive)], "clear": [world(h, drive)], "boxesGone": [world(h, drive)]})  # noqa: F405


# ======================================================================================================================
# 127. x 742, z 636: an old narrow house with its steep gable on the pavement: brick painted white over a dark red-brown
# foot, white boards over the openings, two iron wall anchors, a white glazed door; a black iron gate at its left.
def painted_gable():
    h = Snapped("vh_painted_gable", [754.11, 627.25], ([741.07, 632.85], [742.28, 639.68]), 0, {  # noqa: F405
        "vh_brick": brick("#efebe2"), "vh_roof": tiles("#5b5551"), **MATS})  # noqa: F405
    U, ES, K = 3.47, 3.8, .98
    main = along_d(-U, 3.4, 0, 13.95, ES, K, over=.14, verge=.06, under="#6a625b", edge="#dcd9d1", board=.13)  # noqa: F405
    body = [(-U, 0), (U, 0), (3.41, 2.36), (3.16, 13.95), (-3.31, 13.9)]
    FR = dict(frame="#efede6", reveal=.12)
    ops = [at((-1.81, 0), 3.0, .62, .8, **FR), at((2.14, 0), 3.0, .58, .8, **FR), at((-1.79, 0), .9, .85, 1.37, transom=.7, **FR), at((2.12, 0), .9, .79, 1.37, transom=.7, **FR),  # noqa: F405
           at((.48, 0), .12, .82, 2.2, kind="door", panels="glass", door="#e9e7e0", sill=False), at((3.3, 6.0), 1.0, 1.1, 1.2, cols=2, **FR), at((3.2, 10.5), 1.0, 1.1, 1.2, cols=2, **FR),  # noqa: F405
           at((-3.4, 4.2), 1.0, 1.1, 1.2, cols=2, **FR), at((-.1, 13.92), 4.2, .9, 1.0, cols=2, **FR), at((.4, 13.92), 1.0, 1.4, 1.2, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.68, "vh_brick", "#5e3a34")], ring=body)  # noqa: F405
    annex(h, [(-6.66, 8.41), (-3.38, 8.44), (-3.31, 13.88), (-6.7, 13.85)], 2.6, skip=[(-3.35, 11)], ops=[at((-5.1, 8.42), .06, 1.0, 2.05, kind="door", panels="glass", door="#e0ded6", sill=False)])  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))  # noqa: F405
    f.beams("#f1efe8", (-1.81, .62, 3.8), (2.14, .58, 3.8), (-1.79, .85, 2.27), (2.12, .79, 2.27), (.48, .82, 2.32), tall=.15, over=.14)
    for u in (-3.3, 3.1):
        f.box("vh_metal_small", u - .025, u + .025, 2.5, 3.2, -.05, 0, "#26282a")
        f.box("vh_metal_small", u - .1, u + .1, 2.82, 2.87, -.055, 0, "#26282a")
    f.box("vh_stone", -.1, 1.05, h.foot, .11, -.42, 0, BLUESTONE)  # noqa: F405
    h.rod("vh_metal_small", (-U + .16, -.06, h.ground(-U, 0)), (-U + .16, -.06, ES - .1), .045, 7, "#dedcd5")
    y = main.height(2.3, 5.2)
    h.box("vh_brick", 2.0, 2.6, 4.9, 5.5, y - .5, 7.5)
    h.box("vh_stone", 1.95, 2.65, 4.85, 5.55, 7.5, 7.58, "#8c8882", bottom=True)
    h.rod("vh_metal_small", (2.3, 5.2, 7.58), (2.3, 5.2, 8.7), .09, 9, "#9a9da0")
    h.rod("vh_metal_small", (2.3, 5.2, 8.72), (2.3, 5.2, 8.8), .16, 9, "#9a9da0")
    railing(h, (-6.4, .25), (-3.6, .25), 1.85)  # noqa: F405
    for i in range(7):  # its iron rings
        u = -6.2 + 2.4 * i / 6
        g = h.ground(-5, .25) + 1.25
        for j in range(8):
            a, b = math.tau * j / 8, math.tau * (j + 1) / 8  # noqa: F405
            h.rod("vh_metal_small", (u + .13 * math.cos(a), .25, g + .13 * math.sin(a)), (u + .13 * math.cos(b), .25, g + .13 * math.sin(b)), .012, 3, "#23262a")  # noqa: F405
    h.export()


# ======================================================================================================================
# 128. x 746, z 645: a house of warm orange brick, three windows wide under half-closed white roller shutters, a small
# chimney at each end of the ridge; at the right a lower garage with a black door, the gable over it hung with slates.
def orange_brick():
    h = Snapped("vh_orange_brick", [752.47, 642.02], ([744.73, 639.97], [746.47, 649.83]), 0, {  # noqa: F405
        "vh_brick": brick("#c98a62"), "vh_roof": tiles("#6f655e"), "vh_render": render("#dcd8ce"), "vh_slate": tiles("#45484d", 1.0), **MATS})  # noqa: F405
    UM, DB, ES, K, EL, KL = 1.75, 6.48, 6.08, .76, 4.0, .86
    EDGE = dict(under="#5b4335", edge="#5b4335", board=.2)
    main, wing = along_u(-5.05, UM, 0, DB, ES, K, over=.3, verge=.12, **EDGE), along_u(UM - .05, 4.98, 0, DB, EL, KL, over=.3, verge=.12, **EDGE)  # noqa: F405
    body, side = [(-5.01, 0), (UM, 0), (UM, 6.47), (-5.15, 6.45)], [(UM, 0), (5.01, 0), (4.95, 6.5), (UM, 6.47)]
    FR = dict(frame="#e9e7e0", reveal=.15)
    kept = []
    ops = [at_with(kept, (-3.72, 0), 3.85, 1.61, 1.28, cols=2, **FR), at_with(kept, (-1.66, 0), 3.85, 1.08, 1.28, **FR), at_with(kept, (.415, 0), 3.85, 1.65, 1.28, cols=2, **FR), at_with(kept, (-3.74, 0), 1.0, 1.64, 1.5, cols=2, **FR),  # noqa: F405
           at_with(kept, (.415, 0), 1.0, 1.65, 1.5, cols=2, **FR), at((-1.685, 0), .1, .89, 2.3, kind="door", panels="glass", door="#5a3f31", sill=False),  # noqa: F405
           at((-5.1, 3.2), 3.9, 1.0, 1.2, **FR), at((-3.6, 6.45), 3.9, 1.3, 1.2, cols=2, **FR), at((.2, 6.46), 3.9, 1.3, 1.2, cols=2, **FR), at((.2, 6.46), .9, 1.5, 1.4, cols=2, **FR)]  # noqa: F405
    FOOT = [(.48, "vh_stone", "#7b7873")]
    walls = shell(h, [main], [], ops, FOOT, ring=body, skip=[(UM, 3)])  # noqa: F405
    shell(h, [main], [], [], [], mesh="vh_slate", ring=body, skip=[(-2, 0), (-2, 6.46), (-5.1, 3)])  # noqa: F405
    ws = shell(h, [wing], [], [at((3.33, 0), .02, 2.26, 2.14, kind="hole", reveal=.2, sill=False), at((3.3, 6.48), .08, 1.0, 2.1, kind="door", panels="glass", door="#6b6d6e", sill=False)], FOOT, ring=side, skip=[(4.98, 3), (UM, 3)])  # noqa: F405
    shell(h, [wing], [], [at((4.98, 3.2), 3.4, .9, 1.0, **FR)], FOOT, mesh="vh_render", ring=side, skip=[(3, 0), (3, 6.48), (UM, 3)])  # noqa: F405
    annex(h, [(-5.24, 6.47), (-1.66, 6.47), (-1.74, 10.57), (-5.24, 10.55)], 2.8, skip=[(-3, 6.47)], ops=[at((-3.5, 10.56), .08, 2.2, 2.1, cols=2, sill=False, **FR)])  # noqa: F405
    draw_roofs(h, [main, wing])  # noqa: F405
    f, g = Face(h, body, walls, (0, 0)), Face(h, side, ws, (3, 0))  # noqa: F405
    for (_, o), part in zip(kept, (.5, .3, .5, .35, .5)):
        rolled(h, f.w, o, part)
        shutter_box(h, *f.w, o)  # noqa: F405
    f.headers("#b0714c", (-1.685, .89, 2.4), (-3.74, 1.64, 2.5), (.415, 1.65, 2.5))
    a, b = g.span(2.2, 4.46)
    leaf(h, *g.w, a, b, .02, 2.16, "#1f2123", .2, ribs=.42, rib_color="#34373a")  # noqa: F405
    g.box("vh_trim", 1.95, 4.75, 2.16, 2.4, -.05, .02, "#3a2c24")
    f.box("vh_stone", -2.25, -1.1, h.foot, .1, -.4, 0, BLUESTONE)  # noqa: F405
    RY = ES + K * DB / 2
    h.chimney(-4.5, DB / 2, .5, .5, RY - .6, RY + .75, "vh_brick")
    h.chimney(1.25, DB / 2, .5, .5, RY - .6, RY + .75, "vh_brick")
    ye, yl = ES - K * .3 - .18, EL - KL * .3 - .18
    h.gutter((-5.1, -.3, ye), (UM + .1, -.3, ye), (0, -1, 0), "#55433a", down=[(-4.88, -.06, h.ground(-5, 0))])
    h.gutter((UM + .15, -.3, yl), (5.05, -.3, yl), (0, -1, 0), "#55433a", down=[(4.88, -.06, h.ground(5, 0))])
    front = [(1.9, -2.6), (5.0, -2.6), (5.0, 0), (1.9, 0)]
    h.export({"boxesGone": [world(h, front)]})  # noqa: F405


# ======================================================================================================================
# 129. x 682, z 522: a villa of whitish grey brick under broad brown hipped roofs: a tall frame of blue-grey stone holds the
# pale front door and the glass over it, slim windows two by two, a tall white chimney; the garage wing comes forward.
def pale_villa():
    h = Snapped("vh_pale_villa", [678.63, 533.26], ([682.19, 526.98], [681.5, 516.65]), 0, {  # noqa: F405
        "vh_brick": brick("#dcd6ca"), "vh_roof": tiles("#77594a"), "vh_paving": PAVERS, "vh_shrub_small": {"texture": "hedge", "tint": "#7f9455"}, "vh_bloom_small": {"texture": "hedge", "tint": "#b58a96"}, **MATS})  # noqa: F405
    DARK, STONEB = "#3b2f2a", "#66717a"
    EDGE = dict(under="#4a3b34", edge=DARK, board=.22)
    main = hipped(-5.18, 5.18, 0, 10.9, 5.3, .64, over=.95, **EDGE)
    wing = hipped(-11.2, -5.19, -3.52, 13.3, 2.62, .55, over=.6, **EDGE)
    body, side = [(-5.18, 0), (5.18, 0), (5.11, 10.89), (-5.15, 10.95)], [(-11.2, -3.52), (-5.2, -3.52), (-5.18, 13.3), (-11.1, 13.3)]
    FR = dict(frame="#3f3631", reveal=.16)
    ops = [at((-2.81, 0), .1, 2.5, 4.45, cols=2, transom=.56, frame="#4a4f54", reveal=.3, sill=False)]  # noqa: F405
    ops += [at((2.47, 0), 4.06, .7, 1.34, **FR), at((3.57, 0), 4.06, .7, 1.34, **FR), at((2.49, 0), .4, .74, 2.07, **FR), at((3.545, 0), .4, .71, 2.07, **FR),  # noqa: F405
            at((5.16, 2.2), 4.06, 1.2, 1.34, cols=2, **FR), at((5.14, 7.6), 4.06, 1.2, 1.34, cols=2, **FR), at((5.16, 2.6), .4, 1.6, 2.07, cols=2, **FR), at((5.14, 7.6), .08, 2.4, 2.3, cols=2, sill=False, **FR),  # noqa: F405
            at((-2.6, 10.93), 4.06, 1.4, 1.34, cols=2, **FR), at((2.4, 10.9), 4.06, 1.4, 1.34, cols=2, **FR), at((-1.6, 10.93), .08, 3.4, 2.35, cols=3, sill=False, **FR), at((3.0, 10.9), .9, 1.6, 1.4, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.3, "vh_stone", STONEB)], ring=body)  # noqa: F405
    ws = shell(h, [wing], [], [at((-8.54, -3.52), .02, 3.82, 2.05, kind="hole", reveal=.18, sill=False), at((-11.18, 2.0), 1.1, 1.4, .9, cols=2, **FR), at((-11.15, 7.5), 1.1, 1.4, .9, cols=2, **FR), at((-8.1, 13.3), .9, 1.6, 1.3, cols=2, **FR)],  # noqa: F405
               [(.3, "vh_stone", STONEB)], ring=side)
    draw_roofs(h, [main, wing])  # noqa: F405
    f, g = Face(h, body, walls, (0, 0)), Face(h, side, ws, (-8, -3.52))  # noqa: F405
    for u0, u1, y0, y1 in ((-4.27, -4.06, h.foot, 4.8), (-1.56, -1.35, h.foot, 4.8), (-4.06, -1.56, 4.55, 4.8)):
        f.box("vh_stone", u0, u1, y0, y1, -.12, .02, STONEB)
    f.box("vh_trim", -4.06, -1.56, 2.4, 2.62, .1, .29, STONEB)
    leaf(h, *f.w, *f.span(-3.3, -2.3), .1, 2.4, "#cfccc2", .28)  # noqa: F405
    f.box("vh_metal_small", -2.45, -2.42, .8, 1.7, .17, .21, "#6d7174")
    f.box("vh_stone", -4.4, -1.2, h.foot, .1, -.8, .3, "#7c7f81")
    leaf(h, *g.w, *g.span(-10.45, -6.63), .02, 2.07, "#5f6265", .18, ribs=.5, rib_color="#4b4e51")  # noqa: F405
    for a, b in ((-5.18, -4.27), (-1.35, 2.05), (3.98, 5.18)):
        f.box("vh_trim", a, b, 3.98, 4.06, -.02, 0, "#4a4340")
    h.box("vh_brick", 4.0, 4.85, 4.6, 5.5, 5.5, 10.3)
    for u in (4.02, 4.75):
        for d in (4.62, 5.4):
            h.box("vh_metal_small", u, u + .08, d, d + .08, 10.3, 10.6, "#1f2123")
    h.box("vh_trim", 3.92, 4.93, 4.52, 5.58, 10.6, 10.68, "#1f2123", bottom=True)
    e = 5.3 - .2
    h.gutter((-6.0, -.95, e), (6.0, -.95, e), (0, -1, 0), DARK, down=[(5.0, -.06, h.ground(5, 0))])
    h.gutter((-11.7, -4.12, 2.42), (-4.7, -4.12, 2.42), (0, -1, 0), DARK)
    drive, path = [(-10.8, -9.5), (-6.2, -9.5), (-5.6, -3.55), (-11.1, -3.55)], [(-5.1, -3.2), (-1.0, -3.2), (-1.0, -.8), (-5.1, -.8)]
    h.pave(drive)
    h.pave(path)
    for i, u in enumerate((1.2, 3.4, 5.6)):
        small_tree(h, u, -5.2, 1.7, (.62, .62, .62), i, stake=True)
    for i in range(9):
        u, d = -.2 + 5.6 * i / 8, -1.3 - .5 * (i % 2)
        r = .32 + .08 * (i % 3)
        clipped(h, "vh_bloom_small" if i % 3 == 1 else "vh_shrub_small", u, d, h.ground(u, d) + r * .7, (r, r, r * .9), i, rings=6, steps=11, rough=.12)  # noqa: F405
    rings = [world(h, drive), world(h, path), world(h, [(-1, -6), (6.2, -6), (6.2, 0), (-1, 0)])]  # noqa: F405
    h.export({"coversGone": rings[:2], "clear": rings, "boxesGone": rings[:1]})


# ======================================================================================================================
# 130. x 732, z 682: a white modern house behind a white garden wall: a low ground floor with a deep white band, and set
# back on it a box under a far-reaching flat roof, its windows behind a long screen of upright black slats.
def black_band():
    h = Snapped("vh_black_band", [722.03, 686.34], ([733.02, 688.56], [730.1, 676.35]), 0, {  # noqa: F405
        "vh_brick": render("#d9d7d1"), "vh_clad": RIBS, "vh_paving": SLABS, **MATS})  # noqa: F405
    also_replaces(h, [730.73, 676.2])  # the data's thin awning, where our band runs # noqa: F405
    DARK = "#26282b"
    low = [(-7.33, 0), (6.28, 0), (6.28, 10.77), (-1.56, 10.78), (-1.56, 10.17), (-7.33, 10.17)]
    up = [(-3.22, 4.5), (6.28, 4.5), (6.28, 10.77), (-1.56, 10.78), (-1.56, 10.17), (-3.22, 10.17)]
    FR = dict(frame=DARK, reveal=.16, sill=False)
    annex(h, low, 3.2, coping=DARK, ops=[at((-4.6, 0), .06, 3.2, 2.45, cols=2, **FR), at((-.6, 0), .06, 1.15, 2.4, kind="door", panels="glass", door=DARK, sill=False), at((3.4, 0), .06, 4.2, 2.45, cols=3, **FR), at((-7.33, 4), .06, 2.8, 2.4, cols=2, **FR),  # noqa: F405
                                                  at((6.28, 5), 1.0, 1.4, 1.3, cols=2, **FR), at((3.0, 10.77), .06, 4.6, 2.4, cols=3, **FR), at((-4.4, 10.17), .06, 2.8, 2.4, cols=2, **FR)])
    uw = shell(h, [], [(up, 5.95)], [at((-1.4, 4.5), 3.95, 2.4, 1.4, cols=2, **FR), at((2.1, 4.5), 3.95, 2.4, 1.4, cols=2, **FR), at((5.0, 4.5), 3.95, 1.3, 1.4, **FR), at((-3.22, 7.4), 3.95, 1.6, 1.4, cols=2, **FR), at((6.28, 7.6), 3.95, 1.6, 1.4, cols=2, **FR),  # noqa: F405
                                      at((1.0, 10.77), 3.95, 2.2, 1.4, cols=2, **FR), at((4.4, 10.77), 3.95, 1.4, 1.4, **FR)], [], ring=up, bottoms=[((0, 4.5), 3.1), ((-3.22, 7), 3.1)])  # noqa: F405
    f = Face(h, up, uw, (0, 4.5))  # noqa: F405
    f.slatted(-3.3, 3.6, 3.7, 5.5, -.2, -.12)
    f.box("vh_trim", -3.34, 3.64, 3.62, 3.7, -.22, 0, DARK)
    f.box("vh_trim", -3.34, 3.64, 5.5, 5.58, -.22, 0, DARK)
    # The two white slabs: the band over the ground floor, the roof that reaches out at the left.
    h.box("vh_brick", -7.95, 6.9, -.65, 0, 2.6, 3.2, bottom=True)
    h.box("vh_brick", -7.95, -7.33, 0, 4.4, 2.6, 3.2, bottom=True)
    h.box("vh_stone", -7.98, 6.93, -.68, .06, 3.2, 3.26, DARK)
    h.box("vh_brick", -4.75, 6.5, 3.75, 10.95, 5.9, 6.25, bottom=True)
    h.box("vh_stone", -4.8, 6.55, 3.7, 11.0, 6.25, 6.32, DARK)
    # The garden wall and a black gate at either side of it.
    d = -4.6
    for a, b in ((-4.4, 0), (0, 4.4)):
        lo = min(h.ground(a, d), h.ground(b, d))
        h.box("vh_brick", a, b, d - .12, d + .12, lo - .3, lo + 2.1)
        h.box("vh_stone", a, b, d - .15, d + .15, lo + 2.1, lo + 2.16, DARK)
        h.block("nb_white", [(a, d - .12), (b, d - .12), (b, d + .12), (a, d + .12)], lo - .3, lo + 2.1)
    for a, b in ((-7.6, -4.5), (4.5, 7.6)):
        lo = h.ground((a + b) / 2, d)
        h.box("vh_clad", a, b, d - .03, d + .03, lo + .06, lo + 1.95, bottom=True)
        for u in (a, b):
            h.box("vh_metal_small", u - .05, u + .05, d - .05, d + .05, lo - .2, lo + 2.0, DARK)
        h.block("steel", [(a, d - .05), (b, d - .05), (b, d + .05), (a, d + .05)], lo, lo + 1.95)
    court = [(-7.6, d), (7.6, d), (7.6, -.02), (-7.6, -.02)]
    h.pave(court)
    h.export({"clear": [world(h, court)], "coversGone": [world(h, court)], "boxesGone": [world(h, court)]})  # noqa: F405


# ======================================================================================================================
# 131. x 729, z 717: a long whitewashed cottage under old orange-brown pantiles: dark shutters beside its windows, an arched
# dark door, an arched garage edged with brick at the right, a low white lean-to beyond it; a tall beech hedge in front.
def tile_cottage():
    h = Snapped("vh_tile_cottage", [718.82, 710.0], ([730.84, 726.29], [727.44, 708.37]), 0, {  # noqa: F405
        "vh_brick": render("#e0ddd4"), "vh_brick2": brick("#a86e55"), "vh_roof": tiles("#b0714f", 1.0), "vh_hedge": {"texture": "hedge", "tint": "#7d8560"}, "vh_paving": {"texture": "pavers", "tint": "#8b8379"}, **MATS})  # noqa: F405
    also_replaces(h, [720.43, 705.96])  # the plain carport of the data, where our lean-to stands # noqa: F405
    U, DB, ES, K = 9.12, 8.84, 3.9, .77
    DARK = "#33302d"
    main = along_u(-U, U, 0, DB, ES, K, over=.22, verge=.08, under="#6a5648", edge="#5b4a3e", board=.14)  # noqa: F405
    body = [(-U, 0), (U, 0), (U, 8.8), (-U, DB)]
    FR = dict(frame=DARK, reveal=.16)
    wins = [(-6.995, .82), (-5.245, .82), (-.37, .9), (3.23, .9)]
    ops = [at((u, 0), 1.0, w, 1.85, cols=2, transom=.7, **FR) for u, w in wins]  # noqa: F405
    ops += [at((-2.815, 0), .06, 1.29, 3.0, kind="hole", reveal=.25, sill=False), at((7.2, 0), .02, 2.35, 3.0, kind="hole", reveal=.25, sill=False),  # noqa: F405
            at((-U, 2.6), 1.0, 1.0, 1.4, cols=2, **FR), at((-U, 4.4), 4.8, .9, 1.1, cols=2, **FR), at((U, 4.4), 4.8, .9, 1.1, cols=2, **FR)]  # noqa: F405
    ops += [at((u, 8.82), 1.0, 1.2, 1.4, cols=2, **FR) for u in (-6.6, -1.0, 6.2)] + [at((2.6, 8.82), .06, 2.4, 2.2, cols=2, sill=False, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.4, "vh_stone", "#4b4743")], ring=body)  # noqa: F405
    annex(h, [(U, .13), (12.8, .11), (12.79, 6.44), (U, 6.38)], 2.9, coping="#8c8882", skip=[(U, 3)], ops=[at((10.95, .12), .04, 1.0, 2.1, kind="door", panels="glass", door=DARK, sill=False), at((12.8, 3.3), 1.1, 1.2, .9, cols=2, **FR)])  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))  # noqa: F405
    for u, w in wins:
        for k in (-1, 1):
            a = u + k * (w / 2 + .02)
            f.box("vh_frames_small", *sorted((a, a + k * .34)), .98, 2.87, -.05, 0, DARK)
    a, b = f.span(-3.46, -2.17)
    planks(h, *f.w, a, b, .06, 3.06, "#3d3631", "#26221f", .25)  # noqa: F405
    arch_head(h, *f.w, a, b, 2.7, .36, .25, "vh_brick", color="#d3cfc5")  # noqa: F405
    a, b = f.span(6.025, 8.375)
    planks(h, *f.w, a, b, .02, 3.02, "#4b4038", "#2e2824", .25)  # noqa: F405
    arch_head(h, *f.w, a, b, 2.5, .52, .25, "vh_brick", ring=.03, color="#d3cfc5")  # noqa: F405
    seg_arch(h, *f.w, a, b, 2.5, .52, .26, "vh_brick2", None, steps=12)  # noqa: F405
    for q0, q1 in ((5.8, 6.025), (8.375, 8.6)):
        f.box("vh_brick2", q0, q1, .02, 2.5, -.02, 0)
    f.box("vh_stone", -3.6, -2.0, h.foot, .06, -.45, .25, BLUESTONE)  # noqa: F405
    eaves_gutters(h, -U, U, 0, DB, ES, K, "#6d6a65", over=.22, down=(-U + .2, U - .2))  # noqa: F405
    RY = ES + K * DB / 2
    h.chimney(-4.1, DB / 2, .55, .55, RY - .6, RY + .7, "vh_stone", color="#4b4541")
    box_hedge(h, [(-8.2, -7.2), (4.6, -7.2)], .8, 1.9, step=2.1)  # noqa: F405
    drive = [(4.9, -13.0), (8.9, -13.0), (8.9, -.02), (4.9, -.02)]
    path = [(-9.0, -1.8), (4.9, -1.8), (4.9, -.02), (-9.0, -.02)]
    h.pave(drive)
    h.pave(path)
    h.export({"coversGone": [world(h, [(-14, -16), (14, -16), (14, 0), (-14, 0)])], "boxesGone": [world(h, drive)], "clear": [world(h, drive), world(h, [(-8.8, -7.8), (4.9, -7.8), (4.9, -6.6), (-8.8, -6.6)])]})  # noqa: F405


# ======================================================================================================================
# 132. x 726, z 656: a long flat-roofed pair in brown-grey brick, each half the other's mirror: a tall window over a box of
# dark timber slats that comes down beside the glass doors, a low wing at either end; pots with olive trees, trained trees.
def long_pair():
    h = Snapped("vh_long_pair", [725.77, 656.15], ([728.17, 665.57], [723.41, 646.73]), 0, {  # noqa: F405
        "vh_brick": brick("#847268"), "vh_paving": SLABS, "vh_shrub_small": {"texture": "hedge", "tint": "#6f8a4a"}, "vh_hedge": {"texture": "hedge", "tint": "#5f7a42"}, **MATS})  # noqa: F405
    also_replaces(h, [717.16, 658.32])  # noqa: F405
    also_replaces(h, [726.134, 654.569])  # the data's flat roof # noqa: F405
    U, DB, TOP, DARK = 9.72, 8.95, 6.55, "#2b2d30"
    body = [(-U, 0), (U, 0), (9.68, DB), (-9.65, DB)]
    FR = dict(frame=DARK, reveal=.16)
    ops = []
    for k in (-1, 1):
        ops += [at((k * 5.81, 0), 4.4, 1.05, 1.1, **FR), at((k * 2.35, 0), 3.27, 2.1, 2.35, cols=2, sill=False, **FR), at((k * 6.95, 0), .05, 1.08, 2.45, kind="door", panels="glass", door=DARK, sill=False), at((k * 2.97, 0), .05, 3.3, 2.38, cols=2, sill=False, **FR),  # noqa: F405
                at((k * 9.7, 1.2), 3.6, .5, 1.9, sill=False, **FR), at((k * 3.2, DB), .05, 4.4, 2.38, cols=3, sill=False, **FR), at((k * 2.4, DB), 4.1, 1.8, 1.4, cols=2, **FR), at((k * 6.6, DB), 4.1, 1.4, 1.4, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [], [(body, TOP)], ops, [], ring=body)  # noqa: F405
    flat_roof(h, body, TOP, coping=DARK)  # noqa: F405
    f = Face(h, body, walls, (0, 0))  # noqa: F405
    shades = ["#5a4234", "#644a3a", "#523c30", "#5f4737"]
    for k in (-1, 1):
        ring = [(k * 9.72, 2.0), (k * 13.68, 2.02), (k * 13.63, DB), (k * 9.66, DB)]
        annex(h, ring, 3.08, coping=DARK, skip=[(k * 9.7, 5)], ops=[at((k * 11.6, 2.0), .05, 2.6, 2.3, cols=2, sill=False, **FR), at((k * 11.6, DB), .05, 2.2, 2.3, cols=2, sill=False, **FR)])  # noqa: F405
        a, b = sorted((k * 5.3, k * .78))
        f.box("vh_trim", a, b, 2.46, 3.14, -.55, 0, "#4b382d")
        f.slats(a - .01, b + .01, 2.46, 3.14, shades, proud=.57)
        f.box("vh_stone", a - .04, b + .04, 3.14, 3.21, -.61, 0, DARK)
        a, b = sorted((k * 1.3, k * .78))
        f.box("vh_trim", a, b, .02, 2.46, -.55, 0, "#4b382d")
        f.slats(a - .01, b + .01, .02, 2.46, shades, proud=.57)
        h.block("wood", [(a, -.55), (b, -.55), (b, 0), (a, 0)], 0, 2.5)
        pot(h, k * 9.0, -.75, .34, .62, "#d8d5cc", .62, k + 2)  # noqa: F405
        pot(h, k * 8.05, -.85, .34, .62, "#d8d5cc", .55, k + 5)  # noqa: F405
        terrace = sorted((k * .3, k * 9.72))
        h.pave([(terrace[0], -2.4), (terrace[1], -2.4), (terrace[1], -.02), (terrace[0], -.02)])
        side = sorted((k * 9.72, k * 13.7))
        h.pave([(side[0], -5.6), (side[1], -5.6), (side[1], 1.98), (side[0], 1.98)])
        for i, u in enumerate((2.4, 7.0)):  # trees trained flat on a frame of canes
            q = h.ground(k * u, -5.0)
            h.rod("vh_frames_small", (k * u, -5.0, q - .1), (k * u, -5.0, q + 3.7), .045, 7, "#5c5044")
            for s in (-1.45, 1.45):
                h.rod("vh_frames_small", (k * u + s, -5.0, q - .1), (k * u + s, -5.0, q + 3.3), .022, 5, "#a09478")
            for j in range(4):
                y, w = q + 1.6 + .6 * j, 1.5 - .14 * j
                h.rod("vh_frames_small", (k * u - w, -5.0, y), (k * u + w, -5.0, y), .018, 5, "#8f8468")
                for n in range(4):  # loose bunches of leaves along each arm
                    s, a = (n - 1.5) / 1.5 * w * .82, h.rng.uniform(.75, 1.15)
                    clipped(h, "vh_shrub_small", k * u + s, -5.0 + h.rng.uniform(-.06, .06), y + h.rng.uniform(-.02, .12), (.36 * a, .22 * a, .19 * a), 3 * i + j + n, rings=4, steps=8, rough=.2)  # noqa: F405
        box_hedge(h, [(k * .4, -5.15), (k * 9.3, -5.15)], .8, 1.05, solid=False, step=1.5)  # noqa: F405
        g = h.ground(k * 5, -5.2)
        h.block("nb_hedge", [(p, q) for p, q in ((min(k * .3, k * 9.5), -5.6), (max(k * .3, k * 9.5), -5.6), (max(k * .3, k * 9.5), -4.7), (min(k * .3, k * 9.5), -4.7))], g - .2, g + 1.1)
    front = world(h, [(-13.7, -5.8), (13.7, -5.8), (13.7, 0), (-13.7, 0)])  # noqa: F405
    h.export({"coversGone": [front], "clear": [front], "boxesGone": [front]})


HOUSES = {"vh_side_dormers": side_dormers, "vh_blue_doors": blue_doors, "vh_strip_hip": strip_hip, "vh_yellow_gable": yellow_gable, "vh_stone_stack": stone_stack,
          "vh_metal_cube": metal_cube, "vh_hip_cottage": hip_cottage, "vh_painted_gable": painted_gable, "vh_orange_brick": orange_brick, "vh_pale_villa": pale_villa,
          "vh_black_band": black_band, "vh_tile_cottage": tile_cottage, "vh_long_pair": long_pair}
if __name__ == "__main__":
    for _name, _build in HOUSES.items():
        if not ONLY or _name in ONLY:  # noqa: F405
            _build()
