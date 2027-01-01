"""tool کی آنکھیں: AI خود frames دیکھ کر بتائے کہ تصویر وہی دکھاتی ہے جو آواز کہہ رہی ہے یا نہیں۔

- improve(): render سے پہلے ہر shot کا ایک frame؛ جو نہ ملے، دھندلا ہو یا نقلی لگے اس کی جگہ نئی تلاش (ایک بار)
- review():  تیار ویڈیو کی ناپ (سیاہ، رکی ہوئی، لمبے shots، آواز کی سطح) اور AI کی رائے؛ quality.json میں

دونوں صرف مدد ہیں: AI نہ ملے یا غلطی آئے تو ویڈیو پھر بھی بنتی ہے۔
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Callable

from . import llm, media, rules, words_en
from .models import Script

CELL = 400       # ایک frame کی چوڑائی یا اونچائی (لمبی طرف)
PER_SHEET = 12

_CHECK = {
    "type": "object",
    "properties": {"shots": {"type": "array", "items": {
        "type": "object",
        "properties": {"n": {"type": "integer"}, "sees": {"type": "string"}, "ok": {"type": "boolean"}, "better": {"type": "string"}},
        "required": ["n", "sees", "ok", "better"], "additionalProperties": False}}},
    "required": ["shots"], "additionalProperties": False,
}

_LOOK = f"""You are the picture editor of a documentary channel. You see one frame of every shot, each with its number, before the
video is made. For every shot you are told the words heard while it is on screen and what it was supposed to show.

{rules.text("event", "real", "words")}

For every number answer:
- sees: what is really in the frame, in a few words.
- ok: false when a viewer would not connect it with the words, when the main thing is missing, cut off, too dark or unclear, when it
  looks computer-made (glowing circuits, holograms, cartoon, floating graphics), or when it carries a big watermark or foreign text.
  Also false for a random object that has nothing to do with the words, for a plain or green screen, for a picture marked DARK in
  which the thing is hard to see, and for a shot marked SAME as an earlier one. True when it fits: a good real picture of a
  related, concrete thing is ok.
- better: when ok is false, a new ENGLISH stock search of 2 to 4 simple words for a common, filmable thing that proves those words,
  clearly different from the search that failed. Otherwise ""."""


def frame(src: Path, at: float, out: Path) -> bool:
    """فائل کا ایک frame (تصویر ہو تو وہی، چھوٹی)۔"""
    seek = [] if src.suffix == ".jpg" else ["-ss", f"{max(0.0, at):.2f}"]
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", *seek, "-i", str(src), "-frames:v", "1", "-vf",
                        f"scale={CELL}:{CELL}:force_original_aspect_ratio=decrease", str(out)], capture_output=True)
    return r.returncode == 0 and out.exists()


def notes(frames: list[tuple[int, Path]]) -> dict[int, str]:
    """جو ناپا جا سکتا ہے وہ AI کو بتا دیں: بہت اندھیری تصویر، یا وہی تصویر دوبارہ۔"""
    import numpy as np
    from PIL import Image
    out, seen = {}, []
    for n, f in frames:
        with Image.open(f) as im:
            g = np.asarray(im.convert("L").resize((16, 16)), np.float32)
        said = " DARK" if g.mean() < 22 else ""
        flat = (g - g.mean()) / (g.std() + 1e-3)
        same = next((m for m, x in seen if float((flat * x).mean()) > 0.96), None)
        if same is not None:
            said += f" SAME as {same}"
        seen.append((n, flat))
        if said:
            out[n] = said.strip()
    return out


def sheets(frames: list[tuple[str, Path]], folder: Path, name: str, columns: int = 4, per_sheet: int = PER_SHEET, cell: tuple[int, int] = (CELL, CELL)) -> list[Path]:
    """نمبر والے frames ایک بڑی تصویر میں (کم تصویریں، کم tokens)۔"""
    from PIL import Image, ImageDraw, ImageFont
    try:
        font = ImageFont.truetype("arialbd.ttf", max(18, min(34, cell[0] // 12)))
    except OSError:
        font = ImageFont.load_default(max(18, min(34, cell[0] // 12)))
    out = []
    for p in range(0, len(frames), per_sheet):
        part = []
        for label, f in frames[p:p + per_sheet]:
            with Image.open(f) as im:
                small = im.convert("RGB")
            small.thumbnail(cell)
            part.append((label, small))
        w, h = max(i.width for _, i in part), max(i.height for _, i in part)
        sheet = Image.new("RGB", (columns * (w + 8), ((len(part) + columns - 1) // columns) * (h + 8)), (0, 0, 0))
        draw = ImageDraw.Draw(sheet)
        for k, (label, im) in enumerate(part):
            x, y = (k % columns) * (w + 8), (k // columns) * (h + 8)
            sheet.paste(im, (x, y))
            draw.rectangle((x, y, x + 14 + font.getlength(label), y + font.size + 8), fill=(0, 0, 0))
            draw.text((x + 7, y + 2), label, font=font, fill=(255, 230, 0))
        out.append(folder / f"{name}_{p // per_sheet + 1}.jpg")
        sheet.save(out[-1], quality=82)
    return out


def shots_of(script: Script, timeline: dict) -> list[dict]:
    """وہ سب shots جو واقعی نظر آتے ہیں: {scene, file, at, heard, want, item؟}۔"""
    from . import auto, pipeline
    by_id = {s["id"]: s for s in timeline["scenes"]}
    out = []
    for scene in script.scenes:
        tl = by_id.get(scene.id)
        if not tl:
            continue
        secs, words = tl["durationInFrames"] / timeline["fps"], tl.get("words") or []

        def heard(lo: float, hi: float) -> str:
            return " ".join(w["text"] for w in words if lo - 0.3 <= w["start"] < hi)
        plan = auto.motion_plan(scene.motions(), words, secs) if scene.motion else []
        gaps, cuts = pipeline.open_gaps(plan, secs), tl.get("cuts") or []
        if gaps:
            hi = min([gaps[0][1], *(c["at"] for c in cuts)])
            if hi > gaps[0][0]:
                out.append({"scene": scene.id, "file": tl["clip"], "at": (gaps[0][0] + hi) / 2, "heard": heard(gaps[0][0], hi), "want": tl.get("show", "")})
        for k, c in enumerate(cuts):
            hi = min([cuts[k + 1]["at"] if k + 1 < len(cuts) else secs, *(b for a, b in gaps if a - 0.1 <= c["at"] < b)])
            out.append({"scene": scene.id, "file": c["clip"], "at": (hi - c["at"]) / 2, "heard": heard(c["at"], hi), "want": c.get("show", "")})
        files, n = tl.get("motionMedia") or [], 0
        for m, motion in enumerate(scene.motions()):
            items = motion.get("items") or []
            for i, item in enumerate(items):
                f = files[n + i] if n + i < len(files) else None
                when = plan[m] if m < len(plan) else None
                last = motion["kind"] == "gallery" and i == len(items) - 1
                if f and when and not last and motion["kind"] not in ("monument",):
                    lo, hi = when["at"][i], when["at"][i + 1] if i + 1 < len(items) else when["end"]
                    out.append({"scene": scene.id, "file": f["src"], "at": 1.0, "heard": f"{heard(lo, hi)} (label: {item['label']})",
                                "want": item.get("image") or item["label"], "item": (m, i)})
            n += len(items)
    return out


def apply(script: Script, shots: list[dict], answers: list[dict], tried: set[str] | None = None, generic: bool = True) -> int:
    """AI نے جو shots رد کیے ان کی نئی تلاش اسکرپٹ میں رکھیں۔ واپس: کتنے بدلے۔"""
    from .director import named_in, picture_search, tokens_of
    tried = tried if tried is not None else set()
    changed = 0
    scenes = {s.id: s for s in script.scenes}
    for a in answers:
        if a["ok"] or not 1 <= a["n"] <= len(shots):
            continue
        shot, better = shots[a["n"] - 1], picture_search(a["better"])
        scene = scenes[shot["scene"]]
        if generic and shot["want"].lower() in tried and "item" not in shot:  # نئی تلاش بھی کمزور نکلی: وہ چیز جو stock میں ہمیشہ صاف ملتی ہے
            better = words_en.GENERIC[(scene.id * 3 + a["n"]) % len(words_en.GENERIC)]
        if len(better.split()) < 2 or better.lower() == shot["want"].lower() \
                or not named_in(better, tokens_of(scene)):  # کسی کا چہرہ صرف اس کے نام پر
            continue
        if "item" in shot:
            m, i = shot["item"]
            scene.motions()[m]["items"][i]["image"] = better
        else:
            beat = next((b for b in scene.beats if b["show"] == shot["want"]), None)
            if beat:
                beat["show"] = better
                beat.pop("label", None)  # نیا shot، پرانا نام اس پر سچ نہیں رہے گا
            elif shot["want"] not in scene.broll_keywords:
                continue
            scene.broll_keywords = list(dict.fromkeys(better if k == shot["want"] else k for k in scene.broll_keywords))
        tried.add(better.lower())
        changed += 1
    return changed


def improve(project: Path, script: Script, fmt: str, timeline: dict, log: Callable[[str], None] = print, tried: set[str] | None = None) -> int:
    """ہر shot کو دیکھیں اور کمزور والوں کی تلاش بدلیں۔ واپس: کتنے shots بدلے (تب تیاری دوبارہ چلائیں)۔"""
    from . import pipeline
    shots = shots_of(script, timeline)
    if not shots or not llm.provider():
        return 0
    log(f"👀 render سے پہلے {len(shots)} shots دیکھے جا رہے ہیں کہ تصویر الفاظ سے ملتی ہے...")
    work = project / "check"
    work.mkdir(exist_ok=True)
    frames = []
    for n, s in enumerate(shots, 1):
        f = work / f"shot_{n:02d}.jpg"
        if frame(pipeline.assets_dir(project, fmt) / s["file"], s["at"], f):
            frames.append((str(n), f))
    marks = notes([(int(n), f) for n, f in frames])
    lines = [f'{n}: heard "{s["heard"]}"; should show "{s["want"]}"' + (f" [{marks[n]}]" if n in marks else "") for n, s in enumerate(shots, 1)]
    try:
        answer = llm.look(_LOOK, f"Video: {script.title}\n\n" + "\n".join(lines), sheets(frames, work, "shots"), _CHECK)
    except (llm.LLMError, OSError) as e:
        log(f"   ⚠️ جانچ نہیں ہو سکی، clips ویسی ہی رہیں گی: {e}")
        return 0
    for a in answer["shots"]:
        if not a["ok"] and 1 <= a["n"] <= len(shots):
            log(f"   🔁 سین {shots[a['n'] - 1]['scene']}: \"{shots[a['n'] - 1]['want']}\" میں {a['sees']} تھا → \"{a['better']}\"")
    changed = apply(script, shots, answer["shots"], tried)
    log(f"   ✅ {len(shots) - changed} ٹھیک، {changed} بدلے جا رہے ہیں" if changed else "   ✅ سب shots الفاظ سے ملتے ہیں")
    return changed


# ---------------------------------------------------------------- تیار ویڈیو کی جانچ

_NOTES = {
    "type": "object",
    "properties": {"good": {"type": "array", "items": {"type": "string"}}, "weak": {"type": "array", "items": {
        "type": "object", "properties": {"second": {"type": "integer"}, "problem": {"type": "string"}, "fix": {"type": "string"}},
        "required": ["second", "problem", "fix"], "additionalProperties": False}}},
    "required": ["good", "weak"], "additionalProperties": False,
}

_REVIEW = f"""You are the strictest viewer of a documentary channel. You see one frame of every second of a finished video, numbered by its
second, and the words that are heard. Judge it by these rules:

{rules.text("event", "sense", "real", "words", "chain", "eyes", "look")}

Ask for every second:
{rules.checks()}

The crafted 3D scenes (people at desks, the stone road, doors, stone letters) are the chosen style of this channel: never ask to remove them; only say
when one does not fit the words heard. good: the 2 or 3 strongest moments, one short sentence each, in simple English. weak: at most 5 real problems, worst first, each with its second, what is
wrong in the picture, and what to show instead. Only what you can really see in the frames; [] when there is nothing important."""


def measure(video: Path) -> dict:
    """AI کے بغیر ناپ: سیاہ حصے، رکی ہوئی تصویر، سب سے لمبا shot، آواز کی سطح۔"""
    import numpy as np
    w, h, fps = 64, 64, 10
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-an", "-vf", f"fps={fps},scale={w}:{h},format=gray", "-f", "rawvideo", "-"],
                         capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8)
    f = f[:len(f) // (w * h) * w * h].reshape(-1, h, w).astype(np.float32)
    if len(f) < 3:
        return {"seconds": 0.0, "black": [], "still": [], "longest_shot": 0.0, "loudness": None}
    # captions نیچے بدلتے رہتے ہیں؛ تصویر کی حرکت اوپر والے حصے سے ناپیں
    move = np.abs(np.diff(f[:, :48], axis=0)).mean(axis=(1, 2))

    def runs(mask, least: float) -> list[list[float]]:
        out, at = [], None
        for i, on in enumerate([*mask, False]):
            if on and at is None:
                at = i
            elif not on and at is not None:
                if (i - at) / fps >= least:
                    out.append([round(at / fps, 1), round(i / fps, 1)])
                at = None
        return out
    cuts = [0, *(int(i) + 1 for i in np.where(move > 18)[0]), len(f)]
    return {"seconds": round(len(f) / fps, 1), "black": runs(f.mean(axis=(1, 2)) < 6, 0.5), "still": runs(move < 0.05, 1.5),
            "longest_shot": round(max(b - a for a, b in zip(cuts, cuts[1:])) / fps, 1), "loudness": media.loudness(video)}


def review(video: Path, project: Path, script: Script, fmt: str, timeline: dict, log: Callable[[str], None] = print) -> dict:
    """تیار ویڈیو کو ناپیں اور دیکھیں؛ نتیجہ quality.json میں، تاکہ user کو کمزور جگہیں معلوم ہوں۔"""
    log("🔎 تیار ویڈیو کی جانچ...")
    out = {"format": fmt, **measure(video), "good": [], "weak": []}
    for a, b in out["black"]:
        out["weak"].append({"second": int(a), "problem": f"Black picture from {a} to {b} s", "fix": "Show a real clip here"})
    for a, b in out["still"]:
        out["weak"].append({"second": int(a), "problem": f"Picture does not move from {a} to {b} s", "fix": "Change the shot"})
    if llm.provider() and out["seconds"]:
        work = project / "check"
        work.mkdir(exist_ok=True)
        step = max(1, round(out["seconds"] / 72))  # لمبی ویڈیو میں کم گھنے frames
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf",
                        f"fps=1/{step}:round=down,scale={CELL}:{CELL}:force_original_aspect_ratio=decrease", str(work / "sec_%03d.jpg")], capture_output=True)
        found = sorted(work.glob("sec_*.jpg"))[:int(out["seconds"] / step) + 1]
        words = "\n".join(f"{s['from'] / timeline['fps']:.0f}s: " + " ".join(w["text"] for w in s.get("words") or []) for s in timeline["scenes"])
        try:
            seen = llm.look(_REVIEW, f"Video: {script.title}\nWords by start second:\n{words}",
                            sheets([(f"{i * step}s", f) for i, f in enumerate(found)], work, "video"), _NOTES)
            out["good"], out["weak"] = seen["good"][:3], out["weak"] + seen["weak"][:5]
        except (llm.LLMError, OSError) as e:
            log(f"   ⚠️ AI ویڈیو نہیں دیکھ سکا: {e}")
        for f in work.glob("sec_*.jpg"):
            f.unlink()
    (project / "quality.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"   ✅ {out['seconds']} سیکنڈ · سب سے لمبا shot {out['longest_shot']} سیکنڈ · کمزور جگہیں: {len(out['weak'])}")
    for x in out["weak"][:5]:
        log(f"   • {x['second']}s: {x['problem']} → {x['fix']}")
    return out
