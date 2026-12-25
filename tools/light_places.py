"""Where the faces of a hand-made house lie in the picture of its light (tools/house_light.py): the second layer of texture
places of the house's model, which web/src/world/houseLight.ts reads. For a tool that runs in Blender:

  places = light_places(faces, lit, size, ground, gone)
  lay(mesh, places["vh_brick"])    # on the finished mesh, its polygons in the order of `faces`

What lies in one plane and close together goes together, turned as it is drawn, so light runs on from face to face; the ground's
parts go as seen from above, whatever their height. Everything is fitted into the picture at the finest texel that fits.
"""
import math
from collections import defaultdict

from mathutils import Vector


def _newell(pts):
    n = [0.0, 0.0, 0.0]
    for a, b in zip(pts, pts[1:] + pts[:1]):
        n[0] += (a[1] - b[1]) * (a[2] + b[2])
        n[1] += (a[2] - b[2]) * (a[0] + b[0])
        n[2] += (a[0] - b[0]) * (a[1] + b[1])
    return n


def light_places(faces, lit, size, ground=(), gone=lambda name, pts, n: False):
    """Per mesh a place (0 to 1, the first row at the top) for each corner of each face: {mesh: {face's number: [(x, y), ...]}}.

    faces: {mesh: [(corners [(u, v, y), ...], ...), ...]}; lit: {mesh: the metres a texel covers there, before it is fitted};
    size: the picture's width and height; ground: the meshes that lie on the ground; gone(mesh, corners, normal): a face that
    needs no place (a roof). A face without one is left out here."""
    groups = defaultdict(list)
    for name in lit:
        for i, (pts, *_) in enumerate(faces.get(name, ())):
            n = Vector(_newell(list(pts))).normalized()
            if gone(name, pts, n):
                continue
            if abs(n.z) > .7:
                flat = [(p[0], p[1]) for p in pts]
                key = (name, n.z > 0, 0 if name in ground else round(pts[0][2], 1))
            else:
                t = Vector((-n.y, n.x)).normalized()
                flat = [(p[0] * t.x + p[1] * t.y, -p[2]) for p in pts]
                key = (name, round(n.x, 1), round(n.y, 1), round(pts[0][0] * n.x + pts[0][1] * n.y, 2))
            groups[key].append((i, flat))
    charts = []
    for (name, *_), own in groups.items():  # what lies apart in a plane goes apart
        boxes = [[min(q[0] for q in f), min(q[1] for q in f), max(q[0] for q in f), max(q[1] for q in f)] for _, f in own]
        home = list(range(len(own)))

        def root(i):
            while home[i] != i:
                home[i] = home[home[i]]
                i = home[i]
            return i
        for i in range(len(own)):
            for j in range(i):
                a, b = boxes[i], boxes[j]
                if a[0] < b[2] + .3 and b[0] < a[2] + .3 and a[1] < b[3] + .3 and b[1] < a[3] + .3:
                    home[root(i)] = root(j)
        sets = defaultdict(list)
        for i in range(len(own)):
            sets[root(i)].append(i)
        for s in sets.values():
            box = [min(boxes[i][0] for i in s), min(boxes[i][1] for i in s), max(boxes[i][2] for i in s), max(boxes[i][3] for i in s)]
            charts.append((name, box, [own[i] for i in s]))
    W, H = size
    scale = .7
    while True:  # the finest that fits
        wide = lambda c: [math.ceil((c[1][q + 2] - c[1][q]) / (lit[c[0]] * scale)) + 3 for q in (0, 1)]
        at, x, y, row = {}, 4, 0, 0
        for k in sorted(range(len(charts)), key=lambda k: -wide(charts[k])[1]):
            w, h = wide(charts[k])
            if x + w > W:
                x, y, row = 0, y + row, 0
            if y + h > H or w > W:
                break
            at[k] = (x, y)
            x, row = x + w, max(row, h)
        if len(at) == len(charts):
            break
        scale *= 1.02
    places = defaultdict(dict)
    for k, (name, box, own) in enumerate(charts):
        px = lit[name] * scale
        for i, flat in own:
            places[name][i] = [((at[k][0] + 1.5 + (a - box[0]) / px) / W, (at[k][1] + 1.5 + (b - box[1]) / px) / H) for a, b in flat]
    first = next(iter(lit))
    print(f"light: {len(charts)} pieces, {lit[first] * scale * 100:.1f} cm a texel on {first}")
    return places


def lay(mesh, places):
    """The places on a finished mesh, as its second layer (a face without one: a corner the light tool knows as nowhere)."""
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    layer = mesh.uv_layers.new(name="Light")
    for i, poly in enumerate(mesh.polygons):
        for k, q in zip(poly.loop_indices, places.get(i, ((0, 0),) * len(poly.loop_indices))):
            layer.data[k].uv = (round(q[0], 5), round(1 - q[1], 5))
