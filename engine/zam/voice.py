"""آواز: ہر سین کی narration سے audio فائل اور ہر لفظ کی timing۔

- elevenlabs_voice(): اصل آواز، اور ElevenLabs ہر حرف کی timing خود دیتا ہے
"""
from __future__ import annotations

import base64
from pathlib import Path

import requests

from . import config, media
from .models import YOUR_TAKE_MARKER, Scene, SceneAudio, Word



def spoken_text(scene: Scene) -> str:
    """narration میں سے وہ نشان ہٹا دیں جو بولا نہیں جانا چاہیے۔"""
    return scene.narration.replace(YOUR_TAKE_MARKER, "").strip()


def estimate_words(text: str, total: float, lead: float = 0.1) -> list[Word]:
    """جب اصل timing نہ ہو: وقت کو الفاظ میں ان کی لمبائی کے حساب سے بانٹ دیں۔"""
    words = text.split()
    if not words:
        return []
    weights = [len(w) + 2 for w in words]  # +2 تاکہ چھوٹے الفاظ کو بھی کچھ وقت ملے
    usable = max(total - 2 * lead, 0.1)
    t, out = lead, []
    for w, weight in zip(words, weights):
        d = usable * weight / sum(weights)
        out.append(Word(w, round(t, 3), round(t + d, 3)))
        t += d
    return out


def words_from_alignment(chars: list[str], starts: list[float], ends: list[float]) -> list[Word]:
    """ElevenLabs کی حرف بہ حرف timing کو لفظوں میں جوڑیں۔"""
    words: list[Word] = []
    buf, w_start, w_end = "", 0.0, 0.0
    for ch, s, e in zip(chars, starts, ends):
        if ch.isspace():
            if buf:
                words.append(Word(buf, w_start, w_end))
                buf = ""
            continue
        if not buf:
            w_start = s
        buf += ch
        w_end = e
    if buf:
        words.append(Word(buf, w_start, w_end))
    return words


# ---------------------------------------------------------------- ElevenLabs

def elevenlabs_voice(scene: Scene, out_dir: Path, voice_id: str | None = None, language: str = "en",
                     text: str | None = None, steady: bool = False) -> SceneAudio:
    """text = آواز کو دیا جانے والا متن (تلفظ درست کیا ہوا)؛ نہ ہو تو narration۔
    steady: less play in the voice and the language named: single words come out clearer (for a scene whose number was not understood)."""
    text = text or spoken_text(scene)
    api_key = config.require_key("ELEVENLABS_API_KEY")
    voice_id = voice_id or config.ELEVENLABS_VOICE_ID
    resp = requests.post(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps",
        params={"output_format": "mp3_44100_128"},
        headers={"xi-api-key": api_key},
        json={"text": text, "model_id": config.elevenlabs_model(language),
              **({"voice_settings": {"stability": 1.0}, "language_code": language} if steady else {})},
        timeout=120,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"ElevenLabs error {resp.status_code}: {resp.text[:300]}")
    data = resp.json()

    mp3 = out_dir / f"voice_{scene.id:02d}.mp3"
    mp3.write_bytes(base64.b64decode(data["audio_base64"]))
    al = data.get("alignment") or {}
    words = words_from_alignment(
        al.get("characters", []),
        al.get("character_start_times_seconds", []),
        al.get("character_end_times_seconds", []),
    )
    dur = media.duration(mp3)
    return SceneAudio(scene.id, mp3, dur, words or estimate_words(text, dur))
