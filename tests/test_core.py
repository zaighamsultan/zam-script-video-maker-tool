"""تیز unit tests (FFmpeg یا API کے بغیر)۔ چلائیں: python -m pytest"""
from zam import script_writer, voice


def test_parse_formatted_script_english_and_urdu():
    text = """TITLE: Why do cats purr?
[SCENE 1 | HOOK]
Narration: Your cat purrs, but not only when it is happy.
On screen: Why cats purr
B-roll: cat purring closeup, cat sleeping on sofa
[SCENE 2]
Narration: Purring may help bones heal.
It is a low, steady vibration.
B-roll: veterinarian cat, cat x-ray
[YOUR TAKE]
Narration: I think it is their way of saying thanks.
[SCENE 4 | ENDING]
Narration: Follow for more cat facts.
"""
    s = script_writer.parse_formatted(text, "en")
    assert s.title == "Why do cats purr?" and len(s.scenes) == 4
    assert [x.section for x in s.scenes] == ["hook", "body", "your_take", "ending"]
    assert s.scenes[0].broll_keywords == ["cat purring closeup", "cat sleeping on sofa"]
    assert s.scenes[1].narration == "Purring may help bones heal. It is a low, steady vibration."
    assert s.scenes[0].on_screen_text == "Why cats purr"

    ur = """عنوان: بلیاں کیوں غرغراتی ہیں؟
[سین 1]
آواز: آپ کی بلی صرف خوشی میں نہیں غرغراتی۔
بی رول: cat purring, cat close up
[میری رائے]
آواز: میرے خیال میں یہ شکریہ کہنے کا طریقہ ہے۔
"""
    s = script_writer.parse_formatted(ur, "ur")
    assert s.title.startswith("بلیاں") and [x.section for x in s.scenes] == ["hook", "your_take"]
    assert s.scenes[0].broll_keywords == ["cat purring", "cat close up"]

    assert script_writer.parse_formatted("Just a plain paragraph. Another sentence.", "en") is None

    s = script_writer.parse_formatted("""[SCENE 1]
Narration: On 25 June 2003 something odd happened.
Date: 25 June 2003 | Tennessee, USA
Stat: 73% | of players
[SCENE 2]
Narration: Researchers checked.
Headline: Study finds no link | Oxford study, 2019
[SCENE 3]
آواز: اختتام
تاریخ: 2003
""", "en")
    assert s.scenes[0].cards == [{"kind": "date", "text": "25 June 2003", "sub": "Tennessee, USA"},
                                 {"kind": "stat", "text": "73%", "sub": "of players"}]
    assert s.scenes[1].cards[0]["kind"] == "headline" and s.scenes[2].cards[0] == {"kind": "date", "text": "2003", "sub": ""}


def test_words_from_alignment():
    chars = list("hi you")
    starts = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5]
    ends = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]
    words = voice.words_from_alignment(chars, starts, ends)
    assert [(w.text, w.start, w.end) for w in words] == [("hi", 0.0, 0.2), ("you", 0.3, 0.6)]


def test_estimate_words_covers_duration_in_order():
    words = voice.estimate_words("a bb ccc", 3.0)
    assert len(words) == 3
    assert words[0].start >= 0 and words[-1].end <= 3.0
    assert all(a.end <= b.start + 1e-6 for a, b in zip(words, words[1:]))


def test_pixabay_pick_smallest_file_that_fills_frame():
    from zam import sources
    hit = {"videos": {
        "large": {"url": "L", "width": 3840, "height": 2160},
        "medium": {"url": "M", "width": 1920, "height": 1080},
        "small": {"url": "S", "width": 1280, "height": 720},
        "tiny": {"url": "", "width": 0, "height": 0},
    }}
    assert sources._pixabay_file(hit, 1920)["url"] == "M"
    # کوئی فائل اتنی بڑی نہ ہو تو سب سے بڑی لیں
    hit["videos"].pop("large")
    hit["videos"].pop("medium")
    assert sources._pixabay_file(hit, 1920)["url"] == "S"
    # بہت بھاری فائل کبھی نہ چنیں
    hit["videos"]["small"]["size"] = sources.MAX_BYTES + 1
    assert sources._pixabay_file(hit, 1920) is None


def test_progress_counts_running_step_as_unfinished():
    from zam.pipeline import Progress
    seen = []
    p = Progress(log=lambda m: None, on_percent=seen.append)
    p.total = 4
    for _ in range(4):
        p.step("x")
    assert seen == [0, 25, 50, 75]  # آخری قدم چل رہا ہے، 100 نہیں
    p.finish()
    assert p.percent == 100


def test_visual_line_becomes_motion():
    from zam.script_writer import parse_formatted
    s = parse_formatted("[SCENE 1 | HOOK]\nNarration: First fire, then the wheel.\n"
                        "Visual: history | 2027 | Fire, The wheel@wheel | first\n"
                        "[SCENE 2]\nNarration: Nothing special.\nVisual: spaceship | x | y\n", "en")
    assert s.scenes[0].motion == {"kind": "history", "text": "2027", "start": "first", "items": [
        {"label": "Fire", "word": "Fire"}, {"label": "The wheel", "word": "wheel"}]}
    assert s.scenes[1].motion is None  # انجان قسم: بی رول
