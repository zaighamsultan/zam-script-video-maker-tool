"""Drawing: every scene is its own film, the captions and the cards are their own transparent films, then all of it becomes one video.

A piece whose content did not change is not drawn again, so a stopped or changed video goes on where it was.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Callable

from . import config, media

NEAR = 2.5  # seconds around a scene in which another layer can still be seen in it (flights from one scene to the next)


def _sources() -> str:
    h = hashlib.sha1()
    for f in sorted((config.RENDERER / "src").rglob("*.ts*")):
        if f.parent.name == "own":  # scenes of one video: only the piece that shows one depends on it (ownKey in the layer)
            continue
        h.update(f.read_bytes())
    return h.hexdigest()[:12]


def _key(d: Path, props: dict, lo: int, hi: int, layer: str, version: str, card: dict | None = None) -> str:
    """Everything this piece is made of."""
    tl, fps = props["timeline"], props["timeline"]["fps"]
    start = {s["id"]: s["from"] for s in tl["scenes"]}
    a, b = lo - NEAR * fps, hi + NEAR * fps
    parts: list = [version, layer, lo, hi, props["style"], tl["width"], tl["height"], tl["language"]]
    if card:
        return hashlib.sha1(json.dumps([*parts, card], sort_keys=True).encode()).hexdigest()
    if layer == "captions":
        parts += [[w for w in tl["words"] if a <= w["start"] * fps <= b], [s for s in tl["scenes"] if s["from"] < b and s["from"] + s["durationInFrames"] > a]]
        return hashlib.sha1(json.dumps(parts, sort_keys=True).encode()).hexdigest()
    scenes = [s for s in tl["scenes"] if s["from"] < b and s["from"] + s["durationInFrames"] > a]
    layers = []
    for o in props["edit"]["overlays"]:
        if o["type"] in ("sfx", "card"):
            continue
        at = start.get(o.get("anchorScene"), 0) + (o.get("offset") or 0) * fps if o.get("anchorScene") else o["start"] * fps
        if at < b and at + o["duration"] * fps > a:
            layers.append(o)
    text = json.dumps([len(tl["scenes"]), scenes, layers], sort_keys=True)
    files = [(f.name, f.stat().st_size) for f in sorted(d.iterdir()) if f.is_file() and f'"{f.name}"' in text]
    return hashlib.sha1(json.dumps([*parts, text, files], sort_keys=True).encode()).hexdigest()


def pieces(d: Path, timeline: dict, style: dict, edits: dict, out: Path, log: Callable[[str], None] = print) -> list[dict]:
    """Draws what is missing. Returns {layer, scene, name, file, start, frames}."""
    out.mkdir(parents=True, exist_ok=True)
    props = {"timeline": timeline, "style": style, "edit": edits, "brand": None}
    fps, version = timeline["fps"], _sources()
    start = {s["id"]: s["from"] for s in timeline["scenes"]}
    todo, items = [], []

    def add(layer: str, name: str, lo: int, hi: int, scene: int, card: dict | None = None) -> None:
        ext = "mp4" if layer == "picture" else "mov"
        key = _key(d, props, lo, hi, layer, version, card)
        file = out / f"{layer}_{name}.{ext}"
        note = file.with_suffix(".key")
        items.append({"layer": layer, "scene": scene, "name": name, "file": str(file), "start": lo, "frames": hi - lo + 1})
        if not (file.exists() and note.exists() and note.read_text() == key):
            note.unlink(missing_ok=True)
            todo.append({"out": str(file), "note": str(note), "key": key, "from": lo, "to": hi, "alpha": layer != "picture",
                         "props": {"layer": layer, **({"cardId": card["id"]} if card else {})}})
    for s in timeline["scenes"]:
        lo, hi = s["from"], s["from"] + s["durationInFrames"] - 1
        add("captions", f"{s['id']:02d}", lo, hi, s["id"])
    cards = [o for o in edits["overlays"] if o["type"] == "card" and not o.get("hidden")]
    for n, o in enumerate(cards, 1):
        lo = start.get(o.get("anchorScene"), 0) + round((o.get("offset") or 0) * fps) if o.get("anchorScene") else round(o["start"] * fps)
        hi = min(timeline["durationInFrames"], lo + max(2, round(o["duration"] * fps))) - 1
        if hi > lo:
            add("card", f"{n:02d}", lo, hi, o.get("anchorScene") or 0, o)
    for s in timeline["scenes"]:
        add("picture", f"{s['id']:02d}", s["from"], s["from"] + s["durationInFrames"] - 1, s["id"])
    if not todo:
        return items
    frames = sum(x["to"] - x["from"] + 1 for x in todo)
    log(f"🎬 drawing {len(todo)} pieces ({frames} frames) ...")
    job = out / "job.json"
    job.write_text(json.dumps({"publicDir": str(d.resolve()), "props": props, "concurrency": max(1, min(4, (os.cpu_count() or 4) // 4)),
                               "items": todo}, ensure_ascii=False), encoding="utf-8")
    proc = subprocess.Popen([shutil.which("node"), "render.mjs", str(job.resolve())], cwd=config.RENDERER, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    tail: list[str] = []
    for line in proc.stdout:
        if not (line := line.strip()):
            continue
        tail = [*tail, line][-25:]
        if "%" in line and "/" in line:
            log(f"   {line}")
    if proc.wait():
        raise RuntimeError("drawing stopped; what is finished is kept, run the same command again.\n" + "\n".join(tail[-12:]))
    return items


def stills(d: Path, timeline: dict, style: dict, edits: dict, wanted: list[tuple[Path, int]]) -> None:
    """Single frames of the picture layer, for a look before everything is drawn."""
    job = wanted[0][0].parent / "stills.json"
    props = {"timeline": timeline, "style": style, "edit": edits, "brand": None, "layer": "picture"}
    job.write_text(json.dumps({"publicDir": str(d.resolve()), "props": props, "items": [],
                               "stills": [{"out": str(f.resolve()), "frame": n} for f, n in wanted]}, ensure_ascii=False), encoding="utf-8")
    done = subprocess.run([shutil.which("node"), "render.mjs", str(job.resolve())], cwd=config.RENDERER, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if done.returncode:
        raise RuntimeError("a scene could not be drawn:\n" + "\n".join((done.stdout + done.stderr).strip().splitlines()[-14:]))


def _listing(items: list[dict], out: Path) -> Path:
    out.write_text("".join(f"file '{Path(i['file']).name}'\n" for i in items), encoding="utf-8")
    return out


def join(items: list[dict], mix: Path, fps: int, out: Path, log: Callable[[str], None] = print) -> Path:
    """Scenes + captions + cards + sound = the finished video."""
    log("🎞️ putting the video together ...")
    folder = Path(items[0]["file"]).parent
    pictures, captions, cards = ([i for i in items if i["layer"] == k] for k in ("picture", "captions", "card"))
    args = ["-f", "concat", "-safe", "0", "-i", _listing(pictures, folder / "pictures.txt").name,
            "-f", "concat", "-safe", "0", "-i", _listing(captions, folder / "captions.txt").name, "-i", str(mix.resolve())]
    graph, last = ["[0:v][1:v]overlay=format=auto:eof_action=pass[v0]"], "v0"
    for n, c in enumerate(cards, 1):
        args += ["-i", Path(c["file"]).name]
        a, b = c["start"] / fps, (c["start"] + c["frames"]) / fps
        graph.append(f"[{n + 2}:v]setpts=PTS+{a:.4f}/TB[c{n}];[{last}][c{n}]overlay=format=auto:eof_action=pass:enable='between(t,{a:.4f},{b:.4f})'[v{n}]")
        last = f"v{n}"
    tmp = folder / "final.part.mp4"
    media.ffmpeg(*args, "-filter_complex", ";".join(graph) + f";[{last}]format=yuv420p[out]", "-map", "[out]", "-map", "2:a", "-r", str(fps),
                 "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", "-shortest", tmp.name, cwd=folder)
    out.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(tmp), out)
    return out
