"""The story before the pictures: what the whole script tells, as a flow chart (stages, the steps inside a stage, the moments inside a step),
and after the pictures the silent test: does a person who does not know the language understand it by only watching?"""
from __future__ import annotations

from . import llm
from .models import YOUR_TAKE_MARKER, Script

_STEP = {"type": "object", "properties": {"i": {"type": "integer"}, "step": {"type": "string"}, "inside": {"type": "array", "items": {"type": "string"}}},
         "required": ["i", "step", "inside"], "additionalProperties": False}
_SCHEMA = {
    "type": "object",
    "properties": {
        "line": {"type": "string"}, "life": {"type": "string"}, "thread": {"type": "string"},
        "scenes": {"type": "array", "items": {
            "type": "object",
            "properties": {"id": {"type": "integer"}, "stage": {"type": "string"}, "means": {"type": "string"}, "before": {"type": "string"}, "after": {"type": "string"},
                           "steps": {"type": "array", "items": _STEP}, "silent": {"type": "string"}},
            "required": ["id", "stage", "means", "before", "after", "steps", "silent"], "additionalProperties": False}},
    },
    "required": ["line", "life", "thread", "scenes"], "additionalProperties": False,
}
_SYSTEM = """You are the story director of a documentary film. No picture is chosen yet. This is the most important step of the whole
video: it decides how everything looks. Take your time and think deeply. You get only the words of the voice.

1. UNDERSTAND THE WHOLE. Read all of it several times. What does it really say, below the words? What is different at the end from the
beginning, and what made it different? Who or what is the hero whose way we follow (a person, a thing, an idea that acts)?

2. FIND THE ORDER OF LIFE. Every story has stages that everybody on earth knows from life or nature, in an order nobody can exchange. The
life of a man: birth, child, teen, young, old. A seed: planted, sprout, tree, fruit, forest. A day, a journey, a fight, a building. Say
which known order THIS story follows and give every scene its stage in it. The stage after must need the stage before. This order is your
tool for thinking: its words (birth, child, teen, seed ...) are never the title of a scene, unless the voice itself speaks of them.

3. OPEN EVERY STAGE. Like a flow chart with children and grandchildren. Birth is not one picture: the child learns to speak, to walk, to
understand. And learning to speak is again: he hears his mother, he tries, the first word comes. Teen: school, skills. Young: real
work. Old: rest. So for every scene: 1 to 4 steps in the order in which they happen, and inside each step the 1 to 3 small
moments that a camera could film one after the other. Each moment is somebody or something DOING something. A step begins on the word
where the voice comes to it.

4. CAUSE AND RESULT. Between two steps you must be able to say "and because of that" or "but then", never only "and also". What a scene
leaves behind (after) is what the next one finds (before).

5. ONE THING STAYS. Choose one real, simple thing that is seen in the first stage, comes back changed, and closes the last stage. The
viewer reads the change of this thing even when he understands no word.

6. FOR A VIEWER WHO DOES NOT KNOW THE LANGUAGE. For each scene write what he understands by only watching: one plain sentence. If that
is not what the voice says, your steps are wrong: change them. Things every human knows are the best words: small and big, one and many,
empty and full, slow and fast, before and after, hand and machine, seed and tree, light and dark.

Do not add facts the voice does not say. Not a word of the narration changes.

THE ANSWER
- line: the whole story in one sentence, from its first state to its last. life: the course of the story in one plain noun per scene, joined by ->
  (arrival -> awakening -> mastery).
  thread: the one thing that stays, and how it looks in each stage.
- per scene: stage = its TITLE, as a professional documentary names a chapter: 3 to 7 English words, first letters large, that name the real
  subject of the voice AND what happens to it in this scene ("Rain Carries the Salt to Sea", "The First Car Leaves the Factory"). Somebody
  who reads only the titles one after the other knows what the video says. Never a riddle, a mood or a picture word alone ("Birth",
  "The Journey", "Opens Its Eyes"), and only numbers the voice says. means = what the sentence really says, in simple words. before, after = the state of the
  hero when the scene begins and ends. steps = i (number of the word where the step begins, first one 0), step (who does what),
  inside (the small moments, in order). silent = what is understood without sound."""

_TEST = {
    "type": "object",
    "properties": {"told": {"type": "string"}, "scenes": {"type": "array", "items": {
        "type": "object", "properties": {"id": {"type": "integer"}, "understood": {"type": "string"}, "clear": {"type": "boolean"}, "better": {"type": "string"}},
        "required": ["id", "understood", "clear", "better"], "additionalProperties": False}}},
    "required": ["told", "scenes"], "additionalProperties": False,
}
_TEST_SYSTEM = """You are a viewer from another country. You do not know the language of this video, the sound is off, and you know nothing about
its subject. You see only the pictures described below, in this order.

First, for every scene: understood = what you believe is happening, from the pictures alone. told = the whole story as you would tell it
to a friend. Write honestly what is SEEN, not what the maker wished; a label helps only when a child would know the word.

Only then read WHAT WAS MEANT at the end and compare, strictly. clear = true only when a stranger really gets the same event, in the
same order, and sees why it follows from the scene before. A picture of the subject instead of the event, a number without anything
happening, a picture that could stand in any other video: clear = false. better = for a scene that is not clear, exactly which picture
to change and what must be seen instead; "" when it is clear."""


def map_story(script: Script) -> dict:
    words = "\n\n".join(f"SCENE {s.id}\n" + " ".join(f"{i}:{w}" for i, w in enumerate(s.narration.replace(YOUR_TAKE_MARKER, "").split())) for s in script.scenes)
    return llm.ask_json(_SYSTEM, f"STORY MAP\nTitle: {script.title}\n\n{words}", _SCHEMA, effort="high")


def told(m: dict) -> str:
    """The map as the director reads it."""
    out = [f"The story: {m['line']}", f"The order it follows: {m['life']}", f"The one thing that stays: {m['thread']}"]
    for s in m["scenes"]:
        out.append(f"SCENE {s['id']}, stage \"{s['stage']}\": {s['means']} Before: {s['before']} After: {s['after']}")
        out += [f"  word {x['i']}: {x['step']}" + (f" ({' -> '.join(x['inside'])})" if x["inside"] else "") for x in s["steps"]]
        out.append(f"  Understood without sound: {s['silent']}")
    return "\n".join(out)


def silent_test(m: dict, plan: dict, turn: int) -> list[str]:
    """What a stranger does not understand in this plan, as notes for the director; empty = everything is clear."""
    seen = []
    for s in plan["scenes"]:
        seen.append(f"SCENE {s['id']}")
        for v in s["visuals"]:
            seen.append(f"- {v['kind']}: {v['text'] or 'real pictures'} | " + ", ".join(f"{i['label']}" + (f" ({i['image']})" if i.get("image") else "") for i in v["items"]))
        seen += [f"- real clip: {x['show']}" + (f" | written on it: {x['label']}" if x.get("label") else "") for x in s["shots"]]
    a = llm.ask_json(_TEST_SYSTEM, f"SILENT TEST {turn}\n\n" + "\n".join(seen) + "\n\nWHAT WAS MEANT (read this last)\n" + told(m), _TEST, effort="high")
    return [f"Scene {x['id']}: a stranger understands \"{x['understood']}\". Change: {x['better']}" for x in a["scenes"] if not x["clear"]]


def keep(script: Script, m: dict) -> None:
    script.options["story"] = {k: " ".join(str(m[k]).split()).replace("|", ",")[:400] for k in ("line", "thread", "life")}
    by_id = {s["id"]: s for s in m["scenes"]}
    clean = lambda x: " ".join(str(x).split()).translate(str.maketrans("|;>", ",,,"))  # noqa: E731
    for s in script.scenes:
        if x := by_id.get(s.id):
            s.bridge |= {"stage": clean(x["stage"])[:60], "silent": clean(x["silent"])[:300],
                         "steps": [{"step": clean(p["step"])[:200], "inside": [clean(i)[:160] for i in p["inside"]][:3]} for p in x["steps"]][:4]}


def line(bridge: dict) -> str:
    """"Stage: Birth | hears his mother > listens > looks; tries a word | a child learns to speak", as in the visual script."""
    steps = "; ".join(" > ".join([p["step"], *p["inside"]]) for p in bridge.get("steps", []))
    return f"Stage: {bridge['stage']} | {steps} | {bridge.get('silent', '')}"


def parse(value: str) -> dict:
    stage, steps, silent = ([p.strip() for p in value.split("|")] + ["", ""])[:3]
    parts = [[x.strip() for x in p.split(">") if x.strip()] for p in steps.split(";")]
    return {"stage": stage, "silent": silent, "steps": [{"step": p[0], "inside": p[1:]} for p in parts if p]}


# ---------------------------------------------------------------- the pictures as one story, with the camera and the B-roll of every shot

TOP = 3  # clips of one scene, those in the video counted: more only cost time and nobody uses them

_PICTURES = {
    "type": "object",
    "properties": {"shots": {"type": "array", "items": {
        "type": "object", "properties": {"shot": {"type": "string"}, "see": {"type": "string"}, "camera": {"type": "string"}, "broll": {"type": "string"}},
        "required": ["shot", "see", "camera", "broll"], "additionalProperties": False}}},
    "required": ["shots"], "additionalProperties": False,
}
_PICTURES_SYSTEM = """You write what is seen, shot by shot, in simple English. The shots of the film are fixed; below you get for each what is drawn or
filmed, the words heard, and the story map.

see: ONE short, plain sentence for this shot, at most 25 words, that a child understands at once: who or what does what, and how it ends ("2027 falls
down and breaks a stone slab."). No poetry. ALL OF THEM READ ONE AFTER THE OTHER, WITHOUT ANYTHING ELSE, MUST BE A STORY that a person enjoys
reading: the same hero with the same name from the first line to the last, every line begins where the line before ended, with cause and
result (so, then, but, until), and the end answers the beginning. Someone does something in every line. Never a list of pictures, never
"we see", "a clip of", "in this shot". Yet every line stays true: only what is really on the screen in this shot, nothing that is not drawn or
filmed there.

camera: where the camera is and how it moves in this shot, in at most 20 plain words ("Low at the bench, following the light."). The viewer looks through it, so it
has a reason: close for a small thing or a hand, low for something mighty, along with whatever moves, back to show the result. Where a road, a crowd,
an amount or a distance is told, it looks down from high above: write FROM THE TOP in capitals. Shots next to each other differ in height or
distance, and the end of one flight is the beginning of the next. The scenes marked "camera free" are built exactly as you write it here, so
write only one flight without a cut that fits into the seconds of the shot. Where "camera fixed" stands, the shot is made like that already: say
the same in your words and add nothing.

broll: a real clip for the editor's folder that shows the same moment of the story with real footage: an ENGLISH stock search of 2 to 4 simple
words for a common thing a camera really films, moving, somebody or something doing the verb of this line. The clips of all shots in a
row must tell the same story too. Never the same search twice, no names of people, never futuristic, neon, hologram, digital, abstract, 3D.
A scene has at most 3 clips, its shots marked REAL CLIP counted. Search only for the strongest moments of the scene, the ones an editor would
really use, and write "" for all its other shots and for every shot that is a real clip already.

Read all your see lines in a row before you answer. Where a stranger would ask "why now this?", write the line again."""


def picture_story(script: Script, rows: list[dict], numbers: list[str], m: dict | None = None) -> None:
    """Keeps [{scene, key, shot, see, camera, broll}] in script.options["pictures"]; shooting.py reads it."""
    lines = [f"{n} | {r['end'] - r['start']:.1f} s | heard: {r['voice'] or '(silence)'} | {'REAL CLIP' if r['real'] else 'DRAWN'}: {r['drawn']}" + (f" | text: {r['text']}" if r["text"] else "")
             + (" | camera free" if " own " in r["key"] else f" | camera fixed: {r['moves']}")
             for n, r in zip(numbers, rows)]
    tale = script.options.get("story") or {}
    about = told(m) if m else "\n".join([f"The story: {tale.get('line', '')}", f"The one thing that stays: {tale.get('thread', '')}",
                                         *(f"SCENE {s.id}: {line(s.bridge)}" for s in script.scenes if s.bridge.get("stage"))])
    a = llm.ask_json(_PICTURES_SYSTEM, "PICTURE STORY\n\n" + about + "\n\nTHE SHOTS\n" + "\n".join(lines), _PICTURES, effort="high")
    by = {x["shot"].strip(): x for x in a["shots"]}
    out, seen = [], set()
    room = {r["scene"]: TOP - sum(q["real"] for q in rows if q["scene"] == r["scene"]) for r in rows}
    for n, r in zip(numbers, rows):
        x = by.get(n, {})
        clip = " ".join(x.get("broll", "").lower().split()[:5])
        clip = "" if r["real"] or clip in seen or room[r["scene"]] < 1 else clip
        room[r["scene"]] -= bool(clip)
        seen.add(clip)
        out.append({"scene": r["scene"], "key": r["key"], "shot": n, "see": " ".join(x.get("see", "").split()) or r["drawn"],
                    "camera": " ".join(x.get("camera", "").split()) or r["moves"], "broll": clip})
    script.options["pictures"] = out
