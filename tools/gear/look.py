"""The finish and the bake of the Zombies game's gear (tools/gear.py, tools/stakes.py), run inside Blender.

`surf` makes one worked surface: a paint, a bare steel, a rubber, a cloth or a wood, with what use does to it. The hard
edges wear through to what is under the finish, in patches and chips; long scratches cross the flats; dirt lies in the
corners, dust on what faces up, oil where it runs. All of it is worked out in the material from where a spot is and how
closed in it is, so a part needs no picture and no UVs of its own.

`bake_all` bakes colour, roughness, metal, normals and occlusion of one joined mesh onto one atlas; each value goes
through an emission shader, so a metal's colour is baked as it is (Cycles' own colour pass leaves metals black).
"""
import math
import os

import bpy
import numpy as np

import blender_kit as kit
from blender_kit import math_, mix, mixf, node, smooth, srgb

OUT = {}  # material name -> {"color", "rough", "metal"}: the sockets the bake reads


def _sock(nt, v, kind="ShaderNodeValue"):
    n = nt.nodes.new(kind)
    n.outputs[0].default_value = v
    return n.outputs[0]


def _noise(nt, pos, scale, detail=4.0, stretch=None, turn=None):
    n = node(nt, "ShaderNodeTexNoise", Scale=scale, Detail=detail)
    v = pos
    if stretch or turn:
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = stretch or (1, 1, 1)
        mp.inputs["Rotation"].default_value = turn or (0, 0, 0)
        nt.links.new(v, mp.inputs["Vector"])
        v = mp.outputs["Vector"]
    nt.links.new(v, n.inputs["Vector"])
    return n.outputs["Fac"]


def _edge(nt, dist):
    """How much of an outer edge this is: rays sent into the thing from here come out again within `dist`. 0 on a flat."""
    ao = node(nt, "ShaderNodeAmbientOcclusion", Distance=dist)
    ao.samples = 16
    ao.inside = True
    ao.only_local = True
    return math_(nt, "SUBTRACT", 1.0, ao.outputs["AO"])


def _open(nt, dist):
    ao = node(nt, "ShaderNodeAmbientOcclusion", Distance=dist)
    ao.samples = 12
    ao.only_local = True
    return ao.outputs["AO"]


def surf(name, base, rough, metal=0.0, under=("#8d9194", 0.3, 1.0), wear=0.6, chips=0.5, scratch=0.4, dust=0.3, grime=0.6,
         oil=0.0, vary=0.1, grain=(700.0, 0.25), cloth=None, wood=None, edge_r=0.0045):
    """A finish `base` (hex) with its roughness and metalness over `under` (hex, roughness, metal). `wear`, `chips`,
    `scratch`: how much of it has gone (0 to 1); `dust`, `grime`, `oil`: what lies on it. `cloth`: threads a metre;
    `wood`: (dark hex, rings a metre) for a grain along z."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    pos = geo.outputs["Position"]
    nz = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Normal"], nz.inputs[0])
    big, mid, fine = _noise(nt, pos, 9.0, 3.0), _noise(nt, pos, 55.0, 5.0), _noise(nt, pos, 210.0, 3.0)
    close, wide = _edge(nt, edge_r), _edge(nt, edge_r * 2.6)
    solid = math_(nt, "SUBTRACT", 1.0, math_(nt, "MULTIPLY", smooth(nt, close, 0.62, 0.8), 0.9))  # a thin sheet is no edge all over
    edge, near = math_(nt, "MULTIPLY", smooth(nt, close, 0.24, 0.46), solid), math_(nt, "MULTIPLY", smooth(nt, wide, 0.16, 0.42), solid)
    clear = smooth(nt, _open(nt, 0.012), 0.72, 0.96)  # an outer edge, not the bottom of a groove
    # Worn: the edges first, where the patches of noise let it.
    push = math_(nt, "ADD", math_(nt, "MULTIPLY", mid, 0.75), math_(nt, "MULTIPLY", big, 0.55))
    worn = math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", edge, clear), smooth(nt, push, 0.78 - 0.38 * wear, 0.98 - 0.38 * wear))
    chip = math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", near, clear), smooth(nt, math_(nt, "ADD", fine, math_(nt, "MULTIPLY", big, 0.35)), 0.92 - 0.2 * chips, 0.95 - 0.2 * chips))
    lines = None
    for turn, seed in (((0.5, 0.35, 0.9), 520.0), ((1.1, -0.6, -0.4), 640.0)):
        n = _noise(nt, pos, 1.0, 1.0, (7.0, seed, seed), turn)
        one = math_(nt, "MULTIPLY", smooth(nt, n, 0.735, 0.765), smooth(nt, big, 0.5, 0.62))
        lines = one if lines is None else math_(nt, "MAXIMUM", lines, one)
    lines = math_(nt, "MULTIPLY", lines, scratch)
    gone = math_(nt, "MAXIMUM", math_(nt, "MAXIMUM", worn, math_(nt, "MULTIPLY", chip, min(1.0, chips * 2))), lines, clamp=True)
    colour = srgb(base)
    bump = math_(nt, "MULTIPLY", _noise(nt, pos, grain[0], 2.0), grain[1])
    r = math_(nt, "ADD", rough, math_(nt, "MULTIPLY", math_(nt, "SUBTRACT", mid, 0.5), 0.22), clamp=True)
    if wood:
        ring = _noise(nt, pos, 1.0, 5.0, (wood[1], wood[1], 5.0))
        colour = mix(nt, colour, srgb(wood[0]), smooth(nt, ring, 0.38, 0.66))
        bump = math_(nt, "ADD", bump, math_(nt, "MULTIPLY", ring, 1.2))
    if cloth:
        # A weave: threads over and under, seen from the side the face turns to.
        threads = None
        for turn in ((0, 0, 0), (0, 0, 1.5708), (1.5708, 0, 0)):
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Rotation"].default_value = turn
            nt.links.new(pos, mp.inputs["Vector"])
            w = node(nt, "ShaderNodeTexWave", Scale=cloth / 20.0, Distortion=0.6)
            nt.links.new(mp.outputs["Vector"], w.inputs["Vector"])
            threads = w.outputs["Fac"] if threads is None else math_(nt, "MULTIPLY", math_(nt, "ADD", threads, w.outputs["Fac"]), 0.6)
        colour = mix(nt, colour, tuple(0.55 * c for c in srgb(base)[:3]) + (1.0,), math_(nt, "MULTIPLY", math_(nt, "SUBTRACT", 1.0, threads), 0.55, clamp=True))
        bump = math_(nt, "ADD", bump, math_(nt, "MULTIPLY", threads, 0.8))
    light = mix(nt, colour, (1, 1, 1, 1), vary * 0.5)
    deep = mix(nt, colour, (0.02, 0.018, 0.015, 1), vary)
    c = mix(nt, deep, light, smooth(nt, big, 0.3, 0.7))
    c = mix(nt, c, srgb(under[0]), gone)
    r = mixf(nt, r, under[1], gone)
    me = mixf(nt, metal, under[2], gone)
    if oil:
        run = _noise(nt, pos, 1.0, 3.0, (38.0, 38.0, 9.0))
        wet = math_(nt, "MULTIPLY", smooth(nt, run, 0.5, 0.62), math_(nt, "SUBTRACT", 1.0, smooth(nt, _open(nt, 0.05), 0.35, 0.8)))
        wet = math_(nt, "MULTIPLY", wet, oil, clamp=True)
        c = mix(nt, c, srgb("#17130e"), math_(nt, "MULTIPLY", wet, 0.8))
        r = mixf(nt, r, 0.2, wet)
    if grime:
        shut = math_(nt, "SUBTRACT", 1.0, smooth(nt, _open(nt, 0.02), 0.35, 0.9))
        dirt = math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", shut, smooth(nt, mid, 0.25, 0.6)), grime, clamp=True)
        c = mix(nt, c, srgb("#2b241b"), math_(nt, "MULTIPLY", dirt, 0.85))
        r = mixf(nt, r, 0.85, dirt)
        me = mixf(nt, me, 0.0, dirt)
    if dust:
        up = math_(nt, "MULTIPLY", smooth(nt, nz.outputs["Z"], 0.35, 0.95), smooth(nt, math_(nt, "ADD", math_(nt, "MULTIPLY", big, 0.6), math_(nt, "MULTIPLY", mid, 0.4)), 0.4, 0.68))
        up = math_(nt, "MULTIPLY", up, dust, clamp=True)
        c = mix(nt, c, srgb("#8d816b"), math_(nt, "MULTIPLY", up, 0.8))
        r = mixf(nt, r, 0.95, up)
        me = mixf(nt, me, 0.0, up)
    nt.links.new(c, p.inputs["Base Color"])
    nt.links.new(r, p.inputs["Roughness"])
    nt.links.new(me, p.inputs["Metallic"])
    b = node(nt, "ShaderNodeBump", Strength=0.55, Distance=0.0006)
    nt.links.new(math_(nt, "SUBTRACT", bump, math_(nt, "MULTIPLY", gone, 0.9)), b.inputs["Height"])
    nt.links.new(b.outputs["Normal"], p.inputs["Normal"])
    OUT[name] = {"color": c, "rough": r, "metal": me}
    return m


def layout(obj, weights, margin):
    """One atlas for all of `obj`: its faces unwrapped by their angles, the islands of item i (face attribute 'item') at
    weights[i] times the size of the others, packed."""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    while obj.data.uv_layers:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    obj.data.uv_layers.new(name="atlas")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.6, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    me = obj.data
    n = len(me.loops)
    uv = np.empty(n * 2, dtype=np.float32)
    me.uv_layers["atlas"].data.foreach_get("uv", uv)
    item = np.empty(len(me.polygons), dtype=np.int32)
    me.attributes["item"].data.foreach_get("value", item)
    total = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get("loop_total", total)
    k = np.repeat(np.asarray(weights, dtype=np.float32)[item], total)
    uv = uv.reshape(-1, 2) * k[:, None]
    me.uv_layers["atlas"].data.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=margin, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    me.uv_layers["atlas"].data.foreach_get("uv", uv2 := np.empty(n * 2, dtype=np.float32))
    print("atlas", uv2.reshape(-1, 2).min(0), uv2.reshape(-1, 2).max(0))


def _emit(obj, kind):
    """Every material of `obj` shows its `kind` as light; returns how to undo it."""
    back = []
    for m in obj.data.materials:
        nt = m.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        was = out.inputs["Surface"].links[0].from_socket
        e = nt.nodes.new("ShaderNodeEmission")
        s = OUT[m.name][kind]
        if isinstance(s, (int, float)):
            e.inputs["Color"].default_value = (s, s, s, 1)
        elif isinstance(s, tuple):
            e.inputs["Color"].default_value = s
        else:
            nt.links.new(s, e.inputs["Color"])
        nt.links.new(e.outputs[0], out.inputs["Surface"])
        back.append((nt, e, was, out))
    return back


def bake_all(obj, size, samples=24):
    """{"color", "rough", "metal", "normal", "ao"} of `obj` on its atlas, as images of `size` across."""
    imgs = {}
    sc = bpy.context.scene
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for kind in ("color", "rough", "metal", "normal", "ao"):
        im = bpy.data.images.new(f"{obj.name.lower()}_{kind}", size, size, alpha=False, float_buffer=kind == "normal")
        im.colorspace_settings.name = "sRGB" if kind == "color" else "Non-Color"
        imgs[kind] = im
        kit.target(obj, im)
        back = _emit(obj, kind) if kind in ("color", "rough", "metal") else []
        for m in obj.data.materials:
            m.node_tree.nodes.active = m.node_tree.nodes["bake_target"]
        sc.cycles.samples = {"ao": 256, "normal": 16}.get(kind, samples)
        extra = {"normal_space": "TANGENT"} if kind == "normal" else {}
        bpy.ops.object.bake(type={"normal": "NORMAL", "ao": "AO"}.get(kind, "EMIT"), margin=8, use_clear=True, **extra)
        for nt, e, was, out in back:
            nt.links.new(was, out.inputs["Surface"])
            nt.nodes.remove(e)
        print("baked", kind, flush=True)
    return imgs


def maps(imgs, folder, prefix, dark=0.3, small=2):
    """The three pictures the game reads, as PNG files in `folder`: <prefix>_color (the occlusion in it, `dark` where
    nothing gets in), <prefix>_normal, <prefix>_orm (occlusion, roughness, metal), those two 1/`small` of its size."""
    os.makedirs(folder, exist_ok=True)
    px = {k: kit.px(v) for k, v in imgs.items()}
    h, w = px["color"].shape[:2]
    ao = px["ao"][..., :1]
    base = px["color"].copy()
    base[..., :3] *= dark + (1 - dark) * ao ** 1.1
    orm = np.ones((h, w, 4), dtype=np.float32)
    orm[..., 0], orm[..., 1], orm[..., 2] = ao[..., 0], px["rough"][..., 0], px["metal"][..., 0]
    out = {}
    for kind, data, cs in (("color", base, "sRGB"), ("normal", px["normal"], "Non-Color"), ("orm", orm, "Non-Color")):
        im = bpy.data.images.new(f"{prefix}_{kind}", w, h, alpha=False)
        im.colorspace_settings.name = cs
        im.pixels.foreach_set(np.ascontiguousarray(data[..., :4], dtype=np.float32).ravel())
        if kind != "color" and small > 1:
            im.scale(w // small, h // small)
        im.filepath_raw = os.path.join(folder, f"{prefix}_{kind}.png")
        im.file_format = "PNG"
        im.save()
        out[kind] = im
    return out


def baked_material(name, imgs):
    """One material of the baked maps, for the previews and the lighter copies."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]

    def image(im):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = im
        return n

    nt.links.new(image(imgs["color"]).outputs["Color"], p.inputs["Base Color"])
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(image(imgs["orm"]).outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], p.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], p.inputs["Metallic"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(image(imgs["normal"]).outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], p.inputs["Normal"])
    m.use_backface_culling = True
    return m


def studio(size=(960, 540), samples=48):
    """A plain floor under the game's own sky, for the preview pictures."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    sc.render.resolution_x, sc.render.resolution_y = size
    sky = bpy.data.worlds.new("Sky")
    sky.use_nodes = True
    env = sky.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(kit.ROOT / "web" / "public" / "env" / "sky_2k.hdr"))
    sky.node_tree.links.new(env.outputs["Color"], sky.node_tree.nodes["Background"].inputs["Color"])
    sky.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
    sc.world = sky
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(50), 0, math.radians(-140)))
    bpy.context.active_object.data.energy = 3.0
    bpy.ops.mesh.primitive_plane_add(size=40)
    bpy.context.active_object.data.materials.append(kit.plain_material("floor", "#6f6d66", 0.9))
    bpy.ops.object.camera_add()
    sc.camera = bpy.context.active_object


def shoot(path, at, look, lens=50):
    from mathutils import Vector
    sc = bpy.context.scene
    cam = sc.camera
    cam.location = at
    cam.data.lens = lens
    cam.data.clip_start = 0.01
    cam.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
