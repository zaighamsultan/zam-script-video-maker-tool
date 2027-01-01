/**
 * The hero: one person who goes through the whole story, scene after scene, and is known again at once by the same coat, pack and bright scarf.
 * The face stays behind goggles and scarf. Jointed like a real body; the feet never slide (way = the metres walked), everything follows from t.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { canvasTexture } from "./heritage";
import { Glow, clamp01, rnd, type V3 } from "./kit";

export type Act = "stand" | "walk" | "run" | "climb" | "rope" | "fall" | "float" | "kneel" | "sit" | "crouch" | "lookUp";
/** What makes the hero this hero. Choose it once for the video and give the same in every scene. */
export interface Wear { kind?: "explorer" | "wanderer" | "city"; coat?: string; legs?: string; scarf?: string; pack?: string; hat?: string; skin?: string }

// pitch of the body, bend of the back, nod, thighs, knees, arms forward, arms out, elbows (left, right), on the ground, then where the scarf flies (y, z)
type Pose = number[];
const [A, B, TAU] = [0.3, 0.29, Math.PI * 2];
const THIGH = 0.45, SHIN = 0.43, SOLE = 0.1;

function pose(act: Act, way: number, t: number): Pose {
  const breath = Math.sin(t * 1.7) * 0.012, l = (way / (act === "run" ? 2.3 : act === "climb" ? 0.8 : 1.45)) * TAU, r = l + Math.PI;
  const swing = (p: number, k: number) => Math.max(0, Math.cos(p)) ** 1.3 * k;
  if (act === "walk") return [0.03, 0.05, -0.03, 0.06 + 0.44 * Math.sin(l), 0.06 + 0.44 * Math.sin(r), 0.1 + swing(l, 0.95), 0.1 + swing(r, 0.95), 0.42 * Math.sin(r), 0.42 * Math.sin(l), 0.1, 0.1, 0.35 + 0.2 * Math.sin(r), 0.35 + 0.2 * Math.sin(l), 1, -0.45, -0.9];
  if (act === "run") return [0.1, 0.2, -0.2, 0.25 + 0.85 * Math.sin(l), 0.25 + 0.85 * Math.sin(r), 0.25 + swing(l, 1.6), 0.25 + swing(r, 1.6), 0.85 * Math.sin(r), 0.85 * Math.sin(l), 0.14, 0.14, 1.5, 1.5, 1, -0.05, -1];
  if (act === "climb") return [0.04, 0.02, -0.35, 0.85 + 0.55 * Math.sin(l), 0.85 + 0.55 * Math.sin(r), 1.2 + 0.6 * Math.sin(l), 1.2 + 0.6 * Math.sin(r), 2.45 + 0.4 * Math.sin(r), 2.45 + 0.4 * Math.sin(l), 0.2, 0.2, 0.7 - 0.4 * Math.sin(r), 0.7 - 0.4 * Math.sin(l), 0, -1, -0.25];
  if (act === "rope") return [-0.3, 0.12, 0.3, 0.95 + 0.16 * Math.sin(way * 2.1), 0.75 + 0.16 * Math.sin(way * 2.1 + 2), 0.75 + 0.2 * Math.sin(way * 2.1 + 1), 0.55 + 0.2 * Math.sin(way * 2.1 + 3), 2.3, 0.75, 0.02, 0.06, 0.55, 1.0, 0, 0.75, -0.6];
  if (act === "fall") return [0.55, -0.25, -0.15, 0.15 + 0.3 * Math.sin(t * 5), 0.5 + 0.3 * Math.sin(t * 5 + 2), 0.9 + 0.3 * Math.sin(t * 6), 0.6 + 0.3 * Math.sin(t * 6 + 1.4), 1.5 + 0.35 * Math.sin(t * 6.5), 1.5 + 0.35 * Math.sin(t * 6.5 + 2.2), 1.15, 1.15, 0.5, 0.5, 0, 1, -0.3];
  if (act === "float") return [1.2, -0.1, -0.7, 0.1 + 0.28 * Math.sin(t * 3.2), 0.1 - 0.28 * Math.sin(t * 3.2), 0.3 + 0.2 * Math.sin(t * 3.2 + 1), 0.3 - 0.2 * Math.sin(t * 3.2 + 1), 1.9 + 0.7 * Math.sin(t * 1.6), 1.9 + 0.7 * Math.sin(t * 1.6), 0.5 - 0.35 * Math.sin(t * 1.6), 0.5 - 0.35 * Math.sin(t * 1.6), 0.5, 0.5, 0, 0.3, -1];
  if (act === "kneel") return [0.02, 0.3 + breath, 0.25, 1.45, -0.05, 1.5, 1.5, 0.75, 0.55, 0.08, 0.1, 0.7, 0.7, 1, -1, -0.3];
  if (act === "sit") return [-0.05, 0.12 + breath, 0, 1.5, 1.42, 1.45, 1.35, 0.5, 0.5, 0.1, 0.1, 0.9, 0.9, 0.6, -1, -0.25];
  if (act === "crouch") return [0.1, 0.55 + breath, -0.2, 1.35, 0.95, 1.9, 1.7, 0.7, 0.6, 0.15, 0.15, 0.6, 0.7, 1, -1, -0.25];
  const up = act === "lookUp" ? 1 : 0;
  return [0, 0.02 + breath - 0.1 * up, -0.62 * up, 0.05, -0.05, 0.05, 0.06, 0.04 - breath, 0.02 + breath, 0.13 + 0.03 * up, 0.13 + 0.03 * up, 0.18, 0.2, 1, -1, -0.22];
}

const memo = new Map<string, unknown>();
const once = <T,>(key: string, make: () => T): T => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key) as T; };
const weave = (n: number) => once(`weave${n}`, () => canvasTexture(256, 256, (g) => {
  g.fillStyle = "#808080"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) { const v = Math.round(rnd(`wv${i}`, 70, 190)); g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(Math.floor(rnd(`wx${i}`) * 128) * 2, Math.floor(rnd(`wy${i}`) * 128) * 2, i % 2 ? 4 : 2, i % 2 ? 2 : 4); }
}, [n, n]));

/** A turned body with soft folds: points = [radius, y], from below */
function turned(key: string, points: [number, number][], folds: number, flat = 1, from = 0, size = TAU) {
  return once(key, () => {
    const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.LatheGeometry(curve.getPoints(44).map((p) => new THREE.Vector2(Math.max(0.0005, p.x), p.y)), 56, from, size);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], a = Math.atan2(z, x);
      const k = 1 + folds * (Math.sin(y * 34 + Math.sin(a * 2) * 2.4) * 0.5 + Math.sin(a * 5 + y * 19) * 0.35 + Math.sin(a * 9 - y * 41) * 0.25);
      p.setXYZ(i, x * k, y, z * k * flat);
    }
    g.computeVertexNormals();
    return g;
  });
}
const limb = (key: string, a: number, b: number, len: number, folds = 0.035) => turned(key, [[0.001, -len - b * 0.8], [b * 0.8, -len - b * 0.45], [b, -len], [b + (a - b) * 0.45, -len * 0.55], [a, -len * 0.12], [a * 0.94, a * 0.35], [a * 0.5, a * 0.85], [0.001, a]], folds);

function Cloth({ color, n = 3, rough = 0.92, two = false }: { color: string; n?: number; rough?: number; two?: boolean }) {
  return <meshStandardMaterial color={color} roughness={rough} bumpMap={weave(n)} bumpScale={0.9} envMapIntensity={0.55} side={two ? THREE.DoubleSide : THREE.FrontSide} />;
}

const DOWN = new THREE.Vector3(0, -1, 0);
function Part({ from, to, shape, children }: { from: THREE.Vector3; to: THREE.Vector3; shape: THREE.BufferGeometry; children: React.ReactNode }) {
  const turn = new THREE.Quaternion().setFromUnitVectors(DOWN, to.clone().sub(from).normalize());
  return <mesh position={from} quaternion={turn} geometry={shape} castShadow receiveShadow>{children}</mesh>;
}

/** The bright scarf: two ends that fly with the movement, so that the eye finds the hero in every picture */
function Scarf({ color, fly, t, long }: { color: string; fly: THREE.Vector3; t: number; long: number }) {
  const ref = useRef<THREE.BufferGeometry>(null);
  const N = 26, data = new Float32Array(2 * (N + 1) * 2 * 3);
  const index = useMemo(() => { const out: number[] = []; for (let e = 0; e < 2; e++) for (let i = 0; i < N; i++) { const a = e * (N + 1) * 2 + i * 2; out.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } return new THREE.BufferAttribute(new Uint16Array(out), 1); }, []);
  const calm = clamp01(-fly.y - 0.55) * 2;
  for (let e = 0; e < 2; e++) for (let i = 0; i <= N; i++) {
    const u = i / N, L = long * (e ? 0.78 : 1), w = 0.05 + 0.012 * Math.sin(u * 9 + e), wave = u * (1 - 0.8 * Math.min(1, calm));
    const x = (e ? 0.05 : -0.035) + 0.09 * wave * Math.sin(u * 6 - t * 7 + e * 1.9), y = fly.y * L * u + 0.1 * wave * Math.sin(u * 7.5 - t * 9 + e * 2.3) + 0.03 * Math.sin(u * 3.1), z = fly.z * L * u - 0.1 * Math.sin(Math.min(1, u * 5) * 1.57) + 0.05 * wave * Math.cos(u * 6 - t * 8 + e);
    const tilt = 0.5 * Math.sin(u * 5 - t * 6 + e) * wave;
    for (let q = 0; q < 2; q++) { const o = (e * (N + 1) * 2 + i * 2 + q) * 3, side = (q ? 1 : -1) * w; data[o] = x + side * Math.cos(tilt); data[o + 1] = y + side * Math.sin(tilt); data[o + 2] = z; }
  }
  useLayoutEffect(() => { const g = ref.current; if (!g) return; g.setAttribute("position", new THREE.BufferAttribute(data, 3)); g.setIndex(index); g.computeVertexNormals(); });
  return <mesh position={[0, 0.5, -0.06]} castShadow frustumCulled={false}><bufferGeometry ref={ref} /><meshStandardMaterial color={color} roughness={0.85} side={THREE.DoubleSide} emissive={color} emissiveIntensity={0.1} /></mesh>;
}

/** The head lamp: a real light forward, and its cone in the dusty air */
function HeadLamp({ k, reach, air }: { k: number; reach: number; air: number }) {
  const aim = useMemo(() => { const o = new THREE.Object3D(); o.position.set(0, -0.5, 4); return o; }, []);
  const cone = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.03, 1.1, 3.4, 40, 20, true), p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const v = clamp01((p.getY(i) + 1.7) / 3.4) ** 2.2; c.set([v, v * 0.86, v * 0.62], i * 3); }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.translate(0, -1.7, 0); g.rotateX(-Math.PI / 2 - 0.0);
    return g;
  }, []);
  return (
    <group position={[0, 0.17, 0.15]}>
      <primitive object={aim} />
      <spotLight position={[0, 0, 0]} target={aim} color="#FFE2B0" intensity={6 * k} distance={reach} angle={0.52} penumbra={0.8} decay={0.6} />
      <mesh geometry={cone} rotation={[0.12, 0, 0]}><meshBasicMaterial vertexColors transparent opacity={air * k} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} fog={false} /></mesh>
      <mesh position={[0, 0, 0.012]}><sphereGeometry args={[0.024, 18, 14]} /><meshStandardMaterial color="#FFF3D6" emissive="#FFE0A0" emissiveIntensity={2.2 * k} /></mesh>
      <Glow pos={[0, 0, 0.05]} size={0.42} color="#FFD58A" k={0.6 * k} />
    </group>
  );
}

/**
 * One person, 1.83 high times s, feet at pos, looks to +z (rot turns).
 * act: "walk", or a mix that changes over time: {{ walk: 1 - k, kneel: k }}. way: the metres gone so far (feet and hands keep to it); in rope and climb the metres of rope.
 * hands: points in the world that the left and right hand hold, with hold 0..1. suit: a closed suit with a round helmet in his own colours, for space, the deep sea, poison or great heat. turn, nod: the head to its left, and down. bend: the back bends forward (over a table, a stone). lamp 0..1: the light on the helmet. carry: a thing in the right hand.
 */
export function Hero({ pos, rot = 0, s = 1, t, act = "stand", way, wear = {}, hands = [null, null], hold = 1, turn = 0, nod = 0, pitch = 0, bend = 0, suit = false, lamp = 0, reach = 16, air = 0.16, carry }: {
  pos: V3; rot?: number; s?: number; t: number; act?: Act | Partial<Record<Act, number>>; way?: number; wear?: Wear; hands?: [V3 | null, V3 | null]; hold?: number; turn?: number; nod?: number; pitch?: number; bend?: number; suit?: boolean;
  lamp?: number; reach?: number; air?: number; carry?: React.ReactNode;
}) {
  const { kind = "explorer", coat = "#B57A24", scarf = "#B02A1A", pack = "#5E4A33", hat = "#D9D2C2", skin = "#A87550" } = wear, legs = suit ? coat : wear.legs ?? "#4A4A46";
  const gone = way ?? t * 1.35;
  const mix = Object.entries(typeof act === "string" ? { [act]: 1 } : act).filter(([, w]) => (w ?? 0) > 0) as [Act, number][];
  const sum = mix.reduce((a, [, w]) => a + w, 0) || 1, p: Pose = new Array(16).fill(0);
  for (const [a, w] of mix.length ? mix : [["stand", 1] as [Act, number]]) pose(a, gone, t).forEach((v, i) => { p[i] += (v * w) / sum; });
  p[1] += bend;
  const ground = p[13], lean = p[0] + pitch;
  const lowest = Math.min(...[0, 1].map((i) => { const th = p[3 + i], kn = p[5 + i], k = -THIGH * Math.cos(th); return Math.min(k - 0.075, k - SHIN * Math.cos(th - kn) - SOLE); }));
  const hip = -lowest * ground + (THIGH + SHIN + SOLE - 0.02) * (1 - ground);
  const trunk = lean + p[1];
  const fly = new THREE.Vector3(0, p[14], p[15]).applyAxisAngle(new THREE.Vector3(1, 0, 0), -trunk);
  const breath = Math.sin(t * 1.7) * 0.005;
  const inside = (q: V3) => new THREE.Vector3(...q).sub(new THREE.Vector3(...pos)).divideScalar(s).applyAxisAngle(new THREE.Vector3(0, 1, 0), -rot).sub(new THREE.Vector3(0, hip, 0)).applyAxisAngle(new THREE.Vector3(1, 0, 0), -trunk);
  const long = kind === "wanderer", city = kind === "city";
  const jacket = turned(`coat${kind}`, long ? [[0.24, -0.42], [0.225, -0.2], [0.185, 0.02], [0.17, 0.14], [0.19, 0.3], [0.2, 0.4], [0.165, 0.49], [0.09, 0.55], [0.07, 0.58]] : [[0.16, -0.16], [0.192, -0.15], [0.19, -0.06], [0.168, 0.06], [0.178, 0.2], [0.198, 0.34], [0.192, 0.43], [0.15, 0.5], [0.085, 0.55], [0.07, 0.58]], 0.022, 0.8);
  const bag = useMemo(() => [new RoundedBoxGeometry(0.33, 0.42, 0.18, 5, 0.06), new RoundedBoxGeometry(0.26, 0.17, 0.08, 4, 0.035), new RoundedBoxGeometry(0.35, 0.1, 0.2, 4, 0.045)], []);
  const leather = <meshStandardMaterial color="#3B2A1C" roughness={0.6} envMapIntensity={0.8} />;
  return (
    <group position={pos} rotation={[0, rot, 0]} scale={s}>
      <group position={[0, hip, 0]} rotation={[lean, 0, 0]}>
        {[0, 1].map((i) => {
          const q = i ? -1 : 1, th = p[3 + i], kn = p[5 + i], flat = (th - kn) * (0.35 + 0.65 * ground) + lean * ground;
          return (
            <group key={i} position={[q * 0.095, 0, 0]} rotation={[-th, 0, q * 0.035]}>
              <mesh geometry={limb("thigh", 0.09, 0.074, THIGH)} castShadow receiveShadow><Cloth color={legs} /></mesh>
              <group position={[0, -THIGH, 0]} rotation={[kn, 0, 0]}>
                <mesh geometry={limb("shin", 0.074, 0.058, SHIN - 0.1)} castShadow receiveShadow><Cloth color={legs} /></mesh>
                <mesh position={[0, -SHIN + 0.09, 0]} castShadow><cylinderGeometry args={[0.068, 0.062, 0.2, 24]} />{leather}</mesh>
                <mesh position={[0, -SHIN + 0.19, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.064, 0.013, 10, 26]} /><Cloth color={pack} /></mesh>
                <group position={[0, -SHIN, 0]} rotation={[flat, 0, 0]}>
                  <mesh position={[0, -0.035, 0.055]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.78]} castShadow><capsuleGeometry args={[0.056, 0.13, 8, 20]} />{leather}</mesh>
                  <mesh position={[0, -0.084, 0.055]} castShadow><boxGeometry args={[0.1, 0.03, 0.25]} /><meshStandardMaterial color="#1B1613" roughness={0.9} /></mesh>
                </group>
              </group>
            </group>
          );
        })}
        <group rotation={[p[1], 0, 0]}>
          <mesh geometry={jacket} scale={[1.06, 1 + breath, 1]} castShadow receiveShadow><Cloth color={coat} n={4} two /></mesh>
          {!long && <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.09, 0.83, 1]}><torusGeometry args={[0.184, 0.018, 12, 44]} />{leather}</mesh>}
          <mesh position={[0, 0.535, -0.005]} rotation={[Math.PI / 2 - 0.12, 0, 0]} scale={[1, 0.9, 1.35]} castShadow><torusGeometry args={[0.088, 0.04, 14, 36]} /><Cloth color={scarf} n={2} /></mesh>
          {!suit && <Scarf color={scarf} fly={fly} t={t} long={city ? 0.5 : 0.85} />}
          {suit && <>
            <mesh position={[0, 0.3, -0.25]} castShadow><boxGeometry args={[0.4, 0.5, 0.2]} /><meshStandardMaterial color={hat} roughness={0.5} metalness={0.1} /></mesh>
            {[-0.1, 0.1].map((x) => <mesh key={x} position={[x, 0.3, -0.37]} castShadow><capsuleGeometry args={[0.065, 0.3, 8, 22]} /><meshStandardMaterial color={x < 0 ? scarf : "#9C978C"} roughness={0.35} metalness={0.5} /></mesh>)}
            <mesh position={[0, 0.25, 0.165]} castShadow><boxGeometry args={[0.18, 0.13, 0.06]} /><meshStandardMaterial color={hat} roughness={0.5} /></mesh>{[-0.05, 0, 0.05].map((x, i) => <mesh key={x} position={[x, 0.265, 0.2]}><sphereGeometry args={[0.014, 12, 10]} /><meshStandardMaterial color={["#B02A1A", "#E0A83A", "#DDE6E0"][i]} roughness={0.3} /></mesh>)}
            <mesh position={[0, 0.545, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[0.165, 0.034, 14, 48]} /><meshStandardMaterial color={scarf} roughness={0.4} metalness={0.2} /></mesh>
          </>}
          <group visible={!suit} position={[0, 0.25, -0.235]} scale={city ? 0.85 : 1}>
            <mesh geometry={bag[0]} castShadow receiveShadow><Cloth color={pack} n={3} /></mesh>
            <mesh geometry={bag[1]} position={[0, -0.08, -0.11]} castShadow><Cloth color={pack} n={2} /></mesh>
            <mesh geometry={bag[2]} position={[0, 0.19, -0.005]} castShadow><Cloth color={pack} n={2} rough={0.8} /></mesh>
            {[-0.09, 0.09].map((x) => <mesh key={x} position={[x, 0.07, -0.098]}><boxGeometry args={[0.022, 0.3, 0.012]} />{leather}</mesh>)}
            {!city && <mesh position={[0, 0.285, -0.01]} rotation={[0, 0, Math.PI / 2]} castShadow><capsuleGeometry args={[0.062, 0.32, 8, 24]} /><Cloth color={long ? "#8E7A58" : "#6E7F6A"} n={2} /></mesh>}
            {!city && [-0.11, 0.11].map((x) => <mesh key={x} position={[x, 0.285, -0.01]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.064, 0.008, 8, 24]} />{leather}</mesh>)}
            {kind === "explorer" && [0.05, 0.068, 0.086].map((r, i) => <mesh key={r} position={[0.185 + i * 0.006, -0.06, 0]} rotation={[0, Math.PI / 2, 0]} castShadow><torusGeometry args={[r, 0.011, 8, 28]} /><Cloth color="#D8C9A0" n={1} /></mesh>)}
          </group>
          {[-1, 1].map((q) => <mesh key={q} position={[q * 0.112, 0.3, 0.004]} rotation={[0, Math.PI / 2, 0]} scale={[1.14, 1.24, 1]} castShadow><torusGeometry args={[0.158, 0.017, 8, 40]} />{leather}</mesh>)}
          <group position={[0, 0.58, 0.005]} rotation={[p[2] + nod - p[1] * 0.3, turn, 0]}>
            <mesh position={[0, 0.115, 0]} scale={[0.84, 1.08, 0.94]} castShadow><sphereGeometry args={[0.122, 36, 28]} /><meshStandardMaterial color={skin} roughness={0.6} /></mesh>
            <mesh position={[0, 0.032, 0.01]} scale={[0.92, 0.66, 1]} castShadow><sphereGeometry args={[0.128, 36, 24]} /><Cloth color={scarf} n={2} /></mesh>
            <mesh position={[0, 0.118, 0.032]} scale={[0.9, 0.4, 0.86]}><sphereGeometry args={[0.13, 36, 20]} /><meshStandardMaterial color="#241A14" roughness={0.5} /></mesh>
            <mesh position={[0, 0.118, 0.05]} scale={[0.76, 0.29, 0.79]}><sphereGeometry args={[0.13, 36, 20]} /><meshStandardMaterial color="#C98A3C" metalness={0.85} roughness={0.12} envMapIntensity={1.8} /></mesh>
            {suit ? <>
              <mesh position={[0, 0.115, 0]} castShadow><sphereGeometry args={[0.205, 48, 36]} /><meshStandardMaterial color={hat} roughness={0.35} metalness={0.05} /></mesh>
              <mesh position={[0, 0.118, 0.034]} scale={[0.96, 0.78, 1]}><sphereGeometry args={[0.187, 48, 36]} /><meshStandardMaterial color="#C98A3C" metalness={0.92} roughness={0.1} envMapIntensity={2} /></mesh>
              <mesh position={[0, 0.118, 0.085]} scale={[1, 0.8, 1]}><torusGeometry args={[0.165, 0.014, 12, 48]} /><meshStandardMaterial color={scarf} roughness={0.4} /></mesh>
              {lamp > 0.01 && <group position={[0, 0.13, 0.03]}><HeadLamp k={lamp} reach={reach * s} air={air} /></group>}
            </> : kind === "explorer" ? <>
              <mesh position={[0, 0.135, -0.008]} scale={[0.95, 1.02, 1.08]} castShadow><sphereGeometry args={[0.145, 40, 20, 0, TAU, 0, 1.45]} /><meshStandardMaterial color={hat} roughness={0.42} metalness={0.05} side={THREE.DoubleSide} /></mesh>
              <mesh position={[0, 0.153, -0.008]} rotation={[Math.PI / 2, 0, 0]} scale={[0.95, 1.1, 1]} castShadow><torusGeometry args={[0.146, 0.012, 10, 44]} /><meshStandardMaterial color={hat} roughness={0.5} /></mesh>
              <mesh position={[0, 0.17, 0.15]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.034, 0.03, 0.035, 22]} /><meshStandardMaterial color="#33302C" metalness={0.6} roughness={0.4} /></mesh>
              {lamp > 0.01 && <HeadLamp k={lamp} reach={reach * s} air={air} />}
            </> : long ? <mesh position={[0, 0.1, -0.022]} rotation={[-0.25, 0, 0]} scale={[0.95, 1.16, 1.05]} castShadow><sphereGeometry args={[0.155, 40, 26, 0, TAU, 0, 1.95]} /><Cloth color={coat} n={2} two /></mesh>
              : <><mesh position={[0, 0.13, -0.012]} rotation={[-0.16, 0, 0]} scale={[0.9, 1.05, 0.99]} castShadow><sphereGeometry args={[0.138, 36, 18, 0, TAU, 0, 1.5]} /><Cloth color={hat} n={1} two /></mesh><mesh position={[0, 0.145, -0.012]} rotation={[Math.PI / 2 - 0.16, 0, 0]} scale={[0.9, 0.99, 1.7]}><torusGeometry args={[0.134, 0.013, 10, 40]} /><Cloth color={hat} n={1} /></mesh></>}
          </group>
          {[0, 1].map((i) => {
            const q = i ? -1 : 1, a = p[7 + i], out = p[9 + i], e = p[11 + i];
            const along = (k: number, o: number) => new THREE.Vector3(q * Math.sin(o), -Math.cos(k) * Math.cos(o), Math.sin(k) * Math.cos(o));
            const shoulder = new THREE.Vector3(q * 0.205, 0.435 + breath, 0);
            const hand = shoulder.clone().addScaledVector(along(a, out), A).addScaledVector(along(a + e, out * 0.5), B);
            const want = hands[i];
            if (want) hand.lerp(inside(want), clamp01(hold));
            const far = Math.min(A + B - 0.004, Math.max(0.12, hand.distanceTo(shoulder))), dir = hand.clone().sub(shoulder).normalize();
            hand.copy(shoulder).addScaledVector(dir, far);
            const mid = (A * A - B * B + far * far) / (2 * far), pole = new THREE.Vector3(q * 0.55, -0.7, -0.75);
            pole.addScaledVector(dir, -pole.dot(dir)).normalize();
            const elbow = shoulder.clone().addScaledVector(dir, mid).addScaledVector(pole, Math.sqrt(Math.max(0, A * A - mid * mid)));
            const fore = hand.clone().sub(elbow).normalize(), aim = new THREE.Quaternion().setFromUnitVectors(DOWN, fore);
            return (
              <group key={i}>
                <Part from={shoulder} to={elbow} shape={limb("upper", 0.082, 0.06, A)}><Cloth color={coat} /></Part>
                <Part from={elbow} to={hand} shape={limb("fore", 0.061, 0.048, B - 0.05)}><Cloth color={coat} /></Part>
                <group position={hand} quaternion={aim}>
                  <mesh position={[0, 0.035, 0]} castShadow><cylinderGeometry args={[0.058, 0.05, 0.075, 20]} />{leather}</mesh>
                  <mesh position={[0, -0.03, 0]} scale={[0.62, 1.05, 0.95]} castShadow><sphereGeometry args={[0.05, 20, 16]} />{leather}</mesh>
                  {[-0.028, -0.009, 0.01, 0.028].map((z) => <mesh key={z} position={[-q * 0.012, -0.078, z]} rotation={[0, 0, -q * 0.45]} castShadow><capsuleGeometry args={[0.0115, 0.04, 5, 10]} />{leather}</mesh>)}
                  <mesh position={[-q * 0.02, -0.04, 0.044]} rotation={[-0.7, 0, -q * 0.3]} castShadow><capsuleGeometry args={[0.0125, 0.04, 5, 10]} />{leather}</mesh>
                  {i === 1 && carry}
                </group>
              </group>
            );
          })}
        </group>
      </group>
    </group>
  );
}
