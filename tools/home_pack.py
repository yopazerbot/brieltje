"""A home's rooms and their light in the one file the game reads (web/src/world/homeRooms.ts), for Medium and up.

  tools/.venv python tools/home_pack.py <work dir of tools/home_rooms.py and tools/home_light.py> web/.private/<id>_rooms.bin

The file is a line of JSON ({"home": its key, "version": 1, "parts": [[name, bytes] ...]}) and then the parts, one after another:
- inside: gzipped, a line of JSON (web/src/world/cafeRoomsPack.ts PackHead) and plain numbers: what things are made of, the
  pieces, where each stands, their light, and the floors, walls and ceilings;
- lamps, day: the light on the floors, walls and ceilings (webp): the lamps' in red, green and blue; the sky's, the flames'
  and the sun's bounce;
- way: which way that light comes from along each of them (webp): the lamps' on the left half, the day's on the right;
- seen: each room as seen all round from its middle, by its lamps and by the sky, sharp and ever more blurred (webp);
- volume: the light in the air (raw bytes, `volume` in the head says how they lie), for what moves in there.

It is private like the home's inside: it is written only into web/.private/ and sealed from there.
"""
import gzip
import io
import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import MultiPolygon, Point, Polygon

STEP = 0.00025          # metres a step of a place in a piece
GRAIN = 0.0003          # and of its grain
LIGHTS = ("lamps", "sky", "flames", "sun")
SEASONS = {None: 0, "christmas": 1, "!christmas": 2}
GLOWS = {"glow", "glow_soft", "fire", "flame", "shade"}
# The lamps that light the game's own people and things too.
KEPT = {"pendant", "dome", "shade", "globe", "panel", "fire"}
# The small bright ones a window mirrors sharp in the evening (web/src/world/homePanes.ts): how wide each is (metres from its
# middle); below 0: a flat one in the ceiling. In the rooms' round pictures they are a few texels, and ran out to a smudge.
SHINE = {"bulb": 0.034, "spot": -0.031, "narrow": -0.031}
# How far a room's lamps are on by day: hardly where the windows give it this much of the sky's light (mean_seen), wholly
# where none comes.
LEAST, DARK, LIGHT_ENOUGH = 0.16, 0.004, 0.045
# A room that gets little of the sky's light gets up to so many times more of it: one's eyes get used to a dim room, and the
# page's only go so far (web/src/world/roomEyes.ts). A room with glass all along a side has AIRY of itself.
AIRY, MOST_HELP = 0.065, 5.0
RUNS_ON = 1.6           # over so many metres that help grows from an open passage into the dimmer of two rooms
# How much counts of the colour the lamps' light takes up from floors and walls (Unreal calls it indirect lighting saturation),
# and an ordinary lamp's own colour.
BOUNCED, WARM = 0.55, (1.0, 0.77, 0.52)
# The lamps' light is kept up to here: more is white on the screen anyhow, and the shade beside it would have to do with fewer
# steps (a lamp close under a ceiling left bands on it).
MOST = 2.0


class Out:
    """Numbers one after another: a table a call, its columns apart, each number as the step from the one before it, its low
    bytes before its high ones."""

    def __init__(self):
        self.parts = []

    def put(self, a, bits):
        a = np.asarray(a, np.int64)
        a = a.reshape(len(a), -1)
        d = np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), np.int64)) & ((1 << bits) - 1)
        for c in range(a.shape[1]):
            for b in range(0, bits, 8):
                self.parts.append(((d[:, c] >> b) & 255).astype(np.uint8).tobytes())


def octa(n):
    """A direction in two numbers of 0 to 254."""
    size = np.abs(n).sum(axis=1, keepdims=True)
    assert (size > 1e-6).all(), "a corner without a direction"
    n = n / size
    low = n[:, 1] < 0
    x, z = n[:, 0].copy(), n[:, 2].copy()
    x[low], z[low] = (1 - np.abs(n[low, 2])) * np.where(n[low, 0] < 0, -1, 1), (1 - np.abs(n[low, 0])) * np.where(n[low, 2] < 0, -1, 1)
    return np.round((np.stack([x, z], 1) * 0.5 + 0.5) * 254).astype(int)


def balanced(a, own, share=0.24):
    """The lamps' warm light as a camera set for such a room takes it: part of its colour less. `own`: the colour of the lamps
    there. What the light takes up on its way counts less still (BOUNCED): between two narrow walls it falls on the oak floor
    again and again, and white walls turned pinkish brown."""
    a, own = np.asarray(a), np.asarray(own, a.dtype)
    lum = np.array([0.25, 0.6, 0.15], a.dtype)
    grey = (a @ lum)[..., None]
    out = a * (1 - share) + grey * share
    return out * BOUNCED + grey * (own / (own @ lum)[..., None] * (1 - share) + share) * (1 - BOUNCED)


def own_colours(head):
    """The colour of each room's own lamps together (the ordinary one is home_light.py's WARM)."""
    out = []
    for r in head["rooms"]:
        mine = [(l.get("w") or 10, l.get("colour") or WARM) for l in head["lamps"] if l["room"] == r["key"]] or [(1, WARM)]
        out.append(sum(w * np.array(c) for w, c in mine) / sum(w for w, _ in mine))
    return np.array(out)


def held(a, top):
    """Light kept against `top`: what is brighter keeps its colour (cut off colour by colour it turned yellow, then green)."""
    return np.sqrt(np.clip(a / top / np.maximum(1, a.max(axis=-1, keepdims=True) / top), 0, 1))


def eased(light, faces):
    """A corner that lies in or against something else got no light, and would darken a whole face: it takes a share of what
    the corners round it have."""
    f = np.concatenate([faces, faces[:, [1, 2, 0]], faces[:, [2, 0, 1]]])
    total, n = np.zeros_like(light), np.zeros(len(light))
    for j in (1, 2):
        for c in range(light.shape[1]):
            total[:, c] += np.bincount(f[:, 0], light[f[:, j], c], len(light))
        n += np.bincount(f[:, 0], minlength=len(light))
    return np.maximum(light, 0.4 * total / np.maximum(n, 1)[:, None])


def lonely(light, n, faces):
    """One corner in the dark on a face that is lit all round it: there another layer of cloth touched it from behind. It takes
    what the corners beside it have that look the same way."""
    f = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    f = np.concatenate([f, f[:, ::-1]])
    f = f[(n[f[:, 0]] * n[f[:, 1]]).sum(axis=1) > 0.7]
    lum = light[:, :3].mean(axis=1) + light[:, 3:].sum(axis=1)
    many = np.bincount(f[:, 0], minlength=len(light))
    mean = np.bincount(f[:, 0], lum[f[:, 1]], len(light)) / np.maximum(many, 1)
    dark = np.bincount(f[:, 0], lum[f[:, 1]] < 0.45 * mean[f[:, 0]], len(light))
    alone = (many >= 8) & (lum < 0.45 * mean) & (dark <= 2)                # each side counts twice, from its two faces
    if not alone.any():
        return light
    out, i = light.astype(float), np.flatnonzero(alone)
    for c in range(light.shape[1]):
        out[i, c] = (np.bincount(f[:, 0], light[f[:, 1], c], len(light)) / np.maximum(many, 1))[i]
    return out


def evened(light, pts, n, faces, rounds=3):
    """The light at a thing's corners without its grain: each takes from those it shares a side with, the more the nearer they
    are, the more they look the same way and the more alike they are lit (a shadow's edge stays)."""
    at = np.unique(np.round(pts / 1e-4).astype(np.int64), axis=0, return_inverse=True)[1].ravel()
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    # Corners in one spot (a hard edge, a seam) are beside each other too: through a chain of those with the same number.
    order = np.argsort(at, kind="stable")
    same = order[:-1][at[order[:-1]] == at[order[1:]]], order[1:][at[order[:-1]] == at[order[1:]]]
    e = np.concatenate([e, np.stack(same, 1)])
    e = np.concatenate([e, e[:, ::-1]])
    i, j = e[:, 0], e[:, 1]
    way = np.clip((n[i] * n[j]).sum(axis=1), 0, 1) ** 6 * np.exp(-np.linalg.norm(pts[i] - pts[j], axis=1) / 0.12)
    # Two corners in one spot that look the same way are one corner of the cloth (where a tube closes) and have one light, after each
    # round as well: each has its own neighbours, on its own side of the seam. Down the side of a sleeve ran a line.
    one = np.unique(np.concatenate([at[:, None], np.round(n * 8).astype(np.int64)], axis=1), axis=0, return_inverse=True)[1].ravel()
    many = np.bincount(one)
    joined = lambda a: np.stack([np.bincount(one, a[:, c]) / many for c in range(a.shape[1])], axis=1)[one]
    out = joined(light)
    for _ in range(rounds):
        mean = out[:, :3].mean(axis=1) + out[:, 3:].sum(axis=1) * 0.2 + 1e-6
        w = way / (1 + ((mean[i] - mean[j]) / (0.22 * (mean[i] + mean[j]))) ** 2)
        total, weight = out.copy(), np.ones(len(out))
        for c in range(out.shape[1]):
            total[:, c] += np.bincount(i, w * out[j, c], len(out))
        weight += np.bincount(i, w, len(out))
        out = joined(total / weight[:, None])
    return out


def leaf_light(rows, pts, n, outside=(False, False)):
    """A door's leaf swings, and its light was worked out as it stands shut: each of its sides gets that side's own light without
    what its panels and handle cast on it. A moulding's edge lies on one side and gets that side's too, the leaf's own edge goes
    from the one to the other. `pts` and `n` in the piece's own axes: its thickness along z. `outside`: whether its back (-z) and
    its front look out of doors: such a side has the other's light (only the inner half of an outer door is drawn here, and the
    daylight on its hidden face ran round its edge as a white line)."""
    flat = np.abs(n[:, 2]) > 0.9
    side = [rows[flat & (n[:, 2] * s > 0)] for s in (-1, 1)]
    mean = [np.percentile(r, 75, axis=0) if len(r) else rows.mean(axis=0) for r in side]
    if outside[0] != outside[1]:
        mean = [mean[int(outside[0])]] * 2
    lo, hi = np.median(pts[flat & (n[:, 2] < 0), 2]), np.median(pts[flat & (n[:, 2] > 0), 2])
    t = np.where(flat, n[:, 2] > 0, np.clip((pts[:, 2] - lo) / (hi - lo), 0, 1))[:, None]
    even = mean[0] * (1 - t) + mean[1] * t
    return even * 0.75 + np.clip(rows, 0.6 * even, 1.5 * even) * 0.25


def front_by_plan(at, n, area):
    """Which corners of a room's own bunch (Home.own, built in the house's axes) look into the room: away from the side of the
    room's plan they stand on (`area`: its rings). `at`, `n`: where they lie and look on the plan (u, d)."""
    ends = np.array([[*a, *b] for ring in area for q in (np.array(ring).reshape(-1, 2),) for a, b in zip(q, np.roll(q, -1, axis=0)) if math.dist(a, b) > 0.01])
    a, way = ends[:, :2], ends[:, 2:] - ends[:, :2]
    into = np.stack([-way[:, 1], way[:, 0]], axis=1) / np.linalg.norm(way, axis=1, keepdims=True)
    whole = Polygon(list(zip(area[0][::2], area[0][1::2])), [list(zip(q[::2], q[1::2])) for q in area[1:]])
    into *= np.array([1 if whole.contains(Point(*m)) else -1 for m in a + way / 2 + into * 0.02])[:, None]
    at = at[:, None] - a[None]
    along = np.clip((at * way).sum(axis=2) / (way * way).sum(axis=1), 0, 1)
    return (n * into[np.linalg.norm(at - along[:, :, None] * way, axis=2).argmin(axis=1)]).sum(axis=1) > 0.9


def slim_light(rows, pts, n, front, reach=0.12):
    """A slim profile (a window's frame: `slim` on its kit) has corners along its two edges alone, the one deep in the corner of
    the wall, the other by the pane: the light ran from dark to white across it, and it read as brushed metal. Across it is one
    tone, nearer to the brighter edge's. `front`: which corners look into the room."""
    out = rows.copy()
    for i in range(0, len(pts), 1000):
        d = pts[i:i + 1000, None] - pts[None]
        near = (np.abs(d).max(axis=2) < reach) & (n[i:i + 1000] @ n.T > 0.99) & (np.abs((d * n[i:i + 1000, None]).sum(axis=2)) < 0.002)
        mean = near @ rows / near.sum(axis=1, keepdims=True)
        most = np.where(near[:, :, None], rows[None], 0).max(axis=1)
        out[i:i + 1000] = 0.5 * mean + 0.5 * most
    # Its narrow side by the pane saw the whole sky, a white line along the frame: a third more than its front has at the most.
    for i in np.flatnonzero(~front):
        near = front & (np.abs(pts - pts[i]).max(axis=1) < reach)
        if near.any():
            out[i] = np.minimum(out[i], 1.33 * out[near].mean(axis=0))
        # Its thickness, a millimetre or less before the wall or the leaf behind it, lay in the dark: a row of dots along the doorway.
        same = front & (np.abs(pts - pts[i]).max(axis=1) < 0.0015)
        if same.any():
            out[i] = np.maximum(out[i], 0.85 * out[same].mean(axis=0))
    return out


def seal_light(rows, pts, seal):
    """A seal lies in the joint round a leaf or a pane, where next to no light comes: a black line, and thinner than a dot of the
    picture a row of dots. Its light is that of what lies beside it."""
    if not seal.any() or seal.all():
        return rows
    out, by = rows.copy(), np.flatnonzero(~seal)
    for i in np.flatnonzero(seal):
        far = np.linalg.norm(pts[by] - pts[i], axis=1)
        near = rows[by[far < max(0.05, far.min() + 0.01)]]
        out[i] = near[near.sum(axis=1) >= np.median(near.sum(axis=1))].mean(axis=0)
    return out


def sides_of(head, p, x):
    """The rooms a door's leaf looks into on its two sides (-z, z in its own axes) as it stands shut; None out of doors. `x`: its
    middle along its width. By day the lamps of the two may not be on alike."""
    a, out = math.radians(p["turn"]), []
    for z in (-0.3, 0.3):
        at = Point(p["u"] + x * math.cos(a) - z * math.sin(a), p["d"] + x * math.sin(a) + z * math.cos(a))
        out.append(next((i for i, r in enumerate(head["rooms"]) if r["y0"] - 0.1 < p["y"] + 1.2 < r["y1"] and any(Polygon(list(zip(q[::2], q[1::2]))).contains(at) for q in r["area"])), None))
    return out


def uncovered(rows, at, n, leaves, near=0.03, slit=0.012):
    """What a shut leaf covers got no light, and stood black round the open doorway: the strip it closes against, and the frame
    beside and behind it, seen shut only through a slit. It takes that of the nearest corners in sight that look the same way.
    `at`, `n`: a piece's corners in the home (u, height, d); `leaves`: the doors' places, each with its leaf's own size."""
    hid = np.zeros(len(at), bool)
    for p in leaves:
        a = math.radians(p["turn"])
        turn = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
        x0, x1, y0, y1, half = p["shut"]
        lo, hi = np.array([x0, y0, -half]) - 0.002, np.array([x1, y1, half]) + 0.002
        q, m = (at - np.array([p["u"], p["y"], p["d"]])) @ turn.T, n @ turn.T
        if (q.min(axis=0) > hi + near).any() or (q.max(axis=0) < lo - near).any():
            continue
        mine = np.zeros(len(at), bool)
        for e in (0.004, 0.008, 0.016, near):
            v = q + m * e
            mine |= ((v > lo) & (v < hi)).all(axis=1)
        # The strip looks to the side the leaf opens to: what stands before the leaf's face there is in sight.
        front = np.sign(m[mine & (np.abs(m[:, 2]) > 0.9), 2].sum())
        beside = ((q[:, :2] > lo[:2] - slit) & (q[:, :2] < hi[:2] + slit)).all(axis=1)
        hid |= mine | (beside & (np.abs(q[:, 2]) < half + slit) & ((q[:, 2] * front < half + 0.002) if front else True))
    see = np.flatnonzero(~hid & (np.abs(n[:, 1]) < 0.9))      # an end that stands on the floor or under the ceiling is as dark
    if not hid.any() or not len(see):
        return rows
    out = rows.copy()
    for i in np.flatnonzero(hid):
        alike = see[n[see] @ n[i] > 0.5]
        mine = alike if len(alike) else see
        far = np.linalg.norm(at[mine] - at[i], axis=1)
        out[i] = 0.85 * rows[mine[far < far.min() + 0.02]].mean(axis=0)
    return out


def by_side(n, own, sides):
    """The room each corner of a door's leaf gets its light from: its front (z), its back (-z) and its edge (`own`)."""
    return np.where(n[:, 2] > 0.35, sides[1], np.where(n[:, 2] < -0.35, sides[0], own))


def front_light(rows, pts, n):
    """A framed print's sheets lie on one another, and a corner under another sheet got no light: it smudged the paper round
    it. The front has one smooth light, from the corners that saw the room."""
    front = np.flatnonzero((n[:, 2] < -0.9) & (pts[:, 2] > -0.02))
    if len(front) < 12:
        return rows
    x, y = ((pts[front, i] - pts[front, i].mean()) / max(np.ptp(pts[front, i]), 1e-6) for i in (0, 1))
    on = np.stack([np.ones(len(x)), x, y, x * y, x * x, y * y], axis=1)
    out = rows.copy()
    lum = rows[front].mean(axis=1)
    weight = np.ones(len(front))
    for _ in range(6):
        fit = on @ np.linalg.lstsq(on * weight[:, None], lum * weight, rcond=None)[0]
        weight = np.where(lum < 0.88 * fit, 0.02, 1.0)
    good = weight > 0.5
    for c in range(rows.shape[1]):
        v = rows[front, c]
        got = on @ np.linalg.lstsq(on * weight[:, None], v * weight, rcond=None)[0]
        out[front, c] = np.clip(got, 0.6 * v[good].min(), 1.1 * v[good].max())
    return out


def skirting_light(rows, pts, n):
    """The narrow top of a skirting board faces the lamps, its front does not: far off that line was brighter than all round it
    and broke up into dots. It keeps a little of its own light, the rest is its front's."""
    up, front = np.flatnonzero(n[:, 1] > 0.9), np.flatnonzero((np.abs(n[:, 1]) < 0.1) & (pts[:, 1] > np.median(pts[:, 1])))
    if not len(up) or not len(front):
        return rows
    out = rows.copy()
    for i in range(0, len(up), 512):
        some = up[i:i + 512]
        near = front[((pts[some][:, None, [0, 2]] - pts[front][None, :, [0, 2]]) ** 2).sum(axis=2).argmin(axis=1)]
        out[some] = 0.3 * rows[some] + 0.7 * np.maximum(rows[near], 0.25 * rows[some])
    return out


def sheer_light(rows, pts, n, kinds, sheer):
    """A sheer curtain shines through: a corner of it takes most of what falls on the cloth from behind."""
    mine = np.flatnonzero(kinds == sheer)
    if not len(mine):
        return rows
    out = rows.copy()
    p, q = pts[mine], n[mine]
    order = np.lexsort(np.round(p / 0.002).astype(int).T)
    for a, b in zip(order, order[1:]):
        if np.linalg.norm(p[a] - p[b]) < 0.012 and q[a] @ q[b] < 0:
            i, j = mine[a], mine[b]
            out[i], out[j] = rows[i] * 0.55 + rows[j] * 0.45, rows[j] * 0.55 + rows[i] * 0.45
    return out


# ---------------------------------------------------------------- the rooms as what shines in them mirrors them
BRIGHT = 10.0                       # the brightest that is kept; a picture's value is its fourth root
LEVELS = 5                          # 252, 124, 60, 28 and 12 texels a side, for a roughness of 0, 0.25 ... 1
SLOT, ACROSS = (384, 256), 3        # each room's place on the sheet: its levels side by side, 2 texels round each
SKY_SEEN = 5.0                      # the sky's light next to the lamps', as the game mixes them on a clear day


def level_at(i):
    """Where a level lies in its room's place, and its side with its edge."""
    s = 256 >> i
    return ((0, 0) if i == 0 else (256, 0) if i == 1 else (256 + 128 - (256 >> (i - 1)), 128)), s


def round_map(n, edge=2):
    """The ways (u, y, d) that the texels of a level of `n` a side look, its edge going on over the fold: an octahedron laid flat."""
    t = (np.arange(-edge, n + edge) + 0.5) / n
    x, z = np.meshgrid(t, t)
    for _ in range(2):
        for a, b in ((x, z), (z, x)):
            over = (a < 0) | (a > 1)
            a[over] = np.where(a[over] < 0, -a[over], 2 - a[over])
            b[over] = 1 - b[over]
    x, z = x * 2 - 1, z * 2 - 1
    y = 1 - np.abs(x) - np.abs(z)
    fold = np.maximum(-y, 0)
    v = np.stack([x - np.sign(x) * fold, y, z - np.sign(z) * fold], -1)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def look_up(picture, way, axes):
    """The panorama (its lowest row first) along the rooms' ways (u, y, d)."""
    (ux, uz), (dx, dz) = axes
    w = way.reshape(-1, 3)
    x, y, z = ux * w[:, 0] + dx * w[:, 2], w[:, 1], uz * w[:, 0] + dz * w[:, 2]     # the camera looked along -z, its right is x
    u = 0.5 + np.arctan2(x, -z) / (2 * np.pi)
    v = 1 - np.arccos(np.clip(y / np.linalg.norm(w, axis=1), -1, 1)) / np.pi
    h, wide = picture.shape[:2]
    fx, fy = u * wide - 0.5, np.clip(v * h - 0.5, 0, h - 1.001)
    i, j = np.floor(fx).astype(int), np.floor(fy).astype(int)
    a, b = (fx - i)[:, None], (fy - j)[:, None]
    p = lambda q, r: picture[np.minimum(r, h - 1), q % wide]
    return ((p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b).reshape(way.shape)


def blurred(picture, way, rough, axes, n=256):
    """What a surface that rough mirrors along `way`: many looks, spread as its tiny facets lie (GGX)."""
    k = np.arange(n) + 0.5
    a, e = rough ** 2, k / n
    cos = np.sqrt((1 - e) / (1 + (a * a - 1) * e))
    sin, phi = np.sqrt(1 - cos ** 2), k * np.pi * (3 - math.sqrt(5))
    flat = way.reshape(-1, 3)
    t = np.cross(flat, np.where(np.abs(flat[:, 1:2]) < 0.9, [[0.0, 1, 0]], [[1.0, 0, 0]]))
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    b = np.cross(flat, t)
    total, weight = np.zeros_like(flat), 0.0
    for c, s, p in zip(cos, sin, phi):
        near = 2 * c * c - 1
        if near <= 0:
            continue
        h = t * (s * math.cos(p)) + b * (s * math.sin(p)) + flat * c
        total += look_up(picture, 2 * c * h - flat, axes) * near
        weight += near
    return (total / weight).reshape(way.shape)


def sharp(picture, side, axes, n=4):
    """The level for what mirrors as a mirror does: each texel the mean over all of its square, `n` by `n` looks, and of what the
    picture keeps, the fourth root. A mean of the light itself is all but white with a tenth of a window in it, and the window's
    edge came out in steps, a tooth for each texel."""
    p = look_up(np.minimum(picture, BRIGHT) ** 0.25, round_map((side - 4) * n, 2 * n), axes)
    return p.reshape(side, n, side, n, 3).mean(axis=(1, 3)) ** 4


def shrunk(picture, n):
    """A panorama averaged down n times, so few looks miss no small bright lamp."""
    h, w = picture.shape[0] // n, picture.shape[1] // n
    return picture[:h * n, :w * n].reshape(h, n, w, n, 3).mean(axis=(1, 3))


def slot(job):
    """One room's place on the sheet."""
    work, room, what, axes, more, own = job
    picture = np.minimum(np.load(Path(work) / "seen.npz")[f"{room}_{what}"].astype(float), 40)
    picture = balanced(picture, own) if what == "lamps" else picture * SKY_SEEN * more
    out = np.zeros((SLOT[1], SLOT[0], 3))
    for i in range(LEVELS):
        (x, y), side = level_at(i)
        way = round_map(side - 4)
        out[y:y + side, x:x + side] = sharp(picture, side, axes) if i == 0 else blurred(shrunk(picture, (4, 8, 16, 16)[i - 1]), way, i / (LEVELS - 1), axes)
    return out


def seen(work, head, pool, more):
    own = own_colours(head)
    slots = [(str(work), room, what, (head["u"], head["d"]), more[room], own[room]) for what in ("lamps", "sky") for room in range(len(head["rooms"]))]
    sheet = np.zeros((math.ceil(len(slots) / ACROSS) * SLOT[1], ACROSS * SLOT[0], 3))
    for s, got in enumerate(pool.map(slot, slots)):
        y, x = s // ACROSS * SLOT[1], s % ACROSS * SLOT[0]
        sheet[y:y + SLOT[1], x:x + SLOT[0]] = got
    return np.clip(sheet / BRIGHT, 0, 1) ** 0.25


def mean_seen(work, room, what):
    """How bright a room is all round, on average."""
    p = np.minimum(np.load(work / "seen.npz")[f"{room}_{what}"].astype(float).mean(axis=2), 40)
    w = np.cos((np.arange(len(p)) + 0.5) / len(p) * np.pi - np.pi / 2)
    return round(float((p.mean(axis=1) * w).sum() / w.sum()), 5)


# ---------------------------------------------------------------- the light's pictures
def soft(a, reach):
    """A plain blur over `reach` texels (three boxes, near enough a bell)."""
    n = max(1, int(round(reach)))
    for axis in (0, 1):
        for _ in range(3):
            p = np.pad(a, [(n, n) if k == axis else (0, 0) for k in range(2)], "edge").cumsum(axis=axis)
            p = np.concatenate([np.zeros_like(p.take([0], axis)), p], axis)
            k = 2 * n + 1
            a = (p.take(range(k, p.shape[axis]), axis) - p.take(range(0, p.shape[axis] - k), axis)) / k
    return a


def way_of(light, k):
    """Which way along a face its light comes from: up the slope of its brightness (`k` texels a metre), longer the more it
    comes from one side. Two numbers of -1 to 1, along the picture's x and y."""
    if min(light.shape) < 3:
        return np.zeros((*light.shape, 2))
    a = soft(light.astype(np.float64), 0.09 * k)
    y, x = np.gradient(a)
    v = np.stack([x, y], axis=2) * k * 0.55 / (a[:, :, None] + 0.02 * a.mean() + 1e-9)
    return v / (1 + np.linalg.norm(v, axis=2, keepdims=True))


def shown(a, rings, k, along):
    """What lies out of sight in a chart (under the skirting, in the seams) gets the light of what lies beside it. `rings`: the
    part in sight, in metres; `k` texels a metre."""
    h, w = a.shape[:2]
    m = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(m)
    sizes = [abs(sum(r[i] * r[(i + 3) % len(r)] - r[(i + 2) % len(r)] * r[i + 1] for i in range(0, len(r), 2))) for r in rings]
    for r, _ in sorted(zip(rings, sizes), key=lambda v: -v[1]):                 # the largest first: a hole lies in what is round it
        pts = [(r[i] * k - 0.5, r[i + 1] * k - 0.5) if along else (r[i + 1] * k - 0.5, r[i] * k - 0.5) for i in range(0, len(r), 2)]
        inside = m.getpixel((min(w - 1, max(0, round(pts[0][0]))), min(h - 1, max(0, round(pts[0][1])))))
        draw.polygon(pts, fill=0 if inside else 255)
    ok = np.asarray(m) > 0
    if not ok.any():
        return a
    out, ok = np.where(ok[..., None], a, 0.0), ok.copy()
    for _ in range(max(6, int(0.26 * k))):                                      # from both sides: the widest band out of sight is half a metre
        if ok.all():
            break
        p, o = np.pad(out, ((1, 1), (1, 1), (0, 0))), np.pad(ok, 1).astype(float)
        total, n = np.zeros_like(out), np.zeros(ok.shape)
        for dy, dx in ((0, 1), (2, 1), (1, 0), (1, 2)):
            total += p[dy:dy + h, dx:dx + w]
            n += o[dy:dy + h, dx:dx + w]
        new = ~ok & (n > 0)
        out[new] = total[new] / n[new][:, None]
        ok |= new
    return np.where(ok[..., None], out, a).astype(a.dtype)


def webp(a, quality, name):
    """`a` (0 to 1) as a webp's bytes; `quality` None: every number kept. The day's three numbers have nothing to do with each
    other and a webp mixes them as colours; the lamps' white walls came back in faint pink and green blotches."""
    im = Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8))
    out = io.BytesIO()
    im.save(out, "WEBP", method=6, **(dict(lossless=True, quality=90) if quality is None else dict(quality=quality)))
    back = np.asarray(Image.open(io.BytesIO(out.getvalue())).convert("RGB")).astype(float) / 255
    print(f"{name}: {im.size[0]} x {im.size[1]} px, {len(out.getvalue()) / 1e6:.2f} MB, off by {np.abs(back - a).mean() * 255:.2f} of 255 on average")
    return out.getvalue()


def calm(a, narrow=18, reach=5.0):
    """The lining of a door or the end of a wall is a strip of a few dots across, too few for the light's own filter
    (home_light.py clean): it left streaks there. Evened out along its length, except over the edge of a shadow."""
    if min(a.shape[:2]) > narrow or max(a.shape[:2]) < 3 * min(a.shape[:2]):
        return a
    n = int(2.5 * reach)
    b = np.moveaxis(a, int(a.shape[1] > a.shape[0]), 0)
    p = np.pad(b, ((n, n), (0, 0), (0, 0)), "edge")
    total, much = np.zeros_like(b), np.zeros((*b.shape[:2], 1), np.float32)
    level = lambda v: np.log(v.sum(axis=2, keepdims=True) + 1e-3)
    here, there = level(b), level(p)
    for i in range(2 * n + 1):
        w = np.exp(-(((i - n) / reach) ** 2) / 2 - ((there[i:i + len(b)] - here) / 0.35) ** 2 / 2)
        total += p[i:i + len(b)] * w
        much += w
    return np.moveaxis(total / much, 0, int(a.shape[1] > a.shape[0]))


def round_it(a, n):
    """Every dot's neighbours, `n` to each side and itself: one picture for each of them."""
    p = np.pad(a, [(n, n), (n, n)] + [(0, 0)] * (a.ndim - 2), "edge")
    return [p[i:i + a.shape[0], j:j + a.shape[1]] for i in range(2 * n + 1) for j in range(2 * n + 1)]


def still(a, reach=3.0):
    """Here and there the light's own filter (home_light.py clean) takes grain for a pattern and leaves it in: pale blotches on a
    wall. It shows where most dots stand off from the middle one of the nine round them, which they don't along the edge of a
    shadow. Evened out there, over what differs no more than the grain itself."""
    if min(a.shape[:2]) < 7:
        return a
    grey = a.sum(axis=2)
    middle = np.median(round_it(grey, 1), axis=0)
    grain = np.median(round_it(np.abs(grey - middle), 3), axis=0) / (soft(grey, 3) + 1e-6)
    much = np.clip((grain - 0.003) / 0.005, 0, 1)
    if not much.any():
        return a
    n = int(2 * reach)
    here, span = np.log(middle + 1e-5), 4 * grain + 0.02
    total, weight = np.zeros_like(a), np.zeros(grey.shape, np.float32)
    for (i, j), b, g in zip(((i, j) for i in range(-n, n + 1) for j in range(-n, n + 1)), round_it(a, n), round_it(here, n)):
        w = np.exp(-(i * i + j * j) / (2 * reach * reach) - ((g - here) / span) ** 2 / 2).astype(np.float32)
        total += b * w[:, :, None]
        weight += w
    return a + (total / weight[:, :, None] - a) * much[:, :, None].astype(np.float32)


def charts(light, head, more, data):
    """The light's pictures, with `more` of the sky's light a room; back come the four scales each chart is kept against."""
    size, dens, pad = head["size"], head["dens"], head["pad"]
    raw = [light[f"shell_{k}"].astype(np.float32) for k in LIGHTS]
    own = own_colours(head)
    pages = [np.zeros((size, size, 3), np.float32) for _ in range(2)]
    ways = [np.zeros((size, size, 2), np.float32) for _ in range(2)]
    tops = []
    for number, (c, (x, y, along)) in enumerate(zip(head["charts"], head["at"])):
        k = dens * c["fine"]
        w, h = (c["w"], c["h"]) if along else (c["h"], c["w"])
        w, h = max(1, int(np.ceil(w * k))), max(1, int(np.ceil(h * k)))
        inner = (slice(y + pad, y + pad + h), slice(x + pad, x + pad + w))
        whole = (slice(y, y + h + 2 * pad), slice(x, x + w + 2 * pad))
        lamps = balanced(raw[0][inner], own[room_no(head, c["room"])])
        day = np.stack([raw[i][inner].mean(axis=2) for i in (1, 2, 3)], axis=2)
        day[:, :, 0] *= help_at(head, more, room_no(head, c["room"]), dots(data, head, number, w, h)).reshape(h, w)
        if c["seen"]:
            both = shown(np.concatenate([lamps, day], axis=2), c["seen"], k, along)
            lamps, day = both[:, :, :3], both[:, :, 3:]
        lamps, day = calm(still(lamps)), np.concatenate([calm(still(day[:, :, i:i + 1])) for i in range(3)], axis=2)
        top = [min(MOST, max(1e-4, float(np.percentile(lamps.max(axis=2), 99.9)) * 1.02)), *[max(1e-4, float(np.percentile(day[:, :, i], 99.8)) * 1.02) for i in range(3)]]
        tops.append(top)
        for page, a in ((pages[0], held(lamps, top[0])), (pages[1], np.sqrt(np.clip(day / np.array(top[1:]), 0, 1)))):
            page[whole] = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), "edge")
        for page, a in ((ways[0], lamps.mean(axis=2)), (ways[1], day[:, :, 0])):
            v = way_of(a, k)
            page[whole] = np.pad(v if along else v[:, :, ::-1], ((pad, pad), (pad, pad), (0, 0)), "edge")
    return pages, ways, tops


def room_no(head, key):
    return key if isinstance(key, int) else next(i for i, r in enumerate(head["rooms"]) if r["key"] == key)


def helped(sky):
    return round(min(MOST_HELP, max(1.0, AIRY / max(sky, 1e-5))), 3)


def by_day(sky):
    t = min(1.0, max(0.0, (sky - DARK) / (LIGHT_ENOUGH - DARK)))
    return round(LEAST + (1 - LEAST) * (1 - t * t * (3 - 2 * t)), 3)


# ---------------------------------------------------------------- the light in the air
def places_in(head, pts):
    """Where points of the world lie in the home: u and d."""
    w = np.asarray(pts, float)[:, [0, 2]] - np.array(head["corner"])
    return np.stack([w @ np.array(head["u"]), w @ np.array(head["d"])], axis=1)


def spots_in(head, pts):
    """And how high: u, d and y."""
    return np.c_[places_in(head, pts), np.asarray(pts, float)[:, 1]]


def help_at(head, more, room, at):
    """How many times the sky's light counts at points (u, d, y) of a room (`more`: in each room's middle). Where it runs on into
    a room that gets less of that help, without a door, it starts from there: a wall that goes on from the one into the other
    showed a step in its light. A room over more floors than one may have its own by height: a stairwell with a big window at
    its top needs none there, and its foot stood in the dark beside a room that got it."""
    by_height = head.get("sky", {}).get(head["rooms"][room]["key"])
    if isinstance(by_height, list):
        heights, times = zip(*by_height)
        return np.exp(np.interp(at[:, 2], heights, np.log(times)))
    out = np.full(len(at), float(more[room]))
    for t in head["through"]:
        a, b = t[:2]
        if room not in (a, b) or b < 0 or t[8]:
            continue
        low, foot = more[b if room == a else a], max(head["rooms"][a]["y0"], head["rooms"][b]["y0"])
        if low >= more[room] or t[6] > foot + 0.05:
            continue
        p, q = np.array(t[2:4], float), np.array(t[4:6], float)
        way = q - p
        s = np.clip((at[:, :2] - p) @ way / max(way @ way, 1e-9), 0, 1)
        far = np.clip(np.linalg.norm(at[:, :2] - p - s[:, None] * way, axis=1) / RUNS_ON, 0, 1)
        out = np.minimum(out, low * (more[room] / low) ** (far * far * (3 - 2 * far)))
    return out


def dots(data, head, chart, w, h):
    """Where the dots of a chart lie in the home (u, d, y): along its picture, line by line."""
    v = np.flatnonzero(data["shell_S"] == chart)
    x, y, _ = head["at"][chart]
    on = np.c_[data["shell_L"][v] * head["size"], np.ones(len(v))]
    m = np.linalg.lstsq(on, spots_in(head, data["shell_P"][v]), rcond=None)[0]
    i, j = np.meshgrid(np.arange(w) + x + head["pad"] + 0.5, np.arange(h) + y + head["pad"] + 0.5)
    return np.c_[i.ravel(), j.ravel(), np.ones(i.size)] @ m


def rooms_at(head):
    """The number of the room each point of the grid lies in, or of the nearest one at that height (y, d, u)."""
    nu, ny, nd = head["probes"]["size"]
    lo, step, ys = (head["probes"][k] for k in ("lo", "step", "ys"))
    areas = [MultiPolygon([Polygon(list(zip(r[::2], r[1::2]))) for r in room["area"]]) for room in head["rooms"]]
    out = np.zeros((ny, nd, nu), int)
    for j, y in enumerate(ys):
        here = [i for i, r in enumerate(head["rooms"]) if r["y0"] - 0.2 <= y <= r["y1"] + 0.2] or range(len(areas))
        for k in range(nd):
            for i in range(nu):
                p = Point(lo[0] + i * step[0], lo[1] + k * step[1])
                out[j, k, i] = min(here, key=lambda q: areas[q].distance(p))
    return out


def air_of(light, head, more):
    """The grid of points: at each (y, d, u), six ways, what the lamps (three numbers), the sky, the flames and the sun's bounce
    give it. A point inside something takes its neighbours'. `more`: how many times a room's sky's light. And each point's room."""
    nu, ny, nd = head["probes"]["size"]
    of = rooms_at(head)
    lamps = balanced(light["probes_lamps"].astype(float), own_colours(head)[of.ravel()][:, None])
    a = np.concatenate([lamps, *[light[f"probes_{k}"].astype(float).mean(axis=2, keepdims=True) for k in LIGHTS[1:]]], axis=2).reshape(ny, nd, nu, 6, 6)
    d, u = np.meshgrid(*(head["probes"]["lo"][k] + np.arange(n) * head["probes"]["step"][k] for k, n in ((1, nd), (0, nu))), indexing="ij")
    at = np.stack([*(np.broadcast_to(v, (ny, nd, nu)) for v in (u, d)), np.broadcast_to(np.array(head["probes"]["ys"], float)[:, None, None], (ny, nd, nu))], axis=-1)
    for room in np.unique(of):
        mine = of == room
        a[mine, :, 3] *= help_at(head, more, room, at[mine])[:, None]
    ok = light["valid"].reshape(ny, nd, nu).copy()
    every = a.sum(axis=(3, 4))                                    # next to no light at all: inside a basket or a box, whose foot of a wardrobe beside it went dark
    for room in np.unique(of):
        mine = of == room
        ok[mine & (every < 0.04 * np.median(every[mine]))] = False
    for _ in range(12):
        if ok.all():
            break
        total, n = np.zeros_like(a), np.zeros(ok.shape)
        for axis, weight in ((0, 0.6), (1, 1.0), (2, 1.0)):
            for step in (-1, 1):
                o, v = np.roll(ok, step, axis), np.roll(a, step, axis)
                edge = [slice(None)] * 3
                edge[axis] = 0 if step == 1 else -1
                o = o.copy()
                o[tuple(edge)] = False
                total += v * (o * weight)[..., None, None]
                n += o * weight
        new = ~ok & (n > 0)
        a[new] = total[new] / n[new][:, None, None]
        ok = ok | new
    return a, of


def air_at(a, head, pts, n, through=0.0):
    """What the air's light gives a face at `pts` that looks to `n`: the lamps' three numbers, the sky's, the flames', the
    bounce. `through`: how much of it comes through from its other side."""
    nu, ny, nd = head["probes"]["size"]
    lo, step, ys = (np.array(head["probes"][k], float) for k in ("lo", "step", "ys"))
    u, d = np.array(head["u"]), np.array(head["d"])
    w = pts[:, [0, 2]] - np.array(head["corner"])
    at = [np.interp(pts[:, 1], ys, np.arange(ny)), np.clip((w @ d - lo[1]) / step[1], 0, nd - 1), np.clip((w @ u - lo[0]) / step[0], 0, nu - 1)]
    way = np.stack([n[:, [0, 2]] @ u, n[:, 1], n[:, [0, 2]] @ d], axis=1)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    share = np.stack([way[:, k // 2] ** 2 * np.where((way[:, k // 2] > 0) == (k % 2 == 0), 1 - through, through) for k in range(6)], axis=1)
    low = [np.floor(v).astype(int) for v in at]
    out = np.zeros((len(pts), 6))
    for c in range(8):
        i = [np.minimum(low[k] + (c >> k & 1), m - 1) for k, m in enumerate((ny, nd, nu))]
        weight = np.prod([np.where(c >> k & 1, at[k] - low[k], 1 - at[k] + low[k]) for k in range(3)], axis=0)
        out += np.einsum("n,nq,nqv->nv", weight, share, a[i[0], i[1], i[2]])
    return out


def shade_light(a, head, pts, n):
    """By day a lamp's shade is lit as all round it is. It has no light of its own in home_light.py (it stops none, so the lamp
    in it shines out): it gets the air's, a good part of it through from the other side. The sky's, the flames', the bounce."""
    return air_at(a, head, pts, n, 0.4)[:, 3:]


def run_in(rows, pts, n, faces, a, head, far=0.2, black=0.03):
    """A corner that stands in a wall, or in the board that meets this one there, got no light at all, and a long plain face
    (the board over a door in a room's corner, a post two metres tall) went black towards it. It gets what the air has there
    (`a`), as much of that as the face's corners in the open take. A short face keeps its dark: there things touch."""
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    e = e[((n[e[:, 0]] * n[e[:, 1]]).sum(axis=1) > 0.95) & (np.linalg.norm(pts[e[:, 0]] - pts[e[:, 1]], axis=1) > far)]
    if not len(e):
        return rows
    some = np.unique(e)
    air = np.zeros_like(rows)
    air[some] = air_at(a, head, pts[some], n[some])
    lamps, sky = air[:, :3].sum(axis=1), air[:, 3]
    dark = ((rows[:, :3].sum(axis=1) < black * lamps) | (lamps < 1e-3)) & ((rows[:, 3] < black * sky) | (sky < 1e-4)) & ((lamps >= 1e-3) | (sky >= 1e-4))
    e = e[dark[e[:, 0]] & ~dark[e[:, 1]]]
    if not len(e):
        return rows
    i, j = e.T
    share, out = np.clip(rows[j] / np.maximum(air[j], 1e-5), 0, 1.2), rows.astype(float)
    many = np.bincount(i, minlength=len(rows))
    k = np.flatnonzero(many)
    for c in range(rows.shape[1]):
        out[k, c] = np.maximum(rows[k, c], 0.85 * air[k, c] * np.bincount(i, share[:, c], len(rows))[k] / many[k])
    return out


def volume(a, of, on):
    """The grid as the page reads it, each number as the square root of its share of one scale. `on`: how far each room's lamps
    are on by day."""
    scale = [max(1e-4, float(np.percentile(a[..., i:j], 99.8))) for i, j in ((0, 3), (3, 4), (4, 5), (5, 6))]
    v = np.sqrt(np.clip(a / np.array([scale[0]] * 3 + scale[1:]), 0, 1))
    v = np.round(v * 255).astype(np.uint8)                   # y, d, u, way, number
    # Two boxes of four numbers a point, the six ways one above the other: way, y, d, u, (lamps and sky | flames, sun, how far
    # the lamps there are on by day, 0).
    v = v.transpose(3, 0, 1, 2, 4)
    first = v[..., :4]
    share = np.broadcast_to(np.round(np.sqrt(np.array(on))[of] * 255).astype(np.uint8), v.shape[:-1])
    second = np.concatenate([v[..., 4:], share[..., None], np.zeros((*v.shape[:-1], 1), np.uint8)], axis=-1)
    return first.tobytes() + second.tobytes(), [round(s, 5) for s in scale]


def pack(work, path):
    head_ = json.loads((work / "rooms.json").read_text(encoding="utf-8"))
    data, pieces_, light = np.load(work / "rooms.npz"), np.load(work / "pieces.npz"), np.load(work / "light.npz")
    rows_ = head_["palette"]
    kinds = np.array([head_["kinds"].index(r["kind"]) for r in rows_])
    glows, shades = np.array([r["kind"] in GLOWS for r in rows_]), np.array([r["kind"] == "shade" for r in rows_])
    sheer, seals = head_["kinds"].index("sheer"), np.array([r["mat"] == "seal" for r in rows_])
    out, pieces, blobs, i = Out(), [], [], 0
    for p in head_["pieces"]:
        groups, mine = [], []
        for kind in p["groups"]:
            mine.append((kind, *[pieces_[f"{i}_{c}"] for c in "PNTMF"]))
            i += 1
        lo = np.min([g[1].min(axis=0) for g in mine], axis=0)
        for kind, P, N, T, M, F in mine:
            q, t = np.round((P - lo) / STEP).astype(int), np.round(T / GRAIN).astype(int)
            assert q.max() < 65536 and 0 <= t.min() and t.max() < 65536, (p["name"], q.max(), t.min(), t.max())
            out.put(q, 16)
            out.put(octa(N), 8)
            out.put(t, 16)
            out.put(M, 8)
            out.put(F.ravel(), 24)
            groups.append([kind, len(P), len(F) * 3])
        blobs.append(mine)
        pieces.append([*[round(float(v), 5) for v in lo], groups, int(p["big"])])
    rooms = head_["rooms"]
    own_sky = [head_.get("sky", {}).get(r["key"]) for r in rooms]
    more = [s if s and not isinstance(s, list) else helped(mean_seen(work, i, "sky")) for i, s in enumerate(own_sky)]
    # The light of each piece in each of its places, in the order the pieces' corners were lit.
    lit = np.concatenate([light["things_lamps"].astype(float), *[light[f"things_{k}"].astype(float).mean(axis=1, keepdims=True) for k in LIGHTS[1:]]], axis=1)
    air, air_rooms = air_of(light, head_, more)
    own = own_colours(head_)
    at, every, leaves = 0, [], [p for p in head_["places"] if "shut" in p]
    for p in head_["places"]:
        for kind, P, N, T, M, F in blobs[p["piece"]]:
            if kind == 2:
                continue
            n = len(P)
            rows, pts, room = lit[at:at + n], data["things_P"][at:at + n], room_no(head_, p["room"])
            here = np.full(n, room)
            if "door" in p:
                sides = sides_of(head_, p, float(P[:, 0].min() + P[:, 0].max()) / 2)
                p["sides"] = [room if s is None else s for s in sides]
                here = by_side(N, room, p["sides"])
            rows[:, :3] = balanced(rows[:, :3], own[here])
            for r in np.unique(here):
                rows[here == r, 3] *= help_at(head_, more, r, spots_in(head_, pts[here == r]))
            at += n
            if "door" not in p:
                a = math.radians(p["turn"])
                turn = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
                rows = uncovered(rows, P @ turn.T + np.array([p["u"], p["y"], p["d"]]), N @ turn.T, leaves)
                rows = run_in(rows, pts, data["things_N"][at - n:at], F, air, head_)
            rows = evened(eased(lonely(rows, N, F), F), pts, N, F)
            thing = head_["pieces"][p["piece"]]
            if thing.get("slim"):
                # A piece put in its place looks to -z in its own axes; a room's own bunch ("frames:hall", and "frames:stairs in
                # landing ..." where it was cut at another room's edge) was built in the house's.
                turned, whole = data["things_N"][at - n:at], thing["name"].split(" in ")[0].rpartition(":")[2] in {r["key"] for r in head_["rooms"]}
                plan = np.stack([turned[:, [0, 2]] @ np.array(head_["u"]), turned[:, [0, 2]] @ np.array(head_["d"])], axis=1)
                rows = slim_light(rows, pts, turned, front_by_plan(places_in(head_, pts), plan, head_["rooms"][room]["area"]) if whole else N[:, 2] < -0.9)
            rows = seal_light(rows, pts, seals[M.astype(int)])
            if "door" in p:
                rows = leaf_light(rows, P, N, [s is None for s in sides])
            elif thing["name"].startswith("print_"):
                rows = front_light(rows, P, N)
            elif thing["name"].startswith("skirting:"):
                rows = skirting_light(rows, P, N)
            rows = sheer_light(rows, pts, N, kinds[M.astype(int)], sheer)
            rows[glows[M.astype(int)]] = 0
            shade = shades[M.astype(int)]
            if shade.any():
                rows[shade, 3:] = shade_light(air, head_, pts[shade], data["things_N"][at - n:at][shade])
            every.append(rows)
    assert at == len(lit), "the light was made for other rooms: run tools/home_light.py again"
    every = np.concatenate(every)
    scale = [float(np.percentile(v, 99.7)) if len(v) else 1e-4 for v in (every[every[:, a] > 0][:, a:b] for a, b in ((0, 3), (3, 4), (4, 5), (5, 6)))]
    scale[0] = min(MOST, scale[0])
    out.put(np.round(np.concatenate([held(every[:, :3], scale[0]), *[held(every[:, i:i + 1], scale[i - 2]) for i in (3, 4, 5)]], axis=1) * 255), 8)

    pages, ways, tops = charts(light, head_, more, data)
    tops = np.array(tops)
    shell = [None] * len(head_["rooms"])
    f0 = 0
    of = {}
    for room, start, m, nf in head_["faces"]:
        of.setdefault(room, []).append((start, m, f0, nf))
        f0 += nf
    for room in range(len(head_["rooms"])):
        idx, tri, n = [], [], 0
        for start, m, f, nf in of.get(room, []):
            idx.append(np.arange(start, start + m))
            tri.append(data["shell_F"][f:f + nf] - start + n)
            n += m
        idx, tri = np.concatenate(idx), np.concatenate(tri)
        r = lambda k, d: [round(float(v), d) for v in data[f"shell_{k}"][idx].ravel()]
        shell[room] = dict(p=r("P", 4), n=r("N", 4), t=r("T", 4), l=r("L", 5), m=[int(v) for v in data["shell_M"][idx]], a=[int(v) for v in data["shell_A"][idx]],
                           s=[round(float(v), 4) for v in tops[data["shell_S"][idx]].ravel()], i=[int(v) for v in tri.ravel()])
        if "shell_J" in data and data["shell_J"][idx].any():
            shell[room]["j"] = data["shell_J"][idx].ravel().tolist()
    round_ = [[mean_seen(work, i, "lamps"), round(mean_seen(work, i, "sky") * more[i], 5)] for i in range(len(rooms))]
    on = [head_.get("by_day", {}).get(r["key"], by_day(sky)) for r, (_, sky) in zip(rooms, round_)]
    air, air_scale = volume(air, air_rooms, on)
    print("by day (the sky's light, how many times more, the lamps on):", " ".join(f"{r['key']} {sky:.3f} x{m:.1f} {o:.2f}" for r, (_, sky), m, o in zip(rooms, round_, more, on)))
    keep = [[l["kind"], next(i for i, r in enumerate(rooms) if r["key"] == l["room"]), *[round(v, 2) for v in l["at"]]] for l in head_["lamps"] if l["kind"] in KEPT]
    shine = sorted([next(i for i, r in enumerate(rooms) if r["key"] == l["room"]), *[round(v, 3) for v in l["at"]], SHINE[l["kind"]]] for l in head_["lamps"] if l["kind"] in SHINE and not l.get("season"))
    strips = [[round(a - b, 3) for a, b in zip(l["at"], (head_["corner"][0], 0, head_["corner"][1]))] for l in head_["lamps"] if l["kind"] == "strip"]
    head = dict(
        kinds=head_["kinds"], rooms=[r["key"] for r in rooms], step=STEP, grain=GRAIN, scale=[round(s, 5) for s in scale],
        palette=[[r["color"], int(k), r["rough"], r["metal"]] for r, k in zip(rows_, kinds)], pieces=pieces,
        places=[[p["piece"], next(i for i, r in enumerate(rooms) if r["key"] == p["room"]), round(p["u"], 4), round(p["y"], 4), round(p["d"], 4), round(p["turn"], 2), SEASONS[p["season"]], *p.get("door", []), *p.get("sides", [])] for p in head_["places"]],
        shell=shell, lamps=keep, shine=shine, strips=strips, through=head_["through"], bright=BRIGHT,
        seen=[[*[round(v, 3) for v in r["eye"]], *r["box"], r["y1"], *round_[i]] for i, r in enumerate(rooms)], byDay=on,
        floors=[r["y0"] for r in rooms], areas=[r["area"] for r in rooms],
        corner=[round(v, 5) for v in head_["corner"]], u=[round(v, 6) for v in head_["u"]], d=[round(v, 6) for v in head_["d"]], floor=0,
        origin=[round(v, 5) for v in head_["origin"]], ground=round(head_["ground"], 4),
        volume=dict(head_["probes"], scale=air_scale), zones=head_.get("zones", []), open=head_["bright"],
    )
    with ProcessPoolExecutor(8) as pool:
        sheet = seen(work, head_, pool, more)
    half = lambda p: p.reshape(head_["size"] // 2, 2, head_["size"] // 2, 2, 3).mean(axis=(1, 3))
    small = lambda p: p.reshape(head_["size"] // 4, 4, head_["size"] // 4, 4, 2).mean(axis=(1, 3))
    way = np.concatenate([small(w) for w in ways], axis=1) * 0.5 + 0.5
    raw = json.dumps(head, separators=(",", ":")).encode() + b"\n" + b"".join(out.parts)
    parts = dict(inside=gzip.compress(raw, 9, mtime=0), lamps=webp(pages[0], None, "lamps"), day=webp(half(pages[1]), None, "day"),
                 way=webp(np.concatenate([way, np.full((*way.shape[:2], 1), 0.5)], axis=2), 80, "way"), seen=webp(sheet, 88, "seen"), volume=air)
    line = json.dumps(dict(home=head_["key"], version=1, parts=[[k, len(v)] for k, v in parts.items()]), separators=(",", ":")).encode() + b"\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(line + b"".join(parts.values()))
    print(f"{path.name}: {len(pieces)} pieces in {len(head['places'])} places, {len(every)} lit corners, scales {[round(s, 3) for s in scale]}, {len(raw) / 1e6:.2f} MB unpacked; "
          + ", ".join(f"{k} {len(v) / 1e6:.2f}" for k, v in parts.items()) + f"; {path.stat().st_size / 1e6:.2f} MB in all")


if __name__ == "__main__":
    pack(Path(sys.argv[1]), Path(sys.argv[2]))
