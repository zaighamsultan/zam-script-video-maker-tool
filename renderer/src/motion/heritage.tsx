// "Premium classic" 3D مناظر: اصلی لکڑی، کھڑکی کی دھوپ، پیچھے درخت، پیتل۔
// gallery = لکڑی کی میز پر اصلی لوگوں کی تصاویر، اوپر سے اترتا AI کا رنگین network
// Study   = باقی 3D مناظر کا کمرہ (پوری اسکرین والی اصلی فوٹیج footage.tsx میں ہے)
// لوگ ہمیشہ اصلی تصویر یا ویڈیو سے آتے ہیں؛ 3D صرف چیزیں اور کمرہ ہیں۔
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Html5Video, Sequence, cancelRender, continueRender, delayRender, getRemotionEnvironment } from "remotion";
import { NoReactInternals } from "remotion/no-react";
import { useVideoTexture } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  Atmosphere, Beam, Cam, Dust, Glow, KeyLight, Label,
  alongBeam, ease, mix, rnd, settle, track, type SceneProps, type V3,
} from "./kit";
import { Exit } from "./bridge";
import { JobCards, wall } from "./crowd";

export const THREADS = ["#3FE0A0", "#4FB8FF", "#FF5A6E", "#FFB32E", "#35E0E0", "#D77BFF"]; // ہر تصویر تک اترتی روشنی کا رنگ
export const BRASS = "#C99A4B";

// ---------------------------------------------------------------- تصاویر

/** تصاویر پہلے لوڈ ہوں، تب تک render رکا رہے */
export function useImages(urls: (string | null)[]) {
  const key = urls.join("|");
  const [state, setState] = useState<{ key: string; list: (THREE.Texture | null)[]; free: () => void } | null>(null);
  useLayoutEffect(() => {
    const handle = delayRender("Loading pictures for 3D scene");
    let open = true;
    const free = () => {
      if (open) continueRender(handle);
      open = false;
    };
    let live = true;
    const loader = new THREE.TextureLoader();
    Promise.all(key.split("|").map((u) => (u
      ? loader.loadAsync(u).then((t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        return t;
      }, () => null)
      : null)))
      .then((list) => { if (live) setState({ key, list, free }); })
      .catch(cancelRender);
    return () => { live = false; free(); };
  }, [key]);
  useEffect(() => { state?.free(); }, [state]); // منظر لگ جانے کے بعد ہی: پہلے چھوڑیں تو خالی تصویر کھنچ جاتی ہے
  return state?.key === key ? state.list : null;
}

// ---------------------------------------------------------------- اصلی clips 3D سطحوں پر

export interface Channel { src: string | null; video: boolean; from: number; to: number; skip?: number; speed?: number } // skip: file کے شروع سے اتنے سیکنڈ چھوڑ کر
export interface ClipProps { pictures: (THREE.Texture | null)[]; channels: Channel[]; videoRefs: React.RefObject<HTMLVideoElement | null>[] }

/** ایک frame کی تصویر تب ہی لی جائے جب اس کی سب clips لگ چکی ہوں اور منظر بن چکا ہو (Stage اور Drawn دیکھیں) */
export class GateState {
  private busy = 0;
  private draw: () => void = () => {};
  /** ایک clip کا انتظار شروع؛ واپس: "آ گئی" */
  wait() {
    let open = true;
    this.busy++;
    return () => {
      if (!open) return;
      open = false;
      this.busy--;
      this.draw();
    };
  }
  watch(draw: () => void) {
    this.draw = draw;
    draw();
  }
  get ready() { return this.busy === 0; }
}
export const Gate = createContext<GateState>(new GateState());

/** منظر کے آخر میں رکھیں: سب clips تیار ہوتے ہی منظر بناتا ہے اور بتاتا ہے کہ یہ frame مکمل ہے */
export function Drawn({ frame, onDrawn }: { frame: number; onDrawn: (frame: number) => void }) {
  const gate = useContext(Gate);
  const advance = useThree((s) => s.advance);
  const warm = useRef(false);
  useLayoutEffect(() => {
    let live = true;
    // پہلے frame میں textures، سائے اور bloom ابھی بن رہے ہوتے ہیں، اس لیے وہ چند بار بنتا ہے
    const draw = (n: number) => {
      if (!live || !gate.ready) return;
      advance(performance.now());
      if (n > 0) { requestAnimationFrame(() => draw(n - 1)); return; }
      warm.current = true;
      onDrawn(frame);
    };
    gate.watch(() => draw(warm.current ? 0 : 3));
    return () => { live = false; };
  }, [frame, gate, advance, onDrawn]);
  return null;
}

/** render: ہر ویڈیو کا عین اسی لمحے کا frame لائیں، پھر Drawn منظر دوبارہ بناتا ہے */
export function useClips(channels: (Channel | null)[], seconds: number[]) {
  const rendering = getRemotionEnvironment().isRendering;
  const key = channels.map((c, i) => (rendering && c?.video && c.src
    ? NoReactInternals.getOffthreadVideoSource({ src: c.src, currentTime: Math.max(0, seconds[i]), transparent: false, toneMapped: true }) : "")).join("\n");
  const gate = useContext(Gate);
  const [shot, setShot] = useState<{ list: (THREE.Texture | null)[]; done: () => void } | null>(null);
  useLayoutEffect(() => {
    if (!key.trim()) return;
    const done = gate.wait();
    let live = true;
    let list: (THREE.Texture | null)[] = [];
    const loader = new THREE.TextureLoader();
    Promise.all(key.split("\n").map((u) => (u ? loader.loadAsync(u) : null))).then((all) => {
      list = all;
      for (const x of all) if (x) x.colorSpace = THREE.SRGBColorSpace;
      if (live) setShot({ list, done });
    }).catch((e) => { if (live) cancelRender(e); });
    return () => { live = false; list.forEach((x) => x?.dispose()); done(); };
  }, [key, gate]);
  useLayoutEffect(() => { shot?.done(); }, [shot]);
  return shot?.list ?? [];
}

function PreviewTexture({ video, children }: { video: React.RefObject<HTMLVideoElement | null>; children: (t: THREE.Texture | null) => React.ReactNode }) {
  return children(useVideoTexture(video));
}

/** render میں useClips کا frame، editor کے preview میں چلتی ہوئی ویڈیو */
export function Clip({ i, clips, refs, children }: { i: number; clips: (THREE.Texture | null)[]; refs: ClipProps["videoRefs"]; children: (t: THREE.Texture | null) => React.ReactNode }) {
  return getRemotionEnvironment().isRendering ? children(clips[i] ?? null) : <PreviewTexture video={refs[i]}>{children}</PreviewTexture>;
}

// ---------------------------------------------------------------- قدرتی سطحیں (canvas پر بنیں، کوئی download نہیں)

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** لکڑی کے تختے: ہر تختے کا اپنا رنگ، ریشے، گرہیں، درمیان میں درز */
function drawWood(g: CanvasRenderingContext2D, W: number, H: number, planks: number, tone: [number, number, number], id: string) {
  const ph = H / planks;
  for (let p = 0; p < planks; p++) {
    const k = rnd(`${id}t${p}`, 0.8, 1.16);
    g.save();
    g.beginPath();
    g.rect(0, p * ph, W, ph);
    g.clip();
    g.fillStyle = `rgb(${tone.map((v) => Math.round(v * k)).join(",")})`;
    g.fillRect(0, p * ph, W, ph);
    const knotX = rnd(`${id}k${p}`, 0.1, 0.9) * W;
    const knotY = (p + rnd(`${id}q${p}`, 0.3, 0.7)) * ph;
    for (let i = 0; i < 70; i++) {
      const y0 = p * ph + (i / 70) * ph + rnd(`${id}y${p}${i}`, -2, 2);
      g.strokeStyle = rnd(`${id}c${p}${i}`) > 0.42 ? `rgba(30,14,5,${rnd(`${id}a${p}${i}`, 0.08, 0.34)})` : `rgba(255,214,160,${rnd(`${id}b${p}${i}`, 0.03, 0.13)})`;
      g.lineWidth = rnd(`${id}w${p}${i}`, 0.5, 2.6);
      g.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const near = Math.exp(-(((x - knotX) / 46) ** 2)) * Math.sign(y0 - knotY || 1) * 13 * Math.exp(-(((y0 - knotY) / 30) ** 2));
        // دونوں کنارے ایک جیسے، تاکہ دہرانے پر جوڑ نہ دکھے
        g.lineTo(x, y0 + near + Math.sin((x / W) * 6.283 + p * 2) * 4 + Math.sin((x / W) * 18.85 + i * 0.12) * 1.4);
      }
      g.stroke();
    }
    g.fillStyle = "rgba(34,15,6,.55)";
    g.beginPath();
    g.ellipse(knotX, knotY, 10, 6, 0, 0, 7);
    g.fill();
    g.restore();
    g.fillStyle = "rgba(12,5,2,.85)";
    g.fillRect(0, p * ph, W, 3);
    g.fillStyle = "rgba(255,220,170,.14)";
    g.fillRect(0, p * ph + 3, W, 2);
  }
}

export const planks = (repeat: [number, number], tone: [number, number, number] = [134, 84, 46]) =>
  canvasTexture(1024, 1024, (g) => drawWood(g, 1024, 1024, 6, tone, "pl"), repeat);

export function wood() {
  return canvasTexture(512, 256, (g) => drawWood(g, 512, 256, 1, [92, 52, 28], "tv"));
}

/** چونے کی پرانی دیوار */
export const plaster = (repeat: [number, number]) => canvasTexture(512, 512, (g) => {
  g.fillStyle = "#A8977E";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    const [x, y, r] = [rnd(`px${i}`, 0, 512), rnd(`py${i}`, 0, 512), rnd(`pr${i}`, 12, 70)];
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    const c = rnd(`pc${i}`) > 0.5 ? "74,58,42" : "226,208,176";
    s.addColorStop(0, `rgba(${c},.1)`);
    s.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = s;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}, repeat);

/** کھڑکی کے باہر: دھوپ میں نہائے، focus سے باہر درخت */
export const garden = () => canvasTexture(768, 768, (g) => {
  const sky = g.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, "#F4F0CF");
  sky.addColorStop(0.45, "#B9CC84");
  sky.addColorStop(1, "#3F5B2C");
  g.fillStyle = sky;
  g.fillRect(0, 0, 768, 768);
  g.filter = "blur(14px)";
  for (const [x, w] of [[120, 34], [420, 46], [655, 28]]) {
    g.fillStyle = "rgba(58,42,26,.75)";
    g.fillRect(x, 60, w, 720);
  }
  for (let i = 0; i < 230; i++) {
    const y = rnd(`gy${i}`) ** 0.8 * 768;
    g.fillStyle = ["#6E9440", "#8DB04C", "#4D7233", "#C7D777", "#2F4F27"][Math.floor(rnd(`gc${i}`, 0, 5))];
    g.globalAlpha = rnd(`ga${i}`, 0.25, 0.7);
    g.beginPath();
    g.arc(rnd(`gx${i}`, 0, 768), y, rnd(`gr${i}`, 14, 60), 0, 7);
    g.fill();
  }
  g.filter = "blur(3px)";
  for (let i = 0; i < 60; i++) { // پتوں سے چھنتی روشنی کے گول دھبے
    g.fillStyle = "#FFFBD6";
    g.globalAlpha = rnd(`ha${i}`, 0.12, 0.5);
    g.beginPath();
    g.arc(rnd(`hx${i}`, 0, 768), rnd(`hy${i}`, 0, 520), rnd(`hr${i}`, 7, 24), 0, 7);
    g.fill();
  }
});

/** روشنی کی ترچھی دھار */
const shaft = () => canvasTexture(64, 256, (g) => {
  const s = g.createLinearGradient(0, 0, 0, 256);
  s.addColorStop(0, "rgba(255,232,184,.9)");
  s.addColorStop(1, "rgba(255,232,184,0)");
  g.fillStyle = s;
  g.filter = "blur(6px)";
  g.fillRect(12, 0, 40, 256);
});

// ---------------------------------------------------------------- چیزیں

const Metal = ({ color = BRASS, rough = 0.3 }: { color?: string; rough?: number }) => <meshStandardMaterial color={color} metalness={0.92} roughness={rough} />;
const Matte = ({ color, rough = 0.7 }: { color: string; rough?: number }) => <meshStandardMaterial color={color} roughness={rough} />;

/** مڑی ہوئی، نوکدار پتی */
export function useLeaf() {
  return useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1, 6, 12).translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const x = p.getX(i) * 0.62 * Math.sin(Math.PI * Math.pow(y, 0.75));
      p.setXYZ(i, x, y, Math.abs(x) * 0.35 - y * y * 0.32);
    }
    g.computeVertexNormals();
    return g;
  }, []);
}

export function Plant({ pos, s = 1, t, id = "p", grow = 1 }: { pos: V3; s?: number; t: number; id?: string; grow?: number }) {
  const leaf = useLeaf();
  return (
    <group position={pos} scale={s}>
      <mesh castShadow position={[0, 0.3, 0]}><cylinderGeometry args={[0.36, 0.25, 0.6, 28]} /><Matte color="#A4532F" /></mesh>
      <mesh position={[0, 0.58, 0]}><cylinderGeometry args={[0.4, 0.4, 0.1, 28]} /><Matte color="#B05C36" /></mesh>
      {Array.from({ length: 22 }, (_, i) => {
        const tilt = 0.18 + (i / 22) * 1.15;
        return (
          <group key={i} position={[0, 0.6, 0]} rotation={[0, i * 2.4, 0]}>
            <mesh geometry={leaf} castShadow rotation={[tilt + Math.sin(t * 0.9 + i) * 0.025, 0, 0]} scale={[0.5, rnd(`${id}${i}`, 0.75, 1.25), 0.8].map((v) => v * Math.max(0.001, Math.min(grow, grow * 1.6 - i * 0.03))) as V3}>
              <meshStandardMaterial color={["#3E6B34", "#55853F", "#2F5530"][i % 3]} roughness={0.55} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export function Books({ pos, turn = 0 }: { pos: V3; turn?: number }) {
  return (
    <group position={pos} rotation={[0, turn, 0]}>
      {["#5E1B1B", "#1D4038", "#6B4A1C"].map((col, i) => (
        <group key={col} position={[i * 0.05, 0.13 + i * 0.25, 0]} rotation={[0, i * 0.22 - 0.2, 0]}>
          <mesh position={[0, 0, -0.02]}><boxGeometry args={[1.3, 0.17, 0.88]} /><Matte color="#D9C79C" rough={0.95} /></mesh>
          {[-0.1, 0.1].map((y) => <mesh key={y} position={[0, y, 0]} castShadow><boxGeometry args={[1.36, 0.03, 0.96]} /><Matte color={col} rough={0.55} /></mesh>)}
          <mesh position={[0, 0, 0.47]}><boxGeometry args={[1.36, 0.22, 0.03]} /><Matte color={col} rough={0.55} /></mesh>
          {[-0.45, 0.45].map((x) => <mesh key={x} position={[x, 0, 0.487]}><boxGeometry args={[0.03, 0.22, 0.01]} /><Metal /></mesh>)}
        </group>
      ))}
    </group>
  );
}

/** لکڑی کی چھیلن اور اوزار، میز پر بکھرے */
export function BenchTools({ x = 0, z = 2.2, s = 1 }: { x?: number; z?: number; s?: number }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      {Array.from({ length: 16 }, (_, i) => (
        <mesh key={i} position={[rnd(`cx${i}`, -3, 3), 0.07, rnd(`cz${i}`, -0.7, 1.1)]} rotation={[Math.PI / 2 + rnd(`cr${i}`, -0.4, 0.4), 0, rnd(`cy${i}`, 0, 6)]} castShadow>
          <torusGeometry args={[rnd(`cs${i}`, 0.05, 0.12), 0.017, 5, 18, rnd(`ca${i}`, 3, 5.6)]} /><Matte color="#DDB27A" rough={0.8} />
        </mesh>
      ))}
      <group position={[-1.7, 0.1, 0.5]} rotation={[0, 0.5, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.055, 0.075, 1.7, 14]} /><Matte color="#9A6335" rough={0.5} /></mesh>
        <mesh position={[0.86, 0.04, 0]} castShadow><boxGeometry args={[0.24, 0.24, 0.62]} /><Metal color="#5D6066" rough={0.42} /></mesh>
      </group>
      <group position={[1.6, 0.07, 0.75]} rotation={[0, -0.35, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.09, 0.07, 0.6, 14]} /><Matte color="#7C2F1C" rough={0.4} /></mesh>
        <mesh position={[0.68, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.025, 0.025, 0.8, 10]} /><Metal color="#B8BBC2" /></mesh>
      </group>
      {[[0.2, 0.9, 0.2], [0.62, 0.7, 0.13]].map(([gx, gz, r]) => (
        <group key={gx} position={[gx, 0.04, gz]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[r, 0.045, 8, 30]} /><Metal /></mesh>
          {Array.from({ length: 10 }, (_, i) => <mesh key={i} position={[Math.cos(i * 0.628) * (r + 0.05), 0, Math.sin(i * 0.628) * (r + 0.05)]} rotation={[0, -i * 0.628, 0]}><boxGeometry args={[0.07, 0.07, 0.05]} /><Metal /></mesh>)}
        </group>
      ))}
    </group>
  );
}

/** لکڑی کی کھڑکی: باہر درخت، اندر دھوپ کی دھار */
function Window({ x, view, frame, light, t }: { x: number; view: THREE.Texture; frame: THREE.Texture; light: THREE.Texture; t: number }) {
  const bar = (px: number, py: number, w: number, h: number, d = 0.22) => (
    <mesh key={`${px}${py}${w}`} position={[px, py, 0.12]} castShadow><boxGeometry args={[w, h, d]} /><meshStandardMaterial map={frame} color="#B89878" roughness={0.6} /></mesh>
  );
  return (
    <group position={[x, 3.7, 0]}>
      <mesh position={[0, 0, 0.03]}><planeGeometry args={[4, 5]} /><meshBasicMaterial map={view} color="#F2EBD8" fog={false} /></mesh>
      {bar(-2.05, 0, 0.3, 5.3)}{bar(2.05, 0, 0.3, 5.3)}{bar(0, 2.6, 4.4, 0.32)}{bar(0, 0, 0.13, 5)}{bar(0, 0.75, 4, 0.13)}{bar(0, -0.95, 4, 0.13)}
      {bar(0, -2.62, 4.9, 0.24, 1.1)}
      <Plant pos={[x % 2 ? -1.2 : 1.25, -2.5, 0.35]} s={0.75} t={t} id={`w${x}`} />
      {[-1.05, 0.95].map((sx, i) => (
        <mesh key={sx} position={[sx + 1.5, -1.6, 3]} rotation={[-0.62, 0, 0.3]}>
          <planeGeometry args={[1.8, 9.5]} />
          <meshBasicMaterial map={light} transparent opacity={0.13 + 0.03 * Math.sin(t * 0.7 + i + x)} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/** پرانا لکڑی کا workshop: باقی 3D مناظر اسی میں ہوتے ہیں */
export function Study({ t, z = -9, scale = 1.4, x = 0, count = 7 }: { t: number; z?: number; scale?: number; x?: number; count?: number }) {
  const [floor, wall, view, frame, light] = useMemo(() => [planks([9, 9]), plaster([9, 1.4]), garden(), wood(), shaft()], []);
  const GAP = 7.4;
  const width = GAP * (count + 1);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[130, 130]} /><meshStandardMaterial map={floor} roughness={0.5} metalness={0.02} envMapIntensity={0.7} /></mesh>
      <group position={[x, 0, z]} scale={scale}>
        <mesh position={[0, 5, 0]} receiveShadow><planeGeometry args={[width, 10]} /><meshStandardMaterial map={wall} roughness={0.95} /></mesh>
        {/* 9:16 میں نظر بہت اوپر تک جاتی ہے: وہاں بھی دیوار اور شہتیر */}
        <mesh position={[0, 15, 0]} receiveShadow><planeGeometry args={[width, 10]} /><meshStandardMaterial map={wall} roughness={0.95} /></mesh>
        <mesh position={[0, 10, 0.3]} castShadow><boxGeometry args={[width, 0.5, 0.6]} /><meshStandardMaterial map={frame} roughness={0.7} /></mesh>
        <mesh position={[0, 0.3, 0.1]}><boxGeometry args={[width, 0.6, 0.2]} /><meshStandardMaterial map={frame} roughness={0.6} /></mesh>
        <mesh position={[0, 7.2, 0.4]} castShadow><boxGeometry args={[width, 0.6, 0.8]} /><meshStandardMaterial map={frame} roughness={0.7} /></mesh>
        {Array.from({ length: count }, (_, i) => <Window key={i} x={(i - (count - 1) / 2) * GAP} view={view} frame={frame} light={light} t={t} />)}
        {Array.from({ length: count - 1 }, (_, i) => (
          <group key={i} position={[(i - (count - 2) / 2) * GAP, 0, 0]}>
            <mesh position={[0, 3.5, 0.45]} castShadow><boxGeometry args={[2.1, 0.12, 0.9]} /><meshStandardMaterial map={frame} roughness={0.6} /></mesh>
            {Array.from({ length: 7 }, (_, b) => {
              const h = rnd(`bh${i}${b}`, 0.8, 1.2);
              return <mesh key={b} position={[-0.8 + b * 0.2, 3.56 + h / 2, 0.45]} rotation={[0, 0, b === 6 ? -0.18 : 0]}><boxGeometry args={[0.17, h, 0.6]} /><Matte color={["#6B2320", "#23483E", "#7B5A2A", "#2B3B57", "#8A6B45"][(b + i) % 5]} rough={0.6} /></mesh>;
            })}
            <mesh position={[0, 5.6, 0.12]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.55, 0.55, 0.12, 40]} /><Metal /></mesh>
            <mesh position={[0, 5.6, 0.19]}><circleGeometry args={[0.47, 40]} /><Matte color="#B9AC8C" rough={0.95} /></mesh>
            {[[0.32, t * 0.105], [0.22, 0.9]].map(([len, a]) => <mesh key={len} position={[Math.sin(a) * len / 2, 5.6 + Math.cos(a) * len / 2, 0.2]} rotation={[0, 0, -a]}><boxGeometry args={[0.03, len, 0.01]} /><Matte color="#22160E" /></mesh>)}
          </group>
        ))}
      </group>
    </group>
  );
}

// ================================================================ gallery: لکڑی کی میز پر اصلی تصاویر

const PRINT_W = 2.5;
const PRINT_H = 3.15;

export function Gallery({ t, dur, items, text, font, tall, pictures, channels, videoRefs }: SceneProps & ClipProps) {
  const named = items.length > 1 ? items.slice(0, -1) : items;
  const all = items.length > 1 ? items[items.length - 1] : { label: "", at: dur + 9 };
  const n = named.length;
  const cols = tall ? 2 : Math.ceil(n / 2);
  const rows = Math.ceil(n / cols);
  const wide = ease(t, all.at - 0.35, all.at + 1.5);
  const crowd = items.length > 3;                 // آخر میں تصویروں کے گرد درجنوں اور پیشے
  const grow = crowd ? 1 + 0.62 * wide : 1;       // کیمرہ دور جائے تو نام والی تصویریں صاف رہیں
  const rowGap = crowd ? 5.2 : tall ? 4.3 : 5.2;   // بیچ میں AI اور اس کے نام کی جگہ
  const place = (i: number): V3 => {
    const row = Math.floor(i / cols);
    const inRow = tall ? cols : Math.min(cols, n - row * cols);
    const gapX = tall ? 3.9 : Math.max(3.7, 8.6 / cols);
    return [((i % cols) - (inRow - 1) / 2) * gapX * grow, 0, (row - (rows - 1) / 2) * rowGap * grow];
  };
  const top = useMemo(() => planks([2.4, 2.4], [120, 72, 38]), []);
  const sheet = useMemo(() => { // کاغذ کے کونے ذرا مڑے ہوئے
    const make = (w: number, h: number) => {
      const g = new THREE.PlaneGeometry(w, h, 18, 22);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const [x, y] = [p.getX(i) / (PRINT_W / 2), p.getY(i) / (PRINT_H / 2)];
        p.setZ(i, 0.09 * Math.max(0, x * y) ** 6 + 0.02 * x * x);
      }
      g.computeVertexNormals();
      return g;
    };
    return { paper: make(PRINT_W, PRINT_H), photo: make(PRINT_W - 0.24, PRINT_W - 0.24) };
  }, []);
  const leaf = useLeaf();
  // جو clip ابھی میز پر نہیں آئی اس کا frame نہ مانگیں (render تیز رہتا ہے)
  const clips = useClips(channels.map((x, i) => (i < n && (i === 0 || t > named[i].at - 0.9) ? x : null)), channels.map(() => t));
  // ہر تصویر پر ٹھہریں، پھر جلدی سے اگلی پر: خالی میز نظر نہ آئے
  const stay = (axis: 0 | 2) => named.flatMap((s, i): [number, number][] => {
    const next = named[i + 1]?.at;
    const here: [number, number] = [s.at + 0.1, place(i)[axis]];
    return next === undefined ? [here] : [here, [Math.max(s.at + 0.15, next - 0.55), place(i)[axis]]];
  });
  const camX = track(t, stay(0), 0.2);
  const camZ = track(t, stay(2), 0.2);
  const big = crowd ? 1.62 : 1;
  const inX = (Math.max(...named.map((_, i) => Math.abs(place(i)[0]))) / grow + PRINT_W / 2) * big + 0.5;
  const inZ = (((rows - 1) / 2) * rowGap + PRINT_H / 2) * big + 0.6;
  const spots = useMemo(() => (crowd ? wall(100 - n, [inX, inZ], tall) : []), [crowd, n, inX, inZ, tall]);
  const halfX = Math.max(inX, ...spots.map((s) => Math.abs(s[0]) + 0.6));
  // نیچے کا حصہ captions کے لیے خالی ہے، اس لیے منظر کا بیچ ذرا اوپر
  const highZ = Math.min(-inZ, ...spots.map((s) => s[1] - 0.9));
  const lowZ = Math.max(inZ, ...spots.map((s) => s[1] + (tall ? 4.4 : 2.6)));
  const halfZ = (lowZ - highZ) / 2;
  const midZ = crowd ? (lowZ + highZ) / 2 : 0;
  const far = Math.max(halfX / (tall ? 0.4 : 0.647), halfZ / (tall ? 0.7 : crowd ? 0.35 : 0.33));
  const drift = ease(t, all.at, dur + 1.5);
  const core: V3 = [0, 1.15, crowd ? -0.7 : 0];
  return (
    <>
      <Atmosphere bg="#1B120B" haze="#8A6238" hazeK={0.4} fogNear={crowd ? 34 : 26} fogFar={crowd ? 100 : 70} env={0.42} bloom={0.4} threshold={1} exposure={1.2} />
      <Cam lift={0} fov={40} t={t} tall={tall}
        pos={[mix(camX + 0.5, mix(-0.8, 0.8, drift) * (crowd ? 0.5 : 1), wide), mix(tall ? 4.3 : 4.9, far * 1.06, wide), mix(camZ + (tall ? 2.3 : 2.9), crowd ? midZ + 3.2 : 3.2, wide)]}
        look={[mix(camX, 0, wide), 0, mix(camZ + 0.25, crowd ? midZ : tall ? 0.5 : 1.05, wide)]} />
      <Exit pos={core} w={3} h={3} />
      <ambientLight intensity={0.5} color="#E9D2AE" />
      <KeyLight pos={[-9, 13, -7]} color="#FFE2B0" intensity={1.25 - wide * 0.3} span={13} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[88, 88]} /><meshStandardMaterial map={top} roughness={0.42} metalness={0.02} envMapIntensity={0.8} /></mesh>
      {/* کھڑکی کے باہر ہلتی شاخوں کا سایہ میز پر (شاخیں خود نظر نہیں آتیں) */}
      {Array.from({ length: 34 }, (_, i) => (
        <mesh key={i} geometry={leaf} castShadow scale={rnd(`ls${i}`, 1.1, 2)}
          position={[-9 + rnd(`lx${i}`, -1, 1) + (i / 34) * 9, 9 + rnd(`ly${i}`, -1, 1), -7.5 + rnd(`lz${i}`, -1.6, 1.6)]}
          rotation={[rnd(`la${i}`, 0, 3) + Math.sin(t * 1.1 + i) * 0.06, rnd(`lb${i}`, 0, 6), rnd(`lc${i}`, 0, 6) + Math.sin(t * 0.8 + i * 2) * 0.05]}>
          <meshBasicMaterial colorWrite={false} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {named.map((s, i) => {
        const p = place(i);
        const land = i === 0 ? 1 : settle(t, s.at - 0.85, 0.5);
        if (land <= 0) return null;
        const turn = rnd(`turn${i}`, -0.13, 0.13);
        const hit = ease(t, all.at + 0.55 + i * 0.09, all.at + 0.95 + i * 0.09);
        return (
          <group key={i} position={[p[0], 0.03 + (1 - land) * 3.2, p[2] + (1 - land) * 1.6]} rotation={[0, turn + (1 - land) * 0.7, 0]} scale={grow}>
            <group rotation={[-Math.PI / 2 + (1 - land) * 0.5, 0, 0]}>
              <mesh geometry={sheet.paper} castShadow receiveShadow><meshStandardMaterial color="#CDC1A8" roughness={0.9} envMapIntensity={0.3} side={THREE.DoubleSide} /></mesh>
              <Clip i={i} clips={clips} refs={videoRefs}>{(tex) => {
                const map = tex ?? pictures[i];
                return (
                  <mesh geometry={sheet.photo} position={[0, (PRINT_H - PRINT_W) / 2, 0.03]} receiveShadow>
                    {map
                      ? <meshStandardMaterial key="map" map={map} emissiveMap={map} emissive="#FFFFFF" emissiveIntensity={0.5} color="#8A8A8A" roughness={0.6} />
                      : <meshStandardMaterial key="plain" color="#B7A27E" roughness={0.9} />}
                  </mesh>
                );
              }}</Clip>
              <Label text={s.label} font={font} pos={[0, -PRINT_H / 2 + 0.38, 0.06]} h={0.5} color="#2A1A10" />
              {/* روشنی چھوئے تو تصویر کا کنارہ اسی رنگ میں چمکے */}
              {hit > 0 && [[0, PRINT_H / 2, PRINT_W, 0.05], [0, -PRINT_H / 2, PRINT_W, 0.05], [PRINT_W / 2, 0, 0.05, PRINT_H], [-PRINT_W / 2, 0, 0.05, PRINT_H]].map(([x, y, w, h]) => (
                <mesh key={`${x}${y}`} position={[x, y, 0.09]}><planeGeometry args={[w, h]} /><meshBasicMaterial color={new THREE.Color(THREADS[i % THREADS.length]).multiplyScalar(1.7)} transparent opacity={hit} /></mesh>
              ))}
            </group>
          </group>
        );
      })}
      <Books pos={[-halfX - 1.7, 0, -halfZ + 0.6]} turn={0.5} />
      <Plant pos={[halfX + 1.6, 0, -halfZ + 0.4]} t={t} s={1.5} />
      <BenchTools x={halfX + 0.8} z={halfZ + 0.2} s={0.9} />
      {/* آخر میں: درمیان میں AI، اور اس سے ہر انسان تک رنگین روشنی */}
      {wide > 0.02 && (
        <>
          <group position={[0, core[1] - 0.2 + (1 - wide) * 2, core[2]]} scale={(0.4 + 0.6 * wide) * grow} rotation={[0.35, t * 0.8, 0.2]}>
            <mesh castShadow><sphereGeometry args={[0.42, 40, 30]} /><meshStandardMaterial color="#FFE7B0" emissive="#FFC25A" emissiveIntensity={1.1 * wide} roughness={0.2} /></mesh>
            {[0, 1, 2].map((r) => <mesh key={r} rotation={[r * 1.05, r * 0.9, 0]} castShadow><torusGeometry args={[0.62 + r * 0.09, 0.028, 10, 70]} /><Metal /></mesh>)}
          </group>
          <Glow pos={core} size={3.6} color="#FFC25A" k={0.28 * wide} />
          <pointLight position={[0, 2.4, 0]} intensity={9 * wide} color="#FFC070" distance={12} />
          <Label text={crowd && /\d/.test(all.label) ? `${text || "AI"}  ${all.label}` : text || all.label} font={font} pos={[0, crowd ? 1.2 : 2, crowd ? 1.15 : tall ? 1.3 : 1.25]} h={crowd ? 0.66 * grow : tall ? 0.8 : 0.95} color="#FFF3D2" k={wide} face plate />
          {named.map((_, i) => {
            const p = place(i);
            const l = Math.hypot(p[0], p[2]) || 1;
            const to: V3 = [p[0] - (p[0] / l) * 0.9, 0.14, p[2] - (p[2] / l) * 1.1 * grow];
            const k = ease(t, all.at + 0.1 + i * 0.09, all.at + 0.7 + i * 0.09);
            const color = THREADS[i % THREADS.length];
            return (
              <group key={i}>
                <Beam from={core} to={to} lift={0.9} k={k} color={color} width={0.03} heat={1.9} />
                {k >= 1 && [0, 0.5].map((q) => <Glow key={q} pos={alongBeam(core, to, 0.9, (t * 0.6 + q + i * 0.17) % 1)} size={0.55} color={color} k={1} />)}
              </group>
            );
          })}
        </>
      )}
      {crowd && t > all.at - 0.2 && (
        <JobCards spots={spots} hubs={named.map((_, i) => [place(i)[0], place(i)[2]])} atlas={pictures[items.length - 1]} t={t} at={all.at + 0.45} colors={THREADS} />
      )}
      <Dust t={t} count={220} box={[halfX * 2 + 6, 5, halfZ * 2 + 5]} center={[0, 2.6, 0]} color="#FFE2A8" size={0.018} />
    </>
  );
}

/** preview میں ویڈیو DOM سے texture بنتی ہے (render میں سیدھی frames سے) */
export function PreviewVideos({ channels, refs, fps, early = 0 }: { early?: number; channels: Channel[]; refs: React.RefObject<HTMLVideoElement | null>[]; fps: number }) {
  if (getRemotionEnvironment().isRendering) return null;
  return channels.map((c, i) => c.video && c.src && (
    <Sequence key={i} from={Math.round((c.from + early) * fps)} durationInFrames={Math.max(1, Math.round((c.to - c.from) * fps))} layout="none">
      <Html5Video ref={refs[i]} src={c.src} muted trimBefore={c.skip ? Math.round(c.skip * fps) : undefined} playbackRate={c.speed ?? 1} crossOrigin="anonymous" style={{ position: "absolute", width: 2, height: 2, opacity: 0 }} />
    </Sequence>
  ));
}
