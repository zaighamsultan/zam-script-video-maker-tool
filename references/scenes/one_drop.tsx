// "But the same drop, falling for thousands of years, makes a hollow in the stone": seen from the top, the years run, the stone sinks in, the last drop falls into still water.
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Atmosphere, Cam, KeyLight, clamp01, ease, mix, rnd, track, type V3 } from "../motion/kit";
import { Counter, onScreen, type OwnProps } from "../motion/parts";
import { canvasTexture } from "../motion/heritage";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "drop", "at": 5.78, "volume": 1.0, "seconds": 2.3}];

const lattice = (id: string, n: number) => Array.from({ length: n * n }, (_, i) => rnd(`${id}${n}_${i}`, 0, 1));
/** Real looking limestone: layers of seamless noise, thin dark veins, small pits */
const rockSkin = (id: string, repeat: [number, number], relief: boolean) => canvasTexture(640, 640, (g) => {
  const S = 640, img = g.createImageData(S, S), sizes = [4, 8, 16, 32, 64, 160], grids = sizes.map((n) => lattice(id, n));
  const at = (o: number, x: number, y: number) => {
    const n = sizes[o], u = (x / S) * n, v = (y / S) * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), G = grids[o], w = (c: number, d: number) => G[(d % n) * n + (c % n)];
    return mix(mix(w(i, j), w(i + 1, j), p), mix(w(i, j + 1), w(i + 1, j + 1), p), q);
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const big = at(0, x, y) * 0.5 + at(1, x, y) * 0.3 + at(2, x, y) * 0.2, fine = at(3, x, y) * 0.4 + at(4, x, y) * 0.35 + at(5, x, y) * 0.25;
    const vein = Math.min(1, Math.abs(at(1, x, y) + 0.35 * at(3, x, y) - 0.68) / 0.035), pit = clamp01((0.24 - at(4, x, y)) / 0.12) * clamp01((at(2, x, y) - 0.4) * 4);
    const h = relief ? 0.3 * big + 0.7 * fine - 0.3 * pit - 0.1 * (1 - vein) : 0.5 + 0.55 * (big - 0.5) + 0.42 * (fine - 0.5) - 0.1 * pit - 0.05 * (1 - vein), n = (y * S + x) * 4;
    const warm = relief ? 0 : (at(1, y, x) - 0.5) * 22;
    img.data[n] = 255 * clamp01(h) + warm; img.data[n + 1] = 252 * clamp01(h) + warm * 0.35; img.data[n + 2] = 244 * clamp01(h) - warm * 0.6; img.data[n + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}, repeat);

const bumps = (x: number, z: number) => 0.05 * Math.sin(x * 1.7 + 0.6) * Math.cos(z * 1.3) + 0.022 * Math.sin(x * 4.1 + z * 2.3) + 0.012 * Math.sin(z * 7.3 - x * 3.1) + 0.006 * Math.sin(x * 15 + z * 11);
const top = (x: number, z: number, hollow: number) => {
  const r = Math.hypot(x, z * 1.08), far = Math.max(0, r - 1.75);
  const w = 0.8 * (1 + 0.05 * Math.sin(Math.atan2(z, x) * 3 + 0.7)), q = clamp01(r / w);
  return bumps(x, z) * (1 - 0.8 * hollow * (1 - q)) - 0.34 * far * far - hollow * 0.62 * (1 - q * q) ** 1.1 + hollow * 0.03 * Math.exp(-(((r - w) / 0.12) ** 2));
};

/** The grey stone of the cave; hollow 0 whole .. 1 with a round basin in its top. wet 0..1 darkens the middle */
function Rock({ hollow, wet, spot }: { hollow: number; wet: number; spot: number }) {
  const [geo, skin, bump] = useMemo(() => {
    const g = new THREE.CircleGeometry(5, 8);
    const pos: number[] = [], idx: number[] = [], uv: number[] = [], R = 110, A = 160;
    for (let i = 0; i <= R; i++) for (let j = 0; j <= A; j++) {
      const r = 4.6 * (i / R) ** 1.35, a = (j / A) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, 0, z); uv.push(x / 3.4, z / 3.4);
      if (i < R && j < A) { const n = i * (A + 1) + j; idx.push(n, n + 1, n + A + 1, n + 1, n + A + 2, n + A + 1); }
    }
    const b = new THREE.BufferGeometry();
    b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    b.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    b.setAttribute("color", new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3));
    b.setIndex(idx);
    g.dispose();
    return [b, rockSkin("r", [1, 1], false), rockSkin("r", [1, 1], true)];
  }, []);
  useLayoutEffect(() => {
    const p = geo.attributes.position, c = geo.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      p.setY(i, top(x, z, hollow));
      const edge = spot * (1 + 0.06 * Math.sin(Math.atan2(z, x) * 3 + 1) + 0.03 * Math.sin(Math.atan2(z, x) * 7));
      const q = clamp01((r - edge) / 0.16 + 0.5), k = 1 - 0.46 * wet * (1 - q * q * (3 - 2 * q));
      c.setXYZ(i, k, k, k * 1.02);
    }
    p.needsUpdate = c.needsUpdate = true;
    geo.computeVertexNormals();
  });
  return <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial map={skin} bumpMap={bump} bumpScale={5} vertexColors color="#D8D0C2" roughness={0.95} envMapIntensity={0.35} side={THREE.DoubleSide} /></mesh>;
}

/** Clear water: bright below where the light gathers, dark at the upper rim, one small window of light on it */
const WATER = { vertexShader: "varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.0); v = normalize(-m.xyz); gl_Position = projectionMatrix * m; }",
  fragmentShader: `varying vec3 n; varying vec3 v; uniform float k;
void main(){ vec3 a = normalize(n); float rim = 1.0 - max(dot(a, normalize(v)), 0.0);
float low = smoothstep(0.45, -0.95, a.y); vec3 c = mix(vec3(0.045,0.07,0.085), vec3(0.50,0.62,0.68), low * low * (1.0 - 0.75 * rim));
c = mix(c, vec3(0.02,0.03,0.04), smoothstep(0.55, 0.95, rim) * 0.75);
c += vec3(0.75,0.85,0.92) * pow(rim, 5.0) * 0.55;
c += vec3(1.0) * smoothstep(0.965, 0.99, dot(a, normalize(vec3(-0.45, 0.62, 0.64)))) * 1.3;
gl_FragColor = vec4(c, k * mix(0.72, 1.0, max(low, rim))); }` };
function Drop({ pos, s, long = 1, k = 1 }: { pos: V3; s: number; long?: number; k?: number }) {
  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(1, 48, 40), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = Math.max(0, y); const thin = 1 - 0.42 * t ** 1.6; p.setXYZ(i, p.getX(i) * thin, y + 0.55 * t ** 2.4, p.getZ(i) * thin); }
    g.computeVertexNormals();
    return g;
  }, []);
  const uniforms = useMemo(() => ({ k: { value: 1 } }), []);
  const ref = useRef<THREE.ShaderMaterial>(null);
  useLayoutEffect(() => { if (ref.current) ref.current.uniforms.k.value = 0.93 * k; });
  return <mesh geometry={geo} position={pos} scale={[s / Math.sqrt(long), s * long, s / Math.sqrt(long)]}><shaderMaterial ref={ref} uniforms={uniforms} transparent {...WATER} /></mesh>;
}

/** Dark wall of the cave far behind, with the pale light of the way out */
function Cave() {
  const wall = useMemo(() => rockSkin("w", [3, 2], false), []);
  return <>
    <mesh position={[0, 3, -9]}><planeGeometry args={[44, 22]} /><meshStandardMaterial map={wall} color="#6A727A" roughness={1} envMapIntensity={0.1} /></mesh>
    <mesh position={[0, -2.4, -2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[44, 30]} /><meshStandardMaterial map={wall} color="#4A4D52" roughness={1} envMapIntensity={0.1} /></mesh>
    <pointLight position={[-6, 6, -5]} color="#BFD6E6" intensity={70} distance={20} decay={1.7} />
    <hemisphereLight args={["#90A6B8", "#2A2622", 0.42]} />
    <KeyLight pos={[-7, 6, 1.5]} target={[0, 0, 0]} color="#EAF0F0" intensity={3.6} span={5} far={24} />
  </>;
}

const POOL = `varying vec2 p; uniform float age; uniform float k; uniform float t;
float ring(float r){ if (age < 0.0) return 0.0; float f = r - age * 0.62; return cos(f * 46.0) * exp(-f * f * 95.0) * exp(-age * 1.1); }
void main(){ float r = length(p); if (r > 1.0) discard; float e = 0.004; vec2 d = p / max(r, 0.001);
float s = (ring(r * 0.72 + e) - ring(r * 0.72 - e)) * 0.05 / e * 0.09 + 0.012 * sin(p.x * 9.0 + t * 0.7) * sin(p.y * 8.0 - t * 0.5);
vec3 c = mix(vec3(0.02,0.035,0.036), vec3(0.05,0.065,0.062), smoothstep(0.3, 1.0, r));
float sky = smoothstep(0.5, 0.0, length((p - vec2(-0.28, -0.42) + d * s * 1.6) * vec2(0.8, 1.5)));
c += vec3(0.56,0.70,0.78) * sky * 0.6; c += vec3(0.7,0.82,0.88) * clamp(s * 0.8 * dot(d, normalize(vec2(-0.6,-0.8))), -0.03, 0.4);
gl_FragColor = vec4(c, k * clamp(0.62 + sky * 0.3 + abs(s) * 0.25, 0.0, 0.95) * smoothstep(1.0, 0.95, r)); }`;

export default function Hollow({ t, dur, items, tall }: OwnProps) {
  const [years, basin] = [items[0]?.at ?? 1.04, items[1]?.at ?? 3.92];
  const LAST = 5.8;
  const run = clamp01((t - years) / (basin - years)), eased = run * run * (3 - 2 * run), hollow = eased;
  const full = ease(t, years + 1.0, basin + 0.1);
  const level = -0.58 * hollow + 0.42 * full * hollow, wide = 0.8 * Math.sqrt(clamp01(1 - (Math.max(0, -level) / (0.62 * Math.max(hollow, 0.01))) ** 0.91));
  const pos: V3 = [track(t, [[0, 0.4], [years, 0.2], [dur, 0]], 0.9), track(t, [[0, 1.5], [years, 3.9], [basin, 3.6], [LAST, 2.5], [dur, 2.35]], 0.9), track(t, [[0, 3.1], [years, 2.3], [basin, 2.1], [LAST, 1.75], [dur, 1.65]], 0.9)];
  const look: V3 = [0, track(t, [[0, 0.1], [years, 0], [dur, -0.1]], 0.8), track(t, [[0, 0], [years, 0.12], [dur, 0.1]], 0.8)], fov = 38;
  const label = onScreen({ pos, look, fov, tall }, tall ? 0 : -0.56, tall ? 0.66 : 0.66);
  const ref = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ age: { value: -1 }, k: { value: 0 }, t: { value: 0 } }), []);
  useLayoutEffect(() => { const u = ref.current?.uniforms; if (u) { u.age.value = t - LAST; u.k.value = ease(full, 0.05, 0.5); u.t.value = t; } });
  const beat = 0.36, falling: [number, number][] = [];
  for (let i = 0; i < 12; i++) { const hit = 0.9 + i * beat; if (hit < basin + 0.1 && t > hit - 0.34 && t < hit) falling.push([hit, (hit - t) / 0.34]); }
  if (t > LAST - 0.5 && t < LAST) falling.push([LAST, (LAST - t) / 0.5]);
  return (
    <>
      <Atmosphere bg="#0D1318" haze="#3E5262" hazeK={0.45} fogNear={7} fogFar={22} env={0.3} bloom={0.2} threshold={0.95} exposure={1.1} />
      <Cam t={t} pos={pos} look={look} fov={fov} tall={tall} shake={0.1} />
      <Cave />
      <Rock hollow={hollow} wet={1} spot={mix(0.3, 0.86, hollow)} />
      {full > 0.01 && <mesh position={[0, level, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[wide * 1.04, wide * 1.0, 1]}><circleGeometry args={[1, 72]} /><shaderMaterial ref={ref} uniforms={uniforms} transparent depthWrite={false} vertexShader="varying vec2 p; void main(){ p = position.xy * vec2(1.0, -1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }" fragmentShader={POOL} /></mesh>}
      {falling.map(([hit, k]) => <Drop key={hit} pos={[0, level + 0.05 + 3.2 * (1 - (1 - k) ** 2), 0]} s={0.062} long={1.18} />)}
      {t > LAST && t < LAST + 0.42 && <Drop pos={[0, level + 0.02 + 1.5 * (t - LAST) - 4.4 * (t - LAST) ** 2, 0]} s={0.03} long={1.1} />}
      <Counter text={Math.max(1, Math.round(5000 * eased)).toLocaleString("en-US")} small="Years" pos={label.pos} h={label.unit * 0.24} k={ease(t, years - 0.1, years + 0.35) * (1 - ease(t, basin + 0.35, basin + 0.75))} />
      <Counter text="A Hollow in Stone" pos={onScreen({ pos, look, fov, tall }, tall ? 0 : -0.52, 0.66).pos} h={label.unit * 0.145} k={ease(t, basin + 0.75, basin + 1.2)} />
      <Exit pos={[0, level, 0]} w={1.2} h={0.8} />
    </>
  );
}
