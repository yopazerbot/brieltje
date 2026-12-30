"""The hall "Veerleheem" behind the school, for walking into: web/shared/lan_hall.json, read by the page and the server alike
(shared/lanHall.mjs), in the shape of corner_cafe.json; and every place at its tables, web/src/data/lan_hall_places.json, for the
page: the screens' corners, where hands go, who sits where (world/lanScreens.ts, world/lanCrowd.ts). And data/lan_hall.json: where its
lights hang at Christmas, for tools/christmas_lights.mjs.

    python tools/lan_hall.py          after tools/lan_hall_plan.py changed (then tools/sparrenhof_ground.py --cafe lan_hall)

Its blocks (heights over the ground at its origin) stand in for the open data's two blocks of the building: the hall's walls round
their openings, its floors with their rooms' names, the furniture, and what is shut (the toilets, the end behind the stage) as closed
blocks. What stands out of doors is with them, solid at any time (shared/lanHall.mjs): its steps, tubs, tables and bicycle hoops on the
court, and what the school's long block across that court has the open data no block for (tools/school_block.py: its roof's edge,
the piers under it, its chimney, the posts in the lane that leads here). Standard library only.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import lan_hall_plan as plan  # noqa: E402
import school_block as school  # noqa: E402

FL, P = plan.FL, plan.P
STEP_M = {"stage": "floor_wood"}                                # underfoot; the rest is tiled
blocks = []


def relief():
    """The ground's height at (x, z), two flat triangles in each square of its grid (shared/terrain.mjs)."""
    g = json.loads((ROOT / "web/shared/terrain.json").read_text(encoding="utf-8"))
    digit = {c: i for i, c in enumerate("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}
    text, nx, h, k = g["d"], g["nx"], [], 0
    for i in range(nx * g["nz"]):
        if text[k] == "~":
            r = (digit[text[k + 1]] << 12 | digit[text[k + 2]] << 6 | digit[text[k + 3]]) - (1 << 17)
            k += 4
        else:
            r = digit[text[k]] - 32
            k += 1
        left, up = i % nx > 0, i >= nx
        h.append(r + (h[i - 1] + h[i - nx] - h[i - nx - 1] if left and up else h[i - 1] if left else h[i - nx] if up else 0))

    def at(x, z):
        fx, fz = (x - g["x0"]) / g["step"], (z - g["z0"]) / g["step"]
        i, j = int(fx), int(fz)
        u, v, n = fx - i, fz - j, int(fz) * nx + int(fx)
        a, b, c, d = h[n], h[n + nx + 1], h[n + 1], h[n + nx]
        return (a + u * (c - a) + v * (b - c) if u >= v else a + v * (d - a) + u * (b - d)) / 100
    return at


height = relief()
HERE = height(*plan.ORIGIN)


def ring_of(ring, at=P):
    return [[round(c, 3) for c in at(u, d)] for u, d in ring]


def block(ring, y0, y1, m="nb_white", n=None, at=P):
    blocks.append({"m": m, "p": [ring_of(ring, at)], "y0": round(y0, 3), "y1": round(y1, 3), **({"n": n} if n else {})})


for r in plan.ROOMS:                # the floors, each with its room's name (indoors there); their edges run under the walls
    block(plan.rect(*r["r"]), plan.BASE, FL, STEP_M.get(r["floor"], "floor_tile"), r["n"])
for w in plan.WALLS:
    for u0, u1, d0, d1, y0, y1 in w.pieces():
        block(plan.rect(u0, u1, d0, d1), y0, y1)
for ring, y0, y1, m in plan.rings():
    block(ring, y0, y1, m or "nb_white")
for ring, y0, y1, m in plan.solids():
    block(ring, y0, y1, m)
for ring, y0, y1, m in plan.yard(lambda u, d: height(*P(u, d)) - HERE):
    block(ring, y0, y1, m)
_up = height(*school.ORIGIN) - HERE                             # the school's heights are over the ground at its own origin
for ring, y0, y1, m in school.rings():
    block(ring, y0 + _up, y1 + _up, m or "nb_white", at=school.P)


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


corners = [P(u, d) for u in (-1.4, plan.W + 0.6) for d in (-0.6, plan.END + 0.6)]
HALL = {
    "_source": "tools/lan_hall.py: the hall behind the school: its blocks for walking into, its rooms, doors and panes (the inside is the game's own design)",
    "origin": list(plan.ORIGIN),
    "outlines": [ring_of(plan.OUTLINE)],                              # the open data's standing blocks in it make way
    "clear": [ring_of(plan.OUTLINE)],
    "area": [round(f(c[i] for c in corners), 2) for f in (min, max) for i in (0, 1)],
    "stairs": [], "roofs": [],
    "floor": FL,
    "eaves": plan.WING_EAVES,                                          # so high all its outer walls go at least
    "inside": [ring_of(plan.rect(*r)) for r in plan.INSIDE],
    "doors": [door_out(d) for d in plan.DOORS],
    "panes": [{"p": [ring_of(plan.rect(*p[:4]))], "y0": p[4], "y1": p[5]} for p in plan.PANES],
    "blocks": blocks,
}


def spot(u, y, d):
    """A point of the plan (y over the floor) from the origin's ground, in the game's axes."""
    x, z = P(u, d)
    return [round(x - plan.ORIGIN[0], 4), round(y + FL, 4), round(z - plan.ORIGIN[1], 4)]


def way(u, d):
    return [round(plan.UVEC[i] * u + plan.DVEC[i] * d, 5) for i in (0, 1)]


def flat(at, out, w, h):
    """A flat picture's four corners: lower left, lower right, upper right, upper left, as seen from before it."""
    u, y, d = at
    r = (-out[1], out[0])                                             # to the right of who looks at it (the plan is seen in a mirror)
    return [spot(u + i * r[0] * w / 2, y + j * h / 2, d + i * r[1] * w / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def before(c, off=0.005):
    """A screen's corners, so far before its panel towards who sits there: the panel's own glass is 2 mm out."""
    (au, ay, ad), (bu, by, bd), (cu, cy, cd) = c[0], c[1], c[3]
    p, q = (bu - au, by - ay, bd - ad), (cu - au, cy - ay, cd - ad)
    n = (p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0])
    k = math.copysign(off / math.hypot(*n), -n[2])                     # towards the street's side: they sit with their backs to it
    return [tuple(v + k * m for v, m in zip(e, n)) for e in c]


def seat(p):
    return [round(p["u"] + p["chair"][0], 3), round(p["d"] - plan.CHAIR - p["chair"][1], 3)]


PLACES = {
    "_source": "tools/lan_hall.py: the places at the hall's tables, from the ground at its origin (x, y, z); hands: left and right on the keys, the mouse",
    "origin": list(plan.ORIGIN),
    "into": way(0, 1), "right": way(1, 0),                            # the way everyone looks, and their right hand
    "places": [{"k": p["kind"], "who": p["who"], "pic": p["pic"], "head": p["head"], "seat": spot(seat(p)[0], 0, seat(p)[1]),
                **({"screen": [spot(*c) for c in before(plan.corners(p))], "keys": [spot(k[0], k[2], k[1]) for k in p["keys"]], "mouse": spot(p["mouse"][0], p["mouse"][2], p["mouse"][1])} if p["kind"] != "none" else {})}
               for p in plan.PLACES],
    "flats": {k: flat(*f) for k, f in plan.FLATS.items()},
    "lights": [spot(plan.RACK_LIGHTS["u"], y, plan.RACK_LIGHTS["d0"] + i * plan.RACK_LIGHTS["step"]) for y in plan.RACK_LIGHTS["y"] for i in range(plan.RACK_LIGHTS["n"])],
    "bar": [spot(plan.STOOL_U, 0, plan.STOOLS[i]) for i in plan.AT_BAR], "keep": spot(plan.BARKEEP[0], 0, plan.BARKEEP[1]),
    "round": [spot(u, 0, d) for u, d in plan.ROUND],
}
GAME = json.loads((ROOT / "web/src/data/house_shell.json").read_text(encoding="utf-8"))["ground"] + HERE
LIGHTS = {                                                             # what tools/christmas_lights.mjs asks of a house with a model of its own
    "_source": "tools/lan_hall.py: where the hall behind the school stands and where its lights hang at Christmas",
    "frame": {"A": list(plan.CORNER), "T": way(1, 0), "N": way(0, 1)}, "floor": {"game": round(GAME, 3)},
    "blocks": {"wing": [[0, 0], [plan.WING, plan.WING_END]], "long": [[plan.LONG, plan.NOOK], [plan.W, plan.END]]},
    "christmas": [[[round(v, 3) for v in q] for q in line] for line in plan.FESTIVE],
}
for name, data in (("web/shared/lan_hall.json", HALL), ("web/src/data/lan_hall_places.json", PLACES), ("data/lan_hall.json", LIGHTS)):
    path = ROOT / name
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"{path.name}: {path.stat().st_size / 1e3:.0f} kB")
print(f"{len(blocks)} blocks, {len(HALL['doors'])} doors, {len(HALL['panes'])} panes, {len(PLACES['places'])} places, area {HALL['area']}; room to move {plan.free_ways()}")
assert all(math.isfinite(v) for b in blocks for r in b["p"] for q in r for v in q)
