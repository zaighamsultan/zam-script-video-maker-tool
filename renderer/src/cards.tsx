// Explainer cards: date stamp، جگہ، stat counter، news جیسی headline (marker highlight)، quote اور name tag۔
// رنگ layer سے آتے ہیں (color = accent، background = highlight)، اس لیے ہر ویڈیو کا look الگ ہو سکتا ہے۔
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Overlay } from "./types";

const SANS = "'Inter', 'Segoe UI', 'Arial', sans-serif";
const SERIF = "'Georgia', 'Times New Roman', serif";

export function ExplainerCard({ o, urdu, font }: { o: Overlay; urdu: boolean; font: string }) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const total = Math.max(1, Math.round(o.duration * fps));
  const unit = Math.min(width, height); // 1080 دونوں formats میں
  const accent = o.color || "#E11D48";
  const highlight = o.background || "#FDE047";
  const right = o.side === "right";
  const dir = urdu ? "rtl" : "ltr";
  const family = urdu ? `'${font}', serif` : SANS;

  // آنا اور جانا
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 160 } });
  const exit = interpolate(frame, [total - 8, total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const anim = o.animation ?? "slide";
  const dx = anim === "slide" ? (1 - enter) * unit * 0.25 * (right ? 1 : -1) : 0;
  const scale = anim === "pop" ? 0.6 + 0.4 * enter : 1;
  const opacity = exit * (anim === "fade" ? interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp" }) : Math.min(1, enter * 1.5));
  const s = o.size || 1;

  const place: React.CSSProperties = {
    position: "absolute", left: o.x * width, top: o.y * height,
    transform: `translate(-50%, -50%) translateX(${dx}px) scale(${scale})`, opacity, direction: dir,
  };
  // typewriter: حروف ایک ایک کر کے
  const typed = (text: string, speed = 1.6) => (urdu ? text : text.slice(0, Math.ceil(frame * speed)));

  if (o.cardKind === "date" || o.cardKind === "place") {
    return (
      <div style={{ ...place, display: "flex", alignItems: "stretch", boxShadow: "0 12px 40px rgba(0,0,0,.45)",
        flexDirection: right ? "row-reverse" : "row" }}>
        <div style={{ width: unit * 0.014 * s, background: accent }} />
        <div style={{ background: "rgba(12,12,18,.82)", padding: `${unit * 0.018 * s}px ${unit * 0.03 * s}px`, minWidth: unit * 0.3 * s }}>
          <div style={{ color: "#fff", fontFamily: family, fontWeight: 800, fontSize: unit * 0.048 * s,
            letterSpacing: urdu ? 0 : 1, textTransform: urdu ? "none" : "uppercase", lineHeight: urdu ? 1.8 : 1.15 }}>
            {o.cardKind === "place" ? "📍 " : ""}{typed(o.text)}
          </div>
          {o.sub && (
            <div style={{ color: "rgba(255,255,255,.75)", fontFamily: family, fontSize: unit * 0.028 * s, marginTop: 4,
              lineHeight: urdu ? 1.8 : 1.2 }}>{o.sub}</div>
          )}
        </div>
      </div>
    );
  }

  if (o.cardKind === "name") {
    return (
      <div style={{ ...place, boxShadow: "0 12px 40px rgba(0,0,0,.45)" }}>
        <div style={{ background: "#0B0B0F", color: "#fff", fontFamily: family, fontWeight: 800,
          fontSize: unit * 0.046 * s, padding: `${unit * 0.014 * s}px ${unit * 0.03 * s}px`, lineHeight: urdu ? 1.8 : 1.2 }}>
          {o.text}
        </div>
        {o.sub && (
          <div style={{ background: accent, color: "#fff", fontFamily: family, fontWeight: 600, fontSize: unit * 0.028 * s,
            padding: `${unit * 0.008 * s}px ${unit * 0.03 * s}px`, display: "inline-block", lineHeight: urdu ? 1.8 : 1.3 }}>
            {o.sub}
          </div>
        )}
      </div>
    );
  }

  if (o.cardKind === "stat") {
    // نمبر 0 سے گن کر اوپر جائے (73% → 0%…73%)
    const m = o.text.match(/^(\D*?)(\d[\d,]*\.?\d*)(.*)$/);
    const progress = interpolate(frame, [0, Math.min(30, total * 0.5)], [0, 1], { extrapolateRight: "clamp", easing: (t) => 1 - (1 - t) ** 3 });
    let shown = o.text;
    if (m) {
      const target = parseFloat(m[2].replace(/,/g, ""));
      const decimals = (m[2].split(".")[1] ?? "").length;
      const value = (target * progress).toFixed(decimals);
      shown = `${m[1]}${m[2].includes(",") ? Number(value).toLocaleString("en-US", { minimumFractionDigits: decimals }) : value}${m[3]}`;
    }
    return (
      <div style={{ ...place, textAlign: "center", fontFamily: family }}>
        <div style={{ display: "inline-block", background: "rgba(10,10,14,.78)", borderRadius: unit * 0.02,
          padding: `${unit * 0.02 * s}px ${unit * 0.05 * s}px`, boxShadow: "0 14px 50px rgba(0,0,0,.5)",
          borderBottom: `${unit * 0.008}px solid ${accent}` }}>
          <div style={{ color: accent, fontWeight: 900, fontSize: unit * 0.13 * s, lineHeight: 1.05, fontFamily: SANS }}>{shown}</div>
          {o.sub && <div style={{ color: "#fff", fontSize: unit * 0.034 * s, fontWeight: 600, lineHeight: urdu ? 1.9 : 1.3 }}>{o.sub}</div>}
        </div>
      </div>
    );
  }

  if (o.cardKind === "quote") {
    return (
      <div style={{ ...place, width: width * 0.78, background: "rgba(10,10,14,.85)", borderRadius: unit * 0.02,
        padding: unit * 0.04 * s, boxShadow: "0 14px 50px rgba(0,0,0,.5)", fontFamily: family }}>
        <div style={{ color: accent, fontSize: unit * 0.12, lineHeight: 0.6, fontFamily: SERIF, height: unit * 0.05 }}>“</div>
        <div style={{ color: "#fff", fontSize: unit * 0.045 * s, fontStyle: urdu ? "normal" : "italic", fontWeight: 600,
          lineHeight: urdu ? 1.9 : 1.3 }}>{o.text}</div>
        {o.sub && <div style={{ color: accent, fontSize: unit * 0.03 * s, marginTop: unit * 0.015, fontWeight: 700 }}>— {o.sub}</div>}
      </div>
    );
  }

  // headline: کاغذ جیسا کارڈ، marker سے highlight ہوتی سرخی، نیچے ماخذ
  const sweep = interpolate(frame, [8, 26], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ ...place, width: width * 0.8, transform: `${place.transform} rotate(${right ? 1.2 : -1.2}deg)`,
      background: "#FAF7F0", borderRadius: unit * 0.006, padding: `${unit * 0.035 * s}px ${unit * 0.04 * s}px`,
      boxShadow: "0 20px 60px rgba(0,0,0,.55)" }}>
      <div style={{ height: unit * 0.006, width: "28%", background: accent, marginBottom: unit * 0.02 }} />
      <div style={{ fontFamily: urdu ? family : SERIF, fontWeight: 800, color: "#111", fontSize: unit * 0.05 * s,
        lineHeight: urdu ? 1.9 : 1.25 }}>
        <span style={{
          backgroundImage: `linear-gradient(${highlight}, ${highlight})`, backgroundRepeat: "no-repeat",
          backgroundSize: `${sweep}% 42%`, backgroundPosition: urdu ? "100% 85%" : "0 85%",
          boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone", padding: "0 4px",
        }}>{o.text}</span>
      </div>
      {o.sub && (
        <div style={{ marginTop: unit * 0.02, fontFamily: family, fontSize: unit * 0.026 * s, color: "#555",
          lineHeight: urdu ? 1.8 : 1.2 }}>{urdu ? "ماخذ: " : "Source: "}{o.sub}</div>
      )}
    </div>
  );
}
