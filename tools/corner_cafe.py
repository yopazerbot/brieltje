"""The café on the corner by the church, for walking into: web/shared/corner_cafe.json, read by the page and the server alike
(shared/cornerCafe.mjs), in the shape of sparrenhof.json.

    python tools/corner_cafe.py          after tools/corner_cafe_plan.py changed (then tools/sparrenhof_ground.py --cafe corner_cafe)

Its blocks (heights over the ground at its origin) stand in for the open data's one block of this house: its walls round
their openings, the floors with their rooms' names, what lies over the ceilings, the furniture. Its outside is drawn by the
town model (tools/town/town.py), its inside by tools/corner_cafe_rooms.py; all from the same plan.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import corner_cafe_plan as plan  # noqa: E402

FL, P = plan.FL, plan.P
STEP_M = {"cement": "floor_tile", "check": "floor_tile", "quarry": "floor_tile", "pine": "floor_wood"}      # underfoot
blocks = []


def ring_of(ring):
    return [[round(c, 3) for c in P(u, d)] for u, d in ring]


def block(ring, y0, y1, m="nb_white", n=None):
    blocks.append({"m": m, "p": [ring_of(ring)], "y0": round(y0, 3), "y1": round(y1, 3), **({"n": n} if n else {})})


for r in plan.ROOMS:                # the floors, each with its room's name (indoors there); their edges run under the walls
    block(plan.rect(*r["r"]), plan.BASE, FL, STEP_M[r["floor"]], r["n"])
block(plan.WEDGE, plan.BASE, FL, STEP_M["cement"], "Taproom")
for w in plan.WALLS:
    for u0, u1, d0, d1, y0, y1 in w.pieces():
        block(plan.rect(u0, u1, d0, d1), y0, y1)
for ring, y0, y1, m in plan.rings():
    block(ring, y0, y1, m or "nb_white")
for ring, y0, y1 in plan.solids():
    block(ring, y0, y1, "oak")
for r, h, m in plan.YARD_THINGS:
    block(plan.rect(*r), plan.BASE, plan.YARD + h, m)


def out_side(a, b, out):
    """Which side of a leaf from a to b (game x, z) is outside: 1 when its normal (-dz, dx) looks along `out` (du, dd)."""
    n = (-(b[1] - a[1]), b[0] - a[0])
    o = [plan.UVEC[i] * out[0] + plan.DVEC[i] * out[1] for i in (0, 1)]
    return 1 if n[0] * o[0] + n[1] * o[1] > 0 else -1


def door_out(d):
    """A door of the plan as the game's doors take it (web/src/world/doors.ts), in the game's x and z."""
    panels = []
    for l in d["leaves"]:
        a, b = [[round(c, 3) for c in P(*l[k])] for k in ("a", "b")]
        p = {"a": a, "b": b, "offset": 0, "thickness": l["thick"], "glass": l["glass"], "color": l["color"], "handle": l["handle"],
             "swing": round(-l["wide"] * l["swing"], 2)}             # (u, d) is the mirror image of (x, z): the other way round
        if l["glass"]:
            p["frame"] = 0.09
        if d["wall"] in plan.OUT:
            p["outside"] = out_side(a, b, plan.OUT[d["wall"]])
            p["colorOut"] = l["color_out"]
        panels.append(p)
    return {"id": d["id"], "name": d["name"], "y0": round(d["y"][0], 3), "y1": round(d["y"][1], 3), "panels": panels, **({"open": True} if d.get("open") else {})}


corners = [P(u, d) for u in (-2.0, 15.0) for d in (-2.0, 10.5)]        # past the porch's step and the yard's
CAFE = {
    "_source": "tools/corner_cafe.py: the corner café's blocks for walking into, its rooms, doors and panes",
    "origin": list(plan.ORIGIN),
    "outlines": [ring_of(plan.rect(0, plan.L, 0, plan.W))],          # the open data's standing block in it makes way
    "clear": [ring_of(plan.rect(0, plan.L, 0, plan.W))],
    "yard": [ring_of(plan.rect(u0 + 0.2, u1 - 0.2, d0 + 0.2, d1 - 0.2)) for (u0, u1, d0, d1), *_ in plan.YARD_THINGS],  # for tools/match_walls.py: no part of the neighbours' walls
    "area": [round(f(c[i] for c in corners), 2) for f in (min, max) for i in (0, 1)],
    "stairs": [], "roofs": [],
    "floor": FL,
    "inside": [ring_of(r) for r in plan.INSIDE],
    "doors": [door_out(d) for d in plan.DOORS],
    "panes": [{"p": [ring_of(plan.rect(*p[:4]))], "y0": p[4], "y1": p[5]} for p in plan.PANES],
    "blocks": blocks,
}
path = ROOT / "web/shared/corner_cafe.json"
path.write_text(json.dumps(CAFE, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(f"{path.name}: {len(blocks)} blocks, {len(CAFE['doors'])} doors, {len(CAFE['panes'])} panes, area {CAFE['area']}, {path.stat().st_size / 1e3:.0f} kB; floor {FL} over the ground at {plan.ORIGIN}")
assert all(math.isfinite(v) for b in blocks for r in b["p"] for q in r for v in q)
