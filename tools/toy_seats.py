"""The places to sit in and behind the café Sparrenhof, for sitting down on them (web/src/toys/perch.ts): its chairs, its
bar stools, the leather bench and the terrace's chairs, into web/src/data/seats.json.

What you walk against there is a table with its chairs as one block, so the game can't find the seats by itself. They come
from the plan the furniture is drawn from (tools/sparrenhof_plan.py). The terrace's tables stand in tools/sparrenhof.py,
which only runs in Blender: their middles are read out of its text.

    python tools/toy_seats.py          after the plan's furniture or the terrace's tables changed

Each seat: where the hips come (x, z), the way you look from it (a camera's yaw), half the length you sit along, the seat
over the floor, and the height of the rail the feet rest on (0: the floor). Standard library only.
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sparrenhof_plan as plan  # noqa: E402

# A seat's top over the floor, how far the hips come behind the thing's middle, its foot rail (tools/sparrenhof_things.py).
KINDS = {
    "chair": (0.485, 0.05, 0),
    "chair_white": (0.47, 0.05, 0),
    "armchair": (0.43, 0.03, 0),
    "bench": (0.45, 0.03, 0),
    "stool": (0.83, 0.05, 0.31),
    "high_chair": (0.795, 0.02, 0.28),
}


def seat(u, d, front, half, h, rail):
    """A seat at (u, d), its front along `front` (u, d)."""
    x, z = plan.P(u, d)
    fx = plan.UVEC[0] * front[0] + plan.DVEC[0] * front[1]
    fz = plan.UVEC[1] * front[0] + plan.DVEC[1] * front[1]
    row = [round(x, 2), round(z, 2), round(math.atan2(-fx, -fz), 3), round(half, 2), h]
    return row + [rail] if rail else row


seats = []
for t in plan.THINGS:
    if t["kind"] not in KINDS:
        continue
    h, behind, rail = KINDS[t["kind"]]
    a = math.radians(t["turn"])
    front = (math.sin(a), -math.cos(a))
    u, d = t["u"], t["d"]
    if "out" in t:                                      # round a table's middle, looking to it (tools/sparrenhof_rooms.py)
        u, d = u + t["out"] * front[0], d + t["out"] * front[1]
        front = (-front[0], -front[1])
    half = max(0.0, t["long"] / 2 - 0.3) if "long" in t else 0.0
    seats.append(seat(u - front[0] * behind, d - front[1] * behind, front, half, h, rail))

text = (ROOT / "tools/sparrenhof.py").read_text(encoding="utf-8")
row = re.search(r"# Its furniture: black tables with chairs.*?enumerate\(\((.*?)\)\):", text, re.S)
tables = [tuple(map(float, m)) for m in re.findall(r"\((-?[\d.]+), (-?[\d.]+)\)", row.group(1) + ")")]
assert len(tables) >= 4, "the terrace's tables aren't where this tool looks for them"
for u, d in tables:
    for s in (-1, 1):
        seats.append(seat(u, d + s * 0.67, (0, -s), 0.0, 0.47, 0))

out = ROOT / "web/src/data/seats.json"
out.write_text(json.dumps({"_source": "tools/toy_seats.py", "seats": seats}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(len(seats), "seats,", len(tables), "tables on the terrace,", out.stat().st_size, "bytes")
