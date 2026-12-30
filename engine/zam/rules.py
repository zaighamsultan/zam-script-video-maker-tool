"""Rule book: tool کے سارے پکے اصول ایک جگہ۔

اصل فائل web/src/lib/rulebook.json ہے؛ director، Script Writer، topic والا writer، copy prompt، clips کی جانچ
اور آخری جانچ سب اسی سے پڑھتے ہیں۔ اصول وہاں بدلیں تو ہر جگہ بدل جاتا ہے۔
"""
from __future__ import annotations

import json
from functools import lru_cache

from . import config

FILE = config.ENGINE / "rulebook.json"


@lru_cache(maxsize=1)
def book() -> dict:
    return json.loads(FILE.read_text(encoding="utf-8"))


def text(*groups: str) -> str:
    """ان گروپوں کے اصول prompt کی شکل میں؛ کچھ نہ دیں تو سب (سوائے "prompt" اور "film" کے، وہ prompts.py کے لیے ہیں)۔"""
    b = book()["groups"]
    return "\n\n".join(f"{b[g]['title']}\n" + "\n".join(f"- {r}" for r in b[g]["rules"]) for g in groups or [g for g in b if g not in ("prompt", "film")])


def visuals() -> str:
    """ہر منظر کیا دکھاتا ہے (director اور writer کے لیے)۔"""
    return "\n".join(f"- {k}: {v}." for k, v in book()["visuals"].items())


def checks() -> str:
    return "\n".join(f"- {c}" for c in book()["checks"])
