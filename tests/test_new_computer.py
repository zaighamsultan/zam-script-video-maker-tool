"""A computer on which the programs were installed a moment ago, and the promises of the setup."""
import os
import shutil
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.skipif(os.name != "nt", reason="Windows")
def test_programs_are_found_in_an_app_that_was_open_before(monkeypatch):
    if not shutil.which("ffmpeg"):
        pytest.skip("no ffmpeg")
    monkeypatch.syspath_prepend(str(ROOT))
    import run
    monkeypatch.setenv("PATH", r"C:\Windows\System32")
    assert not shutil.which("ffmpeg")
    run.fresh_path()
    assert shutil.which("ffmpeg") and os.environ["PATH"].startswith(r"C:\Windows\System32")


def test_setup_says_what_is_missing_and_makes_its_own_desktop_folder():
    name = "Zam-3d-Video-Maker-Cloud-Skill-Folder"
    for file in ("setup.ps1", "setup.sh"):
        text = (ROOT / file).read_text(encoding="utf-8")
        assert name in text and "MISSING" in text and "Node.js 20 or newer" in text


def test_the_pattern_of_the_keys_lies_in_every_folder(monkeypatch, tmp_path):
    monkeypatch.syspath_prepend(str(ROOT))
    import run
    (tmp_path / ".env").write_text("PIXABAY_API_KEY=mine", encoding="utf-8")
    assert not run.env_file(tmp_path) and (tmp_path / ".env").read_text(encoding="utf-8") == "PIXABAY_API_KEY=mine"
    names = [x for x in (tmp_path / ".env.sample").read_text(encoding="utf-8").splitlines() if x and not x.startswith("#")]
    assert {x.rstrip("=") for x in names} == set(run.KEYS) and all(x.endswith("=") for x in names)
