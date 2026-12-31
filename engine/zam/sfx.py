"""Sound effects کی اپنی library: FFmpeg سے ریاضی کے فارمولوں سے بنی آوازیں۔

یہ کسی اور کی ریکارڈنگ نہیں، اس لیے کوئی لائسنس یا Content ID کا مسئلہ نہیں۔
ہر آواز پہلی بار مانگنے پر cache/sfx میں بنتی ہے۔ user اپنی SFX فائلیں بھی لگا سکتا ہے۔
"""
from __future__ import annotations

from pathlib import Path

from . import config, media, nature

# نام → (لیبل، FFmpeg lavfi ماخذ اور filters، سیکنڈ)
LIBRARY: dict[str, tuple[str, str, float]] = {
    "pop": ("Pop", "aevalsrc='0.9*sin(2*PI*(900-2600*t)*t)*exp(-28*t)':d=0.18", 0.18),
    "click": ("Click", "aevalsrc='exp(-280*t)*sin(2*PI*2200*t)':d=0.06", 0.06),
    "ding": ("Ding", "aevalsrc='0.55*sin(2*PI*1320*t)*exp(-4*t)+0.3*sin(2*PI*2640*t)*exp(-6*t)':d=1.3", 1.3),
    "notify": ("Notification", "aevalsrc='0.5*sin(2*PI*880*t)*exp(-9*t)*lt(t,0.18)"
               "+0.5*sin(2*PI*1320*(t-0.18))*exp(-7*(t-0.18))*gte(t,0.18)':d=0.8", 0.8),
    "typing": ("Typing", "aevalsrc='0.6*exp(-220*mod(t,0.11))*sin(2*PI*1900*t)':d=1.5,highpass=f=800", 1.5),
    "heartbeat": ("Heartbeat", "aevalsrc='0.9*sin(2*PI*55*t)*(exp(-22*mod(t,0.85))+0.7*exp(-22*mod(t+0.6,0.85)))'"
                  ":d=2.6,lowpass=f=200", 2.6),
    "shutter": ("Camera shutter", "anoisesrc=color=white:d=0.12:a=0.8,highpass=f=1500,afade=t=out:st=0.02:d=0.1", 0.12),
}


NAMES = (*nature.SYNTH, *nature.REAL, *LIBRARY)  # every sound that can be named; moving air (wind, whoosh, riser) and booms are left out on purpose


def path(name: str) -> Path:
    """sfx فائل (پہلی بار بنا کر)۔"""
    if name not in LIBRARY and name not in nature.SYNTH and name not in nature.REAL:
        raise KeyError(name)
    out = config.CACHE_DIR / "sfx" / f"{name}.wav"
    if not out.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        if name in nature.SYNTH:
            nature.write_synth(name, out)
            return out
        if name in nature.REAL:
            nature.fetch_real(name, out)
            return out
        _, source, secs = LIBRARY[name]
        media.ffmpeg("-f", "lavfi", "-i", source, "-t", f"{secs:.2f}", "-af", "aformat=channel_layouts=stereo",
                     "-ar", "44100", "-c:a", "pcm_s16le", str(out))
    return out


def seconds(name: str) -> float:
    return float(nature.REAL[name][3] if name in nature.REAL else (nature.SYNTH.get(name) or LIBRARY[name])[2])


def listing() -> list[dict]:
    """قدرتی آوازیں پہلے، پھر ڈیجیٹل والی۔"""
    return ([{"name": k, "label": v[0], "duration": v[2]} for k, v in nature.SYNTH.items()]
            + [{"name": k, "label": v[0], "duration": v[3]} for k, v in nature.REAL.items()]
            + [{"name": k, "label": v[0], "duration": v[2]} for k, v in LIBRARY.items()])
