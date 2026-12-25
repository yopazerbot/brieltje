"""Writes a small model file (GLB) from numpy arrays: positions, normals and texture places in 16 and 8 bits
(KHR_mesh_quantization, which three.js reads by itself), and a number per corner for what it is made of (`_mat`) or its
colour.

  write(path, [dict(name=, P=, N=, T=, M= or C=, F=, material=dict(...)), ...], extras={})

P in metres (three axes, y up), N unit normals, T metres along and across the grain (kept as T / TEX_SPAN), M whole numbers
0 to 255 (a column, or two: `_mat` is then a pair) or C three of them (linear red, green and blue), F triangles, and where a
part has them L, a second layer of texture places (0 to 1: its light's picture). One mesh and one material a part. Corners that
are the same in everything are joined.
"""
import json
import struct
from pathlib import Path

import numpy as np

TEX_SPAN = 32.0  # the texture places run from -32 to 32 m


def pack(part):
    P, N, T, F = (np.asarray(part[k]) for k in "PNTF")
    lo, hi = P.min(0), P.max(0)
    mid, half = (lo + hi) / 2, float(max((hi - lo).max() / 2, 1e-6))
    p = np.clip(np.round((P - mid) / half * 32767), -32767, 32767).astype("<i2")
    n = np.clip(np.round(N * 127), -127, 127).astype("i1")
    t = np.clip(np.round(T / TEX_SPAN * 32767), -32767, 32767).astype("<i2")
    lit = part.get("L")
    row = np.zeros(len(P), dtype=[("p", "<i2", 4), ("n", "i1", 4), ("t", "<i2", 2), ("m", "u1", 4)] + ([("l", "<u2", 2)] if lit is not None else []))
    row["p"][:, :3], row["n"][:, :3], row["t"] = p, n, t
    if "C" in part:
        row["m"][:, :3] = part["C"]
    else:
        M = np.asarray(part["M"])
        row["m"][:, :M.ndim] = M.reshape(len(P), -1)
    if lit is not None:
        row["l"] = np.clip(np.round(np.asarray(lit) * 65535), 0, 65535).astype("<u2")
    row, back = np.unique(row, return_inverse=True)
    F = back.reshape(-1)[F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    # Triangles near each other in the file, corners in the order they are met: the chip's cache reads them once.
    order = np.argsort(F.min(1), kind="stable")
    F = F[order]
    first = np.full(len(row), -1)
    flat = F.reshape(-1)
    _, at = np.unique(flat, return_index=True)
    met = flat[np.sort(at)]
    first[met] = np.arange(len(met))
    return row[met], first[F], mid, half


def write(path, parts, extras=None):
    blob, views, accessors, meshes, nodes, materials = bytearray(), [], [], [], [], []

    def view(data, target, stride=None):
        while len(blob) % 4:
            blob.append(0)
        v = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target}
        if stride:
            v["byteStride"] = stride
        blob.extend(data)
        views.append(v)
        return len(views) - 1

    for part in parts:
        if not len(part["F"]):
            continue
        rows, F, mid, half = pack(part)
        wide = len(rows) > 65535
        v = view(rows.tobytes(), 34962, rows.dtype.itemsize)
        base = len(accessors)
        n = len(rows)
        q = rows["p"][:, :3]
        accessors += [
            {"bufferView": v, "byteOffset": 0, "componentType": 5122, "normalized": True, "count": n, "type": "VEC3", "min": q.min(0).tolist(), "max": q.max(0).tolist()},
            {"bufferView": v, "byteOffset": 8, "componentType": 5120, "normalized": True, "count": n, "type": "VEC3"},
            {"bufferView": v, "byteOffset": 12, "componentType": 5122, "normalized": True, "count": n, "type": "VEC2"},
            {"bufferView": v, "byteOffset": 16, "componentType": 5121, "normalized": True, "count": n, "type": "VEC3"} if "C" in part else {"bufferView": v, "byteOffset": 16, "componentType": 5121, "count": n, "type": "VEC2" if np.ndim(part["M"]) == 2 else "SCALAR"},
            {"bufferView": view(F.astype("<u4" if wide else "<u2").tobytes(), 34963), "componentType": 5125 if wide else 5123, "count": int(F.size), "type": "SCALAR"},
        ]
        more = {}
        if part.get("L") is not None:
            more = {"TEXCOORD_1": len(accessors)}
            accessors.append({"bufferView": v, "byteOffset": 20, "componentType": 5123, "normalized": True, "count": n, "type": "VEC2"})
        materials.append({"name": part["name"], "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 1}, **part.get("material", {})})
        meshes.append({"name": part["name"], "primitives": [{"attributes": {"POSITION": base, "NORMAL": base + 1, "TEXCOORD_0": base + 2, "COLOR_0" if "C" in part else "_MAT": base + 3, **more}, "indices": base + 4, "material": len(materials) - 1}]})
        nodes.append({"name": part["name"], "mesh": len(meshes) - 1, "translation": [float(x) for x in mid], "scale": [half] * 3})
    root = len(nodes)
    nodes.append({"name": Path(path).stem, "children": list(range(root)), "extras": extras or {}})
    while len(blob) % 4:
        blob.append(0)
    doc = {"asset": {"version": "2.0", "generator": "tools/glb_out.py"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
           "scene": 0, "scenes": [{"nodes": [root]}], "nodes": nodes, "meshes": meshes, "materials": materials, "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(blob)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob)
    Path(path).write_bytes(out)
    return {p["name"]: len(p["F"]) for p in parts}, len(out)
