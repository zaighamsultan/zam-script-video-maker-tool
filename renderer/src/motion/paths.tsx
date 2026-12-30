// "paths": ایک مسافر دوراہے پر، سامنے کئی راستے؛ نام آتے ہی اس راستے پر دھوپ پڑتی ہے اور اس کا لکڑی کا دروازہ کھلتا ہے۔
import { useMemo } from "react";
import * as THREE from "three";
import { wood } from "./heritage";
import { Atmosphere, Cam, Dust, Glow, KeyLight, Label, Many, Person, ease, mix, rnd, track, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";
import { meadow } from "./nature";
import { tree } from "./evolution";

const LIGHT = ["#FFC66A", "#FF9A5A", "#FFE3A0", "#F7B27A", "#FFD58C"];

export function Paths({ t, dur, items, font, tall }: SceneProps) {
  const n = items.length;
  const [grass, oak, plant] = useMemo(() => [meadow(), wood(), tree()], []);
  const reach = tall ? 11 : 13;
  const half = tall ? 0.34 : 0.56; // راستے کتنے پھیلیں
  const angle = (i: number) => (n > 1 ? mix(-half, half, i / (n - 1)) : 0);
  const gate = (i: number): V3 => [Math.sin(angle(i)) * reach, 0, 3 - Math.cos(angle(i)) * reach];
  const on = (i: number) => ease(t, items[i].at - 0.25, items[i].at + 0.45);
  const x = track(t, [[-0.4, gate(0)[0] * 0.5], ...items.map((s, i): [number, number] => [s.at, gate(i)[0] * (tall ? 0.3 : 0.4)]), [items[n - 1].at + 1.3, 0]], 0.4);
  const go = ease(t, -0.8, dur + 0.6);
  const w = tall ? 1.25 : 1.7; // آدھا دروازہ
  const H = tall ? 3.5 : 3.6;
  const post = <meshStandardMaterial map={oak} color="#B58A60" roughness={0.6} />;
  return (
    <>
      <Atmosphere bg="#4E6C94" haze="#FFC98A" hazeK={0.62} fogNear={15} fogFar={60} env={0.36} bloom={0.34} threshold={1} exposure={1.05} />
      <Cam pos={[x * 0.2, mix(3.3, 2.5, go), mix(tall ? 12.6 : 10.6, tall ? 9.6 : 7.9, go)]} look={[x, tall ? 1.5 : 1.75, -4]} t={t} tall={tall} fov={38} />
      <Exit pos={[gate(n - 1)[0], H / 2, gate(n - 1)[2]]} w={w * 2 - 0.3} h={H} />
      <ambientLight intensity={0.42} color="#F6DDC0" />
      <KeyLight pos={[-9, 9, -6]} target={[0, 0, -2]} color="#FFD096" intensity={2.3} span={17} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -20]} receiveShadow><planeGeometry args={[160, 120]} /><meshStandardMaterial map={grass} color="#E3C48A" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 9]} receiveShadow><planeGeometry args={[1.9, 12.4]} /><meshStandardMaterial color="#B8905F" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 3]} receiveShadow><circleGeometry args={[1.5, 40]} /><meshStandardMaterial color="#B8905F" roughness={1} /></mesh>
      <Many count={46} place={(i, o) => {
        const s = i % 2 ? 1 : -1;
        const z = 6 - Math.floor(i / 2) * 1.9;
        const edge = Math.abs(Math.sin(half)) * Math.max(0, 3 - z) * 1.25 + 3.4;
        o.position.set(s * (edge + rnd(`px${i}`, 0, 8)), 0, z + rnd(`pz${i}`, -0.8, 0.8));
        o.rotation.set(0, rnd(`pr${i}`, 0, 6), Math.sin(t * 1.3 + i) * 0.014);
        o.scale.setScalar(rnd(`ps${i}`, 0.9, 2));
      }}><primitive object={plant} attach="geometry" /><meshStandardMaterial vertexColors roughness={0.95} /></Many>

      {items.map((s, i) => {
        const [gx, , gz] = gate(i);
        const k = on(i);
        const color = LIGHT[i % LIGHT.length];
        const turn = -angle(i);
        return (
          <group key={i}>
            <group position={[0, 0.006 + i * 0.002, 3]} rotation={[0, turn, 0]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -reach / 2]} receiveShadow><planeGeometry args={[1.5, reach]} /><meshStandardMaterial color="#B8905F" emissive={color} emissiveIntensity={0.34 * k} roughness={1} /></mesh>
            </group>
            <group position={[gx, 0, gz]} rotation={[0, turn, 0]}>
              {[-1, 1].map((q) => <mesh key={q} position={[q * w, H / 2, 0]} castShadow><boxGeometry args={[0.3, H, 0.34]} />{post}</mesh>)}
              <mesh position={[0, H + 0.12, 0]} castShadow><boxGeometry args={[w * 2 + 0.8, 0.34, 0.42]} />{post}</mesh>
              {/* دروازے کے پیچھے کی روشنی */}
              <mesh position={[0, H / 2, -0.2]}><planeGeometry args={[w * 2 - 0.3, H]} /><meshBasicMaterial color={new THREE.Color(color).multiplyScalar(mix(0.4, 1.35, k))} fog={false} /></mesh>
              {[-1, 1].map((q) => (
                <group key={q} position={[q * (w - 0.15), 0, 0.02]} rotation={[0, q * k * 1.75, 0]}>
                  <mesh position={[(-q * (w - 0.15)) / 2, H / 2, 0]} castShadow><boxGeometry args={[w - 0.17, H - 0.06, 0.1]} /><meshStandardMaterial map={oak} color="#8F6540" roughness={0.6} /></mesh>
                </group>
              ))}
              <Glow pos={[0, H / 2, 0.5]} size={6.5} color={color} k={0.42 * k} />
              <pointLight position={[0, 1.7, 1.4]} color={color} intensity={26 * k} distance={9} />
              <Label text={s.label} font={font} pos={[0, H + 0.95 + (tall && i % 2 ? 0.85 : 0), 0.2]} h={tall ? 0.72 : 0.62} color="#FFF3D8" k={k} face plate />
            </group>
          </group>
        );
      })}
      <Person pos={[0, 0, 4.4]} rot={Math.PI} color="#3B4F6B" t={t} />
      <Dust t={t} count={260} box={[22, 7, 24]} center={[0, 3, -3]} color="#FFDCA0" size={0.026} />
    </>
  );
}
