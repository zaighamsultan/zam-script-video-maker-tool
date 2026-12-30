#!/usr/bin/env python
"""Workspace > Scripts > ZAM Video: builds the DaVinci project of the newest video that ZAM Video finished.

Bins like the folders on the disk, one track per kind of thing, every clip at its place, levels, colours and scene
markers. A project that already exists is never touched: a second build gets the next free name.
"""
import json
import os
import sys


def get_resolve():
    found = globals().get("resolve")
    if found:
        return found
    try:
        import DaVinciResolveScript as dvr
        return dvr.scriptapp("Resolve")
    except ImportError:
        return None


def settings(thing, values):
    if hasattr(thing, "SetSettings"):
        try:
            if thing.SetSettings(values):
                return
        except Exception:
            pass
    for k, v in values.items():  # older versions: one by one
        thing.SetSetting(k, v)


def build(resolve, plan):
    pm = resolve.GetProjectManager()
    pm.SaveProject()
    taken = set(pm.GetProjectListInCurrentFolder() or [])
    name, n = plan["name"], 1
    while name in taken:
        n += 1
        name = "%s (%d)" % (plan["name"], n)
    project = pm.CreateProject(name)
    if not project:
        raise RuntimeError("DaVinci could not make the project " + name)
    settings(project, {"timelineResolutionWidth": str(plan["width"]), "timelineResolutionHeight": str(plan["height"]), "timelineFrameRate": str(plan["fps"])})
    resolve.OpenPage("edit")
    pool, items = project.GetMediaPool(), {}
    root, made = pool.GetRootFolder(), {}

    def bin_for(path):
        folder = root
        for i in range(len(path)):
            key = tuple(path[:i + 1])
            if key not in made:
                made[key] = pool.AddSubFolder(folder, path[i])
            folder = made[key]
        return folder
    for b in plan["bins"]:
        files = [f for f in b["files"] if os.path.exists(f)]
        if files:
            pool.SetCurrentFolder(bin_for(b["path"]))
            for item in pool.ImportMedia(files) or []:
                items[os.path.normcase(os.path.normpath(item.GetClipProperty("File Path")))] = item
    pool.SetCurrentFolder(root)
    timeline = pool.CreateEmptyTimeline(name)
    if not timeline:
        raise RuntimeError("DaVinci could not make the timeline")
    project.SetCurrentTimeline(timeline)
    begin, count, missing = timeline.GetStartFrame(), {"video": 0, "audio": 0}, []
    rows = []
    for track in plan["tracks"]:
        kind = track["type"]
        count[kind] += 1
        while timeline.GetTrackCount(kind) < count[kind]:
            timeline.AddTrack(*(("audio", "stereo") if kind == "audio" else ("video",)))
        timeline.SetTrackName(kind, count[kind], track["name"])
        rows += [(c["start"], kind, count[kind], c) for c in track["clips"]]
    longer = None  # does this version count the end frame in? found out with the first clip
    for start, kind, index, c in sorted(rows, key=lambda r: (r[0], r[1] != "video", r[2])):  # one after the other: you can watch it grow
        item = items.get(os.path.normcase(os.path.normpath(c["file"])))

        def put(end):
            return (pool.AppendToTimeline([{"mediaPoolItem": item, "startFrame": 0, "endFrame": end, "mediaType": 1 if kind == "video" else 2,
                                            "trackIndex": index, "recordFrame": begin + start}]) or [None])[0]
        placed = put(c["frames"] - 1 if longer is None else c["frames"] - longer) if item else None
        if placed and longer is None:
            longer = 1 if placed.GetDuration() >= c["frames"] else 0
            if not longer:
                timeline.DeleteClips([placed])
                placed = put(c["frames"])
        if not placed:
            missing.append(c["name"])
            continue
        placed.SetClipColor(c.get("color", "Teal"))
        if c.get("db"):
            try:
                placed.SetProperties({"AudioVolume": c["db"]})
            except Exception:
                missing.append(c["name"] + " (level)")
        if hasattr(placed, "SetName"):
            placed.SetName(c["name"])
    for m in plan["markers"]:
        timeline.AddMarker(m["frame"], "Blue", m["name"], m["note"], 1)
    pm.SaveProject()
    try:  # a copy of the whole project next to the video
        pm.ExportProject(name, os.path.join(plan["folder"], "7 DaVinci", os.path.basename(plan["folder"]) + ".drp"), False)
    except Exception:
        pass
    done = "project \"%s\" is open: %d clips on %d tracks" % (name, len(rows) - len(missing), sum(count.values()))
    return done + (". Not placed: " + ", ".join(missing) if missing else "")


HOME = os.path.join(os.path.expanduser("~"), ".zam-video")


def note(text, *places):
    for path in (os.path.join(HOME, "button-log.txt"), *places):
        try:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
        except OSError:
            pass
    print(text)


def main():
    note("the button was pressed, Python %s" % sys.version.split()[0])
    resolve = get_resolve()
    if not resolve:
        note("DaVinci does not let other programs in")
        sys.exit(3)
    log = ()
    try:
        with open(os.path.join(HOME, "latest.json"), encoding="utf-8") as f:
            path = json.load(f)["plan"]
        with open(path, encoding="utf-8") as f:
            plan = json.load(f)
        log = (os.path.join(plan["folder"], "7 DaVinci", "davinci-log.txt"),)
        note(build(resolve, plan), *log)
    except Exception as e:
        note("ZAM Video stopped: %s: %s" % (type(e).__name__, e), *log)
        sys.exit(4)


main()
