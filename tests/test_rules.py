"""ایک ہی rule book ہر جگہ: director، writers، copy prompt؛ shots کی timing؛ اور tool کی اپنی آنکھیں۔"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from zam import auto, director, eyes, jobs, llm, motion_media, pipeline, prompts, publish, rules, script_writer
from zam.models import Asset, Scene, Script, Word

WEB = Path(__file__).resolve().parents[1] / "renderer" / "src"


def test_every_prompt_carries_the_rule_book():
    book = rules.book()
    for name, group in book["groups"].items():
        for rule in group["rules"]:
            assert rule in (prompts._SYSTEM if name in ("prompt", "film") else director._SYSTEM)
    for check in book["checks"]:
        assert check in director._SYSTEM and check in eyes._REVIEW


def test_every_visual_in_the_book_can_be_made():
    kinds = set(rules.book()["visuals"])
    assert kinds <= set(director.LIMITS) and kinds <= set(script_writer.MOTION_KINDS) and kinds <= set(auto.MOTION_SFX)
    assert "tv" not in kinds and "crowd" not in kinds


def test_history_without_a_3d_shape_becomes_real_pictures():
    tokens = "1956 mein origin phir microchips phir bijli".split()
    v = {"kind": "history", "text": "", "i": 0, "items": [
        {"i": 0, "label": "1956 Origin", "image": ""}, {"i": 3, "label": "Microchips", "image": ""}, {"i": 5, "label": "Electricity", "image": ""}]}
    out = director._check_visual(v, tokens, set(tokens))
    assert out["kind"] == "footage" and all(it.get("image") for it in out["items"])


def test_people_are_joined_to_ai_and_end_with_everyone():
    tokens = "AI doctor teacher aur farmer sab se behtar hoga".split()
    out = director._check_visual({"kind": "network", "text": "", "i": 0, "items": [
        {"i": i, "label": x, "image": ""} for i, x in ((1, "Doctor"), (2, "Teacher"), (4, "Farmer"))]}, tokens, set())
    assert out["text"] == "AI" and [i["label"] for i in out["items"]] == ["Doctor", "Teacher", "Farmer", "Everyone"]
    trades = (WEB / "motion/workers.ts").read_text(encoding="utf-8")
    assert all(f"  {x}(k) {{" in trades for x in ("doctor", "teacher", "farmer", "engineer", "chef", "lawyer", "programmer", "scientist"))


def test_a_hundred_years_really_pass_by():
    script = director.plain_script("Pichle 100 saal mein insan ka safar kitna badal gaya, ghore se jahaz tak.", "ur")
    m = director._rules_for(script.scenes[0], False, False)[0]
    out = director._check_visual(m, director.tokens_of(script.scenes[0]), {"100"})
    assert out["kind"] == "evolution" and out["text"] == "100 Years" and all(i["image"] for i in out["items"])
    # گنتی صرف وہ جو بولی گئی
    assert director._check_visual({**m, "text": "500 Years"}, director.tokens_of(script.scenes[0]), {"100"})["text"] == "100 Years"


def test_no_flat_clips_in_a_3d_video():
    video = (WEB / "ZamVideo.tsx").read_text(encoding="utf-8")
    assert "timeline.scenes.map((scene, i)" not in video and "<MotionLayers" in video and "ONE MOVING 3D WORLD" in director._SYSTEM


def test_names_are_searched_as_they_are():
    assert director.picture_search("Geoffrey Hinton") == "Geoffrey Hinton"
    assert "neon" not in director.picture_search("neon server room").lower()


def words(n, step=0.5):
    return [{"text": f"w{i}", "start": i * step, "end": i * step + 0.4} for i in range(n)]


def test_no_shot_is_longer_than_four_seconds():
    w = [Word(x["text"], x["start"], x["end"]) for x in words(36)]
    shots = pipeline.beat_shots(18.0, w, [{"word": "w0", "show": "a"}, {"word": "w20", "show": "b"}])
    at = [0.0, *(s for s, _ in shots), 18.0]
    assert max(b - a for a, b in zip(at, at[1:])) <= 5.0 and min(b - a for a, b in zip(at, at[1:])) >= 1.0


def test_real_clips_come_back_when_a_visual_is_over():
    m = {"kind": "footage", "text": "", "items": [{"label": "A", "word": "w1"}, {"label": "B", "word": "w4"}]}
    plan = auto.motion_plan([m], words(30), 15.0)
    assert plan[0]["at"] == [0.5, 2.0] and plan[0]["end"] < 8
    gaps = pipeline.open_gaps(plan, 15.0)
    assert gaps == [(plan[0]["end"], 15.0)]
    assert pipeline.open_gaps([None], 5.0) == [(0.0, 5.0)] and pipeline.open_gaps([{"start": 0, "end": 5.0}], 5.0) == []


def script() -> Script:
    s = Scene(id=1, section="hook", narration="w0 w1 w2 w3", on_screen_text="", broll_keywords=["old chair", "city street"])
    s.beats = [{"word": "w0", "show": "old chair"}]
    s.motion = {"kind": "footage", "text": "", "items": [{"label": "Brain", "word": "w1", "image": "chair"}]}
    return Script(title="t", language="en", hook="", description="", tags=[], scenes=[s])


def test_a_weak_shot_gets_a_new_search():
    s = script()
    shots = [{"scene": 1, "want": "old chair"}, {"scene": 1, "want": "chair", "item": (0, 0)}, {"scene": 1, "want": "city street"}]
    n = eyes.apply(s, shots, [{"n": 1, "ok": False, "better": "human brain scan", "sees": ""},
                              {"n": 2, "ok": False, "better": "brain model hand", "sees": ""},
                              {"n": 3, "ok": True, "better": "", "sees": ""}, {"n": 9, "ok": False, "better": "a b", "sees": ""}])
    assert n == 2 and s.scenes[0].beats[0]["show"] == "human brain scan"
    assert s.scenes[0].broll_keywords == ["human brain scan", "city street"]
    assert s.scenes[0].motion["items"][0]["image"] == "brain model hand"


def test_the_check_never_stops_a_video(tmp_path, monkeypatch):
    def broken(*a, **k):
        raise llm.LLMError("quota")
    monkeypatch.setattr(llm, "provider", lambda: "gemini")
    monkeypatch.setattr(llm, "look", broken)
    monkeypatch.setattr(eyes, "shots_of", lambda *a: [{"scene": 1, "file": "none.mp4", "at": 1.0, "heard": "", "want": "x"}])
    assert eyes.improve(tmp_path, script(), "short", {}, lambda _: None) == 0


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg")
def test_black_and_still_parts_are_found(tmp_path):
    out = tmp_path / "v.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=128x128:d=3:r=10", "-f", "lavfi", "-i", "color=black:s=128x128:d=2:r=10",
                    "-filter_complex", "[0][1]concat=n=2:v=1", str(out)], check=True)
    m = eyes.measure(out)
    assert m["seconds"] == 5.0 and m["black"][0][0] == pytest.approx(3.0, abs=0.2) and m["still"]


def test_profession_cards_share_one_credit_line():
    people = [{"job": "Nurse", "author": "Ann", "url": "u1", "title": "nurse"}, {"job": "Pilot", "author": "Bob", "url": "u2", "title": "pilot"}]
    lines = publish.credits_lines(jobs.ledger(3, people))
    assert len(lines) == 1 and "Ann" in lines[0] and "Bob" in lines[0]
    assert len(jobs.JOBS) == jobs.COLS * jobs.ROWS


def test_nothing_is_invented():
    tokens = "OpenAI ke purane researchers warning dete hain".split()
    assert not director.named_in("Geoffrey Hinton", tokens) and director.named_in("OpenAI Headquarters", tokens)
    assert director.named_in("human brain scan", tokens)
    assert not director.true_card({"kind": "quote", "text": "Superintelligence Control Risk", "sub": "Researchers"}, tokens)
    assert not director.true_card({"kind": "headline", "text": "AI risk", "sub": "New York Times"}, tokens)
    assert director.true_card({"kind": "headline", "text": "AI risk", "sub": "OpenAI researchers"}, tokens)


def test_photo_cards_become_full_screen_pictures():
    tokens = "kal ek computer doctor scientist lawyer aur programmer ka kaam karega".split()
    v = {"kind": "gallery", "text": "", "i": 0, "items": [{"i": i, "label": x, "image": x.lower() + " working hands"} for i, x in
                                                        ((3, "Doctor"), (4, "Scientist"), (5, "Lawyer"), (7, "Programmer"))]}
    m = director._check_visual(v, tokens, set())
    assert m["kind"] == "footage" and [i["label"] for i in m["items"]] == ["Doctor", "Scientist", "Lawyer", "Programmer"]
    assert "gallery" not in rules.book()["visuals"]


def test_footage_waits_for_its_word():
    m = {"kind": "footage", "text": "", "items": [{"label": "Chip", "word": "w7"}, {"label": "Bulb", "word": "w11"}]}
    plan = auto.motion_plan([m], words(30), 15.0)[0]
    assert plan["start"] == pytest.approx(3.38) and plan["at"][0] == 3.5
    m["items"][1]["word"] = "w8"  # فوراً اگلی چیز: پہلی تصویر پھر بھی کم از کم ڈیڑھ سیکنڈ رہے
    assert auto.motion_plan([m], words(30), 15.0)[0]["start"] <= 2.31


def test_dark_and_repeated_shots_are_marked(tmp_path):
    from PIL import Image
    Image.effect_noise((64, 64), 90).save(tmp_path / "a.jpg")
    Image.new("L", (64, 64), 5).save(tmp_path / "b.jpg")
    marks = eyes.notes([(1, tmp_path / "a.jpg"), (2, tmp_path / "b.jpg"), (3, tmp_path / "a.jpg")])
    assert marks == {2: "DARK", 3: "SAME as 1"}


def test_the_check_never_adds_a_face_nobody_named():
    m = {"kind": "footage", "text": "", "start": "", "items": [{"label": "Warning", "word": "warning", "image": "red warning light"}]}
    s = Script("t", "ur", "", "", [], [Scene(1, "hook", "OpenAI ke researchers warning dete hain", "", [], [], m)])
    shots = [{"scene": 1, "want": "red warning light", "item": (0, 0)}]
    assert eyes.apply(s, shots, [{"n": 1, "ok": False, "better": "Geoffrey Hinton"}]) == 0
    assert eyes.apply(s, shots, [{"n": 1, "ok": False, "better": "emergency siren light"}]) == 1


def test_a_shot_that_fails_twice_gets_a_safe_picture():
    s = Script("t", "ur", "", "", [], [Scene(1, "hook", "saal badal gaya", "", ["calendar pages"], [], None)])
    tried: set[str] = set()
    assert eyes.apply(s, [{"scene": 1, "want": "calendar pages"}], [{"n": 1, "ok": False, "better": "desk calendar year"}], tried) == 1
    assert eyes.apply(s, [{"scene": 1, "want": "desk calendar year"}], [{"n": 1, "ok": False, "better": "wall calendar"}], tried) == 1
    from zam import words_en
    assert s.scenes[0].broll_keywords[0] in words_en.GENERIC


def test_a_year_said_again_is_built_of_stone():
    s = director.plain_script("2027 mein duniya badal jaye gi aur sab dekhte rahenge.\n\n2027 insani tareekh ka sab se bada saal ho sakta hai aaj.", "ur")
    plan = director._house_rules(s, {"scenes": [{"id": x.id, "visuals": [], "shots": [], "on_screen": "", "cards": [], "sounds": []} for x in s.scenes]})
    assert [v["kind"] for v in plan["scenes"][1]["visuals"]][0] == "monument"


def test_a_drawing_is_a_picture_not_a_clip(monkeypatch):
    from types import SimpleNamespace as N
    found = [N(kind="video", key="v"), N(kind="image", key="i")]
    monkeypatch.setattr(motion_media.sources, "search_all", lambda *a: found)
    monkeypatch.setattr(motion_media.matching, "rank", lambda f, *a: f)
    assert motion_media.candidates("brain anatomy drawing", True)[0].kind == "image"
    assert motion_media.candidates("busy market street", True)[0].kind == "video"


def test_a_flashing_clip_is_never_used(tmp_path):
    from zam import media
    def clip(name, light):
        media.ffmpeg("-f", "lavfi", "-i", f"color=gray:s=160x160:r=30:d=2,geq=lum='{light}':cb=128:cr=128", str(tmp_path / name))
        return media.flashes(tmp_path / name)
    assert clip("strobe.mp4", "if(lt(mod(N,8),4),220,40)") > media.MAX_FLASHES
    assert clip("slow.mp4", "if(lt(mod(N,30),15),220,40)") <= media.MAX_FLASHES
    assert clip("calm.mp4", "120") == 0


def test_a_label_says_only_what_the_picture_shows():
    s = director.plain_script("OpenAI ke purane researchers warning dete hain ke yeh mushkil hoga.", "ur")
    def label(image):
        v = director._visual("footage", "", 0, ["OpenAI Headquarters", "Warning"], [0, 3])
        v["items"][0]["image"], v["items"][1]["image"] = image, "storm waves"
        plan = director._house_rules(s, {"scenes": [{"id": 1, "visuals": [v], "shots": [], "on_screen": "", "cards": [], "sounds": []}]})
        return plan["scenes"][0]["visuals"][0]["items"][0]["label"]
    assert label("OpenAI") == "OpenAI"
    assert label("OpenAI office building") == "OpenAI Headquarters"


def test_the_downloader_refuses_a_flashing_clip(tmp_path, monkeypatch):
    from types import SimpleNamespace as N
    from zam import storyboard
    clip = tmp_path / "siren.mp4"
    clip.write_bytes(b"x")
    monkeypatch.setattr(storyboard, "_fetch_file", lambda c: clip)
    monkeypatch.setattr(storyboard.media, "flashes", lambda p: 7)
    assert storyboard._download(N(kind="video", url="")) is None
    assert storyboard._download(N(kind="image", url="")) == clip


# ---------------------------------------------------------------- زنجیر: ہر سین اگلے میں کھلتا ہے

TOPICS = [
    "Do hazaar saal pehle Rome ke logon ne pani ke liye pathar ke pul banaye. Yeh pul aaj bhi khare hain.\n\nUn ka raaz ek khaas mitti mein chupa tha jo samandar ke pani se aur mazboot hoti hai.\n\nAaj ke engineer wohi raaz dobara dhoond rahe hain. Kya hum utni mazboot cheez bana sakte hain?",
    "Bees run a whole city inside a wooden box. Every bee has a job and no one gives orders.\n\nWhen one bee finds flowers it comes home and dances. The dance is a map.\n\nWithout that map a third of our food would be gone. So who is really feeding us?",
    "Paisa kabhi kaghaz nahi tha. Pehle namak tha, phir sona, phir sikke.\n\nPhir ek din bank ne kaha ke sona hamare paas rakho aur yeh parchi le jao.\n\nAaj woh parchi bhi khatam ho rahi hai. Kal aap ki jeb mein kya hoga?",
]


@pytest.mark.parametrize("text", TOPICS)
def test_every_scene_opens_into_the_next_on_any_topic(text):
    s = director.direct(director.plain_script(text, "ur"), demo=True, log=lambda m: None)
    assert len(s.scenes) >= 3
    for scene, after in zip(s.scenes, s.scenes[1:]):
        assert scene.bridge["opens"] in director.OPENINGS
        assert director._thing(after, True) in scene.bridge["link"]  # جوڑ اگلے ہی سین کی چیز کا نام لیتا ہے
        assert scene.bridge["opens"] != after.bridge["opens"] and scene.bridge["camera"] != after.bridge["camera"]
    # ہر سین اگلے کے اندر ہی نہیں کھلتا: ایسے جوڑ زیادہ سے زیادہ آدھے
    assert sum(x.bridge["opens"] in director.INSIDE for x in s.scenes) <= (len(s.scenes) + 1) // 2


def test_the_chain_survives_copy_and_paste():
    s = director.direct(director.plain_script(TOPICS[1], "en"), demo=True, log=lambda m: None)
    s.scenes[0].bridge = {"opens": "door", "link": "the box opens and one bee flies out", "question": "Where is it going?", "camera": "in", "step": "hook"}
    s.options["story"] = {"line": "One bee feeds a city", "thread": "a drop of honey"}
    again = script_writer.parse_formatted(director.to_text(s), "en")
    assert [x.bridge for x in again.scenes] == [x.bridge for x in s.scenes]
    assert again.options["story"] == s.options["story"]
    assert [x.narration for x in again.scenes] == [x.narration for x in s.scenes]


def test_the_plan_of_the_ai_decides_what_opens():
    s = director.plain_script(TOPICS[1], "en")
    plan = director.by_rules(s)
    for x in plan["scenes"]:
        x["visuals"] = [v for v in x["visuals"] if v["kind"] == "door"]
        x["bridge"] = {"opens": "rise", "link": "the flower becomes the sun", "question": "Who told it?", "camera": "out"}
    director._apply(s, plan, {x.id for x in s.scenes}, only_missing=False)
    director.link_scenes(s)
    assert s.scenes[0].bridge == {"opens": "rise", "link": "the flower becomes the sun", "question": "Who told it?", "camera": "out"}
    assert s.scenes[1].bridge["opens"] != "rise" and s.scenes[1].bridge["camera"] != "out"  # لگاتار دو بار وہی نہیں


def test_the_last_visual_of_a_scene_carries_the_opening():
    s = director.plain_script("2027 mein duniya badal jaye gi aur sab dekhte rahenge.\n\nPhir kya hoga yeh koi nahi janta magar sab sochte hain.", "ur")
    director.direct(s, demo=True, log=lambda m: None)
    tl = {"fps": 30, "scenes": [{"id": x.id, "durationInFrames": 180, "words": [{"text": w, "start": i * 0.5, "end": i * 0.5 + 0.4} for i, w in enumerate(x.narration.split())]} for x in s.scenes]}
    layers = [o for o in auto.motion_layers(s, tl) if o["type"] == "motion"]
    assert layers and layers[0]["opens"] == s.scenes[0].bridge["opens"]


def test_ai_is_written_only_when_the_script_is_about_machines():
    def text(narration):
        words = narration.split()
        v = director._visual("network", "AI", 0, ["Forager", "Nurse", "Colony"], [1, 3, 5])
        return director._check_visual(v, words, set())["text"]
    assert text("Every bee has a job and no one gives orders") == "Colony"
    assert text("Ek computer sab ka kaam akela kar sakta hai") == "AI"


def test_no_picture_of_a_person_nobody_named():
    words = "OpenAI ke purane researchers warning dete hain".split()
    assert director.unspoken_name("Geoffrey Hinton OpenAI", words) and director.unspoken_name("Geoffrey Hinton", words)
    assert not director.unspoken_name("OpenAI office building", words)
    assert not director.unspoken_name("Geoffrey Hinton", "Geoffrey Hinton ne kaha".split())


def test_the_name_in_the_middle_of_the_network_stays_short():
    def text(name, narration):
        v = director._visual("network", name, 0, ["Doctor", "Lawyer", "Everyone"], [1, 3, 5])
        return director._check_visual(v, narration.split(), set())["text"]
    assert text("Artificial General Intelligence", "Ek computer sab ka kaam akela kar sakta hai") == "AI"
    assert text("Artificial General Intelligence", "Is AGI se sab ka kaam badal sakta hai") == "AGI"


def test_a_very_slow_download_is_left_so_the_video_never_hangs(monkeypatch, tmp_path):
    import requests
    from zam import config, storyboard
    from zam.sources import Candidate
    clock = iter(range(0, 100_000, 100))

    class Slow:
        headers: dict = {}
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def raise_for_status(self): pass
        def iter_content(self, n):
            while True:
                yield b"x"
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(storyboard.requests, "get", lambda *a, **k: Slow())
    monkeypatch.setattr(storyboard.time, "monotonic", lambda: next(clock))
    c = Candidate(id="1", source="Pixabay", kind="image", url="https://x/y.jpg", thumb="", width=1, height=1, duration=0, author="", page_url="", license="", license_url="", title="", query="")
    with pytest.raises(requests.Timeout):
        storyboard._fetch_file(c)
    assert not list((tmp_path / "broll").iterdir())  # ادھوری فائل پیچھے نہیں رہتی


def test_names_on_screen_are_english_even_when_the_ai_forgets():
    v = director._visual("sun", "Paisa", 0, ["Namak", "Sona"], [1, 3])
    assert director._check_visual(v, "Paisa kabhi kaghaz nahi tha".split(), set())["text"] == "Money"


def test_a_3d_scene_opens_in_its_own_shape_whatever_the_ai_says():
    """پتھر کے لفظ پر چوکور تصویر چپکی ہوئی لگتی ہے؛ وہاں دراڑ ہی آئے گی۔ اصلی تصویر کا کھلاؤ AI چنتا ہے۔"""
    s = director.plain_script(TOPICS[1], "en")
    s.scenes[0].motion = {"kind": "monument", "text": "2027", "items": [], "start": ""}
    for x in s.scenes[:2]:
        x.bridge = {"opens": "door", "link": "", "question": ""}
    director.link_scenes(s)
    assert [x.bridge["opens"] for x in s.scenes[:2]] == ["crack", "door"]
    # ویڈیو والا نقشہ اور director والا ایک ہی رہیں
    js = (WEB / "motion/flight.ts").read_text(encoding="utf-8")
    line = next(x for x in js.splitlines() if x.startswith("const OPENS"))
    assert all(f'{k}: "{v}"' in line for k, v in director._OPENS.items())


# ---------------------------------------------------------------- ہر topic: demo کی چیزیں دوسری ویڈیو میں نہ آئیں

def _ai_plan(text, language, visuals):
    """جیسے AI نے پہلے سین میں یہ مناظر رکھے ہوں؛ واپس: پکے اصولوں کے بعد کیا بچا۔"""
    s = director.plain_script(text, language)
    plan = director.by_rules(s)
    for x in plan["scenes"]:
        x["visuals"] = []
    plan["scenes"][0]["visuals"] = visuals
    return [v["kind"] for v in director._house_rules(s, plan)["scenes"][0]["visuals"]]


def test_inventions_come_only_when_the_voice_speaks_of_history():
    relics = director._visual("history", "Rules", 0, ["Fire", "Wheel", "Steam Engine", "Safety Laws"], [1, 3, 5, 7])
    assert _ai_plan("After that night the rules of the sea changed and every ship must carry a seat for every person.", "en", [relics]) == []
    assert _ai_plan("Insani tareekh mein aisa kabhi nahi hua ke sab kuch ek saath badal jaye.", "ur", [relics]) == ["history"]


def test_the_burning_opening_is_kept_for_years_and_numbers():
    sun = director._visual("sun", "Bees", 0, ["Bees"], [0])
    assert _ai_plan("Bees run a whole city inside a wooden box and nobody gives them any orders.", "en", [sun]) == []


def test_english_words_are_not_read_as_urdu_numbers():
    assert director.numbers_said("Bees do a dance at home") == set()
    assert director.numbers_said("Us ke paas bees saal ka tajurba hai aur woh har kaam jaanta hai") >= {"20"}


def test_no_rule_or_prompt_is_about_the_demo_only():
    for name, group in rules.book()["groups"].items():
        for rule in group["rules"]:
            assert not any(x in rule for x in ("OpenAI", "2027", "1956", "Hinton")), (name, rule)
    assert "Never reuse their pictures" in director._SYSTEM


def test_crafted_scenes_stay_with_the_subject_they_were_made_for():
    steps = director._visual("generations", "Crafting", 0, ["Drying Wood", "Hand Shaping"], [2, 6])
    assert _ai_plan("Karigar is lakri ko mahino tak sukhata hai phir haath se tarashta hai", "ur", [steps]) == []
    better = director._visual("generations", "AI", 0, ["v1", "v2"], [2, 6])
    assert _ai_plan("Phir yeh machine apne se behtar machine khud banaye gi aur woh us se behtar", "ur", [better]) == ["generations"]
    words = director._visual("compress", "", 0, ["Full Price", "Small Payment"], [1, 5])
    assert _ai_plan("Aap mehnga phone lete hain aur sirf thori si rakam har mahine dete hain", "ur", [words]) == []


def test_text_on_screen_is_never_roman_urdu():
    assert all(map(director._urdu_label, ["Kamaal kiska hai?", "Kya hum tayyar hain", "کیا ہوگا"]))
    assert not any(map(director._urdu_label, ["Share your thoughts", "Prepare for AGI", "Who made it?"]))


# ---------------------------------------------------------------- پوری کہانی ایک راستہ

JOURNEY = "Salim ne raat ko train pakri aur Amritsar se Lahore ka safar shuru kiya.\n\nUs ke haath mein sirf ek chabi thi jo us ke purane ghar ki thi.\n\nSattar saal baad bhi woh chabi us ke pote ke paas hai aur ghar kisi aur ka hai."


def test_a_spoken_journey_shows_a_moving_road():
    s = director.direct(director.plain_script(JOURNEY, "ur"), demo=True, log=lambda m: None)
    ride = next(m for m in s.scenes[0].motions() if m["kind"] == "travel")
    assert ride["text"] == "train night" and [i["label"] for i in ride["items"]][-2:] == ["Amritsar", "Lahore"]
    assert not any(m["kind"] == "travel" for m in s.scenes[1].motions())
    again = script_writer.parse_formatted(director.to_text(s), "ur")
    assert [m["kind"] for m in again.scenes[0].motions()] == [m["kind"] for m in s.scenes[0].motions()]


def test_your_opinion_never_breaks_the_story():
    s = director.plain_script(JOURNEY, "ur")
    told = [x.narration for x in s.scenes]
    auto.apply_your_take(s, "Meri rai mein sarhad naqshe par hoti hai, dil mein nahi.", False, planned=False)
    assert [x.narration for x in s.scenes][:-1] == told and s.scenes[-1].section == "your_take"
    s = director.plain_script(JOURNEY + "\n\nAisi aur kahaniyon ke liye channel ko subscribe karein.", "ur")
    auto.apply_your_take(s, "Meri rai mein sarhad naqshe par hoti hai.", False, planned=False)
    assert [x.section for x in s.scenes].index("your_take") == len(s.scenes) - 2


def test_every_real_picture_has_an_english_name():
    v = director._visual("footage", "", 0, ["Jab Partition", "Lahore"], [1, 3])
    names = [i["label"] for i in director._check_visual(v, "aur jab partition hui Lahore mein".split(), set())["items"]]
    assert names == ["Partition", "Lahore"]


def test_the_name_is_shown_only_on_the_picture_it_was_written_for():
    from zam import pipeline
    from zam.models import Scene
    scene = Scene(1, "body", "x", "", ["old key hand"], beats=[{"word": "chabi", "show": "old key hand", "label": "The Key"}])
    asset = lambda q: Asset(1, "video", "Pexels", "", "", "", "", "", extra={"query": q})
    assert pipeline.named(scene, asset("Old key hand")) == {"label": "The Key"}
    assert pipeline.named(scene, asset("brown door")) == {} == pipeline.named(scene, None)


def test_open_places_have_a_real_sky_and_rooms_do_not(tmp_path, monkeypatch):
    from zam import config, motion_media
    sky = lambda kind, text="": motion_media.sky_for({"kind": kind, "text": text})
    assert (sky("travel", "train night"), sky("travel", "car"), sky("evolution"), sky("gallery")) == ("night", "day", "day", "")
    # library میں رکھا آسمان انٹرنیٹ کے بغیر بھی ملے، اپنے credit کے ساتھ؛ کچھ نہ ہو تو ویڈیو نہ رکے
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(motion_media.sources, "search_pixabay", lambda *a: [])
    monkeypatch.setattr(motion_media.sources, "search_unsplash", lambda *a: [])
    (out := tmp_path / "assets").mkdir()
    assert motion_media.prepare_sky("day", 1, out, 0, lambda m: None) == (None, [])
    shelf = tmp_path / "cache" / "skies" / "day"
    (shelf / "a.mp4").write_bytes(b"x")
    kept = {"scene_id": 0, "kind": "video", "source": "Pexels", "title": "Clouds", "author": "A", "url": "u", "license": "l", "license_url": "lu"}
    (shelf / "a.json").write_text(json.dumps({"key": "k", "asset": kept}), encoding="utf-8")
    clip, credit = motion_media.prepare_sky("day", 4, out, 0, lambda m: None)
    assert clip == {"src": "sky_day.mp4", "kind": "video"} and (out / "sky_day.mp4").exists()
    assert credit[0].author == "A" and credit[0].scene_id == 4


def test_urdu_words_of_the_voice_never_reach_the_labels():
    s = director.plain_script("Salim ne kaha ghar ka khayal rakhna aur train mein baith gaya.\n\nAgar aap aur sacchi baatein sunna chahein to channel par aayein.", "ur")
    shot = lambda i, show, label: {"i": i, "show": show, "label": label}
    plan = {"scenes": [
        {"id": 1, "visuals": [], "shots": [shot(0, "old house locked", "Home Khayal"), shot(7, "steam train window", "Salim Train")]},
        {"id": 2, "visuals": [director._visual("door", "Sacchi Baatein Sunna Chahein?", 0, ["Sunna Chahein?", "Channel"], [5, 8])], "shots": [shot(0, "hands typing phone", "Phone")]}]}
    director.english_labels(s, plan)
    assert [x["label"] for x in plan["scenes"][0]["shots"]] == ["Home", "Salim Train"]
    door = plan["scenes"][1]["visuals"][0]
    assert door["text"] == "" and door["items"][0]["label"] == ""


def test_the_tool_waits_when_the_internet_drops(monkeypatch):
    """انٹرنیٹ جائے تو خالی تصویریں نہیں: انتظار، پھر وہی تلاش دوبارہ؛ واپس ہی نہ آئے تو صاف پیغام۔"""
    import requests
    from zam import sources
    calls, net, said = [], [False], []

    def look(query, size):
        calls.append(query)
        if not net[0]:
            raise requests.ConnectionError()
        return [sources.Candidate("X", "1", "video", "", "u", 1, 1, "a", "p", "l", "lu")]
    monkeypatch.setattr(sources, "SOURCES", [("X", look, "")])
    monkeypatch.setattr(sources, "_failed_at", {})
    monkeypatch.setattr(sources, "online", lambda: net[0])
    monkeypatch.setattr(sources.time, "sleep", lambda s: net.__setitem__(0, True))
    assert [c.id for c in sources.search_all(["old key"], (960, 540), said.append)] == ["1"]
    assert len(calls) == 2 and any("انتظار" in x for x in said)
    net[0] = False
    monkeypatch.setattr(sources, "NET_WAIT", 0)
    with pytest.raises(sources.NoInternet):
        sources.search_all(["another key"], (960, 540), said.append)


def _clip(kind="video", id="1", url="https://cdn/1_large.mp4", source="Pixabay", size=9_000_000):
    from zam.sources import Candidate
    return Candidate(source, id, kind, "", url, 1, 1, "a", "p", "l", "lu", size=size)


def test_a_slow_internet_gets_the_small_file_of_the_same_clip(monkeypatch, tmp_path):
    import requests
    from zam import storyboard
    asked = []

    def fetch(c):
        asked.append(c.url)
        if "_large" in c.url:
            raise requests.Timeout("slow")
        return tmp_path / "ok.mp4"
    monkeypatch.setattr(storyboard, "_fetch_file", fetch)
    monkeypatch.setattr(storyboard, "_slow_until", [0.0])
    monkeypatch.setattr(storyboard.sources, "online", lambda: True)
    assert storyboard._fetch_steady(_clip()).name == "ok.mp4"
    storyboard._fetch_steady(_clip(id="2", url="https://cdn/2_large.mp4"))  # اب سیدھی چھوٹی فائل
    assert asked == ["https://cdn/1_large.mp4", "https://cdn/1_small.mp4", "https://cdn/2_small.mp4"]


def test_a_scene_never_gets_an_empty_picture(monkeypatch, tmp_path):
    """clips نہ اتریں تو اصلی تصویر؛ وہ بھی نہیں تو سادہ تلاش؛ کچھ بھی نہیں تو رک جائیں، خالی رنگ کبھی نہیں۔"""
    import requests
    from zam import sources, storyboard
    from zam.models import Scene
    films = [_clip(id=str(i)) for i in range(6)]
    photo = _clip("image", "p", "https://img/x.jpg", "Unsplash")

    def download(c):
        if c.kind == "video":
            raise requests.ConnectionError()
        return tmp_path / "p.jpg"
    monkeypatch.setattr(storyboard, "_download", download)
    scene = Scene(1, "body", "n", "", ["old brass key"])
    board = {"scenes": {"1": {"candidates": [c.to_dict() for c in [*films, photo]], "selected": films[0].key, "upload": None}}}
    assert storyboard.materialize(tmp_path, board, scene, lambda m: None)[2] == "image"
    board["scenes"]["1"]["candidates"].pop()
    assert storyboard.materialize(tmp_path, board, scene, lambda m: None) is None
    monkeypatch.setattr(sources, "search_all", lambda *a: [photo])
    assert storyboard.rescue(tmp_path, board, scene, (1080, 1920), lambda m: None)[2] == "image"
    monkeypatch.setattr(sources, "search_all", lambda *a: [])
    with pytest.raises(sources.NoInternet):
        storyboard.rescue(tmp_path, board, scene, (1080, 1920), lambda m: None)


def test_the_filmed_sky_reaches_the_3d_scene_and_the_editor_accepts_it():
    s = director.direct(director.plain_script(JOURNEY, "ur"), demo=True, log=lambda m: None)
    words = [{"text": w, "start": i * 0.5, "end": i * 0.5 + 0.4} for i, w in enumerate(s.scenes[0].narration.split())]
    tl = {"fps": 30, "scenes": [{"id": s.scenes[0].id, "durationInFrames": 270, "words": words, "sky": {"src": "sky_night.mp4", "kind": "video"}}]}
    ride = next(o for o in auto.motion_layers(s, tl) if o.get("motion") == "travel")
    assert ride["sky"] == {"src": "sky_night.mp4", "mediaKind": "video"}
    tl["scenes"][0]["sky"]["src"] = "sky_day.mp4"  # کسی اور منظر کا آسمان نہیں
    assert "sky" not in next(o for o in auto.motion_layers(s, tl) if o.get("motion") == "travel")


def test_a_busy_source_is_waited_for_not_replaced(monkeypatch, tmp_path):
    """Pixabay "429" کہے تو چنی ہوئی clip کے لیے رکیں؛ ہر بار انکار ہو تو باقی clips پر بار بار انتظار نہیں۔"""
    import pytest
    import requests
    from zam import storyboard
    from zam.sources import Candidate
    busy = requests.Response()
    busy.status_code, busy.headers["retry-after"] = 429, "7"
    waits, answers = [], [busy, None]

    def fetch(c):
        if answers and answers.pop(0) is None:
            return tmp_path / "clip.mp4"
        raise requests.HTTPError(response=busy)
    monkeypatch.setattr(storyboard, "_fetch_file", fetch)
    monkeypatch.setattr(storyboard.time, "sleep", waits.append)
    monkeypatch.setattr(storyboard, "_busy_until", [0.0])
    c = Candidate("Pixabay", "1", "video", "", "https://x/1.mp4", 1, 1, "a", "", "", "")
    assert storyboard._fetch_patient(c) == tmp_path / "clip.mp4" and waits == [7]
    for _ in range(2):
        with pytest.raises(requests.HTTPError):
            storyboard._fetch_patient(c)
    assert waits == [7, 7, 7]


def test_each_video_gets_another_style(tmp_path, monkeypatch):
    from zam import history
    monkeypatch.setattr(history.config, "WORK_DIR", tmp_path)
    for e in ("cinema", "album"):
        history.add({"edit": e})
    assert {history.fresh(("cinema", "album", "wall", "archive"), "edit") for _ in range(30)} == {"wall", "archive"}


def test_a_search_that_failed_twice_keeps_its_subject():
    """While the clips are chosen a weak shot gets the search that was asked for, not any pretty landscape."""
    scene = Scene(1, "body", "Engineers test a bridge", "", ["engineers testing bridge"])
    script = Script("t", "en", "", "", [], [scene])
    shot = {"want": "engineers testing bridge", "scene": 1}
    answer = {"n": 1, "ok": False, "better": "bridge load test"}
    assert eyes.apply(script, [shot], [answer], {"engineers testing bridge"}, generic=False) == 1
    assert script.scenes[0].broll_keywords == ["bridge load test"]
    script.scenes[0].broll_keywords = ["engineers testing bridge"]
    eyes.apply(script, [shot], [answer], {"engineers testing bridge"})
    assert script.scenes[0].broll_keywords != ["bridge load test"]
