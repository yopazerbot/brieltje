"""A cyclist's helmet (tools/crowd.py), made on the head that wears it: a shell of ribs with air vents between them, its dark
lower edge, the band at the back of the head, and the straps that come together under each ear and go under the chin.

Blender's axes, metres; the face looks to -y.
"""
import math

from mathutils import Vector
from mathutils.bvhtree import BVHTree

# The shell seen from above, as a square drawn out to a disc: lines across (left to right) and lengthways (front to back).
# The ribs run lengthways, bowed out in the middle, as on a real one.
ACROSS = (-1, -0.86, -0.69, -0.60, -0.51, -0.38, -0.29, -0.20, -0.08, 0, 0.08, 0.20, 0.29, 0.38, 0.51, 0.60, 0.69, 0.86, 1)
ALONG = (-1, -0.90, -0.78, -0.66, -0.50, -0.38, -0.27, -0.14, 0.08, 0.21, 0.32, 0.43, 0.60, 0.70, 0.85, 1)
VENTS = [(i, j) for i in (2, 5, 8, 11, 14) for j in (2, 6, 10)]  # the first line of each, across and along: two cells wide, three long
DEEP = 0.016


def helmet(skin, c, ez, k, colours):
    """Its points, faces and each face's colour. `skin`: the head (points, faces); `c`: its middle; `ez`: how high the eyes
    are; `k`: its size against a grown-up's; `colours`: (the shell, its edge and the straps, the foam)."""
    shell, dark, foam = colours
    head = BVHTree.FromPolygons([p[:] for p in skin[0]], skin[1])
    o = Vector((0, c.y, ez + 0.035 * k))
    co, faces, slots = [], [], []

    def put(points, fs, slot):
        n = len(co)
        co.extend(points)
        faces.extend([[n + i for i in f] for f in fs])
        slots.extend([slot] * len(fs))

    def far(d):
        """How far the skull reaches that way."""
        hit = head.ray_cast(o + d * 0.4, -d, 0.4)
        return 0.4 - hit[3] if hit[0] else 0.09 * k

    ring = [far(Vector((math.sin(a), -math.cos(a), 0.25)).normalized()) for a in [math.pi * 2 * i / 24 for i in range(24)]]
    half, front, back = (ring[6] + ring[18]) / 2, ring[0], ring[12]
    top = far(Vector((0, 0, 1)))

    def at(u, v, off):
        """A place on it: `u` across, `v` along (-1 to 1), `off` metres over the skull's smoothed shape."""
        x, y = u * math.sqrt(1 - v * v / 2), v * math.sqrt(1 - u * u / 2)
        r, a = min(1.0, math.hypot(x, y)), math.atan2(x, -y)  # 0 to the front
        ahead = math.cos(a)
        rim = math.radians(90 - 3 * max(0, ahead) + 21 * max(0, -ahead) ** 2 - 9 * math.sin(a) ** 2)
        t = r * rim
        d = Vector((math.sin(a) * math.sin(t), -math.cos(a) * math.sin(t), math.cos(t)))
        long = back + 0.012 * k * max(0, math.sin(t)) if d.y > 0 else front
        reach = 1 / math.sqrt((d.x / half) ** 2 + (d.y / long) ** 2 + (d.z / top) ** 2)
        return o + d * (reach + off * k)

    def out(u, v):
        """The shell: thickest over the top and behind, round at its edge."""
        r = max(abs(u), abs(v))
        return 0.031 - 0.007 * r ** 6 + 0.004 * max(0, v) * (1 - abs(u))

    # The shell, but for the vents.
    U, V = ACROSS, ALONG
    grid = {(i, j): at(U[i], V[j], out(U[i], V[j])) for i in range(len(U)) for j in range(len(V))}
    for i, j in VENTS:  # their corners are round
        for a, b, to in ((i, j, (i + 1, j + 1)), (i + 2, j, (i + 1, j + 1)), (i, j + 3, (i + 1, j + 2)), (i + 2, j + 3, (i + 1, j + 2))):
            u, v = U[a] + (U[to[0]] - U[a]) * 0.36, V[b] + (V[to[1]] - V[b]) * 0.30
            grid[a, b] = at(u, v, out(u, v))
    open_ = {(i + a, j + b) for i, j in VENTS for a in range(2) for b in range(3)}
    n = len(V)
    for edge, slot in ((False, shell), (True, dark)):
        cells = [(i, j) for i in range(len(U) - 1) for j in range(n - 1) if (i, j) not in open_ and (i in (0, len(U) - 2) or j in (0, n - 2)) == edge]
        put([grid[i, j] for i in range(len(U)) for j in range(n)], [[i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1] for i, j in cells], slot)
    # A vent: walls going in, and a dark floor.
    for i, j in VENTS:
        line = [(i, j), (i + 1, j), (i + 2, j), (i + 2, j + 1), (i + 2, j + 2), (i + 2, j + 3), (i + 1, j + 3), (i, j + 3), (i, j + 2), (i, j + 1)]
        rim = [grid[p] for p in line]
        mid = sum(rim, Vector()) / len(rim)
        low = [mid + (p - mid) * 0.80 - (p - o).normalized() * DEEP * k for p in rim]
        m = len(rim)
        put(rim + low, [[a, (a + 1) % m, m + (a + 1) % m, m + a] for a in range(m)], foam)
        put(low, [list(range(m))], foam)

    # Its edge, rolled in to the lining, which shows from below.
    line = [(i, 0) for i in range(len(U))] + [(len(U) - 1, j) for j in range(1, n)] + [(i, n - 1) for i in range(len(U) - 2, -1, -1)] + [(0, j) for j in range(n - 2, 0, -1)]
    m, rows = len(line), []
    for inward, down in ((0, 0), (0.004, 0.0035), (0.012, 0.004), (0.020, -0.004), (0.022, -0.030)):
        rows.append([grid[p] - (Vector((grid[p].x, grid[p].y - o.y, 0)).normalized() * inward + Vector((0, 0, down))) * k for p in line])
    put([p for r in rows for p in r], [[r * m + a, r * m + (a + 1) % m, (r + 1) * m + (a + 1) % m, (r + 1) * m + a] for r in range(len(rows) - 1) for a in range(m)], foam)

    # Straps and the band behind, flat on the skin.
    inner = Vector((0, c.y - 0.012 * k, ez - 0.03 * k))

    def on(p, off=0.0016):
        d, far = (p - inner).normalized(), (p - inner).length + 0.025 * k  # no further out: under the chin the shoulders are that way
        hit = head.ray_cast(inner + d * far, -d, far)
        q = hit[0] if hit[0] else p
        return q + d * off * k, d

    def strap(points, wide, slot=dark, off=0.0016, steps=6, free=(0, 0)):
        """`free`: how many of its first and last places stay where they were given, not on the skin."""
        way = [points[i].lerp(points[i + 1], s / steps) for i in range(len(points) - 1) for s in range(steps)] + [points[-1]]
        laid = [(p, (p - inner).normalized()) if i < free[0] or i >= len(way) - free[1] else on(p, off) for i, p in enumerate(way)]
        for _ in range(2):  # pulled tight over a hollow
            laid = [laid[0]] + [(max((b[0], (a[0] + d[0]) / 2), key=lambda q: (q - inner).length), b[1]) for a, b, d in zip(laid, laid[1:], laid[2:])] + [laid[-1]]
        side = []
        for i, (p, d) in enumerate(laid):
            f = (laid[min(i + 1, len(laid) - 1)][0] - laid[max(i - 1, 0)][0]).normalized()
            side.append(d.cross(f).normalized() * wide / 2 * k)
        put([p + s * sg for (p, _), s in zip(laid, side) for sg in (-1, 1)], [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(len(laid) - 1)], slot)
        return [p for p, _ in laid]

    low = min((p for p in skin[0] if abs(p.x) < 0.012 * k and ez - 0.16 * k < p.z < ez - 0.09 * k and p.y < c.y), key=lambda p: p.y)  # the chin
    chin = Vector((0, low.y + 0.034 * k, low.z - 0.02 * k))
    for sg in (1, -1):
        edge = lambda v: at(sg, v, 0.012)
        joint = Vector((sg * half * 0.93, c.y + 0.002 * k, ez - 0.074 * k))
        a = strap([edge(-0.42), joint], 0.013, free=(2, 0))[-1]
        strap([edge(0.36), joint], 0.013, free=(2, 0))
        strap([a, Vector((sg * half * 0.62, (joint.y + chin.y) / 2, chin.z + 0.016 * k)), chin], 0.015)
        d = (a - inner).normalized()  # where the three meet, a slider
        x = d.cross(Vector((0, 0, 1))).normalized()
        y = x.cross(d)
        box = [a + (x * p * 0.0095 + y * q * 0.007 + d * r * 0.004) * k for r in (0, 1) for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        put(box, [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], dark)
    behind = [Vector((math.sin(t) * half * 1.02, c.y + math.cos(t) * back, ez - (0.004 + 0.020 * math.cos(t)) * k)) for t in [math.radians(a) for a in range(-72, 73, 18)]]
    strap(behind, 0.016, off=0.006, steps=2)
    return co, faces, slots
