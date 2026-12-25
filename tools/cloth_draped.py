"""What tools/cloth_drape.py found of how clothes hang, `tools/cloth_drape.npz`: for the figures' shape and for their pictures."""
import os

import numpy as np

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cloth_drape.npz")
LEAN, FAR = 1.5, 50000  # its slopes' and its moves' units (tools/cloth_drape.py)
_all = {}


def drapes():
    if not _all and os.path.exists(FILE):
        with np.load(FILE) as z:
            _all.update({k: z[k] for k in z.files})
    return _all


def hang(name, co, was, tall):
    """An outfit's points moved as its garment `name` hangs. `was`: their numbers in MakeHuman's own; `tall`: how high the neck is."""
    D = drapes()
    if name + "_move" not in D:
        return co
    at = {int(k): i for i, k in enumerate(D[name + "_points"])}
    move = D[name + "_move"] / FAR * tall
    out = [p.copy() for p in co]
    for i, k in enumerate(was):
        if k in at:
            x, y, z = move[at[k]].tolist()
            out[i].x, out[i].y, out[i].z = out[i].x + x, out[i].y + y, out[i].z + z
    return out


def larger(a, size):
    """A picture made larger, softly (Catmull and Rom's curve); its row from below first."""
    n = a.shape[0]
    x = (np.arange(size) + 0.5) * n / size - 0.5
    i = np.floor(x).astype(int)
    f = (x - i)[:, None]
    k = (-0.5 * f + f * f - 0.5 * f**3, 1 - 2.5 * f * f + 1.5 * f**3, 0.5 * f + 2 * f * f - 1.5 * f**3, -0.5 * f * f + 0.5 * f**3)
    a = a.reshape(n, n, -1).astype(np.float32)
    a = sum(w[..., None] * a[np.clip(i + d - 1, 0, n - 1)] for d, w in enumerate(k))
    a = np.swapaxes(a, 0, 1)
    a = sum(w[..., None] * a[np.clip(i + d - 1, 0, n - 1)] for d, w in enumerate(k))
    return np.swapaxes(a, 0, 1)


def folds(name, size):
    """A garment's folds for its picture (the row from the top first): how steep to the right and up, and how much light gets
    in, 1 where it lies open. None for one that has none."""
    D = drapes()
    if name + "_slope" not in D:
        return None
    light = D[name + "_light"].astype(np.float32) / 255
    light = np.clip(light / np.percentile(light, 75), 0, 1)
    return larger(D[name + "_slope"].astype(np.float32) / 127 * LEAN, size)[::-1], np.clip(larger(light, size)[::-1, :, 0], 0, 1)
