// "He looks it up, and there it stands": the hero lays the page of a real source before him and draws the marker over its line.
// First over his shoulder, so that we know whose hand it is, then straight down and so near that every word can be read. After the last word the line stays.
// The text of Wikipedia is free, so the whole real paragraph is there, with a real photo (the search stands at the label in the plan: The Record@word#Kola Superdeep Borehole).
// In a video const PROOF is the line that the question gives you: copy it letter for letter, the engine compares it with what it has found on the page.
import { useMemo } from "react";
import { Atmosphere, Cam, KeyLight, ease, mix, type V3 } from "../motion/kit";
import type { OwnProps } from "../motion/parts";
import { planks } from "../motion/heritage";
import { Hero, type Wear } from "../motion/hero";
import { Marker, Page, markAt, quoteAt } from "../motion/proof";
import { Exit } from "../motion/bridge";

const PROOF = {"quote": "12,262-metre (40,230 ft) deep Kola Superdeep Borehole has been the world's deepest borehole since 1979.", "source": "Wikipedia", "title": "Kola Superdeep Borehole", "date": "", "url": "https://en.wikipedia.org/wiki/Kola_Superdeep_Borehole", "checked": "2027-01-01", "paragraph": "The 12,262-metre (40,230 ft) deep Kola Superdeep Borehole has been the world's deepest borehole since 1979. It was also the longest borehole in the world from 1979 to 2008. Its record length was surpassed in May 2008 by the curved [[extended reach drilling]] bore of well BD-04A in the [[Al Shaheen Oil Field]] in Qatar, which attained a total length of 12,289 metres (40,318 ft) but depth of just 1,387 metres (4,551 ft).", "license": "CC BY-SA 4.0"};
export const SOUNDS = [{"name": "page", "at": 0.1, "volume": 0.8, "seconds": 0.8}];
const WEAR: Wear = { kind: "city", coat: "#3E5A4C", scarf: "#C8912E" };

const DESK: V3 = [0, 0.95, 0.42], LIE: V3 = [-Math.PI / 2 - 0.2, 0, Math.PI]; // he stands at z < 0 and looks to +z: the sheet lies so that he, and we behind him, can read it
const between = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

export default function TheProof({ t, items, pictures, tall }: OwnProps) {
  const lay = ease(t, 0.05, 0.5), k = ease(t, 0.8, 2.3), up = ease(t, 2.35, 2.8), closer = ease(t, 2.3, 3.3), near = ease(t, 0.1, 1), wood = useMemo(() => planks([1, 1], [112, 80, 52]), []);
  const place = { pos: [DESK[0], DESK[1] + 0.05 + 0.18 * (1 - lay), DESK[2] - 0.22 * (1 - lay)] as V3, rot: LIE, w: 0.56, pic: !!items[0]?.src }, q = quoteAt(PROOF, place), at = markAt(PROOF, place, k);
  const tip: V3 = [at[0] - 0.2 * up, at[1] + 0.08 * up + 0.05 * (1 - ease(t, 0.5, 0.75)), at[2] - 0.2 * up], hand: V3 = [tip[0] - 0.075, tip[1] + 0.09, tip[2] - 0.075];
  const mid = between([DESK[0], DESK[1] + 0.05, DESK[2] - 0.03], q, 0.25 + 0.45 * closer); // between the middle of the sheet and the marked line
  const cam = { fov: mix(40, mix(31, 29.6, closer), near), tall, pos: between([0.42, 2.12, -0.62], [mid[0], mid[1] + 1.02, mid[2] - 0.24], near), look: between([-0.06, 1.1, 0.3], mid, near) };
  return (
    <>
      <Atmosphere bg="#15100E" haze="#6A5742" hazeK={0.2} fogNear={6} fogFar={24} env={0.3} bloom={0.18} threshold={0.95} exposure={1.05} />
      <Cam t={t} {...cam} shake={0.15} />
      <hemisphereLight args={["#FFF0DA", "#4A3826", 0.6]} />
      <KeyLight pos={[1.2, 3.4, -0.6]} target={[0, 1, 0.4]} color="#FFE9CC" intensity={1.2} span={1.6} far={6} />
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[8, 8]} /><meshStandardMaterial color="#4A3B2E" roughness={0.95} /></mesh>
      <mesh position={[DESK[0], DESK[1] - 0.01, DESK[2]]} rotation={LIE} castShadow receiveShadow><boxGeometry args={[1.9, 1.2, 0.035]} /><meshStandardMaterial map={wood} roughness={0.8} /></mesh>
      <Hero pos={[0, 0, -0.39]} t={t} act="stand" wear={WEAR} hands={[[0.32, 1.03, 0.2], hand]} hold={1} air={0.02} reach={3} nod={0.55} bend={0.19} />
      <Page {...PROOF} {...place} k={k} ink="#FFE92E" photo={pictures[0]} caption={items[0]?.credit ?? ""} />
      <Marker tip={tip} to={hand} />
      <Exit pos={q} w={0.5} h={0.3} />
    </>
  );
}
