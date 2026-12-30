// "footage" اور "compare" کا نقشہ: کون سی اصلی clip یا تصویر کب، کیمرہ کس طرح چلے، اور اسکرین پر نام کی لکھائی۔
// تصویر خود full.tsx بناتی ہے: پوری اسکرین پر، بغیر frame کے
import type { MotionPicture } from "../types";
import { clamp01, type MotionItem } from "./kit";

const LONGEST = 4.2;
const SERIF = "'Palatino Linotype', Georgia, serif";

export type Move = "in" | "out" | "left" | "right";
export interface Shot { item: number; pic: MotionPicture | null; from: number; to: number; move: Move; close: boolean; n: number;
  zero: number; trim: number; speed: number; bright: number } // zero: file کا پہلا frame کس وقت پر ہے

const MOVES: Move[] = ["in", "right", "out", "left"];

/** ہر چیز تقریباً 4 سیکنڈ کے shots میں بٹتی ہے؛ اسی چیز کی دوسری clip ہو تو وہ، ورنہ اسی تصویر کے قریب */
export function plan(items: MotionItem[], dur: number, seed: number): Shot[] {
  const out: Shot[] = [];
  let last: MotionPicture | null = null;
  items.forEach((it, i) => {
    const from = i ? Math.max(0, it.at - 0.12) : 0;
    const to = i + 1 < items.length ? Math.max(from + 0.3, items[i + 1].at - 0.12) : dur;
    const own = it.src ? [{ src: it.src, mediaKind: it.mediaKind, aspect: it.aspect, focus: it.focus, credit: it.credit }, ...(it.more ?? [])] : [];
    const pics = own.length ? own : last ? [last] : [null];
    const pieces = Math.ceil((to - from) / LONGEST);
    for (let p = 0; p < pieces; p++) {
      const n = out.length;
      const again = p >= pics.length;
      out.push({ item: i, pic: pics[p % pics.length], from: from + ((to - from) * p) / pieces, to: from + ((to - from) * (p + 1)) / pieces,
        move: MOVES[(n * 3 + seed) % 4], close: again, n, zero: Math.max(0, from - 0.8), trim: 0, speed: 1, bright: 1 });
    }
    last = pics[(pieces - 1) % pics.length];
  });
  return out;
}

/** The name of a thing: clean letters on the picture itself, no plate, no paper, no film strip */
export function Name({ text, u, k, accent, align }: { text: string; u: number; k: number; accent: string; align: "left" | "right" | "center" }) {
  if (!text || k <= 0) return null;
  const words = text.split(" ");
  const size = u * Math.min(0.084, 1.7 / Math.max(12, text.length));
  const items = align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: items, textAlign: align }}>
      <div style={{ height: u * 0.0065, width: u * 0.13 * k, background: accent, margin: `${u * 0.012}px 0` }} />
      <div style={{ fontFamily: SERIF, fontWeight: 700, fontSize: size, lineHeight: 1.08, color: "#FFF6E2", textShadow: "0 2px 6px rgba(0,0,0,.85), 0 6px 34px rgba(0,0,0,.75)" }}>
        {words.map((w, i) => {
          const q = clamp01(k * (1 + words.length * 0.25) - i * 0.25);
          return <span key={i} style={{ display: "inline-block", opacity: q, transform: `translateY(${(1 - q) * size * 0.4}px)`, marginRight: i < words.length - 1 ? "0.26em" : 0 }}>{w}</span>;
        })}
      </div>
    </div>
  );
}

export function Credit({ text, u }: { text?: string; u: number }) {
  return text ? <div style={{ position: "absolute", top: u * 0.02, right: u * 0.026, fontFamily: "'Segoe UI', sans-serif", fontSize: u * 0.0185, color: "rgba(255,255,255,.82)", textShadow: "0 1px 4px rgba(0,0,0,.95)" }}>{text}</div> : null;
}
