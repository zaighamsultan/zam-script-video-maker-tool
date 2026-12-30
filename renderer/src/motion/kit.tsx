/* eslint-disable react-hooks/immutability -- three.js objects (camera, scene, renderer) are mutable by design */
// 3D concept scenes کا مشترک سامان: اسٹیج (روشنی، دھند، bloom)، کیمرہ، 3D text، انسان، ذرات۔
// سب کچھ صرف وقت (t) سے بنتا ہے: کوئی random یا گھڑی نہیں، اس لیے ہر frame ہر بار ایک جیسا۔
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { random } from "remotion";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { MotionPicture } from "../types";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type V3 = [number, number, number];

export interface MotionItem extends Partial<MotionPicture> { label: string; at: number; more?: MotionPicture[] }

export interface SceneProps {
  t: number; // اس منظر کے شروع سے سیکنڈ
  dur: number;
  text: string;
  items: MotionItem[]; // at = وہ سیکنڈ جب آواز میں یہ لفظ بولا جاتا ہے
  font: string;
  tall: boolean; // Short (9:16)
}

export const PALETTE = { gold: "#FFB547", ember: "#FF6A2B", ice: "#6FD3FF", violet: "#8B7BFF", red: "#FF3B4E", bone: "#E9DFCF" };

// ---------------------------------------------------------------- وقت

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** a سے b کے درمیان 0→1، نرم شروع اور نرم اختتام */
export const ease = (t: number, a: number, b: number) => {
  const x = clamp01((t - a) / Math.max(1e-6, b - a));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
/** اچھل کر رکنا (وزن کا احساس) */
export const settle = (t: number, a: number, d = 0.7) => {
  const x = (t - a) / d;
  if (x <= 0) return 0;
  return 1 - Math.exp(-5 * x) * Math.cos(9 * x);
};
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const rnd = (seed: string | number, a = 0, b = 1) => a + (b - a) * random(seed);

/** keyframes [وقت، قدر]؛ ارد گرد کا اوسط لے کر کیمرہ جھٹکے کے بغیر چلتا ہے */
export function track(t: number, keys: [number, number][], smooth = 0.45) {
  const at = (x: number) => {
    if (x <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (x <= keys[i][0]) {
        const [a, va] = keys[i - 1];
        const [b, vb] = keys[i];
        return mix(va, vb, (x - a) / Math.max(1e-6, b - a));
      }
    }
    return keys[keys.length - 1][1];
  };
  let sum = 0;
  let w = 0;
  for (let i = -8; i <= 8; i++) {
    const k = 1 - Math.abs(i) / 9;
    sum += at(t + (i / 8) * smooth) * k;
    w += k;
  }
  return sum / w;
}

/** کئی رنگوں کے درمیان وقت کے ساتھ بدلتا رنگ: [وقت، رنگ] */
export function shade(t: number, keys: [number, string][], over = 1.2) {
  const c = new THREE.Color(keys[0][1]);
  for (const [at, to] of keys.slice(1)) c.lerp(new THREE.Color(to), ease(t, at, at + over));
  return `#${c.getHexString()}`;
}

// ---------------------------------------------------------------- اسٹیج

/** کیمرہ: ہاتھ میں پکڑے کیمرے جیسی ہلکی حرکت کے ساتھ */
export function Cam({ pos, look, fov = 38, t, tall, shake = 1, lift = 0 }: { lift?: number; pos: V3; look: V3; fov?: number; t: number; tall: boolean; shake?: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    const n = (k: number, f: number) => Math.sin(t * f + k) * 0.5 + Math.sin(t * f * 2.3 + k * 2.1) * 0.25;
    camera.position.set(pos[0] + n(1, 0.9) * 0.07 * shake, pos[1] + n(2, 1.1) * 0.05 * shake, pos[2]);
    camera.lookAt(look[0] + n(3, 0.7) * 0.05 * shake, look[1] + n(4, 0.8) * 0.04 * shake, look[2]);
    camera.fov = tall ? Math.min(88, fov * 1.75) : fov;
    camera.near = 0.1;
    camera.far = 400;
    // lift: منظر کو ذرا اوپر رکھیں تاکہ captions کے پیچھے نہ چھپے
    if (lift && !tall) camera.setViewOffset(1920, 1080, 0, 1080 * lift, 1920, 1080);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  });
  return null;
}

const SKY_VERT = "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }";
// افق پر ہلکی روشنی، اوپر گہرا؛ ذرا سا شور تاکہ رنگ کی پٹیاں (banding) نہ بنیں
// real = 1: اصلی فلمایا ہوا آسمان۔ clip کا نچلا حصہ (زمین، عمارتیں) نہیں لیا جاتا، اور افق پر وہ منظر کی دھند میں گھل جاتا ہے
const SKY_FRAG = `varying vec3 vDir; uniform vec3 low; uniform vec3 high; uniform sampler2D clip; uniform float real; uniform vec3 mood;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){ float y = max(normalize(vDir).y, 0.0); vec3 c = mix(low, high, smoothstep(0.0, 0.42, y));
if (real > 0.0) { vec3 d = normalize(vDir); float a = atan(d.x, -d.z) / 1.75 + 0.5; float u = 1.0 - abs(mod(a, 2.0) - 1.0);
  float v = 1.0 - abs(mod(0.14 + asin(clamp(d.y, 0.0, 1.0)) / 1.25, 2.0) - 1.0);
  c = mix(c, texture2D(clip, vec2(u, v)).rgb * mood, smoothstep(0.0, 0.13, d.y) * real); }
gl_FragColor = vec4(c * (1.0 + (h(gl_FragCoord.xy) - 0.5) * 0.12), 1.0); }`;

/** اصلی آسمان کا ابھی کا frame (index.tsx دیتا ہے)؛ null = رنگوں والا آسمان */
export const RealSky = createContext<THREE.Texture | null>(null);

function Sky({ low, high, tint, gain }: { low: THREE.Color; high: THREE.Color; tint: string; gain: number }) {
  const ref = useRef<THREE.ShaderMaterial>(null);
  const clip = useContext(RealSky);
  const uniforms = useMemo(() => ({ low: { value: new THREE.Color() }, high: { value: new THREE.Color() }, clip: { value: null as THREE.Texture | null }, real: { value: 0 }, mood: { value: new THREE.Color() } }), []);
  useLayoutEffect(() => { // رنگ منظر کے ساتھ بدل سکتے ہیں
    ref.current?.uniforms.low.value.copy(low);
    ref.current?.uniforms.high.value.copy(high);
    if (!ref.current) return;
    ref.current.uniforms.clip.value = clip;
    ref.current.uniforms.real.value = clip ? 1 : 0;
    ref.current.uniforms.mood.value.set(tint).multiplyScalar(gain);
  });
  return (
    <mesh frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[320, 32, 24]} />
      <shaderMaterial ref={ref} vertexShader={SKY_VERT} fragmentShader={SKY_FRAG} uniforms={uniforms} side={THREE.BackSide} depthWrite={false} fog={false} />
    </mesh>
  );
}

/** دھند، reflections، اور bloom والا render */
export function Atmosphere({ bg, fogNear, fogFar, env = 0.35, bloom = 0.55, threshold = 0.85, exposure = 1.15, haze = "#4F6C9C", hazeK = 0.3, plain = false, skyTint = "#FFFFFF", skyGain = 1.25 }: {
  skyTint?: string; skyGain?: number; // اصلی آسمان کا رنگ اور روشنی (دن، شام، رات)
  plain?: boolean; // اصلی clips کے رنگ ویسے ہی رہیں (film جیسی tone mapping نہیں)
  haze?: string; hazeK?: number; bg: string; fogNear: number; fogFar: number; env?: number; bloom?: number; threshold?: number; exposure?: number;
}) {
  const { gl, scene, camera, size } = useThree();

  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  const [low, high] = useMemo(() => [new THREE.Color(bg).lerp(new THREE.Color(haze), hazeK), new THREE.Color(bg)], [bg, haze, hazeK]);
  useLayoutEffect(() => {
    scene.environmentIntensity = env;
    gl.toneMapping = plain ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = exposure;
  }, [gl, scene, env, exposure, plain]);

  const composer = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size.width, size.height, { type: THREE.HalfFloatType, samples: 4 });
    const c = new EffectComposer(gl, target);
    c.setPixelRatio(1);
    c.setSize(size.width, size.height);
    c.addPass(new RenderPass(scene, camera));
    c.addPass(new UnrealBloomPass(new THREE.Vector2(size.width / 2, size.height / 2), bloom, 0.7, threshold));
    c.addPass(new OutputPass());
    return c;
  }, [gl, scene, camera, size.width, size.height, bloom, threshold]);
  useEffect(() => () => composer.dispose(), [composer]);

  // priority 1: Fiber خود render نہ کرے، composer کرے
  useFrame(() => composer.render(), 1);
  return (
    <>
      <fog attach="fog" args={[low, fogNear, fogFar]} />
      <Sky low={low} high={high} tint={skyTint} gain={skyGain} />
    </>
  );
}

/** چمکدار سیاہ فرش */
export function Floor({ color = "#0B0E14", rough = 0.42, y = 0 }: { color?: string; rough?: number; y?: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow>
      <planeGeometry args={[400, 400]} />
      <meshStandardMaterial color={color} metalness={0.3} roughness={Math.max(0.55, rough)} envMapIntensity={0.3} />
    </mesh>
  );
}

/** سایہ دینے والی مرکزی روشنی */
export function KeyLight({ pos, color = "#FFFFFF", intensity = 3, span = 18, target = [0, 0, 0], far = 90 }: {
  pos: V3; color?: string; intensity?: number; span?: number; target?: V3; far?: number;
}) {
  const ref = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = ref.current;
    if (!l) return;
    l.target.position.set(...target);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={ref} position={pos} color={color} intensity={intensity} castShadow
      shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-bias={-0.0005} shadow-normalBias={0.03}
      shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span}
      shadow-camera-far={far}
    />
  );
}

// ---------------------------------------------------------------- چمک اور ذرات

const glowCache: { tex?: THREE.Texture } = {};
function glowTexture() {
  if (glowCache.tex) return glowCache.tex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  for (let i = 1; i < 12; i++) r.addColorStop(i / 12, `rgba(255,255,255,${Math.pow(1 - i / 12, 3).toFixed(4)})`);
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  glowCache.tex = new THREE.CanvasTexture(c);
  return glowCache.tex;
}

export function Glow({ pos, size, color, k = 1 }: { pos: V3; size: number; color: string; k?: number }) {
  const map = useMemo(() => glowTexture(), []);
  if (k <= 0.001) return null;
  return (
    <sprite position={pos} scale={[size, size, 1]}>
      <spriteMaterial map={map} color={color} opacity={k} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  );
}

/** ہوا میں تیرتی دھول (گہرائی کا احساس) */
export function Dust({ t, count = 260, box = [30, 10, 60], center = [0, 4, -20], color = "#FFD9A0", size = 0.05, rise = 0.12 }: {
  t: number; count?: number; box?: V3; center?: V3; color?: string; size?: number; rise?: number;
}) {
  const map = useMemo(() => glowTexture(), []);
  const ref = useRef<THREE.BufferGeometry>(null);
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = (rnd(`dy${i}`) + (t * rise * rnd(`dv${i}`, 0.4, 1.4)) / box[1]) % 1;
    arr[i * 3] = center[0] + (rnd(`dx${i}`) - 0.5) * box[0] + Math.sin(t * 0.4 + i) * 0.3;
    arr[i * 3 + 1] = center[1] + (y - 0.5) * box[1];
    arr[i * 3 + 2] = center[2] + (rnd(`dz${i}`) - 0.5) * box[2];
  }
  useLayoutEffect(() => {
    ref.current?.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  });
  return (
    <points frustumCulled={false}>
      <bufferGeometry ref={ref} />
      <pointsMaterial map={map} color={color} size={size * 3} transparent opacity={0.55} depthWrite={false}
        blending={THREE.AdditiveBlending} sizeAttenuation />
    </points>
  );
}

// ---------------------------------------------------------------- text

/** text کو canvas پر لکھ کر texture؛ اردو (نستعلیق) بھی صحیح جڑتی ہے */
export function useTextTexture(text: string, font: string, weight = 800, plate = false) {
  return useMemo(() => {
    const px = 200;
    const latin = !/[\u0600-\u06FF]/.test(text);
    // 700 = لیبل (پرانی کتابوں جیسا)، 500 = بڑی خطاطی، 900 = بھاری 3D text
    const family = !latin ? `'${font}', serif` : weight === 900 ? "'Arial Black', 'Segoe UI', sans-serif"
      : weight === 500 ? "'Monotype Corsiva', 'Gabriola', 'Palatino Linotype', serif" : "'Palatino Linotype', Georgia, serif";
    const css = `${weight} ${px}px ${family}`;
    const c = document.createElement("canvas");
    let g = c.getContext("2d")!;
    g.font = css;
    c.width = Math.ceil(g.measureText(text).width + px * 0.7);
    c.height = Math.ceil(px * (latin ? 1.35 : 2.6));
    g = c.getContext("2d")!;
    g.font = css;
    g.direction = latin ? "ltr" : "rtl";
    g.textAlign = "center";
    g.textBaseline = latin ? "middle" : "alphabetic";
    if (plate) { // پیچھے گہری تختی: روشن چیزوں کے آگے بھی نام پڑھا جائے
      const [top, high] = latin ? [0.08, 0.84] : [0.12, 0.76];
      g.fillStyle = "rgba(9,10,16,.8)";
      g.beginPath();
      g.roundRect(4, c.height * top, c.width - 8, c.height * high, 46);
      g.fill();
    }
    g.fillStyle = "#fff";
    g.fillText(text, c.width / 2, latin ? c.height / 2 : c.height * 0.6);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { tex, aspect: c.width / c.height, latin };
  }, [text, font, weight, plate]);
}

/** پتلا لیبل (plinth یا میز پر) */
export function Label({ text, font, pos, h = 0.5, color = "#FFFFFF", k = 1, rot = [0, 0, 0], face, plate, title }: {
  plate?: boolean; title?: boolean;
  text: string; font: string; pos: V3; h?: number; color?: string; k?: number; rot?: V3; face?: boolean;
}) {
  const { tex, aspect, latin } = useTextTexture(text, font, title ? 500 : 700, plate);
  const camera = useThree((s) => s.camera);
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const m = ref.current;
    if (!face || !m?.parent) return;
    m.parent.getWorldQuaternion(m.quaternion);
    m.quaternion.invert().multiply(camera.quaternion);
  });
  if (k <= 0.001) return null;
  const H = latin ? h : h * 1.9;
  return (
    <mesh ref={ref} position={pos} rotation={rot} renderOrder={5}>
      <planeGeometry args={[H * aspect, H]} />
      <meshBasicMaterial map={tex} color={color} transparent opacity={k} depthWrite={false} toneMapped={false} fog={false} />
    </mesh>
  );
}

/** موٹائی والا 3D text: کئی تہیں ایک کے پیچھے ایک (کسی بھی زبان میں چلتا ہے) */
export function Text3D({ text, font, pos, h, depth = 0.8, front = PALETTE.gold, side = "#5A2E0C", heat = 1.6, rot = [0, 0, 0] }: {
  text: string; font: string; pos: V3; h: number; depth?: number; front?: string; side?: string; heat?: number; rot?: V3;
}) {
  const { tex, aspect } = useTextTexture(text, font, 900);
  const layers = 18;
  const glow = useMemo(() => new THREE.Color(front).multiplyScalar(heat), [front, heat]);
  return (
    <group position={pos} rotation={rot}>
      {Array.from({ length: layers }, (_, i) => (
        <mesh key={i} position={[0, 0, -depth * (1 - i / (layers - 1))]} castShadow={i === 0}>
          <planeGeometry args={[h * aspect, h]} />
          {i === layers - 1
            ? <meshBasicMaterial map={tex} alphaTest={0.5} color={glow} toneMapped />
            : <meshStandardMaterial map={tex} alphaTest={0.5} color={side} metalness={0.8} roughness={0.35} side={THREE.DoubleSide} />}
        </mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- انسان

/** سادہ مگر انسانی تناسب والا مجسمہ (چہرہ نہیں، جان بوجھ کر) */
export function Person({ pos, rot = 0, color = "#2B3242", skin = "#C99A78", sit = false, t = 0, seed = 0, work = 0, lit = 0, litColor = PALETTE.gold }: {
  pos: V3; rot?: number; color?: string; skin?: string; sit?: boolean; t?: number; seed?: number; work?: number; lit?: number; litColor?: string;
}) {
  const breathe = Math.sin(t * 1.6 + seed) * 0.008;
  const hand = work * Math.sin(t * 7 + seed * 2);
  const hip = sit ? 0.52 : 0.86;
  const leg = (x: number) => sit ? (
    <group key={x}>
      <mesh position={[x, hip, 0.2]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.085, 0.34, 4, 10]} />
        <meshStandardMaterial color="#1A1E29" roughness={0.85} />
      </mesh>
      <mesh position={[x, 0.26, 0.42]} castShadow>
        <capsuleGeometry args={[0.07, 0.36, 4, 10]} />
        <meshStandardMaterial color="#1A1E29" roughness={0.85} />
      </mesh>
    </group>
  ) : (
    <mesh key={x} position={[x, 0.44, 0]} castShadow>
      <capsuleGeometry args={[0.085, 0.7, 4, 10]} />
      <meshStandardMaterial color="#1A1E29" roughness={0.85} />
    </mesh>
  );
  return (
    <group position={pos} rotation={[0, rot, 0]}>
      {[-0.11, 0.11].map(leg)}
      <mesh position={[0, hip + 0.34 + breathe, 0]} scale={[1.15, 1, 0.78]} castShadow>
        <capsuleGeometry args={[0.18, 0.36, 6, 14]} />
        <meshStandardMaterial color={color} roughness={0.8} emissive={litColor} emissiveIntensity={lit * 0.35} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.25, hip + 0.32, sit ? 0.16 : 0]} castShadow
          rotation={sit ? [-1.05 + hand * 0.12 * s, 0, s * 0.12] : [Math.sin(t * 1.2 + seed) * 0.05, 0, s * 0.1]}>
          <capsuleGeometry args={[0.055, 0.42, 4, 10]} />
          <meshStandardMaterial color={color} roughness={0.8} emissive={litColor} emissiveIntensity={lit * 0.35} />
        </mesh>
      ))}
      <mesh position={[0, hip + 0.68 + breathe, 0]}>
        <cylinderGeometry args={[0.055, 0.065, 0.12, 12]} />
        <meshStandardMaterial color={skin} roughness={0.6} />
      </mesh>
      <mesh position={[0, hip + 0.85 + breathe, 0.01]} scale={[0.88, 1.08, 0.95]} rotation={[sit ? 0.18 : 0, 0, 0]} castShadow>
        <sphereGeometry args={[0.145, 22, 18]} />
        <meshStandardMaterial color={skin} roughness={0.6} />
      </mesh>
      {[-0.05, 0.05].map((x) => (
        <mesh key={`e${x}`} position={[x, hip + 0.855 + breathe, sit ? 0.142 : 0.143]} scale={[1, 1.35, 0.6]}>
          <sphereGeometry args={[0.014, 10, 8]} />
          <meshStandardMaterial color="#15100E" roughness={0.25} />
        </mesh>
      ))}
      <mesh position={[0, hip + 0.895 + breathe, -0.02]} scale={[0.92, 0.95, 1]} castShadow>
        <sphereGeometry args={[0.15, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
        <meshStandardMaterial color={seed % 3 === 0 ? "#14100E" : seed % 3 === 1 ? "#2A1C14" : "#0E0E12"} roughness={0.95} />
      </mesh>
      {/* سر کے پیچھے کے بال */}
      <mesh position={[0, hip + 0.865 + breathe, -0.036]}>
        <sphereGeometry args={[0.141, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.74]} />
        <meshStandardMaterial color={seed % 3 === 0 ? "#14100E" : seed % 3 === 1 ? "#2A1C14" : "#0E0E12"} roughness={0.95} />
      </mesh>
    </group>
  );
}

/** ایک شکل کی بہت سی نقلیں (ہجوم، ستون) ایک ہی draw میں */
export function Many({ count, place, tint, children, shadow = true }: {
  count: number;
  place: (i: number, o: THREE.Object3D) => void;
  tint?: (i: number, c: THREE.Color) => void;
  children: React.ReactNode;
  shadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      place(i, o);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (tint) {
        tint(i, c);
        m.setColorAt(i, c);
      }
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} castShadow={shadow} receiveShadow frustumCulled={false}>
      {children}
    </instancedMesh>
  );
}

/** روشنی کی تار: from سے to تک، k = کتنی کھنچ چکی */
export function Beam({ from, to, k, lift = 1.5, color, width = 0.025, heat = 2.2 }: {
  from: V3; to: V3; k: number; lift?: number; color: string; width?: number; heat?: number;
}) {
  const [ax, ay, az] = from;
  const [bx, by, bz] = to;
  const geo = useMemo(() => {
    const a = new THREE.Vector3(ax, ay, az);
    const b = new THREE.Vector3(bx, by, bz);
    const m = a.clone().lerp(b, 0.5);
    m.y += lift;
    return new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 48, width, 6, false);
  }, [ax, ay, az, bx, by, bz, lift, width]);
  const hot = useMemo(() => new THREE.Color(color).multiplyScalar(heat), [color, heat]);
  useLayoutEffect(() => {
    geo.setDrawRange(0, Math.floor(48 * clamp01(k)) * 36);
  });
  if (k <= 0) return null;
  return <mesh geometry={geo}><meshBasicMaterial color={hot} /></mesh>;
}

/** تار پر دوڑتی روشنی کی جگہ (Beam جیسا ہی خم) */
export function alongBeam(from: V3, to: V3, lift: number, k: number): V3 {
  const q = 1 - k;
  const my = (from[1] + to[1]) / 2 + lift;
  return [
    q * q * from[0] + 2 * q * k * ((from[0] + to[0]) / 2) + k * k * to[0],
    q * q * from[1] + 2 * q * k * my + k * k * to[1],
    q * q * from[2] + 2 * q * k * ((from[2] + to[2]) / 2) + k * k * to[2],
  ];
}
