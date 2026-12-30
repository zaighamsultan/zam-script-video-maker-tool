"""Director: سادہ اسکرپٹ کے الفاظ نہ بدلیں، ہر منظر اپنے لفظ پر آئے، اور پکے اصول AI پر بھی لاگو ہوں۔"""
import shutil

import pytest

from zam import auto, director, llm, media, motion_media, pipeline, script_writer, storyboard, words_en
from zam.models import Scene, SceneAudio, Script, Word

PLAIN = """The Year Everything Changes

2027 shayad insani history mein ek naya mor ban sakta hai. Ab dekhte hain ke agla qadam kya hoga.

Socho, AI har hunar aur har kaam mein, insan se sau guna behtar ho jaye?

Purani jobs, dukanein aur poori economy, sab ka naqsha ek dam badal bhi sakta hai.

Sawal yeh hai, ke aap tayyar hain?"""


def spoken_words(script):
    return " ".join(s.narration for s in script.scenes).split()


def test_plain_script_keeps_every_word():
    s = director.plain_script(PLAIN, "ur")
    assert s.title == "The Year Everything Changes"
    assert spoken_words(s) == PLAIN.split("\n\n", 1)[1].split()
    assert [x.section for x in s.scenes] == ["hook", "body", "body", "ending"]
    long = " ".join(f"word{i}," if i % 9 == 8 else f"word{i}" for i in range(80)) + "."
    parts = director.split_scenes(long)
    assert " ".join(parts) == long and max(len(p.split()) for p in parts) <= director.MAX_WORDS


def test_only_unspoken_marks_are_removed():
    assert director.clean_text("## Scene 1\nNarrator: Hello there.\n[Music]\n- **Second** line.") == ["Hello there.", "Second line."]


def test_rules_work_without_ai(monkeypatch):
    monkeypatch.setattr(llm, "provider", lambda: None)
    s = director.direct(director.plain_script(PLAIN, "ur"), log=lambda _: None)
    assert [m["kind"] for m in s.scenes[0].motions()][:2] == ["sun", "history"]
    people = s.scenes[1].motion
    assert people["kind"] == "network" and [i["label"] for i in people["items"]] == ["Doctor", "Teacher", "Farmer", "Engineer", "100x"]
    assert s.scenes[2].motion["kind"] == "collapse" and s.scenes[3].motion["kind"] == "door"
    assert all(x.broll_keywords and x.beats for x in s.scenes)
    for scene in s.scenes:  # ہر چیز کا لفظ واقعی بولا گیا ہے
        said = {w.strip(director._MARKS) for w in scene.narration.split()}
        assert all(i["word"] in said for m in scene.motions() for i in m["items"])


def ai_plan(*scenes):
    blank = {"idea": "", "visuals": [], "shots": [], "on_screen": "", "cards": [], "sounds": []}
    return {"title": "t", "description": "d", "tags": ["x"], "scenes": [{**blank, "id": i, **s} for i, s in enumerate(scenes, 1)]}


def test_house_rules_correct_the_ai(monkeypatch):
    item = lambda label, i, image="": {"label": label, "i": i, "image": image}  # noqa: E731
    plan = ai_plan(
        {"visuals": [{"kind": "sun", "text": "2027", "i": 0, "items": []},
                     {"kind": "network", "text": "AI", "i": 11, "items": [item("Work", 12), item("Science", 14)]}],
         "shots": [{"i": 0, "show": "futuristic glowing neon hologram"}, {"i": 3, "show": "old stone ruins at sunset light"}]},
        {"visuals": [{"kind": "gallery", "text": "100x", "i": 0, "items": [item("Doctor", 0, "doctor"), item("Teacher", 2, "teacher"),
                                                                       item("Pilot", 4, "pilot"), item("100x AI", 9, "robot")]}],
         "cards": [{"kind": "stat", "text": "100x", "sub": "x"}]},
        {"cards": [{"kind": "stat", "text": "85%", "sub": "never said"}]}, {})
    monkeypatch.setattr(llm, "provider", lambda: "gemini")
    monkeypatch.setattr(llm, "ask_json", lambda *a, **k: plan)
    s = director.direct(director.plain_script(PLAIN, "ur"), log=lambda _: None)
    assert [m["kind"] for m in s.scenes[0].motions()] == ["sun", "network"]  # سال سے شروع: ہمیشہ سورج
    assert s.scenes[0].broll_keywords == ["old stone ruins"]              # نقلی چمکتی clips نہیں
    g = s.scenes[1].motion
    assert g["kind"] == "footage" and [i["label"] for i in g["items"]][:3] == ["Doctor", "Teacher", "Pilot"]  # photo cards: now on the whole screen
    assert not s.scenes[2].cards                   # دہرایا ہوا، اور نہ بولا گیا عدد
    assert s.scenes[2].motion["kind"] == "collapse"                          # AI نے چھوڑا، اصول نے بھرا


def test_own_visuals_are_never_replaced(monkeypatch):
    monkeypatch.setattr(llm, "provider", lambda: None)
    text = "[SCENE 1]\nNarration: 2027 is near.\nVisual: tv | | Moon Landing@near#Moon Landing\n[SCENE 2]\nNarration: The end comes now.\n"
    s = director.direct(script_writer.parse_formatted(text, "en"), log=lambda _: None)
    assert s.scenes[0].motion["kind"] == "footage" and not s.scenes[0].visuals and s.scenes[1].motion["kind"] == "door"


def test_a_year_is_not_counted_up_like_a_number():
    card = director.fix_card({"kind": "stat", "text": "2024 Cybersecurity Reports", "sub": "x"})
    assert (card["kind"], card["text"], card["sub"]) == ("date", "2024", "Cybersecurity Reports")
    for same in ("73% of players", "2000 years 5 times", "1,200 people"):
        assert director.fix_card({"kind": "stat", "text": same, "sub": ""})["kind"] == "stat"


def test_text_format_round_trip(monkeypatch):
    monkeypatch.setattr(llm, "provider", lambda: None)
    a = director.direct(director.plain_script(PLAIN, "ur"), log=lambda _: None)
    assert "[SCENE 1 | HOOK | 0:00 - 0:08]" in director.to_text(a) and "[SCENE 2 | 0:05 - 0:09]" in director.to_text(a, [5.0, 4.0, 3.0, 2.0])
    b = script_writer.parse_formatted(director.to_text(a), "ur")
    assert [(x.narration, x.motions(), x.beats) for x in a.scenes] == [(x.narration, x.motions(), x.beats) for x in b.scenes]


@pytest.mark.parametrize("text,urdu", [
    ("2027 mein mera naya ghar tayyar ho jaye ga.", True), ("یہ سفر نیا نہیں۔ پہلے آگ ملی۔", True),
    ("The machine is here to do the work, and the cat has a nap in the main room.", False),
    ("Go to the store and tell me how the new shop is doing, my friend.", False)])
def test_roman_urdu_is_recognised(text, urdu):
    assert words_en.is_urdu(text) is urdu


def timeline(words, secs):
    return {"fps": 30, "durationInFrames": secs * 30, "scenes": [{"id": 1, "durationInFrames": secs * 30, "words": words}]}


def test_several_visuals_follow_the_voice():
    words = [{"text": w, "start": s, "end": s + 0.3} for w, s in (("2027", 0.0), ("human", 3.5), ("year", 4.6), ("Welcome", 7.0), ("world", 7.6))]
    sun = {"kind": "sun", "text": "2027", "start": "", "items": [{"label": "2027", "word": "2027"}]}
    road = {"kind": "history", "text": "2027", "start": "human", "items": [{"label": "Fire", "word": "human"}, {"label": "2027", "word": "year"}]}
    late = {"kind": "door", "text": "", "start": "world", "items": [{"label": "?", "word": "world"}]}
    net = {"kind": "network", "text": "AI", "start": "Welcome", "items": [{"label": "Work", "word": "Welcome"}, {"label": "Life", "word": "world"}]}
    s = Script("t", "en", "", "", [], [Scene(1, "hook", "x", "", [], [], sun, [], [road, net, late])])
    tops = [x for x in auto.motion_layers(s, timeline(words, 10)) if x["type"] == "motion"]
    assert [(x["motion"], x["offset"]) for x in tops] == [("sun", 0.0), ("history", 3.4), ("network", 6.9)]  # آخری کے لیے وقت نہیں
    words[-1]["start"] = 8.0  # a little too early only: it comes a moment later instead of being left out
    assert [x["offset"] for x in auto.motion_layers(s, timeline(words, 10)) if x["type"] == "motion"] == [0.0, 3.4, 6.9, 8.1]
    assert tops[0]["duration"] == pytest.approx(3.44) and tops[0]["items"][1]["at"] == pytest.approx(2.06, abs=0.03)


def test_pause_gives_the_sun_time(tmp_path):
    src = tmp_path / "v.wav"
    media.ffmpeg("-f", "lavfi", "-i", "sine=frequency=300:duration=4", str(src))
    words = [Word("2027", 0.0, 1.2), Word("human", 1.9, 2.2), Word("history", 2.3, 2.9)]
    sun = {"kind": "sun", "text": "2027", "start": "", "items": [{"label": "2027", "word": "2027"}]}
    road = {"kind": "history", "text": "2027", "start": "human", "items": []}
    out = pipeline.cinematic_pause(Scene(1, "hook", "x", "", [], [], sun, [], [road]), SceneAudio(1, src, 4.0, words), tmp_path)
    assert out.words[0].start == 0.0 and out.words[1].start == pytest.approx(auto.SUN_SECONDS)
    assert media.duration(out.path) == pytest.approx(out.duration, abs=0.05) and out.duration == pytest.approx(5.6)
    plain = SceneAudio(1, src, 4.0, words)
    assert pipeline.cinematic_pause(Scene(1, "hook", "x", "", []), plain, tmp_path) is plain


def test_pause_never_splits_a_phrase(tmp_path):
    src = tmp_path / "v.wav"
    media.ffmpeg("-f", "lavfi", "-i", "sine=frequency=300:duration=4", str(src))
    words = [Word("2027", 0.0, 1.2), Word("human", 1.9, 2.2), Word("history", 2.25, 2.9)]
    sun = {"kind": "sun", "text": "2027", "start": "", "items": [{"label": "2027", "word": "2027"}]}
    road = {"kind": "history", "text": "2027", "start": "history", "items": []}
    out = pipeline.cinematic_pause(Scene(1, "hook", "x", "", [], [], sun, [], [road]), SceneAudio(1, src, 4.0, words), tmp_path)
    assert out.words[2].start == pytest.approx(auto.SUN_SECONDS)
    assert out.words[2].start - out.words[1].end == pytest.approx(0.05)  # human history: ایک ساتھ


def test_removing_the_3d_layer_brings_the_real_clip_back(tmp_path):
    sun = {"kind": "sun", "text": "2027", "start": "", "items": [{"label": "2027", "word": "2027"}]}
    s = Script("t", "en", "", "", [], [Scene(1, "hook", "2027", "", ["x"], [], sun), Scene(2, "body", "y", "", ["y"])])
    assert pipeline.bare_scenes(s, tmp_path) == []
    before = pipeline.fingerprint(tmp_path, s, True)
    from zam import editing
    data = editing.load(tmp_path)
    data["overlays"] = [auto._layer(type="motion", motion="sun", anchorScene=1, offset=0.0, duration=3.0)]
    editing.save(tmp_path, data)
    assert pipeline.fingerprint(tmp_path, s, True) == before
    data["overlays"] = []
    editing.save(tmp_path, data)
    assert pipeline.bare_scenes(s, tmp_path) == [1] and pipeline.fingerprint(tmp_path, s, True) != before


def test_shots_change_on_their_words():
    words = [Word(w, s, s + 0.3) for w, s in (("a", 0.0), ("b", 1.0), ("c", 2.5), ("d", 5.0), ("e", 7.0))]
    beats = [{"word": "a", "show": "A"}, {"word": "c", "show": "C"}, {"word": "e", "show": "E"}]
    assert pipeline.beat_shots(9.0, words, beats) == [(2.5, "C"), (5.0, "C"), (7.0, "E")]
    clips = [{"kind": "video", "query": q, "id": q} for q in ("A", "A", "E", "C")]
    assert [c["id"] for c in storyboard._in_order(clips, ["C", "E"])][:2] == ["C", "E"]


def test_racing_clouds_are_slowed(tmp_path, monkeypatch):
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg")
    from zam import config
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    from PIL import Image
    import numpy as np
    rng = np.random.default_rng(3)
    small = Image.fromarray((rng.random((18, 60)) * 255).astype("uint8")).resize((1920, 360), Image.BICUBIC)
    small.save(tmp_path / "sky.png")
    fast = tmp_path / "fast.mp4"
    media.ffmpeg("-loop", "1", "-i", str(tmp_path / "sky.png"), "-t", "4", "-vf", "crop=640:360:x='t*100':y=0,fps=30,format=yuv420p", str(fast))
    speed = motion_media.drift(fast)
    assert speed == pytest.approx(100 / 640, rel=0.25)
    slow = motion_media.calm_sky(fast, "video", "clouds blue sky", 3.0, lambda _: None)
    assert slow != fast and motion_media.drift(slow) < speed / 4
    assert motion_media.calm_sky(fast, "video", "carpenter wood", 3.0) == fast


@pytest.mark.parametrize("told,mood", [("A long road leads over the plain to a village", "day"), ("The city stands in the morning sun", "sunset"),
                                       ("Stars above the desert", "night"), ("A clock on a table in a warm room", ""), ("A small wheel turns", ""),
                                       ("The road outside the workshop window", "")])
def test_a_scene_of_its_own_under_the_open_sky_gets_a_filmed_sky(told, mood):
    assert motion_media.sky_for({"kind": "own", "text": told}) == mood
