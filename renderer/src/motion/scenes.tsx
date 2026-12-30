// 3D concept scenes: ہر ایک ایک خیال دکھاتا ہے، اور اس کی چیزیں اسی لمحے آتی ہیں جب آواز میں وہ لفظ بولا جاتا ہے۔
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Atmosphere, Beam, Cam, Dust, Floor, Glow, KeyLight, Label, Many, PALETTE, Text3D, clamp01, ease, mix, rnd, settle, shade, track, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";
import { Cracks } from "./crowd";
import { block, sand } from "./sun";
import { BRASS, BenchTools, Plant, Study, garden, planks, plaster } from "./heritage";

const std = (color: string, rough = 0.5, metal = 0.2) => <meshStandardMaterial color={color} roughness={rough} metalness={metal} />;
const last = <T,>(a: T[]) => a[a.length - 1];

// ================================================================ 1. history: ایجادات کی راہ، آخر میں بڑا سال

function Fire({ t, k }: { t: number; k: number }) {
  const hot = new THREE.Color("#FF4A0A").multiplyScalar(1.25 * k + 0.02);
  const core = new THREE.Color("#FFA62B").multiplyScalar(1.5 * k + 0.02);
  return (
    <group>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, (i * Math.PI) / 4]} castShadow>
          <cylinderGeometry args={[0.09, 0.11, 1.2, 9]} />{std("#3B2417", 0.95, 0)}
        </mesh>
      ))}
      {Array.from({ length: 46 }, (_, i) => {
        const a = i * 2.4;
        const r = 0.42 * rnd(`fr${i}`);
        const life = (t * rnd(`fv${i}`, 0.9, 1.6) + rnd(`fl${i}`)) % 1;
        const s = (1 - life) * rnd(`fs${i}`, 0.5, 1) * (0.4 + k * 0.7);
        return (
          <mesh key={i} position={[Math.cos(a) * r * (1 - life * 0.85) + Math.sin(t * 5 + i) * 0.05 * life, 0.18 + life * 1.5 * (1 - r), Math.sin(a) * r * (1 - life * 0.85)]}
            scale={[s * 0.17, s * 0.5, s * 0.17]}>
            <coneGeometry args={[1, 2, 9]} />
            <meshBasicMaterial color={r < 0.2 ? core : hot} transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        );
      })}
    </group>
  );
}

function Wheel({ t }: { t: number }) {
  return (
    <group position={[0, 0.95, 0]} rotation={[0, 0.5, t * 0.8]}>
      <mesh castShadow><torusGeometry args={[0.82, 0.12, 14, 44]} />{std("#7A4E2B", 0.7, 0.05)}</mesh>
      <mesh castShadow><torusGeometry args={[0.93, 0.035, 8, 44]} />{std("#55585F", 0.35, 0.9)}</mesh>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} rotation={[0, 0, (i * Math.PI) / 8]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 1.6, 8]} />{std("#8A5A33", 0.7, 0.05)}
        </mesh>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.18, 0.18, 0.34, 18]} />{std("#4A3020", 0.6, 0.1)}</mesh>
    </group>
  );
}

function Press({ t, k }: { t: number; k: number }) {
  const down = k * (0.5 + 0.5 * Math.sin(t * 3)) * 0.22;
  return (
    <group>
      {[-0.7, 0.7].map((x) => (
        <mesh key={x} position={[x, 1.05, 0]} castShadow><boxGeometry args={[0.17, 2.1, 0.26]} />{std("#5B3A22", 0.7, 0.05)}</mesh>
      ))}
      <mesh position={[0, 2.0, 0]} castShadow><boxGeometry args={[1.75, 0.22, 0.34]} />{std("#6B4529", 0.7, 0.05)}</mesh>
      <mesh position={[0, 0.5, 0]} castShadow><boxGeometry args={[1.5, 0.2, 1]} />{std("#5B3A22", 0.7, 0.05)}</mesh>
      <mesh position={[0, 0.62, 0.1]}><boxGeometry args={[0.9, 0.03, 0.8]} />{std(PALETTE.bone, 0.9, 0)}</mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[i % 2 ? 0.05 : -0.02, 0.64, -0.12 + i * 0.1]}><boxGeometry args={[0.66 - (i % 2) * 0.12, 0.012, 0.035]} />{std("#1b1b1b", 1, 0)}</mesh>
      ))}
      <mesh position={[0, 1.5 - down, 0]} castShadow><cylinderGeometry args={[0.1, 0.1, 1.0, 14]} />{std("#9A9DA5", 0.3, 0.95)}</mesh>
      <mesh position={[0, 1.02 - down, 0]} castShadow><boxGeometry args={[1.05, 0.14, 0.8]} />{std("#3E2818", 0.6, 0.1)}</mesh>
      <mesh position={[0, 1.6 - down, 0.1]} rotation={[0, t * 0.5, Math.PI / 2]} castShadow><cylinderGeometry args={[0.04, 0.04, 1.2, 10]} />{std("#7A4E2B", 0.6, 0.1)}</mesh>
    </group>
  );
}

export function Engine({ t, k, smoke = true }: { t: number; k: number; smoke?: boolean }) {
  return (
    <group rotation={[0, 0.55, 0]} position={[0, 0.05, 0]}>
      <mesh position={[0.15, 0.95, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.4, 0.4, 1.6, 26]} />{std("#20242C", 0.3, 0.85)}</mesh>
      {[-0.45, 0.05, 0.55].map((x) => (
        <mesh key={x} position={[x + 0.1, 0.95, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.405, 0.022, 8, 30]} />{std("#C98F3A", 0.25, 1)}</mesh>
      ))}
      <mesh position={[-0.85, 1.12, 0]} castShadow><boxGeometry args={[0.65, 1.05, 0.9]} />{std("#5E1F1B", 0.45, 0.4)}</mesh>
      <mesh position={[-0.85, 1.7, 0]} castShadow><boxGeometry args={[0.8, 0.08, 1.05]} />{std("#20242C", 0.4, 0.7)}</mesh>
      <mesh position={[-0.85, 1.3, 0.46]}><boxGeometry args={[0.34, 0.3, 0.02]} /><meshBasicMaterial color={new THREE.Color("#FFC25A").multiplyScalar(0.1 + 2 * k)} /></mesh>
      <mesh position={[0.65, 1.5, 0]} castShadow><cylinderGeometry args={[0.15, 0.1, 0.55, 18]} />{std("#20242C", 0.35, 0.85)}</mesh>
      {[-0.85, -0.2, 0.3, 0.75].map((x, i) => [-0.42, 0.42].map((z) => (
        <group key={`${x}${z}`} position={[x, i ? 0.33 : 0.4, z]} rotation={[0, 0, -t * 2.4]}>
          <mesh castShadow><torusGeometry args={[i ? 0.25 : 0.32, 0.045, 10, 28]} />{std("#8E2A22", 0.4, 0.6)}</mesh>
          {[0, 1, 2].map((s) => <mesh key={s} rotation={[0, 0, (s * Math.PI) / 3]}><boxGeometry args={[i ? 0.46 : 0.6, 0.035, 0.035]} />{std("#C98F3A", 0.3, 0.9)}</mesh>)}
        </group>
      )))}
      {smoke && Array.from({ length: 9 }, (_, i) => {
        const life = (t * 0.55 + i / 9) % 1;
        return (
          <mesh key={i} position={[0.65 - life * 0.9, 1.85 + life * 1.5, Math.sin(i * 3) * 0.15 * life]} scale={0.12 + life * 0.38}>
            <sphereGeometry args={[1, 14, 10]} />
            <meshStandardMaterial color="#B9B4AA" transparent opacity={0.34 * (1 - life) * k} depthWrite={false} roughness={1} />
          </mesh>
        );
      })}
    </group>
  );
}

function Bulb({ t, k }: { t: number; k: number }) {
  const on = k * (0.93 + 0.07 * Math.sin(t * 40));
  return (
    <group position={[0, 1.25, 0]}>
      <mesh><sphereGeometry args={[0.62, 34, 24]} />
        <meshPhysicalMaterial color="#FFF3D6" transparent opacity={0.22} roughness={0.05} metalness={0} emissive="#FFC76A" emissiveIntensity={on * 0.5} depthWrite={false} /></mesh>
      <mesh position={[0, -0.72, 0]} castShadow><cylinderGeometry args={[0.24, 0.2, 0.46, 22]} />{std("#B08D4A", 0.3, 0.95)}</mesh>
      {[0, 1, 2].map((i) => <mesh key={i} position={[0, -0.6 - i * 0.12, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.235, 0.022, 8, 26]} />{std("#7A602F", 0.3, 1)}</mesh>)}
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.19, 0.018, 8, 30]} /><meshBasicMaterial color={new THREE.Color("#FFD98A").multiplyScalar(0.15 + on * 7)} /></mesh>
      {[-0.17, 0.17].map((x) => <mesh key={x} position={[x, -0.24, 0]}><cylinderGeometry args={[0.012, 0.012, 0.52, 6]} />{std("#888", 0.3, 1)}</mesh>)}
      <Glow pos={[0, 0, 0]} size={5} color="#FFB95A" k={on * 0.55} />
    </group>
  );
}

function Globe({ t, k }: { t: number; k: number }) {
  const line = new THREE.Color("#FFCB7A").multiplyScalar(0.12 + k * 0.95);
  return (
    <group position={[0, 1.15, 0]} rotation={[0.35, t * 0.5, 0]}>
      <mesh castShadow><sphereGeometry args={[0.8, 34, 24]} />{std("#4A3018", 0.35, 0.55)}</mesh>
      {[-0.5, 0, 0.5].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[Math.sqrt(0.66 - y * y), 0.009, 6, 60]} /><meshBasicMaterial color={line} /></mesh>)}
      {[0, 1, 2, 3].map((i) => <mesh key={i} rotation={[0, (i * Math.PI) / 4, 0]}><torusGeometry args={[0.815, 0.009, 6, 60]} /><meshBasicMaterial color={line} /></mesh>)}
      {Array.from({ length: 9 }, (_, i) => {
        const p = (s: string): V3 => {
          const a = rnd(`ga${i}${s}`, 0, 6.28);
          const y = rnd(`gy${i}${s}`, -0.7, 0.7);
          const r = Math.sqrt(1 - y * y) * 0.82;
          return [Math.cos(a) * r, y * 0.82, Math.sin(a) * r];
        };
        return <Beam key={i} from={p("a")} to={p("b")} lift={0.75} width={0.012} color={["#4FB8FF", "#3FE0A0", "#FFB32E"][i % 3]} heat={1.5} k={clamp01(k * 2 - i * 0.12)} />;
      })}
    </group>
  );
}

function Slab({ k }: { k: number }) {
  return (
    <mesh position={[0, 1.2, 0]} rotation={[0, 0.4, 0]} castShadow>
      <octahedronGeometry args={[0.8, 0]} />
      <meshStandardMaterial color="#39465E" metalness={0.8} roughness={0.2} emissive={PALETTE.gold} emissiveIntensity={k * 0.4} />
    </mesh>
  );
}

const RELICS: [RegExp, React.FC<{ t: number; k: number }>][] = [
  [/fire|\baag\b|آگ/i, Fire], [/wheel|pahi?ya|پہی/i, Wheel], [/print|press|book|chh?a+p|kitab|چھاپ|کتاب/i, Press],
  [/steam|train|engine|factory|bhaap|بھاپ|انجن|ریل/i, Engine], [/electric|light|bulb|bijli|بجلی|بلب/i, Bulb],
  [/internet|web|computer|phone|انٹرنیٹ|کمپیوٹر/i, Globe],
];

export function History({ t, dur, items, text, font, tall }: SceneProps) {
  const stops = items.length > 1 ? items.slice(0, -1) : items;
  const end = last(items);
  const GAP = 7.5;
  const zOf = (i: number) => -i * GAP;
  const xOf = (i: number) => (i % 2 ? 1 : -1) * (tall ? 1.15 : 2.1);
  const yearZ = zOf(stops.length) - 26;
  const near = tall ? 7.4 : 6.5;
  const leave = Math.max(last(stops).at + 0.4, end.at - 0.8);
  // کیمرہ ہر چیز کے سامنے عین اسی وقت پہنچے جب اس کا نام بولا جائے
  const zKeys: [number, number][] = [[-0.6, near + 2.2], ...stops.map((s, i): [number, number] => [s.at + 0.15, zOf(i) + near]),
    // آخری چیز پر ٹھہریں، پھر تیزی سے سال کی طرف: بیچ میں خالی راستہ نظر نہ آئے
    [leave, zOf(stops.length - 1) + near - 0.8], [Math.max(end.at + 0.1, leave + 0.6), yearZ + 21], [dur + 1, yearZ + 14.5]];
  const z = track(t, zKeys, 0.4);
  const lookX = track(t, [[-0.6, xOf(0) * 0.7], ...stops.map((s, i): [number, number] => [s.at + 0.15, xOf(i) * 0.72]), [leave, xOf(stops.length - 1) * 0.72], [leave + 0.6, 0]], 0.45);
  const rise = settle(t, end.at - 0.7, 0.9);
  const [stone, ground] = useMemo(() => [block(), sand()], []);
  // آخری لفظ جتنا لمبا ہو اتنا چھوٹا: پورا فریم میں آئے
  const word = text || end.label;
  const big = tall ? Math.min(6.4, 22 / Math.max(3.4, word.length * 0.86)) : Math.min(10.5, 62 / Math.max(5.8, word.length * 0.8));
  const slabs = Math.ceil((Math.abs(yearZ) + 6) / 1.25);
  const far = ease(t, leave, end.at + 0.1); // آخر میں نظر سال پر ٹک جائے
  return (
    <>
      <Atmosphere bg="#120B14" haze={shade(t, [[0, "#B0643A"], [end.at - 0.4, "#A32A22"]], 0.8)} hazeK={0.55} fogNear={12} fogFar={60} env={0.32} bloom={0.5} threshold={1} skyTint="#D98F6A" skyGain={0.85} />
      <Cam pos={[lookX * 0.22, mix(1.75, 2.1, ease(t, leave, end.at)), z]} look={[lookX, mix(1.55, tall ? 5 : 4.1, far), mix(z - 6, yearZ, far)]} t={t} tall={tall} fov={42} />
      <Exit pos={[0, tall ? 5 : 4.1, yearZ + 0.6]} w={5} h={7} />
      <ambientLight intensity={0.12} color="#8FA8D8" />
      <KeyLight pos={[6, 12, z + 2]} target={[0, 0, z - 6]} color="#FFC79A" intensity={1.3} span={14} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, yearZ / 2]} receiveShadow><planeGeometry args={[150, 150]} /><meshStandardMaterial map={ground} color="#D9B79C" roughness={1} /></mesh>
      {/* پتھروں کی پرانی راہ، ریت میں آدھی دبی */}
      <Many count={slabs * 2} place={(i, o) => {
        o.position.set((i % 2 ? 0.52 : -0.52) * (tall ? 0.7 : 1) + rnd(`px${i}`, -0.07, 0.07), -0.03, near - 1 - Math.floor(i / 2) * 1.25 + rnd(`pz${i}`, -0.08, 0.08));
        o.rotation.set(rnd(`pa${i}`, -0.03, 0.03), rnd(`pr${i}`, -0.12, 0.12), rnd(`pb${i}`, -0.03, 0.03));
        o.scale.set(tall ? 0.66 : 0.95, 0.16, 1.08);
      }} tint={(i, c) => c.set(["#8E6A50", "#7C5A44", "#A07A5C"][i % 3])}>
        <primitive object={stone} attach="geometry" /><meshStandardMaterial roughness={0.95} />
      </Many>
      {stops.map((s, i) => {
        // پہلی چیز شروع سے زندہ ہو: پہلا فریم کبھی اندھیرا نہ لگے
        const k = Math.max(ease(t, s.at - 0.35, s.at + 0.15), i ? 0 : 0.8 * ease(t, -0.6, 0.1));
        const said = ease(t, s.at - 0.35, s.at + 0.15);
        const next = items[i + 1]?.at ?? 99;
        const Relic = RELICS.find(([re]) => re.test(s.label))?.[1] ?? Slab;
        return (
          <group key={i} position={[xOf(i), 0, zOf(i)]}>
            <mesh geometry={stone} position={[0, 0.17, 0]} rotation={[0, rnd(`sr${i}`, -0.12, 0.12), 0]} scale={[2.75, 0.42, 2.4]} castShadow receiveShadow>{std("#8A6750", 0.95, 0)}</mesh>
            <mesh geometry={stone} position={[0, 0.46, 0]} rotation={[0, rnd(`st${i}`, -0.1, 0.1), 0]} scale={[2.3, 0.34, 2]} castShadow receiveShadow>{std("#A98466", 0.95, 0)}</mesh>
            <group position={[0, 0.6, 0]} scale={0.94 + 0.06 * settle(t, s.at - 0.3, 0.6)}><Relic t={t} k={k} /></group>
            <spotLight position={[0, 7, 2.5]} angle={0.5} penumbra={0.8} intensity={k * 130} color="#FFD9A6" distance={14} />
            <pointLight position={[xOf(i) > 0 ? -1.8 : 1.8, 1.8, 1.8]} intensity={k * 7} color={i === 5 ? PALETTE.ice : "#FFB870"} distance={7} />
            <Label text={s.label} font={font} pos={[0, 2.95, 0]} h={0.42} color="#FFE7C2" k={said * (1 - ease(t, next - 0.2, next + 0.1))} face plate />
          </group>
        );
      })}
      {/* آخری سال: زمین سے اٹھتا ہوا */}
      <group position={[0, mix(-9, 0, rise), yearZ]}>
        <Text3D text={word} font={font} pos={[0, tall ? 6 : 4.7, 0]} h={big} depth={1.8} front="#FF9526" side="#7A3A12" heat={1.25} />
        <Cracks text={word} font={font} pos={[0, tall ? 6 : 4.7, 0.03]} h={big} t={t - end.at - 0.45} />
      </group>
      <Glow pos={[0, 4.6, yearZ - 3]} size={42} color="#FF6A22" k={0.42 * clamp01(rise)} />
      <pointLight position={[0, 5, yearZ + 6]} intensity={420 * clamp01(rise)} color="#FF8A3A" distance={40} />
      <Dust t={t} count={320} box={[16, 8, 90]} center={[0, 3.5, yearZ / 2]} color="#FFC98A" size={0.035} />
      <Dust t={t} count={180} box={[26, 14, 14]} center={[0, 6, yearZ + 4]} color="#FF7A2A" size={0.06 * clamp01(rise) + 0.001} rise={1.4} />
    </>
  );
}

/** مینار کی ایک منزل کی کھڑکیاں (کچھ جلی، کچھ بجھی) */
function windowTexture(seed: number) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#04070D";
  g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 16; i++) {
    const r = rnd(`w${seed}-${i}`);
    g.fillStyle = r > 0.72 ? "#FFC978" : r > 0.3 ? "#7FC4F2" : "#142236";
    g.globalAlpha = 0.45 + 0.55 * rnd(`wa${seed}-${i}`);
    g.fillRect(i * 32 + 5, 10, 22, 44);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ================================================================ 2. compare: چھوٹا بمقابلہ دیو قامت

export function Compare({ t, dur, items, font, tall }: SceneProps) {
  const [a, b] = [items[0], items[1] ?? items[0]];
  const x = tall ? 1.8 : 3.7;
  const up = ease(t, b.at - 0.35, Math.max(b.at + 1.6, Math.min(dur - 0.2, b.at + 2.4)));
  const H = 21;
  const small = settle(t, 0, 0.8);
  const camY = mix(1.7, 2.3, up);
  const FLOORS = 34;
  const facade = useMemo(() => [0, 1, 2, 3, 4].map(windowTexture), []);
  return (
    <>
      <Atmosphere bg="#14101C" haze="#B5703C" hazeK={0.5} fogNear={16} fogFar={66} env={0.3} bloom={0.45} threshold={1} />
      <Cam pos={[mix(-x * 0.55, 0.2, ease(t, a.at, b.at + 0.8)), camY, mix(tall ? 9.5 : 8.2, tall ? 17 : 15.5, up)]}
        look={[mix(-x * 0.9, x * 0.25, up), mix(1.3, tall ? 5.6 : 4.3, up), 0]} t={t} tall={tall} fov={44} />
      <Exit pos={[x, 5, 0]} w={3} h={5} />
      <ambientLight intensity={0.2} color="#90A6D0" />
      <KeyLight pos={[-7, 12, 9]} color="#FFD6A8" intensity={1.5} span={20} />
      <Study t={t} z={-16} scale={2.6} />
      {/* صنعتی انقلاب: کارخانہ */}
      <group position={[-x, 0, 0]} scale={small}>
        <mesh position={[0, 0.65, 0]} castShadow receiveShadow><boxGeometry args={[2.5, 1.3, 1.7]} />{std("#6B3528", 0.9, 0)}</mesh>
        {[-0.83, 0, 0.83].map((sx) => (
          <mesh key={sx} position={[sx, 1.46, 0]} rotation={[0, 0, 0.42]} castShadow><boxGeometry args={[0.86, 0.09, 1.76]} />{std("#33302F", 0.7, 0.4)}</mesh>
        ))}
        {[-0.85, -0.3, 0.3, 0.85].map((wx) => [0.45, 0.95].map((wy) => (
          <mesh key={`${wx}${wy}`} position={[wx, wy, 0.86]}><planeGeometry args={[0.32, 0.3]} /><meshBasicMaterial color={new THREE.Color("#FFB04A").multiplyScalar(1.1 + 0.35 * Math.sin(t * 3 + wx * 9 + wy))} /></mesh>
        )))}
        {[0.75, 1.15].map((cx, j) => (
          <group key={cx} position={[cx, 0, -0.45]}>
            <mesh position={[0, 1.5, 0]} castShadow><cylinderGeometry args={[0.12, 0.17, 3, 16]} />{std("#7A4031", 0.9, 0)}</mesh>
            {Array.from({ length: 10 }, (_, i) => {
              const life = (t * 0.3 + i / 10 + j * 0.05) % 1;
              return (
                <mesh key={i} position={[life * 1.4, 3.05 + life * 2.4, 0]} scale={0.13 + life * 0.55}><sphereGeometry args={[1, 12, 10]} />
                  <meshStandardMaterial color="#6E6A68" transparent opacity={0.3 * (1 - life)} depthWrite={false} roughness={1} /></mesh>
              );
            })}
          </group>
        ))}
        <Label text={a.label} font={font} pos={[-0.75, 2.65, 0.9]} h={0.5} color="#FFD9A6" k={ease(t, a.at - 0.2, a.at + 0.3)} face />
      </group>
      {/* AI کا مینار: منزل بہ منزل اوپر، فریم سے باہر تک */}
      <group position={[x, 0, -1]}>
        {Array.from({ length: FLOORS }, (_, i) => {
          const y = (i + 0.5) * (H / FLOORS);
          const k = settle(up * H - y + 0.8, 0, 0.9);
          if (k <= 0) return null;
          const w = 2.5 - i * 0.022;
          return (
            <group key={i} position={[0, y, 0]} rotation={[0, i * 0.045 + t * 0.05, 0]} scale={[k, 1, k]}>
              <mesh castShadow><boxGeometry args={[w, H / FLOORS - 0.09, w]} /><meshStandardMaterial color="#2A3A58" metalness={0.7} roughness={0.25} emissive="#FFFFFF" emissiveMap={facade[i % 5]} emissiveIntensity={1.15} /></mesh>
              <mesh position={[0, H / FLOORS / 2 - 0.045, 0]}><boxGeometry args={[w * 0.985, 0.05, w * 0.985]} />
                <meshBasicMaterial color={new THREE.Color(i % 7 === 0 ? PALETTE.gold : PALETTE.ice).multiplyScalar(0.7 + 1.1 * Math.max(0, Math.sin(t * 4 - i * 0.5)))} /></mesh>
            </group>
          );
        })}
        <pointLight position={[-1.8, 3, 3]} intensity={60 * up} color={PALETTE.ice} distance={14} />
        <Glow pos={[0, up * H, 0]} size={9} color={PALETTE.ice} k={0.45 * up * (1 - ease(t, dur - 0.4, dur))} />
        <Label text={b.label} font={font} pos={[tall ? -2.9 : -4.3, tall ? 8.2 : 5.9, 1]} h={tall ? 0.62 : 0.95} color="#D7F1FF" k={ease(t, b.at + 0.4, b.at + 0.9)} face />
      </group>
      <Dust t={t} box={[24, 14, 18]} center={[0, 6, 0]} color="#BFE4FF" size={0.035} />
    </>
  );
}

// ================================================================ 4. generations: مشین اپنے سے بہتر مشین بناتی ہے

function Robot({ t, k, gen, build, hot }: { t: number; k: number; gen: number; build: number; hot: string }) {
  // ہر حصہ الگ سے اڑ کر آتا اور جڑتا ہے
  const part = (i: number, home: V3): { position: V3; scale: number } => {
    const p = settle(k * 1.35, i * 0.09, 0.42);
    const from: V3 = [home[0] + rnd(`px${gen}${i}`, -2.4, 1), home[1] + rnd(`py${gen}${i}`, 0.6, 2.6), home[2] + rnd(`pz${gen}${i}`, -1.6, 1.6)];
    return { position: [mix(from[0], home[0], p), mix(from[1], home[1], p), mix(from[2], home[2], p)], scale: clamp01(p * 1.6) };
  };
  // ہر نسل بہتر مادّے کی: لکڑی، تانبا، پیتل، سیاہ steel
  const skin = [["#A06A3A", 0.55, 0.02], ["#B4673F", 0.32, 0.88], ["#C99A4B", 0.24, 0.94], ["#30343C", 0.16, 0.95]] as const;
  const [body, rough, metal] = skin[Math.min(3, gen)];
  const joint = gen === 0 ? "#5B3719" : gen === 3 ? BRASS : "#3A2A20";
  const glow = new THREE.Color(hot).multiplyScalar(1.2 + gen * 0.5 + 0.3 * Math.sin(t * 5 + gen));
  const reach = build * (0.7 + 0.12 * Math.sin(t * 9));
  return (
    <group>
      {[-0.24, 0.24].map((x, i) => (
        <group key={x} {...part(i, [x, 0.36, 0])}>
          <mesh castShadow><capsuleGeometry args={[0.1, 0.42, 6, 14]} />{std(body, rough, metal)}</mesh>
          <mesh position={[0, -0.3, 0.06]} castShadow><boxGeometry args={[0.22, 0.12, 0.36]} />{std(joint, 0.45, gen ? 0.8 : 0.05)}</mesh>
        </group>
      ))}
      <group {...part(2, [0, 1.02, 0])}>
        <mesh castShadow scale={[1.15, 1, 0.8]}><capsuleGeometry args={[0.32, 0.42, 8, 22]} />{std(body, rough, metal)}</mesh>
        <mesh position={[0, 0.08, 0.27]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.11, 0.11, 0.04, 26]} /><meshBasicMaterial color={glow} /></mesh>
        {gen > 0 && Array.from({ length: gen + 1 }, (_, i) => <mesh key={i} position={[0, -0.12 - i * 0.075, 0.262]}><boxGeometry args={[0.28 - i * 0.03, 0.02, 0.02]} /><meshBasicMaterial color={glow} /></mesh>)}
      </group>
      {[-1, 1].map((s, i) => (
        <group key={s} {...part(3 + i, [s * 0.5, 1.28, 0])}>
          <mesh castShadow><sphereGeometry args={[0.13, 20, 16]} />{std(joint, 0.4, gen ? 0.85 : 0.05)}</mesh>
          <group rotation={s > 0 ? [0, 0, reach * 1.35 + 0.12] : [-0.12, 0, -0.12]}>
            <mesh position={[0, -0.3, 0]} castShadow><capsuleGeometry args={[0.075, 0.42, 6, 12]} />{std(body, rough, metal)}</mesh>
            <mesh position={[0, -0.6, 0]} castShadow><sphereGeometry args={[0.095, 16, 12]} />{std(joint, 0.4, gen ? 0.85 : 0.05)}</mesh>
            {s > 0 && reach > 0.05 && (
              <group position={[0, -0.66, 0]} rotation={[0, 0, -0.35]} scale={clamp01(build * 2)}>
                <mesh position={[0.2, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.022, 0.028, 0.52, 10]} />{std("#9A6335", 0.5, 0.02)}</mesh>
                <mesh position={[0.45, 0, 0]} castShadow><boxGeometry args={[0.11, 0.26, 0.11]} />{std("#5D6066", 0.4, 0.9)}</mesh>
              </group>
            )}
          </group>
        </group>
      ))}
      <group {...part(5, [0, 1.72, 0])} rotation={[0, build * 0.6 + Math.sin(t * 0.9 + gen) * 0.12, 0]}>
        <mesh castShadow scale={[1.08, 0.86, 0.95]}><sphereGeometry args={[0.27, 30, 22]} />{std(body, rough, metal)}</mesh>
        <mesh position={[0, 0, 0.13]} scale={[1.1, 0.5, 0.8]}><sphereGeometry args={[0.18, 26, 18]} />{std("#05070C", 0.06, 0.6)}</mesh>
        {[-0.085, 0.085].map((x) => <mesh key={x} position={[x, 0.01, 0.272]}><sphereGeometry args={[0.026, 12, 10]} /><meshBasicMaterial color={glow} /></mesh>)}
        {gen > 0 && [-1, 1].slice(0, gen).map((s) => (
          <group key={s} position={[s * 0.2 * (gen > 1 ? 1 : 0), 0.2, -0.02]} rotation={[0, 0, gen > 1 ? -s * 0.35 : 0]}>
            <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[0.01, 0.016, 0.24, 8]} />{std("#9AA2B0", 0.3, 0.9)}</mesh>
            <mesh position={[0, 0.24, 0]}><sphereGeometry args={[0.03, 14, 10]} /><meshBasicMaterial color={glow} /></mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

export function Generations({ t, dur, items, font, tall }: SceneProps) {
  const size = (i: number) => 0.85 * Math.pow(1.52, i);
  const x = (i: number) => (i === 0 ? 0 : 2.1 * ((Math.pow(1.52, i) - 1) / 0.52) + 0.35 * i);
  const HOT = [PALETTE.ice, "#7DE3C3", PALETTE.gold, PALETTE.ember];
  const camX = track(t, items.map((s, i): [number, number] => [s.at + 0.3, i ? mix(x(i - 1), x(i), 0.62) : 0]), 0.55);
  const zoom = track(t, items.map((s, i): [number, number] => [s.at + 0.3, size(i)]), 0.55);
  return (
    <>
      <Atmosphere bg="#20160D" haze="#C39A62" hazeK={0.45} fogNear={18} fogFar={70} env={0.6} bloom={0.45} threshold={1} />
      <Cam lift={0.09} pos={[camX - zoom * 0.7, zoom * 1.35, zoom * (tall ? 7.2 : 5.3)]} look={[camX, zoom * 1.12, 0]} t={t} tall={tall} fov={42} />
      <Exit pos={[x(items.length - 1), size(items.length - 1) * 1.15, 0.5]} w={size(items.length - 1) * 1.3} h={size(items.length - 1) * 1.3} />
      <ambientLight intensity={0.42} color="#EAD6B4" />
      <KeyLight pos={[camX - 5, 11 + zoom * 2, 9]} target={[camX, 0, 0]} color="#FFE6CC" intensity={1.7} span={17} />
      <directionalLight position={[camX + 6, 5, -8]} intensity={0.5} color="#FFE9C0" />
      <Study t={t} z={-9} scale={1.5} x={camX * 0.4} />
      <BenchTools x={-1.6} z={1.6} s={0.75} />
      <BenchTools x={camX + zoom * 1.1} z={zoom * 1.5} s={zoom * 0.55} />
      {items.map((s, i) => {
        const next = items[i + 1];
        const made = i === 0 ? 1.2 : clamp01((t - (s.at - 0.35)) / 1.05);
        if (i > 0 && t < s.at - 0.4) return null;
        const build = next ? ease(t, next.at - 0.6, next.at - 0.25) * (1 - ease(t, next.at + 0.7, next.at + 1.1)) : 0;
        const S = size(i);
        const spark = next && build > 0.05;
        return (
          <group key={i}>
            <group position={[x(i), 0, 0]} scale={S}><Robot t={t} k={made} gen={i} build={build} hot={HOT[i % 4]} /></group>
            {i > 0 && made < 1 && <Glow pos={[x(i), S * 1.05, 0.2]} size={S * 3.4 * Math.sin(made * Math.PI)} color={HOT[i % 4]} k={0.75} />}
            <Label text={s.label} font={font} pos={[x(i), 2.52 * S, 0]} h={0.3 * S} color="#FFFFFF" k={ease(made, 0.6, 1)} face plate />
            {spark && Array.from({ length: 26 }, (_, j) => {
              const life = (t * 2.2 + rnd(`sp${i}${j}`)) % 1;
              const a = rnd(`sa${i}${j}`, 0, 6.28);
              const N = size(i + 1);
              return <Glow key={j} pos={[mix(x(i) + S * 0.95, x(i + 1) - N * 0.35, 0.55) + Math.cos(a) * life * N * 0.8, S * 1.25 + Math.sin(a) * life * N * 0.7 - life * life * 0.5, life * N * 0.6]} size={0.17 * S * (1 - life)} color="#FFD27A" k={1} />;
            })}
          </group>
        );
      })}
      <Dust t={t} box={[44, 12, 20]} center={[camX, 5, 0]} color="#FFE6B8" size={0.035} />
      <pointLight position={[camX, 2 * zoom, 2 * zoom]} intensity={8 * zoom * zoom * ease(t, 0, dur)} color="#FFB070" distance={26} />
    </>
  );
}

// ================================================================ 5. compress: سو سال سمٹ کر دس

export function Compress({ t, dur, items, font, tall }: SceneProps) {
  const many = 100;
  const few = 10;
  const b = items[1] ?? items[0];
  const grow = (i: number) => settle(t, 0.05 + i * 0.006, 0.55);
  const k = ease(t, b.at - 0.3, b.at + 0.75);
  const flash = Math.max(0, 1 - Math.abs(t - (b.at + 0.62)) / 0.35);
  const W = tall ? 9 : 19;
  // سمٹنے کے بعد: ہر سال پچھلے سے بڑا (exponential)، اور ایک روشن لکیر اوپر چڑھتی ہے
  const g0 = b.at + 1.1;
  const g1 = Math.max(g0 + 1.2, dur - 1);
  const climb = clamp01((t - g0) / (g1 - g0));
  const gap = tall ? 0.62 : 0.86;
  const slotX = (s: number) => (s - (few - 1) / 2) * gap;
  const tallAt = (s: number) => 0.55 * Math.pow(1.29, s);
  const barH = (s: number) => mix(0.9 + s * 0.24, tallAt(s), ease(climb, (s / few) * 0.82, (s / few) * 0.82 + 0.2));
  const curve = useMemo(() => {
    const step = tall ? 0.62 : 0.86;
    const path = new THREE.CatmullRomCurve3(Array.from({ length: 10 }, (_, s) => new THREE.Vector3((s - 4.5) * step, 0.55 * Math.pow(1.29, s) + 0.4, 0.3)));
    return { path, geo: new THREE.TubeGeometry(path, 120, 0.045, 8, false) };
  }, [tall]);
  const drawn = climb <= 0 ? 0 : ease(climb, -0.1, 1.05);
  useLayoutEffect(() => curve.geo.setDrawRange(0, Math.floor(120 * drawn) * 48));
  const tip = curve.path.getPointAt(clamp01(Math.floor(120 * drawn) / 120));
  const swing = ease(t, g0 - 0.6, dur + 0.3);
  const cold = new THREE.Color("#7D9C86");
  const hot = new THREE.Color("#D98F36");
  return (
    <>
      <Atmosphere bg="#1E150D" haze={shade(t, [[0, "#8FA7A0"], [b.at - 0.2, "#D08A40"]])} hazeK={0.42} fogNear={16} fogFar={58} env={0.36} bloom={0.55} threshold={1} />
      <Cam lift={0.1} pos={[mix(-5.5, 0, ease(t, 0, b.at)) + mix(-4.2 * ease(t, b.at + 0.2, g0 + 0.8), 4.6, swing), mix(4.4, 2.6, k) - swing * 1.1, mix(tall ? 17 : 13.5, tall ? 13 : 10, k) + swing * 1.6]}
        look={[mix(-1.6, 0, ease(t, 0, b.at)), mix(1.9, 2.7, k) + swing * 0.5, 0]} t={t} tall={tall} fov={42} />
      <ambientLight intensity={0.4} color="#EAD6B4" />
      <KeyLight pos={[-6, 13, 9]} color="#FFE8C4" intensity={1.8} span={17} />
      <Study t={t} z={-10} scale={1.6} />
      <Many count={many}
        place={(i, o) => {
          const home = (i / (many - 1) - 0.5) * W;
          const slot = Math.floor(i / (many / few));
          const goal = slotX(slot);
          const local = ease(k, Math.abs(home) / W * 0.4, 0.6 + (Math.abs(home) / W) * 0.8);
          const h = (1.1 + 0.55 * Math.sin(i * 0.33) + rnd(`ch${i}`, 0, 0.5)) * grow(i);
          const H = mix(h, barH(slot), local);
          o.position.set(mix(home, goal, local), Math.max(0.01, H) / 2, mix(rnd(`cz${i}`, -0.5, 0.5), 0, local));
          o.scale.set(mix(0.075, tall ? 0.42 : 0.56, local), Math.max(0.01, H), mix(0.24, 0.56, local));
        }}
        tint={(i, c) => c.copy(cold).lerp(hot, ease(k, 0.35, 1))}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial metalness={0.55} roughness={0.22} />
      </Many>
      <Glow pos={[0, 2, 1]} size={24 * flash} color="#FFB45A" k={flash * 0.85} />
      <pointLight position={[0, 3.5, 4.5]} intensity={26 * k} color="#FF9A3A" distance={20} />
      {Array.from({ length: few }, (_, s) => (
        <Label key={s} text={String(s + 1)} font={font} pos={[slotX(s), 0.3, 0.32]} h={tall ? 0.26 : 0.34} color="#3A1604" k={ease(t, b.at + 0.75 + s * 0.05, b.at + 1.05 + s * 0.05)} />
      ))}
      {drawn > 0 && (
        <>
          <mesh geometry={curve.geo}><meshBasicMaterial color={new THREE.Color("#FFF0C8").multiplyScalar(1.7)} /></mesh>
          <Glow pos={[tip.x, tip.y, tip.z]} size={2.6 + 0.3 * Math.sin(t * 8)} color="#FFD79A" k={1} />
        </>
      )}
      {/* دباتی ہوئی دو دیواریں؛ کام کے بعد ہٹ جاتی ہیں */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * mix(W / 2 + 3.4, gap * 5 + 0.3, k) + s * 9 * ease(t, g0 - 0.3, g0 + 1), 2.1, 0]} castShadow>
          <boxGeometry args={[0.22, 4.2, 2.6]} /><meshPhysicalMaterial color="#8FC8FF" transparent opacity={0.24} roughness={0.08} metalness={0.1} emissive={PALETTE.ice} emissiveIntensity={0.3} />
        </mesh>
      ))}
      <Dust t={t} box={[28, 10, 16]} center={[0, 4, 0]} color="#CFE6FF" size={0.035} />
    </>
  );
}

// ================================================================ 6. crowd: ایک انسان = دس لاکھ نوکریاں

/** ہجوم کے انسان کے حصے (instancing کے لیے ایک ایک geometry) */
function personShapes() {
  const cap = (r: number, l: number, x: number, y: number, tilt = 0) =>
    new THREE.CapsuleGeometry(r, l, 4, 10).rotateZ(tilt).translate(x, y, 0);
  const legs = mergeGeometries([cap(0.085, 0.68, -0.1, 0.43), cap(0.085, 0.68, 0.1, 0.43)]);
  const torso = new THREE.CapsuleGeometry(0.18, 0.36, 6, 14).scale(1.15, 1, 0.78).translate(0, 1.2, 0);
  const top = mergeGeometries([torso, cap(0.056, 0.44, -0.255, 1.16, -0.1), cap(0.056, 0.44, 0.255, 1.16, 0.1)]);
  const hair = new THREE.SphereGeometry(0.172, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.02, -0.015);
  const back = new THREE.SphereGeometry(0.16, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.74).translate(0, 0.01, -0.035);
  return { legs, top, hair: mergeGeometries([hair, back]), whole: mergeGeometries([legs, top]) };
}

const LOST = 92;
const NEW = 170;

export function Crowd({ t, dur, items, tall }: SceneProps) {
  const [a, b] = [items[0], items[1] ?? items[0]];
  const cols = tall ? 16 : 26;
  const total = 416;
  const rows = total / cols;
  // کون بجھے گا (92) اور کہاں نئے آئیں گے (170: پہلے خالی جگہیں، پھر پیچھے کی قطاریں)
  const order = Array.from({ length: total }, (_, i) => i).sort((p, q) => rnd(`o${p}`) - rnd(`o${q}`));
  const lost = new Map(order.slice(0, LOST).map((id, j) => [id, j / LOST]));
  const spots = [...order.slice(0, LOST), ...Array.from({ length: NEW - LOST }, (_, j) => total + j)];
  const spot = (id: number): [number, number] => {
    const r = Math.floor(id / cols);
    const c = id % cols;
    return [(c - (cols - 1) / 2) * 0.82 + (r % 2) * 0.36 + rnd(`qx${id}`, -0.12, 0.12), (rows / 2 - r) * 0.98 + rnd(`qz${id}`, -0.12, 0.12)];
  };
  const spanA = Math.max(0.7, Math.min(1.5, b.at - a.at - 0.4));
  const spanB = Math.max(0.7, Math.min(1.5, dur - b.at - 0.3));
  const fall = (id: number) => (lost.has(id) ? ease(t, a.at + lost.get(id)! * spanA, a.at + lost.get(id)! * spanA + 0.95) : 0);
  const rise = (j: number) => settle(t, b.at + (j / NEW) * spanB, 0.5);
  const skin = ["#C99A78", "#8D5B3E", "#E0B893", "#6E4630"];
  const cloth = ["#4A5C7E", "#7A4840", "#4C6B58", "#6B5F7D", "#7E6A44", "#59606E"];
  const wide = ease(t, 0, dur);
  const shape = useMemo(() => personShapes(), []);
  const body = (id: number, o: THREE.Object3D, s: number, sink: number, y: number) => {
    const [x, z] = spot(id);
    o.position.set(x, y * s - sink * 2.1 + Math.abs(Math.sin(t * 1.5 + id)) * 0.012, z);
    o.scale.setScalar(Math.max(0.001, s));
    o.rotation.y = rnd(`qr${id}`, -0.4, 0.4);
  };
  const redHot = new THREE.Color(PALETTE.red).multiplyScalar(1.5);
  const goldHot = new THREE.Color(PALETTE.gold).multiplyScalar(1.2);
  return (
    <>
      <Atmosphere bg="#14121C" haze={shade(t, [[0, "#6D7690"], [a.at, "#B0303C"], [b.at, "#D9973F"]])} hazeK={0.6} fogNear={17} fogFar={48} env={0.36} bloom={0.42} threshold={1} />
      <Cam pos={[mix(-3.6, 3, wide), mix(3.1, tall ? 11 : 8.4, wide), mix(tall ? 15 : 12.4, tall ? 23 : 18.5, wide)]}
        look={[mix(-1, 0.4, wide), 0.7, mix(3, -1, wide)]} t={t} tall={tall} fov={38} />
      <ambientLight intensity={0.4} color="#9FB0D8" />
      <KeyLight pos={[-9, 14, 10]} color="#FFE3C2" intensity={2} span={18} />
      <Floor color="#17141A" rough={0.5} />
      {/* موجودہ لوگ: دھڑ اور سر */}
      <Many count={total} place={(i, o) => body(i, o, 1, ease(fall(i), 0.6, 1), 0)} tint={(_, c) => c.set("#1A1D26")}>
        <primitive object={shape.legs} attach="geometry" /><meshStandardMaterial roughness={0.85} />
      </Many>
      <Many count={total} place={(i, o) => body(i, o, 1.03, ease(fall(i), 0.6, 1), 1.655)}
        tint={(i, c) => c.set(["#14100E", "#2A1C14", "#0E0E12", "#4A3426"][Math.floor(rnd(`ch${i}`) * 4)])}>
        <primitive object={shape.hair} attach="geometry" /><meshStandardMaterial roughness={0.95} />
      </Many>
      <Many count={total} place={(i, o) => body(i, o, 1, ease(fall(i), 0.6, 1), 0)}
        tint={(i, c) => { c.set(cloth[Math.floor(rnd(`cc${i}`) * 6)]); c.lerp(redHot, Math.min(1, fall(i) * 5)); }}>
        <primitive object={shape.top} attach="geometry" /><meshStandardMaterial roughness={0.8} />
      </Many>
      <Many count={total} place={(i, o) => body(i, o, 1, ease(fall(i), 0.6, 1), 1.66)}
        tint={(i, c) => { c.set(skin[Math.floor(rnd(`cs${i}`) * 4)]); c.lerp(redHot, Math.min(1, fall(i) * 5)); }}>
        <sphereGeometry args={[0.165, 16, 12]} /><meshStandardMaterial roughness={0.6} />
      </Many>
      {/* نئی نوکریاں: سنہری */}
      <Many count={NEW} place={(j, o) => body(spots[j], o, rise(j), 0, 0)} tint={(_, c) => c.copy(goldHot)}>
        <primitive object={shape.whole} attach="geometry" /><meshStandardMaterial roughness={0.45} metalness={0.3} />
      </Many>
      <Many count={NEW} place={(j, o) => body(spots[j], o, rise(j), 0, 1.66)} tint={(_, c) => c.copy(goldHot)}>
        <sphereGeometry args={[0.165, 16, 12]} /><meshStandardMaterial roughness={0.45} metalness={0.3} />
      </Many>
      <pointLight position={[0, 5, 3]} intensity={70 * ease(t, a.at, a.at + 0.4) * (1 - ease(t, b.at - 0.2, b.at + 0.3))} color={PALETTE.red} distance={20} />
      <pointLight position={[0, 5, 0]} intensity={90 * ease(t, b.at, b.at + 0.8)} color={PALETTE.gold} distance={24} />
      <Dust t={t} box={[30, 8, 24]} center={[0, 4, 0]} color="#FFE0B8" size={0.03} />
    </>
  );
}

// ================================================================ 7. paths: ایک راہ کئی ممکن سالوں میں بٹتی ہے

export function Door({ t, dur, text, font, tall }: SceneProps) {
  const open = ease(t, 0.3, Math.min(dur * 0.6, 3.4));
  const walk = ease(t, 0, dur + 1.5);
  const [floor, wall, plank, view] = useMemo(() => [planks([7, 7]), plaster([4, 1.6]), planks([0.5, 0.9], [112, 66, 34]), garden()], []);
  return (
    <>
      <Atmosphere bg="#15100B" haze="#7D5A34" hazeK={0.3} fogNear={14} fogFar={42} env={0.26} bloom={0.42} threshold={1} />
      <Cam lift={0.05} pos={[mix(-1.5, 0, walk), mix(1.7, 2.4, walk), mix(tall ? 16.5 : 14, tall ? 11.5 : 8.6, walk)]} look={[0, tall ? 4.2 : 4.05, -2]} t={t} tall={tall} fov={40} />
      <Exit pos={[0, 2.9, -2.8]} w={4.1} h={5.8} />
      <ambientLight intensity={0.2} color="#D8BC94" />
      <directionalLight position={[-5, 8, 9]} intensity={0.5} color="#FFDDA8" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[90, 90]} /><meshStandardMaterial map={floor} roughness={0.4} envMapIntensity={0.6} /></mesh>
      {/* پرانی دیوار، لکڑی کی چوکھٹ اور دو کواڑ؛ باہر دھوپ میں نہایا باغ */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 12.2, 6, -3]} receiveShadow><boxGeometry args={[20, 14, 0.6]} /><meshStandardMaterial map={wall} color="#B5A58E" roughness={0.95} /></mesh>
          <mesh position={[s * 2.3, 2.95, -2.75]} castShadow><boxGeometry args={[0.36, 6.1, 0.5]} /><meshStandardMaterial map={plank} color="#9A8068" roughness={0.6} /></mesh>
          <group position={[s * 2.1, 0, -2.7]} rotation={[0, s * open * 1.35, 0]}>
            <mesh position={[-s * 1.05, 2.9, 0]} castShadow><boxGeometry args={[2.08, 5.8, 0.16]} /><meshStandardMaterial map={plank} roughness={0.5} /></mesh>
            {[1.4, 3, 4.6].map((y) => <mesh key={y} position={[-s * 1.05, y, 0.1]}><boxGeometry args={[1.5, 1.05, 0.06]} /><meshStandardMaterial map={plank} color="#C9A27C" roughness={0.45} /></mesh>)}
            <mesh position={[-s * 1.86, 2.75, 0.2]} rotation={[0, 0, 0]}><torusGeometry args={[0.15, 0.03, 10, 30]} />{std(BRASS, 0.3, 0.92)}</mesh>
          </group>
          <Plant pos={[s * 3.5, 0, -1.8]} s={1.5} t={t} id={`d${s}`} />
        </group>
      ))}
      <mesh position={[0, 9.2, -3]}><boxGeometry args={[4.5, 6.4, 0.6]} /><meshStandardMaterial map={wall} color="#B5A58E" roughness={0.95} /></mesh>
      <mesh position={[0, 6, -2.75]} castShadow><boxGeometry args={[4.96, 0.4, 0.5]} /><meshStandardMaterial map={plank} color="#9A8068" roughness={0.6} /></mesh>
      <mesh position={[0, 3.2, -6]}><planeGeometry args={[9, 9]} /><meshBasicMaterial map={view} color={new THREE.Color("#FFF4DC").multiplyScalar(0.5 + open * 0.62)} fog={false} /></mesh>
      <Glow pos={[0, 3, -2.4]} size={15} color="#FFD28A" k={0.24 * open} />
      <spotLight position={[0, 5.2, -5.2]} target-position={[0, 0, 6]} angle={0.75} penumbra={0.7} intensity={420 * open} color="#FFE0A8" distance={30} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-bias={-0.003} shadow-normalBias={0.06} />
      <pointLight position={[0, 2.6, -1.6]} intensity={30 * open} color="#FFDCA0" distance={16} />
      <Label text={text} font={font} pos={[0, 6.95, -2.2]} h={tall ? 1.2 : 1.35} color="#FFE9BE" k={ease(t, 0.1, 0.7)} title />
      <Dust t={t} count={300} box={[9, 7, 14]} center={[0, 3.2, 1]} color="#FFE6B0" size={0.035} />
    </>
  );
}
