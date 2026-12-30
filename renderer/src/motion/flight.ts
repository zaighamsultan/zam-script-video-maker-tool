// پوری ویڈیو ایک ہی اڑان: 3D مناظر کے بیچ کی ہر clip بھی 3D دنیا میں رکھی جاتی ہے، کہیں سیدھا (flat) cut نہیں۔
// - solid: اپنا منظر والے (سورج، راہ، لوگ...)؛  run: ان کے بیچ کی سب اصلی clips اور تصویریں، ایک مسلسل سفر میں
import type { Edit, MotionKind, MotionPicture, Opening, Overlay, Timeline } from "../types";
import { plan, type Move, type Shot } from "./footage";

const SHORT = 0.9;  // اس سے کم خالی وقت: پچھلا منظر ہی چلتا رہے
const NAMED = 0.6;  // a clip that the script names is never left out for that: it shows through the opening before anyway
const GLIMPSE = 0.8; // اس سے چھوٹا shot ساتھ والے میں مل جائے
const LEG = 8;      // ایک سفر میں زیادہ سے زیادہ اتنے shots

export interface Stop { label: string; at: number; end: number }
export interface Run { from: number; to: number; shots: Shot[]; stops: Stop[] }
export interface Solid { from: number; to: number; o: Overlay }

/** director نے نہ بتایا ہو تو ہر منظر اپنی چیز سے کھلتا ہے */
const OPENS: Partial<Record<MotionKind, Opening>> = { sun: "light", network: "light", crowd: "light", compress: "light", generations: "light", history: "crack", monument: "crack", collapse: "crack", paths: "door", door: "door", window: "door", evolution: "door" };
const INSIDE: Opening[] = ["light", "crack", "door", "burn"];

/** اس لمحے والا سین ختم ہوتے ہوئے کیا کھلے: director کا کہا، ورنہ منظر کی اپنی چیز */
export function openingAt(at: number, solid: Overlay | null, overlays: Overlay[], timeline: Timeline): Opening {
  const own = solid?.motion ? OPENS[solid.motion] ?? "burn" : "burn";
  const s = timeline.scenes.find((x) => at >= x.from / timeline.fps && at <= (x.from + x.durationInFrames) / timeline.fps + 0.05);
  const closing = !!s && Math.abs((s.from + s.durationInFrames) / timeline.fps - at) < 0.5;
  // سین کے اندر کا جوڑ: ہر بار الگ (پرانے پراجیکٹ ویسے ہی رہیں)
  // "own": the camera goes into the thing the scene marked with Exit, and the next place is there
  if (!closing) return solid?.motion === "own" ? "match" : s?.camera ? ([own, "follow", "match", "pass"] as const)[Math.round(at * 7) % 4] : own;
  const said = s.opens ?? overlays.findLast((o) => o.type === "motion" && !o.hidden && o.anchorScene === s.id && o.opens)?.opens;
  if (said && !INSIDE.includes(said)) return said;
  // 3D منظر کھلے تو اپنی ہی شکل میں (پتھر میں دراڑ، دروازہ، روشنی)
  if (solid?.motion && OPENS[solid.motion]) return own;
  if (said) return said;
  return overlays.findLast((o) => o.type === "motion" && !o.hidden && o.anchorScene === s.id && o.opens)?.opens ?? own;
}

export const isFootage = (o: Overlay) => o.motion === "footage" || o.motion === "tv";

interface Seg { camera?: Move; scene?: number; from: number; to: number; pic: MotionPicture | null; zero: number; trim: number; speed: number; bright: number; label: string; labelAt: number }

/** بی رول: ہر سین کی clip اور اس کے cuts، ویڈیو کے وقت میں */
function baseClips(timeline: Timeline, edit: Edit): Seg[] {
  const fps = timeline.fps;
  return timeline.scenes.flatMap((s) => {
    const [start, end] = [s.from / fps, (s.from + s.durationInFrames) / fps];
    const mine = edit.clips[String(s.id)];
    const all: { clip: string; at: number; label?: string }[] = [{ clip: s.clip, at: 0, label: s.label }, ...(s.cuts ?? [])];
    return all.map((c, i): Seg => ({
      from: start + c.at, to: i + 1 < all.length ? start + all[i + 1].at : end,
      pic: { src: c.clip, mediaKind: "video", aspect: timeline.width / timeline.height },
      zero: start + c.at, trim: i ? 0 : mine?.trimStart ?? 0, speed: i ? 1 : mine?.speed ?? 1, bright: mine?.brightness ?? 1, label: c.label && c.label !== all[i - 1]?.label ? c.label : "", labelAt: start + c.at + 0.2, camera: s.camera, scene: s.id,
    }));
  });
}

export function flight(overlays: Overlay[], timeline: Timeline, edit: Edit, startOf: (o: Overlay) => number, seed: number): { solids: Solid[]; runs: Run[] } {
  const total = timeline.durationInFrames / timeline.fps;
  // سین کے آخر سے آگے نہ جائیں: اگلے جملے کی تصویر اپنے وقت پر آئے (جوڑ index.tsx خود بناتا ہے)
  const close = (o: Overlay) => {
    const s = timeline.scenes.find((x) => x.id === o.anchorScene);
    return s ? (s.from + s.durationInFrames) / timeline.fps : total;
  };
  const timed = overlays.filter((o) => o.type === "motion" && !o.hidden)
    .map((o): Solid => ({ o, from: startOf(o), to: Math.min(total, startOf(o) + o.duration, Math.max(close(o), startOf(o) + 0.5)) })).sort((a, b) => a.from - b.from);
  timed.forEach((s, i) => { if (timed[i + 1] && timed[i + 1].from > s.from + 0.2) s.to = Math.min(s.to, timed[i + 1].from); });
  const solids = timed.filter((s) => !isFootage(s.o));
  const soft = timed.filter((s) => isFootage(s.o));

  const base = baseClips(timeline, edit);
  const named = (a: number, b: number) => base.some((s) => s.label && s.from >= a - 0.1 && s.from < b - 0.3);
  const gaps: [number, number][] = [];
  let at = 0;
  solids.forEach((s, i) => {
    if (s.from - at >= (i ? (named(at, s.from) ? NAMED : SHORT) : 0.15)) gaps.push([at, s.from]);
    else if (i) solids[i - 1].to = Math.max(solids[i - 1].to, s.from);
    at = Math.max(at, s.to);
  });
  if (total - at >= (solids.length ? SHORT : 0)) gaps.push([at, total]);
  else if (solids.length) solids[solids.length - 1].to = total;

  const pictures = soft.flatMap(({ o, from, to }) => {
    const items = o.items?.length ? o.items : [{ label: o.text, at: 0.2 }];
    const camera = timeline.scenes.find((x) => x.id === o.anchorScene)?.camera;
    return plan(items, o.duration, seed).filter((s) => from + s.from < to - 0.1).map((s, i, all): Seg => ({
      from: from + s.from, to: Math.min(to, from + s.to), pic: s.pic, zero: Math.max(from, from + s.from - 0.8), trim: 0, speed: 1, bright: 1,
      label: i && all[i - 1].item === s.item ? "" : items[s.item].label, labelAt: from + items[s.item].at, camera, scene: o.anchorScene ?? 0,
    }));
  });

  const runs: Run[] = [];
  let n = 0;
  for (const [a, b] of gaps) {
    const cut = (s: Seg, from: number, to: number): Seg => ({ ...s, from: Math.max(s.from, from), to: Math.min(s.to, to) });
    const real = pictures.map((s) => cut(s, a, b)).filter((s) => s.to - s.from > 0.05);
    // جہاں footage نہیں، وہاں سین کی اپنی clips
    const holes: [number, number][] = [];
    let x = a;
    for (const r of real) {
      if (r.from - x > 0.05) holes.push([x, r.from]);
      x = Math.max(x, r.to);
    }
    if (b - x > 0.05) holes.push([x, b]);
    const segs = [...real, ...holes.flatMap(([p, q]) => base.map((s) => cut(s, p, q)).filter((s) => s.to - s.from > 0.05))].sort((p, q) => p.from - q.from);
    for (let i = 0; i < segs.length && segs.length > 1;) { // ایک جھلک والے shots ساتھ والے میں
      if (segs[i].to - segs[i].from >= GLIMPSE || segs[i].label) { i++; continue; }
      if (i) segs[i - 1].to = segs[i].to;
      else segs[1].from = segs[0].from;
      segs.splice(i, 1);
    }
    if (!segs.length) continue;
    const size = Math.ceil(segs.length / Math.ceil(segs.length / LEG));
    for (let i = 0; i < segs.length; i += size) {
      const part = segs.slice(i, i + size);
      const from = i ? part[0].from : a;
      const to = i + size < segs.length ? segs[i + size].from : b;
      // 3D منظر کے پیچھے سے شروع ہونے والی clip کا نام بھی اس کے نظر آنے پر آئے
      const stops: Stop[] = part.filter((s) => s.label).map((s) => ({ label: s.label, at: Math.max(s.labelAt, s.from) - from, end: 99 }));
      stops.forEach((s, k) => { if (stops[k + 1]) s.end = stops[k + 1].at; });
      const seen = new Set<string>();
      const shots = part.map((s, k): Shot => {
        const close = !!s.pic && seen.has(s.pic.src);
        if (s.pic) seen.add(s.pic.src);
        // director کا کہا کیمرہ سین کے پہلے shot پر؛ اسی سین کے اگلے shots اس سے الگ سمت میں
        const nth = part.slice(0, k).filter((q) => q.scene === s.scene).length;
        const turn: Move[] = ["in", "right", "out", "left"];
        const move = s.camera ? turn[(turn.indexOf(s.camera) + nth) % 4] : turn[((n + k) * 3 + seed) % 4];
        return { item: k, pic: s.pic, from: s.from - from, to: s.to - from, zero: s.zero - from, trim: s.trim, speed: s.speed, bright: s.bright, close, n: n + k, move };
      });
      n += part.length;
      runs.push({ from, to, shots, stops });
    }
  }
  return { solids, runs };
}
