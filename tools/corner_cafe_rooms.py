"""The rooms of the café on the corner put together: floors, walls, ceilings, the panelling, the lamps and every piece of
furniture in its place. Numbers only (numpy, no Blender).

The rooms, walls, doors and windows are tools/corner_cafe_plan.py, the joiner's work tools/corner_cafe_joinery.py, the furniture
tools/corner_cafe_things.py. What comes out is as the Sparrenhof's (tools/sparrenhof_rooms.py, whose `Rooms` this goes on from),
so the same tools light and pack it: `--cafe corner_cafe` for tools/sparrenhof_inside.py and tools/sparrenhof_pack.py.

Heights here are over the floor; the plan's are over the ground at the model's origin (`FL` is between them).
"""
import math

import numpy as np

import corner_cafe_plan as plan
import corner_cafe_things as things
import sparrenhof_rooms as base
from corner_cafe_joinery import MATS, SUNK, THIN, around, curve, framed, inset, plane, run, shade
from sparrenhof_rooms import corners, world, world_way  # noqa: F401 (for the tools that light and pack it)

FL = plan.FL
ROOMS = ["taproom", "cards", "passage", "billiard", "toilets"]              # each its own meshes in the game
KEY = {"Taproom": "taproom", "Card room": "cards", "Café passage": "passage", "Billiard room": "billiard", "Toilet": "toilets"}
# Where each room is seen from for what shines in it (u, over the floor, d), and the box its walls make (u, d, height).
SEEN = {
    "taproom": ((3.35, 1.55, 4.9), (0.30, 6.55, 0.30, 9.47, 2.95)), "cards": ((7.75, 1.5, 2.6), (6.75, 9.50, 0.30, 5.00, 2.75)),
    "passage": ((10.35, 1.55, 2.6), (9.65, 12.05, 0.62, 5.00, 2.75)), "billiard": ((9.95, 1.5, 8.3), (6.75, 10.75, 5.15, 9.47, 2.62)),
    "toilets": ((11.4, 1.55, 6.95), (10.90, 12.05, 5.15, 7.75, 2.4)),
}

# The rooms' own faces: colour (the light that bounces off takes it), pattern (web/src/world/cafeTiles.ts, cafeRoomsLook.ts), roughness.
FACES = {
    "floor_cement": ("#8d7358", "tile_cement", 0.34, 0), "floor_frieze": ("#7a5f49", "tile_frieze", 0.34, 0), "floor_edge": ("#3a3430", "tile_quarry", 0.36, 0),
    "floor_check": ("#837a6a", "tile_check", 0.24, 0), "floor_red": ("#74402f", "tile_quarry", 0.4, 0), "floor_pine": ("#8f6638", "boards", 0.4, 0),
    "plaster_ochre": ("#bd9f70", "plaster_smoke", 0.85, 0), "ceiling_smoke": ("#d9c596", "plaster_smoke", 0.9, 0),
    "plaster_straw": ("#cdb380", "plaster_smoke", 0.85, 0), "ceiling_cream": ("#e2d5b4", "plaster_smoke", 0.9, 0),
    "plaster_buff": ("#d3c096", "plaster_smoke", 0.85, 0), "dado_brown": ("#745239", "paint", 0.34, 0), "boards_brown": ("#68452e", "boards_wall", 0.4, 0),
    "ceiling_boards_cream": ("#d8c9a3", "boards_ceiling", 0.55, 0), "tile_cream_wall": ("#d9d2b8", "tile_wall", 0.13, 0), "plaster_pale": ("#ddd2b4", "plaster_smoke", 0.85, 0),
    "shaft": ("#cbb98d", "plaster_smoke", 0.9, 0),
}
MATS.update(FACES)
OAK, DEEP = "oak_brown", "oak_deep"

# How each room is finished: the height of the low part of its walls and what it is of (`panel`: framed panelling before it, in
# that wood or paint), the wall over it, the ceiling, its woodwork.
LOOK = {
    "Taproom": dict(dado=1.45, panel=OAK, face=OAK, wall="plaster_ochre", ceil="ceiling_smoke", wood=OAK, skirt=0.15, cornice=True, each=0.5, reveal="cream_paint", door=OAK),
    "Card room": dict(dado=1.06, panel="green_wood", face="green_wood", wall="plaster_straw", ceil="ceiling_cream", wood="green_wood", skirt=0.14, cornice=True, each=0.52, reveal="cream_paint", door="green_wood"),
    "Café passage": dict(dado=1.28, panel=None, face="dado_brown", wall="plaster_buff", ceil="ceiling_cream", wood="brown_paint", skirt=0.16, cornice=True, reveal="brown_paint", door="brown_paint"),
    "Billiard room": dict(dado=1.12, panel=None, face="boards_brown", wall="plaster_straw", ceil="ceiling_boards_cream", wood="brown_paint", skirt=0.13, cornice=False, reveal="brown_paint", door="brown_paint"),
    "Toilet": dict(dado=1.5, panel=None, face="tile_cream_wall", wall="plaster_pale", ceil="ceiling_cream", wood="cream_paint", skirt=0, cornice=False, reveal="cream_paint", door="cream_paint"),
}
FLOORS = {"cement": "floor_cement", "pine": "floor_pine", "check": "floor_check", "quarry": "floor_red"}
FRONT = 0.02                     # how far the panelling's front stands before the wall
# Where a wall has no panelling: something stands before it from the floor up.
COVERED = {"bar_wall": [(3.81, 7.14)], "chimney": [(plan.CHIMNEY[0], plan.CHIMNEY[1])]}
# The taproom's floor, round it once, and how far in the frieze and the patterned field begin.
FLOOR = [(plan.CUT, 0.30), (6.55, 0.30), (6.55, 9.47), (0.30, 9.47), (0.30, plan.CUT), (plan.EDGE, plan.CUT), (plan.CUT, plan.EDGE)]
BAND, FRIEZE = 0.2, 0.4
SHAFT = (11.15, 12.05, 2.40, 5.00, 4.1)              # over the stair the ceiling is open, up to here

for _name, _value in dict(plan=plan, things=things, FL=FL, ROOMS=ROOMS, KEY=KEY, SEEN=SEEN, LOOK=LOOK, FLOORS=FLOORS).items():
    setattr(base, _name, _value)                    # what tools/sparrenhof_rooms.py works from


def border(e):
    """The taproom's floor `e` in from its walls: five corners, the last side along the slanting door."""
    c = plan.CUT + plan.EDGE + e * math.sqrt(2)
    return [(c - 0.30 - e, 0.30 + e), (6.55 - e, 0.30 + e), (6.55 - e, 9.47 - e), (0.30 + e, 9.47 - e), (0.30 + e, c - 0.30 - e)]


# The slanting wall behind the corner door: from where to where along it (the plan's `slant`), those two places on the plan,
# and how a moulding is cut there: both its corners stand out into the room, 45 degrees round.
_s0 = -(plan.CUT - plan.slant(0, plan.SLANT)[0]) * math.sqrt(2)
SLANT_ENDS = (_s0, plan.SL - _s0)
SLANTING = [plan.slant(s, plan.SLANT) for s in SLANT_ENDS]
WIDE = math.tan(math.pi / 8)


class Rooms(base.Rooms):
    # What tools/keet_rooms.py has its own of: which kind of leaf hangs where (the others are panelled), what lines a doorway.
    STYLE = {"hoek-front": "front", "hoek-side": "side", "hoek-yard": "yard", "hoek-back": "glass"}
    LINING = {"bar_wall": OAK, "middle": "brown_paint"}

    def kit(self, name, seed=7):
        k = super().kit(name, seed)
        if not self.low:
            k.cut = 0.2                      # the light is worked out at a face's corners: the big boards and panels need more of them
        return k

    # ------------------------------------------------------------ floors, walls, ceilings
    def shell(self):
        self.taproom_floor()
        for r in plan.ROOMS:
            key, look, (u0, u1, d0, d1) = KEY[r["n"]], LOOK[r["n"]], r["r"]
            top = r["ceil"] - FL
            if key == "taproom":
                continue
            c = self.chart(key, u1 - u0, d1 - d0)
            ring = [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]
            self.face(key, FLOORS[r["floor"]], [(u, 0, d) for u, d in ring], (0, 1, 0), ring, c, [(u - u0, d - d0) for u, d in ring])
            c = self.chart(key, u1 - u0, d1 - d0, 0.5)
            for a, b, p, q in ([(u0, SHAFT[0], d0, d1), (SHAFT[0], u1, d0, SHAFT[2])] if key == "passage" else [(u0, u1, d0, d1)]):
                ring = [(a, p), (b, p), (b, q), (a, q)]
                self.face(key, look["ceil"], [(u, top, d) for u, d in ring], (0, -1, 0), ring, c, [(u - u0, d - d0) for u, d in ring])
        for s in self.sides:
            self.wall(s)
        self.slanting()
        self.shaft()

    def taproom_floor(self):
        """Patterned tiles in a frieze, a plain dark band along the walls; and the ceiling over it."""
        c = self.chart("taproom", 6.25, 9.17)
        at = lambda ring: [(u - 0.30, d - 0.30) for u, d in ring]

        def lay(mat, ring, uv=None, y=0.0, way=1, chart=c):
            self.face("taproom", mat, [(u, y, d) for u, d in ring], (0, way, 0), uv or ring, chart, at(ring))
        a, b = border(BAND), border(FRIEZE)
        lay("floor_cement", b, [(u - b[1][0], d - b[1][1]) for u, d in b])
        for i in range(5):
            j = (i + 1) % 5
            (p, q), (P, Q) = (a[i], a[j]), (b[i], b[j])
            ln = math.dist(p, q)
            way = ((q[0] - p[0]) / ln, (q[1] - p[1]) / ln)
            run_ = lambda x: (x[0] - p[0]) * way[0] + (x[1] - p[1]) * way[1] - ln / 2
            across = lambda x: abs((x[0] - p[0]) * way[1] - (x[1] - p[1]) * way[0])
            lay("floor_frieze", [p, q, Q, P], [(run_(x) + 8.0, across(x)) for x in (p, q, Q, P)])
        o = FLOOR
        for ring in ([o[0], o[1], a[1], a[0]], [o[1], o[2], a[2], a[1]], [o[2], o[3], a[3], a[2]], [o[3], o[4], a[4], a[3]], [o[4], o[5], a[4]], [o[5], o[6], a[0], a[4]], [o[6], o[0], a[0]]):
            lay("floor_edge", ring)
        c = self.chart("taproom", 6.25, 9.17, 0.5)
        top, m = plan.TC - FL, LOOK["Taproom"]["ceil"]
        E, C = plan.EDGE, plan.CUT
        for ring in ([(6.55, 9.47), (0.30, 9.47), (0.30, C), (E, C), (C, C), (6.55, C)], [(6.55, 0.30), (6.55, C), (C, C), (C, E), (C, 0.30)], [(E, C), (C, C), (C, E)]):
            lay(m, ring, None, top, -1, c)

    def wall(self, s):
        """A wall's face: its low part and what is over it, each with a light of its own (behind panelling next to none)."""
        key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
        top, h = s.top(s.a0), look["dado"]
        long = s.a1 - s.a0
        low, high = self.chart(key, long, h, 0.1 if look["panel"] else 1.0), self.chart(key, long, top - h)
        cuts = sorted({s.a0, s.a1, *[c for q in s.holes for c in q[:2]]})
        n = (0, 0, s.sign) if s.axis == "u" else (s.sign, 0, 0)
        for p, q in zip(cuts, cuts[1:]):
            mid, y, spans = (p + q) / 2, 0.0, []
            for o in sorted((o for o in s.holes if o[0] < mid < o[1]), key=lambda o: o[2]):
                if o[2] > y + 1e-6:
                    spans.append((y, o[2]))
                y = max(y, o[3])
            if top > y + 1e-6:
                spans.append((y, top))
            for lo, hi in spans:
                for a, b, c, mat, foot in ((lo, min(hi, h), low, look["face"], 0.0), (max(lo, h), hi, high, look["wall"], h)):
                    if b - a > 1e-6:
                        ring = [(p, a), (q, a), (q, b), (p, b)]
                        self.face(key, mat, [s.point(x, y) for x, y in ring], n, ring, c, [(x - s.a0, y - foot) for x, y in ring])

    def slanting(self):
        """The wall aslant behind the corner door, with the door's hole in it."""
        look, top, h = LOOK["Taproom"], plan.TC - FL, LOOK["Taproom"]["dado"]
        s0, s1 = SLANT_ENDS
        low, high = self.chart("taproom", s1 - s0, h, 0.1), self.chart("taproom", s1 - s0, top - h)
        head = plan.S_HEAD - FL
        for a, b, lo, hi in ((s0, plan.S0, 0, h), (plan.S1, s1, 0, h), (s0, plan.S0, h, head), (plan.S1, s1, h, head), (s0, plan.S0, head, top), (plan.S0, plan.S1, head, top), (plan.S1, s1, head, top)):
            ring = [(a, lo), (b, lo), (b, hi), (a, hi)]
            pts = [(plan.slant(s, plan.SLANT)[0], y, plan.slant(s, plan.SLANT)[1]) for s, y in ring]
            under = hi <= h
            self.face("taproom", look["face"] if under else look["wall"], pts, (plan.SN[0], 0, plan.SN[1]), ring, low if under else high, [(s - s0, y - (0 if under else h)) for s, y in ring])
        self.slant_ends = (s0, s1)

    def shaft(self):
        """The well over the stair, going up into the dark."""
        u0, u1, d0, d1, up = SHAFT
        lo = plan.HC - FL
        for p, q, n in (((u1, d0), (u1, d1), (-1, 0, 0)), ((u0, d0), (u0, d1), (1, 0, 0)), ((u0, d1), (u1, d1), (0, 0, -1)), ((u0, d0), (u1, d0), (0, 0, 1))):
            long = math.dist(p, q)
            c = self.chart("passage", long, up - lo, 0.6)
            self.face("passage", "shaft", [(p[0], lo, p[1]), (q[0], lo, q[1]), (q[0], up, q[1]), (p[0], up, p[1])], n, [(0, lo), (long, lo), (long, up), (0, up)], c, [(0, 0), (long, 0), (long, up - lo), (0, up - lo)])
        ring = [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]
        c = self.chart("passage", u1 - u0, d1 - d0, 0.4)
        self.face("passage", "shaft", [(u, up, d) for u, d in ring], (0, -1, 0), ring, c, [(u - u0, d - d0) for u, d in ring])

    # ------------------------------------------------------------ the joiner's work along the walls
    def ends(self, s, a, b):
        """How a moulding on this side ends at a and b, in its own x from the lesser to the greater: -1 into an inner corner,
        1 round an outer one, WIDE round the one at the slanting wall, 0 straight (at a door)."""
        out = []
        for at, way in ((a, -1), (b, 1)):
            if abs(at - (s.a0 if way < 0 else s.a1)) > 1e-6:
                out.append(0)
                continue
            if any(math.dist((at, s.at) if s.axis == "u" else (s.at, at), e) < 0.03 for e in SLANTING):
                out.append(WIDE)
                continue
            p = (at + way * 0.03, s.at + s.sign * 0.03) if s.axis == "u" else (s.at + s.sign * 0.03, at + way * 0.03)
            q = (at + way * 0.03, s.at - s.sign * 0.03) if s.axis == "u" else (s.at - s.sign * 0.03, at + way * 0.03)
            r, r2 = base.room_at(*p), base.room_at(*q)
            out.append(1 if r and r2 and r["n"] == r2["n"] == s.room["n"] else 0 if r and r["n"] == s.room["n"] else -1)
        return out if s.flip > 0 else out[::-1]

    def woodwork(self):
        kits = {}
        for s in self.sides:
            key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
            k = kits.get(key) or kits.setdefault(key, self.own("woodwork", key))
            h, wood, panel = look["dado"], look["wood"], look["panel"]
            covered = COVERED.get(s.wall.name, []) if key == "taproom" and s.axis == s.wall.along and (s.wall.name != "chimney" or s.sign < 0) else []
            holes = [*s.holes, *[(max(a, s.a0), min(b, s.a1), 0.0, 9.0) for a, b in covered if b > s.a0 and a < s.a1]]
            with s.place(k):
                self.along(k, s, look, holes)
                if look["cornice"]:
                    t = s.top(s.a0)
                    x0, x1 = s.span(s.a0, s.a1)
                    run(k, x0, x1, [(0, t - 0.15), (0.012, t - 0.148), (0.016, t - 0.132), (0.028, t - 0.124), (0.04, t - 0.08), (0.075, t - 0.04), (0.1, t - 0.03), (0.104, t - 0.014), (0.13, t - 0.012), (0.13, t)], "plaster_part",
                        ends=False, mitre=self.ends(s, s.a0, s.a1))
        # the slanting wall beside the corner door
        k, look = kits["taproom"], LOOK["Taproom"]
        s0, s1 = self.slant_ends
        with self.on_slant(k):
            for a, b in ((s0, plan.S0), (plan.S1, s1)):
                m = (WIDE if a == s0 else 0, WIDE if b == s1 else 0)
                plane(k, a - FRONT * m[0], b + FRONT * m[1], look["skirt"], look["dado"], -FRONT, OAK, "y")
                run(k, a, b, self.foot(look["skirt"]), OAK, ends=False, z=-FRONT, mitre=m)
                run(k, a, b, self.cap(look["dado"]), OAK, ends=False, z=-FRONT, mitre=m)
            t = plan.TC - FL
            run(k, s0, s1, [(0, t - 0.15), (0.012, t - 0.148), (0.016, t - 0.132), (0.028, t - 0.124), (0.04, t - 0.08), (0.075, t - 0.04), (0.1, t - 0.03), (0.104, t - 0.014), (0.13, t - 0.012), (0.13, t)], "plaster_part", ends=False, mitre=(WIDE, WIDE))

    def on_slant(self, k):
        """Build on the slanting wall: x along it from the square's side (the plan's `slant`), the room before it."""
        u, d = plan.slant(0, plan.SLANT)
        return k.at(u, 0, d, math.degrees(math.atan2(plan.SN[0], -plan.SN[1])))

    @staticmethod
    def foot(h):
        return [(0, 0), (0.02, 0), (0.02, h - 0.045), (0.013, h - 0.035), (0.016, h - 0.022), (0.007, h - 0.006), (0, h)]

    @staticmethod
    def cap(h):
        return [(0, h - 0.055), (0.008, h - 0.05), (0.012, h - 0.036), (0.03, h - 0.02), (0.038, h - 0.016), (0.041, h - 0.006), (0.036, h + 0.004), (0.02, h + 0.006), (-FRONT, h + 0.007)]

    def along(self, k, s, look, holes):
        """Panelling, skirting and the rail on top of a wall's low part, between its doors and under its windows."""
        h, wood, panel, skirt = look["dado"], look["wood"], look["panel"], look["skirt"]
        z = -FRONT if panel else 0.0
        cuts = sorted({s.a0, s.a1, *[c for o in holes if o[2] < h for c in o[:2]]})
        for a, b in zip(cuts, cuts[1:]):
            mid = (a + b) / 2
            over = [o for o in holes if o[0] < mid < o[1] and o[2] < h]
            top = min([h, *[o[2] - 0.03 for o in over]])
            if top < 0.3 or b - a < 0.004:
                continue
            x0, x1 = s.span(a, b)
            e = self.ends(s, a, b)
            if skirt:
                run(k, x0, x1, self.foot(skirt), wood, ends=False, z=z, mitre=e)
            if panel:
                p, q = x0 - (FRONT * WIDE if e[0] == WIDE else 0), x1 + (FRONT * WIDE if e[1] == WIDE else 0)      # on to the slanting wall's
                if q - p < 0.24:
                    plane(k, p, q, skirt, top, z, panel, "y")
                else:
                    framed(k, p, q, skirt, top, panel, each=look["each"], stile=0.09, foot=0.07, head=0.09, z=z)
                for x, w, end in ((x0, -1, e[0]), (x1, 1, e[1])):               # its edge at a door, round an outer corner
                    if end in (0, 1):
                        k.quad((x, 0, z), (0, top, 0), (0, 0, -z), (w, 0, 0), panel)
            if not over and skirt:
                run(k, x0, x1, self.cap(h), wood, ends=False, z=z, mitre=e)

    # ------------------------------------------------------------ round the doors and the windows
    CASING = ((0.0, 0.0), (0.0, 0.03), (0.007, 0.036), (0.016, 0.034), (0.024, 0.026), (0.062, 0.028), (0.072, 0.036), (0.082, 0.036), (0.088, 0.03), (0.088, 0.0))

    def openings(self):
        kits = {}
        for s in self.sides:
            key, look, w = KEY[s.room["n"]], LOOK[s.room["n"]], s.wall
            k = kits.get(key) or kits.setdefault(key, self.own("frames", key))
            thick = (w.box[3] - w.box[2]) if s.axis == "u" else (w.box[1] - w.box[0])
            with s.place(k):
                for a, b, lo, hi in s.holes:
                    x0, x1 = s.span(a, b)
                    if w.name == "shut_front":
                        continue
                    if lo > 0.4:
                        self.window(k, look, x0, x1, lo, hi, 2 if x1 - x0 > 1 else 1)
                    elif w.outer:
                        self.street_door(k, look, x0, x1, lo, hi, thick)
                    else:
                        self.doorway(k, s, look, x0, x1, hi, thick)
        # the slanting wall's
        k = kits["taproom"]
        with self.on_slant(k):
            around(k, plan.S0, plan.S1, 0, plan.S_HEAD - FL, self.CASING, OAK, sides="lrt")
            for x, way in ((plan.S0, 1), (plan.S1, -1)):
                k.quad((x, 0, 0), (0, plan.S_HEAD - FL, 0), (0, 0, plan.SLANT), (way, 0, 0), OAK)
            k.quad((plan.S0, plan.S_HEAD - FL, 0), (plan.S1 - plan.S0, 0, 0), (0, 0, plan.SLANT), (0, -1, 0), OAK)
            k.box(plan.S0, plan.S1, -0.03, 0.004, 0.0, plan.SLANT, "slate", r=0)
            self.stops(k, plan.S0, plan.S1, 0, plan.S_HEAD - FL, plan.SLANT - 0.0235, plan.SLANT - 0.004, OAK)

    @staticmethod
    def stops(k, x0, x1, lo, hi, z0, z1, wood):
        """What an outer door's leaf shuts against, on the side it doesn't open to: a dark strip all round it, like the gap one
        sees round any door, and a sill of blue stone (nobody looks through under it)."""
        t = 0.016
        for box in ((x0, x0 + t, lo, hi), (x1 - t, x1, lo, hi), (x0 + t, x1 - t, hi - t, hi), (x0 + t, x1 - t, lo - 0.03, lo + 0.013)):
            if box[2] < lo:
                k.box(*box, z0, z1, "slate", r=0)
            else:
                k.box(*box, z0, z1, wood, r=0, color=shade(wood, 0.6))

    def window(self, k, look, x0, x1, lo, hi, lights):
        """A window from inside: a moulded casing, a deep sill, its reveals, the back of its frame."""
        deep = 0.108
        wood, paint = look["wood"], look["reveal"]
        around(k, x0, x1, lo, hi, self.CASING, wood, sides="lrt", z=-0.0)
        for x, way in ((x0, 1), (x1, -1)):
            k.quad((x, lo, -0.0), (0, hi - lo, 0), (0, 0, deep), (way, 0, 0), paint)
        k.quad((x0, hi, 0), (x1 - x0, 0, 0), (0, 0, deep), (0, -1, 0), paint)
        run(k, x0 - 0.105, x1 + 0.105, [(-0.0, lo - 0.05), (0.036, lo - 0.046), (0.05, lo - 0.028), (0.075, lo - 0.026), (0.082, lo - 0.013), (0.075, lo), (0.0, lo + 0.002)], wood)
        plane_y = lo + 0.002
        k.quad((x0, plane_y, 0), (x1 - x0, 0, 0), (0, 0, deep), (0, 1, 0), wood)
        f = 0.06                                                           # the frame's back, a bar in the middle of a wide one
        z0, z1 = deep - 0.004, deep + 0.012
        for box in ((x0, x0 + f, lo, hi), (x1 - f, x1, lo, hi), (x0 + f, x1 - f, hi - f, hi), (x0 + f, x1 - f, lo, lo + f)):
            k.box(*box, z0, z1, "cream_paint", r=0.004)
        for i in range(1, lights):
            x = x0 + (x1 - x0) * i / lights
            k.box(x - 0.045, x + 0.045, lo + f, hi - f, z0, z1, "cream_paint", r=0.004)

    def street_door(self, k, look, x0, x1, lo, hi, thick):
        """A door to the street or the yard from inside: casing, reveals up to its leaf, its doorstep."""
        wood = look["wood"]
        around(k, x0, x1, 0, hi, self.CASING, wood, sides="lrt")
        deep = 0.1 if thick > 0.4 else thick - 0.14
        for x, way in ((x0, 1), (x1, -1)):
            k.quad((x, 0, 0), (0, hi, 0), (0, 0, deep), (way, 0, 0), wood)
        k.quad((x0, hi, 0), (x1 - x0, 0, 0), (0, 0, deep), (0, -1, 0), wood)
        f = 0.07
        z0 = 0.03 if thick > 0.4 else 0.09
        e = 0.0015                                                         # over the town model's own white frame, which stands in it
        for box in ((x0, x0 + f + e, lo, hi), (x1 - f - e, x1, lo, hi), (x0 + f, x1 - f, hi - f - e, hi)):
            k.box(*box, z0 - 0.004, z0 + 0.055, wood, r=0.002)              # short of that frame's face to the street: it stays white
        outwards = thick <= 0.4                                             # the yard's door opens that way
        self.stops(k, x0 + f, x1 - f, lo if lo > 0.05 else 0, hi - f, *((z0 - 0.009, z0 + 0.0135) if outwards else (z0 + 0.0275, z0 + 0.0495)), wood)
        if lo > 0.05:                                                       # up a step to the yard
            k.box(x0, x1, lo - 0.045, lo + 0.002, -0.03, deep + 0.1, "slate", r=0.006)
            plane(k, x0, x1, 0, lo - 0.045, -0.002, "slate")
        else:
            k.box(x0, x1, -0.03, 0.004, 0.0, deep, "slate", r=0)

    def doorway(self, k, s, look, x0, x1, hi, thick):
        """A door or a wide way between two rooms: a casing on this side, and half the lining and the sill (the other half is the
        other room's: either may be drawn alone)."""
        wood = look["wood"]
        around(k, x0, x1, 0, hi, self.CASING, wood, sides="lrt")
        name, t, half = s.wall.name, 0.014, thick / 2
        lining = self.LINING.get(name) or self.LINING.get("", "cream_paint")
        for x, way in ((x0, 1), (x1, -1)):
            k.box(*sorted((x, x + way * t)), 0, hi, 0.0, half, lining, r=0)
        k.box(x0, x1, hi - t, hi, 0.0, half, lining, r=0)
        k.box(x0 + t, x1 - t, -0.03, 0.005, -0.004, half, "oak_red" if name == "bar_wall" else "slate", r=0)
        if x1 - x0 < 1.15:
            for z0, z1 in self.stop(s, *s.span(x0, x1)):                       # what the leaf shuts against
                for box in ((x0 + t, x0 + 0.034, 0.005, hi - t), (x1 - 0.034, x1 - t, 0.005, hi - t), (x0 + 0.034, x1 - 0.034, hi - 0.034, hi - t)):
                    k.box(*box, z0, z1, lining, r=0)
        elif x1 - x0 > 1.5:                                                    # the wide way: a carved bracket in each corner under a beam
            for x, way in ((x0 + t, 1), (x1 - t, -1)):
                with k.at(x, hi - t, 0.045, tilt=-90):
                    ring = [(0, 0), (way * 0.44, 0), (way * 0.44, -0.035), *[(way * (0.44 - 0.395 * math.sin(q)), -0.035 - 0.405 * (1 - math.cos(q))) for q in np.linspace(0.12, math.pi / 2, 5 if k.low else 11)], (0, -0.47)]
                    k.slab(ring, 0, 0.03, OAK, r=0.004)
                k.ball(0.021, OAK, x + way * 0.02, hi - t - 0.49, 0.06, 10, 6)
            k.box(x0 + t, x1 - t, hi - t - 0.05, hi - t, 0.03, 0.06, OAK, r=0.004)

    def doors(self):
        """The doors' leaves, each where it stands at the start of a game (the game swings them: `door` says which one it is)."""
        for d in plan.DOORS:
            h = d["y"][1] - d["y"][0]
            for i, l in enumerate(d["leaves"]):
                (au, ad), (bu, bd) = l["a"], l["b"]
                w = math.hypot(bu - au, bd - ad)
                eu, ed = (bu - au) / w, (bd - ad) / w
                turn = math.degrees(math.atan2(ed, eu)) + (math.degrees(l["wide"] * l["swing"]) if d.get("open") else 0)
                outer = plan.OUT.get(d["wall"])
                faces, out, rooms = [], 0, []
                for s in (-1, 1):                                      # what is on its two sides: -z of the piece is (ed, -eu) in the plan
                    way = (-ed * s, eu * s)
                    if outer and way[0] * outer[0] + way[1] * outer[1] > 0:
                        out = s
                        faces.append(["white_paint", l["color_out"]])
                        continue
                    r = next(r for r in (base.room_at((au + bu) / 2 + way[0] * q, (ad + bd) / 2 + way[1] * q) for q in (0.15, 0.3, 0.6, 0.9)) if r)
                    rooms.append(KEY[r["n"]])
                    faces.append([LOOK[r["n"]]["door"], None])
                more = dict(w=round(w, 3), h=round(h, 3), style=self.STYLE.get(d["id"], "panel"), near=faces[0], far=faces[1], out=out)
                if not outer:
                    more["inner"] = True
                self.put("door_leaf", au, ad, turn, d["y"][0] - FL, rooms[0], **more)
                self.places[-1]["door"] = [d["id"], i]

    def roof_timber(self):
        """The taproom's two beams on their corbels, the rose the lamp hangs from, rafters over the billiard."""
        k, top = self.own("beams", "taproom"), plan.TC - FL
        for d in (3.75, 6.60):
            k.box(0.30, 6.55, top - 0.2, top, d - 0.1, d + 0.1, DEEP, r=0.012, skip="+y" if self.low else "", grain="x")
            for s in (-1, 1):                                                    # a bead along its lower edges
                k.sweep([(0.30, top - 0.17, d + s * 0.1), (6.55, top - 0.17, d + s * 0.1)], 0.007, DEEP, sides=6, caps=False)
            for u, way in ((0.30, 1), (6.55, -1)):
                with k.at(u, top - 0.2, d + 0.075, tilt=-90):
                    k.slab([(0, 0), (way * 0.3, 0), (way * 0.29, -0.04), (way * 0.2, -0.07), (way * 0.12, -0.14), (way * 0.09, -0.22), (0, -0.26)], 0, 0.15, DEEP, r=0.006)
        with k.at(3.0, top, 5.18):
            things.ceiling_rose(k)
        k = self.own("beams", "billiard")
        for u in (7.75, 9.62):
            k.box(u - 0.06, u + 0.06, plan.BC - FL - 0.14, plan.BC - FL, 5.15, 9.47, "brown_paint", r=0.01, grain="z")

    def furniture(self):
        room = {"bar": "taproom", "stair": "passage", "chimney": "taproom"}
        for t in plan.THINGS:
            more = {k: v for k, v in t.items() if k not in ("kind", "u", "d", "turn", "y", "solid", "out", "season")}
            u, d, turn = t["u"], t["d"], t["turn"]
            if "out" in t:                                                       # a chair round a table's middle, looking to it
                a = math.radians(turn)
                u, d, turn = u + t["out"] * math.sin(a), d - t["out"] * math.cos(a), turn + 180
            self.put(t["kind"], u, d, turn, t["y"], room.get(t["kind"]), t.get("season"), **more)

    def fittings(self):
        """Lamps, curtains, pictures, what hangs on the walls and stands on the tables. Nothing of it stands in anyone's way."""
        put, pic = self.put, self.picture
        tap, card, hall, back, small = plan.TC - FL, plan.PC - FL, plan.HC - FL, plan.BC - FL, plan.SC - FL
        lamp = lambda kind, u, d, y, up, turn=0, room=None, **more: put(kind, u, d, turn, y, room, up=round(up - y, 3), **more)
        # ---- the taproom
        lamp("chandelier", 3.0, 5.18, 2.27, tap - 0.05)
        for d in (3.95, 5.15, 6.35):
            lamp("dome_lamp", 4.86, d, 1.93, tap, r=0.155)
        for u, d in ((2.25, 2.3), (4.7, 2.3), (1.7, 8.05), (5.35, 8.3)):
            lamp("globe_pendant", u, d, 2.33, tap, r=0.12)
        for u, d, turn in ((0.30, 4.81, 90), (0.30, 9.1, 90), (4.55, 9.47, 0), (6.55, 3.3, -90)):
            put("wall_arm", u, d, turn, 1.82)
        pic(0.30, 4.36, 90, 1.86, 0.34, 0.44, 5, DEEP)
        pic(0.30, 5.27, 90, 1.86, 0.34, 0.44, 9, DEEP)
        pic(0.72, 9.47, 0, 1.9, 0.44, 0.34, 1, "brass_worn")
        pic(1.32, 9.47, 0, 1.94, 0.5, 0.62, 3, DEEP)
        put("tray", 1.95, 9.47, 0, 1.92, r=0.17, pic=8)
        put("horn", 6.55, 7.42, -90, 1.98)
        pic(6.55, 0.66, -90, 1.92, 0.42, 0.54, 11, DEEP)
        put("tray", 6.55, 3.02, -90, 2.16, r=0.15, pic=2, colors=["enamel_green", "enamel_cream", "enamel_red"])
        put("tray", 6.55, 3.58, -90, 2.16, r=0.15, pic=0, colors=["enamel_blue_deep", "enamel_white", "enamel_blue_deep"])
        put("plate_rail", 5.2, 9.47, 0, 1.86, long=0.86, seed=8)
        pic(4.655, 0.30, 180, 1.88, 0.26, 0.36, 12, DEEP)
        put("tray", 5.645, 0.30, 180, 1.86, r=0.13, pic=4, colors=["enamel_cream", "enamel_red", "enamel_cream"])
        put("hook_rail", 6.55, 9.18, -90, 1.7, long=0.42, coats=[1])
        put("hatch", 5.88, 6.35)
        with_slant = plan.slant(plan.SL / 2, plan.SLANT)
        turn = math.degrees(math.atan2(plan.SN[0], -plan.SN[1]))
        put("draught_curtain", *with_slant, turn, 0.0, "taproom")
        put("door_mat", *plan.slant(plan.SL / 2 - 0.03, 0.62), turn, 0.0, "taproom", w=0.95, h=0.6)
        for i, d in enumerate(plan.TABLES):
            put("table_set", 1.07, d, 90, 0.75, "taproom", set=(0, 3, 2, 1)[i])
        put("table_set", 3.22, 1.34, 20, 0.75, "taproom", set=4)
        put("table_set", 5.62, 1.06, 0, 0.75, "taproom", set=5)
        # the windows' curtains and plants; as seen from the street the red ones leave a third of the glass free
        a, b, lo, hi = plan.DISPLAY
        put("drapes", (a + b) / 2, 0.30, 180, lo - FL + 0.015, "taproom", w=round(b - a - 0.1, 3), h=round(hi - lo - 0.05, 3), off=-0.055, parts=[[0.0, 0.36, 7, 0], [0.62, 1.0, 7, 0]], seed=3)
        a, b, lo, hi = plan.STREET1
        put("drapes", 0.30, (a + b) / 2, 90, lo - FL + 0.015, "taproom", w=round(b - a - 0.1, 3), h=round(hi - lo - 0.05, 3), off=-0.055, parts=[[0.0, 0.2, 3, 0], [0.8, 1.0, 3, 0]], seed=5)
        a, b, lo, hi = plan.STREET2
        put("drapes", 0.30, (a + b) / 2, 90, lo - FL + 0.015, "taproom", w=round(b - a - 0.1, 3), h=round(hi - lo - 0.05, 3), off=-0.055, parts=[[0.0, 0.16, 4, 0], [0.42, 0.58, 4, 0], [0.84, 1.0, 4, 0]], seed=7)
        for a, b, lo, hi in (plan.SMALL1, plan.SMALL2):
            put("lace", (a + b) / 2, 0.30, 180, lo - FL + 0.02, "taproom", w=round(b - a - 0.08, 3), h=0.5, off=-0.05, past=0.04)
        put("sill_pots", sum(plan.DISPLAY[:2]) / 2, 0.262, 180, plan.DISPLAY[2] - FL + 0.004, "taproom", at=[-0.16, 0.2], seed=2)
        put("sill_pots", 0.262, sum(plan.STREET1[:2]) / 2, 90, plan.STREET1[2] - FL + 0.004, "taproom", at=[-0.38, 0.33], seed=4)
        put("sill_pots", 0.262, sum(plan.STREET2[:2]) / 2, 90, plan.STREET2[2] - FL + 0.004, "taproom", at=[-0.72, 0.62], seed=6)
        # ---- the card room
        lamp("dome_lamp", *plan.CARDS, 1.66, card, r=0.21)
        lamp("globe_pendant", 7.9, 3.75, 2.2, card, r=0.11, w=2.9)
        a, b, lo, hi = plan.WIDE
        put("lace", (a + b) / 2, 0.30, 180, lo - FL + 0.02, "cards", w=round(b - a - 0.1, 3), h=1.02, off=-0.05)
        put("drapes", (a + b) / 2, 0.30, 180, lo - FL - 0.18, "cards", w=round(b - a + 0.14, 3), h=round(hi - lo + 0.3, 3), off=0.06, parts=[[0.0, 0.13, 4, -1], [0.87, 1.0, 4, 1]], mat="drape_white", seed=9)
        pic(9.50, 2.05, -90, 1.72, 0.4, 0.5, 6, "brass_worn")
        pic(9.50, 3.2, -90, 1.98, 0.5, 0.38, 13, DEEP)
        pic(9.50, 3.88, -90, 1.98, 0.38, 0.38, 7, DEEP)
        put("plate_rail", 9.50, 1.25, -90, 1.95, long=0.7, seed=3)
        put("hook_rail", 6.75, 3.75, 90, 1.68, long=1.2, coats=[1, 4])
        put("wall_arm", 6.75, 4.62, 90, 1.78, w=1.3)
        put("rug", 8.55, 1.62, 0, 0.0, "cards", w=2.1, h=1.75)
        # ---- the passage
        lamp("lantern", 10.4, 2.75, 2.13, hall, w=5.8)
        put("shut_door", (plan.SHUT[0] + plan.SHUT[1]) / 2, 0.62, 180, 0.0, "passage", w=0.95, h=2.12)
        put("door_mat", 10.325, 1.02, 0, 0.0, "passage", w=0.85, h=0.55)
        pic(9.65, 1.6, 90, 1.72, 0.44, 0.56, 14, DEEP)
        pic(9.65, 4.25, 90, 1.72, 0.5, 0.4, 2, "brass_worn")
        put("wall_arm", 11.0, 5.00, 0, 1.75, "passage", w=2.0)
        put("globe", 11.6, 3.9, 0, SHAFT[4], "passage")
        # ---- the billiard room
        lamp("billiard_lamp", *plan.BILLIARD, 1.62, back)
        lamp("globe_pendant", 11.75, 8.62, 2.02, back, r=0.105, w=2.1)
        put("wall_arm", 6.75, 9.2, 90, 1.72, w=1.8)
        put("wall_arm", 10.2, 9.47, 0, 1.74, w=1.8)
        put("wall_arm", 7.45, 5.15, 180, 1.74, w=1.4)
        put("plate_rail", 6.75, 6.4, 90, 1.72, long=1.7, seed=12)
        pic(8.0, 9.47, 0, 1.68, 0.58, 0.5, 15, DEEP)
        pic(8.85, 9.47, 0, 1.7, 0.42, 0.52, 10, DEEP)
        pic(9.65, 9.47, 0, 1.68, 0.56, 0.42, 4, "brass_worn")
        put("tray", 11.9, 9.47, 0, 1.78, r=0.16, pic=3, colors=["enamel_green", "enamel_cream", "enamel_green"])
        put("door_mat", 12.3, 8.67, 90, 0.0, "billiard", w=0.8, h=0.5)
        put("portiere", 6.63, sum(plan.PORTIERE) / 2, -90, 0.0, "billiard", w=1.17, h=2.13)
        # ---- the toilet
        for d in (7.2, 5.85):
            put("globe", 11.45, d, 0, small, "toilets")
        # ---- Christmas: spruce green over the bar and the mantelshelf, lights along the windows
        k = self.own("green", "taproom", "christmas")
        with k.at(6.55, 0, 5.475, -90):
            things.S.garland(k, [(x, 2.43 - 0.13 * abs(math.sin((x + 1.7) / 3.4 * 4 * math.pi)), -0.31) for x in np.linspace(-1.7, 1.7, 33)], 0.05, seed=5)
        with k.at(3.20, 0, plan.CHIMNEY[2]):
            things.S.garland(k, curve([(-0.82, 1.08, -0.2), (-0.8, 1.44, -0.2), (-0.4, 1.36, -0.215), (0.0, 1.43, -0.215), (0.4, 1.36, -0.215), (0.8, 1.44, -0.2), (0.82, 1.08, -0.2)], 5), 0.05, seed=7)
        for i, ((a, b), along) in enumerate((((2.0, 4.47), "u"), ((2.15, 3.95), "d"), ((5.67, 8.53), "d"))):
            ends = ((a, 2.36, 0.38), (b, 2.36, 0.38)) if along == "u" else ((0.38, 2.36, a), (0.38, 2.36, b))
            things.S.string_lights(k, *ends, 0.1, 4 if self.low else 9, 30 + i)

    def picture(self, u, d, turn, y, w, h, tile, frame):
        self.put("picture", u, d, turn, y, w=w, h=h, mat=frame, pic=tile)


# What one looks through besides the holes in the plan's walls: the corner door, aslant (tools/sparrenhof_pack.py `through`).
def more_through():
    a, b = plan.slant(plan.S0, 0.05), plan.slant(plan.S1, 0.05)
    return [[ROOMS.index("taproom"), -1, *[round(v, 3) for v in (*a, *b)], 0.0, round(plan.S_HEAD - FL, 3), "hoek-front", 1]]


# The pieces big enough to throw a shadow in the sun that falls in, and to be seen from out of doors.
BIG = ("bar", "back_bar", "wall_bench", "marble_table", "round_table", "bentwood_chair", "rush_chair", "chimney", "leuven_stove", "frog_game", "tall_clock", "card_table", "piano", "stair", "crates", "hat_stand", "billiard",
       "drapes", "lace", "draught_curtain", "portiere", "small_tree", "woodwork", "frames", "beams", "door_leaf", "wash_basin", "wc_high", "shut_door", "chandelier", "globe_pendant", "dome_lamp", "billiard_lamp", "green", "sill_pots")

# What stands round it, for the daylight that gets in (tools/sparrenhof_inside.py): the town's model, which lies at an origin of
# its own (tools/town/houses.json), without its far version and the café's own glass and doors.
AROUND = dict(file="web/public/models/town.glb", shift=(520.0 - plan.ORIGIN[0], -0.829875, -775.0 - plan.ORIGIN[1]), drop=("far_", "near_corner_", "near_shut_"))

# For the pictures to judge it by (tools/sparrenhof_inside.py --look): the eye (u, over the floor, d), what it looks at.
VIEWS = {
    "enter": ((1.75, 1.62, 1.75), (4.6, 1.15, 7.4)), "bar": ((2.55, 1.6, 7.3), (5.6, 1.15, 4.3)), "bar2": ((3.6, 1.6, 2.6), (5.7, 1.2, 6.3)), "stove": ((3.7, 1.55, 5.6), (2.9, 1.0, 9.1)), "street": ((4.0, 1.6, 7.6), (0.4, 1.1, 3.6)),
    "window": ((3.9, 1.6, 4.4), (3.1, 1.1, 0.4)), "corner": ((3.6, 1.6, 3.6), (0.9, 1.3, 0.9)), "back": ((1.4, 1.6, 4.6), (5.9, 1.2, 9.4)), "behind": ((5.95, 1.65, 7.9), (5.2, 1.0, 3.0)), "arch": ((4.0, 1.6, 2.3), (9.0, 1.1, 1.9)),
    "cards": ((6.95, 1.6, 4.7), (9.0, 0.95, 0.9)), "cards2": ((9.2, 1.6, 0.6), (7.0, 1.2, 4.9)), "piano": ((7.1, 1.55, 2.3), (9.5, 1.0, 3.6)), "passage": ((10.0, 1.62, 0.95), (10.9, 1.2, 4.9)), "passage2": ((10.3, 1.62, 4.7), (11.2, 1.2, 0.8)),
    "billiard": ((10.5, 1.65, 9.2), (7.6, 0.85, 6.2)), "billiard2": ((6.95, 1.65, 5.35), (9.6, 0.9, 9.0)), "yard": ((10.3, 1.62, 8.0), (12.7, 1.1, 8.7)), "toilet": ((11.2, 1.6, 7.65), (11.7, 0.7, 5.3)),
    "table": ((2.0, 1.25, 4.1), (1.0, 0.78, 4.75)), "bar_close": ((3.95, 1.5, 4.7), (5.2, 1.2, 5.6)), "till": ((5.35, 1.6, 4.9), (6.5, 1.3, 5.5)), "stove_close": ((3.75, 1.2, 7.1), (3.1, 0.75, 8.5)), "floor": ((3.0, 1.5, 3.4), (3.3, 0.0, 5.4)),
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
        print("   ", ", ".join(f"{k} {v}" for k, v in sorted(much.items(), key=lambda q: -q[1])[:26]))
