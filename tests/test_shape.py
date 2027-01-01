"""Short 9:16, long 16:9 or both: the user is asked with the script, and only the chosen size is made."""
import json

import pytest

from zam import make
from zam.models import Scene, Script


@pytest.fixture
def video(tmp_path, monkeypatch):
    monkeypatch.setattr(make.config, "WORK_DIR", tmp_path / "work")
    monkeypatch.setattr(make.config, "FOLDER", tmp_path / "home")
    made = []
    monkeypatch.setattr(make.Video, "make", lambda self: (made.append((self.name, self.state["format"], self.script.options["formats"])), self.save(step="check")))
    monkeypatch.setattr(make.Video, "check", lambda self: self.save(step="done"))
    v = make.Video("video-1", lambda _: None)
    v.new("[SCENE 1]\nNarration: Rain falls.\n")
    script = Script(title="t", hook="", description="", tags=[], language="en", scenes=[Scene(1, "hook", "Rain falls.", "", [])])
    script.options = {"formats": ["long"]}
    script.save(v.work / "script.json")
    (v.work / "audio").mkdir()
    (v.work / "audio" / "voice_01.json").write_text(json.dumps({"path": str(v.work / "audio" / "voice_01.mp3")}), encoding="utf-8")
    v.save(step="approve")
    return v, made


def test_the_size_is_asked_with_the_script(video):
    v, made = video
    with pytest.raises(make.Stop, match=r"(?s)short = 9:16.*long = 16:9.*both"):
        v.go()
    with pytest.raises(make.Stop, match="SHAPE"):  # a yes without a size is not enough
        v.go(approved=True)
    assert made == [] and v.state["step"] == "approve"


@pytest.mark.parametrize("size", ["short", "long"])
def test_only_the_chosen_size_is_made(video, size):
    v, made = video
    v.go(approved=True, shape=size)
    v.go()
    assert made == [("video-1", size, [size])]


def test_both_sizes_share_one_voice(video):
    v, made = video
    v.go(approved=True, shape="both")
    v.go()
    assert made == [("video-1", "long", ["long"]), ("video-1-short", "short", ["short"])]
    two = make.Video("video-1-short", print)
    assert json.loads((two.work / "audio" / "voice_01.json").read_text(encoding="utf-8"))["path"] == str(two.work / "audio" / "voice_01.mp3")


def test_the_other_size_can_come_later(video):
    v, made = video
    v.go(approved=True, shape="short")
    v.go(shape="long")
    assert [m[:2] for m in made] == [("video-1", "short"), ("video-1-long", "long")]


def test_a_final_script_runs_through_without_an_approval(video):
    v, made = video
    v.save(shape="short", final=True)
    v.go()
    assert made == [("video-1", "short", ["short"])] and v.state["step"] == "done"


def test_a_new_version_needs_its_own_yes(video):
    v, _ = video
    v.new("[SCENE 1]\nNarration: Rain falls.\n", "long", final=True)
    assert v.state["final"]
    v.new("[SCENE 1]\nNarration: Snow falls.\n")
    assert not v.state["final"]
