"""The user's folder: video-1 with the finished video, every piece in its own folder, and the DaVinci files.

  video-1/
    final-video.mp4
    1 Script/          narration and visual script
    2 Scenes/          every scene as its own film, without captions
    3 Voice/           the voice of every scene
    4 Real Clips/      Scene 01/ ...   the real clips as they were downloaded
    5 Real Images/     Scene 01/ ...
    6 Captions/        transparent films, the cards, and an .srt
    7 DaVinci/         video-1.fcpxml (File > Import > Timeline in any DaVinci) and the plan for the ZAM Video button
    8 Music/           only when the user gave a song
    9 AI Clips/        only when the user made scenes with the prompts of "1 Script/ai-prompts.txt"
    publish.txt, licenses.json
  Sound Effects/       one library for all videos, next to them
"""
from __future__ import annotations

import os
import re
import shutil
from pathlib import Path

from . import publish
from .models import Asset, Script

AI_CLIPS = "9 AI Clips"  # what the user made with the prompts (prompts.py); never emptied
SCRIPT, SCENES, VOICE, CLIPS, IMAGES, CAPTIONS, MUSIC, DAVINCI = (
    "1 Script", "2 Scenes", "3 Voice", "4 Real Clips", "5 Real Images", "6 Captions", "8 Music", "7 DaVinci")


def safe(text: str, longest: int = 60) -> str:
    return re.sub(r"\s+", " ", re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", text)).strip(" .")[:longest].strip() or "file"


def put(src: Path, out: Path) -> Path:
    """The same file at a second place; a link when possible, so that nothing takes the space twice."""
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        out.unlink(missing_ok=True)
    except PermissionError:
        raise RuntimeError(f"{out.name} is open in another program (DaVinci?). Close the project there and run the same command again.") from None
    try:
        os.link(src, out)
    except OSError:
        shutil.copy2(src, out)
    return out


def srt(words: list[dict], out: Path) -> None:
    """Plain subtitles, up to seven words a line."""
    def clock(t: float) -> str:
        ms = round(t * 1000)
        return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    rows, cur = [], []
    for w in words:
        if cur and (len(cur) >= 7 or w["start"] - cur[-1]["end"] > 0.6 or cur[-1]["text"][-1:] in ".?!۔؟"):
            rows.append(cur)
            cur = []
        cur.append(w)
    rows += [cur] if cur else []
    out.write_text("\n".join(f"{n}\n{clock(r[0]['start'])} --> {clock(r[-1]['end'])}\n{' '.join(w['text'] for w in r)}\n" for n, r in enumerate(rows, 1)),
                   encoding="utf-8-sig")


def hand_over(folder: Path, script: Script, timeline: dict, drawn: list[dict], sounds: list[dict], assets: list[Asset], final: Path, visual: str) -> dict:
    """Fills the folder of the video and returns the plan of the DaVinci project: bins (folders) and tracks."""
    for name in (SCENES, VOICE, CLIPS, IMAGES, CAPTIONS, MUSIC):  # pieces of an earlier version of the same video
        if (folder / name).exists():
            shutil.rmtree(folder / name, ignore_errors=True)
    write_script(folder, script, visual)
    publish.write_kit(folder, script, assets)
    bins: dict[tuple, list[str]] = {}

    def keep(src: str | Path, *where: str) -> str:
        *path, name = where
        out = put(Path(src), folder.joinpath(*path, name))
        bins.setdefault(tuple(path), []).append(str(out))
        return str(out)

    tracks: dict[str, dict] = {}

    def lay(kind: str, track: str, clip: dict) -> None:
        tracks.setdefault(track, {"type": kind, "name": track, "clips": []})["clips"].append(clip)
    titles = {s.id: s for s in script.scenes}
    for p in drawn:
        scene = f"Scene {p['scene']:02d}"
        if p["layer"] == "picture":
            kinds = ", ".join(m["kind"] for m in titles[p["scene"]].motions()) or "real clips"
            file = keep(p["file"], SCENES, f"{scene}.mp4")
            lay("video", "Scenes", {"file": file, "start": p["start"], "frames": p["frames"], "name": f"{scene} ({kinds})", "color": "Teal"})
        elif p["layer"] == "captions":
            file = keep(p["file"], CAPTIONS, f"{scene} captions.mov")
            lay("video", "Captions", {"file": file, "start": p["start"], "frames": p["frames"], "name": f"{scene} captions", "color": "Yellow"})
        else:
            file = keep(p["file"], CAPTIONS, f"Card {p['name']}.mov")
            lay("video", "Cards", {"file": file, "start": p["start"], "frames": p["frames"], "name": f"Card {p['name']}", "color": "Orange"})
    srt(timeline["words"], folder / CAPTIONS / "captions.srt")

    lanes: list[int] = []  # overlapping sound effects go to the next track
    for c in sorted(sounds, key=lambda c: c["start"]):
        clip = {"start": c["start"], "frames": c["frames"], "name": c["name"], "db": c["db"]}
        if c["group"] == "Voice":
            lay("audio", "Voice", {**clip, "file": keep(c["file"], VOICE, f"Scene {c['scene']:02d}.wav"), "color": "Green"})
        elif c["group"] == "Sound effects":
            lane = next((n for n, end in enumerate(lanes) if end <= c["start"]), len(lanes))
            lanes[lane:lane + 1] = [c["start"] + c["frames"]]
            lay("audio", f"Sound effects {lane + 1}", {**clip, "file": c["file"], "color": "Purple"})
        elif c["group"] == "Ambience":
            lay("audio", "Ambience", {**clip, "file": c["file"], "color": "Blue"})
        else:
            lay("audio", c["group"], {**clip, "file": keep(c["file"], MUSIC, f"{safe(c['name'])}.wav"), "color": "Blue"})

    seen: set[str] = set()
    count: dict[tuple, int] = {}
    for a in assets:
        src = Path(a.local_file) if a.local_file else None
        if a.kind not in ("video", "image") or not src or not src.exists() or str(src) in seen:
            continue
        seen.add(str(src))
        where = (CLIPS if a.kind == "video" else IMAGES, f"Scene {a.scene_id:02d}")
        count[where] = count.get(where, 0) + 1
        about = safe(a.extra.get("query") or a.title, 40)
        first = f"B-roll {a.extra['broll']}" if a.extra.get("broll") else f"{count[where]:02d}"
        file = keep(src, *where, f"{first} {about} ({safe(a.source, 20)}, {safe(a.author, 30)}){src.suffix}")
        a.extra["file"] = Path(file).relative_to(folder).as_posix()
    for f in sorted((folder / AI_CLIPS).rglob("*")):
        if f.suffix.lower() in (".mp4", ".mov", ".webm", ".png", ".jpg", ".jpeg"):
            bins.setdefault(f.parent.relative_to(folder).parts, []).append(str(f))
    put(final, folder / "final-video.mp4")
    order = ["Voice", *sorted(t for t in tracks if t.startswith("Sound effects")), "Ambience", "Music"]
    ready = [tracks[t] for t in ("Scenes", "Captions", "Cards") if t in tracks] + [tracks[t] for t in order if t in tracks]
    return {
        "name": f"{folder.name} {safe(script.title, 50)}", "folder": str(folder), "width": timeline["width"], "height": timeline["height"],
        "fps": timeline["fps"], "frames": timeline["durationInFrames"], "tracks": ready,
        "bins": [{"path": list(k), "files": v} for k, v in sorted(bins.items())],
        "markers": [{"frame": s["from"], "name": f"Scene {s['id']}", "note": titles[s["id"]].narration[:200]} for s in timeline["scenes"]],
    }


def write_script(folder: Path, script: Script, visual: str) -> Path:
    where = folder / SCRIPT
    where.mkdir(parents=True, exist_ok=True)
    (where / "voice-over.txt").write_text(f"{script.title}\n\n" + "\n\n".join(s.narration for s in script.scenes) + "\n", encoding="utf-8")
    out = where / "visual-script.txt"
    out.write_text(visual + "\n", encoding="utf-8")
    return out
