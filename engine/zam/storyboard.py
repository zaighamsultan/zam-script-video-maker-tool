"""Storyboard: ہر سین کے لیے بی رول کے کئی امیدوار، ان میں سے چنا ہوا، یا user کا اپنا upload۔

project/storyboard.json میں محفوظ ہوتا ہے:
  {"scenes": {"1": {"keywords": [...], "candidates": [...], "selected": "Pixabay:123", "upload": null}}}

keywords بدلیں تو اسی سین کی تلاش دوبارہ ہوتی ہے؛ ورنہ user کا انتخاب برقرار رہتا ہے۔
"""
from __future__ import annotations

import hashlib
import json
import re
import time
import uuid
from dataclasses import replace
from itertools import zip_longest
from pathlib import Path
from typing import Callable

import requests

from . import config, matching, media, sources, words_en
from .models import Asset, Scene, Script
from .sources import Candidate

# ایک سین کے لیے کتنے امیدوار download کرنے کی کوشش کریں (سست انٹرنیٹ پر ہر کوشش منٹوں لے سکتی ہے)
MAX_ATTEMPTS = 4
# (connect, read) سیکنڈ: پہلا byte جلد نہ آئے تو چھوڑ دیں
DOWNLOAD_TIMEOUT = (15, 30)
DOWNLOAD_MAX = 180  # ایک فائل پر زیادہ سے زیادہ اتنے سیکنڈ؛ net سست ہو تو اگلی (چھوٹی) clip آزمائی جائے، ویڈیو اٹکی نہ رہے

UPLOAD_KINDS = {".mp4": "video", ".mov": "video", ".webm": "video", ".mkv": "video",
                ".jpg": "image", ".jpeg": "image", ".png": "image", ".webp": "image"}


def path_for(project: Path) -> Path:
    return project / "storyboard.json"


def load(project: Path) -> dict:
    p = path_for(project)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"scenes": {}}


def save(project: Path, board: dict) -> None:
    path_for(project).write_text(json.dumps(board, ensure_ascii=False, indent=1), encoding="utf-8")


def search_size(script: Script) -> tuple[int, int]:
    """امیدوار اسی شکل (کھڑی/لیٹی) کے ڈھونڈیں جو پہلا format ہے۔"""
    formats = script.options.get("formats") or ["short"]
    return config.SIZES[formats[0]]


# پراجیکٹ میں تصاویر کا زیادہ سے زیادہ حصہ (باقی اصلی ویڈیو)
MAX_IMAGE_SHARE = 0.2


def _alt_queries(keywords: list[str]) -> list[str]:
    """ویڈیو نہ ملے تو زیادہ عام تلاش: ہر keyword الگ، پھر ہر ایک کے پہلے دو الفاظ۔"""
    out = []
    for k in keywords:
        out.append(k)
        words = k.split()
        if len(words) > 2:
            out.append(" ".join(words[:2]))
        if len(words) > 1:
            out.append(words[-1])
    return list(dict.fromkeys(q for q in out if q))


def best_pick(ranked: list[Candidate]) -> str | None:
    """پہلے سب سے اچھی ویڈیو؛ ویڈیو بالکل نہ ہو تب تصویر۔"""
    chosen = set(matching.picks.values())
    for c in ranked:
        if c.key in chosen or c.kind == "video":
            return c.key
    return ranked[0].key if ranked else None


def search_scene(scene: Scene, keywords: list[str], size: tuple[int, int],
                 log: Callable[[str], None] = print) -> dict:
    """ایک سین کے امیدوار ڈھونڈ کر CLIP سے ترتیب دیں۔ ویڈیو نہ ملے تو وسیع تلاش صرف ویڈیو کی۔"""
    # ہر keyword کی اپنی تلاش: "city night, old clock" ایک ساتھ ڈھونڈنے پر دونوں میں سے کچھ نہیں ملتا
    lists = []
    for k in keywords[:6] or [""]:
        got = sources.search_all([k] if k else [], size, log)
        for c in got:
            c.query = k or c.query
        lists.append(matching.rank(got, matching.scene_text([k]), log) if k else got)
    found, seen = [], set()
    for row in zip_longest(*lists):  # پہلے ہر keyword کا بہترین، پھر ہر ایک کا دوسرا...
        for c in row:
            if c and c.key not in seen:
                seen.add(c.key)
                found.append(c)
    ranked = found
    if not any(c.kind == "video" for c in found):
        for q in _alt_queries(keywords):
            more = [c for c in sources.search_all([q], size, log) if c.kind == "video"]
            if more:
                log(f"   🔁 سین {scene.id}: ویڈیو \"{q}\" سے ملی")
                found += [c for c in more if c.key not in {f.key for f in found}]
                ranked = matching.rank(found, matching.scene_text(keywords), log)
                break
    return {
        "keywords": keywords,
        "candidates": [c.to_dict() for c in ranked],
        "selected": best_pick(ranked),
        "upload": None,
    }


def ensure(script: Script, project: Path, log: Callable[[str], None] = print,
           on_scene: Callable[[Scene], None] | None = None) -> dict:
    """جن سینز کا storyboard نہیں یا جن کے keywords بدل گئے، صرف ان کی تلاش کریں۔"""
    board = load(project)
    size = search_size(script)
    for scene in script.scenes:
        if on_scene:
            on_scene(scene)
        entry = board["scenes"].get(str(scene.id))
        if entry and entry["keywords"] == scene.broll_keywords:
            continue
        upload = entry.get("upload") if entry else None
        board["scenes"][str(scene.id)] = {**search_scene(scene, scene.broll_keywords, size, log), "upload": upload}
        save(project, board)
    # اسکرپٹ سے ہٹائے گئے سین
    ids = {str(s.id) for s in script.scenes}
    board["scenes"] = {k: v for k, v in board["scenes"].items() if k in ids}
    save(project, board)
    return board


def signature(board: dict) -> str:
    """انتخاب کا خلاصہ؛ یہ بدلے تو preview دوبارہ تیار ہونا چاہیے۔"""
    picks = {k: (v.get("upload") or {}).get("file") or v.get("selected") for k, v in board["scenes"].items()}
    return hashlib.sha1(json.dumps(picks, sort_keys=True).encode()).hexdigest()[:12]


# ---------------------------------------------------------------- چنے ہوئے کلپ کو فائل بنانا

def _download(c: Candidate) -> Path | None:
    """کلپ یا تصویر اتاریں۔ تیز چمکنے والی clip (strobe، siren) نہیں لی جاتی: آنکھوں کو چبھتی ہے اور خطرناک ہے۔"""
    path = _fetch_steady(c)
    if not path or c.kind != "video":
        return path
    note = path.with_suffix(".flashes")  # ہر clip ایک ہی بار ناپی جائے
    if not note.exists():
        note.write_text(str(media.flashes(path)), encoding="utf-8")
    return path if int(note.read_text(encoding="utf-8")) <= media.MAX_FLASHES else None


# انٹرنیٹ سست نکلے تو اتنی دیر (سیکنڈ) سیدھی چھوٹی فائل لی جائے، ہر clip پر دوبارہ وقت ضائع نہ ہو
_SLOW_FOR = 900
_slow_until = [0.0]


def _light(c: Candidate) -> Candidate | None:
    """اسی clip کی چھوٹی فائل (Pixabay ایک ہی clip کئی سائز میں دیتا ہے)۔"""
    url = re.sub(r"_(large|medium)\.mp4", "_small.mp4", c.url)
    return replace(c, id=f"{c.id}-small", url=url) if url != c.url else None


# ذریعہ کہے "ذرا رکیں" (429): چنی ہوئی clip چھوڑنے کے بجائے اتنی دیر رکیں؛ پھر بھی نہ مانے تو کچھ دیر دوبارہ نہ آزمائیں
_BUSY_WAITS = (15, 30)
_busy_until = [0.0]


def _fetch_patient(c: Candidate) -> Path | None:
    for wait in (*_BUSY_WAITS, None):
        try:
            return _fetch_file(c)
        except requests.HTTPError as e:
            if e.response is None or e.response.status_code != 429 or time.monotonic() < _busy_until[0]:
                raise
            if wait is None:
                _busy_until[0] = time.monotonic() + 180
                raise
            asked = e.response.headers.get("retry-after", "")
            time.sleep(min(45, int(asked)) if asked.isdigit() else wait)
    return None


def _fetch_steady(c: Candidate) -> Path | None:
    """انٹرنیٹ جائے تو انتظار اور پھر یہی clip؛ سست ہو تو اسی clip کی چھوٹی فائل۔"""
    small = _light(c)
    if small and time.monotonic() < _slow_until[0]:
        c, small = small, None
    try:
        return _fetch_patient(c)
    except requests.RequestException as e:
        if not sources.online():
            sources.wait_online()
            return _fetch_file(small or c)
        if not (small and isinstance(e, (requests.Timeout, requests.ConnectionError))):
            raise
    _slow_until[0] = time.monotonic() + _SLOW_FOR
    return _fetch_file(small)


def _last_chance(cands: list[Candidate], log: Callable[[str], None]) -> tuple[Candidate, Path] | None:
    """چنی ہوئی clips نہ اتر سکیں تو خالی تصویر کبھی نہیں: پہلے اصلی تصویریں (چھوٹی، جلد اترتی ہیں)، پھر سب سے چھوٹی clips۔"""
    photos = [c for c in cands if c.kind == "image"][:6]
    films = sorted((c for c in cands if c.kind == "video"), key=lambda c: c.size or 9e9)[:3]
    for c in [*photos, *films]:
        try:
            if path := _download(c):
                return c, path
        except requests.RequestException as e:
            log(f"   ⚠️ {c.source} download fail: {type(e).__name__}")
    return None


def rescue(project: Path, board: dict, scene: Scene, size: tuple[int, int],
           log: Callable[[str], None] = print) -> tuple[Path, Asset, str]:
    """سین کی اپنی تلاش سے کچھ بھی نہ اترا: سادہ تلاش سے اصلی منظر۔ وہ بھی نہ ملے تو رک جائیں، خالی رنگ نہیں۔"""
    for query in (*_alt_queries(scene.broll_keywords)[1:3], words_en.GENERIC[scene.id * 5 % len(words_en.GENERIC)]):
        log(f"   🔁 سین {scene.id}: سادہ تلاش \"{query}\"")
        if hit := _last_chance(sources.search_all([query], size, log), log):
            return hit[1], asset_for(hit[0], scene.id, hit[1]), hit[0].kind
    raise sources.NoInternet(f"سین {scene.id} کے لیے کوئی clip یا تصویر نہیں اتر سکی (انٹرنیٹ بہت سست ہے)۔ خالی تصویر والی ویڈیو نہیں بنائی گئی؛ "
                             "آواز اور باقی clips محفوظ ہیں۔ کچھ دیر بعد دوبارہ چلائیں۔")


def _fetch_file(c: Candidate) -> Path | None:
    url = c.url
    if c.source == "Unsplash" and "&w=" not in url and "?" in url:
        url += "&w=2400"  # پوری تصویر 10 MB تک کی ہوتی ہے؛ اتنی چوڑائی پوری اسکرین کو کافی ہے
    if c.source == "NASA":
        url = sources.resolve_nasa(c)
        if not url:
            return None
    if c.source == "Unsplash":
        sources.unsplash_track_download(c)
    ext = Path(url.split("?")[0]).suffix.lower() or (".mp4" if c.kind == "video" else ".jpg")
    folder = config.CACHE_DIR / "broll"
    folder.mkdir(parents=True, exist_ok=True)
    safe_id = "".join(ch for ch in c.id if ch.isalnum() or ch in "-_")[:60]
    path = folder / f"{c.source.split()[0].lower()}_{safe_id}{ext}"
    if path.exists():
        return path
    # ہر کام کی اپنی عارضی فائل: دو jobs ایک ہی کلپ ساتھ ساتھ اتاریں تو ٹکراتی نہیں
    tmp = path.with_suffix(f"{path.suffix}.{uuid.uuid4().hex[:8]}.part")
    written, late = 0, False
    began = time.monotonic()
    until = began + DOWNLOAD_MAX
    with requests.get(url, stream=True, timeout=DOWNLOAD_TIMEOUT, headers={"User-Agent": sources.USER_AGENT}) as r:
        r.raise_for_status()
        total = int(r.headers.get("content-length", 0))
        if total > sources.MAX_BYTES:
            return None
        with open(tmp, "wb") as f:
            for chunk in r.iter_content(1 << 16):
                written += len(chunk)
                now = time.monotonic()
                # 15 سیکنڈ کی رفتار بتا دے کہ یہ وقت پر نہیں اترے گی تو باقی وقت ضائع نہ کریں
                late = now > until or now - began > 15 and total and total / written * (now - began) > DOWNLOAD_MAX
                if late or written > sources.MAX_BYTES:
                    break
                f.write(chunk)
    if late or written > sources.MAX_BYTES:
        tmp.unlink(missing_ok=True)
        if late:
            raise requests.Timeout(f"download بہت سست ({written // 1024} KB)")
        return None
    try:
        tmp.replace(path)
    except PermissionError:  # Windows: دوسرا job یہی فائل بنا چکا اور استعمال کر رہا ہے
        if not path.exists():
            raise
        tmp.unlink(missing_ok=True)
    return path


def asset_for(c: Candidate, scene_id: int, path: Path) -> Asset:
    return Asset(scene_id, c.kind, c.source, c.title or f"{c.source} {c.id}", c.author, c.page_url,
                 c.license, c.license_url, str(path), ai_generated=bool(c.extra.get("ai_generated")),
                 extra={"query": c.query, **c.extra})


def materialize(project: Path, board: dict, scene: Scene, log: Callable[[str], None] = print,
                prefer: str = "") -> tuple[Path, Asset, str] | None:
    """سین کا چنا ہوا مواد local فائل کے طور پر: (path، ledger entry، video|image)۔
    prefer: اس تلاش سے ملی ویڈیو پہلے، مگر صرف تب جب user نے خود کوئی اور clip نہ چنی ہو۔"""
    entry = board["scenes"].get(str(scene.id))
    if not entry:
        return None
    up = entry.get("upload")
    if up:
        path = project / up["file"]
        asset = Asset(scene.id, up["kind"], "User upload", up.get("name", path.name), "Creator", "",
                      "Owned by the creator", "", str(path))
        return path, asset, up["kind"]

    # چنا ہوا پہلے، پھر باقی (download fail ہو تو اگلا)
    cands = [Candidate(**c) for c in entry["candidates"]]
    first = entry.get("selected")
    if prefer and first == best_pick(cands):
        first = next((c.key for c in cands if c.query == prefer and c.kind == "video"), first)
    cands.sort(key=lambda c: c.key != first)
    failed_sources: set[str] = set()
    attempts = 0
    for c in cands:
        if c.url.startswith("local:"):  # AI تصویر: پراجیکٹ میں پہلے سے موجود
            path = project / c.url.removeprefix("local:")
            if path.exists():
                return path, asset_for(c, scene.id, path), c.kind
            continue
        # جو ذریعہ ابھی fail ہوا اس کے باقی امیدوار چھوڑ دیں؛ اور زیادہ سے زیادہ 4 کوششیں
        if c.source in failed_sources or attempts >= MAX_ATTEMPTS:
            continue
        attempts += 1
        try:
            path = _download(c)
        except requests.RequestException as e:
            log(f"   ⚠️ {c.source} download fail: {type(e).__name__}")
            failed_sources.add(c.source)
            continue
        if path:
            if c.key != first:
                log(f"   ↪️ سین {scene.id}: چنا ہوا کلپ نہیں ملا، اگلا استعمال ہوا ({c.source})")
            return path, asset_for(c, scene.id, path), c.kind
    if hit := _last_chance(cands, log):
        log(f"   ↪️ سین {scene.id}: چھوٹی فائل استعمال ہوئی ({hit[0].source})")
        return hit[1], asset_for(hit[0], scene.id, hit[1]), hit[0].kind
    return None


def _in_order(candidates: list[dict], wanted: list[str]) -> list[dict]:
    """ہر shot کے لیے پہلے اسی کی تلاش سے ملا کلپ، پھر باقی اپنی ترتیب میں۔"""
    left, out = list(candidates), []
    for q in wanted:
        hit = next((c for c in left if q and c.get("query") == q and c["kind"] == "video"), None)
        if hit:
            left.remove(hit)
            out.append(hit)
    return out + left


def extra_clips(board: dict, scene: Scene, count: int, used: set[str], log: Callable[[str], None] = print,
                wanted: list[str] | None = None) -> list[tuple[Path, Asset, str]]:
    """fast cuts: اسی سین کے امیدواروں میں سے مزید ویڈیو کلپس (جو کسی اور سین میں استعمال نہ ہوئے ہوں)۔
    wanted: ہر shot میں کیا دکھنا چاہیے (director کی ترتیب)۔"""
    entry = board["scenes"].get(str(scene.id))
    if not entry or count <= 0:
        return []
    out: list[tuple[Path, Asset, str]] = []
    failed_sources: set[str] = set()
    attempts = 0
    free = [c for c in entry["candidates"] if f"{c['source']}:{c['id']}" not in used | {entry.get("selected")}]
    for raw in _in_order(free, wanted or []):
        if len(out) >= count or attempts >= count + 2:
            break
        c = Candidate(**raw)
        if c.kind != "video" or c.key == entry.get("selected") or c.key in used or c.url.startswith("local:"):
            continue
        if c.source in failed_sources:
            continue
        attempts += 1
        try:
            path = _download(c)
        except requests.RequestException as e:
            log(f"   ⚠️ {c.source} download fail: {type(e).__name__}")
            failed_sources.add(c.source)
            continue
        if path:
            used.add(c.key)
            out.append((path, asset_for(c, scene.id, path), "video"))
    return out
