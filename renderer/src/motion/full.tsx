// Real clips and photos on the whole screen, edge to edge: no frame, no border, no film strip, no wall around them.
// The camera moves inside the picture, and one picture turns into the next (push through, slide along, dissolve).
// compare: the first thing alone, then the second pushes it aside and takes the bigger half.
import { useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Shot } from "./footage";
import { Exit } from "./bridge";
import { Clip, useClips, type ClipProps } from "./heritage";
import { Atmosphere, Cam, Label, clamp01, ease, mix, type MotionItem } from "./kit";

const FOV = 34;
export interface Panel { src: string; video: boolean; aspect: number; from: number; to: number; zero: number; trim: number; speed: number; bright: number; focus?: number }

/** shots -> the different files among them (one file can be seen in several shots) */
export function panelsOf(shots: Shot[]): { panels: Panel[]; which: number[] } {
  const panels: Panel[] = [];
  const which = shots.map((s) => {
    if (!s.pic?.src) return Math.max(0, panels.length - 1);
    let i = panels.findIndex((p) => p.src === s.pic!.src);
    if (i < 0) {
      panels.push({ src: s.pic.src, video: s.pic.mediaKind === "video", aspect: s.pic.aspect ?? 1.6, focus: s.pic.focus, from: s.from, to: s.to, zero: s.zero, trim: s.trim, speed: s.speed, bright: s.bright });
      i = panels.length - 1;
    }
    panels[i].to = Math.max(panels[i].to, s.to);
    return i;
  });
  return { panels, which };
}

interface Pose { x: number; y: number; s: number; yaw: number }
const between = (a: Pose, b: Pose, k: number): Pose => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), s: mix(a.s, b.s, k), yaw: mix(a.yaw, b.yaw, k) });

/** The slow camera move of one shot; the picture always covers the whole screen */
function poseOf(s: Shot, t: number, W: number): Pose {
  const k = clamp01((t - s.from + 0.35) / Math.max(1.4, s.to - s.from + 0.7));
  const e = 1 - (1 - k) ** 1.5;
  const side = s.n % 2 ? 1 : -1;
  if (s.close) return { x: 0, y: -0.07, s: mix(1.34, 1.48, e), yaw: side * mix(0.03, -0.01, e) };
  if (s.move === "in") return { x: 0, y: 0, s: mix(1.07, 1.24, e), yaw: side * mix(0.03, 0, e) };
  if (s.move === "out") return { x: 0, y: 0, s: mix(1.26, 1.07, e), yaw: side * mix(0, 0.03, e) };
  return { x: (s.move === "left" ? 1 : -1) * mix(-0.045, 0.045, e) * W, y: 0, s: 1.15, yaw: 0 };
}

/** A picture that covers w x h, cut at its own edges and never stretched. down = which part of a tall photo is seen (0 = top) */
function Cover({ map, w, h, aspect, pose, k = 1, z = 0, bright = 1, down = 0.4, focus }: { map: THREE.Texture | null; w: number; h: number; aspect: number; pose: Pose; k?: number; z?: number; bright?: number; down?: number; focus?: number }) {
  const ref = useRef<THREE.PlaneGeometry>(null);
  useLayoutEffect(() => {
    const box = w / h;
    const [u, v] = [Math.min(1, box / aspect), Math.min(1, aspect / box)];
    const top = focus === undefined ? down : v < 1 ? clamp01((focus - v / 2) / (1 - v) + (down - 0.39) * 0.5) : 0; // the main thing in the middle, with a slow drift
    const [u0, v0] = [(1 - u) / 2, (1 - v) * (1 - top)];
    const uv = ref.current?.attributes.uv as THREE.BufferAttribute | undefined;
    if (!uv) return;
    [[u0, v0 + v], [u0 + u, v0 + v], [u0, v0], [u0 + u, v0]].forEach(([a, b], i) => uv.setXY(i, a, b));
    uv.needsUpdate = true;
  });
  if (k <= 0.002) return null;
  return (
    <mesh position={[pose.x, pose.y, z]} rotation={[0, pose.yaw, 0]} scale={[w * pose.s, h * pose.s, 1]} renderOrder={Math.round(z * 1000)}>
      <planeGeometry ref={ref} args={[1, 1]} />
      <meshBasicMaterial key={map ? "map" : "plain"} map={map} color={map ? new THREE.Color().setScalar(bright) : "#1C140D"} transparent={k < 1} opacity={k} depthWrite={false} fog={false} />
    </mesh>
  );
}

export interface FullProps extends ClipProps {
  t: number; dur: number; tall: boolean; seed: number; shots: Shot[]; panels: Panel[]; which: number[];
  versus?: { items: MotionItem[]; font: string };
}

export function Full({ t, dur, tall, seed, shots, panels, which, versus, pictures, channels, videoRefs }: FullProps) {
  const size = useThree((s) => s.size);
  const W = (2 * size.width) / size.height;
  const far = 1 / Math.tan((Math.min(88, tall ? FOV * 1.75 : FOV) * Math.PI) / 360);
  const clips = useClips(channels.map((c, i) => (panels[i].video && t > panels[i].from - 1 && (versus || t < panels[i].to + 0.9) ? c : null)),
    panels.map((p) => p.trim + Math.max(0, t - p.zero) * p.speed));
  const rest = useMemo((): Pose => ({ x: 0, y: 0, s: 1, yaw: 0 }), []);
  const picture = (i: number, key: string, p: Omit<React.ComponentProps<typeof Cover>, "map" | "aspect">) => (
    <Clip key={key} i={i} clips={clips} refs={videoRefs}>{(tex) => <Cover map={tex ?? pictures[i]} aspect={panels[i].aspect} focus={panels[i].focus} bright={panels[i].bright} {...p} />}</Clip>
  );

  let view: React.ReactNode = null;
  if (versus && panels.length > 1) {
    const at = versus.items[1].at;
    const k = ease(t, at - 0.45, at + 0.35);
    const slow = 1.05 + 0.07 * clamp01(t / Math.max(1, dur));
    const part = 0.56; // the second, more important one gets the bigger part
    const [aw, ah] = tall ? [W, 2 - 2 * part * k] : [W - W * part * k, 2];
    const [bw, bh] = tall ? [W, 2 * part] : [W * part, 2];
    const a: Pose = tall ? { ...rest, y: 1 - ah / 2 } : { ...rest, x: -W / 2 + aw / 2 };
    const b: Pose = tall ? { ...rest, y: -1 + bh / 2 - (1 - k) * bh } : { ...rest, x: W / 2 - bw / 2 + (1 - k) * bw };
    const name = (i: number, x: number, y: number) => (
      <Label text={versus.items[i].label} font={versus.font} pos={[x, y, 0.05]} h={tall ? 0.13 : 0.2} color="#FFF1D2" plate
        k={ease(t, versus.items[i].at + (i ? 0.2 : -0.05), versus.items[i].at + (i ? 0.5 : 0.3)) * (1 - ease(t, dur - 0.7, dur - 0.45))} />
    );
    view = <>
      {picture(0, "a", { w: aw, h: ah, pose: { ...a, s: k > 0 ? 1 : slow }, z: 0 })}
      {k > 0 && picture(1, "b", { w: bw, h: bh, pose: b, z: 0.01 })}
      {name(0, a.x, tall ? a.y - ah / 2 + 0.14 : -0.42)}{k > 0 && name(1, b.x, tall ? b.y - bh / 2 + 0.5 : -0.42)}
    </>;
  } else if (shots.length && panels.length) {
    let now = 0;
    while (now + 1 < shots.length && t >= shots[now + 1].from + 0.24) now++;
    const [s, next] = [shots[now], shots[now + 1]];
    const k = next ? ease(t, next.from - 0.34, next.from + 0.24) : 0;
    const [i, j] = [which[now], next ? which[now + 1] : -1];
    let a = poseOf(s, t, W);
    const down = mix(0.28, 0.5, clamp01((t - s.from) / Math.max(1, s.to - s.from)));
    if (!next || k <= 0) view = picture(i, `p${i}`, { w: W, h: 2, pose: a, down });
    else if (i === j) view = picture(i, `p${i}`, { w: W, h: 2, pose: between(a, poseOf(next, t, W), k), down });
    else {
      let b = poseOf(next, t, W);
      const kind = (next.n + seed) % 3;
      const dir = next.n % 2 ? 1 : -1;
      if (kind === 0) { a = { ...a, s: a.s * (1 + 0.55 * k) }; b = { ...b, s: b.s * mix(1.22, 1, k) }; } // through the picture into the next one
      if (kind === 1) { a = { ...a, x: a.x - dir * k * W * 1.12 }; b = { ...b, x: b.x + dir * (1 - k) * W * 1.12 }; } // the camera goes on in one direction
      view = <>
        {picture(i, `p${i}`, { w: W, h: 2, pose: a, down })}
        {picture(j, `p${j}`, { w: W, h: 2, pose: b, z: 0.01, down: 0.28, k: kind === 1 ? 1 : clamp01(k * 1.15) })}
      </>;
    }
  }
  return (
    <>
      <Atmosphere plain bg="#0B0806" hazeK={0} fogNear={40} fogFar={90} env={0} bloom={0.08} threshold={1} exposure={1} />
      <Cam pos={[0, 0, far]} look={[0, 0, 0]} t={t} tall={tall} fov={FOV} shake={0.12} />
      <Exit pos={[0, 0.1, 0]} w={W * 0.3} h={0.8} />
      {view}
    </>
  );
}
