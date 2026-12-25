"""The ground cut out from under the café Sparrenhof's rooms: web/src/data/sparrenhof_ground.json.

The relief under the building runs from 20 cm below its floor (the street's side) to 8 cm above it (the party hall's
back), so grass came up through the boards. As under the church café (tools/keet.py): the relief's squares under the rooms
are cut along the building's outer walls (`groundCuts`, web/src/world/terrain.ts), and for walking the ground there lies
under the floors (`dips`, web/src/world/collision.ts).

    python tools/sparrenhof_ground.py          after tools/sparrenhof_plan.py or the relief (web/shared/terrain.json) changed
    python tools/sparrenhof_ground.py --cafe corner_cafe          the same for another café (tools/<name>_plan.py): <name>_ground.json
"""
import importlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
CAFE = sys.argv[sys.argv.index("--cafe") + 1] if "--cafe" in sys.argv else "sparrenhof"
plan = importlib.import_module(f"{CAFE}_plan")

GRID = json.loads((ROOT / "web/shared/terrain.json").read_text(encoding="utf-8"))
UNDER = 0.45        # m: the ground for walking, below the floor


def clip(poly, f):
    """The part of a polygon (x, z) where f(p) >= 0, f linear."""
    out = []
    for i, a in enumerate(poly):
        b = poly[(i + 1) % len(poly)]
        fa, fb = f(a), f(b)
        if fa >= 0:
            out.append(a)
        if (fa >= 0) != (fb >= 0):
            t = fa / (fa - fb)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def area(poly):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) / 2


def sides(ring):
    """A convex ring's sides, each as a function that is positive inside."""
    if area(ring) < 0:
        ring = ring[::-1]
    return [lambda r, p=p, q=ring[(k + 1) % len(ring)]: (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) for k, p in enumerate(ring)]


def without(poly, ring):
    """What is left of a convex polygon outside a convex ring, as convex pieces; None when they don't meet."""
    out, rest = [], poly
    for side in sides(ring):
        piece = clip(rest, lambda r: -side(r))
        if len(piece) >= 3 and abs(area(piece)) > 1e-4:
            out.append(piece)
        rest = clip(rest, side)
        if len(rest) < 3 or abs(area(rest)) < 1e-4:
            return None
    return out


rings = [[tuple(plan.P(u, d)) for u, d in (plan.rect(*r) if isinstance(r, tuple) else r)] for r in plan.INSIDE]       # a rectangle, or its corners
x0, z0, st, nx = GRID["x0"], GRID["z0"], GRID["step"], GRID["nx"]
xs, zs = [p[0] for r in rings for p in r], [p[1] for r in rings for p in r]
cells, tris = [], []
for j in range(int((min(zs) - z0) // st), int((max(zs) - z0) // st) + 1):
    for i in range(int((min(xs) - x0) // st), int((max(xs) - x0) // st) + 1):
        a = (x0 + i * st, z0 + j * st)
        b, c, d = (a[0] + st, a[1]), (a[0] + st, a[1] + st), (a[0], a[1] + st)
        left, met = [[a, c, b], [a, d, c]], False         # as world/terrain.ts draws the square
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
for f in sorted((ROOT / "web/src/data").glob("*_shell.json")):
    taken |= set((json.loads(f.read_text(encoding="utf-8")).get("groundCuts") or {}).get("cells", []))
assert not taken & set(cells), f"the ground under the café is cut out by something else too: squares {sorted(taken & set(cells))}"
out = {
    "_source": f"tools/sparrenhof_ground.py{'' if CAFE == 'sparrenhof' else ' --cafe ' + CAFE}: the ground cut out from under the café's rooms, and the ground for walking there, UNDER m below its floor",
    "groundCuts": {"cells": cells, "tris": tris},
    "rings": [[[round(c, 3) for c in p] for p in r] for r in rings],
    "under": UNDER,
}
(ROOT / f"web/src/data/{CAFE}_ground.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(f"{len(cells)} squares cut, {len(tris) // 6} triangles left of them, {len(rings)} rings")
