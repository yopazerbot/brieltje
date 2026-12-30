"""The places to sit in and behind the café Sparrenhof, for sitting down on them (web/src/toys/perch.ts): its chairs, its
bar stools, the leather bench and the terrace's chairs, the church's chairs, and in the hall behind the school the free places at
its LAN party, the stools at its bar and the chairs for who comes to look, into web/src/data/seats.json. And the places to play in the two
cafés, for the page and the server (web/shared/toy_places.json): the dart boards, the pool table, the table football, the
stage's drums and keyboard, the switch for the party beside it. And who of the café comes to dance then, and the way they
go (web/shared/party_guests.json).

What you walk against there is a table with its chairs as one block, so the game can't find the seats by itself. They come
from the plan the furniture is drawn from (tools/sparrenhof_plan.py). The terrace's tables stand in tools/sparrenhof.py,
which only runs in Blender: their middles are read out of its text.

    python tools/toy_seats.py          after a plan's furniture (the café's, the church's) or the terrace's tables changed

Each seat: where the hips come (x, z), the way you look from it (a camera's yaw), half the length you sit along, the seat
over the floor, the height of the rail the feet rest on (0: the floor), and at a table: none (no floor of its own), its
top over the floor and how far its edge is ahead of the hips. Standard library only.
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import church_plan as church  # noqa: E402
import lan_hall_plan as lan  # noqa: E402
from cafe_people import looking  # noqa: E402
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

# The tables' tops: half as wide along their own u and d (one number: a round one), and how high (tools/sparrenhof_things.py).
TOPS = {
    "table_small": (0.328, None, 0.743),
    "table_square": (0.33, 0.33, 0.75),
    "table_long": (0.9, 0.4, 0.75),
    "table_dining": (0.6, 0.4, 0.75),
    "high_table": (0.35, None, 1.085),
    "high_table_long": (0.75, 0.33, 1.08),
    "table_round": (0.75, None, 0.75),
}
tops = [(t["u"], t["d"], *TOPS[t["kind"]]) for t in plan.THINGS if t["kind"] in TOPS]
c = plan.COUNTER
tops.append(((c["u0"] + c["u1"]) / 2, (c["d0"] + c["d1"]) / 2, (c["u1"] - c["u0"]) / 2, (c["d1"] - c["d0"]) / 2, plan.BAR_TOP))


def desk(u, d, front, h, tops):
    """The table before the hips at (u, d): its top, and how far its edge is; none within reach of the forearms: nothing."""
    for o in range(10, 56):
        a, b = u + front[0] * o / 100, d + front[1] * o / 100
        for tu, td, hu, hd, top in tops:
            on = math.hypot(a - tu, b - td) < hu if hd is None else abs(a - tu) < hu and abs(b - td) < hd
            if on and 0.14 < top - h < 0.42:
                return [None, top, o / 100]
    return []


def seat(u, d, front, half, h, rail, tops=tops):
    """A seat at (u, d), its front along `front` (u, d)."""
    x, z = plan.P(u, d)
    fx = plan.UVEC[0] * front[0] + plan.DVEC[0] * front[1]
    fz = plan.UVEC[1] * front[0] + plan.DVEC[1] * front[1]
    row = [round(x, 2), round(z, 2), round(math.atan2(-fx, -fz), 3), round(half, 2), h]
    at = desk(u, d, front, h, tops) if not half else []     # on a bench one sits between the tables too
    return row + [rail or 0] + at if at else row + [rail] if rail else row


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
        seats.append(seat(u, d + s * 0.67, (0, -s), 0.0, 0.47, 0, [(u, d, 0.4, 0.4, 0.76)]))

# The hall behind the school (tools/lan_hall_plan.py): the chairs at the free places of its LAN party, their computers before them, the
# two free stools at its bar, the chairs behind the last row and at the tables for a drink. Not those somebody sits on, nor where no
# machine stands yet.
for p in lan.PLACES:
    if p["who"] or p["kind"] == "none":
        continue
    (ku, kd), edge = [sum(c) / 2 for c in list(zip(*p["keys"]))[:2]], p["d"] - lan.TABLE["deep"] / 2
    u, d = ku, p["d"] - lan.CHAIR - 0.05                               # drawn up to the table as you sit down, right before the keys
    x, z = lan.P(u, d)
    yaw = round(math.atan2(-lan.DVEC[0], -lan.DVEC[1]), 3)
    seats.append([round(x, 2), round(z, 2), yaw, 0.0, 0.467, 0, None, lan.TABLE["h"], round(edge - d, 2), round(kd - edge, 2)])       # their hands on its keys and mouse
for i, d in enumerate(lan.STOOLS):
    if i not in lan.AT_BAR:
        x, z = lan.P(lan.STOOL_U + 0.03, d)
        seats.append([round(x, 2), round(z, 2), round(math.atan2(lan.UVEC[0], lan.UVEC[1]), 3), 0.0, 0.8, 0.26])
drinks = [(u, d, lan.TABLE["long"] / 2, lan.TABLE["deep"] / 2, lan.TABLE["h"]) for u, d in lan.VISIT]
for u, d, front in lan.SEATS:
    x, z = lan.P(u - front[0] * 0.05, d - front[1] * 0.05)
    way = [lan.UVEC[i] * front[0] + lan.DVEC[i] * front[1] for i in (0, 1)]
    at = desk(u - front[0] * 0.05, d - front[1] * 0.05, front, 0.467, drinks)
    seats.append([round(x, 2), round(z, 2), round(math.atan2(-way[0], -way[1]), 3), 0.0, 0.467, 0, *at])

# The church's chairs, in rows one walks between: from before them only, not over the back of the one before. With their
# floor's height in the game, as the roof walk lies right over them.
CHURCH_FLOOR = 6.2
soft = {(t["u"], t["n"]) for t in church.THINGS if t["kind"] == "cushion"}
chairs = [t for t in church.THINGS if t["kind"] == "chair" and t["y"] == church.FL]
for t in chairs:
    a = math.radians(t["turn"])
    front = (math.sin(a), -math.cos(a))
    u, n = t["u"] - front[0] * 0.05, t["n"] - front[1] * 0.05
    x, z = (o + church.UVEC[i] * u + church.NVEC[i] * n for i, o in enumerate(church.ORIGIN))
    fx, fz = (church.UVEC[i] * front[0] + church.NVEC[i] * front[1] for i in (0, 1))
    seats.append([round(x, 2), round(z, 2), round(math.atan2(-fx, -fz), 2), 0.01, 0.5 if (t["u"], t["n"]) in soft else 0.466, 0, CHURCH_FLOOR])

out = ROOT / "web/src/data/seats.json"
out.write_text(json.dumps({"_source": "tools/toy_seats.py", "seats": seats}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(len(seats), "seats,", len(chairs), "of them in the church,", len(tables), "tables on the terrace,", out.stat().st_size, "bytes")

# The places to play, for the page and the server. A dart board: the bull's middle on its face, the way someone looks who
# looks at it (a camera's yaw), the floor before it, and the slate beside it: m to the right of the bull, up, out from the
# face, how wide and high to write on, and whether the game hangs it there itself (1; else one hangs there already). Its
# lamp, if it has one: m above the bull and out from the face.
SPARRENHOF_FLOOR = -6.555                               # in the game (web/shared/sparrenhof.mjs cafe.floor)
BULL = 1.73
shell = json.loads((ROOT / "web/src/data/keet_shell.json").read_text(encoding="utf-8"))["frame"]


def board(name, x, z, fx, fz, floor, slate, lamp=None):
    return dict(id=name, x=round(float(x), 4), y=round(floor + BULL, 4), z=round(float(z), 4), yaw=round(math.atan2(fx, fz), 4), floor=floor, slate=slate, lamp=lamp)


boards = []
for t in plan.THINGS:
    if t["kind"] == "dartboard":
        a = math.radians(t["turn"])
        front = (math.sin(a), -math.cos(a))
        x, z = plan.P(t["u"] + front[0] * 0.0622, t["d"] + front[1] * 0.0622)   # its face off the wall (tools/sparrenhof_things.py)
        boards.append(board("sparrenhof", x, z, plan.UVEC[0] * front[0] + plan.DVEC[0] * front[1], plan.UVEC[1] * front[0] + plan.DVEC[1] * front[1],
                            SPARRENHOF_FLOOR, [0.7, 0.0, -0.04, 0.34, 0.42, 1], [0.53, 0.26]))
# The café by the church's, on its west wall (tools/keet_fittings.py): u along its front, v into it.
c, k = math.cos(shell["a"]), math.sin(shell["a"])
keet = lambda u, v: (shell["o"][0] + u * c + v * k, shell["o"][1] - u * k + v * c)
boards.append(board("keet", *keet(0.374, 6.3), c, -k, shell["floor"], [0.55, 0.0, -0.032, 0.32, 0.4, 0], [0.45, 0.276]))

# Its pool table (tools/keet_fittings.py): the bed's middle, the way its length lies (a turn round up), the floor, the cloth over it.
x, z = keet(2.5, 4.4)
pools = [dict(id="keet-pool", x=round(float(x), 4), z=round(float(z), 4), yaw=round(float(shell["a"]), 6), floor=shell["floor"], cloth=0.745)]

# The tables for table football (tools/sparrenhof_things.py): the middle, how they are turned (a turn round up; at 0 the red
# goal at -x, red's side at +z), the floor. The thing's front is one of its long sides: blue's, so red's looks the other way.
kickers = []
for t in plan.THINGS:
    if t["kind"] == "football_table":
        a = math.radians(t["turn"])
        front = [plan.UVEC[i] * math.sin(a) - plan.DVEC[i] * math.cos(a) for i in (0, 1)]
        x, z = plan.P(t["u"], t["d"])
        kickers.append(dict(id="sparrenhof-kicker", x=round(float(x), 4), z=round(float(z), 4), yaw=round(math.atan2(-front[0], -front[1]), 4), floor=SPARRENHOF_FLOOR))

# What is on its stage to play on (tools/sparrenhof_things.py): the thing's middle, the way its player looks (a camera's yaw:
# out into the hall), the floor they sit or stand on.
stage = {}
for t in plan.THINGS:
    if t["kind"] in ("drums", "keyboard"):
        a = math.radians(t["turn"])
        front = [plan.UVEC[i] * math.sin(a) - plan.DVEC[i] * math.cos(a) for i in (0, 1)]
        x, z = plan.P(t["u"], t["d"])
        stage[t["kind"]] = [dict(id="sparrenhof-" + t["kind"], x=round(float(x), 4), z=round(float(z), 4), yaw=round(math.atan2(-front[0], -front[1]), 4), floor=round(SPARRENHOF_FLOOR + t["y"], 4))]

# The switch for the party (web/src/toys/partyLook.ts hangs it there), on the hall's wall between the door behind the stage
# and the wall lamp: its middle on the wall, the way someone looks who stands before it (a camera's yaw), the floor there.
SWITCH = (1.42, 15.68, 1.27)                            # u, the wall's d, m over the floor
x, z = plan.P(*SWITCH[:2])
switches = [dict(id="sparrenhof-party", x=round(float(x), 4), y=round(SPARRENHOF_FLOOR + SWITCH[2], 4), z=round(float(z), 4), yaw=round(math.atan2(plan.DVEC[0], plan.DVEC[1]), 4), floor=SPARRENHOF_FLOOR)]

out = ROOT / "web/shared/toy_places.json"
out.write_text(json.dumps({"_source": "tools/toy_seats.py", "boards": boards, "pools": pools, "kickers": kickers, **stage, "switches": switches}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(len(boards), "dart boards,", len(pools), "pool table,", len(kickers), "table for table football, on the stage:", *stage, "and", len(switches), "switch")

# A party's guests (web/shared/partyGuests.mjs): the dance floor (its corners, its middle, how far it reaches from there, the
# round tables on it),
# and who comes to dance: their seat as web/src/data/villagers.json has it (tools/cafe_people.py), where they get up to, the
# way they go, their place and the middle of the ring they stand in.
at = lambda p: [round(float(c), 3) for c in plan.P(*p)]
seats = [(*s, 0) for s in plan.GUESTS] + [(*s, 1) for s in plan.KIDS]
guests = []
for g in plan.DANCERS:
    u, d, turn, height, child = seats[g["seat"]]
    seat = looking(plan.P, u, d, math.sin(math.radians(turn)), -math.cos(math.radians(turn)))
    guests.append(dict(seat=[*seat, height], child=child, start=g["start"], pace=g["pace"], side=at(g["side"]), way=[at(p) for p in g["way"]], at=at(g["at"]), ring=at(plan.RINGS[g["ring"]])))
corners = [at(p) for p in plan.FLOOR]
mid = [round(sum(c[i] for c in corners) / 4, 3) for i in (0, 1)]
floor = dict(id="sparrenhof-floor", x=mid[0], z=mid[1], r=round(max(math.dist(mid, c) for c in corners), 2), floor=SPARRENHOF_FLOOR, corners=corners, tables=[at((t["u"], t["d"])) for t in plan.THINGS if t["kind"] == "table_round"])
out = ROOT / "web/shared/party_guests.json"
out.write_text(json.dumps({"_source": "tools/toy_seats.py", "floor": floor, "guests": guests}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(len(guests), "who come to dance")
