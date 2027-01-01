"""The script as a page with text fields: the user changes a word themselves and gives only the changes back to Claude."""
from __future__ import annotations

import json
import re
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parents[2] / "assets" / "editor.html"
PAGE = "edit-script.html"
PACE, PACE_EN = 2.25, 2.5  # words a second, measured on finished videos: Urdu and Hindi, English
_HEAD = re.compile(r"^\s*\[(?:SCENE\s*(\d+)|([A-Z ]+))\s*(?:\|\s*([^\]]*))?\]\s*(.*?)\s*(?:\([\d.:\s\-–s]+\))?\s*$", re.I)
_SHOT = re.compile(r"^\s*(\d+)\.\s")
_LINE = re.compile(r"^\s*(Voice|Narration|See|Camera|B-roll|Text on screen)\s*:\s*(.+?)\s*$", re.I)
# a page in a browser has no colours of its own; in the chat these names come from the app
_LOOK = """:root{color-scheme:light dark;--fill-accent:#2a78d6;--on-accent:#fff;--text-accent:#185fa5;--bg-success:#eaf3de;--text-success:#3b6d11;--bg-neutral:#0000000f;--surface-2:#fff;--text-primary:#1b1b1a;--text-secondary:#5f5e5a;--text-danger:#a32d2d;--border:#0002;--border-accent:#378add;--bg-accent:#e6f1fb}
@media(prefers-color-scheme:dark){:root{--bg-success:#27500a;--text-success:#c0dd97;--text-accent:#b5d4f4;--bg-neutral:#ffffff1a;--surface-2:#18181b;--text-primary:#eee;--text-secondary:#b3b3b3;--text-danger:#f09595;--border:#fff2;--border-accent:#85b7eb;--bg-accent:#0c447c}}
body{font-family:system-ui,sans-serif;max-width:960px;margin:24px auto;padding:0 16px}textarea{border:1px solid var(--border);border-radius:8px;background:transparent;outline:0}
@media(prefers-color-scheme:dark){body{background:#0b0b0b;color:#eee}}button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid var(--border);background:transparent;color:inherit;cursor:pointer}.sr-only{position:absolute;clip-path:inset(50%)}"""


def read(text: str) -> dict:
    """Title, and for every scene its voice and what is seen; reads script.txt and a plain script with Narration lines."""
    title, scenes, shot = "", [], ""
    for raw in text.lstrip("\ufeff").splitlines():
        if head := _HEAD.match(raw):
            step = (head[3] or head[2] or "").strip()
            scenes.append({"id": int(head[1] or len(scenes) + 1), "title": head[4].strip() or step.capitalize(), "voice": "", "more": []})
            shot = ""
        elif not scenes:
            title = title or re.sub(r"^\s*TITLE\s*:\s*", "", raw, flags=re.I).strip()
        elif found := _LINE.match(raw):
            name, value = found[1].capitalize(), found[2]
            if name in ("Voice", "Narration"):
                scenes[-1]["voice"] = f"{scenes[-1]['voice']} {value}".strip()
            else:
                scenes[-1]["more"].append([f"Shot {shot}, {name}" if shot and name in ("See", "Camera") else name, value])
        elif number := _SHOT.match(raw):
            shot = number[1]
    return {"title": title, "scenes": [s for s in scenes if s["voice"]]}


def beside(text: str, most: int = 0) -> dict:
    """The reference for the left side: a first line TITLE: ..., then paragraphs, each with its time in front if it has one."""
    title, parts = "The reference", []
    for p in re.split(r"\n\s*\n", text.lstrip("\ufeff").strip()):
        if head := re.match(r"\s*TITLE\s*:\s*(.+)", p, re.I):
            title, p = head[1].strip(), p[head.end():]
        if p.strip():
            m = re.match(r"\s*\[([\d:]+)\]\s*(.*)", p, re.S)
            parts.append([m[1], " ".join(m[2].split())] if m else ["", " ".join(p.split())])
    words = 0
    for i, (_, x) in enumerate(parts):
        words += len(x.split())
        if most and words > most and i + 1 < len(parts):
            return {"title": title, "parts": [*parts[:i + 1], ["", "... The rest is in the page for the browser."]]}
    return {"title": title, "parts": parts}


def seconds(length: str) -> int:
    """"90", "1:30" or "2 min" in seconds."""
    if m := re.fullmatch(r"\s*(\d+):(\d\d)\s*", length):
        return int(m[1]) * 60 + int(m[2])
    if m := re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(m|min|minutes?|s|sec|seconds?)?\s*", length, re.I):
        return round(float(m[1]) * (60 if (m[2] or "s").lower().startswith("m") else 1))
    raise RuntimeError(f"no length: {length} (for example 90, 1:30 or 2 min)")


def pace(text: str) -> float:
    words = re.findall(r"[a-z]+", " ".join(s["voice"] for s in read(text)["scenes"]).lower())
    return PACE_EN if sum(w in {"the", "of", "and", "is", "a", "in", "to", "it", "that", "you"} for w in words) > 0.15 * max(1, len(words)) else PACE


def fits(text: str, goal: int) -> str:
    """How far the script is from the length the user wants, in words."""
    words, speed = len(" ".join(s["voice"] for s in read(text)["scenes"]).split()), pace(text)
    now, off = round(words / speed), round(goal * speed) - words
    verdict = "fits" if abs(now - goal) <= max(3, goal * 0.08) else f"{'write' if off > 0 else 'cut'} about {abs(off)} words"
    return f"LENGTH: {words} words, about {now} s; wanted {goal} s: {verdict}"


def widget(text: str, reference: str = "", most: int = 600, goal: int = 0, size: str = "") -> str:
    """The piece of HTML for the chat; with a reference it stands on the left, only to read, and the new script on the right."""
    script = read(text)
    script["draft"] = not any(s["more"] for s in script["scenes"])  # only words yet: the next step is the video
    script["pace"] = pace(text)
    if goal:
        script["goal"] = goal
    if size:
        script["format"] = size  # named earlier by the user: already chosen in the card
    if reference.strip():
        script["beside"] = beside(reference, most)
    if not script["scenes"]:
        raise RuntimeError("no scenes found in this script: every scene needs a line [SCENE 1] and a line Voice: or Narration:")
    data = json.dumps(script, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace("\u2028", " ").replace("\u2029", " ")
    return TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", data)


def write(folder: Path, text: str, reference: str = "", goal: int = 0, size: str = "") -> Path:
    """The same as a page for the browser, for everybody whose chat cannot show it."""
    page = folder / PAGE
    page.write_text(f'<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Edit the script</title>'
                    f"<style>{_LOOK}</style></head><body>\n{widget(text, reference, 0, goal, size)}</body></html>\n", encoding="utf-8")
    return page
