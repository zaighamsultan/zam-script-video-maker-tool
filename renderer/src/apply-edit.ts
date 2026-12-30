// Editor کی تبدیلیاں timeline پر لگانا: سینز کی نئی ترتیب، الفاظ کی درستیاں، captions کا انداز۔
// preview اور render دونوں یہی function استعمال کرتے ہیں، اس لیے دونوں ایک جیسے رہتے ہیں۔

import type { Edit, Style, Timeline, TimelineScene, TimelineWord } from "./types";

export const EMPTY_EDIT: Edit = {
  version: 1,
  order: null,
  clips: {},
  overlays: [],
  captions: { position: null, size: 1, hidden: false, words: {} },
  voiceVolume: 1,
  music: { file: null, volume: 0.25, ducking: true },
};

/** کیا timeline میں ہر سین کی الگ آواز اور الفاظ ہیں؟ (پرانی تیاری میں نہیں ہوتے) */
export function supportsEditing(timeline: Timeline) {
  return timeline.scenes.every((s) => s.audio && s.words);
}

/** ترتیب کے مطابق سین (غلط یا ادھوری ترتیب ہو تو اصل ترتیب) */
export function orderedScenes(timeline: Timeline, edit: Edit | null | undefined): TimelineScene[] {
  const order = edit?.order;
  if (!order || !supportsEditing(timeline) || order.length !== timeline.scenes.length) return timeline.scenes;
  const byId = new Map(timeline.scenes.map((s) => [s.id, s]));
  const scenes = order.map((id) => byId.get(id)).filter(Boolean) as TimelineScene[];
  return scenes.length === timeline.scenes.length ? scenes : timeline.scenes;
}

/** edits لگا کر نیا timeline: ہر سین کا نیا "from"، اور پوری ویڈیو کے الفاظ نئی ترتیب میں */
export function applyEdit(timeline: Timeline, edit: Edit | null | undefined): Timeline {
  if (!edit || !supportsEditing(timeline)) return timeline;
  const fixed = edit.captions.words;
  let frame = 0;
  const scenes: TimelineScene[] = [];
  const words: TimelineWord[] = [];
  for (const s of orderedScenes(timeline, edit)) {
    const offset = frame / timeline.fps;
    (s.words ?? []).forEach((w, i) => {
      words.push({ text: fixed[`${s.id}:${i}`] ?? w.text, start: w.start + offset, end: w.end + offset });
    });
    scenes.push({ ...s, from: frame });
    frame += s.durationInFrames;
  }
  return { ...timeline, scenes, words, durationInFrames: frame };
}

/** captions کی جگہ اور سائز editor سے */
export function applyCaptionStyle(style: Style, edit: Edit | null | undefined): Style {
  if (!edit) return style;
  return {
    ...style,
    captionPosition: edit.captions.position ?? style.captionPosition,
    captionScale: edit.captions.size || 1,
  };
}

/** کیا اس لمحے آواز بول رہی ہے؟ (موسیقی کی ducking کے لیے، تھوڑی سی گنجائش کے ساتھ) */
export function voiceActive(words: TimelineWord[], seconds: number, pad = 0.25) {
  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid];
    if (seconds < w.start - pad) hi = mid - 1;
    else if (seconds > w.end + pad) lo = mid + 1;
    else return true;
  }
  return false;
}
