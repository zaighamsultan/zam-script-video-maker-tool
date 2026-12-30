"""Sound effects کی اپنی library: FFmpeg سے ریاضی کے فارمولوں سے بنی آوازیں۔

یہ کسی اور کی ریکارڈنگ نہیں، اس لیے کوئی لائسنس یا Content ID کا مسئلہ نہیں۔
ہر آواز پہلی بار مانگنے پر cache/sfx میں بنتی ہے۔ user اپنی SFX فائلیں بھی لگا سکتا ہے۔
"""
from __future__ import annotations

from pathlib import Path

from . import config, media, nature

# نام → (لیبل، FFmpeg lavfi ماخذ اور filters، سیکنڈ)
LIBRARY: dict[str, tuple[str, str, float]] = {
    "whoosh": ("Whoosh", "anoisesrc=color=pink:d=0.9:a=0.6,highpass=f=400,lowpass=f=3500,"
               "afade=t=in:d=0.4:curve=exp,afade=t=out:st=0.45:d=0.45,volume=2.2", 0.9),
    "swoosh_fast": ("Fast swoosh", "anoisesrc=color=white:d=0.45:a=0.5,bandpass=f=2500:width_type=h:w=2000,"
                    "afade=t=in:d=0.18,afade=t=out:st=0.2:d=0.25", 0.45),
    "pop": ("Pop", "aevalsrc='0.9*sin(2*PI*(900-2600*t)*t)*exp(-28*t)':d=0.18", 0.18),
    "click": ("Click", "aevalsrc='exp(-280*t)*sin(2*PI*2200*t)':d=0.06", 0.06),
    "ding": ("Ding", "aevalsrc='0.55*sin(2*PI*1320*t)*exp(-4*t)+0.3*sin(2*PI*2640*t)*exp(-6*t)':d=1.3", 1.3),
    "notify": ("Notification", "aevalsrc='0.5*sin(2*PI*880*t)*exp(-9*t)*lt(t,0.18)"
               "+0.5*sin(2*PI*1320*(t-0.18))*exp(-7*(t-0.18))*gte(t,0.18)':d=0.8", 0.8),
    "boom": ("Boom", "aevalsrc='0.95*sin(2*PI*(70-35*t)*t)*exp(-2.6*t)':d=1.6,lowpass=f=400", 1.6),
    "riser": ("Riser", "aevalsrc='0.45*sin(2*PI*(180+700*t*t)*t)*(t/2.2)':d=2.2,"
              "afade=t=out:st=2.05:d=0.15", 2.2),
    "typing": ("Typing", "aevalsrc='0.6*exp(-220*mod(t,0.11))*sin(2*PI*1900*t)':d=1.5,highpass=f=800", 1.5),
    "heartbeat": ("Heartbeat", "aevalsrc='0.9*sin(2*PI*55*t)*(exp(-22*mod(t,0.85))+0.7*exp(-22*mod(t+0.6,0.85)))'"
                  ":d=2.6,lowpass=f=200", 2.6),
    "shutter": ("Camera shutter", "anoisesrc=color=white:d=0.12:a=0.8,highpass=f=1500,afade=t=out:st=0.02:d=0.1", 0.12),
    "glitch": ("Glitch", "anoisesrc=color=white:d=0.5:a=0.5,"
               "volume='if(lt(mod(t,0.08),0.04),1,0)':eval=frame,bandpass=f=1800:width_type=h:w=1500", 0.5),
}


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


def listing() -> list[dict]:
    """قدرتی آوازیں پہلے، پھر ڈیجیٹل والی۔"""
    return ([{"name": k, "label": v[0], "duration": v[2]} for k, v in nature.SYNTH.items()]
            + [{"name": k, "label": v[0], "duration": v[3]} for k, v in nature.REAL.items()]
            + [{"name": k, "label": v[0], "duration": v[2]} for k, v in LIBRARY.items()])
