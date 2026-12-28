"""The helicopter's cabin as the people in it see it: the lining with its window frames, the instrument panel, the
glareshield, the console between the seats, the overhead panel, the seats with their harness, both pilots' sticks,
levers and pedals, and the panes from their inside. Its own design: no maker's name, no logo, no text.

Run through tools/helicopter.py, whose shell it is cut from (the outside model's file is not touched by it):
  blender -b -P tools/helicopter.py -- <out.glb> --cabin web/public/models/helicopter_cabin.glb

The game (web/src/world/heliCockpit.ts) fetches the file on Medium and up, the first time you come near a helicopter,
and shows it in place of the outside model's plain cabin while you look from one of its seats.

Written by tools/glb_out.py (16 and 8 bit numbers), one mesh a part and a material:
  colour   the part's own colour (linear)
  uv       metres over the surface (the materials' grain); on Keys and the screens the picture's place, times UV_PIC
  uv1      how much of the sky and the street outside a corner gets through the windows, and how much of the panel's
           light at night (over GLOW_MAX): worked out here with rays, one bounce of each included
Names: `<part>_<material>`; the parts that move are separate: Cyclic, Collective, PedalL, PedalR, Card (the compass) and
the six needles, each still in the machine's frame, with its pivot and axis in the file's extras (`moves`).
"""
import math

import sys

import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import glb_out
import heli_parts as hp
from heli_parts import G, across, basis, lathe, place, rbox, tube, ungame

UV_PIC = 16.0
TEX_SPAN = 16.0  # m a grain's place can go (half of the other models': the steps between are half as wide)
GLOW_MAX = 4.0
RAYS = 96

# name: (material in the game, colour, how grain runs)
PALETTE = {
    "roof": ("Cloth", "#b7b1a6"), "wall": ("Grain", "#8e8a83"), "door": ("Grain", "#5a5957"), "frame": ("Grain", "#303236"),
    "panel": ("Grain", "#2b2d31"), "black": ("Grain", "#141517"), "rubber": ("Grain", "#0f1011"), "hood": ("Cloth", "#17181a"),
    "leather": ("Grain", "#2f2c2b"), "seat": ("Cloth", "#4c5566"), "piping": ("Grain", "#b98f2c"), "belt": ("Cloth", "#202226"),
    "carpet": ("Cloth", "#393b41"), "mat": ("Grain", "#1b1c1e"), "grip": ("Grain", "#1a1b1d"), "red": ("Grain", "#a3201a"),
    "yellow": ("Grain", "#c79a1e"), "key": ("Grain", "#3b3e43"), "ivory": ("Grain", "#c9c6bd"),
    "steel": ("Metal", "#9a9da3"), "bolt": ("Metal", "#5f6267"), "alu": ("Metal", "#b9bcc0"),
    "keys": ("Keys", "#ffffff"), "pfd": ("ScreenP", "#ffffff"), "mfd": ("ScreenC", "#ffffff"), "glass": ("Glass", "#ffffff"),
}
MATERIALS = {
    "Grain": dict(name="Grain"), "Cloth": dict(name="Cloth"), "Metal": dict(name="Metal"), "Keys": dict(name="Keys"),
    "ScreenP": dict(name="ScreenP"), "ScreenC": dict(name="ScreenC"), "Glass": dict(name="Glass"),
}
# The picture with the dials' faces, the plates' marks and the lamps, in sixteenths of its side: x, y (from the top), w, h.
ATLAS = {
    "speed": (0, 0, 4, 4), "height": (4, 0, 4, 4), "climb": (8, 0, 4, 4), "rotor": (12, 0, 4, 4),
    "power": (0, 4, 4, 4), "fuel": (4, 4, 4, 4), "radio": (8, 4, 8, 2), "radio2": (8, 6, 8, 2),
    "keypad": (0, 8, 8, 4), "engines": (8, 8, 8, 4), "overhead": (0, 12, 8, 4), "lights": (8, 12, 8, 1), "card": (8, 13, 8, 1),
    "white": (8, 14, 1, 1), "amber": (9, 14, 1, 1), "red": (10, 14, 1, 1), "green": (11, 14, 1, 1), "lamp": (12, 14, 1, 1),
    "glyphs": (8, 15, 8, 1),
}


def srgb(h):
    return hp.srgb(h)


class Part(hp.Builder):
    """A builder whose faces carry a palette name and, where one is given, the picture's place at their corners."""

    def __init__(self, name):
        super().__init__(name, None)
        self.mats = list(PALETTE)
        self.uv = self.bm.loops.layers.uv.new("uv")
        self.fixed = self.bm.faces.layers.int.new("fixed")

    def picture(self, M, x0, y0, x1, y1, z, mat, cell=None, nx=1, ny=1):
        """A flat piece of a picture on the plane z of `M` (facing its +z): `cell` of the atlas, or a whole screen."""
        u0, v0, u1, v1 = cell_uv(cell) if cell else (0, 0, 1, 1)
        pts = [[self.v(M @ Vector((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, z))) for i in range(nx + 1)] for j in range(ny + 1)]
        n = M.to_3x3() @ Vector((0, 0, 1))
        for j in range(ny):
            for i in range(nx):
                f = self.face((pts[j][i], pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]), mat, n)
                f[self.fixed] = 1
                spot = {pts[jj][ii]: (u0 + (u1 - u0) * ii / nx, v0 + (v1 - v0) * jj / ny) for jj in (j, j + 1) for ii in (i, i + 1)}
                for lp in f.loops:
                    lp[self.uv].uv = spot[lp.vert]

    def pin(self, faces, uv):
        """Every corner of `faces` at one spot of the picture (a lamp, a needle)."""
        for f in faces:
            f[self.fixed] = 1
            for lp in f.loops:
                lp[self.uv].uv = uv


def cell_uv(name, inset=0.0):
    x, y, w, h = ATLAS[name]
    return (x + inset) / 16, 1 - (y + h - inset) / 16, (x + w - inset) / 16, 1 - (y + inset) / 16


def mid_uv(name):
    a, b, c, d = cell_uv(name)
    return (a + c) / 2, (b + d) / 2


def pinned(P, name, build):
    """What `build` adds to P, coloured from one spot of the picture."""
    had = set(P.bm.faces)
    build()
    P.pin([f for f in P.bm.faces if f not in had], mid_uv(name))


def rounded(w, h, r, n=5):
    return hp.rounded_rect(-w / 2, w / 2, -h / 2, h / 2, r, n)


def plate(P, mat, M, outline, t, bevel=0.003, rings=3, back=False):
    """A plate of thickness t with rounded edges on the plane z = 0 of `M`, its face at z = t; its face has points inside
    it too (`rings`), so the light on it can change across it."""
    c = Vector((sum(p[0] for p in outline) / len(outline), sum(p[1] for p in outline) / len(outline)))
    sizes = [max(abs(p[0] - c.x) for p in outline), max(abs(p[1] - c.y) for p in outline)]

    def loop(inset, z):
        kx, ky = 1 - inset / sizes[0], 1 - inset / sizes[1]
        return [P.v(M @ Vector((c.x + (x - c.x) * kx, c.y + (y - c.y) * ky, z))) for x, y in outline]

    b = min(bevel, t * 0.9)
    rows = [loop(0, 0), loop(0, t - b), loop(b * 0.3, t - b * 0.3), loop(b, t)]
    R = M.to_3x3()
    o = M @ Vector((c.x, c.y, 0))
    nz = R @ Vector((0, 0, 1))
    P.grid(rows, lambda i, j: mat, closed=True, hint_of=lambda i, j, q: (q - o) - nz * ((q - o).dot(nz)) * 0.2 + nz * (0.004 if i else 0))
    last = rows[-1]
    for k in range(1, rings):
        s = 1 - k / rings
        nxt = [P.v(M @ Vector((c.x + (x - c.x) * (1 - b / sizes[0]) * s, c.y + (y - c.y) * (1 - b / sizes[1]) * s, t))) for x, y in outline]
        P.grid([last, nxt], lambda i, j: mat, closed=True, hint_of=lambda i, j, q: nz)
        last = nxt
    mid = P.v(M @ Vector((c.x, c.y, t)))
    for i in range(len(last)):
        P.face((last[i], last[(i + 1) % len(last)], mid), mat, nz)
    if back:
        P.face(rows[0], mat, -nz)


def sweep(P, loop, profile, mats, closed=True):
    """A moulding along `loop`, a list of (point, sideways, inward), all in the game's axes: `profile` gives how far it
    goes sideways and inward at each of its lines; mats[k] is the stuff between line k and k + 1."""
    rows = [[P.v(p + s * a + n * b) for p, s, n in loop] for a, b in profile]
    ca = sum(a for a, _ in profile) / len(profile)
    cb = min(b for _, b in profile) * 0.5 + sum(b for _, b in profile) / len(profile) * 0.3
    core = [p + s * ca + n * cb for p, s, n in loop]
    m = len(loop)
    P.grid(rows, lambda i, j: mats[i], closed=closed, hint_of=lambda i, j, c: c - (core[j] + core[(j + 1) % m]) / 2)


def even(points, step, closed=True):
    """A line through 3D points at even steps; each new point keeps what goes with it (a second vector, blended)."""
    pts = points + [points[0]] if closed else points
    lens = [(b[0] - a[0]).length for a, b in zip(pts, pts[1:])]
    total = sum(lens)
    n = max(8, round(total / step))
    out, k, acc = [], 0, 0.0
    for j in range(n if closed else n + 1):
        t = total * j / n
        while k < len(lens) - 1 and acc + lens[k] < t:
            acc += lens[k]
            k += 1
        q = min(1.0, max(0.0, (t - acc) / lens[k])) if lens[k] > 1e-9 else 0.0
        out.append((pts[k][0].lerp(pts[k + 1][0], q), pts[k][1].lerp(pts[k + 1][1], q).normalized()))
    return out


def thinned(pts, most=0.075, bend=0.09):
    """A closed line with fewer points where it runs straight: the next one after `bend` rad of turning or `most` m."""
    out, turned, went = [pts[0]], 0.0, 0.0
    m = len(pts)
    for i in range(1, m):
        a, b, c = pts[i - 1][0], pts[i][0], pts[(i + 1) % m][0]
        went += (b - a).length
        turned += (b - a).angle(c - b, 0.0)
        if turned > bend or went > most:
            out.append(pts[i])
            turned = went = 0.0
    return out


def cushion(P, M, w, h, t, insert, bolster=0.028, edge=0.045, seams=(), pads=("seat", "leather"), piped=True):
    """A stitched pad on the plane z = 0 of `M`: `insert` is half the width of its middle, `bolster` how much its sides
    stand out, `seams` the heights of the stitched lines across the middle. Returns its height at (x, y)."""
    def line(half, marks, step):
        vals = {-half, half, -half + 0.006, half - 0.006, -half + 0.024, half - 0.024}
        for m_ in marks:
            vals |= {m_ - 0.010, m_, m_ + 0.010} if step > 0.046 else {m_ - 0.010, m_ - 0.003, m_ + 0.003, m_ + 0.010}
        vals |= {-half + 2 * half * i / max(1, round(2 * half / step)) for i in range(1, round(2 * half / step))}
        vals = sorted(v for v in vals if -half <= v <= half)
        out = [vals[0]]
        for v in vals[1:]:
            if v - out[-1] > 0.0029:
                out.append(v)
        out[-1] = half
        return out

    def height(x, y):
        ex = hp.ease((w / 2 - abs(x)) / edge, 2.3)
        ey = hp.ease((h / 2 - abs(y)) / edge, 2.3)
        s = hp.smooth((abs(x) - insert) / 0.05)
        z = t + bolster * s + 0.006 * math.cos(math.pi * x / (2 * insert)) * (1 - s)
        z -= 0.0065 * math.exp(-(((abs(x) - insert) / 0.0055) ** 2))
        if abs(x) < insert:
            for y0 in seams:
                z -= 0.005 * math.exp(-(((y - y0) / 0.0055) ** 2))
        return z * min(ex, ey) if min(ex, ey) < 1 else z

    xs, ys = line(w / 2, (-insert, insert), 0.045), line(h / 2, seams, 0.056)
    nz = M.to_3x3() @ Vector((0, 0, 1))
    o = M @ Vector((0, 0, -0.1))
    rows = [[P.v(M @ Vector((x, y, height(x, y)))) for x in xs] for y in ys]

    def stuff(i, j):
        x = abs((xs[j] + xs[j + 1]) / 2)
        if piped and abs(x - insert) < 0.0031 and abs((ys[i] + ys[i + 1]) / 2) < h / 2 - 0.02:
            return "piping"
        return pads[0] if x < insert else pads[1]

    P.grid(rows, stuff, closed=False, hint_of=lambda i, j, c: (c - o) * 0.3 + nz * 0.1)
    return height


def strap(P, pts, width, side_of, mat="belt", thick=0.0022):
    """A belt along points; side_of(i) is the direction across it at point i, and the belt's face looks along the third."""
    rows = []
    for i, p in enumerate(pts):
        s, up = side_of(i)
        rows.append([P.v(p + s * a * width / 2 + up * b) for a, b in ((-1, 0), (-0.96, thick), (0.96, thick), (1, 0))])
    P.grid(rows, lambda i, j: mat, closed=False, hint_of=lambda i, j, c: side_of(min(i, len(pts) - 1))[1])


# ---------------------------------------------------------------------------------------------------------------------

def build(H, out):
    """Everything, from tools/helicopter.py's own names `H` (its shell, its outlines, its sizes)."""

    FLOOR_Y, SEAT_Y, LINER = H["FLOOR_Y"], H["SEAT_Y"], H["LINER"]
    shell_x, shell_y, params, half_section, TOP = H["shell_x"], H["shell_y"], H["params"], H["half_section"], H["TOP"]
    REF, REF_TREE = H["REF"], H["REF_TREE"]
    BACK = 0.95
    SPLIT = 1.992  # the roof's cloth over this, the walls under it
    parts, moves = {}, {}  # each part of its own a mesh a material (the seats apart: under 65,536 corners a mesh keeps its lists small)

    # ---- The skin once more, cut along the panes, the doors and the roof's border.
    bm = REF.copy()
    H["cut_borders"](bm, glass_only=True)
    hp.bisect_polyline(bm, [(-1.60, SPLIT), (1.2, SPLIT)], lambda c: abs(c.x) > 0.2, closed=False)
    hp.bisect_polyline(bm, [(-3.3, FLOOR_Y + 0.004), (1.2, FLOOR_Y + 0.004)], lambda c: True, closed=False)
    hp.bisect_polyline(bm, [(BACK, 0.2), (BACK, 3.0)], lambda c: True, closed=False)
    bm.normal_update()

    def skin_normal(p):
        """The smooth skin's own direction at a point of it (game axes, outward)."""
        loc, _, idx, _ = REF_TREE.find_nearest(G(p), 0.2)
        f = REF.faces[idx]
        from mathutils.interpolate import poly_3d_calc
        w = poly_3d_calc([v.co for v in f.verts], loc)
        return ungame(sum((v.normal * k for v, k in zip(f.verts, w)), Vector()).normalized())

    normals = {v: skin_normal(ungame(v.co)) for v in bm.verts}
    is_glass = {}
    for f in bm.faces:
        c = ungame(f.calc_center_median())
        is_glass[f] = c.z < 0.93 and c.y > FLOOR_Y and H["shell_zone"](c, ungame(f.normal)) == "Glass"

    body = parts["Body"] = Part("Body")
    lining_n, pane_n = {}, {}  # the lining's corners keep the skin's own smooth directions
    glass = parts["Pane"] = Part("Pane")

    # How far up and round the nose a point of the middle line lies (m), for the way rain runs over the front panes.
    zs = across(H["Z_NOSE"] + 0.002, BACK, 900)
    run, acc = [0.0], 0.0
    for a, b in zip(zs, zs[1:]):
        acc += math.hypot(b - a, params(b)[1] - params(a)[1])
        run.append(acc)

    def along(z):
        return float(np.interp(z, zs, run))

    inner = {}
    for f in bm.faces:
        c = ungame(f.calc_center_median())
        if c.z > BACK or c.y < FLOOR_Y:
            continue
        if is_glass[f]:
            vs = [glass.v(ungame(v.co) - normals[v] * 0.004) for v in reversed(f.verts)]
            pane_n.update({g: -normals[v] for g, v in zip(vs, reversed(f.verts))})
            nf = glass.bm.faces.new(vs)
            nf.material_index = glass.mat_index("glass")
            nf[glass.fixed] = 2
            front = c.z < -1.5 and (H["inside"]((c.z, c.y), H["WS_OUT"]) or H["inside"]((c.z, c.y), H["CH_OUT"]))
            for lp in nf.loops:
                p = ungame(lp.vert.co)
                # Front panes: across, and up the glass from the nose (over 8 m further along, to tell them apart); side
                # panes: back along the machine, and up.
                lp[glass.uv].uv = (p.x, 8 + along(p.z) + (p.y - params(p.z)[1]) * 0.35) if front else (p.z + (0 if p.x > 0 else 4), p.y)
            continue
        for v in f.verts:
            if v not in inner:
                inner[v] = body.v(ungame(v.co) - normals[v] * LINER)
                lining_n[inner[v]] = -normals[v]
        nf = body.bm.faces.new([inner[v] for v in reversed(f.verts)])
        top = c.y > SPLIT or (c.z < -1.5 and c.y > 1.9)
        nf.material_index = body.mat_index("roof" if top else "wall" if c.y > 1.30 else "door")

    # ---- The panes' frames: a rubber lip on the glass, then a moulding with thickness out over the lining.
    borders = {}
    for e in bm.edges:
        if len(e.link_faces) != 2 or is_glass[e.link_faces[0]] == is_glass[e.link_faces[1]]:
            continue
        for v in e.verts:
            borders.setdefault(v, []).append(e)
    seen = set()
    loops = []
    for start in borders:
        if start in seen:
            continue
        ring, v, came = [], start, None
        while v is not None and v not in seen:
            seen.add(v)
            ring.append(v)
            nxt = [e for e in borders[v] if e is not came]
            v2 = None
            for e in nxt:
                o = e.other_vert(v)
                if o not in seen:
                    v2, came = o, e
                    break
            v = v2
        if len(ring) > 7:
            loops.append(ring)
    # Its reveal stands a little over the glass, so that the lining's cut edge never shows beside it as a pale thread.
    FRAME = [(-0.007, 0.003), (-0.0125, 0.007), (-0.011, 0.013), (-0.0055, 0.016), (-0.005, 0.034), (0.001, 0.041), (0.012, 0.0445), (0.022, 0.044), (0.030, 0.040), (0.0345, 0.034), (0.0355, 0.026)]
    FRAME_MATS = ["rubber", "rubber", "rubber", "rubber"] + ["frame"] * 6
    for ring in loops:
        pts = even([(ungame(v.co), normals[v]) for v in ring], 0.012)
        for _ in range(14):  # the cut's corners are a few straight pieces: rounded, back on the skin after
            pts = [(pts[i - 1][0] * 0.25 + p * 0.5 + pts[(i + 1) % len(pts)][0] * 0.25, m) for i, (p, m) in enumerate(pts)]
        pts = thinned(pts)
        pts = [(ungame(REF_TREE.find_nearest(G(p), 0.2)[0]), m) for p, m in pts]
        n = len(pts)
        c = sum((p for p, _ in pts), Vector()) / n
        line = []
        for i, (p, nn) in enumerate(pts):
            t = (pts[(i + 1) % n][0] - pts[i - 1][0]).normalized()
            s = t.cross(nn).normalized()
            line.append([p, s, -nn])
        # Sideways is away from the glass: settled for the whole loop by most of its points.
        if sum(1 for p, s, _ in line if s.dot(p - c) > 0) < n / 2:
            for q in line:
                q[1] = -q[1]
        for _ in range(2):  # round the corners' directions off, so the mouldings turn them without a crease
            line = [[p, (line[i - 1][1] + s * 2 + line[(i + 1) % n][1]).normalized(), m] for i, (p, s, m) in enumerate(line)]
        sweep(body, line, FRAME, FRAME_MATS)
    print(f"helicopter cabin: {len(loops)} panes framed")

    # The windscreen's middle post: one beam from the nose's rim up into the roof.
    post = []
    pz = [z for z in across(-2.93, -1.545, 34)]
    for z in pz:
        p = Vector((0, TOP(z) if z > H["Z_J"] else params(z)[1], z))
        d = 0.01
        t = Vector((0, params(z + d)[1] - params(z - d)[1], 2 * d)).normalized()
        post.append((p, Vector((1, 0, 0)), Vector((0, -t.z, t.y))))
    BEAM = [(-0.036, 0.020), (-0.037, 0.046), (-0.030, 0.060), (-0.016, 0.0665), (0.0, 0.068), (0.016, 0.0665), (0.030, 0.060), (0.037, 0.046), (0.036, 0.020)]
    sweep(body, post, BEAM, ["frame"] * 8, closed=False)

    # ---- Where things on the walls go: a frame of reference on the lining at (z, y) of side s.
    def on_wall(z, y, s, lift=0.0):
        e = 0.02
        p = Vector((s * shell_x(z, y), y, z))
        n = -skin_normal(p)
        o = p + n * (LINER + lift)
        yd = Vector((0, 1, 0))
        xd = yd.cross(n)  # x along the machine, z to the inside
        return basis(o, xd, yd - n * yd.dot(n)) if e else None

    # ---- The doors' seals, seen on the lining as a rubber line round each door; the roof's edge as a slim rail.
    for poly in (H["FD"], H["SD"]):
        for s in (-1, 1):
            pts = []
            for (z0, y0), (z1, y1) in zip(poly, poly[1:] + poly[:1]):
                k = max(1, round(math.hypot(z1 - z0, y1 - y0) / 0.015))
                pts += [(z0 + (z1 - z0) * i / k, y0 + (y1 - y0) * i / k) for i in range(k)]
            for _ in range(60):  # its corners round, as a rubber seal lies
                pts = [((pts[i - 1][0] + 2 * p[0] + pts[(i + 1) % len(pts)][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[(i + 1) % len(pts)][1]) / 4) for i, p in enumerate(pts)]
            pts = [(p.x, p.y) for p, _ in thinned([(Vector((z, y, 0)), None) for z, y in pts], 0.09, 0.14)]
            line = []
            m = len(pts)
            for i, (z, y) in enumerate(pts):
                y = min(y, params(z)[1] - 0.03)
                p = Vector((s * shell_x(z, y), y, z))
                line.append((p, -skin_normal(p)))
            tri = []
            for i, (p, n) in enumerate(line):
                t = (line[(i + 1) % m][0] - line[i - 1][0]).normalized()
                tri.append((p + n * LINER, t.cross(n).normalized(), n))
            sweep(body, tri, [(-0.005, -0.002), (-0.0035, 0.003), (0.0, 0.004), (0.0035, 0.003), (0.005, -0.002)], ["frame"] * 4)
    for s in (-1, 1):
        line = []
        for z in across(-1.50, BACK - 0.01, 40):
            p = Vector((s * shell_x(z, SPLIT), SPLIT, z))
            n = -skin_normal(p)
            line.append((p + n * LINER, n.cross(Vector((0, 0, 1))).normalized() * 1.0, n))
        sweep(body, line, [(-0.013, -0.002), (-0.011, 0.007), (0.0, 0.010), (0.011, 0.007), (0.013, -0.002)], ["frame"] * 4, closed=False)
    # Seams over the headlining, as cloth is laid in lengths.
    for z in (-0.93, -0.30, 0.33):
        half = [(x, y) for x, y in half_section(z, 60) if y > SPLIT + 0.012]
        full = [(-x, y) for x, y in half] + [(x, y) for x, y in reversed(half[:-1])]
        pts = []
        for x, y in full:
            p = Vector((x, y, z))
            n = -skin_normal(p)
            pts.append((p + n * LINER, Vector((0, 0, 1)), n))
        # (Its edges stand just clear of the lining: one behind it would see the sky, and shine.)
        sweep(body, pts, [(-0.006, 0.0015), (-0.0025, 0.005), (0.0025, 0.005), (0.006, 0.0015)], ["roof"] * 3, closed=False)

    # ---- Floor, the bulkhead behind the rear seats.
    fz = across(-2.62, BACK, 44)
    rows = []
    for z in fz:
        y = max(FLOOR_Y, params(z)[0] + 0.07)
        xh = shell_x(z, y + 0.03) - LINER - 0.004
        rows.append([body.v((x, y, z)) for x in across(-xh, xh, 18)])
    body.grid(rows, lambda i, j: "carpet", closed=False, hint_of=lambda i, j, c: Vector((0, 1, 0)))
    wall = []
    for j in range(13):
        y = FLOOR_Y + (params(BACK)[1] - LINER - 0.004 - FLOOR_Y) * j / 12
        xh = max(0.02, shell_x(BACK, y + (0.0 if j < 12 else -0.012)) - LINER)
        wall.append([body.v((x, y, BACK - 0.002)) for x in across(-xh, xh, 14)])
    body.grid(wall, lambda i, j: "carpet" if i < 6 else "wall", closed=False, hint_of=lambda i, j, c: Vector((0, 0, -1)))
    for x in (-0.37, 0.37):  # rubber mats with a rim and ribs before the front seats
        M = place(x, FLOOR_Y + 0.001, -1.86, rx=-90)
        plate(body, "mat", M, rounded(0.40, 0.62, 0.03), 0.009, 0.004, rings=4)
        for k in range(15):
            rbox(body, "mat", (0.34, 0.012, 0.007), 0.0025, M @ place(0, -0.26 + k * 0.037, 0.0105), segs=1)
        plate(body, "alu", place(x, FLOOR_Y + 0.011, -2.03, rx=-90), rounded(0.30, 0.10, 0.012), 0.003, 0.001, rings=2)

    count = [len(body.bm.faces)]
    for job in (lambda: seats(parts.setdefault("Seats", Part("Seats")), H), lambda: walls(body, H, on_wall), lambda: ceiling(body, H, skin_normal), lambda: dash(body, parts, moves, H), lambda: controls(parts, moves, H)):
        job()
        count.append(len(body.bm.faces))
    print("helicopter cabin: faces of the lining, seats, walls, ceiling, panel and console, controls: " + ", ".join(str(b - a) for a, b in zip([0] + count, count)))

    # ---- Corners, their directions, the light on them; the file.
    arrays = {}
    for name, P in parts.items():
        arrays.update(corners(name, P, {"Body": lining_n, "Pane": pane_n}.get(name, {})))
    light(arrays) if not H.get("QUICK") else None
    write(out, arrays, moves, H)


def seats(P, H):
    """Six seats: a stitched middle between bolsters, a headrest on two posts, a four-point harness with its buckle."""
    SEAT_Y, FLOOR_Y = H["SEAT_Y"], H["FLOOR_Y"]
    for name, x, zh, aft in H["SEATS"]:
        s = -1 if aft else 1
        A = place(x, 0, zh, ry=180 if aft else 0)
        front = not aft and zh < -1
        R = A.to_3x3()
        # The seat itself.
        Mc = A @ place(0, SEAT_Y - 0.128, -0.095, rx=-86)
        hc = cushion(P, Mc, 0.49, 0.50, 0.066, 0.135, bolster=0.02, seams=(-0.12, -0.02, 0.08))
        plate(P, "panel", A @ place(0, SEAT_Y - 0.165, -0.095, rx=-86), rounded(0.475, 0.485, 0.05), 0.040, 0.006, rings=2)
        # The back, leaning 12 degrees.
        c, n = math.cos(math.radians(12)), math.sin(math.radians(12))
        up = R @ Vector((0, c, n))
        Mb = basis(A @ Vector((0, SEAT_Y + 0.285, 0.172)), R @ Vector((-1, 0, 0)), up)
        hb = cushion(P, Mb, 0.485, 0.62, 0.045, 0.13, bolster=0.034, seams=(-0.17, -0.05, 0.07, 0.19))
        plate(P, "panel", Mb @ place(0, 0, 0.004, ry=180), rounded(0.475, 0.61, 0.06), 0.052, 0.022, rings=4)
        rbox(P, "door", (0.34, 0.24, 0.018), 0.008, Mb @ place(0, -0.12, -0.058), segs=2)  # the pocket on its back
        # The headrest.
        Mh = Mb @ place(0, 0.415, 0.006)
        cushion(P, Mh, 0.27, 0.19, 0.036, 0.075, bolster=0.012, edge=0.04)
        cushion(P, Mh @ place(0, 0, 0, ry=180), 0.27, 0.19, 0.030, 0.075, bolster=0.0, edge=0.05, pads=("leather", "leather"), piped=False)
        for sx in (-0.055, 0.055):
            tube(P, [Mb @ Vector((sx, 0.29, -0.012)), Mb @ Vector((sx, 0.37, -0.002))], 0.0065, 8, "steel", caps=False)
        # Its foot and, in front, the rails it slides on.
        rbox(P, "black", (0.36, SEAT_Y - 0.19 - FLOOR_Y, 0.34), 0.02, A @ place(0, (SEAT_Y - 0.19 + FLOOR_Y) / 2, -0.06), segs=2)
        if front:
            for sx in (-0.15, 0.15):
                rbox(P, "steel", (0.036, 0.022, 0.62), 0.004, A @ place(sx, FLOOR_Y + 0.012, -0.05), segs=1)
            tube(P, [A @ Vector((-0.14, FLOOR_Y + 0.05, -0.33)), A @ Vector((-0.14, FLOOR_Y + 0.045, -0.37)), A @ Vector((0.14, FLOOR_Y + 0.045, -0.37)), A @ Vector((0.14, FLOOR_Y + 0.05, -0.33))], 0.007, 8, "steel")
        # The harness: over the shoulders down the back, over the lap, all into a round buckle.
        buckle = Mc @ Vector((0, -0.13, hc(0, -0.13) + 0.014))
        for sx in (-1, 1):
            pts = [Mb @ Vector((sx * (0.062 - 0.012 * k / 9), 0.305 - 0.555 * k / 9, hb(0.06, 0.29 - 0.53 * k / 9) + 0.002)) for k in range(10)]
            pts.insert(0, Mb @ Vector((sx * 0.062, 0.318, 0.012)))
            pts += [pts[-1].lerp(buckle, 0.55) + (R @ Vector((0, 0.012, 0))), buckle + (R @ Vector((sx * 0.012, 0.001, 0.012)))]
            side = R @ Vector((-1, 0, 0))
            m = len(pts)

            def across_back(i, pts=pts, side=side, m=m):
                t = (pts[min(m - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
                return side, -t.cross(side).normalized() if (-t.cross(side)).dot(Mb.to_3x3() @ Vector((0, 0.3, 1))) > 0 else t.cross(side).normalized()

            strap(P, pts, 0.046, across_back)
            lap = [Mc @ Vector((sx * (0.246 - 0.236 * k / 7), -0.185 + 0.05 * k / 7, (hc(0.246 - 0.236 * k / 7, -0.15) if k else 0.02) + 0.003)) for k in range(8)]
            nrm = Mc.to_3x3() @ Vector((0, 0, 1))
            lengthwise = Mc.to_3x3() @ Vector((0, 1, 0))
            strap(P, lap, 0.046, lambda i: (lengthwise, nrm))
            for pp in (Mb @ Vector((sx * 0.054, 0.02, hb(0.054, 0.02) + 0.004)),):  # the strap's slide
                rbox(P, "steel", (0.054, 0.030, 0.005), 0.0015, basis(pp, Mb.to_3x3() @ Vector((1, 0, 0)), Mb.to_3x3() @ Vector((0, 1, 0))), segs=1)
        nrm = (Mc.to_3x3() @ Vector((0, 0, 1)))
        lathe(P, [(0.0, 0.021), (0.018, 0.021), (0.020, 0.018), (0.021, 0.014), (0.031, 0.013), (0.034, 0.010), (0.034, 0.0)][::-1], buckle - nrm * 0.004, nrm, 24, "steel")


def walls(P, H, on_wall):
    """The doors' insides: arm rests, handles, map pockets, latches."""
    for s in (-1, 1):
        # Front door: the rest and the pull in one, the latch, the pocket low down.
        M = on_wall(-1.30, 1.265, s)
        rbox(P, "panel", (0.40, 0.050, 0.062), 0.018, M @ place(0, 0, 0.022), segs=3)
        rbox(P, "leather", (0.34, 0.018, 0.054), 0.008, M @ place(0, 0.027, 0.024), segs=2)
        latch(P, on_wall(-1.62, 1.268, s), 1)
        M = on_wall(-1.24, 0.985, s)
        pocket(P, M, 0.30, 0.19)
        # Sliding door.
        M = on_wall(-0.36, 1.255, s)
        rbox(P, "panel", (0.62, 0.052, 0.058), 0.018, M @ place(0, 0, 0.020), segs=3)
        rbox(P, "leather", (0.54, 0.018, 0.050), 0.008, M @ place(0, 0.027, 0.022), segs=2)
        latch(P, on_wall(0.17, 1.25, s), -1)
        pocket(P, on_wall(-0.40, 0.985, s), 0.40, 0.19)
        # Grab handles over the doors.
        for z0, z1 in ((-1.48, -1.22), (-0.45, -0.15)):
            y = 2.035
            a, b = on_wall(z0, y, s), on_wall(z1, y, s)
            na, nb = (m.to_3x3() @ Vector((0, 0, 1)) for m in (a, b))
            pa, pb = a.translation, b.translation
            tube(P, [pa, pa + na * 0.032, pa + na * 0.044 + (pb - pa) * 0.09, pb + nb * 0.044 - (pb - pa) * 0.09, pb + nb * 0.032, pb], 0.0085, 10, "frame")
            for m in (a, b):
                plate(P, "frame", m, rounded(0.040, 0.030, 0.012), 0.008, 0.003, rings=1)


def latch(P, M, way):
    plate(P, "black", M, rounded(0.115, 0.050, 0.02), 0.007, 0.003, rings=2)
    lathe(P, [(0.017, 0.0), (0.017, 0.018), (0.014, 0.021), (0.0, 0.021)], M @ Vector((-0.028 * way, 0, 0.006)), M.to_3x3() @ Vector((0, 0, 1)), 18, "steel")
    rbox(P, "steel", (0.095, 0.017, 0.010), 0.004, M @ place(0.012 * way, 0.0, 0.031, rz=4 * way), segs=2)


def pocket(P, M, w, h):
    """A map pocket: a lip of its own standing off the wall, open at the top."""
    plate(P, "panel", M, rounded(w, h, 0.025), 0.004, 0.002, rings=2)
    rows = []
    for j in range(7):
        y = -h / 2 + 0.008 + (h - 0.03) * j / 6
        lift = 0.012 + 0.030 * math.sin(math.pi / 2 * min(1, (j + 0.4) / 5))
        rows.append([P.v(M @ Vector((x, y - 0.012 * math.cos(math.pi * x / w), 0.004 if abs(x) > w / 2 - 0.013 else lift))) for x in [-w / 2 + 0.012, -w / 2 + 0.018] + across(-w / 2 + 0.03, w / 2 - 0.03, 8) + [w / 2 - 0.018, w / 2 - 0.012]])
    nz = M.to_3x3() @ Vector((0, 0, 1))
    P.grid(rows, lambda i, j: "door", closed=False, hint_of=lambda i, j, c: nz)
    tube(P, [v_ for v_ in (ungame(v.co) for v in rows[-1])], 0.004, 6, "black")


def vent(P, M, r):
    nz = M.to_3x3() @ Vector((0, 0, 1))
    o = M.translation
    lathe(P, [(r * 1.32, 0.0), (r * 1.32, 0.005), (r * 1.2, 0.009), (r * 1.02, 0.009), (r * 0.98, 0.002)], o, nz, 24, "black")
    lathe(P, [(r * 0.98, 0.001), (r * 0.9, 0.010), (r * 0.66, 0.017), (r * 0.40, 0.019), (r * 0.34, 0.012), (0.0, 0.011)], o, nz, 20, "panel")


def ceiling(P, H, skin_normal):
    """The overhead panel between the pilots, the air duct down the middle of the cabin with its lamps and vents."""
    LINER = H["LINER"]
    TOP = H["TOP"]
    slope = math.degrees(math.atan2(TOP(-1.05) - TOP(-1.62), 0.57))
    M = place(0, TOP(-1.335) - LINER - 0.004, -1.335, rx=90 - slope)  # its face looks down, its y to the nose... and x to the left
    R = M.to_3x3()
    if (R @ Vector((0, 0, 1))).y > 0:
        M = M @ Matrix.Rotation(math.pi, 4, "X")
    plate(P, "panel", M, rounded(0.36, 0.56, 0.035), 0.034, 0.010, rings=5)
    F = M @ place(0, 0, 0.034)
    P.picture(F, -0.16, -0.135, 0.16, 0.125, 0.0008, "keys", "overhead", 4, 4)
    for r in range(3):  # toggles
        for k in range(8):
            toggle(P, F, -0.135 + k * 0.0386, 0.095 - r * 0.048, 1 if (k * 5 + r * 3) % 4 else -1, 0.8)
    for r in range(2):  # breakers
        for k in range(10):
            p = F @ Vector((-0.1395 + k * 0.031, -0.062 - r * 0.038, 0))
            nz = F.to_3x3() @ Vector((0, 0, 1))
            lathe(P, [(0.0075, 0.0), (0.0075, 0.003), (0.0052, 0.003), (0.0052, 0.010), (0.0045, 0.0112), (0.0, 0.0112)], p, nz, 12, "black")
            lathe(P, [(0.0028, 0.0), (0.0028, 0.0121), (0.0, 0.0121)], p, nz, 8, "ivory")
    nz = F.to_3x3() @ Vector((0, 0, 1))
    for x in (-0.105, 0.105):  # map lamps
        p = F @ Vector((x, 0.205, 0))
        lathe(P, [(0.030, 0.0), (0.030, 0.010), (0.026, 0.016), (0.020, 0.017), (0.018, 0.012)], p, nz, 24, "black")
        pinned(P, "lamp", lambda: lathe(P, [(0.018, 0.0118), (0.009, 0.0135), (0.0, 0.014)], p, nz, 16, "keys"))
    p = F @ Vector((0, 0.205, 0.006))  # the rotor brake
    ydir = F.to_3x3() @ Vector((0, 1, 0))
    plate(P, "black", F @ place(0, 0.205, 0), rounded(0.055, 0.10, 0.012), 0.006, 0.002, rings=2)
    tube(P, [p, p + nz * 0.028 + ydir * 0.01, p + nz * 0.040 + ydir * 0.05, p + nz * 0.040 + ydir * 0.085], 0.007, 10, "steel")
    tube(P, [p + nz * 0.040 + ydir * 0.052, p + nz * 0.040 + ydir * 0.095], 0.0125, 14, "red")
    # The duct.
    line = []
    for z in across(-0.86, 0.72, 26):
        line.append((Vector((0, TOP(z) - LINER - 0.002, z)), Vector((1, 0, 0)), Vector((0, -1, 0))))
    prof = [(-0.17, -0.02), (-0.168, 0.012), (-0.155, 0.026), (-0.13, 0.031), (-0.05, 0.034), (0.05, 0.034), (0.13, 0.031), (0.155, 0.026), (0.168, 0.012), (0.17, -0.02)]
    sweep(P, line, prof, ["frame", "wall", "wall", "wall", "wall", "wall", "wall", "wall", "frame"], closed=False)
    for z, e in ((-0.86, -1), (0.72, 1)):
        vs = [P.v((a, TOP(z) - LINER - 0.002 - b, z)) for a, b in prof]
        P.face(vs, "wall", Vector((0, 0, e)))
    for z in (-0.60, 0.42):  # two lamps
        y = TOP(z) - LINER - 0.036
        Md = basis(Vector((0, y, z)), (1, 0, 0), (0, 0, -1))
        if (Md.to_3x3() @ Vector((0, 0, 1))).y > 0:
            Md = basis(Vector((0, y, z)), (1, 0, 0), (0, 0, 1))
        plate(P, "frame", Md, rounded(0.20, 0.085, 0.03), 0.006, 0.003, rings=1)
        P.picture(Md, -0.080, -0.026, 0.080, 0.026, 0.0068, "keys", "lamp", 2, 1)
        for x in (-0.10, 0.10):
            vent(P, Md @ place(x, 0.10 if z < 0 else -0.10, -0.002), 0.021)
            vent(P, Md @ place(x, 0.17 if z < 0 else -0.17, -0.002), 0.021)


def toggle(P, F, x, y, up, k=1.0):
    """A switch: a nut on the plate and its little bat, up or down."""
    nz = F.to_3x3() @ Vector((0, 0, 1))
    ny = F.to_3x3() @ Vector((0, 1, 0))
    p = F @ Vector((x, y, 0))
    lathe(P, [(0.0078 * k, 0.0), (0.0078 * k, 0.003 * k), (0.0058 * k, 0.0045 * k), (0.0045 * k, 0.0075 * k), (0.0, 0.0075 * k)], p, nz, 10, "bolt")
    d = (nz + ny * 0.42 * up).normalized()
    tube(P, [p + d * 0.004 * k, p + d * 0.016 * k, p + d * 0.022 * k], 0.003 * k, 8, "steel", radius_of=lambda u: (0.0022 + 0.0016 * u) * k)


def knob(P, F, x, y, r, h, tall=0.0):
    """A turning knob with a ribbed side and a white line; `tall`: a smaller one on top of it."""
    nz = F.to_3x3() @ Vector((0, 0, 1))
    e1 = F.to_3x3() @ Vector((1, 0, 0))
    e2 = F.to_3x3() @ Vector((0, 1, 0))
    p = F @ Vector((x, y, 0))
    lathe(P, [(r * 1.15, 0.0), (r * 1.15, 0.002), (r * 1.02, 0.003)], p, nz, 20, "black")
    n = 36
    rows = [[P.v(p + nz * t + (e1 * math.cos(2 * math.pi * i / n) + e2 * math.sin(2 * math.pi * i / n)) * rr * (0.94 if i % 3 == 0 and ribs else 1.0)) for i in range(n)]
            for rr, t, ribs in ((r, 0.002, True), (r * 0.97, h - 0.002, True), (r * 0.88, h, False))]
    P.grid(rows, lambda i, j: "key", closed=True, hint_of=lambda i, j, c: (c - p) - nz * (c - p).dot(nz) + nz * 0.002)
    P.face(rows[-1], "key", nz)
    rbox(P, "ivory", (0.0016, r * 0.8, 0.0012), 0, F @ place(x, y + r * 0.45, h), segs=1)
    if tall:
        lathe(P, [(r * 0.55, h), (r * 0.52, h + tall - 0.001), (r * 0.44, h + tall), (0.0, h + tall)], p, nz, 18, "panel")


def screws(P, M, w, h, r=0.0032):
    nz = M.to_3x3() @ Vector((0, 0, 1))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p = M @ Vector((sx * w / 2, sy * h / 2, 0))
            lathe(P, [(r, 0.0), (r, 0.0009), (r * 0.7, 0.0015), (0.0, 0.0015)], p, nz, 10, "bolt")


def dash(P, parts, moves, H):
    """The instrument panel with its screens and dials, the glareshield over it, the console between the pilots."""
    FLOOR_Y = H["FLOOR_Y"]
    PANEL = place(0, 1.25, -2.10, rx=-18)
    face = PANEL @ place(0, 0, 0.0)
    nz = PANEL.to_3x3() @ Vector((0, 0, 1))
    # The board and the box behind it.
    plate(P, "panel", PANEL @ place(0, 0.0, -0.05), rounded(1.13, 0.41, 0.055, 7), 0.05, 0.010, rings=9)
    plate(P, "black", PANEL @ place(0, 0.0, -0.05, ry=180), rounded(1.12, 0.40, 0.055, 7), 0.10, 0.03, rings=3)
    # The nose's box behind it, under the glareshield, down to the floor.
    rows = []
    for k in range(9):
        t = k / 8
        z = -2.20 - 0.72 * t
        w = 0.27 - 0.11 * t
        y1, y0 = 1.42 - 0.13 * t, max(0.76, H["params"](z)[0] + 0.08)
        rows.append([P.v((x, y, z)) for x, y in [(px, (y0 + y1) / 2 + py) for px, py in rounded(2 * w, y1 - y0, 0.05, 4)]])
    P.grid(rows, lambda i, j: "black", closed=True, hint_of=lambda i, j, c: Vector((c.x, (c.y - 1.1) * 0.6, 0)))

    # The glareshield: one padded sheet from its rolled lip over the panel forward to the windscreen's foot.
    def lip(x):
        return -2.050 - 0.075 * (abs(x) / 0.58) ** 2.6

    us = across(-1, 1, 36)
    rows = []
    along = [(-0.004, -0.032), (-0.0005, -0.022), (0.003, -0.012), (0.002, -0.004), (-0.006, 0.0015), (-0.020, 0.003)]
    for dz, dy in along:  # round the lip: from under it over its edge
        rows.append([P.v((u * 0.585, 1.488 + dy - 0.018 * abs(u) ** 3, lip(u * 0.585) + dz)) for u in us])
    for k in range(1, 13):
        t = k / 12
        row = []
        for u in us:
            w = 0.585 + (0.30 - 0.585) * hp.smooth(t) ** 1.0
            z = (lip(u * 0.585) - 0.020) * (1 - t) + (-2.93 + 0.10 * u * u) * t
            y = 1.491 - 0.018 * abs(u) ** 3 * (1 - t) - 0.125 * t ** 1.35 - 0.020 * abs(u) ** 4
            row.append(P.v((u * w, y, z)))
        rows.append(row)
    P.grid(rows, lambda i, j: "hood", closed=False, hint_of=lambda i, j, c: Vector((0, 0.2, 1)) if i < 3 else Vector((0, 1, 0)))
    under = [[P.v((u * 0.583, 1.456 - 0.018 * abs(u) ** 3 + dy, lip(u * 0.585) + dz)) for u in us] for dz, dy in ((-0.004, 0.0), (-0.05, 0.004), (-0.13, 0.008))]
    P.grid(under, lambda i, j: "black", closed=False, hint_of=lambda i, j, c: Vector((0, -1, 0)))
    for s in (-1, 1):  # its ends, turned down over the panel's sides
        side = [[r[0 if s < 0 else -1] for r in rows[5:]]]
        side.append([P.v(ungame(v.co) + Vector((-s * 0.012, -0.045 * (1 - i / len(side[0])) - 0.012, 0))) for i, v in enumerate(side[0])])
        P.grid(side, lambda i, j: "hood", closed=False, hint_of=lambda i, j, c, s=s: Vector((s, 0, 0)))
    line = [Vector((u * 0.565, 1.4925 - 0.018 * abs(u) ** 3, lip(u * 0.585) - 0.034)) for u in us]  # the stitched seam behind the lip
    tube(P, line, 0.0017, 6, "piping", caps=False)

    # The screens: a black surround with keys along its foot, the glass a little sunk in it.
    def screen(cx, cy, w, h, mat, name):
        M = PANEL @ place(cx, cy, 0)
        plate_ring(P, "black", M, w + 0.034, h + 0.046, w, h, 0.012, 0.012, cy_in=0.006)
        P.picture(M @ place(0, 0.006, 0), -w / 2, -h / 2, w / 2, h / 2, 0.007, mat, None, 3, 4)
        n = 6
        for k in range(n):
            rbox(P, "key", (0.018, 0.0085, 0.006), 0.002, M @ place(-w / 2 + w * (k + 0.5) / n, -h / 2 - 0.0085, 0.013), segs=1)
        screws(P, M @ place(0, 0, 0.012), w + 0.022, h + 0.034, 0.0026)

    screen(0.362, 0.006, 0.186, 0.236, "pfd", "p")
    screen(-0.362, 0.006, 0.186, 0.236, "pfd", "c")
    screen(0.0, 0.006, 0.262, 0.236, "mfd", "m")

    # Six round instruments, three on each side of the middle screen.
    R = 0.0385
    for cx, names in ((0.2065, ("speed", "height", "climb")), (-0.2065, ("rotor", "power", "fuel"))):
        for k, name in enumerate(names):
            cy = 0.096 - k * 0.0925
            M = PANEL @ place(cx, cy, 0)
            plate(P, "black", M, rounded(0.086, 0.086, 0.014, 3), 0.003, 0.0012, rings=1)
            screws(P, M @ place(0, 0, 0.003), 0.070, 0.070, 0.0028)
            o = M.translation
            e1 = M.to_3x3() @ Vector((1, 0, 0))
            lathe(P, [(R + 0.0035, 0.003), (R + 0.0032, 0.010), (R + 0.0015, 0.0118), (R - 0.0005, 0.0112), (R - 0.0015, 0.0045)], o, nz, 40, "panel", e1=e1)
            # Its face, a disc of the picture.
            u0, v0, u1, v1 = cell_uv(name)
            c = P.v(o + nz * 0.0046)
            e2 = nz.cross(e1)
            rim = [P.v(o + nz * 0.0046 + (e1 * math.cos(2 * math.pi * i / 40) + e2 * math.sin(2 * math.pi * i / 40)) * (R - 0.001)) for i in range(40)]
            spot = {c: ((u0 + u1) / 2, (v0 + v1) / 2)}
            for i, v in enumerate(rim):
                spot[v] = ((u0 + u1) / 2 + (u1 - u0) / 2 * math.cos(2 * math.pi * i / 40), (v0 + v1) / 2 + (v1 - v0) / 2 * math.sin(2 * math.pi * i / 40))
            for i in range(40):
                f = P.face((c, rim[i], rim[(i + 1) % 40]), "keys", nz)
                f[P.fixed] = 1
                for lp in f.loops:
                    lp[P.uv].uv = spot[lp.vert]
            # Its hand, pointing up at rest.
            N = parts["Needle_" + name] = Part("Needle_" + name)

            def hand(N=N, M=M):
                a = [(-0.0012, -0.009), (0.0012, -0.009), (0.0015, 0.0), (0.0011, 0.026), (0.0, 0.0315), (-0.0011, 0.026), (-0.0015, 0.0)]
                lo = [N.v(M @ Vector((x, y, 0.0068))) for x, y in a]
                hi = [N.v(M @ Vector((x * 0.6, y, 0.0078))) for x, y in a]
                N.grid([lo, hi], lambda i, j: "keys", closed=True, hint_of=lambda i, j, q: q - M.translation - (M.to_3x3() @ Vector((0, 0.01, 0))))
                N.face(hi, "keys", nz)

            pinned(N, "white", hand)
            lathe(N, [(0.0046, 0.0062), (0.0046, 0.0086), (0.0038, 0.0094), (0.0, 0.0094)], o, nz, 14, "black")
            moves["Needle_" + name] = dict(at=o, axis=nz)
    # Small lamps in a row under the glareshield, switches and knobs along the foot.
    plate(P, "black", PANEL @ place(0, 0.158, 0), rounded(0.262, 0.026, 0.005, 2), 0.005, 0.0015, rings=1)
    P.picture(PANEL, -0.126, 0.1475, 0.126, 0.1685, 0.0056, "keys", "lights", 4, 1)
    for s in (-1, 1):
        M = PANEL @ place(s * 0.352, -0.172, 0)
        plate(P, "black", M, rounded(0.29, 0.044, 0.008, 3), 0.004, 0.0015, rings=2)
        F = M @ place(0, 0, 0.004)
        for k in range(5):
            toggle(P, F, -0.118 + k * 0.029, 0.0, 1 if (k + (s > 0)) % 3 else -1)
        knob(P, F, 0.052, 0, 0.0115, 0.014)
        knob(P, F, 0.090, 0, 0.0115, 0.014)
        knob(P, F, 0.124, 0, 0.0085, 0.012)
    M = PANEL @ place(0, -0.170, 0)
    plate(P, "black", M, rounded(0.30, 0.044, 0.008, 3), 0.004, 0.0015, rings=2)
    for k in range(8):  # keys with a lit sign each
        x = -0.119 + k * 0.034
        rbox(P, "key", (0.026, 0.026, 0.008), 0.003, M @ place(x, 0, 0.007), segs=2)
        a, b, c, d = cell_uv("glyphs")
        u0, u1 = a + (c - a) * k / 8, a + (c - a) * (k + 1) / 8
        F = M @ place(x, 0, 0.0113)
        had = set(P.bm.faces)
        P.picture(F, -0.0095, -0.0095, 0.0095, 0.0095, 0, "keys", "glyphs")
        for f in P.bm.faces:
            if f not in had:
                for lp in f.loops:
                    q = F.inverted() @ ungame(lp.vert.co)
                    lp[P.uv].uv = (u0 + (u1 - u0) * (q.x / 0.019 + 0.5), b + (d - b) * (q.y / 0.019 + 0.5))

    # The little compass on the glareshield: a turning card in a housing.
    o = Vector((0, 1.515, -2.225))
    plate(P, "black", basis(Vector((0, 1.478, -2.225)), (1, 0, 0), (0, 0, -1)), rounded(0.075, 0.070, 0.02, 3), 0.012, 0.004, rings=1)
    lathe(P, [(0.030, -0.028), (0.034, -0.022), (0.034, -0.0125)], o, Vector((0, 1, 0)), 28, "black")
    lathe(P, [(0.034, 0.0125), (0.034, 0.018), (0.027, 0.028), (0.012, 0.034), (0.0, 0.035)], o, Vector((0, 1, 0)), 28, "black")
    n = 12
    back = [[P.v(o + Vector((0.034 * math.sin(a), t, -0.034 * math.cos(a)))) for a in across(-1.9, 1.9, n)] for t in (-0.0125, 0.0125)]
    P.grid(back, lambda i, j: "black", closed=False, hint_of=lambda i, j, c: c - o)
    rbox(P, "red", (0.0012, 0.025, 0.0012), 0, place(o.x, o.y, o.z + 0.0335), segs=1)
    C = parts["Card"] = Part("Card")
    u0, v0, u1, v1 = cell_uv("card")
    n = 40
    rows = [[C.v(o + Vector((0.0285 * math.sin(2 * math.pi * k / n), t, 0.0285 * math.cos(2 * math.pi * k / n)))) for k in range(n + 1)] for t in (-0.0115, 0.0115)]
    for k in range(n):
        f = C.face((rows[0][k], rows[0][k + 1], rows[1][k + 1], rows[1][k]), "keys", ungame(rows[0][k].co) - Vector((0, -0.0115, 0)) - o)
        f[C.fixed] = 1
        spot = {rows[j][i]: (u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * j) for j in (0, 1) for i in (k, k + 1)}
        for lp in f.loops:
            lp[C.uv].uv = spot[lp.vert]
    moves["Card"] = dict(at=o, axis=Vector((0, 1, 0)))

    # The console: its body down to the floor, its top sloping back to between the seats.
    M = place(0, 1.018, -1.79, rx=8.5)
    outline = rounded(0.255, 0.50, 0.03, 4)
    T = M @ place(0, 0, -0.03, rx=-90)
    plate(P, "panel", T, outline, 0.03, 0.009, rings=5)
    low = [P.v(T @ Vector((x, y, 0.001))) for x, y in outline]
    foot = [P.v((x * 0.92, FLOOR_Y, -1.79 - y * 0.98)) for x, y in outline]
    mid = [P.v(ungame(a.co).lerp(ungame(b.co), 0.5)) for a, b in zip(low, foot)]
    P.grid([low, mid, foot], lambda i, j: "panel", closed=True, hint_of=lambda i, j, c: Vector((c.x, 0, c.z + 1.79)))
    F = T @ place(0, 0, 0.03)

    def unit(y0, y1, cell=None):
        """A unit in the console from y0 to y1 (y to the nose): its plate, its marks, four screws."""
        U = F @ place(0, (y0 + y1) / 2, 0)
        d = y1 - y0 - 0.003
        plate(P, "black", U, rounded(0.212, d, 0.006, 2), 0.005, 0.0015, rings=2)
        screws(P, U @ place(0, 0, 0.005), 0.196, d - 0.014, 0.003)
        if cell:
            P.picture(U, -0.094, -d / 2 + 0.004, 0.094, d / 2 - 0.004, 0.0056, "keys", cell, 3, 2)
        return U @ place(0, 0, 0.005)

    for y, cell in ((0.198, "radio"), (0.138, "radio2")):
        U = unit(y - 0.029, y + 0.029, cell)
        knob(P, U, 0.074, 0.0, 0.0115, 0.013, 0.009)
        for k in range(5):
            rbox(P, "key", (0.013, 0.0095, 0.005), 0.0018, U @ place(-0.074 + k * 0.021, -0.0155, 0.0022), segs=1)
    U = unit(0.010, 0.106, "keypad")
    for r in range(4):
        for k in range(5):
            rbox(P, "key", (0.0165, 0.0125, 0.005), 0.0022, U @ place(-0.074 + k * 0.0215, 0.0315 - r * 0.0205, 0.002), segs=1)
    knob(P, U, 0.062, 0.018, 0.013, 0.014, 0.008)
    knob(P, U, 0.062, -0.022, 0.0095, 0.012)
    U = unit(-0.096, 0.007, "engines")
    for sx in (-0.045, 0.045):  # the two engines' switches, each under a guard
        for sy in (-1, 1):
            rbox(P, "yellow", (0.0025, 0.052, 0.020), 0.001, U @ place(sx + sy * 0.0135, 0.004, 0.010), segs=1)
        toggle(P, U, sx, 0.004, 1, 1.5)
        lathe(P, [(0.0068, 0), (0.0068, 0.004), (0.0058, 0.0048)], U @ Vector((sx, 0.041, 0)), U.to_3x3() @ Vector((0, 0, 1)), 14, "bolt")
        pinned(P, "green", lambda: lathe(P, [(0.0058, 0.0044), (0.003, 0.0058), (0.0, 0.006)], U @ Vector((sx, 0.041, 0)), U.to_3x3() @ Vector((0, 0, 1)), 12, "keys"))
    for k in range(4):
        toggle(P, U, -0.078 + k * 0.052, -0.037, -1 if k == 2 else 1)
    U = unit(-0.238, -0.099)
    rbox(P, "leather", (0.170, 0.110, 0.022), 0.009, U @ place(0, 0.0, 0.006), segs=3)  # an arm rest's pad at its end
    # A handheld radio in its clip and a folded map between the console and the seat: things of someone who flies.
    B = place(-0.142, 0.93, -1.70, rz=0)
    rbox(P, "black", (0.026, 0.115, 0.055), 0.006, B, segs=2)
    tube(P, [B @ Vector((0, 0.055, -0.014)), B @ Vector((0, 0.145, -0.016))], 0.0042, 8, "rubber")


def plate_ring(P, mat, M, w, h, wi, hi, r, t, cy_in=0.0):
    """A frame round an opening (wi by hi, `cy_in` higher than its middle), standing t off the plane, its inside sunk."""
    a = rounded(w, h, r, 4)
    ri = 0.004
    b = [(x, y + cy_in) for x, y in rounded(wi, hi, ri, 4)]
    e = 0.0025
    k = lambda pts, d, sx, sy, oy: [(x * (1 - d / sx), oy + (y - oy) * (1 - d / sy)) for x, y in pts]
    loops = [(a, 0.0), (a, t - e), (k(a, e * 0.4, w / 2, h / 2, 0), t - e * 0.35), (k(a, e, w / 2, h / 2, 0), t),
             (k(b, -e, wi / 2, hi / 2, cy_in), t), (b, t - e), (b, t - 0.006)]
    rows = [[P.v(M @ Vector((x, y, z))) for x, y in pts] for pts, z in loops]
    nz = M.to_3x3() @ Vector((0, 0, 1))
    o = M.translation
    P.grid(rows, lambda i, j: mat, closed=True, hint_of=lambda i, j, c: ((c - o) if i < 2 else -(c - o) if i > 4 else Vector()) + nz * 0.02)


def controls(parts, moves, H):
    """Both pilots' sticks and levers (one of each here, the pilot's: the game draws the other beside it) and the pedals."""
    FLOOR_Y = H["FLOOR_Y"]
    B = parts["Body"]
    CYC, GRIP = Vector((0.37, FLOOR_Y, -1.62)), Vector((0.376, 1.212, -1.628))
    COL, LGRIP = Vector((0.11, 0.98, -0.95)), Vector((0.11, 1.20, -1.48))
    for dx in (0, -0.74):  # the boots at the floor, pleated
        prof = [(0.082, 0.0), (0.080, 0.012)]
        for k in range(7):
            r = 0.066 - k * 0.0062
            prof += [(r, 0.018 + k * 0.017), (r - 0.010, 0.026 + k * 0.017)]
        lathe(B, prof, CYC + Vector((dx, 0.0, 0)), Vector((0, 1, 0)), 20, "leather")
        lathe(B, [(0.094, 0.0), (0.094, 0.004), (0.088, 0.006), (0.078, 0.006)], CYC + Vector((dx, 0.001, 0)), Vector((0, 1, 0)), 24, "alu")
        p = COL + Vector((dx, 0, 0))
        rbox(B, "panel", (0.060, p.y - 0.02 - FLOOR_Y, 0.13), 0.012, place(p.x, (p.y - 0.02 + FLOOR_Y) / 2, p.z + 0.01), segs=2)
        lathe(B, [(0.028, -0.034), (0.030, -0.030), (0.030, 0.030), (0.028, 0.034), (0.0, 0.034)], p, Vector((1, 0, 0)), 20, "black", cap0=True)

    C = parts["Cyclic"] = Part("Cyclic")
    foot = CYC + Vector((0, 0.06, 0))
    pts = hp_curve([foot, CYC + Vector((0, 0.17, -0.035)), CYC + Vector((0.002, 0.30, -0.048)), GRIP + Vector((-0.001, -0.115, 0.004)), GRIP + Vector((0, -0.055, 0.010))], 22)
    tube(C, pts, 0.0115, 12, "steel")
    ax = Vector((0, math.cos(math.radians(10)), -math.sin(math.radians(10))))
    e1 = Vector((1, 0, 0))
    # The grip: an oval handle swelling for each finger, a head with a hat switch and buttons, a guard at its foot.
    prof = [(0.0, -0.068), (0.0185, -0.068), (0.0205, -0.064), (0.0205, -0.059), (0.0165, -0.056), (0.0170, -0.045), (0.0185, -0.036), (0.0168, -0.026), (0.0182, -0.016),
            (0.0166, -0.006), (0.0180, 0.004), (0.0168, 0.014), (0.0185, 0.026), (0.0200, 0.034), (0.0205, 0.046), (0.0190, 0.056), (0.0140, 0.0625), (0.0, 0.065)]
    lathe(C, prof, GRIP, ax, 20, "grip", e1=e1, scale=(0.92, 1.18))
    M = basis(GRIP + ax * 0.054 + Vector((0, 0.002, 0.012)), (1, 0, 0), ax.cross(Vector((1, 0, 0))) * -1)
    head = GRIP + ax * 0.050
    fwd = ax.cross(e1).normalized()
    if fwd.z < 0:
        fwd = -fwd  # towards the pilot
    top = (ax * 0.75 + fwd * 0.66).normalized()
    p = head + fwd * 0.012 + ax * 0.004
    lathe(C, [(0.0072, 0.0), (0.0072, 0.010), (0.0048, 0.0125), (0.0050, 0.0165), (0.0, 0.0175)], p + e1 * 0.001, top, 14, "key", cap0=False)
    lathe(C, [(0.0042, 0.004), (0.0042, 0.013), (0.0034, 0.0145), (0.0, 0.0148)], p - e1 * 0.0125 + ax * -0.006, top, 12, "red")
    lathe(C, [(0.0042, 0.004), (0.0042, 0.012), (0.0034, 0.0135), (0.0, 0.0138)], p + e1 * 0.0130 + ax * -0.007, top, 12, "ivory")
    rbox(C, "key", (0.010, 0.022, 0.010), 0.003, basis(GRIP + ax * 0.030 - fwd * 0.024, e1, ax), segs=2)  # the trigger
    moves["Cyclic"] = dict(at=CYC, grip=GRIP, twin=-0.74)

    L = parts["Collective"] = Part("Collective")
    d = (LGRIP - COL).normalized()
    side = Vector((1, 0, 0))
    upw = side.cross(d).normalized()
    if upw.y < 0:
        upw = -upw
    tube(L, [COL, COL + d * 0.10, LGRIP - d * 0.075], 0.0125, 12, "steel")
    n = 30
    rows = [[L.v(LGRIP + d * t + (side * math.cos(2 * math.pi * k / n) + upw * math.sin(2 * math.pi * k / n)) * r * (0.955 if rib and k % 3 == 0 else 1)) for k in range(n)]
            for t, r, rib in ((-0.078, 0.0135, False), (-0.076, 0.0185, True), (0.030, 0.0185, True), (0.032, 0.0165, False))]
    L.grid(rows, lambda i, j: "grip", closed=True, hint_of=lambda i, j, c: c - (LGRIP + d * (c - LGRIP).dot(d)))
    M = basis(LGRIP + d * 0.064, side, upw)  # its head: a box of switches
    if (M.to_3x3() @ Vector((0, 0, 1))).dot(d) < 0:
        M = basis(LGRIP + d * 0.064, -side, upw)
    rbox(L, "grip", (0.050, 0.044, 0.066), 0.010, M, segs=3)
    F = basis(LGRIP + d * 0.064 + upw * 0.022, side, d)
    if (F.to_3x3() @ Vector((0, 0, 1))).dot(upw) < 0:
        F = basis(LGRIP + d * 0.064 + upw * 0.022, -side, d)
    toggle(L, F, -0.011, 0.012, 1, 0.9)
    toggle(L, F, 0.011, 0.012, 1, 0.9)
    lathe(L, [(0.0055, 0.0), (0.0055, 0.006), (0.0045, 0.0075), (0.0, 0.0078)], F @ Vector((0.0, -0.014, 0)), upw, 14, "red")
    moves["Collective"] = dict(at=COL, grip=LGRIP, twin=-0.74)

    # Pedals: each a ribbed tread on an arm from the floor; the two pilots' left ones move together, and the right ones.
    for name, xs in (("PedalL", (0.25, -0.49)), ("PedalR", (0.49, -0.25))):
        Q = parts[name] = Part(name)
        for x in xs:
            T = place(x, 0.862, -2.196, rx=-28)
            plate(Q, "alu", T @ place(0, 0, -0.012), rounded(0.088, 0.150, 0.014, 4), 0.012, 0.004, rings=2, back=True)
            for k in range(7):
                rbox(Q, "rubber", (0.076, 0.010, 0.006), 0.002, T @ place(0, -0.057 + k * 0.019, 0.002), segs=1)
            tube(Q, [Vector((x, 0.775, -2.255)), Vector((x, 0.80, -2.262)), T @ Vector((0, -0.02, -0.014))], 0.010, 10, "steel")
            tube(Q, [Vector((x - 0.036, 0.775, -2.255)), Vector((x + 0.036, 0.775, -2.255))], 0.013, 12, "bolt")
        moves[name] = dict(at=Vector((0, 0.775, -2.255)), axis=Vector((1, 0, 0)))
    for x in (0.25, 0.49, -0.25, -0.49):
        for s in (-1, 1):
            rbox(B, "bolt", (0.008, 0.075, 0.05), 0.003, place(x + s * 0.044, 0.765, -2.255), segs=1)


def hp_curve(pts, n):
    """A smooth line through points (Catmull-Rom), n steps in all."""
    P = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    m = len(pts) - 1
    for i in range(n + 1):
        t = m * i / n
        k = min(m - 1, int(t))
        u = t - k
        a, b, c, d = P[k], P[k + 1], P[k + 2], P[k + 3]
        out.append((b * 2 + (c - a) * u + (a * 2 - b * 5 + c * 4 - d) * u * u + (b * 3 - a - c * 3 + d) * u ** 3) * 0.5)
    return out


# ---------------------------------------------------------------------------------------------------------------------

def corners(name, P, own):
    """A part's triangles by material: places, directions (smooth over edges under 38 degrees), colours, grain."""
    bm = P.bm
    bm.normal_update()
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4], quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.normal_update()
    lim = math.cos(math.radians(38))
    names = list(PALETTE)
    got = {}
    area = {f: f.calc_area() for f in bm.faces}
    for f in bm.faces:
        if area[f] < 1e-10:
            continue
        look = names[f.material_index]
        mat, colour = PALETTE[look]
        rgb = [round(255 * c) for c in srgb(colour)]
        out = got.setdefault(mat, dict(P=[], N=[], T=[], C=[], F=[]))
        base = len(out["P"])
        fn = f.normal
        g = ungame(fn)
        ax = max(range(3), key=lambda i: abs(g[i]))
        for lp in f.loops:
            v = lp.vert
            n = own.get(v)
            if n is None:
                acc = Vector()
                for h in v.link_faces:
                    if h.normal.dot(fn) > lim:
                        acc += h.normal * area[h]
                n = ungame(acc.normalized() if acc.length > 1e-12 else fn)
            p = ungame(v.co)
            if f[P.fixed] == 1:
                t = lp[P.uv].uv * UV_PIC
            elif f[P.fixed] == 2:
                t = lp[P.uv].uv
            else:
                t = [(p.z, p.y), (p.x, p.z), (p.x, p.y)][ax]
            out["P"].append(tuple(p))
            out["N"].append(tuple(n))
            out["T"].append(tuple(t))
            out["C"].append(rgb)
        k = len(f.loops)
        out["F"] += [(base, base + i, base + i + 1) for i in range(1, k - 1)]
    return {f"{name}_{m}": {k: np.array(v) for k, v in d.items()} for m, d in got.items()}


def rays_over(n):
    out = []
    for i in range(n):
        r = math.sqrt((i + 0.5) / n)
        a = math.pi * (3 - math.sqrt(5)) * i
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r))))
    return out


def light(arrays):
    """What each corner gets from outside through the panes, and from the panel at night, with one bounce of both."""
    solid = [k for k in arrays if not k.endswith("_Glass")]
    verts, tris, base, owner = [], [], 0, {}
    for k in solid:
        A = arrays[k]
        # Corners at one place looking one way share their light.
        key = np.round(np.hstack([A["P"], A["N"] * 0.05]) / 0.002).astype(np.int64)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        owner[k] = (base, first, back.reshape(-1))
        verts += [(A["P"][i], A["N"][i]) for i in first]
        tris += (back.reshape(-1)[A["F"]] + base).tolist()
        base += len(first)
    pos = [Vector(p) for p, _ in verts]
    nrm = [Vector(n).normalized() for _, n in verts]
    tree = BVHTree.FromPolygons(pos, tris)
    dirs = rays_over(RAYS)
    up_share = 0.55  # what comes up from the ground, beside what comes down from the sky
    # The panel's lights: the screens, the dials' ring of light, the strip under the glareshield.
    PANEL = place(0, 1.25, -2.10, rx=-18)
    nz = PANEL.to_3x3() @ Vector((0, 0, 1))
    lamps = []
    for cx, w, h, k in ((0.362, 0.186, 0.236, 1.0), (-0.362, 0.186, 0.236, 1.0), (0.0, 0.262, 0.236, 1.3)):
        for i in (-0.25, 0.25):
            for j in (-0.25, 0.25):
                lamps.append((PANEL @ Vector((cx + i * w, 0.006 + j * h, 0.016)), nz, k / 4 * 0.055))
    down = (PANEL.to_3x3() @ Vector((0, -1, 0.25))).normalized()
    for i in range(9):
        lamps.append((PANEL @ Vector((-0.5 + i * 0.125, 0.192, 0.030)), down, 0.0042))
    for z in (-1.79,):
        lamps.append((Vector((0, 1.05, z)), Vector((0, 1, 0.1)).normalized(), 0.006))
    n = len(pos)
    sky, glow = np.zeros(n), np.zeros(n)
    hits = []
    for i in range(n):
        p, m = pos[i] + nrm[i] * 0.0025, nrm[i]
        t = Vector((1, 0, 0)) if abs(m.x) < 0.9 else Vector((0, 1, 0))
        a = m.cross(t).normalized()
        b = m.cross(a)
        out, met = 0.0, []
        for dx, dy, dz in dirs:
            w = a * dx + b * dy + m * dz
            loc, _, idx, _ = tree.ray_cast(p, w, 6.0)
            if loc is None:
                out += 1.0 if w.y > 0 else up_share
            else:
                met.append(idx)
        sky[i] = out / RAYS
        hits.append(met)
        e = 0.0
        for q, d, k in lamps:
            v = q - p
            r2 = v.length_squared
            v.normalize()
            c0, c1 = m.dot(v), -d.dot(v)
            if c0 <= 0 or c1 <= 0 or r2 < 1e-6:
                continue
            if tree.ray_cast(p, v, math.sqrt(r2) - 0.006)[0] is None:
                e += k * c0 * c1 / (r2 + 0.004)
        glow[i] = e
    T = np.array(tris)
    for _ in range(2):  # two bounces, each off surfaces that give back about a third
        s1, g1 = sky[T].mean(1), glow[T].mean(1)
        add_s = np.array([sum(s1[j] for j in met) / RAYS for met in hits])
        add_g = np.array([sum(g1[j] for j in met) / RAYS for met in hits])
        base_s, base_g = (sky, glow) if _ == 0 else (base_s, base_g)
        sky, glow = base_s + 0.34 * add_s, base_g + 0.34 * add_g
    print(f"helicopter cabin: light on {n} corners: outside {sky.min():.3f} to {sky.max():.3f}, middle {np.median(sky):.3f}; panel {np.percentile(glow, 5):.4f} to {glow.max():.3f}, middle {np.median(glow):.4f}")
    for k in solid:
        b, first, back = owner[k]
        i = b + back
        arrays[k]["L"] = np.stack([np.clip(sky[i], 0, 1), np.clip(glow[i] / GLOW_MAX, 0, 1)], 1)
    for k in arrays:
        if k not in owner:
            arrays[k]["L"] = np.ones((len(arrays[k]["P"]), 2))


def write(out, arrays, moves, H):
    parts = []
    for k in sorted(arrays):
        A = arrays[k]
        parts.append(dict(name=k, material=MATERIALS[k.rsplit("_", 1)[1]], **A))
    r4 = lambda v: [round(float(x), 5) for x in v]
    sz, sy = [round(-3.1 + 0.08 * i, 3) for i in range(52)], [round(0.71 + 0.05 * j, 3) for j in range(34)]
    extras = {
        "atlas": {k: [round(q / 16, 6) for q in v] for k, v in ATLAS.items()}, "uvPicture": UV_PIC, "glowMax": GLOW_MAX, "texSpan": TEX_SPAN,
        "moves": {k: {a: (r4(b) if hasattr(b, "__len__") else b) for a, b in m.items()} for k, m in moves.items()},
        # The skin's half width by height (rows) and place (columns), to tell the outside model's inner parts from its outer ones.
        "skin": {"z": sz, "y": sy, "x": [[round(H["shell_x"](z, y), 3) for z in sz] for y in sy]},
    }
    glb_out.TEX_SPAN = TEX_SPAN
    got, size = glb_out.write(out, parts, extras)
    tris = sum(got.values())
    print(f"helicopter cabin: {tris} triangles, {size} bytes, {len(parts)} pieces: " + ", ".join(p["name"] for p in parts))
    if tris > 130000 or size > 3_600_000:
        print("helicopter: CHECK FAILED the cabin is over its budget (130,000 triangles, 3,600,000 bytes)")
        sys.exit(1)
