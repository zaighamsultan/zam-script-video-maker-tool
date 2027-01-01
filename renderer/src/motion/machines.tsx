/**
 * What carries the hero where no one can go on foot: a drill machine with a cabin (into the Earth), a rocket (into space), and a small drill without
 * anybody in it for the places where a person would die. All stand upright, look to +z, and everything follows from the numbers given.
 */
import { useMemo } from "react";
import * as THREE from "three";
import { canvasTexture } from "./heritage";
import { Glow, Many, mix, rnd, type V3 } from "./kit";

const memo = new Map<string, unknown>();
const once = <T,>(key: string, make: () => T): T => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key) as T; };
const TAU = Math.PI * 2, OPEN = 2.15, R = 1;

const plates = (nx = 3, ny = 1) => once(`plates${nx}-${ny}`, () => canvasTexture(1024, 512, (g) => {
  g.fillStyle = "#E4E4E0"; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 900; i++) { const v = Math.round(rnd(`pl${i}`, 120, 235)); g.fillStyle = `rgba(${v},${v - 6},${v - 14},.10)`; g.fillRect(rnd(`px${i}`, 0, 1024), rnd(`py${i}`, 0, 512), rnd(`pw${i}`, 2, 70), rnd(`ph${i}`, 1, 5)); }
  for (let i = 0; i < 90; i++) { const x = rnd(`rx${i}`, 0, 1024), y = rnd(`ry${i}`, 0, 420), s = g.createLinearGradient(0, y, 0, y + rnd(`rh${i}`, 30, 110)); s.addColorStop(0, "rgba(96,58,30,.34)"); s.addColorStop(1, "rgba(96,58,30,0)"); g.fillStyle = s; g.fillRect(x, y, rnd(`rw${i}`, 2, 9), 110); }
  g.strokeStyle = "rgba(40,36,32,.75)"; g.lineWidth = 4; for (const x of [0, 256, 512, 768]) { g.beginPath(); g.moveTo(x + 2, 0); g.lineTo(x + 2, 512); g.stroke(); } for (const y of [3, 256, 509]) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
  for (let x = 0; x < 1024; x += 32) for (const y of [18, 238, 274, 494]) { g.fillStyle = "rgba(30,26,22,.55)"; g.beginPath(); g.arc(x + 17, y + 2, 6, 0, 7); g.fill(); g.fillStyle = "#F4F2EA"; g.beginPath(); g.arc(x + 16, y, 5, 0, 7); g.fill(); }
}, [nx, ny]));

function Enamel({ color, n = 3 }: { color: string; n?: number }) { return <meshStandardMaterial map={plates(n)} color={color} roughness={0.5} metalness={0.25} envMapIntensity={0.9} side={THREE.DoubleSide} />; }
/** Hot steel gets dark and glows red from inside, it does not turn pink */
const scorched = (color: string, heat: number) => "#" + new THREE.Color(color).lerp(new THREE.Color("#3A1108"), Math.min(1, heat * 1.6)).getHexString();
function Steel({ color = "#8D8A84", heat = 0, rough = 0.36 }: { color?: string; heat?: number; rough?: number }) { return <meshStandardMaterial color={scorched(color, heat)} metalness={0.85} roughness={rough} envMapIntensity={1.6 - Math.min(1, heat)} emissive="#F03A06" emissiveIntensity={heat} side={THREE.DoubleSide} />; }
function Brass() { return <meshStandardMaterial color="#B98B42" metalness={0.9} roughness={0.28} envMapIntensity={1.5} />; }
function Ring({ y, r = R, w = 0.035 }: { y: number; r?: number; w?: number }) { return <mesh position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[r, w, 12, 72]} /><Brass /></mesh>; }

/** The screw of a drill: wide above, its point below; the origin is the middle of its upper edge */
function screw(r: number, len: number, turns: number) {
  return once(`screw${r}-${len}-${turns}`, () => {
    const [A, N] = [120, 110], pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= A; i++) {
      const u = j / N, a = (i / A) * TAU, w = ((a / TAU + u * turns) % 1 + 1) % 1, cut = w < 0.5 ? (w * 2) ** 0.7 : ((1 - w) * 2) ** 2.4;
      const q = r * (1 - u) ** 0.82 * (0.74 + 0.3 * cut) + 0.0005; pos.push(Math.sin(a) * q, -u * len, Math.cos(a) * q);
      if (i < A && j < N) { const k = j * (A + 1) + i; idx.push(k, k + A + 1, k + 1, k + 1, k + A + 1, k + A + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  });
}
const turnedBody = (key: string, points: [number, number][]) => once(key, () => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(50), 64));

/** A round room one person stands in, 2 wide and 2.35 high, floor at y = 0, a large window to +z; door 0..1 turns the window aside so that he can step in */
export function Cabin({ paint = "#3F5B52", door = 0, light = 1, h = 2.35 }: { paint?: string; door?: number; light?: number; h?: number }) {
  const a = OPEN / 2, post = (q: number, r: number): V3 => [Math.sin(q) * r, 0, Math.cos(q) * r];
  return <group>
    <mesh position={[0, h / 2, 0]} castShadow receiveShadow><cylinderGeometry args={[R, R, h, 80, 1, true, a, TAU - OPEN]} /><Enamel color={paint} /></mesh>
    <mesh position={[0, h / 2, 0]} receiveShadow><cylinderGeometry args={[R - 0.05, R - 0.05, h, 64, 1, true, a, TAU - OPEN]} /><meshStandardMaterial map={plates(4)} color="#8C8272" roughness={0.75} side={THREE.DoubleSide} envMapIntensity={0.5} /></mesh>
    <mesh position={[0, -0.02, 0]} receiveShadow castShadow><cylinderGeometry args={[R, R, 0.08, 64]} /><Steel color="#5E5A54" rough={0.6} /></mesh>
    <mesh position={[0, h, 0]} castShadow><cylinderGeometry args={[R, R, 0.08, 64]} /><Steel color="#6E6A62" rough={0.5} /></mesh>
    <Ring y={0.02} /><Ring y={h} />
    {[-a, a].map((q) => <mesh key={q} position={[post(q, R)[0], h / 2, post(q, R)[2]]} rotation={[0, q, 0]} castShadow><boxGeometry args={[0.09, h, 0.09]} /><Brass /></mesh>)}
    <group rotation={[0, door * OPEN * 1.02, 0]}>
      <mesh position={[0, 0.17, 0]} castShadow><cylinderGeometry args={[R + 0.03, R + 0.03, 0.34, 48, 1, true, -a, OPEN]} /><Enamel color={paint} n={1} /></mesh>
      <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[R + 0.045, R + 0.045, 0.045, 48, 1, true, -a, OPEN]} /><meshStandardMaterial color="#B98B42" metalness={0.9} roughness={0.28} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, h / 2 + 0.17, 0]} renderOrder={4}><cylinderGeometry args={[R + 0.02, R + 0.02, h - 0.36, 48, 1, true, -a, OPEN]} /><meshStandardMaterial color="#CFE6EC" transparent opacity={0.09} metalness={0.1} roughness={0.04} envMapIntensity={1.8} depthWrite={false} side={THREE.DoubleSide} /></mesh>
    </group>
    <group position={[0.66, 0, 0.12]} rotation={[0, -0.9, 0]}>
      <mesh position={[0, 0.5, 0]} castShadow><boxGeometry args={[0.34, 1, 0.2]} /><Enamel color="#6B5A44" n={1} /></mesh>
      <mesh position={[0, 1.04, 0.03]} rotation={[0.6, 0, 0]} castShadow><boxGeometry args={[0.36, 0.05, 0.28]} /><Steel color="#4A4640" rough={0.5} /></mesh>
      {[-0.1, 0.02, 0.13].map((x, i) => <mesh key={x} position={[x, 1.09, 0.06]} rotation={[0.6, 0, 0]}><cylinderGeometry args={[0.04, 0.04, 0.03, 20]} /><meshStandardMaterial color="#FFF1CC" emissive={i === 1 ? "#FF9A3A" : "#FFE2A0"} emissiveIntensity={0.9 * light} /></mesh>)}
      <mesh position={[-0.13, 1.14, -0.04]} rotation={[0.35, 0, 0]} castShadow><cylinderGeometry args={[0.012, 0.012, 0.26, 10]} /><Steel /></mesh><mesh position={[-0.13, 1.26, 0.0]} castShadow><sphereGeometry args={[0.035, 18, 14]} /><meshStandardMaterial color="#8E2A1E" roughness={0.35} /></mesh>
    </group>
    <mesh position={[0, h - 0.07, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.42, 0.03, 10, 48]} /><meshStandardMaterial color="#FFF3D6" emissive="#FFD9A0" emissiveIntensity={1.6 * light} /></mesh>
    <pointLight position={[0, h - 0.3, 0.35]} color="#FFE2B8" intensity={3.4 * light} distance={4.5} decay={1.4} />
  </group>;
}
/** Where a person in the Cabin of a machine at pos touches the lever */
export const lever = (pos: V3): V3 => [pos[0] + 0.5, pos[1] + 1.24, pos[2] + 0.22];

/**
 * The drill machine that carries the hero down into the Earth, like a lift with a screw under it: put <Hero pos={same pos}> into it.
 * pos = the floor of the cabin. spin = how far the screw has turned (radians), heat 0..1 = its steel glows, warn 0..1 = red lamp, cable = metres of steel rope above it.
 */
export function DrillLift({ pos, rot = 0, spin = 0, heat = 0, warn = 0, door = 0, light = 1, cable = 30, paint = "#3F5B52" }: { pos: V3; rot?: number; spin?: number; heat?: number; warn?: number; door?: number; light?: number; cable?: number; paint?: string }) {
  return <group position={pos} rotation={[0, rot, 0]}>
    <Cabin paint={paint} door={door} light={light} />
    <mesh position={[0, -0.3, 0]} castShadow><cylinderGeometry args={[R * 1.02, R * 1.02, 0.46, 64]} /><Steel color="#57534C" rough={0.55} /></mesh>
    {Array.from({ length: 18 }, (_, i) => <mesh key={i} position={[Math.sin((i / 18) * TAU) * 1.04, -0.3, Math.cos((i / 18) * TAU) * 1.04]} rotation={[0, (i / 18) * TAU, 0]}><boxGeometry args={[0.07, 0.4, 0.05]} /><Steel color="#3E3A35" rough={0.6} /></mesh>)}
    <Ring y={-0.54} w={0.045} />
    <group position={[0, -0.56, 0]} rotation={[0, spin, 0]}>
      <mesh geometry={screw(0.98, 1.5, 2.6)} castShadow><Steel color="#9A968E" heat={heat * 0.9} /></mesh>
      <Many count={26} place={(i, o) => { const u = (i + 0.5) / 26, a = -u * 2.6 * TAU + 0.5 * TAU, q = 0.98 * (1 - u) ** 0.82 * 1.02; o.position.set(Math.sin(a) * q, -u * 1.5, Math.cos(a) * q); o.rotation.set(0.5, a, 0); o.scale.setScalar(mix(0.075, 0.035, u)); }}><octahedronGeometry args={[1]} /><meshStandardMaterial color="#C9C4B8" metalness={0.9} roughness={0.25} emissive="#FF4A10" emissiveIntensity={heat * 0.9} /></Many>
    </group>
    <mesh geometry={turnedBody("dome", [[1, 0], [0.96, 0.16], [0.72, 0.38], [0.36, 0.5], [0.16, 0.56], [0.14, 0.74], [0.001, 0.76]])} position={[0, 2.37, 0]} castShadow><Enamel color={paint} n={4} /></mesh>
    <mesh position={[0, 3.2, 0]}><torusGeometry args={[0.13, 0.03, 10, 28]} /><Steel /></mesh>
    {cable > 0 && <mesh position={[0, 3.3 + cable / 2, 0]} castShadow><cylinderGeometry args={[0.032, 0.032, cable, 12]} /><Steel color="#6B675F" rough={0.5} /></mesh>}
    {[-1, 1].map((q) => <group key={q} position={[q * 1.06, 1.1, -0.2]}>
      <mesh castShadow><boxGeometry args={[0.16, 2.1, 0.36]} /><Steel color="#3F3B36" rough={0.7} /></mesh>
      {Array.from({ length: 12 }, (_, i) => <mesh key={i} position={[q * 0.085, -0.95 + i * 0.172, 0]} castShadow><boxGeometry args={[0.05, 0.07, 0.4]} /><meshStandardMaterial color="#24211E" roughness={0.9} /></mesh>)}
    </group>)}
    <mesh position={[0.55, 2.78, 0.55]}><sphereGeometry args={[0.085, 22, 16]} /><meshStandardMaterial color="#7A1E14" emissive="#FF2A14" emissiveIntensity={2.4 * warn} roughness={0.3} /></mesh><Glow pos={[0.55, 2.78, 0.66]} size={1.1} color="#FF3A1E" k={0.8 * warn} />
    {[-0.45, 0.45].map((x) => <group key={x} position={[x, -0.12, 1.0]}><mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.1, 0.08, 0.1, 22]} /><Brass /></mesh><mesh position={[0, 0, 0.055]}><circleGeometry args={[0.08, 24]} /><meshStandardMaterial color="#FFF6DC" emissive="#FFE2A6" emissiveIntensity={1.8 * light} /></mesh><Glow pos={[0, 0, 0.12]} size={0.55} color="#FFD58A" k={0.5 * light} /></group>)}
  </group>;
}

/** The small drill without a person, for heat, pressure and poison. pos = its point. claw 0 folded .. 1 reaching below the point, grab 0..1 closes on a thing about 0.35 * s below pos */
export function Probe({ pos, s = 1, rot = 0, spin = 0, heat = 0, claw = 0, grab = 0, cable = 30, lamp = 1 }: { pos: V3; s?: number; rot?: number; spin?: number; heat?: number; claw?: number; grab?: number; cable?: number; lamp?: number }) {
  return <group position={pos} scale={s} rotation={[0, rot, 0]}>
    <group position={[0, 0.5, 0]} rotation={[0, spin, 0]}><mesh geometry={screw(0.2, 0.5, 2.2)} castShadow><Steel color="#9A968E" heat={heat * 1.3} /></mesh></group>
    <mesh position={[0, 1.02, 0]} castShadow><cylinderGeometry args={[0.2, 0.2, 1.02, 40]} /><meshStandardMaterial map={plates(1)} color={scorched("#A79F90", heat * 0.45)} metalness={0.6} roughness={0.42} envMapIntensity={1.2 - 0.5 * heat} emissive="#E02E04" emissiveIntensity={heat * 0.16} /></mesh>
    {[0.54, 0.78, 1.5].map((y) => <Ring key={y} y={y} r={0.205} w={0.022} />)}
    <mesh geometry={turnedBody("cap", [[0.2, 0], [0.18, 0.1], [0.09, 0.2], [0.05, 0.24], [0.045, 0.34], [0.001, 0.35]])} position={[0, 1.52, 0]} castShadow><Steel heat={heat * 0.2} /></mesh>
    {cable > 0 && <mesh position={[0, 1.8 + cable / 2, 0]} castShadow><cylinderGeometry args={[0.02, 0.02, cable, 10]} /><Steel color="#6B675F" rough={0.5} heat={heat * 0.15} /></mesh>}
    <group position={[0, 1.16, 0.2]}><mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.095, 0.085, 0.08, 26]} /><Brass /></mesh><mesh position={[0, 0, 0.03]} scale={[1, 1, 0.45]}><sphereGeometry args={[0.075, 24, 18]} /><meshStandardMaterial color="#FFF4D8" emissive="#FFE0A0" emissiveIntensity={1.9 * lamp} roughness={0.1} /></mesh><Glow pos={[0, 0, 0.1]} size={0.75} color="#FFD58A" k={0.6 * lamp} /></group>
    {[0.5, 0.5 + TAU / 3, 0.5 + (2 * TAU) / 3].map((a) => <group key={a} rotation={[0, a, 0]}><group position={[0.21, 0.66, 0]} rotation={[0, 0, -mix(0.02, mix(2.5, 2.74, grab), claw)]}>
      <mesh castShadow><sphereGeometry args={[0.05, 18, 14]} /><Brass /></mesh>
      <mesh position={[0, 0.3, 0]} castShadow><boxGeometry args={[0.05, 0.6, 0.07]} /><Steel heat={heat * 0.35} /></mesh>
      <group position={[0, 0.6, 0]} rotation={[0, 0, -mix(0.04, mix(0.75, 1.0, grab), claw)]}>
        <mesh castShadow><sphereGeometry args={[0.042, 18, 14]} /><Brass /></mesh><mesh position={[0, 0.2, 0]} castShadow><boxGeometry args={[0.042, 0.4, 0.06]} /><Steel heat={heat * 0.45} /></mesh>
        <mesh position={[0.02, 0.43, 0]} rotation={[0, 0, -0.5]} castShadow><coneGeometry args={[0.035, 0.14, 12]} /><Steel heat={heat * 0.6} /></mesh>
      </group>
    </group></group>)}
  </group>;
}

/** The rocket: the same Cabin with its window, so that the hero is seen inside (Hero at the same pos). pos = the floor of the cabin, 2.2 above the nozzle; burn 0..1 = the fire of the engine */
export function Rocket({ pos, rot = [0, 0, 0], s = 1, t, burn = 0, door = 0, light = 1, paint = "#DED8C8", band = "#8E2F22" }: { pos: V3; rot?: V3; s?: number; t: number; burn?: number; door?: number; light?: number; paint?: string; band?: string }) {
  const fin = useMemo(() => { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(0, 1.5); f.quadraticCurveTo(0.7, 0.7, 0.85, -0.55); f.lineTo(0.55, -0.35); f.quadraticCurveTo(0.3, -0.1, 0, 0); return new THREE.ExtrudeGeometry(f, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }); }, []);
  const flick = 1 + 0.08 * Math.sin(t * 37) + 0.05 * Math.sin(t * 61);
  return <group position={pos} rotation={rot} scale={s}>
    <Cabin paint={paint} door={door} light={light} />
    <mesh geometry={turnedBody("nose", [[1, 0], [0.97, 0.35], [0.8, 0.95], [0.5, 1.5], [0.18, 1.9], [0.06, 2.05], [0.001, 2.08]])} position={[0, 2.37, 0]} castShadow><Enamel color={band} n={4} /></mesh>
    <mesh geometry={turnedBody("tank", [[0.52, 0], [0.74, 0.35], [0.92, 0.95], [1, 1.6], [1, 2]])} position={[0, -2.04, 0]} castShadow><Enamel color={paint} n={4} /></mesh>
    <mesh position={[0, -0.5, 0]}><cylinderGeometry args={[1.01, 1.0, 0.34, 64, 1, true]} /><Enamel color={band} n={4} /></mesh>
    <mesh position={[0, -2.2, 0]} castShadow><cylinderGeometry args={[0.34, 0.5, 0.4, 40, 1, true]} /><Steel color="#4C4842" /></mesh>
    {[0.4, 0.4 + TAU / 4, 0.4 + TAU / 2, 0.4 + (3 * TAU) / 4].map((a) => <group key={a} rotation={[0, a, 0]}><mesh geometry={fin} position={[0.84, -1.55, -0.03]} castShadow><Enamel color={band} n={1} /></mesh></group>)}
    {burn > 0.01 && <><mesh position={[0, -2.4 - 1.3 * burn * flick, 0]} scale={[1, burn * flick, 1]}><coneGeometry args={[0.42, 2.6, 32, 1, true]} /><meshBasicMaterial color={[2.6, 1.2, 0.35]} transparent opacity={0.75} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} /></mesh><Glow pos={[0, -2.7, 0]} size={4.2 * burn} color="#FF9A3A" k={0.9 * burn} /><pointLight position={[0, -3, 0]} color="#FFB060" intensity={30 * burn} distance={16} /></>}
  </group>;
}
