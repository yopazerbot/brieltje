"""Who is in the cafés: the chairs taken and who stands behind the bar, all the time (web/shared/villagers.mjs, `cafe`).

tools/villager_paths.py puts them into web/src/data/villagers.json with everyone else. Run on its own this only puts the
cafés' people in again, in a second:

    tools/.venv/Scripts/python tools/cafe_people.py

A seat: x, z, the way its sitter looks (radians, 0 towards +z), the seat's height over the floor (m), the café's number.
Someone standing: x, z, the way they look, the café's number, and 1 for a cook (in white). A child at table with its
parents: as a seat, in a list of its own (they come last of all the villagers, so that nobody else's number changed). Café 1 is the one at the church
(web/src/data/keet_shell.json, its fittings from tools/keet_fittings.py), café 2 the Sparrenhof (tools/sparrenhof_plan.py),
café 3 the one on the corner by the church (tools/corner_cafe_plan.py).
"""
import json
import math
from pathlib import Path

import corner_cafe_plan
import sparrenhof_plan

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "src" / "data" / "villagers.json"
KEET = json.loads((ROOT / "web/src/data/keet_shell.json").read_text(encoding="utf-8"))["frame"]
KEET_CHAIR = 0.46  # m: the café chair's seat (tools/keet_fittings.py chair)


def keet_at(u, v):
    """The café at the church: u along its front to the east, v into it."""
    c, s = math.cos(KEET["a"]), math.sin(KEET["a"])
    return KEET["o"][0] + u * c + v * s, KEET["o"][1] - u * s + v * c


def looking(at, u, v, du, dv):
    """Where (u, v) lies in the village and which way someone there looks along (du, dv)."""
    x0, z0 = at(u, v)
    x1, z1 = at(u + du, v + dv)
    return [round(x0, 2), round(z0, 2), round(math.atan2(x1 - x0, z1 - z0), 3)]


def cafe_people():
    seats, stands, kids = [], [], []
    # Two chairs taken, one at the round table and one at the first wall table, and someone behind the bar facing the room.
    for u, v, du, dv in ((3.95, 16.77, 0, -1), (4.83, 10.54, 0, 1)):
        seats.append([*looking(keet_at, u, v, du, dv), KEET_CHAIR, 1])
    stands.append([*looking(keet_at, 1.5, 9.3, 1, 0), 1, 0])
    # The Sparrenhof and the corner café: chairs as their plan files set them (turned `turn` degrees, a chair's front to -d at 0).
    way = lambda turn: (math.sin(math.radians(turn)), -math.cos(math.radians(turn)))
    for number, plan in ((2, sparrenhof_plan), (3, corner_cafe_plan)):
        for u, d, turn, height in plan.GUESTS:
            seats.append([*looking(plan.P, u, d, *way(turn)), height, number])
        for u, d, turn, cook in plan.STAFF:
            stands.append([*looking(plan.P, u, d, *way(turn)), number, cook])
        for u, d, turn, height in getattr(plan, "KIDS", ()):
            kids.append([*looking(plan.P, u, d, *way(turn)), height, number])
    return seats, stands, kids


if __name__ == "__main__":
    data = json.loads(OUT.read_text(encoding="utf-8"))
    seats, stands, kids = cafe_people()
    data["seats"] = [s for s in data["seats"] if len(s) < 5] + seats
    data["stands"] = stands
    data["kids"] = kids
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{OUT.relative_to(ROOT)}: {len(seats)} seats taken in the cafés, {len(stands)} behind their bars, {len(kids)} children; {len(data['seats'])} seats in all")
