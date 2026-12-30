"""ایک کلک: اسکرپٹ (یا topic / YouTube لنک) سے سیدھا تیار ویڈیو۔

user کا کام کم سے کم: اسکرپٹ paste کرے، زبان اور format چنے، "Create video" دبائے۔
باقی سب خود: سین، ویڈیو والا بی رول، آواز، captions کا انداز، color grade،
VFX template اور sound effects، render، اور publish kit۔ بعد میں چاہے تو Customize میں بدل سکتا ہے۔
"""
from __future__ import annotations

import random
import re

from . import editing, llm, motion_media, nature, own
from .models import YOUR_TAKE_MARKER, Scene, Script

# ---------------------------------------------------------------- VFX templates (web کے vfx-templates.ts جیسے)

VFX_TEMPLATES = ["cinematic", "energetic", "retro", "glitch", "calm"]


def _layer(**kw) -> dict:
    base = {"id": f"tpl{random.randrange(16**8):08x}", "type": "vfx", "text": "", "start": 0.0, "duration": 1.0,
            "x": 0.5, "y": 0.5, "size": 1.0, "color": "#FFFFFF", "background": None, "animation": "none",
            "group": "tpl", "offset": 0.0}
    return {**base, **kw}


def vfx_template_layers(name: str, timeline: dict) -> list[dict]:
    """template کی layers: ہر سین سے جڑی (سین ہلیں تو ساتھ ہلیں)، group="tpl"۔"""
    fps = timeline["fps"]
    out: list[dict] = []

    def vfx(effect, sid, dur, k):
        out.append(_layer(effect=effect, anchorScene=sid, duration=dur, intensity=k))

    def sfx(sound, sid, dur, vol):
        out.append(_layer(type="sfx", src=f"sfx:{sound}", mediaKind="audio", anchorScene=sid, duration=dur, volume=vol))

    for i, s in enumerate(timeline["scenes"]):
        sec = s["durationInFrames"] / fps
        cut = i > 0
        if name == "cinematic" and cut:
            vfx("light_leak", s["id"], min(1.2, sec), 0.55)
            sfx("whoosh", s["id"], 0.9, 0.45)
        elif name == "energetic":
            if cut:
                vfx("zoom_punch", s["id"], 0.45, 0.8)
                vfx("flash", s["id"], 0.25, 0.5)
                sfx("swoosh_fast", s["id"], 0.45, 0.8)
            else:
                sfx("riser", s["id"], min(2.2, sec), 0.4)
        elif name == "retro":
            if i % 2 == 1:
                vfx("light_leak", s["id"], min(1.0, sec), 0.5)
            if cut:
                sfx("shutter", s["id"], 0.15, 0.7)
        elif name == "glitch" and cut:
            vfx("glitch", s["id"], 0.4, 0.8)
            sfx("glitch", s["id"], 0.5, 0.6)
        elif name == "calm":
            vfx("blur_in", s["id"], 0.6, 0.6)

    # nothing lies around the whole picture: no black bars, no dark edges, no film frame
    for o in out:
        o["label"] = name
    return out


# ---------------------------------------------------------------- explainer cards (date، stat، headline...)
#
# fixed template نہیں: ہر ویڈیو کا اپنا "look" (accent رنگ، highlight، کس طرف، کیسے آئے، کون سی آوازیں)،
# لیکن ایک ویڈیو کے اندر ایک جیسا، تاکہ پیشہ ورانہ لگے۔

ACCENTS = ["#E11D48", "#F59E0B", "#2563EB", "#10B981", "#A855F7", "#EF4444", "#0EA5E9"]
HIGHLIGHTS = ["#FDE047", "#FCA5A5", "#86EFAC", "#FDBA74", "#93C5FD"]
CARD_SFX = {  # ہر قسم کے لیے ممکنہ آوازیں (سب قدرتی)؛ look ہر قسم کی ایک چن لیتا ہے
    "date": ["page", "drop", "wood"],
    "place": ["gust", "drop", "bubbles"],
    "stat": ["santoor", "bell", "drop"],
    "headline": ["page", "wood"],
    "quote": ["page", "santoor", "gust"],
    "name": ["drop", "bubbles", "wood"],
}


def pick_card_look(seed: int | None = None) -> dict:
    rng = random.Random(seed)
    return {
        "accent": rng.choice(ACCENTS),
        "highlight": rng.choice(HIGHLIGHTS),
        "side": rng.choice(["left", "right"]),
        "animation": rng.choice(["slide", "pop", "fade"]),
        "sfx": {k: rng.choice(v) for k, v in CARD_SFX.items()},
        "impact": rng.random() < 0.6,  # نئے حصے (your take / ending) پر bass impact
    }


# ہر قسم کی جگہ (0..1)؛ "left" side کے لیے، right میں x الٹ جاتا ہے
_CARD_POS = {"date": (0.30, 0.16), "place": (0.30, 0.16), "name": (0.30, 0.70), "stat": (0.5, 0.42),
             "headline": (0.5, 0.36), "quote": (0.5, 0.38)}


def card_layers(script: Script, timeline: dict, look: dict) -> list[dict]:
    """اسکرپٹ کے cards کو سین سے جڑی layers (اور ان کی SFX) میں بدلیں۔"""
    fps = timeline["fps"]
    lengths = {s["id"]: s["durationInFrames"] / fps for s in timeline["scenes"]}
    vertical = timeline.get("height", 0) > timeline.get("width", 0)
    labels = timeline.get("labels") or {}

    def show(text) -> str:
        return labels.get(str(text), str(text))
    out: list[dict] = []
    for scene in script.scenes:
        sec = lengths.get(scene.id)
        if not sec:
            continue
        cards = scene.cards[:2]
        for i, card in enumerate(cards):
            offset = 0.4 if i == 0 else max(0.4, sec * 0.5)
            dur = round(max(1.5, min(3.6, sec - offset - 0.3, (sec * 0.5 - 0.2) if len(cards) > 1 and i == 0 else 99)), 2)
            if offset + 1.0 > sec:
                continue
            kind = card.get("kind", "date")
            x, y = _CARD_POS.get(kind, (0.5, 0.4))
            if vertical and kind in ("date", "place"):
                y = 0.27  # Short میں اوپر on-screen title ہوتا ہے؛ اس کے نیچے رکھیں
            if look["side"] == "right" and x != 0.5:
                x = 1 - x
            out.append(_layer(type="card", cardKind=kind, text=show(card.get("text", ""))[:160],
                              sub=show(card.get("sub", ""))[:120], anchorScene=scene.id, offset=round(offset, 2),
                              duration=dur, x=x, y=y, color=look["accent"], background=look["highlight"],
                              side=look["side"], animation=look["animation"], group="cards", label="explainer"))
            out.append(_layer(type="sfx", src=f"sfx:{look['sfx'].get(kind, 'whoosh')}", mediaKind="audio",
                              anchorScene=scene.id, offset=round(offset, 2), duration=1.0, volume=0.6,
                              group="cards", label="explainer"))
        if look.get("impact") and scene.section in ("your_take", "ending") and scene.id != script.scenes[0].id:
            out.append(_layer(type="sfx", src="sfx:drum", mediaKind="audio", anchorScene=scene.id, offset=0.0,
                              duration=1.8, volume=0.5, group="cards", label="explainer"))
    return out


# ---------------------------------------------------------------- 3D concept scenes

_PUNCT = " .,!?۔؟،؛:؛\"'()[]…-"
MOTION_SFX = {  # منظر کی ہر چیز کے آنے کی آواز؛ آخری چیز کی الگ (بڑا لمحہ)
    "history": ("whoosh", "boom"), "compare": ("gust", "drum"), "network": ("drop", "santoor_rise"),
    "generations": ("wood", "drum"), "compress": ("gust", "drum"), "crowd": ("drum", "santoor"),
    "paths": ("drop", "santoor"), "door": ("wood", "bell"),
    "gallery": ("page", "santoor_rise"), "footage": ("page", "page"), "tv": ("page", "page"),
    "monument": ("wood", "drum"), "window": ("page", "santoor"), "collapse": ("gust", "drum"),
    "sun": ("whoosh", "boom"), "evolution": ("gust", "santoor_rise"), "travel": ("gust", "gust"), "own": ("gust", "drum"),
}
NAME_SECONDS = 2.4  # the last name of a scene has to be read before the next scene comes
OWN_SECONDS, OWN_AFTER = 3.2, 1.6  # an event needs time to happen; the last one also time to be seen when the voice is silent
SUN_SECONDS = 3.5  # سورج والا منظر: لفظ نکلے، تختے پر گرے، ٹوٹے اور دھول اٹھے؛ اس سے کم میں آنکھ نہیں پکڑتی


def word_time(words: list[dict], wanted: str, after: float = -1.0) -> float | None:
    """آواز میں یہ لفظ کب شروع ہوتا ہے (سین کے اندر کا وقت)، after کے بعد پہلی بار۔"""
    key = wanted.strip(_PUNCT).split(" ")[0].strip(_PUNCT).lower()
    if not key:
        return None
    # Roman captions میں text "naukriyan" ہے اور raw "نوکریاں": اسکرپٹ دونوں میں سے کوئی بھی لکھ سکتا ہے
    clean = [(t.strip(_PUNCT).lower(), w["start"]) for w in words if w["start"] > after
             for t in (w.get("raw") or w["text"], w["text"])]
    return next((s for c, s in clean if c == key), None) or next((s for c, s in clean if c.startswith(key)), None)


def motion_start(motion: dict, words: list[dict], sec: float) -> float:
    """3D منظر سین کے کس سیکنڈ سے شروع ہو (اس سے پہلے بی رول)۔"""
    start = word_time(words, motion.get("start", "")) or 0.0
    return max(0.0, start - 0.1) if start < sec - 1.5 else 0.0


def motion_starts(motions: list[dict], words: list[dict], sec: float) -> list[float | None]:
    """ایک سین کے سب 3D مناظر کب شروع ہوں؛ جس کا لفظ نہ ملے یا وقت بہت کم ہو وہ None۔"""
    out: list[float | None] = []
    prev = 0.0
    for i, m in enumerate(motions):
        if i == 0:
            prev = motion_start(m, words, sec)
            out.append(prev)
            continue
        first = (m.get("items") or [{}])[0]
        at = word_time(words, m.get("start", ""), prev) or word_time(words, first.get("word") or first.get("label", ""), prev)
        # the voice is a little faster than the plan: the picture comes a moment later, it is not left out
        begin = None if at is None else max(at - 0.1, prev + 1.2) if at - 0.1 >= prev + 0.75 else None
        ok = begin is not None and begin <= sec - 1.3
        out.append(round(begin, 3) if ok else None)
        prev = begin if ok else prev
    return out


# آخری چیز کے بعد منظر کتنے سیکنڈ رکے؛ پھر اصلی فوٹیج واپس آتی ہے (ایک ہی تصویر دیر تک کھڑی نہ رہے)
HOLD = {"gallery": 4.2, "footage": 4.0, "tv": 4.0, "compare": 3.4, "monument": 3.0, "evolution": 3.2, "network": 3.4, "travel": 4.4}
HOLD_ELSE = 2.6
MIN_REST = 1.7  # اس سے کم وقت بچے تو منظر سین کے آخر تک چلے: ایک لمحے کی clip جھٹکا لگتی ہے


def item_times(m: dict, words: list[dict], start: float, sec: float) -> list[float]:
    """منظر کی ہر چیز سین کے کس سیکنڈ پر آتی ہے: اپنے لفظ پر، ورنہ باقی وقت میں برابر فاصلے پر۔"""
    out, prev = [], start - 0.01
    wanted = m.get("items") or []
    for i, it in enumerate(wanted):
        at = word_time(words, it.get("word") or it["label"], prev)
        if at is None or at > sec:
            at = max(prev, start) + (sec - max(prev, start)) / (len(wanted) - i + 1)
        prev = at
        out.append(at)
    return out


def motion_plan(motions: list[dict], words: list[dict], sec: float) -> list[dict | None]:
    """ہر منظر سین میں کب سے کب تک ہے، اور اس کی چیزیں کب آتی ہیں: {start, end, at}؛ جس کی جگہ نہ ہو وہ None۔
    layers بناتے وقت اور clips چنتے وقت یہی ایک حساب چلتا ہے، تاکہ منظر ختم ہو تو پیچھے صحیح clip موجود ہو۔"""
    starts = motion_starts(motions, words, sec)
    # اصلی فوٹیج اپنے پہلے لفظ پر آئے (اس سے پہلے سین کی اپنی clip)، مگر پہلی تصویر ایک جھلک نہ رہ جائے
    for n, (m, s) in enumerate(zip(motions, starts)):
        if s is not None and m["kind"] in ("footage", "tv", "compare") and m.get("items"):
            at = item_times(m, words, s, sec)
            late = at[0] - 0.12 if at[0] - s > 1.3 else s
            if len(at) > 1:
                late = min(late, at[1] - 1.7)
            before = next((x for x in reversed(starts[:n]) if x is not None), None)
            starts[n] = round(max(late, 0.0 if before is None else before + 1.2), 2)
    out: list[dict | None] = []
    for n, (m, start) in enumerate(zip(motions, starts)):
        if start is None:
            out.append(None)
            continue
        end = next((s for s in starts[n + 1:] if s is not None), sec)
        at = item_times(m, words, start, end)
        if m["kind"] == "own":  # the event goes on until the next picture
            leave = end
        elif m["kind"] == "sun" and at:
            leave = start + max(sun_hit(at[0] - start, end - start) + 2.3, SUN_SECONDS + 0.8)
        else:
            leave = max((at[-1] if at else start) + HOLD.get(m["kind"], HOLD_ELSE), start + 3.4)
        out.append({"start": start, "end": round(leave, 2) if end - leave >= MIN_REST else end, "at": at})
    return out


def sun_hit(at: float, sec: float) -> float:
    """سورج والے منظر میں سب کچھ زمین سے کب ٹکراتا ہے (sun.tsx والا ہی حساب)۔"""
    out = min(at, 1.2)
    return max(out + 1.5, min(sec * 0.6, out + 2.4))


def _motion_sfx(kind: str, items: list[dict]) -> list[tuple[str, float, float, float]]:
    """(آواز، وقت، لمبائی، volume): ہر چیز کے آنے پر، آخری پر بڑی آواز۔"""
    if kind == "sun":
        a, b = items[0]["at"], items[-1]["at"]
        return [("whoosh", a, 1.4, 0.4), ("crackle", a, 2.6, 0.35), ("drum", a + (b - a) * 0.52, 2.0, 0.35),
                ("drum", a + (b - a) * 0.7, 2.0, 0.3), ("boom", b, 2.6, 0.65), ("gust", b + 0.15, 2.4, 0.3)]
    if kind == "own":  # the scene file names its own sounds (own.py)
        return []
    first, final = MOTION_SFX[kind]
    if kind in ("footage", "tv", "compare"):  # اصلی فوٹیج: ہر نئی تصویر پر بس ہلکی سی آواز
        return [(first, it["at"], 1.4, 0.22) for it in items]
    return [(final, it["at"], 2.6, 0.55) if i == len(items) - 1 else (first, it["at"], 1.4, 0.3)
            for i, it in enumerate(items)]


def motion_layers(script: Script, timeline: dict) -> list[dict]:
    """اسکرپٹ کے 3D مناظر کو layers میں بدلیں؛ ہر چیز اسی لفظ پر آتی ہے جو آواز بول رہی ہے۔"""
    fps = timeline["fps"]
    by_id = {s["id"]: s for s in timeline["scenes"]}
    labels = timeline.get("labels") or {}  # اردو label → Roman Urdu
    out: list[dict] = []
    for scene in script.scenes:
        tl, motions = by_id.get(scene.id), scene.motions()
        if not motions or not tl:
            continue
        whole = tl["durationInFrames"] / fps
        words = tl.get("words") or []
        plan = motion_plan(motions, words, whole)
        all_files = list(tl.get("motionMedia") or [])  # سب مناظر کی فائلیں ایک ہی ترتیب میں
        for m, when in zip(motions, plan):
            wanted = m.get("items") or []
            files, all_files = all_files[:len(wanted)], all_files[len(wanted):]
            if when:
                made = _one_motion(scene.id, m, files, labels, when, when["end"] >= whole)
                made[0] |= {"opens": scene.bridge["opens"]} if scene.bridge.get("opens") else {}
                if m["kind"] == "own":
                    made[0]["own"] = own.name(scene, m)
                if (sky := tl.get("sky")) and sky["src"] == f"sky_{motion_media.sky_for(m)}.mp4":
                    made[0]["sky"] = _file(sky)
                out += made
    return out


def _file(f: dict) -> dict:
    """تیار فائل → layer کی چیز (نام web والے)۔"""
    return {"src": f["src"], "mediaKind": f["kind"], **{k: f[k] for k in ("aspect", "focus", "credit") if f.get(k)},
            **({"more": [_file(x) for x in f["more"]]} if f.get("more") else {})}


def _one_motion(scene_id: int, m: dict, files: list, labels: dict, when: dict, closing: bool) -> list[dict]:
    """ایک منظر اپنے وقت پر (motion_plan سے)، اور اس کی آوازیں۔"""
    start, sec = when["start"], when["end"]
    items = []
    for i, (it, at) in enumerate(zip(m.get("items") or [], when["at"])):
        f = files[i] if i < len(files) else None
        items.append({"label": labels.get(it["label"], it["label"]), "at": round(max(0.0, at - start), 2), **(_file(f) if f else {})})
    # آخری منظر اگلے سین تک پورا (transition کے پیچھے بھی)
    duration = round(sec - start + (0.34 if closing else 0.04), 2)
    if m["kind"] == "sun" and items:
        items = [items[0], {"label": "", "at": round(sun_hit(items[0]["at"], duration), 2)}]
    base = {"anchorScene": scene_id, "group": "motion", "label": "3D"}
    out = [_layer(type="motion", motion=m["kind"], text=labels.get(m.get("text", ""), m.get("text", "")), items=items,
                  offset=round(start, 2), duration=duration, **base)]
    for name, at, secs, volume in _motion_sfx(m["kind"], items) if items else []:
        out.append(_layer(type="sfx", src=f"sfx:{name}", mediaKind="audio", offset=round(max(0.0, start + at - 0.12), 2),
                          duration=secs, volume=volume, **base))
    return out


def join_layers(script: Script, timeline: dict, laid: list[dict]) -> list[dict]:
    """A soft gust when the camera flies into a scene that brings no sound of its own at its start."""
    loud = {o["anchorScene"] for o in laid if o["type"] == "sfx" and o.get("anchorScene") and o.get("offset", 0) < 0.6}
    return [_layer(type="sfx", src="sfx:gust", mediaKind="audio", anchorScene=s.id, offset=0.0, duration=1.4, volume=0.2, group="motion", label="join")
            for s in script.scenes[1:] if s.id not in loud]


_RAIN = re.compile(r"\b(rain\w*|ba+rish\w*|monsoon|storms?|toofan|tufan)\b|بارش|طوفان|बारिश|तूफ़ान", re.I)


def nature_layers(script: Script, timeline: dict) -> list[dict]:
    """اسکرپٹ کی قدرتی آوازیں (کتا، بادل...) اپنے لفظ پر، اور پوری ویڈیو کے نیچے بہت ہلکی ہوا یا بارش۔"""
    fps = timeline["fps"]
    by_id = {s["id"]: s for s in timeline["scenes"]}
    out = []
    for scene in script.scenes:
        tl = by_id.get(scene.id)
        for s in scene.sounds if tl else []:
            if not nature.available(s["name"]):
                continue
            at = word_time(tl.get("words") or [], s.get("word", "")) or 0.2
            out.append(_layer(type="sfx", src=f"sfx:{s['name']}", mediaKind="audio", anchorScene=scene.id,
                              offset=round(max(0.0, at - 0.1), 2), duration=float(nature.REAL[s["name"]][3]), volume=0.4,
                              group="motion", label="nature"))
    said = " ".join([script.title, *(s.narration for s in script.scenes)])
    bed = next((b for b in (["amb_rain"] if _RAIN.search(said) else []) + ["amb_wind", "amb_breeze"] if nature.available(b)), None)
    if bed:
        out.append(_layer(type="sfx", src=f"sfx:{bed}", mediaKind="audio", start=0.0, volume=0.22,
                          duration=round(timeline["durationInFrames"] / fps, 2), group="motion", label="nature"))
    return out


# ---------------------------------------------------------------- Your Take

_SCRIPT_MARKS = re.compile(r"^\s*(\[[^\]]+\]|(Narration|Visual|B-roll|آواز|منظر|بی رول)\s*:)", re.M | re.I)


def sort_your_take(text: str, take: str) -> tuple[str, str]:
    """رائے کے خانے میں script کا ٹکڑا آ جائے تو اسے script میں لوٹائیں؛ ایک آدھ حرف ہو تو نظرانداز کریں۔"""
    take = take.strip()
    if _SCRIPT_MARKS.search(take):
        return (text if take in text else f"{text.rstrip()}\n\n{take}"), ""
    return text, take if len(take) >= 3 else ""


_CALL = re.compile(r"\b(subscribe|comments?|follow|like|share|batay\w*|bataiy\w*)\b|سبسکرائب|کمنٹ|بتائیں|شیئر", re.I)


def apply_your_take(script: Script, take: str, demo: bool, planned: bool = True) -> None:
    """user کی اپنی رائے Your Take سین میں۔ سین نہ ہو تو سب سے آخر میں: کہانی کا آخری جملہ اپنی جگہ رہتا ہے؛
    آخری سین صرف "subscribe کریں" ہو تو اس سے پہلے۔ planned=False: director ابھی چلے گا، shots وہی چنے۔"""
    take = (take or "").strip()
    scene = next((s for s in script.scenes if s.section == "your_take"), None)
    if take:
        if scene:
            scene.narration = take
        else:
            end = script.scenes[-1]
            call = len(script.scenes) > 1 and len(end.narration.split()) <= 16 and bool(_CALL.search(end.narration))
            if not call and end.section == "ending":
                end.section = "body"
            script.scenes.insert(len(script.scenes) - call, Scene(0, "your_take", take, "", ["person thinking", "looking out window"] if planned else []))
            for i, s in enumerate(script.scenes, start=1):
                s.id = i
    elif scene and YOUR_TAKE_MARKER in scene.narration and not demo:
        raise llm.LLMError("ویڈیو آپ کی اپنی رائے کے بغیر نہیں بنے گی (YouTube پالیسی)۔ "
                           "\"Your opinion\" والے خانے میں ایک لائن لکھیں۔")


# ---------------------------------------------------------------- پورا عمل

CLASSIC_ACCENTS = ["#E8B04A", "#E0713C", "#4FB39A", "#D9534F", "#6FA8DC"]  # سونا، گیروا، فیروزہ، یاقوت، نیلم


def add_layers(path, script: Script, tl: dict, tone: str, progress) -> None:
    """3D مناظر، VFX template، explainer cards اور sound effects خود لگائیں (edit.json میں)۔"""
    name = "calm"  # the camera flight brings its own movement; effects on every cut would be too much
    data = editing.load(path)
    look = script.options.get("card_look") or pick_card_look()  # the one the shooting script was written with
    cards = card_layers(script, tl, look)
    # cards سب سے اوپر (VFX کے بعد)، تاکہ light leak وغیرہ ان کے اوپر نہ آئے
    motion = motion_layers(script, tl)
    # سین کے شروع کی دھندلاہٹ بھی نہیں: 3D اڑان میں کیمرہ خود ایک منظر سے دوسرے میں جاتا ہے
    template = [o for o in vfx_template_layers(name, tl) if o.get("effect") != "blur_in"]
    data["overlays"] = motion + template + cards
    if not script.options.get("demo") and (motion or any(s.sounds for s in script.scenes)):
        data["overlays"] += nature_layers(script, tl)
        data["overlays"] += join_layers(script, tl, data["overlays"])
    editing.save(path, data)
    script.options["card_look"] = look
    script.save(path / "script.json")
    progress.log(f"✨ VFX template: {name} · {sum(1 for c in cards if c['type'] == 'card')} explainer cards · {sum(1 for m in motion if m['type'] == 'motion')} 3D scenes")
