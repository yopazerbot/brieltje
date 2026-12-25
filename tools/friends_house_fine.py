"""The friends' house, what only a computer draws of its outside (Medium and up; web/src/world/houseFine.ts): the garden
furniture with every edge worn, lamps, glass balustrades, plants in pots, the roof's panels, and lights in the weeks round Christmas.
The things themselves are in tools/garden_things.py, for every house; here they get their places.

  tools/.venv/Scripts/python.exe tools/friends_house_fine.py

Run it after tools/friends_house.py, whose data/friends_house.json says where the house stands and where its furniture,
beds and lamps are (that tool also makes the plain shapes these pieces take the place of, and the blocks one walks against).
It writes web/public/models/friends_house_fine.glb (tools/glb_out.py): a number a corner says what it is made of, a row of the
palette in the root's extras (colour, kind, roughness, metalness); wood, cloth, stone and leaves are drawn by the game.

The frame is that of tools/friends_house.py: u along the front, v into the house, y over the floor. Everything is made
here from plain shapes (tools/sparrenhof_kit.py); nothing personal, no names, numbers or brands.
"""
import json
import math
import random
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from garden_things import *  # noqa: E402, F403 (the kit `k`, the things, and what they are made of)

HOUSE = json.loads((ROOT / "data/friends_house.json").read_text(encoding="utf-8"))
SITE = HOUSE["site"]
AT = SITE["furniture"]
PAVE, TER, DECK, TOP = HOUSE["paving"], HOUSE["terrace"], HOUSE["roof"]["deck"], HOUSE["roof"]["top"]
CAN0, CAN1 = HOUSE["canopy"]["under"], HOUSE["canopy"]["top"]
LEN, DEP = HOUSE["size"]
g, put = ground(HOUSE), putter(TER)

# ------------------------------------------------------------------------------------------------ everything in its place
CU, CV = AT["table"]
put(table, CU, CV)
for du in (-.78, 0, .78):
    put(chair, CU + du + .02 * math.sin(du * 9), CV - .7, turn=180 + 4 * math.sin(du * 5))
    put(chair, CU + du - .015, CV + .7 + .04 * (du > .5), turn=-5 * du)
put(chair, CU - 1.48, CV + .02, turn=90)
put(chair, CU + 1.46, CV - .03, turn=-86)
put(lantern, CU - .32, CV + .05, TER + .748, 14, h=.36, w=.17)
put(lantern, CU - .08, CV - .04, TER + .748, -9, h=.25, w=.13)
with k.at(CU + .42, TER + .748, CV):
    k.lathe([(0, .0), (.07, .0), (.17, .05), (.2, .085), (.192, .085), (.165, .058), (.07, .012), (0, .01)], "ceramic", 28, hard=.8)
SU, SV = AT["sofa"]
put(sofa, SU, SV)
put(low_table, SU - .45, SV + .62)
put(lantern, SU - .68, SV + .58, TER + .326, 22, h=.3, w=.15)
with k.at(SU - .3, TER + .326, SV + .7, turn=-18):
    k.box(-.16, .16, 0, .012, -.11, .11, "teak", r=.003)
    k.lathe([(0, .012), (.034, .012), (.038, .02), (.038, .1), (.035, .1), (.034, .02), (0, .018)], "ceramic", 16, x=-.05)
    k.lathe([(0, .012), (.034, .012), (.038, .02), (.038, .1), (.035, .1), (.034, .02), (0, .018)], "ceramic", 16, x=.07, z=.03)
BU, BV = AT["fire"]
put(fire_bowl, BU, BV)
for du, dv, turn in ((-1.15, -.35, -72), (.95, -.75, 48)):
    put(lounge_chair, BU + du, BV + dv, turn=turn)
KU, KV = AT["grill"]
put(grill, KU, KV, turn=180)
put(laurel, *AT["pot_door"], PAVE)
put(olive, *AT["pot_corner"], seed=3)
put(olive, *AT["pot_end"], tall=1.25, r_pot=.32, h_pot=.5, mat="pot_pale", seed=8)
put(log_rack, *AT["logs"], PAVE)
if "bins" in AT:
    bu, bv = AT["bins"]
    put(bin_, bu - .3, bv, PAVE, 2, lid="plastic")
    put(bin_, bu + .3, bv, PAVE, -3, lid="plastic_green")
put(charger, 5.75, 5.0, 1.3)
with k.at(10.85, PAVE, .82):  # the mat before the front door
    k.box(-.5, .5, 0, .014, -.3, .3, "coir", r=.004)
    k.box(-.515, .515, 0, .008, -.315, .315, "steel_black", r=.002)
for lamp in HOUSE["light"]["lamps"]:
    u, v, y = lamp["at"]
    if lamp["kind"] == "spot":
        put(soffit_spot, u, v, y)
    elif lamp["kind"] == "wall" and abs(y - 1.95) < .01:
        put(wall_light, u, v, y, 0 if lamp["way"][1] < 0 else 180)
    elif lamp["kind"] == "post":
        put(bollard, u, v, g(u, v))
for u, v, tall, r in SITE["trees"]:
    put(tree_spot, u + .05, v - .42, g(u + .05, v - .42) + .07, 180)
# What the low hedge by the road lost: its own dead leaves in the grass at its foot, thick against it and gone within a step.
u0, u1, v0, v1 = SITE["low_hedge"]
q = random.Random(31)
for a, b, out in (((u0, v0), (u1, v0), (0, -1)), ((u0, v1), (u1, v1), (0, 1)), ((u0, v0), (u0, v1), (-1, 0)), ((u1, v0), (u1, v1), (1, 0))):
    L = math.dist(a, b)
    for i in range(round(L * 24)):
        t, off = q.random(), min(.42, .02 + q.expovariate(1 / .085))
        if math.sin(t * L * 1.9 + a[1] * 3) + 1.5 * q.random() < .1:  # in drifts, with thinner places between them
            continue
        u, v = a[0] + (b[0] - a[0]) * t + out[0] * off, a[1] + (b[1] - a[1]) * t + out[1] * off
        turn, tip = q.random() * TAU, (q.random() - .5) * .5
        k.leaf(np.array([u, g(u, v) + .012 + .02 * q.random(), v]), (math.cos(turn), tip, math.sin(turn)), .05 + .025 * q.random(),
               q.choice(("leaf_dead", "leaf_dead", "leaf_dead_pale", "leaf_dead_dark")), droop=.3 * q.random(), wide=.33)
for u, v, r in SITE["posts"]:  # a foot and a head plate on the canopy's columns
    with k.at(u, PAVE, v):
        k.lathe([(r, .0), (r + .045, .0), (r + .045, .01), (r + .002, .014)], "anthracite", 24)
    with k.at(u, CAN0, v):
        k.lathe([(r + .002, -.012), (r + .03, -.01), (r + .03, 0)], "anthracite", 24)
for o in HOUSE["openings"]:  # glass before the windows that start at the first floor
    if o["kind"] == "window" and abs(o["y0"] - HOUSE["storeys"]["first"]) < .01:
        a, b = np.array(o["a"]), np.array(o["b"])
        m, w = (a + b) / 2, float(np.linalg.norm(b - a))
        front = abs(a[1] - b[1]) < .01
        put(rail_glass, m[0], m[1], o["y0"], 0 if front else -90, w=w)
for u in (3.9, 6.8, 9.7):  # the joints of the canopy's steel edge
    k.box(u - .002, u + .002, HOUSE["canopy"]["under"] - .05, CAN1 + .012, -.0012, .01, "rubber", r=0)
for y in (3.1, 4.2, 5.3):  # the downpipe's brackets
    k.box(2.4 - .115, 2.4, y - .012, y + .012, 5.5 - .046, 5.5 + .046, "anthracite", r=.003)
# On the roof: two rows of panels over the wing and one over the right part, two outlets, a pipe, a skylight.
for v in (8.75, 10.55):
    for i in range(6):
        put(solar, 1.55 + i * 1.75, v, DECK + .01)
for v in (3.2, 5.0):
    for i in range(3):
        put(solar, 13.4 + i * 1.75, v, DECK + .01)
with k.at(9.8, DECK, 5.6):
    k.box(-.55, .55, 0, .28, -.55, .55, "anthracite", r=.01)
    k.cushion(-.52, .52, .28, .42, -.52, .52, "white", r=.07, mid=2, puff=.05)
for u, v in ((8.4, 3.0), (15.2, 7.6)):
    with k.at(u, DECK, v):
        k.lathe([(0, 0), (.06, 0), (.06, .32), (.1, .33), (.1, .36), (.05, .43), (0, .44)], "steel", 16)

# ------------------------------------------------------------------------------------------------ the weeks round Christmas
with k.into("xmas"):
    edge = CAN1 + .02
    string([(1.0, edge, -.03), (11.94, edge, -.03)], .15)
    string([(.97, edge, 0), (.97, edge, 7.3)], .15)
    q = random.Random(9)
    tu, tv, tall, rr = SITE["trees"][4]  # the tree on the front lawn
    base = g(tu, tv)
    line = []
    for i in range(150):
        f = i / 149
        a = f * TAU * 8.5
        w = rr * (.55 + .2 * q.random()) * math.sin(math.pi * min(1, .16 + .8 * f)) ** .8
        line.append((tu + w * math.cos(a), base + tall * (.3 + .56 * f) + .06 * (q.random() - .5), tv + w * math.sin(a)))
    for p in line:
        bulb(p, .013)
    with k.at(11.65, 1.6, 1.2 - .062):  # a wreath on the slats beside the front door (the door swings)
        wreath(q)

save("friends_house", HOUSE)
