// پوری ویڈیو: تصویر، آواز، موسیقی، captions، اور editor کی تبدیلیاں
// (سینز کی ترتیب، کلپ کا شروع/zoom/روشنی/رفتار، text اور stickers)

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill, Html5Audio, Img, Sequence, continueRender, delayRender,
  interpolate, staticFile, useVideoConfig,
} from "remotion";
import { loadFont } from "@remotion/fonts";
import type { BrandProps, Edit, Style, Timeline, VideoProps } from "./types";
import { TEMPLATES } from "./templates";
import { applyCaptionStyle, applyEdit, supportsEditing, voiceActive } from "./apply-edit";
import { EffectsWrapper, Overlays } from "./overlays";
import { MotionLayers } from "./motion";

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

  // one way of drawing for every video, also when it has only real clips: moving camera, joins and names (motion/flight.ts)
  const picture = edit && <MotionLayers edit={edit} timeline={timeline} src={src} style={style} />;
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
