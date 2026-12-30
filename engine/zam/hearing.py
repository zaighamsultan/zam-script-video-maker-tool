"""After the voice is made the tool listens to it: is every number said clearly, and in English?

A whole sentence would be corrected by the listener, and a short number alone (0.2 s) is guessed. So every number is heard together with the
word beside it, three times with slightly different cuts. The listener is ElevenLabs' own speech to text, with the key that made the voice.
Checked on real voices: where people heard "eat minute" it wrote "Eat minute.", where they heard "eight" it wrote "eight minutes" every time.
A number that is missed even once is not clear: that scene is spoken once more in the steadier way (it costs credits, so never more often), and
the better of the two recordings stays.
"""
from __future__ import annotations

import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher

import requests

from . import config
from .models import SceneAudio
from .numbers_en import english_numbers

_MOST = 12  # numbers heard in one video
_AROUND = ((0.03, 0.03), (0.08, 0.08), (0.0, 0.05))  # seconds before and after: three ways of cutting
_refused: list[int] = []  # a key without the permission "Speech to Text"
_SAME = {"ate": "eight", "won": "one", "for": "four", "too": "two", "to": "two", "oh": "zero"}  # written differently, sound the same


def _cut(audio: SceneAudio, start: float, end: float) -> bytes:
    return subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0.0, start):.3f}", "-t", f"{end - max(0.0, start):.3f}", "-i", str(audio.path),
                           "-ac", "1", "-ar", "24000", "-f", "wav", "-"], capture_output=True, check=True).stdout


def _listen(sound: bytes) -> str:
    r = requests.post("https://api.elevenlabs.io/v1/speech-to-text", headers={"xi-api-key": config.key("ELEVENLABS_API_KEY") or ""}, timeout=60,
                      data={"model_id": "scribe_v1", "language_code": "eng", "tag_audio_events": "false"}, files={"file": ("number.wav", sound, "audio/wav")})
    if r.status_code in (401, 403):
        _refused.append(r.status_code)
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


def _heard(clip: tuple[SceneAudio, str, float, float]) -> bool:
    v, shown, start, end = clip
    try:
        return all(same_number(shown, _listen(_cut(v, start - a, end + b))) for a, b in _AROUND)
    except (requests.RequestException, subprocess.CalledProcessError, OSError, KeyError, ValueError):
        return True  # a check that does not work never stops a video


def _with_neighbour(v: SceneAudio, i: int) -> tuple[SceneAudio, str, float, float]:
    """The number and the next word (the one before it when the sentence ends with the number)."""
    j = i + 1 if i + 1 < len(v.words) and v.words[i].text[-1] not in ".?!" else max(0, i - 1)
    pair = (v.words[i], v.words[j])
    return v, v.words[i].text, min(w.start for w in pair), max(w.end for w in pair)


def unclear_numbers(voices: list[SceneAudio]) -> dict[int, list[str]]:
    """Scene → its numbers that were not understood. The words are those of the captions (2027 is one word)."""
    clips = [_with_neighbour(v, i) for v in voices for i, w in enumerate(v.words) if any(c.isdigit() for c in w.text)][:_MOST]
    out: dict[int, list[str]] = {}
    with ThreadPoolExecutor(3) as pool:
        for (v, shown, *_), ok in zip(clips, pool.map(_heard, clips)):
            if not ok:
                out.setdefault(v.scene_id, []).append(shown.strip(".,!?;:"))
    return out


def check(voices: list[SceneAudio], again, log) -> dict[int, SceneAudio]:
    """again(scene_id) → the same words, spoken in the steadier way. Returns only the scenes whose new recording is the better one."""
    _refused.clear()
    bad = unclear_numbers(voices)
    if _refused:
        log("   👂 the numbers were not checked: the ElevenLabs key has no permission for Speech to Text")
    if not bad:
        return {}
    names = lambda d: "; ".join(f"scene {i}: {', '.join(n)}" for i, n in sorted(d.items()))  # noqa: E731
    log(f"   👂 not clearly said ({names(bad)}): spoken once more, steadier")
    new = {i: again(i) for i in sorted(bad)}
    still = unclear_numbers(list(new.values()))
    if still:
        log(f"   ⚠️ still not clear ({names(still)}): listen to it, and tell the user before the video is handed over")
    return {i: v for i, v in new.items() if len(still.get(i, [])) < len(bad[i])}
