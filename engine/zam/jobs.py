"""gallery کے آخر میں AI کے گرد آنے والے درجنوں پیشے: ہر ایک اصلی تصویر والا card، بالکل نام والے cards جیسا۔

تصویریں ایک ہی بار (Pixabay، آزاد لائسنس) آتی ہیں اور cache میں رہتی ہیں؛ سب cards ایک بڑی تصویر (atlas) میں
جڑ کر جاتے ہیں، تاکہ 3D منظر ہلکا رہے۔ web/src/remotion/motion/crowd.tsx اسی ترتیب (8 x 5) سے پڑھتا ہے۔
"""
from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable

import requests

from . import config, matching, sources
from .models import Asset
from .sources import Candidate

COLS, ROWS = 8, 5
TILE = (250, 315)          # gallery کے print جیسی شکل (2.5 x 3.15)
PAPER, INK = (205, 193, 168), (42, 26, 16)
VERSION = 2

JOBS: list[tuple[str, str]] = [
    ("Nurse", "nurse hospital"), ("Pilot", "airplane pilot cockpit"), ("Chef", "chef cooking kitchen"), ("Painter", "artist painting canvas"),
    ("Judge", "judge gavel court"), ("Farmer", "farmer field tractor"), ("Chemist", "chemist laboratory"), ("Driver", "truck driver"),
    ("Musician", "musician playing violin"), ("Builder", "construction worker"), ("Photographer", "photographer camera"), ("Dentist", "dentist patient"),
    ("Architect", "architect drawing plan"), ("Tailor", "sewing machine tailor"), ("Reporter", "journalist microphone"), ("Scientist", "scientist microscope"),
    ("Pharmacist", "pharmacy medicine"), ("Banker", "bank money counting"), ("Film maker", "film camera director"), ("Librarian", "library books shelves"),
    ("Firefighter", "firefighter"), ("Vet", "veterinarian dog"), ("Engineer", "engineer machine factory"), ("Accountant", "accountant calculator"),
    ("Electrician", "electrician wires"), ("Surgeon", "surgeon operating room"), ("Professor", "professor lecture"), ("Mason", "bricklayer wall"),
    ("Barista", "barista coffee"), ("Barber", "barber haircut"), ("Postman", "mail carrier letters"), ("Fisherman", "fisherman boat"),
    ("Astronomer", "telescope night"), ("Writer", "writer typewriter"), ("Shopkeeper", "shop market seller"), ("Potter", "pottery hands clay"),
    ("Welder", "welder sparks"), ("Baker", "baker bread"), ("Gardener", "gardener plants"), ("Plumber", "plumber pipes"),
]


def _folder() -> Path:
    return config.CACHE_DIR / "jobs"


def _search(query: str) -> list[Candidate]:
    data = sources._get("https://pixabay.com/api/", params={
        "key": config.key("PIXABAY_API_KEY"), "q": query, "image_type": "photo", "per_page": 8, "safesearch": "true"})
    return [Candidate("Pixabay", f"p{h['id']}", "image", h["webformatURL"].replace("_640.", "_340."), h["webformatURL"].replace("_640.", "_340."),
                      h["webformatWidth"], h["webformatHeight"], h.get("user", "Unknown"), h.get("pageURL", ""),
                      "Pixabay Content License", "https://pixabay.com/service/license-summary/", title=h.get("tags", ""), query=query)
            for h in data.get("hits", []) if not sources.is_drawn(h.get("tags", ""), query)]


def _font(size: int):
    from PIL import ImageFont
    for name in ("palab.ttf", "georgiab.ttf", "timesbd.ttf", "arialbd.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def card(photo, name: str):
    """ایک card: کاغذ، تصویر، نیچے نام (gallery کے بڑے cards جیسا)۔"""
    from PIL import Image, ImageDraw, ImageEnhance, ImageOps
    w, h = TILE
    out = Image.new("RGB", TILE, PAPER)
    side = round(w * 0.904)
    pic = ImageEnhance.Color(ImageOps.fit(photo.convert("RGB"), (side, side), centering=(0.5, 0.3))).enhance(0.92)
    out.paste(pic, ((w - side) // 2, (w - side) // 2))
    size = 40
    while size > 20 and _font(size).getlength(name) > w * 0.88:
        size -= 2
    ImageDraw.Draw(out).text((w / 2, h - (h - side - (w - side) // 2) / 2 - 2), name, fill=INK, font=_font(size), anchor="mm")
    return out


def _one(job: tuple[str, str]) -> tuple[str, Candidate, Path] | None:
    name, query = job
    try:
        found = _search(query)
        best = next(iter(matching.rank(found, f"a photo of a {name.lower()} at work", lambda _: None) or found), None)
        path = matching.fetch_thumb(best) if best else None
        return (name, best, path) if path else None
    except (requests.RequestException, OSError, ValueError, KeyError):
        return None


def atlas(log: Callable[[str], None] = print) -> tuple[Path, list[dict]] | None:
    """سب cards کی ایک تصویر، اور ہر تصویر کا مصنف۔ انٹرنیٹ یا key نہ ہو تو None (تب نشان والے cards بنتے ہیں)۔"""
    from PIL import Image
    out, info = _folder() / f"atlas_{VERSION}.jpg", _folder() / f"atlas_{VERSION}.json"
    if out.exists() and info.exists():
        return out, json.loads(info.read_text(encoding="utf-8"))
    if not config.key("PIXABAY_API_KEY"):
        return None
    log("   🗂️ پیشوں کی تصویریں پہلی بار آ رہی ہیں (صرف ایک بار)")
    with ThreadPoolExecutor(max_workers=3) as pool:
        got = [x for x in pool.map(_one, JOBS) if x]
    cards = []
    for name, c, path in got:
        try:
            with Image.open(path) as im:
                cards.append((card(im, name), {"job": name, "author": c.author, "url": c.page_url, "title": c.title}))
        except OSError:
            continue
    if len(cards) < 24:  # آدھے سے کم ملیں تو اگلی ویڈیو پر دوبارہ کوشش
        return None
    sheet = Image.new("RGB", (TILE[0] * COLS, TILE[1] * ROWS), PAPER)
    for i in range(COLS * ROWS):
        sheet.paste(cards[i % len(cards)][0], ((i % COLS) * TILE[0], (i // COLS) * TILE[1]))
    _folder().mkdir(parents=True, exist_ok=True)
    sheet.save(out, quality=90)
    people = [x for _, x in cards]
    info.write_text(json.dumps(people, ensure_ascii=False, indent=1), encoding="utf-8")
    return out, people


def ledger(scene_id: int, people: list[dict]) -> list[Asset]:
    """ہر تصویر License Ledger میں الگ؛ description میں سب ایک لائن (extra["set"])۔"""
    return [Asset(scene_id, "image", "Pixabay", p["title"] or p["job"], p["author"], p["url"], "Pixabay Content License",
                  "https://pixabay.com/service/license-summary/", extra={"set": "profession cards", "edited": "cropped"}) for p in people]
