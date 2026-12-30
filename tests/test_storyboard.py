"""Storyboard کے tests (انٹرنیٹ کے بغیر: تلاش کو نقلی function سے بدل دیتے ہیں)۔"""
from zam import storyboard
from zam.models import Scene, Script


def make_script(keywords):
    scenes = [Scene(i + 1, "body", f"Line {i}", "", kw) for i, kw in enumerate(keywords)]
    return Script("T", "en", "", "", [], scenes, options={"formats": ["short"]})


def fake_search(calls):
    def search(scene, keywords, size, log=print):
        calls.append(scene.id)
        cand = {"source": "Fake", "id": f"{scene.id}-{len(calls)}", "kind": "video", "thumb": "t",
                "url": "u", "width": 1, "height": 1, "author": "a", "page_url": "", "license": "L",
                "license_url": "", "title": "", "duration": 0.0, "size": 0, "query": "", "score": 0.3,
                "extra": {}}
        return {"keywords": keywords, "candidates": [cand], "selected": f"Fake:{cand['id']}", "upload": None}
    return search


def test_ensure_searches_only_new_or_changed_scenes(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(storyboard, "search_scene", fake_search(calls))
    script = make_script([["sea"], ["city"]])
    storyboard.ensure(script, tmp_path)
    assert calls == [1, 2]

    # کچھ نہ بدلا: دوبارہ تلاش نہیں
    storyboard.ensure(script, tmp_path)
    assert calls == [1, 2]

    # سین 2 کے keywords بدلے: صرف وہی
    script.scenes[1].broll_keywords = ["forest"]
    storyboard.ensure(script, tmp_path)
    assert calls == [1, 2, 2]


def test_fast_cut_points_snap_to_words_and_stay_inside():
    from zam import pipeline
    from zam.models import Word
    words = [Word(f"w{i}", i * 0.5, i * 0.5 + 0.4) for i in range(20)]  # ہر 0.5s ایک لفظ
    pts = pipeline.cut_points(9.0, words, 2.6, seed=1)
    assert 1 <= len(pts) <= pipeline.MAX_SHOTS - 1
    assert all(1.2 <= p <= 8.0 for p in pts) and pts == sorted(pts)
    assert all(any(abs(p - w.start) < 1e-6 for w in words) for p in pts)  # لفظ کے شروع پر
    assert pipeline.cut_points(9.0, words, None, seed=1) == []  # normal pace: کوئی cut نہیں
    assert pipeline.cut_points(2.0, words, 2.6, seed=1) == []   # چھوٹا سین


def test_extra_clips_skip_used_and_images(monkeypatch, tmp_path):
    from zam.models import Scene
    cand = lambda i, kind="video": {"source": "Pixabay", "id": str(i), "kind": kind, "url": f"https://x/{i}.mp4",
                                    "thumb": "", "width": 1, "height": 1, "author": "", "page_url": "", "license": "",
                                    "license_url": ""}
    board = {"scenes": {"1": {"keywords": [], "selected": "Pixabay:0", "upload": None,
                              "candidates": [cand(0), cand(1, "image"), cand(2), cand(3), cand(4)]}}}
    monkeypatch.setattr(storyboard, "_download", lambda c: tmp_path / f"{c.id}.mp4")
    used = {"Pixabay:2"}
    got = storyboard.extra_clips(board, Scene(1, "body", "n", "", []), 2, used)
    assert [p.name for p, _, _ in got] == ["3.mp4", "4.mp4"] and {"Pixabay:3", "Pixabay:4"} <= used
