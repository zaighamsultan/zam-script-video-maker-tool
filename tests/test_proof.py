"""One line of a real source is shown, and only when its words really stand on its page."""
import pytest
import requests
from zam import director, llm, own, proof, publish, script_writer, shooting, story
from zam.models import Scene, Script

PAGE = """<html><head><script>var x = "The bridge is 9 km long";</script></head><body><h1>Our bridge</h1>
<p>The bridge is <b>1,234&nbsp;m</b> long and it&#8217;s <a href="/x">the longest</a> in the valley.</p></body></html>"""
GOOD = {"quote": "The bridge is 1,234 m long", "source": "Valley Museum", "title": "Our bridge", "date": "", "url": "https://museum.example/bridge"}
TEXT = """TITLE: The Bridge
[SCENE 1 | HOOK]
Narration: The bridge over the valley is very long.
Visual: own | A walker stands on a stone bridge and looks down into the valley. | Bridge@bridge
[SCENE 2]
Narration: It is the longest one of them all today.
Visual: own | The walker lays a sheet on a table and marks its line. | The Record@longest
Proof: The bridge is 1,234 m long | Valley Museum | Our bridge | | https://museum.example/bridge
"""


class Answer:
    headers = {"content-type": "text/html; charset=utf-8"}
    text = PAGE

    def raise_for_status(self):
        pass


@pytest.fixture(autouse=True)
def web(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *a, **k: Answer())


def test_the_words_must_stand_on_the_page():
    assert proof.problem(GOOD) == ""
    assert proof.problem({**GOOD, "quote": "it's the longest in the valley"}) == ""  # another kind of apostrophe, a link inside
    assert "does not stand" in proof.problem({**GOOD, "quote": "The bridge is 1,235 m long"})
    assert "does not stand" in proof.problem({**GOOD, "quote": "The bridge is 9 km long"})  # only in a program of the page, nobody reads it there
    assert "words" in proof.problem({**GOOD, "quote": "bridge " * 20})
    assert "https" in proof.problem({**GOOD, "url": "http://museum.example"})
    assert "source" in proof.problem({**GOOD, "source": ""})


def test_a_page_that_does_not_open_is_no_proof(monkeypatch):
    def fail(*a, **k):
        raise requests.ConnectionError
    monkeypatch.setattr(requests, "get", fail)
    assert "cannot be opened" in proof.problem(GOOD)


def test_a_line_of_our_own_names_nobody():
    own_line = dict.fromkeys(proof.KEYS, "") | {"quote": "No bridge here is longer"}
    assert proof.problem(own_line) == ""
    assert proof.problem(own_line | {"quote": "According to NASA it is long"})
    s = Script("t", "en", "", "", [], [Scene(1, "body", "n", "", [], proof=own_line)])
    assert proof.ledger(s) == []


def test_it_goes_through_the_script_and_into_the_credits():
    s = script_writer.parse_formatted(TEXT, "en")
    assert s.scenes[1].proof == GOOD and not s.scenes[0].proof
    assert script_writer.parse_formatted(director.to_text(s), "en").scenes[1].proof == GOOD
    assert proof.check(s) == [] and s.scenes[1].proof["checked"]
    assert any("Valley Museum" in x and GOOD["url"] in x for x in publish.credits_lines(proof.ledger(s)))
    s.scenes[1].proof = {**GOOD, "quote": "The bridge is made of gold"}
    assert "scene 2" in proof.check(s)[0]


def test_a_scene_shows_exactly_the_checked_line(tmp_path):
    s = script_writer.parse_formatted(TEXT, "en")
    proof.check(s)
    made = {"s1_a": (s.scenes[0], {}), "s2_b": (s.scenes[1], {})}
    (tmp_path / "s1_a.tsx").write_text("x", encoding="utf-8")
    (tmp_path / "s2_b.tsx").write_text("x", encoding="utf-8")
    assert "must show its proof" in own._proofs(made, tmp_path)[0]
    (tmp_path / "s2_b.tsx").write_text('const PROOF = {"quote": "other"}; <Page {...PROOF} />', encoding="utf-8")
    assert "exactly" in own._proofs(made, tmp_path)[0]
    (tmp_path / "s2_b.tsx").write_text(proof.const(s.scenes[1].proof) + "<Page {...PROOF} />", encoding="utf-8")
    assert own._proofs(made, tmp_path) == []
    (tmp_path / "s1_a.tsx").write_text(proof.const(s.scenes[1].proof) + "<Page {...PROOF} />", encoding="utf-8")
    assert "no checked proof" in own._proofs(made, tmp_path)[0]


def test_a_plan_with_a_false_proof_is_asked_for_again():
    s = Script("t", "en", "", "", [], [Scene(1, "body", "The bridge is long", "", [])])
    plan = {"scenes": [{"id": 1, "visuals": [{"kind": "own"}]}], "proof": {"scene": 1, **GOOD}}
    assert director._proof_fault(s, plan) == ""
    assert "does not stand" in director._proof_fault(s, {**plan, "proof": {"scene": 1, **GOOD, "quote": "The bridge is very old"}})
    assert "own visual" in director._proof_fault(s, {**plan, "scenes": [{"id": 1, "visuals": []}]})
    assert director._proof_fault(s, {**plan, "proof": {"scene": 0, **dict.fromkeys(proof.KEYS, "")}}) == ""


def test_the_proof_gets_time_to_be_read_and_a_scene_one_clip(monkeypatch):
    s = script_writer.parse_formatted(TEXT, "en")
    line = shooting.estimate(s)
    assert line["scenes"][1]["durationInFrames"] / line["fps"] >= 3.8
    rows = shooting.shots(s, line, shooting.layers(s, line))
    names = shooting.numbers(rows)
    monkeypatch.setattr(llm, "ask_json", lambda *a, **k: {"shots": [{"shot": n, "see": "s", "camera": "c", "broll": f"clip {n}"} for n in names]})
    story.picture_story(s, rows, names)
    assert [sum(bool(p["broll"]) for p in s.options["pictures"] if p["scene"] == i) for i in (1, 2)] == [1, 1]


FREE = """<p>Short one.</p><p id="a">The <span>1,234-metre&#160;(4,049&nbsp;ft)</span> long bridge is the longest since 1979.<sup class="reference"><a href="#n">[1]</a></sup>
It stands in the <a href="/v">green valley</a>. <style>p{}</style>People walk over it.</p>"""


def test_a_free_article_is_shown_with_its_whole_real_paragraph(monkeypatch):
    monkeypatch.setattr(Answer, "text", FREE)
    url, quote = "https://en.wikipedia.org/wiki/Bridge", "1,234-metre (4,049 ft) long bridge is the longest since 1979."
    whole = "The 1,234-metre (4,049 ft) long bridge is the longest since 1979. It stands in the [[green valley]]. People walk over it."
    assert proof.paragraph(url, quote) == whole
    assert proof.paragraph("https://museum.example/bridge", quote) == ""  # nobody gave that text away: only the short quote
    monkeypatch.setattr(proof, "ROOM", 18)
    assert proof.paragraph(url, quote) == whole.rsplit(" People", 1)[0]  # shortened by whole sentences, never inside one
    s = script_writer.parse_formatted(TEXT.replace("The bridge is 1,234 m long | Valley Museum | Our bridge | | https://museum.example/bridge", f"{quote} | Wikipedia | Bridge | | {url}"), "en")
    assert proof.check(s) == [] and "[[green valley]]" in proof.const(s.scenes[1].proof)
    assert any("CC BY-SA 4.0" in x and url in x for x in publish.credits_lines(proof.ledger(s)))


def test_only_texts_that_are_free_count_as_free():
    assert proof.licence("https://www.nasa.gov/x") and proof.licence("https://de.wikipedia.org/wiki/X")
    assert not any(proof.licence(u) for u in ("https://apod.nasa.gov/x", "https://notwikipedia.org/x", "https://wikipedia.org.example.com/x", "https://www.bbc.com/x"))
