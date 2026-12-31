// Old things and quiet people for scenes written for one sentence: a shield, an open book on its stand, a bowl of coins, a clay lamp with a living
// flame, open hands, people in plain robes (made to be seen from behind), clay houses, a bare sand plain. Everything follows from t.
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { canvasTexture, wood } from "./heritage";
import { Glow, Many, clamp01, mix, rnd, type V3 } from "./kit";

const two = (points: [number, number][]) => points.map(([a, b]) => new THREE.Vector2(a, b));
const soft = (g: CanvasRenderingContext2D, id: string, w: number, h: number, count: number, colors: string[], size: [number, number], strength: number) => {
  for (let i = 0; i < count; i++) {
    const [x, y, r] = [rnd(`${id}x${i}`, 0, w), rnd(`${id}y${i}`, 0, h), rnd(`${id}r${i}`, ...size)];
    for (const dx of [0, w, -w]) for (const dy of [0, h, -h]) {
      if (x + dx < -r || x + dx > w + r || y + dy < -r || y + dy > h + r) continue;
      const s = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      s.addColorStop(0, `rgba(${colors[i % colors.length]},${strength})`);
      s.addColorStop(1, `rgba(${colors[i % colors.length]},0)`);
      g.fillStyle = s;
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
};

const kept = new Map<string, THREE.Texture>();
const once = (key: string, make: () => THREE.Texture) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key)!; };
const grainy = () => once("wood", wood);

/** Walls of clay and straw */
export const clay = (repeat: [number, number] = [1, 1]): THREE.Texture => once(`clay${repeat}`, () => canvasTexture(512, 512, (g) => {
  g.fillStyle = "#C4AB8A";
  g.fillRect(0, 0, 512, 512);
  soft(g, "cl", 512, 512, 240, ["120,86,52", "232,205,164", "160,122,82"], [14, 80], 0.13);
  for (let i = 0; i < 900; i++) {
    const [x, y, a] = [rnd(`sx${i}`, 0, 512), rnd(`sy${i}`, 0, 512), rnd(`sa${i}`, 0, 6.3)];
    g.strokeStyle = i % 3 ? "rgba(236,214,168,.28)" : "rgba(82,56,32,.3)";
    g.lineWidth = rnd(`sw${i}`, 0.5, 1.4);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 5);
    g.stroke();
  }
}, repeat));

/** A bare plain of pale sand to the horizon, with fine ripples near the lens. wet 0..1 makes it dark and smooth */
export function Sands({ tint = "#FFFFFF", wet = 0, ripple = 1, high = 0.5, tile = 150 }: { tint?: string; wet?: number; ripple?: number; high?: number; tile?: number }) {
  const [skin, bump, ground] = useMemo(() => {
    const map = canvasTexture(1024, 1024, (g) => {
      g.fillStyle = "#CDB48D";
      g.fillRect(0, 0, 1024, 1024);
      soft(g, "sd", 1024, 1024, 300, ["150,118,80", "236,214,176", "184,152,110"], [60, 260], 0.07);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = i % 2 ? "rgba(250,232,198,.35)" : "rgba(104,78,48,.28)";
        g.fillRect(rnd(`gx${i}`, 0, 1024), rnd(`gy${i}`, 0, 1024), 1.4, 1.4);
      }
    }, [tile, tile]);
    const waves = canvasTexture(512, 512, (g) => {
      const image = g.createImageData(512, 512);
      for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
        const [a, b] = [(x / 512) * Math.PI * 2, (y / 512) * Math.PI * 2];
        const w = Math.sin(b * 9 + 2.6 * Math.sin(a * 2 + b) + 1.5 * Math.sin(a * 5 - b * 2) + 1.1 * Math.sin(b * 3 + a * 3));
        const v = 128 + 80 * w * (0.65 + 0.35 * Math.sin(a + b * 2)) + 26 * (rnd(`wv${(x * 31 + y * 57) % 4001}`) - 0.5);
        image.data.set([v, v, v, 255], (y * 512 + x) * 4);
      }
      g.putImageData(image, 0, 0);
    }, [210, 210]);
    waves.colorSpace = THREE.NoColorSpace;
    const plane = new THREE.PlaneGeometry(900, 900, 220, 220);
    plane.rotateX(-Math.PI / 2);
    const p = plane.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      const far = clamp01((Math.hypot(x, z) - 60) / 140);
      p.setY(i, far * high * (Math.sin(x * 0.05 + Math.sin(z * 0.03) * 2) + Math.sin(z * 0.041 + x * 0.017)) * 2);
    }
    plane.computeVertexNormals();
    return [map, waves, plane];
  }, [high, tile]);
  const color = useMemo(() => new THREE.Color(tint).lerp(new THREE.Color("#54443A"), wet * 0.85), [tint, wet]);
  return <mesh geometry={ground} receiveShadow><meshStandardMaterial map={skin} bumpMap={bump} bumpScale={0.9 * ripple * (1 - wet * 0.7)} color={color} roughness={mix(1, 0.42, wet)} envMapIntensity={mix(0.5, 1, wet)} /></mesh>;
}

// ---------------------------------------------------------------- people in plain robes

const ROBES = ["#CFC2A8", "#B5A58A", "#96866E", "#82725E", "#D9CFBB", "#A3978A", "#70604E"];
const CLOTHS = ["#E6DECD", "#CFC1A8", "#8E7D68", "#B4A58E", "#6B5B4A"];

function robe(fine: boolean) {
  const g = new THREE.LatheGeometry(two([[0.001, 0], [0.3, 0], [0.305, 0.03], [0.265, 0.4], [0.225, 0.8], [0.2, 1.02], [0.215, 1.22], [0.215, 1.34], [0.165, 1.44], [0.075, 1.5], [0.06, 1.56]]), fine ? 48 : 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // folds, deep at the hem
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x), k = 1 + (fine ? 0.085 : 0.05) * clamp01(1 - y / 1.1) * Math.sin(a * 9 + Math.sin(a * 2) * 1.6);
    p.setXYZ(i, x * k * 1.08, y, z * k * 0.8);
  }
  g.computeVertexNormals();
  const arms = [-1, 1].map((q) => new THREE.CylinderGeometry(0.078, 0.1, 0.6, fine ? 18 : 7).rotateZ(q * 0.13).translate(q * 0.232, 1.07, 0.02));
  const tops = [-1, 1].map((q) => new THREE.SphereGeometry(0.1, fine ? 18 : 7, fine ? 12 : 5).scale(1, 0.95, 0.9).translate(q * 0.178, 1.345, 0.005));
  return mergeGeometries([g, ...arms, ...tops])!;
}
/** The cloth over the head, open at the front (+z); y = 0 is the neck */
function hood(fine: boolean) {
  const g = new THREE.LatheGeometry(two([[0.001, 0.3], [0.06, 0.292], [0.112, 0.255], [0.142, 0.19], [0.146, 0.11], [0.15, 0.03], [0.185, -0.06], [0.235, -0.15], [0.25, -0.2]]), fine ? 40 : 12, 0.56, Math.PI * 2 - 1.12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // in front the two ends hang close to the neck
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const front = clamp01((z / Math.max(0.001, Math.hypot(x, z)) - 0.2) / 0.65) * clamp01((0.1 - y) / 0.12);
    p.setXYZ(i, x * 0.95 * (1 - 0.5 * front), y, z * (1 - 0.32 * front));
  }
  g.computeVertexNormals();
  return g;
}

/** The same people sitting on the ground */
function seated(fine: boolean) {
  const up = robe(fine);
  const p = up.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0.1, p.getY(i) - 0.66));
  const lap = new THREE.SphereGeometry(1, fine ? 36 : 16, fine ? 18 : 8).scale(0.42, 0.24, 0.38).translate(0, 0.1, 0.13);
  return mergeGeometries([up, lap])!;
}

/** Many people in plain robes. place(i) = [x, y, z, turn, bow of the head, lean of the body, size]; they look to +z. */
export function People({ count, place, fine = false, dark = 0, shadow = true, sit = false, id = "p" }: { count: number; place: (i: number) => [number, number, number, number, number?, number?, number?]; fine?: boolean; dark?: number; shadow?: boolean; sit?: boolean; id?: string }) {
  const [body, cloth, face] = useMemo(() => [sit ? seated(fine) : robe(fine), hood(fine || sit), new THREE.SphereGeometry(0.122, fine ? 24 : 8, fine ? 18 : 6).scale(0.9, 1.12, 0.96).translate(0, 0.14, 0.005)], [fine, sit]);
  const night = useMemo(() => new THREE.Color("#1A1512"), []);
  const up = new THREE.Vector3();
  const whole = (i: number, o: THREE.Object3D) => {
    const [x, y, z, turn, , lean = 0, size = 1] = place(i);
    o.position.set(x, y, z);
    o.rotation.set(lean, turn, 0, "YXZ");
    const own = size * rnd(`${id}h${i}`, 0.93, 1.06);
    o.scale.set(own * rnd(`${id}b${i}`, 0.94, 1.1), own, own);
  };
  const head = (i: number, o: THREE.Object3D) => {
    const [x, y, z, turn, bow = 0, lean = 0, size = 1] = place(i);
    const own = size * rnd(`${id}h${i}`, 0.93, 1.06);
    o.rotation.set(lean, turn, 0, "YXZ");
    up.set(0, (sit ? 0.84 : 1.5) * own, 0).applyQuaternion(o.quaternion);
    o.position.set(x + up.x, y + up.y, z + up.z);
    o.rotation.set(lean + bow, turn + rnd(`${id}t${i}`, -0.12, 0.12), 0, "YXZ");
    o.scale.setScalar(own);
  };
  const toned = (list: string[], key: string) => (i: number, c: THREE.Color) => c.set(list[Math.floor(rnd(`${id}${key}${i}`) * list.length)]).lerp(night, dark);
  return (
    <group>
      <Many count={count} place={whole} tint={toned(ROBES, "c")} shadow={shadow}><primitive object={body} attach="geometry" /><meshStandardMaterial roughness={0.95} envMapIntensity={0.6} /></Many>
      <Many count={count} place={head} tint={toned(CLOTHS, "d")} shadow={shadow}><primitive object={cloth} attach="geometry" /><meshStandardMaterial roughness={0.95} side={THREE.DoubleSide} envMapIntensity={0.6} /></Many>
      <Many count={count} place={head} tint={(i, c) => c.set(["#5E422F", "#4E3626", "#40291C"][i % 3]).lerp(night, dark)} shadow={false}><primitive object={face} attach="geometry" /><meshStandardMaterial roughness={0.7} /></Many>
    </group>
  );
}

function Limb({ a, b, r, r2 = r, children }: { a: THREE.Vector3; b: THREE.Vector3; r: number; r2?: number; children: React.ReactNode }) {
  const way = b.clone().sub(a);
  return <mesh position={a.clone().addScaledVector(way, 0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())} castShadow receiveShadow><cylinderGeometry args={[r2, r, way.length(), 26]} />{children}</mesh>;
}

/** An open hand: the wrist is the origin, the fingers point to +z, the palm looks up (+y). curl 0 flat .. 1 closed */
export function Hand({ left = false, curl = 0.15, spread = 1, skin = "#97694A", s = 1 }: { left?: boolean; curl?: number; spread?: number; skin?: string; s?: number }) {
  const flesh = <meshStandardMaterial color={skin} roughness={0.62} />;
  const q = left ? -1 : 1;
  const palm = useMemo(() => {
    const g = new RoundedBoxGeometry(0.086, 0.028, 0.1, 6, 0.0135);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { // narrower at the wrist, hollow in the middle
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const w = mix(0.7, 1.04, clamp01((z + 0.05) / 0.1));
      p.setXYZ(i, x * w, y + (y > 0 ? -0.006 * Math.exp(-((x / 0.026) ** 2) - ((z / 0.032) ** 2)) : 0) + 0.004 * (Math.abs(x) / 0.043) ** 2, z);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const lengths = [[0.045, 0.028, 0.022], [0.05, 0.032, 0.024], [0.046, 0.029, 0.023], [0.036, 0.022, 0.019]];
  return (
    <group scale={s}>
      <mesh geometry={palm} position={[0, 0, 0.055]} castShadow receiveShadow>{flesh}</mesh>
      <mesh position={[q * 0.026, 0.008, 0.036]} rotation={[0, q * 0.5, 0]} scale={[0.75, 0.55, 1.35]} castShadow><sphereGeometry args={[0.024, 20, 16]} />{flesh}</mesh>
      <mesh position={[q * -0.027, 0.007, 0.034]} scale={[0.6, 0.45, 1.5]} castShadow><sphereGeometry args={[0.022, 20, 16]} />{flesh}</mesh>
      <mesh position={[0, 0, -0.012]} rotation={[Math.PI / 2, 0, 0]} scale={[1.25, 1, 0.8]} castShadow><cylinderGeometry args={[0.026, 0.028, 0.06, 24]} />{flesh}</mesh>
      {lengths.map((l, f) => {
        const r = [0.0098, 0.0102, 0.0098, 0.0086][f];
        const c = curl * (1 + 0.12 * f) + 0.05 * f;
        return (
          <group key={f} position={[q * (0.032 - f * 0.0213), 0.001 + (f === 1 || f === 2 ? 0 : 0.002), 0.1 - (f === 3 ? 0.007 : f === 0 ? 0.002 : 0)]} rotation={[-c * 1.15, q * (0.09 - f * 0.065) * spread, 0, "YXZ"]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, l[0] / 2]} castShadow><capsuleGeometry args={[r * 1.06, l[0], 8, 16]} />{flesh}</mesh>
            <group position={[0, 0, l[0]]} rotation={[-c * 1.3 - 0.08, 0, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, l[1] / 2]} castShadow><capsuleGeometry args={[r * 0.98, l[1], 8, 16]} />{flesh}</mesh>
              <group position={[0, 0, l[1]]} rotation={[-c * 0.9 - 0.06, 0, 0]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, l[2] / 2]} castShadow><capsuleGeometry args={[r * 0.88, l[2] * 0.8, 8, 16]} />{flesh}</mesh>
              </group>
            </group>
          </group>
        );
      })}
      <group position={[q * 0.036, 0.005, 0.03]} rotation={[-0.25 - curl * 0.5, q * (0.75 - curl * 0.4), 0, "YXZ"]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.024]} castShadow><capsuleGeometry args={[0.0128, 0.044, 8, 16]} />{flesh}</mesh>
        <group position={[0, 0, 0.05]} rotation={[-0.1 - curl * 0.4, -q * 0.3, 0]}><mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.015]} castShadow><capsuleGeometry args={[0.011, 0.026, 8, 16]} />{flesh}</mesh></group>
      </group>
    </group>
  );
}

/** One person in a robe, made to be seen from behind or the side. hands = two points in the world the hands reach for; palms up when open */
export function Robed({ pos, rot = 0, s = 1, t = 0, sit = false, bow = 0, lean = 0, crouch = 0, walk = 0, hands, open = false, tone = "#B7A587", scarf = "#DDD2BC", skin = "#97694A" }: {
  pos: V3; rot?: number; s?: number; t?: number; sit?: boolean; bow?: number; lean?: number; crouch?: number; walk?: number; hands?: [V3, V3]; open?: boolean; tone?: string; scarf?: string; skin?: string;
}) {
  const [body, seat, cloth] = useMemo(() => {
    const make = (points: [number, number][], deep: number) => {
      const g = new THREE.LatheGeometry(two(points), 72);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        const a = Math.atan2(z, x), k = 1 + deep * clamp01(1.05 - y / 1.2) * (Math.sin(a * 11 + Math.sin(a * 2 + y * 3) * 1.8) * 0.7 + 0.3 * Math.sin(a * 23 + y * 5));
        p.setXYZ(i, x * k * 1.08, y, z * k * 0.8);
      }
      g.computeVertexNormals();
      return g;
    };
    const top: [number, number][] = [[0.21, 0.98], [0.2, 1.06], [0.212, 1.2], [0.218, 1.32], [0.195, 1.4], [0.14, 1.46], [0.075, 1.5], [0.06, 1.57]];
    const mound = new THREE.SphereGeometry(1, 72, 40);
    const p = mound.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const a = Math.atan2(z, x), k = 1 + 0.045 * Math.sin(a * 9 + y * 5) + 0.02 * Math.sin(a * 21);
      p.setXYZ(i, x * k * (0.44 + 0.05 * Math.cos(a) ** 2), Math.max(-0.13, y * 0.24), z * k * 0.4);
    }
    mound.computeVertexNormals();
    return [make([[0.001, 0], [0.31, 0], [0.316, 0.03], [0.285, 0.3], [0.25, 0.6], [0.222, 0.86], ...top], 0.075), [make([[0.24, 0.72], [0.235, 0.85], ...top], 0.03), mound] as const, hood(true)];
  }, []);
  const breath = Math.sin(t * 1.7) * 0.004;
  const step = Math.sin(t * 6.2) * walk;
  const drop = sit ? -0.66 : -crouch;
  const bent = useMemo(() => { // the back bends, the robe still hangs to the ground
    if (sit || (lean < 0.02 && crouch < 0.01)) return body;
    const g = body.clone();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = clamp01((y - 0.62) / 0.55), a = lean * k * k * (3 - 2 * k), u = y - 0.95;
      const [ny, nz] = [0.95 + u * Math.cos(a) - z * Math.sin(a) - crouch, z * Math.cos(a) + u * Math.sin(a)];
      const low = Math.max(0, 0.012 - ny);
      p.setXYZ(i, x * (1 + low * 0.5), Math.max(0.012, ny), nz * (1 + low * 0.8) + crouch * 0.25 * clamp01(1 - y / 0.6) * 0);
    }
    g.computeVertexNormals();
    return g;
  }, [body, sit, lean, crouch]);
  const linen = <meshStandardMaterial color={tone} roughness={0.95} envMapIntensity={0.6} side={THREE.DoubleSide} />;
  const group = new THREE.Object3D();
  group.position.set(pos[0], pos[1] + Math.abs(step) * 0.02 * s, pos[2]);
  group.rotation.set(0, rot, 0);
  group.scale.setScalar(s);
  group.updateMatrixWorld();
  const tilt = new THREE.Object3D();
  tilt.position.set(0, 0.95 + drop, 0);
  tilt.rotation.set(lean, 0, step * 0.03);
  group.add(tilt);
  group.updateMatrixWorld(true);
  return (
    <group position={group.position} rotation={[0, rot, 0]} scale={s}>
      {sit && <mesh geometry={seat[1]} position={[0, 0.13, 0.12]} castShadow receiveShadow>{linen}</mesh>}
      {!sit && <mesh geometry={bent} position={[0, breath, 0]} castShadow receiveShadow>{linen}</mesh>}
      <group position={[0, 0.95 + drop, 0]} rotation={[lean, 0, step * 0.03]}>
        <group position={[0, -0.95 + breath, 0]}>
          {sit && <mesh geometry={seat[0]} castShadow receiveShadow>{linen}</mesh>}
          <group position={[0, 1.5, 0]} rotation={[bow, 0, 0]}>
            <mesh position={[0, 0.14, 0.005]} scale={[0.9, 1.12, 0.96]} castShadow><sphereGeometry args={[0.122, 36, 28]} /><meshStandardMaterial color={skin} roughness={0.65} /></mesh>
            <mesh geometry={cloth} castShadow receiveShadow><meshStandardMaterial color={scarf} roughness={0.95} side={THREE.DoubleSide} envMapIntensity={0.6} /></mesh>
            <mesh position={[0, 0.2, 0]} rotation={[Math.PI / 2 - 0.12, 0, 0]} scale={[0.95, 1, 1]} castShadow><torusGeometry args={[0.144, 0.011, 12, 48]} /><meshStandardMaterial color="#3A2B20" roughness={0.9} /></mesh>
          </group>
        </group>
      </group>
      {[-1, 1].map((q, i) => {
        const shoulder = tilt.localToWorld(new THREE.Vector3(q * 0.205, 0.4 + breath, 0));
        group.worldToLocal(shoulder);
        const hand = hands ? group.worldToLocal(new THREE.Vector3(...hands[i])) : new THREE.Vector3(q * 0.27, 0.78 + drop, 0.05 + q * step * 0.14);
        const [a, b] = [0.31, 0.3];
        const reach = Math.min(a + b - 0.004, hand.distanceTo(shoulder));
        const way = hand.clone().sub(shoulder).normalize();
        hand.copy(shoulder).addScaledVector(way, reach);
        const along = (a * a - b * b + reach * reach) / (2 * reach);
        const down = new THREE.Vector3(q * 0.7, -1, -0.3);
        down.addScaledVector(way, -down.dot(way)).normalize();
        const elbow = shoulder.clone().addScaledVector(way, along).addScaledVector(down, Math.sqrt(Math.max(0, a * a - along * along)));
        const fore = hand.clone().sub(elbow).normalize();
        const side = new THREE.Vector3(0, 1, 0).cross(fore).normalize();
        const basis = new THREE.Matrix4().makeBasis(side, fore.clone().cross(side), fore);
        return (
          <group key={q}>
            <mesh position={shoulder} castShadow><sphereGeometry args={[0.086, 26, 20]} />{linen}</mesh>
            <Limb a={shoulder} b={elbow} r={0.082} r2={0.078}>{linen}</Limb>
            <mesh position={elbow} castShadow><sphereGeometry args={[0.08, 22, 18]} />{linen}</mesh>
            <Limb a={elbow} b={elbow.clone().lerp(hand, 0.8)} r={0.078} r2={0.098}>{linen}</Limb>
            <Limb a={elbow.clone().lerp(hand, 0.6)} b={hand} r={0.034} r2={0.028}><meshStandardMaterial color={skin} roughness={0.65} /></Limb>
            <group position={hand} quaternion={new THREE.Quaternion().setFromRotationMatrix(basis)}><group rotation={[0, 0, open ? 0 : Math.PI]}><Hand left={open ? q > 0 : q < 0} curl={open ? 0.16 : 0.4} skin={skin} s={0.95} /></group></group>
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------- the lamp

const FLAME_VERT = `uniform float t; uniform float shake; varying float h; varying vec3 vN; varying vec3 vV;
void main(){ h = clamp(position.y, 0.0, 1.0); vec3 p = position; float w = h * h;
 p.x += w * (sin(t * 5.1) * .05 + sin(t * 11.7 + 1.) * .03 + shake * sin(t * 17. + h * 4.) * .16);
 p.z += w * (sin(t * 4.3 + 2.) * .04 + shake * cos(t * 13. + h * 3.) * .12);
 vec4 v = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`;
const FLAME_FRAG = `uniform float k; uniform float heat; varying float h; varying vec3 vN; varying vec3 vV;
void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float core = smoothstep(.25, 1., f);
 vec3 c = mix(vec3(1.0,.3,.04), vec3(1.0,.66,.2), core); c = mix(c, vec3(1.0,.84,.5), core * smoothstep(.7,.15,h)); c = mix(vec3(.16,.3,.95), c, smoothstep(.0,.2,h));
 float a = pow(f, 1.4) * smoothstep(0.,.1,h) * mix(1., .55, smoothstep(.6, 1., h)); gl_FragColor = vec4(c * heat, a * clamp(k * 3., 0., 1.)); }`;

/** A living flame, 1 high at size 1. k 0 = out .. 1 calm and bright; shake 0..1 = trembling */
export function Flame({ pos, size, t, k = 1, shake = 0, heat = 1.25 }: { pos: V3; size: number; t: number; k?: number; shake?: number; heat?: number }) {
  const geo = useMemo(() => new THREE.LatheGeometry(two(Array.from({ length: 28 }, (_, i) => { const y = i / 27; return [Math.max(0.0005, 0.2 * Math.sin(Math.PI * y ** 0.62) * (1 - y * 0.35)), y]; })), 36), []);
  const ref = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ t: { value: 0 }, k: { value: 1 }, shake: { value: 0 }, heat: { value: 2 } }), []);
  useLayoutEffect(() => {
    const u = ref.current?.uniforms;
    if (u) { u.t.value = t; u.k.value = k; u.shake.value = shake; u.heat.value = heat; }
  });
  if (k <= 0.01) return null;
  return <mesh geometry={geo} position={pos} scale={[size * mix(0.55, 1, k), size * mix(0.18, 1, k), size * mix(0.55, 1, k)]} renderOrder={4}><shaderMaterial ref={ref} vertexShader={FLAME_VERT} fragmentShader={FLAME_FRAG} uniforms={uniforms} transparent depthWrite={false} side={THREE.FrontSide} fog={false} /></mesh>;
}

/** A clay oil lamp, 1 long at s = 1, its spout to +x. k = how strong it burns; light = its reach into the room */
export function ClayLamp({ pos, s = 1, rot = 0, t, k = 1, shake = 0, light = 0, reach = 14, tone = "#A08066", glow = 1, shadow = false }: { pos: V3; s?: number; rot?: number; t: number; k?: number; shake?: number; light?: number; reach?: number; tone?: string; glow?: number; shadow?: boolean }) {
  const [body, spout, hole, skin] = useMemo(() => {
    const dish = new THREE.LatheGeometry(two([[0.001, 0], [0.17, 0], [0.18, 0.02], [0.17, 0.035], [0.25, 0.075], [0.3, 0.13], [0.3, 0.165], [0.26, 0.215], [0.18, 0.245], [0.1, 0.25], [0.085, 0.235], [0.08, 0.2], [0.001, 0.19]]), 64);
    const pipe = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.18, 0.12, 0), new THREE.Vector3(0.36, 0.13, 0), new THREE.Vector3(0.5, 0.175, 0), new THREE.Vector3(0.57, 0.235, 0)]), 30, 0.075, 28, false);
    const p = pipe.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = clamp01((p.getX(i) - 0.18) / 0.4), z = p.getZ(i); p.setZ(i, z * mix(1.5, 0.95, a)); }
    pipe.computeVertexNormals();
    return [dish, pipe, new THREE.CircleGeometry(0.06, 24), clay([1, 1])];
  }, []);
  const mud = <meshStandardMaterial map={skin} color={tone} roughness={0.85} side={THREE.DoubleSide} />;
  const alive = k * (1 + 0.05 * Math.sin(t * 9.1) + 0.04 * Math.sin(t * 14.3 + 1) + shake * 0.22 * Math.sin(t * 21));
  return (
    <group position={pos} rotation={[0, rot, 0]} scale={s}>
      <mesh geometry={body} castShadow receiveShadow>{mud}</mesh>
      <mesh geometry={spout} castShadow receiveShadow>{mud}</mesh>
      <mesh position={[-0.33, 0.15, 0]} castShadow><torusGeometry args={[0.1, 0.03, 16, 36]} />{mud}</mesh>
      <mesh position={[0, 0.222, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.2, 0.009, 10, 48]} />{mud}</mesh>
      <mesh geometry={hole} position={[0.572, 0.243, 0]} rotation={[-Math.PI / 2, 0.35, 0]}><meshStandardMaterial color="#1B0F08" roughness={0.4} /></mesh>
      <mesh position={[0.575, 0.265, 0]} rotation={[0, 0, -0.2]}><cylinderGeometry args={[0.012, 0.016, 0.07, 10]} /><meshStandardMaterial color="#120A06" emissive="#FF5A1E" emissiveIntensity={0.9 * clamp01(k * 2)} roughness={1} /></mesh>
      <Flame pos={[0.58, 0.275, 0]} size={0.5} t={t} k={k} shake={shake} />
      <Glow pos={[0.58, 0.48, 0]} size={2.6 * s * mix(0.5, 1, k)} color="#FF9A3C" k={0.34 * alive * glow} />
      {light > 0 && <pointLight position={[0.58, 0.62, 0]} color="#FFA552" intensity={light * Math.max(0, alive)} distance={reach} decay={1.6} castShadow={shadow} shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-bias={-0.002} shadow-normalBias={0.03} />}
    </group>
  );
}

// ---------------------------------------------------------------- shield, book, bowl

/** The front of the shield, uv from edge to edge (for a picture that is seen in its metal) */
export function shieldShape(lift = 0) {
  const g = new THREE.LatheGeometry(two([[0.0005, 0.2], [0.05, 0.198], [0.1, 0.18], [0.145, 0.14], [0.17, 0.1], [0.2, 0.092], [0.215, 0.105], [0.232, 0.105], [0.247, 0.088], [0.45, 0.07], [0.6, 0.052], [0.612, 0.064], [0.632, 0.064], [0.645, 0.044], [0.84, 0.008], [0.86, 0.03], [0.9, 0.044], [0.96, 0.04], [0.99, 0.018], [1, -0.012], ...(lift ? [] : [[0.985, -0.035], [0.9, -0.035], [0.5, 0.02], [0.0005, 0.05]] as [number, number][])]), 128);
  g.rotateX(Math.PI / 2);
  const [p, uv] = [g.attributes.position, g.attributes.uv];
  for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / 2 + 0.5, p.getY(i) / 2 + 0.5); p.setZ(i, p.getZ(i) + lift); }
  return g;
}

/** The soft shadow of a standing man on a wall (a texture, 256 x 640); arms 0 hanging .. 1 raised */
export const manShadow = (arms = 0, wide = 0, color = "#1A0E07") => { const x = canvasTexture(256, 640, (g) => {
  g.clearRect(0, 0, 256, 640);
  g.filter = "blur(6px)";
  g.fillStyle = g.strokeStyle = color;
  g.lineCap = "round";
  g.beginPath();
  g.ellipse(128, 92, 34, 42, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(92, 96);
  g.bezierCurveTo(88, 130, 74 - wide * 12, 140, 66 - wide * 12, 172);
  g.lineTo(58, 636); g.lineTo(198, 636); g.lineTo(190 + wide * 12, 172);
  g.bezierCurveTo(182 + wide * 12, 140, 168, 130, 164, 96);
  g.fill();
  g.lineWidth = 34;
  for (const q of [-1, 1]) { g.beginPath(); g.moveTo(128 + q * 54, 176); g.quadraticCurveTo(128 + q * mix(78, 92, arms), mix(280, 150, arms), 128 + q * mix(66, 84, arms), mix(380, 34, arms)); g.stroke(); }
}); x.wrapS = x.wrapT = THREE.ClampToEdgeWrapping; return x; };

/** A round bronze shield, radius 1 at s = 1, its face to +z. dull 0 polished .. 1 dark and dead */
export function Shield({ pos, rot = [0, 0, 0], s = 1, dull = 0, children }: { pos: V3; rot?: V3; s?: number; dull?: number; children?: React.ReactNode }) {
  const [disc, skin] = useMemo(() => {
    const g = shieldShape();
    const map = canvasTexture(1024, 1024, (c) => {
      c.fillStyle = "#C28A4A";
      c.fillRect(0, 0, 1024, 1024);
      soft(c, "br", 1024, 1024, 260, ["96,58,28", "236,186,116", "70,84,66"], [16, 110], 0.16);
      c.translate(512, 512);
      for (let i = 0; i < 24; i++) { // petals between the two rings, cut into the metal
        c.save();
        c.rotate((i / 24) * Math.PI * 2);
        c.strokeStyle = "rgba(58,32,14,.62)";
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(0, -135);
        c.quadraticCurveTo(44, -220, 0, -303);
        c.quadraticCurveTo(-44, -220, 0, -135);
        c.stroke();
        c.strokeStyle = "rgba(255,220,160,.3)";
        c.lineWidth = 1.6;
        c.stroke();
        c.beginPath();
        c.strokeStyle = "rgba(58,32,14,.55)";
        c.lineWidth = 3;
        c.arc(0, -378, 26, 0, 7);
        c.stroke();
        c.restore();
      }
      for (let i = 0; i < 340; i++) { // old scratches
        const [a, r, w] = [rnd(`ca${i}`, 0, 6.3), rnd(`cr${i}`, 40, 480), rnd(`cw${i}`, 8, 70)];
        const d = rnd(`cd${i}`, 0, 6.3);
        c.strokeStyle = i % 2 ? "rgba(255,228,178,.26)" : "rgba(52,28,12,.3)";
        c.lineWidth = rnd(`cl${i}`, 0.6, 2.2);
        c.beginPath();
        c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        c.lineTo(Math.cos(a) * r + Math.cos(d) * w, Math.sin(a) * r + Math.sin(d) * w);
        c.stroke();
      }
    });
    return [g, map];
  }, []);
  const color = useMemo(() => new THREE.Color("#F0D2A0").lerp(new THREE.Color("#55493C"), dull), [dull]);
  return (
    <group position={pos} rotation={rot} scale={s}>
      <mesh geometry={disc} castShadow receiveShadow><meshStandardMaterial map={skin} color={color} metalness={mix(0.82, 0.35, dull)} roughness={mix(0.34, 0.85, dull)} envMapIntensity={mix(1.7, 0.35, dull)} side={THREE.DoubleSide} /></mesh>
      <Many count={20} place={(i, o) => { const a = (i / 20) * Math.PI * 2; o.position.set(Math.cos(a) * 0.93, Math.sin(a) * 0.93, 0.045); }}><sphereGeometry args={[0.022, 14, 10]} /><meshStandardMaterial color={color} metalness={0.85} roughness={mix(0.45, 0.8, dull)} envMapIntensity={mix(0.9, 0.3, dull)} /></Many>
      {children}
    </group>
  );
}

const pages = () => canvasTexture(512, 768, (g) => {
  g.fillStyle = "#EADBB8";
  g.fillRect(0, 0, 512, 768);
  soft(g, "pg", 512, 768, 90, ["150,110,62", "255,244,216"], [30, 160], 0.1);
  g.strokeStyle = "#8C5A2B";
  g.lineWidth = 7;
  g.strokeRect(46, 50, 420, 668);
  g.strokeStyle = "#3F5F6B";
  g.lineWidth = 2.5;
  g.strokeRect(59, 63, 394, 642);
  g.lineCap = "round";
  for (let y = 0; y < 13; y++) { // lines of a pen, too small to be read
    let x = 440;
    let n = 0;
    while (x > 84) {
      const w = rnd(`lw${y}_${n}`, 12, 44), base = 104 + y * 47;
      g.strokeStyle = "rgba(48,30,18,.82)";
      g.lineWidth = rnd(`lt${y}_${n}`, 2.4, 4.6);
      g.beginPath();
      g.moveTo(x, base);
      g.quadraticCurveTo(x - w * 0.5, base + rnd(`lc${y}_${n}`, -3, 13), x - w, base - rnd(`le${y}_${n}`, -1, 5));
      g.stroke();
      if (n % 2) { g.beginPath(); g.moveTo(x - w * 0.4, base); g.lineTo(x - w * 0.4 + 2, base - rnd(`lh${y}_${n}`, 9, 20)); g.stroke(); }
      x -= w + rnd(`lg${y}_${n}`, 5, 13);
      n++;
    }
  }
});

/** An open old book on a folding stand of carved wood; about 1 wide at s = 1, the reader sits at +z. open 0 folded .. 1 open */
export function BookStand({ pos, rot = 0, s = 1, open = 1, dust = 0 }: { pos: V3; rot?: number; s?: number; open?: number; dust?: number }) {
  const [board, block, leaf, grain, ink] = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.3, -0.36);
    shape.lineTo(-0.2, -0.36);
    shape.quadraticCurveTo(-0.16, -0.2, 0, -0.2);
    shape.quadraticCurveTo(0.16, -0.2, 0.2, -0.36);
    shape.lineTo(0.3, -0.36);
    shape.lineTo(0.3, 0.42);
    shape.quadraticCurveTo(0.3, 0.52, 0.18, 0.52);
    shape.lineTo(0.05, 0.52);
    shape.quadraticCurveTo(0, 0.6, -0.05, 0.52);
    shape.lineTo(-0.18, 0.52);
    shape.quadraticCurveTo(-0.3, 0.52, -0.3, 0.42);
    shape.closePath();
    for (const [x, y, r] of [[0, -0.1, 0.045], [-0.17, -0.12, 0.035], [0.17, -0.12, 0.035]]) { const h = new THREE.Path(); for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI * 2; if (i) h.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.4); else h.moveTo(x + r, y); } shape.holes.push(h); }
    const plank = new THREE.ExtrudeGeometry(shape, { depth: 0.032, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3, curveSegments: 24 });
    plank.translate(0, 0, -0.016);
    plank.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))); // its length runs up the slope
    const curve = (a: number) => 0.075 * Math.sin(Math.min(1, a * 1.15 + 0.02) * Math.PI * 0.8) ** 0.8;
    const side = new THREE.Shape();
    side.moveTo(0, 0);
    for (let i = 0; i <= 24; i++) side.lineTo((i / 24) * 0.4, 0.012 + curve(i / 24));
    side.lineTo(0.4, 0);
    side.closePath();
    const paper = new THREE.ExtrudeGeometry(side, { depth: 0.54, bevelEnabled: false, curveSegments: 4 });
    paper.translate(0, 0, -0.27);
    const top = new THREE.PlaneGeometry(0.4, 0.54, 40, 1);
    top.rotateX(-Math.PI / 2);
    const p = top.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = (p.getX(i) + 0.2) / 0.4; p.setXYZ(i, a * 0.4, 0.0145 + curve(a), p.getZ(i)); }
    top.computeVertexNormals();
    return [plank, paper, top, grainy(), pages()];
  }, []);
  const lay = mix(1.08, 0.5, clamp01(open)); // how steep the two halves stand
  const pale = new THREE.Color("#FFFFFF").lerp(new THREE.Color("#C9A878"), dust * 0.7);
  return (
    <group position={pos} rotation={[0, rot, 0]} scale={s}>
      {[-1, 1].map((q) => (
        <group key={q} position={[0, 0.36 * Math.sin(lay) + 0.03, 0]} rotation={[0, q > 0 ? 0 : Math.PI, 0]}>
          <group rotation={[0, 0, lay]}>
            <mesh geometry={board} castShadow receiveShadow><meshStandardMaterial map={grain} color="#C98D58" roughness={0.6} /></mesh>
            <mesh position={[0.235, 0.032, 0]} castShadow receiveShadow><boxGeometry args={[0.44, 0.018, 0.58]} /><meshStandardMaterial color="#5B2A1A" roughness={0.6} /></mesh>
            <mesh geometry={block} position={[0.012, 0.042, 0]} castShadow receiveShadow><meshStandardMaterial color="#D9C59A" roughness={0.95} /></mesh>
            <mesh geometry={leaf} position={[0.012, 0.043, 0]} receiveShadow><meshStandardMaterial map={ink} color={pale} roughness={0.95} side={THREE.DoubleSide} /></mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

/** One old silver coin, radius 1 at size 1, lying flat */
export function coinShape() {
  const rim = new THREE.TorusGeometry(0.93, 0.07, 10, 40).rotateX(Math.PI / 2);
  const disc = new THREE.CylinderGeometry(0.97, 0.97, 0.11, 40);
  const inner = new THREE.TorusGeometry(0.6, 0.035, 8, 32).rotateX(Math.PI / 2).translate(0, 0.05, 0);
  const under = new THREE.TorusGeometry(0.6, 0.035, 8, 32).rotateX(Math.PI / 2).translate(0, -0.05, 0);
  return mergeGeometries([rim, disc, inner, under])!;
}
export function Coins({ count, place, color = "#D8D2C4" }: { count: number; place: (i: number, o: THREE.Object3D) => void; color?: string }) {
  const shape = useMemo(() => coinShape(), []);
  return <Many count={count} place={place} tint={(i, c) => c.set(["#FFFFFF", "#E4DAC4", "#CFC7B6"][i % 3])}><primitive object={shape} attach="geometry" /><meshStandardMaterial color={color} metalness={0.85} roughness={0.36} envMapIntensity={1.5} /></Many>;
}

/** A round clay bowl, radius 1 at s = 1. fill 0..1 = coins in it */
export function Bowl({ pos, s = 1, fill = 0, tone = "#AE8A70", id = "b", dull = 0 }: { pos: V3; s?: number; fill?: number; tone?: string; id?: string; dull?: number }) {
  const [shell, skin] = useMemo(() => [new THREE.LatheGeometry(two([[0.001, 0], [0.42, 0], [0.45, 0.03], [0.43, 0.07], [0.62, 0.16], [0.83, 0.36], [0.95, 0.58], [1, 0.74], [0.995, 0.775], [0.96, 0.78], [0.935, 0.74], [0.88, 0.58], [0.76, 0.38], [0.55, 0.2], [0.001, 0.13]]), 72), clay([2, 1])], []);
  const n = Math.round(fill * 90);
  return (
    <group position={pos} scale={s}>
      <mesh geometry={shell} castShadow receiveShadow><meshStandardMaterial map={skin} color={tone} roughness={0.85} side={THREE.DoubleSide} /></mesh>
      {n > 0 && <Coins count={n} color={dull ? "#8E8779" : "#D8D2C4"} place={(i, o) => {
        const layer = i / 90, r = mix(0.36, 0.7, Math.min(1, layer * 1.5)) * Math.sqrt(rnd(`${id}r${i}`)), a = i * 2.4 + rnd(`${id}a${i}`);
        o.position.set(Math.cos(a) * r, 0.2 + layer * 0.46 + (0.7 - r) * 0.16 * layer, Math.sin(a) * r);
        o.rotation.set(rnd(`${id}u${i}`, -0.42, 0.42), a, rnd(`${id}v${i}`, -0.42, 0.42));
        o.scale.setScalar(0.175);
      }} />}
    </group>
  );
}

// ---------------------------------------------------------------- old houses

/** A box whose clay has the same grain on every side */
function block(w: number, h: number, d: number, shift = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const [p, n, uv] = [g.attributes.position, g.attributes.normal, g.attributes.uv];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, z / 2.6 + shift, y / 2.6); else if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x / 2.6 + shift, z / 2.6); else uv.setXY(i, x / 2.6 + shift, y / 2.6);
  }
  return g;
}
/** A house of clay with a flat roof. size = [wide, high, deep]; its door looks to +z. ajar 0..1 opens the door, warm = light inside */
export function ClayHouse({ pos, size, rot = 0, door = true, windows = 1, ajar = 0, warm = 0, tone = "#E2C49A", id = "h", x = 0 }: { pos: V3; size: V3; rot?: number; door?: boolean; windows?: number; ajar?: number; warm?: number; tone?: string; id?: string; x?: number }) {
  const [w, h, d] = size;
  const [skin, grain, body, rims] = useMemo(() => {
    const shift = rnd(`${id}u`);
    return [clay(), grainy(), block(w, h, d, shift), [block(w, 0.4, 0.2, shift), block(0.2, 0.4, d - 0.4, shift)]] as const;
  }, [w, h, d, id]);
  const wall = <meshStandardMaterial map={skin} color={tone} roughness={1} envMapIntensity={0.4} />;
  const beams = Math.max(2, Math.round(w / 0.75));
  return (
    <group position={pos} rotation={[0, rot, 0]}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow><primitive object={body} attach="geometry" />{wall}</mesh>
      {(door || windows > 0) && [[0, d / 2 - 0.1], [0, -d / 2 + 0.1], [w / 2 - 0.1, 0], [-w / 2 + 0.1, 0]].map(([a, b], i) => <mesh key={i} position={[a, h + 0.2, b]} castShadow receiveShadow><primitive object={rims[i < 2 ? 0 : 1]} attach="geometry" />{wall}</mesh>)}
      {(door || windows > 0) && Array.from({ length: beams }, (_, i) => <mesh key={i} position={[(i + 0.5) / beams * w - w / 2, h - 0.28, d / 2 + 0.12]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.055, 0.06, 0.34, 12]} /><meshStandardMaterial map={grain} color="#9A6B44" roughness={0.9} /></mesh>)}
      {door && (
        <group position={[x, 0, d / 2]}>
          <mesh position={[0, 0.98, 0.006]}><planeGeometry args={[0.94, 1.96]} /><meshStandardMaterial color="#120B07" emissive="#FFA04A" emissiveIntensity={warm * 1.1} roughness={1} /></mesh>
          {[-0.54, 0.54].map((q) => <mesh key={q} position={[q, 1.0, 0.03]} castShadow><boxGeometry args={[0.13, 2.02, 0.14]} /><meshStandardMaterial map={grain} color="#8A5C38" roughness={0.85} /></mesh>)}
          <mesh position={[0, 2.06, 0.03]} castShadow><boxGeometry args={[1.32, 0.15, 0.16]} /><meshStandardMaterial map={grain} color="#8A5C38" roughness={0.85} /></mesh>
          <group position={[-0.47, 0, 0.03]} rotation={[0, ajar * 1.0, 0]}>
            {[0, 1, 2, 3].map((i) => <mesh key={i} position={[0.118 + i * 0.235, 0.98, 0]} castShadow receiveShadow><boxGeometry args={[0.228, 1.94, 0.045]} /><meshStandardMaterial map={grain} color={["#B07A4C", "#A06C42", "#B8845A", "#A87348"][i]} roughness={0.85} /></mesh>)}
            {[0.45, 1.5].map((y) => <mesh key={y} position={[0.47, y, 0.03]} castShadow><boxGeometry args={[0.9, 0.11, 0.03]} /><meshStandardMaterial map={grain} color="#8A5C38" roughness={0.85} /></mesh>)}
            <mesh position={[0.82, 1.02, 0.05]} rotation={[0, 0, 0]}><torusGeometry args={[0.05, 0.011, 10, 24]} /><meshStandardMaterial color="#3B322B" metalness={0.7} roughness={0.5} /></mesh>
          </group>
          <mesh position={[0, 0.05, 0.22]} castShadow receiveShadow><boxGeometry args={[1.35, 0.1, 0.42]} /><meshStandardMaterial map={skin} color="#C9B08C" roughness={1} /></mesh>
        </group>
      )}
      {Array.from({ length: windows }, (_, i) => {
        const at = w * (0.5 - (i + 0.62) / (windows + 0.4)) + (door ? w * 0.08 : 0);
        if (door && Math.abs(at - x) < 0.95) return null;
        return <group key={`${id}${i}`} position={[at, h * 0.62, d / 2]}><mesh position={[0, 0, 0.006]}><planeGeometry args={[0.44, 0.62]} /><meshStandardMaterial color="#17100B" roughness={1} /></mesh>{[-0.11, 0, 0.11].map((b) => <mesh key={b} position={[b, 0, 0.02]}><boxGeometry args={[0.025, 0.62, 0.03]} /><meshStandardMaterial map={grain} color="#7A5232" roughness={0.9} /></mesh>)}<mesh position={[0, 0.36, 0.03]} castShadow><boxGeometry args={[0.62, 0.09, 0.1]} /><meshStandardMaterial map={grain} color="#8A5C38" roughness={0.9} /></mesh></group>;
      })}
    </group>
  );
}

// ---------------------------------------------------------------- stone floor and water

/** A floor of old worn slabs */
export function Slabs({ size = 40, tint = "#FFFFFF", y = 0 }: { size?: number; tint?: string; y?: number }) {
  const [map, bump] = useMemo(() => {
    const draw = (relief: boolean) => canvasTexture(1024, 1024, (g) => {
      g.fillStyle = relief ? "#303030" : "#5E5142";
      g.fillRect(0, 0, 1024, 1024);
      for (let row = 0; row < 8; row++) {
        let x = -rnd(`fo${row}`, 0, 120), n = 0;
        const first = x;
        while (x < first + 1024) {
          let w = rnd(`fw${row}_${n}`, 120, 230);
          if (first + 1024 - x - w < 90) w = first + 1024 - x;
          for (const dx of [0, 1024]) {
            const v = rnd(`fv${row}_${n}`, 0.86, 1.08), gap = 4;
            g.fillStyle = relief ? `rgb(${170 * v},${170 * v},${170 * v})` : `rgb(${172 * v},${150 * v},${122 * v})`;
            g.beginPath();
            g.roundRect(x + dx + gap, row * 128 + gap, w - gap * 2, 128 - gap * 2, 13);
            g.fill();
          }
          x += w;
          n++;
        }
      }
      soft(g, relief ? "fr" : "fl", 1024, 1024, 360, relief ? ["90,90,90", "215,215,215"] : ["88,66,44", "214,192,158", "120,104,84"], [8, 70], relief ? 0.2 : 0.14);
    }, [size / 4.4, size / 4.4]);
    const rough = draw(true);
    rough.colorSpace = THREE.NoColorSpace;
    return [draw(false), rough];
  }, [size]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow><planeGeometry args={[size, size]} /><meshStandardMaterial map={map} bumpMap={bump} bumpScale={2.2} color={tint} roughness={0.88} envMapIntensity={0.5} /></mesh>;
}

const WATER_FRAG = `uniform float grow; uniform float t; uniform vec3 flame; uniform float fire; uniform float high; uniform vec3 sky; varying vec3 w; varying vec2 q;
float n(vec2 p){ return sin(p.x*3.1+sin(p.y*2.3)*1.4)*.5+sin(p.y*4.7+p.x*2.1+1.3)*.3+sin(p.x*9.+p.y*7.)*.1; }
void main(){ float edge = grow - length(q * vec2(1., 1.45)) * (1. + .3 * n(q * 2.2)); if (edge < 0.) discard;
 float a = smoothstep(0., .05, edge); vec3 v = normalize(w - cameraPosition);
 vec2 s = vec2(sin(w.x*38.+t*1.9)+sin(w.z*31.-t*1.5), cos(w.z*34.+t*1.7)+sin(w.x*27.+t*1.2)) * .006 + (1. - a) * normalize(q + 1e-4) * .35;
 vec3 r = reflect(v, normalize(vec3(s.x, 1., s.y))); vec2 d = normalize(r.xz + 1e-5); float along = dot(flame.xz - w.xz, d); float off = length(flame.xz - w.xz - d * along);
 float y = w.y + r.y / max(length(r.xz), 1e-3) * along; float u = (y - flame.y) / high; float wide = high * .2 * (1.15 - .8 * clamp(u, 0., 1.));
 float hit = along > 0. ? exp(-pow(off / wide, 2.)) * smoothstep(-.1, .15, u) * smoothstep(1.15, .8, u) : 0.; float halo = along > 0. ? exp(-(off * off + pow(y - flame.y - high * .5, 2.)) / (high * high * 2.2)) : 0.;
 float fres = .06 + .94 * pow(1. - max(r.y, 0.), 4.); vec3 c = sky * fres + fire * (vec3(1.5,.86,.36) * hit + vec3(.55,.24,.07) * halo) ; 
 gl_FragColor = vec4(c, a * clamp(.5 + fres * .4 + (hit + halo * .4) * fire, 0., 1.)); }`;
/** Water that runs out over a floor. grow = how far it has run (in metres); the flame at `flame` (its foot, `high` tall) is mirrored in it */
export function Spill({ pos, grow, t, flame, high = 0.2, fire = 1, sky = "#6B7290", turn = 0 }: { pos: V3; grow: number; t: number; flame: V3; high?: number; fire?: number; sky?: string; turn?: number }) {
  const ref = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ grow: { value: 0 }, t: { value: 0 }, flame: { value: new THREE.Vector3() }, fire: { value: 1 }, high: { value: 0.2 }, sky: { value: new THREE.Color() } }), []);
  useLayoutEffect(() => {
    const u = ref.current?.uniforms;
    if (!u) return;
    u.grow.value = grow; u.t.value = t; u.flame.value.set(...flame); u.fire.value = fire; u.high.value = high; u.sky.value.set(sky);
  });
  if (grow <= 0.001) return null;
  return <mesh position={pos} rotation={[0, turn, 0]} renderOrder={2}><planeGeometry args={[8, 8]} onUpdate={(g) => { if (!g.userData.flat) { g.rotateX(-Math.PI / 2); g.userData.flat = true; } }} /><shaderMaterial ref={ref} uniforms={uniforms} transparent depthWrite={false} vertexShader="varying vec3 w; varying vec2 q; void main(){ q = position.xz; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }" fragmentShader={WATER_FRAG} /></mesh>;
}

/** A clay cup, 1 high at s = 1; tip 0 upright .. 1 lying on its side (towards +x) */
export function Cup({ pos, s = 1, tip = 0, tone = "#A8866C" }: { pos: V3; s?: number; tip?: number; tone?: string }) {
  const [shell, skin] = useMemo(() => [new THREE.LatheGeometry(two([[0.001, 0], [0.27, 0], [0.29, 0.03], [0.33, 0.3], [0.38, 0.62], [0.4, 0.96], [0.385, 1], [0.36, 0.97], [0.34, 0.6], [0.28, 0.12], [0.001, 0.08]]), 56), clay([1, 1])], []);
  return <group position={[pos[0] + 0.28 * s, pos[1], pos[2]]} rotation={[0, 0, -tip * 1.46]} scale={s}><mesh geometry={shell} position={[-0.28, 0, 0]} castShadow receiveShadow><meshStandardMaterial map={skin} color={tone} roughness={0.8} side={THREE.DoubleSide} /></mesh></group>;
}
