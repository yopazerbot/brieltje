"""The hall "Veerleheem" put together: floors, walls, ceilings, windows, doors, the lamps and every piece in its place. Numbers only
(numpy, no Blender).

What one walks into, the doors, the panes and all the sizes are the one table in tools/lan_hall_plan.py (our own design: nothing of
the real inside is published). The furniture is tools/lan_hall_things.py. What comes out is as the café on the corner's
(tools/corner_cafe_rooms.py, whose `Rooms` this goes on from), so the same tools light and pack it: `--cafe lan_hall` for
tools/sparrenhof_inside.py and tools/sparrenhof_pack.py. web/src/world/lanHall.ts shows it.

It has five rooms, as many openings the sun comes in by as the café on the corner, and all its kinds of surfaces: so the page needs
no shader program for it that it doesn't have for that café (`in_shade`, `PAD` below; tools/sparrenhof_pack.py).

The hall has the shape of an L: its first half lies beside the wing, the rest runs on to the court's wall. One room, one floor, one
ceiling, but what runs along it is built in two pieces (`part`): no piece may be longer than its steps in the pack can count.
"""
import math

import numpy as np

import corner_cafe_rooms as corner
import lan_hall_plan as plan
import lan_hall_things as things
import sparrenhof_kit
import sparrenhof_rooms as base
from corner_cafe_joinery import MATS, around, shade
from corner_cafe_joinery import THIN as _THIN
from sparrenhof_rooms import corners, world, world_way  # noqa: F401 (for the tools that light and pack it)

FL = plan.FL
ROOMS = ["hall", "stage", "entrance", "kitchen", "store"]                    # each its own meshes in the game
KEY = {"Village hall": "hall", "Stage": "stage", "Hall entrance": "entrance", "Hall kitchen": "kitchen", "Hall store": "store"}
U0, U1 = round(plan.LONG + plan.OUTER, 4), round(plan.W - plan.OUTER, 4)     # the court's wall and the gardens', inside
UW = plan.WING                                                               # its first half begins at the wing's wall
D0, DW, D1 = round(plan.NOOK + plan.OUTER, 4), plan.WING_END, plan.ARCH       # the hall: its front wall, the wing's end, the stage
E0, E1 = plan.OUTER, round(plan.WING - plan.MID, 4)                           # the wing's rooms, across
TOP, LOW = round(plan.TC - FL, 4), round(plan.LOW - FL, 4)
# Where each room is seen from for what shines in it (u, over the floor, d), and the box its walls make (u, d, height).
SEEN = {
    "hall": ((plan.MIDDLE, 1.6, 19.0), (U0, U1, D0, D1, TOP)), "stage": ((plan.MIDDLE, 1.9, 33.1), (U0, U1, D1, plan.BACK, TOP)), "entrance": ((3.4, 1.6, 3.2), (E0, E1, plan.OUTER, plan.ENTRY_END, LOW)),
    "kitchen": ((3.1, 1.6, 14.4), (E0, E1, plan.KITCHEN, DW - plan.OUTER, LOW)), "store": ((3.1, 1.6, 11.8), (E0, E1, *plan.STORE, LOW)),
}

# The rooms' own faces: colour (the light that bounces off takes it), pattern (web/src/world/cafeTiles.ts, cafeRoomsLook.ts), roughness.
FACES = {
    "floor_hall": ("#978c7a", "tile_marbled", 0.3, 0), "floor_stage": ("#4b3a2c", "boards", 0.6, 0), "floor_way": ("#7d7468", "tile_quarry", 0.42, 0),
    "floor_kitchen": ("#8f8a7e", "tile_quarry", 0.4, 0), "floor_store": ("#86827a", "plaster", 0.8, 0),
    "brick_hall": ("#a9b0a0", "brick_painted", 0.5, 0), "wall_hall": ("#ddd6c4", "plaster", 0.85, 0), "ceiling_hall": ("#dedbd0", "plaster", 0.9, 0),
    "brick_way": ("#b9a98c", "brick_painted", 0.5, 0), "wall_way": ("#e2dccb", "plaster", 0.85, 0), "tile_kitchen": ("#dcdcd4", "tile_wall", 0.14, 0),
    "wall_stage": ("#2e3034", "plaster", 0.9, 0), "ceiling_stage": ("#26282b", "plaster", 0.95, 0), "block_store": ("#b7b3a8", "brick_painted", 0.7, 0),
}
MATS.update(FACES)
MATS.update({"rail_wood": ("#8d6844", "wood", 0.45, 0), "plinth": ("#54504a", "paint", 0.5, 0), "frame_hall": ("#e6e4dc", "paint", 0.45, 0), "grid_white": ("#d3d0c6", "paint", 0.6, 0)})
WOOD = "rail_wood"

# How each room is finished: the height of the low part of its walls and what it is of, the wall over it, the ceiling, its woodwork
# (`rail`: a wooden rail on top of the low part, where chairs' backs would touch).
LOOK = {
    "Village hall": dict(dado=1.5, face="brick_hall", wall="wall_hall", ceil="ceiling_hall", wood=WOOD, skirt=0.09, rail=True, reveal="wall_hall", door="flush", panel=None),
    "Stage": dict(dado=0.4, face="wall_stage", wall="wall_stage", ceil="ceiling_stage", wood="frame_hall", skirt=0, rail=False, reveal="wall_stage", door="flush", panel=None),
    "Hall entrance": dict(dado=1.5, face="brick_way", wall="wall_way", ceil="ceiling_hall", wood=WOOD, skirt=0.09, rail=True, reveal="wall_way", door="flush", panel=None),
    "Hall kitchen": dict(dado=2.0, face="tile_kitchen", wall="wall_way", ceil="ceiling_hall", wood="frame_hall", skirt=0, rail=False, reveal="wall_way", door="flush", panel=None),
    "Hall store": dict(dado=1.5, face="block_store", wall="block_store", ceil="ceiling_hall", wood="frame_hall", skirt=0, rail=False, reveal="block_store", door="flush", panel=None),
}
FLOORS = {"hall": "floor_hall", "stage": "floor_stage", "entrance": "floor_way", "kitchen": "floor_kitchen", "store": "floor_store"}
THIN = _THIN | {"drape_hall", "stretch", "flag_a", "flag_b", "flag_c", "flag_d"}        # cloth the light comes through
PAD = {"tile_cement", "tile_frieze", "tile_check", "plaster_smoke", "lace", "opal", "marble_worn"}        # the kinds of the café on the corner's (tools/sparrenhof_pack.py)
STEP, GRAIN = 0.0003, 0.00034                                               # metres a step in the pack: its pieces are longer than the cafés' steps can count
SUN_FROM = 9                                                                # and as many openings to outside for the sun as it has
WINDOW, LEAF = 0.146, 0.16                                                   # how far behind the wall's inside the windows' glass and the doors' leaves stand
BEAMS = (5.05, 8.95, 12.85, 16.75, 20.65, 24.55, 28.45)                      # across the hall, between the gardens' windows
CLOTH, BOTTOM = 0.10, 0.12                                                    # the curtains: so far before the wall, their hem so far under the sill
OVER_TABLE = 0.06                                                             # and at the court's windows, where tables stand against the wall
CASE = ((0.0, 0.0), (0.0, 0.018), (0.003, 0.021), (0.057, 0.021), (0.06, 0.018), (0.06, 0.0))              # a plain board round a door

for _name, _value in dict(plan=plan, things=things, FL=FL, ROOMS=ROOMS, KEY=KEY, SEEN=SEEN, LOOK=LOOK, FLOORS=FLOORS).items():
    setattr(base, _name, _value)                                             # what those two tools work from
    setattr(corner, _name, _value)
corner.SLANTING = []
sparrenhof_kit.Kit.LESS, sparrenhof_kit.Kit.CUT, sparrenhof_kit.Kit.SLACK = 3, 1.1, 0.006


def past_wc(s, stretches):
    """A wall's stretches without the one the toilets' door stands before (a door that stays shut: no hole in the wall)."""
    if s.wall.name != "entry_end":
        return stretches
    lo, hi = plan.WC_DOOR - 0.468, plan.WC_DOOR + 0.468                       # (things.wc_door: its leaf and the frame round it)
    return [(a, b) for q0, q1 in stretches for a, b in ((q0, min(q1, lo)), (max(q0, hi), q1)) if b - a > 0.03]


class Rooms(corner.Rooms):
    STYLE = {"veer-front": "front", "veer-hall": "glass", "veer-yard": "push", "veer-kitchen": "flush", "veer-store": "flush"}

    def kit(self, name, seed=7):
        k = base.Rooms.kit(self, name, seed)
        if not self.low:
            k.cut = 0.3
        return k

    def part(self, name, key, d):
        """The piece of a room for what is built along its walls; the hall's is two: its first half beside the wing, and the rest."""
        name = f"{name}_far" if key == "hall" and d > DW else name
        at = f"{name}:{key}"
        return self.pieces.get(at) or self.own(name, key)

    # ------------------------------------------------------------ floors, walls, ceilings
    def shell(self):
        done = set()
        for r in plan.ROOMS:
            if r["n"] in done:
                continue
            done.add(r["n"])
            key, look = KEY[r["n"]], LOOK[r["n"]]
            boxes = [q["r"] for q in plan.ROOMS if q["n"] == r["n"]]                 # a room of two boxes: one chart over both, so its light has no seam
            u0, d0 = min(b[0] for b in boxes), min(b[2] for b in boxes)
            u1, d1 = max(b[1] for b in boxes), max(b[3] for b in boxes)
            rings = []
            for b in boxes:                                                       # cut where another one's corner lies on its edge
                cuts = sorted({b[0], b[1], *[c for q in boxes for c in q[:2] if b[0] < c < b[1]]})
                rings += [[(p, b[2]), (q, b[2]), (q, b[3]), (p, b[3])] for p, q in zip(cuts, cuts[1:])]
            for mat, y, way, fine in ((FLOORS[r["floor"]], 0.0, 1, 1.0), (look["ceil"], r["ceil"] - FL, -1, 0.5)):
                c = self.chart(key, u1 - u0, d1 - d0, fine)
                for ring in rings:
                    self.face(key, mat, [(u, y, d) for u, d in ring], (0, way, 0), ring, c, [(u - u0, d - d0) for u, d in ring])
        for s in self.sides:
            self.wall(s)

    # ------------------------------------------------------------ along the walls
    def woodwork(self):
        for s in self.sides:
            key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
            h = look["dado"]
            for on, lo, hi, out, mat, r, skip in ((look["skirt"], 0, look["skirt"], 0.011, "plinth", 0.003, "+z -y"), (look["rail"], h - 0.045, h + 0.045, 0.022, WOOD, 0.005, "+z")):
                for a, b in past_wc(s, s.free(lo - 0.005 if lo else 0, hi + 0.005, 0.06, 0.0)) if on else ():
                    left, right = self.ends(s, a, b)
                    for p, q in [(a, DW), (DW, b)] if key == "hall" and s.axis == "d" and a < DW < b else [(a, b)]:
                        x0, x1 = s.span(p, q)
                        k = self.part("woodwork", key, (p + q) / 2 if s.axis == "d" else s.at + 0.01 * s.sign)
                        with s.place(k):                                      # round an outer corner it runs on to the other wall's
                            k.box(x0 - (out if left == 1 and x0 == s.span(a, b)[0] else 0), x1 + (out if right == 1 and x1 == s.span(a, b)[1] else 0), lo, hi, -out, 0, mat, r=r, skip=skip)

    # ------------------------------------------------------------ round the doors and the windows
    def openings(self):
        for s in self.sides:
            key, look, w = KEY[s.room["n"]], LOOK[s.room["n"]], s.wall
            thick = (w.box[3] - w.box[2]) if s.axis == "u" else (w.box[1] - w.box[0])
            for a, b, lo, hi in s.holes:
                x0, x1 = s.span(a, b)
                k = self.part("frames", key, (a + b) / 2 if s.axis == "d" else s.at)
                with s.place(k):
                    if w.outer and lo > 0.4:
                        self.window(k, look, x0, x1, lo, hi, 2 if x1 - x0 > 1 else 1)
                    elif w.outer:
                        self.way_out(k, look, x0, x1, hi, w.name == "long")
                    else:
                        self.way(k, s, look, a, b, lo, hi, thick)

    def window(self, k, look, x0, x1, lo, hi, lights):
        """A window from inside: plastered reveals, a sill of blue stone, its white frame round the glass (from both sides: near by it
        stands in for the outside model's own)."""
        paint, z0, z1 = look["reveal"], 0.104, 0.186
        for x, way in ((x0, 1), (x1, -1)):
            k.quad((x, lo, 0), (0, hi - lo, 0), (0, 0, z0), (way, 0, 0), paint)
        k.quad((x0, hi, 0), (x1 - x0, 0, 0), (0, 0, z0), (0, -1, 0), paint)
        k.box(x0 - 0.04, x1 + 0.04, lo - 0.03, lo + 0.003, -0.035, 0.0, "slate", r=0.004)
        k.quad((x0, lo + 0.003, 0), (x1 - x0, 0, 0), (0, 0, z0), (0, 1, 0), "slate")
        f = 0.055
        for box in ((x0, x0 + f, lo, hi), (x1 - f, x1, lo, hi), (x0 + f, x1 - f, hi - f, hi), (x0 + f, x1 - f, lo, lo + f)):
            k.box(*box, z0, z1, "frame_hall", r=0.004)
        for i in range(1, lights):
            x = x0 + (x1 - x0) * i / lights
            k.box(x - 0.04, x + 0.04, lo + f, hi - f, z0, z1, "frame_hall", r=0.004)
            if not k.low:                                                  # its handle
                k.box(x - 0.012, x + 0.012, (lo + hi) / 2 - 0.05, (lo + hi) / 2 + 0.05, z0 - 0.008, z0, "steel", r=0.002)
                k.box(x - 0.01, x + 0.01, (lo + hi) / 2 - 0.11, (lo + hi) / 2 + 0.01, z0 - 0.034, z0 - 0.02, "steel", r=0.004)

    def way_out(self, k, look, x0, x1, hi, outwards):
        """An outer door's reveals, its frame, what its leaf shuts against, the sill."""
        deep, f, m = LEAF - 0.05, 0.07, "frame_hall"
        for x, way in ((x0, 1), (x1, -1)):
            k.quad((x, 0, 0), (0, hi, 0), (0, 0, deep), (way, 0, 0), look["reveal"])
        k.quad((x0, hi, 0), (x1 - x0, 0, 0), (0, 0, deep), (0, -1, 0), look["reveal"])
        for box in ((x0, x0 + f + 0.0015, 0, hi), (x1 - f - 0.0015, x1, 0, hi), (x0 + f, x1 - f, hi - f - 0.0015, hi)):
            k.box(*box, deep, LEAF + 0.042, m, r=0.002)
        z0, z1 = (LEAF - 0.049, LEAF - 0.0265) if outwards else (LEAF + 0.0265, LEAF + 0.049)
        a, b, t = x0 + f, x1 - f, 0.016
        for box in ((a, a + t, 0, hi - f), (b - t, b, 0, hi - f), (a + t, b - t, hi - f - t, hi - f)):
            k.box(*box, z0, z1, m, r=0, color=shade(m, 0.6))
        k.box(x0, x1, -0.03, 0.003, 0.0, plan.OUTER, "slate", r=0)

    def way(self, k, s, look, a, b, lo, hi, thick):
        """A way between two rooms: a plain board round it on this side, and this side's part of the lining. By a door that goes as
        far in as its leaf hangs, with the strip the leaf shuts against: while it is shut the other room, with the rest, may not be
        drawn, and beside a leaf that hangs out of the middle one would look out of doors. By a hatch each has half."""
        (x0, x1), wood, t = s.span(a, b), look["wood"], 0.014
        around(k, x0, x1, lo, hi, CASE, wood, sides="lrt" if lo < 0.05 else "lrtb")
        lining = WOOD if s.wall.name == "mid" else "frame_hall"
        i = 1 if s.axis == "u" else 0
        hung = [abs(s.at - d["leaves"][0]["a"][i]) for d in plan.DOORS if d["wall"] == s.wall.name and a - 0.05 < d["leaves"][0]["a"][1 - i] < b + 0.05]
        deep = hung[0] if hung else thick / 2
        for x, way in ((x0, 1), (x1, -1)):
            k.box(*sorted((x, x + way * t)), lo, hi, 0.0, deep, lining, r=0)
        k.box(x0, x1, hi - t, hi, 0.0, deep, lining, r=0)
        if lo > 0.05:
            k.box(x0 + t, x1 - t, lo, lo + t, 0.0, deep, lining, r=0)
            return
        k.box(x0 + t, x1 - t, -0.03, 0.004, -0.003, deep, "steel_dark", r=0)
        for z0, z1 in self.stop(s, a, b):
            for box in ((x0 + t, x0 + 0.034, 0.004, hi - t), (x1 - 0.034, x1 - t, 0.004, hi - t), (x0 + 0.034, x1 - 0.034, hi - 0.034, hi - t)) if z1 < deep else ():
                k.box(*box, z0, z1, lining, r=0)

    def roof_timber(self):
        """The hall's beams of glued timber, and the thin white bars its ceiling's panels lie in: about 60 cm square."""
        for d in BEAMS:
            things.beam(self.part("beams", "hall", d), d, TOP, UW if d < DW else U0, U1)
        n, m = (7, 24) if self.low else (13, 47)
        for i in range(1, n):
            u = U0 + (U1 - U0) * i / n
            for d0, d1 in ((D0, DW), (DW, D1)):
                if d0 == DW or u > UW + 0.05:
                    self.part("grid", "hall", (d0 + d1) / 2).box(u - 0.012, u + 0.012, TOP - 0.006, TOP, d0, d1, "grid_white", r=0, skip="+y")
        for i in range(1, m):
            d = D0 + (D1 - D0) * i / m
            if min(abs(d - b) for b in BEAMS) > 0.1:
                self.part("grid", "hall", d).box(UW if d < DW else U0, U1, TOP - 0.0055, TOP, d - 0.012, d + 0.012, "grid_white", r=0, skip="+y")

    # ------------------------------------------------------------ what is in it
    def furniture(self):
        for t in plan.THINGS:
            more = {k: v for k, v in t.items() if k not in ("kind", "u", "d", "turn", "y", "solid")}
            self.put(t["kind"], t["u"], t["d"], t["turn"], t["y"], "stage" if t["kind"] == "hall_stage" else None, **more)

    def fittings(self):
        """Lamps, curtains, what hangs on the walls and from the ceiling, the cables on the floor. Nothing of it stands in anyone's way."""
        put = self.put
        things.cables(self.own("cables", "hall"))
        things.stage_curtains(self.own("curtains", "stage"))
        for r in plan.ROOMS:
            u0, u1, d0, d1 = r["r"]
            k = self.part("under", KEY[r["n"]], (d0 + d1) / 2)
            k.add([(u, -0.02, d) for u in (u0 - 0.05, u1 + 0.05) for d in (d0 - 0.05, d1 + 0.05)], [(0, 1, 0)] * 4, [(0, 0), (0, 1), (1, 0), (1, 1)], [(0, 1, 2), (1, 3, 2)], "stage_black")
        # ---- the hall: lamps over the bar and over each table for who comes for a drink, the long lamps off, bulbs on two lines from beam to
        # beam, little flags across
        bar = plan.BAR
        for u, d, w in (*(((bar["u0"] + bar["u1"]) / 2, bar["d0"] + d, 1.3) for d in (0.55, 1.75, 2.95)), *((u, d, 1.15) for u, d in (*plan.STANDING, *plan.VISIT))):
            by = min(BEAMS, key=lambda b: abs(d - b))
            put("pendant", u, d if abs(d - by) > 0.2 else round(by + math.copysign(0.2, d - by), 2), 0, 1.98, "hall", up=round(TOP - 1.98, 3), r=0.17, w=w)    # its cord clear of a beam
        put("bar_shelves", UW, (bar["d0"] + bar["d1"]) / 2, 90, plan.BACK_BAR["top"], "hall", long=3.2)
        cell = (U1 - U0) / 13, (D1 - D0) / 47                                  # they fill two of the ceiling's panels
        for i, d in enumerate((7.0, 10.9, 14.8, 18.7, 22.6, 26.5, 30.3)):
            for u in (8.45, 10.85) if d < DW else (6.65, 10.85):
                put("tube_lamp", round(U0 + cell[0] * round((u - U0) / cell[0]), 4), round(D0 + cell[1] * (math.floor((d - D0) / cell[1]) + 0.5), 4), 0, TOP, "hall")
        ends = (D0 + 0.03, *BEAMS[1:3], DW, *BEAMS[3:], D1 - 0.03)
        for i, u in enumerate((7.05, 10.75)):
            for j, (a, b) in enumerate(zip(ends, ends[1:])):
                n = max(1, round((b - a) * (0.75 if self.low else 1.5)))
                things.S.string_lights(self.part("lights", "hall", (a + b) / 2), (u, TOP - 0.29, a), (u, TOP - 0.29, b), 0.055 * (b - a), n, 50 + 8 * i + j)
        for i, d in enumerate((6.9, 10.9, 14.6, 18.7, 22.6, 26.5)):
            u = UW if d < DW else U0
            things.bunting(self.part("flags", "hall", d), (u + 0.02, TOP - 0.18, d), (U1 - 0.02, TOP - 0.18, d + 0.3), 0.05 * (U1 - u), round((U1 - u) * (1.75 if self.low else 3.3)), i)
        # ---- the windows: curtains drawn aside; on the court's side radiators under them, between the rows
        for i, (a, b, y0, y1) in enumerate(plan.LONG_WINDOWS):
            lo, hi, m = y0 - FL, y1 - FL, (a + b) / 2
            put("drapes", U0, m, 90, round(lo - OVER_TABLE, 3), "hall", w=round(b - a + 0.5, 3), h=round(hi - lo + 0.12 + OVER_TABLE, 3), off=CLOTH, mat="drape_hall", parts=[[0.0, 0.17, 6, 0], [0.83, 1.0, 6, 0]], seed=3 + 2 * (i % 2))
            put("radiator", U0, m, 90, 0.0, "hall", long=1.4)
        for i, (a, b, y0, y1) in enumerate(plan.GARDEN_WINDOWS):
            lo, hi, m = y0 - FL, y1 - FL, (a + b) / 2
            put("drapes", U1, m, -90, round(lo - BOTTOM, 3), "hall", w=round(b - a + 0.44, 3), h=round(hi - lo + 0.12 + BOTTOM, 3), off=CLOTH, mat="drape_hall", parts=[[0.0, 0.2, 5, 0], [0.8, 1.0, 5, 0]], seed=13 + 2 * (i % 3))
        # ---- along the walls: notices, the clock, what every hall must have
        put("notice_board", 8.25, D0, 180, 1.95, w=0.92, h=0.66, seed=3)
        put("wall_clock", 10.3, D0, 180, 2.62)
        put("first_aid", 9.3, D0, 180, 1.75)
        put("extinguisher", 7.35, D0, 180, 0.9)
        put("extinguisher", U0, 29.15, 90, 0.9)
        put("exit_sign", UW, sum(plan.HALL_DOOR) / 2, 90, 2.2)
        put("exit_sign", U0, sum(plan.YARD_DOOR) / 2, 90, 2.2)
        put("exit_sign", E0, sum(plan.FRONT_DOOR) / 2, 90, 2.26, "entrance")
        for d, pic in ((12.85, 0), (16.75, 13), (20.65, 4), (24.55, 1)):
            self.picture(U1, d, -90, 2.12, 0.62, 0.46, pic, WOOD)
        put("plate_rail", U1, 8.95, -90, 1.95, long=1.3, seed=8)
        # ---- the stage's lamps on their bar under the ceiling before it
        k, (a, b), d = self.own("bar", "hall"), plan.STAGE_OPEN, D1 - 0.42
        k.sweep([(a + 0.1, TOP - 0.32, d), (b - 0.1, TOP - 0.32, d)], 0.024, "black_metal", sides=6 if self.low else 10)
        for u in (a + 0.5, plan.MIDDLE, b - 0.5):
            k.sweep([(u, TOP - 0.32, d), (u, TOP, d)], 0.01, "black_metal", sides=5)
        for u, turn, c, w in ((-2.3, 160, (0.2, 0.62, 1.0), 0.5), (-1.1, 172, (1.0, 0.32, 0.56), 0.38), (1.1, 188, (0.45, 0.4, 1.0), 0.5), (2.3, 200, (1.0, 0.3, 0.5), 0.42)):
            put("par", plan.MIDDLE + u, d, turn, TOP - 0.345, "hall", tilt=42, colour=c, w=w)
        # ---- the entrance with the toilets' door, the kitchen, the store
        for u in (1.7, 4.6):
            for d in (1.35, 3.3, 5.25):
                put("ceiling_lamp", u, d, 0, LOW, "entrance", w=1.9)
        put("wc_door", plan.WC_DOOR, plan.ENTRY_END, 0, 0.0, "entrance")
        put("door_mat", 1.1, sum(plan.FRONT_DOOR) / 2, 90, 0.0, "entrance", w=1.4, h=0.9)
        a, b, y0, y1 = plan.KITCHEN_WINDOW
        put("lace", E0, (a + b) / 2, 90, round(y0 - FL + 0.02, 3), "kitchen", w=round(b - a - 0.12, 3), h=round(y1 - y0 - 0.06, 3), off=-0.055, past=0.04)
        put("light_panel", 3.1, (plan.KITCHEN + DW - plan.OUTER) / 2, 0, LOW, "kitchen")
        put("ceiling_lamp", 3.1, sum(plan.STORE) / 2, 0, LOW, "store", w=1.6)
        put("extinguisher", 4.6, plan.KITCHEN, 180, 0.9, "kitchen")


# What one looks through besides the holes in the plan's walls: nothing here.
def more_through():
    return []


def in_shade(through):
    """Which of the pack's openings the sun never comes in by: the court's side looks north-west, away from it. As many of them as
    leave SUN_FROM to outside."""
    out = [i for i, t in enumerate(through) if min(t[0], t[1]) < 0]
    court = [i for i in out if through[i][2] == through[i][4] < 5]
    return court[SUN_FROM - len(out) + len(court):]


# The pieces big enough to throw a shadow in the sun that falls in, and to be seen from out of doors.
BIG = ("folding_table", "stack_chair", "place", "hall_bar", "back_counter", "hall_stool", "high_table", "chair_stack", "folded_tables", "rack", "coat_rail", "kitchen_units", "range", "hatch_counter", "store_shelf",
       "hall_stage", "big_screen", "hall_speaker", "bar_shelves", "drapes", "lace", "woodwork", "frames", "beams", "door_leaf", "curtains", "flags", "pot_plant", "radiator", "pendant", "ceiling_lamp", "tube_lamp", "wc_door", "lights")

LOW_LIGHT = 2                                                               # Low's pictures of the light: half as wide and half as high
FLAT = ("grid",)                                                            # the ceiling's bars, 6 mm thick

# What stands round it, for the daylight that gets in (tools/sparrenhof_inside.py): its own outside on the same origin, without the glass
# and the frames its rooms have themselves (`hall_…_in`), and the school across the court.
AROUND = dict(file="web/public/models/lan_hall.glb", shift=(0.0, 0.0, 0.0), drop=("hall_in_",),
              more=[dict(file="web/public/models/school.glb", shift=(470.0 - plan.ORIGIN[0], -0.511, -815.0 - plan.ORIGIN[1]))])

# For the pictures to judge it by (tools/sparrenhof_inside.py --look): the eye (u, over the floor, d), what it looks at.
VIEWS = {
    "door": ((7.0, 1.65, 4.6), (9.4, 1.1, 14.0)), "stage": ((8.7, 2.0, 31.6), (8.7, 0.85, 22.0)), "rows": ((8.75, 1.62, 15.4), (8.75, 1.15, 26.0)), "row": ((8.75, 1.4, 20.05), (11.4, 0.75, 20.95)), "place": ((6.925, 1.22, 20.12), (6.925, 0.95, 22.0)),
    "bar": ((11.2, 1.6, 11.4), (7.2, 1.05, 7.9)), "barback": ((9.5, 1.6, 8.4), (6.4, 1.2, 8.2)), "entrance": ((1.0, 1.62, 1.8), (4.6, 1.2, 4.6)), "entrance2": ((5.5, 1.62, 5.0), (1.2, 1.2, 1.2)), "back": ((8.75, 1.62, 30.6), (8.9, 1.1, 14.0)),
    "rack": ((10.4, 1.5, 26.9), (12.5, 0.6, 27.5)), "screen": ((8.75, 1.5, 27.4), (8.75, 1.4, 34.0)), "kitchen": ((5.4, 1.6, 15.4), (1.6, 1.0, 13.8)), "store": ((5.4, 1.6, 11.7), (0.6, 0.9, 11.9)), "ceiling": ((8.75, 1.5, 14.0), (8.75, 3.2, 21.5)), "visit": ((8.4, 1.6, 9.6), (12.2, 0.9, 13.4)),
    "court": ((10.4, 1.6, 17.3), (4.9, 1.3, 23.0)), "watch": ((5.4, 1.62, 30.4), (9.6, 0.9, 27.2)),
}

if __name__ == "__main__":
    for low in (False, True):
        r = Rooms(low)
        tri = {n: {g: sum(len(f) for f in v["F"]) for g, v in k.groups.items()} for n, k in r.pieces.items()}
        by, much = {}, {}
        for p in r.places:
            t = sum(tri[p["piece"]].values())
            by[p["room"]] = by.get(p["room"], 0) + t
            kind = p["piece"].split("{")[0]
            much[kind] = much.get(kind, 0) + t
        _, dens, _ = r.pack()
        area = sum(c["w"] * c["h"] * c["fine"] ** 2 for c in r.charts)
        print(f"{'light' if low else 'full'}: {len(r.faces)} faces on {len(r.charts)} charts ({area:.0f} m2, {dens:.1f} texels a metre), {len(r.pieces)} pieces in {len(r.places)} places, "
              f"{sum(sum(t.values()) for t in tri.values())} triangles built, {sum(by.values())} shown {by}, {len(r.palette.rows)} colours, {sum(len(r.pieces[p['piece']].lamps) for p in r.places)} lamps")
        print("   ", ", ".join(f"{k} {v}" for k, v in sorted(much.items(), key=lambda q: -q[1])[:60]))
