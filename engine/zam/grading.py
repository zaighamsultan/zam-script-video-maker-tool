"""Realism: سب کلپس پر ایک جیسا color grade (LUT) اور ہلکا film grain۔

مختلف stock ویڈیوز کے رنگ الگ الگ ہوتے ہیں، جس سے ویڈیو "جوڑ توڑ" والی لگتی ہے۔
ایک ہی LUT سب پر لگانے سے سب ایک فلم کا حصہ لگتے ہیں۔ grain سے صاف ڈیجیٹل/AI والی چمک کم ہوتی ہے۔

LUT فائلیں (.cube) ہم خود حساب سے بناتے ہیں، یعنی کسی اور کی LUT کاپی نہیں، اور لائسنس کا مسئلہ بھی نہیں۔
"""
from __future__ import annotations

import colorsys
import random
from pathlib import Path
from typing import Callable

from . import config

LUT_SIZE = 17
GRAIN_LEVELS = {"off": 0, "light": 5, "medium": 9}

Color = tuple[float, float, float]


def _clamp(x: float) -> float:
    return min(max(x, 0.0), 1.0)


def _contrast(c: float, amount: float) -> float:
    """S-curve: درمیان کے گرد contrast بڑھائیں/گھٹائیں۔"""
    return _clamp(0.5 + (c - 0.5) * amount)


def _saturate(rgb: Color, amount: float) -> Color:
    h, l, s = colorsys.rgb_to_hls(*rgb)
    return colorsys.hls_to_rgb(h, l, _clamp(s * amount))


def _luma(rgb: Color) -> float:
    r, g, b = rgb
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def natural(rgb: Color) -> Color:
    r, g, b = (_contrast(c, 1.06) for c in rgb)
    return _saturate((r, g, b), 1.05)


def warm_film(rgb: Color) -> Color:
    r, g, b = rgb
    r, g, b = r * 1.04, g * 1.0, b * 0.93          # گرم
    r, g, b = (0.035 + c * 0.95 for c in (r, g, b))  # سیاہی تھوڑی اٹھی ہوئی (فلم جیسی)
    r, g, b = (_contrast(_clamp(c), 1.04) for c in (r, g, b))
    return _saturate((r, g, b), 0.9)


def teal_orange(rgb: Color) -> Color:
    l = _luma(rgb)
    shift = (l - 0.5) * 0.12  # سائے teal کی طرف، روشنی orange کی طرف
    r, g, b = rgb
    r, g, b = r + shift, g + shift * 0.2, b - shift
    r, g, b = (_contrast(_clamp(c), 1.08) for c in (r, g, b))
    return _saturate((r, g, b), 1.05)


def moody(rgb: Color) -> Color:
    r, g, b = rgb
    r, g, b = r * 0.95, g * 0.97, b * 1.02  # ہلکا ٹھنڈا
    r, g, b = (_contrast(_clamp(c * 0.95), 1.12) for c in (r, g, b))
    return _saturate((r, g, b), 0.75)


def clean_bright(rgb: Color) -> Color:
    r, g, b = (_clamp(c * 1.05 + 0.01) for c in rgb)
    r, g, b = (_contrast(c, 1.03) for c in (r, g, b))
    return _saturate((r, g, b), 1.1)


LOOKS: dict[str, tuple[str, Callable[[Color], Color] | None]] = {
    "none": ("No grade", None),
    "natural": ("Natural", natural),
    "warm_film": ("Warm film", warm_film),
    "teal_orange": ("Teal & orange", teal_orange),
    "moody": ("Moody", moody),
    "clean_bright": ("Clean & bright", clean_bright),
}


def lut_file(look: str) -> Path | None:
    """look کی .cube فائل (cache میں ایک بار بنتی ہے)۔"""
    fn = LOOKS[look][1]
    if fn is None:
        return None
    path = config.CACHE_DIR / "luts" / f"{look}.cube"
    if path.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    n = LUT_SIZE
    lines = [f'TITLE "ZAM {look}"', f"LUT_3D_SIZE {n}", ""]
    # .cube ترتیب: پہلے red بدلتا ہے، پھر green، پھر blue
    for bi in range(n):
        for gi in range(n):
            for ri in range(n):
                out = fn((ri / (n - 1), gi / (n - 1), bi / (n - 1)))
                lines.append(" ".join(f"{_clamp(c):.6f}" for c in out))
    path.write_text("\n".join(lines) + "\n", encoding="ascii")
    return path


def pick_grade(seed: int | None = None) -> dict:
    """Variation Engine کا حصہ: ہر پراجیکٹ کے لیے ایک look (none نہیں) اور ہلکا grain۔"""
    rng = random.Random(seed)
    return {"look": rng.choice([k for k in LOOKS if k != "none"]), "grain": "light"}


def video_filter(grade: dict, lut_name: str = "grade.cube") -> str:
    """FFmpeg filter کا حصہ۔ LUT فائل اسی فولڈر میں lut_name سے ہونی چاہیے جہاں ffmpeg چلے۔"""
    parts = []
    if grade.get("look", "none") != "none":
        parts.append(f"lut3d=file={lut_name}:interp=tetrahedral")
    strength = GRAIN_LEVELS.get(grade.get("grain", "off"), 0)
    if strength:
        parts.append(f"noise=alls={strength}:allf=t+u")
    return ",".join(parts)
