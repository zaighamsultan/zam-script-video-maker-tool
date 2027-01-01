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


def _cave(x, secs: float, wet: float, seed: int = 3):
    """The long, soft echo of a cave (stereo): dark, without hiss."""
    np = _np()
    n = int(SR * secs)
    out = []
    for ch in range(2):
        t = np.arange(n) / SR
        ir = _noise(n, seed + ch, 150, 1700) * np.exp(-t * 6.9 / secs) * np.clip((t - 0.012) / 0.03, 0, 1)
        ir /= np.sqrt((ir ** 2).sum())
        size = len(x) + n
        out.append(np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)] * wet + x)
    return np.stack(out, 1)


def water_drop():
    """One drop into still water in a cave: the bubble under the drop sings and rises, then the echo."""
    t = _t(2.4)
    x = _blip(t, 0.0, 480, 4.5, 21) + 0.28 * _blip(t, 0.13, 760, 5, 30)
    return _cave(x, 2.0, 0.5)


def drop_on_stone():
    """One drop on dry stone in a cave: a short soft tap, then the echo."""
    np = _np()
    t = _t(1.8)
    x = np.sin(2 * np.pi * (330 + 260 * np.exp(-t * 90)) * t) * np.exp(-t * 75) + 0.3 * _noise(len(t), 17, 700, 2600) * np.exp(-t * 210)
    return _cave(x * (1 - np.exp(-t * 2500)), 1.6, 0.55, 9)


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


def _tones(t, notes):
    """Struck tones: (Hz, strength, how fast it fades, second it begins)."""
    np = _np()
    x = np.zeros(len(t))
    for f, a, d, at in notes:
        u = np.maximum(t - at, 0)
        x += a * np.sin(2 * np.pi * f * u) * np.exp(-d * u) * (1 - np.exp(-u * 260)) * (t >= at)
    return x


def singing_bowl():
    """A metal bowl struck once, softly: it beats slowly while it fades."""
    return _room(_tones(_t(3.6), [(220, 1, 1.0, 0), (221.3, 0.7, 1.0, 0), (596, 0.35, 1.7, 0), (598.5, 0.25, 1.7, 0), (1120, 0.1, 3.2, 0)]), 1.6, 0.3)


def sun_rays():
    """Sunlight reaches the ground: a warm chord opens slowly, then the light touches, in a few small high tones. No air in it."""
    np = _np()
    t = _t(4.0)
    warm = sum(a * np.sin(2 * np.pi * f * t + k) * (1 + 0.15 * np.sin(2 * np.pi * (0.5 + 0.13 * k) * t))
               for k, (f, a) in enumerate(((146.8, 0.8), (220, 0.7), (293.7, 0.6), (294.6, 0.4), (370, 0.45), (440, 0.25))))
    warm *= np.sin(np.pi * np.clip(t / 4.0, 0, 1) ** 0.75) ** 2
    touch = _tones(t, [(f, 0.5 - 0.06 * k, 2.6, 1.0 + 0.32 * k) for k, f in enumerate((1174.7, 880, 1480, 1174.7, 1760))])
    return _room(0.42 * warm + touch, 1.8, 0.35)


def _kalimba(t, notes):
    return _tones(t, [x for f, a, at in notes for x in ((f, a, 5, at), (f * 2.0, a * 0.12, 9, at), (f * 5.4, a * 0.08, 30, at))])


def smile():
    """Somebody smiles: three warm little notes going up."""
    return _room(_kalimba(_t(1.7), [(587.3, 0.8, 0), (740, 0.85, 0.13), (880, 1, 0.26)]), 1.0, 0.25)


def sad():
    """Two soft notes going down."""
    return _room(_tones(_t(2.6), [x for f, at in ((349.2, 0), (293.7, 0.55)) for x in ((f, 1, 2.2, at), (f * 2, 0.22, 4, at), (f / 2, 0.3, 2, at))]), 1.6, 0.32)


def serious():
    """A serious moment: one low, slow note, as of a piano in a big room."""
    return _room(_tones(_t(3.0), [(73.4, 0.5, 1.3, 0), (146.8, 1, 1.5, 0), (220, 0.55, 1.9, 0), (293.7, 0.3, 2.6, 0), (440, 0.12, 4, 0)]), 1.6, 0.3)


def sparkle():
    """Something shines or is found: five tiny bells."""
    return _room(_tones(_t(1.6), [(f, 0.9 - 0.1 * k, 6, 0.07 * k) for k, f in enumerate((1760, 2217, 2637, 2217, 3520))]), 1.1, 0.3)


def arrive():
    """A thing comes into the picture and stands there: one soft note on wood."""
    return _room(_kalimba(_t(1.2), [(293.7, 1, 0), (440, 0.35, 0.02)]), 0.8, 0.22)


def build():
    """Something is built: three stones are set, each one heavier."""
    np = _np()
    t = _t(1.5)
    x = np.zeros(len(t))
    for k, at in enumerate((0.0, 0.3, 0.64)):
        u = np.maximum(t - at, 0)
        hit = np.sin(2 * np.pi * (150 - 22 * k) * u) * np.exp(-26 * u) + 0.45 * np.sin(2 * np.pi * (410 - 40 * k) * u) * np.exp(-48 * u)
        x += (0.6 + 0.2 * k) * (hit + 0.4 * _noise(len(t), 71 + k, 500, 2600) * np.exp(-u * 120)) * (1 - np.exp(-u * 1500)) * (t >= at)
    return _room(x, 0.8, 0.22)


SYNTH = {  # نام: (label، function، سیکنڈ)
    "drop": ("Water drop", water_drop, 2.4), "drop_stone": ("Drop on stone", drop_on_stone, 1.8), "bubbles": ("Bubbles", bubbles, 1.4),
    "page": ("Page turn", page_turn, 0.85),
    "wood": ("Wood knock", wood_knock, 0.7), "santoor": ("Santoor", santoor, 2.2),
    "santoor_rise": ("Santoor rise", santoor_rise, 2.8), "bell": ("Old bell", old_bell, 3.0),
    "drum": ("Deep drum", deep_drum, 1.8), "crackle": ("Old radio", radio_crackle, 0.6),
    "bowl": ("Singing bowl", singing_bowl, 3.6), "sun": ("Sun rays", sun_rays, 4.0), "smile": ("Smile", smile, 1.7), "sad": ("Sad", sad, 2.6),
    "serious": ("Serious", serious, 3.0), "sparkle": ("Sparkle", sparkle, 1.6), "arrive": ("Arrive", arrive, 1.2), "build": ("Build", build, 1.5),
}

# only public domain, CC0 or CC BY: a share-alike recording under a video would put its licence on the whole video
REAL = {  # نام: (label، Wikimedia کی فائل، کہاں سے، کتنے سیکنڈ)
    "horse": ("Horse (real)", "Wiehern.ogg", 0, 3),
    "lion": ("Lion roar (real)", "Lionroar.wav", 0, 5),
    "thunder": ("Thunder (real)", "https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-Thunder.mp3", 2.7, 9),  # clean: silence, then only thunder
    "laugh": ("Laughter (real)", "72842 lonemonk approx-800-laugh-1.wav", 0, 2.4),
    "coins": ("Coins (real)", "Coins dropped in wooden moneybox.ogg", 0.75, 2.1),
    "door": ("Door shuts (real)", "Close squeaky door (Gravity Sound).wav", 0, 1.5),
    "step": ("Footstep (real)", "Footstep on Gravel (Gravity Sound).mp3", 0.05, 0.5),
}


WHEN = {  # when each sound fits: the writer of a scene chooses by this, not by the name
    "sun": "the sun rises, rays reach the ground, light returns", "smile": "somebody smiles, good news, a kind moment", "laugh": "people laugh, something funny",
    "sad": "a loss, tears, an empty place", "serious": "a serious fact, a warning, a hard question", "sparkle": "something shines, is found or is understood",
    "arrive": "a person, thing or title comes into the picture", "build": "something is built, stacked or set in place", "bowl": "a wise, holy or quiet moment opens or ends",
    "drum": "something big stands or falls", "bell": "the end of an age, a last question", "santoor": "a beautiful turn, a closing", "santoor_rise": "many things grow one after another",
    "drop": "water falls, time passes", "drop_stone": "a drop on stone", "bubbles": "under water, something boils", "page": "a page, a book, a paper", "wood": "a knock, wood on wood",
    "crackle": "an old radio or TV is switched on", "horse": "a horse", "lion": "a lion", "thunder": "lightning, a storm", "coins": "a coin falls, money is given, paid or saved",
    "door": "a door or gate shuts", "step": "one step on the ground", "pop": "a small thing pops up (only light, playful videos)", "click": "a switch, a button", "ding": "right answer, done",
    "notify": "a message on a phone", "typing": "somebody types", "heartbeat": "fear, waiting, a heart", "shutter": "a photo is taken",
}


def choices() -> str:
    return "; ".join(f"{k} = {v}" for k, v in WHEN.items())


def write_synth(name: str, out: Path) -> None:
    import wave
    np = _np()
    x = SYNTH[name][1]()
    n = min(len(x) // 4, int(SR * 0.08))
    x[-n:] *= np.linspace(1, 0, n)[:, None]
    x = (x / (np.abs(x).max() + 1e-9) * 0.85 * 32767).astype("<i2")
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
    label, title, start, secs = REAL[name]
    info = sources.wikimedia_file(title) if not title.startswith("http") else {
        "title": label.replace(" (real)", ""), "url": title, "author": "National Park Service", "page_url": "https://www.nps.gov/subjects/sound/sounds-thunder.htm",
        "license": "Public domain", "license_url": ""}
    if "SA" in info["license"].upper().replace("-", " ").split():
        raise RuntimeError(f"{title}: a share-alike recording is not used under a video")
    r = requests.get(info["url"], timeout=60, headers={"User-Agent": sources.USER_AGENT})
    if r.status_code == 429:
        _blocked_until = time.time() + _COOLDOWN
    r.raise_for_status()
    raw = out.with_suffix(".src" + Path(title).suffix)
    raw.write_bytes(r.content)
    try:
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
            out.append(Asset(0, "sound", "National Park Service" if "nps.gov" in i["page_url"] else "Wikimedia Commons", i["title"], i["author"], i["page_url"],
                             i["license"], i["license_url"], "", extra={"edited": "trimmed, level adjusted"}))
    return out
