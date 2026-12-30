"""The letters of the hall's name, "Veerleheem", as the white board on the end of the school's long block shows it: an old-style serif, cut
out of convex pieces. Our own drawing of plain letters; numbers only. Used by tools/school.py (that board) and tools/lan_hall_outside.py
(the name over the hall's own door).
"""
import math


def letters(text, s0, s1, y, cap):
    """`text` along a wall, from s0 (its left as one reads it) to at most s1, standing on y, capitals `cap` high: outlines of (along the
    wall, up). The pieces of each letter are convex, in units of the capitals' height: stems, hairlines, bows of changing width, serifs."""
    X, ST, HAIR = 0.68, 0.135, 0.05

    def bar(x0, x1, y0, y1):
        return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

    def bow(cx, cy, rx, ry, a0, a1, wide, n=14):
        """An arc from a0 to a1 degrees, as wide at angle a as wide(a) says, measured inwards."""
        out, was = [], None
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            w = wide(math.degrees(a))
            now = ((cx + rx * math.cos(a), cy + ry * math.sin(a)), (cx + (rx - w) * math.cos(a), cy + (ry - min(w, 0.075 + 0.25 * w)) * math.sin(a)))
            if was:
                out.append([was[0], now[0], now[1], was[1]])
            was = now
        return out
    fat = lambda a: HAIR + (ST + 0.01 - HAIR) * abs(math.cos(math.radians(a))) ** 1.4
    foot = lambda x, w=0.11: bar(x - w, x + ST + w, 0, 0.042)
    flag = lambda x, top: [(x - 0.1, top - 0.055), (x + ST, top - 0.055), (x + ST, top), (x + 0.02, top), (x - 0.1, top - 0.035)]
    arch = lambda x: [*bow(x + 0.235, X - 0.255, 0.235, 0.255, 0, 128, lambda a: HAIR + (ST - HAIR) * max(0.0, math.cos(math.radians(a))) ** 0.8), bar(x + 0.47 - ST, x + 0.47, 0, X - 0.255)]
    G = {
        "V": (0.92, [[(0.1, 1.0), (0.265, 1.0), (0.53, 0.0), (0.46, 0.0)], [(0.75, 1.0), (0.81, 1.0), (0.52, 0.0), (0.46, 0.0)], bar(0.0, 0.37, 0.958, 1.0), bar(0.63, 0.92, 0.958, 1.0)]),
        "e": (0.60, [*bow(0.30, X / 2, 0.275, X / 2 + 0.012, 8, 322, fat, 26), bar(0.12, 0.555, X / 2 + 0.03, X / 2 + 0.078)]),
        "r": (0.50, [bar(0.1, 0.1 + ST, 0, X), foot(0.1), flag(0.1, X), *bow(0.40, X - 0.235, 0.2, 0.235, 62, 158, lambda a: 0.07), *bow(0.425, X - 0.095, 0.078, 0.078, 0, 360, lambda a: 0.078, 12)]),
        "l": (0.36, [bar(0.1, 0.1 + ST, 0, 1.04), foot(0.1), flag(0.1, 1.04)]),
        "h": (0.76, [bar(0.1, 0.1 + ST, 0, 1.04), foot(0.1), flag(0.1, 1.04), *arch(0.19), foot(0.66 - ST)]),
        "m": (1.16, [bar(0.1, 0.1 + ST, 0, X), foot(0.1), flag(0.1, X), *arch(0.19), foot(0.66 - ST), *arch(0.59), foot(1.06 - ST)]),
        "(": (0.34, [[(0.05, 0.70), (0.13, 0.66), (0.17, 0.78), (0.14, 0.98), (0.08, 0.92)], [(0.2, 0.70), (0.28, 0.66), (0.32, 0.78), (0.29, 0.98), (0.23, 0.92)]]),
        ")": (0.34, [[(0.04, 0.70), (0.10, 0.76), (0.14, 0.90), (0.12, 1.0), (0.03, 0.98)], [(0.19, 0.70), (0.25, 0.76), (0.29, 0.90), (0.27, 1.0), (0.18, 0.98)]]),
    }
    long = sum(G[c][0] for c in text)
    k = min(cap, (s1 - s0) / long) if s1 > s0 else min(cap, (s0 - s1) / long)
    way = 1 if s1 > s0 else -1
    x, out = (s0 + s1) / 2 - way * long * k / 2, []
    for c in text:
        out += [[(x + way * px * k, y + py * k) for px, py in ring] for ring in G[c][1]]
        x += way * G[c][0] * k
    return out
