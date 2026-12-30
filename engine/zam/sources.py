"""Stock فوٹیج کے ذرائع: ہر ذریعہ keywords سے "امیدوار" (candidates) لوٹاتا ہے۔

یہاں صرف تلاش ہوتی ہے، download نہیں: ہر امیدوار کی ایک چھوٹی thumbnail ہوتی ہے جسے
CLIP دیکھ کر بتاتا ہے کہ وہ سین سے کتنا ملتا ہے۔ download صرف چنے گئے کلپ کا ہوتا ہے۔

نیا ذریعہ جوڑنا ہو (مثلاً کوئی paid service) تو ایک search function لکھ کر SOURCES میں ڈال دیں۔
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from typing import Callable

import requests

from . import config

PER_SOURCE = 6  # ہر ذریعے سے کتنے امیدوار
MAX_BYTES = 30 * 1024 * 1024  # 30MB سے بڑی فائل نہیں (سست انٹرنیٹ)
# Wikimedia کی پالیسی: خودکار درخواستوں میں اپنی پہچان والا User-Agent
USER_AGENT = "ZAMVideoTool/0.4 (personal video tool)"


@dataclass
class Candidate:
    source: str
    id: str
    kind: str              # video | image
    thumb: str             # چھوٹی تصویر کا URL (CLIP اور UI کے لیے)
    url: str               # اصل فائل (یا NASA میں manifest) کا URL
    width: int
    height: int
    author: str
    page_url: str
    license: str
    license_url: str
    title: str = ""
    duration: float = 0.0
    size: int = 0
    query: str = ""
    score: float | None = None  # CLIP: سین سے کتنا ملتا ہے
    extra: dict = field(default_factory=dict)

    @property
    def key(self) -> str:
        return f"{self.source}:{self.id}"

    def to_dict(self) -> dict:
        return asdict(self)


def _clean(text: str) -> str:
    """HTML tags ہٹا کر سادہ text (Wikimedia میں مصنف کا نام HTML میں ہوتا ہے)۔"""
    return html.unescape(re.sub(r"<[^>]+>", "", text or "")).strip()


def _get(url: str, **kwargs) -> dict:
    kwargs.setdefault("timeout", 30)
    kwargs.setdefault("headers", {}).setdefault("User-Agent", USER_AGENT)
    resp = requests.get(url, **kwargs)
    resp.raise_for_status()
    return resp.json()


# ---------------------------------------------------------------- Pixabay (videos)

def _pixabay_file(hit: dict, target: int) -> dict | None:
    files = [f for f in hit.get("videos", {}).values()
             if f.get("url") and f.get("width") and f.get("size", 0) <= MAX_BYTES]
    if not files:
        return None
    big = [f for f in files if max(f["width"], f["height"]) >= target]
    return min(big, key=lambda f: f["width"]) if big else max(files, key=lambda f: f["width"])


# اصلی مناظر کا اصول: cartoon اور animation والی stock clips نہیں (جب تک خود animation نہ مانگی ہو)
_DRAWN = re.compile(r"\b(animation|animated|cartoon|illustration|clip-?art|motion[- ]graphics?|2d|figurines?|statuette|caricature|green[- ]?screen|chroma[- ]?key)\b", re.I)


def is_drawn(tags: str, query: str) -> bool:
    return bool(_DRAWN.search(tags)) and not _DRAWN.search(query)


def search_pixabay(query: str, size: tuple[int, int]) -> list[Candidate]:
    key = config.key("PIXABAY_API_KEY")
    if not key:
        return []
    data = _get("https://pixabay.com/api/videos/",
                params={"key": key, "q": query[:100], "per_page": 3 * PER_SOURCE, "safesearch": "true",
                        "video_type": "all" if _DRAWN.search(query) else "film"})
    out = []
    for hit in [h for h in data.get("hits", []) if not is_drawn(h.get("tags", ""), query)][:PER_SOURCE]:
        f = _pixabay_file(hit, max(size))
        if not f:
            continue
        thumb = f.get("thumbnail") or hit.get("videos", {}).get("tiny", {}).get("thumbnail", "")
        out.append(Candidate(
            "Pixabay", str(hit["id"]), "video", thumb, f["url"], f["width"], f["height"],
            hit.get("user", "Unknown"), hit.get("pageURL", ""),
            "Pixabay Content License", "https://pixabay.com/service/license-summary/",
            title=hit.get("tags", ""), duration=hit.get("duration", 0), size=f.get("size", 0), query=query,
        ))
    return out


def search_pixabay_photos(query: str, size: tuple[int, int]) -> list[Candidate]:
    data = _get("https://pixabay.com/api/", params={"key": config.key("PIXABAY_API_KEY"), "q": query[:100], "image_type": "photo", "per_page": 3 * PER_SOURCE,
                                                    "safesearch": "true", "orientation": "vertical" if size[1] > size[0] else "horizontal"})
    return [Candidate("Pixabay", f"photo-{h['id']}", "image", h["webformatURL"].replace("_640.", "_340."), h["largeImageURL"], h.get("imageWidth", 0), h.get("imageHeight", 0),
                      h.get("user", "Unknown"), h.get("pageURL", ""), "Pixabay Content License", "https://pixabay.com/service/license-summary/",
                      title=h.get("tags", ""), query=query)
            for h in data.get("hits", []) if not is_drawn(h.get("tags", ""), query)][:PER_SOURCE]


# ---------------------------------------------------------------- Pexels (videos)

def search_pexels(query: str, size: tuple[int, int]) -> list[Candidate]:
    key = config.key("PEXELS_API_KEY")
    if not key:
        return []
    orientation = "portrait" if size[1] > size[0] else "landscape"
    data = _get("https://api.pexels.com/videos/search", headers={"Authorization": key},
                params={"query": query, "orientation": orientation, "per_page": PER_SOURCE})
    out = []
    for v in data.get("videos", []):
        files = [f for f in v.get("video_files", []) if f.get("file_type") == "video/mp4" and f.get("width")]
        big = [f for f in files if max(f["width"], f["height"]) >= max(size)]
        f = min(big, key=lambda f: f["width"]) if big else (max(files, key=lambda f: f["width"]) if files else None)
        if not f:
            continue
        user = v.get("user", {})
        out.append(Candidate(
            "Pexels", str(v["id"]), "video", v.get("image", ""), f["link"], f["width"], f["height"],
            user.get("name", "Unknown"), v.get("url", ""), "Pexels License", "https://www.pexels.com/license/",
            duration=v.get("duration", 0), query=query,
        ))
    return out


# ---------------------------------------------------------------- Wikimedia Commons (videos + images)

# صرف وہ لائسنس جن میں commercial استعمال کی اجازت ہے (NC اور ND نہیں)
_OK_LICENSE = re.compile(r"^(cc0|public domain|pd|cc by(-sa)? [0-9.]+)", re.I)


def search_wikimedia(query: str, size: tuple[int, int]) -> list[Candidate]:
    data = _get("https://commons.wikimedia.org/w/api.php", params={
        "action": "query", "format": "json", "generator": "search", "gsrnamespace": 6,
        "gsrsearch": f"{query} filetype:video|bitmap", "gsrlimit": PER_SOURCE * 2,
        "prop": "imageinfo", "iiprop": "url|size|extmetadata|mediatype", "iiurlwidth": 320,
    })
    out = []
    for page in (data.get("query", {}).get("pages", {}) or {}).values():
        info = (page.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata", {})
        lic = _clean(meta.get("LicenseShortName", {}).get("value", ""))
        if not _OK_LICENSE.match(lic):
            continue
        kind = "video" if info.get("mediatype") == "VIDEO" else "image"
        if info.get("size", 0) > MAX_BYTES or not info.get("thumburl"):
            continue
        out.append(Candidate(
            "Wikimedia Commons", str(page.get("pageid")), kind, info["thumburl"], info.get("url", ""),
            info.get("width", 0), info.get("height", 0),
            _clean(meta.get("Artist", {}).get("value", "")) or "Unknown",
            info.get("descriptionurl", ""), lic, _clean(meta.get("LicenseUrl", {}).get("value", "")),
            title=page.get("title", "").removeprefix("File:"), size=info.get("size", 0), query=query,
            extra={"requires_attribution": not re.match(r"^(cc0|public domain|pd)", lic, re.I)},
        ))
        if len(out) >= PER_SOURCE:
            break
    return out


# ---------------------------------------------------------------- Wikipedia (نام والے لوگ اور واقعات)

_WIKI = "https://en.wikipedia.org/w/api.php"


def wikimedia_file(title: str, width: int = 1280) -> dict:
    """Commons کی ایک فائل کا پتہ، مصنف اور لائسنس (Wikipedia کے راستے)۔ لائسنس آزاد نہ ہو تو ValueError۔"""
    data = _get(_WIKI, params={"action": "query", "format": "json", "titles": f"File:{title}", "prop": "imageinfo",
                               "iiprop": "url|size|extmetadata|mediatype", "iiurlwidth": width})
    info = next(iter(data["query"]["pages"].values())).get("imageinfo", [{}])[0]
    meta = info.get("extmetadata", {})
    lic = _clean(meta.get("LicenseShortName", {}).get("value", ""))
    if not _OK_LICENSE.match(lic):
        raise ValueError(f"{title}: license {lic or 'unknown'}")
    return {"title": title, "url": info["url"], "thumb": info.get("thumburl") or info["url"],
            "width": info.get("width", 0), "height": info.get("height", 0), "mediatype": info.get("mediatype"),
            "author": _clean(meta.get("Artist", {}).get("value", "")) or "Unknown",
            "page_url": info.get("descriptionurl", ""), "license": lic,
            "license_url": _clean(meta.get("LicenseUrl", {}).get("value", ""))}


def search_wikipedia(query: str) -> list[Candidate]:
    """نام والے مضمون کی مرکزی تصویر، صرف جب مضمون واقعی اسی نام کا ہو (غلط شخص کبھی نہ آئے)۔"""
    ask = {"action": "query", "format": "json", "generator": "search", "gsrsearch": query,
           "gsrlimit": 3, "prop": "pageimages", "piprop": "name", "pilicense": "free"}
    try:
        data = _get(_WIKI, params=ask)
    except requests.HTTPError as e:  # جلدی جلدی پوچھنے پر Wikipedia 429 دیتا ہے: جتنا کہے اتنا رکیں، ایک بار
        if e.response is None or e.response.status_code != 429:
            raise
        time.sleep(min(20.0, float(e.response.headers.get("retry-after") or 6)))
        data = _get(_WIKI, params=ask)
    pages = sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 9))
    wanted = set(query.lower().split())
    for page in pages:
        name = re.sub(r"\s*\(.*\)$", "", page["title"]).lower()
        if not page.get("pageimage") or not (wanted <= set(name.split()) or set(name.split()) <= wanted):
            continue
        try:
            f = wikimedia_file(page["pageimage"].replace("_", " "))
        except ValueError:
            continue
        if f["mediatype"] != "BITMAP":
            continue
        return [Candidate("Wikimedia Commons", f"p{page['pageid']}", "image", f["thumb"], f["thumb"], f["width"], f["height"],
                          f["author"], f["page_url"], f["license"], f["license_url"], title=f["title"], query=query,
                          extra={"requires_attribution": not re.match(r"^(cc0|public domain|pd)", f["license"], re.I)})]
    return []


# ---------------------------------------------------------------- NASA Image and Video Library

def search_nasa(query: str, size: tuple[int, int]) -> list[Candidate]:
    data = _get("https://images-api.nasa.gov/search", params={"q": query, "media_type": "video,image"})
    out = []
    for item in data.get("collection", {}).get("items", [])[:PER_SOURCE]:
        d = (item.get("data") or [{}])[0]
        thumb = next((l["href"] for l in item.get("links", []) if l.get("rel") == "preview"), "")
        if not thumb or d.get("media_type") not in ("video", "image"):
            continue
        out.append(Candidate(
            "NASA", d["nasa_id"], d["media_type"], thumb, item.get("href", ""), 0, 0,
            d.get("photographer") or d.get("center") or "NASA",
            f"https://images.nasa.gov/details/{d['nasa_id']}",
            "NASA Media Usage Guidelines (generally public domain)",
            "https://www.nasa.gov/nasa-brand-center/images-and-media/",
            title=d.get("title", ""), query=query,
        ))
    return out


def resolve_nasa(candidate: Candidate) -> str | None:
    """NASA میں url ایک فہرست (manifest) ہے؛ اس میں سے مناسب سائز کی فائل چنیں۔"""
    files = requests.get(candidate.url, timeout=30, headers={"User-Agent": USER_AGENT}).json()
    files = [f.replace("http://", "https://") for f in files]
    prefs = (["~medium.mp4", "~small.mp4", "~orig.mp4"] if candidate.kind == "video"
             else ["~large.jpg", "~orig.jpg", "~medium.jpg"])
    for suffix in prefs:
        for f in files:
            if f.endswith(suffix):
                return f
    return None


# ---------------------------------------------------------------- Unsplash (photos)

def search_unsplash(query: str, size: tuple[int, int]) -> list[Candidate]:
    key = config.key("UNSPLASH_ACCESS_KEY")
    if not key:
        return []
    orientation = "portrait" if size[1] > size[0] else "landscape"
    data = _get("https://api.unsplash.com/search/photos", headers={"Authorization": f"Client-ID {key}"},
                params={"query": query, "per_page": PER_SOURCE, "orientation": orientation})
    out = []
    for p in data.get("results", []):
        user = p.get("user", {})
        out.append(Candidate(
            "Unsplash", p["id"], "image", p["urls"]["small"], p["urls"]["full"], p["width"], p["height"],
            user.get("name", "Unknown"), p.get("links", {}).get("html", ""),
            "Unsplash License", "https://unsplash.com/license", title=p.get("alt_description") or "",
            query=query, extra={"download_location": p.get("links", {}).get("download_location", "")},
        ))
    return out


def unsplash_track_download(candidate: Candidate) -> None:
    """Unsplash API کی شرط: تصویر استعمال کرتے وقت download_location کو بتانا ضروری ہے۔"""
    loc = candidate.extra.get("download_location")
    key = config.key("UNSPLASH_ACCESS_KEY")
    if loc and key:
        requests.get(loc, headers={"Authorization": f"Client-ID {key}"}, timeout=30)


# ---------------------------------------------------------------- سب ذرائع

# (نام، function، صرف تب جب یہ key ہو)
SOURCES: list[tuple[str, Callable[[str, tuple[int, int]], list[Candidate]], str | None]] = [
    ("Pixabay", search_pixabay, "PIXABAY_API_KEY"),
    ("Pexels", search_pexels, "PEXELS_API_KEY"),
    ("Pixabay photos", search_pixabay_photos, "PIXABAY_API_KEY"),
    ("Wikimedia Commons", search_wikimedia, None),
    ("NASA", search_nasa, None),
    ("Unsplash", search_unsplash, "UNSPLASH_ACCESS_KEY"),
]


# جو ذریعہ connection error دے، اسے کچھ دیر کے لیے چھوڑ دیں (ہر سین پر وقت ضائع نہ ہو)
_COOLDOWN = 600
_failed_at: dict[str, float] = {}


def _search_one(name: str, fn, query: str, keywords: list[str], size: tuple[int, int]) -> list[Candidate]:
    results = fn(query, size)
    # کچھ نہ ملے تو صرف پہلا keyword آزمائیں
    if not results and len(keywords) > 1:
        results = fn(keywords[0], size)
    return results


class NoInternet(Exception):
    """انٹرنیٹ دیر تک واپس نہیں آیا: خالی تصویروں والی ویڈیو بنانے کے بجائے کام رک جائے۔"""


NET_WAIT = 30 * 60  # انٹرنیٹ جائے تو زیادہ سے زیادہ اتنے سیکنڈ انتظار
_say: list[Callable[[str], None]] = [print]  # download کے وقت بھی user کو اسی جگہ بتایا جائے


def online() -> bool:
    for host in ("www.google.com", "one.one.one.one"):
        try:
            socket.create_connection((host, 443), 5).close()
            return True
        except OSError:
            continue
    return False


def wait_online(log: Callable[[str], None] | None = None) -> None:
    """انٹرنیٹ بند ہو تو واپس آنے تک رکیں، پھر سب ذرائع دوبارہ آزمائیں۔"""
    if online():
        return
    log = log or _say[0]
    log("🌐 انٹرنیٹ بند ہے؛ واپس آنے کا انتظار ہو رہا ہے (ویڈیو یہیں سے آگے چلے گی)...")
    until = time.monotonic() + NET_WAIT
    while time.monotonic() < until:
        time.sleep(10)
        if online():
            _failed_at.clear()
            log("🌐 انٹرنیٹ واپس آ گیا")
            return
    raise NoInternet("انٹرنیٹ 30 منٹ تک واپس نہیں آیا، اس لیے ویڈیو روک دی گئی۔ جو بن چکا ہے وہ محفوظ ہے؛ انٹرنیٹ آنے پر دوبارہ چلائیں۔")


def search_all(keywords: list[str], size: tuple[int, int], log: Callable[[str], None] = print) -> list[Candidate]:
    """سب ذرائع میں keywords ایک ساتھ تلاش کریں۔ ایک ذریعہ fail ہو تو باقی چلتے رہیں؛ انٹرنیٹ ہی بند ہو تو انتظار۔"""
    _say[0] = log
    file = config.CACHE_DIR / "searches" / (hashlib.sha1(json.dumps([keywords, size]).encode()).hexdigest()[:16] + ".json")
    try:  # the same search gives the same results for a day (the sources ask for this, and a question stays the same question)
        kept = json.loads(file.read_text(encoding="utf-8"))
        if time.time() < kept["until"]:
            return [Candidate(**c) for c in kept["found"]]
    except (OSError, ValueError, KeyError, TypeError):
        pass
    found, broken = [], False
    for _ in range(3):
        found, broken = _search_round(keywords, size, log)
        if found or not broken or online():
            break
        wait_online(log)
    if found:
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps({"until": time.time() + (3 if broken else 24) * 3600, "found": [c.to_dict() for c in found]}, ensure_ascii=False), encoding="utf-8")
    return found


def _search_round(keywords: list[str], size: tuple[int, int], log: Callable[[str], None]) -> tuple[list[Candidate], bool]:
    query = " ".join(keywords[:2]) or "abstract background"
    now = time.time()
    ready = [(name, fn) for name, fn, key_name in SOURCES if not key_name or config.key(key_name)]
    active = [x for x in ready if now - _failed_at.get(x[0], 0) > _COOLDOWN] or ready  # سب بند ہوں تو سب دوبارہ

    with ThreadPoolExecutor(max_workers=len(active) or 1) as pool:
        futures = {name: pool.submit(_search_one, name, fn, query, keywords, size) for name, fn in active}

    found: list[Candidate] = []
    seen: set[str] = set()
    broken = False
    for name, _ in active:  # ذرائع کی ترتیب برقرار رہے
        try:
            results = futures[name].result()
        except requests.ConnectionError:
            broken = True
            _failed_at[name] = time.time()
            log(f"   ⚠️ {name} تک نہیں پہنچ سکے؛ اگلے {_COOLDOWN // 60} منٹ اسے چھوڑ رہے ہیں")
            continue
        except Exception as e:  # noqa: BLE001 - ایک ذریعے کی خرابی پورا کام نہ روکے
            broken = True
            log(f"   ⚠️ {name}: {type(e).__name__}")
            continue
        for c in results:
            if c.key not in seen:
                seen.add(c.key)
                found.append(c)
    return found, broken
