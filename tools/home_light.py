"""The light in a home's rooms, worked out beforehand in Blender (Cycles, on the graphics card when there is one).

  blender -b --python-exit-code 1 -P tools/home_light.py -- <work dir> [--samples 1024] [--only lamps,sky]
  blender -b --python-exit-code 1 -P tools/home_light.py -- <work dir> --seen [--samples 256]
  blender -b --python-exit-code 1 -P tools/home_light.py -- <work dir> --look <name=eu,ey,ed:tu,ty,td[:lens]> ... [--night] [--samples 128]

`work dir` holds rooms.json and rooms.npz, written by the home's own tool (tools/home_rooms.py Home.save); no home's data is
in here. The first writes the light as raw numbers beside them, for tools/home_pack.py. The second writes what each room
looks like all round from its middle, for what shines in it. The third only draws pictures, to judge the rooms by.

Four lights, kept apart so the game can mix them by the weather and the hour, each with every bounce, as irradiance / pi:
lamps (red, green, blue), flames, sky (the daylight without the sun, from a sky of 1 everywhere above the trees) and sun (a
midwinter sun, only what bounces: the game draws its direct light with real shadows). The floors, walls and ceilings (and
every flat face that was put among them) go on one picture; the pieces get a value a corner; and a grid of points through
the house gets a value for each of six ways (+u, -u, up, down, +d, -d), for what moves in there.
"""
import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
ROOT = Path(__file__).resolve().parents[1]
WORK = Path(argv[0])


def option(name, default):
    return argv[argv.index(name) + 1] if name in argv else default


ROUND, LOOK, NIGHT = "--seen" in argv, "--look" in argv, "--night" in argv
SAMPLES = int(option("--samples", 256 if ROUND else 128 if LOOK else 1024))
HEAD = json.loads((WORK / "rooms.json").read_text(encoding="utf-8"))
DATA = np.load(WORK / "rooms.npz")
SIZE = HEAD["size"]
SUN = (0.56, 0.27, 0.784)                                    # to midwinter's noon sun in the game's x, y, z

# The lamps by kind: Blender's light, its watts (only how they compare counts), its colour, and more.
WARM, SOFT, CLEAR = (1.0, 0.77, 0.52), (1.0, 0.72, 0.44), (1.0, 0.86, 0.68)
LAMPS = {
    "spot": ("SPOT", 13, WARM, dict(spot_size=math.radians(96), spot_blend=0.85, shadow_soft_size=0.03)),     # let into the ceiling
    "narrow": ("SPOT", 13, WARM, dict(spot_size=math.radians(50), spot_blend=0.7, shadow_soft_size=0.02)),    # on a picture, a niche
    "pendant": ("POINT", 14, WARM, dict(shadow_soft_size=0.04)),
    "dome": ("SPOT", 26, WARM, dict(spot_size=math.radians(140), spot_blend=0.35, shadow_soft_size=0.05)),    # under a shade that lets nothing by
    "shade": ("POINT", 9, SOFT, dict(shadow_soft_size=0.06)),                                                 # in a cloth shade
    "globe": ("POINT", 8, WARM, dict(shadow_soft_size=0.09)),
    "bulb": ("POINT", 3, SOFT, dict(shadow_soft_size=0.025)),
    "string": ("POINT", 0.35, (1.0, 0.68, 0.38), dict(shadow_soft_size=0.015)),
    "strip": ("AREA", 6, SOFT, {}),
    "panel": ("AREA", 16, CLEAR, {}),
    "candle": ("POINT", 0.35, (1.0, 0.56, 0.24), dict(shadow_soft_size=0.012)),
    "fire": ("AREA", 16, (1.0, 0.42, 0.14), {}),
}
FLAMES = {"candle", "fire"}
SETS = {0: "", 4: "_xmas", 8: "_plain"}                      # always there, only at Christmas, only when it is not


def V(p):
    """The game's x, y, z (y up) in Blender's axes."""
    return (p[0], -p[2], p[1])


def world(p):
    """(u, y, d) from the home's origin and floor, in the game's axes."""
    p, u, d, c = np.asarray(p, float), HEAD["u"], HEAD["d"], HEAD["corner"]
    return np.stack([c[0] + u[0] * p[..., 0] + d[0] * p[..., 2], p[..., 1], c[1] + u[1] * p[..., 0] + d[1] * p[..., 2]], -1)


# ---------------------------------------------------------------- the scene
t0 = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
prefs = bpy.context.preferences.addons["cycles"].preferences
scene.render.engine = "CYCLES"
for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            print("on", kind, [d.name for d in prefs.devices if d.use], flush=True)
            break
    except TypeError:
        continue
c = scene.cycles
c.samples, c.use_adaptive_sampling = SAMPLES, False
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 12, 10, 4 if ROUND or LOOK else 1, 24
c.caustics_reflective = c.caustics_refractive = False
c.sample_clamp_indirect = 8.0
raw = "Raw" if "Raw" in [v.identifier for v in type(scene.view_settings).bl_rna.properties["view_transform"].enum_items] else "Standard"
scene.view_settings.view_transform = "AgX" if LOOK else raw

ROWS = HEAD["palette"]
COL = np.array([[*np.clip(r["linear"], 0, 0.9), 1.0] for r in ROWS], np.float32)
SHEER = np.array([r["kind"] == "sheer" for r in ROWS])


def tree(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    return m, nt, nt.nodes.new("ShaderNodeOutputMaterial")


def matt(name="room", through=0.0, sheer=False):
    """Matt, in the colour its corners carry. `through`: the share of light that goes by (a plant's leaves); a sheer curtain
    glows with the light behind it."""
    m, nt, out = tree(name)
    col = nt.nodes.new("ShaderNodeVertexColor")
    col.layer_name = "col"
    b = nt.nodes.new("ShaderNodeBsdfDiffuse")
    nt.links.new(col.outputs["Color"], b.inputs["Color"])
    last = b.outputs[0]
    if sheer:
        t, mix = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(col.outputs["Color"], t.inputs["Color"])
        mix.inputs[0].default_value = 0.5
        nt.links.new(last, mix.inputs[1])
        nt.links.new(t.outputs[0], mix.inputs[2])
        last = mix.outputs[0]
    if through:
        clear, mix = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
        mix.inputs[0].default_value = 1 - through
        nt.links.new(clear.outputs[0], mix.inputs[1])
        nt.links.new(last, mix.inputs[2])
        last = mix.outputs[0]
    nt.links.new(last, out.inputs[0])
    return m


def seen_material(i, row):
    """For the pictures and what shines: near enough what the game's shader makes of it."""
    m = bpy.data.materials.new(f"{i} {row['mat']}")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*row["linear"], 1)
    b.inputs["Roughness"].default_value = row["rough"]
    b.inputs["Metallic"].default_value = row["metal"]
    k = row["kind"]
    if k in ("glow", "flame", "fire", "shade", "glow_soft"):
        b.inputs["Emission Color"].default_value = (*row["linear"], 1)
        b.inputs["Emission Strength"].default_value = {"glow": 14, "flame": 20, "fire": 5, "shade": 1.8, "glow_soft": 2}[k]
    if k in ("glass", "water"):
        b.inputs["Transmission Weight"].default_value = 1
        b.inputs["IOR"].default_value = 1.12
    if k in ("sheer", "leaves", "needles"):
        out = nt.nodes["Material Output"]
        clear, mix = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
        t, half = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader")
        t.inputs["Color"].default_value = (*row["linear"], 1)
        half.inputs[0].default_value = 0.5
        nt.links.new(b.outputs[0], half.inputs[1])
        nt.links.new(t.outputs[0], half.inputs[2])
        mix.inputs[0].default_value = 0.7 if k == "sheer" else 0.6
        nt.links.new(clear.outputs[0], mix.inputs[1])
        nt.links.new(half.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs[0])
    if k.startswith("tile") or k == "planks":
        size = {"tile_big": (0.8, 0.8), "tile_stone": (0.6, 0.6), "tile_stick": (0.07, 0.24), "planks": (1.9, 0.19)}.get(k, (0.45, 0.45))
        uv, t = nt.nodes.new("ShaderNodeUVMap"), nt.nodes.new("ShaderNodeTexBrick")
        uv.uv_map = "metres"
        t.offset = 0.37 if k == "planks" else 0
        t.inputs["Scale"].default_value = 1
        t.inputs["Brick Width"].default_value, t.inputs["Row Height"].default_value = size
        t.inputs["Mortar Size"].default_value = 0.002
        t.inputs["Color1"].default_value = (*row["linear"], 1)
        t.inputs["Color2"].default_value = (*[v * (0.72 if k == "planks" else 0.92) for v in row["linear"]], 1)
        t.inputs["Mortar"].default_value = (*[v * 0.6 for v in row["linear"]], 1)
        nt.links.new(uv.outputs[0], t.inputs["Vector"])
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return m


def mesh(name, P, N, faces, col, mats, slots=None, metres=None, light=None):
    me = bpy.data.meshes.new(name)
    P, faces = np.asarray(P, np.float32), np.asarray(faces, np.int32)
    me.vertices.add(len(P))
    me.vertices.foreach_set("co", np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).ravel())
    me.loops.add(len(faces) * 3)
    me.loops.foreach_set("vertex_index", faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(len(faces), dtype=np.int32) * 3)
    for m in mats:
        me.materials.append(m)
    if slots is not None:
        me.polygons.foreach_set("material_index", np.asarray(slots, np.int32))
    me.update(calc_edges=True)
    a = me.color_attributes.new("col", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.asarray(col, np.float32).ravel())
    me.color_attributes.new("bake", "FLOAT_COLOR", "POINT")
    for key, uv in (("light", light), ("metres", metres)):
        if uv is not None:
            me.uv_layers.new(name=key).data.foreach_set("uv", np.asarray(uv, np.float32)[faces.ravel()].ravel())
    N = np.asarray(N, float)
    me.normals_split_custom_set_from_vertices(np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1).tolist())
    me.color_attributes.active_color = me.color_attributes["bake"]
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def outside():
    """What stands round the rooms and keeps the daylight off: the home's own outside, its garden, open ground."""
    shades = {}

    def grey(v):
        if v not in shades:
            m, nt, out = tree(f"outside {v}")
            b = nt.nodes.new("ShaderNodeBsdfDiffuse")
            b.inputs["Color"].default_value = (v, v * 0.98, v * 0.94, 1)
            nt.links.new(b.outputs[0], out.inputs[0])
            shades[v] = m
        return shades[v]
    for item in HEAD["outside"]:
        if "glb" in item:
            before = set(scene.objects)
            bpy.ops.import_scene.gltf(filepath=str(ROOT / item["glb"]))
            for o in set(scene.objects) - before:
                if o.type != "MESH":
                    continue
                if any(s.material and s.material.name.split(".")[0] in item.get("drop", ()) for s in o.material_slots):
                    bpy.data.objects.remove(o)
                    continue
                for s in o.material_slots:
                    s.material = grey(item.get("grey", 0.45))
                if o.parent is None or o.parent.type != "MESH":
                    o.matrix_world = Matrix.Translation((0, 0, item.get("lift", 0.0))) @ o.matrix_world
        elif "box" in item:                                  # u0, u1, y0, y1, d0, d1
            u0, u1, y0, y1, d0, d1 = item["box"]
            P = world(np.array([(u, y, d) for u in (u0, u1) for y in (y0, y1) for d in (d0, d1)]))
            me = bpy.data.meshes.new("box")
            me.from_pydata([V(p) for p in P], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
            me.materials.append(grey(item.get("grey", 0.45)))
            scene.collection.objects.link(bpy.data.objects.new("box", me))
    land = next((item for item in HEAD["outside"] if "ground" in item), dict(ground=-0.1))
    y = land["ground"]
    me = bpy.data.meshes.new("ground")
    me.from_pydata([(-150, -150, y), (150, -150, y), (150, 150, y), (-150, 150, y)], [], [(0, 1, 2, 3)])
    me.materials.append(grey(land.get("grey", 0.2)))
    scene.collection.objects.link(bpy.data.objects.new("ground", me))


def lamps():
    out, count = ([], []), {}
    for l in HEAD["lamps"]:
        if l["season"] == "!christmas":
            continue
        kind, watts, colour, more = LAMPS[l["kind"]]
        d = bpy.data.lights.new(l["kind"], kind)
        d.color = l.get("colour", colour)
        for k, v in more.items():
            setattr(d, k, v)
        if kind == "AREA":
            d.shape = "RECTANGLE"
            d.size, d.size_y = (0.3, 0.24) if l["kind"] == "fire" else (l["long"], l.get("wide", 0.015))
            if l["kind"] == "strip":
                watts *= l["long"]
            elif l["kind"] == "panel":
                watts *= l["long"] * l["wide"] / 0.36
        if "size" in l and kind != "AREA":
            d.shadow_soft_size = l["size"]
        d.energy = watts * l.get("w", 1)
        ob = bpy.data.objects.new(l["kind"], d)
        along, z = Vector(V(l["along"])), -Vector(V(l["way"]))          # a light shines along its own -z
        x = (along - z * along.dot(z)).normalized() if abs(along.dot(z)) < 0.99 else z.orthogonal().normalized()
        ob.matrix_world = Matrix.Translation(V(l["at"])) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
        scene.collection.objects.link(ob)
        out[l["kind"] in FLAMES].append(ob)
        count[l["kind"]] = count.get(l["kind"], 0) + 1
    print("lamps", count, flush=True)
    return out


def sky(strength):
    """A clear winter sky: 1 overhead, a little less low down, dark trees and houses under 8 degrees."""
    w = bpy.data.worlds.new("sky")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg, geo, sep, ramp = nt.nodes["Background"], nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.06, (0.16, 0.17, 0.15, 1)
    e[1].position, e[1].color = 0.17, (0.86, 0.9, 0.95, 1)
    e.new(1.0).color = (1, 1, 1, 1)
    neg = nt.nodes.new("ShaderNodeVectorMath")
    neg.operation = "SCALE"
    neg.inputs["Scale"].default_value = -1.0
    nt.links.new(geo.outputs["Incoming"], neg.inputs[0])
    nt.links.new(neg.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength
    return bg


def things(what, mats, season, part="solid"):
    """The pieces of one season as a mesh. What shines keeps its corners but has no faces: it stops no light. `part` (for the
    pictures): "solid" or "glow"."""
    what_, F, M = DATA["things_C"], DATA["things_F"], DATA["things_M"]
    P, N, T = DATA["things_P"], DATA["things_N"], DATA["things_T"]
    mine = (what_ & 12) == season
    if not mine.any():
        return None, None
    kind, slot = what_ & 3, M[F[:, 0]]
    keep = mine & ((kind == 2) == (part == "glow"))
    corners = np.zeros(len(P), bool)
    corners[F[mine].ravel()] = True
    at = np.cumsum(corners) - 1
    slots = slot[keep] if what == "looks" else np.where(SHEER[slot[keep]], 2, np.where(kind[keep] == 1, 1, 0))
    return mesh(f"things{SETS[season]}", P[corners], N[corners], at[F[keep]], COL[M[corners]], mats, slots, T[corners]), corners


sun = bpy.data.lights.new("sun", "SUN")
sun.angle, sun.energy = math.radians(0.6), math.pi
sun_ob = bpy.data.objects.new("sun", sun)
sun_ob.rotation_euler = Vector(V(SUN)).to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(sun_ob)
sky_bg = sky(1.0)
outside()
lamp_obs, flame_obs = lamps()

if LOOK or ROUND:
    looks = [seen_material(i, r) for i, r in enumerate(ROWS)]
    mesh("shell", DATA["shell_P"], DATA["shell_N"], DATA["shell_F"], COL[DATA["shell_M"]], looks, DATA["shell_M"][DATA["shell_F"][:, 0]], DATA["shell_T"])
    glows = []
    for season in (0, 4):
        things("looks", looks, season)
        ob, _ = things("looks", looks, season, "glow")
        if ob:
            ob.visible_shadow = ob.visible_diffuse = False                    # the lamps hang inside their own bulbs
            glows.append(ob)
    if "glass_P" in DATA:
        P = DATA["glass_P"]
        mesh("glass", P, DATA["glass_N"], DATA["glass_F"], COL[DATA["glass_M"]], looks, DATA["glass_M"][DATA["glass_F"][:, 0]], np.zeros((len(P), 2)))
    c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
    cam = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
    cam.data.clip_start = 0.02
    scene.collection.objects.link(cam)
    scene.camera = cam

if ROUND:
    cam.data.type = "PANO"
    (cam.data if hasattr(cam.data, "panorama_type") else cam.data.cycles).panorama_type = "EQUIRECTANGULAR"
    cam.rotation_euler = (math.pi / 2, 0, 0)                                   # looks along +y, its up is up
    W, H = 1024, 512
    scene.render.resolution_x, scene.render.resolution_y = W, H
    scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "OPEN_EXR", "16"
    got = {}
    for what in ("lamps", "sky"):
        sky_bg.inputs["Strength"].default_value = float(what == "sky")
        sun_ob.hide_render = True
        for o in glows + lamp_obs + flame_obs:
            o.hide_render = what != "lamps"
        for i, room in enumerate(HEAD["rooms"]):
            cam.location = V(room["at"])
            scene.render.filepath = str(WORK / "seen.exr")
            bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(scene.render.filepath)
            px = np.empty(W * H * 4, np.float32)
            im.pixels.foreach_get(px)
            bpy.data.images.remove(im)
            got[f"{i}_{what}"] = px.reshape(H, W, 4)[:, :, :3].astype(np.float16)   # the lowest row first
            print(f"room {i} by its {what}: mean {px.reshape(-1, 4)[:, :3].mean():.4f}", flush=True)
    np.savez(WORK / "seen.npz", **got)
    (WORK / "seen.exr").unlink(missing_ok=True)
    print(f"done in {time.time() - t0:.0f} s", flush=True)
    sys.exit(0)

if LOOK:
    sky_bg.inputs["Strength"].default_value = 0.004 if NIGHT else 5.0
    sun.energy = 0.0 if NIGHT else 24.0
    scene.view_settings.exposure = 0.35 if NIGHT else -0.35
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    cam.data.sensor_width = 36
    for a in argv[argv.index("--look") + 1:]:
        if a.startswith("--"):
            break
        name, rest = a.split("=")
        eye, to, *lens = rest.split(":")
        eye, to = (Vector(V(world([float(v) for v in p.split(",")]))) for p in (eye, to))
        cam.data.lens = float(lens[0]) if lens else 20
        cam.location = eye
        cam.rotation_euler = (to - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(WORK / f"look_{name}{'_night' if NIGHT else ''}.png")
        bpy.ops.render.render(write_still=True)
        print(name, f"{time.time() - t0:.0f} s", flush=True)
    sys.exit(0)

# ---------------------------------------------------------------- the four lights
page = bpy.data.images.new("page", SIZE, SIZE, float_buffer=True, alpha=True)
page.colorspace_settings.name = "Non-Color"
onto = matt("shell")
node = onto.node_tree.nodes.new("ShaderNodeTexImage")
node.image, node.interpolation = page, "Closest"
node.select = True
onto.node_tree.nodes.active = node
sets, corners = {}, {}
sets["shell"] = mesh("shell", DATA["shell_P"], DATA["shell_N"], DATA["shell_F"], COL[DATA["shell_M"]], [onto], None, DATA["shell_T"], DATA["shell_L"])
mats = [matt(), matt("cut", 0.45), matt("sheer", 0.35, True)]
for season, tail in SETS.items():
    ob, keep = things("light", mats, season)
    if ob:
        sets["things" + tail], corners["things" + tail] = ob, keep

# The points for what moves: a small triangle for each of six ways, that no ray but its own sees.
AT = DATA["probes"]
U, D = np.array([HEAD["u"][0], 0, HEAD["u"][1]]), np.array([HEAD["d"][0], 0, HEAD["d"][1]])
WAYS = np.array([U, -U, (0, 1, 0), (0, -1, 0), D, -D])
P, N, F = [], [], []
for w in WAYS:
    a = np.cross(w, (0.0, 1, 0) if abs(w[1]) < 0.5 else (1.0, 0, 0))
    a /= np.linalg.norm(a)
    b = np.cross(w, a)
    tri = np.array([a, -a / 2 + b * 0.87, -a / 2 - b * 0.87]) * 0.004
    if np.cross(tri[1] - tri[0], tri[2] - tri[0]) @ w < 0:
        tri = tri[::-1]
    P.append((AT[:, None] + tri + w * 0.002).reshape(-1, 3))
    N.append(np.tile(w, (len(AT) * 3, 1)))
P, N = np.concatenate(P), np.concatenate(N)
probes = mesh("probes", P, N, np.arange(len(P)).reshape(-1, 3), np.full((len(P), 4), 0.5), [matt("probe")])
for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_shadow"):
    setattr(probes, k, False)
sets["probes"] = probes

# A point inside a cupboard or a wall sees the backs of things: it doesn't count.
solid = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons]) for k, o in sets.items() if k in ("shell", "things")]
golden = [Vector((math.cos(i * 2.4) * math.sqrt(1 - z * z), math.sin(i * 2.4) * math.sqrt(1 - z * z), z)) for i, z in ((i, 1 - (i + 0.5) / 13) for i in range(26))]
valid = np.ones(len(AT), bool)
for i, p in enumerate(AT):
    back = seen = 0
    for w in golden:
        best = None
        for t in solid:
            hit, n, _, far = t.ray_cast(Vector(V(p)), w, 12)
            if hit is not None and (best is None or far < best[0]):
                best = (far, n.dot(w) > 0)
        if best:
            seen += 1
            back += best[1]
    valid[i] = back <= 0.3 * max(seen, 1) and seen > 0
print(f"{valid.sum()} of {len(valid)} points lie in the open", flush=True)

scene.render.bake.margin = 3
scene.render.bake.margin_type = "EXTEND"
print(f"scene in {time.time() - t0:.0f} s: " + ", ".join(f"{k} {len(o.data.vertices)}" for k, o in sets.items()), flush=True)


def clean(a):
    """A picture of light without its grain: Blender's own filter for that (OpenImageDenoise), in a scene of its own."""
    s = bpy.data.scenes.get("clean")
    if not s:
        s = bpy.data.scenes.new("clean")
        s.render.engine, s.cycles.samples, s.cycles.device = "CYCLES", 1, "CPU"
        s.camera = bpy.data.objects.new("clean", bpy.data.cameras.new("clean"))
        s.collection.objects.link(s.camera)
        s.render.resolution_x = s.render.resolution_y = SIZE
        s.render.resolution_percentage = 100
        f = s.render.image_settings
        f.file_format, f.color_depth, f.color_mode = "OPEN_EXR", "32", "RGB"
        s.view_settings.view_transform = scene.view_settings.view_transform
        grainy = bpy.data.images.new("grainy", SIZE, SIZE, float_buffer=True, alpha=True)
        grainy.colorspace_settings.name = "Non-Color"
        t = bpy.data.node_groups.new("clean", "CompositorNodeTree")
        t.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        s.compositing_node_group = t
        i, d, o = (t.nodes.new(n) for n in ("CompositorNodeImage", "CompositorNodeDenoise", "NodeGroupOutput"))
        i.image = grainy
        d.inputs["HDR"].default_value = True
        t.links.new(i.outputs[0], d.inputs["Image"])
        t.links.new(d.outputs[0], o.inputs[0])
    grainy = bpy.data.images["grainy"]
    grainy.pixels.foreach_set(np.concatenate([a.astype(np.float32), np.ones((SIZE, SIZE, 1), np.float32)], axis=2).ravel())
    grainy.update()
    s.render.filepath = str(WORK / "clean.exr")
    bpy.ops.render.render(write_still=True, scene="clean")
    im = bpy.data.images.load(s.render.filepath)
    im.colorspace_settings.name = "Non-Color"
    px = np.empty(SIZE * SIZE * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    Path(s.render.filepath).unlink()
    got = px.reshape(SIZE, SIZE, 4)[:, :, :3]
    assert abs(got.mean() - a.mean()) < 0.02 * a.mean() + 1e-5, (a.mean(), got.mean())
    return got


only = [s for s in option("--only", "").split(",") if s]
old = dict(np.load(WORK / "light.npz")) if only and (WORK / "light.npz").exists() else {}
light = {**old, "valid": valid}
# What stands in the rooms while each is lit.
WITH = {"shell": ("things", "things_xmas"), "things": ("things_xmas",), "things_xmas": ("things",), "things_plain": ("things",), "probes": ("things", "things_xmas")}
for what in ("lamps", "flames", "sky", "sun"):
    if only and what not in only:
        continue
    dark = what == "flames" and not flame_obs
    for o in lamp_obs:
        o.hide_render = what != "lamps"
    for o in flame_obs:
        o.hide_render = what != "flames"
    sun_ob.hide_render = what != "sun"
    sky_bg.inputs["Strength"].default_value = 1.0 if what == "sky" else 0.0
    for name, ob in sets.items():
        t = time.time()
        shape = (SIZE, SIZE, 3) if name == "shell" else (len(ob.data.vertices), 3)
        if dark:
            got = np.zeros(shape, np.float32)
        else:
            for k, o in sets.items():
                o.hide_render = not (k == name or k in WITH[name] or k == "shell")
            bpy.ops.object.select_all(action="DESELECT")
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            scene.render.bake.target = "IMAGE_TEXTURES" if name == "shell" else "VERTEX_COLORS"
            bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"} if what == "sun" else {"DIRECT", "INDIRECT"}, use_clear=True)
            if name == "shell":
                px = np.empty(SIZE * SIZE * 4, np.float32)
                page.pixels.foreach_get(px)
                got = clean(px.reshape(SIZE, SIZE, 4)[:, :, :3])
            else:
                px = np.empty(len(ob.data.vertices) * 4, np.float32)
                ob.data.color_attributes["bake"].data.foreach_get("color", px)
                got = px.reshape(-1, 4)[:, :3]
        if name == "probes":
            got = got.reshape(6, len(AT), 3, 3).mean(axis=2).transpose(1, 0, 2)
        elif name != "shell":                                # back in the order of all the pieces' corners
            whole = light.get(f"things_{what}", np.zeros((len(corners[name]), 3), np.float16)).copy()
            whole[corners[name]] = got
            got = whole
        light[f"{'things' if name.startswith('things') else name}_{what}"] = got.astype(np.float16)
        print(f"{what} on {name}: {time.time() - t:.1f} s, mean {got.mean():.4f}, 99.5 % {np.percentile(got, 99.5):.3f}", flush=True)
np.savez(WORK / "light.npz", **light)
print(f"done in {time.time() - t0:.0f} s", flush=True)
