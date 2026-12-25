"""The evening light round a hand-made house and the daylight under its canopy, worked out beforehand in Blender (Cycles, on
the graphics card when there is one), for computers (web/src/world/houseLight.ts). One tool for every house; a house is a name.

  blender -b --python-exit-code 1 -P tools/house_light.py -- friends_house [--samples 2048] [--shade] [--look <file.png> eu,ev,ey tu,tv,ty [lens]]

Run it after the house's own tools: it reads web/public/models/<house>.glb and, where there is one, <house>_fine.glb (what the
light falls on, what stands in its way) and data/<house>.json. It writes web/public/models/<house>_light.webp: on the left what
the house's own lamps, its lit windows and the street lamps near it send on each face (the root of irradiance / LIGHT_MAX, in
red, green and blue), on the right how much of an open sky's light reaches it (1: as much as a face in the open that looks the
same way). A face's place is the second layer of texture places in the house's model (tools/light_places.py lays them out).
Into <house>_fine.glb it writes the same share for every corner of what stands in the garden (lay_shade), where that file keeps a
second number a corner for it (tools/garden_things.py save): the shade under a table and an eave. `--shade`: only that.

What data/<house>.json has to say (every place as [u, v, y] in the house's frame, y over its floor):
  frame     A, T, N: the frame's origin and its two ways in the world
  floor     relief: the floor in the relief's heights; model: the floor over the model's origin
  walls     name, a, b, out; openings: id, wall, kind, a, b, y0, y1 (kinds: ROOMS below); storeys.first: the floor upstairs
  light     size     the picture's size, one half of it: what the places were laid out for
            tones    per mesh with a place how much light it throws back (linear red, green, blue): all of them, no others
            out      meshes the light passes by: the panes, plain shapes the fine file takes the place of
            lamps    kind (LAMPS below), at, way ([u, v], a lamp on a wall: away from it), and where it differs strength, colour
            windows  per opening the share of a lit room's light it sends out; left out: by its kind downstairs, dark upstairs;
                     null: nothing stands behind it, as the finer file has the room itself
            fine     meshes of the finer file with places of their own (its rooms); the light falls on them too
            skyRoot  true: the right half has the root of the sky's share, for rooms, where little of it comes (the finer file says so too)
            sky      "grey": the daylight is a grey sky's, brightest overhead; left out: an even one, as the first houses have it
And where there is a data/<house>_probes.json: strips beside things in those rooms, whose light the things take over (tools/field_house_fine.py).
Its `through`: [strip, the one at the other side, how much of that one's light comes through], for curtains.
            street   the street lamps' heads near the house: [u, v, y, strength]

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
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if not argv or argv[0].startswith("--"):
    raise SystemExit("which house? blender -b -P tools/house_light.py -- <house> [...]: data/<house>.json has to be there")
NAME = argv[0]
ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "web/public/models"
OUT = MODELS / f"{NAME}_light.webp"
HOUSE = json.loads((ROOT / f"data/{NAME}.json").read_text(encoding="utf-8"))
LIGHT = HOUSE["light"]
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 2048
W, H = LIGHT["size"]
LIGHT_MAX = 6.0                # the irradiance a full 255 stands for (houseLight.ts has the same)
A, T, N = (np.array(HOUSE["frame"][k], float) for k in "ATN")
Z0 = HOUSE["floor"]["model"]
WALLS = {w["name"]: w for w in HOUSE["walls"]}
WARM, SOFT = (1.0, 0.72, 0.44), (1.0, 0.66, 0.36)
t0 = time.time()

# The lamps: how strong each kind shines (the light 1 m straight before it, the game's irradiance), its colour. spot: a round
# one in a ceiling, down; wall: a tube on a wall, up and down along it; down: a shaded one on a wall, down only; lantern: a
# clear glass one, all round; post: a low one along a path; candle.
LAMPS = {"spot": (7.5, WARM), "wall": (5.5, WARM), "down": (5.5, WARM), "lantern": (1.4, WARM), "post": (0.9, SOFT), "candle": (0.16, SOFT)}
STREET = (1.0, 0.66, 0.34)     # a street lamp's colour
ROOM = 1.15                    # what a lit room's window sends out (radiance), and the share of it by kind, downstairs
ROOMS = {"glazing": 1.0, "slide": 1.0, "glassdoor": 1.0, "french": 1.0, "window": 0.8}


def B(u, v, y):
    """A place in the house's frame, in Blender's axes (the model's own space: x, -z, y)."""
    p = T * u + N * v
    return Vector((p[0], -p[1], y + Z0))


def way(u, v, y):
    return Vector((T[0] * u + N[0] * v, -(T[1] * u + N[1] * v), y))


def read(path):
    """The meshes of a GLB: name, corners (x, y, z), normals, triangles, the second texture places, the number a corner (and where
    in the file its fellow stands: the first byte, the step), and the root's extras."""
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

    def fellow(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        return (28 + n + v.get("byteOffset", 0) + a.get("byteOffset", 0) + 1, v["byteStride"]) if a["type"] == "VEC2" else None

    out, extras = [], {}
    for node in doc["nodes"]:
        extras |= node.get("extras", {})
        if "mesh" not in node:
            continue
        for p in doc["meshes"][node["mesh"]]["primitives"]:
            q = p["attributes"]
            P = get(q["POSITION"]) * np.array(node.get("scale", (1, 1, 1))) + np.array(node.get("translation", (0, 0, 0)))
            out.append(dict(name=doc["meshes"][node["mesh"]]["name"], P=P, N=get(q["NORMAL"]), F=get(p["indices"]).reshape(-1, 3).astype(int), at=fellow(q["_MAT"]) if "_MAT" in q else None,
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


def even(h):
    """What an even sky of 1 and the grass under it send on a face whose normal's height is h."""
    return math.pi * (.5 * (1 + h) + .06 * .5 * (1 - h))


def grey(h):
    """And a grey sky as it is: three times as bright overhead as low down (the CIE's), nothing under the horizon and little just
    over it, where trees and houses stand."""
    return np.interp(h, TILT, GREY + .06 * GREY[-1] * .5 * (1 - TILT))


def overcast():
    """Make the sky that grey one."""
    nt = world.node_tree
    along = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(nt.nodes.new("ShaderNodeTexCoord").outputs["Generated"], along.inputs[0])
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.interpolation_type = "SMOOTHSTEP"
    ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value = 0, LOW_SKY
    nt.links.new(along.outputs["Z"], ramp.inputs["Value"])
    more = nt.nodes.new("ShaderNodeMath")
    more.operation = "MULTIPLY_ADD"
    more.inputs[1].default_value, more.inputs[2].default_value = 2 / 3, 1 / 3
    nt.links.new(along.outputs["Z"], more.inputs[0])
    both = nt.nodes.new("ShaderNodeMath")
    both.operation = "MULTIPLY"
    nt.links.new(ramp.outputs["Result"], both.inputs[0])
    nt.links.new(more.outputs[0], both.inputs[1])
    nt.links.new(both.outputs[0], sky.inputs["Color"])


# Ways spread evenly over the half of the world above the ground (x, y up, z), and how much of a grey sky's light each stands for.
LOW_SKY = .16  # the sine of the height up to which trees and houses hide it, more and more
WAYS = 2048
_k = np.arange(WAYS) + .5
DIRS = np.stack([np.sqrt(1 - (_k / WAYS) ** 2) * np.cos(_k * 2.399963), _k / WAYS, np.sqrt(1 - (_k / WAYS) ** 2) * np.sin(_k * 2.399963)], 1)
_s = np.clip(DIRS[:, 1] / LOW_SKY, 0, 1)
FROM_SKY = _s * _s * (3 - 2 * _s) * (1 + 2 * DIRS[:, 1]) / 3 * 2 * math.pi / WAYS
TILT = np.linspace(-1, 1, 81)
GREY = ((DIRS @ np.stack([np.sqrt(1 - TILT ** 2), TILT, 0 * TILT])).clip(0) * FROM_SKY[:, None]).sum(0)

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


TONES = LIGHT["tones"]
house, _ = read(MODELS / f"{NAME}.glb")
lit = [m for m in house if m["L"] is not None]
FINE = read(MODELS / f"{NAME}_fine.glb") if (MODELS / f"{NAME}_fine.glb").exists() else ([], {})
lit += [m for m in FINE[0] if m["name"] in LIGHT.get("fine", ())]
PROBES = ROOT / f"data/{NAME}_probes.json"
strips = json.loads(PROBES.read_text(encoding="utf-8")) if PROBES.exists() else {}
if strips:
    lit.append(dict(name="strips", P=np.array(strips["P"], float).reshape(-1, 3), L=np.array(strips["L"], float).reshape(-1, 2), M=None,
                    F=np.array([(4 * i + a, 4 * i + b, 4 * i + c) for i in range(len(strips["P"])) for a, b, c in ((0, 1, 2), (0, 2, 3))])))
assert {m["name"] for m in lit} == set(TONES), ("light.tones has to name the meshes with a place", sorted(m["name"] for m in lit))
P, F, L, slot, off = [], [], [], [], 0
for i, m in enumerate(lit):
    keep = (m["L"][m["F"]].sum((1, 2)) > 0)  # the roof has no place: it goes with what only stands in the way
    P.append(m["P"]), L.append(m["L"]), F.append(m["F"][keep] + off), slot.append(np.full(keep.sum(), i))
    off += len(m["P"])
    if (~keep).any():
        solid(m["name"] + "_roof", m["P"], m["F"][~keep], [matt(m["name"] + "_roof", TONES[m["name"]])])
target = solid("target", np.concatenate(P), np.concatenate(F), [matt(m["name"], TONES[m["name"]], True) for m in lit], np.concatenate(slot), np.concatenate(L))
for m in house:
    if m["L"] is None and m["name"] not in LIGHT["out"]:
        solid(m["name"], m["P"], m["F"], [matt(m["name"], (.07, .075, .08))])
fine, shines = FINE[0], []
if fine:
    extras = FINE[1]
    shines = [i for i, row in enumerate(extras["palette"]) if extras["kinds"][row[1]] in ("glow", "xmas")]
    for m in fine:
        if m["name"] in ("hf_things", "hf_inside", "hf_within"):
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
    ends = np.array([w[k] for w in HOUSE["walls"] for k in "ab"], float)
    u, v = (ends.min(0) + ends.max(0)) / 2
    mid = A + T * u + N * v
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
for l in LIGHT["lamps"]:
    u, v, y = l["at"]
    strength, colour = LAMPS[l["kind"]]
    strength, colour = l.get("strength", strength), l.get("colour", colour)
    if l["kind"] == "spot":
        lamp("SPOT", B(u, v, y - .012), (0, 0, -1), strength, colour, spot_size=math.radians(84), spot_blend=.9)
    elif l["kind"] in ("wall", "down"):
        du, dv = l["way"]
        for s in (1, -1)[l["kind"] == "down":]:
            lamp("SPOT", B(u + du * .07, v + dv * .07, y + s * .1), (du * .05, dv * .05, s), strength, colour, size=.022, spot_size=math.radians(62), spot_blend=.75)
    elif l["kind"] == "lantern":
        lamp("POINT", B(u, v, y), (0, 0, -1), strength, colour, size=.02)
    elif l["kind"] == "post":
        lamp("POINT", B(u, v, y + .02), (0, 0, -1), strength, colour, size=.012)
    elif l["kind"] == "candle":
        lamp("POINT", B(u, v, y), (0, 0, -1), strength, colour, size=.01)
for *at, strength in LIGHT["street"]:
    lamp("POINT", B(*at), (0, 0, -1), strength, STREET, size=.12)

# The windows: a lit room behind linen. A door sends light out only where `windows` says so (satin glass, a pane in it).
panes = []
first = HOUSE.get("storeys", {}).get("first", 2.6)
for o in HOUSE["openings"]:
    if LIGHT["windows"].get(o["id"], 0) is None:
        continue
    strength = ROOM * LIGHT["windows"].get(o["id"], ROOMS.get(o["kind"], 0) if o["y0"] < first - .3 else 0)
    a, b = np.array(o["a"], float), np.array(o["b"], float)
    d = (b - a) / np.linalg.norm(b - a)
    out = np.array(WALLS[o["wall"]]["out"], float)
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

def lay_shade():
    """The share of an open grey sky's light that comes to each corner of the fine pieces, ray by ray: straight from the sky, a
    little from what stands in its way, and off the ground, less where the piece stands close over it. Written into the file."""
    todo = [m for m in fine if m["at"] and m["name"] != "hf_glass" and not m["name"].startswith("hf_leaf_")]
    if not todo:
        return
    t = time.time()
    P, F, off = [], [], 0
    for m in [m for m in house if m["name"] not in LIGHT["out"]] + [m for m in fine if m["name"] == "hf_things"]:
        keep = m["F"] if m["M"] is None else m["F"][~np.isin(m["M"][m["F"][:, 0]], shines)]
        P.append(m["P"]), F.append(keep + off)
        off += len(m["P"])
    tree = BVHTree.FromPolygons(np.concatenate(P).tolist(), np.concatenate(F).tolist(), all_triangles=True)
    few = np.arange(0, WAYS, WAYS // 128) + np.arange(128) % 5  # some of the ways, not on one spiral arm
    up, light = DIRS[few], FROM_SKY[few] * FROM_SKY.sum() / FROM_SKY[few].sum()
    down, ground = up[::3] * (1, -1, 1), .15 * float(grey(1)) / math.pi * 2 * math.pi / len(up[::3])
    ways, power = np.concatenate([up, down]), np.concatenate([light, np.full(len(down), ground)])
    vec = [Vector(w) for w in ways]
    raw = bytearray((MODELS / f"{NAME}_fine.glb").read_bytes())
    rays = 0
    for m in todo:
        C, n = np.zeros_like(m["P"]), np.zeros(len(m["P"]))
        for c in range(3):  # a corner is judged a little way in from it: at its very edge the next piece stands
            np.add.at(C, m["F"][:, c], m["P"][m["F"]].mean(1))
            np.add.at(n, m["F"][:, c], 1)
        to = C / np.maximum(n, 1)[:, None] - m["P"]  # on a large piece further in: one dark corner would shade all of it
        P = m["P"] + to * (.15 + .25 * np.clip((np.linalg.norm(to, axis=1) - .05) / .15, 0, 1))[:, None] + m["N"] * .008
        _, one, back = np.unique(np.round(np.concatenate([P * 250, m["N"] * 5], 1)).astype(int), axis=0, return_index=True, return_inverse=True)
        got = np.zeros(len(one))
        for i, k in enumerate(one):
            cos = ways @ m["N"][k]
            use = np.nonzero(cos > .03)[0]
            p, sees = Vector(P[k]), 0.0
            for j in use:
                hit = tree.ray_cast(p, vec[j])[3]
                far = 1.0 if hit is None else .1 if ways[j][1] > 0 else min(1.0, .1 + hit / .8)
                sees += far * power[j] * cos[j]
            rays += len(use)
            got[i] = sees / max((power[use] * cos[use]).sum(), 1e-9)
        at, step = m["at"]
        for i, s in enumerate(np.clip(np.round(got[back.reshape(-1)] * 255), 8, 255).astype(int)):
            raw[at + i * step] = s
        print(f"shade on {m['name']}: {len(one)} places, mean {got.mean():.2f}", flush=True)
    (MODELS / f"{NAME}_fine.glb").write_bytes(raw)
    print(f"{rays / 1e6:.1f} million rays in {time.time() - t:.0f} s", flush=True)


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

lay_shade()
if "--shade" in argv:
    sys.exit(0)
sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = (1, 1, 1, 1), 0
in_open = even
if LIGHT.get("sky") == "grey":
    in_open = grey
    overcast()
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
sky.inputs["Strength"].default_value = 1
day = worked("daylight").mean(2)
# What a face in the open gets that looks the same way.
target.data.calc_loop_triangles()
up = np.zeros((H, W), np.float32)
faces = np.concatenate([m["P"][m["F"]] for m in lit])
ahead = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
big = np.linalg.norm(ahead, axis=1)
up_of = ahead[:, 1] / np.maximum(big, 1e-9)
places = np.concatenate([m["L"][m["F"]] for m in lit])
for tri, y, a in zip(places, up_of, big):  # each piece's own rectangle: its faces all look one way
    if tri.sum() == 0 or a < 1e-4:  # no place, or a sliver that looks nowhere
        continue
    x0, y0 = np.floor(tri.min(0) * (W, H)).astype(int) - 2
    x1, y1 = np.ceil(tri.max(0) * (W, H)).astype(int) + 2
    up[max(y0, 0):y1, max(x0, 0):x1] = y
share = np.clip(day / in_open(up), 0, 1)


def smooth(img, on, s):
    """A soft brush within `on`, `s` texels wide: nothing runs in from beside it."""
    n = math.ceil(3 * s)
    w = np.exp(-.5 * (np.arange(-n, n + 1) / s) ** 2)

    def run(a):
        for axis in (0, 1):
            a = np.apply_along_axis(lambda v: np.convolve(np.pad(v, n), w, "valid"), axis, a)
        return a
    return np.where(on, run(img * on) / np.maximum(run(on.astype(float)), 1e-9), img)


# The rooms are dim, a ceiling's share is told against the little that comes from below, and what grain the light has shows there: a brush over each piece.
for m in lit:
    if m["name"] not in LIGHT.get("fine", ()):
        continue
    piece = np.arange(len(m["P"]))
    for _ in range(12):  # the triangles that share corners are one piece
        low = piece[m["F"]].min(1)
        np.minimum.at(piece, m["F"].ravel(), np.repeat(low, 3))
    for p in np.unique(piece[m["F"][:, 0]]):
        at = m["L"][m["F"][piece[m["F"][:, 0]] == p].ravel()] * (W, H)
        (x0, y0), (x1, y1) = np.floor(at.min(0)).astype(int) - 2, np.ceil(at.max(0)).astype(int) + 2
        r = np.s_[max(y0, 0):y1, max(x0, 0):x1]
        on, wide = day[r] + night[r].sum(2) > 0, 2.4 if up[r].mean() < -.7 else .8
        share[r] = smooth(share[r], on, wide)
        for c in range(3):
            night[r][..., c] = smooth(night[r][..., c], on, wide * .6)
# Linen lets light through: what falls on one side of a curtain shows on its other side too, so it glows in a lit window.
if strips.get("through"):
    P4, L4 = np.array(strips["P"], float).reshape(-1, 4, 3), np.array(strips["L"], float).reshape(-1, 4, 2) * (W, H)
    was = night.copy(), share.copy()
    for i, j, much in strips["through"]:
        c = [int(np.linalg.norm(P4[j] - p, axis=1).argmin()) for p in P4[i]]  # which corner lies behind which
        o, a, b = L4[i, 0], L4[i, 1] - L4[i, 0], L4[i, 3] - L4[i, 0]
        o2, a2, b2 = L4[j, c[0]], L4[j, c[1]] - L4[j, c[0]], L4[j, c[3]] - L4[j, c[0]]
        (x0, y0), (x1, y1) = np.floor(L4[i].min(0)).astype(int) - 1, np.ceil(L4[i].max(0)).astype(int) + 1
        ys, xs = np.mgrid[y0:y1, x0:x1]
        at = np.stack([xs + .5, ys + .5], -1) - o
        s, t = np.clip(at @ a / (a @ a), .01, .99)[..., None], np.clip(at @ b / (b @ b), .01, .99)[..., None]
        there = np.floor(o2 + s * a2 + t * b2).astype(int)
        night[ys, xs] += much * was[0][there[..., 1], there[..., 0]]
        share[ys, xs] = np.minimum(1, share[ys, xs] + much * was[1][there[..., 1], there[..., 0]])
# Where nothing was worked out, the mean of what was beside it, ring by ring: a sill one or two texels high is read half beside its
# place, and found black there.
have = day > 0
for _ in range(8):
    n, sums = np.zeros((H, W), np.float32), np.zeros((H, W, 4), np.float32)
    all4 = np.concatenate([night, share[:, :, None]], 2) * have[:, :, None]
    for way in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
        n += np.roll(have, way, (0, 1))
        sums += np.roll(all4, way, (0, 1))
    new = ~have & (n > 0)
    mean = sums[new] / n[new][:, None]
    night[new], share[new] = mean[:, :3], mean[:, 3]
    have |= new
night[:3, :4] = 0
share[:3, :4] = 1
both = np.zeros((H, W * 2, 4), np.float32)
both[:, :W, :3] = np.sqrt(np.clip(night / LIGHT_MAX, 0, 1))
both[:, W:, :3] = (np.sqrt(share) if LIGHT.get("skyRoot") else share)[:, :, None]
both[:, :, 3] = 1
im = bpy.data.images.new("out", W * 2, H, alpha=False)
im.colorspace_settings.name = "Non-Color"
im.pixels.foreach_set(both[::-1].ravel())
im.filepath_raw, im.file_format = str(OUT), "WEBP"
im.save(filepath=str(OUT), quality=88)
print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB, done in {time.time() - t0:.0f} s; over {LIGHT_MAX}: {(night.max(2) > LIGHT_MAX).mean() * 100:.2f} %", flush=True)
