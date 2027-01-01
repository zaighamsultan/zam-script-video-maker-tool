"""A reference video: its words are read with their times, and no video is made from them."""
import json

import pytest

from zam import editor, reference

TEXT = "The river rose in one night and nobody in the small town was ready for it. The bridge fell first, then the mill behind it."


@pytest.fixture
def known(tmp_path, monkeypatch):
    monkeypatch.setattr(reference.config, "WORK_DIR", tmp_path)
    (reference.shelf() / "a.json").write_text(json.dumps({"segments": [[0, TEXT[:60]], [5, TEXT[60:]]]}), encoding="utf-8")


def test_captions_of_every_kind_are_read():
    j = json.dumps({"events": [{"tStartMs": 1500, "segs": [{"utf8": "Hello "}, {"utf8": "there"}]}, {"tStartMs": 2000, "segs": [{"utf8": "[Music]"}]}]})
    assert reference.parse(j) == [(1.5, "Hello there")]
    vtt = "WEBVTT\nKind: captions\n\n00:00:01.000 --> 00:00:03.000\nHello <c>there</c>\n\n00:01:03.500 --> 00:01:05.000\nHello there\nagain\n"
    assert reference.parse(vtt) == [(1.0, "Hello there"), (63.5, "again")]
    assert reference.parse("1\n00:00:02,000 --> 00:00:03,000\nOne\n") == [(2.0, "One")]


def test_paragraphs_keep_their_time():
    b = reference.blocks([(i * 2.0, "five words are in here.") for i in range(20)])
    assert b[0]["at"] == 0 and b[1]["at"] == 10.0 and len(b) == 4 and reference.clock(3725) == "1:02:05" and reference.clock(65) == "1:05"


def test_a_copied_script_is_noticed_and_a_new_one_is_not(known):
    share, same = reference.close(f"[SCENE 1]\nNarration: {TEXT}\n")
    assert share > 0.9 and len(same) == 2
    assert reference.close("[SCENE 1]\nNarration: One night was enough. In the morning the town had no bridge, and the river stood in the mill.\n") == (0, [])


def test_a_copy_in_other_letters_is_noticed(known):
    urdu = "پانی کا ایک قطرہ پتھر کا کچھ نہیں بگاڑ سکتا، مگر وہی قطرہ ہزاروں سال گرتا رہے تو پتھر میں گڑھا بن جاتا ہے۔"
    (reference.shelf() / "b.json").write_text(json.dumps({"from": "file", "segments": [[0, urdu]]}), encoding="utf-8")
    roman = "Narration: Pani ka ek qatra, patthar ka kuch nahi bigaar sakta. Magar wohi qatra hazaron saal girta rahe, to patthar mein gaddha ban jata hai."
    assert reference.close(roman)[0] > 0.5 and reference.close(roman, own=True) == (0, [])
    assert reference.close("Narration: Chattan sakht thi. Barish naram thi. Phir bhi jeet barish ki hui, kyun ke woh ruki nahi.")[0] == 0


def test_what_is_neither_link_nor_film_says_so(known, tmp_path):
    with pytest.raises(RuntimeError, match="neither a link nor a file"):
        reference.read("nothing here")


def test_the_reference_stands_above_and_is_only_text():
    html = editor.widget("TITLE: New\n\n[SCENE 1]\nNarration: One.\n", "TITLE: Old\n\n[0:07] It </script> rained.\n\nThen sun.")
    d = json.loads(html.split("const D=")[1].split(";\n")[0])
    assert d["beside"] == {"title": "Old", "parts": [["0:07", "It </script> rained."], ["", "Then sun."]]} and d["draft"] and html.count("</script>") == 1
    assert len(editor.beside("word " * 90 + "\n\n" + "more " * 90 + "\n\nend", 100)["parts"]) == 3
    assert "beside" not in json.loads(editor.widget("TITLE: N\n\n[SCENE 1]\nNarration: One.\n").split("const D=")[1].split(";\n")[0])
