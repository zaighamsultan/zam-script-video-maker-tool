// "Suraj ki roshni 8 minute mein zameen tak pohanchti hai": light leaves the Sun, flies to the Earth, the minutes run above it.
import { Atmosphere, Cam, clamp01, ease, mix, type V3 } from "../motion/kit";
import { Counter, EarthBall, LightArrow, Stars, SunBall, type OwnProps } from "../motion/parts";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "gust", "at": 0.1, "volume": 0.4, "seconds": 2.4}, {"name": "drum", "at": 2.12, "volume": 0.55, "seconds": 2.6}];

export default function LightTravels({ t, dur, tall }: OwnProps) {
  const hit = Math.min(2.2, dur - 1.1); // the light arrives; after that the eye needs a moment to read the result
  const k = ease(t, 0.1, hit + 0.12) * 0.35 + clamp01((t - 0.1) / (hit - 0.1)) * 0.65;
  const sun: V3 = tall ? [-1.5, 6.2, 0] : [-8.6, 0.9, 0];
  const earth: V3 = tall ? [1.4, -2.2, 0] : [6.4, 0.7, 0];
  const [sr, er] = tall ? [2.1, 1.3] : [2.7, 1.75];
  const way = [earth[0] - sun[0], earth[1] - sun[1]];
  const len = Math.hypot(way[0], way[1]);
  const [ux, uy] = [way[0] / len, way[1] / len];
  const from: V3 = [sun[0] + ux * sr * 1.02, sun[1] + uy * sr * 1.02, 0];
  const to: V3 = [earth[0] - ux * er * 1.02, earth[1] - uy * er * 1.02, 0];
  const head: V3 = [mix(from[0], to[0], clamp01(k)), mix(from[1], to[1], clamp01(k)), 0];
  const there = ease(t, hit - 0.05, hit + 0.45);
  const go = ease(t, 0, hit);
  // starts near the Sun, travels with the light, and ends with both worlds in view
  const pos: V3 = tall ? [mix(-0.6, 0, go), mix(3.6, 1.2, go), mix(13, 17, go)] : [mix(-4.4, -0.7, go), 0.9, mix(11.5, 17.6, go) - 0.5 * there];
  const minutes = Math.min(8, Math.floor(clamp01(k) * 8 + 0.02));
  return (
    <>
      <Atmosphere bg="#010206" hazeK={0} fogNear={200} fogFar={390} env={0} bloom={0.26} threshold={0.9} exposure={1.05} />
      <Cam t={t} tall={tall} fov={38} shake={0.7} pos={pos} look={[pos[0] * 0.98, pos[1] - 0.45, 0]} />
      <Stars />
      <SunBall pos={sun} r={sr} t={t} rays={1.25} />
      <EarthBall pos={earth} r={er} t={t} sun={sun} light={0.1 + 0.95 * there} turn={-2.55} />
      <LightArrow from={from} to={to} k={k} t={t} width={0.13} />
      <Counter text={`${minutes}`} small={minutes === 1 ? "Minute" : "Minutes"} h={mix(1.35, 1.75, there)} color="#FFFFFF"
        pos={tall ? [0, mix(head[1], 2.4, there) + 0.4, 1] : [mix(Math.min(Math.max(head[0], -2.9), to[0] - 2.4), -0.6, there), mix(2.35, 2.75, there), 0.4]} k={ease(t, 0.12, 0.4)} />
      <Exit pos={earth} w={er * 0.9} h={er * 0.9} />
    </>
  );
}
