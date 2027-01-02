# Zam 3D Video Maker: Claude Skill

A Claude skill that makes complete documentary-style YouTube videos on your own computer: script, real clips and photos, 3D scenes,
voice, captions and sound, as a finished MP4 **and** a DaVinci Resolve project in which every piece can still be edited.

You talk to Claude: **start new project**. Then there are five ways to begin: your topic, 9 trending ideas of this week, a link to a video as a reference, a video file,
or your own script. First comes the script alone: a new, fact-checked story that you can edit in the chat until it is final. In the same card you choose Short (9:16), Long (16:9) or both and
approve. That is all you do: the next thing you see is the finished video.

A reference video is only for learning: what it says is shown beside the new script to read, and a script that repeats it word for word is refused.

## What you need

- [Claude Code](https://claude.com/claude-code) (terminal or desktop app)
- An [ElevenLabs](https://elevenlabs.io) key for the voice, and a free [Pixabay](https://pixabay.com/api/docs/) or [Pexels](https://www.pexels.com/api/) key for pictures
- [Git](https://git-scm.com/downloads) for the download. Without it: green button **Code > Download ZIP** on this page, and unpack it into the folder named below
- About 3 GB of free space and about 10 minutes for the first setup
- Recommended: [DaVinci Resolve](https://www.blackmagicdesign.com/products/davinciresolve) (the free version is enough). Without it you still get the finished video and a DaVinci file

Python, Node.js and FFmpeg are installed by the setup when they are missing (Windows: winget, macOS: Homebrew, Linux: apt or dnf).

## Setup

1. Put the skill where Claude finds it.

   Windows (PowerShell):
   ```powershell
   git clone https://github.com/zaighamsultan/Zam-3d-Video-Maker-Cloud-Skill "$env:USERPROFILE\.claude\skills\zam-video"
   ```
   macOS or Linux:
   ```bash
   git clone https://github.com/zaighamsultan/Zam-3d-Video-Maker-Cloud-Skill ~/.claude/skills/zam-video
   ```

2. Make an empty folder for your videos, open Claude Code in it, start a **new chat** (Claude finds new skills only in a new chat) and say: **set up zam video**

   Or do it yourself. Windows:
   ```powershell
   powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\zam-video\setup.ps1" -Folder "C:\my-videos"
   ```
   macOS or Linux:
   ```bash
   bash ~/.claude/skills/zam-video/setup.sh ~/my-videos
   ```

3. Setup puts a file `.env` into your folder with the names of the keys. Write your keys after the `=` and save.
   ElevenLabs and Pixabay are enough to start. If you give the ElevenLabs key limits, allow "Text to Speech" and "Speech to Text".
   Keys belong only in this file: never in a chat and never on GitHub.

4. If DaVinci was open during setup, close and open it once.

## Use

Open Claude Code in your folder and say what you want:

- "Make a 60 second video about why cats purr"
- "Here is my script, make the video" (your words are kept exactly)
- "Find me trending topics for a video"

You see the script before anything is made, with text fields: change a word right there and send only your changes. Without a chat that can show it,
open `1 Script/edit-script.html` in your browser.

Every video gets its own number:

```
my-videos/
  .env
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
- Update: `git pull` in the skill folder, then run setup again.
