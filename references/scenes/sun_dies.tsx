// "Agar suraj abhi bujh jaye": the Sun swells, bursts and falls into a dark ember; its rays are gone.
import { Atmosphere, Cam, Glow, clamp01, ease, mix, type V3 } from "../motion/kit";
import { Blast, EarthBall, Stars, SunBall, type OwnProps } from "../motion/parts";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "boom", "at": 0.8, "volume": 0.75, "seconds": 2.6}, {"name": "gust", "at": 1.1, "volume": 0.35, "seconds": 2.4}];

export default function SunDies({ t, dur, items, tall }: OwnProps) {
  const at = Math.min(items[0]?.at ?? 1, dur - 0.9);
  const sun: V3 = tall ? [0, 3, 0] : [-1.6, 0.9, 0];
  const swell = ease(t, at - 0.55, at);
  const fall = ease(t, at + 0.02, at + 0.5);
  const r = 2.5 * (1 + 0.16 * swell) * mix(1, 0.62, fall) * (1 + 0.012 * Math.sin(t * 37) * swell * (1 - fall));
  const power = mix(1 + 0.25 * swell, 0.13, fall);
  const earth: V3 = tall ? [1.7, -2.6, 5.4] : [4.3, -0.65, 5.2];
  return (
    <>
      <Atmosphere bg="#010206" hazeK={0} fogNear={200} fogFar={390} env={0} bloom={0.28} threshold={0.9} exposure={1.05} />
      <Cam t={t} tall={tall} fov={38} shake={0.8 + 7 * swell * (1 - clamp01((t - at) / 0.9))} pos={[mix(0.7, 0.1, t / dur), 0.7, mix(14.6, 13.2, clamp01(t / dur))]} look={[0.4, 0.45, 0]} />
      <Stars k={0.55 + 0.45 * fall} />
      <SunBall pos={sun} r={r} t={t} power={power} rays={(1.1 + 1.3 * swell) * (1 - fall)} />
      <Blast pos={sun} r={9.5} k={clamp01((t - at) / 1.05)} />
      {fall > 0 && <Glow pos={sun} size={6} color="#FF4A1C" k={0.22 * fall} />}
      {/* the light on its way does not know it yet: the Earth stays bright */}
      <EarthBall pos={earth} r={1.05} t={t} sun={[-6, 3.5, 11]} light={1} turn={-2.6} />
      <Exit pos={earth} w={0.8} h={0.8} />
    </>
  );
}
