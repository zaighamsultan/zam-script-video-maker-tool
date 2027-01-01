// "He goes down until it gets too hot for a person, and sends a machine for what lies below": the hero in the cabin of his drill machine, then the small drill alone.
// Two things to learn here. The same <Hero wear> stands in every other scene of that video: this is how one person carries a story.
// And common sense: into the Earth he goes in a machine, never on a rope; where he would burn only the machine goes, and it brings the thing to him.
import { useMemo } from "react";
import * as THREE from "three";
import { Atmosphere, Cam, Dust, Glow, KeyLight, Many, clamp01, ease, mix, rnd, shade, track, type V3 } from "../motion/kit";
import { Counter, onScreen, type OwnProps } from "../motion/parts";
import { Hero, type Wear } from "../motion/hero";
import { DrillLift, Probe, lever } from "../motion/machines";
import { clay } from "../motion/things";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "sparkle", "at": 7.9, "volume": 0.9, "seconds": 1.6}];

const WEAR: Wear = { kind: "explorer", coat: "#B57A24", scarf: "#B02A1A" }; // once for the whole video
const DEEP = 30;

const noise = (x: number, y: number, z: number) => {
  const f = (a: number, b: number, c: number) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)], s = (v: number) => v * v * (3 - 2 * v), [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const e = (c: number) => mix(mix(f(i, j, c), f(i + 1, j, c), u), mix(f(i, j + 1, c), f(i + 1, j + 1, c), u), v);
  return mix(e(k), e(k + 1), w);
};
const many = (x: number, y: number, z: number) => noise(x, y, z) * 0.5 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.27 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.15 + noise(x * 8.7, y * 8.7, z * 8.7) * 0.08;
const LAYERS = ["#6B4A2C", "#8A6238", "#A0764A", "#7B6A58", "#5D5750", "#6E4436", "#5A352C", "#5E2A1E", "#6A2416"];

/** The shaft: rough rock all round, cut open towards the camera; its layers have the colours of earth, sandstone, granite, and dark deep rock */
function Shaft() {
  const geo = useMemo(() => {
    const A = 150, H = 420, pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [], c = new THREE.Color(), d = new THREE.Color();
    for (let j = 0; j <= H; j++) for (let i = 0; i <= A; i++) {
      const y = 1.2 - (j / H) * (DEEP + 7), a = Math.PI * (0.94 + 1.12 * (i / A)), n = many(Math.cos(a) * 3 + 9, y * 1.1, Math.sin(a) * 3 + 9), ledge = Math.abs(((y * 0.9 + n * 1.6) % 1) + (y < 0 ? 1 : 0) - 0.5);
      const r = 3.7 + (n - 0.5) * 2.1 + (ledge - 0.25) * 0.5;
      pos.push(Math.cos(a) * r * 1.25, y, Math.sin(a) * r); uv.push((i / A) * 7, y / 1.6);
      const band = clamp01((-y + n * 2.6) / (DEEP + 3)) * (LAYERS.length - 1), b = Math.min(LAYERS.length - 2, Math.floor(band));
      c.set(LAYERS[b]).lerp(d.set(LAYERS[b + 1]), ease(band - b, 0.42, 0.58)).multiplyScalar(0.62 + 0.75 * many(pos[pos.length - 3] * 2.2, y * 3.4, pos[pos.length - 1] * 2.2));
      col.push(c.r, c.g, c.b);
      if (i < A && j < H) { const k = j * (A + 1) + i; idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }, []);
  return <mesh geometry={geo} receiveShadow><meshStandardMaterial vertexColors bumpMap={clay()} bumpScale={3} roughness={0.95} envMapIntensity={0.35} side={THREE.DoubleSide} /></mesh>;
}

export default function GoesDown({ t, dur, tall }: OwnProps) {
  const stop = dur * 0.4, go = stop + 0.5, land = dur - 2, EDGE = 12, X = 1.75, floor = -DEEP + 0.2; // EDGE: as deep as a person can live; 3 units are 1 km
  const y = -EDGE * ease(t, 0.2, stop), cabin: V3 = [-0.35, y, 0], hot = ease(t, stop - 0.8, stop);
  const gem: V3 = [X, floor + 0.3, 0.3], grab = ease(t, land + 0.5, land + 1.1), lift = 1.1 * ease(t, land + 1.2, dur + 0.6), s = 1.15;
  const point = mix(-EDGE - 0.6, gem[1] + 0.36 * s, ease(t, go, land + 0.4)) + lift, away = ease(t, go - 0.1, go + 1), eye = mix(y, point, away);
  const depth = t < go ? -y : Math.max(EDGE, -point), red = clamp01((depth - EDGE) / 12);
  const cam = { fov: 36, tall, pos: [track(t, [[0, 2.6], [stop, 0.6], [land, 1.5], [dur, 1.9]]), eye + mix(track(t, [[0, 3.4], [1.6, 1.9], [stop, 1.5]]), track(t, [[go, 1.5], [land, 1], [dur, 0.7]]), away), track(t, [[0, 9.6], [stop, 8.6], [land, 6.2], [dur, 4.6]])] as V3,
    look: [mix(-0.1, X, away), eye + mix(0.9, 0.35, away), 0] as V3 };
  const label = onScreen(cam, tall ? 0 : -0.6, tall ? 0.78 : 0.62);
  return (
    <>
      <Atmosphere bg={shade(t, [[0, "#9FB9CC"], [1.3, "#8AA2B4"], [3, "#0B0A0C"]])} haze="#3A2C22" hazeK={0.2} fogNear={9} fogFar={28} env={0.18} bloom={0.4} threshold={0.8} exposure={1.15} />
      <Cam t={t} {...cam} shake={0.5} />
      <hemisphereLight args={["#BFD3E8", "#3A2A20", 0.25 + 0.9 * (1 - ease(t, 0.3, 3))]} />
      <KeyLight pos={[-3, eye + 9, 6]} target={[0, eye, 0]} color="#FFE9CC" intensity={1.2 + 2 * (1 - ease(t, 0.3, 3))} span={6} far={22} />
      <pointLight position={[2.6, eye + 2.2, 3.4]} color={shade(red, [[0, "#FFCF98"], [1, "#FF7A3A"]])} intensity={10 + 8 * red} distance={10} />
      <Shaft />
      <DrillLift pos={cabin} spin={-y * 3} heat={0.5 * hot} warn={hot * (0.6 + 0.4 * Math.sin(t * 9))} light={0.6} />
      <Hero pos={cabin} rot={0.15} t={t} act={{ stand: 1 }} wear={WEAR} hands={[null, lever(cabin)]} hold={1} nod={0.3 * ease(t, go, go + 0.6)} lamp={0.4} />
      {t > go - 0.3 && <Probe pos={[X, point, 0.3]} s={s} spin={-point * 4} heat={0.7 * red} claw={ease(t, land - 0.5, land + 0.3)} grab={grab} />}
      <mesh position={[0, floor - 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[7, 60]} /><meshStandardMaterial color="#4A231A" roughness={1} /></mesh>
      <Many count={70} place={(i, o) => { const a = rnd(`a${i}`, 0, 6.28), r = 1.1 + 2.6 * rnd(`r${i}`); o.position.set(X + Math.cos(a) * r, floor + 0.02, 0.3 + Math.sin(a) * r * 0.9); o.rotation.set(i, i * 2, i * 3); const k = rnd(`k${i}`, 0.06, 0.3); o.scale.set(k, k * 0.7, k); }} tint={(i, c) => c.set(i % 3 ? "#5A2E22" : "#6E3A26")}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial roughness={0.95} flatShading /></Many>
      <group position={[gem[0], gem[1] + lift * grab, gem[2]]}>
        <mesh rotation={[0.2, t * 0.4, 0.1]} scale={[0.2, 0.28, 0.2]} castShadow><octahedronGeometry args={[1, 0]} /><meshPhysicalMaterial color="#3E8FC0" emissive="#1F7FD0" emissiveIntensity={0.9 + 0.35 * Math.sin(t * 3)} roughness={0.12} metalness={0.1} flatShading /></mesh>
        <pointLight position={[0, 0.5, 0.4]} color="#6DC4FF" intensity={6 * ease(t, land - 1, land + 0.6)} distance={5} />
        <Glow pos={[0, 0, 0.1]} size={1.5} color="#3FA4FF" k={0.35 * ease(t, land - 1, land + 0.6)} />
      </group>
      <Dust t={t} count={220} box={[7, 9, 6]} center={[0, eye + 1, 0]} color="#FFE2B8" size={0.022} rise={0.35} />
      <Counter text={String(Math.round(depth / 3))} small="km" pos={label.pos} h={label.unit * 0.15} k={ease(t, 0.3, 0.7) * (1 - ease(t, land + 0.3, land + 0.7))} />
      <Exit pos={gem} w={0.5} h={0.5} />
    </>
  );
}
