// پوری ویڈیو: بی رول سینز (transitions + Ken Burns zoom)، آواز، موسیقی، captions، اور editor کی تبدیلیاں
// (سینز کی ترتیب، کلپ کا شروع/zoom/روشنی/رفتار، text اور stickers)

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill, Html5Audio, Img, OffthreadVideo, Sequence, continueRender, delayRender,
  interpolate, staticFile, useCurrentFrame, useVideoConfig,
} from "remotion";
import { loadFont } from "@remotion/fonts";
import type { BrandProps, ClipEdit, Edit, Style, Timeline, TimelineScene, VideoProps } from "./types";
import { TEMPLATES } from "./templates";
import { applyCaptionStyle, applyEdit, supportsEditing, voiceActive } from "./apply-edit";
import { EffectsWrapper, Overlays } from "./overlays";
import { MotionLayers } from "./motion";

const TRANSITION_FRAMES = 10;

/** فائل کا پتہ: preview میں backend URL، render میں Remotion کا public فولڈر */
export function useAssetSrc(assetBase?: string) {
  return useCallback(
    (name: string) => (assetBase ? `${assetBase}/${name}` : staticFile(name)),
    [assetBase],
  );
}

export const ZamVideo: React.FC<VideoProps> = ({ timeline: raw, style: rawStyle, assetBase, brand, edit, musicSrc, mediaBase, layer, cardId }) => {
  const src = useAssetSrc(assetBase);
  const timeline = useMemo(() => applyEdit(raw, edit), [raw, edit]);
  const style = useMemo(() => applyCaptionStyle(rawStyle, edit), [rawStyle, edit]);
  useCustomFont(timeline, src);
  const Captions = TEMPLATES[style.template] ?? TEMPLATES.karaoke;
  const perSceneAudio = supportsEditing(timeline);
  const voiceVolume = edit?.voiceVolume ?? 1;
  // 3D ویڈیو: سب clips بھی 3D سفر کے اندر چلتی ہیں (motion/flight.ts)، اس لیے سیدھی تہہ کی ضرورت نہیں
  const flying = !!edit?.overlays.some((o) => o.type === "motion" && !o.hidden);

  const picture = (
    <>
      {!flying && timeline.scenes.map((scene, i) => {
        const last = i === timeline.scenes.length - 1;
        // اگلا سین آتے وقت یہ سین تھوڑی دیر پیچھے نظر آتا رہے
        const tail = last ? 0 : TRANSITION_FRAMES;
        return (
          <Sequence key={scene.id} from={scene.from} durationInFrames={scene.durationInFrames + tail}>
            <SceneClip
              scene={scene} style={style} src={src(scene.clip)} first={i === 0} cutSrc={src}
              clipEdit={edit?.clips[String(scene.id)]}
            />
          </Sequence>
        );
      })}
      {edit && flying && <MotionLayers edit={edit} timeline={timeline} src={src} style={style} />}
    </>
  );
  if (layer === "captions") return <Captions timeline={timeline} style={style} />;
  if (layer === "card") return <Overlays overlays={(edit?.overlays ?? []).filter((o) => o.id === cardId)} timeline={timeline} mediaBase={mediaBase} />;
  if (layer === "picture") return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <EffectsWrapper overlays={edit?.overlays ?? []} timeline={timeline}>
        {picture}
      </EffectsWrapper>
      <Overlays overlays={(edit?.overlays ?? []).filter((o) => o.type === "vfx")} timeline={timeline} mediaBase={mediaBase} />
    </AbsoluteFill>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <EffectsWrapper overlays={edit?.overlays ?? []} timeline={timeline}>
        {picture}
      </EffectsWrapper>

      {!edit?.captions.hidden && <Captions timeline={timeline} style={style} />}
      {edit && <Overlays overlays={edit.overlays} timeline={timeline} mediaBase={mediaBase} />}
      {brand?.logo && <BrandLogo brand={brand} src={/^(\/|https?:)/.test(brand.logo) ? brand.logo : src(brand.logo)} />}

      {/* آواز: ہر سین کی الگ (ترتیب بدل سکے)، ورنہ پرانی تیاری والی پوری آواز */}
      {perSceneAudio
        ? timeline.scenes.map((scene) => (
          <Sequence key={`a${scene.id}`} from={scene.from} durationInFrames={scene.durationInFrames}>
            <Html5Audio src={src(scene.audio!)} volume={voiceVolume} />
          </Sequence>
        ))
        : <Html5Audio src={src(timeline.audio)} volume={voiceVolume} />}

      {edit?.music.file && (
        <Music
          src={musicSrc ?? src(edit.music.file)}
          music={edit.music}
          timeline={timeline}
        />
      )}
    </AbsoluteFill>
  );
};

/** پس منظر کی موسیقی: آواز بولتے وقت خود آہستہ (ducking) */
function Music({ src, music, timeline }: { src: string; music: Edit["music"]; timeline: Timeline }) {
  const { fps, durationInFrames } = useVideoConfig();
  const fadeOut = Math.min(fps * 2, durationInFrames);
  return (
    <Html5Audio
      src={src}
      loop
      volume={(f) => {
        const duck = music.ducking && voiceActive(timeline.words, f / fps) ? 0.35 : 1;
        // آخری 2 سیکنڈ میں fade out
        const fade = interpolate(f, [durationInFrames - fadeOut, durationInFrames], [1, 0], {
          extrapolateLeft: "clamp", extrapolateRight: "clamp",
        });
        return music.volume * duck * fade;
      }}
    />
  );
}

function SceneClip({ scene, style, src, first, clipEdit, cutSrc }: {
  scene: TimelineScene; style: Style; src: string; first: boolean; clipEdit?: ClipEdit; cutSrc: (f: string) => string;
}) {
  const frame = useCurrentFrame();
  const { width, fps } = useVideoConfig();
  const total = scene.durationInFrames + TRANSITION_FRAMES;
  const zoom = clipEdit?.zoom ?? style.zoom;
  const transition = clipEdit?.transition ?? style.transition;

  // Ken Burns: کلپ آہستہ آہستہ بڑا ہو (ہر دوسرا سین الٹا، تاکہ یکسانیت نہ لگے)
  const grow = scene.id % 2 === 0;
  const scale = interpolate(frame, [0, total], grow ? [1, zoom] : [zoom, 1], { extrapolateRight: "clamp" });

  // سین کے شروع میں transition (پہلے سین پر نہیں)
  const t = first ? 1 : interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], { extrapolateRight: "clamp" });
  let opacity = 1;
  let translateX = 0;
  let enterScale = 1;
  if (transition === "fade") opacity = t;
  if (transition === "slide") translateX = (1 - t) * width;
  if (transition === "zoom") {
    opacity = t;
    enterScale = interpolate(t, [0, 1], [1.25, 1]);
  }

  // کلپ کا شروع کا نقطہ اور رفتار؛ کلپ کی لمبائی سے آگے نہ جائیں
  const speed = clipEdit?.speed ?? 1;
  const maxTrim = Math.max(0, (scene.clipSeconds ?? 0) - (total / fps) * speed);
  const trim = Math.min(clipEdit?.trimStart ?? 0, maxTrim);

  return (
    <AbsoluteFill style={{ opacity, transform: `translateX(${translateX}px)`, overflow: "hidden" }}>
      <OffthreadVideo
        src={src}
        muted
        trimBefore={trim > 0 ? Math.round(trim * fps) : undefined}
        playbackRate={speed}
        style={{
          width: "100%", height: "100%", objectFit: "cover",
          transform: `scale(${scale * enterScale})`,
          filter: clipEdit && clipEdit.brightness !== 1 ? `brightness(${clipEdit.brightness})` : undefined,
        }}
      />
      {/* fast cuts: اسی سین کے اگلے shots (سیدھا cut، ہر ایک کا اپنا ہلکا zoom) */}
      {(scene.cuts ?? []).map((c, k, all) => {
        const from = Math.round(c.at * fps);
        const until = k + 1 < all.length ? Math.round(all[k + 1].at * fps) : total;
        if (until <= from) return null;
        return (
          <Sequence key={c.clip} from={from} durationInFrames={until - from} layout="none">
            <CutShot src={cutSrc(c.clip)} frames={until - from} grow={(scene.id + k) % 2 === 1} zoom={zoom}
              brightness={clipEdit?.brightness} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}

function CutShot({ src, frames, grow, zoom, brightness }: {
  src: string; frames: number; grow: boolean; zoom: number; brightness?: number;
}) {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, frames], grow ? [1, zoom] : [zoom, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <OffthreadVideo src={src} muted style={{
        width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})`,
        filter: brightness && brightness !== 1 ? `brightness(${brightness})` : undefined,
      }} />
    </AbsoluteFill>
  );
}

/** Brand Kit کا logo کونے میں (چوڑائی فریم کا 12%) */
function BrandLogo({ brand, src }: { brand: BrandProps; src: string }) {
  const { width } = useVideoConfig();
  const margin = Math.round(width * 0.035);
  const [vertical, horizontal] = brand.position.split("-") as ["top" | "bottom", "left" | "right"];
  return (
    <Img
      src={src}
      style={{
        position: "absolute", width: width * 0.12, opacity: brand.opacity,
        [vertical]: margin, [horizontal]: margin,
      }}
    />
  );
}

/** اردو نستعلیق فونٹ assets فولڈر سے لوڈ کریں؛ لوڈ ہونے تک render رکا رہے */
function useCustomFont(timeline: Timeline, src: (name: string) => string) {
  const file = timeline.font.file;
  const [handle] = useState(() => (file ? delayRender("Loading font") : null));
  useEffect(() => {
    if (!file || handle === null) return;
    loadFont({ family: timeline.font.family, url: src(file) })
      .catch((e) => console.error("Font load failed", e))
      .finally(() => continueRender(handle));
  }, [file, handle, timeline.font.family, src]);
}
