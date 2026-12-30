// "footage" اور "compare" کا نقشہ: کون سی اصلی clip یا تصویر کب، کیمرہ کس طرح چلے، اور اسکرین پر نام کی لکھائی۔
// خود 3D دنیا journey.tsx میں ہے۔ چار انداز (style.edit)؛ ہر ویڈیو کو نیا ملتا ہے (zam/variation.py)
import type { EditLook, MotionPicture } from "../types";
import { clamp01, type MotionItem } from "./kit";

const LONGEST = 4.2;
const SERIF = "'Palatino Linotype', Georgia, serif";
const TYPE = "'Courier New', 'Courier Prime', monospace";
const INK = "#2A1A10";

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
    const own = it.src ? [{ src: it.src, mediaKind: it.mediaKind, aspect: it.aspect, credit: it.credit }, ...(it.more ?? [])] : [];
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

/** چیز کا نام؛ large = تصویر کے ساتھ خالی طرف میں بڑا */
export function Name({ text, look, u, k, accent, large, align }: { text: string; look: EditLook; u: number; k: number; accent: string; large: boolean; align: "left" | "right" | "center" }) {
  if (!text || k <= 0) return null;
  const words = text.split(" ");
  const longest = Math.max(...words.map((w) => w.length), text.length / 2.4);
  const size = u * (large ? Math.min(0.105, 0.98 / longest) : Math.min(0.074, 1.5 / Math.max(12, text.length)));
  const items = align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";
  const line = <div style={{ height: u * 0.0065, width: u * (large ? 0.2 : 0.13) * k, background: accent, margin: `${u * 0.012}px 0` }} />;
  const reveal = words.map((w, i) => {
    const q = clamp01(k * (1 + words.length * 0.25) - i * 0.25);
    return <span key={i} style={{ display: "inline-block", opacity: q, transform: `translateY(${(1 - q) * size * 0.4}px)`, marginRight: "0.26em" }}>{w}</span>;
  });
  const dark = large && look === "archive";
  if (look === "wall" && !large) {
    return (
      <div style={{ transform: `scale(${0.92 + 0.08 * k})`, opacity: k, padding: `${u * 0.01}px ${u * 0.034}px`, background: "linear-gradient(160deg,#EBCB86,#B98A3E 55%,#8F6526)", color: "#2B1807",
        fontFamily: SERIF, fontWeight: 700, fontSize: size * 0.86, borderRadius: u * 0.005, boxShadow: "0 8px 26px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.5)" }}>{text}</div>
    );
  }
  if ((look === "album" || look === "archive") && !large) {
    const film = look === "archive";
    return (
      <div style={{ opacity: k, transform: `rotate(${film ? 0 : -1.6}deg) translateY(${(1 - k) * u * 0.03}px)`, padding: `${u * 0.01}px ${u * 0.03}px`, background: film ? "rgba(18,13,9,.86)" : "#EFE6D2",
        color: film ? "#F2E6C8" : INK, fontFamily: film ? TYPE : SERIF, fontWeight: 700, fontSize: size * (film ? 0.76 : 0.86), boxShadow: "0 8px 24px rgba(0,0,0,.55)" }}>
        {film ? text.slice(0, Math.ceil(text.length * clamp01(k * 1.15))) : text}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: items, textAlign: align }}>
      {line}
      <div style={{ fontFamily: look === "archive" ? TYPE : SERIF, fontWeight: 700, fontSize: look === "archive" ? size * 0.8 : size, lineHeight: 1.08, color: dark ? INK : "#FFF6E2",
        textShadow: dark ? undefined : "0 2px 6px rgba(0,0,0,.85), 0 6px 34px rgba(0,0,0,.75)" }}>{reveal}</div>
    </div>
  );
}

export function Credit({ text, u }: { text?: string; u: number }) {
  return text ? <div style={{ position: "absolute", top: u * 0.02, right: u * 0.026, fontFamily: "'Segoe UI', sans-serif", fontSize: u * 0.0185, color: "rgba(255,255,255,.82)", textShadow: "0 1px 4px rgba(0,0,0,.95)" }}>{text}</div> : null;
}
