"""Five more pieces for tools/fine_furniture.py: a desk chair of net, two shelves with what one keeps on them,
oak slats from floor to ceiling, a framed print and a ball to sit on. Our own design from the sizes such things have: no brand, no lettering.

Axes as there: x to its right, y up, the front to -z. The strips of light and the picture are web/src/world/furnishing.ts's own.
"""
import math

import numpy as np

import home_things as T
from fine_desk import board, finer, wheel_shape
from home_things import bent, dowel, loft
from sparrenhof_kit import circle, curve, round_rect, unit


# ---------------------------------------------------------------- the chair
LEAN = np.polyfit((0.53, 0.66, 0.85, 1.08), (0.222, 0.2, 0.234, 0.318), 3)                       # its back from the side: in at the small of one's back, leaning away over it


def round_loop(half, n=4):
    """A closed line, the same on both sides: `half` its right side, (x, other) from the middle of the one end to the middle of the other."""
    right = curve([(a, b, 0.0) for a, b in half], n)
    return right, np.concatenate([right, (right * (-1, 1, 1))[-2:0:-1]])


def officechair(k, w, d, h):
    """A chair of net in two frames, seat and back, on five legs; arms that go up and down, pads for the small of the back."""
    shell, net = "chair_shell", "chair_net"
    # The back: its frame, wide at the shoulders, and the net in it.
    back = lambda p: (p[0], p[1], float(np.polyval(LEAN, p[1])) - 0.052 * (p[0] / 0.257) ** 2)
    right, loop = round_loop([(0, 0.53), (0.09, 0.531), (0.15, 0.543), (0.184, 0.585), (0.2, 0.65), (0.216, 0.73), (0.236, 0.82), (0.252, 0.91), (0.257, 0.985), (0.246, 1.035), (0.2, 1.066), (0.11, 1.078), (0, 1.081)], 3)
    k.sweep([back(p) for p in loop], (0.0105, 0.0165), shell, "rect", worn=0.008, closed=True, up=(0, 0, 1))
    at = lambda a: [np.interp(a * (len(right) - 1), np.arange(len(right)), right[:, c]) for c in (0, 1)]

    def backing(a, b):
        x, y = at(a)
        x *= (2 * b - 1) * 0.985
        px, py, pz = back((x, y))
        return px, py, pz + 0.014 * (1 - (2 * b - 1) ** 2) * math.sin(math.pi * a) ** 0.6
    with k.into("things:cut"):
        k.sheet(backing, 18, 10, net, out=(0, 0.8, -2))
    # The seat: lower at its front edge, where it lets go of one's legs.
    seat = lambda p: (p[0], 0.462 - 0.042 * T.smooth(-0.1, -0.262, p[1]) + 0.01 * T.smooth(0.05, 0.2, p[1]) + 0.01 * (p[0] / 0.25) ** 2, p[1])
    sright, sloop = round_loop([(0, -0.262), (0.11, -0.262), (0.19, -0.252), (0.238, -0.205), (0.25, -0.1), (0.244, 0.03), (0.232, 0.12), (0.208, 0.172), (0.14, 0.194), (0, 0.198)], 3)
    k.sweep([seat(p) for p in sloop], (0.0115, 0.0175), shell, "rect", worn=0.008, closed=True)
    sat = lambda a: [np.interp(a * (len(sright) - 1), np.arange(len(sright)), sright[:, c]) for c in (0, 1)]

    def seating(a, b):
        x, z = sat(a)
        x *= (2 * b - 1) * 0.985
        px, py, pz = seat((x, z))
        return px, py - 0.02 * (1 - (2 * b - 1) ** 2) * math.sin(math.pi * a) ** 0.7, pz
    with k.into("things:cut"):
        k.sheet(seating, 14, 10, net, out=(0, -1, 0))
    # What tilts under it, with a lever on the one side and a knob on the other.
    loft(k, T.cut_rings([[(a, y, b) for a, b in round_rect(ww, dd, 0.03, 3, 0, zz)] for y, ww, dd, zz in ((0.345, 0.09, 0.1, 0.0), (0.356, 0.14, 0.2, 0.0), (0.385, 0.18, 0.28, 0.005), (0.408, 0.19, 0.3, 0.01), (0.418, 0.17, 0.28, 0.01))]), shell)
    for s in (-1, 1):
        k.sweep([(s * 0.05, 0.41, -0.08), (s * 0.16, 0.421, -0.085), (s * 0.236, 0.446, -0.09)], (0.0075, 0.019), shell, "rect", worn=0.006)
        k.sweep([(s * 0.05, 0.41, 0.09), (s * 0.16, 0.421, 0.095), (s * 0.228, 0.455, 0.1)], (0.0075, 0.019), shell, "rect", worn=0.006)
    dowel(k, (0.08, 0.383, -0.05), (0.235, 0.378, -0.055), 0.0052, "gunmetal", 10)
    k.sweep([(0.215, 0.378, -0.055), (0.27, 0.376, -0.056)], (0.0035, 0.012), "rubber", "rect", worn=0.003, scale=[0.8, 1])
    dowel(k, (-0.08, 0.38, 0.03), (-0.2, 0.378, 0.03), 0.0052, "gunmetal", 10)
    wheel_shape(k, -0.235, 0.378, 0.03, [(0, 0), (0.0145, 0), (0.0175, 0.003), (0.0175, 0.028), (0.0145, 0.034), (0, 0.034)], "rubber", 14, hard=0.5)
    # Two arms hold the back from behind; between them the pads that press on the small of one's back.
    for s in (-1, 1):
        k.sweep(curve([(s * 0.045, 0.392, 0.1), (s * 0.055, 0.402, 0.19), (s * 0.07, 0.45, 0.258), (s * 0.112, 0.565, 0.286), (s * 0.172, 0.68, 0.262), (s * 0.214, 0.762, 0.198), (s * 0.224, 0.79, 0.18)], 4), (0.012, 0.021), shell, "rect", worn=0.009, up=(0, 1, 0), scale=np.linspace(1.1, 0.72, 25))
        with k.at(s * 0.052, 0.612, float(np.polyval(LEAN, 0.612)) + 0.03, turn=-s * 9, tilt=4):
            k.cushion(-0.038, 0.038, -0.058, 0.058, -0.0085, 0.0085, "rubber", r=0.0084, mid=2)
        dowel(k, (s * 0.052, 0.61, 0.24), (s * 0.052, 0.606, 0.284), 0.0065, "gunmetal", 8)
    dowel(k, (-0.118, 0.606, 0.28), (0.118, 0.606, 0.28), 0.0075, "gunmetal", 10)
    # The arms: a bracket from under the seat, a sleeve, a soft pad turned in a little.
    for s in (-1, 1):
        k.sweep(curve([(s * 0.08, 0.398, 0.045), (s * 0.2, 0.4, 0.05), (s * 0.272, 0.414, 0.055), (s * 0.301, 0.455, 0.06), (s * 0.306, 0.52, 0.063), (s * 0.307, 0.6, 0.065)], 4), (0.0095, 0.021), shell, "rect", worn=0.008, up=(0, 1, 0), scale=np.linspace(1.15, 0.86, 21))
        k.sweep([(s * 0.307, 0.535, 0.0635), (s * 0.307, 0.648, 0.0655)], (0.0128, 0.0225), shell, "rect", worn=0.009, up=(1, 0, 0))
        k.box(s * 0.3205 - 0.0025, s * 0.3205 + 0.0025, 0.606, 0.63, 0.056, 0.073, "gunmetal", r=0.0015)
        with k.at(s * 0.3, 0, 0.0, turn=s * 5):
            k.box(-0.034, 0.034, 0.645, 0.66, -0.06, 0.1, shell, r=0.006)
            k.cushion(-0.046, 0.046, 0.657, 0.685, -0.128, 0.122, "rubber", r=0.0135, mid=3, puff=0.003, seg=3)
    # The column and its five legs on twin wheels.
    k.lathe([(0.0135, 0.27), (0.0135, 0.352)], "steel", 20)
    k.lathe([(0.021, 0.09), (0.026, 0.1), (0.026, 0.222), (0.0235, 0.228), (0.0235, 0.27), (0.0215, 0.275), (0.0135, 0.276)], shell, 24, hard=0.7)
    k.lathe([(0, 0.058), (0.04, 0.06), (0.05, 0.07), (0.053, 0.098), (0.047, 0.116), (0.034, 0.126), (0.026, 0.128)], shell, 30, hard=0.7)
    for i in range(5):
        a = math.radians(72 * i + 90)
        c, s = math.cos(a), math.sin(a)
        on = lambda r, y: (r * c, y, r * s)
        k.sweep(curve([on(0.03, 0.096), on(0.1, 0.099), on(0.19, 0.092), on(0.27, 0.079), on(0.318, 0.073)], 3), (0.0165, 0.0235), shell, "rect", worn=0.011, scale=np.linspace(1.12, 0.62, 13))
        k.lathe([(0, 0.05), (0.011, 0.05), (0.0115, 0.078), (0.016, 0.08), (0.0165, 0.086), (0, 0.088)], shell, 14, 0.308 * c, 0.308 * s, hard=0.7)
        with k.at(0.308 * c, 0, 0.308 * s, turn=(23, 140, -64, 80, 200)[i]):
            for q in (-1, 1):
                wheel_shape(k, q * 0.0155 - 0.0065, 0.0295, 0.014, [(0, 0), (0.022, 0), (0.0275, 0.0015), (0.0292, 0.004), (0.0292, 0.009), (0.0275, 0.0115), (0.022, 0.013), (0, 0.013)], "rubber", 20, hard=0.6)
            k.sweep([(0, 0.0295 + 0.034 * math.sin(t), 0.014 + 0.034 * math.cos(t)) for t in np.linspace(math.radians(8), math.radians(188), 11)], (0.0016, 0.021), shell, "rect", worn=0.0014, up=(0, 1, 0))
            dowel(k, (-0.02, 0.0295, 0.014), (0.02, 0.0295, 0.014), 0.004, "steel", 8)


# ---------------------------------------------------------------- on the shelves
# Cloth, and what is stamped on it.
BOUND = (("#d9d2c3", "#6a6152"), ("#8d9a86", "#eee8da"), ("#3b3e42", "#c9ccce"), ("#c4b597", "#4b4234"), ("#e6e0d3", "#8b7a5a"), ("#6f7579", "#e2e0da"), ("#a9a294", "#3c3a35"), ("#efe9dd", "#8d9a86"), ("#55605a", "#d8d3c4"), ("#b08d6a", "#f1e6d6"))


def book(k, x, t, h, deep, look, kind=0):
    """A book on its foot from x to x + t, its round back to -z: boards round its pages, a stamped title with bands over and under it."""
    cover, ink = BOUND[look % len(BOUND)]
    m = "bound" if kind != 2 else "jacket"
    bow = min(0.0055, 0.2 * t)
    for a in (x, x + t - 0.0022):
        k.box(a, a + 0.0022, 0, h, 0.0008, deep, m, r=0, color=cover, grain="y")
    k.box(x + 0.002, x + t - 0.002, 0.0022, h - 0.0034, 0.0022, deep - 0.004, "paper", r=0, color="#e9e1cf")
    z = lambda a: 0.0014 - bow * max(0.0, math.sin(math.pi * a)) ** 0.7
    k.sheet(lambda a, b: (x + t * a, h * b, z(a)), 8, 2, m, out=(x + t / 2, h / 2, 1), color=cover)

    def stamped(a0, a1, y0, y1):
        k.sheet(lambda a, b: (x + t * (a0 + (a1 - a0) * a), y0 + (y1 - y0) * b, z(a0 + (a1 - a0) * a) - 0.00035), 4, 1, m, out=(x + t / 2, h / 2, 1), color=ink)
    if kind == 0:
        for y in (0.1, 0.115, 0.86, 0.875):
            stamped(0.03, 0.97, h * y, h * y + 0.0012)
    elif kind == 1:
        stamped(0.02, 0.98, h * 0.07, h * 0.13)
    else:
        stamped(0.02, 0.98, h * 0.8, h * 0.93)
    y = h * 0.76
    for i, part in enumerate((0.15, 0.09, 0.17) if h > 0.19 else (0.2, 0.13)):                   # words, seen from where one can't read them
        stamped(0.34, 0.66, y - h * part, y)
        y -= h * (part + 0.022)
    if kind != 1:
        stamped(0.4, 0.6, h * 0.17, h * 0.17 + 0.3 * t)


def books(k, x, row, y=0.0, front=0.0):
    """Books side by side from x on: (thick, tall, deep, which cloth, how stamped)."""
    for t, h, deep, look, kind in row:
        with k.at(0, y, front + 0.001 * ((look * 7) % 5)):
            book(k, x, t, h, deep, look, kind)
        x += t + 0.0007
    return x


def lying(k, t, w, d, look):
    """A book lying down, its back to -z; y 0 to t."""
    cover, ink = BOUND[look % len(BOUND)]
    for y in (0.0, t - 0.0022):
        k.box(-w / 2, w / 2, y, y + 0.0022, -d / 2, d / 2, "bound", r=0.0006, color=cover)
    k.box(-w / 2 + 0.003, w / 2 - 0.003, 0.002, t - 0.002, -d / 2 + 0.003, d / 2 - 0.004, "paper", r=0, color="#e9e1cf")
    z = lambda b: -d / 2 + 0.001 - 0.18 * t * max(0.0, math.sin(math.pi * b)) ** 0.7
    k.sheet(lambda a, b: (-w / 2 + w * a, t * b, z(b)), 3, 8, "bound", out=(0, t / 2, 1), color=cover)
    k.sheet(lambda a, b: (-w * 0.26 + w * 0.52 * a, t * (0.36 + 0.28 * b), z(0.36 + 0.28 * b) - 0.00035), 2, 3, "bound", out=(0, t / 2, 1), color=ink)


def padlock(k):
    """An old brass padlock, standing."""
    loft(k, [[(a, y, b) for a, b in round_rect(0.05 - 2 * i, 0.019 - 2 * i, 0.007, 4)] for y, i in ((0, 0.0018), (0.0012, 0.0004), (0.003, 0), (0.037, 0), (0.0395, 0.0006), (0.0405, 0.002))], "brass_old")
    bent(k, [(-0.0155, 0.036, 0), (-0.0155, 0.055, 0), (-0.0115, 0.068, 0), (0, 0.0735, 0), (0.0115, 0.068, 0), (0.0155, 0.055, 0), (0.0155, 0.036, 0)], 0.0041, "steel", 5, 10)
    with k.at(0, 0.018, -0.0095, tilt=-90):
        k.lathe([(0.0072, 0), (0.0072, 0.0012), (0.0062, 0.0017), (0, 0.0017)], "brass_old", 20, hard=0.8)
        k.lathe([(0.0024, 0.0019), (0, 0.0019)], "gap", 10)
    k.box(-0.0008, 0.0008, 0.0105, 0.018, -0.01145, -0.0113, "gap", r=0)


def wire_bike(k):
    """A racing bike bent from black wire on a block of oak, 17 cm long."""
    k.box(-0.055, 0.055, 0, 0.018, -0.019, 0.019, "oak_desk", r=0.0016)
    r, y = 0.04, 0.0622
    for x in (-0.049, 0.049):
        k.sweep([(x + r * math.cos(t), y + r * math.sin(t), 0) for t in np.linspace(0, 2 * math.pi, 30, endpoint=False)], 0.0013, "black_metal", sides=6, closed=True, up=(0, 0, 1))
        for i in range(5):
            t = math.pi * i / 5 + 0.3
            k.sweep([(x + r * math.cos(t), y + r * math.sin(t), 0), (x - r * math.cos(t), y - r * math.sin(t), 0)], 0.0004, "steel", sides=4)
        k.ball(0.0032, "black_metal", x, y, 0, 8, 6)
    low, high, neck = (-0.008, y - 0.003), (-0.0225, y + 0.046), (0.0335, y + 0.047)
    for a, b in ((low, high), (high, neck), (low, (0.0365, y + 0.036)), (low, (-0.049, y)), (high, (-0.049, y)), (neck, (0.0365, y + 0.036)), ((0.0365, y + 0.036), (0.049, y)), (high, (-0.0265, y + 0.059))):
        k.sweep([(*a, 0), (*b, 0)], 0.0013, "black_metal", sides=6)
    k.sweep([(-0.037, y + 0.0602, 0), (-0.027, y + 0.0598, 0), (-0.0155, y + 0.0586, 0)], (0.0011, 0.0034), "cognac", "rect", worn=0.001, scale=[1.2, 0.9, 0.5])
    k.sweep([(*neck, 0), (0.0415, y + 0.0525, 0)], 0.0013, "black_metal", sides=6)
    for s in (-1, 1):
        bent(k, [(0.0415, y + 0.0525, 0), (0.0415, y + 0.0525, s * 0.011), (0.047, y + 0.052, s * 0.0135), (0.0515, y + 0.045, s * 0.014), (0.048, y + 0.038, s * 0.0145), (0.041, y + 0.0375, s * 0.0145)], 0.0012, "cognac", 3, 6)
        g = math.radians(-40 if s > 0 else 140)
        k.sweep([(low[0], low[1], s * 0.004), (low[0] + 0.0135 * math.cos(g), low[1] + 0.0135 * math.sin(g), s * 0.0055)], 0.001, "black_metal", sides=5)
    wheel = [(0, 0), (0.0085, 0), (0.0085, 0.0012), (0, 0.0012)]
    with k.at(low[0], low[1], -0.0042, tilt=-90):
        k.lathe(wheel, "black_metal", 18, hard=0.8)


def bunny_tails(k, y, n=13, seed=4):
    """Dried grasses with a soft head each, standing loose in a vase whose neck is at `y`."""
    rnd = np.random.default_rng(seed)
    for i in range(n):
        a, out = i * 2.4 + rnd.uniform(-0.3, 0.3), 0.028 + 0.075 * ((i * 0.618) % 1.0)
        tall = rnd.uniform(0.14, 0.235) - 0.5 * out
        c, s = math.cos(a), math.sin(a) * 0.72
        line = curve([(0.004 * c, y - 0.06, 0.004 * s), (0.007 * c, y + 0.02, 0.007 * s), (0.55 * out * c, y + 0.6 * tall, 0.55 * out * s), (out * c, y + tall, out * s)], 4)
        k.sweep(line, 0.00085, "straw_", sides=4, scale=np.linspace(1.3, 0.8, len(line)))
        way, long = unit(line[-1] - line[-3]), rnd.uniform(0.024, 0.034)
        k.sweep([line[-1] + way * long * q for q in (-0.05, 0.12, 0.34, 0.6, 0.84, 1.0)], 0.0094, "tail_", sides=9, scale=[0.3, 0.78, 1, 0.9, 0.55, 0.1], color=("#e9dfc8", "#dfd2b4", "#efe8d8")[i % 3])


def shelves(k, w, d, h):
    """Two thick oak shelves that float on the wall, a strip of light let in under each: books in the colours of linen and paper, a few
    loved things, air between them."""
    stand = lambda x, z, ww, dd: round_rect(ww, dd, 0.004, 2, x, z)
    on = {1.8: [stand(-0.26, 0.02, 0.33, 0.18), circle(0.048, 20, 0.1, 0.02), stand(0.33, 0.0, 0.11, 0.04)],
          1.4: [circle(0.056, 20, -0.31, 0.0), stand(-0.01, 0.015, 0.23, 0.16), stand(0.28, 0.03, 0.18, 0.17)]}
    for y in (1.4, 1.8):
        with finer(k, 0.2):
            board(k, round_rect(w, d, 0.004, 2), y, y + 0.035, "oak_desk", on[y], r=0.0022, step=0.06)
        k.box(-w / 2 + 0.015, w / 2 - 0.015, y - 0.0016, y + 0.002, -d / 2 + 0.019, -d / 2 + 0.041, "aluminium", r=0.0005)
    top, low = 1.835, 1.435
    books(k, -0.425, [(0.031, 0.235, 0.17, 2, 0), (0.022, 0.228, 0.165, 7, 1), (0.036, 0.24, 0.175, 5, 0), (0.019, 0.205, 0.15, 3, 2), (0.027, 0.212, 0.155, 1, 1), (0.024, 0.225, 0.16, 4, 0), (0.041, 0.232, 0.17, 9, 0), (0.017, 0.198, 0.14, 0, 1), (0.03, 0.218, 0.16, 6, 2), (0.022, 0.208, 0.15, 8, 0)], top, -0.075)
    with k.at(0.1, top, 0.02):
        k.lathe([(0, 0), (0.03, 0), (0.034, 0.003), (0.046, 0.035), (0.0475, 0.06), (0.04, 0.088), (0.02, 0.108), (0.0135, 0.122), (0.0135, 0.15), (0.0165, 0.156), (0.0145, 0.1575), (0.0105, 0.152), (0.0105, 0.12), (0, 0.11)], "stoneware", 32, hard=0.7)
        bunny_tails(k, 0.13)
    with k.at(0.33, top, 0.0, turn=12):
        wire_bike(k)
    with k.at(-0.31, low, 0.0):
        T.trailing_pot(k, 0.44, 11, 3, "stoneware", 0.058, edge=d / 2)
    with k.at(-0.01, low, 0.015, turn=-4):                                                       # two lying down, an old lock on them
        lying(k, 0.034, 0.225, 0.16, 7)
        with k.at(0.006, 0.034, 0.003, turn=7):
            lying(k, 0.024, 0.205, 0.15, 1)
        with k.at(0.02, 0.058, -0.01, turn=-22):
            padlock(k)
    books(k, 0.215, [(0.026, 0.222, 0.165, 4, 1), (0.033, 0.23, 0.17, 2, 0), (0.018, 0.2, 0.15, 6, 1), (0.028, 0.226, 0.165, 0, 0), (0.021, 0.214, 0.155, 8, 2)], low, -0.06)
    with k.at(0.3475, low, -0.06, roll=-11):                                                     # the last one leans on the others
        book(k, 0.006, 0.024, 0.205, 0.15, 3, 0)


# ---------------------------------------------------------------- slats, a print, a ball
def slatwall(k, w, d, h):
    """Oak slats on dark felt from floor to ceiling, 27 mm wide and 13 mm apart, each cut from another board; in the place of one of
    them a strip of light, flush with the rest."""
    z, n = d / 2, round(w / 0.04)
    k.box(-w / 2, w / 2, 0, h, z - 0.009, z, "felt", r=0)
    tones = ("#c6a67d", "#bd9c73", "#cdae87", "#b8966c", "#c4a279", "#cfb28d")
    with finer(k, 0.3):
        for i in range(n):
            x = -w / 2 + (i + 0.5) * w / n
            if i == 2:
                k.box(x - 0.0135, x + 0.0135, 0, h, z - 0.03, z - 0.008, "aluminium", r=0.0008)
                k.quad((x - 0.0095, 0.01, z - 0.0301), (0.019, 0, 0), (0, h - 0.02, 0), (0, 0, -1), "matt_white")
                continue
            k.box(x - 0.0135, x + 0.0135, 0, h, z - 0.031, z - 0.0085, "oak_slat", r=0.002, grain="y", color=tones[(i * 7 + i // 4) % 6])


def print_(k, w, d, h):
    """A slim oak frame round a picture that lies a centimetre deep in it (the picture itself is furnishing.ts's)."""
    y0, z, f = 1.25, -d / 2, 0.017
    with finer(k, 0.2):
        for a, b, c, e, way in ((-w / 2, -w / 2 + f, y0, h, "y"), (w / 2 - f, w / 2, y0, h, "y"), (-w / 2 + f, w / 2 - f, y0, y0 + f, "x"), (-w / 2 + f, w / 2 - f, h - f, h, "x")):
            k.box(a, b, c, e, z - 0.0115, d / 2, "oak_desk", r=0.0016, grain=way)
    k.box(-w / 2 + 0.01, w / 2 - 0.01, y0 + 0.01, h - 0.01, z, d / 2, "matt_white", r=0)


def gymball(k, w, d, h):
    """A ball to sit on: grey rubber, ribbed round its middle, smooth at the ends where its plug is, a little flat where it rests."""
    r, prof = w / 2, []
    ribs = [(a + q, rise) for a in np.linspace(-0.9, 0.9, 17) for q, rise in ((-0.026, 0.0), (-0.01, 0.0024), (0.01, 0.0024), (0.026, 0.0))]
    for a, rise in [(v, 0.0) for v in np.linspace(-math.pi / 2, -1.02, 9)] + ribs + [(v, 0.0) for v in np.linspace(1.02, math.pi / 2, 9)]:
        prof.append((max(0.0, (r + rise) * math.cos(a)), h / 2 + (r + rise) * math.sin(a)))
    with k.at(0, h / 2, 0, tilt=24, roll=32):
        with k.at(0, -h / 2, 0):
            k.lathe(prof, "ball_rubber", 44, hard=2)
            k.lathe([(0.0115, h - 0.0008), (0.0105, h + 0.0012), (0.004, h + 0.0014), (0, h + 0.0006)], "cap_light", 16, hard=0.9)
    k.lathe([(0, 0.0012), (0.095, 0.0012), (0.118, 0.0055)], "ball_rubber", 30, hard=1)
