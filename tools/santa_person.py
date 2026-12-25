"""Santa seen close by, as a real-looking person: the figure of tools/santa.py stays for further off, Low and phones.

    blender -b -P tools/santa_person.py -- [--pack tools/.bin/mpfb_pack/data] [--out web/public/models/santa_person.glb]

Made as the villagers near the eye are (tools/crowd.py, whose person, fit, build and write it borrows): an old man of
MPFB with a photographed skin, eyes and hair (MakeHuman system assets, CC0), laid on Santa's own skeleton in
web/public/models/santa.glb, so every one of his clips moves him. Made round him here:
- a kinder face than the default one: the corners of the mouth up, fuller cheeks, the brows raised in the middle;
- a full white beard and moustache of hair cards (the pack's own pale locks), growing out of the jaw and the lip and
  lying on the chest;
- a red coat to the middle of the thighs over the pack's folded jumper and trousers, fur at the hem, the cuffs, the
  collar and down the front, a belt with a buckle, boots with fur tops, round spectacles, and a pointed hat with a fur
  brim that falls to one side with a bobble. Fur is a soft body with thousands of short hairs standing out of it.
No pictures of its own: it reads the crowd's stack (tools/crowd_maps.py). web/src/world/santaPerson.ts draws it.
"""
import argparse
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crowd  # noqa: E402
from crowd import SIDES, Mesh, smooth, tube  # noqa: E402
import shod  # noqa: E402
from crowd_layout import FIXED, HAIR_AT, PLAIN, SHOE_AT  # noqa: E402

# The colour slots of web/src/world/santaPerson.ts.
SKIN, HAIR, COAT, TROUSERS, BOOTS, HAT, FUR, _, GOLD_RIM, WHITE, LEATHER, GOLD = range(12)
crowd.EVERY["santa"] = ("santa", dict(crowd.M, age=0.88, muscle=0.5, weight=0.93, proportions=0.35), "old_m", "jumper", "boot", "bob02")
NEAR, MID = 60000, 9000
rnd = random.Random(24)
FULL = {}  # points whose light comes from the thing they stand on (a hair of the fur, a lock): their number and that direction


def joints():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "..", "web/public/models/santa.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    rig = next(o for o in new if o.type == "ARMATURE" and any(b.name == "santa_Head" for b in o.data.bones))
    T = {b.name.replace("santa_", ""): rig.matrix_world @ b.head_local for b in rig.data.bones}
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return T


def tree_of(*parts):
    co, faces = [], []
    for p in parts:
        n = len(co)
        co += [v[:] for v in p["co"]]
        faces += [[n + i for i in f] for f in p["faces"]]
    return BVHTree.FromPolygons(co, faces)


def add(F, co, w, faces, slot, normals=None):
    """A plain-coloured piece; `normals` where its light comes from another surface than its own."""
    n = len(F.co)
    F.add(co, w if isinstance(w, list) else [w] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], slot, PLAIN)
    if normals:
        for i, d in enumerate(normals):
            FULL[n + i] = d


def hairs(F, co, w, faces, count, length, lean=Vector((0, 0, -1)), slot=FUR):
    """Short hairs standing out of a surface: a sliver each, lit as the surface is."""
    pts = []
    area = []
    for f in faces:
        for i in range(1, len(f) - 1):
            a, b, c = co[f[0]], co[f[i]], co[f[i + 1]]
            pts.append((f[0], f[i], f[i + 1]))
            area.append((b - a).cross(c - a).length)
    mid = sum(co, Vector()) / len(co)
    out, ow, of, on = [], [], [], []
    for a, b, c in rnd.choices(pts, area, k=count):
        u, v = rnd.random(), rnd.random()
        if u + v > 1:
            u, v = 1 - u, 1 - v
        p = co[a] + (co[b] - co[a]) * u + (co[c] - co[a]) * v
        n = (co[b] - co[a]).cross(co[c] - co[a])
        if n.length < 1e-12:
            continue
        n.normalize()
        side = n.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))))
        if side.length < 1e-3:
            continue
        side.normalize()
        L = length * rnd.uniform(0.6, 1.25)
        d = (n + lean * rnd.uniform(0.1, 0.7) + side.cross(n) * rnd.uniform(-0.8, 0.8)).normalized()
        wide = 0.0016 + 0.0012 * rnd.random()
        k = len(out)
        out += [p - side * wide - n * 0.002, p + side * wide - n * 0.002, p + d * L]
        ww = w[a] if isinstance(w, list) else w
        ow += [ww] * 3
        of.append([k, k + 1, k + 2])
        on += [n, n, (n + d * 0.6).normalized()]
    add(F, out, ow, of, slot, on)


def outward(co, faces):
    """Faces turned so that they look away from the middle of their own ring (a tube's do, a strip's may not)."""
    return faces


def lump(co, by, seed):
    """Soft unevenness, so a fur ring isn't a hose."""
    out = []
    for p in co:
        n = math.sin(p.x * 71 + seed) * math.sin(p.y * 67 + seed * 2) * math.sin(p.z * 83 + seed * 3)
        m = math.sin(p.x * 173 + p.z * 131 + seed) * math.sin(p.y * 151 - p.z * 97)
        out.append(p + Vector((n, m, n - m)) * by)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=os.path.join(HERE, ".bin", "mpfb_pack", "data"))
    ap.add_argument("--out", default=os.path.join(HERE, "..", "web/public/models", "santa_person.glb"))
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    pack = os.path.abspath(a.pack)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.preferences.addon_enable(module="bl_ext.blender_org.mpfb")
    except Exception as e:  # already on
        print("mpfb:", e)
    T = joints()
    got, S, tips = crowd.person("santa", pack)
    size = crowd.fit(got, S, tips, T, "santa")

    # ---- The face: where it is, and a kinder look.
    body = got["body"]
    face = [i for i, w in enumerate(body["w"]) if w.get("Head", 0) > 0.9]
    eyes = [p for p in got["eyes"]["co"] if p.x > 0]
    ex, ez, ey = sum(p.x for p in eyes) / len(eyes), sum(p.z for p in eyes) / len(eyes), min(p.y for p in eyes)
    top = max(body["co"][i].z for i in face)
    k = (top - ez) / 0.115
    cy = (min(body["co"][i].y for i in face) + max(body["co"][i].y for i in face)) / 2
    front = [body["co"][i] for i in face if abs(body["co"][i].x) < 0.012 * k]
    nose = min((p for p in front if ez - 0.07 * k < p.z < ez), key=lambda p: p.y)
    chin = min((p for p in front if p.y < cy - 0.03 * k), key=lambda p: p.z)
    mz = nose.z + (chin.z - nose.z) * 0.42
    print(f"FACE eyes {ex:.3f} {ey:.3f} {ez:.3f} nose {nose.y:.3f} {nose.z:.3f} mouth {mz:.3f} chin {chin.y:.3f} {chin.z:.3f} k {k:.3f}")
    for part in ("body", "brows", "lashes", "eyes"):
        for i, p in enumerate(got[part]["co"]):
            if got[part]["w"][i].get("Head", 0) < 0.5 or p.y > cy:
                continue
            for s in (1, -1):
                def near(x, z, r):
                    return math.exp(-(((p.x - s * x * k) / (r * k)) ** 2 + ((p.z - z) / (r * k)) ** 2))
                if part == "body":
                    g = near(0.027, mz, 0.012)
                    p.z += 0.0055 * k * g
                    p.x += s * 0.003 * k * g
                    g = near(0.04, ez - 0.036 * k, 0.017)
                    p.y -= 0.005 * k * g
                    p.z += 0.0025 * k * g
                if part in ("body", "brows"):
                    p.z += 0.004 * k * near(0.012, ez + 0.022 * k, 0.012)
    nose = nose.copy()
    alive = crowd.face_of("santa", got, pack, size, "santa")  # he blinks, and looks at who comes to him (the beard is over his mouth)

    # ---- A round belly under the coat.
    cl = got["cloth"]
    by, bh = (T["Spine"].z + 0.03), T["Chest"].z - T["Hips"].z
    for i, p in enumerate(cl["co"]):
        w = cl["w"][i]
        if sum(x for b, x in w.items() if "Arm" in b or "Hand" in b) > 0.3:
            continue
        g = math.exp(-(((p.z - by) / (0.62 * bh)) ** 2)) * smooth((T["Spine"].y - p.y + 0.02) / 0.14)
        p.y -= 0.085 * g * (1 - 0.35 * min(1, abs(p.x) / 0.17) ** 2)
        p.x *= 1 + 0.12 * math.exp(-(((p.z - by) / (0.62 * bh)) ** 2))

    worn = tree_of(got["cloth"], body)  # as MakeHuman's clothes are: his trousers go into the boots, not over them
    shoes = shod.pair(got, T, "boot")
    F = crowd.dress("santa", got, pack, T)

    def trunk_of(p):  # without the arms, which hang down beside it
        arm = [sum(x for b, x in w.items() if "Arm" in b or "Hand" in b or "Finger" in b or "Thumb" in b) > 0.3 for w in p["w"]]
        return dict(co=p["co"], faces=[f for f in p["faces"] if not any(arm[i] for i in f)])

    trunk = tree_of(trunk_of(got["cloth"]), trunk_of(body))
    HEADW = {"Head": 1.0}

    def out_at(c, d, far=0.6, least=0.0):
        hit = trunk.ray_cast(c + d * far, -d, far)
        return max(least, far - hit[3]) if hit[0] else least

    # ---- The coat's skirt: from the belt over the hips to the middle of the thighs, hanging a little free.
    hip = (T["UpperLegL"] + T["UpperLegR"]) / 2
    waist = T["Spine"].z + 0.02
    low = hip.z - 0.2
    seg, rows = 56, 12
    ring_out = []
    for r in range(rows):
        t = r / (rows - 1)
        z = waist + (low - waist) * t
        o = Vector((0, hip.y + 0.0, z))
        ds = []
        for s in range(seg):
            an = 2 * math.pi * s / seg
            d = Vector((math.cos(an), math.sin(an), 0))
            ds.append(out_at(o, d, 0.6, 0.08) + 0.012 + 0.02 * t)
        ring_out.append(ds)
    ring_out = np.array(ring_out)
    for r in range(1, rows):  # cloth hangs: never further in than just above it
        ring_out[r] = np.maximum(ring_out[r], ring_out[r - 1] * 0.985)
    for _ in range(3):
        ring_out = np.maximum(ring_out, (np.roll(ring_out, 1, 1) + np.roll(ring_out, -1, 1)) / 2)
    co, w = [], []
    for r in range(rows):
        t = r / (rows - 1)
        z = waist + (low - waist) * t
        for s in range(seg):
            an = 2 * math.pi * s / seg
            fold = 1 + 0.028 * t * math.sin(an * 9 + 0.7) + 0.016 * t * math.sin(an * 14 + 2)
            p = Vector((math.cos(an) * ring_out[r, s] * fold, hip.y + math.sin(an) * ring_out[r, s] * fold, z))
            co.append(p)
            leg = 0.62 * smooth((t - 0.15) / 0.85)
            l = smooth(0.5 + p.x / 0.16)
            w.append({"Hips": 1 - leg - 0.35 * (1 - t) ** 2, "Spine": 0.35 * (1 - t) ** 2, "UpperLegL": leg * l, "UpperLegR": leg * (1 - l)})
    quads = lambda n, m, closed=True: [[i * m + s, (i + 1) * m + s, (i + 1) * m + (s + 1) % m, i * m + (s + 1) % m] for i in range(n - 1) for s in range(m if closed else m - 1)]
    add(F, co, w, quads(rows, seg), COAT)
    hem = co[-seg:]
    hw = w[-seg:]

    def fur_ring(pts, ws, radius, count, length, squash=1.0, seed=1.0, rows_=9):
        c, f = tube(pts, radius, rows_, closed=True, squash=squash)
        c = lump(c, 0.0022, seed)
        ww = [ws[i // rows_] for i in range(len(c))] if isinstance(ws, list) else [ws] * len(c)
        mid = sum(pts, Vector()) / len(pts)
        # The tube's faces must look out of it.
        a0 = c[f[0][0]], c[f[0][1]], c[f[0][2]]
        if (a0[1] - a0[0]).cross(a0[2] - a0[0]).dot(a0[0] - pts[0]) < 0:
            f = [x[::-1] for x in f]
        add(F, c, ww, f, FUR)
        hairs(F, c, ww, f, count, length)
        return mid

    fur_ring(hem, hw, 0.034, 5200, 0.017, 0.62, 1)

    # ---- The front's fur: a band from the collar down to the hem.
    skirt = BVHTree.FromPolygons([p[:] for p in co], quads(rows, seg))
    nk = T["Neck"]
    zs = [nk.z - 0.05 - i * (nk.z - 0.05 - low) / 29 for i in range(30)]
    band, bw = [], []
    line = []
    for z in zs:
        ys = []
        for x in (-0.04, 0, 0.04):
            o = Vector((x, -1.2, z))
            hits = [t.ray_cast(o, Vector((0, 1, 0)), 2)[0] for t in (trunk, skirt)]
            ys.append(min([h.y for h in hits if h] or [0]))
        line.append(ys)
    line = np.array(line)
    for _ in range(3):
        line[1:-1] = np.minimum(line[1:-1], (line[:-2] + line[2:]) / 2)
    across = [(-0.047, 0.006), (-0.038, -0.012), (-0.015, -0.019), (0.015, -0.019), (0.038, -0.012), (0.047, 0.006)]
    for z, ys in zip(zs, line):
        for x, dy in across:
            y = np.interp(x, (-0.04, 0, 0.04), ys)
            band.append(Vector((x, y + dy, z)))
            c, s_, h = smooth((z - T["Spine"].z) / (T["Chest"].z - T["Spine"].z)), 0, smooth((T["Spine"].z + 0.06 - z) / 0.12)
            leg = 0.55 * smooth((hip.z + 0.03 - z) / 0.2)
            bw.append({"Chest": c, "Spine": (1 - c) * (1 - h), "Hips": (1 - c) * h * (1 - leg), "UpperLegL": (1 - c) * h * leg * 0.5, "UpperLegR": (1 - c) * h * leg * 0.5})
    f = quads(len(zs), len(across), False)
    if (band[f[8][1]] - band[f[8][0]]).cross(band[f[8][2]] - band[f[8][0]]).y > 0:
        f = [x[::-1] for x in f]
    band = lump(band, 0.0022, 5)
    add(F, band, bw, f, FUR)
    hairs(F, band, bw, f, 4200, 0.016)

    # ---- The belt and its buckle.
    def ring_at(z, n, off, tilt=0.0):
        pts = []
        for s in range(n):
            an = 2 * math.pi * s / n
            d = Vector((math.cos(an), math.sin(an), 0))
            o = Vector((0, hip.y, z + tilt * math.sin(an)))
            hits = [out_at(o, d, 0.6, 0.08)]
            h = skirt.ray_cast(o + d * 0.6, -d, 0.6)
            if h[0]:
                hits.append(0.6 - h[3])
            pts.append((d, max(hits) + off, o))
        ds = [p[1] for p in pts]
        for _ in range(4):
            ds = [max(x, (ds[i - 1] + ds[(i + 1) % n]) / 2) for i, x in enumerate(ds)]
        return [o + d * x for (d, _, o), x in zip(pts, ds)]

    bz = waist + 0.0
    n = 64
    rings = [ring_at(bz + dz, n, off) for dz, off in ((-0.033, 0.002), (-0.033, 0.012), (0.0, 0.0135), (0.033, 0.012), (0.033, 0.002))]
    m = np.max([[(p - Vector((0, hip.y, p.z))).length for p in r] for r in rings[1:4]], 0)
    for r, less in zip(rings, (0.011, 0.001, 0, 0.001, 0.011)):
        for i, p in enumerate(r):
            d = Vector((p.x, p.y - hip.y, 0)).normalized()
            q = Vector((0, hip.y, p.z)) + d * (m[i] - less + (0.014 * math.exp(-((p.x / 0.07) ** 4)) if p.y < hip.y else 0))
            p[:] = q[:]
    co = [p for r in rings for p in r]
    f = quads(len(rings), n)
    f = [x[::-1] for x in f]
    BW = {"Hips": 0.45, "Spine": 0.55}
    add(F, co, BW, f, LEATHER)
    fy = min(p.y for p in rings[2]) - 0.006
    hx, hz = 0.052, 0.044
    loop = [Vector((x, fy + 0.10 * x * x / 0.01 * 0.1, bz + z)) for x, z in ((-hx, -hz * 0.8), (-hx, 0), (-hx, hz * 0.8), (-hx * 0.85, hz), (0, hz), (hx * 0.85, hz), (hx, hz * 0.8), (hx, 0), (hx, -hz * 0.8), (hx * 0.85, -hz), (0, -hz), (-hx * 0.85, -hz))]
    co, f = tube(loop, 0.0075, 8, closed=True)
    add(F, co, BW, f, GOLD)
    co, f = tube([Vector((-hx, fy - 0.004, bz)), Vector((0, fy - 0.009, bz)), Vector((hx * 0.95, fy - 0.006, bz))], 0.0045, 8)
    add(F, co, BW, f, GOLD)

    # ---- The cuffs, and the boots with their fur.
    def limb_ring(c, axis, n, off, least):
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        ds, pts = [], []
        for s in range(n):
            an = 2 * math.pi * s / n
            d = u * math.cos(an) + v * math.sin(an)
            hit = worn.ray_cast(c, d, 0.16)  # from the middle of the limb outwards: the last cloth it meets
            far = 0.0
            at, left = c.copy(), 0.16
            while hit[0] and left > 0:
                far = (hit[0] - c).length
                at = hit[0] + d * 0.0005
                left = 0.16 - far
                hit = worn.ray_cast(at, d, min(left, 0.03))
            ds.append(max(least, far) + off)
            pts.append(d)
        lim = float(np.median(ds)) * 1.25
        ds = [min(x, lim) for x in ds]
        for _ in range(3):
            ds = [0.5 * x + 0.25 * (ds[i - 1] + ds[(i + 1) % n]) for i, x in enumerate(ds)]
        return [c + d * x for d, x in zip(pts, ds)]

    shafts = dict(co=[], w=[], faces=[], uv=[])
    for S_, _, sg in SIDES:
        a0, b0 = T["LowerArm" + S_], T["Hand" + S_]
        axis = (b0 - a0).normalized()
        c = a0.lerp(b0, 0.9)
        # The arm's own middle there: MPFB's arm need not lie right on our bones.
        ring = limb_ring(c, axis, 22, 0.006, 0.03)
        mid = sum(ring, Vector()) / len(ring)
        ring = limb_ring(mid, axis, 22, 0.006, 0.03)
        sleeve = [[mid + (p - mid) * s + axis * t for p in ring] for t, s in ((-0.10, 0.99), (-0.05, 1.03), (0.0, 1.05))]
        fs = quads(3, 22)
        cs = [p for r in sleeve for p in r]
        p0, p1, p2 = cs[fs[0][0]], cs[fs[0][1]], cs[fs[0][2]]
        if (p1 - p0).cross(p2 - p0).dot(p0 - mid) < 0:
            fs = [x[::-1] for x in fs]
        add(F, cs, {"LowerArm" + S_: 1.0}, fs, COAT)
        fur_ring(ring, {"LowerArm" + S_: 0.85, "Hand" + S_: 0.15}, 0.027, 2100, 0.015, 1.0, 7 + sg)
        a0, b0 = T["LowerLeg" + S_], T["Foot" + S_]
        axis = (b0 - a0).normalized()
        shaft, ww = [], []
        steps = 20
        for i in range(steps):
            t = 0.30 + 0.72 * i / (steps - 1)
            c = a0.lerp(b0, t)
            r = limb_ring(c, axis, 26, 0.009, 0.045)
            mid = sum(r, Vector()) / 26
            r = limb_ring(mid, axis, 26, 0.009, 0.045)
            crease = 0.0035 * math.sin(i * 1.01 + sg)
            shaft.append([mid + (p - mid) * (1 + (crease + 0.004 * math.sin(3 * s)) / 0.06) for s, p in enumerate(r)])
            foot = smooth((t - 0.85) / 0.3)
            ww += [{"LowerLeg" + S_: 1 - foot, "Foot" + S_: foot}] * 26
        cs = [p for r in shaft for p in r]
        fs = quads(steps, 26)
        p0, p1, p2 = cs[fs[0][0]], cs[fs[0][1]], cs[fs[0][2]]
        mid = sum(shaft[0], Vector()) / 26
        if (p1 - p0).cross(p2 - p0).dot(p0 - mid) < 0:
            fs = [x[::-1] for x in fs]
        n = len(shafts["co"])
        for name, x in (("co", cs), ("w", ww), ("faces", [[n + i for i in f] for f in fs]), ("uv", [[(0.5, 0.5)] * len(f) for f in fs])):
            shafts[name] += x
        fur_ring(shaft[0], {"LowerLeg" + S_: 1.0}, 0.026, 2400, 0.015, 1.0, 11 + sg)

    rim = shod.hems(dict(cloth=shafts), T, shoes)  # the shafts fall over the boots as trousers do
    add(F, shafts["co"], shafts["w"], shafts["faces"], BOOTS)
    add(F, rim[0], rim[1], rim[2], BOOTS)

    # The trousers end inside the boots.
    shin = {S_: (T["LowerLeg" + S_], T["Foot" + S_]) for S_, _, _ in SIDES}
    keep = []
    for i, fa in enumerate(F.faces):
        if F.slot[i] == TROUSERS or (F.slot[i] == COAT and F.layer[i] >= 0):
            m = sum((F.co[v] for v in fa), Vector()) / len(fa)
            a0, b0 = shin["L" if m.x * T["FootL"].x > 0 else "R"]
            if m.z < a0.lerp(b0, 0.38).z:
                continue
        keep.append(i)
    for name in ("faces", "uv", "slot", "layer"):
        setattr(F, name, [getattr(F, name)[i] for i in keep])

    # ---- The collar.
    n = 30
    nk = T["Neck"].lerp(T["Head"], 0.12)
    ds = []
    for s in range(n):
        an = 2 * math.pi * s / n
        d = Vector((math.cos(an), math.sin(an), 0))
        ds.append(min(0.13 * k, out_at(Vector((nk.x, nk.y, nk.z - 0.012 * math.sin(-an))), d, 0.18, 0.07 * k)))
    for _ in range(3):
        ds = [max(x, (ds[i - 1] + ds[(i + 1) % n]) / 2) for i, x in enumerate(ds)]
    ring = [Vector((nk.x + math.cos(2 * math.pi * s / n) * (ds[s] + 0.012), nk.y + math.sin(2 * math.pi * s / n) * (ds[s] + 0.012), nk.z - 0.004 + 0.028 * math.sin(2 * math.pi * s / n))) for s in range(n)]
    fur_ring(ring, {"Chest": 0.75, "Neck": 0.25}, 0.036, 3600, 0.018, 1.0, 17)

    # ---- The hat: over this very hair, then up, over and down to his left, with the brim and the bobble.
    skull = [body["co"][i] for i in face if body["co"][i].z > ez + 0.25 * (top - ez)]
    c = Vector((0, (min(p.y for p in skull) + max(p.y for p in skull)) / 2, ez + 0.3 * (top - ez)))
    head = tree_of(body, got["hair"])
    seg = 36
    dirs = [Vector((math.cos(2 * math.pi * s / seg), math.sin(2 * math.pi * s / seg), 0)) for s in range(seg)]

    def round_at(z, tilt=0.1):
        ds = []
        for d in dirs:
            o = Vector((0, c.y, z - tilt * d.y * 0.09 * k))
            hit = head.ray_cast(o + d * 0.4, -d, 0.4)
            ds.append(0.4 - hit[3] if hit[0] else 0.05 * k)
        lim = float(np.percentile(ds, 90)) * 1.04
        ds = [min(x, lim) for x in ds]
        for _ in range(5):
            ds = [max(0.6 * x + 0.2 * (ds[i - 1] + ds[(i + 1) % seg]), (ds[i - 1] + ds[(i + 1) % seg]) / 2) for i, x in enumerate(ds)]
        return ds

    z0 = ez + 0.047 * k
    co, w = [], []
    base_rows = 6
    last = None
    for r in range(base_rows):
        z = z0 + 0.066 * k * r / (base_rows - 1)
        ds = round_at(z)
        if last:
            ds = [min(x, y) for x, y in zip(ds, last)]
        last = ds
        for d, x in zip(dirs, ds):
            co.append(Vector((d.x * (x + 0.012 * k), c.y + d.y * (x + 0.012 * k), z - 0.1 * d.y * 0.09 * k * (1 - r / base_rows))))
    mean = sum(last) / seg + 0.012 * k
    P = [Vector((0, c.y, z0 + 0.066 * k)), Vector((0.0, c.y + 0.005 * k, z0 + 0.20 * k)), Vector((0.12 * k, c.y + 0.03 * k, z0 + 0.235 * k)), Vector((0.148 * k, c.y + 0.03 * k, z0 + 0.045 * k))]
    more = 16
    bez = lambda t: P[0] * (1 - t) ** 3 + P[1] * 3 * t * (1 - t) ** 2 + P[2] * 3 * t * t * (1 - t) + P[3] * t ** 3
    prev = Vector((0, 0, 1))
    X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))
    for i in range(1, more + 1):
        t = i / more
        p = bez(t)
        d = (bez(min(1, t + 0.02)) - bez(t - 0.02)).normalized()
        q = prev.rotation_difference(d)
        X, Y, prev = q @ X, q @ Y, d
        r = mean * (1 - smooth(t * 1.05) * 0.86) * (1 + 0.05 * math.sin(i * 1.9))
        for s, dd in enumerate(dirs):
            own = (last[s] + 0.012 * k) / mean
            own = 1 + (own - 1) * max(0, 1 - 3 * t)
            crease = 1 + 0.05 * math.sin(3 * 2 * math.pi * s / seg + i * 0.9) * smooth(t * 3)
            co.append(p + (X * dd.x + Y * dd.y) * r * own * crease)
    rows_ = base_rows + more
    f = [x[::-1] for x in quads(rows_, seg)]
    p0, p1, p2 = co[f[0][0]], co[f[0][1]], co[f[0][2]]
    if (p1 - p0).cross(p2 - p0).dot(p0 - Vector((0, c.y, p0.z))) < 0:
        f = [x[::-1] for x in f]
    add(F, co, HEADW, f, HAT)
    capco, capf = co, f
    end = P[3]
    brim = [p + Vector((0, 0, 0.004 * k)) + Vector((p.x, p.y - c.y, 0)).normalized() * 0.006 * k for p in co[:seg]]
    fur_ring(brim, HEADW, 0.0245 * k, 4200, 0.016, 0.8, 23)
    # The bobble.
    co, f = [], []
    r, nr, ns = 0.034 * k, 8, 14
    for i in range(nr + 1):
        th = math.pi * i / nr
        for s in range(ns):
            ph = 2 * math.pi * s / ns
            co.append(end + Vector((0, 0, -0.02 * k)) + Vector((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th))) * r)
    f = quads(nr + 1, ns)
    add(F, co, HEADW, f, FUR)
    hairs(F, co, HEADW, f, 1700, 0.02, Vector((0, 0, -0.4)))

    # Hair under the hat goes.
    hat = BVHTree.FromPolygons([p[:] for p in capco], capf)
    hairs_from, _ = 0, 0
    keep = []
    for i, fa in enumerate(F.faces):
        if F.slot[i] == HAIR and F.layer[i] >= 16:
            pts = [F.co[v] for v in fa]
            if any(p.z > z0 + 0.012 * k or (p.y < ey + 0.03 * k and abs(p.x) < 0.075 * k) for p in pts):
                continue
        keep.append(i)
    for name in ("faces", "uv", "slot", "layer"):
        setattr(F, name, [getattr(F, name)[i] for i in keep])

    # ---- Round spectacles, low on the nose.
    r = 0.0185 * k
    gz, gy = ez - 0.006 * k, ey - 0.012 * k
    for sg in (1, -1):
        ring = [Vector((sg * ex + math.cos(t) * r, gy + 0.003 * abs(math.cos(t)), gz + math.sin(t) * r)) for t in [2 * math.pi * i / 24 for i in range(24)]]
        co, f = tube(ring, 0.0011 * k, 6, closed=True)
        add(F, co, HEADW, f, GOLD_RIM)
        side = max(abs(body["co"][i].x) for i in face if abs(body["co"][i].z - ez) < 0.01 * k and body["co"][i].y < c.y)
        co, f = tube([Vector((sg * (ex + r), gy + 0.004, gz + 0.004)), Vector((sg * (side + 0.002), ey + 0.02 * k, ez + 0.003 * k)), Vector((sg * (side + 0.003), c.y + 0.0, ez + 0.004 * k))], 0.0011 * k, 6)
        add(F, co, HEADW, f, GOLD_RIM)
    co, f = tube([Vector((-(ex - r), gy, gz + 0.003)), Vector((0, min(gy - 0.004, nose.y + 0.012 * k), gz + 0.006)), Vector((ex - r, gy, gz + 0.003))], 0.0011 * k, 6)
    add(F, co, HEADW, f, GOLD_RIM)

    # ---- The beard: locks growing out of the jaw, the cheeks and the lip, lying on the chest.
    layer, x0, y0, size = HAIR_AT["bob02"]
    # The pack's own locks (u0, u1, v from the top: root, tip) in the picture of bob02, and a broad one for the mass under them.
    LOCKS = [(0.744, 0.776, 0.545, 0.785), (0.634, 0.665, 0.545, 0.77), (0.686, 0.716, 0.545, 0.768), (0.842, 0.866, 0.54, 0.772), (0.884, 0.911, 0.045, 0.285), (0.932, 0.968, 0.05, 0.285)]
    BROAD = [(0.1 + 0.07 * i, 0.19 + 0.07 * i, 0.44, 0.71) for i in range(5)]
    coat = BVHTree.FromPolygons([p[:] for p in F.co], [x for i, x in enumerate(F.faces) if F.slot[i] in (COAT, FUR) or F.layer[i] == 1])

    def card(root, n, length, wide, out, inward, mass, up=0.0, side=0.0, segs=5):
        pts = []
        p = root - n * 0.003
        d = (n * out + Vector((side, 0, -0.55 + up))).normalized()
        step = length / segs
        for i in range(segs + 1):
            pts.append(p.copy())
            t = i / segs
            d = (d + Vector((-p.x * inward * t, -0.05, -0.55 - 0.3 * t)) * 0.55).normalized()
            p = p + d * step
            hit = coat.ray_cast(Vector((p.x, -1.2, p.z)), Vector((0, 1, 0)), 2)
            if p.z < chin.z - 0.03 * k and hit[0] and p.y > hit[0].y - 0.012:
                p.y = hit[0].y - 0.012 - rnd.random() * 0.012
        u0, u1, v0, v1 = rnd.choice(BROAD if mass else LOCKS)
        if rnd.random() < 0.5:
            u0, u1 = u1, u0
        axis = Vector((0, cy + 0.01, 0))
        twist = rnd.uniform(-0.5, 0.5)
        cc, uv, nn, ww = [], [], [], []
        for i, q in enumerate(pts):
            t = i / segs
            dd = (pts[min(segs, i + 1)] - pts[max(0, i - 1)]).normalized()
            o = Vector((q.x, q.y - axis.y, 0.25 * (chin.z - q.z))).normalized()
            s = dd.cross(o).normalized()
            s = (s * math.cos(twist) + o * math.sin(twist)).normalized()
            hw = wide / 2 * ((0.8 + 0.4 * math.sin(math.pi * t)) * (1 - 0.7 * t ** 3) if not mass else 1.0)
            cc += [q - s * hw, q + s * hw]
            v = v0 + (v1 - v0) * t
            uv.append([(x0 + size * u, y0 + size * (1 - v)) for u in (u0, u1)])
            nn += [(o - s * 0.35).normalized(), (o + s * 0.35).normalized()]
            drag = 0.3 * smooth((chin.z - q.z) / (0.2 * k))
            ww += [{"Head": 1 - drag, "Chest": drag}] * 2
        base = len(F.co)
        faces = [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(segs)]
        F.add(cc, ww, faces, [[uv[i][0], uv[i][1], uv[i + 1][1], uv[i + 1][0]] for i in range(segs)], HAIR, layer)
        for i, x in enumerate(nn):
            FULL[base + i] = x

    spots = []
    for fa in body["faces"]:
        pts = [body["co"][i] for i in fa]
        if min(body["w"][i].get("Head", 0) for i in fa) < 0.35:
            continue
        m = sum(pts, Vector()) / len(pts)
        nr = (pts[1] - pts[0]).cross(pts[2] - pts[0])
        ar = nr.length
        if ar < 1e-12:
            continue
        nr.normalize()
        if nr.dot(Vector((m.x, m.y - cy, 0))) < 0:
            nr = -nr
        if nr.z > 0.55 or (abs(m.x) < 0.03 * k and m.z > mz and nr.y > -0.45):
            continue  # inside a nostril or the mouth
        x, dz = abs(m.x) / k, (m.z - ez) / k
        if m.y > cy + 0.012 * k:
            continue
        mouth = abs(m.z - mz) < 0.0085 * k and x < 0.027
        line_ = -0.052 - 0.030 * math.exp(-((x / 0.036) ** 2)) + 0.022 * smooth((x - 0.045) / 0.02)  # the beard's upper edge: under the lip in front, up to the ears
        if dz < line_ and not mouth and m.z < mz - 0.007 * k + 0.05 * k * smooth((x - 0.026) / 0.012):
            spots.append((pts, nr, ar, "beard"))
        elif mz + 0.006 * k < m.z < nose.z - 0.004 * k and x < 0.03:
            spots.append((pts, nr, ar, "lip"))
    print("beard faces", sum(s[3] == "beard" for s in spots), "lip", sum(s[3] == "lip" for s in spots))

    def pick(kind):
        some = [s for s in spots if s[3] == kind]
        pts, nr, _, _ = rnd.choices(some, [s[2] for s in some])[0]
        u, v = rnd.random(), rnd.random()
        if u + v > 1:
            u, v = 1 - u, 1 - v
        return pts[0] + (pts[1] - pts[0]) * u + (pts[2] - pts[0]) * v, nr

    for i in range(1750):
        mass = i < 300
        p, nr = pick("beard")
        x = abs(p.x) / k
        L = (0.235 - 0.15 * smooth((x - 0.015) / 0.05)) * k * rnd.uniform(0.72, 1.08)
        card(p, nr, L, (0.026 if mass else 0.0095) * k * rnd.uniform(0.75, 1.25), 0.75 if mass else rnd.uniform(0.9, 1.7), 3.2, mass)
    for i in range(330):
        p, nr = pick("lip")
        sg = 1 if p.x > 0 else -1
        card(p, nr, rnd.uniform(0.05, 0.078) * k, 0.007 * k * rnd.uniform(0.8, 1.2), 0.8, -0.3, False, up=0.2, side=sg * rnd.uniform(0.5, 1.1), segs=4)

    # ---- To meshes.
    o = crowd.build("santa", F)
    me = o.data
    me.update()
    nrm = [FULL[i].normalized()[:] if i in FULL else me.vertices[i].normal[:] for i in range(len(me.vertices))]
    me.normals_split_custom_set_from_vertices(nrm)
    print(f"SANTA {crowd.tris(o)} triangles")
    meshes = []
    ao = crowd.shade(o, set())
    for i in FULL:
        ao[i] = 0.55 + 0.45 * ao[i]
    for fa, sl in zip(F.faces, F.slot):
        for i in fa:
            if sl in (GOLD, GOLD_RIM):
                ao[i] = 1.0
            elif sl == SKIN and sum(x for b, x in F.w[i].items() if "Hand" in b or "Finger" in b or "Thumb" in b) > 0.5:
                ao[i] = 0.5 + 0.5 * ao[i]  # the fingers move: no shade of the fist they rest in
    extras = dict(bones=crowd.BONES, joints=crowd.limbs(T), cheek=[0.04 * k, ez - 0.036 * k], nose=[nose.x, nose.z, -nose.y], scale=k)
    meshes.append(("santa", dict(extras, face=alive), crowd.arrays(o, ao, crowd.BONES)))
    # Further off: without the single hairs, the locks fewer and wider, the boots simpler.
    F2 = Mesh()
    F2.co, F2.w = list(F.co), list(F.w)
    for fa, uv, s, l in zip(F.faces, F.uv, F.slot, F.layer):
        if (len(fa) == 3 and s == FUR and fa[0] in FULL) or (s in (BOOTS, FIXED) and l == SHOE_AT["boot"][0]):
            continue
        for name, v in (("faces", fa), ("uv", uv), ("slot", s), ("layer", l)):
            getattr(F2, name).append(v)
    shod.add(F2, shoes, 0, SHOE_AT["boot"], BOOTS, FIXED)
    o2 = crowd.build("santa_mid", F2)
    lo = crowd.lighter(o2, "santa_mid2", MID) if crowd.tris(o2) > MID else o2
    lo.data.update()
    meshes.append(("santa_mid", extras, crowd.arrays(lo, crowd.shade(lo, set()), crowd.BONES)))
    print("mid", crowd.tris(lo))
    crowd.write(a.out, meshes)
    print("WROTE %s %.0f KB" % (a.out, os.path.getsize(a.out) / 1024))


if __name__ == "__main__":
    main()
