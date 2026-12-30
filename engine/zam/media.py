"""FFmpeg/ffprobe چلانے کے چھوٹے helpers۔"""
from __future__ import annotations

import re
import subprocess
from pathlib import Path


def run(cmd: list[str], cwd: Path | None = None) -> None:
    """کوئی command چلائیں؛ fail ہو تو FFmpeg کا آخری error دکھائیں۔"""
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True,
                            encoding="utf-8", errors="replace")
    if result.returncode != 0:
        tail = "\n".join(result.stderr.strip().splitlines()[-15:])
        raise RuntimeError(f"Command fail ہوئی: {cmd[0]}\n{tail}")


def ffmpeg(*args: str, cwd: Path | None = None) -> None:
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], cwd=cwd)


MAX_FLASHES = 3  # ایک سیکنڈ میں اس سے زیادہ چمک مرگی کے مریضوں کے لیے خطرناک ہے (WCAG 2.3.1)


def flashes(path: Path, secs: float = 20) -> int:
    """کسی ایک سیکنڈ میں تصویر زیادہ سے زیادہ کتنی بار چمکی (روشن اور پھر تاریک)۔
    تصویر کے 4×4 خانے؛ چمک وہی گنی جاتی ہے جو کم از کم چوتھائی تصویر پر ہو۔"""
    import numpy as np
    fps, n, step = 30, 4, 22  # step: روشنی میں کم از کم اتنا فرق (255 میں سے)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-t", str(secs), "-i", str(path), "-vf",
                          f"fps={fps},scale={n * 8}:{n * 8}:flags=area,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    size = (n * 8) ** 2
    f = np.frombuffer(raw[:len(raw) // size * size], np.uint8).reshape(-1, n, 8, n, 8).mean((2, 4)).reshape(-1, n * n)
    if len(f) < 3:
        return 0
    turns = np.zeros(f.shape, bool)  # ہر خانے میں روشنی کب پلٹی (اوپر سے نیچے یا نیچے سے اوپر)
    for c in range(n * n):
        low = high = f[0, c]
        way = 0
        for i, v in enumerate(f[:, c]):
            low, high = min(low, v), max(high, v)
            if way <= 0 and v - low >= step:
                turns[i, c], way, high = True, 1, v
            elif way >= 0 and high - v >= step:
                turns[i, c], way, low = True, -1, v
    count = np.cumsum(np.vstack([np.zeros((1, n * n), int), turns]), 0)
    span = min(fps, len(f))
    per_second = (count[span:] - count[:-span]) // 2  # دو پلٹے = ایک چمک
    return int(np.sort(per_second, 1)[:, -(n * n // 4)].max())


# 192 kHz پر limiter: دو samples کے بیچ کی چوٹی بھی پکڑی جاتی ہے، ورنہ AAC کے بعد آواز پھٹ سکتی ہے
LIMITER = "aresample=192000,alimiter=limit=0.8:attack=5:release=100:level=false,aresample=48000"


def loudness(path: Path) -> float | None:
    """پوری فائل کی اوسط اونچائی (LUFS)؛ آواز نہ ہو یا خاموش ہو تو None۔"""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-vn", "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    found = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(found[-1]) if r.returncode == 0 and found and float(found[-1]) > -55 else None


def master(path: Path, target: float = -14.0) -> float | None:
    """آخری آواز YouTube کی سطح (-14 LUFS) پر: پوری ویڈیو میں ایک ہی gain، اور چوٹیوں پر limiter۔
    تصویر دوبارہ encode نہیں ہوتی۔ واپسی: لگایا گیا gain (dB)، یا None اگر ضرورت نہ تھی۔"""
    now = loudness(path)
    if now is None or abs(target - now) < 0.7:
        return None
    gain = round(max(-12.0, min(9.0, target - now)), 2)
    out = path.with_name(f"{path.stem}_loud{path.suffix}")
    ffmpeg("-i", str(path.resolve()), "-map", "0", "-c:v", "copy", "-af", f"volume={gain}dB,{LIMITER}", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", str(out.resolve()))
    out.replace(path)
    return gain


def duration(path: Path) -> float:
    """کسی audio/video فائل کی لمبائی سیکنڈوں میں۔"""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(out.stdout.strip())
