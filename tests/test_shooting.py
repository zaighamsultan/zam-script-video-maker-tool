"""The shooting script: no hole in time, every sound named, and the plan's words are found even when a word is said twice."""
from zam import auto, director, script_writer, shooting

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
    assert any(name == "Wind gust" for r in rows if r["scene"] == 2 for _, name in r["sfx"])  # real clips are not silent at the join
    text = shooting.write(tmp_path, s).read_text(encoding="utf-8")
    assert "frames 0 to" in text and "**SFX:**" in text and "estimate" in text


def test_a_word_said_twice_does_not_lose_the_shot():
    said = "Ek AI naya hai aur AI phir se seekhta hai".split()
    assert director._clear_word(said, 5, 0) == 6 and director._clear_word(said, 1, 0) == 1


def test_a_join_with_its_own_sound_gets_no_second_one():
    s = script_writer.parse_formatted(TEXT, "ur")
    laid = [{"type": "sfx", "anchorScene": 2, "offset": 0.1}]
    assert [o["anchorScene"] for o in auto.join_layers(s, {}, laid)] == [3]
