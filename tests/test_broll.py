"""The pictures read as one story, and every drawn shot has a real clip in the folder of its scene."""
import json

from zam import broll, deliver, llm, matching, own, publish, script_writer, shooting, sources, story, storyboard
from zam.sources import Candidate

TEXT = """TITLE: Salt
[SCENE 1 | HOOK]
Narration: Purane pathar maidan mein khare hain aur barish hoti hai.
Visual: own | A row of stones stands on a plain. Rain falls on the last stone. | Stones@pathar, Rain@barish | khare

[SCENE 2]
Narration: Darya namak ko saath le jata hai.
B-roll: river in forest@Darya#River
"""


def _script(monkeypatch):
    s = script_writer.parse_formatted(TEXT, "ur")
    s.options["story"] = {"line": "Rain carries salt to the sea.", "thread": "one drop", "life": ""}
    rows = shooting.shots(s, tl := shooting.estimate(s), shooting.layers(s, tl))
    names = shooting.numbers(rows)

    def answer(system, prompt, schema, effort=""):
        assert prompt.startswith("PICTURE STORY") and "Rain carries salt" in prompt and "REAL CLIP" in prompt
        assert "camera free" in prompt and "camera fixed: " in prompt  # an own scene is built as it is written here, a clip is what it is
        return {"shots": [{"shot": n, "see": f"The drop goes on, step {n}.", "camera": f"FROM THE TOP, down to stone {n}.", "broll": "rain on stones"} for n in names]}
    monkeypatch.setattr(llm, "ask_json", answer)
    story.picture_story(s, rows, names)
    return s, rows


def test_every_drawn_shot_gets_a_line_of_the_story_and_one_clip(monkeypatch):
    s, rows = _script(monkeypatch)
    plan = s.options["pictures"]
    assert len(plan) == len(rows) and [p["broll"] for p in plan].count("rain on stones") == 1  # never the same clip twice
    assert all(not p["broll"] for p, r in zip(plan, rows) if r["real"])
    assert [w["want"] for w in matching.wanted(s)].count("rain on stones") == 1
    told = shooting.to_dict(s, tl := shooting.estimate(s), shooting.layers(s, tl), False)
    shots = [x for scene in told["scenes"] for x in scene["shots"]]
    assert " ".join(x["you see"] for x in shots) == told["story"]["what the pictures tell, read in one go"]
    assert shots[0]["how it is made"].startswith("A row of stones") and shots[0]["b-roll"]["folder"] == "4 Real Clips/Scene 01"
    assert shots[-1]["b-roll"] == {"clip": "river in forest", "folder": "4 Real Clips/Scene 02", "use": "on the screen in this shot"}


def test_the_clear_script_has_voice_visual_and_broll_on_lines_of_their_own(monkeypatch, tmp_path):
    s, _ = _script(monkeypatch)
    monkeypatch.setattr(matching, "picks", {})
    s.scenes[0].bridge |= {"step": "hook", "stage": "Rain Falls on the Stones"}
    shooting.write(tmp_path, s)
    text = (tmp_path / deliver.SCRIPT / "script.txt").read_text(encoding="utf-8")
    assert "[SCENE 1 | HOOK]  Rain Falls on the Stones   (0.0-" in text and f"Voice: {s.scenes[0].narration}" in text
    assert "     See:    The drop goes on, step 1.1.\n     Camera: FROM THE TOP, down to stone 1.1." in text  # seconds, what is seen, the camera
    assert "B-roll: 1. rain on stones" in text and "1. river in forest (in the video)" in text


def test_an_own_scene_is_built_with_the_camera_the_user_approved(monkeypatch):
    s, _ = _script(monkeypatch)
    lay = shooting.layers(s, shooting.estimate(s))
    mine = next(o for o in lay if o.get("motion") == "own")
    told = [p["camera"] for p in s.options["pictures"] if p["scene"] == 1 and " own " in p["key"]]
    assert len(told) > 1 and own._camera(s, mine, lay) == " THEN: ".join(told)  # beat by beat, nothing of the other scenes


def test_only_the_clip_that_was_looked_at_lands_in_the_folder_of_its_scene(monkeypatch, tmp_path):
    s, _ = _script(monkeypatch)
    film = tmp_path / "rain.mp4"
    film.write_bytes(b"film")
    found = [Candidate(source="Pixabay", id=str(i), kind="video", url="https://x/v.mp4", thumb="", width=1920, height=1080, duration=9,
                       author="Someone", page_url=f"https://x/{i}", license="Free", license_url="") for i in (1, 2)]
    monkeypatch.setattr(sources, "search_all", lambda *a, **k: found)
    monkeypatch.setattr(storyboard, "_download", lambda c: film)
    monkeypatch.setattr(matching, "picks", {"rain on stones": ""})
    assert broll.gather(s, (1920, 1080), [], lambda m: None) == []
    monkeypatch.setattr(matching, "picks", {"rain on stones": "Pixabay:2"})
    clips = broll.gather(s, (1920, 1080), [], lambda m: None)
    assert [c.url for c in clips] == ["https://x/2"]
    monkeypatch.setattr(deliver, "srt", lambda *a: None)
    plan = deliver.hand_over(tmp_path / "video-1", s, {"fps": 30, "width": 1920, "height": 1080, "words": [], "scenes": [], "durationInFrames": 30}, [], [], clips, film, "")
    file = clips[0].extra["file"]
    assert file.startswith("4 Real Clips/Scene 01/B-roll 1.") and (tmp_path / "video-1" / file).exists()
    assert ["4 Real Clips", "Scene 01"] in [b["path"] for b in plan["bins"]]
    text = (tmp_path / "video-1" / "publish.txt").read_text(encoding="utf-8")
    assert "Credits:" not in text and text.index("ONLY WHEN YOU USE") < text.index("https://x/2")
    assert publish.credits_lines(clips) and json.loads((tmp_path / "video-1" / "licenses.json").read_text(encoding="utf-8"))


def test_the_script_says_honestly_what_was_found(monkeypatch):
    s, _ = _script(monkeypatch)
    monkeypatch.setattr(matching, "picks", {"rain on stones": "Pixabay:2", "rain on stones" + matching.PAGE: "https://x/2", "river in forest": ""})
    tl = shooting.estimate(s)
    shots = [x for scene in shooting.to_dict(s, tl, shooting.layers(s, tl), False)["scenes"] for x in scene["shots"]]
    assert shots[0]["b-roll"]["look at it"] == "https://x/2" and shots[-1]["b-roll"]["use"] == "no fitting clip was found"


def test_a_scene_has_at_most_three_clips(monkeypatch):
    s, _ = _script(monkeypatch)
    rows = [{"scene": sc, "key": f"k{sc}{i}", "start": i, "end": i + 1, "voice": "w", "real": sc == 2 and i < 2, "drawn": "d", "text": "", "moves": "m"} for sc in (1, 2) for i in range(6)]
    names = [f"{r['scene']}.{i}" for i, r in enumerate(rows)]
    monkeypatch.setattr(llm, "ask_json", lambda *a, **k: {"shots": [{"shot": n, "see": "s", "camera": "c", "broll": f"clip {n}"} for n in names]})
    story.picture_story(s, rows, names)
    have = [sum(bool(p["broll"]) for p in s.options["pictures"] if p["scene"] == sc) for sc in (1, 2)]
    assert have == [3, 1]  # scene 2 has two real clips in the video already


def test_a_clip_chosen_for_another_moment_never_wins_here(monkeypatch):
    clip = {n: Candidate(source="Pixabay", id=str(n), kind="video", title="", author="", url="", page_url="", thumb="", license="", license_url="", width=1920, height=1080) for n in (1, 2, 3)}
    monkeypatch.setattr(matching, "picks", {"hammer on stone": "Pixabay:1", "hands at work": "Pixabay:3"})
    assert [c.id for c in matching.rank(list(clip.values()), "hands at work")] == ["3", "2", "1"]
    assert [c.id for c in matching.rank(list(clip.values()), "a new search")] == ["2", "1", "3"]
