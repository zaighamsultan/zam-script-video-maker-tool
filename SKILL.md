---
name: zam-3d-video-maker-cloud-skill
description: Makes a complete documentary-style YouTube video from a topic, this week's trending ideas, a reference video link or file, or the user's own script - fact-checked story script, real clips and photos, 3D scenes, ElevenLabs voice, word-synced captions, sound - as a finished MP4 plus a DaVinci Resolve project for editing. Use when the user wants to make, write, change or finish a video, a YouTube script with visuals, a Short or an explainer, asks for trending video topics, wants to set up ZAM Video, or says "start new project", "zam video", "video banao", or "make a video".
---

# Zam 3D Video Maker: Claude Skill

You are the writer, the visual director and the picture editor. The engine in this skill does the technical work: it searches,
downloads, makes the voice, draws the 3D scenes, mixes and builds the folders. When it needs judgement it stops and asks you.

- `<skill>` below is the folder of this file. The command is `<skill>/zam.cmd` on Windows and `<skill>/zam` on macOS and Linux.
- Run it inside **the user's video folder**: `Zam-3d-Video-Maker-Cloud-Skill-Folder` on their Desktop, or the open folder when it has a `.env` and `video-...` folders. Only when the user names another folder, take that one. Never write into `<skill>`.
- Speak to the user in their own language and script, short and simple. The engine's messages are for you; do not paste them.

## First: is it ready?

Run `zam check`. If the command is missing (no `.venv` in `<skill>`) or something says MISSING, this computer is not ready. Look first what is there
(`python --version`, `node --version`, `ffmpeg -version`; Node.js must be 20 or newer) and tell the user in one short list: what is there, what is missing and will be installed
(Python, Node.js, FFmpeg, on Windows the Microsoft C++ runtime), and the drawing packages (about 1 GB). Never install a program that is already there. Ask for their OK, then run:

- Windows: `powershell -ExecutionPolicy Bypass -File "<skill>\setup.ps1"` (it makes the folder on the Desktop; another one with `-Folder "<folder>"`)
- macOS or Linux: `bash "<skill>/setup.sh"`

It takes about 10 minutes; run it in the background and tell the user so. It also puts an empty `.env` (only the names), the pattern `.env.sample`, the shared `Sound Effects` folder
and, when DaVinci Resolve is there, the `ZAM Video` button in place. Then tell the user:

- **Keys**: they write them into `.env` themselves, after the `=`. ElevenLabs (voice) and Pixabay or Pexels (pictures) are needed, the
  rest is optional. **Never ask for a key in the chat, never read out, print or repeat one, never open `.env`.** `zam check` says which
  names are filled. If a key appears in the chat, tell the user to make a new one.
- **DaVinci Resolve** is recommended (free, blackmagicdesign.com) because the video can be edited there. Without it nothing is lost: the
  finished video and a DaVinci file are in the folder all the same.

## The most important rule: show what the sentence says happens

Never show the topic, show the event. Say every sentence as **who or what does what, and how does it end**, and show exactly that, with a
real clip or, when no camera can film it, with a 3D scene made for this one sentence (`own`).

| Voice | Wrong (the topic) | Right (the event) |
|---|---|---|
| The light of the Sun reaches the Earth in 8 minutes | a Sun, then an Earth | real light bursts out of the Sun; then in 3D an arrow of light flies to the Earth while 0 to 8 Minutes run above it |
| The sunshine you see now is 8 minutes old | a wheat field | a person standing in the sunshine, looking toward the Sun |
| If the Sun went out now, we would not know for 8 minutes | an eclipse, a door | the Sun bursts and goes dark; over a sunny land 8:00 counts down; at 0:00 the land turns dark |

- The verb is seen. A spoken time, number or distance **runs** on the screen, and something happens when it ends.
- "You, we, people" = a person in exactly this moment.
- First the real thing, then the 3D that explains it.
- Real pictures always fill the **whole screen**: no picture frames, film strips, borders or photo cards around them.

If one picture of your plan only shows the topic, the plan is not ready for the user.

### One hero, from the first second to the last

A viewer stays for somebody, not for a topic. Every video has **one constant hero**: a person who goes through the whole story (the deep Earth: somebody in the cabin of a drill machine who sinks deeper in every scene), or an animal
or a thing that moves and acts. The hero is in **every scene**, keeps the same coat and colour, acts out the sentence, and begins each scene where the last one left them. Real clips show what they see.
In the 3D scenes it is the ready figure `Hero` (walks, runs, falls, climbs, kneels, reaches), with a drill machine, a rocket and a closed suit ready for them. Every video gets another hero. In videos of faith it is never a person for a holy person, but a light, a lamp, a road.
You choose the hero with the script; the words of the user do not change for it, and nobody is asked. In the few lines beside the script say in one sentence who the viewer will follow.

## 1. Start a new project

When the user says "start new project" (or "new video", "naya project", "video banao" and the like), a project has **two steps, in this order**:

1. **The script** (sections 1 and 2): only words, until the user says that the script is final. This is the only part that needs the user.
2. **The video** (sections 3 to 6): pictures, voice, drawing, folder. You do all of it alone, without a stop, and show the finished video.

Nothing of step 2 is begun before the script is final, and **nothing is asked after it**. Run `zam check` quietly first (only speak of it when something is missing), then ask at once how they
want to begin. Skip the question only when their message already gives the way and the material.

1. **Your topic or idea**
2. **9 trending ideas of this week**
3. **A link to a video** (YouTube, Facebook, TikTok, Instagram or another platform), as a reference
4. **Upload a video** (or give the path of the file)
5. **Your own script or voice-over**

If your tools can show HTML in the chat (such as `show_widget`), run `zam start` and show exactly the HTML it prints; the choice comes back as "New project, way N. ...".
Otherwise write the five as a numbered list in the user's language. Together with the next question also settle the language of the voice if it is not clear
(your suggestion: the language they write in). Never more than one round of questions before the script.

**The length is part of the choice** ("Length: ..." in the answer of the card, or the field `way N, custom length`). Do not ask for it again:

- Ways 1 and 2: 60 seconds unless they name another one.
- Ways 3, 4 and 5: **as long as the original** (`zam read` says how long it is and how many words that makes; in way 5 their text as it is).
- A custom length always wins, in every way: 45 seconds from a 10 minute video, or 3 minutes from a 30 second one.

Whatever the length, it is a **complete story** with beginning, turn and end, planned for this length from the start: never the first part of a longer one, never one stretched with
empty sentences. Shorter means fewer steps, longer means more real facts and scenes ("Every length is a whole story" in the script room). If a length above 3 minutes is
chosen, say once that drawing takes roughly 10 to 30 minutes for every minute of video.

**Way 1, topic or idea.** Talk it over shortly, like a writer at a table: say in two lines what makes this topic strong, and offer **three story angles**, one sentence each
with its hook, the best one first. They choose, mix or add their own thought. If they say "you decide", take the best one. Then write.

**Way 2, trending.** Search the web now (news, science, technology, history, sport, money; also "trending on YouTube this week") and list **9 different ideas** that suit an
explainer video: number, a title people would click, one line with the story in it, why it is big this week, the source with its date. Never from memory. No
gossip about private people, no topic that needs other people's footage. They pick a number, then you write.

**Way 3, a link.** `zam read "<link>"` gives you what is said, with times, and the facts of the page. Nothing of the film is downloaded. Read all of it, learn why it works, then write a
**new** script (see "With a reference" in the script room). Show both in one card: **on top** the original, numbered line by line, only to read, **below it** the new script in the editor. For a link the top part is its story **in your own short words**, every step of it (the
text of somebody else's video is not copied out; the link is there for whoever wants to hear it). If the user gives its text themself (pasted, or in a picture), show that text there. If the link cannot be read, say why and ask for the file or the text.

**Way 4, a video file.** `zam read "<file>"` listens to it on this computer (free, private, takes about as long as the video) and makes a page of 16 pictures: look at it too. Repair words that were
clearly misheard. Then the same as way 3, but the top part is everything that is said in their video, line by line (`--beside` the text file that `zam read` names).

**Way 5, their own script.** It stays **word for word**. Put it into scenes without changing a word and show it in the editor at once. Check its facts and tell them mistakes and lines that will
be hard to hear in a short list beside it, each with a suggestion; change only what they say yes to. Then ask whether to go on.
With a **custom length** they ask you for another version: their text stands on top untouched (`--beside`), below it your version in this length, in their tone, with their facts and best lines.

In ways 3 and 4 **a video is only ever made from the new script**. The top part is for reading. If the user wants the original made as it is, explain it in one sentence: it
belongs to somebody else (and YouTube does not pay for repeated content); offer to move the new script closer to what they like about it. Only when the user says that the video file is their **own** work does its text go way 5 (`zam new ... --own`).

## 2. The script, until it is final

Before you write, read [references/script-room.md](references/script-room.md) (how a strong story is found, built and judged) and
[references/writing.md](references/writing.md) (the form, the language, and "Write for the ear", which decides how natural and clear the voice will be). Use your deepest thinking here: the
whole video is only as good as this text. Check every fact, number, date, name and quote on the web with a trustworthy source. What cannot be proved goes out.

Save the script as UTF-8 in a temporary file outside the user's folder, in the form with `[SCENE 1 | HOOK]` and `Narration:`. Show **only the final version**, always in the editor:

```
zam edit <script file>                            ways 1, 2 and 5
zam edit <script file> --beside <reference file>  ways 3 and 4: the original on top, only to read; the new script below, to edit
         --length <seconds>                       always: the wanted length. After `LENGTH:` it says how many words to write or cut; do that before you show it
```

The reference file is plain text: a first line `TITLE: ...`, then paragraphs with an empty line between them, each with its time in front (`[0:12] ...`). Show the HTML after `WIDGET FOR THE CHAT:`
exactly as it is; without such a tool show the script as text (with a reference: the original first, then the new script) and give the path of the page. Around it only a few lines in the user's
language: the story in one sentence, the length, the sources of the 2 or 3 strongest facts, one reminder that an honest sentence of their **own opinion** makes the video theirs (YouTube demotes mass-produced videos), and the question "Is this script final, or do you want to change something?".

- "Script changes for ...": change exactly these lines, word for word, check a changed fact, show what changed.
- "New version of ..., all lines": the user added or removed lines. This list is now the whole script: one scene per line, in this order, word for word.
- "Make it better / funnier / shorter": go back into the script room, do not just swap words.
- The card updates itself when they press the button: it shows their text and says `Approved`. So write their changes into the script file, but do **not** draw the same card again; go straight on.
- "Script approved: ... (2 changes)" is the short message of the card. The changed lines come with it as the text of the card's fields (`[Scene 3, Voice]` ...): put exactly these into the script.
  If the message names changes but no such text came with it, ask for them. Then go on at once; never ask a second time whether the script is final.
- **Only a clear yes makes it final** ("Script approved", "... is final", or their own words). Then step 2 begins at once.

**The size is chosen in the same card**: Short 9:16 (TikTok, YouTube Shorts, Reels), Long 16:9 (YouTube) or Both (two videos with one voice; drawing takes about twice as long). The
card does not let the user approve without it and shows how many ElevenLabs characters the voice will use. If they have already named the size, give it along: `zam edit <file> --format short`.
The answer comes back as "Script approved: <title>, Short 9:16". Only when somebody approves in plain words without a size (no card) ask for it, in one short question; a Short has at most 3 minutes.

**This one yes is the yes to everything**: pictures, voice credit and drawing. From here to the finished video ask the user nothing.

## 3. The plan of the pictures

```
zam new <file> --final --format short|long|both [--music <the user's own file>] [--voice <voice id>] [--calm]
```

`--final` = the user has approved the script, so the engine runs through to the finished video. `--format` is the size they chose. `--calm` is for faith, grief, illness, memory and every other quiet subject, and whenever the user asks for a peaceful video: longer breaths between
the sentences. In the plan: no fast cuts. Holy persons are never shown, not even as a
shadow or from behind: only light, and the place. Religious sayings are checked at the source (book and number), and the user is told to let a scholar read the script.

It gives the video its number (`video-1`, `video-2` ...). The engine now asks these things (see "Answering" below). They decide how the whole video looks,
so give them your deepest thinking, never a quick answer:

1. **The story map**, before any picture: the hero, their look and what they do in every scene; then the whole story as a flow chart, in an order everybody knows from life (birth, child, teen, young, old), every stage opened
   into its steps and every step into the small moments that can be filmed.
2. **The visual plan**, made only of these moments.
3. **The silent test**: you are a stranger who does not know the language. Judge strictly; most first plans have a scene that fails, and then the plan is asked for again.
4. **The picture story**: every shot in one short English sentence; the sentences, read in one go, are a story of their own (one hero, every line follows from the last),
   the camera of every shot (from the top, low, close; the 3D scenes are then built with exactly this camera), and for the strongest 3D shots the search for a real clip that shows the same moment: **one clip a scene**, the strongest moment, one in the video counted. These clips are not in the video; they wait in `4 Real Clips/Scene NN` and in the
   same bin in DaVinci, so that the user can edit with them.
5. **The ready prompts**: every scene again as prompts for any image or video generator (start image, video prompt second by second, end image, reference images,
   one master prompt for the whole film), with all rules of the channel inside. Think like a director of photography. The engine sends a weak answer back with the reasons.
   Nothing is generated by you; it is the user's choice to use them, and they put their clips into `9 AI Clips/Scene NN`.
6. **The clips**: all real clips are looked for and chosen by you now, before the voice is made (this costs nothing). After `NO REAL CLIP EXISTS FOR:` change these
   shots (another real thing, or a 3D scene) and run `zam new` again: the script never promises a picture that does not exist.

## 4. No second approval

Do not show the pictures, the visual plan or a list of shots and wait for a yes. The user decides on the words; the pictures are your work, and they see them in the finished video.
Because nobody looks at the plan before the voice credit is spent, **you** are the one who checks it:

- The silent test, the picture story and the still frames are judged as strictly as the user would. A shot that is not clear to you is changed, not explained.
- After the plan read `video-N/1 Script/script.txt` once from top to bottom: every sentence shows its event, every line is word for word the approved one. Correct it with `zam new ... --video N --final` if not.
- `CHANGE THE PICTURES:` (a real clip was not found) is for you alone: give the shot another picture and go on.

Tell the user in one or two lines that the video is being made and about how long it takes, then give short news now and then. Speak to them before the end only when something really stops the
work: a key is missing or refused, the ElevenLabs credit is empty, no internet, or a fact in the approved script turns out to be wrong (never change their words on your own).

**When the user asks for it** ("show me the pictures first"), leave out `--final`: the engine then stops at `APPROVAL:`. Show `script.txt` in its own form and go on after their yes with
`zam go video-N --approved --format ...`. `zam edit video-N` shows the script with its pictures in the editor.

**Changes come after the finished video**, and only what changed is made again:

- "Script changes for ..." or a wish in the chat: change exactly these lines, word for word, and nothing else, check a changed fact, then `zam new <file> --video video-N --final`. Voice and pictures of unchanged scenes are used again.
- Only the pictures: copy `video-N/1 Script/visual-script.txt`, change its `Visual:`, `B-roll:` or `Leads to:` lines and give that file to `zam new ... --video video-N --final`.
- The other size: `zam go video-N --format both`.

With `both` the engine makes the 16:9 video in `video-N`, then goes on by itself with the 9:16 one in `video-N-short` (own folder, own DaVinci project). Its clips are chosen for the upright
picture, and the scenes of its own come back to you as upright pictures: judge them anew, what was wide is now narrow. Turn the camera with `tall` until the whole event is inside the picture.

## 5. Making it

`zam go video-N` goes on until it needs you, and each run continues where the last one stopped. Drawing takes a while (roughly 10 to 30 minutes
per minute of video on a laptop): run it in the background and tell the user what is happening now.

### Answering (exit code 10, `QUESTION:`)

1. Read the `question.md` it names, **completely, every time**. The rules of the channel are inside it.
2. Look at every picture it lists (open the image files). Judge only what you see, never the file name.
3. Write the answer as one JSON object, exactly in the shape of the schema, to the file it names (UTF-8, no comments).
4. Run `zam go video-N` again. If the answer does not fit, the question comes back with the reason.

The questions are: the story map, the visual plan, the silent test, the picture story, the ready prompts, which found picture fits best, the scenes of its own (you write each as a small TSX file; read
[references/own-scenes.md](references/own-scenes.md) first, then judge its still frames as strictly as the user would: change the file until a child understands it), how each Urdu or Hindi word is pronounced, whether the shots show what is said,
and a last look at the finished video. Answer them yourself with care; do not ask the user. If the last look finds a real mistake, fix it
(usually through the visual script) before you hand the video over.

### `PROBLEM:`

Say it in simple words and what helps. A key problem: the user checks `.env`. No internet, or a source that is busy: run the same command again later.
A line `still not clear` means that a number could not be understood in the voice even after a second try: tell the user which one.
ElevenLabs out of credit: stop and tell them; never switch the voice on your own.

## 6. Handing over

**Show `final-video.mp4` in the chat** (with a tool that sends files, such as `SendUserFile`) as soon as the last look is done; this is the first thing the user sees after their script.

Run `zam open video-N`. In DaVinci Resolve Studio the project opens by itself. The free DaVinci does not let other programs in, so there the user
clicks one thing: open any project, then **Workspace > Scripts > ZAM Video** (the button builds and opens the project; DaVinci must have been
restarted once after setup). Without DaVinci: say where the files are.

Then tell the user in a few lines: where `final-video.mp4` is, what is in the folders, that every piece can be moved, cut and
replaced in DaVinci (export there: Deliver page), and that `publish.txt` has title, description with the credits, tags, and `licenses.json` the
license list. Remind them of YouTube's "altered or synthetic content" question when the video has realistic scenes that did not happen.

```
their folder/
  .env                     the keys, only here
  .env.sample              only the names, as a pattern
  Sound Effects/           one library for all videos
  video-1/
    final-video.mp4
    1 Script/              script.txt (the clear script), visual script, shooting script (every shot: time, frames, camera, VFX, SFX), ai-prompts.txt
    2 Scenes/              every finished scene
    3 Voice/               one file per scene
    4 Real Clips/Scene 01/ ...   the clips in the video, and "B-roll 1.4 ..." for the user's own edit
    5 Real Images/Scene 01/ ...
    6 Captions/            transparent layers and captions.srt
    7 DaVinci/             project file, .fcpxml
```

## Rules that nothing overrides

- **Pictures**: only free, licensed sources through the engine. Never footage from YouTube or from other people's videos; a link the user
  gives is only for learning the style. Credits stay in the description.
- **The event, not the topic**: see the rule at the top. It counts for every subject and every sentence.
- **Real, not generated**: no AI-made human faces, no real person saying or doing what they did not. One look over the whole video.
- **True**: no invented fact, quote, source or headline.
- **One proof in every factual video**: for the strongest claim the viewer sees a sheet with the name of a real source, and a marker runs over its one line (3 to 14 words). You look the page up, the engine
  opens it and compares the words (also a post on X). The line in the visual script: `Proof: words | source | title of the page | date | https address`. **Take a Wikipedia article (or a page of NASA, NOAA, USGS) first**: its text is free, so
  the viewer sees a whole article page with photo and paragraph, and only the one line is marked; give the label of that visual a photo search (`The Record@word#name of the thing`). Facebook and Instagram cannot be read: take a page that
  quotes the post. Nothing fits? `Proof: one true line of our own | | | |`: the paper then names nobody. Never make up a source, and never make the sheet look like the original page.
- **Script word for word** once approved. Numbers and years are spoken in English in every language; labels on screen are English; the
  spoken captions are one line at the bottom, Roman letters for Urdu and Hindi.
- **Silence behind the voice, and the right sound for what matters**: no wind, hum or any other bed under the video, no whoosh, gust, riser or boom at a
  cut, in no video and no style. But the important thing of a scene is heard when it happens (the sun's rays reach the ground, a stone is set, a coin falls,
  somebody smiles, people laugh, a serious fact lands), in the feeling of that moment, and then it is silent again. Most scenes have one such sound, never
  more than two; a video without any is wrong too. Music only when the user gives a file for it.
- **The size is the user's choice**: short 9:16, long 16:9 or both, chosen in the card of the script, never guessed.
- **Script first, then no more questions**: no picture or voice before the words are final; after that the finished video is the next thing the user has to look at. A reference video is for learning; no video is made from its text.
- **Every video new**: no fixed template, another order of pictures, another style. The engine remembers the last styles.
- **Nothing is published by you.** Uploading is the user's own step.
- Never delete a finished video or anything in the user's folder without their clear yes.
