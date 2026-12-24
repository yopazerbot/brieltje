"""The light in the air of a building, for what moves in it: a grid of points, each lit from six ways.

People and loose furniture can't have their light worked out beforehand: they are never twice in the same place. So the
light is taken at a grid of points in the rooms and the page looks up what is round a thing (web/src/world/homeAir.ts).
Any building's light tool can use this from inside Blender (tools/home_light.py does):

    probes = air_points.stand(points, u, d, mesh)     # its small triangles, hidden from every ray but their own
    ... bake light into the corners of `probes` as into any mesh's, one kind of light at a time ...
    rows = air_points.gather(corners, len(points))    # points x 6 ways x 3
    open_ = air_points.in_the_open(points, [walls, furniture])

and pack it with home_pack.volume(light, head), which wants `probes_<light>` and `valid` in `light`, and in `head` how the
grid lies: probes = {size: [u, heights, d], lo, step, ys} (home_rooms.py `probes`). Points go d by d within a height, u by
u within a d.
"""
import math

import numpy as np

SMALL = 0.004  # half a triangle's width, in metres


def ways(u, d):
    """The six ways a point is lit from: along the building's own u and d (each a direction in the ground's x and z), up and down."""
    u, d = np.array([u[0], 0.0, u[1]]), np.array([d[0], 0.0, d[1]])
    return np.array([u, -u, (0, 1, 0), (0, -1, 0), d, -d])


def triangles(points, u, d):
    """A small triangle for each point and way, facing it: corners and normals, way by way."""
    points = np.asarray(points, float)
    P, N = [], []
    for w in ways(u, d):
        a = np.cross(w, (0.0, 1, 0) if abs(w[1]) < 0.5 else (1.0, 0, 0))
        a /= np.linalg.norm(a)
        b = np.cross(w, a)
        tri = np.array([a, -a / 2 + b * 0.87, -a / 2 - b * 0.87]) * SMALL
        if np.cross(tri[1] - tri[0], tri[2] - tri[0]) @ w < 0:
            tri = tri[::-1]
        P.append((points[:, None] + tri + w * SMALL / 2).reshape(-1, 3))
        N.append(np.tile(w, (len(points) * 3, 1)))
    return np.concatenate(P), np.concatenate(N)


def stand(points, u, d, mesh):
    """The triangles in Blender's scene. `mesh(P, N, faces)` makes an object of them (the tool's own way of doing so)."""
    P, N = triangles(points, u, d)
    ob = mesh(P, N, np.arange(len(P)).reshape(-1, 3))
    for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_shadow"):
        setattr(ob, k, False)
    return ob


def gather(corners, n):
    """What was baked into the triangles' corners, a row a point: n x 6 ways x 3."""
    return np.asarray(corners).reshape(6, n, 3, 3).mean(axis=2).transpose(1, 0, 2)


def in_the_open(points, solids, turned=lambda p: p):
    """Which points lie in a room. One inside a cupboard or a wall sees the backs of things: it doesn't count. `solids`: the
    objects that matter; `turned`: from a point's axes to Blender's."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    trees = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons]) for o in solids]
    golden = [Vector((math.cos(i * 2.4) * math.sqrt(1 - z * z), math.sin(i * 2.4) * math.sqrt(1 - z * z), z)) for i, z in ((i, 1 - (i + 0.5) / 13) for i in range(26))]
    valid = np.ones(len(points), bool)
    for i, p in enumerate(points):
        back = seen = 0
        for w in golden:
            best = None
            for t in trees:
                hit, n, _, far = t.ray_cast(Vector(turned(p)), w, 12)
                if hit is not None and (best is None or far < best[0]):
                    best = (far, n.dot(w) > 0)
            if best:
                seen += 1
                back += best[1]
        valid[i] = back <= 0.3 * max(seen, 1) and seen > 0
    return valid
