// اصلی clips اور تصویریں ایک ہی 3D دنیا میں: کیمرہ بغیر کٹ کے ایک سے دوسری تک اڑتا ہے، اس میں اترتا ہے، پیچھے ہٹتا ہے۔
// - footage: ہر چیز اپنے لفظ پر سامنے؛ کیمرہ کبھی پوری تصویر، کبھی اس کے اندر، کبھی ترچھا
// - ایک جیسی دو تصویریں اوپر نیچے رکھی ہوں تو اوپر والی جل کر کھلتی ہے اور نیچے سے اگلی نکلتی ہے
// - compare: پہلی چیز، پھر دوسری اس کے ساتھ اور اس سے بڑی
import { useMemo } from "react";
import * as THREE from "three";
import type { EditLook } from "../types";
import type { Shot } from "./footage";
import { Exit } from "./bridge";
import { canvasTexture, Clip, Plant, planks, plaster, useClips, useLeaf, wood, type ClipProps } from "./heritage";
import { Atmosphere, Cam, Dust, KeyLight, Label, clamp01, ease, mix, rnd, type MotionItem, type V3 } from "./kit";

const FOV = 34;
const TALL = 4;      // کھڑی تصویر کی اونچائی
const EYE = 3.4;     // تصویروں کا بیچ زمین سے

export interface Panel { src: string; video: boolean; aspect: number; from: number; to: number; zero: number; trim: number; speed: number; bright: number }
interface Placed extends Panel { w: number; h: number; pos: V3; yaw: number; roll: number; under: boolean } // under: پچھلی تصویر کے عین نیچے، اسی فریم میں

/** shots سے الگ الگ تصویریں (ایک تصویر پر کیمرہ کئی بار آ سکتا ہے) */
export function panelsOf(shots: Shot[]): { panels: Panel[]; which: number[] } {
  const panels: Panel[] = [];
  const which = shots.map((s) => {
    if (!s.pic?.src) return Math.max(0, panels.length - 1);
    let i = panels.findIndex((p) => p.src === s.pic!.src);
    if (i < 0) {
      panels.push({ src: s.pic.src, video: s.pic.mediaKind === "video", aspect: s.pic.aspect ?? 1.6, from: s.from, to: s.to, zero: s.zero, trim: s.trim, speed: s.speed, bright: s.bright });
      i = panels.length - 1;
    }
    panels[i].to = Math.max(panels[i].to, s.to);
    return i;
  });
  return { panels, which };
}

const sized = (aspect: number, k = 1): [number, number] => {
  const h = Math.min(TALL, 6.8 / aspect) * k;
  return [h * aspect, h];
};

function lay(panels: Panel[], look: EditLook, seed: number): Placed[] {
  let edge = 0;
  const out: Placed[] = [];
  panels.forEach((p, i) => {
    const [w, h] = sized(p.aspect);
    const up = out[i - 1];
    // ہر دوسرا جوڑ: دونوں کی شکل ایک ہو تو اگلی اسی کے نیچے (باقی جوڑوں پر کیمرہ ساتھ والی تک اڑتا ہے)
    if (up && !up.under && Math.abs(up.aspect / p.aspect - 1) < 0.06 && (i + seed) % 4 !== 3) {
      out.push({ ...p, w: up.w, h: up.h, pos: [up.pos[0], up.pos[1], up.pos[2]], yaw: up.yaw, roll: up.roll, under: true });
      return;
    }
    const x = i ? edge + 1.25 + w / 2 : 0;
    edge = x + w / 2;
    const s = (i + seed) % 2 ? 1 : -1;
    const deep = look === "cinema";
    out.push({ ...p, w, h, under: false, pos: [x, EYE + (i ? s * (deep ? 0.55 : 0.3) : 0), deep ? -1.6 * ((i * 2 + seed) % 3) : 0.16], yaw: deep ? s * rnd(`jy${i}${seed}`, 0.12, 0.34) : 0,
      roll: look === "album" ? s * 0.035 : look === "archive" ? s * 0.014 : 0 });
  });
  return out;
}

const BURN = 1.15; // اگلی تصویر کے وقت سے اتنا پہلے جلنا شروع
/** جلنے کا نقشہ: روشن = پہلے جلے؛ بیچ کے پاس سے شروع، کٹے پھٹے کنارے */
const embers = (seed: number) => {
  const N = 256;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  const img = g.createImageData(N, N);
  const [cx, cy] = [rnd(`bx${seed}`, 0.34, 0.66), rnd(`by${seed}`, 0.38, 0.62)];
  const wave = (x: number, y: number, f: number, k: number) => Math.sin(x * f + k * 1.7 + 2.2 * Math.sin(y * f * 0.7 + k)) * Math.sin(y * f * 1.1 + k * 2.3 + 1.8 * Math.sin(x * f * 0.8 + k * 3));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [u, v] = [x / N, y / N];
    const far = Math.hypot(u - cx, v - cy) / 0.92;
    const n = wave(u, v, 9, seed) * 0.5 + wave(u, v, 21, seed + 4) * 0.3 + wave(u, v, 47, seed + 9) * 0.2;
    const k = Math.max(2, Math.min(253, (far * 0.82 + 0.09 + n * 0.11) * 255));
    img.data.set([k, k, k, 255], (y * N + x) * 4);
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
};

/** کیمرہ اس تصویر کے سامنے کہاں ہو: near = تصویر سے فریم بھر جائے، far = پوری تصویر، frame سمیت */
function stand(p: Placed, tall: boolean) {
  const half = Math.tan((Math.min(88, tall ? FOV * 1.75 : FOV) * Math.PI) / 360);
  const wide = half * (tall ? 9 / 16 : 16 / 9);
  const [byH, byW] = [p.h / 2 / half, p.w / 2 / wide];
  const far = Math.max(byH * (tall ? 1.42 : 1.36), byW * 1.16);
  return { near: Math.max(Math.min(byH, byW) * 0.93, far * 0.5), far, half };
}
const from = (p: Placed, dist: number, yaw: number, up: number): V3 => {
  const a = p.yaw + yaw;
  return [p.pos[0] + Math.sin(a) * dist, p.pos[1] + up, p.pos[2] + Math.cos(a) * dist];
};

interface Pose { pos: V3; look: V3 }
function poseOf(s: Shot, p: Placed, t: number, tall: boolean): Pose {
  const { near, far, half } = stand(p, tall);
  const k = clamp01((t - s.from + 0.3) / Math.max(1.4, s.to - s.from + 0.6));
  const e = 1 - (1 - k) ** 1.7; // پہنچتے ہی تیز، پھر دیر تک آہستہ، مگر کبھی رکتا نہیں
  const side = s.n % 2 ? 1 : -1;
  let [d, yaw, up, dx] = [far, 0, 0, 0];
  if (s.close) { d = mix(near * 0.86, near * 0.66, e); yaw = side * mix(0.1, -0.04, e); up = p.h * 0.1; }
  else if (s.move === "in") { d = mix(far * 1.06, near, e); yaw = side * mix(0.42, 0.02, e); }
  else if (s.move === "out") { d = mix(near * 0.9, far * 1.04, e); yaw = side * mix(0, 0.3, e); }
  else { d = mix(far * 0.98, mix(near, far, 0.35), e); yaw = (s.move === "left" ? -1 : 1) * mix(0.4, -0.16, e); dx = (s.move === "left" ? 1 : -1) * mix(-0.05, 0.05, e) * p.w; }
  // پوری تصویر نظر آ رہی ہو تو ذرا اوپر: نیچے نام اور captions کی جگہ
  const low = clamp01((d - near) / Math.max(0.01, far - near)) * half * d * (tall ? 0.24 : 0.14);
  const pos = from(p, d, yaw, up + mix(0.25, 0, e) - low);
  return { pos: [pos[0] + dx, pos[1], pos[2]], look: [p.pos[0] + dx, p.pos[1] + up - low, p.pos[2]] };
}

const lerp = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

function camera(shots: Shot[], which: number[], panels: Placed[], t: number, tall: boolean): Pose {
  let now = 0;
  while (now + 1 < shots.length && t >= shots[now + 1].from + 0.16) now++;
  const a = poseOf(shots[now], panels[which[now]], t, tall);
  const next = shots[now + 1];
  if (!next) return a;
  // پہنچنے سے پہلے ہی کیمرہ اگلی تصویر کی طرف جھکنے لگتا ہے: اس کا کنارہ نظر آئے
  const lean = 0.13 * ease(t, Math.max(shots[now].from + 0.5, next.from - 1.7), next.from - 0.55);
  const k = lean + (1 - lean) * ease(t, next.from - 0.62, next.from + 0.16);
  if (k <= 0) return a;
  const b = poseOf(next, panels[which[now + 1]], t, tall);
  const swing = Math.sin(Math.PI * k) * (which[now] === which[now + 1] || panels[which[now + 1]].under ? 0 : 1.5); // ذرا پیچھے ہٹ کر، دونوں کو دیکھتے ہوئے
  const pos = lerp(a.pos, b.pos, k);
  return { pos: [pos[0], pos[1] + swing * 0.12, pos[2] + swing], look: lerp(a.look, b.look, k) };
}

const film = () => canvasTexture(64, 512, (g) => { // فلم کی پٹی کے سوراخ
  g.fillStyle = "#15110D";
  g.fillRect(0, 0, 64, 512);
  g.fillStyle = "#D8C9A6";
  for (let y = 12; y < 512; y += 64) g.fillRect(16, y, 32, 40);
});

const parchment = () => canvasTexture(1024, 1024, (g) => { // پرانا نقشہ نما کاغذ
  g.fillStyle = "#BFAD88";
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) {
    const [x, y, r] = [rnd(`qx${i}`, 0, 1024), rnd(`qy${i}`, 0, 1024), rnd(`qr${i}`, 30, 190)];
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    const c = rnd(`qc${i}`) > 0.5 ? "96,66,34" : "232,214,176";
    s.addColorStop(0, `rgba(${c},.1)`);
    s.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = s;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = "rgba(84,54,24,.22)";
  g.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 128) { g.strokeRect(i, -4, 0.5, 1040); g.strokeRect(-4, i, 1040, 0.5); }
}, [5, 2]);

function Frame({ p, look, grain, holes, accent, children }: { p: Placed; look: EditLook; grain: THREE.Texture; holes: THREE.Texture; accent: string; children: React.ReactNode }) {
  const bar = (x: number, y: number, w: number, h: number, d: number, m: React.ReactNode, z = 0) => <mesh key={`${x},${y}`} position={[x, y, z]} castShadow receiveShadow><boxGeometry args={[w, h, d]} />{m}</mesh>;
  const oak = <meshStandardMaterial map={grain} color="#C79A72" roughness={0.42} />;
  return (
    <group position={p.pos} rotation={[0, p.yaw, p.roll]}>
      {children}
      {!p.under && look === "wall" && <>
        {bar(0, 0, p.w + 0.36, p.h + 0.36, 0.05, <meshStandardMaterial color="#D8CBAF" roughness={0.9} />, -0.05)}
        {[-1, 1].map((s) => bar(0, s * (p.h / 2 + 0.25), p.w + 0.68, 0.18, 0.2, oak))}{[-1, 1].map((s) => bar(s * (p.w / 2 + 0.25), 0, 0.18, p.h + 0.34, 0.2, oak))}
      </>}
      {!p.under && look === "album" && <>
        {bar(0, 0, p.w + 0.26, p.h + 0.26, 0.03, <meshStandardMaterial color="#D9CFB9" roughness={0.95} />, -0.04)}
        {[-1, 1].map((s) => <mesh key={s} position={[s * (p.w / 2), p.h / 2 + 0.05, 0.03]} rotation={[0, 0, -s * 0.72]}><planeGeometry args={[0.8, 0.24]} /><meshStandardMaterial color="#CDB67C" transparent opacity={0.86} roughness={0.9} /></mesh>)}
      </>}
      {!p.under && look === "archive" && <>
        {bar(0, 0, p.w + 0.12, p.h + 0.12, 0.04, <meshStandardMaterial color="#15110D" roughness={0.6} />, -0.04)}
        {[-1, 1].map((s) => bar(s * (p.w / 2 + 0.24), 0, 0.38, p.h + 0.12, 0.05, <meshStandardMaterial map={holes} roughness={0.6} />, -0.02))}
      </>}
      {!p.under && look === "cinema" && <>
        {bar(0, 0, p.w + 0.1, p.h + 0.1, 0.16, <meshStandardMaterial color="#1B1511" roughness={0.35} metalness={0.5} />, -0.1)}
        {[-1, 1].map((s) => <mesh key={s} position={[0, s * (p.h / 2 + 0.035), -0.01]}><boxGeometry args={[p.w + 0.1, 0.022, 0.03]} /><meshBasicMaterial color={accent} /></mesh>)}
      </>}
    </group>
  );
}

function World({ look, width, t, grain }: { look: EditLook; width: number; t: number; grain: THREE.Texture }) {
  const [back, floor] = useMemo(() => [
    look === "album" ? planks([5, 2], [104, 62, 33]) : look === "wall" ? plaster([6, 1.8]) : look === "archive" ? parchment() : null,
    planks([12, 5], look === "cinema" ? [58, 38, 25] : [122, 76, 42])], [look]);
  const leaf = useLeaf();
  const mid = width / 2 - 1;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[mid, 0, 6]} receiveShadow><planeGeometry args={[width + 60, 40]} /><meshStandardMaterial map={floor} roughness={0.4} metalness={0.05} envMapIntensity={0.6} /></mesh>
      {back && <>
        <mesh position={[mid, 5.5, -0.12]} receiveShadow><planeGeometry args={[width + 60, 16]} /><meshStandardMaterial map={back} color={look === "wall" ? "#D8C2A0" : "#FFFFFF"} roughness={0.92} /></mesh>
        <mesh position={[mid, 0.24, 0]}><boxGeometry args={[width + 60, 0.48, 0.16]} /><meshStandardMaterial map={grain} roughness={0.5} /></mesh>
        {/* کھڑکی سے آتی دھوپ میں ہلتی شاخوں کا سایہ دیوار پر */}
        {Array.from({ length: Math.min(70, Math.ceil(width * 3.2) + 12) }, (_, i) => (
          <mesh key={i} geometry={leaf} castShadow scale={rnd(`js${i}`, 1.4, 2.8)} position={[-11 + rnd(`jx${i}`, 0, width + 12), rnd(`jh${i}`, 8.4, 12.5), rnd(`jz${i}`, 6, 8.5)]}
            rotation={[rnd(`ja${i}`, 0, 3) + Math.sin(t * 1.1 + i) * 0.09, rnd(`jb${i}`, 0, 6), rnd(`jc${i}`, 0, 6) + Math.sin(t * 0.8 + i * 2) * 0.07]}>
            <meshBasicMaterial colorWrite={false} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </>}
      {!back && Array.from({ length: Math.ceil(width / 5) + 3 }, (_, i) => ( // پیچھے دور روشنی کے ستون: گہرائی
        <mesh key={i} position={[-7 + i * 5 + rnd(`cx${i}`, -1, 1), 5, -9 - rnd(`cz${i}`, 0, 5)]}><boxGeometry args={[rnd(`cw${i}`, 0.5, 1.5), 14, 0.6]} /><meshStandardMaterial map={grain} color="#8A6544" roughness={0.7} /></mesh>
      ))}
    </>
  );
}

export interface JourneyProps extends ClipProps {
  t: number; dur: number; tall: boolean; look: EditLook; seed: number; accent: string; shots: Shot[]; panels: Panel[]; which: number[];
  versus?: { items: MotionItem[]; font: string };
}

export function Journey({ t, dur, tall, look, seed, accent, shots, panels, which, versus, pictures, channels, videoRefs }: JourneyProps) {
  const placed = useMemo((): Placed[] => {
    const list = lay(panels, look, seed);
    if (!versus || list.length < 2) return list;
    const [a, b] = list;
    [a.w, a.h] = sized(a.aspect, tall ? 0.72 : 0.8);
    [b.w, b.h] = sized(b.aspect, tall ? 1.02 : 1.12);
    a.yaw = b.yaw = 0;
    a.pos = tall ? [-0.35, EYE + 2.3 + a.h / 2, 0.16] : [0, EYE, 0.16];
    b.pos = tall ? [0.12, EYE + 1.55 - b.h / 2, 0.3] : [a.w / 2 + b.w / 2 + 0.75, EYE + 0.1, 0.3];
    a.under = b.under = false;
    return [a, b];
  }, [panels, look, seed, tall, versus]);
  // صرف وہ clips جو ابھی کیمرے کے آس پاس ہیں
  const clips = useClips(channels.map((c, i) => (panels[i].video && t > panels[i].from - 1 && (versus || t < panels[i].to + 0.9) ? c : null)),
    panels.map((p) => p.trim + Math.max(0, t - p.zero) * p.speed));
  const [grain, holes] = useMemo(() => [wood(), film()], []);
  const fire = useMemo(() => placed.map((_, i) => (placed[i + 1]?.under ? embers(seed + i * 7) : null)), [placed, seed]);

  let view: Pose;
  if (versus && placed.length > 1) {
    const [a, b] = placed;
    const at = versus.items[1].at;
    const k = ease(t, at - 0.55, at + 0.75);
    const sa = stand(a, tall);
    const half = sa.half;
    const all: V3 = tall ? [0, (a.pos[1] + a.h / 2 + b.pos[1] - b.h / 2) / 2 - 1.5, 0] : [(a.pos[0] - a.w / 2 + b.pos[0] + b.w / 2) / 2, EYE - 0.42, 0];
    const span = tall ? Math.max((a.h + b.h + 4.4) / 2 / half, (Math.max(a.w, b.w) + 0.9) / 2 / (half * 9 / 16)) : (a.w + b.w + 1.9) / 2 / (half * 16 / 9);
    const p = clamp01(t / Math.max(0.5, at));
    const near: Pose = { pos: from(a, mix(sa.far * 1.02, sa.far * 1.16, p), mix(0.3, 0.08, p), -0.45), look: [a.pos[0], a.pos[1] - 0.45, a.pos[2]] };
    const q = clamp01((t - at) / Math.max(1, dur - at));
    const both: Pose = { pos: [all[0] + mix(-1.3, 0.7, q), all[1] + 0.2, span * mix(1.06, 0.95, q)], look: [all[0] + 0.12 * q, all[1], all[2]] };
    view = { pos: lerp(near.pos, both.pos, k), look: lerp(near.look, both.look, k) };
  } else view = camera(shots, which, placed, t, tall);

  const center = versus && placed.length > 1 ? placed[1] : placed[which[Math.max(0, shots.findLastIndex((s) => t >= s.from))]];
  const width = placed.length ? placed[placed.length - 1].pos[0] + placed[placed.length - 1].w / 2 + 2 : 8;
  const deep = look === "cinema";
  return (
    <>
      <Atmosphere plain bg={deep ? "#0D0A09" : "#2A1D12"} haze={deep ? "#7A4A24" : "#C39A62"} hazeK={deep ? 0.35 : 0.5} fogNear={deep ? 13 : 24} fogFar={deep ? 34 : 60} env={deep ? 0.3 : 0.36} bloom={0.1} threshold={1} exposure={1} />
      <Cam pos={view.pos} look={view.look} t={t} tall={tall} fov={FOV} shake={0.8} />
      {center && <Exit pos={[center.pos[0], center.pos[1] + center.h * 0.06, center.pos[2]]} w={center.w * 0.5} h={center.h * 0.5} />}
      <ambientLight intensity={deep ? 0.5 : 0.75} color="#F2DFC2" />
      <KeyLight pos={[view.look[0] - 5, 12, 11]} target={[view.look[0], 2.6, 0]} color="#FFE2B2" intensity={deep ? 1.3 : 2.1} span={10} />
      {deep && <pointLight position={[view.look[0] + 3, 6, -5]} intensity={70} color="#FF9A48" distance={16} />}
      <World look={look} width={width} t={t} grain={grain} />
      {placed.map((p, i) => {
        // compare کی دوسری چیز اپنے لفظ پر آ کر جمتی ہے
        const drop = versus && i === 1 ? ease(t, versus.items[1].at - 0.55, versus.items[1].at + 0.3) : 1;
        if (drop <= 0) return null;
        // جلنا: 0 = پوری، 1 = راکھ؛ نیچے والی تبھی بنے جب اوپر والی کھلنے لگے
        const next = placed[i + 1]?.under ? placed[i + 1] : null;
        const burnt = next ? ease(t, next.from - BURN, next.from + 0.32) : 0;
        if (p.under && t < p.from - BURN) return null;
        const q: Placed = { ...p, pos: [p.pos[0] + (1 - drop) * (tall ? 0 : 5), p.pos[1] - (1 - drop) * (tall ? 4 : 0), p.pos[2] + (1 - drop) * 2.4], yaw: p.yaw - (1 - drop) * 0.7 };
        return (
          <Frame key={p.src} p={q} look={look} grain={grain} holes={holes} accent={accent}>
            <Clip i={i} clips={clips} refs={videoRefs}>{(tex) => {
              const map = tex ?? pictures[i];
              if (burnt >= 1) return null;
              const z = p.under ? 0.004 : 0.02;
              const line = burnt * 0.98;
              if (map && fire[i] && burnt > 0) return ( // تصویر، اس کے پیچھے دہکتا کنارہ، اور سب سے پیچھے جلا ہوا سیاہ کاغذ
                <>
                  <mesh position={[0, 0, z]}><planeGeometry args={[p.w, p.h]} /><meshBasicMaterial key="burning" map={map} alphaMap={fire[i]} alphaTest={line + 0.024} fog={false} color={new THREE.Color().setScalar(p.bright)} /></mesh>
                  <mesh position={[0, 0, z - 0.003]}><planeGeometry args={[p.w, p.h]} /><meshBasicMaterial alphaMap={fire[i]} alphaTest={line + 0.011} fog={false} color="#24110A" /></mesh>
                  <mesh position={[0, 0, z - 0.006]}><planeGeometry args={[p.w, p.h]} /><meshBasicMaterial alphaMap={fire[i]} alphaTest={line + 0.001} fog={false} color={new THREE.Color("#FF8A2A").multiplyScalar(1.7)} /></mesh>
                </>
              );
              return (
                <mesh position={[0, 0, z]}><planeGeometry args={[p.w, p.h]} />
                  {map ? <meshBasicMaterial key="map" map={map} fog={false} color={new THREE.Color().setScalar(p.bright)} /> : <meshStandardMaterial key="plain" color="#3A2C20" roughness={0.9} />}
                </mesh>
              );
            }}</Clip>
            {versus && <Label text={versus.items[i].label} font={versus.font} pos={[0, -p.h / 2 - 0.05, 0.22]} h={i ? 0.62 : 0.5} color="#FFF1D2" plate k={ease(t, versus.items[i].at + (i ? 0.3 : -0.05), versus.items[i].at + (i ? 0.6 : 0.3)) * (1 - ease(t, dur - 0.8, dur - 0.55))} />}
          </Frame>
        );
      })}
      {!deep && !versus && placed.slice(1).filter((p) => !p.under).map((p, i) => <Plant key={i} pos={[p.pos[0] - p.w / 2 - (tall ? 1.25 : 0.62), 0, tall ? 0.2 : 0.9]} t={t} s={i % 2 ? 1.25 : 1.6} id={`jp${i}`} />)}
      <Dust t={t} count={260} box={[width + 16, 8, 8]} center={[width / 2, 4, 3]} color="#FFE2A8" size={0.016} />
    </>
  );
}
