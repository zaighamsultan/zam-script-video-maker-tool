"""Scenes of its own: the event of one sentence, written by Claude, checked by the engine."""
import json

import pytest

from zam import auto, director, llm, own, pipeline, rules, script_writer, sound
from zam.models import SceneAudio, Word

TEXT = """[SCENE 1]
Narration: Light reaches the Earth in 8 minutes.
Visual: own | The Sun on the left, the Earth on the right. An arrow of light flies over, the minutes run 0 to 8, then the Earth is lit. | Leaves@Light, 8 Minutes@8
B-roll: sun surface@Light

[SCENE 2]
Narration: The end.
B-roll: sunset sea
"""


def _scene():
    s = script_writer.parse_formatted(TEXT, "en")
    return s, s.scenes[0], s.scenes[0].motion


def test_the_description_of_an_event_survives_the_text_format():
    s, scene, m = _scene()
    assert m["kind"] == "own" and m["text"].endswith("then the Earth is lit.") and len(m["items"]) == 2
    again = script_writer.parse_formatted(director.to_text(s), "en").scenes[0]
    assert again.motion == m and own.name(again, again.motion) == own.name(scene, m)
    assert own.name(scene, {**m, "text": m["text"] + " Slowly."}) != own.name(scene, m)


def test_the_event_rule_comes_first_and_the_director_can_ask_for_own():
    book = rules.book()
    assert list(book["groups"])[:2] == ["method", "event"] and "own" in director._SCHEMA["properties"]["scenes"]["items"]["properties"]["visuals"]["items"]["properties"]["kind"]["enum"]
    tokens = "Light reaches the Earth in 8 minutes.".split()
    v = {"kind": "own", "text": "Light leaves the Sun | and 500 seconds later it hits the Earth.", "i": 0, "items": [{"label": "8 Minutes", "i": 5, "image": ""}]}
    m = director._check_visual(v, tokens, {"8"})
    assert "500" in m["text"] and "|" not in m["text"] and m["items"] == [{"label": "8 Minutes", "word": "8"}]
    assert director._check_visual({**v, "text": "Sun"}, tokens, {"8"}) is None  # a topic is not an event


def test_sounds_and_mistakes_of_a_scene_file(tmp_path, monkeypatch):
    good = 'export const SOUNDS = [{"name": "boom", "at": 1.5, "volume": 0.6}];\nexport default function S() { return null; }\n'
    assert own.sounds_of(good) == [{"name": "boom", "at": 1.5, "volume": 0.6, "seconds": 2.5}] and "boom" in sound.names()
    with pytest.raises(ValueError):
        own.sounds_of("export const SOUNDS = [{name: 'boom'}];")
    (tmp_path / "a.tsx").write_text('import fs from "node:fs";\nconst x = Math.random();\n', encoding="utf-8")
    monkeypatch.setattr(own.subprocess, "run", lambda *a, **k: type("R", (), {"stdout": "src/own/a.tsx(1,1): error TS1", "stderr": "", "returncode": 2})())
    wrong = " ".join(own._mistakes(["a"], tmp_path))
    assert "Math.random" in wrong and "node:fs" in wrong and "TS1" in wrong


def test_missing_scenes_are_asked_for_and_only_this_video_is_installed(tmp_path, monkeypatch):
    s, scene, m = _scene()
    monkeypatch.setattr(own, "HOME", tmp_path / "home")
    monkeypatch.setattr(llm, "ask_dir", tmp_path / "questions")
    tl = {"fps": 30, "width": 1920, "height": 1080, "scenes": [{"id": 1, "from": 0, "durationInFrames": 120, "words": [{"text": "Light", "start": 0.0, "end": 0.4}]}]}
    layer = {"type": "motion", "motion": "own", "own": own.name(scene, m), "anchorScene": 1, "offset": 0.0, "duration": 4.0,
             "items": [{"label": "Leaves", "at": 0.1}, {"label": "8 Minutes", "at": 2.0}]}
    with pytest.raises(llm.Waiting) as q:
        own.build(tmp_path, s, tl, {"overlays": [layer]}, tmp_path, lambda _: None)
    assert q.value.answer.name == f"{own.name(scene, m)}.tsx" and "An arrow of light flies" in q.value.question.read_text(encoding="utf-8")
    (own.HOME).mkdir(exist_ok=True)
    (own.HOME / "s9_old.tsx").write_text("x", encoding="utf-8")
    own.install(tmp_path, [])
    assert [f.name for f in own.HOME.iterdir()] == ["index.ts"]


def test_the_first_look_is_drawn_once_so_its_question_stays_the_same(tmp_path, monkeypatch):
    """Two drawings of one frame are never the same to the last bit: drawing again would ask an answered question again."""
    s, scene, m = _scene()
    s.options["variation"] = {}
    monkeypatch.setattr(own, "HOME", tmp_path / "home")
    monkeypatch.setattr(own, "_mistakes", lambda *a: [])
    monkeypatch.setattr(own.eyes, "sheets", lambda *a, **k: [])
    asked, drawings = [], []

    def look(*a):
        asked.append(1)
        if len(asked) == 1:
            raise llm.Waiting(tmp_path / "q.md", tmp_path / "a.json")
        return {"scenes": [{"name": own.name(scene, m), "ok": True, "problem": ""}]}
    monkeypatch.setattr(llm, "look", look)
    monkeypatch.setattr(own.draw, "stills", lambda d, t, v, e, wanted: drawings.append(1) or [p.write_bytes(b"x") for p, _ in wanted])
    tl = {"fps": 30, "width": 1920, "height": 1080, "scenes": [{"id": 1, "from": 0, "durationInFrames": 120, "words": []}]}
    layer = {"type": "motion", "motion": "own", "own": own.name(scene, m), "anchorScene": 1, "offset": 0.0, "duration": 4.0, "items": []}
    (tmp_path / "own").mkdir()
    (tmp_path / "own" / f"{own.name(scene, m)}.tsx").write_text("export const SOUNDS = [];", encoding="utf-8")
    with pytest.raises(llm.Waiting):
        own.build(tmp_path, s, tl, {"overlays": [layer]}, tmp_path, lambda _: None)
    own.build(tmp_path, s, tl, {"overlays": [layer]}, tmp_path, lambda _: None)
    assert len(asked) == 2 and len(drawings) == 1


def test_an_own_scene_stays_to_the_end_and_has_time_to_happen(tmp_path, monkeypatch):
    _, scene, m = _scene()
    words = [{"text": w, "raw": w, "start": i * 0.3} for i, w in enumerate(scene.narration.split())]
    assert auto.motion_plan([m], words, 9.0)[0]["end"] == 9.0
    monkeypatch.setattr(pipeline.media, "ffmpeg", lambda *a, **k: None)
    audio = SceneAudio(1, tmp_path / "v.mp3", 2.0, [Word(w["text"], w["start"], w["start"] + 0.2) for w in words])
    assert pipeline.room_for_event(scene, audio, tmp_path, False).duration >= auto.OWN_SECONDS - pipeline.PAD - 0.01
    assert pipeline.room_for_event(scene, audio, tmp_path, True).duration >= 2.0 + auto.OWN_AFTER


def test_the_last_name_of_a_scene_can_be_read(tmp_path, monkeypatch):
    monkeypatch.setattr(pipeline.media, "ffmpeg", lambda *a, **k: None)
    scene = script_writer.parse_formatted("[SCENE 1]\nNarration: This light is 8 old.\nVisual: footage | | Old@old#man sunrise\n\n[SCENE 2]\nNarration: The end.\n", "en").scenes[0]
    audio = SceneAudio(1, tmp_path / "v.mp3", 2.0, [Word(w, i * 0.4, i * 0.4 + 0.3) for i, w in enumerate(scene.narration.split())])
    assert pipeline.room_for_event(scene, audio, tmp_path, False).duration + pipeline.PAD - 1.6 >= min(auto.NAME_SECONDS, 0.9 + 0.75)


def test_the_main_thing_of_a_tall_photo_stays_in_view(tmp_path, monkeypatch):
    from PIL import Image
    from zam import matching, motion_media, sources
    photo = tmp_path / "p.png"
    Image.new("RGB", (600, 800), "red").save(photo)
    c = sources.Candidate("Pixabay", "photo-1", "image", "t", "u", 600, 800, "A", "page", "L", "l")
    monkeypatch.setattr(motion_media, "candidates", lambda *a, **k: [c])
    monkeypatch.setattr(motion_media, "_fetch", lambda *a: photo)
    monkeypatch.setattr(matching, "picks", {"man sunrise": c.key, "man sunrise" + matching.MIDDLE: "58"})
    files, _ = motion_media.prepare(1, {"kind": "footage", "items": [{"label": "Man", "word": "a", "image": "man sunrise"}]}, tmp_path, 4.0, log=lambda _: None)
    assert files[0]["focus"] == 0.58


def test_words_with_one_and_the_same_time_share_the_real_time():
    words = [Word("a", 0.0, 0.5), Word("bb", 0.5, 0.5), Word("cc", 0.5, 0.5), Word("dd", 0.5, 0.5)]
    out = pipeline.spread_words(words, 2.0)
    assert [w.start for w in out] == [0.0, 0.5, 1.0, 1.5] and out[-1].end == 2.0


def test_the_language_is_that_of_the_voice_not_of_the_plan(tmp_path, monkeypatch):
    from zam import config, make
    monkeypatch.setattr(config, "WORK_DIR", tmp_path / "work")
    monkeypatch.setattr(config, "FOLDER", tmp_path)
    monkeypatch.setattr(director, "direct", lambda *a, **k: None)
    seen = {}
    monkeypatch.setattr(make.deliver, "write_script", lambda folder, script, text: seen.update(lang=script.language))
    v = make.Video("video-1", lambda _: None)
    v.new("[SCENE 1]\nNarration: Suraj ki roshni 8 minute mein zameen tak pohanchti hai.\nVisual: own | " + "The Sun shines and an arrow of light flies to the Earth. " * 6 + "| A@Suraj\n")
    monkeypatch.setattr(make.matching, "choose", lambda *a: None)
    v.plan()
    v.clips()
    assert seen["lang"] == "ur" and json.loads((v.work / "script.json").read_text(encoding="utf-8"))["options"]["caption_script"] == "roman"


def test_a_long_silence_between_two_sentences_is_cut_but_no_word(tmp_path):
    import subprocess
    voice = tmp_path / "v.wav"  # half a second of sound, 1.2 s of silence, half a second of sound
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc='0.4*sin(2*PI*300*t)*(lt(t,0.5)+gt(t,1.7))':d=2.2:s=44100", str(voice)], check=True)
    audio = SceneAudio(1, voice, 2.2, [Word("One.", 0.0, 0.5), Word("Two.", 1.7, 2.2)])
    out = pipeline.shorter_breaths(audio, tmp_path, 0.4)
    assert abs(out.duration - 1.4) < 0.06 and abs(out.words[1].start - 0.9) < 0.06 and out.words[0].start == 0.0
    assert abs(pipeline.speech_end(out.path) - 1.4) < 0.08
    assert pipeline.shorter_breaths(out, tmp_path, 0.4) is out  # nothing left to cut
