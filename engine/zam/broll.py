"""B-roll for the editor: real clips for the best moments drawn in 3D, at most 3 clips a scene, in the folder of its scene.

They are not in the finished video. They wait in "4 Real Clips/Scene 01" (and so in the same bin in DaVinci), so that the strongest moments of the
story can also be shown with real footage. The search of each is planned with the picture story (story.py) and its clip is chosen by looking."""
from __future__ import annotations

from typing import Callable

import requests

from . import matching, sources, storyboard
from .models import Asset, Script


def planned(script: Script) -> list[dict]:
    """[{scene, shot, broll}] of the shots that have an extra clip."""
    return [p for p in script.options.get("pictures") or [] if p.get("broll")]


def gather(script: Script, size: tuple[int, int], used: list[Asset], log: Callable[[str], None] = print) -> list[Asset]:
    out, have = [], {a.local_file for a in used}
    todo = planned(script)
    if todo:
        log(f"🎞️ B-roll for the folders: {len(todo)} clips ...")
    for p in todo:
        found = sources.search_all([p["broll"]], size, log)
        pick = matching.picks.get(p["broll"], "")
        for c in [c for c in found if c.kind == "video" and c.key == pick]:  # only the one that was looked at: no clip is better than a wrong one
            try:
                path = storyboard._download(c)
            except requests.RequestException as e:
                log(f"   ⚠️ {p['broll']}: {type(e).__name__}")
                continue
            if path and str(path) not in have:
                have.add(str(path))
                c.query = p["broll"]
                asset = storyboard.asset_for(c, p["scene"], path)
                asset.extra["broll"] = p["shot"]
                out.append(asset)
    return out
