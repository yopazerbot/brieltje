"""Cows and sheep in the village's meadows, as tools/countryside.py puts them round the house, and round bales by a farm.

The meadows are the grassland that the farmers declared (tools/crops.py, in web/src/data/village.json `grass.meadows`);
the ring round the house (tools/neighbours.py AREA) has its own herds and is left out. Each meadow, inset 3 m from its
edge and kept clear of the buildings (the village's wall blocks, 2 m round) and the trees (2.2 m round), may get a herd:
at the start of winter most cattle here are in their stables, so only one large meadow in three has cows, and sheep,
which stay out all winter, graze one meadow in two of the rest. Each animal goes round its own loop of four spots near
its herd's middle on the shared clock (web/src/world/herds.ts); the game draws them with the countryside's herds.

Nothing here is keyed by address, and nothing comes from pictures: it follows from the data. Writes
web/src/data/village_herds.json. Run from the project root:
    tools/.venv/Scripts/python.exe tools/village_herds.py
"""
import json
import math
import random
import re
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polylabel, unary_union

ROOT = Path(__file__).resolve().parents[1]
VILLAGE = ROOT / "web" / "src" / "data" / "village.json"
OUT = ROOT / "web" / "src" / "data" / "village_herds.json"
SHARED = ROOT / "web" / "shared"

CENTRE = (4.45, -3.0)    # the plot's middle (model), as tools/countryside.py
RING = 540 + 20          # m round it: the countryside's herds (tools/neighbours.py AREA), with a margin
COW_AREA = 1100          # m2 of pasture per cow
SPEED = {"cow": 0.8, "sheep": 0.7}  # m/s between spots, as tools/countryside.py
MAX_COWS, MAX_SHEEP = 24, 36
# Round bales where the farm lane's street-level pictures show them (model x0, z0, x1, z1, how many, wrapping, how they
# lie; as tools/countryside.py BALES): hay along the back of the farm's cart shed (vh_cart_shed), a few white wrapped
# ones on the grass by the lane west of it.
BALES = [
    (392.44, -722.91, 384.81, -725.32, 6, "hay", "hay"),
    (376.67, -739.42, 372.85, -740.63, 3, "white", "inline"),
]


def r2(v):
    return round(float(v), 2)


def loop_in(rng, area, middle, reach, n, trees):
    """n spots within `reach` of `middle` inside `area`, clear of trees, whose loop stays inside (tools/countryside.py)."""
    for _ in range(400):
        pts = []
        tries = 0
        while len(pts) < n and tries < 2000:
            tries += 1
            a = rng.uniform(0, math.tau)
            d = reach * math.sqrt(rng.uniform(0.05, 1))
            p = Point(middle.x + math.cos(a) * d, middle.y + math.sin(a) * d)
            if area.contains(p) and not trees.contains(p):
                pts.append(p)
        if len(pts) < n:
            return None
        ring = LineString([(p.x, p.y) for p in pts + pts[:1]])
        if area.contains(ring) and not ring.intersects(trees):
            cx = sum(p.x for p in pts) / n
            cz = sum(p.y for p in pts) / n
            pts.sort(key=lambda p: math.atan2(p.y - cz, p.x - cx))
            return pts
    return None


def main():
    rng = random.Random(1202)
    v = json.loads(VILLAGE.read_text(encoding="utf-8"))
    walls = unary_union([Polygon(p["p"][0]).buffer(0) for p in v["prisms"] if p["m"].startswith("nb_") and p["m"] not in ("nb_roof", "nb_hedge")])
    trees = unary_union([Point(t["x"], t["z"]).buffer(max(2.2, t.get("r", 2.2) * 0.6), 6) for t in v["trees"]])
    portals = (SHARED / "portals.mjs").read_text(encoding="utf-8")
    out_zone = unary_union([Point(CENTRE).buffer(RING)] + [Point(float(x), float(z)).buffer(8) for x, z in re.findall(r"x: (-?[\d.]+), z: (-?[\d.]+)", portals)])

    pastures = []
    for m in v["grass"]["meadows"]:
        if m["k"] != "grass":
            continue
        q = Polygon(m["p"][0], m["p"][1:]).buffer(0)
        if q.centroid.within(out_zone):
            continue
        rest = q.difference(out_zone).difference(walls.buffer(2.0)).buffer(-3.0, join_style="mitre")
        parts = [rest] if rest.geom_type == "Polygon" else list(getattr(rest, "geoms", []))
        pastures += [g for g in parts if g.geom_type == "Polygon" and g.area >= 900]
    pastures.sort(key=lambda q: (round(q.centroid.x), round(q.centroid.y)))
    rng.shuffle(pastures)

    herds = []
    cows = sheep = 0
    big = 0
    for q in pastures:
        if q.area >= 2500:
            big += 1
            kind = "cow" if big % 3 == 1 else ("sheep" if rng.random() < 0.5 else None)
        else:
            kind = "sheep" if rng.random() < 0.5 else None
        if kind is None or kind == "cow" and cows >= MAX_COWS or kind == "sheep" and sheep >= MAX_SHEEP:
            continue
        n = max(3, min(6, round(q.area / COW_AREA))) if kind == "cow" else max(3, min(7, round(q.area / 350)))
        open_q = q.difference(trees)
        if open_q.is_empty:
            continue
        middle = polylabel(open_q if open_q.geom_type == "Polygon" else max(open_q.geoms, key=lambda g: g.area), 0.5)
        reach = min(30.0, math.sqrt(q.area) * 0.45)
        animals = []
        for _ in range(n):
            pts = loop_in(rng, q, middle, reach, 4, trees)
            if not pts:
                continue
            spots = []
            for k, pt in enumerate(pts):
                lie = k == 2 and rng.random() < (0.55 if kind == "cow" else 0.4)
                spots.append([r2(pt.x), r2(pt.y), "lie" if lie else "graze", round(rng.uniform(120, 260) if lie else rng.uniform(35, 90))])
            animals.append({"spots": spots, "shift": round(rng.uniform(0, 400)), "size": round(rng.uniform(0.92, 1.08), 2)})
        if len(animals) < 2:
            continue
        coat = rng.choice(["blue", "blue", "holstein", "red"]) if kind == "cow" else rng.choice(["white", "white", "suffolk"])
        herds.append({"kind": kind, "coat": coat, "speed": SPEED[kind], "animals": animals, "area": round(q.area)})
        if kind == "cow":
            cows += len(animals)
        else:
            sheep += len(animals)

    # The bales: clear of every wall but the cart shed's own (they stand inside it).
    shed = [p for p in v["prisms"] if p["m"].startswith("nb_") and abs(p["p"][0][0][0] - 380.34) < .02 and abs(p["p"][0][0][1] + 740.36) < .02]
    shed_ring = Polygon(max((p["p"][0] for p in shed), key=len)).buffer(0) if shed else Polygon()
    others = walls.difference(shed_ring.buffer(.05))
    bales = []
    for x0, z0, x1, z1, n, wrap, style in BALES:
        if LineString([(x0, z0), (x1, z1)]).buffer(0.75).intersects(others):
            raise SystemExit(f"bales at {(x0, z0)} stand in a wall: review BALES")
        bales.append([x0, z0, x1, z1, n, wrap, style])

    out = {"_source": "the declared grassland in web/src/data/village.json through tools/village_herds.py", "herds": herds, "bales": bales}
    OUT.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB): {len(pastures)} pastures, {len(herds)} herds ({cows} cows, {sheep} sheep), {len(bales)} bale rows")


if __name__ == "__main__":
    main()
