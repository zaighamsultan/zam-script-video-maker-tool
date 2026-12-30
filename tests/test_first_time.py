"""What somebody meets who has just installed the skill: empty keys, wrong names, a folder that was never drawn in."""
import os
import subprocess
import sys
from pathlib import Path

import pytest

from zam import hearing

ROOT = Path(__file__).resolve().parents[1]


def _zam(folder, *words):
    env = {k: v for k, v in os.environ.items() if not k.endswith("_KEY") and k != "ZAM_FOLDER"}
    r = subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "run.py"), *words, "--folder", str(folder)], capture_output=True, text=True, encoding="utf-8", env=env)
    return r.returncode, r.stdout + r.stderr


@pytest.mark.parametrize("words, says", [
    (["new"], "which script?"), (["new", "nothing.txt"], "there is no script file"), (["go"], "there is no video yet"),
    (["go", "video-9"], "there is no video-9"), (["open", "video-9"], "there is no video-9")])
def test_a_wrong_command_gets_a_plain_answer(tmp_path, words, says):
    code, out = _zam(tmp_path, *words)
    assert code == 1 and "PROBLEM: " in out and says in out and "Errno" not in out and "Traceback" not in out


def test_a_key_that_may_not_listen_is_reported(monkeypatch, tmp_path):
    from zam.models import SceneAudio, Word
    refused = type("R", (), {"status_code": 401, "raise_for_status": lambda self: (_ for _ in ()).throw(hearing.requests.HTTPError("401"))})()
    monkeypatch.setattr(hearing, "_cut", lambda *a: b"wav")
    monkeypatch.setattr(hearing.requests, "post", lambda *a, **k: refused)
    said = []
    assert hearing.check([SceneAudio(1, tmp_path / "x.mp3", 1.0, [Word("8", 0, 0.2), Word("minute", 0.2, 0.5)])], lambda i: 1 / 0, said.append) == {}
    assert len(said) == 1 and "no permission" in said[0]


def test_a_video_with_only_real_clips_gets_the_same_look(tmp_path, monkeypatch):
    from zam import auto, editing, make, pipeline, script_writer
    monkeypatch.setattr(make.config, "WORK_DIR", tmp_path / "work")
    monkeypatch.setattr(make.config, "FOLDER", tmp_path)
    look = make.Video("video-1", lambda _: None)._style()
    assert look["variation"]["template"] == "heritage" and look["variation"]["accent"] in make.CLASSIC and look["grade"]["look"] in make.variation.CLASSIC_GRADES
    s = script_writer.parse_formatted("[SCENE 1]\nNarration: Rain falls.\nB-roll: rain@Rain#Rain\n\n[SCENE 2]\nNarration: The end.\nB-roll: sea@end#Sea\n", "en")
    tl = {"fps": 30, "durationInFrames": 120, "scenes": [{"id": i, "from": (i - 1) * 60, "durationInFrames": 60, "words": []} for i in (1, 2)]}
    auto.add_layers(tmp_path, s, tl, "", pipeline.Progress(lambda _: None))
    assert not [o for o in editing.load(tmp_path)["overlays"] if o["type"] == "vfx"]  # no light leaks or flashes on the cuts
    drawn = (ROOT / "renderer" / "src" / "ZamVideo.tsx").read_text(encoding="utf-8")
    assert "flying" not in drawn and "MotionLayers" in drawn


def test_names_of_things_stay_on_the_clips():
    from zam import director, script_writer
    assert director._names_the_thing("Data Center", "engineer walking data center")
    assert not director._names_the_thing("Geoffrey Hinton", "Geoffrey Hinton portrait")
    s = script_writer.parse_formatted("[SCENE 1]\nNarration: 1969 mein human history ka naya safar shuru hua.\n\n[SCENE 2]\nNarration: This was one small step for the whole planet.\n", "ur")
    text = "One slab of the human history rises."
    plan = {"scenes": [{"id": 1, "idea": "A year rises above human history.", "shots": [],
                        "visuals": [{"kind": "own", "text": text, "i": 0, "items": [{"label": "Human History", "i": 1, "image": ""}, {"label": "Small Step", "i": 2, "image": ""}]}]}]}
    director.english_labels(s, plan)
    assert plan["scenes"][0]["visuals"][0]["text"] == text and plan["scenes"][0]["visuals"][0]["items"][0]["label"] == "Human History"
    assert plan["scenes"][0]["visuals"][0]["items"][1]["label"] == "Small Step"  # words of an English sentence are not Urdu
