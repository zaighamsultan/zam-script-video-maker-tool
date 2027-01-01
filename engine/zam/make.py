"""One video as an algorithm: small steps in a fixed order, each kept on the disk, so every run goes on where the last one stopped.

  plan     script -> scenes -> what the eye sees on which word (Claude answers)            -> goes on by itself when the script is final (new --final), else shows the pictures first
  make     search and choose the pictures (Claude looks) -> voice (ElevenLabs) -> clips ->
           look at every shot (Claude looks) -> 3D layers, cards, sounds -> draw -> mix -> folder and DaVinci -> last look
"""
from __future__ import annotations

import hashlib
import json
import random
import re
import shutil
from pathlib import Path
from typing import Callable

from . import auto, broll, config, davinci, deliver, director, draw, editing, eyes, grading, history, llm, matching, nature, own, pipeline, prompts, proof, script_writer, shooting, sound, story, variation, words_en
from .models import YOUR_TAKE_MARKER, Asset, Script

BREATH = 0.42  # seconds: the longest silence inside a scene; more feels like the video has stopped
QUIET = {True: 0.9, False: 0.4}  # calm or not: the silence after a scene of its own, in which its one sound is heard
CALM = 0.8  # the same for a quiet, serious subject (new --calm): the listener needs time to feel a sentence
LOOKS = 2  # how often weak shots are replaced after a look at them
KEEP = 3   # unfinished work of this many videos stays on the disk (it can be made again from the script)
SHAPES = {"short": "9:16 upright, for TikTok, YouTube Shorts and Reels", "long": "16:9 wide, for YouTube and the computer", "both": "both videos, with the same voice"}
CLASSIC = ["#E8B04A", "#E0713C", "#4FB39A", "#D9534F", "#6FA8DC"]


class Stop(Exception):
    """The run ends here on purpose; the text is what Claude has to do next."""


def _shelf() -> Path:
    """Work of this user folder."""
    return config.WORK_DIR / hashlib.sha1(str(config.FOLDER).lower().encode()).hexdigest()[:8]


def videos() -> list[str]:
    """Newest work first."""
    found = [p for p in _shelf().glob("video-*") if (p / "state.json").exists()]
    return [p.name for p in sorted(found, key=lambda p: (p / "state.json").stat().st_mtime, reverse=True)]


def _base(name: str) -> str:
    """video-3-short is the upright twin of video-3 (and video-3-long the wide one)."""
    return name.removesuffix("-short").removesuffix("-long")


def next_name() -> str:
    used = [int(m.group(1)) for p in [*config.FOLDER.glob("video-*"), *_shelf().glob("video-*")] if (m := re.fullmatch(r"video-(\d+)", p.name))]
    return f"video-{max(used, default=0) + 1}"


class Video:
    def __init__(self, name: str, log: Callable[[str], None] = print):
        self.name, self.log = name, log
        self.work, self.folder = _shelf() / name, config.FOLDER / name
        file = self.work / "state.json"
        self.state = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
        llm.ask_dir = self.work / "questions"

    def save(self, **more) -> None:
        self.state |= more
        (self.work / "state.json").write_text(json.dumps(self.state, ensure_ascii=False, indent=1), encoding="utf-8")

    @property
    def script(self) -> Script:
        return Script.load(self.work / "script.json")

    # ------------------------------------------------------------ 1) the plan

    def new(self, text: str, fmt: str = "", music: str = "", voice: str = "", calm: bool = False, final: bool = False) -> None:
        """A new script for this video (also a changed one: what stays the same is not made again)."""
        self.work.mkdir(parents=True, exist_ok=True)
        (self.work / "input.txt").write_text(text, encoding="utf-8")
        for f in ("choose.json", "edit.json", "script.json"):
            (self.work / f).unlink(missing_ok=True)
        shape = fmt or self.state.get("shape", "")  # empty: the user is asked when they see the script
        self.save(step="plan", final=final, shape=shape, format="short" if shape == "short" else "long", music=music or self.state.get("music", ""),
                  voice=voice or self.state.get("voice", ""), calm=calm or self.state.get("calm", False), look=0, tried=[], layers="")

    def plan(self) -> None:
        text = (self.work / "input.txt").read_text(encoding="utf-8")
        told = "\n".join(re.findall(r"^\s*Narration\s*:\s*(.+)$", text, re.M | re.I)) or text  # the plan lines around it are always English
        lang = "ur" if words_en.is_urdu(told) else "en"
        script = script_writer.parse_formatted(text, lang) or director.plain_script(text, lang)
        if any(YOUR_TAKE_MARKER in s.narration for s in script.scenes):
            raise llm.LLMError("the script still has the [[YOUR TAKE]] mark: ask the user for one honest sentence of their own opinion")
        director.direct(script, log=self.log, deep=True)
        if wrong := proof.check(script):
            raise llm.LLMError("PROOF: " + "; ".join(wrong) + ". Correct the Proof: line of the visual script (or take it out) and run zam new again")
        style = self.state.get("style") or self._style()
        self.save(style=style)
        script.options |= {"pace": "fast", "breath": CALM if self.state.get("calm") else BREATH, "quiet": QUIET[bool(self.state.get("calm"))], "caption_script": "roman" if lang == "ur" else None, "formats": [self.state["format"]],
                           "voice_id": self.state["voice"] or None, "variation": style["variation"], "grade": style["grade"],
                           "card_look": auto.pick_card_look()}
        if script.options.get("story"):  # every shot told as a line of one story, and its clip for the editor's folder
            rows = shooting.shots(script, timeline := shooting.estimate(script), shooting.layers(script, timeline))
            story.picture_story(script, rows, shooting.numbers(rows))
            rows = shooting.shots(script, timeline, shooting.layers(script, timeline))  # now with the lines of the story
            prompts.ask(script, rows, shooting.numbers(rows))
        script.save(self.work / "script.json")
        self.save(step="clips")

    def clips(self) -> None:
        """Every real clip is looked for and chosen BEFORE the voice is made (it costs nothing): the script promises only what exists."""
        script, lang = self.script, self.script.language
        matching.load(self.work)
        if config.key("PIXABAY_API_KEY") or config.key("PEXELS_API_KEY"):
            matching.choose(script, self.work, config.SIZES[self.state["format"]], self.log)
        visual = deliver.write_script(self.folder, script, director.to_text(script))
        shoot = shooting.write(self.folder, script)
        self.save(step="approve")
        gone = [f"scene {w['scene']} \"{w['want']}\"" for w in matching.wanted(script) if matching.picks.get(w["want"]) == "" and "extra" not in w]
        if gone:
            self.log(f"NO REAL CLIP EXISTS FOR: {', '.join(gone)}. Change these shots in the visual script (another real thing, or a 3D scene) before the voice is made.")
        letters = sum(len(s.narration) for s in script.scenes)
        words = sum(len(s.narration.split()) for s in script.scenes)
        self.log(f"SCRIPT READY: {self.name} \"{script.title}\", {len(script.scenes)} scenes, about {words / (2.3 if lang == 'ur' else 2.5) + 0.35 * len(script.scenes):.0f} s, "
                 f"{letters} characters of ElevenLabs credit. Visual script: {visual}\nTHE SCRIPT WITH PICTURES: {shoot.with_name('script.txt')}\nEVERY DETAIL (time, frames, camera, VFX, SFX): {shoot}")
        if gone and self.state.get("final"):  # the user has already said yes: this is for Claude alone, and only once
            raise Stop(f"CHANGE THE PICTURES: do not ask the user. Give these shots another picture in the visual script and run: new <file> --video {self.name} --final --format {self.state['shape']}. "
                       f"If nothing better exists, just run: go {self.name}")

    def _style(self) -> dict:
        """The classic look for every video, also for one with only real clips; accent, movement and colours differ each time."""
        v = variation.pick_variation(history.recent("template"), "heritage")
        v |= {"captionPosition": "lower", "transition": "fade", "accent": random.choice(CLASSIC)}
        grade = grading.pick_grade()
        grade["look"] = history.fresh(variation.CLASSIC_GRADES, "look")
        return {"variation": v, "grade": grade}

    # ------------------------------------------------------------ 2) the video

    def make(self) -> None:
        fmt, script = self.state["format"], self.script
        while True:
            matching.choose(script, self.work, config.SIZES[fmt], self.log)
            timeline = pipeline.prepare_project(self.work, [fmt], False, progress=pipeline.Progress(self.log))[fmt]
            script = self.script
            if self.state["look"] >= LOOKS:
                break
            tried = set(self.state["tried"])
            changed = eyes.improve(self.work, script, fmt, timeline, self.log, tried)
            script.save(self.work / "script.json")
            self.save(look=self.state["look"] + 1 if changed else LOOKS, tried=sorted(tried))
        d = pipeline.assets_dir(self.work, fmt)
        if self.state["layers"] != timeline["fingerprint"]:
            auto.add_layers(self.work, script, timeline, script.options.get("tone", ""), pipeline.Progress(self.log))
            for s, tl in zip(script.scenes, timeline["scenes"]):  # never leave out silently what the user has approved
                for m, p in zip(s.motions(), auto.motion_plan(s.motions(), tl.get("words") or [], tl["durationInFrames"] / timeline["fps"])):
                    if p is None:
                        self.log(f"LEFT OUT, no room in the voice of scene {s.id}: {m['kind']} \"{m.get('text') or m.get('start')}\". Change its word in the visual script.")
            self.save(layers=timeline["fingerprint"])
        edits = editing.load(self.work)
        own.build(self.work, script, timeline, edits, d, self.log)
        drawn = draw.pieces(d, timeline, script.options["variation"], edits, self.work / "drawn", self.log)
        self.log("🔊 sound ...")
        music = Path(self.state["music"]) if self.state["music"] else None
        edits["overlays"] = sound.tidy(edits["overlays"])
        sounds = sound.build(d, timeline, edits, music, self.work / "sound")
        final = draw.join(drawn, self.work / "sound" / "mix.wav", timeline["fps"], self.work / "final.mp4", self.log)

        assets = pipeline.voice_assets(False) + [Asset(**a) for a in json.loads((d / "assets.json").read_text(encoding="utf-8"))]
        assets += nature.ledger({(o.get("src") or "").removeprefix("sfx:") for o in edits["overlays"]})
        if music:
            assets.append(Asset(0, "audio", "User", f"Music: {music.name}", "user-provided", "", "The user must own the rights", ""))
        assets += proof.ledger(script)
        assets += broll.gather(script, config.SIZES[fmt], assets, self.log)
        visual = director.to_text(script, [s["durationInFrames"] / timeline["fps"] for s in timeline["scenes"]])
        plan = deliver.hand_over(self.folder, script, timeline, drawn, sounds, assets, final, visual)
        files = {(a.extra.get("query") or a.title).lower(): a.extra["file"] for a in assets if a.extra.get("file")}
        shooting.write(self.folder, script, timeline, edits["overlays"], files)
        davinci.write(self.folder, plan, sound.library())
        if not self.state.get("counted"):
            history.add({"template": script.options["variation"]["template"], "look": script.options["grade"]["look"],
                         "vfx": next((o.get("label") for o in edits["overlays"] if o.get("group") == "tpl"), None),
                         "kinds": " > ".join(m["kind"] for s in script.scenes for m in s.motions())})
        self.save(step="check", counted=True)
        self.log(f"VIDEO READY: {self.folder / 'final-video.mp4'}")

    def check(self) -> None:
        """The last look: measured, then seen second by second."""
        fmt, script = self.state["format"], self.script
        timeline = json.loads((pipeline.assets_dir(self.work, fmt) / "timeline.json").read_text(encoding="utf-8"))
        eyes.review(self.work / "final.mp4", self.work, script, fmt, timeline, self.log)
        self.save(step="done")

    # ------------------------------------------------------------ run

    def _shape(self, shape: str) -> None:
        """The user has chosen: the plan stays, real clips are looked for again in the new shape (upright clips for an upright video)."""
        fmt = "short" if shape == "short" else "long"
        if fmt != self.state["format"]:
            for f in ("picks.json", "choose.json", "edit.json"):
                (self.work / f).unlink(missing_ok=True)
            script = self.script
            script.options["formats"] = [fmt]
            script.save(self.work / "script.json")
        self.save(shape=shape, format=fmt)

    def twin(self) -> Video:
        """The same video in the other shape: script, voice and own scenes are taken over, so it costs no voice credit; clips and pictures are made for it."""
        other = "long" if self.state["format"] == "short" else "short"
        two, told = Video(f"{self.name}-{other}", self.log), hashlib.sha1((self.work / "script.json").read_bytes()).hexdigest()[:12]
        if two.state.get("twin_of") == told:
            return two
        two.work.mkdir(parents=True, exist_ok=True)
        for f in ("choose.json", "edit.json"):
            (two.work / f).unlink(missing_ok=True)
        for f in ("input.txt", "readings.json"):
            if (self.work / f).exists():
                shutil.copy2(self.work / f, two.work / f)
        for part, kinds in (("audio", "*"), ("questions", "*.json"), ("own", "s*_*.tsx")):
            (two.work / part).mkdir(exist_ok=True)
            for f in (self.work / part).glob(kinds):
                shutil.copy2(f, two.work / part / f.name)
        for f in (two.work / "audio").glob("*.json"):  # a recording knows its own place
            note = json.loads(f.read_text(encoding="utf-8"))
            note["path"] = str(two.work / "audio" / Path(note["path"]).name)
            f.write_text(json.dumps(note, ensure_ascii=False, indent=1), encoding="utf-8")
        script = self.script
        script.options["formats"] = [other]
        script.save(two.work / "script.json")
        two.save(**{k: self.state[k] for k in ("music", "voice", "style", "calm") if k in self.state}, step="make", shape=other, format=other, look=0, tried=[], layers="", counted=True, twin_of=told)
        return two

    def go(self, approved: bool = False, shape: str = "") -> None:
        if self.state.get("step") == "plan":
            self.plan()
        if self.state["step"] == "clips":
            self.clips()
        if self.state["step"] == "approve":
            if not (approved or self.state.get("final")):
                raise Stop(f"APPROVAL: show the user the narration and what is seen in every scene. Only after a clear yes run: go {self.name} --approved --format short|long|both. "
                           f"For changes: write the new text to a file and run: new <file> --video {self.name}"
                           + ("" if self.state.get("shape") else "\n" + self._ask_shape()))
            if not (shape or self.state.get("shape")):
                raise Stop(self._ask_shape())
            self._shape(shape or self.state["shape"])
            script = self.script
            script.approved = True
            script.save(self.work / "script.json")
            self.save(step="make")
        elif shape and shape != self.state["format"] and _base(self.name) == self.name:  # asked for later: the other shape is added
            self.save(shape="both")
        done = self.folder / "final-video.mp4"
        if self.state["step"] not in ("plan", "clips", "approve") and done.exists() and any(f.stat().st_mtime > done.stat().st_mtime for f in (self.work / "own").glob("s*_*.tsx")):
            self.save(step="make")  # a scene was corrected after the video was ready: draw what changed again
        if self.state["step"] == "make":
            self.make()
        if self.state["step"] == "check":
            self.check()
        if self.state.get("shape") == "both" and self.state["step"] == "done":  # the first one is ready, now the same in the other shape
            two = self.twin()
            self.log(f"THE OTHER SHAPE: {two.name}")
            two.go()

    def _ask_shape(self) -> str:
        return ("SHAPE: ask the user together with the script which video they want: " + "; ".join(f"{k} = {v}" for k, v in SHAPES.items())
                + f". Then run: go {self.name} --approved --format short|long|both")


def tidy() -> list[str]:
    """Work files of old videos go; the finished videos in the user's folder are never touched."""
    names = videos()
    kept = list(dict.fromkeys(_base(n) for n in names))[:KEEP]
    gone = [n for n in names if _base(n) not in kept]
    for name in gone:
        shutil.rmtree(_shelf() / name, ignore_errors=True)
    return gone


