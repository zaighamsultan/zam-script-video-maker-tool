// قدرت سے جڑے 3D مناظر:
// monument = کھلے اصلی آسمان تلے پتھروں سے بنتا سال (اور چاہیں تو گرتا ہوا)
// window   = کمرہ ٹھہرا ہوا، کھڑکی کے باہر (اصلی timelapse) زمانہ بھاگتا ہوا
// collapse = کمپیوٹر گرتے، کاغذ اڑتے، سکّوں کے مینار ڈھہتے ہوئے
import { useMemo } from "react";
import * as THREE from "three";
import { Atmosphere, Cam, Dust, Glow, KeyLight, Label, Many, clamp01, ease, mix, rnd, settle, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";
import { BRASS, Books, Clip, Plant, Study, canvasTexture, garden, planks, plaster, useClips, useLeaf, wood, type ClipProps } from "./heritage";

const G = 13; // کشش ثقل (چھوٹے پیمانے پر بھاری لگے)

// ================================================================ monument

const stone = () => canvasTexture(256, 256, (g) => {
  g.fillStyle = "#BDB29E";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rnd(`sc${i}`) > 0.5 ? "rgba(60,50,38,.16)" : "rgba(255,246,226,.16)";
    g.beginPath();
    g.arc(rnd(`sx${i}`, 0, 256), rnd(`sy${i}`, 0, 256), rnd(`sr${i}`, 0.6, 7), 0, 7);
    g.fill();
  }
  for (let i = 0; i < 9; i++) {  // باریک دراڑیں
    g.strokeStyle = "rgba(48,38,28,.45)";
    g.lineWidth = 1.2;
    g.beginPath();
    let [x, y] = [rnd(`kx${i}`, 0, 256), rnd(`ky${i}`, 0, 256)];
    g.moveTo(x, y);
    for (let j = 0; j < 7; j++) g.lineTo((x += rnd(`kd${i}${j}`, -22, 22)), (y += rnd(`ke${i}${j}`, 4, 22)));
    g.stroke();
  }
});

export const meadow = () => canvasTexture(512, 512, (g) => {
  g.fillStyle = "#6A6B3C";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    g.strokeStyle = ["#7F8646", "#565E30", "#93905A", "#4B4A2A", "#8A7448"][i % 5];
    g.globalAlpha = 0.55;
    const [x, y] = [rnd(`mx${i}`, 0, 512), rnd(`my${i}`, 0, 512)];
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + rnd(`mu${i}`, -5, 5), y - rnd(`mv${i}`, 3, 12));
    g.stroke();
  }
}, [16, 16]);

/** clip نہ ملے تو: ہمارا اپنا بادلوں والا آسمان */
const paintedSky = () => canvasTexture(1024, 576, (g) => {
  const s = g.createLinearGradient(0, 0, 0, 576);
  s.addColorStop(0, "#3F78B4");
  s.addColorStop(1, "#DDE7E6");
  g.fillStyle = s;
  g.fillRect(0, 0, 1024, 576);
  g.filter = "blur(16px)";
  g.fillStyle = "#FFFFFF";
  for (let c = 0; c < 11; c++) for (let i = 0; i < 16; i++) {
    g.globalAlpha = 0.22;
    g.beginPath();
    g.ellipse(rnd(`qx${c}`, 0, 1024) + rnd(`qa${c}${i}`, -110, 110), rnd(`qy${c}`, 60, 430) + rnd(`qb${c}${i}`, -22, 22), rnd(`qr${c}${i}`, 24, 70), rnd(`qs${c}${i}`, 14, 34), 0, 0, 7);
    g.fill();
  }
});

/** کھردرے کنارے والا پتھر */
export function rock(detail: number, jag: number) {
  const g = new THREE.BoxGeometry(1, 1, 1, detail, detail, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const id = `${x.toFixed(2)}${y.toFixed(2)}${z.toFixed(2)}`;
    const corner = Math.abs(x) + Math.abs(y) + Math.abs(z) > 1.2 ? 0.92 : 1;
    p.setXYZ(i, x * corner + rnd(`a${id}`, -jag, jag), y * corner + rnd(`b${id}`, -jag, jag), z * corner + rnd(`c${id}`, -jag, jag));
  }
  g.computeVertexNormals();
  return g;
}

/** متن → پتھروں کے خانے (کوئی بھی زبان) */
export function useCells(text: string, font: string) {
  return useMemo(() => {
    const ROWS = 14;
    const S = 8;
    const c = document.createElement("canvas");
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const latin = !/[\u0600-\u06FF]/.test(text);
    const face = `900 ${ROWS * S * (latin ? 1.36 : 0.8)}px ${latin ? "'Arial Black', 'Segoe UI', sans-serif" : `'${font}', serif`}`;
    g.font = face;
    const cols = Math.ceil(g.measureText(text).width / S) + 1;
    c.width = cols * S;
    c.height = ROWS * S;
    g.font = face;
    g.textBaseline = latin ? "alphabetic" : "middle";
    g.fillText(text, S / 2, latin ? ROWS * S * 0.985 : (ROWS * S) / 2);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const cells: [number, number][] = [];
    const glyph: number[] = []; // خانہ کس حرف کا حصہ ہے (Latin میں؛ اردو کے حروف جڑے ہوتے ہیں)
    const edges = latin ? Array.from(text, (_, i) => g.measureText(text.slice(0, i + 1)).width / S + 0.5) : [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < cols; x++) {
      let sum = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) sum += d[((y * S + j) * c.width + x * S + i) * 4 + 3];
      if (sum / (S * S * 255) > 0.48) {
        cells.push([x - (cols - 1) / 2, ROWS - 1 - y]);
        glyph.push(latin ? Math.max(0, edges.findIndex((e) => x + 0.5 < e)) : 0);
      }
    }
    return { cells, glyph, glyphs: latin ? text.length : 1, cols, rows: ROWS };
  }, [text, font]);
}

export function Monument({ t, dur, items, text, font, tall, pictures, channels, videoRefs }: SceneProps & ClipProps) {
  const { cells, cols, rows } = useCells(text || items[0].label, font);
  const [skin, ground, sky, big, small] = useMemo(() => [stone(), meadow(), paintedSky(), rock(3, 0.045), rock(2, 0.17)], []);
  const clips = useClips([channels[0]], [t]);
  const leaf = useLeaf();
  const U = 0.46;
  const done = Math.max(1, items[0].at);      // آخری پتھر اسی لفظ پر رکھا جائے
  const fall = items[1]?.at ?? dur + 99;       // دوسرا لفظ ہو تو اس پر سب ڈھہ جائے
  const W = cols * U;
  const dist = (W / 2 + 1.4) / (tall ? 0.39 : 0.6);
  const hit = Math.max(0, 1 - Math.abs(t - done) / 0.35) + Math.max(0, 1 - Math.abs(t - fall - 0.5) / 0.6);
  const go = ease(t, -0.6, dur + 1);
  return (
    <>
      <Atmosphere bg="#A9B9BF" haze="#E8DCC0" hazeK={0.35} fogNear={dist + 16} fogFar={dist + 90} env={0.5} bloom={0.32} threshold={1} exposure={1.1} />
      <Cam lift={0.04} fov={40} t={t} tall={tall} shake={1 + hit * 3}
        pos={[mix(-W * 0.22, W * 0.16, go), mix(1.1, 2.5, go), dist * mix(1.12, 0.94, go)]} look={[0, mix(3.5, 3.9, go), 0]} />
      <Exit pos={[0, rows * U * 0.5, 1]} w={W * 0.3} h={rows * U} />
      <ambientLight intensity={0.62} color="#CFE0F0" />
      <KeyLight pos={[-14, 15, 13]} color="#FFE3B4" intensity={2.3} span={W * 0.75} />
      <Clip i={0} clips={clips} refs={videoRefs}>{(tex) => (
        <mesh position={[0, tall ? 46 : 24, -62]}><planeGeometry args={tall ? [240, 135] : [214, 120]} /><meshBasicMaterial key={tex ? "v" : "s"} map={tex ?? pictures[0] ?? sky} fog={false} /></mesh>
      )}</Clip>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[240, 130]} /><meshStandardMaterial map={ground} roughness={1} /></mesh>
      {/* دور کی پہاڑیاں */}
      {[[-46, 7], [-15, 4.6], [20, 6], [52, 8.4]].map(([x, h]) => <mesh key={x} position={[x, 0, -50]} scale={[27, h, 9]}><sphereGeometry args={[1, 40, 20]} /><meshStandardMaterial color="#6F7D5B" roughness={1} /></mesh>)}
      <Many count={cells.length}
        place={(i, o) => {
          const [cx, cy] = cells[i];
          const start = 0.05 + (cy / rows) * Math.max(0.3, done - 1.05) + rnd(`d${i}`, 0, 0.35);
          const q = clamp01((t - start) / 0.55);
          const home: V3 = [cx * U, (cy + 0.5) * U, rnd(`z${i}`, -0.06, 0.06)];
          const loose = t - fall - rnd(`f${i}`, 0, 0.25) - (cy / rows) * 0.12;
          let y = home[1] + (1 - q * q) * 11;
          let [x, z] = [home[0], home[2]];
          const turn: V3 = [rnd(`rx${i}`, -0.05, 0.05), rnd(`ry${i}`, -0.07, 0.07), rnd(`rz${i}`, -0.05, 0.05)];
          if (loose > 0) {
            const vy = rnd(`vy${i}`, -0.5, 2.4);
            const land = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0, home[1] - U / 2))) / G;
            const s = Math.min(loose, land);
            y = Math.max(U / 2, home[1] + vy * s - (G * s * s) / 2);
            const slide = s + Math.min(0.35, Math.max(0, loose - land)) * 0.4;
            x += rnd(`vx${i}`, -2.2, 2.2) * slide;
            z += rnd(`vz${i}`, -0.6, 4.2) * slide;
            for (let a = 0; a < 3; a++) turn[a] += rnd(`w${a}${i}`, -5, 5) * slide;
          }
          o.position.set(x, y, z);
          o.rotation.set(...turn);
          const s = q > 0 ? U * rnd(`s${i}`, 0.98, 1.07) : 0.0001;
          o.scale.set(s, s, s * 2.3);
        }}
        tint={(i, c) => c.set(["#E4D8C2", "#CFC2AB", "#F0E7D4", "#BFB199", "#D9C8A8"][i % 5])}>
        <primitive object={big} attach="geometry" />
        <meshStandardMaterial map={skin} roughness={0.92} />
      </Many>
      <Many count={130}
        place={(i, o) => {
          const a = rnd(`ra${i}`, 0, 6.28);
          const r = rnd(`rr${i}`, 0.55, 1.7);
          const s = rnd(`rs${i}`, 0.1, 0.62) ** 1.3;
          o.position.set(Math.cos(a) * r * W * 0.62, s * 0.3, Math.sin(a) * r * 7 + 0.5);
          o.rotation.set(rnd(`r1${i}`, 0, 3), rnd(`r2${i}`, 0, 3), rnd(`r3${i}`, 0, 3));
          o.scale.setScalar(s);
        }}
        tint={(i, c) => c.set(i % 3 ? "#B9AD97" : "#8F8775")}>
        <primitive object={small} attach="geometry" />
        <meshStandardMaterial map={skin} roughness={0.95} />
      </Many>
      <Many count={2600} shadow={false}
        place={(i, o) => {
          o.position.set(rnd(`gx${i}`, -1, 1) * W * 1.1, 0, mix(-9, dist * 0.8, rnd(`gz${i}`)));
          o.rotation.set(0.25 + Math.sin(t * 1.7 + o.position.x * 0.8) * 0.13, rnd(`gr${i}`, 0, 6.28), 0);
          o.scale.set(0.085, rnd(`gh${i}`, 0.18, 0.62), 0.6);
        }}
        tint={(i, c) => c.set(["#7C8A3F", "#98994F", "#5F7034", "#B0A15E"][i % 4])}>
        <primitive object={leaf} attach="geometry" />
        <meshStandardMaterial roughness={0.8} side={THREE.DoubleSide} />
      </Many>
      <Dust t={t} count={240} box={[W + 8, 7, 14]} center={[0, 3, 4]} color="#FFF3D0" size={0.035} />
      {hit > 0 && Array.from({ length: 12 }, (_, i) => <Glow key={i} pos={[rnd(`hx${i}`, -0.5, 0.5) * W, 0.5, 1.6]} size={3.4 + 2 * (1 - hit)} color="#CBB790" k={0.12 * hit} />)}
    </>
  );
}

// ================================================================ window

export function Passing({ t, dur, items, font, tall, pictures, channels, videoRefs }: SceneProps & ClipProps) {
  const [floor, wall, frame, trees] = useMemo(() => [planks([4, 4]), plaster([3, 1.6]), wood(), garden()], []);
  const clips = useClips([channels[0]], [t]);
  const p = clamp01(t / dur);
  const rush = p * p * (3 - 2 * p);
  const sun = 0.5 + 0.5 * Math.sin(rush * 34);       // دن رات تیزی سے بدلتے ہیں
  const warm = new THREE.Color("#5F79B8").lerp(new THREE.Color("#FFD79A"), sun);
  const push = ease(t, -0.6, dur + 0.8);
  const bar = (x: number, y: number, w: number, h: number, d = 0.3) => (
    <mesh key={`${x},${y}`} position={[x, y, 0.2]} castShadow><boxGeometry args={[w, h, d]} /><meshStandardMaterial map={frame} color="#C8A888" roughness={0.5} /></mesh>
  );
  return (
    <>
      <Atmosphere bg="#1A130D" haze="#8A6A44" hazeK={0.35} fogNear={18} fogFar={50} env={0.34} bloom={0.42} threshold={1} exposure={1.15} />
      <Cam lift={0.04} fov={40} t={t} tall={tall} pos={[mix(-1.7, 0.7, push), 3.3, mix(tall ? 13.5 : 11.4, tall ? 10.8 : 8.4, push)]} look={[0, mix(3.5, 3.8, push), 0]} />
      <Exit pos={[0, 4.35, 0.2]} w={6.2} h={4.8} />
      <ambientLight intensity={0.3 + 0.16 * sun} color="#D8C8B0" />
      <directionalLight position={[-6, 9, 10]} intensity={0.55} color="#FFE0B4" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[40, 40]} /><meshStandardMaterial map={floor} roughness={0.42} envMapIntensity={0.6} /></mesh>
      <mesh position={[0, 6, 0]} receiveShadow><planeGeometry args={[34, 12]} /><meshStandardMaterial map={wall} roughness={0.95} /></mesh>
      <mesh position={[0, 0.35, 0.1]}><boxGeometry args={[34, 0.7, 0.2]} /><meshStandardMaterial map={frame} roughness={0.6} /></mesh>
      <Clip i={0} clips={clips} refs={videoRefs}>{(tex) => (
        <mesh position={[0, 4.35, 0.06]}><planeGeometry args={[6.4, 4.8]} />
          <meshBasicMaterial key={tex ? "v" : "s"} map={tex ?? pictures[0] ?? trees} color={new THREE.Color("#7C8FC4").lerp(new THREE.Color("#FFFFFF"), 0.35 + 0.65 * sun)} fog={false} /></mesh>
      )}</Clip>
      {bar(-3.3, 4.35, 0.34, 5.3)}{bar(3.3, 4.35, 0.34, 5.3)}{bar(0, 6.9, 6.9, 0.36)}{bar(0, 4.36, 0.15, 4.8, 0.2)}{bar(0.001, 5.4, 6.4, 0.13, 0.2)}
      <mesh position={[0, 1.82, 0.55]} castShadow receiveShadow><boxGeometry args={[7.6, 0.24, 1.3]} /><meshStandardMaterial map={frame} color="#C8A888" roughness={0.45} /></mesh>
      <spotLight position={[2, 9, -1.5]} intensity={30} color={warm} angle={0.9} penumbra={1} distance={26} />
      <pointLight position={[0, 4.4, 2.2]} intensity={24 * (0.35 + 0.65 * sun)} color={warm} distance={15} />
      {/* پودا بیج سے درخت جیسا، گھڑی کی سوئیاں بھاگتی ہوئیں */}
      <Plant pos={[2.25, 1.94, 0.75]} s={1} grow={0.12 + 1.25 * rush} t={t * 2.2} id="grow" />
      <group position={[-5.1, 5.1, 0.1]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.95, 0.95, 0.18, 48]} /><meshStandardMaterial color={BRASS} metalness={0.9} roughness={0.32} /></mesh>
        <mesh position={[0, 0, 0.1]}><circleGeometry args={[0.8, 48]} /><meshStandardMaterial color="#E9DDC0" roughness={0.8} /></mesh>
        {Array.from({ length: 12 }, (_, i) => <mesh key={i} position={[Math.sin(i * 0.5236) * 0.68, Math.cos(i * 0.5236) * 0.68, 0.11]} rotation={[0, 0, -i * 0.5236]}><boxGeometry args={[0.03, 0.12, 0.01]} /><meshStandardMaterial color="#2A1A10" /></mesh>)}
        {[[0.62, rush * 130, 0.035], [0.42, rush * 34, 0.055]].map(([len, a, w]) => <mesh key={len} position={[Math.sin(a) * len / 2, Math.cos(a) * len / 2, 0.13]} rotation={[0, 0, -a]}><boxGeometry args={[w, len, 0.02]} /><meshStandardMaterial color="#1C120A" /></mesh>)}
      </group>
      <Books pos={[-1.9, 1.94, 0.75]} turn={0.25} />
      {/* کیلنڈر کے صفحے ہوا میں */}
      <Many count={44}
        place={(i, o) => {
          const a = t * mix(0.8, 1.7, rush) - rnd(`ca${i}`, 0, dur * 1.2);
          const q = a - Math.floor(a / 3) * 3;
          o.position.set(-5.4 + q * 4.4 + Math.sin(q * 3 + i) * 0.4, 3.4 + rnd(`cy${i}`, -1.6, 2) + Math.sin(q * 2.4 + i) * 0.7, 1 + rnd(`cz${i}`, 0, 3.6));
          o.rotation.set(q * 3 + i, q * 2.2 + i * 2, q * 1.4);
          o.scale.setScalar(a > 0 ? clamp01(q * 4) * clamp01((3 - q) * 3) * 0.48 + 0.0001 : 0.0001);
        }}>
        <planeGeometry args={[0.8, 1]} /><meshStandardMaterial color="#F2E8D0" roughness={0.85} side={THREE.DoubleSide} />
      </Many>
      {items.map((s, i) => (
        <Label key={i} text={s.label} font={font} pos={[0, tall ? 5.6 : 2.95, 4.7]} h={tall ? 0.6 : 0.52} color="#FFEFCB" face plate
          k={ease(t, s.at - 0.05, s.at + 0.25) * (1 - ease(t, (items[i + 1]?.at ?? 99) - 0.2, (items[i + 1]?.at ?? 99) - 0.05))} />
      ))}
      <Dust t={t} count={180} box={[13, 7, 7]} center={[0, 4, 3]} color="#FFE6B8" size={0.02} />
    </>
  );
}

// ================================================================ collapse

const TOWERS = 8;
const COIN = 0.11;

export function Collapse({ t, dur, items, font, tall }: SceneProps) {
  const jobs = items[0];
  const money = items[1] ?? { label: "", at: dur * 0.6 };
  const [top, crate] = useMemo(() => [wood(), planks([1, 0.5])], []);
  const over = ease(t, money.at - 0.7, money.at + 0.1);
  const back = ease(t, money.at + 1.1, dur + 0.4);
  const X = tall ? 2.6 : 4.4;
  const coins = useMemo(() => {
    const out: { x: number; z: number; k: number; tower: number }[] = [];
    for (let j = 0; j < TOWERS; j++) {
      const n = 14 + Math.floor(rnd(`tn${j}`, 0, 26));
      for (let k = 0; k < n; k++) out.push({ x: ((j % 4) - 1.5) * 0.98 + (j > 3 ? 0.42 : 0), z: j > 3 ? -1 : 0.25, k, tower: j });
    }
    return out;
  }, []);
  const pcs = [-1.75, 0, 1.75];
  const leaf = useLeaf();
  // سین لمبا ہو تو ملبے کے بیچ نئی کونپلیں پھوٹتی ہیں (نقصان کے بعد نئی شروعات)
  const sprout = money.at + 3.6;
  return (
    <>
      <Atmosphere bg="#1E150D" haze="#A6794A" hazeK={0.42} fogNear={17} fogFar={60} env={0.45} bloom={0.38} threshold={1} exposure={1.12} />
      <Cam lift={0.05} fov={40} t={t} tall={tall} shake={1.4}
        pos={[mix(mix(-X - 1.4, X + 0.9, over), 0, back), mix(2.9, 3.7, back), mix(tall ? 9.6 : 8, tall ? 16.5 : 14.2, back) - 3.6 * ease(t, money.at + 4, dur + 1)]}
        look={[mix(mix(-X, X, over), 0, back), mix(1.9, 2, back), 0]} />
      <Exit pos={[0, 2.6, 0]} w={3} h={4.4} />
      <ambientLight intensity={0.42} color="#EAD6B4" />
      <KeyLight pos={[-7, 12, 9]} color="#FFE4BC" intensity={1.8} span={13} />
      <Study t={t} z={-8} scale={1.4} />
      {/* دفتر: لکڑی کی میزیں، پرانے کمپیوٹر جو ایک ایک کر کے گرتے ہیں */}
      {pcs.map((px, i) => {
        const s = t - (jobs.at + i * 0.28);
        const tip = clamp01(s / 0.5);
        const f = Math.max(0, s - 0.5);
        const yTop = 1.5;
        const drop = Math.min(f, Math.sqrt((2 * (yTop - 0.05)) / G));
        const after = Math.max(0, f - drop);
        const bounce = after > 0 && after < 0.36 ? 0.24 * Math.sin((after / 0.36) * Math.PI) : 0;
        const y = f > 0 ? Math.max(0.58, yTop + 0.55 - (G * drop * drop) / 2) + bounce : yTop + 0.55 + Math.sin(tip * 1.2) * 0.08;
        const lit = s < 0.7 ? 1 : 0;
        return (
          <group key={px} position={[-X + px, 0, 0]}>
            <mesh position={[0, yTop - 0.06, 0]} castShadow receiveShadow><boxGeometry args={[1.62, 0.12, 1.2]} /><meshStandardMaterial map={crate} roughness={0.5} /></mesh>
            {[[-0.72, -0.5], [0.72, -0.5], [-0.72, 0.5], [0.72, 0.5]].map(([lx, lz]) => <mesh key={`${lx}${lz}`} position={[lx, 0.72, lz]} castShadow><boxGeometry args={[0.1, 1.44, 0.1]} /><meshStandardMaterial map={top} roughness={0.6} /></mesh>)}
            <group position={[rnd(`pd${i}`, -0.2, 0.2) * f * 2 * (after ? 1 : 1), y, 0.1 + tip * 0.42 + Math.min(drop + after * 0.25, 0.75) * 1.7]} rotation={[tip * 0.7 + drop * 2.3, rnd(`pr${i}`, -0.5, 0.5) * drop * 2, rnd(`pz${i}`, -0.5, 0.5) * drop * 2]}>
              <mesh castShadow><boxGeometry args={[1.08, 0.92, 0.62]} /><meshStandardMaterial color="#D2C5A6" roughness={0.6} /></mesh>
              <mesh position={[0, 0, -0.44]} castShadow><boxGeometry args={[0.74, 0.66, 0.34]} /><meshStandardMaterial color="#BDB08F" roughness={0.65} /></mesh>
              <mesh position={[0, 0.05, 0.315]}><planeGeometry args={[0.86, 0.66]} /><meshBasicMaterial color={lit ? new THREE.Color("#8FE0B0").multiplyScalar(0.75 + 0.25 * Math.sin(t * 31 + i) * tip) : "#0E1512"} /></mesh>
              {lit > 0 && [0.2, 0.1, 0, -0.1].map((ly, l) => <mesh key={ly} position={[-0.12 + l * 0.03, ly + 0.05, 0.32]}><planeGeometry args={[0.5 - l * 0.07, 0.03]} /><meshBasicMaterial color="#0F3A24" /></mesh>)}
            </group>
          </group>
        );
      })}
      <Many count={120}
        place={(i, o) => {
          const s = t - jobs.at - 0.1 - rnd(`pa${i}`, 0, 1.1);
          if (s <= 0) { o.scale.setScalar(0.0001); return; }
          const up = rnd(`pv${i}`, 2.6, 5.4) * (1 - Math.exp(-1.7 * s));
          const y = Math.max(0.02 + i * 0.0006, 1.6 + up - 0.62 * s * s * 0.55);
          const air = y > 0.1 ? 1 : 0;
          const live = air ? s : 3.4;
          o.position.set(-X + rnd(`px${i}`, -2.4, 2.4) + Math.sin(live * 1.8 + i) * 0.7 + rnd(`pw${i}`, -0.4, 1.5) * live * 0.7, y, rnd(`pz${i}`, -1.5, 2.6) + Math.cos(live * 1.5 + i) * 0.5);
          o.rotation.set(air ? live * rnd(`p1${i}`, 1, 3.6) : -Math.PI / 2, air ? live * 1.3 + i : 0, i);
          o.scale.setScalar(0.42);
        }}>
        <planeGeometry args={[0.78, 1.05]} /><meshStandardMaterial color="#F4ECD8" roughness={0.85} side={THREE.DoubleSide} />
      </Many>
      {/* سکّوں کے مینار: پہلے بنیاد سے جھکتے ہیں، پھر ہر سکّہ الگ گرتا ہے */}
      <Many count={coins.length}
        place={(i, o) => {
          const c = coins[i];
          const s = t - money.at - (c.tower % 4) * 0.2 - (c.tower > 3 ? 0.32 : 0);
          const h = (c.k + 0.5) * COIN;
          const dir = rnd(`td${c.tower}`, -0.5, 0.5) + 0.5;
          const lean = s > 0 ? 1.25 * Math.min(s, 0.62) ** 2 : 0;
          let [x, y, z] = [c.x + Math.sin(lean) * h * Math.cos(dir), Math.cos(lean) * h, c.z + Math.sin(lean) * h * Math.sin(dir)];
          let [rx, rz] = [Math.sin(dir) * lean, -Math.cos(dir) * lean];
          if (s > 0.62) {
            const f = s - 0.62;
            const v = h * 1.55;
            const ground = COIN / 2 + rnd(`cg${i}`, 0, 0.2);
            const land = Math.sqrt((2 * Math.max(0, y - ground)) / G);
            const q = Math.min(f, land);
            const roll = q + Math.min(0.6, Math.max(0, f - land)) * 0.45;
            x += (v * Math.cos(dir) + rnd(`cx${i}`, -0.7, 0.7)) * roll;
            z += (v * Math.sin(dir) + rnd(`cz${i}`, -0.5, 1)) * roll;
            y = Math.max(ground, y - (G * q * q) / 2);
            const flat = clamp01((f - land) * 4);
            rx = mix(rx + rnd(`c1${i}`, -7, 7) * q, rnd(`c3${i}`, -0.16, 0.16), flat);
            rz = mix(rz + rnd(`c2${i}`, -7, 7) * q, rnd(`c4${i}`, -0.16, 0.16), flat);
          }
          const rise = settle(t, -0.4 + c.k * 0.01, 0.5);
          o.position.set(X + x + rnd(`cj${i}`, -0.02, 0.02), y * Math.max(rise, 0.001), z);
          o.rotation.set(rx, 0, rz);
          o.scale.set(0.38, COIN * 0.92, 0.38);
        }}
        tint={(i, c) => c.set(["#D6A548", "#C08F38", "#E6BC66", "#B77E3A"][i % 4])}>
        <cylinderGeometry args={[1, 1, 1, 30]} /><meshStandardMaterial metalness={0.88} roughness={0.42} />
      </Many>
      {t > sprout && dur > sprout + 1 && (
        <Many count={16 * 9}
          place={(i, o) => {
            const plant = Math.floor(i / 9);
            const k = settle(t, sprout + rnd(`ns${plant}`, 0, Math.min(2.6, dur - sprout - 0.8)), 1.1);
            const s = k * rnd(`nh${plant}`, 0.7, 1.5);
            o.position.set(((plant + 0.5) / 16 - 0.5) * (tall ? 8 : 12.5) + rnd(`nx${plant}`, -0.3, 0.3), 0, rnd(`nz${plant}`, 0.6, 3.4));
            o.rotation.set(0.12 + ((i % 9) / 9) * 0.95 + Math.sin(t * 1.3 + i) * 0.03, (i % 9) * 2.4 + plant, 0, "YXZ");
            o.scale.set(0.3 * s + 0.0001, s + 0.0001, 0.7 * s + 0.0001);
          }}
          tint={(i, c) => c.set(["#6FA045", "#4F8238", "#8DB955"][i % 3])}>
          <primitive object={leaf} attach="geometry" /><meshStandardMaterial roughness={0.55} side={THREE.DoubleSide} />
        </Many>
      )}
      <Label text={jobs.label} font={font} pos={[-X, tall ? 4.6 : 3.45, 2.7]} h={0.5} color="#FFEFCB" face plate k={ease(t, jobs.at - 0.05, jobs.at + 0.25)} />
      {money.label && <Label text={money.label} font={font} pos={[X, tall ? 4.6 : 3.45, 2.7]} h={0.5} color="#FFEFCB" face plate k={ease(t, money.at - 0.05, money.at + 0.25)} />}
      <Dust t={t} count={260} box={[18, 7, 9]} center={[0, 3, 2]} color="#FFE2B0" size={0.024} />
    </>
  );
}
