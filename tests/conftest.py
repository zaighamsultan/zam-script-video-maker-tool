import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))

import pytest  # noqa: E402

from zam import config  # noqa: E402


@pytest.fixture(autouse=True)
def own_cache(tmp_path, monkeypatch):
    """No test reads or writes what real videos have left behind."""
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
