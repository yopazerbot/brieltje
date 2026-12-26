"""The rooms of the café Sparrenhof and their light, as the game reads them (web/src/world/sparrenhofRooms.ts).

  tools/.venv python tools/sparrenhof_pack.py <work dir of tools/sparrenhof_inside.py> [--seen: only the last picture]
                                              [--cafe corner_cafe: another café, made the same way: <name>_inside.bin ...]

Writes web/public/models/:
- sparrenhof_inside.bin and sparrenhof_inside_low.bin (Low and phones), gzipped: a line of JSON (what things are made of, the
  pieces, where each stands), then plain numbers, laid out so that they pack well (`Out`);
- sparrenhof_lamps.webp and sparrenhof_day.webp, and both at half the size (_low): the light on the floors, walls and ceilings.
  The first holds the lamps' in red, green and blue; the second the sky's, the flames' and the sun's bounce;
- sparrenhof_seen.webp: each room as seen all round from its middle, by its lamps and by the sky, sharp and ever more blurred,
  for what shines in it (`seen`).

A piece is written once, its light once for every place it stands in. Low's things take theirs from the full ones
(tools/cafe_low_light.py). Light is kept as a square root, so the dark has steps
as fine as the bright: a corner's against one scale for the whole house, a wall's against the wall's own brightest.
"""
import gzip
import importlib
import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cafe_low_light import as_full  # noqa: E402

CAFE = sys.argv[sys.argv.index("--cafe") + 1] if "--cafe" in sys.argv else "sparrenhof"
plan, own = importlib.import_module(f"{CAFE}_plan"), importlib.import_module(f"{CAFE}_rooms")
KEY, ROOMS, SEEN, Rooms, corners, world, world_way = own.KEY, own.ROOMS, own.SEEN, own.Rooms, own.corners, own.world, own.world_way

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/public/models"
STEP = 0.00025          # metres a step of a place in a piece (a rooms module may have its own: a hall longer than 16 m)
GRAIN = 0.0003          # and of its grain
LIGHTS = ("lamps", "sky", "flames", "sun")
SEASONS = {None: 0, "christmas": 1, "!christmas": 2}
KINDS = ["plain", "wood", "paint", "metal_paint", "metal", "gloss", "leather", "cloth", "wax", "marble", "mirror", "wicker", "leaves", "needles", "shade", "glow", "glow_soft",
         "fire", "flame", "glass", "picture", "tile_cream", "tile_marbled", "tile_quarry", "tile_wall", "boards", "boards_wall", "boards_ceiling", "plaster", "plaster_rough", "brick_painted",
         "tile_cement", "tile_frieze", "tile_check", "plaster_smoke", "lace", "opal", "marble_worn",              # the café on the corner's (web/src/world/cafeTiles.ts)
         "tile_octagon", "paper_pub", "boards_pub", "planks", "mirror_dim", "paint_old", "shade_woven"]           # the café by the church's (web/src/world/keetLook.ts)
OWN = KINDS.index("tile_cement")                            # from here on only in the file of a café that has them: the others' shaders do without
WARM = np.array([1.0, 0.75, 0.48])                          # a lamp's light, as in tools/sparrenhof_inside.py
GLOWS = {"glow", "glow_soft", "fire", "flame", "shade", "opal", "shade_woven"}
# The pieces big enough to throw a shadow in the sun that falls in, and to be seen from out of doors.
BIG = ("chair", "stool", "high_chair", "armchair", "bench", "table", "high_table", "counter", "back_bar", "hearth", "floor_vase", "coat_stand", "football_table", "sideboard", "buffet", "stage", "drums",
       "speaker", "amp", "keyboard", "tree", "range", "work_table", "sink_line", "fridges", "shelf_line", "frames", "woodwork", "roof", "radiator", "door_leaf", "wc", "basin", "coat_rack", "pot_plant")
BIG = getattr(own, "BIG", BIG)
THIN = getattr(own, "THIN", set())                          # cloth the light comes through: each of its sides takes part of the other's
THREADS = getattr(own, "THREADS", set())                    # a lamp's fringe: a little of the light behind it comes through
PAD = getattr(own, "PAD", ())                               # kinds named though nothing here is of them: then it shares another café's shader programs
STEP, GRAIN = getattr(own, "STEP", STEP), getattr(own, "GRAIN", GRAIN)
LOW_LIGHT = getattr(own, "LOW_LIGHT", 1)                    # Low's pictures of the light this many times smaller yet, for a café a phone has around it from the start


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
    """A direction in two numbers of 0 to 255."""
    size = np.abs(n).sum(axis=1, keepdims=True)
    assert (size > 1e-6).all(), "a corner without a direction"
    n = n / size
    low = n[:, 1] < 0
    x, z = n[:, 0].copy(), n[:, 2].copy()
    x[low], z[low] = (1 - np.abs(n[low, 2])) * np.where(n[low, 0] < 0, -1, 1), (1 - np.abs(n[low, 0])) * np.where(n[low, 2] < 0, -1, 1)
    return np.round((np.stack([x, z], 1) * 0.5 + 0.5) * 254).astype(int)


def balanced(a):
    """The lamps' warm light as a camera set for such a room takes it: a good fifth of its colour less (the game's own grading
    makes a warm light stronger than an eye that has got used to it sees it)."""
    grey = a @ np.array([0.25, 0.6, 0.15])
    return a * 0.78 + grey[..., None] * 0.22


def held(a, top):
    """Light kept against `top`: what is brighter keeps its colour (cut off colour by colour it turned yellow, then green)."""
    return np.sqrt(np.clip(a / top / np.maximum(1, a.max(axis=-1, keepdims=True) / top), 0, 1))


def wall_lamps(rooms):
    """The lamps that light the wall behind them too (`wall` in tools/sparrenhof_things.py: how strong), wider than the cone
    their light was worked out with: (the room, where, which way, how strong), in the model's own frame."""
    out = []
    for p in rooms.places:
        a = np.radians(p["turn"])
        ry = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])
        out += [(p["room"], world(ry @ np.array(l["at"]) + np.array([p["u"], p["y"], p["d"]])), world_way(ry @ np.array(l["way"])), l["wall"]) for l in rooms.pieces[p["piece"]].lamps if "wall" in l]
    return out


def on_wall(lamps, room, pts, n):
    """What those lamps add at points of a room with normals `n`: soft at its edge, no brighter near by than at 0.6 m (one
    corner so close would light a whole face), nothing any more from 1.7 m on."""
    step = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
    out = np.zeros((*pts.shape[:-1], 3))
    for there, at, way, strong in lamps:
        to = pts - at
        far = np.linalg.norm(to, axis=-1)
        if there == room and far.min() < 1.7:
            e = np.clip(-(to * n).sum(axis=-1) / far, 0, 1) / np.maximum(far, 0.6) ** 2 * step(0.2, 0.85, to @ way / far) * (1 - step(1.0, 1.7, far))
            out += strong * e[..., None] * balanced(WARM)
    return out


def light_of(work, version):
    """Each light a corner, in the order the pieces stand in: columns lamps r, g, b, sky, flames, sun."""
    got = {}
    for season, tail in ((None, ""), ("christmas", "_xmas"), ("!christmas", "_plain")):
        rows = [np.load(work / f"{version}{tail}_{k}.npy").astype(float) for k in LIGHTS]
        got[season] = np.concatenate([balanced(rows[0]), *[r.mean(axis=1, keepdims=True) for r in rows[1:]]], axis=1)
    return got


def eased(light, faces):
    """A corner that lies in or against something else got no light, and would darken a whole face: it takes a share of what
    the corners round it have."""
    f = np.concatenate([faces, faces[:, [1, 2, 0]], faces[:, [2, 0, 1]]])
    total, n = np.zeros_like(light), np.zeros(len(light))
    for j in (1, 2):
        np.add.at(total, f[:, 0], light[f[:, j]])
        np.add.at(n, f[:, 0], 1)
    return np.maximum(light, 0.4 * total / np.maximum(n, 1)[:, None])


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
    out = light.astype(float)
    for _ in range(rounds):
        mean = out[:, :3].mean(axis=1) + out[:, 3:].sum(axis=1) * 0.2 + 1e-6
        w = way / (1 + ((mean[i] - mean[j]) / (0.22 * (mean[i] + mean[j]))) ** 2)
        total, weight = out.copy(), np.ones(len(out))
        for c in range(out.shape[1]):
            total[:, c] += np.bincount(i, w * out[j, c], len(out))
        weight += np.bincount(i, w, len(out))
        out = total / weight[:, None]
    return out


def shone_through(rows, pts, n, thin):
    """Thin cloth before a window glows with what falls on its back: a corner takes part of the light of its twin, in the same
    spot on the other side, the less the more it is turned aside (there the light goes a longer way through the cloth): the
    sides of its folds stay dark. `n`: as the piece was built, the window behind it along z. The lamps' light counts for more
    on both sides, most towards the street: at night a café's curtains are a warm red from within and glow from without."""
    here, there = both_sides(pts, n, thin)
    out = rows.copy()
    out[here] = rows[here] * 0.75 + rows[there] * (0.1 + 0.55 * np.abs(n[here, 2:3]) ** 1.5)
    out[here, :3] += rows[here, :3] * 0.65 + rows[there, :3] * np.where(n[here, 2:3] > 0, 1.0, 0.0) * np.abs(n[here, 2:3]) ** 1.5
    return out


def through_threads(rows, pts, n, which):
    """A fringe before a lamp: a little of the light on the back of its threads comes round them, and right beside the bulb
    they stay gold (as bright as they are there, they would be a white band)."""
    here, there = both_sides(pts, n, which)
    out = rows.copy()
    out[here] = rows[here] * 0.85 + rows[there] * 0.12
    out[here, :3] /= 1 + out[here, :3].mean(axis=1, keepdims=True) / 1.8
    return out


def both_sides(pts, n, which):
    """Of the corners `which`: those with a twin in the same spot on the other side, and their twins."""
    i = np.flatnonzero(which)
    side = (n[i] @ np.array([0.36, 0.48, 0.8]) > 0).astype(np.int64)[:, None]
    here, there = (np.concatenate([np.round(pts[i] / 1e-4).astype(np.int64), s], 1) for s in (side, 1 - side))
    names, k = np.unique(np.concatenate([here, there]), axis=0, return_inverse=True)
    at = np.full(len(names), -1)
    at[k.ravel()[:len(i)]] = i
    twin = at[k.ravel()[len(i):]]
    return i[twin >= 0], twin[twin >= 0]


def leaf_light(rows, z, n):
    """A door's leaf swings, and its light was worked out as it stands at first: each of its sides gets that side's own light
    without what its panels and handle cast on it. A moulding's edge lies on one side and gets that side's too, the leaf's own
    edge goes from the one to the other. `z`, `n`: how far each corner is from the leaf's middle and which way it looks, both
    as the leaf was built (not as it hangs in the café: in a door along the other wall the sides changed places)."""
    flat = np.abs(n[:, 2]) > 0.9
    side = [rows[flat & (n[:, 2] * s > 0)] for s in (-1, 1)]
    mean = [np.percentile(r, 75, axis=0) if len(r) else rows.mean(axis=0) for r in side]
    t = np.where(flat, n[:, 2] > 0, np.clip(0.5 + z / 0.016, 0, 1))[:, None]
    even = mean[0] * (1 - t) + mean[1] * t
    return even * 0.75 + np.clip(rows, 0.6 * even, 1.5 * even) * 0.25


def lit(work, low):
    """A version of the rooms, and every group of every piece in each of its places with the light at its corners (tools/cafe_low_light.py `as_full`)."""
    rooms = Rooms(low)
    light, at = light_of(work, "light" if low else "full"), {s: 0 for s in SEASONS}
    glows, thin = np.array([r["kind"] in GLOWS for r in rooms.palette.rows]), np.array([r["mat"] in THIN for r in rooms.palette.rows])
    threads = np.array([r["mat"] in THREADS for r in rooms.palette.rows])
    colours = np.array([f"{r['mat']} {r['color']}" for r in rooms.palette.rows])
    places, twins, every, near = {}, {}, [], wall_lamps(rooms)
    for p in rooms.places:                                      # told by what stands where: Low may leave pieces out, so their number won't do
        spot = (p["piece"].partition("{")[0], *(round(float(p[k]), 3) for k in ("u", "d", "y", "turn")))
        twins[spot] = twins.get(spot, 0) + 1
        places[id(p)] = (*spot, twins[spot])
    for p, g, _, pts, ways in corners(rooms):
        n = len(pts)
        rows = light[p["season"]][at[p["season"]]:at[p["season"]] + n]
        at[p["season"]] += n
        faces, normals, made = np.concatenate(g["F"]), np.concatenate(g["N"]), np.concatenate(g["M"])
        rows = evened(eased(rows, faces), pts, normals, faces)
        if p.get("door", (0, -1))[1] >= 0:                      # not what only stands by one
            rows = leaf_light(rows, np.concatenate(g["P"])[:, 2], normals)
        if thin[made].any():
            rows = shone_through(rows, pts, normals, thin[made])
        if threads[made].any():
            rows = through_threads(rows, pts, normals, threads[made])
        rows[:, :3] += on_wall(near, p["room"], pts, ways)
        rows[glows[made]] = 0
        name = next(k for k, v in rooms.pieces[p["piece"]].groups.items() if v is g).partition(":")[2]
        every.append(((places[id(p)], name), (p["piece"], name), np.concatenate(g["P"]), normals, colours[made], faces, rows))
    assert all(at[s] == len(light[s]) for s in SEASONS), "the light was made for other rooms: run tools/sparrenhof_inside.py again"
    return rooms, every


def pack(work, low):
    rooms, every = lit(work, low)
    every = np.concatenate(as_full(every, lit(work, False)[1]) if low else [e[-1] for e in every])
    kinds = np.array([KINDS.index(r["kind"]) for r in rooms.palette.rows])
    names, out, pieces = list(rooms.pieces), Out(), []
    for name in names:
        groups, lo = [], None
        gs = [({"cut": 1, "glass": 2, "net": 3}[n.split(":")[1]] if ":" in n else 0, g) for n, g in rooms.pieces[name].groups.items()]
        P = [np.concatenate(g["P"]) for _, g in gs]
        lo = np.min([p.min(axis=0) for p in P], axis=0)
        for (kind, g), p in zip(gs, P):
            T, F = np.concatenate(g["T"]), np.concatenate(g["F"])
            q = np.round((p - lo) / STEP).astype(int)
            t = np.round(T / GRAIN).astype(int)
            assert q.max() < 65536 and 0 <= t.min() and t.max() < 65536, (name, q.max(), t.min(), t.max())
            out.put(q, 16)
            out.put(octa(np.concatenate(g["N"])), 8)
            out.put(t, 16)
            out.put(np.concatenate(g["M"]), 8)
            out.put(F.ravel(), 24)
            groups.append([kind, len(p), len(F) * 3])
        pieces.append([*[round(float(v), 5) for v in lo], groups, int(name.startswith(BIG))])
    # the light of each piece in each of its places
    lit_by = [every[every[:, a].nonzero()[0]][:, a:b] for a, b in ((0, 3), (3, 4), (4, 5), (5, 6))]
    scale = [float(np.percentile(rows, 99.7)) if len(rows) else 1.0 for rows in lit_by]        # 1: no fire burns in there
    out.put(np.round(np.concatenate([held(every[:, :3], scale[0]), *[held(every[:, i:i + 1], scale[i - 2]) for i in (3, 4, 5)]], axis=1) * 255), 8)
    # the floors, walls and ceilings
    info = np.load(work / "charts.npz")
    dens, pad = float(info["dens"]), int(info["pad"])
    tops = charts(work, rooms, info, write=not low)
    shell = []
    for room in ROOMS:
        P, N, T, L, M, S, F, A, n = [], [], [], [], [], [], [], [], 0
        for f in rooms.faces:
            if f["room"] != room:
                continue
            c = f["chart"]
            x0, y0, along = info["at"][c]
            q = f["at"] * dens * rooms.charts[c]["fine"] + pad
            ring = world(f["P"])
            k = len(ring)
            P.append(ring), N.append(np.tile(world_way(f["N"]) / np.linalg.norm(f["N"]), (k, 1))), T.append(f["uv"])
            L.append(((q if along else q[:, ::-1]) + np.array([x0, y0])) / SIZE)
            M.append(np.full(k, f["mat"])), S.append(np.tile(tops[c], (k, 1))), A.append(np.full(k, int(bool(along))))
            turn = np.cross(ring[1] - ring[0], ring[2] - ring[0]) @ N[-1][0] > 0
            F += [t if turn else t[::-1] for t in ([n, n + i, n + i + 1] for i in range(1, k - 1))]
            n += k
        shell.append(dict(p=[round(float(v), 4) for v in np.concatenate(P).ravel()], n=[round(float(v), 4) for v in np.concatenate(N).ravel()], t=[round(float(v), 4) for v in np.concatenate(T).ravel()],
                          l=[round(float(v), 5) for v in np.concatenate(L).ravel()], m=[int(v) for v in np.concatenate(M)], a=[int(v) for v in np.concatenate(A)], s=[round(float(v), 4) for v in np.concatenate(S).ravel()], i=[int(v) for t in F for v in t]))
    means = [[mean_seen(work, r, what) for what in ("lamps", "sky")] for r in ROOMS]
    lamps = []
    for p in rooms.places:
        a = np.radians(p["turn"])
        ry = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])
        for l in rooms.pieces[p["piece"]].lamps:
            if l["kind"] in ("pendant", "cage", "shade", "globe", "panel", "fire", "par"):
                q = world(ry @ np.array(l["at"]) + np.array([p["u"], p["y"], p["d"]]))
                lamps.append([l["kind"], ROOMS.index(p["room"]), *[round(float(v), 2) for v in q]])
    head = dict(
        kinds=[n if i < OWN or i in kinds or n in PAD else "" for i, n in enumerate(KINDS)], rooms=ROOMS, step=STEP, grain=GRAIN, scale=[round(s, 5) for s in scale],
        palette=[[r["color"], int(k), r["rough"], r["metal"]] for r, k in zip(rooms.palette.rows, kinds)],
        pieces=pieces, places=[[names.index(p["piece"]), ROOMS.index(p["room"]), round(p["u"], 4), round(p["y"], 4), round(p["d"], 4), round(p["turn"], 2), SEASONS[p["season"]], *p.get("door", [])] for p in rooms.places],
        shell=shell, lamps=lamps, seen=[[*[round(float(v), 3) for v in SEEN[r][0]], *SEEN[r][1], *m] for r, m in zip(ROOMS, means)], through=through(rooms), bright=BRIGHT, corner=[round(plan.CORNER[i] - plan.ORIGIN[i], 5) for i in (0, 1)], u=[round(v, 6) for v in plan.UVEC], d=[round(v, 6) for v in plan.DVEC], floor=plan.FL)
    while PAD and not head["kinds"][-1]:                       # as long as the other café's list, for its shaders to be the same
        head["kinds"].pop()
    if hasattr(own, "in_shade"):
        head["sunless"] = own.in_shade(head["through"])         # openings to outside the sun never comes in by: the look counts them out
    raw = json.dumps(head, separators=(",", ":")).encode() + b"\n" + b"".join(out.parts)
    path = OUT / f"{CAFE}_inside{'_low' if low else ''}.bin"
    path.write_bytes(gzip.compress(raw, 9, mtime=0))
    print(f"{path.name}: {len(pieces)} pieces in {len(rooms.places)} places, {len(every)} lit corners, scales {[round(s, 3) for s in scale]}: {len(raw) / 1e6:.2f} MB, packed {path.stat().st_size / 1e6:.2f} MB")


SIZE = 2048


def through(rooms):
    """The openings one sees through from room to room or outside (-1): the two rooms, its ends (u, d), its foot and its head over
    the floor, its door, and whether a shut door is seen through (glass)."""
    doors = [(d["wall"], np.mean([q for l in d["leaves"] for q in (l["a"], l["b"])], axis=0), d["id"], any(l["glass"] for l in d["leaves"])) for d in plan.DOORS]
    got = {}
    for s in rooms.sides:
        for a, b, lo, hi in s.holes or ([(own.ARCH[0] - own.ARCH[2], own.ARCH[0] + own.ARCH[2], 0.0, own.ARCH[1] + own.ARCH[2])] if s.arch else []):
            key = (s.wall.name, s.axis, round(a, 3), round(b, 3), round(lo, 3))
            got.setdefault(key, [s, hi, {}])[2][s.sign] = ROOMS.index(KEY[s.room["n"]])
    out = []
    for (wall, axis, a, b, lo), (s, hi, sides) in sorted(got.items()):
        u0, u1, d0, d1 = s.wall.box
        at = (d0 + d1) / 2 if axis == "u" else (u0 + u1) / 2
        ends = [(a, at), (b, at)] if axis == "u" else [(at, a), (at, b)]
        i = 0 if axis == "u" else 1
        door = next(((name, glass) for w, mid, name, glass in doors if w == wall and a - 0.05 < mid[i] < b + 0.05 and lo < 0.05), None)
        rooms_of = [*sides.values(), -1][:2]
        out.append([*rooms_of, *[round(float(v), 3) for e in ends for v in e], round(lo, 3), round(float(hi), 3), door[0] if door else "", int(door[1]) if door else 1])
    return out + (own.more_through() if hasattr(own, "more_through") else [])


def mean_seen(work, room, what):
    """How bright a room is all round, on average."""
    p = np.minimum(np.load(work / f"seen_{room}_{what}.npy").astype(float).mean(axis=2), 40)
    w = np.cos((np.arange(len(p)) + 0.5) / len(p) * np.pi - np.pi / 2)
    return round(float((p.mean(axis=1) * w).sum() / w.sum()), 5)


# ---------------------------------------------------------------- the rooms as what shines in them mirrors them
BRIGHT = 10.0                       # the brightest that is kept; a picture's value is its fourth root
LEVELS = 5                          # 252, 124, 60, 28 and 12 texels a side, for a roughness of 0, 0.25 ... 1
SLOT, ACROSS = (384, 256), 3        # each room's place on the sheet: its levels side by side, 2 texels round each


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


def look_up(picture, way):
    """The panorama (tools/sparrenhof_inside.py --seen, its lowest row first) along the rooms' ways (u, y, d)."""
    m = world_way(way.reshape(-1, 3))
    x, y, z = m[:, 0], m[:, 1], m[:, 2]                                         # the camera looked along -z, its right is x
    u = 0.5 + np.arctan2(x, -z) / (2 * np.pi)
    v = 1 - np.arccos(np.clip(y / np.linalg.norm(m, axis=1), -1, 1)) / np.pi
    h, w = picture.shape[:2]
    fx, fy = u * w - 0.5, np.clip(v * h - 0.5, 0, h - 1.001)
    i, j = np.floor(fx).astype(int), np.floor(fy).astype(int)
    a, b = (fx - i)[:, None], (fy - j)[:, None]
    p = lambda q, r: picture[np.minimum(r, h - 1), q % w]
    return ((p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b).reshape(way.shape)


def blurred(picture, way, rough, n=512):
    """What a surface that rough mirrors along `way`: many looks, spread as its tiny facets lie (GGX)."""
    k = np.arange(n) + 0.5
    a = rough ** 2
    e = k / n
    cos = np.sqrt((1 - e) / (1 + (a * a - 1) * e))
    sin, phi = np.sqrt(1 - cos ** 2), k * np.pi * (3 - math.sqrt(5))
    flat = way.reshape(-1, 3)
    t = np.cross(flat, np.where(np.abs(flat[:, 1:2]) < 0.9, [[0.0, 1, 0]], [[1.0, 0, 0]]))
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    b = np.cross(flat, t)
    total, weight = np.zeros_like(flat), 0.0
    for c, s, p in zip(cos, sin, phi):
        h = t * (s * math.cos(p)) + b * (s * math.sin(p)) + flat * c
        to = 2 * c * h - flat
        near = 2 * c * c - 1
        if near <= 0:
            continue
        total += look_up(picture, to) * near
        weight += near
    return (total / weight).reshape(way.shape)


def shrunk(picture, n):
    """A panorama averaged down n times, so few looks miss no small bright lamp."""
    h, w = picture.shape[0] // n, picture.shape[1] // n
    return picture[:h * n, :w * n].reshape(h, n, w, n, 3).mean(axis=(1, 3))


def seen(work):
    slots = [(room, what) for what in ("lamps", "sky") for room in ROOMS]
    rows = math.ceil(len(slots) / ACROSS)
    sheet = np.zeros((rows * SLOT[1], ACROSS * SLOT[0], 3))
    for s, (room, what) in enumerate(slots):
        picture = np.minimum(np.load(work / f"seen_{room}_{what}.npy").astype(float), 40)
        if what == "lamps":
            picture = balanced(picture)
        if what == "sky":
            picture = picture * SKY_SEEN
        for i in range(LEVELS):
            (x, y), side = level_at(i)
            way = round_map(side - 4)
            got = look_up(shrunk(picture, 2), way) if i == 0 else blurred(shrunk(picture, (4, 8, 16, 16)[i - 1]), way, i / (LEVELS - 1), 256)
            y0, x0 = s // ACROSS * SLOT[1] + y, s % ACROSS * SLOT[0] + x
            sheet[y0:y0 + side, x0:x0 + side] = got
    v = np.clip(sheet / BRIGHT, 0, 1) ** 0.25
    path = OUT / f"{CAFE}_seen.webp"
    Image.fromarray(np.round(v * 255).astype(np.uint8)).save(path, quality=88, method=6)
    print(f"{path.name}: {sheet.shape[1]} x {sheet.shape[0]} px, {path.stat().st_size / 1e6:.2f} MB")


SKY_SEEN = 5.0                      # the sky's light next to the lamps', as the game mixes them on a clear day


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
    a = soft(light.astype(np.float64), 0.09 * k)
    y, x = np.gradient(a)
    v = np.stack([x, y], axis=2) * k * 0.55 / (a[:, :, None] + 0.02 * a.mean() + 1e-9)
    return v / (1 + np.linalg.norm(v, axis=2, keepdims=True))


def charts(work, rooms, info, write):
    """The light's pictures; back come the four scales each chart is kept against."""
    dens, pad = float(info["dens"]), int(info["pad"])
    raw = [np.load(work / f"shell_{k}.npy").astype(np.float32) for k in LIGHTS]
    raw[0] = balanced(raw[0]).astype(np.float32)
    pages = [np.zeros((SIZE, SIZE, 3), np.float32), np.zeros((SIZE, SIZE, 3), np.float32)]
    ways = [np.zeros((SIZE, SIZE, 2), np.float32), np.zeros((SIZE, SIZE, 2), np.float32)]
    tops, near, face = [], wall_lamps(rooms), {f["chart"]: f for f in rooms.faces}
    for i, (c, (x, y, along)) in enumerate(zip(rooms.charts, info["at"])):
        k = dens * c["fine"]
        w, h = (c["w"], c["h"]) if along else (c["h"], c["w"])
        x, y, w, h = int(x), int(y), int(np.ceil(w * k)), int(np.ceil(h * k))
        inner = (slice(y + pad, y + pad + h), slice(x + pad, x + pad + w))
        if near and c["room"] in [l[0] for l in near]:             # each texel's place, from those of a face's corners
            f, (row, col) = face[i], (np.mgrid[0:h, 0:w] + 0.5) / k
            q = np.stack([col, row, np.ones_like(row)] if along else [row, col, np.ones_like(row)], axis=2)
            pts = q @ np.linalg.lstsq(np.column_stack([f["at"], np.ones(len(f["at"]))]), world(f["P"]), rcond=None)[0]
            raw[0][inner] += on_wall(near, c["room"], pts, world_way(f["N"]) / np.linalg.norm(f["N"]))
        lamps = raw[0][inner]
        day = np.stack([raw[i][inner].mean(axis=2) for i in (1, 2, 3)], axis=2)
        top = [max(1e-4, float(np.percentile(lamps.max(axis=2), 99.9)) * 1.02), *[max(1e-4, float(np.percentile(day[:, :, i], 99.8)) * 1.02) for i in range(3)]]
        tops.append(top)
        for page, v in ((pages[0], held(lamps, top[0])), (pages[1], np.sqrt(np.clip(day / np.array(top[1:]), 0, 1)))):
            page[y:y + h + 2 * pad, x:x + w + 2 * pad] = np.pad(v, ((pad, pad), (pad, pad), (0, 0)), "edge")
        if write:
            for page, a in ((ways[0], raw[0][inner].mean(axis=2)), (ways[1], raw[1][inner].mean(axis=2))):
                v = way_of(a, k)
                page[y:y + h + 2 * pad, x:x + w + 2 * pad] = np.pad(v if along else v[:, :, ::-1], ((pad, pad), (pad, pad), (0, 0)), "edge")
    if write:
        less = lambda p, n: p.reshape(SIZE // n, n, SIZE // n, n, 3).mean(axis=(1, 3))
        small = lambda p: p.reshape(SIZE // 4, 4, SIZE // 4, 4, 2).mean(axis=(1, 3))
        way = np.concatenate([small(w) for w in ways], axis=1) * 0.5 + 0.5
        way = np.concatenate([way, np.full((*way.shape[:2], 1), 0.5)], axis=2)
        for name, p in (("lamps", pages[0]), ("lamps_low", less(pages[0], 2 * LOW_LIGHT)), ("day", less(pages[1], 2)), ("day_low", less(pages[1], 4 * LOW_LIGHT)), ("way", way)):
            im = Image.fromarray(np.round(p * 255).astype(np.uint8))
            path = OUT / f"{CAFE}_{name}.webp"
            im.save(path, quality=80 if name == "way" else 90, method=6)
            back = np.asarray(Image.open(path).convert("RGB")).astype(float) / 255
            print(f"{path.name}: {im.size[0]} px, {path.stat().st_size / 1e6:.2f} MB, off by {np.abs(back - p).mean() * 255:.2f} of 255 on average")
    return tops


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    jobs = [(seen, folder)] if "--seen" in sys.argv else [(pack, folder, False), (pack, folder, True), (seen, folder)]
    with ProcessPoolExecutor(len(jobs)) as pool:
        for job in [pool.submit(*j) for j in jobs]:
            job.result()
