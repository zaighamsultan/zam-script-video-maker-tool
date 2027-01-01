"""Scenes of its own: when no camera has filmed what a sentence tells, Claude writes the 3D scene that shows it happen.

The plan says in words what happens ("own"). After the approval every such scene is asked for once (question.md): Claude writes
a small TSX file with the building blocks of the renderer (references/own-scenes.md). It is checked by the compiler, drawn as
still frames, looked at, and only then used. The files stay with the work of the video and are copied to renderer/src/own.
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Callable

from . import config, draw, eyes, llm, nature, proof, sfx

HOME = config.RENDERER / "src" / "own"
GUIDE = config.SKILL / "references" / "own-scenes.md"
_SOUNDS = re.compile(r"export\s+const\s+SOUNDS\s*=\s*(\[.*?\])\s*;", re.S)
_WEAR = re.compile(r"const\s+WEAR\s*(?::\s*Wear)?\s*=\s*(\{.*?\})\s*;", re.S)
_CHECK = {"type": "object", "properties": {"scenes": {"type": "array", "items": {
    "type": "object", "properties": {"name": {"type": "string"}, "ok": {"type": "boolean"}, "problem": {"type": "string"}},
    "required": ["name", "ok", "problem"], "additionalProperties": False}}}, "required": ["scenes"], "additionalProperties": False}
_LOOK = """You are the strictest viewer of a documentary channel. You see still frames of scenes that were made for one sentence each.
Cover the caption and look only at the picture: can a child tell what HAPPENS (who or what does it, to what, and how it ends)? Say ok only when
- the action of the sentence is seen, with its beginning, its course and its end, and each beat is there at its moment;
- a time or a number that the voice says is seen running or changing, large and readable;
- nothing important is cut off at the edge or lies behind the captions (the lowest fifth of the picture);
- the camera is where the script says: low, close, or FROM THE TOP (then ground and tops are seen from high above, not only from the front);
- the hero of the video is in it, known again at once by the same look, and does something; he is not lost in the picture (where a person would die, the machine he sent acts for him);
- common sense: he got there as a person really would (drill machine, rocket, ship), wears what the place needs, and is nowhere a person could not live: never on foot or on a rope beside lava;
- where a proof is shown: the paper fills most of the picture, the marked line is large and can be read to its end before the scene closes, the marker follows the words, and the name of the source is seen;
- it looks like nature or real material, not like a toy, a diagram or neon.
Otherwise ok = false and problem says exactly what to change. Then change the scene file itself and run the same command again."""


def name(scene, motion: dict) -> str:
    """The same sentence and the same description keep the same scene file."""
    told = json.dumps([scene.narration, motion["text"], [(i["label"], i.get("word")) for i in motion["items"]]], ensure_ascii=False)
    return f"s{scene.id}_{hashlib.sha1(told.encode()).hexdigest()[:8]}"


def _question(folder: Path, parts: list[str], answer: Path) -> None:
    llm.ask_dir.mkdir(parents=True, exist_ok=True)
    question = llm.ask_dir / "question.md"
    question.write_text("\n\n".join(parts) + "\n", encoding="utf-8")
    raise llm.Waiting(question, answer)


def install(folder: Path, names: list[str]) -> None:
    """The scenes of this video, and only these, are what the renderer sees in src/own."""
    HOME.mkdir(parents=True, exist_ok=True)
    want = {f"{n}.tsx": (folder / f"{n}.tsx").read_text(encoding="utf-8") for n in names}
    lines = ['import type { OwnProps } from "../motion/parts";', *[f'import {n} from "./{n}";' for n in names],
             f"export const OWN: Record<string, React.FC<OwnProps>> = {{ {', '.join(names)} }};"]
    want["index.ts"] = "\n".join(lines) + "\n"
    for f in HOME.iterdir():
        if f.name not in want:
            f.unlink()
    for file, text in want.items():
        if not (HOME / file).exists() or (HOME / file).read_text(encoding="utf-8") != text:
            (HOME / file).write_text(text, encoding="utf-8")


def sounds_of(text: str) -> list[dict]:
    """export const SOUNDS = [{"name": "drop", "at": 1.2, "volume": 0.9, "seconds": 2.4}]; written as JSON"""
    m = _SOUNDS.search(text)
    try:
        found = json.loads(m.group(1)) if m else []
        return [{"name": str(x["name"]), "at": max(0.0, float(x["at"])), "volume": min(1.0, float(x.get("volume", 0.9))), "seconds": float(x.get("seconds", 2.5))} for x in found]
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        raise ValueError(f"SOUNDS must be a JSON list with name, at, volume, seconds ({e})") from None


def _proofs(made: dict, folder: Path) -> list[str]:
    """A source on the screen is only the one the engine has checked, letter for letter; and a checked one is really shown."""
    out, scenes = [], {}
    for n, (s, _) in made.items():
        text = (folder / f"{n}.tsx").read_text(encoding="utf-8")
        shown = "<Page" in text or "motion/proof" in text
        scenes.setdefault(s.id, [s, []])[1].append(shown)
        if shown and not (s.proof and proof.const(s.proof) in text):
            out.append(f"{n}.tsx: " + (f"this line must stand in it exactly: {proof.const(s.proof)}" if s.proof else "shows a source, but this scene has no checked proof"))
    return out + [f"scene {i}: one of its files must show its proof with <Page {{...PROOF}}>" for i, (s, seen) in scenes.items() if s.proof and not any(seen)]


def _mistakes(names: list[str], folder: Path) -> list[str]:
    out = []
    looks = {n: " ".join(m.group(1).split()) for n in names if (m := _WEAR.search((folder / f"{n}.tsx").read_text(encoding="utf-8")))}
    if len(set(looks.values())) > 1:
        out.append("the hero must look the same in every scene, but WEAR differs: " + "; ".join(f"{n}.tsx {w}" for n, w in looks.items()))
    for n in names:
        text = (folder / f"{n}.tsx").read_text(encoding="utf-8")
        try:
            sounds_of(text)
        except ValueError as e:
            out.append(f"{n}.tsx: {e}")
        if re.search(r"Math\.random|Date\.now|new Date|performance\.now|setTimeout|setInterval|requestAnimationFrame", text):
            out.append(f"{n}.tsx: everything must follow from t; no Math.random, clock or timer (every frame is drawn on its own)")
        if bad := sorted(set(re.findall(r"""from\s+["']([^"']+)["']""", text)) - {"react", "three", "@react-three/fiber", "../motion/kit", "../motion/parts", "../motion/bridge", "../motion/heritage", "../motion/scenes", "../motion/sun", "../motion/lands", "../motion/things", "../motion/hero", "../motion/machines", "../motion/proof"}):
            out.append(f"{n}.tsx: only the building blocks may be imported, not {', '.join(bad)}")
    tsc = config.RENDERER / "node_modules" / "typescript" / "bin" / "tsc"
    done = subprocess.run([shutil.which("node"), str(tsc), "-p", "."], cwd=config.RENDERER, capture_output=True, text=True, encoding="utf-8", errors="replace")
    lines = (done.stdout + done.stderr).splitlines()
    return out + [x for x in lines if x.startswith("src/own/")] + ([] if not done.returncode or any("src/own/" in x for x in lines) else lines[:8])


def _camera(script, layer: dict, overlays: list[dict]) -> str:
    """The way of the camera that stands in the script, beat by beat."""
    same = [o for o in overlays if o.get("type") == "motion" and o.get("anchorScene") == layer["anchorScene"] and not o.get("hidden")]
    key = f"{same.index(layer)} own "  # as in shooting.shots
    found = [p["camera"] for p in script.options.get("pictures") or [] if p["scene"] == layer["anchorScene"] and p["key"].startswith(key) and p.get("camera")]
    return " THEN: ".join(found)


def _facts(scene, motion: dict, layer: dict, timeline: dict, file: Path, camera: str, hero: str = "") -> str:
    tl = next(s for s in timeline["scenes"] if s["id"] == scene.id)
    a, b = layer["offset"], layer["offset"] + layer["duration"]
    heard = [f"{w['text']} {w['start'] - a:.2f}" for w in tl.get("words") or [] if a - 0.3 <= w["start"] < b]
    beats = [f"items[{i}] \"{it['label']}\" at {it['at']:.2f} s" + (f", {it['mediaKind']} \"{m.get('image')}\" is ready as a real picture (RealView i={i})" if it.get("src") else "")
             for i, (it, m) in enumerate(zip(layer["items"], motion["items"]))]
    return "\n".join([f"## FILE: {file}", f"What happens: {motion['text']}", f"The whole sentence: {scene.narration}",
                      *([f"The hero, the same in every scene of this video: {hero} In this scene: {scene.bridge.get('hero') or 'he lives what the sentence says'} A person = <Hero> with const WEAR, exactly the same line in every file"] if hero else []),
                      *([f"PROOF, its words are checked on the page. The scene file that shows it has this line exactly: {proof.const(scene.proof)} and lays it out with <Page {{...PROOF}} k={{...}}>; the hero's hand draws the marker (see ../motion/proof in the guide)"] if scene.proof else []),
                      f"Length (dur): {layer['duration']:.2f} s. Heard, with its second in this scene: {', '.join(heard) or 'nothing'}",
                      "Beats: " + ("; ".join(beats) or "none"), f"The camera of the script, beat by beat, build exactly this: {camera or 'free'}", f"Next picture: {scene.bridge.get('link', '') or 'free'}",
                      "Sounds: give the important thing of this scene its own sound, on the second it is seen (rays reach the ground, a stone is set, somebody smiles); one is usual, two at the most, then silence again. Nothing fits, or the voice speaks of silence: []. Never wind, whoosh or boom",
                      f"Shape of the video: {timeline['width']} x {timeline['height']}"])


def build(work: Path, script, timeline: dict, edits: dict, d: Path, log: Callable[[str], None] = print) -> None:
    """Gets every own scene of the video written, checked and looked at; adds their sounds to the edits (in memory)."""
    folder = work / "own"
    folder.mkdir(exist_ok=True)
    made = {name(s, m): (s, m) for s in script.scenes for m in s.motions() if m["kind"] == "own"}
    layers = [o for o in edits["overlays"] if o["type"] == "motion" and o.get("motion") == "own" and o.get("own") in made and not o.get("hidden")]
    files = {o["own"]: folder / f"{o['own']}.tsx" for o in layers}
    if missing := [o for o in layers if not files[o["own"]].exists()]:
        log(f"✍️ {len(missing)} scenes of its own are to be written")
        _question(folder, [f"WRITE {len(missing)} SCENE FILE(S), each to the path after FILE. First read {GUIDE} (building blocks, rules, worked examples).",
                           *[_facts(*made[o["own"]], o, timeline, files[o["own"]], _camera(script, o, edits["overlays"]), (script.options.get("story") or {}).get("hero", "")) for o in missing],
                           "Sounds that can be named in SOUNDS, and when each one fits: " + nature.choices()], files[missing[0]["own"]])
    names = sorted(files)
    install(folder, names)
    note = folder / "checked.json"
    checked = json.loads(note.read_text(encoding="utf-8")) if note.exists() else {}
    marks = {}
    for o in layers:
        text = files[o["own"]].read_text(encoding="utf-8")
        marks[o["own"]] = hashlib.sha1(json.dumps([text, o["duration"], [i["at"] for i in o["items"]]]).encode()).hexdigest()[:12]
        o["ownKey"] = marks[o["own"]]  # a changed file is drawn again
    if new := [o for o in layers if checked.get(o["own"]) != marks[o["own"]]]:
        if wrong := _proofs({n: made[n] for n in names}, folder) + _mistakes(names, folder):
            _question(folder, ["THE SCENE FILES HAVE MISTAKES. Correct them (paths src/own/NAME are copies, change the file in " + str(folder) + "):", *wrong[:25], f"The building blocks are described in {GUIDE}"], files[new[0]["own"]])
        fps, start = timeline["fps"], {s["id"]: s for s in timeline["scenes"]}
        wanted, shown = [], []
        for o in new:
            s, dur = start[o["anchorScene"]], o["duration"]
            times = sorted({round(min(dur - 0.45, max(0.3, x)), 1) for x in (0.4, *[i["at"] + 0.45 for i in o["items"]], dur * 0.33, dur * 0.66, dur - 0.45)})
            for x in times:
                frame = min(s["from"] + s["durationInFrames"] - 1, s["from"] + round((o["offset"] + x) * fps))
                wanted.append((folder / f"{o['own']}_{x:.1f}.jpg", frame))
                shown.append((f"{o['own'][:8]} {x:.1f}s", wanted[-1][0]))
        # drawn once for each state of the files: a second drawing is never the same to the last bit, and the answered question would come again
        drawn, state = folder / "drawn.json", json.dumps([[o["own"], marks[o["own"]]] for o in new] + [[p.name, f] for p, f in wanted])
        if not (drawn.exists() and drawn.read_text(encoding="utf-8") == state and all(p.exists() for p, _ in wanted)):
            log(f"👀 a first look at {len(new)} scenes of its own ({len(wanted)} frames) ...")
            draw.stills(d, timeline, script.options["variation"], edits, wanted)
            drawn.write_text(state, encoding="utf-8")
        lines = [f"{o['own']}: \"{made[o['own']][0].narration}\" must show: {made[o['own']][1]['text']} The camera: {_camera(script, o, edits['overlays']) or 'free'}" for o in new]
        seen = llm.look(_LOOK, "\n".join(lines), eyes.sheets(shown, folder, "look", columns=3, cell=(640, 640)), _CHECK)
        by = {x["name"]: x for x in seen["scenes"]}
        if weak := [o["own"] for o in new if not by.get(o["own"], {}).get("ok")]:
            _question(folder, ["THESE SCENES ARE NOT GOOD ENOUGH YET. Change the files, then run the same command again:",
                               *[f"- {files[n]}: {by.get(n, {}).get('problem', 'not judged')}" for n in weak]], files[weak[0]])
        note.write_text(json.dumps(checked | {o["own"]: marks[o["own"]] for o in new}), encoding="utf-8")
    from .auto import _layer
    for o in layers:
        for x in sounds_of(files[o["own"]].read_text(encoding="utf-8")):
            if x["name"] not in sfx.NAMES:
                log(f"   ⚠️ {o['own']}: there is no sound \"{x['name']}\"")
            if x["name"] in sfx.NAMES and x["at"] < o["duration"]:
                edits["overlays"].append(_layer(type="sfx", src=f"sfx:{x['name']}", mediaKind="audio", offset=round(o["offset"] + x["at"], 2), duration=x["seconds"],
                                                volume=x["volume"], anchorScene=o["anchorScene"], group="motion", label="3D", chosen=True))
