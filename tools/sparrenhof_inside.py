"""The light in the café Sparrenhof, worked out beforehand in Blender (Cycles, on the graphics card when there is one).

  blender -b --python-exit-code 1 -P tools/sparrenhof_inside.py -- <work dir> [--samples 1024] [--outside <glb>]
  blender -b --python-exit-code 1 -P tools/sparrenhof_inside.py -- <work dir> --seen [--samples 192] [--outside <glb>]
  blender -b --python-exit-code 1 -P tools/sparrenhof_inside.py -- <dir> --look [names] [--night] [--samples 96]

`--cafe corner_cafe` with any of them: another café, made the same way (tools/<name>_plan.py and tools/<name>_rooms.py).

The first writes the light of the rooms (tools/sparrenhof_rooms.py) as raw numbers into the work dir, which
tools/sparrenhof_pack.py turns into the game's files. The second writes what each room looks like all round from its middle
(seen_<room>_<lamps|sky>.npy), for what shines in it. The third only draws pictures of the rooms, to judge them by.

Four lights, kept apart so the game can mix them by the weather and the hour, each with every bounce:
- lamps: all the lamps (red, green, blue);
- flames: the hearth and the candles, which flicker;
- sky: the daylight through the windows and the glazed doors, without the sun, from a sky of 1 everywhere above the wood;
- sun: a midwinter sun, only what bounces off the floors and walls (the game draws its direct light with real shadows).
All as irradiance / pi. The large flat faces go on one picture (shell_<light>.npy, the row of v 0 first); the pieces have a
value a corner (<version>_<light>.npy, in the order `corners` gives them).
"""
import importlib
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sparrenhof_kit import srgb  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
ROOT = Path(__file__).resolve().parents[1]
OUT = Path(argv[0])
OUT.mkdir(parents=True, exist_ok=True)


def option(name, default):
    return argv[argv.index(name) + 1] if name in argv else default


CAFE = option("--cafe", "sparrenhof")
own = importlib.import_module(f"{CAFE}_rooms")
SEEN, Rooms, corners, world, world_way = own.SEEN, own.Rooms, own.corners, own.world, own.world_way
THIN = getattr(own, "THIN", set())                           # cloth that lets part of the light by
# Pieces (how their names begin) so flat on a wall or a ceiling that all they would throw is the dark line under them: they take no light
# from it, as Low draws fewer of them and showed the lines of those it leaves out.
FLAT = tuple(getattr(own, "FLAT", ()))
# What stands round it: a model, how far that lies off (x, y, z), and what of it to leave out (the start of a mesh's name); `more`: more of them.
AROUND = getattr(own, "AROUND", dict(file=f"web/public/models/{CAFE}.glb", shift=(0.0, 0.0, 0.0), drop=()))

ROUND = "--seen" in argv
LOOK = "--look" in argv or ROUND
NIGHT = "--night" in argv
SAMPLES = int(option("--samples", 192 if ROUND else 48 if LOOK else 1024))
OUTSIDE = Path(option("--outside", ROOT / AROUND["file"]))
SIZE = 2048
GLOWS = {"glow", "glow_soft", "fire", "flame", "shade", "opal", "shade_woven"}      # what shines itself: no light falls on it, and it stops none
SUN = (0.56, 0.27, 0.784)                                    # to midwinter's noon sun in the game's x, y, z

# The lamps by kind: Blender's light, its watts (only how they compare counts), its colour, and more.
WARM = (1.0, 0.75, 0.48)
LAMPS = {
    "spot": ("SPOT", 11, WARM, dict(spot_size=math.radians(88), spot_blend=0.75, shadow_soft_size=0.03)),
    "pendant": ("POINT", 16, WARM, dict(shadow_soft_size=0.035)),
    "cage": ("POINT", 8, (1.0, 0.7, 0.42), dict(shadow_soft_size=0.03)),
    "shade": ("POINT", 5, WARM, dict(shadow_soft_size=0.05)),
    "globe": ("POINT", 7, WARM, dict(shadow_soft_size=0.1)),
    "string": ("POINT", 0.7, (1.0, 0.68, 0.38), dict(shadow_soft_size=0.02)),
    "strip": ("AREA", 5, WARM, {}),
    "panel": ("AREA", 9, (0.93, 0.97, 1.0), {}),
    "par": ("SPOT", 170, (1.0, 0.62, 0.38), dict(spot_size=math.radians(42), spot_blend=0.6, shadow_soft_size=0.06)),
    "candle": ("POINT", 0.35, (1.0, 0.56, 0.24), dict(shadow_soft_size=0.012)),
    "fire": ("AREA", 16, (1.0, 0.42, 0.14), {}),
}
FLAMES = {"candle", "fire"}


def V(p):
    """The model's x, y, z (y up) in Blender's axes."""
    return (p[0], -p[2], p[1])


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
scene.cycles.samples = SAMPLES
scene.cycles.use_adaptive_sampling = False
scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.glossy_bounces = 10, 8, 3 if LOOK else 1
scene.cycles.transparent_max_bounces = 24
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
scene.cycles.sample_clamp_indirect = 6.0
scene.view_settings.view_transform = "AgX"


def colours(palette):
    return np.array([[*(np.clip(np.where(np.array(srgb(r["color"])) <= 0.04045, np.array(srgb(r["color"])) / 12.92, ((np.array(srgb(r["color"])) + 0.055) / 1.055) ** 2.4), 0, 0.9)), 1.0] for r in palette.rows], np.float32)


def coloured(name="room"):
    """Matt, in the colour its corners carry."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, bsdf, col = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeBsdfDiffuse"), nt.nodes.new("ShaderNodeVertexColor")
    col.layer_name = "col"
    nt.links.new(col.outputs["Color"], bsdf.inputs["Color"])
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return m


def look_material(row, is_cut=False):
    """For the pictures only: near enough what the game's shader makes of it."""
    m = bpy.data.materials.new(row["mat"])
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    c = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in srgb(row["color"])]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = row["rough"]
    b.inputs["Metallic"].default_value = row["metal"]
    k = row["kind"]
    if k in GLOWS:
        b.inputs["Emission Color"].default_value = (*c, 1)
        b.inputs["Emission Strength"].default_value = {"glow": 14, "flame": 20, "fire": 5, "shade": 1.6, "shade_woven": 1.3, "opal": 1.6, "glow_soft": 2}[k]
    if k == "glass":
        b.inputs["Transmission Weight"].default_value = 1
        b.inputs["IOR"].default_value = 1.12
    if is_cut and k in ("needles", "leaves"):
        cut(nt, k)
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "metres"
    if k.startswith("tile") or k.startswith("brick"):
        size = {"tile_cream": (0.6, 0.6), "tile_marbled": (0.45, 0.45), "tile_quarry": (0.2, 0.2), "tile_wall": (0.2, 0.1), "brick_painted": (0.21, 0.065)}.get(k, (0.2, 0.2))
        t = nt.nodes.new("ShaderNodeTexBrick")
        t.offset = 0.5 if k in ("tile_wall", "brick_painted") else 0
        t.inputs["Scale"].default_value = 1
        t.inputs["Brick Width"].default_value, t.inputs["Row Height"].default_value = size
        t.inputs["Mortar Size"].default_value = 0.004 if k == "brick_painted" else 0.002
        t.inputs["Color1"].default_value = (*c, 1)
        t.inputs["Color2"].default_value = (*[v * (0.6 if k == "tile_marbled" else 0.88) for v in c], 1)
        t.inputs["Mortar"].default_value = (*[v * 0.55 for v in c], 1)
        nt.links.new(uv.outputs[0], t.inputs["Vector"])
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if k in ("wood", "boards", "boards_wall", "boards_ceiling"):
        n, sc, mix = nt.nodes.new("ShaderNodeTexNoise"), nt.nodes.new("ShaderNodeMapping"), nt.nodes.new("ShaderNodeMixRGB")
        sc.inputs["Scale"].default_value = (1.5, 28, 1) if k == "wood" else (28, 1.5, 1) if k == "boards_wall" else (1.5, 9, 1)
        nt.links.new(uv.outputs[0], sc.inputs[0])
        nt.links.new(sc.outputs[0], n.inputs["Vector"])
        mix.inputs[1].default_value, mix.inputs[2].default_value = (*[v * 0.6 for v in c], 1), (*[min(1, v * 1.35) for v in c], 1)
        nt.links.new(n.outputs[0], mix.inputs[0])
        nt.links.new(mix.outputs[0], b.inputs["Base Color"])
    return m


def cut(nt, kind):
    """The needles and the leaves' outlines, as the game's shader cuts them (web/src/world/sparrenhofLook.ts)."""
    def do(op, a, b=0.0, c=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b) if c is None else (a, b, c)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    uv, sep = nt.nodes.new("ShaderNodeUVMap"), nt.nodes.new("ShaderNodeSeparateXYZ")
    uv.uv_map = "metres"
    nt.links.new(uv.outputs[0], sep.inputs[0])
    x, y = sep.outputs["X"], sep.outputs["Y"]
    if kind == "needles":
        plume = do("GREATER_THAN", y, 1.5)
        across = do("DIVIDE", do("ABSOLUTE", do("SUBTRACT", do("SUBTRACT", y, 1.0), plume)), 0.1)
        lean = do("ADD", 0.011, do("MULTIPLY", plume, 0.05))
        c = do("DIVIDE", do("SUBTRACT", x, do("MULTIPLY", across, lean)), 0.0021)
        from_middle = do("ABSOLUTE", do("SUBTRACT", do("FRACT", c), 0.5))
        thick = do("SUBTRACT", 0.36, do("MULTIPLY", across, 0.24))
        keep = do("LESS_THAN", from_middle, thick)
    else:
        s, across = do("MULTIPLY", x, 10.0), do("ABSOLUTE", do("MULTIPLY", do("SUBTRACT", y, 1.0), 20.0))
        shape = do("POWER", do("MAXIMUM", do("SINE", do("MULTIPLY", do("POWER", do("MAXIMUM", s, 0.0), 0.62), math.pi)), 0.0), 0.75)
        keep = do("LESS_THAN", across, shape)
    clear, mix = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
    bsdf, out = nt.nodes["Principled BSDF"], nt.nodes["Material Output"]
    nt.links.new(keep, mix.inputs[0])
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(bsdf.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])


def thin(m):
    """What is cut lets part of the light by."""
    nt = m.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_DIFFUSE")
    clear, mix = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = 0.55
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(bsdf.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m


def mesh(name, P, N, faces, col, mats, slots=None, metres=None, light=None):
    """A mesh of these points; `faces` a table of triangles, or a list of rings."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([V(p) for p in P], [], [list(map(int, f)) for f in faces])
    a = me.color_attributes.new("col", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.asarray(col, np.float32).ravel())
    me.color_attributes.new("bake", "FLOAT_COLOR", "POINT")
    for m in mats:
        me.materials.append(m)
    if slots is not None:
        me.polygons.foreach_set("material_index", np.asarray(slots, np.int32))
    loops = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", loops)
    for key, uv in (("light", light), ("metres", metres)):
        if uv is not None:
            me.uv_layers.new(name=key).data.foreach_set("uv", np.asarray(uv, np.float32)[loops].ravel())
    me.normals_split_custom_set_from_vertices([V(n) for n in N])
    me.color_attributes.active_color = me.color_attributes["bake"]
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def shell(rooms, mats, looks=False):
    """The floors, walls and ceilings, each point with its place on the light's picture."""
    at, dens, pad = rooms.pack(SIZE)
    P, N, F, C, S, UV, L = [], [], [], [], [], [], []
    col = colours(rooms.palette)
    n = 0
    for f in rooms.faces:
        ring = world(f["P"])
        way = world_way(f["N"])
        x0, y0, along = at[f["chart"]]
        k = dens * rooms.charts[f["chart"]]["fine"]
        q = f["at"] * k + pad
        P.append(ring)
        N.append(np.tile(way, (len(ring), 1)))
        L.append((q if along else q[:, ::-1]) / SIZE + np.array([x0, y0]) / SIZE)
        UV.append(f["uv"])
        C.append(np.tile(col[f["mat"]], (len(ring), 1)))
        order = list(range(n, n + len(ring)))
        turn = np.cross(ring[1] - ring[0], ring[2] - ring[0])
        F.append(order if turn @ way > 0 else order[::-1])
        S.append(f["mat"] if looks else 0)
        n += len(ring)
    np.savez(OUT / "charts.npz", at=np.array([at[i] for i in range(len(rooms.charts))], float), dens=dens, pad=pad)
    return mesh("shell", np.concatenate(P), np.concatenate(N), F, np.concatenate(C), mats, S, np.concatenate(UV), np.concatenate(L))


def furniture(name, rooms, mats, want, looks=None, less=()):
    """The pieces whose season is in `want`, as one mesh, but for those whose name begins as one in `less`. What shines, and glass, keeps
    its corners but has no faces: they stop no light. `looks` (for the pictures): "solid", "glow" or "glass", only that part, in `mats`
    by colour."""
    col = colours(rooms.palette)
    kinds = [r["kind"] for r in rooms.palette.rows]
    glow, sheer = np.array([k in GLOWS for k in kinds]), np.array([r["mat"] in THIN for r in rooms.palette.rows])
    P, N, F, C, S, UV, n = [], [], [], [], [], [], 0
    for p, g, is_cut, pts, nor in corners(rooms, looks == "glass"):
        if p["season"] not in want or p["piece"].startswith(less):
            continue
        M = np.concatenate(g["M"]).astype(int)
        f = np.concatenate(g["F"])
        keep = np.ones(len(f), bool) if looks == "glass" else glow[M[f[:, 0]]] == (looks == "glow")
        P.append(pts), N.append(nor), C.append(col[M]), UV.append(np.concatenate(g["T"]))
        F.append(f[keep][:, ::-1] + n)
        # In the pictures a cut strip has its own look; what is solid in a leaf's colour (a stem) has the plain one.
        S.append(M[f[keep][:, 0]] + (len(kinds) if is_cut else 0) if looks else (is_cut | sheer[M[f[keep][:, 0]]]).astype(int))
        n += len(pts)
    if not P:
        return None
    return mesh(name, np.concatenate(P), np.concatenate(N), np.concatenate(F), np.concatenate(C), mats, np.concatenate(S), np.concatenate(UV))


def lamps(rooms):
    """The lamps where they hang: (the lamps' objects, the flames')."""
    out = ([], [])
    count = {}
    for p in rooms.places:
        if p["season"] == "!christmas":
            continue
        a = math.radians(p["turn"])
        ry = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
        for l in rooms.pieces[p["piece"]].lamps:
            kind, watts, colour, more = LAMPS[l["kind"]]
            q = world(ry @ np.array(l["at"]) + np.array([p["u"], p["y"], p["d"]]))
            way = world_way(ry @ np.array(l["way"]))
            d = bpy.data.lights.new(l["kind"], kind)
            d.color = l.get("colour", colour)
            for k, v in more.items():
                setattr(d, k, v)
            if kind == "AREA":
                d.shape = "RECTANGLE"
                d.size, d.size_y = (0.3, 0.24) if l["kind"] == "fire" else (l["long"], l.get("wide", 0.02))
                if l["kind"] == "strip":
                    watts *= l["long"]
                elif l["kind"] == "panel":
                    watts *= l["long"] * l["wide"] / 0.29
            if l["kind"] == "pendant":
                watts *= l["r"] / 0.17
            watts *= l.get("w", 1)
            d.energy = watts
            ob = bpy.data.objects.new(l["kind"], d)
            along = Vector(V(world_way(ry @ np.array([1.0, 0, 0]))))
            z = -Vector(V(way))                                  # a light shines along its own -z
            x = (along - z * along.dot(z)).normalized() if abs(along.dot(z)) < 0.99 else z.orthogonal().normalized()
            ob.matrix_world = Matrix.Translation(V(q)) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
            scene.collection.objects.link(ob)
            out[l["kind"] in FLAMES].append(ob)
            count[l["kind"]] = count.get(l["kind"], 0) + 1
    print("lamps", count, flush=True)
    return out


def outside():
    """What stands round the rooms and keeps the daylight off: the building's own outside, open ground, the wood; `more`: other models."""
    grey = bpy.data.materials.new("outside")
    grey.use_nodes = True
    grey.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.45, 0.44, 0.42, 1)
    for i, m in enumerate((AROUND, *AROUND.get("more", ()))):
        before = set(scene.objects)
        bpy.ops.import_scene.gltf(filepath=str(ROOT / m["file"] if i else OUTSIDE))
        for o in set(scene.objects) - before:
            if o.type != "MESH":
                continue
            if o.name.startswith(m.get("drop") or ("-",)) or any(s.material and s.material.name.split(".")[0].endswith("_in") for s in o.material_slots):
                bpy.data.objects.remove(o)
                continue
            o.matrix_world = Matrix.Translation(V(m["shift"])) @ o.matrix_world
            for s in o.material_slots:
                s.material = grey
    ground = bpy.data.materials.new("ground")
    ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.19, 0.15, 1)
    me = bpy.data.meshes.new("ground")
    me.from_pydata([(-150, -150, -0.12), (150, -150, -0.12), (150, 150, -0.12), (-150, 150, -0.12)], [], [(0, 1, 2, 3)])
    me.materials.append(ground)
    scene.collection.objects.link(bpy.data.objects.new("ground", me))


def sky(strength):
    """A clear winter sky: 1 overhead, a little less low down, the dark wood under 11 degrees."""
    w = bpy.data.worlds.new("sky")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg, geo, sep, ramp = nt.nodes["Background"], nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.10, (0.13, 0.14, 0.12, 1)
    e[1].position, e[1].color = 0.24, (0.86, 0.9, 0.95, 1)
    top = e.new(1.0)
    top.color = (1, 1, 1, 1)
    neg = nt.nodes.new("ShaderNodeVectorMath")
    neg.operation = "SCALE"
    neg.inputs["Scale"].default_value = -1.0
    nt.links.new(geo.outputs["Incoming"], neg.inputs[0])
    nt.links.new(neg.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength
    return bg


sun = bpy.data.lights.new("sun", "SUN")
sun.angle, sun.energy = math.radians(0.6), math.pi
sun_ob = bpy.data.objects.new("sun", sun)
sun_ob.rotation_euler = Vector(V(SUN)).to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(sun_ob)
sky_bg = sky(1.0)
full = Rooms(False)
outside()

if LOOK:
    # ------------------------------------------------------------ pictures of the rooms
    lamp_obs, flame_obs = lamps(full)
    looks = [look_material(r) for r in full.palette.rows]
    shell(full, looks, True)
    looks += [look_material(r, True) for r in full.palette.rows]
    furniture("things", full, looks, (None, "christmas"), "solid")
    furniture("glass", full, looks, (None, "christmas"), "glass")
    shining = furniture("glows", full, looks, (None, "christmas"), "glow")
    shining.visible_shadow = shining.visible_diffuse = False                  # the lamps hang inside their own bulbs
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    if ROUND:
        cam = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
        cam.data.type = "PANO"
        (cam.data if hasattr(cam.data, "panorama_type") else cam.data.cycles).panorama_type = "EQUIRECTANGULAR"
        cam.data.clip_start = 0.02
        cam.rotation_euler = (math.pi / 2, 0, 0)                               # looks along +y, its up is up
        scene.collection.objects.link(cam)
        scene.camera = cam
        scene.render.resolution_x, scene.render.resolution_y = 1024, 512
        scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "OPEN_EXR", "16"
        for what in ("lamps", "sky"):
            sky_bg.inputs["Strength"].default_value = float(what == "sky")
            sun_ob.hide_render = True
            shining.hide_render = what != "lamps"
            for o in lamp_obs + flame_obs:
                o.hide_render = what != "lamps"
            for room, (eye, _) in SEEN.items():
                cam.location = V(world(np.array(eye)))
                scene.render.filepath = str(OUT / f"seen_{room}_{what}.exr")
                bpy.ops.render.render(write_still=True)
                im = bpy.data.images.load(scene.render.filepath)
                px = np.empty(1024 * 512 * 4, np.float32)
                im.pixels.foreach_get(px)
                got = px.reshape(512, 1024, 4)[:, :, :3]                        # the lowest row first
                np.save(OUT / f"seen_{room}_{what}.npy", got.astype(np.float16))
                print(f"{room} by its {what}: mean {got.mean():.4f}, brightest {got.max():.2f}", flush=True)
        print(f"done in {time.time() - t0:.0f} s", flush=True)
        sys.exit(0)
    sky_bg.inputs["Strength"].default_value = 0.004 if NIGHT else 5.0
    sun.energy = 0.0 if NIGHT else 24.0
    scene.view_settings.exposure = 0.35 if NIGHT else -0.35
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    cam = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
    cam.data.sensor_width, cam.data.lens = 36, 18.5
    cam.data.clip_start = 0.05
    scene.collection.objects.link(cam)
    scene.camera = cam
    VIEWS = {       # the eye (u, over the floor, d), what it looks at
        "bar": ((5.4, 1.6, 2.0), (2.0, 1.15, 8.0)), "bar2": ((0.6, 1.6, 8.6), (3.6, 1.1, 1.0)), "hearth": ((3.2, 1.55, 4.9), (-0.7, 1.1, 7.2)), "counter": ((1.2, 1.6, 5.2), (4.6, 1.15, 8.6)),
        "lounge": ((6.9, 1.6, 8.2), (12.2, 0.95, 2.6)), "lounge2": ((13.2, 1.6, 2.2), (7.2, 1.0, 7.6)), "dining": ((13.3, 1.6, 9.2), (7.4, 0.9, 14.6)), "dining2": ((7.0, 1.6, 15.1), (13.2, 0.95, 10.0)),
        "hall": ((14.3, 1.65, 16.3), (3.4, 1.35, 24.6)), "hall2": ((3.4, 1.9, 17.0), (13.6, 1.3, 25.0)), "tree": ((11.6, 1.6, 23.6), (13.85, 1.5, 25.75)), "stage": ((7.2, 1.6, 22.6), (0.4, 1.2, 21.0)), "passage": ((-0.1, 1.6, 15.0), (0.0, 1.0, 9.6)),
        "wc": ((0.85, 1.6, 10.8), (1.9, 0.6, 9.8)), "kitchen": ((5.9, 1.6, 9.7), (2.6, 0.9, 14.6)), "taps": ((3.7, 1.5, 6.15), (5.0, 1.15, 7.4)), "table": ((9.6, 1.25, 11.3), (8.3, 0.75, 12.3)),
        "arch": ((3.6, 1.6, 3.9), (5.6, 1.2, 1.2)), "darts": ((9.3, 1.6, 6.9), (6.6, 1.6, 7.45)),
        "twigs": ((13.05, 1.35, 25.0), (13.7, 1.15, 25.6)), "vase": ((9.6, 1.3, 22.0), (8.55, 1.05, 23.2)), "rack": ((3.4, 1.65, 6.0), (2.6, 1.85, 7.2)), "green": ((8.0, 1.7, 12.6), (10.4, 2.3, 12.4)),
        "door_party": ((10.9, 1.6, 18.3), (10.2, 1.15, 15.5)), "door_terrace": ((11.7, 1.6, 11.7), (13.74, 1.05, 10.5)), "door_back": ((9.2, 1.6, 24.6), (8.3, 1.05, 26.8)), "door_swing": ((8.4, 1.6, 10.4), (6.5, 1.1, 11.2)),
        "door_bar": ((1.2, 1.6, 7.4), (-0.2, 1.05, 9.15)),
    }
    VIEWS = getattr(own, "VIEWS", VIEWS)
    names = [n for n in option("--look", "").split(",") if n in VIEWS] or list(VIEWS)
    for n in names:
        eye, to = (Vector(V(world(np.array(p)))) for p in VIEWS[n])
        cam.location = eye
        cam.rotation_euler = (to - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(OUT / f"{n}{'_night' if NIGHT else ''}.png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"{n}: {time.time() - t:.1f} s", flush=True)
    sys.exit(0)

# ---------------------------------------------------------------- the four lights
scene.view_settings.view_transform = "Raw" if "Raw" in [v.identifier for v in type(scene.view_settings).bl_rna.properties["view_transform"].enum_items] else "Standard"
lamp_obs, flame_obs = lamps(full)
light = Rooms(True)
paint = [coloured(), thin(coloured("cut"))]
page = bpy.data.images.new("page", SIZE, SIZE, float_buffer=True, alpha=True)
page.colorspace_settings.name = "Non-Color"
onto = coloured("shell")
node = onto.node_tree.nodes.new("ShaderNodeTexImage")
node.image, node.interpolation = page, "Closest"
node.select = True
onto.node_tree.nodes.active = node
sets = {
    "shell": shell(full, [onto]),
    "full": furniture("full", full, paint, (None,)), "full_xmas": furniture("full_xmas", full, paint, ("christmas",)), "full_plain": furniture("full_plain", full, paint, ("!christmas",)),
    "light": furniture("light", light, paint, (None,)), "light_xmas": furniture("light_xmas", light, paint, ("christmas",)), "light_plain": furniture("light_plain", light, paint, ("!christmas",)),
}
stand_in = furniture("stand_in", full, paint, (None,), less=FLAT) if FLAT else None     # in the place of "full" while the shell is lit
# What stands in the rooms while each is lit: the light version of the pieces only for its own.
WITH = {"shell": ("full", "full_xmas"), "full": ("full_xmas",), "full_xmas": ("full",), "full_plain": ("full",), "light": ("light_xmas",), "light_xmas": ("light",), "light_plain": ("light",)}
scene.render.bake.margin = 3
scene.render.bake.margin_type = "EXTEND"
print(f"scene in {time.time() - t0:.0f} s: " + ", ".join(f"{k} {len(o.data.vertices)}" for k, o in sets.items() if o), flush=True)
for name in [k for k, o in sets.items() if not o]:          # a café without pieces of that season
    for what in ("lamps", "flames", "sky", "sun"):
        np.save(OUT / f"{name}_{what}.npy", np.zeros((0, 3), np.float16))
    del sets[name]
only = [s for s in option("--only", "").split(",") if s]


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
        tree = bpy.data.node_groups.new("clean", "CompositorNodeTree")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        s.compositing_node_group = tree
        i, d, o = (tree.nodes.new(n) for n in ("CompositorNodeImage", "CompositorNodeDenoise", "NodeGroupOutput"))
        i.image = grainy
        d.inputs["HDR"].default_value = True
        tree.links.new(i.outputs[0], d.inputs["Image"])
        tree.links.new(d.outputs[0], o.inputs[0])
    grainy = bpy.data.images["grainy"]
    grainy.pixels.foreach_set(np.concatenate([a.astype(np.float32), np.ones((SIZE, SIZE, 1), np.float32)], axis=2).ravel())
    grainy.update()
    s.render.filepath = str(OUT / "clean.exr")
    bpy.ops.render.render(write_still=True, scene="clean")
    im = bpy.data.images.load(s.render.filepath)
    im.colorspace_settings.name = "Non-Color"
    px = np.empty(SIZE * SIZE * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    got = px.reshape(SIZE, SIZE, 4)[:, :, :3]
    assert abs(got.mean() - a.mean()) < 0.02 * a.mean() + 1e-5, (a.mean(), got.mean())
    return got


for what in ("lamps", "flames", "sky", "sun"):
    if only and what not in only:
        continue
    for o in lamp_obs:
        o.hide_render = what != "lamps"
    for o in flame_obs:
        o.hide_render = what != "flames"
    sun_ob.hide_render = what != "sun"
    sky_bg.inputs["Strength"].default_value = 1.0 if what == "sky" else 0.0
    for name, ob in sets.items():
        t = time.time()
        for k, o in sets.items():
            o.hide_render = not (k == name or k in WITH[name] or k == "shell") or bool(stand_in and name == "shell" and k == "full")
        if stand_in:
            stand_in.hide_render = name != "shell"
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
            me = ob.data
            px = np.empty(len(me.vertices) * 4, np.float32)
            me.color_attributes["bake"].data.foreach_get("color", px)
            got = px.reshape(-1, 4)[:, :3]
        np.save(OUT / f"{name}_{what}.npy", got.astype(np.float16))
        print(f"{what} on {name}: {time.time() - t:.1f} s, mean {got.mean():.4f}, 99.5 % {np.percentile(got, 99.5):.3f}", flush=True)
print(f"done in {time.time() - t0:.0f} s", flush=True)
