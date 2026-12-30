"""The DaVinci button and the .fcpxml, tried with a stand-in for DaVinci that keeps the real rules of its scripting API."""
import json
import os
import runpy
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from zam import config, davinci, deliver, media, sound

BUTTON = Path(__file__).resolve().parents[1] / "davinci" / "ZAM Video.py"


class Item:
    def __init__(self, path):
        self.path = path

    def GetClipProperty(self, name):
        return self.path


class Placed:
    def __init__(self, info, frames):
        self.info, self.frames, self.level = info, frames, None

    def GetDuration(self):
        return self.frames

    def SetClipColor(self, c):
        return True

    def SetProperties(self, p):
        self.level = p["AudioVolume"]
        return True


class Timeline:
    def __init__(self):
        self.tracks, self.names, self.placed, self.markers = {"video": 1, "audio": 1}, {}, [], []

    def GetStartFrame(self):
        return 108000

    def GetTrackCount(self, kind):
        return self.tracks[kind]

    def AddTrack(self, kind, sub=None):
        self.tracks[kind] += 1

    def SetTrackName(self, kind, n, name):
        self.names[kind, n] = name

    def DeleteClips(self, clips):
        self.placed = [p for p in self.placed if p not in clips]

    def AddMarker(self, *a):
        self.markers.append(a)


class Resolve:
    """Pool, project and project manager in one; end_in = whether the last frame counts."""
    def __init__(self, end_in, taken=()):
        self.end_in, self.taken, self.settings, self.bins, self.timeline, self.made = end_in, list(taken), {}, {}, Timeline(), None
        self.here = "root"

    GetProjectManager = GetMediaPool = lambda self: self

    def GetProjectListInCurrentFolder(self):
        return self.taken

    def CreateProject(self, name):
        self.made = None if name in self.taken else name
        return self if self.made else None

    def SetSettings(self, values):
        assert all(isinstance(v, str) for v in values.values())
        self.settings = values
        return True

    def GetRootFolder(self):
        return "root"

    def AddSubFolder(self, parent, name):
        self.bins[f"{parent}/{name}"] = []
        return f"{parent}/{name}"

    def SetCurrentFolder(self, folder):
        self.here = folder

    def ImportMedia(self, files):
        self.bins[self.here] += files
        return [Item(f) for f in files]

    def CreateEmptyTimeline(self, name):
        return self.timeline

    def AppendToTimeline(self, clips):
        c = clips[0]
        placed = Placed(c, c["endFrame"] - c["startFrame"] + self.end_in)
        self.timeline.placed.append(placed)
        return [placed]

    def ExportProject(self, *a):
        self.exported = a

    OpenPage = SaveProject = SetCurrentTimeline = lambda self, *a: True


@pytest.fixture
def plan(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "FOLDER", tmp_path)
    monkeypatch.setattr(davinci, "LATEST", tmp_path / "home/.zam-video/latest.json")
    monkeypatch.setattr(media, "duration", lambda p: 2.0)
    (tmp_path / "home").mkdir()
    folder = tmp_path / "video-1"

    def file(name):
        f = folder / name
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b"x")
        return str(f)
    a, b, v = file("2 Scenes/Scene 01.mp4"), file("2 Scenes/Scene 02.mp4"), file("3 Voice/Scene 01.wav")
    clip, drum = file("4 Real Clips/Scene 01/01 the sun.mp4"), sound.library() / "Deep drum.wav"
    drum.write_bytes(b"x")
    p = {"name": "video-1 Test & more", "folder": str(folder), "width": 1920, "height": 1080, "fps": 30, "frames": 150,
         "tracks": [{"type": "video", "name": "Scenes", "clips": [{"file": a, "start": 0, "frames": 90, "name": "Scene 01"}, {"file": b, "start": 90, "frames": 60, "name": "Scene 02"}]},
                    {"type": "audio", "name": "Voice", "clips": [{"file": v, "start": 0, "frames": 90, "name": "voice", "db": 2.5}]},
                    {"type": "audio", "name": "Sound effects 1", "clips": [{"file": str(drum), "start": 100, "frames": 40, "name": "Deep drum", "db": -6.0}]}],
         "bins": [{"path": ["2 Scenes"], "files": [a, b]}, {"path": ["3 Voice"], "files": [v]}, {"path": ["4 Real Clips", "Scene 01"], "files": [clip]}],
         "markers": [{"frame": 0, "name": "Scene 1", "note": "hello"}, {"frame": 90, "name": "Scene 2", "note": ""}]}
    davinci.write(folder, p, sound.library())
    return p


@pytest.mark.parametrize("end_in", [0, 1])
def test_the_button_builds_the_whole_project(plan, tmp_path, monkeypatch, end_in):
    monkeypatch.setattr(os.path, "expanduser", lambda p: str(tmp_path / "home"))
    r = Resolve(end_in, taken=["video-1 Test & more"])
    runpy.run_path(str(BUTTON), init_globals={"resolve": r})
    assert r.made == "video-1 Test & more (2)"  # a project of the user is never touched
    assert r.settings["timelineFrameRate"] == "30"
    assert {"root/2 Scenes", "root/3 Voice", "root/4 Real Clips/Scene 01", "root/Sound Effects"} <= set(r.bins)
    t = r.timeline
    assert [(p.info["recordFrame"] - 108000, p.frames, p.info["mediaType"], p.info["trackIndex"]) for p in t.placed] == [
        (0, 90, 1, 1), (0, 90, 2, 1), (90, 60, 1, 1), (100, 40, 2, 2)]
    assert [p.level for p in t.placed] == [None, 2.5, None, -6.0]
    assert t.names == {("video", 1): "Scenes", ("audio", 1): "Voice", ("audio", 2): "Sound effects 1"} and len(t.markers) == 2
    log = (tmp_path / "video-1" / deliver.DAVINCI / "davinci-log.txt").read_text(encoding="utf-8")
    assert "4 clips on 3 tracks" in log and "Not placed" not in log


def test_the_fcpxml_holds_every_clip_at_its_place(plan, tmp_path):
    root = ET.parse(tmp_path / "video-1" / deliver.DAVINCI / "video-1.fcpxml").getroot()
    spine = root.find(".//spine")
    assert [c.get("offset") for c in spine] == ["0s", "3s"]
    drum = next(c for c in spine.iter("asset-clip") if c.get("name") == "Deep drum")
    assert drum in list(spine[1]) and drum.get("offset") == "1/3s" and drum.find("adjust-volume").get("amount") == "-6.0dB"
    ids = {a.get("id") for a in root.iter("asset")}
    assert {c.get("ref") for c in spine.iter("asset-clip")} <= ids
    assert json.loads(davinci.LATEST.read_text(encoding="utf-8"))["plan"].endswith("plan.json")


def test_without_davinci_the_folder_is_enough(plan, tmp_path, monkeypatch):
    monkeypatch.setattr(davinci, "installed", lambda: False)
    said = davinci.open_project(tmp_path / "video-1")
    assert "not installed" in said and ".fcpxml" in said
