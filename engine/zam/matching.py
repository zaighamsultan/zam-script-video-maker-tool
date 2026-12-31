"""Choosing the picture: Claude looks at the small pictures of every search before anything is downloaded.

choose() puts the first results of each search on sheets and asks which one proves the words. The answers are kept
in picks.json; rank() then puts the chosen one first everywhere. Nothing big is downloaded for a picture nobody wanted.
"""
from __future__ import annotations

import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable

import requests

from . import config, rules
from .sources import USER_AGENT, Candidate

SHOWN = 6   # how many results of one search are looked at; two of them photos where a photo may stand
ROUNDS = 2  # a search that found nothing good is replaced this many times
picks: dict[str, str] = {}  # search -> "Source:id", and search + MIDDLE -> how high the main thing is in it (0..100)
MIDDLE = "#middle"
INSTEAD = "#instead"  # a B-roll search that found nothing -> the one that replaced it, so that a changed script does not ask again
PAGE = "#page"  # search + PAGE -> where the chosen one can be seen

_SCHEMA = {
    "type": "object",
    "properties": {"searches": {"type": "array", "items": {
        "type": "object",
        "properties": {"n": {"type": "integer"}, "best": {"type": "integer"}, "better": {"type": "string"}, "middle": {"type": "integer"}},
        "required": ["n", "best", "better", "middle"], "additionalProperties": False}}},
    "required": ["searches"], "additionalProperties": False,
}

_SYSTEM = f"""You are the picture editor of a documentary channel. Every search has a number n; its results are the cells n.1, n.2 ...
on the sheets ("film" moves, "photo" is still). For each search you are told the words heard and what should be seen.

{rules.text("event", "real", "words")}

For every n answer:
- best: the number after the dot of the one result that proves the words best: real, clear, one subject, well lit, no big watermark
  or foreign text, not computer-made. Take a film before a photo when both prove it equally well. Never the same picture for two
  searches. 0 when none of them would make a viewer think of these words.
- better: only when best is 0: a new ENGLISH search of 2 to 4 simple words for a common, filmable thing. Otherwise "".
- middle: how high the thing that matters sits in the chosen picture, 0 = at the top, 50 = in the middle, 100 = at the bottom. A tall
  photo is cut to the screen around this height (a person: the chest, so that the head stays in)."""


def thumb_path(c: Candidate) -> Path:
    return config.CACHE_DIR / "thumbs" / (hashlib.sha1(c.thumb.encode()).hexdigest()[:16] + ".jpg")


def fetch_thumb(c: Candidate) -> Path | None:
    path = thumb_path(c)
    if path.exists():
        return path
    try:
        r = requests.get(c.thumb, timeout=30, headers={"User-Agent": USER_AGENT})
        r.raise_for_status()
    except requests.RequestException:
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(r.content)
    return path


def rank(candidates: list[Candidate], text: str = "", log: Callable[[str], None] = print) -> list[Candidate]:
    """The one chosen for this very search first, the ones chosen for other searches last (never one clip for two moments); the rest as they came."""
    mine = {picks.get(k) for k in (text, *text.split(", "))} - {None, ""}
    others = set(picks.values()) - mine
    return sorted(candidates, key=lambda c: (c.key not in mine, c.key in others))


def scene_text(keywords: list[str]) -> str:
    return ", ".join(keywords)


def load(project: Path) -> None:
    file = project / "picks.json"
    picks.clear()
    picks.update(json.loads(file.read_text(encoding="utf-8")) if file.exists() else {})


def wanted(script) -> list[dict]:
    """Every search of the video once: {scene, want, heard, item?}; the shape eyes.apply understands."""
    from . import motion_media
    out, seen = [], set()

    def add(scene, want: str, **more) -> None:
        if want and want.lower() not in seen:
            seen.add(want.lower())
            out.append({"scene": scene.id, "want": want, "heard": scene.narration, **more})
    told = {(p["scene"], p["key"]): p["see"] for p in script.options.get("pictures") or []}
    for scene in script.scenes:
        at_word = {b["show"]: b["word"] for b in scene.beats}
        if not scene.motion or scene.motions()[0].get("start", "") != "":  # a 3D scene from the first word hides the clips behind it
            for k in scene.broll_keywords[:6]:
                add(scene, k, moment=told.get((scene.id, f"clip {at_word.get(k, '')}"), ""))
        for m, motion in enumerate(scene.motions()):
            if motion["kind"] in motion_media.KINDS and motion["kind"] not in motion_media.BACKDROP:
                for i, item in enumerate(motion.get("items") or []):
                    if motion["kind"] == "own" and not item.get("image"):  # drawn, not filmed
                        continue
                    if motion["kind"] == "gallery" and i and i == len(motion["items"]) - 1:
                        continue
                    add(scene, item.get("image") or item["label"], item=(m, i), full=motion["kind"] in motion_media.FULL,
                        film=motion["kind"] != "evolution", label=item["label"])
        for p in script.options.get("pictures") or []:  # the extra clips for the folders of the editor (broll.py)
            if p["scene"] == scene.id and p.get("broll"):
                add(scene, p["broll"], extra=p, moment=p["see"])
    return out


def choose(script, project: Path, size: tuple[int, int], log: Callable[[str], None] = print) -> None:
    """Ask Claude for the best result of every new search. Raises llm.Waiting until the answer is there."""
    from . import eyes, llm, motion_media, sources
    load(project)
    for p in script.options.get("pictures") or []:
        p["broll"] = picks.get(p["broll"] + INSTEAD, p["broll"])
    work = project / "check"
    work.mkdir(exist_ok=True)
    state = project / "choose.json"
    done = json.loads(state.read_text(encoding="utf-8")) if state.exists() else {"round": 0, "tried": []}
    while done["round"] <= ROUNDS:
        new = [w for w in wanted(script) if w["want"] not in picks]
        if not new:
            return
        log(f"🔎 {len(new)} searches ...")

        def find(w: dict) -> list[Candidate]:
            if "item" in w:
                got = motion_media.candidates(w["want"], w["film"], log, *([size] if w["full"] else []))
                films, photos = [c for c in got if c.kind == "video"], [c for c in got if c.kind == "image"]
                got = films[:SHOWN - min(2, len(photos))] + photos
            else:
                got = sources.search_all([w["want"]], size, log)
                films = [c for c in got if c.kind == "video"]
                got = films or got
            return got[:SHOWN]
        with ThreadPoolExecutor(3) as pool:  # friendly to the free sources
            found = list(pool.map(find, new))
        with ThreadPoolExecutor(8) as pool:
            thumbs = list(pool.map(lambda c: fetch_thumb(c), [c for row in found for c in row]))
        cells, lines, at = [], [], 0
        for n, (w, row) in enumerate(zip(new, found), 1):
            shown = 0
            for k, c in enumerate(row, 1):
                if thumbs[at]:
                    cells.append((f"{n}.{k} {'film' if c.kind == 'video' else 'photo'}", thumbs[at]))
                    shown += 1
                at += 1
            lines.append(f'{n}: search "{w["want"]}"' + (f' (label on screen: {w["label"]})' if w.get("label") else "")
                         + '; ' + (f'the line of the story it must show: "{w["moment"]}"' if w.get("moment") else f'heard: "{w["heard"]}"') + f'; {shown} results')
        answer = llm.look(_SYSTEM, f"Video: {script.title}\n\n" + "\n".join(lines),
                          eyes.sheets(cells, work, f"choose{done['round']}", columns=SHOWN, per_sheet=SHOWN * 6, cell=(260, 160 if size[0] > size[1] else 330)), _SCHEMA)
        said = {a["n"]: a for a in answer["searches"]}
        weak, again = [], 0
        for n, (w, row) in enumerate(zip(new, found), 1):
            a = said.get(n, {"best": 1, "better": ""})
            if 1 <= a["best"] <= len(row):
                picks[w["want"]] = row[a["best"] - 1].key
                picks[w["want"] + PAGE] = row[a["best"] - 1].page_url
                picks[w["want"] + MIDDLE] = str(min(100, max(1, a.get("middle", 40))))
            elif a["better"].strip() and done["round"] < ROUNDS:
                again += 1
                if "extra" in w:
                    w["extra"]["broll"] = picks[w["want"] + INSTEAD] = " ".join(a["better"].lower().split()[:5])
                else:
                    weak.append({"n": n, "ok": False, "better": a["better"]})
            else:
                picks[w["want"]] = ""  # nothing better exists: the sources' own first result
        tried = set(done["tried"])
        eyes.apply(script, new, weak, tried, generic=False)  # the search asked for, never just any pretty clip
        for a in weak:  # a replacement that was refused (a name nobody said) keeps the old search
            if any(w["want"] == new[a["n"] - 1]["want"] for w in wanted(script)):
                picks[new[a["n"] - 1]["want"]] = ""
        done = {"round": done["round"] + 1, "tried": sorted(tried)}
        script.save(project / "script.json")
        (project / "picks.json").write_text(json.dumps(picks, ensure_ascii=False, indent=1), encoding="utf-8")
        state.write_text(json.dumps(done), encoding="utf-8")
        log(f"   ✅ {len(new) - again} chosen" + (f", {again} searched again" if again else ""))
