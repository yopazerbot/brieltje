"""How the zombies walk, lurch, run and stand about: recordings of real people (tools/recorded.py), unsteady on their
feet or limping, laid on the zombies' own skeletons (tools/zombies.py calls this for its looping clips).

Their walks were made by formula, the same swing of a sine each step, which no body does. Now a drunk person's weight
goes from leg to leg and one foot catches the other, an injured one drags a leg. What makes it a zombie is laid over
it, a little for each: the back bent, the head askew, the arms half up and reaching (MOVES). Nothing in it is
gruesome: they stagger. The attack, the flinch and the fall stay made in tools/zombies.py.
"""
import math

from mathutils import Matrix, Quaternion, Vector

import recorded

FPS = 30
FWD, BACK = Vector((0.0, -1.0, 0.0)), Vector((0.0, 1.0, 0.0))

# Per zombie and clip: `of` the recording (a name, or two and how far between them), `flip` left and right changed over,
# `T` the time of a round against the recorded one, `stoop` the back bent (degrees), `reach` how far the arms (its left,
# its right) are lifted ahead, `bend` the elbows more, `out` the arms away from the body, `tilt` the head to its left,
# `gaze` the head up (against the stoop). An idle: `length` seconds out of a long recording, where its end best meets its
# beginning again.
MOVES = {
    "shirt": {
        "Walk": dict(of="m_walk_drunk", stoop=9, reach=(62, 24), bend=(18, 26), tilt=10),
        "Lurch": dict(of=("f_walk_injured", "f_run_injured", 0.3), stoop=8, reach=(74, 58), bend=(20, 24), tilt=8),
        "Idle": dict(of="m_idle_drunk_01", length=6.0, stoop=17, reach=(40, 16), bend=(26, 20), tilt=14),
    },
    "hoodie": {
        "Walk": dict(of="f_walk_injured", flip=True, T=1.35, stoop=14, reach=(20, 30), bend=(10, 16), tilt=-8, gaze=4),
        "Lurch": dict(of=("f_walk_injured", "m_run_injured", 0.3), flip=True, stoop=14, reach=(48, 66), bend=(18, 22), tilt=-6, gaze=6),
        "Run": dict(of="m_run_injured", stoop=12, reach=(50, 66), bend=(-38, -34), tilt=-4, gaze=10),
        "Idle": dict(of="m_idle_drunk_02", length=6.0, stoop=26, reach=(18, 30), bend=(12, 22), tilt=-13, gaze=6),
    },
    "overall": {
        "Walk": dict(of="f_walk_drunk", stoop=5, reach=(58, 64), bend=(14, 10), out=10, tilt=6),
        "Lurch": dict(of=("f_walk_drunk", "f_run_injured", 0.35), stoop=6, reach=(76, 70), bend=(12, 16), out=10, tilt=8),
        "Idle": dict(of="m_drunk_gestic_02", length=6.0, stoop=12, reach=(26, 34), bend=(22, 16), out=10, tilt=11),
    },
    "farmer": {
        "Walk": dict(of="m_walk_drunk", flip=True, stoop=3, reach=(22, 54), bend=(12, 22), out=14, tilt=-9),
        "Lurch": dict(of=("f_walk_injured", "f_run_injured", 0.25), flip=True, stoop=4, reach=(56, 74), bend=(16, 18), out=14, tilt=-8),
        "Idle": dict(of="f_idle_drunk_01", length=6.0, stoop=10, reach=(16, 38), bend=(16, 26), out=14, tilt=-14),
    },
    "big": {
        "Stomp": dict(of=("m_walk_slow_01", "m_walk_drunk", 0.0), T=1.5, stoop=20, reach=(6, 10), bend=(16, 12), out=12, tilt=3, gaze=8, wide=0.03),
        "Idle": dict(of="m_idle_drunk_02", length=6.0, T=1.25, stoop=20, reach=(8, 4), bend=(12, 10), out=12, tilt=4, gaze=6, wide=0.03),
    },
}


class Pose:
    """A moment: turns relative to the parent (`rel`) or in the figure's axes (`abs`), offsets, and the limbs that go to a place."""

    def __init__(self):
        self.rel, self.abs, self.off, self.ik = {}, {}, {}, {}
        self.planted = {"L": True, "R": True}

    @property
    def hips_off(self):
        return self.off["Hips"]


def basis(d, pole):
    e1 = d.normalized()
    e2 = (pole - e1 * pole.dot(e1)).normalized()
    return Matrix((e1, e2, e1.cross(e2))).transposed()


class Stand:
    """A zombie (tools/zombies.py Body) as tools/recorded.py knows a figure: its joints by the villagers' names."""

    def __init__(self, B, parent, order, wide=0.0):
        self.body, self.parent, self.names = B, parent, order
        self.head_of = {b: B.bones[b][0] for b in order}
        self.thigh, self.shin = B.L1["L"], B.L2["L"]
        self.P = {"hip": B.P["hip_x"] + 0.008 * B.fs + wide}
        self.H = B.hd.c.z + B.hd.rz
        self.rest_pole = {}
        J = self.j = {"Hips": B.hips_head, "Head": B.skull}
        for s in "LR":
            self.rest_pole[f"UpperLeg.{s}"] = FWD
            J["UpperArm" + s], J["LowerArm" + s], J["Hand" + s], J["HandTip" + s] = B.sh[s], B.elbow[s], B.wrist[s], B.tip[s]
            J["UpperLeg" + s], J["LowerLeg" + s], J["Foot" + s] = B.hip[s], B.knee[s], B.ankle[s]
            # One bone from the ankle to the tip of the shoe: the ball of the foot lies at its tip.
            on = lambda v: Vector((v.x, v.y, 0.0))
            along = (on(B.toe[s]) - on(B.heel[s])).normalized()
            J["Heel" + s], J["Ball" + s] = on(B.heel[s]), on(B.toe[s]) + along * 0.02 * B.fs
            J["Toe" + s] = J["Ball" + s] + along * 0.01

    @staticmethod
    def n(name):
        name = name.replace("Clavicle", "Shoulder")
        return f"{name[:-1]}.{name[-1]}" if name[-1] in "LR" and name[:-1] in ("Shoulder", "UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot", "Toe") else name


def solve(F, p):
    """Bone turns relative to their parents, in the figure's axes, and each bone's rest-to-pose transform (as tools/zombies.py)."""
    R, G, Q = {}, {}, {}
    for b in F.names:
        par = F.parent[b]
        Rp, Gp = (R[par], G[par]) if par else (Quaternion(), Matrix.Identity(4))
        h, off = F.head_of[b], p.off.get(b, Vector())
        if b in p.ik:
            target, pole, lower, end = p.ik[b]
            from_ = Gp @ (h + off)
            a, c = (F.head_of[lower] - h).length, (F.head_of[end] - F.head_of[lower]).length
            d = min(max((target - from_).length, 1e-4), (a + c) * 0.9995)
            to = (target - from_).normalized()
            al = math.acos(max(-1.0, min(1.0, (a * a + d * d - c * c) / (2 * a * d))))
            side = (pole - to * pole.dot(to)).normalized()
            up = (to * math.cos(al) + side * math.sin(al)).normalized()
            lo = (to * d - up * a).normalized()
            rest = F.rest_pole[b]
            p.abs[b] = (basis(up, pole) @ basis(F.head_of[lower] - h, rest).transposed()).to_quaternion()
            p.abs[lower] = (basis(lo, pole) @ basis(F.head_of[end] - F.head_of[lower], rest).transposed()).to_quaternion()
        q = Rp.inverted() @ p.abs[b] if b in p.abs else p.rel.get(b, Quaternion())
        R[b] = Rp @ q
        G[b] = Gp @ Matrix.Translation(h + off) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h)
        Q[b] = q
    return Q, G


_moves = None


def moves():
    global _moves
    if _moves is None:
        _moves = recorded.Moves(solve)
    return _moves


def stretch(name, length, fade=0.8):
    """`length` s out of a long recording, gone round: from where the moment it ends is most like the one it began with,
    the feet standing where they stood, and it moves the most of the places as good as that."""
    import numpy as np
    M = moves()
    P, _ = M.raw(name)
    n, f = round(length * FPS), round(fade * FPS)
    feet = [recorded.IX[f"{s} {b}"] for s in "LR" for b in ("Foot", "Toe0")]
    best = None
    for a in range(0, len(P) - n - f, 5):
        gap = float(np.abs(P[a:a + f:4] - P[a + n:a + n + f:4]).max(2).mean() + 2 * np.abs(P[a, feet] - P[a + n, feet]).max())
        live = float(np.ptp(P[a:a + n, recorded.IX["Head"]], axis=0).max())
        score = gap - 0.25 * min(live, 0.3)
        if best is None or score < best[0]:
            best = score, a, gap, live
    _, a, gap, live = best
    print(f"  {name}: {length} s from {a / FPS:.1f} s (ends {gap * 100:.1f} cm from its beginning, the head goes {live * 100:.0f} cm)")
    c = M.join((name, a / FPS, length), fade=fade)
    c.P = c.P - np.array([c.P[:, 0, 0].mean(), c.P[:, feet, 1].mean(), 0.0])  # on the spot it stands on
    return c


def clip(B, name, parent, order):
    """The clip `name` of the zombie `B`: its seconds, pose(t) and the metres a round covers."""
    import numpy as np
    W, M = MOVES[B.v][name], moves()
    of = W["of"]
    g = (of if isinstance(of, str) else of[0])[0]
    if "length" in W:
        c = stretch(of, W["length"])
    elif isinstance(of, str):
        c = M.whole(of)
    else:
        c = M.mixed(M.whole(of[0]), M.whole(of[1]), of[2])
    if W.get("flip"):
        c = M.mirrored(c)
    F = Stand(B, parent, order, W.get("wide", 0.0))
    # A bigger body swings slower: the time of a round goes with the root of its legs' length.
    T = c.seconds * W.get("T", 1.0)
    turn = lambda axis, deg: Quaternion(axis, math.radians(deg))
    reach, bend = W["reach"], W["bend"]

    def arms(p, u, D):
        for k, s in enumerate("LR"):
            lift = turn((1, 0, 0), -reach[k])
            p.abs[F.n("Clavicle" + s)] = D["Clavicle" + s]
            p.abs[F.n("UpperArm" + s)] = lift @ D["UpperArm" + s]
            low = lift @ turn((1, 0, 0), -bend[k])
            # The forearm takes half of the hand's turn about it.
            a, h = low @ D["LowerArm" + s], low @ D["Hand" + s]
            ax = (F.j["Hand" + s] - F.j["LowerArm" + s]).normalized()
            d = a.inverted() @ h
            if d.w < 0:
                d.negate()
            p.abs[F.n("LowerArm" + s)] = a @ Quaternion(ax, math.atan2(Vector((d.x, d.y, d.z)).dot(ax), d.w))
            # A hand held out hangs from the wrist.
            p.abs[F.n("Hand" + s)] = turn((1, 0, 0), min(reach[k], 60) * 0.45) @ h

    f, way = M.fit(F, c, g, Pose, stoop=W["stoop"], arms=arms, out=W.get("out", 0.0))
    ankle = {s: c.P[:, recorded.IX[f"{s} Foot"]] for s in "LR"}

    def pose(t):
        u = (t / T) % 1.0
        p = f(u)
        p.figure = F
        head = turn((0, 1, 0), W.get("tilt", 0)) @ turn((1, 0, 0), -W.get("gaze", 0))
        p.abs["Head"] = head @ p.abs["Head"]
        p.abs["Neck"] = Quaternion().slerp(head, 0.5) @ p.abs["Neck"]
        i = int(u * c.N) % c.N
        for s in "LR":
            # No part of the shoe under the ground.
            upper = f"UpperLeg.{s}"
            at, pole, lower, end = p.ik[upper]
            low = min((p.abs[f"Foot.{s}"] @ v).z for v in B.sole[s])
            at = at.copy()
            at.z = max(at.z, 0.001 - low)
            p.ik[upper] = (at, pole, lower, end)
            step = ankle[s][(i + 1) % c.N] - ankle[s][i]
            back = float(step[1]) - (c.way / c.N if way else 0.0)
            p.planted[s] = at.z + low < 0.012 and (not way or abs(back) * FPS < 0.2)
        return p

    return T, pose, way, F
