"""Recorded movement of real people for the villagers (tools/villagers.py): walking, standing about, talking, waving,
sitting and running, laid on each villager's own skeleton; for the zombies (tools/zombie_moves.py): drunk, limping;
for Santa (tools/santa_moves.py); for a party's guests (tools/dances.py): dancing, clapping, up from a chair and down;
and for the players (tools/player_rig.py, tools/moves.py): their strides, and coming to a stand from a run.

The recordings are Microsoft Rocketbox's (github.com/microsoft/Microsoft-Rocketbox, Assets/Animations, MIT licence,
credited in docs/CREDITS.md). They stay out of the repository, in tools/.bin/rocketbox (git-ignored):

  python tools/recorded.py fetch                       fetches the files of WANTED (about 250 MB, no login)
  blender -b -P tools/recorded.py -- dump              reads their joints out into tools/.bin/rocketbox/moves.npz (only of
                                                       those not in it yet; with `all`, of every one again)

`Moves` then gives tools/villagers.py a pose per moment. A bone's turn is taken from a figure standing straight with its
arms down (STAND: how the recordings' bones lie then), so a recorded arm hanging down is our arm hanging down whatever
either skeleton's rest pose is. The legs are placed by the feet: an ankle goes where the recorded one went, at this
figure's size, and as high as brings the sole as close to the ground as the recorded sole was; the pelvis rises and
sinks as recorded, as high as gives the knees the recorded bend. A walk's planted foot so goes back at exactly the
speed of the ground, and the loop's distance is known, as with the walks made by formula.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, ".bin", "rocketbox")
FILE = os.path.join(RAW, "moves.npz")
SOURCE = "https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Animations/"
STILL, GOING, FREE = "all_animations_max_motextr_static/", "all_animations_max_motextr_xy/", "all_animations_max_motextr_xyz/"
WANTED = {
    STILL: ["m_idle_neutral_01", "m_idle_neutral_02", "m_idle_look_around_01", "m_idle_look_around_02", "m_idle_touch_face_01",
            "m_idle_dust_01", "m_idle_shake_arms_01", "f_idle_neutral_01", "f_idle_neutral_02", "f_idle_look_around_01", "f_idle_look_around_02",
            "f_idle_touch_hair_01", "f_idle_touch_face_01", "f_idle_move_01", "f_idle_move_leg_01", "f_idle_shake_arms_01",
            "m_gestic_talk_neutral_01", "m_gestic_talk_neutral_02", "m_gestic_talk_relaxed_01", "m_gestic_talk_excited_01", "m_gestic_listen_relaxed_01",
            "m_gestic_listen_neutral_01", "f_gestic_talk_neutral_01", "f_gestic_talk_neutral_03", "f_gestic_talk_relaxed_01", "f_gestic_talk_excited_01",
            "f_gestic_listen_relaxed_01", "f_gestic_listen_neutral_02", "m_wave_01", "f_wave_01", "m_cheer_01", "f_cheer_01",
            "m_sit_chair_breathe_01", "m_sit_chair_idle_look_around", "m_sit_chair_idle_neutral_02", "f_sit_chair_breathe_01", "f_sit_chair_idle_look_around",
            "f_sit_chair_idle_neutral_02", "m_crouch_idle", "f_crouch_idle",
            # The zombies (tools/zombie_moves.py): unsteady on their feet.
            "m_idle_drunk_01", "m_idle_drunk_02", "f_idle_drunk_01", "m_drunk_gestic_02",
            "m_gestic_laugh_loud",  # Santa (tools/santa_moves.py)
            # A party's guests (tools/dances.py).
            "f_dancing_affective", "f_dancing_aggressive", "f_dancing_cool", "f_dancing_neutral", "f_dancing_silly", "m_dancing_aggressive",
            "m_dancing_cool", "m_dancing_neutral", "m_dancing_silly", "f_claphands_01", "f_claphands_02", "m_claphands_01", "m_claphands_02",
            "f_cheer_02", "f_cheer_04", "m_cheer_05"],
    GOING: ["m_walk_neutral", "m_walk_neutral_01", "m_walk_neutral_02", "m_walk_cool_01", "m_walk_cool_02", "m_walk_slow_01", "m_walk_slow_02",
            "m_walk_stroll_01", "f_walk_neutral", "f_walk_neutral_01", "f_walk_neutral_02", "f_walk_neutral_03", "f_walk_neutral_04", "f_walk_fast_01",
            "f_walk_slow_01", "f_walk_slow_02", "f_walk_stroll_01", "m_run_slow_01", "m_run_slow_02", "f_run_slow_01", "f_run_neutral_02",
            "m_run_fast_01", "m_run_fast_02", "f_run_fast_01", "m_run_neutral",
            "m_walk_drunk", "f_walk_drunk", "f_walk_injured", "m_run_injured", "f_run_injured",
            "m_run_stop", "f_run_stop"],  # the players (tools/moves.py)
    FREE: ["m_sit_stand_up_chair_left", "m_sit_down_chair_right"],
}
BONES = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head"] + [f"{s} {b}" for s in "LR" for b in
                                                                 ("Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0")]
FPS = 30
TAU = 2 * math.pi


def fetch():
    import urllib.request
    os.makedirs(RAW, exist_ok=True)
    total = 0
    for folder, names in WANTED.items():
        for n in names:
            f = os.path.join(RAW, n + ".fbx")
            if not os.path.exists(f):
                urllib.request.urlretrieve(SOURCE + folder + n + ".max.fbx", f)
            total += os.path.getsize(f)
    print(f"{sum(map(len, WANTED.values()))} recordings, {total / 1e6:.0f} MB in {RAW}")


def dump():
    """Every recording's joints (m) and bones' turns, per frame, in Blender's axes: facing -y, going -y."""
    import bpy
    import numpy as np
    out = {}
    if os.path.exists(FILE) and "all" not in sys.argv:
        with np.load(FILE) as had:
            out = {k: had[k] for k in had.files if k != "bones"}
    for names in WANTED.values():
        for n in names:
            if "P_" + n in out:
                continue
            if not os.path.exists(os.path.join(RAW, n + ".fbx")):
                print(f"{n}: not fetched")
                continue
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.fbx(filepath=os.path.join(RAW, n + ".fbx"), use_anim=True)
            rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
            f0, f1 = (int(round(v)) for v in rig.animation_data.action.frame_range)
            pb = [rig.pose.bones["Bip01 " + b] for b in BONES]
            P, R = np.zeros((f1 - f0 + 1, len(BONES), 3), np.float32), np.zeros((f1 - f0 + 1, len(BONES), 3, 3), np.float32)
            for i, fr in enumerate(range(f0, f1 + 1)):
                bpy.context.scene.frame_set(fr)
                for j, b in enumerate(pb):
                    m = rig.matrix_world @ b.matrix
                    P[i, j], R[i, j] = m.translation, np.array(m.to_3x3().normalized())
            out["P_" + n], out["R_" + n] = P, R
    np.savez_compressed(FILE, bones=BONES, **out)
    print(f"{len(out) // 2} recordings in {FILE}")


if __name__ == "__main__":
    if "fetch" in sys.argv:
        fetch()
    elif "dump" in sys.argv:
        dump()
    else:
        print(__doc__)
    sys.exit(0)

# ======== Laying them on a villager (inside Blender, from tools/villagers.py).
import numpy as np  # noqa: E402
from mathutils import Matrix, Quaternion, Vector  # noqa: E402

UP, DOWN, AHEAD, BACK, LEFT, RIGHT = (0, 0, 1), (0, 0, -1), (0, -1, 0), (0, 1, 0), (1, 0, 0), (-1, 0, 0)


def frame(x, y):
    x, y = np.array(x, float), np.array(y, float)
    return np.stack([x, y, np.cross(x, y)], 1)


# How the recordings' bones lie (x along the bone, y) in someone who stands straight, the arms down, the palms inward.
STAND = {b: frame(UP, AHEAD) for b in ("Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head")}
for _s, _out, _in in (("L", LEFT, RIGHT), ("R", RIGHT, LEFT)):
    STAND.update({f"{_s} Clavicle": frame(_out, BACK), f"{_s} UpperArm": frame(DOWN, BACK), f"{_s} Forearm": frame(DOWN, BACK), f"{_s} Hand": frame(DOWN, _in),
                  f"{_s} Thigh": frame(DOWN, AHEAD), f"{_s} Calf": frame(DOWN, AHEAD), f"{_s} Foot": frame(DOWN, AHEAD), f"{_s} Toe0": frame(AHEAD, UP)})
# Our bones and theirs. Their back has one bone more.
OURS = {"Hips": "Pelvis", "Spine": "Spine1", "Chest": "Spine2", "Neck": "Neck", "Head": "Head"}
for _s in "LR":
    OURS.update({f"Clavicle{_s}": f"{_s} Clavicle", f"UpperArm{_s}": f"{_s} UpperArm", f"LowerArm{_s}": f"{_s} Forearm", f"Hand{_s}": f"{_s} Hand",
                 f"Foot{_s}": f"{_s} Foot", f"Toe{_s}": f"{_s} Toe0"})
ARMS = tuple(b + s for b in ("Clavicle", "UpperArm", "LowerArm", "Hand") for s in "LR")
# Who was recorded jogging and running held the shoulders drawn up, by some 3 cm all the way round. In a villager's jacket that
# was a shrug, the shoulders beside the chin. This much of what they ride higher on the way than in a stand goes off again.
LOOSE = 0.8
IX = {b: k for k, b in enumerate(BONES)}


def quats(R):
    """Turns as quaternions (w x y z), each on the same side as the one before."""
    q = np.array([[tuple(Matrix(R[i, j].tolist()).to_quaternion()) for j in range(R.shape[1])] for i in range(R.shape[0])])
    for i in range(1, len(q)):
        q[i][(q[i] * q[i - 1]).sum(1) < 0] *= -1
    return q


def between(q0, q1, w):
    q1 = np.where((q0 * q1).sum(-1, keepdims=True) < 0, -q1, q1)
    q = q0 * (1 - w) + q1 * w
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


class Clip:
    """Frames of joints `P` and turns `Q`, one round (`loop`: the last frame leads into the first again), `way` the metres a
    round covers (taken out of P)."""

    def __init__(self, P, Q, way=0.0):
        self.P, self.Q, self.way, self.N = P, Q, way, len(P)

    def at(self, u):
        """A share `u` of the round."""
        x = (u % 1.0) * self.N
        i, w = int(x) % self.N, x - int(x)
        k = (i + 1) % self.N
        return self.P[i] * (1 - w) + self.P[k] * w, between(self.Q[i], self.Q[k], w)

    @property
    def seconds(self):
        return self.N / FPS


class Moves:
    def __init__(self, solve, path=FILE):
        self.solve = solve  # tools/villagers.py's: a pose's bones worked out
        d = np.load(path)
        assert [str(b) for b in d["bones"]] == BONES
        self.d, self.done = d, {}
        # How a neutral stand holds the back, the neck, the head and the shoulders: that is our rest pose's.
        self.neutral = {g: self.stand(f"{g}_idle_neutral_01") for g in "mf"}

    def raw(self, n):
        if n not in self.done:
            self.done[n] = self.d["P_" + n].astype(float), quats(self.d["R_" + n])
        return self.done[n]

    def stand(self, n):
        P, Q = self.raw(n)
        R = np.array(self.d["R_" + n], float).mean(0)
        lean = {}
        for b in ("Spine", "Spine1", "Spine2", "Neck", "Head"):  # only how far it leans forward
            x = R[IX[b]][:, 0]
            lean[b] = math.atan2(-x[1], x[2])
        chest = R[IX["Spine2"]]
        clav = {s: chest.T @ R[IX[f"{s} Clavicle"]] for s in "LR"}
        for s in clav:
            u, _, v = np.linalg.svd(clav[s])
            clav[s] = u @ v
        # The heel under the ankle, from flat feet.
        heel = {s: R[IX[f"{s} Foot"]].T @ (np.array([0, 0.05, 0]) - [0, 0, P[:, IX[f"{s} Foot"], 2].mean()]) for s in "LR"}
        return lean, clav, heel

    def whole(self, n, t0=0.0, t1=None):
        """A recording as it is (or from `t0` to `t1` s), going round: a walk begins as the left heel strikes."""
        P, Q = self.raw(n)
        P, Q = P[:-1].copy(), Q[:-1]
        if t1 is not None or t0:
            a, b = round(t0 * FPS), round(t1 * FPS) if t1 else len(P)
            return Clip(P[a:b], Q[a:b])
        full = self.raw(n)[0]
        way = (full[-1, 0] - full[0, 0])[:2]
        far = float(np.linalg.norm(way))
        if far < 0.4:
            return Clip(P, Q)
        N = len(P)
        P[:, :, 1] += far / N * np.arange(N)[:, None]
        P[:, :, 1] -= P[:, 0, 1].mean()
        ankle = P[:, IX["L Foot"]]
        k = int(np.argmin(ankle[:, 1]))  # furthest ahead: the heel comes down in the next moments
        return Clip(np.roll(P, -k, 0), np.roll(Q, -k, 0), far)

    def join(self, *parts, fade=0.7):
        """Stretches (name, from s, length s) one after another and round again, each melting into the next over `fade` s."""
        Ps, Qs, f = [], [], round(fade * FPS)
        cut = []
        for n, t0, L in parts:
            P, Q = self.raw(n)
            a, m = round(t0 * FPS), round(L * FPS)
            assert a + m + f <= len(P), n
            cut.append((P[a:a + m + f], Q[a:a + m + f], m))
        for i, (P, Q, m) in enumerate(cut):
            Pb, Qb, mb = cut[i - 1]
            P, Q = P[:m].copy(), Q[:m].copy()
            for k in range(f):
                w = (k + 0.5) / f
                w = w * w * (3 - 2 * w)
                P[k] = Pb[mb + k] * (1 - w) + P[k] * w
                Q[k] = between(Qb[mb + k], Q[k], w)
            Ps.append(P)
            Qs.append(Q)
        return Clip(np.concatenate(Ps), np.concatenate(Qs))

    def mixed(self, a, b, w):
        """Between two rounds of walking or running, both from a left heel's strike: `w` of the way to `b`, its way and its time too."""
        N = round(a.N * (1 - w) + b.N * w)
        at = [(a.at(i / N), b.at(i / N)) for i in range(N)]
        return Clip(np.array([p * (1 - w) + r * w for (p, _), (r, _) in at]), np.array([between(q, s, w) for (_, q), (_, s) in at]), a.way * (1 - w) + b.way * w)

    def mirrored(self, clip):
        """The same with left and right changed over."""
        M = np.diag([-1.0, 1.0, 1.0])
        other = [IX[b if b[1] != " " else "LR"["RL".index(b[0])] + b[1:]] for b in BONES]
        P = clip.P[:, other] * [-1, 1, 1]
        R = np.zeros((clip.N, len(BONES), 3, 3))
        for i in range(clip.N):
            for j, b in enumerate(BONES):
                k = other[j]
                R[i, j] = M @ np.array(Quaternion(clip.Q[i, k].tolist()).to_matrix()) @ STAND[BONES[k]].T @ M @ STAND[b]
        return Clip(P, quats(R), clip.way)

    def shifting(self, clip, a, b, ease=1.6):
        """A stand that goes over to its other leg `a` of the way through the round and comes back at `b`, each in `ease` s. On that
        leg it is its own mirror image, the hips and the shoulders tilted the other way; the feet stay where they are."""
        other, feet = self.mirrored(clip), [IX[f"{q} {p}"] for q in "LR" for p in ("Foot", "Toe0")]
        about = np.array([2 * clip.P[:, feet, 0].mean(), 0, 0])
        P, Q = clip.P.copy(), clip.Q.copy()
        rest = [i for i in range(len(BONES)) if i not in feet]

        def bend(p, hip, knee, foot):
            """How far down a leg its knee is, and which way and how far that is out of it."""
            way = p[foot] - p[hip]
            down = float((p[knee] - p[hip]) @ way / (way @ way))
            return down, p[knee] - p[hip] - way * down

        for i in range(clip.N):
            k = np.clip((i / clip.N - np.array([a, b])) * clip.seconds / ease, 0, 1)
            w = float(np.dot(k * k * (3 - 2 * k), [1, -1]))
            P[i, rest] = clip.P[i, rest] * (1 - w) + (other.P[i, rest] + about) * w
            Q[i, rest] = between(clip.Q[i], other.Q[i], w)[rest]
            for q in "LR":  # a knee bends as each of the two stands has it: beside a foot that stayed it would point anywhere
                hip, knee, foot = leg = [IX[f"{q} {part}"] for part in ("Thigh", "Calf", "Foot")]
                (d0, v0), (d1, v1) = bend(clip.P[i], *leg), bend(other.P[i], *leg)
                P[i, knee] = P[i, hip] + (P[i, foot] - P[i, hip]) * (d0 * (1 - w) + d1 * w) + v0 * (1 - w) + v1 * w
        return Clip(P, Q)

    def fit(self, B, clip, g, Pose, stoop=0.0, arms=None, seat=None, out=0.0):
        """pose(u) for a share `u` of the round on the villager `B`, and the metres a round covers. `stoop`: the back bent
        so many degrees more, the head held up; `arms(pose, u)`: the arms made otherwise; `seat`: the hip joints' height,
        sitting; `out`: the upper arms so many degrees further from the body."""
        J, n = B.j, B.n
        lean, clav, heel = self.neutral[g]
        P0 = self.raw(f"{g}_idle_neutral_01")[0]
        leg = float(np.linalg.norm(P0[0, IX["L Thigh"]] - P0[0, IX["L Calf"]]) + np.linalg.norm(P0[0, IX["L Calf"]] - P0[0, IX["L Foot"]]))
        ours = B.thigh + B.shin
        s = ours / leg
        wide = float(np.mean([abs(P0[0, IX[f"{q} Thigh"]] - P0[0, IX["Pelvis"]])[0] for q in "LR"]))
        base = {}
        if seat is not None:  # the bottom a little behind the middle of the seat, as the benches in the game expect
            clip = Clip(clip.P + np.array([0, 0.06 / s, 0]), clip.Q, clip.way)

        def quat(m):
            return Matrix(np.array(m).tolist()).to_quaternion()

        for o, r in OURS.items():
            C = STAND[r]
            if o in ("Spine", "Chest", "Neck", "Head"):
                c, d = math.cos(lean[r]), math.sin(lean[r])
                C = np.array([[1, 0, 0], [0, c, -d], [0, d, c]]) @ C
            A = Matrix.Identity(3)
            if o[:8] in ("UpperArm", "LowerArm"):
                far_end = J[("LowerArm" if o[0] == "U" else "Hand") + o[-1]]
                A = Vector(DOWN).rotation_difference((far_end - J[o]).normalized()).to_matrix().transposed()
            elif o[:4] == "Hand":
                A = Vector(DOWN).rotation_difference((J["HandTip" + o[-1]] - J[o]).normalized()).to_matrix().transposed()
            elif o[:4] == "Foot" or o[:3] == "Toe":
                a = J["Toe" + o[-1]] - J["Heel" + o[-1]]
                A = Quaternion((0, 0, 1), -math.atan2(a.x, -a.y)).to_matrix()  # our toes' own turn out, taken out
            base[o] = quat(C).inverted(), A.to_quaternion()
        chest = quat(STAND["Spine2"])

        def collarbone(on, Q, q):
            """Its turn on a chest that is turned `on`: as far from how it lies in a neutral stand as was recorded."""
            here = Quaternion(Q[IX["Spine2"]].tolist()).inverted() @ Quaternion(Q[IX[f"{q} Clavicle"]].tolist()) @ quat(clav[q]).inverted()
            return on @ chest @ here @ chest.inverted()

        down = {"L": Quaternion(), "R": Quaternion()}
        if clip.way and "ClavicleL" in J:  # (the zombies have no collarbones)
            for q, side in (("L", 1), ("R", -1)):
                bone = (J["UpperArm" + q] - J["Clavicle" + q]).normalized()
                high = [math.asin((collarbone(Quaternion(), Q, q) @ bone).z) - math.asin(bone.z) for Q in clip.Q[::max(1, clip.N // 60)]]
                down[q] = Quaternion((0, 1, 0), side * LOOSE * max(0.0, sum(high) / len(high)))

        def turns(Q):
            """Each of our bones' turn from its rest pose."""
            D = {}
            for o, r in OURS.items():
                q = Quaternion(Q[IX[r]].tolist())
                if o.startswith("Clavicle"):
                    D[o] = collarbone(D["Chest"] @ down[o[-1]], Q, o[-1])
                else:
                    D[o] = q @ base[o][0] @ base[o][1]
            return D

        def sole(D, q):
            """How far the lowest point of our foot is under its ankle."""
            a = J["Foot" + q]
            ball = J["Ball" + q] - a
            pts = [D["Foot" + q] @ (J["Heel" + q] - a)] + [D["Foot" + q] @ Vector((ball.x + x * B.H / 1.79, ball.y, -a.z)) for x in (-0.035, 0.035)]
            tip = J["Toe" + q] - J["Ball" + q]
            pts.append(D["Foot" + q] @ ball + D["Toe" + q] @ Vector((tip.x, tip.y, -J["Ball" + q].z)))
            return min(p.z for p in pts)

        def lift(P, Q, q):
            """The recorded sole's height over the ground, before the recording's own floor is known."""
            f, t = IX[f"{q} Foot"], IX[f"{q} Toe0"]
            R = np.array(Quaternion(Q[f].tolist()).to_matrix())
            T = np.array(Quaternion(Q[t].tolist()).to_matrix())
            return min((P[f] + R @ heel[q])[2], P[t][2], (P[t] + T @ [0.06, 0, 0])[2])

        N = clip.N
        floor = {q: float(np.percentile([lift(clip.P[i], clip.Q[i], q) for i in range(0, N, max(1, N // 60))], 8 if clip.way else 50)) for q in "LR"}
        hip = J["Hips"]

        def feet(P, Q, D):
            at = {}
            for q, sg in (("L", 1), ("R", -1)):
                a = P[IX[f"{q} Foot"]]
                up = max(0.0, lift(P, Q, q) - floor[q]) * s
                at[q] = Vector((a[0] * s + sg * (B.P["hip"] - wide * s), a[1] * s, up - sole(D, q)))
            return at

        def joint(D, off, q):
            return hip + off + D["Hips"] @ (J["UpperLeg" + q] - hip)

        # The pelvis as high as gives the straighter leg the recorded bend, in the middle over the round.
        need, most = [], []
        for i in range(0, N, max(1, N // 60)):
            P, Q = clip.P[i], clip.Q[i]
            D = turns(Q)
            at = feet(P, Q, D)
            off = Vector((P[0][0] * s, P[0][1] * s, P[0][2] * s))
            best = []
            for q in "LR":
                k = min(0.992, float(np.linalg.norm(P[IX[f"{q} Thigh"]] - P[IX[f"{q} Foot"]])) / leg)
                h = joint(D, off, q)
                flat = math.hypot(at[q].x - h.x, at[q].y - h.y)
                best.append((at[q].z + math.sqrt(max(0.0, (k * ours) ** 2 - flat ** 2)) - h.z, at[q].z + math.sqrt(max(0.0, (0.994 * ours) ** 2 - flat ** 2)) - h.z))
            need.append(min(b[0] for b in best))
            most.append(min(b[1] for b in best))
        raise_ = min(float(np.median(need)), min(most))
        if seat is not None:
            raise_ = seat - float(J["UpperLegL"].z) - float(clip.P[:, 0, 2].mean()) * s

        def touch(p, P):
            """Hands that touch something touch ours: a hand near the recorded head goes as near ours, and a hand laid on
            a thigh, sitting, lies on it."""
            _, G = self.solve(B, p)
            for q, sg in (("L", 1), ("R", -1)):
                wrist, elbow, shoulder = G[n("LowerArm" + q)] @ J["Hand" + q], G[n("LowerArm" + q)] @ J["LowerArm" + q], G[n("UpperArm" + q)] @ J["UpperArm" + q]
                to = wrist.copy()
                far = Vector((P[IX[f"{q} Hand"]] - P[IX["Head"]]).tolist())
                w = max(0.0, min(1.0, (0.42 - far.length) / 0.16))
                w = w * w * (3 - 2 * w)
                if w:
                    to = to.lerp(G[n("Head")] @ J["Head"] + far * s, w)
                if seat is not None:
                    a, b = G[n("UpperLeg" + q)] @ J["UpperLeg" + q], G[n("LowerLeg" + q)] @ J["LowerLeg" + q]
                    up = 0.0
                    for x, room in ((wrist, 0.115), (G[n("Hand" + q)] @ J["HandTip" + q], 0.095)):
                        k = max(0.0, min(1.0, (x - a).dot(b - a) / (b - a).length_squared))
                        near = a + (b - a) * k
                        side = math.hypot(x.x - near.x, 0.0)
                        high = math.sqrt(max(0.0, (room * B.H / 1.79) ** 2 - min(side, 0.09) ** 2))
                        up = max(up, near.z + high - x.z)
                    to.z += min(up, 0.16)
                if (to - wrist).length > 0.002:
                    d = (wrist - shoulder).normalized()
                    pole = (elbow - shoulder) - d * (elbow - shoulder).dot(d)
                    p.ik[n("UpperArm" + q)] = (to, pole.normalized(), n("LowerArm" + q), n("Hand" + q))
            self.solve(B, p)
            for q in "LR":
                # The forearm takes half of the hand's turn about it, as the two bones in it do; all of it at the wrist pinches the sleeve.
                p.ik.pop(n("UpperArm" + q), None)
                low, hand = p.abs[n("LowerArm" + q)], p.abs[n("Hand" + q)]
                ax = (J["Hand" + q] - J["LowerArm" + q]).normalized()
                d = low.inverted() @ hand
                if d.w < 0:
                    d.negate()
                turn = 2 * math.atan2(Vector((d.x, d.y, d.z)).dot(ax), d.w)
                p.abs[n("LowerArm" + q)] = low @ Quaternion(ax, turn * 0.5)

        def pose(u):
            P, Q = clip.at(u)
            D = turns(Q)
            p = Pose()
            off = Vector((P[0][0] * s, P[0][1] * s, P[0][2] * s + raise_))
            p.off[n("Hips")] = off
            if stoop:
                for b, k in (("Spine", 0.45), ("Chest", 1.0), ("Neck", 0.65), ("Head", 0.25)):
                    D[b] = Quaternion((1, 0, 0), math.radians(stoop * k)) @ D[b]
                for b in ARMS:
                    D[b] = Quaternion((1, 0, 0), math.radians(stoop * (1.0 if b[0] == "C" else 0.35))) @ D[b]
            if out:
                for q, sg in (("L", 1), ("R", -1)):
                    w = Quaternion((0, 1, 0), -sg * math.radians(out))
                    for b in ("UpperArm", "LowerArm", "Hand"):
                        D[b + q] = w @ D[b + q]
            for b, q in D.items():
                p.abs[n(b)] = q
            at = feet(P, Q, D)
            for q in "LR":
                h, k, a = (Vector(P[IX[f"{q} {b}"]].tolist()) for b in ("Thigh", "Calf", "Foot"))
                d = (a - h).normalized()
                pole = (k - h) - d * (k - h).dot(d)
                ahead = Quaternion(Q[IX[f"{q} Thigh"]].tolist()).to_matrix().col[1]
                pole = pole.normalized() * min(1.0, pole.length / 0.03) + ahead * 0.3 if pole.length > 1e-4 else ahead
                p.ik[n("UpperLeg" + q)] = (at[q], pole, n("LowerLeg" + q), n("Foot" + q))
            if arms:
                for b in ARMS:
                    p.abs.pop(n(b), None)
                arms(p, u, {b: D[b] for b in ARMS})
            else:
                touch(p, P)
            return p

        return pose, clip.way * s
