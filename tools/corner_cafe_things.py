"""The furniture and fittings of the café on the corner, a function a piece (DRAW: by the kinds of tools/corner_cafe_plan.py),
beside those it shares with the Sparrenhof (tools/sparrenhof_things.py).

An old brown village café: varnished oak, marble, brass, a stove, folk games. All our own design, from the sizes such things
have: no brand, no lettering, no numbers (a clock has strokes, a till blank keys), nobody's belongings. Each piece stands on
y 0 round its middle with its front to -z; one that stands or hangs against a wall has the wall at z 0 and reaches to -z.
The bar and the stair are drawn where they stand: x along the front, z into the house (the plan's u and d).
"""
import math

import numpy as np

import corner_cafe_plan as plan
import sparrenhof_things as S
from corner_cafe_joinery import (BALUSTER, COLUMN, FIELD, LEG, SUNK, arch, around, blade, bones, cloth, curtain, curve, finer, framed, hung, inlay, inset, knob, melted, plane, rings, rod, run,
                                 shade, skin, star, strip, turned)
from sparrenhof_kit import circle, round_rect

OAK, DEEP = "oak_brown", "oak_deep"


# ---------------------------------------------------------------- small parts
def cut_out(k, x, thick, outline, mat, r=0.003, color=None):
    """A board cut to `outline` ((z, y) points), standing across: its faces look to -x and +x, its middle at x."""
    with k.at(x + thick / 2, 0, 0, roll=90):
        k.slab([(y, z) for z, y in outline], 0, thick, mat, r=r, color=color)


def face_out(k, x, y, z):
    """Turned pieces on a wall: what is built upright in here comes out of the wall instead (its own z is up)."""
    return k.at(x, y, z, tilt=-90)


def dial(k, r, hour=10.15, face="enamel_white", strokes=12, rim="brass_worn"):
    """A clock's face, looking to -z: strokes for the hours, two hands."""
    with face_out(k, 0, 0, 0):
        k.lathe([(r * 1.16, 0), (r * 1.16, 0.012), (r * 1.09, 0.022), (r, 0.016), (r, 0.008)], rim, 32, hard=1)
        k.lathe([(r * 1.01, 0.006), (0, 0.006)], face, 32)
        for i in range(0, strokes, 3 if k.low else 1):
            a, big = i / strokes * 2 * math.pi, i % 3 == 0
            with k.at(r * 0.86 * math.sin(a), 0.0062, r * 0.86 * math.cos(a), turn=-math.degrees(a)):
                k.box(-0.004 - 0.003 * big, 0.004 + 0.003 * big, 0, 0.0012, -r * (0.1 + 0.04 * big), r * 0.07, "ebony", r=0)
        for turn, long, wide in ((hour / 12 * 360, 0.52, 0.05), (hour % 1 * 360, 0.8, 0.034)):
            with k.at(0, 0.0085 + 0.002 * (long > 0.6), 0, turn=-turn):
                k.add([(-wide * r, 0, -0.12 * r), (wide * r, 0, -0.12 * r), (wide * r * 1.3, 0, long * r * 0.6), (0, 0, long * r), (-wide * r * 1.3, 0, long * r * 0.6)], [(0, 1, 0)] * 5, [(0, 0)] * 5, [(0, 1, 2), (0, 2, 4), (2, 3, 4)], "ebony")
        k.lathe([(0.055 * r + 0.002, 0.008), (0.05 * r + 0.002, 0.013), (0, 0.014)], rim, 10)


def beer_mat(k, x, z, y, turn=0.0, color="#c9b894"):
    with k.at(x, y, z, turn=turn):
        k.slab(round_rect(0.092, 0.092, 0.012, 2), 0, 0.0016, "paper", r=0, color=color)
        if not k.low:
            k.slab([(x_, z_) for x_, z_ in circle(0.034, 14)], 0.0016, 0.0019, "paper", r=0, color="#9c3a2a" if color == "#c9b894" else "#3c5a48", under=False)


def glass_of(k, x, z, y, kind="amber", full=0.8):
    """A drink for a café where children come: apple juice in a stemmed glass, lemonade, a cup of coffee."""
    if k.low:
        return
    if kind == "amber":
        with k.into(k.group + ":glass"):
            k.lathe([(0, 0), (0.033, 0.001), (0.03, 0.004), (0.0065, 0.012), (0.006, 0.04), (0.02, 0.052), (0.035, 0.075), (0.039, 0.105), (0.036, 0.15), (0.034, 0.17)], "glass", 14, x, z, y, hard=2)
            k.lathe([(0, 0.052), (0.018, 0.053), (0.033, 0.076), (0.0365, 0.105), (0.036 - 0.002 * full, 0.08 + 0.075 * full), (0, 0.08 + 0.075 * full)], "glass_amber", 12, x, z, y, hard=2)
    else:
        S.tumbler(k, x, z, y, "glass", 0.033, 0.12)
        with k.into(k.group + ":glass"):
            k.lathe([(0, 0.012), (0.028, 0.012), (0.03, 0.02 + 0.08 * full), (0, 0.02 + 0.08 * full)], "glass_amber" if kind == "tea" else "glass", 10, x, z, y)


def coffee(k, x, z, y, turn=0.0):
    """Coffee in a thick white cup on its saucer, a spoon and a biscuit beside it."""
    with k.at(x, y, z, turn=turn):
        if k.low:
            k.lathe([(0.045, 0), (0.077, 0.014), (0, 0.006)], "porcelain", 14)
            k.lathe([(0.024, 0.008), (0.039, 0.034), (0.04, 0.062), (0, 0.056)], "porcelain", 14)
            k.lathe([(0.034, 0.0625), (0, 0.0625)], "ceramic_dark", 12, color="#2c170d")
            return
        k.lathe([(0, 0), (0.045, 0), (0.074, 0.011), (0.077, 0.014), (0.048, 0.006), (0, 0.005)], "porcelain", 20)
        k.lathe([(0.02, 0.006), (0.024, 0.012), (0.038, 0.034), (0.04, 0.062), (0.037, 0.062), (0.034, 0.05), (0, 0.05)], "porcelain", 18)
        k.lathe([(0.0345, 0.052), (0, 0.052)], "ceramic_dark", 14, color="#2c170d")
        k.sweep(curve([(0.037, 0.05, 0), (0.06, 0.05, 0), (0.06, 0.026, 0), (0.033, 0.022, 0)], 3), 0.0045, "porcelain", sides=6)
        k.sweep([(-0.056, 0.014, -0.045), (-0.05, 0.013, 0.03)], (0.001, 0.0035), "steel", "rect")
        with k.at(-0.05, 0.0135, 0.042):
            k.lathe([(0.011, 0), (0.009, 0.002), (0, 0.001)], "steel", 10)
        k.box(0.0, 0.038, 0.012, 0.018, -0.068, -0.05, "biscuit", r=0.002)


def cards(k, spots, y):
    """Playing cards lying about: (x, z, turn, face up, colour)."""
    if k.low:
        return
    for i, (x, z, turn, up, red) in enumerate(spots):
        with k.at(x, y + 0.0004 * (i + 1), z, turn=turn):
            k.slab(round_rect(0.058, 0.088, 0.005, 2), 0, 0.0004, "paper" if up else ("card_red" if i % 2 else "card_blue"), r=0, color="#eee9dc" if up else None, under=False)
            if up:
                for px, pz in ((0, 0), (-0.018, 0.03), (0.018, -0.03)) if i % 3 else ((0, 0.018), (0, -0.018)):
                    k.slab([(px + 0.0075 * math.sin(a), pz + 0.0095 * math.cos(a)) for a in np.arange(4) * math.pi / 2], 0.0004, 0.0006, "ivory_red" if red else "ebony", r=0, under=False)


def candle(k, x, z, y, h=0.1, r=0.0105, lit=True, mat="wax"):
    k.lathe([(r, y), (r, y + h), (r * 0.6, y + h + 0.001), (0, y + h - 0.002)], mat, 9, x, z)
    if lit:
        k.lathe([(0, y + h), (0.0045, y + h + 0.008), (0.0055, y + h + 0.014), (0.002, y + h + 0.028), (0, y + h + 0.034)], "flame", 6, x, z, hard=2)
        k.lamp("candle", x, y + h + 0.022, z)


# ---------------------------------------------------------------- the bar
def bar(k, t=None):
    """The bar, where it stands (the plan's BAR): a panelled front between turned columns, a top of polished oak round the
    corner, a brass rail for the feet; behind it the zinc worktop with its basin."""
    b = plan.BAR
    u0, u1, d0, d1, end, short, top = (b[n] for n in ("u0", "u1", "d0", "d1", "end", "short", "top"))
    under, work = top - 0.052, 0.86

    def front(x, z, turn, long, n, posts=True, up=under):
        h = long / 2
        with k.at(x, 0, z, turn):
            run(k, -h, h, [(0, 0), (0.018, 0), (0.018, 0.085), (0.012, 0.1), (0.004, 0.112), (0, 0.112)], DEEP)
            framed(k, -h, h, 0.1, up - 0.03, OAK, n=n, stile=0.11, foot=0.1, head=0.12, mid=None)
            run(k, -h, h, [(0, up - 0.115), (0.012, up - 0.11), (0.014, up - 0.095), (0.006, up - 0.085), (0.008, up - 0.06), (0.03, up - 0.035), (0.05, up - 0.012), (0.052, up), (0, up)], OAK)
            if posts:
                for i in range(n + 1):
                    p = -h + 0.055 + i * (long - 0.11) / n
                    k.box(p - 0.042, p + 0.042, 0.112, 0.2, -0.05, 0, OAK, r=0.005)
                    turned(k, p, -0.018, 0.2, up - 0.17, 0.03, OAK, COLUMN, 14)
                    k.box(p - 0.042, p + 0.042, up - 0.17, up - 0.112, -0.05, 0, OAK, r=0.005)
    front(u0, (d0 + d1) / 2, -90, d1 - d0, 5)
    front((u0 + end) / 2, d0, 0, end - u0, 2)
    front(end, (d0 + short) / 2, 90, short - d0, 1, False)
    front((u0 + 4.98) / 2, d1, 180, 4.98 - u0, 1, False)
    # The barman's side: the back of the raised top, a zinc worktop, cupboards under it.
    with k.at(4.98, 0, (short + d1) / 2, 90):
        h = (d1 - short) / 2
        plane(k, -h, h, work, under, 0, DEEP)
    k.box(4.975, u1 + 0.02, work - 0.03, work, short, d1, "zinc", r=0.006)
    with k.at(u1, 0, (short + d1) / 2, 90):
        framed(k, -h, h, 0.07, work - 0.03, OAK, n=5, stile=0.07, foot=0.06, head=0.06, section=SUNK)
        plane(k, -h, h, 0, 0.07, 0.03, "stage_black")
        for i in range(5):
            knob(k, -h + (i + 0.5 + (0.34 if i % 2 else -0.34)) * 2 * h / 5, 0.6, 0, 0.012, "brass_worn")
    plane_z = k.at((4.98 + u1) / 2, 0, d1, 180)
    with plane_z:
        plane(k, -(u1 - 4.98) / 2, (u1 - 4.98) / 2, 0, work - 0.03, 0, OAK, "y")
    with k.at((u1 + end) / 2, 0, short, 180):
        h = (end - u1) / 2
        framed(k, -h, h, 0.07, under, OAK, n=1, section=SUNK)
    # The top: one L with a round corner, its edge worn soft, and a groove of brass a hand from the edge.
    o = 0.09
    corner = [(u0 - o + 0.12 * (1 - math.sin(a)), d0 - o + 0.12 * (1 - math.cos(a))) for a in np.linspace(math.pi / 2, 0, 6)]
    k.slab([(u0 - o, d1 + 0.04), *corner, (end + 0.05, d0 - o), (end + 0.05, short + 0.03), (5.0, short + 0.03), (5.0, d1 + 0.04)], under, top, "oak_red", r=0.014)
    line = [(u0 - 0.035, top + 0.0003, d1), (u0 - 0.035, top + 0.0003, d0 + 0.05), *[(u0 + 0.045 - 0.08 * math.cos(a), top + 0.0003, d0 + 0.045 - 0.08 * math.sin(a)) for a in (0.4, 0.8, 1.2)], (u0 + 0.05, top + 0.0003, d0 - 0.035), (end, top + 0.0003, d0 - 0.035)]
    k.sweep(line, (0.0007, 0.004), "brass_worn", "rect")
    # The rail for the feet, held off the front by cast arms.
    rail = [(u0 - 0.17, 0.19, d1 - 0.06), (u0 - 0.17, 0.19, d0 + 0.02), *[(u0 - 0.01 - 0.16 * math.cos(a), 0.19, d0 - 0.01 - 0.16 * math.sin(a)) for a in (0.3, 0.8, 1.27)], (u0 + 0.03, 0.19, d0 - 0.17), (end - 0.06, 0.19, d0 - 0.17)]
    k.sweep(rail, 0.019, "brass_worn", sides=10)
    for x, z in (rail[0][::2], rail[-1][::2]):
        k.ball(0.028, "brass_worn", x, 0.19, z, 12, 7)
    for i in range(5):
        z = d0 + 0.42 + i * (d1 - d0 - 0.62) / 4
        k.sweep(curve([(u0, 0.15, z), (u0 - 0.06, 0.14, z), (u0 - 0.13, 0.155, z), (u0 - 0.17, 0.172, z)], 2), (0.012, 0.009), "blacklead", "rect", scale=np.linspace(1.4, 0.8, 7))
    for x in (u0 + 0.3, end - 0.3):
        k.sweep(curve([(x, 0.15, d0), (x, 0.14, d0 - 0.06), (x, 0.155, d0 - 0.13), (x, 0.172, d0 - 0.17)], 2), (0.012, 0.009), "blacklead", "rect", scale=np.linspace(1.4, 0.8, 7))
    # What stands on it.
    with k.at(u0 + 0.17, top, 5.28, -90):
        taps(k)
    with k.at(4.75, top, 6.32):                                  # clean glasses upside down on a cloth
        k.slab(round_rect(0.34, 0.5, 0.01, 2), 0, 0.004, "tea_cloth", r=0.002, under=False)
        for i in range(0 if k.low else 15):
            x, z = -0.11 + (i % 3) * 0.105 + 0.01 * math.sin(i * 7), -0.18 + (i // 3) * 0.092
            with k.into("things:glass"):
                k.lathe([(0.036, 0.004), (0.033, 0.12), (0.03, 0.125), (0, 0.124)], "glass", 12, x, z)
    for i, (z, turn) in enumerate(((3.84, 8), (4.55, -12), (4.66, 20), (6.86, 5))):
        beer_mat(k, 4.665, z, top, turn, ("#c9b894", "#b7c2a8")[i % 2])
    glass_of(k, 4.665, 3.84, top + 0.002, "amber", 0.7)
    glass_of(k, 4.668, 4.55, top + 0.002, "amber", 0.95)
    for i in range(1 if k.low else 9):                             # a pile of mats
        beer_mat(k, 4.86 + 0.002 * math.sin(i * 5), 4.12 + 0.002 * math.cos(i * 3), top + i * 0.0018, 4 * math.sin(i * 2.3))
    with k.at(4.83, top, 3.38):                                    # the bell to call with
        k.lathe([(0.045, 0), (0.046, 0.008), (0.036, 0.012)], "ebony", 18)
        k.lathe([(0.042, 0.016), (0.041, 0.028), (0.031, 0.045), (0.012, 0.055), (0.006, 0.057), (0.006, 0.066), (0.008, 0.069), (0, 0.071)], "brass_bright", 20, hard=1)
    with k.at(5.42, top, 3.36):                                    # biscuits under glass
        k.lathe([(0.085, 0), (0.09, 0.004), (0.09, 0.012), (0, 0.012)], "oak_red", 22)
        for i in range(4 if k.low else 13):
            a, r = i * 2.4, 0.048 * (i % 3 != 0)
            with k.at(r * math.cos(a), 0.012 + 0.0125 * (i // 3), r * math.sin(a), turn=i * 47):
                k.box(-0.026, 0.026, 0, 0.011, -0.017, 0.017, "biscuit", r=0.003)
        with k.into("things:glass"):
            k.lathe([(0.08, 0.012), (0.08, 0.1), (0.066, 0.135), (0.03, 0.155), (0, 0.158)], "glass", 20, hard=1)
        k.lathe([(0.008, 0.157), (0.006, 0.166), (0.013, 0.178), (0, 0.19)], "brass_worn", 10)
    with k.at(5.56, top, 3.22):
        k.lathe([(0, 0), (0.03, 0), (0.042, 0.03), (0.04, 0.07), (0.022, 0.1), (0.02, 0.125), (0.026, 0.135), (0.02, 0.13), (0, 0.1)], "stoneware_blue", 16, hard=1)
        S.sprigs(k, 0.12, 5 if k.low else 11, 0.2, "leaf", 8)
    # On the worktop: the basin with its brush, a crate of returned bottles below stays out of sight.
    k.box(4.995, 5.19, work + 0.0005, work + 0.002, 5.0, 5.42, "steel_dark", r=0)
    for x0, x1, z0, z1 in ((4.99, 5.2, 4.99, 5.005), (4.99, 5.2, 5.415, 5.43), (4.99, 5.005, 5.0, 5.42), (5.185, 5.2, 5.0, 5.42)):
        k.box(x0, x1, work, work + 0.008, z0, z1, "zinc", r=0.002)
    k.sweep(curve([(5.01, work, 5.21), (5.01, work + 0.15, 5.21), (5.06, work + 0.18, 5.21), (5.1, work + 0.13, 5.21)], 3), 0.008, "brass_worn", sides=8)
    k.lathe([(0.018, 0), (0.026, 0.03), (0.026, 0.09), (0.02, 0.12), (0, 0.12)], "straw", 12, 5.09, 5.33, work)
    for i in range(0 if k.low else 8):
        S.bottle(k, 5.09 + 0.03 * math.sin(i * 9), 6.0 + i * 0.105, work, 0.24 + 0.03 * ((i * 7) % 3), ("#3a2112", "#1f3b22", "#5b3416")[i % 3], 0.34, 0.034, "#cfc3a4")
    k.lathe([(0, 0), (0.09, 0), (0.12, 0.02), (0.12, 0.2), (0.115, 0.2), (0.11, 0.03), (0, 0.02)], "enamel_white", 18, 5.09, 4.2, work)
    with k.at(5.085, work, 4.62):
        k.cushion(-0.07, 0.07, 0, 0.035, -0.11, 0.11, "tea_cloth", r=0.015, mid=2, color="#b9c0b8")


def taps(k):
    """The tap column, its front to -z: a stout pillar of white porcelain with a blue band and brass, three taps, a slotted
    tray under them. No name on the handles."""
    k.slab(round_rect(0.44, 0.22, 0.05, 4, 0, -0.045), 0, 0.016, "brass_worn", r=0.004)
    k.slab(round_rect(0.4, 0.18, 0.04, 3, 0, -0.05), 0.016, 0.0175, "steel_dark", r=0, under=False)
    for i in range(0 if k.low else 12):
        k.box(-0.176 + i * 0.032, -0.166 + i * 0.032, 0.0175, 0.021, -0.13, 0.03, "nickel", r=0)
    k.lathe([(0.078, 0.016), (0.078, 0.03), (0.062, 0.044), (0.06, 0.05)], "brass_worn", 24, 0, 0.05, hard=1)
    k.lathe([(0.059, 0.05), (0.05, 0.08), (0.046, 0.18), (0.05, 0.28), (0.068, 0.33), (0.072, 0.35)], "porcelain", 26, 0, 0.05, hard=2)
    for y, r, c in ((0.13, 0.0482, "enamel_blue_deep"), (0.145, 0.0476, "brass_bright"), (0.225, 0.0476, "enamel_blue_deep")):
        k.lathe([(r, y - 0.005), (r + 0.0007, y), (r, y + 0.005)], c, 24, 0, 0.05)
    k.lathe([(0.074, 0.35), (0.082, 0.36), (0.082, 0.42), (0.074, 0.432), (0.05, 0.445), (0.02, 0.45), (0.012, 0.47), (0.021, 0.49), (0.012, 0.508), (0, 0.51)], "brass_worn", 26, 0, 0.05, hard=0.9)
    for a in (-52, 0, 52):
        with k.at(0, 0.392, 0.05, turn=a):
            with face_out(k, 0, 0, -0.078):
                k.lathe([(0.024, 0), (0.024, 0.008), (0.014, 0.014), (0.013, 0.05), (0.018, 0.056), (0.018, 0.078), (0, 0.08)], "nickel", 14, hard=0.9)
            k.sweep(curve([(0, 0.0, -0.145), (0, -0.03, -0.162), (0, -0.09, -0.163)], 3), 0.0085, "nickel", sides=8, scale=[1.1, 1, 1, 0.9, 0.9, 0.95, 1.0])
            k.sweep([(0, 0.012, -0.143), (0, 0.04, -0.146), (0, 0.05, -0.147), (0, 0.13, -0.158)], 0.011, "ebony", sides=9, scale=[0.5, 0.55, 1.0, 1.25])


def till(k):
    """An old brass till, its front to -z: rows of blank keys, a drawer, a crank."""
    m = "brass_worn"
    k.box(-0.22, 0.22, 0, 0.018, -0.2, 0.17, "oak_red", r=0.005)
    run(k, -0.2, 0.2, [(-0.15, 0.018), (0.185, 0.018), (0.185, 0.108), (0.17, 0.115), (0.17, 0.135), (0.075, 0.275), (0.045, 0.29), (0.035, 0.31), (0.035, 0.405), (0.01, 0.43), (-0.1, 0.43), (-0.14, 0.4), (-0.15, 0.018)], m, hard=0.5)
    inset(k, -0.185, 0.185, 0.026, 0.1, m, z=-0.1855, section=((0, 0), (0.006, 0.004), (0.012, 0.004), (0.018, -0.0005), (0.02, -0.0005)))
    knob(k, 0, 0.063, -0.185, 0.011, "brass_bright")
    way = np.array([0.0, 0.095, -0.14]) / math.hypot(0.095, 0.14)          # out of the slope the keys stand on
    for r in range(0 if k.low else 4):
        for c in range(8):
            f = 0.14 + r * 0.23
            p = np.array([-0.154 + c * 0.044, 0.135 + 0.14 * f, -0.17 + 0.095 * f])
            k.sweep([p, p + way * 0.02], 0.003, "nickel", sides=5, caps=False)
            k.sweep([p + way * 0.02, p + way * 0.0255], 0.0125, ("ivory", "ivory", "ivory_red", "ebony")[(c == 7) * (1 + r % 2) + (c == 0) * 3 if c in (0, 7) else 0], sides=10)
    k.box(-0.17, 0.17, 0.325, 0.392, -0.0365, -0.034, "ebony", r=0)
    for x in (-0.09, -0.03, 0.03, 0.09):
        k.box(x - 0.022, x + 0.022, 0.335, 0.38, -0.038, -0.0365, "ivory", r=0)
    around(k, -0.17, 0.17, 0.325, 0.392, ((0, 0), (0.004, 0.007), (0.012, 0.007), (0.017, 0)), "brass_bright", z=-0.034)
    for i, x in enumerate(np.linspace(-0.16, 0.16, 7)):                # a crest along the top
        k.lathe([(0.013, 0.43), (0.007, 0.44), (0.013 + 0.004 * (i == 3), 0.455), (0, 0.47 + 0.015 * (i == 3))], "brass_bright", 8, x, 0.045)
    k.sweep(curve([(0.2, 0.2, 0.02), (0.235, 0.2, 0.02), (0.24, 0.25, -0.02), (0.24, 0.29, -0.06)], 2), 0.007, "nickel", sides=6)
    k.sweep([(0.235, 0.29, -0.06), (0.29, 0.29, -0.06)], 0.012, "ebony", sides=8)


def arched_mirror(k, cx, half, y0, spring, rise, y1, z, edge=0.045):
    """A mirror under an arch in a wooden face at z: the wood round it up to y1, a half-round moulding along its edge."""
    n = 8 if k.low else 20
    rx = half - edge
    over = arch(cx, spring, rx, rise, n + 1)
    for (xa, ya), (xb, yb) in zip(over, over[1:]):                       # the wood over the arch
        k.add([(xa, ya, z), (xb, yb, z), (xb, y1, z), (xa, y1, z)], [(0, 0, -1)] * 4, [(ya, xa), (yb, xb), (y1, xb), (y1, xa)], [(0, 1, 2), (0, 2, 3)], OAK)
    for a, b in ((cx - half, cx - rx), (cx + rx, cx + half)):
        plane(k, a, b, y0, y1, z, OAK, "y")
    path = [(cx + rx, y0, z), *[(x, y, z) for x, y in over], (cx - rx, y0, z)]
    k.sweep(path, 0.011, "brass_worn", sides=6, caps=False)
    ring = [(cx + rx, y0), *over, (cx - rx, y0)]
    zz = z + 0.006
    k.add([(cx, spring, zz), *[(x, y, zz) for x, y in ring]], [(0, 0, -1)] * (len(ring) + 1), [(cx, spring), *ring], [(0, i, i + 1) for i in range(1, len(ring))] + [(0, len(ring), 1)], "mirror_old")


# What stands on the shelves: shapes as (share of the height, share of the radius) from the foot up, and how high and wide.
BOTTLES = {
    "wine": (((0, 0.94), (0.02, 1), (0.6, 1), (0.7, 0.8), (0.77, 0.42), (0.94, 0.36), (0.945, 0.43), (1, 0.42)), 0.285, 0.037),
    "tall": (((0, 0.9), (0.02, 1), (0.42, 1), (0.6, 0.78), (0.78, 0.44), (0.94, 0.36), (0.945, 0.44), (1, 0.43)), 0.305, 0.034),
    "round": (((0, 0.8), (0.03, 1), (0.2, 1.2), (0.36, 1.18), (0.48, 0.86), (0.58, 0.46), (0.84, 0.38), (0.85, 0.52), (0.98, 0.52), (1, 0.4)), 0.225, 0.043),
    "square": (((0, 0.96), (0.02, 1), (0.66, 1), (0.74, 0.86), (0.78, 0.42), (0.86, 0.4), (0.865, 0.56), (0.99, 0.56), (1, 0.44)), 0.215, 0.044),
    "crock": (((0, 0.96), (0.02, 1), (0.74, 1), (0.83, 0.86), (0.89, 0.44), (0.91, 0.4), (0.93, 0.5), (0.97, 0.5), (1, 0.38)), 0.265, 0.039),
}
GLASS = (("#1f3b22", "#d9cfb4"), ("#4a2410", "#c9a24a"), ("#4e2a10", "#ece4d0"), ("#26343a", "#8f2a24"), ("#5c6d2c", "#e6e0cf"), ("#122018", "#c6b27c"), ("#5a3512", "#2b3a4a"), ("#2f4a4f", "#e8e4da"))


def bottles(k, x0, x1, y, z, seed):
    """A row of bottles, two to four of a kind together as a barman keeps them, stoneware crocks of gin among them. Their
    labels are plain bands."""
    rnd, x, last = np.random.default_rng(seed), x0 + 0.045, ""
    while x < x1 - 0.04:
        kind = str(rnd.choice([q for q in ("wine", "tall", "round", "square", "crock", "crock") if q != last]))
        shape, h, r = BOTTLES[kind]
        (glass, band), many = GLASS[int(rnd.integers(len(GLASS)))], int(rnd.integers(2, 5))
        last, h = kind, h * float(rnd.uniform(0.94, 1.06))
        wide = r * max(q for _, q in shape)
        for _ in range(many):
            if x + wide > x1 - 0.005:
                break
            zz, sides = z + float(rnd.uniform(-0.012, 0.012)), 14
            pr = [(r * q, h * p) for p, q in (shape[1:-3:2] + shape[-1:] if k.low else shape)]
            stone = kind == "crock"
            k.lathe([(0, 0), *pr, (0, h)] if not k.low else [*pr, (0, h)], "stoneware" if stone else "bottle", sides, x, zz, y, None if stone else glass, hard=0.9)
            if stone:
                if not k.low:                                          # its ear, turned any way
                    a = float(rnd.uniform(-0.9, 0.9)) - math.pi / 2
                    at = lambda out, up: (x + r * out * math.cos(a), y + h * up, zz + r * out * math.sin(a))
                    k.sweep(curve([at(0.5, 0.9), at(1.05, 0.9), at(1.3, 0.8), at(0.98, 0.68)], 2), 0.0045, "stoneware", sides=6)
                    k.lathe([(r * 1.012, h * 0.3), (r * 1.012, h * 0.5)], "paper", sides, x, zz, y, "#e3d6b4")
            else:
                lo, hi = (0.2, 0.34) if kind == "round" else (0.16, 0.42)
                k.lathe([(r * (1.215 if kind == "round" else 1.014), h * lo), (r * (1.2 if kind == "round" else 1.014), h * hi)], "white_paint", sides, x, zz, y, band)
                if not k.low:
                    k.lathe([(r * 0.47, h * 0.88), (r * 0.47, h * 1.003), (0, h * 1.004)] if kind in ("wine", "tall") else [(r * 0.58, h * 0.865), (r * 0.58, h * 0.995), (r * 0.45, h * 1.004), (0, h * 1.004)], "bauble_gold" if kind != "square" else "ebony", 9, x, zz, y, band if kind != "square" else None)
            x += 2 * wide + float(rnd.uniform(0.006, 0.014))
        x += float(rnd.uniform(0.006, 0.02))


def back_bar(k, t=None):
    """Behind the bar: cupboards under a marble top, over it three mirrors under arches between turned columns, shelves of
    bottles before the outer two, the till before the middle one; a cornice, and a clock in its crest."""
    w, D = 1.675, 0.42
    k.box(-w + 0.02, w - 0.02, 0, 0.09, -D + 0.05, 0, "stage_black", r=0)
    framed(k, -w, w, 0.09, 0.7, OAK, n=6, stile=0.07, foot=0.06, head=0.05, z=-D)
    framed(k, -w, w, 0.7, 0.9, OAK, n=6, stile=0.07, foot=0.022, head=0.035, z=-D, section=SUNK)
    for i in range(6):
        x = -w + 0.035 + (i + 0.5) * (2 * w - 0.07) / 6
        knob(k, x, 0.79, -D + 0.012, 0.013, "brass_worn")
        knob(k, x + (0.17 if i % 2 == 0 else -0.17), 0.42, -D + 0.004, 0.012, "brass_worn")
    for s in (-1, 1):
        with k.at(s * w, 0, -D / 2, turn=s * 90):
            framed(k, -D / 2, D / 2, 0.09, 0.9, OAK, n=1, stile=0.07)
    k.box(-w - 0.025, w + 0.025, 0.9, 0.938, -D - 0.025, 0, "marble_top", r=0.006)
    y0, y1, z = 0.938, 2.14, -0.05
    for cx in (-1.085, 0.0, 1.085):
        arched_mirror(k, cx, 0.51, y0, 1.74, 0.3, y1, z)
    for x in (-1.62, -0.545, 0.545, 1.62):
        k.box(x - 0.055, x + 0.055, y0, y0 + 0.1, -0.23, 0, OAK, r=0.005)
        turned(k, x, -0.17, y0 + 0.1, y1 - 0.06, 0.036, OAK, COLUMN, 18)
        k.box(x - 0.055, x + 0.055, y1 - 0.06, y1, -0.23, 0, OAK, r=0.005)
        plane(k, x - 0.055, x + 0.055, y0 + 0.1, y1 - 0.06, z, OAK, "y")
    for s in (-1, 1):
        k.box(s * w - 0.012, s * w + 0.012, y0, y1, -0.06, 0, OAK, r=0.003)
    # the beam over them, its cornice and little blocks, the crest with the clock
    run(k, -w, w, [(0, y1), (0.235, y1), (0.235, y1 + 0.03), (0.225, y1 + 0.035), (0.225, y1 + 0.115), (0.235, y1 + 0.12), (0.24, y1 + 0.16), (0.27, y1 + 0.2), (0.3, y1 + 0.215), (0.3, y1 + 0.245), (0, y1 + 0.25)], OAK)
    for i in range(0 if k.low else 48):
        x = -w + 0.045 + i * (2 * w - 0.09) / 47
        k.box(x - 0.014, x + 0.014, y1 + 0.122, y1 + 0.15, -0.262, -0.235, OAK, r=0.002)
    for cx in (-1.085, 0.0, 1.085):
        inset(k, cx - 0.42, cx + 0.42, y1 + 0.045, y1 + 0.105, OAK, z=-0.2252, section=SUNK)
    top = y1 + 0.248
    crest = [(x, top + y) for x, y in ((-0.62, 0.0), (0.62, 0.0), (0.6, 0.05), (0.44, 0.07), (0.33, 0.16), *[(0.24 * math.cos(a), 0.14 + 0.16 * math.sin(a)) for a in np.linspace(0.45, math.pi - 0.45, 9)], (-0.33, 0.16), (-0.44, 0.07), (-0.6, 0.05))]
    with k.at(0, 0, -0.12, tilt=-90):                                 # (x, z) of the slab become x and up
        k.slab(crest, 0, 0.045, OAK, r=0.008)
    with k.at(0, top + 0.152, -0.165):
        dial(k, 0.1)
    for s in (-1, 1):
        k.lathe([(0.035, 0), (0.035, 0.02), (0.018, 0.03), (0.034, 0.06), (0.03, 0.085), (0.008, 0.105), (0.014, 0.118), (0, 0.13)], OAK, 14, s * 1.6, -0.2, top, hard=1)
    # shelves of bottles before the outer mirrors; glasses and more bottles on the marble
    for cx, seed in ((-1.085, 3), (1.085, 9)):
        for j, y in enumerate((1.27, 1.58)):
            k.box(cx - 0.485, cx + 0.485, y, y + 0.018, -0.185, z - 0.004, "oak_red", r=0.004)
            k.sweep([(cx - 0.48, y + 0.055, -0.18), (cx + 0.48, y + 0.055, -0.18)], 0.0035, "brass_worn", sides=5, caps=False)
            bottles(k, cx - 0.47, cx + 0.47, y + 0.018, -0.12, seed + j)
        bottles(k, cx - 0.4, cx + 0.4, y0, -0.13, seed + 5)
        for i in range(0 if k.low else 10):
            S.wine_glass(k, cx - 0.42 + (i % 5) * 0.09, -0.3 - 0.085 * (i // 5), y0, 0.9)
    with k.at(0, y0, -0.21):
        till(k)
    for s in (-1, 1):                                                # two small lamps on the inner columns
        with k.at(s * 0.545, 1.86, -0.21):
            k.sweep(curve([(0, 0, 0.01), (0, 0.05, -0.05), (s * 0.02, 0.09, -0.11), (s * 0.05, 0.05, -0.15)], 3), 0.0055, "brass_worn", sides=7)
            with k.at(s * 0.05, 0.05, -0.15):
                k.lathe([(0.07, -0.075), (0.062, -0.045), (0.03, -0.012), (0.014, 0.0)], "opal_amber", 18, hard=2)
                k.lathe([(0.016, 0.0), (0.014, 0.018), (0, 0.022)], "brass_worn", 12)
                k.lamp("shade", 0, -0.06, 0, w=0.8)
    with k.at(-0.36, y0, -0.28):                                     # a coffee mill, a pot of cloves
        k.box(-0.055, 0.055, 0, 0.115, -0.055, 0.055, "oak_red", r=0.004)
        knob(k, 0, 0.045, -0.055, 0.008, "brass_worn")
        k.lathe([(0.052, 0.115), (0.05, 0.13), (0.03, 0.165), (0.008, 0.175), (0.006, 0.2), (0, 0.2)], "brass_worn", 18, hard=1)
        k.sweep(curve([(0, 0.196, 0), (0.05, 0.2, 0.0), (0.1, 0.2, 0.02)], 2), 0.0045, "blacklead", sides=6)
        k.lathe([(0.008, 0.2), (0.012, 0.225), (0, 0.235)], "ebony", 8, 0.1, 0.02)
    for i, x in enumerate((0.33, 0.42)):
        k.lathe([(0, 0), (0.04, 0), (0.044, 0.02), (0.044, 0.1 + 0.03 * i), (0.036, 0.12 + 0.03 * i), (0, 0.12 + 0.03 * i)], "stoneware", 14, x, -0.26, y0, hard=0.9)


def bar_stool(k, t=None):
    """A bar stool: turned legs, a ring for the feet, a round leather seat with brass nails."""
    h = 0.77
    prof = [0.7, 0.95, 0.75, 1.0, 1.15, 0.8, 1.05, 1.1]
    for q in range(4):
        a = q * math.pi / 2 + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        f = np.array([0, 0.05, 0.1, 0.3, 0.55, 0.62, 0.66, 1.0])
        some = slice(None, None, 3 if k.low else 1)
        k.sweep([(c * (0.235 - 0.105 * v), h * v, s * (0.235 - 0.105 * v)) for v in [*f[some], *([1.0] if k.low else [])]], 0.0175, "beech_dark", sides=9, scale=[*prof[some], *([1.1] if k.low else [])])
    for y, r, half in ((0.27, 0.2, 0.0105), (0.55, 0.164, 0.009)):
        k.sweep([(x, y, z) for x, z in circle(r, 10 if k.low else 24)], half, "brass_worn" if y < 0.3 else "beech_dark", sides=7, closed=True)
    k.lathe([(0, h - 0.02), (0.16, h - 0.02), (0.172, h - 0.005), (0.172, h + 0.018)], "beech_dark", 24)
    k.lathe([(0.17, h + 0.016), (0.176, h + 0.026), (0.174, h + 0.044), (0.15, h + 0.06), (0.08, h + 0.066), (0, h + 0.067)], "leather_red", 26, hard=2)
    for i in range(0 if k.low else 22):
        a = i / 22 * 2 * math.pi
        k.ball(0.0045, "brass_bright", 0.1755 * math.cos(a), h + 0.02, 0.1755 * math.sin(a), 6, 4)


# ---------------------------------------------------------------- seats and tables
def wall_bench(k, t):
    """A bench along a wall, `long` metres: turned legs, a plank seat, red leather pads held by brass nails, a padded back under
    a rail (`back`). `plain`: only planks, for the billiard room."""
    w = t["long"] / 2
    if t.get("plain"):
        k.box(-w, w, 0.415, 0.455, -0.4, -0.03, "oak_red", r=0.008)
        k.box(-w, w, 0.72, 0.87, -0.055, -0.03, "oak_red", r=0.006)
        for x in (-w + 0.16, w - 0.16):
            cut_out(k, x, 0.035, [(-0.37, 0), (-0.29, 0), (-0.22, 0.09), (-0.15, 0), (-0.05, 0), (-0.04, 0.415), (-0.38, 0.415)], "oak_red", r=0.004)
            k.box(x - 0.03, x + 0.03, 0.3, 0.9, -0.03, 0, "oak_red", r=0.004)
        k.box(-w + 0.17, w - 0.17, 0.2, 0.27, -0.23, -0.2, "oak_red", r=0.004)
        return
    back = t.get("back", True)
    run(k, -w, w, [(0.02, 0.392), (0.445, 0.392), (0.462, 0.4), (0.466, 0.412), (0.458, 0.424), (0.44, 0.428), (0.02, 0.428)], OAK)
    run(k, -w + 0.03, w - 0.03, [(0.39, 0.312), (0.412, 0.312), (0.418, 0.322), (0.412, 0.335), (0.418, 0.375), (0.418, 0.392), (0.39, 0.392)], OAK)
    n = max(2, round(2 * w / 0.92) + 1)
    for i in range(n):
        x = -w + 0.06 + i * (2 * w - 0.12) / (n - 1)
        turned(k, x, -0.395, 0, 0.392, 0.031, OAK, LEG, 14)
        k.box(x - 0.018, x + 0.018, 0.33, 0.392, -0.395, -0.03, OAK, r=0.003)
    pads = max(1, round(2 * w / 0.8))
    for i in range(pads):
        a, b = -w + 0.012 + i * (2 * w - 0.024) / pads, -w + 0.012 + (i + 1) * (2 * w - 0.024) / pads
        k.cushion(a + 0.003, b - 0.003, 0.426, 0.474, -0.455, -0.075 if back else -0.035, "leather_red", r=0.022, mid=3, puff=0.012)
        for j in range(0 if k.low else int((b - a) / 0.055)):
            k.ball(0.0045, "brass_bright", a + 0.03 + j * (b - a - 0.06) / (int((b - a) / 0.055) - 1), 0.434, -0.4565, 6, 4)
    if back:
        for i in range(pads):
            a, b = -w + 0.012 + i * (2 * w - 0.024) / pads, -w + 0.012 + (i + 1) * (2 * w - 0.024) / pads
            rolls = 7

            def pad(u, v, a=a, b=b):
                x = a + 0.004 + (b - a - 0.008) * u
                bulge = abs(math.sin(math.pi * u * rolls)) ** 0.5 * math.sin(math.pi * min(1.0, max(0.0, v))) ** 0.45
                return x, 0.478 + 0.2 * v, -0.062 + 0.012 * v - 0.03 * bulge
            k.sheet(pad, rolls * (2 if k.low else 6), 4 if k.low else 7, "leather_red", out=(0, 0.58, 4))
        run(k, -w, w, [(0.0, 0.676), (0.07, 0.676), (0.078, 0.684), (0.078, 0.694), (0.07, 0.702), (0.045, 0.708), (0.0, 0.71)], OAK)
    for s in (-1, 1):                                                   # its ends, sawn to a scroll
        ring = [(-0.02, 0.3), (-0.43, 0.3), (-0.45, 0.42), (-0.45, 0.52), *[(-0.41 + 0.045 * math.cos(q), 0.56 + 0.045 * math.sin(q)) for q in np.linspace(math.pi, 0.2, 6)], (-0.33, 0.53), (-0.2, 0.55), (-0.11, 0.62), (-0.08, 0.71), (-0.02, 0.71)]
        cut_out(k, s * (w - 0.014), 0.028, ring if back else [(-0.02, 0.3), (-0.43, 0.3), (-0.45, 0.42), (-0.45, 0.46), (-0.02, 0.46)], OAK, r=0.005)


def marble_table(k, t):
    """A thin polished marble top on two cast-iron ends."""
    w, d = t["long"], t["wide"]
    k.slab(round_rect(w, d, 0.045, 5), 0.732, 0.75, "marble_top", r=0.0045)
    k.slab(round_rect(w - 0.1, d - 0.1, 0.03, 2), 0.708, 0.732, DEEP, r=0)
    m, e = "blacklead", w / 2 - 0.17
    for s in (-1, 1):
        x = s * e
        for q in (-1, 1):
            k.sweep(curve([(x, 0.0, q * 0.225), (x, 0.028, q * 0.2), (x, 0.06, q * 0.13), (x, 0.17, q * 0.055), (x, 0.3, -q * 0.045), (x, 0.44, -q * 0.05), (x, 0.58, q * 0.03), (x, 0.7, q * 0.17)], 1 if k.low else 3),
                    (0.0125, 0.0105), m, "rect", up=(1, 0, 0))
            if not k.low:
                k.lathe([(0.0, 0), (0.021, 0), (0.021, 0.008), (0, 0.012)], m, 9, x, q * 0.222)
        k.box(x - 0.018, x + 0.018, 0.694, 0.71, -0.2, 0.2, m, r=0.003)
        if not k.low:
            k.sweep([(x, 0.37 + 0.046 * math.cos(a), 0.046 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)[:-1]], (0.008, 0.006), m, "rect", up=(1, 0, 0), closed=True)
            k.ball(0.017, m, x, 0.51, 0.0, 9, 6)
    k.sweep([(-e, 0.2, 0), (e, 0.2, 0)], 0.0095, m, sides=8)
    if not k.low:
        k.ball(0.02, m, 0, 0.2, 0, 10, 6)


def round_table(k, t=None):
    """A round oak table on a turned foot with three claws."""
    k.lathe([(0, 0.716), (0.33, 0.716), (0.352, 0.722), (0.36, 0.733), (0.356, 0.745), (0.345, 0.75), (0, 0.75)], "oak_red", 36, hard=0.6)
    k.lathe([(0.17, 0.69), (0.17, 0.716), (0, 0.716)], OAK, 18)
    turned(k, 0, 0, 0.14, 0.7, 0.055, OAK, ((0.7, 0), (1.0, 0.02), (1.05, 0.1), (0.7, 0.16), (0.55, 0.2), (0.8, 0.26), (0.55, 0.3), (0.62, 0.36), (0.95, 0.62), (0.75, 0.78), (0.5, 0.86), (0.8, 0.9), (0.62, 0.94), (1.2, 1.0)), 18)
    for q in range(3):
        with k.at(turn=q * 120 + 30):
            k.sweep(curve([(0, 0.2, -0.02), (0, 0.205, -0.1), (0, 0.13, -0.19), (0, 0.045, -0.25), (0, 0.022, -0.31)], 3), (0.026, 0.019), OAK, "rect", scale=np.linspace(1.15, 0.62, 13), worn=0.007)


def bentwood_chair(k, t=None):
    """The café chair: beech bent in steam, a round pressed seat, a hoop within a hoop for its back. `cushion`: a flat red one."""
    w, n = "beech_dark", 4
    h = 0.462
    half = [(-0.178, 0.0, 0.238), (-0.166, 0.13, 0.205), (-0.155, 0.3, 0.176), (-0.158, h, 0.158), (-0.182, 0.62, 0.184), (-0.186, 0.74, 0.213), (-0.155, 0.845, 0.243), (-0.085, 0.897, 0.258), (0, 0.91, 0.262)]
    inner = [(-0.082, h - 0.01, 0.172), (-0.1, 0.56, 0.186), (-0.108, 0.665, 0.206), (-0.085, 0.76, 0.228), (-0.045, 0.802, 0.238), (0, 0.813, 0.241)]
    if k.low:                                                            # the same shape with few sides
        k.lathe([(0.18, h - 0.028), (0.206, h - 0.018), (0.2, h + 0.003), (0, h - 0.004)], w, 20, hard=1)
        k.lathe([(0.176, h + 0.0035), (0, h - 0.001)], "seat_ply", 16)
        for s in (-1, 1):
            k.sweep([(s * 0.142, h - 0.02, -0.128), (s * 0.178, 0.0, -0.188)], 0.0155, w, sides=8, scale=[1.1, 0.75], caps=False)
        some = [half[i] for i in (0, 3, 5, 6, 8)]
        k.sweep(some + [(-x, y, z) for x, y, z in some[-2::-1]], 0.0158, w, sides=8, up=(0, 0, 1), caps=False)
        some = [inner[i] for i in (0, 2, 3, 5)]
        k.sweep(some + [(-x, y, z) for x, y, z in some[-2::-1]], 0.0118, w, sides=6, up=(0, 0, 1), caps=False)
        k.sweep([(x, 0.205, z) for x, z in circle(0.208, 8, 0, 0.018, 0.214)], 0.0092, w, sides=6, closed=True)
        if (t or {}).get("cushion"):
            k.lathe([(0.17, h + 0.002), (0.182, h + 0.022), (0.06, h + 0.042), (0, h + 0.038)], "wool_red", 18, hard=2)
        return
    k.lathe([(0.165, h - 0.028), (0.196, h - 0.028), (0.205, h - 0.02), (0.207, h - 0.006), (0.2, h + 0.003), (0.182, h + 0.004), (0.176, h - 0.001)], w, 28, hard=1)
    k.lathe([(0.0, h - 0.012), (0.178, h - 0.01)], w, 20, hard=2)
    k.lathe([(0.179, h - 0.001), (0.15, h + 0.0005), (0.13, h + 0.002), (0.118, h - 0.001), (0.11, h - 0.006)], "seat_ply", 32, hard=2)
    star(k, 0.1182, 8, lambda q: h - 0.0045 + 0.0035 * (q / 0.1182) ** 2, "seat_ply", shade("seat_ply", 0.55))   # burnt into it
    for s in (-1, 1):                                                    # the front legs
        k.sweep(curve([(s * 0.142, h - 0.012, -0.128), (s * 0.152, 0.3, -0.146), (s * 0.166, 0.12, -0.168), (s * 0.178, 0.0, -0.188)], 2), 0.0165, w, sides=9, scale=np.linspace(1.12, 0.7, 7))
    line = curve(half + [(-x, y, z) for x, y, z in half[-2::-1]], n)
    k.sweep(line, 0.0158, w, sides=9, up=(0, 0, 1), scale=np.interp(np.arange(len(line)), [0, n * 3, len(line) / 2, len(line) - 1 - n * 3, len(line) - 1], [0.72, 1.08, 0.95, 1.08, 0.72]))
    k.sweep(curve(inner + [(-x, y, z) for x, y, z in inner[-2::-1]], n), 0.0112, w, sides=8, up=(0, 0, 1))
    k.sweep([(x, 0.205, z) for x, z in circle(0.208, 28, 0, 0.018, 0.214)], 0.0088, w, sides=7, closed=True)
    if (t or {}).get("cushion"):
        k.lathe([(0.15, h + 0.002), (0.178, h + 0.01), (0.182, h + 0.022), (0.165, h + 0.036), (0.06, h + 0.042), (0, h + 0.038)], "wool_red", 22, hard=2)
        k.ball(0.008, "wool_red", 0, h + 0.04, 0, 7, 4)


def rush_chair(k, t=None):
    """The chair by the stove: turned posts, a ladder back, arms worn round, a rush seat with a checked cushion. The café's cat
    has it now."""
    w, x, seat = "oak_brown", 0.255, 0.43
    front, back = -0.23, 0.215
    top = lambda y: back + max(0.0, y - seat) * 0.13                          # its back leans
    shape = ((0.8, 0.0), (0.9, 0.02), (0.85, 0.06), (0.7, 0.085), (1.0, 0.11), (1.0, 0.3), (0.72, 0.33), (1.0, 0.36), (1.0, 0.62), (0.7, 0.655), (0.85, 0.7), (1.0, 0.8), (0.75, 0.95), (0.9, 1.0))
    for s in (-1, 1):
        turned(k, s * x, front, 0, 0.665, 0.021, w, shape, 10)
        k.sweep([(s * (x - 0.03), y, top(y)) for y in (0.0, 0.2, seat, 0.7, 0.95, 1.12)], 0.02, w, sides=10, scale=[0.8, 1, 1, 0.95, 0.9, 0.85])
        k.lathe([(0.016, 0), (0.011, 0.012), (0.021, 0.03), (0.016, 0.048), (0, 0.055)], w, 10, s * (x - 0.03), top(1.12), 1.118, hard=2)
        k.sweep(curve([(s * (x + 0.004), 0.678, front - 0.05), (s * (x + 0.006), 0.69, front), (s * (x - 0.008), 0.672, -0.02), (s * (x - 0.03), 0.665, top(0.665))], 4), (0.012, 0.024), w, "rect", worn=0.009, scale=np.linspace(1.15, 0.8, 13))
        for y in (0.14, 0.27):
            k.sweep([(s * x, y, front), (s * (x - 0.03), y, back)], 0.0105, w, sides=7, caps=False)
    for y in (0.17, 0.3):
        k.sweep([(-x, y, front), (x, y, front)], 0.0115, w, sides=8, caps=False)
    k.sweep([(-x + 0.03, 0.2, back), (x - 0.03, 0.2, back)], 0.0105, w, sides=7, caps=False)
    for i, y in enumerate((0.58, 0.75, 0.93)):                                 # the slats of its back, bowed and arched
        h = 0.034 + 0.007 * i
        k.sheet(lambda u, v: ((u - 0.5) * 2 * (x - 0.034), y + (v - 0.5) * 2 * h * (1 + 0.35 * math.sin(math.pi * u) * (v > 0.5)), top(y) + 0.026 * math.sin(math.pi * u) - 0.006), 8, 2, w, both=False)
        k.sheet(lambda u, v: ((u - 0.5) * 2 * (x - 0.034), y + (v - 0.5) * 2 * h * (1 + 0.35 * math.sin(math.pi * u) * (v > 0.5)), top(y) + 0.026 * math.sin(math.pi * u) + 0.006), 8, 2, w, out=(0, y, -5))
        k.sweep([((u - 0.5) * 2 * (x - 0.034), y + h * (1 + 0.35 * math.sin(math.pi * u)), top(y) + 0.026 * math.sin(math.pi * u)) for u in np.linspace(0, 1, 9)], 0.006, w, sides=6, caps=False)
    ring = [(-x, front), (x, front), (x - 0.03, back), (-x + 0.03, back)]
    for i in range(4):                                                             # the rush: four fields that meet in the middle
        a, b = ring[i], ring[(i + 1) % 4]
        k.add([(a[0], seat, a[1]), (b[0], seat, b[1]), (0, seat - 0.012, -0.01)], [(0, 1, 0)] * 3, [(0, 0), (math.dist(a, b), 0), (math.dist(a, b) / 2, 0.23)], [(0, 1, 2)], "rush")
        k.sweep([(a[0], seat - 0.012, a[1]), (b[0], seat - 0.012, b[1])], 0.0165, "rush", sides=8, caps=False)
    k.cushion(-0.205, 0.205, seat - 0.004, seat + 0.052, -0.205, 0.185, "plaid", r=0.026, mid=3, puff=0.012)
    with k.at(0.0, seat + 0.052, -0.012, turn=t.get("cat", 35) if t else 35):
        cat(k)


# ---------------------------------------------------------------- the stove and the chimney
def chimney(k, t=None):
    """The chimney breast's front: glazed tiles behind the stove, an oak surround with its shelf, an old mirror over it."""
    half, top, size = 0.585, 1.17, 0.13
    n, rows = 9, 9
    tones = ("#e6e0cd", "#ddd6c1", "#ece6d6", "#d9d3c2")
    plane(k, -half - 0.01, half + 0.01, 0, top + 0.01, -0.004, "cream_paint", color="#9a917c")
    for r in range(rows):
        for c in range(n):
            x, y = -half + c * size, r * size
            i = (r * 7 + c * 3) % 4
            if k.low:
                if c % 3 == 0 and r % 3 == 0:
                    plane(k, x, x + size * 3, y, y + size * 3, -0.012, "ceramic", color=tones[i])
                continue
            k.box(x + 0.0014, x + size - 0.0014, y + 0.0014, y + size - 0.0014, -0.012, -0.004, "ceramic", r=0, color=tones[i], skip="+z")
            zz, q, b = -0.0123, 0.024, "enamel_blue_deep"
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):           # a small blue sprig in each corner
                cx, cy = x + size / 2 + sx * (size / 2 - 0.004), y + size / 2 + sy * (size / 2 - 0.004)
                k.add([(cx, cy, zz), (cx - sx * q, cy, zz), (cx - sx * q * 0.45, cy - sy * q * 0.45, zz), (cx, cy - sy * q, zz)], [(0, 0, -1)] * 4, [(0, 0)] * 4, [(0, 1, 2), (0, 2, 3)], b)
            if (r + c) % 2 == 0:                                       # and a flower in every other one
                for a in np.arange(4) * math.pi / 2 + (r % 2) * math.pi / 4:
                    p = [(0, 0), (0.007, 0.012), (0, 0.027), (-0.007, 0.012)]
                    k.add([(x + size / 2 + u * math.cos(a) - v * math.sin(a), y + size / 2 + u * math.sin(a) + v * math.cos(a), zz) for u, v in p], [(0, 0, -1)] * 4, [(0, 0)] * 4, [(0, 1, 2), (0, 2, 3)], b)
    for s in (-1, 1):                                                   # its posts
        a, b = sorted((s * 0.59, s * 0.735))
        k.box(a, b, 0, 0.14, -0.06, 0, OAK, r=0.005)
        plane(k, a + 0.01, b - 0.01, 0.14, top, -0.045, OAK, "y")
        inset(k, a + 0.035, b - 0.035, 0.2, top - 0.08, OAK, z=-0.0452, section=SUNK)
        for x, way in ((a + 0.01, -1), (b - 0.01, 1)):
            k.quad((x, 0.14, -0.045), (0, top - 0.14, 0), (0, 0, 0.045), (way, 0, 0), OAK)
        k.sweep(curve([(s * 0.66, top - 0.02, -0.05), (s * 0.66, top + 0.02, -0.105), (s * 0.66, top + 0.1, -0.12), (s * 0.66, top + 0.17, -0.16)], 3), (0.022, 0.03), OAK, "rect", up=(0, 0, -1), scale=np.linspace(0.6, 1.25, 10))
    plane(k, -0.735, 0.735, top, top + 0.19, -0.045, OAK)
    inset(k, -0.56, 0.56, top + 0.035, top + 0.155, OAK, z=-0.0452)
    run(k, -0.81, 0.81, [(0, top + 0.18), (0.05, top + 0.185), (0.075, top + 0.2), (0.09, top + 0.225), (0.17, top + 0.235), (0.2, top + 0.24), (0.205, top + 0.255), (0.2, top + 0.27), (0.18, top + 0.275), (0, top + 0.275)], OAK)
    shelf = top + 0.275
    k.box(-0.52, 0.52, 0.0, 0.012, -1.5, 0.0, "blacklead", r=0.004)        # the iron plate the stove stands on
    # the mirror in its gilt frame, a little tipped forward
    with k.at(0, shelf + 0.13, -0.022, tilt=3):
        plane(k, -0.4, 0.4, 0, 0.74, 0.0, "mirror_old")
        around(k, -0.4, 0.4, 0, 0.74, ((0, 0.004), (0.008, 0.012), (0.018, 0.01), (0.028, 0.022), (0.05, 0.03), (0.062, 0.022), (0.07, 0.0)), "brass_worn")
        if not k.low:
            with k.at(0, 0.83, -0.012, tilt=-90):
                k.slab([(0.17 * math.cos(a), 0.075 * math.sin(a)) for a in np.linspace(0, math.pi, 13)] + [(-0.2, -0.02), (0.2, -0.02)], 0, 0.016, "brass_worn", r=0.006)
    # on the shelf
    for s in (-1, 1):
        S.candlestick(k, s * 0.6, -0.1, shelf, 0.22)
        candle(k, s * 0.6, -0.1, shelf + 0.215, 0.12)
    for x, r, tilt in ((-0.3, 0.125, 14), (0.36, 0.1, 13)):
        with k.at(x, shelf + r * 0.98, -0.04, tilt=-90 + tilt):
            k.lathe([(0, 0), (r * 0.62, 0), (r * 0.72, 0.01), (r, 0.016), (r, 0.02), (r * 0.7, 0.013), (0, 0.005)], "pewter", 26, hard=1)
    with k.at(0.12, shelf, -0.1):
        jug(k)
    k.lathe([(0, 0), (0.05, 0), (0.045, 0.012), (0.034, 0.02), (0.04, 0.06), (0.052, 0.1), (0.056, 0.105), (0.05, 0.106), (0.034, 0.03), (0, 0.026)], "brass_worn", 18, -0.46, -0.1, shelf, hard=1)
    k.sweep([(-0.45, shelf + 0.04, -0.1), (-0.418, shelf + 0.15, -0.085)], 0.0085, "brass_worn", sides=8, scale=[1.5, 0.8])


def jug(k, h=0.2, blue=True):
    """A grey stoneware jug with a blue band."""
    s = h / 0.2
    k.lathe([(r * s, y * s) for r, y in ((0, 0), (0.045, 0), (0.05, 0.006), (0.064, 0.05), (0.066, 0.085), (0.055, 0.125), (0.036, 0.15), (0.034, 0.18), (0.04, 0.2), (0.034, 0.198), (0.03, 0.17), (0, 0.15))], "stoneware", 20, hard=1)
    if blue:
        for y, r in ((0.062, 0.0662), (0.1, 0.0652)):
            k.lathe([(r * s, (y - 0.004) * s), (r * s, (y + 0.004) * s)], "stoneware_blue", 20)
    k.sweep(curve([(0.034 * s, 0.18 * s, 0), (0.075 * s, 0.175 * s, 0), (0.085 * s, 0.12 * s, 0), (0.06 * s, 0.07 * s, 0)], 3), 0.0075 * s, "stoneware", sides=7)


def leuven_stove(k, t=None):
    """A Leuven stove: the round fire pot at the room's end, the long low oven behind it on bowed legs, nickel all round, its
    pipe going into the chimney; a kettle on it."""
    m, n = "blacklead", "nickel"
    for s in (-1, 1):
        for z, r in ((-0.5, 1), (0.42, -1)):
            k.sweep(curve([(s * 0.13, 0.4, z + 0.04 * r), (s * 0.19, 0.27, z), (s * 0.165, 0.12, z), (s * 0.195, 0.02, z - 0.015 * r), (s * 0.225, 0.012, z - 0.03 * r)], 3), (0.022, 0.017), m, "rect", up=(0, 0, 1), scale=np.linspace(1.25, 0.7, 13), worn=0.006)
    # the oven
    k.slab(round_rect(0.33, 0.9, 0.07, 3, 0, 0.12), 0.39, 0.7, m, r=0.02)
    for y in (0.44, 0.66):
        k.sweep([(x, y, z) for x, z in round_rect(0.338, 0.908, 0.072, 3, 0, 0.12)], (0.006, 0.004), n, "rect", closed=True)
    for s in (-1, 1):
        with k.at(s * 0.165, 0, 0.16, turn=s * 90):
            around(k, -0.17, 0.17, 0.475, 0.625, ((0, 0.004), (0.004, 0.009), (0.016, 0.009), (0.022, 0.001)), n)
            inset(k, -0.17, 0.17, 0.475, 0.625, m, z=-0.004, section=((0, 0), (0.012, 0.003), (0.03, 0.001)))
            knob(k, 0.125 * -s, 0.55, -0.004, 0.011, "ivory")
    # the fire pot
    k.lathe([(0, 0.17), (0.11, 0.17), (0.15, 0.185), (0.17, 0.215), (0.172, 0.235), (0.188, 0.25), (0.2, 0.33), (0.206, 0.45), (0.2, 0.57), (0.192, 0.62), (0.205, 0.635), (0.21, 0.66), (0.225, 0.705)], m, 32, 0, -0.36, hard=0.8)
    for y, r in ((0.243, 0.19), (0.628, 0.205)):
        k.lathe([(r - 0.004, y - 0.007), (r + 0.004, y), (r - 0.004, y + 0.007)], n, 32, 0, -0.36, hard=2)

    def on_pot(a, y, off):
        """A point on the pot's skin, `a` degrees round from its front."""
        r = np.interp(y, [0.25, 0.33, 0.45, 0.57], [0.188, 0.2, 0.206, 0.2]) + off
        q = math.radians(a)
        return r * math.sin(q), y, -0.36 - r * math.cos(q)
    k.sheet(lambda u, v: on_pot(-44 + 88 * u, 0.335 + 0.21 * v, 0.011), 14, 3, m, out=(0, 0.45, -0.3))
    ring = [on_pot(a, y, 0.013) for a, y in [(-44, y) for y in np.linspace(0.335, 0.545, 4)] + [(a, 0.545) for a in np.linspace(-33, 33, 7)] + [(44, y) for y in np.linspace(0.545, 0.335, 4)] + [(a, 0.335) for a in np.linspace(33, -33, 7)]]
    k.sweep(ring, 0.0065, n, sides=6, closed=True)
    for a0 in (-33, -9, 15):                                            # three panes of mica with the fire behind them
        k.sheet(lambda u, v, a0=a0: on_pot(a0 + 18 * u, 0.39 + 0.115 * v, 0.0135), 5, 2, "fire", out=(0, 0.45, -0.3), grain=1.9)
        edge = [on_pot(a, y, 0.0145) for a, y in ((a0, 0.39), (a0, 0.45), (a0, 0.505), (a0 + 9, 0.505), (a0 + 18, 0.505), (a0 + 18, 0.45), (a0 + 18, 0.39), (a0 + 9, 0.39))]
        k.sweep(edge, 0.0036, n, sides=5, closed=True)
    k.lamp("fire", 0, 0.45, -0.6, way=(0, -0.12, -1), w=1.15)
    x, y, z = on_pot(50, 0.44, 0.012)
    k.sweep([(x, y, z), (x + 0.015, y, z - 0.03)], 0.005, n, sides=6)
    k.ball(0.014, "ivory", x + 0.018, y, z - 0.036, 10, 6)
    k.sheet(lambda u, v: on_pot(-22 + 44 * u, 0.262 + 0.05 * v, 0.012), 8, 1, m, out=(0, 0.3, -0.3))       # the ash drawer
    knob(k, 0, 0.287, -0.36 - 0.203, 0.009, n)
    # the plate on top, its rim and rails
    outline = [(0.243 * math.cos(a), -0.36 - 0.243 * math.sin(a)) for a in np.linspace(0, math.pi, 13)] + [(-0.243, 0.3), *[(-0.193 + 0.05 * math.cos(a), 0.54 + 0.05 * math.sin(a)) for a in np.linspace(math.pi, math.pi / 2, 4)], *[(0.193 + 0.05 * math.cos(a), 0.54 + 0.05 * math.sin(a)) for a in np.linspace(math.pi / 2, 0, 4)], (0.243, 0.3)]
    k.slab(outline, 0.705, 0.732, m, r=0.006)
    k.sweep([(x, 0.7185, z) for x, z in outline], (0.0095, 0.004), n, "rect", closed=True)
    for z, rr in ((-0.36, (0.135, 0.075)), (0.03, (0.1, 0.055))):
        for i, r in enumerate(rr):
            k.lathe([(r, 0.732), (r, 0.7355 + 0.002 * i), (r - 0.004, 0.737 + 0.002 * i), (0, 0.737 + 0.002 * i)], m, 24, 0, z)
    for s in (-1, 1):
        k.sweep([(s * 0.285, 0.715, -0.4), (s * 0.285, 0.715, 0.48)], 0.0095, n, sides=9)
        for z in (-0.4, 0.04, 0.48):
            k.ball(0.0145, n, s * 0.285, 0.715, z, 9, 6)
            k.sweep([(s * 0.24, 0.715, z), (s * 0.285, 0.715, z)], 0.006, n, sides=6, caps=False)
    # the pipe
    pipe = [(0, 0.73, 0.43), (0, 0.9, 0.43), *[(0, 0.9 + 0.1 * math.sin(a), 0.53 - 0.1 * math.cos(a)) for a in np.linspace(0.25, math.pi / 2, 5)], (0, 1.0, 0.7)]
    k.sweep(pipe, 0.056, m, sides=18, up=(1, 0, 0))
    k.lathe([(0.075, 0.732), (0.075, 0.742), (0.062, 0.755), (0.057, 0.757)], n, 20, 0, 0.43)
    with face_out(k, 0, 1.0, 0.686):
        k.lathe([(0.095, 0), (0.095, 0.004), (0.075, 0.01), (0.057, 0.012)], n, 22)
    k.lathe([(0.06, 0.84), (0.0635, 0.85), (0.06, 0.86)], m, 20, 0, 0.43, hard=2)
    with k.at(0.0, 0.7395, 0.03, turn=-62):
        kettle(k)


def kettle(k, mat="enamel_blue_deep"):
    k.lathe([(0, 0), (0.092, 0), (0.102, 0.012), (0.106, 0.06), (0.09, 0.11), (0.055, 0.135), (0.05, 0.142), (0.052, 0.147), (0.03, 0.157), (0.008, 0.162), (0.008, 0.17), (0.014, 0.18), (0, 0.188)], mat, 26, hard=0.8)
    k.sweep(curve([(0.09, 0.045, 0), (0.135, 0.07, 0), (0.15, 0.115, 0), (0.175, 0.14, 0)], 3), 0.019, mat, sides=10, scale=np.linspace(1.25, 0.62, 10))
    k.sweep(curve([(-0.07, 0.125, 0), (-0.085, 0.2, 0), (0, 0.255, 0), (0.085, 0.2, 0), (0.07, 0.125, 0)], 4), 0.0055, "blacklead", sides=6)
    k.sweep([(-0.04, 0.2475, 0), (0, 0.255, 0), (0.04, 0.2475, 0)], 0.011, "ebony", sides=8)


def coal_scuttle(k, t=None):
    m = "blacklead"
    k.lathe([(0, 0), (0.095, 0), (0.1, 0.02), (0.085, 0.03), (0.13, 0.16), (0.165, 0.25), (0.168, 0.256), (0.16, 0.252), (0.115, 0.13), (0, 0.12)], m, 20, hard=0.8)
    k.lathe([(0.166, 0.246), (0.172, 0.254), (0.166, 0.262)], "brass_worn", 20, hard=2)
    k.sweep(curve([(-0.166, 0.25, 0), (-0.15, 0.36, 0), (0, 0.42, 0), (0.15, 0.36, 0), (0.166, 0.25, 0)], 3), 0.006, "brass_worn", sides=6)
    rnd = np.random.default_rng(4)
    for i in range(6 if k.low else 19):
        a, r = rnd.uniform(0, 6.3), 0.11 * math.sqrt(rnd.random())
        with k.at(r * math.cos(a), 0.19 + 0.05 * (1 - r / 0.11) + rnd.uniform(0, 0.015), r * math.sin(a), turn=float(rnd.uniform(0, 360)), tilt=float(rnd.uniform(-40, 40))):
            k.lathe([(0, -0.026), (0.028, -0.014), (0.033, 0.008), (0.018, 0.026), (0, 0.027)], "coal", 5, hard=0.1)
    with k.at(0.06, 0.22, 0.05, turn=30, tilt=38):
        k.sweep([(0, 0, 0), (0, 0.22, 0)], 0.0075, "brass_worn", sides=7)
        k.ball(0.014, "brass_worn", 0, 0.23, 0, 8, 5)


def log_basket(k, t=None):
    k.sheet(lambda u, v: ((0.2 + 0.035 * v) * math.cos(2 * math.pi * u), 0.27 * v, (0.155 + 0.03 * v) * math.sin(2 * math.pi * u)), 26, 4, "wicker", both=True)
    k.sweep([(0.236 * math.cos(a), 0.27, 0.186 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 12 if k.low else 28)[:-1]], 0.012, "cane", sides=7, closed=True)
    for s in (-1, 1):
        k.sweep(curve([(s * 0.225, 0.27, -0.05), (s * 0.25, 0.34, -0.03), (s * 0.25, 0.34, 0.03), (s * 0.225, 0.27, 0.05)], 3), 0.008, "cane", sides=6)
    rnd = np.random.default_rng(12)
    for i, (z, y, r, half) in enumerate(((-0.08, 0.2, 0.05, 0.185), (0.02, 0.19, 0.052, 0.19), (0.105, 0.2, 0.046, 0.18), (-0.035, 0.29, 0.046, 0.19), (0.06, 0.285, 0.05, 0.185), (0.015, 0.37, 0.042, 0.18))):
        with k.at(float(rnd.uniform(-0.01, 0.01)), y, z, turn=float(rnd.uniform(-6, 6))):
            k.sweep([(-half, 0, 0), (half, 0, 0)], r, "log", sides=9, caps=False, up=(0, 1, 0))
            for s in (-1, 1):
                a = np.arange(9) / 9 * 2 * math.pi
                k.add([(s * half, 0, 0), *[(s * half, r * math.cos(q), r * math.sin(q)) for q in a]], [(s, 0, 0)] * 10, [(0, 0), *[(r * math.cos(q), r * math.sin(q)) for q in a]],
                      [(0, 1 + j, 1 + (j + 1) % 9) for j in range(9)], "log_end")


# ---------------------------------------------------------------- along the walls of the taproom
def umbrella_stand(k, t=None):
    m = "cast_green"
    k.lathe([(0, 0), (0.12, 0), (0.125, 0.015), (0.115, 0.03), (0.105, 0.03), (0.1, 0.012), (0, 0.012)], m, 20)
    for y, r in ((0.3, 0.092), (0.58, 0.115)):
        k.sweep([(x, y, z) for x, z in circle(r, 20)], 0.008, "brass_worn" if y > 0.5 else m, sides=6, closed=True)
    for q in range(8):
        a = q * math.pi / 4
        k.sweep(curve([(0.108 * math.cos(a), 0.02, 0.108 * math.sin(a)), (0.09 * math.cos(a), 0.3, 0.09 * math.sin(a)), (0.115 * math.cos(a), 0.58, 0.115 * math.sin(a))], 2), 0.0045, m, sides=5)
    for x, z, tilt, roll, c in ((0.045, 0.02, 5, -7, "#1c1d22"), (-0.04, -0.03, -4, 8, "#27382f"), (0.0, 0.05, 6, 3, "#5a2320")):
        with k.at(x, 0.02, z, tilt=tilt, roll=roll):
            k.lathe([(0.0035, 0), (0.0035, 0.06), (0.014, 0.1), (0.024, 0.4), (0.027, 0.6), (0.016, 0.68), (0.008, 0.7)], "wool_grey", 10, color=c, hard=1.5)
            k.sweep(curve([(0, 0.69, 0), (0, 0.78, 0), (0.012, 0.83, 0), (0.045, 0.845, 0), (0.07, 0.815, 0), (0.07, 0.785, 0)], 3), 0.0085, "seat_ply", sides=8)


def nut_machine(k, t=None):
    """A nut machine on its foot: a glass globe of nuts, red enamel, a brass knob."""
    k.lathe([(0, 0), (0.14, 0), (0.145, 0.015), (0.12, 0.035), (0.035, 0.06), (0.024, 0.09), (0.021, 0.6), (0.035, 0.66), (0.06, 0.69), (0.06, 0.7), (0, 0.7)], "blacklead", 22, hard=0.8)
    k.lathe([(0.078, 0.7), (0.085, 0.71), (0.085, 0.88), (0.075, 0.9), (0.055, 0.91)], "enamel_red", 24, hard=0.8)
    k.box(-0.04, 0.04, 0.74, 0.85, -0.098, -0.06, "nickel", r=0.006)
    knob(k, 0, 0.81, -0.098, 0.016, "nickel")
    k.box(-0.022, 0.022, 0.715, 0.75, -0.125, -0.08, "nickel", r=0.005)
    rnd = np.random.default_rng(3)
    for i in range(8 if k.low else 70):                                    # the nuts lie to two thirds of the globe
        a, h = rnd.uniform(0, 6.3), rnd.uniform(-0.085, 0.045)
        r = math.sqrt(max(0.0, 0.1 ** 2 - h * h)) * (0.93 if i % 4 else rnd.uniform(0.2, 0.9))
        if h > 0.03:
            r *= rnd.uniform(0, 1)
        k.ball(0.0125, "nuts", r * math.cos(a), 1.015 + h, r * math.sin(a), 6, 4, color=("#a06a35", "#8a5629", "#b57c42")[i % 3], squash=0.8)
    with k.into("things:glass"):
        k.lathe([(0.055, 0.91), (0.095, 0.95), (0.113, 1.01), (0.103, 1.07), (0.07, 1.115), (0.055, 1.12)], "glass", 24, hard=2)
    k.lathe([(0.062, 1.115), (0.066, 1.125), (0.06, 1.145), (0.03, 1.16), (0.012, 1.165), (0.016, 1.185), (0, 1.2)], "enamel_red", 22, hard=0.8)


def frog(k):
    """A brass frog sitting up, its mouth wide open, looking to -z and up."""
    m = "brass_worn"
    with k.at(0, 0.03, 0.01, tilt=-24):
        k.ball(0.042, m, 0, 0.012, 0.012, 16, 9, squash=0.8)
    with k.at(0, 0.066, -0.012, tilt=-30):                                  # the head: a bowl for the lower jaw, one for the upper
        k.lathe([(0, -0.012), (0.02, -0.01), (0.033, 0.0), (0.036, 0.007), (0.031, 0.006), (0.02, -0.003), (0, -0.005)], m, 18, hard=2)
        k.lathe([(0.029, 0.001), (0, -0.003)], "ivory_red", 14, y=0.0015)
        with k.at(0, 0.012, 0.024, tilt=-62):
            k.lathe([(0.035, 0.0), (0.033, 0.012), (0.02, 0.025), (0, 0.03)], m, 18, hard=2)
            k.lathe([(0.03, 0.001), (0.018, 0.017), (0, 0.021)], "ivory_red", 14, hard=2)
        for s in (-1, 1):
            k.ball(0.0095, m, s * 0.019, 0.045, 0.03, 9, 6)
            k.ball(0.0042, "ebony", s * 0.021, 0.049, 0.0225, 6, 4)
    for s in (-1, 1):
        k.sweep(curve([(s * 0.03, 0.036, -0.012), (s * 0.044, 0.02, -0.03), (s * 0.04, 0.004, -0.046), (s * 0.044, 0.003, -0.064)], 3), 0.0075, m, sides=7, scale=np.linspace(1.2, 0.7, 10))
        k.sweep(curve([(s * 0.03, 0.02, 0.03), (s * 0.058, 0.034, 0.014), (s * 0.052, 0.012, 0.034), (s * 0.05, 0.004, -0.006), (s * 0.06, 0.003, -0.026)], 3), 0.0095, m, sides=7, scale=np.linspace(1.3, 0.65, 13))


def frog_game(k, t=None):
    """The frog game: a chest with a sloping top full of holes, a brass frog in its middle to throw the discs at, drawers
    where they come out."""
    w, D = 0.31, 0.54
    for s in (-1, 1):
        cut_out(k, s * (w - 0.012), 0.024, [(-0.02, 0.0), (-0.08, 0.0), (-0.1, 0.09), (-D + 0.1, 0.09), (-D + 0.08, 0.0), (-D + 0.01, 0.0), (-D + 0.01, 0.76), (-0.02, 0.88), (-0.02, 0.0)][:-1], OAK, r=0.004)
    framed(k, -w + 0.02, w - 0.02, 0.09, 0.5, OAK, n=2, stile=0.05, foot=0.06, head=0.04, z=-D + 0.02)
    for i in range(3):                                                 # three open slots with a brass lip each
        x0, x1 = -w + 0.03 + i * (2 * w - 0.06) / 3, -w + 0.03 + (i + 1) * (2 * w - 0.06) / 3
        k.box(x0 + 0.012, x1 - 0.012, 0.52, 0.64, -D + 0.05, -D + 0.055, "stage_black", r=0)
        around(k, x0 + 0.012, x1 - 0.012, 0.52, 0.64, ((0, 0), (0.003, 0.012), (0.012, 0.012)), OAK, z=-D + 0.02)
        k.box(x0 + 0.012, x1 - 0.012, 0.52, 0.535, -D + 0.01, -D + 0.05, "brass_worn", r=0.002)
    plane(k, -w + 0.02, w - 0.02, 0.64, 0.765, -D + 0.02, OAK)
    slope = math.degrees(math.atan2(0.12, D - 0.03))
    with k.at(0, 0.765, -D + 0.01, tilt=-slope):                              # the top: x across, z up the slope
        k.box(-w, w, 0, 0.022, 0, D, "oak_red", r=0.004)
        for r in range(3):
            for c in range(3):
                x, z = -0.19 + c * 0.19, 0.1 + r * 0.165
                if r == 1 and c == 1:
                    continue
                k.lathe([(0.036, 0.0225), (0, 0.0225)], "stage_black", 18, x, z)
                k.lathe([(0.036, 0.022), (0.038, 0.027), (0.047, 0.026), (0.049, 0.022)], "brass_worn", 20, x, z, hard=1)
                if (r + c) % 2 == 1:                                          # a little brass gate over some
                    k.sweep([(x + 0.045 * math.cos(a), 0.022 + 0.055 * math.sin(a), z) for a in np.linspace(0, math.pi, 9)], (0.0025, 0.009), "brass_worn", "rect", up=(0, 0, 1))
        with k.at(0, 0.022, 0.265):
            frog(k)
        for s in (-1, 1):
            k.box(s * w - 0.008, s * w + 0.008, 0, 0.075, 0, D, OAK, r=0.004)
    k.box(-w, w, 0.88, 1.2, -0.03, 0, OAK, r=0.006)                             # the board behind, a tray of discs on it
    inset(k, -w + 0.06, w - 0.06, 0.985, 1.15, OAK, z=-0.0302, field="velour_green")
    k.box(-w + 0.04, w - 0.04, 1.2, 1.212, -0.09, 0, OAK, r=0.003)
    for i in range(3 if k.low else 9):
        k.lathe([(0, 0), (0.024, 0), (0.0245, 0.002), (0.024, 0.0045), (0, 0.0045)], "brass_worn", 16, -0.16 + (i % 3) * 0.16 + 0.003 * math.sin(i * 4), -0.048, 1.212 + 0.0046 * (i // 3))


def tall_clock(k, t=None):
    """A tall clock: a plinth, a trunk with a round window for the pendulum, a hood with turned columns and an arched top."""
    w, D = 0.24, 0.25
    k.box(-w, w, 0, 0.09, -D - 0.012, 0, OAK, r=0.006)
    k.box(-w + 0.015, w - 0.015, 0.09, 0.44, -D + 0.004, 0, OAK, r=0.002)
    inset(k, -w + 0.055, w - 0.055, 0.135, 0.4, OAK, z=-D + 0.0035)
    run(k, -w + 0.015, w - 0.015, [(D - 0.004, 0.43), (D + 0.01, 0.436), (D + 0.012, 0.45), (D - 0.02, 0.475), (D - 0.045, 0.49), (D - 0.05, 0.5), (0, 0.5)], OAK)
    T = D - 0.05
    k.box(-0.175, 0.175, 0.5, 1.5, -T, 0, OAK, r=0.002)
    around(k, -0.135, 0.135, 0.54, 1.46, ((0, 0.012), (0.012, 0.014), (0.022, 0.004), (0.026, 0.0)), OAK, z=-T)
    plane(k, -0.135, 0.135, 0.54, 1.46, -T - 0.011, OAK, "y")
    inset(k, -0.1, 0.1, 0.575, 0.86, OAK, z=-T - 0.0112)
    inset(k, -0.1, 0.1, 1.14, 1.425, OAK, z=-T - 0.0112)
    with face_out(k, 0, 1.0, -T - 0.011):                                        # the pendulum behind its round window
        k.lathe([(0.1, 0.0), (0.1, 0.006), (0.088, 0.012), (0.08, 0.006), (0.08, 0.0012)], "brass_worn", 26, hard=1)
        k.lathe([(0.081, 0.0008), (0, 0.0008)], "stage_black", 22)
        k.lathe([(0.05, 0.001), (0.046, 0.005), (0.02, 0.008), (0, 0.0085)], "brass_bright", 22, 0.018, 0.0, hard=2)
    knob(k, 0.118, 1.0, -T - 0.011, 0.007, "brass_worn")
    run(k, -0.175, 0.175, [(T, 1.48), (T + 0.01, 1.485), (T + 0.04, 1.51), (T + 0.055, 1.52), (T + 0.055, 1.535), (0, 1.535)], OAK)
    k.box(-0.225, 0.225, 1.535, 2.0, -D + 0.015, 0, OAK, r=0.002)
    with k.at(0, 1.775, -D + 0.014):
        around(k, -0.165, 0.165, -0.19, 0.19, ((0, 0.004), (0.01, 0.012), (0.022, 0.009), (0.028, 0)), "brass_worn")
        plane(k, -0.165, 0.165, -0.19, 0.19, -0.002, "pewter")
        with k.at(0, 0.0, -0.003):
            dial(k, 0.128)
        if not k.low:
            for sx in (-1, 1):
                for sy in (-1, 1):
                    k.ball(0.014, "brass_bright", sx * 0.142, sy * 0.166, -0.004, 8, 5, squash=0.6)
    for s in (-1, 1):
        turned(k, s * 0.212, -D - 0.004, 1.545, 1.985, 0.017, OAK, COLUMN, 12)
    run(k, -0.232, 0.232, [(D - 0.02, 1.985), (D + 0.012, 1.99), (D + 0.018, 2.005), (D + 0.03, 2.02), (D + 0.03, 2.035), (0, 2.035)], OAK)
    with k.at(0, 2.03, -D + 0.02, tilt=-90):
        k.slab([(-0.24, 0), (0.24, 0), (0.235, 0.03), *[(0.19 * math.cos(a), 0.02 + 0.105 * math.sin(a)) for a in np.linspace(0.3, math.pi - 0.3, 9)], (-0.235, 0.03)], 0, 0.03, OAK, r=0.006)
    for x, y in ((-0.215, 2.045), (0.0, 2.15), (0.215, 2.045)):
        k.lathe([(0.012, 0), (0.007, 0.01), (0.016, 0.026), (0.012, 0.038), (0.004, 0.05), (0, 0.058)], "brass_worn", 10, x, -D, y, hard=2)


# ---------------------------------------------------------------- the card room
def card_table(k, t=None):
    """A square table with a green cloth let in, a hand of cards on it, a slate to keep the score."""
    h, y = 0.42, 0.75
    for a, b, c, d in ((-h, h, -h, -h + 0.07), (-h, h, h - 0.07, h), (-h, -h + 0.07, -h + 0.07, h - 0.07), (h - 0.07, h, -h + 0.07, h - 0.07)):
        k.box(a, b, y - 0.028, y, c, d, "oak_red", r=0.006)
    with finer(k, 0.085):
        k.box(-h + 0.068, h - 0.068, y - 0.012, y - 0.002, -h + 0.068, h - 0.068, "cloth_green", r=0)
    for a, b, turn in ((0, -h + 0.045, 0), (h - 0.045, 0, 90), (0, h - 0.045, 180), (-h + 0.045, 0, -90)):
        with k.at(a, 0, b, turn=turn):
            plane(k, -h + 0.05, h - 0.05, 0.63, y - 0.028, 0, OAK)
            if turn % 180 == 0:
                inset(k, -0.13, 0.13, 0.645, 0.71, OAK, z=-0.0005, section=SUNK)
                knob(k, 0, 0.678, 0.011, 0.01, "brass_worn")
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.box(sx * (h - 0.045) - 0.03, sx * (h - 0.045) + 0.03, 0.6, y - 0.028, sz * (h - 0.045) - 0.03, sz * (h - 0.045) + 0.03, OAK, r=0.004)
            turned(k, sx * (h - 0.045), sz * (h - 0.045), 0, 0.6, 0.03, OAK, LEG, 14)
    cards(k, [(-0.02, 0.02, 12, True, True), (0.05, -0.03, -20, True, False), (-0.07, -0.05, 48, True, True), (0.02, 0.07, -64, True, False), (0.15, 0.12, 8, False, 0), (0.153, 0.121, 11, False, 0), (0.151, 0.119, 6, False, 0), (0.152, 0.12, 9, False, 0),
              (-0.03, -0.29, 6, False, 0), (0.0, -0.292, -4, False, 0), (0.03, -0.288, -13, False, 0), (0.29, 0.01, 84, False, 0), (0.292, -0.02, 97, False, 0), (-0.29, 0.03, 88, False, 0), (-0.288, 0.0, 99, False, 0), (0.02, 0.29, 3, False, 0), (0.05, 0.288, -9, False, 0)], y - 0.002)
    with k.at(-0.2, y - 0.002, 0.2, turn=24):
        k.box(-0.06, 0.06, 0, 0.006, -0.085, 0.085, "oak_red", r=0.002)
        k.box(-0.05, 0.05, 0.006, 0.007, -0.075, 0.075, "chalkboard", r=0)
        for i in range(0 if k.low else 9):                                      # strokes, tied in fives
            x = -0.036 + (i % 5) * 0.009 + (i >= 5) * 0.002
            z = -0.05 + (i >= 5) * 0.045
            k.box(x - 0.0009, x + 0.0009, 0.007, 0.0074, z, z + 0.03, "chalk", r=0)
    for x, z in ((0.3, -0.29), (-0.31, -0.24)):
        beer_mat(k, x, z, y, 14)
    glass_of(k, 0.3, -0.29, y + 0.002, "amber", 0.6)
    glass_of(k, -0.31, -0.24, y + 0.002, "tea", 0.8)


def piano(k, t=None):
    """An upright piano: panels in its front, candle arms, its keys open, a sheet of notes on the desk."""
    w, D, H, m = 0.74, 0.62, 1.27, "oak_red"
    k.box(-w, w, 0.0, 0.1, -0.36, -0.02, m, r=0.004)
    for s in (-1, 1):
        cut_out(k, s * (w - 0.02), 0.04, [(-0.015, 0.0), (-0.36, 0.0), (-0.36, 0.6), (-0.57, 0.6), (-0.6, 0.63), (-0.6, 0.72), (-0.56, 0.755), (-0.4, 0.79), (-0.34, 0.85), (-0.33, H - 0.03), (-0.015, H - 0.03)], m, r=0.006)
        turned(k, s * (w - 0.075), -0.535, 0.1, 0.6, 0.036, m, LEG, 16)
        k.box(s * (w - 0.075) - 0.055, s * (w - 0.075) + 0.055, 0.0, 0.1, -0.6, -0.34, m, r=0.006)
    framed(k, -w + 0.04, w - 0.04, 0.1, 0.6, m, n=2, stile=0.07, foot=0.06, head=0.05, z=-0.335)
    k.box(-w + 0.04, w - 0.04, 0.595, 0.665, -0.595, -0.1, m, r=0.005)
    # the keys: whites as one board with joints in it, blacks standing on it
    x0, x1 = -0.615, 0.615
    n = 52
    k.box(x0 - 0.005, x1 + 0.005, 0.66, 0.676, -0.585, -0.42, "stage_black", r=0)
    for i in range(1 if k.low else n):
        a, b = (x0, x1) if k.low else (x0 + i * (x1 - x0) / n, x0 + (i + 1) * (x1 - x0) / n)
        k.box(a + 0.0005, b - 0.0005, 0.668, 0.686, -0.583, -0.43, "ivory", r=0)
    for i in range(n - 1):
        if (i + 5) % 7 in (2, 6):                                               # the pattern of twos and threes
            continue
        x = x0 + (i + 1) * (x1 - x0) / n
        k.box(x - 0.0055, x + 0.0055, 0.686, 0.697, -0.532, -0.43, "ebony", r=0.0015 if not k.low else 0)
    k.box(x0 - 0.02, x1 + 0.02, 0.686, 0.69, -0.432, -0.424, "wool_red", r=0)
    for s in (-1, 1):
        k.box(s * 0.655 - 0.036, s * 0.655 + 0.036, 0.665, 0.715, -0.585, -0.42, m, r=0.006)
    with k.at(0, 0.7, -0.405, tilt=-17):                                            # the lid over the keys, folded up
        k.box(-w + 0.045, w - 0.045, 0, 0.15, -0.012, 0.01, m, r=0.004)
        k.box(-w + 0.045, w - 0.045, 0.143, 0.158, -0.03, 0.01, m, r=0.004)
        k.box(-0.07, 0.07, 0.07, 0.076, -0.0135, -0.012, "brass_worn", r=0)
    framed(k, -w + 0.04, w - 0.04, 0.84, H - 0.03, m, n=3, stile=0.075, foot=0.05, head=0.05, z=-0.325)
    k.box(-w - 0.015, w + 0.015, H - 0.03, H, -0.375, 0.0, m, r=0.009)
    k.box(-w + 0.04, w - 0.04, 0.8, 0.842, -0.395, -0.325, m, r=0.004)
    k.box(-0.36, 0.36, 0.835, 0.85, -0.42, -0.325, m, r=0.004)                      # the desk with its notes
    with k.at(0, 0.85, -0.37, tilt=-13):
        for s in (-1, 1):
            k.sheet(lambda u, v, s=s: (s * (0.003 + 0.2 * u), 0.29 * v, -0.004 - 0.018 * math.sin(math.pi * u * 0.8)), 6, 1, "paper", both=True)
            for r in range(0 if k.low else 5):
                y = 0.255 - r * 0.052
                for q in range(5):
                    k.sheet(lambda u, v, s=s, y=y, q=q: (s * (0.018 + 0.168 * u), y - q * 0.0048 - 0.0007 * v, -0.0048 - 0.018 * math.sin(math.pi * (0.075 + 0.84 * u) * 0.8)), 4, 1, "ebony", color="#6a6255")
                for q in range(9):
                    u = 0.12 + q * 0.095
                    k.ball(0.0024, "ebony", s * (0.018 + 0.168 * u), y - 0.0024 * ((q * 5 + r * 3) % 8), -0.0055 - 0.018 * math.sin(math.pi * (0.075 + 0.84 * u) * 0.8), 5, 3, squash=0.8)
    for s in (-1, 1):                                                               # the candle arms
        x = s * 0.53
        with face_out(k, x, 1.02, -0.325):
            k.lathe([(0.036, 0), (0.034, 0.006), (0.014, 0.012), (0.012, 0.02), (0, 0.021)], "brass_worn", 16, hard=1)
        k.sweep(curve([(x, 1.02, -0.34), (x + s * 0.02, 0.985, -0.4), (x + s * 0.045, 0.99, -0.47), (x + s * 0.05, 1.03, -0.485)], 3), 0.0055, "brass_worn", sides=7)
        k.lathe([(0.004, 0), (0.036, 0.006), (0.038, 0.01), (0.012, 0.012), (0.012, 0.036), (0, 0.036)], "brass_worn", 16, x + s * 0.05, -0.485, 1.03, hard=1)
        candle(k, x + s * 0.05, -0.485, 1.064, 0.1)
    for x in (-0.035, 0.035):
        k.sweep([(x, 0.05, -0.335), (x, 0.045, -0.42)], (0.004, 0.016), "brass_worn", "rect", scale=[0.6, 1.1])
    # on its lid: a lace runner, a metronome, a vase, a picture on a stand
    k.box(-0.5, 0.5, H, H + 0.0025, -0.31, -0.08, "drape_white", r=0)
    with k.at(0.46, H + 0.002, -0.19, turn=-14):
        k.slab([(-0.055, -0.055), (0.055, -0.055), (0.055, 0.055), (-0.055, 0.055)], 0, 0.018, "oak_brown", r=0.003)
        for a, b in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            p = [(a[0] * 0.05, 0.018, a[1] * 0.05), (b[0] * 0.05, 0.018, b[1] * 0.05), (b[0] * 0.018, 0.205, b[1] * 0.018), (a[0] * 0.018, 0.205, a[1] * 0.018)]
            nn = np.cross(np.subtract(p[1], p[0]), np.subtract(p[3], p[0]))
            nn = nn * (1 if nn[0] * (a[0] + b[0]) + nn[2] * (a[1] + b[1]) > 0 else -1)
            k.add(p, [nn] * 4, [(0, 0), (0, 0.1), (0.2, 0.07), (0.2, 0.03)], [(0, 1, 2), (0, 2, 3)], "oak_brown")
        k.lathe([(0.02, 0.205), (0.012, 0.215), (0, 0.225)], "brass_worn", 4)
        k.sweep([(0.004, 0.03, -0.05), (0.022, 0.2, -0.026)], (0.0012, 0.004), "nickel", "rect")
        k.box(0.006, 0.024, 0.12, 0.14, -0.046, -0.034, "brass_worn", r=0.002)
    with k.at(-0.47, H + 0.002, -0.2):
        k.lathe([(0, 0), (0.036, 0), (0.05, 0.05), (0.045, 0.1), (0.024, 0.135), (0.032, 0.16), (0.026, 0.156), (0, 0.13)], "enamel_green", 18, hard=1)
        S.sprigs(k, 0.15, 6 if k.low else 14, 0.24, "leaf_pale", 21)


def piano_stool(k, t=None):
    turned(k, 0, 0, 0.12, 0.42, 0.04, "oak_red", ((0.9, 0), (1.1, 0.1), (0.7, 0.2), (0.9, 0.28), (0.6, 0.34), (0.75, 0.7), (1.1, 0.9), (0.9, 1.0)), 16)
    for q in range(3):
        with k.at(turn=q * 120):
            k.sweep(curve([(0, 0.18, -0.02), (0, 0.17, -0.08), (0, 0.08, -0.15), (0, 0.02, -0.19)], 3), (0.022, 0.015), "oak_red", "rect", scale=np.linspace(1.1, 0.65, 10), worn=0.005)
    k.lathe([(0.014, 0.4), (0.014, 0.45)], "nickel", 10)
    k.lathe([(0, 0.44), (0.15, 0.44), (0.165, 0.45), (0.165, 0.462)], "oak_red", 26)
    k.lathe([(0.163, 0.46), (0.17, 0.472), (0.165, 0.49), (0.12, 0.503), (0, 0.506)], "velour_green", 26, hard=2)


def vogelpik(k, t=None):
    """The pub's own game of darts: a small round target of straw rings in an open cupboard, feathered darts, a slate each side.
    Its middle is at 1.6 m; the line to throw from, a batten with a strip of brass in it, is 2.2 m away."""
    y, m = 1.6, OAK
    k.box(-0.27, 0.27, y - 0.3, y + 0.3, -0.03, 0, m, r=0.004)
    around(k, -0.23, 0.23, y - 0.26, y + 0.26, ((0, 0.0), (0.003, 0.055), (0.03, 0.055), (0.04, 0.045), (0.04, 0.0)), m, z=-0.03)
    plane(k, -0.23, 0.23, y - 0.26, y + 0.26, -0.031, "velour_green")
    with face_out(k, 0, y, -0.03):
        k.lathe([(0.2, 0), (0.2, 0.034), (0.193, 0.042), (0.186, 0.042)], "straw", 40)
        rings = ((0.186, "#e7dec5"), (0.16, "#2a2622"), (0.134, "#e7dec5"), (0.108, "#8f2a20"), (0.082, "#e7dec5"), (0.056, "#2a2622"), (0.03, "#c39a45"), (0.012, "#8f2a20"))
        for i, (r, c) in enumerate(rings):
            q = rings[i + 1][0] if i + 1 < len(rings) else 0.0
            k.lathe([(r, 0.0425), (q, 0.0425)], "board", 40, color=c)
            if not k.low:
                k.sweep([(x, 0.043, z) for x, z in circle(r, 36)], 0.0008, "nickel", sides=3, closed=True)
        for i, (x, z) in enumerate(((0.02, 0.01), (-0.045, 0.06), (0.07, -0.02))):
            with k.at(x, 0.042, z, tilt=5 * (i - 1), roll=4 * i - 3):
                k.lathe([(0, 0), (0.0011, 0), (0.0013, 0.03), (0.0055, 0.038), (0.0065, 0.07), (0.004, 0.085), (0, 0.086)], "seat_ply", 7)
                for q in range(3):
                    b = q * 2.09
                    for d in (1, -1):
                        k.add([(0.002 * math.cos(b), 0.075, 0.002 * math.sin(b)), (0.017 * math.cos(b), 0.1, 0.017 * math.sin(b)), (0.014 * math.cos(b), 0.128, 0.014 * math.sin(b)), (0.002 * math.cos(b), 0.118, 0.002 * math.sin(b))],
                              [(-math.sin(b) * d, 0, math.cos(b) * d)] * 4, [(0, 0)] * 4, [(0, 1, 2), (0, 2, 3)], "paper", ("#b43a2c", "#e9e2cf", "#3d5c86")[i])
    for s in (-1, 1):                                                        # its doors stand open: slates inside
        with k.at(s * 0.27, y, -0.075, turn=-s * 28):
            a, b = sorted((0.0, s * 0.27))
            k.box(a, b, -0.3, 0.3, 0.0, 0.022, m, r=0.004)
            k.box(a + 0.03, b - 0.03, -0.265, 0.265, -0.002, 0.0, "chalkboard", r=0)
            for i in range(0 if k.low else 13):
                x, h = a + 0.055 + (i % 7) * 0.02, 0.17 - 0.09 * (i // 7)
                k.box(x - 0.0015, x + 0.0015, h, h + 0.05 - 0.006 * (i % 3), -0.0026, -0.002, "chalk", r=0)
    k.sweep(curve([(0, y + 0.3, -0.02), (0, y + 0.42, -0.1), (0, y + 0.42, -0.26)], 3), 0.0065, "brass_worn", sides=7)
    k.lathe([(0.075, -0.05), (0.06, -0.015), (0.03, 0.012), (0.014, 0.022), (0, 0.024)], "enamel_green", 18, 0, -0.28, y + 0.41, hard=1)
    k.lathe([(0.0, 0.018), (0.028, 0.008), (0.058, -0.018), (0.0735, -0.05)], "gold_in", 18, 0, -0.28, y + 0.41, hard=1)
    k.ball(0.018, "bulb", 0, y + 0.392, -0.28, 8, 5)
    k.lamp("spot", 0, y + 0.37, -0.28, way=(0, -0.78, 0.62), w=1.1)
    k.box(-0.32, 0.32, 0.0, 0.006, -2.235, -2.19, "oak_dull", r=0)
    k.box(-0.32, 0.32, 0.006, 0.0068, -2.2165, -2.2085, "brass_worn", r=0)


# ---------------------------------------------------------------- the passage
def stair(k, t=None):
    """The stair, where it goes up (the plan's STAIR): oak treads with a runner under brass rods, balusters, a newel with a
    ball; a little gate at its foot stays shut."""
    s = plan.STAIR
    u0, u1, d0, go, up, n = (s[q] for q in ("u0", "u1", "d0", "going", "rise", "n"))
    for i in range(n - 1):
        z, y = d0 + i * go, (i + 1) * up
        a, b = u0 + 0.17, u1 - 0.13
        with finer(k, 0.07):
            for p, q in ((u0 + 0.03, a + 0.003), (b - 0.003, u1)):
                k.box(p, q, y - 0.032, y, z - 0.026, z + go, "oak_red", r=0.007, grain="x")
                k.quad((p, y - up, z), (q - p, 0, 0), (0, up - 0.032, 0), (0, 0, -1), "cream_paint")
        foot, nose = y - up + 0.007, y - 0.034
        line = [(z - 0.005, foot), (z - 0.006, nose), (z - 0.032, y - 0.02), (z - 0.026, y + 0.007), (z + go - 0.005, y + 0.007)] if k.low else [
            (z - 0.004, foot), (z - 0.005, foot + 0.03), (z - 0.006, foot + 0.075), (z - 0.006, nose - 0.012), (z - 0.012, nose), (z - 0.028, nose), (z - 0.034, y - 0.018), (z - 0.03, y + 0.003), (z - 0.02, y + 0.007),
            (z + 0.04, y + 0.007), (z + 0.1, y + 0.007), (z + go - 0.03, y + 0.007), (z + go - 0.005, y + 0.007)]
        red, gold = "#6f1f1d", "#c9a35a"
        strip(k, line, [(a, b, red)] if k.low else [(a, a + 0.02, red), (a + 0.02, a + 0.028, gold), (a + 0.028, (a + b) / 2, red), ((a + b) / 2, b - 0.028, red), (b - 0.028, b - 0.02, gold), (b - 0.02, b, red)], "wool_red")
        if i and not k.low:
            k.sweep([(a - 0.03, y - up + 0.014, z - 0.012), (b + 0.03, y - up + 0.014, z - 0.012)], 0.005, "brass_worn", sides=6)
    # The string along the passage, and the boards under it down to the floor.
    foot, head = d0 - 0.03, d0 + (n - 1) * go
    line = lambda d, off: max(0.0, (d - d0) / go * up + off)
    with k.at(u0 + 0.03, 0, 0, turn=-90):                                        # its x runs to -d
        for a in np.arange(foot, head - 0.01, go * 1.5):
            b = min(head, a + go * 1.5)
            (la, ha), (lb, hb) = ((line(d, -0.06), min(plan.HC - plan.FL, line(d, 0.27))) for d in (a, b))
            k.add([(-a, la, -0.03), (-b, lb, -0.03), (-b, hb, -0.03), (-a, ha, -0.03)], [(0, 0, -1)] * 4, [(a, la), (b, lb), (b, hb), (a, ha)], [(0, 1, 2), (0, 2, 3)], "brown_paint")
        under = lambda d: min(2.72, line(d, -0.05))
        door, n_boards = (3.62, 4.26, 1.66), 34
        for i in range(n_boards // 2 if k.low else n_boards):
            wide = (head - foot - 0.12) / (n_boards // 2 if k.low else n_boards)
            a = foot + 0.12 + i * wide
            b = a + wide
            lo = door[2] + 0.07 if a > door[0] - 0.09 and b < door[1] + 0.09 else 0.1
            cols = [(a, -0.012), (b, -0.012)] if k.low else [(a, -0.007), (a + 0.007, -0.012), ((a + b) / 2, -0.0122), (b - 0.007, -0.012), (b, -0.007)]
            rows = max(1, round((under(a) - lo) / (0.6 if k.low else 0.26))) + (0 if k.low else 1)
            at = [0.0, 1.0] if rows < 2 else [0.0, *(np.linspace(0.06, 1 - 0.05, rows)), 1.0] if not k.low else list(np.linspace(0, 1, rows + 1))
            m = len(at)
            P = [(-x, lo + (under(x) - lo) * v, z) for x, z in cols for v in at]
            N = [(0, 0, -1) if 0 < c < len(cols) - 1 or k.low else ((0.45, 0, -0.9) if c == 0 else (-0.45, 0, -0.9)) for c in range(len(cols)) for _ in at]
            k.add(P, N, [(p[1], x) for (x, _), p in zip([c for c in cols for _ in at], P)], [t for c in range(len(cols) - 1) for j in range(m - 1) for t in ((c * m + j, (c + 1) * m + j, (c + 1) * m + j + 1), (c * m + j, (c + 1) * m + j + 1, c * m + j + 1))], "brown_paint")
        with finer(k, 0.12):
            k.box(-head, -door[1] - 0.06, 0, 0.1, -0.028, 0, "brown_paint", r=0.004)
            k.box(-door[0] + 0.06, -foot, 0, 0.1, -0.028, 0, "brown_paint", r=0.004)
            around(k, -door[1], -door[0], 0.0, door[2], ((0, 0.012), (0, 0.03), (0.012, 0.034), (0.045, 0.028), (0.06, 0.022), (0.06, 0.008)), "brown_paint", sides="lrt")
            framed(k, -door[1] + 0.004, -door[0] - 0.004, 0.012, door[2] - 0.004, "brown_paint", n=1, stile=0.085, foot=0.13, head=0.085, mid=[0.86], z=-0.016)
        knob(k, -door[0] - 0.045, 0.98, -0.016, 0.014, "brass_worn")
        for y in (0.3, 1.36):
            k.sweep([(-door[1] + 0.004, y - 0.035, -0.026), (-door[1] + 0.004, y + 0.035, -0.026)], 0.006, "brass_worn", sides=6)
    up_to = d0 + (plan.HC - plan.FL - 0.27) / up * go
    k.sweep([(u0 + 0.026, line(foot + 0.01, 0.27), foot + 0.01), (u0 + 0.026, line(up_to, 0.27), up_to)], (0.034, 0.011), OAK, "rect", worn=0.006)
    # The newel, the balusters, the rail.
    k.box(u0 - 0.045, u0 + 0.045, 0, 1.16, foot - 0.075, foot + 0.015, OAK, r=0.006)
    k.box(u0 - 0.055, u0 + 0.055, 1.16, 1.18, foot - 0.085, foot + 0.025, OAK, r=0.005)
    k.lathe([(0.03, 0), (0.022, 0.012), (0.045, 0.05), (0.04, 0.085), (0.016, 0.105), (0, 0.108)], "brass_worn", 28, u0, foot - 0.03, 1.18, hard=2)
    top = plan.HC - plan.FL
    for i in range(1, (n - 1) * 2):
        d = d0 + (i - 0.35) * go / 2
        lo, hi = line(d, 0.278), line(d, 0.98)
        if lo > top - 0.05:
            break
        if k.low:
            k.box(u0 + 0.018, u0 + 0.042, lo, min(hi, top + 0.05), d - 0.012, d + 0.012, "cream_paint", r=0, skip="+y -y")
        else:
            turned(k, u0 + 0.03, d, lo, min(hi, top + 0.05), 0.017, "cream_paint", BALUSTER, 12)
    d_top = d0 + (top - 1.0) / up * go
    k.sweep([(u0 + 0.03, line(foot, 1.0) + 0.06, foot), (u0 + 0.03, 1.0 + 0.12, d0 + 0.1), (u0 + 0.03, line(d_top, 1.0), d_top)], (0.024, 0.029), OAK, "rect", worn=0.012)
    k.sweep([(u1 - 0.06, line(d0, 0.95) + 0.1, d0 + 0.1), (u1 - 0.06, line(head, 0.95), head)], 0.019, OAK, sides=10)
    # The gate: three slats low and a bar, a hook in the newel.
    z = foot - 0.03
    for y in (0.16, 0.72):
        k.box(u0 + 0.05, u1 - 0.01, y, y + 0.07, z - 0.014, z + 0.014, OAK, r=0.005)
    for i in range(6):
        x = u0 + 0.12 + i * (u1 - u0 - 0.2) / 5
        with k.at(x, 0, z - 0.014, turn=0):
            k.box(-0.032, 0.032, 0.09, 0.84, -0.016, 0, OAK, r=0.005)
            k.lathe([(0.032, 0), (0.02, 0.02), (0, 0.03)], OAK, 8, 0, -0.008, 0.838)
    k.box(u0 + 0.045, u0 + 0.12, 0.78, 0.8, z - 0.04, z - 0.014, "brass_worn", r=0.003)


def crates(k, t):
    """Wooden crates of bottles, `n` high (plain: no name on them)."""
    for i in range(t["n"]):
        with k.at(0.004 * math.sin(i * 5), i * 0.31, 0.004 * math.cos(i * 3), turn=2.5 * math.sin(i * 2.1)):
            for y0, y1 in ((0.0, 0.085), (0.1, 0.185), (0.2, 0.29)):
                for s in (-1, 1):
                    k.box(-0.285, 0.285, y0, y1, s * 0.19 - 0.007, s * 0.19 + 0.007, "crate", r=0.002)
                    if not (s and y0 == 0.1):
                        k.box(s * 0.285 - 0.007, s * 0.285 + 0.007, y0, y1, -0.183, 0.183, "crate", r=0.002)
            for sx in (-1, 1):
                for sz in (-1, 1):
                    k.box(sx * 0.27 - 0.012, sx * 0.27 + 0.012, 0, 0.29, sz * 0.176 - 0.012, sz * 0.176 + 0.012, "crate", r=0)
            k.box(-0.28, 0.28, 0.012, 0.02, -0.185, 0.185, "crate", r=0)
            if i == t["n"] - 1 or not k.low:
                shown = i == t["n"] - 1
                for q in range(24 if shown else 0):
                    x, z = -0.235 + (q % 6) * 0.094, -0.138 + (q // 6) * 0.092
                    if (q * 7) % 11 == 3:
                        continue
                    if k.low:                                              # only what stands out over its edge
                        k.lathe([(0.031, 0.17), (0.012, 0.2), (0.012, 0.25), (0, 0.25)], "bottle", 10, x, z, color=("#3a2112", "#2c1a0e")[q % 2], hard=0.9)
                        continue
                    S.bottle(k, x, z, 0.02, 0.25, ("#3a2112", "#2c1a0e")[q % 2], 0.34, 0.031, None)
                    k.lathe([(0.0135, 0.246), (0.0135, 0.254), (0, 0.255)], "nickel", 7, x, z)


def hat_stand(k, t=None):
    """A tall rack on the wall: a mirror between hooks, a shelf for hats, a rail and a drip tray for umbrellas."""
    w, m = 0.52, OAK
    framed(k, -w, w, 0.12, 1.98, m, n=1, stile=0.08, foot=0.1, head=0.1, mid=(0.86,), z=-0.032)
    for s in (-1, 1):
        with k.at(s * w, 0, -0.016, turn=s * 90):
            plane(k, -0.016, 0.016, 0.0, 1.98, 0, m, "y")
    around(k, -0.24, 0.24, 1.05, 1.72, ((0, 0.002), (0.006, 0.012), (0.024, 0.012), (0.032, 0)), "brass_worn", z=-0.03)
    plane(k, -0.24, 0.24, 1.05, 1.72, -0.0305, "mirror_old")
    run(k, -w - 0.03, w + 0.03, [(0, 1.95), (0.03, 1.955), (0.05, 1.975), (0.2, 1.985), (0.22, 1.99), (0.22, 2.005), (0, 2.01)], m)
    for s in (-1, 1):
        for y in (1.2, 1.62):
            x = s * 0.4
            with face_out(k, x, y, -0.032):
                k.lathe([(0.026, 0), (0.024, 0.006), (0, 0.009)], "brass_worn", 12)
            k.sweep(curve([(x, y, -0.036), (x, y - 0.03, -0.075), (x, y - 0.01, -0.12), (x, y + 0.03, -0.125)], 3), 0.0062, "brass_worn", sides=7)
            k.ball(0.011, "brass_worn", x, y + 0.036, -0.125, 9, 6)
            k.sweep(curve([(x, y + 0.01, -0.036), (x, y + 0.06, -0.08), (x, y + 0.1, -0.09)], 3), 0.005, "brass_worn", sides=6)
            k.ball(0.009, "brass_worn", x, y + 0.105, -0.09, 8, 5)
    for x, y, c, long, seed in ((-0.4, 1.62, "#3f3a33", 0.98, 5), (0.4, 1.62, "#2b3340", 0.86, 9)):
        with k.at(x, y, -0.045):
            S.coat(k, "wool_grey", c, long, seed)
    with k.at(-0.4, 1.7, -0.13, tilt=-16):                                               # a scarf over the coat, a cap on the shelf
        k.sweep(curve([(-0.06, -0.06, 0.02), (-0.03, 0.0, 0.0), (0.03, 0.0, 0.0), (0.06, -0.08, 0.01), (0.075, -0.4, 0.03)], 3), (0.05, 0.012), "plaid", "rect", worn=0.01)
    with k.at(0.2, 2.01, -0.12):
        k.lathe([(0.12, 0), (0.125, 0.02), (0.12, 0.05), (0.08, 0.075), (0, 0.082)], "wool_grey", 18, hard=2, color="#4f4a42")
        k.slab([(0.1 * math.cos(a), -0.055 - 0.085 * math.sin(a)) for a in np.linspace(0, math.pi, 9)], 0.004, 0.012, "wool_grey", r=0.002, color="#4f4a42")
    for y, z0 in ((0.62, -0.17),):
        k.sweep(curve([(-w + 0.04, y, -0.03), (-w + 0.06, y, -0.15), (0, y, z0), (w - 0.06, y, -0.15), (w - 0.04, y, -0.03)], 4), 0.009, "brass_worn", sides=8)
    k.box(-w + 0.03, w - 0.03, 0.12, 0.15, -0.2, -0.03, "cast_green", r=0.008)
    k.box(-w + 0.05, w - 0.05, 0.1505, 0.151, -0.185, -0.045, "stage_black", r=0)
    with k.at(0.26, 0.15, -0.11, roll=-5):
        k.lathe([(0.0035, 0), (0.0035, 0.06), (0.014, 0.1), (0.024, 0.4), (0.027, 0.6), (0.016, 0.68), (0.008, 0.7)], "wool_grey", 10, color="#20262e", hard=1.5)
        k.sweep(curve([(0, 0.69, 0), (0, 0.78, 0), (0.012, 0.83, 0), (0.045, 0.845, 0), (0.07, 0.815, 0), (0.07, 0.785, 0)], 3), 0.0085, "seat_ply", sides=8)


# ---------------------------------------------------------------- the billiard room
def billiard(k, t=None):
    """The small Flemish billiard table: a hole at either end between two pegs, eight more pegs in a cross in the middle, five
    red balls and five white. Its long side along z."""
    w, L, m, y = 0.62, 1.15, OAK, 0.8
    k.box(-w + 0.1, w - 0.1, y - 0.03, y, -L + 0.1, L - 0.1, "cloth_green", r=0)
    for s in (-1, 1):                                                                # the cushions: cloth inside, oak outside
        with k.at(s * w, 0, 0, turn=s * 90):
            run(k, -L, L, [(-0.075, y - 0.05), (0.0, y - 0.05), (0.004, y - 0.045), (0.004, y + 0.03), (-0.004, y + 0.045), (-0.02, y + 0.048), (-0.075, y + 0.046)], m)
        with k.at(0, 0, s * L, turn=0 if s < 0 else 180):
            run(k, -w + 0.075, w - 0.075, [(-0.075, y - 0.05), (0.0, y - 0.05), (0.004, y - 0.045), (0.004, y + 0.03), (-0.004, y + 0.045), (-0.02, y + 0.048), (-0.075, y + 0.046)], m)
        k.sweep([(s * (w - 0.09), y + 0.028, -L + 0.08), (s * (w - 0.09), y + 0.028, L - 0.08)], (0.018, 0.016), "cloth_green", "rect", worn=0.008)
        k.sweep([(-w + 0.08, y + 0.028, s * (L - 0.09)), (w - 0.08, y + 0.028, s * (L - 0.09))], (0.018, 0.016), "cloth_green", "rect", worn=0.008)
        for i in range(0 if k.low else 7):                                               # sights let into the rail
            with k.at(s * (w - 0.035), y + 0.0465, -0.78 + i * 0.26):
                k.lathe([(0.008, 0), (0, 0.0006)], "ivory", 8)
        # the frame under it
        with k.at(s * (w - 0.05), 0, 0, turn=s * 90):
            framed(k, -L + 0.05, L - 0.05, 0.52, y - 0.05, m, n=4, stile=0.08, foot=0.05, head=0.04)
        with k.at(0, 0, s * (L - 0.05), turn=0 if s < 0 else 180):
            framed(k, -w + 0.05, w - 0.05, 0.52, y - 0.05, m, n=2, stile=0.08, foot=0.05, head=0.04)
            k.box(-0.09, 0.09, 0.56, 0.66, -0.03, 0.0, m, r=0.006)                             # where the balls come back
            k.box(-0.07, 0.07, 0.575, 0.645, -0.0312, -0.03, "stage_black", r=0)
    k.quad((-w + 0.05, 0.52, -L + 0.05), (2 * w - 0.1, 0, 0), (0, 0, 2 * L - 0.1), (0, -1, 0), "stage_black")
    for sx in (-1, 1):
        for z in (-L + 0.15, L - 0.15):
            k.box(sx * (w - 0.13) - 0.065, sx * (w - 0.13) + 0.065, 0.46, 0.56, z - 0.065, z + 0.065, m, r=0.006)
            turned(k, sx * (w - 0.13), z, 0.02, 0.46, 0.062, m, ((0.75, 0), (0.8, 0.04), (0.55, 0.09), (0.7, 0.13), (0.55, 0.17), (0.7, 0.24), (1.0, 0.5), (0.9, 0.68), (0.6, 0.8), (0.9, 0.84), (0.7, 0.88), (1.0, 0.94), (1.0, 1.0)), 20)
            k.lathe([(0, 0), (0.05, 0), (0.05, 0.012), (0.03, 0.02)], "brass_worn", 14, sx * (w - 0.13), z)
    # the holes and the pegs
    for s in (-1, 1):
        z = s * (L - 0.235)
        k.lathe([(0.036, 0.0006), (0, 0.0006)], "stage_black", 20, 0, z, y)
        k.lathe([(0.036, 0.0005), (0.0375, 0.0022), (0.044, 0.002), (0.046, 0.0)], "brass_worn", 22, 0, z, y)
    pegs = [(sx * 0.105, s * (L - 0.235)) for sx in (-1, 1) for s in (-1, 1)] + [(0.0, q) for q in (-0.24, -0.12, 0.12, 0.24)] + [(q, 0.0) for q in (-0.24, -0.12, 0.12, 0.24)]
    for i, (x, z) in enumerate(pegs):
        if k.low:
            k.lathe([(0.013, 0), (0.012, 0.024), (0.022, 0.034), (0, 0.055)], "ivory", 12, x, z, y, hard=1)
            continue
        k.lathe([(0.017, 0), (0.017, 0.006), (0.011, 0.01), (0.011, 0.024), (0.02, 0.028), (0.0215, 0.034), (0.0215, 0.044), (0.018, 0.05), (0.008, 0.054), (0, 0.055)], "ivory", 14, x, z, y, hard=1)
        k.lathe([(0.0218, 0.0345), (0.024, 0.039), (0.0218, 0.0435)], "ivory_red" if i in (0, 2) else "ebony", 14, x, z, y, hard=2)
    for i, (x, z) in enumerate(((-0.36, -0.7), (-0.18, -0.52), (0.33, -0.36), (0.12, -0.62), (0.4, 0.18), (-0.4, 0.42), (-0.14, 0.6), (0.2, 0.5), (0.35, 0.8), (-0.33, 0.12))):
        k.ball(0.0285, "ivory_red" if i % 2 else "ivory", x, y + 0.0285, z, *((14, 6) if k.low else (18, 10)))
    with k.at(-0.18, y + 0.052, -0.18, turn=68):                                                  # a cue laid across, a cube of chalk
        cue(k, 0.0)
    k.box(w - 0.055, w - 0.031, y + 0.047, y + 0.07, -0.5, -0.476, "enamel_blue_deep", r=0.002, color="#3f6d8f")


def cue(k, foot=0.0, long=1.32, dark="ebony"):
    """A cue along +x from its butt."""
    x = [-long / 2, -long / 2 + 0.02, -long / 2 + 0.42, -long / 2 + 0.421, long / 2 - 0.022]
    k.sweep([(x[0], foot, 0), (x[1], foot, 0), (x[2], foot, 0)], 0.0145, dark, sides=9, scale=[0.85, 1.0, 0.86])
    k.sweep([(x[2], foot, 0), (0.1, foot, 0), (x[4], foot, 0)], 0.0145, "pine", sides=9, scale=[0.86, 0.66, 0.44], color="#c9a066")
    k.sweep([(x[4], foot, 0), (long / 2, foot, 0)], 0.0145, "ivory", sides=8, scale=[0.44, 0.42])


def cue_rack(k, t=None):
    """Cues upright in a rack on the wall, a shelf for the balls."""
    m = OAK
    k.box(-0.36, 0.36, 1.56, 1.68, -0.02, 0, m, r=0.005)
    k.box(-0.36, 0.36, 0.38, 0.5, -0.02, 0, m, r=0.005)
    k.box(-0.38, 0.38, 0.36, 0.385, -0.1, 0, m, r=0.006)
    k.box(-0.36, 0.36, 1.6, 1.622, -0.075, 0, m, r=0.005)
    for i in range(6):
        x = -0.3 + i * 0.12
        if i == 3:
            continue
        with k.at(x, 1.045, -0.062, roll=90):
            cue(k, 0.0, 1.3, ("ebony", "oak_red", "ebony", "oak_red", "enamel_green", "ebony")[i])
        k.sweep([(x + 0.018 * math.cos(a), 1.611, -0.075 - 0.018 * math.sin(a)) for a in np.linspace(0, math.pi, 7)], 0.003, "brass_worn", sides=5)
    k.box(-0.3, 0.3, 1.78, 1.8, -0.09, 0, m, r=0.004)
    for i in range(3):
        k.ball(0.0285, ("ivory", "ivory_red", "ivory")[i], -0.1 + i * 0.07, 1.8285, -0.05, 14, 8)
    k.box(0.12, 0.2, 1.8, 1.86, -0.075, -0.02, "enamel_blue_deep", r=0.003)


def counting_frame(k, t=None):
    """Where the score is kept: three wires of wooden beads in a frame on the wall."""
    y, m = 1.62, "oak_red"
    around(k, -0.4, 0.4, y - 0.16, y + 0.16, ((0, 0.0), (0.0, 0.035), (0.004, 0.04), (0.03, 0.04), (0.034, 0.035), (0.034, 0)), m)
    k.box(-0.4, 0.4, y - 0.16, y + 0.16, -0.006, 0, "green_dark", r=0)
    rnd = np.random.default_rng(6)
    for r, c in enumerate((("ivory", "ivory_red"), ("oak_red", "ivory"), ("ebony", "ivory"))):
        h = y + 0.095 - r * 0.095
        k.sweep([(-0.4, h, -0.024), (0.4, h, -0.024)], 0.0016, "nickel", sides=4, caps=False)
        left = int(rnd.integers(4, 12))
        for i in range(0, 20, 5 if k.low else 1):
            x = -0.383 + i * 0.0265 if i < left else 0.383 - (19 - i) * 0.0265
            if k.low:                                                                     # five beads as one rod
                k.sweep([(x, h, -0.024), (x + 0.0265 * 4.6, h, -0.024)], 0.0145, c[i // 5 % 2], sides=10)
                continue
            with k.at(x, h, -0.024, roll=90):
                k.lathe([(0.004, -0.0125), (0.012, -0.009), (0.0165, 0.0), (0.012, 0.009), (0.004, 0.0125)], c[i // 5 % 2], 16, hard=2)


# ---------------------------------------------------------------- the toilet
def wc_high(k, t=None):
    """A pan with a wooden seat, its cistern high on the wall, a chain with a porcelain pull."""
    c = "porcelain"

    def bowl(u, v):
        a = u * 2 * math.pi
        y = 0.02 + 0.37 * v
        s = np.interp(v, [0, 0.12, 0.45, 0.8, 1.0], [0.66, 0.6, 0.56, 0.92, 1.0])
        return 0.178 * s * math.cos(a), y, -0.35 + 0.05 * (1 - v) + 0.235 * s * math.sin(a)
    k.sheet(bowl, 26, 9, c, out=(0, 0.2, -0.33))
    k.slab([(x, z - 0.35) for x, z in circle(0.18, 28, rz=0.238)], 0.385, 0.396, c, r=0.004)
    k.sweep([(x, 0.408, z - 0.35) for x, z in circle(0.148, 28, rz=0.205)], (0.011, 0.034), "oak_red", "rect", closed=True, worn=0.008)
    k.lathe([(0.116, 0.3985), (0, 0.3985)], "ceramic_dark", 22, 0, -0.36, color="#4b5a58")
    k.sweep(curve([(0, 0.33, -0.12), (0, 0.36, -0.05), (0, 0.5, -0.04), (0, 1.86, -0.04)], 3), 0.019, "nickel", sides=10)
    k.box(-0.24, 0.24, 1.86, 2.14, -0.2, -0.01, "enamel_white", r=0.02)
    k.box(-0.25, 0.25, 2.14, 2.17, -0.21, -0.004, "enamel_white", r=0.01)
    for s in (-1, 1):
        k.sweep(curve([(s * 0.17, 1.84, -0.18), (s * 0.17, 1.8, -0.09), (s * 0.17, 1.72, -0.01)], 3), (0.007, 0.012), "cast_green", "rect")
    k.sweep([(0.2, 2.15, -0.12), (0.31, 2.16, -0.12)], (0.006, 0.01), "cast_green", "rect")
    for i in range(0 if k.low else 34):
        with k.at(0.305, 2.145 - i * 0.03, -0.12, turn=90 * (i % 2)):
            k.sweep([(0.0045 * math.cos(a), 0.0165 * math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 9)[:-1]], 0.0014, "brass_worn", sides=3, closed=True)
    if k.low:
        k.sweep([(0.305, 2.15, -0.12), (0.305, 1.12, -0.12)], 0.003, "brass_worn", sides=4)
    k.lathe([(0, 0), (0.014, 0.004), (0.017, 0.03), (0.011, 0.075), (0.006, 0.09), (0, 0.092)], c, 12, 0.305, -0.12, 1.035, hard=2)
    with k.at(0.42, 0.72, 0):                                                               # paper on its roll
        k.box(-0.075, 0.075, 0.06, 0.075, -0.03, 0, "oak_red", r=0.003)
        with k.at(0.055, 0.02, -0.06, roll=90):
            k.lathe([(0.018, 0), (0.05, 0), (0.05, 0.11), (0.018, 0.11)], "paper", 18, color="#e9e4d8")


# ---------------------------------------------------------------- lamps
def globe_pendant(k, t):
    """An opal globe under a brass stem (y 0: the globe's middle). `up`: to the ceiling; `r`: the globe."""
    r, up = t.get("r", 0.125), t["up"]
    k.ball(r, "opal", 0, 0, 0, *((22, 11) if k.low else (26, 14)))
    k.lathe([(r * 0.6, r * 0.88), (r * 0.3, r * 1.2), (0.0085, r * 1.75)] if k.low else [(r * 0.52, r * 0.84), (r * 0.6, r * 0.9), (r * 0.56, r * 1.06), (r * 0.3, r * 1.2), (0.014, r * 1.34), (0.011, r * 1.5), (0.0185, r * 1.62), (0.0085, r * 1.75)], "brass_worn", 20, hard=1)
    k.sweep([(0, r * 1.7, 0), (0, up - 0.03, 0)], 0.0075, "brass_worn", sides=8, caps=False)
    k.ball(0.016, "brass_worn", 0, (r * 1.7 + up) / 2, 0, 10, 6)
    k.lathe([(0.012, up - 0.075), (0.03, up - 0.06), (0.058, up - 0.025), (0.066, up), (0, up)], "brass_worn", 20, hard=1)
    k.lamp("globe", 0, 0, 0, w=t.get("w", 1.6))


def chandelier(k, t):
    """A brass crown of five arms with opal tulips (y 0: the tulips' feet). `up`: to the ceiling."""
    up, m = t["up"], "brass_worn"
    k.lathe([(0, -0.17), (0.016, -0.16), (0.022, -0.14), (0.01, -0.12), (0.03, -0.1), (0.06, -0.055), (0.062, -0.03), (0.035, 0.0), (0.018, 0.03), (0.024, 0.06), (0.014, 0.1), (0.011, 0.2), (0.022, 0.22), (0.011, 0.24)], m, 22, hard=2)
    k.sweep([(0, 0.2, 0), (0, up - 0.02, 0)], 0.008, m, sides=8, caps=False)
    k.lathe([(0.012, up - 0.08), (0.032, up - 0.06), (0.066, up - 0.02), (0.075, up), (0, up)], m, 22, hard=1)
    for q in range(5):
        with k.at(turn=q * 72 + 10):
            k.sweep(curve([(0, -0.03, -0.05), (0, -0.115, -0.15), (0, -0.095, -0.27), (0, -0.03, -0.33), (0, 0.0, -0.335)], 1 if k.low else 3), 0.0068, m, sides=7)
            if not k.low:
                k.sweep(curve([(0, -0.06, -0.09), (0, 0.01, -0.12), (0, 0.045, -0.085), (0, 0.02, -0.06)], 3), 0.004, m, sides=5)
                k.lathe([(0.008, -0.02), (0.03, -0.004), (0.034, 0.004), (0.012, 0.01), (0.013, 0.03)], m, 14, 0, -0.335, hard=2)
            k.lathe([(0.022, 0.02), (0.045, 0.05), (0.055, 0.09), (0.062, 0.125), (0.072, 0.14)], "opal_amber", 18, 0, -0.335, hard=2)
            k.lathe([(0.0715, 0.14), (0.061, 0.125), (0.054, 0.09), (0.044, 0.05), (0, 0.03)], "opal", 18, 0, -0.335, hard=2)
            k.lamp("shade", 0, 0.115, -0.335, w=1.25)


def dome_lamp(k, t):
    """An enamelled dome on a brass rod (y 0: its rim). `up`: to the ceiling; `mat`: its outside."""
    r, up, m = t.get("r", 0.17), t["up"], t.get("mat", "enamel_green")
    out = [(r, 0.0), (r * 0.985, 0.016), (r * 0.9, 0.055), (r * 0.66, 0.1), (r * 0.36, 0.128), (r * 0.25, 0.14), (r * 0.24, 0.175)]
    k.lathe([(r + 0.004, -0.004), (r + 0.007, 0.0), (r + 0.003, 0.006)], "brass_worn", 28, hard=2)
    k.lathe(out, m, 28, hard=0.9)
    k.lathe([(a * 0.985, b - 0.002) for a, b in out[-2::-1]], "enamel_white", 28, hard=0.9)
    k.lathe([(r * 0.26, 0.17), (r * 0.27, 0.185), (0.016, 0.21), (0.009, 0.22)], "brass_worn", 18, hard=1)
    k.ball(0.032, "bulb", 0, 0.058, 0, 12, 8)
    k.lamp("pendant", 0, 0.05, 0, r=r, w=t.get("w", 1))
    k.sweep([(0, 0.21, 0), (0, up - 0.02, 0)], 0.0065, "brass_worn", sides=7, caps=False)
    k.lathe([(0.011, up - 0.05), (0.04, up - 0.02), (0.045, up), (0, up)], "brass_worn", 18, hard=1)


def billiard_lamp(k, t):
    """Three green shades on a brass bar over the billiard table (y 0: their rims), hung by two rods. The bar runs along z."""
    up, m = t["up"], "brass_worn"
    k.sweep([(0, 0.3, -0.72), (0, 0.3, 0.72)], 0.0115, m, sides=10)
    for s in (-1, 1):
        k.ball(0.021, m, 0, 0.3, s * 0.73, 12, 7)
        k.sweep([(0, 0.3, s * 0.36), (0, up, s * 0.36)], 0.007, m, sides=7, caps=False)
        k.lathe([(0.011, up - 0.04), (0.04, up - 0.015), (0.045, up), (0, up)], m, 16, 0, s * 0.36, hard=1)
        k.sweep(curve([(0, 0.31, s * 0.34), (0, 0.4, s * 0.25), (0, 0.42, s * 0.12), (0, 0.33, s * 0.02)], 3), 0.005, m, sides=6)
    r = 0.175
    out = [(r, 0.0), (r * 0.97, 0.02), (r * 0.8, 0.075), (r * 0.5, 0.125), (r * 0.3, 0.145), (r * 0.27, 0.17)]
    for z in (-0.52, 0.0, 0.52):
        k.lathe([(r + 0.003, -0.004), (r + 0.007, 0.0), (r + 0.003, 0.006)], m, 28, 0, z, hard=2)
        k.lathe(out, "enamel_green", 28, 0, z, hard=0.9)
        k.lathe([(a * 0.985, b - 0.002) for a, b in out[::-1]], "enamel_white", 28, 0, z, hard=0.9)
        k.lathe([(r * 0.29, 0.168), (0.03, 0.19), (0.013, 0.2), (0.012, 0.3)], m, 16, 0, z, hard=1)
        k.ball(0.03, "bulb", 0, 0.06, z, 12, 8)
        k.lamp("pendant", 0, 0.05, z, r=r, w=1.5)


def wall_arm(k, t=None):
    """A brass arm from the wall with an opal tulip (y 0: its rose). `w`: how bright."""
    m = "brass_worn"
    with face_out(k, 0, 0, 0):
        k.lathe([(0.05, 0), (0.016, 0.024), (0, 0.026)] if k.low else [(0.05, 0), (0.05, 0.008), (0.03, 0.016), (0.016, 0.024), (0, 0.026)], m, 20, hard=1)
    k.sweep(curve([(0, 0, -0.02), (0, -0.045, -0.07), (0, -0.03, -0.14), (0, 0.03, -0.165), (0, 0.05, -0.165)], 1 if k.low else 3), 0.0065, m, sides=8)
    if not k.low:
        k.lathe([(0.008, 0.035), (0.032, 0.05), (0.036, 0.057), (0.013, 0.062), (0.013, 0.08)], m, 16, 0, -0.165, hard=2)
    some = slice(None, None, 2 if k.low else 1)
    k.lathe([(0.024, 0.07), (0.047, 0.1), (0.056, 0.14), (0.062, 0.175), (0.075, 0.19)][some], "opal_amber", 18, 0, -0.165, hard=2)
    k.lathe([(0.0745, 0.19), (0.061, 0.175), (0.055, 0.14), (0.046, 0.1), (0, 0.08)][some], "opal", 18, 0, -0.165, hard=2)
    k.lamp("shade", 0, 0.165, -0.165, w=(t or {}).get("w", 1.1))


def lantern(k, t):
    """The passage's lantern: six sides of amber glass in brass, under a little crown (y 0: its foot). `up`: to the ceiling."""
    up, m, n, r = t["up"], "brass_worn", 6, 0.105
    ring = [(r * math.cos(q * math.pi / 3), r * math.sin(q * math.pi / 3)) for q in range(n)]
    k.slab([(x * 1.08, z * 1.08) for x, z in ring], 0, 0.012, m, r=0.003)
    k.lathe([(0, -0.03), (0.012, -0.022), (0.02, 0.0)], m, 12, hard=2)
    for i, (x, z) in enumerate(ring):
        k.sweep([(x, 0.012, z), (x, 0.24, z)], 0.0055, m, sides=5, caps=False)
        X, Z = ring[(i + 1) % n]
        nx, nz = (x + X) / 2, (z + Z) / 2
        for s in (1, -1):
            k.add([(x, 0.012, z), (X, 0.012, Z), (X, 0.24, Z), (x, 0.24, z)], [(s * nx, 0, s * nz)] * 4, [(0, 0), (0.1, 0), (0.1, 0.2), (0, 0.2)], [(0, 1, 2), (0, 2, 3)], "opal_amber")
        k.add([(x * 1.12, 0.24, z * 1.12), (X * 1.12, 0.24, Z * 1.12), (X * 0.3, 0.33, Z * 0.3), (x * 0.3, 0.33, z * 0.3)], [(nx, 0.09, nz)] * 4, [(0, 0), (0.1, 0), (0.07, 0.1), (0.03, 0.1)], [(0, 1, 2), (0, 2, 3)], m)
    k.lathe([(0.035, 0.325), (0.04, 0.34), (0.03, 0.36), (0.01, 0.375), (0.006, 0.4)], m, 12, hard=1)
    for i in range(3 if k.low else int((up - 0.4) / 0.032)):
        with k.at(0, 0.41 + i * ((up - 0.4) / 3 if k.low else 0.032), 0, turn=90 * (i % 2)):
            k.sweep([(0.0075 * math.cos(a), 0.019 * math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 9)[:-1]], 0.0022, m, sides=4, closed=True)
    k.lathe([(0.011, up - 0.05), (0.04, up - 0.02), (0.045, up), (0, up)], m, 16, hard=1)
    k.lamp("globe", 0, 0.13, 0, w=t.get("w", 3.0))


# ---------------------------------------------------------------- on the walls and the shelves
def tray(k, t):
    """A round enamel tray on the wall: a painted middle (`pic`, its tile on the sheet the page paints) in rings of colour."""
    r = t.get("r", 0.16)
    a, b, c = t.get("colors", ("enamel_red", "enamel_cream", "enamel_green"))
    painted = "pic" in t and not k.low
    with face_out(k, 0, 0, 0):
        k.lathe([(r * 0.9, 0), (r, 0.014), (r * 1.02, 0.026), (r * 0.995, 0.026), (r * 0.93, 0.012)], a, 34, hard=1)
        k.lathe([(r * 0.93, 0.0122), (r * 0.7, 0.0085)], a, 34)
        k.lathe([(r * 0.7, 0.0087), (r * 0.62, 0.0087)], "brass_bright", 34)
        if not painted:
            k.lathe([(r * 0.62, 0.0088), (r * 0.26, 0.0088)], b, 30)
            k.lathe([(r * 0.26, 0.0089), (0, 0.0089)], c, 22)
    if painted:
        i, n, side = t["pic"], 34, 0.121
        u, v = (i % 4) / 4 + 0.125, 1 - (i // 4 + 0.5) / 4
        ring = [(math.cos(q), math.sin(q)) for q in np.arange(n) / n * 2 * math.pi]
        k.add([(0, 0, -0.0088), *[(x * r * 0.625, y * r * 0.625, -0.0088) for x, y in ring]], [(0, 0, -1)] * (n + 1), [(u, v), *[(u + side * x, v + side * y) for x, y in ring]], [(0, 1 + q, 1 + (q + 1) % n) for q in range(n)], "canvas", raw=True)


def horn(k, t=None):
    """A brass horn on the wall, from the village band."""
    m = "brass_bright"
    path = [(0.11 * math.cos(a), 0.11 * math.sin(a), -0.05 + 0.012 * a / 6.28) for a in np.linspace(-2.3, 2.5 * math.pi, 34)]
    k.sweep(path, 0.0085, m, sides=9, scale=np.linspace(0.75, 1.4, 34))
    k.sweep(curve([path[-1], (-0.05, 0.12, -0.05), (-0.16, 0.115, -0.055), (-0.23, 0.08, -0.07)], 4), 0.012, m, sides=12, scale=np.linspace(1.0, 2.1, 13))
    with k.at(-0.225, 0.082, -0.069, roll=62, tilt=-18):
        k.lathe([(0.025, 0), (0.032, 0.03), (0.055, 0.07), (0.095, 0.1), (0.1, 0.103), (0.092, 0.102), (0.05, 0.072), (0.026, 0.03)], m, 26, hard=2)
    k.sweep([path[0], (path[0][0] - 0.05, path[0][1] - 0.05, -0.05)], 0.007, m, sides=8, scale=[0.9, 1.4])
    for s in (-0.03, 0.0, 0.03):
        k.lathe([(0.011, -0.035), (0.011, 0.035), (0.004, 0.036), (0.004, 0.05), (0.008, 0.052), (0, 0.055)], "nickel", 9, s, -0.05, 0.0)
    k.sweep([(0, 0.13, -0.05), (0, 0.17, 0)], 0.003, "blacklead", sides=4)


def cup_prize(k, h=0.2, mat="nickel"):
    """A prize cup on a black foot, from the club that plays here. No name on it."""
    s = h / 0.2
    k.lathe([(0, 0), (0.034 * s, 0), (0.034 * s, 0.028 * s), (0.03 * s, 0.032 * s), (0, 0.032 * s)], "ebony", 16)
    k.lathe([(r * s, y * s) for r, y in ((0.026, 0.032), (0.014, 0.045), (0.007, 0.065), (0.012, 0.075), (0.007, 0.082), (0.03, 0.1), (0.046, 0.135), (0.05, 0.18), (0.054, 0.19), (0.047, 0.188), (0.04, 0.13), (0, 0.105))], mat, 20, hard=1)
    for q in (-1, 1):
        k.sweep(curve([(q * 0.047 * s, 0.165 * s, 0), (q * 0.08 * s, 0.175 * s, 0), (q * 0.075 * s, 0.125 * s, 0), (q * 0.038 * s, 0.112 * s, 0)], 3), 0.0038 * s, mat, sides=6)


def pigeon_clock(k):
    """The pigeon club's clock: a small oak case with a brass handle, a dial with strokes in its lid."""
    k.box(-0.11, 0.11, 0, 0.15, -0.07, 0.07, "oak_red", r=0.006)
    with k.at(0, 0.076, -0.0705):
        dial(k, 0.045, 7.4)
    k.sweep(curve([(-0.06, 0.15, 0), (-0.05, 0.185, 0), (0.05, 0.185, 0), (0.06, 0.15, 0)], 4), 0.005, "brass_worn", sides=7)
    for x in (-0.09, 0.09):
        k.box(x - 0.012, x + 0.012, 0.1, 0.155, -0.074, -0.07, "brass_worn", r=0.002)


def plate_rail(k, t):
    """A narrow shelf high on the wall (y 0 its top), `long` metres, with plates, jugs, cups: `seed` picks them."""
    w, rnd = t["long"] / 2, np.random.default_rng(t.get("seed", 1))
    run(k, -w, w, [(0, -0.075), (0.012, -0.07), (0.02, -0.045), (0.05, -0.03), (0.095, -0.026), (0.125, -0.022), (0.128, -0.012), (0.122, -0.002), (0.105, 0.0), (0.1, -0.004), (0.095, 0.0), (0, 0.0)], "oak_dull")
    x, last = -w + 0.14, ""
    while x < w - 0.12:
        kind = str(rnd.choice([q for q in ("plate", "jug", "cup", "blue", "kettle", "clock", "mug") if q != last]))
        last = kind
        if kind in ("plate", "blue"):
            r = float(rnd.uniform(0.09, 0.125))
            with k.at(x, r * 0.985, -0.055, tilt=-90 + 13):
                mat = "pewter" if kind == "plate" else "porcelain"
                k.lathe([(0, 0), (r * 0.62, 0), (r * 0.72, 0.01), (r, 0.016), (r, 0.02), (r * 0.72, 0.0135), (0, 0.005)], mat, 26, hard=1)
                if kind == "blue":
                    k.lathe([(r * 0.95, 0.0195), (r * 0.8, 0.0158)], "enamel_blue_deep", 26)
                    k.lathe([(r * 0.3, 0.0066), (0, 0.0056)], "enamel_blue_deep", 16)
            step = r
        else:
            with k.at(x, 0, -0.062, turn=float(rnd.uniform(-60, 60))):
                if kind == "jug":
                    jug(k, float(rnd.uniform(0.15, 0.22)))
                elif kind == "cup":
                    cup_prize(k, float(rnd.uniform(0.15, 0.2)), "nickel" if rnd.random() < 0.6 else "brass_bright")
                elif kind == "kettle":
                    with k.at(s=0.6):
                        kettle(k, "copper")
                elif kind == "mug":
                    k.lathe([(0, 0), (0.042, 0), (0.044, 0.01), (0.04, 0.1), (0.043, 0.112), (0.036, 0.11), (0, 0.09)], "pewter", 16, hard=1)
                    k.sweep(curve([(0.04, 0.09, 0), (0.075, 0.088, 0), (0.078, 0.04, 0), (0.041, 0.022, 0)], 3), 0.0055, "pewter", sides=6)
            if kind == "clock":
                with k.at(x, 0, -0.06):
                    with k.at(s=0.82):
                        pigeon_clock(k)
            step = {"jug": 0.08, "cup": 0.09, "kettle": 0.11, "clock": 0.11, "mug": 0.07}[kind]
        x += step + float(rnd.uniform(0.1, 0.24))


def hook_rail(k, t):
    """A board of brass hooks, `long` metres (y 0 its middle), `coats`: which hooks have one."""
    w = t["long"] / 2
    k.box(-w, w, -0.05, 0.05, -0.02, 0, "oak_dull", r=0.006)
    n = max(2, round(2 * w / 0.2))
    for i in range(n):
        x = -w + (i + 0.5) * 2 * w / n
        k.sweep(curve([(x, -0.02, -0.02), (x, -0.045, -0.055), (x, -0.025, -0.09), (x, 0.005, -0.092)], 3), 0.0055, "brass_worn", sides=7)
        k.ball(0.0095, "brass_worn", x, 0.01, -0.092, 8, 5)
        k.sweep(curve([(x, 0.02, -0.02), (x, 0.045, -0.05), (x, 0.075, -0.06)], 3), 0.0045, "brass_worn", sides=6)
        k.ball(0.0085, "brass_worn", x, 0.08, -0.06, 8, 5)
        if i in t.get("coats", ()):
            with k.at(x, -0.01, -0.03):
                S.coat(k, "wool_grey", ("#3b3a36", "#57412f", "#2e3d38", "#5d2a24", "#39404e")[i % 5], 0.78 + 0.07 * (i % 3), 40 + i)


def table_set(k, t):
    """What people left on a table (y 0: its top). `set`: which."""
    n = t["set"]
    if n == 0:
        for x, z, a in ((-0.2, 0.07, 10), (0.18, -0.08, -14)):
            beer_mat(k, x, z, 0, a, "#c9b894" if x < 0 else "#b7c2a8")
            glass_of(k, x, z, 0.002, "amber", 0.9 if x < 0 else 0.5)
        k.lathe([(0, 0), (0.045, 0), (0.07, 0.028), (0.073, 0.036), (0.067, 0.036), (0.042, 0.01), (0, 0.008)], "stoneware", 18, 0.0, 0.05)
        for i in range(0 if k.low else 22):
            a, r = i * 2.4, 0.048 * math.sqrt(i / 22)
            k.ball(0.009, "nuts", r * math.cos(a), 0.024 + 0.012 * (1 - r / 0.05), 0.05 + r * math.sin(a), 6, 4, color=("#a06a35", "#8a5629")[i % 2], squash=0.8)
    elif n == 1:
        cards(k, [(0.05, 0.02, 20, True, True), (0.0, -0.03, -30, True, False), (-0.05, 0.03, 70, True, True), (0.17, 0.05, 5, False, 0), (0.172, 0.052, 9, False, 0), (0.17, 0.049, 2, False, 0), (-0.23, 0.02, 94, False, 0), (-0.232, -0.01, 82, False, 0), (0.27, -0.09, 88, False, 0), (0.272, -0.11, 100, False, 0)], 0.0)
        beer_mat(k, -0.3, -0.14, 0, 30)
        glass_of(k, -0.3, -0.14, 0.002, "amber", 0.65)
        beer_mat(k, 0.3, 0.16, 0, -8, "#b7c2a8")
        glass_of(k, 0.3, 0.16, 0.002, "tea", 0.8)
    elif n == 2:
        coffee(k, -0.17, -0.05, 0, 25)
        coffee(k, 0.19, 0.06, 0, 200)
        k.lathe([(0, 0), (0.032, 0), (0.036, 0.05), (0.034, 0.05), (0.03, 0.012), (0, 0.01)], "porcelain", 16, 0.02, 0.09)
        for i in range(0 if k.low else 7):
            with k.at(0.02 + 0.012 * math.cos(i * 2.4), 0.034 + 0.004 * (i % 3), 0.09 + 0.012 * math.sin(i * 2.4), turn=i * 31):
                k.box(-0.0075, 0.0075, 0, 0.011, -0.006, 0.006, "porcelain", r=0.001)
    elif n == 3:
        S.bottle(k, 0.0, 0.03, 0, 0.27, "#1f3b22", 0.36, 0.037)                        # a candle in a bottle, wax down its neck
        candle(k, 0.0, 0.03, 0.262, 0.09, 0.0125)
        for i in range(0 if k.low else 7):
            a, h = i * 0.95, 0.06 + 0.05 * ((i * 3) % 4) / 3
            k.sweep([(0.0145 * math.cos(a), 0.27, 0.03 + 0.0145 * math.sin(a)), (0.0165 * math.cos(a), 0.262 - h * 0.6, 0.03 + 0.0165 * math.sin(a)), (0.021 * math.cos(a), 0.262 - h, 0.03 + 0.021 * math.sin(a))], 0.0038, "wax", sides=5, scale=[0.8, 1.0, 1.35])
        beer_mat(k, -0.22, -0.06, 0, 16)
        glass_of(k, -0.22, -0.06, 0.002, "amber", 0.35)
        with k.at(0.23, 0, 0.04, turn=-20):                                                  # a folded paper: columns of grey, nothing to read
            k.box(-0.1, 0.1, 0, 0.007, -0.14, 0.14, "paper", r=0.002)
            for c in range(0 if k.low else 3):
                for r in range(12):
                    if c == 1 and r < 5:
                        continue
                    k.box(-0.088 + c * 0.061, -0.036 + c * 0.061, 0.007, 0.0073, -0.125 + r * 0.0205, -0.1135 + r * 0.0205, "paper_grey", r=0)
            if not k.low:
                k.box(-0.027, 0.025, 0.007, 0.0073, -0.125, -0.032, "paper_grey", r=0, color="#7d776b")
        with k.at(0.2, 0.009, 0.1, turn=40):                                                   # and a pair of glasses on it
            for s in (-1, 1):
                k.sweep([(s * 0.032 + 0.021 * math.cos(a), 0.018 + 0.016 * math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 13)[:-1]], 0.0013, "brass_worn", sides=4, closed=True)
                k.sweep([(s * 0.053, 0.02, 0), (s * 0.05, 0.012, 0.11)], 0.0014, "brass_worn", sides=4)
            k.sweep([(-0.011, 0.02, 0), (0, 0.024, 0), (0.011, 0.02, 0)], 0.0013, "brass_worn", sides=4)
    elif n == 5:
        dominoes(k)
        coffee(k, -0.3, -0.13, 0, 30)
        coffee(k, 0.31, 0.14, 0, 190)
    elif n == 4:
        k.lathe([(0, 0), (0.04, 0), (0.048, 0.06), (0.03, 0.11), (0.032, 0.14), (0.026, 0.135), (0, 0.1)], "stoneware_blue", 16, 0, 0, hard=1)
        S.sprigs(k, 0.12, 5 if k.low else 12, 0.17, "leaf_pale", 31)
        coffee(k, 0.17, 0.09, 0, 120)
        with k.at(-0.19, 0, 0.02, turn=33):                                                      # tart on a plate, a fork
            k.lathe([(0, 0), (0.06, 0), (0.09, 0.012), (0.092, 0.015), (0.058, 0.005), (0, 0.004)], "porcelain", 22)
            k.slab([(-0.03, -0.045), (0.035, -0.045), (0.0, 0.055)], 0.005, 0.03, "biscuit", r=0.004, color="#c78d49")
            k.slab([(-0.026, -0.04), (0.031, -0.04), (0.0, 0.045)], 0.03, 0.036, "wax", r=0.003, color="#8e2f22")


def dominoes(k, n=11):
    """A game of dominoes on the table: a line that turns twice, a few still standing before each player."""
    spots = [(-0.17, 0.05, 90), (-0.12, 0.05, 90), (-0.07, 0.05, 90), (-0.035, 0.036, 0), (-0.035, -0.014, 0), (0.0, -0.03, 90), (0.05, -0.03, 90), (0.1, -0.03, 90)]
    for i, (x, z, turn) in enumerate(spots):
        with k.at(x, 0, z, turn=turn):
            k.box(-0.0115, 0.0115, 0, 0.0065, -0.0235, 0.0235, "ivory", r=0.0015)
            k.box(-0.009, 0.009, 0.0065, 0.0068, -0.0006, 0.0006, "ebony", r=0)
            for h, m in () if k.low else ((-0.012, 1 + i * 5 % 4), (0.012, 1 + (i * 3 + 2) % 4)):
                for px, pz in {1: ((0, 0),), 2: ((-0.005, -0.005), (0.005, 0.005)), 3: ((0, 0), (-0.005, -0.005), (0.005, 0.005)), 4: ((-0.005, -0.005), (0.005, 0.005), (0.005, -0.005), (-0.005, 0.005))}[m]:
                    k.slab([(px + 0.0017 * math.cos(a), h + pz + 0.0017 * math.sin(a)) for a in np.arange(6) * math.pi / 3], 0.0065, 0.0068, "ebony", r=0, under=False)
    for s in (-1, 1):
        for i in range(4):
            with k.at(-0.05 * s + i * 0.026, 0, s * 0.2, turn=4 * math.sin(i * 3)):
                k.box(-0.0115, 0.0115, 0, 0.047, -0.0033, 0.0033, "ivory", r=0.0015)


def sill_pots(k, t):
    """Plants on a window sill (y 0 its top), at `at` along it: a mother-in-law's tongue, a geranium, an aspidistra."""
    for i, x in enumerate(t["at"]):
        kind, rnd = (i + t.get("seed", 1)) % 3, np.random.default_rng(t.get("seed", 1) * 7 + i)
        with k.at(x, 0, -0.005, turn=float(rnd.uniform(0, 360))):
            c, m = (("#a5613f", "terracotta"), ("#efe9da", "porcelain"), ("#235240", "enamel_green"))[(kind + i) % 3]
            k.lathe([(0, 0), (0.044, 0), (0.05, 0.006), (0.064, 0.1), (0.069, 0.1), (0.07, 0.12), (0.062, 0.12), (0.058, 0.1), (0, 0.1)], m, 18, color=c, hard=0.9)
            k.lathe([(0.06, 0.103), (0, 0.108)], "soil", 12)
            if kind == 0:                                              # stiff upright leaves, banded pale at their edge
                for j in range(0 if k.low else 10):
                    a, r, s = j * 2.4, 0.008 + 0.026 * (j / 10), 0.09 + 0.012 * j
                    blade(k, (r * math.cos(a), 0.1, r * math.sin(a)), (s * math.cos(a + 0.4), 1, s * math.sin(a + 0.4)), float(rnd.uniform(0.19, 0.35)), 0.042, "leaf_broad", droop=0.0, fold=0.45, color=("#3f5f42", "#4a6b49")[j % 2], edge="#a9a566", tip=5)
                for j in range(5 if k.low else 0):
                    a, r = j * 2.4, 0.01 + 0.03 * (j / 11)
                    k.leaf((r * math.cos(a), 0.1, r * math.sin(a)), (0.16 * math.cos(a), 1, 0.16 * math.sin(a)), float(rnd.uniform(0.2, 0.36)), "leaf" if j % 2 else "leaf_pale", droop=0.02, wide=0.085, color="#476848" if j % 2 else "#8c9a5c")
            elif kind == 1:                                            # a geranium
                S.sprigs(k, 0.11, 6 if k.low else 15, 0.2, "leaf", int(rnd.integers(99)))
                for j in range(2 if k.low else 5):
                    a, h = j * 2.2, 0.27 + 0.05 * math.sin(j * 5)
                    p = np.array([0.055 * math.cos(a), h, 0.055 * math.sin(a)])
                    k.sweep([(0.01 * math.cos(a), 0.1, 0.01 * math.sin(a)), p], 0.0017, "leaf_pale", sides=3, caps=False)
                    for q in range(1 if k.low else 9):
                        k.ball(0.0115 if not k.low else 0.022, "petal", *(p + 0.017 * np.array([math.cos(q * 2.4) * (q > 0), 0.4 * math.sin(q * 1.7) + 0.3, math.sin(q * 2.4) * (q > 0)])), 5, 3, color=("#b3261f", "#c23a2c")[q % 2])
            else:                                                      # broad leaves that bow over
                for j in range(0 if k.low else 13):
                    a, s = j * 2.4 + float(rnd.uniform(-0.3, 0.3)), 0.25 + 0.05 * j
                    blade(k, (0.014 * math.cos(a), 0.095, 0.014 * math.sin(a)), (s * math.cos(a), 1, s * math.sin(a)), float(rnd.uniform(0.2, 0.31)), 0.066, "leaf_broad", droop=0.35 + 0.05 * j, color=("#2f5330", "#3b6338", "#345a33")[j % 3])
                for j in range(6 if k.low else 0):
                    a = j * 2.4 + rnd.uniform(-0.3, 0.3)
                    k.leaf((0.012 * math.cos(a), 0.1, 0.012 * math.sin(a)), (0.45 * math.cos(a), 1, 0.45 * math.sin(a)), float(rnd.uniform(0.2, 0.31)), "leaf", droop=0.75, wide=0.15, color="#2f5330" if j % 2 else "#3b6338")


def rug(k, t):
    """A worn carpet under the card table: a border, lozenges down its middle, a fringe at both ends."""
    w, d = t["w"] / 2, t["h"] / 2
    red, gold, navy, rust = "#5c2320", "#c0a468", "#25303f", "#a8432f"
    k.box(-w, w, 0, 0.005, -d, d, "wool_red", r=0, color=red, skip="+y -y")

    def lozenge(s):
        def where(p):
            a, b = 0.27 * s, 0.42 * s
            x = np.min([np.abs(p[:, 0] - i * w * 0.52) for i in (-1, 0, 1)], axis=0) / a
            z = np.abs(p[:, 2]) / b
            return 1 - np.maximum(x + 0.887 * z, z + 0.844 * x)
        return where

    def flower(at, r):
        def where(p):
            out = np.full(len(p), -1.0)
            for x, z in at:
                q = np.hypot(p[:, 0] - x, p[:, 2] - z)
                out = np.maximum(out, r * (0.75 + 0.25 * np.cos(4 * np.arctan2(p[:, 2] - z, p[:, 0] - x))) - q)
            return out
        return where
    n, m = 12, round((2 * d - 0.36) / 0.145)
    spots = [(-w + 0.12 + i * (2 * w - 0.24) / (n - 1), z) for i in range(n) for z in (-d + 0.12, d - 0.12)] + [(x, -d + 0.12 + i * (2 * d - 0.24) / m) for i in range(1, m) for x in (-w + 0.12, w - 0.12)]
    rings_ = [(0.035, 0.05, gold), (0.05, 0.19, navy), (0.19, 0.205, gold)]
    paints = [(flower(spots[::2], 0.037), rust), (flower(spots[1::2], 0.037), gold)] + [(lozenge(s), c) for s, c in ((0.2, gold), (0.36, navy), (0.68, "#8f3a28"), (0.78, gold), (1.0, navy))]
    net = [sorted({p[i] + e for p in spots for e in (-0.026, 0, 0.026)} | ({s * w * 0.52 for s in (-1, 0, 1)} if i == 0 else {0.0})) for i in (0, 1)]
    inlay(k, (w, d), 0.005, rings_, "wool_red", red, *(() if k.low else (paints, 0.12, net)))
    if k.low:
        return
    for s in (-1, 1):
        for i in range(int(2 * d / 0.024)):
            z = -d + 0.012 + i * 0.024
            k.box(s * w, s * (w + 0.045), 0, 0.0025, z - 0.005, z + 0.005, "straw", r=0, color="#b9ab8c", skip="-y")


def drapes(k, t):
    """A window's curtains by rings on a brass rod: `w` wide, the rod `h` over y 0 (their hem). `parts`: [from, to (shares of the
    width), folds, tied to which side (-1, 0, 1)], hung `off` the wall; within the window's hole (`off` below 0) the rod goes
    from side to side, 5 cm past the cloth. `back`: their outer edges turn back to the wall, and no sun falls past them."""
    w, h, off, mat = t["w"], t["h"], t.get("off", 0.07), t.get("mat", "drape")
    rod(k, -w / 2 - 0.05, w / 2 + 0.05, h, -off, 0.0085, ends="cups" if off < 0 else "balls")
    for i, (a, b, folds, tie) in enumerate(t["parts"]):
        x0, x1 = (a - 0.5) * w, (b - 0.5) * w
        if not tie:
            rings(k, curtain(k, x0, x1, 0.0, h - 0.019, -off, mat, folds, t.get("seed", 1) + i), h, -off)
            continue
        path = [(x0, -off), (x1, -off)] if tie <= 0 else [(x1, -off), (x0, -off)]
        rows = 8 if k.low and t.get("back") else 12
        edge = cloth(k, path, 0.0, h - 0.019, mat, folds, 0.026, tie=(t.get("tie", 0.42) * h, 0.42), seed=t.get("seed", 1) + i, rows=rows, a_fold=6 if k.low else 8)
        rings(k, np.linspace(x0 + 0.01, x1 - 0.01, folds + 1), h, -off)
        if t.get("back"):
            def turned(u, v, wall=path[0][0], s=1 if tie > 0 else -1, edge=edge, p=t.get("seed", 1) + 2.1 * i):
                x, y, z = edge(0, v)
                fold = (0.35 + 0.65 * min(1.0, v * 3)) * (0.012 * math.sin(u * 15 + p + 0.6 * v) + 0.005 * math.sin(u * 31 + p - v))
                return wall + (x - wall) * u + s * (0.006 + fold) * math.sin(math.pi * u), y, -0.002 + (z + 0.002) * u
            k.sheet(turned, 3 if k.low else 14, rows, mat, both=True)              # as many rows as the cloth it meets: no slit between them
        if tie:                                                                    # the band that holds it
            s = 1 if tie > 0 else -1
            ex, y = (x1 if s > 0 else x0) - (0.022 * s if t.get("back") else 0), t.get("tie", 0.42) * h
            wide = 0.42 * (x1 - x0)
            k.sweep(curve([(ex, y + 0.05, -off + 0.03), (ex - s * wide * 0.5, y, -off - 0.045), (ex - s * wide, y - 0.01, -off - 0.01), (ex - s * wide * 0.5, y - 0.005, -off + 0.035), (ex, y + 0.05, -off + 0.03)], 4), (0.022, 0.003), "brass_worn" if mat == "drape_white" else mat, "rect")


# The sheet's sixteen pictures in short, for Low, which has no sheet: how high the horizon lies in the tile, the colour over it and
# under it, the colour of what stands there and its place and size (the means of the painted ones, as bright as the game shows them).
SKETCH = ((0.42, "#c6a67c", "#86783c", "#77724b", (0.68, 0.52, 0.27, 0.11)), (0.33, "#544430", "#8f6133", "#b3bbb1", (0.42, 0.55, 0.15, 0.26)),
          (0.60, "#d2d4c2", "#888b44", "#d7bc99", (0.38, 0.35, 0.13, 0.06)), (0.42, "#ccc6ab", "#888c70", "#7c5d43", (0.50, 0.64, 0.09, 0.22)),
          (0.31, "#bbac9b", "#cfcbbb", "#a36444", (0.13, 0.52, 0.16, 0.19)), (0.50, "#c6c3ac", "#9b9a80", "#bd8b68", (0.50, 0.60, 0.13, 0.15)),
          (0.60, "#c4c2a4", "#989a79", "#6f733f", (0.14, 0.52, 0.19, 0.30)), (0.54, "#c6bfa5", "#9c6a75", "#9b9d5a", (0.25, 0.76, 0.14, 0.18)),
          (0.10, "#b79b5b", "#8c3b22", "#eda553", (0.48, 0.50, 0.17, 0.27)), (0.00, "#6b5f3e", "#605637", "#7b4a29", (0.56, 0.36, 0.20, 0.34)),
          (0.55, "#c3c3a9", "#a5996e", "#b8ad5a", (0.50, 0.45, 0.28, 0.06)), (0.00, "#b79f71", "#a58f65", "#d5997c", (0.52, 0.68, 0.20, 0.17)),
          (0.00, "#5d5e5a", "#535450", "#949794", (0.30, 0.70, 0.16, 0.03)), (0.23, "#a79d79", "#6e502e", "#acb3b0", (0.48, 0.48, 0.25, 0.15)),
          (0.36, "#d0ad7d", "#a18461", "#9e8461", (0.50, 0.58, 0.09, 0.22)), (0.25, "#7b6347", "#8b7050", "#ba9c74", (0.50, 0.50, 0.42, 0.22)))


def picture(k, t):
    """A framed picture, `w` by `h`: `pic` its tile on the sheet the page paints (web/src/world/cafeArt.ts), in a moulded frame of
    `mat` with a gilt slip; the old photographs lie in a pale mount."""
    w, h, i = t["w"] / 2, t["h"] / 2, t.get("pic", 0)
    mat, photo = t.get("mat", DEEP), i in (14, 15)
    gilt = mat == "brass_worn"
    out = ((0, 0.004), (0.003, 0.012), (0.01, 0.014), (0.016, 0.022), (0.03, 0.026), (0.04, 0.021), (0.043, 0.012), (0.043, 0)) if gilt else ((0, 0.004), (0.002, 0.01), (0.012, 0.012), (0.018, 0.019), (0.034, 0.021), (0.039, 0.017), (0.04, 0))
    around(k, -w, w, -h, h, out, "gilt" if gilt else mat)
    if not k.low and not gilt:
        around(k, -w, w, -h, h, ((0, 0.0105), (0.006, 0.0085), (0.007, 0.004)), "gilt", sign=-1)
    x, y = (w, h) if not photo else (w - 0.055, h - 0.055)
    if photo:
        for box in ((-w, w, -h, -y), (-w, w, y, h), (-w, -x, -y, y), (x, w, -y, y)):
            plane(k, *box, -0.0042, "paper", color="#d9ccae")
    u, v, side = (i % 4) / 4 + 0.125, 1 - (i // 4 + 1) / 4 + 0.125, 0.242
    du, dv = side * min(1, x / y) / 2, side * min(1, y / x) / 2          # the middle of the tile, in the picture's own shape
    if k.low:
        line, over, under, spot, (cx, cy, rx, ry) = SKETCH[i]
        px, py = (lambda v: float(np.clip((v - 0.5) / 4 / du, -0.97, 0.97)) * x), (lambda v: float(np.clip((v - 0.5) / 4 / dv, -1, 1)) * y)
        plane(k, -x, x, py(line), y, -0.004, "paper", color=over)
        plane(k, -x, x, -y, py(line), -0.004, "paper", color=under)
        ring = [(px(cx + rx * math.cos(a)), py(cy + ry * math.sin(a))) for a in (0.2, 1.1, 1.9, 2.8, 3.5, 4.3, 5.1, 5.8)]
        k.add([(a, b, -0.007) for a, b in ring], [(0, 0, -1)] * 8, ring, [(0, j, j + 1) for j in range(1, 7)], "paper", color=spot)
        return
    at = (-1, -0.9, -0.5, 0, 0.5, 0.9, 1)                                 # its rim lies in the frame's shadow, the rest does not
    n = len(at)
    k.add([(a * x, b * y, -0.004) for a in at for b in at], [(0, 0, -1)] * n * n, [(u + a * du, v + b * dv) for a in at for b in at],
          [f for i in range(n - 1) for j in range(n - 1) for f in ((i * n + j, i * n + n + j, i * n + n + j + 1), (i * n + j, i * n + n + j + 1, i * n + j + 1))], "canvas", raw=True)


def lace(k, t):
    """A net curtain before the lower half of a window on a thin rod across its hole (y 0 its hem): `w` wide, `h` high. The
    shader draws its threads and its flowers."""
    w, h, off = t["w"], t["h"], t.get("off", 0.035)
    rod(k, -w / 2 - t.get("past", 0.05), w / 2 + t.get("past", 0.05), h, -off, 0.005, ends="cups")
    folds = max(3, round(w / 0.085))
    point, _ = hung(-w / 2, w / 2, 0.0, h - 0.002, -off, folds, 11, 0.017)
    n, rows = folds * (2 if k.low else 7), (0, 1) if k.low else (0, 0.12, 0.4, 0.7, 1)
    P = np.array([[point(i / n, v) for v in rows] for i in range(n + 1)])
    N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)).reshape(-1, 3)
    P, m = P.reshape(-1, 3), len(rows)
    T = [(0.2 + i / n * w * 1.4, 0.2 + h * (1 - v)) for i in range(n + 1) for v in rows]
    F = [f for i in range(n) for j in range(m - 1) for f in ((i * m + j, i * m + m + j, i * m + m + j + 1), (i * m + j, i * m + m + j + 1, i * m + j + 1))]
    with k.into("things:net"):
        for s in (1, -1):                                                        # each side with its own light
            k.add(P, s * N, T, F, "lace", t.get("color"), raw=True)


def draught_curtain(k, t=None):
    """The heavy curtain round the corner door on a bent brass rail (x along the slanting wall from its middle, y 0 the floor):
    drawn aside, one bunch each side."""
    y = 2.24
    line = [(0.98 * math.cos(a), -0.02 - 0.72 * math.sin(a)) for a in np.linspace(0, math.pi, 25)]
    k.sweep([(x, y, z) for x, z in line], 0.0115, "brass_worn", sides=8)
    for i in (0, 24):
        with face_out(k, line[i][0], y, 0.0):
            k.lathe([(0.03, 0), (0.028, 0.008), (0.012, 0.02), (0, 0.022)], "brass_worn", 12)
    k.sweep([(0, y, -0.74), (0, plan.TC - plan.FL, -0.74)], 0.006, "brass_worn", sides=6, caps=False)
    for part, seed in ((line[:5], 5), (line[:-5:-1], 6)):
        cloth(k, part, 0.03, y - 0.014, "velour", 4.5, 0.036, seed=seed, rows=9, a_fold=8)
    for i in range(0 if k.low else 14):
        p = line[i // 2 if i < 7 else 24 - (i - 7) // 2]
        k.sweep([(p[0] + 0.0, y + 0.019 * math.cos(a), p[1] + 0.019 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 9)[:-1]], 0.0022, "brass_worn", sides=3, closed=True)


def portiere(k, t):
    """A velvet curtain in a doorway `w` wide and `h` high, caught to one side."""
    w, h = t["w"], t["h"]
    rod(k, -w / 2 + 0.01, w / 2 - 0.01, h - 0.07, 0.0, 0.0125, ends="cups")
    rings(k, np.linspace(-w * 0.11, w / 2 - 0.04, 9), h - 0.07, 0.0, 0.02)
    cloth(k, [(w / 2 - 0.02, 0.0), (-w * 0.12, 0.0)], 0.02, h - 0.085, "velour_green", 7, 0.04, tie=(0.95, 0.36), seed=4, rows=14)
    x = w / 2 - 0.02
    k.sweep(curve([(x + 0.015, 1.02, 0.02), (x - 0.12, 0.95, -0.07), (x - 0.22, 0.94, 0.0), (x - 0.12, 0.95, 0.07), (x + 0.015, 1.02, 0.02)], 4), 0.008, "brass_worn", sides=7)
    if not k.low:
        with k.at(x - 0.13, 0.94, -0.078):
            k.lathe([(0, 0.0), (0.012, -0.008), (0.009, -0.024), (0.013, -0.03), (0.017, -0.12), (0, -0.122)][::-1], "straw", 10, color="#b98f3f", hard=1)


def hatch(k, t=None):
    """The cellar's hatch in the floor behind the bar: oak boards in an iron frame, two rings."""
    k.box(-0.34, 0.34, 0.0, 0.006, -0.5, 0.5, "blacklead", r=0)
    for i in range(6):
        k.box(-0.32 + i * 0.1067, -0.32 + (i + 1) * 0.1067 - 0.002, 0.004, 0.011, -0.48, 0.48, "oak_red", r=0.002, grain="z")
    for z in (-0.3, 0.3):
        k.sweep([(0.035 * math.cos(a), 0.0135, z + 0.035 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 15)[:-1]], 0.0045, "blacklead", sides=6, closed=True)


def ceiling_rose(k, t=None):
    """A plaster rose on the ceiling (y 0): rings and a wreath of leaves."""
    m, r = "plaster_part", 0.36
    k.lathe([(0.0, -0.05), (0.05, -0.048), (0.075, -0.032), (0.12, -0.026), (0.2, -0.022), (0.23, -0.034), (0.26, -0.034), (0.285, -0.02), (0.33, -0.016), (0.35, -0.026), (0.365, -0.018), (0.375, 0)], m, 40, hard=0.7)
    for i in range(0 if k.low else 18):
        with k.at(turn=i * 20):
            k.sweep(curve([(0, -0.028, -0.085), (0, -0.04, -0.13), (0, -0.026, -0.195)], 3), (0.006, 0.021), m, "rect", scale=[0.4, 0.9, 1.1, 1.0, 0.8, 0.5, 0.2], worn=0.005)


def shut_door(k, t):
    """The inside of the street door that stays shut: a panelled leaf in its frame, a bolt across."""
    w, h = t["w"] / 2, t["h"]
    m = "brown_paint"
    plane(k, -w, w, 0, h, -0.02, m, "y")
    framed(k, -w + 0.005, w - 0.005, 0.0, h, m, n=2, stile=0.1, foot=0.18, head=0.11, mid=(0.95,), z=-0.022)
    around(k, -w, w, 0, h, ((0.0, 0.0), (0.0, 0.04), (0.012, 0.045), (0.07, 0.04), (0.085, 0.028), (0.09, 0.0)), m, sides="lrt")
    k.box(-w + 0.02, w - 0.1, 1.28, 1.31, -0.05, -0.034, "blacklead", r=0.004)
    for x in (-w + 0.12, 0.0, w - 0.2):
        k.box(x - 0.02, x + 0.02, 1.255, 1.335, -0.054, -0.022, "blacklead", r=0.003)


def small_tree(k, t=None):
    with k.at(s=0.9):
        S.tree(k, t)


def cat(k, t=None):
    """The café's cat, ginger with a white muzzle and paws, asleep in a ring (y 0 what it lies on): its chin on its paws, its
    tail round to its nose."""
    ring = lambda a, r, y, z: (z * math.cos(math.radians(a)), y, z * math.sin(math.radians(a)), r)
    back = bones([ring(a, r, r * 0.92, 0.098) for a, r in ((-28, 0.044), (2, 0.054), (35, 0.062), (75, 0.066), (115, 0.069), (155, 0.073), (190, 0.07), (212, 0.056))])
    head = (0.066, 0.064, -0.092)
    way, up = np.array([-0.46, -0.22, -0.86]), np.array([0.1, 0.97, -0.2])
    side = np.cross(way, up)
    big = 1.12
    on = lambda f, s, u, r: (*(np.array(head) + (way * f + side * s + up * u) * big), r * big)
    face = melted([(bones([on(-0.012, 0, 0.004, 0.039), on(0.006, 0, 0, 0.035)]), 0), (bones([on(0.008, -0.019, -0.008, 0.021), on(0.008, 0.019, -0.008, 0.021)]), 0.012), (bones([on(0.026, 0, -0.011, 0.0155), on(0.036, 0, -0.0125, 0.0115)]), 0.012)])
    tail = bones([(-0.112, 0.024, -0.075, 0.024), (-0.088, 0.021, -0.118, 0.021), (-0.045, 0.019, -0.146, 0.0185), (0.005, 0.018, -0.158, 0.0175), (0.05, 0.017, -0.156, 0.0165), (0.084, 0.016, -0.145, 0.012)])
    whole = melted([(back, 0), (bones([(0.0, 0.05, 0.012, 0.062)]), 0.04), (bones([(-0.085, 0.064, -0.048, 0.058), (-0.052, 0.045, -0.085, 0.04)]), 0.022),
                    (bones([(-0.055, 0.02, -0.105, 0.021), (-0.012, 0.017, -0.118, 0.017)]), 0.012), (bones([(0.1, 0.03, -0.05, 0.028), (0.085, 0.02, -0.11, 0.021), (0.03, 0.017, -0.13, 0.0165)]), 0.014),
                    (face, 0.012), (tail, 0.008)])

    # Its coat: how far inside each patch a point lies (below 0: outside it).
    both, one_of = lambda *q: np.min(q, axis=0), lambda *q: np.max(q, axis=0)

    def in_head(P):
        q = (P - head) / big
        return q @ way, q @ side, q @ up, 0.062 - np.linalg.norm(q, axis=1)

    def stripes(P):
        """Across its back, round its tail, over its brow."""
        a, r = np.degrees(np.arctan2(P[:, 2], P[:, 0])) % 360, np.hypot(P[:, 0], P[:, 2])
        wave = 2.2 * np.sin(P[:, 1] * 60) + 9 * np.abs(r - 0.1)
        f, s, u, near = in_head(P)
        return one_of(both((np.sin((a + wave * 4) / 360 * 2 * np.pi * 13) - 0.25) * 0.01, P[:, 1] - 0.045, (a - 4) * 0.002, (215 - a) * 0.002),
                      both(0.0025 - tail(P), (np.sin(P[:, 0] * 130) - 0.35) * 0.008), both(near, u - 0.018, (np.abs(np.sin(s * 210)) - 0.72) * 0.005, 0.012 - f))

    def white(P):
        """Its muzzle, its paws, the tip of its tail."""
        f, s, u, near = in_head(P)
        t = tail(P) - 0.0025
        return one_of(both(near, f - 0.018, 0.004 - u), both(t, -0.108 - P[:, 2], 0.034 - P[:, 1]), both(-t, P[:, 0] - 0.062))
    skin(k, whole, (-0.17, 0.002, -0.19), (0.17, 0.16, 0.18), 0.0205 if k.low else 0.0092, "fur", ((white, "fur_pale", None), (stripes, "fur", "#7a4a22"))[:1 if k.low else 2])
    at = lambda f, s, u: np.array(head) + (way * f + side * s + up * u) * big
    for s in (-1, 1):                                                                         # ears, eyes shut
        a, b, c, tip = at(0.0, s * 0.007, 0.034), at(-0.014, s * 0.039, 0.014), at(-0.03, s * 0.023, 0.022), at(-0.014, s * 0.031, 0.058)
        rim = [a, a + (tip - a) * 0.55 - side * s * 0.0032, tip - side * s * 0.003, tip + side * s * 0.0026 - up * 0.001, b + (tip - b) * 0.55 + side * s * 0.0036, b]
        for i in range(1, 5):                                                                 # its hollow, then its back
            nn = np.cross(rim[i] - a, rim[i + 1] - a)
            k.add((a, rim[i], rim[i + 1]), [nn * np.sign(nn @ way)] * 3, [(0, 0), (0.02, 0), (0.01, 0.03)], [(0, 1, 2)], "fur_pale", "#c99a7c")
        inside = np.mean([*rim, c], axis=0)
        for p, q in zip(rim, rim[1:]):
            nn = np.cross(q - p, c - p)
            k.add((p, q, c), [nn * np.sign(nn @ ((p + q + c) / 3 - inside))] * 3, [(0, 0), (0.02, 0), (0.01, 0.03)], [(0, 1, 2)], "fur")
        if not k.low:
            k.sweep([at(0.0335 - 0.0035 * i * i, s * (0.0155 + 0.0045 * i), 0.0035 + 0.0016 * i * i) for i in (-1, 0, 1)], 0.0011, "ebony", sides=4)
    k.ball(0.0042, "ivory_red", *at(0.0465, 0, -0.0075), 7, 4, color="#9c5a50")


# ---------------------------------------------------------------- doors
def door_leaf(k, t):
    """A door's leaf, from its hinge (x 0) to its latch (x `w`), about z 0, `h` high, as the game's doors stand (web/src/world/doors.ts),
    whose glass goes in its frame of `f`. `near` and `far`: what its faces to -z and +z are painted with, [material, colour].
    `style`: "front" (all glass), "side" (glass over a panel), "glass" (small panes over panels), "panel", "yard" (boards)."""
    w, h, z, f, style = t["w"], t["h"], t.get("thick", 0.05) / 2, 0.09, t["style"]
    gap = 0.014 if t.get("inner") else 0.004
    x0, x1, y0, y1 = gap, w - gap, 0.007, h - gap
    foot = {"front": f + 0.09, "side": 0.86, "glass": 0.98}.get(style)
    for s, (m, c) in ((-1, t["near"]), (1, t["far"])):
        o = dict(color=c, way=s)
        zz = s * z
        for a, b in ((x0, f), (w - f, x1)):
            plane(k, a, b, y0, y1, zz, m, "y", **o)
        if foot:
            plane(k, f, w - f, h - f, y1, zz, m, **o)
            around(k, f, w - f, foot, h - f, ((0.0, 0.0), (0.005, -0.002), (0.011, -0.012), (0.013, -z + 0.006)), m, c, sign=-1, z=zz, way=s)
            if style == "front":
                plane(k, f, w - f, y0, foot, zz, m, **o)
            elif style == "side":
                plane(k, f, w - f, y0, 0.2, zz, m, **o)
                plane(k, f, w - f, foot - 0.1, foot, zz, m, **o)
                inset(k, f, w - f, 0.2, foot - 0.1, m, zz, FIELD, c, s)
            else:
                plane(k, f, w - f, y0, 0.2, zz, m, **o)
                plane(k, f, w - f, foot - 0.12, foot, zz, m, **o)
                plane(k, w / 2 - 0.045, w / 2 + 0.045, 0.2, foot - 0.12, zz, m, "y", **o)
                for a, b in ((f, w / 2 - 0.045), (w / 2 + 0.045, w - f)):
                    inset(k, a, b, 0.2, foot - 0.12, m, zz, FIELD, c, s)
                for i in range(1, 3):
                    x = f + (w - 2 * f) * i / 3
                    k.box(x - 0.011, x + 0.011, foot, h - f, s * 0.006, s * 0.019, m, r=0.003, color=c)
                for i in range(1, 4):
                    y = foot + (h - f - foot) * i / 4
                    k.box(f, w - f, y - 0.011, y + 0.011, s * 0.0065, s * 0.0185, m, r=0.003, color=c)
        elif style == "yard":                                            # upright boards with a bead in each joint, two rails
            n = 6
            for i in range(n):
                a, b = f + (w - 2 * f) * i / n, f + (w - 2 * f) * (i + 1) / n
                plane(k, a + 0.007, b, 0.2, h - 0.12, zz - s * 0.008, m, "y", **o)
                if not k.low:
                    k.sweep([(a + 0.0035, 0.2, zz - s * 0.0085), (a + 0.0035, h - 0.12, zz - s * 0.0085)], 0.0035, m, sides=6, caps=False, color=c)
                else:
                    plane(k, a, a + 0.007, 0.2, h - 0.12, zz - s * 0.008, m, "y", **o)
            for a, b in ((y0, 0.2), (h - 0.12, y1)):
                plane(k, f, w - f, a, b, zz, m, **o)
            around(k, f, w - f, 0.2, h - 0.12, ((0.0, 0.0), (0.0, -0.0085)), m, c, sign=-1, z=zz, way=s)
            k.box(f, w - f, 0.98, 1.1, zz - s * 0.0085, zz, m, r=0.003, color=c)
        else:
            m0, m1 = 0.86, 1.0
            for a, b in ((y0, 0.2), (m0, m1), (h - 0.12, y1)):
                plane(k, f, w - f, a, b, zz, m, **o)
            for a, b in ((0.2, m0), (m1, h - 0.12)):
                plane(k, w / 2 - 0.045, w / 2 + 0.045, a, b, zz, m, "y", **o)
                for p, q in ((f, w / 2 - 0.045), (w / 2 + 0.045, w - f)):
                    inset(k, p, q, a, b, m, zz, FIELD, c, s)
    m, c = t["far" if t.get("out", 0) == -1 else "near"]                  # its edges: as the side it is seen from in the room
    k.quad((x0, y0, -z), (0, y1 - y0, 0), (0, 0, 2 * z), (-1, 0, 0), m, c)
    k.quad((x1, y0, -z), (0, y1 - y0, 0), (0, 0, 2 * z), (1, 0, 0), m, c)
    k.quad((x0, y1, -z), (x1 - x0, 0, 0), (0, 0, 2 * z), (0, 1, 0), m, c)
    k.quad((x0, y0, -z), (x1 - x0, 0, 0), (0, 0, 2 * z), (0, -1, 0), m, c)
    brass, out = "brass_worn", t.get("out", 0)
    for y in (0.22, h / 2 + 0.1, h - 0.24):
        for s in ((-1, 1) if not k.low else ()):
            k.lathe([(0, -0.055), (0.004, -0.053), (0.0075, -0.047), (0.0075, 0.047), (0.004, 0.053), (0, 0.055)], brass, 7, 0.002, s * (z + 0.002), y, hard=0.6)
    if not t.get("handle", True):
        return
    x = w - f / 2
    for s in (-1, 1):
        if style == "front" and s == out:                                 # out of doors a brass bar to pull
            k.sweep(curve([(x, 0.86, s * z), (x, 0.88, s * (z + 0.045)), (x, 0.98, s * (z + 0.052)), (x, 1.18, s * (z + 0.052)), (x, 1.28, s * (z + 0.045)), (x, 1.3, s * z)], 3), 0.0105, brass, sides=9)
            for y in (0.86, 1.3):
                with k.at(x, y, s * z, tilt=90 * s):
                    k.lathe([(0.024, 0), (0.022, 0.005), (0.012, 0.009), (0, 0.009)], brass, 14, hard=1)
            continue
        k.box(x - 0.024, x + 0.024, 0.9, 1.16, s * z, s * (z + 0.0035), brass, r=0.0015)
        S.lever(k, x, 1.06, s * z, brass)
        if style == "front":                                              # and inside a pair of rails across the glass
            for y in (0.98, 1.05):
                k.sweep([(f - 0.02, y, s * (z + 0.026)), (w - f - 0.012, y, s * (z + 0.026))], 0.0075, brass, sides=8)
            for a in (f - 0.02, w - f - 0.012):
                k.box(a - 0.012, a + 0.012, 0.955, 1.075, s * z, s * (z + 0.03), brass, r=0.004)


def wash_basin(k, t=None):
    """A small round basin on an iron arm, one brass tap, a mirror over it, a towel on a ring."""
    c = "porcelain"
    outline = [(0.2 * math.cos(a), -0.12 - 0.2 * math.sin(a)) for a in np.linspace(0, math.pi, 15)] + [(-0.2, 0.0), (0.2, 0.0)]
    k.lathe([(0, 0.665), (0.05, 0.668), (0.12, 0.7), (0.172, 0.765), (0.185, 0.815)], c, 26, 0, -0.14, hard=2)
    k.slab(outline, 0.815, 0.838, c, r=0.007)
    k.lathe([(0.15, 0.8385), (0.146, 0.8387), (0.0, 0.8387)], c, 24, 0, -0.155, color="#cfcabc")
    k.lathe([(0.018, 0.839), (0.012, 0.8395), (0, 0.8395)], "nickel", 12, 0, -0.155)
    k.box(-0.2, 0.2, 0.838, 0.93, -0.022, 0, c, r=0.008)
    k.sweep(curve([(0, 0.885, -0.02), (0, 0.9, -0.05), (0, 0.9, -0.1), (0, 0.87, -0.12)], 3), 0.0085, "brass_worn", sides=8)
    k.lathe([(0.0055, 0.9), (0.0055, 0.925), (0.02, 0.928), (0.02, 0.934), (0, 0.938)], "brass_worn", 12, 0, -0.05)
    for s in (-1, 1):
        k.sweep(curve([(s * 0.13, 0.81, -0.22), (s * 0.13, 0.76, -0.15), (s * 0.13, 0.66, -0.03), (s * 0.13, 0.6, -0.004)], 3), (0.006, 0.011), "cast_green", "rect")
    k.sweep(curve([(0, 0.67, -0.14), (0, 0.55, -0.14), (0, 0.5, -0.1), (0, 0.56, -0.05), (0, 0.5, 0.0)], 3), 0.017, "brass_worn", sides=9)
    if (t or {}).get("mirror", True):
        around(k, -0.17, 0.17, 1.22, 1.66, ((0, 0.003), (0.005, 0.013), (0.02, 0.016), (0.034, 0.008), (0.036, 0)), OAK)
        plane(k, -0.17, 0.17, 1.22, 1.66, -0.0025, "mirror_old")
    k.sweep([(0.33 + 0.07 * math.cos(a), 1.0 + 0.07 * math.sin(a), -0.03) for a in np.linspace(0, 2 * math.pi, 15)[:-1]], 0.004, "brass_worn", sides=5, closed=True)
    k.sweep([(0.33, 1.07, -0.03), (0.33, 1.08, 0.0)], 0.007, "brass_worn", sides=6)
    k.sheet(lambda u, v: (0.33 + (0.055 + 0.012 * abs(v - 0.5)) * math.cos(math.pi * u) , 0.935 - 0.36 * abs(v - 0.5) * 2 * (0.95 if v < 0.5 else 1.0), -0.03 + (0.014 if v < 0.5 else -0.014) * min(1, abs(v - 0.5) * 9) + 0.005 * math.sin(u * 14)), 8, 12, "tea_cloth", both=True)


DRAW = {
    **S.DRAW,
    "door_leaf": door_leaf, "wash_basin": wash_basin, "picture": picture,
    "bar": bar, "back_bar": back_bar, "bar_stool": bar_stool, "wall_bench": wall_bench, "marble_table": marble_table, "round_table": round_table, "bentwood_chair": bentwood_chair, "rush_chair": rush_chair,
    "chimney": chimney, "leuven_stove": leuven_stove, "coal_scuttle": coal_scuttle, "log_basket": log_basket, "umbrella_stand": umbrella_stand, "nut_machine": nut_machine, "frog_game": frog_game, "tall_clock": tall_clock,
    "card_table": card_table, "piano": piano, "piano_stool": piano_stool, "vogelpik": vogelpik, "stair": stair, "crates": crates, "hat_stand": hat_stand, "billiard": billiard, "cue_rack": cue_rack, "counting_frame": counting_frame,
    "wc_high": wc_high, "globe_pendant": globe_pendant, "chandelier": chandelier, "dome_lamp": dome_lamp, "billiard_lamp": billiard_lamp, "wall_arm": wall_arm, "lantern": lantern, "tray": tray, "horn": horn, "plate_rail": plate_rail,
    "hook_rail": hook_rail, "table_set": table_set, "drapes": drapes, "lace": lace, "draught_curtain": draught_curtain, "portiere": portiere, "sill_pots": sill_pots, "rug": rug, "hatch": hatch, "ceiling_rose": ceiling_rose, "shut_door": shut_door, "small_tree": small_tree, "cat": cat,
}
