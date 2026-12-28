"""Build the quad of the track in the woods (web/src/world/quad.ts) in Blender, from the published sizes of middle-sized
four-wheelers.

Run (Blender 5, no window):
  blender -b -P tools/quad.py -- <out.glb> [preview_dir]

  e.g. blender -b -P tools/quad.py -- web/public/models/quad.glb

A sporty four-wheel drive for two, no brand, no logos: 1.28 m between the axles, 2.02 m long, 1.17 m wide, the seat at
0.86 m, 24 inch tyres (0.61 m) on 12 inch wheels, 0.20 m of travel on double wishbones all round, 0.28 m of ground clearance.

The parts, by the names the game looks for:
- Body: the bodywork (Paint: each quad's own colour), the seat, the frame, the engine, the lamps;
- Steer: bars, grips, levers and hand guards; its origin on the steering column, its local +Y (the game's) along it;
- Arm: the wishbones of the front right wheel, as they stand at rest; the game mirrors them to the other three corners and
  shears them up and down with the wheel;
- Shock: a spring and its damper, its origin at the top, down along the game's local -Z, SHOCK m long at rest;
- Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR: with the axle as their origin, the left ones turned round (their faces look out);
- Far: a simple copy of the whole for far off.
Paint, Tyre, Rim, LightBar, TailLight and Lens are the cars' materials (web/src/world/car.ts); everything matt (plastic, seat,
frame, springs) is one material, Drab, with its colour on the corners. The shade the quad casts on itself is on the corners
of all of them (tools/car_parts.py: bake_ao).

The origin is on the ground midway between the axles, the front Blender's +Y.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car_parts as cp  # noqa: E402
from sweep_kit import Builder, mat, srgb  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PREVIEW = argv[1] if len(argv) > 1 else ""

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# ---------------------------------------------------------------- sizes (m); the same in web/src/world/quad.ts
R = 0.305                                   # the tyres
WB = 1.28
TRACK = {1: 0.475, -1: 0.460}               # half the track, front and rear
WIDE = {1: 0.205, -1: 0.250}                # the tyres' width
SEAT = 0.86
COLUMN = Vector((0, 0.335, 0.80))           # the steering column's foot under the bars
RAKE = math.radians(27)
GRIP = Vector((0.335, 0.115, 1.105))
SHOCK_A = Vector((0.205, 0.0, 0.665))       # from its axle: the spring's top on the frame
SHOCK_B = Vector((0.315, 0.0, 0.318))       # and its foot on the lower wishbone
ARM_IN = 0.13                               # where the wishbones turn
SHOCK = (SHOCK_A - SHOCK_B).length

PAINT = mat("Paint", "#ffffff", 0.3, 0.1)
RIM = mat("Rim", "#6a6e76", 0.3, 0.75)
TYRE = mat("Tyre", "#1b1a19", 0.9)
LAMP = mat("LightBar", "#e4ecf5", 0.1)
TAIL = mat("TailLight", "#7a0a0d", 0.2)
LENS = mat("Lens", "#121316", 0.03)
# All Drab in the game, each with its own colour on the corners.
TINTS = {"black": "#1b1c1e", "plastic": "#26282a", "seat": "#202023", "seam": "#3a3b3f", "frame": "#17181a", "steel": "#777b80", "dark": "#3b3d40",
         "spring": "#d8a21a", "rubber": "#161616", "foot": "#2f3133", "copper": "#7a6552", "screen": "#0c1013"}
D = {k: mat("Drab " + k, v, 0.8) for k, v in TINTS.items()}
ON_RIM = {"dark": 0.10, "nut": 0.8, "disc": 0.6}  # the wheels' other parts: the rim's metal, darker by so much
W = {k: mat("Rim " + k, "#6a6e76", 0.4, 0.6) for k in ON_RIM}
X = Vector((1, 0, 0))
Y = Vector((0, 1, 0))
Z = Vector((0, 0, 1))


def shell(b, rows, m, t=0.004, under=None, away=(0, 0, 0.3)):
    """A sheet of `rows` with a thickness of `t` on the side of the point `away` (`under`: what that side is made of), its edges closed."""
    n, k = len(rows), len(rows[0])
    rows = [[Vector(p) for p in r] for r in rows]
    i, j = (n - 1) // 2, (k - 1) // 2
    if (rows[i + 1][j] - rows[i][j]).cross(rows[i][j + 1] - rows[i][j]).dot(rows[i][j] - Vector(away)) < 0:
        rows = rows[::-1]
    low = []
    for i in range(n):
        low.append([])
        for j in range(k):
            a = rows[min(i + 1, n - 1)][j] - rows[max(i - 1, 0)][j]
            c = rows[i][min(j + 1, k - 1)] - rows[i][max(j - 1, 0)]
            low[-1].append(rows[i][j] - a.cross(c).normalized() * t)
    under = under or m
    b.grid(rows, m)
    b.grid([list(reversed(r)) for r in low], under)
    rim = [(rows[0], low[0]), (low[-1], rows[-1]), ([r[-1] for r in rows], [r[-1] for r in low]), ([r[0] for r in low], [r[0] for r in rows])]
    for a, c in rim:
        b.grid([a, c], m)


def spline(pts, steps):
    """Points along a smooth curve through `pts` (tuples of any length), `steps` a span."""
    out = []
    for i in range(len(pts) - 1):
        a, p, q, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for k in range(steps):
            t = k / steps
            out.append(tuple(0.5 * (2 * v + (w - u) * t + (2 * u - 5 * v + 4 * w - z) * t * t + (3 * v - u - 3 * w + z) * t ** 3) for u, v, w, z in zip(a, p, q, d)))
    return out + [tuple(pts[-1])]


def loft(b, stations, m, n=20, p=3.2, steps=4, flat=0.0, cap=True):
    """A closed skin along Y: stations (y, z of its middle, half width, half height); `flat`: the underside pulled in by so much."""
    rows = []
    for y, z, w, h in spline(stations, steps):
        row = []
        for j in range(n):
            a = 2 * math.pi * j / n
            c, s = math.cos(a), math.sin(a)
            u, v = w * math.copysign(abs(c) ** (2 / p), c), h * math.copysign(abs(s) ** (2 / p), s)
            row.append(Vector((u * (1 - flat * max(0, -s)), y, z + v)))
        rows.append(row)
    vs = b.grid(rows, m, closed=True)
    if cap:
        end = m(0, 0) if callable(m) else m
        b.cap(vs[0], end, True)
        b.cap(vs[-1], end)


# ---------------------------------------------------------------- bodywork
def fender(b, sx, front):
    """The arch over a wheel: a wide lip round the outside, higher inwards, running out into the footwell."""
    ax = WB / 2 * front
    lo, hi = (math.radians(34), math.radians(158)) if front > 0 else (math.radians(137), math.radians(20))
    x0, x1 = 0.165, 0.572 if front > 0 else 0.585
    rows = []
    for i in range(19):
        t = i / 18
        a = lo + (hi - lo) * t
        end = math.sin(math.pi * min(1, max(0, t * 1.02))) ** 0.6
        rf = 0.392 + 0.012 * end
        row = []
        for j, (f, up) in enumerate(((0, 0.05), (0.18, 0.056), (0.40, 0.05), (0.60, 0.034), (0.77, 0.010), (0.89, -0.018), (0.97, -0.048), (1.0, -0.078))):
            x = x0 + (x1 - 0.05 * (1 - end) - x0) * f
            r = rf + up * (0.4 + 0.6 * end)
            row.append(Vector((sx * x, ax + math.cos(a) * r, R + math.sin(a) * r)))
        rows.append(row)
    shell(b, rows, PAINT, 0.005, D["plastic"], (sx * 0.3, ax, R))
    # A black flare along the lip: what the mud hits.
    lip = []
    for i in range(19):
        t = i / 18
        a = lo + (hi - lo) * t
        end = math.sin(math.pi * min(1, max(0, t * 1.02))) ** 0.6
        r = 0.392 + 0.012 * end - 0.072 * (0.4 + 0.6 * end)
        lip.append(Vector((sx * (x1 - 0.05 * (1 - end) + 0.006), ax + math.cos(a) * r, R + math.sin(a) * r)))
    b.sweep(lip, [(0.009, 0.02)] * len(lip), D["black"], n=6, p=3, side=X)


def body():
    b = Builder("Body")
    # ---- The bonnet between the front wheels: a wedge with a raised spine, down to the nose.
    loft(b, [(0.17, 0.80, 0.145, 0.075), (0.34, 0.785, 0.175, 0.085), (0.56, 0.755, 0.19, 0.085), (0.78, 0.705, 0.185, 0.075), (0.93, 0.655, 0.15, 0.055), (0.985, 0.63, 0.12, 0.035)], PAINT, n=24, p=3.4, flat=0.2)
    loft(b, [(0.27, 0.868, 0.05, 0.012), (0.40, 0.872, 0.07, 0.018), (0.60, 0.842, 0.075, 0.018), (0.80, 0.782, 0.06, 0.014), (0.90, 0.735, 0.03, 0.006)], D["black"], n=14, p=4)
    for i in range(5):  # slots for the air on the spine
        y = 0.46 + i * 0.055
        b.block((0, y, 0.892 - (y - 0.40) * 0.13 - 0.35 * max(0, y - 0.6) ** 1.5), (0.045, 0.008, 0.004), D["screen"], Matrix.Rotation(-0.16, 3, "X"))
    for sx in (-1, 1):
        fender(b, sx, 1)
        fender(b, sx, -1)
        # A blade over each front lamp, from the nose back along the fender: the face's sharp line.
        shell(b, [[Vector((sx * (0.095 + 0.30 * f), 0.985 - 0.17 * f - 0.17 * g * (1 - 0.6 * f), 0.683 + 0.02 * f + 0.052 * g * (1 - f) - 0.012 * g * f)) for f in (0, 0.33, 0.66, 1)] for g in (0, 0.5, 1)], PAINT, 0.007, D["plastic"])
    # ---- The tank's cover between the knees and the side panels under the seat.
    loft(b, [(0.20, 0.80, 0.135, 0.07), (0.12, 0.82, 0.135, 0.075), (0.02, 0.81, 0.13, 0.065), (-0.08, 0.785, 0.125, 0.05)][::-1], PAINT, n=20, p=3)
    b.lathe((0, 0.105, 0.888), [(0, 0.0), (0.0, 0.036), (0.012, 0.036), (0.016, 0.031), (0.016, 0.0)], D["black"], segs=18, axis=Z)
    for sx in (-1, 1):
        ys = (0.20, 0.08, -0.06, -0.20, -0.33)
        top = (0.80, 0.80, 0.775, 0.775, 0.785)
        low = (0.58, 0.55, 0.565, 0.60, 0.67)
        rows = []
        for y, zt, zl in zip(ys, top, low):
            rows.append([Vector((sx * (0.13 + 0.032 * math.sin(math.pi * min(1, g * 1.1)) + 0.012 * g), y, zt + (zl - zt) * g)) for g in (0, 0.25, 0.5, 0.75, 1)])
        shell(b, rows, PAINT, 0.005, D["plastic"], (0, -0.05, 0.7))
        shell(b, [[r[k] + X * sx * 0.004 for k in (3, 4)] for r in rows], D["black"], 0.003, None, (0, -0.05, 0.7))
    # ---- The seat: one long cushion, the back half a step higher, with a seam.
    seat = [(0.085, 0.842, 0.085, 0.03), (0.03, 0.832, 0.112, 0.042), (-0.10, 0.817, 0.14, 0.045), (-0.26, 0.817, 0.158, 0.045), (-0.385, 0.83, 0.163, 0.048), (-0.45, 0.858, 0.163, 0.05), (-0.60, 0.868, 0.158, 0.05), (-0.74, 0.866, 0.14, 0.046), (-0.79, 0.86, 0.11, 0.03)]
    loft(b, seat[::-1], D["seat"], n=22, p=2.9, steps=3, flat=-0.06)
    for sx in (-1, 1):
        b.sweep([Vector((sx * (w - 0.004), y, z + h * 0.42)) for y, z, w, h in spline(seat[1:-1], 3)], [(0.0035, 0.0035)] * (3 * 6 + 1), D["seam"], n=5)
    # ---- The tail between the back wheels and its lamps.
    loft(b, [(-0.52, 0.775, 0.17, 0.035), (-0.72, 0.785, 0.19, 0.04), (-0.90, 0.775, 0.185, 0.04), (-0.975, 0.755, 0.165, 0.03)][::-1], PAINT, n=18, p=3.6)
    b.block((0, -0.955, 0.70), (0.19, 0.022, 0.04), D["black"], Matrix.Rotation(0.18, 3, "X"), 0.012)
    for sx in (-1, 1):
        b.block((sx * 0.135, -0.982, 0.703), (0.045, 0.008, 0.022), TAIL, Matrix.Rotation(0.18, 3, "X"), 0.004)
        b.block((sx * 0.36, -0.947, 0.565), (0.06, 0.006, 0.012), TAIL, Matrix.Rotation(0.5, 3, "X"), 0.003)
    b.block((0, -0.965, 0.61), (0.075, 0.006, 0.03), D["plastic"], Matrix.Rotation(0.12, 3, "X"), 0.004)
    # The passenger's rail round the tail, and a small rack on it.
    rail = [Vector((x, y, z)) for x, y, z in ((0.168, -0.47, 0.79), (0.21, -0.52, 0.90), (0.225, -0.66, 0.955), (0.215, -0.86, 0.965), (0.15, -0.955, 0.96), (0, -0.965, 0.96))]
    rail += [Vector((-p.x, p.y, p.z)) for p in rail[-2::-1]]
    b.tube(rail, 0.0125, D["black"], n=8, steps=4)
    for y in (-0.835, -0.885):
        b.tube([Vector((-0.205, y, 0.955)), Vector((0.205, y, 0.955))], 0.008, D["black"], n=6)
    for sx in (-1, 1):
        b.tube([Vector((sx * 0.19, -0.88, 0.955)), Vector((sx * 0.17, -0.87, 0.80))], 0.01, D["black"], n=6)
    # ---- The face: a black mask with a lamp each side, clear covers, and a grille.
    loft(b, [(0.90, 0.60, 0.19, 0.075), (0.955, 0.60, 0.185, 0.075), (0.985, 0.595, 0.165, 0.06)], D["black"], n=20, p=4, steps=2)
    for i in range(4):
        b.block((0, 0.992, 0.562 + i * 0.022), (0.07 + 0.008 * i, 0.006, 0.004), D["seam"], None, 0.001)
    for sx in (-1, 1):
        turn = Matrix.Rotation(sx * -0.42, 3, "Z") @ Matrix.Rotation(-0.16, 3, "X")
        at = Vector((sx * 0.225, 0.915, 0.655))
        b.block(at - turn @ Y * 0.022, (0.098, 0.03, 0.036), D["black"], turn, 0.012)
        b.lathe(at + turn @ Vector((-sx * 0.044, 0.006, 0)), [(0, 0.0), (0.002, 0.028), (0.007, 0.031), (0.007, 0.0)], LAMP, segs=16, axis=turn @ Y)
        b.lathe(at + turn @ Vector((sx * 0.026, 0.006, 0)), [(0, 0.0), (0.002, 0.023), (0.006, 0.026), (0.006, 0.0)], LAMP, segs=16, axis=turn @ Y)
        b.block(at + turn @ Vector((-sx * 0.005, 0.012, -0.029)), (0.08, 0.004, 0.003), LAMP, turn)
        cover = [[at + turn @ Vector((x * 0.094, 0.016 + 0.008 * (1 - x * x), z * 0.033)) for x in (-1, -0.5, 0, 0.5, 1)] for z in (1, 0, -1)]
        b.grid(cover, LENS)
    # ---- The bumper: a bow of tube before the nose, and its plate.
    for z, y, w in ((0.44, 1.005, 0.20), (0.60, 1.03, 0.15)):
        b.tube([Vector((-w, 0.80, z - 0.01)), Vector((-w, y - 0.05, z)), Vector((-w + 0.05, y, z)), Vector((w - 0.05, y, z)), Vector((w, y - 0.05, z)), Vector((w, 0.80, z - 0.01))], 0.0145, D["black"], n=8, steps=3)
    for sx in (-1, 1):
        b.tube([Vector((sx * 0.10, 1.008, 0.44)), Vector((sx * 0.095, 1.032, 0.60))], 0.012, D["black"], n=8)
    shell(b, [[Vector((x, y, z)) for x in (-w, -w / 3, w / 3, w)] for y, z, w in ((0.985, 0.43, 0.12), (0.93, 0.345, 0.135), (0.80, 0.29, 0.14), (0.40, 0.278, 0.15), (-0.50, 0.278, 0.15), (-0.74, 0.33, 0.12))], D["steel"], 0.004, D["dark"], (0, 0.1, 0.6))
    # What fills the front under the bonnet: the radiator in its shroud.
    loft(b, [(0.20, 0.69, 0.115, 0.075), (0.36, 0.67, 0.14, 0.09), (0.58, 0.645, 0.15, 0.09), (0.88, 0.60, 0.15, 0.075)], D["plastic"], n=16, p=4, steps=2)
    # ---- The frame.
    for sx in (-1, 1):
        b.tube([Vector((sx * 0.135, 0.86, 0.36)), Vector((sx * 0.14, 0.72, 0.30)), Vector((sx * 0.145, 0.0, 0.295)), Vector((sx * 0.14, -0.70, 0.30)), Vector((sx * 0.13, -0.82, 0.42))], 0.016, D["frame"], n=8, steps=3)
        b.tube([Vector((sx * 0.135, 0.86, 0.36)), Vector((sx * 0.15, 0.84, 0.55)), Vector((sx * 0.13, 0.62, 0.69)), Vector((sx * 0.10, 0.30, 0.74)), Vector((sx * 0.12, -0.10, 0.73)), Vector((sx * 0.135, -0.70, 0.72)), Vector((sx * 0.13, -0.85, 0.70)), Vector((sx * 0.13, -0.82, 0.42))], 0.015, D["frame"], n=8, steps=3)
        for y, z0, z1 in ((0.45, 0.30, 0.72), (-0.42, 0.30, 0.72)):
            b.tube([Vector((sx * 0.143, y, z0)), Vector((sx * 0.12, y - 0.05, z1))], 0.013, D["frame"], n=8)
        for f in (1, -1):  # where the springs hang
            b.block((sx * 0.185, f * WB / 2, 0.672), (0.035, 0.028, 0.016), D["frame"], None, 0.006)
    for y, z in ((0.70, 0.31), (0.52, 0.31), (-0.52, 0.31), (-0.74, 0.31), (0.60, 0.69), (-0.64, 0.71)):
        b.tube([Vector((-0.135, y, z)), Vector((0.135, y, z))], 0.012, D["frame"], n=8)
    # ---- The engine: crankcase, a finned cylinder leaning forward, covers, the gearbox and the shafts to both axles.
    b.sweep([Vector((-0.115, -0.03, 0.42)), Vector((0.115, -0.03, 0.42))], [(0.15, 0.115)] * 2, RIM, n=20, p=3, side=Y)
    for sx in (-1, 1):
        b.lathe((sx * 0.115, 0.02, 0.42), [(0, 0.0), (0, 0.092), (sx * 0.018, 0.088), (sx * 0.026, 0.07), (sx * 0.026, 0.0)], D["dark"], segs=24)
        b.lathe((sx * 0.115, -0.13, 0.43), [(0, 0.0), (0, 0.062), (sx * 0.016, 0.058), (sx * 0.02, 0.0)], D["dark"], segs=20)
        for k in range(6):
            a = k * math.pi / 3
            b.lathe((sx * 0.135, 0.02 + math.cos(a) * 0.078, 0.42 + math.sin(a) * 0.078), [(0, 0.0), (0, 0.006), (sx * 0.006, 0.005), (sx * 0.006, 0.0)], D["steel"], segs=6)
    lean = Matrix.Rotation(-0.3, 3, "X")
    for k in range(8):
        b.block(Vector((0, 0.05, 0.52)) + lean @ Vector((0, 0, k * 0.0175)), (0.082, 0.078, 0.0045), RIM, lean, 0.002)
    b.block(Vector((0, 0.05, 0.52)) + lean @ Vector((0, 0, 0.06)), (0.066, 0.062, 0.07), D["dark"], lean, 0.01)
    b.block(Vector((0, 0.05, 0.52)) + lean @ Vector((0, 0, 0.155)), (0.075, 0.07, 0.022), D["dark"], lean, 0.012)
    for y0, y1 in ((0.16, 0.56), (-0.20, -0.56)):
        b.tube([Vector((0.03, y0, 0.36)), Vector((0.0, y1, 0.36))], 0.017, D["steel"], n=10)
    for f in (1, -1):  # the axles' own gears
        b.sweep([Vector((0, f * 0.54, 0.36)), Vector((0, f * 0.60, 0.355)), Vector((0, f * 0.70, 0.355)), Vector((0, f * 0.74, 0.355))], [(0.045, 0.045), (0.085, 0.072), (0.085, 0.072), (0.04, 0.04)], D["dark"], n=14)
    # ---- The exhaust: out of the cylinder, along the right, up to a fat silencer under the tail.
    b.tube([Vector((0.03, 0.17, 0.60)), Vector((0.09, 0.225, 0.56)), Vector((0.165, 0.18, 0.47)), Vector((0.172, 0.0, 0.45)), Vector((0.17, -0.25, 0.50)), Vector((0.165, -0.44, 0.565)), Vector((0.165, -0.55, 0.60))], 0.019, D["copper"], n=10, steps=4)
    b.lathe((0.165, -0.53, 0.598), [(0, 0.0), (0, 0.022), (-0.05, 0.052), (-0.07, 0.056), (-0.36, 0.056), (-0.385, 0.05), (-0.40, 0.034), (-0.44, 0.03), (-0.44, 0.024), (-0.40, 0.0)], [D["dark"], D["dark"], D["dark"], RIM, D["dark"], D["dark"], D["dark"], D["dark"], D["screen"]], segs=22, axis=Vector((0, 0.996, -0.087)).normalized())
    # ---- The footwells, their ribs and pegs.
    for sx in (-1, 1):
        prof = [(0.335, 0.52), (0.29, 0.435), (0.235, 0.36), (0.17, 0.333), (0.0, 0.328), (-0.17, 0.333), (-0.235, 0.36), (-0.285, 0.43), (-0.33, 0.51)]
        rows = [[Vector((sx * x, y, z + 0.012 * (x > 0.5))) for x in (0.175, 0.30, 0.42, 0.515)] for y, z in prof]
        shell(b, rows, D["plastic"], 0.006, None, (sx * 0.35, 0, 0))
        for i in range(7):
            b.block((sx * 0.35, -0.15 + i * 0.05, 0.338), (0.135, 0.006, 0.005), D["foot"])
        b.block((sx * 0.35, 0.05, 0.352), (0.115, 0.032, 0.012), D["steel"], None, 0.004)
        for i in range(9):
            for y in (0.028, 0.072):
                b.block((sx * (0.25 + i * 0.025), y, 0.367), (0.005, 0.006, 0.006), D["steel"])
        b.block((sx * 0.35, -0.30, 0.50), (0.08, 0.03, 0.01), D["steel"], Matrix.Rotation(-0.9, 3, "X"), 0.003)  # and the passenger's
        b.tube([Vector((sx * 0.145, 0.10, 0.30)), Vector((sx * 0.50, 0.10, 0.325))], 0.012, D["frame"], n=8)
        b.tube([Vector((sx * 0.145, -0.12, 0.30)), Vector((sx * 0.50, -0.12, 0.325))], 0.012, D["frame"], n=8)
        b.tube([Vector((sx * 0.50, 0.17, 0.335)), Vector((sx * 0.50, -0.17, 0.335))], 0.014, D["frame"], n=8)
    return b.done()


def steer():
    """The bars on their column; built where they stand, the origin at the column's foot, turned so the game's +Y is the column."""
    b = Builder("Steer")
    up = Vector((0, -math.sin(RAKE), math.cos(RAKE)))
    top = COLUMN + up * 0.215
    b.tube([COLUMN - up * 0.05, top], 0.018, D["dark"], n=12)
    b.block(top + up * 0.012, (0.045, 0.024, 0.02), D["dark"], Matrix.Rotation(RAKE, 3, "X"), 0.006)
    half = [Vector((0.0, top.y + 0.004, top.z + 0.016)), Vector((0.09, top.y + 0.004, top.z + 0.018)), Vector((0.16, top.y - 0.006, top.z + 0.082)), Vector((0.235, GRIP.y + 0.035, GRIP.z + 0.006)), Vector((0.405, GRIP.y - 0.022, GRIP.z - 0.006))]
    bar = [Vector((-p.x, p.y, p.z)) for p in half[:0:-1]] + half
    b.tube(bar, 0.0115, D["black"], n=10, steps=4)
    b.tube([Vector((-0.12, top.y, top.z + 0.055)), Vector((0.12, top.y, top.z + 0.055))], 0.013, D["seam"], n=8)
    # The clock pod before the bars.
    turn = Matrix.Rotation(0.75, 3, "X")
    at = top + Vector((0, 0.075, 0.035))
    b.block(at, (0.07, 0.045, 0.018), D["black"], turn, 0.012)
    b.block(at + turn @ Vector((0, 0, 0.0185)), (0.052, 0.03, 0.002), D["screen"], turn, 0.002)
    for sx in (-1, 1):
        d = Vector((sx * 0.17, -0.057, -0.012)).normalized()
        g = Vector((sx * GRIP.x, GRIP.y, GRIP.z))
        b.lathe(g - d * 0.062, [(0, 0.0), (0, 0.022), (0.006, 0.022), (0.008, 0.0165), (0.02, 0.0175), (0.10, 0.0175), (0.118, 0.0165), (0.12, 0.021), (0.127, 0.02), (0.128, 0.0)], D["rubber"], segs=14, axis=d)
        # The lever and its clamp.
        b.block(g - d * 0.085 + Vector((0, 0.012, 0.004)), (0.017, 0.022, 0.016), D["dark"], None, 0.005)
        b.tube([g - d * 0.085 + Y * 0.03, g - d * 0.04 + Y * 0.058 - Z * 0.006, g + d * 0.07 + Y * 0.052 - Z * 0.012], [0.007, 0.0055, 0.006], D["steel"], n=6, steps=3)
        # The hand guard, in the quad's colour right through (from the saddle you look into it), its corners round, a black
        # bead rolled round its edge and a rib of alloy along its inside.
        rows = []
        for f in (0, 0.03, 0.09, 0.2, 0.34, 0.48, 0.62, 0.76, 0.88, 0.95, 0.985, 1.0):
            c = g + d * (-0.075 + 0.175 * f) + Y * (0.088 - 0.045 * max(0, f - 0.55) ** 1.4 * 2.2)
            h = (0.03 + 0.02 * math.sin(math.pi * min(1, f + 0.15))) * max(0.45, (1 - abs(2 * f - 1) ** 7) ** 0.5)
            rows.append([c + Vector((0, -0.012 * abs(k) ** 2, k * h + 0.004)) for k in (1.05, 0.75, 0.4, 0, -0.4, -0.75, -1)])
        shell(b, rows, PAINT, 0.004, None, g)
        inn = Vector((0, -0.002, 0))
        edge = [r[0] for r in rows] + rows[-1][1:-1] + [r[-1] for r in rows[::-1]] + rows[0][-2:0:-1]
        b.tube([p + inn for p in edge + edge[:2]], 0.0042, D["plastic"], n=6)
        b.tube([r[3] - Y * 0.009 for r in rows[1:-1]], 0.0055, D["steel"], n=6)
        b.tube([g - d * 0.09 + Y * 0.01, g - d * 0.075 + Y * 0.08], 0.006, D["black"], n=6)
        b.tube([g + d * 0.072, g + d * 0.092 + Y * 0.03], 0.006, D["black"], n=6)
        # Cables, down behind the clocks.
        b.tube([g - d * 0.10 + Y * 0.03, Vector((sx * 0.13, top.y + 0.09, top.z + 0.05)), Vector((sx * 0.05, top.y + 0.11, top.z - 0.03)), Vector((sx * 0.03, COLUMN.y + 0.03, COLUMN.z + 0.03))], 0.0042, D["rubber"], n=5, steps=3)
    return b.done(COLUMN, (RAKE, 0, 0))


def arm():
    """The front right corner's wishbones, half shaft, tie rod and hub, their middle at y = 0."""
    b = Builder("Arm")
    for z, zo, r, spread, inner in ((0.292, 0.262, 0.0125, 0.13, ARM_IN), (0.425, 0.405, 0.0105, 0.095, ARM_IN + 0.02)):
        for sy in (-1, 1):
            b.tube([Vector((inner, sy * spread, z)), Vector((0.27, sy * spread * 0.55, z - 0.008)), Vector((0.375, sy * 0.012, zo))], r, D["steel"], n=8, steps=3)
            b.lathe((inner, sy * (spread - 0.018), z), [(0, 0.0), (0, 0.019), (0.036, 0.019), (0.036, 0.0)], D["rubber"], segs=10, axis=Y)
        b.lathe((0.378, 0, zo - 0.018), [(0, 0.0), (0, 0.016), (0.036, 0.016), (0.036, 0.0)], D["dark"], segs=10, axis=Z)
    b.tube([Vector((0.225, -0.075, 0.287)), Vector((0.225, 0.075, 0.287))], 0.01, D["steel"], n=6)
    b.block((SHOCK_B.x, 0, SHOCK_B.z - 0.022), (0.016, 0.026, 0.018), D["steel"], None, 0.004)
    b.sweep([Vector((0.385, 0, 0.25)), Vector((0.39, 0, 0.33)), Vector((0.383, 0, 0.42))], [(0.018, 0.03), (0.024, 0.04), (0.014, 0.022)], D["dark"], n=10, p=3)
    b.lathe((0.07, 0, 0.352), [(0, 0.0), (0, 0.045), (0.02, 0.043), (0.035, 0.034), (0.05, 0.036), (0.062, 0.026), (0.075, 0.028), (0.085, 0.014), (0.235, 0.012), (0.245, 0.024), (0.258, 0.022), (0.27, 0.032), (0.285, 0.03), (0.30, 0.036), (0.33, 0.036), (0.33, 0.0)], [D["rubber"]] * 7 + [D["steel"]] + [D["rubber"]] * 7, segs=12, axis=Vector((0.99, 0, -0.14)).normalized())
    b.tube([Vector((0.06, 0.105, 0.40)), Vector((0.37, 0.085, 0.345))], 0.0075, D["steel"], n=6)
    return b.done()


def shock():
    b = Builder("Shock")
    down = -Z
    s = SHOCK
    b.lathe((0, 0, 0), [(-0.016, 0.0), (-0.016, 0.017), (0.02, 0.017), (0.028, 0.03), (0.036, 0.03), (0.036, 0.0)], D["dark"], segs=14, axis=down)
    b.lathe((0, 0, 0), [(0.03, 0.0), (0.03, 0.021), (s * 0.55, 0.021), (s * 0.55, 0.0)], D["dark"], segs=14, axis=down)
    b.lathe((0, 0, 0), [(s * 0.55, 0.0), (s * 0.55, 0.009), (s - 0.03, 0.009), (s - 0.03, 0.03), (s - 0.022, 0.03), (s - 0.014, 0.016), (s + 0.016, 0.016), (s + 0.016, 0.0)], D["steel"], segs=14, axis=down)
    coils, n = 7.5, 68
    pts = []
    for i in range(n + 1):
        a = 2 * math.pi * coils * i / n
        pts.append(Vector((math.cos(a) * 0.0335, math.sin(a) * 0.0335, -(0.038 + (s - 0.07) * i / n))))
    b.tube(pts, 0.0058, D["spring"], n=4)
    b.sweep([Vector((0.036, 0.012, -0.03)), Vector((0.036, 0.012, -0.135))], [(0.015, 0.015)] * 2, D["steel"], n=10, side=Y)
    # Built hanging down (Blender's -Z); the game takes it along its own -Z.
    return b.done((0, 0, 0), (-math.pi / 2, 0, 0))


def wheel(name, w):
    b = Builder(name)
    h = w / 2
    rim = 0.158
    # The tyre: soft shoulders, a flat crown; the lugs stand on it.
    c = R - 0.017
    prof = [(-h * 0.78, rim - 0.006), (-h * 0.90, rim + 0.012), (-h * 1.0, rim + 0.055), (-h * 0.99, rim + 0.09), (-h * 0.90, c - 0.022), (-h * 0.72, c - 0.005), (-h * 0.36, c), (h * 0.36, c), (h * 0.72, c - 0.005), (h * 0.90, c - 0.022), (h * 0.99, rim + 0.09), (h * 1.0, rim + 0.055), (h * 0.90, rim + 0.012), (h * 0.78, rim - 0.006)]
    b.lathe((0, 0, 0), prof, TYRE, segs=40)
    for i in range(36):
        for sx in (-1, 1):
            a = 2 * math.pi * (i + (0.5 if sx > 0 else 0)) / 36
            out = Vector((0, math.cos(a), math.sin(a)))
            on = Vector((0, -math.sin(a), math.cos(a)))
            wide = i % 2
            x0, x1 = (0.03, 0.62) if wide else (0.30, 1.0)
            at = []
            for f, lift in ((x0, 0.0), (x1, 0.0)):
                r = c + 0.017 - 0.016 * max(0, f - 0.72) / 0.28
                at.append(Vector((sx * h * f, 0, 0)) + out * r + on * (0.030 * f * (1 if i % 4 < 2 else 0.7)))
            half = on * 0.0115
            deep = out * 0.024
            p, q = at
            if sx < 0:
                p, q = q, p
            rows = [[p - half * 1.25 - deep, q - half * 1.25 - deep], [p - half, q - half], [p + half, q + half], [p + half * 1.25 - deep, q + half * 1.25 - deep]]
            b.grid(rows, TYRE)
            b.face([rows[k][0] for k in range(4)], TYRE)
            b.face([rows[k][1] for k in (3, 2, 1, 0)], TYRE)
            if not wide:  # the shoulder lug runs down the side
                e = q if sx > 0 else p
                side = [[e - half * 1.1, e + half * 1.1], [e - half * 1.1 - out * 0.036 + X * sx * 0.006, e + half * 1.1 - out * 0.036 + X * sx * 0.006]]
                b.grid(side if sx > 0 else side[::-1], TYRE)
    # The rim: a dish with a rolled lip, eight spokes pressed in it, the hub and its nuts.
    face = h * 0.42
    b.lathe((0, 0, 0), [(-h * 0.80, rim + 0.002), (-h * 0.82, rim - 0.008), (-h * 0.70, rim - 0.018), (-h * 0.2, rim - 0.024), (h * 0.55, rim - 0.022), (h * 0.74, rim - 0.012), (h * 0.84, rim - 0.006), (h * 0.84, rim + 0.004)], RIM, segs=40)
    b.lathe((0, 0, 0), [(face - 0.03, rim - 0.022), (face - 0.024, 0.118), (face - 0.018, 0.070), (face - 0.012, 0.0)], W["dark"], segs=32)
    for i in range(8):
        a = 2 * math.pi * i / 8
        out = Vector((0, math.cos(a), math.sin(a)))
        on = Vector((0, -math.sin(a), math.cos(a)))
        rows = []
        for r, hw, x in ((0.045, 0.017, face), (0.085, 0.013, face + 0.006), (0.115, 0.015, face + 0.002), (rim - 0.017, 0.026, face - 0.010)):
            rows.append([out * r + on * hw + X * (x - 0.02), out * r + on * hw * 0.8 + X * x, out * r - on * hw * 0.8 + X * x, out * r - on * hw + X * (x - 0.02)])
        b.grid(rows, RIM)
    b.lathe((0, 0, 0), [(face - 0.012, 0.062), (face + 0.002, 0.058), (face + 0.004, 0.034), (face + 0.024, 0.031), (face + 0.028, 0.026), (face + 0.028, 0.0)], [RIM, RIM, W["dark"], W["dark"], W["dark"]], segs=24)
    for i in range(4):
        a = 2 * math.pi * (i + 0.5) / 4
        b.lathe(Vector((face + 0.001, math.cos(a) * 0.046, math.sin(a) * 0.046)), [(0, 0.0), (0, 0.0085), (0.010, 0.0085), (0.013, 0.005), (0.013, 0.0)], W["nut"], segs=6)
    # The brake disc behind it.
    b.lathe((0, 0, 0), [(-h * 0.35, 0.0), (-h * 0.35, 0.085), (-h * 0.35 + 0.005, 0.085), (-h * 0.35 + 0.005, 0.0)], W["disc"], segs=28)
    b.tube([Vector((sx, 0, 0)) for sx in (-h * 0.6, face)], 0.03, W["dark"], n=12)
    b.tube([Vector((h * 0.6, 0.0, rim - 0.012)), Vector((h * 0.6 + 0.022, 0.0, rim - 0.024))], 0.004, W["dark"], n=5)
    return b.done()


# ---------------------------------------------------------------- put together
def tinted(o):
    """Every Drab part under the one name, its colour times its shade on the corners."""
    me = o.data
    col = me.color_attributes.active_color
    names = [m.name for m in me.materials]
    # Two colours meet at some corners: a colour per loop.
    shade = [col.data[l.vertex_index].color[0] for l in me.loops]
    tint = {n: srgb(TINTS[n[5:]]) if n.startswith("Drab ") else (ON_RIM[n[4:]],) * 3 if n.startswith("Rim ") else (1, 1, 1) for n in names}
    me.color_attributes.remove(col)
    new = me.color_attributes.new("Shade", "BYTE_COLOR", "CORNER")
    for p in me.polygons:
        t = tint[names[p.material_index]]
        for i in p.loop_indices:
            new.data[i].color = (*(shade[i] * v for v in t), 1)
    me.color_attributes.active_color = new
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    new_names = [n.split(" ")[0] for n in names]
    order = list(dict.fromkeys(new_names))
    ids = [order.index(new_names[p.material_index]) for p in me.polygons]
    drab = bpy.data.materials.get("Drab") or white()
    me.materials.clear()
    for n in order:
        me.materials.append(drab if n == "Drab" else bpy.data.materials[n])
    me.polygons.foreach_set("material_index", ids)
    me.update()


def white():
    m = mat("Drab", "#ffffff", 0.8)
    nodes = m.node_tree
    c = nodes.nodes.new("ShaderNodeVertexColor")
    c.layer_name = "Shade"
    nodes.links.new(c.outputs["Color"], nodes.nodes["Principled BSDF"].inputs["Base Color"])
    return m


def placed(o, name, at, rot=(0, 0, 0), scale=(1, 1, 1)):
    q = bpy.data.objects.new(name, o.data)
    bpy.context.scene.collection.objects.link(q)
    q.location, q.rotation_euler, q.scale = at, rot, scale
    return q


bod, bars, link, spring = body(), steer(), arm(), shock()
tyres = {1: wheel("wheel front", WIDE[1]), -1: wheel("wheel rear", WIDE[-1])}
bpy.context.view_layer.update()
stand = []
for f in (1, -1):
    for s in (-1, 1):
        stand.append(placed(tyres[f], f"stand {f}{s}", (s * TRACK[f], f * WB / 2, R), (0, 0, math.pi if s < 0 else 0)))
bpy.context.view_layer.update()
cp.bake_ao([bod], blockers=stand, reach=0.5, rays=56, skip=("Lens",), blur=1, lo=0.35)
cp.bake_ao([bars], ground=False, reach=0.15, rays=32, blur=1, lo=0.45)
cp.bake_ao([link], blockers=[bod], reach=0.3, rays=32, blur=1, lo=0.45)
cp.bake_ao([spring], ground=False, reach=0.06, rays=24, blur=0, lo=0.5)
for t in tyres.values():
    cp.bake_ao([t], ground=False, reach=0.10, rays=40, blur=0, lo=0.4)
for o in (bod, bars, link, spring, *tyres.values()):
    tinted(o)
for o in stand:
    bpy.data.objects.remove(o)

wheels = []
for n, s, f in (("Wheel_FL", -1, 1), ("Wheel_FR", 1, 1), ("Wheel_RL", -1, -1), ("Wheel_RR", 1, -1)):
    wheels.append(placed(tyres[f], n, (s * TRACK[f], f * WB / 2, R), (0, 0, math.pi if s < 0 else 0)))
bpy.context.view_layer.update()

# The simple copy: everything in one, its corners thinned out.
copies = []
for o in (bod, bars, *wheels):
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    copies.append(c)
bpy.context.view_layer.update()
bpy.ops.object.select_all(action="DESELECT")
for c in copies:
    c.select_set(True)
bpy.context.view_layer.objects.active = copies[0]
bpy.ops.object.join()
far = bpy.context.view_layer.objects.active
far.name = far.data.name = "Far"
thin = far.modifiers.new("thin", "DECIMATE")
thin.ratio = 0.085
cp.apply_mod(far, thin)

parts = [bod, bars, link, spring, *wheels, far]
for o in (bod, bars, link, spring, tyres[1], tyres[-1], far):
    per = {}
    for p in o.data.polygons:
        n = o.data.materials[p.material_index].name
        per[n] = per.get(n, 0) + len(p.vertices) - 2
    print(f"quad: {o.name} {cp.triangles([o])} triangles ({', '.join(f'{k} {v}' for k, v in per.items())})")

if OUT != "-":
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_texcoords=False, export_cameras=False,
                              export_lights=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_meshopt_compression_enable=True)
    print(f"quad: {os.path.getsize(OUT)} bytes")

# ---------------------------------------------------------------- preview
if PREVIEW:
    far.hide_render = True
    for o in (link, spring, *tyres.values()):
        o.hide_render = True
    for f in (1, -1):
        for s in (-1, 1):
            placed(link, "arm", (0, f * WB / 2, 0), (0, 0, 0), (s, f, 1))
            a, c = (Vector((s * v.x, f * WB / 2, v.z)) for v in (SHOCK_A, SHOCK_B))
            q = placed(spring, "spring", a)
            q.rotation_mode = "QUATERNION"
            q.rotation_quaternion = (c - a).to_track_quat("Y", "Z")
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1200, 800
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.66, 0.75, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
    scene.world = world
    PAINT.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb("#c5301c"), 1)
    LENS.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.2
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat("Ground", "#77705f", 0.9))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 5))
    sun = bpy.context.active_object
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(42), math.radians(10), math.radians(-35))
    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    scene.camera = cam
    os.makedirs(PREVIEW, exist_ok=True)
    for label, at, target, lens in (("side", (4.4, 0.0, 0.85), (0, 0, 0.55), 52), ("three", (2.3, 2.9, 1.45), (0, 0.05, 0.52), 50), ("rear", (-2.2, -2.9, 1.5), (0, -0.05, 0.55), 50),
                                    ("front", (0.0, 4.2, 0.95), (0, 0, 0.58), 55), ("top", (0.9, -0.9, 2.6), (0, 0.05, 0.6), 40), ("mid", (1.5, 0.35, 0.62), (0.1, 0.0, 0.5), 38)):
        cam.location = at
        cam.data.lens = lens
        cam.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW, f"quad_{label}.png")
        bpy.ops.render.render(write_still=True)
