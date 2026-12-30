// بار بار کام آنے والے دو ٹکڑے:
// Cracks   = بڑے 3D لفظ میں پھیلتی دہکتی دراڑیں، اور جھڑتے ٹکڑے
// JobCoins = network منظر: پیتل کے گولے کے گرد درجنوں سکّے، ہر ایک روشنی کے دھاگے سے جڑا ہوا
// JobCards = gallery: باقی سب پیشے بھی ویسے ہی تصویر والے cards، ایک سے اگلے تک پھیلتا network
import { useMemo } from "react";
import * as THREE from "three";
import { Beam, Glow, Many, alongBeam, clamp01, ease, rnd, useTextTexture, type V3 } from "./kit";

// ================================================================ دراڑیں

const CRACK_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }";
// r = پتلی دہکتی لکیر، b = اس کا گہرا کنارہ؛ دونوں کی قدر = دراڑ وہاں کب پہنچتی ہے
const CRACK_FRAG = `varying vec2 vUv; uniform sampler2D map; uniform float k; uniform float heat;
void main(){ vec4 c = texture2D(map, vUv); if (c.a < .5) discard;
  float hot = step(.02, c.r) * step(c.r, k); float dark = step(.02, c.b) * step(c.b, k);
  if (hot + dark < .5) discard;
  gl_FragColor = vec4(hot > .5 ? vec3(1., .5, .12) * heat : vec3(.10, .02, .005), 1.); }`;

export function Cracks({ text, font, pos, h, t }: { text: string; font: string; pos: V3; h: number; t: number }) {
  const { tex, aspect } = useTextTexture(text, font, 900);
  const { map, chips } = useMemo(() => {
    const face = tex.image as HTMLCanvasElement;
    const c = document.createElement("canvas");
    [c.width, c.height] = [face.width, face.height];
    const g = c.getContext("2d")!;
    const [w, H] = [c.width, c.height];
    g.lineCap = "round";
    g.lineJoin = "round";
    const lines: { p: [number, number][]; at: number; w: number }[] = [];
    const grow = (x: number, y: number, a: number, at: number, width: number, depth: number, id: string) => {
      const p: [number, number][] = [[x, y]];
      const n = 5 + Math.floor(rnd(`cn${id}`) * 5);
      for (let i = 0; i < n; i++) {
        a += rnd(`ca${id}${i}`, -0.75, 0.75);
        const step = rnd(`cs${id}${i}`, 0.03, 0.085) * H;
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        p.push([x, y]);
        if (depth < 2 && rnd(`cb${id}${i}`) > 0.5) grow(x, y, a + (rnd(`cd${id}${i}`) > 0.5 ? 1 : -1) * rnd(`ce${id}${i}`, 0.5, 1.2), at + 0.05 * (i + 1), width * 0.6, depth + 1, `${id}${i}_`);
      }
      lines.push({ p, at, w: width });
    };
    const roots = Math.max(5, Math.round(aspect * 3.4));
    for (let i = 0; i < roots; i++) {
      const top = i % 2 === 0;
      grow(((i + 0.5 + rnd(`cx${i}`, -0.25, 0.25)) / roots) * w, H * (top ? 0.2 : 0.8), top ? 1.57 : -1.57, rnd(`ct${i}`, 0.06, 0.3), H * 0.013, 0, `${i}_`);
    }
    for (const pass of ["b", "r"]) {
      g.globalCompositeOperation = pass === "b" ? "source-over" : "lighter";
      for (const l of lines) for (let i = 1; i < l.p.length; i++) {
        const v = Math.round(clamp01(l.at + (i / l.p.length) * 0.45) * 250) + 5;
        g.strokeStyle = pass === "b" ? `rgb(0,0,${v})` : `rgb(${v},0,0)`;
        g.lineWidth = Math.max(2, l.w * (1 - (i / l.p.length) * 0.65) * (pass === "b" ? 2.3 : 1));
        g.beginPath();
        g.moveTo(...l.p[i - 1]);
        g.lineTo(...l.p[i]);
        g.stroke();
      }
    }
    g.globalCompositeOperation = "destination-in";
    g.drawImage(face, 0, 0);
    const m = new THREE.CanvasTexture(c);
    m.minFilter = THREE.LinearFilter;
    m.generateMipmaps = false;
    const spots = lines.flatMap((l) => l.p).map(([x, y]) => [(x / w - 0.5) * h * aspect, (0.5 - y / H) * h] as [number, number]);
    return { map: m, chips: spots };
  }, [tex, aspect, h]);
  const uniforms = useMemo(() => ({ map: { value: map }, k: { value: 0 }, heat: { value: 1 } }), [map]);
  if (t <= 0) return null;
  const k = 1 - Math.exp(-t * 2.6);
  return (
    <group position={pos}>
      <mesh renderOrder={6}>
        <planeGeometry args={[h * aspect, h]} />
        <shaderMaterial uniforms={uniforms} uniforms-k-value={k} uniforms-heat-value={1.15 + 0.2 * Math.sin(t * 5)} vertexShader={CRACK_VERT} fragmentShader={CRACK_FRAG} transparent toneMapped />
      </mesh>
      <Many count={60} place={(i, o) => { // جھڑتے ٹکڑے
        const [x, y] = chips[Math.floor(rnd(`cc${i}`) * chips.length)];
        const d = t - 0.12 - rnd(`cw${i}`, 0, 1.5);
        if (d <= 0) return void o.scale.setScalar(0.0001);
        o.position.set(x + rnd(`cv${i}`, -1, 1) * d, y - 4.5 * d * d, 0.3 + rnd(`cz${i}`, 0.5, 2.6) * d);
        o.rotation.set(d * 5, d * 4 + i, d * 3);
        o.scale.setScalar(h * rnd(`cq${i}`, 0.008, 0.028));
      }} tint={(i, c) => c.set(i % 2 ? "#B45A1C" : "#7A3A12")}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.8} emissive="#FF7A20" emissiveIntensity={0.35} flatShading />
      </Many>
    </group>
  );
}

// ================================================================ درجنوں پیشے

const JOBS: [string, string][] = [
  ["🩺", "Doctor"], ["✈️", "Pilot"], ["👨‍🍳", "Chef"], ["🎨", "Artist"], ["⚖️", "Lawyer"], ["🌾", "Farmer"], ["🧪", "Chemist"], ["🚚", "Driver"], ["💻", "Coder"], ["🎻", "Musician"],
  ["🏗️", "Builder"], ["📷", "Photographer"], ["🦷", "Dentist"], ["📐", "Architect"], ["🧵", "Tailor"], ["📰", "Reporter"], ["🔬", "Scientist"], ["💊", "Pharmacist"], ["🏦", "Banker"], ["🎬", "Director"],
  ["🔧", "Mechanic"], ["📚", "Librarian"], ["🚒", "Firefighter"], ["🐄", "Vet"], ["⚙️", "Engineer"], ["🧮", "Accountant"], ["🗣️", "Translator"], ["🛠️", "Repairer"], ["🏥", "Nurse"], ["🎓", "Professor"],
  ["🧱", "Mason"], ["☕", "Barista"], ["✂️", "Barber"], ["📦", "Packer"], ["🚢", "Sailor"], ["🔭", "Astronomer"], ["🖋️", "Writer"], ["🎮", "Designer"], ["🛒", "Cashier"], ["🪡", "Embroiderer"],
];

const THINGS: [RegExp, string][] = [
  [/work|job|office/i, "🛠️"], [/scien|research/i, "🔬"], [/world|earth|life|people|everyone/i, "🌍"], [/money|econom|business|bank/i, "🪙"],
  [/school|educat|learn/i, "📚"], [/health|medic|hospital/i, "🩺"], [/phone|mobile/i, "📱"], [/cloud|server|data/i, "🗄️"], [/home|family/i, "🏡"],
  [/farm|food/i, "🌾"], [/car|transport|travel/i, "🚗"], [/law|govern/i, "⚖️"], [/art|creativ/i, "🎨"], [/time|year/i, "⏳"], [/energy|power|electric/i, "💡"],
  [/news|media/i, "📰"], [/space|sky/i, "🔭"], [/teacher/i, "🎓"], [/student/i, "🎒"], [/carpenter/i, "🪚"], [/brain|mind|think|idea/i, "💡"], [/book|knowledge/i, "📖"],
];
/** label کے لیے علامت؛ نہ ملے تو سکّے پر صرف نام */
export const iconFor = (label: string) => JOBS.find(([, n]) => n.toLowerCase() === label.toLowerCase())?.[0]
  ?? THINGS.find(([re]) => re.test(label))?.[1] ?? "";

/** پیتل کا سکّہ جس پر پیشے کی علامت کندہ ہے */
export function coin(icon: string, name: string, big = false) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(96, 84, 10, 128, 128, 130);
  r.addColorStop(0, "#F6DFA6");
  r.addColorStop(0.55, "#D2A354");
  r.addColorStop(1, "#8A5E26");
  g.fillStyle = r;
  g.beginPath();
  g.arc(128, 128, 126, 0, 7);
  g.fill();
  g.strokeStyle = "rgba(74,44,14,.75)";
  g.lineWidth = 5;
  g.beginPath();
  g.arc(128, 128, 110, 0, 7);
  g.stroke();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `${big ? 92 : 98}px 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`;
  g.filter = "sepia(.55) saturate(1.15) contrast(1.05)";
  g.fillText(icon, 128, big ? 94 : 108);
  g.filter = "none";
  g.fillStyle = "#3A2008";
  g.font = `700 ${name.length > 9 ? 25 : 31}px 'Palatino Linotype', Georgia, serif`;
  if (!icon || big) g.font = `700 ${name.length > 14 ? 21 : name.length > 9 ? 29 : 44}px 'Palatino Linotype', Georgia, serif`;
  g.fillText(name, 128, icon ? (big ? 178 : 187) : 130);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** بیچ کا مستطیل (تصویریں) چھوڑ کر اس کے گرد برابر بکھری جگہیں؛ floor سے نیچے captions ہیں، وہاں کچھ نہیں */
export function around(count: number, inner: [number, number], stretch: [number, number], floor: number): [number, number][] {
  const out: [number, number][] = [];
  for (let j = 0; out.length < count && j < 4000; j++) {
    const r = Math.sqrt(j + 0.5) * 1.17;
    const a = j * 2.399963;
    const [x, z] = [Math.cos(a) * r * stretch[0], Math.sin(a) * r * stretch[1]];
    if (z < floor && Math.abs(x) < stretch[0] * 14.5 && (Math.abs(x) > inner[0] || Math.abs(z) > inner[1])) out.push([x, z]);
  }
  return out;
}

// ================================================================ ایک جیسے تصویر والے cards

const [CARD_W, CARD_H] = [1.62, 2.04];   // gallery کے بڑے print کی ہی شکل (2.5 x 3.15)
const [GRID_X, GRID_Z] = [1.98, 2.44];
const [ATLAS_COLS, ATLAS_ROWS] = [8, 5]; // zam/jobs.py والی ترتیب

/** cards کی دیوار: بیچ کا حصہ (نام والے بڑے cards) خالی، باقی برابر قطاروں میں، بیچ سے باہر کی طرف */
export function wall(count: number, inner: [number, number], tall: boolean): [number, number][] {
  const shape = tall ? 0.62 : 1.9; // پھیلاؤ کی چوڑائی / اونچائی
  const all: { p: [number, number]; d: number }[] = [];
  for (let r = -14; r <= 14; r++) for (let c = -16; c <= 16; c++) {
    const x = (c + (r % 2 ? 0.5 : 0)) * GRID_X;
    const z = r * GRID_Z;
    if (Math.abs(x) < inner[0] + CARD_W * 0.42 && Math.abs(z) < inner[1] + CARD_H * 0.36) continue;
    if (z > inner[1] + (tall ? 5.4 : 2.6)) continue; // نیچے captions کی جگہ
    all.push({ p: [x + rnd(`wx${r}${c}`, -0.07, 0.07), z + rnd(`wz${r}${c}`, -0.07, 0.07)], d: Math.max(Math.abs(x) / shape, Math.abs(z + (tall ? 1.6 : 0.8))) });
  }
  return all.sort((a, b) => a.d - b.d).slice(0, count).map((s) => s.p);
}

/** تصویروں والی atlas نہ ملے (پرانے پراجیکٹ، یا انٹرنیٹ نہیں): وہی card، تصویر کی جگہ پیشے کی علامت */
function plainAtlas() {
  const [w, h] = [250, 315];
  const c = document.createElement("canvas");
  [c.width, c.height] = [w * ATLAS_COLS, h * ATLAS_ROWS];
  const g = c.getContext("2d")!;
  g.fillStyle = "#CDC1A8";
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = "center";
  g.textBaseline = "middle";
  JOBS.forEach(([icon, name], i) => {
    const [x, y] = [(i % ATLAS_COLS) * w, Math.floor(i / ATLAS_COLS) * h];
    g.fillStyle = ["#7C5A3A", "#5E6B4A", "#8A4A34", "#4C5A66"][i % 4];
    g.fillRect(x + 12, y + 12, w - 24, w - 24);
    g.font = "118px 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";
    g.fillText(icon, x + w / 2, y + w / 2 + 6);
    g.fillStyle = "#2A1A10";
    g.font = `700 ${name.length > 10 ? 32 : 40}px 'Palatino Linotype', Georgia, serif`;
    g.fillText(name, x + w / 2, y + h - 40);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function JobCards({ spots, hubs, atlas, t, at, colors }: {
  spots: [number, number][]; hubs: [number, number][]; atlas: THREE.Texture | null; t: number; at: number; colors: string[];
}) {
  const map = useMemo(() => atlas ?? plainAtlas(), [atlas]);
  const faces = useMemo(() => Array.from({ length: ATLAS_COLS * ATLAS_ROWS }, (_, i) => {
    const g = new THREE.PlaneGeometry(CARD_W, CARD_H);
    const uv = g.attributes.uv;
    const [c, r] = [i % ATLAS_COLS, Math.floor(i / ATLAS_COLS)];
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (c + uv.getX(k)) / ATLAS_COLS, 1 - (r + 1 - uv.getY(k)) / ATLAS_ROWS);
    return g;
  }), []);
  // network: ہر card اپنے سے اندر والے قریب ترین card سے جڑتا ہے، پہلے والے نام والے بڑے cards سے
  const web = useMemo(() => {
    const nodes = [...hubs.map((p) => ({ p, from: -1, hop: 0, hub: 0 })), ...spots.map((p) => ({ p, from: 0, hop: 0, hub: 0 }))];
    hubs.forEach((_, i) => { nodes[i].hub = i; });
    for (let i = hubs.length; i < nodes.length; i++) {
      let best = 0;
      let near = Infinity;
      for (let j = 0; j < i; j++) {
        const d = Math.hypot(nodes[i].p[0] - nodes[j].p[0], nodes[i].p[1] - nodes[j].p[1]) + nodes[j].hop * 0.35;
        if (d < near) [near, best] = [d, j];
      }
      nodes[i] = { ...nodes[i], from: best, hop: nodes[best].hop + 1, hub: nodes[best].hub };
    }
    return nodes;
  }, [spots, hubs]);
  const hops = Math.max(1, ...web.map((n) => n.hop));
  const when = (i: number) => at + (web[i].hop / hops) * 1.15 + rnd(`jw${i}`, 0, 0.16);
  return (
    <>
      {spots.map(([x, z], s) => {
        const i = s + hubs.length;
        const start = when(i);
        const k = ease(t, start, start + 0.36);
        if (k <= 0) return null;
        const from = web[web[i].from];
        const color = colors[web[i].hub % colors.length];
        const lit = ease(t, start + 0.15, start + 0.5);
        const a: V3 = [from.p[0], 0.2, from.p[1]];
        const b: V3 = [x, 0.2, z];
        const turn = rnd(`jr${s}`, -0.09, 0.09);
        return (
          <group key={s}>
            <group position={[x, 0.05 + (1 - k) * 2.8, z]} rotation={[0, turn + (1 - k) * 0.6, 0]} scale={0.6 + 0.4 * k}>
              <group rotation={[-Math.PI / 2, 0, 0]}>
                <mesh geometry={faces[(s * 7) % faces.length]} castShadow receiveShadow>
                  <meshStandardMaterial map={map} emissiveMap={map} emissive="#FFFFFF" emissiveIntensity={0.32} color="#A8A8A8" roughness={0.75} side={THREE.DoubleSide} />
                </mesh>
                {lit > 0 && [[0, CARD_H / 2, CARD_W, 0.045], [0, -CARD_H / 2, CARD_W, 0.045], [CARD_W / 2, 0, 0.045, CARD_H], [-CARD_W / 2, 0, 0.045, CARD_H]].map(([ex, ey, w, h]) => (
                  <mesh key={`${ex}${ey}`} position={[ex, ey, 0.02]}><planeGeometry args={[w, h]} /><meshBasicMaterial color={new THREE.Color(color).multiplyScalar(1.6)} transparent opacity={lit} /></mesh>
                ))}
              </group>
            </group>
            <Beam from={a} to={b} lift={0.75} k={ease(t, start - 0.16, start + 0.3)} color={color} width={0.03} heat={1.5} />
            {lit >= 1 && s % 3 === 0 && <Glow pos={alongBeam(a, b, 0.75, (t * 0.8 + rnd(`jp${s}`)) % 1)} size={0.6} color={color} k={0.9} />}
          </group>
        );
      })}
    </>
  );
}

export function JobCoins({ spots, core, t, at, colors }: { spots: [number, number][]; core: V3; t: number; at: number; colors: string[] }) {
  const maps = useMemo(() => JOBS.map(([i, n]) => coin(i, n)), []);
  const far = Math.max(...spots.map(([x, z]) => Math.hypot(x, z)));
  return (
    <>
      {spots.map(([x, z], i) => {
        const wave = at + (Math.hypot(x, z) / far) * 0.75 + rnd(`jw${i}`, 0, 0.12);
        const k = ease(t, wave, wave + 0.34);
        if (k <= 0) return null;
        const to: V3 = [x, 0.2, z];
        const color = colors[i % colors.length];
        const lit = ease(t, wave + 0.2, wave + 0.6);
        return (
          <group key={i}>
            <group position={[x, 0.08 + (1 - k) * 2.6, z]} rotation={[0, rnd(`jr${i}`, -0.22, 0.22), 0]} scale={k}>
              <mesh castShadow><cylinderGeometry args={[0.93, 0.93, 0.13, 40]} /><meshStandardMaterial color="#B98A45" metalness={0.75} roughness={0.35} /></mesh>
              <mesh position={[0, 0.072, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.9, 40]} />
                <meshStandardMaterial map={maps[i % maps.length]} roughness={0.5} metalness={0.15} emissiveMap={maps[i % maps.length]} emissive="#FFFFFF" emissiveIntensity={0.16 + 0.22 * lit} /></mesh>
              <mesh position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.93, 1.02, 44]} /><meshBasicMaterial color={new THREE.Color(color).multiplyScalar(1.6)} transparent opacity={lit * 0.9} /></mesh>
            </group>
            <Beam from={core} to={to} lift={1.1} k={ease(t, wave - 0.1, wave + 0.35)} color={color} width={0.016} heat={1.15} />
            {lit >= 1 && i % 2 === 0 && <Glow pos={alongBeam(core, to, 1.1, (t * 0.55 + rnd(`jp${i}`)) % 1)} size={0.6} color={color} k={0.9} />}
          </group>
        );
      })}
    </>
  );
}
