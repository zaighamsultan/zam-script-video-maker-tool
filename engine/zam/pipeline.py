"""پورا عمل ایک جگہ: اسکرپٹ -> آواز -> بی رول -> captions -> MP4 -> publish kit۔"""
from __future__ import annotations

import hashlib
import json
import math
import random
import shutil
import subprocess
from dataclasses import asdict
from pathlib import Path
from typing import Callable

from . import config, editing, grading, hearing, matching, media, motion_media, render, spoken, storyboard, voice
from .models import Asset, Scene, SceneAudio, Script, Word
from .numbers_en import english_numbers

PAD = 0.35  # ہر سین کے آخر میں تھوڑی سی خاموشی (سیکنڈ)
TAIL = 0.5  # ہر بی رول کلپ میں اضافی دم (transitions کے لیے)
EXTRA = 6.0  # editor میں کلپ کا شروع کا نقطہ آگے کرنے کی گنجائش (سیکنڈ)
# Remotion ایک ساتھ کتنے frames بنائے (یہ لیپ ٹاپ 4 cores اور 16GB RAM والا ہے)
REMOTION_CONCURRENCY = 2


class Progress:
    """کام کتنا ہو گیا: CLI میں print کرتا ہے، UI میں job کی progress bar چلاتا ہے۔"""

    def __init__(self, log: Callable[[str], None] = print,
                 on_percent: Callable[[int], None] | None = None):
        self.log = log
        self.on_percent = on_percent
        self.total = 1
        self.started = 0  # کتنے قدم شروع ہو چکے
        self.finished = False

    def step(self, message: str) -> None:
        """نیا قدم شروع ہوا؛ اس سے پہلے والا قدم مکمل سمجھا جاتا ہے۔"""
        self.log(message)
        self.started = min(self.started + 1, self.total)
        if self.on_percent:
            self.on_percent(self.percent)

    def finish(self) -> None:
        self.finished = True
        if self.on_percent:
            self.on_percent(100)

    @property
    def percent(self) -> int:
        # جو قدم ابھی چل رہا ہے وہ مکمل نہیں، اس لیے started - 1
        return 100 if self.finished else int(100 * max(self.started - 1, 0) / self.total)


def _load_cached_voice(cache: Path, engine: str, text: str) -> SceneAudio | None:
    """اگر اسی text اور اسی آواز سے پہلے audio بن چکی ہو تو وہی استعمال کریں (credits بچیں گے)۔"""
    if not cache.exists():
        return None
    data = json.loads(cache.read_text(encoding="utf-8"))
    if data["engine"] != engine or data["text"] != text or not Path(data["path"]).exists():
        return None
    return SceneAudio(data["scene_id"], Path(data["path"]), data["duration"],
                      [Word(**w) for w in data["words"]])


def make_voices(script: Script, project: Path, demo: bool, progress: Progress) -> list:
    """ہر سین کی آواز ایک بار بنائیں (short اور long دونوں ایک ہی آواز استعمال کرتے ہیں)۔"""
    audio_dir = project / "audio"
    audio_dir.mkdir(exist_ok=True)
    # wizard میں چنی گئی آواز، ورنہ .env والی
    voice_id = script.options.get("voice_id") or config.ELEVENLABS_VOICE_ID
    engine = f"elevenlabs:{voice_id}:{config.elevenlabs_model(script.language)}"
    reading = spoken.ensure(script, project, demo, progress.log)
    roman = script.options.get("caption_script") == "roman"
    notes: dict[int, tuple[Path, dict]] = {}  # the steadier recordings: they replace the first one only when they are clearer
    fresh: set[int] = set()  # جن کی آواز ابھی بنی: صرف انہی کے عدد سنے جاتے ہیں

    def make(scene: Scene, again: bool = False) -> SceneAudio:
        text = voice.spoken_text(scene)
        tokens = shown = speak = text.split()
        entry = reading.get("scenes", {}).get(str(scene.id))
        if entry and len(entry["speak"]) == len(tokens):
            speak = entry["speak"]
            shown = entry["roman"] if roman else tokens
            text = " ".join(speak)
        elif script.language == "ur" and not demo:  # captions کا انداز کچھ بھی ہو، عدد انگریزی میں ہی بولے جائیں
            speak = english_numbers(tokens, tokens)
            text = " ".join(speak) if speak != tokens else text
        # every spoken text keeps its own file: going back to an earlier version of a scene costs nothing
        cache = audio_dir / f"voice_{scene.id:02d}_{hashlib.sha1(f'{engine}|{text}'.encode()).hexdigest()[:8]}.json"
        audio = None if again else _load_cached_voice(cache, engine, text)
        if audio:
            progress.step(f"🎙️ سین {scene.id}: آواز (پہلے سے بنی ہوئی)")
        else:
            if not again:
                progress.step(f"🎙️ سین {scene.id}: آواز بن رہی ہے...")
            audio = voice.elevenlabs_voice(scene, audio_dir, voice_id, script.language, text, **({"steady": True} if again else {}))
            fresh.add(scene.id)
            kept = cache.with_name(f"{cache.stem}{'_steady' if again else ''}{audio.path.suffix}")
            if audio.path.exists():
                audio.path.replace(kept)
                audio.path = kept
            note = {
                "engine": engine, "text": text, "scene_id": audio.scene_id,
                "path": str(audio.path), "duration": audio.duration,
                "words": [asdict(w) for w in audio.words],
            }
            if again:
                notes[scene.id] = (cache, note)
            else:
                cache.write_text(json.dumps(note, ensure_ascii=False, indent=1), encoding="utf-8")
        audio.words = spoken.display_words(audio.words, tokens, speak, shown)
        return audio

    voices = [make(s) for s in script.scenes]
    if fresh and script.language == "ur":
        by_id = {s.id: s for s in script.scenes}
        heard = hearing.check([v for v in voices if v.scene_id in fresh], lambda i: make(by_id[i], again=True), progress.log)
        for i in heard:
            notes[i][0].write_text(json.dumps(notes[i][1], ensure_ascii=False, indent=1), encoding="utf-8")
        voices = [heard.get(v.scene_id, v) for v in voices]
    voices = [clean_voice(v, audio_dir) for v in voices]
    if most := script.options.get("breath"):
        voices = [shorter_breaths(v, audio_dir, most) for v in voices]
    return [room_for_event(s, cinematic_pause(s, v, audio_dir), audio_dir, s is script.scenes[-1], script.options.get("quiet") or 0.0) for s, v in zip(script.scenes, voices)]




def loud_parts(path: Path):
    """The numbers of all pieces of 20 ms in which the voice is heard."""
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True).stdout
    wave = np.frombuffer(raw[:len(raw) // 2 * 2], np.int16).astype(np.float32) / 32768
    level = np.sqrt((wave[:len(wave) // 160 * 160].reshape(-1, 160) ** 2).mean(axis=1))
    return np.where(level > 0.012)[0]


def speech_end(path: Path) -> float:
    """The second in which the last sound of the voice is over."""
    loud = loud_parts(path)
    return float(loud[-1] + 1) * 0.02 if len(loud) else 0.0


def shorter_breaths(audio: SceneAudio, folder: Path, most: float) -> SceneAudio:
    """The voice sometimes waits a whole second between two short sentences: no silence inside a scene is longer than `most`.
    Only silence is cut, out of its middle; the words keep their sound and move with it."""
    loud = loud_parts(audio.path)
    cuts = [(a * 0.02 + 0.02 + most / 2, b * 0.02 - most / 2) for a, b in zip(loud, loud[1:]) if (b - a - 1) * 0.02 > most + 0.12]
    if not cuts:
        return audio
    keep = list(zip([0.0, *[b for _, b in cuts]], [*[a for a, _ in cuts], audio.duration]))
    now = lambda x: round(x - sum(min(max(0.0, x - a), b - a) for a, b in cuts), 3)  # noqa: E731
    out = folder / f"voice_{audio.scene_id:02d}_breath.wav"
    parts = "".join(f"[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS[p{i}];" for i, (a, b) in enumerate(keep))
    media.ffmpeg("-i", str(audio.path.resolve()), "-filter_complex", parts + "".join(f"[p{i}]" for i in range(len(keep))) + f"concat=n={len(keep)}:v=0:a=1", str(out.resolve()))
    return SceneAudio(audio.scene_id, out, now(audio.duration), [Word(w.text, now(w.start), now(w.end), w.raw) for w in audio.words])


def spread_words(words: list[Word], end: float) -> list[Word]:
    """The voice service sometimes gives several words one and the same moment: they share the real time until the next word."""
    out = [Word(w.text, w.start, min(w.end, max(end, w.start)), w.raw) for w in words]
    i = 0
    while i < len(out):
        j = i
        while j < len(out) and out[j].end - out[j].start < 0.02:
            j += 1
        if j == i:
            i += 1
            continue
        a, b = out[i].start, out[j].start if j < len(out) else max(end, out[i].start + 0.12 * (j - i))
        size = [len(w.text) + 1 for w in out[i:j]]
        for k in range(i, j):
            t0, t1 = a + (b - a) * sum(size[:k - i]) / sum(size), a + (b - a) * sum(size[:k - i + 1]) / sum(size)
            out[k] = Word(out[k].text, round(t0, 3), round(t1, 3), out[k].raw)
        i = j
    return out


def clean_voice(audio: SceneAudio, folder: Path) -> SceneAudio:
    """Words at their real time, and no dead silence after the last one."""
    end = speech_end(audio.path)
    if not end:
        return audio
    words = spread_words(audio.words, end)
    if audio.duration - end < 0.4:
        return SceneAudio(audio.scene_id, audio.path, audio.duration, words)
    out, length = folder / f"voice_{audio.scene_id:02d}_clean.wav", round(end + 0.15, 3)
    media.ffmpeg("-i", str(audio.path.resolve()), "-t", f"{length}", "-af", f"afade=t=out:st={length - 0.1:.3f}:d=0.1", str(out.resolve()))
    return SceneAudio(audio.scene_id, out, length, words)


def cinematic_pause(scene, audio: SceneAudio, folder: Path) -> SceneAudio:
    """سورج والا منظر بڑے لفظ پر ہو اور آواز فوراً آگے نکل جائے، تو اس لفظ کے بعد خاموشی بڑھائیں۔
    آواز وہی رہتی ہے (دوبارہ نہیں بنتی)، صرف دو جملوں کے بیچ کا وقفہ لمبا ہوتا ہے۔"""
    from .auto import SUN_SECONDS, motion_starts
    motions = scene.motions()
    if len(motions) < 2 or motions[0]["kind"] != "sun":
        return audio
    words = [{"text": w.text, "raw": w.raw, "start": w.start} for w in audio.words]
    # یہاں وقفہ ابھی لگنا ہے، اس لیے اگلا منظر بہت قریب ہو تب بھی اس کا لفظ ڈھونڈیں
    nxt = next((w for w in audio.words if w.start > 0 and _starts_with(w, motions[1].get("start", ""))), None)
    if nxt is None or motion_starts(motions[:1], words, audio.duration)[0] > 0.3 or nxt.start >= SUN_SECONDS:
        return audio
    before = [w for w in audio.words if w.start < nxt.start]
    if not before:
        return audio
    gap = round(SUN_SECONDS - nxt.start, 3)
    # وقفہ وہاں جہاں آواز پہلے ہی سب سے زیادہ رکتی ہے (عموماً سال کے فوراً بعد)، جملے کے بیچ کبھی نہیں
    after = [*before[1:], nxt]
    n = max(range(len(before)), key=lambda i: after[i].start - before[i].end)
    split = after[n].start
    cut = round(before[n].end + min(0.3, max(0.0, split - before[n].end) / 2), 3)
    out = folder / f"voice_{scene.id:02d}_pause.wav"
    form = "aformat=sample_rates=44100:channel_layouts=mono"
    media.ffmpeg("-i", str(audio.path.resolve()), "-f", "lavfi", "-t", f"{gap}", "-i", "anullsrc=r=44100:cl=mono", "-filter_complex",
                 f"[0:a]{form},asplit[x][y];[x]atrim=0:{cut},afade=t=out:st={max(0, cut - 0.05)}:d=0.05[a];"
                 f"[y]atrim={cut},asetpts=PTS-STARTPTS[b];[1:a]{form}[s];[a][s][b]concat=n=3:v=0:a=1", str(out.resolve()))
    moved = [w if w.start < split else Word(w.text, w.start + gap, w.end + gap, w.raw) for w in audio.words]
    return SceneAudio(audio.scene_id, out, audio.duration + gap, moved)


def room_for_event(scene, audio: SceneAudio, folder: Path, closing: bool, quiet: float = 0.0) -> SceneAudio:
    """A scene of its own ("own") shows something happen: silence after the voice when the words are over too early for it.
    The same for the name of a real picture that comes with the last words."""
    from .auto import NAME_SECONDS, OWN_AFTER, OWN_SECONDS, PROOF_SECONDS, item_times, motion_starts
    motions = scene.motions()
    if not motions or motions[-1]["kind"] not in ("own", "footage"):
        return audio
    words, whole = [{"text": w.text, "raw": w.raw, "start": w.start} for w in audio.words], audio.duration + PAD
    start = motion_starts(motions, words, whole)[-1] or 0.0
    if motions[-1]["kind"] == "own":
        gap = max((PROOF_SECONDS if scene.proof else OWN_SECONDS) - (whole - start), OWN_AFTER + quiet if closing else quiet)  # quiet: the silence of a calm video, in which the event is heard
    else:
        last = item_times(motions[-1], words, start, whole)
        gap = min(0.9, NAME_SECONDS - (whole - last[-1])) if last else 0.0
    gap = round(gap, 2)
    if gap < 0.1:
        return audio
    out = folder / f"voice_{scene.id:02d}_room.wav"
    media.ffmpeg("-i", str(audio.path.resolve()), "-af", f"apad=pad_dur={gap}", str(out.resolve()))
    return SceneAudio(audio.scene_id, out, audio.duration + gap, audio.words)


def _starts_with(w: Word, wanted: str) -> bool:
    from .auto import word_time
    return bool(wanted) and word_time([{"text": w.text, "raw": w.raw, "start": 1.0}], wanted) is not None


# fast cuts: ایک سین میں کئی کلپس۔ pace = fast (ہر ~2.6 سیکنڈ) | medium (~3.8) | normal (ایک کلپ)
PACE_SECONDS = {"fast": 2.6, "medium": 3.8}
MAX_SHOTS = 8
LONGEST_SHOT = 4.2  # اس سے لمبا کوئی shot نہیں (rule book: ہر 4 سیکنڈ میں نئی تصویر)


def cut_points(secs: float, words: list, shot: float | None, seed: int) -> list[float]:
    """سین کے اندر cuts کہاں ہوں (سین کے شروع سے سیکنڈ)؛ ممکن ہو تو کسی لفظ کے شروع پر۔"""
    if not shot:
        return []
    n = max(1, min(MAX_SHOTS, round(secs / shot)))
    if n <= 1:
        return []
    rng = random.Random(seed)
    seg = secs / n
    starts = [w.start for w in words]
    out = []
    for k in range(1, n):
        target = seg * k + rng.uniform(-0.15, 0.15) * seg
        near = [s for s in starts if abs(s - target) <= 0.45]
        at = min(near, key=lambda s: abs(s - target)) if near else target
        if (not out or at - out[-1] >= 1.2) and 1.2 <= at <= secs - 1.0:
            out.append(round(at, 2))
    return out


def beat_shots(secs: float, words: list, beats: list[dict]) -> list[tuple[float, str]]:
    """director کے cuts: ہر shot اسی لفظ پر جس کی وہ بات دکھاتا ہے؛ 4 سیکنڈ سے لمبا shot برابر حصوں میں کٹتا ہے۔
    واپس: پہلے کے بعد والے shots [(سیکنڈ، تلاش)]۔"""
    from .auto import word_time
    said = [{"text": w.text, "raw": w.raw, "start": w.start} for w in words]
    shots, prev = [(0.0, beats[0]["show"])], 0.0
    for b in beats[1:]:
        at = word_time(said, b["word"], prev)
        if at is not None and at - prev >= 1.0 and at <= secs - 0.9:
            shots.append((round(at, 2), b["show"]))
            prev = at
    out = []
    for i, (at, show) in enumerate(shots):
        end = shots[i + 1][0] if i + 1 < len(shots) else secs
        out.append((at, show))
        pieces = math.ceil((end - at) / LONGEST_SHOT)
        for k in range(1, pieces):
            goal, last = at + (end - at) * k / pieces, out[-1][0]
            mid = min((w.start for w in words if last + 1.2 < w.start < end - 1.2 and abs(w.start - goal) < 1.0),
                      key=lambda s: abs(s - goal), default=goal)
            out.append((round(mid, 2), show))
    return out[1:]


def named(scene: Scene, asset: Asset | None) -> dict:
    """shot کا نام اسکرین پر تبھی، جب clip اسی تلاش سے ملی ہو: نام اور تصویر ایک ہی بات کہیں۔"""
    want = (asset.extra.get("query") or "").lower() if asset else ""
    label = next((b["label"] for b in scene.beats if b.get("label") and b["show"].lower() == want), "")
    return {"label": label} if label else {}


def first_seen(scene: Scene, words: list, gaps: list[tuple[float, float]]) -> str:
    """سین 3D منظر سے شروع ہو تو پیچھے کی clip اس کے ختم ہونے پر کھلتی ہے: تب جو بات ہو رہی ہے اس کی تلاش۔"""
    if not scene.beats or not gaps or gaps[0][0] < 0.1:
        return ""
    from .auto import word_time
    said = [{"text": w.text, "raw": w.raw, "start": w.start} for w in words]
    show, prev = scene.beats[0]["show"], 0.0
    for b in scene.beats[1:]:
        at = word_time(said, b["word"], prev)
        if at is None or at > gaps[0][0] + 1.0:
            break
        show, prev = b["show"], at
    return show


def voice_assets(demo: bool) -> list[Asset]:
    return [Asset(0, "audio", "ElevenLabs", "AI voiceover", "ElevenLabs", "https://elevenlabs.io",
                  "ElevenLabs Terms (commercial use needs a paid plan)",
                  "https://elevenlabs.io/terms-of-use", ai_generated=True)]


# ---------------------------------------------------------------- prepare (ایک بار)

def assets_dir(project: Path, fmt: str) -> Path:
    """ایک format کا تیار شدہ مواد: کلپس، آواز، فونٹ اور timeline.json (preview اسی سے چلتا ہے)۔"""
    return project / f"assets_{fmt}"


def fingerprint(project: Path, script: Script, demo: bool, music: Path | None = None) -> str:
    """اسکرپٹ اور storyboard کا وہ حصہ جو فوٹیج/آواز بدلتا ہے۔ یہ نہ بدلے تو دوبارہ تیاری کی ضرورت نہیں۔"""
    data = {
        "lang": script.language, "demo": demo, "music": str(music or ""),
        "voice": script.options.get("voice_id") or "",
        "scenes": [[s.narration, s.on_screen_text, s.broll_keywords] for s in script.scenes],
        "picks": "" if demo else storyboard.signature(storyboard.load(project)),
        "grade": script.options.get("grade") or {},
        "pace": script.options.get("pace") or "normal",
    }
    if script.language == "ur" and not demo and any(ch.isdigit() for s in script.scenes for ch in s.narration):
        data["numbers"] = 1  # numbers_en کا طریقہ بدلے تو یہ عدد بڑھائیں: آواز نئی بنے
    if script.options.get("caption_script"):
        data["captions"] = script.options["caption_script"]
        readings = project / "readings.json"  # Roman الفاظ بعد میں ملیں یا بدلیں تو timeline نئی بنے
        data["readings"] = hashlib.sha1(readings.read_bytes()).hexdigest() if readings.exists() else ""
    media_scenes = [m for s in script.scenes for m in s.motions() if m["kind"] in (*motion_media.KINDS, "sun")]
    if media_scenes:
        data["motion_media"] = media_scenes
    if any(s.motion for s in script.scenes):
        data["plan"] = 1  # auto.motion_plan یا seen_shots کا حساب بدلے تو یہ عدد بڑھائیں
    if any(len(s.motions()) > 1 and s.motions()[0]["kind"] == "sun" for s in script.scenes):
        data["pause"] = 2  # cinematic_pause کا طریقہ بدلے تو یہ عدد بڑھائیں
    if script.options.get("breath"):
        data["breath"] = script.options["breath"]
    if script.options.get("quiet"):
        data["quiet"] = script.options["quiet"]
    data["chosen"] = dict(sorted(matching.picks.items()))
    if any(s.beats for s in script.scenes):
        data["beats"] = [s.beats for s in script.scenes]
    if any(s.bridge.get("camera") for s in script.scenes):
        data["links"] = [[s.bridge.get("opens"), s.bridge.get("camera")] for s in script.scenes]
        data["names"] = [[b.get("label", "") for b in s.beats] for s in script.scenes]
    if bare := bare_scenes(script, project):
        data["bare"] = bare
    return hashlib.sha1(json.dumps(data, ensure_ascii=False).encode()).hexdigest()[:16]


def ensure_grade(script: Script, project: Path) -> dict:
    """پراجیکٹ کا color grade؛ پہلے سے نہ ہو تو Variation Engine ایک چن کر محفوظ کرے۔"""
    grade = script.options.get("grade")
    if not grade:
        grade = grading.pick_grade()
        script.options["grade"] = grade
        script.save(project / "script.json")
    return grade


def ensure_storyboard(script: Script, project: Path, demo: bool, progress: Progress) -> dict | None:
    """ہر سین کے بی رول امیدوار (صرف جو نئے یا بدلے ہوں)۔ demo میں کوئی تلاش نہیں۔"""
    if demo:
        return None
    return storyboard.ensure(
        script, project, progress.log,
        on_scene=lambda s: progress.step(f"🔎 سین {s.id}: بی رول کی تلاش ({', '.join(s.broll_keywords)})"),
    )


def _motion_plan(scene: Scene, words: list, secs: float) -> list[dict | None]:
    """سین کے مناظر کب سے کب تک فریم ڈھانپتے ہیں (وہی حساب جو layer بناتے وقت لگتا ہے)۔"""
    from .auto import motion_plan  # auto خود pipeline کو import کرتا ہے
    return motion_plan(scene.motions(), [{"text": w.text, "raw": w.raw, "start": w.start} for w in words], secs)


def open_gaps(plan: list[dict | None], secs: float) -> list[tuple[float, float]]:
    """سین کے وہ حصے جہاں کوئی منظر اوپر نہیں، یعنی پیچھے کی اصلی clip نظر آتی ہے۔"""
    out, at = [], 0.0
    for p in sorted((p for p in plan if p), key=lambda p: p["start"]):
        if p["start"] - at > 0.05:
            out.append((at, p["start"]))
        at = max(at, p["end"])
    return [*out, (at, secs)] if secs - at > 0.05 else out


def seen_shots(shots: list[tuple[float, str]], gaps: list[tuple[float, float]], first_show: str = "") -> list[tuple[float, str]]:
    """shots میں سے وہ جو نظر آتے ہیں۔ منظر ختم ہوتے ہی نئی clip کھلے (سین کی پہلی clip سب سے پہلے خالی حصے کی ہے)۔"""
    out = []
    for n, (lo, hi) in enumerate(gaps):
        inside = [s for s in shots if lo + 1.0 <= s[0] < hi - 0.8]
        if n:
            show = next((show for at, show in reversed(shots) if at <= lo + 1.0), first_show)
            out.append((round(lo, 2), show))
        out += inside
    return out


def bare_scenes(script: Script, project: Path) -> list[int]:
    """وہ سین جن کی 3D layer user نے editor میں ہٹا دی: وہاں پیچھے کی اصلی clip چاہیے۔"""
    if not (project / "edit.json").exists():
        return []
    layers = {o.get("anchorScene") for o in editing.load(project)["overlays"] if o.get("type") == "motion" and not o.get("hidden")}
    waiting = script.options.get("relayer") or []  # ابھی چنا گیا منظر: layer اس تیاری کے بعد بنے گی
    return [s.id for s in script.scenes if s.motion and s.id not in layers and s.id not in waiting]


def heard_too(fp: str, voices: list) -> str:
    """The same words in a new recording are a new video: other times, another sound."""
    seen = hashlib.sha1(fp.encode())
    for v in voices:
        seen.update(repr([(w.text, w.start, w.end) for w in v.words]).encode())
        if Path(v.path).exists():
            seen.update(Path(v.path).read_bytes())
    return seen.hexdigest()[:16]


def prepare_format(script: Script, project: Path, fmt: str, voices: list, demo: bool,
                   music: Path | None, progress: Progress, board: dict | None = None) -> dict:
    """چنے ہوئے بی رول کو ایک جیسے سائز میں ڈھالیں، آواز ملائیں، اور timeline.json لکھیں۔"""
    d = assets_dir(project, fmt)
    fp = heard_too(fingerprint(project, script, demo, music), voices)
    tl_file = d / "timeline.json"
    if tl_file.exists():
        timeline = json.loads(tl_file.read_text(encoding="utf-8"))
        # پرانی تیاری میں ہر سین کی الگ آواز نہیں تھی؛ editor کے لیے وہ ضروری ہے
        clips_ok = all((d / s["clip"]).exists() and s.get("audio") and (d / s["audio"]).exists()
                       and all((d / c["clip"]).exists() for c in s.get("cuts", []))
                       for s in timeline["scenes"])
        if timeline.get("fingerprint") == fp and clips_ok and (d / timeline["audio"]).exists():
            for scene in script.scenes:
                progress.step(f"🎞️ [{fmt}] سین {scene.id}: بی رول (پہلے سے تیار)")
            return timeline

    # پچھلی تیاری کے کلپس: جو سین نہیں بدلے، ان کا کلپ دوبارہ نہیں بنتا (editor میں ایک کلپ بدلنا تیز رہے)
    old_scenes = {}
    if tl_file.exists():
        old_scenes = {s["id"]: s for s in json.loads(tl_file.read_text(encoding="utf-8"))["scenes"]}
    d.mkdir(parents=True, exist_ok=True)
    # Realism: سب کلپس پر ایک ہی color grade اور grain
    grade = script.options.get("grade") or {}
    lut = grading.lut_file(grade.get("look", "none"))
    if lut:
        shutil.copy(lut, d / "grade.cube")
    grade_filter = grading.video_filter(grade)
    if grade_filter:
        progress.log(f"🎨 color grade: {grading.LOOKS[grade.get('look', 'none')][0]}, grain: {grade.get('grain')}")
    size = config.SIZES[fmt]
    fps = config.FPS
    durations = [v.duration + PAD for v in voices]  # سین = آواز + تھوڑا وقفہ
    assets: list[Asset] = []
    # Roman Urdu captions: labels بھی Roman، اور ویڈیو کا متن بائیں سے دائیں
    reading = spoken.ensure(script, project, demo, progress.log)
    roman = script.options.get("caption_script") == "roman" and bool(reading.get("scenes"))
    labels = reading.get("labels", {}) if roman else {}

    # 1) بی رول + ہر سین کی اپنی آواز (editor میں سینز کی ترتیب بدلی جا سکے)
    skies: dict[str, tuple] = {}
    scenes_tl, frame, keep = [], 0, {"timeline.json", "assets.json", "mix.wav", "grade.cube"}
    shot = None if demo else PACE_SECONDS.get(script.options.get("pace") or "normal")
    # ہر سین کا اپنا چنا ہوا کلپ، تاکہ fast cuts میں وہ کسی اور سین میں دوبارہ نہ آئے
    used = {(e.get("selected") or "") for e in (board or {}).get("scenes", {}).values()}
    bare = bare_scenes(script, project)
    for scene, secs, v in zip(script.scenes, durations, voices):
        # 3D منظر پہلے لمحے سے پورا سین ڈھانپے تو پیچھے کی clip کبھی نظر نہیں آتی: نہ download، نہ credit
        plan = [] if demo or scene.id in bare or not scene.motion else _motion_plan(scene, v.words, secs)
        gaps = open_gaps(plan, secs)
        covered = not gaps
        found = None if demo or covered or board is None else storyboard.materialize(project, board, scene, progress.log, first_seen(scene, v.words, gaps))
        if covered:
            src, asset, kind = render.plain_clip(d / f"plain_{size[0]}.mp4", size), None, "video"
        elif found is None and not demo and board is not None:  # خالی رنگ کبھی نہیں: سادہ تلاش، ورنہ صاف پیغام کے ساتھ رک جائیں
            src, asset, kind = storyboard.rescue(project, board, scene, size, progress.log)
        else:
            src, asset, kind = found
        if asset:
            asset.extra["format"] = fmt
            assets.append(asset)

        clip, audio = f"seg_{scene.id:02d}.mp4", f"voice_{scene.id:02d}.wav"
        # کلپ میں اضافی حصہ: transition کی دم (TAIL) اور editor میں "کلپ کہاں سے شروع ہو" کے لیے EXTRA
        clip_secs = secs + TAIL + EXTRA
        key = hashlib.sha1(f"{Path(src).resolve()}|{kind}|{clip_secs:.3f}|{grade}|{size}".encode()).hexdigest()[:12]
        old = old_scenes.get(scene.id)
        if old and old.get("key") == key and (d / clip).exists():
            progress.step(f"🎞️ [{fmt}] سین {scene.id}: بی رول (پہلے سے تیار)")
        else:
            progress.step(f"🎞️ [{fmt}] سین {scene.id}: بی رول تیار ہو رہا ہے")
            src = motion_media.calm_sky(src, kind, "" if asset is None else f"{asset.title} {' '.join(scene.broll_keywords[:1])}", clip_secs, progress.log)
            render.normalize_clip(src, d / clip, size, clip_secs, kind, grade_filter)
        render.scene_audio(v.path, d / audio, secs)
        keep |= {clip, audio}

        # fast cuts: اسی سین کے مزید کلپس، ہر ایک اپنے حصے کے لیے
        cuts = []
        shots = (beat_shots(secs, v.words, scene.beats) if scene.beats and shot
                 else [(p, "") for p in cut_points(secs, v.words, shot, scene.id)])
        # 3D منظر کے پیچھے کے shots نظر نہیں آتے: ان کی download بچائیں
        if plan:
            shots = seen_shots(shots, gaps, scene.beats[0]["show"] if scene.beats else "")
        points = [at for at, _ in shots]
        extras = (storyboard.extra_clips(board, scene, len(points), used, progress.log, [show for _, show in shots])
                  if points and board else [])
        for k, ((src2, asset2, kind2), at) in enumerate(zip(extras, points), start=1):
            end = points[k] if k < len(points) else secs
            name = f"cut_{scene.id:02d}_{k}.mp4"
            cut_secs = end - at + TAIL + 0.5
            ck = hashlib.sha1(f"{Path(src2).resolve()}|{cut_secs:.3f}|{grade}|{size}".encode()).hexdigest()[:12]
            old_cut = next((c for c in (old or {}).get("cuts", []) if c.get("clip") == name), None)
            if not (old_cut and old_cut.get("key") == ck and (d / name).exists()):
                src2 = motion_media.calm_sky(src2, kind2, asset2.title, cut_secs, progress.log)
                render.normalize_clip(src2, d / name, size, cut_secs, kind2, grade_filter)
            asset2.extra["format"] = fmt
            assets.append(asset2)
            keep.add(name)
            cuts.append({"clip": name, "at": at, "key": ck, "show": asset2.extra.get("query", ""), **named(scene, asset2)})
        if cuts:
            progress.log(f"   ✂️ سین {scene.id}: {len(cuts) + 1} shots")

        # gallery / tv: اصلی لوگوں کی تصاویر اور clips
        motion_files: list = []
        for k, m in enumerate(scene.motions() if not demo else []):
            n_items = len(m.get("items") or [])
            if m["kind"] not in motion_media.KINDS:
                motion_files += [None] * n_items
                continue
            when = plan[k] if k < len(plan) else None
            ends = [*when["at"][1:], when["end"]] if when else []
            files, extra_assets = motion_media.prepare(scene.id, m, d, secs + 0.5, grade_filter, labels, progress.log,
                                                       first=len(motion_files), frame=size, used=used,
                                                       spans=[b - a for a, b in zip(when["at"], ends)] if when else None)
            for a in extra_assets:
                a.extra["format"] = fmt
            assets += extra_assets
            motion_files += files
            keep |= {x["src"] for f in files if f for x in (f, *f.get("more", []))}
        # کھلے منظر کے پیچھے اصلی آسمان
        sky = None
        if mood := next((x for m in scene.motions() if (x := motion_media.sky_for(m))), "") if not demo else "":
            if mood not in skies:
                skies[mood] = motion_media.prepare_sky(mood, scene.id, d, sum(map(ord, project.name)), progress.log)
                assets += skies[mood][1]
            sky = skies[mood][0]
            keep |= {f"sky_{mood}.mp4", f"sky_{mood}.json"} if sky else set()

        # 3D منظر شروع سے ہو تو اس کا اپنا بڑا لفظ کافی ہے؛ اوپر دوسرا عنوان نہیں
        title = scene.on_screen_text
        if plan and plan[0] and plan[0]["start"] < 0.5:
            title = ""

        n_frames = round(secs * fps)
        scenes_tl.append({
            "id": scene.id, "section": scene.section, "from": frame, "durationInFrames": n_frames,
            "clip": clip, "clipSeconds": round(clip_secs, 3), "audio": audio, "key": key,
            "onScreenText": labels.get(title, title), "cuts": cuts, "show": asset.extra.get("query", "") if asset else "",
            **({"motionMedia": motion_files} if any(motion_files) else {}), **({"sky": sky} if sky else {}),
            **named(scene, asset), **{k: scene.bridge[k] for k in ("opens", "camera") if scene.bridge.get(k)},
            # اس سین کے الفاظ، سین کے شروع سے (ترتیب بدلنے پر بھی captions ساتھ چلیں)
            "words": [{"text": w.text, "start": round(w.start, 3), "end": round(w.end, 3), **({"raw": w.raw} if w.raw else {})}
                      for w in v.words],
        })
        frame += n_frames

    # پرانی، اب غیر ضروری فائلیں ہٹا دیں (fonts فولڈر اور brand logo رہنے دیں)
    for f in d.iterdir():
        if f.is_file() and f.name not in keep and not f.name.startswith("brand_logo") and f.suffix in (".mp4", ".wav"):
            f.unlink()

    # 2) پوری آواز (+ موسیقی): FFmpeg engine کے لیے
    render.build_audio([v.path for v in voices], durations, d / "mix.wav", music)

    # 3) الفاظ کی timing پوری ویڈیو کے حساب سے
    words, t = [], 0.0
    for v, secs in zip(voices, durations):
        words += [{"text": w.text, "start": round(w.start + t, 3), "end": round(w.end + t, 3)}
                  for w in v.words]
        t += secs

    # 4) فونٹ
    font_name, font_file = render.prepare_font(d, script.language)
    if font_file:
        assets.append(Asset(0, "font", "Google Fonts", font_name, "Google", "https://fonts.google.com",
                            "SIL Open Font License 1.1", "https://openfontlicense.org"))

    timeline = {
        "fingerprint": fp, "format": fmt, "title": script.title,
        "language": "en" if roman else script.language, "labels": labels,
        "width": size[0], "height": size[1], "fps": fps, "durationInFrames": frame,
        "audio": "mix.wav", "scenes": scenes_tl, "words": words,
        "font": {"family": font_name, "file": f"fonts/{font_file.name}" if font_file else None},
    }
    tl_file.write_text(json.dumps(timeline, ensure_ascii=False, indent=1), encoding="utf-8")
    (d / "assets.json").write_text(json.dumps([asdict(a) for a in assets], ensure_ascii=False, indent=1),
                                   encoding="utf-8")
    return timeline


# ---------------------------------------------------------------- پورا عمل

def prepare_project(project: Path, formats: list[str], demo: bool, music: Path | None = None,
                    progress: Progress | None = None) -> dict[str, dict]:
    """صرف تیاری (آواز + بی رول + timeline)، تاکہ render سے پہلے preview دیکھا جا سکے۔"""
    script = Script.load(project / "script.json")
    progress = progress or Progress()
    n = len(script.scenes)
    # آواز + بی رول کی تلاش + ہر format میں ہر سین کی تیاری
    progress.total = n + (0 if demo else n) + len(formats) * n
    voices = make_voices(script, project, demo, progress)
    board = ensure_storyboard(script, project, demo, progress)
    ensure_grade(script, project)
    timelines = {fmt: prepare_format(script, project, fmt, voices, demo, music, progress, board)
                 for fmt in formats}
    progress.finish()
    return timelines
