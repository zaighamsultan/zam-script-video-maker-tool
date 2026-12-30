"""What the last videos looked like, so that the next one is different. Only style names are kept: no script, no title."""
from __future__ import annotations

import json
import random

from . import config


def _file():
    return config.WORK_DIR / "styles.json"


def load() -> list[dict]:
    """Newest first: {template, edit, look, vfx, kinds}."""
    try:
        return json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def add(entry: dict) -> None:
    _file().parent.mkdir(parents=True, exist_ok=True)
    _file().write_text(json.dumps([entry, *load()][:12], ensure_ascii=False, indent=1), encoding="utf-8")


def recent(name: str, limit: int = 2) -> list:
    return [x[name] for x in load() if x.get(name)][:limit]


def fresh(options, name: str) -> str:
    """One that the last two videos did not use."""
    return random.choice([x for x in options if x not in recent(name)] or list(options))
