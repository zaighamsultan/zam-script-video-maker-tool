"""Every scene also as ready prompts, so that the user can make it in any image or video generator, or give the whole film to one.

One clip = one take: shots that go on without a cut are one clip. All rules of the rule book are in the prompts, and faults() sends an answer
back that breaks them. The times stand in the prompt as "[00:00-00:02] ...", the way Google's guide for Veo writes them; every other tool reads
them as plain words. Nothing is generated here; "1 Script/ai-prompts.txt" is for copy and paste, and the same text stands in the shooting script."""
from __future__ import annotations

import re
from pathlib import Path

from . import deliver, llm, rules
from .models import Script

FILE = "ai-prompts.txt"
LENGTHS = (4, 6, 8)  # seconds of one generated clip that nearly every tool offers
ROUNDS = 3  # how often an answer that breaks a rule is written again
KEEP_OUT = "captions, subtitles, watermark, logo, brand names, close-up human faces, neon, hologram, picture frame, black bars, cartoon"

_TEXT = {"type": "string"}
_MOMENT = {"type": "object", "properties": {"action": _TEXT, "camera": _TEXT}, "required": ["action", "camera"], "additionalProperties": False}
_SCHEMA = {
    "type": "object",
    "properties": {
        "look": _TEXT,
        "things": {"type": "array", "items": {"type": "object", "properties": {"name": _TEXT, "image": _TEXT}, "required": ["name", "image"], "additionalProperties": False}},
        "takes": {"type": "array", "items": {"type": "object", "properties": {
            "take": _TEXT, "uses": {"type": "array", "items": _TEXT}, "moments": {"type": "array", "items": _MOMENT}, "start": _TEXT, "camera": _TEXT, "setting": _TEXT, "end": _TEXT, "sound": _TEXT},
            "required": ["take", "uses", "start", "camera", "setting", "moments", "end", "sound"], "additionalProperties": False}},
    },
    "required": ["look", "things", "takes"], "additionalProperties": False,
}
_SYSTEM = f"""You are the director of photography of a premium documentary. You write the prompts with which a person makes this film in ANY image or
video generator. The quality of the film depends on these words alone, so think of every clip as a real shot: what stands near the lens, what
happens in the middle, what is far behind, where the light comes from, how the camera travels, what has weight.

THE RULES OF THIS CHANNEL. Every prompt obeys all that fit it:

{rules.text("prompt", "film", "event", "sense", "space", "chain", "eyes", "look", "sound", "truth")}

THE ANSWER
- look: one or two sentences that end EVERY prompt, so that all clips look like one film: film stock, lens, light, colours, materials.
- things: the 1 to 6 things or places that appear in more than one take, each with a short name (letters only, no spaces) and the prompt of its
  reference image: alone, whole, in soft light, before a plain background, with size, material, colour, age, and the small marks by which it is known again.
- takes: exactly those of the list, each with
  uses: names of the things seen in it.
  start: the prompt of the FIRST PICTURE of the clip: near, middle, far; where everything stands; from where the camera looks; the light.
  camera: lens and the kind of flight for the whole clip in a few words of film people (one crane flight on a 24mm lens, slow dolly on a 50mm lens).
  setting: place, light and time of day in one sentence.
  moments: exactly one for every shot of the take, in order.
    camera: the camera line of that shot, which the user has approved, in the exact words of film people: where it is (height, distance, angle), where
    it goes, how fast. FROM THE TOP = "high overhead shot looking steeply down". All moments together are one flight without a cut.
    action: who or what does what, in the present tense, how fast, how it ends. In a clip of
    several moments each one grows out of the one before. Things that count or multiply: how many at the beginning, how many at the end.
  end: the LAST PICTURE of the clip as one sentence; the next clip begins from it.
  sound: "Ambient noise: ... SFX: ..."

Describe a thing in every take with the same words as in its reference image, in short."""

# what a prompt may never say, and why; a generator draws every word it reads
_BAD = [(r"neon|hologra\w+|futuristic|cyber\w*|glowing circuits?|cartoon|anime|digital (?:art|world|grid)", "against the natural, classic look"),
        (r"(?:picture|photo|wooden) frame|film strip|letterbox|black bars?|photo cards?|vignette", "the picture fills the whole screen"),
        (r"static|locked[- ]off|motionless camera|camera (?:stands|stays) still", "the camera never stands still"),
        (r"as before|from before|previous (?:clip|scene|shot|take)|same as|the same \w+ from", "a generator does not know the other clips: describe the thing"),
        (r"close[- ]?up of (?:a|the|his|her|their) face|face fills", "never a generated face from near"),
        (r"don't|do not|never|no \w+", "say what is there, not what is missing"),
        (r"symboli\w+|represent\w*|metaphor\w*|meaning of", "a generator cannot draw a meaning: say what is seen")]


def faults(a: dict, wanted: dict[str, int], cameras: dict[str, list[str]] | None = None) -> list[str]:
    """What is wrong with the answer, in words that help to write it better. cameras: the camera lines of the script for every take."""
    out, by, things = [], {x["take"].strip(): x for x in a["takes"]}, {x["name"] for x in a["things"]}
    out += [f"take {n} is missing" for n in wanted if n not in by]
    for name, text in [("look", a["look"]), *((f"thing {x['name']}", x["image"]) for x in a["things"]),
                       *((f"take {n}, {k}", " ".join(f"{m['action']} {m['camera']}" for m in x[k]) if k == "moments" else x[k]) for n, x in by.items() for k in ("start", "camera", "setting", "moments", "end", "sound"))]:
        out += [f"{name}: \"{hit.group(0)}\" ({why})" for bad, why in _BAD if (hit := re.search(rf"\b(?:{bad})\b", text, re.I))]
    for n, count in wanted.items():
        if x := by.get(n):
            out += [f"take {n}: {len(x['moments'])} moments for {count} shots"] if len(x["moments"]) != count else []
            out += [f"take {n}: a moment of only a few words says too little: \"{m['action']}\"" for m in x["moments"] if len(m["action"].split()) < 7]
            out += [f"take {n}: moment {i + 1} says nothing about the camera" for i, m in enumerate(x["moments"]) if len(m["camera"].split()) < 4]
            out += [f"take {n}: moment {i + 1} is seen FROM THE TOP in the script: \"{m['camera']}\"" for i, (m, told) in enumerate(zip(x["moments"], (cameras or {}).get(n, [])))
                    if "from the top" in told.lower() and not re.search(r"overhead|above|down|aerial|bird", m["camera"], re.I)]
            out += [f"take {n}: the first picture needs near, middle and far"] if len(x["start"].split()) < 25 else []
            out += [f"take {n}: \"{u}\" has no reference image" for u in x["uses"] if u not in things]
            out += [f"take {n}: sound begins with \"Ambient noise:\""] if not x["sound"].startswith("Ambient noise:") else []
    return out


def takes(rows: list[dict]) -> list[dict]:
    """[{scene, key, rows}]: neighbours that belong to one flight of the camera; a real clip is always a take of its own, and a flight
    that is longer than one clip can be is cut between two shots. key = that of its first shot."""
    out: list[dict] = []
    for t in _flights(rows):
        out += [{"scene": t["scene"], "key": part[0]["key"], "rows": part} for part in _parts(t["rows"])]
    return out


def _flights(rows: list[dict]) -> list[dict]:
    out: list[dict] = []
    for r in rows:
        key = r["key"] if r["real"] else r["key"].rsplit(" ", 1)[0]
        if out and not r["real"] and (out[-1]["scene"], out[-1]["key"]) == (r["scene"], key):
            out[-1]["rows"].append(r)
        else:
            out.append({"scene": r["scene"], "key": key, "rows": [r]})
    return out


def _name(scene: int, seen: dict[int, int]) -> str:
    seen[scene] = seen.get(scene, -1) + 1
    return f"{scene}{chr(65 + seen[scene])}"


def ask(script: Script, rows: list[dict], numbers: list[str]) -> None:
    """Keeps {look, things, takes: [{scene, key, ...}]} in script.options["prompts"]."""
    number, seen, lines, groups = {id(r): n for r, n in zip(rows, numbers)}, {}, [], takes(rows)
    names = [_name(t["scene"], seen) for t in groups]
    for name, t in zip(names, groups):
        lines.append(f"TAKE {name} ({t['rows'][-1]['end'] - t['rows'][0]['start']:.1f} s, {len(t['rows'])} shot{'s' if len(t['rows']) > 1 else ''})")
        lines += [f"  {number[id(r)]} | {r['end'] - r['start']:.1f} s | story: {r['see']}" + ("" if r["real"] else f" | exactly: {r['drawn']}") + f" | camera: {r['camera']}" for r in t["rows"]]
    tale = script.options.get("story") or {}
    prompt = f"GENERATION PROMPTS\n\nThe story: {tale.get('line', '')}\nThe one thing that stays: {tale.get('thread', '')}\nThe hero, the same in every clip: {tale.get('hero', '')}\n\n" + "\n".join(lines)
    wanted, notes = {n: len(t["rows"]) for n, t in zip(names, groups)}, []
    cameras = {n: [r["camera"] for r in t["rows"]] for n, t in zip(names, groups)}
    for _ in range(ROUNDS):
        a = llm.ask_json(_SYSTEM, prompt + ("\n\nTHE LAST ANSWER BROKE THESE RULES. Write all of it again, better:\n- " + "\n- ".join(notes) if notes else ""), _SCHEMA, effort="high")
        notes = faults(a, wanted, cameras)
        if not notes:
            break
    clean = lambda x: " ".join(x.split())  # noqa: E731
    by = {x["take"].strip(): x for x in a["takes"]}
    script.options["prompts"] = {
        "look": clean(a["look"]), "things": [{"name": clean(x["name"]).replace(" ", ""), "image": clean(x["image"])} for x in a["things"]],
        "takes": [{"scene": t["scene"], "key": t["key"], "uses": by[n]["uses"], "moments": [{k: clean(m[k]) for k in ("action", "camera")} for m in by[n]["moments"]],
                   **{k: clean(by[n][k]) for k in ("start", "camera", "setting", "end", "sound")}} for n, t in zip(names, groups) if n in by]}


def _parts(rows: list[dict]) -> list[list[dict]]:
    """A take that is longer than one clip can be is cut between two shots."""
    out = [[rows[0]]]
    for r in rows[1:]:
        if r["end"] - out[-1][0]["start"] > LENGTHS[-1] + 0.2:
            out.append([r])
        else:
            out[-1].append(r)
    return out


def _seconds(rows: list[dict]) -> tuple[int, list[int]]:
    """The length to generate and the full seconds at which the moments begin."""
    n, zero, total = len(rows), rows[0]["start"], rows[-1]["end"] - rows[0]["start"]
    marks: list[int] = []
    for length in [x for x in LENGTHS if x >= max(total - 0.2, n)] or LENGTHS[-1:]:
        marks = []
        for i, r in enumerate(rows):
            marks.append(min(length - (n - i), max(marks[-1] + 1 if marks else 0, round(r["start"] - zero))))
        marks.append(length)
        if all(b - a >= r["end"] - r["start"] - 0.6 for r, a, b in zip(rows, marks, marks[1:])):
            break  # no moment is much shorter than in the video; else the next longer clip
    return marks[-1], marks


def _dot(text: str) -> str:
    return text if not text or text[-1] in ".!?" else text + "."


def clips(script: Script, rows: list[dict], numbers: list[str]) -> list[dict]:
    """The ready prompts of every clip, with the times of the voice as it is now."""
    kept = script.options.get("prompts")
    if not kept:
        return []
    number, seen, out = {id(r): n for r, n in zip(rows, numbers)}, {}, []
    shape = "9:16" if (script.options.get("formats") or ["long"])[0] == "short" else "16:9"
    asked = {(x["scene"], x["key"]): x for x in kept["takes"]}
    groups: list[dict] = []
    for r in rows:  # the takes stay as they were written, also when the real voice is a little longer or shorter
        if p := asked.get((r["scene"], r["key"])):
            groups.append({"p": p, "rows": [r]})
        elif groups and groups[-1]["p"]["scene"] == r["scene"]:
            groups[-1]["rows"].append(r)
    for g in groups:
        p, part = g["p"], g["rows"]
        length, marks = _seconds(part)
        told = [p["moments"][i] if i < len(p["moments"]) else {"action": r["see"], "camera": r["camera"]} for i, r in enumerate(part)]
        moves = " ".join(f"[00:{a:02d}-00:{b:02d}] {_dot(x['action'])} Camera: {_dot(x['camera'])}" for x, a, b in zip(told, marks, marks[1:]))
        first, last = number[id(part[0])], number[id(part[-1])]
        out.append({
            "clip": _name(p["scene"], seen), "scene": p["scene"], "shots": first if first == last else f"{first} - {last}",
            "start": part[0]["start"], "end": part[-1]["end"], "seconds": length, "shape": shape, "uses": p["uses"],
            "image": f"Photorealistic film still, {shape}. {_dot(p['start'])} {kept['look']}", "last": f"Photorealistic film still, {shape}. {_dot(p['end'])} {kept['look']}",
            "video": f"The clip opens on this picture: {_dot(p['start'])} Lens and flight: {_dot(p['camera'])} Place and light: {_dot(p['setting'])} {moves} {_dot(kept['look'])} {p['sound']}".strip()})
    return out


def master(script: Script, made: list[dict]) -> str:
    """The whole film in one prompt, for tools that take a long instruction or plan the clips themselves."""
    kept, tale = script.options["prompts"], script.options.get("story") or {}
    scenes = "\n".join(f"{s.id}. {s.bridge.get('stage') or s.bridge.get('step', 'scene')}: {s.bridge.get('silent', '')}".strip() for s in script.scenes)
    laws = "\n".join(f"- {r}" for r in rules.book()["groups"]["film"]["rules"])
    return (f"Make one documentary film of {len(made)} clips, {made[-1]['end']:.0f} seconds together, {made[0]['shape']}. A viewer who does not know the language "
            f"understands the whole story from the pictures alone.\n\nSTORY\n{tale.get('line', script.title)}\n\nWHAT IS SEEN FROM THE FIRST CLIP TO THE LAST\n{tale.get('thread', '')}\n\n"
            f"THE SCENES\n{scenes}\n\nTHE LOOK OF EVERY CLIP\n{kept['look']}\n\nTHE RULES\n{laws}\n\nKEEP OUT\n{KEEP_OUT}")


def text(script: Script, made: list[dict], clock) -> str:
    """The file for copy and paste."""
    kept, bar = script.options["prompts"], "=" * 78
    out = [script.title, "Ready prompts for any image or video generator", "",
           "HOW TO USE", "A. The tool takes a long instruction or plans clips itself: paste the MASTER PROMPT first, then the clips one after the other.",
           "B. The tool makes one clip at a time:",
           "   1. Make the REFERENCE IMAGES once. They keep the things and places the same in every clip.",
           "   2. Make the START IMAGE of a clip, with its reference images added.",
           "   3. Give it as the first frame, paste the VIDEO PROMPT, choose the length and the shape. A tool with a last frame also gets the END IMAGE.",
           "   If your tool has only other lengths, take the next longer one and keep the seconds you need.",
           f"C. Save a clip as \"{deliver.AI_CLIPS}/Scene 01/1A.mp4\" and lay it over the same time in DaVinci. Labels and captions are added there.",
           "D. On YouTube answer \"Yes\" to \"altered or synthetic content\" when a generated clip looks real.", "",
           f"NEGATIVE PROMPT (for tools that have this field): {KEEP_OUT}", "", bar, "MASTER PROMPT: THE WHOLE FILM", bar, "", master(script, made),
           "", bar, "REFERENCE IMAGES", bar]
    for x in kept["things"]:
        out += ["", f"[{x['name']}]", f"Photorealistic reference photo, {made[0]['shape']}. {_dot(x['image'])} {kept['look']}"]
    scene = 0
    for c in made:
        if c["scene"] != scene:
            scene = c["scene"]
            s = next(s for s in script.scenes if s.id == scene)
            out += ["", bar, f"SCENE {scene}: {s.bridge.get('stage', '')}".rstrip(": "), f"Voice: {s.narration}", bar]
        out += ["", f"--- CLIP {c['clip']} --- shots {c['shots']}, in the video {clock(c['start'])} - {clock(c['end'])} ({c['end'] - c['start']:.1f} s)",
                f"Generate {c['seconds']} seconds, {c['shape']}" + (f". Reference images: {', '.join(c['uses'])}" if c["uses"] else ""),
                "", "START IMAGE:", c["image"], "", "VIDEO PROMPT:", c["video"], "", "END IMAGE:", c["last"]]
    return "\n".join(out) + "\n"


def write(folder: Path, script: Script, made: list[dict], clock) -> Path | None:
    if not made:
        return None
    out = folder / deliver.SCRIPT / FILE
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text(script, made, clock), encoding="utf-8")
    return out
