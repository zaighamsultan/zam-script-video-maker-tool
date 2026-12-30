// "evolution": زمانہ چلتا ہوا۔ کیمرہ سالوں کی سڑک پر اڑتا ہے: دن رات تیزی سے گزرتے ہیں، کچی راہ پکی سڑک بنتی ہے،
// جھونپڑیاں عمارتیں بن جاتی ہیں، اور ہر دور کی اصلی تصویر (پہلی بھوری، آخری رنگین) اپنے لفظ پر سامنے آتی ہے۔
import { useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Clip, canvasTexture, useClips, wood, type ClipProps } from "./heritage";
import { Atmosphere, Cam, Dust, KeyLight, Label, Many, clamp01, ease, mix, rnd, track, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";
import { meadow } from "./nature";

const GAP = 13;
const NIGHTS = 3; // ایک دور سے دوسرے تک اتنے دن رات

const tint = (a: string, b: string, k: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), clamp01(k)).getHexString()}`;

function paintMix(over: number) { // پرانی تصویر بھوری، نئی رنگین
  return (shader: { fragmentShader: string }) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      float grey = dot(diffuseColor.rgb, vec3(.3, .59, .11));
      diffuseColor.rgb = mix(diffuseColor.rgb, grey * vec3(1.16, .9, .62) + vec3(.02, .012, .004), ${over.toFixed(3)});`);
  };
}

export function tree() {
  const paint = (g: THREE.BufferGeometry, c: string) => {
    const flat = g.index ? g.toNonIndexed() : g;
    const k = new THREE.Color(c);
    flat.setAttribute("color", new THREE.BufferAttribute(new Float32Array(Array.from({ length: flat.attributes.position.count * 3 }, (_, i) => [k.r, k.g, k.b][i % 3])), 3));
    return flat;
  };
  // پتوں کے بہت سے چھوٹے کھردرے گچھے: گول کھلونا نہیں، اصلی درخت جیسا کنارہ
  const clump = (i: number) => {
    const g = new THREE.IcosahedronGeometry(rnd(`lr${i}`, 0.24, 0.44), 2);
    const p = g.attributes.position;
    const normal = g.attributes.normal;
    for (let v = 0; v < p.count; v++) {
      normal.setXYZ(v, ...new THREE.Vector3(p.getX(v), p.getY(v), p.getZ(v)).normalize().toArray()); // نرم، پتوں جیسی روشنی
      const id = `${i}${p.getX(v).toFixed(2)}${p.getY(v).toFixed(2)}${p.getZ(v).toFixed(2)}`;
      const k = rnd(id, 0.78, 1.28);
      p.setXYZ(v, p.getX(v) * k, p.getY(v) * k, p.getZ(v) * k);
    }
    const [a, y] = [i * 2.4, i / 46];
    const r = Math.sin(Math.PI * (0.16 + y * 0.8)) * rnd(`lk${i}`, 0.55, 1.05);
    g.translate(Math.cos(a) * r, 1.35 + y * 1.95, Math.sin(a) * r);
    return paint(g, ["#39481F", "#465726", "#55662C", "#2F3D1B", "#626F33"][i % 5]);
  };
  return mergeGeometries([paint(new THREE.CylinderGeometry(0.09, 0.16, 1.7, 9).translate(0, 0.85, 0), "#5A4028"),
    ...Array.from({ length: 46 }, (_, i) => clump(i))])!;
}

const windows = () => canvasTexture(128, 256, (g) => {
  g.fillStyle = "#8D8577";
  g.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 6; x++) {
    g.fillStyle = rnd(`ew${x}${y}`) > 0.55 ? "#FFD894" : "#3A4048";
    g.fillRect(8 + x * 20, 8 + y * 15.4, 12, 9);
  }
});

export function Evolution({ t, dur, items, font, tall, pictures, channels, videoRefs }: SceneProps & ClipProps) {
  const n = items.length;
  const clips = useClips(channels.map((c, i) => (c.video && t > items[i].at - 1.6 && t < (items[i + 1]?.at ?? 999) + 0.7 ? c : null)), channels.map(() => t));
  const [grass, oak, plant, glass] = useMemo(() => [meadow(), wood(), tree(), windows()], []);
  const side = (i: number) => (i % 2 ? 1 : -1);
  const [w, h] = tall ? [3.5, 2.46] : [4.4, 3.1];
  const xOf = (i: number) => side(i) * (tall ? 0.42 : 1.55);
  const near = tall ? 6.5 : 7;
  // کیمرہ ہر تصویر پر اس کے لفظ کے وقت پہنچتا ہے، ذرا ٹھہر کر آہستہ بڑھتا ہے، پھر سال دوڑ پڑتے ہیں
  const legs = items.flatMap((s, i): [number, number][] => {
    const next = items[i + 1]?.at ?? dur + 1.2;
    const stay = Math.max(s.at + 0.15, i + 1 < n ? next - 1.05 : next);
    return [[s.at + 0.05, -i * GAP + near], [stay, -i * GAP + near - 0.85]];
  });
  const z = track(t, [[Math.min(-0.4, items[0].at - 1.6), near + 7], ...legs], 0.3);
  const go = clamp01((near - z) / Math.max(1, (n - 1) * GAP)) * (n - 1); // 0 = پہلا دور
  const here = Math.min(n - 1, Math.max(0, Math.round(go)));
  const day = 0.5 + 0.5 * Math.cos(go * NIGHTS * Math.PI * 2);
  const angle = go * NIGHTS * Math.PI * 2;
  const age = n > 1 ? go / (n - 1) : 1;
  const x = track(t, items.map((s, i): [number, number] => [s.at, xOf(i)]), 0.55);
  const look: V3 = [x * 0.86, tall ? 1.55 : 1.95, z - 6];
  const length = (n - 1) * GAP + 60;
  const mid = -((n - 1) * GAP) / 2;
  const dusk = clamp01(1 - Math.abs(day - 0.42) * 3);
  return (
    <>
      <Atmosphere bg={tint("#0C1636", "#5F92C6", day)} haze={tint(tint("#28345E", "#F3E2BC", day), "#F08A45", dusk * 0.75)} hazeK={0.55} fogNear={16} fogFar={74} env={mix(0.14, 0.46, day)} bloom={0.24} threshold={1} exposure={1.08} skyTint={tint(tint("#1B2547", "#FFFFFF", day), "#FFAE78", dusk * 0.6)} />
      <Cam pos={[x * 0.12, tall ? 2.25 : 2.1, z]} look={look} t={t} tall={tall} fov={40} />
      <Exit pos={[xOf(n - 1), tall ? 2.3 : 2.45, -(n - 1) * GAP + 0.05]} w={w} h={h * 0.84} />
      <ambientLight intensity={mix(0.22, 0.62, day)} color={tint("#7F97D8", "#F4E6CC", day)} />
      <KeyLight pos={[Math.sin(angle) * 14 - 5, 9 + 5 * day, z + 6]} target={[0, 0, z - 7]} color={tint("#8FA6E8", "#FFE4B0", day)} intensity={mix(0.5, 2.3, day)} span={17} />
      {/* سورج: ہر دن ایک چکر */}
      <mesh position={[Math.sin(angle) * 52, Math.cos(angle) * 24 + 1, z - 88]}><sphereGeometry args={[3.4, 30, 22]} /><meshBasicMaterial color={new THREE.Color("#FFD58A").multiplyScalar(1.5)} fog={false} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, mid]} receiveShadow><planeGeometry args={[220, length + 120]} /><meshStandardMaterial map={grass} color={tint("#E8C98A", "#C9D8A0", age)} roughness={1} /></mesh>
      {/* راہ: مٹی، پھر پتھر، پھر پکی سڑک */}
      {items.map((_, i) => {
        const k = n > 1 ? i / (n - 1) : 1;
        const from = i ? -i * GAP + GAP / 2 : 26;
        const to = i + 1 < n ? -i * GAP - GAP / 2 : -i * GAP - 70;
        return (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, (from + to) / 2]} receiveShadow><planeGeometry args={[4.4, from - to]} /><meshStandardMaterial color={k < 0.34 ? "#A27B50" : k < 0.67 ? "#8C8172" : "#4A4A4C"} roughness={0.95} /></mesh>
        );
      })}
      <Many count={36} shadow={false} place={(i, o) => {
        const pz = -((n - 1) * GAP * 0.62) - i * 2.6;
        o.position.set(0, 0.015, pz);
        o.rotation.set(-Math.PI / 2, 0, 0);
        o.scale.set(0.13, 1.3, 1);
      }}><planeGeometry args={[1, 1]} /><meshStandardMaterial color="#EDE6D2" roughness={0.9} /></Many>
      <Many count={64} place={(i, o) => {
        const s = i % 2 ? 1 : -1;
        const pz = 12 - Math.floor(i / 2) * (length / 32);
        o.position.set(s * rnd(`tx${i}`, 5.6, 13), 0, pz);
        o.rotation.set(0, rnd(`tr${i}`, 0, 6), Math.sin(t * 1.4 + i) * 0.015);
        o.scale.setScalar(rnd(`ts${i}`, 1, 2.1));
      }}><primitive object={plant} attach="geometry" /><meshStandardMaterial vertexColors roughness={0.95} /></Many>
      {/* بستی بڑھتی ہے: نیچے گھروں سے اونچی عمارتیں */}
      <Many count={56} place={(i, o) => {
        const s = i % 2 ? 1 : -1;
        const q = Math.floor(i / 2) / 27;
        const high = mix(1.5, 17, Math.max(0, q - 0.22) ** 1.5) * rnd(`bh${i}`, 0.7, 1.35);
        const pz = 4 - q * (length - 12);
        o.position.set(s * rnd(`bx${i}`, 15, 27), high / 2, pz);
        o.rotation.set(0, rnd(`br${i}`, -0.2, 0.2), 0);
        o.scale.set(rnd(`bw${i}`, 2.2, 4), high, rnd(`bd${i}`, 2.2, 4));
      }} tint={(i, c) => c.set(["#C9A982", "#B79A78", "#D6C3A2", "#A9A39A"][i % 4])}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial map={glass} roughness={0.8} /></Many>

      {items.map((s, i) => {
        const old = n > 1 ? 1 - i / (n - 1) : 0;
        const up = ease(t, s.at - 0.95, s.at + 0.05);
        const next = items[i + 1]?.at ?? 99;
        const y = tall ? 2.2 : 2.35;
        // اگلے دور کی طرف نکلتے ہی یہ تختہ دروازے کی طرح کھل جاتا ہے، کیمرہ اس میں سے گزرتا ہے
        const open = i + 1 < n ? ease(t, next - 1.2, next - 0.62) : 0;
        const hinge = side(i) * (w / 2 + 0.12);
        const post = <meshStandardMaterial map={oak} color="#C39A70" roughness={0.6} />;
        return (
          <group key={i} position={[xOf(i) + hinge + side(i) * open * 1.5, mix(i ? -1.1 : 0, 0, up), -i * GAP]} rotation={[mix(-0.5, 0, i ? up : 1), -side(i) * (tall ? 0.05 : 0.2) - side(i) * open * 1.42, 0]}><group position={[-hinge, 0, 0]}>
            {[-1, 1].map((k) => <mesh key={k} position={[k * (w / 2 + 0.12), 1.9, -0.08]} castShadow><boxGeometry args={[0.16, 4.1, 0.16]} />{post}</mesh>)}
            {[-1, 1].map((k) => <mesh key={k} position={[0, y + k * (h / 2 + 0.1), -0.02]} castShadow><boxGeometry args={[w + 0.42, 0.2, 0.2]} />{post}</mesh>)}
            <mesh position={[0, y, -0.07]} castShadow><boxGeometry args={[w + 0.12, h + 0.12, 0.06]} /><meshStandardMaterial color="#D9CBAA" roughness={0.9} /></mesh>
            <Clip i={i} clips={clips} refs={videoRefs}>{(tex) => {
              const map = tex ?? pictures[i];
              return (
                <mesh position={[0, y, 0]}><planeGeometry args={[w, h]} />
                  {map ? <meshBasicMaterial key="map" map={map} fog={false} toneMapped={false} color={new THREE.Color().setScalar(mix(0.55, 0.96, day))} onBeforeCompile={paintMix(old)} customProgramCacheKey={() => `old${old.toFixed(3)}`} />
                    : <meshStandardMaterial key="plain" color="#8A7355" roughness={0.9} />}
                </mesh>
              );
            }}</Clip>
            <Label text={s.label} font={font} pos={[0, y - h / 2 - 0.12, 0.2]} h={tall ? 0.46 : 0.44} color="#FFF1D2" plate k={ease(t, s.at - 0.1, s.at + 0.25) * (1 - ease(t, next - 0.5, next - 0.2)) * (1 - ease(t, dur - 0.8, dur - 0.55)) * (Math.abs(here - i) < 1 ? 1 : 0)} />
          </group></group>
        );
      })}
      <Dust t={t} count={220} box={[18, 7, 26]} center={[0, 3, z - 9]} color="#FFE3AE" size={0.022} />
    </>
  );
}

/** اوپر چلتی گنتی: "100 Years" → 100 سے Today تک؛ "1920 - 2020" → سال؛ عدد نہ ہو تو کچھ نہیں */
export function yearCount(text: string, items: { at: number }[], t: number): { big: string; small: string } | null {
  const said = (text.match(/\d[\d,]*/g) ?? []).map((x) => Number(x.replace(/,/g, "")));
  if (!said.length || items.length < 2) return null;
  const k = track(t, items.flatMap((s, i): [number, number][] => [[i ? s.at - 0.05 : s.at, i / (items.length - 1)], [Math.max(s.at + 0.05, (items[i + 1]?.at ?? s.at + 9) - 1), i / (items.length - 1)]]), 0.25);
  // "1956 - Today": ایک ہی سن، اور آگے آج تک؛ یہ "1956 years ago" نہیں
  if (said.length === 1 && said[0] > 999 && said[0] < 2200 && !/year|saal|سال|ago/i.test(text)) {
    return k > 0.985 ? { big: "Today", small: "" } : { big: String(Math.round(mix(said[0], new Date().getFullYear(), clamp01(k)))), small: "" };
  }
  if (said.length > 1 && said[0] > 999) return { big: String(Math.round(mix(said[0], said[1], clamp01(k)))), small: "" };
  const left = Math.round(said[0] * (1 - clamp01(k)));
  return left > 0 ? { big: left.toLocaleString("en-US"), small: left === 1 ? "year ago" : "years ago" } : { big: "Today", small: "" };
}
