"""The light in the village church, worked out beforehand in Blender (Cycles, on the graphics card when there is one).

  blender -b --python-exit-code 1 -P tools/church_inside.py -- <work dir> [--samples 1024] [--outside <glb>] [--only lamps,sky]
  blender -b --python-exit-code 1 -P tools/church_inside.py -- <work dir> --covered
  blender -b --python-exit-code 1 -P tools/church_inside.py -- <work dir> --seen [--samples 192] [--outside <glb>]
  blender -b --python-exit-code 1 -P tools/church_inside.py -- <dir> --look [names] [--night | --grey] [--samples 96]

The first writes the light of the rooms (tools/church_rooms.py) as raw numbers into the work dir, which tools/church_pack.py
turns into the game's files. The second does the first one's reckoning beforehand, without the graphics card (`uncovered`; the
first takes it from the work dir when nothing moved since). The third writes what each room looks like all round from its
middle, for what shines in it. The fourth only draws pictures, to judge the rooms by.

Four lights, kept apart so the game can mix them by the weather and the hour, each with every bounce:
- lamps: all the lamps, and the candle bulbs on their brackets (red, green, blue);
- flames: the candles, which flicker, and the small red light by the altar;
- sky: the daylight through the coloured windows, the open west door and the belfry, from a sky of 1 everywhere;
- sun: the sun that falls through the coloured glass (`SUN`), only what bounces off the floor and the walls: the game draws its
  coloured patches itself.
All as irradiance / pi. The café's tool (tools/sparrenhof_inside.py) says how the numbers lie in the files.
"""
import hashlib
import math
import sys
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import church_plan as plan  # noqa: E402
from church_rooms import SEEN, Rooms, corners, world, world_way  # noqa: E402
from sparrenhof_kit import srgb  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
ROOT = Path(__file__).resolve().parents[1]
OUT = Path(argv[0])
OUT.mkdir(parents=True, exist_ok=True)


def option(name, default):
    return argv[argv.index(name) + 1] if name in argv and argv.index(name) + 1 < len(argv) else default


ROUND = "--seen" in argv
LOOK = "--look" in argv or ROUND
NIGHT, GREY = "--night" in argv, "--grey" in argv
SAMPLES = int(option("--samples", 192 if ROUND else 64 if LOOK else 1024))
OUTSIDE = Path(option("--outside", ROOT / "web/public/models/church.glb"))
COVERED = "--covered" in argv
SIZE = 2048
ART = Path(option("--art", ROOT / "web/public/models/church_art.webp"))
GLOWS = {"glow", "glow_soft", "fire", "flame", "shade"}      # what shines itself: no light falls on it, and it stops none
# To the sun whose light falls through the windows, along the church, up and to the north: a winter afternoon's, moved round so
# far that it comes in through the north windows and lays their colours over the aisle and the chairs.
_a, _h = math.radians(130), math.radians(27)
SUN = (math.cos(_h) * math.cos(_a), math.sin(_h), math.cos(_h) * math.sin(_a))

# The lamps by kind: Blender's light, its watts (only how they compare counts), its colour, and more.
WARM = (1.0, 0.76, 0.5)
LAMPS = {
    "spot": ("SPOT", 210, WARM, dict(spot_size=math.radians(74), spot_blend=0.85, shadow_soft_size=0.05)),
    "spot_nave": ("SPOT", 115, WARM, dict(spot_size=math.radians(74), spot_blend=0.9, shadow_soft_size=0.05)),      # the nave is dimmer than the choir
    "spot_altar": ("SPOT", 420, WARM, dict(spot_size=math.radians(46), spot_blend=0.8, shadow_soft_size=0.05)),
    "uplight": ("SPOT", 80, WARM, dict(spot_size=math.radians(125), spot_blend=0.9, shadow_soft_size=0.08)),
    "uplight_nave": ("SPOT", 36, WARM, dict(spot_size=math.radians(125), spot_blend=0.95, shadow_soft_size=0.08)),
    "bracket": ("POINT", 6, (1.0, 0.7, 0.42), dict(shadow_soft_size=0.02)),
    "console": ("POINT", 3, WARM, dict(shadow_soft_size=0.03)),
    "shade": ("POINT", 7, WARM, dict(shadow_soft_size=0.06)),
    "globe": ("POINT", 16, WARM, dict(shadow_soft_size=0.06)),
    "shade_wall": ("POINT", 34, (1.0, 0.72, 0.45), dict(shadow_soft_size=0.028)),
    "string": ("POINT", 0.8, (1.0, 0.68, 0.38), dict(shadow_soft_size=0.05)),
    "lantern": ("POINT", 2.6, (1.0, 0.62, 0.3), dict(shadow_soft_size=0.03)),
    "star": ("POINT", 2.2, (1.0, 0.8, 0.5), dict(shadow_soft_size=0.05)),
    "candle": ("POINT", 0.7, (1.0, 0.56, 0.24), dict(shadow_soft_size=0.012)),
    "ruby": ("POINT", 1.4, (1.0, 0.06, 0.03), dict(shadow_soft_size=0.03)),
}
FLAMES = {"candle", "ruby"}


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
        b.inputs["Emission Strength"].default_value = {"glow": 14, "flame": 20, "fire": 5, "shade": 1.6, "glow_soft": 2}[k]
    if k == "glass":
        b.inputs["Transmission Weight"].default_value = 1
        b.inputs["IOR"].default_value = 1.12
    if is_cut and k in ("needles", "leaves"):
        cut(nt, k)
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "metres"
    if k == "picture" and ART.exists():
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(ART), check_existing=True)
        flip = nt.nodes.new("ShaderNodeMapping")
        flip.inputs["Scale"].default_value = (1, -1, 1)
        nt.links.new(uv.outputs[0], flip.inputs[0])
        nt.links.new(flip.outputs[0], t.inputs["Vector"])
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if k.startswith("tile") or k.startswith("brick"):
        size = {"tile_church": (0.45, 0.45), "tile_quarry": (0.2, 0.2), "brick_limed": (0.21, 0.065)}[k]
        t = nt.nodes.new("ShaderNodeTexBrick")
        t.offset = 0.5 if k == "brick_limed" else 0
        t.inputs["Scale"].default_value = 1
        t.inputs["Brick Width"].default_value, t.inputs["Row Height"].default_value = size
        t.inputs["Mortar Size"].default_value = 0.004 if k == "brick_limed" else 0.0025
        t.inputs["Color1"].default_value = (*c, 1)
        t.inputs["Color2"].default_value = (*[v * (0.95 if k == "brick_limed" else 0.8) for v in c], 1)
        t.inputs["Mortar"].default_value = (*[v * (0.92 if k == "brick_limed" else 1.5) for v in c], 1)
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
    """The needles and the leaves' outlines, as the game's shader cuts them (web/src/world/churchLook.ts)."""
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


def stained():
    """The coloured glass: what shines through takes its colour (tools/church_glass.py)."""
    m = bpy.data.materials.new("stained")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, clear, tex, uv = (nt.nodes.new(n) for n in ("ShaderNodeOutputMaterial", "ShaderNodeBsdfTransparent", "ShaderNodeTexImage", "ShaderNodeUVMap"))
    uv.uv_map = "metres"
    tex.image = bpy.data.images.load(str(ROOT / "web/public/models/church_glass.webp"), check_existing=True)
    nt.links.new(uv.outputs[0], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], clear.inputs["Color"])
    nt.links.new(clear.outputs[0], out.inputs[0])
    return m


def panes(rooms):
    """The windows' glass."""
    P, N, F, UV, n = [], [], [], [], 0
    for q in rooms.panes:
        w = plan.WINDOWS[q["window"]]
        x, y, wide, high = w["glass_at"]
        k = len(q["P"])
        P.append(world(q["P"]))
        N.append(np.tile(world_way(q["N"]), (k, 1)))
        UV.append(np.stack([(x + q["at"][:, 0] / w["w"] * wide) / plan.GLASS_SIZE, 1 - (y + high - q["at"][:, 1] / w["h"] * high) / plan.GLASS_SIZE], 1))
        F += [[i + n for i in t] for t in q["F"]]
        n += k
    P, N, UV = np.concatenate(P), np.concatenate(N), np.concatenate(UV)
    return mesh("panes", P, N, F, np.ones((len(P), 4)), [stained()], None, UV)


def shell(rooms, mats, looks=False):
    """The floors, walls and vaults, each point with its place on the light's picture."""
    at, dens, pad = rooms.pack(SIZE)
    P, N, F, C, S, UV, L = [], [], [], [], [], [], []
    col = colours(rooms.palette)
    n = 0
    for f in rooms.faces:
        x0, y0, along = at[f["chart"]]
        q = f["at"] * dens * rooms.charts[f["chart"]]["fine"] + pad
        P.append(world(f["P"]))
        N.append(world_way(f["N"]))
        L.append((q if along else q[:, ::-1]) / SIZE + np.array([x0, y0]) / SIZE)
        UV.append(f["uv"])
        C.append(np.tile(col[f["mat"]], (len(f["P"]), 1)))
        F.append(f["F"][:, ::-1] + n)                            # the plan is a mirror image of the game's x and z
        S.append(np.full(len(f["F"]), f["mat"] if looks else 0))
        n += len(f["P"])
    np.savez(OUT / "charts.npz", at=np.array([at[i] for i in range(len(rooms.charts))], float), dens=dens, pad=pad)
    return mesh("shell", np.concatenate(P), np.concatenate(N), np.concatenate(F), np.concatenate(C), mats, np.concatenate(S), np.concatenate(UV), np.concatenate(L))


def furniture(name, rooms, mats, want, looks=None):
    """The pieces whose season is in `want`, as one mesh. What shines, and glass, keeps its corners but has no faces: they stop
    no light. `looks` (for the pictures): "solid", "glow" or "glass", only that part, in `mats` by colour."""
    col = colours(rooms.palette)
    kinds = [r["kind"] for r in rooms.palette.rows]
    glow = np.array([k in GLOWS for k in kinds])
    P, N, F, C, S, UV, n = [], [], [], [], [], [], 0
    for p, g, is_cut, pts, nor in corners(rooms, looks == "glass"):
        if p["season"] not in want:
            continue
        M = np.concatenate(g["M"]).astype(int)
        f = np.concatenate(g["F"])
        keep = np.ones(len(f), bool) if looks == "glass" else glow[M[f[:, 0]]] == (looks == "glow")
        P.append(pts), N.append(nor), C.append(col[M]), UV.append(np.concatenate(g["T"]))
        F.append(f[keep][:, ::-1] + n)
        # In the pictures a cut strip has its own look; what is solid in a leaf's colour (a stem) has the plain one.
        S.append(M[f[keep][:, 0]] + (len(kinds) if is_cut else 0) if looks else np.full(keep.sum(), int(is_cut)))
        n += len(pts)
    if not P:
        return None
    return mesh(name, np.concatenate(P), np.concatenate(N), np.concatenate(F), np.concatenate(C), mats, np.concatenate(S), np.concatenate(UV))


def runs(rooms, want):
    """Where each piece's corners lie among those of `furniture` with the same `want`: (its group, the first one, how many)."""
    out, n = [], 0
    for p, g, is_cut, pts, _ in corners(rooms):
        if p["season"] in want:
            out.append((id(g["P"]), n, len(pts), is_cut))
            n += len(pts)
    return out


def table(ob):
    """A mesh of triangles as tables: its points and each triangle's three."""
    me = ob.data
    P, F = np.empty(len(me.vertices) * 3), np.empty(len(me.loops), np.int32)
    me.vertices.foreach_get("co", P)
    me.loops.foreach_get("vertex_index", F)
    return P.reshape(-1, 3), F.reshape(-1, 3)


# The ways a corner looks out, as light falls on it: across, along, out.
WAYS = [(0.0, 0.0, 1.0)] + [(math.sin(e) * math.cos(a), math.sin(e) * math.sin(a), math.cos(e))
                            for e in map(math.radians, (35, 60, 78)) for a in np.arange(4) * math.pi / 2 + e * 57.3]


def uncovered(ob, rows, others):
    """Moves the corners of `ob` that lie under or inside something else, while its light is worked out. A corner carries the light
    for its whole triangle, and many lie where nobody sees them and no light comes: a panel's board runs on behind its frame,
    a canvas behind its moulding, a chair's rung into its legs. What one does see of them then went dark. Such a corner now
    takes its light at the nearest place of its triangles that sees the room. `rows`: whose corners they are (`runs`).
    `others`: what stands round it; the panes last, seen from both sides."""
    P, F = table(ob)
    parts = [(P, F[np.repeat([not r[3] for r in rows], [r[2] for r in rows])[F[:, 0]]]), *map(table, others)]
    at = np.cumsum([0, *[len(p) for p, _ in parts]])
    T = np.concatenate([f + a for (_, f), a in zip(parts, at)])
    glass = len(T) - len(parts[-1][1])
    tree = BVHTree.FromPolygons(list(map(Vector, np.concatenate([p for p, _ in parts]))), T.tolist(), all_triangles=True)

    def sees(q, n):
        """The part of its ways out on which a point meets the front of something, and not at once; the open sky counts."""
        n, got = Vector(n), 0
        t = n.orthogonal().normalized()
        b, q = n.cross(t), Vector(q) + n * 0.001
        for x, y, z in WAYS:
            w = t * x + b * y + n * z
            _, face, k, far = tree.ray_cast(q, w)
            got += w.z > 0.02 if k is None else k >= glass or (far > 0.012 and face.dot(w) < 0)
        return got / len(WAYS)

    N = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    area = np.linalg.norm(N, axis=1)
    N /= area[:, None] + 1e-15
    long = np.max([np.linalg.norm(P[F[:, i]] - P[F[:, i - 1]], axis=1) for i in range(3)], axis=0) > 0.03
    INNER = ((1 / 3, 1 / 3), (0.6, 0.2), (0.2, 0.6), (0.2, 0.2), (0.45, 0.45), (0.45, 0.1), (0.1, 0.45), (0.08, 0.08), (0.84, 0.08), (0.08, 0.84), (0.48, 0.02), (0.02, 0.48), (0.49, 0.49))
    STEPS = (0.004, 0.009, 0.015, 0.024, 0.036, 0.055, 0.08, 0.12, 0.18, 0.28, 0.45, 0.8, 1.4)
    new, known, count, first = P.copy(), {}, [0, 0], np.searchsorted
    order = np.argsort(F[:, 0], kind="stable")                                   # the triangles of a run: their corners lie together
    starts = F[order, 0]
    for key, a, n, is_cut in rows:
        if is_cut:
            continue
        mine = order[first(starts, a):first(starts, a + n)]
        mine = mine[long[mine]]
        of = {}
        for k in mine[np.argsort(-area[mine], kind="stable")].tolist():           # the largest first
            for v in F[k].tolist():
                of.setdefault(v, []).append(k)
        for v, ks in of.items():
            way = (N[ks] * area[ks][:, None]).sum(axis=0)
            size = np.linalg.norm(way)
            s = sees(P[v], way / size) if size > 1e-12 else 1.0
            if s >= 0.35:
                continue
            count[0] += 1
            best, had = (s + 0.12, None), known.get((key, v - a))
            if had is not None:                                                   # as in the same piece elsewhere, if one sees it there too
                if not had:
                    continue
                k0, i, wi, j, wj = had
                q = P[v] + (P[a + i] - P[v]) * wi + (P[a + j] - P[v]) * wj
                if sees(q, N[mine[0] + k0]) >= 0.4:
                    new[v], count[1] = q, count[1] + 1
                    continue
            found = None
            for k in ks[:3]:
                c = P[F[k]]
                if not any(sees(c[0] + (c[1] - c[0]) * x + (c[2] - c[0]) * y, N[k]) >= 0.35 for x, y in INNER):
                    continue
                i, j = (int(q) for q in F[k] if q != v)
                for f in (0.5, 0.03, 0.97):
                    to = P[i] * (1 - f) + P[j] * f - P[v]
                    ln = float(np.linalg.norm(to))
                    for d in STEPS:
                        if d > ln * 0.97 or (found and d >= found[0]):
                            break
                        s = sees(P[v] + to * d / ln, N[k])
                        if s >= 0.46 or s > best[0]:
                            q = (d, k, i, (1 - f) * d / ln, j, f * d / ln)
                            if s >= 0.46:
                                found = q
                                break
                            best = (s, q)
            q = found or best[1]
            known.setdefault((key, v - a), (q[1] - mine[0], q[2] - a, q[3], q[4] - a, q[5]) if q else ())
            if q:
                new[v], count[1] = P[v] + (P[q[2]] - P[v]) * q[3] + (P[q[4]] - P[v]) * q[5], count[1] + 1
    return new, count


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
    """What stands round the rooms and keeps the daylight off: the building's own outside, open ground, the village. The model lies
    along its own axes; the game turns it by the church's yaw, and so does this."""
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(OUTSIDE))
    bpy.context.view_layer.update()
    grey = bpy.data.materials.new("outside")
    grey.use_nodes = True
    grey.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.45, 0.44, 0.42, 1)
    for o in set(scene.objects) - before:
        if o.type != "MESH":
            continue
        o.matrix_world = Matrix.Rotation(plan.YAW, 4, "Z") @ o.matrix_world
        if any(s.material and (s.material.name.split(".")[0].endswith("_in") or "glass" in s.material.name) for s in o.material_slots):
            bpy.data.objects.remove(o)
            continue
        for s in o.material_slots:
            s.material = grey
        # What the outside has in a window's opening (the back of its recess, its leads) goes: the light comes through here.
        me = o.data
        c = np.array([o.matrix_world @ f.center for f in me.polygons])
        x, y, z = c[:, 0], c[:, 2], -c[:, 1]
        u, n = x * plan.UVEC[0] + z * plan.UVEC[1], x * plan.NVEC[0] + z * plan.NVEC[1]
        gone = np.zeros(len(c), bool)
        for w in plan.WINDOWS:
            along, across = (u, n * (1 if w["side"] == "n" else -1)) if w["side"] in "ns" else (n, u * (1 if w["side"] == "e" else -1))
            gone |= (np.abs(along - w["at"]) < w["w"] / 2 - 0.02) & (y > w["z0"] + 0.02) & (y < w["z0"] + w["h"] - 0.02) & (np.abs(across - abs(w["glass"])) < 0.3)
        if gone.any():
            bm = bmesh.new()
            bm.from_mesh(me)
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(gone)], context="FACES")
            bm.to_mesh(me)
            bm.free()
    ground = bpy.data.materials.new("ground")
    ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.19, 0.15, 1)
    me = bpy.data.meshes.new("ground")
    me.from_pydata([(-150, -150, -0.02), (150, -150, -0.02), (150, 150, -0.02), (-150, 150, -0.02)], [], [(0, 1, 2, 3)])
    me.materials.append(ground)
    scene.collection.objects.link(bpy.data.objects.new("ground", me))


def sky(strength):
    """A clear winter sky: 1 overhead, a little less low down, the village under 6 degrees."""
    w = bpy.data.worlds.new("sky")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg, geo, sep, ramp = nt.nodes["Background"], nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.05, (0.2, 0.2, 0.18, 1)
    e[1].position, e[1].color = 0.15, (0.86, 0.9, 0.95, 1)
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


def ceiling_lamps():
    """The sacristies' plain lamps, which have no thing of their own."""
    out = []
    for side in (1, -1):
        u, n = (plan.SAC[0] + plan.SAC[1]) / 2, side * (plan.SAC[2] + plan.SAC[3]) / 2
        d = bpy.data.lights.new("ceiling", "POINT")
        d.color, d.energy, d.shadow_soft_size = WARM, 40, 0.15
        ob = bpy.data.objects.new("ceiling", d)
        ob.location = V(world(np.array([u, plan.SAC_TOP - 0.35, n])))
        scene.collection.objects.link(ob)
        out.append(ob)
    return out


sun = bpy.data.lights.new("sun", "SUN")
sun.angle, sun.energy = math.radians(0.6), math.pi
sun_ob = bpy.data.objects.new("sun", sun)
sun_ob.rotation_euler = Vector(V(world_way(np.array(SUN)))).to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(sun_ob)
sky_bg = sky(1.0)
full = Rooms(False)
outside()
glazing = panes(full)

if LOOK:
    # ------------------------------------------------------------ pictures of the rooms
    lamp_obs, flame_obs = lamps(full)
    lamp_obs += ceiling_lamps()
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
    sky_bg.inputs["Strength"].default_value = 0.004 if NIGHT else 9.0
    sun.energy = 0.0 if NIGHT or GREY else 55.0
    scene.view_settings.exposure = 0.3 if NIGHT else 0.0
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    cam = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
    cam.data.sensor_width, cam.data.lens = 36, 18.5
    cam.data.clip_start = 0.05
    scene.collection.objects.link(cam)
    scene.camera = cam
    VIEWS = {       # the eye (u, over the ground, n), what it looks at
        "nave": ((-13.1, 1.95, 0.0), (8.0, 2.75, 0.0)), "west": ((4.6, 2.2, -1.1), (-13.7, 3.75, 0.35)), "choir": ((4.6, 1.95, 1.3), (13.8, 2.9, -0.1)), "crossing": ((-3.2, 1.95, 1.0), (7.0, 3.6, -1.0)),
        "north": ((4.6, 1.95, -2.4), (3.6, 2.1, 7.6)), "south": ((4.2, 1.95, 2.6), (4.6, 2.1, -7.6)), "crib": ((3.6, 1.75, 5.0), (1.5, 0.95, 6.25)), "pulpit": ((-3.9, 1.95, 1.5), (1.7, 2.7, -4.7)),
        "altar": ((9.9, 2.5, 1.9), (13.6, 2.7, -0.15)), "vault": ((-7.4, 1.95, 1.6), (4.4, 7.6, -0.9)), "stairs": ((-13.95, 1.95, -1.55), (-17.6, 3.2, -1.62)), "tower": ((-14.45, 5.05, -0.55), (-17.2, 7.4, 1.3)),
        "clock": ((-17.45, 7.9, 0.9), (-15.2, 6.8, -0.1)), "bells": ((-14.35, 14.35, 1.55), (-16.6, 14.0, -0.6)), "organ": ((-12.15, 5.0, -2.45), (-12.75, 5.7, 1.2)), "font": ((-12.3, 1.95, 2.3), (-15.0, 1.9, 3.85)),
        "sacs": ((9.0, 2.43, -4.1), (12.6, 1.7, -7.3)), "sacn": ((9.0, 2.43, 4.1), (12.6, 1.7, 7.3)), "porch": ((-17.75, 1.95, 0.25), (-9.0, 1.9, -0.1)), "candles": ((3.7, 1.85, 4.4), (6.9, 1.6, 5.9)),
        "station": ((-6.6, 1.95, 2.9), (-5.7, 2.15, 4.75)), "loftview": ((-12.25, 5.05, 1.4), (6.0, 2.6, -0.6)), "exit": ((-15.6, 14.35, 1.6), (-12.5, 13.9, -0.7)), "landing": ((-16.85, 5.05, 0.75), (-17.9, 4.5, -0.75)), "store": ((-16.2, 5.0, 0.45), (-14.2, 3.85, -1.75)),
        "climb": ((-16.75, 6.75, 1.5), (-16.55, 6.62, 2.3)), "upper": ((-15.6, 11.35, -1.35), (-17.6, 12.1, -1.2)), "turn": ((-15.9, 4.05, -1.5), (-17.9, 4.2, -1.45)),
    }
    names = [n for n in option("--look", "").split(",") if n in VIEWS] or list(VIEWS)
    for n in names:
        eye, to = (Vector(V(world(np.array(p)))) for p in VIEWS[n])
        cam.location = eye
        cam.rotation_euler = (to - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(OUT / f"{n}{'_night' if NIGHT else '_grey' if GREY else ''}.png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"{n}: {time.time() - t:.1f} s", flush=True)
    sys.exit(0)

# ---------------------------------------------------------------- the four lights
scene.view_settings.view_transform = "Raw" if "Raw" in [v.identifier for v in type(scene.view_settings).bl_rna.properties["view_transform"].enum_items] else "Standard"
lamp_obs, flame_obs = lamps(full)
lamp_obs += ceiling_lamps()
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
    "full": furniture("full", full, paint, (None,)), "full_xmas": furniture("full_xmas", full, paint, ("christmas",)),
    "light": furniture("light", light, paint, (None,)), "light_xmas": furniture("light_xmas", light, paint, ("christmas",)),
}
# What stands in the rooms while each is lit: the light version of the pieces only for its own.
WITH = {"shell": ("full", "full_xmas"), "full": ("full_xmas",), "full_xmas": ("full",), "light": ("light_xmas",), "light_xmas": ("light",)}
key = hashlib.sha256(b"".join(a.tobytes() for ob in (*sets.values(), glazing) for a in table(ob))).hexdigest()
moves = {}
if (OUT / "covered.npz").exists():
    had = np.load(OUT / "covered.npz")
    moves = {k: had[k] for k in had.files if k != "key"} if str(had["key"]) == key else {}
if not moves:
    for name, rooms, want in (("full", full, (None,)), ("full_xmas", full, ("christmas",)), ("light", light, (None,)), ("light_xmas", light, ("christmas",))):
        t = time.time()
        moves[name], (hid, moved) = uncovered(sets[name], runs(rooms, want), [sets["shell"], *[sets[k] for k in WITH[name]], glazing])
        print(f"{name}: {hid} corners lie covered, {moved} of them take their light beside it; {time.time() - t:.0f} s", flush=True)
    np.savez(OUT / "covered.npz", key=key, **moves)
if COVERED:
    sys.exit(0)
for name, P in moves.items():
    sets[name].data.vertices.foreach_set("co", P.ravel())
    sets[name].data.update()
scene.render.bake.margin = 3
scene.render.bake.margin_type = "EXTEND"
print(f"scene in {time.time() - t0:.0f} s: " + ", ".join(f"{k} {len(o.data.vertices)}" for k, o in sets.items()), flush=True)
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
            me = ob.data
            px = np.empty(len(me.vertices) * 4, np.float32)
            me.color_attributes["bake"].data.foreach_get("color", px)
            got = px.reshape(-1, 4)[:, :3]
        np.save(OUT / f"{name}_{what}.npy", got.astype(np.float16))
        print(f"{what} on {name}: {time.time() - t:.1f} s, mean {got.mean():.4f}, 99.5 % {np.percentile(got, 99.5):.3f}", flush=True)
print(f"done in {time.time() - t0:.0f} s", flush=True)
