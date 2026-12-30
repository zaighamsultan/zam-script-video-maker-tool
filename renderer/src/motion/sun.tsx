/* eslint-disable react-hooks/immutability -- three.js objects (uniforms, geometry) are mutable by design */
// sun = جلتے سورج سے نکلتا لفظ یا سال: حروف ایک ایک کر کے پتھر کے تختے پر گرتے ہیں، تختہ ٹوٹتا ہے،
// سب زمین پر آ گرتے ہیں اور دھول اٹھتی ہے۔
// پہلی چیز = لفظ سورج سے باہر آتا ہے؛ دوسری چیز = وہ زمین سے ٹکراتا ہے (zam/auto.py اس کا وقت خود دے دیتا ہے)۔
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Atmosphere, Cam, Glow, KeyLight, Many, clamp01, ease, mix, rnd, shade, track, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";
import { canvasTexture } from "./heritage";
import { rock, useCells } from "./nature";

// ---------------------------------------------------------------- shaders (اپنا لکھا ہوا noise، کوئی download نہیں)

const NOISE = `
float h3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s += a*n3(p); p = p*2.03+7.1; a *= .5; } return s; }`;

const SUN_VERT = "varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = normalize(position); vec4 m = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }";
// سطح: ابلتے ہوئے دانے، گہری دراڑیں، کناروں پر گہرا نارنجی
const SUN_FRAG = `varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float t; uniform float heat; ${NOISE}
void main(){
  vec3 p = vP * 4.2;
  vec3 w = vec3(fbm(p + t*.10), fbm(p + 5.2 - t*.08), fbm(p + 9.7 + t*.06));
  float big = fbm(p + w * 2.6 + t*.05);
  float fine = fbm(vP * 21. + w * 3. - t*.22);
  float v = smoothstep(.22, .82, big * .72 + fine * .42);
  vec3 c = mix(vec3(.34,.03,.004), vec3(1.,.25,.02), smoothstep(0.,.45,v));
  c = mix(c, vec3(1.,.63,.16), smoothstep(.42,.78,v));
  c = mix(c, vec3(1.,.93,.66), smoothstep(.78,1.,v));
  float rim = pow(1. - max(dot(vN, vV), 0.), 2.2);
  c = mix(c, vec3(1.,.36,.06), rim * .75);
  gl_FragColor = vec4(c * c * (heat + rim * .5), 1.);
}`;

const FLAT_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }";
// ہالہ: سورج کے کنارے سے نکلتی آگ کی زبانیں
const CORONA_FRAG = `varying vec2 vUv; uniform float t; uniform float k; ${NOISE}
void main(){
  vec2 q = (vUv - .5) * 2.; float r = length(q); float a = atan(q.y, q.x);
  float edge = .5;
  vec2 d = q / max(r, .001);
  float n = fbm(vec3(d * 3.2, r * 3.4 - t * .32)) ;
  float m = fbm(vec3(d * 8.5, r * 7. - t * .7));
  float reach = .10 + .34 * n * n + .1 * m;
  float f = smoothstep(edge + reach, edge - .01, r) * smoothstep(edge - .09, edge, r);
  float soft = pow(max(0., 1. - (r - edge) / .5), 3.4) * step(edge - .05, r);
  vec3 c = mix(vec3(1.,.18,.02), vec3(1.,.72,.26), f * (.45 + m));
  gl_FragColor = vec4(c * (f * 1.5 + soft * .5) * k, 1.);
}`;

function useUniforms<T extends Record<string, number>>(values: T) {
  const uniforms = useMemo(() => Object.fromEntries(Object.keys(values).map((k) => [k, { value: 0 }])), []); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useRef<THREE.ShaderMaterial>(null);
  useLayoutEffect(() => {
    for (const [k, v] of Object.entries(values)) if (ref.current) ref.current.uniforms[k].value = v;
  });
  return { ref, uniforms };
}

function Sun({ pos, r, t, heat }: { pos: V3; r: number; t: number; heat: number }) {
  const { ref: bodyRef, uniforms: bodyUniforms } = useUniforms({ t, heat });
  const { ref: haloRef, uniforms: haloUniforms } = useUniforms({ t, k: 0.75 + heat * 0.25 });
  return (
    <group position={pos}>
      <mesh position={[0, 0, -r * 0.4]} renderOrder={-6}>
        <planeGeometry args={[r * 4, r * 4]} />
        <shaderMaterial ref={haloRef} uniforms={haloUniforms} vertexShader={FLAT_VERT} fragmentShader={CORONA_FRAG} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh rotation={[0.2, t * 0.02, 0]} renderOrder={-5}>
        <sphereGeometry args={[r, 96, 64]} />
        <shaderMaterial ref={bodyRef} uniforms={bodyUniforms} vertexShader={SUN_VERT} fragmentShader={SUN_FRAG} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------- آگ اور دھول کے ذرات (ہر ذرے کا اپنا سائز، رنگ، گھماؤ)

interface Puff { x: number; y: number; z: number; size: number; a: number; color: THREE.Color; spin: number }

const PUFF_VERT = `attribute float size; attribute vec4 tone; attribute float spin; varying vec4 vC; varying float vS; uniform float px;
void main(){ vC = tone; vS = spin; vec4 m = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * m; gl_PointSize = min(1400., size * px * projectionMatrix[1][1] / -m.z); }`;
// دھول: بکھرا ہوا کنارہ، اوپر سے روشن نیچے سے گہرا (گولے نہ لگیں)
const PUFF_FRAG = `varying vec4 vC; varying float vS; uniform float fire; ${NOISE}
void main(){
  vec2 p = gl_PointCoord - .5; float c = cos(vS), s = sin(vS); vec2 q = mat2(c,-s,s,c) * p;
  float n = fbm(vec3(q * 4.6, vS * 3.1)); float d = length(p) * 2.;
  float a = smoothstep(1., mix(.12, 0., fire), d + (n - .5) * mix(1.05, .7, fire)) * vC.a;
  a *= mix(1., a / max(vC.a, .001), fire * .6);
  if (a < .004) discard;
  vec3 col = vC.rgb * mix(.74 + .5 * n - p.y * .55, .75 + n * .7, fire);
  gl_FragColor = vec4(col, a);
}`;

function Puffs({ list, fire = false, height }: { list: Puff[]; fire?: boolean; height: number }) {
  const geo = useRef<THREE.BufferGeometry>(null);
  const { ref, uniforms } = useUniforms({ px: height / 2, fire: fire ? 1 : 0 });
  useLayoutEffect(() => {
    const g = geo.current;
    if (!g) return;
    const n = list.length;
    const [p, s, c, r] = [new Float32Array(n * 3), new Float32Array(n), new Float32Array(n * 4), new Float32Array(n)];
    list.forEach((q, i) => {
      p.set([q.x, q.y, q.z], i * 3);
      s[i] = q.size;
      c.set([q.color.r, q.color.g, q.color.b, q.a], i * 4);
      r[i] = q.spin;
    });
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("size", new THREE.BufferAttribute(s, 1));
    g.setAttribute("tone", new THREE.BufferAttribute(c, 4));
    g.setAttribute("spin", new THREE.BufferAttribute(r, 1));
  });
  if (!list.length) return null;
  return (
    <points frustumCulled={false} renderOrder={fire ? 4 : 3}>
      <bufferGeometry ref={geo} />
      <shaderMaterial ref={ref} uniforms={uniforms} vertexShader={PUFF_VERT} fragmentShader={PUFF_FRAG} transparent depthWrite={false}
        blending={fire ? THREE.AdditiveBlending : THREE.NormalBlending} />
    </points>
  );
}

const HOT = [new THREE.Color(1.5, 0.78, 0.2), new THREE.Color(1.15, 0.3, 0.035), new THREE.Color(0.4, 0.045, 0.006)];
const flame = (life: number) => (life < 0.4 ? HOT[0].clone().lerp(HOT[1], life / 0.4) : HOT[1].clone().lerp(HOT[2], (life - 0.4) / 0.6));
const DUST = [new THREE.Color("#C98A5C"), new THREE.Color("#8E5636"), new THREE.Color("#E3B07E")];

// ---------------------------------------------------------------- سطحیں

/** پگھلا ہوا پتھر: گہری چٹان، دراڑوں میں لاوا۔ heat 1 = دہکتا، 0 = بجھا ہوا (home = ہر پتھر کی اپنی مستقل جگہ) */
function Molten({ heat, t }: { heat: number; t: number }) {
  const uniforms = useMemo(() => ({ uHeat: { value: 0 }, uT: { value: 0 } }), []);
  useLayoutEffect(() => {
    uniforms.uHeat.value = heat;
    uniforms.uT.value = t;
  });
  const patch = useMemo(() => (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 home; varying vec3 vHome;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHome = home + position * .5;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vHome; uniform float uHeat; uniform float uT; ${NOISE}`)
      .replace("#include <emissivemap_fragment>", `
        float lw = fbm(vHome * 1.1);
        float l1 = fbm(vHome * vec3(1.25,1.25,.8) + lw * 1.6);
        float crack = smoothstep(.075, .0, abs(l1 - .49)) + .55 * smoothstep(.05, .0, abs(fbm(vHome * 2.9 + 4.) - .5));
        float melt = smoothstep(.42, .78, fbm(vHome * .8 + 9. - uT * .12));
        float glow = crack * (.2 + .8 * uHeat) + melt * uHeat * uHeat * .55;
        vec3 lc = mix(vec3(.62,.035,.002), vec3(1.,.24,.015), smoothstep(.12,.7,glow));
        lc = mix(lc, vec3(1.,.56,.12), smoothstep(.75,1.5,glow));
        totalEmissiveRadiance += lc * min(glow, 1.3) * (.42 + .55 * uHeat);
        diffuseColor.rgb *= .62 + .7 * lw;`);
  }, [uniforms]);
  return <meshStandardMaterial roughness={0.88} envMapIntensity={0.5} onBeforeCompile={patch} />;
}

/** ہر پتھر کی مستقل جگہ، تاکہ لاوے کی دراڑیں حرکت میں بھی پتھر کے ساتھ رہیں */
function withHome(g: THREE.BufferGeometry, n: number, at: (i: number) => V3) {
  const c = g.clone();
  c.setAttribute("home", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => at(i)).flat()), 3));
  return c;
}

/** تراشا ہوا پتھر: ذرا ٹیڑھے کنارے والی سِل */
export function block() {
  const g = new THREE.BoxGeometry(1, 1, 1, 5, 3, 4).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const id = v.map((n) => n.toFixed(2)).join();
    const worn = v.filter((n) => Math.abs(n) > 0.49).length > 1 ? 0.94 : 1;
    p.setXYZ(i, v[0] * worn + rnd(`bx${id}`, -0.03, 0.03), v[1] * worn + rnd(`by${id}`, -0.045, 0.045), v[2] * worn + rnd(`bz${id}`, -0.03, 0.03));
  }
  g.computeVertexNormals();
  return g;
}

/** دور کی کٹی پھٹی پہاڑیاں */
function ridge(seed: string, w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, 1, 180, 10);
  const p = g.attributes.position;
  const oct = [3, 7, 15, 34].map((f, i) => [f, rnd(`${seed}${i}`, 0, 9), 1 / (i + 1.4)]);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w;
    const top = Math.max(0.05, 0.42 + oct.reduce((s, [f, o, a]) => s + Math.sin(u * f * 3 + o) * a * 0.3, 0));
    const v = p.getY(i) + 0.5;
    p.setXYZ(i, p.getX(i), v * top * h, (1 - v) * h * 0.9 + Math.sin(u * 90 + v * 7) * 0.5);
  }
  g.computeVertexNormals();
  return g;
}

export const sand = () => canvasTexture(512, 512, (g) => {
  g.fillStyle = "#9A5A3A";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    g.globalAlpha = 0.2;
    g.fillStyle = ["#7A4028", "#B8754C", "#5E3222", "#CB8C60"][i % 4];
    g.beginPath();
    g.arc(rnd(`nx${i}`, 0, 512), rnd(`ny${i}`, 0, 512), rnd(`nr${i}`, 0.5, 3.4), 0, 7);
    g.fill();
  }
}, [22, 22]);

/** لہر دار ریگستان، بیچ میں ٹکر کا ہلکا گڑھا */
function dunes(dip: number, half: number) {
  const g = new THREE.PlaneGeometry(260, 200, 150, 110);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const away = clamp01((Math.hypot(x / (half + 6), z / 9) - 0.9) / 1.6);
    const wave = Math.sin(x * 0.07 + Math.sin(z * 0.05) * 2) * 1.3 + Math.sin(z * 0.16 + x * 0.05) * 0.7 + Math.sin(x * 0.31 + z * 0.23) * 0.16;
    const d = Math.hypot(x / (half + 2.4), z / 4.6);
    p.setY(i, wave * away - dip * Math.max(0, 1 - d * d) + dip * 0.8 * Math.exp(-((d - 1.12) ** 2) * 16));
  }
  g.computeVertexNormals();
  return g;
}

const G = 15;

export function SunWord({ t, dur, items, text, font, tall }: SceneProps) {
  const { cells, glyph, glyphs, cols } = useCells(text || items[0].label, font);
  const U = 0.46;
  const W = cols * U;
  const out = Math.min(items[0].at, 1.2);                                            // لفظ بولتے ہی سورج سے باہر
  const hit = Math.max(out + 1.5, items[1]?.at ?? Math.min(dur * 0.6, out + 2.4));   // سب کچھ زمین پر
  const span = hit - out;
  const height = tall ? 1920 : 1080;
  const near = (W / 2 + 1.2) / (tall ? 0.385 : 0.6);
  const SUN: V3 = [0, 25, -86];
  const HANG = 14.5;                       // ہوا میں، سورج کے سامنے
  const SLAB = 4.7;                        // پتھر کے تختے کی سطح
  const snap = out + span * 0.79;          // تختہ ٹوٹنے کا لمحہ
  const landing = (g: number) => out + span * (0.5 + (glyphs > 1 ? (0.2 * g) / (glyphs - 1) : 0.08));

  const { crust, chunk, small, stone, ground, desert, hills, middle } = useMemo(() => {
    const mid = Array.from({ length: glyphs }, (_, g) => {
      const xs = cells.filter((_, i) => glyph[i] === g).map((c) => c[0] * U);
      return xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    });
    return {
      crust: withHome(rock(3, 0.13), cells.length, (i) => [cells[i][0] * 0.5, cells[i][1] * 0.5, 0]),
      chunk: withHome(rock(2, 0.17), 34, (i) => [i * 7.3, i * 3.1, 2]),
      small: rock(2, 0.17), stone: block(), ground: sand(), desert: dunes(0.55, W / 2), hills: [ridge("a", 260, 15), ridge("b", 260, 9)], middle: mid,
    };
  }, [cells, glyph, glyphs, W]);

  const born = ease(t, out - 0.6, out + Math.min(0.5, span * 0.24));
  const after = t - hit;
  const slam = after >= 0 ? Math.exp(-after * 2.4) : 0;
  const knock = (g: number) => { const d = t - landing(g); return d >= 0 ? Math.exp(-d * 6) : 0; };
  const knocks = middle.reduce((s, _, g) => s + knock(g), 0);
  const heat = mix(1, 0.1 + 0.03 * Math.sin(t * 2), ease(t, hit + 0.1, hit + 4));

  /** ایک حرف کہاں ہے: لٹکا ہوا → تختے پر → (تختہ ٹوٹے) زمین پر */
  const letter = (g: number) => {
    const land = landing(g);
    const drop = clamp01((t - (land - span * 0.24)) / (span * 0.24));
    let y = mix(mix(SUN[1] - 9, HANG, born), SLAB, drop * drop);
    const hop = t - land;
    if (hop > 0) y += Math.abs(Math.sin(hop * 9)) * 0.42 * Math.exp(-hop * 6);
    const lean = rnd(`lean${g}`, -0.045, 0.045);
    let turn = mix(rnd(`spin${g}`, -0.5, 0.5) * drop, lean * 0.4, ease(t, land - 0.05, land + 0.12));
    if (t > snap) {
      const q = clamp01((t - snap) / Math.max(0.1, hit - snap + rnd(`gl${g}`, -0.03, 0.05)));
      y = mix(SLAB, -0.14, q * q);
      turn = mix(lean * 0.4, lean, q);
      const d = t - hit;
      if (d > 0) y += Math.abs(Math.sin(d * 11)) * 0.16 * Math.exp(-d * 7);
    }
    return { y, turn, z: mix(-52, 0, born) * (1 - ease(t, out, land)), s: mix(0.45, 1, born) };
  };
  const letters = middle.map((_, g) => letter(g));
  const put = (i: number, lift = 0): V3 => {
    const g = glyph[i];
    const L = letters[g];
    const [dx, dy] = [cells[i][0] * U - middle[g], (cells[i][1] + 0.5) * U + lift];
    const [c, s] = [Math.cos(L.turn), Math.sin(L.turn)];
    return [(middle[g] + dx * c - dy * s) * L.s, L.y + (dx * s + dy * c) * L.s, L.z];
  };

  // کیمرہ: سورج اور لفظ → گرتے حروف کے ساتھ نیچے → ٹکر → آہستہ قریب
  const camY = track(t, [[out + span * 0.2, HANG + 1.6], [out + span * 0.52, 7.4], [snap, 6.2], [hit + 0.1, 3], [dur + 1, 3.6]], 0.2);
  const camZ = track(t, [[-0.6, near - 1.5], [out + span * 0.25, near], [snap, near + 3.4], [hit + 0.1, near + 2], [dur + 1, near * 0.9]], 0.25);
  const lookY = track(t, [[out + span * 0.2, HANG + 3.2], [out + span * 0.52, 8.2], [snap, 6.9], [hit + 0.08, tall ? 4.6 : 4], [dur + 1, tall ? 5 : 4.2]], 0.2);
  const camX = track(t, [[-0.6, -2.4], [snap, 1.2], [dur + 1, -1.4]], 0.6);

  // سورج سے ٹوٹ کر گرتے ٹکڑے
  const rocks = useMemo(() => Array.from({ length: 34 }, (_, i) => {
    const front = i % 5 === 0;
    const side = rnd(`ms${i}`) > 0.5 ? 1 : -1;
    return {
      at: i < 16 ? out + span * rnd(`mt${i}`, 0.35, 1.05) : hit + rnd(`mt${i}`, 0, 3.2), fly: rnd(`mf${i}`, 1.1, 1.7),
      to: [side * rnd(`mx${i}`, front ? W * 0.62 : W * 0.1, W * 1.5), 0, front ? rnd(`mz${i}`, 3, 8) : rnd(`mz${i}`, -46, -7)] as V3,
      from: [side * rnd(`mu${i}`, 2, 26), rnd(`mv${i}`, 26, 44), rnd(`mw${i}`, -80, -62)] as V3,
      s: rnd(`mr${i}`, 0.35, 1.15), i,
    };
  }), [out, span, hit, W]);
  const where = (m: (typeof rocks)[number], q: number): V3 => [mix(m.from[0], m.to[0], q), mix(m.from[1], m.to[1], q ** 1.45), mix(m.from[2], m.to[2], q)];

  const fire: Puff[] = [];
  const dust: Puff[] = [];
  // لفظ کی آگ: شعلہ پتھر سے اٹھتا ہے؛ گرتے وقت لمبی دم
  const blaze = (1 - 0.95 * ease(t, hit + 0.1, hit + 2.8)) * born;
  for (let i = 0; i < 700 && blaze > 0.02; i++) {
    const life = ((t + 9 + rnd(`fo${i}`)) / rnd(`fl${i}`, 0.45, 1)) % 1;
    const n = Math.floor(rnd(`fc${i}`) * cells.length);
    const land = landing(glyph[n]);
    const rush = t < land ? clamp01((t - land + span * 0.24) / (span * 0.24)) : 0;
    const p = put(n);
    fire.push({
      x: p[0] + rnd(`fx${i}`, -0.3, 0.3) + Math.sin(t * 4 + i) * 0.16 * life, y: p[1] + life * (1.5 + rush * 7),
      z: p[2] + rnd(`fz${i}`, -0.35, 0.7), size: mix(1.7, 0.5, life) * rnd(`fs${i}`, 0.6, 1.4) * letters[glyph[n]].s,
      a: 0.2 * blaze * Math.sin(Math.PI * Math.min(1, life * 1.2 + 0.14)), color: flame(life), spin: i + t * 0.8,
    });
  }
  for (const m of rocks) {
    const q = (t - m.at + m.fly) / m.fly;
    if (q > 0 && q < 1) for (let j = 0; j < 34; j++) { // دہکتی دم
      const p = where(m, Math.max(0, q - j * 0.0055));
      const k = 1 - j / 34;
      fire.push({ x: p[0] + rnd(`tj${m.i}${j}`, -0.1, 0.1) * m.s, y: p[1], z: p[2], size: m.s * (0.7 + 2 * k), a: 0.4 * k * k, color: flame(1 - k), spin: j + t * 3 });
      if (j > 12 && j % 3 === 0) dust.push({ x: p[0], y: p[1] + 0.2, z: p[2], size: m.s * (4 - 2 * k), a: 0.09 * k, color: DUST[1], spin: j * 2 });
    }
    const down = t - m.at;
    if (down > 0 && down < 5) for (let j = 0; j < 9; j++) { // گرنے کی جگہ دھول
      const a = rnd(`da${m.i}${j}`, 0, 6.28);
      const reach = (1 - Math.exp(-down * 2)) * rnd(`dr${m.i}${j}`, 0.5, 3) * m.s;
      dust.push({ x: m.to[0] + Math.cos(a) * reach, y: 0.4 + (1 - Math.exp(-down * 1.3)) * rnd(`dh${m.i}${j}`, 0.4, 4.4) * m.s, z: m.to[2] + Math.sin(a) * reach,
        size: m.s * mix(1.4, 5.4, 1 - Math.exp(-down)), a: 0.42 * Math.exp(-down * 0.75), color: DUST[j % 3], spin: rnd(`dq${m.i}${j}`, 0, 9) + down * 0.12 });
    }
  }
  // تختے پر ہر حرف کی ٹکر: چنگاریاں اور گرد
  middle.forEach((x, g) => {
    const d = t - landing(g);
    if (d < 0 || d > 1.6) return;
    for (let j = 0; j < 34; j++) {
      const a = rnd(`ka${g}${j}`, 0, 6.28);
      const v = rnd(`kv${g}${j}`, 1.5, 6);
      const up = rnd(`ku${g}${j}`, 1, 7);
      if (j < 20) fire.push({ x: x + Math.cos(a) * v * d, y: Math.max(0.1, SLAB + up * d - 8 * d * d), z: Math.sin(a) * v * d * 0.7 + 0.6, size: 0.34, a: 0.9 * Math.exp(-d * 2.4), color: HOT[0], spin: j });
      else dust.push({ x: x + Math.cos(a) * v * 0.45 * (1 - Math.exp(-d * 3)), y: SLAB + 0.2 + up * 0.14 * (1 - Math.exp(-d * 3)), z: 0.8 + Math.sin(a) * 0.9, size: mix(0.8, 3, 1 - Math.exp(-d * 2)), a: 0.32 * Math.exp(-d * 2), color: DUST[j % 3], spin: j + d });
    }
  });
  // بڑی ٹکر: زمین کے ساتھ دوڑتا حلقہ، اور اوپر اٹھتا غبار
  if (after > 0) for (let i = 0; i < 300; i++) {
    const ring = i < 170;
    const a = rnd(`ba${i}`, 0, 6.28);
    const reach = (1 - Math.exp(-after * (ring ? 1.5 : 0.9))) * rnd(`bs${i}`, 0.55, 1);
    const front = Math.sin(a) > 0 ? 0.42 : 1; // سامنے کم، تاکہ لفظ چھپ نہ جائے
    dust.push({
      x: rnd(`bx${i}`, -0.5, 0.5) * W + Math.cos(a) * reach * (ring ? 15 : 5), y: 0.25 + reach * (ring ? rnd(`by${i}`, 0.2, 2.2) : rnd(`by${i}`, 1, 7.5)),
      z: (ring ? 0.3 : -1.8) + Math.sin(a) * reach * (ring ? 13 : 4) * front, size: mix(1.3, ring ? 6 : 7.5, reach),
      a: (ring ? 0.36 * Math.exp(-after * 0.62) : 0.25 * Math.exp(-after * 0.42)) * clamp01(after * 9),
      color: DUST[i % 3], spin: rnd(`bq${i}`, 0, 9) + after * 0.1 * (i % 2 ? 1 : -1),
    });
  }
  // ہوا کے ساتھ آہستہ سرکتی گرد (منظر کبھی ساکت نہیں)
  for (let i = 0; i < 46; i++) {
    const drift = ((rnd(`wx${i}`) + t * 0.012 * rnd(`wv${i}`, 0.6, 1.4)) % 1) - 0.5;
    dust.push({ x: drift * 95, y: rnd(`wy${i}`, 0.2, 2.6), z: rnd(`wz${i}`, -44, -9), size: rnd(`ws${i}`, 5, 12), a: 0.075, color: DUST[i % 3], spin: i + t * 0.02 });
  }
  dust.sort((a, b) => a.z - b.z);

  // تختہ: چوڑے پتھر، دو ستونوں پر
  const SL = 15;
  const PIL = 12;
  const slab = (i: number, o: THREE.Object3D) => {
    const pillar = i >= SL;
    const [home, size]: [V3, V3] = pillar
      ? [[((i - SL) % 2 ? 1 : -1) * W * 0.36, 0.38 + Math.floor((i - SL) / 2) * 0.66, -0.2], [1.5, 0.74, 1.6]]
      : [[((i + 0.5) / SL - 0.5) * (W + 1.6), SLAB - 0.34, 0], [(W + 1.6) / SL + 0.06, 0.66, 2.7]];
    const press = pillar ? 0 : middle.reduce((s, x, g) => s + knock(g) * Math.exp(-((home[0] - x) ** 2) / 6), 0) * 0.16;
    const d = t - snap - rnd(`sb${i}`, 0, 0.09);
    let [x, y, z] = [home[0], home[1] - press, home[2]];
    const turn: V3 = [rnd(`s1${i}`, -0.03, 0.03), rnd(`s2${i}`, -0.05, 0.05), rnd(`s3${i}`, -0.03, 0.03)];
    if (d > 0) {
      const vy = rnd(`s4${i}`, -1, 2.6);
      const land = (vy + Math.sqrt(vy * vy + 2 * 24 * Math.max(0, home[1] - 0.25))) / 24;
      const s = Math.min(d, land);
      y = Math.max(0.16, home[1] + vy * s - 12 * s * s);
      x += rnd(`s5${i}`, -2.4, 2.4) * s;
      z += (i % 2 ? 1 : -1) * rnd(`s6${i}`, 3.4, 6.4) * s; // حروف کے نیچے سے ہٹ جائیں
      for (let a = 0; a < 3; a++) turn[a] += rnd(`s7${a}${i}`, -3.4, 3.4) * s;
    }
    o.position.set(x, y, z);
    o.rotation.set(...turn);
    const shrink = 1 - 0.3 * clamp01(d * 3);
    o.scale.set(size[0] * shrink, size[1], size[2] * shrink);
  };

  return (
    <>
      <Atmosphere bg="#170808" haze={shade(t, [[0, "#8E2F10"], [snap, "#C2622E"]], 1)} hazeK={0.72} fogNear={34} fogFar={150} env={0.2} bloom={0.36} threshold={1} exposure={1} />
      <Cam lift={0.05} fov={40} t={t} tall={tall} shake={1 + slam * 13 + knocks * 4} pos={[camX, camY, camZ]} look={[0, lookY, 0]} />
      <Exit pos={SUN} w={tall ? 34 : 44} h={tall ? 34 : 44} />
      <ambientLight intensity={0.3} color="#E8A27A" />
      <hemisphereLight args={["#FFB27A", "#4A2114", 0.6]} />
      <KeyLight pos={[-11, 17, 15]} color="#FFD0A0" intensity={1.6} span={W * 0.8} />
      <directionalLight position={[0, 18, -40]} color="#FF8A3C" intensity={2.6} />
      <Sun pos={SUN} r={tall ? 17 : 22} t={t} heat={1.2} />
      <mesh geometry={hills[0]} position={[0, -1, -84]}><meshStandardMaterial color="#3E1A10" roughness={1} /></mesh>
      <mesh geometry={hills[1]} position={[18, -1, -62]}><meshStandardMaterial color="#5A2A1A" roughness={1} /></mesh>
      <mesh geometry={desert} receiveShadow><meshStandardMaterial map={ground} roughness={1} /></mesh>
      <Many count={cells.length}
        place={(i, o) => {
          const late = rnd(`ld${i}`);
          const [hx, hy, hz] = put(i, slam * rnd(`lj${i}`, 0, 0.2));
          // سورج سے نکلتے وقت بکھرے ٹکڑے جڑ کر لفظ بنتے ہیں
          const join = ease(t, out - 0.7 + late * 0.2, out + span * (0.12 + late * 0.12));
          o.position.set(hx + (1 - join) * rnd(`lp${i}`, -5, 5), hy + (1 - join) * rnd(`lq${i}`, -4, 5), hz + (1 - join) * rnd(`lr${i}`, -4, 4) + rnd(`lz${i}`, -0.1, 0.1));
          const spin = (1 - join) * 4;
          o.rotation.set(rnd(`l1${i}`, -0.16, 0.16) + spin * late, rnd(`l2${i}`, -0.18, 0.18) + spin, letters[glyph[i]].turn + rnd(`l3${i}`, -0.16, 0.16));
          const s = U * rnd(`l4${i}`, 1.02, 1.24) * letters[glyph[i]].s;
          o.scale.set(s, s, s * 2.5);
        }}
        tint={(i, c) => c.set(["#4A3730", "#5C463C", "#3A2B26"][i % 3])}>
        <primitive object={crust} attach="geometry" />
        <Molten heat={heat} t={t} />
      </Many>
      <Many count={SL + PIL} place={slab} tint={(i, c) => c.set(["#B08563", "#9A7253", "#C39A76"][i % 3])}>
        <primitive object={stone} attach="geometry" /><meshStandardMaterial roughness={0.95} />
      </Many>
      <Many count={rocks.length} place={(i, o) => {
        const m = rocks[i];
        const q = clamp01((t - m.at + m.fly) / m.fly);
        const p = where(m, q);
        o.position.set(p[0], p[1] + m.s * 0.12, p[2]);
        o.rotation.set(q * 9 * rnd(`o1${i}`), q * 7, rnd(`o2${i}`, 0, 6));
        o.scale.setScalar(q > 0 ? m.s : 0.0001);
      }} tint={(_, c) => c.set("#4A342B")}>
        <primitive object={chunk} attach="geometry" />
        <Molten heat={Math.max(0.35, heat)} t={t} />
      </Many>
      {/* ٹکر سے اچھلتے پتھر */}
      {after > 0 && <Many count={90} place={(i, o) => {
        const [vx, vy, vz] = [rnd(`e1${i}`, -9, 9), rnd(`e2${i}`, 3, 11), rnd(`e3${i}`, -7, 6)];
        const s = Math.min(after, (2 * vy) / G);
        o.position.set(rnd(`e4${i}`, -0.5, 0.5) * W + vx * s, 0.1 + vy * s - (G * s * s) / 2, vz * s + 0.5);
        o.rotation.set(s * 6, s * 5 + i, s * 4);
        o.scale.setScalar(rnd(`e5${i}`, 0.08, 0.36));
      }} tint={(i, c) => c.set(i % 2 ? "#8A5338" : "#6A3C2A")}>
        <primitive object={small} attach="geometry" /><meshStandardMaterial roughness={1} />
      </Many>}
      <Many count={120} place={(i, o) => {
        const q = rnd(`g1${i}`, 0.7, 2.2);
        const a = rnd(`g2${i}`, 0, 6.28);
        const s = rnd(`g3${i}`, 0.1, 0.62) ** 1.4;
        o.position.set(Math.cos(a) * q * W * 0.62, s * 0.25, Math.sin(a) * q * 8);
        o.rotation.set(i, i * 2, i * 3);
        o.scale.setScalar(s);
      }} tint={(i, c) => c.set(i % 3 ? "#7E4A33" : "#A0694A")}>
        <primitive object={small} attach="geometry" /><meshStandardMaterial roughness={1} />
      </Many>
      <Puffs list={dust} height={height} />
      <Puffs list={fire} fire height={height} />
      {born < 1 && <Glow pos={[0, SUN[1] - 6, -58]} size={30} color="#FF9A3E" k={0.4 * (1 - born)} />}
      {slam > 0.02 && <Glow pos={[0, 1, 2]} size={28} color="#FF9A4A" k={0.6 * slam} />}
      <pointLight position={[0, letters[0].y + 3, letters[0].z + 5]} intensity={46 * blaze} color="#FF8A3A" distance={34} />
    </>
  );
}
