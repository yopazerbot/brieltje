"""Cycles pictures of the everyday cars (tools/traffic_cars.py, with a preview folder): each on its wheels on a grey
floor, under one of the game's own skies (web/public/env). For looking at the models; nothing of it goes into the game.

From the environment: VIEWS picks some (f r s n t c b w i h: front and rear three-quarter, side, nose, tail, close at
the lamps, close at the back, a wheel, inside, from above), PAINT another colour, SKY another sky, SAMPLES, SIZE (px wide).
"""
import math
import os

import bpy
from mathutils import Vector

from car_build import srgb

PAINTS = {"hatch": "7b1d1d", "estate": "1f3555", "van": "e8e9eb"}


def setup():
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            sc.cycles.device = "GPU"
            break
    sc.cycles.samples = int(os.environ.get("SAMPLES", 96))
    sc.cycles.use_denoising = True
    sc.render.resolution_x = int(os.environ.get("SIZE", 1280))
    sc.render.resolution_y = sc.render.resolution_x * 9 // 16
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    sc.world = world
    nt = world.node_tree
    e = nt.nodes.new("ShaderNodeTexEnvironment")
    e.image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "public", "env", os.environ.get("SKY", "sunny38_2k") + ".hdr"))
    nt.links.new(e.outputs[0], nt.nodes["Background"].inputs[0])
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(52), 0, math.radians(float(os.environ.get("SUN", 48)))))
    sun = bpy.context.active_object.data
    sun.energy, sun.angle = 3.2, math.radians(1.2)
    bpy.ops.mesh.primitive_plane_add(size=200)
    g = bpy.data.materials.new("Floor")
    g.use_nodes = True
    p = g.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (0.10, 0.10, 0.098, 1)
    p.inputs["Roughness"].default_value = 0.8
    bpy.context.active_object.data.materials.append(g)


def previews(folder, objs, MAT, kinds):
    os.makedirs(folder, exist_ok=True)
    setup()
    sc = bpy.context.scene
    by = {o.name: o for o in objs}
    p = MAT["Paint"].node_tree.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value, p.inputs["Metallic"].default_value = 0.32, 0.35
    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    sc.camera = cam
    for o in objs:
        o.hide_render = True
    for k in kinds:
        L, H = k["L"], k["H"]
        d, h = 1 + (H - 1.46) * 0.30, H / 1.46
        views = {"f": ((3.9 * d, 4.9 * d, 1.35), (0, 0.1, H * 0.46), 46), "r": ((3.7 * d, -5.1 * d, 1.55), (0, -0.1, H * 0.46), 46),
                 "s": ((9.5 * d, 0, 1.15), (0, 0, H * 0.46), 62), "n": ((0, 8 * d, 1.0), (0, 0, H * 0.46), 80), "t": ((0, -8 * d, 1.1), (0, 0, H * 0.46), 80),
                 "c": ((1.9, L / 2 + 1.5, 1.0), (0.45, L / 2 - 0.35, 0.60 * h), 46), "b": ((1.8, -L / 2 - 1.6, 1.15), (0.40, -L / 2 + 0.2, 0.68 * h), 46),
                 "w": ((2.7, L / 2 - 0.55, 0.65), (0.8, L / 2 - k["axles"][0] - 0.1, 0.42), 60), "i": ((2.5, 0.2, 1.5 * h), (0.2, 0.15, 0.95 * h), 42),
                 "h": ((-3.2 * d, 4.2 * d, 3.2 * d), (0, 0.2, 0.6), 46)}
        for suffix in ("_close", "", "_far"):
            o = by.get(k["name"] + suffix)
            if not o:
                continue
            o.hide_render = False
            p.inputs["Base Color"].default_value = (*srgb(os.environ.get("PAINT") or PAINTS[k["name"]]), 1)
            on = []
            w = by.get("wheel" + suffix)
            for u in k["axles"] if w else ():
                for s in (-1, 1):
                    c = bpy.data.objects.new("w", w.data)
                    sc.collection.objects.link(c)
                    c.scale = [k["wheel"] / k.get("wheel_made", 0.32)] * 3  # the everyday wheel is made at 0.32 m
                    c.location = (s * k["track"] / 2, L / 2 - u, k["wheel"])
                    c.rotation_euler = (0.4 * u, 0, 0 if s > 0 else math.pi)
                    on.append(c)
            for name in (os.environ.get("VIEWS") or "f,r").split(","):
                at, look, cam.data.lens = views[name]
                cam.location = at
                cam.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
                sc.render.filepath = os.path.join(folder, f"{k['name']}{suffix}_{name}.png")
                bpy.ops.render.render(write_still=True)
            o.hide_render = True
            for c in on:
                bpy.data.objects.remove(c)
