"""The village church's rooms and their light, as the game reads them (web/src/world/churchRooms.ts).

  tools/.venv python tools/church_pack.py <work dir of tools/church_inside.py> [--seen: only the last picture | --rooms: all but it]

Writes web/public/models/ church_inside(_low).bin, church_lamps(_low).webp, church_day(_low).webp, church_way.webp and
church_seen.webp, in the format of the café's (tools/sparrenhof_pack.py, which has the parts this borrows and says how the
numbers lie). What the church has more of, in the first line's JSON:
- `windows`: the coloured windows (tools/church_glass.py), for their glass and for the light they throw into the rooms;
- `sun`: where that light comes from (u, up, n);
- `candles`: the small candles one may light on their stand.
"""
import gzip
import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import church_plan as plan  # noqa: E402
import church_things as things  # noqa: E402
import sparrenhof_pack as inn  # noqa: E402
from church_rooms import ROOMS, SEEN, Rooms, corners, world, world_way  # noqa: E402
from sparrenhof_pack import GLOWS, LIGHTS, STEP, Out, balanced, eased, evened, held, leaf_light, octa, way_of  # noqa: E402

inn.world_way = world_way                       # its picture of a room all round looks along the church's axes
OUT = Path(__file__).resolve().parents[1] / "web/public/models"
SIZE = 2048
KINDS = [*inn.KINDS, "tile_church", "straw", "wool", "stained", "plaster_used", "brick_limed"]
SEASONS = {None: 0, "christmas": 1}
GRAIN = 0.00038         # metres a step of a thing's grain: the rail round the nave is 23 m long, more than the café's step can count
# What is only drawn from close by; all else can be seen through the open doors, or throws a shadow in the sun they let in.
SMALL = ("cushion", "stoup", "table_leaflets", "microphone")
_a, _h = math.radians(130), math.radians(27)
SUN = (math.cos(_h) * math.cos(_a), math.sin(_h), math.cos(_h) * math.sin(_a))          # tools/church_inside.py SUN


# ---------------------------------------------------------------- use and age, as a part of the light
# (room, u, y, n, how far it reaches along u, y and n, how much it takes): where hands come beside the doors and the rope, the
# candles' soot on the wall over their stand. No dirt along the floor: Yoshi's choice.
HANDS, SOOT = np.array([0.72, 0.8, 0.94]), np.array([0.85, 0.92, 1.0])
WEAR = [
    ("porch", -14.0, 1.62, 0.98, 0.16, 0.34, 0.12, 0.17, HANDS), ("porch", -14.0, 1.62, -0.98, 0.16, 0.34, 0.12, 0.17, HANDS),
    ("porch", -15.35, 1.75, 1.07, 0.24, 0.62, 0.1, 0.20, HANDS), ("porch", -15.32, 2.75, 1.07, 0.1, 0.5, 0.1, 0.12, HANDS),
    ("porch", -17.7, 1.6, 1.07, 0.14, 0.3, 0.1, 0.13, HANDS), ("porch", -17.7, 1.6, -1.07, 0.14, 0.3, 0.1, 0.13, HANDS),
    ("tower", -14.05, 1.62, -2.02, 0.3, 0.4, 0.1, 0.12, HANDS),
    ("transept", 7.82, 2.35, 5.48, 0.12, 0.85, 0.5, 0.15, SOOT), ("transept", 7.82, 3.4, 5.48, 0.12, 1.2, 0.62, 0.1, SOOT),
    ("choir", 10.05, 2.05, 2.95, 0.16, 0.34, 0.1, 0.12, HANDS), ("choir", 10.05, 2.05, -2.95, 0.16, 0.34, 0.1, 0.12, HANDS),
]


def worn(rooms, chart, k, w, h):
    """What use and soot leave of the light on a chart's dots (h x w x 3), or None where nothing did."""
    faces = [f for f in rooms.faces if f["chart"] == chart]
    marks = [m for m in WEAR if m[0] == faces[0]["room"]]
    if not marks:
        return None
    at, P = np.concatenate([f["at"] for f in faces]), np.concatenate([f["P"] for f in faces])
    A = np.concatenate([at, np.ones((len(at), 1))], axis=1)
    fit = np.linalg.lstsq(A, P, rcond=None)[0]                       # a flat wall's place in the room, from its place on the chart
    if np.abs(A @ fit - P).max() > 0.02:
        return None
    x, y = np.meshgrid((np.arange(w) + 0.5) / k, (np.arange(h) + 0.5) / k)
    p = np.stack([x, y, np.ones_like(x)], -1) @ fit
    rough = np.random.default_rng(chart)
    cloud = np.asarray(Image.fromarray(rough.random((max(2, int(h / k * 6)), max(2, int(w / k * 6)))).astype(np.float32)).resize((w, h), Image.BICUBIC))
    out, any_ = np.ones((h, w, 3)), False
    for _, u, up, n, su, sy, sn, much, tone in marks:
        d = ((p[..., 0] - u) / su) ** 2 + ((p[..., 1] - up) / sy) ** 2 + ((p[..., 2] - n) / sn) ** 2
        here = much * np.exp(-0.5 * d) * (0.55 + 0.9 * cloud)
        if here.max() > 0.004:
            out *= 1 - here[..., None] * tone[::-1] / tone.max()
            any_ = True
    return out if any_ else None


# The porch behind the open front door is ten times as light by day as the nave. An eye gets used to that on its way in, a picture
# doesn't: how much of its daylight a room keeps.
DAYLIGHT = {"porch": 0.42}
# As bright as a thing by a lamp gets in the file: more is as white, and a scale that reached to the inside of a lamp's shade,
# fifty times as bright, would leave the dark corners of the nave a few steps.
WHITE = 3.0
KNEE = 0.1                                      # where a wall has a lamp of its own, how its dark parts are kept (below)


def charts(work, rooms, info, write):
    """The light's pictures; back come the four scales each chart is kept against (as the café's, with `worn`)."""
    dens, pad = float(info["dens"]), int(info["pad"])
    raw = [np.load(work / f"shell_{k}.npy").astype(np.float32) for k in LIGHTS]
    raw[0] = balanced(raw[0]).astype(np.float32)
    pages = [np.zeros((SIZE, SIZE, 3), np.float32), np.zeros((SIZE, SIZE, 3), np.float32)]
    ways = [np.zeros((SIZE, SIZE, 2), np.float32), np.zeros((SIZE, SIZE, 2), np.float32)]
    tops, marked, bent = [], 0, 0
    for n, (c, (x, y, along)) in enumerate(zip(rooms.charts, info["at"])):
        k = dens * c["fine"]
        w, h = (c["w"], c["h"]) if along else (c["h"], c["w"])
        x, y, w, h = int(x), int(y), int(np.ceil(w * k)), int(np.ceil(h * k))
        inner = (slice(y + pad, y + pad + h), slice(x + pad, x + pad + w))
        lamps = raw[0][inner]
        day = np.stack([raw[i][inner].mean(axis=2) for i in (1, 2, 3)], axis=2)
        day[..., 0] *= DAYLIGHT.get(next(f["room"] for f in rooms.faces if f["chart"] == n), 1)
        use = worn(rooms, n, k, w, h) if along else worn(rooms, n, k, h, w)
        if use is not None:
            use = use if along else use.transpose(1, 0, 2)
            lamps, day = lamps * use, day * use.mean(axis=2, keepdims=True)
            marked += 1
        top = [max(1e-4, float(np.percentile(lamps.max(axis=2), 99.9)) * 1.02), *[max(1e-4, float(np.percentile(day[:, :, i], 99.8)) * 1.02) for i in range(3)]]
        kept = held(lamps, top[0])
        lit = lamps.max(axis=2)
        if (lit > 1e-3 * top[0]).any() and top[0] > 12 * np.median(lit[lit > 1e-3 * top[0]]):
            # A lamp on the wall is a hundred times as bright as the wall's far end, which would keep a tenth of the picture's
            # 255 steps and turn green and brown in blotches: it gets a third of them (web/src/world/cafeRoomsLook.ts SP_KNEE; the
            # shader knows such a chart by its top's sign).
            kept = np.sqrt(kept ** 2 * (1 + KNEE) / (kept ** 2 + KNEE))
            top[0] = -top[0]
            bent += 1
        tops.append(top)
        for page, v in ((pages[0], kept), (pages[1], np.sqrt(np.clip(day / np.array(top[1:]), 0, 1)))):
            page[y:y + h + 2 * pad, x:x + w + 2 * pad] = np.pad(v, ((pad, pad), (pad, pad), (0, 0)), "edge")
        if write:
            for page, a in ((ways[0], raw[0][inner].mean(axis=2)), (ways[1], raw[1][inner].mean(axis=2))):
                v = way_of(a, k)
                page[y:y + h + 2 * pad, x:x + w + 2 * pad] = np.pad(v if along else v[:, :, ::-1], ((pad, pad), (pad, pad), (0, 0)), "edge")
    if write:
        half = lambda p: p.reshape(SIZE // 2, 2, SIZE // 2, 2, 3).mean(axis=(1, 3))
        quarter = lambda p: half(p).reshape(SIZE // 4, 2, SIZE // 4, 2, 3).mean(axis=(1, 3))
        small = lambda p: p.reshape(SIZE // 4, 4, SIZE // 4, 4, 2).mean(axis=(1, 3))
        way = np.concatenate([small(w) for w in ways], axis=1) * 0.5 + 0.5
        way = np.concatenate([way, np.full((*way.shape[:2], 1), 0.5)], axis=2)
        for name, p in (("lamps", pages[0]), ("lamps_low", half(pages[0])), ("day", half(pages[1])), ("day_low", quarter(pages[1])), ("way", way)):
            im = Image.fromarray(np.round(p * 255).astype(np.uint8))
            path = OUT / f"church_{name}.webp"
            im.save(path, quality=80 if name == "way" else 90, method=6)
            back = np.asarray(Image.open(path).convert("RGB")).astype(float) / 255
            print(f"{path.name}: {im.size[0]} px, {path.stat().st_size / 1e6:.2f} MB, off by {np.abs(back - p).mean() * 255:.2f} of 255 on average", flush=True)
        print(f"use and soot on {marked} of {len(tops)} charts, {bent} with a lamp of their own", flush=True)
    return tops


# ---------------------------------------------------------------- the rooms
def windows():
    """The coloured windows: the room each lights, which wall it is in ("n", "s", "e", "w"), its middle along the wall, its sill,
    width, height and how much of that its arch rises, where its glass and the wall's own face are, how far the opening widens to the
    room, and its place on the picture of the glass (left, top, width, height, as parts of it)."""
    out = []
    for w in plan.WINDOWS:
        north = {"n": 1, "s": -1}.get(w["side"], w["at"])
        room = {"sacristy": "sacn" if north > 0 else "sacs"}.get(w["kind"], w["kind"])
        sign = {"n": 1, "s": -1, "e": 1, "w": -1}[w["side"]]
        glass, face = (w["glass"] * sign, w["face"] * sign) if w["side"] in "ns" else (w["glass"], w["face"])
        out.append([ROOMS.index(room), w["side"], *[round(float(v), 4) for v in (w["at"], w["z0"], w["w"], w["h"], w["rise"], glass, face, w["splay"])], *[round(v / plan.GLASS_SIZE, 6) for v in w["glass_at"]]])
    return out


def candles():
    """The stand's candles in the church: (u, y, n) of the foot of each one's flame."""
    t = next(t for t in plan.THINGS if t["kind"] == "candle_stand")
    a = math.radians(t["turn"])
    return [[round(float(v), 4) for v in (t["u"] + x * math.cos(a) - z * math.sin(a), t["y"] + y + 0.049, t["n"] + x * math.sin(a) + z * math.cos(a))] for x, y, z in things.CANDLES]


def light_of(work, version):
    """Each light a corner, in the order the pieces stand in: columns lamps r, g, b, sky, flames, sun."""
    got = {}
    for season, tail in ((None, ""), ("christmas", "_xmas")):
        rows = [np.load(work / f"{version}{tail}_{k}.npy").astype(float) for k in LIGHTS]
        got[season] = np.concatenate([balanced(rows[0]), *[r.mean(axis=1, keepdims=True) for r in rows[1:]]], axis=1)
    return got


def ways(N, F):
    """The corners' directions; one without (a sliver of a thinned statue) looks as the others of its triangles do."""
    none = np.abs(N).sum(axis=1) < 1e-6
    if none.any():
        N = N.copy()
        for k in np.nonzero(none)[0]:
            n = N[F[(F == k).any(axis=1)].ravel()].sum(axis=0)
            N[k] = n if np.abs(n).sum() > 1e-6 else (0, 1, 0)
    return N


def parts_of(pts, faces):
    """Each corner's part of a thing: the number of what hangs together."""
    at = np.unique(np.round(pts / 2e-4).astype(np.int64), axis=0, return_inverse=True)[1].ravel()
    e = at[np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]]])]
    label = np.arange(at.max() + 1)
    while True:
        new, least = label.copy(), np.minimum(label[e[:, 0]], label[e[:, 1]])
        np.minimum.at(new, e[:, 0], least)
        np.minimum.at(new, e[:, 1], least)
        new = new[new]
        if (new == label).all():
            return np.unique(label[at], return_inverse=True)[1].ravel()
        label = new


def unburied(rows, pts, n, part, solid):
    """A bar that stands in other things at both its ends (a chair's rung) got no light at its only corners, and would be black
    all along: it takes most of what the lit corners round it have that look its way. So does a board let into its frame, that
    one sees round its panels: from those that lie in its own plane or little before it (what lies deep in a cupboard stays
    dark). `solid`: the corners this goes for (not a tree's needles)."""
    bright = rows[:, :3].mean(axis=1) + rows[:, 3:5].sum(axis=1)
    if not (bright > 0).any():
        return rows
    usual, most = np.median(bright[bright > 0]), np.zeros(part.max() + 1)
    np.maximum.at(most, part, np.where(solid, bright, np.inf))
    lit, rows = np.nonzero(bright > 0.2 * usual)[0], rows.copy()
    for k in np.nonzero(most < 0.12 * usual)[0]:
        own = np.nonzero(part == k)[0]
        c = pts[own].mean(axis=0)
        size = np.ptp((pts[own] - c) @ np.linalg.svd(pts[own] - c, full_matrices=False)[2].T, axis=0)
        if size[0] < 0.05:
            continue
        near = lit[np.abs(pts[lit] - c).max(axis=1) < 0.5 * size[0] + 0.3]
        near = near[::max(1, len(near) // 1500)]
        if len(near):
            to = pts[near][None] - pts[own][:, None]
            w = np.clip(n[own] @ n[near].T, 0, 1) ** 2 / (0.02 + (to ** 2).sum(axis=2)) + 1e-6
            deep = 0 if size[1] <= 0.075 else np.einsum("ijk,ik->ij", to, n[own]) / 0.05
            rows[own] = np.maximum(rows[own], 0.7 * ((w * np.exp(-np.square(deep))) @ rows[near]) / w.sum(axis=1, keepdims=True))
    return rows


def pack(work, low):
    rooms = Rooms(low)
    light, at = light_of(work, "light" if low else "full"), {s: 0 for s in SEASONS}
    kinds = np.array([KINDS.index(r["kind"]) for r in rooms.palette.rows])
    assert len(kinds) <= 256, len(kinds)
    glows = np.array([r["kind"] in GLOWS for r in rooms.palette.rows])
    names, out, pieces = list(rooms.pieces), Out(), []
    for name in names:
        groups = []
        gs = [(0 if ":" not in n else 1 if n.endswith(":cut") else 2, g) for n, g in rooms.pieces[name].groups.items()]
        P = [np.concatenate(g["P"]) for _, g in gs]
        lo = np.min([p.min(axis=0) for p in P], axis=0)
        for (kind, g), p in zip(gs, P):
            T, F = np.concatenate(g["T"]), np.concatenate(g["F"])
            q, t = np.round((p - lo) / STEP).astype(int), np.round(T / GRAIN).astype(int)
            assert q.max() < 65536 and 0 <= t.min() and t.max() < 65536, (name, q.max(), t.min(), t.max())
            out.put(q, 16)
            out.put(octa(ways(np.concatenate(g["N"]), F)), 8)
            out.put(t, 16)
            out.put(np.concatenate(g["M"]), 8)
            out.put(F.ravel(), 24)
            groups.append([kind, len(p), len(F) * 3])
        pieces.append([*[round(float(v), 5) for v in lo], groups, int(not name.startswith(SMALL))])
    every, parts = [], {}
    bars = np.array([r["kind"] in ("wood", "paint", "metal") for r in rooms.palette.rows])
    for p, g, _, pts, _ in corners(rooms):                           # the light of each piece in each of its places
        n = len(pts)
        rows = light[p["season"]][at[p["season"]]:at[p["season"]] + n]
        at[p["season"]] += n
        faces, normals = np.concatenate(g["F"]), np.concatenate(g["N"])
        rows = evened(eased(rows, faces), pts, normals, faces)
        key = id(g["P"])
        if key not in parts:
            parts[key] = parts_of(np.concatenate(g["P"]), faces)
        rows = unburied(rows, pts, normals, parts[key], bars[np.concatenate(g["M"])])
        if "door" in p and not p["door"][0].startswith("@"):
            rows = leaf_light(rows, np.concatenate(g["P"])[:, 2], normals)
        rows[glows[np.concatenate(g["M"])]] = 0
        rows[:, 3] *= DAYLIGHT.get(p["room"], 1)
        every.append(rows)
    assert all(at[s] == len(light[s]) for s in SEASONS), "the light was made for other rooms: run tools/church_inside.py again"
    every = np.concatenate(every)
    scale = [float(np.percentile(every[every[:, a].nonzero()[0]][:, a:b], 99.7)) for a, b in ((0, 3), (3, 4), (4, 5), (5, 6))]
    scale[0] = min(scale[0], WHITE)
    out.put(np.round(np.concatenate([held(every[:, :3], scale[0]), *[held(every[:, i:i + 1], scale[i - 2]) for i in (3, 4, 5)]], axis=1) * 255), 8)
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
            k = len(f["P"])
            P.append(world(f["P"])), N.append(world_way(f["N"])), T.append(f["uv"])
            L.append(((q if along else q[:, ::-1]) + np.array([x0, y0])) / SIZE)
            M.append(np.full(k, f["mat"])), S.append(np.tile(tops[c], (k, 1))), A.append(np.full(k, int(bool(along))))
            F.append(f["F"][:, ::-1] + n)                            # the plan is a mirror image of the game's x and z
            n += k
        flat = lambda a, d: [round(float(v), d) for v in np.concatenate(a).ravel()]
        shell.append(dict(p=flat(P, 4), n=flat(N, 3), t=flat(T, 3), l=flat(L, 5), m=[int(v) for v in np.concatenate(M)], a=[int(v) for v in np.concatenate(A)], s=flat(S, 4), i=[int(v) for v in np.concatenate(F).ravel()]))
    means = [[inn.mean_seen(work, r, what) for what in ("lamps", "sky")] for r in ROOMS]
    head = dict(
        kinds=[n if i < inn.OWN or i >= len(inn.KINDS) or i in kinds else "" for i, n in enumerate(KINDS)], rooms=ROOMS, step=STEP, grain=GRAIN, scale=[round(s, 5) for s in scale],
        palette=[[r["color"], int(k), r["rough"], r["metal"]] for r, k in zip(rooms.palette.rows, kinds)],
        pieces=pieces, places=[[names.index(p["piece"]), ROOMS.index(p["room"]), round(p["u"], 4), round(p["y"], 4), round(p["d"], 4), round(p["turn"], 2), SEASONS[p["season"]], *(p.get("door") or [])] for p in rooms.places],
        shell=shell, lamps=[], seen=[[*[round(float(v), 3) for v in SEEN[r][0]], *SEEN[r][1][:4], SEEN[r][1][5], *m] for r, m in zip(ROOMS, means)], floors=[SEEN[r][1][4] for r in ROOMS],
        through=[[*[round(v, 3) if isinstance(v, float) else v for v in t]] for t in rooms.through], bright=inn.BRIGHT, corner=[0, 0], u=[round(v, 6) for v in plan.UVEC], d=[round(v, 6) for v in plan.NVEC], floor=0,
        knee=KNEE, windows=windows(), sun=[round(v, 5) for v in SUN], candles=candles())
    raw = json.dumps(head, separators=(",", ":")).encode() + b"\n" + b"".join(out.parts)
    path = OUT / f"church_inside{'_low' if low else ''}.bin"
    path.write_bytes(gzip.compress(raw, 9, mtime=0))
    print(f"{path.name}: {len(pieces)} pieces in {len(rooms.places)} places, {len(every)} lit corners, scales {[round(s, 3) for s in scale]}: {len(raw) / 1e6:.2f} MB, packed {path.stat().st_size / 1e6:.2f} MB")


def seen(work):
    """Each room as seen all round from its middle, sharp and ever more blurred (as the café's `seen`)."""
    slots = [(room, what) for what in ("lamps", "sky") for room in ROOMS]
    sheet = np.zeros((math.ceil(len(slots) / inn.ACROSS) * inn.SLOT[1], inn.ACROSS * inn.SLOT[0], 3))
    for s, (room, what) in enumerate(slots):
        picture = np.minimum(np.load(work / f"seen_{room}_{what}.npy").astype(float), 40)
        picture = balanced(picture) if what == "lamps" else picture * inn.SKY_SEEN
        for i in range(inn.LEVELS):
            (x, y), side = inn.level_at(i)
            way = inn.round_map(side - 4)
            got = inn.look_up(inn.shrunk(picture, 2), way) if i == 0 else inn.blurred(inn.shrunk(picture, (4, 8, 16, 16)[i - 1]), way, i / (inn.LEVELS - 1), 256)
            y0, x0 = s // inn.ACROSS * inn.SLOT[1] + y, s % inn.ACROSS * inn.SLOT[0] + x
            sheet[y0:y0 + side, x0:x0 + side] = got
    path = OUT / "church_seen.webp"
    Image.fromarray(np.round(np.clip(sheet / inn.BRIGHT, 0, 1) ** 0.25 * 255).astype(np.uint8)).save(path, quality=88, method=6)
    print(f"{path.name}: {sheet.shape[1]} x {sheet.shape[0]} px, {path.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    jobs = [*([] if "--seen" in sys.argv else [(pack, folder, False), (pack, folder, True)]), *([] if "--rooms" in sys.argv else [(seen, folder)])]
    with ProcessPoolExecutor(len(jobs)) as pool:
        for job in [pool.submit(*j) for j in jobs]:
            job.result()
