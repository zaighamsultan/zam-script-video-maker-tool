"""Reads the visual script (TITLE, [SCENE 1], Narration:, Visual:, B-roll: ...) that director.to_text writes and a person may edit."""
from __future__ import annotations

import re

from . import proof, sfx
from . import story as story_map
from .models import Scene, Script

# ---------------------------------------------------------------- copy-paste فارمیٹ
#
# user کسی بھی AI ٹول (ChatGPT، Gemini...) سے اسی شکل میں اسکرپٹ بنوا کر paste کرے:
#
#   TITLE: Why do cats purr?
#   [SCENE 1 | HOOK]
#   Narration: Your cat purrs... but not only when it is happy.
#   On screen: Why cats purr
#   B-roll: cat purring closeup, cat sleeping on sofa
#   [SCENE 2]
#   ...
#   [YOUR TAKE]
#   Narration: ...
#
# AI کے بغیر سیدھا سینز میں بدل جاتا ہے۔ اردو لیبل بھی چلتے ہیں (عنوان، سین، آواز، اسکرین، بی رول)۔

_SCENE_HEAD = re.compile(r"^\s*\[\s*(scene|سین|your\s*take|my\s*take|میری رائے)\b([^\]]*)\]\s*$", re.I)
_FIELD = re.compile(r"^\s*(title|عنوان|narration|voice|آواز|on[\s-]*screen|text|اسکرین|b[\s-]*roll|بی\s*رول|keywords)"
                    r"\s*[:：]\s*(.*)$", re.I)
# cards: "Date: 25 June 2003 | Tennessee"  (| کے بعد چھوٹی لائن)
_CARD = re.compile(r"^\s*(date|تاریخ|place|جگہ|stat|number|عدد|headline|سرخی|quote|قول|name|نام)\s*[:：]\s*(.*)$", re.I)
_CARD_KIND = {"date": "date", "تاریخ": "date", "place": "place", "جگہ": "place", "stat": "stat", "number": "stat",
              "عدد": "stat", "headline": "headline", "سرخی": "headline", "quote": "quote", "قول": "quote",
              "name": "name", "نام": "name"}


# 3D منظر: "Visual: network | AI | Doctor, Teacher@teachers, Everyone@everyone | word"
# gallery/footage میں: "Doctor@doctors#doctor with patient"  (# کے بعد تصویر کی انگریزی تلاش)
# label@لفظ = آواز میں یہ لفظ آئے تو یہ چیز آئے؛ آخری حصہ (اختیاری) = کس لفظ پر بی رول سے 3D منظر پر cut
_VISUAL = re.compile(r"^\s*(visual|scene\s*3d|منظر)\s*[:：]\s*(.*)$", re.I)
MOTION_KINDS = ("history", "compare", "network", "generations", "compress", "crowd", "paths", "door", "gallery", "footage", "tv", "monument", "window", "collapse", "sun", "evolution", "travel", "own")
# قدرتی آواز: "Sound: dog@bark"  (نام sfx.NAMES میں سے)
_SOUND = re.compile(r"^\s*(sound|nature|قدرتی آواز)\s*[:：]\s*(.*)$", re.I)


# زنجیر: "Leads to: light | the sun becomes the lamp over the desk | Who does this work?"
_LEADS = re.compile(r"^\s*(leads\s*to|bridge|آگے|جوڑ)\s*[:：]\s*(.*)$", re.I)


# "STORY: ایک جملے میں کہانی | ساتھ چلنے والی چیز"، اور ہر سین کا قدم: "Plan: turn | camera in"
_STORY = re.compile(r"^\s*story\s*[:：]\s*(.*)$", re.I)
_STAGE = re.compile(r"^\s*stage\s*:\s*(.*)$", re.I)
_PROOF = re.compile(r"^\s*proof\s*:\s*(.*)$", re.I)
_PLAN = re.compile(r"^\s*plan\s*[:：]\s*([a-z]*)\s*\|\s*(?:camera\s*)?([a-z]*)\s*$", re.I)


def parse_leads(value: str) -> dict:
    parts = [p.strip()[:160] for p in value.split("|")] + ["", ""]
    known = parts[0].lower() in ("light", "crack", "door", "burn", "follow", "rise", "back", "match", "pass")
    return {"opens": parts[0].lower() if known else "", "link": parts[1] if known else parts[0], "question": parts[2] if known else parts[1]}


def parse_visual(value: str) -> dict | None:
    parts = [p.strip() for p in value.split("|")] + [""] * 4
    kind = parts[0].lower()
    kind = "footage" if kind == "tv" else kind  # پرانا نام
    if kind not in MOTION_KINDS:
        return None
    items = []
    for raw in re.split(r"[,،]", parts[2]):
        raw, _, image = raw.partition("#")
        label, _, word = raw.partition("@")
        if label.strip():
            items.append({"label": label.strip()[:60], "word": (word.strip() or label.strip())[:60],
                          **({"image": image.strip()[:60]} if image.strip() else {})})
    return {"kind": kind, "text": parts[1][:600 if kind == "own" else 80], "items": items[:8], "start": parts[3][:60]}


def parse_sounds(value: str) -> list[dict]:
    out = []
    for raw in re.split(r"[,،]", value):
        name, _, word = raw.partition("@")
        if name.strip().lower() in sfx.NAMES:
            out.append({"name": name.strip().lower(), "word": word.strip()[:60]})
    return out[:4]


def parse_formatted(text: str, language: str) -> Script | None:
    """copy-paste فارمیٹ والا اسکرپٹ پہچان کر Script بنائیں؛ فارمیٹ نہ ہو تو None۔"""
    title, scenes, cur, story = "", [], None, None
    for line in text.splitlines():
        if cur is None and (found := _STORY.match(line)):
            a, b, c, hero = ([p.strip()[:400] for p in found.group(1).split("|")] + ["", "", ""])[:4]
            story = {"line": a, "thread": b, **({"life": c} if c else {}), **({"hero": hero} if hero else {})}
            continue
        if cur is not None and (found := _STAGE.match(line)):
            cur["bridge"] |= story_map.parse(found.group(1))
            continue
        if cur is not None and (found := _PLAN.match(line)):
            step, camera = (x.lower() for x in found.groups())
            cur["bridge"] |= {**({"step": step[:20]} if step else {}), **({"camera": camera} if camera in ("in", "out", "left", "right") else {})}
            continue
        head = _SCENE_HEAD.match(line)
        if head:
            kind = head.group(1).lower()
            rest = head.group(2).lower()
            section = ("your_take" if ("take" in kind or "رائے" in kind or "take" in rest or "رائے" in rest)
                       else "hook" if "hook" in rest else "ending" if "end" in rest else "body")
            cur = {"section": section, "narration": [], "on_screen_text": "", "broll_keywords": [], "cards": [], "motion": None,
                   "sounds": [], "visuals": [], "beats": [], "bridge": {}, "proof": {}}
            scenes.append(cur)
            continue
        visual = _VISUAL.match(line)
        if visual and cur is not None:
            found = parse_visual(visual.group(2))
            if found and cur["motion"]:  # ایک سین میں کئی مناظر: ہر ایک اپنے start لفظ سے
                cur["visuals"] = (cur["visuals"] + [found])[:3]
            else:
                cur["motion"] = found
            continue
        leads = _LEADS.match(line)
        if leads and cur is not None:
            cur["bridge"] |= parse_leads(leads.group(2))
            continue
        shown = _PROOF.match(line)
        if shown and cur is not None:
            cur["proof"] = proof.parse(shown.group(1))
            continue
        sound = _SOUND.match(line)
        if sound and cur is not None:
            cur["sounds"] += parse_sounds(sound.group(2))
            continue
        card = _CARD.match(line)
        if card and cur is not None:
            text, _, sub = card.group(2).partition("|")
            if text.strip() and len(cur["cards"]) < 4:
                cur["cards"].append({"kind": _CARD_KIND[card.group(1).lower()], "text": text.strip()[:160],
                                     "sub": sub.strip()[:120]})
            continue
        field = _FIELD.match(line)
        if field:
            name, value = field.group(1).lower(), field.group(2).strip()
            if name in ("title", "عنوان"):
                title = value
            elif cur is None:
                continue
            elif name in ("narration", "voice", "آواز"):
                cur["narration"].append(value)
            elif name.startswith("on") or name in ("text", "اسکرین"):
                cur["on_screen_text"] = value
            else:
                shots = [(k.strip(), w.strip()) for k, _, w in (x.partition("@") for x in re.split(r"[,،]", value)) if k.strip()][:5]
                cur["broll_keywords"] = list(dict.fromkeys(k for k, _ in shots))[:4]
                if shots and all(w for _, w in shots):  # "city night@raat": shot اسی لفظ پر بدلے
                    cur["beats"] = [{"word": w.partition("#")[0].strip()[:60], "show": k[:80], **({"label": w.partition("#")[2].strip()[:40]} if "#" in w else {})}
                                    for k, w in shots]
        elif cur is not None and line.strip() and cur["narration"]:
            cur["narration"].append(line.strip())  # narration کی اگلی لائنیں
    scenes = [s for s in scenes if " ".join(s["narration"]).strip()]
    if len(scenes) < 2:
        return None

    out = []
    for i, s in enumerate(scenes, start=1):
        narration = " ".join(s["narration"]).strip()
        section = s["section"]
        if section != "your_take":
            section = "hook" if i == 1 else "ending" if i == len(scenes) else section
        out.append(Scene(i, section, narration, s["on_screen_text"], s["broll_keywords"],
                         s["cards"], s["motion"], s["sounds"], s["visuals"], s["beats"], s["bridge"], s["proof"]))
    title = title or out[0].on_screen_text or out[0].narration[:60]
    return Script(title=title, language=language, hook=out[0].narration,
                  description=" ".join(s.narration for s in out[:2])[:300], tags=[], scenes=out,
                  options={"story": story} if story and story["line"] else {})
