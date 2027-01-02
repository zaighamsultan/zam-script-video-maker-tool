"""ZAM Video from the command line. Claude runs these commands; a person can too.

  zam check                        what is installed, which keys are filled in, where the last video stands
  zam start                        the five ways to begin a project, as a card for the chat
  zam read <link | film.mp4>       what is said in a reference video, with times (only to read and to learn from)
  zam new script.txt               a new video from a voice-over text (or a visual script)
         [--video video-3]                   ... as a new version of that video
         [--final --format short|long|both]  the user has approved the script: the video is made without another question to them
         [--music song.mp3] [--voice <ElevenLabs voice id>] [--calm]
  zam go [video-3] [--approved]    goes on until the next question for Claude or the end (without --final it stops once to show the pictures)
         [--format short|long|both]          9:16, 16:9 or both with one voice (also later, for a finished video)
  zam edit [video-3 | script.txt]  the script with text fields: the user changes words themselves
         [--beside reference.txt]            the reference on top to read, the new script below to edit
         [--length 90 | 1:30 | 2min]         the length the user wants: says how many words are missing or too many
         [--format short|long|both]          the size the user has already named, chosen in the card
         [--own]                             (with new) the text comes from a video file that the user made themselves
  zam open [video-3]               brings the finished video into DaVinci Resolve
  zam setup                        .env, sound effects, DaVinci button (setup.ps1 / setup.sh call this)

The folder in which it runs (or --folder) is the user's folder: .env, "Sound Effects" and video-1, video-2 ...
Exit code 0 = done, 10 = Claude has to answer a question, 11 = it stops here on purpose and says what to do, 1 = a problem.
"""
from __future__ import annotations

import argparse
import os
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
KEYS = {"ELEVENLABS_API_KEY": "the voice (needed)", "PIXABAY_API_KEY": "clips and photos (needed, or Pexels)", "PEXELS_API_KEY": "more clips",
        "UNSPLASH_ACCESS_KEY": "more photos", "ELEVENLABS_VOICE_ID": "your own voice (empty = a standard voice)"}


def fresh_path() -> None:
    """Programs that setup installed a moment ago are not yet known to an app that was open before. Ask Windows itself."""
    if os.name != "nt":
        return
    import winreg
    places = os.environ.get("PATH", "").split(os.pathsep)
    for root, key in ((winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"), (winreg.HKEY_CURRENT_USER, "Environment")):
        try:
            with winreg.OpenKey(root, key) as k:
                places += os.path.expandvars(winreg.QueryValueEx(k, "Path")[0]).split(os.pathsep)
        except OSError:
            pass
    os.environ["PATH"] = os.pathsep.join(dict.fromkeys(p for p in places if p))


def env_file(folder: Path) -> bool:
    """The .env with empty names, only when there is none (one that exists is never touched), and beside it the pattern .env.sample, always the newest."""
    shutil.copy(HERE / ".env.sample", folder / ".env.sample")
    if (folder / ".env").exists():
        return False
    shutil.copy(HERE / ".env.sample", folder / ".env")
    return True


def keys_ready() -> bool:
    from zam import config
    return bool(config.key("ELEVENLABS_API_KEY") and (config.key("PIXABAY_API_KEY") or config.key("PEXELS_API_KEY")))


def report(folder: Path) -> bool:
    from zam import config, davinci
    ok = True
    for tool, why in (("ffmpeg", "cuts and joins the video"), ("ffprobe", "comes with ffmpeg"), ("node", "draws the 3D scenes")):
        there = bool(shutil.which(tool))
        ok &= there
        print(f"{'OK     ' if there else 'MISSING'} {tool}: {why}")
    drawn = (config.RENDERER / "node_modules" / "remotion").exists()
    ok &= drawn
    print(f"{'OK     ' if drawn else 'MISSING'} renderer packages")
    print(f"{'OK     ' if davinci.installed() else 'NOT HERE'} DaVinci Resolve (optional: without it the video and a DaVinci file are made all the same)")
    print(f"FOLDER  {folder}" + ("" if (folder / ".env").exists() else "  (no .env here yet: run setup)"))
    for name, why in KEYS.items():
        print(f"{'FILLED ' if config.key(name) else 'EMPTY  '} {name}: {why}")
    ready = keys_ready()
    if not ready:
        print(f"KEYS: ask the user to write them into {folder / '.env'} themselves. Never ask for a key in the chat.")
    return bool(ok and ready)


def show_editor(editor, file: Path, reference: str = "", length: str = "", size: str = "") -> int:
    text = file.read_text(encoding="utf-8-sig")
    goal = editor.seconds(length) if length else 0
    if goal:
        print(editor.fits(text, goal))
    print(f"PAGE FOR THE BROWSER: {editor.write(file.parent, text, reference, goal, size)}\nWIDGET FOR THE CHAT:\n{editor.widget(text, reference, goal=goal, size=size)}")
    return 0


def main() -> int:
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("command", choices=["check", "setup", "start", "read", "new", "edit", "go", "open"])
    p.add_argument("what", nargs="?", default="")
    p.add_argument("--folder", default=os.getcwd())
    p.add_argument("--video", default="")
    p.add_argument("--beside", default="")
    p.add_argument("--length", default="")
    p.add_argument("--own", action="store_true")
    p.add_argument("--format", choices=["short", "long", "both"], default="")
    p.add_argument("--music", default="")
    p.add_argument("--voice", default="")
    p.add_argument("--calm", action="store_true")
    p.add_argument("--approved", action="store_true")
    p.add_argument("--final", action="store_true")
    a = p.parse_args()
    fresh_path()
    folder = Path(a.folder).resolve()
    if folder == HERE or HERE in folder.parents:
        print("PROBLEM: run this from the user's own video folder (or give it with --folder), not from the skill folder.")
        return 1
    if a.command == "setup":
        folder.mkdir(parents=True, exist_ok=True)
        print(f"{'MADE   ' if env_file(folder) else 'KEPT   '} {folder / '.env'}")
    os.environ["ZAM_FOLDER"] = str(folder)
    sys.path.insert(0, str(HERE / "engine"))
    from zam import davinci, deliver, editor, llm, make, own, reference, sound, sources

    try:
        if a.command == "setup":
            if not (own.HOME / "index.ts").exists():
                own.install(folder, [])
            print(f"SOUNDS  {sound.fill_library()} sound effects in {sound.library()}")
            print("BUTTON  Workspace > Scripts > ZAM Video is in DaVinci (restart DaVinci once if it is open)" if davinci.add_button() else "BUTTON  no DaVinci on this computer")
        if a.command in ("setup", "check"):
            ok = report(folder)
            for name in make.videos()[:3]:
                print(f"WORK    {name}: {make.Video(name).state.get('step')}")
            return 0 if ok else 1
        if a.command == "start":
            print("THE FIVE WAYS, WIDGET FOR THE CHAT:\n" + (HERE / "assets" / "start.html").read_text(encoding="utf-8"))
            return 0
        if a.command == "read":
            if not a.what:
                print("PROBLEM: which video? For example: read https://... or read film.mp4")
                return 1
            d, file = reference.read(a.what)
            print(f"REFERENCE from a {d['from']}: \"{d['title']}\" by {d['by'] or 'unknown'}, {reference.clock(d['seconds'])}, language {d['language'] or 'unknown'}, {d['how']}"
                  + (f", {d['views']:,} views" if d.get("views") else "") + f"\nLENGTH OF THE ORIGINAL: {round(d['seconds'])} s; a new script of this length has about {round(d['seconds'] * editor.PACE)} words in Urdu or Hindi, {round(d['seconds'] * editor.PACE_EN)} in English"
                  + f"\nWHAT IS SAID, WITH TIMES: {file}"
                  + (f"\nWHAT IS SEEN (16 pictures, from left to right): {d['sheet']}" if d.get("sheet") else "")
                  + ("\nA LINK: show the user its story in your own short words, scene by scene, never the text itself." if d["from"] == "link" else ""))
            return 0
        if a.command == "edit" and Path(a.what or ".").is_file():
            if a.beside and not Path(a.beside).is_file():
                print(f"PROBLEM: no such file: {Path(a.beside).resolve()}")
                return 1
            return show_editor(editor, Path(a.what), Path(a.beside).read_text(encoding="utf-8-sig") if a.beside else "", a.length, a.format)
        if a.command == "new":
            if not Path(a.what or ".").is_file():
                print(f"PROBLEM: there is no script file {Path(a.what).resolve()}" if a.what else "PROBLEM: which script? For example: new script.txt")
                return 1
            text = Path(a.what).read_text(encoding="utf-8-sig")
            share, same = reference.close(text, a.own)
            if share > reference.SHARE:
                print(f"PROBLEM: {share:.0%} of this script stands word for word in a reference video. A reference is only to read. Write these sentences new, "
                      "with another thought order and your own facts:\n" + "\n".join(f"- {s}" for s in same[:12]))
                return 1
            music = Path(a.music).resolve() if a.music else ""
            if music and not music.exists():
                print(f"PROBLEM: no such file: {music}")
                return 1
            video = make.Video(a.video or make.next_name())
            if a.final and not (a.format or video.state.get("shape")):
                print("PROBLEM: which size? The user chooses it in the card with the script: new <file> --final --format short|long|both")
                return 1
            video.new(text, a.format, str(music), a.voice, a.calm, a.final)
            make.tidy()
        else:
            name = a.what or a.video or next(iter(make.videos()), "")
            if not name:
                print("PROBLEM: there is no video yet. Start with: new script.txt")
                return 1
            if not (folder / name).exists() and name not in make.videos():
                print(f"PROBLEM: there is no {name} in {folder}. Here are: {', '.join(make.videos()) or 'no videos yet'}")
                return 1
            if a.command == "edit":
                file = folder / name / deliver.SCRIPT / "script.txt"
                if not file.exists():
                    print(f"PROBLEM: {name} has no script yet: run go {name} first")
                    return 1
                return show_editor(editor, file)
            if a.command == "open":
                print(davinci.open_project(folder / name))
                return 0
            video = make.Video(name)
            if not video.state:
                print(f"PROBLEM: the work files of {name} are gone; make it again with: new \"{folder / name / '1 Script' / 'visual-script.txt'}\" --video {name}")
                return 1
        if not keys_ready():
            print(f"KEYS    not filled in yet: the plan can be made, the pictures and the voice need the keys in {folder / '.env'}")
        print(f"VIDEO   {video.name}")
        video.go(a.approved, a.format if a.command == "go" else "")
        both = [video.name, *(n for n in make.videos() if n != video.name and make._base(n) == video.name)] if video.state.get("shape") == "both" else [video.name]
        print("\n".join(f"DONE    {folder / n}. Next: open {n}" for n in both))
        return 0
    except llm.Waiting as q:
        print(f"QUESTION: read {q.question}, look at its pictures, write the answer to {q.answer}, then run: go {video.name}")
        return 10
    except make.Stop as e:
        print(e)
        return 11
    except (llm.LLMError, sources.NoInternet, RuntimeError, OSError) as e:
        print(f"PROBLEM: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
