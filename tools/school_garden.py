"""The school garden beside the lane, as the ground and the blocks you walk into: web/src/data/village.json takes them from the fences of
data/smetlede.json (`barriers.fences`), which tools/school.py draws. Run it after a fence there moved:

    tools/.venv/Scripts/python.exe tools/school_garden.py [--dry]
then tools/school.py (the fences and the garden as drawn), tools/tidy_fences.mjs and tools/drive_cars.mjs.

- A fence's block, 6 cm thick: the fences' blocks (`fence`, the school's `lm`) stand in village.json in the data's own order.
- The garden is lawn up to its fences. The paving round it was traced from the light patches of the aerial photo, and there the pale
  roofs of the bicycle shelters were one: it lay under them, with a slit for the fence's foot that went on across the lane.
- The lane beside it, which leads to the hall "Veerleheem" (tools/lan_hall_plan.py), comes out on the street on one unbroken paving,
  and so does the chip shop's forecourt: a strip of lawn, left between the two pavings there, is paved.
- The shelters bring blocks of their own (tools/school.py `blocks`). Those tools/match_walls.py once gave them (`walls`, the school's)
  go: it finds no upright sides on them any more.

Run again, it changes nothing.
"""
import json
import math
import sys
from pathlib import Path

from shapely.geometry import Polygon
from shapely.ops import unary_union

import school_block as block

ROOT = Path(__file__).resolve().parents[1]
VILLAGE = ROOT / "web/src/data/village.json"
FENCES = json.loads((ROOT / "data/smetlede.json").read_text(encoding="utf-8"))["barriers"]["fences"]
HALF = 0.03                                    # m: half a fence's thickness
LEFT, FRONT, LANE = 0, 1, 2                    # the garden's fences: on the playground's side, along the street, along the lane
BEFORE = block.rect(8.0, 20.6, -8.7, -6.9)     # where the lane and the forecourt meet the street, (u, d) of tools/school_block.py
CRUMB = 0.02                                   # m2


def ring(a, b):
    n = math.dist(a, b)
    ox, oz = (b[1] - a[1]) / n * HALF, -(b[0] - a[0]) / n * HALF
    return [[round(q[0] + s * ox, 3), round(q[1] + s * oz, 3)] for q, s in ((b, 1), (a, 1), (a, -1), (b, -1))]


def solid(p):
    return Polygon(p["p"][0], [h for h in p["p"][1:] if len(h) > 2]).buffer(0)


def rings(g, like):
    """A polygon's rings as the file has them: cm, the first one turning as `like` and beginning where it began."""
    turn = lambda r: sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1]))
    out = []
    for k, r in enumerate((g.exterior, *g.interiors)):
        q = [[round(v, 2) for v in p] for p in r.coords[:-1]]
        q = [p for p, before in zip(q, q[-1:] + q[:-1]) if p != before]
        if (turn(q) > 0) != ((turn(like) > 0) == (k == 0)):
            q.reverse()
        if k == 0 and like[0] in q:
            i = q.index(like[0])
            q = q[i:] + q[:i]
        out.append(q)
    return out


def main():
    village = json.loads(VILLAGE.read_text(encoding="utf-8"))
    prisms = village["prisms"]
    mine = [p for p in prisms if p["m"] == "fence" and p.get("lm") == "school"]
    assert len(mine) == len(FENCES), f"{len(mine)} blocks for {len(FENCES)} fences"
    moved = 0
    for p, (a, b) in zip(mine, FENCES):
        now = ring(a, b)
        if max(math.dist(q, w) for q, w in zip(p["p"][0], now)) > 0.02:
            p["p"] = [now]
            moved += 1

    garden = Polygon([FENCES[LEFT][1], FENCES[FRONT][0], FENCES[FRONT][1], FENCES[LANE][1]])
    at = max((p for p in prisms if p["m"] == "pave_light" and not p.get("lm")), key=lambda p: solid(p).intersection(Polygon([block.P(*q) for q in block.rect(9, 11, -6, 0)])).area)
    old = solid(at)
    slits = [Polygon(h) for h in at["p"][1:] if Polygon(h).distance(garden) < 0.3]
    before = Polygon([block.P(*q) for q in BEFORE])
    near = [solid(p) for p in prisms if p is not at and (p["m"].startswith(("pave", "nb_", "road")) and p["m"] != "nb_roof")]
    left = before.difference(unary_union([old, garden, *[g for g in near if g.intersects(before)]]))      # what no paving and no house covers there
    left = unary_union([g for g in getattr(left, "geoms", [left]) if g.area > 0.5]).buffer(0.01, join_style="mitre")
    new = unary_union([old, *slits, left]).difference(garden)
    new = max(getattr(new, "geoms", [new]), key=lambda g: g.area)
    new = Polygon(new.exterior, [h for h in new.interiors if Polygon(h).area > CRUMB])
    paved = new.symmetric_difference(old).area
    if paved > 0.5:
        at["p"] = rings(new.simplify(0.02), at["p"][0])

    sides = len(village["walls"])
    village["walls"] = [w for w in village["walls"] if w.get("lm") != "school"]
    print(f"{moved} fences moved; paving {old.area:.1f} m2 -> {new.area:.1f} m2 ({paved:.1f} m2 of it changed); {sides - len(village['walls'])} old sides of shelters gone")
    if "--dry" not in sys.argv:
        VILLAGE.write_text(json.dumps(village, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
