// Editor کی layers (Canva کی طرح، ترتیب = اوپر نیچے): text، sticker، shape، تصویر/ویڈیو، SFX اور VFX۔
// کچھ VFX (shake، zoom punch، glitch، blur، black & white) نیچے کی ویڈیو کو بدلتے ہیں: وہ EffectsWrapper میں ہیں۔

import { useCallback } from "react";
import {
  AbsoluteFill, Html5Audio, Img, OffthreadVideo, Sequence, interpolate, random, spring, staticFile,
  useCurrentFrame, useVideoConfig,
} from "remotion";
import type { Overlay, Timeline, VfxName } from "./types";
import { ExplainerCard } from "./cards";

type MediaBase = { layers: string; sfx: string } | null | undefined;

/** layer کا اصل شروع (سین سے جڑی ہو تو اس سین کی موجودہ جگہ سے) */
export function layerStart(o: Overlay, timeline: Timeline) {
  if (o.anchorScene != null) {
    const s = timeline.scenes.find((x) => x.id === o.anchorScene);
    if (s) return s.from / timeline.fps + (o.offset ?? 0);
  }
  return o.start;
}

export function useMediaSrc(mediaBase: MediaBase) {
  return useCallback((src: string) => {
    if (src.startsWith("layer:")) {
      const f = src.slice(6);
      return mediaBase ? `${mediaBase.layers}/${f}` : staticFile(`layers/${f}`);
    }
    if (src.startsWith("sfx:")) {
      const n = src.slice(4);
      return mediaBase ? `${mediaBase.sfx}/${n}.wav` : staticFile(`sfx/${n}.wav`);
    }
    return src;
  }, [mediaBase]);
}

// VFX جو نیچے کی ویڈیو کو بدلتے ہیں (باقی اوپر کی تہہ ہیں)
const TRANSFORM_VFX: VfxName[] = ["shake", "zoom_punch", "glitch", "blur_in", "bw"];

export function Overlays({ overlays, timeline, mediaBase }: { overlays: Overlay[]; timeline: Timeline; mediaBase: MediaBase }) {
  const { fps } = useVideoConfig();
  const mediaSrc = useMediaSrc(mediaBase);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {overlays.filter((o) => !o.hidden).map((o) => {
        if (o.type === "motion") return null; // بی رول کے ساتھ، captions کے نیچے (MotionLayers)
        if (o.type === "vfx" && TRANSFORM_VFX.includes(o.effect ?? "flash")) return null;
        const from = Math.round(layerStart(o, timeline) * fps);
        const frames = Math.max(1, Math.round(o.duration * fps));
        return (
          <Sequence key={o.id} from={from} durationInFrames={frames}>
            <Layer o={o} urdu={timeline.language === "ur"} font={timeline.font.family} mediaSrc={mediaSrc} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}

function Layer({ o, urdu, font, mediaSrc }: { o: Overlay; urdu: boolean; font: string; mediaSrc: (s: string) => string }) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const total = Math.round(o.duration * fps);

  if (o.type === "sfx") {
    if (!o.src) return null;
    // "amb_" = پوری ویڈیو کا ہلکا ماحول (ہوا، بارش): دہراتا رہے، اور شروع/آخر میں نرم
    if (!o.src.startsWith("sfx:amb_")) return <Html5Audio src={mediaSrc(o.src)} volume={o.volume ?? 1} />;
    return <Html5Audio loop src={mediaSrc(o.src)} volume={(f) => (o.volume ?? 1) * Math.max(0, Math.min(1, f / fps, (total - f) / fps))} />;
  }
  if (o.type === "vfx") return <OverlayVfx o={o} frame={frame} total={total} />;
  if (o.type === "card") return <ExplainerCard o={o} urdu={urdu} font={font} />;

  // ظاہر ہونے اور جانے کی animation
  const out = interpolate(frame, [total - 6, total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  let opacity = out * (o.opacity ?? 1);
  let scale = 1;
  let dy = 0;
  if (o.animation === "fade") opacity *= interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  if (o.animation === "pop") scale = spring({ frame, fps, config: { damping: 12, stiffness: 180 } });
  if (o.animation === "slide") dy = interpolate(frame, [0, 10], [height * 0.05, 0], { extrapolateRight: "clamp" });

  const box: React.CSSProperties = {
    position: "absolute", left: o.x * width, top: o.y * height + dy,
    transform: `translate(-50%, -50%) scale(${scale})`, opacity,
  };

  if (o.type === "media" && o.src) {
    const w = (o.width ?? 0.4) * width;
    // facecam: گول (circle) میں چوڑائی = اونچائی؛ border کی موٹائی فریم کے حساب سے
    const circle = o.mask === "circle";
    const radius = circle ? "50%" : o.mask === "rounded" ? Math.max(0.12, o.radius ?? 0) * w : (o.radius ?? 0) * w;
    const border = (o.borderWidth ?? 0) > 0 ? `${Math.round((o.borderWidth ?? 0) * width)}px solid ${o.borderColor ?? "#FFFFFF"}` : undefined;
    const style: React.CSSProperties = {
      ...box, width: w, height: circle ? w : undefined, aspectRatio: circle ? "1 / 1" : undefined,
      borderRadius: radius, objectFit: "cover", border, boxSizing: "border-box",
      boxShadow: "0 10px 30px rgba(0,0,0,.45)",
    };
    return o.mediaKind === "video"
      ? <OffthreadVideo src={mediaSrc(o.src)} volume={o.volume ?? 0} style={style} />
      : o.mediaKind === "audio"
        ? <Html5Audio src={mediaSrc(o.src)} volume={o.volume ?? 1} />
        : <Img src={mediaSrc(o.src)} style={style} />;
  }

  if (o.type === "shape") return <Shape o={o} style={box} width={width} />;

  // text اور sticker
  const base = Math.min(width, height) * (o.type === "sticker" ? 0.14 : 0.06) * o.size;
  return (
    <div
      style={{
        ...box, fontSize: base, lineHeight: urdu ? 1.9 : 1.15, fontWeight: 800, color: o.color,
        fontFamily: urdu ? `'${font}', serif` : "'Arial Black', 'Segoe UI', sans-serif",
        direction: urdu ? "rtl" : "ltr", textAlign: "center", whiteSpace: "pre-wrap", maxWidth: width * 0.9,
        background: o.background ?? undefined, padding: o.background ? "0.15em 0.5em" : undefined,
        borderRadius: o.background ? "0.3em" : undefined,
        textShadow: o.background || o.type === "sticker" ? undefined : "0 4px 12px rgba(0,0,0,.8)",
      }}
    >
      {o.text}
    </div>
  );
}

function Shape({ o, style, width }: { o: Overlay; style: React.CSSProperties; width: number }) {
  const w = (o.width ?? 0.4) * width;
  const thick = Math.max(4, width * 0.008 * o.size);
  if (o.shape === "arrow") {
    return (
      <svg style={{ ...style, width: w, height: w * 0.3, overflow: "visible" }} viewBox="0 0 100 30">
        <line x1="2" y1="15" x2="82" y2="15" stroke={o.color} strokeWidth={6 * o.size} strokeLinecap="round" />
        <polygon points="78,3 98,15 78,27" fill={o.color} />
      </svg>
    );
  }
  if (o.shape === "line") return <div style={{ ...style, width: w, height: thick, background: o.color, borderRadius: thick }} />;
  const h = o.shape === "circle" ? w : w * 0.6;
  return (
    <div
      style={{
        ...style, width: w, height: h, borderRadius: o.shape === "circle" ? "50%" : (o.radius ?? 0.05) * w,
        border: `${thick}px solid ${o.color}`, background: o.background ?? "transparent",
      }}
    />
  );
}

/** اوپر کی تہہ والے VFX */
function OverlayVfx({ o, frame, total }: { o: Overlay; frame: number; total: number }) {
  const k = o.intensity ?? 0.6;
  const t = total > 1 ? frame / (total - 1) : 1;
  switch (o.effect) {
    case "flash":
      return <AbsoluteFill style={{ background: "white", opacity: k * interpolate(t, [0, 0.15, 1], [0, 1, 0], { extrapolateRight: "clamp" }) }} />;
    case "light_leak":
      return (
        <AbsoluteFill style={{
          mixBlendMode: "screen", opacity: k * Math.sin(Math.PI * t),
          background: `radial-gradient(circle at ${20 + 60 * t}% 30%, rgba(255,170,60,.9), rgba(255,60,90,.4) 35%, transparent 65%)`,
        }} />
      );
    case "film_burn":
      return (
        <AbsoluteFill style={{
          mixBlendMode: "screen", opacity: k * (0.6 + 0.4 * random(`fb${frame}`)) * Math.sin(Math.PI * t),
          background: "radial-gradient(ellipse at 90% 50%, rgba(255,120,0,.95), rgba(255,40,0,.5) 30%, transparent 60%)",
        }} />
      );
    case "vignette":
      return <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,${0.85 * k}) 100%)` }} />;
    case "letterbox":
      return (
        <AbsoluteFill>
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: `${12 * k}%`, background: "black" }} />
          <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: `${12 * k}%`, background: "black" }} />
        </AbsoluteFill>
      );
    case "tint":
      return <AbsoluteFill style={{ background: o.color, mixBlendMode: "color", opacity: k }} />;
    default:
      return null;
  }
}

/** نیچے کی ویڈیو کو بدلنے والے VFX (shake، zoom punch، glitch، blur in، black & white) */
export function EffectsWrapper({ overlays, timeline, children }: { overlays: Overlay[]; timeline: Timeline; children: React.ReactNode }) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const now = frame / fps;
  let tx = 0;
  let ty = 0;
  let scale = 1;
  const filters: string[] = [];
  let rgb = 0;

  for (const o of overlays) {
    if (o.hidden || o.type !== "vfx" || !TRANSFORM_VFX.includes(o.effect ?? "flash")) continue;
    const start = layerStart(o, timeline);
    if (now < start || now >= start + o.duration) continue;
    const t = (now - start) / o.duration;
    const k = o.intensity ?? 0.6;
    switch (o.effect) {
      case "shake":
        tx += (random(`sx${frame}`) - 0.5) * width * 0.03 * k;
        ty += (random(`sy${frame}`) - 0.5) * width * 0.03 * k;
        break;
      case "zoom_punch":
        scale *= 1 + 0.18 * k * interpolate(t, [0, 0.15, 1], [0, 1, 0], { extrapolateRight: "clamp" });
        break;
      case "glitch":
        if (random(`g${Math.floor(frame / 2)}`) < 0.6) {
          tx += (random(`gx${frame}`) - 0.5) * width * 0.04 * k;
          rgb = 6 * k;
          filters.push(`hue-rotate(${Math.round(random(`gh${frame}`) * 90 * k)}deg)`);
        }
        break;
      case "blur_in":
        filters.push(`blur(${(1 - t) * 20 * k}px)`);
        break;
      case "bw":
        filters.push(`grayscale(${k})`);
        break;
    }
  }

  return (
    <AbsoluteFill
      style={{
        transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
        filter: filters.length ? filters.join(" ") : undefined,
        // glitch: رنگوں کو تھوڑا الگ کرنے کا احساس
        boxShadow: rgb ? `inset ${rgb}px 0 0 rgba(255,0,0,.25), inset -${rgb}px 0 0 rgba(0,255,255,.25)` : undefined,
      }}
    >
      {children}
    </AbsoluteFill>
  );
}
