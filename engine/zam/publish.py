"""Publish kit: publish.txt (title، description، credits، tags، thumbnail آئیڈیاز) اور licenses.json۔"""
from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path

from .models import Asset, Script


def credits_lines(assets: list[Asset]) -> list[str]:
    """License Ledger سے description کے لیے credits بنائیں (ہر ذریعہ ایک بار)۔"""
    seen, lines = set(), []
    sets: dict[tuple[str, str], list[str]] = {}  # ایک ساتھ آئی چھوٹی تصویریں: سب نام ایک ہی لائن میں
    for a in assets:
        if a.extra.get("set"):
            sets.setdefault((a.extra["set"], a.source), []).append(a.author)
            continue
        if a.source.startswith("Generated") or a.source == "User":
            continue
        key = (a.source, a.author, a.url)
        if key in seen:
            continue
        seen.add(key)
        if a.kind == "video":
            lines.append(f"• Footage: {a.author} / {a.source} ({a.url})")
        elif a.kind in ("image", "sound"):  # CC BY کی شرط: نام، لائسنس، اور یہ کہ بدلا گیا
            what = "Photo" if a.kind == "image" else "Sound"
            changed = f", {a.extra['edited']}" if a.extra.get("edited") else ""
            lines.append(f"• {what}: {a.author if a.author == a.source else f'{a.author} / {a.source}'}, {a.license}{changed} ({a.url})")
        elif a.kind == "audio":
            lines.append(f"• {a.title}: {a.source}")
        elif a.kind == "quote":
            lines.append(f"• Source of \"{a.extra['quote']}\": {a.source}, {a.title} ({a.url})" + (f", text: {a.license} {a.license_url}".rstrip() if a.license != "Short quotation with its source" else ""))
        elif a.kind == "font":
            lines.append(f"• Font: {a.title} ({a.license})")
    lines += [f"• Photos ({what}): {', '.join(dict.fromkeys(names))} / {source}" for (what, source), names in sets.items()]
    return lines


def write_kit(out_dir: Path, script: Script, assets: list[Asset]) -> None:
    ledger = [asdict(a) for a in assets]
    (out_dir / "licenses.json").write_text(json.dumps(ledger, ensure_ascii=False, indent=2), encoding="utf-8")

    credits = credits_lines([a for a in assets if not a.extra.get("broll")])
    extra = credits_lines([a for a in assets if a.extra.get("broll")])
    on_screen = [s.on_screen_text for s in script.scenes if s.on_screen_text]
    thumbs = list(dict.fromkeys([script.title, *on_screen]))[:3]  # ایک جیسے آپشن نہ دہرائیں

    parts = [
        "TITLE", script.title, "",
        "DESCRIPTION", script.description, "",
    ]
    if credits:
        parts += ["Credits:", *credits, ""]
    if extra:
        parts += ["ONLY WHEN YOU USE THE EXTRA B-ROLL IN YOUR OWN EDIT, add its line to the credits:", *extra, ""]
    parts += [
        "TAGS", ", ".join(script.tags), "",
        "THUMBNAIL TEXT IDEAS", *[f"{i}. {t}" for i, t in enumerate(thumbs, 1)], "",
        "CHECKLIST BEFORE POSTING",
        "[ ] I watched the whole video and the facts are right",
        "[ ] One part of it is my own opinion",
        "[ ] The credits above are in the description",
        ("[ ] The video has AI-made pictures that look real: answer Yes to 'Altered or synthetic content' on YouTube" if any(a.ai_generated and a.kind != "audio" for a in assets)
         else "[ ] The voice is AI-made (ElevenLabs). 'Altered or synthetic content' on YouTube asks about realistic scenes, people or voices that are not real: answer it honestly"),
    ]
    (out_dir / "publish.txt").write_text("\n".join(parts) + "\n", encoding="utf-8")
