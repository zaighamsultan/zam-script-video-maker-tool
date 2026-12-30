// network = ایک روشن مرکز سے جڑی دنیا: پرانے workshop میں پیتل کا گھومتا کُرہ (armillary)، نام والے سکّے اس کے سامنے،
// پھر کیمرہ اوپر اٹھتا ہے اور درجنوں پیشے رنگین روشنی سے اسی مرکز سے جڑ جاتے ہیں۔ کوئی 3D انسان نہیں۔
import { useMemo } from "react";
import * as THREE from "three";
import { JobCoins, around, coin, iconFor } from "./crowd";
import { BRASS, BenchTools, Books, Plant, Study, THREADS, wood } from "./heritage";
import { Atmosphere, Beam, Cam, Dust, Glow, KeyLight, Label, alongBeam, ease, mix, rnd, settle, track, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";

const CORE: V3 = [0, 3.15, 0];
const Brass = ({ rough = 0.28 }: { rough?: number }) => <meshStandardMaterial color={BRASS} metalness={0.92} roughness={rough} />;

/** پیتل کے حلقوں والا کُرہ، لکڑی کے پائے پر؛ بیچ کی روشنی = AI */
function Armillary({ t, on, grain }: { t: number; on: number; grain: THREE.Texture }) {
  return (
    <group>
      {([[0.12, 1.5, 0.24], [0.42, 1.05, 0.36], [0.95, 0.3, 0.34], [1.3, 0.34, 0.28]] as const).map(([y, r, h]) => (
        <mesh key={y} position={[0, y, 0]} castShadow receiveShadow><cylinderGeometry args={[r * 0.92, r, h, 44]} /><meshStandardMaterial map={grain} roughness={0.5} /></mesh>
      ))}
      <mesh position={[0, 1.62, 0]} castShadow><cylinderGeometry args={[0.07, 0.12, 0.5, 20]} /><Brass /></mesh>
      <group position={CORE}>
        <mesh rotation={[0, 0.5, 0]} castShadow><torusGeometry args={[1.5, 0.055, 12, 90]} /><Brass /></mesh>
        <group rotation={[0.42, t * 0.55, 0.2]}>
          {[[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2], [1.1, 0.5]].map(([a, b], i) => (
            <mesh key={i} rotation={[a, b, 0]} castShadow><torusGeometry args={[1.36 - i * 0.09, i === 1 ? 0.06 : 0.032, 10, 90]} /><Brass rough={0.22} /></mesh>
          ))}
          <mesh castShadow><cylinderGeometry args={[0.022, 0.022, 2.9, 10]} /><Brass /></mesh>
        </group>
        <mesh><sphereGeometry args={[0.46, 40, 30]} /><meshStandardMaterial color="#FFE7B0" emissive="#FFC25A" emissiveIntensity={0.25 + 0.5 * on} roughness={0.25} /></mesh>
      </group>
    </group>
  );
}

export function Network({ t, dur, items, text, font, tall }: SceneProps) {
  const all = items[items.length - 1];
  const n = items.length;
  const gap = tall ? 2.5 : 3;
  const halfX = ((n - 1) / 2) * gap;
  const place = (i: number): V3 => {
    const x = (i - (n - 1) / 2) * gap;
    return [x, 0, 5 - 0.1 * x * x];
  };
  const [maps, grain, spots] = useMemo(() => [
    items.map((s) => coin(iconFor(s.label), s.label, true)), wood(),
    around(78, [Math.max(halfX + 1.5, 3), 6.2], tall ? [0.74, 1.15] : [1.5, 0.8], 5.4)
      // پودے اور کتابوں کی جگہ خالی، اور دیوار سے پہلے رکیں
      .filter(([x, z]) => z > -8.4 && Math.hypot(x + halfX + 5.6, z - 3.4) > 2.2 && Math.hypot(x - halfX - 5.4, z - 3.6) > 2.6),
  ], []); // eslint-disable-line react-hooks/exhaustive-deps
  const wide = ease(t, all.at + 0.25, all.at + 2);
  const on = ease(t, items[0].at - 0.3, items[0].at + 0.5);
  const camX = track(t, items.map((s, i): [number, number] => [s.at + 0.1, place(i)[0]]), 0.4);
  const drift = (t - all.at) / Math.max(1, dur - all.at);
  return (
    <>
      <Atmosphere bg="#20160D" haze="#C39A62" hazeK={0.45} fogNear={26} fogFar={80} env={0.5} bloom={0.32} threshold={1} />
      <Cam lift={mix(0.05, 0, wide)} fov={42} t={t} tall={tall}
        pos={[mix(camX * 0.86, mix(-0.9, 0.9, drift), wide), mix(2.7, tall ? 20 : 13, wide), mix(tall ? 12.4 : 11.4, tall ? 18.5 : 14.2, wide)]}
        look={[mix(camX * 0.94, 0, wide), mix(1.95, tall ? 0.4 : 0.7, wide), mix(2, tall ? 1.6 : 0.2, wide)]} />
      <ambientLight intensity={0.42} color="#EAD6B4" />
      <Exit pos={CORE} w={2.8} h={2.8} />
      <KeyLight pos={[-7, 14, 11]} color="#FFE6CC" intensity={1.6} span={19} />
      <Study t={t} z={-12} scale={1.6} />
      <Armillary t={t} on={on} grain={grain} />
      <Glow pos={CORE} size={mix(4, 5.5, wide)} color="#FFC25A" k={0.06 + 0.12 * on} />
      <pointLight position={CORE} intensity={mix(4, 14, wide) * (0.3 + on)} color="#FFC070" distance={18} />
      <Label text={text || "AI"} font={font} pos={[0, CORE[1] + 2.3, 0]} h={1.5} color="#FFF0CF" k={wide} face plate />
      {items.map((s, i) => {
        const p = place(i);
        const land = settle(t, s.at - 0.4, 0.5);
        const color = THREADS[i % THREADS.length];
        const to: V3 = [p[0], 1.9, p[2] - 0.1];
        const k = ease(t, s.at + 0.05, s.at + 0.6);
        if (land <= 0 && i) return null;
        return (
          <group key={i}>
            <group position={[p[0], (1 - (i ? land : 1)) * 3, p[2]]} rotation={[0, -p[0] * 0.05, 0]}>
              <mesh position={[0, 0.13, 0]} castShadow receiveShadow><boxGeometry args={[1.5, 0.26, 0.7]} /><meshStandardMaterial map={grain} roughness={0.5} /></mesh>
              <group position={[0, 1.18, 0]} rotation={[-0.14, 0, 0]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[1, 1, 0.14, 56]} /><Brass /></mesh>
                <mesh position={[0, 0, 0.075]}><circleGeometry args={[0.97, 56]} /><meshStandardMaterial map={maps[i]} emissiveMap={maps[i]} emissive="#FFFFFF" emissiveIntensity={0.1 + 0.12 * k} roughness={0.75} metalness={0} /></mesh>
                <mesh position={[0, 0, 0.09]}><ringGeometry args={[1, 1.07, 56]} /><meshBasicMaterial color={new THREE.Color(color).multiplyScalar(1.5)} transparent opacity={k * 0.9} /></mesh>
              </group>
            </group>
            <Beam from={CORE} to={to} lift={1.1} color={color} k={k} width={0.026} heat={1.6} />
            {k >= 1 && [0, 0.5].map((q) => <Glow key={q} pos={alongBeam(CORE, to, 1.1, (t * 0.6 + q + i * 0.17) % 1)} size={0.5} color={color} k={0.9} />)}
          </group>
        );
      })}
      {t > all.at && <JobCoins spots={spots} core={CORE} t={t} at={all.at + 0.3} colors={THREADS} />}
      <Plant pos={[-halfX - 5.6, 0, 3.4]} t={t} s={1.5} />
      <Books pos={[halfX + 5.4, 0, 3.6]} turn={-0.4} />
      <BenchTools x={halfX + 3.4} z={6.4} s={0.8} />
      <Dust t={t} count={240} box={[30, 9, 22]} center={[0, 4, 0]} color="#FFE2A8" size={rnd("nd", 0.02, 0.024)} />
    </>
  );
}
