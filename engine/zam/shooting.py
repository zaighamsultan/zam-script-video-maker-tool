"""The shooting script: every shot of the video with its time, its frames, its words, what is seen, camera, VFX and SFX.

It is counted from the same plan and the same sound layers the video is made of, so it cannot say anything else than the video shows.
Before the voice exists the times are an estimate; when the video is ready the file is written again with the real ones.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from . import auto, config, deliver, editor, grading, matching, pipeline, prompts, sound
from .models import Script, Word

FILE = "shooting-script.json"
CAMERA = {"in": "slow push in", "out": "slow pull back", "left": "slow slide to the left", "right": "slow slide to the right"}
JOIN = {
    "light": "a bright round light opens and the next scene is inside it", "crack": "a crack breaks open and the next scene is behind it",
    "door": "it opens like a door and the camera goes through", "burn": "the picture burns through from its middle",
    "follow": "the camera keeps moving the same way, the next scene slides in with a soft motion blur",
    "rise": "the camera tilts up and comes down in the next scene", "back": "the camera pulls back until this scene is small and far away",
    "match": "the shape stays in its place while the world around it changes", "pass": "the old scene sweeps past close to the lens",
}
# kind: (until the first item, an item, the last item, camera (one for all, or for each of the three), VFX); {x} = the name of the item, {text} = the text of the scene
SEEN = {
    "network": ("a wide hall, {text} shining above", "{x}: at work with their own tools; a beam of light from {text} reaches them",
                "dozens more people are joined by light at once, {x} stands in the middle", ("at eye level before the first person", "slides on to {x}", "rises straight up, FROM THE TOP: everyone is seen from high above"), "light beams, soft glow, floating dust"),
    "generations": ("an old wooden workshop in warm window light", "{x} stands on the bench and starts to build the next one",
                    "{x}: the biggest and best machine is finished", ("close on the bench", "close, slides along the bench and pulls back as the machine grows", "pulls back until the whole machine is seen"), "welding sparks, glow, floating dust"),
    "window": ("a quiet room with a window", "{x}: the years rush by outside while the room stays still",
               "{x}: the same change again, now in a moment", "slow push toward the window", "time lapse outside, light moving over the room"),
    "compress": ("a workshop table", "{x} stands there big and heavy", "it is pressed together into {x}", "push in", "stone breaks, dust"),
    "collapse": ("an office", "{x} fall, papers fly", "towers of coins topple: {x}", "slow slide", "falling pieces with real weight, dust"),
    "history": ("a stone road in low sunlight", "{x} stands by the road and starts to move", "{x} in big stone letters, it cracks open", "flies along the road", "fire, smoke, dust"),
    "evolution": ("a road through time, {text}", "{x}: the real picture of this age stands up by the road", "{x}: today, in full colour", "flies forward along the road", "days and nights race past"),
    "monument": ("an open plain under a real sky", "stone blocks fall into place: {x}", "the word {text} stands complete: {x}", "low, slow circle", "stones with weight, rising dust"),
    "paths": ("a traveller where the road divides", "sunlight falls on the path {x}, its gate opens", "sunlight falls on the last path {x}", "slow push in", "sun rays, dust"),
    "door": ("a closed old door", "{x}", "the door opens into light: {text}", "push in to the door", "light through the gap, dust"),
    "travel": ("the road moves under a real sky", "the sign {x} comes by", "the sign {x} comes by", "travels along", "motion blur at the sides, dust"),
    "crowd": ("one person alone", "{x}", "a crowd as far as the eye sees: {x}", "pull back", "depth haze"),
}


def _spoken_size(word: str) -> int:
    """How long a word takes to say, in letters: 2027 is "two thousand twenty seven"."""
    n = "".join(c for c in word if c.isdigit())
    return max(2, len(word)) if not n else {1: 4, 2: 6, 3: 11}.get(len(n), 11 if n.endswith("000") else 22)


def estimate(script: Script) -> dict:
    """A timeline without a voice: the words share the usual time of a scene, with the pauses the engine makes for big pictures."""
    fps, at, scenes = config.FPS, 0, []
    for s in script.scenes:
        tokens = s.narration.split()
        size = [_spoken_size(t) + 1 for t in tokens]
        talk = max(len(tokens) / (2.3 if script.language == "ur" else 2.5), sum(size) / 14)
        words, t = [], 0.0
        for token, n in zip(tokens, size):
            words.append(Word(token, round(t, 3), round(t + talk * n / sum(size), 3), token))
            t += talk * n / sum(size)
        m = s.motions()
        if len(m) > 1 and m[0]["kind"] == "sun":
            nxt = next((w for w in words if w.start > 0 and pipeline._starts_with(w, m[1].get("start", ""))), None)
            if nxt and nxt.start < auto.SUN_SECONDS:
                first, gap = words[0], auto.SUN_SECONDS - nxt.start
                words = [w if w is first else Word(w.text, w.start + gap, w.end + gap, w.raw) for w in words]
                talk += gap
        secs = talk + pipeline.PAD
        if m and m[-1]["kind"] == "own":
            start = auto.motion_starts(m, _dicts(words), secs)[-1] or 0.0
            secs += max(auto.OWN_SECONDS - (secs - start), auto.OWN_AFTER if s is script.scenes[-1] else 0.0, 0.0)
        frames = round(secs * fps)
        scenes.append({"id": s.id, "from": at, "durationInFrames": frames, "words": _dicts(words)})
        at += frames
    return {"fps": fps, "durationInFrames": at, "scenes": scenes}


def _dicts(words: list[Word]) -> list[dict]:
    return [{"text": w.text, "raw": w.raw, "start": w.start, "end": w.end} for w in words]


def layers(script: Script, timeline: dict) -> list[dict]:
    """The scenes and sounds as they will be laid; the sounds of an own scene are chosen here and used when it is built."""
    out = auto.motion_layers(script, timeline) + auto.card_layers(script, timeline, script.options.get("card_look") or auto.pick_card_look())
    for o in [o for o in out if o.get("motion") == "own"]:
        n = len(o["items"])
        out += [{"type": "sfx", "src": f"sfx:{auto.MOTION_SFX['own'][i == n - 1]}", "anchorScene": o["anchorScene"], "offset": o["offset"] + it["at"]}
                for i, it in enumerate(o["items"])]
    out += auto.nature_layers(script, timeline)
    return out + auto.join_layers(script, timeline, out)


def _phases(o: dict, end: float) -> list[dict]:
    """One crafted scene or row of real clips, cut at the moments when something new happens in it."""
    a, items, kind = o["offset"], o["items"], o["motion"]
    if kind == "sun":
        out, down = a + items[0]["at"], a + items[-1]["at"]
        crack = out + (down - out) * 0.52
        return [{"at": a, "see": f"the burning Sun fills the screen; {o['text']} in glowing rock comes out of it", "camera": f"close on the Sun, {o['text']} comes straight at the camera", "vfx": "solar fire, sparks, heat glow"},
                {"at": crack, "see": f"{o['text']} hits a stone slab and breaks it", "camera": f"falls down together with {o['text']}", "vfx": "the slab cracks, stone pieces fly"},
                {"at": down, "see": f"{o['text']} lands on the ground and stands there", "camera": "low above the ground, one shake at the hit, then slowly closer", "vfx": "rising dust, falling pieces, cooling lava"}]
    if kind in ("footage", "tv", "compare"):
        return [{"at": a if i == 0 else a + it["at"] - 0.12, "see": f"real picture, whole screen: {it['label']}", "text": it["label"],
                 "camera": "moves inside the picture", "vfx": "none, only the colour grade and light grain"} for i, it in enumerate(items)]
    if kind == "own":
        told = re.split(r"(?<=[.!?])\s+", o["text"].strip())
        marks = [{"at": a, "camera": "one flight through the scene, as described", "vfx": "3D scene made only for this sentence"}]
        for it in items:
            if it["at"] > 0.6:
                marks.append({"at": a + it["at"], "camera": "goes on without a cut", "vfx": "3D scene made only for this sentence"})
            marks[-1]["text"] = " · ".join(x for x in (marks[-1].get("text"), it["label"]) if x)
        for i, m in enumerate(marks):  # the description is told in order, its sentences shared out over the moments
            part = told[len(told) * i // len(marks):len(told) * (i + 1) // len(marks)] if len(told) >= len(marks) else told[i:i + 1]
            m["see"] = " ".join(part) or f"the same scene goes on: {m.get('text') or told[-1]}"
        return marks
    start, each, last, cam, vfx = SEEN.get(kind, ("", "{x}", "{x}", "slow push in", "dust, soft light"))
    first, on, final = cam if isinstance(cam, tuple) else (cam, cam, cam)
    fill = lambda s, x="": s.replace("{x}", x).replace("{text}", o.get("text") or "")  # noqa: E731
    out = [{"at": a, "see": fill(start), "camera": first, "vfx": vfx}] if start and items and items[0]["at"] > 0.6 else []
    for i, it in enumerate(items):
        see = fill(last if i == len(items) - 1 else each, it["label"])
        out.append({"at": a + it["at"] if out else a, "see": see, "text": it["label"], "camera": fill(final if i == len(items) - 1 else on, it["label"]), "vfx": vfx})
    return [p for p in out if p["at"] < end - 0.05]


def shots(script: Script, timeline: dict, overlays: list[dict]) -> list[dict]:
    """[{scene, start, end (seconds of the whole video), voice, see, text, camera, vfx, sfx}] without a hole from the first frame to the last."""
    fps, out = timeline["fps"], []
    for s, tl in zip(script.scenes, timeline["scenes"]):
        zero, secs, words = tl["from"] / fps, tl["durationInFrames"] / fps, tl.get("words") or []
        mine = [o for o in overlays if o.get("anchorScene") == s.id and not o.get("hidden")]
        plan = auto.motion_plan(s.motions(), words, secs)
        gaps = pipeline.open_gaps(plan, secs)
        rows = []
        for n, o in enumerate(o for o in mine if o.get("type") == "motion"):
            real = o["motion"] in ("footage", "tv", "compare")
            search = {it["label"]: it.get("image") or it["label"] for m in s.motions() if m["kind"] == o["motion"] for it in m.get("items") or []} if real else {}
            rows += [{**p, **({"clip": search[p["text"]]} if p.get("text") in search else {}), "key": f"{n} {o['motion']} {i}", "real": real} for i, p in enumerate(_phases(o, min(secs, o["offset"] + o["duration"])))]
        if gaps and s.beats:
            spoken = [Word(w["text"], w["start"], w.get("end", w["start"]), w.get("raw", "")) for w in words]
            planned = pipeline.beat_shots(secs, spoken, s.beats)
            names = {b["show"]: b.get("label", "") for b in s.beats}
            at_word = {b["show"]: b["word"] for b in s.beats}
            seen = pipeline.seen_shots(planned, gaps, s.beats[0]["show"])
            if gaps[0][0] < 0.05 or not seen:
                seen = [(gaps[0][0], s.beats[0]["show"]), *seen]
            for at, show in seen:
                rows.append({"at": at, "see": f"real clip, whole screen: {show or s.beats[0]['show']}", "text": names.get(show, ""), "key": f"clip {at_word.get(show, '')}", "real": True, "clip": show or s.beats[0]["show"],
                             "camera": CAMERA.get(s.bridge.get("camera", ""), "slow push in"), "vfx": "none, only the colour grade and light grain"})
        rows.sort(key=lambda r: r["at"])
        rows = [r for i, r in enumerate(rows) if i + 1 == len(rows) or rows[i + 1]["at"] - r["at"] > 0.15] or [{"at": 0.0, "see": "real clip, whole screen", "camera": "slow push in", "vfx": "none", "key": "clip", "real": True}]
        rows[0]["at"] = 0.0
        for i, r in enumerate(rows):
            a, b = r["at"], rows[i + 1]["at"] if i + 1 < len(rows) else secs
            heard = [w["text"] for w in words if a - 0.02 <= w["start"] < b - 0.02]
            sfx = sorted((max(a, o["offset"]), _sound(o)) for o in mine
                         if o.get("type") == "sfx" and (a - 0.2 <= o["offset"] < b - 0.2 or i + 1 == len(rows) and o["offset"] >= b - 0.2))
            cards = [f"{o['text']}" for o in mine if o.get("type") == "card" and a <= o["offset"] < b]
            told = next((p for p in script.options.get("pictures") or [] if p["scene"] == s.id and p["key"] == r["key"]), {})
            out.append({**r, "drawn": r["see"], "see": told.get("see") or r["see"], "moves": r["camera"], "camera": told.get("camera") or r["camera"], "broll": told.get("broll", ""), "scene": s.id, "start": zero + a, "end": zero + b, "voice": " ".join(heard), "text": " · ".join(x for x in (r.get("text", ""), *cards) if x),
                        "sfx": [(zero + t, name) for t, name in sfx]})
        if s.on_screen_text and rows:
            out[-len(rows)]["text"] = s.on_screen_text
    return out


def _sound(o: dict) -> str:
    name = o["src"].removeprefix("sfx:")
    return "Fire crackle (file: Old radio)" if name == "crackle" else sound.label(name)


def _clock(t: float) -> str:
    return f"{int(t // 60)}:{t % 60:04.1f}"


def numbers(rows: list[dict]) -> list[str]:
    count: dict[int, int] = {}
    out = []
    for r in rows:
        count[r["scene"]] = count.get(r["scene"], 0) + 1
        out.append(f"{r['scene']}.{count[r['scene']]}")
    return out


def _clip(r: dict, files: dict[str, str]) -> dict:
    """Which real clip belongs to this shot, where it lies, and whether it is in the video or waits for the editor."""
    want = r.get("clip") or r.get("text", "") if r["real"] else r["broll"]
    if not want:
        return {}
    file, pick = files.get(want.lower()), matching.picks.get(want)
    if pick == "" or files and not file and not r["real"]:
        return {"clip": want, "use": "no fitting clip was found"}
    return {"clip": want, **({"look at it": matching.picks[want + matching.PAGE]} if matching.picks.get(want + matching.PAGE) else {}), "folder" if not file else "file": file or f"{deliver.CLIPS}/Scene {r['scene']:02d}",
            "use": "on the screen in this shot" if r["real"] else "extra clip for your own edit in DaVinci"}


def to_dict(script: Script, timeline: dict, overlays: list[dict], real: bool, files: dict[str, str] | None = None) -> dict:
    """Everything in its order, to be read by a person: the story first, then its scenes, then the shots of each scene."""
    fps, rows = timeline["fps"], shots(script, timeline, overlays)
    grade, tale = script.options.get("grade") or {}, script.options.get("story") or {}
    bed = [sound.label(o["src"].removeprefix("sfx:")) for o in overlays if o.get("type") == "sfx" and o["src"].startswith("sfx:amb_")]
    out: dict = {"video": script.title, "length": f"{timeline['durationInFrames'] / fps:.1f} seconds, {timeline['durationInFrames']} frames, {fps} frames per second",
                 "times": "of the finished video" if real else "an estimate until the voice is made; then this file is written again"}
    if tale:
        out["story"] = {"in one sentence": tale["line"], **({"order": tale["life"]} if tale.get("life") else {}), "what we follow": tale.get("thread", ""),
                        "flow chart": {f"{s.id}. {s.bridge.get('stage') or s.bridge.get('step', '')}": {p["step"]: p["inside"] for p in s.bridge.get("steps", [])} for s in script.scenes}}
    if script.options.get("pictures"):
        out.setdefault("story", {})["what the pictures tell, read in one go"] = " ".join(dict.fromkeys(r["see"] for r in rows))
    out["whole video"] = {"colour": f"{grading.LOOKS[grade.get('look', 'none')][0]}, light film grain, every picture on the whole screen",
                          "captions": "one line at the bottom, a border round the word that is spoken", "sound under everything": f"{', '.join(bed) or 'none'} (very quiet)"}
    made = prompts.clips(script, rows, numbers(rows))
    if made:
        out["make it with AI"] = {"tool": "any image or video generator", "the same text for copy and paste": f"{deliver.SCRIPT}/{prompts.FILE}",
                                  "master prompt, the whole film": prompts.master(script, made),
                                  "reference images, made first": {x["name"]: x["image"] for x in script.options["prompts"]["things"]},
                                  "look of every clip": script.options["prompts"]["look"], "keep out": prompts.KEEP_OUT}
    out["scenes"] = []
    for n, s in enumerate(script.scenes):
        mine = [r for r in rows if r["scene"] == s.id]
        scene = {"scene": s.id, "title": s.bridge.get("stage", ""), "time": f"{_clock(mine[0]['start'])} - {_clock(mine[-1]['end'])}", "voice": s.narration,
                 "understood without sound": s.bridge.get("silent", ""), "shots": []}
        for k, r in enumerate(mine, 1):
            scene["shots"].append({
                "shot": f"{s.id}.{k}", "time": f"{_clock(r['start'])} - {_clock(r['end'])}", "frames": f"{round(r['start'] * fps)} - {round(r['end'] * fps) - 1}",
                "voice": r["voice"] or "(silence)", "you see": r["see"], "text on screen": r["text"], "camera": r["camera"], "vfx": r["vfx"],
                **({"how it is made": r["drawn"]} if r["see"] != r["drawn"] and not r["real"] else {}), "b-roll": _clip(r, files or {}),
                "sfx": [f"{name} at {_clock(t)} (frame {round(t * fps)})" for t, name in r["sfx"]]})
        scene["ai prompts"] = [{"clip": c["clip"], "shots": c["shots"], "time in the video": f"{_clock(c['start'])} - {_clock(c['end'])}", "generate": f"{c['seconds']} seconds, {c['shape']}",
                                "reference images": c["uses"], "start image": c["image"], "video prompt": c["video"], "end image": c["last"]} for c in made if c["scene"] == s.id]
        if n + 1 < len(script.scenes):
            scene["goes to the next scene"] = f"{JOIN.get(s.bridge.get('opens', ''), 'the camera flies on into the next scene')}. {s.bridge.get('link', '')}".strip()
        out["scenes"].append({k: v for k, v in scene.items() if v})
    return out


def simple(script: Script, rows: list[dict]) -> str:
    """The script as a person reads it: scene by scene the voice, and for every shot its seconds, what is seen and what the camera does."""
    clock = _clock if rows[-1]["end"] >= 60 else lambda t: f"{t:.1f}"
    span = lambda a, b: f"{clock(a)}-{clock(b)}" + ("s" if clock is not _clock else "")  # noqa: E731
    out = [script.title, f"{len(script.scenes)} scenes, about {rows[-1]['end']:.0f} seconds"]
    for s in script.scenes:
        mine = [r for r in rows if r["scene"] == s.id]
        clips = [(k, r.get("clip") or r.get("text", "") if r["real"] else r["broll"], r["real"]) for k, r in enumerate(mine, 1)]
        clips = [f"{k}. {name}{' (in the video)' if real else ''}" for k, name, real in clips if name and matching.picks.get(name) != ""]
        words = list(dict.fromkeys(r["text"] for r in mine if r["text"]))
        sounds = list(dict.fromkeys(name.split(" (")[0] for r in mine for _, name in r["sfx"]))
        out += ["", "", f"[SCENE {s.id} | {(s.bridge.get('step') or 'scene').upper()}]  {s.bridge.get('stage', '')}   ({span(mine[0]['start'], mine[-1]['end'])})",
                "", f"Voice: {s.narration}", "", "Visual:"]
        for k, r in enumerate(mine, 1):
            heard = r["voice"].strip(" .,")
            out += [f"  {k}. {span(r['start'], r['end'])}  " + (f"\"{heard}\"" if heard else "(pause)"), f"     See:    {r['see']}", f"     Camera: {r['camera'][:1].upper()}{r['camera'][1:]}"]
        out += ["", f"B-roll: {', '.join(clips)}"] if clips else [""]
        out += [f"Text on screen: {', '.join(words)}"] if words else []
        out += [f"Sound: {', '.join(sounds)}"] if sounds else []
        out += [f"Next scene: {s.bridge['link']}"] if s.bridge.get("link") and s is not script.scenes[-1] else []
    return "\n".join(out) + "\n"


def write(folder: Path, script: Script, timeline: dict | None = None, overlays: list[dict] | None = None, files: dict[str, str] | None = None) -> Path:
    real = timeline is not None
    timeline = timeline or estimate(script)
    out = folder / deliver.SCRIPT / FILE
    out.parent.mkdir(parents=True, exist_ok=True)
    overlays = layers(script, timeline) if overlays is None else overlays
    out.write_text(json.dumps(to_dict(script, timeline, overlays, real, files), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    rows = shots(script, timeline, overlays)
    text = simple(script, rows)
    (out.parent / "script.txt").write_text(text, encoding="utf-8")
    editor.write(out.parent, text)
    prompts.write(folder, script, prompts.clips(script, rows, numbers(rows)), _clock)
    return out
