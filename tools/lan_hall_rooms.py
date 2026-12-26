"""The hall "Veerleheem" put together: floors, walls, ceilings, windows, doors, the lamps and every piece in its place. Numbers only
(numpy, no Blender).

What one walks into, the doors, the panes and all the sizes are the one table in tools/lan_hall_plan.py (our own design: nothing of
the real inside is published). The furniture is tools/lan_hall_things.py. What comes out is as the café on the corner's
(tools/corner_cafe_rooms.py, whose `Rooms` this goes on from), so the same tools light and pack it: `--cafe lan_hall` for
tools/sparrenhof_inside.py and tools/sparrenhof_pack.py. web/src/world/lanHall.ts shows it.

It has five rooms, as many openings the sun comes in by as the café on the corner, and all its kinds of surfaces: so the page needs
no shader program for it that it doesn't have for that café (`in_shade`, `PAD` below; tools/sparrenhof_pack.py).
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
U0, U1 = plan.OUTER, round(plan.W - plan.OUTER, 4)                            # the playground's wall and the lane's, inside
D0, D1 = round(plan.FRONT_ROOMS + plan.INNER, 4), plan.ARCH                   # the hall, from the bar's end to the stage
TOP, LOW = round(plan.TC - FL, 4), round(plan.LOW - FL, 4)
# Where each room is seen from for what shines in it (u, over the floor, d), and the box its walls make (u, d, height).
SEEN = {
    "hall": ((4.3, 1.6, 12.6), (U0, U1, D0, D1, TOP)), "stage": ((4.0, 1.9, 22.6), (U0, U1, D1, plan.BACK, TOP)), "entrance": ((6.5, 1.6, 2.5), (4.6, U1, 0.30, plan.FRONT_ROOMS, LOW)),
    "kitchen": ((2.4, 1.6, 3.3), (U0, plan.SIDE, 1.9, plan.FRONT_ROOMS, LOW)), "store": ((4.3, 1.6, 26.0), (U0, U1, plan.BACK + 0.15, plan.END - 0.3, LOW)),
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
MATS.update({"rail_wood": ("#8d6844", "wood", 0.45, 0), "plinth": ("#54504a", "paint", 0.5, 0), "frame_hall": ("#383d40", "paint", 0.45, 0), "grid_white": ("#d3d0c6", "paint", 0.6, 0)})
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
FLOORS = {"hall": "floor_hall", "stage": "floor_stage", "entrance": "floor_way", "toilets": "floor_way", "kitchen": "floor_kitchen", "store": "floor_store"}
THIN = _THIN | {"drape_hall", "stretch", "flag_a", "flag_b", "flag_c", "flag_d"}        # cloth the light comes through
PAD = {"tile_cement", "tile_frieze", "tile_check", "plaster_smoke", "lace", "opal", "marble_worn"}        # the kinds of the café on the corner's (tools/sparrenhof_pack.py)
STEP, GRAIN = 0.0003, 0.00034                                               # metres a step in the pack: the hall is longer than the cafés' steps can count
SUN_FROM = 9                                                                # and as many openings to outside for the sun as it has
WINDOW, LEAF = 0.146, 0.16                                                   # how far behind the wall's inside the windows' glass and the doors' leaves stand
BEAMS = (8.70, 12.10, 15.50, 18.90)                                         # across the hall, over the piers outside
CLOTH, BOTTOM = 0.10, 0.12                                                    # the curtains: so far before the wall, their hem so far under the sill
CASE = ((0.0, 0.0), (0.0, 0.018), (0.003, 0.021), (0.057, 0.021), (0.06, 0.018), (0.06, 0.0))              # a plain board round a door

for _name, _value in dict(plan=plan, things=things, FL=FL, ROOMS=ROOMS, KEY=KEY, SEEN=SEEN, LOOK=LOOK, FLOORS=FLOORS).items():
    setattr(base, _name, _value)                                             # what those two tools work from
    setattr(corner, _name, _value)
corner.SLANTING = []
sparrenhof_kit.Kit.LESS, sparrenhof_kit.Kit.CUT, sparrenhof_kit.Kit.SLACK = 3, 1.1, 0.006


def past_wc(s, stretches):
    """A wall's stretches without the one the toilets' door stands before (a door that stays shut: no hole in the wall)."""
    if s.wall.name != "side" or s.sign < 0:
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

    # ------------------------------------------------------------ floors, walls, ceilings
    def shell(self):
        for r in plan.ROOMS:
            key, look, (u0, u1, d0, d1) = KEY[r["n"]], LOOK[r["n"]], r["r"]
            ring = [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]
            for mat, y, way, fine in ((FLOORS[r["floor"]], 0.0, 1, 1.0), (look["ceil"], r["ceil"] - FL, -1, 0.5)):
                c = self.chart(key, u1 - u0, d1 - d0, fine)
                self.face(key, mat, [(u, y, d) for u, d in ring], (0, way, 0), ring, c, [(u - u0, d - d0) for u, d in ring])
        for s in self.sides:
            self.wall(s)

    # ------------------------------------------------------------ along the walls
    def woodwork(self):
        kits = {}
        for s in self.sides:
            key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
            if not look["skirt"] and not look["rail"]:
                continue
            k, h = kits.get(key) or kits.setdefault(key, self.own("woodwork", key)), look["dado"]
            with s.place(k):
                for a, b in past_wc(s, s.free(0, look["skirt"], 0.06, 0.0)) if look["skirt"] else ():
                    x0, x1 = s.span(a, b)
                    k.box(x0, x1, 0, look["skirt"], -0.011, 0, "plinth", r=0.003, skip="+z -y")
                for a, b in past_wc(s, s.free(h - 0.05, h + 0.05, 0.06, 0.0)) if look["rail"] else ():
                    x0, x1 = s.span(a, b)
                    k.box(x0, x1, h - 0.045, h + 0.045, -0.022, 0, WOOD, r=0.005, skip="+z")

    # ------------------------------------------------------------ round the doors and the windows
    def openings(self):
        kits = {}
        for s in self.sides:
            key, look, w = KEY[s.room["n"]], LOOK[s.room["n"]], s.wall
            k = kits.get(key) or kits.setdefault(key, self.own("frames", key))
            thick = (w.box[3] - w.box[2]) if s.axis == "u" else (w.box[1] - w.box[0])
            with s.place(k):
                for a, b, lo, hi in s.holes:
                    x0, x1 = s.span(a, b)
                    if w.outer and lo > 0.4:
                        self.window(k, look, x0, x1, lo, hi, 2 if x1 - x0 > 1 else 1)
                    elif w.outer:
                        self.way_out(k, look, x0, x1, hi, w.name == "yard")
                    else:
                        self.way(k, look, x0, x1, lo, hi, thick, w.name)

    def window(self, k, look, x0, x1, lo, hi, lights):
        """A window from inside: plastered reveals, a sill of blue stone, its dark frame round the glass (from both sides: near by it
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

    def way(self, k, look, x0, x1, lo, hi, thick, name):
        """A way between two rooms: a plain board round it on this side, half the lining (the other room has the other half)."""
        wood, t, half = look["wood"], 0.014, thick / 2
        around(k, x0, x1, lo, hi, CASE, wood, sides="lrt" if lo < 0.05 else "lrtb")
        lining = WOOD if name == "front" else "frame_hall"
        for x, way in ((x0, 1), (x1, -1)):
            k.box(*sorted((x, x + way * t)), lo, hi, 0.0, half, lining, r=0)
        k.box(x0, x1, hi - t, hi, 0.0, half, lining, r=0)
        if lo < 0.05:
            k.box(x0 + t, x1 - t, -0.03, 0.004, -0.003, half, "steel_dark", r=0)
        else:
            k.box(x0 + t, x1 - t, lo, lo + t, 0.0, half, lining, r=0)

    def roof_timber(self):
        """The hall's beams of glued timber, and the thin white bars its ceiling's panels lie in."""
        k = self.own("beams", "hall")
        for d in BEAMS:
            things.beam(k, d, TOP)
        k = self.own("grid", "hall")
        n, m = (7, 14) if self.low else (13, 28)
        for i in range(1, n):
            u = U0 + (U1 - U0) * i / n
            k.box(u - 0.012, u + 0.012, TOP - 0.006, TOP, D0, D1, "grid_white", r=0, skip="+y")
        for i in range(1, m):
            d = D0 + (D1 - D0) * i / m
            if min(abs(d - b) for b in BEAMS) > 0.1:
                k.box(U0, U1, TOP - 0.0055, TOP, d - 0.012, d + 0.012, "grid_white", r=0, skip="+y")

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
        for key, u0, u1, d0, d1 in (("hall", U0, U1, D0, D1), ("stage", U0, U1, D1 + 0.2, plan.BACK), ("entrance", 4.6, U1, 0.3, plan.FRONT_ROOMS), ("kitchen", U0, plan.SIDE, 1.9, plan.FRONT_ROOMS),
                                    ("store", U0, U1, plan.BACK + 0.15, plan.END - 0.3)):
            k = self.own("under", key)
            k.add([(u, -0.02, d) for u in (u0 - 0.05, u1 + 0.05) for d in (d0 - 0.05, d1 + 0.05)], [(0, 1, 0)] * 4, [(0, 0), (0, 1), (1, 0), (1, 1)], [(0, 1, 2), (1, 3, 2)], "stage_black")
        # ---- the hall: lamps over the bar, the long lamps off, bulbs on two lines from beam to beam, little flags across
        for d in (5.95, 7.15, 8.35):
            put("pendant", 2.5, d, 0, 1.98, "hall", up=round(TOP - 1.98, 3), r=0.17, w=0.8)
        for d in (6.6, 10.4, 13.8, 17.2):
            for u in (2.7, 6.0):
                put("tube_lamp", u, d, 0, TOP, "hall")
        k = self.own("lights", "hall")
        ends = (*BEAMS, D1 - 0.03)
        for i, u in enumerate((2.45, 6.25)):
            for j, (a, b) in enumerate(zip(ends, ends[1:])):
                things.S.string_lights(k, (u, TOP - 0.29, a), (u, TOP - 0.29, b), 0.22, (3 if self.low else 6) if j < 3 else (2 if self.low else 5), 50 + 8 * i + j)
        k = self.own("flags", "hall")
        for i, d in enumerate((10.4, 13.8, 17.2)):
            things.bunting(k, (U0 + 0.02, TOP - 0.18, d), (U1 - 0.02, TOP - 0.18, d + 0.3), 0.4, 14 if self.low else 26, i)
        # ---- the windows: curtains drawn aside, radiators under them; before the stage's a dark cloth
        for i, (a, b, y0, y1) in enumerate(plan.BY_NAME["yard"].holes[1:5]):
            lo, hi, m = y0 - FL, y1 - FL, (a + b) / 2
            put("drapes", U0, m, 90, lo - BOTTOM, "hall", w=round(b - a + 0.5, 3), h=round(hi - lo + 0.12 + BOTTOM, 3), off=CLOTH, mat="drape_hall", parts=[[0.0, 0.17, 6, 0], [0.83, 1.0, 6, 0]], seed=3 + 2 * i)
            if i:
                put("radiator", U0, m, 90, 0.0, "hall", long=1.6)
        for i, (a, b, y0, y1) in enumerate(plan.BY_NAME["lane"].holes[1:]):
            lo, hi, m = y0 - FL, y1 - FL, (a + b) / 2
            put("drapes", U1, m, -90, lo - BOTTOM, "hall", w=round(b - a + 0.44, 3), h=round(hi - lo + 0.12 + BOTTOM, 3), off=CLOTH, mat="drape_hall", parts=[[0.0, 0.2, 5, 0], [0.8, 1.0, 5, 0]], seed=13 + 2 * i)
        a, b, y0, y1 = plan.BY_NAME["yard"].holes[5]
        put("drapes", U0, (a + b) / 2, 90, y0 - FL + 0.012, "stage", w=round(b - a - 0.12, 3), h=round(y1 - y0 - 0.05, 3), off=-0.055, mat="stage_night", parts=[[0.0, 0.505, 12, 0], [0.495, 1.0, 12, 0]], seed=4)
        # ---- along the walls: notices, the clock, what every hall must have
        put("notice_board", 4.92, D0, 180, 1.95, w=0.92, h=0.66, seed=3)
        put("wall_clock", 3.6, D0, 180, 2.62)
        put("first_aid", 7.42, D0, 180, 1.75)
        put("extinguisher", 7.8, D0, 180, 0.9)
        put("extinguisher", U0, 19.1, 90, 0.9)
        put("exit_sign", (plan.HALL_DOOR[0] + plan.HALL_DOOR[1]) / 2, D0, 180, 2.2, way=1)
        put("exit_sign", U0, sum(plan.YARD_DOOR) / 2, 90, 2.2, way=-1)
        put("exit_sign", U1, sum(plan.FRONT_DOOR) / 2, -90, 2.26, "entrance", way=1)
        self.picture(U1, 12.05, -90, 2.12, 0.62, 0.46, 0, WOOD)
        self.picture(U1, 16.55, -90, 2.12, 0.62, 0.46, 13, WOOD)
        put("plate_rail", U1, 7.75, -90, 1.95, long=1.3, seed=8)
        # ---- the stage's lamps on their bar under the ceiling before it
        k = self.own("bar", "hall")
        k.sweep([(1.1, TOP - 0.32, D1 - 0.42), (6.9, TOP - 0.32, D1 - 0.42)], 0.024, "black_metal", sides=6 if self.low else 10)
        for u in (1.5, 4.0, 6.5):
            k.sweep([(u, TOP - 0.32, D1 - 0.42), (u, TOP, D1 - 0.42)], 0.01, "black_metal", sides=5)
        for u, turn, c, w in ((1.7, 160, (0.2, 0.62, 1.0), 0.5), (2.9, 172, (1.0, 0.32, 0.56), 0.38), (5.1, 188, (0.45, 0.4, 1.0), 0.5), (6.3, 200, (1.0, 0.3, 0.5), 0.42)):
            put("par", u, D1 - 0.42, turn, TOP - 0.345, "hall", tilt=42, colour=c, w=w)
        # ---- the entrance, the toilets behind their window, the kitchen, the store
        for u, d in ((5.6, 1.3), (7.3, 1.3), (5.6, 3.5), (7.3, 3.5)):
            put("ceiling_lamp", u, d, 0, LOW, "entrance", w=1.9)
        for u in (1.3, 3.2):
            put("ceiling_lamp", u, 1.0, 0, LOW, "entrance", w=1.9)
        put("wc_door", plan.SIDE + plan.INNER, plan.WC_DOOR, 90, 0.0, "entrance")
        put("door_mat", 7.55, 2.8, 90, 0.0, "entrance", w=1.4, h=0.9)
        for a, b, y0, y1 in plan.BY_NAME["street"].holes:
            put("lace", (a + b) / 2, 0.30, 180, y0 - FL + 0.02, "entrance", w=round(b - a - 0.08, 3), h=round(y1 - y0 - 0.06, 3), off=-0.055, past=0.04)
        a, b, y0, y1 = plan.BY_NAME["yard"].holes[0]
        put("lace", U0, (a + b) / 2, 90, y0 - FL + 0.02, "kitchen", w=round(b - a - 0.12, 3), h=0.8, off=-0.055, past=0.04)
        put("light_panel", 2.9, 3.3, 90, LOW, "kitchen")
        put("ceiling_lamp", 4.3, 26.0, 0, LOW, "store", w=1.6)
        put("extinguisher", 6.4, plan.BACK + 0.15, 180, 0.9, "store")


# What one looks through besides the holes in the plan's walls: nothing here.
def more_through():
    return []


def in_shade(through):
    """Which of the pack's openings the sun never comes in by: the playground's side looks north-west, away from it. As many of them as
    leave SUN_FROM to outside."""
    out = [i for i, t in enumerate(through) if min(t[0], t[1]) < 0]
    yard = [i for i in out if through[i][2] < 0.3 and through[i][4] < 0.3]
    return yard[SUN_FROM - len(out) + len(yard):]


# The pieces big enough to throw a shadow in the sun that falls in, and to be seen from out of doors.
BIG = ("folding_table", "stack_chair", "place", "hall_bar", "back_counter", "hall_stool", "high_table", "chair_stack", "folded_tables", "rack", "coat_rail", "kitchen_units", "range", "hatch_counter", "store_shelf",
       "hall_stage", "big_screen", "hall_speaker", "drapes", "lace", "woodwork", "frames", "beams", "door_leaf", "curtains", "flags", "pot_plant", "radiator", "pendant", "ceiling_lamp", "tube_lamp", "wc_door", "lights")

LOW_LIGHT = 2                                                               # Low's pictures of the light: half as wide and half as high

# What stands round it, for the daylight that gets in (tools/sparrenhof_inside.py): the school with this building's own outside, on the
# same origin, without the glass and the frames its rooms have themselves.
AROUND = dict(file="web/public/models/school.glb", shift=(0.0, 0.0, 0.0), drop=("school_hall_",))

# For the pictures to judge it by (tools/sparrenhof_inside.py --look): the eye (u, over the floor, d), what it looks at.
VIEWS = {
    "door": ((6.3, 1.65, 5.2), (3.6, 1.15, 14.5)), "stage": ((4.4, 2.0, 21.6), (4.2, 0.85, 12.0)), "rows": ((4.35, 1.62, 9.9), (4.1, 1.15, 20.5)), "row": ((4.35, 1.4, 12.75), (6.9, 0.75, 13.6)), "place": ((2.49, 1.22, 12.72), (2.49, 0.95, 14.6)),
    "bar": ((4.9, 1.6, 9.4), (1.2, 1.05, 6.6)), "barback": ((3.4, 1.6, 7.4), (0.6, 0.95, 7.0)), "entrance": ((7.9, 1.62, 3.3), (4.9, 1.2, 1.5)), "entrance2": ((5.2, 1.62, 0.9), (7.2, 1.2, 4.6)), "back": ((4.4, 1.62, 20.2), (6.6, 1.1, 5.6)),
    "rack": ((6.9, 1.5, 19.3), (8.2, 0.7, 20.3)), "screen": ((4.3, 1.5, 18.0), (4.0, 1.4, 23.0)), "kitchen": ((3.9, 1.6, 4.3), (1.2, 1.0, 2.2)), "store": ((7.8, 1.6, 24.8), (3.0, 0.9, 27.0)), "ceiling": ((4.4, 1.5, 8.6), (4.4, 3.2, 16.0)), "lane": ((3.2, 1.6, 9.6), (8.2, 1.2, 7.2)),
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
