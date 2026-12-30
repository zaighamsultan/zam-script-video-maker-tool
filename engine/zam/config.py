"""Settings in one place: where things live, the keys from .env, sizes.

Two places only:
- the skill folder (this repository): code, downloads kept for the next video (.cache), unfinished work (.work)
- the user's folder: .env, "Sound Effects" and one folder per finished video (video-1, video-2 ...)
"""
import os
from pathlib import Path

from dotenv import load_dotenv

SKILL = Path(__file__).resolve().parents[2]
ENGINE = SKILL / "engine"
RENDERER = SKILL / "renderer"
CACHE_DIR = SKILL / ".cache"
WORK_DIR = SKILL / ".work"
FOLDER = Path(os.getenv("ZAM_FOLDER") or Path.cwd()).resolve()

load_dotenv(FOLDER / ".env")  # the keys never leave this file

ELEVENLABS_MODEL = os.getenv("ELEVENLABS_MODEL") or "eleven_multilingual_v2"
ELEVENLABS_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID") or "JBFqnCBsd6RMkjVDRZzb"
ELEVENLABS_MODEL_UR = os.getenv("ELEVENLABS_MODEL_UR") or "eleven_v3"  # speaks Urdu and Hindi properly

FPS = 30
SIZES = {"long": (1920, 1080), "short": (1080, 1920)}


def elevenlabs_model(language: str) -> str:
    return ELEVENLABS_MODEL_UR if language == "ur" else ELEVENLABS_MODEL


def key(name: str) -> str | None:
    return os.getenv(name, "").strip() or None


def require_key(name: str) -> str:
    if value := key(name):
        return value
    raise SystemExit(f"STOP: {name} is empty in {FOLDER / '.env'}. Ask the user to write the key in that file (never in the chat).")
