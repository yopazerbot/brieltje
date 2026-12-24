"""The garden (data/garden.json
sets): paving and paths, stepping slabs in the lawn, planted borders, and the wadi, a shallow planted basin in the front garden that rain soaks into.

The model keeps its flat ground (the levels vary by a few centimetres); the wadi is the one
dip in it: 0.30 m deep with 1:1 sides, drawn and walked on in the game (house_shell.json "dips").
"""
import json
import math
import random
from pathlib import Path

from shapely.geometry import LinearRing, LineString, Point, Polygon
from shapely.geometry.polygon import orient

GARDEN = Path(__file__).resolve().parent.parent / "data/garden.json"
PAVING_TOP = -0.05   # the same as the terraces
SLAB_TOP = -0.07     # stepping slabs: just proud of the lawn
RIM_POINTS = 72      # the wadi's rim and bottom, resampled to the same count (its sides join them)
BED_TOP = 0.012      # the borders' bark over the lawn's ground: flush, its edge lost in the grass
SAW = 0.008          # the joints sawn in the poured concrete, and how far apart they are at most
PANEL = 3.1

# The kinds of plants (web/src/world/frontGardens.ts Plant, in that order) and, for a drift of each: how far one stands from
# the next, its height and its width, in metres.
BALL, SHRUB, MOUND, GRASS, COLUMN, FLOWER, FERN = range(7)
SIZES = {BALL: (0.75, (0.45, 0.8), None), SHRUB: (0.85, (0.65, 1.15), (0.85, 1.2)), MOUND: (0.4, (0.26, 0.42), (0.5, 0.72)),
         GRASS: (0.42, (0.65, 1.1), (0.65, 0.95)), FLOWER: (0.3, (0.5, 0.85), (0.4, 0.55)), FERN: (0.42, (0.35, 0.55), (0.6, 0.85))}


def octagon(x, z, r):
    return Point(x, z).buffer(r, quad_segs=2)


def resample(ring, n, start=None):
    """n points evenly along a closed outline (counter-clockwise), from the point nearest `start`."""
    line = LinearRing(orient(Polygon(ring)).exterior.coords)
    s0 = line.project(Point(start)) if start else 0.0
    return [[round(c, 3) for c in line.interpolate((s0 + line.length * k / n) % line.length).coords[0]] for k in range(n)]


def panels(poly):
    """Poured concrete in panels, a sawn joint between them every PANEL metres at most along each axis it is longer on."""
    x0, z0, x1, z1 = poly.bounds
    cuts = []
    for lo, hi, line in ((x0, x1, lambda t: LineString([(t, z0 - 1), (t, z1 + 1)])), (z0, z1, lambda t: LineString([(x0 - 1, t), (x1 + 1, t)]))):
        n = math.ceil((hi - lo) / PANEL)
        cuts += [line(lo + (hi - lo) * k / n).buffer(SAW / 2, cap_style="flat") for k in range(1, n)]
    for cut in cuts:
        poly = poly.difference(cut)
    parts = list(getattr(poly, "geoms", [poly]))
    return [p for p in parts if p.area > 0.02]


def drifts(area, seed, mix, height, y=lambda x, z: 0.0, taken=None):
    """Plants in drifts over `area`: groups of one kind that run into one another, as a planted border is laid out, the low
    ones along its edge. `mix`: (kind, share of the middle, share of the edge), `height`: how tall the tallest may be (1 = as
    SIZES has them). Returns [kind, x, y, z, height, width, turn, tone] per plant; `taken`: circles already planted."""
    rng = random.Random(seed)
    x0, z0, x1, z1 = area.bounds
    out, spots = [], taken if taken is not None else []
    centres = [(rng.uniform(x0, x1), rng.uniform(z0, z1), rng.random(), rng.random()) for _ in range(max(5, int(area.area / 0.8)))]
    pick = lambda u, k: next((m[0] for m, s in zip(mix, _sums([m[k] for m in mix])) if u <= s), mix[-1][0])
    for _ in range(int(area.area * 260)):
        x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
        at = Point(x, z)
        if not area.contains(at):
            continue
        rim = area.exterior.distance(at)
        near = min(centres, key=lambda c: (c[0] - x) ** 2 + (c[1] - z) ** 2)
        kind = pick(near[3], 2) if rim < 0.42 else pick(near[2], 1)
        # No room for that one: a low one fills the gap.
        room = lambda a: not any((x - sx) ** 2 + (z - sz) ** 2 < (0.5 * (a + sa)) ** 2 for sx, sz, sa in spots)
        if rim < (0.36 if kind == SHRUB else 0.16) or not room(SIZES[kind][0]):
            kind = MOUND if near[2] < 0.6 else FERN
            if rim < 0.16 or not room(SIZES[kind][0] * 1.05):
                continue
        apart, (h0, h1), wide = SIZES[kind]
        spots.append((x, z, apart))
        h = (h0 + (h1 - h0) * rng.random()) * height
        w = h if wide is None else rng.uniform(*wide)
        tone = min(1, max(0, near[3] + rng.uniform(-0.18, 0.18)))  # a drift is of one sort
        if kind == MOUND and near[3] < 0.8:
            tone *= 0.45  # (over that, heather in flower: a few)
        out.append([kind, round(x, 2), round(y(x, z), 2), round(z, 2), round(h, 2), round(w, 2), round(rng.uniform(0, 6.283), 2), round(tone, 2)])
    return out


def _sums(shares):
    total, out = sum(shares), []
    for s in shares:
        out.append((out[-1] if out else 0) + s / total)
    return out


def bushes(bed, y, plants, taken):
    """The bushes a border names by hand (`bushes`: x, z, height, width)."""
    for x, z, h, wide in bed.get("bushes", []):
        plants.append([SHRUB, x, round(y(x, z), 2), z, h, wide, round(x * 1.7 % 6.28, 2), round(z * 0.37 % 1 * 0.6 + 0.2, 2)])
        taken.append((x, z, wide))


def planting(g, ground):
    """What grows in the borders and the wadi, for the browser (web/src/world/frontPlants.ts), and the bushes among it that stand in
    the way: (x, z, radius, height)."""
    plants = []
    # The bed by the terrace is the one you see: grasses and flowers, box balls at the corner of the terrace, bushes behind.
    # The two beside the house lie in its shade: ferns and bushes. The far one closes the garden off: taller.
    mixes = [([(SHRUB, 5, 1), (GRASS, 3, 2), (MOUND, 0, 3)], 1.35), ([(GRASS, 4, 1), (FLOWER, 3, 2), (SHRUB, 2, 0), (MOUND, 1, 5)], 0.95),
             ([(FERN, 4, 4), (SHRUB, 3, 0), (GRASS, 2, 1), (MOUND, 0, 2)], 0.85), ([(FERN, 3, 4), (SHRUB, 3, 0), (FLOWER, 1, 1), (MOUND, 1, 3)], 0.8)]
    for k, (bed, (mix, height)) in enumerate(zip(g["beds"], mixes)):
        taken = []
        for x, z, h in bed.get("balls", []):
            plants.append([BALL, x, ground, z, h, h, 0.4 * len(taken), 0.3])
            taken.append((x, z, h * 1.15))
        bushes(bed, lambda x, z: ground, plants, taken)
        plants += drifts(Polygon(bed["poly"]).buffer(0), 40 + k, mix, height, lambda x, z: ground, taken)
    # The wadi: sedges and moisture lovers in its bottom and on its sides, a few bushes between it and the house.
    w = g["wadi"]
    rim, bottom = Polygon(w["outline"]).buffer(0), Polygon(w["bottom"]).buffer(0)
    def floor(x, z):
        at = Point(x, z)
        return ground - w["depth"] * (1 if bottom.contains(at) else max(0.0, 1 - bottom.distance(at) / w["depth"]))
    taken = []
    bushes(w, floor, plants, taken)
    plants += drifts(rim, 60, [(GRASS, 6, 4), (FLOWER, 4, 3), (MOUND, 1, 3)], 0.72, floor, taken)
    # Leaves over the box balls in the pots (web/src/world/yard.ts), whose own are smooth: their pots stand in the way already.
    plants += [[BALL, x, y, z, h, h, 0.0, 0.3] for x, y, z, h in g.get("potted", [])]
    solid = [(p[1], p[3], (p[5] if p[0] != BALL else p[4]) * 0.4, p[4] * (0.9 if p[0] == BALL else 0.75)) for p in plants if p[0] in (SHRUB, BALL) and p[2] <= ground]
    return plants, solid


def build(b, ground):
    """Adds the garden to the builder; returns the dips in the ground (the wadi) and what grows in it."""
    g = json.loads(GARDEN.read_text(encoding="utf-8"))
    for p in g["paths"]:
        poly = Polygon(p["poly"]).buffer(0)
        slab = p.get("material") == "stepping"
        top = SLAB_TOP if slab else (p["y"] if p.get("y") is not None else PAVING_TOP)
        # The terraces in grey stone tiles, the drive and paths in light poured concrete.
        if p.get("material") == "terrace":
            b.add("terrace", ground - 0.05, top, poly, p["name"])
            continue
        for part in [poly] if slab else panels(poly):
            b.add("paving", ground - 0.05, top, part, p["name"])

    # Planted borders: bark mulch, flush with the lawn. The bushes stand in the way, on Low as plain blocks (`shrub`: from
    # Medium the plants themselves are drawn instead, world/frontPlants.ts).
    for bed in g["beds"]:
        b.add("bed", ground - 0.05, ground + BED_TOP, Polygon(bed["poly"]).buffer(0), "planting")
    plants, solid = planting(g, ground)
    for x, z, r, h in solid:
        b.add("hedge", ground, ground + h, octagon(x, z, r), "shrub")

    w = g["wadi"]
    rim = resample(w["outline"], RIM_POINTS)
    return [{"name": "wadi", "rim": rim, "bottom": resample(w["bottom"], RIM_POINTS, rim[0]), "depth": w["depth"]}], plants
