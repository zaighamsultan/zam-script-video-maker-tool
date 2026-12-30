"""Variation Engine: ہر ویڈیو کو تھوڑا مختلف بنانا۔

YouTube کی "inauthentic content" پالیسی ایک ہی سانچے میں بار بار بنی ویڈیوز کو پکڑتی ہے۔
اس لیے ہر ویڈیو کے لیے template، رنگ، transition، captions کی جگہ اور zoom بدلتے ہیں،
اور پچھلی ویڈیوز میں استعمال ہوئے templates فوراً دوبارہ نہیں آتے۔
"""
from __future__ import annotations

import random

TEMPLATES = {
    "bold": "Bold pop: بڑے، درمیان میں ایک ایک لفظ (Shorts انداز)",
    "karaoke": "Karaoke: نیچے 3-5 الفاظ، بولا جانے والا لفظ رنگین",
    "documentary": "Documentary: نیچے subtitle پٹی، سست zoom، fade",
    "minimal": "Minimal: چھوٹے صاف captions، ہلکا dissolve",
    "news": "News: اوپر headline پٹی، نیچے caption box، slide",
    "heritage": "Heritage: ایک لائن کے captions، بولے جانے والے لفظ کے گرد border، پرانی کتابوں والا فونٹ",
}

ACCENTS = ["#FFD400", "#00E5FF", "#FF4D6D", "#7CFF6B", "#FF9F1C", "#B388FF", "#4DA3FF"]
TRANSITIONS = ["cut", "fade", "slide", "zoom"]
POSITIONS = ["lower", "middle"]

# انگریزی کے لیے ہر template کے موزوں فونٹ (Windows میں پہلے سے موجود)
FONTS = {
    "bold": ["Impact", "Arial Black"],
    "karaoke": ["Arial Black", "Segoe UI Black", "Trebuchet MS"],
    "documentary": ["Georgia", "Cambria"],
    "minimal": ["Segoe UI", "Calibri"],
    "news": ["Arial", "Segoe UI Semibold"],
    "heritage": ["Palatino Linotype", "Georgia"],
}

# کتنی پچھلی ویڈیوز کا template دوبارہ نہ آئے
AVOID_LAST = 2


# اصلی فوٹیج کی editing کا انداز (web/src/remotion/motion/footage.tsx): پس منظر، frame، نام کی لکھائی اور cuts
EDITS = ("cinema", "album", "wall", "archive")
CLASSIC_GRADES = ("warm_film", "natural", "clean_bright")


def pick_variation(recent: list[str], template: str | None = None, seed: int | None = None) -> dict:
    """ایک نیا انداز چنیں۔ template دیا ہو تو وہی، ورنہ حالیہ templates سے بچ کر۔"""
    seed = seed if seed is not None else random.randrange(1_000_000)
    rng = random.Random(seed)

    if template not in TEMPLATES:
        avoid = set(recent[:AVOID_LAST])
        choices = [t for t in TEMPLATES if t not in avoid] or list(TEMPLATES)
        template = rng.choice(choices)

    return {
        "template": template,
        "seed": seed,
        "accent": rng.choice(ACCENTS),
        "transition": "fade" if template == "documentary" else rng.choice(TRANSITIONS),
        "captionPosition": rng.choice(POSITIONS),
        "zoom": round(rng.uniform(1.04, 1.15), 3),  # Ken Burns: کلپ آہستہ آہستہ کتنا بڑا ہو
        "font": rng.choice(FONTS[template]),
        "edit": rng.choice(EDITS),
    }
