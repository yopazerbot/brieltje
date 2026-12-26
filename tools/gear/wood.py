"""The rows of stakes of the Zombies game, part by part (tools/gear.py bakes and writes them, with `--set wood`): split and
hewn wood, rope, earth and stones. Six poles, no two alike; a row takes five of them, turned and mixed by its own number
(web/src/world/stakesView.ts), so everybody sees the same row.

Frame of every part, in Blender: metres, +z along the wood:
  pole0..pole5   the ground where it goes in, up to its point (1.02 to 1.15 m; 0.16 m more goes into the earth)
  stump0, stump1 the lower half of a broken pole, its foot as a pole's     top0, top1  the upper half, the break at the origin
  rail0, rail1   half a rail: from the row's middle out along +x, 1.06 m (rail1 bent the other way, for the other half)
  prop           a short pole behind the row, from the rail (origin) down -z, 0.72 m
  lash0, lash1   rope round a crossing: the upright along z, the rail along x behind it, loose ends
  tie            rope round a bundle, its axis along z
  mound0, mound1 earth pushed up round a foot, small stones in it            block  a split log with wedges, for a hard floor
  piece0, piece1 what flies off: a length of pole broken at both ends       chip0, chip1  splinters
  rag            a strip of cloth on a point (the point at the origin)
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

import heavykit as K
from heavykit import block, sweep
from blender_kit import math_, mix, mixf, node, smooth, srgb
from look import OUT, _noise, _open, surf

CENTRES = {}  # what wood() made last under a name: where its heart is at a height
RAIL_R = 0.040
TIED = 0.51  # how far up a pole the rail crosses it: RAIL_Y / cos(LEAN)
SPLIT = 0.50  # how far up a pole it breaks


def materials():
    return {
        "Pole": polewood(),
        "Fresh": surf("Fresh", "#dcc08a", 0.72, 0.0, under=("#ecd9ad", 0.7, 0.0), wear=0.3, chips=0.2, scratch=0.3, dust=0.05, grime=0.35, vary=0.10, wood=("#b98f54", 90.0), grain=(420.0, 0.4), edge_r=0.003),
        "Rope": surf("Rope", "#a68f63", 0.95, 0.0, under=("#c7b388", 0.95, 0.0), wear=0.4, chips=0.0, scratch=0.0, dust=0.3, grime=0.9, vary=0.2, cloth=1500.0, grain=(700.0, 0.6), edge_r=0.002),
        "Earth": surf("Earth", "#453a29", 0.97, 0.0, under=("#453a29", 0.97, 0.0), wear=0.0, chips=0.0, scratch=0.0, dust=0.0, grime=0.5, vary=0.12, grain=(120.0, 5.0)),
        "Stone": surf("Stone", "#857d6c", 0.86, 0.0, under=("#a9a28f", 0.8, 0.0), wear=0.3, chips=0.4, scratch=0.1, dust=0.4, grime=0.8, vary=0.25, grain=(260.0, 0.8)),
        "Cloth": surf("Cloth", "#59636b", 0.94, 0.0, under=("#8d959b", 0.95, 0.0), wear=0.4, chips=0.0, scratch=0.0, dust=0.4, grime=0.9, vary=0.25, cloth=900.0, grain=(300.0, 0.3)),
    }


def polewood():
    """A young tree's wood, by two things each corner carries: `own` (where it was in the straight tree, so the grain runs
    along the wood however it lies) and `kind` (red: bark, blue: fresh cut; the rest is hewn wood that has stood a while).
    Where one meets the other the border is as ragged as bark is."""
    m = bpy.data.materials.new("Pole")
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    own, kind = nt.nodes.new("ShaderNodeAttribute"), nt.nodes.new("ShaderNodeAttribute")
    own.attribute_name, kind.attribute_name = "own", "kind"
    pos = own.outputs["Vector"]
    rgb = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(kind.outputs["Color"], rgb.inputs["Color"])
    big, mid, fine = _noise(nt, pos, 7.0, 3.0), _noise(nt, pos, 48.0, 5.0), _noise(nt, pos, 190.0, 3.0)
    along = _noise(nt, pos, 1.0, 5.0, (85.0, 85.0, 5.0))       # the grain
    split = _noise(nt, pos, 1.0, 4.0, (60.0, 60.0, 11.0))      # the bark's furrows
    ragged = math_(nt, "ADD", math_(nt, "MULTIPLY", math_(nt, "SUBTRACT", split, 0.5), 1.5), math_(nt, "MULTIPLY", math_(nt, "SUBTRACT", fine, 0.5), 0.5))
    bark = smooth(nt, math_(nt, "ADD", rgb.outputs["Red"], ragged), 0.46, 0.54)
    fresh = smooth(nt, math_(nt, "ADD", rgb.outputs["Blue"], math_(nt, "MULTIPLY", math_(nt, "SUBTRACT", along, 0.5), 0.9)), 0.42, 0.62)
    # `tone`: 0 a pale young tree split this week, 0.5 one that lay a season, 1 an old grey one, lichen on its bark.
    tone, streak = rgb.outputs["Green"], smooth(nt, along, 0.40, 0.66)
    young, lain = smooth(nt, tone, 0.0, 0.5), smooth(nt, tone, 0.5, 1.0)
    hewn = mix(nt, srgb("#b8a684"), srgb("#8c7852"), streak)
    hewn = mix(nt, hewn, mix(nt, srgb("#998468"), srgb("#63523a"), streak), young)
    hewn = mix(nt, hewn, mix(nt, srgb("#8f897c"), srgb("#5d574d"), streak), lain)
    hewn = mix(nt, hewn, srgb("#8d8271"), math_(nt, "MULTIPLY", smooth(nt, big, 0.42, 0.68), 0.5))  # greyed where it stood in the weather
    pale = mix(nt, srgb("#e0cfab"), srgb("#b3986c"), smooth(nt, along, 0.44, 0.72))
    skin = mix(nt, srgb("#77604a"), srgb("#2c221a"), smooth(nt, split, 0.42, 0.60))
    skin = mix(nt, skin, mix(nt, srgb("#7d766b"), srgb("#38332d"), smooth(nt, split, 0.42, 0.60)), lain)
    skin = mix(nt, skin, mix(nt, srgb("#8c8272"), srgb("#97a083"), lain), math_(nt, "MULTIPLY", smooth(nt, mid, 0.52, 0.70), mixf(nt, 0.45, 0.75, lain)))
    c = mix(nt, mix(nt, hewn, pale, fresh), skin, bark)
    r = mixf(nt, mixf(nt, 0.80, 0.70, fresh), 0.94, bark)
    shut = math_(nt, "SUBTRACT", 1.0, smooth(nt, _open(nt, 0.02), 0.35, 0.9))
    c = mix(nt, c, srgb("#2b2118"), math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", shut, smooth(nt, mid, 0.25, 0.6)), 0.6))
    height = math_(nt, "ADD", math_(nt, "MULTIPLY", along, 1.1), math_(nt, "MULTIPLY", fine, 0.35))
    furrow = math_(nt, "SUBTRACT", 3.4, math_(nt, "MULTIPLY", smooth(nt, split, 0.36, 0.64), 2.8))
    height = mixf(nt, height, furrow, bark)
    b = node(nt, "ShaderNodeBump", Strength=0.7, Distance=0.0011)
    nt.links.new(height, b.inputs["Height"])
    nt.links.new(b.outputs["Normal"], p.inputs["Normal"])
    nt.links.new(c, p.inputs["Base Color"])
    nt.links.new(r, p.inputs["Roughness"])
    OUT["Pole"] = {"color": c, "rough": r, "metal": 0.0}
    return m


def n1(x, seed):
    return noise.noise(Vector((x, seed * 7.31, seed * 1.7)))


def wood(name, z0, z1, seed, r0, r1, bend=0.02, bark=0.5, point=None, flat=None, facets=3, knots=2, ends=("cut", "cut"), sides=13, step=0.042, ragged=0.05, pins=(), tone=0.45):
    """A length of a young tree from z0 to z1: radius r0 to r1, bent, with knots and the flats an axe left. `point`: the
    length of its hewn point at z1. `flat`: how far from its heart it was split, along its whole length. `ends`: 'cut'
    or 'torn' for z0 and z1. `bark`: how much of it is left on. `pins`: where along it its heart lies on the axis (where
    it is tied); between two it bends its own way."""
    rnd = np.random.RandomState(seed * 97 + 5)
    top = z1
    zs = [z0]
    while zs[-1] < top - 1e-6:
        near_end = point and zs[-1] > top - point - 0.02
        zs.append(min(top, zs[-1] + (step * 0.62 if near_end else step)))
    if top - zs[-2] < 0.012:
        zs.pop(-2)
    L = z1 - z0
    phase = rnd.uniform(0, 6.28)
    kn = [(rnd.uniform(z0 + 0.15 * L, z1 - 0.35 * L), rnd.uniform(0, 6.28), rnd.uniform(0.004, 0.009)) for _ in range(knots)]
    fs = [(rnd.uniform(z0 + 0.1 * L, z1 - 0.2 * L), rnd.uniform(0, 6.28), rnd.uniform(0.06, 0.14), rnd.uniform(0.74, 0.88)) for _ in range(facets)]
    cuts = []
    if point:
        k = 5 + seed % 2
        for i in range(k):
            cuts.append((2 * math.pi * i / k + rnd.uniform(-0.25, 0.25), rnd.uniform(0.80, 1.12)))
    split_a = rnd.uniform(0, 6.28)
    way = rnd.uniform(0, 6.28)

    def heart(z):
        t = (z - z0) / L
        c = Vector((bend * math.sin(math.pi * (0.15 + 0.95 * t) + phase), 0.7 * bend * math.sin(1.7 * math.pi * t + phase * 2), 0))
        return c

    def centre(z):
        c = heart(z)
        if len(pins) < 2:
            c -= heart(pins[0] if pins else z0)
        else:
            k = max(0, min(len(pins) - 2, sum(1 for q in pins if q <= z) - 1))
            u = (z - pins[k]) / (pins[k + 1] - pins[k])
            c -= heart(pins[k]) * (1 - u) + heart(pins[k + 1]) * u
            c += Vector((math.cos(way + k * 2.2), math.sin(way + k * 2.2), 0)) * 0.55 * bend * math.sin(math.pi * u)
        c.z = z
        return c
    bm = bmesh.new()
    kinds = []
    rings = []
    for j, z in enumerate(zs):
        t = (z - z0) / L
        c = centre(z)
        ring, kind = [], []
        for i in range(sides):
            a = 2 * math.pi * i / sides
            r = r0 + (r1 - r0) * t
            r *= 1 + 0.10 * noise.noise(Vector((math.cos(a) * 1.4 + seed, math.sin(a) * 1.4, z * 5)))
            what = 0 if noise.noise(Vector((math.cos(a) * 0.9 + seed * 3.1, math.sin(a) * 0.9, z * 2.4))) * 0.5 + 0.5 < bark else 1
            for kz, ka, kh in kn:
                da = math.atan2(math.sin(a - ka), math.cos(a - ka))
                r += kh * 1.6 * math.exp(-((z - kz) / 0.022) ** 2 - (da / 0.45) ** 2)
            if what == 0:
                r += 0.0024
            if flat is not None:
                ca = math.cos(a - split_a)
                if ca > 0.05 and flat / ca < r:
                    r, what = flat / ca * (1 + 0.03 * n1(z * 22 + a, seed)), 1
            for fz, fa, fl, fd in fs:
                ca = math.cos(a - fa)
                d = fd * (r0 + (r1 - r0) * t) + 0.012 * ((z - fz) / fl) ** 2
                if ca > 0.3 and abs(z - fz) < fl and d / ca < r:
                    r, what = d / ca, 1
            if point:
                for ca_, k_ in cuts:
                    ca = math.cos(a - ca_)
                    d = 0.0016 + (top - z) * (r1 / point) * k_
                    if ca > 0.12 and d / ca < r:
                        r, what = d / ca, 2
            zz = z
            if (j == 0 and ends[0] == "torn") or (j == len(zs) - 1 and ends[1] == "torn"):
                up = 1 if j else -1
                zz += up * ragged * (0.5 + 0.9 * noise.noise(Vector((math.cos(a) * 2.6 + seed, math.sin(a) * 2.6, 3.3)))) + up * (ragged * 0.55 if (i * 7 + seed) % 4 == 0 else 0)
                what = 2
            ring.append(bm.verts.new((c.x + r * math.cos(a), c.y + r * math.sin(a), zz)))
            kind.append(what)
        rings.append(ring)
        kinds.append(kind)
    tint, own = [], []
    for ring, kind, z in zip(rings, kinds, zs):
        for v, k in zip(ring, kind):
            tint.append((1.0 if k == 0 else 0.0, tone, 1.0 if k == 2 else 0.0, 1.0))
            own.append((v.co.x + seed * 1.7, v.co.y - seed * 0.9, v.co.z + seed * 0.31))
    for j in range(len(rings) - 1):
        for i in range(sides):
            k = (i + 1) % sides
            bm.faces.new((rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]))
    for ring, end, flip in ((rings[0], ends[0], True), (rings[-1], ends[1], False)):
        mid = sum((v.co for v in ring), Vector()) / sides
        if end == "torn":
            mid.z += (0.030 if flip else -0.030)
        m = bm.verts.new(mid)
        tint.append((0.0, tone, 1.0, 1.0))
        own.append((mid.x + seed * 1.7, mid.y - seed * 0.9, mid.z + seed * 0.31))
        for i in range(sides):
            k = (i + 1) % sides
            bm.faces.new((ring[k], ring[i], m) if flip else (ring[i], ring[k], m))
    o = K.mesh_obj(name, bm, [K.M["Pole"]])
    o.data.attributes.new("kind", "FLOAT_COLOR", "POINT").data.foreach_set("color", [q for t4 in tint for q in t4])
    o.data.attributes.new("own", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", [q for t3 in own for q in t3])
    CENTRES[name] = centre
    return K.shade(o, 33)


POLES = [dict(L=1.13, r0=0.046, r1=0.034, bend=0.020, bark=0.62, flat=None, facets=2, knots=3, tone=0.30), dict(L=1.06, r0=0.050, r1=0.040, bend=0.012, bark=0.30, flat=0.020, facets=1, knots=1, tone=0.00),
         dict(L=1.15, r0=0.040, r1=0.030, bend=0.032, bark=0.75, flat=None, facets=2, knots=4, tone=1.00), dict(L=1.03, r0=0.053, r1=0.043, bend=0.010, bark=0.12, flat=None, facets=6, knots=1, tone=0.12),
         dict(L=1.10, r0=0.044, r1=0.036, bend=0.024, bark=0.50, flat=0.024, facets=2, knots=2, tone=0.62), dict(L=1.08, r0=0.048, r1=0.035, bend=0.028, bark=0.40, flat=None, facets=4, knots=3, tone=0.48)]


def pole(i):
    p = POLES[i]
    return lambda: [wood(f"Pole{i}", -0.16, p["L"], i + 1, p["r0"], p["r1"], p["bend"], p["bark"], 0.21 + 0.03 * (i % 3), p["flat"], p["facets"], p["knots"], pins=(TIED,), tone=p["tone"])]


def splinter(at, r, long_, seed, n=5, up=1):
    """Long splinters standing out of a break."""
    rnd = np.random.RandomState(seed)
    o = []
    for i in range(n):
        a = 2 * math.pi * i / n + rnd.uniform(-0.4, 0.4)
        q = Vector((math.cos(a), math.sin(a), 0)) * r * rnd.uniform(0.35, 0.95)
        lean = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(0.0, 0.35)
        h = long_ * rnd.uniform(0.4, 1.0)
        b = Vector(at) + q
        o.append(sweep("Splinter", [b - Vector((0, 0, 0.02 * up)), b + (Vector((0, 0, up)) + lean * 0.4) * h * 0.55, b + (Vector((0, 0, up)) + lean) * h], [0.0062, 0.0044, 0.0006], K.M["Fresh"], 4))
    return o


def stump(i):
    p = POLES[i * 2 + 1]
    return lambda: [wood(f"Stump{i}", -0.16, SPLIT, i + 11, p["r0"], p["r0"] * 0.92, 0.010, p["bark"], None, None, 2, 2, ("cut", "torn"), tone=p["tone"])] + splinter((0, 0, SPLIT - 0.01), 0.036, 0.13, i + 3)


def top(i):
    p = POLES[i * 2 + 1]
    return lambda: [wood(f"Top{i}", 0.0, p["L"] - SPLIT, i + 21, p["r0"] * 0.92, p["r1"], 0.012, p["bark"], 0.23, None, 2, 1, ("torn", "cut"), tone=p["tone"])] + splinter((0, 0, 0.012), 0.032, 0.09, i + 7, 4, -1)


def rail(i):
    def make():
        o = wood(f"Rail{i}", -0.02, 1.06, 31 + i, RAIL_R, 0.031 + 0.004 * i, 0.030 if i else -0.030, 0.66, None, None, 2, 2, ("torn", "cut"), 12, 0.05, 0.012, pins=(0.0, 0.45, 0.9), tone=0.70)
        parts = [o]
        for z, a in ((0.33, 2.0 + i), (0.70, 4.4 - i), (0.93, 0.7 + i)):  # stubs of branches, cut off slanting
            s = wood("Stub", 0.0, 0.060 + 0.022 * ((i + int(z * 10)) % 3), 41 + i + int(z * 10), 0.015, 0.0115, 0.002, 0.8, None, None, 0, 0, ("cut", "cut"), 7, 0.03, tone=0.70)
            h = CENTRES[f"Rail{i}"](z)
            s.data.transform(Matrix.Translation((h.x + 0.022 * math.cos(a), h.y + 0.022 * math.sin(a), z)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.radians(52), 4, "Y"))
            parts.append(s)
        for q in parts:  # along +x
            q.data.transform(Matrix.Rotation(math.radians(90), 4, "Y"))
        return parts
    return make


def prop():
    o = wood("Prop", -0.72, 0.05, 51, 0.029, 0.026, 0.014, 0.45, None, 0.016, 2, 2, ("cut", "cut"), 10, 0.06)
    return [o]


def loops(d, r_up, r_rail, off, turns, seed, dia=0.0085):
    """Rope laid `turns` times round two crossing rounds, across the diagonal `d` (1 or -1): tight ovals beside each other."""
    rnd = np.random.RandomState(seed)
    out = []
    along = Vector((d, 0, 1)).normalized()      # the diagonal the turns lie beside each other along
    across = Vector((-d, 0, 1)).normalized()
    n = 13
    pts = []
    for t in range(turns):
        s = (t - (turns - 1) / 2) * dia * 1.12 + rnd.uniform(-0.0012, 0.0012)
        for i in range(n):
            a = 2 * math.pi * i / n
            k = s + dia * 1.12 * (i / n) * (0.9 if t < turns - 1 else 0.0)
            w = (r_up * 1.25 + dia / 2) * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a))
            h = (off / 2 + r_up + dia / 2 - 0.001) * math.copysign(abs(math.sin(a)) ** 0.75, math.sin(a))
            pts.append(across * w + along * k + Vector((0, h + (off / 2), 0)))
    out.append(sweep("Turns", pts, [dia / 2] * len(pts), K.M["Rope"], 5))
    return out


def lash(i):
    def make():
        off = 0.084  # the rail's heart behind the pole's
        o = loops(1, 0.0495, RAIL_R, off, 3, i + 1) + loops(-1, 0.0515, RAIL_R, off, 3, i + 5)
        # Twice round between the two, and the ends hanging.
        rnd = np.random.RandomState(i + 9)
        pts = [Vector((0.052 * math.cos(a), off / 2 + 0.004 * math.sin(3 * a), 0.052 * math.sin(a))) for a in np.linspace(0.3, 0.3 + 4 * math.pi, 22)]
        o.append(sweep("Frap", pts, [0.0040] * len(pts), K.M["Rope"], 5))
        for s, long_ in ((-1, 0.15 + 0.05 * i), (1, 0.10)):
            x = s * 0.048
            p = [Vector((x, -0.034, -0.030)), Vector((x * 1.25, -0.058, -0.045)), Vector((x * 1.35, -0.060, -0.045 - long_ * 0.5)), Vector((x * (1.2 + 0.3 * rnd.rand()), -0.056, -0.045 - long_))]
            o.append(sweep("End", p, [0.0043, 0.0043, 0.0043, 0.0062], K.M["Rope"], 5))
        return o
    return make


def tie():
    pts = [Vector((0.082 * math.cos(a), 0.066 * math.sin(a), 0.0044 * a / (2 * math.pi) * 2 - 0.012)) for a in np.linspace(0, 6 * math.pi, 46)]
    o = [sweep("Tie", pts, [0.0048] * len(pts), K.M["Rope"], 5)]
    o.append(sweep("Knot", [(0.082, 0.0, -0.014), (0.098, 0.012, 0.004), (0.090, 0.018, 0.014), (0.080, 0.004, 0.012), (0.094, -0.010, 0.0), (0.104, -0.018, -0.030), (0.100, -0.022, -0.090)], [0.0066, 0.0066, 0.006, 0.006, 0.006, 0.005, 0.0062], K.M["Rope"], 5))
    return o


def mound(i):
    def make():
        rnd = np.random.RandomState(i + 61)
        bm = bmesh.new()
        n, m = 13, 5
        rings = []
        for j in range(m):
            t = j / (m - 1)
            ring = []
            for k in range(n):
                a = 2 * math.pi * k / n
                r = (0.048 + 0.115 * t) * (1 + 0.24 * noise.noise(Vector((math.cos(a) * 1.6 + i * 5, math.sin(a) * 1.6, t))))
                z = 0.050 * (1 - t) ** 0.8 * (1 + 0.5 * noise.noise(Vector((math.cos(a) * 2 + i * 3, math.sin(a) * 2, t * 3 + 1)))) - 0.028 * t ** 2 + 0.004
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
            rings.append(ring)
        for j in range(m - 1):
            for k in range(n):
                q = (k + 1) % n
                bm.faces.new((rings[j][q], rings[j][k], rings[j + 1][k], rings[j + 1][q]))
        top_ = bm.verts.new((0, 0, 0.040))
        for k in range(n):
            bm.faces.new((rings[0][k], rings[0][(k + 1) % n], top_))
        o = [K.shade(K.mesh_obj("Mound", bm, [K.M["Earth"]]), 50)]
        for s in range(9):
            a, d, big = rnd.uniform(0, 6.28), rnd.uniform(0.085, 0.165), rnd.uniform(0.009, 0.024)
            bs = bmesh.new()
            bmesh.ops.create_icosphere(bs, subdivisions=1, radius=1.0)
            for v in bs.verts:
                v.co = Vector((v.co.x * big * rnd.uniform(0.9, 1.3), v.co.y * big * rnd.uniform(0.8, 1.1), v.co.z * big * 0.62))
            w = K.mesh_obj("Stone", bs, [K.M["Stone"] if s % 3 else K.M["Earth"]])
            w.data.transform(Matrix.Translation((d * math.cos(a), d * math.sin(a), 0.006 + 0.004 * (s % 2))) @ Matrix.Rotation(rnd.uniform(0, 3), 4, "Z"))
            o.append(K.shade(w, 25))
        return o
    return make


def foot_block():
    """A half log, 0.36 m along y, flat side down, with a notch the pole stands in and a wedge knocked in on each side."""
    o = wood("Log", -0.17, 0.19, 71, 0.082, 0.078, 0.004, 0.72, None, None, 0, 1, ("cut", "cut"), 16, 0.06)
    o.data.transform(Matrix.Rotation(math.radians(-90), 4, "X"))
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -1), clear_outer=True)
    bm.to_mesh(o.data)
    bm.free()
    parts = [o]
    for s, tilt in ((-1, 0.42), (1, -0.30)):
        w = K.prism("Wedge", [(-0.016, -0.03), (0.016, -0.03), (0.030, 0.070), (-0.006, 0.074)], 0.022, K.M["Fresh"], 0.002, 1)
        w.data.transform(Matrix.Translation((0.004 * s, s * 0.062 + 0.012, 0.070)) @ Matrix.Rotation(tilt, 4, "X"))
        parts.append(w)
    return parts


def piece(i):
    return lambda: [wood(f"Piece{i}", -0.13 - 0.05 * i, 0.12 + 0.04 * i, 81 + i, 0.043, 0.040, 0.006, 0.5, None, 0.020 if i else None, 1, 1, ("torn", "torn"), 10, 0.06, 0.07)]


def chip(i):
    def make():
        L = 0.075 + 0.05 * i
        return [sweep("Chip", [(0, 0, -L), (0.004, 0.002, -L * 0.3), (0.002, 0.004, L * 0.4), (-0.003, 0.0, L)], [0.0012, 0.0085 + 0.003 * i, 0.0070, 0.0008], K.M["Fresh"], 4)]
    return make


def rag():
    bm = bmesh.new()
    nx, nz = 4, 8
    g = [[None] * (nz + 1) for _ in range(nx + 1)]
    for i in range(nx + 1):
        for j in range(nz + 1):
            u, v = i / nx - 0.5, j / nz
            w = 0.085 * (1 - 0.35 * v) * (1 + 0.3 * n1(v * 5 + i, 3))
            g[i][j] = bm.verts.new((u * w, 0.030 * math.sin(3.0 * u + 4 * v) + 0.012 * math.cos(9 * u), 0.030 - 0.20 * v * (1 - 0.35 * abs(n1(i * 1.7, 5))) + 0.022 * (0.25 - u * u) * 4 * (1 - v)))
    for i in range(nx):
        for j in range(nz):
            bm.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]))
    o = K.mesh_obj("Rag", bm, [K.M["Cloth"]])
    K.apply_mod(o, "SOLIDIFY", thickness=0.0022, offset=0)
    return [K.shade(o, 60)]


PARTS = {**{f"pole{i}": pole(i) for i in range(6)}, "stump0": stump(0), "stump1": stump(1), "top0": top(0), "top1": top(1), "rail0": rail(0), "rail1": rail(1), "prop": prop,
         "lash0": lash(0), "lash1": lash(1), "tie": tie, "mound0": mound(0), "mound1": mound(1), "block": foot_block, "piece0": piece(0), "piece1": piece(1), "chip0": chip(0), "chip1": chip(1), "rag": rag}
WEIGHT = {"chip0": 0.7, "chip1": 0.7, "piece0": 0.8, "piece1": 0.8, "tie": 0.8, "lash0": 1.1, "lash1": 1.1}
KEEP = {**{f"pole{i}": (0.22, 0.055) for i in range(6)}, "rail0": (0.18, 0.05), "rail1": (0.18, 0.05), "prop": (0.25, 0.09), "lash0": (0.22, 0.05), "lash1": (0.22, 0.05), "tie": (0.25, 0.08), "mound0": (0.3, 0.1), "mound1": (0.3, 0.1),
        "stump0": (0.25, 0.07), "stump1": (0.25, 0.07), "top0": (0.25, 0.07), "top1": (0.25, 0.07), "chip0": (0.6, 0.4), "chip1": (0.6, 0.4), "rag": (0.4, 0.15)}


def places():
    return [(name, Matrix.Translation((0.7 * (i % 6) - (0.5 if name.startswith("rail") else 0), 0.9 * (i // 6), 0.9 if name in ("prop", "lash0", "lash1", "top0", "top1", "tie", "piece0", "piece1", "chip0", "chip1", "rag", "rail0", "rail1") else 0.0))) for i, name in enumerate(PARTS)]


LEAN, FOOT, RAIL_Y = 0.6, 0.15, 0.42


def row(hard=False, lod=0):
    """A whole row, as the game builds it (front to +y)."""
    T, R = Matrix.Translation, Matrix.Rotation
    out = []
    back = FOOT - math.tan(LEAN) * RAIL_Y
    for i, k in enumerate((0, 3, 2, 1, 5)):
        x = -0.9 + 0.45 * i
        f = T((x, -FOOT, 0)) @ R(-LEAN + 0.05 * ((i * 7) % 3 - 1), 4, "X") @ R(1.3 * i, 4, "Z")
        out.append((f"pole{k}", f))
        out.append(("block" if hard else f"mound{i % 2}", T((x, -FOOT, 0)) @ R(0.0 if hard else 1.1 * i, 4, "Z")))
        c = T((x, -FOOT, 0)) @ R(-LEAN, 4, "X") @ T((0, 0, RAIL_Y / math.cos(LEAN)))
        out.append((f"lash{i % 2}", c @ R(math.pi, 4, "Z")))
    c = T((0, -back, RAIL_Y)) @ R(-LEAN, 4, "X") @ T((0, -0.084, 0))
    out += [("rail0", c), ("rail1", c @ R(math.pi, 4, "Z"))]
    for s in (-1, 1):
        out.append(("prop", T((s * 0.55, -back - 0.06, RAIL_Y)) @ R(-0.62, 4, "X")))
    return out


def previews():
    T, R = Matrix.Translation, Matrix.Rotation
    lay = [(f"pole{i}", T((-0.9 + 0.13 * i, 0.0, 0.0))) for i in range(6)] + [("stump0", T((0.0, 0, 0))), ("top0", T((0.18, 0, 0.12))), ("block", T((0.45, 0, 0))), ("mound0", T((0.8, 0, 0))), ("lash0", T((0.42, 0, 0.45))), ("rag", T((0.6, 0, 0.45))), ("piece0", T((0.72, 0, 0.5))), ("chip1", T((0.85, 0, 0.5)))]
    b = T((0.0, 0.5, 0.10)) @ R(math.radians(90), 4, "Y") @ T((0, 0, -0.5))
    bundle = [(f"pole{k}", b @ T((x, y, 0)) @ R(k * 1.1, 4, "Z")) for k, x, y in ((0, 0.040, 0.040), (3, 0.040, -0.046), (2, -0.040, 0.0), (5, -0.034, 0.080))]
    bundle += [("tie", b @ T((0.0, 0.02, z))) for z in (0.12, 0.66)]
    return {"wood1": {"stand": [(row(), 0, (0, 0, 0))], "draft": 2, "shots": [((1.1, 2.0, 1.1), (0, 0, 0.36), 34), ((-0.95, -1.7, 1.0), (0, 0, 0.36), 34), ((-0.25, 0.75, 0.75), (-0.40, 0.05, 0.42), 45)]},
            "wood2": {"stand": [(lay, 0, (0, 0, 0)), (bundle, 0, (0, 0, 0))], "draft": 1, "shots": [((0.1, 2.3, 0.9), (0, 0, 0.42), 34), ((-0.55, 1.2, 1.15), (-0.5, 0, 0.75), 45)]},
            "wood3": {"stand": [(row(True), 0, (0, 0, 0)), (row(), 1, (-2.6, -1.5, 0)), (row(), 2, (2.6, -1.5, 0))], "draft": 0, "shots": [((0.6, 2.9, 1.2), (0, -0.4, 0.3), 30)]}}
