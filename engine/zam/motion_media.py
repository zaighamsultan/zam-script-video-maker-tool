"""gallery، footage اور compare مناظر کے لیے اصلی لوگوں کی تصاویر اور اصلی clips۔

- gallery: لکڑی کی میز پر رکھے prints جن میں اصلی clip چلتی ہے (clip نہ ملے تو اصلی تصویر)
- monument، window: پیچھے کا اصلی آسمان، یا کھڑکی کے باہر کا timelapse
- evolution: سالوں کی سڑک پر ہر دور کی اصلی تصویر
- footage، compare: پوری اسکرین پر اصلی clip یا تصویر؛ تصویر پوری رکھی جاتی ہے تاکہ کیمرہ اس پر چل سکے
  (tv پرانا نام ہے، پرانے پراجیکٹس کے لیے)

search میں بڑے حروف والا نام (مثلاً "Geoffrey Hinton"، "Moon Landing") ہو تو پہلے Wikipedia کی
آزاد لائسنس والی تصویر؛ ورنہ stock (Pixabay، Pexels، Unsplash)۔ ہر چیز License Ledger میں جاتی ہے۔
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import shutil
import subprocess
from dataclasses import asdict
from pathlib import Path
from typing import Callable

import requests

from . import config, jobs, matching, media, render, sources, storyboard
from .models import Asset
from .sources import Candidate

FULL = ("footage", "tv", "compare", "own")  # پوری اسکرین والے: بڑا سائز، اور لمبے وقت کے لیے دوسری clip بھی
KINDS = ("gallery", *FULL, "monument", "window", "evolution")
PRINT = (960, 960)
SIZES = {"gallery": (640, 640), "monument": (1600, 900), "window": (1024, 768), "evolution": (1280, 902)}
BACKDROP = {"monument": "clouds blue sky", "window": "city skyline timelapse"}  # پس منظر: صرف پہلی چیز کی clip
VERSION = "6"  # تصویر کا انداز بدلیں تو یہ بھی بدلیں (پرانی فائلیں دوبارہ بنیں)


def is_name(query: str) -> bool:
    """ "Geoffrey Hinton" نام ہے، "factory workers" نہیں۔"""
    words = [w for w in query.split() if w[0].isalpha()]
    return len(words) >= 2 and all(w[0].isupper() for w in words)


# یہ چیزیں ساکن ہوتی ہیں: clip کے بجائے پرانی کتابوں والی تصویر، جس پر کیمرہ چلتا ہے
DRAWN = re.compile(r"\b(drawing|engraving|illustration|etching|painting|portrait|manuscript|old map|vintage map|blueprint|old photo)\b", re.I)


def candidates(query: str, want_video: bool, log: Callable[[str], None] = print,
               size: tuple[int, int] = (960, 540)) -> list[Candidate]:
    if is_name(query):
        try:
            found = sources.search_wikipedia(query)
        except (requests.RequestException, ValueError, KeyError) as e:
            log(f"   ⚠️ Wikipedia: {type(e).__name__}")
            found = []
        if found:
            return matching.rank(found, query)
    # gallery وغیرہ کو چھوٹا سائز کافی ہے: پوری اسکرین پر نہیں آتے (سست انٹرنیٹ پر بہت وقت بچتا ہے)
    found = sources.search_all([query], size, log)
    ranked = matching.rank(found, matching.scene_text([query]), log) or found
    kind = "video" if want_video and not DRAWN.search(query) else "image"
    chosen = matching.picks.get(query)
    return sorted(ranked, key=lambda c: (c.key != chosen, c.kind != kind))


def _fetch(c: Candidate, wide: int = 1280) -> Path | None:
    if c.source == "Unsplash":  # پوری (10MB+) تصویر کے بجائے چھوٹی
        c = Candidate(**{**c.to_dict(), "id": f"{c.id}-w{wide}", "url": f"{c.url}&w={wide}"})
    return storyboard._download(c)


def _crop(img, size: tuple[int, int]):
    """درمیان سے کاٹیں، مگر ذرا اوپر سے (چہرے اوپر ہوتے ہیں)۔"""
    from PIL import ImageOps
    return ImageOps.fit(img.convert("RGB"), size, centering=(0.5, 0.3))


def photo_print(src: Path, out: Path) -> None:
    """اصلی تصویر، جیسی ہے: صرف کٹائی اور ہلکی گرم روشنی (photo print جیسی)۔"""
    from PIL import Image, ImageEnhance
    with Image.open(src) as im:
        img = ImageEnhance.Color(_crop(im, PRINT)).enhance(0.92)
    r, g, b = img.split()
    Image.merge("RGB", (r.point(lambda v: min(255, int(v * 1.03 + 3))), g, b.point(lambda v: int(v * 0.93)))).save(out, quality=92)


def whole_photo(src: Path, out: Path, longest: int = 2200) -> None:
    """پوری اسکرین والی تصویر: کٹائی نہیں (کیمرہ خود اس پر چلتا ہے)، صرف ہلکی گرم روشنی۔"""
    from PIL import Image, ImageEnhance, ImageOps
    with Image.open(src) as im:
        img = ImageOps.exif_transpose(im).convert("RGB")
    img.thumbnail((longest, longest))
    r, g, b = ImageEnhance.Color(img).enhance(0.94).split()
    Image.merge("RGB", (r.point(lambda v: min(255, int(v * 1.02 + 2))), g, b.point(lambda v: int(v * 0.95)))).save(out, quality=92)


def shape_of(path: Path, kind: str, size: tuple[int, int]) -> float:
    """چوڑائی / اونچائی: کھڑی تصویر لیٹے فریم میں پوری اسکرین کے بجائے ایک طرف لگتی ہے۔"""
    if kind == "video":
        return round(size[0] / size[1], 3)
    from PIL import Image
    with Image.open(path) as im:
        return round(im.width / im.height, 3)


SKY = re.compile(r"\b(cloud|clouds|cloudy|sky|skies|بادل|آسمان)\b", re.I)
SKY_DRIFT = 0.012  # بادل ایک سیکنڈ میں فریم کی چوڑائی کا اتنا حصہ سرکیں (کھڑکی سے دکھنے والی رفتار)


def drift(src: Path) -> float:
    """ویڈیو میں منظر کتنا تیز سرکتا ہے: فی سیکنڈ چوڑائی کا حصہ (phase correlation)۔"""
    import subprocess

    import numpy as np
    w, h, n = 192, 108, 32
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-t", "4", "-vf", f"fps=10,scale={w}:{h},format=gray",
                          "-f", "rawvideo", "-"], capture_output=True).stdout
    frames = np.frombuffer(raw, np.uint8)
    frames = frames[:len(frames) // (w * h) * w * h].reshape(-1, h, w).astype(np.float32)
    if len(frames) < 6:
        return 0.0
    win = np.outer(np.hanning(n), np.hanning(n))
    moves = []
    for a, b in zip(frames[:-2:3], frames[2::3]):  # 0.2 سیکنڈ کا فرق
        for y in range(0, h - n + 1, 19):
            for x in range(0, w - n + 1, 32):
                p, q = a[y:y + n, x:x + n], b[y:y + n, x:x + n]
                if p.std() < 5:  # خالی آسمان: حرکت ناپی نہیں جا سکتی
                    continue
                f = np.fft.fft2((p - p.mean()) * win) * np.conj(np.fft.fft2((q - q.mean()) * win))
                c = np.fft.ifft2(f / (np.abs(f) + 1e-6)).real
                dy, dx = np.unravel_index(int(c.argmax()), c.shape)
                if c.max() > 0.08:
                    moves.append(float(np.hypot(min(dx, n - dx), min(dy, n - dy))))
    return float(np.mean(moves)) / w / 0.2 if len(moves) >= 8 else 0.0


def calm_sky(src: Path, kind: str, about: str, secs: float, log: Callable[[str], None] = print) -> Path:
    """بادل والی clip میں بادل دوڑ رہے ہوں (timelapse) تو اسے قدرتی رفتار تک آہستہ کریں؛ باقی clips ویسی ہی رہیں۔"""
    if kind != "video" or not SKY.search(about):
        return src
    slow = min(12.0, drift(src) / SKY_DRIFT)
    if slow < 1.4:
        return src
    key = hashlib.sha1(f"{Path(src).resolve()}|{slow:.1f}|{secs:.1f}".encode()).hexdigest()[:12]
    out = config.CACHE_DIR / f"calm_{key}.mp4"
    if not out.exists():
        log(f"   ☁️ بادل {slow:.0f} گنا آہستہ کیے")
        tmp = out.with_suffix(".part.mp4")
        # بیچ کے frames حرکت کے حساب سے بنتے ہیں، تاکہ آہستہ ہو کر جھٹکے نہ لگیں
        media.ffmpeg("-i", str(Path(src).resolve()), "-t", f"{secs + 0.5:.2f}", "-an", "-vf",
                     f"scale=960:-2,setpts={slow:.2f}*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me=epzs:vsbmc=0:scd=none",
                     "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", str(tmp))
        tmp.replace(out)
    return out


# کھلے مناظر کے پیچھے اصلی فلمایا ہوا آسمان: موقع کے مطابق
SKIES = {"day": "white clouds blue sky", "sunset": "sunset clouds sky", "storm": "dark storm clouds sky", "night": "night sky stars"}
_SKY_OF = {"evolution": "day", "paths": "sunset", "history": "storm", "collapse": "storm", "network": "night"}


_OUTSIDE = re.compile(r"\b(roads?|plains?|fields?|sky|horizon|desert|mountains?|sea|river|village|city|street)\b")
_INSIDE = re.compile(r"\b(hall|bench|benches|room|workshop|table|desk|house|factory|space|office)\b")
_MOODS = [("night", r"\b(night|stars|moon)"), ("storm", r"\b(storm|rain|thunder)"), ("sunset", r"\b(evening|sunset|sunrise|dawn|morning|warm light|low sun)")]


def sky_for(motion: dict) -> str:
    """اس منظر کے اوپر کون سا آسمان؛ کمرے والے مناظر کے لیے خالی۔"""
    if motion["kind"] == "travel":
        return "night" if "night" in motion.get("text", "") else "day"
    if motion["kind"] == "own":  # a scene under the open sky gets a filmed sky, a room does not
        told = motion.get("text", "").lower()
        if not _OUTSIDE.search(told) or _INSIDE.search(told):
            return ""
        return next((mood for mood, words in _MOODS if re.search(words, told)), "day")
    return _SKY_OF.get(motion["kind"], "")


# ہر موقع کے آسمان کی اوسط روشنی (0..1): دن کا آسمان گہرا نیلا نہ لگے، رات کا سفید نہ لگے
_BRIGHT = {"day": 0.6, "sunset": 0.52, "storm": 0.36, "night": 0.16}


def daylight(src: Path, mood: str) -> str:
    """clip کی روشنی اس موقع کے برابر لانے والا ffmpeg filter۔"""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-frames:v", "1", "-vf", "scale=32:18,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    now = min(0.95, max(0.03, sum(raw) / max(1, len(raw)) / 255))
    gamma = min(2.4, max(0.55, math.log(now) / math.log(_BRIGHT[mood])))
    return f"eq=gamma={gamma:.2f}:saturation={0.92 if gamma > 1.15 else 1}"


def _new_sky(mood: str, shelf: Path, have: set[str], seed: int, log: Callable[[str], None]) -> Path | None:
    """library میں ایک نیا آسمان: فلمائی ہوئی چھوٹی clip، ورنہ اصلی تصویر جو بہت آہستہ سرکتی ہے؛ نہ مل سکے تو None۔"""
    found = []
    for search in (sources.search_pixabay, sources.search_unsplash):  # بادلوں اور تاروں کے لیے یہی دو کافی اور تیز ہیں
        try:
            found += [c for c in search(SKIES[mood], (960, 540)) if c.key not in have]
        except (requests.RequestException, ValueError, KeyError) as e:
            log(f"   ⚠️ {type(e).__name__}")
    clean = [c for c in found if not _NOT_ONLY_SKY.search(c.title)] or found[:3]
    films = sorted((c for c in clean if c.kind == "video"), key=lambda c: c.size or 9e9)[:4]  # چھوٹی فائلیں: سست انٹرنیٹ
    photos = [c for c in clean if c.kind == "image"][:4]
    for c in [*films[seed % max(1, len(films)):][:1], *photos[seed % max(1, len(photos)):][:1]]:
        try:
            path = _fetch(c, 1600)
            if not path:
                continue
            out = shelf / f"{hashlib.sha1(c.key.encode()).hexdigest()[:10]}.mp4"
            if c.kind == "video":
                still = calm_sky(path, "video", "sky", SKY_SECONDS, log)
                render.normalize_clip(still, out, (1280, 720), SKY_SECONDS, "video", daylight(still, mood))
            else:
                media.ffmpeg("-loop", "1", "-i", str(path.resolve()), "-t", f"{SKY_SECONDS}", "-vf",
                             f"scale=1480:833:force_original_aspect_ratio=increase,crop=1280:720:x='(iw-1280)*t/{SKY_SECONDS}':y='(ih-720)/3',"
                             f"fps={config.FPS},setsar=1,{daylight(path, mood)},format=yuv420p", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out.name, cwd=shelf)
        except (requests.RequestException, OSError, RuntimeError) as e:
            log(f"   ⚠️ {c.source}: {type(e).__name__}")
            continue
        out.with_suffix(".json").write_text(json.dumps({"key": c.key, "asset": asdict(storyboard.asset_for(c, 0, path))}, ensure_ascii=False), encoding="utf-8")
        log(f"   🌤️ اصلی آسمان ({mood}): {c.source} · {c.author}")
        return out
    return None


SKY_SECONDS = 20.0
# عنوان میں یہ ہوں تو clip میں صرف آسمان نہیں (عمارت، پنکھا، پرندے 3D دنیا کے اوپر عجیب لگیں گے)
_NOT_ONLY_SKY = re.compile(r"\b(aurora|northern lights|city|building|skyline|tower|turbine|windmill|bird|plane|airplane|aircraft|tree|forest|mountain|sea|ocean|beach|lake|river|field|road|house|man|woman|people|silhouette|flag|drone|animation|3d)", re.I)
SKY_SHELF = 3  # ہر موقع کی اتنی clips جمع ہو جائیں تو پھر download نہیں


def prepare_sky(mood: str, scene_id: int, d: Path, seed: int = 0, log: Callable[[str], None] = print) -> tuple[dict | None, list[Asset]]:
    """ایک موقع کا آسمان پوری ویڈیو میں ایک ہی: sky_day.mp4۔ clips ایک بار آ کر library میں رہتی ہیں؛
    کوئی بھی نہ ہو تو None (رنگوں والا آسمان رہتا ہے، ویڈیو نہیں رکتی)۔"""
    name, note = f"sky_{mood}.mp4", d / f"sky_{mood}.json"
    if (d / name).exists() and note.exists():
        return {"src": name, "kind": "video"}, [Asset(**json.loads(note.read_text(encoding="utf-8")))]
    shelf = config.CACHE_DIR / "skies" / mood
    shelf.mkdir(parents=True, exist_ok=True)
    have = sorted(x for x in shelf.glob("*.mp4") if x.with_suffix(".json").exists())
    pick = None
    if len(have) < SKY_SHELF:
        pick = _new_sky(mood, shelf, {json.loads(x.with_suffix(".json").read_text(encoding="utf-8"))["key"] for x in have}, seed, log)
    if not pick and have:
        pick = have[seed % len(have)]
    if not pick:
        return None, []
    asset = Asset(**{**json.loads(pick.with_suffix(".json").read_text(encoding="utf-8"))["asset"], "scene_id": scene_id})
    shutil.copy(pick, d / name)
    note.write_text(json.dumps(asdict(asset), ensure_ascii=False), encoding="utf-8")
    return {"src": name, "kind": "video"}, [asset]


def _build(kind: str, src: Path, src_kind: str, out: Path, secs: float, grade: str, size: tuple[int, int]) -> None:
    from PIL import Image
    if kind in FULL and src_kind != "video":
        whole_photo(src, out)
    elif kind == "gallery" and src_kind != "video":
        photo_print(src, out)
    elif src_kind == "video":
        if kind == "monument":
            src = calm_sky(src, "video", "sky", secs)
        render.normalize_clip(src, out, size, secs, "video", grade)
    else:
        with Image.open(src) as im:
            _crop(im, size).save(out, quality=92)


def _credit(c: Candidate) -> str:
    """نام والی اصلی تصویر کے کونے میں چھوٹی سی سند: کس نے لی، کہاں سے۔"""
    author = re.sub(r"\s+", " ", c.author).strip()
    return f"Photo: {author}, {c.license}"[:80] if c.source == "Wikimedia Commons" and 0 < len(author) <= 40 else ""


def prepare(scene_id: int, motion: dict, d: Path, secs: float, grade: str = "", labels: dict | None = None,
            log: Callable[[str], None] = print, first: int = 0, frame: tuple[int, int] = (1920, 1080),
            spans: list[float] | None = None, used: set[str] | None = None) -> tuple[list[dict | None], list[Asset]]:
    """منظر کی ہر چیز کے لیے ایک فائل۔ واپس: ([{src, kind} یا None]، ledger)۔ پہلے سے بنی ہو تو وہی۔
    frame: ویڈیو کا سائز (پوری اسکرین والے مناظر کے لیے)؛ spans: ہر چیز کتنے سیکنڈ اسکرین پر رہے گی،
    تاکہ 4 سیکنڈ سے لمبی چیز کے لیے اسی کی دوسری clip بھی آئے؛ used: ویڈیو میں لگ چکی clips، دوبارہ نہ آئیں۔"""
    used = used if used is not None else set()
    kind = motion["kind"]
    full = kind in FULL
    size = frame if full else SIZES[kind]
    if kind == "compare":  # دو تصویریں آمنے سامنے: خانے کی اپنی شکل، ورنہ کھڑی clip دوبارہ کٹتی ہے
        size = (1080, 864) if frame[1] > frame[0] else (1280, 946)
    index_file = d / "motion_media.json"
    index = json.loads(index_file.read_text(encoding="utf-8")) if index_file.exists() else {}
    out: list[dict | None] = []
    assets: list[Asset] = []
    for i, item in enumerate(motion.get("items") or []):
        last_in_gallery = kind == "gallery" and i > 0 and i == len(motion["items"]) - 1
        label = (labels or {}).get(item["label"], item["label"])
        query = item.get("image") or ("" if kind == "own" or re.search(r"[\u0600-\u06FF]", label) else label)
        if kind in BACKDROP:
            query = "" if i else item.get("image") or BACKDROP[kind]
        if last_in_gallery and i >= 3 and (found := jobs.atlas(log)):  # باقی پیشوں کے ایک جیسے cards
            name = f"pic_{scene_id:02d}_{first + i}.jpg"
            shutil.copy(found[0], d / name)
            out.append({"src": name, "kind": "image"})
            assets += jobs.ledger(scene_id, found[1])
            continue
        if last_in_gallery or not query:  # gallery کی آخری چیز "سب" ہے: اس کی اپنی تصویر نہیں
            out.append(None)
            continue
        slot = f"pic_{scene_id:02d}_{first + i}"  # ایک سین میں کئی مناظر ہوں تو نام نہ ٹکرائیں
        want = 2 if full and kind != "own" and spans and i < len(spans) and spans[i] > 4.4 else 1
        key = hashlib.sha1(f"{VERSION}|{kind}|{query}|{secs:.1f}|{grade}|{size}|{want}|{matching.picks.get(query, '')}{matching.picks.get(query + matching.MIDDLE, '')}".encode()).hexdigest()[:12]
        old = index.get(slot)
        if old and old["key"] == key and all((d / f["src"]).exists() for f in (old["file"], *old["file"].get("more", []))):
            out.append(old["file"])
            assets += [Asset(**a) for a in old["assets"]]
            used |= set(old.get("keys", []))
            continue
        file, mine, keys = None, [], []
        tries = candidates(query, True, log, size) if full else candidates(query, kind != "evolution", log)  # پرانے دور کی اصلی تصویر clip سے بہتر
        tries = sorted(tries, key=lambda c: (c.key != matching.picks.get(query), c.key in used))  # the chosen one, also when a hidden clip of the scene has it
        # clips نہ اتریں تو اصلی تصویریں (چھوٹی، جلد اترتی ہیں): صرف نام والی خالی تختی نہ دکھے
        early = tries[:storyboard.MAX_ATTEMPTS + want - 1]
        for c in [*early, *[c for c in tries if c.kind == "image" and c not in early][:4]]:
            if file and (len(mine) >= want or c.kind != "video"):  # دوسری صرف اصلی clip؛ ورنہ اسی تصویر پر کیمرہ چلتا ہے
                break
            try:
                path = _fetch(c, 1920) if full else _fetch(c)
                if not path:
                    continue
                as_video = c.kind == "video"
                name = f"{slot}{'_1' if file else ''}.{'mp4' if as_video else 'jpg'}"
                _build(kind, path, c.kind, d / name, secs, grade, size)
            except (requests.RequestException, OSError, RuntimeError) as e:
                log(f"   ⚠️ {c.source}: {type(e).__name__}")
                continue
            asset = storyboard.asset_for(c, scene_id, path)
            if kind == "gallery" and not as_video:
                asset.extra["edited"] = "cropped, warm tone"
            elif full and not as_video:
                asset.extra["edited"] = "warm tone, camera movement"
            made = {"src": name, "kind": "video" if as_video else "image"}
            if full:
                made["aspect"] = shape_of(d / name, made["kind"], size)
                if not as_video and c.key == matching.picks.get(query) and (middle := matching.picks.get(query + matching.MIDDLE)):
                    made["focus"] = int(middle) / 100
                if credit := _credit(c):
                    made["credit"] = credit
            mine.append(asset)
            keys.append(c.key)
            used.add(c.key)
            if file:
                file.setdefault("more", []).append(made)
            else:
                file = made
            log(f"   🖼️ {label}: {c.source} · {c.author}")
            if len(mine) >= want:
                break
        out.append(file)
        assets += mine
        if file:
            index[slot] = {"key": key, "file": file, "assets": [asdict(a) for a in mine], "keys": keys}
            index_file.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
        else:
            log(f"   ⚠️ {label}: \"{query}\" کی کوئی تصویر نہیں ملی؛ صرف نام دکھے گا")
    return out, assets
