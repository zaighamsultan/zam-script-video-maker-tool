// "زنجیر": کوئی منظر ختم نہیں ہوتا۔ آخری لمحوں میں اسی کی ایک اصلی چیز (سورج، دروازہ، تصویر، پتھر) کھلتی ہے،
// اس کے اندر اگلا منظر چھوٹا سا زندہ نظر آتا ہے، اور پھر کیمرہ اسی میں اڑ جاتا ہے۔
// چیز کہاں ہے یہ منظر کے اندر <Exit> بتاتا ہے، اس لیے اگلا منظر ہمیشہ اسی چیز کے ساتھ جڑا رہتا ہے۔
import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Opening } from "../types";
import { clamp01, mix, rnd, type V3 } from "./kit";

export const AFTER = 0.26;          // پچھلا منظر اتنی دیر اگلے کے پیچھے رہتا ہے
const FLY = 0.62;                   // کیمرہ اتنی دیر میں اس چیز کے اندر سے گزرتا ہے
/** اگلا منظر کتنی دیر پہلے جھلکنے لگے: چھوٹے منظر میں کم */
export const hintFor = (secs: number) => Math.min(1.25, Math.max(FLY - AFTER + 0.1, secs * 0.36));

const smooth = (k: number) => k * k * (3 - 2 * k);
interface Spot { x: number; y: number; w: number; h: number } // فریم کے حصے (0..1)
interface Moment { hint: number; fly: number; kind: Opening; seed: number; ratio: number; t: number }

/** جوڑ ساکن ہے؟ "before" = ابھی شروع نہیں ہوا، "done" = اگلا منظر پورے فریم میں ہے */
const rest = (n: Moment) => (n.fly >= 1 ? "done" : n.hint <= 0 ? "before" : "");

/** ایک جوڑ: پچھلا منظر جگہ بتاتا ہے، دونوں پرتیں اسی حساب سے ہلتی ہیں */
export class Joint {
  private spot: Spot = { x: 0.5, y: 0.44, w: 0.3, h: 0.3 };
  private now: Moment | null = null;
  private outer: HTMLElement | null = null;
  private inner: HTMLElement | null = null;
  private hole: HTMLElement | null = null;
  private edges: SVGPathElement[] = [];
  put(spot: Spot) {
    this.spot = spot;
    this.paint();
  }
  tell(now: Moment) {
    const same = this.now && rest(now) && rest(now) === rest(this.now) && now.kind === this.now.kind;
    this.now = now;
    if (!same) this.paint(); // ابھی شروع نہیں، یا ہو چکا: دوبارہ لگانے کو کچھ نہیں
  }
  out(el: HTMLElement | null) {
    this.outer = el;
    this.paint();
  }
  into(inner: HTMLElement | null, hole: HTMLElement | null, edges: SVGPathElement[]) {
    this.inner = inner;
    this.hole = hole;
    this.edges = edges;
    this.paint();
  }
  private paint() {
    const n = this.now;
    if (!n) return;
    if (this.hole) this.hole.style.maskImage = "";
    if (this.inner) this.inner.style.opacity = "";
    if (n.kind === "follow" || n.kind === "rise" || n.kind === "back" || n.kind === "match" || n.kind === "pass") return this.beside(n, n.kind);
    const s = this.spot;
    const w0 = Math.min(n.kind === "door" ? 0.74 : 0.44, Math.max(0.22, s.w));
    const fly = 0.045 * n.hint + 0.955 * smooth(n.fly);
    // کھلاؤ کی چوڑائی: w0 سے پورے فریم کے کونوں سے باہر تک، ایک ہی رفتار سے
    const full = n.kind === "door" ? 1.16 : Math.hypot(1, n.ratio) * (n.kind === "light" ? 1.14 : 1.75);
    const reach = w0 ** (1 - fly) * full ** fly;
    // گول کھلاؤ چوڑے (16:9) فریم میں اونچائی سے ناپا جائے، ورنہ اگلے منظر کا اوپر نیچے کا کنارہ دکھے گا
    const fit = n.kind === "light" || n.kind === "burn" ? Math.min(1, n.ratio) : 1;
    const size = Math.min(1, reach / fit);
    const go = smooth(clamp01(n.fly * 1.15));
    // چیز کنارے پر ہو تو بھی نظر آئے، اور captions سے اوپر رہے
    const [x, y] = [Math.min(0.8, Math.max(0.2, s.x)), Math.min(0.6, Math.max(0.2, s.y))];
    const [px, py] = [mix(x, 0.5, go), mix(y, 0.5, go)];
    if (this.outer) {
      const blur = clamp01((n.fly - 0.3) / 0.7) * 9;
      this.outer.style.transformOrigin = `${x * 100}% ${y * 100}%`;
      this.outer.style.transform = n.hint > 0 ? `translate(${(px - x) * 100}%, ${(py - y) * 100}%) scale(${reach / w0})` : "";
      this.outer.style.filter = blur > 0.2 ? `blur(${blur}px)` : "";
    }
    if (this.inner && this.hole) {
      const done = n.fly >= 1;
      this.inner.style.visibility = n.hint > 0.02 ? "visible" : "hidden";
      this.inner.style.transform = done ? "" : `translate(${(px - 0.5) * 100}%, ${(py - 0.5) * 100}%) scale(${size})`;
      const points = outline(n, (s.h / s.w) || 1, reach / size);
      this.hole.style.clipPath = done ? "" : `polygon(${points.map(([a, b]) => `${a.toFixed(2)}% ${b.toFixed(2)}%`).join(",")})`;
      const d = done ? "" : `M${points.map(([a, b]) => `${a.toFixed(2)} ${(b * n.ratio).toFixed(2)}`).join("L")}Z`;
      for (const e of this.edges) e.setAttribute("d", d);
    }
  }
  /** وہ جوڑ جن میں کچھ نہیں کھلتا: کیمرے کی ایک ہی حرکت، ایک ہی شکل، یا پاس سے گزرتی چیز دونوں منظر جوڑتی ہے */
  private beside(n: Moment, kind: "follow" | "rise" | "back" | "match" | "pass") {
    const k = smooth(n.fly);
    const early = smooth(n.hint);     // اڑان سے پہلے ہی پچھلا منظر اسی سمت کھنچنے لگتا ہے
    const mid = Math.sin(Math.PI * n.fly);
    const dir = n.seed % 2 ? 1 : -1;
    const done = n.fly >= 1;
    const [out, inn, hole] = [this.outer?.style, this.inner?.style, this.hole?.style];
    let edge = "";
    if (inn && hole) {
      inn.visibility = n.fly > 0.001 || (kind === "back" && n.hint > 0.02) ? "visible" : "hidden";
      inn.transform = hole.clipPath = inn.filter = "";
    }
    if (out) out.transformOrigin = "50% 50%";
    if (kind === "follow" || kind === "rise") {
      const side = kind === "follow";
      const move = (v: number) => (side ? `translateX(${v * dir}%)` : `translateY(${-v}%)`);
      if (out) {
        out.transform = n.hint > 0 ? `${move(-(early * 4 + k * 45))} scale(${1 + early * 0.14 + k * 0.1})` : "";
        out.filter = mid > 0.05 ? `blur(${mid * 8}px)` : "";
      }
      if (inn && hole && !done) {
        inn.transform = `${move((1 - k) * 100)} scale(${1 + mid * 0.05})`;
        inn.filter = mid > 0.05 ? `blur(${mid * 5}px)` : "";
        hole.maskImage = `linear-gradient(${side ? (dir > 0 ? "to right" : "to left") : "to top"}, transparent 0%, #000 ${(1 - k) * 24 + 0.01}%)`;
      }
    } else if (kind === "back") { // پچھلا منظر چھوٹی سی تصویر بنتا جاتا ہے، اس کے گرد اگلی دنیا
      const q = mix(1 - 0.3 * early, 0, k);
      const cy = mix(50, 42, early);
      if (out) {
        out.transform = n.hint > 0 ? `translateY(${cy - 50}%) scale(${q})` : "";
        out.filter = "";
      }
      if (inn && hole && !done) {
        const big = mix(1.32, 1, k);
        inn.transform = `scale(${big})`;
        const at = (v: number) => 50 + (v - 50) / big;
        const [x0, x1, y0, y1] = [at(50 - 50 * q), at(50 + 50 * q), at(cy - 50 * q), at(cy + 50 * q)];
        hole.clipPath = `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${x0}% ${y0}%, ${x1}% ${y0}%, ${x1}% ${y1}%, ${x0}% ${y1}%, ${x0}% ${y0}%)`;
        edge = `M${x0} ${y0 * n.ratio}L${x1} ${y0 * n.ratio}L${x1} ${y1 * n.ratio}L${x0} ${y1 * n.ratio}Z`;
      }
    } else if (kind === "match") { // چیز اپنی جگہ رہتی ہے، اس کے گرد دنیا بدل جاتی ہے
      const [x, y] = [Math.min(0.8, Math.max(0.2, this.spot.x)), Math.min(0.6, Math.max(0.2, this.spot.y))];
      if (out) {
        out.transformOrigin = `${x * 100}% ${y * 100}%`;
        out.transform = n.hint > 0 ? `translate(${(0.5 - x) * 100 * (early * 0.35 + k * 0.65)}%, ${(0.46 - y) * 100 * (early * 0.35 + k * 0.65)}%) scale(${1 + early * 0.22 + k * 0.5})` : "";
        out.filter = n.fly > 0.4 ? `blur(${(n.fly - 0.4) * 8}px)` : "";
      }
      if (inn && !done) {
        inn.opacity = String(smooth(clamp01((n.fly - 0.08) / 0.72)));
        inn.transform = `scale(${mix(1.34, 1, smooth(clamp01(n.fly * 1.05)))})`;
      }
    } else { // کوئی گہری چیز کیمرے کے بالکل پاس سے گزرتی ہے؛ اس کے پیچھے سے اگلا منظر
      const x = mix(-24, 124, k);
      if (out) {
        out.transform = n.hint > 0 ? `translateX(${dir * (early * 2.5 + k * 9)}%) scale(${1 + early * 0.1 + k * 0.1})` : "";
        out.filter = "";
      }
      if (hole && !done) {
        hole.clipPath = dir > 0 ? `inset(0 ${Math.min(100, Math.max(0, 100 - x))}% 0 0)` : `inset(0 0 0 ${Math.min(100, Math.max(0, 100 - x))}%)`;
        const at = dir > 0 ? x : 100 - x;
        edge = `M${at} ${-20}Q${at + dir * 5} ${n.ratio * 50} ${at} ${n.ratio * 100 + 20}`;
      }
    }
    for (const e of this.edges) e.setAttribute("d", done ? "" : edge);
  }
}

/** کھلنے کی شکل، اگلے منظر کے اپنے فیصد میں۔ over: 1 تک کھلاؤ اگلے منظر کے اندر ہی رہتا ہے (اس کا چوکور کنارہ
 *  کبھی نظر نہیں آتا)؛ منظر پورا فریم بھر لے تو کھلاؤ فریم سے باہر نکل جاتا ہے */
function outline({ hint, fly, kind, seed, ratio, t }: Moment, tall: number, over: number): [number, number][] {
  const open = 1 - (1 - hint) ** 2.4;
  if (kind === "door") { // دو پٹ بیچ سے کھلتے ہیں
    const a = 50 * open * over;
    const b = mix(Math.min(50, 50 * tall), 50, smooth(fly)) * over;
    return [[50 - a, 50 - b], [50 + a, 50 - b], [50 + a, 50 + b], [50 - a, 50 + b]];
  }
  if (kind === "crack") { // دراڑ: اوپر سے نیچے، نوکیلے کنارے
    const N = 15;
    const high = mix(42 * Math.min(1, open * 1.5), 50, fly) * over;
    const wide = mix(27 * open ** 1.6, 43, smooth(fly)) * over;
    const side = (s: number): [number, number][] => Array.from({ length: N }, (_, i) => {
      const q = (i / (N - 1)) * 2 - 1;
      return [50 + Math.sin(q * 2.6 + seed) * 6 * (1 - fly) + s * wide * (1 - Math.abs(q) ** 1.9) * rnd(`ck${seed}${s}${i}`, 0.62, 1.12), 50 + q * high];
    });
    return [...side(-1), ...side(1).reverse()];
  }
  const rough = kind === "burn" ? 0.3 : 0.025;
  const r = (kind === "burn" ? 38 : 48) * open * over;
  return Array.from({ length: 120 }, (_, i) => {
    const a = (i / 120) * Math.PI * 2;
    const wave = Math.sin(a * 3 + seed) * 0.42 + Math.sin(a * 7 + seed * 2.3 + t) * 0.26 + Math.sin(a * 13 + seed * 1.7 - t * 1.6) * 0.18 + (rnd(`bn${seed}${i}`) - 0.5) * 0.3;
    const k = r * (1 + rough * wave);
    return [50 + Math.cos(a) * k, 50 + (Math.sin(a) * k) / ratio];
  });
}

export const LeavingBy = createContext<Joint | null>(null);
/** اگلا منظر وقت سے پہلے شروع ہوتا ہے؛ اس کا اپنا وقت تب تک منفی رہتا ہے */
export const Early = createContext(0);
export const useSceneTime = () => useCurrentFrame() / useVideoConfig().fps - useContext(Early);

/** منظر کے اندر رکھیں: اس کی کون سی چیز کھلے گی (دنیا میں جگہ، چوڑائی، اونچائی) */
export function Exit({ pos, w, h }: { pos: V3; w: number; h: number }) {
  const joint = useContext(LeavingBy);
  const camera = useThree((s) => s.camera);
  const here = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    if (!joint || !here.current) return;
    camera.updateMatrixWorld();
    here.current.updateWorldMatrix(true, false);
    const at = here.current.getWorldPosition(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const [c, a, b] = [at.clone(), at.clone().addScaledVector(right, w), at.clone().addScaledVector(up, h)].map((v) => v.project(camera));
    if (c.z < 1) joint.put({ x: (c.x + 1) / 2, y: (1 - c.y) / 2, w: Math.abs(a.x - c.x) / 2, h: Math.abs(b.y - c.y) / 2 });
  });
  return <group ref={here} position={pos} />;
}

const EDGE: Record<Opening, [string, number, number][]> = { // رنگ، موٹائی، دھندلاہٹ (باہر سے اندر)
  light: [["#FFB24E", 7, 6], ["#FFE9B8", 1.8, 1.2]],
  burn: [["#1B0D06", 7, 3], ["#FF7A1E", 3, 2.6], ["#FFD58A", 0.8, 0.5]],
  crack: [["#FFB865", 7, 7], ["#1A100A", 2.6, 1.6], ["#FFE2B0", 0.7, 0.7]],
  door: [["#FFCF85", 8, 7], ["#3A2414", 1.5, 0.5]],
  follow: [], rise: [], match: [],
  back: [["rgba(0,0,0,.6)", 5, 5], ["#F1E7D0", 1.7, 0]],
  pass: [["#0A0705", 38, 5], ["#0A0705", 26, 0]],
};

/** ایک منظر اپنی جگہ پر: آتے وقت پچھلے کی چیز کے اندر، جاتے وقت اپنی چیز کھول کر اگلے کو جگہ دیتا ہے */
export function Link({ before, after, dur, hintIn, hintOut, kindIn, kindOut, seed, children }: {
  before: Joint | null; after: Joint | null; dur: number; hintIn: number; hintOut: number; kindIn: Opening; kindOut: Opening; seed: number; children: React.ReactNode;
}) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps - hintIn;
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const hole = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const [o, i, h] = [outer.current, inner.current, hole.current];
    after?.out(outer.current);
    before?.into(inner.current, hole.current, [...(svg.current?.querySelectorAll("path") ?? [])]);
    return () => {
      after?.out(null);
      before?.into(null, null, []);
      // جوڑ بدلے تو پچھلے کی شکل اس منظر پر نہ رہے
      for (const el of [o, i, h]) if (el) Object.assign(el.style, { transform: "", filter: "", opacity: "", visibility: "", clipPath: "", maskImage: "" });
    };
  }, [before, after]);
  useLayoutEffect(() => {
    const ratio = height / width;
    const at = (x: number, lead: number, kind: Opening, s: number): Moment => ({ hint: clamp01((x + lead) / Math.max(0.2, lead - (FLY - AFTER) + 0.25)), fly: clamp01((x + FLY - AFTER) / FLY), kind, seed: s, ratio, t: x });
    // ہمیشہ بتائیں: editor میں وقت اچانک آگے جا سکتا ہے (click، layer ہلی)، تب ادھورا کھلاؤ اسکرین پر نہ رہ جائے
    if (before) before.tell(at(t, hintIn, kindIn, seed));
    if (after) after.tell(at(t - dur, hintOut, kindOut, seed + 1));
  }, [before, after, t, dur, hintIn, hintOut, kindIn, kindOut, seed, width, height]);
  const coming = !!before && t < AFTER;
  return (
    <AbsoluteFill ref={outer}>
      <AbsoluteFill ref={inner}>
        <AbsoluteFill ref={hole}>
          <LeavingBy.Provider value={after}><Early.Provider value={hintIn}>{children}</Early.Provider></LeavingBy.Provider>
        </AbsoluteFill>
        <svg ref={svg} viewBox={`0 0 100 ${(100 * height) / width}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", visibility: coming ? "inherit" : "hidden" }}>
          {EDGE[kindIn].map(([color, thick, soft], i) => <path key={i} fill="none" stroke={color} strokeWidth={thick} strokeLinejoin="round" style={{ filter: soft ? `blur(${soft}px)` : undefined }} />)}
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

/** ہر جوڑ کے لیے ایک Joint (گنتی بدلے تو نئے) */
export function useJoints(count: number) {
  const [list] = useState(() => new Map<number, Joint>());
  return (i: number) => {
    if (i < 0 || i >= count) return null;
    if (!list.has(i)) list.set(i, new Joint());
    return list.get(i)!;
  };
}
