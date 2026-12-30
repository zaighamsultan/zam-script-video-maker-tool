// 5 caption templates۔ ہر template پوری ویڈیو کے اوپر ایک layer ہے جو
// (1) بولے جانے والے الفاظ اور (2) ہر سین کا on-screen text اپنے انداز میں دکھاتی ہے۔

import { Fragment, useMemo } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { activeAt, groupWords } from "./captions";
import type { Style, TemplateName, Timeline, TimelineScene } from "./types";

interface TemplateProps {
  timeline: Timeline;
  style: Style;
}

// ---------------------------------------------------------------- مشترک helpers

function useCaption(timeline: Timeline, maxWords: number) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const groups = useMemo(() => groupWords(timeline.words, maxWords, timeline.scenes.map((s) => s.from / timeline.fps)), [timeline, maxWords]);
  const t = frame / fps;
  const active = activeAt(groups, t);
  // لفظ شروع ہوئے کتنے frames ہوئے (pop animation کے لیے)
  const sinceWord = active ? frame - Math.round(active.word.start * fps) : 0;
  return { active, sinceWord, frame, fps };
}

function useScene(timeline: Timeline): { scene: TimelineScene | undefined; local: number } {
  const frame = useCurrentFrame();
  const scene = timeline.scenes.find((s) => frame >= s.from && frame < s.from + s.durationInFrames);
  return { scene, local: scene ? frame - scene.from : 0 };
}

/** زبان کے مطابق فونٹ اور سمت */
function textBase(timeline: Timeline, style: Style): React.CSSProperties {
  const urdu = timeline.language === "ur";
  return urdu
    ? { fontFamily: `'${timeline.font.family}', serif`, direction: "rtl", lineHeight: 2.1 }
    : { fontFamily: `'${style.font}', 'Arial Black', sans-serif`, direction: "ltr", lineHeight: 1.15 };
}

function isVertical(timeline: Timeline) {
  return timeline.height > timeline.width;
}

/** captions کی عمودی جگہ: درمیان یا نیچے */
function captionTop(timeline: Timeline, style: Style, lowerAt = 0.72) {
  if (style.captionPosition === "top") return "22%";
  return style.captionPosition === "middle" ? "48%" : `${lowerAt * 100}%`;
}

const OUTLINE = "0 0 12px rgba(0,0,0,.85), 0 4px 8px rgba(0,0,0,.9)";

/**
 * الفاظ کو اصل space کے ساتھ دکھائیں۔ اگر spans کے بیچ صرف margin ہو اور space نہ ہو
 * تو browser اردو کے دو الفاظ کو ایک لفظ سمجھ کر جوڑ دیتا ہے (مثلاً "کہخواب")۔
 */
function Words({ words, styleFor }: { words: { text: string }[]; styleFor: (i: number) => React.CSSProperties }) {
  return (
    // اردو ویڈیو میں انگریزی جملہ ہو تو اس کی ترتیب بائیں سے دائیں رہے
    <span dir={words.some((w) => /[\u0600-\u06FF]/.test(w.text)) ? undefined : "ltr"} style={{ unicodeBidi: "isolate" }}>
      <>
      {words.map((w, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <span style={styleFor(i)}>{w.text}</span>
        </Fragment>
      ))}
    </>
    </span>
  );
}

// ---------------------------------------------------------------- 1) Bold

function BoldTemplate({ timeline, style }: TemplateProps) {
  const vertical = isVertical(timeline);
  const urdu = timeline.language === "ur";
  const { active, sinceWord, fps } = useCaption(timeline, 1);
  const { scene, local } = useScene(timeline);
  const pop = spring({ frame: sinceWord, fps, config: { damping: 12, stiffness: 200 }, durationInFrames: 8 });
  const size = (vertical ? 120 : 110) * (style.captionScale ?? 1);

  return (
    <AbsoluteFill>
      <SceneTitle scene={scene} local={local} timeline={timeline} style={style} variant="top" />
      {active && (
        <div
          style={{
            ...textBase(timeline, style),
            position: "absolute", left: 0, right: 0, top: captionTop(timeline, style, 0.62),
            textAlign: "center", fontSize: urdu ? size * 1.1 : size, fontWeight: 900,
            color: active.index % 2 === 0 ? "white" : style.accent,
            textTransform: urdu ? "none" : "uppercase", textShadow: OUTLINE,
            WebkitTextStroke: urdu ? undefined : "4px black", paintOrder: "stroke fill",
            transform: `translateY(-50%) scale(${0.7 + 0.3 * pop})`,
          }}
        >
          {active.word.text}
        </div>
      )}
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 2) Karaoke

function KaraokeTemplate({ timeline, style }: TemplateProps) {
  const vertical = isVertical(timeline);
  const urdu = timeline.language === "ur";
  const { active } = useCaption(timeline, vertical ? 3 : 5);
  const { scene, local } = useScene(timeline);
  const size = (vertical ? 78 : 64) * (style.captionScale ?? 1);

  return (
    <AbsoluteFill>
      <SceneTitle scene={scene} local={local} timeline={timeline} style={style} variant="top" />
      {active && (
        <div
          style={{
            ...textBase(timeline, style),
            position: "absolute", left: "6%", right: "6%", top: captionTop(timeline, style),
            textAlign: "center", fontSize: urdu ? size * 1.15 : size, fontWeight: 800, color: "white",
            textShadow: OUTLINE, transform: "translateY(-50%)",
          }}
        >
          <Words
            words={active.group.words}
            styleFor={(i) => ({
              color: i === active.index ? style.accent : "white",
              display: "inline-block",
              transform: i === active.index ? "scale(1.1)" : undefined,
            })}
          />
        </div>
      )}
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 3) Documentary

function DocumentaryTemplate({ timeline, style }: TemplateProps) {
  const vertical = isVertical(timeline);
  const urdu = timeline.language === "ur";
  const { active } = useCaption(timeline, vertical ? 6 : 9);
  const { scene, local } = useScene(timeline);
  const size = (vertical ? 54 : 46) * (style.captionScale ?? 1);

  return (
    <AbsoluteFill>
      {/* اوپر نیچے ہلکی سی سیاہی: cinematic احساس */}
      <AbsoluteFill style={{ background: "linear-gradient(transparent 60%, rgba(0,0,0,.65))" }} />
      <SceneTitle scene={scene} local={local} timeline={timeline} style={style} variant="card" />
      {active && (
        <div
          style={{
            position: "absolute", left: 0, right: 0, bottom: vertical ? "14%" : "7%",
            display: "flex", justifyContent: "center",
          }}
        >
          <div
            style={{
              ...textBase(timeline, { ...style, font: style.font }),
              maxWidth: "86%", padding: "0.35em 0.8em", background: "rgba(0,0,0,.55)",
              color: "#f5f5f0", fontSize: urdu ? size * 1.15 : size, textAlign: "center",
              fontFamily: urdu ? textBase(timeline, style).fontFamily : `'${style.font}', Georgia, serif`,
            }}
          >
            {active.group.words.map((w) => w.text).join(" ")}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 4) Minimal

function MinimalTemplate({ timeline, style }: TemplateProps) {
  const vertical = isVertical(timeline);
  const urdu = timeline.language === "ur";
  const { active } = useCaption(timeline, vertical ? 4 : 7);
  const { scene, local } = useScene(timeline);
  const size = (vertical ? 50 : 40) * (style.captionScale ?? 1);

  return (
    <AbsoluteFill>
      <SceneTitle scene={scene} local={local} timeline={timeline} style={style} variant="pill" />
      {active && (
        <div
          style={{
            position: "absolute", left: 0, right: 0, top: captionTop(timeline, style, 0.8),
            display: "flex", justifyContent: "center", transform: "translateY(-50%)",
          }}
        >
          <div
            style={{
              ...textBase(timeline, style), fontWeight: 600, fontSize: urdu ? size * 1.2 : size,
              color: "white", background: "rgba(20,20,20,.6)", borderRadius: 18,
              padding: "0.3em 0.7em", maxWidth: "84%", textAlign: "center",
            }}
          >
            <Words
              words={active.group.words}
              styleFor={(i) => ({
                borderBottom: i === active.index ? `4px solid ${style.accent}` : "4px solid transparent",
              })}
            />
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 5) News

function NewsTemplate({ timeline, style }: TemplateProps) {
  const vertical = isVertical(timeline);
  const urdu = timeline.language === "ur";
  const { active } = useCaption(timeline, vertical ? 4 : 7);
  const { scene, local } = useScene(timeline);
  const size = (vertical ? 56 : 46) * (style.captionScale ?? 1);

  return (
    <AbsoluteFill>
      <SceneTitle scene={scene} local={local} timeline={timeline} style={style} variant="bar" />
      {active && (
        <div
          style={{
            position: "absolute", left: "5%", right: "5%", bottom: vertical ? "12%" : "8%",
            display: "flex", justifyContent: "center",
          }}
        >
          <div
            style={{
              ...textBase(timeline, style), fontWeight: 700, fontSize: urdu ? size * 1.15 : size,
              background: "white", color: "#111", padding: "0.25em 0.6em", borderRadius: 6,
              borderLeft: urdu ? undefined : `14px solid ${style.accent}`,
              borderRight: urdu ? `14px solid ${style.accent}` : undefined,
              boxShadow: "0 6px 20px rgba(0,0,0,.4)", textAlign: "center",
            }}
          >
            <Words
              words={active.group.words}
              styleFor={(i) => ({
                padding: "0 0.1em", borderRadius: 4,
                background: i === active.index ? style.accent : "transparent",
              })}
            />
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- 6) Heritage: نیچے ایک لائن، بولے جانے والے لفظ کے گرد border

function HeritageTemplate({ timeline, style }: TemplateProps) {
  const vertical = isVertical(timeline);
  const urdu = timeline.language === "ur";
  const { active } = useCaption(timeline, vertical ? 4 : 7);
  const { scene, local } = useScene(timeline);
  const scale = style.captionScale ?? 1;
  // لمبی لائن خود چھوٹی ہو جائے، مگر ایک ہی لائن رہے
  const letters = active ? active.group.words.reduce((n, w) => n + w.text.length + 1.6, 0) : 1;
  const size = Math.min((vertical ? 60 : 54) * scale, (timeline.width * 0.9) / (letters * 0.54));
  const place = style.captionPosition === "top" ? { top: "16%" } : style.captionPosition === "middle" ? { top: "48%" } : { bottom: vertical ? "13%" : "5%" };
  return (
    <AbsoluteFill>
      <SceneTitle scene={scene} local={local} timeline={timeline} style={style} variant="classic" />
      {active && (
        <div style={{ position: "absolute", left: 0, right: 0, ...place, display: "flex", justifyContent: "center" }}>
          <div style={{
            ...textBase(timeline, style), fontWeight: 700, fontSize: urdu ? size * 1.1 : size, color: "#FFF8E7", whiteSpace: "nowrap",
            textShadow: "0 0 5px rgba(0,0,0,.95), 0 2px 5px rgba(0,0,0,.95), 0 0 24px rgba(0,0,0,.75)",
          }}>
            <Words
              words={active.group.words}
              styleFor={(i) => ({
                padding: "0.02em 0.2em 0.06em", borderRadius: "0.22em", boxDecorationBreak: "clone",
                boxShadow: i === active.index ? `0 0 0 ${size * 0.06}px ${style.accent}, 0 0 16px rgba(0,0,0,.6)` : undefined,
              })}
            />
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- سین کا عنوان (on-screen text)

interface TitleProps {
  scene: TimelineScene | undefined;
  local: number;
  timeline: Timeline;
  style: Style;
  variant: "top" | "card" | "pill" | "bar" | "classic";
}

function SceneTitle({ scene, local, timeline, style, variant }: TitleProps) {
  const { fps } = useVideoConfig();
  if (!scene?.onScreenText.trim()) return null;
  const vertical = isVertical(timeline);
  const urdu = timeline.language === "ur";
  const base = textBase(timeline, style);
  const show = Math.round(2.5 * fps); // پہلے 2.5 سیکنڈ
  const fade = interpolate(local, [0, 6, show - 6, show], [0, 1, 1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

  if (variant === "bar") {
    // News: پورے سین میں اوپر headline پٹی
    const slide = interpolate(local, [0, 8], [-100, 0], { extrapolateRight: "clamp" });
    return (
      <div
        style={{
          ...base, position: "absolute", top: vertical ? "7%" : "6%", left: 0,
          transform: `translateX(${urdu ? -slide : slide}%)`, background: style.accent, color: "#111",
          fontWeight: 900, fontSize: vertical ? 58 : 48, padding: "0.15em 0.8em 0.15em 1em",
          textTransform: urdu ? "none" : "uppercase", maxWidth: "90%",
          ...(urdu ? { right: 0, left: "auto" } : {}),
        }}
      >
        {scene.onScreenText}
      </div>
    );
  }

  if (local > show) return null;

  if (variant === "classic") {
    // Heritage: پرانی فلم کے عنوان جیسا؛ دونوں طرف باریک سنہری لکیر
    const open = interpolate(local, [0, 16], [0, 1], { extrapolateRight: "clamp" });
    const rule = (side: string): React.CSSProperties => ({ flex: `0 1 ${160 * open}px`, height: 2, background: `linear-gradient(to ${side}, #D9B36A, transparent)` });
    return (
      <div style={{ position: "absolute", top: vertical ? "11%" : "7%", left: "4%", right: "4%", display: "flex", alignItems: "center", justifyContent: "center", gap: 26, opacity: fade * open }}>
        <div style={rule("left")} />
        <div style={{ ...base, fontFamily: urdu ? base.fontFamily : "'Palatino Linotype', Georgia, serif", fontWeight: 700, color: "#FBEFD2", fontSize: vertical ? 70 : 64,
          lineHeight: urdu ? 1.9 : 1.25, textAlign: "center", textShadow: "0 3px 16px rgba(0,0,0,.85), 0 0 3px rgba(0,0,0,.9)" }}>{scene.onScreenText}</div>
        <div style={rule("right")} />
      </div>
    );
  }

  if (variant === "card") {
    // Documentary: درمیان میں serif عنوان، پیچھے ہلکی سیاہی
    return (
      <AbsoluteFill style={{ background: `rgba(0,0,0,${0.35 * fade})`, justifyContent: "center", alignItems: "center" }}>
        <div
          style={{
            ...base, opacity: fade, color: "white", fontSize: vertical ? 84 : 76, letterSpacing: urdu ? 0 : "0.08em",
            fontFamily: urdu ? base.fontFamily : `'${style.font}', Georgia, serif`, textAlign: "center",
            maxWidth: "80%", textShadow: OUTLINE,
          }}
        >
          {scene.onScreenText}
          <div style={{ height: 4, width: "40%", margin: "0.3em auto 0", background: style.accent }} />
        </div>
      </AbsoluteFill>
    );
  }

  if (variant === "pill") {
    // Minimal: اوپر کونے میں چھوٹا لیبل
    return (
      <div
        style={{
          ...base, position: "absolute", top: "6%", [urdu ? "right" : "left"]: "6%", opacity: fade,
          background: style.accent, color: "#111", fontWeight: 700, fontSize: vertical ? 40 : 34,
          padding: "0.2em 0.6em", borderRadius: 999,
        }}
      >
        {scene.onScreenText}
      </div>
    );
  }

  // top: اوپر درمیان میں بڑا عنوان
  return (
    <div
      style={{
        ...base, position: "absolute", top: vertical ? "11%" : "8%", left: "6%", right: "6%",
        textAlign: "center", opacity: fade, color: "white", fontWeight: 900,
        fontSize: vertical ? 96 : 80, textShadow: OUTLINE,
        transform: `translateY(${(1 - fade) * -20}px)`,
      }}
    >
      {scene.onScreenText}
    </div>
  );
}

export const TEMPLATES: Record<TemplateName, React.FC<TemplateProps>> = {
  bold: BoldTemplate,
  karaoke: KaraokeTemplate,
  documentary: DocumentaryTemplate,
  minimal: MinimalTemplate,
  news: NewsTemplate,
  heritage: HeritageTemplate,
};
