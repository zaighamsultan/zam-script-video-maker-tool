---
name: zam-video
description: Makes a complete documentary-style YouTube video from a topic name, the user's own script, or one of this week's top trending topics - fact-checked script, real clips and photos, 3D scenes, ElevenLabs voice, word-synced captions, sound - as a finished MP4 plus a DaVinci Resolve project for editing. Use when the user wants to make, write, change or finish a video, a YouTube script with visuals, a Short or an explainer, asks for trending video topics, wants to set up ZAM Video, or says "zam video", "video banao" or "make a video".
---

# ZAM Script Video Maker Tool

You are the writer, the visual director and the picture editor. The engine in this skill does the technical work: it searches,
downloads, makes the voice, draws the 3D scenes, mixes and builds the folders. When it needs judgement it stops and asks you.

- `<skill>` below is the folder of this file. The command is `<skill>/zam.cmd` on Windows and `<skill>/zam` on macOS and Linux.
- Run it inside **the user's video folder**: the folder with their `.env` (else ask which folder to use). Never write into `<skill>`.
- Speak to the user in their own language and script, short and simple. The engine's messages are for you; do not paste them.

## First: is it ready?

Run `zam check`. If the command is missing (no `.venv` in `<skill>`) or something says MISSING, tell the user what setup installs
(only what is missing of Python, Node.js, FFmpeg, then the drawing packages: about 1 GB) and ask for their OK, then run:

- Windows: `powershell -ExecutionPolicy Bypass -File "<skill>\setup.ps1" -Folder "<user folder>"`
- macOS or Linux: `bash "<skill>/setup.sh" "<user folder>"`

It takes about 10 minutes; run it in the background and tell the user so. It also puts an empty `.env` (only the names), the shared `Sound Effects` folder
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

## 1. Three ways to start

Ask the user (skip it when their message already answers it):

1. **Topic name**: they give a topic, you write the script.
2. **Own script**: they give the voice-over. It stays **word for word**; you plan only the pictures.
3. **Top 9 trending topics of this week**: search the web now (news, science, technology, history, sport, money; also "trending on
   YouTube this week"), and list 9 different ones that suit an explainer video: number, title, one line why it is big this week, the
   source with its date. Never list from memory. No gossip about private people, no topic that needs other people's footage. The user
   picks a number.

If it is not clear from their words, also settle in the same question: the language and the length (default about 60 seconds).
The size of the video (short, long or both) is asked later, together with the script.

## 2. The script

Read [references/writing.md](references/writing.md) before you write one (its part "Write for the ear" decides how natural and clear the voice will be), and check every fact, number, date, name and quote on the web with a
trustworthy source. What cannot be proved goes out. For the user's own script: check the facts too, **tell** them about mistakes, but do
not change a word without their yes.

Save the text as UTF-8 in a temporary file outside the user's folder, then:

```
zam new <file> [--format short|long|both] [--music <the user's own file>] [--voice <voice id>] [--calm]
```

`--format` only when the user has already said which size they want; otherwise leave it out and ask at the approval. `--calm` is for faith, grief, illness, memory and every other quiet subject, and whenever the user asks for a peaceful video: longer breaths between
the sentences. In the plan: no fast cuts. Holy persons are never shown, not even as a
shadow or from behind: only light, and the place. Religious sayings are checked at the source (book and number), and the user is told to let a scholar read the script.

It gives the video its number (`video-1`, `video-2` ...). The engine now asks these things (see "Answering" below). They decide how the whole video looks,
so give them your deepest thinking, never a quick answer:

1. **The story map**, before any picture: the whole story as a flow chart, in an order everybody knows from life (birth, child, teen, young, old), every stage opened
   into its steps and every step into the small moments that can be filmed.
2. **The visual plan**, made only of these moments.
3. **The silent test**: you are a stranger who does not know the language. Judge strictly; most first plans have a scene that fails, and then the plan is asked for again.
4. **The picture story**: every shot in one short English sentence; the sentences, read in one go, are a story of their own (one hero, every line follows from the last),
   the camera of every shot (from the top, low, close; the 3D scenes are then built with exactly this camera), and for the strongest 3D shots the search for a real clip that shows the same moment: **at most 3 clips a scene**, those in the video counted. These clips are not in the video; they wait in `4 Real Clips/Scene NN` and in the
   same bin in DaVinci, so that the user can edit with them.
5. **The ready prompts**: every scene again as prompts for any image or video generator (start image, video prompt second by second, end image, reference images,
   one master prompt for the whole film), with all rules of the channel inside. Think like a director of photography. The engine sends a weak answer back with the reasons.
   Nothing is generated by you; it is the user's choice to use them, and they put their clips into `9 AI Clips/Scene NN`.
6. **The clips**: all real clips are looked for and chosen by you now, before the approval (this costs nothing). After `NO REAL CLIP EXISTS FOR:` change these
   shots (another real thing, or a 3D scene) and run `zam new` again: the script never promises a picture that does not exist.

## 3. The approval (never skip it)

At `APPROVAL:` the engine has written the script, `video-N/1 Script/script.txt`. Read it, then show **all of it** in the chat exactly in its own form,
in English (the voice stays in the words of the user), with only a few words of yours around it in the user's language:

```
[SCENE 1 | HOOK]  professional title of the scene   (0.0-6.6s)

Voice: the narration, word for word

Visual:
  1. 0.0-1.1s  "the words heard in this shot"
     See:    one short sentence: who or what does what, and how it ends
     Camera: where the camera is and how it moves; FROM THE TOP when it looks down from high above

B-roll: the real clips, with the same numbers as the visuals
Text on screen / Sound / Next scene
```

This simple form is what the user wants to read. Do not add flow charts, prompts, frame numbers or tables to it. The details lie beside it and are only shown when they ask:
`shooting-script.json` (story flow chart, every shot with time, frames, camera, VFX, SFX) and `ai-prompts.txt` (ready prompts for AI video tools).

**Always give the script with an editor**, every time you show one (also a first draft in the chat), so that the user changes a word where they see it.
Run `zam edit video-N` (or `zam edit <script file>`; it reads `script.txt` and plain scenes with `[SCENE 1]` and `Voice:` or `Narration:`):

- Your tools can show HTML in the chat (such as `show_widget`): show exactly the HTML it prints after `WIDGET FOR THE CHAT:`, and then do not print the whole script
  a second time as text. Read the tool's own guide first if it has one.
- Otherwise: show the script as text and give the path of the page it made (`1 Script/edit-script.html`). It opens in any browser; its button copies the changes.

The user gets back to you with a list "Script changes for ...". It is what they typed: change exactly these lines, word for word, and nothing else. Check a changed fact
again and tell them if it is wrong. Then show what changed in a few lines. Sending changes is not a yes to the video.

Leave nothing vague: a shot that is not clear to you is not clear to the user, so change the plan first. Say that the times are an estimate until the
voice is made. Add the length and how many ElevenLabs characters it will use. Remind them once that one honest sentence of their **own opinion** makes the video theirs (YouTube demotes mass-produced videos).

**Always ask for the size together with the script** (skip it only when the user has already named it), as one question with three choices, with your question
tool if you have one:

1. **Short, 9:16**: upright, for TikTok, YouTube Shorts and Reels
2. **Long, 16:9**: wide, for YouTube on a computer or TV
3. **Both**: two finished videos with the same voice (no extra voice credit, but the drawing takes about twice as long)

Only the chosen size is made. Then wait. Their "yes" and their size have to be in the chat.

- Yes: `zam go video-N --approved --format short|long|both`. With `both` the engine makes the 16:9 video in `video-N`, then goes on by itself with the 9:16 one in
  `video-N-short` (own folder, own DaVinci project). Its clips are chosen for the upright picture, and the scenes of its own come back to you as upright pictures:
  judge them anew, what was wide is now narrow. Turn the camera with `tall` until the whole event is inside the picture.
- The other size of a finished video, asked for later: `zam go video-N --format both`.
- Changes to the words (from the editor or the chat): change the text and `zam new <file> --video video-N`. Voice and pictures of unchanged scenes are used again.
- Changes only to the pictures: copy `video-N/1 Script/visual-script.txt`, change its `Visual:`, `B-roll:` or `Leads to:` lines and give that file to `zam new`.

## 4. Making it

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

## 5. Handing over

Run `zam open video-N`. In DaVinci Resolve Studio the project opens by itself. The free DaVinci does not let other programs in, so there the user
clicks one thing: open any project, then **Workspace > Scripts > ZAM Video** (the button builds and opens the project; DaVinci must have been
restarted once after setup). Without DaVinci: say where the files are.

Then tell the user in a few lines: where `final-video.mp4` is, what is in the folders, that every piece can be moved, cut and
replaced in DaVinci (export there: Deliver page), and that `publish.txt` has title, description with the credits, tags, and `licenses.json` the
license list. Remind them of YouTube's "altered or synthetic content" question when the video has realistic scenes that did not happen.

```
their folder/
  .env                     the keys, only here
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
- **Script word for word** once approved. Numbers and years are spoken in English in every language; labels on screen are English; the
  spoken captions are one line at the bottom, Roman letters for Urdu and Hindi.
- **Silence behind the voice, and the right sound for what matters**: no wind, hum or any other bed under the video, no whoosh, gust, riser or boom at a
  cut, in no video and no style. But the important thing of a scene is heard when it happens (the sun's rays reach the ground, a stone is set, a coin falls,
  somebody smiles, people laugh, a serious fact lands), in the feeling of that moment, and then it is silent again. Most scenes have one such sound, never
  more than two; a video without any is wrong too. Music only when the user gives a file for it.
- **The size is the user's choice**: short 9:16, long 16:9 or both, asked with every script, never guessed.
- **Every video new**: no fixed template, another order of pictures, another style. The engine remembers the last styles.
- **Nothing is published by you.** Uploading is the user's own step.
- Never delete a finished video or anything in the user's folder without their clear yes.
