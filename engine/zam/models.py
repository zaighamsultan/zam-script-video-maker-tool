"""Pipeline میں چلنے والا data: اسکرپٹ، سین، لفظوں کی timing، اور assets۔

سب dataclasses ہیں تاکہ JSON میں آسانی سے محفوظ اور واپس پڑھے جا سکیں۔
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

# "Your Take" سین میں یہ نشان ہو تو مطلب ہے user نے ابھی اپنی رائے نہیں لکھی
YOUR_TAKE_MARKER = "[[YOUR TAKE]]"


@dataclass
class Scene:
    id: int
    section: str              # hook | body | your_take | ending
    narration: str            # جو آواز بولے گی
    on_screen_text: str       # اسکرین پر بڑا text (اختیاری)
    broll_keywords: list[str]  # بی رول ڈھونڈنے کے الفاظ (انگریزی میں)
    # explainer graphics: [{kind: date|place|stat|headline|quote|name, text, sub}]
    cards: list[dict] = field(default_factory=list)
    # 3D concept scene: {kind, text, items: [{label, word}], start} یا None (تب صرف بی رول)
    motion: dict | None = None
    # قدرتی آوازیں: [{name: dog|thunder|..., word: کس لفظ پر}]
    sounds: list[dict] = field(default_factory=list)
    # اسی سین کے اگلے 3D مناظر، ہر ایک اپنے start لفظ سے (پہلا motion میں ہے)
    visuals: list[dict] = field(default_factory=list)
    # بی رول کے cuts: [{word: کس لفظ پر، show: کیا دکھے، label: اسکرین پر نام}]؛ خالی ہو تو وقت کے حساب سے
    beats: list[dict] = field(default_factory=list)
    # اگلے سین سے جوڑ (اور step، camera): {opens: director.OPENINGS میں سے, link: پچھلی چیز سے اگلی کیسے نکلتی ہے, question: دیکھنے والا کیا سوچ رہا ہے}
    bridge: dict = field(default_factory=dict)
    # the line of a real source that is highlighted in this scene: {quote, source, title, date, url, checked} (proof.py)
    proof: dict = field(default_factory=dict)

    def motions(self) -> list[dict]:
        return [m for m in (self.motion, *self.visuals) if m]


@dataclass
class Script:
    title: str
    language: str             # en | ur
    hook: str
    description: str
    tags: list[str]
    scenes: list[Scene]
    approved: bool = False    # export سے پہلے user کی منظوری
    # wizard کے انتخاب (format، tone، niche، voice ...)؛ بعد کے مراحل انہیں استعمال کریں گے
    options: dict = field(default_factory=dict)

    def save(self, path: Path) -> None:
        path.write_text(json.dumps(asdict(self), ensure_ascii=False, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> "Script":
        data = json.loads(path.read_text(encoding="utf-8"))
        data["scenes"] = [Scene(**s) for s in data["scenes"]]
        return cls(**data)

    def pending_your_take(self) -> bool:
        return any(YOUR_TAKE_MARKER in s.narration for s in self.scenes)


@dataclass
class Word:
    text: str
    start: float  # سیکنڈ
    end: float
    raw: str = ""  # اسکرپٹ میں یہ لفظ جیسا لکھا تھا (caption کی شکل الگ ہو تو)


@dataclass
class SceneAudio:
    scene_id: int
    path: Path
    duration: float
    words: list[Word]  # timings اس سین کے شروع سے ناپی گئی ہیں


@dataclass
class Asset:
    """License Ledger کی ایک لائن: ہر استعمال شدہ چیز کا ذریعہ اور لائسنس۔"""
    scene_id: int
    kind: str          # video | image | audio | font
    source: str        # Pexels، ElevenLabs، generated ...
    title: str
    author: str
    url: str
    license: str
    license_url: str
    local_file: str = ""
    ai_generated: bool = False
    extra: dict = field(default_factory=dict)
