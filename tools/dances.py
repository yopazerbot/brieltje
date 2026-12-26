"""The real movement of the party's guests in the Sparrenhof: web/public/models/dances.bin (read by web/src/world/dances.ts).

People recorded dancing, clapping, cheering, getting up from a chair beside its table and sitting down again
(tools/recorded.py: Microsoft Rocketbox, MIT, credited in docs/CREDITS.md). Every figure of the game dances to the same
file: a man, a woman, a child, your own figure. So nothing in it is made for one skeleton: a bone's turn is kept from
someone standing straight with the arms down, the feet and the hips by their places, and the page lays that on whoever
dances, as tools/recorded.py lays a recording on a villager.

  blender -b --factory-startup -P tools/dances.py

A dance goes by the band's beats (web/src/toys/partyTune.ts), PER frames to a beat. Nobody was recorded to our music, so a
dance's own beat is looked up first (the low points of the hips, `clock`) and laid on the band's, its loop is cut where
the body comes past the same pose again, and it goes round in whole bars.
"""
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402
from mathutils import Matrix, Quaternion  # noqa: E402

import recorded  # noqa: E402
from recorded import BONES, FPS, IX, OURS, STAND, Moves, between, quats  # noqa: E402

OUT = os.path.join(HERE, "..", "web", "public", "models", "dances.bin")
PER = 8    # frames to a beat
BAR = 4    # beats to a bar
RATE = 15  # frames a second of what has no beat
CLAP = 12  # frames from one clap to the next
FADE = 2   # beats a loop's end melts into its beginning

# The dances: the recording, the rate of its own beat (a minute), how many of the band's beats each of those takes, and the
# bars of its loop. Without a clear beat of its own ("free") it goes at that rate all the way through.
DANCES = {
    "easy": ("f_dancing_affective", 59, 2, 10),
    "wild": ("f_dancing_aggressive", 152, 1, 13),
    "cool": ("f_dancing_cool", 73, 2, 12),
    "calm": ("f_dancing_neutral", 66, 2, 12),
    "silly": ("f_dancing_silly", 111, 1, 13),
    "rock": ("m_dancing_aggressive", 67, 2, 10, "free"),
    "swing": ("m_dancing_cool", 70, 2, 15),
    "step": ("m_dancing_neutral", 135, 1, 10),
    "loose": ("m_dancing_silly", 66, 2, 12, "free"),
    "jump": ("f_cheer_02", 105, 1, 6, "free"),
}
# Clapping along: single claps out of an applause (from frame to frame), drawn out to the band's.
CLAPS = {"clapA": ("f_claphands_02", 185, 229), "clapB": ("m_claphands_01", 90, 135)}
# As they were done, from and to (s; None: all of it): the applause, a cheer, up from a chair to its left and down on it from there.
PLAIN = {
    "applaudA": ("f_claphands_02", 0.9, 9.0),
    "applaudB": ("m_claphands_02", 0.6, 9.0),
    "applaudC": ("f_claphands_01", 0.9, 9.0),
    "cheerA": ("f_cheer_04", 0.4, 6.2),
    "cheerB": ("m_cheer_05", 0.2, 6.0),
    "up": ("m_sit_stand_up_chair_left", None, None),
    "down": ("m_sit_down_chair_right", None, None),
}
# The bones of the file, in this order. Collarbones: from the chest.
TURNS = ["Hips", "Spine", "Chest", "Neck", "Head", "ClavicleL", "ClavicleR", "UpperArmL", "UpperArmR", "LowerArmL", "LowerArmR", "HandL", "HandR", "FootL", "FootR", "ToeL", "ToeR"]
STRIDE = 112


def clock(P, rate, wide=0.28, soft=3.0):
    """How many of its own beats a dance is on, frame by frame: whole numbers where the hips are lowest."""
    s = P[:, IX["Pelvis"], 2] + 0.5 * P[:, IX["Head"], 2]
    n = len(s)
    x = np.concatenate([2 * s[0] - s[::-1], s, 2 * s[-1] - s[::-1]])
    f = np.fft.fftfreq(len(x), 1 / FPS) * 60
    # Only what goes at about that rate, as an angle.
    w = np.where(f > 0, 2 / (1 + np.exp((rate * (1 - wide) - f) / 3)) / (1 + np.exp((f - rate * (1 + wide)) / 3)), 0)
    a = np.fft.ifft(np.fft.fft(x) * w)[n:2 * n]
    y = (np.unwrap(np.angle(a)) - math.pi) / (2 * math.pi)
    sure = np.clip(np.abs(a) / np.median(np.abs(a)), 0.05, 2)
    # A person's beat wanders slowly: a straight line through `soft` s either way, most by the moments it is clear.
    k = int(soft * FPS)
    out = np.zeros(n)
    for i in range(n):
        j = np.arange(max(0, i - 2 * k), min(n, i + 2 * k + 1))
        g = sure[j] * np.exp(-0.5 * ((j - i) / k) ** 2)
        t = j - i
        mt, my = (g * t).sum() / g.sum(), (g * y[j]).sum() / g.sum()
        out[i] = my - mt * (g * (t - mt) * (y[j] - my)).sum() / (g * (t - mt) ** 2).sum()
    return out


def quat(m):
    return Matrix(np.array(m).tolist()).to_quaternion()


def times(a, b):
    """Turns one after the other, whole columns of them (w x y z)."""
    w, x, y, z = np.moveaxis(a, -1, 0)
    p, q, r, s = np.moveaxis(b, -1, 0)
    return np.stack([w * p - x * q - y * r - z * s, w * q + x * p + y * s - z * r, w * r - x * s + y * p + z * q, w * s + x * r - y * q + z * p], -1)


def turned(q, v):
    """Points `v` turned by `q`."""
    u = q[..., 1:]
    t = 2 * np.cross(u, v)
    return v + q[..., :1] * t + np.cross(u, t)


def back(q):
    return q * [1, -1, -1, -1]


class Take:
    """A recording as the file keeps it, frame by frame, still in Blender's axes: `T` the bones' turns, the hips, the
    ankles with how high the sole is off the floor (`up`), which way the knees look, how far each leg is stretched, from the
    left hand to the right one, and from the head to each hand."""

    def __init__(self, moves, name):
        P, Q = moves.raw(name)
        g = name[0]
        lean, clav, heel = moves.neutral[g]
        N = len(P)
        P0 = moves.raw(f"{g}_idle_neutral_01")[0]
        far = lambda a, b: float(np.linalg.norm(P0[0, IX[a]] - P0[0, IX[b]]))
        self.leg = far("L Thigh", "L Calf") + far("L Calf", "L Foot")
        self.wide = float(np.mean([abs(P0[0, IX[f"{q} Thigh"]] - P0[0, IX["Pelvis"]])[0] for q in "LR"]))
        T = np.zeros((N, len(TURNS), 4))
        chest = np.array(quat(STAND["Spine2"]))
        for k, o in enumerate(TURNS):
            r = OURS[o]
            if o.startswith("Clavicle"):
                q = o[-1]
                here = times(times(back(Q[:, IX["Spine2"]]), Q[:, IX[r]]), np.array(quat(clav[q]).inverted()))
                T[:, k] = times(times(chest, here), back(chest))
                continue
            C = STAND[r]
            if o in ("Spine", "Chest", "Neck", "Head"):
                c, d = math.cos(lean[r]), math.sin(lean[r])
                C = np.array([[1, 0, 0], [0, c, -d], [0, d, c]]) @ C
            T[:, k] = times(Q[:, IX[r]], np.array(quat(C).inverted()))
        # Half of what the hand turns round the forearm is the forearm's, as its two bones have it.
        for q in "LR":
            low, hand = TURNS.index("LowerArm" + q), TURNS.index("Hand" + q)
            d = times(back(T[:, low]), T[:, hand])
            d[d[:, 0] < 0] *= -1
            half = np.arctan2(-d[:, 3], d[:, 0])  # about straight down
            T[:, low] = times(T[:, low], np.stack([np.cos(half / 2), 0 * half, 0 * half, -np.sin(half / 2)], 1))
        self.T = T
        self.hips = P[:, IX["Pelvis"]].copy()
        self.ankle = np.stack([P[:, IX[f"{q} Foot"]] for q in "LR"], 1)
        self.up = np.zeros((N, 2))
        self.knee = np.zeros((N, 2, 3))
        self.long = np.zeros((N, 2))
        for j, q in enumerate("LR"):
            foot, toe = IX[f"{q} Foot"], IX[f"{q} Toe0"]
            low = np.minimum((P[:, foot] + turned(Q[:, foot], heel[q]))[:, 2], np.minimum(P[:, toe, 2], (P[:, toe] + turned(Q[:, toe], np.array([0.06, 0, 0])))[:, 2]))
            self.up[:, j] = np.maximum(0, low - np.percentile(low, 12))
            h, k, a = (P[:, IX[f"{q} {b}"]] for b in ("Thigh", "Calf", "Foot"))
            d = a - h
            self.long[:, j] = np.minimum(0.992, np.linalg.norm(d, axis=1) / self.leg)
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            out = (k - h) - d * ((k - h) * d).sum(1, keepdims=True)
            size = np.linalg.norm(out, axis=1, keepdims=True)
            ahead = turned(Q[:, IX[f"{q} Thigh"]], np.array([0.0, 1.0, 0.0]))
            pole = out / np.maximum(size, 1e-6) * np.minimum(1, size / 0.03) + ahead * 0.3
            self.knee[:, j] = pole / np.linalg.norm(pole, axis=1, keepdims=True)
        L, R, H = (P[:, IX[b]] for b in ("L Hand", "R Hand", "Head"))
        self.gap = R - L
        self.face = np.stack([L - H, R - H], 1)

    PLACES = ("hips", "ankle")
    WAYS = ("knee", "gap", "face")

    def at(self, frames):
        """The same at these moments of it (in its frames)."""
        out = object.__new__(Take)
        out.leg, out.wide = self.leg, self.wide
        i = np.clip(np.floor(frames).astype(int), 0, len(self.T) - 2)
        w = np.asarray(frames) - i
        for k, v in vars(self).items():
            if not isinstance(v, np.ndarray):
                continue
            m = w.reshape((-1,) + (1,) * (v.ndim - 1))
            setattr(out, k, between(v[i], v[i + 1], m) if k == "T" else v[i] * (1 - m) + v[i + 1] * m)
        return out

    def cut(self, a, b):
        return self.at(np.arange(a, b))

    def __len__(self):
        return len(self.T)

    def round(self, n, fade):
        """The first `n` frames going round: what comes after them melts into their beginning over `fade`."""
        assert len(self) >= n + fade
        out = self.cut(0, n)
        for k in range(fade):
            w = (k + 0.5) / fade
            w = w * w * (3 - 2 * w)
            for key, v in vars(out).items():
                if isinstance(v, np.ndarray):
                    own = getattr(self, key)
                    v[k] = between(own[n + k], own[k], w) if key == "T" else own[n + k] * (1 - w) + own[k] * w
        return out

    def rolled(self, by):
        for v in vars(self).values():
            if isinstance(v, np.ndarray):
                v[:] = np.roll(v, -by, 0)
        return self

    def moved(self, x, y, yaw):
        """All of it `yaw` further round the vertical, with (x, y) at the middle."""
        q = np.array([math.cos(yaw / 2), 0, 0, math.sin(yaw / 2)])
        for k in self.PLACES:
            v = getattr(self, k)
            v[..., 0] -= x
            v[..., 1] -= y
        for k in self.PLACES + self.WAYS:
            setattr(self, k, turned(q, getattr(self, k)))
        for k, o in enumerate(TURNS):
            if not o.startswith("Clavicle"):
                self.T[:, k] = times(q, self.T[:, k])
        return self

    def heading(self):
        """Which way the hips look, frame by frame (0: ahead, to its left: more)."""
        v = turned(self.T[:, 0], np.array([0.0, -1.0, 0.0]))
        return np.unwrap(np.arctan2(v[:, 0], -v[:, 1]))

    def reach(self):
        """How far the hands and the feet come from the middle of its place, most of the time (m)."""
        hands = [self.face[:, j, :2] for j in (0, 1)]
        head = self.hips[:, :2]  # (over the hips, near enough)
        d = [np.linalg.norm(head + h, axis=1) for h in hands] + [np.linalg.norm(self.ankle[:, j, :2], axis=1) + 0.12 for j in (0, 1)]
        return float(np.percentile(np.max(d, 0), 97))


def pose_of(t):
    """A row a frame to compare moments by: the joints that show, and how fast they go."""
    p = np.concatenate([t.hips[:, None], t.ankle * 1.6, t.face, t.gap[:, None], t.knee * 0.3], 1).reshape(len(t), -1)
    return np.concatenate([p, np.gradient(p, axis=0) * 2], 1)


def dance(moves, name, rate, beats, bars, free=None):
    whole = Take(moves, name)
    P = moves.raw(name)[0]
    b = beats * (np.arange(len(P)) / FPS * rate / 60 if free else clock(P, rate))
    first, last = math.ceil(b[0] * PER), math.floor(b[-1] * PER)
    at = np.interp(np.arange(first, last + 1) / PER, b, np.arange(len(P)))
    t = whole.at(at)
    n, fade = bars * BAR * PER, FADE * PER
    p = pose_of(t)
    # Not the stand it begins and ends in.
    starts = [a for a in range(len(t) - n - fade) if at[a] > 25 and at[a + n + fade - 1] < len(P) - 35]
    cost = [float(np.sqrt(((p[a:a + fade] - p[a + n:a + n + fade]) ** 2).sum(1)).mean()) for a in starts]
    a = starts[int(np.argmin(cost))]
    out = t.cut(a, a + n + fade).round(n, fade).rolled(-(first + a) % (BAR * PER))
    yaw = out.heading()
    out.moved(*out.hips[:, :2].mean(0), -math.atan2(np.sin(yaw).mean(), np.cos(yaw).mean()))
    speed = np.diff(at) * PER / FPS / (60 / 126)
    return out, f"{bars} bars, its ends {min(cost) * 100:.0f} cm apart, at {speed.min():.2f} to {speed.max():.2f} of the speed it had"


def claps(moves, name, a, b):
    """From clap to clap (the hands nearest each other), CLAP frames each; the one after them melts into the first."""
    t = Take(moves, name)
    d = np.linalg.norm(t.gap, axis=1)
    hits = [i for i in range(a - 1, len(d) - 3) if d[i] == d[i - 2:i + 3].min() and d[i] < 0.2]
    hits = hits[:sum(i <= b + 1 for i in hits) + 1]
    at = np.concatenate([np.linspace(i, j, CLAP, endpoint=False) for i, j in zip(hits, hits[1:])])
    out = t.at(at).round(len(at) - CLAP, CLAP)
    hits = hits[:-1]
    yaw = out.heading()
    out.moved(*out.hips[:, :2].mean(0), -math.atan2(np.sin(yaw).mean(), np.cos(yaw).mean()))
    return out, f"{len(hits) - 1} claps, the hands up to {d[hits[0]:hits[-1]].max():.2f} m apart"


def plain(moves, name, a, b):
    t = Take(moves, name)
    a, b = a or 0, b or (len(t) - 1) / FPS
    out = t.at(np.arange(a * FPS, b * FPS - 0.01, FPS / RATE))
    end = 0
    if "chair" in name:
        end = 0 if "stand_up" in name else -1  # sitting: that is where the chair is, and the way it looks
        yaw = out.heading()
        out.moved(*out.hips[end, :2], -yaw[end])
        yaw = out.heading()
        other = -1 - end
        return out, f"{len(out) / RATE:.1f} s, stands {out.hips[other, 0]:.2f} m to the left, {-out.hips[other, 1]:.2f} ahead, turned {math.degrees(yaw[other] - yaw[end]):.0f}, hips {out.hips[end, 2]:.2f} to {out.hips[other, 2]:.2f}"
    yaw = out.heading()
    out.moved(*out.hips[:, :2].mean(0), -math.atan2(np.sin(yaw).mean(), np.cos(yaw).mean()))
    return out, f"{len(out) / RATE:.1f} s"


def three(v):
    """Blender's axes (ahead: -y, up: z) to the game's (ahead: z, up: y)."""
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def packed(q):
    """A turn in 32 bits: the three smallest of its four numbers, ten bits each, and which one is left out."""
    q = q / np.linalg.norm(q, axis=-1, keepdims=True)
    big = np.abs(q).argmax(-1)
    q = q * np.where(np.take_along_axis(q, big[..., None], -1) < 0, -1, 1)
    out = big.astype(np.uint32) << 30
    slot = np.zeros(big.shape, int)
    for i in range(4):
        here = big != i
        v = np.clip(np.round((q[..., i] * math.sqrt(2) * 0.5 + 0.5) * 1023), 0, 1023).astype(np.uint32)
        out |= np.where(here, v << (20 - 10 * slot).astype(np.uint32), 0).astype(np.uint32)
        slot += here
    return out


def short(v):
    """Metres as tenths of a millimetre."""
    return np.clip(np.round(v * 10000), -32767, 32767).astype("<i2")


def rows(t):
    """STRIDE bytes a frame, as web/src/world/dances.ts reads them."""
    n = len(t)
    q = np.concatenate([t.T[..., :1], three(t.T[..., 1:])], -1)
    ankle = three(t.ankle)
    ankle[..., 1] = t.up
    parts = [
        packed(q).astype("<u4").reshape(n, -1),
        short(three(t.hips)), short(ankle).reshape(n, -1),
        np.round(three(t.knee) * 127).astype("<i1").reshape(n, -1), np.round(t.long * 255).astype("<u1"),
        short(three(t.gap)), short(three(t.face)).reshape(n, -1),
    ]
    out = np.concatenate([np.ascontiguousarray(p).view(np.uint8).reshape(n, -1) for p in parts], 1)
    assert out.shape == (n, STRIDE), out.shape
    return out


def main():
    moves = Moves(None)
    clips, data, at = [], [], 0

    def add(name, kind, made):
        nonlocal at
        t, said = made
        r = rows(t)
        clips.append(dict(name=name, kind=kind, at=at, n=len(t), leg=round(t.leg, 4), wide=round(t.wide, 4), reach=round(t.reach(), 2)))
        data.append(r)
        at += len(t)
        print(f"{name:9s} {len(t):4d} frames, reaches {t.reach():.2f} m: {said}")

    for name, args in DANCES.items():
        add(name, "beat", dance(moves, *args))
    for name, args in CLAPS.items():
        add(name, "clap", claps(moves, *args))
    for name, args in PLAIN.items():
        add(name, "time", plain(moves, *args))
    head = json.dumps(dict(per=PER, bar=BAR, rate=RATE, clap=CLAP, stride=STRIDE, clips=clips), separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    body = np.concatenate(data).tobytes()
    with open(OUT, "wb") as f:
        f.write(b"DANS" + struct.pack("<I", len(head)) + head + body)
    print(f"{os.path.relpath(OUT, os.path.join(HERE, '..'))}: {len(clips)} clips, {at} frames, {os.path.getsize(OUT) / 1024:.0f} KB")


main()
