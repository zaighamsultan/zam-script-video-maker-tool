"""The ready prompts: one clip for each flight of the camera, all rules inside, and an answer that breaks them is written again."""
import copy
import json

from zam import deliver, llm, prompts, rules, script_writer, shooting

TEXT = """TITLE: Salt
[SCENE 1 | HOOK]
Narration: Purane pathar maidan mein khare hain aur barish hoti hai.
Visual: own | A row of stones stands on a plain. Rain falls on the last stone. | Stones@pathar, Rain@barish | khare

[SCENE 2]
Narration: Darya namak ko saath le jata hai.
B-roll: river in forest@Darya#River
"""
START = ("Near the lens, wet blades of grass bend in the wind. In the middle, a row of grey standing stones crosses the plain from left to right. "
         "Far behind, dark rain clouds hang under a real evening sky.")


def _answer(names, counts):
    return {"look": "Shot on 35mm film, warm low sunlight, natural colours of stone and water.",
            "things": [{"name": "StoneRow", "image": "Five grey standing stones, two metres high, covered in moss."}],
            "takes": [{"take": n, "uses": ["StoneRow"], "start": START, "camera": "Slow dolly in on a 35mm lens", "setting": "An open plain in the evening",
                       "moments": [{"action": f"Heavy rain drops hit the grey stone and run down, step {i}", "camera": "low beside the stone, slowly forward"} for i in range(c)], "end": "Water runs away from the last stone",
                       "sound": "Ambient noise: rain on grass. SFX: drops on stone."} for n, c in zip(names, counts)]}


def test_the_whole_film_can_be_made_from_the_prompts_alone(monkeypatch, tmp_path):
    s = script_writer.parse_formatted(TEXT, "ur")
    rows = shooting.shots(s, tl := shooting.estimate(s), shooting.layers(s, tl))
    groups = prompts.takes(rows)
    counts = [len(g["rows"]) for g in groups]
    assert len(groups) == 2 and sum(counts) == len(rows)  # the flight of scene 1 is one clip, the real clip another
    good = _answer(["1A", "2A"], counts)
    bad = copy.deepcopy(good)
    bad["takes"][0]["camera"] = "Static wide shot"
    bad["takes"][1]["start"] = START + " A neon sign glows, same as before."
    asked = []

    def answer(system, prompt, schema, effort=""):
        asked.append(prompt)
        return bad if len(asked) == 1 else good
    monkeypatch.setattr(llm, "ask_json", answer)
    prompts.ask(s, rows, shooting.numbers(rows))
    assert len(asked) == 2 and "Static" in asked[1] and "neon" in asked[1]  # sent back with the reasons
    told = json.loads(shooting.write(tmp_path, s).read_text(encoding="utf-8"))
    clip = told["scenes"][0]["ai prompts"][0]
    assert clip["video prompt"].startswith("The clip opens on this picture: Near the lens") and "[00:00-00:0" in clip["video prompt"]
    assert "Camera: low beside the stone, slowly forward." in clip["video prompt"]  # every moment says where the camera is
    assert clip["generate"].endswith("16:9") and "Shot on 35mm film" in clip["start image"]
    text = (tmp_path / deliver.SCRIPT / prompts.FILE).read_text(encoding="utf-8")
    assert all(rule in text for rule in rules.book()["groups"]["film"]["rules"]) and "MASTER PROMPT" in text
    assert "CLIP 1A" in text and "CLIP 2A" in text and "[StoneRow]" in text


def test_a_shot_from_the_top_is_from_the_top_in_the_prompt_too():
    a = _answer(["1A"], [2])
    assert not prompts.faults(a, {"1A": 2}, {"1A": ["Low at the stone.", "Slowly closer."]})
    assert any("FROM THE TOP" in x for x in prompts.faults(a, {"1A": 2}, {"1A": ["Low at the stone.", "Rises, all stones FROM THE TOP."]}))
    a["takes"][0]["moments"][1]["camera"] = "rises to a high overhead shot looking steeply down"
    assert not prompts.faults(a, {"1A": 2}, {"1A": ["Low at the stone.", "Rises, all stones FROM THE TOP."]})


def test_the_seconds_fit_a_clip_that_can_be_made():
    def rows(*ends):
        return [{"start": a, "end": b} for a, b in zip((10.0, *ends), ends)]
    assert prompts._seconds(rows(10.8, 11.6, 12.2, 13.0)) == (4, [0, 1, 2, 3, 4])  # four quick moments still have a second each
    assert prompts._seconds(rows(11.1, 12.1, 13.4)) == (4, [0, 1, 2, 4])
    assert prompts._seconds(rows(14.6)) == (6, [0, 6])
    assert prompts._seconds(rows(10.8, 11.6, 12.2, 14.0)) == (6, [0, 1, 2, 3, 6])  # the last look needs its time: the next longer clip
    assert [len(p) for p in prompts._parts(rows(13.9, 18.5))] == [1, 1] and [len(p) for p in prompts._parts(rows(13.0, 17.9))] == [2]


def test_clips_of_the_user_are_kept_and_land_in_davinci(tmp_path):
    s = script_writer.parse_formatted(TEXT, "ur")
    final, mine = tmp_path / "f.mp4", tmp_path / "video-1" / deliver.AI_CLIPS / "Scene 01" / "1A.mp4"
    mine.parent.mkdir(parents=True)
    (tmp_path / "video-1" / deliver.CAPTIONS).mkdir()
    final.write_bytes(b"x"), mine.write_bytes(b"x")
    real, deliver.srt = deliver.srt, lambda *a: None
    try:
        plan = deliver.hand_over(tmp_path / "video-1", s, {"fps": 30, "width": 1920, "height": 1080, "words": [], "scenes": [], "durationInFrames": 30}, [], [], [], final, "")
    finally:
        deliver.srt = real
    assert mine.exists() and {"path": [deliver.AI_CLIPS, "Scene 01"], "files": [str(mine)]} in plan["bins"]
