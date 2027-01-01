"""ایک کلک والا عمل: اسکرپٹ → سین → VFX template → render (render نقلی، تاکہ test تیز رہے)۔"""
import pytest

from zam import auto, llm
from zam.models import YOUR_TAKE_MARKER, Scene, Script

SCRIPT = """TITLE: Why Do Cats Purr?
[SCENE 1 | HOOK]
Narration: Your cat purrs when it is happy, but also when it is hurt.
B-roll: cat purring closeup
[SCENE 2]
Narration: The vibration may help bones heal.
B-roll: veterinarian with cat
[SCENE 3 | ENDING]
Narration: Follow for more animal secrets.
"""

TIMELINE = {"fps": 30, "durationInFrames": 300,
            "scenes": [{"id": 1, "durationInFrames": 100}, {"id": 2, "durationInFrames": 100},
                       {"id": 3, "durationInFrames": 100}]}


def test_every_sound_says_when_it_fits():
    from zam import nature, sfx
    assert set(nature.WHEN) == set(sfx.NAMES)


def test_silence_first_only_chosen_sounds_stay():
    from zam import sfx, sound
    say = lambda name, scene, **k: {"type": "sfx", "src": f"sfx:{name}", "anchorScene": scene, **k}  # noqa: E731
    laid = [{"type": "motion"}, say("amb_wind", None, chosen=True), say("gust", 1, chosen=True), say("drum", 1), say("drop", 1, chosen=True),
            say("page", 2, chosen=True), say("bell", 2, chosen=True), say("wood", 2, chosen=True)]
    assert [o.get("src") for o in sound.tidy(laid)] == [None, "sfx:drop", "sfx:page", "sfx:bell"]
    assert not {"whoosh", "swoosh_fast", "riser", "glitch", "boom", "gust"} & set(sfx.NAMES) and not any(n.startswith("amb_") for n in sfx.NAMES)


def test_an_effect_steps_back_while_somebody_speaks():
    from zam import sound
    level = sound._under_voice([{"start": 1.0, "end": 2.0}], 0.0, sound.RATE * 3)[:, 0]
    assert level[sound.RATE // 2] > 0.99 and abs(level[sound.RATE * 3 // 2] - 0.4) < 0.01 and level[-1] > 0.99


def test_vfx_templates_anchor_to_scenes():
    for name in auto.VFX_TEMPLATES:
        layers = auto.vfx_template_layers(name, TIMELINE)
        assert layers and all(o["group"] == "tpl" and o["label"] == name for o in layers)
        assert all(o.get("anchorScene") in (None, 1, 2, 3) for o in layers)
    cine = auto.vfx_template_layers("cinematic", TIMELINE)
    assert {o.get("effect") for o in cine} >= {"light_leak"}
    for name in auto.VFX_TEMPLATES:  # never a frame around the picture: no black bars, no dark edges, no film edge
        assert not {o.get("effect") for o in auto.vfx_template_layers(name, TIMELINE)} & {"letterbox", "vignette", "film_burn"}
    assert not any(o["type"] == "sfx" for n in auto.VFX_TEMPLATES for o in auto.vfx_template_layers(n, TIMELINE))  # no noise at a cut


def test_your_take_added_or_required():
    s = Script("t", "en", "h", "d", [], [Scene(1, "hook", "a", "", []), Scene(2, "ending", "b", "", [])])
    auto.apply_your_take(s, "I think so.", demo=False)
    assert [x.section for x in s.scenes] == ["hook", "body", "your_take"] and [x.id for x in s.scenes] == [1, 2, 3]  # کہانی پہلے پوری ہو
    s = Script("t", "en", "h", "d", [], [Scene(1, "hook", "a", "", []), Scene(2, "ending", "Subscribe for more.", "", [])])
    auto.apply_your_take(s, "I think so.", demo=False)
    assert [x.section for x in s.scenes] == ["hook", "your_take", "ending"]

    s = Script("t", "en", "h", "d", [], [Scene(1, "your_take", YOUR_TAKE_MARKER, "", [])])
    with pytest.raises(llm.LLMError):
        auto.apply_your_take(s, "", demo=False)
    auto.apply_your_take(s, "", demo=True)  # demo میں روک نہیں


def test_card_layers_vary_but_stay_in_scene():
    s = Script("t", "en", "h", "d", [], [
        Scene(1, "hook", "a", "", [], [{"kind": "date", "text": "25 June 2003", "sub": "Tennessee"},
                                       {"kind": "stat", "text": "73%", "sub": "of players"}]),
        Scene(2, "body", "b", "", [], [{"kind": "headline", "text": "Study finds X", "sub": "Oxford, 2019"}]),
        Scene(3, "ending", "c", "", [], []),
    ])
    looks = [auto.pick_card_look(seed) for seed in range(12)]
    assert len({(l["accent"], l["side"], l["animation"]) for l in looks}) > 3  # fixed template نہیں
    layers = auto.card_layers(s, TIMELINE, looks[0])
    cards = [o for o in layers if o["type"] == "card"]
    assert [c["cardKind"] for c in cards] == ["date", "stat", "headline"]
    for c in cards:  # سین کے اندر ختم ہو
        assert c["offset"] + c["duration"] <= 100 / 30 + 1e-6
    assert not any(o["type"] == "sfx" for o in layers)


def test_date_card_sits_below_title_in_shorts():
    s = Script("t", "en", "h", "d", [], [Scene(1, "hook", "a", "", [], [{"kind": "date", "text": "2003", "sub": ""}]),
                                         Scene(2, "ending", "b", "", [], [])])
    look = auto.pick_card_look(1)
    tall = {**TIMELINE, "width": 1080, "height": 1920}
    wide = {**TIMELINE, "width": 1920, "height": 1080}
    assert auto.card_layers(s, tall, look)[0]["y"] == 0.27
    assert auto.card_layers(s, wide, look)[0]["y"] == 0.16


def test_motion_items_land_on_spoken_words():
    from zam.models import Scene, Script
    words = [{"text": w, "start": i * 0.5, "end": i * 0.5 + 0.4}
             for i, w in enumerate("Long ago fire, then wheel, then fire again.".split())]
    tl = {"fps": 30, "scenes": [{"id": 1, "from": 0, "durationInFrames": 150, "words": words}]}
    m = {"kind": "history", "text": "2027", "start": "ago",
         "items": [{"label": "Fire", "word": "fire"}, {"label": "Wheel", "word": "wheel"},
                   {"label": "Fire 2", "word": "fire"}, {"label": "?", "word": "missing"}]}
    s = Script("t", "en", "h", "d", [], [Scene(1, "hook", "x", "", [], [], m)])
    layers = auto.motion_layers(s, tl)
    top = layers[0]
    assert top["type"] == "motion" and top["offset"] == 0.4
    ats = [i["at"] for i in top["items"]]
    assert ats[:3] == [0.6, 1.6, 2.6]  # دوسری بار "fire" بعد والا لفظ ہے
    assert ats[2] < ats[3] < 5  # نہ ملا: باقی وقت میں
    assert not any(o["type"] == "sfx" for o in layers)


def test_only_the_sound_of_the_plan_is_laid_on_its_word(monkeypatch):
    monkeypatch.setattr(auto.nature, "available", lambda n: True)
    words = [{"text": w, "start": i * 0.5, "end": i * 0.5 + 0.4} for i, w in enumerate("Barish aur toofan aaya.".split())]
    tl = {"fps": 30, "durationInFrames": 90, "scenes": [{"id": 1, "from": 0, "durationInFrames": 90, "words": words}]}
    s = Script("t", "en", "h", "d", [], [Scene(1, "hook", "Barish aur toofan aaya.", "", [])])
    assert auto.sound_layers(s, tl) == []  # rain in the story brings no rain under the voice
    s.scenes[0].sounds = [{"name": "thunder", "word": "toofan"}]
    one = auto.sound_layers(s, tl)
    assert [(o["src"], o["offset"], o["chosen"]) for o in one] == [("sfx:thunder", 0.9, True)]
