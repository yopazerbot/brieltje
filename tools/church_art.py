"""The pictures in the village church, all made from scratch on one sheet: the way of the cross, the painting over the high altar,
the altars' small panels, the pages of the books.

  python tools/church_art.py [--only station3,painting] [--preview <png>] [--fast]

Writes web/public/models/church_art.webp (2048 px) and church_art_low.webp (1024). tools/church_things.py ART says where each
lies on the sheet.

The fourteen stations are painted plaster reliefs: little scenes of the figures of tools/church_statues.py in poses of their own,
before a low relief of walls and hills, followed ray by ray in numbers. Calm and without wounds: families play this game. The
other pictures are drawn. Nothing here is after an existing work, and nothing has letters.
"""
import math
import random
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import church_statues as st  # noqa: E402
from church_statues import A, block, egg, hand, minus, person, place, rod, robe, staff, turned, within  # noqa: E402
from church_things import ART, SHEET  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/public/models"


def rgb(c):
    return A([int(c[i:i + 2], 16) for i in (1, 3, 5)], float) / 255


# ---------------------------------------------------------------- the way of the cross
WOOD, STONE, EARTH, LINEN = "#6d4a2e", "#b79c69", "#94784c", "#e4dcc8"
LOOKS = {   # who wears what, all in the muted colours of painted plaster
    "christ": dict(robe="#a2443a", cloak="#7d2d2b", hair="#4b3021", skin="#dcb794", white=LINEN), "white": dict(robe=LINEN, cloak="#a2443a", hair="#4b3021", skin="#dcb794", white=LINEN),
    "mary": dict(robe="#8f9bb8", cloak="#35568a", veil="#dfd9ca", hair="#5a3d26", skin="#dfbb99"), "john": dict(robe="#7d8a52", cloak="#96503a", hair="#8a6238", skin="#dcb48f"),
    "soldier": dict(robe="#9a8342", cloak="#6b2f2a", hair="#3a281c", skin="#cfa27c", gold="#c79a45", iron="#9a9c98"), "pilate": dict(robe="#d8cfae", cloak="#6a3f7a", hair="#cfc8b8", skin="#d9b08c", gold="#c79a45"),
    "simon": dict(robe="#7f6a45", cloak="#5e4a34", hair="#3e2a1c", skin="#c99c76"), "woman": dict(robe="#8f6a86", cloak="#6b7f5c", veil="#d9cdb0", hair="#5a3d26", skin="#dfbb99"),
    "girl": dict(robe="#b98a4a", cloak="#8a5a74", veil="#e2d7c2", hair="#6a4426", skin="#e0bd9c"), "old": dict(robe="#7a6f88", cloak="#51618a", hair="#d6d0c2", skin="#d6ae8a"),
}


def wear(parts, who, **more):
    """The parts with their colours: (colour, shape, how far it melts)."""
    look = dict(wood=WOOD, white=LINEN, gold="#c79a45", iron="#9a9c98", leaf="#6f7f45", flower="#a8443c", straw="#c7ae74", dark="#3a2c22", fur="#8a6a4a", veil="#dfd9ca") | LOOKS[who] | more
    return [(look[m], f, k) for m, f, k in parts if m not in st.MARKS]


def of(colour, *shapes, k=0.003):
    return [(colour, f, k) for f in shapes]


def cross(at, down, face=(0, 0, -1), low=0.92, up=0.24, arm=0.36, thick=0.031):
    """The wooden cross: where its beams meet, which way its foot is, which way it faces."""
    d = A(down, float) / np.linalg.norm(down)
    n = A(face, float)
    n = n - d * (n @ d)
    n /= np.linalg.norm(n)
    R = np.stack([np.cross(d, n), d, n], 1)
    at = A(at, float)
    return of(WOOD, block(at + d * (low - up) / 2, (thick, (low + up) / 2, thick * 0.62), R), block(at - n * 0.012, (arm, thick, thick * 0.62), R))


def helmet(at=(0, 0.925, 0), look=(0, 6, 0)):
    R = turned(*look)
    put = lambda f: st.moved(f, at, R)
    return [("gold", put(within(egg((0, 0.018, 0.008), (0.057, 0.062, 0.064)), lambda p: 0.004 - p[:, 1] + 0.35 * np.maximum(p[:, 2], -0.02))), 0.004), ("gold", put(egg((0, 0.03, 0.006), (0.066, 0.008, 0.074))), 0.004),
            ("cloak", put(within(egg((0, 0.05, 0.014), (0.012, 0.062, 0.078)), lambda p: 0.045 - p[:, 1])), 0.004)]


def soldier(spear=0.13, **pose):
    pose = dict(right=((-0.15, 0.64, 0.0), (-0.135, 0.7, -0.11)), way=((0.1, 0.8, -0.4), (-0.4, -0.2, -0.8)), hair="short", beard=0.2) | pose
    out = person(**pose) + helmet((0, 0.925, 0), pose.get("look", (0, 6, 0)))
    if spear:
        out += staff(-spear - 0.005, -0.135, 0.0, 1.12) + [("iron", rod((-spear - 0.005, 1.1, -0.135), (-spear - 0.005, 1.2, -0.135), 0.013, 0.002), 0.003)]
    return out


def resting(arm="down"):
    """A man at rest, in a cloth round the hips; head up at y 0.92, feet at 0."""
    out = [("skin", rod((0, 0.5, 0), (0, 0.6, -0.004), 0.066, 0.058), 0.03), ("skin", egg((0, 0.71, -0.004), (0.088, 0.11, 0.055)), 0.03), ("skin", rod((0, 0.79, 0.0), (0, 0.86, -0.012), 0.027), 0.016), ("skin", rod((-0.1, 0.79, 0.0), (0.1, 0.79, 0.0), 0.034), 0.025)]
    for s in (-1, 1):
        if arm == "down":
            e, w = (s * 0.135, 0.63, -0.01), (s * 0.075, 0.5, -0.075)
            out += [("skin", rod((s * 0.11, 0.785, 0.0), e, 0.031, 0.025), 0.016), ("skin", rod(e, w, 0.024, 0.017), 0.012)] + hand(w, (-s * 0.6, -0.8, -0.1), (0, 0.3, 1))
        else:
            out += [("skin", rod((s * 0.105, 0.795, 0.002), (s * 0.25, 0.845, 0.012), 0.031, 0.024), 0.016), ("skin", rod((s * 0.25, 0.845, 0.012), (s * 0.38, 0.88, 0.018), 0.024, 0.017), 0.012)] + hand((s * 0.38, 0.88, 0.016), (s, 0.3, 0), (0, 1, 0))
        out += [("skin", rod((s * 0.035, 0.47, 0.0), (s * 0.03 + 0.01, 0.27, -0.04), 0.046, 0.033), 0.02), ("skin", rod((s * 0.03 + 0.01, 0.27, -0.04), (s * 0.016, 0.055, 0.0), 0.031, 0.019), 0.014), ("skin", egg((s * 0.014, 0.02, -0.022), (0.018, 0.036, 0.016), turned(0, 24)), 0.01)]
    out.append(("white", robe([(0.385, 0.09, 0.072, 0.004, -0.012), (0.47, 0.082, 0.066), (0.52, 0.075, 0.062)], [(9, 0.08, 0.05, 0.4, 5.0), (15, 0.04, 0.02, 1.0, -4.0)]), 0.008))
    return out + st.head((0.012, 0.915, -0.03), (-12, 26, 14) if arm != "down" else (-10, 8, 10), "long", 0.5)


CARRY = dict(right=((-0.14, 0.62, -0.05), (-0.06, 0.74, -0.13)), left=((0.14, 0.66, -0.05), (0.09, 0.79, -0.12)), way=((0.5, 0.8, 0.1), (-0.3, 0.9, 0.1)), hair="long", beard=0.5, cloak=False)
FALLEN = dict(kneel=True, hair="long", beard=0.5, cloak=False, lean=-0.02, right=((-0.13, 0.62, -0.09), (-0.1, 0.42, -0.17)), left=((0.13, 0.66, -0.07), (0.1, 0.72, -0.16)), way=((0, -0.8, -0.5), (-0.3, 0.8, -0.1)), look=(0, 16, 0))


def walls(x0, x1, y, towers=()):
    """A town far off, in low relief."""
    out = [block(((x0 + x1) / 2, y / 2 + 0.2, 0.235), ((x1 - x0) / 2, y / 2, 0.03))]
    out += [block((x, y + 0.215, 0.235), (0.016, 0.02, 0.03)) for x in np.arange(x0 + 0.03, x1, 0.066)]
    for x, h in towers:
        out += [block((x, h / 2 + 0.2, 0.225), (0.055, h / 2, 0.04)), block((x, h + 0.2, 0.22), (0.066, 0.014, 0.05))]
        out += [block((x + d, h + 0.225, 0.22), (0.012, 0.018, 0.046)) for d in (-0.05, 0, 0.05)]
    return of(STONE, *out)


def hills(*rows):
    return of("#a08a56", *[egg((x, 0.1, 0.3), (r, h, 0.13)) for x, h, r in rows], k=0.03)


def scene(i):
    """Station i (0 to 13): the shapes with their colours. Metres of a figure 1 m high, x to the right, y up, the eye at -z."""
    p = place
    he = lambda pose, *w, who="christ", **kw: wear(p(person(**pose), *w, **kw), who)
    town = walls(-0.6, 0.6, 0.5, ((-0.34, 0.72), (0.3, 0.64)))
    if i == 0:      # before the judge, who washes his hands
        out = wear(p(person(right=((-0.12, 0.6, -0.04), (-0.02, 0.57, -0.13)), left=((0.12, 0.6, -0.04), (0.02, 0.555, -0.13)), way=((0.8, -0.3, -0.3), (-0.8, -0.3, -0.3)), hair="long", beard=0.5, cloak="over", look=(-8, 12, 0)), (-0.13, 0, -0.02), -14), "christ")
        out += wear(p(person(kneel=True, right=((-0.14, 0.62, -0.05), (-0.05, 0.56, -0.18)), left=((0.14, 0.62, -0.05), (0.05, 0.56, -0.18)), way=((0.6, -0.4, -0.6), (-0.6, -0.4, -0.6)), hair="short", look=(6, 10, 0)), (0.27, 0.27, 0.02), 26), "pilate")
        out += of(STONE, block((0.3, 0.13, 0.1), (0.2, 0.14, 0.24)), block((0.3, 0.55, 0.2), (0.2, 0.5, 0.05)), block((0.3, 1.06, 0.2), (0.22, 0.025, 0.06))) + of("#c79a45", minus(egg((0.19, 0.5, -0.17), (0.075, 0.035, 0.075)), egg((0.19, 0.53, -0.17), (0.066, 0.04, 0.066))))
        out += wear(p(soldier(), (-0.37, 0, 0.08), -20), "soldier") + of(STONE, rod((-0.02, 0.0, 0.24), (-0.02, 1.4, 0.24), 0.045), block((-0.02, 0.05, 0.22), (0.07, 0.05, 0.08)))
        return out
    if i == 1:      # he takes the cross on his shoulder
        out = he(CARRY, (-0.12, 0, -0.03), -18) + cross((0.02, 0.86, -0.07), (0.62, -0.78, 0.1), (0.1, 0.1, -1))
        out += wear(p(soldier(0, right=((-0.15, 0.68, -0.05), (-0.11, 0.78, -0.13)), left=((0.14, 0.62, -0.02), (0.1, 0.6, -0.12))), (0.34, 0, 0.09), 24), "soldier") + wear(p(soldier(), (-0.37, 0, 0.11), -16), "soldier", cloak="#4f5f6e")
        return out + town
    if i in (2, 6, 8):      # he falls, each time deeper
        s, bow, down = {2: (1, 24, 0.0), 6: (-1, 40, 0.0), 8: (1, 58, -0.03)}[i]
        out = he(FALLEN, (-0.1 * s, down, -0.06), -58 * s, pitch=bow) + cross((0.0 * s, 0.55 - 0.0035 * bow, -0.03), (-0.9 * s, -0.36 + bow * 0.003, 0.08), (0.05, 0.35, -1), 0.86, 0.22, 0.33)
        if i == 2:
            out += wear(p(soldier(), (0.33, 0, 0.1), 30), "soldier") + wear(p(person(hair="short", beard=0.6, right=((-0.15, 0.62, -0.06), (-0.1, 0.55, -0.17))), (-0.33, 0, 0.12), -30), "simon")
        elif i == 6:
            out += wear(p(person(hair="short", beard=0.6, left=((0.15, 0.62, -0.08), (0.13, 0.52, -0.18)), way=((0.3, 0.2, -1), (0, -0.7, -0.6))), (-0.3, 0, 0.11), -26), "simon") + wear(p(soldier(), (0.36, 0, 0.11), 26), "soldier", robe="#7d7c52")
        else:
            out += wear(p(soldier(), (-0.02, 0, 0.13), 6), "soldier") + wear(p(person(hair="veil", right=((-0.115, 0.6, -0.03), (-0.012, 0.675, -0.11)), left=((0.115, 0.6, -0.03), (0.012, 0.675, -0.11)), way=((0.35, 0.95, -0.1), (-0.35, 0.95, -0.1)), look=(-10, 16, 5)), (0.36, 0, 0.1), 28), "mary")
        return out + (hills((-0.3, 0.72, 0.5), (0.35, 0.6, 0.42)) if i == 8 else town)
    if i == 3:      # his mother
        out = he(CARRY, (-0.17, 0, -0.02), -26) + cross((-0.09, 0.9, -0.03), (-0.6, -0.8, 0.1), (0.05, 0.1, -1), 0.95)
        out += wear(p(person(hair="veil", right=((-0.15, 0.66, -0.09), (-0.13, 0.7, -0.22)), left=((0.13, 0.64, -0.06), (0.05, 0.68, -0.14)), way=((0.1, 0.3, -1), (-0.5, 0.8, -0.2)), look=(8, 4, 0)), (0.22, 0, -0.03), 44), "mary") + wear(p(soldier(), (0.4, 0, 0.13), 12), "soldier")
        return out + town
    if i == 4:      # a man from the fields helps him carry
        out = he(CARRY, (0.12, 0, -0.05), -34) + cross((0.17, 0.88, -0.05), (-0.86, -0.5, 0.08), (0.05, 0.15, -1), 0.9)
        out += wear(p(person(hair="short", beard=0.6, cloak=False, right=((-0.15, 0.62, -0.08), (-0.1, 0.56, -0.18)), left=((0.15, 0.62, -0.08), (0.1, 0.58, -0.18)), way=((0.3, 0.5, -0.8), (-0.3, 0.5, -0.8)), look=(0, 14, 0)), (-0.27, -0.03, 0.02), -40, pitch=9), "simon")
        return out + wear(p(soldier(), (0.38, 0, 0.11), 18), "soldier") + town
    if i == 5:      # a woman dries his face
        out = he(CARRY, (-0.16, 0, -0.01), -28) + cross((-0.1, 0.9, -0.02), (-0.62, -0.78, 0.1), (0.05, 0.1, -1), 0.95)
        out += wear(p(person(hair="veil", kneel=True, right=((-0.15, 0.7, -0.1), (-0.12, 0.82, -0.2)), left=((0.15, 0.7, -0.1), (0.12, 0.82, -0.2)), way=((0.1, 0.8, -0.4), (-0.1, 0.8, -0.4)), look=(6, -14, 0)), (0.24, 0.12, -0.08), 42), "girl")
        out += of(LINEN, within(robe([(0.44, 0.1, 0.02, 0.09, -0.255), (0.66, 0.115, 0.016, 0.1, -0.24)], [(7, 0.3, 0.1, 0.3, 2.0)]), block((0.1, 0.55, -0.25), (0.13, 0.11, 0.05))), k=0.004) + of(STONE, block((0.25, 0.05, 0.0), (0.2, 0.07, 0.2)))
        return out + wear(p(soldier(), (0.39, 0, 0.13), 14), "soldier") + town
    if i == 7:      # he speaks to the women
        out = he(CARRY | dict(left=((0.15, 0.66, -0.06), (0.14, 0.76, -0.17)), way=((0.5, 0.8, 0.1), (0.0, 0.9, -0.3))), (-0.2, 0, -0.01), -28) + cross((-0.2, 0.9, 0.03), (-0.5, -0.86, 0.1), (0.05, 0.1, -1), 0.95)
        out += wear(p(person(hair="veil", right=((-0.115, 0.6, -0.03), (-0.012, 0.675, -0.11)), left=((0.115, 0.6, -0.03), (0.012, 0.675, -0.11)), way=((0.35, 0.95, -0.1), (-0.35, 0.95, -0.1)), look=(10, 8, 0)), (0.17, 0, 0.09), 30), "woman")
        out += wear(p(person(hair="veil", kneel=True, look=(8, -8, 0), right=((-0.13, 0.62, -0.06), (-0.06, 0.68, -0.16)), left=((0.13, 0.62, -0.06), (0.05, 0.62, -0.15))), (0.29, 0, -0.1), 38), "girl") + wear(p(person(hair="veil", look=(14, 4, 0)), (0.4, 0, 0.1), 26), "old", veil="#cfc4ae")
        return out + wear(p(person(hair="short", kneel=True, cloak=False, look=(10, -16, 0)), (0.12, 0, -0.13), 40, 0.62), "girl", robe="#7f94a8", hair="#8a6238") + town
    if i == 9:      # his robe is taken from him
        out = he(dict(right=((-0.12, 0.6, -0.04), (-0.02, 0.6, -0.13)), left=((0.12, 0.6, -0.04), (0.02, 0.585, -0.13)), way=((0.8, 0.0, -0.3), (-0.8, 0.0, -0.3)), hair="long", beard=0.5, cloak=False, look=(-4, 16, 0)), (-0.05, 0, -0.06), -6, who="white")
        out += wear(p(soldier(0, right=((-0.15, 0.68, -0.08), (-0.12, 0.68, -0.19)), left=((0.15, 0.68, -0.08), (0.12, 0.72, -0.19))), (0.3, 0, 0.05), 34), "soldier") + of("#a2443a", within(robe([(0.12, 0.1, 0.05, 0.25, -0.19), (0.7, 0.07, 0.03, 0.2, -0.16)], [(9, 0.25, 0.1, 0.3, 3.0)]), block((0.23, 0.41, -0.17), (0.2, 0.3, 0.09))), k=0.006)
        return out + wear(p(soldier(), (-0.36, 0, 0.09), -24), "soldier", cloak="#4f5f6e") + hills((-0.35, 0.8, 0.5), (0.3, 0.62, 0.5)) + cross((0.03, 1.1, 0.2), (0.0, -1, 0), low=1.0, up=0.13, arm=0.22, thick=0.026)
    if i == 10:     # laid upon the cross
        lie, at = 62, A((0.24, 0.5, -0.06))
        d = A((-math.sin(math.radians(lie)), -math.cos(math.radians(lie)), 0.0))
        out = wear(p(resting("spread"), at + d * 0.7, 0, 0.9, 0, -lie), "christ") + cross(at + (0, 0, 0.055), d, low=0.82, up=0.18, arm=0.38)
        out += wear(p(person(hair="veil", right=((-0.115, 0.6, -0.03), (-0.012, 0.675, -0.11)), left=((0.115, 0.6, -0.03), (0.012, 0.675, -0.11)), way=((0.35, 0.95, -0.1), (-0.35, 0.95, -0.1)), look=(-10, 20, 5)), (-0.32, 0.05, 0.14), -22), "mary")
        return out + wear(p(soldier(), (-0.02, 0.05, 0.16), 6), "soldier") + wear(p(person(hair="long", look=(10, 20, 0)), (0.3, 0.05, 0.17), 14), "john") + hills((-0.3, 0.7, 0.5), (0.35, 0.8, 0.5))
    if i == 11:     # he dies; his mother and his friend stay with him
        out = wear(p(resting("spread"), (0, 0.3, 0.0), 0, 0.88), "christ") + cross((0, 1.045, 0.055), (0, -1, 0), low=1.02, up=0.2, arm=0.4)
        out += wear(p(person(hair="veil", right=((-0.115, 0.6, -0.03), (-0.012, 0.675, -0.11)), left=((0.115, 0.6, -0.03), (0.012, 0.675, -0.11)), way=((0.35, 0.95, -0.1), (-0.35, 0.95, -0.1)), look=(-14, -6, 4)), (-0.28, 0, -0.02), -24, 0.92), "mary")
        out += wear(p(person(hair="long", cloak="over", right=((-0.13, 0.62, -0.05), (-0.03, 0.68, -0.12)), look=(14, -8, 0)), (0.28, 0, -0.02), 24, 0.94), "john")
        return out + hills((0.0, 0.42, 0.5), (-0.42, 0.62, 0.3), (0.44, 0.56, 0.3)) + of("#d8b45a", minus(rod((0, 1.12, 0.2), (0, 1.12, 0.24), 0.17), rod((0, 1.12, 0.0), (0, 1.12, 0.4), 0.145)))
    if i == 12:     # in his mother's arms
        out = wear(p(person(hair="veil", kneel=True, wide=1.12, right=((-0.16, 0.62, -0.08), (-0.17, 0.53, -0.2)), left=((0.16, 0.6, -0.06), (0.1, 0.52, -0.2)), way=((0.3, -0.2, -0.9), (-0.6, 0.1, -0.7)), look=(12, 20, 6)), (0.03, 0.2, 0.02), 6, 1.06), "mary")
        out += wear(p(resting("down"), (0.36, 0.2, -0.2), 0, 0.92, 0, 72), "christ") + of(LINEN, within(egg((0.05, 0.25, -0.19), (0.3, 0.15, 0.07)), lambda q: q[:, 1] - 0.34), k=0.02) + of(EARTH, egg((0.0, 0.0, 0.05), (0.46, 0.24, 0.24)), k=0.02)
        out += wear(p(person(hair="long", cloak="over", look=(-10, 20, 0)), (-0.34, 0.02, 0.13), -26), "john") + wear(p(person(hair="veil", look=(10, 20, 0), right=((-0.115, 0.6, -0.03), (-0.012, 0.675, -0.11)), left=((0.115, 0.6, -0.03), (0.012, 0.675, -0.11)), way=((0.35, 0.95, -0.1), (-0.35, 0.95, -0.1))), (0.36, 0.02, 0.13), 26), "woman")
        return out + cross((0.0, 1.16, 0.18), (0, -1, 0), low=1.0, up=0.1, arm=0.3, thick=0.028) + hills((-0.3, 0.6, 0.5), (0.35, 0.7, 0.5))
    # laid to rest
    out = of("#a9a294", block((0, 0.16, -0.12), (0.4, 0.15, 0.12)), block((0, 0.315, -0.12), (0.42, 0.018, 0.14))) + of("#8f897c", *[block((x, 0.16, -0.245), (0.1, 0.1, 0.012)) for x in (-0.26, 0, 0.26)])
    out += wear(p(resting("down"), (0.36, 0.4, -0.13), 0, 0.82, 0, 90), "christ") + of(LINEN, within(robe([(0.33, 0.36, 0.13, 0.0, -0.12), (0.41, 0.33, 0.085, 0.02, -0.12)], [(21, 0.03, 0.02, 0, 0)]), lambda q: q[:, 0] * 0 + (q[:, 1] - 0.42)), k=0.01)
    out += wear(p(person(hair="veil", look=(6, 26, 4), right=((-0.13, 0.62, -0.06), (-0.06, 0.6, -0.16)), left=((0.13, 0.62, -0.06), (0.05, 0.6, -0.16))), (-0.02, 0.06, 0.1), 0), "mary") + wear(p(person(hair="short", beard=0.9, look=(-14, 22, 0)), (-0.31, 0.06, 0.1), -18), "old") + wear(p(person(hair="long", cloak="over", look=(14, 22, 0)), (0.29, 0.06, 0.1), 18), "john")
    rock = minus(block((0, 0.7, 0.25), (0.62, 0.75, 0.06)), egg((0, 0.62, 0.2), (0.47, 0.62, 0.3)))
    return out + of("#8d7b58", rock, k=0.03)


VIEW = (0.0, 0.615, 0.96, 1.28)                 # what a relief shows: its middle, its width and height
LIGHT = A((-0.5, 0.62, -0.6)) / np.linalg.norm((-0.5, 0.62, -0.6))


class Room:
    """How far everything is from every point of a grid over the scene, for the shadows: 13 mm apart, straight between."""

    def __init__(self, parts, lo, hi, step=0.013):
        self.lo, self.step = A(lo, float), step
        self.n = [int(math.ceil((b - a) / step)) + 1 for a, b in zip(lo, hi)]
        x, y, z = np.meshgrid(*[np.arange(n) * step + a for n, a in zip(self.n, lo)], indexing="ij")
        p = np.stack([x.ravel(), y.ravel(), z.ravel()], 1)
        total = None
        for _, f, melt in parts:
            d = f(p)
            if total is None:
                total = d
            else:
                q = np.clip(0.5 + 0.5 * (total - d) / melt, 0, 1)
                total = total * (1 - q) + d * q - melt * q * (1 - q)
        self.d = total.reshape(self.n)

    def __call__(self, p):
        q = np.clip((p - self.lo) / self.step, 0, A(self.n) - 1.001)
        i = q.astype(int)
        f = q - i
        out = 0
        for c in range(8):
            o = (c & 1, c >> 1 & 1, c >> 2 & 1)
            w = np.prod([f[:, k] if o[k] else 1 - f[:, k] for k in range(3)], axis=0)
            out = out + w * self.d[i[:, 0] + o[0], i[:, 1] + o[1], i[:, 2] + o[2]]
        return out


def relief(i, wide, high, over):
    """Station i as a picture: a ray for every dot, followed to what it meets."""
    parts = scene(i) + of(EARTH, block((0, -0.06, 0.0), (0.7, 0.06, 0.5)), k=0.02)
    ground = lambda p: 0.27 - p[:, 2] - 0.006 * np.sin(p[:, 0] * 31 + 2 * np.sin(p[:, 1] * 9)) * np.sin(p[:, 1] * 23)
    parts = [("ground", ground, 0.02), *parts]
    W, H = wide * over, high * over
    cx, cy, w, h = VIEW
    X, Y = np.meshgrid(cx + ((np.arange(W) + 0.5) / W - 0.5) * w, cy + (0.5 - (np.arange(H) + 0.5) / H) * h)
    colours = [rgb(STONE) if c == "ground" else rgb(c) for c, _, _ in parts]
    out = np.zeros((H, W, 3))
    room = Room(parts, (cx - w / 2 - 0.12, cy - h / 2 - 0.05, -0.5), (cx + w / 2 + 0.05, cy + h / 2 + 0.12, 0.34))
    tw, th = W // 8, H // 10
    zs = np.linspace(-0.45, 0.3, 26)
    for a in range(0, H, th):
        for b in range(0, W, tw):
            x, y = X[a:a + th, b:b + tw], Y[a:a + th, b:b + tw]
            mid = A([[x.mean(), y.mean(), z] for z in zs])
            r = math.hypot(np.ptp(x), np.ptp(y)) / 2 + 0.06
            near = [k for k, (_, f, _) in enumerate(parts) if f(mid).min() < r]          # only what comes near this patch
            def field(p, which=False, near=near):
                total, best, at = None, None, None
                for k in near:
                    _, f, melt = parts[k]
                    d = f(p)
                    if total is None:
                        total, best, at = d.copy(), d.copy(), np.full(len(p), k)
                        continue
                    q = np.clip(0.5 + 0.5 * (total - d) / melt, 0, 1)
                    total = total * (1 - q) + d * q - melt * q * (1 - q)
                    if which:
                        c = d < best
                        best[c], at[c] = d[c], k
                return (total, at) if which else total
            p = np.stack([x.ravel(), y.ravel(), np.full(x.size, -0.45)], 1)
            on = np.arange(len(p))
            for _ in range(70):
                d = field(p[on])
                p[on, 2] += np.clip(d * 0.8, 0.0004, 0.2)
                on = on[(d > 0.0009) & (p[on, 2] < 0.32)]
                if not len(on):
                    break
            _, at = field(p, True)
            e = 0.0035
            n = np.stack([field(p + e * o) - field(p - e * o) for o in np.eye(3)], 1)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
            shut = sum((s - np.clip(room(p + n * s), 0, s)) / s * g for s, g in ((0.02, 0.3), (0.035, 0.28), (0.07, 0.24), (0.13, 0.18)))       # how closed in it is
            lit, t = np.ones(len(p)), np.full(len(p), 0.02)
            for _ in range(26):                                                          # and whether something stands in the light
                d = room(p + n * 0.008 + LIGHT * t[:, None])
                lit = np.minimum(lit, np.clip(d * 9 / t + 0.12, 0, 1))
                t += np.clip(d, 0.008, 0.06)
            c = A([colours[k] for k in range(len(parts))])[at] ** 2.2
            sun = np.clip(n @ LIGHT, 0, 1) * lit
            fill = 0.5 + 0.5 * n[:, 1] * 0.5 - 0.25 * n[:, 2]
            open_ = np.clip(1 - shut, 0, 1)[:, None]
            half = LIGHT - A((0, 0, 1.0))
            gloss = np.clip(n @ (half / np.linalg.norm(half)), 0, 1) ** 28 * lit
            v = c * (0.95 * sun[:, None] * A((1.0, 0.95, 0.86)) + 0.42 * fill[:, None] * open_ ** 1.2 * A((0.9, 0.95, 1.0))) + 0.05 * gloss[:, None]
            v = v * (0.35 + 0.65 * open_) + (1 - open_) * c * A((0.10, 0.055, 0.02))      # brown dust has settled in the hollows
            out[a:a + th, b:b + tw] = v.reshape(*x.shape, 3)
    rs = np.random.default_rng(i + 3)
    grain = np.asarray(Image.fromarray((rs.random((H // 5, W // 5)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), float) / 255 - 0.5
    grey = out @ A((0.3, 0.55, 0.15))
    out = grey[..., None] + (out - grey[..., None]) * 0.8                                # old paint has lost some of its colour
    out = np.clip(out * (1 + 0.10 * grain[..., None]), 0, 1) ** (1 / 2.2)
    return Image.fromarray((out * 255).astype(np.uint8)).resize((wide, high), Image.LANCZOS)


# ---------------------------------------------------------------- what is drawn
def noise(w, h, cells, seed):
    rs = np.random.default_rng(seed)
    n = rs.random((max(2, round(h / cells)), max(2, round(w / cells))))
    return np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), float) / 255 - 0.5


def blend(stops, t):
    """Colours along t: `stops` of (place, colour)."""
    at = [s[0] for s in stops]
    c = A([rgb(s[1]) for s in stops])
    return np.stack([np.interp(t, at, c[:, k]) for k in range(3)], -1)


def picture(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def painted(im, w, h, seed, much=1.0):
    """A wall painting's skin: a hand's wavering edges, the brush, chalky patches."""
    a = np.asarray(im).astype(float) / 255
    H, W = a.shape[:2]
    k = W / w
    y, x = np.mgrid[0:H, 0:W]
    dx, dy = (sum(noise(W, H, c * k, seed + 7 * o + c) * g for c, g in ((9, 1.3), (30, 5.5))) * k * much for o in (1, 2))
    a = a[np.clip(y + dy, 0, H - 1).astype(int), np.clip(x + dx, 0, W - 1).astype(int)]
    a = np.asarray(picture(a).resize((w, h), Image.LANCZOS)).astype(float) / 255
    for cells, amount in ((3, 0.05), (14, 0.05), (70, 0.07)):
        a *= 1 + amount * 2 * much * noise(w, h, cells, seed + cells)[..., None]
    streak = np.asarray(Image.fromarray(((noise(w, h, 2, seed) + 0.5) * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(1)).resize((w, max(1, h // 14))).resize((w, h), Image.BICUBIC), float) / 255 - 0.5
    return picture(a * (1 + 0.08 * much * streak[..., None]))


def ear(d, x, y, s, lean, colour, dark):
    """An ear of wheat on its stalk; (x, y) its foot, s its height."""
    pts = [(x + lean * s * t * t, y - s * t) for t in np.linspace(0, 1, 12)]
    d.line(pts, fill=dark, width=max(2, int(s * 0.012)), joint="curve")
    for i in range(9):
        t = 1 - i * 0.042
        cx, cy = x + lean * s * t * t, y - s * t
        for q in (-1, 1):
            a = math.atan2(-1, 2 * lean * t + q * 0.55)
            r = s * 0.052
            px, py = cx + r * 0.8 * math.cos(a), cy + r * 0.8 * math.sin(a)
            tip, side = (math.cos(a) * r, math.sin(a) * r), (-math.sin(a) * r * 0.36, math.cos(a) * r * 0.36)
            d.polygon([(px - tip[0], py - tip[1]), (px + side[0], py + side[1]), (px + tip[0], py + tip[1]), (px - side[0], py - side[1])], fill=colour if (i + q) % 2 else dark)
            d.line([(px + tip[0], py + tip[1]), (px + tip[0] * 2.6, py + tip[1] * 2.6)], fill=dark, width=max(1, int(s * 0.004)))


def leaf(d, x, y, r, turn, colour, vein):
    """A vine leaf of five points."""
    pts = []
    for i in range(40):
        a = i / 40 * 2 * math.pi
        q = r * (0.68 + 0.32 * abs(math.cos(2.5 * (a - math.pi / 2)))) * (0.55 if abs(a - 3 * math.pi / 2) < 0.18 else 1)
        pts.append((x + q * math.cos(a + turn), y - q * math.sin(a + turn)))
    d.polygon(pts, fill=colour)
    for k in range(5):
        a = math.pi / 2 + (k - 2) * 2 * math.pi / 5 * 0.95 + turn
        d.line([(x, y), (x + r * 0.8 * math.cos(a), y - r * 0.8 * math.sin(a))], fill=vein, width=max(1, int(r * 0.05)))


def grapes(d, x, y, r, colours):
    for j in range(6):
        for i in range(6 - j):
            cx, cy = x + (i - (5 - j) / 2) * r * 1.85, y + j * r * 1.6
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=colours[(i * 2 + j) % len(colours)])
            d.ellipse((cx - r * 0.5, cy - r * 0.6, cx - r * 0.05, cy - r * 0.15), fill="#c9b9d8")


def bird(d, x, y, s, colour, dark, beat=0.0):
    """A goose in flight, to the right."""
    d.polygon([(x - s * 0.5, y + s * 0.02), (x - s * 0.1, y - s * 0.07), (x + s * 0.2, y - s * 0.03), (x + s * 0.62, y - s * 0.1), (x + s * 0.66, y - s * 0.055), (x + s * 0.2, y + s * 0.07), (x - s * 0.15, y + s * 0.09)], fill=colour)
    d.ellipse((x + s * 0.6, y - s * 0.115, x + s * 0.71, y - s * 0.03), fill=colour)
    d.polygon([(x + s * 0.7, y - s * 0.09), (x + s * 0.8, y - s * 0.055), (x + s * 0.7, y - s * 0.045)], fill="#c9803a")
    up = -s * (0.5 + 0.12 * beat)
    d.polygon([(x + s * 0.12, y - s * 0.02), (x + s * 0.02, y + up * 0.7), (x - s * 0.24, y + up), (x - s * 0.2, y + up * 0.45), (x - s * 0.14, y)], fill=colour)
    d.polygon([(x - s * 0.24, y + up), (x - s * 0.2, y + up * 0.45), (x - s * 0.1, y + up * 0.6)], fill=dark)
    d.polygon([(x + s * 0.16, y - s * 0.01), (x + s * 0.24, y + up * 0.62), (x + s * 0.12, y + up * 0.82), (x + s * 0.04, y)], fill=dark)


def painting(w, h):
    """Over the high altar: the star above the village at night, geese on their way, wheat and vine at its sides."""
    k = 2
    W, H = w * k, h * k
    y, x = np.mgrid[0:H, 0:W] / H
    m = W / H / 2
    r = np.hypot(x - m, (y - 0.27) * 1.0)
    sky = blend(((0, "#16264d"), (0.35, "#27406f"), (0.62, "#6d6f86"), (0.76, "#c98f5c"), (0.9, "#e6bd77")), y)
    ring = 0.5 + 0.5 * np.cos(r * 62)                                                    # rings of light round the star, as one paints them
    glow = np.exp(-r * 3.4)
    sky = sky * (1 - 0.75 * glow[..., None]) + rgb("#f3d58c") * 0.75 * glow[..., None] + 0.035 * ring[..., None] * glow[..., None] ** 0.4
    im = picture(sky)
    d = ImageDraw.Draw(im)
    rnd = random.Random(8)
    cx, cy = W / 2, 0.27 * H
    for i in range(46):                                                                  # small stars
        a, b, s = rnd.uniform(0.03, 0.97) * W, rnd.uniform(0.03, 0.5) * H, rnd.uniform(1.2, 3.4) * k
        if math.hypot(a - cx, b - cy) > 0.24 * H:
            d.polygon([(a, b - s * 1.8), (a + s * 0.5, b), (a, b + s * 1.8), (a - s * 0.5, b)], fill="#e9dcae")
            d.polygon([(a - s * 1.8, b), (a, b - s * 0.5), (a + s * 1.8, b), (a, b + s * 0.5)], fill="#e9dcae")
    for i in range(32):                                                                  # the star's rays
        a = math.pi * i / 16
        q = H * (0.23 if i % 2 else 0.33)
        d.polygon([(cx + math.cos(a - 0.05) * H * 0.05, cy + math.sin(a - 0.05) * H * 0.05), (cx + math.cos(a) * q, cy + math.sin(a) * q), (cx + math.cos(a + 0.05) * H * 0.05, cy + math.sin(a + 0.05) * H * 0.05)], fill="#efcf80" if i % 2 else "#f6e2a6")
    for q, c in ((1.0, "#d99a3a"), (0.93, "#f7e6b0")):
        for i in range(16):
            a, b = math.pi * i / 8, math.pi * (i + 1) / 8
            ra, rb = (H * v * q for v in ((0.185, 0.055) if i % 4 == 0 else (0.055, 0.12) if i % 4 == 1 else (0.12, 0.055) if i % 4 == 2 else (0.055, 0.185)))
            shade = c if i % 2 else ("#c5852c" if q == 1.0 else "#eec466")
            d.polygon([(cx, cy), (cx + ra * math.sin(a), cy - ra * math.cos(a)), (cx + rb * math.sin(b), cy - rb * math.cos(b))], fill=shade)
    d.polygon([(cx + 0.03 * H, cy + 0.02 * H), (cx + 0.62 * H, cy + 0.41 * H), (cx - 0.0 * H, cy + 0.06 * H)], fill="#efcf80")      # its tail
    ground = lambda f, g, c: d.polygon([(0, H), *[(W * t, H * (f + g(t))) for t in np.linspace(0, 1, 60)], (W, H)], fill=c)
    ground(0.70, lambda t: 0.022 * math.sin(t * 7 + 1) + 0.01 * math.sin(t * 19), "#54506a")
    for i in range(26):                                                                  # poplars far off
        a = W * (0.03 + i * 0.038 + 0.006 * math.sin(i * 7))
        if abs(a - W * 0.33) > W * 0.1:
            t = H * (0.055 + 0.03 * abs(math.sin(i * 3.1)))
            b = H * 0.715
            d.ellipse((a - H * 0.0085, b - t, a + H * 0.0085, b + H * 0.01), fill="#413e58")
    ground(0.755, lambda t: 0.018 * math.sin(t * 5 + 3), "#5d6350")
    base = H * 0.765                                                                     # the village: a church with its spire, some roofs
    house = lambda a, wide, tall, c, roof, win=True: (d.rectangle((W * a, base - H * tall, W * (a + wide), base + H * 0.02), fill=c), d.polygon([(W * (a - 0.006), base - H * tall), (W * (a + wide * 0.18), base - H * (tall + 0.05)), (W * (a + wide * 0.82), base - H * (tall + 0.05)), (W * (a + wide + 0.006), base - H * tall)], fill=roof),
                                                      [d.rectangle((W * (a + wide * q) - H * 0.006, base - H * tall * 0.62, W * (a + wide * q) + H * 0.006, base - H * tall * 0.25), fill="#f2c86e") for q in (0.28, 0.72)] if win else None)
    house(0.2, 0.06, 0.05, "#a98f79", "#6e3d33")
    house(0.42, 0.07, 0.045, "#b09a80", "#74433a")
    house(0.5, 0.05, 0.055, "#9b8574", "#5d4348")
    house(0.6, 0.075, 0.045, "#a98f79", "#6e3d33")
    house(0.3, 0.095, 0.085, "#9a5f4a", "#4a4a58")
    a = W * 0.292
    d.rectangle((a - H * 0.028, base - H * 0.19, a + H * 0.028, base + H * 0.02), fill="#8b5342")
    d.polygon([(a - H * 0.034, base - H * 0.19), (a, base - H * 0.375), (a + H * 0.034, base - H * 0.19)], fill="#3f4152")
    d.line([(a, base - H * 0.42), (a, base - H * 0.37)], fill="#d9a94e", width=3 * k)
    d.line([(a - H * 0.012, base - H * 0.402), (a + H * 0.012, base - H * 0.402)], fill="#d9a94e", width=3 * k)
    d.ellipse((a - H * 0.014, base - H * 0.16, a + H * 0.014, base - H * 0.132), fill="#efe3bd")
    ground(0.80, lambda t: 0.02 * math.sin(t * 6), "#8a7440")
    ground(0.86, lambda t: 0.016 * math.sin(t * 5 + 2), "#a5863f")
    for i in range(70):                                                                  # furrows
        t = i / 69
        d.line([(W * (0.5 + (t - 0.5) * 0.9), H * (0.862 + 0.016 * math.sin((0.5 + (t - 0.5) * 0.9) * 5 + 2))), (W * (0.5 + (t - 0.5) * 2.2), H)], fill="#8f7236", width=2 * k)
    d.polygon([(W * 0.56, H * 0.80), (W * 0.585, H * 0.80), (W * 0.63, H * 0.86), (W * 0.52, H * 0.93), (W * 0.66, H), (W * 0.42, H), (W * 0.44, H * 0.92), (W * 0.575, H * 0.86)], fill="#7f93a8")         # the brook
    for i, (a, b, s) in enumerate(((0.61, 0.5, 0.10), (0.68, 0.455, 0.094), (0.75, 0.415, 0.088), (0.55, 0.555, 0.094), (0.70, 0.55, 0.088), (0.79, 0.52, 0.08))):
        bird(d, W * a, H * b, H * s, "#ece6d6", "#a9a7a6", math.sin(i * 2.3))
    for i in range(9):                                                                   # wheat at the left, a vine at the right
        t = i / 8
        ear(d, W * (0.018 + 0.017 * i), H * 1.02, H * (0.66 - 0.05 * abs(i - 3)), 0.05 + 0.028 * (i - 2), "#e8bb58", "#b17c2d")
    stem = [(W * (0.985 - 0.035 * math.sin(t * 9)), H * (1.02 - 0.82 * t)) for t in np.linspace(0, 1, 40)]
    d.line(stem, fill="#5b3f2b", width=9 * k, joint="curve")
    d.line([(W * 0.955, H * 0.42), (W * 0.9, H * 0.36), (W * 0.86, H * 0.375)], fill="#5b3f2b", width=5 * k, joint="curve")
    for i, (a, b, s, g) in enumerate(((0.95, 0.9, 0.06, 0.4), (0.905, 0.79, 0.055, -0.5), (0.965, 0.7, 0.058, 0.9), (0.9, 0.62, 0.052, 0.2), (0.965, 0.52, 0.055, -0.7), (0.92, 0.42, 0.05, 0.5), (0.86, 0.36, 0.045, -0.3), (0.965, 0.32, 0.052, 1.1), (0.93, 0.22, 0.045, 0.1))):
        leaf(d, W * a, H * b, H * s, g, ("#5f7d3f", "#4b6a3a", "#789049")[i % 3], "#33492a")
    for a, b in ((0.885, 0.69), (0.935, 0.57), (0.87, 0.43)):
        grapes(d, W * a, H * b, H * 0.0135, ("#5a2d6e", "#6f3b86", "#472258"))
    return painted(im, w, h, 5)


def cloth(w, h, colour, seed):
    """Woven cloth of a colour, as numbers."""
    y, x = np.mgrid[0:h, 0:w]
    weave = 0.5 + 0.25 * np.sin(x * math.pi) + 0.25 * np.sin(y * math.pi)
    return rgb(colour) * (0.93 + 0.1 * weave[..., None] + 0.12 * noise(w, h, 40, seed)[..., None])


def altar_front(w, h):
    """Green cloth with a sheaf of wheat, grapes and a gold hem."""
    k = 3
    im = picture(cloth(w, h, "#2c5a36", 2)).resize((w * k, h * k), Image.BICUBIC)
    d = ImageDraw.Draw(im)
    W, H = w * k, h * k
    for q, c in ((0.0, "#b98a34"), (0.018, "#2c5a36"), (0.03, "#d3a84e"), (0.036, "#2c5a36")):
        d.rectangle((W * q * h / w, H * q, W * (1 - q * h / w), H * (1 - q)), outline=c, width=round(H * 0.012))
    for i in range(7):
        t = (i - 3) / 3
        ear(d, W * 0.33 + t * H * 0.05, H * 0.86, H * (0.68 - 0.07 * abs(t)), t * 0.34, "#e3b950", "#b98a34")
        ear(d, W * 0.67 + t * H * 0.05, H * 0.86, H * (0.68 - 0.07 * abs(t)), t * 0.34, "#e3b950", "#b98a34")
    for x in (0.33, 0.67):
        d.line([(W * x - H * 0.075, H * 0.655), (W * x, H * 0.675), (W * x + H * 0.075, H * 0.655)], fill="#a8342c", width=round(H * 0.035), joint="curve")
    for i, (x, y, r, g) in enumerate(((0.455, 0.29, 0.1, 0.5), (0.545, 0.29, 0.1, -0.5), (0.5, 0.2, 0.085, 0))):
        leaf(d, W * x, H * y, H * r, g, ("#86a457", "#6f8f48", "#9bb668")[i], "#3f5e2c")
    grapes(d, W * 0.5, H * 0.36, H * 0.039, ("#7b3f97", "#8f54ab", "#643080"))
    d.line([(W * 0.5, H * 0.2), (W * 0.5, H * 0.36)], fill="#b98a34", width=round(H * 0.014))
    return im.resize((w, h), Image.LANCZOS)


def niche(w, h, colour, dark, what):
    """The ground behind a statue: a colour with small gold stars or lilies, paler in the middle."""
    k = 4
    W, H = w * k, h * k
    y, x = np.mgrid[0:H, 0:W]
    v = np.exp(-((x / W - 0.5) / 0.42) ** 2 - ((y / H - 0.45) / 0.5) ** 2)
    im = picture(rgb(dark) * (1 - v[..., None]) + rgb(colour) * v[..., None])
    d = ImageDraw.Draw(im)
    s = W / 6
    for j in range(int(H / s) + 2):
        for i in range(8):
            a, b, r = (i + (0.5 if j % 2 else 0)) * s, j * s * 0.86, s * 0.2
            if what == "star":
                d.polygon([(a + (r if q % 2 == 0 else r * 0.42) * math.sin(q * math.pi / 5), b - (r if q % 2 == 0 else r * 0.42) * math.cos(q * math.pi / 5)) for q in range(10)], fill="#d9b25a")
            else:
                d.polygon([(a, b - r * 1.2), (a + r * 0.3, b), (a, b + r * 0.7), (a - r * 0.3, b)], fill="#d9b25a")
                for q in (-1, 1):
                    d.line([(a, b + r * 0.3), (a + q * r * 0.55, b - r * 0.5), (a + q * r * 0.95, b - r * 0.15)], fill="#d9b25a", width=round(r * 0.26), joint="curve")
                d.line([(a - r * 0.5, b + r * 0.32), (a + r * 0.5, b + r * 0.32)], fill="#d9b25a", width=round(r * 0.2))
    return painted(im, w, h, 9, 0.6)


def medallion(w, h):
    """A round cross in green and red on gold."""
    k = 4
    W = w * k
    im = Image.new("RGB", (W, W), "#d8d3c6")
    d = ImageDraw.Draw(im)
    disc = lambda r, c: d.ellipse((W / 2 - r * W, W / 2 - r * W, W / 2 + r * W, W / 2 + r * W), fill=c)
    for r, c in ((0.495, "#b98a34"), (0.465, "#2f6444"), (0.425, "#d3a84e"), (0.41, "#8f2323")):
        disc(r, c)
    for i in range(24):
        a = i * math.pi / 12
        x, y = W / 2 + 0.445 * W * math.cos(a), W / 2 + 0.445 * W * math.sin(a)
        d.ellipse((x - W * 0.01, y - W * 0.01, x + W * 0.01, y + W * 0.01), fill="#e8cf8a")
    for i in range(4):                                                                   # four arms that widen
        a = i * math.pi / 2
        for wide, far, c in ((0.17, 0.39, "#d3a84e"), (0.145, 0.37, "#2f6444")):
            pts = [(0.045, 0.05), (wide * 0.62, 0.24), (wide, far), (0, far * 0.97), (-wide, far), (-wide * 0.62, 0.24), (-0.045, 0.05)]
            d.polygon([(W / 2 + W * (p * math.cos(a) - q * math.sin(a)), W / 2 + W * (p * math.sin(a) + q * math.cos(a))) for p, q in pts], fill=c)
        x, y = W / 2 + W * 0.27 * math.cos(a + math.pi / 4), W / 2 + W * 0.27 * math.sin(a + math.pi / 4)
        for q in range(4):
            b = q * math.pi / 2 + a
            d.ellipse((x + W * 0.032 * math.cos(b) - W * 0.026, y + W * 0.032 * math.sin(b) - W * 0.026, x + W * 0.032 * math.cos(b) + W * 0.026, y + W * 0.032 * math.sin(b) + W * 0.026), fill="#d3a84e")
    disc(0.085, "#d3a84e")
    disc(0.06, "#8f2323")
    disc(0.03, "#f0dca0")
    return painted(im, w, h, 4, 0.5)


def angel(w, h):
    """A small winged head among clouds, gold on brown."""
    parts = [(m, f, k) for m, f, k in st.figures()["cherub"] if m not in st.MARKS]
    look = {"skin": "#d9b07e", "hair": "#a5743a", "white": "#d9b35e"}
    over = 2
    W = w * over
    X, Y = np.meshgrid(((np.arange(W) + 0.5) / W - 0.5) * 0.36, 0.0 - ((np.arange(W) + 0.5) / W - 0.5) * 0.36 - 0.01)
    p = np.stack([X.ravel(), Y.ravel(), np.full(W * W, -0.2)], 1)
    ground = lambda q: 0.03 - q[:, 2] - 0.004 * np.sin(q[:, 0] * 60 + 3 * np.sin(q[:, 1] * 40)) * np.sin(q[:, 1] * 50)
    fs = [("ground", ground, 0.01), *parts]

    def field(q):
        return st.field(fs, q)
    for _ in range(50):
        p[:, 2] += np.clip(field(p)[0] * 0.8, 0, 0.05)
    at = field(p)[1]
    n = np.stack([field(p + 0.002 * o)[0] - field(p - 0.002 * o)[0] for o in np.eye(3)], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    shut = np.clip(1 - np.clip(field(p + n * 0.02)[0], 0, 0.02) / 0.02, 0, 1)
    c = A([rgb("#7a4c2c" if m == "ground" else look.get(m, "#d9b07e")) for m, _, _ in fs])[at]
    v = c * (0.35 + 0.8 * np.clip(n @ LIGHT, 0, 1))[:, None] * (1 - 0.6 * shut[:, None])
    return picture(v.reshape(W, W, 3)).resize((w, h), Image.LANCZOS)


def page(w, h, seed=1, coloured=False):
    """A printed page seen from too far to read: grey lines, a red initial, some notes."""
    k = 3
    im = Image.new("RGB", (w * k, h * k), "#ece6d6")
    d = ImageDraw.Draw(im)
    rnd = random.Random(seed)
    W, H = w * k, h * k
    for side in ((0.08, 0.46), (0.54, 0.92)):
        y = 0.1
        while y < 0.9:
            if rnd.random() < 0.3 and y < 0.78:                                          # a line of music
                for q in range(4):
                    d.line([(W * side[0], H * (y + q * 0.017)), (W * side[1], H * (y + q * 0.017))], fill="#b06a5c", width=k)
                for q in range(9):
                    a, b = side[0] + (side[1] - side[0]) * (q + 0.5) / 9, y + rnd.randint(0, 3) * 0.017
                    d.rectangle((W * a - 2 * k, H * b - 1.6 * k, W * a + 2 * k, H * b + 1.6 * k), fill="#2c2622")
                y += 0.1
                continue
            a = side[0]
            end = side[1] - (rnd.uniform(0.05, 0.2) if rnd.random() < 0.2 else 0)
            while a < end - 0.01:
                n = min(rnd.uniform(0.015, 0.05), end - a)
                d.rectangle((W * a, H * y, W * (a + n), H * (y + 0.014)), fill="#8b8378")
                a += n + 0.008
            y += 0.034
        d.rectangle((W * side[0], H * 0.1, W * side[0] + H * 0.07, H * 0.165), fill="#a5322a" if not coloured else "#3a62a0")
    d.line([(W * 0.5, 0), (W * 0.5, H)], fill="#cfc6b2", width=3 * k)
    return im.resize((w, h), Image.LANCZOS)


def leaflet(w, h):
    """The parish paper: a little star over a roof, lines under it."""
    im = Image.new("RGB", (w * 3, h * 3), "#efe9da")
    d = ImageDraw.Draw(im)
    W, H = w * 3, h * 3
    d.rectangle((0, 0, W, H * 0.5), fill="#27406f")
    d.polygon([(W * 0.2, H * 0.5), (W * 0.2, H * 0.36), (W * 0.35, H * 0.26), (W * 0.5, H * 0.36), (W * 0.5, H * 0.5)], fill="#8b5342")
    cx, cy = W * 0.7, H * 0.2
    d.polygon([(cx + (H * 0.12 if q % 2 == 0 else H * 0.035) * math.sin(q * math.pi / 4), cy - (H * 0.12 if q % 2 == 0 else H * 0.035) * math.cos(q * math.pi / 4)) for q in range(8)], fill="#f3d58c")
    for i in range(6):
        d.rectangle((W * 0.1, H * (0.58 + 0.06 * i), W * (0.9 - 0.12 * (i % 3 == 2)), H * (0.6 + 0.06 * i)), fill="#8b8378")
    return im.resize((w, h), Image.LANCZOS)


def hymn(w, h):
    """The board with the numbers of the songs."""
    k = 4
    im = Image.new("RGB", (w * k, h * k), "#2a211b")
    d = ImageDraw.Draw(im)
    W, H = w * k, h * k
    lines = {"0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abfgcd"}
    at = {"a": ((0, 0), (1, 0)), "b": ((1, 0), (1, 1)), "c": ((1, 1), (1, 2)), "d": ((0, 2), (1, 2)), "e": ((0, 1), (0, 2)), "f": ((0, 0), (0, 1)), "g": ((0, 1), (1, 1))}
    for j, text in enumerate(("112", "347", "58", "203")):
        y = H * (0.09 + 0.225 * j)
        for i, c in enumerate(text):
            x = W * (0.5 + (i - (len(text) - 1) / 2) * 0.27)
            d.rectangle((x - W * 0.115, y, x + W * 0.115, y + H * 0.19), fill="#e8e1cf")
            for s in lines[c]:
                (a, b), (e, f) = at[s]
                q = lambda u, v: (x + (u - 0.5) * W * 0.11, y + H * 0.032 + v * H * 0.063)
                d.line([q(a, b), q(e, f)], fill="#231c18", width=round(W * 0.03))
                for u in ((a, b), (e, f)):
                    z = q(*u)
                    d.ellipse((z[0] - W * 0.015, z[1] - W * 0.015, z[0] + W * 0.015, z[1] + W * 0.015), fill="#231c18")
    return im.resize((w, h), Image.LANCZOS)


def night(w, h):
    """Behind the crib: a night sky over far hills."""
    y = np.mgrid[0:h, 0:w][0] / h
    im = picture(blend(((0, "#101c3f"), (0.55, "#25407a"), (0.8, "#5f6b97"), (1, "#8a7f93")), y))
    d = ImageDraw.Draw(im)
    rnd = random.Random(3)
    for _ in range(110):
        a, b, r = rnd.uniform(0, w), rnd.uniform(0, h * 0.75), rnd.choice((0.7, 0.9, 1.4))
        d.ellipse((a - r, b - r, a + r, b + r), fill="#f1e7c4")
    for f, c in ((0.8, "#2a355f"), (0.88, "#1f2747")):
        d.polygon([(0, h), *[(w * t, h * (f + 0.05 * math.sin(t * 9 + f * 30))) for t in np.linspace(0, 1, 50)], (w, h)], fill=c)
    return im


DRAWN = {"painting": painting, "altar_front": altar_front, "blue": lambda w, h: niche(w, h, "#34599c", "#1d3466", "star"), "red": lambda w, h: niche(w, h, "#93302c", "#571a1c", "lily"), "medallion": medallion, "angel": angel,
         "page": page, "leaflet": leaflet, "hymn": hymn, "night": night}


def make(job):
    name, over = job
    t = time.time()
    _, _, w, h = ART[name]
    im = relief(int(name[7:]), w, h, over) if name.startswith("station") else DRAWN[name](w, h)
    assert im.size == (w, h), (name, im.size)
    return name, np.asarray(im), time.time() - t


def main():
    from concurrent.futures import ProcessPoolExecutor
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else sorted(ART, key=lambda n: n not in ("angel", "station12", "station13"))
    assert all(n in DRAWN or n.startswith("station") for n in only), only
    file = OUT / "church_art.webp"
    raw = ROOT / "tools/.bin/church_art.png"                                          # without the loss of the webp, for --only
    raw.parent.mkdir(exist_ok=True)
    sheet = Image.open(raw).convert("RGB") if raw.exists() and "--only" in sys.argv else Image.new("RGB", (SHEET, SHEET), "#6b5a48")
    with ProcessPoolExecutor(6) as pool:
        for name, a, t in pool.map(make, [(n, 1 if "--fast" in sys.argv else 2) for n in only]):
            x, y, w, h = ART[name]
            room = min(2, x, y)
            sheet.paste(Image.fromarray(np.pad(a, ((2, 2), (2, 2), (0, 0)), "edge")).crop((2 - room, 2 - room, w + 4, h + 4)), (x - room, y - room))
            print(f"{name}: {t:.1f} s", flush=True)
    sheet.save(raw)
    sheet.save(file, quality=86, method=6)
    sheet.resize((SHEET // 2, SHEET // 2), Image.LANCZOS).save(OUT / "church_art_low.webp", quality=84, method=6)
    for n in ("church_art.webp", "church_art_low.webp"):
        print(f"{n}: {(OUT / n).stat().st_size / 1e3:.0f} KB")
    if "--preview" in sys.argv:
        sheet.save(sys.argv[sys.argv.index("--preview") + 1])


if __name__ == "__main__":
    main()
