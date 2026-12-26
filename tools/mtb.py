"""Build the mountain bike of the track in the woods (web/src/world/bike.ts, kind 'mtb') in Blender, from a trail bike's
published sizes.

Run (Blender 5, no window):
  blender -b -P tools/mtb.py -- <out.glb> [preview_dir] [--light]

  e.g. blender -b -P tools/mtb.py -- web/public/models/mtb.glb
       blender -b -P tools/mtb.py -- web/public/models/mtb_light.glb --light   (Low and phones: fewer corners, no knobs)

A full-suspension trail bike, no brand, no logos. Sizes usual for a medium one with 29 inch wheels: 1.20 m between the
axles, 435 mm chainstays, the bottom bracket 0.34 m up, a 65.5 degree head tube and a 76 degree seat tube, 455 mm reach,
615 mm stack, a fork of 140 mm travel on 35 mm tubes, 130 mm at the back, 2.4 inch knobbly tyres, 780 mm bars, a 45 mm
stem, 170 mm cranks, 180 mm brake discs, a dropper post of 150 mm.

The parts that move are objects of their own, each with its origin where it turns or slides, so the game draws every bike
in the village with one draw a part (instanced):
- FramePaint, Frame: the front triangle (painted per bike), and what stays with it;
- SwingPaint, Swing: the rear triangle (painted), one stiff piece round the main pivot, with the brake and the derailleur;
- Shock: between the swing's yoke and the frame, its origin at the frame's end, its local +Y towards the yoke, 1 m of it
  per metre (the game turns it and squeezes it);
- Post: the dropper's inner post with the saddle, sliding down along the seat tube;
- Steer: what turns with the bars and stays up: crown, fork tubes, stem, bars, grips, levers;
- Lower: the fork's lower legs with their arch and the brake, sliding up along the steering axis;
- WheelF, WheelR, Crank, PedalL, PedalR: as the city bike's (tools/bike.py).
Empties: Saddle (its top, the post out), GripL, GripR, Pivot (the main pivot), ShockA (the frame's end), ShockB (the yoke's).

The origin is on the ground midway between the tyres' contact points, the front Blender's +Y. Materials whose name starts
with Matt are drawn without a shine (rubber, plastic), the others with it.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
LIGHT = "--light" in argv
argv = [a for a in argv if a != "--light"]
OUT = argv[0]
PREVIEW = argv[1] if len(argv) > 1 else ""

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# ---------------------------------------------------------------- sizes (m)
R = 0.372
WB = 1.20
RA = Vector((0, -WB / 2, R))
FA = Vector((0, WB / 2, R))
BB = Vector((0, -0.166, 0.34))
SEAT = math.radians(76)
HEAD = math.radians(65.5)
CRANK = 0.17
OFFSET = 0.044
U_SEAT = Vector((0, -math.cos(SEAT), math.sin(SEAT)))
U_HEAD = Vector((0, -math.cos(HEAD), math.sin(HEAD)))
N_HEAD = Vector((0, math.sin(HEAD), math.cos(HEAD)))
AXIS0 = FA - N_HEAD * OFFSET
HT_TOP = AXIS0 + U_HEAD * ((0.955 - AXIS0.z) / U_HEAD.z)
HT_BOT = HT_TOP - U_HEAD * 0.112
PIVOT = BB + Vector((0, 0.014, 0.078))
SHOCK_B = Vector((0, -0.150, 0.572))
SHOCK_A = Vector((0, 0.052, 0.628))
ST_TOP = BB + U_SEAT * 0.43
SADDLE = BB + U_SEAT * 0.70 + Vector((0, -0.005, 0.055))
STEM = HT_TOP + U_HEAD * 0.03
CLAMP = STEM + N_HEAD * 0.045 + U_HEAD * 0.004
GRIP_X = 0.332
GRIP = Vector((GRIP_X, CLAMP.y - 0.052, CLAMP.z + 0.044))


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


_mats = {}


def mat(name, hexcol, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*srgb(hexcol), 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    _mats[name] = m
    return m


PAINT = mat("Paint", "#ffffff", 0.3, 0.2)
SHADE = mat("PaintDark", "#5a5a5a", 0.35, 0.2)   # the same paint, darker: a second tone
BLACK = mat("Black", "#17181a", 0.35, 0.3)       # anodised
METAL = mat("Metal", "#b4b7bb", 0.3, 0.9)
GOLD = mat("Tube", "#8a6f3e", 0.2, 0.7)          # the fork's bronze-coated tubes
STEEL = mat("Steel", "#8b8e92", 0.35, 0.9)
TYRE = mat("MattTyre", "#231e19", 0.95)
BOTTLE = mat("Bottle", "#7d8488", 0.4)
WALL = mat("MattWall", "#5d4a35", 0.9)           # tan side walls
RUBBER = mat("MattRubber", "#1d1d1f", 0.9)
PLASTIC = mat("MattPlastic", "#232427", 0.7)


class Builder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m):
        f = self.bm.faces.new([self.bm.verts.new(tuple(p)) for p in pts])
        f.material_index = self.mi(m)
        return f

    def grid(self, rows, m, closed=False):
        n = len(rows[0])
        vs = [[self.bm.verts.new(tuple(p)) for p in r] for r in rows]
        for i in range(len(rows) - 1):
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                f = self.bm.faces.new([vs[i][j], vs[i][k], vs[i + 1][k], vs[i + 1][j]])
                f.material_index = self.mi(m(i, j) if callable(m) else m)
        return vs

    def cap(self, row, m, flip=False):
        f = self.bm.faces.new(list(reversed(row)) if flip else row)
        f.material_index = self.mi(m)

    def sweep(self, pts, sizes, m, n=12, p=2.0, cap=True, side=Vector((1, 0, 0)), steps=0):
        """A tube along a smooth curve through pts; sizes: (half width across `side`, half height) at each; p: 2 round, more: squarer."""
        pts = [Vector(q) for q in pts]
        if LIGHT:
            n, steps = max(3 if n < 6 else 5, n // 2), (steps + 1) // 3
        if steps:
            fine, sz = [], []
            for i in range(len(pts) - 1):
                a, b, c, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
                for k in range(steps):
                    t = k / steps
                    fine.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
                    s = t * t * (3 - 2 * t)
                    sz.append(tuple(u + (v - u) * s for u, v in zip(sizes[i], sizes[i + 1])))
            fine.append(pts[-1])
            sz.append(sizes[-1])
            pts, sizes = fine, sz
        rows = []
        for i, q in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            s = (side - d * side.dot(d)).normalized()
            up = s.cross(d).normalized()
            w, h = sizes[i]
            row = []
            for j in range(n):
                a = 2 * math.pi * j / n
                ca, sa = math.cos(a), math.sin(a)
                row.append(q + s * (w * math.copysign(abs(ca) ** (2 / p), ca)) - up * (h * math.copysign(abs(sa) ** (2 / p), sa)))
            rows.append(row)
        vs = self.grid(rows, m, closed=True)
        if cap:
            end = m(0, 0) if callable(m) else m
            self.cap(vs[0], end, True)
            self.cap(vs[-1], end)
        return vs

    def tube(self, pts, r, m, n=8, cap=True, steps=0):
        rs = r if isinstance(r, (list, tuple)) else [r] * len(pts)
        d = Vector(pts[-1]) - Vector(pts[0])
        side = Vector((1, 0, 0)) if abs(d.normalized().x) < 0.8 else Vector((0, 0, 1))
        return self.sweep(pts, [(q, q) for q in rs], m, n=n, cap=cap, side=side, steps=steps)

    def lathe(self, centre, prof, m, segs=24, axis=Vector((1, 0, 0)), closed=False):
        """prof: (along the axis, radius) turned round it; m per step when a list."""
        c = Vector(centre)
        if LIGHT:
            segs = max(5, segs // 2)
        u = Vector((0, 1, 0)) if abs(axis.y) < 0.8 else Vector((1, 0, 0))
        u = (u - axis * u.dot(axis)).normalized()
        v = axis.cross(u)
        rows = [[c + axis * x + (u * math.cos(2 * math.pi * j / segs) + v * math.sin(2 * math.pi * j / segs)) * max(r, 1e-5) for j in range(segs)] for x, r in prof]
        if closed:
            rows.append(rows[0])
        return self.grid(rows, (lambda i, j: m[i]) if isinstance(m, list) else m, closed=True)

    def block(self, at, half, m, turn=None, bevel=0.0):
        """A box with its middle at `at`, half sizes, turned by a matrix, its edges bevelled."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2)
        bmesh.ops.scale(bm, vec=half, verts=bm.verts)
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES")
        t = turn or Matrix.Identity(3)
        at = Vector(at)
        for f in bm.faces:
            self.face([at + t @ v.co for v in f.verts], m)
        bm.free()

    def done(self, origin=(0, 0, 0), rot=(0, 0, 0), smooth=38):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        bmesh.ops.dissolve_degenerate(self.bm, edges=list(self.bm.edges), dist=1e-6)
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        world = Matrix.Translation(Vector(origin)) @ Euler(rot).to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=world.inverted(), verts=self.bm.verts)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        obj = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = origin
        obj.rotation_euler = rot
        me.set_sharp_from_angle(angle=math.radians(smooth))
        return obj


def empty(name, at):
    e = bpy.data.objects.new(name, None)
    e.location = at
    bpy.context.scene.collection.objects.link(e)
    return e


def turned(d, up=Vector((0, 0, 1))):
    """A turn whose local Y is d and whose Z is as near `up` as it can."""
    y = Vector(d).normalized()
    x = y.cross(up).normalized()
    return Matrix((x, y, x.cross(y))).transposed()


# ---------------------------------------------------------------- the front triangle
def frame_paint():
    b = Builder("FramePaint")
    down = BB + Vector((0, 0.03, 0.02))
    # Down tube: deep and squarish, bent up a little before the head tube.
    b.sweep([down, BB.lerp(HT_BOT, 0.42) + Vector((0, 0.03, -0.022)), HT_BOT + Vector((0, -0.075, -0.045)), HT_BOT + U_HEAD * 0.028 + Vector((0, -0.006, 0))],
            [(0.036, 0.03), (0.029, 0.033), (0.027, 0.034), (0.02, 0.03)], PAINT, n=14, p=2.7, steps=6)
    # Top tube: low, from the head tube down to the seat tube.
    b.sweep([HT_TOP - U_HEAD * 0.03 + Vector((0, -0.004, 0)), HT_TOP + Vector((0, -0.13, -0.068)), ST_TOP + Vector((0, 0.10, -0.012)), ST_TOP - U_SEAT * 0.035],
            [(0.019, 0.026), (0.023, 0.02), (0.021, 0.017), (0.018, 0.019)], PAINT, n=14, p=2.6, steps=6)
    # Seat tube, kinked forwards over the bottom bracket; a strut to the top tube.
    b.sweep([BB + Vector((0, 0.004, 0.015)), BB + U_SEAT * 0.12 + Vector((0, 0.01, 0)), BB + U_SEAT * 0.24, ST_TOP],
            [(0.034, 0.024), (0.022, 0.021), (0.0185, 0.0185), (0.0185, 0.0185)], PAINT, n=14, p=2.2, steps=4)
    b.sweep([ST_TOP - U_SEAT * 0.008, ST_TOP + Vector((0, 0.05, -0.022)), ST_TOP + Vector((0, 0.10, -0.022))], [(0.012, 0.012), (0.011, 0.01), (0.011, 0.01)], PAINT, n=8, steps=3)
    # Head tube, wider at its foot, and the gusset between the tubes.
    b.lathe(HT_BOT, [(-0.002, 0.0), (-0.002, 0.029), (0.012, 0.0295), (0.03, 0.0255), (0.085, 0.0235), (0.1, 0.0255), (0.114, 0.0255), (0.114, 0.0)], PAINT, segs=20, axis=U_HEAD)
    b.sweep([HT_BOT + Vector((0, -0.095, -0.03)), HT_BOT + Vector((0, -0.075, 0.03)), HT_TOP + Vector((0, -0.11, -0.055))], [(0.012, 0.01), (0.008, 0.012), (0.012, 0.01)], PAINT, n=8, steps=3)
    # The bottom bracket's shell with the main pivot's ears.
    b.lathe(BB, [(-0.038, 0.0), (-0.038, 0.0235), (0.038, 0.0235), (0.038, 0.0)], PAINT, segs=20)
    b.sweep([BB + Vector((0, 0, 0.012)), PIVOT], [(0.034, 0.028), (0.034, 0.02)], PAINT, n=12, p=3)
    # The shock's mount on the down tube.
    foot = BB.lerp(HT_BOT, 0.46) + Vector((0, 0.018, 0.0))
    for sx in (-1, 1):
        b.sweep([foot + Vector((sx * 0.016, -0.03, 0)), SHOCK_A + Vector((sx * 0.018, 0, 0))], [(0.0045, 0.03), (0.0045, 0.013)], PAINT, n=8, p=3)
    return b.done()


def frame_rest():
    b = Builder("Frame")
    # Headset cups and spacers.
    for at, r in ((HT_BOT - U_HEAD * 0.006, 0.0285), (HT_TOP + U_HEAD * 0.006, 0.0255)):
        b.lathe(at, [(-0.006, 0.0), (-0.006, r - 0.002), (0, r), (0.006, r - 0.002), (0.006, 0.0)], BLACK, segs=20, axis=U_HEAD)
    # The seat clamp and the dropper's collar.
    b.lathe(ST_TOP, [(-0.012, 0.0), (-0.012, 0.022), (0.004, 0.022), (0.004, 0.0)], BLACK, segs=18, axis=U_SEAT)
    b.lathe(ST_TOP + U_SEAT * 0.004, [(0, 0.0), (0, 0.0155), (0.035, 0.0155), (0.037, 0.019), (0.052, 0.019), (0.052, 0.0)], BLACK, segs=16, axis=U_SEAT)
    # Bolts of the main pivot and the shock.
    for at in (PIVOT, SHOCK_A):
        w = 0.037 if at is PIVOT else 0.025
        b.lathe(at, [(-w - 0.004, 0.0), (-w - 0.004, 0.009), (-w, 0.012), (w, 0.012), (w + 0.004, 0.009), (w + 0.004, 0.0)], STEEL, segs=14)
    # A guard under the bottom bracket and along the down tube.
    b.sweep([BB + Vector((0, -0.02, -0.024)), BB + Vector((0, 0.035, -0.012)), BB.lerp(HT_BOT, 0.24) + Vector((0, 0.035, -0.045))], [(0.024, 0.004), (0.03, 0.005), (0.022, 0.004)], PLASTIC, n=8, p=3, steps=4)
    # A water bottle in its cage under the top tube.
    a = BB.lerp(HT_BOT, 0.60) + Vector((0, -0.006, 0.05))
    d = (HT_BOT - BB).normalized()
    b.lathe(a - d * 0.09, [(0, 0.0), (0, 0.033), (0.004, 0.036), (0.05, 0.036), (0.056, 0.032), (0.064, 0.032), (0.07, 0.036), (0.125, 0.036), (0.142, 0.022), (0.15, 0.022), (0.152, 0.013), (0.168, 0.012), (0.168, 0.0)], [PLASTIC] * 3 + [BOTTLE] * 5 + [BLACK] * 4, segs=16, axis=d)
    for k in (0.02, 0.10):
        b.lathe(a - d * (0.09 - k), [(0, 0.0375), (0.006, 0.0385), (0.012, 0.0375)], BLACK, segs=16, axis=d)
    # Brake hose and cables along the down tube.
    for sx in (-1, 1):
        b.tube([HT_BOT + Vector((sx * 0.026, -0.02, 0.0)), BB.lerp(HT_BOT, 0.55) + Vector((sx * 0.031, 0.02, -0.01)), BB + Vector((sx * 0.034, 0.04, 0.03)), BB + Vector((sx * 0.04, -0.06, -0.012))], 0.0025, PLASTIC, n=5, steps=5)
    return b.done()


# ---------------------------------------------------------------- the rear triangle, round the main pivot
def swing():
    b = Builder("SwingPaint")
    rest = Builder("Swing")
    b.lathe(PIVOT, [(-0.034, 0.0), (-0.034, 0.017), (0.034, 0.017), (0.034, 0.0)], PAINT, segs=16)
    for sx in (-1, 1):
        drop = RA + Vector((sx * 0.072, 0, 0))
        b.sweep([PIVOT + Vector((sx * 0.028, -0.004, 0)), PIVOT + Vector((sx * 0.037, -0.10, -0.014)), RA.lerp(PIVOT, 0.3) + Vector((sx * 0.062, 0, 0.004)), drop + Vector((0, 0.02, 0))],
                [(0.010, 0.022), (0.009, 0.018), (0.0085, 0.013), (0.007, 0.014)], PAINT, n=12, p=2.8, steps=5)
        b.sweep([drop + Vector((0, 0.008, 0.01)), RA.lerp(SHOCK_B, 0.45) + Vector((sx * 0.063, -0.012, 0.026)), SHOCK_B + Vector((sx * 0.043, -0.07, 0.004)), SHOCK_B + Vector((sx * 0.03, 0.004, 0))],
                [(0.007, 0.012), (0.007, 0.0105), (0.008, 0.013), (0.008, 0.012)], PAINT, n=12, p=2.6, steps=5)
        # The strut that makes it stiff, from the pivot up to the yoke.
        b.sweep([PIVOT + Vector((sx * 0.036, -0.03, 0.01)), SHOCK_B + Vector((sx * 0.044, -0.058, -0.006))], [(0.0065, 0.014), (0.0065, 0.011)], SHADE, n=10, p=2.6)
        # The dropout with the axle's end.
        rest.lathe(drop, [(-0.007, 0.0), (-0.007, 0.018), (-0.004, 0.021), (0.004, 0.021), (0.007, 0.018), (0.007, 0.0)], BLACK, segs=16)
        rest.lathe(SHOCK_B + Vector((sx * 0.026, 0, 0)), [(-0.006, 0.0), (-0.006, 0.013), (0.006, 0.013), (0.006, 0.0)], STEEL, segs=14)
    paint = b.done(PIVOT)
    b = rest
    # The rear brake's caliper, on the left inside the stays.
    c = RA + Vector((-0.06, 0.055, 0.062))
    b.block(c, (0.017, 0.028, 0.017), BLACK, turned((0, 1, 0.9)), 0.005)
    b.tube([c + Vector((0, 0.02, 0.02)), RA.lerp(PIVOT, 0.5) + Vector((-0.055, 0, 0.055)), PIVOT + Vector((-0.045, -0.05, 0.03))], 0.0025, PLASTIC, n=5, steps=5)
    # The derailleur on the right: its body, the cage with two small wheels.
    h = RA + Vector((0.088, -0.012, -0.03))
    b.block(h, (0.010, 0.017, 0.026), BLACK, turned((0, 1, 0.5)), 0.006)
    top, low = h + Vector((-0.012, 0.022, -0.045)), h + Vector((-0.014, 0.042, -0.135))
    b.sweep([top, low], [(0.0035, 0.016), (0.0035, 0.013)], BLACK, n=8, p=2.5)
    for at in (top, low):
        b.lathe(at + Vector((-0.008, 0, 0)), [(-0.003, 0.0), (-0.003, 0.018), (0.003, 0.018), (0.003, 0.0)], PLASTIC, segs=12)
    # The chain: over the ring, along to the cogs, back by the derailleur.
    x = 0.05
    ring, cog = 0.066, 0.045
    b.tube([Vector((x, BB.y, BB.z + ring)), Vector((x + 0.004, RA.y, RA.z + cog))], 0.0032, STEEL, n=4)
    b.tube([Vector((x, BB.y + 0.01, BB.z - ring)), low + Vector((-0.009, 0.012, -0.012))], 0.0032, STEEL, n=4)
    b.tube([low + Vector((-0.009, -0.016, 0.004)), top + Vector((-0.009, 0.014, -0.008))], 0.0032, STEEL, n=4)
    # A guard of rubber on the right chainstay.
    b.sweep([PIVOT + Vector((0.040, -0.11, 0.004)), RA.lerp(PIVOT, 0.32) + Vector((0.064, 0, 0.015))], [(0.0075, 0.007), (0.0075, 0.005)], RUBBER, n=8)
    return paint, b.done(PIVOT)


def shock():
    """Along Blender's +Y from the frame's end (0) to the yoke's: as long as it is at rest."""
    b = Builder("Shock")
    long = (SHOCK_B - SHOCK_A).length
    y = Vector((0, 1, 0))
    b.lathe((0, 0, 0), [(0.0, 0.0), (0.0, 0.012), (0.012, 0.014), (0.02, 0.0245), (0.028, 0.026), (0.105, 0.026), (0.112, 0.0225), (0.118, 0.0225), (0.118, 0.0115), (long - 0.03, 0.0115), (long - 0.028, 0.017), (long - 0.012, 0.017), (long, 0.011), (long, 0.0)],
            [BLACK] * 4 + [BLACK] + [BLACK] * 3 + [GOLD, BLACK, BLACK, BLACK, BLACK], segs=18, axis=y)
    # The small reservoir beside it, and the blue-grey lever.
    b.lathe((0, 0.02, 0.036), [(0, 0.0), (0.002, 0.014), (0.07, 0.014), (0.074, 0.009), (0.074, 0.0)], [BLACK, METAL, BLACK, BLACK], segs=14, axis=y)
    b.block((0, 0.024, 0.022), (0.009, 0.010, 0.012), BLACK, None, 0.003)
    return b.done()


def post():
    b = Builder("Post")
    b.lathe(BB + U_SEAT * 0.42, [(0, 0.0), (0, 0.0126), (0.262, 0.0126), (0.262, 0.0)], BLACK, segs=14, axis=U_SEAT)
    head = BB + U_SEAT * 0.682
    b.block(head + Vector((0, 0, 0.006)), (0.018, 0.022, 0.012), BLACK, None, 0.005)
    s = SADDLE
    # Two rails under a slim saddle, 270 x 145 mm, its nose dropped a little.
    for sx in (-1, 1):
        b.tube([s + Vector((sx * 0.016, 0.085, -0.03)), s + Vector((sx * 0.021, 0.045, -0.042)), s + Vector((sx * 0.021, -0.045, -0.042)), s + Vector((sx * 0.036, -0.10, -0.022))], 0.0035, STEEL, n=6, steps=4)
    rows = []
    n = 16
    for i in range(15):
        t = i / 14
        y = 0.14 - 0.27 * t
        w = 0.016 + 0.008 * math.sin(min(1, t * 3) * math.pi / 2) + 0.05 * max(0.0, (t - 0.42) / 0.58) ** 1.25
        if t > 0.93:
            w *= 0.93
        z = -0.010 * (1 - min(1, t / 0.18)) ** 2 + 0.008 * max(0.0, (t - 0.65) / 0.35) ** 2
        thick = 0.03 if t > 0.06 else 0.018
        row = []
        for j in range(n):
            a = 2 * math.pi * j / n
            ca, sa = math.cos(a), math.sin(a)
            up = sa * 0.013 if sa > 0 else sa * thick
            groove = -0.005 * math.exp(-(ca / 0.22) ** 2) if sa > 0 and 0.2 < t < 0.95 else 0
            row.append(s + Vector((w * math.copysign(abs(ca) ** 0.75, ca), y, z - 0.013 + up + groove)))
        rows.append(row)
    vs = b.grid(rows, lambda i, j: RUBBER if j < n / 2 else PLASTIC, closed=True)
    b.cap(vs[0], RUBBER, True)
    b.cap(vs[-1], RUBBER)
    return b.done(ST_TOP)


# ---------------------------------------------------------------- the front: what turns, and the fork's legs that slide
STEER_ORIGIN = HT_BOT
STEER_ROT = (math.pi / 2 - HEAD, 0, 0)
LEG = 0.066            # from the middle to a leg
FORK = FA + U_HEAD * 0.0


def steer():
    b = Builder("Steer")
    crown = HT_BOT - U_HEAD * 0.036
    # The crown: a forged bridge between the two tubes, hollowed at its back.
    b.sweep([crown + Vector((-LEG - 0.004, 0, 0)) + N_HEAD * OFFSET, crown + Vector((-0.03, 0, 0)) + N_HEAD * (OFFSET * 0.45) + U_HEAD * 0.008, crown + N_HEAD * 0.004 + U_HEAD * 0.01,
             crown + Vector((0.03, 0, 0)) + N_HEAD * (OFFSET * 0.45) + U_HEAD * 0.008, crown + Vector((LEG + 0.004, 0, 0)) + N_HEAD * OFFSET],
            [(0.024, 0.019), (0.021, 0.02), (0.024, 0.021), (0.021, 0.02), (0.024, 0.019)], BLACK, n=14, p=2.6, side=N_HEAD, steps=4)
    b.lathe(crown, [(0.01, 0.0), (0.01, 0.024), (0.03, 0.024), (0.03, 0.0)], BLACK, segs=16, axis=U_HEAD)
    for sx in (-1, 1):
        top = crown + N_HEAD * OFFSET + Vector((sx * LEG, 0, 0))
        b.lathe(top, [(0.024, 0.0), (0.024, 0.017), (0.02, 0.022), (-0.02, 0.022), (-0.02, 0.0175), (-0.40, 0.0175), (-0.40, 0.0)], [BLACK, BLACK, BLACK, BLACK, GOLD, GOLD], segs=18, axis=U_HEAD)
    b.lathe(HT_TOP, [(0.012, 0.0), (0.012, 0.0185), (0.052, 0.0185), (0.056, 0.015), (0.056, 0.0)], BLACK, segs=16, axis=U_HEAD)
    # The stem and its plate.
    b.sweep([STEM, STEM + N_HEAD * 0.022 + U_HEAD * 0.002, CLAMP], [(0.019, 0.019), (0.016, 0.015), (0.022, 0.019)], BLACK, n=12, p=2.6, steps=3)
    for sx in (-1, 1):
        for up in (-0.013, 0.013):
            b.lathe(CLAMP + N_HEAD * 0.018 + U_HEAD * up + Vector((sx * 0.015, 0, 0)), [(0, 0.0), (0, 0.0038), (0.004, 0.0038), (0.004, 0.0)], STEEL, segs=8, axis=N_HEAD)
    b.lathe(CLAMP, [(-0.026, 0.0), (-0.026, 0.0205), (0.026, 0.0205), (0.026, 0.0)], BLACK, segs=16)
    # Bars: 780 mm, 30 mm rise, swept back 8 degrees.
    grip = lambda sx, x: Vector((sx * x, GRIP.y - (x - GRIP_X) * 0.14, GRIP.z + (x - GRIP_X) * 0.05))
    for sx in (-1, 1):
        b.tube([CLAMP, CLAMP + Vector((sx * 0.035, 0, 0.001)), CLAMP + Vector((sx * 0.085, -0.008, 0.014)), CLAMP + Vector((sx * 0.14, -0.02, 0.031)), grip(sx, 0.25), grip(sx, 0.388)],
               [0.0172, 0.0172, 0.0155, 0.013, 0.0111, 0.0111], BLACK, n=12, steps=4)
        # Lock-on grips: ribbed rubber between two rings.
        a = (grip(sx, 0.388) - grip(sx, 0.262)).normalized()
        prof = [(0.0, 0.0), (0.0, 0.0172), (0.007, 0.0172), (0.007, 0.0158)]
        mats = [BLACK, BLACK, BLACK]
        for k in range(0 if LIGHT else 12):
            prof += [(0.010 + k * 0.0092, 0.0166), (0.0165 + k * 0.0092, 0.0166), (0.0175 + k * 0.0092, 0.0152)]
            mats += [RUBBER] * 3
        prof += [(0.120, 0.0172), (0.128, 0.0172), (0.128, 0.0)]
        mats += [BLACK, BLACK, BLACK]
        b.lathe(grip(sx, 0.262), prof, mats, segs=14, axis=a)
        # The brake lever with its reservoir, the hose curving down to the frame.
        base = grip(sx, 0.232)
        b.lathe(base, [(-0.007, 0.0), (-0.007, 0.0175), (0.007, 0.0175), (0.007, 0.0)], BLACK, segs=14)
        b.sweep([base + Vector((-sx * 0.02, 0.03, -0.004)), base + Vector((sx * 0.012, 0.031, -0.008)), base + Vector((sx * 0.038, 0.034, -0.012))], [(0.009, 0.008), (0.0105, 0.010), (0.006, 0.006)], BLACK, n=10, side=Vector((0, 0, 1)), steps=3)
        b.tube([base + Vector((sx * 0.03, 0.036, -0.013)), base + Vector((sx * 0.07, 0.052, -0.022)), base + Vector((sx * 0.125, 0.044, -0.028))], [0.005, 0.0045, 0.0055], METAL, n=8, steps=4)
        hose = base + Vector((-sx * 0.022, 0.03, -0.004))
        if sx < 0:
            b.tube([hose, hose + Vector((0.05, 0.075, -0.02)), HT_TOP + Vector((-0.045, 0.085, -0.05)), HT_BOT + Vector((-0.045, 0.06, -0.05)), HT_BOT + Vector((-LEG - 0.012, 0.045, -0.12))], 0.0025, PLASTIC, n=5, steps=6)
        else:
            b.tube([hose, hose + Vector((-0.05, 0.08, -0.02)), HT_TOP + Vector((0.05, 0.095, -0.03)), HT_BOT + Vector((0.034, 0.03, 0.03)), HT_BOT + Vector((0.027, -0.018, 0.0))], 0.0025, PLASTIC, n=5, steps=6)
        # Shifter on the right, the dropper's lever on the left.
        b.block(base + Vector((sx * 0.018, 0.0, -0.02)), (0.017, 0.014, 0.009), PLASTIC, None, 0.004)
        b.tube([base + Vector((sx * 0.02, -0.004, -0.024)), base + Vector((sx * 0.045, -0.03, -0.03))], [0.0045, 0.006], BLACK, n=6)
        b.tube([base + Vector((sx * 0.002, 0.012, -0.022)), base + Vector((-sx * 0.05, 0.075, -0.045)), HT_TOP + Vector((sx * 0.03, 0.06, -0.06)), HT_BOT + Vector((sx * 0.027, -0.012, 0.012))], 0.0022, PLASTIC, n=5, steps=6)
    return b.done(STEER_ORIGIN, STEER_ROT)


def lower():
    b = Builder("Lower")
    for sx in (-1, 1):
        leg = FA + Vector((sx * LEG, 0, 0))
        b.lathe(leg, [(-0.032, 0.0), (-0.032, 0.012), (-0.026, 0.0165), (0.02, 0.019), (0.12, 0.0205), (0.33, 0.0225), (0.352, 0.0245), (0.372, 0.0245), (0.376, 0.0205), (0.376, 0.0176)],
                [BLACK] * 6 + [RUBBER] * 3, segs=18, axis=U_HEAD)
        b.sweep([leg + U_HEAD * -0.01 - Vector((sx * 0.004, 0, 0)), leg + Vector((-sx * 0.012, 0, 0))], [(0.02, 0.02), (0.016, 0.016)], BLACK, n=12, side=U_HEAD)
        b.lathe(leg + Vector((sx * 0.018, 0, 0)), [(-0.004, 0.0), (-0.004, 0.0125), (0.003, 0.0125), (0.003, 0.0)], STEEL, segs=12)
    # The arch in front of the tyre.
    top = FA + U_HEAD * 0.345 + N_HEAD * 0.014
    b.sweep([top + Vector((-LEG, 0, 0)), top + Vector((-LEG * 0.86, 0, 0)) + U_HEAD * 0.045 + N_HEAD * 0.008, top + Vector((-LEG * 0.4, 0, 0)) + U_HEAD * 0.068 + N_HEAD * 0.012, top + Vector((LEG * 0.4, 0, 0)) + U_HEAD * 0.068 + N_HEAD * 0.012,
             top + Vector((LEG * 0.86, 0, 0)) + U_HEAD * 0.045 + N_HEAD * 0.008, top + Vector((LEG, 0, 0))],
            [(0.014, 0.012), (0.013, 0.01), (0.015, 0.0085), (0.015, 0.0085), (0.013, 0.01), (0.014, 0.012)], BLACK, n=12, p=2.6, side=N_HEAD, steps=4)
    # A short guard against mud, on the arch.
    rows = []
    for i in range(9):
        a = math.radians(38 + i * 11)
        c = FA + Vector((0, math.cos(a), math.sin(a))) * (R + 0.024)
        w = 0.03 + 0.022 * math.sin(math.pi * i / 8)
        rows.append([c + Vector((x * w, 0, 0)) - Vector((0, math.cos(a), math.sin(a))) * (0.012 * x * x) for x in (-1, -0.5, 0, 0.5, 1)])
    b.grid(rows, PLASTIC)
    b.grid([[p - (p - FA).normalized() * 0.002 for p in reversed(r)] for r in rows], PLASTIC)
    # The front brake's caliper behind the left leg.
    c = FA + U_HEAD * 0.085 + Vector((-LEG + 0.017, 0, 0)) - N_HEAD * 0.034
    b.block(c, (0.016, 0.018, 0.03), BLACK, turned(N_HEAD, U_HEAD), 0.005)
    b.tube([c + U_HEAD * 0.03, c + U_HEAD * 0.14 + Vector((-0.02, 0, 0)), FA + U_HEAD * 0.36 + Vector((-LEG - 0.018, -0.012, 0))], 0.0025, PLASTIC, n=5, steps=5)
    return b.done(STEER_ORIGIN, STEER_ROT)


# ---------------------------------------------------------------- wheels, crank, pedals
def wheel(name, at, rear):
    b = Builder(name)
    c = Vector((0, 0, 0))
    # The tyre's body: 61 mm wide; tan walls, black where it rolls.
    k = 11
    mid = R - 0.0045 - 0.029
    prof = []
    for i in range(k + 1):
        a = math.radians(-128 + 256 * i / k)
        prof.append((0.0305 * math.sin(a), mid + 0.029 * math.cos(a)))
    b.lathe(c, prof, [WALL if i in (1, 2, k - 3, k - 2) else TYRE for i in range(k)], segs=56)
    # Its knobs: two in the middle, one either side of them turn about, and the tall ones on the shoulders.
    n = 0 if LIGHT else 62
    for i in range(n):
        for a, w, l, h, off in ((-9, 0.0048, 0.0078, 0.0045, 0), (9, 0.0048, 0.0078, 0.0045, 0.5), (-34, 0.0046, 0.0068, 0.0042, 0.5), (34, 0.0046, 0.0068, 0.0042, 0), (-60, 0.0046, 0.0074, 0.0052, 0.25), (60, 0.0046, 0.0074, 0.0052, 0.25)):
            if abs(a) == 34 and i % 2:
                continue
            t = 2 * math.pi * (i + off) / n
            s = math.radians(a)
            out = Vector((0, math.cos(t), math.sin(t)))
            along = Vector((0, -math.sin(t), math.cos(t)))
            nn = (out * math.cos(s) + Vector((math.sin(s), 0, 0))).normalized()
            side = along.cross(nn)
            p = Vector((0.0305 * math.sin(s), 0, 0)) + out * (mid + 0.029 * math.cos(s))
            foot = [p + side * (x * w * 1.15) + along * (y * l * 1.15) - nn * 0.001 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            top = [p + side * (x * w) + along * (y * l) + nn * h for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            b.face(top, TYRE)
            for q in range(4):
                b.face([foot[q], foot[(q + 1) % 4], top[(q + 1) % 4], top[q]], TYRE)
    # The rim: 30 mm inside, a shallow box.
    b.lathe(c, [(-0.0165, 0.318), (-0.0175, 0.306), (-0.013, 0.296), (0, 0.292), (0.013, 0.296), (0.0175, 0.306), (0.0165, 0.318)], BLACK, segs=56)
    # Hub: flanges, a waist; 32 spokes crossing.
    l, r = (0.046, 0.030) if rear else (0.030, 0.046)
    b.lathe(c, [(-0.066, 0.0), (-0.066, 0.012), (-l - 0.004, 0.014), (-l - 0.003, 0.028), (-l + 0.003, 0.028), (-l + 0.008, 0.016), (r - 0.008, 0.016), (r - 0.003, 0.028), (r + 0.003, 0.028), (r + 0.004, 0.014), (0.066, 0.012), (0.066, 0.0)], BLACK, segs=16)
    for i in range(0, 32, 2 if LIGHT else 1):
        a = 2 * math.pi * i / 32
        x = -l if i % 2 else r
        d = 0.42 if (i // 2) % 2 else -0.42
        p, q = Vector((x, 0.026 * math.cos(a), 0.026 * math.sin(a))), Vector((0, 0.297 * math.cos(a + d), 0.297 * math.sin(a + d)))
        b.tube([p, q], 0.0012, STEEL, n=3, cap=False)
    # The brake's disc, on the left: a wave-edged ring on six arms.
    x = -0.056
    seg = 16 if LIGHT else 48
    inner, outer = [], []
    for j in range(seg):
        a = 2 * math.pi * j / seg
        inner.append((0.071 + 0.003 * math.cos(8 * a), a))
        outer.append((0.0895 + 0.0018 * math.cos(16 * a), a))
    ring = lambda rr, xx: [Vector((xx, q * math.cos(a), q * math.sin(a))) for q, a in rr]
    b.grid([ring(inner, x - 0.001), ring(outer, x - 0.001), ring(outer, x + 0.001), ring(inner, x + 0.001), ring(inner, x - 0.001)], STEEL, closed=True)
    for j in range(6):
        a = 2 * math.pi * j / 6
        b.sweep([Vector((x, 0.02 * math.cos(a), 0.02 * math.sin(a))), Vector((x, 0.073 * math.cos(a + 0.4), 0.073 * math.sin(a + 0.4)))], [(0.002, 0.006), (0.0012, 0.004)], BLACK, n=6)
    if rear:
        # Eleven cogs as a stepped cone, small outside.
        prof = [(0.030, 0.0)]
        mats = []
        for i in range(8):
            rr = 0.097 - i * 0.0105 - (i > 4) * 0.0
            prof += [(0.030 + i * 0.0045, rr), (0.0322 + i * 0.0045, rr)]
            mats += [STEEL if i % 2 else METAL, STEEL]
        prof.append((0.068, 0.0))
        mats.append(BLACK)
        b.lathe(c, prof, mats, segs=30)
    o = b.done(smooth=45)
    o.location = at
    return o


def crank():
    b = Builder("Crank")
    x = 0.05
    # The ring: 32 teeth.
    seg = 20 if LIGHT else 64
    tooth = [Vector((0, (0.0685 if j % 2 else 0.0635) * math.cos(2 * math.pi * j / seg), (0.0685 if j % 2 else 0.0635) * math.sin(2 * math.pi * j / seg))) for j in range(seg)]
    inner = [Vector((0, 0.05 * math.cos(2 * math.pi * j / seg), 0.05 * math.sin(2 * math.pi * j / seg))) for j in range(seg)]
    X = Vector((1, 0, 0))
    row = lambda pts, xx: [BB + p + X * xx for p in pts]
    b.grid([row(inner, x - 0.002), row(tooth, x - 0.0012), row(tooth, x + 0.0012), row(inner, x + 0.002), row(inner, x - 0.002)], BLACK, closed=True)
    for k in range(4):
        a = 2 * math.pi * k / 4 + 0.5
        b.sweep([BB + Vector((x + 0.003, 0.012 * math.cos(a), 0.012 * math.sin(a))), BB + Vector((x, 0.052 * math.cos(a), 0.052 * math.sin(a)))], [(0.004, 0.011), (0.003, 0.006)], BLACK, n=8, p=3)
    b.lathe(BB, [(-0.066, 0.0), (-0.066, 0.015), (-0.041, 0.015), (-0.041, 0.0215), (0.041, 0.0215), (0.041, 0.015), (0.066, 0.015), (0.066, 0.0)], BLACK, segs=16)
    for sx in (1, -1):
        b.sweep([BB + Vector((sx * 0.066, 0, 0)), BB + Vector((sx * 0.072, sx * CRANK * 0.4, 0)), BB + Vector((sx * 0.080, sx * CRANK * 0.85, 0)), BB + Vector((sx * 0.080, sx * (CRANK + 0.004), 0))],
                [(0.0095, 0.019), (0.0075, 0.0135), (0.0068, 0.0125), (0.007, 0.014)], BLACK, n=12, p=2.8, steps=3)
        b.lathe(BB + Vector((sx * 0.076, 0, 0)), [(-0.001, 0.0), (-0.001, 0.011), (0.001, 0.011), (0.001, 0.0)], STEEL, segs=12)
    return b.done(BB)


def pedal(name, sx):
    b = Builder(name)
    at = BB + Vector((sx * 0.142, sx * CRANK, 0))
    # A flat platform, 100 x 102 mm and 16 mm thick: a frame with bars, and pins that hold the shoe.
    w, l, h = 0.05, 0.051, 0.008
    for y in (-l + 0.006, l - 0.006):
        b.block(at + Vector((0, y, 0)), (w - 0.006, 0.006, h), PLASTIC, None, 0.0025)
    for x in (-w + 0.006, w - 0.006):
        b.block(at + Vector((x, 0, 0)), (0.006, l - 0.008, h), PLASTIC, None, 0.0025)
    for y in (-0.022, 0.022):
        b.block(at + Vector((0, y, 0)), (w - 0.008, 0.004, h * 0.75), PLASTIC)
    b.lathe(at, [(-w, 0.0), (-w, 0.0085), (w, 0.0085), (w, 0.0)], BLACK, segs=10)
    b.lathe(at, [(-sx * 0.063, 0.0), (-sx * 0.063, 0.0065), (-sx * 0.04, 0.0065), (-sx * 0.04, 0.0)], STEEL, segs=8)
    for x in () if LIGHT else (-0.043, 0.0, 0.043):
        for y in (-0.044, 0.044):
            for s in (-1, 1):
                b.lathe(at + Vector((x, y, s * h)), [(0, 0.0019), (s * 0.004, 0.0016), (s * 0.004, 0.0)], STEEL, segs=5, axis=Vector((0, 0, 1)))
    return b.done(at)


objs = [frame_paint(), frame_rest(), *swing(), shock(), post(), steer(), lower(), wheel("WheelF", FA, False), wheel("WheelR", RA, True), crank(), pedal("PedalR", 1), pedal("PedalL", -1)]
marks = [empty("Saddle", SADDLE), empty("GripL", (-GRIP.x, GRIP.y, GRIP.z)), empty("GripR", GRIP), empty("Pivot", PIVOT), empty("ShockA", SHOCK_A), empty("ShockB", SHOCK_B)]
total = 0
for o in objs:
    o.data.calc_loop_triangles()
    total += len(o.data.loop_triangles)
    print(f"{o.name}: {len(o.data.loop_triangles)} triangles")
print(f"all: {total} triangles")

bpy.ops.object.select_all(action="DESELECT")
for o in objs + marks:
    o.select_set(True)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=False, export_yup=True,
                          export_cameras=False, export_lights=False, export_extras=False)

# ---------------------------------------------------------------- preview
if PREVIEW:
    sh = bpy.data.objects["Shock"]
    sh.location = SHOCK_A
    sh.rotation_mode = "QUATERNION"
    sh.rotation_quaternion = turned(SHOCK_B - SHOCK_A).to_quaternion()
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1500, 1000
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.66, 0.75, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    scene.world = world
    PAINT.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb("#c8471b"), 1)
    SHADE.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb("#4a2010"), 1)
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat("Ground", "#7a7a76", 0.9))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 5))
    sun = bpy.context.active_object
    sun.data.energy = 4
    sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(-35))
    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    scene.camera = cam
    os.makedirs(PREVIEW, exist_ok=True)
    for label, at, target, lens in (("mtb_side", (3.2, 0.0, 0.7), (0, 0, 0.52), 50),
                                    ("mtb_three", (1.7, 1.9, 1.35), (0, 0.05, 0.52), 45),
                                    ("mtb_left", (-1.9, -1.5, 1.2), (0, -0.05, 0.5), 45),
                                    ("mtb_mid", (1.1, -0.15, 0.75), (0, -0.12, 0.52), 45)):
        cam.location = at
        cam.data.lens = lens
        cam.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW, f"{label}.png")
        bpy.ops.render.render(write_still=True)
