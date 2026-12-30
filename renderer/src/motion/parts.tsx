/* eslint-disable react-hooks/immutability -- three.js objects are mutable by design */
// Building blocks for scenes that are written for one sentence ("own", see references/own-scenes.md):
// sun, earth, stars, travelling light, a running clock, a blast, and a real clip as the whole background.
// Everything follows from t; nothing here uses a clock or a random number.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import earthMap from "./earth.jpg"; // Natural Earth III by Tom Patterson, shadedrelief.com, public domain
import { Clip, useClips, useImages, type ClipProps } from "./heritage";
import { Glow, clamp01, rnd, type SceneProps, type V3 } from "./kit";

export type OwnProps = SceneProps & ClipProps;

const NOISE = `
float h3(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;
const BALL_VERT = "varying vec3 vP; varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main(){ vUv = uv; vP = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }";
const FLAT_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }";

type Uniforms = Record<string, number | THREE.Color | THREE.Vector3 | THREE.Texture | null>;
/** A shader whose values change with t */
function Shader({ vert, frag, values, ...rest }: { vert: string; frag: string; values: Uniforms } & Partial<Pick<THREE.ShaderMaterialParameters, "transparent" | "depthWrite" | "depthTest" | "side" | "blending">>) {
  const ref = useRef<THREE.ShaderMaterial>(null);
  const first = useRef(values);
  const uniforms = useMemo(() => Object.fromEntries(Object.entries(first.current).map(([k, v]) => [k, { value: v }])), []);
  useLayoutEffect(() => { for (const [k, v] of Object.entries(values)) if (ref.current) ref.current.uniforms[k].value = v; });
  return <shaderMaterial ref={ref} vertexShader={vert} fragmentShader={frag} uniforms={uniforms} {...rest} />;
}

/** Turns its children to the camera */
export function Facing({ pos, children }: { pos: V3; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const g = ref.current;
    if (!g?.parent) return;
    g.parent.getWorldQuaternion(g.quaternion);
    g.quaternion.invert().multiply(camera.quaternion);
  });
  return <group ref={ref} position={pos}>{children}</group>;
}

/** Stars all around; k = how visible */
export function Stars({ k = 1, count = 1500, far = 240, size = 1 }: { k?: number; count?: number; far?: number; size?: number }) {
  const [pos, col] = useMemo(() => {
    const p = new Float32Array(count * 3);
    const c = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const [z, a, l] = [rnd(`sz${i}`, -1, 1), rnd(`sa${i}`, 0, Math.PI * 2), rnd(`sl${i}`) ** 3 * 0.9 + 0.12];
      const r = Math.sqrt(1 - z * z);
      p.set([far * r * Math.cos(a), far * z, far * r * Math.sin(a)], i * 3);
      const warm = rnd(`sw${i}`);
      c.set([l * (0.85 + 0.15 * warm), l * 0.92, l * (1.05 - 0.2 * warm)], i * 3);
    }
    return [p, c];
  }, [count, far]);
  if (k <= 0) return null;
  return (
    <points frustumCulled={false} renderOrder={-5}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /><bufferAttribute attach="attributes-color" args={[col, 3]} /></bufferGeometry>
      <pointsMaterial vertexColors size={1.7 * size} sizeAttenuation={false} transparent opacity={k} depthWrite={false} fog={false} />
    </points>
  );
}

/** The Sun: boiling surface, corona and rays. power 1 = shining, 0 = a dead black ball; rays = how strongly light streams out */
export function SunBall({ pos, r, t, power = 1, rays = 1 }: { pos: V3; r: number; t: number; power?: number; rays?: number }) {
  const R = r * 4.2;
  return (
    <group>
      <mesh position={pos}>
        <sphereGeometry args={[r, 96, 64]} />
        <Shader vert={BALL_VERT} values={{ t, p: power }} frag={`varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float t; uniform float p; ${NOISE}
void main(){ vec3 q = normalize(vP) * 3.2; float a = fbm(q + vec3(0., t * .10, t * .06)); float b = fbm(q * 3.1 + a * 2.2 - vec3(t * .16, 0., t * .1));
float cells = fbm(q * 9.0 + b * 2.0 + t * .12); float m = a * .45 + b * .4 + cells * .3; float rim = max(dot(normalize(vN), normalize(vV)), 0.);
vec3 c = mix(vec3(.75,.09,.01), vec3(1.0,.42,.06), smoothstep(.34,.58,m)); c = mix(c, vec3(1.0,.83,.42), smoothstep(.54,.82,m)); c *= (.42 + .66 * pow(rim, .6)) * 1.18;
vec3 dead = vec3(.035,.028,.026) * (.4 + m) * (.25 + rim) + vec3(1.,.16,.02) * smoothstep(.60,.74,m) * .9 * smoothstep(0., .25, p);
gl_FragColor = vec4(mix(dead, c, smoothstep(.12, .8, p)), 1.); }`} />
      </mesh>
      {power > 0.01 && <>
        <Facing pos={pos}>
          <mesh renderOrder={1}>
            <planeGeometry args={[R * 2, R * 2]} />
            <Shader vert={FLAT_VERT} transparent depthWrite={false} blending={THREE.AdditiveBlending} values={{ t, p: power, k: rays, edge: r / R }} frag={`varying vec2 vUv; uniform float t; uniform float p; uniform float k; uniform float edge; ${NOISE}
void main(){ vec2 q = (vUv - .5) * 2.; float d = length(q); vec2 u = q / max(d, 1e-4); float x = max(0., (d - edge * .96) / (1. - edge));
float fine = fbm(vec3(u * 7., d * 1.6 - t * .55)); float wide = fbm(vec3(u * 2.3 + 4., d * .8 - t * .3)); float ray = pow(fine, 1.6) * 1.5 * wide * 1.9;
float halo = exp(-x * 9.0) * .62; float s = (halo + ray * exp(-x * 3.1) * k) * smoothstep(1., .55, d) * step(edge * .9, d); s *= p;
gl_FragColor = vec4(mix(vec3(1.,.36,.06), vec3(1.,.66,.26), exp(-x * 5.)) * s * .82, 1.); }`} />
          </mesh>
        </Facing>
        <Glow pos={pos} size={r * 9} color="#FF8A2E" k={0.2 * power} />
      </>}
    </group>
  );
}

/** The real Earth with clouds, day and night side. sun = where the light comes from; light 1 = daylight, 0 = the light is gone */
export function EarthBall({ pos, r, t, sun, light = 1, turn = 0, tilt = 0.35 }: { pos: V3; r: number; t: number; sun: V3; light?: number; turn?: number; tilt?: number }) {
  const map = useImages([earthMap]);
  const [px, py, pz] = pos;
  const [sx, sy, sz] = sun;
  const dir = useMemo(() => new THREE.Vector3(sx - px, sy - py, sz - pz).normalize(), [px, py, pz, sx, sy, sz]);
  if (!map) return null;
  return (
    <group position={pos}>
      <mesh rotation={[tilt, turn + t * 0.05, 0]}>
        <sphereGeometry args={[r, 96, 64]} />
        <Shader vert={BALL_VERT} values={{ map: map[0], t, l: light, s: dir }} frag={`varying vec3 vP; varying vec3 vN; varying vec3 vV; varying vec2 vUv; uniform sampler2D map; uniform float t; uniform float l; uniform vec3 s; ${NOISE}
void main(){ vec3 n = normalize(vN); float d = dot(n, s); float day = smoothstep(-.12, .55, d) * l; vec3 g = texture2D(map, vUv).rgb; float sea = smoothstep(.02, .16, g.b - g.r * 1.1);
g = mix(g, vec3(.012,.055,.16), sea * .82); vec3 q = normalize(vP); float c = fbm(q * 3.4 + fbm(q * 2.2 + t * .012) * 1.9); c = smoothstep(.50, .74, c) * .9;
vec3 col = mix(g, vec3(.92), c) * (day * 1.35 + .004); vec3 hv = normalize(s + normalize(vV)); col += vec3(1.,.86,.62) * pow(max(dot(n, hv), 0.), 60.) * sea * (1. - c) * l * .7;
float rim = pow(1. - max(dot(n, normalize(vV)), 0.), 3.); col += vec3(.22,.48,1.) * rim * (smoothstep(-.25,.5,d) * l * 1.1 + .015);
gl_FragColor = vec4(col, 1.); }`} />
      </mesh>
      <mesh scale={1.045}>
        <sphereGeometry args={[r, 64, 48]} />
        <Shader vert={BALL_VERT} transparent depthWrite={false} side={THREE.BackSide} blending={THREE.AdditiveBlending} values={{ l: light, s: dir }} frag={`varying vec3 vN; varying vec3 vV; uniform float l; uniform vec3 s;
void main(){ float f = pow(max(-dot(normalize(vN), normalize(vV)), 0.), 1.5) * 2.2; gl_FragColor = vec4(vec3(.25,.52,1.) * f * smoothstep(-.35,.5,dot(normalize(vN), s)) * l, 1.); }`} />
      </mesh>
    </group>
  );
}

/** Light travelling as an arrow from one place to another. k = how much of the way is done (0..1) */
export function LightArrow({ from, to, k, t, width = 0.14, color = "#FFC04A" }: { from: V3; to: V3; k: number; t: number; width?: number; color?: string }) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const whole = a.distanceTo(b);
  const len = whole * clamp01(k);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  const hot = useMemo(() => new THREE.Color(color), [color]);
  const head = Math.min(width * 5.2, len);
  if (k <= 0.001) return null;
  const body = Math.max(0.001, len - head * 0.8);
  return (
    <group position={from} quaternion={turn}>
      <mesh position={[0, body / 2, 0]} renderOrder={2}>
        <cylinderGeometry args={[width, width * 0.72, body, 24, 1, true]} />
        <Shader vert={BALL_VERT} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} values={{ t, c: hot, n: body }} frag={`varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float t; uniform vec3 c; uniform float n;
void main(){ float y = vP.y / n + .5; float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.2); float run = .72 + .5 * pow(.5 + .5 * sin(vP.y * 5. - t * 16.), 5.);
gl_FragColor = vec4(mix(c, vec3(1.,.95,.8), core * .45) * core * run * (.22 + 1.25 * y) * 1.15, 1.); }`} />
      </mesh>
      <mesh position={[0, len - head / 2, 0]} renderOrder={3}>
        <coneGeometry args={[width * 2.5, head, 32]} />
        <meshBasicMaterial color={hot.clone().multiplyScalar(1.7)} fog={false} />
      </mesh>
      <Glow pos={[0, len - head * 0.4, 0]} size={width * 17} color={color} k={0.7} />
    </group>
  );
}

/** Large numbers or words that change while they are seen; every digit keeps its place. h = height in the world */
export function Counter({ text, small = "", pos, h, k = 1, color = "#FFF4DC" }: { text: string; small?: string; pos: V3; h: number; k?: number; color?: string }) {
  const { tex, aspect } = useMemo(() => {
    const px = 220;
    const big = `700 ${px}px 'Palatino Linotype', Georgia, serif`;
    const low = `700 ${px * 0.46}px 'Palatino Linotype', Georgia, serif`;
    const c = document.createElement("canvas");
    let g = c.getContext("2d")!;
    g.font = big;
    const cell = g.measureText("0").width * 1.02;
    const wide = [...text].map((x) => (/\d/.test(x) ? cell : g.measureText(x).width));
    g.font = low;
    const extra = small ? g.measureText(small).width + px * 0.16 : 0;
    const total = wide.reduce((a, b) => a + b, 0) + extra;
    c.width = Math.ceil(total + px * 0.6);
    c.height = Math.ceil(px * 1.5);
    g = c.getContext("2d")!;
    g.textBaseline = "alphabetic";
    g.textAlign = "center";
    g.fillStyle = "#fff";
    g.shadowColor = "rgba(0,0,0,.85)";
    g.shadowBlur = px * 0.14;
    g.shadowOffsetY = px * 0.02;
    let x = px * 0.3;
    g.font = big;
    [...text].forEach((ch, i) => { g.fillText(ch, x + wide[i] / 2, px * 1.08); x += wide[i]; });
    if (small) { g.font = low; g.textAlign = "left"; g.fillText(small, x + px * 0.16, px * 1.08); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { tex, aspect: c.width / c.height };
  }, [text, small]);
  useEffect(() => () => tex.dispose(), [tex]);
  if (k <= 0.002) return null;
  return (
    <Facing pos={pos}>
      <mesh renderOrder={20}>
        <planeGeometry args={[h * 1.5 * aspect, h * 1.5]} />
        <meshBasicMaterial map={tex} color={color} transparent opacity={k} depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
      </mesh>
    </Facing>
  );
}

/** 8 -> "8:00", 0.5 -> "0:30" */
export const clock = (minutes: number) => {
  const s = Math.max(0, Math.round(minutes * 60));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

let dot: THREE.Texture | null = null;
/** A soft round spark for points */
export function spark() {
  if (dot) return dot;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "#fff");
  r.addColorStop(0.35, "rgba(255,255,255,.55)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return dot = new THREE.CanvasTexture(c);
}

/** An explosion: flash, a shell of fire that flies outward, glowing pieces. k 0..1 = its whole course */
export function Blast({ pos, r, k, color = "#FF8A3A", seed = "b" }: { pos: V3; r: number; k: number; color?: string; seed?: string }) {
  const tint = useMemo(() => new THREE.Color(color), [color]);
  const count = 420;
  const ref = useRef<THREE.BufferGeometry>(null);
  const out = 1 - (1 - clamp01(k)) ** 2.4;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [z, a, v] = [rnd(`${seed}z${i}`, -1, 1), rnd(`${seed}a${i}`, 0, Math.PI * 2), rnd(`${seed}v${i}`, 0.35, 1.15) * r * out];
    const q = Math.sqrt(1 - z * z);
    arr.set([v * q * Math.cos(a), v * z, v * q * Math.sin(a)], i * 3);
  }
  useLayoutEffect(() => { ref.current?.setAttribute("position", new THREE.BufferAttribute(arr, 3)); });
  if (k <= 0 || k >= 1) return null;
  return (
    <>
      <Glow pos={pos} size={r * (1.2 + 2.6 * out)} color="#FFF0CF" k={Math.exp(-k * 9) * 1.3} />
      <Facing pos={pos}>
        <mesh renderOrder={4}>
          <planeGeometry args={[r * 2.2, r * 2.2]} />
          <Shader vert={FLAT_VERT} transparent depthWrite={false} blending={THREE.AdditiveBlending} values={{ k: out, f: (1 - k) ** 1.4, c: tint }} frag={`varying vec2 vUv; uniform float k; uniform float f; uniform vec3 c; ${NOISE}
void main(){ vec2 q = (vUv - .5) * 2.2; float d = length(q); vec2 u = q / max(d, 1e-4); float n = fbm(vec3(u * 1.7, k * 1.4)); float n2 = fbm(vec3(q * 5. - u * k * 3., k * 2.));
float edge = k * (.84 + .22 * n); float o = d - edge; float shell = (o > 0. ? exp(-o * 26.) : exp(o * 7.)) * (.45 + 1.2 * n2); float inside = smoothstep(edge, edge * .1, d) * .22 * n2;
gl_FragColor = vec4(mix(c, vec3(1.,.86,.6), shell * .5) * (shell * .95 + inside) * f * 1.5 * smoothstep(1.1, .9, d), 1.); }`} />
        </mesh>
      </Facing>
      <points position={pos} frustumCulled={false}>
        <bufferGeometry ref={ref} />
        <pointsMaterial map={spark()} color={tint.clone().multiplyScalar(2.2)} size={r * 0.04} transparent opacity={(1 - k) ** 1.2} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </points>
    </>
  );
}

/** The real clip or photo of item i as the whole background, always behind everything, edge to edge.
 *  zoom 0..1 moves slowly into it. night 0..1: the light leaves this real place (from the top down) and stars come out in its sky.
 *  horizon = how high the land reaches in the picture (0 = bottom, 1 = top) */
export function RealView({ p, i, zoom = 0, night = 0, horizon = 0.5, k = 1 }: { p: OwnProps; i: number; zoom?: number; night?: number; horizon?: number; k?: number }) {
  const channel = p.channels[i];
  const clips = useClips([channel?.video ? channel : null], [Math.max(0, p.t)]);
  const refs = useMemo(() => [p.videoRefs[i]], [p.videoRefs, i]);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const ref = useRef<THREE.Mesh>(null);
  const aspect = p.items[i]?.aspect ?? 16 / 9;
  const box = size.width / size.height;
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const far = 260;
    const h = 2 * far * Math.tan((camera.fov * Math.PI) / 360);
    m.quaternion.copy(camera.quaternion);
    m.position.set(0, 0, -far).applyQuaternion(camera.quaternion).add(camera.position);
    m.scale.set(h * box, h, 1);
  });
  if (!channel?.src) return null;
  return (
    <Clip i={0} clips={clips} refs={refs}>{(tex) => {
      const map = tex ?? p.pictures[i];
      const cut = new THREE.Vector3(Math.min(1, box / aspect), Math.min(1, aspect / box), 1 / (1.02 + 0.16 * zoom));
      return map && (
        <mesh ref={ref} frustumCulled={false} renderOrder={-9}>
          <planeGeometry args={[1, 1]} />
          <Shader vert={FLAT_VERT} depthWrite={false} depthTest={false} transparent values={{ map, cut, n: night, z: horizon, o: k, box }} frag={`varying vec2 vUv; uniform sampler2D map; uniform vec3 cut; uniform float n; uniform float z; uniform float o; uniform float box; ${NOISE}
void main(){ vec2 u = (vUv - .5) * cut.xy * cut.z + .5; vec3 c = texture2D(map, u).rgb; float gone = smoothstep(0., 1., clamp(n * 1.7 - (1. - vUv.y) * .7, 0., 1.));
float l = dot(c, vec3(.3,.6,.1)); float sky = smoothstep(z - .05, z + .06, vUv.y) * smoothstep(.10, .24, l);
vec3 dark = vec3(l) * vec3(.03,.042,.075); dark = mix(dark, vec3(.0025,.0035,.009), sky);
vec2 g = vUv * vec2(box, 1.) * 120.; vec2 id = floor(g); float s = step(.972, h3(vec3(id, 3.))); vec2 w = fract(g) - .5 - (vec2(h3(vec3(id, 5.)), h3(vec3(id, 9.))) - .5) * .6;
dark += vec3(.9,.94,1.) * s * smoothstep(.13, .02, length(w)) * (.25 + h3(vec3(id, 7.))) * sky * smoothstep(.75, 1., n);
gl_FragColor = vec4(mix(c, dark, gone), o); }`} />
        </mesh>
      );
    }}</Clip>
  );
}
