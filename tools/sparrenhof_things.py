"""The furniture and fittings of the café Sparrenhof, a function a piece (DRAW: by the kinds of tools/sparrenhof_plan.py).

All our own design, from the sizes such things have: no brand, no lettering, nobody's belongings. Each piece stands on y 0
round its middle with its front to -z; a piece that stands or hangs against a wall has the wall at z 0 and reaches to -z.
The shapes and the materials: tools/sparrenhof_kit.py. `k.low`: the plain version for Low and phones.
"""
import math

import numpy as np

import sparrenhof_plan as plan
from sparrenhof_kit import circle, curve, round_rect

ROOF = plan.AC - plan.FL            # the bar's ceiling over its floor


# ---------------------------------------------------------------- seats
def chair(k, t=None):
    """The black chair of the bar, the lounge and the restaurant: three bent slats, a leather pad."""
    w, h = "black_wood", 0.455
    ys, zs = (0, 0.25, h, 0.62, 0.78, 0.88), (0.235, 0.198, 0.185, 0.202, 0.236, 0.268)
    for s in (-1, 1):
        k.sweep([(s * 0.197, 0, -0.2), (s * 0.19, h - 0.02, -0.188)], (0.0135, 0.0135), w, "rect", scale=[0.82, 1.15], up=(0, 0, 1))
        k.sweep([(s * (0.19 - 0.0024 * i), y, z) for i, (y, z) in enumerate(zip(ys, zs))], (0.0135, 0.0165), w, "rect", up=(0, 0, 1),
                scale=[0.85, 1, 1.1, 1, 0.9, 0.75])
        k.box(s * 0.19 - 0.007, s * 0.19 + 0.007, h - 0.075, h - 0.018, -0.18, 0.18, w, r=0)
        if not k.low:
            k.box(s * 0.192 - 0.008, s * 0.192 + 0.008, 0.15, 0.172, -0.19, 0.205, w, r=0)
    if not k.low:
        k.box(-0.187, 0.187, 0.152, 0.17, -0.02, 0.0, w, r=0)
    for z in (-0.196, 0.178):
        k.box(-0.18, 0.18, h - 0.075, h - 0.018, z, z + 0.014, w, r=0)
    k.box(-0.215, 0.215, h - 0.018, h + 0.004, -0.225, 0.2, w, r=0.007)
    k.cushion(-0.195, 0.195, h + 0.002, h + 0.034, -0.205, 0.168, "leather_black", r=0.016, puff=0.012)
    for y, half in ((0.565, 0.02), (0.665, 0.02), (0.835, 0.034)):
        z = float(np.interp(y, ys, zs))
        xs = np.linspace(-0.176, 0.176, 3 if k.low else 6)
        k.sweep([(x, y, z + 0.024 * (1 - (x / 0.176) ** 2)) for x in xs], (half, 0.0065), w, "rect")


def chair_white(k, t=None):
    """The hall's white party chair: a bent frame with crossed laths, a woven seat."""
    w, h, n = "white_wood", 0.46, 2 if k.low else 4
    for s in (-1, 1):
        k.sweep([(s * 0.2, 0, -0.205), (s * 0.178, h - 0.02, -0.175)], 0.0145, w, sides=7, scale=[0.8, 1.1])
    half = [(-0.2, 0, 0.245), (-0.186, 0.25, 0.2), (-0.182, h, 0.182), (-0.188, 0.64, 0.205), (-0.168, 0.8, 0.246), (-0.095, 0.88, 0.268), (0, 0.9, 0.274)]
    k.sweep(curve(half + [(-x, y, z) for x, y, z in half[-2::-1]], n), 0.0145, w, sides=7, up=(0, 0, 1))
    for s in (-1, 1):
        k.sweep(curve([(-s * 0.176, 0.5, 0.188), (0, 0.67, 0.232 + 0.007 * s), (s * 0.15, 0.832, 0.257)], n + 1), 0.0095, w, sides=6)
    k.slab(round_rect(0.42, 0.41, 0.09, 3, 0, -0.01), h - 0.03, h + 0.004, w, r=0.006)
    k.slab(round_rect(0.35, 0.34, 0.07, 3, 0, -0.012), h + 0.002, h + 0.009, "cane", r=0.004, under=False)
    if not k.low:
        k.sweep([(x, 0.17, z) for x, z in circle(0.172, 14)], 0.0085, w, sides=5, closed=True)


def stool(k, t=None):
    """A bar stool: four steel legs, a brass ring for the feet, a round leather seat with a low back."""
    m, h = "black_metal", 0.76
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.sweep([(sx * 0.19, 0, sz * 0.19), (sx * 0.12, h, sz * 0.12)], 0.0115, m, sides=6)
    a = 0.19 - 0.07 * 0.3 / h
    k.sweep([(x, 0.3, z) for x, z in circle(a * 1.37, 8 if k.low else 18)], 0.0095, "brass", sides=6, closed=True)
    k.lathe([(0, h - 0.015), (0.165, h - 0.015), (0.172, h), (0.172, h + 0.012), (0.185, h + 0.02), (0.188, h + 0.045), (0.172, h + 0.068), (0.1, h + 0.078), (0, h + 0.08)],
            "leather", 20)
    for s in (-1, 1):
        k.sweep([(s * 0.14, h + 0.01, 0.11), (s * 0.145, h + 0.15, 0.155)], 0.008, m, sides=5)
    k.sweep([(0.18 * math.sin(q), h + 0.2, 0.02 + 0.17 * math.cos(q)) for q in np.linspace(-1.15, 1.15, 5 if k.low else 9)], (0.048, 0.013), "leather", "rect", worn=0.01)


def high_chair(k, t=None):
    """The lounge's high chair: black wood, a leather seat and back."""
    w, h = "black_wood", 0.74
    for s in (-1, 1):
        k.sweep([(s * 0.2, 0, -0.2), (s * 0.18, h, -0.17)], (0.015, 0.015), w, "rect", up=(0, 0, 1), scale=[0.85, 1.1])
        k.sweep([(s * 0.2, 0, 0.215), (s * 0.18, h, 0.17), (s * 0.175, 1.07, 0.215)], (0.015, 0.015), w, "rect", up=(0, 0, 1), scale=[0.85, 1.1, 0.85])
        k.box(s * 0.19 - 0.008, s * 0.19 + 0.008, 0.36, 0.385, -0.19, 0.19, w, r=0)
        k.box(s * 0.183 - 0.008, s * 0.183 + 0.008, h - 0.06, h, -0.17, 0.17, w, r=0)
    k.box(-0.19, 0.19, 0.25, 0.28, -0.202, -0.18, w)
    k.box(-0.17, 0.17, 0.278, 0.283, -0.206, -0.178, "brass", r=0)
    k.box(-0.18, 0.18, h - 0.06, h, -0.182, -0.166, w, r=0)
    k.cushion(-0.205, 0.205, h, h + 0.055, -0.2, 0.17, "leather_dark", r=0.022, puff=0.012)
    k.cushion(-0.185, 0.185, 0.9, 1.09, 0.165, 0.215, "leather_dark", r=0.022)


def armchair(k, t=None):
    """A low armchair by the hearth, in blue-grey velvet."""
    m = "velvet"
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.sweep([(sx * 0.29, 0, sz * 0.28), (sx * 0.27, 0.15, sz * 0.26)], (0.018, 0.018), "oak_dark", "rect", up=(0, 0, 1), scale=[0.6, 1.1])
    k.cushion(-0.35, 0.35, 0.13, 0.31, -0.34, 0.33, m, r=0.045)
    k.cushion(-0.245, 0.245, 0.3, 0.45, -0.365, 0.2, m, r=0.055, mid=2, puff=0.03)
    with k.at(0, 0.3, 0.27, tilt=13):
        k.cushion(-0.31, 0.31, -0.06, 0.5, -0.075, 0.075, m, r=0.07, mid=2)
    with k.at(0, 0.44, 0.17, tilt=16):
        k.cushion(-0.2, 0.2, 0.0, 0.36, -0.06, 0.06, m, r=0.055, mid=2)
    for s in (-1, 1):
        k.cushion(s * 0.3 - 0.075, s * 0.3 + 0.075, 0.2, 0.6, -0.35, 0.3, m, r=0.06, mid=2)
    with k.at(0.03, 0.46, 0.06, turn=14, tilt=24, roll=12):
        k.cushion(-0.17, 0.17, 0.0, 0.32, -0.05, 0.05, "wool_red", r=0.05, mid=2)


def bench(k, t):
    """The long leather bench: loose seats, a back stitched in upright rolls."""
    w = t["long"] / 2
    k.box(-w, w, 0, 0.24, -0.19, 0.27, "black_wood", r=0.004)
    n = round(2 * w / 0.88)
    for i in range(n):
        a, b = -w + 2 * w * i / n, -w + 2 * w * (i + 1) / n
        k.cushion(a + 0.002, b - 0.002, 0.24, 0.45, -0.268, 0.2, "leather", r=0.05, mid=2, puff=0.018)
    rolls = round(2 * w / 0.13)

    def back(u, v):
        x = -w + 2 * w * u
        bulge = abs(math.sin(math.pi * u * rolls)) ** 0.55
        y = 0.4 + 0.53 * min(v, 0.85) / 0.85
        top = max(0.0, (v - 0.85) / 0.15)
        z = 0.145 + 0.045 * min(v, 0.85) - 0.032 * bulge * (1 - top)
        return x, y + 0.028 * math.sin(top * math.pi / 2), z + top * 0.085
    k.sheet(back, rolls * (2 if k.low else 6), 4 if k.low else 9, "leather", out=(0, 0.6, 5))
    k.box(-w, w, 0.24, 0.94, 0.225, 0.27, "black_wood", r=0.004)


# ---------------------------------------------------------------- tables and what lies on them
def planks(k, w, d, y0, y1, n, mat="oak"):
    """A table top of `n` planks along x."""
    if k.low:
        return k.box(-w / 2, w / 2, y0, y1, -d / 2, d / 2, mat)
    for i in range(n):
        a = -d / 2 + d * i / n
        k.box(-w / 2, w / 2, y0, y1, a + 0.0006, a + d / n - 0.0006, mat, r=0.0035, grain="x")


def pedestal(k, h, foot, size=0.075):
    """A black square column on a cross of feet."""
    m = "black_metal"
    k.box(-size / 2, size / 2, 0.05, h, -size / 2, size / 2, m)
    k.box(-foot, foot, 0.012, 0.05, -0.035, 0.035, m)
    k.box(-0.035, 0.035, 0.014, 0.052, -foot * 0.9, foot * 0.9, m)
    k.box(-0.16, 0.16, h - 0.012, h, -0.13, 0.13, m, r=0)
    if not k.low:
        for x, z in ((-foot + 0.03, 0), (foot - 0.03, 0), (0, -foot * 0.9 + 0.03), (0, foot * 0.9 - 0.03)):
            k.lathe([(0, 0), (0.018, 0), (0.018, 0.013), (0, 0.013)], "plastic_black", 8, x, z)


def plate(k, x, z, y=0.0, r=0.135, mat="ceramic"):
    k.lathe([(0, 0), (r * 0.62, 0), (r, r * 0.12), (r * 0.985, r * 0.15), (r * 0.66, r * 0.05), (0, r * 0.045)], mat, 18, x, z, y)


def wine_glass(k, x, z, y=0.0, s=1.0, up=1):
    """`up` -1: hung upside down by its foot."""
    if k.low:
        return
    pr = [(0, 0), (0.034, 0.0015), (0.03, 0.004), (0.005, 0.012), (0.0038, 0.085), (0.012, 0.094), (0.033, 0.118), (0.0385, 0.146), (0.036, 0.178), (0.031, 0.205)]
    with k.into(k.group + ":glass"):
        k.lathe([(r * s, y + h * s * up) for r, h in pr], "glass", 12, x, z, hard=2)


def tumbler(k, x, z, y=0.0, mat="glass", r=0.034, h=0.09):
    if k.low:
        return
    with k.into(k.group + ":glass"):
        k.lathe([(0, y + 0.002), (r * 0.86, y + 0.002), (r, y + h), (r * 0.93, y + h), (r * 0.8, y + 0.012), (0, y + 0.012)], mat, 12, x, z)


def tea_light(k, x, z, y=0.0):
    """A candle in an amber glass."""
    tumbler(k, x, z, y, "glass_amber", 0.036, 0.078)
    k.lathe([(0.028, y + 0.006), (0.028, y + 0.036), (0, y + 0.034)], "wax", 10, x, z)
    k.lathe([(0, y + 0.036), (0.0045, y + 0.044), (0.0055, y + 0.05), (0.002, y + 0.064), (0, y + 0.07)], "flame", 6, x, z, hard=2)
    k.lamp("candle", x, y + 0.06, z)


def cutlery(k, x, z, turn, y=0.0):
    if k.low:
        return
    with k.at(x, y, z, turn=turn):
        for dx, wide in ((-0.17, 0.011), (0.165, 0.009)):
            k.box(dx - 0.0042, dx + 0.0042, 0.0005, 0.0035, -0.02, 0.1, "steel", r=0)
            k.box(dx - wide, dx + wide, 0.0005, 0.0035, -0.1, -0.02, "steel", r=0)


def napkin(k, x, z, turn, y=0.0, mat="linen_black"):
    with k.at(x, y, z, turn=turn):
        k.cushion(-0.045, 0.045, 0, 0.016, -0.09, 0.09, mat, r=0.012, seg=1)
        if not k.low:
            k.cushion(-0.03, 0.03, 0.014, 0.027, -0.085, 0.08, mat, r=0.012, seg=1)


def setting(k, x, z, turn, y=0.0, napkin_mat="linen_black"):
    """A place laid at (x, z), its guest at the side `turn` looks to."""
    with k.at(x, y, z, turn=turn):
        plate(k, 0, 0)
        napkin(k, 0, 0, 0, 0.012, napkin_mat)
        cutlery(k, 0, 0, 0)
        wine_glass(k, 0.13, 0.15, 0, 0.95)


def table_small(k, t=None):
    """The window tables: a round marble top on a cast foot, coffee for two."""
    k.lathe([(0, 0.715), (0.31, 0.715), (0.325, 0.722), (0.328, 0.733), (0.322, 0.743), (0, 0.743)], "marble", 28)
    k.lathe([(0.16, 0.7), (0.16, 0.715), (0.03, 0.7)], "iron", 12)
    k.lathe([(0.055, 0.1), (0.03, 0.14), (0.021, 0.3), (0.026, 0.42), (0.021, 0.5), (0.024, 0.66), (0.05, 0.71)], "iron", 12, hard=2)
    for q in range(3):
        with k.at(turn=q * 120 + 30):
            k.sweep(curve([(0, 0.14, -0.03), (0, 0.105, -0.12), (0, 0.045, -0.2), (0, 0.012, -0.27)], 2), (0.016, 0.013), "iron", "rect", scale=np.linspace(1.3, 0.75, 7))
    tea_light(k, 0.02, 0.05, 0.743)
    for s in (-1, 1):
        cup(k, s * 0.17, -0.06 * s, 0.743)


def cup(k, x, z, y=0.0):
    k.lathe([(0, 0), (0.05, 0.001), (0.072, 0.01), (0.07, 0.013), (0.045, 0.006), (0, 0.006)], "ceramic", 14, x, z, y)
    k.lathe([(0, 0.007), (0.02, 0.007), (0.034, 0.03), (0.039, 0.058), (0.036, 0.058), (0.034, 0.048), (0, 0.048)], "ceramic", 12, x, z, y)
    if not k.low:
        k.lathe([(0.0335, 0.0485), (0, 0.0487)], "oak_dark", 10, x, z, y, color="#3a2012")
        k.sweep(curve([(x + 0.036, y + 0.05, z), (x + 0.058, y + 0.045, z), (x + 0.054, y + 0.025, z), (x + 0.03, y + 0.02, z)], 2), 0.0035, "ceramic", sides=5)


def table_square(k, t=None):
    planks(k, 0.66, 0.66, 0.715, 0.75, 4)
    pedestal(k, 0.715, 0.27)
    tea_light(k, 0.0, 0.0, 0.75)
    if t and t.get("laid"):
        setting(k, -0.17, 0, 90, 0.75)
        setting(k, 0.17, 0, -90, 0.75)
    else:
        tumbler(k, 0.16, -0.14, 0.75)


def table_long(k, t):
    """A long plank table laid for six (or four)."""
    seats = t.get("seats", 6)
    w = 1.8 if seats == 6 else 1.2
    planks(k, w, 0.8, 0.71, 0.75, 5)
    for x in ((-0.55, 0.55) if seats == 6 else (0,)):
        with k.at(x):
            pedestal(k, 0.71, 0.3 if seats == 6 else 0.36, 0.09)
    k.sheet(lambda u, v: ((u - 0.5) * (w + 0.0), 0.7525 + 0.0015 * math.sin(u * 17) * math.sin(v * 9), (v - 0.5) * 0.26), 10, 2, "runner", out=(0, 0, 0))
    for x in ((-0.6, 0, 0.6) if seats == 6 else (-0.3, 0.3)):
        setting(k, x, -0.25, 0, 0.75)
        setting(k, x, 0.25, 180, 0.75)
    for x in ((-0.32, 0.31) if seats == 6 else (0.0,)):
        tea_light(k, x, 0.02, 0.754)
    if seats == 6:
        with k.at(0.0, 0.754, 0.0):
            k.lathe([(0, 0), (0.04, 0), (0.055, 0.03), (0.05, 0.09), (0.022, 0.13), (0.026, 0.15)], "ceramic_dark", 14, hard=1)
            sprigs(k, 0.14, 9 if not k.low else 4, 0.2)


def table_dining(k, t):
    table_long(k, dict(t, seats=4))


def high_table(k, t=None):
    k.lathe([(0, 1.05), (0.34, 1.05), (0.35, 1.056), (0.35, 1.078), (0.344, 1.085), (0, 1.085)], "oak", 28)
    k.lathe([(0.24, 0), (0.25, 0.006), (0.25, 0.014), (0.06, 0.03), (0.035, 0.05), (0.035, 1.03), (0.12, 1.05)], "black_metal", 18)
    tea_light(k, 0.05, 0.0, 1.085)
    for x, z in ((-0.15, 0.08), (0.12, -0.17), (0.1, 0.18)):
        coaster(k, x, z, 1.085)
    beer(k, -0.15, 0.08, 1.089)
    beer(k, 0.12, -0.17, 1.089, 0.7)


def coaster(k, x, z, y):
    k.lathe([(0.046, 0), (0.046, 0.0025), (0, 0.0025)], "white_paint", 12, x, z, y, color="#cbb999")


def beer(k, x, z, y, full=0.85):
    """A stemmed glass of apple juice (families play here), with its white foam left out."""
    if k.low:
        return
    tumbler(k, x, z, y, "glass", 0.036, 0.125)
    with k.into(k.group + ":glass"):
        k.lathe([(0, y + 0.013), (0.029, y + 0.013), (0.03 + 0.003 * full, y + 0.012 + 0.11 * full), (0, y + 0.012 + 0.11 * full)], "glass_amber", 10, x, z)


def high_table_long(k, t=None):
    planks(k, 1.5, 0.66, 1.035, 1.08, 4, "oak")
    m = "black_metal"
    for x in (-0.62, 0.62):
        for s in (-1, 1):
            k.sweep([(x, 0, s * 0.29), (x, 1.035, s * 0.2)], (0.02, 0.02), m, "rect", up=(1, 0, 0))
        k.box(x - 0.02, x + 0.02, 0.0, 0.03, -0.3, 0.3, m, r=0)
        k.box(x - 0.02, x + 0.02, 1.005, 1.035, -0.22, 0.22, m, r=0)
    k.box(-0.62, 0.62, 0.26, 0.295, -0.018, 0.018, m, r=0)
    for x in (-0.38, 0.0, 0.42):
        tea_light(k, x, 0.02, 1.08)
    for x, z in ((-0.2, 0.18), (0.24, -0.16)):
        coaster(k, x, z, 1.08)
        beer(k, x, z, 1.083, 0.8)
    with k.at(0.17, 1.08, 0.1):
        k.lathe([(0, 0), (0.05, 0), (0.08, 0.035), (0.084, 0.05), (0.078, 0.05), (0.05, 0.012), (0, 0.01)], "ceramic_dark", 14)
        for i in range(0 if k.low else 26):
            a, r = i * 2.4, 0.055 * math.sqrt(i / 26)
            k.ball(0.011, "bread", r * math.cos(a), 0.03 + 0.012 * (1 - r / 0.055), r * math.sin(a), 6, 4)


def table_round(k, t=None):
    """A party table: a white cloth to the seats in soft folds, a dark runner's cloth on it, laid for six."""
    r, y = 0.75, 0.75
    folds = 14

    def hang(u, v):
        a = u * 2 * math.pi
        d = v ** 1.3
        f = 0.05 * d * (0.5 + 0.5 * math.sin(a * folds + 0.7 * math.sin(a * 3)))
        rr = r + 0.012 * min(1, v * 6) + f + 0.02 * d
        return rr * math.cos(a), y - 0.004 * min(1, v * 8) - 0.36 * v - 0.012 * d * math.sin(a * folds), rr * math.sin(a)
    k.sheet(hang, 98, 6, "linen_white", out=(0, 0.6, 0), both=True)
    k.lathe([(r, y - 0.003), (r - 0.012, y), (0, y)], "linen_white", 40, hard=2)
    k.lathe([(0, y + 0.0005), (0.42, y + 0.0005), (0.42, y + 0.002), (0, y + 0.002)], "linen_black", 32)
    k.lathe([(0.3, 0), (0.3, 0.02), (0.04, 0.05), (0.035, 0.6)], "black_metal", 12)
    for q in range(6):
        a = math.radians(q * 60 + 15)
        setting(k, 0.53 * math.sin(a), -0.53 * math.cos(a), q * 60 + 15, y, "linen_black")
    with k.at(0, y + 0.002, 0):
        k.lathe([(0, 0), (0.045, 0), (0.05, 0.02), (0.035, 0.16), (0.03, 0.24), (0.036, 0.26)], "ceramic", 16, hard=1)
        pampas(k, 5 if k.low else 9, 0.24, 0.42)
        for q in range(3):
            tea_light(k, 0.2 * math.cos(q * 2.1), 0.2 * math.sin(q * 2.1))


# ---------------------------------------------------------------- plants and flowers
def trailing(k, drop=0.55, vines=7, seed=1):
    """A hanging plant in its pot (y 0 its foot)."""
    rnd = np.random.default_rng(seed)
    k.lathe([(0, 0), (0.07, 0), (0.092, 0.13), (0.098, 0.13), (0.098, 0.15), (0.088, 0.15), (0.084, 0.125), (0, 0.125)], "ceramic", 16)
    k.lathe([(0.084, 0.124), (0, 0.128)], "soil", 10)
    for v in range(3 if k.low else vines):
        a = v / vines * 2 * math.pi + rnd.uniform(-0.3, 0.3)
        out, long = rnd.uniform(0.1, 0.17), drop * rnd.uniform(0.45, 1)
        pts = curve([(0.03 * math.cos(a), 0.12, 0.03 * math.sin(a)), (0.09 * math.cos(a), 0.2, 0.09 * math.sin(a)), (out * math.cos(a), 0.13, out * math.sin(a)),
                     ((out + 0.02) * math.cos(a + 0.2), 0.1 - long * 0.5, (out + 0.02) * math.sin(a + 0.2)), (out * math.cos(a + 0.35), 0.1 - long, out * math.sin(a + 0.35))], 4)
        k.sweep(pts, 0.002, "leaf", sides=3, caps=False)
        for i in range(2, len(pts), 2 if k.low else 1):
            b = a + rnd.uniform(-1.3, 1.3)
            k.leaf(pts[i], (math.cos(b), rnd.uniform(-0.5, 0.35), math.sin(b)), rnd.uniform(0.05, 0.085), "leaf" if rnd.random() < 0.7 else "leaf_pale")


def sprigs(k, y, n, long, mat="leaf_pale", seed=3):
    """Leafy sprigs standing in a vase whose mouth is at height y."""
    rnd = np.random.default_rng(seed)
    for i in range(n):
        a, lean = i * 2.4, rnd.uniform(0.15, 0.55)
        L = long * rnd.uniform(0.7, 1.1)
        top = np.array([math.cos(a) * lean * L, y + L * 0.9, math.sin(a) * lean * L])
        pts = curve([(0, y - 0.04, 0), top * np.array([0.35, 1, 0.35]) * np.array([1, 0.6, 1]) + np.array([0, y * 0.35, 0]), top], 3)
        k.sweep(pts, 0.0015, "twig", sides=3, caps=False)
        for p in pts[2:]:
            for s in (-1, 1):
                b = a + s * 1.3 + rnd.uniform(-0.4, 0.4)
                k.leaf(p, (math.cos(b), 0.55, math.sin(b)), rnd.uniform(0.032, 0.05), mat, 0.2)


def pampas(k, n, y, long, seed=5):
    """Dried plumes in a vase whose mouth is at height y."""
    rnd = np.random.default_rng(seed)
    for i in range(n):
        a, lean = i * 2.4 + rnd.uniform(-0.2, 0.2), rnd.uniform(0.08, 0.42)
        L = long * rnd.uniform(0.75, 1.1)
        foot = np.array([0, y - 0.05, 0])
        top = np.array([math.cos(a) * lean * L, y + L, math.sin(a) * lean * L])
        pts = curve([foot, foot * 0.4 + top * 0.6 + np.array([0, 0.03, 0]), top], 5)
        k.sweep(pts, 0.0016, "straw", sides=3, caps=False, color="#a98f63")
        plume = pts[5:]
        way = plume[-1] - plume[0]
        across = np.cross(way, (0.3, 0, 1.0))
        around = np.cross(way / np.linalg.norm(way), across)
        for q in range(2 if k.low else 5):
            b = q * math.pi / (2 if k.low else 5) + rnd.uniform(-0.2, 0.2)
            side = across / np.linalg.norm(across) * math.cos(b) + around / np.linalg.norm(around) * math.sin(b)
            k.spray(plume, rnd.uniform(0.026, 0.036), "straw", side, ("#d6c39f", "#c7ae84", "#ddcfb1")[(i + q) % 3], plume=True, taper=0.5)


def branches(k, y, long, n=7, lights=True, seed=11):
    """Bare winter branches in a tall vase, with tiny lights along them."""
    rnd = np.random.default_rng(seed)

    def grow(p, way, ln, r, depth):
        q = p + way * ln * 0.5 + rnd.normal(0, 0.02, 3)
        e = p + way * ln + rnd.normal(0, 0.03, 3) + np.array([0, 0.02, 0])
        k.sweep(curve([p, q, e], 2), r, "twig", sides=4 if depth == 0 else 3, scale=np.linspace(1, 0.45, 5), caps=False)
        if lights and depth > 0:
            for s in (0.55, 1.0):
                k.ball(0.0045, "bulb", *(p + (e - p) * s), sides=4, rows=3)
        if depth < (1 if k.low else 2):
            for s in (0.45, 0.72, 0.95):
                w = way + rnd.normal(0, 0.42, 3)
                w[1] = abs(w[1]) * 0.9 + 0.25
                grow(p + (e - p) * s, w / np.linalg.norm(w), ln * rnd.uniform(0.34, 0.5), r * 0.55, depth + 1)
    for i in range(4 if k.low else n):
        a = i * 2.4
        w = np.array([math.cos(a) * 0.22, 1, math.sin(a) * 0.22])
        grow(np.array([0.02 * math.cos(a), y - 0.25, 0.02 * math.sin(a)]), w / np.linalg.norm(w), long * rnd.uniform(0.75, 1), 0.006, 0)


def floor_vase(k, t=None):
    k.lathe([(0, 0), (0.12, 0), (0.15, 0.06), (0.165, 0.2), (0.15, 0.38), (0.11, 0.52), (0.105, 0.58), (0.115, 0.6), (0.1, 0.6), (0.095, 0.5), (0, 0.45)], "wicker", 20, hard=1)
    if (t or {}).get("u", 0) > 5:
        pampas(k, 6 if k.low else 13, 0.6, 0.85)
    else:
        branches(k, 0.6, 1.0)


def pot_plant(k, t=None):
    """A tall green plant in a basket (in the tree's place outside Christmas)."""
    k.lathe([(0, 0), (0.2, 0), (0.24, 0.2), (0.235, 0.36), (0.22, 0.36), (0.2, 0.3), (0, 0.3)], "wicker", 20, hard=1)
    k.lathe([(0.205, 0.3), (0, 0.31)], "soil", 12)
    rnd = np.random.default_rng(4)
    for i in range(5):
        a = i * 2.4
        pts = curve([(0.04 * math.cos(a), 0.3, 0.04 * math.sin(a)), (0.1 * math.cos(a), 0.9, 0.1 * math.sin(a)), (0.22 * math.cos(a), 1.45 + 0.12 * i, 0.22 * math.sin(a))], 5)
        k.sweep(pts, 0.011, "twig", sides=5, scale=np.linspace(1, 0.5, len(pts)))
        for p in pts[3:]:
            for q in range(3 if k.low else 5):
                b = q * 2.4 + a + rnd.uniform(-0.3, 0.3)
                k.leaf(p, (math.cos(b), rnd.uniform(0.0, 0.5), math.sin(b)), rnd.uniform(0.17, 0.26), "leaf" if q % 3 else "leaf_pale", 0.6)


def twig(k, p, way, long, wide=0.016, color=None, up=(0, 1, 0)):
    """A spruce twig: needles to either side, and above and below it."""
    p, way = np.asarray(p, float), np.asarray(way, float) / np.linalg.norm(way)
    line = [p, p + way * long]
    side = np.cross(way, up)
    side = side / (np.linalg.norm(side) + 1e-9)
    if k.low:
        k.spray(line, wide * 1.25, "needle", side, color)
        return
    over = np.cross(side, way)
    k.spray(line, wide, "needle", side * 0.94 + over * 0.34, color)
    k.spray(line, wide * 0.9, "needle", side * 0.5 - over * 0.87, color)


def tree(k, t=None):
    """The hall's Christmas tree: tiers of boughs, each a fan of needled twigs; baubles, warm lights, a basket round its foot."""
    rnd = np.random.default_rng(9)
    k.lathe([(0, 0), (0.22, 0), (0.27, 0.12), (0.26, 0.26), (0.24, 0.26), (0.22, 0.2), (0, 0.2)], "wicker", 20, hard=1)
    k.lathe([(0.225, 0.2), (0, 0.21)], "soil", 12)
    H, R, tiers = 2.16, 0.66, 10 if k.low else 17
    k.sweep([(0, 0.1, 0), (0, H - 0.12, 0)], 0.024, "twig", sides=7, scale=[1, 0.25])
    greens, spots, up = ("#24452b", "#2d5434", "#1f3d28"), [], np.array([0, 1.0, 0])
    for i in range(tiers):
        f = i / (tiers - 1)
        y = 0.36 + (H - 0.58) * f ** 0.94
        reach, rise = R * (1 - f) ** 0.92 + 0.1, -0.1 + 0.85 * f       # the lower boughs hang, the upper ones stand up
        n = round((6 if k.low else 9) - 4 * f)
        for q in range(n):
            a = (q + rnd.uniform(-0.2, 0.2)) / n * 2 * math.pi + i * 2.4
            L = reach * rnd.uniform(0.85, 1.1)
            out, side = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])

            def at(s):
                return np.array([0, y, 0]) + out * L * s + up * L * (rise * s + 0.16 * s * s - 0.2 * (1 - f) * math.sin(math.pi * s))
            tone = greens[int(rnd.integers(3))]
            line = [at(s) for s in np.linspace(0.15, 1, 3 if k.low else 4)]
            k.spray(line, 0.02, "needle", side * 0.94 + up * 0.3, tone)
            if not k.low:
                k.spray(line, 0.017, "needle", side * 0.5 - up * 0.85, tone)
            m = max(2, int(L * 0.8 / (0.11 if k.low else 0.055)))
            for j in range(m):
                s = 0.2 + 0.76 * j / m
                for g in (-1, 1):
                    w = out * 0.66 + side * g * 0.75 + up * (rise * 0.5 + rnd.uniform(-0.16, 0.12))
                    twig(k, at(s), w, (1 - s) * L * 0.62 + rnd.uniform(0.05, 0.075), 0.026 if k.low else 0.017, tone)
            spots.append(at(0.96))
        for q in range(3 if k.low else 5):                                  # short ones close to the trunk
            a = rnd.uniform(0, 6.3)
            twig(k, (0, y - 0.03 + rnd.uniform(0, 0.07), 0), (math.cos(a), 0.5 + rnd.uniform(0, 0.5), math.sin(a)), min(0.17, reach * 0.8), 0.02, greens[2])
    for q in range(3):
        a = q * math.pi / 3
        k.spray([(0, H - 0.2, 0), (0, H + 0.03, 0)], 0.02, "needle", (math.cos(a), 0, math.sin(a)), greens[1])
    if not k.low:
        for q in range(10):
            a = q * math.pi / 5
            r = 0.09 if q % 2 == 0 else 0.038
            b = (q + 1) * math.pi / 5
            r2 = 0.09 if (q + 1) % 2 == 0 else 0.038
            for z in (-0.018, 0.018):
                k.add([(0, H + 0.1, z), (r * math.sin(a), H + 0.1 + r * math.cos(a), 0), (r2 * math.sin(b), H + 0.1 + r2 * math.cos(b), 0)], [(0.5 * math.sin((a + b) / 2), 0.5 * math.cos((a + b) / 2), math.copysign(1, z))] * 3,
                      [(0, 0)] * 3, [(0, 1, 2)], "bauble_gold")
    order = rnd.permutation(len(spots))
    balls = 14 if k.low else 40
    for j, i in enumerate(order[:balls]):
        p, r = spots[i], rnd.uniform(0.022, 0.034)
        k.ball(r, ("bauble_red", "bauble_gold", "bauble_white")[j % 3], p[0], p[1] - r - 0.016, p[2], 12, 8)
    for j in range(24 if k.low else 110):                                    # the lights, wound round it
        f = (j + 0.5) / (24 if k.low else 110)
        r, a = (R * (1 - f) ** 0.92 + 0.07) * rnd.uniform(0.72, 0.98), f * 9 * 2 * math.pi
        k.ball(0.0065, "bulb", r * math.cos(a), 0.36 + (H - 0.5) * f, r * math.sin(a), 5, 4)


# ---------------------------------------------------------------- the bar
def boards(k, x0, x1, y0, y1, z, wide, mat, thick=0.018, axis="x", face=-1, r=0.004):
    """Upright boards side by side along x (or z), their faces at `z` looking to `face`, their edges rounded by `r`. With
    r 0 they are drawn as faces before a sheet of the same: no light catches in the joints of dark boards under a lamp."""
    n = max(1, round((x1 - x0) / wide))
    if k.low:
        n = 1
    if not r and n > 1:
        k.box(*((x0, x1, y0, y1, z - face * 0.003, z - face * thick) if axis == "x" else (z - face * 0.003, z - face * thick, y0, y1, x0, x1)), mat, r=0, grain="y")
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        lo, hi = (z, z + thick) if face < 0 else (z - thick, z)
        if axis == "x":
            k.box(a + 0.0008, b - 0.0008, y0, y1, lo, hi, mat, r=r, grain="y", skip="" if r or n == 1 else "-x +x")
        else:
            k.box(lo, hi, y0, y1, a + 0.0008, b - 0.0008, mat, r=r, grain="y", skip="" if r or n == 1 else "-z +z")


def counter(k, t=None):
    """The bar itself (its place: the plan's COUNTER): pale upright boards, a black stone top round a corner, a brass rail."""
    c = plan.COUNTER
    u0, u1, d0, back, wide = c["u0"], c["u1"], c["d0"], c["back"], c["wide"]
    top = plan.BAR_TOP
    f, s = d0 + 0.1, u0 + 0.1                 # the boards' faces, under the top's overhang
    boards(k, s, u1, 0.1, top - 0.055, f, 0.094, "oak_pale")
    boards(k, f, back - 0.02, 0.1, top - 0.055, s, 0.094, "oak_pale", axis="z")
    k.box(s - 0.004, s + 0.05, 0.1, top - 0.055, f - 0.004, f + 0.05, "oak", r=0.008)
    k.box(s + 0.03, u1, 0, 0.1, f + 0.04, f + 0.06, "stage_black", r=0)
    k.box(s + 0.03, s + 0.05, 0, 0.1, f + 0.04, back - 0.02, "stage_black", r=0)
    # behind it: the carcass with its doors, a steel worktop a step lower than the top
    k.box(s + 0.02, u1, 0.1, 0.86, f + 0.02, c["d1"] - 0.02, "oak_dark", r=0)
    k.box(s + 0.02, u0 + wide - 0.02, 0.1, 0.86, c["d1"] - 0.02, back - 0.02, "oak_dark", r=0)
    if not k.low:
        for i in range(6):
            a = 2.2 + i * 0.67
            k.box(a, a + 0.65, 0.12, 0.84, c["d1"] - 0.022, c["d1"] - 0.004, "oak_dark", r=0.004)
            k.box(a + 0.28, a + 0.38, 0.76, 0.775, c["d1"] - 0.004, c["d1"] + 0.014, "brass", r=0.003)
    k.box(s + 0.02, u1, 0.86, 0.9, f + 0.02, c["d1"] - 0.005, "steel", r=0)
    k.box(s + 0.02, u1, 0.9, top - 0.055, f + 0.018, f + 0.03, "stage_black", r=0)
    # the top: black stone, its outer corner round
    a, b, z0, z1, z2 = u0 - 0.08, u0 + wide + 0.02, d0 - 0.02, d0 + 0.42, back + 0.02
    r = 0.17
    corner = [(a + r - r * math.sin(q), z0 + r - r * math.cos(q)) for q in np.linspace(0, math.pi / 2, 3 if k.low else 9)]
    k.slab([(u1, z0), *corner, (a, z2), (b, z2), (b, z1), (u1, z1)], top - 0.055, top, "stone_black", r=0.008)
    # the black moulding along the front, over the boards
    rail = [(u1, top - 0.075, f - 0.012), *[(s + 0.09 - 0.1 * math.sin(q), top - 0.075, f + 0.09 - 0.1 * math.cos(q)) for q in np.linspace(0, math.pi / 2, 3 if k.low else 6)], (s - 0.012, top - 0.075, back - 0.02)]
    k.sweep(rail, 0.02, "black_wood", sides=8)
    # the brass rail for the feet
    y, o = 0.17, 0.13
    foot = [(u1 - 0.02, y, f - o), *[(s + 0.02 - 0.15 * math.sin(q), y, f + 0.02 - 0.15 * math.cos(q)) for q in np.linspace(0, math.pi / 2, 3 if k.low else 7)], (s - o, y, back - 0.12)]
    k.sweep(foot, 0.0185, "brass", sides=10)
    for x in np.arange(s + 0.35, u1, 0.88):
        k.sweep([(x, y, f - o), (x, y + 0.015, f)], 0.009, "brass", sides=6, caps=False)
    taps(k, 4.62, d0 + 0.21, top)
    # on it: a tray of glasses, a lamp, beer mats, a bowl of clementines
    with k.at(2.05, top, d0 + 0.2):
        k.lathe([(0, 0), (0.09, 0), (0.13, 0.05), (0.135, 0.065), (0.127, 0.065), (0.085, 0.012), (0, 0.01)], "ceramic", 18)
        for i in range(0 if k.low else 9):
            q, rr = i * 2.4, (0.0 if i == 0 else 0.062)
            k.ball(0.034, "bauble_white", rr * math.cos(q), 0.045 + (0.03 if i == 0 else 0), rr * math.sin(q), 9, 6, color="#d8791f", squash=0.88)
    with k.at(5.72, top, d0 + 0.2):
        k.lathe([(0, 0), (0.17, 0), (0.17, 0.012), (0.163, 0.012), (0.16, 0.005), (0, 0.005)], "steel", 20)
        for i in range(5):
            wine_glass(k, 0.1 * math.cos(i * 1.257), 0.1 * math.sin(i * 1.257), 0.005)
        wine_glass(k, 0, 0, 0.005)
    for i, x in enumerate((2.62, 3.4, 4.02)):
        coaster(k, x, d0 + 0.14, top)
        coaster(k, x + 0.012, d0 + 0.147, top + 0.0025)
        tea_light(k, x + 0.3, d0 + 0.22, top)
    beer(k, 3.4, d0 + 0.14, top + 0.005, 0.75)


def taps(k, x, z, y):
    """The tap column: a brass bridge with four taps over a drip tray. No names on the handles."""
    with k.at(x, y, z):
        k.box(-0.27, 0.27, 0, 0.018, -0.11, 0.09, "steel", r=0.004)
        if not k.low:
            for i in range(13):
                k.box(-0.25 + i * 0.04, -0.235 + i * 0.04, 0.018, 0.021, -0.1, 0.03, "steel_dark", r=0)
        for s in (-1, 1):
            k.lathe([(0.045, 0.018), (0.03, 0.03), (0.024, 0.06), (0.024, 0.3)], "brass", 14, s * 0.18, 0.06, hard=1)
        k.sweep([(-0.25, 0.32, 0.06), (0.25, 0.32, 0.06)], 0.036, "brass", sides=14)
        for s in (-1, 1):
            k.ball(0.037, "brass", s * 0.25, 0.32, 0.06, 12, 6)
        for i in range(4):
            a = -0.165 + i * 0.11
            k.sweep(curve([(a, 0.32, 0.03), (a, 0.315, -0.03), (a, 0.29, -0.052), (a, 0.235, -0.056)], 2), 0.0085, "chrome", sides=7)
            k.sweep([(a, 0.33, -0.028), (a, 0.37, -0.034), (a, 0.47, -0.045)], 0.012, "black_wood", sides=8, scale=[0.5, 0.8, 1.2])


def bottle(k, x, z, y, h, color, neck=0.33, r=0.036, band=None):
    s = h
    pr = [(0, 0), (r * 0.94, 0), (r, 0.006), (r, s * (0.92 - neck)), (r * 0.8, s * (1.0 - neck)), (r * 0.4, s * (1.08 - neck)), (r * 0.36, s * 0.95), (r * 0.42, s * 0.955), (r * 0.42, s), (0, s)]
    k.lathe(pr, "bottle", 11, x, z, y, color, hard=0.9)
    if band and not k.low:
        k.lathe([(r * 1.015, s * 0.16), (r * 1.015, s * 0.42)], "white_paint", 11, x, z, y, band)
        k.lathe([(r * 0.46, s * 0.9), (r * 0.46, s * 1.003), (0, s * 1.004)], "bauble_gold", 8, x, z, y, band)


BOTTLES = [("#1f3b22", "#d9cfb4"), ("#4a2410", "#c9a24a"), ("#7a4316", "#ece4d0"), ("#26343a", "#8f2a24"), ("#5c6d2c", "#e6e0cf"), ("#8c5a1c", "#2b3a4a"), ("#122018", "#c6b27c"), ("#3a5560", "#e8e4da")]


def shelf_of_bottles(k, x0, x1, y, z, seed):
    rnd = np.random.default_rng(seed)
    x = x0 + 0.05
    while x < x1 - 0.04:
        c, band = BOTTLES[int(rnd.integers(len(BOTTLES)))]
        r = float(rnd.uniform(0.032, 0.041))
        bottle(k, x, z + float(rnd.uniform(-0.03, 0.03)), y, float(rnd.uniform(0.23, 0.3)), c, float(rnd.uniform(0.28, 0.42)), r, band)
        x += 2 * r + float(rnd.uniform(0.012, 0.03))


def back_bar(k, t=None):
    """Behind the bar, against the wall (at z 0.225): cupboards, the coffee machine, lit oak shelves on a dark wall."""
    w, wall = 1.35, 0.225
    k.box(-w, w, 0.08, 0.91, -0.2, wall, "dark_paint", r=0.004)
    k.box(-w + 0.03, w - 0.03, 0, 0.08, -0.16, wall, "stage_black", r=0)
    k.box(-w - 0.01, w + 0.01, 0.91, 0.95, -0.225, wall, "oak", r=0.006)
    for i in range(4):
        a = -w + 0.02 + i * (2 * w - 0.04) / 4
        b = a + (2 * w - 0.04) / 4
        k.box(a + 0.008, b - 0.008, 0.1, 0.89, -0.222, -0.198, "dark_paint", r=0.004)
        if not k.low:
            k.box(a + 0.07, b - 0.07, 0.17, 0.82, -0.226, -0.22, "dark_paint", r=0.004)
            k.ball(0.013, "brass", b - 0.04 if i % 2 == 0 else a + 0.04, 0.5, -0.232, 9, 5)
    boards(k, -w, w, 0.95, ROOF - 0.01, wall - 0.018, 0.135, "dark_paint", 0.016, r=0)   # rounded edges glittered under the lamps
    for i, y in enumerate((1.5, 1.82, 2.14)):
        k.box(-w, w, y, y + 0.032, -0.02, wall - 0.018, "oak", r=0.004)
        k.box(-w + 0.04, w - 0.04, y - 0.008, y - 0.001, wall - 0.05, wall - 0.03, "strip", r=0)
        k.lamp("strip", 0, y - 0.012, wall - 0.04, long=2 * w - 0.1)
        if not k.low:
            for x in (-w + 0.04, -0.45, 0.45, w - 0.04):
                k.box(x - 0.006, x + 0.006, y - 0.12, y, 0.0, wall - 0.018, "black_metal", r=0)
    for x in (-w, w):
        k.box(x - 0.02, x + 0.02, 0.95, ROOF - 0.01, -0.02, wall - 0.018, "dark_paint", r=0.004)
    shelf_of_bottles(k, -1.28, -0.1, 1.532, 0.1, 2)
    shelf_of_bottles(k, 0.05, 1.28, 1.852, 0.1, 5)
    for i in range(0 if k.low else 9):
        tumbler(k, 0.02 + i * 0.095, 0.08, 1.532, r=0.036, h=0.085)
        tumbler(k, 0.02 + i * 0.095, 0.16, 1.532, r=0.036, h=0.085)
    for i in range(12):
        wine_glass(k, -1.27 + i * 0.098, 0.1, 1.852, 0.95)
    with k.at(-0.95, 2.172, 0.1):
        trailing(k, 0.42, 6, 21)
    with k.at(0.98, 2.172, 0.1):
        trailing(k, 0.5, 6, 22)
    for i, (x, r, h) in enumerate(((-0.45, 0.05, 0.17), (-0.32, 0.045, 0.14), (-0.2, 0.05, 0.19), (0.12, 0.07, 0.1), (0.34, 0.06, 0.2))):
        k.lathe([(0, 0), (r, 0), (r * 1.02, h * 0.8), (r * 0.7, h * 0.92), (r * 0.72, h), (0, h)], ("ceramic", "ceramic_dark", "terracotta", "ceramic", "brass")[i], 14, x, 0.1, 2.172, hard=0.9)
    espresso(k, -0.72, -0.01, 0.95)
    with k.at(-0.2, 0.95, 0.02):          # the grinder
        k.box(-0.08, 0.08, 0, 0.3, -0.12, 0.1, "steel", r=0.012)
        k.lathe([(0.045, 0.3), (0.085, 0.38), (0.085, 0.47), (0, 0.48)], "ceramic_dark", 12, color="#3a2418")
        k.box(-0.05, 0.05, 0.12, 0.15, -0.19, -0.12, "plastic_black", r=0.004)
    with k.at(0.86, 0.95, 0.0, turn=8):   # the till: a dark screen on a foot
        k.box(-0.09, 0.09, 0, 0.012, -0.08, 0.08, "plastic_black", r=0.004)
        k.box(-0.02, 0.02, 0.01, 0.16, 0.0, 0.03, "plastic_black", r=0.004)
        with k.at(0, 0.24, 0.0, tilt=14):
            k.box(-0.17, 0.17, -0.11, 0.11, -0.012, 0.012, "plastic_black", r=0.005)
            k.box(-0.155, 0.155, -0.095, 0.095, -0.0135, -0.0115, "screen", r=0)
    for i in range(3):
        for j in range(1 if k.low else 3):
            k.lathe([(0, 0), (0.022, 0), (0.038, 0.055), (0.034, 0.055), (0, 0.045)], "ceramic", 10, 0.2 + i * 0.085, 0.02 + 0.03 * (i % 2), 0.95 + j * 0.034)
    # the small brass bell on its bracket
    with k.at(w + 0.1, 1.78, wall):
        k.sweep(curve([(0, 0.05, 0), (0, 0.09, -0.06), (0, 0.06, -0.11)], 3), 0.005, "brass", sides=6)
        k.lathe([(0, 0.05), (0.018, 0.048), (0.024, 0.02), (0.034, -0.012), (0.044, -0.022), (0.04, -0.022), (0.02, 0.015), (0, 0.03)], "brass", 16, 0, -0.11, hard=1)
        k.sweep([(0, 0.03, -0.11), (0, -0.09, -0.11)], 0.003, "leather", sides=4)
        k.ball(0.008, "brass", 0, -0.02, -0.11, 7, 4)


def espresso(k, x, z, y):
    with k.at(x, y, z):
        s = "steel"
        k.box(-0.38, 0.38, 0.0, 0.05, -0.2, 0.17, "steel_dark", r=0.006)
        k.box(-0.36, 0.36, 0.05, 0.058, -0.2, -0.02, s, r=0)
        k.box(-0.37, 0.37, 0.05, 0.4, 0.0, 0.17, s, r=0.012)
        k.box(-0.37, 0.37, 0.27, 0.43, -0.17, 0.17, s, r=0.02)
        for a in (-1, 1):
            k.box(a * 0.385 - 0.014, a * 0.385 + 0.014, 0.02, 0.45, -0.19, 0.18, "oak_dark", r=0.01)
            with k.at(a * 0.16, 0, -0.1):
                k.lathe([(0, 0.2), (0.032, 0.2), (0.032, 0.235), (0.038, 0.24), (0.038, 0.28)], "chrome", 14)
                k.lathe([(0, 0.17), (0.02, 0.17), (0.034, 0.185), (0.034, 0.2)], "chrome", 12)
                k.sweep([(0, 0.19, -0.03), (0.02, 0.18, -0.16)], 0.012, "black_wood", sides=8, scale=[0.7, 1.1])
            k.sweep(curve([(a * 0.32, 0.3, -0.17), (a * 0.33, 0.27, -0.2), (a * 0.32, 0.12, -0.19)], 3), 0.005, "chrome", sides=6)
            k.ball(0.018, "black_wood", a * 0.3, 0.33, -0.185, 9, 5)
        k.sweep([(-0.35, 0.47, -0.15), (0.35, 0.47, -0.15)], 0.006, "chrome", sides=6)
        for i in range(4 if k.low else 7):
            for j in range(2):
                k.lathe([(0, 0), (0.024, 0), (0.036, 0.045), (0.032, 0.045), (0, 0.035)], "ceramic", 9, -0.29 + i * 0.096, -0.07 + j * 0.12, 0.43)


def glass_rack(k, t=None):
    """The black rack over the bar (its foot is the plan's COUNTER): glasses hung by their stems, plants at its ends."""
    c, m = plan.COUNTER, "black_metal"
    x0, x1, z0, z1, y0, y1 = 2.35, 5.45, c["d0"] + 0.03, c["d0"] + 0.47, 2.0, 2.24
    for y in (y0, y1):
        for z in (z0, z1):
            k.box(x0, x1, y - 0.011, y + 0.011, z - 0.011, z + 0.011, m, r=0)
        for x in (x0, x1):
            k.box(x - 0.011, x + 0.011, y - 0.011, y + 0.011, z0, z1, m, r=0)
    for x in (x0, (x0 + x1) / 2, x1):
        for z in (z0, z1):
            k.box(x - 0.011, x + 0.011, y0, y1, z - 0.011, z + 0.011, m, r=0)
            k.sweep([(x, y1, z), (x, ROOF, z)], 0.005, m, sides=5, caps=False)
    k.box(x0, x1, y0 + 0.012, y0 + 0.032, z0 + 0.01, z1 - 0.01, "oak", r=0.003)
    k.box(x0 + 0.05, x1 - 0.05, y0 - 0.02, y0 - 0.013, z1 - 0.05, z1 - 0.03, "strip", r=0)
    k.lamp("strip", (x0 + x1) / 2, y0 - 0.024, z1 - 0.04, long=x1 - x0 - 0.1)
    if not k.low:
        for j in range(4):
            z = z0 + 0.075 + j * 0.092
            for s in (-0.014, 0.014):
                k.box(x0 + 0.03, x1 - 0.03, y0 - 0.014, y0 - 0.009, z + s - 0.004, z + s + 0.004, m, r=0)
            for i in range(24):
                if (i * 7 + j * 3) % 11 == 0:
                    continue
                wine_glass(k, x0 + 0.1 + i * 0.126, z, y0 - 0.004, 0.86, -1)
    for i, x in enumerate((x0 + 0.2, x1 - 0.22)):
        with k.at(x, y0 + 0.032, (z0 + z1) / 2):
            trailing(k, 0.6, 9, 31 + i)
    for i in range(3 if k.low else 9):
        bottle(k, 3.25 + i * 0.155, (z0 + z1) / 2 + 0.05 * math.sin(i * 2.1), y0 + 0.032, 0.27, BOTTLES[(i * 3) % 8][0], 0.4, 0.038, BOTTLES[(i * 3) % 8][1])


# ---------------------------------------------------------------- the hearth and the small pieces of the bar
def candlestick(k, x, z, y, h=0.2, mat="brass"):
    k.lathe([(0, 0), (0.045, 0), (0.042, 0.008), (0.014, 0.02), (0.009, 0.05), (0.014, h * 0.5), (0.008, h * 0.6), (0.01, h - 0.02), (0.02, h - 0.01), (0.02, h), (0, h)], mat, 12, x, z, y, hard=1)
    k.lathe([(0.01, h), (0.0095, h + 0.16), (0, h + 0.165)], "wax", 8, x, z, y)
    k.lathe([(0, h + 0.166), (0.004, h + 0.176), (0.005, h + 0.182), (0.002, h + 0.196), (0, h + 0.202)], "flame", 6, x, z, y, hard=2)
    k.lamp("candle", x, y + h + 0.19, z)


def hearth(k, t=None):
    """A pale marble mantelpiece with a small enamelled stove in it, a tall mirror over it."""
    m = "marble"
    k.box(-0.74, 0.74, 0, 0.03, -0.46, 0, "slate", r=0.005)
    k.box(-0.52, 0.52, 0.03, 0.95, -0.02, -0.002, "iron", r=0)
    for s in (-1, 1):
        x = s * 0.6
        k.box(x - 0.115, x + 0.115, 0.03, 0.17, -0.225, 0, m, r=0.006)
        k.box(x - 0.1, x + 0.1, 0.17, 0.9, -0.2, 0, m, r=0.006)
        k.box(x - 0.062, x + 0.062, 0.24, 0.84, -0.212, -0.198, m, r=0.006)
        k.box(x - 0.115, x + 0.115, 0.9, 0.96, -0.222, 0, m, r=0.008)
        k.box(s * 0.5 - 0.012, s * 0.5 + 0.012, 0.03, 0.92, -0.2, 0, "iron", r=0)
    k.box(-0.5, 0.5, 0.88, 1.06, -0.19, 0, m, r=0.006)
    k.box(-0.36, 0.36, 0.93, 1.02, -0.2, -0.188, m, r=0.006)
    for s in (-1, 1):
        k.box(s * 0.6 - 0.1, s * 0.6 + 0.1, 0.96, 1.06, -0.2, 0, m, r=0.006)
    k.box(-0.73, 0.73, 1.06, 1.09, -0.25, 0, m, r=0.012)
    k.slab([(-0.78, 0), (-0.78, -0.24), (-0.74, -0.29), (0.74, -0.29), (0.78, -0.24), (0.78, 0)], 1.09, 1.125, m, r=0.009)
    # the stove
    with k.at(0, 0.03, -0.2):
        for sx in (-1, 1):
            for sz in (-1, 1):
                k.sweep([(sx * 0.25, 0, sz * 0.12), (sx * 0.23, 0.09, sz * 0.1)], 0.018, "iron", sides=6, scale=[0.7, 1.2])
        k.box(-0.28, 0.28, 0.08, 0.56, -0.15, 0.15, "enamel_blue", r=0.02)
        k.box(-0.3, 0.3, 0.555, 0.59, -0.17, 0.17, "enamel_blue", r=0.012)
        k.box(-0.3, 0.3, 0.07, 0.1, -0.17, 0.17, "enamel_blue", r=0.01)
        k.box(-0.21, 0.21, 0.15, 0.5, -0.172, -0.148, "iron", r=0.008)
        k.box(-0.165, 0.165, 0.2, 0.45, -0.1745, -0.171, "fire", r=0)
        k.lamp("fire", 0, 0.32, -0.2, way=(0, 0, -1))
        k.box(-0.0035, 0.0035, 0.2, 0.45, -0.179, -0.171, "iron", r=0)
        k.sweep([(0.235, 0.29, -0.175), (0.235, 0.37, -0.175)], 0.008, "brass", sides=7)
        k.sweep([(0, 0.59, 0.03), (0, 0.9, 0.03)], 0.058, "iron", sides=14, caps=False)
    # the mirror
    k.box(-0.47, 0.47, 1.21, 2.5, -0.032, 0, "black_wood", r=0.008)
    k.box(-0.42, 0.42, 1.26, 2.45, -0.0345, -0.03, "mirror", r=0)
    for s in (-1, 1):
        candlestick(k, s * 0.62, -0.13, 1.125, 0.2 if s < 0 else 0.26)
    candlestick(k, -0.5, -0.17, 1.125, 0.14)
    with k.at(0.4, 1.125, -0.13):
        k.lathe([(0, 0), (0.045, 0), (0.07, 0.06), (0.065, 0.13), (0.03, 0.19), (0.026, 0.23), (0.032, 0.24)], "ceramic", 16, hard=1)
        pampas(k, 5 if k.low else 9, 0.24, 0.42, 8)
    # logs in a basket beside the stove
    with k.at(-0.95, 0, -0.24):
        k.lathe([(0, 0), (0.15, 0), (0.18, 0.24), (0.172, 0.24), (0.15, 0.02)], "wicker", 16)
        for i in range(4 if k.low else 9):
            a = i * 2.4
            r = 0.085 * math.sqrt(i / 9)
            k.sweep([(r * math.cos(a), 0.03, r * math.sin(a)), (1.25 * r * math.cos(a + 0.1), 0.34 + 0.03 * (i % 3), 1.25 * r * math.sin(a + 0.1))], 0.036, "timber", sides=7)


def coat(k, mat, color=None, long=0.85, seed=1, scarf=None):
    """A coat hung by its loop on a hook (at the origin), its back to the wall: shoulders that droop, open at the neck over a
    dark lining, buttoned further down, its sleeves hanging before its sides."""
    rnd = np.random.default_rng(seed)
    p1, p2, p3 = rnd.uniform(0, 6, 3)
    nu, nv = (12, 6) if k.low else (30, 15)

    def ease(x):
        x = min(1.0, max(0.0, x))
        return x * x * (3 - 2 * x)

    def body(u, v, lift=0.0):
        a = (u - 0.5) * 2 * math.pi * 0.965                                  # 0 its back's middle, the front's edges at both ends
        y = v * long
        w = 0.055 + 0.125 * ease(y / 0.1) + 0.03 * v
        z = 0.035 + 0.035 * ease(y / 0.12) + 0.012 * v
        f = ease((y - 0.12) / 0.5) * (0.010 * math.sin(a * 5 + p1) + 0.007 * math.sin(a * 9 + p2) + 0.004 * math.sin(a * 17 + p3))
        x = math.sin(a) * (w + f)
        q = -0.052 - 0.6 * f + math.cos(a) * z * (0.45 if math.cos(a) > 0 else 1.0)
        fall = 0.055 * abs(math.sin(a)) ** 1.5 * ease(y / 0.1)
        side = 1 if a > 0 else -1
        near = ease((abs(a) - 2.6) / 0.35)
        x -= side * near * 0.014 * ease((y - 0.2) / 0.06)                     # buttoned: the edges cross
        q -= near * (0.007 if side > 0 else 0.0) + lift
        return x, -0.02 - y - fall + 0.006 * math.sin(a * 3 + p2) * v, min(-0.008, q)
    k.sheet(body, nu, nv, mat, out=(0, -long / 2, 0.6), both=not k.low, color=color)
    r = 0.05
    for s in (-1, 1):
        path = [(s * 0.145, -0.095, -0.06), (s * 0.2, -0.17, -0.075), (s * 0.222, -0.34, -0.09), (s * 0.217, -0.5, -0.105), (s * 0.208, -0.655, -0.1)]
        path = curve([(x + 0.006 * math.sin(p1 + s + i), y, z) for i, (x, y, z) in enumerate(path)], 2 if k.low else 4)
        n = len(path)
        wrinkle = [r * (1.08 - 0.2 * i / (n - 1)) * (1 + 0.055 * math.sin(i * 2.3 + p2 + s) * (1 if 0.25 < i / n < 0.8 else 0.3)) / r for i in range(n)]
        k.sweep(path, r, mat, sides=7 if k.low else 11, scale=wrinkle, color=color)
        if not k.low:
            (x, y, z) = path[-1]
            k.sweep([(x, y + 0.05, z), (x - s * 0.001, y - 0.004, z)], r * 0.93, mat, sides=11, color=color)      # the cuff
    if k.low:
        return
    # The collar turned down, and the lapels over the dark lining in the opening.
    for s in (-1, 1):
        def collar(u, v, s=s):
            a = u * 2.35
            x = s * (0.058 + 0.02 * v) * math.sin(a)
            z = -0.05 + 0.034 * math.cos(a) * (1.0 if a < 1.57 else 1.45) - 0.012 * v * (1 if a > 1.57 else -0.2)
            return x, 0.012 - 0.055 * v * (1 + 0.45 * max(0.0, a - 1.4)) - 0.025 * u * u, min(-0.006, z)
        k.sheet(collar, 9, 2, mat, out=(0, -0.02, 0.4), both=True, color=color)
        k.sheet(lambda u, v, s=s: (s * (0.012 + (0.072 - 0.055 * v) * u), -0.055 - 0.25 * v + 0.02 * u * (1 - v), -0.108 - 0.022 * v + 0.012 * u), 3, 5, mat, out=(0, -0.2, 0.4), color=color)
    k.sheet(lambda u, v: ((u - 0.5) * 0.09 * (1 - v), -0.03 - 0.2 * v, -0.094 - 0.018 * v), 2, 3, "wool_grey", out=(0, -0.1, 0.4), color="#1c1a1a")
    for i in range(3):
        with k.at(0.006, -0.34 - i * 0.13, -0.135 - 0.004 * i, tilt=-90):
            k.lathe([(0, 0), (0.0105, 0), (0.0115, 0.002), (0.0095, 0.004), (0, 0.003)], "plastic_black", 10, hard=1)
    if scarf:
        for s in (-1, 1):
            hang = 0.62 if s > 0 else 0.5
            k.sheet(lambda u, v, s=s, hang=hang: (s * (0.052 + 0.018 * v) + (u - 0.5) * (0.075 + 0.02 * v) + 0.006 * math.sin(v * 9 + s), 0.02 - hang * v - 0.012 * (u - 0.5) ** 2,
                                                -0.118 - 0.02 * min(1, v * 3) - 0.007 * math.sin(u * 7 + v * 6)), 5, 12, "wool_red", out=(0, -0.3, 0.4), both=True, color=scarf)


def coat_stand(k, t=None):
    w = "oak_dark"
    k.sweep([(0, 0.05, 0), (0, 1.78, 0)], 0.02, w, sides=9, scale=[1.15, 0.9])
    k.ball(0.032, w, 0, 1.8, 0, 10, 6)
    for q in range(4):
        with k.at(turn=q * 90 + 45):
            k.sweep(curve([(0, 0.34, -0.02), (0, 0.24, -0.13), (0, 0.06, -0.22), (0, 0.012, -0.29)], 3), 0.0125, w, sides=7)
            k.sweep(curve([(0, 1.5, -0.02), (0, 1.52, -0.12), (0, 1.62, -0.17), (0, 1.7, -0.14)], 3), 0.0095, w, sides=6)
            if q in (0, 2) or (q == 1 and not k.low):
                with k.at(0, 1.53, -0.12):
                    coat(k, "wool_grey", ("#3b3f46", "#6a4f36", "#6d6a66")[q], 0.98 - 0.08 * q, q, "#7d2a24" if q == 0 else None)


# ---------------------------------------------------------------- the lounge
def football_table(k, t=None):
    """Table football: eight rods, twenty-two men. Its long side along x."""
    w, L, W = "oak_dark", 0.7, 0.36
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.sweep([(sx * 0.6, 0, sz * 0.33), (sx * 0.55, 0.66, sz * 0.28)], (0.036, 0.036), "black_wood", "rect", up=(1, 0, 0), scale=[0.75, 1.1])
    for s in (-1, 1):
        k.box(-L, L, 0.62, 0.9, s * W - 0.016, s * W + 0.016, w, r=0.006)
        k.box(-L, L, 0.895, 0.912, s * W - 0.024, s * W + 0.024, "black_wood", r=0.005)
        k.box(s * L - 0.016, s * L + 0.016, 0.62, 0.9, -W, W, w, r=0.006)
        k.box(s * L - 0.024, s * L + 0.024, 0.895, 0.912, -W, W, "black_wood", r=0.005)
        k.box(s * (L - 0.0175) - 0.001, s * (L - 0.0175) + 0.001, 0.745, 0.83, -0.1, 0.1, "stage_black", r=0)
    k.box(-L, L, 0.62, 0.74, -W, W, "baize", r=0)
    for x in (0,):
        k.box(x - 0.004, x + 0.004, 0.7402, 0.7408, -W + 0.016, W - 0.016, "white", r=0)
    k.sheet(lambda u, v: ((0.1 + 0.008 * v) * math.cos(u * 2 * math.pi), 0.7407, (0.1 + 0.008 * v) * math.sin(u * 2 * math.pi)), 24, 1, "white", out=(0, 0, 0))
    rows = [(1, 0), (2, 0), (3, 1), (5, 0), (5, 1), (3, 0), (2, 1), (1, 1)]
    for i, (n, team) in enumerate(rows):
        x = -0.595 + i * 0.17
        side = -1 if team == 0 else 1
        k.sweep([(x, 0.835, -W - 0.16), (x, 0.835, W + 0.16)], 0.0075, "chrome", sides=7)
        k.sweep([(x, 0.835, side * (W + 0.05)), (x, 0.835, side * (W + 0.155))], 0.016, "black_wood", sides=9, scale=[0.85, 1.1])
        gap = 0.62 / (n + 0.4)
        for j in range(n):
            z = (j - (n - 1) / 2) * min(gap, 0.235)
            c = "plastic_red" if team == 0 else "plastic_blue"
            with k.at(x, 0.835, z, roll=(7 - 5 * (j % 3)) * (1 if i % 2 else -1)):
                k.box(-0.011, 0.011, -0.03, 0.026, -0.018, 0.018, c, r=0.006)
                k.box(-0.0085, 0.0085, -0.078, -0.028, -0.011, 0.011, c, r=0.003)
                k.ball(0.0125, "plastic_white", 0, 0.04, 0, 7, 5, color="#d9b48f")
    k.ball(0.017, "ceramic", 0.12, 0.757, 0.08, 10, 6)
    if not k.low:
        for s in (-1, 1):
            for i in range(10):
                k.box(-0.1 + i * 0.022, -0.085 + i * 0.022, 0.93, 0.945, s * (W + 0.0) - 0.007, s * W + 0.007, "plastic_red" if s < 0 else "plastic_blue", r=0.002)


def dartboard(k, t=None):
    """A dartboard, its middle at 1.73 m, on an oak board with a lamp; the line to throw from is 2.37 m away."""
    y = 1.73
    k.box(-0.46, 0.46, y - 0.52, y + 0.5, -0.024, 0, "oak_dark", r=0.005)
    with k.at(0, y, -0.024, tilt=-90):              # the board's face up while it is turned; tipped to face the room
        k.lathe([(0.34, 0), (0.34, 0.018), (0.33, 0.026), (0.235, 0.026)], "stage_black", 40)
        k.lathe([(0.236, 0.03), (0.228, 0.036), (0.17, 0.036)], "board", 40)
        rings = [(0.0064, 0.0159, 1), (0.0159, 0.099, 0), (0.099, 0.107, 2), (0.107, 0.162, 0), (0.162, 0.17, 2)]
        n = 20
        k.lathe([(0.0064, 0.0362), (0, 0.0362)], "bauble_red", 12)
        for s in range(n):
            a0, a1 = (s - 0.5) / n * 2 * math.pi, (s + 0.5) / n * 2 * math.pi
            for r0, r1, kind in rings:
                c = {0: ("#1b1b1c", "#d8c9a4")[s % 2], 1: "#1f6b45", 2: ("#8f1713", "#1f6b45")[s % 2]}[kind]
                m = 1 if k.low else 2
                pts, F = [], []
                for i in range(m + 1):
                    a = a0 + (a1 - a0) * i / m
                    pts += [(r0 * math.sin(a), 0.0361, r0 * math.cos(a)), (r1 * math.sin(a), 0.0361, r1 * math.cos(a))]
                for i in range(m):
                    F += [(2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2)]
                k.add(pts, [(0, 1, 0)] * len(pts), [(p[0], p[2]) for p in pts], F, "board", c)
        if not k.low:
            for r in (0.0159, 0.099, 0.107, 0.162, 0.17):
                k.sweep([(x, 0.0368, z) for x, z in circle(r, 40)], 0.0007, "chrome", sides=3, closed=True)
            for s in range(n):
                a = (s + 0.5) / n * 2 * math.pi
                k.sweep([(0.016 * math.sin(a), 0.0368, 0.016 * math.cos(a)), (0.17 * math.sin(a), 0.0368, 0.17 * math.cos(a))], 0.0007, "chrome", sides=3, caps=False)
            for i, (x, z) in enumerate(((0.012, 0.1), (-0.03, 0.095), (0.05, -0.02))):   # three darts
                with k.at(x, 0.036, z, tilt=6 * (i - 1), roll=5):
                    k.lathe([(0, 0), (0.001, 0.0), (0.0012, 0.028), (0.0035, 0.034), (0.0035, 0.08), (0.002, 0.085), (0.002, 0.13), (0, 0.13)], "brass", 7)
                    for q in range(4):
                        b = q * math.pi / 2
                        for d in (1, -1):
                            k.add([(0.002 * math.cos(b), 0.1, 0.002 * math.sin(b)), (0.018 * math.cos(b), 0.115, 0.018 * math.sin(b)), (0.018 * math.cos(b), 0.135, 0.018 * math.sin(b)), (0.002 * math.cos(b), 0.135, 0.002 * math.sin(b))],
                                  [(-math.sin(b) * d, 0, math.cos(b) * d)] * 4, [(0, 0)] * 4, [(0, 1, 2), (0, 2, 3)], ("plastic_red", "plastic_blue", "plastic_white")[i])
    k.sweep(curve([(0, y + 0.5, -0.01), (0, y + 0.6, -0.12), (0, y + 0.58, -0.3)], 3), 0.007, "black_metal", sides=6)
    k.lathe([(0.02, 0.03), (0.055, 0.0), (0.06, -0.04), (0.056, -0.04), (0.05, -0.002), (0, 0.015)], "black_metal", 12, 0, -0.32, y + 0.56)
    k.ball(0.02, "bulb", 0, y + 0.545, -0.32, 8, 5)
    k.lamp("spot", 0, y + 0.53, -0.32, way=(0, -0.84, 0.54), wall=0.65)
    k.box(-0.3, 0.3, 0.0, 0.004, -2.395, -2.37, "brass", r=0)


def screen(k, t=None):
    """A large dark television on the wall, off."""
    k.box(-0.6, 0.6, 1.4, 2.08, -0.055, -0.03, "plastic_black", r=0.006)
    k.box(-0.59, 0.59, 1.412, 2.07, -0.0562, -0.0545, "screen", r=0)
    k.box(-0.2, 0.2, 1.6, 1.85, -0.03, 0, "plastic_black", r=0)


def wall_lamp(k, t=None):
    """A brass wall lamp with a small linen shade (y 0: its plate's middle)."""
    with k.at(0, 0, 0, tilt=-90):
        k.lathe([(0.045, 0), (0.045, 0.01), (0.03, 0.016), (0, 0.018)], "brass", 16)
    k.sweep(curve([(0, 0, -0.015), (0, -0.02, -0.08), (0, 0.02, -0.12), (0, 0.06, -0.12)], 3), 0.0065, "brass", sides=7)
    k.lathe([(0.075, 0.07), (0.05, 0.2)], "gold_in", 18, 0, -0.12, color="#e8cf9e")
    k.lathe([(0.049, 0.2), (0.074, 0.07)], "gold_in", 18, 0, -0.12, color="#ffe3b0")
    k.ball(0.022, "bulb", 0, 0.12, -0.12, 9, 6)
    k.lamp("shade", 0, 0.13, -0.12)


def cage_lamp(k, t=None):
    """The restaurant's wall lamp: a bulb in a black cage."""
    m = "black_metal"
    with k.at(0, 0, 0, tilt=-90):
        k.lathe([(0.05, 0), (0.05, 0.012), (0.025, 0.02), (0, 0.02)], m, 14)
    k.sweep(curve([(0, 0, -0.015), (0, 0.03, -0.08), (0, 0.02, -0.13)], 3), 0.008, m, sides=7)
    k.lathe([(0, 0.02), (0.022, 0.015), (0.03, -0.02), (0.03, -0.03), (0, -0.03)], m, 12, 0, -0.13)
    k.ball(0.034, "bulb", 0, -0.085, -0.13, 10, 7, squash=1.25)
    k.lamp("cage", 0, -0.085, -0.13)
    if not k.low:
        for q in range(6):
            a = q * math.pi / 3
            k.sweep([(0.03 * math.cos(a), -0.03, -0.13 + 0.03 * math.sin(a)), (0.062 * math.cos(a), -0.08, -0.13 + 0.062 * math.sin(a)), (0.05 * math.cos(a), -0.15, -0.13 + 0.05 * math.sin(a))], 0.0022, m, sides=3, caps=False)
        for r, y in ((0.062, -0.08), (0.05, -0.15)):
            k.sweep([(x, y, z - 0.13) for x, z in circle(r, 14)], 0.0022, m, sides=3, closed=True)


# ---------------------------------------------------------------- the restaurant's sideboard, the party's buffet
def sideboard(k, t=None):
    w = 0.7
    k.box(-w, w, 0.12, 0.86, -0.42, -0.005, "oak", r=0.005)
    k.box(-w - 0.015, w + 0.015, 0.86, 0.9, -0.44, 0, "oak", r=0.006)
    for sx in (-1, 1):
        for z in (-0.38, -0.06):
            k.sweep([(sx * (w - 0.05), 0, z), (sx * (w - 0.07), 0.12, z)], (0.018, 0.018), "black_metal", "rect", up=(0, 0, 1), scale=[0.7, 1])
    for i in range(3):
        a = -w + 0.015 + i * (2 * w - 0.03) / 3
        b = a + (2 * w - 0.03) / 3
        k.box(a + 0.004, b - 0.004, 0.14, 0.84, -0.44, -0.42, "oak", r=0.004, grain="y")
        k.box(b - 0.045, b - 0.035, 0.42, 0.58, -0.458, -0.44, "black_metal", r=0.002)
    for i in range(3 if k.low else 8):
        plate(k, -0.45, -0.22, 0.9 + i * 0.014)
    for i in range(3):
        napkin(k, -0.2, -0.2, 90, 0.9 + i * 0.027)
    for i, x in enumerate((0.02, 0.13, 0.24)):
        with k.into(k.group + (":glass" if not k.low else "")):
            k.lathe([(0, 0.902), (0.045, 0.902), (0.05, 0.93), (0.045, 1.03), (0.02, 1.11), (0.022, 1.16), (0.026, 1.18)], "glass", 14, x, -0.2 + 0.03 * (i % 2), hard=1)
    with k.at(0.5, 0.9, -0.2):
        k.lathe([(0, 0), (0.055, 0), (0.085, 0.08), (0.08, 0.17), (0.035, 0.24), (0.03, 0.29), (0.037, 0.3)], "ceramic_dark", 18, hard=1)
        pampas(k, 6 if k.low else 11, 0.3, 0.55, 12)


def buffet(k, t=None):
    """The party's long table: a white cloth to the floor, plates, a cake, bowls, bottles on ice."""
    w, d, y = 1.13, 0.345, 0.76

    def hang(u, v):
        a = u * 4
        side = int(min(a, 3.9999))
        f = a - side
        x, z, nx, nz = ((-w + 2 * w * f, -d, 0, -1), (w, -d + 2 * d * f, 1, 0), (w - 2 * w * f, d, 0, 1), (-w, d - 2 * d * f, -1, 0))[side]
        m = 0.016 * v ** 0.8 * (1 + math.sin((x * 1.0 + z * 1.0) * 34 + side))
        return x + nx * m, y - y * 0.985 * v, z + nz * m
    k.sheet(hang, 160, 5, "linen_white", out=(0, 0.4, 0))
    k.box(-w, w, y - 0.006, y, -d, d, "linen_white", r=0.002)
    for i in range(4 if k.low else 11):
        plate(k, -0.93, -0.1, y + i * 0.014)
    with k.at(-0.42, y, 0.02):                     # a cake on a stand
        k.lathe([(0, 0), (0.07, 0), (0.05, 0.012), (0.012, 0.03), (0.012, 0.1), (0.04, 0.115), (0.15, 0.12), (0.155, 0.13), (0, 0.13)], "ceramic", 20, hard=1)
        k.lathe([(0.125, 0.13), (0.125, 0.225), (0.118, 0.232), (0, 0.232)], "ceramic", 24, color="#efe2cc", hard=1)
        for i in range(0 if k.low else 9):
            q = i * 2 * math.pi / 9
            k.ball(0.013, "bauble_red", 0.095 * math.cos(q), 0.243, 0.095 * math.sin(q), 8, 5)
    for i, (x, z, r, c) in enumerate(((0.02, -0.12, 0.12, "#8a6a34"), (0.05, 0.16, 0.1, "#6c7f3c"), (0.34, 0.02, 0.13, "#a5552c"))):
        k.lathe([(0, y), (r * 0.5, y), (r, y + r * 0.55), (r * 1.02, y + r * 0.62), (r * 0.95, y + r * 0.6), (0, y + r * 0.5)], "ceramic", 18, x, z, hard=1)
        for j in range(0 if k.low else 16):
            q, rr = j * 2.4, r * 0.78 * math.sqrt(j / 16)
            k.ball(r * 0.2, "bread", x + rr * math.cos(q), y + r * (0.62 + 0.1 * (1 - rr / r)), z + rr * math.sin(q), 6, 4, color=c)
    with k.at(0.75, y, 0.02):                      # bottles in a steel tub
        k.lathe([(0, 0), (0.12, 0), (0.15, 0.16), (0.158, 0.165), (0.145, 0.16), (0.12, 0.02)], "steel", 20)
        for i in range(4):
            q = i * math.pi / 2 + 0.5
            with k.at(0.06 * math.cos(q), 0.03, 0.06 * math.sin(q), tilt=8 * math.sin(q), roll=-8 * math.cos(q)):
                bottle(k, 0, 0, 0, 0.3, BOTTLES[i * 2][0], 0.38, 0.04, BOTTLES[i * 2][1])
    for i in range(6):
        wine_glass(k, 0.99 + 0.05 * (i % 2), -0.22 + i * 0.085, y)


# ---------------------------------------------------------------- the hall's stage and its band
def stage(k, t=None):
    u0, u1, d0, d1, h = plan.STAGE
    n = 1 if k.low else round((u1 - u0) / 0.14)
    for i in range(n):
        a = u0 + (u1 - u0) * i / n
        k.box(a + 0.0006, a + (u1 - u0) / n - 0.0006, h - 0.025, h, d0, d1, "stage_black", r=0.002, grain="z")
    k.box(u1 - 0.03, u1 - 0.012, 0, h - 0.025, d0, d1, "stage_black", r=0)
    for d in (d0 + 0.012, d1 - 0.03):
        k.box(u0, u1 - 0.012, 0, h - 0.025, d, d + 0.018, "stage_black", r=0)
    k.box(u1 - 0.004, u1 + 0.006, h - 0.03, h + 0.002, d0, d1, "brass", r=0)
    # the curtain behind it, on a black rail
    top, folds = 3.12, 30
    k.sweep([(u0 + 0.12, top + 0.03, d0 + 0.02), (u0 + 0.12, top + 0.03, d1 - 0.02)], 0.016, "black_metal", sides=8)

    def drape(u, v):
        ph = u * folds * 2 * math.pi
        deep = 0.05 + 0.018 * v
        return u0 + 0.13 + deep * math.sin(ph) + 0.012 * math.sin(ph * 0.37 + 2 * v), top - (top - h - 0.012) * v, d0 + 0.06 + (d1 - d0 - 0.12) * u + 0.012 * math.cos(ph)
    k.sheet(drape, folds * (4 if k.low else 10), 3 if k.low else 6, "curtain", out=(u0 - 3, 1.5, (d0 + d1) / 2))


def drum(k, r, h, mat, x=0, y=0, z=0, tilt=0, roll=0, turn=0):
    with k.at(x, y, z, turn=turn, tilt=tilt, roll=roll):
        k.lathe([(r, 0.0), (r, h)], mat, 24)
        for q in (0.0, h):
            s = 1 if q else -1
            k.lathe([(r + 0.001, q - s * 0.016), (r + 0.011, q - s * 0.014), (r + 0.011, q + s * 0.006), (r + 0.003, q + s * 0.006)][::s], "chrome", 24)
            k.lathe([(r + 0.003, q + s * 0.002), (0, q + s * 0.002)][::s], "drum_skin", 24)
        if not k.low:
            for i in range(8):
                a = i * math.pi / 4
                k.box(-0.005 + (r + 0.008) * math.cos(a), 0.005 + (r + 0.008) * math.cos(a), h * 0.2, h * 0.8, (r + 0.008) * math.sin(a) - 0.005, (r + 0.008) * math.sin(a) + 0.005, "chrome", r=0)


def stand(k, x, z, h, r=0.0085, foot=0.24):
    k.sweep([(x, 0.08, z), (x, h, z)], r, "chrome", sides=7)
    for q in range(3):
        a = q * 2.1 + 0.5
        k.sweep([(x, 0.26, z), (x + foot * math.cos(a), 0.012, z + foot * math.sin(a))], r * 0.85, "chrome", sides=5)


def cymbal(k, x, y, z, r, tilt=0.0, turn=0.0):
    with k.at(x, y, z, turn=turn, tilt=tilt):
        k.lathe([(0, -0.001), (0.03, -0.002), (0.04, -0.014), (r, -0.03), (r, -0.0285), (0.04, -0.0125), (0.03, -0.0005), (0, 0.001)], "bronze", 32, hard=2)
        k.ball(0.009, "plastic_black", 0, 0.012, 0, 7, 4)


def drums(k, t=None):
    m = "lacquer_red"
    with k.at(0, 0.29, -0.1, tilt=-90):
        drum(k, 0.27, 0.4, m, y=-0.05)
    for s in (-1, 1):
        k.sweep([(s * 0.24, 0.18, -0.25), (s * 0.34, 0.008, -0.38)], 0.008, "chrome", sides=5)
    drum(k, 0.13, 0.17, m, -0.15, 0.6, -0.13, tilt=20)
    drum(k, 0.15, 0.19, m, 0.17, 0.59, -0.13, tilt=20)
    k.sweep([(0, 0.5, -0.12), (0, 0.72, -0.1)], 0.011, "chrome", sides=7)
    drum(k, 0.2, 0.36, m, 0.45, 0.2, 0.17)
    for q in range(3):
        a = q * 2.1
        k.sweep([(0.45 + 0.21 * math.cos(a), 0.4, 0.17 + 0.21 * math.sin(a)), (0.45 + 0.22 * math.cos(a), 0, 0.17 + 0.22 * math.sin(a))], 0.0065, "chrome", sides=5)
    drum(k, 0.18, 0.13, "steel", -0.36, 0.52, 0.12, tilt=-5)
    stand(k, -0.36, 0.12, 0.52)
    stand(k, -0.62, -0.02, 0.86)
    cymbal(k, -0.62, 0.84, -0.02, 0.175)
    with k.at(-0.62, 0.8, -0.02, tilt=180):
        cymbal(k, 0, 0, 0, 0.175)
    stand(k, -0.46, -0.36, 1.13)
    cymbal(k, -0.46, 1.13, -0.36, 0.2, 14, 20)
    stand(k, 0.56, -0.3, 1.02)
    cymbal(k, 0.56, 1.02, -0.3, 0.255, 14, -30)
    k.lathe([(0, 0.44), (0.15, 0.44), (0.165, 0.46), (0.165, 0.5), (0.14, 0.525), (0, 0.53)], "leather_black", 18, 0.02, 0.42, hard=1)
    stand(k, 0.02, 0.42, 0.44, 0.013, 0.2)
    if not k.low:
        for i in (0, 1):
            k.sweep([(-0.42 + i * 0.05, 0.665, -0.06 + i * 0.02), (-0.3 + i * 0.02, 0.672, 0.3)], 0.0065, "oak_pale", sides=6, scale=[0.6, 1])


def speaker(k, t=None):
    k.box(-0.18, 0.18, 0, 0.62, -0.18, 0.18, "stage_black", r=0.012)
    k.box(-0.155, 0.155, 0.03, 0.59, -0.1835, -0.178, "grille", r=0)
    k.sweep([(0, 0.62, 0), (0, 0.8, 0)], 0.018, "black_metal", sides=9)
    k.box(-0.15, 0.15, 0.8, 1.34, -0.14, 0.13, "stage_black", r=0.012)
    k.box(-0.13, 0.13, 0.82, 1.32, -0.1435, -0.138, "grille", r=0)


def amp(k, t=None):
    k.box(-0.3, 0.3, 0, 0.52, -0.13, 0.13, "leather_black", r=0.014)
    k.box(-0.275, 0.275, 0.03, 0.39, -0.1335, -0.128, "grille", r=0, color="#4a4338")
    k.box(-0.275, 0.275, 0.41, 0.49, -0.1335, -0.128, "bauble_gold", r=0, color="#b39a5a")
    for i in range(6):
        with k.at(-0.22 + i * 0.075, 0.45, -0.133, tilt=-90):
            k.lathe([(0.013, 0), (0.011, 0.016), (0, 0.017)], "plastic_black", 10)
    k.sweep(curve([(-0.12, 0.52, 0), (-0.1, 0.55, 0), (0.1, 0.55, 0), (0.12, 0.52, 0)], 2), (0.004, 0.014), "leather_black", "rect")


def guitar(k, t=None):
    """An electric guitar on its stand."""
    with k.at(0, 0.1, 0.02, tilt=12):
        half = [(0.0, 0.0), (0.09, 0.012), (0.148, 0.07), (0.155, 0.13), (0.118, 0.2), (0.108, 0.245), (0.132, 0.3), (0.14, 0.35), (0.1, 0.375), (0.055, 0.345), (0.03, 0.335)]
        body = [tuple(p) for p in curve(half, 3)] + [(-x * 0.98, y + 0.004) for x, y in curve(half, 3)[::-1]]
        with k.at(0, 0, 0.022, tilt=-90):              # its outline drawn flat, then stood up
            k.slab([(x, -y) for x, y in body][:-1], 0, 0.044, "lacquer_sun", r=0.008)
            k.slab([(0.03, -0.31), (0.085, -0.27), (0.075, -0.2), (0.1, -0.12), (0.06, -0.1), (0.0, -0.16), (-0.045, -0.2), (-0.04, -0.3)], 0.044, 0.0465, "plastic_white", r=0.001, under=False)
            for y in (0.13, 0.2, 0.27):
                k.box(-0.035, 0.035, 0.046, 0.054, -y - 0.01, -y + 0.01, "plastic_black", r=0.003)
            k.box(-0.04, 0.04, 0.045, 0.056, -0.095, -0.075, "chrome", r=0.002)
            for x, y in ((0.075, 0.085), (0.095, 0.115), (0.11, 0.15)):
                k.lathe([(0.011, 0.0465), (0.0095, 0.06), (0, 0.061)], "plastic_white", 9, x, -y)
        k.box(-0.0225, 0.0225, 0.3, 0.92, -0.034, -0.012, "oak_pale", r=0.006, grain="y")
        k.box(-0.0225, 0.0225, 0.32, 0.92, -0.037, -0.0335, "oak_dark", r=0.001, grain="y")
        k.box(-0.03, 0.034, 0.92, 1.06, -0.026, -0.012, "oak_pale", r=0.004, grain="y")
        if not k.low:
            for i in range(6):
                k.box(-0.0165 + i * 0.0066 - 0.0006, -0.0165 + i * 0.0066 + 0.0006, 0.085, 0.95, -0.0395, -0.0385, "chrome", r=0)
                k.lathe([(0.006, 0), (0.006, 0.012), (0, 0.012)], "chrome", 7, -0.04, -0.02, 0.93 + i * 0.02)
            for i in range(14):
                y = 0.92 - 0.6 * (1 - 2 ** (-(i + 1) / 12)) * 1.05
                k.box(-0.0225, 0.0225, y - 0.0008, y + 0.0008, -0.0382, -0.0368, "chrome", r=0)
    k.sweep([(0, 0.62, 0.16), (0, 0.1, 0.06), (0, 0.06, -0.06)], 0.008, "black_metal", sides=6)
    for s in (-1, 1):
        k.sweep([(0, 0.12, 0.06), (s * 0.15, 0.0, 0.18)], 0.007, "black_metal", sides=5)
        k.sweep([(0, 0.08, 0.0), (s * 0.06, 0.09, 0.0), (s * 0.06, 0.09, -0.06)], 0.007, "black_metal", sides=5)


def keyboard(k, t=None):
    m = "black_metal"
    for s in (-1, 1):
        k.sweep([(-0.36 * s, 0.01, -0.13), (0.36 * s, 0.77, -0.13)], (0.013, 0.013), m, "rect")
        k.sweep([(-0.36 * s, 0.01, 0.13), (0.36 * s, 0.77, 0.13)], (0.013, 0.013), m, "rect")
        k.box(s * 0.36 - 0.013, s * 0.36 + 0.013, 0, 0.024, -0.17, 0.17, m, r=0)
    k.box(-0.52, 0.52, 0.775, 0.86, -0.15, 0.15, "plastic_black", r=0.01)
    k.box(-0.48, 0.48, 0.855, 0.866, 0.02, 0.145, "plastic_white", r=0.001)        # the keys lie towards the player (+z)
    if not k.low:
        n = 36
        for i in range(1, n):
            x = -0.48 + 0.96 * i / n
            k.box(x - 0.0007, x + 0.0007, 0.8655, 0.8665, 0.02, 0.145, "plastic_black", r=0)
            if i % 7 not in (0, 3):
                k.box(x - 0.0055, x + 0.0055, 0.866, 0.876, 0.02, 0.095, "plastic_black", r=0.002)
        for i in range(9):
            k.box(-0.4 + i * 0.07, -0.375 + i * 0.07, 0.86, 0.864, -0.06, -0.04, "exit" if i == 3 else "steel_dark", r=0)
        k.box(0.26, 0.42, 0.86, 0.8615, -0.09, -0.02, "screen", r=0)


def microphone(k, t=None):
    stand(k, 0, 0, 1.32, 0.0095, 0.28)
    k.sweep([(0, 1.32, 0), (0, 1.5, -0.14)], 0.006, "black_metal", sides=6)
    with k.at(0, 1.5, -0.14, tilt=-55):
        k.lathe([(0, -0.08), (0.011, -0.08), (0.016, 0.07), (0.022, 0.085), (0.026, 0.11), (0.021, 0.135), (0, 0.143)], "steel_dark", 14, hard=1)


# ---------------------------------------------------------------- the back: coats, toilets, the kitchen
def coat_rack(k, t=None):
    """A board of brass hooks with a few coats, a shelf over it with hats."""
    k.box(-0.85, 0.85, 1.6, 1.72, -0.02, 0, "oak", r=0.004)
    k.box(-0.85, 0.85, 1.86, 1.885, -0.24, 0, "oak", r=0.004)
    for x in (-0.6, 0.6):
        k.sweep([(x, 1.86, -0.2), (x, 1.72, -0.012)], 0.007, "brass", sides=6)
    for i in range(8):
        x = -0.74 + i * 0.211
        k.sweep(curve([(x, 1.7, -0.02), (x, 1.68, -0.06), (x, 1.7, -0.085), (x, 1.73, -0.08)], 2), 0.005, "brass", sides=6)
        k.ball(0.008, "brass", x, 1.733, -0.08, 7, 4)
    for i, (n, c, L) in enumerate(((0, "#2f3b34", 0.9), (1, "#57493a", 0.98), (4, "#3a3f4a", 0.86), (6, "#7a2f27", 0.8))):
        if k.low and i > 1:
            break
        with k.at(-0.74 + n * 0.211, 1.7, -0.02):
            coat(k, "wool_grey", c, L, 20 + i, "#b59a63" if i == 2 else None)
    with k.at(0.35, 1.885, -0.12):
        k.lathe([(0.17, 0), (0.172, 0.006), (0.1, 0.012), (0.095, 0.09), (0.06, 0.115), (0, 0.11)], "wool_grey", 18, hard=1)


def wc(k, t=None):
    c = "ceramic"
    k.box(-0.2, 0.2, 0, 1.12, -0.13, 0, "white_paint", r=0.004)
    k.box(-0.12, 0.12, 0.92, 1.05, -0.137, -0.129, "plastic_white", r=0.004)

    def bowl(u, v):
        a = u * 2 * math.pi
        y = 0.08 + 0.32 * v
        s = 0.62 + 0.38 * v ** 0.6
        return 0.18 * s * math.cos(a), y, -0.36 + (0.235 * s) * math.sin(a) + 0.05 * (1 - v)
    k.sheet(bowl, 22, 6, c, out=(0, 0.25, -0.33))
    k.slab([(x, z - 0.36) for x, z in circle(0.187, 26, rz=0.245)], 0.4, 0.44, c, r=0.012)
    k.box(-0.15, 0.15, 0.1, 0.42, -0.2, -0.13, c, r=0.02)


def basin(k, t=None):
    c = "ceramic"
    k.box(-0.2, 0.2, 0.7, 0.85, -0.31, 0, c, r=0.02)
    k.box(-0.15, 0.15, 0.8495, 0.8515, -0.27, -0.08, "ceramic", r=0, color="#c9cbc9")
    k.sweep(curve([(0, 0.85, -0.05), (0, 0.97, -0.05), (0, 0.985, -0.1), (0, 0.95, -0.14)], 3), 0.009, "chrome", sides=8)
    k.box(-0.005, 0.005, 0.9, 0.912, -0.05, 0.0, "chrome", r=0)
    k.box(-0.21, 0.21, 1.2, 1.8, -0.02, 0, "black_metal", r=0.004)
    k.box(-0.2, 0.2, 1.21, 1.79, -0.0215, -0.0195, "mirror", r=0)
    k.sweep([(0, 0.7, -0.1), (0, 0.45, -0.1), (0, 0.44, 0)], 0.016, "chrome", sides=8)
    k.lathe([(0, 0.852), (0.026, 0.852), (0.026, 0.93), (0.008, 0.945), (0.008, 0.965), (0, 0.965)], "ceramic_dark", 12, 0.15, -0.05)


def pan(k, x, z, y, r=0.14, h=0.06, handle=0.0, mat="steel"):
    with k.at(x, y, z, turn=handle):
        k.lathe([(0, 0), (r * 0.92, 0), (r, h), (r * 0.97, h), (r * 0.88, 0.008), (0, 0.008)], mat, 20)
        k.sweep([(0, h * 0.8, -r * 0.98), (0, h + 0.03, -r - 0.19)], (0.006, 0.012), "steel_dark" if mat == "steel" else "iron", "rect")


def pot(k, x, z, y, r=0.13, h=0.17, lid=True):
    k.lathe([(0, 0), (r, 0), (r, h), (r + 0.006, h + 0.004)], "steel", 20, x, z, y)
    if lid:
        k.lathe([(r + 0.004, h + 0.003), (r * 0.6, h + 0.02), (0, h + 0.026)], "steel", 20, x, z, y, hard=1)
        k.ball(0.014, "plastic_black", x, y + h + 0.036, z, 8, 5)
    for s in (-1, 1):
        k.sweep(curve([(x + s * r, y + h * 0.75, z - 0.04), (x + s * (r + 0.035), y + h * 0.75, z), (x + s * r, y + h * 0.75, z + 0.04)], 2), 0.005, "steel", sides=6)


def cooking_line(k, t=None):
    """The stove, the griddle and the fryer in a row under the hood."""
    s, w = "steel", 1.38
    k.box(-w, w, 0.08, 0.9, -0.76, -0.02, s, r=0.004)
    k.box(-w + 0.03, w - 0.03, 0, 0.08, -0.7, -0.05, "stage_black", r=0)
    k.box(-w - 0.005, w + 0.005, 0.9, 0.92, -0.8, 0, s, r=0.005)
    k.box(-w, w, 0.92, 1.12, -0.03, 0, s, r=0.004)
    for i in range(3):                             # the doors, each with its bar and knobs over it
        a = -w + i * 0.92
        k.box(a + 0.015, a + 0.905, 0.12, 0.72, -0.775, -0.758, s, r=0.005)
        k.sweep([(a + 0.12, 0.66, -0.81), (a + 0.8, 0.66, -0.81)], 0.01, s, sides=8)
        for x in (a + 0.14, a + 0.78):
            k.box(x - 0.006, x + 0.006, 0.652, 0.668, -0.81, -0.774, s, r=0)
        for j in range(4):
            with k.at(a + 0.16 + j * 0.2, 0.81, -0.76, tilt=-90):
                k.lathe([(0.026, 0), (0.024, 0.024), (0, 0.026)], "plastic_black", 12)
    k.box(-w + 0.06, -w + 0.86, 0.921, 0.926, -0.7, -0.1, "iron", r=0)
    for x in (-1.12, -0.72):                       # four burners with their grates
        for z in (-0.55, -0.24):
            k.lathe([(0.05, 0.926), (0.05, 0.94), (0.03, 0.948), (0, 0.948)], "iron", 14, x, z)
            for q in range(4):
                a = q * math.pi / 2 + math.pi / 4
                k.sweep([(x + 0.045 * math.cos(a), 0.957, z + 0.045 * math.sin(a)), (x + 0.15 * math.cos(a), 0.957, z + 0.15 * math.sin(a))], (0.006, 0.005), "iron", "rect", worn=0)
            k.sweep([(x + p, 0.957, z + q) for p, q in round_rect(0.3, 0.27, 0.02, 1)], (0.006, 0.005), "iron", "rect", closed=True, worn=0)
    pot(k, -1.12, -0.24, 0.963, 0.12, 0.2)
    pan(k, -0.72, -0.55, 0.963, 0.13, 0.045, 25, "iron")
    pot(k, -0.72, -0.24, 0.963, 0.1, 0.12, False)
    k.box(-0.4, 0.42, 0.92, 0.935, -0.68, -0.08, "steel_dark", r=0.004)     # the griddle
    for z0, z1 in ((-0.7, -0.68), (-0.08, -0.06)):
        k.box(-0.42, 0.44, 0.92, 0.96, z0, z1, s, r=0.003)
    for x in (0.66, 1.05):                         # the fryer's two baskets
        k.box(x - 0.15, x + 0.15, 0.9205, 0.922, -0.62, -0.18, "stage_black", r=0)
        k.box(x - 0.11, x + 0.11, 0.93, 1.02, -0.56, -0.24, "grille", r=0.004, color="#8c8f92")
        k.sweep([(x, 1.01, -0.56), (x, 1.05, -0.76)], 0.009, "plastic_black", sides=7)
    # the hood, hung from the ceiling, its lamps under it
    top = plan.DC - plan.FL
    y0, y1 = 1.86, top - 0.002
    P = [(-w - 0.05, y0, -0.95), (w + 0.05, y0, -0.95), (w + 0.05, y0 + 0.1, -0.95), (-w - 0.05, y0 + 0.1, -0.95), (w + 0.05, y1, -0.45), (-w - 0.05, y1, -0.45)]
    k.add([P[0], P[1], P[2], P[3]], [(0, 0, -1)] * 4, [(p[0], p[1]) for p in P[:4]], [(0, 1, 2), (0, 2, 3)], s)
    k.add([P[3], P[2], P[4], P[5]], [(0, 0.78, -0.62)] * 4, [(p[0], p[1]) for p in (P[3], P[2], P[4], P[5])], [(0, 1, 2), (0, 2, 3)], s)
    for sx in (-1, 1):
        x = sx * (w + 0.05)
        k.add([(x, y0, -0.95), (x, y0, -0.01), (x, y1, -0.01), (x, y1, -0.45), (x, y0 + 0.1, -0.95)], [(sx, 0, 0)] * 5, [(-0.95, y0), (0, y0), (0, y1), (-0.45, y1), (-0.95, y0 + 0.1)], [(0, 1, 2), (0, 2, 3), (0, 3, 4)], s)
    k.box(-w - 0.05, w + 0.05, y0 + 0.03, y0 + 0.032, -0.95, -0.01, "steel_dark", r=0)
    for x in (-0.95, 0, 0.95):
        k.box(x - 0.24, x + 0.24, y0 + 0.016, y0 + 0.031, -0.62, -0.5, "panel_light", r=0)
        k.lamp("panel", x, y0 + 0.01, -0.56, long=0.48, wide=0.12)


def work_table(k, t=None):
    s = "steel"
    k.box(-1.1, 1.1, 0.88, 0.92, -0.38, 0.38, s, r=0.005)
    k.box(-1.05, 1.05, 0.22, 0.24, -0.33, 0.33, s, r=0)
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.box(sx * 1.05 - 0.02, sx * 1.05 + 0.02, 0, 0.88, sz * 0.33 - 0.02, sz * 0.33 + 0.02, s, r=0)
    k.box(-0.95, -0.45, 0.92, 0.945, -0.2, 0.12, "oak_pale", r=0.004)
    with k.at(-0.7, 0.945, -0.05, turn=25):
        k.box(-0.012, 0.012, 0, 0.004, -0.17, 0.02, s, r=0)
        k.box(-0.011, 0.011, 0, 0.018, 0.02, 0.14, "plastic_black", r=0.004)
    for i in range(3 if k.low else 7):             # carrots, leeks
        with k.at(-0.72 + 0.03 * (i % 3), 0.945 + 0.012 * (i // 3), 0.04 + 0.012 * i, turn=70 + 9 * i):
            k.sweep([(0, 0.014, -0.08), (0, 0.014, 0.07)], 0.015, "bread", sides=7, scale=[0.35, 1.1], color="#c8641c")
    for i, (x, r) in enumerate(((0.05, 0.16), (0.42, 0.13), (0.42, 0.115))):
        k.lathe([(0, 0), (r * 0.45, 0), (r * 0.85, r * 0.4), (r, r * 0.75), (r * 0.97, r * 0.75), (r * 0.42, 0.01), (0, 0.01)], s, 20, x, 0.05, 0.92 + (0.04 if i == 2 else 0), hard=1)
    for i in range(0 if k.low else 9):
        q, rr = i * 2.4, 0.09 * math.sqrt(i / 9)
        k.ball(0.036, "bread", 0.05 + rr * math.cos(q), 0.99 + 0.02 * (1 - rr / 0.09), 0.05 + rr * math.sin(q), 8, 5, color="#9c7a45", squash=0.8)
    for i in range(3 if k.low else 10):
        plate(k, 0.85, 0.0, 0.92 + i * 0.014)
    for i, x in enumerate((-0.8, -0.35, 0.15, 0.7)):
        pot(k, x, 0.0, 0.24, 0.15 - 0.012 * i, 0.2 + 0.03 * (i % 2), i % 2 == 0)


def sink_line(k, t=None):
    s, w = "steel", 1.6
    k.box(-w, w, 0.12, 0.86, -0.66, -0.02, s, r=0.004)
    k.box(-w + 0.03, w - 0.03, 0, 0.12, -0.6, -0.05, "stage_black", r=0)
    k.box(-w, w, 0.88, 0.92, -0.7, 0, s, r=0.005)
    k.box(-w, w, 0.92, 1.05, -0.025, 0, s, r=0.004)
    for i in range(4):
        a = -w + i * 0.8
        k.box(a + 0.012, a + 0.788, 0.15, 0.84, -0.676, -0.658, s, r=0.005)
        k.box(a + 0.3, a + 0.5, 0.78, 0.795, -0.695, -0.676, s, r=0.003)
    for x in (-0.95, -0.35):
        k.box(x - 0.24, x + 0.24, 0.9205, 0.9215, -0.56, -0.14, "steel_dark", r=0)
        k.box(x - 0.215, x + 0.215, 0.9212, 0.922, -0.535, -0.165, "steel_dark", r=0, color="#3c3e40")
    k.sweep(curve([(-0.65, 0.92, -0.08), (-0.65, 1.32, -0.08), (-0.65, 1.42, -0.17), (-0.65, 1.34, -0.28), (-0.65, 1.12, -0.29)], 4), 0.0115, "chrome", sides=9)
    with k.at(0.45, 0.92, -0.35):                  # plates in a rack
        for z in (-0.12, 0.12):
            k.box(-0.24, 0.24, 0.03, 0.038, z - 0.004, z + 0.004, s, r=0)
        for i in range(4 if k.low else 11):
            with k.at(-0.2 + i * 0.04, 0.13, 0, roll=80):
                plate(k, 0, 0)
    for y in (1.45,):
        k.box(-w, w, y, y + 0.025, -0.3, 0, s, r=0.003)
        for x in (-1.4, -0.45, 0.45, 1.4):
            k.box(x - 0.01, x + 0.01, y - 0.18, y, -0.26, 0, s, r=0)
        for i in range(5):
            for j in range(2 if k.low else 7):
                plate(k, -1.35 + i * 0.3, -0.15, y + 0.025 + j * 0.015, 0.125)
        for i in range(6):
            tumbler(k, 0.32 + i * 0.08, -0.12, y + 0.025, r=0.034)
            tumbler(k, 0.32 + i * 0.08, -0.2, y + 0.025, r=0.034)
    with k.at(1.15, 0.92, -0.35):
        k.box(-0.27, 0.27, 0, 0.36, -0.26, 0.26, s, r=0.012)           # the glass washer
        k.box(-0.22, 0.22, 0.05, 0.31, -0.266, -0.258, s, r=0.005)
        k.sweep([(-0.18, 0.28, -0.29), (0.18, 0.28, -0.29)], 0.009, "plastic_black", sides=7)


def fridges(k, t=None):
    s = "steel"
    k.box(-0.62, 0.62, 0.08, 2.0, -0.72, -0.01, s, r=0.006)
    k.box(-0.58, 0.58, 0, 0.08, -0.66, -0.05, "stage_black", r=0)
    for i in (0, 1):
        a = -0.62 + i * 0.62
        k.box(a + 0.006, a + 0.614, 0.1, 1.82, -0.76, -0.722, s, r=0.008)
        x = a + (0.56 if i == 0 else 0.06)
        k.sweep([(x, 0.75, -0.8), (x, 1.25, -0.8)], 0.011, "steel_dark", sides=8)
        for y in (0.77, 1.23):
            k.box(x - 0.006, x + 0.006, y - 0.006, y + 0.006, -0.8, -0.758, "steel_dark", r=0)
    k.box(-0.6, 0.6, 1.84, 1.98, -0.745, -0.718, "plastic_black", r=0.004)
    k.box(-0.08, 0.0, 1.89, 1.93, -0.7465, -0.7445, "exit", r=0, color="#79c9ff")


def shelf_line(k, t=None):
    """The kitchen's dry side: a worktop with shelves of jars over it, pans on a rail."""
    s, w = "steel", 1.33
    k.box(-w, w, 0.88, 0.92, -0.6, 0, s, r=0.005)
    k.box(-w, w, 0.1, 0.86, -0.56, -0.02, s, r=0)
    for i in range(4):
        a = -w + i * w / 2
        k.box(a + 0.01, a + w / 2 - 0.01, 0.13, 0.84, -0.578, -0.558, s, r=0.005)
        k.box(a + 0.22, a + 0.44, 0.78, 0.795, -0.596, -0.577, s, r=0.003)
    for y in (1.35, 1.72):
        k.box(-w, w, y, y + 0.03, -0.27, 0, "oak_pale", r=0.004)
        rnd = np.random.default_rng(int(y * 100))
        x = -w + 0.09
        while x < w - 0.08:
            r, h = float(rnd.uniform(0.045, 0.065)), float(rnd.uniform(0.12, 0.2))
            c = ("#c9a86a", "#8a3d22", "#d9d2be", "#5b6a35", "#6b4a2c")[int(rnd.integers(5))]
            k.lathe([(0, 0.003), (r * 0.93, 0.003), (r * 0.93, h * 0.75), (0, h * 0.76)], "bread", 12, x, -0.14, y + 0.03, c)
            if not k.low:
                with k.into(k.group + ":glass"):
                    k.lathe([(0, 0), (r, 0), (r, h * 0.92), (r * 0.8, h)], "glass", 12, x, -0.14, y + 0.03)
            k.lathe([(r * 0.86, h * 0.98), (r * 0.86, h * 1.1), (0, h * 1.1)], "steel" if rnd.random() < 0.5 else "oak", 12, x, -0.14, y + 0.03)
            x += 2 * r + float(rnd.uniform(0.02, 0.05))
    k.sweep([(-w + 0.05, 1.24, -0.06), (w - 0.05, 1.24, -0.06)], 0.008, s, sides=7)
    for i in range(3 if k.low else 6):             # ladles and whisks on the rail
        x = -0.95 + i * 0.13
        k.sweep([(x, 1.24, -0.06), (x, 0.99, -0.07)], 0.0045, s, sides=5)
        k.ball(0.03, s, x, 0.97, -0.075, 9, 5, squash=0.6)
    with k.at(0.5, 0.92, -0.3):                    # a mixer
        k.box(-0.09, 0.09, 0, 0.04, -0.17, 0.15, "plastic_red", r=0.012)
        k.box(-0.045, 0.045, 0.03, 0.28, 0.06, 0.14, "plastic_red", r=0.02)
        k.cushion(-0.06, 0.06, 0.26, 0.39, -0.18, 0.15, "plastic_red", r=0.055)
        k.lathe([(0, 0.045), (0.06, 0.045), (0.1, 0.1), (0.11, 0.19), (0.105, 0.19), (0.05, 0.06)], s, 18, 0, -0.07, hard=1)
    for i in range(2):
        k.box(-0.35 + i * 0.32, -0.08 + i * 0.32, 0.92, 1.0, -0.42, -0.2, "bread", r=0.03, color="#a8713a")


# ---------------------------------------------------------------- lamps and fittings of the rooms
def pendant(k, t):
    """A dome lamp on its cord (y 0: its lower rim). `t`: r, up (the cord's length), mat."""
    r, m = t.get("r", 0.16), t.get("mat", "black_metal")
    h = r * 0.75
    out = [(r * math.cos(a), h * math.sin(a)) for a in np.linspace(0, math.pi / 2 * 0.86, 7)]
    k.lathe([*out, (r * 0.13, h + 0.05), (0, h + 0.055)], m, 24, hard=1)
    k.lathe([(x * 0.985, y - 0.001) for x, y in out[::-1]], "gold_in", 24, hard=1)
    k.lathe([(r * 0.985, -0.001), (r, 0)], m, 24)
    k.ball(r * 0.2, "bulb", 0, h * 0.42, 0, 10, 7)
    k.lamp("pendant", 0, h * 0.42, 0, r=r, w=(t or {}).get("w", 1))
    k.sweep([(0, h + 0.05, 0), (0, t["up"], 0)], 0.0035, "plastic_black", sides=4, caps=False)
    k.lathe([(0.05, 0), (0.045, -0.02), (0, -0.022)][::-1], m, 14, y=t["up"], hard=1)


def spot(k, t=None):
    """A recessed ceiling spot (y 0: the ceiling)."""
    k.lathe([(0.032, -0.0005), (0, -0.0005)][::-1], "bulb", 14)
    k.lamp("spot", 0, -0.012, 0, w=(t or {}).get("w", 1))
    k.lathe([(0.032, -0.001), (0.035, -0.006), (0.048, -0.005), (0.05, 0)][::-1], "white", 18, hard=2)


def globe(k, t=None):
    """A round opal lamp under a ceiling (y 0)."""
    k.lathe([(0, -0.028), (0.06, -0.026), (0.065, 0)], "black_metal", 16, hard=1)
    k.ball(0.105, "gold_in", 0, -0.115, 0, 18, 10, color="#fff0d2")
    k.lamp("globe", 0, -0.115, 0)


def light_panel(k, t=None):
    """A flat kitchen light in the ceiling."""
    k.box(-0.6, 0.6, -0.03, 0, -0.15, 0.15, "white", r=0.003)
    k.box(-0.575, 0.575, -0.0315, -0.0295, -0.125, 0.125, "panel_light", r=0)
    k.lamp("panel", 0, -0.036, 0, long=1.15, wide=0.25)


def radiator(k, t):
    """A white panel radiator against the wall: `long` wide, its foot 12 cm up."""
    w, h = t["long"] / 2, 0.6
    k.box(-w, w, 0.12, 0.12 + h, -0.1, -0.085, "white", r=0.004)
    k.box(-w, w, 0.12, 0.12 + h, -0.045, -0.03, "white", r=0.004)
    n = 1 if k.low else round(2 * w / 0.05)
    for i in range(n if not k.low else 0):
        x = -w + 0.025 + i * (2 * w) / n
        k.box(x - 0.013, x + 0.013, 0.15, 0.09 + h, -0.106, -0.098, "white", r=0.003)
    k.box(-w - 0.003, w + 0.003, 0.12 + h, 0.128 + h, -0.106, -0.024, "white", r=0.002)
    for s in (-1, 1):
        k.box(s * w - 0.003, s * w + 0.003, 0.12, 0.12 + h, -0.106, -0.024, "white", r=0)
    k.sweep([(w - 0.06, 0.12, -0.065), (w - 0.06, 0.0, -0.065)], 0.008, "white", sides=6, caps=False)
    with k.at(w + 0.0, 0.16, -0.065, roll=-90):
        k.lathe([(0.012, 0), (0.021, 0.015), (0.021, 0.07), (0.015, 0.08), (0, 0.08)], "white", 12)


def string_lights(k, a, b, sag, n, seed=0):
    """Bulbs on a cord from a to b (points), hanging `sag` low in the middle."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    at = lambda s: a + (b - a) * s - np.array([0, sag * 4 * s * (1 - s), 0])
    k.sweep([at(s) for s in np.linspace(0, 1, 5 if k.low else 13)], 0.004, "plastic_black", sides=3, caps=False)
    for i in range(n):
        p = at((i + 0.5) / n)
        k.lathe([(0.011, -0.005), (0.011, 0.02), (0, 0.022)][::1], "plastic_black", 6, p[0], p[2], p[1] - 0.025)
        k.ball(0.021, "bulb", p[0], p[1] - 0.05, p[2], 7, 5, squash=1.15)
        k.lamp("string", p[0], p[1] - 0.05, p[2])


def pictures(k, t):
    """A framed picture: `t` its w and h, and `pic`, its tile on the sheet the page paints (web/src/world/cafeArt.ts)."""
    w, h = t["w"] / 2, t["h"] / 2
    f = 0.03
    for y0, y1, x0, x1 in ((-h - f, -h, -w - f, w + f), (h, h + f, -w - f, w + f), (-h, h, -w - f, -w), (-h, h, w, w + f)):
        k.box(x0, x1, y0, y1, -0.03, 0, t.get("mat", "black_wood"), r=0.004)
    i = t.get("pic", 0)
    u, v, side = (i % 4) / 4 + 0.004, 1 - (i // 4 + 1) / 4 + 0.004, 0.242
    du, dv = side * min(1, w / h) / 2, side * min(1, h / w) / 2          # the middle of the tile, in the picture's own shape
    u, v = u + side / 2, v + side / 2
    k.add([(-w, -h, -0.012), (w, -h, -0.012), (w, h, -0.012), (-w, h, -0.012)], [(0, 0, -1)] * 4,
          [(u - du, v - dv), (u + du, v - dv), (u + du, v + dv), (u - du, v + dv)], [(0, 1, 2), (0, 2, 3)], "canvas", raw=True)


def chalkboard(k, t=None):
    """A chalkboard with a drawing of three spruces, birds and the sun over them: what the café is named after. No lettering.

    Snow fell on them until 25 Dec 2026: Christmas trees, all the year round. Fifteen strokes over the trees then as now, so the
    light baked on the pieces' corners (tools/sparrenhof_inside.py) still fits."""
    k.box(-0.42, 0.42, -0.6, 0.6, -0.022, 0, "oak", r=0.005)
    k.box(-0.38, 0.38, -0.56, 0.56, -0.0235, -0.0215, "chalkboard", r=0)
    if k.low:
        return
    rnd = np.random.default_rng(2)

    def line(pts):
        k.sweep([(x + rnd.normal(0, 0.0015), y + rnd.normal(0, 0.0015), -0.0237) for x, y in pts], (0.0004, 0.0026), "chalk", "rect", up=(0, 0, 1), caps=False, worn=0)
    for cx, foot, h in ((-0.17, -0.2, 0.5), (0.05, -0.24, 0.68), (0.23, -0.18, 0.42)):
        line([(cx, foot - 0.05), (cx, foot + 0.02)])
        for i in range(5):
            y0, y1 = foot + h * i / 5.6, foot + h * (i + 1.5) / 5.6
            w = 0.17 * (h / 0.6) * (1 - i / 5.4)
            for s in (-1, 1):
                line([(cx, y1), (cx + s * w * 0.5, (y0 + y1) / 2 - 0.01), (cx + s * w, y0)])
            line([(cx - w, y0), (cx - w * 0.3, y0 + 0.018), (cx + w * 0.3, y0 + 0.018), (cx + w, y0)])
    line([(-0.32, -0.27), (-0.1, -0.285), (0.12, -0.28), (0.32, -0.262)])
    for x, y, s in ((-0.24, 0.42, 0.052), (-0.12, 0.33, 0.038), (0.02, 0.5, 0.044)):
        line([(x - s, y + 0.3 * s), (x, y)])
        line([(x, y), (x + s, y + 0.44 * s)])
    sun = [(0.25 + 0.062 * math.cos(a), 0.42 + 0.062 * math.sin(a)) for a in np.linspace(0.3, 2 * math.pi + 0.3, 10)]
    for a, b in zip(sun, sun[1:]):
        line([a, b])


def door_mat(k, t):
    """A coir mat, let into a thin frame."""
    w, d = t["w"] / 2, t["h"] / 2
    k.box(-w, w, 0, 0.009, -d, d, "black_metal", r=0.002)
    k.box(-w + 0.012, w - 0.012, 0.008, 0.014, -d + 0.012, d - 0.012, "coir", r=0.003)


def lever(k, x, y, s, m, turn=-1):
    """A door's lever on its face at `s` (the face's z, its sign the way out): rose, neck, handle; the handle points to -x or +x."""
    o = 1 if s > 0 else -1
    with k.at(x, y, s, tilt=90 * o):                          # (the lathe's upright turned to the way out)
        k.lathe([(0, 0), (0.026, 0), (0.026, 0.006), (0.022, 0.009), (0.0095, 0.01), (0.0085, 0.05), (0, 0.052)], m, 14, hard=0.8)
    k.sweep(curve([(x, y, s + o * 0.045), (x + turn * 0.02, y, s + o * 0.05), (x + turn * 0.07, y + 0.002, s + o * 0.05), (x + turn * 0.125, y - 0.004, s + o * 0.048)], 3), 0.0085, m, sides=8, scale=None)
    k.box(x - 0.011, x + 0.011, y - 0.105, y - 0.07, s, s + o * 0.005, m, r=0.002)       # the lock's plate under it


def door_leaf(k, t):
    """A door's leaf, from its hinge (x 0) to its latch (x `w`), about z 0, `h` high: as the game's doors stand (web/src/world/doors.ts),
    whose glass goes in its frame of `f`. `near` and `far`: what its faces to -z and +z are painted with, [material, colour].
    `style`: "glazed" (metal, one pane), "grid" (painted, small panes), "panel", "flush" (a swing door with a round window), "steel"."""
    w, h, z, f, style = t["w"], t["h"], t.get("thick", 0.05) / 2, 0.09, t["style"]
    x0, x1, y0, y1 = 0.014 if t.get("inner") else 0.004, w - (0.002 if t.get("double") else 0.014 if t.get("inner") else 0.004), 0.007, h - (0.014 if t.get("inner") else 0.004)
    faces = ((-1, t["near"]), (1, t["far"]))

    def bar(a, b, c, d, deep=z, r=0.003, mats=faces, back=0.0):
        for s, (m, colour) in mats:
            k.box(a, b, c, d, back * s, deep * s, m, r=r, color=colour, skip=("-z" if s > 0 else "+z") if k.low else "")

    metal = "black_metal" if style == "grid" or t.get("dark") else "brass" if style == "panel" else "steel"
    if style in ("glazed", "grid"):
        for box in ((x0, f, y0, y1), (w - f, x1, y0, y1), (f, w - f, y0, f), (f, w - f, h - f, y1)):
            bar(*box)
        g = 0.013                                                                  # the beads that hold the pane
        for box in ((f, f + g, f, h - f), (w - f - g, w - f, f, h - f), (f + g, w - f - g, f, f + g), (f + g, w - f - g, h - f - g, h - f)):
            bar(*box, deep=z - 0.009, r=0, back=0.007)
        if style == "grid":
            for i in range(1, 3):
                x = f + (w - 2 * f) * i / 3
                bar(x - 0.011, x + 0.011, f, h - f, deep=0.019, r=0, back=0.007)
            for i in range(1, 5):
                y = f + (h - 2 * f) * i / 5
                bar(f, w - f, y - 0.011, y + 0.011, deep=0.0185, r=0, back=0.007)
        else:
            k.box(x0, x1, 0.002, 0.012, -0.006, 0.006, "plastic_black", r=0)       # the brush along its foot
    elif style == "panel":
        stile, mid = 0.105, 0.085
        rows = ((0.2, 0.86), (1.03, h - 0.12))
        bar(x0, x1, y0, y1, deep=0.012, r=0)
        for box in ((x0, stile, y0, y1), (w - stile, x1, y0, y1), (stile, w - stile, y0, 0.2), (stile, w - stile, 0.86, 1.03), (stile, w - stile, h - 0.12, y1)):
            bar(*box, r=0.004, back=0.012)
        for c, d in rows:
            bar(w / 2 - mid / 2, w / 2 + mid / 2, c, d, r=0.004, back=0.012)
            for a, b in ((stile, w / 2 - mid / 2), (w / 2 + mid / 2, w - stile)):
                if not k.low:                                                      # a moulding round the panel, its field raised in the middle
                    for box in ((a, a + 0.014, c, d), (b - 0.014, b, c, d), (a + 0.014, b - 0.014, c, c + 0.014), (a + 0.014, b - 0.014, d - 0.014, d)):
                        bar(*box, deep=0.02, r=0, back=0.012)
                bar(a + 0.045, b - 0.045, c + 0.045, d - 0.045, deep=0.0195, r=0.006, back=0.012)
    else:
        bar(x0, x1, y0, y1, r=0.004)
        if style == "flush":
            for s in (-1, 1):
                with k.at(w / 2, 1.5, s * z, tilt=90 * s):                         # the round window and its ring
                    k.lathe([(0.178, 0.0), (0.178, 0.004), (0.165, 0.01), (0.15, 0.007), (0.145, 0.0015)], "steel", 28, hard=0.9)
                    k.lathe([(0, 0.0015), (0.147, 0.0015)][::-1], "plastic_white", 28, color="#aeb6b4")
                k.box(x0 + 0.02, x1 - 0.02, 0.02, 0.3, s * z, s * (z + 0.0015), "steel", r=0)
                k.box(w - 0.15, w - 0.05, 0.98, 1.28, s * z, s * (z + 0.002), "steel", r=0)
        else:
            for s in (-1, 1):
                k.box(x0 + 0.02, x1 - 0.02, 0.02, 0.24, s * z, s * (z + 0.0015), "steel_dark", r=0)
    # hinges, on the side it opens to and through its edge
    for y in (0.22, h / 2 + 0.1, h - 0.24):
        for s in ((-1, 1) if not k.low else ()):
            k.lathe([(0, -0.05), (0.0075, -0.05), (0.0075, 0.05), (0, 0.05)], metal, 6, 0.002, s * (z + 0.002), y, hard=0.6)
    if not t.get("handle", True):
        return
    out = t.get("out", 0)
    if style == "steel":                                                           # a push bar inside, a lever outside
        s = -out
        for x in (0.1, w - 0.1):
            k.box(x - 0.022, x + 0.022, 0.97, 1.05, s * z, s * (z + 0.055), "plastic_black", r=0.006)
        k.sweep([(0.1, 1.01, s * (z + 0.06)), (w - 0.1, 1.01, s * (z + 0.06))], (0.017, 0.011), "steel", "rect")
        lever(k, w - 0.07, 1.05, out * z, "steel")
    elif style == "glazed":
        lever(k, w - f / 2, 1.05, -out * z, "steel")                               # inside; out of doors a long bar
        x, s = w - f / 2, out
        k.sweep([(x, 0.78, s * (z + 0.05)), (x, 1.42, s * (z + 0.05))], 0.0135, "steel", sides=12)
        for y in (0.86, 1.34):
            k.sweep([(x, y, s * z), (x, y, s * (z + 0.05))], 0.0075, "steel", sides=8)
    else:
        for s in (-1, 1):
            lever(k, w - 0.055, 1.05, s * z, metal)


def extinguisher(k, t=None):
    """A fire extinguisher on its bracket on the wall (y 0: its foot)."""
    k.lathe([(0, 0), (0.06, 0), (0.075, 0.02), (0.075, 0.36), (0.05, 0.42), (0.02, 0.44), (0.02, 0.47), (0, 0.47)], "plastic_red", 16, 0, -0.085, hard=0.9)
    k.box(-0.012, 0.012, 0.47, 0.5, -0.12, -0.03, "plastic_black", r=0.003)
    k.sweep(curve([(0.02, 0.48, -0.085), (0.07, 0.46, -0.09), (0.09, 0.3, -0.1), (0.085, 0.1, -0.12)], 3), 0.009, "plastic_black", sides=6)
    k.box(-0.03, 0.03, 0.1, 0.38, -0.012, 0, "steel_dark", r=0.002)
    k.lathe([(0.0762, 0.12), (0.0762, 0.28)], "white_paint", 16, 0, -0.085, part=(0.55, 0.95))


def par(k, t):
    """A stage lamp under its bar (y 0: the bar), tipped to where it shines (`tilt` degrees down from level)."""
    m = "black_metal"
    k.sweep([(0, 0, 0), (0, -0.1, 0)], 0.008, m, sides=6)
    for s in (-1, 1):
        k.box(s * 0.085 - 0.004, s * 0.085 + 0.004, -0.24, -0.09, -0.015, 0.015, m, r=0)
    k.box(-0.085, 0.085, -0.1, -0.092, -0.015, 0.015, m, r=0)
    with k.at(0, -0.22, 0, tilt=-90 - t.get("tilt", 40)):
        k.lathe([(0, -0.13), (0.05, -0.13), (0.075, -0.08), (0.08, 0.12), (0.076, 0.12), (0.072, 0.02), (0, 0.02)], m, 18, hard=0.8)
        k.lathe([(0.071, 0.021), (0, 0.022)], "bulb", 16)
        k.lamp("par", 0, 0.14, 0, way=(0, 1, 0), **{q: t[q] for q in ("w", "colour") if q in t})


def mirror_ball(k, t):
    """A ball of small flat mirrors, hung by `up` metres of chain (y 0: its middle)."""
    r, rows = t.get("r", 0.2), 8 if k.low else 16
    for i in range(rows):
        a0, a1 = -math.pi / 2 + math.pi * i / rows, -math.pi / 2 + math.pi * (i + 1) / rows
        n = max(4, round(2 * rows * math.cos((a0 + a1) / 2)))
        for j in range(n):
            b0, b1 = 2 * math.pi * j / n, 2 * math.pi * (j + 1) / n
            P = [(r * math.cos(a) * math.cos(b), r * math.sin(a), r * math.cos(a) * math.sin(b)) for a, b in ((a0, b0), (a0, b1), (a1, b1), (a1, b0))]
            m = np.mean(P, axis=0)
            k.add(P, [m] * 4, [(0, 0), (0.02, 0), (0.02, 0.02), (0, 0.02)], [(0, 1, 2), (0, 2, 3)], "mirror")
    k.lathe([(0.03, r - 0.004), (0.03, r + 0.02), (0, r + 0.02)], "steel_dark", 10)
    k.sweep([(0, r, 0), (0, t["up"], 0)], 0.003, "steel_dark", sides=4, caps=False)


def sill_things(k, t):
    """On a window sill `long` wide (y 0 its top, its middle z 0): a few pots and lanterns."""
    rnd = np.random.default_rng(t.get("seed", 1))
    n = max(2, round(t["long"] / 0.42))
    for i in range(n):
        x = -t["long"] / 2 + t["long"] * (i + 0.5) / n + rnd.uniform(-0.05, 0.05)
        with k.at(x, 0, 0, turn=float(rnd.uniform(-20, 20))):
            if i % 2 == 0:
                k.lathe([(0, 0), (0.036, 0), (0.048, 0.075), (0.051, 0.075), (0.051, 0.085), (0.045, 0.085), (0.043, 0.07), (0, 0.07)], ("terracotta", "ceramic", "ceramic_dark")[(i // 2) % 3], 14)
                sprigs(k, 0.08, 4 if k.low else 9, float(rnd.uniform(0.13, 0.2)), "leaf" if i % 4 else "leaf_pale", int(rnd.integers(99)))
            else:                                       # a small lantern with a candle
                for sx in (-1, 1):
                    for sz in (-1, 1):
                        k.box(sx * 0.04 - 0.003, sx * 0.04 + 0.003, 0.008, 0.13, sz * 0.04 - 0.003, sz * 0.04 + 0.003, "black_metal", r=0)
                k.box(-0.046, 0.046, 0, 0.008, -0.046, 0.046, "black_metal", r=0.001)
                k.box(-0.048, 0.048, 0.13, 0.137, -0.048, 0.048, "black_metal", r=0.001)
                k.lathe([(0.03, 0.137), (0.012, 0.165), (0, 0.166)], "black_metal", 8)
                k.sweep(curve([(-0.022, 0.16, 0), (0, 0.2, 0), (0.022, 0.16, 0)], 3), 0.0025, "black_metal", sides=4)
                k.lathe([(0.022, 0.008), (0.022, 0.055), (0, 0.056)], "wax", 10)
                k.lathe([(0, 0.057), (0.004, 0.065), (0.005, 0.071), (0.002, 0.084), (0, 0.09)], "flame", 6, hard=2)
                k.lamp("candle", 0, 0.08, 0)


def hops(k, pts, seed=8):
    """Dried hops hung along a beam."""
    rnd = np.random.default_rng(seed)
    pts = np.asarray(pts, float)
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    for i in range(int(ln[-1] / (0.05 if k.low else 0.017))):
        s = ln[-1] * rnd.random()
        p = np.array([np.interp(s, ln, pts[:, c]) for c in range(3)]) + rnd.normal(0, 0.03, 3)
        a = rnd.uniform(0, 6.3)
        if i % 5 < 3:
            k.leaf(p, (math.cos(a), rnd.uniform(-0.7, 0.2), math.sin(a)), rnd.uniform(0.055, 0.09), "leaf_pale", 0.7, 0.5, ("#8b9455", "#a59d62", "#74854a")[i % 3])
        else:                                                                # the cones
            k.lathe([(0, 0), (0.012, 0.008), (0.015, 0.02), (0.011, 0.036), (0.004, 0.047), (0, 0.048)], "leaf_pale", 7, p[0], p[2], p[1] - 0.045, "#aab06c", hard=2)


def garland(k, pts, r=0.06, lights=True, seed=6):
    """Spruce green along a line, with warm lights and red berries (Christmas)."""
    rnd = np.random.default_rng(seed)
    pts = np.asarray(pts, float)
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    n = int(ln[-1] / (0.035 if k.low else 0.0125))
    for i in range(n):
        s = ln[-1] * i / n
        p, q = (np.array([np.interp(min(v, ln[-1]), ln, pts[:, c]) for c in range(3)]) for v in (s, s + 0.03))
        w = (q - p) / (np.linalg.norm(q - p) + 1e-9) * rnd.choice([-1.0, 1.0]) * 0.8 + rnd.normal(0, 0.62, 3)
        w /= np.linalg.norm(w)
        side = np.cross(w, rnd.normal(0, 1, 3))
        k.spray([p, p + w * r * rnd.uniform(1.0, 1.6)], 0.024 if k.low else 0.017, "needle", side / (np.linalg.norm(side) + 1e-9), ("#24452b", "#2f5736", "#1f3d28")[i % 3])
        if lights and i % (4 if k.low else 9) == 0:
            k.ball(0.006, "bulb", *(p + w * r * 0.7), 4, 3)
        if i % 23 == 5 and not k.low:
            k.ball(0.011, "bauble_red", *(p + w * r * 0.7), 7, 5)


DRAW = {
    "pendant": pendant, "spot": spot, "globe": globe, "light_panel": light_panel, "radiator": radiator, "cage_lamp": cage_lamp, "picture": pictures,
    "chalkboard": chalkboard, "door_mat": door_mat, "door_leaf": door_leaf, "extinguisher": extinguisher, "par": par, "mirror_ball": mirror_ball, "sill_things": sill_things,
    "glass_rack": glass_rack, "pot_plant": pot_plant,
    "chair": chair, "chair_white": chair_white, "stool": stool, "high_chair": high_chair, "armchair": armchair, "bench": bench,
    "table_small": table_small, "table_square": table_square, "table_long": table_long, "table_dining": table_dining, "high_table": high_table,
    "high_table_long": high_table_long, "table_round": table_round, "counter": counter, "back_bar": back_bar, "hearth": hearth,
    "floor_vase": floor_vase, "coat_stand": coat_stand, "football_table": football_table, "dartboard": dartboard, "screen": screen,
    "wall_lamp": wall_lamp, "sideboard": sideboard, "buffet": buffet, "stage": stage, "drums": drums, "speaker": speaker, "amp": amp,
    "guitar": guitar, "keyboard": keyboard, "microphone": microphone, "tree": tree, "coat_rack": coat_rack, "wc": wc, "basin": basin,
    "range": cooking_line, "work_table": work_table, "sink_line": sink_line, "fridges": fridges, "shelf_line": shelf_line,
}
