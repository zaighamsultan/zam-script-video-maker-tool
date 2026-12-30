// Remotion کی composition: سائز، fps اور لمبائی props (timeline) سے آتی ہے

import { Composition } from "remotion";
import { ZamVideo } from "./ZamVideo";
import type { VideoProps } from "./types";

// Remotion Studio میں کھولنے کے لیے ایک چھوٹا نمونہ (اصل render میں Python props دیتا ہے)
const sample: VideoProps = {
  timeline: {
    format: "short", title: "Sample", language: "en", width: 1080, height: 1920, fps: 30,
    durationInFrames: 90, audio: "mix.wav",
    scenes: [{ id: 1, section: "hook", from: 0, durationInFrames: 90, clip: "seg_01.mp4", onScreenText: "Sample" }],
    words: [{ text: "Hello", start: 0.2, end: 0.8 }, { text: "world", start: 0.9, end: 1.5 }],
    font: { family: "Arial", file: null },
  },
  style: {
    template: "karaoke", seed: 1, accent: "#FFD400", transition: "fade",
    captionPosition: "lower", zoom: 1.08, font: "Arial Black",
  },
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="ZamVideo"
    component={ZamVideo}
    defaultProps={sample}
    calculateMetadata={({ props }) => ({
      width: props.timeline.width,
      height: props.timeline.height,
      fps: props.timeline.fps,
      durationInFrames: props.timeline.durationInFrames,
    })}
  />
);
