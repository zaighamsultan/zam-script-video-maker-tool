"""Variation Engine کے tests۔"""

from zam import variation


def test_same_seed_gives_same_style():
    a = variation.pick_variation([], seed=42)
    b = variation.pick_variation([], seed=42)
    assert a == b


def test_avoids_recent_templates():
    recent = ["bold", "karaoke"]
    for seed in range(50):
        assert variation.pick_variation(recent, seed=seed)["template"] not in recent


def test_explicit_template_wins_even_if_recent():
    assert variation.pick_variation(["news"], template="news", seed=1)["template"] == "news"


def test_style_fields_are_valid():
    style = variation.pick_variation([], seed=7)
    assert style["template"] in variation.TEMPLATES
    assert style["font"] in variation.FONTS[style["template"]]
    assert style["accent"].startswith("#") and 1.0 < style["zoom"] < 1.2
