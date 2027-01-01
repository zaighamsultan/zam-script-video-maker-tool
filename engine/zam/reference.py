"""A video somebody else made, as a reference: what is said in it, and when. Only to read and to learn from.

- A link (YouTube, Facebook, TikTok, Instagram and the others yt-dlp knows): the captions of the page. Where there are none, only the sound is
  fetched, listened to on this computer and thrown away. The film itself is never downloaded, no login and no cookies are used.
- A file the user gives: its sound is listened to on this computer, and a sheet of its pictures shows what is seen.

close() is the guard of `zam new`: a narration that repeats a reference is not made into a video.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import tempfile
import unicodedata
from pathlib import Path
from typing import Callable

import numpy as np

from . import config

MODEL = "small"  # of faster-whisper: free, on this computer, about 500 MB once
LONGEST = 3 * 3600  # seconds
RUN, SOUND_RUN, SHARE = 6, 13, 0.12  # so many same words (or consonants) in a row are a copied piece; so much of a script may be (a quote, a name)


def shelf() -> Path:
    path = config.WORK_DIR / "references"
    path.mkdir(parents=True, exist_ok=True)
    return path


def is_link(source: str) -> bool:
    return bool(re.match(r"https?://\S+$", source.strip(), re.I))


def _seconds(clock: str) -> float:
    return sum(float(x) * 60 ** i for i, x in enumerate(reversed(clock.replace(",", ".").split(":"))))


def _plain(text: str) -> str:
    """Without [Music], <tags> and double spaces."""
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>|\[[^\]]{2,20}\]|♪|>>", " ", text)).strip()


def parse(raw: str) -> list[tuple[float, str]]:
    """Captions as [(second, text)]: YouTube's json3, .vtt and .srt. The rolling lines of automatic captions come only once."""
    out: list[tuple[float, str]] = []
    if raw.lstrip().startswith("{"):
        for e in json.loads(raw).get("events", []):
            text = _plain("".join(s.get("utf8", "") for s in e.get("segs") or []))
            if text:
                out.append((e.get("tStartMs", 0) / 1000, text))
        return out
    at, last = 0.0, ""
    for line in raw.splitlines():
        if m := re.match(r"\s*((?:\d+:)?\d+:\d+[.,]\d+)\s*-->", line):
            at = _seconds(m[1])
            continue
        text = _plain(line)
        if not text or text.isdigit() or text == last or re.match(r"(WEBVTT|Kind:|Language:|NOTE|STYLE)", text):
            continue
        out.append((at, text))
        last = text
    return out


def blocks(segments: list[tuple[float, str]], most: int = 45) -> list[dict]:
    """Short paragraphs with the second they begin: cut after a sentence where there is one."""
    out: list[dict] = []
    for at, text in segments:
        n = len(out[-1]["text"].split()) if out else 0
        if not out or n >= most or n >= most // 2 and out[-1]["text"][-1] in ".?!۔؟।":
            out.append({"at": at, "text": text})
        else:
            out[-1]["text"] += " " + text
    return out


def clock(s: float) -> str:
    s = int(s)
    return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


def listen(sound: Path, log: Callable[[str], None]) -> tuple[list[tuple[float, str]], str]:
    """Speech to text on this computer."""
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")  # the plain download: the other one stands still on slow lines
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        raise RuntimeError("the listening tool is not installed yet: run setup once more (it adds faster-whisper)") from None
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(sound), "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    if len(raw) < 16000:  # no sound in it, or less than a quarter of a second
        return [], ""
    wave = np.frombuffer(raw, np.float32)  # decoded here: the decoder inside faster-whisper breaks with new versions of its library
    log("👂 listening on this computer (the first time it fetches the free model, about 500 MB) ...")
    found, info = WhisperModel(MODEL, device="cpu", compute_type="int8").transcribe(wave, vad_filter=True, beam_size=5)
    return [(s.start, s.text.strip()) for s in found if s.text.strip()], info.language


def _captions(ydl, info: dict) -> tuple[str, str, str]:
    """(text, language, kind): written by people before automatic ones, and never a machine translation."""
    spoken = (info.get("language") or "").split("-")[0]
    for kind, have in (("captions of the page", info.get("subtitles") or {}), ("automatic captions", info.get("automatic_captions") or {})):
        names = [n for n in have if n != "live_chat"]
        if kind.startswith("auto"):
            names = [n for n in names if n.endswith("-orig")] or [n for n in names if spoken and n.split("-")[0] == spoken][:1]
        names.sort(key=lambda n: n.split("-")[0] != spoken)
        for n in names[:1]:
            for ext in ("json3", "vtt", "srt"):
                for f in have[n]:
                    if f.get("ext") == ext and f.get("url"):
                        return ydl.urlopen(f["url"]).read().decode("utf-8", "replace"), n.split("-")[0], kind
    return "", "", ""


def _from_link(url: str, log: Callable[[str], None]) -> dict:
    try:
        import yt_dlp
    except ImportError:
        raise RuntimeError("the link reader is not installed yet: run setup once more (it adds yt-dlp)") from None

    class Quiet:
        debug = info = warning = error = staticmethod(lambda _: None)
    options = {"quiet": True, "no_warnings": True, "logger": Quiet(), "noplaylist": True, "skip_download": True}
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=False)
            if info.get("entries"):
                info = next(iter(info["entries"]))
            facts = {"title": info.get("title") or "", "by": info.get("uploader") or info.get("channel") or "", "seconds": info.get("duration") or 0,
                     "views": info.get("view_count"), "date": info.get("upload_date") or "", "about": (info.get("description") or "")[:1500],
                     "chapters": [[c.get("start_time"), c.get("title")] for c in info.get("chapters") or []], "url": info.get("webpage_url") or url}
            if info.get("is_live") or facts["seconds"] > LONGEST:
                raise RuntimeError("this video is live or longer than 3 hours: ask the user for a shorter one")
            raw, lang, kind = _captions(ydl, info)
            segments = parse(raw) if raw else []
        if not segments:
            log("   the page has no captions: only its sound is fetched, listened to and thrown away")
            with tempfile.TemporaryDirectory() as tmp:
                with yt_dlp.YoutubeDL(options | {"skip_download": False, "format": "bestaudio/worst", "outtmpl": str(Path(tmp) / "sound.%(ext)s")}) as ydl:
                    ydl.download([url])
                sound = next(iter(Path(tmp).iterdir()), None)
                segments, lang = listen(sound, log) if sound else ([], "")
            kind = "listened to on this computer"
    except (yt_dlp.utils.DownloadError, yt_dlp.utils.ExtractorError) as e:
        why = re.sub(r"\s+", " ", re.sub(r"\x1b\[[\d;]*m", "", str(e)))[:220]
        raise RuntimeError(f"this link cannot be read ({why}). Private videos and pages behind a login stay closed: ask the user to give the video as a file, or to paste its text") from None
    return facts | {"language": lang, "how": kind, "segments": segments}


def _sheet(file: Path, seconds: float, out: Path) -> str:
    """16 pictures of the user's video on one page, so that Claude also sees it."""
    step = max(0.5, seconds / 16)
    done = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(file), "-vf", f"fps=1/{step:.3f},scale=300:300:force_original_aspect_ratio=decrease,pad=300:300:-1:-1,tile=4x4",
                           "-frames:v", "1", str(out)], capture_output=True)
    return str(out) if done.returncode == 0 and out.exists() else ""


def _from_file(file: Path, out: Path, log: Callable[[str], None]) -> dict:
    told = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", str(file)], capture_output=True, text=True)
    about = json.loads(told.stdout or "{}")
    kinds = {s.get("codec_type") for s in about.get("streams", [])}
    if "audio" not in kinds:
        raise RuntimeError(f"{file.name} has no sound that can be listened to" if kinds else f"{file.name} is not a video or sound file")
    seconds = float(about["format"].get("duration") or 0)
    segments, lang = listen(file, log)
    return {"title": file.stem, "by": "the user's file", "seconds": seconds, "url": "", "language": lang, "how": "listened to on this computer",
            "segments": segments, "sheet": _sheet(file, seconds, out.with_suffix(".jpg")) if "video" in kinds else ""}


def read(source: str, log: Callable[[str], None] = print) -> tuple[dict, Path]:
    """The reference and the text file with it. A source that was read before is not read again."""
    source = source.strip().strip('"')
    link = is_link(source)
    file = Path(source)
    if not link and not file.is_file():
        raise RuntimeError(f"neither a link nor a file: {source}")
    key = source if link else f"{file.resolve()}|{file.stat().st_size}|{file.stat().st_mtime_ns}"
    out = shelf() / (hashlib.sha1(key.encode()).hexdigest()[:12] + ".json")
    if not out.exists():
        log("🔗 reading the link ..." if link else f"🎞️ reading {file.name} ...")
        found = _from_link(source, log) if link else _from_file(file, out, log)
        if sum(len(t.split()) for _, t in found["segments"]) < 8:
            raise RuntimeError("nothing is said in this video (only music or pictures): ask the user what it is about, and write from the topic")
        out.write_text(json.dumps(found | {"from": "link" if link else "file"}, ensure_ascii=False, indent=1), encoding="utf-8")
    found = json.loads(out.read_text(encoding="utf-8"))
    text = out.with_suffix(".txt")
    text.write_text("\n\n".join(f"[{clock(b['at'])}] {b['text']}" for b in blocks(found["segments"])) + "\n", encoding="utf-8")
    return found, text


# ---------------------------------------------------------------- the guard

def _words(text: str) -> list[str]:
    return re.findall(r"[^\W_]+", text.lower().replace("'", "").replace("’", ""))


def _spoken(script: str) -> list[str]:
    told = re.findall(r"^\s*(?:Narration|Voice)\s*:\s*(.+)$", script, re.M | re.I) or [x for x in script.splitlines() if x.strip() and not re.match(r"\s*(\[|TITLE)", x, re.I)]
    return [s for t in told for s in re.split(r"(?<=[.?!۔؟।])\s+", t.strip()) if s]


_LETTERS = {c: to for group, to in (
    ("بभब", "b"), ("پپफपفf", "p"), ("تٹطटठतथ", "t"), ("ثسصشशषस", "s"), ("جذزضظژजझj", "z"), ("چचछ", "c"), ("خقکكकखq", "k"), ("دڈदधडढ", "d"), ("رڑर", "r"),
    ("غگगघ", "g"), ("لल", "l"), ("مम", "m"), ("نںनणङञंँ", "n")) for c in group} | {c: c for c in "bptszckdrglmn"}


def _sound(text: str) -> str:
    """Only the consonants, the same for Urdu, Hindi and Roman letters: a copy is noticed although it is written in other letters."""
    text = unicodedata.normalize("NFD", text.lower()).replace("ड\u093c", "र").replace("ढ\u093c", "र")
    text = re.sub(r"c(?!h)", "k", re.sub(r"sh", "s", text)).replace("x", "ks")
    return re.sub(r"(.)\1+", r"\1", "".join(_LETTERS.get(c, "") for c in text))


def _grams(x, n: int) -> set:
    return {x[i:i + n] for i in range(len(x) - n + 1)}


def close(script: str, own: bool = False) -> tuple[float, list[str]]:
    """(how much of the narration stands word for word in a reference, those sentences). own: the user's files are their own words, only links count."""
    words: set = set()
    sounds: set = set()
    for f in shelf().glob("*.json"):
        d = json.loads(f.read_text(encoding="utf-8"))
        if own and d.get("from") == "file":
            continue
        text = " ".join(t for _, t in d["segments"])
        words |= _grams(tuple(_words(text)), RUN)
        sounds |= _grams(_sound(text), SOUND_RUN)
    lines = _spoken(script)
    found = []
    for units, known, n in (([(s, w) for s in lines for w in _words(s)], words, RUN), ([(s, c) for s in lines for c in _sound(s)], sounds, SOUND_RUN)):
        same = [False] * len(units)
        for i in range(len(units) - n + 1):
            run = tuple(x for _, x in units[i:i + n])
            if (run if n == RUN else "".join(run)) in known:
                same[i:i + n] = [True] * n
        found.append((sum(same) / max(1, len(units)), list(dict.fromkeys(s for (s, _), hit in zip(units, same) if hit))))
    return max(found, key=lambda x: x[0])
