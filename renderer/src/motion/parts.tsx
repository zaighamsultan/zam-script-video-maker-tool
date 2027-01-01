/* eslint-disable react-hooks/immutability -- three.js objects are mutable by design */
// Building blocks for scenes that are written for one sentence ("own", see references/own-scenes.md):
// sun, earth, stars, travelling light, a running clock, a blast, and a real clip as the whole background.
// Everything follows from t; nothing here uses a clock or a random number.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import earthMap from "./earth.jpg"; // Natural Earth III by Tom Patterson, shadedrelief.com, public domain
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Clip, canvasTexture, useClips, useImages, type ClipProps } from "./heritage";
import { Glow, Many, clamp01, mix, rnd, settle, type SceneProps, type V3 } from "./kit";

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

/** Everything inside stands in front of a RealView (which is drawn after all solid things) */
export function Front({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    ref.current?.traverse((o) => { const m = (o as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) if (!x.transparent) { x.transparent = true; x.needsUpdate = true; } });
  });
  return <group ref={ref}>{children}</group>;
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
    for (const [blur, alpha] of [[0.3, 0.75], [0.14, 1]]) { // first a wide soft shade: readable on a bright picture as well
      g.shadowBlur = px * blur;
      g.globalAlpha = alpha;
      let x = px * 0.3;
      g.font = big;
      g.textAlign = "center";
      [...text].forEach((ch, i) => { g.fillText(ch, x + wide[i] / 2, px * 1.08); x += wide[i]; });
      if (small) { g.font = low; g.textAlign = "left"; g.fillText(small, x + px * 0.16, px * 1.08); }
    }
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

// ---------------------------------------------------------------- the machine: one brass character for the whole film

let old: { color: THREE.Texture; rough: THREE.Texture } | null = null;
/** Old brass: brown patina, a little green in the corners, fine scratches (multiplied with the colour of the material) */
function patina() {
  if (old) return old;
  const paint = (id: string, base: string, spots: [string, number, number, number][], scratch: string) => canvasTexture(512, 512, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    spots.forEach(([c, count, r, a], n) => {
      for (let i = 0; i < count; i++) {
        const [x, y, q] = [rnd(`${id}x${n}${i}`, 0, 512), rnd(`${id}y${n}${i}`, 0, 512), rnd(`${id}r${n}${i}`, r * 0.3, r)];
        const s = g.createRadialGradient(x, y, 0, x, y, q);
        s.addColorStop(0, `rgba(${c},${a})`);
        s.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = s;
        g.fillRect(x - q, y - q, q * 2, q * 2);
      }
    });
    for (let i = 0; i < 160; i++) {
      const [x, y, a, l] = [rnd(`${id}sx${i}`, 0, 512), rnd(`${id}sy${i}`, 0, 512), rnd(`${id}sa${i}`, -0.5, 0.5), rnd(`${id}sl${i}`, 6, 60)];
      g.strokeStyle = scratch;
      g.globalAlpha = rnd(`${id}so${i}`, 0.05, 0.32);
      g.lineWidth = rnd(`${id}sw${i}`, 0.4, 1.3);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    g.globalAlpha = 1;
  }, [2, 1]);
  const color = paint("pc", "#F4ECDD", [["70,38,16", 90, 90, 0.3], ["38,22,12", 120, 26, 0.42], ["70,104,82", 16, 34, 0.26]], "#FFF6DC");
  const rough = paint("pr", "#6A6A6A", [["225,225,225", 110, 80, 0.32], ["30,30,30", 60, 60, 0.3]], "#262626");
  rough.colorSpace = THREE.NoColorSpace;
  return old = { color, rough };
}

const LATHE: [number, number][] = [[0, 0.62], [0.3, 0.62], [0.39, 0.7], [0.44, 0.86], [0.455, 1.04], [0.44, 1.2], [0.4, 1.34], [0.3, 1.45], [0.17, 1.5], [0, 1.51]];
const barrel = (turns: number) => new THREE.LatheGeometry(LATHE.map(([r, y]) => new THREE.Vector2(r, y)), turns).rotateY(Math.PI); // the seam of the texture at the back
function gear(r: number, teeth: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const q = i % 4 < 2 ? r : r * 0.8;
    if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q); else s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  s.closePath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    s.holes.push(new THREE.Path().absarc(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.16, 0, Math.PI * 2));
  }
  return new THREE.ExtrudeGeometry(s, { depth: r * 0.16, bevelEnabled: true, bevelSize: r * 0.02, bevelThickness: r * 0.02, bevelSegments: 1 });
}

/** lift = arm forward and up (0 hangs, 1.57 points forward), out = away from the body, bend = elbow */
export interface Arm { lift?: number; out?: number; bend?: number }
const METAL = [["#C08E48", "#8F5B34"], ["#BC7044", "#7C4A2C"], ["#D3A24F", "#B4693C"]] as const; // body, bands: old brass, copper, new brass

/** The machine of the film, 2.1 high, standing on y = 0 and looking to +z. It is the same one in every scene.
 *  wake 0 = asleep (lids closed, eyes and chest dark) .. 1 = awake. nod = head down (radians), turn = head to the side.
 *  arms = [its right, its left] seen from the front: left and right. gen 0 old brass, 1 copper, 2 new brass. k 0..1 = its parts fly together. */
export function Machine({ t, wake = 1, nod = 0, turn = 0, arms = [{}, {}], gen = 0, k = 1, hot = "#FFC25A" }: { t: number; wake?: number; nod?: number; turn?: number; arms?: [Arm, Arm]; gen?: number; k?: number; hot?: string }) {
  const [skin, band] = METAL[Math.min(METAL.length - 1, gen)];
  const maps = useMemo(() => patina(), []);
  const geo = useMemo(() => ({ body: barrel(72), foot: new RoundedBoxGeometry(0.25, 0.14, 0.4, 4, 0.05), big: gear(0.1, 12), small: gear(0.068, 9) }), []);
  const brass = <meshStandardMaterial color={skin} map={maps.color} roughnessMap={maps.rough} roughness={gen > 1 ? 0.55 : 0.8} metalness={0.92} envMapIntensity={1.5} />;
  const trim = <meshStandardMaterial color={band} map={maps.color} roughness={0.36} metalness={0.92} envMapIntensity={1.4} />;
  const steel = <meshStandardMaterial color="#4A4640" roughness={0.42} metalness={0.88} envMapIntensity={1.2} />;
  const fire = useMemo(() => new THREE.Color(hot), [hot]);
  const lit = fire.clone().multiplyScalar(0.05 + wake * (1.55 + 0.12 * Math.sin(t * 3.1 + gen)));
  const part = (i: number, home: V3) => {
    const p = k >= 1 ? 1 : settle(k * 1.35, i * 0.09, 0.42);
    const from: V3 = [home[0] + rnd(`mx${gen}${i}`, -2, 1), home[1] + rnd(`my${gen}${i}`, 0.5, 2.2), home[2] + rnd(`mz${gen}${i}`, -1.4, 1.4)];
    return { position: home.map((h, a) => mix(from[a], h, p)) as V3, scale: clamp01(p * 1.6) };
  };
  const rivets = (count: number, r: number, y: number, s = 0.016, skip = 0) => Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return Math.cos(a) * r > skip && skip ? null : <mesh key={i} position={[Math.sin(a) * r, y, Math.cos(a) * r]}><sphereGeometry args={[s, 10, 8]} />{trim}</mesh>;
  });
  return (
    <group>
      {[-0.23, 0.23].map((x, i) => (
        <group key={x} {...part(i, [x, 0, 0])}>
          <mesh position={[0, 0.07, 0.05]} geometry={geo.foot} castShadow>{steel}</mesh>
          <mesh position={[0, 0.34, 0]} castShadow><cylinderGeometry args={[0.062, 0.062, 0.5, 18]} />{steel}</mesh>
          <mesh position={[0, 0.5, 0]} castShadow><cylinderGeometry args={[0.115, 0.1, 0.26, 24]} />{brass}</mesh>
          <mesh position={[0, 0.2, 0]}><torusGeometry args={[0.075, 0.022, 10, 24]} /><meshStandardMaterial color={band} roughness={0.4} metalness={0.9} /></mesh>
        </group>
      ))}
      <group {...part(2, [0, 0, 0])}>
        <mesh geometry={geo.body} castShadow receiveShadow>{brass}</mesh>
        {[[0.76, 0.412], [1.31, 0.413]].map(([y, r]) => (
          <group key={y}>
            <mesh position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1.9]}><torusGeometry args={[r, 0.018, 10, 64]} />{trim}</mesh>
            {rivets(22, r + 0.018, y, 0.013)}
          </group>
        ))}
        <group position={[0, 1.04, 0.425]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.2, 0.22, 0.07, 40]} />{trim}</mesh>
          <mesh position={[0, 0, 0.04]}><circleGeometry args={[0.175, 40]} /><meshStandardMaterial color="#140C06" roughness={0.6} metalness={0.3} /></mesh>
          <mesh position={[0, 0, 0.043]}><circleGeometry args={[0.175, 40]} /><meshBasicMaterial map={spark()} color={lit} transparent blending={THREE.AdditiveBlending} depthWrite={false} /></mesh>
          <mesh position={[-0.055, 0.03, 0.05]} rotation={[0, 0, t * 1.6 * wake]} geometry={geo.big}>{trim}</mesh>
          <mesh position={[0.082, -0.05, 0.05]} rotation={[0, 0, -t * 2.13 * wake + 0.2]} geometry={geo.small}>{trim}</mesh>
          <mesh position={[0, 0, 0.045]}><torusGeometry args={[0.182, 0.022, 12, 48]} />{brass}</mesh>
          <mesh position={[0, 0, 0.02]} scale={[1, 1, 0.42]}><sphereGeometry args={[0.178, 32, 16]} /><meshStandardMaterial color="#FFF4DC" transparent opacity={0.1} roughness={0.05} metalness={0} envMapIntensity={3} depthWrite={false} /></mesh>
        </group>
      </group>
      {[-1, 1].map((s, i) => {
        const { lift = 0.06, out = 0.1, bend = 0.25 } = arms[i];
        return (
          <group key={s} {...part(3 + i, [s * 0.47, 1.3, 0])}>
            <mesh castShadow><sphereGeometry args={[0.125, 28, 20]} />{steel}</mesh>
            <mesh position={[s * 0.03, 0, 0]} rotation={[0, 0, Math.PI / 2]}><torusGeometry args={[0.1, 0.02, 10, 30]} />{trim}</mesh>
            {s > 0 && <mesh position={[0.03, 0.105, 0.05]}><sphereGeometry args={[0.03, 16, 12]} /><meshStandardMaterial color="#E08A54" roughness={0.18} metalness={1} envMapIntensity={2} /></mesh>}
            <group rotation={[-lift, 0, s * out]}>
              <mesh position={[0, -0.2, 0]} castShadow><cylinderGeometry args={[0.068, 0.058, 0.3, 20]} />{brass}</mesh>
              <mesh position={[0, -0.38, 0]} castShadow><sphereGeometry args={[0.078, 22, 16]} />{steel}</mesh>
              <group position={[0, -0.38, 0]} rotation={[-bend, 0, 0]}>
                <mesh position={[0, -0.18, 0]} castShadow><cylinderGeometry args={[0.055, 0.078, 0.28, 20]} />{brass}</mesh>
                <mesh position={[0, -0.32, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.07, 0.02, 10, 24]} />{trim}</mesh>
                <mesh position={[0, -0.36, 0]} scale={[1, 0.7, 0.8]} castShadow><sphereGeometry args={[0.078, 18, 14]} />{steel}</mesh>
                {[-0.045, 0, 0.045].map((f) => <mesh key={f} position={[f, -0.45, 0.015]} rotation={[-0.25, 0, f * 3]} castShadow><capsuleGeometry args={[0.018, 0.1, 6, 10]} />{steel}</mesh>)}
                <mesh position={[-s * 0.075, -0.4, 0.03]} rotation={[-0.2, 0, -s * 0.7]} castShadow><capsuleGeometry args={[0.018, 0.07, 6, 10]} />{steel}</mesh>
              </group>
            </group>
          </group>
        );
      })}
      <group {...part(5, [0, 1.52, 0])}>
        {[0, 0.045, 0.09].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.125, 0.026, 10, 30]} />{steel}</mesh>)}
        <group position={[0, 0.1, 0]} rotation={[nod, turn, 0]}>
          <mesh position={[0, 0.07, 0]} castShadow><cylinderGeometry args={[0.3, 0.23, 0.14, 48]} />{brass}</mesh>
          <mesh position={[0, 0.14, 0]} scale={[1, 1.02, 1]} castShadow><sphereGeometry args={[0.3, 56, 32, 0, Math.PI * 2, 0, Math.PI / 2]} />{brass}</mesh>
          <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1.8]}><torusGeometry args={[0.302, 0.013, 10, 56]} />{trim}</mesh>
          {rivets(20, 0.312, 0.14, 0.011, 0.2)}
          <mesh position={[0, 0.45, 0]}><cylinderGeometry args={[0.03, 0.055, 0.05, 20]} />{trim}</mesh>
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 0.3, 0.14, 0]} rotation={[0, 0, Math.PI / 2]}><mesh><cylinderGeometry args={[0.07, 0.07, 0.06, 24]} />{trim}</mesh><mesh position={[0, -s * 0.035, 0]}><cylinderGeometry args={[0.03, 0.03, 0.05, 6]} />{steel}</mesh></group>
          ))}
          {[-0.122, 0.122].map((x) => (
            <group key={x} position={[x, 0.155, 0.235]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.1, 0.108, 0.13, 36]} />{trim}</mesh>
              <mesh position={[0, 0, 0.066]}><torusGeometry args={[0.09, 0.016, 12, 40]} />{brass}</mesh>
              <mesh position={[0, 0, 0.066]}><circleGeometry args={[0.082, 36]} /><meshStandardMaterial color="#0C0704" roughness={0.3} metalness={0.5} /></mesh>
              <mesh position={[0, 0, 0.069]}><circleGeometry args={[0.08, 36]} /><meshBasicMaterial map={spark()} color={lit} transparent blending={THREE.AdditiveBlending} depthWrite={false} /></mesh>
              <mesh position={[0, 0, 0.07]}><ringGeometry args={[0.03, 0.036, 32]} /><meshBasicMaterial color={lit.clone().multiplyScalar(0.8)} transparent opacity={0.9} /></mesh>
              <mesh position={[0, 0, 0.071]}><ringGeometry args={[0.056, 0.059, 36]} /><meshBasicMaterial color={lit.clone().multiplyScalar(0.55)} transparent opacity={0.8} /></mesh>
              <mesh position={[0, 0, 0.062]} scale={[1, 1, 0.45]}><sphereGeometry args={[0.083, 28, 16]} /><meshStandardMaterial color="#FFFFFF" transparent opacity={0.1} roughness={0.03} envMapIntensity={4} depthWrite={false} /></mesh>
              <mesh position={[0, 0, 0.062]} rotation={[mix(Math.PI / 2 + 0.12, -0.62, clamp01(wake * 1.6)), 0, 0]} scale={[1, 0.62, 1]} castShadow><sphereGeometry args={[0.106, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={skin} map={maps.color} roughness={0.42} metalness={0.92} envMapIntensity={1.4} side={THREE.DoubleSide} /></mesh>
              <Glow pos={[0, 0, 0.12]} size={0.42} color={hot} k={0.5 * wake} />
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}

let many: { body: THREE.BufferGeometry; glow: THREE.BufferGeometry } | null = null;
function crowdShape() {
  if (many) return many;
  const add = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: string, pos: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) => {
    const f = g.index ? g.toNonIndexed() : g;
    f.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    f.deleteAttribute("uv");
    const [c, n] = [new THREE.Color(color), f.attributes.position.count];
    f.setAttribute("color", new THREE.BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3])), 3));
    list.push(f);
  };
  const [b, g]: THREE.BufferGeometry[][] = [[], []];
  const [brass, trim, steel] = ["#D3A24F", "#A86A3C", "#4A4640"];
  for (const s of [-1, 1]) {
    add(b, new THREE.BoxGeometry(0.25, 0.14, 0.4), steel, [s * 0.23, 0.07, 0.05]);
    add(b, new THREE.CylinderGeometry(0.1, 0.09, 0.5, 8), brass, [s * 0.23, 0.38, 0]);
    add(b, new THREE.SphereGeometry(0.125, 10, 8), steel, [s * 0.47, 1.3, 0]);
    add(b, new THREE.CylinderGeometry(0.07, 0.06, 0.36, 8), brass, [s * 0.52, 1.08, 0.02], [0, 0, s * 0.12]);
    add(b, new THREE.CylinderGeometry(0.055, 0.075, 0.34, 8), brass, [s * 0.55, 0.78, 0.1], [-0.35, 0, 0]);
    add(b, new THREE.SphereGeometry(0.08, 8, 6), steel, [s * 0.55, 0.6, 0.17]);
    add(b, new THREE.CylinderGeometry(0.1, 0.108, 0.13, 14), trim, [s * 0.122, 1.775, 0.235], [Math.PI / 2, 0, 0]);
    add(g, new THREE.CircleGeometry(0.085, 14), "#FFC25A", [s * 0.122, 1.775, 0.315]);
  }
  add(b, barrel(18), brass, [0, 0, 0]);
  for (const [y, r] of [[0.76, 0.42], [1.31, 0.42]]) add(b, new THREE.TorusGeometry(r, 0.025, 5, 20), trim, [0, y, 0], [Math.PI / 2, 0, 0]);
  add(b, new THREE.CylinderGeometry(0.2, 0.22, 0.09, 18), trim, [0, 1.04, 0.43], [Math.PI / 2, 0, 0]);
  add(b, new THREE.CylinderGeometry(0.13, 0.13, 0.16, 10), steel, [0, 1.56, 0]);
  add(b, new THREE.CylinderGeometry(0.3, 0.23, 0.14, 16), brass, [0, 1.69, 0]);
  add(b, new THREE.SphereGeometry(0.3, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), brass, [0, 1.76, 0]);
  add(g, new THREE.CircleGeometry(0.16, 16), "#FFC25A", [0, 1.04, 0.492]);
  return many = { body: mergeGeometries(b)!, glow: mergeGeometries(g)! };
}

/** Hundreds of these machines at once. place(i) = [x, y, z, size, turn], wake(i) 0..1; size 0 = not there yet; tone darkens the metal */
export function Machines({ count, place, wake, tone = "#FFFFFF" }: { tone?: string; count: number; place: (i: number) => [number, number, number, number, number]; wake: (i: number) => number }) {
  const shape = useMemo(() => crowdShape(), []);
  const put = (i: number, o: THREE.Object3D) => {
    const [x, y, z, s, a] = place(i);
    o.position.set(x, y, z);
    o.rotation.set(0, a, 0);
    o.scale.setScalar(Math.max(0.0001, s));
  };
  return (
    <>
      <Many count={count} place={put}><primitive object={shape.body} attach="geometry" /><meshStandardMaterial vertexColors color={tone} roughness={0.42} metalness={0.85} envMapIntensity={1.3} /></Many>
      <Many count={count} place={put} shadow={false} tint={(i, c) => c.setScalar(0.012 + 1.5 * wake(i))}><primitive object={shape.glow} attach="geometry" /><meshBasicMaterial vertexColors toneMapped /></Many>
    </>
  );
}

/** A soft cloud of dust or smoke that covers what is behind it (Glow only adds light) */
export function Puff({ pos, size, color = "#A58A6A", k = 0.4, turn = 0 }: { pos: V3; size: number; color?: string; k?: number; turn?: number }) {
  if (k <= 0.002) return null;
  return <sprite position={pos} scale={[size, size, 1]}><spriteMaterial map={spark()} color={color} opacity={k} rotation={turn} transparent depthWrite={false} /></sprite>;
}

/** A place that stays at the same spot of the screen while the camera moves: x and y -1..1 (0 = middle).
 *  Give it the same pos, look and fov as the Cam. unit = half the height of the screen there: h={unit * 0.15} is a good label. */
export function onScreen(cam: { pos: V3; look: V3; fov: number; tall: boolean }, x: number, y: number): { pos: V3; unit: number } {
  const [eye, to] = [new THREE.Vector3(...cam.pos), new THREE.Vector3(...cam.look)];
  const ahead = to.sub(eye);
  const dist = ahead.length() * 0.6; // far enough that the small shaking of the camera does not move it
  ahead.normalize();
  const side = ahead.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
  const up = side.clone().cross(ahead);
  const unit = dist * Math.tan(((cam.tall ? Math.min(88, cam.fov * 1.75) : cam.fov) * Math.PI) / 360);
  const p = eye.addScaledVector(ahead, dist).addScaledVector(side, x * unit * (cam.tall ? 9 / 16 : 16 / 9)).addScaledVector(up, y * unit);
  return { pos: [p.x, p.y, p.z], unit };
}

function Bone({ from, to, r, children }: { from: THREE.Vector3; to: THREE.Vector3; r: number; children: React.ReactNode }) {
  const way = to.clone().sub(from);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
  return <mesh position={from.clone().addScaledVector(way, 0.5)} quaternion={turn} castShadow><capsuleGeometry args={[r, way.length(), 6, 16]} />{children}</mesh>;
}

/** A person at work whose two hands really reach for something: hands = [right, left] in world coordinates (seen from the front: left, right).
 *  Stands on pos, faces +z (rot turns), up = head back (looks up), side = head to its left. 1.75 high times s. */
export function Maker({ pos, s = 1, rot = 0, hands, up = 0, side = 0, t, shirt = "#6E7F8C", apron = "#8A5A34", skin = "#B98360", hair = "#2A1B12" }: { pos: V3; s?: number; rot?: number; hands: [V3, V3]; up?: number; side?: number; t: number; shirt?: string; apron?: string; skin?: string; hair?: string }) {
  const cloth = <meshStandardMaterial color={shirt} roughness={0.9} />;
  const flesh = <meshStandardMaterial color={skin} roughness={0.55} />;
  const breath = Math.sin(t * 2.1) * 0.006;
  return (
    <group position={pos} rotation={[0, rot, 0]} scale={s}>
      {[-0.1, 0.1].map((x) => <mesh key={x} position={[x, 0.44, 0]} castShadow><capsuleGeometry args={[0.085, 0.7, 6, 14]} /><meshStandardMaterial color="#3A3430" roughness={0.9} /></mesh>)}
      <mesh position={[0, 1.16 + breath, 0]} scale={[1.16, 1, 0.76]} castShadow><capsuleGeometry args={[0.175, 0.34, 10, 28]} />{cloth}</mesh>
      <mesh position={[0, 1.06, 0.018]} scale={[1.14, 1, 0.76]} castShadow><capsuleGeometry args={[0.178, 0.3, 10, 28, 1]} /><meshStandardMaterial color={apron} roughness={0.85} /></mesh>
      <mesh position={[0, 0.72, 0.1]} castShadow><boxGeometry args={[0.36, 0.5, 0.06]} /><meshStandardMaterial color={apron} roughness={0.85} /></mesh>
      <mesh position={[0, 1.45, 0]}><cylinderGeometry args={[0.055, 0.065, 0.12, 18]} />{flesh}</mesh>
      <group position={[0, 1.5, 0]} rotation={[-up + 0.05, side, 0]}>
        <mesh position={[0, 0.13, 0]} scale={[0.84, 1.08, 0.92]} castShadow><sphereGeometry args={[0.135, 36, 28]} />{flesh}</mesh>
        <mesh position={[0, 0.155, -0.012]} rotation={[-0.42, 0, 0]} scale={[0.88, 1.06, 0.98]} castShadow><sphereGeometry args={[0.142, 36, 18, 0, Math.PI * 2, 0, 1.55]} /><meshStandardMaterial color={hair} roughness={0.85} side={THREE.DoubleSide} /></mesh>
        {[-1, 1].map((q) => (
          <group key={q}>
            <mesh position={[q * 0.114, 0.12, 0]} scale={[0.5, 1, 0.8]}><sphereGeometry args={[0.028, 14, 12]} />{flesh}</mesh>
            <mesh position={[q * 0.045, 0.135, 0.112]} scale={[1, 0.8, 0.5]}><sphereGeometry args={[0.018, 16, 12]} /><meshStandardMaterial color="#F3ECE2" roughness={0.3} /></mesh>
            <mesh position={[q * 0.045, 0.135 + up * 0.012, 0.12]} scale={[1, 1, 0.5]}><sphereGeometry args={[0.0105, 14, 10]} /><meshStandardMaterial color="#21140D" roughness={0.2} /></mesh>
            <mesh position={[q * 0.046, 0.168 + up * 0.012, 0.114]} rotation={[0, 0, Math.PI / 2 - q * 0.1]}><capsuleGeometry args={[0.0055, 0.034, 4, 8]} /><meshStandardMaterial color={hair} roughness={0.9} /></mesh>
          </group>
        ))}
        <mesh position={[0, 0.108, 0.125]} scale={[0.75, 1.2, 0.9]}><sphereGeometry args={[0.018, 14, 12]} />{flesh}</mesh>
        <mesh position={[0, 0.062, 0.112]} scale={[1.7, 0.5 + up, 0.5]}><sphereGeometry args={[0.013, 14, 10]} /><meshStandardMaterial color="#7C4233" roughness={0.6} /></mesh>
      </group>
      {[-1, 1].map((q, i) => {
        const [c, n] = [Math.cos(rot), Math.sin(rot)];
        const d = hands[i].map((v, a) => (v - pos[a]) / s);
        const shoulder = new THREE.Vector3(q * 0.21, 1.34 + breath, 0);
        const hand = new THREE.Vector3(d[0] * c - d[2] * n, d[1], d[0] * n + d[2] * c);
        const [a, b] = [0.3, 0.29];
        const reach = Math.min(a + b - 0.005, hand.distanceTo(shoulder));
        const way = hand.clone().sub(shoulder).normalize();
        hand.copy(shoulder).addScaledVector(way, reach);
        const along = (a * a - b * b + reach * reach) / (2 * reach);
        const down = new THREE.Vector3(q * 0.75, -1, -0.25);
        down.addScaledVector(way, -down.dot(way)).normalize();
        const elbow = shoulder.clone().addScaledVector(way, along).addScaledVector(down, Math.sqrt(Math.max(0, a * a - along * along)));
        const fore = hand.clone().sub(elbow).normalize();
        const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fore);
        return (
          <group key={q}>
            <mesh position={shoulder} castShadow><sphereGeometry args={[0.075, 20, 16]} />{cloth}</mesh>
            <Bone from={shoulder} to={elbow} r={0.058}>{cloth}</Bone>
            <Bone from={elbow} to={elbow.clone().lerp(hand, 0.32)} r={0.054}>{cloth}</Bone>
            <Bone from={elbow.clone().lerp(hand, 0.3)} to={hand.clone().addScaledVector(fore, -0.05)} r={0.035}>{flesh}</Bone>
            <group position={hand} quaternion={turn}>
              <mesh scale={[0.5, 1, 1.05]} castShadow><sphereGeometry args={[0.05, 20, 16]} />{flesh}</mesh>
              {[0.033, 0.011, -0.011, -0.033].map((y, f) => (
                <group key={y} position={[0, y, 0.035]} rotation={[0, -q * 0.5, 0]}>
                  <mesh position={[0, 0, 0.026]} rotation={[Math.PI / 2, 0, 0]} castShadow><capsuleGeometry args={[0.0115, 0.036 - Math.abs(f - 1.3) * 0.004, 6, 10]} />{flesh}</mesh>
                  <mesh position={[-q * 0.012, 0, 0.066]} rotation={[Math.PI / 2, 0, q * 0.65]} castShadow><capsuleGeometry args={[0.0105, 0.026, 6, 10]} />{flesh}</mesh>
                </group>
              ))}
              <mesh position={[-q * 0.014, 0.05, 0.028]} rotation={[0.9, 0, q * 0.5]} castShadow><capsuleGeometry args={[0.013, 0.045, 6, 10]} />{flesh}</mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}
