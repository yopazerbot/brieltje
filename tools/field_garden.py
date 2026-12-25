"""The small tree with its bundle of pale stems and the low leafy hedge before the house on the field side, as lines and places.

The house's model draws them in a few hundred triangles (tools/field_house.py: what every preset and a phone sees), its finer
file leaf by leaf (tools/field_house_fine.py): from the same stems and the same twigs, so nothing jumps where one takes the
other's place. Both kinds keep their leaves in winter. Measures as in the house's frame: metres along the lane to the right,
into the garden, and up from the terrace's slab. By eye after the reference images; only the shapes are kept.
"""
import math
import random

TREE = (-3.85, -.9)                    # the tree's foot
HEDGE = (-5.9, -2.3, -1.8, -.2, .78)   # the hedge: along the lane from, to; into the garden from, to; its top
GRASS = -.05

# The stems: points from the tree's foot, and how thick (radius) one is where it starts and ends.
STEMS = [
    ([(0, 0, -.12), (.005, 0, .36), (0, 0, .8)], .058, .05),
    ([(-.01, 0, .72), (-.09, .02, .94), (-.21, .04, 1.16), (-.37, .08, 1.35), (-.54, .10, 1.49), (-.78, .13, 1.63), (-.98, .16, 1.78)], .027, .011),
    ([(-.54, .10, 1.49), (-.58, .02, 1.79), (-.66, -.08, 2.05)], .014, .007),
    ([(-.74, .12, 1.61), (-.84, .22, 1.94), (-1.0, .3, 2.2)], .013, .006),
    ([(-.21, .04, 1.16), (-.31, .22, 1.37), (-.30, .36, 1.64), (-.36, .5, 1.95)], .017, .008),
    ([(-.17, .03, 1.09), (-.15, -.16, 1.4), (-.18, -.3, 1.7), (-.28, -.36, 2.05)], .016, .007),
    ([(.01, -.01, .74), (.025, -.03, 1.0), (.045, -.06, 1.25), (.12, -.14, 1.4), (.18, -.2, 1.54), (.17, -.3, 1.76), (.24, -.42, 2.05)], .027, .008),
    ([(.045, -.05, 1.2), (-.03, .1, 1.43), (-.07, .2, 1.7), (-.04, .26, 2.15)], .018, .008),
    ([(.03, .03, .74), (.12, .2, .98), (.12, .34, 1.18), (.105, .44, 1.36), (.2, .62, 1.72), (.24, .8, 1.95)], .024, .008),
    ([(.03, -.02, .74), (.15, -.06, 1.04), (.36, -.12, 1.28), (.47, -.12, 1.42), (.495, -.1, 1.54), (.48, -.04, 1.75), (.62, .02, 2.05)], .025, .008),
    ([(.36, -.12, 1.28), (.62, -.3, 1.57), (.9, -.42, 1.84)], .014, .006),
    ([(0, -.03, .74), (-.06, -.25, 1.1), (-.16, -.55, 1.45), (-.2, -.78, 1.8)], .023, .008),
    ([(.12, .2, .98), (.4, .4, 1.4), (.68, .52, 1.78)], .017, .007),
]
# The crown: a wide, low dome in loose clumps (middle, how far to the sides, up and down).
DOME = ((.06, 0, 1.98), (1.18, 1.08), .9, .36)


def _lerp(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def _unit(v):
    n = math.sqrt(sum(c * c for c in v)) or 1
    return tuple(c / n for c in v)


def _sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def twigs(seed=11, count=192):
    """The crown's twigs: (from where on a stem, a bend, its end), its end somewhere in the dome's outer part, in clumps."""
    rnd = random.Random(seed)
    starts = [p for points, *_ in STEMS[1:] for p in points if p[2] > 1.45]
    (cu, cv, cy), (ru, rv), up, down = DOME
    clumps = []
    for i in range(34):
        turn, high = i * 2.39996 + rnd.uniform(-.3, .3), rnd.uniform(-.55, 1)
        out = math.sqrt(max(0.0, 1 - max(high, 0) ** 2)) * rnd.uniform(.72, 1)
        clumps.append((cu + ru * out * math.cos(turn), cv + rv * out * math.sin(turn), cy + high * (up if high > 0 else down)))
    made = []
    for i in range(count):
        c = clumps[i % len(clumps)]
        end = (c[0] + rnd.gauss(0, .21), c[1] + rnd.gauss(0, .21), c[2] + rnd.gauss(0, .13))
        far = math.sqrt(((end[0] - cu) / ru) ** 2 + ((end[1] - cv) / rv) ** 2 + ((end[2] - cy) / (up if end[2] > cy else down)) ** 2)
        if far > 1:  # no twig stands out of the dome by more than a leaf or two
            far = 1 / (1 + (far - 1) * .8)
            end = (cu + (end[0] - cu) * far, cv + (end[1] - cv) * far, cy + (end[2] - cy) * far)
        start = min(starts, key=lambda p: sum((a - b) ** 2 for a, b in zip(p, end)) * rnd.uniform(.8, 1.25))
        bend = _lerp(start, end, .55)
        made.append((start, (bend[0], bend[1], bend[2] + .06), end))
    return made


def outwards(p):
    """The way the crown's face looks at a point: the light falls on it as on the whole, not leaf by leaf."""
    (cu, cv, cy), (ru, rv), up, _ = DOME
    return _unit(((p[0] - cu) / ru, (p[1] - cv) / rv, (p[2] - cy + .25) / up))


def tree_leaves(each, size, seed=5, part=1):
    """(place, way, length, tone 0 to 1) of the crown's leaves: `each` on every `part`-th twig, over its outer half. In no order: in autumn the last ones fall first."""
    rnd = random.Random(seed)
    out = []
    for k, (a, b, c) in enumerate(twigs()):
        if k % part:
            continue
        for i in range(each):
            t = 1 - rnd.random() ** 1.4 * .62
            p = _lerp(a, b, t / .55) if t < .55 else _lerp(b, c, (t - .55) / .45)
            along = _unit(_sub(c, b))
            way = _unit((along[0] + rnd.gauss(0, .75), along[1] + rnd.gauss(0, .75), along[2] * .5 + rnd.gauss(.12, .55)))
            p = tuple(x + rnd.gauss(0, .018 if each > 4 else .05) for x in p)
            depth = min(1.0, max(0.0, (p[2] - 1.5) / 1.35)) * .55 + .45 * min(1.0, math.hypot(p[0], p[1]) / 1.15)
            out.append((p, way, size * rnd.uniform(.72, 1.18), min(1.0, max(0.0, depth + rnd.gauss(0, .16)))))
    rnd.shuffle(out)
    return out


def lump(a, b):
    """How far the hedge's face stands out at a spot on it: loose, never clipped straight."""
    return .045 * math.sin(a * 2.3 + b * 1.1) + .035 * math.sin(a * 5.1 - b * 3.7 + 1) + .02 * math.sin(a * 11.3 + b * 7.9 + 2)


def hedge_leaves(count, size, seed=9):
    """(place, way, length, tone, the way its face looks) of the hedge's leaves: over its top and its four sides, by their size."""
    rnd = random.Random(seed)
    u0, u1, v0, v1, top = HEDGE
    foot, high = GRASS, top - GRASS
    sides = [((u1 - u0) * (v1 - v0), "top"), ((u1 - u0) * high, "front"), ((u1 - u0) * high * .7, "back"), ((v1 - v0) * high, "right"), ((v1 - v0) * high, "left")]
    whole = sum(s[0] for s in sides)
    out = []
    for share, side in sides:
        for _ in range(round(count * share / whole)):
            u, v = rnd.uniform(u0, u1), rnd.uniform(v0, v1)
            y = foot + high * rnd.random() ** .8
            if side == "top":
                n, p = (0, 0, 1), (u, v, top + lump(u, v) * 1.3)
            elif side in ("front", "back"):
                s = -1 if side == "front" else 1
                n, p = (0, s, 0), (u, (v0 if s < 0 else v1) + s * lump(u, y * 1.7), y)
            else:
                s = 1 if side == "right" else -1
                n, p = (s, 0, 0), ((u1 if s > 0 else u0) + s * lump(v, y * 1.7), v, y)
            way = _unit((n[0] * .7 + rnd.gauss(0, .6), n[1] * .7 + rnd.gauss(0, .6), n[2] * .6 + .35 + rnd.gauss(0, .5)))
            tone = .25 + .55 * (p[2] - foot) / high + rnd.gauss(0, .17) + (.12 if side == "top" else 0)
            if rnd.random() < .16:  # loose shoots, past where the shears went
                more = abs(rnd.gauss(0, .06))
                p = tuple(x + more * d for x, d in zip(p, n))
            out.append((p, way, size * rnd.uniform(.7, 1.2), min(1.0, max(0.0, tone)), n))
    return out
