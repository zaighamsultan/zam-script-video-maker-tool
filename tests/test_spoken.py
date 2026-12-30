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
    """answers: سین → پہلا اور دوسرا جواب۔"""
    left = {k: list(v) for k, v in answers.items()}
    monkeypatch.setattr(hearing, "_cut", lambda v, *a: str(v.scene_id).encode())
    monkeypatch.setattr(llm.config, "key", lambda name: "test")
    monkeypatch.setattr(llm, "listen", lambda ask, sounds, schema: {"syllables": "", "language": left[int(sounds[0])].pop(0)})
    return left


def test_the_voice_is_made_again_only_when_both_hearings_agree(monkeypatch):
    voices = [_voice(1, "2027", "tak"), _voice(2, "koi", "number", "nahi"), _voice(5, "1956", "mein")]
    left = _listener(monkeypatch, {1: ["Urdu", "Urdu"], 5: ["Urdu", "English"], 7: ["English", "not asked"]})
    voices.append(_voice(7, "50%"))
    made = []
    out = hearing.check(voices, lambda i: made.append(i) or _voice(i, "new"), lambda m: None)
    assert made == [1] and [v.words[0].text for v in out] == ["new", "koi", "1956", "50%"]
    assert left[7] == ["not asked"]  # پہلی بار انگریزی: دوسرا سوال نہیں


def test_no_number_means_no_question(monkeypatch):
    monkeypatch.setattr(llm, "listen", lambda *a: 1 / 0)
    assert hearing.urdu_numbers([_voice(1, "koi", "number", "nahi")]) == set()


def test_hearing_never_stops_a_video(monkeypatch):
    def broken(*a):
        raise llm.LLMError("x")
    monkeypatch.setattr(hearing, "_cut", lambda *a: b"wav")
    monkeypatch.setattr(llm.config, "key", lambda name: "test")
    monkeypatch.setattr(llm, "listen", broken)
    assert hearing.urdu_numbers([_voice(1, "2027")]) == set()


def test_voices_are_checked_once_and_then_kept(tmp_path, monkeypatch):
    s = Script("t", "ur", "", "", [], [Scene(1, "hook", "2027 tak", "", []), Scene(2, "ending", "bas itna", "", [])], options={"caption_script": "roman"})
    (tmp_path / "readings.json").write_text(json.dumps({"scenes": {
        "1": {"text": "2027 tak", "speak": ["two thousand twenty seven", "تک"], "roman": ["2027", "tak"]},
        "2": {"text": "bas itna", "speak": ["بس", "اتنا"], "roman": ["bas", "itna"]}}, "labels_en": {}}, ensure_ascii=False), encoding="utf-8")
    sent, checked = [], []

    def voice(scene, folder, voice_id, language, text):
        sent.append(text)
        (folder / f"voice_{scene.id:02d}.mp3").write_bytes(b"x")
        return SceneAudio(scene.id, folder / f"voice_{scene.id:02d}.mp3", 2.0, [Word(w, i * 0.3, i * 0.3 + 0.2) for i, w in enumerate(text.split())])
    monkeypatch.setattr(pipeline.voice, "elevenlabs_voice", voice)
    monkeypatch.setattr(pipeline.config, "elevenlabs_model", lambda lang: "m")
    monkeypatch.setattr(hearing, "urdu_numbers", lambda v: checked.append([x.scene_id for x in v]) or {1})
    pr = pipeline.Progress(log=lambda m: None)
    first = pipeline.make_voices(s, tmp_path, False, pr)
    assert sent == ["ٹو تھاؤزنڈ ٹوئنٹی سیون تک", "بس اتنا", "ٹو تھاؤزنڈ ٹوئنٹی سیون تک"]  # پرانی reading بھی درست ہوئی؛ سین 1 دوبارہ
    assert [w.text for w in first[0].words] == ["2027", "tak"]
    pipeline.make_voices(s, tmp_path, False, pr)
    assert len(sent) == 3 and checked == [[1, 2]]  # دوسری بار نہ credits، نہ جانچ


def test_a_word_said_right_never_costs_new_credits():
    """machine → مشین درست ہے؛ اسے ترجمہ سمجھا تو آواز بلاوجہ دوبارہ بنے گی۔"""
    for t, s in [("machine", "مشین"), ("chef", "شیف"), ("phail", "پھیل"), ("photo", "فوٹو"), ("exponential", "ایکسپونینشل"), ("sambhal", "سنبھال"), ("bant", "بٹ")]:
        assert not spoken.translated(t, s), (t, s)
