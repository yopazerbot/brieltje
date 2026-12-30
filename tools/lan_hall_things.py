"""What stands in the hall "Veerleheem" (tools/lan_hall_plan.py says where): a Flemish village hall's plain folding tables, stacking
chairs, bar and stage, and what thirty people bring to a LAN party. Our own designs: no brands, no lettering.

As in tools/sparrenhof_things.py: x to a piece's right, y up from its foot, its front to -z; `k.low` builds the version for Low and
phones. A place at the tables is built from its row in the plan (`place`), so the light, the pictures on the screens and the people's
hands (web/src/world/lanScreens.ts, lanCrowd.ts) mean the same things.
"""
import math

import numpy as np

import corner_cafe_things as C
import lan_hall_plan as plan
import sparrenhof_things as S
from corner_cafe_joinery import MATS, around, cloth, curtain, finer, plane, rod, shade
from sparrenhof_kit import circle, curve, round_rect

MATS.update({
    "table_top": ("#c9c0ae", "paint", 0.4, 0), "table_edge": ("#5d5146", "paint", 0.5, 0), "tube_grey": ("#7f8487", "metal_paint", 0.4, 0),
    "beech_ply": ("#b58a5a", "wood", 0.42, 0), "lid": ("#8b9095", "metal_paint", 0.38, 0), "keys": ("#1d1f22", "paint", 0.62, 0), "keycap": ("#34373b", "paint", 0.55, 0),
    "pad": ("#23262b", "cloth", 0.95, 0), "cardboard": ("#a98659", "paint", 0.85, 0), "crisp_bag": ("#b8402c", "gloss", 0.3, 0), "crisp": ("#d9a441", "paint", 0.75, 0),
    "pack_cloth": ("#3d4a5c", "cloth", 0.95, 0), "tape": ("#d8d6cf", "paint", 0.6, 0), "cable_grey": ("#8d9092", "gloss", 0.5, 0), "cable_blue": ("#2b5c9a", "gloss", 0.45, 0),
    "cable_yellow": ("#c9a227", "gloss", 0.45, 0), "rubber": ("#1c1c1d", "paint", 0.85, 0), "led": ("#8fd0ff", "glow_soft", 0.4, 0), "stage_red": ("#74201f", "cloth", 0.95, 0),
    "drape_hall": ("#6b8480", "cloth", 0.95, 0), "stage_night": ("#23262c", "cloth", 0.95, 0), "stretch": ("#e4e1d8", "cloth", 0.9, 0), "worktop": ("#8d8a82", "marble_worn", 0.3, 0),
    "bar_front": ("#7f6a52", "boards_wall", 0.5, 0), "cupboard": ("#dcd8cc", "paint", 0.4, 0), "felt_board": ("#5d6d55", "cloth", 1.0, 0), "sheet": ("#e9e6dc", "paint", 0.8, 0),
    "flag_a": ("#c23b2e", "cloth", 0.95, 0), "flag_b": ("#e0b23c", "cloth", 0.95, 0), "flag_c": ("#3f7f8f", "cloth", 0.95, 0), "flag_d": ("#e7e2d3", "cloth", 0.95, 0),
    "tube_off": ("#c9ccca", "gloss", 0.3, 0), "lens_off": ("#dcdedb", "paint", 0.5, 0), "strip_cyan": ("#67d6ff", "glow", 0.4, 0), "strip_rose": ("#ff6fae", "glow", 0.4, 0),
    "exit_red": ("#b23327", "gloss", 0.35, 0), "gloss_can": ("#b23a2a", "gloss", 0.25, 0), "flush": ("#cfc9ba", "paint", 0.42, 0), "steel_blue": ("#4c6672", "paint", 0.4, 0),
    "deck": ("#5a4633", "boards", 0.5, 0), "foam": ("#26282b", "cloth", 1.0, 0),
})


# ---------------------------------------------------------------- the rows
def folding_table(k, t):
    """A folding table, its middle at the origin: a pale laminated top with a dark edge, a steel frame, legs that fold in pairs."""
    w, d, h = t.get("long", plan.TABLE["long"]) / 2 - 0.004, plan.TABLE["deep"] / 2, plan.TABLE["h"]
    k.box(-w + 0.004, w - 0.004, h - 0.022, h, -d + 0.004, d - 0.004, "table_top", r=0.002)
    if k.low:
        k.box(-w, w, h - 0.024, h - 0.003, -d, d, "table_edge", r=0, skip="+y")
    else:
        for z0, z1 in ((-d, -d + 0.005), (d - 0.005, d)):
            k.box(-w, w, h - 0.025, h - 0.0008, z0, z1, "table_edge", r=0.0015)
        for x0, x1 in ((-w, -w + 0.005), (w - 0.005, w)):
            k.box(x0, x1, h - 0.025, h - 0.0008, -d, d, "table_edge", r=0.0015)
        for z in (-d + 0.07, d - 0.07):
            k.box(-w + 0.12, w - 0.12, h - 0.052, h - 0.022, z - 0.012, z + 0.012, "tube_grey", r=0.002)
    for sx in (-1, 1):
        x = sx * (w - 0.17)
        for z in (-d + 0.07, d - 0.07):
            k.sweep([(x, h - 0.03, z), (x + sx * 0.03, 0.012, z)], 0.0125, "tube_grey", sides=8)
            if not k.low:
                k.lathe([(0.017, 0), (0.017, 0.022), (0.0125, 0.026)], "rubber", 8, x + sx * 0.03, z, hard=1)
        if not k.low:
            k.sweep([(x + sx * 0.022, 0.2, -d + 0.07), (x + sx * 0.022, 0.2, d - 0.07)], 0.009, "tube_grey", sides=6)
            k.sweep([(x + sx * 0.012, 0.42, 0), (x - sx * 0.2, h - 0.03, 0)], 0.006, "steel_dark", sides=5)
            k.sweep([(x + sx * 0.012, 0.42, -d + 0.07), (x + sx * 0.012, 0.42, d - 0.07)], 0.008, "tube_grey", sides=6)
    if t.get("desk"):                                                         # on the stage: who runs the evening
        with k.at(-0.22, h, -0.02, turn=8):
            laptop(k, "#3c4148", 17, "#6fb8ff", w=0.7)
        k.box(0.2, 0.44, h, h + 0.055, -0.16, 0.08, "plastic_black", r=0.006)
        if not k.low:
            for i in range(8):
                k.box(0.215 + i * 0.027, 0.228 + i * 0.027, h + 0.055, h + 0.063, -0.12 + 0.03 * (i * 5 % 4) / 4, -0.1 + 0.03 * (i * 5 % 4) / 4, "steel", r=0.001)
        for x, s in ((-0.47, 0.24), (0.52, 0.19)):
            with k.at(x, h, 0.2):
                C.cup_prize(k, s, "bauble_gold" if x < 0 else "nickel")


def stack_chair(k, t=None):
    """A stacking chair: a beech seat and back on a frame of steel tube. Its middle at the origin, seat 46 cm up, back at +z."""
    m, c = "beech_ply", ("#b58a5a", "#a97c4e", "#bd9464")[(t or {}).get("seat", 0)]
    y, w = 0.455, 0.2
    n, e = (3, 3) if k.low else (7, 7)

    def seat(u, v):
        x, z = (u - 0.5) * 2, (v - 0.5) * 2
        return x * w * (1 - 0.06 * max(0, z)), y - 0.012 * (1 - x * x) - 0.03 * max(0, -z - 0.6) ** 2 * 4, z * 0.2 - 0.005

    def back(u, v):
        x = (u - 0.5) * 2
        r = 1 - 0.1 * abs(v - 0.5) * 2
        return x * w * 0.95 * r, y + 0.2 + 0.19 * v + 0.012 * (1 - x * x), 0.205 + 0.045 * v + 0.028 * (1 - x * x)
    for f, off, dn in ((seat, 0.011, (0, 1, 0)), (back, 0.011, (0, 0, 1))):
        k.sheet(f, n, e if f is seat else 3, m, both=True, color=c)
        if not k.low:
            k.sheet(lambda u, v, f=f, off=off, dn=dn: tuple(a - off * b for a, b in zip(f(u, v), dn)), 5, 4 if f is seat else 2, m, both=True, color=c)
    tube, r = "tube_grey" if (t or {}).get("seat", 0) != 1 else "steel_dark", 0.0095
    for s in (-1, 1):
        x = s * (w + 0.012)
        k.sweep(curve([(x + s * 0.03, 0.01, -0.2), (x, y - 0.03, -0.165), (x, y - 0.022, -0.1), (x, y - 0.022, 0.12), (x, y + 0.03, 0.19), (x - s * 0.012, y + 0.36, 0.245)], 2 if k.low else 4), r, tube, sides=5 if k.low else 6)
        k.sweep([(x + s * 0.03, 0.01, 0.235), (x, y - 0.022, 0.06)], r, tube, sides=5 if k.low else 6)
        if not k.low:
            for z in (-0.2, 0.235):
                k.ball(0.015, "rubber", x + s * 0.03, 0.012, z, 6, 4)
    if not k.low:
        k.sweep([(-w - 0.012, y - 0.024, -0.1), (w + 0.012, y - 0.024, -0.1)], 0.008, tube, sides=6)
        k.sweep([(-w - 0.012, y - 0.024, 0.1), (w + 0.012, y - 0.024, 0.1)], 0.008, tube, sides=6)


def laptop(k, lid, lean, glow, w=1.0, stickers=0):
    """A laptop open at a place: its hinge at z HINGE, leaning back `lean` degrees. The page lays the picture on its screen."""
    z1 = plan.HINGE
    z0 = z1 - 0.238
    k.box(-0.17, 0.17, 0.004, 0.02, z0, z1, "lid", r=0.004, color=lid)
    k.box(-0.15, 0.15, 0.02, 0.0212, z0 + 0.105, z1 - 0.018, "keys", r=0)
    if not k.low:
        for i in range(5):
            y, zz = 0.0212, z0 + 0.112 + i * 0.021
            for j in range(12):
                k.box(-0.146 + j * 0.0245, -0.1245 + j * 0.0245, y, y + 0.0016, zz, zz + 0.0175, "keycap", r=0, skip="-y -x +x")
        k.box(-0.052, 0.052, 0.02, 0.0207, z0 + 0.014, z0 + 0.088, "lid", r=0, color=shade("lid", 0.72))
    with k.at(0, 0.02, z1, tilt=lean):
        k.box(-0.17, 0.17, 0.0, 0.232, 0.0, 0.0075, "lid", r=0.003, color=lid)
        k.box(-0.166, 0.166, 0.006, 0.229, -0.0022, 0.0, "screen", r=0, skip="+z")
        if stickers and not k.low:
            for i in range(stickers):
                k.box(-0.12 + 0.09 * i, -0.075 + 0.09 * i, 0.06 + 0.05 * (i % 2), 0.1 + 0.05 * (i % 2), 0.0074, 0.0079, "sheet", r=0, color=("#d2573b", "#e3c14e", "#4f8f7a", "#dcd6c4")[(i + stickers) % 4])
        k.lamp("panel", 0, 0.118, -0.02, way=(0, 0, -1), long=0.3, wide=0.18, colour=rgb(glow), w=5.2 * w)


def rgb(c):
    """A screen's light: the colour half way to white, as a picture throws it."""
    v = [((int(c[i:i + 2], 16) / 255) ** 2.2) for i in (1, 3, 5)]
    m = max(v)
    return tuple(round(0.45 + 0.55 * q / m, 3) for q in v)


def monitor(k, lean, glow, seed):
    """A flat screen on its foot: the picture's middle where the plan has it."""
    w, h, y = 0.2625, 0.148, 0.285
    with k.at(0, y, 0.135, tilt=lean):
        k.box(-w - 0.012, w + 0.012, -h - 0.02, h + 0.012, 0.002, 0.026, "plastic_black", r=0.004)
        k.box(-w - 0.004, w + 0.004, -h - 0.004, h + 0.004, -0.0005, 0.002, "screen", r=0, skip="+z")
        if not k.low:
            k.box(-0.13, 0.13, -0.09, 0.08, 0.026, 0.05, "plastic_black", r=0.012)
            k.box(w - 0.02, w - 0.008, -h - 0.014, -h - 0.01, -0.001, 0.002, "led", r=0)
        k.lamp("panel", 0, 0, -0.02, way=(0, 0, -1), long=0.5, wide=0.28, colour=rgb(glow), w=3.1)
    k.box(-0.026, 0.026, 0.008, y - 0.03, 0.17, 0.188, "plastic_black", r=0.004)
    if seed % 2:
        k.box(-0.12, 0.12, 0, 0.012, 0.06, 0.25, "plastic_black", r=0.004)
    else:
        k.lathe([(0, 0), (0.115, 0), (0.115, 0.006), (0.09, 0.012), (0, 0.013)], "plastic_black", 20, 0, 0.165, hard=1)


def keyboard(k, x, z, turn, color):
    with k.at(x, 0, z, turn=turn):
        k.box(-0.215, 0.215, 0.003, 0.02, -0.07, 0.07, "plastic_black", r=0.004, color=color)
        if k.low:
            return
        for i in range(5):
            for a, b in ((-0.206, 0.09), (0.1, 0.205)):
                n = 13 if b < 0.1 else 4
                for j in range(n):
                    q = a + (b - a) * j / n
                    k.box(q + 0.001, q + (b - a) / n - 0.002, 0.02, 0.027, -0.059 + i * 0.0235, -0.0385 + i * 0.0235, "keycap", r=0, skip="-y")


def mouse(k, x, z, turn, color=None):
    with k.at(x, 0.003, z, turn=turn):
        if k.low:
            k.box(-0.027, 0.027, 0, 0.028, -0.05, 0.05, "plastic_black", r=0.008, color=color)
            return
        k.sheet(lambda u, v: (0.03 * math.sin(math.pi * v) ** 0.6 * math.cos(math.pi * u) * (1 if v < 0.6 else 1.06), 0.034 * math.sin(math.pi * u) ** 0.7 * math.sin(math.pi * v) ** 0.55, (v - 0.5) * 0.11),
                12, 9, "plastic_black", out=(0, -1, 0), color=color)


def headset(k, x, z, turn):
    """A headset laid on the table, its band up."""
    with k.at(x, 0.0, z, turn=turn, tilt=-62):
        k.sweep([(0.082 * math.cos(a), 0.05 + 0.1 * math.sin(a), 0) for a in np.linspace(-0.15, math.pi + 0.15, 6 if k.low else 15)], (0.0055, 0.014), "plastic_black", "rect")
        for s in (-1, 1):
            with k.at(s * 0.078, 0.04, 0, roll=90):
                k.lathe([(0, -0.016), (0.036, -0.014), (0.041, 0), (0.036, 0.013), (0, 0.016)], "foam", 8 if k.low else 16)
        if not k.low:
            k.sweep(curve([(-0.09, 0.03, 0.01), (-0.075, -0.03, 0.05), (-0.02, -0.055, 0.07)], 4), 0.0035, "plastic_black", sides=5)


def drink(k, kind, x, z, seed):
    if kind == "mug":
        c = ("#b8452f", "#2f5d74", "#d8cfb8", "#5c7a4a", "#c99a2e")[seed % 5]
        k.lathe([(0, 0), (0.038, 0), (0.04, 0.004), (0.04, 0.092), (0.036, 0.092), (0.035, 0.07), (0, 0.07)], "ceramic", 9 if k.low else 16, x, z, color=c)
        if not k.low:
            k.sweep(curve([(x + 0.038, 0.076, z), (x + 0.066, 0.072, z), (x + 0.066, 0.03, z), (x + 0.038, 0.022, z)], 3), (0.0035, 0.006), "ceramic", "rect", color=c)
    elif kind == "can":
        c = ("#2f6fa3", "#b23a2a", "#3d7a4c", "#c4c6c4")[seed % 4]
        k.lathe([(0, 0), (0.026, 0), (0.033, 0.01), (0.033, 0.105), (0.027, 0.115), (0, 0.113)], "steel" if c == "#c4c6c4" else "gloss_can", 9 if k.low else 16, x, z, color=c, hard=0.8)
    elif kind == "glass":
        S.beer(k, x, z, 0.0)
    elif kind == "bottle":
        k.lathe([(0, 0), (0.032, 0), (0.034, 0.01), (0.034, 0.14), (0.028, 0.165), (0.013, 0.195), (0.0125, 0.215), (0, 0.216)], "bottle", 8 if k.low else 14, x, z, color=("#7a4a1c", "#20435c", "#b0732a")[seed % 3])
        k.lathe([(0.014, 0.205), (0.0145, 0.222), (0, 0.223)], "plastic_blue" if seed % 2 else "plastic_red", 8, x, z)


def snack(k, kind, x, z, seed):
    if kind == "crisps":                                                  # an open bag on its side
        c = ("#b8402c", "#2f7a4f", "#c9962a", "#3a6aa0")[seed % 4]
        with k.at(x, 0.0, z, turn=seed % 90 - 30):
            k.cushion(-0.075, 0.075, 0.0, 0.05, -0.1, 0.09, "crisp_bag", r=0.024, color=c)
            if not k.low:
                rnd = np.random.default_rng(seed)
                for i in range(7):
                    with k.at(rnd.uniform(-0.07, 0.07), 0.004 + 0.006 * (i % 3), -0.12 - rnd.uniform(0, 0.05), turn=rnd.uniform(0, 180), tilt=rnd.uniform(-20, 20)):
                        k.slab([(0.02 * math.cos(a), 0.015 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 8)[:-1]], 0, 0.002, "crisp", r=0)
    elif kind == "bowl":
        k.lathe([(0, 0), (0.045, 0), (0.09, 0.05), (0.086, 0.05), (0.045, 0.008), (0, 0.008)], "ceramic", 10 if k.low else 20, x, z, hard=1)
        k.lathe([(0.08, 0.042), (0.05, 0.056), (0, 0.062)], "crisp", 9, x, z)
    elif kind == "bar":
        k.box(x - 0.045, x + 0.045, 0, 0.012, z - 0.017, z + 0.017, "crisp_bag", r=0.004, color=("#c05a2c", "#59407a", "#2c6b5e")[seed % 3])


def backpack(k, x, y, z, turn, seed):
    c, front = (("#3d4a5c", "#323d4b"), ("#5a3a34", "#4a302b"), ("#3f5240", "#344335"), ("#2c2e33", "#24262a"), ("#7a6a3c", "#645731"))[seed % 5]
    with k.at(x, y, z, turn=turn, tilt=9):
        k.cushion(-0.15, 0.15, 0.0, 0.42, -0.08, 0.08, "pack_cloth", r=0.06, color=c)
        k.cushion(-0.115, 0.115, 0.03, 0.22, -0.13, -0.06, "pack_cloth", r=0.035, color=front)
        if not k.low:
            k.sweep(curve([(-0.05, 0.41, 0.03), (0, 0.46, 0.035), (0.05, 0.41, 0.03)], 3), (0.004, 0.011), "pack_cloth", "rect", color="#1f2124")
            for s in (-1, 1):
                k.sweep(curve([(s * 0.07, 0.38, 0.075), (s * 0.11, 0.24, 0.12), (s * 0.1, 0.06, 0.08)], 4), (0.005, 0.02), "pack_cloth", "rect", color="#1f2124")


def tower(k, x, y, seed):
    """A desktop computer on the floor under its table."""
    white = seed % 3 == 0
    k.box(x - 0.1, x + 0.1, y + 0.012, y + 0.43, -0.13, 0.27, "plastic_black", r=0.005, color="#c9cac7" if white else "#1b1c1f")
    k.box(x - 0.092, x + 0.092, y + 0.03, y + 0.42, -0.136, -0.129, "grille", r=0)
    if not k.low:
        k.box(x - 0.092, x - 0.088, y + 0.05, y + 0.4, -0.1385, -0.135, "led", r=0, color=("#8fd0ff", "#ffb27a", "#a8e29a")[seed % 3])
        for sx in (-1, 1):
            for z in (-0.09, 0.23):
                k.box(x + sx * 0.08 - 0.012, x + sx * 0.08 + 0.012, y, y + 0.012, z - 0.012, z + 0.012, "rubber", r=0)


def power_strip(k, x, y, z, turn, seed):
    with k.at(x, y, z, turn=turn):
        k.box(-0.16, 0.16, 0, 0.038, -0.026, 0.026, "plastic_white", r=0.005)
        if k.low:
            return
        for i in range(5):
            a = -0.128 + i * 0.058
            if (seed + i * 3) % 4:
                k.box(a - 0.019, a + 0.019, 0.036, 0.075, -0.018, 0.018, "plastic_black", r=0.004)
                k.sweep(curve([(a, 0.075, 0), (a, 0.11, 0.02), (a + 0.02, 0.09, 0.09), (a + 0.03, 0.006, 0.14)], 4), 0.003, "plastic_black", sides=5)
            else:
                k.lathe([(0.019, 0.0385), (0.016, 0.0388), (0, 0.0386)], "keys", 10, a, 0)
        k.box(0.142, 0.152, 0.038, 0.043, -0.008, 0.008, "exit", r=0, color="#ff6a4a")


def place(k, t):
    """All of one place at the tables: the plan's row `i`. The origin is on the floor under its middle."""
    p = plan.PLACES[t["i"]]
    h, s = plan.TABLE["h"], p["seed"]
    with k.at(0, h, p["back"], turn=p["turn"]):
        if p["kind"] == "laptop":
            laptop(k, p["lid"], p["lean"], p["glow"], stickers=s % 4)
            with k.at(0.27, 0, -0.17):
                k.slab([(x, z) for x, z in round_rect(0.2, 0.2, 0.014, 2)], 0.0, 0.0025, "pad", r=0, color=("#23262b", "#2f4456", "#4a2c30")[s % 3])
            mouse(k, 0.27, -0.17, -6 + s % 13, "#d5d6d3" if s % 5 == 0 else None)
            if not k.low:
                k.sweep(curve([(0.27, 0.012, -0.115), (0.25, 0.004, -0.06), (0.2, 0.004, -0.02), (0.172, 0.01, -0.09)], 4), 0.0022, "plastic_black", sides=4)
        elif p["kind"] == "pc":
            monitor(k, p["lean"], p["glow"], s)
            keyboard(k, -0.01, -0.21, 0, "#cfd0cc" if s % 4 == 0 else "#1c1d20")
            with k.at(0.31, 0, -0.2):
                k.slab([(x, z) for x, z in round_rect(0.24, 0.21, 0.014, 2)], 0.0, 0.0025, "pad", r=0, color=("#23262b", "#28394c", "#3b2f4a")[s % 3])
            mouse(k, 0.30, -0.22, -4 + s % 9)
            if not k.low:
                k.sweep(curve([(0.30, 0.012, -0.165), (0.29, 0.004, -0.06), (0.2, 0.004, 0.1), (0.12, 0.004, 0.3)], 4), 0.0022, "plastic_black", sides=4)
                k.sweep(curve([(-0.01, 0.01, -0.14), (-0.05, 0.004, 0.02), (-0.08, 0.004, 0.3)], 4), 0.0022, "plastic_black", sides=4)
        else:                                                             # still to come: a strip of tape with the place's cable on it
            if not k.low:
                k.sweep(curve([(0.05, 0.004, 0.35), (0.02, 0.004, 0.12), (-0.08, 0.004, 0.02), (-0.02, 0.004, -0.06)], 5), 0.0028, "cable_blue", sides=5)
                k.box(-0.03, -0.008, 0.0, 0.009, -0.082, -0.055, "plastic_white", r=0.002)
        busy = p["kind"] != "none"
        if p["head"] == "table" and busy:
            headset(k, -0.29, 0.1 if p["kind"] == "laptop" else -0.02, 25 + s % 60)
        if p["cup"]:
            drink(k, p["cup"], -0.27 + 0.03 * (s % 3) / 3, -0.12 - 0.05 * (s % 2), s)
        if p["snack"]:
            snack(k, p["snack"], (0.24 if p["kind"] == "laptop" else -0.33) + 0.02 * (s % 2), 0.13 + 0.04 * (s % 3) / 3, s)
        if not k.low and busy and s % 3 == 1:                              # a phone face down, or a note
            with k.at(-0.2, 0, -0.29, turn=s % 30):
                k.box(-0.037, 0.037, 0, 0.009, -0.075, 0.075, "plastic_black", r=0.003)
    if p["kind"] == "pc":
        tower(k, -0.24 if s % 2 else 0.25, 0.0, s)
    if p["bag"] and (busy or s % 2):
        backpack(k, 0.2 if p["kind"] != "pc" or s % 2 else -0.22, 0.0, -0.16 if p["kind"] != "pc" else 0.12, 150 + s % 50, s)
    if p["s"] % 2 == 0 and busy:                                          # one strip of sockets for two places, on the floor behind
        power_strip(k, 0.36, 0.0, 0.22, 4 - s % 9, s)
    if busy and not k.low:                                                # the network cable: over the table's far edge, down to the bundle
        c = ("cable_grey", "cable_blue", "cable_yellow", "cable_grey")[s % 4]
        x = 0.05 + 0.02 * (s % 5)
        z0 = -0.02 if p["kind"] == "laptop" else 0.2
        k.sweep(curve([(x, h + 0.004, z0), (x + 0.02, h + 0.004, 0.24), (x + 0.03, h + 0.003, 0.365), (x + 0.03, h - 0.05, 0.392), (x + 0.02, 0.35, 0.385), (x + 0.02, 0.04, 0.36), (x + 0.07, 0.008, 0.315)], 4), 0.0028, c, sides=5)


# ---------------------------------------------------------------- the network
def rack(k, t=None):
    """A low open rack against the wall (z 0): three switches with their patch cables, a router on top, a quiet power box below."""
    w, d, h = 0.27, 0.5, 0.98
    m = "black_metal"
    for sx in (-1, 1):
        for z in (-0.03, -d + 0.03):
            k.box(sx * w - 0.018, sx * w + 0.018, 0.02, h, z - 0.018, z + 0.018, m, r=0.002)
    k.box(-w - 0.018, w + 0.018, h, h + 0.02, -d, 0, m, r=0.003)
    k.box(-w - 0.018, w + 0.018, 0.06, 0.08, -d, 0, m, r=0.003)
    k.box(-0.22, 0.22, 0.08, 0.3, -d + 0.06, -0.05, "plastic_black", r=0.006)
    k.box(-0.05, 0.05, 0.2, 0.25, -d + 0.057, -d + 0.061, "led", r=0, color="#9ed8b0")
    rnd = np.random.default_rng(5)
    for j, y in enumerate((0.63, 0.72, 0.81)):
        k.box(-w + 0.02, w - 0.02, y, y + 0.044, -d - 0.028, -0.12, "steel_dark", r=0.002)
        k.box(-w + 0.03, w - 0.03, y + 0.004, y + 0.02, -d - 0.0305, -d - 0.028, "keys", r=0)
        if k.low:
            continue
        for i in range(12):
            if rnd.random() < 0.28:
                continue
            x = -0.225 + i * 0.041
            c = ("cable_blue", "cable_grey", "cable_yellow", "cable_grey", "cable_blue")[int(rnd.integers(5))]
            k.box(x - 0.006, x + 0.006, y + 0.006, y + 0.017, -d - 0.045, -d - 0.029, "plastic_white", r=0)
            s = 1 if x > 0 else -1
            k.sweep(curve([(x, y + 0.011, -d - 0.045), (x + 0.004 * s, y - 0.006, -d - 0.085 - 0.02 * rnd.random()), (x + s * 0.03, y - 0.07 - 0.02 * rnd.random(), -d - 0.07), (s * (w - 0.005), y - 0.12, -d - 0.02), (s * (w + 0.004), 0.3, -d + 0.05), (s * (w + 0.0), 0.02, -d - 0.02)], 3), 0.003, c, sides=4)
    k.box(-0.13, 0.13, h + 0.02, h + 0.05, -0.38, -0.2, "plastic_white", r=0.006)
    for x in (-0.1, 0.1):
        k.sweep([(x, h + 0.04, -0.21), (x * 1.15, h + 0.2, -0.2)], 0.0045, "plastic_white", sides=6)


def coil(k, x, y, z, r, mat, turns=3, tilt=0, turn=0):
    with k.at(x, y, z, turn=turn, tilt=tilt):
        for i in range(1 if k.low else turns):
            a = np.linspace(0, 2 * math.pi, 9 if k.low else 19)[:-1]
            k.sweep([(r * (1 + 0.05 * math.sin(3 * q + i)) * math.cos(q), 0.008 * i + 0.004 * math.sin(2 * q + i), r * (1 + 0.04 * math.cos(2 * q + i)) * math.sin(q)) for q in a], 0.0042 if not k.low else 0.012, mat, sides=4, closed=True)


def cable_box(k, t=None):
    """A crate of spare cables."""
    w, d, h = 0.21, 0.16, 0.26
    for x0, x1, z0, z1 in ((-w, w, -d, -d + 0.008), (-w, w, d - 0.008, d), (-w, -w + 0.008, -d, d), (w - 0.008, w, -d, d)):
        k.box(x0, x1, 0, h, z0, z1, "plastic_blue", r=0.002)
    k.box(-w, w, 0, 0.012, -d, d, "plastic_blue", r=0)
    k.box(-w + 0.01, w - 0.01, 0.012, 0.16, -d + 0.01, d - 0.01, "keys", r=0)
    for i, (x, z, m) in enumerate(((-0.09, -0.02, "cable_grey"), (0.08, 0.03, "cable_blue"), (0.0, -0.03, "cable_yellow"), (0.1, -0.05, "plastic_black"), (-0.08, 0.05, "cable_blue"))[:3 if k.low else 5]):
        coil(k, x, 0.18 + 0.016 * i, z, 0.075, m, 3, tilt=12 * (i % 3 - 1), turn=40 * i)


def cables(k):
    """The bundles on the floor, taped down: along each row under its tables, up both sides of the aisle, over it to the rack under a
    rubber ramp behind the last row."""
    mats = ("cable_grey", "cable_blue", "cable_grey", "cable_yellow", "plastic_black")
    left, right = plan.TABLES[1] + plan.TABLE["long"] - 0.06, plan.TABLES[2] + 0.06            # the aisle's two sides, under the tables' ends
    cross = plan.ROWS[-1] + 0.62
    rnd = np.random.default_rng(12)

    def bundle(pts, n, seed):
        pts = np.asarray(pts, float)
        way = np.gradient(pts, axis=0)
        across = np.stack([-way[:, 1], way[:, 0]], 1)
        across /= np.linalg.norm(across, axis=1, keepdims=True)
        for i in range(1 if k.low else n):
            off = (i - (n - 1) / 2) * 0.0085
            wob = [0.006 * math.sin(j * 1.7 + i * 2.1 + seed) for j in range(len(pts))]
            q = pts + across * (off + np.array(wob))[:, None] if not k.low else pts
            k.sweep([(u, 0.006 + 0.005 * (i % 2), d) for u, d in q], 0.0042 if not k.low else 0.014, mats[(i + seed) % 5], sides=5 if not k.low else 4)
    line = lambda a, b, n: [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]
    for r, d in enumerate(plan.ROWS):
        z = d + 0.31
        bundle(line((plan.TABLES[0] + 0.26, z), (left, z), 6), 4, r)
        bundle(line((plan.TABLES[3] + plan.TABLE["long"] - 0.1, z), (right, z), 6), 4, r + 2)
    first = plan.ROWS[0] + 0.31
    bundle(line((left, first), (left, cross), 12), 6, 1)
    bundle(line((right, first), (right, cross), 12), 6, 3)
    ru, rd = plan.RACK
    bundle([(left, cross - 0.02), (left + 0.12, cross), *line((left + 0.3, cross), (ru - 1.3, cross), 9), (ru - 0.94, cross + 0.05), (ru - 0.74, cross + 0.18), (ru - 0.69, rd - 0.26)], 6, 2)
    if not k.low:
        for x in (left, right):
            for i, d in enumerate(np.arange(first + 0.45, cross - 0.1, 0.92)):
                with k.at(x + rnd.uniform(-0.01, 0.01), 0.0, d, turn=rnd.uniform(-6, 6)):
                    k.sheet(lambda u, v: ((u - 0.5) * 0.21, 0.0012 + 0.0135 * math.exp(-((u - 0.5) * 6.4) ** 2), (v - 0.5) * 0.05), 8, 1, "tape", out=(0, -1, 0))
        for u in np.linspace(right + 0.35, ru - 1.35, 4):
            with k.at(u, 0, cross, turn=90 + rnd.uniform(-6, 6)):
                k.sheet(lambda a, v: ((a - 0.5) * 0.21, 0.0012 + 0.0135 * math.exp(-((a - 0.5) * 6.4) ** 2), (v - 0.5) * 0.05), 8, 1, "tape", out=(0, -1, 0))
    # the ramp over the bundle where people walk
    a, b = plan.TABLES[1] + plan.TABLE["long"] + 0.02, plan.TABLES[2] - 0.02
    ring = [(-0.16, 0.0), (-0.06, 0.032), (0.06, 0.032), (0.16, 0.0)]
    for i, (p, q) in enumerate(zip(ring, ring[1:])):
        n = (-(q[1] - p[1]), q[0] - p[0])
        k.quad((a, p[1] + 0.002, cross + p[0]), (b - a, 0, 0), (0, q[1] - p[1], q[0] - p[0]), (0, n[1], n[0]), "rubber" if i != 1 else "cable_yellow", "#c7a12a" if i == 1 else None)


# ---------------------------------------------------------------- the bar
def hall_bar(k, t=None):
    """The bar, long along x, its front (where the glasses go over) to -z: boards under a dark wooden top, a brass rail for the feet."""
    b = plan.BAR
    w, d, h = (b["d1"] - b["d0"]) / 2, (b["u1"] - b["u0"]) / 2, b["top"]
    k.box(-w, w, 0.09, h - 0.04, -d + 0.05, d - 0.02, "bar_front", r=0)
    k.box(-w + 0.03, w - 0.03, 0, 0.09, -d + 0.09, d - 0.05, "stage_black", r=0)
    n = 2 if k.low else 5
    for i in range(n + 1):                                                 # upright battens over the boards
        x = -w + 0.03 + (2 * w - 0.06) * i / n
        k.box(x - 0.03, x + 0.03, 0.09, h - 0.04, -d + 0.034, -d + 0.05, "oak", r=0.003)
    k.box(-w, w, h - 0.14, h - 0.04, -d + 0.03, -d + 0.05, "oak", r=0.003)
    with finer(k, 0.16):
        k.box(-w - 0.03, w + 0.03, h - 0.04, h, -d - 0.02, d + 0.02, "oak_dark", r=0.007)
    k.sweep([(-w + 0.05, 0.18, -d - 0.07), (w - 0.05, 0.18, -d - 0.07)], 0.018, "brass", sides=6 if k.low else 10)
    for x in np.linspace(-w + 0.2, w - 0.2, 3 if k.low else 4):
        k.sweep([(x, 0.18, -d - 0.07), (x, 0.14, -d + 0.05)], 0.009, "brass", sides=6)
    S.taps(k, 0.35, 0.02, h)
    k.box(-1.0, -0.62, h, h + 0.16, 0.0, 0.24, "plastic_black", r=0.012)          # the till, seen from behind; its little box of change
    k.box(-0.98, -0.64, h + 0.16, h + 0.2, 0.02, 0.22, "steel_dark", r=0.004)
    for i in range(0 if k.low else 9):                                    # glasses upside down on a cloth
        S.tumbler(k, 1.0 + (i % 3) * 0.085, -0.02 + (i // 3) * 0.085, h + 0.003)
    k.box(0.94, 1.24, h, h + 0.003, -0.07, 0.21, "tea_cloth", r=0)
    snack(k_up(k, h), "bowl", -0.2, -0.12, 3)
    snack(k_up(k, h), "bowl", 1.45, 0.02, 4)
    if not k.low:
        for i, (x, z, a) in enumerate(((-1.35, -0.15, 10), (-0.42, -0.17, -14), (0.75, -0.16, 32))):
            C.beer_mat(k, x, z, h, a)
        S.beer(k, -1.35, -0.15, h + 0.002)
        k.lathe([(0, 0), (0.045, 0), (0.045, 0.12), (0.042, 0.12), (0.042, 0.004), (0, 0.004)], "steel", 14, 1.62, 0.12, h)
        for i in range(7):
            k.sweep([(1.62 + 0.02 * math.cos(i), h + 0.01, 0.12 + 0.02 * math.sin(i)), (1.62 + 0.05 * math.cos(i), h + 0.21, 0.12 + 0.05 * math.sin(i))], 0.003, "plastic_red" if i % 2 else "sheet", sides=5)


def k_up(k, y):
    """`k` moved up for good for one call: a small helper for things made for a table at y 0."""
    class Up:
        low, group = k.low, k.group

        def __getattr__(self, name):
            f = getattr(k, name)
            if not callable(f):
                return f

            def g(*a, **q):
                if name in ("at", "into"):
                    return f(*a, **q) if name == "into" else _lift(k, y, a, q)
                with k.at(0, y, 0):
                    return f(*a, **q)
            return g
    return Up()


class _lift:
    def __init__(self, k, y, a, q):
        self.k, self.y, self.a, self.q = k, y, a, q

    def __enter__(self):
        self.o = self.k.at(0, self.y, 0)
        self.o.__enter__()
        self.i = self.k.at(*self.a, **self.q)
        return self.i.__enter__()

    def __exit__(self, *e):
        self.i.__exit__(*e)
        self.o.__exit__(*e)


def bar_shelves(k, t):
    """On the wall over the back counter (y 0 the counter's top): two long shelves of dark oak, `long` metres, glasses on the lower one,
    bottles on the upper; under each a thin line of warm light."""
    w = t["long"] / 2
    for y, deep in ((0.56, 0.24), (0.96, 0.2)):
        k.box(-w, w, y - 0.032, y, -deep, 0, "oak_dark", r=0.004)
        k.box(-w + 0.03, w - 0.03, y - 0.038, y - 0.032, -deep + 0.02, -deep + 0.035, "gold_in", r=0, color="#ffe3b4")
        k.lamp("strip", 0, y - 0.05, -deep + 0.03, way=(0, -1, 0.35), long=2 * w - 0.1, wide=0.02, colour=(1.0, 0.74, 0.44), w=0.5)
        for x in np.linspace(-w + 0.3, w - 0.3, 3 if k.low else 4):         # iron brackets
            k.box(x - 0.012, x + 0.012, y - 0.04, y - 0.032, -deep + 0.04, 0, "black_metal", r=0)
            k.box(x - 0.012, x + 0.012, y - 0.2, y - 0.032, -0.008, 0, "black_metal", r=0)
    S.shelf_of_bottles(k, -w + 0.05, w - (0.9 if k.low else 0.05), 0.96, -0.11, 21)
    if k.low:
        return
    x, kind = -w + 0.11, 0
    while x < w - 0.08:                                                    # glasses two deep in groups, a pile of saucers and cups between
        if kind % 4 == 3:
            for i in range(5):
                k.lathe([(0, 0), (0.05, 0.001), (0.072, 0.01), (0.07, 0.013), (0.045, 0.006), (0, 0.006)], "ceramic", 14, x + 0.04, -0.12, 0.56 + i * 0.011)
            x += 0.2
        else:
            r, h = ((0.034, 0.1), (0.037, 0.14), (0.03, 0.085))[kind % 3]
            for i in range(5):
                for z in (-0.17, -0.085):
                    S.tumbler(k, x + i * (2 * r + 0.012), z, 0.56, r=r, h=h)
            x += 5 * (2 * r + 0.012) + 0.07
        kind += 1


def drinks(k, t):
    """On a table where people sit for a drink (y 0 its top): glasses at the chairs, a bowl of crisps, a bottle in the middle."""
    s = t.get("seed", 1)
    snack(k, "bowl", 0.03, 0.02, s)
    drink(k, "bottle", -0.13, 0.07, s)
    for i, (x, z) in enumerate(((-0.36, -0.22), (0.38, -0.2), (-0.4, 0.23), (0.33, 0.21))):
        drink(k, ("glass", "mug", "glass", "can")[(i + s) % 4], x + 0.03 * math.sin(s * 2 + i * 5), z, s + i)
    if not k.low:
        for i, (x, z, a) in enumerate(((-0.33, -0.1, 12), (0.24, 0.06, -20))):
            C.beer_mat(k, x, z, 0.0, a)


def welcome(k, t=None):
    """The welcome table by the entrance (y 0 its top): the list on a clipboard, a pen, a cash box, a bowl of sweets, a small plant."""
    with k.at(-0.12, 0, 0.0, turn=184):
        k.box(-0.11, 0.11, 0, 0.006, -0.16, 0.16, "oak_pale", r=0.002)
        k.box(-0.1, 0.1, 0.006, 0.0085, -0.15, 0.13, "sheet", r=0)
        k.box(-0.035, 0.035, 0.006, 0.02, 0.125, 0.155, "steel", r=0.003)
        if not k.low:
            for i in range(9):
                k.box(-0.085, 0.02 + 0.05 * ((i * 7) % 3) / 2, 0.0086, 0.009, 0.09 - i * 0.026, 0.094 - i * 0.026, "keys", r=0)
    k.box(0.22, 0.48, 0, 0.09, 0.02, 0.2, "steel_blue", r=0.006)
    k.box(0.32, 0.38, 0.045, 0.056, 0.012, 0.022, "steel", r=0.002)
    snack(k, "bowl", -0.42, 0.06, 4)
    k.lathe([(0, 0), (0.05, 0), (0.06, 0.1), (0.055, 0.1), (0, 0.085)], "ceramic", 10 if k.low else 18, 0.1, 0.2, color="#b8573b")
    for i in range(5 if k.low else 13):
        k.leaf((0.1, 0.09, 0.2), (math.cos(i * 2.4), 0.55 + 0.9 * (i % 3) / 2, math.sin(i * 2.4)), 0.11 + 0.03 * math.sin(i * 1.9), "leaf" if i % 3 else "leaf_pale", 0.5)
    if not k.low:
        k.sweep([(0.03, 0.006, -0.1), (0.1, 0.006, 0.02)], 0.004, "plastic_blue", sides=6)


def back_counter(k, t=None):
    """Against the wall under the shelves: two fridges with glass doors, lit inside, cupboards, a coffee machine, crates of glasses."""
    b = plan.BACK_BAR
    w, d, h = (b["d1"] - b["d0"]) / 2, b["deep"], b["top"]
    k.box(-w, w, h - 0.035, h, -d, 0, "worktop", r=0.004)
    k.box(-w + 0.02, w - 0.02, 0, 0.08, -d + 0.07, -0.02, "stage_black", r=0)
    for i, x0 in enumerate((-w, -w + 1.7)):                                # a fridge of two doors on the left; cupboards on the right
        if i == 0:
            x1 = x0 + 1.7
            k.box(x0, x1, 0.08, h - 0.035, -0.06, -0.02, "stage_black", r=0)
            for a, c in ((x0, x0 + 0.03), (x1 - 0.03, x1), ((x0 + x1) / 2 - 0.02, (x0 + x1) / 2 + 0.02)):
                k.box(a, c, 0.08, h - 0.035, -d + 0.02, -0.02, "steel_dark", r=0)
            for y0, y1 in ((0.08, 0.14), (h - 0.1, h - 0.035)):
                k.box(x0, x1, y0, y1, -d + 0.02, -0.02, "steel_dark", r=0)
            k.box(x0 + 0.03, x1 - 0.03, h - 0.108, h - 0.1, -d + 0.05, -d + 0.09, "panel_light", r=0)
            for a in (x0 + 0.03, (x0 + x1) / 2 + 0.02):
                k.lamp("panel", a + 0.39, h - 0.12, -d + 0.09, long=0.7, wide=0.04, colour=(0.85, 0.94, 1.0), w=4.5)
            for y in (0.14, 0.42):
                k.box(x0 + 0.03, x1 - 0.03, y, y + 0.006, -d + 0.06, -0.06, "steel", r=0)
                rnd = np.random.default_rng(int(y * 100))
                for q in range(2 if not k.low else 1):
                    x = x0 + 0.08
                    while x < x1 - 0.06:
                        if abs(x - (x0 + x1) / 2) > 0.055:
                            m = int(rnd.integers(4))
                            hh = 0.2 if m != 2 else 0.115
                            col = ("#7a4a1c", "#2f5a3a", "#c4c6c4", "#b0732a")[m]
                            k.lathe([(0, 0), (0.03, 0), (0.03, hh * 0.62), (0.012, hh * 0.86), (0.012, hh), (0, hh)] if m != 2 else [(0, 0), (0.032, 0), (0.032, hh), (0, hh)],
                                    "bottle" if m != 2 else "steel", 6 if k.low else 9, x, -d + 0.1 + q * 0.1, y + 0.006, col)
                        x += 0.082 if not k.low else 0.12
            if not k.low:
                with k.into(k.group + ":glass"):
                    for a, c in ((x0 + 0.03, (x0 + x1) / 2 - 0.02), ((x0 + x1) / 2 + 0.02, x1 - 0.03)):
                        k.quad((a, 0.14, -d + 0.03), (c - a, 0, 0), (0, h - 0.24, 0), (0, 0, -1), "glass")
            for x in ((x0 + x1) / 2 - 0.07, (x0 + x1) / 2 + 0.07):
                k.sweep([(x, 0.3, -d - 0.005), (x, 0.62, -d - 0.005)], 0.008, "steel", sides=7)
        else:
            k.box(x0, w, 0.08, h - 0.035, -d + 0.03, -0.02, "cupboard", r=0)
            for j in range(3):
                a = x0 + j * (w - x0) / 3
                k.box(a + 0.006, a + (w - x0) / 3 - 0.006, 0.09, h - 0.045, -d + 0.012, -d + 0.03, "cupboard", r=0.003)
                k.box(a + 0.2, a + 0.34, h - 0.13, h - 0.118, -d - 0.004, -d + 0.012, "steel_dark", r=0.002)
    with k.at(0.75, h, -0.27):                                             # the coffee machine: a steel urn on a base, a red light
        k.lathe([(0, 0), (0.135, 0), (0.135, 0.03), (0.115, 0.04), (0.115, 0.34), (0.1, 0.375), (0.03, 0.39), (0.03, 0.42), (0, 0.42)], "steel", 12 if k.low else 26, hard=0.9)
        k.box(-0.014, 0.014, 0.075, 0.11, -0.17, -0.1, "plastic_black", r=0.003)
        k.box(0.03, 0.045, 0.012, 0.022, -0.137, -0.13, "exit", r=0, color="#ff6a4a")
    for i in range(3):                                                     # crates of clean glasses
        with k.at(1.3, h + 0.0, -0.3) if i == 0 else k.at(1.3 + 0.0 * i, h + 0.13 * i, -0.3, turn=1.5 * i):
            for x0, x1, z0, z1 in ((-0.2, 0.2, -0.2, -0.19), (-0.2, 0.2, 0.19, 0.2), (-0.2, -0.19, -0.2, 0.2), (0.19, 0.2, -0.2, 0.2)):
                k.box(x0, x1, 0, 0.1, z0, z1, "plastic_blue", r=0, color="#4a5a55")
            for j in range(0 if k.low or i < 2 else 16):
                S.tumbler(k, -0.14 + (j % 4) * 0.093, -0.14 + (j // 4) * 0.093, 0.02, h=0.1)
    if not k.low:
        for i in range(6):
            S.cup(k, 0.42 + 0.085 * (i % 3), -0.2 - 0.09 * (i // 3), h)
        S.shelf_of_bottles(k, -w + 0.1, -0.3, h, -0.16, 9)


def hall_stool(k, t=None):
    """A bar stool: a round seat of black leatherette, four legs of steel tube with a ring for the feet."""
    k.lathe([(0, 0.735), (0.15, 0.735), (0.165, 0.748), (0.165, 0.775), (0.15, 0.793), (0.08, 0.8), (0, 0.8)], "leather_black", 12 if k.low else 24)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        k.sweep([(0.09 * math.cos(a), 0.735, 0.09 * math.sin(a)), (0.19 * math.cos(a), 0.0, 0.19 * math.sin(a))], 0.0115, "tube_grey", sides=5 if k.low else 8)
    r = 0.155
    k.sweep([(r * math.cos(a), 0.26, r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 9 if k.low else 21)[:-1]], 0.009, "tube_grey", sides=6, closed=True)


def high_table(k, t):
    """A standing table under its stretch cover, for who comes to watch."""
    n = 14 if k.low else 32
    k.lathe([(0.33, 0.02), (0.27, 0.12), (0.14, 0.5), (0.125, 0.62), (0.16, 0.84), (0.27, 1.045), (0.305, 1.085), (0.305, 1.098), (0.295, 1.105), (0, 1.106)], "stretch", n, hard=2)
    if k.low:
        return
    s = t.get("seed", 1)
    up = k_up(k, 1.106)
    snack(up, "bowl", 0.02, 0.05, s)
    for i in range(3):
        a = s + i * 2.2
        drink(up, ("glass", "can", "bottle")[(i + s) % 3], 0.19 * math.cos(a), 0.19 * math.sin(a), s + i)


# ---------------------------------------------------------------- along the walls
def chair_stack(k, t):
    """Stacking chairs in a stack on a low trolley."""
    k.box(-0.25, 0.25, 0.1, 0.13, -0.28, 0.28, "tube_grey", r=0.003)
    for sx in (-1, 1):
        for z in (-0.22, 0.22):
            with k.at(sx * 0.2, 0.05, z, roll=90):
                k.lathe([(0, -0.014), (0.045, -0.014), (0.05, -0.008), (0.05, 0.008), (0.045, 0.014), (0, 0.014)], "rubber", 8 if k.low else 14)
    n = t["n"]
    low, k.low = k.low, True                                              # a stack is seen as a stack: the light version of each chair
    for i in range(n):
        with k.at(0.0, 0.12 + i * 0.082, 0.03 - i * 0.012, turn=0.6 * math.sin(i * 2.3)):
            stack_chair(k, dict(seat=(i * 7) % 3))
    k.low = low


def folded_tables(k, t):
    """Tables folded flat, stood on edge against the wall (z 0)."""
    w, h = plan.TABLE["long"] / 2, plan.TABLE["deep"]
    for i in range(t["n"]):
        with k.at(0.02 * math.sin(i * 2), 0.005, -0.03 - i * 0.052, tilt=3.0):
            k.box(-w, w, 0, h, -0.022, 0.0, "table_top", r=0.002)
            k.box(-w - 0.002, w + 0.002, h - 0.003, h + 0.002, -0.024, 0.002, "table_edge", r=0)
            if i == t["n"] - 1:
                for x in (-w + 0.12, w - 0.12):
                    k.box(x - 0.012, x + 0.012, 0.06, h - 0.06, -0.044, -0.024, "tube_grey", r=0.002)
                k.box(-w + 0.12, w - 0.12, 0.1, 0.12, -0.042, -0.024, "tube_grey", r=0.002)
                k.box(-w + 0.12, w - 0.12, h - 0.12, h - 0.1, -0.042, -0.024, "tube_grey", r=0.002)


def notice_board(k, t):
    """A cork board with papers pinned to it: a few lines of grey, a drawing, no words."""
    w, h = t["w"] / 2, t["h"] / 2
    k.box(-w, w, -h, h, -0.014, 0, "felt_board", r=0)
    around(k, -w, w, -h, h, ((0, 0), (0, 0.02), (0.022, 0.022), (0.026, 0.0)), "oak")
    rnd = np.random.default_rng(t.get("seed", 3))
    at = [(-w + 0.17 + i * (2 * w - 0.3) / 4, (-1) ** i * 0.12 * h) for i in range(5)]
    for i, (x, y) in enumerate(at):
        a, b = 0.105, 0.145
        with k.at(x + rnd.uniform(-0.02, 0.02), y + rnd.uniform(-0.05, 0.05), -0.0145 - 0.0006 * i, roll=rnd.uniform(-4, 4)):
            plane(k, -a, a, -b, b, 0, "sheet", color=("#e9e6dc", "#e8dfa8", "#cfe0dc", "#e9e6dc", "#eacfc4")[i])
            if k.low:
                continue
            for j in range(5):
                plane(k, -a + 0.02, a - 0.02 - 0.05 * rnd.random(), b - 0.05 - j * 0.032, b - 0.042 - j * 0.032, -0.0006, "sheet", color="#9a988f")
            plane(k, -a + 0.02, a - 0.02, -b + 0.02, -b + 0.09, -0.0006, "sheet", color=("#7da0b0", "#c27a55", "#7d9a6a", "#b0a060", "#8a7aa0")[i])
            with k.at(0, b - 0.012, 0, tilt=-90):
                k.lathe([(0.006, 0), (0.005, 0.006), (0, 0.007)], "plastic_red", 7)


def wall_clock(k, t=None):
    """A round clock: two hands, twelve marks, no figures."""
    with k.at(0, 0, 0, tilt=-90):
        k.lathe([(0.17, 0), (0.17, 0.03), (0.16, 0.036), (0.152, 0.03), (0.152, 0.022), (0, 0.022)], "plastic_black", 14 if k.low else 30, hard=1)
        k.lathe([(0.15, 0.0225), (0, 0.0226)], "sheet", 14 if k.low else 30)
    for i in range(0 if k.low else 12):
        with k.at(0, 0, -0.0235, roll=30 * i):
            plane(k, -0.004, 0.004, 0.115, 0.14, 0, "keys")
    for roll, a, w in ((-222, 0.08, 0.006), (-40, 0.12, 0.0045)):
        with k.at(0, 0, -0.0245, roll=roll):
            plane(k, -w, w, -0.02, a, 0, "keys")


def first_aid(k, t=None):
    """A green box with a white cross."""
    k.box(-0.14, 0.14, -0.1, 0.1, -0.1, 0, "plastic_white", r=0.006, color="#2f7f52")
    plane(k, -0.045, 0.045, -0.015, 0.015, -0.1005, "sheet")
    plane(k, -0.015, 0.015, -0.045, 0.045, -0.1006, "sheet")


def exit_sign(k, t):
    """The green light over a way out: a plain white arrow, down to the door under it (or with `way` to one side). y 0 its foot."""
    k.box(-0.15, 0.15, 0, 0.13, -0.05, 0, "plastic_white", r=0.004)
    plane(k, -0.142, 0.142, 0.008, 0.122, -0.0505, "exit")
    if k.low:
        return
    s = t.get("way", 0)
    if not s:
        plane(k, -0.01, 0.01, 0.05, 0.106, -0.051, "sheet")
        k.add([(-0.036, 0.056, -0.0512), (0.036, 0.056, -0.0512), (0, 0.018, -0.0512)], [(0, 0, -1)] * 3, [(0, 0), (1, 0), (0, 1)], [(0, 1, 2)], "sheet")
        return
    plane(k, -0.05, 0.04, 0.055, 0.075, -0.051, "sheet")
    k.add([(s * 0.03, 0.03, -0.0512), (s * 0.075, 0.065, -0.0512), (s * 0.03, 0.1, -0.0512)], [(0, 0, -1)] * 3, [(0, 0), (1, 0), (0, 1)], [(0, 1, 2)], "sheet")


def coat_rail(k, t):
    """A rail on wheels, winter coats on hangers side by side."""
    w, m = t.get("long", 1.4) / 2, "steel_dark"
    for sx in (-1, 1):
        k.sweep([(sx * w, 0.07, 0), (sx * w, 1.62, 0)], 0.0145, m, sides=6 if k.low else 9)
        k.sweep([(sx * w, 0.08, -0.22), (sx * w, 0.08, 0.22)], 0.0145, m, sides=6 if k.low else 9)
        for z in (-0.21, 0.21):
            k.ball(0.032, "rubber", sx * w, 0.034, z, 7, 5)
    for y in (0.16, 1.62):
        k.sweep([(-w, y, 0), (w, y, 0)], 0.0145 if y > 1 else 0.01, m, sides=6 if k.low else 9)
    rnd = np.random.default_rng(t.get("seed", 1))
    n = t["n"]
    cols = ("#2f3b34", "#57493a", "#3a3f4a", "#7a2f27", "#23262b", "#6a5a44", "#2b4257", "#8a7f6c", "#40352f", "#4d5a4a")
    for i in range(n):
        x = -w + 0.11 + (2 * w - 0.22) * i / max(1, n - 1) + rnd.uniform(-0.015, 0.015)
        c, L = cols[int(rnd.integers(len(cols)))], float(rnd.uniform(0.76, 0.98))
        if not k.low:
            k.sweep(curve([(x, 1.52, 0), (x, 1.6, 0), (x, 1.645, 0.012), (x, 1.638, -0.014)], 2), 0.003, "steel", sides=4)
        with k.at(x, 1.54, 0.0, turn=90 + rnd.uniform(-7, 7)):
            with k.at(0, 0, 0.075):
                if k.low:
                    k.cushion(-0.2, 0.2, -L, 0, -0.13, -0.02, "wool_grey", r=0.05, color=c)
                else:
                    S.coat(k, "wool_grey", c, L, 40 + i, "#b59a63" if i % 5 == 2 else None)


# ---------------------------------------------------------------- the stage
def hall_stage(k, t=None):
    """The stage's deck and its front with two strips of coloured light under the edge, the step up to it. Built where it stands."""
    s, st = plan.STAGE, plan.STEPS
    u0, u1, d0, d1, h = s["u0"], s["u1"], s["d0"], plan.BACK, s["h"]
    n = 5 if k.low else round((u1 - u0) / 0.6)
    for i in range(n):                                                     # platforms side by side
        a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
        for p, q in ((d0, plan.ARCH + 0.1), (plan.ARCH + 0.1, d1)):
            k.box(a + 0.0015, b - 0.0015, h - 0.03, h, p, q - 0.0015, "deck", r=0.002, grain="x", skip="-y")
    k.box(u0, u1, 0, h - 0.03, d0 + 0.03, d0 + 0.05, "stage_black", r=0)
    k.box(u0, u1, h - 0.034, h + 0.002, d0 - 0.006, d0 + 0.004, "steel_dark", r=0.001)
    m = (u0 + u1) / 2
    for a, b, mat, c in ((u0 + 0.05, m - 0.02, "strip_cyan", (0.18, 0.62, 1.0)), (m + 0.02, u1 - 0.05, "strip_rose", (1.0, 0.2, 0.5))):
        k.box(a, b, h - 0.048, h - 0.036, d0 + 0.012, d0 + 0.026, mat, r=0)
        k.lamp("strip", (a + b) / 2, h - 0.05, d0 - 0.004, way=(0, -0.75, -1), long=b - a, wide=0.03, colour=c, w=1.0)
    k.box(st["u0"], st["u1"], st["h"] - 0.028, st["h"], st["d0"], d0 + 0.02, "deck", r=0.004)
    k.box(st["u0"] + 0.02, st["u1"] - 0.02, 0, st["h"] - 0.028, st["d0"] + 0.03, d0 + 0.02, "stage_black", r=0)
    k.box(st["u0"] + 0.01, st["u1"] - 0.01, st["h"], st["h"] + 0.002, st["d0"] + 0.006, st["d0"] + 0.036, "cable_yellow", r=0)


def big_screen(k, t=None):
    """The big screen on its two feet (y 0 its foot): the page lays the picture on it. It lights the hall."""
    w, h, foot = plan.SCREEN["w"] / 2, plan.SCREEN["h"], plan.STAGE["h"] - plan.SCREEN["y"]
    k.box(-w, w, 0, h, -0.045, 0.02, "black_metal", r=0.006)
    k.box(-w + 0.03, w - 0.03, 0.03, h - 0.03, -0.048, -0.045, "screen", r=0, skip="+z")
    for s in (-1, 1):
        k.box(s * (w - 0.35) - 0.025, s * (w - 0.35) + 0.025, foot, 0.3, -0.02, 0.05, "black_metal", r=0.004)
        k.box(s * (w - 0.35) - 0.03, s * (w - 0.35) + 0.03, foot, foot + 0.03, -0.36, 0.3, "black_metal", r=0.004)
    k.lamp("panel", 0, h / 2, -0.08, way=(0, 0, -1), long=2 * w - 0.1, wide=h - 0.1, colour=(0.62, 0.8, 1.0), w=0.62)


def hall_speaker(k, t=None):
    k.sweep([(0, 0.02, 0), (0, 0.8, 0)], 0.0175, "black_metal", sides=6 if k.low else 10)
    for i in range(3):
        a = i * 2 * math.pi / 3 + 0.5
        k.sweep([(0, 0.36, 0), (0.34 * math.cos(a), 0.012, 0.34 * math.sin(a))], 0.01, "black_metal", sides=6)
    k.box(-0.17, 0.17, 0.8, 1.36, -0.15, 0.15, "stage_black", r=0.014)
    k.box(-0.15, 0.15, 0.82, 1.34, -0.1535, -0.148, "grille", r=0)


def stage_curtains(k):
    """Dark red velvet drawn aside in the stage's opening under a short one across the top; a black cloth all along behind."""
    a, b = plan.STAGE_OPEN
    top, h, z = plan.STAGE_HEAD - plan.FL, plan.STAGE["h"], plan.ARCH + 0.27
    for x0, x1, seed in ((a - 0.18, a + 0.72, 3), (b - 0.72, b + 0.1, 5)):
        curtain(k, x0, x1, h + 0.012, top + 0.08, z, "stage_red", 5 if k.low else 9, seed, 0.05)
    cloth(k, [(a - 0.1, plan.ARCH + 0.235), (b + 0.1, plan.ARCH + 0.235)], top - 0.36, top + 0.1, "stage_red", 26, 0.03, seed=8, rows=3 if k.low else 5, a_fold=4 if k.low else 6)
    u0, u1, up = plan.STAGE["u0"], plan.STAGE["u1"], plan.TC - plan.FL
    cloth(k, [(u0 + 0.06, plan.BACK - 0.1), (u1 - 0.06, plan.BACK - 0.1)], h + 0.012, up - 0.07, "stage_night", 38, 0.035, seed=2, rows=3 if k.low else 6, a_fold=3 if k.low else 6)
    rod(k, u0 + 0.02, u1 - 0.02, up - 0.045, plan.BACK - 0.1, 0.016, "black_metal", ends="")


# ---------------------------------------------------------------- the kitchen and the store
def range_(k, t=None):
    """A steel cooker of four rings with a big pan for the soup, a small hood over it."""
    s, w, d = "steel", 0.44, 0.6
    k.box(-w, w, 0.09, 0.9, -d, 0, s, r=0.004)
    k.box(-w + 0.03, w - 0.03, 0, 0.09, -d + 0.06, -0.02, "stage_black", r=0)
    k.box(-w + 0.04, w - 0.04, 0.2, 0.66, -d - 0.014, -d, "steel_dark", r=0.004)
    k.sweep([(-w + 0.08, 0.7, -d - 0.045), (w - 0.08, 0.7, -d - 0.045)], 0.009, s, sides=7)
    for i in range(5):
        with k.at(-0.32 + i * 0.16, 0.81, -d, tilt=-90):
            k.lathe([(0.022, 0), (0.02, 0.022), (0, 0.023)], "plastic_black", 9)
    for x in (-0.21, 0.21):
        for z in (-0.43, -0.17):
            k.lathe([(0.11, 0.9), (0.11, 0.906), (0, 0.906)], "iron", 10 if k.low else 18, x, z)
    S.pot(k, -0.21, -0.19, 0.906, 0.15, 0.25)
    S.pot(k, 0.2, -0.42, 0.906, 0.1, 0.13, False)
    k.box(-w, w, 1.72, 1.8, -0.48, 0, s, r=0.004)
    k.box(-0.16, 0.16, 1.8, 2.7, -0.3, 0, s, r=0)


def kitchen_units(k, t=None):
    """Three metres of cupboards: a worktop with a sink, cupboards on the wall, plates, a kettle, bread for the croques."""
    w, d = 1.5, 0.6
    k.box(-w, w, 0.88, 0.915, -d - 0.02, 0, "worktop", r=0.004)
    k.box(-w + 0.02, w - 0.02, 0, 0.09, -d + 0.06, -0.02, "stage_black", r=0)
    k.box(-w, w, 0.09, 0.88, -d + 0.02, 0, "cupboard", r=0)
    for i in range(5):
        a = -w + i * 0.6
        k.box(a + 0.004, a + 0.596, 0.1, 0.87, -d, -d + 0.02, "cupboard", r=0.003)
        k.box(a + 0.22, a + 0.38, 0.8, 0.812, -d - 0.018, -d, "steel_dark", r=0.002)
        k.box(a + 0.004, a + 0.596, 1.45, 2.08, -0.35, -0.33, "cupboard", r=0.003)
        k.box(a + 0.22, a + 0.38, 1.49, 1.502, -0.368, -0.35, "steel_dark", r=0.002)
    k.box(-w, w, 1.45, 2.08, -0.33, 0, "cupboard", r=0)
    k.box(-0.5, 0.1, 0.9155, 0.917, -0.5, -0.12, "steel_dark", r=0)
    k.sweep(curve([(-0.2, 0.915, -0.07), (-0.2, 1.17, -0.07), (-0.2, 1.22, -0.14), (-0.2, 1.17, -0.21)], 4), 0.011, "chrome", sides=7)
    for i in range(3 if k.low else 12):
        S.plate(k, 0.45, -0.3, 0.916 + i * 0.013)
    k.box(0.75, 1.12, 0.916, 0.94, -0.42, -0.16, "oak_pale", r=0.004)
    for i in range(2 if k.low else 7):
        k.box(0.78 + i * 0.045, 0.81 + i * 0.045, 0.94, 1.05, -0.36, -0.24, "bread", r=0.012)
    with k.at(-1.1, 0.916, -0.3):
        k.lathe([(0, 0), (0.085, 0), (0.08, 0.16), (0.06, 0.2), (0, 0.21)], "steel", 10 if k.low else 20, hard=1)
        k.sweep(curve([(0.06, 0.18, 0), (0.12, 0.17, 0), (0.115, 0.06, 0), (0.082, 0.04, 0)], 3), (0.006, 0.01), "plastic_black", "rect")
    k.box(-w + 0.05, w - 0.05, 1.436, 1.448, -0.32, -0.27, "panel_light", r=0)
    k.lamp("panel", 0, 1.43, -0.295, long=2.8, wide=0.05, w=1.2)


def hatch_counter(k, t=None):
    """Under the hatch, on the kitchen's side: a counter with trays ready to go through it; the shutter rolled up over it; a shelf before."""
    w = (plan.HATCH[1] - plan.HATCH[0]) / 2
    k.box(-w - 0.1, w + 0.1, 0.86, 0.9, -0.54, 0, "worktop", r=0.004)
    k.box(-w - 0.08, w + 0.08, 0, 0.86, -0.5, 0, "cupboard", r=0)
    k.box(-w - 0.02, w + 0.02, 1.0, 1.052, -0.05, plan.MID + 0.2, "oak", r=0.005)          # the hatch's own shelf, out over the hall
    k.box(-w - 0.02, w + 0.02, 2.05, 2.24, -0.12, 0.0, "tube_grey", r=0.02)
    for i, x in enumerate((-0.3, 0.28)):
        with k.at(x, 0.9 if i else 1.052, -0.28 if i else plan.MID + 0.03, turn=6 - 12 * i):
            k.box(-0.19, 0.19, 0, 0.012, -0.13, 0.13, "plastic_black", r=0.004, color="#5a4a3a")
            for j in range(3 if k.low else 6):                             # croques, halved
                a, b = -0.11 + 0.11 * (j % 3), -0.055 + 0.11 * (j // 3)
                k.box(a - 0.045, a + 0.045, 0.012, 0.05, b - 0.045, b + 0.045, "bread", r=0.008, color=("#b9813f", "#c08c4a", "#a87436")[j % 3])


def store_shelf(k, t):
    """A metal rack against the wall: boxes, crates, rolled-up paper, the garlands for the next feast."""
    w, d, h = t["long"] / 2, 0.5, 2.0
    m = "tube_grey"
    for x in np.linspace(-w, w, 3):
        for z in (-0.02, -d + 0.02):
            k.box(x - 0.018, x + 0.018, 0, h, z - 0.018, z + 0.018, m, r=0)
    rnd = np.random.default_rng(t["seed"])
    for y in (0.12, 0.72, 1.32, 1.92):
        k.box(-w, w, y - 0.03, y, -d, 0, m, r=0.002)
        x = -w + 0.06
        while x < w - 0.3 and not (k.low and y > 1.5):
            a, b = float(rnd.uniform(0.26, 0.46)), float(rnd.uniform(0.18, 0.42))
            q = int(rnd.integers(5))
            if q < 3:
                k.box(x, x + a, y, y + b, -d + 0.05, -0.06, "cardboard", r=0.004, color=("#a98659", "#9c7a4e", "#b3946a")[q])
                k.box(x + a / 2 - 0.025, x + a / 2 + 0.025, y + b, y + b + 0.001, -d + 0.05, -0.06, "tape", r=0, color="#c9b48a")
            elif q == 3:
                k.box(x, x + a, y, y + 0.2, -d + 0.04, -0.08, "plastic_blue", r=0.006, color=("#3f6b5a", "#7a3a30", "#3b567a")[int(rnd.integers(3))])
            else:
                for j in range(3):
                    k.sweep([(x + 0.05, y + 0.045 + 0.0 * j, -0.1 - 0.1 * j), (x + a - 0.02, y + 0.045, -0.1 - 0.1 * j)], 0.04, "sheet", sides=8, color=("#c8573c", "#dcd6c4", "#4f7f8a")[j])
            x += a + float(rnd.uniform(0.03, 0.14))


# ---------------------------------------------------------------- doors
def door_leaf(k, t):
    """The hall's plain flush leaves (`style` "flush"), the one to the court with a bar to push ("push"); the glazed ones are the
    café's on the corner. As there: from its hinge (x 0) to its latch (x `w`), about z 0."""
    if t["style"] not in ("flush", "push"):
        C.door_leaf(k, t)
        return
    w, h, z = t["w"], t["h"], t.get("thick", 0.05) / 2
    g = 0.014 if t.get("inner") else 0.004
    for s, (m, c) in ((-1, t["near"]), (1, t["far"])):
        plane(k, g, w - g, 0.007, h - g, s * z, m, "y", color=c, way=s)
    m, c = t["far" if t.get("out", 0) == -1 else "near"]
    for x, way in ((g, -1), (w - g, 1)):
        k.quad((x, 0.007, -z), (0, h - g - 0.007, 0), (0, 0, 2 * z), (way, 0, 0), m, c)
    k.quad((g, h - g, -z), (w - 2 * g, 0, 0), (0, 0, 2 * z), (0, 1, 0), m, c)
    k.quad((g, 0.007, -z), (w - 2 * g, 0, 0), (0, 0, 2 * z), (0, -1, 0), m, c)
    x, out = w - 0.055, t.get("out", 0)
    for s in (-1, 1):
        k.box(0.06, w - 0.06, 0.03, 0.2, *sorted((s * z, s * (z + 0.0015))), "steel", r=0)
        if t["style"] == "push" and s != out:                              # the bar across it, inside
            for a in (0.1, w - 0.1):
                k.box(a - 0.03, a + 0.03, 0.98, 1.1, *sorted((s * z, s * (z + 0.05))), "plastic_black", r=0.004)
            k.sweep([(0.1, 1.04, s * (z + 0.062)), (w - 0.1, 1.04, s * (z + 0.062))], 0.016, "exit_red", sides=7 if k.low else 12)
            continue
        k.box(x - 0.022, x + 0.022, 0.92, 1.14, *sorted((s * z, s * (z + 0.003))), "steel", r=0.0015)
        S.lever(k, x, 1.05, s * z, "steel")


def wc_door(k, t=None):
    """The toilets' door, shut: a flush leaf in its frame against the wall (z 0), two plain little figures on it."""
    w, h = 0.40, 2.05
    plane(k, -w, w, 0.006, h, -0.012, "flush", "y")
    around(k, -w, w, 0, h, ((0.0, 0.0), (0.0, 0.03), (0.004, 0.034), (0.066, 0.034), (0.07, 0.03), (0.07, 0.0)), "tube_grey", sides="lrt")
    k.box(-w + 0.04, w - 0.04, 0.03, 0.2, -0.0135, -0.012, "steel", r=0)
    k.box(w - 0.077, w - 0.033, 0.92, 1.14, -0.015, -0.012, "steel", r=0.0015)
    S.lever(k, w - 0.055, 1.05, -0.012, "steel")
    plane(k, -0.09, 0.09, 1.46, 1.6, -0.0125, "steel_dark")
    for x, skirt in ((-0.04, 0.0), (0.04, 0.016)):
        k.add([(x + 0.011 * math.cos(a), 1.578 + 0.011 * math.sin(a), -0.0132) for a in np.linspace(0, 2 * math.pi, 9)[:-1]], [(0, 0, -1)] * 8, [(0, 0)] * 8, [(0, i, i + 1) for i in range(1, 7)], "sheet")
        k.add([(x - 0.014, 1.562, -0.0132), (x + 0.014, 1.562, -0.0132), (x + 0.012 + skirt, 1.515, -0.0132), (x - 0.012 - skirt, 1.515, -0.0132)], [(0, 0, -1)] * 4, [(0, 0)] * 4, [(0, 1, 2), (0, 2, 3)], "sheet")
        for s in (-1, 1):
            plane(k, x + s * 0.007 - 0.004, x + s * 0.007 + 0.004, 1.478, 1.516, -0.0132, "sheet")


# ---------------------------------------------------------------- over it all
def tube_lamp(k, t=None):
    """A long lamp set in the ceiling (y 0), off for the evening."""
    k.box(-0.6, 0.6, -0.012, 0, -0.15, 0.15, "white", r=0)
    k.box(-0.58, 0.58, -0.0135, -0.0115, -0.13, 0.13, "lens_off", r=0)


def ceiling_lamp(k, t):
    """A flat round lamp of white glass under a ceiling (y 0)."""
    k.lathe([(0, -0.075), (0.11, -0.07), (0.15, -0.05), (0.158, -0.022)], "gold_in", 12 if k.low else 26, color="#fff0d2")
    k.lathe([(0.158, -0.024), (0.168, -0.02), (0.168, 0)], "tube_grey", 12 if k.low else 26, hard=1)
    k.lamp("globe", 0, -0.24, 0, w=t.get("w", 1))                               # well under its glass: its glow on the ceiling is wide and soft


def bunting(k, a, b, sag, n, seed=0):
    """Little flags on a line from a to b."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    at = lambda s: a + (b - a) * s - np.array([0, sag * 4 * s * (1 - s), 0])
    k.sweep([at(s) for s in np.linspace(0, 1, 7 if k.low else 19)], 0.003, "sheet", sides=3, caps=False)
    way = (b - a) / np.linalg.norm(b - a)
    out = np.array([-way[2], 0, way[0]])
    for i in range(n):
        p = at((i + 0.5) / n)
        w, h = 0.085, 0.21
        f = 0.035 * math.sin(i * 2.4 + seed)
        P = [p - way * w, p + way * w, p + np.array([0, -h, 0]) + out * f]
        m = ("flag_a", "flag_b", "flag_c", "flag_d")[(i * 3 + seed) % 4]
        for s in (1, -1):
            k.add(P, [out * s] * 3, [(0, 0), (2 * w, 0), (w, h)], [(0, 1, 2)], m)


def beam(k, d, top, u0, u1):
    """A beam of glued timber across the hall (`u0` to `u1`) under its ceiling (`top`), a steel shoe at each end."""
    k.box(u0, u1, top - 0.26, top, d - 0.07, d + 0.07, "timber", r=0.01, grain="x", skip="+y" if k.low else "")
    for s, u in ((1, u0), (-1, u1)):
        k.box(*sorted((u, u + s * 0.16)), top - 0.275, top - 0.02, d - 0.078, d + 0.078, "steel_dark", r=0)


DRAW = {
    **C.DRAW,
    "folding_table": folding_table, "stack_chair": stack_chair, "place": place, "rack": rack, "cable_box": cable_box, "hall_bar": hall_bar, "back_counter": back_counter, "bar_shelves": bar_shelves, "drinks": drinks, "welcome": welcome,
    "hall_stool": hall_stool, "high_table": high_table, "chair_stack": chair_stack, "folded_tables": folded_tables, "notice_board": notice_board, "wall_clock": wall_clock,
    "first_aid": first_aid, "exit_sign": exit_sign, "coat_rail": coat_rail, "hall_stage": hall_stage, "big_screen": big_screen, "hall_speaker": hall_speaker, "range": range_,
    "kitchen_units": kitchen_units, "hatch_counter": hatch_counter, "store_shelf": store_shelf, "tube_lamp": tube_lamp, "door_leaf": door_leaf, "wc_door": wc_door, "ceiling_lamp": ceiling_lamp,
}
