"""The two Teslas' wheels (tools/tesla_cars.py), axle along x, the face towards +x: a tyre with a rounded shoulder and
grooves, an alloy face cut out of a dished disc, the brake disc behind. Made as the everyday cars' (tools/car_wheel.py)."""
import math

import bpy
import numpy as np

import car_field as F
from car_build import MAT, soft
from car_field import View, polygon
from car_wheel import flip, lathe


def wheel(name, R, width, rr, style):
    """`style` "blades": five broad twisted blades in grey metal with a slit between each pair; "cover": a dark, nearly
    closed cover with ten slanted slots and a bright rim."""
    seg, hw = 56, width / 2
    tread = [(-hw + .030, R - 0.001)]
    for g in (-.30 * width, -.10 * width, .10 * width, .30 * width):
        tread += [(g - .006, R + .0005), (g - .004, R - .007), (g + .004, R - .007), (g + .006, R + .0005)]
    tread += [(hw - .030, R - 0.001)]
    h = R - rr
    shoulder = [(hw - .011, R - .010), (hw - .002, R - .028), (hw, R - .50 * h), (hw - .003, R - .78 * h), (hw - .006, R - .80 * h), (hw - .012, rr + .004)]
    tyre = lathe([(-x, r) for x, r in shoulder[::-1]] + tread + shoulder, seg, "Tyre")
    barrel = flip(lathe([(hw - .010, rr + .006), (hw - .007, rr - .003), (hw - .020, rr - .009), (hw - .050, rr - .018), (-hw + .02, rr - .024)], seg, "Rim"))
    xf = hw - 0.016
    blades = style == "blades"
    if blades:
        prof = [(xf - .002, rr - .006), (xf + .003, rr - .020), (xf + .001, .175), (xf - .008, .110), (xf - .014, .070), (xf - .010, .056), (xf - .010, .0005)]
    else:
        prof = [(xf - .002, rr - .006), (xf + .002, rr - .014), (xf + .006, .180), (xf + .004, .110), (xf - .004, .070), (xf - .004, .0005)]
    back = [(xf - .048, .0005), (xf - .048, .062), (xf - .040, .100), (xf - .028, .170), (xf - .024, rr - .006)]
    face = lathe(prof + back, seg, "Rim" if blades else "RimDark", True)
    v = View((0, 1, 0), (0, 0, 1), (-1, 0, 0), (0.3, 0, 0))
    at = lambda r, a: (r * math.cos(a), r * math.sin(a))
    holes = []
    for i in range(5):
        a = 2 * math.pi * i / 5 + math.pi / 2
        if blades:  # a wide window swept back, and the slit down the blade beside it
            out = [(*at(rr - .024, a + t), 0.010 if j in (0, 6) else 0) for j, t in enumerate(np.linspace(-.36, .30, 7))]
            holes.append(out + [(*at(.150, a + .16), 0), (*at(.092, a + .02), .012), (*at(.080, a - .22), .012), (*at(.108, a - .36), .010), (*at(.160, a - .40), 0)])
            b = a + math.pi / 5
            holes.append([(*at(rr - .026, b - .035), .004), (*at(rr - .026, b + .055), .004), (*at(.150, b - .060), 0), (*at(.104, b - .20), .003), (*at(.108, b - .25), .003), (*at(.155, b - .115), 0)])
        else:
            for b, deep in ((a, .098), (a + math.pi / 5, .130)):
                holes.append([(*at(rr - .022, b - .10), .006), (*at(rr - .022, b + .12), .006), (*at(.165, b - .02), 0), (*at(deep, b - .20), .005), (*at(deep + .004, b - .28), .005), (*at(.165, b - .17), 0)])
    for o in holes:
        c = F.set_material(F.prism(v, polygon(o, n=3), 0.1, 0.5), MAT["RimDark" if blades else "Gap"])
        F.boolean(face, c, "DIFFERENCE")
        F.remove(c)
    parts = [tyre, barrel, face,
             lathe([(xf - .010, .030), (xf - .004, .027), (xf - .002, .0005)], 24, "Gloss"),
             lathe([(.028, rr - .050), (.028, .080), (.046, .074), (.046, .0005)], 40, "Disc"),
             lathe([(-.010, rr - .025), (-.010, .0005)], 24, "Gap")]
    if not blades:
        parts.append(lathe([(xf + .000, rr - .003), (xf + .006, rr - .006), (xf + .007, rr - .012), (xf + .003, rr - .016)], seg, "Rim"))
        parts.append(lathe([(xf - .052, rr - .022), (xf - .052, .0005)], 24, "Gap"))  # black behind the slots
    for i in range(5 if blades else 0):
        a = 2 * math.pi * i / 5 + math.pi / 2
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.009, depth=0.014, location=(xf - .012, .0445 * math.cos(a), .0445 * math.sin(a)), rotation=(0, math.pi / 2, 0))
        parts.append(F.set_material(bpy.context.active_object, MAT["RimDark"]))
    return soft(F.join(parts, name), 32)
