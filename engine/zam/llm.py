"""The thinking is done by Claude in the chat, not by a paid API.

When the engine needs a decision (which picture for which word, does this clip fit, how is this word said) it writes
question.md and stops with Waiting. Claude reads the question, writes the answer as JSON to the path given there and runs
the same command again: every question has its own number, so an answered one is never asked twice.

Only listening to the finished voice needs Gemini (Claude cannot hear); without a key that check is left out.
"""
from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path

import requests

from . import config

ask_dir: Path | None = None  # set by make.py for the video in work


class LLMError(Exception):
    """The step cannot go on; the message says why."""


class Waiting(Exception):
    """Claude has to answer a question first. Not an LLMError: nothing may carry on without the answer."""

    def __init__(self, question: Path, answer: Path):
        super().__init__(str(question))
        self.question, self.answer = question, answer


def provider() -> str:
    return "claude"


def problems(value, schema: dict, at: str = "answer") -> list[str]:
    """What in the answer does not follow the schema (types, required, enum)."""
    kinds = {"object": dict, "array": list, "string": str, "integer": int, "number": (int, float), "boolean": bool}
    want = schema.get("type")
    if want in kinds and (not isinstance(value, kinds[want]) or want in ("integer", "number") and isinstance(value, bool)):
        return [f"{at}: must be {want}"]
    if "enum" in schema and value not in schema["enum"]:
        return [f"{at}: {value!r} is not one of {', '.join(map(str, schema['enum']))}"]
    out = []
    if want == "object":
        known = schema.get("properties", {})
        out += [f"{at}.{k}: missing" for k in schema.get("required", []) if k not in value]
        for k, v in value.items():
            if k in known:
                out += problems(v, known[k], f"{at}.{k}")
            elif schema.get("additionalProperties") is False:
                out.append(f"{at}.{k}: unknown field")
    if want == "array":
        for i, v in enumerate(value):
            out += problems(v, schema.get("items", {}), f"{at}[{i}]")
    return out


def _ask(system: str, prompt: str, schema: dict, images: list[Path]) -> dict:
    if ask_dir is None:
        raise LLMError("no video is open")
    h = hashlib.sha1(json.dumps([system, prompt, schema], sort_keys=True).encode())
    for p in images:
        h.update(p.read_bytes())
    ask_dir.mkdir(parents=True, exist_ok=True)
    answer, question, wrong = ask_dir / f"{h.hexdigest()[:12]}.json", ask_dir / "question.md", []
    if answer.exists():
        try:
            value = json.loads(answer.read_text(encoding="utf-8-sig"))
            if not (wrong := problems(value, schema)):
                question.unlink(missing_ok=True)
                return value
        except ValueError as e:
            wrong = [f"not valid JSON: {e}"]
    parts = [f"WRITE THE ANSWER AS JSON TO: {answer}"]
    if wrong:
        parts.append("THE LAST ANSWER HAD MISTAKES, CORRECT THE FILE:\n" + "\n".join(f"- {x}" for x in wrong[:20]))
    if images:
        parts.append("LOOK AT THESE PICTURES FIRST:\n" + "\n".join(f"- {p}" for p in images))
    parts += ["# WHAT TO DO\n" + system, "# THE MATERIAL\n" + prompt,
              "# THE JSON SCHEMA OF THE ANSWER\n" + json.dumps(schema, ensure_ascii=False, separators=(",", ":"))]
    question.write_text("\n\n".join(parts) + "\n", encoding="utf-8")
    raise Waiting(question, answer)


def ask_json(system: str, prompt: str, schema: dict, effort: str = "high") -> dict:
    return _ask(system, prompt, schema, [])


def look(system: str, prompt: str, images: list, schema: dict) -> dict:
    return _ask(system, prompt, schema, list(images))


def listen(prompt: str, sounds: list[bytes], schema: dict) -> dict:
    """Short wav pieces and a question, answered by Gemini."""
    key = config.key("GEMINI_API_KEY")
    if not key:
        raise LLMError("no GEMINI_API_KEY")
    parts = [{"inlineData": {"mimeType": "audio/wav", "data": base64.b64encode(b).decode()}} for b in sounds] + [{"text": prompt}]
    model = config.os.getenv("GEMINI_MODEL") or "gemini-3.5-flash"
    try:
        r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", timeout=90,
                          headers={"x-goog-api-key": key}, json={"contents": [{"role": "user", "parts": parts}], "generationConfig": {
                              "temperature": 0, "responseMimeType": "application/json", "responseJsonSchema": schema}})
        r.raise_for_status()
        return json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    except (requests.RequestException, KeyError, IndexError, ValueError) as e:
        raise LLMError(f"Gemini did not answer ({type(e).__name__})") from None
