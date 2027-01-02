# Zam 3D Video Maker: Claude Skill

A Claude skill that makes complete documentary-style YouTube videos on your own computer: script, real clips and photos, 3D scenes,
voice, captions and sound, as a finished MP4 **and** a DaVinci Resolve project in which every piece can still be edited.

You talk to Claude: **start new project**. Then there are five ways to begin: your topic, 9 trending ideas of this week, a link to a video as a reference, a video file,
or your own script. First comes the script alone: a new, fact-checked story that you can edit in the chat until it is final. In the same card you choose Short (9:16), Long (16:9) or both and
approve. That is all you do: the next thing you see is the finished video.

A reference video is only for learning: what it says is shown beside the new script to read, and a script that repeats it word for word is refused.

| Repository | What it is | Use it when |
|---|---|---|
| [Zam-3d-Video-Maker-Cloud-Skill](https://github.com/zaighamsultan/Zam-3d-Video-Maker-Cloud-Skill) | skill for Claude Code | you work with Claude |
| [Zam-3d-Video-Maker-Antigravity-Skill](https://github.com/zaighamsultan/Zam-3d-Video-Maker-Antigravity-Skill) | the same tool for Google Antigravity | you work with Antigravity |
| [Zam-3d-Video-Maker-Website](https://github.com/zaighamsultan/Zam-3d-Video-Maker-Website) (private) | the older website version | you want a page in the browser instead of a chat |

Contents: [What you need](#what-you-need) · [Install](#install) · [Keys](#keys) · [First test](#first-test) · [Use](#use) · [Rules](#the-rules-it-follows) · [Another laptop](#another-laptop) · [Update and remove](#update-and-remove) · [Problems](#if-something-does-not-work)

## What you need

- [Claude Code](https://claude.com/claude-code), in the desktop app or the terminal
- An ElevenLabs key and a free Pixabay key, see [Keys](#keys)
- 10 minutes of time, about 3 GB of free space, internet
- Recommended: [DaVinci Resolve](https://www.blackmagicdesign.com/products/davinciresolve) (the free version is enough) for editing. Without it you still get the finished video

You need not install any program by hand. The setup first shows a list of what is on your computer, and installs only what is missing:

| Program | For | If it is there already |
|---|---|---|
| Python 3.11 to 3.13 | runs the tool | it is used as it is |
| Node.js 20 or newer | draws the 3D scenes | it is used as it is; an older one is renewed |
| FFmpeg | cuts and joins the video | it is used as it is |
| Microsoft C++ runtime (Windows only) | listens to video files | it is used as it is |

Windows installs them with winget, macOS with Homebrew, Linux with apt or dnf. Windows may ask you for permission once or twice: say yes.

## Two folders

| Folder | What is in it |
|---|---|
| `C:\Users\<you>\.claude\skills\Zam-3d-Video-Maker-Cloud-Skill` | the program. Claude finds it here, and its command is `/Zam-3d-Video-Maker-Cloud-Skill`. You never work in it |
| `Desktop\Zam-3d-Video-Maker-Cloud-Skill-Folder` | **your** folder: `.env`, `Sound Effects`, and your videos. Open this one in Claude Code |

## Install

Windows, in PowerShell.

**Git** must be there for the download. Check with `git --version`; if Windows does not know it:

```powershell
winget install --id Git.Git -e
```

Then close PowerShell and open it again. (Without Git: green button **Code > Download ZIP** on this page, and unpack it so that `SKILL.md` lies directly in the folder named below.)

1. Download the skill:

   ```powershell
   git clone https://github.com/zaighamsultan/Zam-3d-Video-Maker-Cloud-Skill "$env:USERPROFILE\.claude\skills\Zam-3d-Video-Maker-Cloud-Skill"
   ```
2. Run the setup (about 10 minutes). It makes your folder on the Desktop:

   ```powershell
   powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\Zam-3d-Video-Maker-Cloud-Skill\setup.ps1"
   ```

On macOS or Linux:

```bash
git clone https://github.com/zaighamsultan/Zam-3d-Video-Maker-Cloud-Skill ~/.claude/skills/Zam-3d-Video-Maker-Cloud-Skill
bash ~/.claude/skills/Zam-3d-Video-Maker-Cloud-Skill/setup.sh
```

Instead of step 2 you can also start a new chat in Claude Code and say: **set up zam video**. Claude looks at what is missing, tells you, and runs the setup after your OK.

## Keys

The setup makes the file `.env` in `Desktop\Zam-3d-Video-Maker-Cloud-Skill-Folder`. Open it with Notepad. A `.env` that is already there is kept as it is. The file `.env.sample` beside it has only the names, as a pattern: copy it to `.env` if you ever need a fresh one, and never write keys into it.

| Name in `.env` | For | Needed? | Where |
|---|---|---|---|
| `ELEVENLABS_API_KEY` | the voice | yes | [elevenlabs.io](https://elevenlabs.io) > Developers > API keys. If you limit the key, allow "Text to Speech" and "Speech to Text" |
| `PIXABAY_API_KEY` | clips and photos | yes (or Pexels) | [pixabay.com/api/docs](https://pixabay.com/api/docs/), free |
| `PEXELS_API_KEY` | more clips | no | [pexels.com/api](https://www.pexels.com/api/), free |
| `UNSPLASH_ACCESS_KEY` | more photos | no | [unsplash.com/developers](https://unsplash.com/developers), free |
| `ELEVENLABS_VOICE_ID` | your own voice | no | empty = a standard voice |

Write each key directly after the `=`, without spaces or quotes, and save. Keys belong only in this file: never in a chat and never on GitHub.

## First test

1. Check the installation in PowerShell:

   ```powershell
   & "$env:USERPROFILE\.claude\skills\Zam-3d-Video-Maker-Cloud-Skill\zam.cmd" check --folder "$([Environment]::GetFolderPath('Desktop'))\Zam-3d-Video-Maker-Cloud-Skill-Folder"
   ```
   Good: every program says `OK`, and ElevenLabs and Pixabay say `FILLED`.
2. Open the folder `Desktop\Zam-3d-Video-Maker-Cloud-Skill-Folder` in Claude Code and start a **new chat**.
3. Write: **Make a 20 second Short about why cats purr**. A short first video costs little voice credit.
4. The script appears in the chat. Change what you like, then approve it.
5. Wait. Good: `video-1\final-video.mp4` plays, with voice and captions.

For a real video write **start new project**.

## Use

Open the folder `Desktop\Zam-3d-Video-Maker-Cloud-Skill-Folder` in Claude Code, start a new chat and say what you want:

- "Make a 60 second video about why cats purr"
- "Here is my script, make the video" (your words are kept exactly)
- "Find me trending topics for a video"

You see the script before anything is made, with text fields: change a word right there and send only your changes. Without a chat that can show it,
open `1 Script/edit-script.html` in your browser.

Every video gets its own number:

```
Zam-3d-Video-Maker-Cloud-Skill-Folder/
  .env                      your keys
  .env.sample               only the names of the keys, as a pattern
  Sound Effects/            one library for all videos
  video-1/
    final-video.mp4
    publish.txt             title, description with credits, tags
    licenses.json           source, author and license of every picture and sound
    1 Script/               voice-over, script.txt (scene by scene: voice, and for every shot its seconds, what is seen, the camera, the B-roll), and the shooting script: story flow chart, every shot with time, camera, VFX, SFX, and ready prompts for any AI video tool
    2 Scenes/
    3 Voice/
    4 Real Clips/Scene 01/ ...   clips of the video, and extra B-roll for your own edit
    5 Real Images/Scene 01/ ...
    6 Captions/             transparent films and captions.srt
    7 DaVinci/
```

### In DaVinci Resolve

Open any project, then click **Workspace > Scripts > ZAM Video**. The project of your newest video is built by itself: a bin for every kind of
material with a bin per scene, one track each for scenes, captions, voice, and sound effects, and a marker at every scene. Move, cut or replace what you like and
export on the Deliver page. An existing project is never changed. If the button is not there: File > Import > Timeline, and choose the `.fcpxml` in `7 DaVinci`.

## Without Claude: the command line

`zam.cmd` (Windows) or `zam` (macOS, Linux) in the skill folder, run inside your video folder:

```
zam check                      what is ready, which keys are filled in
zam new script.txt --final --format short|long|both     a video from a finished script: 9:16, 16:9, or both with one voice (the second one in video-1-short)
zam go video-1                 go on where it stopped
zam edit video-1               the script with text fields, to change words yourself
zam open video-1               bring it into DaVinci Resolve
```

Where judgement is needed (which picture fits, is this shot right) it writes a `question.md` and waits for a JSON answer. Claude does that by itself.

## Good to know

- **Pictures** come only from Pixabay, Pexels, Unsplash, NASA and Wikimedia Commons, with their credits in `publish.txt`. Never from YouTube.
- **Facts** are checked on the web, but read the script before you say yes: after that the video is made without another question. You are the publisher.
- **YouTube** wants original work: put a sentence of your own opinion into every video, and answer the "altered or synthetic content" question honestly.
- **Licenses of others**: the 3D scenes are drawn with [Remotion](https://www.remotion.dev/license), free for individuals and small teams; larger companies need its license. The bundled font is under the SIL Open Font License. The map of the Earth is Natural Earth III by Tom Patterson (shadedrelief.com), public domain.
- Tested on Windows 11. The macOS and Linux setup is written but not tried yet.

## The rules it follows

They are built in, so that you need not repeat them. All of them: [`SKILL.md`](SKILL.md) (how the work is done) and [`engine/rulebook.json`](engine/rulebook.json) (how every video looks).

- Your approved script is spoken word for word. Nothing is made before you approve it, and nothing is ever published for you.
- Only free, licensed pictures, clips and sounds, each with its credit. Nothing from YouTube or other people's videos.
- No invented facts, quotes or sources. No AI-made human faces.
- Every picture shows what the sentence says, with one hero through the whole video.
- Silence behind the voice; only the important thing of a scene has its own sound.
- Keys stay in `.env` on your computer.

## Another laptop

1. Install as above. Nothing of the program has to be copied.
2. Bring over your own things from the old folder `Zam-3d-Video-Maker-Cloud-Skill-Folder`: `.env` (by USB stick, never by chat or GitHub), and the `video-...` folders if you want them.

## Update and remove

Update, then run the setup again:

```powershell
git -C "$env:USERPROFILE\.claude\skills\Zam-3d-Video-Maker-Cloud-Skill" pull
```

An older installation lies in `.claude\skills\zam-video`: rename that folder to `Zam-3d-Video-Maker-Cloud-Skill` first.

Remove: delete the program folder `.claude\skills\Zam-3d-Video-Maker-Cloud-Skill`. Your folder on the Desktop stays.

## If something does not work

| You see | Do this |
|---|---|
| a line with `MISSING` | run the setup again; it goes on where it stopped |
| a line with `EMPTY` | this key is not written in `.env` yet, or the file was not saved |
| the setup stops during a download | run the same command again |
| `winget is missing` | install "App Installer" from the Microsoft Store |
| Claude does not know the skill | start a **new** chat; it looks for skills only when a chat begins |
| no **ZAM Video** in DaVinci | close and open DaVinci once; then run the setup again if it is still missing |
