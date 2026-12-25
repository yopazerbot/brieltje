"""The evening light round the friends' house and the daylight under its canopy, worked out beforehand in Blender (Cycles, on the
graphics card when there is one), for computers (web/src/world/houseLight.ts).

  blender -b --python-exit-code 1 -P tools/friends_house_light.py -- [--samples 2048] [--look <file.png> eu,ev,ey tu,tv,ty [lens]]

Run it after tools/friends_house.py and tools/friends_house_fine.py: it reads both models (what the light falls on, what stands in
its way) and data/friends_house.json (the lamps, the windows). It writes web/public/models/friends_house_light.webp: on the left
what the house's own lamps, its lit windows and the street lamp before it send on each face (the root of irradiance / LIGHT_MAX, in
red, green and blue), on the right how much of an open sky's light reaches it (1: as much as a face in the open that looks the
same way). A face's place is the second layer of texture places in the house's model (friends_house.py light_places).

`--look` only draws a picture from (u, v, y) to (u, v, y), to judge the lamps by.
"""
import json
import math
import struct
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/public/models/friends_house_light.webp"
HOUSE = json.loads((ROOT / "data/friends_house.json").read_text(encoding="utf-8"))
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 2048
W, H = 1024, 512               # friends_house.py LIGHT_SIZE
LIGHT_MAX = 6.0                # the irradiance a full 255 stands for (houseLight.ts has the same)
A, T, N = (np.array(HOUSE["frame"][k], float) for k in "ATN")
Z0, DEP = HOUSE["floor"]["model"], HOUSE["size"][1]
WARM, SOFT = (1.0, 0.72, 0.44), (1.0, 0.66, 0.36)
t0 = time.time()

# How strong each kind shines: the light 1 m straight before it (the game's irradiance).
SPOT, WALL, POST, CANDLE = 7.5, 5.5, 0.9, 0.16
ROOM = 1.15                    # what a lit room's window sends out (radiance)
STREET = (-5.82, -13.71, 7.33)  # the street lamp's head before the house, u, v, y (world/streetLights.ts), and its light:
STREET_LIGHT = 55.0


def B(u, v, y):
    """A place in the house's frame, in Blender's axes (the model's own space: x, -z, y)."""
    p = T * u + N * v
    return Vector((p[0], -p[1], y + Z0))


def way(u, v, y):
    return Vector((T[0] * u + N[0] * v, -(T[1] * u + N[1] * v), y))


def read(path):
    """The meshes of a GLB: name, corners (x, y, z), triangles, the second texture places, the number a corner, and the root's extras."""
    raw = Path(path).read_bytes()
    n = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    kinds = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
    wide = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

    def get(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        t, c = np.dtype(kinds[a["componentType"]]), wide[a["type"]]
        step = v.get("byteStride", t.itemsize * c)
        at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        rows = np.frombuffer(blob, np.uint8, step * (a["count"] - 1) + t.itemsize * c, at)
        rows = np.lib.stride_tricks.as_strided(rows, (a["count"], t.itemsize * c), (step, 1)).copy()
        out = np.frombuffer(rows.tobytes(), t).reshape(a["count"], c)
        return out / np.iinfo(t).max if a.get("normalized") else out

    out, extras = [], {}
    for node in doc["nodes"]:
        extras |= node.get("extras", {})
        if "mesh" not in node:
            continue
        for p in doc["meshes"][node["mesh"]]["primitives"]:
            q = p["attributes"]
            P = get(q["POSITION"]) * np.array(node.get("scale", (1, 1, 1))) + np.array(node.get("translation", (0, 0, 0)))
            out.append(dict(name=doc["meshes"][node["mesh"]]["name"], P=P, F=get(p["indices"]).reshape(-1, 3).astype(int),
                            L=get(q["TEXCOORD_1"]) if "TEXCOORD_1" in q else None, M=get(q["_MAT"])[:, 0] if "_MAT" in q else None))
    return out, extras


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
    except TypeError:
        continue
    prefs.get_devices()
    if any(d.type == kind for d in prefs.devices):
        for d in prefs.devices:
            d.use = d.type == kind
        scene.cycles.device = "GPU"
        break
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = False
scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 5, 4
scene.cycles.sample_clamp_indirect = 4
world = bpy.data.worlds.new("sky")
scene.world = world
world.use_nodes = True
sky = world.node_tree.nodes["Background"]

page = bpy.data.images.new("page", W, H, float_buffer=True, alpha=False)
page.colorspace_settings.name = "Non-Color"


def matt(name, colour, target=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = 0.9
    b.inputs["Specular IOR Level"].default_value = 0.0
    if target:
        i = nt.nodes.new("ShaderNodeTexImage")
        i.image = page
        nt.nodes.active = i
    return m


def glow(name, colour, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value, e.inputs["Strength"].default_value = (*colour, 1), strength
    nt.links.new(e.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return m, e


def solid(name, P, F, mats, slot=None, places=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, -z, y) for x, y, z in P.tolist()], [], F.tolist())
    for m in mats:
        me.materials.append(m)
    if slot is not None:
        me.polygons.foreach_set("material_index", slot)
    if places is not None:
        at = me.uv_layers.new(name="Light")
        at.data.foreach_set("uv", (np.asarray(places)[F.ravel()] * (1, -1) + (0, 1)).ravel())
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


TONES = {"vh_brick": (.58, .565, .54), "vh_slabs": (.5, .49, .47), "vh_paving": (.27, .26, .25), "vh_soil": (.085, .06, .042), "vh_gravel": (.26, .27, .28),
         "vh_soffit": (.5, .4, .29), "vh_trim": (.05, .055, .06), "vh_wood_small": (.4, .24, .12), "vh_stone": (.2, .2, .2)}
house, _ = read(ROOT / "web/public/models/friends_house.glb")
lit = [m for m in house if m["L"] is not None]
assert {m["name"] for m in lit} == set(TONES), sorted(m["name"] for m in lit)
P, F, L, slot, off = [], [], [], [], 0
for i, m in enumerate(lit):
    keep = (m["L"][m["F"]].sum((1, 2)) > 0)  # the roof has no place: it goes with what only stands in the way
    P.append(m["P"]), L.append(m["L"]), F.append(m["F"][keep] + off), slot.append(np.full(keep.sum(), i))
    off += len(m["P"])
    if (~keep).any():
        solid(m["name"] + "_roof", m["P"], m["F"][~keep], [matt(m["name"] + "_roof", TONES[m["name"]])])
target = solid("target", np.concatenate(P), np.concatenate(F), [matt(m["name"], TONES[m["name"]], True) for m in lit], np.concatenate(slot), np.concatenate(L))
for m in house:
    if m["L"] is None and m["name"] not in ("vh_glass", "vh_plain_small"):
        solid(m["name"], m["P"], m["F"], [matt(m["name"], (.07, .075, .08))])
fine, extras = read(ROOT / "web/public/models/friends_house_fine.glb")
shines = [i for i, row in enumerate(extras["palette"]) if extras["kinds"][row[1]] in ("glow", "xmas")]
for m in fine:
    if m["name"] == "hf_things":
        solid(m["name"], m["P"], m["F"][~np.isin(m["M"][m["F"][:, 0]], shines)], [matt("things", (.2, .19, .17))])



def relief(far=60):
    """The ground round the house as the game draws it (web/shared/terrain.mjs: the same points, the same diagonals), a hair
    lower, so the beds and the gravel lie on it everywhere. (A flat sheet stood over them where the ground goes down to the
    road: they were black.)"""
    grid = json.loads((ROOT / "web/shared/terrain.json").read_text(encoding="utf-8"))
    digits = {c: k for k, c in enumerate("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}
    d, nx, nz, step, rest, k = grid["d"], grid["nx"], grid["nz"], grid["step"], [], 0
    while k < len(d):
        if d[k] == "~":
            rest.append((digits[d[k + 1]] << 12 | digits[d[k + 2]] << 6 | digits[d[k + 3]]) - (1 << 17))
            k += 4
        else:
            rest.append(digits[d[k]] - 32)
            k += 1
    high = np.array(rest, np.int64).reshape(nz, nx).cumsum(1).cumsum(0) / 100 - HOUSE["floor"]["relief"] + Z0
    mid = A + T * HOUSE["size"][0] / 2 + N * DEP / 2
    i0, j0 = (int((mid[c] - far - grid[k]) // step) for c, k in ((0, "x0"), (1, "z0")))
    n = int(2 * far // step) + 1
    at = [(i, j) for j in range(j0, j0 + n + 1) for i in range(i0, i0 + n + 1)]
    P = np.array([(grid["x0"] + i * step - A[0], high[j, i] - .02, grid["z0"] + j * step - A[1]) for i, j in at])
    q = np.array([j * (n + 1) + i for j in range(n) for i in range(n)])
    w = n + 1
    return P, np.concatenate([np.stack([q, q + w + 1, q + 1], 1), np.stack([q, q + w, q + w + 1], 1)])


solid("ground", *relief(), [matt("grass", (.05, .07, .03))])


def lamp(kind, at, to, strength, colour=WARM, size=.03, **more):
    d = bpy.data.lights.new(kind, kind)
    d.color, d.energy, d.shadow_soft_size = colour, strength * 4 * math.pi ** 2, size
    for key, v in more.items():
        setattr(d, key, v)
    ob = bpy.data.objects.new(kind, d)
    z = -way(*to).normalized()
    x = z.orthogonal().normalized()
    ob.matrix_world = Matrix.Translation(at) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
    scene.collection.objects.link(ob)
    lamps.append(ob)


lamps = []
for l in HOUSE["site"]["lamps"]:
    u, v, y = l["at"]
    if l["kind"] == "spot":
        lamp("SPOT", B(u, v, y - .012), (0, 0, -1), SPOT, spot_size=math.radians(84), spot_blend=.9)
    elif l["kind"] == "wall":
        for s in (1, -1):
            lamp("SPOT", B(u, v + l["way"][1] * .07, y + s * .1), (0, l["way"][1] * .05, s), WALL, size=.022, spot_size=math.radians(62), spot_blend=.75)
    elif l["kind"] == "post":
        lamp("POINT", B(u, v, y + .02), (0, 0, -1), POST, SOFT, size=.012)
AT = HOUSE["site"]["furniture"]
for (u, v), y in ((np.array(AT["table"]) + (-.32, .05), HOUSE["terrace"] + .748 + .19), (np.array(AT["sofa"]) + (-.68, .58), HOUSE["terrace"] + .326 + .16)):
    lamp("POINT", B(u, v, y), (0, 0, -1), CANDLE, SOFT, size=.01)
lamp("POINT", B(*STREET), (0, 0, -1), STREET_LIGHT, (1.0, .66, .34), size=.12)

# The windows: a lit room behind linen, brighter downstairs. The satin glass in the front door shows the hall's light.
panes = []
for o in HOUSE["openings"]:
    down = o["y0"] < 1
    strength = {"glazing": ROOM, "slide": ROOM, "glassdoor": ROOM}.get(o["kind"], ROOM * .8 if down else ROOM * (.7 if o["id"] in HOUSE["site"]["lit"] else 0))
    if o["kind"] == "door":
        strength = ROOM * .55 if o["id"].startswith("front") else 0
    a, b = np.array(o["a"], float), np.array(o["b"], float)
    d = (b - a) / np.linalg.norm(b - a)
    out = np.array([-d[1], d[0]])
    m = (a + b) / 2 - np.array([HOUSE["size"][0] / 2 + 1, DEP / 2])
    out = out if out @ m > 0 else -out
    if abs(d[0]) > .5:
        out = np.array([0, 1 if a[1] > DEP / 2 else -1])
    p, q = a + d * .05 - out * .1, b - d * .05 - out * .1
    if o["kind"] == "door":
        p, q = p + d * .1, q - d * .1
    ring = [B(*p, o["y0"] + .05), B(*q, o["y0"] + .05), B(*q, o["y1"] - .05), B(*p, o["y1"] - .05)]
    me = bpy.data.meshes.new(o["id"])
    me.from_pydata(ring, [], [(0, 1, 2, 3)])
    mat, e = glow(o["id"], WARM, strength)
    me.materials.append(mat)
    ob = bpy.data.objects.new(o["id"], me)
    scene.collection.objects.link(ob)
    panes.append((e, strength, o["id"]))
print("windows", {i: round(s, 2) for _, s, i in panes}, f"scene in {time.time() - t0:.0f} s", flush=True)

if "--look" in argv:
    k = argv.index("--look")
    eye, to = (Vector(B(*map(float, argv[k + i].split(",")))) for i in (2, 3))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = float(argv[k + 4]) if len(argv) > k + 4 and not argv[k + 4].startswith("--") else 24
    cam.location = eye
    cam.rotation_euler = (to - eye).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam
    sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = (.1, .16, .3, 1), .06
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    scene.render.filepath = argv[k + 1]
    bpy.ops.render.render(write_still=True)
    sys.exit(0)

bake = scene.render.bake
bake.margin, bake.margin_type, bake.use_clear = 2, "EXTEND", True
bpy.ops.object.select_all(action="DESELECT")
target.select_set(True)
bpy.context.view_layer.objects.active = target


def worked(what):
    """Irradiance on every texel, the first row at the top."""
    t = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=2)
    px = np.empty(W * H * 4 if page.channels == 4 else W * H * page.channels, np.float32)
    page.pixels.foreach_get(px)
    got = px.reshape(H, W, -1)[::-1, :, :3] * math.pi
    print(f"{what}: {time.time() - t:.0f} s, mean {got.mean():.3f}, 99 % {np.percentile(got, 99):.2f}, most {got.max():.2f}", flush=True)
    return got


sky.inputs["Strength"].default_value = 0
night = worked("evening")
for ob in lamps:
    ob.hide_render = True
for e, *_ in panes:
    e.inputs["Strength"].default_value = 0
sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = (1, 1, 1, 1), 1
day = worked("daylight").mean(2)
# What a face in the open gets that looks the same way: the sky above the ground's edge and what the grass throws back.
target.data.calc_loop_triangles()
up = np.zeros((H, W), np.float32)
faces = np.concatenate([m["P"][m["F"]] for m in lit])
ahead = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
up_of = ahead[:, 1] / np.maximum(np.linalg.norm(ahead, axis=1), 1e-9)
places = np.concatenate([m["L"][m["F"]] for m in lit])
for tri, y in zip(places, up_of):  # each piece's own rectangle: its faces all look one way
    if tri.sum() == 0:
        continue
    x0, y0 = np.floor(tri.min(0) * (W, H)).astype(int) - 2
    x1, y1 = np.ceil(tri.max(0) * (W, H)).astype(int) + 2
    up[max(y0, 0):y1, max(x0, 0):x1] = y
open_ = math.pi * (.5 * (1 + up) + .06 * .5 * (1 - up))
share = np.clip(day / open_, 0, 1)
night[:3, :4] = 0
share[:3, :4] = 1
both = np.zeros((H, W * 2, 4), np.float32)
both[:, :W, :3] = np.sqrt(np.clip(night / LIGHT_MAX, 0, 1))
both[:, W:, :3] = share[:, :, None]
both[:, :, 3] = 1
im = bpy.data.images.new("out", W * 2, H, alpha=False)
im.colorspace_settings.name = "Non-Color"
im.pixels.foreach_set(both[::-1].ravel())
im.filepath_raw, im.file_format = str(OUT), "WEBP"
im.save(filepath=str(OUT), quality=88)
print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB, done in {time.time() - t0:.0f} s; over {LIGHT_MAX}: {(night.max(2) > LIGHT_MAX).mean() * 100:.2f} %", flush=True)
