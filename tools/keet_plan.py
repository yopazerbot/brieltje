"""The inside of the café at the church (code id `keet`) as tools/keet_rooms.py draws it: its rooms, walls, doors and
windows, taken from tools/keet.py, which writes what one walks into. Nothing here is a number of its own: a door or a wall
that moves there moves here too.

Axes, as in tools/sparrenhof_plan.py and tools/corner_cafe_plan.py: u along the front, d into the house, heights in metres,
here over the café's own floor (`FL` 0). Those tools have u to the right as seen from the street; tools/keet.py has it
the other way round, from the west corner to the east. So u here is its WIDTH less its u, and d its v: `at` turns a place
of its into one here. A door that swings the one way there swings the other way here.

Standard library only.
"""
import keet
from corner_cafe_plan import Wall

spots = keet.SPOTS                                         # where the furniture stands (tools/keet_fittings.py)
WIDTH, DEPTH, CEIL = keet.WIDTH, keet.DEPTH, keet.CEIL
CORNER = keet.world(WIDTH, 0)
UVEC = (-keet.U[0], -keet.U[1])
DVEC = keet.V
ORIGIN = tuple(keet.HOUSE["floor_at"])                     # the house's own in tools/town/houses.json
FL = 0.0                                                   # heights are over the floor (web/src/world/keetRooms.ts puts them there)
BASE = keet.BELOW


def at(u, v):
    """A place of tools/keet.py's, here."""
    return WIDTH - u, v


def P(u, d):
    """The game point (x, z) at u along the front and d into the house."""
    return (CORNER[0] + UVEC[0] * u + DVEC[0] * d, CORNER[1] + UVEC[1] * u + DVEC[1] * d)


def _room(n, floor, name, u1=None):
    a, v0, b, v1 = keet.ROOMS[name]
    b = u1 or b
    return dict(n=n, floor=floor, r=(round(WIDTH - b, 4), round(WIDTH - a, 4), v0, v1), ceil=CEIL)


# `n`: how it is finished (tools/keet_rooms.py LOOK). Behind the bar the floor runs on under the counter.
ROOMS = [
    _room("Front room", "octagon", "front room"), _room("Bar room", "boards", "bar room"), _room("Bar room", "quarry", "behind the bar", keet.COUNTER[2]),
    _room("Back hall", "tiles", "back hall"), _room("Toilet", "tiles", "toilets"), _room("Toilet", "tiles", "toilet 1"), _room("Toilet", "tiles", "toilet 2"),
]


def _holes(fixed, w0, w1, items, foot=None):
    """The openings of tools/keet.py in a wall across `fixed`, along this plan's axis. `foot`: doors from there up."""
    out = []
    for a, b, y0, y1 in keet.holes_in(fixed, w0, w1, items):
        door = y0 < 0.3 if foot is None else False
        a, b = (a, b) if fixed == "u" else (WIDTH - b, WIDTH - a)
        out.append((round(a, 4), round(b, 4), 0.0 if door else y0, y1))
    return out


def _wall(name, fixed, w0, w1, a0, a1, y1=CEIL, outer=False):
    items = [*keet.DOORS, *keet.WINDOWS, keet.FANLIGHT] if outer else keet.DOORS
    items = [o for o in items if o.get("id") != "keet-gate"]
    box = (w0, w1, a0, a1)
    if fixed == "u":
        box = (WIDTH - w1, WIDTH - w0, a0, a1)
    else:
        box = (WIDTH - a1, WIDTH - a0, w0, w1)
    return Wall(name, tuple(round(c, 4) for c in box), y1, _holes(fixed, w0, w1, items), outer=outer)


T, UI, VI = keet.WALL, keet.UI, keet.VI
WALLS = [
    _wall("front", "v", 0.0, T, 0.0, WIDTH, outer=True), _wall("back", "v", VI, DEPTH, 0.0, WIDTH, outer=True),
    _wall("lane", "u", UI, WIDTH, 0.0, DEPTH, outer=True), _wall("yard", "u", 0.0, T, 0.0, DEPTH, outer=True),
    *[_wall(n, *p) for n, p in zip(("middle", "partition", "bar_end", "hall_end", "stalls", "between"), keet.PARTITIONS)],
]
BY_NAME = {w.name: w for w in WALLS}
OUT = {"front": (0, -1), "yard": (1, 0)}                  # which way out is, by the wall of an outer door: (u, d)
IN_WALL = {"keet-front": "front", "keet-mid": "middle", "keet-gate": "", "keet-corridor": "partition", "keet-back": "yard", "keet-toilets": "partition", "keet-toilet1": "stalls", "keet-toilet2": "stalls"}


def _door(d):
    a, b = (d["s1"], d["s0"]) if d["hinge"] == "s1" else (d["s0"], d["s1"])
    ends = [at(d["at"], s) if d["fixed"] == "u" else at(s, d["at"]) for s in (a, b)]
    leaf = dict(a=ends[0], b=ends[1], swing=-1 if d["swing"] > 0 else 1, wide=abs(d["swing"]), glass=False, color=d["color"], color_out=d["color"], handle=d.get("handle", True), thick=d.get("thickness", 0.05))
    return dict(id=d["id"], name=d["name"], y=(d["y0"], d["y1"]), wall=IN_WALL[d["id"]], open=bool(d.get("open")), both=bool(d.get("both")), leaves=[leaf])


DOORS = [_door(d) for d in keet.DOORS]
FAN = next(h for h in BY_NAME["front"].holes if h[2] > 1.9)            # the fanlight over the front door: fixed glass
SILL, STEP = keet.SILL, 0.28                                           # the back door's sill, one step down inside

if __name__ == "__main__":
    print(f"corner {CORNER}, u {UVEC}, d {DVEC}")
    for r in ROOMS:
        print(r)
    for w in WALLS:
        print(w.name, w.box, w.holes)
    for d in DOORS:
        print(d["id"], d["y"], d["wall"], d["leaves"][0]["a"], "->", d["leaves"][0]["b"], "swing", d["leaves"][0]["swing"])
