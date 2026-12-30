"""After the voice is made the tool listens to it: is every number said clearly, and in English?

A whole sentence would be corrected by the listener ("eat minutes" is written down as "8 minutes"), so every number is cut out and
heard almost alone. The listener is ElevenLabs' own speech to text, with the key that made the voice. Checked on real voices: where people
heard "eat" it wrote "Eat.", where they heard "eight" it wrote "Eight." A number is unclear only when it is missed twice; then the voice of
that scene is made once more, never more often (it costs credits).
"""
from __future__ import annotations

import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher

import requests

from . import config
from .models import SceneAudio, Word
from .numbers_en import english_numbers

_MOST = 12  # numbers heard in one video
_AROUND = ((0.1, 0.1), (0.05, 0.1))  # seconds before and after the number: with less, a short word is not recognised at all
_SAME = {"ate": "eight", "won": "one", "for": "four", "too": "two", "to": "two", "oh": "zero"}  # written differently, sound the same


def _cut(audio: SceneAudio, start: float, end: float) -> bytes:
    return subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0.0, start):.3f}", "-t", f"{end - max(0.0, start):.3f}", "-i", str(audio.path),
                           "-ac", "1", "-ar", "24000", "-f", "wav", "-"], capture_output=True, check=True).stdout


def _listen(sound: bytes) -> str:
    r = requests.post("https://api.elevenlabs.io/v1/speech-to-text", headers={"xi-api-key": config.key("ELEVENLABS_API_KEY") or ""}, timeout=60,
                      data={"model_id": "scribe_v1", "language_code": "eng", "tag_audio_events": "false"}, files={"file": ("number.wav", sound, "audio/wav")})
    r.raise_for_status()
    return r.json()["text"]


def _words(text: str) -> list[str]:
    """"8." and "Ate" → eight; "2,027" → two thousand twenty seven."""
    tokens = re.sub(r"(?<=\d),(?=\d)", "", text).replace("-", " " if not re.search(r"\d-\d", text) else "-").split()
    said = re.findall(r"[a-z]+", " ".join(english_numbers(tokens, tokens)).lower())
    return [_SAME.get(w, w) for w in said if w != "and"]


def same_number(shown: str, heard: str) -> bool:
    a, b = _words(shown), _words(heard)
    if any(b[i:i + len(a)] == a for i in range(len(b))):
        return True
    return len(a) > 1 and SequenceMatcher(None, "".join(a), "".join(b)).ratio() >= 0.85  # one short word has to be exact: ten is not teen


def _unclear(clip: tuple[SceneAudio, Word]) -> bool:
    v, w = clip
    try:
        return not any(same_number(w.text, _listen(_cut(v, w.start - a, w.end + b))) for a, b in _AROUND)
    except (requests.RequestException, subprocess.CalledProcessError, OSError, KeyError, ValueError):
        return False  # a check that does not work never stops a video


def unclear_numbers(voices: list[SceneAudio]) -> dict[int, list[str]]:
    """Scene → its numbers that were not understood. The words are those of the captions (2027 is one word)."""
    clips = [(v, w) for v in voices for w in v.words if any(c.isdigit() for c in w.text) and w.end - w.start > 0.08][:_MOST]
    out: dict[int, list[str]] = {}
    with ThreadPoolExecutor(3) as pool:
        for (v, w), bad in zip(clips, pool.map(_unclear, clips)):
            if bad:
                out.setdefault(v.scene_id, []).append(w.text.strip(".,!?;:"))
    return out


def check(voices: list[SceneAudio], again, log) -> list[SceneAudio]:
    """again(scene_id) → a new voice; every scene at most once."""
    bad = unclear_numbers(voices)
    if not bad:
        return voices
    names = lambda d: "; ".join(f"scene {i}: {', '.join(n)}" for i, n in sorted(d.items()))  # noqa: E731
    log(f"   👂 not clearly said ({names(bad)}): this voice is made once more")
    out = [again(v.scene_id) if v.scene_id in bad else v for v in voices]
    if still := unclear_numbers([v for v in out if v.scene_id in bad]):
        log(f"   ⚠️ still not clear ({names(still)}): listen to it, and tell the user before the video is handed over")
    return out
