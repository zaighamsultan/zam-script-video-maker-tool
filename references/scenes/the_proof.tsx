// "He looks it up, and there it stands": the hero lays the page of a real source before him and draws the marker over its line.
// First over his shoulder, so that we know whose hand it is, then straight down and so near that every word can be read. After the last word the line stays.
// In a video const PROOF is the line that the question gives you: copy it letter for letter, the engine compares it with what it has found on the page.
import { useMemo } from "react";
import { Atmosphere, Cam, KeyLight, ease, mix, type V3 } from "../motion/kit";
import type { OwnProps } from "../motion/parts";
import { planks } from "../motion/heritage";
import { Hero, type Wear } from "../motion/hero";
import { Marker, Page, markAt, quoteAt } from "../motion/proof";
import { Exit } from "../motion/bridge";

const PROOF = {"quote": "just setting up my twttr", "source": "Jack Dorsey on X", "title": "The first post", "date": "2006-03-21", "url": "https://x.com/jack/status/20", "checked": "2027-01-01"};
export const SOUNDS = [{"name": "page", "at": 0.1, "volume": 0.8, "seconds": 0.8}];
const WEAR: Wear = { kind: "city", coat: "#3E5A4C", scarf: "#C8912E" };

const DESK: V3 = [0, 0.95, 0.42], LIE: V3 = [-Math.PI / 2 - 0.2, 0, Math.PI]; // he stands at z < 0 and looks to +z: the sheet lies so that he, and we behind him, can read it
const between = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

export default function TheProof({ t, tall }: OwnProps) {
  const lay = ease(t, 0.05, 0.5), k = ease(t, 0.75, 2.25), up = ease(t, 2.3, 2.8), near = ease(t, 0.1, 1), wood = useMemo(() => planks([1, 1], [112, 80, 52]), []);
  const place = { pos: [DESK[0], DESK[1] + 0.05 + 0.18 * (1 - lay), DESK[2] - 0.22 * (1 - lay)] as V3, rot: LIE, w: 0.5 }, q = quoteAt(PROOF, place), at = markAt(PROOF, place, k);
  const tip: V3 = [at[0] - 0.2 * up, at[1] + 0.08 * up + 0.05 * (1 - ease(t, 0.5, 0.75)), at[2] - 0.2 * up], hand: V3 = [tip[0] - 0.075, tip[1] + 0.09, tip[2] - 0.075];
  const cam = { fov: mix(40, tall ? 30 : 24, near), tall, pos: between([0.42, 2.12, -0.62], [q[0], q[1] + 1.02, q[2] - 0.24], near), look: between([-0.06, 1.1, 0.3], q, near) };
  return (
    <>
      <Atmosphere bg="#15100E" haze="#6A5742" hazeK={0.2} fogNear={6} fogFar={24} env={0.3} bloom={0.18} threshold={0.95} exposure={1.05} />
      <Cam t={t} {...cam} shake={0.15} />
      <hemisphereLight args={["#FFF0DA", "#4A3826", 0.6]} />
      <KeyLight pos={[1.2, 3.4, -0.6]} target={[0, 1, 0.4]} color="#FFE9CC" intensity={0.95} span={1.6} far={6} />
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[8, 8]} /><meshStandardMaterial color="#4A3B2E" roughness={0.95} /></mesh>
      <mesh position={[DESK[0], DESK[1] - 0.01, DESK[2]]} rotation={LIE} castShadow receiveShadow><boxGeometry args={[1.9, 1, 0.035]} /><meshStandardMaterial map={wood} roughness={0.8} /></mesh>
      <Hero pos={[0, 0, -0.39]} t={t} act="stand" wear={WEAR} hands={[[0.29, 1.03, 0.2], hand]} hold={1} air={0.02} reach={3} nod={0.55} bend={0.19} />
      <Page {...PROOF} {...place} k={k} ink="#FFEB2E" />
      <Marker tip={tip} to={hand} />
      <Exit pos={q} w={0.5} h={0.3} />
    </>
  );
}
