from zam import editor

SCRIPT = """Salt of the Sea
2 scenes, about 12 seconds

[SCENE 1 | HOOK]  The First Drop   (0.0-6.6s)

Voice: Rain falls on the </script> rock.

Visual:
  1. 0.0-3.1s  "Rain falls"
     See:    A drop hits a rock.
     Camera: FROM THE TOP, slowly down.
  2. 3.1-6.6s  (pause)
     See:    It runs down.
     Camera: Along with the drop.

B-roll: 1. rain on stones
Sound: Rain

[SCENE 2 | ENDING]  The Sea   (6.6-12.0s)

Voice: And the sea stays salty.
"""


def test_the_editor_shows_every_line_of_the_script():
    d = editor.read(SCRIPT)
    assert d["title"] == "Salt of the Sea" and [s["title"] for s in d["scenes"]] == ["The First Drop", "The Sea"]
    assert [name for name, _ in d["scenes"][0]["more"]] == ["Shot 1, See", "Shot 1, Camera", "Shot 2, See", "Shot 2, Camera", "B-roll"]
    plain = editor.read("TITLE: Salt\n\n[SCENE 1 | HOOK]\nNarration: One.\n\n[YOUR TAKE]\nNarration: Two.\n[SCENE 3]\nNarration: Three.")
    assert plain["title"] == "Salt" and [(s["id"], s["voice"]) for s in plain["scenes"]] == [(1, "One."), (2, "Two."), (3, "Three.")]


def test_the_page_is_whole_and_no_text_breaks_out_of_it(tmp_path):
    page = editor.write(tmp_path, SCRIPT).read_text(encoding="utf-8")
    assert page.count("</script>") == 1 and "\\u003c/script>" in page and "__DATA__" not in page
    assert "<!DOCTYPE" not in editor.widget(SCRIPT)


def test_the_wanted_length_is_counted_in_words():
    assert [editor.seconds(x) for x in ("90", "1:30", "2 min", "45 seconds", "1.5m")] == [90, 90, 120, 45, 90]
    roman = "TITLE: T\n\n[SCENE 1]\nNarration: " + "pani girta hai " * 23
    assert editor.pace(roman) == editor.PACE and "fits" in editor.fits(roman, 30) and "write about 66 words" in editor.fits(roman, 60) and "cut about" in editor.fits(roman, 15)
    assert editor.pace("[SCENE 1]\nNarration: The light of the Sun is old and it is on the way to you.") == editor.PACE_EN
    assert '"goal":30' in editor.widget(roman, goal=30) and '"goal"' not in editor.widget(roman)


def test_the_size_is_chosen_in_the_card():
    draft = "TITLE: Rain\n\n[SCENE 1]\nNarration: Rain falls.\n"
    html = editor.widget(draft)
    assert "Choose the video size first" in html and '"format"' not in html
    assert '"format":"short"' in editor.widget(draft, size="short")
