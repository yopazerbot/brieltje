"""The panel van's own parts (tools/traffic_cars.py), as tools/car_details.py has the cars'."""
import math

import numpy as np

from car_details import XS, bars, dashboard, mirrors, plate, seats, strip, unit, windows
from car_field import grow, polygon, spline, stroke


def van(c):
    k, lod, L = c.k, c.lod, c.L
    near = lod < 2
    F_, S_, B_ = c.at_front, c.at_side, c.at_back
    # ---- The cab's glass, and the dark windows in the rear doors.
    dlo = polygon([(1.22, 1.215, .03), (1.42, 1.235, .10), (1.62, 1.275, .10), (2.24, 1.285, .05), (2.24, 1.960, .06), (1.86, 1.965, .10)], n=8)
    z0 = k["screen"][0][1]
    screen = polygon([(0.865 * x, z0 + 0.055 + 0.010 * x * x, 0.05 if abs(x) == 1 else 0) for x in XS]
                     + [(0.760 * x, 2.130 - 0.030 * x * x, 0.08 if abs(x) == 1 else 0) for x in XS[::-1]])
    windows(c, dlo, [], screen, None, 9)
    for x in (-0.46, 0.46):
        w = polygon([(x - .34, 1.50, .05), (x + .34, 1.50, .05), (x + .33, 2.05, .05), (x - .33, 2.05, .05)])
        c.cut(c.rear, w, 0.006, "Gloss", 0.7)
        if near:
            c.slab(c.rear, (w, grow(w, -0.016)), 0.002, 0.01, "Seal", 120, 0.7)

    # ---- The front: tall lamps in the corners, the grille between them, a black bumper.
    for s in (1, -1):
        v = c.nose[s]
        o = c.on(v, [(F_(s * .590, .820), .02), (F_(s * .585, .925), .03), (F_(s * .72, .960), .06), (S_(.40, 1.050, s), .03),
                     (S_(.47, 1.060, s), .012), (S_(.37, .930, s), .06), (F_(s * .840, .790), .04)])
        if not near:
            c.cut(v, o, 0.003, "Lamp", 1.5)
            continue
        c.lamp(v, o, 0.070, "Lens")
        strip(c, v, [S_(.36, .985, s), S_(.28, .905, s), F_(s * .845, .822), F_(s * .62, .838)], 0.014, -0.008, 0.020, "Lamp")
        unit(c, s, 0.665, 0.895, 0.052, 0.050)
        unit(c, s, 0.775, 0.912, 0.048, 0.050)
    grille = polygon([(-.50, .745, .04), (.50, .745, .04), (.555, .925, .04), (-.555, .925, .04)])
    if near:
        bumper = polygon([(-.97, .15, 0), (.97, .15, 0), (.97, .640, .03), (.62, .690, .05), (-.62, .690, .05), (-.97, .640, .03)])
        c.slab(c.front, bumper, 0.005, 0.03, "Trim", 900, 0.82)
        c.cut(c.front, grille, 0.035, "Gap", 0.9)
        bars(c, grille, (0.780, 0.815, 0.850, 0.885), 0.016, "Trim", 0.034)
        c.slab(c.front, (grow(grille, 0.010), grow(grille, -0.010)), 0.004, 0.012, "Trim", 300, 0.9)
        c.slab(c.front, polygon([(-.52, .375, .03), (.52, .375, .03), (.56, .505, .03), (-.56, .505, .03)]), 0.0065, 0.002, "Gap", 60, 0.9)
        for z in (0.405, 0.440, 0.475):
            c.slab(c.front, np.array([(-.50, z - .007), (.50, z - .007), (.50, z + .007), (-.50, z + .007)]), 0.012, 0.0, "Trim", 70, 0.9)
        for s in (1, -1):
            c.rod("Reflector", 0.042, 0.02, F_(s * 0.740, 0.455), 20, (math.pi / 2, 0, math.radians(-14 * s)))
    else:
        c.cut(c.front, polygon([(-.95, .20, 0), (.95, .20, 0), (.95, .65, 0), (-.95, .65, 0)]), 0.003, "Trim", 0.9)
        c.cut(c.front, grille, 0.004, "Trim", 0.9)
    plate(c, F_(0, 0.595)[1] + 0.012, 0.590, 1)

    # ---- The back: two doors, tall lamps on the corners, a step in the bumper.
    for s in (1, -1):
        v = c.tail[s]
        o = c.on(v, [(B_(s * .885, .780), .015), (B_(s * .885, 1.330), .03), (S_(L - .115, 1.340, s), .03), (S_(L - .115, .780, s), .015)])
        if not near:
            c.cut(v, o, 0.003, "Tail", 1.5)
            continue
        c.lamp(v, o, 0.022, "TailLens", 160)
        a, b = o[:, 0].min() + 0.022, o[:, 0].max() - 0.022
        for z, h, mat in ((1.245, 0.12, "Tail"), (1.085, 0.11, "Indicator"), (0.965, 0.08, "Reverse"), (0.855, 0.10, "Tail")):
            c.slab(v, polygon([(a, z - h / 2, .01), (b, z - h / 2, .01), (b, z + h / 2, .01), (a, z + h / 2, .01)]), -0.006, 0.018, mat, 40, 1.5)
    bump = polygon([(-.98, .30, 0), (.98, .30, 0), (.98, .665, .02), (-.98, .665, .02)])
    if near:
        c.slab(c.rear, bump, 0.004, 0.02, "Trim", 500, 0.52)
        c.slab(c.rear, polygon([(-.20, 2.395, .006), (.20, 2.395, .006), (.20, 2.425, .006), (-.20, 2.425, .006)]), 0.006, 0.012, "Tail", 60, 0.8)
        c.box("Trim", (0.045, 0.03, 0.20), (0.07, B_(0.07, 1.16)[1] - 0.008, 1.14), bevel=0.01)
        for s in (1, -1):  # hinges
            for z in (0.95, 1.42, 2.15):
                c.box("Paint", (0.030, 0.075, 0.06), (S_(L - 0.14, z, s)[0], -L / 2 + 0.14, z), bevel=0.008)
    else:
        c.cut(c.rear, bump, 0.003, "Trim", 0.6)
    c.gap(c.rear, np.array([(0.0, 0.685), (0.0, 2.43)]), 0.008, 0.014)
    c.gap(c.rear, np.array([(-.865, .685), (.865, .685), (.865, 2.30), (.80, 2.43), (-.80, 2.43), (-.865, 2.30)]), 0.006, 0.012, True)
    plate(c, B_(0, 0.83)[1] - 0.010, 0.83, -1)

    # ---- The sides: the cab door, the sliding door on the right with its rail, the rubbing strip, handles.
    a1, a2 = k["axles"]
    r, zr, zs = k["wheel"] + k["arch"], k["wheel"], 0.355
    d0 = a1 + r + 0.075
    for s in (1, -1):
        v = c.side[s]
        c.gap(v, np.vstack([spline([(1.145, 1.205), (d0 - .02, 1.02), (d0, .80), (d0, .50), (d0 + .02, zs + .03), (d0 + .05, zs)], 5),
                            [(2.275, zs), (2.300, zs + .03)], spline([(2.30, 2.02), (2.26, 2.06), (1.95, 2.06), (1.80, 2.02)], 4)]))
        if s > 0:
            c.gap(v, np.array([(2.36, zs), (3.56, zs), (3.56, 2.26), (2.36, 2.26)]), 0.006, 0.012, True)
            c.slab(v, stroke(np.array([(3.58, 1.335), (4.98, 1.335)]), 0.030), 0.004, 0.01, "Trim", 60, 0.8)  # the door's rail
            c.slab(v, polygon([(2.44, 1.06, .012), (2.48, 1.06, .012), (2.48, 1.26, .012), (2.44, 1.26, .012)]), 0.026, 0.0, "Trim", 60, 0.8)
        else:
            c.gap(v, np.array([(2.36, 0.72), (2.36, 2.26)]), 0.004, 0.006)
            c.gap(v, np.array([(3.56, 0.72), (3.56, 2.26)]), 0.004, 0.006)
        c.slab(v, polygon([(2.06, 1.135, .010), (2.24, 1.135, .010), (2.24, 1.165, .010), (2.06, 1.165, .010)]), 0.028, 0.0, "Trim", 60, 0.8)
        if not near:
            c.cut(v, np.array([(a1 + r, .575), (L - .1, .575), (L - .1, .690), (a1 + r, .690)]), 0.003, "Trim", 0.6)
            continue
        for u0, u1 in ((a1 + r + 0.10, a2 - r - 0.03), (a2 + r + 0.03, L - 0.14)):
            c.slab(v, polygon([(u0, .575, .02), (u1, .575, .02), (u1, .690, .02), (u0, .690, .02)]), 0.010, 0.004, "Trim", 260, 0.8)
        for ua in (a1, a2):  # black lips round the arches
            t = np.linspace(math.radians(-18), math.radians(198), 40)
            c.slab(v, stroke(np.stack([ua - (r + 0.016) * np.cos(t), zr + (r + 0.016) * np.sin(t)], 1), 0.046), 0.008, 0.006, "Trim", 420, 0.80)
        for u0, u1 in ((2.46, 3.46), (3.66, 5.28)) if c.lod == 0 else ():  # the long panels pressed into the side (with few points they shade as windows)
            c.cut(v, polygon([(u0, 1.46, .05), (u1, 1.46, .05), (u1, 2.14, .05), (u0, 2.14, .05)]), 0.007, "Paint", 0.8)
    mirrors(c, 1.42, 1.395, (0.105, 0.075, 0.150), 0.060, 1.265, "Trim")

    # ---- The bonnet's edge, the scuttle, the wipers and the cab.
    us = k["screen"][0][0]
    line = spline([(0.0, .135), (.35, .145), (.58, .190), (.70, .30), (.785, .50), (.83, us + .05)], 5)
    c.gap(c.top, np.vstack([line[::-1] * (-1, 1), line[1:]]), t1=2.4)
    if near:
        cowl = polygon([(0.82 * x, us - 0.010 + 0.06 * x * x, 0) for x in XS] + [(0.84 * x, us + 0.075 + 0.20 * x * x, 0) for x in XS[::-1]])
        c.slab(c.top, cowl, 0.003, 0.010, "Trim", 260, 2.3)
        for x0, x1 in ((0.05, -0.66), (0.74, 0.03)):
            c.slab(c.front, stroke(spline([(x0, z0 + .065), ((x0 + x1) / 2, z0 + .090), (x1, z0 + .105)], 5), 0.018), 0.022, -0.006, "Trim", 70, 2.2)
        seats(c, 0.47, L / 2 - 2.08, 0.86, None, 0.26)
        dashboard(c, us + 0.42, 1.215, 0.80, 0.47, 48)
