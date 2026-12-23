"""Recorded footsteps and gunshots for the game (web/src/recordings.ts), cut from two CC0 packs into one small file each.

  python tools/sounds.py <steps folder> <shots folder>

The packs stay out of the repository (credited in docs/CREDITS.md): "Fantozzi's Footsteps" (Fantozzi-footsteps/flac) and
the "Free Firearm Sound Library" (Prepared SFX Library), both CC0, from opengameart.org.

Every take is found by its onset, made mono, freed of rumble under 35 Hz and set to the same peak. A gun heard from a
metre away is a click with nothing after it: a microphone's truth, but thin. So the quiet part after the crack is lifted
(LIFT: the share of its distance to the peak, in dB, that is taken away), as sound designers do. Each gun has takes from
close by and from further off, with the echo of the land in them; the game mixes the two by the distance.

Out: web/src/sounds/steps.mp3 and shots.mp3, and web/src/data/recordings.json with where each take begins (s) and how
long it is. An mp3 decoder may add a few hundredths of a second in front: `mark` is where the first take's own first
loud sample must be, so the game can tell by how much everything has moved.
"""
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "..", "web", "src")
RATE = 44100
LEAD, GAP = 0.1, 0.06  # s of silence before the first take, and between takes
MARK = 0.25            # the first sample this loud marks the first take
STEPS = {"earth": "Sand", "stone": "Stone"}
# Per gun: the close and the distant recording, the takes used of each, and how long they ring (s).
SHOTS = {
    "pistol": ("Walther PPQ/X_39P.wav", (0, 1), 0.5, "Walther PPQ/X_31P.wav", (0, 1), 1.1),
    "rifle": ("AR-15/D_32P.wav", (0, 1), 0.45, "AR-15/D_24P.wav", (0, 1), 1.0),
    "shotgun": ("Nova/O_21P.wav", (0, 1), 0.7, "Nova/O_17P.wav", (0, 1), 1.4),
    "sniper": ("Mosin Nagant/M_21P.wav", (0, 2), 0.8, "Mosin Nagant/M_26P.wav", (0, 1), 1.8),
}
LIFT = {"near": 0.58, "far": 0.34}


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-"], capture_output=True, stdin=subprocess.DEVNULL, check=True).stdout
    a = np.frombuffer(raw, np.float32).astype(float)
    F = np.fft.rfft(a)
    f = np.fft.rfftfreq(len(a), 1 / RATE)
    return np.fft.irfft(F * np.clip((f - 20) / 15, 0, 1), len(a))


def onsets(a, apart=1.5):
    """Where each shot begins: the first sample over a quarter of the peak, `apart` s from the one before."""
    loud = np.nonzero(np.abs(a) > 0.25 * np.abs(a).max())[0]
    out = []
    for i in loud:
        if not out or i - last > apart * RATE:
            out.append(int(i))
        last = i
    return out


def take(a, at, seconds, lift=0.0, fade=0.3):
    """`seconds` from just before sample `at`, its quiet part lifted, faded out over its last `fade`, at full peak."""
    i = max(0, at - int(0.0015 * RATE))
    x = a[i:i + int(seconds * RATE)].copy()
    if lift:
        env = np.abs(x)
        k = np.exp(-1 / (0.012 * RATE))  # falls over 12 ms, rises at once
        for n in range(1, len(env)):
            env[n] = max(env[n], env[n - 1] * k)
        x *= np.maximum(env / env.max(), 10 ** (-50 / 20)) ** -lift
    n = int(len(x) * fade)
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    m = int(0.001 * RATE)
    x[:m] *= np.linspace(0, 1, m)
    return x / np.abs(x).max() * 0.89


def bank(name, groups, kbps):
    """The takes one after another in one mp3; the table of where they are."""
    out, table, mark = [np.zeros(int(LEAD * RATE))], {}, None
    at = len(out[0])
    for key, takes in groups:
        for x in takes:
            if mark is None:
                mark = (at + int(np.nonzero(np.abs(x) > MARK)[0][0])) / RATE
            table.setdefault(key, []).append([round(at / RATE, 4), round(len(x) / RATE, 4)])
            gap = np.zeros(int(GAP * RATE))
            out += [x, gap]
            at += len(x) + len(gap)
    path = os.path.join(WEB, "sounds", name + ".mp3")
    pcm = np.concatenate(out).astype(np.float32).tobytes()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", f"{kbps}k", path], input=pcm, check=True)
    print(f"{name}: {at / RATE:.1f} s, {os.path.getsize(path) / 1024:.0f} KB, " + ", ".join(f"{k} {len(v)}" for k, v in table.items()))
    return {"mark": round(mark, 4), "takes": table}


def main(steps, shots):
    os.makedirs(os.path.join(WEB, "sounds"), exist_ok=True)
    groups = []
    for key, theirs in STEPS.items():
        takes = []
        for n in "123":
            for side in "LR":  # left and right in turn
                a = read(os.path.join(steps, f"Fantozzi-{theirs}{side}{n}.flac"))
                first = int(np.nonzero(np.abs(a) > 0.04 * np.abs(a).max())[0][0])
                takes.append(take(a, first, len(a) / RATE, 0.0, 0.25))
        groups.append((key, takes))
    out = {"steps": bank("steps", groups, 96)}
    groups = []
    for gun, (near, n_ids, n_len, far, f_ids, f_len) in SHOTS.items():
        for kind, file, ids, seconds in (("near", near, n_ids, n_len), ("far", far, f_ids, f_len)):
            a = read(os.path.join(shots, file))
            at = onsets(a)
            groups.append((f"{gun} {kind}", [take(a, at[i], seconds, LIFT[kind], 0.5) for i in ids]))
    out["shots"] = bank("shots", groups, 112)
    with open(os.path.join(WEB, "data", "recordings.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
