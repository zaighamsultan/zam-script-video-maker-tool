"""AI کے بغیر کام آنے والی چھوٹی لغت: اردو / Roman Urdu / انگریزی لفظ → اسکرین کا انگریزی label، اور بی رول کی تلاش۔"""
from __future__ import annotations

import re


def _table(rows: list[tuple[str, object]]) -> dict:
    return {w: value for words, value in rows for w in words.split()}


# پیشے: (label، clip کی تلاش)
JOBS: dict[str, tuple[str, str]] = _table([
    ("doctor doctors daktar ڈاکٹر ڈاکٹرز", ("Doctor", "doctor stethoscope patient")),
    ("teacher teachers ustad ustaad استاد ٹیچر", ("Teacher", "teacher writing blackboard")),
    ("mechanic mechanics مکینک", ("Mechanic", "motorcycle mechanic")),
    ("carpenter carpenters barhai badhai بڑھئی", ("Carpenter", "carpenter planing wood")),
    ("farmer farmers kisan kisaan کسان", ("Farmer", "farmer field harvest")),
    ("driver drivers ڈرائیور", ("Driver", "truck driver road")),
    ("lawyer lawyers wakeel vakeel وکیل", ("Lawyer", "lawyer reading documents")),
    ("engineer engineers انجینئر", ("Engineer", "engineer construction site")),
    ("artist artists painter musawwir مصور", ("Artist", "artist painting canvas")),
    ("writer writers likhari لکھاری", ("Writer", "writing pen paper")),
    ("nurse nurses نرس", ("Nurse", "nurse hospital")),
    ("chef cook bawarchi باورچی", ("Chef", "chef cooking kitchen")),
    ("baker nanbai نانبائی", ("Baker", "baking bread oven")),
    ("tailor tailors darzi درزی", ("Tailor", "sewing machine fabric")),
    ("programmer programmers coder coders developer", ("Coder", "programmer typing code")),
    ("scientist scientists سائنسدان", ("Scientist", "scientist laboratory microscope")),
    ("potter kumhar کمہار", ("Potter", "pottery wheel hands")),
    ("mazdoor worker workers labourer مزدور", ("Worker", "construction workers site")),
])

# اسکرین کے عام labels (پیشوں کے علاوہ)
_LABELS: dict[str, str] = _table([
    ("sab سب sabhi", "Everyone"), ("aag آگ", "Fire"), ("pahiya pahiyah پہیہ", "Wheel"), ("bijli بجلی", "Electricity"),
    ("naukri naukriyan نوکری نوکریاں jobs", "Jobs"), ("maeeshat maishat معیشت اکانومی economy", "Economy"),
    ("paisa paise پیسہ پیسے", "Money"), ("raftaar raftar رفتار", "Speed"), ("waqt وقت", "Time"), ("ilm علم", "Knowledge"),
    ("dimagh دماغ", "Brain"), ("dil دل", "Heart"), ("neend نیند", "Sleep"), ("khwab خواب", "Dream"), ("dard درد", "Pain"),
    ("khushi خوشی", "Joy"), ("khatra خطرہ", "Danger"), ("mustaqbil مستقبل", "Future"), ("maazi ماضی", "Past"),
    ("insan انسان", "Human"), ("machine مشین", "Machine"), ("duniya دنیا", "World"), ("zameen زمین", "Earth"),
    ("sooraj suraj سورج", "Sun"), ("chaand چاند", "Moon"), ("samundar سمندر", "Ocean"), ("pani پانی", "Water"),
    ("kitab کتاب", "Book"), ("internet انٹرنیٹ", "Internet"), ("computer کمپیوٹر", "Computer"), ("fizix فزکس physics", "Physics"),
    ("kaam کام", "Work"), ("ghar makaan makan گھر", "Home"), ("almari almaari الماری", "Cupboard"), ("kahani kahaniyan کہانی", "Story"), ("khayal خیال", "Care"), ("haqeeqat حقیقت", "The Truth"), ("insaniyat انسانیت", "Humanity"), ("chaabi chabi چابی", "Key"), ("taala tala تالا", "Lock"), ("darwaza دروازہ", "Door"),
    ("dost دوست", "Friends"), ("mohalla mohallay محلہ", "Neighbourhood"), ("khandan parivaar خاندان", "Family"), ("kaghaz kaaghaz کاغذ", "Paper"), ("yaadein yaad یاد", "Memory"),
    ("safar سفر", "Journey"), ("rasta raasta راستہ", "The Road"), ("bachpan بچپن", "Childhood"), ("sarhad سرحد", "Border"), ("khat خط", "Letter"), ("ammi maa ماں امی", "Mother"), ("beta بیٹا", "Son"), ("pota پوتا", "Grandson"), ("shehar شہر", "City"), ("jang جنگ", "War"), ("aman امن", "Peace"),
    ("sawal سوال", "The question"), ("dekhiye دیکھیے دیکھیں", "Watch"), ("taleem تعلیم", "Education"), ("sehat صحت", "Health"),
    ("bhaap بھاپ", "Steam"), ("inqilab انقلاب", "Revolution"),
])
_PHRASES = {"چھاپہ خانہ": "Printing Press", "chhapa khana": "Printing Press", "ڈیٹا سینٹر": "Data center",
            "ساری رات": "All night", "دروازہ کھل رہا ہے": "The door is opening", "اندر جائیں گے؟": "Will you walk in?"}
_UNIT = {"saal": "Years", "sal": "Years", "سال": "Years", "guna": "x", "گنا": "x", "fisad": "%", "فیصد": "%", "din": "Days", "دن": "Days"}


def label_en(text: str) -> str | None:
    """چھوٹے label کا انگریزی؛ یقین نہ ہو تو None۔"""
    key = text.strip()
    if key.lower() in _PHRASES or key in _PHRASES:
        return _PHRASES.get(key) or _PHRASES[key.lower()]
    words = [w.strip("۔،؟!?.,:").lower() for w in key.split()]
    if len(words) == 2 and re.fullmatch(r"[\d,]+", words[0]) and words[1] in _UNIT:
        unit = _UNIT[words[1]]
        return f"{words[0]}{unit}" if len(unit) == 1 else f"{words[0]} {unit}"
    if len(words) != 1:
        return None
    return JOBS[words[0]][0] if words[0] in JOBS else _LABELS.get(words[0])


_ENGLISH = re.compile(r"(programmer|developer|painter|labourer|cook)s?", re.I)  # یہ خود انگریزی ہیں؛ بدلنے کی ضرورت نہیں


def name_en(label: str) -> str:
    """اسکرین کا نام: Roman Urdu یا اردو ہو تو انگریزی، ورنہ جوں کا توں (Paisa → Money، Programmer → Programmer)۔"""
    en = label_en(label)
    return en if en and en[:4].lower() != label.strip()[:4].lower() and not _ENGLISH.fullmatch(label.strip()) else label


# narration کا لفظ → اصلی فوٹیج
FOOTAGE: dict[str, str] = _table([
    ("ai اے machine machines مشین robot robots روبوٹ", "robot arm factory"),
    ("data server servers سرور سرورز model models ماڈلز", "data center servers"),
    ("science سائنس progress research tehqeeq تحقیق", "laboratory microscope"),
    ("jobs job naukriyan naukri نوکریاں جابز office", "office workers typing"),
    ("economy اکانومی معیشت money paisa پیسہ paise", "counting money hands"),
    ("log logon لوگ لوگوں people insan انسان humans human", "busy market street"),
    ("duniya دنیا world zameen زمین earth", "earth from space"),
    ("history ہسٹری تاریخ tareekh ancient", "old stone ruins"),
    ("bijli بجلی electricity electric power", "power lines sunset"), ("chip chips microchip microchips چپس چپ", "microchip circuit closeup"),
    ("tasveer tasveerein تصویر تصویریں picture pictures image images photo", "artist painting canvas"),
    ("comment comments کمنٹ کمنٹس subscribe سبسکرائب batayein بتائیں", "hands typing phone"), ("opinion rai raye رائے", "person thinking window"),
    ("saal سال year years waqt وقت time", "old clock closeup"),
    ("phone video ویڈیو subscribe follow", "person using smartphone"),
    ("cat cats billi بلی", "cat closeup"), ("dog dogs kutta کتا", "dog running field"),
    ("sleep neend نیند dream dreams khwab خواب", "person sleeping bed"),
    ("brain dimagh dimag دماغ mind", "human brain scan"), ("heart dil دل", "heartbeat monitor"),
    ("doctor hospital ڈاکٹر ہسپتال bimari بیماری", "doctor hospital"),
    ("ocean sea samundar سمندر", "ocean waves"), ("water pani پانی", "water drops slow motion"),
    ("fire aag آگ", "campfire night"), ("sun sooraj سورج", "sunrise mountains"), ("moon chaand چاند", "moon night sky"),
    ("space khala خلا", "rocket launch"), ("forest jungle جنگل tree trees darakht درخت", "forest sunlight"),
    ("city shehar شہر", "city street people"), ("war jang جنگ", "old castle walls"), ("food khana کھانا", "cooking food pan"),
    ("book books kitab کتاب کتابیں read", "old books library"), ("school taleem تعلیم learn seekhna سیکھنا", "students classroom"),
    ("factory کارخانہ industry", "factory workers assembly"), ("car gaari گاڑی road sarak سڑک", "cars highway night"),
    ("wood lakri لکڑی craftsman karigar کاریگر", "carpenter workshop hands"), ("night raat رات", "city night lights"),
    ("child children bachay bachy بچے", "children playing"), ("rain barish بارش storm", "rain window"),
    ("game games gaming گیم", "video game controller"),
])

# کچھ ٹھوس نہ ملے تو: ہاتھ، قدرت، گلیاں (بڑی تعداد تاکہ سینز میں دہرائے نہ جائیں)
GENERIC = ["craftsman hands working", "city street people", "sunrise mountains", "old clock closeup", "train passing countryside",
           "hands writing notebook", "river forest aerial", "blacksmith hammer sparks", "busy market street", "old books library",
           "ocean waves", "pottery wheel hands", "birds flying sunset", "farmer field harvest", "lamp night desk", "wind grass field"]


# ---------------------------------------------------------------- Roman Urdu کی پہچان

# وہ الفاظ جو انگریزی میں نہیں ہوتے (to، the، is، me، do جیسے مشترک لفظ جان بوجھ کر نہیں)
_ROMAN = set("""hai hain tha thi thay ka ki ke ko mein main aur nahi nahin kya kyun kyon yeh ye woh wo hum tum aap ap jo bhi har ek aik
apni apna apne kar karo karna karta karte karti raha rahi rahe gaya gayi gaye hoga hogi honge wala wali wale sab kuch kuchh liye
lekin magar phir abhi agar toh jab tab yahan wahan kaise jaise bahut bohat zyada logon log saal duniya kaam zindagi waqt behtar
hona hone hota hoti hote dekhiye dekho chahiye sakta sakti sakte unhein humein unka iska uska inka
ho ga gi jaye jaaye mera meri naya nayi naye karein se diya kiya hua hui""".split())
# اردو کے وہ لفظ جن کا انگریزی ہمیں معلوم ہے اور جو انگریزی میں کوئی اور لفظ نہیں
_MIXED = set("kahani haqeeqat insaniyat ghar makaan almari almaari chaabi chabi taala darwaza dost mohalla mohallay khandan parivaar kaghaz kaaghaz yaadein safar raasta rasta bachpan sarhad khat ammi maa beta pota".split())
_ARABIC = re.compile(r"[\u0600-\u06FF]")


def only_english(label: str) -> str:
    """انگریزی نام میں گھسا اردو لفظ نکالیں: "Jab Partition" → "Partition"؛ کچھ نہ بچے تو خالی۔"""
    if _ARABIC.search(label):
        return ""
    # یہ چھوٹے لفظ انگریزی میں بھی ہیں ("The Main Road", "Go Home")
    label = " ".join(_LABELS.get(w.lower(), w) if w.lower() in _MIXED else w for w in label.split())  # "Salim Ghar" → "Salim Home"
    kept = [w for w in label.split() if (k := re.sub(r"[^a-z]", "", w.lower())) not in _ROMAN or k in ("main", "hum", "har", "ho", "log", "ap", "do", "phir")]
    return " ".join(kept) if any(c.isalnum() for c in "".join(kept)) else ""


def is_urdu(text: str) -> bool:
    """اردو رسم الخط، یا انگریزی حروف میں لکھی اردو/ہندی (Roman Urdu)۔"""
    letters = [c for c in text if c.isalpha()]
    if letters and sum(bool(_ARABIC.match(c)) for c in letters) / len(letters) > 0.3:
        return True
    words = re.findall(r"[a-z']+", text.lower())
    hits = [w for w in words if w in _ROMAN]
    return len(set(hits)) >= 3 and len(hits) / max(1, len(words)) >= 0.12
