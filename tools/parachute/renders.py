"""Review renders for tools/parachute/parachute.py, which imports this file (it is not run on its own).

The parachute alone, beside a 1.8 m pole. Who hangs from it moves by itself in the game, in a harness cut to them
(web/src/world/skydive.ts, harness.ts): the preview page shows the two together (web/parachute-preview.html).
Cycles on the GPU when there is one; tiles are put together with ffmpeg.
"""
import math
import os
import shutil
import subprocess

import bpy
from mathutils import Vector


def scene_setup(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("METAL", "OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = kind
                break
            except TypeError:  # not on this computer
                pass
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except Exception as e:  # no GPU: the CPU renders the same, slower
        print("Cycles on the CPU:", e)
        scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    try:
        scene.view_settings.view_transform = "ACES 1.3"   # the game renders with ACES filmic tone mapping
    except TypeError:
        scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.2
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    nt = world.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rng = nt.nodes.new("ShaderNodeMapRange")
    rng.inputs["From Min"].default_value, rng.inputs["From Max"].default_value = -0.05, 0.9
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.78, 0.84, 0.88, 1)
    ramp.color_ramp.elements[1].color = (0.25, 0.43, 0.66, 1)
    bg = nt.nodes["Background"]
    bg.inputs["Strength"].default_value = 1.0
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], rng.inputs["Value"])
    nt.links.new(rng.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    scene.world = world
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy, sun.angle = 3.2, math.radians(3)
    so = bpy.data.objects.new("Sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = Vector((0.55, 0.65, -0.55)).to_track_quat("Z", "Y").to_euler()
    so.rotation_euler = (-Vector((-0.45, 0.55, 0.70))).to_track_quat("-Z", "Y").to_euler()
    scene.render.use_stamp = False
    return scene


def mat(name, rgb, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1.0)
    p.inputs["Roughness"].default_value = rough
    return m


def ground(z, size=600):
    me = bpy.data.meshes.new("Ground")
    h = size / 2
    me.from_pydata([(-h, -h, 0), (h, -h, 0), (h, h, 0), (-h, h, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(mat("Field", (0.30, 0.27, 0.17)))   # near the game's hemisphere ground colour
    o = bpy.data.objects.new("Ground", me)
    bpy.context.scene.collection.objects.link(o)
    o.location.z = z
    return o


def pole(x, y):
    """A 1.8 m pole in 0.3 m bands: the scale of a player."""
    objs = []
    dark, light = mat("PoleDark", (0.02, 0.02, 0.02), 0.6), mat("PoleLight", (0.8, 0.8, 0.8), 0.6)
    for k in range(6):
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.028, depth=0.3, location=(x, y, 0.15 + 0.3 * k))
        o = bpy.context.active_object
        o.data.materials.append(dark if k % 2 == 0 else light)
        objs.append(o)
    return objs


def camera(name, loc, target=None, lens=35.0, ortho=0.0, rot=None):
    c = bpy.data.cameras.new(name)
    o = bpy.data.objects.new(name, c)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    if rot is not None:
        o.rotation_euler = rot
    else:
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        c.type, c.ortho_scale = "ORTHO", ortho
    else:
        c.lens = lens
    c.clip_start, c.clip_end = 0.05, 2000
    return o


def shoot(path, cam, res, samples, note=""):
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.image_settings.file_format = "PNG"
    r = scene.render
    r.use_stamp = bool(note)
    if note:
        for a in dir(r):
            if a.startswith("use_stamp_") and isinstance(getattr(r, a), bool):
                try:
                    setattr(r, a, False)
                except Exception:
                    pass
        r.use_stamp_note = True
        r.stamp_note_text = note
        r.stamp_font_size = max(14, res[1] // 26)
        r.stamp_background = (0.0, 0.0, 0.0, 0.55)
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def tile(frames, cols, rows, out, width=None):
    """frames: PNG paths in reading order -> one JPEG."""
    tmp = os.path.join(os.path.dirname(out), "_tile")
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp)
    for k, f in enumerate(frames):
        shutil.copy(f, os.path.join(tmp, "%03d.png" % k))
    vf = f"tile={cols}x{rows}:padding=4:color=white"
    if width:
        vf += f",scale={width}:-2"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(tmp, "%03d.png"), "-vf", vf,
                    "-frames:v", "1", "-q:v", "4", out], check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    return out


def show(P, clip, t, lod=0):
    if P.RIG.animation_data:
        P.RIG.animation_data.use_nla = False   # the baked clips would override the pose set here
    B, W = P.pose_at(clip, t)
    P.apply_pose(P.RIG, B)
    P.LOD0.hide_render, P.LOD1.hide_render = lod != 0, lod != 1
    return W


def review(out, P):
    os.makedirs(out, exist_ok=True)
    tiles = os.path.join(out, "frames")
    os.makedirs(tiles, exist_ok=True)
    scene_setup(P.ARGS.samples)
    # 1. The beauty shot: a turn, seen from below and in front.
    g = ground(-60)
    show(P, "Glide_Left", 0.75)
    cam = camera("Beauty", (5.6, 6.4, 0.2), (0.35, 0.5, 2.9), lens=30)
    shoot(os.path.join(out, "beauty.png"), cam, (1600, 1000), max(P.ARGS.samples, 96))
    # 2. Front, side, rear and underside, with a 1.8 m pole.
    show(P, "Glide_Idle", 0.0)
    pl = pole(0.95, 0.75)
    span = 2 * P.ARC_R * math.sin(P.HALF / P.ARC_R)
    views = [
        ("front", camera("Front", (0, 30, 2.9), (0, 0, 2.9), ortho=7.4), f"Front. Span {span:.2f} m, pole 1.8 m"),
        ("side", camera("Side", (30, 0, 2.9), (0, 0, 2.9), ortho=7.4), "Side (forward to the right). Pole 1.8 m"),
        ("rear", camera("Rear", (0, -30, 2.9), (0, 0, 2.9), ortho=7.4), "Rear. Pole 1.8 m"),
        ("under", camera("Under", (0, 0.2, -20), ortho=7.4, rot=(math.pi, 0, math.pi)), f"Underside (forward up). Chord {P.CHORD:.2f} m"),
    ]
    frames = []
    for name, c, note in views:
        frames.append(shoot(os.path.join(tiles, f"view_{name}.png"), c, (900, 900), 32, note))
    tile(frames, 2, 2, os.path.join(out, "views.jpg"), 1400)
    for o in pl:
        bpy.data.objects.remove(o)
    # 3. Deployment to landing, in place.
    g.location.z = 0
    cam = camera("Sheet", (-8.2, 8.8, 2.4), (0.0, 0.5, 2.3), lens=26)
    seq = [("Deploy", 0.0), ("Deploy", 0.25), ("Deploy", 0.45), ("Deploy", 0.75), ("Deploy", 1.05), ("Deploy", 1.8),
           ("Glide_Left", 0.0), ("Glide_Right", 0.0), ("Flare", 0.8), ("Land_Collapse", 0.35), ("Land_Collapse", 1.2),
           ("Land_Collapse", 2.4)]
    frames = []
    for k, (clip, t) in enumerate(seq):
        show(P, clip, t)
        frames.append(shoot(os.path.join(tiles, f"seq_{k:02d}.png"), cam, (560, 420), 24, f"{clip} {t:.2f} s"))
    tile(frames, 4, 3, os.path.join(out, "contact_sheet.jpg"), 1680)
    # 4. LOD0 and LOD1 from 25 m.
    g.location.z = -60
    cam = camera("Far", (14, 20, -2.0), (0, 0, 2.8), lens=50)
    frames = []
    for lod in (0, 1):
        show(P, "Glide_Idle", 0.0, lod)
        frames.append(shoot(os.path.join(tiles, f"lod{lod}.png"), cam, (640, 480), 24, f"LOD{lod} at 25 m"))
    tile(frames, 2, 1, os.path.join(out, "lods.jpg"), 1280)
    # 5. A turntable of the idle loop.
    if P.ARGS.turntable and shutil.which("ffmpeg"):
        tt = os.path.join(out, "turntable")
        os.makedirs(tt, exist_ok=True)
        cam = camera("Turn", (0, 11, 2.6), (0, 0, 2.7), lens=30)
        n = 72
        for f in range(n):
            a = 2 * math.pi * f / n
            cam.location = (11 * math.sin(a), 11 * math.cos(a), 1.2)
            cam.rotation_euler = (Vector((0, 0, 2.7)) - cam.location).to_track_quat("-Z", "Y").to_euler()
            show(P, "Glide_Idle", P.LOOP * f / n)
            shoot(os.path.join(tt, "%03d.png" % f), cam, (640, 480), 16)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", os.path.join(tt, "%03d.png"),
                        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "30", "-movflags", "+faststart",
                        os.path.join(out, "turntable.mp4")], check=True)
    print("renders in", out)


def variants(out, P):
    """The same canopy in three colourings, from below and from behind and above."""
    os.makedirs(out, exist_ok=True)
    shots = {}
    for v in ("A", "B", "C"):
        root, rig, lod0, lod1, g0, g1 = P.build_scene(v)
        P.RIG, P.LOD0, P.LOD1 = rig, lod0, lod1
        scene_setup(24)
        ground(-60)
        show(P, "Glide_Idle", 0.0)
        below = camera("Below", (3.5, 9.0, -6.5), (0, 0, 3.2), lens=32)
        above = camera("Above", (-5.0, -7.5, 9.0), (0, 0, 3.6), lens=32)
        shots[v] = (shoot(os.path.join(out, f"variant_{v}_below.png"), below, (600, 420), 24, f"Variant {v}"),
                    shoot(os.path.join(out, f"variant_{v}_above.png"), above, (600, 420), 24, f"Variant {v}"))
    frames = [shots[v][0] for v in "ABC"] + [shots[v][1] for v in "ABC"]
    tile(frames, 3, 2, os.path.join(out, "variants.jpg"), 1500)
    print("variants in", out)
