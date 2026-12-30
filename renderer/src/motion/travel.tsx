// "travel": سفر کی بات ہو تو راستہ واقعی چلے۔ ریل اپنی پٹری پر، گاڑی سڑک پر، یا مسافر کچی راہ پر؛ پیچھے اصلی آسمان۔
// text = "train" | "car" | "walk"، رات ہو تو ساتھ "night"۔ ہر چیز ایک تختی ہے جو اپنے لفظ پر پاس سے گزرتی ہے۔
import { useMemo } from "react";
import * as THREE from "three";
import { wood } from "./heritage";
import { Atmosphere, Cam, Dust, Glow, KeyLight, Label, Many, ease, mix, rnd, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";
import { meadow } from "./nature";
import { tree } from "./evolution";
import { Engine } from "./scenes";

const LONG = 150;  // منظر کی لمبائی؛ چیزیں اس کے بعد دوبارہ آگے سے آتی ہیں
const loop = (z: number, size = LONG) => ((z % size) + size) % size;

function Wheel({ pos, r, turn }: { pos: V3; r: number; turn: number }) {
  return (
    <group position={pos} rotation={[turn, 0, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[r, r, 0.2, 26]} /><meshStandardMaterial color="#191716" roughness={0.85} /></mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[r * 0.56, r * 0.56, 0.22, 20]} /><meshStandardMaterial color="#B9B2A2" roughness={0.35} metalness={0.8} /></mesh>
      {[0, 1].map((i) => <mesh key={i} rotation={[i * (Math.PI / 2), 0, 0]}><boxGeometry args={[0.235, r * 1.02, 0.05]} /><meshStandardMaterial color="#6C675C" roughness={0.5} metalness={0.7} /></mesh>)}
    </group>
  );
}

function Coach({ z, night, turn, i }: { z: number; night: boolean; turn: number; i: number }) {
  const body = i % 2 ? "#5B2A20" : "#64301F";
  return (
    <group position={[0, 0.16, z]}>
      <mesh position={[0, 1.62, 0]} castShadow receiveShadow><boxGeometry args={[1.72, 1.86, 5.1]} /><meshStandardMaterial color={body} roughness={0.55} metalness={0.15} /></mesh>
      <mesh position={[0, 2.62, 0]} scale={[1, 0.34, 1]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.92, 0.92, 5.3, 24, 1]} /><meshStandardMaterial color="#3A342E" roughness={0.7} /></mesh>
      <mesh position={[0, 1.2, 0]}><boxGeometry args={[1.75, 0.07, 5.12]} /><meshStandardMaterial color="#C79A4B" roughness={0.4} metalness={0.5} /></mesh>
      {[-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, k) => (
        <mesh key={`${s}${k}`} position={[s * 0.868, 1.9, -2.05 + k * 0.82]}><boxGeometry args={[0.02, 0.62, 0.52]} />
          {night ? <meshBasicMaterial color={new THREE.Color("#FFC56E").multiplyScalar(rnd(`cw${i}${k}${s}`, 0.75, 1.5))} /> : <meshStandardMaterial color="#26313A" roughness={0.12} metalness={0.5} />}
        </mesh>
      )))}
      {[-1.75, -1.05, 1.05, 1.75].flatMap((q) => [-0.72, 0.72].map((x) => <Wheel key={`${q}${x}`} pos={[x, 0.36, q]} r={0.34} turn={turn / 0.34} />))}
      <mesh position={[0, 0.62, 0]}><boxGeometry args={[1.3, 0.2, 4.9]} /><meshStandardMaterial color="#1E1B19" roughness={0.8} /></mesh>
    </group>
  );
}

function Train({ t, turn, night }: { t: number; turn: number; night: boolean }) {
  const shake = Math.sin(t * 17) * 0.008 + Math.sin(t * 7.3) * 0.01;
  return (
    <group position={[0, shake, 0]}>
      <group position={[0, 0.12, -0.6]} rotation={[0, -Math.PI / 2 - 0.55, 0]} scale={1.72}><Engine t={t * 2.2} k={1} smoke={false} /></group>
      {Array.from({ length: 7 }, (_, i) => <Coach key={i} i={i} z={-5.2 - i * 5.5} night={night} turn={turn} />)}
      {/* دھواں: اٹھتا ہے اور ریل کے پیچھے لہراتا رہ جاتا ہے */}
      {Array.from({ length: 34 }, (_, i) => {
        const life = (t * 0.42 + i / 34) % 1;
        return (
          <mesh key={i} position={[Math.sin(i * 2.7) * 0.5 * life, 3.35 + Math.sqrt(life) * 2.3 + Math.sin(i) * 0.15, 0.55 - life * 15]} scale={0.2 + life * 1.6}>
            <sphereGeometry args={[1, 14, 10]} /><meshStandardMaterial color={night ? "#7E8596" : "#DCD6CA"} transparent opacity={0.34 * (1 - life) ** 1.3 * Math.min(1, life * 9)} depthWrite={false} roughness={1} />
          </mesh>
        );
      })}
      <mesh position={[0, 1.8, 1.02]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.17, 0.17, 0.12, 20]} /><meshBasicMaterial color={new THREE.Color("#FFE0A0").multiplyScalar(night ? 2.6 : 1)} /></mesh>
      <Glow pos={[0, 1.8, 1.25]} size={night ? 3.6 : 1.1} color="#FFD590" k={night ? 0.7 : 0.28} />
      {night && <pointLight position={[0.3, 1.9, 2.6]} color="#FFD08A" intensity={34} distance={13} />}
    </group>
  );
}

/** پہلو کا خاکہ (z, y) → چوڑائی میں کھنچا ہوا، گول کناروں والا جسم */
function pressed(draw: (s: THREE.Shape) => void, wide: number, bevel: number) {
  const s = new THREE.Shape();
  draw(s);
  const g = new THREE.ExtrudeGeometry(s, { depth: wide - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 18 });
  g.translate(0, 0, -(wide - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

/** پرانی سیڈان: 1950 کی دہائی کی گاڑیوں کی عام شکل، کسی کمپنی کی نقل نہیں */
function carBody() {
  const body = pressed((s) => {
    s.moveTo(-1.98, 0.5);
    s.quadraticCurveTo(-2.06, 0.86, -1.72, 0.98);
    s.quadraticCurveTo(-1.3, 1.06, -0.9, 1.06);
    s.lineTo(0.7, 1.06);
    s.quadraticCurveTo(1.45, 1.04, 1.72, 0.92);
    s.quadraticCurveTo(1.85, 0.82, 1.84, 0.5);
    s.lineTo(1.71, 0.44);
    s.absarc(1.24, 0.42, 0.46, 0, Math.PI, false);
    s.lineTo(-0.8, 0.4);
    s.absarc(-1.24, 0.42, 0.46, 0, Math.PI, false);
    s.lineTo(-1.98, 0.5);
  }, 1.46, 0.09);
  const roof = pressed((s) => {
    s.moveTo(-1.36, 1.05);
    s.quadraticCurveTo(-1.08, 1.5, -0.62, 1.6);
    s.quadraticCurveTo(-0.2, 1.67, 0.18, 1.58);
    s.quadraticCurveTo(0.42, 1.5, 0.76, 1.05);
    s.lineTo(-1.36, 1.05);
  }, 1.26, 0.11);
  const pane = (draw: (s: THREE.Shape) => void) => pressed(draw, 1.275, 0);
  const back = pane((s) => { s.moveTo(-1.02, 1.17); s.quadraticCurveTo(-0.86, 1.44, -0.58, 1.52); s.lineTo(-0.32, 1.55); s.lineTo(-0.32, 1.17); });
  const front = pane((s) => { s.moveTo(-0.24, 1.17); s.lineTo(-0.24, 1.55); s.quadraticCurveTo(0.1, 1.55, 0.2, 1.48); s.lineTo(0.48, 1.17); });
  return { body, roof, back, front };
}

function Car({ t, turn, night }: { t: number; turn: number; night: boolean }) {
  const g = useMemo(() => carBody(), []);
  const paint = <meshPhysicalMaterial color="#5A241B" roughness={0.32} metalness={0.25} clearcoat={0.7} clearcoatRoughness={0.25} />;
  const chrome = <meshStandardMaterial color="#D8D2C4" roughness={0.2} metalness={1} />;
  const glass = night ? <meshStandardMaterial color="#6B5130" emissive="#C98B3E" emissiveIntensity={0.35} roughness={0.2} /> : <meshStandardMaterial color="#22303A" roughness={0.08} metalness={0.7} />;
  return (
    <group position={[0, Math.sin(t * 9) * 0.01, 0]} rotation={[Math.sin(t * 5.1) * 0.003, 0, Math.sin(t * 6.7) * 0.003]} scale={1.22}>
      <mesh geometry={g.body} castShadow receiveShadow>{paint}</mesh>
      <mesh geometry={g.roof} castShadow>{paint}</mesh>
      <mesh geometry={g.back}>{glass}</mesh>
      <mesh geometry={g.front}>{glass}</mesh>
      {/* سامنے کا شیشہ، بیچ میں پتلی پٹی */}
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.262, 1.492, 0.522]} rotation={[-0.83, 0, 0]}><boxGeometry args={[0.485, 0.4, 0.03]} />{glass}</mesh>)}
      {/* پر (fenders): گول، آگے بتیاں */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.68, 0.88, 1.27]} rotation={[Math.PI / 2 + 0.03, 0, 0]} scale={[0.78, 1, 1]} castShadow><capsuleGeometry args={[0.215, 1.02, 10, 26]} />{paint}</mesh>
          <mesh position={[s * 0.7, 0.8, -1.28]} rotation={[Math.PI / 2 - 0.08, 0, 0]} scale={[0.62, 1, 1.1]} castShadow><capsuleGeometry args={[0.23, 0.7, 10, 26]} />{paint}</mesh>
          <mesh position={[s * 0.68, 0.89, 1.97]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.15, 0.17, 0.12, 28]} />{chrome}</mesh>
          <mesh position={[s * 0.68, 0.89, 2.033]}><circleGeometry args={[0.125, 26]} /><meshBasicMaterial color={new THREE.Color("#FFE9BE").multiplyScalar(night ? 2.4 : 0.92)} /></mesh>
          <Glow pos={[s * 0.68, 0.89, 2.16]} size={night ? 2.4 : 0.5} color="#FFE0A8" k={night ? 0.6 : 0.16} />
          <mesh position={[s * 0.738, 0.98, -0.1]}><boxGeometry args={[0.012, 0.022, 2.3]} />{chrome}</mesh>
          {[1.24, -1.24].map((z) => <Wheel key={z} pos={[s * 0.66, 0.38, z]} r={0.37} turn={turn / 0.45} />)}
        </group>
      ))}
      <mesh position={[0, 1.07, 1.25]}><boxGeometry args={[0.03, 0.03, 1.1]} />{chrome}</mesh>
      {/* جالی */}
      <mesh position={[0, 0.76, 1.94]}><boxGeometry args={[0.72, 0.26, 0.05]} /><meshStandardMaterial color="#141210" roughness={0.7} /></mesh>
      {Array.from({ length: 5 }, (_, i) => <mesh key={i} position={[0, 0.655 + i * 0.052, 1.975]} rotation={[0, 0, Math.PI / 2]}><capsuleGeometry args={[0.011, 0.7, 4, 10]} />{chrome}</mesh>)}
      {[1, -1].map((e) => <mesh key={e} position={[0, 0.5, e * 2.1]} rotation={[0, 0, Math.PI / 2]}><capsuleGeometry args={[0.062, 1.46, 8, 18]} />{chrome}</mesh>)}
      {[-0.36, 0.36].map((x) => <mesh key={x} position={[x, 0.54, 2.15]}><capsuleGeometry args={[0.04, 0.12, 6, 14]} />{chrome}</mesh>)}
      {night && <pointLight position={[0, 1, 3.4]} color="#FFE0A8" intensity={26} distance={12} />}
    </group>
  );
}

/** پیدل مسافر، پیچھے سے: کندھے پر تھیلا، قدم زمین کے ساتھ */
function Walker({ s }: { s: number }) {
  const a = s * 2.35;
  const limb = (x: number, y: number, long: number, r: number, swing: number, color: string) => (
    <group key={`${x}${y}`} position={[x, y, 0]} rotation={[swing, 0, 0]}>
      <mesh position={[0, -long / 2, 0]} castShadow><capsuleGeometry args={[r, long, 6, 14]} /><meshStandardMaterial color={color} roughness={0.9} /></mesh>
    </group>
  );
  return (
    <group position={[0, Math.abs(Math.cos(a)) * 0.035, 0]} rotation={[0.05, 0, Math.sin(a) * 0.012]}>
      {limb(-0.12, 0.88, 0.72, 0.09, Math.sin(a) * 0.52, "#3A3630")}
      {limb(0.12, 0.88, 0.72, 0.09, -Math.sin(a) * 0.52, "#3A3630")}
      {limb(-0.3, 1.46, 0.52, 0.062, -Math.sin(a) * 0.42, "#8C7758")}
      {limb(0.3, 1.46, 0.52, 0.062, Math.sin(a) * 0.3, "#8C7758")}
      <mesh position={[0, 1.13, 0]} scale={[1, 1, 0.68]} castShadow><cylinderGeometry args={[0.235, 0.33, 0.86, 26]} /><meshStandardMaterial color="#8C7758" roughness={0.95} /></mesh>
      <mesh position={[0, 1.54, 0]} scale={[1, 0.5, 0.72]} castShadow><sphereGeometry args={[0.27, 24, 16]} /><meshStandardMaterial color="#8C7758" roughness={0.95} /></mesh>
      <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.065, 0.08, 0.16, 14]} /><meshStandardMaterial color="#A87B58" roughness={0.8} /></mesh>
      <mesh position={[0, 1.88, 0]} scale={[0.88, 1.06, 0.96]} castShadow><sphereGeometry args={[0.165, 26, 20]} /><meshStandardMaterial color="#A87B58" roughness={0.75} /></mesh>
      <mesh position={[0, 1.93, 0.028]} scale={[0.95, 0.98, 1]} castShadow><sphereGeometry args={[0.172, 26, 20]} /><meshStandardMaterial color="#1F1712" roughness={0.95} /></mesh>
      <mesh position={[0.15, 1.06, 0.25]} rotation={[0.1, 0.1, Math.sin(a) * 0.05]} scale={[1, 0.86, 0.5]} castShadow><sphereGeometry args={[0.21, 24, 18]} /><meshStandardMaterial color="#7B4B2A" roughness={0.9} /></mesh>
      <mesh position={[0, 1.4, 0.03]} rotation={[0.06, 0, 0.72]} scale={[1, 1, 0.76]}><torusGeometry args={[0.33, 0.022, 8, 40]} /><meshStandardMaterial color="#4E3018" roughness={0.9} /></mesh>
    </group>
  );
}

export function Travel({ t, dur, items, text, font, tall }: SceneProps) {
  const night = /night/i.test(text);
  const how = /train/i.test(text) ? "train" : /car/i.test(text) ? "car" : "walk";
  const [grass, oak, plant] = useMemo(() => [meadow(), wood(), tree()], []);
  const walk = how === "walk";
  const V = walk ? 1.45 : how === "train" ? 5.6 : 6.6;
  const s = V * t;                       // کتنا راستہ طے ہوا
  const flow = walk ? 1 : -1;            // پیدل: ہم پیچھے ہیں، راستہ ہماری طرف آتا ہے؛ ریل/گاڑی: ہم آگے ہیں
  const zOf = (home: number) => (walk ? loop(home + s) - LONG + 14 : 34 - loop(-home + s));
  const go = ease(t, -0.8, dur + 0.8);
  const ground = useMemo(() => { const g = grass.clone(); g.needsUpdate = true; return g; }, [grass]);
  // eslint-disable-next-line react-hooks/immutability -- three.js texture
  ground.offset.y = (walk ? s : -s) * (ground.repeat.y / 220);
  const [pos, look]: [V3, V3] = walk
    ? [[mix(0.95, -0.55, go), mix(1.5, 2.15, go), mix(tall ? 5.4 : 4.4, tall ? 7 : 6, go)], [mix(0.15, 0, go), mix(tall ? 1.75 : 1.5, tall ? 2.1 : 1.8, go), -4]]
    : [[mix(2.9, 4.3, go), mix(1.15, 2.5, go), mix(tall ? 9.4 : 7, tall ? 11.6 : 9, go)], [mix(tall ? 0.7 : 0.4, tall ? 1.1 : 1.5, go), mix(tall ? 2.1 : 1.7, tall ? 2.3 : 1.7, go), -2]];
  const post = <meshStandardMaterial map={oak} color="#B58A60" roughness={0.65} />;
  return (
    <>
      <Atmosphere bg={night ? "#0A1230" : "#6C98C4"} haze={night ? "#1A2338" : "#EFDDB8"} hazeK={night ? 0.55 : 0.6} fogNear={night ? 16 : 30} fogFar={night ? 90 : 230}
        env={night ? 0.16 : 0.44} bloom={night ? 0.42 : 0.22} threshold={1} exposure={1.08} skyTint={night ? "#A9BCE8" : "#FFFFFF"} skyGain={night ? 0.95 : 1.3} />
      <Cam pos={pos} look={look} t={t} tall={tall} fov={walk ? 36 : 38} shake={how === "train" ? 1.5 : 1} />
      {walk ? <Exit pos={[0, 2, -14]} w={3.4} h={4.4} /> : <Exit pos={[0, 1.7, 1.2]} w={1.3} h={1.6} />}
      <ambientLight intensity={night ? 0.24 : 0.6} color={night ? "#8FA6E0" : "#F2E6D0"} />
      <KeyLight pos={walk ? [-8, 11, -9] : [9, 12, 9]} target={[0, 0, -3]} color={night ? "#A9BDF2" : "#FFE2B0"} intensity={night ? 0.8 : 2.3} span={19} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -60]} receiveShadow><planeGeometry args={[240, 220]} /><meshStandardMaterial map={ground} color={night ? "#8FA08A" : "#D6D09A"} roughness={1} /></mesh>
      {/* دور کی پہاڑیاں */}
      {[[-62, 9], [-24, 6], [16, 8], [58, 11]].map(([x, h]) => <mesh key={x} position={[x, 0, -112]} scale={[36, h, 10]}><sphereGeometry args={[1, 40, 20]} /><meshStandardMaterial color={night ? "#1C2743" : "#75856A"} roughness={1} /></mesh>)}

      {how === "train" ? (
        <>
          <mesh position={[0, 0.015, -60]} receiveShadow><boxGeometry args={[3.1, 0.09, 220]} /><meshStandardMaterial color="#776B5C" roughness={1} /></mesh>
          <Many count={150} place={(i, o) => { o.position.set(0, 0.09, zOf(i)); o.rotation.set(0, rnd(`sl${i}`, -0.03, 0.03), 0); o.scale.set(2.25, 0.1, 0.3); }}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#4C3626" roughness={0.95} /></Many>
          {[-0.72, 0.72].map((x) => <mesh key={x} position={[x, 0.2, -60]} castShadow><boxGeometry args={[0.09, 0.13, 220]} /><meshStandardMaterial color="#8D8A86" roughness={0.28} metalness={0.95} /></mesh>)}
          {/* تار کے کھمبے: رفتار ان سے محسوس ہوتی ہے */}
          <Many count={12} place={(i, o) => { o.position.set(-3.6, 2.7, zOf(i * 12.5)); o.rotation.set(0, 0, 0); o.scale.set(0.17, 5.4, 0.17); }}><boxGeometry args={[1, 1, 1]} />{post}</Many>
          <Many count={12} place={(i, o) => { o.position.set(-3.6, 4.9, zOf(i * 12.5)); o.rotation.set(0, 0, 0); o.scale.set(1.5, 0.12, 0.12); }}><boxGeometry args={[1, 1, 1]} />{post}</Many>
          {[-4.25, -2.95].map((x) => <mesh key={x} position={[x, 5, -60]}><boxGeometry args={[0.018, 0.018, 220]} /><meshBasicMaterial color="#2A2520" /></mesh>)}
        </>
      ) : (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, -60]} receiveShadow><planeGeometry args={[walk ? 2.5 : 5.6, 220]} /><meshStandardMaterial color={walk ? "#A67F55" : "#4B4A49"} roughness={0.96} /></mesh>
          {!walk && <Many count={38} shadow={false} place={(i, o) => { o.position.set(-1.5, 0.016, zOf(i * (LONG / 38))); o.rotation.set(-Math.PI / 2, 0, 0); o.scale.set(0.13, 1.8, 1); }}><planeGeometry args={[1, 1]} /><meshStandardMaterial color="#EFE8D4" roughness={0.9} /></Many>}
          <Many count={walk ? 240 : 90} place={(i, o) => { // راہ کے کنارے کے پتھر
            const side = i % 2 ? 1 : -1;
            const k = rnd(`ks${i}`, 0.03, walk ? 0.1 : 0.16);
            o.position.set(side * ((walk ? 1.2 : 2.95) + rnd(`kx${i}`, -0.25, 0.5)), k * 0.4, zOf(rnd(`kz${i}`, 0, LONG)));
            o.rotation.set(rnd(`ka${i}`, 0, 3), rnd(`kb${i}`, 0, 3), 0);
            o.scale.set(k * 1.4, k, k * 1.2);
          }} tint={(i, c) => c.set(["#8E8270", "#A3957E", "#766B5C"][i % 3])}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial roughness={1} /></Many>
        </>
      )}
      <Many count={64} place={(i, o) => {
        const side = i % 2 ? 1 : -1;
        const out = side > 0 && !walk ? rnd(`vx${i}`, 9.5, 24) : rnd(`vx${i}`, walk ? 3.6 : 6, walk ? 15 : 20);
        o.position.set(side * out, 0, zOf(i * (LONG / 64) + rnd(`vz${i}`, -1, 1)));
        o.rotation.set(0, rnd(`vr${i}`, 0, 6), Math.sin(t * 1.4 + i) * 0.015);
        o.scale.setScalar(rnd(`vs${i}`, 1.1, 2.3));
      }}><primitive object={plant} attach="geometry" /><meshStandardMaterial vertexColors roughness={0.95} color={night ? "#8E9CC0" : "#FFFFFF"} /></Many>

      {how === "train" ? <Train t={t} turn={s} night={night} /> : how === "car" ? <group position={[0.9, 0, 0]}><Car t={t} turn={s} night={night} /></group> : <Walker s={s} />}

      {/* تختیاں: ہر نام اپنے لفظ پر سامنے آتا ہے، پھر راستے کے ساتھ گزر جاتا ہے */}
      {items.filter((it) => it.label).map((it, i) => {
        const gone = t - it.at;
        const side = walk ? (i % 2 ? 1 : -1) : 1;
        const x = walk ? side * (tall ? 1.35 : 2.1) : tall ? 2.95 : 3.5;
        const z = (walk ? -4.6 : tall ? 3.2 : 1.6) + flow * V * (gone > 0 ? gone * 0.3 + Math.min(gone, 3) ** 2 * 0.16 + Math.max(0, gone - 3) * 0.7 : gone);
        const k = ease(t, it.at - 0.55, it.at + 0.05) * (1 - ease(t, dur - 0.7, dur - 0.45));
        const high = walk ? 2.35 : 2.45;
        const fades = 1 - ease(t, (items[i + 1]?.at ?? 99) - 0.3, (items[i + 1]?.at ?? 99) + 0.1); // نئی تختی کے پیچھے پرانا نام نہ جھانکے
        if (z > pos[2] - 1.2 || z < -70 || k <= 0) return null;
        return (
          <group key={i} position={[x, 0, z]}>
            {[-0.5, 0.5].map((q) => <mesh key={q} position={[q, high / 2, -0.06]} castShadow><boxGeometry args={[0.1, high, 0.1]} />{post}</mesh>)}
            <Label text={it.label} font={font} pos={[0, high, 0.36]} h={tall ? 0.42 : 0.46} color="#FFF3D8" k={k * fades} face plate />
          </group>
        );
      })}
      <Dust t={t} count={night ? 160 : 70} box={[16, night ? 5 : 2.4, 22]} center={[0, night ? 2.4 : 1.2, -3]} color={night ? "#B9C8F0" : "#FFE3AE"} size={0.018} />
    </>
  );
}
