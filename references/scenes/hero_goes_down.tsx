// "He goes down, deeper and deeper, until a blue light waits for him": the hero of the whole video on his rope; the camera goes down with him, the layers pass, he lands and kneels.
// The same <Hero wear> stands in every other scene of that video: this is how one person carries a story.
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Atmosphere, Cam, Dust, Glow, KeyLight, Many, clamp01, ease, mix, rnd, shade, track, type V3 } from "../motion/kit";
import { Counter, onScreen, type OwnProps } from "../motion/parts";
import { Hero, type Wear } from "../motion/hero";
import { clay } from "../motion/things";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "step", "at": 7.3, "volume": 0.9, "seconds": 0.8}];

const WEAR: Wear = { kind: "explorer", coat: "#B57A24", scarf: "#B02A1A" }; // once for the whole video
const DEEP = 30;

const noise = (x: number, y: number, z: number) => {
  const f = (a: number, b: number, c: number) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)], s = (v: number) => v * v * (3 - 2 * v), [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const e = (c: number) => mix(mix(f(i, j, c), f(i + 1, j, c), u), mix(f(i, j + 1, c), f(i + 1, j + 1, c), u), v);
  return mix(e(k), e(k + 1), w);
};
const many = (x: number, y: number, z: number) => noise(x, y, z) * 0.5 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.27 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.15 + noise(x * 8.7, y * 8.7, z * 8.7) * 0.08;
const LAYERS = ["#6B4A2C", "#8A6238", "#A0764A", "#7B6A58", "#5D5750", "#6E4436", "#4A3B3A", "#3A3034", "#2E2A33"];

/** The shaft: rough rock all round, cut open towards the camera; its layers have the colours of earth, sandstone, granite, and dark deep rock */
function Shaft() {
  const geo = useMemo(() => {
    const A = 150, H = 420, pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [], c = new THREE.Color(), d = new THREE.Color();
    for (let j = 0; j <= H; j++) for (let i = 0; i <= A; i++) {
      const y = 1.2 - (j / H) * (DEEP + 7), a = Math.PI * (0.94 + 1.12 * (i / A)), n = many(Math.cos(a) * 3 + 9, y * 1.1, Math.sin(a) * 3 + 9), ledge = Math.abs(((y * 0.9 + n * 1.6) % 1) + (y < 0 ? 1 : 0) - 0.5);
      const r = 3.1 + (n - 0.5) * 2.1 + (ledge - 0.25) * 0.5;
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

/** The rope: from the edge above through both hands, its end hangs free */
function Rope({ hand, low, y, t }: { hand: V3; low: V3; y: number; t: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const curve = new THREE.CatmullRomCurve3([[0.1, 14, 0.05], [hand[0] + 0.01, hand[1] + 1.2, hand[2]], hand, low, [low[0] - 0.05, y - 0.5, low[2] - 0.1], [0.08 + 0.06 * Math.sin(t * 2.4), y - 2.4, 0.1 + 0.05 * Math.cos(t * 2)]].map((p) => new THREE.Vector3(...(p as V3))));
  const geo = new THREE.TubeGeometry(curve, 120, 0.014, 8, false);
  useLayoutEffect(() => { const m = ref.current; if (m) { m.geometry.dispose(); m.geometry = geo; } });
  return <mesh ref={ref} castShadow frustumCulled={false}><meshStandardMaterial color="#D9C79C" roughness={0.9} /></mesh>;
}

export default function GoesDown({ t, dur, tall }: OwnProps) {
  const land = Math.min(dur - 1.9, 7.3), gone = (x: number) => (DEEP - 0.2) * ease(x, 0.2, land), y = -gone(t), down = ease(t, land - 0.25, land + 0.1), kneel = ease(t, land + 0.35, land + 1.15);
  const sway = Math.sin(t * 1.3) * 0.12 * (1 - down), feet: V3 = [sway, y, 0.25], rot = track(t, [[0, Math.PI * 0.78], [land - 1, Math.PI * 1.2], [dur, Math.PI * 1.1]]);
  const up: V3 = [sway + Math.sin(rot) * 0.3, y + 1.78, 0.25 + Math.cos(rot) * 0.3], low: V3 = [sway + Math.sin(rot) * 0.24, y + 1.12, 0.25 + Math.cos(rot) * 0.24];
  const stone: V3 = [-0.62, -DEEP + 0.28, 0.1], floor = -DEEP + 0.2;
  const cam = { fov: 36, tall, pos: [track(t, [[0, 1.6], [3, -1.3], [land, 1.1], [dur, 0.7]]), y + track(t, [[0, 3.6], [1.6, 1.9], [land - 1.2, 0.5], [land, 1.0], [dur, 1.3]]), track(t, [[0, 6.6], [2, 5.4], [land, 4.9], [dur, 3.5]])] as V3,
    look: [track(t, [[0, 0], [land, 0], [dur, -0.25]]), y + track(t, [[0, 0.4], [2, 0.75], [land, 0.85], [dur, 0.7]]), 0] as V3 };
  const label = onScreen(cam, tall ? -0.42 : -0.6, tall ? 0.7 : 0.62);
  return (
    <>
      <Atmosphere bg={shade(t, [[0, "#9FB9CC"], [1.3, "#8AA2B4"], [3, "#0B0A0C"]])} haze="#3A2C22" hazeK={0.2} fogNear={7} fogFar={26} env={0.16} bloom={0.4} threshold={0.8} exposure={1.15} />
      <Cam t={t} {...cam} shake={0.5} />
      <hemisphereLight args={["#BFD3E8", "#3A2A20", 0.2 + 0.9 * (1 - ease(t, 0.3, 3))]} />
      <KeyLight pos={[-3, y + 9, 5]} target={[0, y, 0]} color="#FFE9CC" intensity={0.9 + 2.2 * (1 - ease(t, 0.3, 3))} span={6} far={22} />
      <pointLight position={[2.4, y + 2.2, 2.6]} color="#FFCF98" intensity={9} distance={9} />
      <Shaft />
      <mesh position={[0, floor - 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[6, 60]} /><meshStandardMaterial color="#3B3230" roughness={1} /></mesh>
      <Many count={70} place={(i, o) => { const a = rnd(`a${i}`, 0, 6.28), r = 1.1 + 2.4 * rnd(`r${i}`); o.position.set(Math.cos(a) * r, floor + 0.02, Math.sin(a) * r * 0.9); o.rotation.set(i, i * 2, i * 3); const k = rnd(`k${i}`, 0.06, 0.3); o.scale.set(k, k * 0.7, k); }} tint={(i, c) => c.set(i % 3 ? "#4A3F3B" : "#5E4D42")}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial roughness={0.95} flatShading /></Many>
      <group position={[stone[0], stone[1] + 0.05, stone[2]]}>
        {[0, 1, 2, 3, 4].map((i) => <mesh key={i} position={[(i - 2) * 0.07, 0.07 - Math.abs(i - 2) * 0.03, (i % 2) * 0.07]} rotation={[0.3 * (i % 2), i, (i - 2) * -0.28]} scale={[0.055, 0.2 - Math.abs(i - 2) * 0.045, 0.055]} castShadow><octahedronGeometry args={[1, 0]} /><meshPhysicalMaterial color="#3E8FC0" emissive="#1F7FD0" emissiveIntensity={0.9 + 0.35 * Math.sin(t * 3)} roughness={0.12} metalness={0.1} flatShading /></mesh>)}
        <pointLight position={[0, 0.5, 0.2]} color="#6DC4FF" intensity={7 * ease(t, land - 2, land + 0.6)} distance={6} />
        <Glow pos={[0, 0.1, 0.1]} size={1.7} color="#3FA4FF" k={0.4 * ease(t, land - 2, land + 0.6)} />
      </group>
      <Rope hand={mixed(up, [0.12, floor + 2.3, 0.1], down)} low={mixed(low, [0.14, floor + 1.2, 0.1], down)} y={mix(y, floor + 0.9, down)} t={t} />
      <Hero pos={[feet[0], Math.max(floor, y), feet[2]]} rot={rot + kneel * 0.45} t={t} act={{ rope: 1 - down, crouch: down * (1 - kneel) * 0.5, stand: down * (1 - kneel) * 0.5, kneel }} way={gone(t)} wear={WEAR}
        hands={down < 0.5 ? [up, low] : [null, [stone[0] + 0.12, stone[1] + 0.3, stone[2] + 0.05]]} hold={down < 0.5 ? 1 - down * 2 : ease(t, land + 0.8, land + 1.35)} nod={kneel * 0.15} lamp={ease(t, 0.8, 1.6)} reach={13} />
      <Dust t={t} count={220} box={[7, 9, 6]} center={[0, y + 1, 0]} color="#FFE2B8" size={0.022} rise={0.35} />
      <Counter text={String(Math.round((gone(t) / (DEEP - 0.2)) * 400))} small="km" pos={label.pos} h={label.unit * 0.15} k={ease(t, 0.3, 0.7)} />
      <Exit pos={stone} w={0.5} h={0.5} />
    </>
  );
}
const mixed = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
