"""Director: سادہ اسکرپٹ لفظ بہ لفظ پڑھ کر طے کرتا ہے کہ کس لفظ پر آنکھ کیا دیکھے۔

1) split_scenes: سادہ لکھی ہوئی اسکرپٹ کو سینز میں بانٹنا؛ ایک بھی لفظ نہیں بدلتا
2) direct:       ہر سین کے لیے 3D مناظر، بی رول کے shots، انگریزی labels، cards اور قدرتی آوازیں
                 (AI ہر لفظ نمبر کے ساتھ دیکھتا ہے؛ جو user نے خود لکھا ہو اسے نہیں چھیڑتا)
3) by_rules:     AI کی حد ختم ہو یا جواب نہ آئے تو سادہ اصولوں سے وہی کام

to_text اسی نتیجے کو copy-paste فارمیٹ میں لکھ دیتا ہے، تاکہ user دیکھ اور بدل سکے۔
"""
from __future__ import annotations

import re
from typing import Callable

from . import history, llm, nature, proof, rules, sfx, story, words_en
from .models import YOUR_TAKE_MARKER, Scene, Script

# ---------------------------------------------------------------- 1) سینز (الفاظ وہی رہتے ہیں)

_HEADING = re.compile(r"^\W*((scene|part|سین|حصہ)\s*\d+\W*|\[[^\]]*\]|\([^)]*\))\W*$", re.I)
_SPEAKER = re.compile(r"^\s*(narrator|narration|voice\s?over|vo|host|آواز)\s*[:：]\s*", re.I)
_BULLET = re.compile(r"^\s*(#{1,6}\s+|[-*•]\s+|\d{1,2}[.)]\s+)")
MIN_WORDS, MAX_WORDS = 9, 27


def clean_text(text: str) -> list[str]:
    """پیراگراف؛ صرف وہ لائنیں اور نشان ہٹتے ہیں جو بولے نہیں جاتے (سرخیاں، [Music]، bullets)۔"""
    out, cur = [], []
    for line in text.replace("\r", "").split("\n"):
        line = _BULLET.sub("", line).replace("**", "").strip()
        if not line or _HEADING.match(line):
            if cur:
                out.append(" ".join(cur))
                cur = []
            continue
        cur.append(_SPEAKER.sub("", line))
    return out + ([" ".join(cur)] if cur else [])


def _pieces(paragraph: str) -> list[str]:
    """جملے؛ بہت لمبا جملہ comma پر دو حصوں میں۔"""
    out = []
    for s in re.split(r"(?<=[.!?۔؟])\s+", paragraph):
        words = s.split()
        while len(words) > MAX_WORDS:
            stops = [i + 1 for i, w in enumerate(words[:-6]) if w[-1] in ",،;:" and i >= 6]
            if not stops:
                break
            at = min(stops, key=lambda i: abs(i - min(len(words) / 2, MAX_WORDS - 6)))
            out.append(" ".join(words[:at]))
            words = words[at:]
        if words:
            out.append(" ".join(words))
    return out


def split_scenes(text: str) -> list[str]:
    scenes: list[str] = []
    for paragraph in clean_text(text):
        cur: list[str] = []
        for piece in _pieces(paragraph):
            words = piece.split()
            if cur and len(cur) >= MIN_WORDS and len(cur) + len(words) > MAX_WORDS - 5:
                scenes.append(" ".join(cur))
                cur = []
            cur += words
        if cur:
            if scenes and len(cur) < 5 and len(scenes[-1].split()) + len(cur) <= MAX_WORDS:
                scenes[-1] += " " + " ".join(cur)
            else:
                scenes.append(" ".join(cur))
    return scenes


def plain_script(text: str, language: str) -> Script:
    """user کی سادہ اسکرپٹ → سینز، لفظ بہ لفظ وہی۔ پہلی چھوٹی لائن جس کے آخر میں نقطہ نہ ہو، عنوان ہے۔"""
    text = text.replace("\r", "").strip()
    lines, rest = [x for x in text.split("\n") if x.strip()], text.partition("\n")[2]  # خالی لائنیں سین الگ کرتی ہیں
    title = ""
    m = re.match(r"\s*(title|عنوان)\s*[:：]\s*(.+)", lines[0], re.I) if lines else None
    if m:
        title, text = m.group(2).strip(), rest
    elif len(lines) > 1 and len(lines[0].split()) <= 9 and lines[0].strip()[-1] not in ".!?۔؟,،":
        title, text = lines[0].strip(" #*"), rest
    parts = split_scenes(text)
    if not parts:
        raise llm.LLMError("اسکرپٹ میں بولنے کے لیے کوئی جملہ نہیں ملا")
    scenes = [Scene(i, "hook" if i == 1 else "ending" if i == len(parts) else "body", p, "", [])
              for i, p in enumerate(parts, start=1)]
    return Script(title=title or " ".join(parts[0].split()[:8]).strip(",.،۔"), language=language, hook=parts[0],
                  description=" ".join(parts[:2])[:300], tags=[], scenes=scenes)


# ---------------------------------------------------------------- 2) AI director

# ہر منظر میں کتنی چیزیں ہو سکتی ہیں
LIMITS = {"sun": (1, 1), "footage": (1, 5), "history": (3, 7), "evolution": (2, 6), "gallery": (3, 7), "tv": (1, 5), "compare": (2, 2), "generations": (2, 4),
          "window": (1, 2), "collapse": (2, 2), "compress": (2, 2), "paths": (3, 5), "door": (1, 1), "monument": (1, 2),
          "network": (2, 6), "crowd": (1, 4), "travel": (1, 4), "own": (0, 4)}

FREE = ("footage", "own")  # اصلی فوٹیج: جتنی بار چاہیں؛ باقی ہر منظر ایک ویڈیو میں زیادہ سے زیادہ دو بار
# history کی راہ پر صرف وہی چیزیں کھڑی ہو سکتی ہیں جو 3D میں بنی ہیں؛ باقی تاریخ اصلی تصویروں سے
_RELICS = re.compile(r"fire|\baag\b|wheel|print|press|book|steam|train|engine|factory|electric|light|bulb|internet|web|computer|phone|"
                     r"bijli|chaap|kitab|bhaap|آگ|پہی|چھاپ|کتاب|بھاپ|انجن|ریل|بجلی|بلب|انٹرنیٹ|کمپیوٹر", re.I)

# سین کے آخر میں کیا کھلتا ہے (web/src/remotion/motion/bridge.tsx)؛ منظر کی اپنی چیز سے
OPENINGS = {"light": "a shining round thing opens: the sun, a lamp, a bulb, the AI light, a clock, a coin, an eye",
            "crack": "stone, earth, a wall, a word or an old system breaks open",
            "door": "a door, a gate, a window, a book or a picture frame opens",
            "burn": "a photo, a paper, a map or a film burns through from its middle",
            "follow": "the camera keeps moving the same way and the next scene slides in: a train, a road, a walk, a hand passing something on",
            "rise": "the camera tilts up through the sky and comes down in the next place or time: a new day, another city, years later",
            "back": "the camera pulls back until this scene is far away and small in a much bigger world: a memory, one life among many",
            "match": "a shape stays where it is while the world around it changes: a lamp becomes the moon, a wheel becomes a clock",
            "pass": "the old scene sweeps past close to the lens, blurred by its speed, and the next one lies behind it"}
INSIDE = ("light", "crack", "door", "burn")
MOVES = ("in", "out", "left", "right")
STEPS = ("hook", "setup", "clue", "turn", "danger", "climax", "answer", "closing")
_OPENS = {"sun": "light", "network": "light", "crowd": "light", "compress": "light", "generations": "light", "history": "crack",
          "monument": "crack", "collapse": "crack", "paths": "door", "door": "door", "window": "door", "evolution": "door"}
# منظر کی قسم کے ساتھ کون سے دوسرے جوڑ اچھے لگتے ہیں (جب director نے نہ بتایا ہو یا ایک ہی بار بار آئے)
_OTHER = {"travel": ("follow", "pass", "rise"), "sun": ("rise", "match", "back"), "evolution": ("follow", "rise", "back"), "monument": ("rise", "back", "follow"),
          "history": ("follow", "rise", "pass"), "network": ("back", "rise", "match"), "": ("follow", "match", "back", "pass", "rise", "burn")}

_ITEM = {"type": "object", "properties": {"label": {"type": "string"}, "i": {"type": "integer"}, "image": {"type": "string"}},
         "required": ["label", "i", "image"], "additionalProperties": False}
_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"}, "description": {"type": "string"},
        "tags": {"type": "array", "items": {"type": "string"}},
        "story": {"type": "object", "properties": {"line": {"type": "string"}, "thread": {"type": "string"}},
                  "required": ["line", "thread"], "additionalProperties": False},
        "scenes": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "id": {"type": "integer"},
                "step": {"type": "string", "enum": list(STEPS)},
                "idea": {"type": "string"},
                "visuals": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"kind": {"type": "string", "enum": list(rules.book()["visuals"])}, "text": {"type": "string"},
                                   "i": {"type": "integer"}, "items": {"type": "array", "items": _ITEM}},
                    "required": ["kind", "text", "i", "items"], "additionalProperties": False}},
                "shots": {"type": "array", "items": {
                    "type": "object", "properties": {"i": {"type": "integer"}, "show": {"type": "string"}, "label": {"type": "string"}},
                    "required": ["i", "show", "label"], "additionalProperties": False}},
                "camera": {"type": "string", "enum": list(MOVES)},
                "bridge": {"type": "object", "properties": {
                    "opens": {"type": "string", "enum": list(OPENINGS)}, "link": {"type": "string"}, "question": {"type": "string"}},
                    "required": ["opens", "link", "question"], "additionalProperties": False},
                "on_screen": {"type": "string"},
                "cards": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"kind": {"type": "string", "enum": ["date", "place", "stat", "headline", "quote", "name"]},
                                   "text": {"type": "string"}, "sub": {"type": "string"}},
                    "required": ["kind", "text", "sub"], "additionalProperties": False}},
                "sounds": {"type": "array", "items": {
                    "type": "object", "properties": {"name": {"type": "string", "enum": list(sfx.NAMES)},
                                                     "i": {"type": "integer"}},
                    "required": ["name", "i"], "additionalProperties": False}},
            },
            "required": ["id", "step", "idea", "visuals", "shots", "camera", "bridge", "on_screen", "cards", "sounds"], "additionalProperties": False}},
        "proof": proof.SCHEMA,
    },
    "required": ["title", "description", "tags", "story", "scenes", "proof"], "additionalProperties": False,
}

_SYSTEM = f"""You are the visual director and editor of a premium documentary channel: cinematic, historical, educational.
You get only the voice-over. You decide what the viewer's eyes see at every word, and your plan is then made into the video
exactly as you write it. These are the rules of the channel. Every one of them counts.

{rules.text()}

THE VISUALS YOU CAN USE (each fills the whole screen)
{rules.visuals()}

HOW TO WRITE THE PLAN
- story, before any scene: line = the whole video in one sentence, as a path from the first picture to the last. thread = the one real
  thing of this narration that is seen again and again and changes on the way ("the house key").
- step: what this scene does on that path. idea and pictures must do exactly this step, and lead to the step of the next scene.
- idea: the sentence as an action: WHO or WHAT does WHAT, and how does it end? Then what the eye sees of it. Every visual and every shot
  of this scene must show this action. This is the most important line of the plan.
- the hero of the story is seen in EVERY scene: give each scene an own visual in which he does the action of the sentence, and name him in its text
  ("The climber in the yellow coat ..."). Real clips stand before or between, as what he sees or touches, never two scenes long without him.
- common sense: write into the text how he gets there and what he wears (drill machine with a cabin, rocket and space suit, submarine); into deadly heat or pressure only a machine without anybody goes, and he waits for it in his cabin
- visuals: 1 to 3 per scene, in spoken order; a scene without any is allowed only when it is shorter than 6 words. "i" = the number of the word where that visual takes over the screen (0 = from the
  start). When the sentence moves to a new idea, start a new visual there; each needs at least 2 seconds, about 5 words. A visual
  leaves about 3 seconds after its last item and your shots take over, so plan shots for the whole scene.
- For every scene in this order: can a camera film this very action? footage. Can it not, or does a time or a number run? own, best
  right after one real shot of the same thing. Is one of the ready made visuals exactly this event? Then that one. A third to a half of the
  video stays real footage. Never the same ready made visual in two scenes that follow each other.
- items: in spoken order, each on a DIFFERENT word number, not before the visual's own "i". label = 1 to 3 words.
- image: for footage, evolution, compare, item 1 of window, and an own beat that happens in a real place: an ENGLISH search of 2 to 4 words that shows exactly that thing as a
  camera films it, close and clear ("doctor stethoscope patient", "power lines sunset", "human brain scan"). For one specific
  real person, building, machine or event: its exact name in Title Case ("Geoffrey Hinton", "ENIAC Computer", "Moon Landing"),
  and nothing else. For evolution name the old thing itself in lower case ("vintage steam locomotive", "horse carriage street",
  "vintage car 1920s"). Empty for everything else.
- shots: real footage that shows the ACTION ("man looking at sunrise", not "sun"), for every scene, one for about every 8 words: "i" = the word it illustrates, first one i = 0, "show" = an
  ENGLISH search of 2 to 4 words for something a camera really films, matching the words heard from there on. Every shot shows
  something different. label = its name on the screen: 1 to 3 plain English words, true for this picture ("House Key", "Night
  Train"), "" when it needs no name. Never the words futuristic, neon, hologram, glowing, digital, 3D, abstract, concept.
  AI = "robot arm factory", "data center servers", "programmer typing code". AI making pictures = "artist painting canvas", then
  "photo editing screen". Brain = "human brain scan". Speed = "fast train tracks". My opinion = "person thinking window".
  Comments, subscribe = "hands typing phone". Money = "counting money hands".
- Keep in mind what stock footage has: name simple, common, filmable things. Not "chair projector", not a mood, not an idea.
- camera: how the camera moves over the real pictures of this scene: in = slow push in, out = slow pull back, left, right = slide.
- bridge: how this scene calls the NEXT one (for the last scene: how it closes the circle to the first picture).
  link = one sentence naming the real thing at the end of this scene and the first picture of the next scene that comes out of it.
  question = what the viewer asks at that moment, 3 to 9 words, answered only by the next scene.
  opens = the way the two scenes are joined:
{chr(10).join(f"    {k}: {v}" for k, v in OPENINGS.items())}
  Choose the last visual or shot of this scene so that this link is possible. Never the same way twice in a row, at least four
  different ways in the video, and light, crack, door and burn together in no more than half of the scenes.
- on_screen: 2 to 5 strong English words, only for scenes without a visual; otherwise "".
- cards: 0 or 1 per scene, only a fact said in that scene (stat, date, place, name, headline with its real, named source). No card
  in a scene whose visual already shows it.
- sounds: the one sound of the important thing of this scene, on exactly the word at which it is seen. Choose by the event and its feeling:
  {nature.choices()}.
  [] where nothing fits or silence says more; not the same sound in two scenes that follow each other. A scene with "own" names its sound later, leave it [] there.
- proof: the one line of a real source that the viewer sees with a marker running over it (rules under PROOF). Look the page up on the web now, open it, and copy the
  words letter for letter: the engine opens the page too and sends the plan back when they do not stand there. scene = the scene that says this fact; give that scene an own visual
  for it, at least 5 words or its end long, in which the hero lays the page before him and draws the marker over the line. quote = 3 to 14 words that stand together (Wikipedia up to 20, best one whole sentence); source = who says it
  ("NASA", "Guinness World Records", "Elon Musk on X"); title = the title of the page; date = when it was published, "" if it is not given; url = the full https address.
  Look for a Wikipedia article first, or a page of NASA, NOAA or USGS: their text is free, so the whole real paragraph is shown like on the web page, and only the line is marked. Check
  with a second source that the line is true. That visual gets one item with the word it comes on and, in image, the name of the real thing, for the photo in the article.
  When no trustworthy page says it in words that fit, write one true line of your own in quote, in English, and leave source, title, date and url empty: the paper
  then shows it as the channel's own KEY POINT. Never name a source or a person who did not write exactly these words.
  Only a story that claims nothing (a tale, a feeling, the user's own memory) has none: scene 0 and five empty texts.
- title: a short English title. description: 2 or 3 sentences. tags: 8 to 15.

BEFORE YOU ANSWER, go through your plan shot by shot and ask
{rules.checks()}
Change every shot that fails.

FOR EVERY SCENE go through all the rules above and apply each one that fits this scene; leave out what does not fit it. The
examples teach the method on two subjects. Never reuse their pictures: every picture comes from the narration in front of you.

EXAMPLE 1, a sentence about history: "0:2027 1:insani 2:tareekh 3:ka 4:ek 5:naya 6:mor 7:shayad 8:ban 9:sakta 10:hai. 11:Ek 12:aisi 13:duniya
14:jahan 15:har 16:kaam 17:badal 18:jaye."
-> sun "2027" at 0; history at 1 with Fire@1, Wheel@3, Printing Press@5, Internet@7, 2027@9; footage at 11 with Our World@13
("earth from space"), Work@16 ("factory workers assembly"); shots "old stone ruins"@0, "busy market street"@12, "welder sparks"@16.

EXAMPLE 2, how a thing is made: "0:Makkhi 1:ek 2:phool 3:se 4:ras 5:leti 6:hai, 7:phir 8:chhatte 9:mein 10:usay 11:gaarha
12:karti 13:hai."
-> no crafted visual, because a camera can film all of it: footage at 0 with Flower Nectar@2 ("honeybee on flower macro"), Honeycomb@8
("bees filling honeycomb"); shots "honeybee on flower macro"@0, "bees filling honeycomb"@8. bridge: burn, "the golden honey in the
comb becomes the gold coins on the market table of the next scene", "Why was it once worth gold?".

EXAMPLE 3, a journey: "0:Barish 1:mein 2:postman 3:pahar 4:ke 5:raste 6:se 7:gaon 8:tak 9:pahuncha."
-> travel "walk" at 0 with Mountain Path@5, Village@7; shots "rain on mountain path"@0 label "Mountain Path", "old village houses"@7
label "Village". camera: out. bridge: follow, "his steps on the path become the steps at the door of the next scene", "Who is waiting
for the letter?".

EXAMPLE 4, events nobody can film, with a time in them: "0:Suraj 1:ki 2:roshni 3:8 4:minute 5:mein 6:zameen 7:tak 8:pohanchti 9:hai." /
"0:Yaani 1:jo 2:dhoop 3:aap 4:abhi 5:dekh 6:rahe 7:hain, 8:woh 9:8 10:minute 11:purani 12:hai." /
"0:Agar 1:suraj 2:abhi 3:bujh 4:jaye, 5:to 6:hamein 7:8 8:minute 9:tak 10:pata 11:hi 12:nahi 13:chalega."
-> scene 1: footage at 0 with Sunlight@0 ("sun surface solar flare": light really coming out of the Sun); own at 4: "The Sun on the left, the Earth far
on the right. An arrow of light leaves the Sun and flies to the Earth. Above it the minutes run from 0 to 8. When it hits the Earth, its
day side lights up and 8 Minutes stands there.", items Light Leaves@4, 8 Minutes@8.
-> scene 2: footage at 0 with Sunlight@2 ("man looking at sunrise"), 8 Minutes Old@9 ("woman face sunlight field"): a person who sees this very light.
-> scene 3: own at 0: "The Sun shines, then it bursts and collapses into a dark ember. The Earth beside it is still lit.", items Sun Dies@3; own at
5: "A real land in bright sunshine. In the sky above it a countdown runs from 8:00 to 0:00. At zero darkness falls over the land and stars
come out.", items Countdown@6 ("sunny green valley"), Darkness@13.
Look at the method: each picture is the verb of its sentence, each time is seen running, each end has a result."""


def tokens_of(scene: Scene) -> list[str]:
    return scene.narration.replace(YOUR_TAKE_MARKER, "").split()


def recent_kinds(limit: int = 3) -> list[str]:
    """پچھلی ویڈیوز میں کون سے منظر کس ترتیب سے آئے (نئی سے پرانی): نئی ویڈیو ویسی ہی نہ بنے۔"""
    return list(dict.fromkeys(history.recent("kinds", 12)))[:limit]


def _ask(script: Script, mapped: dict | None = None, notes: list[str] = (), wrong: str = "") -> dict:
    parts = []
    for s in script.scenes:
        parts.append(f"SCENE {s.id} ({s.section})\n" + " ".join(f"{i}:{w}" for i, w in enumerate(tokens_of(s))))
    prompt = (f"Narration language: {'Urdu (may be typed in Roman letters)' if script.language == 'ur' else 'English'}\n"
              f"Working title: {script.title}\n\n" + "\n\n".join(parts) + "\n\n")
    if old := recent_kinds():
        prompt += ("The visuals of the last videos, in order (make this one clearly different where the words allow it):\n"
                   + "\n".join(f"- {x}" for x in old) + "\n\n")
    if mapped:
        prompt += ("THE STORY MAP, thought through before (follow it: every step in it is seen, in this order, on its word; the hero is seen in every scene and acts; the thread comes back changed; "
                   "each scene must be understood without sound)\n" + story.told(mapped) + "\n\n")
    if notes:
        prompt += "THE SILENT TEST OF YOUR LAST PLAN. A stranger did not understand these scenes. Change them, keep the others:\n" + "\n".join(f"- {x}" for x in notes) + "\n\n"
    if wrong:
        prompt += f"THE PROOF OF YOUR LAST PLAN CANNOT BE SHOWN: {wrong}. Look for another line or another page, keep the rest of the plan.\n\n"
    prompt += "First read the whole narration and understand the story. Then direct every scene, shot by shot."
    return llm.ask_json(_SYSTEM, prompt, _SCHEMA, effort="high")


_NUMBER = {"sau": 100, "سو": 100, "hundred": 100, "hazaar": 1000, "hazar": 1000, "ہزار": 1000, "thousand": 1000, "das": 10,
           "دس": 10, "ten": 10, "ek": 1, "ایک": 1, "one": 1, "do": 2, "two": 2, "دو": 2, "teen": 3, "تین": 3, "three": 3,
           "char": 4, "چار": 4, "four": 4, "paanch": 5, "پانچ": 5, "five": 5, "bees": 20, "بیس": 20, "twenty": 20,
           "pachas": 50, "پچاس": 50, "fifty": 50, "lakh": 100_000, "لاکھ": 100_000, "crore": 10_000_000, "کروڑ": 10_000_000,
           "million": 1_000_000, "billion": 1_000_000_000}
_ONLY_URDU = {"bees", "do", "das", "char", "sau", "teen"}
_MARKS = "۔،؟!?.,:;\"'()[]“”‘’"


def _bare(word: str) -> str:
    return word.strip(_MARKS).lower()


def numbers_said(narration: str) -> set[str]:
    """اسکرپٹ میں بولے گئے عدد: ہندسے بھی، اور "سو"، "hazaar" جیسے لفظ بھی۔"""
    out = set(re.findall(r"\d+", narration.replace(",", "")))
    urdu = words_en.is_urdu(narration)  # انگریزی میں "Bees" شہد کی مکھیاں ہیں، بیس نہیں؛ "do" کرنا ہے، دو نہیں
    return out | {str(_NUMBER[w]) for w in map(_bare, narration.split()) if w in _NUMBER and (urdu or w not in _ONLY_URDU)}


def _true_numbers(text: str, said: set[str]) -> bool:
    """اسکرین پر کوئی ایسا عدد نہ آئے جو آواز نے نہیں کہا (v1، v2 جیسے نام ٹھیک ہیں)۔"""
    return all(n in said for n in re.findall(r"(?<![A-Za-z\d])\d+", text.replace(",", "")))


# یہ لفظ stock سائٹس سے کمپیوٹر کی بنی، نیلی چمکتی clips لاتے ہیں؛ ہمارا انداز اصلی اور کلاسک ہے
_FAKE = re.compile(r"\b(futuristic|neon|holo\w*|glow\w*|digital\w*|abstract|cyber\w*|sci-?fi|virtual|3d|animation|animated|cinematic|"
                   r"dramatic\w*|artificial|intelligence|superintelligen\w*|exponential\w*|simulation|concept|epic|graph|rapidly|modern)\b", re.I)


def fix_card(card: dict) -> dict:
    """stat کا عدد 0 سے گن کر چڑھتا ہے؛ سال (2024) کے ساتھ یہ بے معنی ہے، اس لیے وہ date card بنتا ہے۔"""
    year = re.match(r"\s*((?:1[5-9]|20)\d\d)\b\s*(.*)", card["text"])
    if card["kind"] != "stat" or not year or re.search(r"\d", year.group(2)):
        return card
    return {**card, "kind": "date", "text": year.group(1), "sub": year.group(2).strip() or card.get("sub", "")}


def real_search(query: str) -> str:
    """stock کی تلاش: صرف کیمرے سے بنی ٹھوس چیز، زیادہ سے زیادہ 4 لفظ؛ کچھ نہ بچے تو خالی۔"""
    words = [w for w in re.sub(r"[^\w\s'-]", " ", _FAKE.sub(" ", query)).split() if w]
    words = words[:4]
    while words and words[-1].lower() in ("in", "on", "of", "at", "to", "a", "an", "the", "and", "with", "for", "from", "by"):
        words.pop()  # کٹی ہوئی تلاش "doctor examining patient in" نہ رہ جائے
    return " ".join(words) if len(words) >= 2 else ""


def picture_search(query: str) -> str:
    """footage اور gallery کی تلاش: خاص نام (Geoffrey Hinton) ویسا ہی، باقی صرف وہ جو کیمرہ بنا سکتا ہے۔"""
    query = query.strip()[:60]
    words = [w for w in query.split() if w[:1].isalpha()]
    return query if words and all(w[0].isupper() for w in words) else real_search(query) or query


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2 or w.isdigit()}


def named_in(query: str, tokens: list[str]) -> bool:
    """خاص نام (Geoffrey Hinton) کی تصویر صرف تب جب آواز اسی کا نام لے، ورنہ بات کسی اور سے جڑ جاتی ہے۔
    اردو رسم الخط میں انگریزی نام ڈھونڈا نہیں جا سکتا، وہاں AI پر بھروسہ۔"""
    names = [w for w in query.split() if w[:1].isalpha()]
    if len(names) < 2 or not all(w[0].isupper() for w in names) or words_en.is_urdu(" ".join(tokens)):
        return True
    return bool(_words(query) & _words(" ".join(tokens)))


def _names_the_thing(label: str, show: str) -> bool:
    """"Data Center" over a clip searched as "engineer walking data center" is a thing, not a person nobody mentioned."""
    return {w.lower() for w in label.split()} <= {w for w in show.split() if w.islower()}


def unspoken_name(query: str, tokens: list[str]) -> bool:
    """تلاش کے کسی حصے میں ایسا نام ("Geoffrey Hinton OpenAI" میں Geoffrey Hinton) جو آواز نے لیا ہی نہیں۔"""
    if words_en.is_urdu(" ".join(tokens)):
        return False
    said = _words(" ".join(tokens))
    return any(not _words(pair) & said for pair in re.findall(r"(?=\b([A-Z][a-z]+ [A-Z][a-z]+)\b)", query))


def true_card(card: dict, tokens: list[str]) -> bool:
    """قول صرف وہی جو لفظ بہ لفظ بولا گیا، اور سرخی کا ذریعہ آواز میں آیا ہو: گھڑی ہوئی باتیں کبھی نہیں۔"""
    said = _words(" ".join(tokens))
    if card["kind"] == "quote":
        return bool(_words(card["text"])) and _words(card["text"]) <= said
    if card["kind"] == "headline" and not words_en.is_urdu(" ".join(tokens)):
        return bool(_words(card.get("sub", "")) & said)
    return True


def _as_footage(v: dict, tokens: list[str]) -> dict:
    """history کی ایسی چیزیں جن کی 3D شکل نہیں (Microchips، Moon Landing): اصلی تصویروں سے دکھائیں۔
    راہ بھرنے کے لیے رکھی گئی ایجاد (Printing Press) جو بولی ہی نہیں گئی، نکل جاتی ہے۔"""
    items = []
    for it in v["items"]:
        token = tokens[it["i"]] if 0 <= it["i"] < len(tokens) else ""
        if not re.search(r"[A-Za-z]{3}", it["label"]) or (_RELICS.search(it["label"]) and not _RELICS.search(token)):
            continue
        image = it.get("image") or words_en.FOOTAGE.get(_bare(token).lower()) or (it["label"].lower() if " " not in it["label"] else it["label"])
        items.append({**it, "image": image})
    return {**v, "kind": "footage", "items": items}


# وہ پیشے جن کے انسان 3D میں بنے ہیں (web/src/remotion/motion/workers.ts)
_TRADES = {"doctor", "nurse", "teacher", "farmer", "engineer", "builder", "chef", "baker", "lawyer", "judge", "programmer", "writer", "scientist",
           "artist", "tailor", "mechanic", "driver", "musician"}
_MACHINE = re.compile(r"^(ai|agi|asi|a\.i|artificial|intelligence|superintelligence|machines?|mashin|computers?|robots?|software|اے|آئی|مشین\w*|کمپیوٹر\w*|روبوٹ\w*|مصنوعی)$", re.I)
_CLOSING = re.compile(r"\d|every|\ball\b|humans?\b|people|world|\bagi\b|\bai\b|jobs?\b|workers?\b", re.I)


_TRAIN = re.compile(r"\b(trains?|rail\w*|station|platform|engine)\b|ٹرین|ریل|اسٹیشن", re.I)
_CAR = re.compile(r"\b(cars?|gaa?r?di|gaari|gari|bus|truck|taxi|drive|driving|highway|motorway)\b|گاڑی|بس\b|ٹرک", re.I)
_WALK = re.compile(r"\b(safar|journeys?|travel\w*|roads?|rasta|raste|raaste?|raah|paths?|walk\w*|paidal|sadak|sarak|migrat\w*|hijrat|chal\s?pad\w*|rawana)\b|سفر|راست|راہ\b|سڑک|پیدل|ہجرت|روانہ", re.I)
_NIGHT = re.compile(r"\b(raat|raato\S*|night|midnight|andher\w*|dark)\b|رات|اندھیر", re.I)


def travels(said: str) -> bool:
    return any(x.search(said) for x in (_TRAIN, _CAR, _WALK))


def travel_text(said: str, asked: str = "") -> str:
    """کیسا سفر: train | car | walk، اور رات ہو تو night۔"""
    how = "train" if _TRAIN.search(said) else "car" if _CAR.search(said) else next((k for k in ("train", "car") if k in asked.lower()), "walk")
    return f"{how} night" if _NIGHT.search(said) or "night" in asked.lower() else how


# جگہ کا نام: "Lahore se"، "Karachi jaane wali"، "to London"؛ لوگوں کے نام تختی پر نہیں آتے
_AFTER_PLACE = re.compile(r"^(se|tak|jaa?ne|jaa?ti|jaa?ta|pahu?n?ch\w*|pohu?n?ch\w*|mein|station|ki|ka)$", re.I)
_BEFORE_PLACE = re.compile(r"^(from|to|in|at|near|towards?|reached|for|via|through)$", re.I)


def _ride(narration: str, t: list[str]) -> dict:
    """سفر والا منظر: اسی جگہ سے شروع جہاں سفر کی بات آئے، اور تختیوں پر بولے گئے شہر۔"""
    said = next((i for i, w in enumerate(t) if travels(w)), 0)
    places = []
    for i, w in enumerate(t):
        after, before = _bare(t[i + 1]) if i + 1 < len(t) else "", _bare(t[i - 1]) if i else ""
        near = after in ("ki", "ka") and any(travels(x) or _bare(x) == "taraf" for x in t[i + 2:i + 4]) or after not in ("ki", "ka") and _AFTER_PLACE.match(after)
        if re.match(r"[A-Z][a-z]{3,}", w) and abs(i - said) <= 8 and not travels(w) and (near or _BEFORE_PLACE.match(before)) and (name := words_en.only_english(_bare(w).title())):
            places.append((i, name))
    how = travel_text(narration)
    places = places[:3] or [(min(len(t) - 1, said + 1), {"train": "The Train", "car": "The Road"}.get(how.split()[0], "The Journey"))]
    start = max(0, min(said, places[0][0]) - 3)
    return _visual("travel", how, 0 if start < 4 else start, [x for _, x in places], [i for i, _ in places])


def _clear_word(tokens: list[str], i: int, prev: int) -> int:
    """Everything is put on its word by name. When the same word ("AI") is also said between the last thing and this one,
    the first of them would be taken: then the next word that is said only here."""
    for k in range(i, min(i + 4, len(tokens))):
        if _bare(tokens[k]).lower() not in {_bare(t).lower() for t in tokens[prev + 1:k]}:
            return k
    return i


def _check_visual(v: dict, tokens: list[str], said: set[str]) -> dict | None:
    if v["kind"] == "tv":
        v = {**v, "kind": "footage"}
    if v["kind"] == "history" and v["items"] and not all(_RELICS.search(it["label"]) for it in v["items"][:-1]):
        v = _as_footage(v, tokens)
    if v["kind"] == "gallery":  # photo cards on a desk: real pictures now always fill the screen
        v = _as_footage({**v, "items": [it for it in v["items"] if it.get("image", "").strip()] or v["items"]}, tokens)
    lo, hi = LIMITS[v["kind"]]
    n, start = len(tokens), max(0, v["i"])
    if start >= n:
        return None
    items, prev = [], -1
    for it in v["items"]:
        i = max(it["i"], start, prev + 1)
        i = _clear_word(tokens, i, max(prev, start - 1)) if i < n else i
        if i >= n or not it["label"].strip() or not _true_numbers(it["label"], said):
            continue
        prev = i
        items.append({"label": it["label"].strip()[:60], "word": tokens[i].strip(_MARKS) or tokens[i],
                      **({"image": picture_search(it["image"] if named_in(it["image"], tokens) else it["label"])} if it.get("image", "").strip() else {})})
    for it in items:  # اسکرین پر نام ہمیشہ انگریزی
        it["label"] = words_en.only_english(words_en.name_en(it["label"]))
        if it.get("image"):
            it["image"] = words_en.only_english(it["image"]) or it["label"]
    items = [it for it in items if it["label"]]
    text = v["text"].strip()[:80] if _true_numbers(v["text"], said) else ""
    text = words_en.name_en(text)
    if v["kind"] == "own":  # what happens, in words, for the one who builds the scene; only its labels are read by the viewer
        text = re.sub(r"\s+", " ", v["text"].replace("|", ",")).strip()[:600]
        if len(text.split()) < 6:
            return None
        for it in items:
            if not it.get("image"):
                it.pop("image", None)
    if v["kind"] == "sun" and items:
        items = items[:1]
        text = text or items[0]["label"]
    if v["kind"] == "evolution":  # ہر دور کی تصویر لازمی؛ گنتی صرف بولے گئے سالوں کی
        for it in items:
            it.setdefault("image", picture_search(it["label"].lower()))
        if not text:
            spans = sorted((int(x) for x in said if 10 <= int(x) <= 10_000 and not _YEAR.match(x)), reverse=True)
            text = f"{spans[0]} Years" if spans else ""
    if v["kind"] == "network" and len(items) >= 2 and _bare(items[0]["label"]) in _TRADES:
        text = text if text and not re.search(r"\d", text) else "AI"
        if not _CLOSING.search(items[-1]["label"]) and len(items) < hi:  # لوگ جڑ جائیں تو آخر میں "سب"
            end = tokens[min(prev + 2, n - 1)]
            items.append({"label": "Everyone", "word": end.strip(_MARKS) or end})
    if v["kind"] == "network" and items:
        for it in items:  # یہاں تصویر نہیں لگتی
            it.pop("image", None)
        if text.upper() in ("AI", "") and not any(_MACHINE.match(_bare(w)) for w in tokens):  # بات AI کی نہیں: بیچ میں وہی جس سے سب جڑتے ہیں
            text = items[-1]["label"]
        elif len(text) > 14:  # بیچ کا نام بڑا لکھا جاتا ہے، لمبا ہو تو فریم سے نکل جائے گا
            short = "".join(w[0] for w in text.split() if w[0].isupper())
            text = short if 2 <= len(short) <= 5 and _bare(short) in map(_bare, tokens) else "AI" if any(_MACHINE.match(_bare(w)) for w in tokens) else items[-1]["label"]
    if v["kind"] == "travel":  # سواری narration سے: ریل، گاڑی، ورنہ پیدل
        text = travel_text(" ".join(tokens), v["text"])
        items = [{k: x for k, x in it.items() if k != "image"} for it in items]
    if v["kind"] in ("window", "collapse", "footage", "compare"):  # ان میں چیزوں کے اپنے نام کافی ہیں
        text = ""
    if not lo <= len(items) <= hi:
        if len(items) < lo:
            return None
        items = items[:hi]
    return {"kind": v["kind"], "text": text, "items": items, "start": tokens[start].strip(_MARKS) if start else ""}


def _apply(script: Script, plan: dict, todo: set[int], only_missing: bool) -> None:
    """AI کا نقشہ جانچ کر سینز میں رکھیں؛ user کی اپنی لکھی چیز پر کچھ نہیں لکھا جاتا۔"""
    by_id = {s["id"]: s for s in plan["scenes"]}
    before, count = "", {}
    for scene in script.scenes:
        p = by_id.get(scene.id)
        if scene.id not in todo or not p:
            before = scene.motions()[-1]["kind"] if scene.motions() else ""
            continue
        tokens, said = tokens_of(scene), numbers_said(scene.narration)
        good = []
        for v in sorted(p["visuals"], key=lambda v: v["i"]):
            m = _check_visual(v, tokens, said)
            if m and (m["kind"] in FREE or m["kind"] != before and count.get(m["kind"], 0) < {"sun": 1, "travel": 3}.get(m["kind"], 2)):
                good.append(m)
                before = m["kind"]
                count[before] = count.get(before, 0) + 1
        if not good:
            before = ""
        shots, prev = [], -1
        for x in sorted(p["shots"], key=lambda x: x["i"]):
            show = "" if unspoken_name(x["show"], tokens) else real_search(x["show"])
            if show and prev < x["i"] < len(tokens):
                prev = _clear_word(tokens, x["i"], max(prev, 0)) if x["i"] else 0
                label = words_en.only_english(words_en.name_en(x.get("label", "").strip()[:40]))
                label = label if len(label.split()) <= 4 and _true_numbers(label, said) and (named_in(label, tokens) or _names_the_thing(label, show)) else ""
                shots.append({"word": tokens[prev].strip(_MARKS), "show": show[:60], **({"label": label} if label else {})})
        if not (only_missing and scene.motion):
            scene.motion, scene.visuals = (good[0], good[1:3]) if good else (None, [])
        if not shots:  # AI نے صرف نقلی چیزیں مانگی ہوں
            shots = [{"word": tokens[x["i"]].strip(_MARKS), "show": x["show"]} for x in _shots_for(scene)]
        if not (only_missing and scene.broll_keywords) and shots:
            scene.beats = shots[:7]
            scene.broll_keywords = list(dict.fromkeys(x["show"] for x in shots))[:6]
        if not (only_missing and scene.bridge) and p.get("bridge"):
            scene.bridge = {k: str(p["bridge"].get(k, "")).strip()[:160] for k in ("opens", "link", "question")}
            if _urdu_label(scene.bridge["question"]):
                scene.bridge["question"] = ""
            scene.bridge |= {k: p[k] for k, ok in (("camera", MOVES), ("step", STEPS)) if p.get(k) in ok}
        if not (only_missing and scene.on_screen_text):
            words = p["on_screen"].strip()[:60]
            # screen پر صرف انگریزی؛ AI نے Roman Urdu لکھ دی ہو تو خالی (وہی الفاظ captions میں آ رہے ہیں)
            scene.on_screen_text = "" if scene.motion or _urdu_label(words) else words
        if not (only_missing and scene.cards):
            # 3D منظر وہی عدد یا نام دکھا رہا ہو تو اوپر دوسرا card بھیڑ لگتا ہے
            shown = " ".join([m["text"] + " " + " ".join(i["label"] for i in m["items"]) for m in scene.motions()]).lower().replace(",", "")
            scene.cards = [fix_card(c) for c in p["cards"] if c["text"].strip() and _true_numbers(c["text"], said) and true_card(c, tokens)
                           and c["text"].lower().replace(",", "") not in shown
                           and not (set(re.findall(r"\d+", c["text"].replace(",", ""))) & set(re.findall(r"\d+", shown)))][:1]
        if not (only_missing and scene.sounds):
            scene.sounds = [{"name": x["name"], "word": tokens[x["i"]].strip(_MARKS)}
                            for x in p["sounds"] if 0 <= x["i"] < len(tokens)][:1]


# ---------------------------------------------------------------- 3) AI کے بغیر: سادہ اصول

_YEAR = re.compile(r"^(1[5-9]|20)\d\d$")
_MILESTONES = ["Fire", "Wheel", "Printing Press", "Electricity", "Internet"]


def _has(tokens: list[str], *wanted: str) -> int | None:
    """ان میں سے پہلا لفظ کہاں ہے (لفظ کا شروع کافی ہے)۔"""
    return next((i for i, w in enumerate(tokens) if any(_bare(w).startswith(x) for x in wanted)), None)


def _spread(lo: int, hi: int, count: int) -> list[int]:
    """lo سے hi تک count برابر فاصلے والے نمبر (الگ الگ)۔"""
    if hi - lo + 1 < count:
        return []
    step = (hi - lo) / max(1, count - 1)
    return [round(lo + step * k) for k in range(count)]


def _visual(kind: str, text: str, i: int, labels: list, places: list[int]) -> dict | None:
    if len(places) != len(labels):
        return None
    pairs = [(x if isinstance(x, tuple) else (x, "")) for x in labels]
    return {"kind": kind, "text": text, "i": i,
            "items": [{"label": label, "image": image, "i": at} for (label, image), at in zip(pairs, places)]}


def _rules_for(scene: Scene, last: bool, opening: bool) -> list[dict]:
    t = tokens_of(scene)
    n = len(t)
    out: list[dict | None] = []
    year = next((i for i, w in enumerate(t) if _YEAR.match(_bare(w))), None)
    history = _has(t, "history", "tareekh", "تاریخ", "ہسٹری", "itihaas")
    ai = _has(t, "ai", "اے", "artificial", "machine", "مشین", "robot", "روبوٹ")
    jobs = [(i, words_en.JOBS[_bare(w)]) for i, w in enumerate(t) if _bare(w) in words_en.JOBS]
    # "100 saal": کتنے سال کا سفر
    years = _has(t, "years", "saal", "سال")
    near = {_bare(w) for w in t[max(0, years - 2):years]} if years is not None else set()
    span = next((x for x in (_NUMBER.get(w) or (int(w) if w.isdigit() else 0) for w in near) if 20 <= x <= 10_000 and not _YEAR.match(str(x))), 0)
    # جملہ کہاں ختم ہوتا ہے: اس کے بعد نیا خیال شروع
    stop = next((i for i, w in enumerate(t[:-5]) if i >= 5 and w[-1] in ".!?۔؟"), None)

    if opening and year is not None and year <= 4:
        out.append(_visual("sun", _bare(t[year]), 0, [_bare(t[year])], [year]))
        if history is not None:
            end = stop if stop is not None else n - 1
            out.append(_visual("history", _bare(t[year]), year + 1, [*_MILESTONES[:4], _bare(t[year])], _spread(year + 1, end, 5)))
            if stop is not None and n - stop > 5 and ai is None:
                ai = _has(t, "intelligence", "انٹیلی", "super", "سپر")
            if stop is not None and ai is not None and ai > stop:
                out.append(_visual("network", "AI", stop + 1, ["Work", "Science", "Money", "Life"], _spread(stop + 1, n - 1, 4)))
    elif len(jobs) >= 3:
        out.append(_visual("footage", "", 0, [j for _, j in jobs[:5]], [i for i, _ in jobs[:5]]))
    elif sum(_bare(w) in ("ai", "اے", "machine", "مشین") for w in t) >= 2 and n >= 6 \
            and _has(t, "banane", "banaya", "banana", "build", "create", "بنایا", "بنانے", "بنانا") is not None:
        out.append(_visual("generations", "AI", 0, ["v1", "v2", "v3", "v4"], _spread(min(2, n - 4), n - 1, 4)))
    elif ai is not None and _has(t, "insan", "human", "انسان", "everyone", "people") is not None \
            and (_has(t, "guna", "times", "گنا") is not None or _has(t, "behtar", "better", "بہتر") is not None) and n >= 8:
        ratio = next((x for x in sorted(numbers_said(scene.narration), key=int, reverse=True) if int(x) > 1), "")
        people = ["Doctor", "Teacher", "Farmer", "Engineer"]
        out.append(_visual("network", "AI", 0, [*people, f"{ratio}x" if ratio else "Everyone"], _spread(0, max(5, int(n * 0.68)), 5)))
    elif _has(t, "years", "saal", "سال") is not None and len({x for x in numbers_said(scene.narration) if int(x) >= 10}) >= 2:
        spans = [(i, _NUMBER.get(_bare(w)) or (int(_bare(w)) if _bare(w).isdigit() else 0)) for i, w in enumerate(t)]
        spans = [(i, x) for i, x in spans if 10 <= x <= 100_000 and not _YEAR.match(str(x))]
        if len(spans) >= 2:
            (a, x), (b, y) = spans[0], next(((i, v) for i, v in spans[1:] if v != spans[0][1]), spans[1])
            out.append(_visual("window", "", max(0, a - 6), [(f"{x} Years", "city construction timelapse"), f"{y} Years"], [a, b]))
    elif span and n >= 9 and (history is not None or _has(t, "badal", "badla", "change", "evol", "safar", "journey", "بدل", "سفر", "ارتقا") is not None):
        ages = [("Horse Carriage", "horse carriage street"), ("Steam Train", "vintage steam locomotive"), ("First Cars", "vintage car 1920s"), ("Today", "city highway aerial")]
        out.append(_visual("evolution", f"{span} Years", 0, ages, _spread(1, n - 2, 4)))
    elif _has(t, "job", "naukri", "نوکر", "جاب") is not None and _has(t, "economy", "اکانومی", "معیشت", "money", "paisa") is not None:
        a, b = _has(t, "job", "naukri", "نوکر", "جاب"), _has(t, "economy", "اکانومی", "معیشت", "money", "paisa")
        out.append(_visual("collapse", "", max(0, min(a, b) - 6), ["Jobs", "Economy"] if a < b else ["Economy", "Jobs"], sorted((a, b))))
    elif travels(scene.narration) and n >= 5:  # سفر کی بات ہے تو راستہ چلتا ہوا دکھے
        out.append(_ride(scene.narration, t))
    elif last and n >= 4:
        out.append(_visual("door", "", 0, ["What comes next?"], [max(1, n - 2)]))
    else:
        names = [x for x in re.findall(r"(?<![.!?۔] )\b([A-Z][a-z]{2,} [A-Z][a-z]{2,})\b", scene.narration) if words_en.only_english(x) == x]
        at = next((i for i, w in enumerate(t) if names and _bare(w) == names[0].split()[0].lower()), None)
        if at is not None:
            out.append(_visual("footage", "", max(0, at - 1), [(names[0], names[0])], [at]))
    return [v for v in out if v]


def _shots_for(scene: Scene) -> list[dict]:
    """لفظوں سے ٹھوس چیزیں؛ کچھ نہ ملے تو ہاتھ، قدرت اور گلیاں (ہر سین میں الگ)۔"""
    t = tokens_of(scene)
    found, seen = [], set()
    for i, w in enumerate(t):
        show = words_en.FOOTAGE.get(_bare(w))
        if show and show not in seen:
            seen.add(show)
            found.append({"i": i, "show": show})
    if len(found) < 2:
        k = scene.id * 2
        found += [{"i": min(len(t) - 1, 1 + j * max(2, len(t) // 2)), "show": words_en.GENERIC[(k + j) % len(words_en.GENERIC)]}
                  for j in range(2)]
    found.sort(key=lambda x: x["i"])
    found[0]["i"] = 0
    return found[:4]


def _urdu_label(text: str) -> bool:
    """چھوٹی سی سطر Roman Urdu یا اردو ہے؟ ایک بھی صاف اردو لفظ کافی ہے۔"""
    return words_en.is_urdu(text) or bool(re.search(r"\b(hai|hain|kya|kyun|kaun|kis|kiska|aap|hum|nahi|mein|aur|ka|ki|ke|ko|ne|se)\b", text, re.I))


_PLACE = re.compile(r"\b(Headquarters|HQ|Head Office|Offices?|Campus)\b", re.I)
_BUILDING = re.compile(r"\b(headquarters|hq|offices?|campus|building|tower)\b", re.I)


_PAST = re.compile(r"histor|tareekh|tarikh|itihaas|تاریخ|ہسٹری|invent|ijaad|ایجاد|centur|\bsadi|صدی|mankind|civili[sz]|tehzeeb|تہذیب|insaniyat|انسانیت", re.I)


def _belongs(v: dict, scene: Scene) -> bool:
    """یہ منظر واقعی اسی سین کا ہے؟ (ہر topic پر) جو بات آواز نے کی ہی نہیں اس کا منظر نہیں لگتا۔"""
    if v["kind"] == "sun":  # جلتے پتھر کا opening سال یا بڑے عدد کے لیے ہے؛ باقی ویڈیوز اپنی اصلی چیز سے شروع ہوں
        return bool(re.search(r"\d", v["text"] or (v["items"][0]["label"] if v["items"] else "")))
    if v["kind"] == "history":  # آگ، پہیہ، بھاپ کا انجن: تبھی جب بات تاریخ یا ایجادوں کی ہو
        heard = {w for t in map(_bare, tokens_of(scene)) for w in (t, (words_en.label_en(t) or "").lower())}
        return bool(_PAST.search(scene.narration)) or sum(it["label"].lower() in heard for it in v["items"][:-1]) >= 2
    if v["kind"] == "compress":  # بڑا عدد چھوٹا ہوتا ہے؛ عدد ہی نہ ہوں تو یہ منظر خالی لگتا ہے
        return all(re.search(r"\d", it["label"]) for it in v["items"])
    if v["kind"] == "travel":
        return travels(scene.narration)
    if v["kind"] == "generations":  # مشین جو اپنے سے بہتر مشین بنائے؛ کسی کام کے قدم (سکھانا، تراشنا) اصلی clips میں دکھتے ہیں
        return any(_MACHINE.match(_bare(w)) for w in tokens_of(scene)) or bool(re.search(r"version|generation|nasl|نسل", scene.narration, re.I))
    return True


_RIDES = re.compile(r"\b(trains?|rail\w*)\b|ٹرین|ریل", re.I)


def _show_the_road(script: Script, by_id: dict) -> None:
    """سفر، راستہ، ریل یا گاڑی بولی جائے تو وہ چلتی ہوئی دکھے، چاہے AI نے صرف clip رکھی ہو۔ ساتھ والے سین میں دوبارہ نہیں۔"""
    last, rides = -9, sum(v["kind"] == "travel" for q in by_id.values() for v in q["visuals"])
    for k, s in enumerate(script.scenes):
        q, t = by_id.get(s.id), tokens_of(s)
        if not q:
            continue
        ride = next((v for v in q["visuals"] if v["kind"] == "travel"), None)
        moves = _RIDES.search(s.narration) or _CAR.search(s.narration) or _WALK.search(s.narration)
        if not ride and moves and rides < 3 and k - last > 1 and len(t) >= 6 and all(v["kind"] == "footage" for v in q["visuals"]):
            ride = _ride(s.narration, t)
            rides += 1
            end = max(it["i"] for it in ride["items"]) + 5
            later = [x for x in q["shots"] if x["i"] >= end and x.get("label", "").strip() and len(t) - x["i"] >= 4][:3]
            before = [v for v in q["visuals"] if ride["i"] - v["i"] >= 4]
            q["visuals"] = [*before, ride, *([{**_visual("footage", "", later[0]["i"], [(x["label"], x["show"]) for x in later], [x["i"] for x in later]), "after": True}] if later else [])][-3:]
        if ride:
            last = k
            # پچھلے سین میں رات تھی اور اس نے دن نہیں کہا: سفر بھی رات کا
            if "night" not in ride["text"] and k and _NIGHT.search(script.scenes[k - 1].narration) and not _DAY.search(s.narration):
                ride["text"] = f"{ride['text']} night".strip()


_DAY = re.compile(r"\b(subah|din|dopahar|shaam|morning|day|noon|evening|years?|saal\w*)\b|صبح|دن|دوپہر|شام|سال", re.I)


# انگریزی کے لفظ جو اردو بول چال میں بھی آتے ہیں؛ label میں رہ سکتے ہیں
_LOAN = set("""train station school college doctor phone mobile computer internet machine police hospital bank market party film movie video game
team cricket match bus car truck road ticket card photo camera radio paper pen class office boss company factory robot data chip server
plane airport hotel police army border partition port ship coffee tea sugar oil gas solar energy power electricity history science""".split())


def english_labels(script: Script, plan: dict) -> None:
    """Roman Urdu اسکرپٹ: label میں narration کا اردو لفظ نہ رہے ("Home Khayal" → "Home")۔
    کون سا لفظ انگریزی ہے، یہ AI کی اپنی انگریزی تلاشیں بتاتی ہیں؛ narration میں بڑے حرف والے نام (Salim) رہتے ہیں۔"""
    if script.language != "ur":
        return
    shows = " ".join([x["show"] for s in plan["scenes"] for x in s["shots"]] + [it.get("image", "") for s in plan["scenes"] for v in s["visuals"] for it in v["items"]])
    # the plan's own sentences are English too: a word used there ("human", "world") may stay in a name
    told = " ".join(f"{s.get('idea', '')} {(s.get('bridge') or {}).get('link', '')}" for s in plan["scenes"])
    english = set(re.findall(r"[a-z]+", shows.lower())) | set(re.findall(r"\b[a-z]+\b", told)) | _LOAN
    spoken = [w for s in script.scenes if words_en.is_urdu(s.narration) for w in tokens_of(s)]  # one English sentence in an Urdu script stays English
    urdu = {w for x in spoken if x[:1].islower() and (w := _bare(x).lower()).isascii() and w not in english}

    def clean(text: str) -> str:
        words = words_en.only_english(words_en.name_en(text)).split()
        kept = [w for w in words if re.sub(r"[^a-z]", "", w.lower()) not in urdu or w[:1].isdigit()]
        if len(kept) < len(words) and sum(c.isalpha() for c in "".join(kept)) < 3:
            return ""
        return " ".join(kept)
    for s in plan["scenes"]:
        for x in s["shots"]:
            x["label"] = clean(x.get("label", ""))
        for v in s["visuals"]:
            v["text"] = v["text"] if v["kind"] in ("travel", "own") else clean(v["text"])
            for it in v["items"]:
                it["label"] = clean(it["label"])


def _house_rules(script: Script, plan: dict) -> dict:
    """AI کے نقشے پر پکے اصول: سال سے شروع ہو تو سورج والا opening؛ جہاں منظر چھوٹ گیا وہاں سادہ اصولوں والا منظر۔"""
    rules = {s["id"]: s["visuals"] for s in by_rules(script)["scenes"]}
    english_labels(script, plan)
    by_id = {s["id"]: s for s in plan["scenes"]}
    for s in script.scenes:  # AI کا ادھورا منظر یہاں ہی ہٹے، تاکہ اس کی جگہ سادہ اصول والا آ سکے
        if s.id in by_id:
            said = numbers_said(s.narration)
            by_id[s.id]["visuals"] = [v for v in by_id[s.id]["visuals"] if v["kind"] in LIMITS and _check_visual(v, tokens_of(s), said) and _belongs(v, s)]
    first = script.scenes[0]
    opening = [v for v in rules[first.id] if v["kind"] == "sun"]
    p = by_id.get(first.id)
    if p and opening:
        year = opening[0]["items"][0]["i"]
        rest = [v for v in p["visuals"] if v["kind"] not in ("monument", "sun")]
        for v in rest:  # باقی مناظر سال کے بعد سے
            v["i"] = max(v["i"], year + 1)
        p["visuals"] = opening + rest[:2]
    # بعد کے سین میں سال پھر سے آئے ("2027 insani tareekh ka...") اور وہاں کوئی منظر نہ ہو: سال پتھروں سے بنتا ہے
    used = {v["kind"] for s in plan["scenes"] for v in s["visuals"]}
    for s in script.scenes[1:]:
        words, q = tokens_of(s), by_id.get(s.id)
        if q and "monument" not in used and len(words) >= 7 and _YEAR.match(_bare(words[0])) and all(v["i"] >= 5 for v in q["visuals"]):
            q["visuals"] = [_visual("monument", _bare(words[0]), 0, [_bare(words[0])], [min(3, len(words) - 1)]), *q["visuals"]][:3]
            used.add("monument")
    for s in script.scenes:  # collapse: AI کبھی ایک ہی چیز کے دو نام دے دیتا ہے (Jobs، Employment)
        fixed = next((v for v in rules[s.id] if v["kind"] == "collapse"), None)
        if fixed and s.id in by_id:
            by_id[s.id]["visuals"] = [fixed if v["kind"] == "collapse" else v for v in by_id[s.id]["visuals"]]
    for q in plan["scenes"]:  # label وہی کہے جو تصویر میں ہے: "OpenAI Headquarters" تبھی جب تصویر عمارت کی مانگی ہو
        for v in q["visuals"]:
            for it in v["items"]:
                if _PLACE.search(it["label"]) and it.get("image") and not _BUILDING.search(it["image"]):
                    it["label"] = _PLACE.sub("", it["label"]).strip() or it["label"]
    _show_the_road(script, by_id)
    for s in script.scenes:  # وہی چیز جو shots دکھا رہے ہیں، footage میں دوبارہ نہیں (ایک تصویر پورے سین پر رک جاتی ہے)
        q = by_id.get(s.id)
        names = {x["label"].strip().lower() for x in q["shots"] if x.get("label", "").strip()} if q else set()
        if len(names) >= 2:
            q["visuals"] = [v for v in q["visuals"] if v["kind"] != "footage" or v.get("after") or len(v["items"]) >= len(q["shots"]) and not {it["label"].strip().lower() for it in v["items"]} <= names
                            or any(re.match(r"[A-Z]\w+ [A-Z]", it.get("image", "")) for it in v["items"])]
    # ہر سین کا اپنا منظر؛ لگاتار ایک جیسے نہیں
    order = [s.id for s in script.scenes]
    for k, sid in enumerate(order):
        s = by_id.get(sid)
        # AI نے آخری سین میں دروازہ نہیں رکھا تو زبردستی نہیں، ورنہ ہر ویڈیو ایک ہی طرح ختم ہو گی
        if not s or s["visuals"] or not rules[sid] or rules[sid][0]["kind"] == "door":
            continue
        near = {v["kind"] for j in (k - 1, k + 1) if 0 <= j < len(order) for v in by_id.get(order[j], {}).get("visuals", [])}
        if rules[sid][0]["kind"] not in near:
            s["visuals"] = rules[sid]
    return plan


def _thing(scene: Scene, first: bool) -> str:
    """سین کی پہلی یا آخری نظر آنے والی چیز کا نام۔"""
    m = scene.motions()
    begins = not m or bool(m[0].get("start"))  # منظر سے پہلے اصلی clip چلتی ہے
    if first and begins or not m:
        shots = [b["show"] for b in scene.beats] or scene.broll_keywords
        return (shots[0] if first else shots[-1]) if shots else ""
    items = m[0]["items"] if first else m[-1]["items"]
    return (items[0] if first else items[-1])["label"] if items else m[0]["text"]


_HOW = {"light": "becomes a light, and inside it we already see", "crack": "cracks open, and behind it we already see",
        "door": "opens like a door, and behind it we already see", "burn": "burns through, and under it we already see",
        "follow": "moves on, and the same movement brings in", "rise": "is left below as the camera goes up through the sky and comes down on",
        "back": "goes far away, and around it is the bigger world of", "match": "keeps its shape and turns into", "pass": "passes close to the lens, and behind it is"}


def link_scenes(script: Script) -> None:
    """زنجیر: ہر سین اگلے کو بلائے، مگر ہر بار ایک ہی طریقے سے نہیں (template نہ لگے):
    لگاتار دو بار ایک جوڑ نہیں، اور "چیز کھلے اور اگلا اندر سے نکلے" والے جوڑ آدھے سے زیادہ نہیں۔"""
    # 3D منظر کھلے تو اپنی ہی شکل میں (پتھر میں دراڑ، دروازہ، گول روشنی)؛ باقی جوڑ ہر منظر پر چلتے ہیں
    seed = sum(map(ord, script.title))
    before: list[str] = []
    moves: list[str] = []
    for s, after in zip(script.scenes, [*script.scenes[1:], None]):
        last = s.motions()[-1]["kind"] if s.motions() else ""
        opens = s.bridge.get("opens", "")
        others = _OTHER.get(last, _OTHER[""])
        if opens not in OPENINGS:  # نہیں بتایا گیا: کبھی اپنی شکل میں کھلے، کبھی دوسرا جوڑ
            opens = _OPENS.get(last) or others[(seed + s.id) % len(others)]
        elif opens in INSIDE and last in _OPENS:
            opens = _OPENS[last]
        inside = sum(x in INSIDE for x in before)
        if opens in before[-1:] or opens in INSIDE and inside >= (len(script.scenes) + 1) // 2:
            free = [x for x in others if x not in before[-1:] and x not in INSIDE] or ["follow"]
            opens = min(free, key=lambda x: (before.count(x), (free.index(x) + seed) % len(free)))
        before.append(opens)
        link = s.bridge.get("link", "")
        if not link and after:
            a, b = _thing(s, False), _thing(after, True)
            link = f"{a or 'The last picture'} {_HOW[opens]} {b or 'the next picture'}"
        camera = s.bridge.get("camera") or MOVES[(seed + s.id * 3) % 4]
        if moves[-1:] == [camera]:  # ساتھ والے دو سینز میں کیمرہ الگ چلے
            camera = {"in": "out", "out": "in", "left": "in", "right": "out"}[camera]
        moves.append(camera)
        s.bridge = {"opens": opens, "link": link, "question": s.bridge.get("question", ""), "camera": camera, **{k: s.bridge[k] for k in ("step", "stage", "steps", "silent") if s.bridge.get(k)}}


def by_rules(script: Script) -> dict:
    last = script.scenes[-1].id
    first = script.scenes[0].id
    return {"title": script.title, "description": script.description, "tags": script.tags, "scenes": [
        {"id": s.id, "idea": "", "visuals": _rules_for(s, s.id == last, s.id == first), "shots": _shots_for(s),
         "on_screen": "", "cards": [], "sounds": []} for s in script.scenes]}


# ---------------------------------------------------------------- سب ایک ساتھ

PROOFS = 3  # so often another line is asked for


def _proof_fault(script: Script, plan: dict) -> str:
    """Why the proof of this plan cannot be shown; empty when it can, or when the plan has none."""
    p = plan.get("proof") or {}
    if not p.get("quote", "").strip():
        return ""
    mine = next((s for s in plan["scenes"] if s["id"] == p["scene"]), None)
    if not mine or p["scene"] not in {s.id for s in script.scenes}:
        return f"there is no scene {p['scene']}"
    if not any(v["kind"] == "own" for v in mine["visuals"]):
        return f"scene {p['scene']} has no own visual in which the hero marks the line"
    return proof.problem(proof.clean(p))


def direct(script: Script, demo: bool = False, fresh: bool = False, log: Callable[[str], None] = print, deep: bool = False) -> Script:
    """جن سینز میں منظر یا بی رول نہیں لکھا، انہیں director مکمل کرے۔ fresh: سب کچھ نئے سرے سے (AI کی لکھی اسکرپٹ)۔
    deep: first the story map, then the pictures, then the silent test (story.py)."""
    todo = {s.id for s in script.scenes if fresh or not s.motion and not s.broll_keywords}
    if not todo:
        link_scenes(script)
        return script
    log(f"🎬 director: {len(todo)} سین لفظ بہ لفظ پڑھے جا رہے ہیں...")
    plan, mapped, notes = None, None, []
    if not demo and llm.provider():
        try:
            mapped = story.map_story(script) if deep else None
            plan = _house_rules(script, _ask(script, mapped))
            if mapped and (notes := story.silent_test(mapped, plan, 1)):
                log(f"   🔇 silent test: {len(notes)} scenes are not understood without sound, they are planned again")
                plan = _house_rules(script, _ask(script, mapped, notes))
                if notes := story.silent_test(mapped, plan, 2):
                    log("   ⚠️ still not clear without sound: " + " / ".join(notes))
            for _ in range(PROOFS):  # the words really stand on the page, or they are not shown
                if not (wrong := _proof_fault(script, plan)):
                    break
                plan = _house_rules(script, _ask(script, mapped, notes, wrong))
        except llm.LLMError as e:
            log(f"   ⚠️ AI director ابھی دستیاب نہیں، سادہ اصولوں سے مناظر بنے: {e}")
    if plan is None and fresh and any(s.motion for s in script.scenes):
        link_scenes(script)
        return script  # writer کے اپنے مناظر موجود ہیں
    used_ai = plan is not None
    plan = plan or by_rules(script)
    _apply(script, plan, todo, only_missing=not fresh)
    if used_ai:
        if (p := plan.get("proof") or {}).get("quote", "").strip() and not any(s.proof for s in script.scenes):
            if wrong := _proof_fault(script, plan):
                log(f"   ⚠️ no proof is shown: {wrong}")
            else:
                next(s for s in script.scenes if s.id == p["scene"]).proof = proof.clean(p)
        script.description = script.description if len(script.tags) else plan["description"] or script.description
        script.tags = script.tags or plan["tags"][:15]
        if mapped:
            story.keep(script, mapped)
        elif (plan.get("story") or {}).get("line"):
            script.options["story"] = {k: str(plan["story"].get(k, "")).strip()[:240] for k in ("line", "thread")}
    for s in script.scenes:  # AI نے کوئی سین چھوڑ دیا ہو
        if not s.broll_keywords:
            shots = _shots_for(s)
            s.broll_keywords = [x["show"] for x in shots]
    link_scenes(script)
    kinds = [m["kind"] for s in script.scenes for m in s.motions()]
    log(f"   ✅ {len(kinds)} 3D مناظر: {', '.join(kinds) or '-'}")
    return script


def _clock(seconds: float) -> str:
    return f"{int(seconds) // 60}:{int(seconds) % 60:02d}"


def to_text(script: Script, seconds: list[float] | None = None) -> str:
    """Script → وہی copy-paste فارمیٹ جو parse_formatted پڑھتا ہے۔
    ہر سین کا وقت سرخی میں: seconds (اصل آواز کی لمبائی)، ورنہ الفاظ کی گنتی سے اندازہ۔"""
    out, t = [f"TITLE: {script.title}"], 0.0
    if tale := script.options.get("story"):  # پوری ویڈیو کی ایک کہانی، اور وہ چیز جو شروع سے آخر تک ساتھ چلتی ہے
        out.append(f"STORY: {tale['line']} | {tale.get('thread', '')}" + (f" | {tale.get('life', '')}" if tale.get("life") or tale.get("hero") else "") + (f" | {tale['hero']}" if tale.get("hero") else ""))
    for n, s in enumerate(script.scenes):
        length = seconds[n] if seconds and n < len(seconds) else len(tokens_of(s)) / (2.3 if script.language == "ur" else 2.5) + 0.35
        when, t = f" | {_clock(t)} - {_clock(t + length)}", t + length
        take = s.section == "your_take"
        part = " | HOOK" if s.section == "hook" else " | ENDING" if s.section == "ending" else ""
        head = f"[YOUR TAKE{when}]" if take else f"[SCENE {s.id}{part}{when}]"
        out += ["", head, f"Narration: {s.narration.replace(YOUR_TAKE_MARKER, '').strip()}"]
        for m in s.motions():
            items = ", ".join(f"{i['label'].replace(',', '')}@{i['word']}" + (f"#{i['image']}" if i.get("image") else "")
                              for i in m["items"])
            out.append(f"Visual: {m['kind']} | {m['text']} | {items}" + (f" | {m['start']}" if m.get("start") else ""))
        if s.on_screen_text:
            out.append(f"On screen: {s.on_screen_text}")
        for c in s.cards:
            out.append(f"{c['kind'].title()}: {c['text']} | {c.get('sub', '')}")
        if s.proof:
            out.append(proof.line(s.proof))
        for x in s.sounds:
            out.append(f"Sound: {x['name']}@{x['word']}")
        if s.beats:
            out.append("B-roll: " + ", ".join(f"{b['show']}@{b['word']}" + (f"#{b['label']}" if b.get("label") else "") for b in s.beats))
        elif s.broll_keywords:
            out.append("B-roll: " + ", ".join(s.broll_keywords))
        if s.bridge.get("stage"):
            out.append(story.line(s.bridge))
        if s.bridge.get("step") or s.bridge.get("camera"):
            out.append(f"Plan: {s.bridge.get('step', '')} | camera {s.bridge.get('camera', '')}")
        if s.bridge.get("opens"):
            out.append(f"Leads to: {s.bridge['opens']} | {s.bridge.get('link', '')} | {s.bridge.get('question', '')}".rstrip(" |"))
    return "\n".join(out)
