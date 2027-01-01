"""All the sound of one video from one list: the voice of every scene, the few sound effects, the music.

The voice stands in front, and between the sentences it is silent. An effect is heard only where a scene has chosen it for its own event.

The same list makes the mix of the finished video and the audio tracks in DaVinci, so both sound the same.
"""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import numpy as np

from . import config, media, nature, sfx

RATE = 48000
FOLDER = "Sound Effects"  # one library in the user's folder, shared by every video


def library() -> Path:
    path = config.FOLDER / FOLDER
    path.mkdir(parents=True, exist_ok=True)
    return path


def label(name: str) -> str:
    text = (nature.SYNTH.get(name) or nature.REAL.get(name) or sfx.LIBRARY[name])[0]
    return text.replace(" (real)", "")


def shelf(name: str) -> Path:
    """The sound in the shared library; made or fetched the first time."""
    out = library() / f"{label(name)}.wav"
    if not out.exists():
        shutil.copy(sfx.path(name), out)
    return out


def fill_library() -> int:
    """Every sound that needs no internet, ready for the user's own editing too."""
    for name in (*nature.SYNTH, *sfx.LIBRARY):
        shelf(name)
    return len(list(library().glob("*.wav")))


def read(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2)


def write(x: np.ndarray, out: Path, limit: bool = False) -> Path:
    out.parent.mkdir(parents=True, exist_ok=True)
    af = ["-af", media.LIMITER] if limit else []
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-i", "-", *af, "-c:a", "pcm_s24le", str(out)],
                       input=x.astype("<f4").tobytes(), capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.decode(errors="replace")[-300:])
    return out


def _db(x: float) -> float:
    return round(20 * float(np.log10(max(x, 1e-4))), 1)


def _long(source: np.ndarray, n: int) -> np.ndarray:
    return np.tile(source, (n // len(source) + 1, 1))[:n].copy()


MOST = 2  # effects in one scene


def tidy(overlays: list[dict]) -> list[dict]:
    """Silence is the ground, the voice comes first. Only sounds that a scene has chosen for its own event stay ("chosen"),
    at most two in a scene; never a bed of wind under the video, never a noise at a cut."""
    out, heard = [], {}
    for o in overlays:
        if o.get("type") == "sfx" and (o.get("src") or "").startswith("sfx:"):
            scene = o.get("anchorScene")
            if not o.get("chosen") or o["src"].removeprefix("sfx:") not in sfx.NAMES or heard.get(scene, 0) >= MOST:
                continue
            heard[scene] = heard.get(scene, 0) + 1
        out.append(o)
    return out


def _strength(x: np.ndarray) -> float:
    """How loud the loudest 0.3 seconds are."""
    n = max(1, int(RATE * 0.3))
    e = np.concatenate([[0.0], np.cumsum((x.astype(np.float64) ** 2).mean(1))])
    n = min(n, len(e) - 1)
    return float(np.sqrt(max(0.0, (e[n:] - e[:-n]).max()) / max(1, int(RATE * 0.3)))) if n > 0 else 0.0


def _under_voice(words: list[dict], at: float, n: int) -> np.ndarray:
    """1 in a pause, 0.4 while somebody speaks: an effect never stands in front of a word."""
    t = at + np.arange(0, n, 480) / RATE
    talk = np.zeros(len(t))
    for w in words:
        talk[(t > w["start"] - 0.08) & (t < w["end"] + 0.08)] = 1
    soft = np.convolve(np.pad(talk, 12, "edge"), np.ones(25) / 25, "valid")
    return (1 - 0.6 * np.interp(np.arange(n), np.arange(len(t)) * 480, soft))[:, None]


def build(d: Path, timeline: dict, edits: dict, music: Path | None, out: Path) -> list[dict]:
    """Writes out/voice/*.wav, out/music/*.wav and out/mix.wav; returns the clips: {group, name, file, start, frames, db}."""
    fps, total = timeline["fps"], timeline["durationInFrames"]
    size = round(total / fps * RATE)
    starts = {s["id"]: s["from"] for s in timeline["scenes"]}
    parts: list[dict] = []

    for s in timeline["scenes"]:
        parts.append({"group": "Voice", "scene": s["id"], "name": f"Scene {s['id']:02d} voice", "start": s["from"], "frames": s["durationInFrames"],
                      "wave": read(d / s["audio"]), "gain": 1.0})
    spoken = float(np.median([_strength(p["wave"]) for p in parts])) if parts else 0.1
    for o in edits["overlays"]:
        if o.get("type") != "sfx" or o.get("hidden") or not (o.get("src") or "").startswith("sfx:"):
            continue
        name = o["src"].removeprefix("sfx:")
        at = max(0, starts.get(o.get("anchorScene"), 0) + round((o.get("offset") or 0) * fps) if o.get("anchorScene") else round(o["start"] * fps))
        if at >= total - 2:
            continue
        wave, volume = read(shelf(name)), o.get("volume") or 1.0
        frames = min(int(len(wave) / RATE * fps), max(2, round(o["duration"] * fps)), total - at)
        piece = wave[:round(frames / fps * RATE)].copy()
        end = min(len(piece), int(RATE * min(2.0, 0.4 * frames / fps)))
        piece[-end:] *= (np.linspace(1, 0, end) ** 2)[:, None]  # rings out, is never cut off
        same = 0.55 * spoken / max(_strength(piece), 1e-4)  # volume 1 = clearly below the voice, whatever the file is like
        piece *= _under_voice(timeline["words"], at / fps, len(piece))
        parts.append({"group": "Sound effects", "scene": o.get("anchorScene"), "name": label(name), "file": shelf(name), "start": at, "frames": frames,
                      "wave": piece, "gain": volume * same})

    if music:
        wave = _long(read(music), size) * 0.25
        talk = np.zeros(size // 480 + 1)
        for w in timeline["words"]:  # quieter while somebody speaks, back up in the pauses
            talk[int(max(0, w["start"] - 0.25) * 100):int((w["end"] + 0.35) * 100)] = 1
        talk = np.convolve(np.pad(talk, 20, "edge"), np.ones(41) / 41, "valid")
        level = 1 - 0.65 * np.interp(np.arange(size), np.arange(len(talk)) * 480, talk)
        wave *= (level * np.minimum(1, np.arange(size)[::-1] / (2 * RATE)))[:, None]
        parts.append({"group": "Music", "name": music.stem, "start": 0, "frames": total, "wave": wave, "gain": 1.0})

    def mixed(gain: float) -> np.ndarray:
        x = np.zeros((size, 2), np.float32)
        for p in parts:
            at = round(p["start"] / fps * RATE)
            w = p["wave"][:size - at]
            x[at:at + len(w)] += w * p["gain"] * gain
        return x
    mix = write(mixed(1), out / "mix.wav")
    now = media.loudness(mix)
    gain = 10 ** (max(-12.0, min(9.0, -14.0 - now)) / 20) if now is not None else 1.0  # -14 LUFS, the level of YouTube
    write(mixed(gain), mix, limit=True)
    clips = []
    for p in parts:
        clip = {k: p[k] for k in ("group", "name", "start", "frames", "scene") if p.get(k) is not None}
        if "file" in p:
            clip |= {"file": str(p["file"]), "db": _db(p["gain"] * gain)}
        else:  # level already in the file: these clips stand at 0 dB in DaVinci
            clip |= {"file": str(write(p["wave"] * gain, out / p["group"].lower() / f"{p['name']}.wav", limit=True)), "db": 0.0}
        clips.append(clip)
    return clips
