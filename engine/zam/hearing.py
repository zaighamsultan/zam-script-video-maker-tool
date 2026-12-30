"""آواز بننے کے بعد tool خود سنتا ہے: عدد واقعی انگریزی میں بولے گئے؟

پورا جملہ سنائیں تو AI اپنی طرف سے درست کر دیتا ہے، اور کئی ٹکڑے ایک ساتھ سنائیں تو انہیں آپس میں ملا دیتا ہے؛
اس لیے ہر عدد کا ٹکڑا الگ سنایا جاتا ہے۔ پہلی بار "اردو" آئے تو سوال کی ترتیب الٹ کر دوبارہ؛ دونوں بار "اردو" ہو
تبھی آواز نئی بنتی ہے (credits بلاوجہ خرچ نہ ہوں)۔
"""
from __future__ import annotations

import subprocess
from concurrent.futures import ThreadPoolExecutor

from . import llm
from .models import SceneAudio, Word

_SCHEMA = {
    "type": "object",
    "properties": {"syllables": {"type": "string"}, "language": {"type": "string", "enum": ["English", "Urdu", "unsure"]}},
    "required": ["syllables", "language"],
}
_ASK = """A short clip of one spoken number. Write only the syllables you truly hear, in Roman letters, then say in which language the
number is pronounced: {first} or {second}. English sounds like "two thousand twenty seven" or "nineteen fifty six"; Urdu sounds like
"do hazaar sattaees" or "unnees so chhappan". A mix of both, such as "do hazaar twenty seven", counts as Urdu."""
_ORDERS = (("English", "Urdu"), ("Urdu", "English"))
_MOST = 12  # ایک ویڈیو میں زیادہ سے زیادہ اتنے عدد سنے جائیں (Gemini کی مفت حد)


def _cut(audio: SceneAudio, start: float, end: float) -> bytes:
    return subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0.0, start - 0.03):.3f}", "-t", f"{end - start + 0.09:.3f}", "-i", str(audio.path),
                           "-ac", "1", "-ar", "24000", "-f", "wav", "-"], capture_output=True, check=True).stdout


def _is_urdu(clip: tuple[SceneAudio, Word]) -> bool:
    v, w = clip
    try:
        sound = _cut(v, w.start, w.end)
        return all(llm.listen(_ASK.format(first=a, second=b), [sound], _SCHEMA)["language"] == "Urdu" for a, b in _ORDERS)
    except (llm.LLMError, subprocess.CalledProcessError, OSError, KeyError):
        return False  # جانچ نہ ہو سکے تو ویڈیو نہ رکے


def urdu_numbers(voices: list[SceneAudio]) -> set[int]:
    """ان سینز کے نمبر جن میں کوئی عدد اردو میں بولا گیا۔ voices کے الفاظ captions والے ہوں (2027 ایک لفظ)۔"""
    clips = [(v, w) for v in voices for w in v.words if any(c.isdigit() for c in w.text) and w.end - w.start > 0.15][:_MOST]
    if not clips or not llm.config.key("GEMINI_API_KEY"):
        return set()
    with ThreadPoolExecutor(4) as pool:
        return {clip[0].scene_id for clip, urdu in zip(clips, pool.map(_is_urdu, clips)) if urdu}


def check(voices: list[SceneAudio], again, log) -> list[SceneAudio]:
    """again(scene_id) → نئی آواز؛ ہر سین زیادہ سے زیادہ ایک بار۔"""
    bad = urdu_numbers(voices)
    if not bad:
        return voices
    log(f"   👂 سین {', '.join(map(str, sorted(bad)))}: عدد اردو میں بولا گیا، آواز ایک بار دوبارہ بن رہی ہے")
    return [again(v.scene_id) if v.scene_id in bad else v for v in voices]
