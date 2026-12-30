"""The school's long block beside the lane, on the plan: the numbers more than one tool needs. Numbers only, standard library only.

- tools/school.py draws the block with them (its brick, its broad pale roof edge on piers, its chimney, the sign and the lamp on its
  end at the street, the wooden posts in the lane);
- tools/lan_hall.py makes solid what of it the open data has no block for: the roof's edge, the piers, the chimney, the posts. The lane
  leads to the hall "Veerleheem" behind (tools/lan_hall_plan.py): nothing else stands in it (web/shared/lanHall.test.mjs).

The block itself is the school's: classrooms, shut. From 26 to 30 Dec 2026 the hall stood in its front two thirds, because the white
board "Veerleheem" hangs on its end at the street; Yoshi marked the right building on 30 Dec 2026. The board stays where it hangs.

Axes: u across from the playground's side to the lane's, d along the block from the street, metres; y over the outside's wall frames
(tools/school.py `base2`), which lie OUTSIDE above the ground at the school model's origin.
"""
import math

ORIGIN = (470.0, -815.0)                       # the school model's origin (x, z)
CORNER = (475.4, -796.68)                      # the corner at the street, on the playground's side
_v = (481.64 - 475.4, -840.06 + 796.68)
L = math.hypot(*_v)                            # its length
W = 8.68                                       # and its width, outside to outside
DVEC = (_v[0] / L, _v[1] / L)
UVEC = (-DVEC[1], DVEC[0])
OUTSIDE = 0.0493                               # the wall frames' foot over the ground at ORIGIN (tools/school.py checks it)


def P(u, d):
    """The game point (x, z) at u across and d along from the street."""
    return (CORNER[0] + UVEC[0] * u + DVEC[0] * d, CORNER[1] + UVEC[1] * u + DVEC[1] * d)


def rect(u0, u1, d0, d1):
    return [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]


STREET_WINDOWS = [(1.90, 2.70, 0.95, 2.75), (6.10, 6.90, 0.95, 2.75)]             # two tall narrow ones on the street: from, to (along u), foot, head
YARD_WINDOWS = [3.6, 7.0, 10.4, 16.2, 19.6, 23.0, 28.8, 32.2, 35.6, 41.2]         # the classrooms' on the playground: their middles along d, 2.4 m wide
YARD_DOORS = [13.3, 25.9, 38.4]                                                  # and the doors between them
LANE_VENT, LANE_PANEL = (7.0, 7.5, 2.55, 2.9), (13.2, 14.8, 0.95, 2.35)          # on the blind side: (from, to along d, foot, head)
LANE_BOARD = (0.25, 1.35, 2.68, 3.34)                                            # and a blank white board high at its corner on the street
OVER = dict(yard=1.38, lane=0.35, street=0.35, far=0.35, y0=3.95, y1=4.50)        # the pale roof's edge: how far out of each wall, its foot and top
# Under it on the playground's side: across, half its size (along u, d), where.
PIERS = dict(u=-1.10, half=(0.09, 0.15), d=[1.9, 5.3, 8.7, 12.1, 15.5, 18.9, 22.3, 24.7, 27.1, 30.5, 33.9, 37.3, 39.5, 43.2])
CHIMNEY = dict(u0=5.10, u1=5.80, d0=0.75, d1=1.45, top=5.75)
SIGN = dict(u0=4.90, u1=8.08, y0=3.06, y1=3.64)                                  # the white board on the street's end, high at the right
ARROW = dict(u0=7.12, u1=8.08, y0=2.74, y1=2.94)                                 # ours: a small board under it, its arrow down the lane
LAMP_OUT = dict(u=3.72, y=3.30)                                                  # the small flood light, left of the middle
LANE_LAMP = dict(d=7.6, y=2.72)                                                  # ours: a lamp on its wall there, where one turns to the hall's court
LANE_POSTS = [(11.35, d) for d in (6.9, 9.3, 11.7)]                              # wooden posts between the block and the chip shop: (u, d)


def rings():
    """What stands out of the open data's block: (outline in (u, d), bottom, top, what it is of), heights over the ground at ORIGIN."""
    o, p, c = OVER, PIERS, CHIMNEY
    y = lambda v: v + OUTSIDE
    out = [(rect(-o["yard"], -0.2, -o["street"], L + o["far"]), y(o["y0"]), y(o["y1"]), None),
           (rect(c["u0"], c["u1"], c["d0"], c["d1"]), y(4.08), y(c["top"]), None)]
    out += [(rect(p["u"] - p["half"][0], p["u"] + p["half"][0], d - p["half"][1], d + p["half"][1]), -0.8, y(o["y0"]), None) for d in p["d"]]
    out += [(rect(u - 0.06, u + 0.06, d - 0.06, d + 0.06), -0.8, 1.0, "wood") for u, d in LANE_POSTS]
    return out
