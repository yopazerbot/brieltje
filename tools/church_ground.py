"""The ground cut out from under the village church's floors: web/src/data/church_ground.json.

The relief under the church runs from 85 cm below its floor (the choir's end) to 11 cm above it (the nave's north-west
corner), so grass came up through the tiles. As under the café Sparrenhof (tools/sparrenhof_ground.py): the relief's squares
under the floors are cut along the outer walls (`groundCuts`, web/src/world/terrain.ts), and for walking the ground there lies
under the floors (`dips`, web/src/world/collision.ts).

    python tools/church_ground.py          after tools/church_plan.py or the relief (web/shared/terrain.json) changed
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHURCH = json.loads((ROOT / "web/shared/church.json").read_text(encoding="utf-8"))
GRID = json.loads((ROOT / "web/shared/terrain.json").read_text(encoding="utf-8"))
UNDER = 0.45        # m: the ground for walking, below the lowest floor
REACH = 0.12        # m: how far the cut goes into the walls, so no blade of grass stands in a corner


def cut(poly, f):
    """A convex polygon (x, z) in two along f = 0, f linear: (where f >= 0, where f <= 0)."""
    keep, off = [], []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        fa, fb = f(a), f(b)
        if fa >= 0:
            keep.append(a)
        if fa <= 0:
            off.append(a)
        if fa * fb < 0:
            t = fa / (fa - fb)
            p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            keep.append(p)
            off.append(p)
    return keep, off


def area(poly):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) / 2 if len(poly) > 2 else 0.0


def without(poly, ring):
    """What is left of a convex polygon outside a convex ring, as convex pieces; None when they don't meet."""
    out, rest = [], poly
    turn = 1 if area(ring) > 0 else -1
    for p, q in zip(ring, ring[1:] + ring[:1]):
        rest, off = cut(rest, lambda r: turn * ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])))
        if abs(area(off)) > 1e-4:
            out.append(off)
        if abs(area(rest)) < 1e-4:
            return None
    return out


c, s = math.cos(CHURCH["yaw"]), math.sin(CHURCH["yaw"])
place = lambda u, n: (CHURCH["origin"][0] + c * u - s * n, CHURCH["origin"][1] - s * u - c * n)
boxes = [(u0 - REACH, u1 + REACH, n0 - REACH, n1 + REACH) for u0, u1, n0, n1 in CHURCH["outlines"]]
rings = [[place(u, n) for u, n in ((u0, n0), (u1, n0), (u1, n1), (u0, n1))] for u0, u1, n0, n1 in boxes]
x0, z0, st, nx = GRID["x0"], GRID["z0"], GRID["step"], GRID["nx"]
xs, zs = [p[0] for r in rings for p in r], [p[1] for r in rings for p in r]
cells, tris = [], []
for j in range(int((min(zs) - z0) // st), int((max(zs) - z0) // st) + 1):
    for i in range(int((min(xs) - x0) // st), int((max(xs) - x0) // st) + 1):
        a = (x0 + i * st, z0 + j * st)
        b, e, d = (a[0] + st, a[1]), (a[0] + st, a[1] + st), (a[0], a[1] + st)
        left, met = [[a, e, b], [a, d, e]], False         # as world/terrain.ts draws the square
        for ring in rings:
            after = []
            for poly in left:
                got = without(poly, ring)
                met |= got is not None
                after += [poly] if got is None else got
            left = after
        if not met:
            continue
        cells.append(j * (nx - 1) + i)
        for poly in left:
            if area(poly) > 0:        # turned as the square's own two triangles are
                poly = poly[::-1]
            for m in range(1, len(poly) - 1):
                for r in (poly[0], poly[m], poly[m + 1]):
                    tris += [round(r[0], 3), round(r[1], 3)]

taken = set(json.loads((ROOT / "web/src/data/village.json").read_text(encoding="utf-8"))["groundCuts"]["cells"])
for f in [*sorted((ROOT / "web/src/data").glob("*_shell.json")), ROOT / "web/src/data/sparrenhof_ground.json"]:
    taken |= set((json.loads(f.read_text(encoding="utf-8")).get("groundCuts") or {}).get("cells", []))
assert not taken & set(cells), f"the ground under the church is cut out by something else too: squares {sorted(taken & set(cells))}"
out = {
    "_source": "tools/church_ground.py: the ground cut out from under the church's floors, and the ground for walking there, UNDER m below them",
    "groundCuts": {"cells": cells, "tris": tris},
    "rings": [[[round(q, 3) for q in p] for p in r] for r in rings],
    "under": UNDER,
}
(ROOT / "web/src/data/church_ground.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(f"{len(cells)} squares cut, {len(tris) // 6} triangles left of them, {len(rings)} rings")
