"""The shooting script: no hole in time, every sound named, and the plan's words are found even when a word is said twice."""
import json

from zam import director, llm, script_writer, shooting, story

TEXT = """TITLE: Salt
[SCENE 1 | HOOK]
Narration: 1969 mein ek naya safar shuru hua tha dosto.
Visual: sun | 1969 | 1969@1969
Visual: own | A low row of stones stands on a plain. The last stone rises above all others. | Stones@safar, 1969@hua | safar
B-roll: old ruins@1969#Old Ruins

[SCENE 2]
Narration: Rain falls on the rocks and the rain takes the salt along.
B-roll: rain on rocks@Rain#Rain, river in forest@takes#River
Leads to: follow | the river runs on | Where to?

[SCENE 3 | ENDING]
Narration: Doctor, teacher aur farmer sab ek hi pani peete hain.
Visual: network | Water | Doctor@Doctor, Teacher@teacher, Farmer@farmer, Everyone@sab
B-roll: glass of water@pani#Water
"""


def test_every_frame_is_told_and_every_sound_has_its_time(tmp_path):
    s = script_writer.parse_formatted(TEXT, "ur")
    tl = shooting.estimate(s)
    rows = shooting.shots(s, tl, shooting.layers(s, tl))
    assert rows[0]["start"] == 0 and abs(rows[-1]["end"] - tl["durationInFrames"] / tl["fps"]) < 0.01
    assert all(abs(a["end"] - b["start"]) < 0.01 and a["end"] > a["start"] for a, b in zip(rows, rows[1:]))
    assert " ".join(r["voice"] for r in rows if r["voice"]) == " ".join(x.narration for x in s.scenes)
    assert all(r["see"] and r["camera"] and r["vfx"] for r in rows)
    own = [r for r in rows if "stone" in r["see"].lower() and "slab" not in r["see"]]
    assert own[0]["see"].startswith("A low row") and own[-1]["see"].startswith("The last stone")
    assert not any(r["sfx"] for r in rows)  # nothing was chosen, so it is silent
    told = json.loads(shooting.write(tmp_path, s).read_text(encoding="utf-8"))
    assert [x["scene"] for x in told["scenes"]] == [1, 2, 3] and "estimate" in told["times"]
    first = told["scenes"][0]["shots"][0]
    assert first["frames"].startswith("0 - ") and {"voice", "you see", "camera", "vfx", "sfx"} <= first.keys()


def test_a_word_said_twice_does_not_lose_the_shot():
    said = "Ek AI naya hai aur AI phir se seekhta hai".split()
    assert director._clear_word(said, 5, 0) == 6 and director._clear_word(said, 1, 0) == 1


MAP = {"line": "Rain carries salt from the rocks to the sea.", "life": "a journey: start -> road -> home", "thread": "one drop of water",
       "scenes": [{"id": i, "stage": f"Stage {i}", "means": "m", "before": "b", "after": "a", "silent": "Water moves on.",
                   "steps": [{"i": 0, "step": "rain falls", "inside": ["a drop hits a rock", "it runs down"]}, {"i": 3, "step": "the drop goes on", "inside": []}]} for i in (1, 2, 3)]}


def test_the_story_comes_before_the_pictures_and_a_stranger_after_them(monkeypatch):
    bare = "[SCENE 1]\nNarration: Barish pathron par girti hai aur behti hai.\n[SCENE 2]\nNarration: Darya namak ko saath le jata hai.\n[SCENE 3]\nNarration: Samandar mein namak hamesha rehta hai."
    s = script_writer.parse_formatted(bare, "ur")
    asked = []

    def answer(system, prompt, schema, effort=""):
        asked.append(prompt)
        if prompt.startswith("STORY MAP"):
            return MAP
        if prompt.startswith("SILENT TEST"):
            assert "Barish" not in prompt  # the stranger does not get the words
            return {"told": "", "scenes": [{"id": 2, "understood": "a river", "clear": "SILENT TEST 2" in prompt, "better": "show the salt going along"}]}
        return director.by_rules(s) | {"title": "", "description": "", "tags": []}
    monkeypatch.setattr(llm, "ask_json", answer)
    director.direct(s, log=lambda m: None, deep=True)
    assert [p.split()[0] for p in asked] == ["STORY", "Narration", "SILENT", "Narration", "SILENT"]
    assert "one drop of water" in asked[1] and "show the salt going along" in asked[3]
    assert s.scenes[1].bridge["stage"] == "Stage 2" and s.options["story"]["life"].startswith("a journey")
    again = script_writer.parse_formatted(director.to_text(s), "ur")  # the map survives copy and paste
    assert [x.bridge for x in again.scenes] == [x.bridge for x in s.scenes] and again.options["story"] == s.options["story"]
    chart = shooting.to_dict(s, tl := shooting.estimate(s), shooting.layers(s, tl), False)["story"]["flow chart"]
    assert "never the title of a scene" in story._SYSTEM
    assert shooting.to_dict(s, tl, shooting.layers(s, tl), False)["scenes"][0]["title"] == "Stage 1"
    assert chart["1. Stage 1"]["rain falls"] == ["a drop hits a rock", "it runs down"]


def test_one_hero_goes_through_every_scene(monkeypatch):
    s = script_writer.parse_formatted("[SCENE 1]\nNarration: Barish pathron par girti hai.\n[SCENE 2]\nNarration: Darya namak ko saath le jata hai.\n[SCENE 3]\nNarration: Samandar mein namak rehta hai.", "ur")
    tale = MAP | {"hero": "a walker in a blue coat who wants to see the sea", "scenes": [x | {"hero": f"He walks on, step {x['id']}."} for x in MAP["scenes"]]}
    assert "THE HERO, the same in every scene: a walker in a blue coat" in story.told(tale) and "He walks on, step 2." in story.told(tale)
    story.keep(s, tale)
    again = script_writer.parse_formatted(director.to_text(s), "ur")  # the hero survives copy and paste
    assert again.options["story"]["hero"].startswith("a walker") and again.scenes[2].bridge["hero"] == "He walks on, step 3."
    assert "hero" in story._SCHEMA["required"] and "ONE HERO" in director._SYSTEM


def test_the_hero_looks_the_same_in_every_scene(tmp_path, monkeypatch):
    from types import SimpleNamespace

    from zam import own
    monkeypatch.setattr(own.subprocess, "run", lambda *a, **k: SimpleNamespace(stdout="", stderr="", returncode=0))
    for n, coat in (("a", "#111111"), ("b", "#222222")):
        (tmp_path / f"{n}.tsx").write_text(f'import {{ Hero, type Wear }} from "../motion/hero";\nexport const SOUNDS = [];\nconst WEAR: Wear = {{ coat: "{coat}" }};\n', encoding="utf-8")
    assert "WEAR differs" in own._mistakes(["a", "b"], tmp_path)[0]
    assert own._mistakes(["a"], tmp_path) == []
