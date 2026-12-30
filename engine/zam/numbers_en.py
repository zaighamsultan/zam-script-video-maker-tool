"""عدد ہمیشہ انگریزی میں بولے جائیں: 2027 → two thousand twenty seven، 50% → fifty percent۔

اردو جملے میں انگریزی لفظ لکھ کر بھیجیں تو آواز (ElevenLabs) انہیں خود اردو بنا دیتی ہے ("do hazaar sattaees")۔
اس لیے اردو narration میں انگریزی آواز اردو حروف میں لکھی جاتی ہے: "ٹو تھاؤزنڈ ٹوئنٹی سیون"؛ ترجمے کی گنجائش ہی نہیں رہتی۔
"""
from __future__ import annotations

import re

_ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
         "sixteen seventeen eighteen nineteen").split()
_TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split()
_SCALES = [(10 ** 12, "trillion"), (10 ** 9, "billion"), (10 ** 6, "million"), (1000, "thousand"), (100, "hundred")]

# انگریزی لفظ → وہی آواز اردو حروف میں
# The small mark (zabar) matters: "ایٹ" is read as "eight" one time and as "eat" the next, "ٹین" as "ten" or "teen". The mark
# makes the right reading much more likely; whether it was really said right is heard afterwards (hearing.py).
_SOUND = dict(zip(
    _ONES, "زیرو ون ٹو تھری فور فائیو سِکس سیون اَیٹ نائن ٹَین الیون ٹویلو تھرٹین فورٹین ففٹین سِکسٹین سیونٹین اَیٹین نائنٹین".split())) | {
    "twenty": "ٹوئنٹی", "thirty": "تھرٹی", "forty": "فورٹی", "fifty": "ففٹی", "sixty": "سِکسٹی", "seventy": "سیونٹی",
    "eighty": "اَیٹی", "ninety": "نائنٹی", "hundred": "ہنڈریڈ", "thousand": "تھاؤزنڈ", "million": "ملین", "billion": "بلین",
    "trillion": "ٹریلین", "oh": "او", "point": "پوائنٹ", "percent": "پرسنٹ", "times": "ٹائمز", "plus": "پلس", "minus": "مائنس",
    "equals": "اِیکولز", "divided": "ڈیوائیڈڈ", "by": "بائے", "to": "ٹو", "degrees": "ڈگریز", "dollars": "ڈالرز", "dollar": "ڈالر",
    "euros": "یوروز", "pounds": "پاؤنڈز", "rupees": "روپیز",
    "first": "فرسٹ", "second": "سیکنڈ", "third": "تھرڈ", "fifth": "ففتھ", "eighth": "اَیٹتھ", "ninth": "نائنتھ", "twelfth": "ٹویلفتھ",
}
# the same words written out in the script; "to", "point" or "second" are left alone, they can be Urdu or something else
_WRITTEN = {"eight", "ten", "eighteen", "eighty", "eighth"}
_LETTERS = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ",
                    "اے بی سی ڈی ای ایف جی ایچ آئی جے کے ایل ایم این او پی کیو آر ایس ٹی یو وی ڈبلیو ایکس وائی زیڈ".split()))
_ORDINAL = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth", "nine": "ninth", "twelve": "twelfth"}
_MONEY = {"$": "dollars", "€": "euros", "£": "pounds", "₹": "rupees"}
_SYMBOLS = {"+": "plus", "=": "equals", "×": "times", "*": "times", "÷": "divided by", "%": "percent"}
_URDU_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "0123456789" * 2)
_BIG = {"hazaar", "hazar", "ہزار", "lakh", "لاکھ", "crore", "karor", "کروڑ", "arab", "ارب", "thousand", "million", "ملین", "billion", "بلین", "trillion", "ٹریلین"}
# ان سے پہلے چار ہندسے گنتی ہیں، سال نہیں: "1250 rupay"
_COUNTED = _BIG | {"rupay", "rupees", "rupaye", "rupee", "rs", "روپے", "روپیہ", "dollar", "dollars", "ڈالر", "log", "لوگ", "logon", "لوگوں", "people", "km", "kilometer",
                   "کلومیٹر", "meter", "میٹر", "feet", "foot", "فٹ", "kg", "kilo", "کلو", "gram", "گرام", "saal", "سال", "years", "din", "دن", "days", "ghante", "گھنٹے",
                   "hours", "minute", "منٹ", "second", "سیکنڈ", "guna", "گنا", "baar", "بار", "times", "degree", "ڈگری", "watt", "واٹ", "calories", "کیلوریز"}
_NUMBER = re.compile(r"([$€£₹])?(\d[\d,]*(?:\.\d+)?)((?:st|nd|rd|th|s|x|X|k)(?![A-Za-z])|%|×|°)?")


def count_words(n: int) -> str:
    """گنتی: 12500 → twelve thousand five hundred۔"""
    if n < 20:
        return _ONES[n]
    if n < 100:
        return _TENS[n // 10] + (f" {_ONES[n % 10]}" if n % 10 else "")
    size, name = next(x for x in _SCALES if n >= x[0])
    head, rest = divmod(n, size)
    return f"{count_words(head)} {name}" + (f" {count_words(rest)}" if rest else "")


def year_words(n: int) -> str:
    """سال جیسے لوگ بولتے ہیں: 2027 → two thousand twenty seven، 1947 → nineteen forty seven۔"""
    if n >= 2000 or n % 1000 == 0:
        return count_words(n)
    hundred, rest = divmod(n, 100)
    if not rest:
        return f"{count_words(hundred)} hundred"
    return f"{count_words(hundred)} {'oh ' if rest < 10 else ''}{count_words(rest)}"


def _ordinal(words: str) -> str:
    *head, last = words.split()
    last = _ORDINAL.get(last) or (last[:-1] + "ieth" if last.endswith("y") else last + "th")
    return " ".join([*head, last])


def _value(digits: str, year: bool) -> str:
    whole, _, part = digits.partition(".")
    plain = whole.replace(",", "")
    if len(plain) > 1 and plain[0] == "0" or len(plain) > 15:  # 007، فون نمبر
        words = " ".join(_ONES[int(d)] for d in plain)
    elif year and "," not in whole and not part and len(plain) == 4 and 1000 <= int(plain) < 2100:
        words = year_words(int(plain))
    else:
        words = count_words(int(plain))
    return words + (" point " + " ".join(_ONES[int(d)] for d in part) if part else "")


def _say(token: str, counted: bool) -> tuple[str, str]:
    """ایک لفظ کے عدد انگریزی میں۔ واپس: (لفظ، پیسے کا نام جو بعد میں آئے)۔"""
    money = ""

    def one(m: re.Match) -> str:
        nonlocal money
        sign, digits, end = m.group(1), m.group(2), m.group(3) or ""
        tail = "," if digits.endswith(",") else ""
        digits = digits.rstrip(",")
        words = _value(digits, year=not counted and not sign and end in ("", "s"))
        if end in ("st", "nd", "rd", "th"):
            words = _ordinal(words)
        elif end == "s":  # 1990s → nineteen nineties
            words = words[:-1] + "ies" if words.endswith("y") else words + "s"
        else:
            words += {"x": " times", "X": " times", "×": " times", "%": " percent", "°": " degrees", "k": " thousand"}.get(end, "")
        if sign:
            money = _MONEY[sign]
        return f" {words} {tail}"

    text = re.sub(r"(?<=\d)\s*[-–]\s*(?=[$€£₹]?\d)", " to ", token)          # 10-20
    text = re.sub(r"(?<=\d):00\b", "", text)
    text = re.sub(r"(?<=\d):0(?=\d)", " oh ", text)                           # 9:05
    text = re.sub(r"(?<=\d):(?=\d)", " ", text)                               # 9:30
    text = re.sub(r"\b24/7\b", "24 7", text)
    text = re.sub(r"(?<=\d)/(?=\d)", " by ", text)
    text = re.sub(r"^[-−](?=\d)", "minus ", text)
    text = _NUMBER.sub(one, text)
    text = re.sub(r"\s+([,.،۔؟?!:;)\]”\"'])", r"\1", re.sub(r"([(\[“\"'])\s+", r"\1", " ".join(text.split())))
    return re.sub(r"(?<=[A-Za-z])-(?=\s|$)|(?:(?<=\s)|^)-(?=[A-Za-z])", "", text).strip(), money


_CLOSE = str.maketrans({",": "،", ";": "؛", "?": "؟"})


def _in_urdu(text: str) -> str:
    """two thousand → ٹو تھاؤزنڈ؛ GPT → جی پی ٹی۔"""
    def word(m: re.Match) -> str:
        w = m.group(0)
        if w in _SOUND:
            return _SOUND[w]
        base = next((s for s in ("th", "ies", "s") if w.endswith(s) and (w[:-len(s)] in _SOUND or w[:-len(s)] + "y" in _SOUND)), "")
        if w.endswith("ieth") and w[:-4] + "y" in _SOUND:
            return _SOUND[w[:-4] + "y"] + "تھ"
        if base:
            stem = _SOUND.get(w[:-len(base)]) or _SOUND[w[:-len(base)] + "y"]
            return stem + {"th": "تھ", "ies": "ز", "s": "ز"}[base]
        if w.isupper() and len(w) <= 5:
            return " ".join(_LETTERS[c] for c in w)
        return w
    out = re.sub(r"[A-Za-z]+", word, text).translate(_CLOSE)
    return re.sub(r"\.(?=$|\s)", "۔", out)


def english_numbers(tokens: list[str], speak: list[str]) -> list[str]:
    """tokens: اسکرپٹ کے لفظ؛ speak: آواز کو جانے والے لفظ۔ ہر عدد اور حساب کے نشان کی جگہ انگریزی بول۔
    جو عدد user نے خود لفظوں میں لکھا ہے ("do hazaar") وہ نہیں بدلتا: narration لفظ بہ لفظ رہتی ہے۔"""
    urdu = bool(re.search(r"[\u0600-\u06FF]", " ".join(speak)))
    plain = [t.translate(_URDU_DIGITS) for t in tokens]
    out, later = list(speak), ""
    for i, t in enumerate(plain):
        after = plain[i + 1] if i + 1 < len(plain) else ""
        before = plain[i - 1] if i else ""
        big = after.strip("۔،؟!?.,:;\"'()").lower() in _BIG
        words = ""
        if re.search(r"\d", t):
            words, money = _say(t, after.strip("۔،؟!?.,:;\"'()").lower() in _COUNTED)
            if money and big:  # "$5 billion" → five billion dollars
                later = money
            elif money:
                body = words.rstrip(".,،۔؟?!")
                words = f"{body} {money}{words[len(body):]}"
        elif t in _SYMBOLS:
            words = _SYMBOLS[t]
        elif re.search(r"\d", before) and re.search(r"\d", after) and t in ("-", "−", "x", "X", "/"):
            words = {"-": "minus", "−": "minus", "/": "divided by"}.get(t, "times")
        elif later:
            body = out[i].rstrip(".,،۔؟?!")
            out[i] = f"{body} {_in_urdu(later) if urdu else later}{out[i][len(body):]}"
            later = ""
        elif urdu and (bare := t.strip("۔،؟!?.,:;\"'()").lower()) in _WRITTEN:
            words = t.lower().replace(bare, bare, 1)
        if words:
            out[i] = _in_urdu(words) if urdu else words
    return out
