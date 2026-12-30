"""Realism (grading) اور AI prompt کے tests۔"""
import pytest

from zam import grading, media


def test_master_brings_the_sound_to_youtube_level(tmp_path):
    f = tmp_path / "v.mp4"
    media.ffmpeg("-f", "lavfi", "-i", "color=c=red:s=64x64:r=10:d=4", "-f", "lavfi", "-i", "sine=frequency=500:duration=4,volume=2dB", "-shortest", str(f))
    assert -21 < media.loudness(f) < -16
    assert media.master(f) > 0
    assert media.loudness(f) == pytest.approx(-14, abs=0.8) and media.duration(f) == pytest.approx(4, abs=0.1)
    assert media.master(f) is None  # دوبارہ چلانے سے کچھ نہیں بدلتا
    silent = tmp_path / "s.mp4"
    media.ffmpeg("-f", "lavfi", "-i", "color=c=red:s=64x64:r=10:d=1", str(silent))
    assert media.master(silent) is None


def test_lut_file_has_full_cube(tmp_path, monkeypatch):
    monkeypatch.setattr(grading.config, "CACHE_DIR", tmp_path)
    path = grading.lut_file("warm_film")
    lines = [l for l in path.read_text().splitlines() if l and l[0].isdigit()]
    assert len(lines) == grading.LUT_SIZE ** 3
    assert grading.lut_file("none") is None


def test_looks_keep_black_and_white_sane():
    for name, (_, fn) in grading.LOOKS.items():
        if fn:
            assert all(0 <= c <= 0.15 for c in fn((0, 0, 0))), name   # سیاہ، سیاہ ہی رہے
            assert all(c >= 0.8 for c in fn((1, 1, 1))), name        # سفید، سفید ہی رہے


def test_video_filter():
    assert grading.video_filter({"look": "none", "grain": "off"}) == ""
    f = grading.video_filter({"look": "moody", "grain": "light"})
    assert f.startswith("lut3d=file=grade.cube") and "noise=alls=5" in f
