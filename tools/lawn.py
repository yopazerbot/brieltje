"""Build the lawn's texture in Blender: a square of real blades of grass, seen straight from above.

Run (Blender 5, no window; its pictures then go through tools/textures.py --lawn <folder>):
  blender -b -P tools/lawn.py -- <folder> [pixels]

What a Flemish lawn is made of in the winter half, from the published sizes of its grasses: perennial ryegrass and
red fescue, mown at 4 to 5 cm, blades 1.5 to 3 mm wide that lean and bend every way, some 45,000 a square metre in
small tufts; under them the brown thatch of dead leaves and a little earth; one blade in ten old and straw-coloured.
No moss (Yoshi, 18 Nov 2026), and no clover or daisies: a thing you'd know again gives a repeated picture away.

The square wraps round: what leans over one edge comes back in at the other, so the tile has no seam. Three pictures
come out (as numpy arrays), each looking straight down without perspective: the colour with the soft shade the blades
throw on each other under an even sky (no sun in it: the game lights it), the way each spot faces (for the normal
map) and its height. Everything is modelled here; no photo, no download.
"""
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PIXELS = int(argv[1]) if len(argv) > 1 else 2048

SIDE = 1.6  # metres a tile (web/public/textures/sizes.json, grass)
BLADES = 115000
THATCH = 60000
TUFTS = 3400
rng = np.random.default_rng(20261224)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(hex_colour):
    h = hex_colour.lstrip("#")
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


GREENS = np.array([lin(c) for c in ("#4f6230", "#5a6b33", "#465a2f", "#64713a", "#536939", "#3f5229")])
STRAWS = np.array([lin(c) for c in ("#a3946a", "#8f7f55", "#b0a27c", "#7f6d47")])
DEAD = np.array([lin(c) for c in ("#5b4c33", "#6b5a3d", "#493c29", "#74664a", "#5c5b36")])

points, colours, quads = [], [], []
made = 0


def blades(x, y, z0, length, width, way, lean, curl, twist, root, tip):
    """Many blades at once: each leaves the ground and bends over, five stations, folded a little along its middle."""
    global made
    n = 5
    count = len(x)
    pts = np.empty((count, n * 3, 3), np.float32)
    cols = np.empty((count, n * 3, 3), np.float32)
    a = lean.copy()
    px, py, pz = x.copy(), y.copy(), z0.copy()
    step = length / (n - 1)
    for i in range(n):
        t = i / (n - 1)
        w = width * (1.0 if t < 0.5 else 1.0 - ((t - 0.5) / 0.5) ** 1.6) * 0.5
        side = way + np.pi / 2 + twist * t
        sx, sy = np.cos(side) * w, np.sin(side) * w
        lift = 0.35 * w  # the edges a little higher than the middle: the fold
        for k, s in ((0, -1), (1, 0), (2, 1)):
            pts[:, 3 * i + k] = np.stack([px + s * sx, py + s * sy, pz + abs(s) * lift], -1)
            cols[:, 3 * i + k] = (root + (tip - root) * min(1.0, t * 1.3)) * (0.94 if s else 1.07)
        px = px + np.cos(way) * np.sin(a) * step
        py = py + np.sin(way) * np.sin(a) * step
        pz = np.maximum(0.002, pz + np.cos(a) * step)
        a = np.minimum(a + curl / (n - 1), 1.75)
    face = np.array([q for i in range(n - 1) for q in ((3 * i, 3 * i + 1, 3 * i + 4, 3 * i + 3), (3 * i + 1, 3 * i + 2, 3 * i + 5, 3 * i + 4))])
    low, high = pts[..., :2].min(1), pts[..., :2].max(1)
    reach = 0.01
    for dx in (-SIDE, 0, SIDE):
        for dy in (-SIDE, 0, SIDE):  # the blade again at the other side(s) when it reaches over an edge
            by = np.array([dx, dy])
            on = ((high + by > -reach) & (low + by < SIDE + reach)).all(1)
            if not on.any():
                continue
            m = int(on.sum())
            points.append((pts[on] + np.array([dx, dy, 0], np.float32)).reshape(-1, 3))
            colours.append(cols[on].reshape(-1, 3))
            quads.append((face[None] + (made + np.arange(m) * n * 3)[:, None, None]).reshape(-1, 4))
            made += m * n * 3


def noise(cells, seed):
    """Smooth noise that wraps round the tile: values from 0 to 1 at places in it."""
    grid = np.random.default_rng(seed).random((cells, cells))

    def at(x, y):
        u, v = x / SIDE * cells, y / SIDE * cells
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        fu, fv = u - i, v - j
        fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
        g = lambda a, b: grid[a % cells, b % cells]
        return (g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv
    return at


thick, dry, tone = noise(11, 1), noise(9, 2), noise(17, 3)
flat = lambda n, lo, hi: rng.uniform(lo, hi, n)
pick = lambda table, n: table[rng.integers(0, len(table), n)]

# The thatch: short dead bits lying flat, and the old leaves under the living ones.
n = THATCH
c = pick(DEAD, n) * flat(n, 0.7, 1.25)[:, None]
blades(flat(n, 0, SIDE), flat(n, 0, SIDE), flat(n, 0.001, 0.009), flat(n, 0.014, 0.045), flat(n, 0.0012, 0.0028), flat(n, 0, 2 * np.pi), flat(n, 1.35, 1.6),
       np.full(n, 0.1), flat(n, -0.6, 0.6), c, c)

# The tufts: a lawn stands in small bunches, each leaning a little its own way, thicker here and thinner there.
tx, ty = flat(TUFTS * 3, 0, SIDE), flat(TUFTS * 3, 0, SIDE)
keep = rng.random(TUFTS * 3) < 0.55 + 0.45 * thick(tx, ty)
tx, ty = tx[keep][:TUFTS], ty[keep][:TUFTS]
tufts = len(tx)
t_way, t_size, t_green = flat(tufts, 0, 2 * np.pi), flat(tufts, 0.75, 1.22), pick(GREENS, tufts)

n = BLADES
at = rng.integers(0, tufts, n)
bunched = rng.random(n) < 0.7
r = np.abs(rng.normal(0, 0.02, n)) + 0.002
a = flat(n, 0, 2 * np.pi)
x = np.where(bunched, tx[at] + np.cos(a) * r, flat(n, 0, SIDE)) % SIDE
y = np.where(bunched, ty[at] + np.sin(a) * r, flat(n, 0, SIDE)) % SIDE
outwards = np.where(rng.random(n) < 0.6, a + rng.normal(0, 0.7, n), t_way[at] + rng.normal(0, 0.8, n))  # from the tuft's middle, or its own lean
way = np.where(bunched, outwards, flat(n, 0, 2 * np.pi))
size = np.where(bunched, t_size[at], 1.0)
green = np.where(bunched[:, None], t_green[at] * 0.6 + pick(GREENS, n) * 0.4, pick(GREENS, n))
old = rng.random(n) < 0.04 + 0.14 * dry(x, y) ** 2
c = np.where(old[:, None], pick(STRAWS, n) * flat(n, 0.7, 1.05)[:, None], green * (flat(n, 0.8, 1.22) * (0.88 + 0.24 * tone(x, y)))[:, None])
cut = ~old & (rng.random(n) < 0.3)  # a yellowed tip, where the mower cut it
tip = np.where(cut[:, None], c * 0.6 + pick(STRAWS, n) * 0.4, c * 1.12)
blades(x, y, np.zeros(n), flat(n, 0.03, 0.062) * size * (0.85 + 0.25 * thick(x, y)), flat(n, 0.0015, 0.003), way, flat(n, 0.15, 0.85) + 0.5 * old, flat(n, 0.3, 1.5),
       flat(n, -0.9, 0.9), c * 0.72, tip)

verts, cols, faces = np.concatenate(points), np.concatenate(colours), np.concatenate(quads)
mesh = bpy.data.meshes.new("lawn")
mesh.vertices.add(len(verts))
mesh.vertices.foreach_set("co", verts.ravel())
mesh.loops.add(faces.size)
mesh.loops.foreach_set("vertex_index", faces.ravel().astype(np.int32))
mesh.polygons.add(len(faces))
mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype=np.int32))
attr = mesh.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
attr.data.foreach_set("color", np.concatenate([np.clip(cols, 0, 1), np.ones((len(cols), 1), np.float32)], 1).astype(np.float32).ravel())
mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
mesh.update(calc_edges=True)
lawn = bpy.data.objects.new("lawn", mesh)
scene.collection.objects.link(lawn)

# The earth under it.
bpy.ops.mesh.primitive_plane_add(size=SIDE * 3, location=(SIDE / 2, SIDE / 2, 0))
soil = bpy.context.object


def surface(name, colour=None):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    if colour is None:
        a = nt.nodes.new("ShaderNodeAttribute")
        a.attribute_name = "Col"
        nt.links.new(a.outputs["Color"], diff.inputs["Color"])
        # Light comes through a blade from behind, green.
        thin = nt.nodes.new("ShaderNodeBsdfTranslucent")
        nt.links.new(a.outputs["Color"], thin.inputs["Color"])
        both = nt.nodes.new("ShaderNodeMixShader")
        both.inputs[0].default_value = 0.3
        nt.links.new(diff.outputs[0], both.inputs[1])
        nt.links.new(thin.outputs[0], both.inputs[2])
        nt.links.new(both.outputs[0], out.inputs["Surface"])
    else:
        diff.inputs["Color"].default_value = (*colour, 1)
        nt.links.new(diff.outputs[0], out.inputs["Surface"])
    return m


lawn.data.materials.append(surface("blades"))
soil.data.materials.append(surface("earth", lin("#3a2f22")))

world = bpy.data.worlds.new("sky")
scene.world = world
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = SIDE
cam.data.clip_end = 5
cam.location = (SIDE / 2, SIDE / 2, 2)
scene.camera = cam

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == kind
        scene.cycles.device = "GPU"
        break
    except TypeError:
        continue
scene.cycles.samples = 160
scene.cycles.use_denoising = False  # it would smear the blades
scene.cycles.max_bounces = 6
scene.render.resolution_x = scene.render.resolution_y = PIXELS
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.view_settings.view_transform = "Raw"
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "32"
os.makedirs(OUT, exist_ok=True)


def picture(name):
    """Render it and write it beside as a plain array (rows from the top), which numpy reads without Blender."""
    path = os.path.join(OUT, name + ".exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "Non-Color"
    px = np.empty(PIXELS * PIXELS * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    np.save(os.path.join(OUT, name + ".npy"), px.reshape(PIXELS, PIXELS, 4)[::-1, :, :3].astype(np.float16))
    bpy.data.images.remove(img)
    os.remove(path)


picture("colour")


def shown(what):
    """Every surface giving off a value instead: the way it faces (as 0 to 1), or its place (its height is the blue)."""
    m = bpy.data.materials.new(what)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    glow = nt.nodes.new("ShaderNodeEmission")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    half = nt.nodes.new("ShaderNodeVectorMath")  # no light under nought
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = (0.5, 0.5, 0.5) if what == "normal" else (0.0, 0.0, 1.0)
    half.inputs[2].default_value = (0.5, 0.5, 0.5) if what == "normal" else (0.0, 0.0, 0.0)
    nt.links.new(geo.outputs["Normal" if what == "normal" else "Position"], half.inputs[0])
    nt.links.new(half.outputs[0], glow.inputs["Color"])
    nt.links.new(glow.outputs[0], out.inputs["Surface"])
    return m


scene.cycles.samples = 32
for name in ("normal", "height"):
    m = shown(name)
    lawn.data.materials[0] = m
    soil.data.materials[0] = m
    picture(name)
print("lawn:", len(verts), "points,", len(faces), "faces")
