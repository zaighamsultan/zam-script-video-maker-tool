// Wide places under the open sky for scenes written for one sentence: a plain with a road, standing stones, cracks with light in them, a great city.
// Everything follows from t; nothing here uses a clock or a random number.
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTexture } from "./heritage";
import { Many, clamp01, mix, rnd, type V3 } from "./kit";

const speckle = (id: string, base: string, colors: string[], count: number, size: number, repeat: [number, number], px = 512) => canvasTexture(px, px, (g) => {
  g.fillStyle = base;
  g.fillRect(0, 0, px, px);
  for (let i = 0; i < count; i++) {
    const [x, y, r] = [rnd(`${id}x${i}`, 0, px), rnd(`${id}y${i}`, 0, px), rnd(`${id}r${i}`, 0.3, 1) ** 3 * size + 0.5];
    g.globalAlpha = rnd(`${id}a${i}`, 0.05, 0.3);
    g.fillStyle = colors[i % colors.length];
    for (const dx of [0, px, -px]) for (const dy of [0, px, -px]) { // over the edge as well: no seams
      if (x + dx < -r || x + dx > px + r || y + dy < -r || y + dy > px + r) continue;
      g.beginPath();
      g.arc(x + dx, y + dy, r, 0, 7);
      g.fill();
    }
  }
}, repeat);

/** Dark weathered stone */
export const stoneSkin = (repeat: [number, number] = [1, 1]) => speckle("st", "#6A6660", ["#3A3733", "#8E877B", "#4C4842", "#A59B8A", "#5C6150"], 2600, 26, repeat);

/** A standing stone, worn, narrower at the top: 1 wide, 1 high (stands on y = 0), 1 deep */
export function menhir(id = "m", fine = 1) {
  const g = new THREE.BoxGeometry(1, 1, 1, 7 * fine, 14 * fine, 5 * fine);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const y = v.y + 0.5;
    const key = `${id}${v.x.toFixed(2)}${v.y.toFixed(2)}${v.z.toFixed(2)}`;
    const round = Math.max(0, y - 0.8) / 0.2;
    const thin = mix(1, 0.74, y) * (1 - 0.24 * round * round);
    const corner = Math.abs(v.x) > 0.49 && Math.abs(v.z) > 0.49 ? 0.93 : 1;
    p.setXYZ(i, v.x * thin * corner + rnd(`${key}a`, -0.022, 0.022) / fine ** 0.9 + 0.03 * Math.sin(y * 5), y - 0.05 * round * (v.x * 2) ** 2 + rnd(`${key}b`, -0.01, 0.01) * (y > 0.02 ? 1 : 0), v.z * thin * corner + rnd(`${key}c`, -0.03, 0.03) / fine ** 0.6);
  }
  g.computeVertexNormals();
  return g;
}

/** A wide plain with a trodden road along z through x = 0. squeeze 1..0 pulls everything that grows on it towards z = 0 (the way gets shorter) */
export function Land({ half = 1.9, squeeze = 1, tufts = 900, deep = 70, from = 18, tint = "#FFFFFF" }: { half?: number; squeeze?: number; tufts?: number; deep?: number; from?: number; tint?: string }) {
  const [earth, way, ground, blade, rock] = useMemo(() => {
    const plain = new THREE.PlaneGeometry(900, 900, 150, 150);
    plain.rotateX(-Math.PI / 2);
    const p = plain.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      const off = clamp01((Math.abs(x) - 82) / 70);
      p.setY(i, off * (3 + 3 * Math.sin(x * 0.043 + Math.sin(z * 0.021) * 2) + 2.2 * Math.sin(z * 0.05 + x * 0.02)));
    }
    plain.computeVertexNormals();
    const road = canvasTexture(256, 256, (g) => {
      const image = g.createImageData(256, 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const edge = Math.min(x, 255 - x) / 255 + 0.045 * Math.sin(y * 0.0982) + 0.03 * Math.sin(y * 0.245 + 1);
        const [i, n] = [(y * 256 + x) * 4, rnd(`w${x}_${y}`)];
        image.data.set([178 + n * 34, 146 + n * 30, 108 + n * 26, 255 * clamp01((edge - 0.09) / 0.2) * (0.72 + 0.28 * n)], i);
      }
      g.putImageData(image, 0, 0);
    }, [1, 90]);
    const grass = mergeGeometries([0, 1, 2, 3, 4].map((i) => new THREE.ConeGeometry(0.018, rnd(`gh${i}`, 0.2, 0.42), 3).translate(0, 0.14, 0).rotateZ(rnd(`gz${i}`, -0.5, 0.5)).rotateY(i * 1.3)))!;
    return [speckle("ea", "#8C7350", ["#6B5A38", "#A98E60", "#5F6238", "#7D7A45", "#B89B70"], 5200, 11, [120, 120]), road, plain, grass, new THREE.DodecahedronGeometry(0.16, 0)];
  }, []);
  const spot = (id: string, i: number): V3 => {
    const side = i % 2 ? 1 : -1;
    return [side * (half * 0.82 + rnd(`${id}x${i}`) ** 2.2 * 26), 0, (from - rnd(`${id}z${i}`) * deep) * squeeze];
  };
  return (
    <group>
      <mesh geometry={ground} receiveShadow><meshStandardMaterial map={earth} color={tint} roughness={1} envMapIntensity={0.5} /></mesh>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[half * 2, 860]} /><meshStandardMaterial map={way} color={tint} transparent roughness={1} depthWrite={false} /></mesh>
      <Many count={tufts} shadow={tufts < 1500} place={(i, o) => { o.position.set(...spot("tu", i)); o.rotation.set(0, i * 1.7, 0); o.scale.setScalar(rnd(`ts${i}`, 0.7, 1.9)); }} tint={(i, c) => c.set(["#8E8B4A", "#6F7A3A", "#B09A58", "#7F8442"][i % 4])}>
        <primitive object={blade} attach="geometry" /><meshStandardMaterial roughness={1} side={THREE.DoubleSide} />
      </Many>
      <Many count={260} place={(i, o) => { const [x, , z] = spot("ro", i); o.position.set(x, 0.02, z); o.rotation.set(i, i * 2, i * 3); o.scale.set(rnd(`ra${i}`, 0.3, 1.6), rnd(`rb${i}`, 0.3, 0.9), rnd(`rc${i}`, 0.3, 1.4)); }} tint={(i, c) => c.set(["#7A7266", "#5E584E", "#958A78"][i % 3])}>
        <primitive object={rock} attach="geometry" /><meshStandardMaterial roughness={0.95} flatShading />
      </Many>
    </group>
  );
}

/** A jagged crack from y = 0 to y = h (its middle at x = 0), with light in it. open 0..1 = how far it has run, heat = how bright */
export function Fissure({ id = "f", h, w = 0.2, open = 1, heat = 1, color = "#FFA53A", dark = "#0B0705" }: { id?: string; h: number; w?: number; open?: number; heat?: number; color?: string; dark?: string }) {
  const [rim, core] = useMemo(() => [1, 0.55].map((part) => {
    const n = 26;
    const mid = (i: number) => (rnd(`${id}${i}`, -1, 1) * 0.5 + Math.sin(i * 0.55 + 1) * 1.1) * w;
    const s = new THREE.Shape();
    const wide = (i: number) => part * w * 0.62 * (0.12 + 0.88 * Math.sin((i / n) * Math.PI)) * rnd(`${id}w${i}`, 0.6, 1.2);
    s.moveTo(mid(0), 0);
    for (let i = 1; i < n; i++) s.lineTo(mid(i) - wide(i), (i / n) * h);
    s.lineTo(mid(n), h);
    for (let i = n - 1; i > 0; i--) s.lineTo(mid(i) + wide(i), (i / n) * h);
    return new THREE.ShapeGeometry(s);
  }), [id, h, w]);
  if (open <= 0.01) return null;
  return (
    <group scale={[Math.min(1, open * 1.6), open, 1]}>
      <mesh geometry={rim}><meshBasicMaterial color={dark} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} /></mesh>
      {heat > 0.01 && <mesh geometry={core} position={[0, 0, 0.006]}><meshBasicMaterial color={new THREE.Color(color).multiplyScalar(1.9 * heat)} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-4} /></mesh>}
    </group>
  );
}

/** A leafy tree, 1.6 high, on y = 0: a trunk and a crown of many small clumps, light on top and dark below (colours in the vertices) */
function treeShape() {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, tone: (y: number, i: number) => THREE.Color) => {
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) tone(p.getY(i), i).toArray(c, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.deleteAttribute("uv");
    parts.push(g);
  };
  const [bark, low, high] = [new THREE.Color("#4A3726"), new THREE.Color("#22361A"), new THREE.Color("#7E9150")];
  paint(new THREE.CylinderGeometry(0.045, 0.075, 0.7, 7).translate(0, 0.35, 0).toNonIndexed(), () => bark);
  for (let k = 0; k < 15; k++) {
    const a = k * 2.4;
    const v = (k + 0.5) / 15;
    const r = 0.42 * Math.sin(Math.acos(1 - 2 * v)) * rnd(`tr${k}`, 0.7, 1.1);
    const g = new THREE.IcosahedronGeometry(rnd(`tq${k}`, 0.17, 0.27), 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const id = `${k}${p.getX(i).toFixed(2)}${p.getY(i).toFixed(2)}${p.getZ(i).toFixed(2)}`;
      const n = rnd(id, 0.72, 1.28);
      p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.85, p.getZ(i) * n);
    }
    g.translate(Math.cos(a) * r, 0.62 + v * 0.72, Math.sin(a) * r);
    g.computeVertexNormals();
    paint(g, (y, i) => low.clone().lerp(high, clamp01((y - 0.5) / 0.95) * 0.85 + rnd(`tc${k}${Math.floor(i / 3)}`, -0.12, 0.16)));
  }
  return mergeGeometries(parts)!;
}

const facade = (id: string, wall: string, rows: number, cols: number) => canvasTexture(32 * cols, 32 * rows, (g) => {
  g.fillStyle = wall;
  g.fillRect(0, 0, 32 * cols, 32 * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const n = rnd(`${id}${x}_${y}`);
    g.fillStyle = n > 0.82 ? "#FFD892" : n > 0.4 ? "#4E6372" : "#3B4B58";
    g.fillRect(x * 32 + 8, y * 32 + 7, 16, 19);
    g.fillStyle = "rgba(255,255,255,.28)";
    g.fillRect(x * 32 + 8, y * 32 + 7, 16, 3);
    g.fillStyle = "rgba(60,40,20,.25)";
    g.fillRect(x * 32, y * 32 + 29, 32, 3);
  }
}, [1, 1]);

/** A great city of stone, glass and trees around [0, 0, 0]; radius about 60, towers in the middle up to 34 high. Lay it on the ground with a group. */
export function City({ t, radius = 60, low = false }: { t: number; radius?: number; low?: boolean }) {
  const tree = useMemo(() => treeShape(), []);
  const skins = useMemo(() => [facade("fa", "#D9C6A4", 5, 6), facade("fb", "#E6DCC8", 11, 6), facade("fc", "#B9C4C8", 24, 6)], []);
  const town = useMemo(() => {
    const kinds: { x: number; z: number; w: number; d: number; h: number; n: number }[][] = [[], [], []];
    const trees: V3[] = [];
    const [BLOCK, half] = [7.2, Math.ceil(radius / 7.2)];
    for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) {
      const [cx, cz] = [i * BLOCK, j * BLOCK];
      const far = Math.hypot(cx, cz) / radius;
      const river = Math.abs(cx - 17 - 7 * Math.sin(cz * 0.07)) < 5.2;
      if (far > 1 || river || (!i && !j)) continue;
      const park = rnd(`pk${i}_${j}`) > 0.87;
      if (park) { for (let k = 0; k < 16; k++) trees.push([cx + rnd(`px${i}${j}${k}`, -2.6, 2.6), rnd(`ps${i}${j}${k}`, 0.7, 1.3), cz + rnd(`pz${i}${j}${k}`, -2.6, 2.6)]); continue; }
      for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const id = `${i}_${j}_${qx}${qz}`;
        const tall = (far * radius < 11 ? 0.16 : 1) * Math.exp(-far * far * 5) * rnd(`h${id}`, 0.35, 1) ** 1.4;
        const h = 1.8 + rnd(`l${id}`, 0, 2.8) + tall * 27;
        kinds[h < 5.5 ? 0 : h < 13 ? 1 : 2].push({ x: cx + qx * 1.45, z: cz + qz * 1.45, w: rnd(`w${id}`, 1.9, 2.6), d: rnd(`d${id}`, 1.9, 2.6), h, n: rnd(`c${id}`) });
      }
      for (let k = 0; k < 6; k++) trees.push([cx + (k % 2 ? 3.15 : -3.15), rnd(`ts${i}${j}${k}`, 0.45, 0.8), cz + (k - 2.5) * 1.1]);
    }
    for (let k = 0; k < 700; k++) { // woods and gardens around the town
      const [a, r] = [rnd(`wa${k}`, 0, 6.283), radius * (1.02 + 0.5 * rnd(`wr${k}`) ** 1.6)];
      if (Math.abs(Math.cos(a) * r) > 4) trees.push([Math.cos(a) * r, rnd(`wt${k}`, 0.8, 1.9), Math.sin(a) * r]);
    }
    return { kinds, trees, all: kinds.flat() };
  }, [radius]);
  const water = useMemo(() => {
    const s = new THREE.PlaneGeometry(8.6, radius * 2, 1, 60);
    s.rotateX(-Math.PI / 2);
    const p = s.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 17 + 7 * Math.sin(p.getZ(i) * 0.07));
    return s;
  }, [radius]);
  const WALLS = ["#D8CBB4", "#C9AE88", "#B89469", "#AEBCC4", "#CDBB9C"];
  const fields = useMemo(() => canvasTexture(512, 512, (g) => {
    const s = g.createRadialGradient(256, 256, 90, 256, 256, 256);
    s.addColorStop(0, "rgba(98,112,58,1)");
    s.addColorStop(0.62, "rgba(104,116,62,.95)");
    s.addColorStop(1, "rgba(128,118,72,0)");
    g.fillStyle = s;
    g.fillRect(0, 0, 512, 512);
    g.globalCompositeOperation = "source-atop";
    for (let i = 0; i < 340; i++) {
      g.globalAlpha = 0.35;
      g.fillStyle = ["#5B6E33", "#8D8B4A", "#46602F", "#A08F52"][i % 4];
      g.save();
      g.translate(rnd(`fx${i}`, 0, 512), rnd(`fz${i}`, 0, 512));
      g.rotate(0.4);
      g.fillRect(0, 0, rnd(`fw${i}`, 8, 34), rnd(`fh${i}`, 6, 22));
      g.restore();
    }
  }, [1, 1]), []);
  return (
    <group>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[radius * 3.5, radius * 3.5]} /><meshStandardMaterial map={fields} transparent roughness={1} depthWrite={false} /></mesh>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[radius * 1.03, 80]} /><meshStandardMaterial color="#8C8272" roughness={0.95} /></mesh>
      <mesh geometry={water} position={[0, 0.09, 0]}><meshStandardMaterial color="#2B4C5A" roughness={0.16} metalness={0.3} envMapIntensity={1.6} /></mesh>
      {town.kinds.map((list, n) => (
        <Many key={n} count={list.length} place={(i, o) => { const b = list[i]; o.position.set(b.x, b.h / 2, b.z); o.scale.set(b.w, b.h, b.d); }} tint={(i, c) => c.set(WALLS[Math.floor(list[i].n * 5)])}>
          <boxGeometry args={[1, 1, 1]} /><meshStandardMaterial map={skins[n]} roughness={n > 1 ? 0.5 : 0.8} metalness={n > 1 ? 0.15 : 0} envMapIntensity={0.7} />
        </Many>
      ))}
      {/* roofs: tiles, gardens, terraces; the towers step back towards the top */}
      <Many count={town.all.length} place={(i, o) => { const b = town.all[i]; o.position.set(b.x, b.h + 0.06, b.z); o.scale.set(b.w + 0.16, 0.16, b.d + 0.16); }} tint={(i, c) => c.set(["#74483A", "#4F5C3C", "#877A62", "#694438", "#5F5648"][Math.floor(town.all[i].n * 25) % 5])}>
        <boxGeometry args={[1, 1, 1]} /><meshStandardMaterial roughness={0.85} />
      </Many>
      <Many count={town.kinds[2].length} place={(i, o) => { const b = town.kinds[2][i]; o.position.set(b.x, b.h + 1.1, b.z); o.scale.set(b.w * 0.6, 2.2, b.d * 0.6); }} tint={(i, c) => c.set(WALLS[Math.floor(town.kinds[2][i].n * 5)])}>
        <boxGeometry args={[1, 1, 1]} /><meshStandardMaterial map={skins[0]} roughness={0.5} />
      </Many>
      {!low && <Many count={town.trees.length} place={(i, o) => { const [x, s, z] = town.trees[i]; o.position.set(x, 0.04, z); o.rotation.set(0, i, 0); o.scale.set(s, s * rnd(`te${i}`, 0.9, 1.3), s); }} tint={(i, c) => c.set(["#FFFFFF", "#D9E0C0", "#F2E6B8", "#C6D2B4"][i % 4])}>
        <primitive object={tree} attach="geometry" /><meshStandardMaterial vertexColors roughness={0.95} envMapIntensity={0.5} />
      </Many>}
      {/* the great hall in the middle, with its golden dome */}
      <mesh position={[0, 1.6, 0]} castShadow receiveShadow><cylinderGeometry args={[4.6, 5, 3.2, 48]} /><meshStandardMaterial color="#EADFC8" roughness={0.6} /></mesh>
      {Array.from({ length: 24 }, (_, i) => <mesh key={i} position={[Math.cos(i * 0.2618) * 4.9, 2.2, Math.sin(i * 0.2618) * 4.9]} castShadow><cylinderGeometry args={[0.2, 0.24, 4.4, 12]} /><meshStandardMaterial color="#F7EFDF" roughness={0.6} /></mesh>)}
      <mesh position={[0, 4.6, 0]} castShadow><cylinderGeometry args={[5.3, 5.3, 0.5, 48]} /><meshStandardMaterial color="#F3E9D4" roughness={0.6} /></mesh>
      <mesh position={[0, 6.4, 0]} castShadow><cylinderGeometry args={[3.2, 3.5, 3.4, 40]} /><meshStandardMaterial map={skins[0]} roughness={0.6} /></mesh>
      <mesh position={[0, 8.1, 0]} scale={[1, 1.15, 1]} castShadow><sphereGeometry args={[3.4, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#E0AE4A" roughness={0.24} metalness={0.95} envMapIntensity={1.6} /></mesh>
      <mesh position={[0, 12.9, 0]} castShadow><coneGeometry args={[0.3, 3, 12]} /><meshStandardMaterial color="#E9BE62" roughness={0.25} metalness={0.95} /></mesh>
      {/* life in the streets */}
      {!low && <Many count={320} shadow={false} place={(i, o) => {
        const lane = (Math.floor(rnd(`cl${i}`, -8, 8)) + 0.5) * 7.2;
        const go = ((rnd(`cp${i}`) + t * rnd(`cv${i}`, 0.012, 0.03)) % 1) * 2 - 1;
        const [x, z] = i % 2 ? [lane + 0.25, go * radius * 0.85] : [go * radius * 0.85, lane - 0.25];
        o.position.set(x, Math.hypot(x, z) < radius ? 0.2 : -5, z);
        o.scale.set(i % 2 ? 0.2 : 0.42, 0.17, i % 2 ? 0.42 : 0.2);
      }} tint={(i, c) => c.set(["#E8E4DA", "#B53D31", "#D9A93E", "#3E6E8E", "#222222"][i % 5])}>
        <boxGeometry args={[1, 1, 1]} /><meshStandardMaterial roughness={0.4} />
      </Many>}
    </group>
  );
}

/** The middle of the river at z; at = where it lies */
export const riverX = (z: number, at = 0) => at + 2.3 * Math.sin(z * 0.06) + 1.3 * Math.sin(z * 0.027 + 1);

/** How high the sand is: flat from `left` to `right` of the river, dunes with sharp crests beyond */
export function duneHeight(x: number, z: number, at = 0, left = 7, right = 14, high = 6) {
  const d = x - riverX(z, at);
  const out = clamp01((d > 0 ? d - right : -d - left) / 13);
  const crest = (u: number) => 1 - Math.abs(Math.sin(u)) ** 0.8;
  const big = crest(x * 0.075 + 1.1 * Math.sin(z * 0.035) + 0.5 * Math.sin(z * 0.09 + 2));
  const small = crest(x * 0.17 + z * 0.06 + 0.9 * Math.sin(z * 0.11 + x * 0.03));
  return out * out * (3 - 2 * out) * high * (0.1 + big * 1.35 + small * 0.4);
}

/** A desert of dunes with a flat valley along z where a river can run */
export function Dunes({ at = 0, left = 7, right = 14, high = 6, tint = "#FFFFFF" }: { at?: number; left?: number; right?: number; high?: number; tint?: string }) {
  const [ground, sand] = useMemo(() => {
    const g = new THREE.PlaneGeometry(520, 520, 400, 400);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, duneHeight(p.getX(i), p.getZ(i), at, left, right, high));
    g.computeVertexNormals();
    const skin = canvasTexture(512, 512, (c) => { // fine ripples that the wind has drawn
      const im = c.createImageData(512, 512);
      for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
        const [a, b] = [(x / 512) * Math.PI * 2, (y / 512) * Math.PI * 2];
        const wave = Math.sin(b * 26 + 1.6 * Math.sin(a * 2) + 0.8 * Math.sin(a * 5 + b)) * 7;
        const n = rnd(`sa${x}_${y}`, -9, 9) + wave + 4 * Math.sin(a * 2 + 2 * Math.sin(b * 3)) * Math.sin(b * 2 + a);
        im.data.set([214 + n, 176 + n, 122 + n * 0.8, 255], (y * 512 + x) * 4);
      }
      c.putImageData(im, 0, 0);
    }, [70, 70]);
    return [g, skin];
  }, [at, left, right, high]);
  return <mesh geometry={ground} receiveShadow castShadow><meshStandardMaterial map={sand} color={tint} roughness={1} envMapIntensity={0.45} /></mesh>;
}

/** A strip along the river. head = the z that its front has reached (it comes from far away, from -z); wide(z) = half its width */
function Strip({ at, wide, head, y, taper, children }: { at: number; wide: number; head: number; y: number; taper: number; children: React.ReactNode }) {
  const [g, rest] = useMemo(() => {
    const s = new THREE.PlaneGeometry(2, 300, 6, 400);
    s.rotateX(-Math.PI / 2);
    return [s, Float32Array.from(s.attributes.position.array)];
  }, []);
  useLayoutEffect(() => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [side, z0] = [rest[i * 3], rest[i * 3 + 2]];
      const z = Math.min(z0, head);
      const grown = Math.sqrt(clamp01((head - z) / taper));
      const w = wide * (1 + 0.14 * Math.sin(z * 0.21 + side) + 0.08 * Math.sin(z * 0.53 + side * 2)) * grown;
      p.setXYZ(i, riverX(z, at) + side * w, z0 > head ? -0.6 : y, z);
    }
    p.needsUpdate = true;
  });
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
  return <mesh geometry={g} receiveShadow>{children}</mesh>;
}

/** A river in the valley of <Dunes at={at}>, green on both banks. head = how far the water has come (z), 200 = everywhere */
export function River({ t, at = 0, half = 4, head = 200, green = 3.2 }: { t: number; at?: number; half?: number; head?: number; green?: number }) {
  const [water, bank] = useMemo(() => [
    canvasTexture(256, 256, (g) => {
      const im = g.createImageData(256, 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const [a, b] = [(x / 256) * Math.PI * 2, (y / 256) * Math.PI * 2];
        const cross = (p: number, q: number, w: number) => Math.sin(a * p + b * q + w * Math.sin(a * 2 - b * 3) + 1.3 * Math.sin(b * 2 + a));
        const n = 5 * cross(9, 14, 1.2) * cross(-7, 19, 0.9) + 4 * cross(13, 31, 1.5) * cross(-17, 23, 1) + 7 * cross(1, 2, 2) + rnd(`wa${x}_${y}`, -3, 3);
        const deep = 24 * Math.sin((x / 255) * Math.PI);
        im.data.set([70 - deep + n, 118 - deep * 0.55 + n, 124 - deep * 0.2 + n, 255], (y * 256 + x) * 4);
      }
      g.putImageData(im, 0, 0);
    }, [1, 26]),
    canvasTexture(256, 256, (g) => {
      const im = g.createImageData(256, 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const edge = Math.min(x, 255 - x) / 255 + 0.03 * Math.sin(y * 0.0982 * 2) + 0.02 * Math.sin(y * 0.245 + 1);
        const n = rnd(`gb${x >> 1}_${y >> 1}`);
        im.data.set([86 + n * 44, 108 + n * 34, 44 + n * 22, 255 * clamp01((edge - 0.03) / 0.14)], (y * 256 + x) * 4);
      }
      g.putImageData(im, 0, 0);
    }, [1, 40]),
  ], []);
  useLayoutEffect(() => { water.offset.y = (t * 0.05) % 1; });
  const blade = useMemo(() => mergeGeometries([0, 1, 2, 3, 4, 5].map((i) => new THREE.ConeGeometry(0.035, rnd(`rh${i}`, 0.7, 1.25), 3).translate(0, 0.45, 0).rotateZ(rnd(`rz${i}`, -0.42, 0.42)).rotateY(i * 1.05)))!, []);
  return (
    <group>
      <Strip at={at} wide={half + green} head={head - 7} y={0.035} taper={16}><meshStandardMaterial map={bank} transparent roughness={1} depthWrite={false} /></Strip>
      <Strip at={at} wide={half} head={head} y={0.07} taper={9}><meshStandardMaterial map={water} roughness={0.2} metalness={0.15} envMapIntensity={1.1} /></Strip>
      <Many count={900} shadow={false} place={(i, o) => {
        const z = rnd(`rz_${i}`, -110, 45), side = i % 2 ? 1 : -1;
        const k = clamp01((head - 9 - z) / 9);
        o.position.set(riverX(z, at) + side * (half * 1.1 + rnd(`rx${i}`) ** 1.7 * green * 0.9), k ? 0 : -3, z);
        o.rotation.set(0, i, 0);
        o.scale.setScalar(rnd(`rs${i}`, 0.5, 1.15) * k + 0.001);
      }} tint={(i, c) => c.set(["#6F8A3A", "#87994A", "#567430", "#A3A058"][i % 4])}>
        <primitive object={blade} attach="geometry" /><meshStandardMaterial roughness={1} side={THREE.DoubleSide} />
      </Many>
    </group>
  );
}

/** Date palms: place(i) = [x, y, z, height, grown 0..1] */
export function Palms({ count, place }: { count: number; place: (i: number) => [number, number, number, number, number] }) {
  const [trunk, crown] = useMemo(() => {
    const stem = new THREE.CylinderGeometry(0.028, 0.045, 1, 9, 12);
    const p = stem.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5; p.setXYZ(i, p.getX(i) + 0.09 * y * y, y, p.getZ(i)); }
    stem.computeVertexNormals();
    const leaves: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 17; k++) {
      const leaf = new THREE.PlaneGeometry(0.44, 0.1, 9, 2);
      leaf.rotateX(-Math.PI / 2);
      const q = leaf.attributes.position;
      const up = k % 3 === 0 ? 0.75 : k % 3 === 1 ? 0.35 : -0.1;
      for (let i = 0; i < q.count; i++) {
        const a = (q.getX(i) + 0.22) / 0.44;
        q.setXYZ(i, a * 0.44, a * 0.4 * up - a * a * 0.36, q.getZ(i) * Math.sin(Math.min(1, a * 1.25 + 0.16) * Math.PI * 0.92) - 0);
        if (Math.abs(q.getZ(i)) > 0.01) q.setY(i, q.getY(i) - 0.025);
      }
      leaf.rotateY(k * 2.4);
      leaf.translate(0.09, 1, 0);
      leaf.computeVertexNormals();
      leaves.push(leaf);
    }
    return [stem, mergeGeometries(leaves)!];
  }, []);
  const put = (i: number, o: THREE.Object3D) => { const [x, y, z, h, k] = place(i); o.position.set(x, k > 0.01 ? y : -20, z); o.rotation.set(0, i * 1.9, 0); o.scale.setScalar(h * k + 0.001); };
  return (
    <group>
      <Many count={count} place={put}><primitive object={trunk} attach="geometry" /><meshStandardMaterial color="#7D6243" roughness={1} /></Many>
      <Many count={count} place={put} tint={(i, c) => c.set(["#64803A", "#758C42", "#567433"][i % 3])}><primitive object={crown} attach="geometry" /><meshStandardMaterial roughness={0.9} side={THREE.DoubleSide} /></Many>
    </group>
  );
}

/** Pale limestone or sandstone: soft layers, fine grain, small holes. Colour it with the material's color */
export const limestone = (repeat: [number, number]) => canvasTexture(256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const [a, b] = [(x / 256) * Math.PI * 2, (y / 256) * Math.PI * 2];
    const layer = 2.5 * Math.sin(b * 5 + 0.7 * Math.sin(a * 2) + 0.4 * Math.sin(a * 5)) + 1.5 * Math.sin(b * 11 + Math.sin(a * 3)) + 8 * Math.sin(a + 2 * Math.sin(b + a));
    const hole = rnd(`lh${x >> 1}_${y >> 1}`) > 0.985 ? -34 : 0;
    const n = layer + rnd(`ls${x}_${y}`, -10, 10) + hole;
    im.data.set([228 + n, 211 + n, 180 + n, 255], (y * 256 + x) * 4);
  }
  g.putImageData(im, 0, 0);
}, repeat);
