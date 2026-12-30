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

export const SOUNDS = [{"name": "drum", "at": 2.4, "volume": 0.5, "seconds": 2.6}];   // JSON; optional

export default function Scene({ t, dur, items, tall }: OwnProps) { return <> ... </>; }
```

- `t` = seconds in this scene, `items[i].at` = when beat i is spoken, `tall` = 9:16 video (place things above each other).
- Everything follows from `t`. No Math.random (use `rnd("seed", a, b)`), no timer, no state that remembers the last frame.
- Exactly one `<Atmosphere>` and one `<Cam>`. Imports only from react, three, @react-three/fiber, ../motion/kit, parts, bridge, heritage.
- The camera always moves a little, and with a reason: it follows what moves, or pulls back to show the result. question.md gives the way of the
  camera that the user approved, beat by beat: build exactly this with `track()` on `pos` and `look`, as one flight without a jump.
  FROM THE TOP = high above and looking down steeply (55 to 80 degrees), so that the ground plan, the rows or the road are seen.
- Keep the lowest fifth of the picture free for the captions. Text on the screen: English, short, large.
- `<Exit pos w h />` marks the thing out of which the next scene comes.
- Look: real materials, sun, sky, stone, wood. No neon, no hologram, no picture frames.

## Building blocks

`../motion/parts`
- `RealView {p, i, zoom, night, horizon}`: the real clip of item i as the whole background (`plain` in Atmosphere keeps its colours). `night` 0..1 takes the light away, stars come out above `horizon`. The best ground for everything that happens in a real place.
- `SunBall {pos, r, t, power, rays}`: power 1 shining .. 0 dead. `EarthBall {pos, r, t, sun, light, turn}`: real map, clouds, day and night. `Stars {k}`.
- `LightArrow {from, to, k, t, width, color}`: something travelling from one place to another (light, signal, money, heat).
- `Counter {text, small, pos, h, k, color}`: large changing numbers; `clock(minutes)` -> "7:30".
- `Blast {pos, r, k}`: explosion, k 0..1. `Facing {pos}`: turns its children to the camera.

`../motion/kit`
- time: `ease(t, a, b)`, `settle(t, a)`, `track(t, [[time, value], ...])`, `shade(t, [[time, color], ...])`, `clamp01`, `mix`, `rnd`
- stage: `Atmosphere {bg, haze, fogNear, fogFar, env, bloom, exposure, plain}`, `Cam {pos, look, fov, t, tall, shake, lift}`, `KeyLight {pos, target, color, intensity, span}`, `Floor`
- things: `Person {pos, rot, color, sit, t, work}` (small crafted figure, no face), `Many {count, place, tint}` (instances), `Beam`, `Glow`, `Dust`, `Label`, `Text3D`
- `../motion/heritage`: `planks()`, `plaster()`, `wood()`, `canvasTexture()` for real surfaces

For everything else use three.js directly: `<mesh>`, `<extrudeGeometry>`, own shaders.

## Worked examples (read the one that is nearest)

- [light_travels.tsx](scenes/light_travels.tsx): something travels from A to B while the time runs, and changes B when it arrives.
- [sun_dies.tsx](scenes/sun_dies.tsx): something swells, bursts and is gone.
- [countdown_dark.tsx](scenes/countdown_dark.tsx): a countdown over a real place; at zero the place changes.

They teach the method. A new sentence needs its own scene, not one of these again.
