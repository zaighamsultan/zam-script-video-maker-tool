"""لکھا ہوا ≠ بولا ہوا ≠ دکھایا ہوا۔

اردو ویڈیو میں ایک ہی لفظ کی تین شکلیں ہو سکتی ہیں:
- token: اسکرپٹ میں جیسا لکھا ہے          (2027 / نوکریاں / Naukriyan)
- speak: آواز کو کیا دیا جائے              (ٹو تھاؤزنڈ ٹوئنٹی سیون / نوکریاں)؛ عدد ہمیشہ انگریزی میں: numbers_en.py
- roman: captions اور labels میں کیا دکھے   (2027 / naukriyan)

AI ایک بار پورے اسکرپٹ کا یہ نقشہ بناتا ہے (project/readings.json)؛ اسکرپٹ نہ بدلے تو دوبارہ نہیں پوچھتے۔
"""
from __future__ import annotations

import json
import re
from difflib import SequenceMatcher
from pathlib import Path
from typing import Callable

from . import llm, words_en
from .models import YOUR_TAKE_MARKER, Scene, Script, Word
from .numbers_en import english_numbers

_ARABIC = re.compile(r"[\u0600-\u06FF]")
_MARKS = "۔،؟!?.,:;\"'()"

# ---------------------------------------------------------------- انگریزی لفظ انگریزی ہی بولا جائے

_LATIN_SOUND = [(r"ght", "t"), (r"tion|sion", "sn"), (r"ph", "f"), (r"ch", "c"), (r"sh", "s"), (r"ck", "k"), (r"c(?=[eiy])", "s"), (r"c(?!$)|c$", "k"),
                (r"x", "ks"), (r"q", "k"), (r"z", "s"), (r"g", "j")]
_URDU_SOUND = dict(zip("بپتطٹثسصجگغچخقکدڈذزضظژرڑشفلمنں", "bptttsssjjjckkkddsssssrrsflmnn"))


def _sound_of(word: str) -> str:
    """لفظ کا ڈھانچہ، صرف حروفِ صحیح: century → sntr، سینچری → sncr۔"""
    if _ARABIC.search(word):
        out = "".join(_URDU_SOUND.get(c, "") for c in word)
    else:
        out = word.lower()
        for a, b in _LATIN_SOUND[:3]:
            out = re.sub(a, b, out)
        out = re.sub(r"c?ch|t(?=ure)", "\x01", out)  # sacchi، future
        for a, b in _LATIN_SOUND[4:]:
            out = re.sub(a, b, out)
        out = re.sub(r"[^bptsjkdrflmn\x01]", "", out).replace("\x01", "c")
    out = out.replace("c", "s").replace("f", "p")  # machine میں ch = ش؛ phail میں ph = پھ
    return re.sub(r"(.)\1+", r"\1", out)


def _alike(token: str, speak: str) -> float:
    """دونوں کی آواز کتنی ملتی ہے: 0 سے 1۔"""
    if _ARABIC.search(token) or re.search(r"\d", token) or not _ARABIC.search(speak):
        return 1.0
    a = _sound_of(token)
    if len(a) < 2:
        return 1.0
    return max(SequenceMatcher(None, a, _sound_of(x)).ratio() for x in (speak, speak.replace("ڑ", "ڈ")))


def translated(token: str, speak: str) -> bool:
    """token کی آواز کی جگہ اس کا ترجمہ لکھ دیا گیا؟ (century → صدی، lawyer → وکیل)"""
    return _alike(token, speak) < 0.7


_SOUND_SYSTEM = """You write how a word SOUNDS, in Urdu letters, for a text-to-speech voice. Never its meaning, never a translation:
century -> سینچری (not صدی), scientist -> سائنٹسٹ (not سائنسدان), lawyer -> لائر (not وکیل), craftsman -> کرافٹس مین (not کاریگر).
For a word typed in Roman Urdu write the correct Urdu spelling. Return every word with its number."""


def keep_words(scenes: dict, log: Callable[[str], None] = print) -> None:
    """narration لفظ بہ لفظ: جس لفظ کا ترجمہ ہو گیا اس کی اصل آواز واپس لائیں۔"""
    found = [(e, i, t) for e in scenes.values() for i, (t, s) in enumerate(zip(tokens_of(e["text"]), e["speak"])) if translated(t, s)]
    if not found:
        return
    words = list(dict.fromkeys(t.strip(_MARKS) for _, _, t in found))
    try:
        got = llm.ask_json(_SOUND_SYSTEM, "\n".join(f"{i}\t{w}" for i, w in enumerate(words)), {
            "type": "object", "properties": {"words": {"type": "array", "items": {"type": "object", "properties": {"i": {"type": "integer"}, "sound": {"type": "string"}},
                                                                                  "required": ["i", "sound"], "additionalProperties": False}}},
            "required": ["words"], "additionalProperties": False}, effort="low")["words"]
        sounds = {words[x["i"]]: x["sound"].strip(_MARKS + " ") for x in got if 0 <= x["i"] < len(words)}
    except llm.LLMError:
        sounds = {}
    for e, i, token in found:
        bare, old = token.strip(_MARKS), e["speak"][i]
        new = sounds.get(bare, "")
        if not new or translated(bare, new):
            # AI دوبارہ بھی وہی لکھے اور آواز قریب ہو تو وہی درست ہے (بلاوجہ نئی آواز نہ بنے)؛ ورنہ جیسا لکھا تھا
            same = old.strip(_MARKS)
            new = same if new == same and _alike(bare, same) >= 0.6 else bare
        e["speak"][i] = new + old[len(old.rstrip(_MARKS)):]
    log(f"   🗣️ یہ الفاظ ترجمہ ہونے سے بچائے: {', '.join(words)}")


# ---------------------------------------------------------------- AI سے نقشہ

_SCHEMA = {
    "type": "object",
    "properties": {
        "scenes": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "id": {"type": "integer"},
                "words": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"i": {"type": "integer"}, "speak": {"type": "string"}, "roman": {"type": "string"}},
                    "required": ["i", "speak", "roman"], "additionalProperties": False,
                }},
            },
            "required": ["id", "words"], "additionalProperties": False,
        }},
        "labels": {"type": "array", "items": {
            "type": "object",
            "properties": {"i": {"type": "integer"}, "roman": {"type": "string"}},
            "required": ["i", "roman"], "additionalProperties": False,
        }},
    },
    "required": ["scenes", "labels"], "additionalProperties": False,
}

_SYSTEM = """You prepare Urdu/Hindi video narration for a text-to-speech voice and for on-screen captions.
You get each scene as numbered words. For EVERY word return exactly one entry with the same number i:

speak = what the voice must read so it sounds like a natural Urdu speaker:
- Urdu word already written correctly: copy it unchanged (keep its punctuation).
- Word typed in Roman Urdu ("naukriyan"): write it in correct Urdu script.
- Wrong or odd spelling that a voice would mispronounce: write the standard Urdu spelling
  (e.g. "انوسار" -> "انُسار", "بھینکر" -> "بھَیَنکر").
- Real English words written in English inside an English sentence: copy unchanged.
- Numbers, years and signs of mathematics are always SAID IN ENGLISH, also inside an Urdu sentence. Write the English sound in Urdu
  letters: "8" -> "اَیٹ" (never "ایٹ", it is heard as "eat"), "10" -> "ٹَین", "2027" -> "ٹو تھاؤزنڈ ٹوئنٹی سیون", "50%" -> "ففٹی پرسنٹ". Never "دس" or "دو ہزار".
  Only a number the script itself writes as an Urdu word ("do hazaar", "سو") stays Urdu.
- English words of mathematics and science (percent, million, plus, point, zero, average) keep their English sound in Urdu letters.
- An English word typed in an Urdu sentence keeps its English SOUND, never its Urdu meaning: "century" -> "سینچری" (not "صدی"),
  "scientist" -> "سائنٹسٹ" (not "سائنسدان"), "lawyer" -> "لائر" (not "وکیل"), "craftsman" -> "کرافٹس مین" (not "کاریگر").
- A word with two readings gets its vowel mark, so that the voice cannot guess: "اِس" / "اُس", "اِن" / "اُن", "مِل" / "مَل", "کِیا" / "کیا".
  Read the sentence first and choose the reading that is meant. "ke" / "keh" between two halves of a sentence ("sach yeh hai, ke barish ...") is "کہ",
  after a noun ("Google ke mutabiq") it is "کے". Words with only one reading stay without marks.
- Short forms are written as they are said: "NASA" -> "ناسا", "AI" -> "اے آئی", "DNA" -> "ڈی این اے".
- Never add, drop, merge or translate words. Never change the meaning.

roman = the same word for captions in everyday Roman Urdu, as people type it on WhatsApp:
- "نوکریاں" -> "naukriyan", "کیوں" -> "kyun", "ہے۔" -> "hai." English-origin words get normal English spelling
  ("ہسٹری" -> "history", "سپر" -> "super", "ماڈلز" -> "models"). Digits stay digits. Keep punctuation, in Latin form.
- No diacritics, no Urdu letters. Lower case, but capitalise the first word of a sentence and real names; "AI" is "AI"
  (for "اے آئی", which is two words, return "A" and "I").

labels = short on-screen titles. Return each one TRANSLATED into simple English, in the field roman, same number i:
"استاد" or "Ustad" -> "Teacher", "بڑھئی" -> "Carpenter", "نوکریاں" -> "Jobs", "1000 سال" -> "1000 Years". 1 to 5 words, first letter capital."""


def _texts(script: Script) -> list[str]:
    """اسکرین پر آنے والے سب اردو text (narration کے علاوہ)۔"""
    out: list[str] = [script.title]
    for s in script.scenes:
        out.append(s.on_screen_text)
        for c in s.cards:
            out += [str(c.get("text", "")), str(c.get("sub", ""))]
        for m in s.motions():
            out += [m.get("text", ""), *(i["label"] for i in m.get("items", []))]
    return [t for t in dict.fromkeys(out) if t and (_ARABIC.search(t) or words_en.label_en(t) not in (None, t) or words_en.is_urdu(t))]


def tokens_of(narration: str) -> list[str]:
    return narration.replace(YOUR_TAKE_MARKER, "").split()


def _ask(scenes: list[Scene], labels: list[str]) -> dict:
    lines = [f"SCENE {s.id}\n" + "\n".join(f"{i}\t{t}" for i, t in enumerate(tokens_of(s.narration))) for s in scenes]
    prompt = "\n\n".join(lines) + "\n\nLABELS\n" + "\n".join(f"{i}\t{t}" for i, t in enumerate(labels))
    return llm.ask_json(_SYSTEM, prompt, _SCHEMA, effort="low")


def _from_narration(labels: list[str], script: Script, scenes: dict) -> dict:
    """label کے سب لفظ narration میں آ چکے ہوں تو وہیں سے Roman شکل لیں (AI سے پوچھنے کی ضرورت نہیں)۔"""
    known = {}
    for s in script.scenes:
        e = scenes.get(str(s.id))
        for token, roman in zip(tokens_of(s.narration), e["roman"] if e else []):
            if not _ARABIC.search(roman):
                known.setdefault(token.strip(_MARKS), roman.strip(_MARKS))
    out = {}
    for label in labels:
        words = [known.get(w.strip(_MARKS)) for w in label.split()]
        if words and all(words):
            out[label] = " ".join(w[0].upper() + w[1:] for w in words)
    return out


def _same(text: str) -> str:
    """موازنے کے لیے: بڑے چھوٹے حروف، نشان، اور "A I" / "AI" کا فرق نہ رہے۔"""
    words = [w for w in (re.sub(r"[^\w]", "", w).lower() for w in text.split()) if w]
    return re.sub(r"\ba i\b", "ai", " ".join(words))


def _join_ai(tokens: list[str], entry: dict) -> tuple[list[str], list[str]]:
    """پرانے اندراج کے "A" + "I" کو نئی script کے ایک لفظ "AI" پر بٹھائیں۔"""
    speak, roman = list(entry["speak"]), list(entry["roman"])
    for i in range(len(tokens)):
        if _same(tokens[i]) == "ai" and i + 1 < len(roman) and _same(" ".join(roman[i:i + 2])) == "ai":
            speak[i:i + 2] = [" ".join(speak[i:i + 2])]
            roman[i:i + 2] = ["".join(roman[i:i + 2])]
    return speak, roman


def ensure(script: Script, project: Path, demo: bool, log: Callable[[str], None] = print) -> dict:
    """{"scenes": {"1": {"speak": [...], "roman": [...]}}, "labels": {اردو: roman}}؛ ضرورت نہ ہو تو خالی۔

    جو سین یا label پہلے تیار ہو چکے وہ محفوظ رہتے ہیں؛ AI سے صرف نئی یا بدلی ہوئی چیز پوچھی جاتی ہے۔"""
    mode = script.options.get("caption_script")
    if demo or script.language != "ur" or mode not in ("roman", "urdu"):
        return {}
    file = project / "readings.json"
    old = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    scenes = {str(s.id): e for s in script.scenes
              if (e := old.get("scenes", {}).get(str(s.id))) and e.get("text") == s.narration}
    for e in scenes.values():  # پہلے کے پراجیکٹس میں عدد دوسرے طریقے سے لکھے تھے
        if len(tokens := tokens_of(e["text"])) == len(e["speak"]):
            e["speak"] = english_numbers(tokens, e["speak"])
    keep_words(scenes, log)
    wanted = _texts(script)
    # اسکرین کے labels ہمیشہ انگریزی میں ("Teacher")، captions Roman Urdu میں؛ پرانی فائلوں کے Roman labels نہیں چلتے
    labels = {t: old["labels_en"][t] for t in wanted if t in old.get("labels_en", {})}
    labels |= {t: en for t in wanted if t not in labels and (en := words_en.label_en(t))}
    new_scenes = [s for s in script.scenes if str(s.id) not in scenes]
    new_labels = [t for t in wanted if t not in labels]
    if not new_scenes and not new_labels:
        file.write_text(json.dumps({"scenes": scenes, "labels_en": labels}, ensure_ascii=False, indent=1), encoding="utf-8")
        return {"scenes": scenes, "labels": labels}
    log("🗣️ تلفظ اور Roman Urdu captions تیار ہو رہے ہیں...")
    try:
        raw = _ask(new_scenes, new_labels)
    except llm.LLMError as e:
        # Roman حروف میں لکھی اردو کو آواز غلط پڑھے گی: credits خرچ ہونے سے پہلے رک جائیں
        if any(not _ARABIC.search(s.narration) for s in new_scenes):
            raise llm.LLMError("Roman Urdu script کا تلفظ ابھی نہیں بن سکا، اس لیے آواز نہیں بنائی گئی (کوئی credit خرچ نہیں ہوا)۔ "
                               f"کچھ دیر بعد دوبارہ کوشش کریں، یا script اردو حروف میں دیں۔ وجہ: {e}") from e
        log(f"⚠️ {len(new_scenes)} سین اور {len(new_labels)} labels کا ترجمہ ابھی نہیں بن سکا: {e}")
        raw = None
    got = clean(new_scenes, new_labels, raw or {"scenes": [], "labels": []}, log if raw else lambda _: None)
    keep_words(got["scenes"], log)
    data = {"scenes": scenes | got["scenes"], "labels": labels | got["labels"]}
    if raw:  # AI ناکام ہو تو محفوظ نہ کریں، اگلی بار پھر کوشش ہو
        file.write_text(json.dumps({"scenes": data["scenes"], "labels_en": data["labels"]}, ensure_ascii=False, indent=1), encoding="utf-8")
    else:  # انگریزی نہ ملے تو کم از کم Roman حروف
        data["labels"] |= _from_narration(new_labels, script, data["scenes"])
    return data


def clean(todo: list[Scene], labels: list[str], raw: dict, log: Callable[[str], None] = print) -> dict:
    """AI کا جواب جانچیں: ہر لفظ کا جواب نہ ہو تو وہ لفظ اصل حالت میں رہے۔"""
    by_id = {s["id"]: {w["i"]: w for w in s["words"]} for s in raw["scenes"]}
    scenes = {}
    for s in todo:
        tokens, got = tokens_of(s.narration), by_id.get(s.id, {})
        speak = english_numbers(tokens, [(got.get(i, {}).get("speak") or t).strip() or t for i, t in enumerate(tokens)])
        roman = [(got.get(i, {}).get("roman") or t).strip() or t for i, t in enumerate(tokens)]
        if got and len(got) < len(tokens):
            log(f"   ⚠️ سین {s.id}: {len(tokens) - len(got)} الفاظ کی Roman شکل نہیں ملی")
        scenes[str(s.id)] = {"text": s.narration, "speak": speak, "roman": roman}
    names = {l["i"]: l["roman"].strip() for l in raw["labels"]}
    return {"scenes": scenes, "labels": {t: names.get(i) or t for i, t in enumerate(labels)}}


# ---------------------------------------------------------------- آواز کی timing کو دکھائے جانے والے الفاظ پر

def display_words(words: list[Word], tokens: list[str], speak: list[str], shown: list[str]) -> list[Word]:
    """آواز "ٹو تھاؤزنڈ ٹوئنٹی سیون" چار لفظوں میں بولتی ہے؛ caption میں ایک ہی لفظ "2027" رہے۔"""
    if speak == tokens == shown or not words:
        return words
    counts = [len(s.split()) for s in speak]
    total = sum(counts)
    out, at = [], 0
    for token, text, n in zip(tokens, shown, counts):
        # گنتی ایک نہ ہو (نایاب) تو تناسب سے
        a = min(len(words) - 1, at * len(words) // total)
        b = min(len(words) - 1, max(a, (at + n) * len(words) // total - 1))
        at += n
        if out and out[-1].text == "A" and re.match(r"I\W*$", text):  # "اے آئی" دو لفظ ہیں، caption میں ایک: AI
            out[-1] = Word("A" + text, out[-1].start, words[b].end, raw=out[-1].raw)
            continue
        out.append(Word(text, words[a].start, words[b].end, raw=token))
    return out
