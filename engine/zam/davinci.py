"""DaVinci Resolve: the project of a video, made in three ways from one plan.

1. DaVinci Studio lets other programs in: the project is built at once.
2. The free DaVinci does not. For it there is one button inside DaVinci: Workspace > Scripts > ZAM Video. It builds the
   project of the newest video (bins, tracks, clips, levels, markers).
3. Without DaVinci, or on another computer: the .fcpxml file, File > Import > Timeline.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path
from xml.sax.saxutils import quoteattr

from . import config, deliver, media

BUTTON = "ZAM Video.py"
LATEST = Path.home() / ".zam-video" / "latest.json"  # the button reads here which video to build


def _spots() -> dict:
    """Where DaVinci lives on this kind of computer."""
    if sys.platform == "win32":
        base = Path(os.getenv("PROGRAMDATA", "C:/ProgramData")) / "Blackmagic Design/DaVinci Resolve"
        home = Path(os.getenv("PROGRAMFILES", "C:/Program Files")) / "Blackmagic Design/DaVinci Resolve"
        return {"app": home / "Resolve.exe", "scripts": [base / "Fusion/Scripts/Utility"], "api": base / "Support/Developer/Scripting",
                "lib": home / "fusionscript.dll", "python": home / "ResolvePython/ResolvePython.exe"}
    if sys.platform == "darwin":
        app = Path("/Applications/DaVinci Resolve/DaVinci Resolve.app")
        tail = "Library/Application Support/Blackmagic Design/DaVinci Resolve"
        return {"app": app, "scripts": [Path.home() / tail / "Fusion/Scripts/Utility"], "api": Path("/") / tail / "Developer/Scripting",
                "lib": app / "Contents/Libraries/Fusion/fusionscript.so", "python": app / "Contents/Applications/ResolvePython"}
    home = Path("/opt/resolve")
    return {"app": home / "bin/resolve", "scripts": [Path.home() / ".local/share/DaVinciResolve/Fusion/Scripts/Utility"],
            "api": home / "Developer/Scripting", "lib": home / "libs/Fusion/fusionscript.so", "python": home / "bin/ResolvePython"}


def installed() -> bool:
    return _spots()["app"].exists()


def add_button() -> bool:
    """Puts "ZAM Video" into DaVinci's Workspace > Scripts menu. DaVinci reads that menu when it starts."""
    if not installed():
        return False
    done = False
    for folder in _spots()["scripts"]:
        try:
            folder.mkdir(parents=True, exist_ok=True)
            shutil.copy(config.SKILL / "davinci" / BUTTON, folder / BUTTON)
            done = True
        except OSError:
            continue
    return done


def running() -> bool:
    if sys.platform == "win32":
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq Resolve.exe", "/NH"], capture_output=True, text=True).stdout
        return "Resolve.exe" in out
    return subprocess.run(["pgrep", "-x", "resolve" if sys.platform != "darwin" else "Resolve"], capture_output=True).returncode == 0


def start() -> None:
    app = _spots()["app"]
    if sys.platform == "win32":
        os.startfile(app)  # noqa: S606 - the user's own DaVinci
    else:
        subprocess.Popen(["open", str(app)] if sys.platform == "darwin" else [str(app)], start_new_session=True)


def from_outside() -> str | None:
    """Try to build the project in the open DaVinci (Studio with external scripting on). None when it does not let us in."""
    spots = _spots()
    python = spots["python"] if spots["python"].is_file() else Path(sys.executable)
    env = {**os.environ, "RESOLVE_SCRIPT_API": str(spots["api"]), "RESOLVE_SCRIPT_LIB": str(spots["lib"]), "PYTHONPATH": str(spots["api"] / "Modules"),
           "PYTHONIOENCODING": "utf-8"}
    try:
        r = subprocess.run([str(python), str(config.SKILL / "davinci" / BUTTON)], capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=600)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout.strip().splitlines()[-1] if r.returncode == 0 and r.stdout.strip() else None


def fcpxml(plan: dict, out: Path) -> None:
    """The timeline as FCPXML. Every clip hangs on the scene it starts in; lanes are the tracks above and below."""
    fps = plan["fps"]

    def t(frames: float) -> str:
        f = Fraction(frames).limit_denominator(1) / fps
        return f"{f.numerator}/{f.denominator}s" if f.denominator > 1 else f"{f.numerator}s"
    assets, ids = [], {}
    for track in plan["tracks"]:
        for c in track["clips"]:
            if c["file"] in ids:
                continue
            ids[c["file"]] = f"a{len(ids) + 1}"
            uri, video = Path(c["file"]).resolve().as_uri(), track["type"] == "video"
            whole = t(c["frames"] if video else max(c["frames"], int(media.duration(Path(c["file"])) * fps)))
            what = 'hasVideo="1" format="r1"' if video else 'hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000"'
            assets.append(f'<asset id="{ids[c["file"]]}" name={quoteattr(Path(c["file"]).stem)} start="0s" duration="{whole}" {what}>'
                          f'<media-rep kind="original-media" src={quoteattr(uri)}/></asset>')
    main, *above = [x for x in plan["tracks"] if x["type"] == "video"]
    lanes = [(n, x) for n, x in enumerate(above, 1)] + [(-n, x) for n, x in enumerate((x for x in plan["tracks"] if x["type"] == "audio"), 1)]
    spine = []
    for i, s in enumerate(main["clips"]):
        last, inner = i == len(main["clips"]) - 1, []
        for lane, track in lanes:
            for c in track["clips"]:
                if s["start"] <= c["start"] < s["start"] + s["frames"] or last and c["start"] >= s["start"] + s["frames"]:
                    loud = f'<adjust-volume amount="{c["db"]}dB"/>' if c.get("db") else ""
                    inner.append(f'<asset-clip ref="{ids[c["file"]]}" lane="{lane}" offset="{t(c["start"] - s["start"])}" name={quoteattr(c["name"])} '
                                 f'start="0s" duration="{t(c["frames"])}">{loud}</asset-clip>')
        spine.append(f'<asset-clip ref="{ids[s["file"]]}" offset="{t(s["start"])}" name={quoteattr(s["name"])} start="0s" duration="{t(s["frames"])}">{"".join(inner)}</asset-clip>')
    out.write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.10"><resources>'
        f'<format id="r1" name="FFVideoFormat{plan["height"]}p{fps}" frameDuration="1/{fps}s" width="{plan["width"]}" height="{plan["height"]}"/>'
        + "".join(assets) + f'</resources><library><event name={quoteattr(plan["name"])}><project name={quoteattr(plan["name"])}>'
        f'<sequence format="r1" duration="{t(plan["frames"])}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k"><spine>'
        + "\n".join(spine) + "</spine></sequence></project></event></library></fcpxml>\n", encoding="utf-8")


def write(folder: Path, plan: dict, shared: Path) -> Path:
    where = folder / deliver.DAVINCI
    where.mkdir(parents=True, exist_ok=True)
    plan["bins"].append({"path": ["Sound Effects"], "files": [str(f) for f in sorted(shared.glob("*")) if f.suffix.lower() in (".wav", ".mp3", ".m4a", ".aac")]})
    file = where / "plan.json"
    file.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    fcpxml(plan, where / f"{folder.name}.fcpxml")
    point_to(file)
    return file


def point_to(plan: Path) -> None:
    LATEST.parent.mkdir(exist_ok=True)
    LATEST.write_text(json.dumps({"plan": str(plan)}, ensure_ascii=False), encoding="utf-8")


def open_project(folder: Path) -> str:
    """Bring the video into DaVinci as far as this computer allows, and say what the user has to do."""
    file = folder / deliver.DAVINCI / "plan.json"
    if not file.exists():
        raise RuntimeError(f"{folder.name} has no DaVinci plan yet: finish the video first.")
    point_to(file)
    if not installed():
        return f"DAVINCI: not installed on this computer. The video and all pieces are in {folder}; the .fcpxml in \"{deliver.DAVINCI}\" opens in DaVinci on any computer."
    new = not all((s / BUTTON).exists() for s in _spots()["scripts"])
    add_button()
    if running():
        if built := from_outside():
            return f"DAVINCI: {built}"
        again = " DaVinci was already open when the button was added: close and open it once." if new else ""
    else:
        start()
        again = " DaVinci is starting."
    return ("DAVINCI: ready." + again + " Tell the user: open any project (or Untitled Project), then click Workspace > Scripts > ZAM Video. "
            f"The project \"{json.loads(file.read_text(encoding='utf-8'))['name']}\" is built by itself.")
