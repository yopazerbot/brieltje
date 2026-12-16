"""What sits on and in the two Teslas (tools/tesla_cars.py), on the bodies of tools/car_tesla_shapes.py: the glass from the
bonnet to the tailgate, lamps, gaps, bumpers, mirrors and the cabin, made with the same tools as the everyday cars'
(tools/car_build.py, tools/car_details.py). No logos, badges or lettering; the plates are blank."""
import math

import bmesh
import bpy
import numpy as np

import car_details as details
import car_field as F
import car_shapes as shapes
from car_details import XS, bars, clip, mirrors, opening, seats, strip, widths
from car_field import grow, polygon, spline, stroke


def plate(c, y, z, sign):
    """The blank number plate, with points enough along it to bend with the bumper when the car is dented (web/src/world/carDamage.ts)."""
    first = len(c.parts)
    details.plate(c, y, z, sign)
    for o in c.parts[first:] if c.lod == 0 else ():
        bm = bmesh.new()
        bm.from_mesh(o.data)
        for axis, at in ((0, np.arange(-0.24, 0.25, 0.04)), (2, (z - 0.02, z + 0.02))):
            n = [1.0 if i == axis else 0.0 for i in range(3)]
            for v in at:
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=[v * w for w in n], plane_no=n)
        bm.to_mesh(o.data)
        bm.free()


def both(line):
    """A line drawn on the right half, from the middle out, run on over the left half too."""
    line = np.asarray(line)
    return np.vstack([line[::-1] * (-1, 1), line[1:]])


def glass(c, g):
    """One opening from the bonnet over the roof to the tail (`g`: its half widths by u), in panes with black bars between
    them; the side windows' openings with their black frames and pillars."""
    k, near = c.k, c.lod < 2
    top = polygon([(x, u, r) for x, u, r in g["top"]] + [(0, g["end"], 0)] + [(-x, u, r) for x, u, r in g["top"][::-1]] + [(0, g["start"], 0)], n=6)
    v = c.top
    for s in (1, -1):
        side = c.side[s]
        if not near:
            c.cut(side, g["side"], 0.004, "GlassDark", 0.8)
            continue
        c.cut(side, g["side"], None, "Seal", 0.88)
        c.slab(side, (g["side"], grow(g["side"], -0.018)), 0.0, 0.016, "Gloss", 480, 0.88)
        for lo, hi, mat in ((-9, g["pillars"][0][0][0], "Glass"), (g["pillars"][0][0][0], 99, "GlassDark")):
            part = clip(grow(g["side"], -0.010), lo, hi)
            c.sheet(side, part, 0.005, mat, 200, 0.88)
        for (u0, z0), (u1, z1), w in g["pillars"]:
            lo_z, hi_z = opening(g["side"], (u0 + u1) / 2)
            f = lambda z: u0 + (u1 - u0) * (z - z0) / (z1 - z0)
            a, b = lo_z - 0.004, hi_z + 0.004
            c.slab(side, np.array([(f(a) - w / 2, a), (f(a) + w / 2, a), (f(b) + w / 2, b), (f(b) - w / 2, b)]), 0.0, 0.022, "Gloss", 80, 0.88)
    if not near:
        c.cut(v, top, 0.004, "GlassDark", 2.2)
        return
    c.cut(v, top, None, "Seal", g["deep"])
    c.slab(v, (top, grow(top, -0.026)), 0.0, 0.014, "Gloss", 900, g["deep"])
    inner = grow(top, -0.012)
    turned = inner[:, ::-1]
    for lo, hi, mat in g["panes"]:
        part = clip(turned, lo, hi)[:, ::-1]
        c.sheet(v, part, 0.004, mat, 420, g["deep"])
    for u, w, bow in g["bars"]:  # across, between the panes
        x = float(np.interp(u, [p[1] for p in g["top"]], [p[0] for p in g["top"]]))
        line = [(x * t, u + bow * t * t) for t in np.linspace(-1.0, 1.0, 13)]
        c.slab(v, stroke(line, w), 0.0005, 0.014, "Gloss", 130, g["deep"])


def door(front, sill, middle, side, pillar, mirror):
    """The driver's door's outline: down its front gap, along the sill, up the middle gap and the pillar, and back along the
    window's upper edge. `mirror`: (u, the lowest z) of the mirror that goes with it."""
    (u0, z0), (u1, z1), _ = pillar
    over = grow(side, 0.002)
    head = u0 + (u1 - u0) * (opening(over, u1)[1] - z0) / (z1 - z0)
    back = [p for p in over[len(over) // 3:] if p[0] < head - 0.01 and p[1] > float(front[0][1]) + 0.004]
    zh = opening(over, head)[1]
    return dict(ring=np.vstack([front, [(middle[0][0], sill)], middle[1:], [(head, zh)], back]), mirror=mirror)


def skirt(c, over):
    """The bottom edge all round in matt black, with a clean line."""
    us = np.linspace(-0.2, c.L + 0.2, 30)
    line = [(u, float(c.k["bottom"](min(max(u, 0), c.L))) + over) for u in us]
    for s in (1, -1):
        c.cut(c.side[s], np.array([(-0.2, 0.02), (c.L + 0.2, 0.02)] + line[::-1]), 0.003, "Trim", 1.35)


def across(c, view, inner, outer):
    """Places on a corner's drawing: (t, z) with t from 0 at the body's point `inner` to 1 at `outer`."""
    a, b = c.flat(view, [inner, outer])[:, 0]
    return lambda pts: [(a + (b - a) * p[0], p[1], *p[2:]) for p in pts]


def arch_lips(c, w, mat):
    """A slim edge round each wheel's arch, down to the sill."""
    k = c.k
    r = k["wheel"] + k["arch"]
    for ua in k["axles"]:
        a = np.linspace(math.radians(-8), math.radians(188), 48)
        line = [(ua + (r + w / 2 - 0.002) * math.cos(t), k["wheel"] + (r + w / 2 - 0.002) * math.sin(t)) for t in a]
        for s in (1, -1):
            c.slab(c.side[s], stroke(line, w), 0.0035, 0.012, mat, 260, 0.75)


def wheel_arches(c):
    k = c.k
    for ua in k["axles"]:
        for s in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=(112, 36, 18)[c.lod], radius=k["wheel"] + k["arch"], depth=0.60,
                                                location=(s * 0.88, c.L / 2 - ua, k["wheel"]), rotation=(0, math.pi / 2, 0))
            o = F.set_material(bpy.context.active_object, c.mat["Seal"])
            F.boolean(c.body, o, "DIFFERENCE")
            F.remove(o)


def calipers(c):
    """In the body, so they don't turn with the wheels: on the top of each disc, a little to the rear."""
    k = c.k
    for ua, a in zip(k["axles"], (12, 32)):
        for s in (-1, 1):
            t = math.radians(a)
            y, z = c.L / 2 - ua - 0.150 * math.sin(t), k["wheel"] + 0.150 * math.cos(t)
            c.box("Caliper", (0.060, 0.13, 0.062), (s * (k["track"] / 2 + 0.008), y, z), (t, 0, 0), 0.012)


def handle(c, s, u, z, w=0.155):
    """A door handle flush with the door, pressed in at its front end to swing out."""
    o = polygon([(u - w / 2, z - .013, .012), (u + w / 2, z - .011, .012), (u + w / 2, z + .015, .012), (u - w / 2, z + .013, .012)])
    c.gap(c.side[s], o, 0.0035, 0.006, True)
    if c.lod == 0:
        c.cut(c.side[s], polygon([(u - w / 2 + .008, z - .009, .008), (u - w / 2 + .045, z - .009, .008), (u - w / 2 + .045, z + .010, .008), (u - w / 2 + .008, z + .009, .008)]), 0.004, "Paint", 0.75)


def cabin(c, d):
    """The front: a low dashboard with a slot of air vents along it, the big screen standing in the middle, the round steering
    wheel where the game's drivers hold it (web/src/world/carPeople.ts); the seats and the console."""
    L, near = c.L, c.lod == 0
    u, z = d["dash"]
    y = L / 2 - u
    c.solid(shapes.blob((0, y, z - 0.085), (0.76, 0.27, 0.085), 0.06), ((-0.8, y - 0.35, z - 0.25), (0.8, y + 0.35, z + 0.05)), "Interior", 0.016, 600)
    c.box("Gap", (1.36, 0.012, 0.010), (0, y - 0.266, z - 0.055))
    c.box("Trim", (1.36, 0.010, 0.030), (0, y - 0.268, z - 0.085), bevel=0.004)
    sy, sz = L / 2 - d["screen"][0], d["screen"][1]
    lean = (math.radians(-12), 0, 0)
    c.box("Gloss", (0.365, 0.016, 0.230), (0, sy, sz), lean, 0.006)
    c.box("Screen", (0.345, 0.004, 0.208), (0, sy - 0.0085, sz + 0.0015), lean)
    c.box("Interior", (0.06, 0.06, 0.10), (0, sy + 0.035, sz - 0.11), lean)
    # The steering wheel, its face to the driver.
    hy, hz, r = L / 2 - d["wheel"][0], d["wheel"][1], d["wheel"][2]
    turn = (math.radians(90 - 24), 0, 0)
    back = np.array((0, math.cos(math.radians(24)), math.sin(math.radians(-24))))  # from the wheel into the dashboard
    at = lambda t: (-0.37, hy + back[1] * t, hz + back[2] * t)
    bpy.ops.mesh.primitive_torus_add(major_segments=36 if near else 12, minor_segments=8 if near else 4, major_radius=r, minor_radius=0.0165, location=at(0), rotation=turn)
    c.own(bpy.context.active_object, "Interior")
    c.box("Interior", (0.13, 0.10, 0.045), at(0.010), turn, 0.018)
    c.box("Interior", (2 * r - 0.01, 0.032, 0.020), at(0.008), turn, 0.008)
    low = np.array(at(0.008)) + np.array((0, -math.sin(math.radians(24)), -math.cos(math.radians(24)))) * r * 0.5
    c.box("Interior", (0.036, r, 0.018), tuple(low), turn, 0.008)
    c.rod("Interior", 0.032, 0.24, at(0.13), 14, (math.radians(90 - 24), 0, 0))
    seats(c, 0.37, L / 2 - d["seat"][0], d["seat"][1], L / 2 - d["rear"][0])
    c.box("Interior", (0.22, 0.86, 0.26), (0, L / 2 - d["seat"][0] + 0.38, d["seat"][1] - 0.12), bevel=0.03)
    c.box("Gloss", (0.15, 0.50, 0.006), (0, L / 2 - d["seat"][0] + 0.46, d["seat"][1] + 0.011))


def wipers(c, u, spans):
    """Black wipers lying at the windscreen's foot, under the bonnet's edge."""
    for x0, x1 in spans:
        n = [(x0 + (x1 - x0) * t, u + 0.030 * t + 0.10 * ((x0 + (x1 - x0) * t) / 0.8) ** 2) for t in np.linspace(0, 1, 7)]
        c.slab(c.top, stroke(n, 0.013), 0.016, -0.004, "Trim", 90, 2.6)


def side_camera(c, s, u, z):
    o = polygon([(u, z - .016, .006), (u + .105, z - .002, .004), (u + .105, z + .006, .004), (u, z + .018, .006)])
    c.slab(c.side[s], o, 0.003, 0.006, "Gloss", 50, 0.75)


def model_y(c):
    k, lod, L = c.k, c.lod, c.L
    deck, roof = k["deck"], k["roof"]
    near = lod < 2
    F_, S_, B_ = c.at_front, c.at_side, c.at_back

    # ---- Glass.
    low = [(u, float(deck(u)) + 0.016, 0) for u in np.linspace(1.43, 3.48, 24)]
    kick = [(3.60, float(deck(3.6)) + 0.034, 0), (3.72, float(deck(3.72)) + 0.072, 0), (3.83, float(deck(3.83)) + 0.118, 0)]
    high = [(u, float(roof(u)) - 0.092, 0) for u in np.linspace(3.82, 2.16, 24)]
    side = polygon([(*low[0][:2], 0.016)] + low[1:] + kick + [(3.945, float(roof(3.945)) - 0.094, 0.018)] + high[:-1] + [(*high[-1][:2], 0.12)])
    glass(c, dict(
        start=1.268, end=4.44, deep=2.18,
        top=[(0.40, 1.285, 0), (0.735, 1.365, 0.05), (0.695, 1.62, 0), (0.645, 1.95, 0), (0.610, 2.35, 0), (0.600, 2.9, 0), (0.585, 3.5, 0), (0.570, 4.0, 0), (0.560, 4.40, 0.06), (0.30, 4.435, 0)],
        side=side, pillars=[((2.565, 1.13), (2.640, 1.53), 0.105), ((3.595, 1.17), (3.560, 1.50), 0.045)],
        panes=[(0, 2.30, "Glass"), (2.30, 3.42, "GlassDark"), (3.42, 9, "GlassDark")], bars=[(2.31, 0.11, 0.05), (3.44, 0.07, 0.03)]))

    # ---- The front: one thin light from wing to wing in a slot under the bonnet's edge, the headlamps low in the corners.
    height = lambda x: 0.742 + 0.16 * max(0.0, abs(x) - 0.42) ** 2
    edge = lambda s: [F_(s * x, height(x)) for x in (.56, .62, .68, .74, .79)] + [S_(.27, .782, s), S_(.37, .812, s), S_(.47, .842, s)]
    mid = [(x, height(x)) for x in np.linspace(-.60, .60, 21)]
    for view, line in ((c.front, np.array(mid)), *((c.nose[s], spline(c.flat(c.nose[s], edge(s)), 5)) for s in (1, -1))):
        if not near:
            c.cut(view, stroke(line, 0.026), 0.003, "Lamp", 1.5)
            continue
        c.cut(view, stroke(line, 0.026), 0.018, "LampDark", 1.5)
        c.slab(view, stroke(line, 0.011), -0.004, 0.018, "Lamp", 260, 1.5)
    c.bar = [F_(x, height(x)) for x in np.linspace(-.78, .78, 40)]
    for s in (1, -1):
        v = c.nose[s]
        o = c.on(v, [(F_(s * .490, .628), .008), (F_(s * .500, .646), .008), (F_(s * .70, .668), .03), (S_(.265, .672, s), .012), (S_(.275, .612, s), .02), (F_(s * .76, .585), .03), (F_(s * .64, .600), .04)])
        if not near:
            c.cut(v, o, 0.003, "Lamp", 1.5)
            continue
        c.lamp(v, o, 0.045, "Lens")
        strip(c, v, [F_(s * .53, .641), F_(s * .68, .653), F_(s * .79, .657)], 0.006, -0.008, 0.016, "Lamp", 80)
        for X, z in ((.645, .626), (.715, .627), (.780, .629)):
            p = F_(s * X, z)
            c.box("Reflector", (0.050, 0.02, 0.030), (p[0], p[1] - 0.034, p[2]), (0, 0, -s * 0.5), 0.005)
            c.ball("Gloss", 0.012, (p[0], p[1] - 0.024, p[2]))
    intake = polygon([(-.60, .262, .02), (.60, .262, .02), (.700, .318, .03), (.675, .392, .03), (.50, .404, 0), (-.50, .404, 0), (-.675, .392, .03), (-.700, .318, .03)])
    c.cut(c.front, intake, 0.050 if near else 0.003, "Gap" if near else "Trim", 0.9, "Gloss" if near else None)
    if near:
        bars(c, intake, (0.290, 0.320, 0.350, 0.380), 0.011, "Trim", 0.046)
        lip = polygon([(-.80, .10, 0), (.80, .10, 0), (.76, .232, .03), (.55, .246, 0), (-.55, .246, 0), (-.76, .232, .03)])
        c.slab(c.front, lip, 0.006, 0.02, "Trim", 300, 0.62)
        p = F_(0, .640)
        c.rod("Gap", 0.011, 0.012, (p[0], p[1] - 0.003, p[2]), 16)
    plate(c, F_(0, .505)[1] + 0.006, 0.505, 1)

    # ---- The tail: a smoked channel from side to side under the lip, a red line in it and a hook of light at each corner.
    z0, z1 = 1.016, 1.094
    for view, o in ((c.rear, polygon([(-.72, z0, 0), (.72, z0, 0), (.72, z1, 0), (-.72, z1, 0)])),
                    *((c.tail[s], c.on(c.tail[s], [(B_(s * .60, z0), 0), (B_(s * .60, z1), 0), (B_(s * .74, z1 + .002), .02), (S_(L - .33, z1 + .004, s), .012), (S_(L - .27, z0 - .010, s), .03), (B_(s * .77, z0 - .012), .03)])) for s in (1, -1))):
        if not near:
            c.cut(view, o, 0.003, "Tail", 1.5)
            continue
        c.cut(view, o, 0.024, "LampDark", 1.5)
    if near:
        c.sheet(c.rear, polygon([(-.665, z0 + .002, 0), (.665, z0 + .002, 0), (.665, z1 - .002, 0), (-.665, z1 - .002, 0)]), 0.0015, "Lens", 200, 1.5)
        c.slab(c.rear, stroke([(x, z1 - .016) for x in np.linspace(-.70, .70, 15)], 0.011), -0.006, 0.020, "Tail", 160, 1.5)
        c.slab(c.rear, stroke([(x, z0 + .026) for x in np.linspace(-.638, .638, 13)], 0.030), -0.012, 0.022, "Red", 120, 1.5)
        for s in (1, -1):
            v = c.tail[s]
            o = c.on(v, [(B_(s * .662, z0 + .002), 0), (B_(s * .662, z1 - .002), 0), (B_(s * .74, z1), .02), (S_(L - .332, z1 + .002, s), .012), (S_(L - .272, z0 - .008, s), .03), (B_(s * .77, z0 - .010), .03)])
            c.sheet(v, o, 0.0015, "Lens", 180, 1.5)
            strip(c, v, [B_(s * .66, z1 - .016), B_(s * .76, z1 - .015), S_(L - .24, z1 - .014, s), S_(L - .30, z1 - .013, s)], 0.011, -0.006, 0.020, "Tail")
            strip(c, v, [B_(s * .655, z0 + .012), B_(s * .76, z0 + .006), S_(L - .22, z0 + .005, s), S_(L - .262, z0 + .006, s)], 0.011, -0.006, 0.020, "Tail")
            strip(c, v, [B_(s * .654, z0 + .010), B_(s * .654, z1 - .014)], 0.010, -0.006, 0.020, "Tail", 40)
    insert = polygon([(-.78, .10, 0), (.78, .10, 0), (.80, .30, .04), (.765, .545, .05), (.70, .575, .04), (-.70, .575, .04), (-.765, .545, .05), (-.80, .30, .04)])
    if near:
        c.slab(c.rear, insert, 0.004, 0.02, "Trim", 420, 0.62)
        c.slab(c.rear, polygon([(-.62, .10, 0), (.62, .10, 0), (.56, .300, .03), (-.56, .300, .03)]), 0.012, 0.0, "Trim", 200, 0.62)
        for s in (1, -1):
            c.slab(c.rear, polygon([(s * .56, .510, .006), (s * .70, .510, .006), (s * .695, .528, .006), (s * .56, .528, .006)]), 0.008, 0.0, "Red", 40, 0.7)
        p = B_(0, .548)
        c.rod("Gap", 0.009, 0.02, (p[0], p[1] + 0.006, p[2]), 14)
    else:
        c.cut(c.rear, insert, 0.003, "Trim", 0.7)
    plate(c, B_(0, .455)[1] - 0.008, 0.455, -1)

    # ---- The sides.
    dz = lambda u: float(deck(u)) + 0.004
    for s in (1, -1):
        v = c.side[s]
        first = spline([(1.462, dz(1.462)), (1.440, .96), (1.430, .80), (1.430, .58), (1.437, .36), (1.46, .262), (1.50, .252)], 5)
        middle = spline([(2.560, .252), (2.562, .60), (2.565, .90), (2.572, dz(2.57))], 4)
        c.door = door(first, .252, middle, side, ((2.565, 1.13), (2.640, 1.53), 0), (1.735, 1.05))
        c.gap(v, first)
        c.gap(v, np.array([(1.49, .252), (3.24, .252)]))
        c.gap(v, middle)
        c.gap(v, spline([(3.22, .252), (3.30, .30), (3.385, .52), (3.46, .655), (3.555, .77), (3.615, .92), (3.628, dz(3.63))], 5))
        c.gap(v, spline([(.485, .832), (.50, .775), (.50, .70), (.475, .56), (.478, .47)], 4))
        c.gap(v, spline([(4.175, .46), (4.27, .56), (4.42, .62), (4.50, .74), (4.515, 1.0)], 5))
        handle(c, s, 2.425, .972)
        handle(c, s, 3.420, 1.004)
        side_camera(c, s, 1.245, .888)
        if near:
            c.slab(v, np.array([(1.31, .17), (3.36, .17), (3.36, .236), (1.31, .236)]), 0.004, 0.02, "Trim", 200, 0.75)
    if near:
        arch_lips(c, 0.022, "Trim")
        calipers(c)
    if lod == 0:
        c.gap(c.side[-1], polygon([(4.37, .905, .02), (4.50, .905, .02), (4.50, .990, .02), (4.37, .990, .02)]), 0.004, 0.008, True)
    mirrors(c, 1.735, 1.140, (0.106, 0.088, 0.062), -0.022, 1.076)
    skirt(c, 0.034)

    # ---- The bonnet's and the tailgate's edges.
    c.gap(c.top, both(spline([(0, .098), (.30, .112), (.50, .150), (.60, .205), (.655, .32), (.690, .60), (.715, .95), (.735, 1.22)], 5)), t1=2.7)
    c.gap(c.top, np.array(both(spline([(0, 1.205), (.40, 1.215), (.735, 1.225)], 4))), t1=2.7)
    c.gap(c.rear, both(spline([(0, .590), (.45, .590), (.58, .595), (.640, .640), (.655, .80), (.648, 1.010)], 5)), t1=1.0)
    if near:
        wipers(c, 1.335, ((0.10, -0.60), (0.60, 0.16)))
        cabin(c, dict(dash=(1.62, 0.985), screen=(1.885, 1.065), wheel=(2.02, 0.905, 0.185), seat=(2.80, 0.62), rear=(3.66, 0)))


def model_3(c):
    k, lod, L = c.k, c.lod, c.L
    deck, roof = k["deck"], k["roof"]
    near = lod < 2
    F_, S_, B_ = c.at_front, c.at_side, c.at_back

    # ---- Glass.
    low = [(u, float(deck(u)) + 0.014, 0) for u in np.linspace(1.50, 3.52, 24)]
    kick = [(3.64, float(deck(3.64)) + 0.028, 0), (3.76, float(deck(3.76)) + 0.056, 0), (3.88, float(deck(3.88)) + 0.092, 0)]
    high = [(u, float(roof(u)) - 0.080, 0) for u in np.linspace(3.84, 2.10, 24)]
    side = polygon([(*low[0][:2], 0.016)] + low[1:] + kick + [(3.985, float(roof(3.985)) - 0.084, 0.018)] + high[:-1] + [(*high[-1][:2], 0.12)])
    glass(c, dict(
        start=1.272, end=4.235, deep=2.28,
        top=[(0.40, 1.290, 0), (0.715, 1.375, 0.05), (0.690, 1.60, 0), (0.645, 1.95, 0), (0.612, 2.35, 0), (0.595, 2.9, 0), (0.580, 3.5, 0), (0.570, 3.95, 0), (0.560, 4.18, 0.06), (0.30, 4.228, 0)],
        side=side, pillars=[((2.655, .99), (2.745, 1.36), 0.105), ((3.535, 1.02), (3.580, 1.30), 0.035)],
        panes=[(0, 2.18, "Glass"), (2.18, 2.90, "GlassDark"), (2.90, 9, "GlassDark")], bars=[(2.185, 0.09, 0.05), (2.90, 0.10, 0.02)]))

    # ---- The front: slim lamps at the corners, running back along the wings; a narrow intake low in the bumper.
    for s in (1, -1):
        v = c.nose[s]
        place = across(c, v, F_(s * .455, .62), S_(.44, .72, s))
        o = polygon(place([(0, .606, .006), (.01, .628, .008), (.25, .650, 0), (.50, .684, 0), (.75, .722, 0), (.985, .764, .010), (1.0, .742, .012), (.90, .672, .04), (.72, .618, .05), (.40, .600, .05)]))
        if not near:
            c.cut(v, o, 0.003, "Lamp", 1.5)
            continue
        c.lamp(v, o, 0.045, "Lens")
        c.slab(v, stroke(spline(place([(.045, .615), (.40, .611), (.69, .628), (.86, .680), (.965, .744)]), 8), 0.009), -0.006, 0.016, "Lamp", 260, 1.5)
        for X, z in ((.625, .640), (.690, .650), (.750, .664)):
            p = F_(s * X, z)
            c.box("Reflector", (0.052, 0.02, 0.024), (p[0], p[1] - 0.036, p[2]), (0, 0, -s * 0.6), 0.005)
            c.ball("Gloss", 0.010, (p[0], p[1] - 0.026, p[2]))
    slot = polygon([(-.56, .262, .02), (.56, .262, .02), (.635, .300, .018), (.56, .322, .02), (-.56, .322, .02), (-.635, .300, .018)])
    c.cut(c.front, slot, 0.045 if near else 0.003, "Gap" if near else "Trim", 0.9, "Gloss" if near else None)
    if near:
        bars(c, slot, (0.282, 0.302), 0.008, "Trim", 0.040)
        lip = polygon([(-.76, .10, 0), (.76, .10, 0), (.70, .208, .03), (.50, .222, 0), (-.50, .222, 0), (-.70, .208, .03)])
        c.slab(c.front, lip, 0.005, 0.02, "Trim", 300, 0.62)
    plate(c, F_(0, .455)[1] + 0.006, 0.455, 1)

    # ---- The tail: lamps round the corners with a C of light, open to the middle; a black lower bumper.
    for s in (1, -1):
        v = c.tail[s]
        place = across(c, v, B_(s * .455, .95), S_(L - .32, .95, s))
        o = polygon(place([(0, .936, .010), (0, .962, .010), (.35, .972, 0), (.70, .978, 0), (1.0, .984, .014), (.955, .905, .035), (.78, .868, .05), (.45, .886, .08)]))
        if not near:
            c.cut(v, o, 0.003, "Tail", 1.5)
            continue
        c.lamp(v, o, 0.028, "Lens")
        hook = [(*p, 0) for p in place([(.04, .951), (.30, .959)])] + [(*p[:2], .022) for p in place([(.735, .965), (.745, .888)])] + [(*p, 0) for p in place([(.36, .905)])]
        hook = polygon([*hook, (hook[-1][0], .80, 0), (hook[0][0], .80, 0)], n=6)[:-2]  # rounded at its closed end
        c.slab(v, stroke(hook, 0.011), -0.006, 0.022, "Tail", 260, 1.5)
        c.slab(v, polygon(place([(.36, .924, .004), (.30, .944, .004), (.69, .950, .010), (.70, .902, .010)])), -0.014, 0.024, "Red", 60, 1.5)
        c.slab(v, polygon(place([(.79, .888, .008), (.785, .966, .008), (.955, .970, .008), (.915, .914, .015)])), -0.014, 0.024, "Red", 60, 1.5)
    lower = polygon([(-.80, .10, 0), (.80, .10, 0), (.76, .235, .04), (.60, .330, .06), (.46, .372, .05), (-.46, .372, .05), (-.60, .330, .06), (-.76, .235, .04)])
    if near:
        c.slab(c.rear, lower, 0.004, 0.02, "Trim", 420, 0.60)
        for x in (-.36, -.12, .12, .36):  # the diffuser's fins
            c.slab(c.rear, polygon([(x - .007, .12, 0), (x + .007, .12, 0), (x + .004, .285, .003), (x - .004, .285, .003)]), 0.030, 0.0, "Trim", 30, 0.60)
        c.slab(c.rear, polygon([(-.11, .300, .004), (.11, .300, .004), (.11, .318, .004), (-.11, .318, .004)]), 0.008, 0.0, "Red", 40, 0.6)
        c.cut(c.rear, polygon([(-.300, .672, .02), (.300, .672, .02), (.290, .822, .02), (-.290, .822, .02)]), 0.016, "Paint", 0.9)
        p = B_(0, .842)
        c.rod("Gap", 0.009, 0.02, (p[0], p[1] + 0.006, p[2]), 14)
    else:
        c.cut(c.rear, lower, 0.003, "Trim", 0.7)
    plate(c, B_(0, .745)[1] + (0.010 if near else -0.008), 0.745, -1)

    # ---- The sides.
    dz = lambda u: float(deck(u)) + 0.004
    for s in (1, -1):
        v = c.side[s]
        first = spline([(1.520, dz(1.52)), (1.490, .86), (1.472, .72), (1.462, .54), (1.455, .36), (1.470, .250), (1.51, .236)], 5)
        middle = spline([(2.628, .236), (2.634, .50), (2.640, .78), (2.652, dz(2.65))], 4)
        c.door = door(first, .236, middle, side, ((2.655, .99), (2.745, 1.36), 0), (1.860, 0.95))
        c.gap(v, first)
        c.gap(v, np.array([(1.50, .236), (3.16, .236)]))
        c.gap(v, middle)
        c.gap(v, spline([(3.14, .236), (3.22, .29), (3.32, .48), (3.42, .615), (3.54, .72), (3.62, .84), (3.645, dz(3.64))], 5))
        c.gap(v, spline([(.452, .760), (.485, .725), (.51, .680), (.535, .600), (.555, .53)], 4))
        c.gap(v, spline([(4.10, .46), (4.20, .56), (4.36, .615), (4.425, .72), (4.43, .90)], 5))
        handle(c, s, 2.515, .862)
        handle(c, s, 3.480, .902)
        side_camera(c, s, 1.215, .762)
        if near:
            c.slab(v, np.array([(1.29, .15), (3.32, .15), (3.32, .214), (1.29, .214)]), 0.004, 0.02, "Trim", 200, 0.75)
    if near:
        calipers(c)
    if lod == 0:
        c.gap(c.side[-1], polygon([(4.29, .765, .02), (4.41, .765, .02), (4.41, .850, .02), (4.29, .850, .02)]), 0.004, 0.008, True)
    mirrors(c, 1.860, 1.038, (0.104, 0.086, 0.057), -0.020, 0.982)
    skirt(c, 0.034)

    # ---- The bonnet's and the boot's edges.
    c.gap(c.top, both(spline([(0, .082), (.25, .094), (.42, .128), (.54, .190), (.625, .32), (.672, .60), (.700, .95), (.715, 1.235)], 5)), t1=2.9)
    c.gap(c.top, both(spline([(0, 1.215), (.40, 1.222), (.715, 1.238)], 4)), t1=2.9)
    c.gap(c.top, both(spline([(0, 4.262), (.40, 4.256), (.575, 4.215), (.615, 4.27), (.610, 4.45), (.590, 4.60)], 4)), t1=2.20)
    c.gap(c.rear, both(spline([(0, .640), (.40, .640), (.50, .650), (.550, .700), (.575, .80), (.585, .880)], 5)), t1=1.0)
    if near:
        wipers(c, 1.335, ((0.08, -0.60), (0.58, 0.14)))
        cabin(c, dict(dash=(1.64, 0.912), screen=(1.955, 0.995), wheel=(2.10, 0.860, 0.180), seat=(2.86, 0.50), rear=(3.62, 0)))
