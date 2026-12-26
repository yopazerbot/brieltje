"""What lies and stands about in a Zombies game, part by part (tools/gear.py bakes and writes them): the claymore, the
grenade, the music box and the rewards of the street. Our own designs, without a maker's mark, a number or a word.

Every reward has an outline of its own, so it is told apart by its shape from 10 m, without its colour: a can with an arch
over it, an open case with a scope standing in it, a long one with a gun in it, a soft bag with a cross, a vest that stands like a chest, a tray of
round grenades, a long crate, a gun on a rack. Boxes have their lid apart: it opens as the thing is taken. First aid is a
white cross on green (the free sign).

Frame of every part, in Blender: standing on z = 0 with its front to +y, metres, unless said otherwise:
  mine       the claymore's body on its legs' hinge line       mineleg    one pair of its legs, from the hinge down
  minelamp   its small lamp, at its own middle                 minebag    the bag a claymore is carried in
  nade       a grenade, its middle                             nadetray   the tray for three of them
  lull       the music box     lulllid  its lid, the hinge     lullcrank  its crank, on its axle (along x)
  lullbird   the brass bird that turns on top, its foot        lulldrum   the drum with pins, on its axle (along x)
  ammo, ammolid    the can and its lid (hinged at -y)          armor      the vest, standing
  case, caselid    a hard case and its lid (hinged at -y); longcase, longlid the same for a gun
  scope      a scope, its middle, looking along +y
  aid, aidflap     the first-aid bag and its flap (hinge -y)   rack       a folding rack a gun lies on
  crate, cratelid  the weapons crate (long along x), its lid   coin       a coin, its middle, flat
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

import heavykit as K
from heavykit import block, dark, knurl, lathe, prism, ring, sweep, yprism, zprism
from look import surf
import turret
from turret import bolt, rrect


def materials():
    return {
        **({} if "Paint" in K.M else turret.materials()),
        "MineCase": surf("MineCase", "#5a5f3e", 0.6, 0.0, under=("#7b7d5c", 0.5, 0.0), wear=0.6, chips=0.4, scratch=0.6, dust=0.45, grime=0.8, vary=0.14),
        "Canvas": surf("Canvas", "#7a6f4e", 0.92, 0.0, under=("#9a9070", 0.95, 0.0), wear=0.5, chips=0.0, scratch=0.0, dust=0.4, grime=0.7, vary=0.16, cloth=700.0, grain=(300.0, 0.3)),
        "CanvasDark": surf("CanvasDark", "#3d4335", 0.92, 0.0, under=("#6d715e", 0.95, 0.0), wear=0.5, chips=0.0, scratch=0.0, dust=0.4, grime=0.6, vary=0.14, cloth=700.0, grain=(300.0, 0.3)),
        "Navy": surf("Navy", "#27374f", 0.9, 0.0, under=("#5f6f86", 0.95, 0.0), wear=0.55, chips=0.0, scratch=0.0, dust=0.4, grime=0.6, vary=0.16, cloth=700.0, grain=(300.0, 0.3)),
        "Webbing": surf("Webbing", "#8b8672", 0.88, 0.0, under=("#b3ae9a", 0.9, 0.0), wear=0.5, chips=0.0, scratch=0.0, dust=0.3, grime=0.6, vary=0.12, cloth=1300.0, grain=(500.0, 0.3)),
        "AidGreen": surf("AidGreen", "#1c7a48", 0.85, 0.0, under=("#5a9a78", 0.9, 0.0), wear=0.45, chips=0.0, scratch=0.0, dust=0.3, grime=0.5, vary=0.12, cloth=800.0, grain=(300.0, 0.25)),
        "White": surf("White", "#e6e6de", 0.7, 0.0, under=("#b9b8ae", 0.8, 0.0), wear=0.35, chips=0.2, scratch=0.2, dust=0.15, grime=0.5, vary=0.05),
        "Walnut": surf("Walnut", "#7a4a28", 0.38, 0.0, under=("#a9794c", 0.7, 0.0), wear=0.5, chips=0.25, scratch=0.4, dust=0.2, grime=0.8, vary=0.1, wood=("#3f2412", 95.0), grain=(500.0, 0.1)),
        "Pine": surf("Pine", "#a18a60", 0.82, 0.0, under=("#cdb07c", 0.85, 0.0), wear=0.6, chips=0.5, scratch=0.5, dust=0.35, grime=0.9, vary=0.16, wood=("#745c3a", 60.0), grain=(420.0, 0.35)),
        "PineDark": surf("PineDark", "#66553c", 0.84, 0.0, under=("#a98c5e", 0.85, 0.0), wear=0.6, chips=0.5, scratch=0.5, dust=0.35, grime=0.9, vary=0.16, wood=("#48361f", 60.0), grain=(420.0, 0.35)),
        "Foam": surf("Foam", "#b0a588", 0.98, 0.0, under=("#b0a588", 0.98, 0.0), wear=0.0, chips=0.0, scratch=0.0, dust=0.25, grime=0.0, vary=0.1, grain=(900.0, 0.9)),
        "Case": surf("Case", "#33383b", 0.66, 0.0, under=("#70767a", 0.6, 0.0), wear=0.7, chips=0.5, scratch=0.7, dust=0.4, grime=0.6, vary=0.1, grain=(1400.0, 0.5)),
        "Gold": surf("Gold", "#c79a3a", 0.26, 1.0, under=("#e9c768", 0.16, 1.0), wear=0.7, chips=0.1, scratch=0.5, dust=0.0, grime=0.9, vary=0.12),
        "Velvet": surf("Velvet", "#5d1a2a", 0.95, 0.0, under=("#5d1a2a", 0.95, 0.0), wear=0.0, chips=0.0, scratch=0.0, dust=0.2, grime=0.4, vary=0.1, cloth=1500.0, grain=(900.0, 0.4)),
        "Lens": surf("Lens", "#152a3a", 0.05, 0.0, under=("#152a3a", 0.05, 0.0), wear=0.0, chips=0.0, scratch=0.0, dust=0.1, grime=0.0, vary=0.0, grain=(700.0, 0.0)),
        "Straw": surf("Straw", "#b99a56", 0.9, 0.0, under=("#d6bb7c", 0.9, 0.0), wear=0.4, chips=0.0, scratch=0.0, dust=0.2, grime=0.7, vary=0.3, grain=(300.0, 0.6)),
    }


def soft(name, x0, x1, y0, y1, z0, z1, mat, puff=0.012, r=0.02, cuts=(8, 6, 5), seed=0.0):
    """A stuffed bag: a box with round edges whose sides swell and sag a little."""
    bm = bmesh.new()
    nx, ny, nz = cuts
    sx, sy, sz = (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    bmesh.ops.create_cube(bm, size=2.0)
    for axis, n in ((0, nx), (1, ny), (2, nz)):
        es = [e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co)[axis]) > 1e-4]
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=n - 1, use_grid_fill=True)
    for v in bm.verts:
        u = v.co.copy()
        p = Vector((u.x * sx, u.y * sy, u.z * sz))
        inner = Vector((max(-sx + r, min(sx - r, p.x)), max(-sy + r, min(sy - r, p.y)), max(-sz + r, min(sz - r, p.z))))
        d = p - inner
        if d.length > 1e-6:
            p = inner + d.normalized() * r
        swell = (1 - u.x ** 2) * (1 - u.y ** 2) + (1 - u.x ** 2) * (1 - u.z ** 2) + (1 - u.y ** 2) * (1 - u.z ** 2)
        out = (p - Vector((0, 0, 0))).normalized()
        p += out * puff * min(1.0, swell) * (1.0 if u.z > -0.9 else 0.0)
        p += out * 0.35 * puff * noise.noise(Vector((p.x * 14 + seed, p.y * 14, p.z * 14)))
        v.co = c + p
    o = K.mesh_obj(name, bm, [mat])
    return K.shade(o, 60)


def cross(at, face, size, mat, thick=0.0016):
    """The cross of first aid lying on a face: 'z' on top, 'y' on the front."""
    x, y, z = at
    a, b = size / 2, size / 6
    pts = [(-b, -a), (b, -a), (b, -b), (a, -b), (a, b), (b, b), (b, a), (-b, a), (-b, b), (-a, b), (-a, -b), (-b, -b)]
    if face == "z":
        return zprism("Cross", [(x + p, y + q) for p, q in pts], z - thick, z + thick, mat, 0.0005, 1)
    return yprism("Cross", [(x + p, z + q) for p, q in pts], y - thick, y + thick, mat, 0.0005, 1)


# ---- The claymore ----------------------------------------------------------------------------

def mine():
    """0.24 m wide, 0.125 m tall, 0.055 m over the ground: bent round the side it goes off to, ribs on that side."""
    M = K.M
    R, half, n = 0.30, math.radians(23), 14

    def arc(r, k=1.0):
        return [(r * math.sin(half * k * (2 * i / n - 1)), R - 0.022 - r * math.cos(half * k * (2 * i / n - 1)) + 0.0) for i in range(n + 1)]
    # The middle of the bend lies behind: the front face bulges to +y.
    front = [(x, -y) for x, y in arc(R + 0.016)]
    back = [(x, -y) for x, y in arc(R - 0.016)][::-1]
    body = zprism("Case", front + back, 0.0, 0.125, M["MineCase"], 0.005, 3)
    o = [body]
    for i in range(9):  # upright ribs on the front
        a = half * 0.86 * (2 * i / 8 - 1)
        r = R + 0.0165
        p = (r * math.sin(a), -(R - 0.022) + r * math.cos(a))
        rib = block("Rib", -0.0042, 0.0042, -0.003, 0.0026, 0.014, 0.111, M["MineCase"], 0.0014, 2)
        rib.data.transform(Matrix.Translation((p[0], p[1], 0)) @ Matrix.Rotation(-a, 4, "Z"))
        o.append(rib)
    rim = [(x, -y) for x, y in arc(R + 0.0185, 1.02)] + [(x, -y) for x, y in arc(R - 0.0185, 1.02)][::-1]
    o.append(zprism("RimTop", rim, 0.112, 0.120, M["MineCase"], 0.002, 2))
    o.append(zprism("RimLow", rim, 0.004, 0.012, M["MineCase"], 0.002, 2))
    # On top: a peep sight in the middle and a screwed well at each side, one with the wire in it.
    o.append(prism("Sight", [(-0.006, 0.123), (0.020, 0.123), (0.020, 0.140), (0.012, 0.146), (0.002, 0.146), (-0.006, 0.140)], 0.0085, M["Dark"], 0.0015, 2, cuts=[dark(block("slot", -0.0035, 0.0035, -0.05, 0.05, 0.129, 0.15, M["Dark"], 0))]))
    for s in (-1, 1):
        o.append(knurl("Well", 0.122, 0.137, 0.0115, 0.0012, 14, M["PaintDark"], (s * 0.066, -0.002, 0), "z"))
        o.append(lathe("WellTop", [(0.137, 0), (0.137, 0.0082), (0.142, 0.0062), (0.142, 0)], M["Brass"], 12, (s * 0.066, -0.002, 0), "z"))
    o.append(sweep("Wire", [(0.066, -0.002, 0.140), (0.068, -0.004, 0.158), (0.084, -0.016, 0.160), (0.102, -0.034, 0.120), (0.098, -0.042, 0.060), (0.080, -0.042, 0.030), (0.040, -0.040, 0.030), (0.0, -0.036, 0.050)], [0.0024] * 8, M["Cable"], 6))
    # The striker on its back: a box with a lamp's socket, a screw at each corner.
    o.append(block("Striker", -0.030, 0.030, -0.050, -0.016, 0.040, 0.092, M["PaintDark"], 0.003, 2, [dark(block("s", -0.04, 0.04, -0.06, -0.0485, 0.058, 0.0605, M["Dark"], 0))]))
    for x in (-0.023, 0.023):
        for z in (0.047, 0.085):
            o.append(bolt((x, -0.050, z), "y", -1, 0.0032, 0.0022))
    o.append(lathe("LampRing", [(0.090, 0), (0.090, 0.0085), (0.097, 0.0085), (0.097, 0.006), (0.094, 0.0055), (0.094, 0)], M["Dark"], 14, (0.0, -0.034, 0), "z"))
    for s in (-1, 1):
        o.append(block("Hinge", s * 0.070 - 0.013, s * 0.070 + 0.013, -0.012, 0.006, -0.008, 0.004, M["Dark"], 0.0015))
        o.append(lathe("HingePin", [(s * 0.070 - 0.015, 0), (s * 0.070 - 0.015, 0.0032), (s * 0.070 + 0.015, 0.0032), (s * 0.070 + 0.015, 0)], M["Steel"], 8, (0, -0.003, -0.003), "x"))
    return o


def mineleg():
    """One pair of legs, scissored: from the hinge down, 0.085 m, sharp ends that go 3 cm into earth."""
    M = K.M
    o = []
    for s in (-1, 1):
        o.append(sweep("Leg", [(s * 0.004, 0, 0.0), (s * 0.0045, s * 0.012, -0.030), (s * 0.0045, s * 0.030, -0.066), (s * 0.0045, s * 0.036, -0.082)], [0.0034, 0.0034, 0.0030, 0.0008], M["Steel"], 6))
    o.append(lathe("Pin", [(-0.0085, 0), (-0.0085, 0.0042), (0.0085, 0.0042), (0.0085, 0)], M["Dark"], 8, (0, 0, 0), "x"))
    return o


def minelamp():
    return [lathe("Lamp", [(-0.004, 0), (-0.004, 0.0062), (0.0, 0.0062), (0.004, 0.0044), (0.006, 0)], K.M["Lamp"], 12, axis="z")]


def minebag():
    M = K.M
    o = [soft("Bag", -0.150, 0.150, -0.050, 0.030, 0.0, 0.155, M["Canvas"], 0.010, 0.020, (9, 4, 6), 3.0)]
    o.append(soft("Flap", -0.154, 0.154, 0.018, 0.044, 0.075, 0.170, M["Canvas"], 0.005, 0.008, (9, 2, 5), 9.0))
    o.append(soft("FlapTop", -0.154, 0.154, -0.052, 0.040, 0.150, 0.172, M["Canvas"], 0.005, 0.008, (9, 4, 2), 11.0))
    for s in (-1, 1):
        o.append(block("Tab", s * 0.080 - 0.011, s * 0.080 + 0.011, 0.040, 0.050, 0.040, 0.105, M["Webbing"], 0.0016, 2))
        o.append(block("Buckle", s * 0.080 - 0.015, s * 0.080 + 0.015, 0.045, 0.053, 0.060, 0.078, M["Dark"], 0.0016, 2))
    o.append(sweep("Strap", [(-0.150, -0.010, 0.140), (-0.176, -0.020, 0.110), (-0.182, 0.010, 0.030), (-0.150, 0.070, 0.008), (-0.050, 0.100, 0.007), (0.080, 0.095, 0.007), (0.165, 0.060, 0.008), (0.184, 0.0, 0.040), (0.172, -0.015, 0.110), (0.150, -0.010, 0.140)], [0.0075] * 10, M["Webbing"], 5))
    return o


# ---- The grenade -----------------------------------------------------------------------------

def nade():
    """A grenade of 0.12 m: a ribbed egg, its fuse, the lever down one side and the ring."""
    M = K.M
    prof = [(-0.047, 0), (-0.047, 0.012)]
    for i in range(1, 14):
        t = i / 14.0
        z = -0.046 + 0.084 * t
        r = 0.0335 * math.sin(math.pi * (0.10 + 0.80 * t)) ** 0.62
        prof.append((z, r - (0.0022 if i % 3 == 0 else 0.0)))
    prof += [(0.040, 0.015), (0.040, 0)]
    body = lathe("Egg", prof, M["MineCase"], 20, axis="z")
    for k in range(10):  # upright grooves
        a = k * math.pi / 5
        c = block("groove", -0.0016, 0.0016, 0.0295, 0.05, -0.034, 0.028, M["Dark"], 0)
        c.data.transform(Matrix.Rotation(a, 4, "Z"))
        K.cut(body, [dark(c)])
    o = [body, lathe("Band", [(0.0335, 0.012), (0.0335, 0.0185), (0.0395, 0.0185), (0.0395, 0.012)], M["Amber"], 18, axis="z")]
    o.append(lathe("Fuse", [(0.039, 0), (0.039, 0.0135), (0.046, 0.0135), (0.048, 0.0105), (0.062, 0.0105), (0.065, 0.008), (0.065, 0)], M["Steel"], 14, axis="z"))
    o.append(prism("Lever", [(-0.006, 0.066), (0.010, 0.068), (0.020, 0.062), (0.0345, 0.030), (0.0395, 0.004), (0.0385, -0.018), (0.0360, -0.018), (0.0370, 0.003), (0.0320, 0.028), (0.0180, 0.058), (0.008, 0.063), (-0.006, 0.062)], 0.0062, M["Steel"], 0.0008))
    n = 14
    o.append(sweep("Ring", [(-0.0135 + 0.0 * i, 0.0 + 0.0155 * math.sin(2 * math.pi * i / n), 0.048 - 0.0135 + 0.0155 * math.cos(2 * math.pi * i / n)) for i in range(n + 1)], [0.0013] * (n + 1), M["Steel"], 5))
    o.append(sweep("PinRod", [(-0.016, 0, 0.0505), (0.014, 0, 0.0505)], [0.0014, 0.0014], M["Steel"], 5))
    return o


def nadetray():
    """An open wooden tray for three grenades: straw in it, a rope for a handle at each end."""
    M = K.M
    L, D, H = 0.150, 0.062, 0.070
    o = [block("Floor", -L, L, -D, D, 0.0, 0.012, M["Pine"], 0.0014)]
    for s in (-1, 1):
        o.append(block("Long", -L, L, s * D - 0.006, s * D + 0.006, 0.0, H, M["Pine"], 0.0018))
        o.append(block("End", s * L - 0.007, s * L + 0.007, -D, D, 0.0, H + 0.016, M["PineDark"], 0.0018))
        o.append(block("Batten", s * 0.098 - 0.012, s * 0.098 + 0.012, D + 0.005, D + 0.013, 0.002, H - 0.004, M["PineDark"], 0.0014))
        o.append(sweep("Handle", [(s * (L + 0.006), -0.030, H - 0.008), (s * (L + 0.020), -0.022, H - 0.020), (s * (L + 0.024), 0, H - 0.026), (s * (L + 0.020), 0.022, H - 0.020), (s * (L + 0.006), 0.030, H - 0.008)], [0.0042] * 5, M["Webbing"], 6))
    o.append(soft("Straw", -L + 0.004, L - 0.004, -D + 0.004, D - 0.004, 0.006, 0.040, M["Straw"], 0.010, 0.010, (14, 7, 2), 5.0))
    return o


# ---- The music box ---------------------------------------------------------------------------

def lull():
    """0.26 m wide, 0.12 m tall, of walnut with brass corners; open on top, its works on a brass plate inside."""
    M = K.M
    W, D, H = 0.130, 0.090, 0.115
    o = [block("Front", -W, W, D - 0.012, D, 0.012, H, M["Walnut"], 0.0025, 2), block("Back", -W, W, -D, -D + 0.012, 0.012, H, M["Walnut"], 0.0025, 2)]
    for s in (-1, 1):
        o.append(block("Side", s * (W - 0.006) - 0.006, s * (W - 0.006) + 0.006, -D + 0.010, D - 0.010, 0.012, H, M["Walnut"], 0.002, 2))
    o.append(block("Foot", -W - 0.008, W + 0.008, -D - 0.008, D + 0.008, 0.0, 0.017, M["Walnut"], 0.005, 3))
    o.append(block("Plinth", -W - 0.003, W + 0.003, -D - 0.003, D + 0.003, 0.016, 0.023, M["Gold"], 0.002, 2))
    o.append(block("Bed", -W + 0.010, W - 0.010, -D + 0.010, D - 0.010, 0.040, 0.062, M["Velvet"], 0.002))
    o.append(block("Plate", -0.090, 0.090, -0.062, 0.050, 0.060, 0.066, M["Gold"], 0.0016, 2))
    # The comb: steel teeth against the drum.
    o.append(block("CombRoot", -0.072, 0.072, 0.012, 0.034, 0.078, 0.084, M["Steel"], 0.0012))
    for i in range(16):
        x = -0.0675 + i * 0.009
        o.append(block("Tooth", x - 0.0032, x + 0.0032, -0.012, 0.013, 0.0795, 0.0820, M["Steel"], 0))
    for s in (-1, 1):
        o.append(block("Bearer", s * 0.080 - 0.004, s * 0.080 + 0.004, -0.050, -0.018, 0.064, 0.096, M["Gold"], 0.0016, 2))
        for y in (D + 0.0005, -D - 0.0005):  # brass on the corners, a rosette in front
            o.append(block("Corner", s * (W - 0.012) - 0.0135, s * (W - 0.012) + 0.0135, y - 0.002, y + 0.002, H - 0.030, H - 0.002, M["Gold"], 0.0012))
            o.append(block("CornerLow", s * (W - 0.012) - 0.0135, s * (W - 0.012) + 0.0135, y - 0.002, y + 0.002, 0.024, 0.050, M["Gold"], 0.0012))
    o.append(lathe("Rosette", [(D - 0.002, 0), (D - 0.002, 0.020), (D + 0.0025, 0.018), (D + 0.0025, 0.013), (D + 0.005, 0.010), (D + 0.005, 0)], M["Gold"], 8, (0, 0, 0.070), "y"))
    o.append(lathe("CrankEye", [(W - 0.002, 0), (W - 0.002, 0.012), (W + 0.004, 0.010), (W + 0.004, 0)], M["Gold"], 14, (0, -0.034, 0.080), "x"))
    # The little turntable the bird stands on.
    o.append(lathe("Stand", [(0.066, 0), (0.066, 0.010), (0.070, 0.0065), (0.100, 0.0055), (0.104, 0.021), (0.108, 0.021), (0.108, 0)], M["Gold"], 20, (0.052, 0.0, 0), "z"))
    return o


def lulllid():
    M = K.M
    W, D = 0.131, 0.182
    o = [block("Lid", -W, W, 0.0, D, 0.0, 0.016, M["Walnut"], 0.004, 3), block("LidIn", -W + 0.014, W - 0.014, 0.014, D - 0.014, -0.004, 0.002, M["Velvet"], 0.001)]
    o.append(block("LidTop", -W + 0.030, W - 0.030, 0.030, D - 0.030, 0.0155, 0.0185, M["Gold"], 0.0014))
    o.append(block("LidPanel", -W + 0.036, W - 0.036, 0.036, D - 0.036, 0.0170, 0.0200, M["Walnut"], 0.0014))
    for s in (-1, 1):
        o.append(lathe("Hinge", [(s * 0.080 - 0.014, 0), (s * 0.080 - 0.014, 0.0042), (s * 0.080 + 0.014, 0.0042), (s * 0.080 + 0.014, 0)], M["Gold"], 10, (0, -0.002, 0.001), "x"))
    o.append(block("Clasp", -0.011, 0.011, D - 0.002, D + 0.004, -0.014, 0.010, M["Gold"], 0.0014, 2))
    return o


def lullcrank():
    M = K.M
    return [lathe("Axle", [(0.0, 0), (0.0, 0.0045), (0.020, 0.0045), (0.020, 0)], M["Steel"], 10, axis="x"),
            block("Arm", 0.016, 0.0205, -0.006, 0.006, -0.050, 0.008, M["Gold"], 0.0016, 2),
            lathe("Grip", [(0.020, 0), (0.020, 0.006), (0.026, 0.0085), (0.040, 0.0095), (0.047, 0.0070), (0.048, 0)], M["Walnut"], 12, (0, 0, -0.043), "x")]


def lulldrum():
    M = K.M
    o = [lathe("Drum", [(-0.074, 0), (-0.074, 0.0205), (0.074, 0.0205), (0.074, 0)], M["Gold"], 24, axis="x")]
    seed = 7
    for i in range(16):
        for k in range(3):
            seed = (seed * 1103515245 + 12345) % 2147483648
            a = 2 * math.pi * ((seed >> 8) % 1000) / 1000
            p = lathe("Pin", [(0.0200, 0), (0.0200, 0.0014), (0.0225, 0.0010), (0.0225, 0)], M["Steel"], 4, (-0.0675 + i * 0.009, 0, 0), "z")
            o.append(K.turned(p, a, "X", (0, 0, 0)))
    o.append(ring("Wheel", 0.074, 0.079, 0.026, M["Gold"], (0, 0, 0), 28, "x"))
    return o


def lullbird():
    """A small brass bird with its wings half up, 7 cm: what turns while the music plays."""
    M = K.M
    o = [sweep("Rod", [(0, 0, 0), (0, 0, 0.026)], [0.0016, 0.0016], M["Steel"], 6)]
    o.append(sweep("Body", [(0, -0.044, 0.041), (0, -0.030, 0.036), (0, -0.012, 0.032), (0, 0.008, 0.036), (0, 0.020, 0.048), (0, 0.027, 0.056), (0, 0.033, 0.055)], [0.0020, 0.0052, 0.0100, 0.0112, 0.0082, 0.0072, 0.0030], M["Gold"], 10))
    o.append(sweep("Beak", [(0, 0.032, 0.0555), (0, 0.041, 0.0535)], [0.0024, 0.0004], M["Steel"], 6))
    for s in (-1, 1):
        w = zprism("Wing", [(0.0, 0.010), (0.016, 0.012), (0.034, 0.004), (0.042, -0.012), (0.030, -0.012), (0.018, -0.018), (0.004, -0.014)], -0.0011, 0.0011, M["Gold"], 0.0005)
        w.data.transform(Matrix.Translation((s * 0.006, 0.002, 0.042)) @ (Matrix.Identity(4) if s > 0 else Matrix.Scale(-1, 4, (1, 0, 0))) @ Matrix.Rotation(math.radians(-38), 4, "Y"))
        if s < 0:
            w.data.flip_normals()
        o.append(w)
    t = zprism("Tail", [(-0.004, 0.0), (0.004, 0.0), (0.010, -0.026), (0.0, -0.030), (-0.010, -0.026)], -0.0010, 0.0010, M["Gold"], 0.0005)
    t.data.transform(Matrix.Translation((0, -0.040, 0.040)) @ Matrix.Rotation(math.radians(-16), 4, "X"))
    o.append(t)
    return o


# ---- The rewards ------------------------------------------------------------------------------

def ammo():
    """An ammunition can, 0.30 m long: pressed steel, open on top, cartridges in rows."""
    M = K.M
    W, L, H = 0.078, 0.150, 0.175
    walls = zprism("Can", rrect(2 * W, 2 * L, 0.012), 0.0, H, M["Paint"], 0.003, 2, [dark(zprism("in", rrect(2 * W - 0.008, 2 * L - 0.008, 0.010), 0.010, H + 0.05, M["Dark"], 0))])
    o = [walls, zprism("Rim", rrect(2 * W + 0.008, 2 * L + 0.008, 0.013), H - 0.016, H - 0.007, M["Paint"], 0.0025, 2, [dark(zprism("in", rrect(2 * W - 0.009, 2 * L - 0.009, 0.010), 0.0, H + 0.05, M["Dark"], 0))])]
    for s in (-1, 1):  # pressed panels and a stripe
        o.append(block("Panel", s * (W + 0.0005) - 0.002, s * (W + 0.0005) + 0.002, -0.112, 0.112, 0.022, 0.092, M["Paint"], 0.002, 2))
        o.append(block("Stripe", s * W - 0.0008, s * W + 0.0008, -L + 0.013, L - 0.013, 0.108, 0.128, M["Amber"], 0))
    o.append(block("FrontPanel", -0.050, 0.050, L - 0.001, L + 0.0025, 0.022, 0.092, M["Paint"], 0.002, 2))
    o.append(block("StripeF", -W + 0.013, W - 0.013, L - 0.0008, L + 0.0008, 0.108, 0.128, M["Amber"], 0))
    o.append(prism("Latch", [(L + 0.001, H - 0.060), (L + 0.007, H - 0.064), (L + 0.011, H - 0.050), (L + 0.011, H - 0.016), (L + 0.005, H - 0.010), (L + 0.001, H - 0.020)], 0.020, M["Steel"], 0.0014, 2))
    o.append(lathe("HingeRod", [(-W + 0.010, 0), (-W + 0.010, 0.0045), (W - 0.010, 0.0045), (W - 0.010, 0)], M["Steel"], 10, (0, -L - 0.006, H - 0.004), "x"))
    o.append(block("Fill", -W + 0.004, W - 0.004, -L + 0.004, L - 0.004, 0.10, H - 0.050, M["Dark"], 0))
    for i in range(12):  # rounds standing in clips
        for k in (-1, 0, 1):
            y = -L + 0.020 + i * 0.0236
            x = k * 0.042
            o.append(lathe("Case", [(H - 0.052, 0), (H - 0.052, 0.0098), (H - 0.024, 0.0098), (H - 0.018, 0.0064), (H - 0.012, 0.0064), (H - 0.012, 0)], M["Brass"], 8, (x, y, 0), "z"))
            o.append(lathe("Tip", [(H - 0.013, 0), (H - 0.013, 0.0058), (H - 0.002, 0.0040), (H + 0.004, 0)], M["Copper"], 8, (x, y, 0), "z"))
    return o


def ammolid():
    M = K.M
    W, L = 0.084, 0.312
    o = [zprism("Lid", [(x, y + L / 2 - 0.006) for x, y in rrect(2 * W, L, 0.013)], -0.010, 0.012, M["Paint"], 0.004, 2, [dark(zprism("in", [(x, y + L / 2 - 0.006) for x, y in rrect(2 * W - 0.010, L - 0.010, 0.012)], -0.03, 0.006, M["Dark"], 0))])]
    o.append(block("Ridge", -0.045, 0.045, 0.040, L - 0.050, 0.0105, 0.0150, M["Paint"], 0.0022, 2))
    # The arch of the handle, standing: what the can is known by from afar.
    o.append(sweep("Handle", [(0, 0.052, 0.013), (0, 0.056, 0.036), (0, 0.078, 0.060), (0, 0.112, 0.066), (0, 0.188, 0.066), (0, 0.222, 0.060), (0, 0.244, 0.036), (0, 0.248, 0.013)], [0.0072, 0.0072, 0.0074, 0.0080, 0.0080, 0.0074, 0.0072, 0.0072], M["Steel"], 8))
    o.append(lathe("Grip", [(0.106, 0), (0.106, 0.0125), (0.112, 0.0140), (0.188, 0.0140), (0.194, 0.0125), (0.194, 0)], M["Rubber"], 12, (0, 0, 0.066), "y"))
    for y in (0.052, 0.248):
        o.append(block("Shoe", -0.013, 0.013, y - 0.013, y + 0.013, 0.010, 0.020, M["Dark"], 0.0018))
    return o


def hard_case(W, D, H, bed, ribs, latches):
    """An open hard case 2W by 2D, H deep, foam in it with a bed `bed` (x0, x1, y0, y1) cut out for what lies in it."""
    M = K.M
    o = [zprism("Shell", rrect(2 * W, 2 * D, 0.022), 0.0, H, M["Case"], 0.006, 3, [dark(zprism("in", rrect(2 * W - 0.012, 2 * D - 0.012, 0.018), 0.030, H + 0.05, M["Dark"], 0))])]
    o.append(zprism("Lip", rrect(2 * W + 0.008, 2 * D + 0.008, 0.024), H - 0.012, H - 0.003, M["Case"], 0.0022, 2, [dark(zprism("in", rrect(2 * W - 0.013, 2 * D - 0.013, 0.018), 0.0, H + 0.05, M["Dark"], 0))]))
    x0, x1, y0, y1 = bed
    o.append(zprism("Foam", rrect(2 * W - 0.012, 2 * D - 0.012, 0.018), 0.020, H - 0.006, M["Foam"], 0.002, 1, [dark(block("bed", x0, x1, y0, y1, H - 0.034, H + 0.05, M["Foam"], 0))]))
    for x in ribs:
        o.append(block("Rib", x - 0.010, x + 0.010, -D - 0.003, D + 0.003, 0.010, H - 0.014, M["Case"], 0.0025, 2))
    for x in latches:
        o.append(block("Latch", x - 0.016, x + 0.016, D + 0.001, D + 0.012, H - 0.040, H - 0.002, M["Amber"], 0.002, 2))
    o.append(sweep("Handle", [(-0.055, D + 0.004, 0.036), (-0.050, D + 0.028, 0.036), (0.050, D + 0.028, 0.036), (0.055, D + 0.004, 0.036)], [0.0065, 0.0075, 0.0075, 0.0065], M["Rubber"], 8))
    return o


def hard_lid(W, L, H, ribs):
    M = K.M
    pts = [(x, y + L / 2 - 0.002) for x, y in rrect(2 * W, L, 0.024)]
    inn = [(x, y + L / 2 - 0.002) for x, y in rrect(2 * W - 0.016, L - 0.016, 0.018)]
    o = [zprism("Lid", pts, 0.0, H, M["Case"], 0.006, 3, [dark(zprism("in", inn, -0.02, H - 0.008, M["Foam"], 0))])]
    o.append(zprism("LidFoam", inn, 0.012, H - 0.006, M["Foam"], 0.002))
    for x in ribs:
        o.append(block("Rib", x - 0.010, x + 0.010, 0.006, L - 0.010, H - 0.002, H + 0.003, M["Case"], 0.002, 2))
    return o


def case():
    """For a scope: 0.40 m wide."""
    return hard_case(0.200, 0.125, 0.072, (-0.155, 0.155, -0.036, 0.036), (-0.150, -0.050, 0.050, 0.150), (-0.110, 0.110))


def caselid():
    return hard_lid(0.204, 0.258, 0.040, (-0.150, -0.050, 0.050, 0.150))


def longcase():
    """For the laser rifle: 0.88 m long."""
    return hard_case(0.440, 0.150, 0.080, (-0.395, 0.395, -0.090, 0.090), (-0.36, -0.18, 0.0, 0.18, 0.36), (-0.27, 0.27))


def longlid():
    return hard_lid(0.444, 0.308, 0.040, (-0.36, -0.18, 0.0, 0.18, 0.36))


def scope():
    """A rifle scope, 0.31 m: a wide glass in front, the eyepiece, two turrets, two rings."""
    M = K.M
    o = [lathe("Tube", [(-0.150, 0.0), (-0.150, 0.0175), (-0.147, 0.0205), (-0.105, 0.0205), (-0.085, 0.0150), (0.060, 0.0150), (0.092, 0.0265), (0.098, 0.0285), (0.150, 0.0285), (0.153, 0.0260), (0.153, 0.0240), (0.140, 0.0235), (0.140, 0.0)], M["Dark"], 28)]
    o.append(lathe("Glass", [(0.139, 0.0), (0.139, 0.0236), (0.1415, 0.0180), (0.1435, 0.0090), (0.1440, 0.0)], M["Lens"], 24))
    o.append(lathe("GlassBack", [(-0.1515, 0.0), (-0.1515, 0.0165), (-0.149, 0.0170), (-0.149, 0.0)], M["Lens"], 20))
    o.append(knurl("Focus", -0.143, -0.128, 0.0215, 0.0012, 24, M["Rubber"], (0, 0, 0)))
    o.append(block("Saddle", -0.017, 0.017, -0.032, 0.012, -0.017, 0.017, M["Dark"], 0.004, 2))
    for a, x, z in (("z", 0, 0), ("x", 0, 0)):
        o.append(knurl("Knob", 0.026, 0.040, 0.0125, 0.0010, 18, M["Dark"], (0, -0.010, 0), a))
        o.append(lathe("KnobNeck", [(0.012, 0), (0.012, 0.0105), (0.027, 0.0105), (0.027, 0)], M["Steel"], 16, (0, -0.010, 0), a))
        o.append(ring("KnobTop", 0.040, 0.0425, 0.0095, M["Amber"], (0, -0.010, 0), 16, a))
    for y in (-0.062, 0.040):
        o.append(lathe("Ring", [(y - 0.008, 0.0140), (y - 0.008, 0.0195), (y + 0.008, 0.0195), (y + 0.008, 0.0140)], M["PaintDark"], 24))
        o.append(block("RingFoot", -0.013, 0.013, y - 0.008, y + 0.008, -0.034, -0.014, M["PaintDark"], 0.002, 2))
    return o


def aid():
    """The first-aid bag, 0.34 m wide: soft, green, a white cross in front and one on its flap."""
    M = K.M
    W, D, H = 0.170, 0.085, 0.205
    o = [soft("Bag", -W, W, -D, D, 0.0, H, M["AidGreen"], 0.014, 0.034, (12, 7, 8), 1.0)]
    o.append(soft("Pocket", -0.105, 0.105, D - 0.004, D + 0.030, 0.018, 0.150, M["AidGreen"], 0.008, 0.014, (9, 3, 7), 6.0))
    o.append(cross((0, D + 0.0395, 0.086), "y", 0.096, M["White"], 0.0030))
    for s in (-1, 1):  # two bands over it, their buckles in front
        o.append(block("Band", s * 0.137 - 0.012, s * 0.137 + 0.012, D + 0.004, D + 0.012, 0.010, H - 0.030, M["Webbing"], 0.0016, 2))
        o.append(block("Buckle", s * 0.137 - 0.016, s * 0.137 + 0.016, D + 0.008, D + 0.020, 0.095, 0.122, M["Dark"], 0.002, 2))
    o.append(block("Zip", -W + 0.026, W - 0.026, -D + 0.020, D - 0.012, H + 0.004, H + 0.010, M["Dark"], 0.001))
    o.append(soft("RollA", -0.120, -0.010, -0.040, 0.038, H - 0.020, H + 0.020, M["White"], 0.004, 0.018, (6, 6, 4), 2.0))
    o.append(soft("RollB", 0.012, 0.118, -0.036, 0.040, H - 0.020, H + 0.016, M["White"], 0.004, 0.016, (6, 6, 4), 4.0))
    return o


def aidflap():
    M = K.M
    W, L = 0.172, 0.180
    o = [soft("Flap", -W, W, 0.0, L, -0.006, 0.022, M["AidGreen"], 0.012, 0.012, (12, 9, 2), 8.0)]
    o.append(cross((0, L / 2, 0.0335), "z", 0.115, M["White"], 0.0030))
    o.append(sweep("Handle", [(-0.075, 0.030, 0.026), (-0.070, 0.024, 0.052), (-0.030, 0.018, 0.070), (0.030, 0.018, 0.070), (0.070, 0.024, 0.052), (0.075, 0.030, 0.026)], [0.0085] * 6, M["Webbing"], 6))
    return o


def armor():
    """A plate vest, standing: 0.40 m tall, wide shoulders over a cut-in neck, pouches in front. A chest's outline."""
    M = K.M
    front = [(-0.150, 0.0), (0.150, 0.0), (0.158, 0.060), (0.158, 0.215), (0.138, 0.262), (0.128, 0.345), (0.112, 0.392), (0.074, 0.398), (0.062, 0.350), (0.034, 0.316), (-0.034, 0.316), (-0.062, 0.350), (-0.074, 0.398), (-0.112, 0.392), (-0.128, 0.345), (-0.138, 0.262), (-0.158, 0.215), (-0.158, 0.060)]
    o = []
    for y, puff in ((0.055, 0.020), (-0.055, -0.016)):
        p = yprism("Plate", front, y - 0.020, y + 0.020, M["Navy"], 0.012, 3)
        for v in p.data.vertices:  # bent round a chest
            v.co.y += (puff if puff > 0 else puff) * (1 - (v.co.x / 0.158) ** 2) * (0.6 + 0.4 * math.sin(math.pi * min(1, v.co.z / 0.39)))
        o.append(p)
    for s in (-1, 1):
        o.append(soft("Shoulder", s * 0.094 - 0.027, s * 0.094 + 0.027, -0.070, 0.074, 0.378, 0.410, M["Navy"], 0.006, 0.012, (3, 8, 2), s))
        o.append(soft("Side", s * 0.150 - 0.014, s * 0.150 + 0.014, -0.052, 0.052, 0.045, 0.165, M["CanvasDark"], 0.006, 0.010, (2, 6, 6), 3 + s))
    for z in (0.206, 0.236, 0.266):
        o.append(block("Web", -0.118, 0.118, 0.088, 0.0955, z - 0.0085, z + 0.0085, M["Webbing"], 0.0014))
    for i, x in enumerate((-0.088, 0.0, 0.088)):
        o.append(soft("Pouch", x - 0.038, x + 0.038, 0.080, 0.128, 0.022, 0.160, M["CanvasDark"], 0.006, 0.012, (4, 3, 6), i * 3.0))
        o.append(soft("PouchLid", x - 0.040, x + 0.040, 0.078, 0.134, 0.122, 0.172, M["CanvasDark"], 0.004, 0.010, (4, 3, 2), i * 5.0))
        o.append(block("PouchTab", x - 0.008, x + 0.008, 0.130, 0.1375, 0.098, 0.140, M["Webbing"], 0.0014))
    o.append(sweep("Drag", [(-0.030, -0.078, 0.310), (-0.028, -0.096, 0.350), (0.0, -0.100, 0.366), (0.028, -0.096, 0.350), (0.030, -0.078, 0.310)], [0.008] * 5, M["Webbing"], 6))
    return o


def rack():
    """A folding rack: two trestles of steel tube and two bars, 0.34 m tall. A gun lies in its rubber forks along x."""
    M = K.M
    o = []
    for s in (-1, 1):
        x = s * 0.17
        o.append(sweep("LegA", [(x, -0.130, 0.006), (x, 0.0, 0.250), (x, 0.030, 0.312)], [0.0085] * 3, M["PaintDark"], 8))
        o.append(sweep("LegB", [(x + 0.018 * s, 0.130, 0.006), (x + 0.018 * s, 0.0, 0.250), (x + 0.018 * s, -0.030, 0.312)], [0.0085] * 3, M["PaintDark"], 8))
        o.append(lathe("Bolt", [(x - 0.014, 0), (x - 0.014, 0.0095), (x + 0.032 * s + 0.0, 0.0095), (x + 0.032 * s, 0)] if s > 0 else [(x + 0.032 * s, 0), (x + 0.032 * s, 0.0095), (x + 0.014, 0.0095), (x + 0.014, 0)], M["Amber"], 10, (0, 0, 0.250), "x"))
        for y in (0.030, -0.030):
            o.append(lathe("Fork", [(0.300, 0), (0.300, 0.0125), (0.335, 0.0125), (0.340, 0.009), (0.340, 0)], M["Rubber"], 10, (x + (0.018 * s if y < 0 else 0), y, 0), "z"))
        for y in (-0.130, 0.130):
            o.append(lathe("Shoe", [(0.0, 0), (0.0, 0.0145), (0.012, 0.0125), (0.012, 0)], M["Rubber"], 10, (x + (0.018 * s if y > 0 else 0), y, 0), "z"))
    for y, z in ((-0.078, 0.100), (0.078, 0.100)):
        o.append(sweep("Bar", [(-0.17, y, z), (0.17, y, z)], [0.0065] * 2, M["Steel"], 8))
    return o


def crate():
    """The weapons crate: 0.86 m long, planks on a frame, rope at both ends, straw in it and a gun's shape under the straw."""
    M = K.M
    L, D, H = 0.430, 0.150, 0.200
    o = [block("Floor", -L, L, -D, D, 0.018, 0.034, M["Pine"], 0.001)]
    for s in (-1, 1):
        for i in range(3):  # three planks a side, none quite like the next
            z = 0.018 + i * 0.061
            o.append(block("Plank", -L, L, s * D - 0.009 + 0.0012 * ((i * 7) % 3 - 1), s * D + 0.009 + 0.0012 * ((i * 5) % 3 - 1), z + 0.001, z + 0.0595, M["Pine"], 0.0022, 2))
            o.append(block("EndPlank", s * L - 0.009, s * L + 0.009, -D + 0.009, D - 0.009, z + 0.001, z + 0.0595, M["Pine"], 0.0022, 2))
        for x in (-0.31, 0.0, 0.31):
            o.append(block("Batten", x - 0.026, x + 0.026, s * (D + 0.017) - 0.008, s * (D + 0.017) + 0.008, 0.012, H, M["PineDark"], 0.002, 2))
            for z in (0.045, 0.106, 0.168):
                for q in (-0.013, 0.013):
                    o.append(bolt((x + q, s * (D + 0.025), z), "y", s, 0.0042, 0.002, M["Steel"]))
        o.append(block("Cleat", s * (L + 0.017) - 0.008, s * (L + 0.017) + 0.008, -D + 0.020, D - 0.020, 0.112, 0.152, M["PineDark"], 0.002, 2))
        o.append(sweep("Rope", [(s * (L + 0.022), -0.070, 0.132), (s * (L + 0.044), -0.062, 0.120), (s * (L + 0.058), -0.030, 0.094), (s * (L + 0.060), 0.0, 0.086), (s * (L + 0.058), 0.030, 0.094), (s * (L + 0.044), 0.062, 0.120), (s * (L + 0.022), 0.070, 0.132)], [0.0085] * 7, M["Webbing"], 7))
        o.append(block("Skid", s * 0.30 - 0.034, s * 0.30 + 0.034, -D - 0.006, D + 0.006, 0.0, 0.020, M["PineDark"], 0.002, 2))
    o.append(soft("Straw", -L + 0.010, L - 0.010, -D + 0.010, D - 0.010, 0.060, 0.158, M["Straw"], 0.022, 0.020, (22, 9, 2), 2.0))
    o.append(sweep("Barrel", [(0.02, 0.012, 0.176), (0.360, 0.030, 0.172)], [0.011, 0.009], M["Dark"], 10))
    o.append(block("Body", -0.170, 0.050, -0.018, 0.026, 0.150, 0.198, M["Dark"], 0.004, 2))
    o.append(prism("Stock", [(-0.024, 0.146), (0.028, 0.146), (0.030, 0.194), (-0.020, 0.196)], 0.085, M["Walnut"], 0.006, 2, x=-0.255))
    return o


def cratelid():
    M = K.M
    L, D = 0.446, 0.340
    o = []
    for i in range(3):
        y = 0.002 + i * 0.1125
        o.append(block("Plank", -L, L, y + 0.001, y + 0.1105, 0.0 + 0.0014 * ((i * 7) % 3 - 1), 0.018 + 0.0014 * ((i * 5) % 3 - 1), M["Pine"], 0.0022, 2))
    for x in (-0.31, 0.31):
        o.append(block("Batten", x - 0.030, x + 0.030, 0.006, D - 0.008, 0.0175, 0.034, M["PineDark"], 0.002, 2))
        for y in (0.030, 0.085, 0.145, 0.200, 0.255, 0.310):
            o.append(bolt((x + 0.012 * (1 if int(y * 1000) % 2 else -1), y, 0.034), "z", 1, 0.0042, 0.002, M["Steel"]))
        o.append(block("Strap", x * 0.62 - 0.014, x * 0.62 + 0.014, -0.004, 0.090, 0.0175, 0.0215, M["Dark"], 0.0012))
    o.append(block("Hasp", -0.018, 0.018, D - 0.004, D + 0.004, -0.050, 0.014, M["Steel"], 0.0016, 2))
    return o


def coin():
    """A coin, 3.4 cm: a raised rim, a clover on both sides."""
    M = K.M
    o = [lathe("Coin", [(-0.0014, 0), (-0.0014, 0.0142), (-0.0020, 0.0150), (-0.0020, 0.0164), (-0.0013, 0.0170), (0.0013, 0.0170), (0.0020, 0.0164), (0.0020, 0.0150), (0.0014, 0.0142), (0.0014, 0)], M["Gold"], 28, axis="z")]
    for a in range(4):
        t = math.radians(45 + 90 * a)
        o.append(lathe("Leaf", [(-0.0021, 0), (-0.0021, 0.0030), (-0.0014, 0.0040), (0.0014, 0.0040), (0.0021, 0.0030), (0.0021, 0)], M["Gold"], 12, (0.0056 * math.cos(t), 0.0056 * math.sin(t), 0), "z"))
    return o


PARTS = {f.__name__: f for f in (mine, mineleg, minelamp, minebag, nade, nadetray, lull, lulllid, lullcrank, lulldrum, lullbird,
                                 ammo, ammolid, case, caselid, longcase, longlid, scope, aid, aidflap, armor, rack, crate, cratelid, coin)}
WEIGHT = {"longcase": 0.55, "longlid": 0.5, "crate": 0.62, "cratelid": 0.62, "coin": 1.6, "nade": 1.3, "minelamp": 0.8, "mine": 1.15, "rack": 0.7}
KEEP = {"coin": (0.4, 0.15), "minelamp": (0.5, 0.3), "ammo": (0.22, 0.05), "lull": (0.25, 0.05), "mineleg": (0.5, 0.25)}


def places():
    """Where each stands for the bake: apart from each other, so none shades the next; what belongs together, together."""
    T, R = Matrix.Translation, Matrix.Rotation
    out = []

    def at(i, *things):
        base = T((0.9 * (i % 4), 0.9 * (i // 4), 0))
        out.extend((n, base @ m) for n, m in things)
    at(0, ("mine", T((0, 0, 0.055))), ("mineleg", T((-0.070, -0.003, 0.052))), ("minelamp", T((0, 0.0, 0.3))))
    at(1, ("minebag", T((0, 0, 0))))
    at(2, ("nade", T((0, 0.0, 0.2))))
    at(3, ("nadetray", T((0, 0, 0))))
    at(4, ("lull", T((0, 0, 0))), ("lulllid", T((0, -0.09, 0.115)) @ R(math.radians(105), 4, "X")), ("lullcrank", T((0.130, -0.034, 0.080))), ("lulldrum", T((0, -0.034, 0.082))), ("lullbird", T((0.052, 0, 0.108))))
    at(5, ("ammo", T((0, 0, 0))), ("ammolid", T((0, -0.156, 0.171)) @ R(math.radians(100), 4, "X")))
    at(6, ("case", T((0, 0, 0))), ("caselid", T((0, -0.129, 0.072)) @ R(math.radians(100), 4, "X")))
    at(7, ("scope", T((0, 0, 0.35))))
    at(8, ("aid", T((0, 0, 0))), ("aidflap", T((0, -0.090, 0.212)) @ R(math.radians(115), 4, "X")))
    at(9, ("armor", T((0, 0, 0))))
    at(10, ("rack", T((0, 0, 0))))
    at(11, ("coin", T((0, 0, 0.2))))
    out.append(("longcase", T((2.2, 3.2, 0))))
    out.append(("longlid", T((2.2, 3.2 - 0.154, 0.080)) @ R(math.radians(100), 4, "X")))
    out.append(("crate", T((0.6, 3.2, 0))))
    out.append(("cratelid", T((0.6, 3.2 - 0.165, 0.202)) @ R(math.radians(105), 4, "X")))
    return out


def previews():
    T, R = Matrix.Translation, Matrix.Rotation
    X90 = R(math.radians(90), 4, "Z")

    def shut(x, y=0.0, s=1.0, only=None):
        b = T((x, y, 0)) @ Matrix.Scale(s, 4)
        sets = {
            "ammo": [("ammo", b), ("ammolid", b @ T((0, -0.156, 0.171)))],
            "aid": [("aid", b), ("aidflap", b @ T((0, -0.090, 0.212)))],
            "scope": [("case", b), ("caselid", b @ T((0, -0.129, 0.072)) @ R(math.radians(105), 4, "X")), ("scope", b @ T((0, 0, 0.092)) @ X90)],
            "armor": [("armor", b)],
            "nades": [("nadetray", b)] + [("nade", b @ T((d, 0, 0.098)) @ R(d * 4, 4, "Z")) for d in (-0.09, 0.0, 0.09)],
            "crate": [("crate", b), ("cratelid", b @ T((0, -0.165, 0.202)))],
            "mine": [("mine", b @ T((0, 0, 0.055)))] + [("mineleg", b @ T((s_ * 0.070, -0.003, 0.052))) for s_ in (-1, 1)] + [("minelamp", b @ T((0, -0.034, 0.151)))],
            "minebag": [("minebag", b)], "rack": [("rack", b)],
            "lull": [("lull", b), ("lulllid", b @ T((0, -0.09, 0.115)) @ R(math.radians(105), 4, "X")), ("lullcrank", b @ T((0.130, -0.034, 0.080))), ("lulldrum", b @ T((0, -0.034, 0.082))), ("lullbird", b @ T((0.052, 0, 0.108)))],
        }
        return sets[only]
    row1 = shut(-0.75, only="ammo") + shut(-0.25, only="aid") + shut(0.30, only="scope") + shut(0.85, only="armor")
    row2 = shut(-0.75, only="nades") + shut(0.05, only="crate") + shut(0.85, only="mine") + shut(0.88, -0.30, only="minebag")
    row3 = shut(-0.45, only="lull") + shut(0.15, only="rack") + [("coin", T((0.55, 0, 0.03)) @ R(1.2, 4, "X")), ("nade", T((-0.05, 0.25, 0.05)))]
    return {"field1": {"stand": [(row1, 0, (0, 0, 0))], "draft": 1, "shots": [((0.25, 1.75, 0.95), (0.03, 0, 0.14), 34), ((-0.5, 0.95, 0.55), (-0.5, 0, 0.12), 34)]},
            "field2": {"stand": [(row2, 0, (0, 0, 0))], "draft": 1, "shots": [((0.25, 1.75, 0.95), (0.03, 0, 0.12), 34), ((0.95, 0.70, 0.45), (0.86, 0, 0.09), 45)]},
            "field3": {"stand": [(row3, 0, (0, 0, 0))], "draft": 1, "shots": [((0.0, 1.35, 0.85), (-0.05, 0, 0.12), 38), ((-0.40, 0.55, 0.48), (-0.45, 0, 0.09), 45)]}}
