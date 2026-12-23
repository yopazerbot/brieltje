"""How Santa stands about, laughs, talks, waves and sits: recordings of real people (tools/recorded.py) on his own skeleton.

tools/santa.py calls this for his clips; `V` is the villagers' tool as that one borrows it. What is his own is laid over a
recording: he rubs his hands against the cold, he holds his belly as he laughs, he waves from the sleigh's seat. His arms
hang a little further out than other people's, round the belly and the thick coat.

splice() puts his clips into a santa.glb that is there already, the reindeer and the sleigh untouched, so his movement can
change without the deer's source file (tools/santa.py: "moves").
"""
import math

from mathutils import Quaternion, Vector

SIDES = (("L", 1), ("R", -1))
OUT = 9.0  # degrees his arms hang further out


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def held(t, a, b, c, d):
    """0, then up from `a` to `b` s, 1, then down from `c` to `d`."""
    return ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)))


def clips(B, V, front):
    """name -> (frames, pose(t)). `front`: how far his coat stands out before the hips (m)."""
    M, n, J = V["recorded_moves"](), B.n, B.j
    s9 = B.H / 1.79
    out = {}

    def add(name, clip, arms=None, **more):
        T = V["even"](clip.seconds)
        f, _ = M.fit(B, clip, "m", V["Pose"], arms=arms and (lambda p, u, D: arms(p, u * T, D)), out=OUT, **more)
        out[name] = (round(T * V["FPS"]), lambda t, f=f, T=T: f(t / T))

    def hands(place):
        """The arms as recorded, drawn to where `place(t, side)` wants the wrist: how much, the place from the hips, the way the hand points."""
        def arms(p, t, D):
            for b, q in D.items():
                p.abs[n(b)] = q
            _, G = V["solve"](B, p)
            hips = G[n("Hips")]
            for s, sg in SIDES:
                w, at, into = place(t, sg)
                if w <= 0:
                    continue
                wrist, elbow, shoulder = G[n("LowerArm" + s)] @ J["Hand" + s], G[n("LowerArm" + s)] @ J["LowerArm" + s], G[n("UpperArm" + s)] @ J["UpperArm" + s]
                to = wrist.lerp(hips @ (J["Hips"] + at), w)
                rest = (J["HandTip" + s] - J["Hand" + s]).normalized()
                p.abs[n("Hand" + s)] = p.abs[n("Hand" + s)].slerp(hips.to_quaternion() @ rest.rotation_difference(into.normalized()), w)
                p.ik[n("UpperArm" + s)] = (to, (elbow - shoulder).normalized().lerp(Vector((sg * 0.8, 0.5, -0.35)), w), n("LowerArm" + s), n("Hand" + s))
        return arms

    def rubbing(t, sg):
        rub = 0.028 * math.sin(2 * math.pi * 2.2 * t) * sg  # one hand up as the other goes down
        return held(t, 1.2, 2.0, 5.6, 6.5), Vector((sg * 0.075, -front - 0.07 + rub, 0.3)) * s9, Vector((-sg * 0.35, -0.8, 0.5))

    def belly(t, sg):
        return held(t, 0.0, 0.45, 2.9, 3.6), Vector((sg * 0.17, -front - 0.015, 0.13)) * s9, Vector((-sg * 0.95, -0.12, -0.2))

    def waving(p, t, D):
        for b, q in D.items():
            if b[-1] == "L":
                p.abs[n(b)] = q
        a = 2 * math.pi * waves * t / sit.seconds
        slow = 0.75 + 0.25 * math.sin(2 * math.pi * 3 * t / sit.seconds)  # not every wave as wide
        p.rel[n("ClavicleR")] = V["euler"](roll=12)
        p.rel[n("UpperArmR")] = V["euler"](pitch=-30, roll=95 + 4 * math.sin(a - 0.5))
        p.rel[n("LowerArmR")] = V["euler"](pitch=-12, roll=62 + 24 * slow * math.sin(a))
        p.rel[n("HandR")] = V["euler"](roll=8 + 12 * slow * math.sin(a - 0.6), pitch=-6)
        # The palm to those below: the hand turned about itself, the forearm half as far.
        _, G = V["solve"](B, p)
        low, hand = G[n("LowerArmR")].to_quaternion(), G[n("HandR")].to_quaternion()
        ax = (hand @ (J["HandTipR"] - J["HandR"])).normalized()
        palm, to = hand @ Vector((1, 0, 0)), Vector((0.0, -1.0, -0.1))
        palm, to = (palm - ax * palm.dot(ax)).normalized(), (to - ax * to.dot(ax)).normalized()
        turn = math.atan2(palm.cross(to).dot(ax), palm.dot(to))
        fore = (low @ (J["HandR"] - J["LowerArmR"])).normalized()
        for b, q in (("LowerArmR", Quaternion(fore, turn / 2) @ low), ("HandR", Quaternion(ax, turn) @ hand)):
            p.rel.pop(n(b))
            p.abs[n(b)] = q

    add("Idle", M.join(("m_idle_neutral_02", 1.0, 8.0), ("m_idle_look_around_01", 0.2, 3.7)), hands(rubbing))
    add("Idle2", M.join(("m_idle_neutral_01", 0.5, 7.0), ("m_idle_look_around_02", 0.2, 3.5)))
    add("Wave", M.whole("m_wave_01"))
    add("Talk", M.join(("m_gestic_talk_excited_01", 1.0, 11.0), ("m_gestic_talk_relaxed_01", 1.0, 11.0)))
    add("Laugh", M.whole("m_gestic_laugh_loud", 0.0, 3.6), hands(belly))
    seat = V["SEAT_H"] + 0.07 * s9
    sit = M.whole("m_sit_chair_breathe_01")
    waves = round(sit.seconds / 0.62)
    add("Sit", M.whole("m_sit_chair_idle_look_around"), seat=seat)
    add("SitWave", sit, waving, seat=seat)
    return out


def splice(j, bin_, new, nbin, prefix="santa_"):
    """The GLB (j, bin_) with its `prefix` clips taken out and those of (new, nbin) put in; what nothing uses is dropped."""
    names = {nd.get("name"): i for i, nd in enumerate(j["nodes"])}
    for nd in new["nodes"]:  # the same skeleton, or his other figures would come apart
        if nd.get("name", "").startswith(prefix) and nd["name"] in names and "mesh" not in nd:
            here = j["nodes"][names[nd["name"]]]
            for k in ("translation", "rotation"):
                a, b = here.get(k), nd.get(k)
                assert (a is None) == (b is None) and (a is None or max(abs(x - y) for x, y in zip(a, b)) < 2e-3), (nd["name"], k, a, b)
    blob, views, seen = bytearray(), [], {}

    def view(src, data, i, tag):
        if (tag, i) not in seen:
            v = dict(src["bufferViews"][i])
            o = v.get("byteOffset", 0)
            blob.extend(b"\0" * (-len(blob) % 4))
            v.update(buffer=0, byteOffset=len(blob))
            blob.extend(data[o:o + v["byteLength"]])
            views.append(v)
            seen[tag, i] = len(views) - 1
        return seen[tag, i]

    accessors, at = [], {}

    def accessor(src, data, i, tag):
        if (tag, i) not in at:
            a = dict(src["accessors"][i])
            a["bufferView"] = view(src, data, a["bufferView"], tag)
            accessors.append(a)
            at[tag, i] = len(accessors) - 1
        return at[tag, i]

    for m in j["meshes"]:
        for pr in m["primitives"]:
            pr["attributes"] = {k: accessor(j, bin_, i, 0) for k, i in pr["attributes"].items()}
            pr["indices"] = accessor(j, bin_, pr["indices"], 0)
    for sk in j["skins"]:
        sk["inverseBindMatrices"] = accessor(j, bin_, sk["inverseBindMatrices"], 0)
    for im in j.get("images", []):
        im["bufferView"] = view(j, bin_, im["bufferView"], 0)
    kept = [a for a in j["animations"] if not a["name"].startswith(prefix)]
    for a in kept:
        for s in a["samplers"]:
            s["input"], s["output"] = accessor(j, bin_, s["input"], 0), accessor(j, bin_, s["output"], 0)
    fresh = [a for a in new["animations"] if a["name"].startswith(prefix)]
    for a in fresh:
        for s in a["samplers"]:
            s["input"], s["output"] = accessor(new, nbin, s["input"], 1), accessor(new, nbin, s["output"], 1)
        for c in a["channels"]:
            c["target"]["node"] = names[new["nodes"][c["target"]["node"]]["name"]]
    j["animations"] = kept + fresh
    j["accessors"], j["bufferViews"] = accessors, views
    j["buffers"] = [{"byteLength": len(blob)}]
    return j, bytes(blob)
