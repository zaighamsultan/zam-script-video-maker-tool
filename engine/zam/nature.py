"""قدرتی اور کلاسک آوازیں: پانی کی بوند، بلبلے، ہوا، پنا پلٹنا، لکڑی، سنتور، پرانی گھنٹی، اور جانوروں کی اصلی recordings۔

- SYNTH: چیز کی اصل طبیعیات سے بنی (بوند = پانی میں بند ہوا کے بلبلے کی گونج، سنتور = کھنچی ہوئی تار)
- REAL: Wikimedia کی اصلی recordings، آزاد لائسنس کے ساتھ؛ نام اور لائسنس License Ledger میں جاتا ہے
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import requests

from . import config, media, sources
from .models import Asset

SR = 44100


def _np():
    import numpy as np
    return np


def _t(secs: float):
    return _np().arange(int(SR * secs)) / SR


def _noise(n: int, seed: int, low: float, high: float):
    """صرف low..high Hz والا شور (نرم کناروں کے ساتھ)۔"""
    np = _np()
    spec = np.fft.rfft(np.random.default_rng(seed).standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    spec *= 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4)
    x = np.fft.irfft(spec, n)
    return x / (np.abs(x).max() + 1e-9)


def _room(x, secs: float = 0.9, wet: float = 0.22, seed: int = 3):
    """پرانے پتھر کے ہال جیسی ہلکی گونج (stereo)۔"""
    np = _np()
    n = int(SR * secs)
    out = []
    for ch in range(2):
        ir = _noise(n, seed + ch, 200, 4500) * np.exp(-np.arange(n) / SR * 5.5)
        ir /= np.sqrt((ir ** 2).sum())
        size = len(x) + n
        out.append(np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)] * wet + x)
    return np.stack(out, 1)


def _blip(t, at: float, f0: float, rise: float, decay: float):
    """پانی میں ایک بلبلہ: گونج کی لے ذرا اوپر چڑھتی اور فوراً بجھتی ہے۔"""
    np = _np()
    u = np.maximum(t - at, 0)
    return np.sin(2 * np.pi * (f0 * u + f0 * rise * u ** 2)) * np.exp(-decay * u) * (1 - np.exp(-u * 900)) * (t >= at)


def water_drop():
    t = _t(1.3)
    x = _blip(t, 0.02, 720, 7, 26) + 0.45 * _blip(t, 0.115, 1150, 6, 34) + 0.2 * _blip(t, 0.2, 940, 6, 40)
    return _room(x, 1.1, 0.4)


def bubbles():
    np = _np()
    t, rng = _t(1.4), np.random.default_rng(5)
    x = sum(rng.uniform(0.3, 1) * _blip(t, a, rng.uniform(380, 1250), rng.uniform(3, 8), rng.uniform(26, 48))
            for a in np.sort(rng.uniform(0, 0.85, 13)))
    return _room(x, 0.7, 0.2)


def page_turn():
    np = _np()
    t = _t(0.85)
    n = len(t)
    body = np.exp(-((t - 0.2) / 0.11) ** 2) + 0.75 * np.exp(-((t - 0.47) / 0.055) ** 2)
    rustle = np.abs(_noise(n, 11, 10, 70)) ** 1.5
    x = _noise(n, 12, 900, 7000) * body * (0.35 + rustle * 1.6) + 0.35 * _noise(n, 13, 120, 600) * np.exp(-((t - 0.49) / 0.03) ** 2)
    return _room(x, 0.5, 0.12)


def wind_gust():
    np = _np()
    t = _t(1.5)
    n = len(t)
    env = np.sin(np.pi * np.clip(t / 1.5, 0, 1)) ** 2.2
    k = np.clip(np.sin(np.pi * t / 1.5), 0, 1)
    x = _noise(n, 21, 120, 700) * (1 - 0.5 * k) + _noise(n, 22, 500, 1900) * 0.55 * k
    return _room(x * env * (0.8 + 0.2 * _noise(n, 23, 1, 8)), 0.6, 0.15)


def wood_knock():
    np = _np()
    t = _t(0.7)
    x = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-d * t) for f, a, d in ((185, 1, 26), (430, 0.6, 38), (910, 0.3, 60)))
    return _room(x + 0.25 * _noise(len(t), 31, 700, 3500) * np.exp(-t * 170), 0.7, 0.28)


def _pluck(freq: float, secs: float, seed: int):
    """کھنچی ہوئی تار (Karplus-Strong)۔"""
    np = _np()
    n, p = int(SR * secs), int(SR / freq)
    buf = _noise(p + 8, seed, 60, 6500)[:p]
    out = np.empty(n)
    for i in range(0, n, p):
        out[i:i + p] = buf[: min(p, n - i)]
        buf = 0.497 * (buf + np.roll(buf, 1))
    return out


def _strings(notes, gap: float, secs: float):
    np = _np()
    x = np.zeros(int(SR * secs))
    for k, f in enumerate(notes):
        at = int(k * gap * SR)
        for detune in (1.0, 1.003):  # سنتور میں ہر سُر کی کئی تاریں ہوتی ہیں
            y = _pluck(f * detune, secs - k * gap, 40 + k)
            x[at:at + len(y)] += y[: len(x) - at] * np.exp(-np.arange(len(y))[: len(x) - at] / SR * 1.3)
    return x


def santoor():
    return _room(_strings([293.7, 370.0, 440.0], 0.075, 2.2), 1.2, 0.3)


def santoor_rise():
    """بڑے لمحے سے پہلے اوپر چڑھتی سُر کی لڑی۔"""
    return _room(_strings([146.8, 196.0, 220.0, 277.2, 293.7, 370.0, 440.0, 587.3], 0.105, 2.8), 1.4, 0.34)


def old_bell():
    np = _np()
    t = _t(3.0)
    x = sum(a * np.sin(2 * np.pi * 196 * r * t) * np.exp(-d * t)
            for r, a, d in ((0.5, 0.5, 0.9), (1, 1, 1.3), (1.19, 0.6, 1.8), (1.5, 0.4, 2.2), (2, 0.5, 2.6), (2.66, 0.25, 4), (4.1, 0.12, 7)))
    return _room(x * (1 - np.exp(-t * 700)), 1.6, 0.3)


def deep_drum():
    """دور بجتا نقارہ۔"""
    np = _np()
    t = _t(1.8)
    x = np.sin(2 * np.pi * (58 * t + 3.2 * (1 - np.exp(-t * 18)))) * np.exp(-3.2 * t)
    return _room(x + 0.3 * np.sin(2 * np.pi * 116 * t) * np.exp(-7 * t) + 0.18 * _noise(len(t), 51, 200, 1400) * np.exp(-60 * t), 1.5, 0.3)


def radio_crackle():
    """پرانے TV/ریڈیو کا سوئچ: ٹھک، پھر ہلکی کھڑکھڑاہٹ۔"""
    np = _np()
    t = _t(0.6)
    n = len(t)
    pops = np.where(np.random.default_rng(8).random(n) > 0.9985, 1.0, 0.0)
    pops = np.convolve(pops, np.exp(-np.arange(60) / 9), "same")
    x = 0.32 * _noise(n, 61, 600, 5000) * np.exp(-t * 6) + 0.5 * pops * np.exp(-t * 4)
    return _room(x + 0.9 * np.sin(2 * np.pi * 320 * t) * np.exp(-90 * t), 0.4, 0.1)


def breeze():
    """درختوں میں ہلکی ہوا، 16 سیکنڈ۔ ساری لہریں پورے چکر کی ہیں، اس لیے loop کا جوڑ سنائی نہیں دیتا۔"""
    np = _np()
    n = SR * 16
    out = []
    for ch in range(2):
        slow = 0.6 + 0.4 * _noise(n, 71, 0.05, 0.3)
        leaves = np.clip(0.4 + 0.6 * _noise(n, 72, 0.1, 0.6), 0, 1)
        out.append(_noise(n, 73 + ch, 90, 520) * slow + 0.3 * _noise(n, 75 + ch, 900, 4200) * leaves)
    return np.stack(out, 1)


SYNTH = {  # نام: (label، function، سیکنڈ)
    "drop": ("Water drop", water_drop, 1.3), "bubbles": ("Bubbles", bubbles, 1.4),
    "page": ("Page turn", page_turn, 0.85), "gust": ("Wind gust", wind_gust, 1.5),
    "wood": ("Wood knock", wood_knock, 0.7), "santoor": ("Santoor", santoor, 2.2),
    "santoor_rise": ("Santoor rise", santoor_rise, 2.8), "bell": ("Old bell", old_bell, 3.0),
    "drum": ("Deep drum", deep_drum, 1.8), "crackle": ("Old radio", radio_crackle, 0.6),
    "amb_breeze": ("Soft wind, loop", breeze, 16),
}

REAL = {  # نام: (label، Wikimedia کی فائل، کہاں سے، کتنے سیکنڈ)
    "dog": ("Dog bark (real)", "Barking of a dog 2.ogg", 0, 3),
    "rooster": ("Rooster (real)", "Kukuriku.flac", 0, 3.5),
    "birds": ("Birds (real)", "Poecile atricapillus - Black-capped Chickadee - XC70185.ogg", 0, 6),
    "horse": ("Horse (real)", "Wiehern.ogg", 0, 3),
    "lion": ("Lion roar (real)", "Lionroar.wav", 0, 5),
    "thunder": ("Thunder (real)", "Rain and thunder (01).ogg", 0, 7),
    # پوری ویڈیو کے نیچے بہت ہلکا ماحول؛ loop ہوتا ہے
    "amb_rain": ("Rain, loop (real)", "Bourne woods rain 2020-05-10 0804.mp3", 2, 18),
    "amb_wind": ("Forest wind, loop (real)", "Wind in Swedish pine forest at 25 mps.ogg", 3, 18),
}
ANIMALS_AND_WEATHER = tuple(k for k in REAL if not k.startswith("amb_"))


def write_synth(name: str, out: Path) -> None:
    import wave
    np = _np()
    x = SYNTH[name][1]()
    bed = name.startswith("amb_")
    if not bed:
        n = min(len(x) // 4, int(SR * 0.08))
        x[-n:] *= np.linspace(1, 0, n)[:, None]
    x = (x / (np.abs(x).max() + 1e-9) * (0.4 if bed else 0.85) * 32767).astype("<i2")
    with wave.open(str(out), "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes(x.tobytes())


_COOLDOWN = 30 * 60  # Wikimedia "بہت زیادہ درخواستیں" کہے تو اتنی دیر دوبارہ نہ پوچھیں
_blocked_until = 0.0


def fetch_real(name: str, out: Path) -> None:
    """recording اتاریں، برابر آواز پر لائیں، اور لائسنس ساتھ محفوظ کریں۔"""
    global _blocked_until
    if time.time() < _blocked_until:
        raise RuntimeError("Wikimedia asked us to wait")
    _, title, start, secs = REAL[name]
    info = sources.wikimedia_file(title)
    r = requests.get(info["url"], timeout=60, headers={"User-Agent": sources.USER_AGENT})
    if r.status_code == 429:
        _blocked_until = time.time() + _COOLDOWN
    r.raise_for_status()
    raw = out.with_suffix(".src" + Path(title).suffix)
    raw.write_bytes(r.content)
    try:
        if name.startswith("amb_"):  # آخری 2 سیکنڈ شروع میں گھلے ہوئے، تاکہ loop کا جوڑ سنائی نہ دے
            media.ffmpeg("-ss", str(start), "-t", str(secs + 2), "-i", str(raw), "-filter_complex",
                         f"[0:a]aformat=sample_rates=44100:channel_layouts=stereo,loudnorm=I=-20:TP=-3,asplit[a][b];"
                         f"[a]atrim=0:{secs},asetpts=PTS-STARTPTS,afade=t=in:d=2[m];"
                         f"[b]atrim={secs}:{secs + 2},asetpts=PTS-STARTPTS,afade=t=out:d=2[e];"
                         f"[m][e]amix=inputs=2:duration=first:normalize=0[o]",
                         "-map", "[o]", "-ar", "44100", "-c:a", "pcm_s16le", str(out))
        else:
            media.ffmpeg("-ss", str(start), "-t", str(secs), "-i", str(raw), "-af",
                         "aformat=channel_layouts=stereo,loudnorm=I=-16:TP=-2,afade=t=in:d=0.03,areverse,afade=t=in:d=0.3,areverse",
                         "-ar", "44100", "-c:a", "pcm_s16le", str(out))
    finally:
        raw.unlink(missing_ok=True)
    out.with_suffix(".json").write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")


def available(name: str) -> bool:
    """یہ آواز ابھی مل سکتی ہے؟ (اصلی recording پہلی بار انٹرنیٹ سے آتی ہے)۔"""
    from . import sfx
    try:
        sfx.path(name)
        return True
    except Exception:  # noqa: BLE001 - آواز نہ ملے تو ویڈیو نہ رکے
        return False


def ledger(names: set[str]) -> list[Asset]:
    """استعمال ہوئی اصلی recordings کے نام اور لائسنس۔"""
    out = []
    for name in sorted(names & set(REAL)):
        file = config.CACHE_DIR / "sfx" / f"{name}.json"
        if file.exists():
            i = json.loads(file.read_text(encoding="utf-8"))
            out.append(Asset(0, "sound", "Wikimedia Commons", i["title"], i["author"], i["page_url"],
                             i["license"], i["license_url"], "", extra={"edited": "trimmed, level adjusted"}))
    return out
