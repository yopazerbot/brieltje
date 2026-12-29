"""People turning round at a run, setting off into one and coming to a stand from one: web/public/models/moves.bin, which
web/src/net/moves.ts reads and lays over the players' strides.

The strides in player.glb (tools/player_rig.py) go round and round at one pace. What people do between them was worked out
in the game: a lean, a foot out ahead. Beside a film of a person it looked it: a person goes low, sets the feet wide and
throws the arms out. So those moments come from people as well:

  turning round, setting off    the motion lab of ACCAD, The Ohio State University (CC BY 3.0)
  coming to a stand             Microsoft Rocketbox (MIT), fetched by tools/recorded.py

Both are credited in docs/CREDITS.md and in the game (web/public/legal/credits.html). The recordings themselves stay out
of the repository, in tools/.bin (git-ignored):

  python tools/moves.py fetch     ACCAD's two files (10.5 MB, no login) into tools/.bin/accad, checked by their SHA-256
  python tools/recorded.py fetch  Rocketbox's; then: blender -b -P tools/recorded.py -- dump
  python tools/moves.py           writes web/public/models/moves.bin; needs numpy and the two figures' files only

Each is laid on our own skeletons, the man's and the woman's, at their size, the feet set on the ground; and once more
mirrored, so that the game can take the foot that comes down next. Per frame the file holds how the bones are turned and
where the hips and the feet are, seen from the middle of the body and the way it faces, and apart from that how far the body
has come and how far round it is: the game plays it by those, so it goes as fast as the player goes.
"""
import hashlib
import json
import math
import os
import struct
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402

import player_rig as pr  # noqa: E402
from player_rig import X, Y, Z, align, part, ry  # noqa: E402

MODELS = os.path.join(HERE, "..", "web", "public", "models")
OUT = os.path.join(MODELS, "moves.bin")
RAW = os.path.join(HERE, ".bin", "accad")
SOURCE = "https://accad.osu.edu/sites/accad.osu.edu/files/"
FILES = {"Male1_bvh.zip": "1cd26aeac2ee7f20e3c0fe5082e633201bb136a714ae8f684a4f34c4421f4627",
         "Male2_bvh.zip": "f30dc56f8557d4b9f1bd6b8b0c4218c076471de0a9c1a20f3bc4a8b776cc14b1"}
FPS = 30
# The moves. `clip`: the recording; `who`: whose skeleton it is laid on; `of`: its first and last frame. `still`: the frame
# it turns on (turning round, where they go slowest; coming to a stand, where both feet are down). `foot`: the foot that
# stands and pushes, or brakes (1 the right, -1 the left). `out`: from here on the strides take over again. `pace`: what
# it is for (m/s: the game takes the nearest). `ends`: between these frames they go straight on (else the last eight).
BODIES = ("man", "woman")  # laid on both: the woman recorded there turns round with her hands on the ground, and never sets off into a run
MOVES = [
    dict(name="round1", kind="round", clip="Male1_C17_RunTurnAround", who=BODIES, of=(30, 84), still=51, foot=-1, out=69, pace=3.5),
    dict(name="round2", kind="round", clip="Male2_C16_RunTurnAround", who=BODIES, of=(30, 88), still=53, foot=-1, out=75, pace=2.45),
    dict(name="start1", kind="start", clip="Male1_C01_StandToRun", who=BODIES, of=(32, 84), foot=1, out=70, pace=3.5),
    dict(name="start2", kind="start", clip="Male2_C1_StandToRun", who=BODIES, of=(52, 101), foot=-1, out=89, pace=2.45),
    dict(name="stop", kind="stop", clip="m_run_stop", who=("man",), of=(8, 38), still=26, foot=1, out=30, pace=2.45, ends=(8, 18)),
    dict(name="stop", kind="stop", clip="f_run_stop", who=("woman",), of=(22, 50), still=44, foot=-1, out=46, pace=2.45, ends=(22, 32)),
]
# The bones of the file, in this order, and those that have a place of their own.
BONES = ["Body", "Hips", "Abdomen", "Torso", "Chest", "Neck", "Head", "ShoulderL", "ShoulderR", "UpperArmL", "UpperArmR", "LowerArmL", "LowerArmR",
         "WristL", "WristR", "UpperLegL", "UpperLegR", "LowerLegL", "LowerLegR", "FootL", "FootR", "ToeL", "ToeR"]
PLACED = ["Body", "FootL", "FootR"]
# As the recordings call them (ACCAD's own names).
SIDES = (("Left", 1), ("Right", -1))
JOINTS = ["Hips", "Spine", "Spine1", "Neck", "Head"] + [s + b for s, _ in SIDES for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase")]


def fetch():
    import urllib.request
    os.makedirs(RAW, exist_ok=True)
    for name, sha in FILES.items():
        f = os.path.join(RAW, name)
        if not os.path.exists(f):
            urllib.request.urlretrieve(SOURCE + name, f + ".part")
            os.replace(f + ".part", f)
        print(f"{name}: {os.path.getsize(f):,} bytes, {'as it was' if fingerprint(f) == sha else 'NOT the file this was made with'}")


def fingerprint(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


# ---- The recordings.
def turns(axis, deg):
    a = np.radians(deg)
    c, s, o, z = np.cos(a), np.sin(a), np.ones_like(a), np.zeros_like(a)
    rows = {"X": ((o, z, z), (z, c, -s), (z, s, c)), "Y": ((c, z, s), (z, o, z), (-s, z, c)), "Z": ((c, -s, z), (s, c, z), (z, z, o))}[axis]
    return np.stack([np.stack(r, -1) for r in rows], -2)


def bvh(name):
    """A BVH file out of its zip (read in memory: nothing of it is unpacked, or run): each joint's places (m) and turns, and
    where the bones without a next one end."""
    path = os.path.join(RAW, name.split("_")[0] + "_bvh.zip")
    if fingerprint(path) != FILES[os.path.basename(path)]:
        raise SystemExit(f"{path} is not the file this was made with")
    with zipfile.ZipFile(path) as z:
        if z.getinfo(name + ".bvh").file_size > 5_000_000:
            raise SystemExit(f"{name}: too large")
        head, motion = z.read(name + ".bvh").decode("latin-1").split("MOTION", 1)
    names, parent, offs, chans, ends, stack = [], [], [], [], {}, []
    for w in (line.split() for line in head.splitlines()):
        if not w:
            continue
        if w[0] in ("ROOT", "JOINT"):
            names.append(w[1])
            parent.append(stack[-1][0] if stack else -1)
            offs.append(None)
            chans.append([])
            here = (len(names) - 1, False)
        elif w[0] == "End":
            here = (stack[-1][0], True)
        elif w[0] == "{":
            stack.append(here)
        elif w[0] == "}":
            stack.pop()
        elif w[0] == "OFFSET":
            j, end = stack[-1]
            if end:
                ends[names[j]] = np.array(w[1:4], float)
            else:
                offs[j] = np.array(w[1:4], float)
        elif w[0] == "CHANNELS":
            chans[stack[-1][0]] = w[2:2 + int(w[1])]
    lines = [line for line in motion.splitlines() if line.strip()]
    n = int(lines[0].split()[1])
    data = np.array([line.split() for line in lines[2:2 + n]], float)
    P, R, k = np.zeros((n, len(names), 3)), np.zeros((n, len(names), 3, 3)), 0
    for j, c in enumerate(chans):
        at, m = np.tile(offs[j], (n, 1)), np.tile(np.eye(3), (n, 1, 1))
        for i, ch in enumerate(c):
            if ch.endswith("position"):
                at[:, "XYZ".index(ch[0])] = data[:, k + i]
            else:
                m = m @ turns(ch[0], data[:, k + i])
        k += len(c)
        p = parent[j]
        P[:, j], R[:, j] = (at, m) if p < 0 else (P[:, p] + np.einsum("nij,nj->ni", R[:, p], at), R[:, p] @ m)
    tips = {b: (P[:, names.index(b)] + np.einsum("nij,j->ni", R[:, names.index(b)], o)) / 100 for b, o in ends.items()}
    return {b: j for j, b in enumerate(names)}, P / 100, R, tips


class Recording:
    """`P[joint]`: its places (m, y up), `D[joint]`: how far it is turned from someone who stands straight with the arms out
    facing +z (as player_rig.py has it), FPS a second. `leg`: that person's leg, hip joint to ankle, standing."""

    def __init__(self, P, D, leg):
        self.P, self.D, self.leg, self.n = P, D, leg, len(P["Hips"])

    def turned(self, deg):
        r = ry(deg)
        return Recording({b: v @ r.T for b, v in self.P.items()}, {b: r @ v for b, v in self.D.items()}, self.leg)

    def mirrored(self):
        m = np.diag([-1.0, 1, 1])
        other = {b: b.replace("Left", "#").replace("Right", "Left").replace("#", "Right") for b in self.P}
        return Recording({b: self.P[o] @ m for b, o in other.items()}, {b: m @ self.D[o] @ m for b, o in other.items()}, self.leg)

    def cut(self, a, b):
        return Recording({k: v[a:b] for k, v in self.P.items()}, {k: v[a:b] for k, v in self.D.items()}, self.leg)

    def hips(self):
        return (self.P["LeftUpLeg"] + self.P["RightUpLeg"]) / 2


def way(v):
    """Which way a direction goes, about the upright (degrees from +z)."""
    return math.degrees(math.atan2(v[0], v[2]))


_stands = {}


def stands(who):
    """How a person of ACCAD's stands, from the clip in which they do: what turns each of their bones' own axes into a turn from
    standing straight with the arms out; and their leg."""
    if who in _stands:
        return _stands[who]
    at, P, R, tips = bvh(f"{who}_A1_Stand")
    mid = slice(len(P) // 4, 3 * len(P) // 4)
    p, tip = P[mid].mean(0), {b: v[mid].mean(0) for b, v in tips.items()}
    to = lambda a, b: face.T @ (p[at[b]] - p[at[a]])
    face = ry(way(np.cross(p[at["LeftUpLeg"]] - p[at["RightUpLeg"]], Y)))  # the way they face
    D = {b: face for b in ("Hips", "Spine", "Spine1", "Neck", "Head", "LeftShoulder", "RightShoulder")}
    for s, g in SIDES:
        D[s + "Arm"], D[s + "ForeArm"] = (face @ align(g * X, to(s + a, s + b)) for a, b in (("Arm", "ForeArm"), ("ForeArm", "Hand")))
        D[s + "Hand"] = face @ align(g * X, face.T @ (tip[s + "Hand"] - p[at[s + "Hand"]]))
        out = way(to(s + "Foot", s + "ToeBase"))
        for a, b, k in (("UpLeg", "Leg", 0.6), ("Leg", "Foot", 0.8)):  # turned out as the foot is, most of it from the hip
            D[s + a] = face @ align(-Y, to(s + a, s + b)) @ ry(out * k)
        D[s + "Foot"] = D[s + "ToeBase"] = face @ ry(out)
    leg = np.mean([np.linalg.norm(to(s + "UpLeg", s + "Leg")) + np.linalg.norm(to(s + "Leg", s + "Foot")) for s, _ in SIDES])
    _stands[who] = {b: pr.nearest(R[mid, at[b]].mean(0)).T @ D[b] for b in D}, float(leg)
    return _stands[who]


def accad(clip):
    fix, leg = stands(clip.split("_")[0])
    at, P, R, _ = bvh(clip)
    return Recording({b: P[:, at[b]] for b in JOINTS}, {b: R[:, at[b]] @ fix[b] for b in JOINTS}, leg)


def rocketbox(clip):
    d = pr.people(np.load(pr.ROCKETBOX), clip, closed=False)
    at, rest = {b: k for k, b in enumerate(d["bones"])}, d["rest_P"]
    theirs = {b: at[{"Spine": "Spine1", "Spine1": "Spine2"}.get(b, b)] for b in JOINTS}  # (their back has one bone more)
    P, D = d["P_" + clip], d["R_" + clip]
    return Recording({b: P[:, k] for b, k in theirs.items()}, {b: D[:, k] for b, k in theirs.items()}, float(rest[at["LeftUpLeg"], 1] - rest[at["LeftFoot"], 1]))


# ---- On our skeletons.
_figures = {}


def figure(who):
    if who not in _figures:
        rig = pr.Rig.from_model(pr.Glb(os.path.join(MODELS, "player_woman.glb" if who == "woman" else "player.glb")), pr.Glb(pr.OLD))
        rig.body = who
        _figures[who] = rig
    return _figures[who]


def soft(x, n):
    """Smoothed over `n` frames either side."""
    k = np.hanning(2 * n + 3)[1:-1]
    k /= k.sum()
    q = np.pad(x, [(n, n)] + [(0, 0)] * (x.ndim - 1), mode="edge")
    return np.stack([np.convolve(q[:, j], k, "valid") for j in range(x.shape[1])], 1) if x.ndim > 1 else np.convolve(q, k, "valid")


def grounded(rec):
    """Per foot: in which frames it is on the ground (its heel or its ball still and low), and how high its ankle is then."""
    out = {}
    for s, _ in SIDES:
        on = np.zeros(rec.n, bool)
        for b, high in (("ToeBase", 0.035), ("Foot", 0.045)):
            p = soft(rec.P[s + b], 1)
            low = np.percentile(p[:, 1], 5)
            on |= (np.linalg.norm(np.gradient(p, axis=0), axis=1) * FPS < 0.45) & (p[:, 1] < low + high)
        out[s] = on, low
    return out


def laid(rec, rig, down):
    """The recording on our skeleton, a moment per frame: at our size, no foot in the ground and a standing one on it, the hips as
    high as leaves the standing leg as bent as theirs. Also: how far a foot is out of the leg's reach at the most (m)."""
    J, n = rig.J, rec.n
    size = (J["UpperLegL"][1] - J["AnkleL"][1]) / rec.leg
    hips, low = rec.hips(), min(h for _, h in down.values())
    mid = np.stack([hips[:, 0] * size, (hips[:, 1] - low) * size + J["AnkleL"][1], hips[:, 2] * size], 1)
    off = J["Body"] - (J["UpperLegL"] + J["UpperLegR"]) / 2  # the pelvis' joint, from between the hip joints
    need, bears = np.zeros((2, n)), np.zeros((2, n))
    short = 0.0

    def moment(k, rise):
        nonlocal short
        D = {b: v[k] for b, v in rec.D.items()}
        h, sp, ch = D["Hips"], D["Spine"], D["Spine1"]
        p = pr.Moment(rig, mid[k] + Y * rise + h @ off)
        p.D["Body"] = h
        for b, m in (("Hips", h), ("Abdomen", h @ part(h.T @ sp, 0.6)), ("Torso", sp @ part(sp.T @ ch, 0.35)), ("Chest", ch), ("Neck", D["Neck"])):
            p.set(b, m @ rig.straight(b))
        p.set("Head", D["Head"])
        for q, (side, _) in enumerate(SIDES):
            s = side[0]
            foot, toes, ahead, joint = D[side + "Foot"], D[side + "ToeBase"], rig.ahead[s], J["Ankle" + s]
            on, ground = down[side]
            at = rec.P[side + "Foot"][k]
            ankle = np.array([at[0] * size, joint[1] + (at[1] - ground) * size, at[2] * size])
            # How far its lowest point is over the ground: the heel, under the ball, the tip of the toes.
            ball = J["Toe" + s] - joint
            sole = (foot @ ahead @ [0, -joint[1], -0.055], foot @ ahead @ (ball * [1, 0, 1] + [0, -joint[1], 0]), foot @ ahead @ ball + toes @ ahead @ [0, -J["Toe" + s][1], 0.07])
            over = ankle[1] + min(v[1] for v in sole)
            if over < 0:
                ankle[1] -= over
            elif on[k]:
                ankle[1] -= over * (1 - pr.ease(over / 0.05))
            hip = p.place("UpperLeg" + s)
            long = min(0.995, float(np.linalg.norm(rec.P[side + "UpLeg"][k] - at)) / rec.leg) * (rig.len["LowerLeg" + s] + rig.len["Ankle" + s])
            flat = float(np.linalg.norm((ankle - hip) * [1, 0, 1]))
            need[q, k], bears[q, k] = ankle[1] + math.sqrt(max(0.0, long * long - flat * flat)) - hip[1], on[k]
            got = p.leg(s, ankle, D[side + "UpLeg"] @ Z)
            short = max(short, float(np.linalg.norm(got - ankle)))
            p.foot(s, got, foot, toes)
            for b, c in (("Shoulder", "Shoulder"), ("UpperArm", "Arm"), ("LowerArm", "ForeArm"), ("Wrist", "Hand")):
                p.set(b + s, D[side + c])
        return p

    for k in range(n):
        moment(k, 0.0)
    k = np.flatnonzero(bears.sum(0) > 0)
    rise = soft(np.interp(np.arange(n), k, ((need * bears).sum(0) / np.maximum(1, bears.sum(0)))[k]), 3)
    short = 0.0
    seen = [moment(k, rise[k]) for k in range(n)]
    for p in seen:
        for s in "LR":
            pr.close_hand(rig, p, s, pr.LOOSE)
    return seen, short


def steps(on, a, b):
    """The first and the last frame of each time a foot is on the ground, from frame `a` on: a moment off it is none, a touch neither."""
    out = []
    for k in np.flatnonzero(on):
        if out and k - out[-1][1] <= 4:
            out[-1][1] = int(k)
        else:
            out.append([int(k), int(k)])
    return [[i - a, j - a] for i, j in out if j - i >= 2 and j >= a and i <= b]


def made(m, who, mirrored):
    """One move, for the file: what it is, and its frames."""
    rec = (accad if m["clip"].startswith("Male") else rocketbox)(m["clip"])
    if mirrored:
        rec = rec.mirrored()
    # With some frames before and after it, to smooth over; the way they go in the end becomes +z.
    from_, to = max(0, m["of"][0] - 15), min(rec.n, m["of"][1] + 16)
    a, b = (k - from_ for k in m["of"])
    rec = rec.cut(from_, to)
    h, (i, j) = rec.hips(), [k - from_ for k in m["ends"]] if "ends" in m else (b - 8, b)
    rec = rec.turned(-way(h[j] - h[i]))
    rig, down = figure(who), grounded(rec)
    seen, short = laid(rec, rig, down)
    path = soft(np.array([p.P["Body"][[0, 2]] for p in seen]), 7)  # where the body goes, without its swaying
    pace = np.hypot(*np.gradient(soft(path, 2), axis=0).T) * FPS
    turn = m["still"] - from_ if "still" in m else a
    if m["kind"] == "round":
        turn += -6 + int(np.argmin(pace[turn - 6:turn + 7]))
    zero = b if m["kind"] == "stop" else turn  # how far it is counts from here: coming to a stand, what is still to go
    far = np.concatenate([[0], np.cumsum((pace[1:] + pace[:-1]) / 2 / FPS)])
    face = np.array([p.D["Body"] @ Z for p in seen])
    yaw = soft(np.unwrap(np.arctan2(face[:, 0], face[:, 2])), 4)
    yaw -= 2 * math.pi * round(yaw[b] / (2 * math.pi))
    rows = []
    for k in range(a, b + 1):
        own, back = seen[k].locals(), ry(-math.degrees(yaw[k]))
        q = [pr.to_quat(back @ pr.from_quat(own[n][0]) if n in PLACED else pr.from_quat(own[n][0])) for n in BONES]
        at = [back @ (own[n][1] - [path[k, 0], 0, path[k, 1]]) for n in PLACED]
        where = [yaw[k], far[k] - far[zero], *(path[k] - path[zero])]
        rows.append(np.concatenate([packed(np.array(q)), whole(np.array(at).ravel() * 8192), whole(np.array(where) * 4096)]))
    feet = [steps(down[s][0], a, b) for s, _ in SIDES]
    print(f"{m['name'] + ('m' if mirrored else ''):8s} {who:5s} {b - a + 1:3d} frames, {far[a] - far[zero]:6.2f} .. {far[b] - far[zero]:5.2f} m, turned {math.degrees(yaw[a]):4.0f} .. {math.degrees(yaw[b]):3.0f} degrees, "
          f"on the ground L {feet[0]} R {feet[1]}, a foot out of reach by {short * 100:.1f} cm at the most", flush=True)
    return dict(name=m["name"] + ("m" if mirrored else ""), kind=m["kind"], body=BODIES.index(who), n=b - a + 1, still=turn - a, out=m["out"] - from_ - a,
                foot=-m["foot"] if mirrored else m["foot"], pace=m["pace"], feet=feet), rows


# ---- The file.
def whole(v):
    return np.clip(np.round(v), -32767, 32767).astype("<i2")


def packed(q):
    """Turns as three numbers of 15 bits each: a quaternion without its largest part, which one that was in the two bits left."""
    q = np.where(q[:, 3:] < 0, -q, q)
    most = np.abs(q).argmax(1)
    q = q * np.where(np.take_along_axis(q, most[:, None], 1) < 0, -1, 1)
    rest = np.array([[v for i, v in enumerate(r) if i != b] for r, b in zip(q, most)])
    out = np.clip(np.round((rest * math.sqrt(2) * 0.5 + 0.5) * 32767), 0, 32767).astype(np.uint16)
    out[:, 0] |= ((most & 1) << 15).astype(np.uint16)
    out[:, 1] |= ((most >> 1) << 15).astype(np.uint16)
    return out.ravel().astype("<u2").view("<i2")


def main():
    moves, data = [], []
    for mirrored in (False, True):
        for m in MOVES:
            for who in m["who"]:
                info, rows = made(m, who, mirrored)
                moves.append({**info, "at": len(data)})
                data += rows
    head = json.dumps(dict(rate=FPS, bones=BONES, row=len(data[0]), moves=moves), separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    with open(OUT, "wb") as f:
        f.write(b"MOVE" + struct.pack("<I", len(head)) + head + np.array(data, "<i2").tobytes())
    print(f"{os.path.normpath(OUT)}: {len(moves)} moves, {len(data)} frames, {os.path.getsize(OUT) / 1024:.0f} KB")


if __name__ == "__main__":
    fetch() if "fetch" in sys.argv[1:] else main()
