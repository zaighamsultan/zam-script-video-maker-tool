"""FFmpeg سے آخری MP4 بنانا۔

مراحل:
1. ہر سین کی فوٹیج کو ایک جیسے سائز، fps اور لمبائی میں ڈھالنا
2. سب سینز کو جوڑنا
3. آواز (اور اختیاری موسیقی، auto-ducking کے ساتھ) کو ملانا
4. captions جلا کر final.mp4 بنانا
"""
from __future__ import annotations

import shutil
from pathlib import Path

from . import config, media


def plain_clip(out: Path, size: tuple[int, int]) -> Path:
    """گہرا سادہ پس منظر (3D منظر کے پیچھے، جہاں کچھ نظر نہیں آتا)۔"""
    if not out.exists():
        media.ffmpeg("-f", "lavfi", "-i", f"color=c=0x120c08:s={size[0]}x{size[1]}:r={config.FPS}:d=2", "-pix_fmt", "yuv420p", str(out.resolve()))
    return out


def normalize_clip(src: Path, out: Path, size: tuple[int, int], seconds: float, kind: str = "video",
                   grade_filter: str = "") -> None:
    """کلپ کو crop/scale کر کے ہمارے فریم میں فٹ کریں؛ چھوٹا ہو تو loop کریں۔
    kind="image" ہو تو تصویر کو اتنے سیکنڈ کی ویڈیو بنا دیں (حرکت Remotion کا zoom دیتا ہے)۔
    grade_filter: color grade + grain (grading.video_filter)؛ LUT فائل out کے فولڈر میں ہوتی ہے۔"""
    w, h = size
    vf = (f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
          f"fps={config.FPS},setsar=1")
    if grade_filter:
        vf += "," + grade_filter
    vf += ",format=yuv420p"
    src = src.resolve()  # نیچے ffmpeg دوسرے فولڈر میں چلتا ہے، اس لیے پورا path
    source = ["-loop", "1", "-i", str(src)] if kind == "image" else ["-stream_loop", "-1", "-i", str(src)]
    # out کے فولڈر میں چلائیں تاکہ LUT کا نام بغیر پورے path کے دیا جا سکے (Windows کے ":" کا مسئلہ نہیں)
    media.ffmpeg(*source, "-t", f"{seconds:.3f}", "-vf", vf,
                 "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out.name, cwd=out.parent)


def concat_videos(parts: list[Path], out: Path, durations: list[float] | None = None) -> None:
    """کلپس جوڑیں۔ durations دیے ہوں تو ہر کلپ کو اتنا کاٹ کر (کلپس میں transition کے لیے اضافی دم ہوتی ہے)۔"""
    if durations is None:
        listing = out.with_suffix(".txt")
        listing.write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
        media.ffmpeg("-f", "concat", "-safe", "0", "-i", listing.name, "-c", "copy", out.name, cwd=out.parent)
        return
    args: list[str] = []
    for p in parts:
        args += ["-i", p.name]
    chains = [f"[{i}:v]trim=duration={d:.3f},setpts=PTS-STARTPTS[v{i}]" for i, d in enumerate(durations)]
    chains.append("".join(f"[v{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=1:a=0[out]")
    media.ffmpeg(*args, "-filter_complex", ";".join(chains), "-map", "[out]",
                 "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", out.name, cwd=out.parent)


def scene_audio(src: Path, out: Path, seconds: float) -> None:
    """ایک سین کی آواز، سین کی لمبائی تک خاموشی سے بڑھا کر (editor میں ہر سین الگ چلتا ہے)۔"""
    media.ffmpeg("-i", str(Path(src).resolve()), "-af", f"aresample=44100,aformat=channel_layouts=stereo,"
                 f"apad,atrim=0:{seconds:.3f}", "-c:a", "pcm_s16le", str(out.resolve()))


def build_audio(voice_files: list[Path], durations: list[float], out: Path,
                music: Path | None = None) -> None:
    """ہر سین کی آواز کو اس کے سین کی لمبائی تک بڑھا کر جوڑیں، پھر موسیقی ملائیں۔"""
    args: list[str] = []
    for f in voice_files:
        args += ["-i", str(f)]
    chains = []
    for i, d in enumerate(durations):
        chains.append(f"[{i}:a]aresample=44100,aformat=channel_layouts=stereo,apad,atrim=0:{d:.3f}[v{i}]")
    joined = "".join(f"[v{i}]" for i in range(len(durations)))
    chains.append(f"{joined}concat=n={len(durations)}:v=0:a=1[voice]")

    if music:
        m = len(voice_files)
        args += ["-stream_loop", "-1", "-i", str(music)]
        total = sum(durations)
        chains += [
            "[voice]asplit=2[vo][key]",
            f"[{m}:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.35,"
            f"atrim=0:{total:.3f},afade=t=out:st={max(total - 2, 0):.3f}:d=2[bg]",
            # auto-ducking: آواز آئے تو موسیقی دب جائے
            "[bg][key]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[ducked]",
            "[vo][ducked]amix=inputs=2:duration=first:normalize=0[out]",
        ]
        final = "[out]"
    else:
        final = "[voice]"

    media.ffmpeg(*args, "-filter_complex", ";".join(chains), "-map", final,
                 "-c:a", "pcm_s16le", str(out))


def prepare_font(work: Path, language: str) -> tuple[str, Path | None]:
    """captions کا فونٹ work/fonts میں رکھیں۔ واپس: (فونٹ کا نام، فونٹ فائل)۔"""
    fonts_dir = work / "fonts"
    fonts_dir.mkdir(exist_ok=True)
    win = Path("C:/Windows/Fonts")
    if language == "ur":
        nastaliq = sorted((config.SKILL / "assets" / "fonts").glob("NotoNastaliqUrdu*.ttf"))
        if nastaliq:
            shutil.copy(nastaliq[0], fonts_dir)
            return "Noto Nastaliq Urdu", nastaliq[0]
        print("⚠️  نستعلیق فونٹ نہیں ملا (assets/fonts)۔ عارضی طور پر Segoe UI استعمال ہو رہا ہے۔")
        if (win / "segoeuib.ttf").exists():
            shutil.copy(win / "segoeuib.ttf", fonts_dir)
        return "Segoe UI", None
    if (win / "arialbd.ttf").exists():
        shutil.copy(win / "arialbd.ttf", fonts_dir)
    return "Arial", None
