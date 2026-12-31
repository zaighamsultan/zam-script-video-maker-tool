// "Because sound needs 3 seconds for 1 kilometer": from the top a ring of sound runs from the struck place to the house in three real seconds; there the thunder arrives.
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Atmosphere, Cam, KeyLight, clamp01, ease, mix, rnd, track, type V3 } from "../motion/kit";
import { Counter, onScreen, type OwnProps } from "../motion/parts";
import { Land } from "../motion/lands";
import { ClayHouse, Robed } from "../motion/things";
import { Exit } from "../motion/bridge";

export const SOUNDS = [{"name": "thunder", "at": 2.9, "volume": 1.0, "seconds": 4.8}];

/** Heavy night clouds over the whole sky; flash 0..1 lights them from inside around the direction `at` */
const CLOUDS = `varying vec3 d; uniform vec3 at; uniform float flash; uniform float t;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * n(p); p = p * 2.03 + vec2(17.0, 9.2); a *= 0.5; } return s; }
void main(){ vec3 q = normalize(d); float y = max(q.y, 0.0); vec2 p = q.xz / (y + 0.16) * 1.05 + vec2(t * 0.012, 0.0);
float c = fbm(p + 0.8 * fbm(p * 0.7 + 3.0)), deep = smoothstep(0.32, 0.72, c);
vec3 night = mix(vec3(0.010,0.014,0.024), vec3(0.050,0.062,0.088), deep);
night = mix(vec3(0.055,0.068,0.092), night, smoothstep(0.0, 0.16, y));
float near = pow(max(dot(q, normalize(at)), 0.0), 7.0), core = pow(max(dot(q, normalize(at)), 0.0), 60.0);
vec3 lit = vec3(0.60,0.68,0.95) * (0.16 + 1.0 * near) * (0.25 + 1.1 * deep) + vec3(0.95,0.95,1.0) * core * (0.3 + 0.7 * deep);
gl_FragColor = vec4(night + lit * flash, 1.0); }`;
function NightSky({ at, flash, t }: { at: V3; flash: number; t: number }) {
  const ref = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ at: { value: new THREE.Vector3(...at) }, flash: { value: 0 }, t: { value: 0 } }), []);
  useLayoutEffect(() => { const u = ref.current?.uniforms; if (u) { u.flash.value = flash; u.t.value = t; } });
  return <mesh renderOrder={-5}><sphereGeometry args={[340, 48, 32]} /><shaderMaterial ref={ref} uniforms={uniforms} side={THREE.BackSide} depthWrite={false} fog={false} vertexShader="varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }" fragmentShader={CLOUDS} /></mesh>;
}

const FROM = -17, HOME = 15, LEAVE = 0.5, TAKES = 3; // the ring needs three real seconds
const RING = `varying vec2 p; uniform float r; uniform float k; uniform float t;
float h(vec2 q){ return fract(sin(dot(q, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){ float d = length(p), f = d - r; float grass = 0.35 + 0.65 * n(p * vec2(7.0, 9.0)) * (0.6 + 0.8 * n(p * 1.3)); float front = exp(-f * f * (f > 0.0 ? 7.0 : 1.3)) * grass; float second = exp(-(f + 2.6) * (f + 2.6) * 2.0) * 0.35 * grass;
float fade = smoothstep(0.0, 1.5, r) * (1.0 - 0.45 * clamp(r / 32.0, 0.0, 1.0));
gl_FragColor = vec4(vec3(0.72,0.80,0.96), (front + second) * k * fade * 0.42); }`;

export default function SoundTravels({ t, dur, items, tall }: OwnProps) {
  const [km, sec] = [items[0]?.at ?? 1.36, items[1]?.at ?? 2.96];
  const run = clamp01((t - LEAVE) / TAKES), there = LEAVE + TAKES, r = run * (HOME - FROM - 1.6) + ease(t, there, dur) * 15, hit = t - there;
  const down = ease(t, there - 0.35, there + 1.7);
  const pos: V3 = [mix(track(t, [[0, -3], [there, -1]], 1), HOME + 1.4, down), mix(track(t, [[0, 25], [LEAVE, 27], [there, 27]], 1), 2.5, down), mix(17, 9.6 - 0.9 * ease(t, there + 1.5, dur), down)];
  const look: V3 = [mix(-1, HOME + 0.2, down), mix(0, 2.35, down), mix(1.4, -1, down)], fov = 46;
  const cam = { pos, look, fov, tall }, label = onScreen(cam, 0, tall ? 0.66 : 0.72);
  const shiver = hit > 0 ? Math.exp(-hit * 0.9) * Math.sin(hit * 46) : 0;
  const ref = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ r: { value: 0 }, k: { value: 0 }, t: { value: 0 } }), []);
  useLayoutEffect(() => { const u = ref.current?.uniforms; if (u) { u.r.value = r; u.k.value = ease(t, LEAVE, LEAVE + 0.3) * (1 - ease(t, there + 0.2, there + 1.6)); u.t.value = t; } });
  const ember = 1 - 0.75 * ease(t, 0, 3), line = ease(t, km - 0.25, km + 0.5) * (1 - ease(t, there - 0.5, there));
  const count = Math.min(3, Math.floor(run * 3 + 0.02));
  return (
    <>
      <Atmosphere bg="#05070C" haze="#1A2230" hazeK={0.5} fogNear={45} fogFar={210} env={0.05} bloom={0.2} threshold={1.05} exposure={1.3} />
      <Cam t={t} pos={pos} look={look} fov={fov} tall={tall} shake={0.12} />
      <NightSky at={[-60, 30, -80]} flash={0} t={t} />
      <hemisphereLight args={["#93A7D0", "#2A2C34", 1.25]} />
      <KeyLight pos={[14, 24, 12]} target={[0, 0, 0]} color="#A9BBE0" intensity={1.9} span={26} far={70} />
      <group rotation={[0, Math.PI / 2, 0]}><Land half={1.3} tint="#939BAC" tufts={1300} from={40} deep={80} /></group>
      <mesh position={[FROM, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}><planeGeometry args={[130, 130]} /><shaderMaterial ref={ref} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} vertexShader="varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }" fragmentShader={RING} /></mesh>
      <mesh position={[FROM, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[1.5, 40]} /><meshStandardMaterial color="#0B0A0A" roughness={1} transparent opacity={0.9} /></mesh>
      {Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, d = 0.25 + 1.1 * rnd(`e${i}`); return <mesh key={i} position={[FROM + Math.cos(a) * d, 0.08, Math.sin(a) * d]}><dodecahedronGeometry args={[rnd(`q${i}`, 0.06, 0.16), 0]} /><meshBasicMaterial color={new THREE.Color("#FF7A30").multiplyScalar((0.5 + 2.2 * ember) * (0.8 + 0.2 * Math.sin(t * 5 + i)))} toneMapped={false} /></mesh>; })}
      <pointLight position={[FROM, 1.6, 0]} color="#FF9A55" intensity={26 * ember} distance={11} decay={1.7} />
      <mesh position={[FROM + 1.8 + ((HOME - FROM - 4.4) * line) / 2, 0.06, 3.4]} scale={[(HOME - FROM - 4.4) * line, 1, 1]} visible={line > 0.01}><boxGeometry args={[1, 0.03, 0.09]} /><meshBasicMaterial color="#F4E6C8" transparent opacity={0.85 * line} /></mesh>
      <group position={[shiver * 0.012, 0, 0]}>
        <ClayHouse id="n8" pos={[HOME + 3.2, 0, -3.2]} size={[4.6, 3.0, 4]} rot={-0.35} warm={0.9 + 0.14 * shiver} windows={1} tone="#B9A58A" />
        <pointLight position={[HOME + 1.8, 1.7, 0.6]} color="#FFB566" intensity={10 * (1 + 0.3 * shiver)} distance={10} decay={1.7} />
      </group>
      <Robed pos={[HOME - 0.6, 0, 1.5]} rot={-Math.PI / 2 - 0.9 * down} t={t} lean={0.1 * ease(hit, 0, 0.25) * (1 - ease(hit, 0.7, 1.8))} tone="#8F8672" scarf="#C9C1B0" />
      <Counter text="1 Kilometer" pos={label.pos} h={label.unit * 0.17} k={ease(t, km - 0.05, km + 0.35) * (1 - ease(t, sec - 0.55, sec - 0.2))} />
      <Counter text={`${Math.max(1, count)}`} small={count > 1 ? "Seconds" : "Second"} pos={onScreen(cam, 0, tall ? -0.3 : -0.3).pos} h={onScreen(cam, 0, 0).unit * 0.3} k={ease(t, LEAVE + 0.9, LEAVE + 1.1) * (1 - ease(t, there + 0.8, there + 1.2))} />
      <Counter text="Thunder" pos={label.pos} h={label.unit * 0.17} k={ease(t, there + 1.3, there + 1.8)} />
      <Exit pos={[HOME, 2, 0]} w={3} h={2} />
    </>
  );
}
