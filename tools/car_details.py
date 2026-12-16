"""What sits on and in the everyday cars (tools/traffic_cars.py): windows, seats, mirrors, plates, and the hatchback's
and the estate's own lamps, grilles, gaps and bumpers (`passenger_car`). The van's are in tools/car_van.py. u is metres
from the front bumper, z metres up; s is the side (1 right, -1 left)."""
import math

import bpy
import numpy as np

import car_field as F
import car_shapes as shapes
from car_build import MAT
from car_field import grow, polygon, spline, stroke

XS = np.linspace(-1, 1, 15)


def arches(c):
    """The wheels' room: a round well each side, black."""
    k = c.k
    for ua in k["axles"]:
        for s in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=(72, 36, 14)[c.lod], radius=k["wheel"] + k["arch"], depth=0.60,
                                                location=(s * 0.87, c.L / 2 - ua, k["wheel"]), rotation=(0, math.pi / 2, 0))
            o = F.set_material(bpy.context.active_object, MAT["Seal"])
            F.boolean(c.body, o, "DIFFERENCE")
            F.remove(o)


def clip(poly, lo, hi):
    """The part of an outline with its first number between lo and hi."""
    def half(p, keep, at):
        out = []
        for i in range(len(p)):
            a, b = p[i - 1], p[i]
            if keep(a[0]) != keep(b[0]):
                out.append(a + (b - a) * (at - a[0]) / (b[0] - a[0]))
            if keep(b[0]):
                out.append(b)
        return np.array(out)
    p = half(np.asarray(poly), lambda v: v >= lo, lo)
    return half(p, lambda v: v <= hi, hi) if len(p) else p


def widths(poly):
    """Half the width of an outline by height, as two lists for np.interp."""
    p = np.asarray(poly)
    zs = np.linspace(p[:, 1].min() + 0.004, p[:, 1].max() - 0.004, 24)
    ws = [max([a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) for a, b in zip(p, np.roll(p, -1, 0)) if (a[1] - z) * (b[1] - z) < 0] or [0.0]) for z in zs]
    return zs, np.array(ws)


def windows(c, dlo, pillars, screen, back, tint_from):
    """The openings, their black seals and the panes: each side's glass is one opening with the pillars black over it.
    `pillars`: ((u, z) at the foot, (u, z) at the head, width), reaching past the opening's edges."""
    if c.lod == 2:
        for s in (1, -1):
            c.cut(c.side[s], dlo, 0.004, "GlassDark", 0.8)
        c.cut(c.front, screen, 0.004, "GlassDark", 2.4)
        if back is not None:
            c.cut(c.rear, back, 0.004, "GlassDark", 1.2)
        return
    for s in (1, -1):
        v = c.side[s]
        c.cut(v, dlo, None, "Seal", 0.86)
        c.slab(v, (dlo, grow(dlo, -0.016)), -0.001, 0.016, "Seal", 420, 0.86)
        for lo, hi, mat in ((-9, tint_from, "Glass"), (tint_from, 99, "GlassDark")):  # tinted behind the middle pillar
            part = clip(grow(dlo, -0.010), lo, hi)
            if len(part) > 2:
                c.sheet(v, part, 0.0065, mat, 160, 0.86)
        zs, _ = widths(dlo)
        for (u0, z0), (u1, z1), w in pillars:
            # Trimmed to the opening: its edges cut the pillar's outline off above and below.
            lo_z, hi_z = opening(dlo, (u0 + u1) / 2)
            f = lambda z: u0 + (u1 - u0) * (z - z0) / (z1 - z0)
            a, b = lo_z - 0.004, hi_z + 0.004
            c.slab(v, np.array([(f(a) - w / 2, a), (f(a) + w / 2, a), (f(b) + w / 2, b), (f(b) - w / 2, b)]), -0.0012, 0.022, "Gloss", 60, 0.86)
    c.cut(c.front, screen, None, "Seal", 2.36)
    c.slab(c.front, (screen, grow(screen, -0.022)), -0.001, 0.014, "Gloss", 400, 2.6)
    c.sheet(c.front, grow(screen, -0.012), 0.004, "Glass", 260, 2.6)
    if back is not None:
        c.cut(c.rear, back, None, "Seal", 1.0)
        c.slab(c.rear, (back, grow(back, -0.028)), -0.001, 0.014, "Gloss", 340, 1.3)
        c.sheet(c.rear, grow(back, -0.012), 0.004, "GlassDark", 200, 1.3)


def opening(poly, u):
    """The lowest and the highest z of an outline at u."""
    z = [a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]) for a, b in zip(poly, np.roll(poly, -1, 0)) if (a[0] - u) * (b[0] - u) < 0]
    return min(z), max(z)


def plate(c, y, z, sign):
    """A blank number plate in its black holder; `sign`: 1 facing forwards, -1 back. The blue band on the reader's left."""
    c.box("Trim", (0.535, 0.012, 0.125), (0, y, z), bevel=0.004)
    c.box("Plate", (0.474, 0.006, 0.108), (-0.021 * sign, y + sign * 0.006, z))
    c.box("PlateBand", (0.042, 0.006, 0.108), (0.237 * sign, y + sign * 0.006, z))


def seats(c, x, y, z, rear=None, w=0.25):
    """The front seats (cushion, back, headrest), and a bench behind."""
    g = 0.014 if c.lod == 0 else 0.022
    t = math.radians(16)

    def group(a, b, h, box, tris):
        c.solid(lambda X, Y, Z: np.minimum(F.smin(a(X, Y, Z), b(X, Y, Z), 0.05), h(X, Y, Z)), box, "Fabric", g, tris)
    group(shapes.blob((x, y + 0.24, z), (w, 0.25, 0.075), 0.06), shapes.blob((x, y - 0.06, z + 0.34), (w - 0.01, 0.07, 0.32), 0.06, t),
          shapes.blob((x, y - 0.17, z + 0.75), (0.125, 0.05, 0.085), 0.045, t), ((-x - w, y - 0.35, z - 0.1), (x + w, y + 0.5, z + 0.9)), 1500)
    if rear is not None:
        y = rear
        group(shapes.blob((0, y + 0.24, z), (0.62, 0.24, 0.08), 0.06), shapes.blob((0, y - 0.07, z + 0.30), (0.62, 0.07, 0.30), 0.06, t),
              shapes.blob((0.38, y - 0.18, z + 0.66), (0.12, 0.045, 0.07), 0.04, t), ((-0.65, y - 0.35, z - 0.1), (0.65, y + 0.5, z + 0.8)), 1100)


def dashboard(c, u, z, width, x=0.37, tilt=25):
    """The dashboard, a screen on it and the steering wheel (the driver on the left)."""
    y = c.L / 2 - u
    a = shapes.blob((0, y, z - 0.10), (width, 0.21, 0.11), 0.06)
    b = shapes.blob((x, y - 0.12, z + 0.015), (0.17, 0.09, 0.035), 0.03)
    c.solid(lambda X, Y, Z: F.smin(a(X, Y, Z), b(X, Y, Z), 0.05), ((-width, y - 0.3, z - 0.3), (width, y + 0.3, z + 0.1)), "Interior", 0.016, 700)
    if c.lod == 0:
        c.box("Gloss", (0.24, 0.012, 0.13), (0, y - 0.20, z + 0.02), (math.radians(-12), 0, 0), 0.004)
    turn = (math.radians(90 - tilt), 0, 0)
    near = c.lod == 0
    bpy.ops.mesh.primitive_torus_add(major_segments=28 if near else 12, minor_segments=8 if near else 4, major_radius=0.182, minor_radius=0.015,
                                     location=(-x, y - 0.34, z + 0.005), rotation=turn)
    c.own(bpy.context.active_object, "Interior")
    c.box("Interior", (0.10, 0.10, 0.05), (-x, y - 0.325, z - 0.005), turn, 0.015)
    c.box("Interior", (0.33, 0.025, 0.030), (-x, y - 0.335, z - 0.005), turn, 0.008)


def mirrors(c, u, z, size, out, foot_z, shell_mat="Paint"):
    """The door mirrors: a rounded shell, cut off flat at the back with the glass in it, on a black foot."""
    y = c.L / 2 - u
    a, b, h = size
    X0 = abs(c.at_side(u, foot_z)[0])
    cx = X0 + out + a
    shell = shapes.blob((cx, y, z), (a, b, h), min(b, h) * 0.85)
    lean = lambda X, Y: (Y - y) + 0.16 * (np.abs(X) - cx) + b * 0.45
    box = ((-cx - a, y - b, z - h), (cx + a, y + b, z + h))
    c.solid(lambda X, Y, Z: F.smax(shell(X, Y, Z), -lean(X, Y), 0.012), box, shell_mat, 0.009, 1300)
    if c.lod < 2:
        c.solid(lambda X, Y, Z: F.smax(shell(X, Y, Z) + 0.010, np.abs(lean(X, Y)) - 0.003, 0.002), box, "Chrome", 0.005, 300)
        foot = shapes.blob(((X0 + cx) / 2 - 0.02, y + 0.005, (foot_z + z - h) / 2 + 0.012),
                           ((cx - X0) / 2 + 0.02, 0.028, 0.016 + abs(z - h - foot_z) / 2), 0.014)
        c.solid(foot, ((-cx, y - 0.1, foot_z - 0.08), (cx, y + 0.1, z)), "Gloss", 0.008, 260)


def bars(c, shape, rows, w, mat, deep, out=0.0):
    """Slats across an opening in the front, each as wide as the opening is there."""
    for z in rows:
        x = float(np.interp(z, *widths(shape)))
        c.slab(c.front, np.array([(-x, z - w / 2), (x, z - w / 2), (x, z + w / 2), (-x, z + w / 2)]), -0.010 + out, deep, mat, 70, 0.9)


def strip(c, view, points, w, over, under, mat, tris=140):
    """A light strip along points on the body, deep in a lamp."""
    c.slab(view, stroke(spline(c.flat(view, points)), w), over, under, mat, tris, 1.5)


def unit(c, s, X, z, r, back):
    """A round headlight unit: a bright ring, a glass eye in a dark bowl."""
    p = c.at_front(s * X, z)
    c.rod("Reflector", r, 0.034, (p[0], p[1] - back, p[2]))
    c.rod("Gloss", r * 0.90, 0.037, (p[0], p[1] - back, p[2]))
    c.ball("Lamp", r * 0.70, (p[0], p[1] - back + 0.006, p[2]))


def passenger_car(c):
    """The hatchback's and the estate's parts."""
    k, lod, L = c.k, c.lod, c.L
    hatch = k["name"] == "hatch"
    deck, roof = k["deck"], k["roof"]
    F_, S_, B_ = c.at_front, c.at_side, c.at_back

    # ---- Glass. The side opening: along the waist, up behind the rear door, under the roof's edge.
    if hatch:
        u0, u1, t0, t1 = 1.44, 3.22, 2.10, 3.36
        rear_end = [(3.50, 1.040, 0.05), (3.60, 1.120, 0.05), (3.50, float(roof(3.50)) - 0.112, 0.05)]
        pillars = [((2.555, 0.93), (2.625, 1.42), 0.105), ((3.345, 0.93), (3.265, 1.42), 0.040)]
    else:
        u0, u1, t0, t1 = 1.52, 4.02, 2.20, 4.12
        rear_end = [(4.20, 1.035, 0.05), (4.33, 1.110, 0.05), (4.24, float(roof(4.24)) - 0.108, 0.05)]
        pillars = [((2.625, 0.93), (2.695, 1.42), 0.105), ((3.50, 0.93), (3.46, 1.42), 0.075)]
    low = [(u, float(deck(u)) + 0.012, 0) for u in np.linspace(u0, u1, 24)]
    high = [(u, float(roof(u)) - 0.100, 0) for u in np.linspace(t1, t0, 24)]
    dlo = polygon([(*low[0][:2], 0.018)] + low[1:] + rear_end + high[:-1] + [(*high[-1][:2], 0.09)])
    z0, (_, zt), (_, zb) = k["screen"][0][1], *k["back"]
    screen = polygon([(0.790 * x, z0 + 0.028 + 0.016 * x * x, 0.03 if abs(x) == 1 else 0) for x in XS]
                     + [(0.590 * x, z0 + 0.456 - 0.034 * x * x, 0.05 if abs(x) == 1 else 0) for x in XS[::-1]])
    back = polygon([(0.640 * x, zb + 0.050 + 0.010 * x * x, 0.05 if abs(x) == 1 else 0) for x in XS]
                   + [(0.535 * x, zt - 0.045 - 0.020 * x * x, 0.05 if abs(x) == 1 else 0) for x in XS[::-1]])
    windows(c, dlo, pillars, screen, back, pillars[0][0][0] + 0.02)

    # ---- The front: lamps from the nose round into the wings, the grille between them, the intakes below.
    for s in (1, -1):
        v = c.nose[s]
        if hatch:
            o = [(F_(s * .455, .675), .012), (F_(s * .450, .728), .012), (F_(s * .62, .748), .05), (S_(.40, .805, s), .03), (S_(.50, .822, s), .008),
                 (S_(.42, .765, s), .05), (F_(s * .765, .690), .05), (F_(s * .66, .668), .05)]
            line = [F_(s * .475, .686), F_(s * .60, .680), F_(s * .70, .688), F_(s * .765, .712), S_(.40, .775, s)]
            eyes, ez = (0.565, 0.680), 0.718
        else:
            o = [(F_(s * .430, .640), .010), (F_(s * .440, .735), .02), (F_(s * .62, .750), .05), (S_(.42, .800, s), .03), (S_(.56, .826, s), .008),
                 (S_(.44, .750, s), .04), (F_(s * .780, .655), .04), (F_(s * .62, .632), .05)]
            line = [S_(.46, .798, s), F_(s * .79, .748), F_(s * .64, .722), F_(s * .46, .712)]
            eyes, ez = (0.540, 0.665), 0.676
        o = c.on(v, o)
        if lod == 2:
            c.cut(v, o, 0.003, "Lamp", 1.5)
            continue
        c.lamp(v, o, 0.055, "Lens")
        strip(c, v, line, 0.011, -0.006, 0.016, "Lamp")
        for e in eyes:
            unit(c, s, e, ez, 0.037, 0.040)
    if hatch:
        grille = polygon([(0.435 * x, 0.670 + 0.006 * x * x, 0.012 if abs(x) == 1 else 0) for x in XS]
                         + [(0.430 * x, 0.734 - 0.006 * x * x, 0.012 if abs(x) == 1 else 0) for x in XS[::-1]])
        rows = [0.702]
        intake = polygon([(-0.50, 0.275, .03), (0.50, 0.275, .03), (0.60, 0.425, .04), (-0.60, 0.425, .04)])
        rows2 = [0.315, 0.350, 0.385]
        pz = 0.535
    else:
        grille = polygon([(-.36, .520, .04), (.36, .520, .04), (.415, .640, .03), (.410, .725, .03), (-.410, .725, .03), (-.415, .640, .03)])
        rows = [0.555, 0.590, 0.625, 0.660, 0.695]
        intake = polygon([(-0.56, 0.270, .03), (0.56, 0.270, .03), (0.50, 0.385, .03), (-0.50, 0.385, .03)])
        rows2 = [0.305, 0.345]
        pz = 0.455
    near = lod < 2
    c.cut(c.front, grille, 0.030 if near else 0.003, "Gap" if near else "Trim", 0.9)
    c.cut(c.front, intake, 0.045 if near else 0.003, "Gap" if near else "Trim", 0.9)
    if near:
        bars(c, grille, rows, 0.013, "Gloss", 0.028)
        bars(c, intake, rows2, 0.013, "Trim", 0.042)
        if lod == 0:
            c.slab(c.front, (grow(grille, 0.005), grow(grille, -0.006)), 0.003, 0.012, "Gloss" if hatch else "Chrome", 420, 0.9)
        for s in (1, -1):  # the outer intakes, upright, with a fog lamp in them
            o = c.on(c.nose[s], [(F_(s * .665, .300), .02), (F_(s * .770, .330), .03), (F_(s * .785, .500), .02), (F_(s * .700, .470), .03)])
            c.cut(c.nose[s], o, 0.035, "Gap", 1.5, "Gloss")
            p = F_(s * 0.718, 0.360)
            c.rod("Reflector", 0.030, 0.02, (p[0], p[1] - 0.022, p[2]), 20)
        lip = polygon([(-.72, .10, 0), (.72, .10, 0), (.66, .236, .04), (.50, .246, 0), (-.50, .246, 0), (-.66, .236, .04)])
        c.slab(c.front, lip, 0.007, 0.02, "Trim", 300, 0.55)
    plate(c, F_(0, pz)[1] + 0.005, pz, 1)

    # ---- The back: lamps round the corners, the number plate in its recess, a black lower bumper.
    z = 0.925 if hatch else 0.915
    for s in (1, -1):
        v = c.tail[s]
        if hatch:
            o = [(B_(s * .440, z - .030), .012), (B_(s * .440, z + .035), .012), (B_(s * .66, z + .052), .04), (S_(L - .33, z + .030, s), .02),
                 (S_(L - .30, z - .020, s), .03), (B_(s * .74, z - .115), .04), (B_(s * .58, z - .095), .05)]
            one = [B_(s * .47, z + .004), B_(s * .62, z + .010), B_(s * .73, z + .008), S_(L - .26, z + .006, s)]
            two = [B_(s * .60, z - .065), B_(s * .72, z - .075)]
        else:
            o = [(B_(s * .420, z - .045), .015), (B_(s * .430, z + .030), .015), (B_(s * .68, z + .062), .04), (S_(L - .36, z + .052, s), .02),
                 (S_(L - .30, z - .035, s), .04), (B_(s * .755, z - .135), .04), (B_(s * .64, z - .120), .06)]
            one = [S_(L - .27, z + .028, s), B_(s * .76, z + .022), B_(s * .62, z - .004), B_(s * .45, z - .010)]
            two = [S_(L - .24, z - .030, s), B_(s * .745, z - .085)]
        o = c.on(v, o)
        if lod == 2:
            c.cut(v, o, 0.003, "Tail", 1.5)
            continue
        c.lamp(v, o, 0.030, "TailLens")
        strip(c, v, one, 0.016, -0.007, 0.020, "Tail")
        strip(c, v, two, 0.020, -0.007, 0.020, "Tail", 60)
    pz = 0.800 if hatch else 0.790
    if near:
        c.cut(c.rear, polygon([(-.325, pz - .068, .02), (.325, pz - .068, .02), (.310, pz + .085, .02), (-.310, pz + .085, .02)]), 0.020, "Paint", 0.9)
        c.box("Gloss", (0.50, 0.022, 0.018), (0, B_(0, pz + 0.078)[1] + 0.008, pz + 0.076), bevel=0.005)
        lower = polygon([(-.86, .10, 0), (.86, .10, 0), (.80, .335, .03), (.50, .345, .05), (.42, .405, .05), (-.42, .405, .05), (-.50, .345, .05), (-.80, .335, .03)])
        c.slab(c.rear, lower, 0.004, 0.02, "Trim", 420, 0.50)
        for s in (1, -1):
            c.slab(c.rear, polygon([(s * .60, .428, .008), (s * .755, .428, .008), (s * .750, .458, .008), (s * .60, .458, .008)]), 0.003, 0.01, "Tail", 60, 0.9)
        c.slab(c.rear, polygon([(-.20, zt + .008, .004), (.20, zt + .008, .004), (.20, zt + .024, .004), (-.20, zt + .024, .004)]), 0.002, 0.012, "Tail", 60, 0.19 + L - k["back"][0][0])
        c.slab(c.rear, stroke(np.array([(0.02, zb + 0.075), (-0.33, zb + 0.10)]), 0.014), 0.016, -0.004, "Trim", 50, 1.3)  # the rear wiper
        c.box("Trim", (0.05, 0.035, 0.05), (0.02, B_(0.02, zb + 0.06)[1] - 0.006, zb + 0.06), bevel=0.012)
    else:
        c.cut(c.rear, polygon([(-.80, .18, 0), (.80, .18, 0), (.74, .34, 0), (-.74, .34, 0)]), 0.003, "Trim", 0.9)
    plate(c, B_(0, pz - 0.01)[1] + (0.016 if near else -0.01), pz - 0.012, -1)

    # ---- The sides: door gaps, handles, the filler flap, mirrors.
    a1, a2 = k["axles"]
    r, zr = k["wheel"] + k["arch"], k["wheel"]
    d0, db, zs = a1 + r + 0.085, pillars[0][0][0], 0.232
    tip = pillars[1][0][0] + 0.02 if hatch else a2 - 0.06
    round_arch = [(a2 - (r + 0.045) * math.cos(t), zr + (r + 0.045) * math.sin(t)) for t in np.linspace(math.radians(8), math.radians(62), 10)]
    for s in (1, -1):
        v = c.side[s]
        front_edge = [(d0 + .06, float(deck(d0 + .06)) - .03), (d0 + .015, .78), (d0, .60), (d0 + .004, .40), (d0 + .02, zs + .03), (d0 + .05, zs)]
        rear_edge = [(a2 - r - .055, zs + .012)] + round_arch + [(tip - .02, .86), (tip, float(deck(tip)) + .004)]
        c.gap(v, np.vstack([spline(front_edge, 6), [(a2 - r - .075, zs)], spline(rear_edge, 3)]))
        c.gap(v, np.array([(db - .012, zs), (db - .010, .60), (db, float(deck(db)) + .004)]))
        # The wings against the bumpers.
        c.gap(v, spline([(a1 - r * .86, zr + r * .52 + .01), (a1 - r - .02, .635), (.42, .775 if hatch else .765)], 4))
        c.gap(v, spline([(a2 + r * .86, zr + r * .52 + .01), (a2 + r + .04, .600), (L - .275, .675 if hatch else .660), (L - .285, .890)], 5))
        if near:
            for u in (db - 0.165, tip - (0.165 if hatch else 0.19)):  # a handle: a bar over a hollow
                z = float(k["crease"](u)) - 0.035
                if lod == 0:
                    c.cut(v, polygon([(u - .055, z - .028, .026), (u + .055, z - .028, .026), (u + .055, z + .022, .022), (u - .055, z + .022, .022)]), 0.014, "Paint", 0.75)
                c.slab(v, polygon([(u - .105, z - .004, .010), (u + .095, z + .002, .010), (u + .095, z + .025, .010), (u - .105, z + .019, .010)]), 0.026, -0.010, "Paint", 110, 0.75)
                for e in (u - 0.095, u + 0.083):
                    c.slab(v, polygon([(e - .012, z - .002, .004), (e + .012, z - .002, .004), (e + .012, z + .021, .004), (e - .012, z + .021, .004)]), 0.012, 0.002, "Paint", 24, 0.75)
    if lod == 0:
        fu, fz = a2 + 0.10, 0.865 if hatch else 0.855
        c.gap(c.side[1], polygon([(fu - .085, fz - .075, .03), (fu + .085, fz - .075, .03), (fu + .085, fz + .065, .03), (fu - .085, fz + .065, .03)]), 0.004, 0.010, True)
    mirrors(c, 1.60 if hatch else 1.68, 1.025, (0.100, 0.085, 0.066), 0.045, 0.975)

    # ---- The bonnet's and the tailgate's edges.
    us = k["screen"][0][0]
    line = spline([(0.0, .135), (.25, .142), (.44, .165), (.58, .225), (.665, .34), (.700, .55), (.725, .80), (.735, us + .02)], 5)
    c.gap(c.top, np.vstack([line[::-1] * (-1, 1), line[1:]]), t1=2.75)
    zg = 0.700 if hatch else 0.680  # on the upright face, over the bumper's ledge
    line = spline([(0.0, zg), (.45, zg), (.60, zg + .008), (.655, zg + .045), (.668, zg + .14), (.660, zb + .02), (.575, zt - .06)], 5)
    c.gap(c.rear, np.vstack([line[::-1] * (-1, 1), line[1:]]), t1=1.0)
    if near:
        # The black scuttle under the windscreen with the wipers, and the aerial, a small fin on the roof.
        cowl = polygon([(0.70 * x, us + 0.015 + 0.055 * x * x, 0) for x in XS] + [(0.72 * x, us + 0.085 + 0.19 * x * x, 0) for x in XS[::-1]])
        c.slab(c.top, cowl, 0.002, 0.010, "Trim", 260, 2.5)
        for x0, x1 in ((0.10, -0.50), (0.66, 0.04)):
            c.slab(c.front, stroke(spline([(x0, z0 + .040), ((x0 + x1) / 2, z0 + .062), (x1, z0 + .080)], 5), 0.014), 0.018, -0.005, "Trim", 70, 2.3)
        y, zf = L / 2 - k["back"][0][0] + 0.22, float(roof(k["back"][0][0] - 0.22))
        fin = lambda X, Y, Z: np.sqrt((X / .018) ** 2 + ((Y - y) / .075) ** 2 + ((Z - zf + .005 + .30 * (Y - y)) / .050) ** 2) * .018 - .018
        c.solid(fin, ((-0.03, y - 0.1, zf - 0.06), (0.03, y + 0.1, zf + 0.09)), "Gloss", 0.006, 200)
        if not hatch:
            for s in (1, -1):  # roof rails on feet
                c.slab(c.top, stroke(spline([(s * .560, 1.98), (s * .565, 3.0), (s * .550, 4.22)], 8), 0.026), 0.046, -0.026, "Trim", 220, 2.0)
                for u in (2.02, 2.75, 3.48, 4.17):
                    x = s * 0.563
                    c.slab(c.top, polygon([(x - .013, u - .05, .008), (x + .013, u - .05, .008), (x + .013, u + .05, .008), (x - .013, u + .05, .008)]), 0.030, 0.004, "Trim", 40, 2.0)
        seats(c, 0.36, L / 2 - (2.42 if hatch else 2.48), 0.50, L / 2 - (3.30 if hatch else 3.42))
        dashboard(c, us + 0.40, 0.915, 0.70)
