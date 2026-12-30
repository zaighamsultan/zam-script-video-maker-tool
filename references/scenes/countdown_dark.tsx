// "to hamein 8 minute tak pata hi nahi chalega": a real sunny land, 8 minutes run out above it, then its light is gone.
import { Atmosphere, Cam, clamp01, ease } from "../motion/kit";
import { Counter, RealView, clock, type OwnProps } from "../motion/parts";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "click", "at": 0.35, "volume": 0.3, "seconds": 0.4}, {"name": "click", "at": 0.85, "volume": 0.3, "seconds": 0.4}, {"name": "click", "at": 1.35, "volume": 0.32, "seconds": 0.4}, {"name": "click", "at": 1.85, "volume": 0.35, "seconds": 0.4}, {"name": "drum", "at": 2.45, "volume": 0.7, "seconds": 2.8}];

export default function CountdownDark(p: OwnProps) {
  const { t, dur, tall } = p;
  const zero = Math.min(2.5, dur - 1.7);
  const left = 8 * (1 - clamp01((t - 0.3) / (zero - 0.3)));
  const night = ease(t, zero, zero + 1);
  return (
    <>
      <Atmosphere plain bg="#05070C" hazeK={0} fogNear={300} fogFar={390} env={0} bloom={0.05} threshold={1} exposure={1} />
      <Cam t={t} tall={tall} fov={38} shake={0} pos={[0, 0, 10]} look={[0, 0, 0]} />
      <RealView p={p} i={0} zoom={clamp01(t / dur)} night={night} horizon={0.5} />
      <Counter text={clock(left)} pos={[0, tall ? 2.6 : 1.75, 0]} h={(tall ? 1.15 : 1.5) * (1 + 0.1 * Math.max(0, 1 - Math.abs(t - zero) / 0.25))} k={ease(t, 0.02, 0.3)} color={t >= zero ? "#FF8A5C" : "#FFFFFF"} />
      <Exit pos={[0, 0.5, 0]} w={1.4} h={1} />
    </>
  );
}
