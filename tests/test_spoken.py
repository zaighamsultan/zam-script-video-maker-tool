"""آواز: عدد انگریزی میں، انگریزی لفظ بغیر ترجمے کے، اور بننے کے بعد سن کر جانچ۔"""
import json
from pathlib import Path

import pytest

from zam import hearing, llm, pipeline, spoken
from zam.models import Scene, SceneAudio, Script, Word


@pytest.mark.parametrize("token, meaning, sound", [
    ("century", "صدی", "سینچری"), ("scientist,", "سائنسدان،", "سائنٹسٹ،"), ("lawyer", "وکیل", "لائر"), ("craftsman", "کاریگر", "کرافٹس مین"),
    ("water", "پانی", "واٹر"), ("percent", "فیصد", "پرسنٹ"), ("history", "تاریخ", "ہسٹری")])
def test_a_translated_word_is_noticed(token, meaning, sound):
    assert spoken.translated(token, meaning) and not spoken.translated(token, sound)


def test_roman_urdu_words_are_not_taken_for_translations():
    pairs = "bada بڑا larka لڑکا khwab خواب zindagi زندگی pakadna پکڑنا tasveerein تصویریں darakht درخت hai ہے ghar گھر chahiye چاہیے nokriyon نوکریوں"
    p = pairs.split()
    assert not any(spoken.translated(t, s) for t, s in zip(p[::2], p[1::2]))


def test_translated_words_get_their_sound_back(monkeypatch):
    scenes = {"1": {"text": "19th century ka lawyer.", "speak": ["نائنٹینتھ", "صدی", "کا", "وکیل۔"], "roman": []}}
    monkeypatch.setattr(llm, "ask_json", lambda *a, **k: {"words": [{"i": 0, "sound": "سینچری"}, {"i": 1, "sound": "وکیل"}]})
    spoken.keep_words(scenes, lambda m: None)
    # دوسرا لفظ AI نے پھر ترجمہ کر دیا: تو وہ ویسا ہی جائے جیسا لکھا تھا
    assert scenes["1"]["speak"] == ["نائنٹینتھ", "سینچری", "کا", "lawyer۔"]


def _voice(i, *words):
    return SceneAudio(i, Path("x.mp3"), 3.0, [Word(w, k * 0.6, k * 0.6 + 0.5) for k, w in enumerate(words)])


def _listener(monkeypatch, answers):
    """answers: scene → what is heard the first and the second time."""
    left = {k: list(v) for k, v in answers.items()}
    monkeypatch.setattr(hearing, "_cut", lambda v, *a: str(v.scene_id).encode())
    monkeypatch.setattr(hearing, "_listen", lambda sound: left[int(sound)].pop(0))
    return left


def test_an_unclear_number_is_spoken_once_more(monkeypatch):
    voices = [_voice(1, "8", "minute"), _voice(2, "koi", "number", "nahi"), _voice(5, "1956", "mein"), _voice(7, "50%")]
    _listener(monkeypatch, {1: ["Eight minutes", "Eat minute.", *["Eight minutes."] * 3], 5: ["1956 man"] * 3, 7: ["fifty percent"] * 3})
    monkeypatch.setattr(hearing, "ThreadPoolExecutor", lambda n: __import__("concurrent.futures").futures.ThreadPoolExecutor(1))
    made, said = [], []
    out = hearing.check(voices, lambda i: made.append(i) or _voice(i, "8", "new"), said.append)
    assert made == [1] and list(out) == [1] and out[1].words[1].text == "new" and len(said) == 1


def test_a_new_recording_that_is_no_better_is_not_taken(monkeypatch):
    _listener(monkeypatch, {1: ["eat"] * 6})
    said = []
    assert hearing.check([_voice(1, "8")], lambda i: _voice(i, "8"), said.append) == {}
    assert len(said) == 2 and "still not clear (scene 1: 8)" in said[1]


def test_a_number_is_heard_with_the_word_beside_it():
    v = _voice(1, "woh", "8", "minute", "2027.", "Phir")
    assert hearing._with_neighbour(v, 1)[1:] == ("8", v.words[1].start, v.words[2].end)
    assert hearing._with_neighbour(v, 3)[1:] == ("2027.", v.words[2].start, v.words[3].end)  # not across the end of a sentence


@pytest.mark.parametrize("shown, heard, same", [("8", "Eight.", True), ("8", "ate", True), ("8", "Eat.", False), ("8", "", False), ("10", "teen", False), ("8", "Eighteen", False), ("8", "eight minutes", True),
    ("2027", "Two thousand twenty-seven.", True), ("2027", "2027", True), ("2027", "do hazaar sattaees", False), ("50%", "50 percent", True), ("1956,", "Nineteen fifty-six", True)])
def test_what_counts_as_the_same_number(shown, heard, same):
    assert hearing.same_number(shown, heard) is same


def test_no_number_means_no_question(monkeypatch):
    monkeypatch.setattr(hearing, "_listen", lambda *a: 1 / 0)
    assert hearing.unclear_numbers([_voice(1, "koi", "number", "nahi")]) == {}


def test_hearing_never_stops_a_video(monkeypatch):
    def broken(*a):
        raise hearing.requests.ConnectionError("x")
    monkeypatch.setattr(hearing, "_cut", lambda *a: b"wav")
    monkeypatch.setattr(hearing, "_listen", broken)
    assert hearing.unclear_numbers([_voice(1, "2027")]) == {}


def test_voices_are_checked_once_and_then_kept(tmp_path, monkeypatch):
    s = Script("t", "ur", "", "", [], [Scene(1, "hook", "2027 tak", "", []), Scene(2, "ending", "bas itna", "", [])], options={"caption_script": "roman"})
    (tmp_path / "readings.json").write_text(json.dumps({"scenes": {
        "1": {"text": "2027 tak", "speak": ["two thousand twenty seven", "تک"], "roman": ["2027", "tak"]},
        "2": {"text": "bas itna", "speak": ["بس", "اتنا"], "roman": ["bas", "itna"]}}, "labels_en": {}}, ensure_ascii=False), encoding="utf-8")
    sent, checked, way = [], [], []

    def voice(scene, folder, voice_id, language, text, steady=False):
        sent.append(text)
        way.append(steady)
        (folder / f"voice_{scene.id:02d}.mp3").write_bytes(b"x")
        return SceneAudio(scene.id, folder / f"voice_{scene.id:02d}.mp3", 2.0, [Word(w, i * 0.3, i * 0.3 + 0.2) for i, w in enumerate(text.split())])
    monkeypatch.setattr(pipeline.voice, "elevenlabs_voice", voice)
    monkeypatch.setattr(pipeline.config, "elevenlabs_model", lambda lang: "m")
    monkeypatch.setattr(hearing, "unclear_numbers", lambda v: checked.append([x.scene_id for x in v]) or ({1: ["2027"]} if len(checked) == 1 else {}))
    pr = pipeline.Progress(log=lambda m: None)
    first = pipeline.make_voices(s, tmp_path, False, pr)
    assert sent == ["ٹو تھاؤزنڈ ٹوئنٹی سیون تک", "بس اتنا", "ٹو تھاؤزنڈ ٹوئنٹی سیون تک"]  # پرانی reading بھی درست ہوئی؛ سین 1 دوبارہ
    assert [w.text for w in first[0].words] == ["2027", "tak"]
    pipeline.make_voices(s, tmp_path, False, pr)
    assert way == [False, False, True] and list((tmp_path / "audio").glob("*_steady.mp3"))
    assert len(sent) == 3 and checked == [[1, 2], [1]]  # دوسری بار نہ credits، نہ جانچ


def test_a_word_said_right_never_costs_new_credits():
    """machine → مشین درست ہے؛ اسے ترجمہ سمجھا تو آواز بلاوجہ دوبارہ بنے گی۔"""
    for t, s in [("machine", "مشین"), ("chef", "شیف"), ("phail", "پھیل"), ("photo", "فوٹو"), ("exponential", "ایکسپونینشل"), ("sambhal", "سنبھال"), ("bant", "بٹ")]:
        assert not spoken.translated(t, s), (t, s)


def test_a_number_has_one_clear_spelling():
    """"ایٹ" is heard as "eat", "ٹین" as "teen": measured on the voices of a real video."""
    from zam.numbers_en import english_numbers
    ur = lambda text: " ".join(english_numbers(text.split(), ["میں" if t.isalpha() else t for t in text.split()]))  # noqa: E731
    assert ur("8 minute") == "اَیٹ میں" and ur("10 log") == "ٹَین میں" and ur("18 saal 80%") == "اَیٹین میں اَیٹی پرسنٹ"
    assert ur("Eight minute") == "اَیٹ میں" and ur("ten, log") == "ٹَین، میں"      # written out in the script
    assert ur("to second eat") == "میں میں میں"                                  # these can be other words: left alone
    assert english_numbers(["eight", "minutes"], ["eight", "minutes"]) == ["eight", "minutes"]


def test_the_voice_rules_reach_the_one_who_writes_the_sounds():
    from zam import rules
    assert "never eat" in rules.text("voice") and "اَیٹ" in spoken._SYSTEM
    guide = (Path(rules.__file__).parents[2] / "references" / "writing.md").read_text(encoding="utf-8")
    assert "Write for the ear" in guide


def test_a_new_recording_of_the_same_words_makes_a_new_video(tmp_path):
    a, b = tmp_path / "a.mp3", tmp_path / "b.mp3"
    a.write_bytes(b"eat"), b.write_bytes(b"eight")
    words = [Word("8", 0.0, 0.2)]
    one = pipeline.heard_too("fp", [SceneAudio(1, a, 1.0, words)])
    assert one == pipeline.heard_too("fp", [SceneAudio(1, a, 1.0, words)])
    assert one != pipeline.heard_too("fp", [SceneAudio(1, b, 1.0, words)]) and one != pipeline.heard_too("fp", [SceneAudio(1, a, 1.0, [Word("8", 0.1, 0.2)])])
