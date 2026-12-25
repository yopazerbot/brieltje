"""Takes out the blocks a hand-made house's own model brings for something it doesn't draw (any more).

Besides the map data's block of its house a model can bring blocks of its own: `blocks` in its root's extras (a garden wall,
a hedge, a post), walked against on the page (main.ts). A thing taken out of a model by hand leaves its block behind: a
wall nobody sees. For every such block that stands where a body meets it, this looks at the sides of the block that are not
against a house: with nothing drawn along BARE of them or more, by that model or any other, the block goes. What is left
is the model as it was, byte for byte, but for that list.

    tools/.venv/Scripts/python.exe tools/model_blocks.py           (writes the models it changes)
    ... --look                                                     (says what it would do, writes nothing)

A model's script writes the thing and its block again, both. The homes and cafés with an inside are left to their own
scripts (match_walls.py LEAVE). A block that is drawn in part (a fence of posts and rails) is listed, not changed.
"""
import json
import struct
import sys

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import Polygon

import match_walls as mw

BARE = 0.6  # of a block's open sides with nothing drawn: the block goes
PART = 0.25  # said, not changed
NEAR = 0.3  # m: a drawn line this close to a side counts
HEIGHTS = (0.2, 0.35, 0.7, 1.1)  # m over the ground


def drawn_lines(terrain):
    """Every line that is drawn at walking height, leaves too (match_walls.py leaves the soft things out), and each model's
    extras by its file."""
    church = mw.read(mw.SHARED / "church.json")
    lines, extras = [], {}
    for path in sorted(mw.MODELS.glob("*.glb")):
        for extra, parts in mw.read_glb(path):
            extras[path.stem] = extra
            at = extra.get("origin") or church["origin"]
            if path.stem == "church":
                continue  # turned in place, and no house stands against it
            foot = float(terrain(*at))
            for _, _, t in parts:
                t = t + np.array([at[0], foot, at[1]])
                over = t[..., 1] - terrain(t[..., 0], t[..., 2])
                near = (over.min(1) < max(HEIGHTS)) & (over.max(1) > min(HEIGHTS))
                lines += [mw.cut(t[near], over[near], h) for h in HEIGHTS]
    return np.concatenate(lines), extras


def rewrite(path, old, new):
    """The file with the list `old` of its root's `blocks` replaced by `new`; nothing else moves but the header's sizes."""
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    text, rest = data[20:20 + size].decode("utf-8").rstrip(" "), data[20 + size:]
    doc = json.loads(text)
    root = next(n for n in doc["nodes"] if (n.get("extras") or {}).get("blocks"))
    kept = root["extras"]["blocks"]
    write = lambda v: json.dumps(v, separators=(",", ":"), ensure_ascii=False)
    was = write(kept)
    assert (json.loads(kept) if isinstance(kept, str) else kept) == old, path
    if text.count(was) != 1:  # written with other spaces: the whole list of names is written again
        root["extras"]["blocks"] = write(new) if isinstance(kept, str) else new
        text = write(doc)
    else:
        text = text.replace(was, write(write(new) if isinstance(kept, str) else new))
    body = text.encode("utf-8")
    body += b" " * (-len(body) % 4)
    path.write_bytes(data[:8] + struct.pack("<III", 20 + len(body) + len(rest), len(body), 0x4E4F534A) + body + rest)


def main():
    terrain = mw.Terrain()
    ground = mw.read(mw.SHELL)["ground"]
    lines, extras = drawn_lines(terrain)
    tree = STRtree(shapely.linestrings(lines.reshape(-1, 2, 2)))
    # The houses: a side of a block against one of them is no side to walk into.
    houses = []
    for prisms in (mw.read(mw.VILLAGE)["prisms"], mw.read(mw.SHELL)["surroundings"]["prisms"]):
        houses += [mw.polygon((p.get("solid") or p)["p"][0]) for p in prisms if p["m"].startswith("nb_") and "hedge" not in p["m"] and "d" not in p and p["y1"] - p["y0"] > 1.5]
    houses = np.array(houses, object)
    against = STRtree(houses)
    looked = 0
    for name, extra in extras.items():
        blocks = extra.get("blocks")
        if not blocks or name in mw.LEAVE | mw.CUT_ONLY or any(name.startswith(f"{k}_") for k in mw.LEAVE):
            continue
        lift = ground + float(terrain(*extra["origin"])) if extra.get("blocksOnGround") else 0
        gone = []
        for i, p in enumerate(blocks):
            q = Polygon(p["p"][0])
            spots = shapely.line_interpolate_point(q.exterior, np.arange(0.05, q.exterior.length, 0.1))
            over = ground + (0 if p.get("d") else terrain(shapely.get_x(spots), shapely.get_y(spots)))
            if np.median(p["y1"] + lift - over) < mw.STEP or np.median(p["y0"] + lift - over) > mw.HEAD:
                continue
            looked += 1
            open_side = np.ones(len(spots), bool)
            open_side[against.query(spots, "dwithin", 0.1)[0]] = False
            seen = np.zeros(len(spots), bool)
            seen[tree.query(spots, "dwithin", NEAR)[0]] = True
            bare = (open_side & ~seen).sum() / max(open_side.sum(), 1)
            if bare < PART or (open_side & ~seen).sum() < 5:
                continue
            c = q.representative_point()
            what = f"{name} block {i}, {p['m']} at ({c.x:.1f}, {c.y:.1f}), {(open_side & ~seen).sum() / 10:.1f} m of its {open_side.sum() / 10:.1f} m of open sides with nothing drawn"
            if bare >= BARE:
                gone.append(i)
            print(("  taken out: " if bare >= BARE else "  in part, left: ") + what)
        if gone and "--look" not in sys.argv:
            rewrite(mw.MODELS / f"{name}.glb", blocks, [p for i, p in enumerate(blocks) if i not in gone])
    print(f"{looked} blocks of {sum(1 for e in extras.values() if e.get('blocks'))} models looked at")


if __name__ == "__main__":
    main()
