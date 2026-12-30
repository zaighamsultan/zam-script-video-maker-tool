"""Timeline editor کی تبدیلیاں: project/edit.json۔

اصل تیار شدہ مواد (کلپس، آواز) کو نہیں چھیڑتے؛ صرف یہ لکھتے ہیں کہ انہیں کیسے دکھانا ہے۔
Remotion preview اور final render دونوں یہی edits پڑھتے ہیں، اس لیے جو editor میں دکھے وہی ویڈیو بنے۔

جگہیں 0 سے 1 کے پیمانے پر ہیں (x=0.5 یعنی درمیان)، تاکہ Short اور Long دونوں میں کام کریں۔
وقت سیکنڈوں میں، ویڈیو کے شروع سے۔
"""
from __future__ import annotations

import copy
import json
import shutil
from pathlib import Path

DEFAULT: dict = {
    "version": 1,
    "order": None,          # سینز کی نئی ترتیب [id, ...]؛ None = اسکرپٹ والی
    "clips": {},            # "sceneId": {trimStart, zoom, transition, brightness, speed}
    "overlays": [],         # text اور stickers
    "captions": {"position": None, "size": 1.0, "hidden": False, "words": {}},  # words: "sceneId:i" → text
    "voiceVolume": 1.0,
    "music": {"file": None, "volume": 0.25, "ducking": True},
}

MUSIC_TYPES = {".mp3", ".wav", ".m4a", ".aac", ".ogg"}


def path_for(project: Path) -> Path:
    return project / "edit.json"


def load(project: Path) -> dict:
    p = path_for(project)
    data = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    # deepcopy: ورنہ لوٹائی گئی lists/dicts بدلنے سے DEFAULT خود بدل جاتا ہے
    base = copy.deepcopy(DEFAULT)
    merged = {**base, **data}
    merged["captions"] = {**base["captions"], **(data.get("captions") or {})}
    merged["music"] = {**base["music"], **(data.get("music") or {})}
    return merged


def save(project: Path, data: dict) -> dict:
    path_for(project).write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    return load(project)


def is_edited(data: dict) -> bool:
    """کیا user نے کچھ بھی بدلا ہے؟ (موسیقی کا صرف نام/volume ہو مگر فائل نہیں، تو نہیں)"""
    for k, v in DEFAULT.items():
        if k in ("version", "music"):
            continue
        if data.get(k) != v:
            return True
    return bool((data.get("music") or {}).get("file"))


def save_music(project: Path, name: str, blob: bytes) -> dict:
    ext = Path(name).suffix.lower()
    if ext not in MUSIC_TYPES:
        raise ValueError(f"موسیقی کی یہ فائل قبول نہیں ({ext})۔ mp3/wav/m4a دیں۔")
    for old in project.glob("music.*"):
        old.unlink()
    (project / f"music{ext}").write_bytes(blob)
    data = load(project)
    data["music"] = {**data["music"], "file": f"music{ext}", "name": Path(name).name}
    return save(project, data)


def remove_music(project: Path) -> dict:
    for old in project.glob("music.*"):
        old.unlink()
    data = load(project)
    data["music"] = {**data["music"], "file": None}
    return save(project, data)


def for_render(project: Path, d: Path) -> dict:
    """render کے لیے edits؛ موسیقی کی فائل assets فولڈر (Remotion کا public) میں کاپی۔"""
    from . import sfx

    data = load(project)
    music = data["music"].get("file")
    if music and (project / music).exists():
        shutil.copy(project / music, d / music)
    elif music:
        data["music"]["file"] = None

    # layers کی فائلیں: اپنی uploads (layers/) اور SFX library (sfx/)
    for layer in data["overlays"]:
        src = layer.get("src") or ""
        if src.startswith("layer:"):
            f = project / "layers" / src.removeprefix("layer:")
            if f.exists():
                (d / "layers").mkdir(exist_ok=True)
                shutil.copy(f, d / "layers" / f.name)
        elif src.startswith("sfx:"):
            try:
                f = sfx.path(src.removeprefix("sfx:"))
            except KeyError:
                continue
            (d / "sfx").mkdir(exist_ok=True)
            shutil.copy(f, d / "sfx" / f.name)
    return data
