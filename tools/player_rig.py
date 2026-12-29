"""The skeleton, the movements and the model file of the players' figure (tools/player.py makes the rest).

    python tools/player_rig.py [--work tools/.bin/player] [--out web/public/models/player.glb]
    python tools/player_rig.py --from web/public/models/player.glb [--out web/public/models/player.glb]

Needs numpy only, so the movements can be worked on without baking anything again. With --from it needs not even the
baked figure (tools/.bin/player): the skeleton is read back from a model file this script wrote, its meshes are kept
byte for byte and only the movements are made again.

The bones have the names and the axes of the SWAT character's rig (Quaternius, CC0), which the game poses by hand on
horses, bikes, in cars and at the guns (web/src/net/swat.ts), with a person's own joints. The movements are our own: a
gait is made from what a person's feet do (the heel lands, the sole rolls, the toes push off, the foot swings through)
and the pelvis, the back and the arms that go with it; the legs then reach their feet. So the planted foot stands still
on the ground at the speed the gait is made for (the same numbers as swat.ts GAIT). Only the fall, the flinch and the
hand on a gun come from the old character's clips.

glTF axes: x his left, y up, z ahead; metres.
"""
import argparse
import json
import math
import os
import struct

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OLD = os.path.join(HERE, "assets", "swat.glb")
X, Y, Z = np.eye(3)
FPS = 30
SLOTS = 16  # the palette's columns (swat.ts)


# ---- Rotations as 3 x 3 matrices, angles in degrees.
def rot(axis, deg):
    x, y, z = axis
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    k = 1 - c
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])


def rx(d):
    return rot(X, d)


def ry(d):
    return rot(Y, d)


def rz(d):
    return rot(Z, d)


def unit(v):
    return np.asarray(v, float) / max(1e-12, np.linalg.norm(v))


def align(a, b):
    """The smallest turn that brings direction `a` onto `b`."""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    s = np.linalg.norm(c)
    return np.eye(3) if s < 1e-9 else rot(c / s, math.degrees(math.atan2(s, float(a @ b))))


def from_quat(q):
    x, y, z, w = unit(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def to_quat(m):
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2
        return unit([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4])
    i = int(np.argmax(np.diag(m)))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = math.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])) * 2
    q = [0, 0, 0, (m[k, j] - m[j, k]) / s]
    q[i], q[j], q[k] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s
    return unit(q)


def part(m, k):
    """A share `k` of a rotation."""
    q = to_quat(m)
    q = -q if q[3] < 0 else q
    a = 2 * math.degrees(math.acos(min(1, q[3])))
    return np.eye(3) if a < 1e-4 else rot(unit(q[:3]), a * k)


def ease(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


# ---- The old character: its axes and the few clips kept.
COMP = {5126: np.float32, 5123: np.uint16, 5121: np.uint8, 5125: np.uint32, 5122: np.int16, 5120: np.int8}
SIZE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, path):
        with open(path, "rb") as f:
            d = f.read()
        n = struct.unpack("<I", d[12:16])[0]
        self.j, self.b = json.loads(d[20:20 + n]), d[20 + n + 8:]
        self.names = [x.get("name", "").replace(".", "") for x in self.j["nodes"]]
        self.parent = [-1] * len(self.names)
        for i, x in enumerate(self.j["nodes"]):
            for c in x.get("children", []):
                self.parent[c] = i

    def read(self, i):
        a = self.j["accessors"][i]
        v = self.j["bufferViews"][a["bufferView"]]
        t, n = np.dtype(COMP[a["componentType"]]), SIZE[a["type"]]
        step = v.get("byteStride", t.itemsize * n)
        o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.array([np.frombuffer(self.b, t, n, o + k * step) for k in range(a["count"])])

    def clip(self, name):
        """A clip sampled at FPS: for each moment every node's place and rotation in the world."""
        a = next(a for a in self.j["animations"] if a["name"].split("|")[-1] == name)
        tracks, end = {}, 0
        for c in a["channels"]:
            s = a["samplers"][c["sampler"]]
            t, v = self.read(s["input"])[:, 0], self.read(s["output"])
            end = max(end, float(t[-1]))
            tracks[(c["target"]["node"], c["target"]["path"])] = (t, v)
        return [self.pose({key: self.at(t, v, min(end, k / FPS), key[1]) for key, (t, v) in tracks.items()}) for k in range(int(round(end * FPS)) + 1)]

    @staticmethod
    def at(t, v, now, path):
        if len(t) == 1:
            return v[0]
        i = int(np.clip(np.searchsorted(t, now) - 1, 0, len(t) - 2))
        f = float(np.clip((now - t[i]) / max(1e-9, t[i + 1] - t[i]), 0, 1))
        a, b = v[i].astype(float), v[i + 1].astype(float)
        if path == "rotation" and a @ b < 0:
            b = -b
        return a + (b - a) * f

    def pose(self, tracks):
        P, R, S = {}, {}, {}

        def place(k):
            if k in P:
                return
            x = self.j["nodes"][k]
            t = np.array(tracks.get((k, "translation"), x.get("translation", [0, 0, 0])), float)
            r = from_quat(tracks.get((k, "rotation"), x.get("rotation", [0, 0, 0, 1])))
            s = float(x.get("scale", [1])[0])
            p = self.parent[k]
            if p == -1:
                P[k], R[k], S[k] = t, r, s
            else:
                place(p)
                P[k], R[k], S[k] = P[p] + R[p] @ (t * S[p]), R[p] @ r, S[p] * s

        for k in range(len(self.names)):
            place(k)
        return {self.names[k]: (P[k], R[k]) for k in P}

    def bind(self):
        """Each bone's rotation as the old figure stands, its arms out."""
        out = {}
        for s in self.j["skins"]:
            m = self.read(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
            for n, q in zip(s["joints"], m):
                r = np.linalg.inv(q)[:3, :3]
                out[self.names[n]] = rx(-90) @ r / np.cbrt(np.linalg.det(r))  # the skin is bound with z up
        return out


# ---- The skeleton.
# How far each bone of the back is turned back up (degrees) before a movement turns it. Our two bodies were modelled standing as
# people do, the neck well ahead, the man's upper back round. The recordings turn a skeleton that stands straight, and the person
# recorded has a stoop of their own: put on our bodies as it is, one stoop came on top of the other. The man's ear stood 1.5 cm
# (standing), 7 (walking) and 12 (jogging) ahead of his shoulder joints, the line from the foot of his neck to his ear at 44, 45
# and 32 degrees to the ground (50 to 55 is how people stand). The head's own turn is left as recorded, so the eyes stay level.
# (tools/recorded.py does the same for the villagers, by how the people recorded there stand.)
STRAIGHT = dict(
    man=dict(Abdomen=1.0, Torso=4.0, Chest=8.0, Neck=16.0),
    woman=dict(Abdomen=0.0, Torso=1.0, Chest=2.0, Neck=7.0),
)
# The same for the shoulders, by the skeleton a pack was fitted to: (back, up). Its collarbones point 10 degrees further back with
# the arms out, or lower, than ours, which are modelled with the arms half down: turned as recorded, ours hung low and forward.
HANG = dict(male=(10.6, 7.7), rifle=(10.6, 7.7), people=(0.0, 0.0))  # (`people` has them as far as they are from that person's own stand)
HANG_ELSE = (0.0, 5.7)


def hang(s, pack):
    """What shoulder `s` is turned by before a recording of `pack` turns it (HANG)."""
    g = 1 if s == "L" else -1
    back, up = HANG.get(pack, HANG_ELSE)
    return rz(g * up) @ ry(g * back)


class Rig:
    """`T`: each bone's axes with the arms out (the old rig's); `Q`: from there to how the sculpt stands; `bind`: both."""

    def __init__(self, d, old):
        def g(v):  # Blender's axes to glTF's
            return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)

        self.names = [str(b) for b in d["bones"]]
        self.parent = {b: str(p) for b, p in zip(self.names, d["parents"])}
        self.order = sorted(self.names, key=lambda b: b.startswith(("Foot", "Toe")))  # the feet after the shins they follow
        J, E = g(d["joints"]), g(d["ends"])
        self.J = dict(zip(self.names, J))
        bind = old.bind()
        self.T, self.Q = {}, {}
        for b, e in zip(self.names, E):
            s = b[-1]
            if b.startswith("Ankle"):  # the shin's far end: it turns with the shin
                self.T[b], self.Q[b] = self.T["LowerLeg" + s], self.Q["LowerLeg" + s]
                continue
            self.T[b] = bind.get("Foot" + s if b.startswith("Toe") else b, np.eye(3))
            up = self.Q.get(self.parent[b], np.eye(3))
            a, c = self.T[b] @ Y, e - self.J[b]
            if b.startswith("Foot"):  # flat on the ground in both: only turned out a little
                self.Q[b] = align(a * [1, 0, 1], c * [1, 0, 1])
            elif b.startswith("Toe"):
                self.Q[b] = self.Q["Foot" + s]
            elif b[-1] in "LR" and not b.startswith("Shoulder"):
                self.Q[b] = align(up @ a, c) @ up
            else:
                self.Q[b] = np.eye(3)
        self.bind = {b: self.Q[b] @ self.T[b] for b in self.names}
        self.off = {b: (self.bind[p].T @ (self.J[b] - self.J[p]) if p else self.J[b]) for b, p in self.parent.items()}
        self.len = {b: float(np.linalg.norm(v)) for b, v in self.off.items()}
        # The turn that points the sculpt's foot straight ahead.
        self.ahead = {s: ry(-math.degrees(math.atan2(self.J["Toe" + s][0] - self.J["Ankle" + s][0], self.J["Toe" + s][2] - self.J["Ankle" + s][2]))) for s in "LR"}

    @classmethod
    def from_model(cls, m, old):
        """The skeleton of a model file this script wrote (`m`: a Glb): the joints and the bind from its skin, the
        ankles from their nodes (the shin is at rest in `at_rest`, so a node's place is its offset `off`)."""
        rig = cls.__new__(cls)
        bones = [i for i, x in enumerate(m.j["nodes"]) if "mesh" not in x and x.get("name") != "Player"]
        rig.names = ["Ankle" + m.names[i][-5] if m.names[i].endswith("_end") else m.names[i] for i in bones]
        rig.parent = {rig.names[i]: (rig.names[m.parent[i]] if m.parent[i] in bones else "") for i in bones}  # Root hangs from Player
        rig.order = sorted(rig.names, key=lambda b: b.startswith(("Foot", "Toe")))
        skin = m.j["skins"][0]
        ibm = m.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).astype(float)
        rig.J, rig.bind = {}, {}
        for n, q in zip(skin["joints"], ibm):
            q = q.T
            b = rig.names[n]
            rig.bind[b] = q[:3, :3].T
            rig.J[b] = -rig.bind[b] @ q[:3, 3]
        for s in "LR":
            sh, t = "LowerLeg" + s, m.j["nodes"][rig.names.index("Ankle" + s)]["translation"]
            rig.J["Ankle" + s], rig.bind["Ankle" + s] = rig.J[sh] + rig.bind[sh] @ np.array(t, float), rig.bind[sh]
        bind = old.bind()
        rig.T = {}
        for b in rig.names:
            if b.startswith("Ankle"):
                continue
            rig.T[b] = bind.get("Foot" + b[-1] if b.startswith("Toe") else b, np.eye(3))
        for s in "LR":
            rig.T["Ankle" + s] = rig.T["LowerLeg" + s]
        rig.Q = {b: rig.bind[b] @ np.linalg.inv(rig.T[b]) for b in rig.names}
        rig.off = {b: (rig.bind[p].T @ (rig.J[b] - rig.J[p]) if p else rig.J[b]) for b, p in rig.parent.items()}
        rig.len = {b: float(np.linalg.norm(v)) for b, v in rig.off.items()}
        rig.ahead = {s: ry(-math.degrees(math.atan2(rig.J["Toe" + s][0] - rig.J["Ankle" + s][0], rig.J["Toe" + s][2] - rig.J["Ankle" + s][2]))) for s in "LR"}
        return rig

    def straight(self, b):
        """What bone `b` of the back is turned by before anything else, to stand straight (STRAIGHT)."""
        return rx(-STRAIGHT[self.body].get(b, 0.0))

    def way(self, b):
        """Where bone `b` points with the arms out."""
        return unit(self.T[b] @ Y)

    def child_way(self, b, c):
        """Where the joint `c` lies from bone `b` with the arms out."""
        return unit(self.T[b] @ self.off[c])


class Moment:
    """One moment: how far each bone is turned from standing with the arms out (`D`, in the world), and where it is."""

    def __init__(self, rig, pelvis):
        self.r, self.D, self.P = rig, {"Root": np.eye(3)}, {"Root": np.zeros(3), "Body": np.asarray(pelvis, float)}

    def W(self, b):
        return self.D[b] @ self.r.T[b]

    def place(self, b):
        p = self.r.parent[b]
        self.P[b] = self.P[p] + self.W(p) @ self.r.off[b]
        return self.P[b]

    def set(self, b, D):
        self.D[b] = D
        if b not in self.P:
            self.place(b)

    def leg(self, s, ankle, knee):
        """Thigh and shin to an ankle, the knee towards `knee` (a direction). Returns where the ankle came."""
        r = self.r
        h = self.place("UpperLeg" + s)
        a, b = r.len["LowerLeg" + s], r.len["Ankle" + s]
        d = np.asarray(ankle, float) - h
        n = min(np.linalg.norm(d), (a + b) * 0.998)
        d = unit(d)
        c = (a * a + n * n - b * b) / (2 * a * n)
        k = unit(np.asarray(knee, float) - d * (np.asarray(knee, float) @ d))
        kn = h + d * a * c + k * a * math.sqrt(max(0, 1 - c * c))
        for bone, nxt, way in (("UpperLeg", "LowerLeg", kn - h), ("LowerLeg", "Ankle", h + d * n - kn)):
            way = unit(way)
            fore = unit(k - way * (k @ way))
            D = np.stack([np.cross(-way, fore), -way, fore], 1)  # down goes along the bone, ahead goes to the knee's side
            self.set(bone + s, align(D @ r.child_way(bone + s, nxt + s), way) @ D)
        self.set("Ankle" + s, self.D["LowerLeg" + s])
        return self.P["Ankle" + s]

    def foot(self, s, at, turn, toes=None):
        """The foot, turned from how the sculpt's stands when it points straight ahead; the toes by themselves."""
        F = self.r.ahead[s] @ self.r.Q["Foot" + s]
        self.P["Foot" + s] = np.asarray(at, float)
        self.D["Foot" + s] = turn @ F
        self.set("Toe" + s, (turn if toes is None else toes) @ F)

    def back(self, pelvis, chest, neck, head, shrug=0.0):
        """The pelvis, the spine shared out up to the chest, the neck and the head: all turned in the world."""
        self.D["Body"] = pelvis
        between = pelvis.T @ chest
        for b, k in (("Hips", 0.1), ("Abdomen", 0.4), ("Torso", 0.75), ("Chest", 1.0)):
            self.set(b, pelvis @ part(between, k) @ self.r.straight(b))
        self.set("Neck", neck @ self.r.straight("Neck"))
        self.set("Head", head)
        for s, g in (("L", 1), ("R", -1)):
            self.set("Shoulder" + s, self.D["Chest"] @ rz(g * shrug))

    def arm(self, s, swing, out, bend, chest, turn_in=0.0, hand=0.0):
        """An arm hanging: swung ahead by `swing`, held `out`, the elbow bent (degrees)."""
        g = 1 if s == "L" else -1
        upper, hang = chest @ rx(-swing), rz(-g * (90 - out))
        inward = ry(-g * turn_in)
        self.set("UpperArm" + s, upper @ hang)
        self.set("LowerArm" + s, upper @ inward @ rx(-bend) @ hang)
        self.set("Wrist" + s, upper @ inward @ rx(-bend - hand) @ hang)

    def locals(self):
        """Each bone's own rotation, and its place where it moves by itself."""
        out = {}
        for b in self.r.names:
            if b not in self.D:
                continue
            p = self.r.parent[b]
            m = self.W(p).T if p else np.eye(3)
            out[b] = (to_quat(m @ self.W(b)), m @ (self.P[b] - self.P[p]) if b == "Body" or b.startswith("Foot") else None)
        return out


# ---- The gaits.
# speed (m/s) and period (s): the same numbers stand in swat.ts GAIT. `duty`: the part of the stride a foot is down;
# `land`, `push`: the foot's pitch as it lands and leaves (toes up +); `lift`: how high the ankle swings (m); `low`, `bob`,
# `sway`: the pelvis (m); `yaw`, `drop`: its turns; `arms`: swing, out, bend, how much more it bends ahead; `ahead`: the
# part of the stance before the foot passes under the hip; `width`: of the track, 1 is the hips'; `way`: 180 backwards.
# None goes sideways: there the game turns the legs to the way and the feet the rest of it (web/src/net/gait.ts, Facing).
GAITS = dict(
    Walk=dict(speed=1.4, period=1.06, duty=0.62, land=20, push=-48, lift=0.13, low=0.045, bob=0.022, sway=0.020, yaw=6, drop=3.0, lean=3, chest=5, arms=(20, 12, 14, 14), ahead=0.53, width=0.80),
    Walk_Slow=dict(speed=0.7, period=1.35, duty=0.68, land=12, push=-30, lift=0.09, low=0.035, bob=0.010, sway=0.024, yaw=4, drop=2.0, lean=3, chest=3, arms=(9, 12, 14, 6), ahead=0.52, width=0.95),
    Walk_Back=dict(speed=1.2, period=1.05, duty=0.64, land=-24, push=12, lift=0.10, low=0.035, bob=0.012, sway=0.022, yaw=4, drop=2.0, lean=5, chest=3, arms=(10, 13, 18, 8), ahead=0.52, width=0.95, way=180),
    Jog=dict(speed=2.45, period=0.76, duty=0.42, land=10, push=-52, lift=0.20, low=0.050, bob=0.026, sway=0.014, yaw=8, drop=3.5, lean=6, chest=9, arms=(26, 10, 72, 10), ahead=0.45, width=0.55),
    Run=dict(speed=3.5, period=0.70, duty=0.36, land=8, push=-58, lift=0.30, low=0.055, bob=0.032, sway=0.012, yaw=10, drop=4.5, lean=9, chest=12, arms=(34, 9, 88, 12), ahead=0.42, width=0.45),
    Run_Shoot=dict(speed=3.5, period=0.68, duty=0.38, land=8, push=-54, lift=0.25, low=0.075, bob=0.024, sway=0.014, yaw=7, drop=3.5, lean=13, chest=5, arms=(12, 12, 70, 6), ahead=0.42, width=0.55),
    Run_Back=dict(speed=2.6, period=0.70, duty=0.44, land=-30, push=4, lift=0.14, low=0.075, bob=0.020, sway=0.016, yaw=5, drop=2.5, lean=7, chest=4, arms=(12, 12, 50, 8), ahead=0.5, width=0.80, way=180),
)


def hermite(a, b, va, vb, u):
    u2, u3 = u * u, u * u * u
    return a * (2 * u3 - 3 * u2 + 1) + va * (u3 - 2 * u2 + u) + b * (3 * u2 - 2 * u3) + vb * (u3 - u2)


def gait(rig, g, u):
    """The figure at moment `u` (0..1) of a stride: 0 is the left foot landing."""
    J, tau = rig.J, math.tau
    duty, stride = g["duty"], g["speed"] * g["period"]
    back = g.get("way", 0) == 180
    go, runs, rev = -Z if back else Z, duty < 0.5, -1 if back else 1
    # The pelvis is highest over the standing foot walking, and in the air between two running.
    mid = duty / 2
    high = math.cos(tau * 2 * (u - mid)) * (-1 if runs else 1)
    over = math.cos(tau * (u - mid))  # +1 over the left foot
    step = math.cos(tau * u) * rev  # +1 as the left foot is furthest ahead
    pelvis = J["Body"] + Y * (-g["low"] + g["bob"] * high) + X * g["sway"] * over
    tilt = rz(g["drop"] * math.cos(tau * (u - mid * 0.8)))  # the free side drops a little
    lean = rx(g["lean"] + (2.0 if runs else 0.8) * high)
    body = ry(-g["yaw"] * step) @ part(lean, 0.55) @ tilt
    chest = ry(g["chest"] * step) @ lean @ part(tilt, -0.35)
    p = Moment(rig, pelvis)
    p.back(body, chest, part(chest, 0.55), part(lean, 0.25), shrug=1.5 * high)
    for s, at, sg in (("L", 0.0, 1), ("R", 0.5, -1)):
        f = (u - at) % 1.0
        ank = J["Ankle" + s]
        heading = ry(sg * 4)
        across = heading @ X
        to_ball = heading @ rig.ahead[s] @ (J["Toe" + s] - ank)
        to_heel = heading @ np.array([0, -ank[1], -0.055])
        base = X * (J["UpperLeg" + s][0] * g["width"]) + Y * ank[1]

        def stance(k):
            """`k` 0..1 over the stance: the ankle, and the pitch of the foot and of its toes."""
            flat = base + go * (stride * duty * (g["ahead"] - k))
            early, late = (0.16, 0.45) if runs else (0.2, 0.52)
            pitch = g["land"] * (1 - ease(k / early)) + g["push"] * ease((k - late) / (1 - late)) ** 1.25
            hinge = to_heel if pitch >= 0 else to_ball  # on the heel, or on the ball with the toes flat
            return flat + hinge - rot(across, -pitch) @ hinge, pitch, pitch if pitch >= 0 else pitch * 0.12

        if f < duty:
            ankle, pitch, toes = stance(f / duty)
        else:
            k = (f - duty) / (1 - duty)
            (a0, p0, t0), (a1, p1, _) = stance(1.0), stance(0.0)
            e, span = 1e-3, (1 - duty) / duty
            va, vb = (a0 - stance(1 - e)[0]) / e * span, (stance(e)[0] - a1) / e * span
            peak = 0.40
            h = math.sin(math.pi * (0.5 * k / peak if k < peak else 0.5 + 0.5 * (k - peak) / (1 - peak))) ** 1.5
            ankle = hermite(a0, a1, va * 0.8, vb * 0.85, k) + Y * g["lift"] * h
            # The toes hang as the foot leaves and come up before it lands.
            hang = 1 + (0.35 * math.sin(math.pi * min(1, k / 0.62)) if runs and not back else 0)
            pitch = p0 * (1 - ease(k / 0.62)) * hang + p1 * ease((k - 0.5) / 0.5) + 5 * math.sin(math.pi * k) ** 2
            toes = pitch + (t0 - p0) * (1 - ease(k / 0.3))
        got = p.leg(s, ankle, heading @ ry(sg * 5) @ Z)
        p.foot(s, got, rot(across, -pitch) @ heading, rot(across, -toes) @ heading)
    swing, out, bend, more = g["arms"]
    for s, sg in (("L", 1), ("R", -1)):
        a = -sg * math.cos(tau * (u - 0.02)) * rev  # against its own leg
        p.arm(s, swing * a + (-6 if runs else 4), out, bend + more * a, chest, turn_in=18 if runs else 8, hand=6)
    return p


def standing(rig, t, T, armed):
    """Standing: breathing, the weight on one leg and now and then a little more or less."""
    J = rig.J
    slow = math.sin(math.tau * t / T)
    br = slow if armed else math.sin(2 * math.tau * t / T)
    if armed:  # braced: the left foot ahead, the knees soft, leaning a little into the gun
        pelvis = J["Body"] + np.array([0.004 * slow, -0.045 + 0.002 * br, 0.01])
        body, chest = ry(-24) @ rx(5), ry(-4) @ rx(8 + 0.7 * br)
        feet = dict(L=(0.125, 0.135, 4), R=(-0.13, -0.15, -30))
    else:
        pelvis = J["Body"] + np.array([-0.032 + 0.008 * slow, -0.014 + 0.001 * br, 0.0])
        body, chest = ry(-4 + slow) @ rz(-2.6 + 0.5 * slow) @ rx(1), ry(1.5 + slow) @ rx(0.5 + 0.8 * br) @ rz(1.4 - 0.5 * slow)
        feet = dict(L=(0.155, 0.055, 17), R=(-0.082, -0.015, -9))
    p = Moment(rig, pelvis)
    p.back(body, chest, part(chest, 0.6), ry(1.2 * slow) @ rx(1), shrug=1 + br)
    for s, sg in (("L", 1), ("R", -1)):
        x, z, yaw = feet[s]
        p.foot(s, p.leg(s, (x, J["Ankle" + s][1], z), ry(yaw * 0.8) @ Z), ry(yaw))
        if armed:
            p.arm(s, 18, 14, 60, chest, 10, 5)
        else:
            p.arm(s, 2 + 1.2 * slow * sg, 13 + 0.8 * br, 15 + 2 * br, chest, 10, 8)
    return p


def old_moment(rig, pose, base):
    """A moment of one of the old character's clips on this skeleton: its turns, its pelvis' way at our size."""
    p = Moment(rig, rig.J["Body"] + (pose["Body"][0] - base) * (rig.J["Body"][1] / base[1]))
    for b in rig.names:
        if b == "Root" or b.startswith(("Ankle", "Toe", "Foot")):
            continue
        p.set(b, pose[b][1] @ rig.T[b].T)
    for s in "LR":
        p.set("Ankle" + s, p.D["LowerLeg" + s])
        D = pose["Foot" + s][1] @ rig.T["Foot" + s].T
        p.P["Foot" + s], p.D["Foot" + s] = p.P["Ankle" + s], D
        p.set("Toe" + s, D)
    return p


def on_ground(rig, p):
    """Keeps a falling body's arms and hands over the ground, and its back with the pack a little off it."""
    down = ease((0.75 - p.P["Body"][1]) / 0.5)
    for b in p.P:
        if b != "Root":
            p.P[b] = p.P[b] + [0, 0.05 * down, 0]
    for s in "LR":
        hand = [b for b in rig.order if b[-1] == s and b[:-1].rstrip("123") in ("Thumb", "Index", "Middle", "Ring", "Pinky")]
        for bone, nxt, low, after in (("UpperArm", "LowerArm", 0.065, ["LowerArm", "Wrist"]), ("LowerArm", "Wrist", 0.05, ["Wrist"]), ("Wrist", "Middle1", 0.04, [])):
            way = p.P[nxt + s] - p.P[bone + s]
            n = np.linalg.norm(way)
            if p.P[nxt + s][1] >= low:
                continue
            y = min(0.95, (low - p.P[bone + s][1]) / n)
            flat = unit(way * [1, 0, 1]) * math.sqrt(1 - y * y)
            turn = align(way, flat + [0, y, 0])
            for b in [bone + s] + [x + s for x in after] + hand:
                p.D[b] = turn @ p.D[b]
            for b in [x + s for x in ["LowerArm", "Wrist"] if x in after] + hand:
                p.place(b)
    return p


# A hand closed round a handle (the first finger along the trigger), and one held under a gun's fore-end: how far each
# finger's three bones are bent from the hand's line (degrees); the thumb's are directions: along the hand, towards the
# little finger, out of the palm.
FIST = dict(Index=(22, 62, 88), Middle=(38, 122, 172), Ring=(40, 124, 174), Pinky=(44, 126, 172), Thumb=((0.45, -0.25, 0.85), (0.88, 0.15, 0.45), (0.95, 0.2, 0.05)))
CUP = dict(Index=(28, 72, 104), Middle=(30, 76, 108), Ring=(32, 78, 110), Pinky=(36, 80, 110), Thumb=((0.7, -0.5, 0.5), (0.85, -0.1, 0.5), (0.9, 0.05, 0.4)))


def close_hand(rig, p, s, curls):
    """Bends a hand's fingers (FIST, CUP); the wrist stays as it is."""
    w = "Wrist" + s
    at = {b: rig.bind[w].T @ (rig.J[b + s] - rig.J[w]) for b in ("Middle1", "Index1", "Pinky1")}
    a = unit(at["Middle1"])
    r = at["Pinky1"] - at["Index1"]
    r = unit(r - a * (r @ a))
    frame = p.W(w) @ np.stack([a, r, np.cross(r, a) if s == "L" else np.cross(a, r)], 1)
    for f, bends in curls.items():
        up = p.D[w]
        for i, k in enumerate(bends):
            b = f"{f}{i + 1}{s}"
            way = frame @ unit(k if f == "Thumb" else (math.cos(math.radians(k)), 0, math.sin(math.radians(k))))
            up = align(up @ rig.way(b), way) @ up
            p.D[b] = up
            p.place(b)


# ---- Gaits from motion capture.
# A person recorded walking and running (tools/mocap_extract.py reads the clips; they are not ours to hand on, so they
# stay in tools/.bin and only the movements made from them on this skeleton are in the model file). Without them the
# gaits above are used. Per movement: the pack and the clip, the speed (m/s) and the period (s) it is made for (the
# speeds of swat.ts GAIT: a recorded stride is made longer or shorter to fit, the feet still planted), whether the
# arms are the recording's (a pack recorded with a rifle held: the arms swing as the gaits above have them), `deep`:
# how much of the recording's bend of the standing knee is kept, and `lean`: how much of its lean (a recorded run is a
# sprinter's, low and far forward: the jog made from it stands up more).
MOCAP = os.path.join(HERE, ".bin", "mixamo")
# A second library: people walking and running at several paces (Microsoft Rocketbox, MIT, credited in docs/CREDITS.md;
# tools/recorded.py fetches the recordings and reads their joints out). `legs` in the table below: the legs and the pelvis
# from there, under the back, the arms and the head of the clip in `src`, each moment of the stride with its own.
ROCKETBOX = os.path.join(HERE, ".bin", "rocketbox", "moves.npz")
# The stance behind a gun as standing() has it and the game aims from (swat.ts turns the chest on from there): the pelvis
# and the chest turned so far to the right (degrees). The rifle pack stands turned 50 and hunched 40 degrees over its
# rifle; with the game's own turn on top the shoulders stood square to the side and the figure leaned over sideways.
GUN = (-24.0, -4.0)
CAPTURED = dict(
    # Walking, strolling, jogging, running and standing are whole people since 28 Dec 2026 (Yoshi: "character movement still
    # needs a serious improvement"): the feet, the hips, the back, the arms and the head of one recording, a man's for the man
    # and a woman's for the woman (`people` below). Before, the legs of one recording went under the back and the arms of
    # another, every moment was averaged with its mirror image, and the hips were on rails: measured on the jog, the hips
    # moved 0 cm sideways (people 1 to 7), the feet landed 22 cm apart (1 to 12), a hand never came behind the shoulder
    # (12 cm) and the pelvis turned 3 degrees walking and 5 sprinting (13 to 30). Two names and a number: between two strides
    # of the same person, so much of the way to the second (a run at 3,5 m/s lies between the two they were recorded at).
    Walk=dict(src=("people", dict(man="m_walk_neutral", woman="f_walk_neutral")), speed=1.4, period=1.057, deep=0.85, floor=True),
    Walk_Slow=dict(src=("people", dict(man="m_walk_stroll_01", woman="f_walk_slow_01")), speed=0.7, period=1.537, deep=0.85, floor=True),
    # Backwards: the back from the pack `side` (the library's walk with a rifle held, fitted to this figure), the legs a
    # walk's, played backwards: that is how people walk backwards, joint for joint (the toes come down first and the heel
    # leaves last). The pack's own took steps of 73 and 53 cm, a limp.
    Walk_Back=dict(src=("side", "back_st100_sp25_o85"), legs="m_walk_neutral_01", back=True, speed=1.2, period=1.0, deep=0.8, arms=False, lean=0.3, stance=GUN, floor=True, even=True),
    Jog=dict(src=("people", dict(man="m_run_neutral_01", woman=("f_run_slow_01", "f_run_neutral_02", 0.6))), speed=2.45, period=0.757, floor=True, fingers="EASY"),
    Run=dict(src=("people", dict(man=("m_run_neutral_01", "m_run_fast_01", 0.35), woman=("f_run_neutral_02", "f_run_fast_01", 0.35))), speed=3.5, period=0.702, floor=True, fingers="EASY"),
    Run_Shoot=dict(src=("rifle", "run_forward"), speed=3.5, period=0.62, lean=0.3, stance=GUN, even=True),
    # The backward run from the pack `run`: the library's run backwards fitted to this figure (recorded at 2,74 m/s, a
    # stride of 1,46 m in 0,53 s; the game's backward sprint is 2,45), at its recorded stride. Before, the rifle pack's
    # 4,84 m/s run, its 2,4 m stride made a third shorter and its knees kept 70% bent: a lunge; the planted foot slid
    # 0,12 m/s in it (now 0,03).
    Run_Back=dict(src=("run", "back_st100_sp50_o50"), speed=2.6, period=0.56, arms=False, lean=0.3, stance=GUN, even=True),
    # Standing: `still`, nothing covered; `keys`: so many moments of it, evenly spread (it moves slowly).
    Idle_Neutral=dict(src=("people", dict(man="m_idle_neutral_01", woman="f_idle_neutral_02")), still=True, keys=90),
    # What someone who stands a while does now and then; each begins and ends as the stand does (swat.ts plays one, then goes
    # on standing): a look over the shoulder, the hair or the shoulder put right, the arms shaken loose, a hand to the face.
    Idle_A=dict(src=("people", dict(man="m_idle_look_around_01", woman="f_idle_look_around_01")), still=True, keys=46),
    Idle_B=dict(src=("people", dict(man="m_idle_shake_arms_01", woman="f_idle_shake_arms_01")), still=True, keys=46),
    Idle_C=dict(src=("people", dict(man="m_idle_dust_01", woman="f_idle_touch_hair_01")), still=True, keys=52),
    Idle_D=dict(src=("people", dict(man="m_idle_touch_face_01", woman="f_idle_move_01")), still=True, keys=56),
    # The back under every pose that isn't on their feet: on a saddle, in a car, on a bench, a ladder, a rope, in the water. Those
    # were fitted to this stand (the pack `male`): upright and even. On the living one above, its weight on one leg, a quad's
    # second rider was 3 cm short of the rail and nodded at 14 m/s as the back gave way (net/barReach.ts).
    Idle_Seat=dict(src=("male", "idle"), still=True, keys=100),
    # Crouching (the game's own was the hips let down over the walk: a deep squat, the arms hanging): down on one knee
    # standing still (the pack `rifle`), and the low walk ahead and back from the pack `side`: the library's crouched walk
    # set near its slowest (ahead recorded at 0,59 m/s, a stride of 1,26 m in 2,13 s; backwards 0,67 m/s, 1,12 m in
    # 1,67 s), each played at its recorded stride at the crouching speed, so over its own period, the two legs alike (as
    # recorded one stepped 11 and 20% further than the other). Before, the rifle pack's 2 m strides were made 60% shorter:
    # a shuffle, the knees together. `low`: the pelvis as recorded, that much lower, both at one height (the head comes
    # where the game's own crouch had it, 37 cm under standing). `bob`: its rise and fall 60% of the recorded one. `hands`:
    # the arms without a gun, held ahead over the knees (swing, out, bend in degrees) instead of the pack's rifle. `plumb`: how
    # much of what the trunk hangs to one side over the whole stride is taken out (as recorded 7 and 12 degrees to the right,
    # over the rifle's stock: from behind, someone creeping along crooked).
    Crouch_Idle=dict(src=("rifle", "idle_crouching"), still=True, keys=32, arms=False, hands=(26, 8, 78), low=-0.045, lean=0.6, stance=GUN, eyes=5),  # 4,5 cm up: the knee on the ground, not in it
    Crouch_Walk=dict(src=("side", "cfwd_st0_sp7_o50"), speed=0.63, period=2.0, arms=False, hands=(-2, 10, 88), low=0.07, lean=0.55, bob=0.6, plumb=0.85, stance=GUN, eyes=5, even=True),
    Crouch_Back=dict(src=("side", "cback_st0_sp10_o50"), speed=0.63, period=1.78, arms=False, hands=(-2, 10, 88), low=0.15, lean=0.55, bob=0.6, plumb=0.85, stance=GUN, eyes=5, even=True),
)
# Backwards a figure without a gun turns and walks forward (swat.ts), so those gaits show with a gun up: from recordings
# with a rifle held (the packs `rifle` and `side`), the same stance ahead and back.
# Sideways had recordings of its own until 25 Dec 2026 (strafes, one foot crossing behind the other): their shins went
# through each other and one step was longer than the next. Now the legs walk (web/src/net/gait.ts, Facing).
# A hand at rest: the fingers a little bent (degrees per bone), the thumb beside the first finger.
EASY = dict(Index=(30, 70, 98), Middle=(36, 80, 110), Ring=(41, 86, 116), Pinky=(45, 90, 118), Thumb=((0.72, -0.4, 0.55), (0.88, -0.05, 0.46), (0.93, 0.1, 0.36)))  # running
LOOSE = dict(Index=(20, 52, 74), Middle=(26, 62, 86), Ring=(31, 68, 94), Pinky=(35, 72, 98), Thumb=((0.78, -0.42, 0.46), (0.9, -0.12, 0.42), (0.93, 0.08, 0.36)))
SPINE = dict(Body="Hips", Hips="Hips", Abdomen="Spine", Torso="Spine1", Chest="Spine2", Neck="Neck", Head="Head")
ARM = dict(Shoulder="Shoulder", UpperArm="Arm", LowerArm="ForeArm", Wrist="Hand")
SIDE = dict(L="Left", R="Right")


def angle(m):
    return math.degrees(math.acos(float(np.clip((np.trace(m) - 1) / 2, -1, 1))))


class Capture:
    """One recorded stride, going round: `Q` each joint's place with the way covered taken out, `R` each bone's turn
    from standing with the arms out, `v` the speed it was walked at (m/s, a vector), `T` its period; frame 0 is the
    left foot landing."""

    def __init__(self, d, clip, still=False, cut=None, floor=False, back=False):
        self.i = {str(b): k for k, b in enumerate(d["bones"])}
        self.rest = d["rest_P"].astype(float)
        P, R = d["P_" + clip].astype(float), d["R_" + clip].astype(float)
        if back:
            P, R = P[::-1], R[::-1]
        if cut:
            # One stride out of a longer recording (frames `cut[0]` to `cut[1]`, the same moment of two strides), closed:
            # what the last frame differs from the first is taken out evenly over the stride.
            P, R = P[cut[0]:cut[1] + 1].copy(), R[cut[0]:cut[1] + 1].copy()
            way = (P[-1, self.i["Hips"]] - P[0, self.i["Hips"]]) * [1, 0, 1]
            gap, back = P[0] + way - P[-1], [R[0, j] @ R[-1, j].T for j in range(R.shape[1])]
            for k in range(len(P)):
                t = k / (len(P) - 1)
                P[k] += gap * t
                for j in range(R.shape[1]):
                    R[k, j] = part(back[j], t) @ R[k, j]
        n, hips = len(P), P[:, self.i["Hips"]]
        # The last frame is the first again, or the stride ends one frame before it.
        closed = max(angle(R[-1, k] @ R[0, k].T) for k in (self.i["LeftUpLeg"], self.i["RightUpLeg"], self.i["Spine2"])) < 4
        N = n - 1 if closed else n
        way = (hips[-1] - hips[0]) * (1 if closed else n / (n - 1)) * [1, 0, 1]
        step = way / N
        Q = P[:N] - step * np.arange(N)[:, None, None]
        Q = Q - Q[:, self.i["Hips"]].mean(0) * [1, 0, 1]
        self.floor = 0.0
        if floor:
            # The recording's own floor: how high its toes' joints stand while they stand still, over where the rest pose
            # has them (some fittings keep a planted sole up to 2 cm over the ground, more than captured() lets down).
            # Every place is let down by it.
            up = []
            for b in ("LeftToeBase", "RightToeBase"):
                t = Q[:, self.i[b]]
                over = np.linalg.norm((np.roll(t, -1, 0) - t + step) * [1, 0, 1], axis=1)
                up += list(t[over < 0.1 * np.linalg.norm(step), 1] - self.rest[self.i[b], 1])
            self.floor = float(np.median(up)) if up else 0.0
            Q = Q - Y * self.floor
        # The left foot lands: slow over the ground and low, after it swung.
        f = Q[:, self.i["LeftFoot"]]
        over = np.linalg.norm(np.roll(f, -1, 0) - f + step, axis=1)
        down = (over < 0.45 * np.linalg.norm(step)) & (f[:, 1] < f[:, 1].min() + 0.06)
        starts = [k for k in range(N) if down[k] and not down[k - 1]]
        length = lambda k: next((j for j in range(N) if not down[(k + j) % N]), N)
        k0 = max(starts, key=length) if starts else int(np.argmax(f @ unit(way)))
        if still:
            k0 = 0
        self.Q, self.R = np.roll(Q, -k0, 0), np.roll(R[:N], -k0, 0)
        # Where in the stride the right foot lands (0..1), the same way.
        f = self.Q[:, self.i["RightFoot"]]
        over = np.linalg.norm(np.roll(f, -1, 0) - f + step, axis=1)
        down = (over < 0.45 * np.linalg.norm(step)) & (f[:, 1] < f[:, 1].min() + 0.06)
        starts = [k for k in range(N) if down[k] and not down[k - 1]]
        self.half = max(starts, key=lambda k: next((j for j in range(N) if not down[(k + j) % N]), N)) / N if starts and not still else 0.5
        self.v, self.T, self.N = step * FPS, N / FPS, N
        ahead = {b: R[:N, self.i[b]] @ Z for b in ("Hips", "Spine2")}  # how far the pelvis and the chest stand turned, over the stride
        self.yaw = {b: math.degrees(math.atan2(a[:, 0].mean(), a[:, 2].mean())) for b, a in ahead.items()}
        r, i = self.rest, self.i
        self.sides = {}  # what each bone of the trunk hangs to one side over the stride (captured: `plumb`)
        self.leg = {s: float(np.linalg.norm(r[i[n + "UpLeg"]] - r[i[n + "Leg"]]) + np.linalg.norm(r[i[n + "Leg"]] - r[i[n + "Foot"]])) for s, n in SIDE.items()}

    def at(self, k, b):
        return self.Q[k % self.N, self.i[b]]

    def turn(self, k, b):
        return self.R[k % self.N, self.i[b]]

    def between(self, u, b):
        """A bone's turn at a moment `u` that need not be a frame."""
        k = math.floor(u)
        a = self.turn(k, b)
        return part(self.turn(k + 1, b) @ a.T, u - k) @ a

    def put(self, u, b):
        """A joint's place at a moment `u` that need not be a frame."""
        k = math.floor(u)
        return self.at(k, b) * (1 - u + k) + self.at(k + 1, b) * (u - k)

    def even(self):
        """Left and right alike: every moment halfway to its mirror image half a stride on."""
        M, half = np.diag([-1.0, 1, 1]), self.N / 2
        Q, R = self.Q.copy(), self.R.copy()
        for b, j in self.i.items():
            o = b.replace("Left", "#").replace("Right", "Left").replace("#", "Right")
            if o not in self.i:
                continue
            for k in range(self.N):
                n = math.floor(k + half)
                w = k + half - n
                Q[k, j] = (self.at(k, b) + M @ (self.at(n, o) * (1 - w) + self.at(n + 1, o) * w)) / 2
                a = self.turn(k, b)
                R[k, j] = part(M @ self.between(k + half, o) @ M @ a.T, 0.5) @ a
        self.Q, self.R = Q, R
        return self


# How the bones of a Rocketbox recording lie (x along the bone, y) in someone who stands straight with the arms out, the palms
# down (z up, facing -y; as in tools/recorded.py), and what the other packs call them.
def lies(x, y):
    return np.stack([np.array(x, float), np.array(y, float), np.cross(x, y)], 1)


TURNED = np.array([[1.0, 0, 0], [0, 0, 1], [0, -1, 0]])  # from Blender's axes to ours
SPINAL = ("Spine", "Spine1", "Spine2", "Neck", "Head")
PEOPLE = {"Pelvis": ("Hips", lies((0, 0, 1), (0, -1, 0)))}
PEOPLE.update({b: (b, lies((0, 0, 1), (0, -1, 0))) for b in SPINAL})
for _s, _out in (("L", (1, 0, 0)), ("R", (-1, 0, 0))):
    PEOPLE.update({f"{_s} {b}": (SIDE[_s] + n, lies(x, y)) for b, n, x, y in (
        ("Clavicle", "Shoulder", _out, (0, 1, 0)), ("UpperArm", "Arm", _out, (0, 1, 0)), ("Forearm", "ForeArm", _out, (0, 1, 0)), ("Hand", "Hand", _out, (0, 0, -1)),
        ("Thigh", "UpLeg", (0, 0, -1), (0, -1, 0)), ("Calf", "Leg", (0, 0, -1), (0, -1, 0)), ("Foot", "Foot", (0, 0, -1), (0, -1, 0)), ("Toe0", "ToeBase", (0, -1, 0), (0, 0, 1)))})
DRAWN = 0.8  # who runs draws the shoulders up, in a jumper a shrug: so much of what they are off the stand all the way round goes off again


def nearest(m):
    """The turn nearest to a mean of turns."""
    u, _, v = np.linalg.svd(m)
    return u @ v


def on_their_feet(P, at):
    """The way of the root put back. The library took it out to a straight line at one speed, so in its walks and runs the hips
    stand still sideways and the planted foot slides from under them. Someone's planted foot stands: how it slides is how the
    body went over it, 2 to 5 cm from side to side and 1 to 9 ahead. In the air, where no foot tells, what lies between.
    `P`: frames, joints, places (y up), a closed stride."""
    N, pelvis = len(P) - 1, P[:, at["Pelvis"]]
    way = float(np.linalg.norm((pelvis[-1] - pelvis[0]) * [1, 0, 1])) / N * FPS
    sure, move = np.zeros(N), np.zeros((N, 3))
    for s in "LR":
        for b in ("Foot", "Toe0"):
            q = P[:, at[f"{s} {b}"]]
            v, low = (q[1:] - q[:-1]) * FPS, (q[1:, 1] + q[:-1, 1]) / 2
            w = np.exp(-((low - low.min()) / 0.02) ** 2 - (np.linalg.norm(v * [1, 0, 1], axis=1) / (0.45 * way)) ** 2)
            sure, move = sure + w, move + v * w[:, None]
    move /= np.maximum(sure, 1e-9)[:, None]
    k = np.flatnonzero(sure > 0.15)
    for c in (0, 2):
        move[:, c] = np.interp(np.arange(N), np.concatenate([k - N, k, k + N]), np.tile(move[k, c], 3))
    off = -np.cumsum((move - move.mean(0)) * [1, 0, 1], 0) / FPS  # as much one way as the other over a stride
    off = np.roll(off, 1, 0)
    off = (np.roll(off, 1, 0) + 2 * off + np.roll(off, -1, 0)) / 4
    off -= off.mean(0)
    return P + np.concatenate([off, off[:1]])[:, None]


def people(d, clip, closed=True):
    """A Rocketbox recording, the whole person, as the other packs have theirs: y up, each bone's turn from standing straight
    with the arms out, and where the joints are then (`rest_P`: the legs' own lengths over a foot flat on the ground). The back,
    the neck and the shoulders are turned from how that person holds them standing at ease, which is how our figures do.
    `closed`: a stride that goes round (tools/moves.py: a stop does not, and has the way of its root still)."""
    at = {str(b): k for k, b in enumerate(d["bones"])}
    ours = lambda R, b: TURNED @ R @ PEOPLE[b][1].T @ TURNED.T
    P, R = d["P_" + clip].astype(float) @ TURNED.T, d["R_" + clip].astype(float)
    if closed and np.linalg.norm((P[-1, at["Pelvis"]] - P[0, at["Pelvis"]]) * [1, 0, 1]) > 0.4:
        P = on_their_feet(P, at)
    ease = d[f"R_{clip[0]}_idle_neutral_01"].astype(float).mean(0)
    turn = {b: np.stack([ours(r, b) for r in R[:, at[b]]]) for b in PEOPLE}
    chest = turn["Spine2"]
    for b in SPINAL:
        up = ease[at[b]][:, 0]
        turn[b] = turn[b] @ rx(-math.degrees(math.atan2(-up[1], up[2])))
    for s in "LR":
        b = f"{s} Clavicle"
        hung = nearest(ours(ease[at["Spine2"]], "Spine2").T @ ours(ease[at[b]], b))
        on = np.stack([c.T @ t @ hung.T for c, t in zip(chest, turn[b])])
        mean = nearest(on.mean(0))
        turn[b] = np.stack([c @ part(mean, 1 - DRAWN) @ mean.T @ o for c, o in zip(turn["Spine2"], on)])
        for b in (f"{s} Foot", f"{s} Toe0"):
            turn[b] = turn[b] @ rx(1)  # a flat foot is pitched up 1 degree in them
    far = lambda a, b: float(np.linalg.norm(P[:, at[a]] - P[:, at[b]], axis=1).mean())
    rest, ankle = {n: (0.0, 1.0, 0.0) for n, _ in PEOPLE.values()}, 0.106
    for s, g in (("L", 1), ("R", -1)):
        n, x = SIDE[s], g * far("L Thigh", "R Thigh") / 2
        knee = ankle + far(f"{s} Calf", f"{s} Foot")
        rest.update({n + "Foot": (x, ankle, 0), n + "ToeBase": (x, 0.007, 0.137), n + "Leg": (x, knee, 0), n + "UpLeg": (x, knee + far(f"{s} Thigh", f"{s} Calf"), 0)})
    rest["Hips"] = (0, rest["LeftUpLeg"][1] + float((P[:, at["Pelvis"], 1] - (P[:, at["L Thigh"], 1] + P[:, at["R Thigh"], 1]) / 2).mean()), 0)
    names = [n for n, _ in PEOPLE.values()]
    return {"bones": names, "rest_P": np.array([rest[n] for n in names]), "P_" + clip: P[:, [at[b] for b in PEOPLE]], "R_" + clip: np.stack([turn[b] for b in PEOPLE], 1)}


class Mixed(Capture):
    """Between two strides of one person: `w` of the way from `a` to `b`, moment by moment, each foot's landing on the other's."""

    def __init__(self, a, b, w):
        self.__dict__.update(a.__dict__)
        self.N = N = int(round(a.N * (1 - w) + b.N * w))
        self.half = a.half * (1 - w) + b.half * w
        self.T, self.v = N / FPS, (a.v * a.T * (1 - w) + b.v * b.T * w) / (N / FPS)

        def when(c, t):
            return (t / self.half * c.half if t < self.half else c.half + (t - self.half) / (1 - self.half) * (1 - c.half)) * c.N

        self.Q, self.R = np.zeros((N, len(a.i), 3)), np.zeros((N, len(a.i), 3, 3))
        for k in range(N):
            u, v = when(a, k / N), when(b, k / N)
            for n, j in self.i.items():
                self.Q[k, j] = a.put(u, n) * (1 - w) + b.put(v, n) * w
                r = a.between(u, n)
                self.R[k, j] = part(b.between(v, n) @ r.T, w) @ r


class Joined(Capture):
    """The legs and the pelvis of one stride under the back, the arms and the head of another."""

    def __init__(self, low, up):
        self.__dict__.update(low.__dict__)
        self.up, self.yaw = up, dict(Hips=low.yaw["Hips"], Spine2=up.yaw["Spine2"])
        # Where in its own stride `up` is when its legs are as `low`'s are at the start: its arms go with them.
        def swing(c, u):
            a, b = ((c.between(u, n + "UpLeg") @ -Y)[2] for n in ("Left", "Right"))
            return a - b

        way = 1 if low.v[2] * up.v[2] >= 0 else -1
        mine = np.array([swing(low, k) for k in range(low.N)])
        fit = {s: float(np.dot(mine, [way * swing(up, k / low.N * up.N + s) for k in range(low.N)])) for s in np.arange(-0.12, 0.121, 0.02) * up.N}
        self.shift = max(fit, key=fit.get)
        # The pelvis leans over the stride as `up`'s does, so the back stands on it as it did.
        tips = [float(np.mean([math.asin((c.turn(k, "Hips") @ Z)[1]) for k in range(c.N)])) for c in (low, up)]
        self.tip = rx(math.degrees(tips[0] - tips[1]))

    def turn(self, k, b):
        if b == "Hips":
            return self.tip @ self.R[k % self.N, self.i[b]]
        if b.endswith(("Leg", "Foot", "ToeBase")):
            return self.R[k % self.N, self.i[b]]
        return self.up.between((k % self.N) / self.N * self.up.N + self.shift, b)


def upright(D, k):
    """A turn with `k` of its lean: how far it tips over is cut, its turn about its own length kept."""
    if k >= 1:
        return D
    tip = align(Y, D @ Y)
    return part(tip, k) @ tip.T @ D


def captured(rig, cap, k, c, g, rise=0.0):
    """Moment `k` of a recorded stride on this skeleton, made as `c` (CAPTURED) says, the pelvis `rise` m higher. Also
    returns, per leg: how far the pelvis has to rise for the leg to be as stretched as the recorded one, how much it
    stands on that foot (0..1), where the ankle came and how far that is from where it was to go."""
    J, i = rig.J, cap.i
    size = (J["UpperLegL"][1] - J["AnkleL"][1]) / (cap.rest[i["LeftUpLeg"]][1] - cap.rest[i["LeftFoot"]][1])
    still = c.get("still", False)
    w = 1.0 if still else c["speed"] / (float(np.linalg.norm(cap.v)) * size * cap.T / c["period"])  # the stride longer or shorter
    go = Z if still else unit(cap.v)
    high = min(1.0, 0.45 + 0.55 * w)  # a shorter stride lifts the feet and the pelvis less
    lean, deep = c.get("lean", 1.0), c.get("deep", 1.0)

    def fit(q, base, rest):
        """A recorded place at our size: along the way by the stride, up and down by `high`."""
        d = q - rest * [0, 1, 0]
        d = d + go * float(d @ go) * (w - 1)
        return np.array([d[0] * size, base + d[1] * size * high, d[2] * size])

    pelvis = fit(cap.at(k, "Hips"), J["Body"][1], cap.rest[i["Hips"]]) + Y * rise
    if "low" in c:
        # Crouching: the pelvis as low as recorded, less `low` m. (Fitted to the legs' stretch as the other gaits are, a
        # shorter stride raised it and it bobbed 17 cm a step; recorded, 3 cm.) `bob`: its rise and fall that much of the
        # recorded one, about the same middle height.
        y = cap.at(k, "Hips")[1]
        if "bob" in c:
            m = float(cap.Q[:, i["Hips"], 1].mean())
            y = m + (y - m) * c["bob"]
        pelvis[1] = J["Body"][1] + (y - cap.rest[i["Hips"]][1]) * size - c["low"]
    p = Moment(rig, pelvis)
    # `stance`: the pelvis and the chest turned to stand as that says over the stride, the back between them its share.
    lo, hi = (c["stance"][0] - cap.yaw["Hips"], c["stance"][1] - cap.yaw["Spine2"]) if "stance" in c else (0.0, 0.0)
    round_ = dict(Body=lo, Hips=lo, Abdomen=lo + 0.4 * (hi - lo), Torso=lo + 0.75 * (hi - lo), Chest=hi, Neck=0.0, Head=0.0)
    def back(b, src):
        """A bone of the trunk as recorded; with `plumb`, what it hangs to one side over the whole stride taken out."""
        q = lambda j: ry(round_[b]) @ upright(cap.turn(j, src), lean)
        if "plumb" not in c:
            return q(k)
        if (b, c["plumb"]) not in cap.sides:
            up = sum((q(j)[:, 1] for j in range(cap.N)), np.zeros(3))
            cap.sides[(b, c["plumb"])] = math.degrees(math.atan2(up[0], up[1])) * c["plumb"]
        return rz(cap.sides[(b, c["plumb"])]) @ q(k)

    p.D["Body"] = back("Body", "Hips")
    for b in ("Hips", "Abdomen", "Torso", "Chest", "Neck", "Head"):
        p.set(b, back(b, SPINE[b]) @ rig.straight(b))
    chest, legs = p.D["Chest"], {}
    for s in "LR":
        side = SIDE[s]
        ank = J["Ankle" + s]
        turn = part(cap.turn(k, side + "Foot"), min(1.0, 0.5 + 0.5 * w))
        toes = part(cap.turn(k, side + "ToeBase"), min(1.0, 0.5 + 0.5 * w))
        ankle = fit(cap.at(k, side + "Foot"), ank[1], cap.rest[i[side + "Foot"]])
        # The sole on the ground, never in it: the heel, the ball and the tip of the toes as the foot is turned.
        A = rig.ahead[s]
        ball = turn @ A @ (J["Toe" + s] - ank)
        heel = turn @ A @ np.array([0, -ank[1], -0.055])
        under = turn @ A @ ((J["Toe" + s] - ank) * [1, 0, 1] + [0, -ank[1], 0])
        tip = ball + toes @ A @ np.array([0, -J["Toe" + s][1], 0.07])
        sole = min(heel[1], under[1], tip[1])
        # Planted or swinging, by how fast the recorded foot goes over the ground. A planted sole is set on the ground. A
        # swinging one keeps its height, and at least 5 cm at the ankle: pulled down when it swung low it counted as
        # planted in the game (LOCK in swat.ts goes by the ankle's height), which held it mid-swing and left both feet
        # trailing half a metre behind a figure stepping sideways.
        over = float(np.linalg.norm(((cap.at(k + 1, side + "Foot") - cap.at(k - 1, side + "Foot")) * FPS / 2 + cap.v) * [1, 0, 1]))
        planted = 1.0 if still else 1 - ease(over / max(1e-6, 0.4 * float(np.linalg.norm(cap.v))))
        # The ball of the foot the same, by the recorded toes' own speed: pushing off it stays down while the heel comes
        # up, and swinging it clears the ground by 5 cm too (toes hanging in a low swing counted as down in the game, which
        # held the ball of the trailing foot: stepping to the left the right foot was left 64 cm behind).
        over = float(np.linalg.norm(((cap.at(k + 1, side + "ToeBase") - cap.at(k - 1, side + "ToeBase")) * FPS / 2 + cap.v) * [1, 0, 1]))
        on = max(planted, 1.0 if still else 1 - ease(over / max(1e-6, 0.4 * float(np.linalg.norm(cap.v)))))
        lowest = ankle[1] + sole
        stands = 1 - ease(max(0.0, lowest) / 0.05)
        ankle[1] += -lowest if lowest < 0 else -lowest * on * (1 - ease(lowest / 0.03))
        ankle[1] = max(ankle[1], ank[1] + 0.05 * (1 - planted) * (1 - on), J["Toe" + s][1] + 0.05 * (1 - on) - ball[1])
        # As stretched as the recorded leg (a standing knee's bend cut to `deep` of it): how far up the hip has to be.
        hip = p.place("UpperLeg" + s)
        far = float(np.linalg.norm(cap.at(k, side + "UpLeg") - cap.at(k, side + "Foot"))) / cap.leg[s]
        far = min(0.995, 1 - (1 - far) * deep) * (rig.len["LowerLeg" + s] + rig.len["Ankle" + s])
        flat = float(np.linalg.norm((ankle - hip) * [1, 0, 1]))
        need = ankle[1] + math.sqrt(max(0.0, far * far - flat * flat)) - hip[1]
        got = p.leg(s, ankle, upright(cap.turn(k, side + "UpLeg"), 1.0) @ Z)
        p.foot(s, got, turn, toes)
        legs[s] = (need, stands, got.copy(), float(np.linalg.norm(got - ankle)), 0.0 if planted > 0.9 else 1.0)
        if c.get("arms", True):
            for b, src in ARM.items():
                p.set(b + s, cap.turn(k, side + src) @ (hang(s, c["src"][0]) if b == "Shoulder" else np.eye(3)))
            if "tuck" in c:
                # The arm nearer the body: what the upper arm points out to the side beyond `tuck[0]` degrees (how far
                # it hangs out standing) is cut to `tuck[1]` of it, the whole arm turned with it. The recordings are of
                # a broad figure: walking, our arms hung 17 to 20 degrees out (9 standing); sprinting, the elbow came
                # 18 cm outside the shoulder and over it on the back swing.
                g = 1 if s == "L" else -1
                d = unit(chest.T @ (p.place("LowerArm" + s) - p.place("UpperArm" + s)))
                keep = math.sin(math.radians(c["tuck"][0]))
                if g * d[0] > keep:
                    turn = chest @ align(d, [g * (keep + (g * d[0] - keep) * c["tuck"][1]), d[1], d[2]]) @ chest.T
                    for b in ("UpperArm", "LowerArm", "Wrist"):
                        p.D[b + s] = turn @ p.D[b + s]
                    p.place("LowerArm" + s), p.place("Wrist" + s)
    if not c.get("arms", True):
        runs, rev = g["duty"] < 0.5, -1 if g.get("way", 0) == 180 else 1
        swing, out, bend, more = g["arms"]
        for s, sg in (("L", 1), ("R", -1)):
            p.set("Shoulder" + s, chest)
            a = 0.0 if still else -sg * math.cos(math.tau * (k / cap.N - 0.02)) * rev
            if "hands" in c:
                p.arm(s, c["hands"][0] + 5 * a, c["hands"][1], c["hands"][2] + 4 * a, chest, turn_in=22, hand=6)
            else:
                p.arm(s, swing * a + (-6 if runs else 4), out, bend + more * a, chest, turn_in=18 if runs else 8, hand=6)
    return p, legs


# In the air: one moment going up and one coming down. Each is a clip of the upper body only (PART), so the legs stay
# the game's own (drawn up under the hips, a running jump's knee leading), and the game weighs it heavily over the stride
# and the standing clips (swat.ts ALOFT). The back is a recorded jump's, `lean` of it. The arms are written (`arms`:
# swung ahead, held out, the elbow bent, in degrees): the recording is a high tuck jump that throws the arms up level
# with the shoulders, which on the game's half-metre hop read as a figure with its arms stuck out.
AIR = dict(
    Air_Up=dict(src=("male", "jump"), frame=26, lean=0.7, arms=(24, 14, 62)),  # the arms lifted with the jump
    Air_Down=dict(src=("male", "jump"), frame=35, lean=0.7, arms=(6, 26, 38)),  # out a little, for the landing
)
LEGS = ("Root", "Body", "Hips", "UpperLeg", "LowerLeg", "Ankle", "Foot", "Toe")
PART = {}  # a clip that moves only part of the figure: the bones it has


def airborne(rig):
    """The moments in the air, or none where the pack is not on this machine."""
    out = {}
    for n, c in AIR.items():
        pack, clip = c["src"]
        path = os.path.join(MOCAP, pack + ".npz")
        if not os.path.exists(path):
            continue
        cap, k = Capture(np.load(path), clip, True), c["frame"]
        p = standing(rig, 0.0, 7.0, False)
        for b in ("Abdomen", "Torso", "Chest", "Neck", "Head"):
            p.set(b, upright(cap.turn(k, SPINE[b]), c["lean"]) @ rig.straight(b))
        for s in "LR":
            p.set("Shoulder" + s, p.D["Chest"])
            p.arm(s, *c["arms"], p.D["Chest"], turn_in=14, hand=6)
        out[n] = (1.0, [p, p])
        PART[n] = [b for b in rig.names if not b.startswith(LEGS)]
    return out


def recorded(rig):
    """The gaits made from the recordings, or none where a pack is not on this machine."""
    out, packs = {}, {}
    for n, c in CAPTURED.items():
        pack, clip = c["src"]
        path = ROCKETBOX if pack == "people" else os.path.join(MOCAP, pack + ".npz")
        if not os.path.exists(path):
            continue
        packs.setdefault(pack, np.load(path))
        g = GAITS.get(n, GAITS["Walk"])
        if pack == "people":
            clip = clip[rig.body]
            one = clip if isinstance(clip, tuple) else (clip,)
            two = [Capture(people(packs[pack], x), x, c.get("still", False), floor=c.get("floor", False)) for x in one[:2]]
            cap = up = Mixed(*two, one[2]) if len(two) > 1 else two[0]
        else:
            cap = up = Capture(packs[pack], clip, c.get("still", False), c.get("cut"), c.get("floor", False) and "legs" not in c)
        if "legs" in c:
            if not os.path.exists(ROCKETBOX):
                print(f"  {n:10s} not made: {ROCKETBOX} is not on this machine (tools/recorded.py)")
                continue
            packs.setdefault(ROCKETBOX, np.load(ROCKETBOX))
            cap = Capture(people(packs[ROCKETBOX], c["legs"]), c["legs"], floor=c.get("floor", False), back=c.get("back", False))
        elif c.get("even"):
            cap = Capture(packs[pack], clip, cut=c.get("cut"), floor=c.get("floor", False))
        if c.get("even"):
            cap.even()
        if cap is not up:
            cap = Joined(cap, up)
        T = c.get("period") or cap.T
        ks = [int(round(i * cap.N / c["keys"])) % cap.N for i in range(c["keys"])] if c.get("keys") else list(range(cap.N))
        # The pelvis as high as the leg it stands on needs, eased round the stride; in the air as recorded.
        first = [captured(rig, cap, k, c, g)[1] for k in ks]
        rise = np.array([sum(l[0] * l[1] for l in f.values()) / max(1.0, sum(l[1] for l in f.values())) for f in first])
        for _ in range(2):
            rise = (np.roll(rise, 1) + 2 * rise + np.roll(rise, -1)) / 4
        made = [captured(rig, cap, k, c, g, rise[i]) for i, k in enumerate(ks)]
        if "bob" in c and "low" not in c:  # (crouching: captured() takes it from the recording)
            # The pelvis up and down by `bob` of what it came to: a stride played quicker than it was recorded leaves the
            # ground for a shorter time, and rises less (by the square of the time).
            y = np.array([m[0].P["Body"][1] for m in made])
            made = [captured(rig, cap, k, c, g, rise[i] + (c["bob"] - 1) * (y[i] - y.mean())) for i, k in enumerate(ks)]
        ps = [m[0] for m in made]
        if "eyes" in c:
            # Crouched people were recorded watching their feet, the face 10 to 22 degrees down. The head comes up until it
            # is `eyes` on average: they look where they go, and the page adds where the view looks.
            down = float(np.mean([math.degrees(math.asin(-(p.D["Head"] @ Z)[1])) for p in ps]))
            for p in ps:
                p.set("Head", rx(min(0.0, c["eyes"] - down)) @ p.D["Head"])
        out[n] = (T, ps + [ps[0]])
        # How well the feet stand: the planted foot's slide over the ground (m/s), how far a foot was out of reach.
        dt, slide = T / len(ks), []
        for s in "LR":
            at = [m[1][s] for m in made]
            for a, b in zip(at, at[1:] + at[:1]):
                if a[4] < 0.004 and b[4] < 0.004:
                    slide.append(float(np.linalg.norm(((b[2] - a[2]) / dt + unit(cap.v) * c.get("speed", 0)) * [1, 0, 1])))
        print(f"  {n:10s} from {pack}/{clip}: {cap.N} frames, recorded at {np.linalg.norm(cap.v):.2f} m/s over {cap.T:.2f} s{f", its floor {cap.floor * 100:.1f} cm up" if c.get("floor") else ""}; pelvis {min(p.P['Body'][1] for p in ps):.2f} to {max(p.P['Body'][1] for p in ps):.2f} m; planted foot slides {np.mean(slide) if slide else 0:.2f} m/s; out of reach {max(l[3] for m in made for l in m[1].values()) * 100:.1f} cm")
    return out


def movements(rig, old):
    clips = {}
    for n, g in GAITS.items():
        k = max(16, int(round(g["period"] * FPS)) // 2 * 2)
        clips[n] = (g["period"], [gait(rig, g, i / k) for i in range(k)] + [gait(rig, g, 0.0)])
    for n, armed, T in (("Idle_Neutral", False, 7.0), ("Idle_Gun_Pointing", True, 4.0)):
        k = int(T * 8)
        clips[n] = (T, [standing(rig, T * i / k, T, armed) for i in range(k + 1)])
    clips.update(recorded(rig))
    clips.update(airborne(rig))
    # The hands at rest in every gait and standing (a gun in them is the game's own grip): not held flat and spread.
    seen = set()
    for n, (T, ps) in clips.items():
        fingers = globals()[CAPTURED.get(n, {}).get("fingers", "LOOSE")]
        for p in ps:
            if id(p) not in seen:
                seen.add(id(p))
                for s in "LR":
                    close_hand(rig, p, s, fingers)
    base = old.clip("Idle_Neutral")[0]["Body"][0]
    for n in ("Death", "HitRecieve"):
        ps = [old_moment(rig, q, base) for q in old.clip(n)]
        clips[n] = ((len(ps) - 1) / FPS, [on_ground(rig, p) for p in ps] if n == "Death" else ps)
    for n, curls in (("Grip", FIST), ("Hold", CUP)):
        p = standing(rig, 0.0, 7.0, False)
        for s in "LR":
            close_hand(rig, p, s, curls)
        clips[n] = (1.0, [p] * 2)
    return clips


# ---- The model file.
class Writer:
    def __init__(self):
        ext = ["KHR_mesh_quantization"]
        self.j = {"asset": {"version": "2.0", "generator": "tools/player_rig.py"}, "extensionsUsed": ext, "extensionsRequired": ext, "accessors": [], "bufferViews": [], "buffers": []}
        self.b = bytearray()

    def add(self, a, kind, normalized=False, target=None, bounds=False):
        a = np.ascontiguousarray(a)
        self.b += b"\0" * (-len(self.b) % 4)
        view = {"buffer": 0, "byteOffset": len(self.b), "byteLength": a.nbytes}
        if target:
            view["target"] = target
        if target == 34962:
            view["byteStride"] = a.nbytes // len(a)
        self.b += a.tobytes()
        self.j["bufferViews"].append(view)
        acc = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": next(k for k, v in COMP.items() if v == a.dtype), "count": len(a), "type": kind}
        if normalized:
            acc["normalized"] = True
        if bounds:
            acc["min"], acc["max"] = a.min(0).astype(float).tolist(), a.max(0).astype(float).tolist()
        self.j["accessors"].append(acc)
        return len(self.j["accessors"]) - 1

    def save(self, path):
        self.b += b"\0" * (-len(self.b) % 4)
        self.j["buffers"] = [{"byteLength": len(self.b)}]
        s = json.dumps(self.j, separators=(",", ":")).encode()
        s += b" " * (-len(s) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(s) + len(self.b)) + struct.pack("<II", len(s), 0x4E4F534A) + s + struct.pack("<II", len(self.b), 0x004E4942) + self.b)
        return 28 + len(s) + len(self.b)


def mesh(w, d, k, order):
    """One of the two meshes: its points, the place in the baked pictures (uv 0) and in the palette (uv 1)."""
    P, N, U, S = (d[f"{k}_{c}"] for c in "PNUS")
    P, N = (np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1) for v in (P, N))
    N = np.round(N / np.linalg.norm(N, axis=1, keepdims=True) * 127).astype(np.int8)
    wt = np.round(d[k + "_W"] / d[k + "_W"].sum(1, keepdims=True) * 255).astype(int)
    wt[np.arange(len(wt)), wt.argmax(1)] += 255 - wt.sum(1)
    uv = np.stack([U[:, 0], 1 - U[:, 1]], 1)
    slot = np.stack([(S + 0.5) / SLOTS, np.full(len(S), 0.5)], 1)
    at = {"POSITION": w.add(P.astype(np.float32), "VEC3", target=34962, bounds=True),
          "NORMAL": w.add(np.concatenate([N, np.zeros((len(N), 1), np.int8)], 1), "VEC3", True, 34962),
          "TEXCOORD_0": w.add(np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), "VEC2", True, 34962),
          "TEXCOORD_1": w.add(np.round(slot * 65535).astype(np.uint16), "VEC2", True, 34962),
          "JOINTS_0": w.add(order[d[k + "_J"]].astype(np.uint8), "VEC4", target=34962),
          "WEIGHTS_0": w.add(wt.astype(np.uint8), "VEC4", True, 34962)}
    front = dict(zip(("points", "corners"), (int(x) for x in d[k + "_F"])))  # all but what hangs on the back comes first
    return {"name": "Figure_" + k, "extras": front, "primitives": [{"attributes": at, "indices": w.add(d[k + "_I"].astype(np.uint16), "SCALAR", target=34963)}]}


# How far each joint of a hand at rest is closed (degrees), from the palm out.
CURL = dict(Index=(16, 24, 16), Middle=(21, 28, 18), Ring=(25, 31, 20), Pinky=(28, 32, 20), Thumb=(4, 10, 14))


def at_rest(rig):
    """What a bone does that no movement moves: the arms out, the hands half closed."""
    p = Moment(rig, rig.J["Body"])
    for b in rig.order[1:]:
        D = np.eye(3) if b == "Body" or b.startswith("Foot") else p.D[rig.parent[b]]
        if b[:-2] in CURL:
            D = D @ rot(unit(np.cross(rig.way(b), -Y)), CURL[b[:-2]][int(b[-2]) - 1])
        if b.startswith("Foot"):
            p.P[b] = p.P["Ankle" + b[-1]]
        p.set(b, D)
    return p


def write(rig, d, clips, path):
    w = Writer()
    j = w.j
    skin = [b for b in rig.names if not b.startswith("Ankle")]
    at = {b: i for i, b in enumerate(rig.names)}
    rest = at_rest(rig)
    nodes = []
    for b, (q, _) in rest.locals().items():
        p = rig.parent[b]
        t = rest.W(p).T @ (rest.P[b] - rest.P[p]) if p else np.zeros(3)
        n = {"name": f"LowerLeg{b[-1]}_end" if b.startswith("Ankle") else b, "translation": [round(float(x), 6) for x in t], "rotation": [round(float(x), 6) for x in q]}
        kids = [at[c] for c in rig.names if rig.parent[c] == b]
        if kids:
            n["children"] = kids
        nodes.append(n)
    ibm = []
    for b in skin:
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = rig.bind[b].T, -rig.bind[b].T @ rig.J[b]
        ibm.append(m.T.ravel())
    j["skins"] = [{"joints": [at[b] for b in skin], "skeleton": 0, "inverseBindMatrices": w.add(np.array(ibm, np.float32), "MAT4")}]
    order = np.array([skin.index("LowerLeg" + b[-1] if b.startswith("Ankle") else b) for b in rig.names])
    j["meshes"] = [mesh(w, d, k, order) for k in ("near", "far")]
    top = len(nodes)
    nodes += [{"name": m["name"], "mesh": i, "skin": 0} for i, m in enumerate(j["meshes"])] + [{"name": "Player", "children": [0, top, top + 1]}]
    j.update(nodes=nodes, scenes=[{"nodes": [top + 2]}], scene=0)
    animations(w, at, clips)
    return w.save(path)


def write_hero(d, rig, path):
    """The finest mesh in a file of its own (fetched on Medium and up): its shape alone, for the skeleton of the other file."""
    w = Writer()
    skin = [b for b in rig.names if not b.startswith("Ankle")]
    order = np.array([skin.index("LowerLeg" + b[-1] if b.startswith("Ankle") else b) for b in rig.names])
    w.j["meshes"] = [mesh(w, d, "hero", order)]
    w.j.update(nodes=[{"name": "Figure_hero", "mesh": 0}], scenes=[{"nodes": [0]}], scene=0)
    return w.save(path)


def animations(w, at, clips):
    """The movements, into the writer `w` (`at`: each bone's node)."""
    j = w.j
    j["animations"] = []
    for name, (length, ps) in clips.items():
        times = np.linspace(0, length, len(ps)).astype(np.float32)[:, None]
        keys = w.add(times, "SCALAR", bounds=True)
        ends = w.add(times[[0, -1]], "SCALAR", bounds=True) if len(ps) > 2 else keys
        L = [p.locals() for p in ps]
        a = {"name": name, "samplers": [], "channels": []}

        def track(b, path, inp, out):
            a["samplers"].append({"input": inp, "output": out})
            a["channels"].append({"sampler": len(a["samplers"]) - 1, "target": {"node": at[b], "path": path}})

        for b in L[0]:
            if b == "Root" or b.startswith("Ankle") or (name in PART and b not in PART[name]):
                continue
            q = np.array([x[b][0] for x in L])
            for i in range(1, len(q)):
                if q[i] @ q[i - 1] < 0:
                    q[i] = -q[i]
            held = len(q) > 2 and np.abs(q - q[0]).max() < 1e-4
            track(b, "rotation", ends if held else keys, w.add(np.round((q[[0, -1]] if held else q) * 32767).astype(np.int16), "VEC4", True))
            if L[0][b][1] is not None:
                track(b, "translation", keys, w.add(np.array([x[b][1] for x in L], np.float32), "VEC3"))
        j["animations"].append(a)


def rewrite(m, rig, clips, path):
    """A model file this script wrote (`m`), its meshes, skin and nodes as they are, with new movements."""
    w = Writer()
    j = w.j
    keep = {}

    def copy(i):
        if i not in keep:
            a, v = m.j["accessors"][i], m.j["bufferViews"][m.j["accessors"][i]["bufferView"]]
            data = m.read(i).astype(COMP[a["componentType"]])
            if v.get("target") == 34962 and data[0].nbytes % 4:  # a point's bytes go by fours (its normal's three and one of nothing)
                data = np.concatenate([data, np.zeros((len(data), 4 - data[0].nbytes % 4), data.dtype)], 1)
            keep[i] = w.add(data, a["type"], a.get("normalized", False), v.get("target"), "min" in a)
        return keep[i]

    j["meshes"] = json.loads(json.dumps(m.j["meshes"]))
    for me in j["meshes"]:
        for p in me["primitives"]:
            p["attributes"] = {k: copy(i) for k, i in p["attributes"].items()}
            p["indices"] = copy(p["indices"])
    j["skins"] = [dict(s, inverseBindMatrices=copy(s["inverseBindMatrices"])) for s in m.j["skins"]]
    j.update(nodes=m.j["nodes"], scenes=m.j["scenes"], scene=m.j["scene"])
    animations(w, {b: i for i, b in enumerate(rig.names)}, clips)
    return w.save(path)


def load(work, body="man"):
    d = dict(np.load(os.path.join(work, "figure.npz")))
    old = Glb(OLD)
    rig = Rig(d, old)
    rig.body = body
    return d, rig, movements(rig, old)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=os.path.join(HERE, ".bin", "player"))
    ap.add_argument("--out", default=os.path.join(HERE, "..", "web", "public", "models", "player.glb"))
    ap.add_argument("--from", dest="model", help="a model file this script wrote: keep its figure, make the movements again")
    a = ap.parse_args()
    body = "woman" if "woman" in os.path.basename(a.out) else "man"
    if a.model:
        m, old = Glb(a.model), Glb(OLD)
        rig = Rig.from_model(m, old)
        rig.body = body
        n = rewrite(m, rig, movements(rig, old), a.out)
        print(f"{n / 1024:.0f} KB, {len(rig.names)} bones, movements made again on the figure of {a.model}")
        return
    d, rig, clips = load(a.work, body)
    n = write(rig, d, clips, a.out)
    if "hero_P" in d:
        h = write_hero(d, rig, a.out.replace(".glb", "_hero.glb"))
        print(f"the finest mesh: {h / 1024:.0f} KB, {len(d['hero_I']) // 3} triangles")
    print(f"{n / 1024:.0f} KB, {len(rig.names)} bones, {len(clips)} movements; near {len(d['near_I']) // 3} triangles, far {len(d['far_I']) // 3}")


if __name__ == "__main__":
    main()
