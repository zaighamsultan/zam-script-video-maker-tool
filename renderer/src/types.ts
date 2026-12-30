// Python (zam/pipeline.py) جو timeline.json لکھتا ہے، اس کی شکل۔
// Remotion render اور UI کا live preview دونوں یہی props لیتے ہیں۔

export interface TimelineScene {
  id: number;
  section: "hook" | "body" | "your_take" | "ending";
  from: number; // frame جہاں سین شروع ہوتا ہے
  durationInFrames: number;
  clip: string; // assets فولڈر میں فائل کا نام
  onScreenText: string;
  clipSeconds?: number; // کلپ کتنا لمبا ہے (editor: شروع کا نقطہ آگے کرنے کی گنجائش)
  audio?: string; // اس سین کی اپنی آواز (ترتیب بدلنے کے لیے)
  words?: TimelineWord[]; // اس سین کے الفاظ، سین کے شروع سے
  label?: string; // clip کا نام، اسکرین پر
  opens?: Opening; // یہ سین اگلے سے کیسے جڑے
  camera?: "in" | "out" | "left" | "right"; // اس سین کی تصویروں پر کیمرہ
  cuts?: { clip: string; at: number; label?: string }[]; // fast cuts: سین کے اندر مزید کلپس (at = سین کے شروع سے سیکنڈ)
}

export interface TimelineWord {
  text: string;
  start: number; // سیکنڈ، ویڈیو کے شروع سے
  end: number;
  raw?: string; // اسکرپٹ میں لفظ جیسا لکھا تھا (Roman captions میں)
}

export interface Timeline {
  format: "short" | "long";
  title: string;
  language: "en" | "ur";
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  audio: string;
  scenes: TimelineScene[];
  words: TimelineWord[];
  font: { family: string; file: string | null };
}

export type TemplateName = "bold" | "karaoke" | "documentary" | "minimal" | "news" | "heritage";

/** Variation Engine (zam/variation.py) کا چنا ہوا انداز */
export interface Style {
  template: TemplateName;
  seed: number;
  accent: string;
  transition: "cut" | "fade" | "slide" | "zoom";
  captionPosition: "lower" | "middle" | "top";
  captionScale?: number; // editor: captions کا سائز
  zoom: number;
  font: string;
  edit?: EditLook;
}

/** اصلی فوٹیج کی editing کا انداز (motion/footage.tsx)؛ ہر ویڈیو کو نیا */
export type EditLook = "cinema" | "album" | "wall" | "archive";

/** ایک اصلی تصویر یا clip */
export interface MotionPicture { src: string; mediaKind?: "image" | "video" | null; aspect?: number | null; credit?: string }

/** Brand Kit کا logo (render میں assets کی فائل کا نام، preview میں پورا URL) */
export interface BrandProps {
  logo: string;
  position: "top-right" | "top-left" | "bottom-right" | "bottom-left";
  opacity: number;
}

// ---------------------------------------------------------------- Timeline editor (zam/editing.py)

export type Transition = Style["transition"];

export interface ClipEdit {
  trimStart: number; // کلپ کہاں سے شروع ہو (سیکنڈ)
  zoom: number | null;
  transition: Transition | null;
  brightness: number;
  speed: number;
}

export type VfxName =
  | "flash" | "shake" | "zoom_punch" | "glitch" | "blur_in" | "light_leak" | "vignette"
  | "letterbox" | "tint" | "film_burn" | "bw";

/** 3D concept scenes (motion/scenes.tsx) */
export type MotionKind = "history" | "compare" | "network" | "generations" | "compress" | "crowd" | "paths" | "door" | "gallery" | "footage" | "tv" | "monument" | "window" | "collapse" | "sun" | "evolution" | "travel";

/** Editor کی ایک layer (Canva کی طرح) */
/** ایک منظر اگلے سے کیسے جڑتا ہے (motion/bridge.tsx)۔ پہلے چار: چیز کھلتی ہے اور اگلا منظر اس کے اندر سے نکلتا ہے */
export type Opening = "light" | "crack" | "door" | "burn" | "follow" | "rise" | "back" | "match" | "pass";

export interface Overlay {
  id: string;
  type: "text" | "sticker" | "shape" | "media" | "sfx" | "vfx" | "card" | "motion";
  text: string;
  start: number; // سیکنڈ
  duration: number;
  x: number; // 0..1، درمیان کا نقطہ
  y: number;
  size: number;
  color: string;
  background: string | null;
  animation: "none" | "fade" | "pop" | "slide";
  shape?: "rect" | "circle" | "line" | "arrow";
  src?: string; // "layer:<file>" یا "sfx:<name>"
  mediaKind?: "image" | "video" | "audio" | null;
  width?: number; // فریم کی چوڑائی کا حصہ
  opacity?: number;
  radius?: number;
  volume?: number;
  effect?: VfxName;
  intensity?: number;
  anchorScene?: number | null; // اس سین سے جڑی (سین ہلے تو ساتھ ہلے)
  offset?: number; // سین کے شروع سے سیکنڈ
  hidden?: boolean;
  mask?: "none" | "circle" | "rounded"; // facecam: گول یا گول کونوں والی
  borderWidth?: number; // فریم کی چوڑائی کا حصہ
  borderColor?: string;
  cardKind?: "date" | "place" | "stat" | "headline" | "quote" | "name"; // explainer card
  sub?: string;
  motion?: MotionKind; // 3D منظر
  items?: ({ label: string; at: number; more?: MotionPicture[] } & Partial<MotionPicture>)[]; // منظر کی چیزیں؛ at = layer کے شروع سے سیکنڈ
  opens?: Opening; // اگلا منظر کس چیز سے کھلے؛ نہ ہو تو منظر کی قسم سے طے
  sky?: MotionPicture; // پیچھے اصلی فلمایا ہوا آسمان
  side?: "left" | "right";
  group?: string; // "tpl" = VFX template سے بنی
  label?: string;
}

export interface Edit {
  version: number;
  order: number[] | null;
  clips: Record<string, ClipEdit>;
  overlays: Overlay[];
  captions: { position: "top" | "middle" | "lower" | null; size: number; hidden: boolean; words: Record<string, string> };
  voiceVolume: number;
  music: { file: string | null; name?: string | null; volume: number; ducking: boolean };
}

export interface VideoProps extends Record<string, unknown> {
  /** which layer is drawn: the picture alone, only the captions, or one explainer card (the last two on a transparent ground) */
  layer?: "picture" | "captions" | "card";
  /** layer "card": which one */
  cardId?: string;
  timeline: Timeline;
  style: Style;
  brand?: BrandProps | null;
  edit?: Edit | null;
  /** preview میں موسیقی کا پورا URL (render میں assets کی فائل) */
  musicSrc?: string | null;
  /** preview میں layers اور SFX کے URLs (render میں assets کے layers/ اور sfx/ فولڈر) */
  mediaBase?: { layers: string; sfx: string } | null;
  /** preview میں فائلیں backend URL سے آتی ہیں؛ render میں public فولڈر سے (خالی) */
  assetBase?: string;
}
