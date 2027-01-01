# Scenes of its own

An `own` visual is a 3D scene written for one sentence. question.md gives for each one the file to write, what happens, the
length `dur`, and the second (`at`) of every beat. Write the TSX file, run the same command again. The engine compiles it, draws
still frames and shows them to you; only a scene you judge good is used.

## The one rule

The picture is the verb of the sentence. Before writing, say: WHO or WHAT does WHAT, and how does it END? Then stage it:
1. first 0.3 s: the viewer already sees who or what it is about,
2. the action runs over the words, and every spoken time or number runs with it (`Counter`, `clock`),
3. the end is seen for at least 0.7 s: something is different from the start (lit, dark, broken, arrived).

## The file

```tsx
import { Atmosphere, Cam, ease, type V3 } from "../motion/kit";
import { Counter, type OwnProps } from "../motion/parts";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "drop", "at": 2.4, "volume": 0.9, "seconds": 2.4}];   // JSON; the sound of the important thing

export default function Scene({ t, dur, items, tall }: OwnProps) { return <> ... </>; }
```

- `t` = seconds in this scene, `items[i].at` = when beat i is spoken, `tall` = 9:16 video (place things above each other).
- Everything follows from `t`. No Math.random (use `rnd("seed", a, b)`), no timer, no state that remembers the last frame.
- Exactly one `<Atmosphere>` and one `<Cam>`. Imports only from react, three, @react-three/fiber, ../motion/kit, parts, hero, machines, proof, lands, things, scenes, sun, bridge, heritage.
- The camera always moves a little, and with a reason: it follows what moves, or pulls back to show the result. question.md gives the way of the
  camera that the script promises, beat by beat: build exactly this with `track()` on `pos` and `look`, as one flight without a jump.
  FROM THE TOP = high above and looking down steeply (55 to 80 degrees), so that the ground plan, the rows or the road are seen.
- **Sound: silence behind the voice, and the right sound for what matters.** The important thing of the scene has its own sound in `SOUNDS`, exactly on the
  frame where it is seen: rays reach the ground (`sun`), a stone is set (`build`), somebody smiles (`smile`), a serious fact lands (`serious`), a drop falls.
  One is usual, two at the most, then silence again. `[]` only where nothing fits or the silence itself is the story. question.md tells when each sound fits. Never wind, whoosh, riser or boom (they do not exist here any more), never a sound for a camera flight or a cut. `volume` 1 is already a little
  below the voice, and the engine lowers it by itself while somebody speaks. Clean examples: `one_drop.tsx`, `sound_travels.tsx`.
- Keep the lowest fifth of the picture free for the captions. Text on the screen: English, short, large.
- `<Exit pos w h />` marks the thing out of which the next scene comes. Choose the smallest exact thing (one eye, one window, the crack), and
  let the action be over before it opens, about 1.3 s before the end.
- Labels: `onScreen(cam, x, y)` keeps a label at one spot of the screen while the camera flies. Never over a face, never cut off.
- **One hero through the whole video.** question.md names him. He is in every scene and acts out the sentence; he begins where the last scene left him. Put the line
  `const WEAR: Wear = { ... };` in every file, exactly the same (the engine compares them). Big enough to be followed: at least a quarter of the picture high in most shots; once, to show how
  great something is, he may be very small. The camera goes with him. Never a figure that only stands in the corner.
- **Common sense.** He gets everywhere as a person really would and wears what the place needs: into the Earth in a `DrillLift`, into space in a `Rocket` and a `suit`. Where a person would die (lava, great heat
  or pressure, the Sun) he stays in his cabin and the `Probe` goes on without him, glows from the heat, takes the thing and brings it up. A rope only for a real climb. Into a tiny thing he looks through a lens.
- A number that grows is shown twice: the figure runs, and so many things really stand there.
- Look: real materials, sun, sky, stone, wood. No neon, no hologram, no picture frames.

## Building blocks

`../motion/parts`
- `RealView {p, i, zoom, night, horizon}`: the real clip of item i as the whole background (`plain` in Atmosphere keeps its colours). `night` 0..1 takes the light away, stars come out above `horizon`. The best ground for everything that happens in a real place.
- `SunBall {pos, r, t, power, rays}`: power 1 shining .. 0 dead. `EarthBall {pos, r, t, sun, light, turn}`: real map, clouds, day and night. `Stars {k}`.
- `LightArrow {from, to, k, t, width, color}`: something travelling from one place to another (light, signal, money, heat).
- `Counter {text, small, pos, h, k, color}`: large changing numbers; `clock(minutes)` -> "7:30".
- `Machine {t, wake, nod, turn, arms, gen, k, hot}`: a brass machine, 2.1 high, with glass eyes and turning gears; asleep (wake 0) .. awake (1); arms = [{lift, out, bend}, ...]; k < 1 = its parts fly together. For AI, robots, computers that act.
- `Machines {count, place, wake, tone}`: hundreds of the same machine. `Maker {pos, s, hands, up, side, shirt, apron}`: a person at work whose two hands really reach for what you give them.
- `Puff {pos, size, color, k}`: dust, smoke, mist. `onScreen(cam, x, y)` -> {pos, unit} for labels.
- `Blast {pos, r, k}`: explosion, k 0..1. `Facing {pos}`: turns its children to the camera.

`../motion/hero` (the person the viewer follows; 1.83 high, looks to +z, face behind goggles and scarf)
- `Hero {pos, rot, s, t, act, way, wear, hands, hold, turn, nod, pitch, lamp, reach, carry}`. `act`: "stand", "walk", "run", "climb", "rope", "fall", "float", "kneel", "sit", "crouch", "lookUp", or a mix that changes
  over time: `act={{ walk: 1 - k, kneel: k }}` with `k = ease(t, a, b)`. `way` = metres gone so far; give it the same value that moves `pos`, then no foot slides.
- `hands={[left, right]}`: points in the world he holds or touches (`null` = free), `hold` 0..1 lets him reach for them. `lamp` 0..1: the light on the helmet, it really lights what he looks at. `carry`: a thing in the right hand.
- `Wear {kind, coat, legs, scarf, pack, hat, skin}`: kind "explorer" (helmet, rope: Earth, space, ice, sea), "wanderer" (long coat and hood: history, deserts, tales) or "city" (cap: money, work, today). New colours for every video.
- He also stands in front of a real clip (`RealView`): put him, the ground and his things into `<Front>` (from `parts`), and light him like the clip. `bend`: he bends over a table or a stone.
- `suit`: a closed suit with a round helmet and golden glass in his own colours (space, deep sea, poison).

`../motion/machines` (what carries him; upright, window to +z)
- `DrillLift {pos, rot, spin, heat, warn, door, light, cable, paint}`: the drill machine with a cabin, a lift with a screw under it. `pos` = the floor of the cabin: put `<Hero pos={same}>` into it. 2 wide, from 2.1 below `pos` to 3.2 above.
  `spin` = radians the screw has turned, `heat` 0..1 = glowing steel, `warn` 0..1 = red lamp, `door` 0..1 = the window turns aside and he steps in. `lever(pos)`: where his hand holds the lever.
- `Probe {pos, s, rot, spin, heat, claw, grab, cable, lamp}`: the small drill without anybody, for deadly places. `pos` = its point; `claw` 0..1 opens three arms below it, `grab` 0..1 closes them on a thing about 0.35 * s below `pos`.
- `Rocket {pos, rot, s, t, burn, door, light, paint, band}`: with the same cabin window; `burn` 0..1 = the fire of the engine. `Cabin`: only the round room with its window, for a machine of your own (a submarine, a lift).

`../motion/lands` (under the open sky; say road, plain, city, sea ... in the picture story and a filmed sky comes behind it)
- `Land {half, squeeze, tint}`: a wide plain with a road along z. `menhir()` + `stoneSkin()`: standing stones. `Fissure {h, w, open, heat}`: a crack with light in it.
- `Dunes {at, left, right, high}` + `River {t, at, half, head}`: a sand desert with a flat valley and a river in it that can run in (`head` = the z its front has reached), green on both banks. `riverX(z, at)` and `duneHeight(x, z, at, left, right, high)` tell where things may stand. `Palms {count, place}`: date palms.
- `limestone([a, b])`: pale stone for blocks, walls and statues; colour it with the material (light sand goes pale, so give a stone that lies on it a darker, greyer colour).
- `City {t, radius}`: a great city with streets, river, trees and a golden dome, made to be seen from the top as well.

`../motion/things` (old things and quiet people, for history, faith and tales; people are made to be seen from behind or from far)
- `People{count, place=>[x, y, z, turn, bow, lean, size], fine, sit, dark, id}`: thousands of robed people that can walk, gather, bow, sit. They look to +z
- `Robed{pos, rot, sit, t, bow, lean, crouch, walk, hands, open}`: one person near the lens; hands = two points in the world. `Hand{curl, spread, s}`: an open hand, palm up
- `ClayLamp{pos, s, rot, t, k, shake, light, shadow}` (k = how strong it burns, shake = it trembles), `Flame`, `Cup{tip}`, `Spill{grow, flame}`: water that mirrors the flame
- `Shield{pos, rot, s, dull}` and `shieldShape()` for a picture seen in its metal, `BookStand{open, dust}`, `Bowl{fill}`, `Coins{count, place}`
- `ClayHouse{pos, size, rot, ajar, warm, x}`, `clay()`, `Slabs`, `Sands{tint, wet, ripple, tile}` (tile 30 to 40 for a camera from high above, else the ground repeats), `manShadow(arms)`: a shadow on a wall
- A light in the clouds must have fog={false}, else the haze swallows it. A picture that is drawn anew for every frame goes into one CanvasTexture in useLayoutEffect.

`../motion/proof` (one line of a real source, with a marker running over it; only in the scene whose question says PROOF)
- `const PROOF = {...}` is the line from the question, letter for letter. The engine compares it; a source that it has not found on its page is never shown.
- `Page {...PROOF, pos, rot, w, k, ink}`: a sheet, upright and looking to +z. When PROOF has a `paragraph` (free text) it is an article like on a web page, 1.56 * w high: title, photo, the whole real paragraph with blue links, and only the line is marked. Give it `photo={p.pictures[0]}`, `caption={items[0]?.credit}` (the credit must be there), `focus` 0 top .. 1 bottom of the photo, and `pic: !!items[0]?.src` in the place, the same for `markAt` and `quoteAt`. Else it is a neutral sheet, 1.25 * w high, with the line alone. `k` 0..1 = how far the marker has run over the whole line. No logo, no copied layout. With an empty source it says KEY POINT and names nobody.
- `markAt(PROOF, {pos, rot, w}, k)` = where the marker is now (for `Marker {tip, to}` and his hand), `quoteAt(PROOF, {pos, rot, w})` = the middle of the line (look there).
- Close enough that the sheet fills nine tenths of the width; done by second 2.3, then at least a second to read it.

`../motion/scenes`: `Fire`, `Wheel`, `Engine` (what earlier ages brought).

`../motion/kit`
- time: `ease(t, a, b)`, `settle(t, a)`, `track(t, [[time, value], ...])`, `shade(t, [[time, color], ...])`, `clamp01`, `mix`, `rnd`
- stage: `Atmosphere {bg, haze, fogNear, fogFar, env, bloom, exposure, plain}`, `Cam {pos, look, fov, t, tall, shake, lift}`, `KeyLight {pos, target, color, intensity, span, far}`, `Floor`
- things: `Person {pos, rot, color, sit, t, work}` (small crafted figure, no face), `Many {count, place, tint}` (instances), `Beam`, `Glow`, `Dust`, `Label`, `Text3D`
- `../motion/heritage`: `planks()`, `plaster()`, `wood()`, `canvasTexture()` for real surfaces

For everything else use three.js directly: `<mesh>`, `<extrudeGeometry>`, own shaders.

## Worked examples (read the one that is nearest)

- [hero_goes_down.tsx](scenes/hero_goes_down.tsx): the hero rides down in the cabin of his drill machine; where it gets too hot for a person he stays, and a small drill goes on alone and takes hold of what lies there. **Read this one first.**
- [the_proof.tsx](scenes/the_proof.tsx): the page of a real source on a table, the hero's hand draws the marker over its line. Read it when a question says PROOF.
- [light_travels.tsx](scenes/light_travels.tsx): something travels from A to B while the time runs, and changes B when it arrives.
- [sun_dies.tsx](scenes/sun_dies.tsx): something swells, bursts and is gone.
- [countdown_dark.tsx](scenes/countdown_dark.tsx): a countdown over a real place; at zero the place changes.
- [one_drop.tsx](scenes/one_drop.tsx): years run while a stone wears down; then silence, and one single drop is heard.
- [sound_travels.tsx](scenes/sound_travels.tsx): from the top, a ring crosses 1 kilometer in 3 real seconds; only when it arrives is there thunder.

They teach the method. A new sentence needs its own scene, not one of these again.
