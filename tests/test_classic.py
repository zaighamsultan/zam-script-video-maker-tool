"""کلاسک انداز: تلفظ، Roman Urdu captions، gallery/tv کی تصاویر، قدرتی آوازیں، اور copy والا prompt۔"""

import pytest

from zam import auto, llm, motion_media, nature, numbers_en, pipeline, publish, sfx, sources, spoken
from zam.models import Asset, Scene, Script, Word
from zam.script_writer import parse_formatted


def test_years_are_said_the_natural_way():
    assert numbers_en.year_words(2027) == "two thousand twenty seven"
    assert numbers_en.year_words(2000) == "two thousand"
    assert numbers_en.year_words(1947) == "nineteen forty seven"
    assert numbers_en.year_words(1905) == "nineteen oh five"
    assert numbers_en.year_words(1900) == "nineteen hundred"


@pytest.mark.parametrize("written, said", [
    ("2027 tak", "two thousand twenty seven tak"), ("1956 mein", "nineteen fifty six mein"), ("19th century", "nineteenth century"),
    ("50% log", "fifty percent log"), ("3.5 guna", "three point five guna"), ("10,000 rupay", "ten thousand rupay"),
    ("1250 rupay", "one thousand two hundred fifty rupay"), ("$5 billion ka", "five billion dollars ka"), ("5 + 5 = 10", "five plus five equals ten"),
    ("100x behtar", "one hundred times behtar"), ("GPT-4 aur 5G", "GPT four aur five G"), ("۲۰۲۷ تک", "ٹو تھاؤزنڈ ٹوئنٹی سیون تک"),
    ("do hazaar saal", "do hazaar saal"),  # user نے لفظوں میں لکھا: ویسا ہی
])
def test_every_number_is_said_in_english(written, said):
    t = written.split()
    assert " ".join(numbers_en.english_numbers(t, t)) == said


def test_in_an_urdu_sentence_the_english_sound_is_written_in_urdu_letters():
    """Latin حروف میں "two thousand" بھیجیں تو آواز اسے "do hazaar" بنا دیتی ہے۔"""
    say = numbers_en.english_numbers("2027 mein 50% AI".split(), ["دو ہزار ستائیس", "میں", "پچاس فیصد", "اے آئی"])
    assert say == ["ٹو تھاؤزنڈ ٹوئنٹی سیون", "میں", "ففٹی پرسنٹ", "اے آئی"]
    for n in [*range(0, 130), 999, 1500, 12_345, 7_000_000, 3_000_000_000]:
        out = numbers_en.english_numbers([str(n), "log"], [str(n), "لوگ"])[0]
        assert not any(c.isascii() and c.isalnum() for c in out), (n, out)


def test_captions_keep_one_word_while_voice_says_four():
    tokens, speak, roman = ["2027", "اے", "آئی۔"], ["ٹو تھاؤزنڈ ٹوئنٹی سیون", "اے", "آئی۔"], ["2027", "A", "I."]
    heard = [Word(w, i * 1.0, i + 0.9) for i, w in enumerate("ٹو تھاؤزنڈ ٹوئنٹی سیون اے آئی۔".split())]
    out = spoken.display_words(heard, tokens, speak, roman)
    assert [(w.text, w.start, w.end) for w in out] == [("2027", 0.0, 3.9), ("AI.", 4.0, 5.9)]
    assert out[0].raw == "2027" and out[1].raw == "اے"
    assert spoken.display_words(heard, tokens, tokens, tokens) is heard


def urdu_script(**options):
    return Script("راز", "ur", "h", "d", [], [Scene(1, "hook", "2027 میں نوکریاں", "نوکریاں", [])], options=options)


def test_readings_are_asked_once_and_survive_ai_failure(tmp_path, monkeypatch):
    calls = []

    def fake(system, prompt, schema, effort="high", use=None):
        calls.append(prompt)
        return {"scenes": [{"id": 1, "words": [{"i": 0, "speak": "دو ہزار", "roman": "2027"}, {"i": 2, "speak": "نوکریاں", "roman": "naukriyan"}]}],
                "labels": [{"i": 0, "roman": "The Secret"}]}
    monkeypatch.setattr(llm, "ask_json", fake)
    s = urdu_script(caption_script="roman")
    r = spoken.ensure(s, tmp_path, False)
    assert r["scenes"]["1"] == {"text": s.scenes[0].narration, "speak": ["ٹو تھاؤزنڈ ٹوئنٹی سیون", "میں", "نوکریاں"], "roman": ["2027", "میں", "naukriyan"]}
    # اسکرین کے labels انگریزی میں: عام لفظ لغت سے، باقی AI کے ترجمے سے
    assert r["labels"] == {"نوکریاں": "Jobs", "راز": "The Secret"}
    spoken.ensure(s, tmp_path, False)
    assert len(calls) == 1
    # پرانے پراجیکٹ (option نہیں) اور demo کو نہ چھیڑیں: آواز دوبارہ نہ بنے
    assert spoken.ensure(urdu_script(), tmp_path, False) == {} == spoken.ensure(s, tmp_path, True)

    def broken(*a, **k):
        raise llm.LLMError("x")
    monkeypatch.setattr(llm, "ask_json", broken)
    # AI بند ہو تب بھی عام label انگریزی میں ملے، اور پرانا کام ضائع نہ ہو
    s.scenes[0].on_screen_text = "نوکریاں!"
    s.scenes[0].cards = [{"kind": "stat", "text": "نیا لفظ", "sub": ""}]
    kept = spoken.ensure(s, tmp_path, False)
    assert kept["scenes"] == r["scenes"] and kept["labels"]["نوکریاں!"] == "Jobs" and kept["labels"]["راز"] == "The Secret"
    s.scenes[0].narration = "2027 آ گیا"
    assert spoken.ensure(s, tmp_path, False)["scenes"]["1"]["speak"][0] == "ٹو تھاؤزنڈ ٹوئنٹی سیون"


def test_new_roman_words_refresh_the_timeline(tmp_path):
    s = urdu_script(caption_script="roman")
    before = pipeline.fingerprint(tmp_path, s, True)
    (tmp_path / "readings.json").write_text("{}", encoding="utf-8")
    assert pipeline.fingerprint(tmp_path, s, True) != before


def test_roman_captions_still_find_urdu_words_and_labels():
    words = [{"text": "naukriyan", "raw": "نوکریاں", "start": 1.0, "end": 1.5}, {"text": "duniya", "raw": "دنیا", "start": 2.0, "end": 2.5}]
    tl = {"fps": 30, "labels": {"نوکریاں": "Naukriyan"}, "scenes": [{"id": 1, "from": 0, "durationInFrames": 120, "words": words,
          "motionMedia": [{"src": "pic_01_0.mp4", "kind": "video"}, None]}]}
    m = {"kind": "tv", "text": "", "start": "", "items": [{"label": "نوکریاں", "word": "نوکریاں"}, {"label": "World", "word": "duniya"}]}
    top = auto.motion_layers(Script("t", "ur", "", "", [], [Scene(1, "hook", "x", "", [], [], m)]), tl)[0]
    assert top["items"] == [{"label": "Naukriyan", "at": 1.0, "src": "pic_01_0.mp4", "mediaKind": "video"}, {"label": "World", "at": 2.0}]


def test_script_lines_for_pictures_and_sounds():
    s = parse_formatted("[SCENE 1]\nNarration: Doctors and all.\nVisual: gallery | AI | Doctors@Doctors#old doctor portrait, All@all\n"
                        "Sound: thunder@all, robot@x\n[SCENE 2]\nNarration: End.\n", "en")
    assert s.scenes[0].motion["items"] == [{"label": "Doctors", "word": "Doctors", "image": "old doctor portrait"}, {"label": "All", "word": "all"}]
    assert s.scenes[0].sounds == [{"name": "thunder", "word": "all"}]


def test_only_the_first_item_gets_the_sky_or_the_view(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(motion_media, "candidates", lambda q, v, log=print: calls.append(q) or [])
    items = [{"label": "100 years", "word": "a", "image": "city timelapse"}, {"label": "10 years", "word": "b"}]
    assert motion_media.prepare(1, {"kind": "window", "items": items}, tmp_path, 5.0)[0] == [None, None]
    motion_media.prepare(2, {"kind": "monument", "items": [{"label": "2027", "word": "x"}]}, tmp_path, 5.0)
    assert calls == ["city timelapse", motion_media.BACKDROP["monument"]]


def test_gallery_prints_are_real_photos_and_are_reused(tmp_path, monkeypatch):
    from PIL import Image
    photo = tmp_path / "photo.png"
    Image.linear_gradient("L").resize((640, 480)).convert("RGB").save(photo)
    c = sources.Candidate("Unsplash", "1", "image", "t", "u", 1, 1, "Ali", "page", "Unsplash License", "lic")
    calls = []
    monkeypatch.setattr(motion_media, "candidates", lambda q, v, log=print: calls.append(q) or [c])
    monkeypatch.setattr(motion_media, "_fetch", lambda c: photo)
    m = {"kind": "gallery", "items": [{"label": "ڈاکٹر", "word": "a", "image": "doctor"}, {"label": "سب", "word": "b"}]}
    for _ in range(2):
        files, assets = motion_media.prepare(3, m, tmp_path, 5.0)
        assert files == [{"src": "pic_03_0.jpg", "kind": "image"}, None]
        assert assets[0].author == "Ali" and assets[0].extra["edited"] == "cropped, warm tone"
    assert calls == ["doctor"]
    with Image.open(tmp_path / "pic_03_0.jpg") as im:
        assert im.size == motion_media.PRINT


def test_only_real_names_go_to_wikipedia():
    assert motion_media.is_name("Geoffrey Hinton") and motion_media.is_name("Moon Landing")
    assert not motion_media.is_name("factory workers") and not motion_media.is_name("Factory")


def test_wikipedia_never_returns_someone_else(monkeypatch):
    page = {"pageid": 1, "index": 1, "title": "Yann LeCun", "pageimage": "x.jpg"}
    monkeypatch.setattr(sources, "_get", lambda *a, **k: {"query": {"pages": {"1": page}}})
    assert sources.search_wikipedia("Geoffrey Hinton") == []


@pytest.mark.parametrize("name", list(nature.SYNTH))
def test_natural_sounds_are_clean(name, tmp_path):
    import wave

    import numpy as np
    out = tmp_path / "a.wav"
    nature.write_synth(name, out)
    with wave.open(str(out)) as f:
        x = np.frombuffer(f.readframes(f.getnframes()), "<i2").astype(float) / 32768
    if name.startswith("amb_"):  # loop: آخر سے شروع تک چھلانگ عام لہر سے بڑی نہ ہو
        left = x[::2]
        assert abs(x).max() < 0.5 and abs(left[0] - left[-1]) <= abs(np.diff(left)).max()
    else:
        assert 0.7 < abs(x).max() < 0.95 and abs(x[-40:]).max() < 0.02  # نہ پھٹے، نہ آخر میں ٹک ہو


def test_wikimedia_is_left_alone_after_it_says_too_many(tmp_path, monkeypatch):
    calls = []

    class Busy:
        status_code = 429

        def raise_for_status(self):
            raise RuntimeError("429")
    monkeypatch.setattr(nature, "_blocked_until", 0.0)
    monkeypatch.setattr(sources, "wikimedia_file", lambda t: {"url": "u"})
    monkeypatch.setattr(nature.requests, "get", lambda *a, **k: calls.append(1) or Busy())
    for _ in range(3):
        with pytest.raises(RuntimeError):
            nature.fetch_real("dog", tmp_path / "dog.wav")
    assert len(calls) == 1


def test_every_automatic_sound_exists():
    names = {s["name"] for s in sfx.listing()}
    used = {n for pair in auto.MOTION_SFX.values() for n in pair} | {n for v in auto.CARD_SFX.values() for n in v}
    assert used <= names and set(auto.MOTION_SFX) == set(__import__("zam.script_writer", fromlist=["x"]).MOTION_KINDS)


def test_photo_and_sound_credits_carry_the_license():
    lines = publish.credits_lines([Asset(1, "image", "Wikimedia Commons", "t", "Ramsey", "url", "CC BY-SA 4.0", "l")])
    assert "Ramsey" in lines[0] and "CC BY-SA 4.0" in lines[0]


def test_cartoon_stock_is_skipped_unless_asked_for():
    from zam import sources
    assert sources.is_drawn("students, books, illustration, animation", "person learning laptop")
    assert not sources.is_drawn("student, classroom, desk", "person learning laptop")
    assert not sources.is_drawn("dna, animation", "dna animation")


def test_script_pasted_in_the_opinion_box_goes_back_to_the_script():
    part = "[SCENE 6 | ENDING]\nNarration: Namaskar dosto."
    assert auto.sort_your_take("[SCENE 1]\nNarration: Aag.", part) == (f"[SCENE 1]\nNarration: Aag.\n\n{part}", "")
    assert auto.sort_your_take("x", "z") == ("x", "")
    assert auto.sort_your_take("x", " Mere khayal mein seekhna zaroori hai. ") == ("x", "Mere khayal mein seekhna zaroori hai.")
