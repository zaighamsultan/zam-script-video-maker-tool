// "network" جب چیزیں انسان ہوں: نیچے ہر کوئی اپنے کام میں لگا ہوا (ڈاکٹر، استاد، کسان...)، اوپر AI کی طاقت۔
// نام آتے ہی روشنی اس انسان سے جڑتی ہے؛ آخری لفظ پر کیمرہ اوپر اٹھتا ہے اور درجنوں لوگ ایک ساتھ جڑ جاتے ہیں۔
import { useMemo } from "react";
import * as THREE from "three";
import { Atmosphere, Beam, Cam, Dust, Glow, KeyLight, Label, Many, alongBeam, clamp01, ease, mix, rnd, track, type SceneProps, type V3 } from "./kit";
import { Exit } from "./bridge";
import { planks } from "./heritage";
import { SHOULDER, TRADES, tradeOf, worker } from "./workers";

const GOLD = "#FFC062";
const BLUE = "#9FD8FF";

interface One { trade: string; x: number; z: number; turn: number; at: number; hero: number }

function glowDisc() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(255,255,255,${((1 - i / 10) ** 2).toFixed(3)})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function People({ t, dur, items, text, font, tall }: SceneProps) {
  const closer = items.length > 1 && !tradeOf(items[items.length - 1].label);
  const named = closer ? items.slice(0, -1) : items;
  const n = named.length;
  const all = closer ? items[items.length - 1].at : Math.min(named[n - 1].at + 1.1, dur - 1.6);
  const gap = tall ? 2.7 : 3.1;
  const core: V3 = [0, tall ? 7.2 : 6.2, tall ? -9 : -8];

  const people = useMemo(() => {
    const heroes: One[] = named.map((s, i) => {
      const x = (i - (n - 1) / 2) * gap;
      return { trade: tradeOf(s.label) ?? "programmer", x, z: 5.4 - 0.11 * x * x, turn: -x * 0.035, at: s.at, hero: i };
    });
    const rest: One[] = [];
    const [half, back, front] = tall ? [8.4, -13, 12.6] : [17, -13, 9.6];
    for (let r = 0; r * 2.75 + back <= front; r++) for (let c = -7; c <= 7; c++) {
      const x = (c + (r % 2 ? 0.5 : 0)) * 2.75 + rnd(`px${r}${c}`, -0.28, 0.28);
      const z = back + r * 2.75 + rnd(`pz${r}${c}`, -0.3, 0.3);
      if (Math.abs(x) > half || heroes.some((h) => Math.hypot(h.x - x, h.z - z) < 2.35) || Math.hypot(x, z - core[2]) < 2.6) continue;
      const near = Math.hypot(x, z - core[2]);
      rest.push({ trade: TRADES[(r * 5 + (c + 7) * 7) % TRADES.length], x, z, turn: -x * 0.03 + rnd(`pt${r}${c}`, -0.14, 0.14), at: all + 0.25 + near * 0.062 + rnd(`pa${r}${c}`, 0, 0.14), hero: -1 });
    }
    return [...heroes, ...rest];
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => TRADES.map((trade) => ({ trade, who: people.map((p, i) => ({ ...p, i })).filter((p) => p.trade === trade) })).filter((g) => g.who.length), [people]);
  const [ground, disc] = useMemo(() => [planks([10, 10], [74, 50, 34]), glowDisc()], []);

  // کیمرے اور نام والوں کے بیچ کے لوگ تب آتے ہیں جب کیمرہ اوپر اٹھ چکا ہو
  const here = (p: One) => (p.hero >= 0 || p.z < 3.2 ? 1 : ease(t, p.at - 0.35, p.at + 0.25));
  const on = (p: One) => ease(t, p.at - 0.05, p.at + 0.4);
  // the look from the top must be there while "everyone" is still said, also when this last beat is short
  const rise = Math.max(named[n - 1].at + 0.3, Math.min(all - 0.25, dur - 1.7));
  const wide = ease(t, rise, Math.min(all + 1.45, Math.max(rise + 0.8, dur - 0.45)));
  const power = 0.35 + 0.65 * ease(t, all - 0.1, all + 0.9);
  const stay = (f: (p: One) => number) => people.slice(0, n).flatMap((p, i): [number, number][] => {
    const next = named[i + 1]?.at;
    return next === undefined ? [[p.at + 0.05, f(p)]] : [[p.at + 0.05, f(p)], [Math.max(p.at + 0.1, next - 0.45), f(p)]];
  });
  const [hx, hz] = [track(t, stay((p) => p.x), 0.18), track(t, stay((p) => p.z), 0.18)];
  const drift = clamp01((t - all) / Math.max(1, dur - all));
  const push = Math.sin(t * 0.5) * 0.2;
  const pos: V3 = [mix(hx + 0.95, mix(-1.1, 1.1, drift), wide), mix(2.15, tall ? 30 : 26, wide), mix(hz + (tall ? 3.5 : 3.7) + push, tall ? 13 : 9.5, wide) - drift * 1.4 * wide];
  const look: V3 = [mix(hx + (tall ? 0 : 0.5), 0, wide), mix(tall ? 1.25 : 1.42, 0.5, wide), mix(hz - 0.5, tall ? -3 : -5, wide)];
  const top: V3 = [core[0], core[1] + (tall ? 3.3 : 2.75), core[2]];

  return (
    <>
      <Atmosphere bg="#0C1733" haze="#40507F" hazeK={0.34} fogNear={26} fogFar={58} env={0.3} bloom={0.3} threshold={1} exposure={1.12} skyTint="#A9BCE8" skyGain={0.9} />
      <Cam pos={pos} look={look} t={t} tall={tall} fov={38} />
      <Exit pos={core} w={4.2} h={4.2} />
      <ambientLight intensity={0.34} color="#A9BEE8" />
      <KeyLight pos={[-8, 15, 14]} target={[mix(hx, 0, wide), 0, mix(hz, -1, wide)]} color="#FFE2BC" intensity={mix(1.35, 0.8, wide)} span={mix(8, 21, wide)} />
      <pointLight position={[hx + 1.6, 3.4, hz + 2.2]} intensity={6 * (1 - wide)} color="#FFD9A4" distance={9} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[130, 130]} /><meshStandardMaterial map={ground} roughness={0.55} metalness={0.05} envMapIntensity={0.5} /></mesh>

      {groups.map(({ trade, who }) => {
        const w = worker(trade);
        const put = (k: number, o: THREE.Object3D) => {
          const p = who[k];
          o.position.set(p.x, 0, p.z);
          o.rotation.set(0, p.turn, 0);
          o.scale.setScalar(Math.max(0.0001, here(p)));
        };
        const lit = (k: number, c: THREE.Color) => c.setScalar(who[k].hero >= 0 ? 1.08 : mix(0.6, 1.02, on(who[k])));
        return (
          <group key={trade}>
            <Many count={who.length} place={put} tint={lit}><primitive object={w.body} attach="geometry" /><meshStandardMaterial vertexColors roughness={0.72} side={THREE.DoubleSide} /></Many>
            <Many count={who.length} tint={lit} place={(k, o) => {
              put(k, o);
              const p = who[k];
              const beat = Math.sin(t * 5.4 + p.i * 1.9);
              const s = new THREE.Vector3(...SHOULDER).applyEuler(o.rotation).multiplyScalar(Math.max(0.0001, here(p)));
              o.position.add(s);
              o.rotation.set(-0.1 + beat * 0.13, p.turn + 0.06 * Math.sin(t * 2.7 + p.i), 0);
            }}><primitive object={w.hand} attach="geometry" /><meshStandardMaterial vertexColors roughness={0.72} /></Many>
            {w.glow && <Many count={who.length} place={put} tint={(k, c) => c.setScalar(who[k].hero >= 0 ? 1 : mix(0.45, 1, on(who[k])))} shadow={false}><primitive object={w.glow} attach="geometry" /><meshBasicMaterial vertexColors /></Many>}
          </group>
        );
      })}
      {/* ہر میز کے گرد روشنی کا گول دائرہ، جڑتے ہی گرم */}
      <Many count={people.length} shadow={false} tint={(i, c) => c.set(GOLD).multiplyScalar(0.08 + 0.22 * on(people[i]))} place={(i, o) => {
        o.position.set(people[i].x, 0.02, people[i].z);
        o.rotation.set(-Math.PI / 2, 0, 0);
        o.scale.setScalar(mix(2.6, 3.7, on(people[i])));
      }}><planeGeometry args={[1, 1]} /><meshBasicMaterial map={disc} transparent depthWrite={false} blending={THREE.AdditiveBlending} /></Many>

      {/* AI: پیتل کے جال میں بند سورج */}
      <group position={core} scale={mix(0.7, tall ? 1.5 : 1.3, power)}>
        <mesh><sphereGeometry args={[0.72, 40, 30]} /><meshBasicMaterial color={new THREE.Color("#FFD98C").multiplyScalar(0.8 + 0.9 * power)} /></mesh>
        <mesh rotation={[t * 0.2, t * 0.36, 0]}><icosahedronGeometry args={[1.2, 2]} /><meshStandardMaterial color="#E0AE58" metalness={0.9} roughness={0.25} emissive="#FF9A2E" emissiveIntensity={0.5 * power} wireframe /></mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[0.5 + i * 0.75 + t * (0.3 + i * 0.07), i * 1.3, t * 0.24 * (i % 2 ? 1 : -1)]}>
            <torusGeometry args={[1.6 + i * 0.17, 0.016, 8, 100]} /><meshBasicMaterial color={new THREE.Color(i % 2 ? BLUE : GOLD).multiplyScalar(1.25)} />
          </mesh>
        ))}
      </group>
      <Glow pos={core} size={mix(8, 12, power)} color="#FFB24E" k={0.34 * power} />
      <pointLight position={[core[0], core[1] - 1, core[2] + 1.5]} intensity={120 * power * mix(0.4, 1, wide)} color="#FFBE72" distance={34} />
      {/* جڑتے وقت زمین پر پھیلتی لہر */}
      {[0, 0.55].map((d) => {
        const q = clamp01((t - all - d) / 1.7);
        return q > 0 && q < 1 ? (
          <mesh key={d} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, core[2]]}><ringGeometry args={[q * 27, q * 27 + 0.35 + q, 110]} /><meshBasicMaterial color="#FFC87A" transparent opacity={0.34 * (1 - q)} depthWrite={false} blending={THREE.AdditiveBlending} /></mesh>
        ) : null;
      })}

      {people.map((p, i) => {
        const hero = p.hero >= 0;
        if (t < p.at - 0.15 || (!hero && i % 3 === 0)) return null; // ہر تار نہیں: لوگ بھی صاف نظر آئیں
        const to: V3 = [p.x, 2.08, p.z - 0.45];
        const lift = hero ? 1.6 : 2.4;
        const color = i % 3 === 1 ? BLUE : GOLD;
        const k = ease(t, p.at - 0.12, p.at + (hero ? 0.4 : 0.55));
        return (
          <group key={i}>
            <Beam from={core} to={to} lift={lift} k={k} color={color} width={hero ? 0.024 : 0.015} heat={hero ? 1.5 : 1.05} />
            {k >= 1 && (hero || i % 4 === 1) && <Glow pos={alongBeam(core, to, lift, (t * 0.55 + rnd(`q${i}`)) % 1)} size={hero ? 0.6 : 0.6} color={color} k={0.8} />}
            {k >= 1 && hero && <Glow pos={to} size={0.45} color={color} k={0.4} />}
          </group>
        );
      })}
      {named.map((s, i) => {
        const p = people[i];
        const over = named[i + 1]?.at ?? 99;
        return <Label key={i} text={s.label} font={font} pos={[p.x + (tall ? 0 : 1.42), tall ? 2.5 : 1.62, p.z + (tall ? 0.1 : 0.2)]} h={mix(tall ? 0.36 : 0.32, 0.8, wide)} color="#FFF1D2" face plate
          k={ease(t, s.at - 0.02, s.at + 0.25) * (1 - ease(t, over - 0.35, over - 0.1)) * (1 - ease(t, all - 0.1, all + 0.3))} />;
      })}
      <Label text={closer && /\d/.test(items[items.length - 1].label) ? `${text || "AI"}  ${items[items.length - 1].label}` : text || "AI"} font={font} pos={top} h={tall ? 2.5 : 2.1} color="#FFF3D6" k={wide} face />
      <Dust t={t} count={260} box={[44, 13, 44]} center={[0, 6, -4]} color="#FFDCA0" size={0.03} />
    </>
  );
}
