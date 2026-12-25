"""Build the houses round Smetlede's church square and along the street to the school, in Blender.

Run (Blender 5, no window), from the project root:
  blender -b -P tools/town/town.py -- web/public/models/town.glb
and to render a still of it as well (Eevee; eye and target as game x, z and height above the ground):
  blender -b -P tools/town/town.py -- web/public/models/town.glb --preview cafe.png 547 -740 1.65 539.6 -724.8 4.6

Among them the café by the church tower, after a Street View photo of April 2023: its front is a crow-stepped
gable (`stepped`: the outline, the parapet's back, the risers and a brick cap on every step), with cream brick
courses and lozenges, a sunburst fanlight, a roller-shuttered window and its name lettered on the sign board in
Blender's own font. Flags and the hanging sign are plain colours with no brand's marks.

The chip shop by the school is clad in white boards (`boards`: a shadow line under each), its counter stands out
from the front under a dark sign band with a green light along its edges and no lettering (`counter`), its poster
case is left blank (`poster`) and its annex is a volume of its own (`solid`: a block, as it lies outside the open
data's outline). The fittings (houses.json `fittings`): bollards (steel, or wooden with a reflector band), planters,
benches of wood or stone, a bicycle hoop, a bistro table, the bus shelter by the chip shop (a light frame, a pale
yellow roof edge, clear glass, no stop name or operator's marks), the beds behind low stone walls along the church's
transept, a young tree in its island, notice boards with blank faces. Each is a block for walking into.

Corrected after the photos Yoshi took on 5 November 2026 (houses.json `_ref` says what changed per house): an
opening can carry its own settings (`at` [s, token, {...}]: its sill and head, frame, panes and where the mullions
stand, surround), with surrounds of stone and arched heads (`surround_arch`), leaded diamond panes (`leaded`), guard
bars (`bars`), a row of small top lights (`toplight`), stone slabs or timber beams over the opening (`lintel_stone`,
`beam`), glass of its own colour (glass blocks), garage doors with upright ribs, small windows and a door let in;
on a wall: big patches of another brick or render round the openings (`strips` with a surface), basket-weave brick
(`weave`), fleurs-de-lis as wall anchors at given places; weathered roof tiles in soft patches (`weather`); and as
fittings a paved drive (`paving`) and board fences and gates (`fence`). Everything still goes into the same few
meshes, one per material: no extra draw calls.

The corner house on the square is the café it once was (Yoshi, 24 Dec 2026, after a photo of its time as "Onder den
Toren"): a porch in the corner behind a pillar, its door set aslant (`porch`, a volume's), curtains behind the panes
(`drapes`), sign boards under a small red hood (`signs`), eight-sided light boxes and a hanging sign left without any
brand (`octagons`, `hung`), an air conditioner (`aircon`), a pipe down the wall (`pipes`) and a cellar hatch (`hatch`).

Our own models of the houses a player sees from the church and school portals, from the third survey of the
village centre (31 Oct 2026, tools/town/houses.json). Used for measuring only, nothing of them is shipped:
- the plans: the GRB outlines and the roof parts that tools/neighbours.py fits to the DHM Vlaanderen II laser
  scan (data/neighbours.json): each house is a few rectangular volumes with a gable, hip, shed or flat roof
  at the scanned eaves and ridge heights, where the scan is older than the house the heights come from the
  photos;
- Street View (August 2026 where the car passed, else April 2023 or older), from the street and the square:
  walls (red, red-brown or yellow brick, painted brick in cream or white, smooth render), plinths, the
  windows and doors per storey with their frames, sills, lintels and shutters, garage doors, shop windows,
  roof tiles (orange clay or anthracite), chimneys, roof windows, gutters and downpipes, wall anchors;
- the 25 cm orthophoto: roof colours and the yards.
No house numbers, names, signs or lettering; nothing is copied from the photos.

The relief: everything stands on the browser's relief (web/shared/terrain.json); a house's floor is level at
the height of the ground in the middle of its street front, and its walls reach 0.4 m below the lowest ground.

Light: ambient occlusion and the sun's shadow (the game's fixed late-afternoon sun) are worked out here per
corner with rays (mathutils' BVH: the houses, the ground and the neighbouring buildings as blocks) and baked
into the vertex colours, multiplied with each surface's own colour. The village has no real-time shadows, so
this is what puts the shade under the eaves, in the window reveals and behind the chimneys. The walls' colour is
a little uneven in soft patches (`mottle`), and each house's walls a shade of their own (`house_tone`), seeded by
its id. Weathering stops there (Yoshi, 18 Nov 2026: "Do it all but not this: dirty band at the bottom of the wall,
a bit of moss"): faint streaks down from the sills, no dirt at the foot of the walls, no green.

Frame: the game's axes (x, y up, z); origin on the ground at ORIGIN. The root node's extras carry the origin,
the GRB outlines whose open-data blocks these houses replace (`replaces`), blocks for walking into for what
is new (`solids`), the distance beyond which the simple copy is drawn (`far`), and the game's own trees that stand
here (`trees`: the young tree in its island by the church, drawn with its season as the village's trees are).

Output: one GLB. The near copy, one mesh per material:
- near_brick, near_render, near_roof: UVs in metres; their extras name a game texture (town_brick, plaster,
  town_roof) and the colour per vertex carries the tint and the baked light;
- near_trim: frames, doors, shutters, gutters, downpipes, sills' fronts, ridge tiles, fittings, coloured per vertex;
- near_foliage: the leaves of the shrubs in the planters and the church's bed (`shrub`), matte, coloured per vertex;
- near_glass: the panes (dark and glossy, net curtains lighter), coloured per vertex;
- near_clear: clear glass you see through (the bus shelter by the chip shop), drawn see-through by the game;
- near_streaks: faint rain streaks down from the sills (`streaks`), a factor per corner that the game multiplies the
  wall behind by (web/src/world/rainStreaks.ts);
- near_shut_trim, near_shut_glass: for a house you walk into (houses.json `walkin`: the café by the church tower), the
  leaves of its ground-floor doors and the glass of its ground-floor windows, apart from the rest, so the game hides them
  near the house, where the walk-in (web/src/world/walkIn.ts) shows its own doors and panes in their place;
- near_corner_trim, near_corner_glass: the same for a house whose `walkin` is a name ("corner": the café on the corner,
  whose rooms web/src/world/cafeRooms.ts draws). What one walks into there comes from its own data
  (tools/corner_cafe.py), so its walls add nothing to `solids`.
The far copy (far_brick, far_render, far_roof): the same volumes without openings, the windows as dark
patches, for beyond `far` metres from the middle.
"""
import functools
import json
import math
import os
import random
import statistics
import sys

import bmesh
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = json.load(open(os.path.join(ROOT, "tools", "town", "houses.json"), encoding="utf-8"))
NB = json.load(open(os.path.join(ROOT, "data", "neighbours.json"), encoding="utf-8"))
ORIGIN = tuple(SPEC["origin"])
FAR = SPEC.get("far", 230.0)
SUN = Vector(SPEC["sun"]).normalized()      # towards the sun, game axes (x, y, z)
CELL = 1.6                                    # m: wall and roof faces are cut this fine for the baked light (the shade is soft)
COLOR_SCALE = 1.6                             # vertex colours are stored divided by this (see pack)


# ---------------------------------------------------------------- the relief, as the browser has it
def load_terrain():
    d = json.load(open(os.path.join(ROOT, "web", "shared", "terrain.json"), encoding="utf-8"))
    digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    value = {c: k for k, c in enumerate(digits)}
    s, rest, k = d["d"], [], 0
    while k < len(s):
        if s[k] == "~":
            rest.append(((value[s[k + 1]] << 12) | (value[s[k + 2]] << 6) | value[s[k + 3]]) - (1 << 17))
            k += 4
        else:
            rest.append(value[s[k]] - 32)
            k += 1
    nx, nz = d["nx"], d["nz"]
    grid = [rest[j * nx:(j + 1) * nx] for j in range(nz)]
    for j in range(nz):  # cumulative sums along rows, then down the columns
        acc = 0
        row = grid[j]
        for i in range(nx):
            acc += row[i]
            row[i] = acc
    for j in range(1, nz):
        prev, row = grid[j - 1], grid[j]
        for i in range(nx):
            row[i] += prev[i]
    return d, grid


TD, TG = load_terrain()


def terrain(x, z):
    """Metres above the plot's ground at (x, z): two flat triangles per square of the grid (terrain.mjs)."""
    fx = min(max((x - TD["x0"]) / TD["step"], 0.0), TD["nx"] - 1.000001)
    fz = min(max((z - TD["z0"]) / TD["step"], 0.0), TD["nz"] - 1.000001)
    i, j = int(fx), int(fz)
    u, v = fx - i, fz - j
    h00, h11 = TG[j][i] / 100.0, TG[j + 1][i + 1] / 100.0
    if u >= v:
        h10 = TG[j][i + 1] / 100.0
        return h00 + u * (h10 - h00) + v * (h11 - h10)
    h01 = TG[j + 1][i] / 100.0
    return h00 + v * (h01 - h00) + u * (h11 - h01)


Y0 = terrain(*ORIGIN)


def V(x, z, y):
    """A point in the game's frame (y above the plot's ground, as the relief) in Blender's (z up)."""
    return Vector((x - ORIGIN[0], -(z - ORIGIN[1]), y - Y0))


def G(v):
    """Blender's point back in the game's (x, z, y)."""
    return (v.x + ORIGIN[0], -v.y + ORIGIN[1], v.z + Y0)


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def shade(h, k):
    """A colour k times as light (k < 1 darker), in sRGB hex."""
    c = [min(255, int(int(h[i:i + 2], 16) * k)) for i in (1, 3, 5)]
    return "#%02x%02x%02x" % tuple(c)


# ---------------------------------------------------------------- materials and meshes
bpy.ops.wm.read_factory_settings(use_empty=True)
# name: (game texture or None, mean colour for Blender's preview, roughness, normal scale)
MATS = {
    "brick": ("town_brick", "#a0604a", 0.9, 1.0),
    "render": ("plaster", "#d8d4cc", 0.9, 0.4),
    "roof": ("town_roof", "#55575a", 0.8, 1.0),
    "trim": (None, "#ffffff", 0.55, 1.0),
    "glass": (None, "#20262a", 0.08, 1.0),
    "clear": (None, "#cfdde6", 0.05, 1.0),   # clear glass you see through (the bus shelter's): drawn see-through by the game
    # A house you walk into (houses.json `walkin`): the leaves of its ground-floor doors and the glass of its ground-floor
    # windows, apart, as the walk-in (web/src/world/walkIn.ts) shows its own doors and panes there near it
    "shut_trim": (None, "#ffffff", 0.55, 1.0),
    "shut_glass": (None, "#20262a", 0.08, 1.0),
    # Rain streaks down from the sills: thin faces just off the wall whose colour per corner is how much they darken
    # what lies behind them (1 at their edges, nothing), drawn by the game as a multiply over the wall
    # (web/src/world/rainStreaks.ts). No light is baked into them.
    "streaks": (None, "#ffffff", 1.0, 1.0),
    # The shrubs' leaves (`shrub`): matte, coloured per vertex, without a light layout (tools/bake/lightmap_uv.py leaves
    # foliage out). On the trim's gloss they caught the sky and came out near white.
    "foliage": (None, "#ffffff", 0.95, 1.0),
    # As shut_trim and shut_glass, of the corner café: it opens and shuts apart from the one by the church tower
    "corner_trim": (None, "#ffffff", 0.55, 1.0),
    "corner_glass": (None, "#20262a", 0.08, 1.0),
}
# The mean linear colour of each game texture: a surface's colour per vertex is its wanted colour divided by
# this, so the textured surface comes out in the colour named in houses.json (measured on the WebP files).
TEXMEAN = {"brick": (0.891, 0.728, 0.626), "render": (0.896, 0.895, 0.896), "roof": (0.521, 0.494, 0.464)}
MAT = {}
BM = {}


def make_material(name, tex, mean, rough, nscale):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*srgb(mean), 1)
    p.inputs["Roughness"].default_value = rough
    attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Color"
    m.node_tree.links.new(attr.outputs["Color"], p.inputs["Base Color"])
    m.use_backface_culling = True
    if tex:
        m["texture"], m["normalScale"] = tex, nscale
    m["roughness"] = rough
    if name.endswith("streaks"):
        m["streaks"] = True
    return m


for lod in ("near", "far"):
    for name, (tex, mean, rough, nscale) in MATS.items():
        if lod == "far" and name in ("trim", "glass", "clear", "shut_trim", "shut_glass", "streaks", "foliage", "corner_trim", "corner_glass"):
            continue
        key = (lod, name)
        MAT[key] = make_material(f"{lod}_{name}", tex, mean, rough, nscale)
        bm = bmesh.new()
        bm.loops.layers.float_color.new("Color")
        bm.faces.layers.int.new("soldier")  # 1: bricks on end (metre_uvs turns the texture a quarter round)
        bm.faces.layers.float_vector.new("laid")  # bricks laid flat (a yard's paving): the way their courses run
        BM[key] = bm


def colour(h, key=None):
    c = srgb(h)
    m = TEXMEAN.get(key[1]) if key else None
    if m:
        c = tuple(c[i] / m[i] for i in range(3))
    return (*c, 1.0)


def face(key, pts, out=None, paint="#ffffff"):
    """A planar face through game points (x, z, y); turned to face `out` (a game direction (dx, dz, dy))."""
    bm = BM[key]
    vs = [V(*p) for p in pts]
    if out is not None:
        n = Vector((0, 0, 0))
        for k in range(len(vs)):  # Newell's normal: robust for any planar polygon
            a, b = vs[k], vs[(k + 1) % len(vs)]
            n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        o = Vector((out[0], -out[1], out[2]))
        if n.dot(o) < 0:
            vs = vs[::-1]
    try:
        f = bm.faces.new([bm.verts.new(v) for v in vs])
    except ValueError:
        return None
    lay = bm.loops.layers.float_color["Color"]
    c = colour(paint, key)
    for lp in f.loops:
        lp[lay] = c
    return f


def grid(key, a, b, c, d, out, paint, cell=CELL):
    """A planar quad a-b-c-d (a, b along the bottom, d, c above them) cut into cells about `cell` across."""
    A, B, C, D = (Vector(p) for p in (a, b, c, d))
    nu = max(1, math.ceil(max((B - A).length, (C - D).length) / cell))
    nv = max(1, math.ceil(max((D - A).length, (C - B).length) / cell))
    for i in range(nu):
        for j in range(nv):
            def P(u, v):
                bot = A.lerp(B, u)
                top = D.lerp(C, u)
                q = bot.lerp(top, v)
                return (q.x, q.y, q.z)
            u0, u1, v0, v1 = i / nu, (i + 1) / nu, j / nv, (j + 1) / nv
            # paint: a colour, or a function of the cell's middle (u, v) giving one (weathered patches)
            face(key, [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], out, paint((u0 + u1) / 2, (v0 + v1) / 2) if callable(paint) else paint)


def grid_tri(key, a, b, c, out, paint, cell=CELL):
    """A triangle a-b (base) - c (apex) cut into strips about `cell` high, each strip into cells."""
    A, B, C = (Vector(p) for p in (a, b, c))
    nv = max(1, math.ceil(max((C - A).length, (C - B).length) / cell))
    for j in range(nv):
        v0, v1 = j / nv, (j + 1) / nv
        l0, r0, l1, r1 = A.lerp(C, v0), B.lerp(C, v0), A.lerp(C, v1), B.lerp(C, v1)
        if j == nv - 1:
            nu = max(1, math.ceil((r0 - l0).length / cell))
            for i in range(nu):
                p0, p1 = l0.lerp(r0, i / nu), l0.lerp(r0, (i + 1) / nu)
                face(key, [tuple(p0), tuple(p1), tuple(C)], out, paint((i + 0.5) / nu, (v0 + v1) / 2) if callable(paint) else paint)
        else:
            grid(key, tuple(l0), tuple(r0), tuple(r1), tuple(l1), out, paint, cell)


# What is pinned on the notice boards, by the board's width (m): sheets of paper with [the middle from the board's own, how
# wide and high (m), how far it hangs askew (degrees), the paper, what is on it]. Small pictures and grey lines: nothing to read.
SHEETS = {
    2.0: [(-0.81, 0.05, 0.21, 0.297, 1.5, "#f1efe8", "lines"), (-0.56, -0.04, 0.21, 0.297, -2, "#efe29a", "lines"), (-0.24, 0.01, 0.297, 0.42, 0.6, "#efe6cf", "church"),
          (0.12, 0.0, 0.297, 0.42, -0.8, "#d9e6cf", "bicycle"), (0.44, 0.04, 0.21, 0.297, 2.2, "#f1efe8", "lines"), (0.76, 0.12, 0.297, 0.21, -3, "#f4f2ec", "house"), (0.72, -0.12, 0.21, 0.148, 1, "#d5e1ea", "lines")],
    1.5: [(-0.36, 0.17, 0.56, 0.4, 0.3, "#e4ead8", "map"), (-0.55, -0.22, 0.21, 0.297, -1.5, "#f1efe8", "lines"), (-0.29, -0.24, 0.21, 0.297, 1.2, "#f1efe8", "lines"), (0.14, 0.15, 0.297, 0.42, -1, "#efe6cf", "notes"),
          (0.5, 0.14, 0.297, 0.42, 1, "#d5e1ea", "ball"), (0.0, -0.25, 0.21, 0.297, 2.5, "#ecd3cf", "bowl"), (0.28, -0.25, 0.21, 0.297, -0.7, "#f1efe8", "lines"), (0.54, -0.22, 0.148, 0.21, 3, "#efe29a", "lines")],
    1.0: [(-0.24, 0.0, 0.297, 0.42, 0.8, "#e4ead8", "wood"), (0.1, 0.06, 0.21, 0.297, -1.6, "#f1efe8", "lines"), (0.34, -0.03, 0.21, 0.297, 1.4, "#efe6cf", "lines")],
}


def drawn(what, dice):
    """A sheet's drawing: flat pieces [colour, corners], measured from the paper's middle in halves of its width and height."""
    def bar(x0, y0, x1, y1, t, c):
        l = math.hypot(x1 - x0, y1 - y0)
        nx, ny = -(y1 - y0) / l * t, (x1 - x0) / l * t
        return c, [(x0 - nx, y0 - ny), (x1 - nx, y1 - ny), (x1 + nx, y1 + ny), (x0 + nx, y0 + ny)]

    def disc(x, y, rx, ry, c, n=8, a0=0.0):
        return c, [(x + rx * math.cos(a0 + i * math.tau / n), y + ry * math.sin(a0 + i * math.tau / n)) for i in range(n)]

    def box(x0, y0, x1, y1, c):
        return c, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    ink, soft = "#4c5157", "#8b9096"
    if what == "lines":
        rows = [0.52 - 0.17 * i for i in range(dice.choice((4, 5, 6)))]
        return [box(-0.74, 0.7, dice.uniform(-0.1, 0.4), 0.8, dice.choice(("#3d5a78", "#7a3b34", ink)))] + [box(-0.74, y, dice.uniform(0.3, 0.76), y + 0.05, soft) for y in rows]
    if what == "house":  # by a child
        return [box(-0.9, -0.85, 0.9, -0.6, "#79a55a"), box(-0.35, -0.62, 0.3, 0.12, "#c9694a"), ("#5b4a45", [(-0.47, 0.1), (0.42, 0.1), (-0.02, 0.62)]), box(-0.08, -0.62, 0.1, -0.2, "#5f7fa3"),
                disc(0.68, 0.58, 0.15, 0.22, "#efc53f"), box(-0.73, -0.62, -0.65, -0.1, "#7a5a3c"), disc(-0.69, 0.1, 0.2, 0.32, "#5f8f4c")]
    if what == "church":
        return [box(-0.86, -0.9, 0.86, 0.9, "#28405e"), disc(0.5, 0.58, 0.16, 0.11, "#efe2a6"), box(-0.36, -0.9, -0.02, 0.1, "#cfd6dc"), ("#cfd6dc", [(-0.42, 0.1), (0.04, 0.1), (-0.19, 0.76)]),
                box(-0.02, -0.9, 0.6, -0.3, "#b9c3cc"), ("#8fa0b0", [(-0.02, -0.3), (0.66, -0.3), (0.5, 0.02), (-0.02, 0.02)]), box(-0.24, -0.72, -0.14, -0.35, "#efc86a"), box(0.18, -0.72, 0.28, -0.48, "#efc86a")]
    if what == "bicycle":
        out = [box(-0.8, 0.56, 0.5, 0.68, "#2f6a4a"), box(-0.8, 0.4, 0.1, 0.46, soft)]
        for x in (-0.42, 0.42):
            for i in range(8):
                a, b = i * math.tau / 8, (i + 1) * math.tau / 8
                out.append(("#23282c", [(x + r * math.cos(t), -0.3 + r * 0.72 * math.sin(t)) for r, t in ((0.27, a), (0.27, b), (0.34, b), (0.34, a))]))
        return out + [bar(-0.42, -0.3, -0.12, 0.06, 0.022, "#c2473a"), bar(-0.12, 0.06, 0.3, 0.06, 0.018, "#c2473a"), bar(0.42, -0.3, 0.26, 0.17, 0.022, "#c2473a"), bar(-0.42, -0.3, 0.0, -0.3, 0.018, "#c2473a"), bar(0.0, -0.3, 0.28, 0.05, 0.022, "#c2473a")]
    if what == "map":
        return [box(-0.93, -0.9, 0.93, 0.9, "#c3d5a9"), box(-0.93, 0.25, -0.4, 0.9, "#8fb27a"), box(0.35, -0.9, 0.93, -0.35, "#8fb27a"), bar(-0.93, -0.5, 0.2, -0.1, 0.045, "#f3f1ea"), bar(0.2, -0.1, 0.93, 0.45, 0.045, "#f3f1ea"),
                bar(0.2, -0.1, 0.02, 0.9, 0.04, "#f3f1ea"), bar(-0.3, -0.27, 0.1, -0.9, 0.03, "#f3f1ea"), bar(-0.93, 0.05, -0.25, 0.3, 0.03, "#6f9fc4"), bar(-0.25, 0.3, 0.5, 0.9, 0.03, "#6f9fc4"), disc(0.16, -0.06, 0.045, 0.065, "#c2342b")]
    if what == "notes":
        return [box(-0.86, 0.42, 0.86, 0.9, "#b5472f"), disc(-0.36, -0.45, 0.19, 0.11, ink), disc(0.36, -0.32, 0.19, 0.11, ink), box(-0.24, -0.45, -0.17, 0.12, ink), box(0.48, -0.32, 0.55, 0.25, ink), bar(-0.2, 0.08, 0.52, 0.21, 0.05, ink)]
    if what == "ball":
        return [box(-0.86, -0.9, 0.86, -0.3, "#5e9a4c"), disc(0.0, -0.08, 0.5, 0.35, "#f6f5f0", 12), disc(0.0, -0.08, 0.17, 0.12, "#23282c", 5, math.pi / 2)] + [disc(0.4 * math.cos(a), -0.08 + 0.28 * math.sin(a), 0.085, 0.06, "#23282c", 5, a) for a in (0.94, 2.2, 3.46, 4.71, 5.97)] + [box(-0.6, 0.5, 0.6, 0.62, "#2b4a78")]
    if what == "bowl":
        return [("#a8532f", [(-0.6, -0.12), (-0.4, -0.52), (0.4, -0.52), (0.6, -0.12)]), disc(0.0, -0.12, 0.6, 0.09, "#e0a348", 10), box(-0.25, -0.6, 0.25, -0.5, "#7d3d22")] + [bar(x, 0.06, x + 0.08, 0.36, 0.025, soft) for x in (-0.26, 0.0, 0.26)] + [box(-0.62, 0.6, 0.45, 0.7, ink)]
    # wood: a walk among the spruces
    return [box(-0.86, -0.9, 0.86, 0.9, "#cfe0e6"), box(-0.86, -0.9, 0.86, -0.35, "#9dbb7e"), ("#e9dcc0", [(-0.2, -0.9), (0.3, -0.9), (0.12, -0.35), (0.02, -0.35)])] + [(c, [(x - w, y), (x + w, y), (x, y + h)]) for c, x, y, w, h in (("#3f6b4b", -0.5, -0.5, 0.3, 1.0), ("#2f5a3f", 0.52, -0.55, 0.32, 1.15), ("#547f58", -0.12, -0.35, 0.2, 0.62), ("#46734f", 0.2, -0.35, 0.18, 0.5))]


def weathered(key, since, a, b, base, dark, share, place):
    """The tiles of a roof's plane (the faces made since number `since`), darkened by the weather: soft patches of a metre or
    two, longer down the roof than across it, from one tile's colour (`base`) to the other (`dark`). `share(u)`: how much of
    the roof is dark at a fraction u of the way from a to b, its lower edge; `place`: another roof has other patches."""
    A, along = V(*a), V(*b) - V(*a)
    long = along.length
    along.normalize()
    bm = BM[key]
    bm.faces.ensure_lookup_table()
    lay = bm.loops.layers.float_color["Color"]
    for f in bm.faces[since:]:
        # The one colour the face had goes on in the last digits of the new ones, too little to see: which faces share a
        # corner, and their order there, follow from it, and so does the layout of the light worked out for this roof
        # (tools/bake/lightmap_uv.py).
        was = tuple(f.loops[0][lay])
        for lp in f.loops:
            q = lp.vert.co - A
            s = q.dot(along)
            t = (q - along * s).length
            big = noise.noise((s / 1.3, t / 2.6, place)) * 0.75 + noise.noise((s / 0.62, t / 1.2, place + 9)) * 0.4
            at = statistics.NormalDist(0, 0.24).inv_cdf(1 - min(0.99, max(0.01, share(min(1.0, max(0.0, s / long))))))
            k = min(1.0, max(0.0, (big - at + 0.14) / 0.28))
            odd = noise.noise((s * 7.3, t * 7.9, place))  # one corner from the next
            k = k * k * (3 - 2 * k) * (0.72 + 0.5 * odd)
            light = 1 + 0.08 * noise.noise((s / 0.7, t / 0.8, place + 31)) + 0.09 * odd
            c = colour("#%02x%02x%02x" % tuple(min(255, max(0, round((int(base[i:i + 2], 16) * (1 - k) + int(dark[i:i + 2], 16) * k) * light))) for i in (1, 3, 5)), key)
            lp[lay] = (*(c[i] * (1 + 0.004 * was[i]) for i in range(3)), 1.0)


def solid(key, pts, paint="#ffffff"):
    """The convex solid round game points (x, z, y)."""
    tmp = bmesh.new()
    for p in pts:
        tmp.verts.new(V(*p))
    res = bmesh.ops.convex_hull(tmp, input=tmp.verts[:])
    dead = {g for g in res["geom_interior"] + res["geom_unused"] if isinstance(g, bmesh.types.BMVert)}
    bmesh.ops.delete(tmp, geom=list(dead), context="VERTS")
    bmesh.ops.dissolve_limit(tmp, angle_limit=math.radians(0.5), verts=tmp.verts[:], edges=tmp.edges[:])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces[:])
    bm = BM[key]
    lay = bm.loops.layers.float_color["Color"]
    c = colour(paint, key)
    for f in tmp.faces:
        nf = bm.faces.new([bm.verts.new(v.co) for v in f.verts])
        for lp in nf.loops:
            lp[lay] = c
    tmp.free()


def tube(key, a, b, r, paint, seg=6):
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    u = d.cross(Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))).normalized()
    w = d.cross(u)
    pts = []
    for k in range(seg):
        t = 2 * math.pi * k / seg
        off = u * math.cos(t) * r + w * math.sin(t) * r
        pts += [tuple(a + off), tuple(b + off)]
    solid(key, pts, paint)


class Frame:
    """A wall on the plan: origin a, direction t along the wall, outward normal o; base is the floor
    (y above the plot's ground). p(s, y, d): s along, y up from the floor, d out of the wall."""

    def __init__(self, a, t, o, base):
        self.a, self.t, self.o, self.base = a, t, o, base

    def p(self, s, y, d=0.0):
        return (self.a[0] + self.t[0] * s + self.o[0] * d, self.a[1] + self.t[1] * s + self.o[1] * d, self.base + y)

    def out(self, k=1.0):
        return (self.o[0] * k, self.o[1] * k, 0.0)

    def box(self, key, s0, s1, y0, y1, d0, d1, paint):
        solid(key, [self.p(s, y, d) for s in (s0, s1) for y in (y0, y1) for d in (d0, d1)], paint)

    def flat(self, key, s0, s1, y0, y1, d, paint, cell=None):
        if cell:
            grid(key, self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d), self.out(), paint, cell)
        else:
            face(key, [self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], self.out(), paint)


# The house being built: its walls' own shade (see house_tone), set per house in the loop below.
HOUSE_TONE = (1.0, 0.0)


def house_tone(hid):
    """A house's walls a shade lighter or darker and a touch warmer or cooler than houses.json names them, as no two
    batches of brick or pots of paint are quite alike: (lightness factor, warmth), seeded by the house's id."""
    r = random.Random(f"tone:{hid}")
    return r.uniform(0.95, 1.045), r.uniform(-0.025, 0.025)


def toned(h):
    k, warm = HOUSE_TONE
    c = [int(h[i:i + 2], 16) * k for i in (1, 3, 5)]
    c = (c[0] * (1 + warm), c[1], c[2] * (1 - warm))
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(v))) for v in c)


def surface(spec):
    """'brick:#b06040' or 'render:#e8e4dc' -> (material, colour): a wall's, in its house's own shade."""
    m, c = spec.split(":")
    return m, toned(c)


# ---------------------------------------------------------------- openings
WIDTH = {"w": 1.2, "W": 2.1, "n": 0.7, "d": 1.0, "D": 1.7, "g": 2.5, "G": 3.1, "s": 2.8, "a": 1.15, "_": 1.0, "o": 0.6, "c": 3.0, "r": 1.9, "x": 3.0}


class Hole:
    def __init__(self, kind, s0, s1, y0, y1, storey=0, opt=None):
        self.kind, self.s0, self.s1, self.y0, self.y1, self.storey = kind, s0, s1, y0, y1, storey
        self.opt = opt or {}  # this opening's own settings over the face's (an `at` item's third element)


def layout(fs, length):
    """The openings of a facade spec: rows of tokens spread evenly, or explicit 'at' positions."""
    holes = []
    floors = fs.get("floors", [0.0, 2.85, 5.6, 8.3])
    margin = fs.get("margin", 0.7)
    for k, row in enumerate(fs.get("rows", [])):
        f = floors[k] if k < len(floors) else floors[-1] + 2.75 * (k - len(floors) + 1)
        items = []
        for tok in row.split():
            kind = tok[0]
            w = float(tok[1:]) if len(tok) > 1 else WIDTH[kind]
            items.append((kind, w))
        if not items:
            continue
        total = sum(w for _, w in items)
        free = length - 2 * margin - total
        if free < 0:
            scale = (length - 2 * margin) / total
            items = [(kd, w * scale) for kd, w in items]
            free = 0.0
        gap = free / (len(items) - 1) if len(items) > 1 else 0.0
        s = margin if len(items) > 1 else (length - total) / 2
        for kind, w in items:
            if kind != "_":
                holes.append(opening_heights(kind, s, s + w, f, k, fs))
            s += w + gap
    for item in fs.get("at", []):
        # [s, token] or [s, token, {settings}]: "y": [sill, head] from the storey's floor, and any of the face's
        # settings for this opening alone (frame, panes, surround, bars, glass, door, garage ...)
        s, tok = item[0], item[1]
        opt = item[2] if len(item) > 2 else {}
        kind = tok[0]
        w = float(tok[1:].split("@")[0]) if len(tok) > 1 and tok[1] != "@" else WIDTH[kind]
        k = int(tok.split("@")[1]) if "@" in tok else 0
        f = floors[k] if k < len(floors) else floors[-1]
        h = opening_heights(kind, s - w / 2, s + w / 2, f, k, fs)
        if "y" in opt:
            h.y0, h.y1 = f + opt["y"][0], f + opt["y"][1]
        h.opt = opt
        holes.append(h)
    return holes


def opening_heights(kind, s0, s1, f, storey, fs):
    head = fs.get("head", 2.2)
    sill = fs.get("sill_h", 0.85)
    if kind in "dD":
        return Hole(kind, s0, s1, f + (0.05 if storey == 0 else 0.0), f + head + 0.05, storey)
    if kind in "gG":
        return Hole(kind, s0, s1, f + 0.02, f + fs.get("garage_h", 2.25), storey)
    if kind == "x":  # no wall here: another volume's front stands in this place (a gable over the middle of a facade)
        return Hole(kind, s0, s1, -50.0, 99.0, storey)
    if kind == "p":  # a corner porch's way in (a volume's `porch` builds what is behind it)
        return Hole(kind, s0, s1, f - 0.05, f + 2.3, storey)
    if kind == "c":  # a carport or passage: an open bay under the floor above
        return Hole(kind, s0, s1, f - 0.05, f + fs.get("garage_h", 2.6), storey)
    if kind == "s":
        return Hole(kind, s0, s1, f + 0.4, f + 2.55, storey)
    if kind == "o":  # small attic or toilet window
        return Hole(kind, s0, s1, f + 1.2, f + 1.9, storey)
    if kind == "a":
        return Hole(kind, s0, s1, f + sill, f + head + 0.15, storey)
    if kind == "W" and storey > 0 and fs.get("low_wide"):
        return Hole(kind, s0, s1, f + 0.25, f + head, storey)
    return Hole(kind, s0, s1, f + sill, f + head, storey)


def build_opening(F, h, fs, wallkey, wallcol, rng, room=9.0):
    """Reveals, frame, glass, sill, lintel, door or garage door and shutters for one hole in a facade. `room`: metres of
    wall over the opening's head, below the eaves or the gable's edge."""
    if h.kind in "xp":  # only a gap in the wall (p: a corner porch's, see porch)
        return
    depth = h.opt.get("depth", fs.get("depth", 0.14))
    rows_f, rows_s = fs.get("frame_rows"), fs.get("style_rows")  # per storey, from the ground up
    frame = rows_f[min(h.storey, len(rows_f) - 1)] if rows_f else fs.get("frame", "#f2f0ea")
    style = rows_s[min(h.storey, len(rows_s) - 1)] if rows_s else fs.get("style", "classic")
    fs = {**fs, "frame": frame, "style": style, **h.opt}
    frame, style = fs["frame"], fs["style"]
    s0, s1, y0, y1 = h.s0, h.s1, h.y0, h.y1
    w = s1 - s0
    N = ("near", "trim")
    GL = ("near", "glass")
    # A house you walk into: its ground floor's window glass and door leaves in meshes of their own (see MATS).
    shut = fs.get("walkin") if h.storey == 0 else None         # "shut" or "corner"
    if shut:
        GL = ("near", f"{shut}_glass")
    if h.kind == "c":
        # The bay: its sides, ceiling and back wall in the wall's surface, the back in shade.
        dd = fs.get("bay_depth", 2.5)
        for sx, sgn in ((s0, 1), (s1, -1)):
            face(wallkey, [F.p(sx, y0, 0), F.p(sx, y0, -dd), F.p(sx, y1, -dd), F.p(sx, y1, 0)], (F.t[0] * sgn, F.t[1] * sgn, 0), shade(wallcol, 0.8))
        face(("near", "render"), [F.p(s0, y1, 0), F.p(s1, y1, 0), F.p(s1, y1, -dd), F.p(s0, y1, -dd)], (0, 0, -1), "#d9d7d2")
        F.flat(wallkey, s0, s1, y0, y1, -dd, shade(wallcol, 0.75))
        face(("near", "render"), [F.p(s0, y0 + 0.04, 0), F.p(s1, y0 + 0.04, 0), F.p(s1, y0 + 0.04, -dd), F.p(s0, y0 + 0.04, -dd)], (0, 0, 1), "#8d8b86")
        return
    # A painted band round the opening (the blue or sandstone surrounds of older houses), or a band of stone;
    # `surround_arch`: its head a shallow arch, the glass (a window's, a door's fanlight) filling it.
    if fs.get("surround"):
        sc, bw = fs["surround"], fs.get("surround_w", 0.14)
        sk = ("near", fs["surround_mat"]) if fs.get("surround_mat") else wallkey
        F.flat(sk, s0 - bw, s0, y0 - (0.07 if h.kind not in "dDgG" else 0), y1, 0.006, sc)
        F.flat(sk, s1, s1 + bw, y0 - (0.07 if h.kind not in "dDgG" else 0), y1, 0.006, sc)
        if fs.get("surround_arch"):
            n, cx, rise = 8, (s0 + s1) / 2, 0.3 * w
            def arc(i, r):
                a = math.pi * i / n
                return cx - math.cos(a) * r, y1 + math.sin(a) * rise * r / (w / 2)
            for i in range(n):
                (a0, b0), (a1, b1) = arc(i, w / 2), arc(i + 1, w / 2)
                (c0, d0), (c1, d1) = arc(i, w / 2 + bw), arc(i + 1, w / 2 + bw)
                face(sk, [F.p(a0, b0, 0.006), F.p(a1, b1, 0.006), F.p(c1, d1, 0.006), F.p(c0, d0, 0.006)], F.out(), sc)
                # the glass in the arch's head: on the wall's face (the hole itself stays square), framed by the band
                face(("near", "glass"), [F.p(cx, y1, 0.004), F.p(a1, b1, 0.004), F.p(a0, b0, 0.004)], F.out(), "#283035")
            F.box(("near", "trim"), s0, s1, y1 - 0.03, y1 + 0.03, 0.0, 0.012, frame)
        else:
            F.flat(sk, s0 - bw, s1 + bw, y1, y1 + bw, 0.006, sc)
    if fs.get("lintel_stone"):  # a slab of stone over the opening, standing out a little
        F.box(("near", "render"), s0 - 0.12, s1 + 0.12, y1, y1 + 0.22, 0.0, 0.03, fs["lintel_stone"])
    if fs.get("beam"):  # a timber lintel over the opening, reaching well past it
        F.box(("near", "trim"), s0 - 0.24, s1 + 0.24, y1, y1 + 0.2, 0.0, 0.035, fs["beam"])
    # Reveals: the wall's own surface turned into the opening (`reveal`: another colour of it, a deep doorway's bricks).
    F_in = -depth
    wall_shade, wallcol = wallcol, fs.get("reveal", wallcol)
    for sx, sgn in ((s0, 1), (s1, -1)):  # the side reveals face into the opening
        face(wallkey, [F.p(sx, y0, 0), F.p(sx, y0, F_in), F.p(sx, y1, F_in), F.p(sx, y1, 0)], (F.t[0] * sgn, F.t[1] * sgn, 0), wallcol)
    face(wallkey, [F.p(s0, y1, 0), F.p(s1, y1, 0), F.p(s1, y1, F_in), F.p(s0, y1, F_in)], (0, 0, -1), shade(wallcol, 0.9))
    if h.kind not in "dDgG":
        face(wallkey, [F.p(s0, y0, 0), F.p(s1, y0, 0), F.p(s1, y0, F_in), F.p(s0, y0, F_in)], (0, 0, 1), wallcol)
    wallcol = wall_shade
    # Lintel: a course of bricks on end over the opening (brick walls), or a stone lintel. A brick wall's opening with
    # nothing else over its head gets the soldier course of most Flemish village houses, a shade darker than the wall
    # (houses.json `soldier`: false leaves it out).
    lintel = fs.get("lintel")
    if (not lintel and wallkey[1] == "brick" and fs.get("soldier", True) and h.kind in "wWndDorgG" and room > 0.3
            and not (fs.get("surround") or fs.get("lintel_stone") or fs.get("beam"))):
        lintel = shade(wallcol, 0.88)
    if lintel and h.kind != "s":
        if h.kind == "a":  # a segmental arch of bricks on end: a few short pieces round the head
            n = 7
            for i in range(n):
                a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
                r0, r1 = w / 2 + 0.02, w / 2 + 0.24
                cx, cy = (s0 + s1) / 2, y1 - w * 0.2
                pts = []
                for a in (a0, a1):
                    for r in (r0, r1):
                        pts.append((cx - math.cos(a) * r, cy + math.sin(a) * r * 0.45 + w * 0.2))
                face(wallkey, [F.p(pts[0][0], pts[0][1], 0.012), F.p(pts[2][0], pts[2][1], 0.012),
                               F.p(pts[3][0], pts[3][1], 0.012), F.p(pts[1][0], pts[1][1], 0.012)], F.out(), lintel)
        else:
            f = face(wallkey, [F.p(s0 - 0.06, y1, 0.008), F.p(s1 + 0.06, y1, 0.008), F.p(s1 + 0.06, y1 + 0.2, 0.008), F.p(s0 - 0.06, y1 + 0.2, 0.008)], F.out(), lintel)
            if f is not None and wallkey[1] == "brick":
                f[BM[wallkey].faces.layers.int["soldier"]] = 1  # the bricks stand on end
    # Sill: stone (blue stone or concrete) under windows, sloping out a little.
    if h.kind not in "dDgGs" and fs.get("sill", "#8f8f8a") != "none":
        sc = fs.get("sill", "#8f8f8a")
        F.box(("near", "render"), s0 - 0.05, s1 + 0.05, y0 - 0.07, y0, -depth + 0.02, 0.05, sc)
    if h.kind in "dD":
        # Doorstep of blue stone, then the leaf.
        F.box(("near", "render"), s0 - 0.08, s1 + 0.08, y0 - 0.25, y0, -depth, 0.28, fs.get("step", "#5c5f62"))
        door(F, h, fs, depth, frame, shut)
        return
    if h.kind in "gG":
        garage(F, h, fs, depth)
        return
    if h.kind == "r" and fs.get("roller_up"):
        # The roller shutter rolled up: its box at the head stays, the window's frame and glass show below it.
        sc = fs.get("roller", "#e9e9e6")
        F.box(N, s0, s1, y1 - 0.2, y1, -depth + 0.02, -depth + 0.1, shade(sc, 0.95))
    elif h.kind == "r":
        # A window behind a closed roller shutter: the frame, the slatted shutter and its box at the head.
        sc = fs.get("roller", "#e9e9e6")
        F.box(N, s0, s1, y0, y1, -depth + 0.02, -depth + 0.06, sc)
        for k in range(1, 14):
            y = y0 + (y1 - y0) * k / 14
            F.box(N, s0 + 0.02, s1 - 0.02, y - 0.006, y + 0.006, -depth + 0.06, -depth + 0.068, shade(sc, 0.8))
        F.box(N, s0, s1, y1 - 0.2, y1, -depth + 0.02, -depth + 0.1, shade(sc, 0.95))
        return
    # Frame round the glass and the glass.
    fd = -depth + 0.02            # the frame's front, just behind the wall
    fw = 0.065 if style != "modern" else 0.05
    gd = fd - 0.03                # the glass, behind the frame's front
    F.box(N, s0, s1, y0, y0 + fw, fd - 0.05, fd, frame)
    F.box(N, s0, s1, y1 - fw, y1, fd - 0.05, fd, frame)
    F.box(N, s0, s0 + fw, y0, y1, fd - 0.05, fd, frame)
    F.box(N, s1 - fw, s1, y0, y1, fd - 0.05, fd, frame)
    curtains = fs.get("curtains", 0.5) > rng.random() and h.kind != "s"
    top_dark = "#283035"
    if fs.get("drapes"):  # curtains drawn to the sides, seen through the pane: [colour, share left, share right], in folds
        dc, left, right = fs["drapes"]
        a, b = s0 + fw, s1 - fw
        F.flat(GL, a, b, y0 + fw, y1 - fw, gd, "#2b2522")
        for sa, sb in ((a, a + (b - a) * left), (b - (b - a) * right, b)):
            n = max(2, round((sb - sa) / 0.075))
            for i in range(n):
                F.flat(GL, sa + (sb - sa) * i / n, sa + (sb - sa) * (i + 1) / n, y0 + fw, y1 - fw, gd + 0.002, shade(dc, (0.72, 1.0, 0.86, 1.08)[(i * 3 + n) % 4]))
    elif fs.get("glass"):  # glass of its own colour: glass blocks, a pane catching the sky
        F.flat(GL, s0 + fw, s1 - fw, y0 + fw, y1 - fw, gd, fs["glass"])
    elif curtains:
        ym = y0 + fw + (y1 - y0 - 2 * fw) * rng.uniform(0.45, 0.62)
        F.flat(GL, s0 + fw, s1 - fw, y0 + fw, ym, gd, rng.choice(["#9f998d", "#aaa497", "#938d82"]))  # net curtains, in the room's shade
        F.flat(GL, s0 + fw, s1 - fw, ym, y1 - fw, gd, top_dark)
    else:
        F.flat(GL, s0 + fw, s1 - fw, y0 + fw, y1 - fw, gd, rng.choice(["#283035", "#2c3338", "#252b2f"]))
    # Mullions and transoms.
    cols, rows = fs.get("panes", [2 if w > 0.9 else 1, 1])
    if h.kind == "s":
        cols, rows = max(1, round(w / 1.4)), 1
    if h.kind == "W" and style == "modern":
        cols = 2
    bar = 0.05 if style != "old" else 0.035
    # Where the mullions stand (fractions of the width): even, or `cuts` (a wide pane between two narrow ones).
    cuts = fs.get("cuts") or [i / cols for i in range(1, cols)]
    for c in cuts:
        s = s0 + w * c
        F.box(N, s - bar / 2, s + bar / 2, y0, y1, fd - 0.04, fd - 0.005, frame)
    for j in range(1, rows):
        y = y0 + (y1 - y0) * j / rows
        F.box(N, s0, s1, y - bar / 2, y + bar / 2, fd - 0.04, fd - 0.005, frame)
    if style == "classic" and rows == 1 and h.kind in "wWa" and fs.get("transom", True):
        y = y0 + (y1 - y0) * 0.72
        F.box(N, s0, s1, y - 0.03, y + 0.03, fd - 0.04, fd - 0.005, frame)
    edges = [s0] + [s0 + w * c for c in cuts] + [s1]  # the panes' sides, left to right
    if fs.get("toplight"):  # a band of small panes along the top (modern frames with a row of little lights)
        yt = y1 - fw - fs["toplight"]
        F.box(N, s0, s1, yt - bar / 2, yt + bar / 2, fd - 0.04, fd - 0.005, frame)
        n = max(2, round(w / 0.3))
        for i in range(1, n):
            s = s0 + w * i / n
            F.box(N, s - 0.02, s + 0.02, yt, y1, fd - 0.04, fd - 0.005, frame)
    for i in fs.get("leaded", []):  # leaded lights: a lattice of diamonds of thin lead over these panes
        a, b = edges[i] + fw, edges[i + 1] - fw
        lo, hi = y0 + fw, y1 - fw
        dw, dh = 0.14, 0.2           # a diamond's width and height
        nw, nh = (b - a) / dw, (hi - lo) / dh
        for sg in (1, -1):
            # the lines s = a + dw * (k + sg * (y - lo) / dh), each cut to the pane
            for k in range(math.floor(-nh if sg > 0 else 0), math.ceil(nw if sg > 0 else nw + nh) + 1):
                if sg > 0:
                    ya, yb = max(lo, lo - k * dh), min(hi, lo + (nw - k) * dh)
                else:
                    ya, yb = max(lo, lo + (k - nw) * dh), min(hi, lo + k * dh)
                if yb - ya < 0.03:
                    continue
                sa, sb = (a + dw * (k + sg * (y - lo) / dh) for y in (ya, yb))
                t = 0.006
                face(N, [F.p(sa, ya - t, gd + 0.004), F.p(sb, yb - t, gd + 0.004), F.p(sb, yb + t, gd + 0.004), F.p(sa, ya + t, gd + 0.004)], F.out(), "#4a4c4e")
    if fs.get("bars"):  # guard bars across the lower part of these panes (a window that opens to the floor)
        g = fs["bars"]
        for i in g.get("cols", range(len(edges) - 1)):
            a, b = edges[i], edges[i + 1]
            for j in range(g.get("n", 5)):
                y = y0 + 0.12 + (y1 - y0) * g.get("top", 0.6) * j / max(1, g.get("n", 5) - 1)
                F.box(N, a + 0.02, b - 0.02, y - 0.014, y + 0.014, -depth + 0.025, -depth + 0.05, g.get("c", frame))
    if h.kind == "s":
        F.box(N, s0, s1, y0 - 0.4, y0, -depth + 0.03, 0.0, fs.get("riser", "#2e3134"))
        if fs.get("sign"):
            F.box(N, s0 - 0.1, s1 + 0.1, y1 + 0.12, y1 + 0.55, 0.0, 0.06, fs["sign"])
    # Shutters: a leaf each side, against the wall.
    if fs.get("shutters") and h.kind in "wa" and y0 < 2.5:
        sc = fs["shutters"]
        for a, b in ((s0 - w / 2 - 0.03, s0 - 0.03), (s1 + 0.03, s1 + w / 2 + 0.03)):
            F.box(N, a, b, y0 - 0.02, y1 + 0.02, 0.0, 0.035, sc)
            for k in range(1, 4):  # the boards' lines
                y = y0 + (y1 - y0) * k / 4
                F.box(N, a + 0.03, b - 0.03, y - 0.012, y + 0.012, 0.035, 0.045, shade(sc, 0.75))


def door(F, h, fs, depth, frame, shut=None):
    """`shut`: a house you walk into ("shut" or "corner"); the leaves (and their glass) go into meshes of their own (see MATS)."""
    N = ("near", "trim")
    LEAF, LEAF_GLASS = (("near", f"{shut}_trim"), ("near", f"{shut}_glass")) if shut else (N, ("near", "glass"))
    s0, s1, y0, y1 = h.s0, h.s1, h.y0, h.y1
    c = fs.get("door", "#4a3426")
    fd = -depth + 0.02
    fw = 0.07
    F.box(N, s0, s1, y1 - fw, y1, fd - 0.06, fd, frame)
    F.box(N, s0, s0 + fw, y0, y1, fd - 0.06, fd, frame)
    F.box(N, s1 - fw, s1, y0, y1, fd - 0.06, fd, frame)
    leaves = 2 if h.kind == "D" else 1
    lw = (s1 - s0 - 2 * fw) / leaves
    top = y1 - fw
    fan = fs.get("fanlight", False)
    if fan:  # a glazed fanlight over the door
        top = y1 - fw - 0.45
        F.box(N, s0, s1, top - 0.04, top + 0.02, fd - 0.06, fd, frame)
        F.flat(("near", "glass"), s0 + fw, s1 - fw, top + 0.02, y1 - fw, fd - 0.04, "#283035")
        if fan == "sun":  # glazing bars fanning out from the middle of the transom, as on older doors
            cx, cy = (s0 + s1) / 2, top + 0.02
            r = y1 - fw - cy
            for k in range(1, 6):
                a = math.pi * k / 6
                ex = max(s0 + fw, min(s1 - fw, cx - math.cos(a) * (s1 - s0) / 2))
                ey = cy + math.sin(a) * r
                d = Vector((ex - cx, ey - cy))
                n = Vector((-d.y, d.x)).normalized() * 0.012
                face(N, [F.p(cx + n.x, cy + n.y, fd - 0.035), F.p(cx - n.x, cy - n.y, fd - 0.035),
                         F.p(ex - n.x, ey - n.y, fd - 0.035), F.p(ex + n.x, ey + n.y, fd - 0.035)], F.out(), frame)
            F.box(N, cx - 0.09, cx + 0.09, cy, cy + 0.07, fd - 0.04, fd - 0.03, frame)
    for i in range(leaves):
        a, b = s0 + fw + lw * i, s0 + fw + lw * (i + 1)
        F.box(LEAF, a + 0.005, b - 0.005, y0, top, fd - 0.08, fd - 0.03, c)
        if fs.get("door_glass", True):
            F.flat(LEAF_GLASS, a + 0.14, b - 0.14, y0 + (top - y0) * 0.55, top - 0.14, fd - 0.025, "#2a3034")
            F.box(LEAF, a + 0.1, b - 0.1, y0 + 0.18, y0 + (top - y0) * 0.45, fd - 0.03, fd - 0.015, shade(c, 0.85))
        else:
            for (q0, q1) in ((0.12, 0.45), (0.55, 0.9)):
                F.box(LEAF, a + 0.1, b - 0.1, y0 + (top - y0) * q0, y0 + (top - y0) * q1, fd - 0.03, fd - 0.015, shade(c, 0.85))
        hs = b - 0.1 if i == 0 else a + 0.1
        F.box(LEAF, hs - 0.02, hs + 0.02, y0 + 1.0, y0 + 1.25, fd - 0.03, fd + 0.01, "#9a9c9e")


def garage(F, h, fs, depth):
    N = ("near", "trim")
    s0, s1, y0, y1 = h.s0, h.s1, h.y0, h.y1
    c = fs.get("garage", "#ece9e2")
    fd = -depth + 0.02
    F.box(N, s0, s1, y0, y1, fd - 0.08, fd - 0.04, c)
    if fs.get("garage_ribs") == "v":  # an old up-and-over door: upright ribs
        n = max(4, round((s1 - s0) / 0.22))
        for k in range(1, n):
            s = s0 + (s1 - s0) * k / n
            F.box(N, s - 0.012, s + 0.012, y0 + 0.03, y1 - 0.03, fd - 0.04, fd - 0.03, shade(c, 0.78))
    else:  # a sectional door: its panels
        n = 5
        for k in range(1, n):
            y = y0 + (y1 - y0) * k / n
            F.box(N, s0 + 0.03, s1 - 0.03, y - 0.012, y + 0.012, fd - 0.04, fd - 0.03, shade(c, 0.78))
    for k in range(fs.get("garage_windows", 0)):  # a row of small windows across one panel
        s = s0 + (s1 - s0) * (k + 0.5) / fs["garage_windows"]
        F.box(N, s - 0.2, s + 0.2, y0 + (y1 - y0) * 0.64, y0 + (y1 - y0) * 0.72, fd - 0.04, fd - 0.025, "#e8e8e4")
        F.flat(("near", "glass"), s - 0.16, s + 0.16, y0 + (y1 - y0) * 0.65, y0 + (y1 - y0) * 0.71, fd - 0.024, "#2c3338")
    if fs.get("wicket"):  # a door let into the garage door, at this fraction of its width
        a = s0 + (s1 - s0) * fs["wicket"]
        for s in (a - 0.45, a + 0.45):
            F.box(N, s - 0.015, s + 0.015, y0 + 0.05, y0 + 2.05, fd - 0.04, fd - 0.025, shade(c, 0.7))
        F.box(N, a - 0.45, a + 0.45, y0 + 2.03, y0 + 2.06, fd - 0.04, fd - 0.025, shade(c, 0.7))
        F.box(N, a + 0.28, a + 0.36, y0 + 1.0, y0 + 1.03, fd - 0.04, fd - 0.0, "#5e6062")
    else:
        F.box(N, (s0 + s1) / 2 - 0.12, (s0 + s1) / 2 + 0.12, y0 + 0.35, y0 + 0.4, fd - 0.04, fd - 0.02, "#7d7f81")


def counter(F, c, bottom, wallcol):
    """A shop's counter standing out from its front (the chip shop's): sides in the wall's surface from the wall to
    two aluminium posts, a roller shutter between them, and over it all a dark sign band with a light along its top
    and bottom edges (no lettering). A block for walking into; the open data's canopy blocks there are left out of
    the drawing (they stay for walking into)."""
    N, R = ("near", "trim"), ("near", "render")
    s0, s1 = c["s"]
    d, top = c["d"], c["top"]
    sa, sb, st = c["sign"]
    for a, b in ((s0, s0 + 0.1), (s1 - 0.1, s1)):
        F.box(R, a, b, bottom, top, 0.0, d - 0.1, wallcol)
        F.box(N, a, b, 0.0, top, d - 0.1, d, c["posts"])
    sh = c["shutter"]
    F.box(N, s0 + 0.1, s1 - 0.1, 0.02, top - 0.22, d - 0.09, d - 0.06, sh)
    for k in range(1, int((top - 0.26) / 0.11) + 1):  # the slats
        y = 0.02 + 0.11 * k
        F.box(N, s0 + 0.12, s1 - 0.12, y - 0.008, y + 0.008, d - 0.06, d - 0.052, shade(sh, 0.8))
    F.box(N, s0 + 0.1, s1 - 0.1, top - 0.24, top, d - 0.12, d - 0.03, shade(sh, 0.9))  # the shutter's box
    F.box(N, sa, sb, top, st, -0.02, d + 0.06, c["c"])
    for y0, y1 in ((top + 0.06, top + 0.1), (st - 0.1, st - 0.06)):
        F.box(N, sa + 0.05, sb - 0.05, y0, y1, d + 0.06, d + 0.072, c["glow"])
    for y0, y1 in ((top - 0.01, top + 0.03), (st - 0.03, st + 0.01)):  # its aluminium edges
        F.box(N, sa - 0.01, sb + 0.01, y0, y1, -0.02, d + 0.08, c["posts"])
    solids.append(([list(F.p(s, 0, dd)[:2]) for s, dd in ((s0, 0.0), (s1, 0.0), (s1, d + 0.06), (s0, d + 0.06))], st))
    replaces.append([list(F.p(s, 0, dd)[:2]) for s, dd in ((sa - 0.3, -0.3), (sb + 0.3, -0.3), (sb + 0.3, d + 0.4), (sa - 0.3, d + 0.4))])


# ---------------------------------------------------------------- walls
def streak_face(F, pts, ks):
    """A face of the rain streaks through wall points (s, y) 12 mm out of the wall (in front of its bands and
    patches): k at each corner is how much it darkens the wall there (1: not at all)."""
    bm = BM[("near", "streaks")]
    vs = [V(*F.p(s, y, 0.012)) for s, y in pts]
    a, b, c = vs[0], vs[1], vs[2]
    o = Vector((F.o[0], -F.o[1], 0))
    if (b - a).cross(c - b).dot(o) < 0:
        vs, ks = vs[::-1], ks[::-1]
    f = bm.faces.new([bm.verts.new(v) for v in vs])
    lay = bm.loops.layers.float_color["Color"]
    for lp, k in zip(f.loops, ks):
        lp[lay] = (k, k, k, 1.0)


def streaks(F, holes, fs, wallcol, lowest):
    """Faint streaks where rain runs off the windows' sills and down the wall: one from each end of the sill, as the
    water drips off there, and a wash under its middle. Each fades out downwards; none reaches the foot of the wall
    (`lowest`, m over the floor) or the head of an opening below it. Seeded by the window's place, so they stay.
    Darker on a light wall: white paint in the sun lies well over the game's white, where its tone curve flattens a
    multiply, and the grey of a streak shows most on it, as on a real whitewashed front."""
    light = max(0.0, min(1.0, (sum(int(wallcol[i:i + 2], 16) for i in (1, 3, 5)) / 765 - 0.45) / 0.4))
    for h in holes:
        if h.kind not in "wWnoar" or h.y0 < 0.5:
            continue
        r = random.Random(f"streak:{F.a[0]:.2f}:{F.a[1]:.2f}:{h.s0:.2f}:{h.y0:.2f}")
        sill = h.kind not in "dDgGs" and {**fs, **h.opt}.get("sill", "#8f8f8a") != "none"  # as build_opening has it
        yt = h.y0 - (0.07 if sill else 0.0)  # under the sill, or the reveal's foot

        def floor_of(a, b):
            """How low a streak between a and b may run: not into an opening below it, nor over its lintel."""
            lim = lowest
            for g in holes:
                if g is h or g.s1 + 0.1 < a or g.s0 - 0.1 > b:
                    continue
                if g.kind == "x" and g.y0 < yt:
                    return yt  # no wall there
                if g.y1 <= yt + 1e-6:
                    lim = max(lim, g.y1 + 0.28)
            return lim

        for sc in (h.s0 - 0.03, h.s1 + 0.03):  # from the sill's ends
            if r.random() > 0.85:
                continue
            wd = r.uniform(0.12, 0.2)
            k = r.uniform(0.56, 0.68) - 0.22 * light  # at its middle, under the sill
            L = min(r.uniform(0.5, 1.1), yt - floor_of(sc - wd / 2, sc + wd / 2))
            if L < 0.25:
                continue
            ym, yb, km = yt - 0.4 * L, yt - L, 1 - (1 - k) * 0.55
            top = [sc - wd * 0.3, sc, sc + wd * 0.3]
            mid = [sc - wd * 0.45, sc, sc + wd * 0.45]
            bot = [sc - wd / 2, sc, sc + wd / 2]
            for i in range(2):
                streak_face(F, [(top[i], yt), (top[i + 1], yt), (mid[i + 1], ym), (mid[i], ym)], [1.0 if i == 0 else k, k if i == 0 else 1.0, km if i == 0 else 1.0, 1.0 if i == 0 else km])
                streak_face(F, [(mid[i], ym), (mid[i + 1], ym), (bot[i + 1], yb), (bot[i], yb)], [1.0 if i == 0 else km, km if i == 0 else 1.0, 1.0, 1.0])
        if r.random() < 0.7 and h.s1 - h.s0 > 0.5:  # the wash under the sill's middle
            k = r.uniform(0.78, 0.86) - 0.14 * light
            a, b = h.s0 + 0.12, h.s1 - 0.12
            L = min(r.uniform(0.2, 0.4), yt - floor_of(a, b))
            if L >= 0.15:
                cols = [h.s0 - 0.04, a, b, h.s1 + 0.04]
                for i in range(3):
                    kt = [1.0, k, k, 1.0]
                    streak_face(F, [(cols[i], yt), (cols[i + 1], yt), (cols[i + 1], yt - L), (cols[i], yt - L)], [kt[i], kt[i + 1], 1.0, 1.0])


def facade(F, length, top, holes, spec, fs, bottom, rng, far_key=None, far_col=None):
    """A wall from s = 0 to `length`, from `bottom` up to the line `top` ([(s, y)]), with its holes; below the
    plinth in the plinth's surface. Cut into cells for the baked light."""
    wm, wc = surface(fs.get("wall", spec["wall"]))
    pl = fs.get("plinth", spec.get("plinth"))
    pm, pc, ph = (surface(pl[1]) + (pl[0],)) if pl else (wm, wc, -99)
    key = ("near", wm)

    def ytop(s):
        for (sa, ya), (sb, yb) in zip(top, top[1:]):
            if sa - 1e-6 <= s <= sb + 1e-6:
                return ya + (yb - ya) * (s - sa) / max(sb - sa, 1e-9)
        return top[-1][1]

    xs = sorted({0.0, length, *[s for h in holes for s in (h.s0, h.s1)], *[s for s, _ in top]})
    xs = [s for s in xs if -1e-6 <= s <= length + 1e-6]
    for xa, xb in zip(xs, xs[1:]):
        if xb - xa < 1e-4:
            continue
        xm = (xa + xb) / 2
        cuts = sorted((h.y0, h.y1) for h in holes if h.s0 <= xm <= h.s1)
        spans, y = [], bottom
        for y0, y1 in cuts:
            spans.append((y, y0))
            y = y1
        spans.append((y, None))
        for ya, yb in spans:
            pieces = [(ya, yb)]
            if ya < ph and (yb is None or yb > ph):
                pieces = [(ya, ph), (ph, yb)]
            for y0, y1 in pieces:
                in_plinth = y1 is not None and y1 <= ph + 1e-6
                k, c = (("near", pm), pc) if in_plinth else (key, wc)
                ta = ytop(xa) if y1 is None else y1
                tb = ytop(xb) if y1 is None else y1
                if max(ta, tb) - y0 < 1e-4:
                    continue
                grid(k, F.p(xa, y0), F.p(xb, y0), F.p(xb, tb), F.p(xa, ta), F.out(), c)
    if fs.get("boards"):  # horizontal boards (weatherboarding): a shadow line under each board, above the plinth
        step, bc = fs["boards"]
        lowest_top = min(y for _, y in top)
        y = max(ph, 0.0) + step
        while y < lowest_top - 0.08:
            for xa, xb in zip(xs, xs[1:]):
                xm = (xa + xb) / 2
                if xb - xa < 1e-3 or any(h.s0 <= xm <= h.s1 and h.y0 - 0.03 <= y <= h.y1 + 0.03 for h in holes):
                    continue
                F.flat(key, xa, xb, y - 0.012, y + 0.012, 0.004, bc)
            y += step
    for h in holes:
        build_opening(F, h, fs, key, wc, rng, min(ytop(h.s0), ytop(h.s1)) - h.y1)
    streaks(F, holes, fs, wc, max(0.35, ph + 0.05))
    if fs.get("counter"):
        counter(F, fs["counter"], bottom, wc)
    if fs.get("poster"):  # a framed poster case on the wall, left blank
        s0, s1, y0, y1, fc, pc = fs["poster"]
        F.box(("near", "trim"), s0, s1, y0, y1, 0.0, 0.03, fc)
        F.flat(("near", "glass"), s0 + 0.06, s1 - 0.06, y0 + 0.06, y1 - 0.06, 0.033, pc)
        for a, b, c0, c1 in ((s0 + 0.13, s1 - 0.13, y0 + 0.13, y0 + 0.155), (s0 + 0.13, s1 - 0.13, y1 - 0.155, y1 - 0.13),
                             (s0 + 0.13, s0 + 0.155, y0 + 0.13, y1 - 0.13), (s1 - 0.155, s1 - 0.13, y0 + 0.13, y1 - 0.13)):
            F.box(("near", "trim"), a, b, c0, c1, 0.033, 0.042, fc)  # a thin inner frame
    anchors = fs.get("anchor_at") or [length * (k + 0.5) / fs["anchors"] for k in range(fs.get("anchors", 0))]
    for s in anchors:  # wall anchors: iron crosses at the upper floor, or fleurs-de-lis (`anchor_style` "lis")
        y = fs.get("anchor_y", 4.6)
        ac = fs.get("anchor_c", "#2a2a2a")
        if fs.get("anchor_style") == "lis":
            NT_ = ("near", "trim")
            F.box(NT_, s - 0.025, s + 0.025, y - 0.3, y + 0.2, 0.0, 0.03, ac)            # the stem
            F.box(NT_, s - 0.11, s + 0.11, y - 0.06, y - 0.02, 0.0, 0.035, ac)           # the band across it
            face(NT_, [F.p(s, y + 0.2, 0.031), F.p(s + 0.05, y + 0.26, 0.031), F.p(s, y + 0.36, 0.031), F.p(s - 0.05, y + 0.26, 0.031)], F.out(), ac)
            for sg in (1, -1):                                                          # the petals curling out and down
                pts = [(0.02, 0.0), (0.1, 0.1), (0.17, 0.08), (0.19, -0.02), (0.15, -0.08)]
                for (a0, b0), (a1, b1) in zip(pts, pts[1:]):
                    face(NT_, [F.p(s + sg * a0, y + b0 - 0.018, 0.031), F.p(s + sg * a1, y + b1 - 0.018, 0.031),
                               F.p(s + sg * a1, y + b1 + 0.018, 0.031), F.p(s + sg * a0, y + b0 + 0.018, 0.031)], F.out(), ac)
                face(NT_, [F.p(s + sg * 0.02, y - 0.2, 0.031), F.p(s + sg * 0.09, y - 0.3, 0.031), F.p(s + sg * 0.05, y - 0.31, 0.031)], F.out(), ac)
        else:
            F.box(("near", "trim"), s - 0.03, s + 0.03, y - 0.28, y + 0.28, 0.0, 0.03, ac)
            F.box(("near", "trim"), s - 0.2, s + 0.2, y - 0.025, y + 0.025, 0.0, 0.03, ac)
            F.box(("near", "trim"), s - 0.09, s + 0.09, y + 0.12, y + 0.16, 0.0, 0.03, ac)
            F.box(("near", "trim"), s - 0.09, s + 0.09, y - 0.16, y - 0.12, 0.0, 0.03, ac)
    for g in fs.get("signs", []):  # a sign board: its box, a light edge round it and a small sloping hood over it
        a, b, y0, y1, c = g["s"] - g["w"] / 2, g["s"] + g["w"] / 2, g["y"], g["y"] + g["h"], g["c"]
        F.box(("near", "trim"), a, b, y0, y1, 0.0, 0.1, c)
        solid(("near", "trim"), [F.p(s, y, d) for s in (a - 0.03, b + 0.03) for y, d in ((y1, 0.0), (y1, 0.2), (y1 + 0.03, 0.2), (y1 + 0.12, 0.0))], shade(c, 0.92))
        for c0, c1, e0, e1 in ((a, b, y0, y0 + 0.02), (a, b, y1 - 0.02, y1), (a, a + 0.02, y0, y1), (b - 0.02, b, y0, y1)):
            F.box(("near", "trim"), c0, c1, e0, e1, 0.1, 0.106, shade(c, 0.8))
    for s, y, r, d, c, c2 in fs.get("octagons", []):  # an eight-sided light box on the wall, a plain disc in its middle: no brand
        ring8 = lambda q, dd: [F.p(s + math.cos(math.pi * (k + 0.5) / 4) * q, y + math.sin(math.pi * (k + 0.5) / 4) * q * 1.12, dd) for k in range(8)]  # noqa: E731
        solid(("near", "trim"), ring8(r, 0.02) + ring8(r, d), "#e9dfc6")
        face(("near", "trim"), ring8(r * 0.93, d + 0.004), F.out(), c)
        face(("near", "trim"), ring8(r * 0.62, d + 0.007), F.out(), c2)
        face(("near", "trim"), ring8(r * 0.53, d + 0.01), F.out(), shade(c, 0.8))
    for s, y, w, h, c, c2 in fs.get("hung", []):  # a sign hung out from the wall on a bracket, seen from along the street
        F.box(("near", "trim"), s - 0.015, s + 0.015, y + h + 0.03, y + h + 0.06, 0.0, 0.12 + w, "#2f3133")
        F.box(("near", "trim"), s - 0.05, s + 0.05, y, y + h, 0.1, 0.1 + w, c)
        for sg in (-1, 1):
            face(("near", "trim"), [F.p(s + sg * 0.052, yy, dd) for yy, dd in ((y + 0.05, 0.15), (y + 0.05, 0.05 + w), (y + h - 0.05, 0.05 + w), (y + h - 0.05, 0.15))], (F.t[0] * sg, F.t[1] * sg, 0), c2)
    for s, y in fs.get("aircon", []):  # an air conditioner's outdoor unit on two brackets: a round grille over its fan
        NT_, w, h, d = ("near", "trim"), 1.05, 0.85, 0.36
        for q in (s - 0.35, s + 0.35):
            F.box(NT_, q - 0.02, q + 0.02, y - 0.05, y, 0.0, 0.45, "#55585a")
        F.box(NT_, s - w / 2, s + w / 2, y, y + h, 0.1, 0.1 + d, "#e6e5de")
        cx, cy, r = s - 0.12, y + h / 2, 0.33
        disc = lambda q, dd: [F.p(cx + math.cos(math.pi * k / 10) * q, cy + math.sin(math.pi * k / 10) * q, dd) for k in range(20)]  # noqa: E731
        face(NT_, disc(r, 0.1 + d + 0.004), F.out(), "#24272a")
        for q in (0.1, 0.19, 0.28):  # the grille's rings
            o_, i_ = disc(q + 0.008, 0.1 + d + 0.008), disc(q - 0.008, 0.1 + d + 0.008)
            for k in range(20):
                face(NT_, [i_[k], o_[k], o_[(k + 1) % 20], i_[(k + 1) % 20]], F.out(), "#8d9092")
        for k in range(7):  # the vents beside it
            F.box(NT_, s + w / 2 - 0.2, s + w / 2 - 0.05, y + 0.14 + k * 0.09, y + 0.155 + k * 0.09, 0.1 + d, 0.1 + d + 0.006, "#b9b8b0")
    for s, y0, y1, r, c in fs.get("pipes", []):  # a pipe or a cable's duct down the wall
        tube(("near", "trim"), F.p(s, y0, r + 0.01), F.p(s, y1, r + 0.01), r, c, 6)
    for s, d0, w, d, c in fs.get("hatch", []):  # a cellar's steel doors in the pavement before the wall, on the ground there
        for k in (0, 1):
            a = s - w / 2 + k * w / 2
            q = [F.p(a + e, 0, d0 + g_)[:2] for e, g_ in ((0.01, 0), (w / 2 - 0.01, 0), (w / 2 - 0.01, d), (0.01, d))]
            solid(("near", "trim"), [(x, z, terrain(x, z) + lift) for x, z in q for lift in (-0.05, 0.035)], shade(c, 1.0 - 0.06 * k))
    for s, y, w, h, d, c in fs.get("boxes", []):  # things on the wall: air conditioning units, letterboxes, lamps
        F.box(("near", "trim"), s - w / 2, s + w / 2, y, y + h, 0.0, d, c)
    if fs.get("band"):  # a band across the facade: a shop's sign board, a painted cornice
        c, y0, y1 = fs["band"][:3]
        d = fs["band"][3] if len(fs["band"]) > 3 else 0.06
        b0, b1 = (fs["band"][4], fs["band"][5]) if len(fs["band"]) > 5 else (0.05, length - 0.05)
        F.box(("near", "trim"), b0, b1, y0, y1, 0.0, d, c)
    big = 0
    for s0, s1, y0, y1, c in fs.get("strips", []):  # courses of another brick laid in the wall (light bands), patches
        k, c = (("near", c.split(":")[0]), c.split(":")[1]) if ":" in c else (key, c)  # "render:#hex": another surface
        s0, s1 = max(0.0, s0), min(length, s1)
        if y1 - y0 <= 0.6:
            F.flat(k, s0, s1, y0, y1, 0.006, c)
            continue
        dd = 0.002 + 0.002 * big  # big patches under the bands and surrounds, a later one over an earlier one
        big += 1
        # A big patch (another brick, a render): round the openings in it, cut into cells for the light.
        xs = sorted({s0, s1, *[s for h in holes for s in (h.s0, h.s1) if s0 < s < s1]})
        for xa, xb in zip(xs, xs[1:]):
            xm, y = (xa + xb) / 2, y0
            for ha, hb in sorted((h.y0, h.y1) for h in holes if h.s0 <= xm <= h.s1) + [(y1, y1)]:
                if min(ha, y1) - y > 1e-3:
                    F.flat(k, xa, xb, y, min(ha, y1), dd, c, cell=CELL)
                y = max(y, hb)
    for s0, s1, y0, y1, c in fs.get("weave", []):  # a panel of basket-weave brick: pairs of bricks turned each way
        bs = 0.22
        nx, ny = max(1, round((s1 - s0) / bs)), max(1, round((y1 - y0) / bs))
        cw, ch = (s1 - s0) / nx, (y1 - y0) / ny
        for i in range(nx):
            for j in range(ny):
                a, b = s0 + i * cw, y0 + j * ch
                if (i + j) % 2:   # a joint across the middle of the square: two bricks lying
                    F.flat(key, a + 0.01, a + cw - 0.01, b + ch / 2 - 0.006, b + ch / 2 + 0.006, 0.007, c)
                else:             # a joint up the middle: two bricks standing
                    F.flat(key, a + cw / 2 - 0.006, a + cw / 2 + 0.006, b + 0.01, b + ch - 0.01, 0.007, c)
        for i in range(nx + 1):
            F.flat(key, s0 + i * cw - 0.007, s0 + i * cw + 0.007, y0, y1, 0.0075, c)
        for j in range(ny + 1):
            F.flat(key, s0, s1, y0 + j * ch - 0.007, y0 + j * ch + 0.007, 0.0075, c)
    for s, y, w, h, c in fs.get("diamonds", []):  # lozenges of light brick
        face(key, [F.p(s, y - h / 2, 0.007), F.p(s + w / 2, y, 0.007), F.p(s, y + h / 2, 0.007), F.p(s - w / 2, y, 0.007)], F.out(), c)
        face(key, [F.p(s, y - h / 4, 0.009), F.p(s + w / 4, y, 0.009), F.p(s, y + h / 4, 0.009), F.p(s - w / 4, y, 0.009)], F.out(), shade(c, 0.86))
    for tx in fs.get("text", []):  # painted lettering on a sign board
        lettering(F, tx)
    # The far copy: the whole wall, the windows as dark patches.
    fk = ("far", wm)
    face(fk, [F.p(0, bottom), F.p(length, bottom)] + [F.p(s, y) for s, y in reversed(top)], F.out(), shade(wc, 0.85))
    for h in holes:
        if h.kind in "xp":
            continue
        face(("far", "render"), [F.p(h.s0, h.y0, 0.03), F.p(h.s1, h.y0, 0.03), F.p(h.s1, h.y1, 0.03), F.p(h.s0, h.y1, 0.03)],
             F.out(), "#2b3134" if h.kind not in "dDgG" else shade(fs.get("garage" if h.kind in "gG" else "door", "#4a3426"), 0.8))


def porch(Fa, La, Fb, spec, walkin=None):
    """A porch in a house's corner, open on both fronts behind a pillar, its door set aslant across the inner corner. Fa:
    the front that ends at the corner (its length La), Fb: the one that begins there. `open` [from, to]: the ways in, m
    from the corner on both; `in`: how deep their sides are; `top`: the height of its ceiling; `brick`: its bricks. `walkin`:
    a house you walk into: the door's leaf and the glass go into its own meshes, its blocks come from its own data."""
    N, B = ("near", "trim"), ("near", "brick")
    LEAF, GLASS = (("near", f"{walkin}_trim"), ("near", f"{walkin}_glass")) if walkin else (N, ("near", "glass"))
    o0, o1 = spec["open"]
    dp, top, br = spec["in"], spec["top"], spec["brick"]
    lo = -0.4
    A = lambda e, d, y: Fa.p(La - e, y, -d)  # noqa: E731  e m from the corner along the first front, d m behind it
    C = lambda e, d, y: Fb.p(e, y, -d)  # noqa: E731
    fl = 0.12  # the step's height over the floor's level outside
    for q, F, sg in ((A, Fa, 1), (C, Fb, -1)):  # the ways in: their far sides, and the pillar's
        grid(B, q(o1, 0, lo), q(o1, dp, lo), q(o1, dp, top), q(o1, 0, top), (F.t[0] * sg, F.t[1] * sg, 0), br)
        face(B, [q(o0, 0, lo), q(o0, o0, lo), q(o0, o0, top), q(o0, 0, top)], (-F.t[0] * sg, -F.t[1] * sg, 0), br)
    p, q = A(o1, dp, 0), C(o1, dp, 0)  # the slanting front's two ends
    t = Vector((q[0] - p[0], q[1] - p[1], 0))
    L = t.length
    t.normalize()
    o = Vector((t.y, -t.x, 0))
    corner = Fb.p(0, 0)
    if o.x * (corner[0] - p[0]) + o.y * (corner[1] - p[1]) < 0:
        o = -o
    S = Frame((p[0], p[1]), (t.x, t.y), (o.x, o.y), Fa.base)
    # the floor (a step of blue stone that comes a little before both fronts) and the ceiling
    out = 0.28
    plan = [A(o1 + 0.12, -out, 0), C(-out, -out, 0), C(o1 + 0.12, -out, 0), C(o1 + 0.12, 0, 0), q, p, A(o1 + 0.12, 0, 0)]
    solid(("near", "render"), [(x[0], x[1], Fa.base + y) for x in plan for y in (lo, fl)], "#7f8283")
    face(("near", "render"), [A(0, 0, top), C(o1, 0, top), C(o1, dp, top), A(o1, dp, top), A(o1, 0, top)], (0, 0, -1), "#d9d7d2")
    # the slanting front: a white frame round a glazed door, a narrow pane beside it
    fr, w = spec["frame"], 0.07
    S.box(N, 0, L, top - 0.1, top, -0.06, 0.0, fr)
    door_w = min(0.98, L - 0.2)
    a = (L - door_w) * 0.35
    for s0, s1 in ((0, a), (a + door_w, L)):
        S.box(N, s0, s1, fl, top, -0.06, 0.0, fr)
        if s1 - s0 > 0.16:
            S.flat(("near", "glass"), s0 + 0.05, s1 - 0.05, fl + 0.12, top - 0.14, 0.003, "#23292d")  # no hole behind this one
    S.box(LEAF, a, a + door_w, fl, top - 0.1, -0.08, -0.02, fr)
    S.flat(GLASS, a + w, a + door_w - w, fl + 0.2, top - 0.1 - w, -0.016, "#1a1f22")
    S.box(LEAF, a + door_w - 0.055, a + door_w - 0.03, fl + 0.85, fl + 1.25, -0.02, 0.035, "#a4a7a9")
    for a_, b_ in ((A, Fa), (C, Fb)):  # the far copy: a dark way in
        face(("far", "render"), [(v[0] + b_.o[0] * 0.03, v[1] + b_.o[1] * 0.03, v[2]) for v in (a_(o0, 0, 0), a_(o1, 0, 0), a_(o1, 0, top), a_(o0, 0, top))], b_.out(), "#1e2224")
    if walkin:
        return
    solids.append(([list(x[:2]) for x in (p, q, S.p(L, 0, -0.12), S.p(0, 0, -0.12))], top + 0.4))
    for q_ in (A, C):
        solids.append(([list(q_(e, d, 0)[:2]) for e, d in ((o1, 0), (o1, dp), (o1 + 0.12, dp), (o1 + 0.12, 0))], top + 0.4))


def lettering(F, tx):
    """Letters on a wall or board: Blender's own font (DejaVu Sans) turned into flat shapes, `h` m high, centred
    on s along the wall, bottom at y, d out from the wall; read the right way round from outside."""
    cu = bpy.data.curves.new("lettering", "FONT")
    cu.body = tx["t"]
    cu.size = tx["h"] / 0.72          # the font's capitals are about 0.72 of its size
    cu.space_character = tx.get("spacing", 1.05)
    cu.fill_mode = "FRONT"
    ob = bpy.data.objects.new("lettering", cu)
    bpy.context.scene.collection.objects.link(ob)
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    xs = [v.co.x for v in me.vertices]
    x0, x1 = min(xs), max(xs)
    # The viewer outside looks along -o; their right is (o.z, -o.x) in the plan. Mirror if that isn't +t.
    right = (F.o[1], -F.o[0])
    flip = right[0] * F.t[0] + right[1] * F.t[1] < 0
    w = x1 - x0
    for poly in me.polygons:
        pts = []
        for i in poly.vertices:
            v = me.vertices[i].co
            u = (v.x - x0) if not flip else (w - (v.x - x0))
            pts.append(F.p(tx["s"] - w / 2 + u, tx["y"] + v.y, tx.get("d", 0.07)))
        face(("near", "trim"), pts, F.out(), tx.get("c", "#222222"))
    ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)


def stepped_top(length, st):
    """A crow-stepped gable's outline [(s, y)]: from the foot at both edges, n steps up to a flat top."""
    n, gf, gt, wt = st["steps"], st["foot"], st["top"], st["flat"]
    sw, sh = (length - wt) / (2 * n), (gt - gf) / n
    pts = [(0.0, gf)]
    for k in range(n):
        s = sw * (k + 1)
        pts += [(s, gf + sh * k), (s + 0.001, gf + sh * (k + 1))]
    for k in range(n):
        s = length - sw * (n - k)
        pts += [(s - 0.001, gf + sh * (n - k)), (s, gf + sh * (n - k - 1))]
    pts.append((length, gf))
    return pts


def parapet(F, length, top, st, eaves, ridge):
    """The stepped gable stands above the roof as a wall `thick` thick: its back down to the roof, the risers'
    sides, and a brick cap on every step."""
    th = st.get("thick", 0.3)
    wm, wc = surface(st["wall"])
    key = ("near", wm)
    cap = st.get("cap", wc)

    def roof_y(s):
        return eaves + (ridge - eaves) * min(s, length - s) / (length / 2)

    runs = [(a, b) for a, b in zip(top, top[1:]) if abs(a[1] - b[1]) < 1e-6 and b[0] - a[0] > 0.01]
    for (sa, y), (sb, _) in runs:
        cuts = [sa, sb] if not (sa < length / 2 < sb) else [sa, length / 2, sb]
        for s0, s1 in zip(cuts, cuts[1:]):
            face(key, [F.p(s1, roof_y(s1) - 0.2, -th), F.p(s0, roof_y(s0) - 0.2, -th), F.p(s0, y, -th), F.p(s1, y, -th)], F.out(-1), shade(wc, 0.9))
        F.box(key, sa - 0.02, sb + 0.02, y, y + 0.07, -th - 0.03, 0.035, cap)
    for (sa, ya), (sb, yb) in zip(top, top[1:]):
        if sb - sa < 0.01 and abs(yb - ya) > 0.01:  # a riser: its side, facing along the wall
            lo, hi = min(ya, yb), max(ya, yb)
            sgn = 1 if yb < ya else -1
            face(key, [F.p(sa, lo, 0), F.p(sa, lo, -th), F.p(sa, hi, -th), F.p(sa, hi, 0)], (F.t[0] * sgn, F.t[1] * sgn, 0), shade(wc, 0.85))
    for s, sgn in ((0.0, -1), (length, 1)):  # the gable's ends above the side walls' eaves
        face(key, [F.p(s, eaves - 0.2, 0), F.p(s, eaves - 0.2, -th), F.p(s, top[0][1], -th), F.p(s, top[0][1], 0)],
             (F.t[0] * sgn, F.t[1] * sgn, 0), shade(wc, 0.85))


# ---------------------------------------------------------------- roofs
def roof(vol, floor, P, L, W, rng):
    """The roof over a volume: planes with their tiles, a slab edge, ridge tiles, gutters and downpipes."""
    shape = vol["roof"]
    e, r = vol["eaves"], vol.get("ridge", vol["eaves"])
    rc = vol.get("roofc", "#4e5054")
    oe, ov = vol.get("overhang", 0.3), vol.get("verge", 0.18)
    ov0, ov1 = vol.get("verge0", ov), vol.get("verge1", ov)  # at the p0 end and the p1 end (a parapet gable: behind it)
    th = 0.16
    fascia = vol.get("fascia", "#f0eee8")
    gut = vol.get("gutter", "#8e9396")
    RK, NT = ("near", "roof"), ("near", "trim")
    planes = []  # (points (s, t, y) of the top, edges that get a fascia)
    if shape == "gable":
        k = (r - e) / (W / 2)
        ye = e - k * oe
        planes = [([(-ov0, -oe, ye), (L + ov1, -oe, ye), (L + ov1, W / 2, r), (-ov0, W / 2, r)], (0, 1, 3)),
                  ([(L + ov1, W + oe, ye), (-ov0, W + oe, ye), (-ov0, W / 2, r), (L + ov1, W / 2, r)], (0, 1, 3))]
        ridge = [((-ov0, W / 2, r), (L + ov1, W / 2, r))]
        eaves = [((-ov0, -oe, ye), (L + ov1, -oe, ye), 0), ((-ov0, W + oe, ye), (L + ov1, W + oe, ye), 2)]
    elif shape == "hip":
        k = (r - e) / (W / 2)
        ye = e - k * oe
        h = min(L, W) / 2
        a, b = h, max(h, L - h)
        planes = [([(-oe, -oe, ye), (L + oe, -oe, ye), (b, W / 2, r), (a, W / 2, r)], (0,)),
                  ([(L + oe, W + oe, ye), (-oe, W + oe, ye), (a, W / 2, r), (b, W / 2, r)], (0,)),
                  ([(-oe, W + oe, ye), (-oe, -oe, ye), (a, W / 2, r)], (0,)),
                  ([(L + oe, -oe, ye), (L + oe, W + oe, ye), (b, W / 2, r)], (0,))]
        ridge = [((a, W / 2, r), (b, W / 2, r)), ((-oe, -oe, ye), (a, W / 2, r)), ((-oe, W + oe, ye), (a, W / 2, r)),
                 ((L + oe, -oe, ye), (b, W / 2, r)), ((L + oe, W + oe, ye), (b, W / 2, r))]
        eaves = [((-oe, -oe, ye), (L + oe, -oe, ye), 0), ((-oe, W + oe, ye), (L + oe, W + oe, ye), 2),
                 ((-oe, -oe, ye), (-oe, W + oe, ye), 3), ((L + oe, -oe, ye), (L + oe, W + oe, ye), 1)]
    elif shape == "shed":
        k = (r - e) / W
        ye, yr = e - k * oe, r + k * 0.15
        planes = [([(-ov0, -oe, ye), (L + ov1, -oe, ye), (L + ov1, W + 0.15, yr), (-ov0, W + 0.15, yr)], (0, 1, 2, 3))]
        ridge = []
        eaves = [((-ov0, -oe, ye), (L + ov1, -oe, ye), 0)]
    else:  # flat: a bitumen roof inside a parapet with an aluminium coping
        cop = vol.get("coping", "#b9bcbe")
        face(("near", "render"), [P(0, 0, e + 0.12), P(L, 0, e + 0.12), P(L, W, e + 0.12), P(0, W, e + 0.12)], (0, 0, 1), "#4a4b4d")
        face(("far", "render"), [P(0, 0, e + 0.12), P(L, 0, e + 0.12), P(L, W, e + 0.12), P(0, W, e + 0.12)], (0, 0, 1), "#4a4b4d")
        for edge, (s0, t0, s1, t1, ds, dt) in enumerate(((0, 0, L, 0, 0, 1), (L, 0, L, W, -1, 0), (L, W, 0, W, 0, -1), (0, W, 0, 0, 1, 0))):
            # inward (ds, dt): the coping laps 3 cm outside the wall and 25 cm in, on top of the parapet
            solid(NT, [P(s + ds * k, t + dt * k, y) for s, t in ((s0, t0), (s1, t1)) for k in (-0.03, 0.25) for y in (e + 0.27, e + 0.33)], cop)
            if edge in vol.get("railing", []):  # a glass railing round a roof terrace: posts, panes, a rail
                n = max(1, round(math.hypot(s1 - s0, t1 - t0) / 1.5))
                for i in range(n + 1):
                    f = i / n
                    s, t = s0 + (s1 - s0) * f + ds * 0.12, t0 + (t1 - t0) * f + dt * 0.12
                    solid(NT, [P(s + a, t + c, y) for a in (-0.03, 0.03) for c in (-0.03, 0.03) for y in (e + 0.33, e + 1.35)], "#2c2e30")
                a, b = P(s0 + ds * 0.12, t0 + dt * 0.12, e + 0.4), P(s1 + ds * 0.12, t1 + dt * 0.12, e + 0.4)
                pane = [a, b, (b[0], b[1], b[2] + 0.9), (a[0], a[1], a[2] + 0.9)]
                face(("near", "glass"), pane, None, "#9fb0b5")          # both sides: seen from the street and the terrace
                face(("near", "glass"), [(q[0], q[1], q[2] + 0.002) for q in pane[::-1]], None, "#9fb0b5")
                solid(NT, [P(s + ds * k, t + dt * k, e + y) for s, t in ((s0, t0), (s1, t1)) for k in (0.09, 0.15) for y in (1.33, 1.38)], "#2c2e30")
        return
    paint = rc
    if vol.get("weather"):
        # Weathered tiles, darker in patches, the more of them towards one end of the ridge ([colour, share at the p0 end,
        # share at the p1 end, cell size]); with a fifth number the change from one share to the other is not gradual but at
        # that fraction of the ridge from the p0 end (over a short blend): one stretch of weathered tiles, as on the photos of
        # 5 Nov 2026, and clean tiles beyond it. A colour for each cell first; `weathered` makes patches of them.
        wc_, f0, f1, wcell = vol["weather"][:4]
        edge = vol["weather"][4] if len(vol["weather"]) > 4 else None
        wr = random.Random(f"weather{vol['p'][0]}")

        def share(u):
            if edge is None:
                return f0 + (f1 - f0) * u
            return f0 + (f1 - f0) * min(1.0, max(0.0, (u - edge) / 0.08 + 0.5))

        def paint(u, v):
            if wr.random() < share(u):
                t = wr.uniform(0.45, 1.0)  # each patch a little different
                return "#%02x%02x%02x" % tuple(round(int(rc[i:i + 2], 16) * (1 - t) + int(wc_[i:i + 2], 16) * t) for i in (1, 3, 5))
            return shade(rc, wr.uniform(0.93, 1.06))
    for pts, fascia_edges in planes:
        top = [P(*q) for q in pts]
        out = (0, 0, 1)
        since = len(BM[RK].faces)
        if len(top) == 4 and vol.get("weather"):
            # u along the ridge from the p0 end: the planes run p0 -> p1 (first) or p1 -> p0 (second)
            back = pts[0][0] > pts[1][0]
            grid(RK, top[0], top[1], top[2], top[3], out, (lambda u, v, back=back: paint(1 - u if back else u, v)), wcell)
        elif len(top) == 4:
            grid(RK, top[0], top[1], top[2], top[3], out, rc, 2.0)
        else:
            grid_tri(RK, top[0], top[1], top[2], out, (lambda u, v: paint(0.5, v)) if vol.get("weather") else rc, wcell if vol.get("weather") else 2.0)
        if vol.get("weather"):  # u from the p0 end again; a hip's end is halfway between the two
            weathered(RK, since, top[0], top[1], rc, wc_, lambda u, back=pts[0][0] > pts[1][0], n=len(top): share(0.5 if n == 3 else 1 - u if back else u),
                      vol["p"][0][0] * 0.37 + vol["p"][0][1] * 0.11)
        face(("far", "roof"), top, out, shade(rc, 0.9))
        # The slab: underside and edges in the fascia colour, the edges facing out from the plane's middle.
        bot = [(q[0], q[1], q[2] - th) for q in top]
        face(NT, bot, (0, 0, -1), shade(fascia, 0.8))
        cx, cz = sum(q[0] for q in top) / len(top), sum(q[1] for q in top) / len(top)
        for i in fascia_edges:
            a, b = i, (i + 1) % len(top)
            mx, mz = (top[a][0] + top[b][0]) / 2, (top[a][1] + top[b][1]) / 2
            face(NT, [bot[a], bot[b], top[b], top[a]], (mx - cx, mz - cz, 0), fascia)
    for (a, b) in ridge:
        A, B = Vector(P(*a)), Vector(P(*b))
        d = (B - A)
        plan = Vector((d.x, d.y, 0))
        if plan.length < 0.05:
            continue
        side = Vector((plan.y, -plan.x, 0)).normalized() * 0.11
        up = Vector((0, 0, 0.09))
        solid(NT, [tuple(A + side), tuple(B + side), tuple(A - side), tuple(B - side), tuple(A + up), tuple(B + up),
                   tuple(A - up * 0.6), tuple(B - up * 0.6)], shade(rc, 0.8))
    for (a, b, edge) in eaves:
        if edge in vol.get("no_gutter", []):
            continue
        A, B = Vector(P(*a)), Vector(P(*b))
        d = (B - A).normalized()
        o = Vector((d.y, -d.x, 0))
        mid = (A + B) / 2
        cen = Vector(P(L / 2, W / 2, e))
        if o.dot(mid - cen) < 0:
            o = -o
        g0 = A + o * 0.07 - Vector((0, 0, 0.12))
        g1 = B + o * 0.07 - Vector((0, 0, 0.12))
        solid(NT, [tuple(g0 + o * 0.07), tuple(g1 + o * 0.07), tuple(g0 - o * 0.06), tuple(g1 - o * 0.06),
                   tuple(g0 + o * 0.07 + Vector((0, 0, 0.12))), tuple(g1 + o * 0.07 + Vector((0, 0, 0.12))),
                   tuple(g0 - o * 0.06 + Vector((0, 0, 0.1))), tuple(g1 - o * 0.06 + Vector((0, 0, 0.1)))], gut)
        if vol.get("downpipes", True):
            pipes = vol.get("downpipes", True)
            if isinstance(pipes, dict):  # per side of the roof
                pipes = pipes.get(str(edge), [])
            ts = (0.35, (B - A).length - 0.35) if pipes is True else [(B - A).length * f for f in pipes]
            for t in ts:
                q = A + d * t
                wall_pt = q - o * (oe - 0.1)
                ground = terrain(wall_pt.x, wall_pt.y) - 0.05
                top_p = wall_pt.copy()
                top_p.z = q.z - 0.15
                bot_p = wall_pt.copy()
                bot_p.z = ground
                tube(NT, tuple(top_p), tuple(bot_p), 0.045, gut)
                tube(NT, tuple(q - Vector((0, 0, 0.12))), tuple(top_p + Vector((0, 0, 0.02))), 0.04, gut)
    for c in vol.get("chimneys", []):
        a = c[0] * L
        t = c[1] if len(c) > 1 else W / 2
        cw, cd, ch = (c[2], c[3], c[4]) if len(c) > 4 else (0.55, 0.45, 0.9)
        cc = vol.get("chimney", "#9b4f3a")
        base = e
        topy = r + ch if shape != "shed" else max(e, r) + ch
        solid(("near", "brick"), [P(a + sa, t + ta, y) for sa in (-cw / 2, cw / 2) for ta in (-cd / 2, cd / 2) for y in (base, topy)], cc)
        solid(("far", "brick"), [P(a + sa, t + ta, y) for sa in (-cw / 2, cw / 2) for ta in (-cd / 2, cd / 2) for y in (base, topy)], cc)
        solid(("near", "render"), [P(a + sa, t + ta, y) for sa in (-cw / 2 - 0.05, cw / 2 + 0.05) for ta in (-cd / 2 - 0.05, cd / 2 + 0.05)
                                   for y in (topy, topy + 0.08)], "#8a8884")
    for rw in vol.get("roofwin", []):
        # A roof window: side 0 (the p0-p1 slope) or 1, at a (along, m) and t (up the slope, 0..1), w by h m.
        side, a, t, w, hgt = rw
        k = (r - e) / (W / 2)
        def onroof(s, f, lift):
            if side == 0:
                tt = -oe + (W / 2 + oe) * f
            else:
                tt = W + oe - (W / 2 + oe) * f
            y = e + k * (min(tt, W - tt))
            return P(s, tt, y + lift)
        f0 = t
        f1 = t + hgt / math.hypot(W / 2 + oe, (r - e) + k * oe)
        pts = [onroof(a - w / 2, f0, 0.02), onroof(a + w / 2, f0, 0.02), onroof(a + w / 2, f1, 0.02), onroof(a - w / 2, f1, 0.02)]
        hi = [(p[0], p[1], p[2] + 0.08) for p in pts]
        solid(NT, pts + hi, "#3a3d40")
        inner = [onroof(a - w / 2 + 0.07, f0 + 0.02, 0.105), onroof(a + w / 2 - 0.07, f0 + 0.02, 0.105),
                 onroof(a + w / 2 - 0.07, f1 - 0.02, 0.105), onroof(a - w / 2 + 0.07, f1 - 0.02, 0.105)]
        face(("near", "glass"), inner, (0, 0, 1), "#30383d")


# ---------------------------------------------------------------- houses
def ring_distance(pt, ring):
    """Metres from a point to an outline, 0 inside it."""
    x, z = pt
    inside, best = False, 1e9
    for i in range(len(ring)):
        (ax, az), (bx, bz) = ring[i], ring[(i + 1) % len(ring)]
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            inside = not inside
        dx, dz = bx - ax, bz - az
        f = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz or 1)))
        best = min(best, math.hypot(ax + dx * f - x, az + dz * f - z))
    return 0.0 if inside else best


def in_plan(x, z, ring):
    """Whether (x, z) lies in a volume's outline."""
    inside = False
    for i in range(4):
        (ax, az), (bx, bz) = ring[i], ring[(i + 1) % 4]
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            inside = not inside
    return inside


def roof_over(vol, floor, x, z):
    """The height of a volume's roof over (x, z), above the plot's ground; its flat roof's edge included."""
    q, e = vol["p"], vol["eaves"]
    r = vol.get("ridge", e)
    if vol["roof"] == "flat":
        return floor + e + 0.3
    u = v = 0.5  # where (x, z) lies between the four corners (Newton: the plan need not be square)
    for _ in range(12):
        f = [(1 - u) * (1 - v) * q[0][k] + u * (1 - v) * q[1][k] + u * v * q[2][k] + (1 - u) * v * q[3][k] - (x, z)[k] for k in (0, 1)]
        a = [(1 - v) * (q[1][k] - q[0][k]) + v * (q[2][k] - q[3][k]) for k in (0, 1)]
        b = [(1 - u) * (q[3][k] - q[0][k]) + u * (q[2][k] - q[1][k]) for k in (0, 1)]
        d = a[0] * b[1] - a[1] * b[0]
        u, v = u - (f[0] * b[1] - f[1] * b[0]) / d, v - (a[0] * f[1] - a[1] * f[0]) / d
    long = (math.dist(q[0], q[1]) + math.dist(q[3], q[2])) / 2
    wide = (math.dist(q[0], q[3]) + math.dist(q[1], q[2])) / 2
    if vol["roof"] == "shed":
        return floor + e + (r - e) * v
    d = min(v, 1 - v) * wide
    if vol["roof"] == "hip":
        d = min(d, min(u, 1 - u) * long)
    return floor + min(r, e + (r - e) * d / (wide / 2))


def bare_stretches(vol, F, length, ytop):
    """
    What of a wall left out (`skip`: another volume stands against it) nobody covers: [s0, s1, y] with y the height
    the neighbour reaches there. The survey says which walls are shared, by eye; a lower or shorter neighbour leaves
    the rest of that wall open, and a wall is drawn from its front only, so you looked right through the house (Yoshi
    saw one, 24 Dec 2026).
    """
    n = max(8, round(length / 0.1))
    ground = min(terrain(*F.p(s, 0)[:2]) for s in (0, length / 2, length)) - 0.4 - F.base
    out = []
    for k in range(n):
        s = (k + 0.5) * length / n
        covered = ground
        for d in (0.05, 0.15, 0.3):
            x, z, _ = F.p(s, 0, d)
            covered = max([covered] + [roof_over(v, fl, x, z) - F.base for v, fl in VOLUMES if v is not vol and in_plan(x, z, v["p"])])
        if ytop(s) - covered < 0.12:
            continue
        s0, s1 = k * length / n, (k + 1) * length / n
        if out and abs(out[-1][1] - s0) < 1e-6 and abs(out[-1][2] - covered) < 0.6:
            out[-1][1], out[-1][2] = s1, min(out[-1][2], covered)
        else:
            out.append([s0, s1, covered])
    return out


# Every volume with its floor, to see who stands against whom.
VOLUMES = [(v, terrain(*b["floor_at"]) + b.get("floor_lift", 0.05)) for b in SPEC["houses"] for v in b["vols"]]

solids = []      # [ring, height above the ground] for walking into (new things only)
replaces = []
for b in SPEC["houses"]:
    rng = random.Random(b["id"])
    HOUSE_TONE = house_tone(b["id"])
    for gi in b.get("grb", []):
        # houses.json names the GRB buildings by their place in data/neighbours.json, which moves when that file is
        # made again: a building far from the house's front is a stale index (it would hide another house).
        d = ring_distance(b["floor_at"], NB["buildings"][gi]["p"])
        if d > 12:
            raise SystemExit(f"{b['id']}: GRB building {gi} lies {d:.0f} m from its floor_at; data/neighbours.json changed, "
                             "so the indices in tools/town/houses.json need updating")
        replaces.append(NB["buildings"][gi]["p"])
    fx, fz = b["floor_at"]
    floor = terrain(fx, fz) + b.get("floor_lift", 0.05)
    for vol in b["vols"]:
        p = vol["p"]
        if vol.get("solid"):  # a volume outside the open data's outlines (an annex): a block of its own
            solids.append(([list(q) for q in p], vol.get("ridge", vol["eaves"])))
        lowest = min(terrain(x, z) for x, z in p) - 0.4 - floor
        # The volume's plan may be any four-sided shape (the GRB's are seldom square): s along p0-p1, t across
        # towards p3, bilinear between the corners (and straight on beyond them, for the overhangs).
        L = (math.dist(p[0], p[1]) + math.dist(p[3], p[2])) / 2
        W = (math.dist(p[0], p[3]) + math.dist(p[1], p[2])) / 2

        def P(s, t, y, p=p, L=L, W=W, floor=floor):
            fu, fv = s / L, t / W
            w = ((1 - fu) * (1 - fv), fu * (1 - fv), fu * fv, (1 - fu) * fv)
            return (sum(w[i] * p[i][0] for i in range(4)), sum(w[i] * p[i][1] for i in range(4)), floor + y)

        shape = vol["roof"]
        e, r = vol["eaves"], vol.get("ridge", vol["eaves"])
        cen = (sum(x for x, _ in p) / 4, sum(z for _, z in p) / 4)
        fronts = {}
        for i in range(4):
            shared = i in vol.get("skip", [])  # another volume stands against it
            a, bb = p[i], p[(i + 1) % 4]
            t = Vector((bb[0] - a[0], bb[1] - a[1], 0))
            length = t.length
            t.normalize()
            o = Vector((t.y, -t.x, 0))
            mid = ((a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2)
            if o.x * (mid[0] - cen[0]) + o.y * (mid[1] - cen[1]) < 0:
                o = -o
            F = Frame(a, (t.x, t.y), (o.x, o.y), floor)
            par = 0.3 if shape == "flat" else 0.0
            if shape == "gable" and i in (1, 3):
                top = [(0, e), (length / 2, r), (length, e)]
            elif shape == "shed" and i == 1:
                top = [(0, e), (length, r)]
            elif shape == "shed" and i == 3:
                top = [(0, r), (length, e)]
            elif shape == "shed" and i == 2:
                top = [(0, r), (length, r)]
            else:
                top = [(0, e + par), (length, e + par)]
            fs = dict(b.get("style", {}))
            fs.update(vol.get("style", {}))
            fs.update(vol.get("faces", {}).get(str(i), {}))
            if b.get("walkin"):
                fs["walkin"] = "shut" if b["walkin"] is True else b["walkin"]
            if shape == "gable" and i in (1, 3) and "gablewall" in vol and "wall" not in vol.get("faces", {}).get(str(i), {}):
                fs["wall"] = vol["gablewall"]
            st = vol.get("stepped")
            if st and st["face"] == i:
                top = stepped_top(length, st)
            if shared:  # only what stands out over or beside the neighbour, a plain wall
                line = lambda s, top=top: next((ya + (yb - ya) * (s - sa) / max(sb - sa, 1e-9) for (sa, ya), (sb, yb) in zip(top, top[1:]) if s <= sb + 1e-6), top[-1][1])  # noqa: E731
                spec = {"wall": fs.get("wall", vol.get("wall", b.get("wall", "brick:#a85a42"))), "plinth": vol.get("plinth", b.get("plinth"))}
                for s0, s1, y in bare_stretches(vol, F, length, line):
                    piece = Frame(F.p(s0, 0)[:2], F.t, F.o, F.base)
                    edge = [(0.0, line(s0)), *[(s - s0, q) for s, q in top if s0 + 1e-3 < s < s1 - 1e-3], (s1 - s0, line(s1))]
                    facade(piece, s1 - s0, edge, [], spec, {}, y - 0.15, rng)
                    print(f"closed: {b['id']}, volume {b['vols'].index(vol)}, wall {i}: {s0:.1f} to {s1:.1f} m along, from {y:.1f} m up")
                continue
            holes = layout(fs, length) if str(i) in vol.get("faces", {}) else []
            # A solid strip immediately behind the visible wall, inset around open carport bays (a house whose `walkin` is a
            # name has blocks of its own: its walls round their openings).
            if not vol.get("solid") and not isinstance(b.get("walkin"), str):
                def wall_strip(s0, s1, d0, d1):
                    if s1 > s0:
                        solids.append(([list(F.p(s, 0, d)[:2]) for s, d in ((s0, d0), (s1, d0), (s1, d1), (s0, d1))], e))
                cursor = 0
                for bay in sorted((h for h in holes if h.kind in "cp" and h.y0 < 0.5), key=lambda h: h.s0):
                    if bay.kind == "p":  # a corner porch: its own walls stand behind it (porch)
                        wall_strip(cursor, bay.s0, -0.12, 0)
                        cursor = bay.s1
                        continue
                    back = -fs.get("bay_depth", 2.5)
                    wall_strip(cursor, bay.s0, -0.12, 0)
                    wall_strip(bay.s0 - 0.12, bay.s0, back, 0)
                    wall_strip(bay.s1, bay.s1 + 0.12, back, 0)
                    wall_strip(bay.s0, bay.s1, back - 0.12, back)
                    cursor = bay.s1
                wall_strip(cursor, length, -0.12, 0)
            spec = {"wall": vol.get("wall", b.get("wall", "brick:#a85a42")), "plinth": vol.get("plinth", b.get("plinth"))}
            facade(F, length, top, holes, spec, fs, lowest, rng)
            fronts[i] = (F, length)
            if st and st["face"] == i:
                parapet(F, length, top, {"wall": fs.get("wall", spec["wall"]), **st}, e, r)
        if vol.get("porch"):  # in the corner where front `at` begins and the one before it ends
            k = vol["porch"]["at"]
            porch(*fronts[k - 1], fronts[k][0], vol["porch"], b.get("walkin"))
        roof({**b.get("roofstyle", {}), **vol}, floor, P, L, W, rng)

# ---------------------------------------------------------------- fittings on the square and the street
FITTINGS = []
TREES = []  # the game's own trees on the square (root extras `trees`; y is the ground's, the game's to fill in)
for fit in SPEC.get("fittings", []):
    if fit["k"] == "bollards":  # a row of n bollards from p to q
        (ax, az), (bx, bz), n = fit["p"], fit["q"], fit["n"]
        FITTINGS += [{**fit, "k": "bollard", "p": [ax + (bx - ax) * i / (n - 1), az + (bz - az) * i / (n - 1)]} for i in range(n)]
    else:
        FITTINGS.append(fit)


def bush(bx, bz, y0, r, colour, tall=1.0, key=("near", "trim")):
    """A shrub or a clump of leaves: a rounded, slightly lumpy ball of points round (bx, bz) from y0 up, `tall` times
    as high as wide (the same spot always gives the same lumps)."""
    jr = random.Random(f"bush{bx:.2f},{bz:.2f}")
    pts = []
    for i, th in enumerate((0.6, 1.25, 1.9, 2.55)):
        for kk in range(6):
            a = 2 * math.pi * (kk + 0.5 * i) / 6
            rr = r * jr.uniform(0.85, 1.08)
            pts.append((bx + rr * math.sin(th) * math.cos(a), bz + rr * math.sin(th) * math.sin(a), y0 + tall * r * (1 - math.cos(th)) * 0.95))
    pts.append((bx, bz, y0 + tall * 2 * r * 0.97))
    pts.append((bx, bz, y0))
    solid(key, pts, colour)


def shrub(bx, bz, y0, r, colours, tall=0.85, density=1.0):
    """A small shrub of leaves (Yoshi's photos of 5 November: the square's planters with small evergreen shrubs; a
    smooth ball of a few big facets read as a rock): a dark core for the shade inside, and over it some hundred small
    leaves, each folded along its midrib and turned out from the middle, a little up, in a few colours, the lower ones
    darker. `tall`: the height over the width; `density`: fewer or more leaves (a dried, thinner shrub). The same
    spot always gives the same shrub."""
    jr = random.Random(f"shrub{bx:.2f},{bz:.2f}")
    cy = y0 + r * tall
    bush(bx, bz, y0, r * 0.74, shade(colours[0], 0.45), tall=tall, key=("near", "foliage"))
    n = max(45, min(260, round(density * 190 * (r / 0.35) ** 2)))
    size = 0.08 * max(1.0, r / 0.35) ** 0.5
    for _ in range(n):
        u = jr.uniform(-0.35, 1.0)
        a = jr.uniform(0, 2 * math.pi)
        s = math.sqrt(1 - u * u)
        rr = r * jr.uniform(0.84, 1.06)
        c = Vector((bx + s * math.cos(a) * rr, bz + s * math.sin(a) * rr, cy + u * rr * tall))
        if c.z < y0 + 0.03:
            continue
        nrm = Vector((s * math.cos(a), s * math.sin(a), u / tall + 0.35)).normalized()  # out, and a little up
        side0 = nrm.cross(Vector((jr.uniform(-1, 1), jr.uniform(-1, 1), jr.uniform(-1, 1)))).normalized()
        along = side0.cross(nrm).normalized()
        L = size * jr.uniform(0.8, 1.25)
        W = L * 0.48
        b0, tip = c - along * (L / 2), c + along * (L / 2)
        lft, rgt = c + side0 * (W / 2) - nrm * (W * 0.3), c - side0 * (W / 2) - nrm * (W * 0.3)
        k = (0.62 + 0.42 * (u + 0.35) / 1.35) * jr.uniform(0.9, 1.1)
        paint = shade(jr.choice(colours), k)
        out = (nrm.x, nrm.y, nrm.z)
        face(("near", "foliage"), [tuple(b0), tuple(lft), tuple(tip)], out, paint)
        face(("near", "foliage"), [tuple(b0), tuple(tip), tuple(rgt)], out, paint)


# Evergreen shrubs in the planters (small-leaved, as box or shrubby honeysuckle), muted greens; the bed's grey-green
# shrubs; its dried hydrangeas in rust-browns.
EVERGREEN = ["#3d5a2c", "#47652f", "#527037", "#3a532b"]
GREYGREEN = ["#66735c", "#707e63", "#5d6b55"]
DRIED = ["#7a4e33", "#8a5c3c", "#6e4530", "#94683f"]


def grass_tuft(bx, bz, y0, r, h, colour):
    """An ornamental grass in autumn: a fountain of thin blades from a small dark crown, the inner ones upright and
    the outer ones arching out (as tools/school.py draws the grasses in the bed along the nave). A smooth tall ball in
    the grass's colour read as an egg."""
    jr = random.Random(f"tuft{bx:.2f},{bz:.2f}")
    bush(bx, bz, y0 - 0.03, r * 0.25, "#6f5c3c", tall=0.7)
    shades = [colour, shade(colour, 0.9), shade(colour, 1.06), shade(colour, 0.82)]
    n = 16
    for kk in range(n):
        a = 2 * math.pi * (kk + jr.uniform(-0.4, 0.4)) / n
        reach = jr.uniform(0.45, 1.0)
        b = (bx + 0.08 * r * math.cos(a), bz + 0.08 * r * math.sin(a))
        tip = (bx + reach * r * math.cos(a), bz + reach * r * math.sin(a), y0 + h * jr.uniform(0.75, 1.1) * (1.15 - 0.3 * reach))
        sx, sz = -math.sin(a) * 0.035, math.cos(a) * 0.035
        solid(("near", "trim"), [(b[0] + sx, b[1] + sz, y0), (b[0] - sx, b[1] - sz, y0), (b[0], b[1], y0 + h * 0.5), tip],
              shades[kk % 4])


def post_block(x, z, h, r=0.08):
    solids.append(([[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]], h))


def open_gate(fit):
    """A gate standing open (`open`: 1 or -1, the side of the line p-q the leaves swing to): two leaves from the posts,
    swung back against the sides, drawn as fences of their own without a block for walking into, so the way is free
    (Yoshi: the path behind the church portal shouldn't be obstructed)."""
    (x, z), (x2, z2) = fit["p"], fit["q"]
    ln = math.hypot(x2 - x, z2 - z)
    ux, uz = (x2 - x) / ln, (z2 - z) / ln
    sx, sz = -uz * fit["open"], ux * fit["open"]
    a, half = math.radians(100), ln / 2
    leaves = []
    for (hx, hz), (dx, dz) in (((x, z), (ux, uz)), ((x2, z2), (-ux, -uz))):
        end = [hx + (dx * math.cos(a) + sx * math.sin(a)) * half, hz + (dz * math.cos(a) + sz * math.sin(a)) * half]
        leaves.append({**{k: v for k, v in fit.items() if k != "open"}, "p": [hx, hz], "q": end, "panel": half, "walk": False})
    return leaves


FITTINGS = [leaf for fit in FITTINGS for leaf in (open_gate(fit) if fit["k"] == "fence" and fit.get("open") else [fit])]

NT, NR = ("near", "trim"), ("near", "render")


def woodstack(fit, B, rng, front):
    """Firewood stacked against a wall, `w` along it and `h` high: the logs' ends look out into the yard, rounds with their
    bark and split halves and quarters, no two the same; two posts, a rusty sheet of corrugated iron over it, two bricks on that."""
    w, h, deep = fit.get("w", 2.0), fit.get("h", 1.05), 0.36
    solid(NT, [B(a, c, y) for a in (-w / 2 + 0.04, w / 2 - 0.04) for c in (0.03, deep - 0.09) for y in (0.0, h - 0.05)], "#231a14")
    for s in (-1, 1):
        solid(NT, [B(s * (w / 2 + 0.045) + da, deep - 0.06 + dc, y) for da in (-0.03, 0.03) for dc in (-0.03, 0.03) for y in (-0.05, h + 0.12)], "#5d4a38")
    y, row = 0.0, 0
    while y < h - 0.08:
        r = rng.uniform(0.076, 0.098)
        a = -w / 2 + r * (1.0 if row % 2 else 1.9)
        while a < w / 2 - r * 0.7:
            rr, c1 = r * rng.uniform(0.88, 1.08), deep + rng.uniform(-0.035, 0.015)
            turn, sort = rng.uniform(0, 2 * math.pi), rng.random()
            if sort < 0.45:
                ring = [(math.cos(turn + 2 * math.pi * i / 6) * rr * rng.uniform(0.94, 1.04), math.sin(turn + 2 * math.pi * i / 6) * rr) for i in range(6)]
            elif sort < 0.75:     # split in two
                turn = rng.choice((0.0, math.pi)) + rng.uniform(-0.25, 0.25)
                ring = [(math.cos(turn + math.pi * i / 4) * rr * 1.08, math.sin(turn + math.pi * i / 4) * rr * 1.08 - math.sin(turn + math.pi / 2) * rr * 0.4) for i in range(5)]
            else:                 # and in four
                ring = [(math.cos(turn + t) * rr * k, math.sin(turn + t) * rr * k) for t, k in ((0.0, 1.0), (1.4, 1.05), (2.8, 1.0), (4.4, 0.85))]
            ring = [(a + p, y + r + q) for p, q in ring]
            wood, bark = rng.choice(("#a6967f", "#988771", "#b1a28b", "#8b7c68", "#978571")), rng.choice(("#5a493a", "#67553f", "#4b3f35"))
            inner = [(a + (p - a) * 0.86, y + r + (q - y - r) * 0.86) for p, q in ring] if sort < 0.45 else ring
            face(NT, [B(p, c1, q) for p, q in inner], front, wood)
            for (p0, q0), (p1, q1), (i0, j0), (i1, j1) in zip(ring, ring[1:] + ring[:1], inner, inner[1:] + inner[:1]):
                if sort < 0.45:
                    face(NT, [B(i0, c1, j0), B(i1, c1, j1), B(p1, c1, q1), B(p0, c1, q0)], front, bark)  # in one plane with the wood: a slant would round the end's shading
                if (q0 + q1) / 2 < y + r * 0.7 and row:
                    continue        # its underside, on the logs below
                up = (B((p0 + p1) / 2, 0, (q0 + q1) / 2)[i] - B(a, 0, y + r)[i] for i in range(3))
                face(NT, [B(p0, c1, q0), B(p1, c1, q1), B(p1, c1 - 0.12, q1), B(p0, c1 - 0.12, q0)], tuple(up), bark if sort < 0.45 or rng.random() < 0.4 else shade(wood, 0.82))
            a += 2 * r * rng.uniform(0.93, 1.03)
        for s in (-1, 1):         # at the stack's two ends a log's whole length
            solid(NT, [B(s * (w / 2 - 0.02) + math.cos(t) * r * 0.9, c, y + r + math.sin(t) * r * 0.9) for t in (0.3, 1.35, 2.4, 3.44, 4.5, 5.55) for c in (0.03, deep - 0.05)], rng.choice(("#5a493a", "#67553f", "#4b3f35")))
        y += r * 1.72
        row += 1
    n = round((w + 0.3) / 0.05)
    for i in range(n):            # the sheet, a wave every 10 cm, falling away from the wall
        a0, a1 = -w / 2 - 0.15 + (w + 0.3) * i / n, -w / 2 - 0.15 + (w + 0.3) * (i + 1) / n
        lift0, lift1 = (0.012 if i % 2 else -0.012), (-0.012 if i % 2 else 0.012)
        rust = rng.choice(("#7a6555", "#84705f", "#8a7c70", "#6f5a4b"))
        for up, dy in ((1, 0.004), (-1, 0.0)):
            face(NT, [B(a0, 0.01, h + 0.19 + lift0 + dy), B(a1, 0.01, h + 0.19 + lift1 + dy), B(a1, deep + 0.14, h + 0.1 + lift1 + dy), B(a0, deep + 0.14, h + 0.1 + lift0 + dy)], (0, 0, up), rust)
    for a in (-w * 0.27, w * 0.31):
        solid(NT, [B(a + da, 0.2 + dc, h + 0.145 + y) for da in (-0.1, 0.1) for dc in (-0.05, 0.05) for y in (0.0, 0.06)], "#8a5a48")


def crates(fit, B, rng, front):
    """Old wooden bottle crates in piles against a wall (`piles`: how many on each), empties in the ones on top. Blank wood."""
    long, deep, high = 0.46, 0.33, 0.27
    piles = fit["piles"]
    for i, n in enumerate(piles):
        for j in range(n):
            am, turn, y0 = (i - (len(piles) - 1) / 2) * (long + 0.08) + rng.uniform(-0.02, 0.02), rng.uniform(-0.07, 0.07), j * (high + 0.004)
            wood = rng.choice(("#7b6c58", "#84745f", "#6e604f", "#8b7c68"))

            def C(a, c, y, am=am, turn=turn, y0=y0):
                return B(am + a * math.cos(turn) - c * math.sin(turn), deep / 2 + 0.05 + a * math.sin(turn) + c * math.cos(turn), y0 + y)
            top = j == n - 1
            solid(NT, [C(a, c, y) for a in (-long / 2 + 0.014, long / 2 - 0.014) for c in (-deep / 2 + 0.014, deep / 2 - 0.014) for y in (0.0, 0.165 if top else high)], "#2c2119")
            for y1, y2 in ((0.0, 0.075), (0.098, 0.172), (0.195, high)):
                c = shade(wood, rng.uniform(0.9, 1.08))
                for s in (-1, 1):
                    solid(NT, [C(a, s * deep / 2 + dc, y) for a in (-long / 2, long / 2) for dc in (-0.007, 0.007) for y in (y1, y2)], c)
                    solid(NT, [C(s * long / 2 + da, cc, y) for cc in (-deep / 2 + 0.008, deep / 2 - 0.008) for da in (-0.007, 0.007) for y in (y1, y2)], shade(c, 0.94))
            if top:
                for p in range(4):
                    for q in range(3):
                        if rng.random() < 0.18:
                            continue        # one is missing here and there
                        a, c, glass = (p - 1.5) * 0.108, (q - 1) * 0.1, rng.choice(("#33200f", "#3a2512", "#24331f"))
                        solid(NT, [C(a + math.cos(t) * r, c + math.sin(t) * r, y) for t in (0.3, 1.871, 3.442, 5.012) for r, y in ((0.034, 0.16), (0.014, 0.212), (0.014, 0.285))], glass)


def cask(fit, B, rng, front):
    """An oak cask standing up under a downpipe, full of rain; `tub`: sawn through the middle, with earth and a shrub in it."""
    r0, high, tub, n = fit.get("r", 0.28), fit.get("h", 0.86), fit.get("tub"), 12
    rows = [(0.0, 0.83), (0.12, 0.91), (0.3, 0.98), (0.5, 1.0), (0.7, 0.98), (0.88, 0.91), (1.0, 0.83)]
    if tub:
        rows = [(0.0, 0.83), (0.24, 0.91), (0.6, 0.98), (1.0, 1.0)]
    at = lambda i, r, y: B(math.cos(2 * math.pi * i / n) * r, math.sin(2 * math.pi * i / n) * r, y)
    away = lambda i, up=0.0: (*[B(math.cos(2 * math.pi * (i + 0.5) / n), math.sin(2 * math.pi * (i + 0.5) / n), 0)[k] - B(0, 0, 0)[k] for k in (0, 1)], up)
    staves = [shade("#5e4c39", rng.uniform(0.86, 1.1)) for _ in range(n)]
    for (y0, a), (y1, b) in zip(rows, rows[1:]):
        for i in range(n):
            face(NT, [at(i, r0 * a, y0 * high), at(i + 1, r0 * a, y0 * high), at(i + 1, r0 * b, y1 * high), at(i, r0 * b, y1 * high)], away(i), staves[i])

    def wide(t):
        for (y0, a), (y1, b) in zip(rows, rows[1:]):
            if t <= y1 + 1e-9:
                return r0 * (a + (b - a) * (t - y0) / (y1 - y0))
    for t in ((0.08, 0.5, 0.92) if tub else (0.06, 0.25, 0.75, 0.94)):     # its hoops
        for i in range(n):
            lo, hi, d = wide(t - 0.022) + 0.005, wide(t + 0.022) + 0.005, 0.022 * high
            face(NT, [at(i, lo, t * high - d), at(i + 1, lo, t * high - d), at(i + 1, hi, t * high + d), at(i, hi, t * high + d)], away(i), "#4e4a45")
            if t > 0.4:
                face(NT, [at(i, hi, t * high + d), at(i + 1, hi, t * high + d), at(i + 1, hi - 0.007, t * high + d), at(i, hi - 0.007, t * high + d)], (0, 0, 1), "#57524c")
    rim, inner = r0 * rows[-1][1], r0 * rows[-1][1] - 0.025
    for i in range(n):
        face(NT, [at(i, rim, high), at(i + 1, rim, high), at(i + 1, inner, high), at(i, inner, high)], (0, 0, 1), shade(staves[i], 1.12))
        face(NT, [at(i, inner, high), at(i + 1, inner, high), at(i + 1, inner, high - 0.05), at(i, inner, high - 0.05)], tuple(-v for v in away(i)), shade(staves[i], 0.7))
    face(NT, [at(i, inner, high - 0.045) for i in range(n)], (0, 0, 1), "#3e3328" if tub else "#1b2527")
    if tub:
        mx, mz, my = B(0, 0, high - 0.09)
        shrub(mx, mz, my, r0 * 0.98, EVERGREEN, tall=0.95)


def kegs(fit, B, rng, front):
    """Steel kegs in a row against a wall, empty, waiting for the brewer. Blank."""
    for i in range(fit.get("n", 2)):
        a, c, high = (i - (fit.get("n", 2) - 1) / 2) * 0.45, 0.24 + rng.uniform(-0.02, 0.03), 0.52
        for y0, y1, r, tone in ((0.0, 0.06, 0.19, 0.92), (0.06, high - 0.06, 0.182, 1.0), (high - 0.06, high, 0.19, 0.96)):
            tube(NT, B(a, c, y0), B(a, c, y1), r, shade("#787e82", tone), seg=13)
        tube(NT, B(a, c, high), B(a, c, high + 0.004), 0.162, "#2e3235", seg=13)
        tube(NT, B(a, c, high), B(a, c, high + 0.03), 0.034, "#6d7376", seg=6)


for fit in FITTINGS:
    k = fit["k"]
    x, z = fit["p"] if "p" in fit else [sum(q[i] for q in fit["bed"]) / len(fit["bed"]) for i in (0, 1)]
    g = terrain(x, z)
    yaw = fit.get("yaw", 0.0)
    cu, su = math.cos(yaw), math.sin(yaw)

    def B(a, c, y, x=x, z=z, g=g, cu=cu, su=su):
        """A point of the fitting: a along its yaw, c across it, y up from the ground at its middle."""
        return (x + cu * a - su * c, z + su * a + cu * c, g + y)

    def ring_of(a0, a1, c0, c1, B=B):
        return [list(B(a, c, 0)[:2]) for a, c in ((a0, c0), (a1, c0), (a1, c1), (a0, c1))]

    if k == "bollard":  # steel by default; the chip shop's are wooden posts with a red reflector band
        c, r, h = fit.get("c", "#3b3e41"), fit.get("r", 0.07), fit.get("h", 0.92)
        tube(NT, (x, z, g - 0.1), (x, z, g + h - 0.07), r, c, seg=8)
        tube(NT, (x, z, g + h - 0.07), (x, z, g + h), r - 0.02, c, seg=8)
        if fit.get("band"):
            tube(NT, (x, z, g + h - 0.22), (x, z, g + h - 0.14), r + 0.004, fit["band"], seg=8)
        post_block(x, z, h + 0.03, max(0.1, r + 0.02))
    elif k == "planter":
        w, d, hp = fit.get("w", 1.2), fit.get("d", 1.2), fit.get("h", 0.55)
        ring = [(x + cu * a - su * c, z + su * a + cu * c) for a, c in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))]
        solid(NR, [(px, pz, y) for px, pz in ring for y in (g - 0.1, g + hp)], "#8d8c88")
        # The town's bake (web/public/baked/town.json) has the planters' sides near black, as if shut in, where Yoshi's
        # photos show light grey ones. Its layout stays as it is (a new one needs a new bake), so a skin 1 cm outside
        # them, in the trim's own light, is what shows: four walls 4 cm thick round a rim 3 cm over the old top, and
        # dark soil inside, a little under the rim. On the soil small evergreen shrubs and an ornamental grass,
        # straw-coloured, as in the photos of 5 November.
        e, t_, top = 0.01, 0.04, hp + 0.03
        for a0, a1, c0, c1 in ((-w / 2 - e, w / 2 + e, -d / 2 - e, -d / 2 - e + t_), (-w / 2 - e, w / 2 + e, d / 2 + e - t_, d / 2 + e),
                               (-w / 2 - e, -w / 2 - e + t_, -d / 2 - e, d / 2 + e), (w / 2 + e - t_, w / 2 + e, -d / 2 - e, d / 2 + e)):
            solid(NT, [B(a, c, y) for a in (a0, a1) for c in (c0, c1) for y in (-0.1, top)], "#8d8c88")
        solid(NT, [B(a, c, y) for a in (-w / 2 + 0.03, w / 2 - 0.03) for c in (-d / 2 + 0.03, d / 2 - 0.03) for y in (hp - 0.02, hp + 0.012)], "#3e3328")
        rng = random.Random(f"{x},{z}")
        sized = "h" in fit  # the first planters keep their five plants; the newer ones get as many as their size takes
        count = max(2, min(6, round(4 * w * d / 1.4))) if sized else 3
        for n in range(count):
            # Along the planter's length, evenly spaced with a little play, not in a heap.
            t = (n + 0.5) / count - 0.5 + rng.uniform(-0.06, 0.06)
            if d >= w:
                a_, c_ = rng.uniform(-w / 6, w / 6), t * d * 0.8
            else:
                a_, c_ = t * w * 0.8, rng.uniform(-d / 6, d / 6)
            bx, bz = x + cu * a_ - su * c_, z + su * a_ + cu * c_
            r = rng.uniform(0.24, 0.32) * (min(1.0, 0.45 + max(w, d) / 2.5) if sized else 0.8)
            if count >= 3 and n == count // 2:  # an ornamental grass in the middle
                grass_tuft(bx, bz, g + hp - 0.06, r * 1.5, r * 2.8, rng.choice(["#b8a878", "#c2b282", "#a89868"]))
            else:
                shrub(bx, bz, g + hp - 0.08, r, EVERGREEN, tall=rng.uniform(0.8, 0.95))
        solids.append(([list(q) for q in ring], hp + 0.05))
    elif k == "hoop":  # a galvanised bicycle hoop: an arch of tube with a bar across its middle, set in the paving
        w, h, rb = fit.get("w", 0.9), fit.get("h", 0.8), 0.14
        line = [(-w / 2, -0.15), (-w / 2, h - rb)]
        line += [(-w / 2 + rb - rb * math.cos(math.pi / 2 * i / 3), h - rb + rb * math.sin(math.pi / 2 * i / 3)) for i in range(1, 4)]
        line += [(w / 2 - rb + rb * math.cos(math.pi / 2 * (1 - i / 3)), h - rb + rb * math.sin(math.pi / 2 * (1 - i / 3))) for i in range(0, 3)]
        line += [(w / 2, h - rb), (w / 2, -0.15)]
        for (a0, y0), (a1, y1) in zip(line, line[1:]):
            tube(NT, B(a0, 0, y0), B(a1, 0, y1), 0.03, "#b4b9bd", seg=6)
        tube(NT, B(-w / 2, 0, h * 0.42), B(w / 2, 0, h * 0.42), 0.022, "#b4b9bd", seg=6)
        solids.append((ring_of(-w / 2 - 0.04, w / 2 + 0.04, -0.05, 0.05), h))
    elif k == "lowbench":  # a low wooden bench against a shop's front: slats on two dark frames
        w = fit.get("w", 1.2)
        for a in (-w / 2 + 0.12, w / 2 - 0.12):
            solid(NT, [B(a + da, c, y) for da in (-0.03, 0.03) for c in (-0.16, 0.16) for y in (0.0, 0.36)], "#2b2d2f")
        for c in (-0.11, 0.0, 0.11):
            solid(NT, [B(a, c + dc, y) for a in (-w / 2, w / 2) for dc in (-0.045, 0.045) for y in (0.36, 0.4)], "#5b4636")
        solids.append((ring_of(-w / 2, w / 2, -0.17, 0.17), 0.42))
    elif k == "bistro":  # a small round bistro table: a black top on one leg and a cross foot
        top = [B(math.cos(2 * math.pi * i / 12) * 0.3, math.sin(2 * math.pi * i / 12) * 0.3, y) for i in range(12) for y in (0.71, 0.74)]
        solid(NT, top, "#1f2122")
        tube(NT, B(0, 0, 0.03), B(0, 0, 0.71), 0.025, "#1f2122", seg=6)
        for a in (0.0, math.pi / 2):
            solid(NT, [B(math.cos(a) * s - math.sin(a) * t, math.sin(a) * s + math.cos(a) * t, y)
                       for s in (-0.25, 0.25) for t in (-0.025, 0.025) for y in (0.0, 0.035)], "#1f2122")
        solids.append((ring_of(-0.3, 0.3, -0.3, 0.3), 0.75))
    elif k == "stonebench":  # a bench of grey stone: a slab on two blocks
        w, sc = fit.get("w", 1.8), fit.get("c", "#a9a69e")
        for a in (-w / 2 + 0.3, w / 2 - 0.3):
            solid(NR, [B(a + da, c, y) for da in (-0.2, 0.2) for c in (-0.19, 0.19) for y in (-0.05, 0.36)], shade(sc, 0.94))
        solid(NR, [B(a, c, y) for a in (-w / 2, w / 2) for c in (-0.24, 0.24) for y in (0.36, 0.46)], sc)
        solids.append((ring_of(-w / 2, w / 2, -0.24, 0.24), 0.48))
    elif k == "board":  # a notice board on two posts, its face to +c (the square); what is pinned on it: SHEETS
        w, (y0, y1) = fit["w"], fit["y"]
        for a in (-w / 2 + 0.1, w / 2 - 0.1):
            p0, p1 = B(a, 0, -0.1), B(a, 0, y1 + 0.04)
            tube(NT, p0, p1, 0.035, fit.get("post", "#7f8487"), seg=6)
            post_block(p0[0], p0[1], y1)
        solid(NT, [B(a, c, y) for a in (-w / 2, w / 2) for c in (0.04, 0.085) for y in (y0, y1)], fit["frame"])
        face(NT, [B(-w / 2 + 0.05, 0.087, y0 + 0.05), B(w / 2 - 0.05, 0.087, y0 + 0.05), B(w / 2 - 0.05, 0.087, y1 - 0.05),
                  B(-w / 2 + 0.05, 0.087, y1 - 0.05)], (-su, cu, 0), shade(fit["c"], 0.7))
        dice = random.Random(f"board{w}")
        for a, y, sw, sh, turn, paper, what in SHEETS[w]:
            ct, st = math.cos(math.radians(turn)), math.sin(math.radians(turn))

            def on(u, v, c, a=a, y=y + (y0 + y1) / 2, sw=sw / 2, sh=sh / 2, ct=ct, st=st):
                return B(a + u * sw * ct - v * sh * st, c, y + u * sw * st + v * sh * ct)
            face(NT, [on(*q, 0.091) for q in ((-1, -1), (1, -1), (1, 1), (-1, 1))], (-su, cu, 0), paper)
            for n, (c, pts) in enumerate(drawn(what, dice)):
                face(NT, [on(*q, 0.0935 + 0.0006 * n) for q in pts], (-su, cu, 0), c)
            face(NT, [on(0.0125 / sw * math.cos(i), 0.93 + 0.0125 / sh * math.sin(i), 0.102) for i in (0, 1.26, 2.51, 3.77, 5.03)], (-su, cu, 0), dice.choice(("#b5342b", "#2f5f9e", "#d8b13a", "#3f7d4b")))
    elif k == "youngtree":  # a young tree in an island with a low kerb: its trunk tied to two stakes, a light crown
        isl = fit["island"]
        gi = min(terrain(px, pz) for px, pz in isl)
        for i in range(4):
            (ax, az), (bx, bz) = isl[i], isl[(i + 1) % 4]
            nx, nz = (bz - az), -(bx - ax)
            nl = math.hypot(nx, nz)
            cx_, cz_ = sum(q[0] for q in isl) / 4, sum(q[1] for q in isl) / 4
            if nx * (cx_ - ax) + nz * (cz_ - az) < 0:
                nx, nz = -nx, -nz
            ix, iz = nx / nl * 0.12, nz / nl * 0.12
            solid(NR, [(px, pz, gi + y) for px, pz in ((ax, az), (bx, bz), (ax + ix, az + iz), (bx + ix, bz + iz)) for y in (-0.05, 0.12)], "#c4c3bd")
        face(NT, [(px, pz, gi + 0.07) for px, pz in isl], (0, 0, 1), "#4d4035")
        # The tree itself is the game's own (root extras `trees`): a young broadleaf with its season, bare in winter, as
        # the village's trees are; a crown of leafy lumps here read as green cubes. Here only its two stakes and the tie.
        sx, sz = -su * 0.28, cu * 0.28
        for sg in (1, -1):
            tube(NT, (x + sx * sg, z + sz * sg, g), (x + sx * sg, z + sz * sg, g + 1.7), 0.03, "#a58a62", seg=5)
        tube(NT, (x + sx, z + sz, g + 1.45), (x - sx, z - sz, g + 1.45), 0.02, "#a58a62", seg=5)
        TREES.append({"x": round(x, 2), "z": round(z, 2), "h": 4.6, "r": 1.1, "k": 0})
        solids.append(([list(q) for q in isl], 0.13))
        post_block(x, z, 3.0, 0.15)
    elif k == "bedwall":  # a raised bed behind a low wall of grey stone blocks: the wall along `wall`, the bed inside `bed`
        h, th, sc = fit.get("h", 0.5), fit.get("t", 0.36), fit["c"]
        wall, bed = fit["wall"], fit["bed"]
        for (ax, az), (bx, bz) in zip(wall, wall[1:]):
            ln = math.hypot(bx - ax, bz - az)
            ux, uz = (bx - ax) / ln, (bz - az) / ln
            nx, nz = -uz * th / 2, ux * th / 2
            n = max(1, round(ln / 2.0))
            for i in range(n):
                s0, s1 = ln * i / n - (th / 2 if i == 0 else 0), ln * (i + 1) / n + (th / 2 if i == n - 1 else 0)
                ends = [(ax + ux * s, az + uz * s) for s in (s0, s1)]
                gw = min(terrain(px, pz) for px, pz in ends)
                solid(("near", "brick"), [(px + nx * sg, pz + nz * sg, gw + y) for px, pz in ends for sg in (1, -1) for y in (-0.25, h)], sc)
        gb = min(terrain(px, pz) for px, pz in bed)
        face(NT, [(px, pz, gb + h - 0.12) for px, pz in bed], (0, 0, 1), "#4a3c30")
        rng = random.Random(f"bed{x},{z}")
        (fx0, fz0), (fx1, fz1) = wall[1], wall[2]  # the long front: shrubs and grasses along it, inside the wall
        ln = math.hypot(fx1 - fx0, fz1 - fz0)
        ux, uz = (fx1 - fx0) / ln, (fz1 - fz0) / ln
        inx, inz = (bed[-1][0] - fx0), (bed[-1][1] - fz0)
        dep = abs(-uz * inx + ux * inz)
        side = 1 if (-uz * inx + ux * inz) > 0 else -1
        s = 0.5
        while s < ln - 0.4:
            dd = rng.uniform(0.35, max(0.4, dep - 0.4))
            px, pz = fx0 + ux * s - uz * side * dd, fz0 + uz * s + ux * side * dd
            # As in the photos of 5 November: straw-coloured ornamental grasses (towards the sacristy most), dried
            # rust-brown hydrangeas and a few grey-green shrubs.
            if rng.random() < 0.35 or s > ln * 0.6:
                r_, c_ = rng.uniform(0.22, 0.32), rng.choice(["#b8a878", "#c2b282", "#a89868"])
                grass_tuft(px, pz, gb + h - 0.12, r_ * 1.7, r_ * 3.2, c_)
            else:
                kind = rng.choice([DRIED, DRIED, DRIED, GREYGREEN, GREYGREEN])
                shrub(px, pz, gb + h - 0.15, rng.uniform(0.3, 0.44), kind, tall=0.8, density=0.75 if kind is DRIED else 1.0)
            s += rng.uniform(0.7, 1.1)
        solids.append(([list(q) for q in bed], h))
    elif k == "shelter":  # a bus shelter: a light steel frame, a flat roof with a pale yellow edge, clear glass at the back and the ends
        L, D, H = fit.get("l", 4.2), fit.get("d", 1.5), fit.get("h", 2.35)
        fr = "#c3c7ca"
        for a in (-L / 2 + 0.04, 0.0, L / 2 - 0.04):
            for c in (-D / 2 + 0.06, D / 2 - 0.06):  # c > 0 is the back
                solid(NT, [B(a + da, c + dc, y) for da in (-0.035, 0.035) for dc in (-0.035, 0.035) for y in (0.0, H)], fr)
                if c < 0:
                    post_block(*B(a, c, 0)[:2], H)
        for c in (-D / 2 + 0.06, D / 2 - 0.06):
            solid(NT, [B(a, c + dc, y) for a in (-L / 2, L / 2) for dc in (-0.035, 0.035) for y in (H - 0.1, H)], fr)
        solid(NT, [B(a, c, y) for a in (-L / 2 - 0.12, L / 2 + 0.12) for c in (-D / 2 - 0.15, D / 2 + 0.08) for y in (H, H + 0.08)], "#dadcdc")
        for a0, a1, c0, c1 in ((-L / 2 - 0.15, L / 2 + 0.15, -D / 2 - 0.18, -D / 2 - 0.15), (-L / 2 - 0.15, L / 2 + 0.15, D / 2 + 0.08, D / 2 + 0.11),
                               (-L / 2 - 0.15, -L / 2 - 0.12, -D / 2 - 0.18, D / 2 + 0.11), (L / 2 + 0.12, L / 2 + 0.15, -D / 2 - 0.18, D / 2 + 0.11)):
            solid(NT, [B(a, c, y) for a in (a0, a1) for c in (c0, c1) for y in (H - 0.04, H + 0.12)], "#e0c95e")  # the roof's pale yellow edge
        gl = [(-L / 2 + 0.04, D / 2 - 0.06, L / 2 - 0.04, D / 2 - 0.06), (-L / 2 + 0.04, D / 2 - 0.06, -L / 2 + 0.04, -D / 2 + 0.5),
              (L / 2 - 0.04, D / 2 - 0.06, L / 2 - 0.04, -D / 2 + 0.5)]
        for a0, c0, a1, c1 in gl:
            face(("near", "clear"), [B(a0, c0, 0.12), B(a1, c1, 0.12), B(a1, c1, H - 0.1), B(a0, c0, H - 0.1)], None, "#cfdde6")
            solids.append((ring_of(min(a0, a1) - 0.05, max(a0, a1) + 0.05, min(c0, c1) - 0.05, max(c0, c1) + 0.05), H))
        # Short yellow visibility marks on the back pane, raised just clear of the glass.
        for i in range(int((L - 0.24) / 0.15)):
            a = -L / 2 + 0.17 + 0.15 * i
            c = D / 2 - 0.075
            face(NT, [B(a, c, 1.05), B(a + 0.055, c, 1.05), B(a + 0.055, c, 1.31), B(a, c, 1.31)], (su, -cu, 0), "#e1ba45")
        for a in (-L / 2 + 0.6, L / 2 - 0.6):  # the bench along the back
            solid(NT, [B(a + da, c, y) for da in (-0.03, 0.03) for c in (D / 2 - 0.4, D / 2 - 0.1) for y in (0.0, 0.45)], fr)
        solid(NT, [B(a, c, y) for a in (-L / 2 + 0.35, L / 2 - 0.35) for c in (D / 2 - 0.45, D / 2 - 0.1) for y in (0.45, 0.5)], "#36587d")
    elif k == "bench":
        yaw = fit.get("yaw", 0.0)
        cu, su = math.cos(yaw), math.sin(yaw)
        def B(a, c, y):
            return (x + cu * a - su * c, z + su * a + cu * c, g + y)
        for a in (-0.7, 0.7):
            solid(("near", "trim"), [B(a + da, c, y) for da in (-0.04, 0.04) for c in (-0.22, 0.22) for y in (0, 0.42)], "#3a3c3e")
        for c in (-0.18, -0.06, 0.06, 0.18):
            solid(("near", "trim"), [B(a, c + dc, y) for a in (-0.9, 0.9) for dc in (-0.05, 0.05) for y in (0.42, 0.46)], "#8a6a4a")
        for y in (0.6, 0.75):
            solid(("near", "trim"), [B(a, 0.24 + dc, y + dy) for a in (-0.9, 0.9) for dc in (-0.02, 0.02) for dy in (-0.05, 0.05)], "#8a6a4a")
        solids.append(([list(B(a, c, 0)[:2]) for a, c in ((-0.9, -0.25), (0.9, -0.25), (0.9, 0.28), (-0.9, 0.28))], 0.8))
    elif k == "flag":  # a feather flag in one plain colour (no lettering): pole, cloth curved at the top, cross foot
        yaw, c, h = fit.get("yaw", 0.0), fit["c"], fit.get("h", 2.6)
        ux, uz = math.cos(yaw), math.sin(yaw)        # the cloth hangs out this way from the pole
        tube(("near", "trim"), (x, z, g + 0.05), (x, z, g + h), 0.02, "#3a3c3e", seg=6)
        for a in (0.0, math.pi / 2):
            ca, sa = math.cos(a), math.sin(a)
            solid(("near", "trim"), [(x + ca * dx - sa * dw, z + sa * dx + ca * dw, g + y)
                                     for dx in (-0.35, 0.35) for dw in (-0.03, 0.03) for y in (0.0, 0.05)], "#2a2b2d")
        pts = []
        for i in range(7):  # the cloth's outer edge: straight, then curving in to the top of the pole
            t = i / 6
            y = g + 0.35 + (h - 0.5) * t
            w = 0.55 * (1 - max(0.0, t - 0.6) ** 2 / 0.16 * 0.6)
            pts.append((x + ux * w, z + uz * w, y))
        cloth = [(x, z, g + 0.35)] + pts + [(x, z, g + h - 0.05)]
        face(("near", "trim"), cloth, (-uz, ux, 0), c)
        face(("near", "trim"), [(q[0] - uz * 0.004, q[1] + ux * 0.004, q[2]) for q in cloth][::-1], (uz, -ux, 0), shade(c, 0.9))
        solids.append(([[x - 0.12, z - 0.12], [x + 0.12, z - 0.12], [x + 0.12, z + 0.12], [x - 0.12, z + 0.12]], 2.0))
    elif k == "hangsign":  # a sign hanging from a wrought bracket on a wall: plain blue with a white disc
        yaw, c, y0 = fit.get("yaw", 0.0), fit["c"], fit.get("y", 2.6)
        ux, uz = math.cos(yaw), math.sin(yaw)        # out from the wall
        solid(("near", "trim"), [(x + ux * t + uz * s, z + uz * t - ux * s, g + y0 + yy) for t in (0.0, 0.85) for s in (-0.015, 0.015) for yy in (0.0, 0.035)], "#262626")
        solid(("near", "trim"), [(x + ux * t + uz * s, z + uz * t - ux * s, g + y0 - 0.35 + yy + t * 0.38) for t in (0.0, 0.6) for s in (-0.012, 0.012) for yy in (0.0, 0.03)], "#262626")
        sx0, sx1 = 0.15, 0.8
        solid(("near", "trim"), [(x + ux * t + uz * s, z + uz * t - ux * s, g + y0 + yy) for t in (sx0, sx1) for s in (-0.03, 0.03) for yy in (-0.62, -0.1)], c)
        for side in (1, -1):  # the mark on both faces: a white disc
            cx, cy = (sx0 + sx1) / 2, y0 - 0.36
            ring = [(x + ux * (cx + math.cos(a) * 0.15) + uz * side * 0.033, z + uz * (cx + math.cos(a) * 0.15) - ux * side * 0.033,
                     g + cy + math.sin(a) * 0.15) for a in [2 * math.pi * k / 12 for k in range(12)]]
            face(("near", "trim"), ring, (uz * side, -ux * side, 0), "#f2f2f0")
    elif k == "letterbox":  # a small letterbox on a wall
        yaw, c = fit.get("yaw", 0.0), fit.get("c", "#2f4a35")
        ux, uz = math.cos(yaw), math.sin(yaw)
        y0 = fit.get("y", 1.0)
        solid(("near", "trim"), [(x + ux * t + uz * s, z + uz * t - ux * s, g + y0 + yy) for t in (0.0, 0.16) for s in (-0.16, 0.16) for yy in (0.0, 0.32)], c)
    elif k == "fence":  # a fence or gate of upright boards from p to q, on posts, `h` high (a block for walking into)
        x2, z2 = fit["q"]
        h, c = fit.get("h", 1.8), fit["c"]
        ln = math.hypot(x2 - x, z2 - z)
        ux, uz = (x2 - x) / ln, (z2 - z) / ln
        nx, nz = -uz * 0.025, ux * 0.025
        n = max(1, round(ln / fit.get("panel", 1.8)))
        for i in range(n):  # panel by panel, each on the ground at its middle
            a, b = ln * i / n, ln * (i + 1) / n
            gp = terrain(x + ux * (a + b) / 2, z + uz * (a + b) / 2)
            solid(NT, [(x + ux * s + nx * sg, z + uz * s + nz * sg, gp + y) for s in (a + 0.04, b - 0.04) for sg in (1, -1) for y in (0.04, h)], c)
            for j in range(1, round((b - a) / 0.15)):  # the joints between the boards, on both faces
                s = a + 0.15 * j
                for sg in (1, -1):
                    face(NT, [(x + ux * (s - 0.008) + nx * sg * 1.1, z + uz * (s - 0.008) + nz * sg * 1.1, gp + 0.06),
                              (x + ux * (s + 0.008) + nx * sg * 1.1, z + uz * (s + 0.008) + nz * sg * 1.1, gp + 0.06),
                              (x + ux * (s + 0.008) + nx * sg * 1.1, z + uz * (s + 0.008) + nz * sg * 1.1, gp + h - 0.02),
                              (x + ux * (s - 0.008) + nx * sg * 1.1, z + uz * (s - 0.008) + nz * sg * 1.1, gp + h - 0.02)], (nx * sg, nz * sg, 0), shade(c, 0.7))
        for i in range(n + 1):  # posts
            s = ln * i / n
            px, pz = x + ux * s, z + uz * s
            gp = terrain(px, pz)
            solid(NT, [(px + dx, pz + dz, gp + y) for dx in (-0.045, 0.045) for dz in (-0.045, 0.045) for y in (-0.1, h + 0.05)], fit.get("post", shade(c, 0.8)))
        if fit.get("walk", True):  # an open gate's leaves (open_gate) don't stop anyone
            solids.append(([[x + nx * 2, z + nz * 2], [x2 + nx * 2, z2 + nz * 2], [x2 - nx * 2, z2 - nz * 2], [x - nx * 2, z - nz * 2]], h))
    elif k == "paving":  # a paved drive or yard: a slab of pavers on the relief inside the four corners `bed`; `laid`: bricks, their courses along that way (radians)
        q = fit["bed"]
        PV = ("near", "brick") if "laid" in fit else NR
        # cut into 1.5 m cells, each corner on the relief, a few centimetres up
        nu = max(1, math.ceil(max(math.dist(q[0], q[1]), math.dist(q[3], q[2])) / 1.5))
        nv = max(1, math.ceil(max(math.dist(q[0], q[3]), math.dist(q[1], q[2])) / 1.5))

        def at(u, v, q=q):
            px = (1 - u) * (1 - v) * q[0][0] + u * (1 - v) * q[1][0] + u * v * q[2][0] + (1 - u) * v * q[3][0]
            pz = (1 - u) * (1 - v) * q[0][1] + u * (1 - v) * q[1][1] + u * v * q[2][1] + (1 - u) * v * q[3][1]
            return (px, pz, terrain(px, pz) + fit.get("lift", 0.04))
        for i in range(nu):
            for j in range(nv):
                f = face(PV, [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)], (0, 0, 1), fit["c"])
                if "laid" in fit and f is not None:
                    f[BM[PV].faces.layers.float_vector["laid"]] = (math.cos(fit["laid"]), -math.sin(fit["laid"]), 0)
    elif k in ("woodstack", "crates", "cask", "kegs"):  # what stands about in a cafe's yard, below; what one walks into of it is the cafe's (tools/corner_cafe_plan.py YARD_THINGS)
        {"woodstack": woodstack, "crates": crates, "cask": cask, "kegs": kegs}[k](fit, B, random.Random(f"{k}{x},{z}"), (-su, cu, 0))
    elif k == "line":  # paint on the paving: a white line from p to q, 12 cm wide
        x2, z2 = fit["q"]
        d = Vector((x2 - x, z2 - z, 0))
        n = max(1, math.ceil(d.length / 1.0))
        o = Vector((-d.y, d.x, 0)).normalized() * fit.get("w", 0.12) / 2
        for i in range(n):
            a, c = Vector((x, z, 0)) + d * (i / n), Vector((x, z, 0)) + d * ((i + 1) / n)
            pts = [a - o, c - o, c + o, a + o]
            face(("near", "trim"), [(q.x, q.y, terrain(q.x, q.y) + 0.035) for q in pts], (0, 0, 1), fit.get("c", "#e6e6e2"))


# ---------------------------------------------------------------- baked light: ambient occlusion and the sun
@functools.lru_cache(maxsize=None)
def lattice(i, j, k):
    """A steady random number per corner of a 3D grid."""
    return random.Random(i * 73856093 ^ j * 19349663 ^ k * 83492791).random()


def mottle(p, cell=2.6, depth=0.035):
    """A wall a few per cent lighter or darker in soft patches a few metres across (smooth value noise in the model's
    own metres, so walls that meet agree at their corner): no wall reads as one flat colour. Not dirt: no band, no
    green, only the unevenness of old brick and paint."""
    x, y, z = p.x / cell, p.y / cell, p.z / cell
    i, j, k = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = (t * t * (3 - 2 * t) for t in (x - i, y - j, z - k))
    v = 0.0
    for di, wx in ((0, 1 - fx), (1, fx)):
        for dj, wy in ((0, 1 - fy), (1, fy)):
            for dk, wz in ((0, 1 - fz), (1, fz)):
                v += wx * wy * wz * lattice(i + di, j + dj, k + dk)
    return 1.0 + depth * (2 * v - 1)


def bake():
    """Per corner: occlusion of the sky in 20 directions within 3 m, and the sun's shadow (3 rays to 120 m),
    multiplied into the colour. Occluders: everything near, the ground, the neighbouring buildings as blocks."""
    verts, polys = [], []

    def add(bm):
        off = len(verts)
        verts.extend(v.co.copy() for v in bm.verts)
        for f in bm.faces:
            polys.append([off + v.index for v in f.verts])

    for key, bm in BM.items():
        if key[0] == "near" and key[1] not in ("clear", "streaks"):  # clear glass casts no shade, nor do the streaks
            bm.normal_update()
            bm.verts.ensure_lookup_table()
            bm.verts.index_update()
            add(bm)
    # The ground round the square, 4 m squares on the relief.
    x0, x1, z0, z1 = ORIGIN[0] - 140, ORIGIN[0] + 140, ORIGIN[1] - 110, ORIGIN[1] + 110
    nx, nz = int((x1 - x0) / 4), int((z1 - z0) / 4)
    off = len(verts)
    for j in range(nz + 1):
        for i in range(nx + 1):
            x, z = x0 + i * 4, z0 + j * 4
            verts.append(V(x, z, terrain(x, z) - 0.02))
    for j in range(nz):
        for i in range(nx):
            a = off + j * (nx + 1) + i
            polys.append([a, a + 1, a + nx + 2, a + nx + 1])
    # The neighbours (not ours) within 160 m as blocks to their eaves, and the church and its tower.
    ours = {json.dumps(r) for r in replaces}
    for bl in NB["buildings"]:
        if json.dumps(bl["p"]) in ours:
            continue
        ring = bl["p"]
        if min(math.dist(q, ORIGIN) for q in ring) > 160:
            continue
        g = min(terrain(x, z) for x, z in ring)
        top = g + (bl["eaves"] + bl["ridge"]) / 2
        if bl.get("landmark") == "church":
            top = g + 9.5
        n = len(ring)
        off = len(verts)
        for x, z in ring:
            verts.append(V(x, z, g - 0.5))
        for x, z in ring:
            verts.append(V(x, z, top))
        for i in range(n):
            j = (i + 1) % n
            polys.append([off + i, off + j, off + n + j, off + n + i])
        polys.append([off + n + i for i in range(n)])
        if bl.get("tower"):
            tw = bl["tower"]
            off = len(verts)
            for x, z in tw["p"]:
                verts.append(V(x, z, g))
            for x, z in tw["p"]:
                verts.append(V(x, z, g + tw["top"]))
            m = len(tw["p"])
            for i in range(m):
                j = (i + 1) % m
                polys.append([off + i, off + j, off + m + j, off + m + i])
    tree = BVHTree.FromPolygons(verts, polys, all_triangles=False, epsilon=0.0)
    sun = Vector((SUN.x, -SUN.z, SUN.y)).normalized()   # game (x, y, z) -> Blender (x, -z, y)
    # Directions over the hemisphere round +z, cosine weighted (Fibonacci spiral), turned to each normal.
    dirs = []
    n_ao = 20
    for k in range(n_ao):
        r = math.sqrt((k + 0.5) / n_ao)
        a = k * 2.399963
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))
    jit = [Vector((0, 0, 0)), Vector((0.02, 0.01, 0)), Vector((-0.015, 0.02, 0.01))]
    cache = {}
    count = 0
    for key, bm in BM.items():
        if key[0] != "near" or key[1] in ("glass", "clear", "shut_glass", "streaks", "corner_glass"):
            continue
        lay = bm.loops.layers.float_color["Color"]
        for f in bm.faces:
            n = f.normal
            if n.length < 0.5:
                continue
            uneven = key[1] in ("brick", "render") and abs(n.z) < 0.3  # a wall: its brick or paint not quite even
            t = n.orthogonal().normalized()
            b2 = n.cross(t)
            cen = f.calc_center_median()
            for lp in f.loops:
                p = lp.vert.co  # the same point and normal give the same light, so neighbouring cells share their corners
                kk = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
                if kk not in cache:
                    q = p + n * 0.03
                    hit = 0.0
                    for d in dirs:
                        w = t * d.x + b2 * d.y + n * d.z
                        loc, _, _, dist = tree.ray_cast(q, w, 3.0)
                        if loc is not None:
                            hit += 1.0 - 0.5 * dist / 3.0
                    ao = 1.0 - 0.3 * hit / n_ao  # a light contact shade: the game adds its own light and, on High, its own ambient occlusion
                    lit = 1.0
                    if n.dot(sun) > 0.02:
                        vis = 0
                        for j in jit:
                            loc, _, _, _ = tree.ray_cast(q + j, (sun + j).normalized(), 120.0)
                            vis += loc is None
                        lit = 0.85 + 0.15 * vis / len(jit)
                    cache[kk] = ao * lit
                    count += 1
                f_ = cache[kk] * (mottle(p) if uneven else 1.0)
                c = lp[lay]
                lp[lay] = (c[0] * f_, c[1] * f_, c[2] * f_, 1.0)
    print(f"baked light at {count} points")


bake()


# ---------------------------------------------------------------- UVs, objects, export
# The town_brick texture's courses run along its width; at 0.736 to 0.796 m across a tile no course has a head joint
# (measured on web/public/textures/town_brick_color.webp: 20 courses of 7 cm to a 1.4 m tile).
SOLDIER_U0, SOLDIER_DU = 0.736, 0.06


def metre_uvs(bm):
    uv = bm.loops.layers.uv.new("UVMap")
    soldier = bm.faces.layers.int.get("soldier")
    laid = bm.faces.layers.float_vector.get("laid")
    for f in bm.faces:
        n = f.normal
        if laid is not None and f[laid].length > 0.5:
            t = f[laid].normalized()
            b = Vector((-t.y, t.x, 0))
        elif abs(n.z) > 0.97:
            t, b = Vector((1, 0, 0)), Vector((0, 1, 0))
        else:
            t = Vector((0, 0, 1)).cross(n).normalized()
            b = n.cross(t).normalized()
        if soldier is not None and f[soldier]:
            # Bricks on end: the texture turned a quarter round, its courses across the band (each a brick 7 cm wide),
            # its height taken from a strip of one brick's length with no head joint in it.
            low = min(v.co.z for v in f.verts)
            high = max(v.co.z for v in f.verts)
            for lp in f.loops:
                p = lp.vert.co
                lp[uv].uv = (SOLDIER_U0 + SOLDIER_DU * (p.z - low) / max(high - low, 1e-3), p.dot(t))
            continue
        for lp in f.loops:
            p = lp.vert.co
            lp[uv].uv = (p.dot(t), p.dot(b))


root = bpy.data.objects.new("smetlede_town", None)
bpy.context.scene.collection.objects.link(root)
root["origin"] = [ORIGIN[0], ORIGIN[1]]
root["far"] = FAR
root["replaces"] = json.dumps(replaces)
root["solids"] = json.dumps(solids)
root["trees"] = json.dumps(TREES)
tris = {"near": 0, "far": 0}
objs = []
for (lod, name), bm in BM.items():
    if not bm.faces:
        continue
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bm.normal_update()
    if MATS[name][0]:
        metre_uvs(bm)
    me = bpy.data.meshes.new(f"{lod}_{name}")
    bm.to_mesh(me)
    me.materials.append(MAT[(lod, name)])
    me.set_sharp_from_angle(angle=math.radians(25))
    ob = bpy.data.objects.new(f"{lod}_{name}", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = root
    me.calc_loop_triangles()
    tris[lod] += len(me.loop_triangles)
    print(f"{lod}_{name}: {len(me.loop_triangles)} triangles, {len(me.vertices)} vertices")
    objs.append(ob)
print(f"town: {tris['near']} triangles near, {tris['far']} far, {len(SPEC['houses'])} houses; origin {ORIGIN} at {Y0:.2f} m")
bpy.ops.object.select_all(action="DESELECT")
root.select_set(True)
for o in objs:
    o.select_set(True)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_texcoords=True, export_normals=True, export_extras=True, export_vertex_color="MATERIAL",
                          export_cameras=False, export_lights=False)


def pack(path):
    """Make the GLB small: positions as 16-bit integers (KHR_mesh_quantization, the mesh node's scale and offset
    turn them back into metres, 2 mm steps), normals as signed bytes (the game's ambient occlusion on High reads
    them: without normals it took every house for fully shaded and drew it nearly black), colours as bytes
    divided by COLOR_SCALE (painted brick needs more than 1 over the reddish texture; the game's material
    multiplies by it again)."""
    import struct
    import numpy as np
    raw = open(path, "rb").read()
    jlen = struct.unpack("<I", raw[12:16])[0]
    gl = json.loads(raw[20:20 + jlen])
    bin_ = raw[20 + jlen + 8:]
    sizes = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    dtypes = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}

    def read(i):
        a = gl["accessors"][i]
        bv = gl["bufferViews"][a["bufferView"]]
        n, c = a["count"], comps[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", sizes[a["componentType"]] * c)
        buf = np.frombuffer(bin_, dtype=np.uint8, count=stride * (n - 1) + sizes[a["componentType"]] * c, offset=start)
        rows = np.lib.stride_tricks.as_strided(buf, shape=(n, sizes[a["componentType"]] * c), strides=(stride, 1))
        return np.frombuffer(rows.copy().tobytes(), dtype=dtypes[a["componentType"]]).reshape(n, c)

    out = bytearray()
    views, accs = [], []

    def put(arr, ctype, typ, target, normalized=False, stride=None, minmax=False):
        while len(out) % 4:
            out.append(0)
        data = arr.tobytes()
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(data), **({"byteStride": stride} if stride else {}),
                      **({"target": target} if target else {})})
        out.extend(data)
        acc = {"bufferView": len(views) - 1, "componentType": ctype, "count": int(arr.shape[0]), "type": typ}
        if normalized:
            acc["normalized"] = True
        if minmax:
            v = arr[:, :3] if arr.ndim > 1 else arr
            acc["min"] = [int(x) for x in v.min(0)]
            acc["max"] = [int(x) for x in v.max(0)]
        accs.append(acc)
        return len(accs) - 1

    mesh_node = {n["mesh"]: n for n in gl["nodes"] if "mesh" in n}
    for mi, mesh in enumerate(gl["meshes"]):
        for prim in mesh["primitives"]:
            at = prim["attributes"]
            pos = read(at["POSITION"]).astype(np.float64)
            lo, hi = pos.min(0), pos.max(0)
            off, half = (lo + hi) / 2, np.maximum((hi - lo) / 2, 1e-4)
            q = np.round((pos - off) / half * 32767).astype(np.int16)
            q4 = np.zeros((len(q), 4), np.int16)
            q4[:, :3] = q
            new = {"POSITION": put(q4, 5122, "VEC3", 34962, True, 8, True)}
            accs[new["POSITION"]]["min"] = [int(x) for x in q.min(0)]
            accs[new["POSITION"]]["max"] = [int(x) for x in q.max(0)]
            if "NORMAL" in at:
                nrm = read(at["NORMAL"]).astype(np.float64)
                n4 = np.zeros((len(nrm), 4), np.int8)
                n4[:, :3] = np.clip(np.round(nrm * 127), -127, 127).astype(np.int8)
                new["NORMAL"] = put(n4, 5120, "VEC3", 34962, True, 4)
            if "TEXCOORD_0" in at:
                new["TEXCOORD_0"] = put(read(at["TEXCOORD_0"]).astype(np.float32), 5126, "VEC2", 34962)
            if "COLOR_0" in at:
                c = read(at["COLOR_0"]).astype(np.float64)[:, :3] / COLOR_SCALE
                c4 = np.full((len(c), 4), 255, np.uint8)
                c4[:, :3] = np.clip(np.round(c * 255), 0, 255).astype(np.uint8)
                new["COLOR_0"] = put(c4, 5121, "VEC4", 34962, True)
            idx = read(prim["indices"]).reshape(-1)
            prim["indices"] = put(idx.astype(np.uint16 if idx.max() < 65535 else np.uint32), 5123 if idx.max() < 65535 else 5125, "SCALAR", 34963)
            prim["attributes"] = new
        node = mesh_node[mi]
        node["translation"] = [float(x) for x in off]
        node["scale"] = [float(x) for x in half]  # normalized: the shader reads q / 32767
    gl["accessors"], gl["bufferViews"] = accs, views
    gl["buffers"] = [{"byteLength": len(out)}]
    for k in ("extensionsUsed", "extensionsRequired"):
        gl[k] = sorted(set(gl.get(k, [])) | {"KHR_mesh_quantization"})
    js = json.dumps(gl, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    while len(out) % 4:
        out.append(0)
    glb = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack("<II", len(js), 0x4E4F534A) + js + \
        struct.pack("<II", len(out), 0x004E4942) + bytes(out)
    open(path, "wb").write(glb)


pack(OUT)
print("written", OUT, os.path.getsize(OUT), "bytes")


def preview(path, eye, look, lens=24):
    """A still with Eevee from game point `eye` towards `look` (x, z, y): the near copy with its textures as
    the game draws them, the church model beside it, the relief as paving, the game's sun. For showing, not shipped."""
    tex_dir = os.path.join(ROOT, "web", "public", "textures")
    tiles = {"town_brick": 1.4, "town_roof": 3.6, "plaster": 3.2}
    for (lod, name), m in MAT.items():
        if lod != "near" or not MATS[name][0]:
            continue
        tex = MATS[name][0]
        nt = m.node_tree
        img = nt.nodes.new("ShaderNodeTexImage")
        img.image = bpy.data.images.load(os.path.join(tex_dir, f"{tex}_color.webp"))
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (1 / tiles[tex], 1 / tiles[tex], 1)
        uvn = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(uvn.outputs["UV"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], img.inputs["Vector"])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        attr = next(n for n in nt.nodes if n.type == "VERTEX_COLOR")
        nt.links.new(img.outputs["Color"], mix.inputs["A"])
        nt.links.new(attr.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    m = MAT[("near", "glass")]
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.05
    for o in objs:
        o.hide_render = o.name.startswith("far_")
    # The church where the game puts it (main.ts, loadChurch), in its own model's colours.
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "web", "public", "models", "church.glb"))
    holder = bpy.data.objects.new("church_place", None)
    bpy.context.scene.collection.objects.link(holder)
    holder.location = V(521.51, -744.15, terrain(521.51, -744.15))
    holder.rotation_euler = (0, 0, 2.525)
    added = set(bpy.data.objects) - before - {holder}
    for o in added:
        if o.parent is None:
            o.parent = holder
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in added if o.type == "MESH" for c in o.bound_box]
    if pts:
        print("church in preview:", len(added), "objects, x", min(p.x for p in pts), max(p.x for p in pts),
              "y", min(p.y for p in pts), max(p.y for p in pts), "z", min(p.z for p in pts), max(p.z for p in pts))
    # The relief round the square as grey pavers.
    gm = bpy.data.meshes.new("ground")
    vs, fs_ = [], []
    n, step = 40, 4.0
    for j in range(n + 1):
        for i in range(n + 1):
            x, z = look[0] - n * step / 2 + i * step, look[1] - n * step / 2 + j * step
            vs.append(V(x, z, terrain(x, z) - 0.03))
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            fs_.append((a, a + 1, a + n + 2, a + n + 1))
    gm.from_pydata(vs, [], fs_)
    gmat = bpy.data.materials.new("ground")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb("#86847f"), 1)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    gm.materials.append(gmat)
    gob = bpy.data.objects.new("ground", gm)
    bpy.context.scene.collection.objects.link(gob)
    if gob.data.polygons[0].normal.z < 0:
        gm.flip_normals()
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 4.0
    sun.angle = math.radians(1.5)
    so = bpy.data.objects.new("sun", sun)
    bpy.context.scene.collection.objects.link(so)
    d = Vector((SUN.x, -SUN.z, SUN.y))
    so.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.6, 0.92, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.1
    sc = bpy.context.scene
    sc.world = world
    cam = bpy.data.cameras.new("cam")
    cam.lens = lens
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co)
    pe = V(eye[0], eye[1], terrain(eye[0], eye[1]) + eye[2])      # heights above the ground there
    pl = V(look[0], look[1], terrain(look[0], look[1]) + look[2])
    co.location = pe
    co.rotation_euler = (pl - pe).to_track_quat("-Z", "Y").to_euler()
    sc.camera = co
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
    sc.render.filepath = path
    sc.view_settings.view_transform = "AgX"
    sc.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
    print("preview", path)


if "--preview" in argv:
    i = argv.index("--preview")
    vals = [float(v) for v in argv[i + 2:i + 8]]
    preview(argv[i + 1], tuple(vals[:3]), tuple(vals[3:6]))
