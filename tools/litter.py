"""Build the woods' floor texture in Blender: a square of fallen leaves, seen straight from above.

Run (Blender 5, no window; its pictures then go through tools/textures.py --litter <folder>):
  blender -b -P tools/litter.py -- <folder> [pixels]

What lies under a Flemish wood in December, at the leaves' published sizes: oak leaves with their round lobes (7 to 12 cm),
beech (5 to 8 cm), birch (3 to 5 cm) and the odd hazel, thousands of them over one another and a few layers deep, the top
ones dry, curled and lighter, those under them darker and rotting; dead twigs, acorns and beech husks between them. All
brown: the odd yellow leaf of November has gone.

The square wraps round: what lies over one edge comes back in at the other, so the tile has no seam. Three pictures come
out (as numpy arrays), each looking straight down without perspective: the colour with the soft shade the leaves throw on
each other under an even sky (no sun in it: the game lights it), the way each spot faces (for the normal map) and its
height. Everything is modelled here; no photo, no download.
"""
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PIXELS = int(argv[1]) if len(argv) > 1 else 2048

SIDE = 1.6  # metres a tile (web/public/textures/sizes.json, litter)
LEAVES = 6200
DEPTH = 0.032  # the leaves lie loose, this deep
rng = np.random.default_rng(20261225)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(hex_colour):
    h = hex_colour.lstrip("#")
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


OAK = np.array([lin(c) for c in ("#7d6248", "#6f5640", "#87694c", "#766049", "#64503d")])
BEECH = np.array([lin(c) for c in ("#8a6448", "#7c5a41", "#956f50", "#84664f", "#6f5340")])
BIRCH = np.array([lin(c) for c in ("#85704c", "#766246", "#8d7852", "#6a5941")])
HAZEL = np.array([lin(c) for c in ("#77654b", "#685841", "#806d50")])
ROTTEN = np.array([lin(c) for c in ("#46392d", "#3a3027", "#50422f", "#4b3e35")])
PALE = np.array([lin(c) for c in ("#8f7c62", "#86745c", "#978264")])
WOOD = np.array([lin(c) for c in ("#5c5044", "#4c4238", "#6a5e50", "#574a3b")])

points, colours, quads = [], [], []
made = 0


def put(pts, cols, face):
    """Many like things at once (things x corners x 3), again at the other side(s) of the tile where they reach over an edge."""
    global made
    low, high = pts[..., :2].min(1), pts[..., :2].max(1)
    corners = pts.shape[1]
    for dx in (-SIDE, 0, SIDE):
        for dy in (-SIDE, 0, SIDE):
            by = np.array([dx, dy])
            on = ((high + by > -0.03) & (low + by < SIDE + 0.03)).all(1)
            if not on.any():
                continue
            m = int(on.sum())
            points.append((pts[on] + np.array([dx, dy, 0], np.float32)).reshape(-1, 3))
            colours.append(cols[on].reshape(-1, 3))
            quads.append((face[None] + (made + np.arange(m) * corners)[:, None, None]).reshape(-1, 4))
            made += m * corners


ACROSS = np.array([-1.0, -0.72, -0.36, 0.0, 0.36, 0.72, 1.0])


def grid_faces(n, k):
    return np.array([(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(n - 1) for j in range(k - 1)])


def oval(t, own):
    return np.sin(np.pi * np.clip(t, 0, 1) ** 0.85) ** 0.8


def lobed(t, own):
    """An oak's: narrow at the stalk, widest past the middle, four or five round lobes a side with narrow bays between."""
    bay = 0.5 - 0.5 * np.cos((t * (4.0 + own) + 0.15) * 2 * np.pi)
    return np.sin(np.pi * np.clip(t, 0, 1) ** 1.25) ** 0.7 * (0.56 + 0.44 * np.sqrt(np.clip(1 - (1 - bay) ** 2, 0, 1)))


def heart(t, own):
    """A birch's: broad near the stalk, drawn out to a point."""
    return np.clip(t / 0.28, 0, 1) ** 0.6 * np.clip((1 - t) / 0.72, 0, 1) ** 0.85


def leaves(count, long, wide, outline, table, deep, stations=25, veins=7):
    """`count` leaves: `long`, `wide` the ranges of their length and of their width as a share of it; `deep`: how low in the heap (0 to 1)."""
    x, y = rng.uniform(0, SIDE, count), rng.uniform(0, SIDE, count)
    z = DEPTH * (1 - deep) * rng.uniform(0.75, 1.0, count)
    way = rng.uniform(0, 2 * np.pi, count)
    length = rng.uniform(*long, count)
    half = length * rng.uniform(*wide, count) / 2
    own = rng.random(count)
    k = len(ACROSS)
    t = np.linspace(0, 1, stations)
    # Along the leaf (u), across it (v) and up (w), then turned and tilted into its place.
    u = (t[None, :] - 0.5) * length[:, None]
    w_at = np.stack([outline(t, o) for o in own]) * half[:, None]
    bend = rng.normal(0, 0.9, count) / length  # curled along its length, up or down
    cup = np.where(rng.random(count) < 0.7, 1, -1) * rng.uniform(0.1, 0.75, count) * (1 - 0.7 * deep)  # and its edges up, most of them
    twist = rng.normal(0, 0.5, count) * (1 - 0.6 * deep)
    U = np.repeat(u[:, :, None], k, 2)
    V = w_at[:, :, None] * ACROSS[None, None, :]
    wave = 0.05 * half[:, None, None] * np.sin(t[None, :, None] * 17 + own[:, None, None] * 40 + ACROSS[None, None, :] * 2) * np.abs(ACROSS)[None, None, :]
    share = np.abs(ACROSS)[None, None, :] ** 1.6
    W = 0.5 * bend[:, None, None] * U ** 2 * (1 - 0.6 * deep[:, None, None]) + cup[:, None, None] * share * w_at[:, :, None] * 0.55 + twist[:, None, None] * V * (t[None, :, None] - 0.5) + wave
    # The side veins, slanting forward from the midrib: the leaf folds a little along them.
    rib = np.cos((t[None, :, None] * veins - np.abs(ACROSS)[None, None, :] * 0.9 + own[:, None, None]) * 2 * np.pi)
    W += 0.0012 * (ACROSS[None, None, :] == 0) + 0.0007 * rib * (np.abs(ACROSS) > 0.1)[None, None, :]  # and the midrib, a thin ridge
    tilt_a, tilt_b = rng.normal(0, 0.17, count) * (1 - 0.5 * deep), rng.normal(0, 0.17, count) * (1 - 0.5 * deep)
    W = W + U * tilt_a[:, None, None] + V * tilt_b[:, None, None]
    c, s = np.cos(way)[:, None, None], np.sin(way)[:, None, None]
    pts = np.stack([x[:, None, None] + U * c - V * s, y[:, None, None] + U * s + V * c, np.maximum(0.001, z[:, None, None] + W)], -1)
    base = table[rng.integers(0, len(table), count)] * rng.uniform(0.82, 1.18, count)[:, None]
    # The deeper, the darker and the more alike; a few on top bleached.
    rot = ROTTEN[rng.integers(0, len(ROTTEN), count)] * rng.uniform(0.8, 1.2, count)[:, None]
    base = base * (1 - np.clip(deep * 1.25, 0, 1))[:, None] + rot * np.clip(deep * 1.25, 0, 1)[:, None]
    worn = (rng.random(count) < 0.05) & (deep < 0.4)
    base[worn] = PALE[rng.integers(0, len(PALE), int(worn.sum()))]
    # The rib lighter, the edges a little darker, blotches along it.
    tone = np.where(ACROSS == 0, 1.16, np.where(np.abs(ACROSS) == 1, 0.86, 1.0))[None, None, :] * (1 + 0.12 * np.sin(t[None, :, None] * 9 + own[:, None, None] * 60 + ACROSS[None, None, :] * 1.7)) * (1 + 0.07 * rib)
    cols = base[:, None, None, :] * tone[..., None]
    put(pts.reshape(count, -1, 3).astype(np.float32), cols.reshape(count, -1, 3).astype(np.float32), grid_faces(stations, k))


def twigs(count, long, thick, high):
    """Dead twigs lying on and between the leaves, a little crooked."""
    n, k = 7, 6
    x, y = rng.uniform(0, SIDE, count), rng.uniform(0, SIDE, count)
    way = rng.uniform(0, 2 * np.pi, count)
    length, r = rng.uniform(*long, count), rng.uniform(*thick, count)
    z = rng.uniform(*high, count)
    t = np.linspace(0, 1, n)
    off = np.cumsum(rng.normal(0, 0.09, (count, n)), 1) * length[:, None] / n
    u = (t[None, :] - 0.5) * length[:, None]
    cx = x[:, None] + u * np.cos(way)[:, None] - off * np.sin(way)[:, None]
    cy = y[:, None] + u * np.sin(way)[:, None] + off * np.cos(way)[:, None]
    ring = np.linspace(0, 2 * np.pi, k)
    fat = r[:, None] * (1 - 0.55 * t[None, :])
    side = np.cos(ring)[None, None, :] * fat[..., None]
    pts = np.stack([cx[..., None] - side * np.sin(way)[:, None, None], cy[..., None] + side * np.cos(way)[:, None, None],
                    np.maximum(0.001, z[:, None, None] + np.sin(ring)[None, None, :] * fat[..., None])], -1)
    base = WOOD[rng.integers(0, len(WOOD), count)] * rng.uniform(0.8, 1.2, count)[:, None]
    cols = np.broadcast_to(base[:, None, None, :], pts.shape)
    put(pts.reshape(count, -1, 3).astype(np.float32), cols.reshape(count, -1, 3).astype(np.float32), grid_faces(n, k))


def nuts(count, long, fat, table):
    """Acorns and beech husks, half sunk in the leaves."""
    n, k = 7, 9
    x, y, way = rng.uniform(0, SIDE, count), rng.uniform(0, SIDE, count), rng.uniform(0, 2 * np.pi, count)
    a, b = rng.uniform(*long, count) / 2, rng.uniform(*fat, count) / 2
    p, q = np.linspace(0, np.pi, n), np.linspace(0, 2 * np.pi, k)
    U = -np.cos(p)[None, :, None] * a[:, None, None] * np.ones((1, 1, k))
    V = np.sin(p)[None, :, None] * np.cos(q)[None, None, :] * b[:, None, None]
    W = np.sin(p)[None, :, None] * np.sin(q)[None, None, :] * b[:, None, None]
    c, s = np.cos(way)[:, None, None], np.sin(way)[:, None, None]
    pts = np.stack([x[:, None, None] + U * c - V * s, y[:, None, None] + U * s + V * c, DEPTH * 0.92 + W], -1)
    base = table[rng.integers(0, len(table), count)] * rng.uniform(0.8, 1.15, count)[:, None]
    cols = np.broadcast_to(base[:, None, None, :], pts.shape)
    put(pts.reshape(count, -1, 3).astype(np.float32), cols.reshape(count, -1, 3).astype(np.float32), grid_faces(n, k))


def deep(n):
    """How low a leaf lies in the heap: as many on top as under them."""
    return rng.random(n)


n = LEAVES
leaves(int(n * 0.4), (0.07, 0.12), (0.56, 0.7), lobed, OAK, deep(int(n * 0.4)), 49, 5)
leaves(int(n * 0.36), (0.05, 0.085), (0.56, 0.68), oval, BEECH, deep(int(n * 0.36)))
leaves(int(n * 0.18), (0.03, 0.052), (0.66, 0.82), heart, BIRCH, deep(int(n * 0.18)), 17, 5)
leaves(int(n * 0.06), (0.06, 0.1), (0.74, 0.86), oval, HAZEL, deep(int(n * 0.06)))
twigs(110, (0.05, 0.16), (0.0009, 0.0018), (0.018, 0.034))
twigs(16, (0.18, 0.42), (0.0022, 0.0042), (0.026, 0.036))
nuts(10, (0.022, 0.03), (0.013, 0.017), np.array([lin("#7a5c34"), lin("#6a4f30")]))
nuts(16, (0.016, 0.022), (0.013, 0.018), np.array([lin("#5a4632"), lin("#4d3c2c")]))

verts, cols, faces = np.concatenate(points), np.concatenate(colours), np.concatenate(quads)
mesh = bpy.data.meshes.new("litter")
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
litter = bpy.data.objects.new("litter", mesh)
scene.collection.objects.link(litter)

# The dark earth under it.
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
    else:
        diff.inputs["Color"].default_value = (*colour, 1)
    nt.links.new(diff.outputs[0], out.inputs["Surface"])
    return m


litter.data.materials.append(surface("leaves"))
soil.data.materials.append(surface("earth", lin("#33291f")))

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
scene.cycles.use_denoising = False  # it would smear the leaves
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
    litter.data.materials[0] = m
    soil.data.materials[0] = m
    picture(name)
print("litter:", len(verts), "points,", len(faces), "faces")
