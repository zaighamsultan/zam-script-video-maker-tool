"""The proof: one line of a real source, seen on paper while a marker runs over it, so that the viewer can check what the video says.

Nothing here is taken on trust. The words must stand exactly like this on the page that is named: the engine opens the page and looks for them. What it
cannot find, or cannot open, does not get into a video as a source. Only a short line is quoted, with its source, the title of the page and the address.

When no trustworthy page says it, the line may be the channel's own (source, title, date and url empty). Then the paper says KEY POINT and names nobody."""
from __future__ import annotations

import html
import json
import re
from datetime import date
from urllib.parse import urlparse

import requests

from .models import Asset, Script

KEYS = ("quote", "source", "title", "date", "url")
MOST = 14  # words of a quote: enough for a fact, short enough to be read, and to stay a quotation
SCHEMA = {"type": "object", "properties": {"scene": {"type": "integer"}, **{k: {"type": "string"} for k in KEYS}}, "required": ["scene", *KEYS], "additionalProperties": False}
_POST = re.compile(r"(?:^|\.)(?:x|twitter)\.com$")
_AGENT = {"User-Agent": "Mozilla/5.0 (compatible; video fact check)", "Accept-Language": "en,*;q=0.5"}


def _flat(text: str) -> str:
    """Only what is read: no marks, no difference between kinds of quotes, dashes and spaces."""
    text = re.sub(r"(?<=\d)[,.\u202f\u00a0](?=\d{3}\b)", "", text.lower())
    return " ".join(re.findall(r"\w+", re.sub(r"['’‘`]", "", text)))


def page(url: str) -> str:
    """What a person reads on this page. A post on X is asked for through the public way X gives to everybody who embeds it."""
    if _POST.search(urlparse(url).netloc.lower()):
        r = requests.get("https://publish.twitter.com/oembed", params={"url": url, "omit_script": "1"}, headers=_AGENT, timeout=25)
        r.raise_for_status()
        a = r.json()
        raw = f"{a.get('author_name', '')} {a.get('html', '')}"
    else:
        r = requests.get(url, headers=_AGENT, timeout=25)
        r.raise_for_status()
        if "html" not in r.headers.get("content-type", "html") and "text" not in r.headers.get("content-type", ""):
            raise requests.RequestException("not a page with text")
        if "charset" not in r.headers.get("content-type", "").lower():
            r.encoding = r.apparent_encoding
        raw = r.text
    raw = re.sub(r"<(script|style|noscript|template)\b.*?</\1>", " ", raw, flags=re.S | re.I)
    raw = re.sub(r"</?(?:b|i|em|strong|a|span|mark|u)\b[^>]*>", "", raw, flags=re.I)  # they stand inside a word or a sentence
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", raw)).replace("\u00ad", "").split())


def own_line(p: dict) -> bool:
    """No source at all: the channel's own words, shown as its own."""
    return not any(str(p.get(k, "")).strip() for k in ("source", "title", "url"))


def problem(p: dict) -> str:
    """Why this proof cannot be shown; empty when its words really stand on its page."""
    if own_line(p):
        words = p["quote"].split()
        return "" if 3 <= len(words) <= MOST and not re.search(r"[\"“”«»]|\b(?:according to|says|said)\b", p["quote"], re.I) else \
            f"an own line has 3 to {MOST} words, without quotation marks and without naming anybody who is said to have said it"
    if missing := [k for k in ("quote", "source", "title", "url") if not str(p.get(k, "")).strip()]:
        return f"the proof has no {', '.join(missing)}"
    words = p["quote"].split()
    if not 3 <= len(words) <= MOST:
        return f"the quote has {len(words)} words; take 3 to {MOST} that stand together on the page"
    if not re.match(r"https://[^\s/]+\.[^\s/]+", p["url"]):
        return "the address must be the full https address of the page"
    try:
        text = _flat(page(p["url"]))
    except (requests.RequestException, ValueError) as e:
        return f"the page {p['url']} cannot be opened ({type(e).__name__}); take another trustworthy page that says it"
    if f" {_flat(p['quote'])} " not in f" {text} ":
        return f"\"{p['quote']}\" does not stand like this on {p['url']}; copy the words exactly as they are there, without leaving any out"
    return ""


def clean(p: dict) -> dict:
    return {k: " ".join(str(p.get(k, "")).replace("|", "/").split())[:300] for k in KEYS}


def parse(value: str) -> dict:
    """Proof: words | source | title of the page | date | https address"""
    parts = [x.strip() for x in value.split("|")]
    return clean(dict(zip(KEYS, parts))) if len(parts) == len(KEYS) else clean({"quote": parts[0], "source": parts[1] if len(parts) > 2 else "", "url": parts[-1]})


def line(p: dict) -> str:
    return "Proof: " + " | ".join(p[k] for k in KEYS)


def check(script: Script) -> list[str]:
    """Opens every page that is not checked yet, and notes the day; what is wrong comes back in words."""
    out = []
    for s in script.scenes:
        if s.proof and not s.proof.get("checked"):
            if wrong := problem(s.proof):
                out.append(f"scene {s.id}: {wrong}")
            else:
                s.proof["checked"] = date.today().isoformat()
    return out


def const(p: dict) -> str:
    """The line that stands in the scene file, letter for letter: nobody types a source by hand."""
    return "const PROOF = " + json.dumps({**{k: p[k] for k in KEYS}, "checked": p.get("checked", "")}, ensure_ascii=False) + ";"


def ledger(script: Script) -> list[Asset]:
    return [Asset(s.id, "quote", s.proof["source"], s.proof["title"], s.proof["source"], s.proof["url"], "Short quotation with its source", "", extra={"quote": s.proof["quote"], "checked": s.proof.get("checked", "")})
            for s in script.scenes if s.proof and not own_line(s.proof)]
