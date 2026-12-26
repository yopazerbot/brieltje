"""The rooms of the café at the church (code id `keet`) put together: floors, walls, ceilings, the boards along the walls, the
beams, the lamps and every piece of furniture in its place. Numbers only (numpy, no Blender).

What one walks into, the doors and the panes are tools/keet.py's: tools/keet_plan.py takes them from there, so the picture and
the walls one meets can't come apart. The furniture is tools/keet_things.py. What comes out is as the corner café's
(tools/corner_cafe_rooms.py, whose `Rooms` this goes on from), so the same tools light and pack it: `--cafe keet` for
tools/sparrenhof_inside.py and tools/sparrenhof_pack.py. web/src/world/keetRooms.ts shows it in the walk-in's place.
"""
import math

import numpy as np

import corner_cafe_rooms as corner
import keet
import keet_plan as plan
import keet_things as things
import sparrenhof_kit
import sparrenhof_rooms as base
from corner_cafe_joinery import MATS, THIN, around, curve, run  # noqa: F401 (THIN: for the tool that packs it)
from sparrenhof_rooms import corners, world, world_way  # noqa: F401 (for the tools that light and pack it)

FL = plan.FL
ROOMS = ["front", "bar", "hall", "toilets"]                                 # each its own meshes in the game
KEY = {"Front room": "front", "Bar room": "bar", "Back hall": "hall", "Toilet": "toilets"}
W, L, Y = plan.WIDTH, keet.WALL, round(plan.WIDTH - keet.WALL, 4)      # L and Y: the lane's wall and the yard's, inside
MID, BAR, END = 7.55, 7.67, round(plan.VI, 4)                               # the wall between the rooms, its two sides; the back wall
PART = round(plan.WIDTH - keet.COUNTER[2], 4)                                 # the partition, seen from the bar room
# Where each room is seen from for what shines in it (u, over the floor, d), and the box its walls make (u, d, height).
SEEN = {
    "front": ((1.6, 1.55, 3.6), (L, Y, 0.30, MID, 2.75)), "bar": ((1.9, 1.55, 9.3), (L, Y, BAR, END, 2.75)),
    "hall": ((4.3, 1.55, 12.5), (3.03, Y, 11.80, 13.20, 2.75)), "toilets": ((3.6, 1.55, 14.0), (3.03, Y, 13.30, END, 2.75)),
}

# The rooms' own faces: colour (the light that bounces off takes it), pattern (web/src/world/cafeTiles.ts, cafeRoomsLook.ts), roughness.
FACES = {
    "floor_octagon": ("#ad9470", "tile_octagon", 0.3, 0), "floor_edge_red": ("#6b3427", "tile_quarry", 0.34, 0), "floor_pub": ("#8a6849", "boards_pub", 0.42, 0),
    "floor_quarry": ("#7a4331", "tile_quarry", 0.4, 0), "floor_small": ("#9a9484", "tile_octagon", 0.26, 0),
    "paper_pub": ("#b69c70", "paper_pub", 0.82, 0), "plaster_brown": ("#cfbd97", "plaster_smoke", 0.85, 0), "frieze_smoke": ("#cfc09b", "plaster_smoke", 0.88, 0),
    "ceiling_pub": ("#d2c6a6", "boards_ceiling", 0.6, 0), "ceiling_plain": ("#d6cdb2", "plaster_smoke", 0.9, 0), "tile_wall_pub": ("#d6d2be", "tile_wall", 0.12, 0),
    "plaster_hall": ("#cdc3a4", "plaster_smoke", 0.86, 0),
}
MATS.update(FACES)
MATS.update({"tile_cap": ("#2f5b45", "gloss", 0.12, 0)})
PUB = things.PUB
NET = "#cbbf9f"                                                             # the lace: white once, before all that smoke

# How each room is finished: the height of the low part of its walls and what it is of (`panel`: boards before it), the wall over
# it, a frieze over that from some height up, the ceiling, its woodwork.
LOOK = {
    "Front room": dict(dado=1.38, panel="pub_painted", face="pub_deep", wall="paper_pub", frieze=(2.27, "frieze_smoke"), ceil="ceiling_pub", wood=PUB, skirt=0.14, reveal=PUB, door=PUB),
    "Bar room": dict(dado=1.38, panel=PUB, face="pub_deep", wall="plaster_brown", frieze=None, ceil="ceiling_pub", wood=PUB, skirt=0.14, reveal=PUB, door=PUB),
    "Back hall": dict(dado=1.52, panel=None, face="tile_wall_pub", wall="plaster_hall", frieze=None, ceil="ceiling_plain", wood="brown_paint", skirt=0, reveal="cream_paint", door="brown_paint"),
    "Toilet": dict(dado=1.52, panel=None, face="tile_wall_pub", wall="plaster_hall", frieze=None, ceil="ceiling_plain", wood="brown_paint", skirt=0, reveal="cream_paint", door="brown_paint"),
}
FLOORS = {"octagon": "floor_octagon", "boards": "floor_pub", "quarry": "floor_quarry", "tiles": "floor_small"}
CASED = corner.Rooms.CASING[-1][0]                                            # how wide the wood round a door or a window is
STILL = -1                                                                  # stands by a door, not in its leaf (web/src/world/cafeRoomsPack.ts)
THREADS = {"fringe"}                                                        # a lamp's light comes through between them (tools/sparrenhof_pack.py)
FRONT, EDGE = corner.FRONT, 0.2                                              # how far the boards stand before the wall; the floor's red border
# Where a wall has no boards, by the wall and the side of it: something stands before it from the floor up.
STOVE = W - plan.spots.STOVE
COVERED = {("middle", -1): [(STOVE - 0.55, STOVE + 0.55)], ("yard", -1): [(plan.spots.BACK_BAR[1], plan.spots.BACK_BAR[3])]}
BEAM = 2.61                                                                 # their underside

for _name, _value in dict(plan=plan, things=things, FL=FL, ROOMS=ROOMS, KEY=KEY, SEEN=SEEN, LOOK=LOOK, FLOORS=FLOORS).items():
    setattr(base, _name, _value)                                             # what those two tools work from
    setattr(corner, _name, _value)
corner.SLANTING = []
sparrenhof_kit.Kit.LESS, sparrenhof_kit.Kit.CUT, sparrenhof_kit.Kit.SLACK = 3, 1.1, 0.006    # Low's things: most games start beside this café


def looking(du, dd):
    """The turn of a piece whose front looks along (du, dd) on the plan."""
    return math.degrees(math.atan2(du, -dd))


class Rooms(corner.Rooms):
    STYLE = {"keet-front": "panel", "keet-back": "yard", "keet-gate": "gate", "keet-mid": "glass"}
    LINING = {"middle": PUB, "partition": PUB, "": "brown_paint"}

    # ------------------------------------------------------------ floors, walls, ceilings
    def shell(self):
        for r in plan.ROOMS:
            key, look, (u0, u1, d0, d1) = KEY[r["n"]], LOOK[r["n"]], r["r"]
            c = self.chart(key, u1 - u0, d1 - d0)

            def lay(mat, a, b, p, q, y=0.0, way=1, chart=c):
                ring = [(a, p), (b, p), (b, q), (a, q)]
                self.face(key, mat, [(u, y, d) for u, d in ring], (0, way, 0), [(u - u0, d - d0) for u, d in ring], chart, [(u - u0, d - d0) for u, d in ring])
            e = EDGE if r["floor"] == "octagon" else 0.0
            lay(FLOORS[r["floor"]], u0 + e, u1 - e, d0 + e, d1 - e)
            if e:
                for box in ((u0, u1, d0, d0 + e), (u0, u1, d1 - e, d1), (u0, u0 + e, d0 + e, d1 - e), (u1 - e, u1, d0 + e, d1 - e)):
                    lay("floor_edge_red", *box)
            lay(look["ceil"], u0, u1, d0, d1, r["ceil"] - FL, -1, self.chart(key, u1 - u0, d1 - d0, 0.5))
        for s in self.sides:
            self.wall(s)

    def wall(self, s):
        """A wall's face: its low part, what is over it and the frieze, the low part with a light of its own (behind boards next to none)."""
        key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
        top, h, over = s.top(s.a0), look["dado"], look["frieze"]
        long = s.a1 - s.a0
        low, high = self.chart(key, long, h, 0.1 if look["panel"] else 1.0), self.chart(key, long, top - h)
        cuts = sorted({s.a0, s.a1, *[c for q in s.holes for c in q[:2]]})
        n = (0, 0, s.sign) if s.axis == "u" else (s.sign, 0, 0)
        parts = [(0.0, h, low, look["face"], 0.0), (h, over[0] if over else 9.0, high, look["wall"], h)] + ([(over[0], 9.0, high, over[1], h)] if over else [])
        for p, q in zip(cuts, cuts[1:]):
            mid, y, spans = (p + q) / 2, 0.0, []
            for o in sorted((o for o in s.holes if o[0] < mid < o[1]), key=lambda o: o[2]):
                if o[2] > y + 1e-6:
                    spans.append((y, o[2]))
                y = max(y, o[3])
            if top > y + 1e-6:
                spans.append((y, top))
            for lo, hi in spans:
                for y0, y1, c, mat, foot in parts:
                    a, b = max(lo, y0), min(hi, y1)
                    if b - a > 1e-6:
                        ring = [(p, a), (q, a), (q, b), (p, b)]
                        self.face(key, mat, [s.point(x, y) for x, y in ring], n, ring, c, [(x - s.a0, y - foot) for x, y in ring])

    # ------------------------------------------------------------ the joiner's work along the walls
    def woodwork(self):
        kits = {}
        for s in self.sides:
            key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
            k = kits.get(key) or kits.setdefault(key, self.own("woodwork", key))
            covered = COVERED.get((s.wall.name, s.sign), [])
            holes = [*s.holes, *[(max(a, s.a0), min(b, s.a1), 0.0, 9.0) for a, b in covered if b > s.a0 and a < s.a1]]
            top, e = s.top(s.a0), self.ends(s, s.a0, s.a1)
            x0, x1 = s.span(s.a0, s.a1)
            with s.place(k):
                self.along(k, s, look, holes)
                if look["frieze"]:                                            # the rail pictures once hung from: it stops at the wood round the window and the light over the door
                    y = look["frieze"][0]
                    tall = sorted(o for o in s.holes if o[2] < y < o[3])
                    cuts = [s.a0, *[c for a, b, *_ in tall for c in (a - CASED, b + CASED)], s.a1]
                    for a, b in zip(cuts[::2], cuts[1::2]):
                        if b - a > 0.01:
                            run(k, *s.span(a, b), [(0, y - 0.03), (0.012, y - 0.026), (0.022, y - 0.01), (0.03, y + 0.004), (0.028, y + 0.014), (0.012, y + 0.018), (0, y + 0.02)], PUB, ends=len(cuts) > 2, mitre=self.ends(s, a, b))
                if look["panel"]:                                             # a board and a cove under the ceiling
                    run(k, x0, x1, [(0, top - 0.07), (0.016, top - 0.068), (0.018, top - 0.04), (0.03, top - 0.02), (0.036, top)], PUB, ends=False, mitre=e)

    def along(self, k, s, look, holes):
        """Boards, skirting and the rail on top of a wall's low part, between its doors and under its windows; in the hall and the
        toilets a row of green tiles where the white ones end."""
        h, wood, panel, skirt = look["dado"], look["wood"], look["panel"], look["skirt"]
        z = -FRONT if panel else 0.0
        cuts = sorted({s.a0, s.a1, *[c for o in holes if o[2] < h for c in o[:2]]})
        for a, b in zip(cuts, cuts[1:]):
            over = [o for o in holes if o[0] < (a + b) / 2 < o[1] and o[2] < h]
            top = min([h, *[o[2] - 0.03 for o in over]])
            if top < 0.3 or b - a < 0.004:
                continue
            x0, x1 = s.span(a, b)
            e = self.ends(s, a, b)
            shut = lambda under: s.span(a + CASED * any(abs(o[1] - a) < 1e-6 and o[2] < under for o in holes), b - CASED * any(abs(o[0] - b) < 1e-6 and o[2] < under for o in holes))
            if skirt:
                run(k, *shut(0.1), self.foot(skirt), wood, ends=True, z=z, mitre=e)
            if panel:
                things.boards(k, x0, x1, skirt - 0.01, top, z, panel)
                cased = [any(min(abs(o[0] - c), abs(o[1] - c)) < 1e-6 for o in s.holes) for c in ((a, b) if s.flip > 0 else (b, a))]
                for x, w, end, hid in ((x0, -1, e[0], cased[0]), (x1, 1, e[1], cased[1])):   # its edge round an outer corner or beside what covers the wall
                    if end in (0, 1) and not hid:
                        k.quad((x, 0, z), (0, top, 0), (0, 0, -z), (w, 0, 0), panel)
            if over:
                continue
            if panel:
                run(k, *shut(h), self.cap(h), wood, ends=True, z=z, mitre=e)
            else:
                run(k, x0, x1, [(0, h - 0.05), (0.008, h - 0.047), (0.012, h - 0.03), (0.02, h - 0.02), (0.02, h - 0.006), (0.012, h), (0, h + 0.001)], "tile_cap", ends=False, mitre=e)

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
                    if w.name == "front" and lo > 1.9:
                        continue                                              # the light over the front door: `outer_door` has it
                    if lo > 0.4:
                        self.window(k, look, x0, x1, lo, hi, 2)
                    elif w.outer:
                        still = self.own("doorstep", key)
                        self.places[-1]["door"] = [next(d for d, q in plan.IN_WALL.items() if q == w.name), STILL]
                        with s.place(still):
                            self.outer_door(k, still, look, x0, x1, hi, plan.FAN[3] if w.name == "front" else hi, plan.SILL if w.name == "yard" else 0.05)
                    else:
                        self.doorway(k, s, look, x0, x1, hi, thick)

    def outer_door(self, k, still, look, x0, x1, leaf, top, foot):
        """A door to the street or the yard from inside: casing, reveals up to its leaf, what it shuts against, the light over it.
        `still`: what of it lies before the leaf, in the street's own light."""
        wood = look["wood"]
        around(k, x0, x1, 0, top, self.CASING, wood, sides="lrt")
        z0, z1 = 0.152, 0.17                                                   # behind the leaf (tools/keet.py: its middle .125 in the wall)
        for x, way in ((x0, 1), (x1, -1)):
            k.quad((x, 0, 0), (0, top, 0), (0, 0, z1), (way, 0, 0), wood)
            still.box(*sorted((x, x + way * 0.03)), foot, leaf, z0, z1, wood, r=0, color=things.shade(wood, 0.6))
        k.quad((x0, top, 0), (x1 - x0, 0, 0), (0, 0, z1), (0, -1, 0), wood)
        still.box(x0, x1, leaf - 0.016, leaf + 0.004, z0 - 0.004, z1, wood, r=0, color=things.shade(wood, 0.6))
        if top - leaf > 0.1:                                                    # the bar under the light, and its frame
            k.box(x0, x1, leaf - 0.004, leaf + 0.055, 0.085, 0.165, wood, r=0.004)
            for box in ((x0, x0 + 0.07, leaf + 0.055, top), (x1 - 0.07, x1, leaf + 0.055, top), (x0 + 0.07, x1 - 0.07, top - 0.07, top)):
                k.box(*box, 0.104, 0.12, wood, r=0.003)
            if not k.low:                                                       # its bars fan out as they do from the street (tools/town/town.py door)
                cx, cy, wide, high = (x0 + x1) / 2, leaf + 0.06, (x1 - x0) / 2, top - leaf - 0.13
                for a in (math.pi * i / 6 for i in range(1, 6)):
                    x, y = max(0.07 - wide, min(wide - 0.07, -math.cos(a) * wide)), math.sin(a) * high
                    far = min((wide - 0.07) / max(abs(x), 0.001), high / y)      # on to the frame, where the street's stop short
                    with k.at(cx, cy, roll=math.degrees(math.atan2(y, x))):
                        k.box(0, math.hypot(x, y) * far + 0.008, -0.009, 0.009, 0.108, 0.118, wood, r=0)
                k.box(cx - 0.093, cx + 0.093, cy - 0.006, cy + 0.076, 0.106, 0.122, wood, r=0.003)
        for piece, a, b in ((k, 0.0, 0.115), (still, 0.115, 0.3)):                # the step, parted under the leaf: the day outside ends there
            piece.box(x0, x1, -0.03, foot + 0.001, a, b, "sill_stone", r=0.004 if a == 0 else 0, color=None if a == 0 else things.shade("sill_stone", 0.55))

    def roof_timber(self):
        """The beams across both rooms: those over the bar run on to the yard's wall, the others end on the partition."""
        for key, first, n, ends in (("front", 0.75, 8, lambda d: Y), ("bar", 8.12, 10, lambda d: Y if d < keet.COUNTER[3] else PART)):
            k = self.own("beams", key)
            for i in range(n):
                d = first + 0.9 * i
                with k.at(0, 0, d):
                    things.adzed(k, L, ends(d), BEAM, plan.CEIL, 0.06, i + (20 if key == "bar" else 0))

    # ------------------------------------------------------------ what stands and what hangs in them
    def furniture(self):
        """What one walks into, in the places of tools/keet_fittings.py."""
        put, at, sp = self.put, plan.at, plan.spots
        u, d = at(sp.COUNTER[0], (sp.COUNTER[1] + sp.COUNTER[3]) / 2)
        put("bar", u, d, -90)
        put("canopy", u, d, -90)
        put("back_bar", *at(sp.BACK_BAR[0], (sp.BACK_BAR[1] + sp.BACK_BAR[3]) / 2), -90)
        for i, s in enumerate(sp.STOOLS):
            put("pub_stool", *at(*s), 17 + 31 * i)
        put("pool_table", *at((sp.POOL[0] + sp.POOL[2]) / 2, (sp.POOL[1] + sp.POOL[3]) / 2), 0)
        put("stove", STOVE, MID, 0)
        put("coal_scuttle", *at(*sp.SCUTTLE), 28)
        chair = lambda u, d, du, dd: put("pub_chair", u, d, round(looking(du, dd), 2))
        for i, (u, v) in enumerate(sp.FRONT_TABLES):
            u, d = at(u, v)
            put("small_table", u, d, 0)
            put("table_set", u, d, 10, 0.74, set=(4, 2)[i])
            for s in (-1, 1):
                chair(u + s * 0.5, d, -s, 0)
        a, b, _ = sp.WALL_TABLE
        for i, v in enumerate(sp.WALL_TABLES):
            u = W - (a + b) / 2
            put("wall_table", u, v, 90)
            put("table_set", u, v, 90, 0.74, set=(0, 3)[i])
            for s in (-1, 1):
                for c in sp.WALL_CHAIRS:
                    chair(W - c, v + s * 0.76, 0, -s)
        put("regulars", *at(*sp.ROUND), 0)
        for u, v, du, dv in sp.round_chairs():
            chair(*at(u, v), -du, dv)
        for i, (u, side) in enumerate(sp.PANS):
            put("wc_high", W - u, END, 0)
            put("basin", W - side, sp.BASINS, 90 if side > 2 else -90)
        put("beer_crates", *at((sp.CRATES[0] + sp.CRATES[2]) / 2, (sp.CRATES[1] + sp.CRATES[3]) / 2), 0)

    def fittings(self):
        """Lamps, curtains, pictures, what hangs on the walls. Nothing of it stands in anyone's way."""
        put, pic = self.put, self.picture
        hang = lambda kind, u, d, y, up=BEAM, turn=0, **more: put(kind, u, d, turn, y, up=round(up - y, 3), **more)
        off = 0.045                                                             # clear of the rail on the boards
        # ---- the front room
        pool = plan.at(2.5, 4.40)
        hang("pool_lamp", *pool, 1.75)
        for u, v in plan.spots.FRONT_TABLES:
            hang("pub_dome", *plan.at(u, v), 1.96, r=0.16, w=1.25)
        for d in (3.45, 6.15):                                                 # over the way from the street door to the bar
            hang("school_lamp", 1.42, d, 2.16)
        put("dart_corner", Y, 6.30, -90)
        put("slate", Y, 5.75, -90, 1.48)
        put("cue_rack", Y - off, 4.40, -90)
        put("stove_wall", STOVE, MID, 0)
        put("savings_box", 2.18, MID, 0, 1.46)
        put("picture_lamp", 2.18, MID, 0, 2.2, long=0.5)
        put("trophies", 4.72, MID, 0, 1.86)
        for u, d, turn in ((L, 2.12, 90), (L, 6.75, 90), (Y, 2.95, -90), (Y, 5.17, -90), (4.72, MID, 0)):
            put("sconce", u, d, turn, 1.62 if u == 4.72 else 1.86, w=0.7)
        put("old_mirror", Y, 1.75, -90, 1.88, w=0.98, h=0.66)
        put("tray", Y, 0.72, -90, 1.86, r=0.17, pic=2, colors=["enamel_green", "enamel_cream", "enamel_red"])
        put("tray", Y, 3.55, -90, 1.92, r=0.15, pic=8)
        put("pin_board", L, 1.15, 90, 1.78)
        pic(L, 4.36, 90, 1.86, 0.5, 0.4, 13, "pub_deep")
        put("coat_rail", L, 5.55, 90, 1.68)
        put("old_mirror", L, 7.18, 90, 1.88, w=0.34, h=0.5, mat="gilt")
        put("tray", 2.03, 0.30, 180, 1.78, r=0.16, pic=5, colors=["enamel_blue_deep", "enamel_white", "enamel_blue_deep"])
        pic(4.98, 0.30, 180, 1.82, 0.34, 0.44, 9, "pub_deep")
        self.windows()
        for key, u0, u1, d0, d1 in ("front", L, Y, 0.30, MID), ("bar", L, Y, BAR, 17.13), ("hall", PART, Y, 11.80, 13.20), ("toilets", PART, Y, 13.30, 17.13):
            k = self.own("under", key)
            k.add([(u, -0.02, d) for u in (u0 - 0.05, u1 + 0.05) for d in (d0 - 0.05, d1 + 0.05)], [(0, 1, 0)] * 4, [(0, 0), (0, 1), (1, 0), (1, 1)], [(0, 1, 2), (1, 3, 2)], "stage_black")
        put("door_mat", 1.0, 0.72, 0, 0.0, "front", w=0.8, h=0.55)
        for i, (u, lean) in enumerate(((5.28, 0.04), (5.21, 0.02))):            # two cues left in the corner
            put("loose_cue", u, 7.36 + 0.07 * i, -90, 0.0, "front", lean=lean, long=1.45 - 0.06 * i)
        k = self.own("hops", "front")
        for d, seed in ((2.55, 4), (5.25, 9)):
            things.hops(k, [(u, BEAM - 0.03 - 0.06 * abs(math.sin((u - L) / (Y - L) * 4 * math.pi)), d - 0.075) for u in np.linspace(L + 0.05, Y - 0.05, 41)], seed)
        # ---- the bar room
        for v in plan.spots.WALL_TABLES:
            hang("fringe_lamp", W - 5.02, v, 1.84, r=0.18, w=0.85)
        hang("fringe_lamp", *plan.at(*plan.spots.ROUND), 1.74, r=0.25, w=1.1, color="#8c3a29")
        for d in (8.12, 11.72):
            hang("school_lamp", 1.75, d, 2.16, w=2.0)
        put("wall_clock", 2.33, BAR, 180, 2.05)
        put("telephone", 2.62, BAR, 180, 1.56)
        put("tray", 1.95, BAR, 180, 1.72, r=0.15, pic=0, colors=["enamel_red", "enamel_cream", "enamel_red"])
        put("paper_rack", L, 10.1, 90, 2.02)
        for u, d, turn in ((L, 12.58, 90), (PART, 13.225, -90), (L, 15.42, 90), (PART, 14.78, -90), (0.62, END, 0), (2.62, END, 0)):
            put("sconce", u, d, turn, 1.84, w=0.7)
        pic(L, 11.3, 90, 1.86, 0.62, 0.46, 4, "pub_deep")
        put("old_mirror", 1.62, END, 0, 1.92, w=1.16, h=0.72)
        put("barometer", L, 15.79, 90, 1.76)
        pic(L, 13.22, 90, 1.88, 0.4, 0.5, 6, "brass_worn")
        pic(L, 16.3, 90, 1.88, 0.5, 0.4, 14, "pub_deep")
        put("jug_shelf", PART, 15.85, -90, 2.0, long=1.9)
        pic(PART, 15.5, -90, 1.62, 0.36, 0.44, 11, "pub_deep")
        pic(PART, 16.2, -90, 1.62, 0.5, 0.38, 7, "brass_worn")
        put("apron_hooks", 4.35, BAR, 180, 1.72)
        pic(4.35, 11.70, 0, 1.72, 0.5, 0.4, 2, "pub_deep")
        put("tray", 3.72, 11.70, 0, 1.84, r=0.15, pic=3, colors=["enamel_green", "enamel_cream", "enamel_green"])
        for i, d in enumerate((8.05, 9.05, 10.05, 11.05)):                       # wooden gratings to stand on behind the bar
            put("grating", 4.17, d, 90, 0.0, "bar", long=0.96, wide=0.86)
        k = self.own("hops", "bar")
        x0, d0, d1 = 2.835, 7.78, 10.86
        things.hops(k, [(x0, 2.30 - 0.075 * abs(math.sin((d - d0) / (d1 - d0) * 3 * math.pi)), d) for d in np.linspace(d0, d1, 41)], 3, 0.085)
        # ---- the hall and the toilets
        put("cage_lamp", 4.2, 12.5, 0, plan.CEIL, "hall", w=3.4)
        put("cage_lamp", 4.2, 13.95, 0, plan.CEIL, "toilets", w=4.2)
        for u, side in plan.spots.PANS:
            put("cage_lamp", W - u, 15.95, 0, plan.CEIL, "toilets", w=3.6)
        put("step", Y, 12.498, -90, 0.0, "hall", w=0.9, h=0.105, deep=0.28)
        put("broom", 3.42, 13.20, 0)
        put("fuse_board", 4.55, 11.80, 180, 1.75)
        put("extinguisher", 3.72, 13.20, 0, 0.5)
        put("hook_rail", 3.55, 11.80, 180, 1.7, long=0.62, coats=[1])
        pic(4.9, 13.20, 0, 1.86, 0.44, 0.34, 10, "brass_worn")
        pic(4.1, 13.30, 180, 1.86, 0.36, 0.46, 12, "pub_deep")
        pic(4.88, 13.30, 180, 1.86, 0.44, 0.34, 1, "brass_worn")
        put("pipes", 4.23, 13.30, 180, 0.16, long=2.3)
        for u in (3.6043, 4.8543):
            put("pipes", u, END, 0, 0.62, long=1.1)
        # ---- Christmas: spruce green along the bar's canopy and over the stove, lights before the front window
        if not self.low:
            k = self.own("green", "bar", "christmas")
            things.S.garland(k, [(2.8, 2.62 - 0.05 * abs(math.sin((d - 7.7) / 3.15 * 5 * math.pi)), d) for d in np.linspace(7.72, 10.86, 36)], 0.045, seed=5)
        k = self.own("green", "front", "christmas")
        things.S.garland(k, curve([(STOVE - 0.66, 1.32, MID - 0.1), (STOVE - 0.62, 1.6, MID - 0.12), (STOVE - 0.3, 1.52, MID - 0.135), (STOVE - 0.12, 1.58, MID - 0.13)], 5), 0.045, seed=7)
        things.S.garland(k, curve([(STOVE + 0.12, 1.58, MID - 0.13), (STOVE + 0.3, 1.52, MID - 0.135), (STOVE + 0.62, 1.6, MID - 0.12), (STOVE + 0.66, 1.32, MID - 0.1)], 5), 0.045, seed=8)
        things.S.string_lights(k, (2.55, 2.5, 0.39), (4.57, 2.5, 0.39), 0.1, 5 if self.low else 11, 31)

    def windows(self):
        """Lace before the lower panes, a valance and short curtains, plants on the sills, a radiator under each of the lane's."""
        put = self.put
        w = plan.BY_NAME["front"].holes[0] if plan.BY_NAME["front"].holes[0][2] > 0.4 else next(h for h in plan.BY_NAME["front"].holes if 0.4 < h[2] < 1.9)
        a, b, lo, hi = w
        put("lace", (a + b) / 2, 0.30, 180, lo + 0.02, "front", w=round(b - a - 0.1, 3), h=0.8, off=-0.055, color=NET)
        put("drapes", (a + b) / 2, 0.30, 180, lo - 0.12, "front", w=round(b - a + 0.26, 3), h=round(hi - lo + 0.2, 3), off=0.112, back=True, parts=[[0.0, 0.15, 6, -1], [0.85, 1.0, 6, 1]], seed=9)
        put("sill_pots", (a + b) / 2, 0.255, 180, lo + 0.004, "front", at=[-0.62, 0.6] if self.low else [-0.62, 0.05, 0.6], seed=2)
        for i, (a, b, lo, hi) in enumerate(plan.BY_NAME["lane"].holes):
            room, m = ("front", "bar", "bar")[i], (a + b) / 2
            put("lace", L, m, 90, lo + 0.02, room, w=round(b - a - 0.1, 3), h=0.56, off=-0.055, color=NET)
            put("drapes", L, m, 90, lo - 0.1, room, w=round(b - a + 0.24, 3), h=round(hi - lo + 0.18, 3), off=0.112, back=True, parts=[[0.0, 0.18, 5, -1], [0.82, 1.0, 5, 1]], seed=11 + i)
            put("sill_pots", 0.255, m, 90, lo + 0.004, room, at=[(-0.3, 0.28), (0.32,), (-0.28, 0.3)][i][:1 if self.low else 2], seed=5 + i)
            if i != 1:                                                          # (the door between the rooms stands open before the middle one)
                put("iron_radiator", L, m, 90, 0.0, room, long=1.08)


# What one looks through besides the holes in the plan's walls: nothing here.
def more_through():
    return []


# The pieces big enough to throw a shadow in the sun that falls in, and to be seen from out of doors.
BIG = ("bar", "canopy", "back_bar", "pool_table", "pool_lamp", "stove", "stove_wall", "pub_chair", "small_table", "wall_table", "regulars", "pub_stool", "drapes", "lace", "sill_pots", "woodwork", "frames", "beams", "door_leaf",
       "pub_dome", "fringe_lamp", "school_lamp", "basin", "coat_rail", "savings_box", "trophies", "wash_basin", "wc_high", "beer_crates", "green", "hops", "jug_shelf", "iron_radiator")

LOW_LIGHT = 2                                                               # Low's light in 512 and 256 dots: 3.5 cm each on a wall

# What stands round it, for the daylight that gets in (tools/sparrenhof_inside.py): the town's model, which lies at an origin of
# its own (tools/town/houses.json), without its far version and the café's own glass and doors.
AROUND = dict(file="web/public/models/town.glb", shift=(520.0 - plan.ORIGIN[0], keet.terrain(520.0, -775.0) - keet.FLOOR_RELIEF + FL, -775.0 - plan.ORIGIN[1]), drop=("far_", "near_corner_", "near_shut_"))

# For the pictures to judge it by (tools/sparrenhof_inside.py --look): the eye (u, over the floor, d), what it looks at.
VIEWS = {
    "yoshi": ((1.95, 1.95, 0.62), (2.35, 1.2, 6.6)), "front": ((1.0, 1.62, 0.9), (4.3, 1.0, 6.4)), "front2": ((5.0, 1.62, 6.9), (1.6, 1.0, 0.9)), "stove": ((2.6, 1.5, 4.9), (3.4, 1.05, 7.5)), "pool": ((1.5, 1.6, 6.2), (3.5, 0.9, 3.9)),
    "darts": ((3.0, 1.6, 5.9), (5.4, 1.6, 6.0)), "coats": ((2.6, 1.55, 5.2), (0.3, 1.45, 5.6)), "coat": ((1.0, 1.6, 6.7), (0.4, 1.35, 5.6)), "window": ((3.3, 1.6, 3.5), (3.4, 1.2, 0.3)), "savings": ((2.2, 1.6, 6.3), (2.1, 1.6, 7.5)),
    "bardoor": ((1.05, 1.62, 7.9), (2.6, 1.05, 12.2)), "bar": ((1.5, 1.62, 11.1), (4.3, 1.25, 8.6)), "atbar": ((2.2, 1.6, 9.25), (5.4, 1.35, 9.5)), "barclose": ((2.5, 1.55, 9.6), (3.3, 1.15, 8.6)), "back": ((1.75, 1.62, 16.9), (2.2, 1.1, 8.4)),
    "round": ((1.0, 1.6, 14.6), (2.0, 0.85, 16.3)), "wall": ((2.6, 1.55, 11.4), (0.5, 1.2, 12.6)), "behind": ((4.2, 1.65, 11.3), (3.9, 1.0, 7.7)), "clock": ((1.9, 1.6, 10.2), (2.2, 1.6, 7.7)),
    "hall": ((3.3, 1.6, 12.2), (5.4, 1.1, 12.8)), "toilets": ((3.3, 1.6, 13.6), (5.2, 1.2, 14.6)), "toilet": ((3.6, 1.6, 14.95), (3.7, 0.9, 17.1)), "floor": ((2.0, 1.5, 1.6), (2.3, 0.0, 3.2)),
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
