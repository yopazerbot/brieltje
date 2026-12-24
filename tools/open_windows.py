"""Takes away a wall of a hand-made village house that runs across a window of the same house
(web/public/models/vh_*.glb, the finished files, in place):

  tools/.venv/Scripts/python.exe tools/open_windows.py [--dry]

A house of two blocks, one over or behind the other, may have both blocks' walls in one plane. Where one of the two has
a window there and the other runs on over it, you saw a blank wall (or, from afar, both in turn, flickering). CUTS names
the walls: the wall of `mesh` in the plane through the window's middle that runs past `height` ends there instead, below
it (`keep` "under") or above it ("over"). Its texture stays where it was. A second run changes nothing.

`--dry` lists every window with a wall in front of it, in all the models, and changes nothing.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

MODELS = Path(__file__).resolve().parents[1] / "web/public/models"
CUTS = [  # the model, the window (x, z), the mesh, what stays, at what height (the model's own)
    ("vh_arch_bungalow", (604.8, -834.8), "vh_brick", "under", 2.72),  # the bungalow's back over the taller part's window
    ("vh_black_band", (720.7, 682.7), "vh_brick", "over", 3.12),  # the upper box's back wall over the garden doors
    ("vh_black_band", (725.0, 677.7), "vh_brick", "over", 3.12),  # and its side wall over the side window
]
KIND = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


class Model:
    """A finished house file: its meshes read and changed where they are (the houses' files keep one buffer view per accessor)."""

    def __init__(self, name):
        self.path = MODELS / f"{name}.glb"
        self.raw = bytearray(self.path.read_bytes())
        n = struct.unpack("<I", self.raw[12:16])[0]
        self.doc, self.data = json.loads(self.raw[20:20 + n]), 28 + n
        origin = next((e["origin"] for q in self.doc["nodes"] + self.doc["scenes"] if "origin" in (e := q.get("extras") or {})), [0, 0])
        self.origin = np.array([origin[0], 0, origin[1]], float)

    def view(self, i):
        a = self.doc["accessors"][i]
        v = self.doc["bufferViews"][a["bufferView"]]
        assert "byteStride" not in v
        w = WIDTH[a["type"]]
        return np.frombuffer(self.raw, KIND[a["componentType"]], a["count"] * w, self.data + v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, w)

    def meshes(self):
        for q in self.doc["nodes"]:
            if "mesh" in q:
                assert not {"rotation", "scale", "matrix"} & set(q), q["name"]
                for p in self.doc["meshes"][q["mesh"]]["primitives"]:
                    yield q["name"], p, self.origin + q.get("translation", [0, 0, 0])


def faces(pos, index):
    t = pos[index.reshape(-1, 3).astype(int)]
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    size = np.linalg.norm(n, axis=1)
    return t, n / np.maximum(size, 1e-12)[:, None], size / 2


def cut(model, window, mesh, keep, height):
    """The wall's corners past `height` moved to it. Returns how many moved."""
    near = None
    for name, p, at in model.meshes():
        if "glass" not in name:
            continue
        t, n, size = faces(model.view(p["attributes"]["POSITION"]) + at, model.view(p["indices"]))
        for c, k, a in zip(t.mean(1), n, size):
            d = np.hypot(*(c[[0, 2]] - window))
            if a > .15 and (near is None or d < near[0]):
                near = (d, c, k)
    assert near and near[0] < 1, "no window there"
    _, middle, out = near
    moved = 0
    for name, p, at in model.meshes():
        if name != mesh:
            continue
        pos, uv = model.view(p["attributes"]["POSITION"]), model.view(p["attributes"]["TEXCOORD_0"])
        index = model.view(p["indices"]).reshape(-1, 3).astype(int)
        t, n, size = faces(pos + at, index)
        depth = np.abs((t - middle) @ out - .16).max(1)  # the window lies 0.16 m behind the wall's face
        y = t[:, :, 1]
        through = (y.min(1) < height - .01) if keep == "over" else (y.max(1) > height + .01)
        runs = (y.max(1) > height + .1) if keep == "over" else (y.min(1) < height - .1)
        new = {}
        strips = [k for k in np.nonzero((n @ out > .99) & (depth < .03) & through)[0]]
        for k in strips:
            # the two triangles of a strip share an edge
            pair = [j for j in strips if j != k and len(set(index[j]) & set(index[k])) == 2]
            if not (runs[k] or any(runs[j] for j in pair)):
                continue
            corners = sorted(set(index[k]) | {i for j in pair for i in index[j]})
            for i in index[k]:
                high = pos[i, 1] + at[1]
                if (high < height) if keep == "over" else (high > height):
                    # the texture's step per metre up, from the strip's corner straight above or below this one
                    o = min((j for j in corners if abs(pos[j, 1] - pos[i, 1]) > .02), key=lambda j: np.hypot(*(pos[j] - pos[i])[[0, 2]]))
                    s = (height - high) / (pos[o, 1] - pos[i, 1])
                    new[i] = (height - at[1], uv[i] + (uv[o] - uv[i]) * s)
        for i, (up, tex) in new.items():
            pos[i, 1], uv[i] = up, tex
        moved += len(new)
    return moved


def covered(model):
    """Windows with a wall before them: (how much of it, where, which mesh)."""
    glass, walls = [], []
    for name, p, at in model.meshes():
        if name.startswith("far_") or any(w in name for w in ("streak", "frame", "fitting", "hedge", "ivy", "leaf", "trim", "curtain")):
            continue
        (glass if "glass" in name or "clear" in name else walls).append((name, *faces(model.view(p["attributes"]["POSITION"]) + at, model.view(p["indices"]))))
    found = []
    for _, tris, normals, sizes in glass:
        for tri, n, size in zip(tris, normals, sizes):
            if size < .15 or abs(n[1]) > .5:
                continue
            points = [tri.mean(0)] + [tri[i] * .6 + tri[i - 1] * .2 + tri[i - 2] * .2 for i in range(3)]
            hits = []
            for c in points:
                for name, t, m, a in walls:
                    ok = np.nonzero((m @ n > .8) & (a > .05))[0]
                    d = ((t[ok, 0] - c) * m[ok]).sum(1) / (m[ok] @ n)
                    for k in ok[(d > .005) & (d < .32)]:
                        h = c + n * (((t[k, 0] - c) @ m[k]) / (n @ m[k]))
                        if all(np.cross(t[k, i - 2] - t[k, i], h - t[k, i]) @ m[k] > -1e-6 for i in range(3)):
                            hits.append(name)
                            break
                    else:
                        continue
                    break
            if len(hits) > 1:
                found.append((round(size * len(hits) / 4, 2), [round(float(v), 1) for v in tri.mean(0)], hits[0]))
    return found


if __name__ == "__main__":
    if "--dry" in sys.argv:
        for f in sorted(MODELS.glob("vh_*.glb")):
            for q in covered(Model(f.stem)):
                print(f.stem, *q)
    else:
        for name, window, mesh, keep, height in CUTS:
            m = Model(name)
            n = cut(m, np.array(window), mesh, keep, height)
            for a in m.doc["accessors"]:
                assert "sparse" not in a
            m.path.write_bytes(m.raw)
            print(name, window, n, "corners moved")
