"""Pack what tools/gear.py made for the web: web/public/models/gear/<set>.glb, and its atlas as KTX2 and WebP.

Run (the tools' own Python, with numpy and Pillow; Node and tools/.bin/basisu for the KTX2 files):
  python tools/gear_pack.py <folder tools/gear.py wrote> [gear] [wood]

The meshes get 16 bits for a place, 8 for a normal and 16 for a place on the atlas (KHR_mesh_quantization, which three.js
reads by itself), corners that are the same joined. The pictures: colour and the packed occlusion, roughness and metal as
ETC1S, the normals as UASTC; the WebP copies, half as large, are for a browser that can't take KTX2.
"""
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public" / "models" / "gear"
WASM = ROOT / "tools" / ".bin" / "basisu" / "basisu_st.wasm"
MODES = {
    "color": ["-etc1s", "-quality", "120"],
    "orm": ["-etc1s", "-linear", "-quality", "100"],
    "normal": ["-uastc", "-uastc_level", "2", "-uastc_rdo_l", "12", "-normal_map", "-mip_renorm", "-ktx2_zstandard_level", "18"],
}
KIND = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read(path):
    """[(name, P, N, T, F)] of a GLB as Blender writes it: one plain mesh a node, no turns."""
    raw = path.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + size])
    blob = raw[28 + size:]

    def get(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        w = WIDE[a["type"]]
        return np.frombuffer(blob, KIND[a["componentType"]], a["count"] * w, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, w)
    for node in doc["nodes"]:
        prims = doc["meshes"][node["mesh"]]["primitives"]
        assert len(prims) == 1 and not {"rotation", "scale", "translation", "matrix"} & node.keys(), node["name"]
        at = prims[0]["attributes"]
        yield node["name"], get(at["POSITION"]), get(at["NORMAL"]), get(at["TEXCOORD_0"]), get(prims[0]["indices"]).reshape(-1, 3)


def write(path, parts):
    blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

    def view(data, target, stride=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target, **({"byteStride": stride} if stride else {})})
        blob.extend(data)
        return len(views) - 1
    for name, P, N, T, F in parts:
        lo, hi = P.min(0), P.max(0)
        mid, half = (lo + hi) / 2, float((hi - lo).max() / 2)
        row = np.zeros(len(P), dtype=[("p", "<i2", 4), ("n", "i1", 4), ("t", "<u2", 2)])
        row["p"][:, :3] = np.clip(np.round((P - mid) / half * 32767), -32767, 32767)
        row["n"][:, :3] = np.clip(np.round(N * 127), -127, 127)
        row["t"] = np.clip(np.round(T * 65535), 0, 65535)
        row, back = np.unique(row, return_inverse=True)
        F = back.reshape(-1)[F]
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        F = F[np.argsort(F.min(1), kind="stable")]
        _, at = np.unique(F.reshape(-1), return_index=True)
        met = F.reshape(-1)[np.sort(at)]  # corners in the order they are met
        first = np.zeros(len(row), dtype=np.int64)
        first[met] = np.arange(len(met))
        row, F = row[met], first[F]
        v = view(row.tobytes(), 34962, row.dtype.itemsize)
        n = len(row)
        base = len(accessors)
        p = row["p"][:, :3]
        accessors += [{"bufferView": v, "byteOffset": 0, "componentType": 5122, "normalized": True, "count": n, "type": "VEC3", "min": [float(x) for x in p.min(0)], "max": [float(x) for x in p.max(0)]},
                      {"bufferView": v, "byteOffset": 8, "componentType": 5120, "normalized": True, "count": n, "type": "VEC3"},
                      {"bufferView": v, "byteOffset": 12, "componentType": 5123, "normalized": True, "count": n, "type": "VEC2"},
                      {"bufferView": view(F.astype("<u2" if n < 65536 else "<u4").tobytes(), 34963), "componentType": 5123 if n < 65536 else 5125, "count": F.size, "type": "SCALAR"}]
        meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": base, "NORMAL": base + 1, "TEXCOORD_0": base + 2}, "indices": base + 3}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1, "translation": [float(x) for x in mid], "scale": [half] * 3})
    while len(blob) % 4:
        blob.append(0)
    doc = {"asset": {"version": "2.0", "generator": "tools/gear_pack.py"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "scene": 0,
           "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes, "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack("<II", len(head), 0x4E4F534A) + head + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
    return sum(a["count"] for a in accessors if a["type"] == "SCALAR") // 3


src = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
for name in sys.argv[2:] or ["gear", "wood"]:
    tris = write(OUT / f"{name}.glb", list(read(src / f"{name}.glb")))
    print(name, tris, "triangles in all copies", (OUT / f"{name}.glb").stat().st_size, "bytes")
    for kind, mode in MODES.items():
        png = src / f"{name}_{kind}.png"
        with tempfile.TemporaryDirectory(prefix="gear-") as tmp:
            shutil.copy(png, Path(tmp) / "in.png")
            run = subprocess.run(["node", "--no-warnings", str(ROOT / "tools" / "basisu.mjs"), str(WASM), tmp, *mode, "-ktx2", "-mipmap", "-file", "in.png", "-output_file", "out.ktx2"], capture_output=True, text=True)
            if run.returncode or not (Path(tmp) / "out.ktx2").exists():
                sys.exit(f"{png}: basisu failed\n{run.stdout[-2000:]}\n{run.stderr[-2000:]}")
            shutil.move(Path(tmp) / "out.ktx2", OUT / f"{name}_{kind}.ktx2")
        im = Image.open(png).convert("RGB")
        im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(OUT / f"{name}_{kind}.webp", quality=86 if kind == "color" else 90, method=6)
        print(" ", kind, im.size, *(f"{f.suffix} {f.stat().st_size}" for f in (OUT / f"{name}_{kind}.ktx2", OUT / f"{name}_{kind}.webp")))
