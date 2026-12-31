"""All the sound of one video from one list: the voice of every scene, the sound effects, the bed of wind or rain, the music.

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
    return text.replace(", loop", "").replace(" (real)", "")


def names() -> set[str]:
    return {*nature.SYNTH, *sfx.LIBRARY}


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


HUSH = 0.22  # the loudest an effect may be in a calm video


def tidy(overlays: list[dict], calm: bool = False) -> list[dict]:
    """One bed of air under the whole video, never the same loop once more for every scene; a calm video gets soft wind and no loud effect."""
    out, beds = [], 0
    for o in overlays:
        name = (o.get("src") or "").removeprefix("sfx:")
        if o.get("type") == "sfx" and not o.get("hidden") and name:
            if name.startswith("amb_"):
                beds += 1
                if beds > 1:
                    continue
                if calm and name == "amb_wind":
                    o = o | {"src": "sfx:amb_breeze"}
            elif calm:
                o = o | {"volume": min(HUSH, o.get("volume") or HUSH)}
        out.append(o)
    return out


def build(d: Path, timeline: dict, edits: dict, music: Path | None, out: Path) -> list[dict]:
    """Writes out/voice/*.wav, out/music/*.wav and out/mix.wav; returns the clips: {group, name, file, start, frames, db}."""
    fps, total = timeline["fps"], timeline["durationInFrames"]
    size = round(total / fps * RATE)
    starts = {s["id"]: s["from"] for s in timeline["scenes"]}
    parts: list[dict] = []

    for s in timeline["scenes"]:
        parts.append({"group": "Voice", "scene": s["id"], "name": f"Scene {s['id']:02d} voice", "start": s["from"], "frames": s["durationInFrames"],
                      "wave": read(d / s["audio"]), "gain": 1.0})
    for o in edits["overlays"]:
        if o.get("type") != "sfx" or o.get("hidden") or not (o.get("src") or "").startswith("sfx:"):
            continue
        name = o["src"].removeprefix("sfx:")
        at = max(0, starts.get(o.get("anchorScene"), 0) + round((o.get("offset") or 0) * fps) if o.get("anchorScene") else round(o["start"] * fps))
        if at >= total - 2:
            continue
        wave, volume = read(shelf(name)), o.get("volume") or 1.0
        if name.startswith("amb_"):
            lap = round(len(wave) / RATE * fps)  # the file is a loop: laid one after the other it has no seam
            for at in range(0, total, lap):
                frames = min(lap, total - at)
                piece = wave[:round(frames / fps * RATE)].copy()
                soft = np.linspace(0, 1, min(RATE, len(piece)))[:, None]  # comes and goes softly
                if at == 0:
                    piece[:len(soft)] *= soft
                if at + frames == total:
                    piece[-len(soft):] *= soft[::-1]
                parts.append({"group": "Ambience", "name": label(name), "file": shelf(name), "start": at, "frames": frames, "wave": piece, "gain": volume})
            continue
        frames = min(int(len(wave) / RATE * fps), max(2, round(o["duration"] * fps)), total - at)
        parts.append({"group": "Sound effects", "scene": o.get("anchorScene"), "name": label(name), "file": shelf(name), "start": at, "frames": frames,
                      "wave": wave[:round(frames / fps * RATE)], "gain": volume})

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
